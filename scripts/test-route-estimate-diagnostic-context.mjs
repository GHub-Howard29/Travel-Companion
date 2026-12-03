import assert from "node:assert/strict";
import {
  appendRouteEstimateReadbackContexts,
  consumeRouteEstimateReadbackContexts,
  compareRouteEstimatePersistence,
} from "../src/utils/routeEstimateDiagnosticContext.ts";

const context = (tripId, estimateRef, revision = 4, createdAt = 1_000) => ({
  tripId, estimateRef, revision, createdAt, diagnostic: { estimateRef },
});

const accumulated = appendRouteEstimateReadbackContexts([], [
  context("trip-a", "estimate-a"),
  context("trip-a", "estimate-b"),
  context("trip-a", "estimate-c"),
], { now: 1_000 });
assert.equal(accumulated.contexts.length, 3, "multiple Saves for one Trip must accumulate");
assert.equal(accumulated.incomplete, false);

const duplicate = appendRouteEstimateReadbackContexts(accumulated.contexts, [
  context("trip-a", "estimate-b", 5, 1_100),
], { now: 1_100 });
assert.equal(duplicate.contexts.length, 3, "same Trip + estimateRef must dedupe");
assert.equal(duplicate.duplicateCount, 1);

const withTripB = appendRouteEstimateReadbackContexts(duplicate.contexts, [
  context("trip-b", "estimate-d"),
], { now: 1_200 });
assert.equal(withTripB.contexts.length, 4);

const noCloud = consumeRouteEstimateReadbackContexts(withTripB.contexts, {
  tripId: "trip-a", revision: 5, cloudSnapshotAvailable: false, now: 1_300,
});
assert.equal(noCloud.consumed.length, 0, "Local/Pending/null/failed snapshot must not consume");
assert.equal(noCloud.contexts.length, 4);

const staleRevision = consumeRouteEstimateReadbackContexts(withTripB.contexts, {
  tripId: "trip-a", revision: 4, cloudSnapshotAvailable: true, now: 1_300,
});
assert.equal(staleRevision.consumed.length, 0, "same or stale revision must not consume");

const tripACloud = consumeRouteEstimateReadbackContexts(withTripB.contexts, {
  tripId: "trip-a", revision: 5, cloudSnapshotAvailable: true, now: 1_300,
});
assert.deepEqual(tripACloud.consumed.map((item) => item.estimateRef), ["estimate-a", "estimate-b", "estimate-c"]);
assert.deepEqual(tripACloud.contexts.map((item) => item.tripId), ["trip-b"], "Trip A hydration must retain Trip B context");

const bounded = appendRouteEstimateReadbackContexts([], [
  context("trip-a", "a"), context("trip-a", "b"), context("trip-a", "c"),
], { now: 1_000, maxCount: 2 });
assert.equal(bounded.contexts.length, 2, "capacity must never evict still-pending contexts");
assert.equal(bounded.rejectedCount, 1);
assert.equal(bounded.rejectedContexts[0].estimateRef, "c");
assert.equal(bounded.incomplete, true, "capacity overflow must mark coverage incomplete");

const expired = appendRouteEstimateReadbackContexts([context("trip-a", "expired", 1, 0)], [
  context("trip-a", "new"),
], { now: 2_000, ttlMs: 1_000 });
assert.equal(expired.contexts.length, 1);
assert.equal(expired.expiredCount, 1);
assert.equal(expired.expiredContexts[0].estimateRef, "expired");
assert.equal(expired.incomplete, true, "TTL cleanup must mark coverage incomplete");

const estimate = {
  mode: "transit",
  durationSeconds: 3_600,
  distanceMeters: 12_000,
  originKey: "origin-key",
  destinationKey: "destination-key",
  queriedAt: "2026-12-01T10:00:00.000Z",
  expiresAt: "2026-12-05T10:00:00.000Z",
  departureTimeBasis: "09:30",
  transitDaytimeFallback: false,
  transitVehicle: "rail",
};
const baseline = {
  originCardRef: "opaque-origin",
  destinationCardRef: "opaque-destination",
  estimate,
};
const cloud = {
  originCardRef: "opaque-origin",
  destinationCardRef: "opaque-destination",
  estimate: { ...estimate },
};
assert.deepEqual(compareRouteEstimatePersistence(baseline, cloud, Date.parse("2026-12-03T00:00:00.000Z")), {
  result: "matched", expiryValid: true, originKeyMatches: true, destinationKeyMatches: true, departureTimeBasisMatches: true,
});

for (const [field, value] of [
  ["originKey", "different-origin"],
  ["destinationKey", "different-destination"],
  ["mode", "drive"],
  ["durationSeconds", 3_601],
  ["distanceMeters", 12_001],
  ["expiresAt", "2026-12-06T10:00:00.000Z"],
  ["departureTimeBasis", "09:31"],
]) {
  const changed = { ...estimate, [field]: value };
  const result = compareRouteEstimatePersistence(baseline, { ...cloud, estimate: changed }, Date.parse("2026-12-03T00:00:00.000Z"));
  assert.equal(result.result, "mismatch", `${field} changes must be detected`);
}

const changedOriginIdentity = compareRouteEstimatePersistence(baseline, {
  ...cloud, originCardRef: "different-origin-ref",
}, Date.parse("2026-12-03T00:00:00.000Z"));
assert.equal(changedOriginIdentity.result, "mismatch");
const changedDestinationIdentity = compareRouteEstimatePersistence(baseline, {
  ...cloud, destinationCardRef: "different-destination-ref",
}, Date.parse("2026-12-03T00:00:00.000Z"));
assert.equal(changedDestinationIdentity.result, "mismatch");

const expiredButEqual = compareRouteEstimatePersistence(baseline, cloud, Date.parse("2026-12-06T00:00:00.000Z"));
assert.equal(expiredButEqual.result, "matched", "expired content can still be equal");
assert.equal(expiredButEqual.expiryValid, false, "expiry validity is independent of content equality");

const missingBaseline = compareRouteEstimatePersistence({ ...baseline, estimate: undefined }, cloud);
assert.equal(missingBaseline.result, "unknown");
const missingEndpoint = compareRouteEstimatePersistence({ ...baseline, destinationCardRef: null }, cloud);
assert.equal(missingEndpoint.result, "unknown");
const missingCloud = compareRouteEstimatePersistence(baseline, { ...cloud, estimate: undefined });
assert.equal(missingCloud.result, "unknown");
const missingRequiredField = compareRouteEstimatePersistence(baseline, {
  ...cloud, estimate: { ...estimate, originKey: "" },
});
assert.equal(missingRequiredField.result, "unknown");
const missingTransitBasis = compareRouteEstimatePersistence(baseline, {
  ...cloud, estimate: { ...estimate, departureTimeBasis: undefined },
});
assert.equal(missingTransitBasis.result, "unknown");

const nonTransitEstimate = { ...estimate, mode: "drive", departureTimeBasis: undefined };
const nonTransitBaseline = { ...baseline, estimate: nonTransitEstimate };
const nonTransitCloud = { ...cloud, estimate: { ...nonTransitEstimate } };
const nonTransitEquality = compareRouteEstimatePersistence(nonTransitBaseline, nonTransitCloud);
assert.equal(nonTransitEquality.result, "matched", "non-transit estimates must not require a transit departure basis");
assert.equal(nonTransitEquality.departureTimeBasisMatches, null, "non-transit departure basis is not comparable");

const provenanceOnlyChange = compareRouteEstimatePersistence(baseline, {
  ...cloud,
  estimate: { ...estimate, queriedAt: "2026-12-02T12:00:00.000Z", transitDaytimeFallback: true, transitVehicle: "bus" },
});
assert.equal(provenanceOnlyChange.result, "matched", "queriedAt/fallback/vehicle remain provenance, not equality fields");

console.log("Route Estimate context lifecycle and persistence equality tests passed.");
