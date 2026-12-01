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
  assert.equal(invocation.body.trip_id, "TRIP-DIAGNOSTICS");
  assert.equal((await recorder.getRouteDiagnosticsStatus()).active, true);

  console.log("Weather request correlation ID propagation test passed.");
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
