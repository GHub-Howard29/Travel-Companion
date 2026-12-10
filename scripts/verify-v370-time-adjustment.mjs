import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  adjustTimePreviewArrival,
  calculateTimeAdjustment,
  materializeTimeAdjustmentEstimates,
} from "../src/utils/itineraryTimeAdjustment.ts";
import { getItineraryDayDate, getLunarDateLabel } from "../src/utils/itineraryDate.ts";

const estimate = (minutes) => ({
  mode: "drive",
  durationSeconds: minutes * 60,
  distanceMeters: 1_000,
  originKey: "place:a",
  destinationKey: "place:b",
  queriedAt: "2026-09-08T00:00:00.000Z",
  expiresAt: "2026-09-09T00:00:00.000Z",
});
const item = (title, time, departureTime) => ({ time, departureTime, title, type: "景點", typeColor: "", desc: "", location: title });
const withPlace = (entry, id) => ({ ...entry, place: { placeId: `place-${id.padEnd(10, "0")}` } });
const route = async () => estimate(21);

const japanTransitItem = (entry, id, manualTravelDurationMinutes) => ({
  ...withPlace(entry, id),
  travelModeToNext: "transit",
  ...(manualTravelDurationMinutes === undefined ? {} : { manualTravelDurationMinutes }),
});

const adjusted = await calculateTimeAdjustment([
  withPlace(item("A", "09:00", "10:15"), "a"),
  withPlace(item("B", "11:00", "12:30"), "b"),
  withPlace(item("C", "13:00", "13:00"), "c"),
], 0, "09:30", "10:30", route);
assert.equal(adjusted.blocker, null);
assert.deepEqual(adjusted.items.map(({ time, departureTime }) => [time, departureTime]), [
  ["09:30", "10:30"], ["11:00", "12:30"], ["13:00", "13:00"],
]);

const boundary = await calculateTimeAdjustment([withPlace(item("A", "09:00", "10:00"), "boundary-a"), withPlace(item("B", "10:00", "10:00"), "boundary-b")], 0, "09:00", "10:00", async () => estimate(30));
assert.equal(boundary.items[1].time, "10:30");
const midnight = await calculateTimeAdjustment([withPlace(item("A", "20:00", "23:50"), "midnight-a"), withPlace(item("B", "23:00", "23:30"), "midnight-b")], 0, "20:00", "23:50", async () => estimate(20));
assert.match(midnight.blocker.message, /跨越午夜/);
const missing = await calculateTimeAdjustment([item("A", "09:00", "10:00"), item("B", "", "11:00")], 0, "09:00", "10:00", route);
assert.match(missing.blocker.message, /到達時間/);

let invalidRangeRouteCalls = 0;
const invalidRange = await calculateTimeAdjustment(
  [item("A", "09:50", "10:30"), item("B", "11:30", "12:30")],
  0,
  "09:50",
  "08:30",
  async () => {
    invalidRangeRouteCalls += 1;
    return estimate(21);
  },
);
assert.match(invalidRange.blocker.message, /不可早於/);
assert.equal(invalidRangeRouteCalls, 0);

const estimateCallsWithMissingPlace = [];
const missingPlaceSource = [
  { ...item("A", "08:00", "09:00"), place: { placeId: "place-aaaaaaaaaa" } },
  { ...item("B", "10:00", "10:30"), place: undefined },
  { ...item("C", "11:00", "11:30"), place: { placeId: "place-cccccccccc" } },
];
const inferredMissingPlace = await calculateTimeAdjustment(
  missingPlaceSource,
  0,
  "08:00",
  "10:00",
  async (originIndex, origin, destination) => {
    estimateCallsWithMissingPlace.push([originIndex, origin.title, destination.title]);
    return estimate(20);
  },
);
assert.equal(inferredMissingPlace.blocker, null);
assert.deepEqual(
  inferredMissingPlace.items.map(({ time, departureTime }) => [time, departureTime]),
  [["08:00", "10:00"], ["11:00", "11:30"], ["12:00", "12:30"]],
);
assert.deepEqual(estimateCallsWithMissingPlace, []);
assert.equal(inferredMissingPlace.segments.length, 0);

const japanManualSource = [
  japanTransitItem(item("日本起點", "09:00", "09:00"), "manual-japan-a", 23),
  withPlace(item("日本目的地", "09:20", "10:00"), "manual-japan-b"),
];
let japanManualResolverCalls = 0;
const japanManualPreview = await calculateTimeAdjustment(
  japanManualSource,
  0,
  "09:00",
  "09:00",
  async () => {
    japanManualResolverCalls += 1;
    return estimate(45);
  },
);
assert.equal(japanManualPreview.blocker, null);
assert.equal(japanManualResolverCalls, 0, "日本人工分鐘可用時不應呼叫 Google Routes resolver");
assert.deepEqual(
  japanManualPreview.items.map(({ time, departureTime }) => [time, departureTime]),
  [["09:00", "09:00"], ["09:23", "10:03"]],
);
assert.deepEqual(japanManualPreview.segments, [
  { originIndex: 0, destinationIndex: 1, kind: "manual", durationMinutes: 23 },
  { originIndex: 1, destinationIndex: 2, kind: "estimate", estimate: null },
].filter((segment) => segment.kind === "manual"));
const japanManualMaterialized = materializeTimeAdjustmentEstimates(japanManualPreview);
assert.equal(japanManualMaterialized[0].manualTravelDurationMinutes, 23);
assert.equal(japanManualMaterialized[0].travelToNext, undefined, "人工分鐘不得 materialize 成 Google estimate");

const japanManualArrivalAdjustment = adjustTimePreviewArrival(
  japanManualSource,
  japanManualPreview,
  1,
  "09:30",
);
assert.equal(japanManualArrivalAdjustment.blocker, null);
assert.equal(japanManualArrivalAdjustment.items[1].time, "09:30");

const japanManualPropagationSource = [
  japanTransitItem(item("日本起點", "09:00", "09:00"), "manual-propagate-a", 23),
  withPlace(item("日本目的地", "09:20", "10:00"), "manual-propagate-b"),
  withPlace(item("後續站", "11:00", "11:30"), "manual-propagate-c"),
];
const japanManualPropagationPreview = await calculateTimeAdjustment(
  japanManualPropagationSource,
  0,
  "09:00",
  "09:00",
  async () => estimate(10),
);
assert.equal(japanManualPropagationPreview.blocker, null);
assert.equal(japanManualPropagationPreview.segments[0]?.kind, "manual");
assert.equal(japanManualPropagationPreview.segments[1]?.kind, "estimate");
const japanManualPropagationAdjusted = adjustTimePreviewArrival(
  japanManualPropagationSource,
  japanManualPropagationPreview,
  1,
  "09:30",
);
assert.equal(japanManualPropagationAdjusted.blocker, null);
assert.deepEqual(
  japanManualPropagationAdjusted.items.map(({ time }) => time),
  ["09:00", "09:30", "10:30"],
);

const japanManualMidnight = await calculateTimeAdjustment(
  [
    japanTransitItem(item("日本起點", "23:30", "23:45"), "manual-midnight-a", 20),
    withPlace(item("日本目的地", "23:55", "23:55"), "manual-midnight-b"),
  ],
  0,
  "23:30",
  "23:45",
  async () => {
    throw new Error("人工路段不可呼叫 Google resolver");
  },
);
assert.match(japanManualMidnight.blocker?.message ?? "", /跨越午夜/);

const invalidManualFallback = await calculateTimeAdjustment(
  [
    japanTransitItem(item("日本起點", "09:00", "09:00"), "manual-invalid-a", 0),
    withPlace(item("日本目的地", "09:30", "10:00"), "manual-invalid-b"),
  ],
  0,
  "09:00",
  "09:00",
  async () => estimate(17),
);
assert.equal(invalidManualFallback.blocker, null);
assert.equal(invalidManualFallback.segments[0]?.kind, "estimate");
assert.equal(invalidManualFallback.items[1].time, "09:30");

let samePlaceManualResolverCalls = 0;
const samePlaceManual = await calculateTimeAdjustment(
  [
    {
      ...japanTransitItem(item("同一地點起點", "09:00", "09:00"), "same-place-manual-a", 23),
      place: { placeId: "same-place-confirmed-1234" },
    },
    {
      ...withPlace(item("同一地點目的地", "09:20", "10:00"), "same-place-manual-b"),
      place: { placeId: "same-place-confirmed-1234" },
    },
  ],
  0,
  "09:00",
  "09:00",
  async () => {
    samePlaceManualResolverCalls += 1;
    return estimate(19);
  },
);
assert.equal(samePlaceManual.blocker, null);
assert.equal(samePlaceManualResolverCalls, 0);
assert.equal(samePlaceManual.segments.length, 0, "相同 Place 不得建立人工交通 segment");
assert.equal(samePlaceManual.items[1].time, "09:20", "相同 Place 沿用目的卡片原始 reserved gap");

const skipped = await calculateTimeAdjustment([
  withPlace(item("A", "09:00", "10:00"), "skip-a"),
  { ...item("B", "", ""), type: "其他", includeInTravelCalculation: false },
  withPlace(item("C", "11:30", "12:00"), "skip-c"),
], 0, "09:00", "10:00", route);
assert.equal(skipped.blocker, null);
assert.equal(skipped.segments.length, 1);
assert.equal(skipped.segments[0].originIndex, 0);
assert.equal(skipped.segments[0].destinationIndex, 2);
assert.equal(skipped.items[1].time, "");
assert.equal(skipped.items[2].time, "10:30");

const manuallyDelayed = adjustTimePreviewArrival(
  [
    withPlace(item("A", "09:00", "10:00"), "delay-a"),
    withPlace(item("B", "11:00", "12:00"), "delay-b"),
    withPlace(item("C", "13:00", "13:30"), "delay-c"),
  ],
  await calculateTimeAdjustment(
    [
      withPlace(item("A", "09:00", "10:00"), "delay-a"),
      withPlace(item("B", "11:00", "12:00"), "delay-b"),
      withPlace(item("C", "13:00", "13:30"), "delay-c"),
    ],
    0,
    "09:00",
    "10:00",
    route,
  ),
  1,
  "12:00",
);
assert.equal(manuallyDelayed.blocker, null);
assert.equal(manuallyDelayed.items[1].time, "12:00");
assert.equal(manuallyDelayed.items[1].departureTime, "13:00");
assert.equal(manuallyDelayed.items[2].time, "13:30");

const missingPlaceManual = adjustTimePreviewArrival(
  missingPlaceSource,
  inferredMissingPlace,
  1,
  "11:30",
);
assert.equal(missingPlaceManual.blocker, null);
assert.deepEqual(
  missingPlaceManual.items.map(({ time, departureTime }) => [time, departureTime]),
  [["08:00", "10:00"], ["11:30", "12:00"], ["12:30", "13:00"]],
);

const minuteSource = [
  withPlace(item("A", "14:00", "14:00"), "minute-a"),
  withPlace(item("B", "14:30", "15:00"), "minute-b"),
];
const minutePreview = await calculateTimeAdjustment(
  minuteSource,
  0,
  "14:00",
  "14:00",
  async () => estimate(10),
);
for (const requested of ["14:10", "14:11", "14:30", "14:31"]) {
  const minuteAdjusted = adjustTimePreviewArrival(minuteSource, minutePreview, 1, requested);
  assert.equal(minuteAdjusted.blocker, null, `可行的手動分鐘應接受：${requested}`);
  assert.equal(minuteAdjusted.items[1].time, requested);
}
const impossibleMinute = adjustTimePreviewArrival(minuteSource, minutePreview, 1, "14:09");
assert.match(impossibleMinute.blocker.message, /交通時間/);

const repeatSource = [
  withPlace(item("A", "09:00", "10:00"), "repeat-a"),
  withPlace(item("B", "10:30", "11:30"), "repeat-b"),
  withPlace(item("C", "12:00", "13:00"), "repeat-c"),
];
const repeatPreview = await calculateTimeAdjustment(
  repeatSource,
  0,
  "09:00",
  "10:00",
  async () => estimate(10),
);
const firstManual = adjustTimePreviewArrival(repeatSource, repeatPreview, 1, "11:00");
assert.equal(firstManual.blocker, null);
assert.deepEqual(
  [firstManual.items[1].time, firstManual.items[1].departureTime, firstManual.items[2].time, firstManual.items[2].departureTime],
  ["11:00", "12:00", "12:30", "13:30"],
);
const secondManual = adjustTimePreviewArrival(repeatSource, firstManual, 1, "10:30");
assert.equal(secondManual.blocker, null);
assert.deepEqual(
  [secondManual.items[1].time, secondManual.items[1].departureTime, secondManual.items[2].time, secondManual.items[2].departureTime],
  ["10:30", "11:30", "12:00", "13:00"],
);

const acceptedSource = [
  withPlace({ ...item("A", "09:00", "10:00"), id: "accepted-a" }, "accepted-a"),
  withPlace({ ...item("B", "10:30", "11:30"), id: "accepted-b" }, "accepted-b"),
  withPlace({ ...item("C", "12:00", "13:00"), id: "accepted-c" }, "accepted-c"),
];
const acceptedInitial = await calculateTimeAdjustment(
  acceptedSource,
  0,
  "09:00",
  "10:00",
  async () => estimate(10),
);
const acceptedAtB = adjustTimePreviewArrival(acceptedSource, acceptedInitial, 1, "11:00");
assert.equal(acceptedAtB.blocker, null);
const acceptedTimeById = new Map([["accepted-b", { time: "11:00", departureTime: "12:00" }]]);
const upstreamKeepsAcceptedB = adjustTimePreviewArrival(
  acceptedSource,
  acceptedAtB,
  0,
  "09:30",
  acceptedTimeById,
);
assert.equal(upstreamKeepsAcceptedB.blocker, null);
assert.deepEqual(
  [upstreamKeepsAcceptedB.items[1].time, upstreamKeepsAcceptedB.items[1].departureTime],
  ["11:00", "12:00"],
  "上游提早時仍須保留已接受站點時間",
);
const upstreamAdjustedFirst = adjustTimePreviewArrival(
  acceptedSource,
  acceptedInitial,
  0,
  "09:30",
);
const acceptedAfterUpstream = new Map([[
  "accepted-b",
  {
    time: upstreamAdjustedFirst.items[1].time,
    departureTime: upstreamAdjustedFirst.items[1].departureTime,
  },
]]);
const upstreamAdjustedAgain = adjustTimePreviewArrival(
  acceptedSource,
  upstreamAdjustedFirst,
  0,
  "09:45",
  acceptedAfterUpstream,
);
assert.equal(upstreamAdjustedAgain.blocker, null);
assert.deepEqual(
  [upstreamAdjustedAgain.items[1].time, upstreamAdjustedAgain.items[1].departureTime],
  [upstreamAdjustedFirst.items[1].time, upstreamAdjustedFirst.items[1].departureTime],
  "先調整前站、再接受後站後，後站時間仍須固定",
);
const upstreamConflictsWithAcceptedB = adjustTimePreviewArrival(
  acceptedSource,
  acceptedAtB,
  0,
  "10:00",
  acceptedTimeById,
);
assert.match(upstreamConflictsWithAcceptedB.blocker?.message ?? "", /已接受/);
assert.deepEqual(
  [upstreamConflictsWithAcceptedB.items[1].time, upstreamConflictsWithAcceptedB.items[1].departureTime],
  ["11:00", "12:00"],
  "上游變更不可靜默覆蓋已接受站點時間",
);
const repreviewKeepsAcceptedB = await calculateTimeAdjustment(
  acceptedSource,
  0,
  "09:30",
  "10:30",
  async () => estimate(10),
  acceptedTimeById,
);
assert.equal(repreviewKeepsAcceptedB.blocker, null);
assert.deepEqual(
  [repreviewKeepsAcceptedB.items[1].time, repreviewKeepsAcceptedB.items[1].departureTime],
  ["11:00", "12:00"],
  "重新預覽也必須保留已接受站點時間",
);
const repreviewConflictsWithAcceptedB = await calculateTimeAdjustment(
  acceptedSource,
  0,
  "10:00",
  "11:00",
  async () => estimate(10),
  acceptedTimeById,
);
assert.match(repreviewConflictsWithAcceptedB.blocker?.message ?? "", /已接受/);

const validDriveEstimate = {
  mode: "drive",
  durationSeconds: 1_200,
  distanceMeters: 5_000,
  originKey: "place:place-origin-123",
  destinationKey: "place:place-destination-456",
  queriedAt: "2026-10-01T00:00:00.000Z",
  expiresAt: "2099-10-02T00:00:00.000Z",
};
const routeItems = [
  {
    ...item("A", "09:00", "10:00"),
    place: { placeId: "place-origin-123" },
  },
  {
    ...item("B", "10:30", "11:30"),
    place: { placeId: "place-destination-456" },
  },
];
const committedDrive = materializeTimeAdjustmentEstimates({
  items: routeItems,
  segments: [{ originIndex: 0, destinationIndex: 1, estimate: validDriveEstimate }],
  blocker: null,
});
assert.deepEqual(committedDrive[0].travelToNext, validDriveEstimate);
assert.equal(committedDrive[0].travelModeToNext, "drive");
assert.throws(
  () => materializeTimeAdjustmentEstimates({
    items: routeItems,
    segments: [{
      originIndex: 0,
      destinationIndex: 1,
      estimate: { ...validDriveEstimate, destinationKey: "place:unexpected" },
    }],
    blocker: null,
  }),
  /交通區段已失效/,
);

const staleTransitEstimate = {
  ...validDriveEstimate,
  mode: "transit",
  departureTimeBasis: "09:30",
  expiresAt: "2020-01-01T00:00:00.000Z",
};
const committedTransit = materializeTimeAdjustmentEstimates({
  items: routeItems,
  segments: [{ originIndex: 0, destinationIndex: 1, estimate: staleTransitEstimate }],
  blocker: null,
});
assert.deepEqual(committedTransit[0].travelToNext, staleTransitEstimate);
assert.equal(committedTransit[0].travelModeToNext, "transit");

assert.equal(getItineraryDayDate("2026-09-08", 1), "2026-09-08");
assert.equal(getItineraryDayDate("2026-09-08", 2), "2026-09-09");
assert.equal(getItineraryDayDate("2026-12-31", 2), "2027-01-01");
assert.equal(getItineraryDayDate("2024-02-28", 2), "2024-02-29");
assert.equal(getItineraryDayDate("2026-02-29", 1), null);
assert.equal(getLunarDateLabel("2026-09-08"), "七月廿七");
assert.equal(getLunarDateLabel("2026-09-09"), "七月廿八");
assert.equal(getLunarDateLabel("2026-02-29"), null);
assert.equal(getLunarDateLabel("invalid"), null);

const itineraryPage = readFileSync(
  resolve(import.meta.dirname, "../src/components/ItineraryPage.tsx"),
  "utf8",
);
assert.match(itineraryPage, /acceptedTimeAdjustmentValues/);
assert.match(itineraryPage, /manualTimeAdjustmentValues/);
assert.match(itineraryPage, /fixedTimeById/);
assert.match(itineraryPage, /維持不變｜到達 \{originalEvent\?\.time/);

console.log("V3.11.4 批次時間連動與交通估算沿用驗證通過。");
