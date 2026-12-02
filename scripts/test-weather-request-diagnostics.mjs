import assert from "node:assert/strict";
import { createServer } from "vite";
import { indexedDB, IDBKeyRange } from "fake-indexeddb";

const originalWindow = globalThis.window;
const originalLocalStorage = globalThis.localStorage;
const originalIndexedDB = globalThis.indexedDB;
const originalIDBKeyRange = globalThis.IDBKeyRange;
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
  eventCount: 0,
  truncated: false,
}));
storage.set("tc_route_debug_last_session", "diagnostic-test-session");
globalThis.localStorage = localStorage;
globalThis.window = { addEventListener: () => undefined, localStorage };

let vite;
try {
  vite = await createServer({
    configFile: "vite.config.ts",
    server: { middlewareMode: true },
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

  const result = await weather.requestTripWeather(supabase, "TRIP-DIAGNOSTICS", "2026-12-01", {
    "1": [{
      id: "CARD-DIAGNOSTICS",
      place: { placeId: "PLACE-DIAGNOSTICS" },
      time: "09:00",
      departureTime: "11:00",
      showWeather: true,
    }],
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
  if (originalLocalStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = originalLocalStorage;
  if (originalIndexedDB === undefined) delete globalThis.indexedDB;
  else globalThis.indexedDB = originalIndexedDB;
  if (originalIDBKeyRange === undefined) delete globalThis.IDBKeyRange;
  else globalThis.IDBKeyRange = originalIDBKeyRange;
}
