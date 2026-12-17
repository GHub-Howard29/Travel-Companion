import { APP_VERSION } from "../config/appVersion.ts";

const DATABASE_NAME = "travel-companion-route-debug";
const DATABASE_VERSION = 1;
const EVENT_STORE = "events";
const SESSION_STORE = "sessions";
const ACTIVE_SESSION_KEY = "tc_route_debug_active_session";
const LAST_SESSION_KEY = "tc_route_debug_last_session";
const MAX_EVENTS_PER_SESSION = 10_000;

type DiagnosticScalar = string | number | boolean | null;
type DiagnosticData = Record<string, DiagnosticScalar | string[]>;
type DiagnosticDomain = "diagnostics" | "weather" | "route" | "trip_editor";
type DiagnosticIntegrityStatus = "complete" | "incomplete" | "truncated" | "write_failed" | "storage_unavailable" | "queue_not_drained";
type DiagnosticErrorCode = "indexeddb_unavailable" | "transaction_failed" | "quota_exceeded" | "unknown";
type DiagnosticDevice = { browserFamily: "chrome" | "edge" | "firefox" | "safari" | "other"; osFamily: "windows" | "macos" | "ios" | "android" | "linux" | "other"; standalone: boolean };

type DiagnosticCounters = {
  attemptedEventCount: number;
  persistedEventCount?: number;
  writeFailedCount: number;
  rejectedFieldCount: number;
  droppedEventCount: number;
  truncated: boolean;
  lastWriteErrorCode?: DiagnosticErrorCode;
};

type RouteDiagnosticSession = {
  sessionId: string;
  schemaVersion?: 2;
  appVersion: string;
  gitCommit: string;
  startedAt: string;
  stoppedAt?: string;
  status: "active" | "stopped";
  eventCount: number;
  truncated: boolean;
  bootRef?: string;
  currentBootRef?: string;
  sequence?: number;
  attemptedEventCount?: number;
  persistedEventCount?: number;
  writeFailedCount?: number;
  rejectedFieldCount?: number;
  droppedEventCount?: number;
  lastWriteErrorCode?: DiagnosticErrorCode;
  device: DiagnosticDevice | { userAgent: string; platform: string; language: string; timezone: string; standalone: boolean };
};

type RouteDiagnosticEvent = {
  id: string;
  sessionId: string;
  eventId: string;
  timestamp: string;
  epochMs: number;
  event: string;
  schemaVersion?: 2;
  domain?: DiagnosticDomain;
  bootRef?: string;
  sequence?: number;
  operationRef?: string;
  correlationId?: string;
  effectRef?: string;
  generation?: number;
  tripRef?: string;
  cardRef?: string;
  placeRef?: string;
  mountRef?: string;
  targetRef?: string;
  providerGroupRef?: string;
  edgeRequestId?: string;
  providerAttemptId?: string;
  rpcOperationId?: string;
  pendingRevisionId?: string;
  tripLoadId?: string;
  estimateRef?: string;
  retryOfOperationRef?: string;
  traceId?: string | null;
  data: DiagnosticData;
};

type RouteDiagnosticsStatus = {
  available: boolean;
  active: boolean;
  sessionId: string | null;
  startedAt: string | null;
  eventCount: number;
  truncated: boolean;
  attemptedEventCount?: number;
  persistedEventCount?: number;
  writeFailedCount?: number;
  rejectedFieldCount?: number;
  droppedEventCount?: number;
  queuePendingCount?: number;
  queueDrained?: boolean;
  integrityStatus?: DiagnosticIntegrityStatus;
};

const SAFE_DIAGNOSTIC_KEYS = new Set([
  "source", "reason", "result", "mode", "endpointRole", "cardRef", "previousDestinationRef", "nextDestinationRef", "hasEstimate", "hasTravelEstimate",
  "originPlaceConfirmed", "destinationPlaceConfirmed", "flightConnection", "expiryValid", "expired", "expiresInMs",
  "departureTimeBasisMatches", "originKeyMatches", "destinationKeyMatches", "preferredModeChanged", "dependencyFieldsChanged", "isRouteLoading",
  "previewEstimatePresent", "previewMode", "routeErrorPresent", "activeSegmentPresent", "generation", "requestStatus", "httpStatus", "cached",
  "durationMs", "transitDaytimeFallback", "errorCode", "resultPresent", "eventLimitReached", "cacheDecision", "cacheReason", "triggerReason",
  "resultStatus", "responseArrived", "cacheWriteSkipped", "stateWriteSkipped", "readbackObserved", "targetRefEchoed", "previousGeneration", "nextGeneration", "pendingTargetCount",
  "replacementReason", "validationResult", "validationReason", "daysDataMatchesDesired", "versionAdvanced",
  "batchIndex", "batchCount", "retryAttempt", "requestCount", "resultCount", "forecastType", "cacheHit", "cacheMiss", "refreshRequired",
  "refreshSuppressed", "leaseAcquired", "providerDispatched", "responseOk", "correlationMatched", "standalone", "hasWeather", "showWeather",
  "identityMatched", "stateCommitted", "domConnected", "visible", "online", "cancelled", "abortRequested", "edgeRequestIdEchoed", "cloudSynced", "localSaved", "localChanged", "latestChanged",
  "saved", "valid", "readbackMatched", "versionAdvanced", "action", "provider", "stage", "attemptIndex", "retryOfOperationRef",
  "routeEstimate", "routeEstimateMode", "cacheLayer", "cacheDisposition", "cacheAgeMs", "refreshSuppressedReason", "eligibilityReason",
  "targetCount", "itemCount", "dailyTargetCount", "intervalTargetCount", "hourlyCount", "providerResultCount", "saveStage", "uiOutcome",
  "leaseStage", "metadataStage", "hydrationStage", "versionStage", "pendingStatus", "pendingDisposition", "readbackOutcome",
  "localRevision", "baseVersion", "currentVersion", "expectedVersion", "observedVersion", "durationSeconds", "distanceMeters",
  "hasPending", "hasLocalTrip", "hasCloudTrip", "previousShowWeather", "basePresent", "localPresent", "latestPresent", "resolvedPresent", "expectedPresent", "actualPresent", "baseShowWeather", "localShowWeather", "latestShowWeather", "resolvedShowWeather", "expectedShowWeather", "actualShowWeather", "conflict", "chosenSource", "dateCount", "dayCount", "changedDayCount", "changedFieldCount", "rpcCalled",
  "requestDispatched", "fallbackAttempted", "providerHttpStatus", "providerDurationMs", "targetEligible", "targetSuppressed", "cacheRowPresent",
  "refreshRequired", "transition", "effectPhase", "effectCleanupReason", "stateSource", "cacheSource", "cloudReadSource",
  "cardType", "includeInTravelCalculation", "tripMode", "isFlightConnection", "hasDepartureTime", "hasArrivalTime",
  "permissionAllowed", "version", "operationCount", "cloudReadCount", "readbackCount", "metadataUpdateCount", "leaseCheckCount",
  "mode", "purpose", "path", "trigger", "scope", "outcome", "blockReason", "errorClass", "failedStep", "decision",
  "transition", "owner", "validationCode", "interruptionType", "lastKnownStage", "readbackOutcome", "previousStatus", "nextStatus",
  "statusBefore", "statusAfter", "hydrationStatus", "hydrationResult", "finalStatus", "localRecordStatus", "metadataStatus",
  "participantHydrationStatus", "itineraryVersionStatus", "saveRpcStatus", "readbackStatus", "pendingStatus", "leaseStatus",
  "postSaveStatus", "uiStatus", "errorStage", "pendingRevisionState", "reasonCode",
  "online", "allowed", "found", "sessionPresent", "sessionLookupErrorPresent", "validationPending", "rpcWillRun", "dispatch", "released", "cleanupSucceeded", "editorSyncAttempted", "listRefreshSucceeded",
  "acquired", "renewed", "leaseFound", "ownerUserMatches", "ownerClientMatches", "daysDataChanged", "revisionMatched",
  "expectedRevisionMatches", "daysDataMatchesDesired", "localRecordUpdated", "stateDispatched", "stateCommitted", "modalOpen",
  "isLoading", "rpcMayBeInFlight", "submitLockPresent", "overlapSuspected", "logoutInProgress", "editPermission",
  "remoteUpdatedAtChanged", "syncEditors", "localMarkerPresent", "expectedUpdatedAtPresent", "snapshotUpdatedAtPresent",
  "currentVersionValid", "updatedAtPresent", "cloudUpdatedAtPresent", "tripFound", "versionRead", "sourceRevisionMatches",
  "baseVersionPresent", "selectedTripMatches", "cloudFound", "comparable", "retryAttempted", "conflictDetected",
  "recoveryError", "lastErrorPresent", "currentTripCommitted", "tripOptionsCommitted", "attempted", "shapeEquivalent",
  "dispatchMayHaveReachedServer", "eventChainComplete", "diagnosticWriteHealthy", "truncated", "queueDrained",
  "expectedVersion", "affectedRows", "inputDayCount", "resultDayCount", "dayCountDelta", "addedDayCount", "removedDayCount",
  "previousGeneration", "nextGeneration", "pendingTargetCount",
  "addedEmptyDayCount", "emptyRemovedDayCount", "removedCardCount", "dayKeyCount", "dayKeyCountBefore", "dayKeyCountAfter",
  "emptyDayCount", "cardCount", "cardCountBefore", "cardCountAfter", "participantRowCount", "invalidRowCount",
  "duplicateCount", "attempt", "inFlightCount", "readbackVersion", "tripCount", "pendingDayCount",
  "pendingEmptyDayCount", "pendingCardCount", "conflictCount", "resolutionChoiceCount",
]);

const tripRefs = new Map<string, string>();
const cardRefs = new Map<string, string>();
const placeRefs = new Map<string, string>();
const estimateRefs = new Map<string, string>();
const targetRefs = new Map<string, string>();
const lastDedupedEvents = new Map<string, string>();
let writeQueue: Promise<void> = Promise.resolve();
let lastWriteError: Error | null = null;
let databasePromise: Promise<IDBDatabase> | null = null;
let activeSessionCache: RouteDiagnosticSession | null | undefined;
let queuePendingCount = 0;
let sessionCounters: DiagnosticCounters = { attemptedEventCount: 0, writeFailedCount: 0, rejectedFieldCount: 0, droppedEventCount: 0, truncated: false };
let stoppingSession = false;
let eventSequence = 0;
let currentBootRef: string | null = null;
let sessionRuntimeReady = false;
let resumeSessionPromise: Promise<RouteDiagnosticsStatus> | null = null;
let resumeSessionOnBootPromise: Promise<RouteDiagnosticsStatus> | null = null; // module bootstrap readiness
let currentDiagnosticOperationRef: string | null = null;
const diagnosticSessionStopListeners = new Set<() => void>();

const createId = (): string => {
  if (typeof globalThis.crypto?.randomUUID !== "function") {
    throw new Error("此瀏覽器無法產生安全診斷識別碼。");
  }
  return globalThis.crypto.randomUUID();
};

const createOpaqueRef = (): string => createId();

const isUuidV4 = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const getErrorCode = (error: unknown): DiagnosticErrorCode => {
  const name = error instanceof DOMException ? error.name : error instanceof Error ? error.name : "";
  if (name === "QuotaExceededError") return "quota_exceeded";
  if (name === "NotSupportedError" || name === "InvalidStateError") return "indexeddb_unavailable";
  if (name === "AbortError" || name === "UnknownError" || name === "ConstraintError") return "transaction_failed";
  return "unknown";
};

const getLocalStorage = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

const readActiveSession = (): RouteDiagnosticSession | null => {
  if (activeSessionCache !== undefined) return activeSessionCache;
  const storage = getLocalStorage();
  if (!storage) {
    activeSessionCache = null;
    return null;
  }
  try {
    const raw = storage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) {
      activeSessionCache = null;
      return null;
    }
    const session = JSON.parse(raw) as RouteDiagnosticSession;
    activeSessionCache = session.status === "active" ? session : null;
    return activeSessionCache;
  } catch {
    activeSessionCache = null;
    return null;
  }
};

const writeActiveSession = (session: RouteDiagnosticSession): void => {
  const storage = getLocalStorage();
  if (!storage) throw new Error("此瀏覽器無法使用本機儲存。");
  storage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session));
  activeSessionCache = session;
};

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== ACTIVE_SESSION_KEY) return;
    if (!event.newValue) {
      activeSessionCache = null;
      return;
    }
    try {
      const session = JSON.parse(event.newValue) as RouteDiagnosticSession;
      activeSessionCache = session.status === "active" ? session : null;
    } catch {
      activeSessionCache = null;
    }
  });
}

const openDatabase = (): Promise<IDBDatabase> => {
  if (databasePromise) return databasePromise;
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("此瀏覽器不支援本機診斷儲存。"));
  }

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(EVENT_STORE)) {
        const events = database.createObjectStore(EVENT_STORE, { keyPath: "id" });
        events.createIndex("sessionId", "sessionId", { unique: false });
      }
      if (!database.objectStoreNames.contains(SESSION_STORE)) {
        database.createObjectStore(SESSION_STORE, { keyPath: "sessionId" });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        databasePromise = null;
      };
      resolve(database);
    };
    request.onerror = () => {
      databasePromise = null;
      reject(request.error ?? new Error("無法開啟本機診斷資料庫。"));
    };
    request.onblocked = () => {
      databasePromise = null;
      reject(new Error("診斷資料庫正在更新，請關閉其他 App 分頁後重試。"));
    };
  });
  return databasePromise;
};

const transactionDone = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("診斷資料寫入失敗。"));
    transaction.onabort = () => reject(transaction.error ?? new Error("診斷資料交易已中止。"));
  });

const putSession = async (session: RouteDiagnosticSession): Promise<void> => {
  const database = await openDatabase();
  const transaction = database.transaction(SESSION_STORE, "readwrite");
  transaction.objectStore(SESSION_STORE).put(session);
  await transactionDone(transaction);
};

const getSession = async (sessionId: string): Promise<RouteDiagnosticSession | null> => {
  const database = await openDatabase();
  const transaction = database.transaction(SESSION_STORE, "readonly");
  const done = transactionDone(transaction);
  const request = transaction.objectStore(SESSION_STORE).get(sessionId);
  const result = await new Promise<RouteDiagnosticSession | null>((resolve, reject) => {
    request.onsuccess = () => resolve((request.result as RouteDiagnosticSession | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error("無法讀取診斷 Session。"));
  });
  await done;
  return result;
};

const addEvent = async (event: RouteDiagnosticEvent): Promise<void> => {
  const database = await openDatabase();
  const transaction = database.transaction(EVENT_STORE, "readwrite");
  transaction.objectStore(EVENT_STORE).add(event);
  await transactionDone(transaction);
};

const getSessionEvents = async (sessionId: string): Promise<RouteDiagnosticEvent[]> => {
  const database = await openDatabase();
  const transaction = database.transaction(EVENT_STORE, "readonly");
  const done = transactionDone(transaction);
  const request = transaction.objectStore(EVENT_STORE).index("sessionId").getAll(sessionId);
  const events = await new Promise<RouteDiagnosticEvent[]>((resolve, reject) => {
    request.onsuccess = () => resolve((request.result as RouteDiagnosticEvent[]) ?? []);
    request.onerror = () => reject(request.error ?? new Error("無法讀取診斷事件。"));
  });
  await done;
  return events.sort((left, right) => left.epochMs - right.epochMs || left.eventId.localeCompare(right.eventId));
};

const countSessionEvents = async (sessionId: string): Promise<number> => {
  const database = await openDatabase();
  const transaction = database.transaction(EVENT_STORE, "readonly");
  const done = transactionDone(transaction);
  const request = transaction.objectStore(EVENT_STORE).index("sessionId").count(sessionId);
  const count = await new Promise<number>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("無法計算診斷事件。"));
  });
  await done;
  return count;
};

const getDeviceMetadata = (): DiagnosticDevice => {
  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent.toLowerCase();
  const platform = typeof navigator === "undefined" ? "" : navigator.platform.toLowerCase();
  const browserFamily: DiagnosticDevice["browserFamily"] = /edg\//.test(userAgent)
    ? "edge"
    : /firefox\//.test(userAgent)
      ? "firefox"
      : /chrome\//.test(userAgent)
        ? "chrome"
        : /safari\//.test(userAgent) && !/chrome\//.test(userAgent)
          ? "safari"
          : "other";
  const osFamily: DiagnosticDevice["osFamily"] = /android/.test(userAgent)
    ? "android"
    : /iphone|ipad|ipod/.test(userAgent)
      ? "ios"
      : /win/.test(platform)
        ? "windows"
        : /mac/.test(platform)
          ? "macos"
          : /linux/.test(platform) || /linux/.test(userAgent)
            ? "linux"
            : "other";
  return {
    browserFamily,
    osFamily,
    standalone: typeof matchMedia !== "undefined" && matchMedia("(display-mode: standalone)").matches,
  };
};

export const isRouteDiagnosticsActive = (): boolean =>
  sessionRuntimeReady && Boolean(readActiveSession());

export const createRouteDiagnosticTraceId = (): string | null =>
  isRouteDiagnosticsActive() ? createId() : null;

const getEntityRef = (
  rawId: string | null | undefined,
  refs: Map<string, string>,
): string | null => {
  if (!rawId || !isRouteDiagnosticsActive()) return null;
  const existing = refs.get(rawId);
  if (existing) return existing;
  try {
    const reference = createOpaqueRef();
    refs.set(rawId, reference);
    return reference;
  } catch {
    sessionCounters = { ...sessionCounters, rejectedFieldCount: sessionCounters.rejectedFieldCount + 1 };
    return null;
  }
};

export const getRouteDiagnosticTripRef = (tripId: string | null | undefined): string | null =>
  getEntityRef(tripId, tripRefs);

export const getRouteDiagnosticCardRef = (cardId: string | null | undefined): string | null =>
  getEntityRef(cardId, cardRefs);

export const getRouteDiagnosticPlaceRef = (placeId: string | null | undefined): string | null =>
  getEntityRef(placeId, placeRefs);

export const getRouteDiagnosticEstimateRef = (runtimeKey: string | null | undefined): string | null =>
  getEntityRef(runtimeKey, estimateRefs);

export const getRouteDiagnosticTargetRef = (runtimeKey: string | null | undefined): string | null =>
  getEntityRef(runtimeKey, targetRefs);

export const registerDiagnosticSessionStopListener = (listener: () => void): (() => void) => {
  diagnosticSessionStopListeners.add(listener);
  return () => diagnosticSessionStopListeners.delete(listener);
};

export const createDiagnosticRef = (): string => createOpaqueRef();

export const createRouteDiagnosticOperationRef = (): string | null =>
  isRouteDiagnosticsActive() ? createOpaqueRef() : null;

export const setCurrentDiagnosticOperationRef = (operationRef: string | null): void => {
  currentDiagnosticOperationRef = isUuidV4(operationRef) ? operationRef : null;
};

export const getCurrentDiagnosticOperationRef = (): string | null =>
  isRouteDiagnosticsActive() ? currentDiagnosticOperationRef : null;

type DiagnosticEventInput = {
  domain: DiagnosticDomain;
  event: string;
  data?: Record<string, unknown>;
  refs?: Partial<Pick<RouteDiagnosticEvent, "operationRef" | "correlationId" | "effectRef" | "generation" | "tripRef" | "cardRef" | "placeRef" | "mountRef" | "targetRef" | "providerGroupRef" | "edgeRequestId" | "providerAttemptId" | "rpcOperationId" | "pendingRevisionId" | "tripLoadId" | "estimateRef" | "retryOfOperationRef">>;
  dedupeKey?: string;
};

const domainForLegacyEvent = (event: string): DiagnosticDomain =>
  event.startsWith("weather_") || event.startsWith("weather.") ? "weather" :
  event.startsWith("trip_editor_") || event.startsWith("trip-editor-") || event.startsWith("trip_editor.") ? "trip_editor" :
  event.startsWith("diagnostic_session_") || event.startsWith("diagnostic_session.") ? "diagnostics" : "route";

const stringEnums: Record<string, readonly string[]> = {
  purpose: ["base", "post_metadata", "readback", "cas_preflight", "recovery", "unknown"],
  result: ["updated", "no_row_conflict", "db_error", "skipped_no_session", "session_lookup_error_skipped", "rpc_success_null", "rpc_success_mapping", "rpc_error", "mapping_invalid", "unchanged", "changed", "error", "matched", "mismatch", "unknown", "success", "failed", "conflict", "not_run", "retry", "not_comparable", "not_found", "pending", "cancelled", "skipped", "warning", "cloud_snapshot_changed", "conflict_rebuilt_as_non_conflict"],
  resultStatus: ["fresh", "stale", "waiting", "unavailable", "long_range", "ineligible", "unknown"],
  replacementReason: ["target_signature_changed", "online_changed", "trip_changed", "permission_or_logout", "effect_dependency_changed", "unknown"],
  validationResult: ["accepted", "rejected", "unknown"],
  validationReason: ["time_snapshot_mismatch", "stored_card_mismatch", "invalid_request_item", "day_missing", "card_missing", "invalid_card_data", "show_weather_false", "place_missing", "place_mismatch", "forecast_date_mismatch", "unknown"],
  path: ["itinerary_changed", "metadata_only", "unknown"],
  scope: ["trip", "unknown"],
  outcome: ["success", "failed", "conflict", "unknown"],
  blockReason: ["permission_or_logout", "remote_change_detected", "lease_lost", "offline", "unknown"],
  errorClass: ["network", "database", "conflict", "response", "unknown"],
  failedStep: ["version", "trip_select", "participant_hydration", "unknown"],
  decision: ["confirmed", "cancelled"],
  transition: ["written_synced", "skipped_newer_revision", "write_failed", "unknown"],
  owner: ["modal", "temporary_update", "unknown"],
  validationCode: ["valid", "invalid", "unknown"],
  interruptionType: ["pagehide", "unmount", "unknown"],
  lastKnownStage: ["submit", "lease", "cloud_snapshot", "metadata", "hydration", "version", "save", "readback", "pending", "ui_outcome", "unknown"],
  readbackOutcome: ["matched", "mismatch", "unknown", "not_run"],
  previousStatus: ["pending", "synced", "conflict", "unknown"],
  nextStatus: ["pending", "synced", "conflict", "unknown"],
  statusBefore: ["pending", "synced", "conflict", "unknown"],
  statusAfter: ["pending", "synced", "conflict", "unknown"],
  hydrationStatus: ["success", "skipped", "error", "unknown"],
  hydrationResult: ["skipped_no_session", "session_lookup_error_skipped", "rpc_success_null", "rpc_success_mapping", "rpc_error", "mapping_invalid", "unknown"],
  finalStatus: ["pending", "synced", "conflict", "unknown"],
  localRecordStatus: ["updated", "unchanged", "unknown"],
  metadataStatus: ["cas_saved", "unchanged", "failed", "unknown"],
  participantHydrationStatus: ["success", "skipped", "error", "unknown"],
  itineraryVersionStatus: ["unchanged", "advanced", "failed", "unknown"],
  saveRpcStatus: ["not_started", "started", "saved", "failed", "conflict", "unknown"],
  readbackStatus: ["matched", "mismatch", "failed", "not_run", "unknown"],
  pendingStatus: ["pending", "synced", "conflict", "unknown"],
  leaseStatus: ["ready", "lost", "failed", "unknown"],
  postSaveStatus: ["success", "warning", "skipped", "unknown"],
  uiStatus: ["success", "failed", "unknown"],
  errorStage: ["validation", "submit_preflight", "cloud_snapshot", "lease", "metadata_snapshot", "metadata_cas", "participant_hydration", "itinerary_version", "save_rpc", "readback", "pending", "local_record", "post_save", "ui", "unknown"],
  pendingRevisionState: ["available", "not_available", "sentinel", "unknown"],
  reasonCode: ["metadata_only", "lease_failed", "metadata_failed", "hydration_failed", "version_changed", "version_read_failed", "other", "unknown"],
  source: ["itinerary-card-render", "estimate-eligibility", "card-save-auto-route", "card-delete-auto-route", "copy-cards-auto-route", "itinerary-auto", "manual-save", "route-panel", "time-adjustment", "order-change", "sync-merge", "local-read", "cloud-read", "version-info", "weather-effect", "weather-local-cache", "weather-edge", "trip-editor", "unknown"],
  chosenSource: ["base", "local", "cloud", "both", "unknown"],
  reason: ["valid", "missing_estimate", "origin_place_unconfirmed", "destination_place_unconfirmed", "flight_connection", "invalid_expiry", "expired", "transit_time_basis_mismatch", "origin_key_mismatch", "destination_key_mismatch", "stale_generation", "panel_closed", "segment_changed", "online_changed", "trip_changed", "target_signature_changed", "permission_or_logout", "remote_change_detected", "lease_lost", "version_conflict", "metadata_only", "lease_failed", "metadata_failed", "hydration_failed", "version_changed", "version_read_failed", "manual_toggle", "effect_dependency_changed", "eligibility_auto_disable", "other", "unknown", "not_observed"],
  mode: ["drive", "walk", "transit", "unknown"],
  endpointRole: ["origin", "destination"],
  triggerReason: ["itinerary_weather_effect", "manual_refresh", "target_changed", "cache_missing", "cache_stale", "online_changed", "unknown"],
  cacheDecision: ["invoke_required", "reused_fresh", "reused_stale", "skipped", "hit", "miss", "refresh_suppressed", "unknown"],
  cacheReason: ["cache_missing", "cache_fresh", "cache_stale", "target_mismatch", "refresh_stopped", "offline", "ineligible", "long_range_retry_window", "successful_cache_within_6h", "target_or_freshness_mismatch", "unknown"],
  requestStatus: ["missing", "pending", "success", "failed", "unavailable", "skipped", "unknown"],
  forecastType: ["daily", "interval", "unknown"],
  errorCode: ["timeout", "network", "http_error", "invalid_response", "aborted", "db_42501", "db_23514", "db_23505", "db_23503", "db_23502", "db_22P02", "db_40001", "db_40P01", "db_57014", "db_08000", "db_other", "unknown"],
  disposition: ["adopted", "ignored", "not_observed", "unknown"],
  action: ["routeEstimate", "placeAutocomplete", "placePhotos", "commonsPhotoSearch", "commonsPhotoCategories", "commonsCategoryPhotos", "commonsPrecisionSearch", "unknown"],
  provider: ["google_routes", "open_meteo", "unknown"],
  stage: ["daily", "interval", "coordinates", "route", "readback", "save", "submit", "lease", "submit_preflight", "validation", "cloud_snapshot", "editor_initial_snapshot", "metadata_snapshot", "metadata", "metadata_cas", "cas_post_update", "cas_preflight", "metadata_cas_preflight_snapshot", "metadata_cas_post_update", "metadata_version_recovery", "pending", "version", "itinerary_version", "hydration", "save_rpc_readback", "final_trip_list_refresh", "local_record", "post_save", "ui_outcome", "recovery", "unknown"],
};
const booleanKeys = new Set(["hasEstimate", "hasTravelEstimate", "originPlaceConfirmed", "destinationPlaceConfirmed", "flightConnection", "expiryValid", "expired", "departureTimeBasisMatches", "originKeyMatches", "destinationKeyMatches", "preferredModeChanged", "dependencyFieldsChanged", "isRouteLoading", "previewEstimatePresent", "routeErrorPresent", "activeSegmentPresent", "cached", "transitDaytimeFallback", "resultPresent", "eventLimitReached", "cacheHit", "cacheMiss", "refreshRequired", "refreshSuppressed", "leaseAcquired", "providerDispatched", "responseOk", "correlationMatched", "standalone", "hasWeather", "showWeather", "previousShowWeather", "basePresent", "localPresent", "latestPresent", "resolvedPresent", "expectedPresent", "actualPresent", "baseShowWeather", "localShowWeather", "latestShowWeather", "resolvedShowWeather", "expectedShowWeather", "actualShowWeather", "conflict", "identityMatched", "stateCommitted", "domConnected", "visible", "online", "cancelled", "abortRequested", "edgeRequestIdEchoed", "responseArrived", "cacheWriteSkipped", "stateWriteSkipped", "readbackObserved", "targetRefEchoed", "cloudSynced", "localSaved", "localChanged", "latestChanged", "saved", "valid", "readbackMatched", "versionAdvanced", "permissionAllowed", "validationPending", "sessionPresent", "sessionLookupErrorPresent", "rpcWillRun", "dispatch", "allowed", "found", "acquired", "renewed", "leaseFound", "ownerUserMatches", "ownerClientMatches", "daysDataChanged", "revisionMatched", "expectedRevisionMatches", "daysDataMatchesDesired", "localRecordUpdated", "stateDispatched", "modalOpen", "isLoading", "rpcMayBeInFlight", "submitLockPresent", "overlapSuspected", "logoutInProgress", "editPermission", "remoteUpdatedAtChanged", "syncEditors", "localMarkerPresent", "expectedUpdatedAtPresent", "snapshotUpdatedAtPresent", "currentVersionValid", "updatedAtPresent", "cloudUpdatedAtPresent", "tripFound", "versionRead", "sourceRevisionMatches", "baseVersionPresent", "selectedTripMatches", "cloudFound", "comparable", "retryAttempted", "conflictDetected", "recoveryError", "lastErrorPresent", "currentTripCommitted", "tripOptionsCommitted", "attempted", "shapeEquivalent", "dispatchMayHaveReachedServer", "eventChainComplete", "diagnosticWriteHealthy", "truncated", "queueDrained"]);
const numberBounds: Record<string, { min: number; max: number }> = {
  generation: { min: 0, max: 1_000_000 }, httpStatus: { min: 100, max: 599 }, durationMs: { min: 0, max: 3_600_000 },
  version: { min: 0, max: 2_147_483_647 }, currentVersion: { min: 0, max: 2_147_483_647 }, baseVersion: { min: 0, max: 2_147_483_647 }, expectedVersion: { min: 0, max: 2_147_483_647 }, localRevision: { min: 0, max: 2_147_483_647 }, affectedRows: { min: 0, max: 1 }, inputDayCount: { min: 0, max: 3650 }, resultDayCount: { min: 0, max: 3650 }, dayCount: { min: 0, max: 3650 }, previousDayCount: { min: 0, max: 3650 }, dayCountDelta: { min: -3650, max: 3650 }, addedDayCount: { min: 0, max: 3650 }, removedDayCount: { min: 0, max: 3650 }, addedEmptyDayCount: { min: 0, max: 3650 }, emptyRemovedDayCount: { min: 0, max: 3650 }, removedCardCount: { min: 0, max: 100000 }, dayKeyCount: { min: 0, max: 3650 }, dayKeyCountBefore: { min: 0, max: 3650 }, dayKeyCountAfter: { min: 0, max: 3650 }, emptyDayCount: { min: 0, max: 3650 }, cardCount: { min: 0, max: 100000 }, cardCountBefore: { min: 0, max: 100000 }, cardCountAfter: { min: 0, max: 100000 }, participantRowCount: { min: 0, max: 100000 }, invalidRowCount: { min: 0, max: 100000 }, duplicateCount: { min: 0, max: 100000 }, attempt: { min: 0, max: 1000 }, inFlightCount: { min: 0, max: 1000 }, readbackVersion: { min: 0, max: 2_147_483_647 }, tripCount: { min: 0, max: 100000 }, pendingDayCount: { min: 0, max: 3650 }, pendingEmptyDayCount: { min: 0, max: 3650 }, pendingCardCount: { min: 0, max: 100000 }, conflictCount: { min: 0, max: 100000 }, resolutionChoiceCount: { min: 0, max: 100000 },
  expiresInMs: { min: -31_536_000_000, max: 31_536_000_000 }, batchIndex: { min: 0, max: 10_000 }, batchCount: { min: 0, max: 10_000 },
  retryAttempt: { min: 0, max: 20 }, requestCount: { min: 0, max: 10_000 }, resultCount: { min: 0, max: 10_000 }, attemptIndex: { min: 1, max: 100 },
  previousGeneration: { min: 0, max: 1_000_000 }, nextGeneration: { min: 0, max: 1_000_000 }, pendingTargetCount: { min: 0, max: 10_000 },
};
const boundedStringKeys = new Set(["source", "reason", "mode", "endpointRole", "path", "stage", "purpose", "action", "trigger", "scope", "outcome", "blockReason", "triggerReason", "cacheDecision", "cacheReason", "requestStatus", "forecastType", "errorCode", "errorClass", "failedStep", "decision", "transition", "owner", "validationCode", "interruptionType", "lastKnownStage", "readbackOutcome", "previousStatus", "nextStatus", "statusBefore", "statusAfter", "hydrationStatus", "hydrationResult", "finalStatus", "localRecordStatus", "metadataStatus", "participantHydrationStatus", "itineraryVersionStatus", "saveRpcStatus", "readbackStatus", "pendingStatus", "leaseStatus", "postSaveStatus", "uiStatus", "errorStage", "pendingRevisionState", "reasonCode", "disposition", "provider", "resultStatus", "replacementReason", "validationResult", "validationReason"]);

const sanitizeTypedData = (input?: Record<string, unknown>): DiagnosticData => {
  const safe: DiagnosticData = {};
  if (!input) return safe;
  for (const [key, value] of Object.entries(input)) {
    if (!SAFE_DIAGNOSTIC_KEYS.has(key) || key.endsWith("Id") || /token|secret|authorization|url|body|title|address|latitude|longitude/i.test(key)) {
      sessionCounters.rejectedFieldCount += 1;
      continue;
    }
    if (booleanKeys.has(key)) {
      if (typeof value === "boolean") safe[key] = value;
      else sessionCounters.rejectedFieldCount += 1;
      continue;
    }
    const bounds = numberBounds[key];
    if (bounds) {
      if (typeof value === "number" && Number.isInteger(value) && value >= bounds.min && value <= bounds.max) safe[key] = value;
      else sessionCounters.rejectedFieldCount += 1;
      continue;
    }
    if (boundedStringKeys.has(key)) {
      const allowed = stringEnums[key];
      if (typeof value === "string" && value.length <= 64 && allowed?.includes(value)) safe[key] = value;
      else sessionCounters.rejectedFieldCount += 1;
      continue;
    }
    if (key === "result" && typeof value === "string" && value.length <= 64 && /^[a-z][a-z0-9_]*$/.test(value)) {
      safe[key] = value;
      continue;
    }
    if (typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 31_536_000_000) safe[key] = value;
    else if (typeof value === "boolean") safe[key] = value;
    else sessionCounters.rejectedFieldCount += 1;
  }
  return safe;
};

const persistEvent = (event: RouteDiagnosticEvent): Promise<void> => {
  queuePendingCount += 1;
  sessionCounters.attemptedEventCount += 1;
  writeQueue = writeQueue.then(async () => {
    try {
      await addEvent(event);
      sessionCounters.persistedEventCount = (sessionCounters.persistedEventCount ?? 0) + 1;
    } catch (error) {
      lastWriteError = error instanceof Error ? error : new Error("診斷事件寫入失敗。");
      sessionCounters.writeFailedCount += 1;
      sessionCounters.lastWriteErrorCode = getErrorCode(error);
    } finally {
      queuePendingCount = Math.max(0, queuePendingCount - 1);
      const session = readActiveSession();
      if (session) {
        const updated = { ...session, ...sessionCounters, sequence: eventSequence };
        try { writeActiveSession(updated); } catch { /* IndexedDB 仍是事件資料的唯一來源。 */ }
        try { await putSession(updated); } catch (error) {
          lastWriteError = error instanceof Error ? error : new Error("診斷 Session 計數寫入失敗。");
          sessionCounters.writeFailedCount += 1;
          sessionCounters.lastWriteErrorCode = getErrorCode(error);
        }
      }
    }
  });
  return writeQueue;
};

const buildV2Event = (input: DiagnosticEventInput): RouteDiagnosticEvent | null => {
  const session = readActiveSession();
  if (!sessionRuntimeReady || !session || stoppingSession) return null;
  if (sessionCounters.attemptedEventCount >= MAX_EVENTS_PER_SESSION) {
    sessionCounters.droppedEventCount += 1;
    sessionCounters.truncated = true;
    const limited = { ...session, ...sessionCounters, truncated: true };
    try { writeActiveSession(limited); } catch { /* IndexedDB 仍是事件資料的唯一來源。 */ }
    void putSession(limited).catch(() => undefined);
    return null;
  }
  const eventId = createId();
  eventSequence += 1;
  const epochMs = Date.now();
  const refs: Partial<RouteDiagnosticEvent> = {};
  for (const [key, value] of Object.entries(input.refs ?? {})) {
    if (value === undefined) continue;
    if (key === "generation" || key === "previousGeneration" || key === "nextGeneration") {
      const bounds = numberBounds[key];
      if (typeof value === "number" && Number.isInteger(value) && value >= bounds.min && value <= bounds.max) {
        (refs as Record<string, unknown>)[key] = value;
      } else sessionCounters.rejectedFieldCount += 1;
      continue;
    }
    if (isUuidV4(value)) (refs as Record<string, unknown>)[key] = value;
    else sessionCounters.rejectedFieldCount += 1;
  }
  const bootRef = currentBootRef ?? session.currentBootRef ?? session.bootRef;
  if (!isUuidV4(bootRef)) {
    sessionCounters.rejectedFieldCount += 1;
    return null;
  }
  return {
    id: `${session.sessionId}:${eventId}`, sessionId: session.sessionId, eventId,
    timestamp: new Date(epochMs).toISOString(), epochMs, event: input.event, schemaVersion: 2,
    domain: input.domain, bootRef, sequence: eventSequence, ...refs, data: sanitizeTypedData(input.data),
  };
};

export const recordDiagnosticEvent = (input: DiagnosticEventInput): string | null => {
  if (input.dedupeKey) {
    const signature = JSON.stringify({ domain: input.domain, event: input.event, refs: input.refs, data: input.data });
    if (lastDedupedEvents.get(input.dedupeKey) === signature) return null;
    lastDedupedEvents.set(input.dedupeKey, signature);
  }
  const event = buildV2Event(input);
  if (!event) return null;
  void persistEvent(event);
  return event.eventId;
};

export const recordRouteDiagnosticEvent = (
  event: string, data?: Record<string, unknown>, options?: { traceId?: string | null; dedupeKey?: string; refs?: DiagnosticEventInput["refs"] },
): void => {
  const session = readActiveSession();
  if (!session || stoppingSession) return;
  const domain = domainForLegacyEvent(event);
  if (options?.dedupeKey) {
    const signature = JSON.stringify({ event, data, refs: options?.refs });
    if (lastDedupedEvents.get(options.dedupeKey) === signature) return;
    lastDedupedEvents.set(options.dedupeKey, signature);
  }
  const eventData = { ...(data ?? {}) };
  const isWeatherInvoke = event === "weather_edge_invoke_started";
  const rawTripRef = isWeatherInvoke && typeof eventData.tripRef === "string" ? eventData.tripRef : null;
  const rawCardRefs = isWeatherInvoke && Array.isArray(eventData.cardRefs) ? eventData.cardRefs.filter((value): value is string => typeof value === "string") : [];
  const rawPlaceRefs = isWeatherInvoke && Array.isArray(eventData.placeRefs) ? eventData.placeRefs.filter((value): value is string => typeof value === "string") : [];
  const rawTargetRefs = isWeatherInvoke && Array.isArray(eventData.targetRefs) ? eventData.targetRefs.filter((value): value is string => typeof value === "string") : [];
  if (isWeatherInvoke) {
    delete eventData.tripRef;
    delete eventData.cardRefs;
    delete eventData.placeRefs;
    delete eventData.targetRefs;
  }
  const refs: DiagnosticEventInput["refs"] = {
    ...(options?.refs ?? {}),
    ...(isUuidV4(options?.traceId) ? { correlationId: options.traceId } : {}),
  };
  const eventEnvelope: RouteDiagnosticEvent | null = buildV2Event({ domain, event, data: eventData, refs });
  if (eventEnvelope && isWeatherInvoke) {
    if (rawTripRef) eventEnvelope.tripRef = getRouteDiagnosticTripRef(rawTripRef) ?? undefined;
    if (rawCardRefs.length) eventEnvelope.cardRef = getRouteDiagnosticCardRef(rawCardRefs[0]) ?? undefined;
    if (rawPlaceRefs.length) eventEnvelope.placeRef = getRouteDiagnosticPlaceRef(rawPlaceRefs[0]) ?? undefined;
    if (rawTargetRefs.length) eventEnvelope.targetRef = getRouteDiagnosticTargetRef(rawTargetRefs[0]) ?? undefined;
  }
  if (eventEnvelope) void persistEvent(eventEnvelope);
};

const createSessionRecord = (): RouteDiagnosticSession => {
  const now = new Date().toISOString();
  const bootRef = createOpaqueRef();
  return {
    sessionId: createId(), schemaVersion: 2, appVersion: APP_VERSION,
    gitCommit: import.meta.env.VITE_GIT_COMMIT ?? "unknown", startedAt: now, status: "active",
    eventCount: 0, bootRef, currentBootRef: bootRef, sequence: 0,
    ...sessionCounters, device: getDeviceMetadata(),
  };
};

const initializeBoot = (session: RouteDiagnosticSession): RouteDiagnosticSession => {
  const bootRef = createOpaqueRef();
  currentBootRef = bootRef;
  eventSequence = Math.max(0, session.sequence ?? 0);
  sessionCounters = {
    attemptedEventCount: session.attemptedEventCount ?? session.eventCount ?? 0,
    persistedEventCount: session.persistedEventCount ?? session.eventCount ?? 0,
    writeFailedCount: session.writeFailedCount ?? 0, rejectedFieldCount: session.rejectedFieldCount ?? 0,
    droppedEventCount: session.droppedEventCount ?? 0, truncated: session.truncated,
    ...(session.lastWriteErrorCode ? { lastWriteErrorCode: session.lastWriteErrorCode } : {}),
  };
  return { ...session, currentBootRef: bootRef };
};

export const startDiagnosticSession = async (): Promise<RouteDiagnosticsStatus> => {
  if (resumeSessionOnBootPromise) await resumeSessionOnBootPromise;
  sessionRuntimeReady = false;
  if (readActiveSession()) {
    sessionRuntimeReady = true;
    return getRouteDiagnosticsStatus();
  }
  const storage = getLocalStorage();
  if (!storage) throw new Error("此瀏覽器無法使用本機儲存。");
  if (storage.getItem(LAST_SESSION_KEY)) throw new Error("請先重新匯出或清除上次診斷紀錄，再開始新的追蹤。");
  await openDatabase();
  lastWriteError = null; writeQueue = Promise.resolve(); queuePendingCount = 0; stoppingSession = false;
  sessionCounters = { attemptedEventCount: 0, writeFailedCount: 0, rejectedFieldCount: 0, droppedEventCount: 0, truncated: false };
  tripRefs.clear(); cardRefs.clear(); placeRefs.clear(); estimateRefs.clear(); lastDedupedEvents.clear(); eventSequence = 0;
  const session = createSessionRecord();
  currentBootRef = session.currentBootRef ?? null;
  await putSession(session);
  // 先在 Session 尚未啟用時寫入啟動事件，成功後才發布 active marker。
  const eventId = createId();
  const now = Date.now();
  const startedEvent: RouteDiagnosticEvent = {
    id: `${session.sessionId}:${eventId}`, sessionId: session.sessionId, eventId,
    timestamp: new Date(now).toISOString(), epochMs: now, event: "diagnostic_session_started",
    schemaVersion: 2, domain: "diagnostics", bootRef: session.bootRef!, sequence: 1,
    data: { source: "version-info", eventLimitReached: false },
  };
  try {
    await addEvent(startedEvent);
    const persistedCount = await countSessionEvents(session.sessionId);
    if (persistedCount !== 1) throw new Error("診斷啟動事件未完成 IndexedDB 讀回驗證。");
    eventSequence = 1;
    sessionCounters = { ...sessionCounters, attemptedEventCount: 1, persistedEventCount: 1 };
    const activeSession = { ...session, eventCount: 1, ...sessionCounters, sequence: 1 };
    await putSession(activeSession);
    storage.setItem(LAST_SESSION_KEY, session.sessionId);
    writeActiveSession(activeSession);
    sessionRuntimeReady = true;
    return getRouteDiagnosticsStatus();
  } catch (error) {
    currentBootRef = null;
    sessionRuntimeReady = false;
    stoppingSession = true;
    storage.removeItem(ACTIVE_SESSION_KEY);
    storage.removeItem(LAST_SESSION_KEY);
    const failed = { ...session, status: "stopped" as const, stoppedAt: new Date().toISOString(), eventCount: await countSessionEvents(session.sessionId).catch(() => 0), ...sessionCounters };
    await putSession(failed).catch(() => undefined);
    throw new Error(error instanceof Error ? `診斷 Session 啟動失敗：${error.message}` : "診斷 Session 啟動失敗；已保持關閉狀態。", { cause: error });
  }
};

export const resumeDiagnosticSession = async (): Promise<RouteDiagnosticsStatus> => {
  if (resumeSessionPromise) return resumeSessionPromise;
  resumeSessionPromise = (async () => {
    sessionRuntimeReady = false;
    try {
      const existing = readActiveSession();
      if (!existing) {
        sessionRuntimeReady = true;
        return getRouteDiagnosticsStatus();
      }
      await openDatabase();
      lastWriteError = null; writeQueue = Promise.resolve(); queuePendingCount = 0; stoppingSession = false;
      const resumed = initializeBoot(existing);
      await putSession(resumed);
      writeActiveSession(resumed);
      sessionRuntimeReady = true;
      recordDiagnosticEvent({ domain: "diagnostics", event: "diagnostic_session_resumed", data: { source: "version-info", eventLimitReached: false } });
      await writeQueue;
      return getRouteDiagnosticsStatus();
    } catch {
      sessionRuntimeReady = false;
      activeSessionCache = null;
      return { available: false, active: false, sessionId: null, startedAt: null, eventCount: 0, truncated: false, integrityStatus: "storage_unavailable" };
    } finally {
      resumeSessionPromise = null;
    }
  })();
  return resumeSessionPromise;
};

if (typeof window !== "undefined" && !import.meta.env.SSR) {
  resumeSessionOnBootPromise = resumeDiagnosticSession();
}

export const startRouteDiagnosticsSession = startDiagnosticSession;

const getIntegrityStatus = (session: RouteDiagnosticSession, counters: DiagnosticCounters, queueDrained: boolean): DiagnosticIntegrityStatus => {
  if (!queueDrained) return "queue_not_drained";
  if (counters.writeFailedCount > 0 || lastWriteError) return "write_failed";
  if (counters.truncated || counters.droppedEventCount > 0) return "truncated";
  if (counters.rejectedFieldCount > 0) return "incomplete";
  return session.schemaVersion === 2 ? "complete" : "incomplete";
};

const triggerDownload = async (sessionId: string): Promise<{ fileName: string; eventCount: number }> => {
  const session = await getSession(sessionId);
  if (!session) throw new Error("找不到診斷 Session。");
  const events = await getSessionEvents(sessionId);
  const v2 = session.schemaVersion === 2 || events.some((event) => event.schemaVersion === 2);
  const queueDrained = queuePendingCount === 0;
  const counters: DiagnosticCounters = {
    attemptedEventCount: session.attemptedEventCount ?? events.length,
    writeFailedCount: session.writeFailedCount ?? 0, rejectedFieldCount: session.rejectedFieldCount ?? 0,
    droppedEventCount: session.droppedEventCount ?? 0, truncated: Boolean(session.truncated),
    ...(session.lastWriteErrorCode ? { lastWriteErrorCode: session.lastWriteErrorCode } : {}),
  };
  const integrity = {
    attemptedEventCount: counters.attemptedEventCount, persistedEventCount: events.length,
    writeFailedCount: counters.writeFailedCount, rejectedFieldCount: counters.rejectedFieldCount,
    droppedEventCount: counters.droppedEventCount, queuePendingCount, queueDrained,
    truncated: counters.truncated, ...(counters.lastWriteErrorCode ? { lastWriteErrorCode: counters.lastWriteErrorCode } : {}),
    integrityStatus: getIntegrityStatus(session, counters, queueDrained),
  };
  const payload = v2
    ? { schemaVersion: 2, exportedAt: new Date().toISOString(), session, eventCount: events.length, truncated: session.truncated, integrity, events }
    : { schemaVersion: 1, exportedAt: new Date().toISOString(), session, eventCount: events.length, truncated: session.truncated, events };
  const fileName = `travel-companion-route-debug-${session.startedAt.replace(/[:.]/g, "-")}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = fileName; anchor.style.display = "none";
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { fileName, eventCount: events.length };
};

export const stopDiagnosticSession = async (): Promise<RouteDiagnosticsStatus> => {
  const active = readActiveSession();
  if (!active) return getRouteDiagnosticsStatus();
  stoppingSession = true;
  if (sessionCounters.attemptedEventCount < MAX_EVENTS_PER_SESSION) {
    const eventId = createId();
    eventSequence += 1;
    const epochMs = Date.now();
    const stopEvent: RouteDiagnosticEvent = {
      id: `${active.sessionId}:${eventId}`,
      sessionId: active.sessionId,
      eventId,
      timestamp: new Date(epochMs).toISOString(),
      epochMs,
      event: "diagnostic_session_stopped",
      schemaVersion: 2,
      domain: "diagnostics",
      bootRef: currentBootRef ?? active.currentBootRef ?? active.bootRef,
      sequence: eventSequence,
      data: { source: "version-info", eventLimitReached: sessionCounters.truncated },
    };
    await persistEvent(stopEvent);
  } else {
    sessionCounters.droppedEventCount += 1;
    sessionCounters.truncated = true;
  }
  await writeQueue;
  const events = await getSessionEvents(active.sessionId);
  const stoppedSession: RouteDiagnosticSession = {
    ...active,
    status: "stopped",
    stoppedAt: new Date().toISOString(),
    eventCount: events.length,
    ...sessionCounters,
    sequence: eventSequence,
  };
  await putSession(stoppedSession);
  const storage = getLocalStorage();
  storage?.removeItem(ACTIVE_SESSION_KEY);
  storage?.setItem(LAST_SESSION_KEY, active.sessionId);
  activeSessionCache = null;
  currentBootRef = null;
  sessionRuntimeReady = false;
  for (const listener of [...diagnosticSessionStopListeners]) {
    try { listener(); } catch { /* Session stop must not fail because an in-memory observer cleanup failed. */ }
  }
  return getRouteDiagnosticsStatus();
};

export const exportRouteDiagnosticsSession = async (): Promise<{ fileName: string; eventCount: number }> => {
  const storage = getLocalStorage();
  const sessionId = storage?.getItem(LAST_SESSION_KEY);
  if (!sessionId) throw new Error("目前沒有可匯出的診斷紀錄。");
  return triggerDownload(sessionId);
};

export const stopAndExportRouteDiagnostics = async (): Promise<{ fileName: string; eventCount: number }> => {
  if (readActiveSession()) await stopDiagnosticSession();
  return exportRouteDiagnosticsSession();
};

export const getRouteDiagnosticsStatus = async (): Promise<RouteDiagnosticsStatus> => {
  try {
    const active = readActiveSession();
    const storage = getLocalStorage();
    if (!storage) throw new Error("此瀏覽器無法使用本機診斷儲存。");
    const sessionId = active?.sessionId ?? storage.getItem(LAST_SESSION_KEY) ?? null;
    if (!sessionId) {
      await openDatabase();
      return { available: true, active: false, sessionId: null, startedAt: null, eventCount: 0, truncated: false, attemptedEventCount: 0, persistedEventCount: 0, writeFailedCount: 0, rejectedFieldCount: 0, droppedEventCount: 0, queuePendingCount: 0, queueDrained: true, integrityStatus: "complete" };
    }
    if (active) await writeQueue;
    const session = await getSession(sessionId);
    if (!session) throw new Error("找不到診斷 Session。");
    const persistedEventCount = await countSessionEvents(sessionId);
    const counters: DiagnosticCounters = {
      attemptedEventCount: session.attemptedEventCount ?? session.eventCount ?? persistedEventCount,
      writeFailedCount: session.writeFailedCount ?? 0,
      rejectedFieldCount: session.rejectedFieldCount ?? 0,
      droppedEventCount: session.droppedEventCount ?? 0,
      truncated: Boolean(session.truncated),
      ...(session.lastWriteErrorCode ? { lastWriteErrorCode: session.lastWriteErrorCode } : {}),
    };
    const queueDrained = !active || queuePendingCount === 0;
    const currentIntegrity = session.schemaVersion === 2 ? getIntegrityStatus(session, counters, queueDrained) : (session.truncated ? "truncated" : "complete");
    return {
      available: true, active: Boolean(active), sessionId, startedAt: session.startedAt, eventCount: persistedEventCount, truncated: Boolean(session.truncated),
      attemptedEventCount: counters.attemptedEventCount, persistedEventCount, writeFailedCount: counters.writeFailedCount,
      rejectedFieldCount: counters.rejectedFieldCount, droppedEventCount: counters.droppedEventCount,
      queuePendingCount: active ? queuePendingCount : 0, queueDrained, integrityStatus: currentIntegrity,
    };
  } catch {
    return { available: false, active: false, sessionId: null, startedAt: null, eventCount: 0, truncated: false, integrityStatus: "storage_unavailable" };
  }
};

export const clearRouteDiagnosticsData = async (): Promise<void> => {
  if (readActiveSession()) {
    throw new Error("請先停止追蹤並匯出，再清除診斷資料。");
  }

  const storage = getLocalStorage();
  const sessionId = storage?.getItem(LAST_SESSION_KEY);
  if (!sessionId) return;

  const database = await openDatabase();
  const transaction = database.transaction([EVENT_STORE, SESSION_STORE], "readwrite");
  const eventStore = transaction.objectStore(EVENT_STORE);
  const cursorRequest = eventStore.index("sessionId").openCursor(IDBKeyRange.only(sessionId));
  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result;
    if (!cursor) return;
    cursor.delete();
    cursor.continue();
  };
  transaction.objectStore(SESSION_STORE).delete(sessionId);
  await transactionDone(transaction);
  storage?.removeItem(LAST_SESSION_KEY);
  tripRefs.clear();
  cardRefs.clear();
  placeRefs.clear();
  estimateRefs.clear();
  targetRefs.clear();
  lastDedupedEvents.clear();
  sessionCounters = { attemptedEventCount: 0, writeFailedCount: 0, rejectedFieldCount: 0, droppedEventCount: 0, truncated: false };
  eventSequence = 0;
  queuePendingCount = 0;
  lastWriteError = null;
  stoppingSession = false;
  sessionRuntimeReady = false;
  resumeSessionPromise = null;
  resumeSessionOnBootPromise = null;
};
