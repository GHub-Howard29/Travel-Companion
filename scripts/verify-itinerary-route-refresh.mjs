import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { refreshItineraryRoutes } from "../src/utils/itineraryRouteRefresh.ts";

const estimate = (mode = "drive", durationMinutes = 20) => ({
  mode,
  durationSeconds: durationMinutes * 60,
  distanceMeters: 5_000,
  originKey: "place:origin-place-123",
  destinationKey: "place:destination-place-456",
  queriedAt: "2026-12-10T00:00:00.000Z",
  expiresAt: "2099-12-31T23:59:59.000Z",
  ...(mode === "transit" ? { departureTimeBasis: "09:00" } : {}),
});
const item = (id, placeId, time = "09:00", departureTime = time) => ({
  id,
  title: id,
  type: "景點",
  typeColor: "",
  desc: "",
  location: id,
  time,
  departureTime,
  place: { placeId },
});
const resolverResult = estimate();

let calls = 0;
const cacheHitItems = [
  { ...item("A", "origin-place-123"), travelModeToNext: "drive", travelToNext: estimate() },
  item("B", "destination-place-456"),
];
const cacheHit = await refreshItineraryRoutes(cacheHitItems, {
  isOnline: true,
  resolveEstimate: async () => {
    calls += 1;
    return estimate();
  },
});
assert.equal(cacheHit.eligibleSegments, 1);
assert.equal(cacheHit.cacheHits, 1);
assert.equal(cacheHit.refreshedSegments.length, 0);
assert.equal(calls, 0, "有效卡片快取命中時不得呼叫 Route Edge");

const fetchResult = await refreshItineraryRoutes([
  { ...item("A", "origin-place-123"), travelModeToNext: "walk" },
  item("B", "destination-place-456"),
], {
  isOnline: true,
  resolveEstimate: async (_origin, _destination, mode) => {
    calls += 1;
    return { ...resolverResult, mode };
  },
});
assert.equal(fetchResult.refreshedSegments.length, 1);
assert.equal(fetchResult.items[0].travelToNext.mode, "walk");
assert.equal(fetchResult.items[0].travelModeToNext, "walk");

const manualEstimate = { ...estimate("transit"), departureTimeBasis: "08:00" };
const manualResult = await refreshItineraryRoutes([
  {
    ...item("A", "origin-place-123", "09:00", "09:00"),
    travelModeToNext: "transit",
    manualTravelDurationMinutes: 23,
    travelToNext: manualEstimate,
  },
  item("B", "destination-place-456"),
], {
  isOnline: true,
  resolveEstimate: async () => {
    calls += 1;
    throw new Error("manual route must not query provider");
  },
});
assert.equal(manualResult.manualSegments, 1);
assert.equal(manualResult.refreshedSegments.length, 0);
assert.equal(manualResult.items[0].manualTravelDurationMinutes, 23);
assert.equal(manualResult.items[0].travelToNext, undefined);
assert.equal(calls, 1, "日本人工 Transit 時間不得呼叫 Route Edge");

const partial = await refreshItineraryRoutes([
  { ...item("A", "origin-place-123"), travelModeToNext: "drive" },
  { ...item("B", "middle-place-123"), travelModeToNext: "walk", travelToNext: { ...estimate(), expiresAt: "2020-01-01T00:00:00.000Z" } },
  item("C", "destination-place-456"),
], {
  isOnline: true,
  resolveEstimate: async (_origin, _destination, mode) => {
    if (mode === "walk") throw new Error("one segment failed");
    return { ...estimate(mode), originKey: "place:origin-place-123", destinationKey: "place:middle-place-123" };
  },
});
assert.equal(partial.refreshedSegments.length, 1);
assert.equal(partial.failedSegments.length, 1);
assert.equal(partial.items[0].travelToNext.mode, "drive");
assert.equal(partial.items[1].travelToNext, undefined, "失敗路段不可保留過期估算");
assert.equal(partial.items[1].travelModeToNext, "walk");

const ineligible = await refreshItineraryRoutes([
  { ...item("A", "same-place-12345"), travelModeToNext: "drive" },
  { ...item("B", "same-place-12345"), travelKind: "flight" },
  item("C", "other-place-12345"),
], {
  isOnline: true,
  resolveEstimate: async () => {
    calls += 1;
    return estimate();
  },
});
assert.equal(ineligible.eligibleSegments, 0);
assert.equal(ineligible.refreshedSegments.length, 0);

const itineraryPage = readFileSync(
  resolve(import.meta.dirname, "../src/components/ItineraryPage.tsx"),
  "utf8",
);
assert.match(itineraryPage, /onClick=\{\(\) => void refreshCurrentDayRoutes\(\)\}/);
assert.match(itineraryPage, /重整路線[\s\S]{0,700}調整順序/);
assert.match(itineraryPage, /refreshItineraryRoutes\(sourceItems/);
assert.match(itineraryPage, /routeRefreshNotice/);
assert.match(itineraryPage, /failedRouteLabels/);
const routeRefreshBlock = itineraryPage.slice(
  itineraryPage.indexOf("const refreshCurrentDayRoutes"),
  itineraryPage.indexOf("const queryTravelMode"),
);
assert.match(routeRefreshBlock, /hasManagedTripLease/);
assert.match(routeRefreshBlock, /onSaveTripDetail/);
assert.match(routeRefreshBlock, /routeEstimateDiagnostics/);

console.log("每日路線重整 cache-first、人工 Transit、部分失敗及資格過濾驗證通過。");
