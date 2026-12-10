/** PWA 更新偵測、最低支援版本政策與 Service Worker 接管流程。 */
import { useCallback, useEffect, useRef, useState } from "react";
import { registerSW } from "virtual:pwa-register";

import {
  APP_VERSION,
  FORCE_UPDATE,
  MINIMUM_SUPPORTED_VERSION,
  RELEASE_DATE,
  RELEASE_NOTES,
} from "../config/appVersion";
import {
  compareSemanticVersions,
  evaluateAppUpdatePolicy,
  parseAppVersionMetadata,
  type AppUpdatePolicy,
  type AppVersionMetadata,
} from "../utils/appVersionPolicy";
import { hasStableActivatedReplacement } from "../utils/serviceWorkerUpdatePolicy";
import { sendSkipWaitingWithAck } from "../utils/serviceWorkerHandoff";
export type AppUpdatePromptMode = "update" | "releaseNotice";
export type AppUpdatePhase =
  | "idle"
  | "syncing-data"
  | "checking-metadata"
  | "downloading"
  | "waiting-control";
const RELEASE_NOTICE_STORAGE_KEY = "travel_companion_seen_app_version";
const VERSION_POLICY_STORAGE_KEY = "travel_companion_app_version_policy";
const PENDING_UPDATE_VERSION_KEY = "travel_companion_pending_update_version";
const UPDATE_RELOAD_ATTEMPT_KEY = "travel_companion_update_reload_attempt";
const HANDOFF_TIMEOUT_MS = 15000;
const UPDATE_DIAGNOSTICS_KEY = "travel_companion_update_diagnostics";
const MANUAL_RECOVERY_ATTEMPT_KEY = "travel_companion_manual_recovery_attempt";
const MANUAL_HANDOFF_RETRY_VERSION_KEY = "travel_companion_manual_handoff_retry_version";
const MAX_UPDATE_DIAGNOSTICS = 20;

type UpdateDiagnosticEvent = { at: string; event: string; details?: Record<string, unknown> };

type WorkerPreparationTiming = {
  startedAt: number;
  updateCheckCompletedAt: number | null;
  installStartedAt: number | null;
};

const getElapsedMs = (startedAt: number | null, endedAt: number): number | null =>
  startedAt === null ? null : Math.max(0, Math.round(endedAt - startedAt));

const readUpdateDiagnostics = (): UpdateDiagnosticEvent[] => {
  try {
    const value = JSON.parse(localStorage.getItem(UPDATE_DIAGNOSTICS_KEY) ?? "[]");
    return Array.isArray(value) ? value.slice(-MAX_UPDATE_DIAGNOSTICS) : [];
  } catch {
    return [];
  }
};

const readLocalStorageDiagnosticValue = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const readSessionRecoveryCount = (): number | null => {
  try {
    const value = sessionStorage.getItem(MANUAL_RECOVERY_ATTEMPT_KEY);
    if (value === null) return 0;
    const count = Number(value);
    return Number.isFinite(count) ? count : null;
  } catch {
    return null;
  }
};

const recordUpdateDiagnostic = (event: string, details?: Record<string, unknown>) => {
  try {
    const entries = readUpdateDiagnostics();
    entries.push({ at: new Date().toISOString(), event, details });
    localStorage.setItem(UPDATE_DIAGNOSTICS_KEY, JSON.stringify(entries.slice(-MAX_UPDATE_DIAGNOSTICS)));
  } catch (error) {
    console.warn("Unable to persist PWA update diagnostics.", error);
  }
};

const getWorkerSnapshot = (worker: ServiceWorker | null) => worker
  ? { state: worker.state, scriptURL: worker.scriptURL }
  : null;

const recordWorkerSnapshot = (
  stage: string,
  targetVersion: string,
  registration: ServiceWorkerRegistration | null,
  expectedWorker: ServiceWorker | null = null,
) => {
  const controller = navigator.serviceWorker?.controller ?? null;
  recordUpdateDiagnostic(stage, {
    currentVersion: APP_VERSION,
    targetVersion,
    online: navigator.onLine,
    phase: stage,
    installing: getWorkerSnapshot(registration?.installing ?? null),
    waiting: getWorkerSnapshot(registration?.waiting ?? null),
    active: getWorkerSnapshot(registration?.active ?? null),
    controller: getWorkerSnapshot(controller),
    expectedWorker: getWorkerSnapshot(expectedWorker),
    controllerIsExpected: Boolean(controller && expectedWorker && controller === expectedWorker),
    activeIsExpected: Boolean(registration?.active && expectedWorker && registration.active === expectedWorker),
  });
};

const getRuntimeDisplayMode = () => {
  const standaloneNavigator = navigator as Navigator & { standalone?: boolean };
  const isInstalledApp =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    standaloneNavigator.standalone === true ||
    document.referrer.startsWith("android-app://");
  const isIosDevice =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return {
    canShowGeneralPrompt: true,
    isInstalledApp,
    isIosDevice,
  };
};

const getStoredAppVersion = () => localStorage.getItem(RELEASE_NOTICE_STORAGE_KEY);
const setStoredAppVersion = (version: string) => {
  localStorage.setItem(RELEASE_NOTICE_STORAGE_KEY, version);
};
const setPendingUpdateVersion = (version: string) => {
  localStorage.setItem(PENDING_UPDATE_VERSION_KEY, version);
};
const getPendingUpdateVersion = () => localStorage.getItem(PENDING_UPDATE_VERSION_KEY);
const clearPendingUpdateVersion = () => {
  localStorage.removeItem(PENDING_UPDATE_VERSION_KEY);
};
const getReloadAttemptVersion = () => localStorage.getItem(UPDATE_RELOAD_ATTEMPT_KEY);
const setReloadAttemptVersion = (version: string) => {
  localStorage.setItem(UPDATE_RELOAD_ATTEMPT_KEY, version);
};
const clearReloadAttemptVersion = () => {
  localStorage.removeItem(UPDATE_RELOAD_ATTEMPT_KEY);
};
const getManualHandoffRetryVersion = () =>
  readLocalStorageDiagnosticValue(MANUAL_HANDOFF_RETRY_VERSION_KEY);
const markManualHandoffRetryVersion = (version: string) => {
  try {
    localStorage.setItem(MANUAL_HANDOFF_RETRY_VERSION_KEY, version);
    return true;
  } catch {
    return false;
  }
};

const confirmPendingUpdateForCurrentBundle = () => {
  const pendingVersion = getPendingUpdateVersion();
  if (!pendingVersion) return false;
  if (pendingVersion !== APP_VERSION) {
    recordUpdateDiagnostic("reload-bundle-mismatch", {
      currentVersion: APP_VERSION,
      pendingTargetVersion: pendingVersion,
      reloadAttemptVersion: readLocalStorageDiagnosticValue(UPDATE_RELOAD_ATTEMPT_KEY),
    });
    console.warn(
      `PWA update reload did not reach the target bundle. Expected ${pendingVersion}, received ${APP_VERSION}.`,
    );
    return false;
  }

  recordUpdateDiagnostic("reload-bundle-confirmed", {
    currentVersion: APP_VERSION,
    pendingTargetVersion: pendingVersion,
    reloadAttemptVersion: readLocalStorageDiagnosticValue(UPDATE_RELOAD_ATTEMPT_KEY),
  });
  setStoredAppVersion(APP_VERSION);
  clearPendingUpdateVersion();
  clearReloadAttemptVersion();
  localStorage.removeItem(MANUAL_HANDOFF_RETRY_VERSION_KEY);
  sessionStorage.removeItem(MANUAL_RECOVERY_ATTEMPT_KEY);
  return true;
};
const getStoredVersionPolicy = (): AppVersionMetadata | null => {
  try {
    const storedValue = localStorage.getItem(VERSION_POLICY_STORAGE_KEY);
    return storedValue ? parseAppVersionMetadata(JSON.parse(storedValue)) : null;
  } catch (error) {
    console.warn("已儲存的版本政策無法解析。", error);
    return null;
  }
};
const setStoredVersionPolicy = (metadata: AppVersionMetadata) => {
  localStorage.setItem(VERSION_POLICY_STORAGE_KEY, JSON.stringify(metadata));
};
const getBasePath = () =>
  window.location.pathname.includes("/Travel-Companion") ? "/Travel-Companion/" : "/";

const fetchLatestVersionMetadata = async (): Promise<AppVersionMetadata | null> => {
  try {
    const response = await fetch(`${getBasePath()}app-version.json?ts=${Date.now()}`, {
      cache: "no-store",
    });
    if (!response.ok) {
      console.warn(`版本政策讀取失敗：HTTP ${response.status}。`);
      return null;
    }
    const metadata = parseAppVersionMetadata(await response.json());
    if (!metadata) console.warn("版本政策格式錯誤，保留目前的更新狀態。");
    return metadata;
  } catch (error) {
    console.warn("版本政策讀取失敗，保留目前的更新狀態。", error);
    return null;
  }
};

type ServiceWorkerHandoffState = "controlled" | "timeout";

const waitForServiceWorkerHandoff = (
  registration: ServiceWorkerRegistration,
  expectedWorker: ServiceWorker,
  timeoutMs = HANDOFF_TIMEOUT_MS,
): Promise<ServiceWorkerHandoffState> => {
  if (!("serviceWorker" in navigator)) return Promise.resolve("timeout");

  return new Promise<ServiceWorkerHandoffState>((resolve) => {
    let settled = false;
    let timeoutId: number | null = null;
    let readinessCheckId: number | null = null;

    const getState = (): ServiceWorkerHandoffState | null => {
      const controller = navigator.serviceWorker.controller;
      const activeWorker = registration.active;
      const expectedWorkerControlsPage =
        expectedWorker !== null &&
        controller === expectedWorker &&
        controller.state === "activated" &&
        activeWorker === expectedWorker;

      if (expectedWorkerControlsPage) return "controlled";

      return null;
    };

    const finish = (state: ServiceWorkerHandoffState) => {
      if (settled) return;
      settled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (readinessCheckId !== null) window.clearInterval(readinessCheckId);
      navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
      expectedWorker?.removeEventListener("statechange", handleWorkerStateChange);
      resolve(state);
    };

    const checkForHandoff = () => {
      const state = getState();
      if (state) finish(state);
    };
    const handleControllerChange = () => {
      const controller = navigator.serviceWorker.controller;
      recordUpdateDiagnostic("controllerchange", { controllerState: controller?.state ?? null, controllerScriptURL: controller?.scriptURL ?? null, isExpected: controller === expectedWorker });
      checkForHandoff();
    };
    const handleWorkerStateChange = () => {
      recordUpdateDiagnostic("expected-worker-statechange", { state: expectedWorker.state, scriptURL: expectedWorker.scriptURL });
      checkForHandoff();
    };

    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);
    expectedWorker?.addEventListener("statechange", handleWorkerStateChange);
    readinessCheckId = window.setInterval(checkForHandoff, 100);
    checkForHandoff();

    timeoutId = window.setTimeout(() => {
      finish(getState() ?? "timeout");
    }, timeoutMs);
  });
};

const waitForUpdateWorkerReady = (
  registration: ServiceWorkerRegistration,
  previousController: ServiceWorker | null,
  isWorkerReady: () => boolean,
  timing: WorkerPreparationTiming,
  timeoutMs = 30000,
) => {
  const hasActivatedReplacement = () =>
    hasStableActivatedReplacement(registration, previousController);

  return new Promise<boolean>((resolve) => {
    let settled = false;
    let timeoutId: number | null = null;
    let readinessCheckId: number | null = null;
    let installingWorker: ServiceWorker | null = null;

    const finish = (ready: boolean, result: "ready" | "redundant" | "timeout") => {
      if (settled) return;
      settled = true;
      const completedAt = performance.now();
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (readinessCheckId !== null) window.clearInterval(readinessCheckId);
      registration.removeEventListener("updatefound", handleUpdateFound);
      installingWorker?.removeEventListener("statechange", handleStateChange);
      const summary = {
        result,
        ready,
        updateCheckElapsedMs: getElapsedMs(timing.startedAt, timing.updateCheckCompletedAt ?? completedAt),
        workerInstallElapsedMs: getElapsedMs(timing.installStartedAt, completedAt),
        updatePreparationElapsedMs: getElapsedMs(timing.startedAt, completedAt),
        workerState: installingWorker?.state ?? null,
      };
      recordUpdateDiagnostic("worker-preparation-result", summary);
      resolve(ready);
    };
    const checkReady = () => {
      if (isWorkerReady() || registration.waiting || hasActivatedReplacement()) {
        finish(true, "ready");
      }
    };
    const handleStateChange = () => {
      const state = installingWorker?.state ?? null;
      const now = performance.now();
      if (state === "installed") {
        recordUpdateDiagnostic("worker-installed", {
          workerInstallElapsedMs: getElapsedMs(timing.installStartedAt, now),
        });
      }
      recordUpdateDiagnostic("installing-worker-statechange", { state, scriptURL: installingWorker?.scriptURL ?? null });
      checkReady();
      if (state === "redundant") finish(false, "redundant");
    };
    const watchInstallingWorker = () => {
      const nextWorker = registration.installing;
      if (!nextWorker || nextWorker === installingWorker) return;
      installingWorker?.removeEventListener("statechange", handleStateChange);
      installingWorker = nextWorker;
      if (timing.installStartedAt === null) {
        timing.installStartedAt = performance.now();
        recordUpdateDiagnostic("worker-install-start", {
          updateCheckElapsedMs: getElapsedMs(timing.startedAt, timing.updateCheckCompletedAt ?? timing.installStartedAt),
        });
      }
      installingWorker.addEventListener("statechange", handleStateChange);
      handleStateChange();
    };
    const handleUpdateFound = () => {
      recordUpdateDiagnostic("updatefound", { installingState: registration.installing?.state ?? null });
      watchInstallingWorker();
    };

    registration.addEventListener("updatefound", handleUpdateFound);
    watchInstallingWorker();
    checkReady();
    if (settled) return;
    readinessCheckId = window.setInterval(checkReady, 100);
    timeoutId = window.setTimeout(() => {
      checkReady();
      if (!settled) finish(false, "timeout");
    }, timeoutMs);
  });
};

const INITIAL_METADATA: AppVersionMetadata = {
  version: APP_VERSION,
  releaseDate: RELEASE_DATE,
  releaseNotes: RELEASE_NOTES,
  forceUpdate: FORCE_UPDATE,
  minimumSupportedVersion: MINIMUM_SUPPORTED_VERSION,
};
const NO_UPDATE_POLICY: AppUpdatePolicy = {
  hasUpdate: false,
  isMandatoryForCurrentClient: false,
};

const getInitialUpdateState = () => {
  const storedMetadata = getStoredVersionPolicy();
  const storedPolicy = storedMetadata
    ? evaluateAppUpdatePolicy(APP_VERSION, storedMetadata)
    : null;
  const latestComparison = storedMetadata
    ? compareSemanticVersions(APP_VERSION, storedMetadata.version)
    : null;
  if (storedMetadata && storedPolicy && latestComparison !== null && latestComparison <= 0) {
    return { metadata: storedMetadata, policy: storedPolicy };
  }
  return { metadata: INITIAL_METADATA, policy: NO_UPDATE_POLICY };
};

export const useAppUpdate = () => {
  const [{ canShowGeneralPrompt }] = useState(getRuntimeDisplayMode);
  const [initialUpdateState] = useState(getInitialUpdateState);
  const [latestMetadata, setLatestMetadata] = useState(initialUpdateState.metadata);
  const [policy, setPolicy] = useState(initialUpdateState.policy);
  const [isGeneralDismissed, setIsGeneralDismissed] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(() =>
    initialUpdateState.policy.isMandatoryForCurrentClient && !navigator.onLine
      ? "需要網路才能完成更新，請連線後重試。"
      : null,
  );
  const [isChecking, setIsChecking] = useState(false);
  const [updatePhase, setUpdatePhase] = useState<AppUpdatePhase>("idle");
  const [hasPreparedUpdate, setHasPreparedUpdate] = useState(false);
  const [canRetryHandoff, setCanRetryHandoff] = useState(false);
  const [handoffRecoveryRequired, setHandoffRecoveryRequired] = useState(false);
  const [releaseNoticeVisible, setReleaseNoticeVisible] = useState(() => {
    if (!canShowGeneralPrompt) return false;
    const storedVersion = getStoredAppVersion();
    if (!storedVersion) {
      setStoredAppVersion(APP_VERSION);
      return false;
    }
    return storedVersion !== APP_VERSION;
  });
  useEffect(() => {
    confirmPendingUpdateForCurrentBundle();
  }, []);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const failedHandoffRef = useRef<{
    registration: ServiceWorkerRegistration;
    worker: ServiceWorker;
    targetVersion: string;
  } | null>(null);
  const updateInProgressRef = useRef(false);
  const reloadStartedRef = useRef(false);
  const lastWorkerUpdateCheckAtRef = useRef(0);

  const restoreManualHandoffRetryExhausted = useCallback(() => {
    const retryVersion = getManualHandoffRetryVersion();
    const storedTargetVersion = getStoredVersionPolicy()?.version ?? latestMetadata.version;
    if (!retryVersion || retryVersion === APP_VERSION || retryVersion !== storedTargetVersion) return false;

    failedHandoffRef.current = null;
    setCanRetryHandoff(false);
    setHandoffRecoveryRequired(true);
    setUpdateError("此版本已用完一次人工重新接管。請從 Android 最近使用的 App 完整關閉 Travel-Companion，再重新開啟。");
    setUpdatePhase("idle");
    return true;
  }, [latestMetadata.version]);

  const reloadOnce = useCallback((targetVersion: string) => {
    if (reloadStartedRef.current) return;
    const attemptedVersion = getReloadAttemptVersion();
    if (attemptedVersion === targetVersion) {
      setUpdateError(
        `新版 ${targetVersion} 尚未完成載入確認，已停止自動刷新以避免循環。請重新開啟 App 後再確認版本。`,
      );
      setUpdatePhase("idle");
      return;
    }

    reloadStartedRef.current = true;
    setReloadAttemptVersion(targetVersion);
    setPendingUpdateVersion(targetVersion);
    window.location.reload();
  }, []);

  const requestServiceWorkerUpdate = useCallback(
    (registration?: ServiceWorkerRegistration | null, force = false) => {
      const targetRegistration = registration ?? registrationRef.current;
      if (!targetRegistration || !navigator.onLine) return;

      const now = Date.now();
      if (!force && now - lastWorkerUpdateCheckAtRef.current < 30000) return;
      lastWorkerUpdateCheckAtRef.current = now;

      void targetRegistration.update().catch((error) => {
        console.warn("PWA Service Worker update check failed.", error);
      });
    },
    [],
  );

  const checkVersionPolicy = useCallback(async () => {
    const metadata = await fetchLatestVersionMetadata();
    if (!metadata) return null;
    const nextPolicy = evaluateAppUpdatePolicy(APP_VERSION, metadata);
    const latestComparison = compareSemanticVersions(APP_VERSION, metadata.version);
    if (!nextPolicy || latestComparison === null || latestComparison > 0) {
      console.warn("版本政策含有無效或倒退的版本，保留目前的更新狀態。", metadata);
      return null;
    }
    setLatestMetadata(metadata);
    setPolicy(nextPolicy);
    setStoredVersionPolicy(metadata);
    if (nextPolicy.isMandatoryForCurrentClient) {
      setUpdateError(navigator.onLine ? null : "需要網路才能完成更新，請連線後重試。");
    }
    return nextPolicy;
  }, []);

  useEffect(() => {
    const initialCheckId = window.setTimeout(() => void checkVersionPolicy(), 0);
    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      void checkVersionPolicy();
      requestServiceWorkerUpdate();
    };
    const handleOnline = () => {
      setUpdateError(null);
      void checkVersionPolicy();
      requestServiceWorkerUpdate(undefined, true);
    };
    const handleOffline = () => {
      setPolicy((current) => {
        if (current.isMandatoryForCurrentClient) {
          setUpdateError("需要網路才能完成更新，請連線後重試。");
        }
        return current;
      });
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.clearTimeout(initialCheckId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [checkVersionPolicy, requestServiceWorkerUpdate]);

  useEffect(() => {
    registerSW({
      immediate: true,
      onRegisteredSW(_serviceWorkerUrl, registration) {
        registrationRef.current = registration ?? null;
        restoreManualHandoffRetryExhausted();
        requestServiceWorkerUpdate(registration ?? null, true);
      },
      async onNeedRefresh() {
        setHasPreparedUpdate(true);
        await checkVersionPolicy();
        if (!restoreManualHandoffRetryExhausted()) {
          setCanRetryHandoff(false);
          setHandoffRecoveryRequired(false);
          failedHandoffRef.current = null;
          setUpdateError(null);
        }
      },
      onNeedReload: () => {
        // Workbox 的 controlling 事件只代表接管訊號；實際 reload 一律由 update()
        // 在資料 preflight 與 Service Worker handoff 驗證完成後統一執行。
      },
      onRegisterError(error: unknown) {
        console.warn("PWA Service Worker registration failed.", error);
      },
    });
  }, [checkVersionPolicy, requestServiceWorkerUpdate, restoreManualHandoffRetryExhausted]);

  const update = useCallback(async (beforeUpdate?: () => Promise<void>) => {
    if (updateInProgressRef.current) return;

    const currentTargetVersion = getStoredVersionPolicy()?.version ?? latestMetadata.version;
    if (getManualHandoffRetryVersion() === currentTargetVersion) {
      restoreManualHandoffRetryExhausted();
      return;
    }

    setCanRetryHandoff(false);
    setHandoffRecoveryRequired(false);
    failedHandoffRef.current = null;
    clearReloadAttemptVersion();
    if (!policy.hasUpdate) {
      setStoredAppVersion(APP_VERSION);
      setReleaseNoticeVisible(false);
      return;
    }

    updateInProgressRef.current = true;
    setUpdateError(null);
    setIsChecking(true);
    let handoffStarted = false;
    try {
      if (!navigator.onLine) {
        setUpdateError("目前離線，需要網路才能完成更新。");
        setUpdatePhase("idle");
        return;
      }

      if (beforeUpdate) {
        setUpdatePhase("syncing-data");
        try {
          await beforeUpdate();
        } catch (error) {
          console.warn("App update data preflight failed.", error);
          setUpdateError("行程資料同步尚未完成，請稍後重試更新；目前資料不會被覆蓋。");
          setUpdatePhase("idle");
          return;
        }
      }

      setUpdatePhase("checking-metadata");
      const refreshedPolicy = await checkVersionPolicy();
      if (refreshedPolicy && !refreshedPolicy.hasUpdate) {
        setUpdatePhase("idle");
        return;
      }
      const registration =
        registrationRef.current ?? (await navigator.serviceWorker.ready);
      registrationRef.current = registration;
      const previousController = navigator.serviceWorker?.controller ?? null;
      const preparationTiming: WorkerPreparationTiming = {
        startedAt: performance.now(),
        updateCheckCompletedAt: null,
        installStartedAt: null,
      };
      recordWorkerSnapshot("update-start", latestMetadata.version, registration);
      recordUpdateDiagnostic("update-preparation-start", { targetVersion: latestMetadata.version });
      setUpdatePhase("downloading");
      await registration.update();
      preparationTiming.updateCheckCompletedAt = performance.now();
      recordUpdateDiagnostic("worker-update-check-complete", {
        elapsedMs: getElapsedMs(preparationTiming.startedAt, preparationTiming.updateCheckCompletedAt),
      });
      const workerReadyStartedAt = performance.now();
      const workerReady = await waitForUpdateWorkerReady(
        registration,
        previousController,
        () => Boolean(registration.waiting),
        preparationTiming,
      );
      recordUpdateDiagnostic("worker-ready-result", {
        ready: workerReady,
        elapsedMs: getElapsedMs(workerReadyStartedAt, performance.now()),
      });
      if (!workerReady) {
        recordWorkerSnapshot("worker-ready-timeout", latestMetadata.version, registration);
        setUpdateError("新版尚未下載完成，請確認網路連線後再試；目前版本仍可繼續使用。");
        setUpdatePhase("idle");
        return;
      }
      setHasPreparedUpdate(true);
      const activatedReplacement = hasStableActivatedReplacement(
        registration,
        previousController,
      );
      if (activatedReplacement && navigator.serviceWorker.controller === registration.active) {
        reloadOnce(latestMetadata.version);
        return;
      }

      const waitingWorker = registration.waiting;
      const expectedWorker = waitingWorker ?? (activatedReplacement ? registration.active : null);
      recordWorkerSnapshot("worker-ready", latestMetadata.version, registration, expectedWorker);
      if (!expectedWorker) {
        setHandoffRecoveryRequired(true);
        setUpdateError("新版尚未進入可接管狀態。請從 Android 最近使用的 App 完整關閉 Travel-Companion，再重新開啟。");
        setUpdatePhase("idle");
        return;
      }

      setUpdatePhase("waiting-control");
      handoffStarted = true;
      const handoffStartedAt = Date.now();
      recordWorkerSnapshot("handoff-wait-start", latestMetadata.version, registration, expectedWorker);
      const handoffPromise = waitForServiceWorkerHandoff(
        registration,
        expectedWorker,
      );

      // 先記錄目標版本；只有新 document 的 bundle 版本吻合時才會確認完成。
      setPendingUpdateVersion(latestMetadata.version);

      // 初始更新只對本次捕捉到的 waiting Worker 發送一次既有 SKIP_WAITING。
      let handoffState: ServiceWorkerHandoffState;
      if (waitingWorker) {
        recordUpdateDiagnostic("skip-waiting-requested", { targetVersion: latestMetadata.version, workerState: waitingWorker.state, attempt: "automatic" });
        const [state, ackReceived] = await Promise.all([
          handoffPromise,
          sendSkipWaitingWithAck(waitingWorker),
        ]);
        handoffState = state;
        recordUpdateDiagnostic(ackReceived ? "skip-waiting-acknowledged" : "skip-waiting-ack-timeout", {
          targetVersion: latestMetadata.version,
          attempt: "automatic",
          elapsedMs: Date.now() - handoffStartedAt,
        });
      } else {
        handoffState = await handoffPromise;
      }
      recordWorkerSnapshot(handoffState === "controlled" ? "handoff-controlled" : "handoff-timeout", latestMetadata.version, registration, expectedWorker);
      recordUpdateDiagnostic("handoff-result", { result: handoffState, elapsedMs: Date.now() - handoffStartedAt });

      if (handoffState === "controlled") {
        reloadOnce(latestMetadata.version);
        return;
      }

      const canRetry = Boolean(
        waitingWorker &&
        registration.waiting === waitingWorker &&
        waitingWorker.state === "installed" &&
        getManualHandoffRetryVersion() !== latestMetadata.version,
      );
      if (canRetry && waitingWorker) {
        failedHandoffRef.current = {
          registration,
          worker: waitingWorker,
          targetVersion: latestMetadata.version,
        };
      }
      setCanRetryHandoff(canRetry);
      setHandoffRecoveryRequired(true);
      setUpdateError(
        canRetry
          ? `新版已要求接管，但 ${HANDOFF_TIMEOUT_MS / 1000} 秒內未確認由新版 Service Worker 控制。可對目前等待中的新版 Worker 再嘗試一次重新接管。`
          : "新版尚未完成接管。請從 Android 最近使用的 App 完整關閉 Travel-Companion，再重新開啟。",
      );
      setUpdatePhase("idle");
    } catch (error) {
      console.warn("PWA Service Worker update failed.", error);
      setCanRetryHandoff(false);
      setHandoffRecoveryRequired(handoffStarted);
      failedHandoffRef.current = null;
      recordWorkerSnapshot("update-exception", latestMetadata.version, registrationRef.current);
      recordUpdateDiagnostic("update-error", { message: error instanceof Error ? error.message.slice(0, 240) : "unknown" });
      setUpdateError(
        handoffStarted
          ? "接管流程發生錯誤。請從 Android 最近使用的 App 完整關閉 Travel-Companion，再重新開啟。"
          : navigator.onLine
            ? "更新處理發生錯誤，請確認網路連線後重試更新。"
            : "更新期間網路已中斷，請恢復連線後重試更新。",
      );
      setUpdatePhase("idle");
    } finally {
      updateInProgressRef.current = false;
      setIsChecking(false);
    }
  }, [
    checkVersionPolicy,
    latestMetadata.version,
    policy.hasUpdate,
    reloadOnce,
    restoreManualHandoffRetryExhausted,
  ]);

  const retryHandoff = useCallback(async () => {
    if (updateInProgressRef.current) return;

    const failedHandoff = failedHandoffRef.current;
    if (!failedHandoff) {
      setCanRetryHandoff(false);
      return;
    }

    const { registration, worker, targetVersion } = failedHandoff;
    const workerAlreadyControlsPage =
      worker.state === "activated" &&
      registration.active === worker &&
      navigator.serviceWorker.controller === worker;
    if (workerAlreadyControlsPage) {
      failedHandoffRef.current = null;
      setCanRetryHandoff(false);
      reloadOnce(targetVersion);
      return;
    }

    if (
      registration.waiting !== worker ||
      worker.state !== "installed" ||
      getManualHandoffRetryVersion() === targetVersion
    ) {
      failedHandoffRef.current = null;
      setCanRetryHandoff(false);
      setHandoffRecoveryRequired(true);
      setUpdateError("目前已沒有可重新接管的等待中 Worker。請從 Android 最近使用的 App 完整關閉 Travel-Companion，再重新開啟。");
      setUpdatePhase("idle");
      recordWorkerSnapshot("manual-handoff-retry-unavailable", targetVersion, registration, worker);
      return;
    }

    if (!markManualHandoffRetryVersion(targetVersion)) {
      failedHandoffRef.current = null;
      setCanRetryHandoff(false);
      setHandoffRecoveryRequired(true);
      setUpdateError("無法安全記錄本次重新接管次數。請完整關閉並重新開啟 Travel-Companion。");
      setUpdatePhase("idle");
      return;
    }

    failedHandoffRef.current = null;
    setCanRetryHandoff(false);
    updateInProgressRef.current = true;
    setIsChecking(true);
    setHandoffRecoveryRequired(true);
    setUpdateError(null);
    setUpdatePhase("waiting-control");

    const handoffStartedAt = Date.now();
    recordUpdateDiagnostic("manual-handoff-retry-start", {
      currentVersion: APP_VERSION,
      targetVersion,
      workerState: worker.state,
    });
    recordWorkerSnapshot("manual-handoff-retry-wait-start", targetVersion, registration, worker);

    try {
      const handoffPromise = waitForServiceWorkerHandoff(registration, worker);
      const [handoffState, ackReceived] = await Promise.all([
        handoffPromise,
        sendSkipWaitingWithAck(worker),
      ]);
      recordUpdateDiagnostic(ackReceived ? "manual-handoff-retry-acknowledged" : "manual-handoff-retry-ack-timeout", {
        targetVersion,
        elapsedMs: Date.now() - handoffStartedAt,
      });
      recordWorkerSnapshot(
        handoffState === "controlled" ? "manual-handoff-retry-controlled" : "manual-handoff-retry-timeout",
        targetVersion,
        registration,
        worker,
      );
      recordUpdateDiagnostic("manual-handoff-retry-result", {
        targetVersion,
        result: handoffState,
        ackReceived,
        elapsedMs: Date.now() - handoffStartedAt,
      });

      if (handoffState === "controlled") {
        reloadOnce(targetVersion);
        return;
      }

      setUpdateError("重新接管仍未成功。請從 Android 最近使用的 App 完整關閉 Travel-Companion，再重新開啟。");
      setUpdatePhase("idle");
    } catch (error) {
      recordUpdateDiagnostic("manual-handoff-retry-error", {
        targetVersion,
        message: error instanceof Error ? error.message.slice(0, 240) : "unknown",
      });
      recordWorkerSnapshot("manual-handoff-retry-exception", targetVersion, registration, worker);
      setUpdateError("重新接管發生錯誤。請從 Android 最近使用的 App 完整關閉 Travel-Companion，再重新開啟。");
      setUpdatePhase("idle");
    } finally {
      updateInProgressRef.current = false;
      setIsChecking(false);
    }
  }, [reloadOnce]);

  const copyUpdateDiagnostics = useCallback(async (): Promise<boolean> => {
    const payload = {
      currentVersion: APP_VERSION,
      targetVersion: latestMetadata.version,
      pendingTargetVersion: readLocalStorageDiagnosticValue(PENDING_UPDATE_VERSION_KEY),
      reloadAttemptVersion: readLocalStorageDiagnosticValue(UPDATE_RELOAD_ATTEMPT_KEY),
      manualHandoffRetryVersion: getManualHandoffRetryVersion(),
      sessionRecoveryCount: readSessionRecoveryCount(),
      diagnostics: readUpdateDiagnostics(),
    };
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      return true;
    } catch (error) {
      console.warn("Unable to copy PWA update diagnostics.", error);
      return false;
    }
  }, [latestMetadata.version]);

  const dismiss = useCallback(() => {
    if (policy.isMandatoryForCurrentClient) return;
    setIsGeneralDismissed(true);
    if (releaseNoticeVisible) setStoredAppVersion(APP_VERSION);
    setReleaseNoticeVisible(false);
  }, [policy.isMandatoryForCurrentClient, releaseNoticeVisible]);

  const shouldShowUpdate =
    policy.hasUpdate &&
    (policy.isMandatoryForCurrentClient || (canShowGeneralPrompt && !isGeneralDismissed));
  const isPromptVisible = shouldShowUpdate || (canShowGeneralPrompt && releaseNoticeVisible);
  return {
    updateAvailable: isPromptVisible,
    promptMode: (shouldShowUpdate ? "update" : "releaseNotice") as AppUpdatePromptMode,
    currentVersion: APP_VERSION,
    latestVersion: latestMetadata.version,
    releaseDate: latestMetadata.releaseDate,
    releaseNotes: latestMetadata.releaseNotes,
    currentReleaseDate: RELEASE_DATE,
    currentReleaseNotes: RELEASE_NOTES,
    isMandatoryForCurrentClient: policy.isMandatoryForCurrentClient,
    updateError,
    handoffRecoveryRequired,
    isChecking,
    updatePhase,
    hasPreparedUpdate,
    canRetryHandoff,
    isUpdateInProgress: isChecking,
    update,
    retryHandoff,
    copyUpdateDiagnostics,
    dismiss,
  };
};
