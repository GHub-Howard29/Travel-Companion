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
} from "../src/utils/itineraryTravel.ts";
import { sanitizeStoredTripRecord } from "../src/storage/tripStorage.ts";
import {
  copyItineraryItemToDays,
  createItineraryCopy,
  invalidateChangedTravelDestinations,
} from "../src/utils/itineraryOrder.ts";

const itineraryPage = readFileSync(
  resolve(import.meta.dirname, "../src/components/ItineraryPage.tsx"),
  "utf8",
);
const deleteItemBlock = itineraryPage.slice(
  itineraryPage.indexOf("const deleteItem = async"),
  itineraryPage.indexOf("const renderItemForm ="),
);
assert.match(
  deleteItemBlock,
  /getTravelSegmentsAfterDeletion/,
  "刪除卡片後必須找出新相鄰路段並觸發自動估算",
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
