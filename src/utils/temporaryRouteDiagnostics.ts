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

type RouteDiagnosticSession = {
  sessionId: string;
  appVersion: string;
  gitCommit: string;
  startedAt: string;
  stoppedAt?: string;
  status: "active" | "stopped";
  eventCount: number;
  truncated: boolean;
  device: {
    userAgent: string;
    platform: string;
    language: string;
    timezone: string;
    standalone: boolean;
  };
};

type RouteDiagnosticEvent = {
  id: string;
  sessionId: string;
  eventId: string;
  timestamp: string;
  epochMs: number;
  event: string;
  traceId: string | null;
  data: DiagnosticData;
};

type RouteDiagnosticsStatus = {
  available: boolean;
  active: boolean;
  sessionId: string | null;
  startedAt: string | null;
  eventCount: number;
  truncated: boolean;
};

const SAFE_DIAGNOSTIC_KEYS = new Set([
  "source",
  "reason",
  "mode",
  "cardRef",
  "originCardRef",
  "destinationCardRef",
  "originPlaceRef",
  "destinationPlaceRef",
  "estimateOriginPlaceRef",
  "estimateDestinationPlaceRef",
  "previousDestinationRef",
  "nextDestinationRef",
  "hasEstimate",
  "hasTravelEstimate",
  "originPlaceConfirmed",
  "destinationPlaceConfirmed",
  "flightConnection",
  "expiryValid",
  "expired",
  "expiresInMs",
  "departureTimeBasisMatches",
  "originKeyMatches",
  "destinationKeyMatches",
  "preferredModeChanged",
  "dependencyFieldsChanged",
  "isRouteLoading",
  "previewEstimatePresent",
  "previewMode",
  "routeErrorPresent",
  "activeSegmentPresent",
  "generation",
  "requestStatus",
  "httpStatus",
  "cached",
  "durationMs",
  "transitDaytimeFallback",
  "errorCode",
  "resultPresent",
  "eventLimitReached",
  "cacheDecision",
  "cacheReason",
  "triggerReason",
  "batchIndex",
  "batchCount",
  "retryAttempt",
  "requestCount",
  "resultCount",
  "forecastType",
  "cacheHit",
  "cacheMiss",
  "refreshRequired",
  "refreshSuppressed",
  "leaseAcquired",
  "providerDispatched",
  "responseOk",
  "correlationMatched",
]);

const cardRefs = new Map<string, string>();
const placeRefs = new Map<string, string>();
const lastDedupedEvents = new Map<string, string>();
let writeQueue: Promise<void> = Promise.resolve();
let lastWriteError: Error | null = null;
let databasePromise: Promise<IDBDatabase> | null = null;
let activeSessionCache: RouteDiagnosticSession | null | undefined;

const createId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `debug-${Date.now()}-${Math.random().toString(36).slice(2)}`;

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

const sanitizeData = (input: Record<string, unknown> | undefined): DiagnosticData => {
  const safe: DiagnosticData = {};
  if (!input) return safe;

  for (const [key, value] of Object.entries(input)) {
    if (!SAFE_DIAGNOSTIC_KEYS.has(key)) continue;
    if (typeof value === "boolean" || value === null) {
      safe[key] = value;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      safe[key] = value;
    } else if (typeof value === "string") {
      if (
        value.length <= 80 &&
        !/@/.test(value) &&
        !/https?:\/\//i.test(value) &&
        !/[0-9a-f]{8}-[0-9a-f-]{27,}/i.test(value)
      ) {
        safe[key] = value;
      }
    } else if (Array.isArray(value)) {
      const safeItems = value.filter(
        (item): item is string =>
          typeof item === "string" &&
          item.length <= 32 &&
          !/@/.test(item) &&
          !/[0-9a-f]{8}-[0-9a-f-]{27,}/i.test(item),
      );
      if (safeItems.length) safe[key] = safeItems;
    }
  }

  return safe;
};

const getDeviceMetadata = () => ({
  userAgent: typeof navigator === "undefined" ? "unknown" : navigator.userAgent.slice(0, 160),
  platform: typeof navigator === "undefined" ? "unknown" : navigator.platform.slice(0, 60),
  language: typeof navigator === "undefined" ? "unknown" : navigator.language.slice(0, 20),
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? "unknown",
  standalone:
    typeof matchMedia !== "undefined" &&
    matchMedia("(display-mode: standalone)").matches,
});

export const isRouteDiagnosticsActive = (): boolean =>
  Boolean(readActiveSession());

export const createRouteDiagnosticTraceId = (): string | null =>
  isRouteDiagnosticsActive() ? createId() : null;

const getEntityRef = (
  rawId: string | null | undefined,
  refs: Map<string, string>,
  prefix: "card" | "place",
): string | null => {
  if (!rawId || !isRouteDiagnosticsActive()) return null;
  const existing = refs.get(rawId);
  if (existing) return existing;
  const reference = `${prefix}-${refs.size + 1}`;
  refs.set(rawId, reference);
  return reference;
};

export const getRouteDiagnosticCardRef = (cardId: string | null | undefined): string | null =>
  getEntityRef(cardId, cardRefs, "card");

export const getRouteDiagnosticPlaceRef = (placeId: string | null | undefined): string | null =>
  getEntityRef(placeId, placeRefs, "place");

export const recordRouteDiagnosticEvent = (
  event: string,
  data?: Record<string, unknown>,
  options?: { traceId?: string | null; dedupeKey?: string },
): void => {
  const session = readActiveSession();
  if (!session || session.eventCount >= MAX_EVENTS_PER_SESSION) {
    if (session && session.eventCount >= MAX_EVENTS_PER_SESSION && !session.truncated) {
      const limitedSession = { ...session, truncated: true };
      activeSessionCache = limitedSession;
      try {
        writeActiveSession(limitedSession);
      } catch {
        // Keep the active session in memory; export reads the authoritative event count from IndexedDB.
      }
      void putSession(limitedSession).catch(() => undefined);
    }
    return;
  }

  const safeData = sanitizeData(data);
  if (options?.dedupeKey) {
    const signature = JSON.stringify({ event, safeData });
    if (lastDedupedEvents.get(options.dedupeKey) === signature) return;
    lastDedupedEvents.set(options.dedupeKey, signature);
  }

  const eventId = createId();
  const diagnosticEvent: RouteDiagnosticEvent = {
    id: `${session.sessionId}:${eventId}`,
    sessionId: session.sessionId,
    eventId,
    timestamp: new Date().toISOString(),
    epochMs: Date.now(),
    event,
    traceId: options?.traceId ?? null,
    data: safeData,
  };

  const updatedSession = { ...session, eventCount: session.eventCount + 1 };
  activeSessionCache = updatedSession;
  if (updatedSession.eventCount % 25 === 0 || updatedSession.eventCount >= MAX_EVENTS_PER_SESSION) {
    try {
      writeActiveSession(updatedSession);
    } catch {
      // IndexedDB remains the event source of truth; the session counter is only a checkpoint.
    }
  }
  writeQueue = writeQueue
    .then(() => addEvent(diagnosticEvent))
    .catch((error: unknown) => {
      lastWriteError = error instanceof Error ? error : new Error("診斷事件寫入失敗。");
    });
};

export const startRouteDiagnosticsSession = async (): Promise<RouteDiagnosticsStatus> => {
  const existing = readActiveSession();
  if (existing) return getRouteDiagnosticsStatus();
  const storage = getLocalStorage();
  if (!storage) throw new Error("此瀏覽器無法使用本機診斷儲存。");
  if (storage.getItem(LAST_SESSION_KEY)) {
    throw new Error("請先重新匯出或清除上次診斷紀錄，再開始新的追蹤。");
  }

  await openDatabase();
  lastWriteError = null;
  writeQueue = Promise.resolve();
  cardRefs.clear();
  placeRefs.clear();
  lastDedupedEvents.clear();

  const session: RouteDiagnosticSession = {
    sessionId: createId(),
    appVersion: APP_VERSION,
    gitCommit: import.meta.env.VITE_GIT_COMMIT ?? "unknown",
    startedAt: new Date().toISOString(),
    status: "active",
    eventCount: 0,
    truncated: false,
    device: getDeviceMetadata(),
  };

  await putSession(session);
  writeActiveSession(session);
  getLocalStorage()?.setItem(LAST_SESSION_KEY, session.sessionId);
  recordRouteDiagnosticEvent("diagnostic_session_started", {
    source: "version-info",
    eventLimitReached: false,
  });
  return getRouteDiagnosticsStatus();
};

const downloadSession = async (sessionId: string): Promise<{ fileName: string; eventCount: number }> => {
  const session = await getSession(sessionId);
  if (!session) throw new Error("找不到診斷 Session。");
  const events = await getSessionEvents(sessionId);
  const payload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    session,
    eventCount: events.length,
    truncated: session.truncated,
    events,
  };
  const fileName = `travel-companion-route-debug-${session.startedAt.replace(/[:.]/g, "-")}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { fileName, eventCount: events.length };
};

export const stopAndExportRouteDiagnostics = async (): Promise<{
  fileName: string;
  eventCount: number;
}> => {
  const active = readActiveSession();
  const storage = getLocalStorage();
  const sessionId = active?.sessionId ?? storage?.getItem(LAST_SESSION_KEY) ?? null;
  if (!sessionId) throw new Error("目前沒有可匯出的診斷紀錄。");

  if (active) {
    recordRouteDiagnosticEvent("diagnostic_session_stopped", {
      source: "version-info",
      eventLimitReached: active.eventCount >= MAX_EVENTS_PER_SESSION,
    });
    await writeQueue;
    if (lastWriteError) throw lastWriteError;

    const stoppedSession: RouteDiagnosticSession = {
      ...readActiveSession()!,
      status: "stopped",
      stoppedAt: new Date().toISOString(),
      eventCount: await countSessionEvents(sessionId),
    };
    await putSession(stoppedSession);
    storage?.removeItem(ACTIVE_SESSION_KEY);
    storage?.setItem(LAST_SESSION_KEY, sessionId);
    activeSessionCache = null;
  }

  return downloadSession(sessionId);
};

export const getRouteDiagnosticsStatus = async (): Promise<RouteDiagnosticsStatus> => {
  try {
    const active = readActiveSession();
    const storage = getLocalStorage();
    if (!storage) throw new Error("此瀏覽器無法使用本機診斷儲存。");
    const sessionId = active?.sessionId ?? storage.getItem(LAST_SESSION_KEY) ?? null;
    if (!sessionId) {
      await openDatabase();
      return {
        available: true,
        active: false,
        sessionId: null,
        startedAt: null,
        eventCount: 0,
        truncated: false,
      };
    }

    const session = active ?? await getSession(sessionId);
    if (active) await writeQueue;
    const eventCount = await countSessionEvents(sessionId);
    return {
      available: true,
      active: Boolean(active),
      sessionId,
      startedAt: session?.startedAt ?? null,
      eventCount,
      truncated: Boolean(session?.truncated),
    };
  } catch {
    return {
      available: false,
      active: false,
      sessionId: null,
      startedAt: null,
      eventCount: 0,
      truncated: false,
    };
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
  cardRefs.clear();
  placeRefs.clear();
  lastDedupedEvents.clear();
};
