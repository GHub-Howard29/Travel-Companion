import assert from "node:assert/strict";
import { createServer } from "vite";
import { indexedDB, IDBKeyRange } from "fake-indexeddb";

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalLocalStorage = globalThis.localStorage;
const originalIndexedDB = globalThis.indexedDB;
const originalIDBKeyRange = globalThis.IDBKeyRange;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
let exportedBlob;
globalThis.indexedDB = indexedDB;
globalThis.IDBKeyRange = IDBKeyRange;
const storage = new Map();
const localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
};
storage.set("tc_route_debug_active_session", JSON.stringify({
  sessionId: "diagnostic-test-session",
  schemaVersion: 2,
  status: "active",
  startedAt: "2026-12-03T00:00:00.000Z",
  eventCount: 0,
  truncated: false,
}));
storage.set("tc_route_debug_last_session", "diagnostic-test-session");
globalThis.localStorage = localStorage;
globalThis.window = { addEventListener: () => undefined, localStorage, setTimeout: () => 0 };
globalThis.document = {
  body: { appendChild: () => undefined },
  createElement: () => ({ style: {}, click: () => undefined, remove: () => undefined }),
};
URL.createObjectURL = (blob) => { exportedBlob = blob; return "blob:diagnostic-test"; };
URL.revokeObjectURL = () => undefined;

let vite;
try {
  vite = await createServer({
    configFile: "vite.config.ts",
    server: {
      middlewareMode: true,
      watch: { ignored: (path) => path.includes(".baseline-") },
    },
    appType: "custom",
    define: { "import.meta.env.SSR": "false" },
    logLevel: "error",
  });
  const recorder = await vite.ssrLoadModule("/src/utils/temporaryRouteDiagnostics.ts");
  await recorder.resumeDiagnosticSession();
  const weather = await vite.ssrLoadModule("/src/services/weatherForecastService.ts");
  let invocation;
  const supabase = {
    functions: {
      invoke: async (name, options) => {
        invocation = { name, body: options.body };
        return {
          data: {
            correlation_id: options.body.correlation_id,
            edge_request_id: options.body.edge_request_id,
            results: options.body.items.map((item) => ({
              request_id: item.card_id,
              place_id: item.place_id,
              forecast_date: item.forecast_date,
              status: "fresh",
              diagnostic_target_ref: item.diagnostic_target_ref,
              provider_group_ref: "2d3e4f50-6a7b-4c8d-9e0f-1a2b3c4d5e6f",
              fetched_at: new Date().toISOString(),
              weather: {
                weather_code: 0,
                temperature_2m_max: 24,
                temperature_2m_min: 18,
                precipitation_probability_max: 10,
              },
            })),
          },
          error: null,
        };
      },
    },
  };

  const effectRef = "1d2e3f40-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
  const operationRef = "2e3f4051-6b7c-4d8e-9f0a-1b2c3d4e5f60";
  const tripRef = recorder.getRouteDiagnosticTripRef("TRIP-DIAGNOSTICS");
  const result = await weather.requestTripWeather(supabase, "TRIP-DIAGNOSTICS", "2026-12-01", {
    "1": [{
      id: "CARD-DIAGNOSTICS",
      place: { placeId: "PLACE-DIAGNOSTICS" },
      time: "09:00",
      departureTime: "11:00",
      showWeather: true,
    }],
  }, {
    effectRef,
    generation: 7,
    tripRef,
    operationRefsByCard: new Map([["CARD-DIAGNOSTICS", operationRef]]),
  });

  assert.equal(invocation.name, "weather-forecast");
  assert.match(
    invocation.body.correlation_id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    "an active Debug session must attach an opaque UUID correlation ID to the Edge request",
  );
  assert.equal(result[0].status, "fresh");
  assert.match(invocation.body.items[0].diagnostic_target_ref, /^[0-9a-f-]{36}$/i, "each target must receive an opaque ref before dispatch");
  assert.equal(result[0].diagnostic_target_ref, invocation.body.items[0].diagnostic_target_ref, "Edge echo must preserve target correlation");
  assert.equal(result[0].diagnostic_target_ref_echoed, true, "frontend must verify the Edge target-ref echo instead of masking a missing echo");
  assert.equal(result[0].provider_group_ref, "2d3e4f50-6a7b-4c8d-9e0f-1a2b3c4d5e6f");
  assert.equal(invocation.body.trip_id, "TRIP-DIAGNOSTICS");
  assert.match(invocation.body.edge_request_id, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, "each POST must receive a distinct opaque edgeRequestId");
  assert.equal(result[0].diagnostic_edge_request_id, invocation.body.edge_request_id, "the response item must retain its POST edgeRequestId for downstream evidence");
  assert.equal(result[0].diagnostic_effect_ref, effectRef);
  assert.equal(result[0].diagnostic_generation, 7);
  assert.equal(result[0].diagnostic_operation_ref, operationRef);
  const storedWeather = weather.storeWeatherForecastResults("TRIP-DIAGNOSTICS", result);
  assert.equal(storedWeather["CARD-DIAGNOSTICS"].diagnostic_edge_request_id, undefined, "POST refs must not be persisted in the local weather cache");
  assert.equal(storedWeather["CARD-DIAGNOSTICS"].diagnostic_operation_ref, undefined);
  assert.equal(storedWeather["CARD-DIAGNOSTICS"].diagnostic_effect_ref, undefined);
  assert.equal(storedWeather["CARD-DIAGNOSTICS"].diagnostic_generation, undefined);
  await recorder.getRouteDiagnosticsStatus();
  await recorder.exportRouteDiagnosticsSession();
  assert.ok(exportedBlob, "diagnostic export must produce a JSON Blob");
  const exportedWeatherDiagnostics = JSON.parse(await exportedBlob.text());
  const weatherLifecycleEvents = exportedWeatherDiagnostics.events.filter((event) => [
    "weather_target_created", "weather_target_dispatched", "weather_local_cache_write",
  ].includes(event.event));
  assert.equal(weatherLifecycleEvents.length, 3, `create, dispatch and cache-write evidence must each be recorded: ${exportedWeatherDiagnostics.events.map((event) => event.event).join(",")}`);
  const targetRef = invocation.body.items[0].diagnostic_target_ref;
  for (const event of weatherLifecycleEvents) {
    assert.equal(event.effectRef, effectRef);
    assert.equal(event.generation, 7);
    assert.equal(event.operationRef, operationRef);
    assert.equal(event.targetRef, targetRef, "target identity must continue across create, dispatch and cache write");
    if (event.event === "weather_target_created") assert.equal(event.edgeRequestId, undefined, "target creation precedes POST identity allocation");
    else assert.equal(event.edgeRequestId, invocation.body.edge_request_id, `${event.event} must share the POST edgeRequestId`);
  }

  const retryInvocations = [];
  const retrySupabase = {
    functions: {
      invoke: async (name, options) => {
        retryInvocations.push({ name, body: options.body });
        const isRetry = retryInvocations.length > 1;
        return {
          data: {
            correlation_id: options.body.correlation_id,
            edge_request_id: options.body.edge_request_id,
            results: options.body.items.map((item) => ({
              request_id: item.card_id, place_id: item.place_id, forecast_date: item.forecast_date,
              status: item.card_id === "CARD-RETRY" && !isRetry ? "waiting" : "fresh",
              diagnostic_target_ref: item.diagnostic_target_ref,
              fetched_at: new Date().toISOString(),
              weather: { weather_code: 0, temperature_2m_max: 24, temperature_2m_min: 18, precipitation_probability_max: 10 },
            })),
          },
          error: null,
        };
      },
    },
  };
  const retryResult = await weather.requestTripWeather(retrySupabase, "TRIP-DIAGNOSTICS-RETRY", "2026-12-05", {
    "1": [
      { id: "CARD-RETRY", place: { placeId: "PLACE-RETRY" }, time: "", departureTime: "", showWeather: true },
      { id: "CARD-KEEP", place: { placeId: "PLACE-KEEP" }, time: "", departureTime: "", showWeather: true },
    ],
  }, {
    effectRef,
    generation: 8,
    tripRef: recorder.getRouteDiagnosticTripRef("TRIP-DIAGNOSTICS-RETRY"),
    operationRefsByCard: new Map([
      ["CARD-RETRY", "3f405162-7c8d-4e9f-a0b1-2c3d4e5f6071"],
      ["CARD-KEEP", "4f506172-8d9e-4f0a-b1c2-3d4e5f607182"],
    ]),
  });
  assert.equal(retryInvocations.length, 2, "only the waiting target should cause one retry POST");
  assert.equal(retryInvocations[0].body.correlation_id, retryInvocations[1].body.correlation_id, "logical correlation must remain stable across retry");
  assert.notEqual(retryInvocations[0].body.edge_request_id, retryInvocations[1].body.edge_request_id, "each POST/retry must receive a new edgeRequestId");
  assert.equal(retryInvocations[0].body.items.length, 2, "all targets in the first batch share one POST");
  assert.equal(retryInvocations[1].body.items.length, 1, "retry must contain only the waiting target");
  const retryResultById = new Map(retryResult.map((item) => [item.request_id, item]));
  assert.equal(retryResultById.get("CARD-KEEP").diagnostic_edge_request_id, retryInvocations[0].body.edge_request_id);
  assert.equal(retryResultById.get("CARD-RETRY").diagnostic_edge_request_id, retryInvocations[1].body.edge_request_id);
  assert.equal(retryResultById.get("CARD-RETRY").status, "fresh");
  assert.equal(retryResultById.get("CARD-RETRY").diagnostic_operation_ref, "3f405162-7c8d-4e9f-a0b1-2c3d4e5f6071");
  assert.equal(retryResultById.get("CARD-KEEP").diagnostic_operation_ref, "4f506172-8d9e-4f0a-b1c2-3d4e5f607182");

  let releaseInflightInvoke;
  let inflightInvocation;
  const inflightGate = new Promise((resolve) => { releaseInflightInvoke = resolve; });
  const inflightSupabase = {
    functions: {
      invoke: async (name, options) => {
        inflightInvocation = { name, body: options.body };
        await inflightGate;
        return {
          data: {
            correlation_id: options.body.correlation_id,
            edge_request_id: options.body.edge_request_id,
            results: options.body.items.map((item) => ({
              request_id: item.card_id, place_id: item.place_id, forecast_date: item.forecast_date,
              status: "fresh", diagnostic_target_ref: item.diagnostic_target_ref,
              fetched_at: new Date().toISOString(),
              weather: { weather_code: 1, temperature_2m_max: 23, temperature_2m_min: 17, precipitation_probability_max: 5 },
            })),
          },
          error: null,
        };
      },
    },
  };
  const inflightDays = { "1": [{ id: "CARD-INFLIGHT", place: { placeId: "PLACE-INFLIGHT" }, time: "", departureTime: "", showWeather: true }] };
  const inflightFirst = weather.requestTripWeather(inflightSupabase, "TRIP-DIAGNOSTICS-INFLIGHT", "2026-12-05", inflightDays, {
    effectRef: "6f708192-a3b4-4c5d-8e9f-0a1b2c3d4e5f", generation: 10,
    tripRef: recorder.getRouteDiagnosticTripRef("TRIP-DIAGNOSTICS-INFLIGHT"),
    operationRefsByCard: new Map([["CARD-INFLIGHT", "7f8192a3-b4c5-4d6e-9f0a-1b2c3d4e5f60"]]),
  });
  const inflightSecond = weather.requestTripWeather(inflightSupabase, "TRIP-DIAGNOSTICS-INFLIGHT", "2026-12-05", inflightDays, {
    effectRef: "8f92a3b4-c5d6-4e7f-a0b1-2c3d4e5f6071", generation: 11,
    tripRef: recorder.getRouteDiagnosticTripRef("TRIP-DIAGNOSTICS-INFLIGHT"),
    operationRefsByCard: new Map([["CARD-INFLIGHT", "9fa3b4c5-d6e7-4f80-b1c2-3d4e5f607182"]]),
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(inflightInvocation, "the original in-flight request should have started");
  releaseInflightInvoke();
  const [inflightFirstResult, inflightSecondResult] = await Promise.all([inflightFirst, inflightSecond]);
  assert.equal(inflightInvocation.body.edge_request_id, inflightFirstResult[0].diagnostic_edge_request_id);
  assert.equal(inflightSecondResult[0].diagnostic_edge_request_id, inflightFirstResult[0].diagnostic_edge_request_id, "in-flight reuse must retain the original POST identity");
  assert.equal(inflightSecondResult[0].diagnostic_operation_ref, "7f8192a3-b4c5-4d6e-9f0a-1b2c3d4e5f60", "in-flight reuse must not overwrite the original operation context");
  await recorder.getRouteDiagnosticsStatus();
  await recorder.exportRouteDiagnosticsSession();
  const reusedExport = JSON.parse(await exportedBlob.text());
  const reusedEvent = reusedExport.events.find((event) => event.event === "weather_target_inflight_reused");
  assert.ok(reusedEvent, "the second effect must explicitly record in-flight reuse");
  assert.equal(reusedEvent.effectRef, "8f92a3b4-c5d6-4e7f-a0b1-2c3d4e5f6071");
  assert.equal(reusedEvent.operationRef, "9fa3b4c5-d6e7-4f80-b1c2-3d4e5f607182");
  assert.equal(reusedEvent.edgeRequestId, inflightInvocation.body.edge_request_id);

  const routeService = await vite.ssrLoadModule("/src/services/travelRouteService.ts");
  const routeInput = {
    tripId: "TRIP-DIAGNOSTICS",
    origin: { placeId: "ORIGIN" },
    destination: { placeId: "DESTINATION" },
    mode: "drive",
    tripDepartureDate: "2026-12-03",
    activeDay: 1,
  };
  let preservedRouteError;
  try {
    await routeService.getRouteEstimate({
      functions: {
        invoke: async () => ({
          data: null,
          error: {
            message: "Function returned error",
            context: new Response(JSON.stringify({ error: "ROUTE_PROVIDER_UNAVAILABLE" }), { status: 502 }),
          },
        }),
      },
    }, routeInput, { source: "diagnostics-test" });
  } catch (error) {
    preservedRouteError = error;
  }
  assert.equal(preservedRouteError?.name, "RouteFunctionInvokeError");
  assert.equal(preservedRouteError?.httpStatus, 502, "invoke error must preserve the original HTTP status");
  assert.equal(preservedRouteError?.context?.status, 502, "invoke error must preserve the original Response context");
  assert.equal(preservedRouteError?.message, "ROUTE_PROVIDER_UNAVAILABLE");

  assert.equal((await recorder.getRouteDiagnosticsStatus()).active, true);
  console.log("Weather target correlation and Route HTTP context preservation tests passed.");
} finally {
  await vite?.close();
  if (originalWindow === undefined) delete globalThis.window;
  else globalThis.window = originalWindow;
  if (originalDocument === undefined) delete globalThis.document;
  else globalThis.document = originalDocument;
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  if (originalLocalStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = originalLocalStorage;
  if (originalIndexedDB === undefined) delete globalThis.indexedDB;
  else globalThis.indexedDB = originalIndexedDB;
  if (originalIDBKeyRange === undefined) delete globalThis.IDBKeyRange;
  else globalThis.IDBKeyRange = originalIDBKeyRange;
}
