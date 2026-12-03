import assert from "node:assert/strict";

import {
  createPendingItinerarySyncState,
  createSyncedItineraryState,
  isStalePendingAutosyncRevision,
  isStaleQueuedItinerarySave,
} from "../src/services/itinerarySync.ts";

const baseDaysData = {
  "1": [{ id: "base-card", title: "Base" }],
};
const firstPendingDaysData = {
  "1": [{ id: "first-pending-card", title: "First pending" }],
};
const secondPendingDaysData = {
  "1": [{ id: "second-pending-card", title: "Second pending" }],
};
const baseCloudUpdatedAt = "2026-12-01T00:00:00.000Z";

const first = createPendingItinerarySyncState(
  "trip-r1-r2",
  baseCloudUpdatedAt,
  baseDaysData,
  firstPendingDaysData,
);
const second = createPendingItinerarySyncState(
  "trip-r1-r2",
  baseCloudUpdatedAt,
  baseDaysData,
  secondPendingDaysData,
  first,
);

assert.notEqual(first.revision, second.revision);
assert.equal(isStalePendingAutosyncRevision(first, first.revision), false,
  "the captured source revision remains current until replaced");
assert.equal(isStalePendingAutosyncRevision(second, first.revision), true,
  "a newer Pending revision invalidates an older queued autosync");
assert.equal(isStalePendingAutosyncRevision(second, second.revision), false,
  "the newest Pending revision remains eligible");
assert.equal(isStalePendingAutosyncRevision(null, first.revision), true,
  "a settled or missing Pending state invalidates the queued autosync");

assert.equal(isStaleQueuedItinerarySave(second, firstPendingDaysData), true,
  "an older queued payload must not replace newer Pending data");
assert.equal(isStaleQueuedItinerarySave(second, secondPendingDaysData), false,
  "a queued payload matching the newest Pending data remains eligible");

const synced = createSyncedItineraryState(
  "trip-r1-r2",
  "2026-12-03T00:00:00.000Z",
  secondPendingDaysData,
  3,
);
assert.equal(isStalePendingAutosyncRevision(synced, second.revision), true,
  "settlement invalidates any still-queued autosync for the former Pending revision");

console.log("Pending autosync source revision and queued payload stale guards PASS.");
