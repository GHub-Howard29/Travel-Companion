import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { getTravelSegmentsNeedingEstimate } from "../src/utils/itineraryTravel.ts";
import {
  applyItineraryResolutionChoices,
  createPendingItinerarySyncState,
  createSyncedItineraryState,
  mergeItineraryDaysData,
  reconcilePendingItinerarySyncState,
  saveItineraryResolutionChoice,
} from "../src/services/itinerarySync.ts";
import {
  clearItinerarySyncState,
  readItinerarySyncState,
  writeItinerarySyncState,
} from "../src/storage/itinerarySyncStorage.ts";
import { restoreDailyItineraryFromCloud, decideTripReconciliation } from "../src/services/tripReconciliation.ts";

const card = (id, title, extra = {}) => ({
  id,
  time: "09:00",
  title,
  type: "景點",
  typeColor: "",
  desc: "",
  location: "",
  ...extra,
});

const base = { "1": [card("a", "base A"), card("b", "base B")] };
const localDifferentCard = { "1": [card("a", "local A"), card("b", "base B")] };
const cloudDifferentCard = { "1": [card("a", "base A"), card("b", "cloud B")] };

// 摘要以最後確認快照計算淨差異，不累加已被後續操作抵銷的 journal 動作。
const merged = mergeItineraryDaysData(base, localDifferentCard, cloudDifferentCard);
assert.equal(merged.status, "merged");
assert.equal(merged.daysData["1"].find((item) => item.id === "a")?.title, "local A");
assert.equal(merged.daysData["1"].find((item) => item.id === "b")?.title, "cloud B");
const legacyModeMerged = mergeItineraryDaysData(
  { ...base, mode: ["guided", "legacy"] },
  { ...localDifferentCard, mode: ["guided", "legacy"] },
  { ...cloudDifferentCard, mode: ["guided", "legacy"] },
);
assert.equal(legacyModeMerged.status, "merged", "legacy mode metadata must not be interpreted as a card day");
assert.deepEqual(legacyModeMerged.daysData.mode, ["guided", "legacy"], "legacy metadata must survive three-way merge");

// 同一卡片的不同欄位修改可自動合併。
const sameCardDifferentFields = mergeItineraryDaysData(
  { "1": [card("shared", "base title", { desc: "base description" })] },
  { "1": [card("shared", "local title", { desc: "base description" })] },
  { "1": [card("shared", "base title", { desc: "cloud description" })] },
);
assert.equal(sameCardDifferentFields.status, "merged");
assert.equal(sameCardDifferentFields.daysData["1"][0].title, "local title");
assert.equal(sameCardDifferentFields.daysData["1"][0].desc, "cloud description");

// 同一欄位修改不同會產生可供 UI 使用的三方衝突。
const fieldConflict = mergeItineraryDaysData(
  { "1": [card("fields", "base", { desc: "base desc", location: "base place" })] },
  { "1": [card("fields", "local", { desc: "base desc", location: "local place" })] },
  { "1": [card("fields", "cloud", { desc: "cloud desc", location: "base place" })] },
);
assert.equal(fieldConflict.status, "conflict");
assert.equal(fieldConflict.conflicts[0].kind, "field");
assert.deepEqual(fieldConflict.conflicts[0].fields, ["title"]);
assert.equal(fieldConflict.daysData["1"][0].desc, "cloud desc");
assert.equal(fieldConflict.daysData["1"][0].location, "local place");

// 實際雙瀏覽器操作：A 開始編輯後，B 先提交同一欄位，A 最後才提交草稿。
const delayedEditorConflict = mergeItineraryDaysData(
  { "1": [card("delayed", "共同基準", { desc: "原始說明" })] },
  { "1": [card("delayed", "A 最後修改", { desc: "原始說明" })] },
  { "1": [card("delayed", "B 先儲存", { desc: "原始說明" })] },
);
assert.equal(delayedEditorConflict.status, "conflict");
assert.equal(delayedEditorConflict.conflicts[0].kind, "field");
assert.deepEqual(delayedEditorConflict.conflicts[0].fields, ["title"]);
assert.equal(delayedEditorConflict.conflicts[0].localCard?.title, "A 最後修改");
assert.equal(delayedEditorConflict.conflicts[0].cloudCard?.title, "B 先儲存");

// 同卡地點變更必須清除過期路線估算。
const estimate = {
  mode: "drive", durationSeconds: 600, distanceMeters: 5000,
  originKey: "place:place-a", destinationKey: "place:place-b",
  queriedAt: new Date().toISOString(), expiresAt: "2099-11-01T00:00:00.000Z",
};
const invalidatedEstimate = mergeItineraryDaysData(
  { "1": [card("route", "route", { place: { placeId: "place-aaaaaaaaa" }, location: "A", travelModeToNext: "drive", travelToNext: { ...estimate, originKey: "place:place-aaaaaaaaa", destinationKey: "place:place-bbbbbbbbb" } }), card("route-dest", "destination", { place: { placeId: "place-bbbbbbbbb" } })] },
  { "1": [card("route", "route", { place: { placeId: "place-zzzzzzzzz" }, location: "B", travelModeToNext: "drive", travelToNext: { ...estimate, originKey: "place:place-aaaaaaaaa", destinationKey: "place:place-bbbbbbbbb" } }), card("route-dest", "destination", { place: { placeId: "place-bbbbbbbbb" } })] },
  { "1": [card("route", "route", { place: { placeId: "place-aaaaaaaaa" }, location: "A", travelModeToNext: "drive", travelToNext: { ...estimate, originKey: "place:place-aaaaaaaaa", destinationKey: "place:place-bbbbbbbbb" } }), card("route-dest", "destination", { place: { placeId: "place-bbbbbbbbb" } })] },
);
assert.equal(invalidatedEstimate.status, "merged");
assert.equal(invalidatedEstimate.daysData["1"][0].travelToNext, undefined);

// 同次卡片保存產生的模式與估算一致時，rebase merge 不應誤刪新估算。
const autoRouteEstimate = {
  ...estimate,
  originKey: "place:origin-123456789",
  destinationKey: "place:destination-123456789",
  queriedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
};

// ADR-006：先以最終三方 merge 確認卡片順序／端點，再找出受影響的前後相鄰路段。
const routePlaceA = "place-aaaaaaaaa";
const routePlaceBOld = "place-bbbbbbbbb";
const routePlaceBNew = "place-bnewbbbb";
const routePlaceC = "place-ccccccccc";
const routeEstimate = (origin, destination) => ({
  ...autoRouteEstimate,
  originKey: `place:${origin}`,
  destinationKey: `place:${destination}`,
});
const routeBaseA = card("route-a", "A", {
  place: { placeId: routePlaceA }, location: "A", travelModeToNext: "drive",
  travelToNext: routeEstimate(routePlaceA, routePlaceBOld),
});
const routeBaseB = card("route-b", "B", {
  place: { placeId: routePlaceBOld }, location: "舊 B", travelModeToNext: "drive",
  travelToNext: routeEstimate(routePlaceBOld, routePlaceC),
});
const routeBaseC = card("route-c", "C", { place: { placeId: routePlaceC }, location: "C" });
const changedPlaceB = { ...routeBaseB, place: { placeId: routePlaceBNew }, location: "新 B", travelToNext: undefined };
const editedMiddleCardRebase = mergeItineraryDaysData(
  { "1": [routeBaseA, routeBaseB, routeBaseC] },
  { "1": [routeBaseA, changedPlaceB, routeBaseC] },
  { "1": [routeBaseA, routeBaseB, routeBaseC] },
);
assert.equal(editedMiddleCardRebase.status, "merged");
assert.equal(editedMiddleCardRebase.daysData["1"].find((item) => item.id === "route-b")?.place?.placeId, routePlaceBNew);
assert.equal(editedMiddleCardRebase.daysData["1"].find((item) => item.id === "route-a")?.travelToNext, undefined);
assert.equal(editedMiddleCardRebase.daysData["1"].find((item) => item.id === "route-b")?.travelToNext, undefined);
const mergedRouteItems = editedMiddleCardRebase.daysData["1"];
const mergedRouteChangedIndex = mergedRouteItems.findIndex((item) => item.id === "route-b");
const mergedRouteSegments = getTravelSegmentsNeedingEstimate(mergedRouteItems, mergedRouteChangedIndex);
assert.deepEqual(mergedRouteSegments, [{ originIndex: 0, destinationIndex: 1 }, { originIndex: 1, destinationIndex: 2 }]);
const postMergeEstimates = [
  routeEstimate(routePlaceA, routePlaceBNew),
  routeEstimate(routePlaceBNew, routePlaceC),
];
for (let i = 0; i < mergedRouteSegments.length; i += 1) {
  const { originIndex } = mergedRouteSegments[i];
  mergedRouteItems[originIndex] = { ...mergedRouteItems[originIndex], travelModeToNext: "drive", travelToNext: postMergeEstimates[i] };
}
assert.equal(mergedRouteItems[0].travelToNext?.destinationKey, `place:${routePlaceBNew}`);
assert.equal(mergedRouteItems[1].travelToNext?.destinationKey, `place:${routePlaceC}`);

// 原始故障回歸：Cloud 仍是舊 B，但本次 local Pending 已先完成 B→C 新端點重算。
// Merge 必須保留已針對最終 B→C、模式一致且未過期的新 estimate。
const refreshedBtoC = routeEstimate(routePlaceBNew, routePlaceC);
const refreshedMiddleCard = { ...changedPlaceB, travelModeToNext: "drive", travelToNext: refreshedBtoC };
const refreshedMiddleCardMerge = mergeItineraryDaysData(
  { "1": [routeBaseA, routeBaseB, routeBaseC] },
  { "1": [routeBaseA, refreshedMiddleCard, routeBaseC] },
  { "1": [routeBaseA, routeBaseB, routeBaseC] },
);
assert.equal(refreshedMiddleCardMerge.status, "merged");
const refreshedMergedB = refreshedMiddleCardMerge.daysData["1"].find((item) => item.id === "route-b");
assert.equal(refreshedMergedB?.place?.placeId, routePlaceBNew);
assert.deepEqual(refreshedMergedB?.travelToNext, refreshedBtoC);
assert.equal(getTravelSegmentsNeedingEstimate(refreshedMiddleCardMerge.daysData["1"], 1).some(({ originIndex }) => originIndex === 1), false);
assert.ok(refreshedMergedB?.travelToNext, "B→C estimate must survive rebase and remain display-eligible");

// 若端點與模式正確但 estimate 已過期，rebase 仍必須清除。
const expiredBtoC = { ...refreshedBtoC, expiresAt: "2020-01-01T00:00:00.000Z" };
const expiredEstimateMerge = mergeItineraryDaysData(
  { "1": [routeBaseA, routeBaseB, routeBaseC] },
  { "1": [routeBaseA, { ...changedPlaceB, travelModeToNext: "drive", travelToNext: expiredBtoC }, routeBaseC] },
  { "1": [routeBaseA, routeBaseB, routeBaseC] },
);
assert.equal(expiredEstimateMerge.status, "merged");
assert.equal(expiredEstimateMerge.daysData["1"].find((item) => item.id === "route-b")?.travelToNext, undefined);

// A→B 的舊估算仍須因終點已變更而清除；不能因保護 B→C 而一併保留。
assert.equal(refreshedMiddleCardMerge.daysData["1"].find((item) => item.id === "route-a")?.travelToNext, undefined);

// 交通模式變更，即使 estimate endpoints 相符，也不得保留舊模式估算。
const refreshedModeMismatch = mergeItineraryDaysData(
  { "1": [routeBaseA, routeBaseB, routeBaseC] },
  { "1": [routeBaseA, { ...refreshedMiddleCard, travelModeToNext: "walk" }, routeBaseC] },
  { "1": [routeBaseA, routeBaseB, routeBaseC] },
);
assert.equal(refreshedModeMismatch.status, "merged");
assert.equal(refreshedModeMismatch.daysData["1"].find((item) => item.id === "route-b")?.travelToNext, undefined);

// 納入交通計算資格變更，即使 estimate 端點／模式相符，也不可再視為有效相鄰路段。
const includedOrigin = card("included-origin", "餐飲", {
  type: "餐飲",
  place: { placeId: "place-included-12345" },
  includeInTravelCalculation: true,
  travelModeToNext: "drive",
  travelToNext: routeEstimate("place-included-12345", routePlaceC),
});
const excludedOrigin = { ...includedOrigin, includeInTravelCalculation: false };
const eligibilityChange = mergeItineraryDaysData(
  { "1": [includedOrigin, routeBaseC] },
  { "1": [excludedOrigin, routeBaseC] },
  { "1": [includedOrigin, routeBaseC] },
);
assert.equal(eligibilityChange.status, "merged");
assert.equal(eligibilityChange.daysData["1"][0].travelToNext, undefined);

// #5/#6：人工分鐘沿用既有 travelMode 群組；單方變更可合併，雙方不同變更必須衝突。
const manualTransitBase = card("manual-transit", "日本來源", {
  type: "景點",
  place: { placeId: "place-japan-origin-123" },
  travelModeToNext: "transit",
  manualTravelDurationMinutes: 23,
});
const manualTransitDestination = card("manual-transit-dest", "日本目的地", {
  place: { placeId: "place-japan-dest-1234" },
});
const manualTransitLocalEdit = mergeItineraryDaysData(
  { "1": [manualTransitBase, manualTransitDestination] },
  { "1": [{ ...manualTransitBase, manualTravelDurationMinutes: 29 }, manualTransitDestination] },
  { "1": [manualTransitBase, manualTransitDestination] },
);
assert.equal(manualTransitLocalEdit.status, "merged");
assert.equal(manualTransitLocalEdit.daysData["1"][0].manualTravelDurationMinutes, 29);
assert.equal(manualTransitLocalEdit.daysData["1"][0].travelModeToNext, "transit");

const manualTransitConflict = mergeItineraryDaysData(
  { "1": [manualTransitBase, manualTransitDestination] },
  { "1": [{ ...manualTransitBase, manualTravelDurationMinutes: 29 }, manualTransitDestination] },
  { "1": [{ ...manualTransitBase, manualTravelDurationMinutes: 35 }, manualTransitDestination] },
);
assert.equal(manualTransitConflict.status, "conflict");
assert.ok(manualTransitConflict.conflicts.some((entry) =>
  entry.cardId === "manual-transit" && entry.fields.includes("travelMode"),
));

const manualTransitModeConflict = mergeItineraryDaysData(
  { "1": [manualTransitBase, manualTransitDestination] },
  { "1": [{ ...manualTransitBase, travelModeToNext: "walk", manualTravelDurationMinutes: undefined }, manualTransitDestination] },
  { "1": [{ ...manualTransitBase, manualTravelDurationMinutes: 31 }, manualTransitDestination] },
);
assert.equal(manualTransitModeConflict.status, "conflict");
assert.ok(manualTransitModeConflict.conflicts.some((entry) =>
  entry.cardId === "manual-transit" && entry.fields.includes("travelMode"),
));

// 同一張卡片的地點欄位若兩端同時改成不同值，仍保留三方 conflict，不做自動估算保留判斷。
const routePlaceConflict = mergeItineraryDaysData(
  { "1": [routeBaseB, routeBaseC] },
  { "1": [{ ...routeBaseB, place: { placeId: routePlaceBNew }, location: "local B" }, routeBaseC] },
  { "1": [{ ...routeBaseB, place: { placeId: "place-bcloudbb" }, location: "cloud B" }, routeBaseC] },
);
assert.equal(routePlaceConflict.status, "conflict");
assert.ok(routePlaceConflict.conflicts.some((entry) => entry.cardId === "route-b" && entry.fields.includes("place")));

const autoRouteOrigin = card("auto-route", "origin", { place: { placeId: "place-origin-12345" }, travelModeToNext: undefined, travelToNext: undefined });
const autoRouteDestination = card("auto-route-dest", "destination", { place: { placeId: "place-dest-123456" } });
const savedAutoRoute = mergeItineraryDaysData(
  { "1": [autoRouteOrigin, autoRouteDestination] },
  { "1": [{ ...autoRouteOrigin, travelModeToNext: "drive", travelToNext: { ...autoRouteEstimate, originKey: "place:place-origin-12345", destinationKey: "place:place-dest-123456" } }, autoRouteDestination] },
  { "1": [autoRouteOrigin, autoRouteDestination] },
);
assert.equal(savedAutoRoute.status, "merged");
assert.deepEqual(savedAutoRoute.daysData["1"][0].travelToNext?.destinationKey, "place:place-dest-123456");
assert.equal(savedAutoRoute.daysData["1"][0].travelModeToNext, "drive");

// 交通方式改變但估算仍屬舊模式時，必須清除舊估算。
const modeMismatchOrigin = card("mode-mismatch", "origin", {
  place: { placeId: "place-mode-origin-123" }, travelModeToNext: "drive",
  travelToNext: { ...estimate, originKey: "place:place-mode-origin-123", destinationKey: "place:place-mode-dest-123" },
});
const modeMismatchDestination = card("mode-mismatch-dest", "destination", { place: { placeId: "place-mode-dest-123" } });
const mismatchedModeEstimate = mergeItineraryDaysData(
  { "1": [modeMismatchOrigin, modeMismatchDestination] },
  { "1": [{ ...modeMismatchOrigin, travelModeToNext: "walk" }, modeMismatchDestination] },
  { "1": [modeMismatchOrigin, modeMismatchDestination] },
);
assert.equal(mismatchedModeEstimate.status, "merged");
assert.equal(mismatchedModeEstimate.daysData["1"][0].travelToNext, undefined);

// 非路線欄位的無關變動，不得清除有效估算。
const unrelatedOrigin = card("unrelated", "origin", {
  place: { placeId: "place-unrelated-origin" }, desc: "before", travelModeToNext: "drive",
  travelToNext: { ...autoRouteEstimate, originKey: "place:place-unrelated-origin", destinationKey: "place:place-unrelated-dest" },
});
const unrelatedDestination = card("unrelated-dest", "destination", { place: { placeId: "place-unrelated-dest" } });
const unrelatedFieldChange = mergeItineraryDaysData(
  { "1": [unrelatedOrigin, unrelatedDestination] },
  { "1": [{ ...unrelatedOrigin, desc: "after" }, unrelatedDestination] },
  { "1": [unrelatedOrigin, unrelatedDestination] },
);
assert.equal(unrelatedFieldChange.status, "merged");
assert.deepEqual(unrelatedFieldChange.daysData["1"][0].travelToNext?.destinationKey, "place:place-unrelated-dest");

const legacyCard = card(undefined, "legacy without stable ID");
const legacyConflict = mergeItineraryDaysData(
  { "1": [legacyCard] },
  { "1": [legacyCard, card("new", "local new")] },
  { "1": [legacyCard] },
);
assert.equal(legacyConflict.status, "conflict");
assert.deepEqual(legacyConflict.daysData["1"].map((item) => item.title), [
  "legacy without stable ID",
  "local new",
]);

const sameCardConflict = mergeItineraryDaysData(
  base,
  localDifferentCard,
  { "1": [card("a", "cloud A"), card("b", "base B")] },
);
assert.equal(sameCardConflict.status, "conflict");
assert.equal(sameCardConflict.conflicts[0].id, "card:a");
assert.equal(sameCardConflict.conflicts[0].kind, "field");
assert.deepEqual(sameCardConflict.conflicts[0].fields, ["title"]);
assert.equal(sameCardConflict.daysData["1"].find((item) => item.id === "a")?.title, "local A");

const localAddition = mergeItineraryDaysData(
  base,
  { "1": [...base["1"], card("local-new", "local addition")] },
  { "1": [...base["1"], card("cloud-new", "cloud addition")] },
);
assert.equal(localAddition.status, "merged");
assert.deepEqual(
  localAddition.daysData["1"].map((item) => item.id).sort(),
  ["a", "b", "cloud-new", "local-new"].sort(),
);

// Local insertion is an order change even when the original cards retain
// their relative order; reconciliation must not append it to the base tail.
const localMiddleInsertion = mergeItineraryDaysData(
  base,
  { "1": [card("local-new-middle", "local middle"), ...base["1"]] },
  base,
);
assert.equal(localMiddleInsertion.status, "merged");
assert.deepEqual(
  localMiddleInsertion.daysData["1"].map((item) => item.id),
  ["local-new-middle", "a", "b"],
);

// Insertion after an existing card must preserve that exact insertion point.
const localInteriorInsertion = mergeItineraryDaysData(
  base,
  { "1": [base["1"][0], card("local-new-interior", "local interior"), base["1"][1]] },
  base,
);
assert.equal(localInteriorInsertion.status, "merged");
assert.deepEqual(
  localInteriorInsertion.daysData["1"].map((item) => item.id),
  ["a", "local-new-interior", "b"],
);

// A cloud-only insertion must also be retained at its cloud position.
const cloudInteriorInsertion = mergeItineraryDaysData(
  base,
  base,
  { "1": [base["1"][0], card("cloud-new-interior", "cloud interior"), base["1"][1]] },
);
assert.equal(cloudInteriorInsertion.status, "merged");
assert.deepEqual(
  cloudInteriorInsertion.daysData["1"].map((item) => item.id),
  ["a", "cloud-new-interior", "b"],
);

// Concurrent insertions at the same boundary are both retained deterministically.
const bothInteriorInsertions = mergeItineraryDaysData(
  base,
  { "1": [base["1"][0], card("local-new", "local addition"), base["1"][1]] },
  { "1": [base["1"][0], card("cloud-new", "cloud addition"), base["1"][1]] },
);
assert.equal(bothInteriorInsertions.status, "merged");
assert.deepEqual(
  bothInteriorInsertions.daysData["1"].map((item) => item.id),
  ["a", "local-new", "cloud-new", "b"],
);

const localDelete = mergeItineraryDaysData(
  base,
  { "1": [base["1"][1]] },
  { "1": [base["1"][0], card("c", "cloud addition"), base["1"][1]] },
);
assert.equal(localDelete.status, "merged");
assert.deepEqual(localDelete.daysData["1"].map((item) => item.id), ["b", "c"]);

// Reconciliation result is the exact payload reapplied to the current Trip/UI.
const insertPending = createPendingItinerarySyncState(
  "trip-insertion-order",
  "cloud-v1",
  base,
  { "1": [card("insert-reconcile", "insert", { time: "08:00" }), ...base["1"]] },
);
const insertReconciliation = reconcilePendingItinerarySyncState(
  insertPending,
  base,
  "cloud-v2",
  2,
);
assert.equal(insertReconciliation.status, "pending");
assert.deepEqual(
  insertReconciliation.state.pendingDaysData["1"].map((item) => item.id),
  ["insert-reconcile", "a", "b"],
);

const concurrentDeleteEdit = mergeItineraryDaysData(
  base,
  { "1": [base["1"][1]] },
  { "1": [card("a", "cloud edit"), base["1"][1]] },
);
assert.equal(concurrentDeleteEdit.status, "conflict");
assert.ok(concurrentDeleteEdit.conflicts.some((item) => item.kind === "delete-edit" && item.cardId === "a"));

const movedDifferently = mergeItineraryDaysData(
  { "1": [card("move", "base")], "2": [], "3": [] },
  { "1": [], "2": [card("move", "local moved")], "3": [] },
  { "1": [], "2": [], "3": [card("move", "cloud moved differently")] },
);
assert.equal(movedDifferently.status, "conflict");
assert.ok(movedDifferently.conflicts.some((item) => item.kind === "move" && item.cardId === "move"));

// 同一 ID 在兩端同時建立但內容不同，必須人工選一端。
const duplicateCreate = mergeItineraryDaysData(
  { "1": [] },
  { "1": [card("collision", "local create")] },
  { "1": [card("collision", "cloud create")] },
);
assert.equal(duplicateCreate.status, "conflict");
assert.ok(duplicateCreate.conflicts.some((item) => item.fields.includes("duplicate-create")));

// 同一份資料出現重複 ID，不得讓 Map 靜默覆蓋其中一張卡。
const duplicateId = mergeItineraryDaysData(
  { "1": [card("dup", "base")] },
  { "1": [card("dup", "first"), card("dup", "second")] },
  { "1": [card("dup", "base")] },
);
assert.equal(duplicateId.status, "conflict");
assert.equal(duplicateId.conflicts[0].kind, "duplicate-id");

// 兩端以不同方式重排相同卡片時，必須出現日期層級排序衝突。
const orderConflict = mergeItineraryDaysData(
  { "1": [card("o1", "1"), card("o2", "2"), card("o3", "3")] },
  { "1": [card("o2", "2"), card("o1", "1"), card("o3", "3")] },
  { "1": [card("o1", "1"), card("o3", "3"), card("o2", "2")] },
);
assert.equal(orderConflict.status, "conflict");
assert.ok(orderConflict.conflicts.some((item) => item.kind === "order" && item.dayKey === "1"));

const pending = {
  ...createPendingItinerarySyncState(
    "trip-a",
    "cloud-v1",
    base,
    localDifferentCard,
    null,
    1,
  ),
  editorOwned: true,
};
const repeatedPending = createPendingItinerarySyncState(
  "trip-a",
  "cloud-v2",
  cloudDifferentCard,
  { "1": [card("a", "latest local A"), card("b", "base B")] },
  pending,
);
assert.equal(repeatedPending.editorOwned, true, "Editor ownership must survive a new Pending revision during retry/rebase");
assert.equal(repeatedPending.baseCloudUpdatedAt, "cloud-v1");
assert.deepEqual(repeatedPending.baseDaysData, base);
assert.equal(repeatedPending.status, "pending");

const synced = createSyncedItineraryState("trip-a", "cloud-v3", cloudDifferentCard);
assert.equal(synced.status, "synced");
assert.equal(synced.baseCloudUpdatedAt, "cloud-v3");

// 雲端已包含本機待同步內容：三方合併結果等於雲端時必須可辨識為已同步。
const alreadySynced = reconcilePendingItinerarySyncState(
  pending,
  localDifferentCard,
  "cloud-v2",
);
assert.equal(alreadySynced.status, "already-synced");
assert.equal(alreadySynced.state.status, "synced");
assert.equal(alreadySynced.state.baseCloudUpdatedAt, "cloud-v2");
assert.deepEqual(alreadySynced.state.baseDaysData, localDifferentCard);

// 雲端仍保留基準內容，且本機修改與雲端另一修改不一致時，必須產生衝突。
const conflictResult = reconcilePendingItinerarySyncState(
  pending,
  { "1": [card("a", "cloud A"), card("b", "base B")] },
  "cloud-v2",
);
assert.equal(conflictResult.status, "conflict");
const conflictState = conflictResult.state;
assert.equal(conflictState.status, "conflict");
assert.equal(conflictState.baseCloudUpdatedAt, "cloud-v1");
assert.equal(conflictState.conflictCloudUpdatedAt, "cloud-v2");
assert.deepEqual(conflictState.conflictCloudDaysData?.["1"].map((item) => item.title), ["cloud A", "base B"]);
assert.equal(conflictState.conflicts?.[0].baseCard?.title, "base A");
assert.equal(conflictState.conflicts?.[0].localCard?.title, "local A");
assert.equal(conflictState.conflicts?.[0].cloudCard?.title, "cloud A");

// 無衝突但合併結果仍有本機尚未上雲內容，狀態必須繼續 pending。
const stillPending = reconcilePendingItinerarySyncState(
  pending,
  cloudDifferentCard,
  "cloud-v2",
);
assert.equal(stillPending.status, "pending");
assert.equal(stillPending.state.status, "pending");

const chosenConflict = saveItineraryResolutionChoice(conflictState, {
  conflictId: conflictState.conflicts[0].id,
  kind: "cloud",
});
assert.equal(chosenConflict.resolutionChoices.length, 1);
const appliedChoice = applyItineraryResolutionChoices(chosenConflict);
assert.deepEqual(appliedChoice.unresolved, []);
assert.equal(appliedChoice.daysData["1"].find((item) => item.id === "a").title, "cloud A");

const storage = new Map();
const originalLocalStorage = globalThis.localStorage;
const originalSessionStorage = globalThis.sessionStorage;
const originalCrypto = globalThis.crypto;
Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
});
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
});
Object.defineProperty(globalThis, "crypto", {
  configurable: true,
  value: { randomUUID: () => "revision-test" },
});

const { listItineraryCardEditLeases } = await import("../src/services/itineraryCardEditLeaseService.ts");

try {
  writeItinerarySyncState(pending);
  assert.deepEqual(readItinerarySyncState("trip-a"), pending);
  assert.equal(readItinerarySyncState("trip-b"), null);

  // 跨 Session 恢復：新 Session 只從持久化 Pending 還原操作起始 baseline，
  // 不得以本機 desired record 取代 baseDaysData；最新 Cloud 變更須以原 baseline 三方合併。
  const serializedPending = storage.get("travel_companion_itinerary_sync_trip-a");
  assert.ok(serializedPending, "Pending state must be persisted before the simulated Session boundary");
  const restoredSessionPending = JSON.parse(serializedPending);
  assert.equal(restoredSessionPending.editorOwned, true, "Editor ownership must survive a new Session");
  assert.deepEqual(restoredSessionPending.baseDaysData, base, "the immutable operation-start Cloud Snapshot must survive serialization");
  const legacyPending = { ...restoredSessionPending };
  delete legacyPending.editorOwned;
  storage.set("travel_companion_itinerary_sync_trip-legacy", JSON.stringify({ ...legacyPending, tripId: "trip-legacy" }));
  assert.equal(readItinerarySyncState("trip-legacy")?.editorOwned, undefined, "legacy Pending without ownership metadata remains readable");
  const legacyModePending = {
    ...legacyPending,
    tripId: "trip-legacy-mode",
    baseDaysData: { ...legacyPending.baseDaysData, mode: ["guided", "selfGuided"] },
    pendingDaysData: { ...legacyPending.pendingDaysData, mode: ["guided", "selfGuided"] },
  };
  storage.set("travel_companion_itinerary_sync_trip-legacy-mode", JSON.stringify(legacyModePending));
  assert.equal(readItinerarySyncState("trip-legacy-mode")?.recoveryError, undefined, "legacy mode metadata alongside numeric day arrays must remain readable");
  const invalidDayShape = { ...legacyPending, tripId: "trip-invalid-day-shape", pendingDaysData: { "1": "not-an-array" } };
  storage.set("travel_companion_itinerary_sync_trip-invalid-day-shape", JSON.stringify(invalidDayShape));
  assert.equal(readItinerarySyncState("trip-invalid-day-shape")?.recoveryError, true, "numeric day keys must still contain card arrays");
  assert.deepEqual(restoredSessionPending.pendingDaysData, localDifferentCard, "local desired data remains separate from the Cloud baseline");

  const malformedRecoveryTripId = "trip-malformed-recovery";
  const localRecoveryRecord = {
    meta: { id: malformedRecoveryTripId, title: "local trip" },
    detail: {
      id: malformedRecoveryTripId,
      content: {
        days: [1],
        daysData: { "1": [card("local-card", "local card")] },
        otherInfoItems: [{ id: "local-other", title: "local only" }],
      },
    },
    editorEmails: [],
    updatedAt: "2026-12-08T00:00:00.000Z",
  };
  const cloudRecoveryRecord = {
    ...localRecoveryRecord,
    detail: {
      ...localRecoveryRecord.detail,
      content: {
        ...localRecoveryRecord.detail.content,
        daysData: { "1": [card("cloud-card", "cloud authoritative card")] },
        otherInfoItems: [{ id: "cloud-other", title: "must not replace local Other Info" }],
      },
    },
    updatedAt: "2026-12-09T00:00:00.000Z",
  };
  const restoredRecoveryRecord = restoreDailyItineraryFromCloud(localRecoveryRecord, cloudRecoveryRecord);
  assert.deepEqual(restoredRecoveryRecord.detail.content.daysData, cloudRecoveryRecord.detail.content.daysData);
  assert.deepEqual(restoredRecoveryRecord.detail.content.otherInfoItems, localRecoveryRecord.detail.content.otherInfoItems,
    "Recovery must only replace daily itinerary cards, not other local Trip content");

  storage.set("travel_companion_itinerary_sync_trip-malformed-recovery", "{");
  assert.equal(readItinerarySyncState(malformedRecoveryTripId)?.recoveryError, true);
  const anotherNormalTripId = "trip-normal-during-recovery";
  const anotherNormalLocalRecord = {
    ...localRecoveryRecord,
    meta: { ...localRecoveryRecord.meta, id: anotherNormalTripId },
    detail: { ...localRecoveryRecord.detail, id: anotherNormalTripId, content: { ...localRecoveryRecord.detail.content, daysData: localDifferentCard } },
  };
  const anotherNormalCloudRecord = {
    ...cloudRecoveryRecord,
    meta: { ...cloudRecoveryRecord.meta, id: anotherNormalTripId },
    detail: { ...cloudRecoveryRecord.detail, id: anotherNormalTripId, content: { ...cloudRecoveryRecord.detail.content, daysData: base } },
  };
  const anotherNormalPending = createPendingItinerarySyncState(anotherNormalTripId, "cloud-v1", base, localDifferentCard);
  writeItinerarySyncState(anotherNormalPending);
  const recoveryIsolationDecision = decideTripReconciliation(
    [localRecoveryRecord, anotherNormalLocalRecord],
    [cloudRecoveryRecord, anotherNormalCloudRecord],
    [],
    { schemaVersion: 1, lastDeletionRevision: 0, legacyRepairCompleted: true, pendingCleanupTripIds: [] },
    new Map([[anotherNormalTripId, 1]]),
  );
  assert.equal(recoveryIsolationDecision.storedRecords.find((record) => record.meta.id === malformedRecoveryTripId)?.detail.content.daysData["1"][0].id, "local-card",
    "A malformed Pending stays local until the separate Cloud-authoritative restore succeeds");
  assert.equal(recoveryIsolationDecision.storedRecords.find((record) => record.meta.id === anotherNormalTripId)?.detail.content.daysData["1"][0].title, "local A",
    "A normal Trip must still reconcile while a different Trip has malformed Pending");
  assert.equal(storage.get("travel_companion_itinerary_sync_trip-malformed-recovery"), "{",
    "Normal Workspace reconciliation must not overwrite a malformed Pending");
  assert.equal(readItinerarySyncState(malformedRecoveryTripId)?.recoveryError, true);
  const crossSessionCloud = { "1": [card("a", "base A"), card("b", "cloud B")] };
  const crossSessionRecovery = reconcilePendingItinerarySyncState(
    restoredSessionPending,
    crossSessionCloud,
    "cloud-v2",
    2,
  );
  assert.equal(crossSessionRecovery.status, "pending", "non-overlapping remote changes must merge and remain pending for the local edit");
  assert.deepEqual(crossSessionRecovery.state.baseDaysData, crossSessionCloud, "successful rebase advances the baseline only to the newly read Cloud Snapshot");
  assert.equal(crossSessionRecovery.state.baseCloudVersion, 2);
  assert.equal(crossSessionRecovery.state.pendingDaysData["1"].find((item) => item.id === "a")?.title, "local A");
  assert.equal(crossSessionRecovery.state.pendingDaysData["1"].find((item) => item.id === "b")?.title, "cloud B");

  const crossSessionConflictCloud = { "1": [card("a", "cloud A"), card("b", "base B")] };
  const crossSessionConflict = reconcilePendingItinerarySyncState(
    restoredSessionPending,
    crossSessionConflictCloud,
    "cloud-v3",
    3,
  );
  assert.equal(crossSessionConflict.status, "conflict", "same-field remote changes must not be overwritten after Session restoration");
  assert.deepEqual(crossSessionConflict.state.baseDaysData, base, "conflict retains the original operation baseline");
  assert.deepEqual(crossSessionConflict.state.conflictCloudDaysData, crossSessionConflictCloud);
  assert.equal(crossSessionConflict.state.baseCloudVersion, 1);
  assert.equal(crossSessionConflict.state.conflictCloudVersion, 3);
  assert.equal(clearItinerarySyncState("trip-a", "stale-revision"), false);
  assert.ok(readItinerarySyncState("trip-a"));
  assert.equal(clearItinerarySyncState("trip-a", pending.revision), true);
  assert.equal(readItinerarySyncState("trip-a"), null);
  storage.set("travel_companion_itinerary_sync_bad", "{");
  const corruptPending = readItinerarySyncState("bad");
  assert.equal(corruptPending?.recoveryError, true);
  assert.match(corruptPending?.lastError ?? "", /原始 Pending 資料已保留/);
  assert.equal(storage.get("travel_companion_itinerary_sync_bad"), "{", "Corrupt raw Pending must remain untouched.");
  assert.throws(() => writeItinerarySyncState({ ...pending, tripId: "bad" }), /原始 Pending 資料已保留/);
  assert.equal(storage.get("travel_companion_itinerary_sync_bad"), "{", "Recovery guard must prevent overwriting corrupt Pending.");
  assert.equal(clearItinerarySyncState("bad", "wrong-revision"), false);
} finally {
  if (originalLocalStorage === undefined) delete globalThis.localStorage;
  else Object.defineProperty(globalThis, "localStorage", { configurable: true, value: originalLocalStorage });
  if (originalSessionStorage === undefined) delete globalThis.sessionStorage;
  else Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: originalSessionStorage });
  if (originalCrypto === undefined) delete globalThis.crypto;
  else Object.defineProperty(globalThis, "crypto", { configurable: true, value: originalCrypto });
}

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/hooks/useTripWorkspace.ts", import.meta.url), "utf8");
const itinerary = readFileSync(new URL("../src/components/ItineraryPage.tsx", import.meta.url), "utf8");
const revisionHook = readFileSync(new URL("../src/hooks/useTripDataRevision.ts", import.meta.url), "utf8");
const revisionNotice = readFileSync(new URL("../src/components/TripDataRevisionNotice.tsx", import.meta.url), "utf8");
const existingOtherInfoStorage = readFileSync(new URL("../src/storage/otherInfoSyncStorage.ts", import.meta.url), "utf8");

assert.match(app, /onSaveTripDetail=/);
assert.match(workspace, /saveCurrentTripDetail/);
assert.match(itinerary, /onSaveTripDetail/);
const rebaseConflictIndex = workspace.indexOf('if (rebased.status === "conflict")');
const postMergeRecalculationIndex = workspace.indexOf("saveOptions?.recalculateRouteSegments");
const savePayloadPreparedIndex = workspace.indexOf('recordRouteEstimateSaveEvent("route_estimate_save_payload_prepared"');
const pendingStatePreparedIndex = workspace.indexOf("const pendingState = createPendingItinerarySyncState(");
assert.ok(rebaseConflictIndex >= 0 && postMergeRecalculationIndex > rebaseConflictIndex, "Route estimates must not run before a successful rebase.");
assert.ok(savePayloadPreparedIndex > postMergeRecalculationIndex, "Route estimates must be included before the prepared save payload is recorded.");
assert.ok(pendingStatePreparedIndex > savePayloadPreparedIndex, "Pending must be created after post-merge Route estimation.");
assert.match(workspace, /recalculateRouteSegments\(saveDaysData\)/);
assert.match(itinerary, /const recalculateRouteSegments = async \(mergedDaysData/);
assert.doesNotMatch(itinerary, /requestTravelEstimate\(origin, destination, mode, activeDay, \{ source: "card-save-auto-route" \}\)/);
// 三方合併／pending 契約由上方純函式測試覆蓋；新版 Conflict UI 僅消費既有 state 與 choices，
// 其實際 App caller 接線由 verify:adr001-s3-app-integration 專項守門。
assert.match(app, /itinerarySyncState=\{itinerarySyncState\}/);
assert.match(app, /onItineraryResolutionChoice=\{recordItineraryResolutionChoice\}/);
assert.match(app, /onApplyItineraryResolution=\{applyItineraryResolution\}/);
assert.match(itinerary, /<ItineraryConflictPanel/);
assert.match(itinerary, /onChoice=\{onItineraryResolutionChoice\}/);
assert.match(itinerary, /onApply=\{onApplyItineraryResolution\}/);
// 跨裝置 revision 通知必須保留；正常通知是資訊提示而非編輯鎖或自動 reload。
// 卡片編輯權由獨立租約控制，不可用全旅程版本衝突狀態冒充編輯鎖。
assert.match(itinerary, /claimItineraryCardEditLease\(supabase, trip\.id, cardId\)/);
assert.match(itinerary, /renewItineraryCardEditLease\(supabase, trip\.id, cardId\)/);
assert.match(itinerary, /releaseItineraryCardEditLease\(supabase, trip\.id, cardId\)/);
assert.match(itinerary, /ITINERARY_EDIT_LEASE_HEARTBEAT_MS/);
assert.doesNotMatch(itinerary, /其他裝置編輯中/);
assert.match(itinerary, /: "編輯"/);
assert.match(itinerary, /鎖定狀態未知/);
// 所有會改變卡片資料的入口都受同一張卡片 lease 保護；純檢視／導航不受影響。
assert.match(itinerary, /const canModifyCard = \(cardId\?: string\)/);
assert.match(itinerary, /if \(!canModifyCard\(event\.id\)\)/);
assert.match(itinerary, /if \(!canModifyCard\(copySource\.id\)\)/);
assert.match(itinerary, /if \(!canModifyCard\(target\.id\)\)/);
assert.match(itinerary, /if \(!canModifyCard\(targetEvent\.id\)\)/);
// 管理模式入口必須先原子 Claim Trip lease，成功才開啟；操作期間續租，退出時釋放。
assert.match(itinerary, /const toggleManageMode = \(\) => \{[\s\S]*?claimManagedTripLease\(\)/);
const manageToggle = itinerary.match(/const toggleManageMode = \(\) => \{([\s\S]*?)\n  \};/)?.[1] ?? "";
assert.match(manageToggle, /claimManagedTripLease\(\)/);
assert.doesNotMatch(manageToggle, /currentEditLeases|editLeaseStatus/);
assert.match(itinerary, /const hasRemoteLeaseOnActiveDay = hasCurrentEditLeaseList/);
assert.match(itinerary, /hasRemoteLeaseOnActiveDay\) \{/);
assert.match(itinerary, /新增、排序及時間調整已停止/);
assert.match(itinerary, /setIsOrderMode\(false\)/);
// Trip-level Lease release broadcasts are read back from the Lease list; card ids are only waiter UI references.
assert.match(itinerary, /waitingCardIdsRef\.current\.add\(event\.id\)/);
assert.match(itinerary, /if \(previous\.__trip__ && !next\.__trip__\)/);
assert.match(itinerary, /releasedWaitingCardIds\.length > 0/);
assert.match(itinerary, /refreshQueued = true/);
// 無變更儲存走 release RPC，不送出整筆 Trip 更新；取消等待 release 結果。
assert.match(itinerary, /JSON\.stringify\(currentEvents\[editingIndex\]\) === JSON\.stringify\(nextEvent\)/);
assert.match(itinerary, /const released = await releaseEditingLease\(\)/);
assert.match(itinerary, /const resetForm = async \(\) =>/);
assert.match(itinerary, /await releaseEditingLease\(\)/);
assert.match(itinerary, /釋放卡片編輯鎖失敗/);
// 單卡 lease heartbeat 僅在編輯期間續租，回到前景立即續租；不使用全日 lease 清單輪詢。
assert.match(itinerary, /const renewLease = async \(\) =>/);
assert.match(itinerary, /const renewWhenVisible = \(\) =>/);
assert.match(itinerary, /document\.addEventListener\("visibilitychange", renewWhenVisible\)/);
assert.match(itinerary, /window\.addEventListener\("focus", renewWhenVisible\)/);
assert.match(itinerary, /editLeaseVisibilityCleanupRef\.current/);
assert.match(itinerary, /setInterval\(\s*\(\) => void renewLease\(\)/);
// 遠端鎖定時編輯與刪除均 disabled，呈白底禁用游標，編輯文案不改變。
assert.match(itinerary, /disabled=\{isClaimingEdit \|\| !hasCurrentEditLeaseList \|\| isCardLockedByOther\(\)\}/);
assert.match(itinerary, /disabled=\{!canModifyCard\(event\.id\)\}/);
assert.match(itinerary, /bg-white px-3 py-1\.5 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed/);
assert.match(itinerary, /: "編輯"/);
assert.match(itinerary, /卡片已釋放編輯鎖定/);
assert.match(itinerary, /重新確認/);
assert.match(itinerary, /showRemoteLeaseAttemptNotice/);
assert.match(itinerary, /setShowRemoteLeaseAttemptNotice\(true\)/);
assert.match(itinerary, /setShowRemoteLeaseAttemptNotice\(false\)/);
assert.match(itinerary, /void editLeaseRefreshRef\.current\?\.\(\)/);
assert.match(itinerary, /isRemoteLeaseNoticeDismissed/);
assert.match(itinerary, /setIsRemoteLeaseNoticeDismissed\(true\)/);
assert.match(itinerary, /setIsRemoteLeaseNoticeDismissed\(false\)/);
assert.match(itinerary, /hasRemoteLeaseOnActiveDay && showRemoteLeaseAttemptNotice && !isRemoteLeaseNoticeDismissed/);
assert.doesNotMatch(itinerary, /value=\{placeInputDraft\}[\s\S]{0,180}onFocus=/, "activity title must not populate the location query automatically on focus");
assert.match(itinerary, /onClick=\{\(\) => setPlaceInputDraft\(draft\.title\.trim\(\)\)\}[\s\S]*?帶入活動標題/);
assert.match(itinerary, /className="min-w-0 flex-1 min-h-11 rounded-lg bg-emerald-700/);
assert.match(itinerary, /onClick=\{\(\) => void resetForm\(\)\}[\s\S]*?取消/);
assert.match(manageToggle, /setIsRemoteLeaseNoticeDismissed\(false\)/);
assert.match(manageToggle, /void claimManagedTripLease\(\)/);
assert.match(itinerary, /releasedWaitingCardIds\.length > 0/);
assert.match(itinerary, /if \(previous\.__trip__ && !next\.__trip__\)/);
assert.match(itinerary, /setReleasedWaitingCardIds\(\(current\)/);
assert.match(app, /key=\{`\$\{selectedTripId\}-\$\{userEmail \?\? "guest"\}`\}/);
assert.doesNotMatch(app, /key=\{`\$\{selectedTripId\}-\$\{userEmail \?\? "guest"\}-\$\{isOnline/);
assert.match(itinerary, /if \(canUseEditLeases \|\| !isHistoricalTripReadOnly\) return/);
// Trip revision 摘要只從使用者進入該 Trip 的最新資料開始計算，不沿用舊確認快照。
// 未登入、無一般編輯權、歷史唯讀或離線時，租約查詢／Realtime／RPC 均不可啟用。
assert.match(app, /isSignedIn=\{isSignedIn\}/);
assert.match(app, /isHistoricalTripReadOnly=\{isSharedTripReadOnly\}/);
assert.match(itinerary, /const canUseEditLeases = isSignedIn && hasEditPermission && !isHistoricalTripReadOnly && isOnline/);
assert.match(itinerary, /if \(!isSignedIn \|\| !hasEditPermission\)/);
assert.match(itinerary, /if \(isHistoricalTripReadOnly\)/);
assert.match(itinerary, /if \(!isOnline\)/);
// 租約服務必須延後載入，避免 guest mount 時建立 sessionStorage client id。
assert.match(itinerary, /import\("\.\.\/services\/itineraryCardEditLeaseService"\)/);
assert.doesNotMatch(itinerary, /^import .*itineraryCardEditLeaseService/m);
// 清單只採初始 RPC + Realtime event、重新訂閱及回前景補查；不可設固定清單輪詢。
assert.match(itinerary, /\.on\("postgres_changes"/);
assert.match(itinerary, /\.subscribe\(\(status\) =>/);
assert.match(itinerary, /status === "SUBSCRIBED"/);
assert.match(itinerary, /visibilitychange/);
assert.match(itinerary, /window\.addEventListener\("focus"/);
assert.match(itinerary, /if \(refreshInFlight\) return refreshInFlight/);
assert.match(itinerary, /editLeaseRefreshRef\.current = refresh/);
assert.match(itinerary, /claimingCardId === event\.id/);
assert.match(itinerary, /取得編輯權…/);
assert.match(itinerary, /重新確認/);
assert.match(itinerary, /resetForm = async \(\) => \{\s*await releaseEditingLease\(\)/);
assert.match(itinerary, /useEffect\(\(\) => \(\) => \{\s*void \(async \(\) => \{\s*await onWaitForPendingSaves\(\);\s*await releaseEditingLease\(\);/);
assert.match(itinerary, /await onWaitForPendingSaves\(\);\s*const managedTripId = managedLeaseTripIdRef\.current;[\s\S]*await leaseApi\.releaseItineraryCardEditLease\(supabase, trip\.id, "__trip__"\)/);
assert.doesNotMatch(itinerary, /setInterval\([^\n]*listItineraryCardEditLeases/);

assert.match(existingOtherInfoStorage, /travel_companion_other_info_sync/);
assert.doesNotMatch(
  readFileSync(new URL("../src/storage/itinerarySyncStorage.ts", import.meta.url), "utf8"),
  /travel_companion_other_info_sync/,
);

// Lease list RPC 必須嚴格驗證回應型態：正常空陣列可用，非陣列不可靜默當成空清單。
const createLeaseRpcClient = (data, error = null) => ({
  rpc: async (name, args) => {
    assert.equal(name, "tc_list_itinerary_trip_edit_leases");
    assert.deepEqual(args, { p_trip_id: "trip-a" });
    return { data, error };
  },
});
assert.deepEqual(await listItineraryCardEditLeases(createLeaseRpcClient([]), "trip-a"), []);
assert.deepEqual(await listItineraryCardEditLeases(createLeaseRpcClient(null), "trip-a"), []);
assert.deepEqual(
  await listItineraryCardEditLeases(createLeaseRpcClient([{
    owner_user_id: "user-a",
    owner_client_id: "client-a",
    expires_at: "2026-11-01T00:00:00.000Z",
  }]), "trip-a"),
  [{
    cardId: "__trip__",
    ownerUserId: "user-a",
    ownerClientId: "client-a",
    expiresAt: "2026-11-01T00:00:00.000Z",
  }],
);
await assert.rejects(
  listItineraryCardEditLeases(createLeaseRpcClient({ rows: [] }), "trip-a"),
  /旅程編輯租約清單回應格式錯誤/,
);
await assert.rejects(
  listItineraryCardEditLeases(createLeaseRpcClient(null, new Error("rpc permission denied")), "trip-a"),
  /rpc permission denied/,
);

console.log("V3.10.12 每日卡片三方合併、pending 基準、衝突及 Lease RPC 回應契約通過。");
