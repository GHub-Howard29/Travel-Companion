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
    setImmediate(() => transaction.oncomplete?.());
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
  assert.equal(diagnostics.createRouteDiagnosticTraceId(), null, "Session 啟動前不得產生 correlation ID");
  assert.equal(typeof diagnostics.startDiagnosticSession, "function", "必須提供明確的 Session 啟動命令");
  assert.equal(typeof diagnostics.stopDiagnosticSession, "function", "必須提供明確的 Session 停止命令");
  assert.equal(typeof diagnostics.exportRouteDiagnosticsSession, "function", "停止與匯出必須分離");
  assert.equal(diagnostics.isRouteDiagnosticsActive(), false, "尚未啟動時不能允許領域診斷事件");
  assert.equal((await diagnostics.getRouteDiagnosticsStatus()).eventCount, 0);
  const started = await diagnostics.startDiagnosticSession();
  assert.equal(started.active, true, "Session 只有在啟動事件成功持久化後才可視為啟動");
  const startedEvent = events.find((event) => event.event === "diagnostic_session_started");
  assert.ok(startedEvent, "啟動命令必須主動寫入 diagnostic_session_started");
  assert.equal(startedEvent.domain, "diagnostics");
  assert.equal(startedEvent.schemaVersion, 2);
  assert.equal(startedEvent.sequence, 1);
  assert.equal(startedEvent.sessionId, started.sessionId);
  assert.equal((await diagnostics.getRouteDiagnosticsStatus()).persistedEventCount, 1);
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
  assert.equal(status.eventCount, 2);
  assert.equal(status.attemptedEventCount, 2);
  assert.equal(status.integrityStatus, "incomplete", "未明確支援的輸入欄位須反映在 integrity status");
  assert.ok(status.rejectedFieldCount > 0);
  assert.equal(events.length, 2);
  const weatherRecord = events.find((event) => event.event === "weather_local_cache_skipped");
  assert.ok(weatherRecord);
  assert.equal(weatherRecord.correlationId, traceId);
  assert.equal(weatherRecord.traceId, undefined);
  assert.equal(weatherRecord.schemaVersion, 2);
  assert.equal(weatherRecord.domain, "weather");
  assert.deepEqual(weatherRecord.data, {
    triggerReason: "itinerary_weather_effect",
    cacheDecision: "invoke_required",
    cacheReason: "cache_missing",
    cacheHit: false,
    cacheMiss: true,
    refreshRequired: true,
    requestStatus: "missing",
    retryAttempt: 0,
  });

  const downloadCountBeforeStop = exportedBlob ? 1 : 0;
  const stopped = await diagnostics.stopDiagnosticSession();
  assert.equal(stopped.active, false, "stopDiagnosticSession must deactivate the recorder");
  assert.equal(exportedBlob ? 1 : 0, downloadCountBeforeStop, "stopping must not implicitly export");
  assert.equal(diagnostics.createRouteDiagnosticTraceId(), null, "停止後不得再產生 correlation ID");
  const stopRecord = events.find((event) => event.event === "diagnostic_session_stopped");
  assert.ok(stopRecord, "stop command must persist a stop event");
  assert.equal(stopRecord.domain, "diagnostics");
  const exportResult = await diagnostics.exportRouteDiagnosticsSession();
  assert.equal(exportResult.eventCount, 3);
  assert.ok(exportedBlob, "the explicit export action must create an export payload");
  const exported = JSON.parse(await exportedBlob.text());
  assert.equal(exported.schemaVersion, 2);
  assert.equal(exported.integrity.integrityStatus, "incomplete");
  assert.ok(exported.integrity.rejectedFieldCount > 0);
  assert.equal(exported.integrity.attemptedEventCount, 3);
  assert.equal(exported.integrity.persistedEventCount, 3);
  assert.equal(exported.integrity.queueDrained, true);
  const weatherEvent = exported.events.find((event) => event.event === "weather_local_cache_skipped");
  assert.ok(weatherEvent, "the weather diagnostic event must be present in the exported JSON");
  assert.equal(weatherEvent.correlationId, traceId);
  assert.deepEqual(weatherEvent.data, weatherRecord.data);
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
