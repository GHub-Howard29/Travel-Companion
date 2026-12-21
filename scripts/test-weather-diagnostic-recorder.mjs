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
  setItem: (key, value) => { storage.set(key, value); if (key === "tc_route_debug_active_session") globalThis.dispatchEvent({ key, newValue: value }); },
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
const windowStorageListeners = new Set();
globalThis.window = { addEventListener: (type, listener) => { if (type === "storage") windowStorageListeners.add(listener); }, localStorage, setTimeout: () => undefined };
globalThis.dispatchEvent = (event) => { for (const listener of windowStorageListeners) listener(event); return true; };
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
    server: {
      middlewareMode: true,
      watch: { ignored: (path) => path.includes(".baseline-") },
    },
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

  assert.equal(diagnostics.isRouteDiagnosticsActive(), true, "Session 開啟後才允許 Trip Editor diagnostics");
  const operationRef = diagnostics.createRouteDiagnosticOperationRef();
  assert.ok(operationRef, "Active Session must create an operationRef");
  diagnostics.setCurrentDiagnosticOperationRef(operationRef);
  const rpcOperationId = crypto.randomUUID();
  const casEventId = diagnostics.recordDiagnosticEvent({
    domain: "trip_editor", event: "trip_editor.metadata.cas_result",
    refs: { operationRef },
    data: { stage: "metadata_cas_post_update", result: "updated", affectedRows: 1, durationMs: 12, errorCode: "unknown" },
  });
  assert.ok(casEventId, "CAS event must be accepted by an active recorder");
  const hydrationEventId = diagnostics.recordDiagnosticEvent({
    domain: "trip_editor", event: "trip_editor.participant_hydration.result",
    refs: { operationRef },
    data: { stage: "metadata_cas_post_update", sessionPresent: true, sessionLookupErrorPresent: false, rpcWillRun: true, result: "rpc_success_mapping", durationMs: 5, errorCode: "unknown" },
  });
  assert.ok(hydrationEventId, "Participant hydration event must be accepted");
  const saveRpcEventId = diagnostics.recordDiagnosticEvent({
    domain: "trip_editor", event: "trip_editor.save_rpc.started",
    refs: { operationRef, rpcOperationId },
    data: { stage: "save", expectedVersion: 4, dayKeyCount: 5, emptyDayCount: 2, cardCount: 8, dispatch: true },
  });
  assert.ok(saveRpcEventId, "Save RPC start event must be accepted");
  const pendingEventId = diagnostics.recordDiagnosticEvent({
    domain: "trip_editor", event: "trip_editor.pending.recovery_result",
    refs: { operationRef },
    data: { stage: "pending", trigger: "conflict_resolution", statusBefore: "conflict", statusAfter: "synced", sourceRevisionMatches: true, recoveryError: false, result: "success", durationMs: 25 },
  });
  assert.ok(pendingEventId, "Pending recovery event must be accepted");
  await diagnostics.getRouteDiagnosticsStatus();
  const t01Records = events.filter((record) => record.domain === "trip_editor");
  assert.equal(t01Records.length, 4);
  assert.ok(t01Records.every((record) => record.operationRef === operationRef));
  assert.equal(t01Records[2].rpcOperationId, rpcOperationId);
  assert.deepEqual(t01Records[0].data, { stage: "metadata_cas_post_update", result: "updated", affectedRows: 1, durationMs: 12, errorCode: "unknown" });
  assert.deepEqual(t01Records[1].data, { stage: "metadata_cas_post_update", sessionPresent: true, sessionLookupErrorPresent: false, rpcWillRun: true, result: "rpc_success_mapping", durationMs: 5, errorCode: "unknown" });
  assert.deepEqual(t01Records[2].data, { stage: "save", expectedVersion: 4, dayKeyCount: 5, emptyDayCount: 2, cardCount: 8, dispatch: true });
  assert.deepEqual(t01Records[3].data, { stage: "pending", statusBefore: "conflict", statusAfter: "synced", sourceRevisionMatches: true, recoveryError: false, result: "success", durationMs: 25 });

  const routeCardRef = diagnostics.getRouteDiagnosticCardRef("route-origin-card");
  const routePlaceRef = diagnostics.getRouteDiagnosticPlaceRef("route-origin-place");
  const routeCorrelationId = diagnostics.createRouteDiagnosticTraceId();
  const rejectedFieldCountBeforeRoute = (await diagnostics.getRouteDiagnosticsStatus()).rejectedFieldCount;
  diagnostics.recordRouteDiagnosticEvent("saved_estimate_validation", {
    source: "estimate-eligibility", reason: "valid", hasEstimate: true,
    originPlaceConfirmed: true, destinationPlaceConfirmed: true, mode: "drive",
    expiryValid: true, expired: false, departureTimeBasisMatches: true,
    originKeyMatches: true, destinationKeyMatches: true,
  }, { traceId: routeCorrelationId, refs: { cardRef: routeCardRef, placeRef: routePlaceRef } });
  const statusAfterRouteValidation = await diagnostics.getRouteDiagnosticsStatus();
  const routeValidationRecord = events.find((event) => event.event === "saved_estimate_validation");
  assert.ok(routeValidationRecord, "Route estimate validation must be persisted");
  assert.equal(routeValidationRecord.cardRef, routeCardRef, "opaque origin card ref must be in the v2 envelope");
  assert.equal(routeValidationRecord.placeRef, routePlaceRef, "opaque origin place ref must be in the v2 envelope");
  assert.equal(routeValidationRecord.correlationId, routeCorrelationId);
  for (const refKey of ["originCardRef", "destinationCardRef", "originPlaceRef", "destinationPlaceRef", "estimateOriginPlaceRef", "estimateDestinationPlaceRef"]) {
    assert.equal(routeValidationRecord.data[refKey], undefined, `opaque ref ${refKey} must not be stored in domain data`);
  }
  assert.equal(statusAfterRouteValidation.rejectedFieldCount, rejectedFieldCountBeforeRoute, "valid envelope refs must not increase rejectedFieldCount");

  const endpointEstimateRef = diagnostics.createDiagnosticRef();
  const endpointOperationRef = diagnostics.createRouteDiagnosticOperationRef();
  const endpointCorrelationId = diagnostics.createRouteDiagnosticTraceId();
  for (const [endpointRole, cardRef, placeRef, generation] of [
    ["origin", routeCardRef, routePlaceRef, 2],
    ["destination", diagnostics.getRouteDiagnosticCardRef("route-destination-card"), diagnostics.getRouteDiagnosticPlaceRef("route-destination-place"), 3],
  ]) {
    const eventId = diagnostics.recordDiagnosticEvent({
      domain: "route", event: "route_estimate_endpoint_observed",
      refs: { estimateRef: endpointEstimateRef, operationRef: endpointOperationRef, correlationId: endpointCorrelationId, generation, cardRef, placeRef },
      data: { endpointRole },
    });
    assert.ok(eventId, `${endpointRole} endpoint event must be accepted`);
  }
  await diagnostics.getRouteDiagnosticsStatus();
  const endpointRecords = events.filter((event) => event.event === "route_estimate_endpoint_observed");
  assert.equal(endpointRecords.length, 2, "origin and destination must remain separate observations");
  const endpointByRole = Object.fromEntries(endpointRecords.map((event) => [event.data.endpointRole, event]));
  assert.deepEqual(Object.keys(endpointByRole).sort(), ["destination", "origin"]);
  assert.ok(endpointRecords.every((event) => event.estimateRef === endpointEstimateRef));
  assert.ok(endpointRecords.every((event) => event.operationRef === endpointOperationRef));
  assert.ok(endpointRecords.every((event) => event.correlationId === endpointCorrelationId));
  assert.equal(endpointByRole.origin.generation, 2, "origin generation must remain a top-level envelope field");
  assert.equal(endpointByRole.destination.generation, 3, "destination generation must remain a top-level envelope field");
  assert.equal(endpointByRole.origin.cardRef, routeCardRef);
  assert.equal(endpointByRole.origin.placeRef, routePlaceRef);
  assert.notEqual(endpointByRole.origin.cardRef, endpointByRole.destination.cardRef);
  assert.notEqual(endpointByRole.origin.placeRef, endpointByRole.destination.placeRef);
  const rejectedBeforeInvalidTypedFields = (await diagnostics.getRouteDiagnosticsStatus()).rejectedFieldCount;
  diagnostics.recordDiagnosticEvent({
    domain: "route", event: "route_estimate_endpoint_observed",
    refs: { operationRef: endpointOperationRef, generation: 1.5 },
    data: { endpointRole: "sideways" },
  });
  await diagnostics.getRouteDiagnosticsStatus();
  const invalidTypedFieldEvent = events.at(-1);
  assert.equal(invalidTypedFieldEvent.generation, undefined, "fractional envelope generation must be rejected");
  assert.equal(invalidTypedFieldEvent.data.endpointRole, undefined, "unknown endpointRole enum must be rejected");
  assert.equal((await diagnostics.getRouteDiagnosticsStatus()).rejectedFieldCount, rejectedBeforeInvalidTypedFields + 2);
  diagnostics.setCurrentDiagnosticOperationRef(null);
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
  let sessionStopNotifications = 0;
  const unregisterSessionStop = diagnostics.registerDiagnosticSessionStopListener(() => { sessionStopNotifications += 1; });
  const stopped = await diagnostics.stopDiagnosticSession();
  assert.equal(stopped.active, false, "stopDiagnosticSession must deactivate the recorder");
  assert.equal(sessionStopNotifications, 1, "Session stop must notify runtime-only context stores for cleanup");
  unregisterSessionStop();
  assert.equal(exportedBlob ? 1 : 0, downloadCountBeforeStop, "stopping must not implicitly export");
  assert.equal(diagnostics.createRouteDiagnosticTraceId(), null, "停止後不得再產生 correlation ID");
  const stopRecord = events.find((event) => event.event === "diagnostic_session_stopped");
  assert.ok(stopRecord, "stop command must persist a stop event");
  assert.equal(stopRecord.domain, "diagnostics");
  const exportResult = await diagnostics.exportRouteDiagnosticsSession();
  assert.equal(exportResult.eventCount, 11);
  assert.ok(exportedBlob, "the explicit export action must create an export payload");
  const exported = JSON.parse(await exportedBlob.text());
  assert.equal(exported.schemaVersion, 2);
  assert.equal(exported.integrity.integrityStatus, "incomplete");
  assert.ok(exported.integrity.rejectedFieldCount > 0);
  assert.equal(exported.integrity.attemptedEventCount, 11);
  assert.equal(exported.integrity.persistedEventCount, 11);
  assert.equal(exported.integrity.queueDrained, true);
  const weatherEvent = exported.events.find((event) => event.event === "weather_local_cache_skipped");
  assert.ok(weatherEvent, "the weather diagnostic event must be present in the exported JSON");
  assert.equal(weatherEvent.correlationId, traceId);
  assert.deepEqual(weatherEvent.data, weatherRecord.data);
  const exportedRouteValidation = exported.events.find((event) => event.event === "saved_estimate_validation");
  assert.ok(exportedRouteValidation, "the Route validation event must be present in JSON export");
  assert.equal(exportedRouteValidation.cardRef, routeCardRef);
  assert.equal(exportedRouteValidation.placeRef, routePlaceRef);
  assert.equal(exportedRouteValidation.correlationId, routeCorrelationId);
  for (const refKey of ["originCardRef", "destinationCardRef", "originPlaceRef", "destinationPlaceRef", "estimateOriginPlaceRef", "estimateDestinationPlaceRef"]) {
    assert.equal(exportedRouteValidation.data[refKey], undefined, `exported domain data must omit ${refKey}`);
  }
  const exportedEndpointRecords = exported.events.filter((event) => event.event === "route_estimate_endpoint_observed" && event.data.endpointRole);
  assert.equal(exportedEndpointRecords.length, 2);
  const exportedEndpointByRole = Object.fromEntries(exportedEndpointRecords.map((event) => [event.data.endpointRole, event]));
  assert.deepEqual(Object.keys(exportedEndpointByRole).sort(), ["destination", "origin"]);
  assert.ok(exportedEndpointRecords.every((event) => event.estimateRef === endpointEstimateRef));
  assert.equal(exportedEndpointByRole.origin.generation, 2);
  assert.equal(exportedEndpointByRole.destination.generation, 3);
  assert.equal(exportedEndpointByRole.origin.cardRef, routeCardRef);
  assert.equal(exportedEndpointByRole.origin.placeRef, routePlaceRef);
  const exportedInvalidEndpoint = exported.events.find((event) => event.operationRef === endpointOperationRef && event.generation === undefined && event.data.endpointRole === undefined);
  assert.ok(exportedInvalidEndpoint, "invalid endpoint enum and fractional generation must remain rejected in JSON export");
  const exportedTripEditorEvents = exported.events.filter((record) => record.domain === "trip_editor");
  assert.equal(exportedTripEditorEvents.length, 4);
  assert.ok(exportedTripEditorEvents.every((record) => record.operationRef === operationRef));
  const exportedSaveStarted = exportedTripEditorEvents.find((record) => record.event === "trip_editor.save_rpc.started");
  assert.equal(exportedSaveStarted?.rpcOperationId, rpcOperationId);
  const normalizedTripEditorData = (records) => records.map((record) => JSON.stringify({ event: record.event, data: record.data, operationRef: record.operationRef, rpcOperationId: record.rpcOperationId ?? null })).sort();
  assert.deepEqual(
    normalizedTripEditorData(exportedTripEditorEvents),
    normalizedTripEditorData(t01Records),
  );
  const exportedText = JSON.stringify(exported);
  for (const forbidden of ["MUST_NOT_BE_STORED", "25.03", "121.56", "api.open-meteo.com", "Bearer"]) {
    assert.equal(exportedText.includes(forbidden), false, `export must not contain ${forbidden}`);
  }
  console.log("Weather/Route diagnostic recorder persistence, JSON export and privacy test passed.");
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
