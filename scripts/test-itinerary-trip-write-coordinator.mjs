import assert from "node:assert/strict";

import {
  runWithItineraryTripWriteCoordinator as run,
  tryRunWithItineraryTripWriteCoordinator as tryRun,
} from "../src/services/itineraryTripWriteCoordinator.ts";

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

const events = [];
const firstGate = deferred();
const firstStarted = deferred();
const first = run("trip-a", async () => {
  events.push("a:first:start");
  firstStarted.resolve();
  await firstGate.promise;
  events.push("a:first:end");
  return "first";
});
await firstStarted.promise;

let sameTripSecondStarted = false;
const sameTripSecond = run("trip-a", async () => {
  sameTripSecondStarted = true;
  events.push("a:second:start");
  return "second";
});
const otherTripGate = deferred();
const otherTripStarted = deferred();
const otherTrip = run("trip-b", async () => {
  events.push("b:start");
  otherTripStarted.resolve();
  await otherTripGate.promise;
  events.push("b:end");
  return "other";
});
await otherTripStarted.promise;
assert.equal(sameTripSecondStarted, false, "same Trip must wait for its active write");
assert.deepEqual(events, ["a:first:start", "b:start"], "different Trips must proceed independently");

firstGate.resolve();
assert.equal(await first, "first");
assert.equal(await sameTripSecond, "second");
assert.equal(sameTripSecondStarted, true);
otherTripGate.resolve();
assert.equal(await otherTrip, "other");
assert.deepEqual(events, [
  "a:first:start",
  "b:start",
  "a:first:end",
  "a:second:start",
  "b:end",
]);

const rejectGate = deferred();
const failing = run("trip-error", async () => {
  await rejectGate.promise;
  throw new Error("expected failure");
});
const afterFailure = run("trip-error", async () => "recovered");
rejectGate.resolve();
await assert.rejects(failing, /expected failure/);
assert.equal(await afterFailure, "recovered", "a rejected operation must not poison the Trip queue");

const releaseAfterReturn = await run("trip-return", async () => null);
assert.equal(releaseAfterReturn, null);
assert.equal(await run("trip-return", async () => "next"), "next");

const editorGate = deferred();
const editorStarted = deferred();
const editorWrite = run("trip-editor-autosync", async () => {
  editorStarted.resolve();
  await editorGate.promise;
  return "editor";
});
await editorStarted.promise;
let autosyncExecuted = false;
const skippedAutosync = await tryRun("trip-editor-autosync", async () => {
  autosyncExecuted = true;
  return "autosync";
});
assert.deepEqual(skippedAutosync, { acquired: false });
assert.equal(autosyncExecuted, false, "background autosync must not queue behind an active Editor write");
editorGate.resolve();
assert.equal(await editorWrite, "editor");
const autosyncAfterEditor = await tryRun("trip-editor-autosync", async () => "autosync");
assert.deepEqual(autosyncAfterEditor, { acquired: true, result: "autosync" },
  "background autosync may run normally after the Editor releases the coordinator");

console.log("Per-Trip coordinator serialization, isolation, rejection release, try-run autosync arbitration and return release PASS.");
