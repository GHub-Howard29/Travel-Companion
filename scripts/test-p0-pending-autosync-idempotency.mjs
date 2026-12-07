import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createPendingItinerarySyncState,
  disableWeatherForMatchingTargets,
  isStaleQueuedItinerarySave,
  isStalePendingAutosyncRevision,
  mergeItineraryDaysData,
  reconcilePendingItinerarySyncState,
  shouldSkipDuplicateItinerarySave,
} from "../src/services/itinerarySync.ts";

const baseline = { "1": [{ id: "card-a", title: "A" }] };
const changed = { "1": [{ id: "card-a", title: "A edited" }] };
const weatherTarget = { cardId: "card-a", placeId: "place-a", forecastDate: "2099-12-31", arrivalTime: "08:00", departureTime: "09:00" };
const weatherTrip = (card) => ({ departureDate: "2099-12-31", content: { daysData: { "1": [card] } } });
const weatherCard = { id: "card-a", title: "Keep this title", showWeather: true, time: "08:00", departureTime: "09:00", place: { placeId: "place-a" } };
const getWeatherDate = (departureDate, dayKey) => dayKey === "1" ? departureDate : null;
const weatherDisabled = disableWeatherForMatchingTargets(weatherTrip(weatherCard), [weatherTarget], getWeatherDate);
assert.equal(weatherDisabled?.["1"][0].showWeather, false, "a still-matching ineligible card is disabled");
assert.equal(weatherDisabled?.["1"][0].title, "Keep this title", "Weather mutation preserves unrelated card fields");
assert.equal(disableWeatherForMatchingTargets(weatherTrip({ ...weatherCard, place: { placeId: "place-b" } }), [weatherTarget], getWeatherDate), null,
  "a changed place makes the old Weather result a no-op");
assert.equal(disableWeatherForMatchingTargets(weatherTrip({ ...weatherCard, time: "10:00" }), [weatherTarget], getWeatherDate), null,
  "a changed arrival time makes the old Weather result a no-op");
assert.equal(disableWeatherForMatchingTargets(weatherTrip({ ...weatherCard, departureTime: "11:00" }), [weatherTarget], getWeatherDate), null,
  "a changed departure time makes the old Weather result a no-op");
assert.equal(disableWeatherForMatchingTargets({ ...weatherTrip(weatherCard), departureDate: "2100-01-01" }, [weatherTarget], getWeatherDate), null,
  "a changed forecast date makes the old Weather result a no-op");
assert.equal(disableWeatherForMatchingTargets({ departureDate: "2099-12-31", content: { daysData: { "1": [] } } }, [weatherTarget], getWeatherDate), null,
  "a deleted card makes the old Weather result a no-op");
assert.equal(disableWeatherForMatchingTargets(weatherTrip({ ...weatherCard, showWeather: false }), [weatherTarget], getWeatherDate), null,
  "a card whose Weather option is already disabled is a no-op");
const state = (status, pendingDaysData) => ({
  tripId: "trip-a", revision: "rev-a", status, updatedAt: "2026-11-19T00:00:00Z",
  baseCloudUpdatedAt: "cloud-v1", baseDaysData: baseline, pendingDaysData,
  conflicts: [], resolutionChoices: [],
});

assert.equal(shouldSkipDuplicateItinerarySave(null, baseline, true), false);
assert.equal(shouldSkipDuplicateItinerarySave(state("synced", baseline), baseline, false), true);
assert.equal(shouldSkipDuplicateItinerarySave(state("synced", baseline), changed, false), false);
assert.equal(shouldSkipDuplicateItinerarySave(state("pending", baseline), baseline, false), false, "initial pending recovery must still run");
assert.equal(shouldSkipDuplicateItinerarySave(state("pending", baseline), baseline, true), true, "identical queued re-entry must skip");
assert.equal(shouldSkipDuplicateItinerarySave(state("pending", baseline), changed, true), false, "new local content must not be skipped");
assert.equal(shouldSkipDuplicateItinerarySave(state("conflict", baseline), baseline, true), false, "conflict remains handled by existing conflict guard");

const baseDaysData = {
  "1": [
    { id: "card-a", title: "A" },
    { id: "card-b", title: "B" },
  ],
};
const firstSnapshot = {
  "1": [
    { id: "card-a", title: "A edited" },
    { id: "card-b", title: "B" },
  ],
};
const latestSnapshot = {
  "1": [
    { id: "card-a", title: "A edited" },
    { id: "card-b", title: "B edited later" },
  ],
};
const firstPending = createPendingItinerarySyncState(
  "trip-a", "cloud-v1", baseDaysData, firstSnapshot, null, 1,
);
const latestPending = createPendingItinerarySyncState(
  "trip-a", "cloud-v1", baseDaysData, latestSnapshot, firstPending, 1,
);
assert.equal(isStaleQueuedItinerarySave(latestPending, firstSnapshot), true,
  "older queued snapshot must be rejected after a newer Pending revision replaces it");
assert.equal(isStaleQueuedItinerarySave(latestPending, latestSnapshot), false,
  "queued snapshot matching the latest Pending state must still proceed");
assert.equal(isStaleQueuedItinerarySave(state("synced", baseDaysData), firstSnapshot), false,
  "a settled state must not be treated as a newer Pending write");

const pendingRevision = state("pending", firstSnapshot);
pendingRevision.revision = "pending-rev-1";
const newerPendingRevision = { ...pendingRevision, revision: "pending-rev-2" };
const syncedAfterPendingRevision = state("synced", firstSnapshot);
syncedAfterPendingRevision.revision = "synced-rev-2";
assert.equal(isStalePendingAutosyncRevision(pendingRevision, "pending-rev-1"), false,
  "autosync for the currently pending source revision must proceed");
assert.equal(isStalePendingAutosyncRevision(newerPendingRevision, "pending-rev-1"), true,
  "autosync must reject a source revision replaced by a newer Pending revision");
assert.equal(isStalePendingAutosyncRevision(syncedAfterPendingRevision, "pending-rev-1"), true,
  "autosync must reject its source revision after the prior save has settled as synced");
assert.equal(isStalePendingAutosyncRevision(null, "pending-rev-1"), true,
  "autosync must reject a source revision that no longer exists");
const staleRetry = createPendingItinerarySyncState(
  "trip-a", "cloud-v1", baseDaysData, firstSnapshot, latestPending, 1,
);
const staleMerge = reconcilePendingItinerarySyncState(
  staleRetry, baseDaysData, "cloud-v1", 1,
);
assert.equal(staleMerge.status, "pending");
assert.equal(staleMerge.state.pendingDaysData["1"][1].title, "B",
  "regression setup must demonstrate that replaying the old snapshot loses the newer card edit");

const rebaseBase = {
  "1": [
    { id: "card-a", title: "A", showWeather: true },
    { id: "card-b", title: "B" },
  ],
};
const weatherMutation = {
  "1": [
    { id: "card-a", title: "A", showWeather: false },
    { id: "card-b", title: "B" },
  ],
};
const concurrentPending = {
  "1": [
    { id: "card-a", title: "A", showWeather: true },
    { id: "card-b", title: "B newer" },
  ],
};
const rebasedWeather = mergeItineraryDaysData(rebaseBase, weatherMutation, concurrentPending);
assert.equal(rebasedWeather.status, "merged",
  "a card-level Weather mutation must rebase over a non-overlapping newer card edit");
assert.equal(rebasedWeather.daysData["1"].find((item) => item.id === "card-a")?.showWeather, false,
  "rebasing must preserve the Weather mutation");
assert.equal(rebasedWeather.daysData["1"].find((item) => item.id === "card-b")?.title, "B newer",
  "rebasing must preserve the concurrent edit on another card");

const conflictingIntent = {
  "1": [
    { id: "card-a", title: "A from intent", showWeather: true },
    { id: "card-b", title: "B" },
  ],
};
const conflictingPending = {
  "1": [
    { id: "card-a", title: "A from pending", showWeather: true },
    { id: "card-b", title: "B" },
  ],
};
const rebasedConflict = mergeItineraryDaysData(rebaseBase, conflictingIntent, conflictingPending);
assert.equal(rebasedConflict.status, "conflict",
  "rebase must surface same-field edits as a conflict instead of silently overwriting either caller");
assert.ok(rebasedConflict.conflicts.some((item) =>
  item.cardId === "card-a" && item.fields.includes("title")),
"same-field conflict must identify the affected card and field");

const hook = readFileSync(new URL("../src/hooks/useTripWorkspace.ts", import.meta.url), "utf8");
const itineraryPage = readFileSync(new URL("../src/components/ItineraryPage.tsx", import.meta.url), "utf8");
const saveCopiesStart = itineraryPage.indexOf("const saveCopies = async");
const saveCopiesBase = itineraryPage.indexOf("const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);", saveCopiesStart);
const routeEstimateWait = itineraryPage.indexOf("await requestTravelEstimate", saveCopiesStart);
const saveCopiesCall = itineraryPage.indexOf("await onSaveTripDetail({", saveCopiesStart);
assert.ok(saveCopiesStart >= 0 && saveCopiesBase < routeEstimateWait && routeEstimateWait < saveCopiesCall,
  "route-estimate callers must capture their base snapshot before awaiting the estimate and pass it to save");
const coverSaveStart = itineraryPage.indexOf("const saveCoverPhoto = async");
const coverSaveBase = itineraryPage.indexOf("const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);", coverSaveStart);
const storageUploadWait = itineraryPage.indexOf("await uploadItineraryCoverPhoto", coverSaveStart);
const coverSaveCall = itineraryPage.indexOf("await onSaveTripDetail(nextTrip, stableDaysData)", coverSaveStart);
assert.ok(coverSaveStart >= 0 && coverSaveBase < storageUploadWait && storageUploadWait < coverSaveCall,
  "Storage-upload callers must capture their base snapshot before awaiting upload and pass it to save");
assert.match(itineraryPage, /disableWeatherForMatchingTargets\(/,
  "Weather ineligible writeback must use the card-level target guard rather than a stale full Trip snapshot");
assert.match(hook, /shouldSkipDuplicateItinerarySave\(currentState, saveDaysData, Boolean\(existingSave\)\)/);
assert.match(hook, /if \(shouldSkipDuplicateItinerarySave\(currentState, saveDaysData, Boolean\(existingSave\)\)\) \{\s*return \{ localSaved: true, cloudSynced: currentState\?\.status === "synced" \};\s*\}/,
  "an identical already-synced save is a successful no-op and must allow the UI to exit management mode");
assert.match(hook, /mergeItineraryDaysData\(editBaseDaysData, saveDaysData, latestLocalDaysData\)/,
  "delayed user intents must rebase their base-to-submitted delta over the latest local Pending snapshot");
assert.match(hook, /daysData: saveDaysData/,
  "the rebased snapshot must be the one written to LocalStorage and Pending");
assert.match(hook, /if \(currentState\?\.status === "conflict"\)/);
assert.match(hook, /TripVersionConflictError/);
assert.match(hook, /reconcilePendingItinerarySyncState/);
assert.match(hook, /isStaleQueuedItinerarySave\(latestState, nextTrip\.content\.daysData\)/,
  "queued saves must re-read Pending after waiting and reject stale snapshots");
assert.match(hook, /isStalePendingAutosyncRevision\(latestState, saveOptions\.sourcePendingRevision\)/,
  "queued autosync must reject a source revision after its predecessor settles");
assert.match(hook, /saveItineraryTripDetail\(pendingTrip, undefined, \{ sourcePendingRevision: syncState\.revision \}\)/,
  "Pending autosync must carry the exact revision it read when enqueueing");
assert.match(hook, /saveOptions\.mutateLatestTrip\(latestLocalTrip\)/,
  "card-level background mutations must execute against the latest stored Trip after queue wait");

const saveStart = hook.indexOf("const saveItineraryTripDetail = useCallback(");
const saveEnd = hook.indexOf("const recordItineraryResolutionChoice", saveStart);
assert.ok(saveStart >= 0 && saveEnd > saveStart, "Itinerary save flow must exist");
const saveFlow = hook.slice(saveStart, saveEnd);
const localIntentConflictPosition = saveFlow.indexOf('if (rebased.status === "conflict")');
const localIntentWritePosition = saveFlow.indexOf("saveTripRecord({");
assert.ok(localIntentConflictPosition >= 0 && localIntentConflictPosition < localIntentWritePosition,
  "same-field local intent conflicts must be surfaced before any local/cloud write");
const claimPosition = saveFlow.indexOf('claimItineraryCardEditLease(supabase, tripId, "__trip__")');
const sharedWritePosition = saveFlow.indexOf("saveTripRecord({");
assert.ok(claimPosition >= 0 && claimPosition < sharedWritePosition, "Temporary Lease claim must precede shared local writes");
assert.match(saveFlow, /isManagedItineraryTripLeaseActive\(tripId\)[\s\S]*?isLocallyHeldTripEditorLease\(tripId\)/);
assert.match(saveFlow, /if \(!leaseAcquired\)[\s\S]*?if \(currentState\?\.status === "pending"\)[\s\S]*?return \{ localSaved: true, cloudSynced: false \}/);
assert.match(saveFlow, /!isManagedItineraryTripLeaseActive\(tripId\)[\s\S]*?!isLocallyHeldTripEditorLease\(tripId\)/);
console.log("P0 pending auto-sync idempotency regression tests passed.");
