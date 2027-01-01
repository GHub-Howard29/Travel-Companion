import assert from "node:assert/strict";
import { createServer } from "vite";
import { readFile } from "node:fs/promises";

const tripId = "trip-adr007-service-boundary-test";
const pathA = "s_74726970/s_63617264/00000000-0000-4000-8000-000000000001.webp";
const pathB = "s_74726970/s_63617264/00000000-0000-4000-8000-000000000002.webp";
const intentId = "00000000-0000-4000-8000-000000000010";

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

try {
  const service = await vite.ssrLoadModule("/src/services/itineraryCoverPhotoService.ts");
  const { scheduleItineraryCoverDeletion, retryPendingItineraryCoverDeletion } = service;

  const createClient = ({ intents, remove, rpcOverrides = {} }) => {
    const events = [];
    const state = { intents: structuredClone(intents), success: [], unknown: [] };
    const client = {
      rpc: async (name, args) => {
        events.push({ kind: "rpc", name, args });
        if (rpcOverrides[name]) return rpcOverrides[name](args, state, events);
        switch (name) {
          case "tc_create_itinerary_image_cleanup_intent":
            return { data: { intent_id: intentId, status: "pending" }, error: null };
          case "tc_list_pending_itinerary_image_cleanup_intents":
            return { data: structuredClone(state.intents), error: null };
          case "tc_get_itinerary_image_cleanup_intent":
            return { data: "pending", error: null };
          case "tc_mark_itinerary_image_cleanup_unknown":
            state.unknown.push(args.target_object_name);
            state.intents = state.intents.map((item) => item.object_name === args.target_object_name
              ? { ...item, status: "unknown" }
              : item);
            return { data: true, error: null };
          case "tc_record_itinerary_image_cleanup_success":
            state.success.push(args.target_object_name);
            state.intents = state.intents.filter((item) => item.object_name !== args.target_object_name);
            return { data: true, error: null };
          default:
            throw new Error(`Unexpected RPC: ${name}`);
        }
      },
      storage: {
        from: (bucket) => ({
          remove: async (paths) => {
            events.push({ kind: "storage.remove", bucket, paths: [...paths] });
            return remove(paths, state, events);
          },
        }),
      },
    };
    return { client, events, state };
  };

  // Storage API rejection: intent becomes unknown; no success record is written.
  {
    const storageError = new Error("injected Storage API failure");
    const { client, events, state } = createClient({
      intents: [{ intent_id: intentId, object_name: pathA, status: "pending" }],
      remove: async () => ({ data: null, error: storageError }),
    });
    await assert.rejects(scheduleItineraryCoverDeletion(client, tripId, [pathA]), (error) => error === storageError);
    assert.deepEqual(state.unknown, [pathA]);
    assert.deepEqual(state.success, []);
    assert.equal(state.intents[0].status, "unknown");
    assert.ok(events.findIndex((event) => event.name === "tc_mark_itinerary_image_cleanup_unknown") > events.findIndex((event) => event.kind === "storage.remove"));
    assert.equal(events.some((event) => event.name === "tc_record_itinerary_image_cleanup_success"), false);
  }

  // A partial or empty Storage result is not proof that every requested object was removed.
  {
    const { client, state } = createClient({
      intents: [
        { intent_id: intentId, object_name: pathA, status: "pending" },
        { intent_id: intentId, object_name: pathB, status: "pending" },
      ],
      remove: async () => ({ data: [{ name: pathA }], error: null }),
    });
    await assert.rejects(retryPendingItineraryCoverDeletion(client, tripId, intentId), /未能明確確認/);
    assert.deepEqual(state.unknown.sort(), [pathA, pathB].sort());
    assert.deepEqual(state.success, []);
    assert.ok(state.intents.every((item) => item.status === "unknown"));
  }

  // An unknown intent must not trigger Storage removal, even when retried explicitly.
  {
    const { client, events, state } = createClient({
      intents: [{ intent_id: intentId, object_name: pathA, status: "unknown" }],
      remove: async () => { throw new Error("Storage remove must not run for unknown"); },
    });
    await assert.rejects(retryPendingItineraryCoverDeletion(client, tripId, intentId), /不會自動重試/);
    assert.equal(events.some((event) => event.kind === "storage.remove"), false);
    assert.deepEqual(state.success, []);
  }

  // Bulk retry stops if any unknown or blocked intent exists; pending neighbors are not deleted.
  {
    const { client, events } = createClient({
      intents: [
        { intent_id: intentId, object_name: pathA, status: "pending" },
        { intent_id: "intent-blocked", object_name: pathB, status: "unknown" },
      ],
      remove: async () => ({ data: [{ name: pathA }], error: null }),
    });
    await assert.rejects(retryPendingItineraryCoverDeletion(client, tripId), /停止批次重試/);
    assert.equal(events.some((event) => event.kind === "storage.remove"), false);
  }

  // Explicit Storage confirmation must precede the completion RPC.
  {
    const { client, events, state } = createClient({
      intents: [{ intent_id: intentId, object_name: pathA, status: "pending" }],
      remove: async (paths) => ({ data: paths.map((name) => ({ name })), error: null }),
    });
    await retryPendingItineraryCoverDeletion(client, tripId, intentId);
    assert.deepEqual(state.success, [pathA]);
    const removeIndex = events.findIndex((event) => event.kind === "storage.remove");
    const successIndex = events.findIndex((event) => event.name === "tc_record_itinerary_image_cleanup_success");
    assert.ok(removeIndex >= 0 && successIndex > removeIndex);
  }

  // If persistence of Storage success fails, the service must reject rather than report completion.
  {
    const recordError = new Error("injected success-record RPC failure");
    const { client, events } = createClient({
      intents: [{ intent_id: intentId, object_name: pathA, status: "pending" }],
      remove: async (paths) => ({ data: paths.map((name) => ({ name })), error: null }),
      rpcOverrides: {
        tc_record_itinerary_image_cleanup_success: async () => ({ data: null, error: recordError }),
      },
    });
    await assert.rejects(retryPendingItineraryCoverDeletion(client, tripId, intentId), (error) => error === recordError);
    assert.equal(events.some((event) => event.name === "tc_mark_itinerary_image_cleanup_unknown"), false);
  }

  // Both an existing intent and an explicitly requested batch must stop before removal when
  // the server returns a blocked status. This keeps referenced objects intact.
  {
    const { client, events } = createClient({
      intents: [{ intent_id: intentId, object_name: pathA, status: "blocked" }],
      remove: async () => ({ data: [{ name: pathA }], error: null }),
    });
    await assert.rejects(retryPendingItineraryCoverDeletion(client, tripId, intentId), /仍被其他旅程引用/);
    assert.equal(events.some((event) => event.kind === "storage.remove"), false);
  }

  // The create-intent RPC must not turn an existing unknown intent back into pending.
  {
    const { client, events } = createClient({
      intents: [{ intent_id: intentId, object_name: pathA, status: "unknown" }],
      remove: async () => { throw new Error("unknown intent must not be removed"); },
      rpcOverrides: {
        tc_create_itinerary_image_cleanup_intent: async () => ({
          data: { intent_id: intentId, status: "unknown" }, error: null,
        }),
      },
    });
    await assert.rejects(scheduleItineraryCoverDeletion(client, tripId, [pathA]), /尚未確認/);
    assert.equal(events.some((event) => event.kind === "storage.remove"), false);
  }

  // The DB success guard must reject completion when Storage still contains the object.
  {
    const { client, events } = createClient({
      intents: [{ intent_id: intentId, object_name: pathA, status: "pending" }],
      remove: async () => ({ data: [{ name: pathA }], error: null }),
      rpcOverrides: {
        tc_record_itinerary_image_cleanup_success: async () => ({
          data: null,
          error: new Error("Storage still reports the image object"),
        }),
      },
    });
    await assert.rejects(retryPendingItineraryCoverDeletion(client, tripId, intentId), /Storage still reports/);
    assert.ok(events.some((event) => event.name === "tc_record_itinerary_image_cleanup_success"));
    assert.equal(events.some((event) => event.name === "tc_mark_itinerary_image_cleanup_unknown"), false);
  }

  // Keep the service-level test honest about its boundary: it injects the transport
  // responses into real exported service functions, while the Hook persistence failure
  // is covered separately by the isolated browser harness.
  const migration = await readFile(new URL("../supabase/migrations/20261214123000_adr007_sync_single_image_cleanup_rpcs.sql", import.meta.url), "utf8");
  assert.match(migration, /status = 'unknown'/);
  assert.match(migration, /when private\.itinerary_image_cleanup_intents\.status = 'unknown' then 'unknown'/);
  assert.match(migration, /intent_row\.status <> 'pending'/);
  assert.doesNotMatch(migration, /tc_resolve_itinerary_image_cleanup_unknown/,
    "No server-side unknown-resolution RPC currently exists; do not imply a recovery path is tested.");

  console.log("ADR-007 itinerary cover cleanup failure-injection service tests passed.");
} finally {
  await vite.close();
}
