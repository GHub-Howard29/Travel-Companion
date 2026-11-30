import assert from "node:assert/strict";
import { createServer } from "vite";

const originalWindow = globalThis.window;
const originalLocalStorage = globalThis.localStorage;
const originalIndexedDB = globalThis.indexedDB;
const storage = new Map();
const events = [];
const sessions = new Map();
const stores = new Map();
const originalDocument = globalThis.document;
const originalCreateObjectURL = globalThis.URL.createObjectURL;
const originalRevokeObjectURL = globalThis.URL.revokeObjectURL;
let exportedBlob = null;
const localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
};
const makeRequest = (read) => {
  const request = { result: undefined, onsuccess: null, onerror: null };
  queueMicrotask(() => {
    request.result = read();
    request.onsuccess?.();
  });
  return request;
};
const eventStore = {
  add: (event) => events.push(event),
  createIndex: () => undefined,
  index: () => ({
    count: (sessionId) => makeRequest(() => events.filter((event) => event.sessionId === sessionId).length),
    getAll: (sessionId) => makeRequest(() => events.filter((event) => event.sessionId === sessionId)),
  }),
};
const sessionStore = {
  put: (session) => sessions.set(session.sessionId, session),
  get: (sessionId) => makeRequest(() => sessions.get(sessionId) ?? null),
};
const database = {
  objectStoreNames: { contains: (name) => stores.has(name) },
  createObjectStore: (name) => {
    const store = name === "events" ? eventStore : sessionStore;
    stores.set(name, store);
    return store;
  },
  transaction: (name) => {
    const transaction = { objectStore: () => stores.get(name), oncomplete: null, onerror: null, onabort: null };
    queueMicrotask(() => transaction.oncomplete?.());
    return transaction;
  },
  close: () => undefined,
};
globalThis.indexedDB = {
  open: () => {
    const request = { result: database, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
    queueMicrotask(() => {
      request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  },
};
storage.set("tc_route_debug_active_session", JSON.stringify({
  sessionId: "weather-diagnostics-session",
  startedAt: "2026-11-30T12:00:00.000Z",
  status: "active",
  eventCount: 0,
  truncated: false,
}));
globalThis.localStorage = localStorage;
globalThis.window = { addEventListener: () => undefined, localStorage, setTimeout: () => undefined };
globalThis.document = {
  createElement: () => ({ style: {}, click: () => undefined, remove: () => undefined }),
  body: { appendChild: () => undefined },
};
globalThis.URL.createObjectURL = (blob) => {
  exportedBlob = blob;
  return "blob:weather-diagnostic-test";
};
globalThis.URL.revokeObjectURL = () => undefined;

let vite;
try {
  vite = await createServer({
    configFile: "vite.config.ts",
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "error",
  });
  const diagnostics = await vite.ssrLoadModule("/src/utils/temporaryRouteDiagnostics.ts");
  const traceId = diagnostics.createRouteDiagnosticTraceId();
  assert.match(traceId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

  diagnostics.recordRouteDiagnosticEvent("weather_local_cache_skipped", {
    triggerReason: "itinerary_weather_effect",
    cacheDecision: "invoke_required",
    cacheReason: "cache_missing",
    cacheHit: false,
    cacheMiss: true,
    refreshRequired: true,
    requestStatus: "missing",
    retryAttempt: 0,
    tripId: "MUST_NOT_BE_STORED",
    cardId: "MUST_NOT_BE_STORED",
    placeId: "MUST_NOT_BE_STORED",
    latitude: 25.03,
    longitude: 121.56,
    authorization: "Bearer MUST_NOT_BE_STORED",
    token: "MUST_NOT_BE_STORED",
    providerUrl: "https://api.open-meteo.com/private",
    providerBody: "MUST_NOT_BE_STORED",
  }, { traceId });

  const status = await diagnostics.getRouteDiagnosticsStatus();
  assert.equal(status.eventCount, 1);
  assert.equal(events.length, 1);
  assert.equal(events[0].traceId, traceId);
  assert.deepEqual(events[0].data, {
    triggerReason: "itinerary_weather_effect",
    cacheDecision: "invoke_required",
    cacheReason: "cache_missing",
    cacheHit: false,
    cacheMiss: true,
    refreshRequired: true,
    requestStatus: "missing",
    retryAttempt: 0,
  });

  const exportResult = await diagnostics.stopAndExportRouteDiagnostics();
  assert.equal(exportResult.eventCount, 2);
  assert.ok(exportedBlob, "the existing JSON export flow must create an export payload");
  const exported = JSON.parse(await exportedBlob.text());
  const weatherEvent = exported.events.find((event) => event.event === "weather_local_cache_skipped");
  assert.ok(weatherEvent, "the weather diagnostic event must be present in the exported JSON");
  assert.equal(weatherEvent.traceId, traceId);
  assert.deepEqual(weatherEvent.data, events[0].data);
  const exportedText = JSON.stringify(exported);
  for (const forbidden of ["MUST_NOT_BE_STORED", "25.03", "121.56", "api.open-meteo.com", "Bearer"]) {
    assert.equal(exportedText.includes(forbidden), false, `export must not contain ${forbidden}`);
  }
  console.log("Weather diagnostic recorder persistence, JSON export and privacy test passed.");
} finally {
  await vite?.close();
  if (originalWindow === undefined) delete globalThis.window;
  else globalThis.window = originalWindow;
  if (originalLocalStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = originalLocalStorage;
  if (originalIndexedDB === undefined) delete globalThis.indexedDB;
  else globalThis.indexedDB = originalIndexedDB;
  if (originalDocument === undefined) delete globalThis.document;
  else globalThis.document = originalDocument;
  globalThis.URL.createObjectURL = originalCreateObjectURL;
  globalThis.URL.revokeObjectURL = originalRevokeObjectURL;
}
