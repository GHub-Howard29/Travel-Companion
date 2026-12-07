import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  formatTravelDistance,
  formatTravelDuration,
  getAdjacentTravelOriginIndexesNeedingEstimate,
  getPlaceKey,
  getPreferredTravelMode,
  getSavedTravelEstimate,
  getTravelSegmentsAfterDeletion,
  getTravelSegmentsNeedingEstimate,
  getTravelTimeWarning,
  hasDistinctConfirmedPlaces,
  isFlightConnection,
  isIncludedInTravelCalculation,
  removeExpiredTravelEstimates,
  withTravelModePreference,
} from "../src/utils/itineraryTravel.ts";
import { sanitizeStoredTripRecord } from "../src/storage/tripStorage.ts";
import { getGoogleMapsRouteUrl } from "../src/utils/navigationUtils.ts";
import {
  copyItineraryItemToDays,
  createItineraryCopy,
  invalidateChangedTravelDestinations,
} from "../src/utils/itineraryOrder.ts";

const itineraryPage = readFileSync(
  resolve(import.meta.dirname, "../src/components/ItineraryPage.tsx"),
  "utf8",
);
const tripWorkspace = readFileSync(
  resolve(import.meta.dirname, "../src/hooks/useTripWorkspace.ts"),
  "utf8",
);
const tripWorkspaceSaveBlock = tripWorkspace.slice(
  tripWorkspace.indexOf("const saveItineraryTripDetail = useCallback("),
  tripWorkspace.indexOf("const recordItineraryResolutionChoice = useCallback("),
);
const deleteItemBlock = itineraryPage.slice(
  itineraryPage.indexOf("const deleteItem = async"),
  itineraryPage.indexOf("const renderItemForm ="),
);
const saveOrderBlock = itineraryPage.slice(
  itineraryPage.indexOf("const saveOrder = async"),
  itineraryPage.indexOf("const openCopyDialog ="),
);
const queryTravelModeBlock = itineraryPage.slice(
  itineraryPage.indexOf("const queryTravelMode = async"),
  itineraryPage.indexOf("const saveTravelEstimate = async"),
);
const saveTravelEstimateBlock = itineraryPage.slice(
  itineraryPage.indexOf("const saveTravelEstimate = async"),
  itineraryPage.indexOf("const saveItem = async"),
);
const saveItemBlock = itineraryPage.slice(
  itineraryPage.indexOf("const saveItem = async"),
  itineraryPage.indexOf("const deleteItem = async"),
);
const saveCopiesBlock = itineraryPage.slice(
  itineraryPage.indexOf("const saveCopies = async"),
  itineraryPage.indexOf("const selectTimeAdjustmentStart ="),
);
const travelPanelBlock = itineraryPage.slice(
  itineraryPage.indexOf('<h3 id="travel-mode-title"'),
  itineraryPage.indexOf("</section>", itineraryPage.indexOf('<h3 id="travel-mode-title"')),
);
assert.ok(
  queryTravelModeBlock.includes('mode === "transit"') && itineraryPage.includes("getTransitEstimateFailureMessage"),
  "Transit estimate 失敗應提供非阻斷提示，不應顯示原始系統錯誤",
);
assert.match(
  saveTravelEstimateBlock,
  /withTravelModePreference/,
  "估算 unavailable 時仍須保存使用者選擇的交通方式",
);
assert.match(
  saveTravelEstimateBlock,
  /if \(!saveResult\.localSaved\)/,
  "行程本體未完成本機保存時不得關閉交通面板或宣告保存完成",
);
assert.match(saveItemBlock, /if \(!saveResult\.localSaved\)/, "新增或編輯卡片未完成本機保存時不得清空表單");
assert.match(deleteItemBlock, /if \(!saveResult\.localSaved\)/, "刪除卡片未完成本機保存時不得當作成功");
assert.match(saveCopiesBlock, /if \(!saveResult\.localSaved\)/, "複製卡片未完成本機保存時不得關閉複製流程");
assert.match(saveOrderBlock, /if \(!saveResult\.localSaved\)/, "排序未完成本機保存時必須保留排序草稿");
assert.match(saveItemBlock, /withTravelModePreference\(origin, mode\)/, "自動估算失敗時必須保留該路段交通方式偏好");
assert.match(deleteItemBlock, /withTravelModePreference\(event, mode\)/, "刪除後新路段估算失敗時必須保留原交通方式偏好");
assert.match(saveCopiesBlock, /withTravelModePreference\(item, mode\)/, "複製後自動估算失敗時必須保留既有路段交通方式偏好");
assert.ok(
  travelPanelBlock.includes('selectedTravelMode !== "transit"') && travelPanelBlock.includes("previewEstimate.mode !== selectedTravelMode"),
  "只有 Transit 估算失敗可放行保存偏好，Drive／Walk 維持原本需有估算的條件",
);
assert.ok(
  travelPanelBlock.includes("handleRouteBrowse(") && travelPanelBlock.includes("selectedTravelMode"),
  "Transit estimate unavailable 時仍須保留現有 Google Maps 外連入口",
);
assert.match(
  travelPanelBlock,
  /\{routeError && <p className="mt-2 text-center text-xs text-rose-700" role="alert">\{routeError\}<\/p>\}/,
  "Transit 查詢失敗時應只顯示一份置中的錯誤訊息並提供 alert",
);
assert.doesNotMatch(
  travelPanelBlock,
  /sr-only.*routeError|routeError.*sr-only/,
  "交通方式視窗不得重複輸出隱藏的錯誤文案",
);
assert.match(
  tripWorkspaceSaveBlock,
  /if \(!selectedTripMeta \|\| selectedTripMeta\.id !== nextTrip\.id\) \{\s*recordRouteEstimateSaveEvent\("route_estimate_save_rejected"[\s\S]*?throw new Error\("目前選取的行程尚未完成載入/,
  "本機保存前應明確回報選取行程未完成載入，不應只回傳無原因 localSaved=false",
);
assert.match(
  tripWorkspaceSaveBlock,
  /if \(!canWriteSelectedTripNow\(\)\) \{\s*recordRouteEstimateSaveEvent\("route_estimate_save_rejected"[\s\S]*?throw new Error\("目前帳號沒有這趟行程的寫入權限/,
  "本機保存前應明確回報實際角色寫入權限不足",
);
assert.match(
  tripWorkspaceSaveBlock,
  /if \(!currentTrip \|\| currentTrip\.id !== nextTrip\.id\) \{\s*recordRouteEstimateSaveEvent\("route_estimate_save_rejected"[\s\S]*?throw new Error\("目前行程資料尚未同步完成/,
  "本機保存前應明確回報 currentTrip 尚未同步",
);
assert.match(
  tripWorkspaceSaveBlock,
  /if \(!outcome\.acquired\) \{\s*throw new Error\("另一筆行程保存作業仍在進行中/,
  "同一行程已有保存進行時，不得把未執行的本次保存誤報為 localSaved=true",
);
assert.match(
  tripWorkspaceSaveBlock,
  /route_estimate_save_wait_existing/,
  "等待既有保存 Promise 時應留下可關聯診斷階段",
);
assert.match(
  tripWorkspaceSaveBlock,
  /route_estimate_save_rejected/,
  "本機保存前的選取行程、權限及 workspace guard 應留下有界拒絕原因",
);
assert.match(
  itineraryPage,
  /preferredMode === "transit" && hasSavedTravelPreference[\s\S]*?規劃結果無法順利取得，請連接 Google Maps 確認/,
  "卡片中已保存的 Transit 偏好但無有效估算時應顯示 M-02 非阻斷提示",
);
assert.match(
  saveTravelEstimateBlock,
  /setActiveTravelSegment\(null\);\s*await closeManageMode\(\);/,
  "交通方式保存成功後應關閉選擇視窗並退出管理模式",
);
assert.match(
  saveTravelEstimateBlock,
  /if \(!saveResult\.localSaved\)[\s\S]*?throw new Error\([\s\S]*?setActiveTravelSegment\(null\);/,
  "交通方式未成功保存時不得退出管理模式",
);
assert.ok(itineraryPage.includes("nextTravelEvent.location,") && itineraryPage.includes("preferredMode,"), "卡片間既有外連必須使用已保存的交通方式偏好");
assert.ok(itineraryPage.includes("hasSavedTravelPreference || canManageItinerary"), "估算失敗後仍須保留既有卡片間外連入口");
assert.match(
  deleteItemBlock,
  /getTravelSegmentsAfterDeletion/,
  "刪除卡片後必須找出新相鄰路段並觸發自動估算",
);
assert.doesNotMatch(
  deleteItemBlock,
  /卡片已刪除[。；，]|卡片已刪除，但新路段自動規劃/,
  "刪除卡片後的新路段估算失敗不得額外顯示刪除完成提醒",
);

const placeA = { placeId: "ChIJ-place-a" };
const placeB = { placeId: "ChIJ-place-b" };
const validEstimate = {
  mode: "drive",
  durationSeconds: 21 * 60,
  distanceMeters: 8_400,
  originKey: getPlaceKey(placeA),
  destinationKey: getPlaceKey(placeB),
  queriedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
};
const origin = {
  time: "10:00",
  departureTime: "11:10",
  title: "A",
  type: "景點",
  typeColor: "",
  desc: "",
  location: "A",
  place: placeA,
  travelToNext: validEstimate,
};
const destination = {
  time: "11:20",
  departureTime: "12:00",
  title: "B",
  type: "景點",
  typeColor: "",
  desc: "",
  location: "B",
  place: placeB,
};

for (const [mode, expectedTravelMode] of [
  ["drive", "driving"],
  ["walk", "walking"],
  ["transit", "transit"],
]) {
  const routeUrl = new URL(getGoogleMapsRouteUrl(placeA, "A", placeB, "B", mode));
  assert.equal(routeUrl.searchParams.get("api"), "1");
  assert.equal(routeUrl.searchParams.get("travelmode"), expectedTravelMode);
  assert.equal(routeUrl.searchParams.get("origin"), "A");
  assert.equal(routeUrl.searchParams.get("destination"), "B");
  assert.equal(routeUrl.searchParams.get("origin_place_id"), placeA.placeId);
  assert.equal(routeUrl.searchParams.get("destination_place_id"), placeB.placeId);
}

const unavailableTransitPreference = withTravelModePreference(
  { ...origin, travelModeToNext: "drive" },
  "transit",
);
assert.equal(unavailableTransitPreference.travelModeToNext, "transit", "估算失敗仍須保留使用者選擇的 Transit 模式");
assert.equal(unavailableTransitPreference.travelToNext, undefined, "估算失敗不得沿用舊交通方式的估算時間");
assert.equal(unavailableTransitPreference.title, origin.title, "保存交通方式不得改動卡片其他欄位");
const validTransitEstimate = { ...validEstimate, mode: "transit" };
const successfulTransitPreference = withTravelModePreference(
  { ...origin, travelModeToNext: "drive" },
  "transit",
  validTransitEstimate,
);
assert.equal(successfulTransitPreference.travelModeToNext, "transit");
assert.equal(successfulTransitPreference.travelToNext, validTransitEstimate, "有效估算應與交通方式一起保存");
const mismatchedEstimatePreference = withTravelModePreference(origin, "transit", validEstimate);
assert.equal(mismatchedEstimatePreference.travelModeToNext, "transit");
assert.equal(mismatchedEstimatePreference.travelToNext, undefined, "不得把其他交通方式的估算寫入 Transit 路段");

assert.equal(getSavedTravelEstimate(origin, destination), validEstimate);
assert.equal(hasDistinctConfirmedPlaces(origin, destination), true);
assert.equal(hasDistinctConfirmedPlaces(origin, { ...destination, place: placeA }), false);
assert.deepEqual(getTravelTimeWarning(origin, destination, validEstimate), {
  type: "insufficient",
  shortfallMinutes: 11,
});
assert.deepEqual(
  getTravelTimeWarning(
    { ...origin, departureTime: "12:30" },
    destination,
    validEstimate,
  ),
  { type: "conflict" },
);
assert.equal(
  getSavedTravelEstimate(
    { ...origin, travelToNext: { ...validEstimate, expiresAt: "2020-01-01T00:00:00.000Z" } },
    destination,
  ),
  null,
);
assert.equal(
  getSavedTravelEstimate(origin, { ...destination, place: { placeId: "ChIJ-changed" } }),
  null,
);
assert.equal(
  getSavedTravelEstimate(
    {
      ...origin,
      travelToNext: {
        ...validEstimate,
        mode: "transit",
        departureTimeBasis: "10:30",
      },
    },
    destination,
  ),
  null,
);
assert.equal(isFlightConnection(
  { ...origin, travelKind: "flight" },
  destination,
), true);
assert.equal(getSavedTravelEstimate({ ...origin, travelKind: "flight" }, destination), null);
assert.equal(getTravelTimeWarning({ ...origin, travelKind: "flight" }, destination, validEstimate), null);
assert.equal(isIncludedInTravelCalculation({ ...origin, type: "餐飲" }), true);
assert.equal(isIncludedInTravelCalculation({ ...origin, type: "餐飲", includeInTravelCalculation: false }), false);
assert.equal(isIncludedInTravelCalculation({ ...origin, type: "其他" }), false);
assert.equal(isIncludedInTravelCalculation({ ...origin, type: "其他", includeInTravelCalculation: true }), true);
assert.deepEqual(
  getAdjacentTravelOriginIndexesNeedingEstimate([
    { ...origin, travelKind: "flight", travelToNext: undefined },
    destination,
  ], 0),
  [],
);
assert.deepEqual(
  getTravelSegmentsNeedingEstimate(
    [
      { ...origin, travelToNext: undefined },
      { ...destination, type: "其他", includeInTravelCalculation: false },
      { ...destination, title: "C", place: { placeId: "ChIJ-place-c" } },
    ],
    1,
  ),
  [{ originIndex: 0, destinationIndex: 2 }],
);

const placeC = { placeId: "ChIJ-place-c" };
const deleteA = {
  ...origin,
  id: "delete-a",
  travelModeToNext: "transit",
  travelToNext: {
    ...validEstimate,
    mode: "transit",
    destinationKey: getPlaceKey(placeB),
  },
};
const deleteB = {
  ...destination,
  id: "delete-b",
  place: placeB,
  travelToNext: {
    ...validEstimate,
    originKey: getPlaceKey(placeB),
    destinationKey: getPlaceKey(placeC),
  },
};
const deleteC = {
  ...destination,
  id: "delete-c",
  title: "C",
  place: placeC,
};
const beforeMiddleDelete = [deleteA, deleteB, deleteC];
const afterMiddleDelete = invalidateChangedTravelDestinations(
  beforeMiddleDelete,
  [deleteA, deleteC],
);
const legacyDeleteA = { ...deleteA };
delete legacyDeleteA.travelModeToNext;
const afterLegacyMiddleDelete = invalidateChangedTravelDestinations(
  [legacyDeleteA, deleteB, deleteC],
  [legacyDeleteA, deleteC],
);
assert.equal(afterLegacyMiddleDelete[0].travelModeToNext, "transit", "清除舊估算前必須把估算中的交通方式保存為偏好");
assert.equal(afterLegacyMiddleDelete[0].travelToNext, undefined);
assert.equal(afterMiddleDelete[0].travelToNext, undefined, "刪除中間卡片後不得沿用 A→B 舊估算");
assert.equal(afterMiddleDelete[0].travelModeToNext, "transit", "刪除後保留 A 原本的交通方式偏好");
assert.deepEqual(
  getTravelSegmentsAfterDeletion(beforeMiddleDelete, afterMiddleDelete, 1),
  [{ originIndex: 0, destinationIndex: 1 }],
  "刪除 B 後應只重新估算 A→C",
);
assert.equal(getPreferredTravelMode(afterMiddleDelete[0]), "transit");
assert.deepEqual(
  getTravelSegmentsAfterDeletion(beforeMiddleDelete, [deleteB, deleteC], 0),
  [],
  "刪除首卡不應建立新的前向路段",
);
assert.deepEqual(
  getTravelSegmentsAfterDeletion(beforeMiddleDelete, [deleteA, deleteB], 2),
  [],
  "刪除末卡不應重算仍未改變的路段",
);
const excludedMiddle = { ...deleteB, type: "其他", includeInTravelCalculation: false };
assert.deepEqual(
  getTravelSegmentsAfterDeletion(
    [deleteA, excludedMiddle, deleteC],
    [deleteA, deleteC],
    1,
  ),
  [],
  "刪除未納入交通計算的卡片不應觸發路徑估算",
);
assert.deepEqual(
  getTravelSegmentsAfterDeletion(
    beforeMiddleDelete,
    [deleteA, { ...deleteC, place: undefined }],
    1,
  ),
  [],
  "新相鄰路段有未確認地點時不應發出估算",
);
assert.deepEqual(
  getTravelSegmentsAfterDeletion(
    beforeMiddleDelete,
    [{ ...deleteA, travelKind: "flight" }, deleteC],
    1,
  ),
  [],
  "新相鄰路段為航班連接時不應發出估算",
);
assert.match(
  deleteItemBlock,
  /requestTravelEstimate\(\s*origin,\s*destination,\s*mode,\s*activeDay,\s*\{\s*source: "card-delete-auto-route"\s*\},?\s*\)/,
  "刪除流程必須對新相鄰路段發出一次自動估算請求",
);
assert.match(
  deleteItemBlock,
  /travelModeToNext: mode,\s*travelToNext: estimate/,
  "刪除後成功估算的結果必須寫回起點卡片",
);
assert.ok(
  deleteItemBlock.indexOf("requestTravelEstimate(") < deleteItemBlock.indexOf("await onSaveTripDetail("),
  "新估算必須與刪除後的卡片資料一起保存",
);

assert.equal(formatTravelDuration(21 * 60), "21 分鐘");
assert.equal(formatTravelDuration(90 * 60), "1 小時 30 分鐘");
assert.equal(formatTravelDistance(800), "800 公尺");
assert.equal(formatTravelDistance(8_400), "8.4 公里");
const expiredContent = removeExpiredTravelEstimates({
    days: [1],
    daysData: {
      "1": [{
        ...origin,
        travelToNext: {
          ...validEstimate,
          expiresAt: "2020-01-01T00:00:00.000Z",
        },
      }],
    },
  });
assert.equal(expiredContent.daysData["1"][0].travelToNext, undefined);
assert.equal(expiredContent.daysData["1"][0].travelModeToNext, "drive");
assert.equal(getPreferredTravelMode(expiredContent.daysData["1"][0]), "drive");
assert.deepEqual(
  getAdjacentTravelOriginIndexesNeedingEstimate(
    [
      { ...origin, travelToNext: undefined },
      destination,
      { ...destination, title: "C", place: { placeId: "ChIJ-place-c" } },
    ],
    1,
  ),
  [0, 1],
);
assert.deepEqual(
  getAdjacentTravelOriginIndexesNeedingEstimate([origin, destination], 1),
  [],
);
const unchangedContent = { days: [1], daysData: { "1": [{ ...origin, travelToNext: undefined }] } };
assert.equal(removeExpiredTravelEstimates(unchangedContent), unchangedContent);
const legacyContentWithoutDeclaredDays = { daysData: { "1": [{ ...origin }] } };
assert.equal(removeExpiredTravelEstimates(legacyContentWithoutDeclaredDays), legacyContentWithoutDeclaredDays);
const metadataContent = {
  days: [1],
  daysData: { "1": [{ ...origin, travelToNext: undefined }], mode: "guided" },
};
const sanitizedMetadataContent = removeExpiredTravelEstimates(metadataContent);
assert.equal(sanitizedMetadataContent.daysData.mode, "guided");
assert.deepEqual(sanitizedMetadataContent.daysData["1"], metadataContent.daysData["1"]);
const metadataRecord = sanitizeStoredTripRecord({
  meta: { id: "metadata-trip", title: "Metadata Trip", departureDate: "2026-09-12", participants: ["A"], currencyConfig: { code: "TWD", symbol: "NT$" } },
  detail: { id: "metadata-trip", title: "Metadata Trip", departureDate: "2026-09-12", sidebarConfig: [], content: metadataContent },
  editorEmails: [],
  updatedAt: "2026-09-12T00:00:00.000Z",
});
assert.equal(metadataRecord.detail.content.daysData.mode, "guided");
assert.deepEqual(metadataRecord.detail.content.daysData["1"], metadataContent.daysData["1"]);
const expiredRecord = sanitizeStoredTripRecord({
  meta: { id: "test-trip" },
  detail: { id: "test-trip", content: {
    days: [1],
    daysData: { "1": [{
      ...origin,
      travelToNext: { ...validEstimate, expiresAt: "2020-01-01T00:00:00.000Z" },
    }] },
  } },
  editorEmails: [],
  updatedAt: "2026-08-28T00:00:00.000Z",
});
assert.equal(expiredRecord.detail.content.daysData["1"][0].travelToNext, undefined);
assert.equal(expiredRecord.detail.content.daysData["1"][0].travelModeToNext, "drive");

const weatherEnabledSource = {
  ...origin,
  id: "source-id",
  showWeather: true,
  travelModeToNext: "drive",
};
const copiedItem = createItineraryCopy(weatherEnabledSource, "10:00", "11:10", () => "copy-id");
assert.equal(copiedItem.id, "copy-id");
assert.equal(copiedItem.showWeather, true);
assert.equal(copiedItem.place?.placeId, placeA.placeId);
assert.equal(copiedItem.travelToNext, undefined);
assert.equal(copiedItem.travelModeToNext, undefined);

const copiedDays = copyItineraryItemToDays(
  { "2": [destination] },
  [2],
  weatherEnabledSource,
  "10:00",
  "11:10",
  () => "copy-id",
);
assert.equal(copiedDays["2"][0].id, "copy-id");
assert.equal(copiedDays["2"][0].showWeather, true);
assert.deepEqual(getTravelSegmentsNeedingEstimate(copiedDays["2"], 0), [
  { originIndex: 0, destinationIndex: 1 },
]);

console.log("行程交通區段、複製後天氣設定、路線重新估算與時間警告驗證通過。");
