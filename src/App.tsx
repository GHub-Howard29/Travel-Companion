// React 核心
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";

// Supabase 雲端資料庫
import { createClient } from "@supabase/supabase-js";
import { isStaticSeedTripId } from "./constants/appConstants";

// 旅程型別
import {
  DEFAULT_TRIP_CURRENCY,
  type ChecklistItem,
  type Folder,
  type OtherInfoItem,
  type SidebarItemConfig,
  type TripEditorInput,
  type TripMeta,
} from "./types";

// 抽出的畫面元件
import AppSidebar from "./components/layout/AppSidebar";
import AppHeader from "./components/layout/AppHeader";
import { TripIntroCover } from "./components/TripIntroCover";
import { getTripCoverState } from "./utils/tripCoverLifecycle";
import type { ItineraryCoverCropTransform } from "./utils/itineraryCoverCrop";
import { TextInfoPage } from "./components/TextInfoPage";
import { TripDataRevisionNotice } from "./components/TripDataRevisionNotice";
import { clearExchangePurchases } from "./storage/exchangeRateStorage";
import { getDefaultHomeScreen, setDefaultHomeScreen } from "./storage/defaultHomeStorage";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { VersionInfoModal } from "./components/VersionInfoModal";
import { InstallAppPrompt } from "./components/InstallAppPrompt";
import { LoginSafetyModal } from "./components/LoginSafetyModal";
import { PersonalExpenseAliasModal } from "./components/PersonalExpenseAliasModal";
import { UsageSummaryModal } from "./components/UsageSummaryModal";
import useExpenseBook from "./hooks/useExpenseBook";
import { useAppUpdate } from "./hooks/useAppUpdate";
import useTripWorkspace from "./hooks/useTripWorkspace";
import useSystemUsage from "./hooks/useSystemUsage";
import { useTripDataRevision } from "./hooks/useTripDataRevision";
import {
  ITINERARY_EDIT_CLIENT_ID,
  ITINERARY_EDIT_LEASE_HEARTBEAT_MS,
  claimItineraryCardEditLease,
  listItineraryCardEditLeases,
  releaseItineraryCardEditLease,
  renewItineraryCardEditLease,
  setLocallyHeldTripEditorLease,
} from "./services/itineraryCardEditLeaseService";
import { AppContext } from "./app/context/AppContext";
import { ROLE } from "./permissions/roles";
import { canUseAdminDiagnostics } from "./permissions/diagnosticsAccess";
import {
  getCloudTripRecords,
  TripDeletionError,
} from "./services/tripCloudService";
import {
  DuplicateTripIdError,
  getTripDetail,
  HistoricalTripLockedError,
  TripCreationOfflineError,
  TripVersionConflictError,
} from "./services/tripRepository";
import {
  getCloudOtherInfoItems,
  syncCloudOtherInfoItems,
} from "./services/otherInfoCloudService";
import { getFolders } from "./services/otherInfoService";
import { syncPrivateChecklistWithCloud } from "./services/privateChecklistCloudService";
import { syncCloudSharedChecklistSeedItems } from "./services/sharedChecklistCloudService";
import { writeStoredOtherInfoItems } from "./storage/otherInfoStorage";
import { readStoredTripRecords } from "./storage/tripStorage";
import { clearSharedTripDataAfterAccessLoss } from "./storage/sharedTripDataStorage";
import {
  readPersonalExpenseAlias,
  writePersonalExpenseAlias,
} from "./storage/personalExpenseAliasStorage";
import {
  clearOtherInfoSyncState,
  markOtherInfoSyncFailed,
  markOtherInfoSyncPending,
  readOtherInfoSyncState,
  type OtherInfoSyncStatus,
} from "./storage/otherInfoSyncStorage";
import {
  getSpecialInfoFolderId,
  getTravelToolHeaderBgClassName,
  isAuthRequiredTravelTool,
  isSpecialInfoSidebarItem,
  resolveTravelToolType,
  TRAVEL_KNOWLEDGE_SCREEN_ID,
} from "./utils/travelToolRegistry";
import { mergeSharedChecklistItems } from "./utils/checklistMerge";
import { isOtherInfoItemVisibleToRole } from "./utils/otherInfoUtils";
import {
  formatTripDate,
  getMillisecondsUntilNextTaipeiDay,
  getTripEndDate,
  getTripLockDate,
  isHistoricalTrip,
} from "./utils/tripHelpers";
import {
  getTrustedHttpUrl,
  openPendingWindow,
} from "./utils/browserSecurity";
import { IS_MANDATORY_RELEASE } from "./config/appVersion";
import {
  APP_SOURCE_CLIENT_HEADER,
  APP_SOURCE_CLIENT_ID,
} from "./services/tripDataRevisionService";
import { syncItineraryCoverOfflineCache } from "./services/itineraryCoverOfflineCache";
import {
  createRouteDiagnosticOperationRef,
  getCurrentDiagnosticOperationRef,
  getRouteDiagnosticTripRef,
  isRouteDiagnosticsActive,
  recordDiagnosticEvent,
  resumeDiagnosticSession,
  setCurrentDiagnosticOperationRef,
} from "./utils/temporaryRouteDiagnostics";
import { saveItineraryWithRevisionNotice } from "./utils/itinerarySaveGate";
import {
  createTripFromExcel,
  TripExcelCreateError,
} from "./services/tripExcelCreateService";
import type { ParsedTripExcel } from "./services/tripExcelImport";

const ExpenseScreen = lazy(() => import("./components/expense/ExpenseScreen"));
const ItineraryPage = lazy(() =>
  import("./components/ItineraryPage").then((module) => ({ default: module.ItineraryPage })),
);
const ChecklistPage = lazy(() =>
  import("./components/ChecklistPage").then((module) => ({ default: module.ChecklistPage })),
);
const PrivateChecklistPage = lazy(() =>
  import("./components/PrivateChecklistPage").then((module) => ({ default: module.PrivateChecklistPage })),
);
const OtherInfoPage = lazy(() =>
  import("./components/OtherInfoPage").then((module) => ({ default: module.OtherInfoPage })),
);
const ExchangeRatePage = lazy(() =>
  import("./components/ExchangeRatePage").then((module) => ({ default: module.ExchangeRatePage })),
);
const TravelKnowledgePage = lazy(() => import("./components/TravelKnowledgePage"));
const TripEditorModal = lazy(() =>
  import("./components/TripEditorModal").then((module) => ({ default: module.TripEditorModal })),
);

const getChangedOtherInfoItemIds = (
  previousItems: OtherInfoItem[],
  nextItems: OtherInfoItem[],
): string[] => {
  const previousById = new Map(previousItems.map((item) => [item.id, item]));

  return nextItems
    .filter((item) => {
      const previousItem = previousById.get(item.id);
      return (
        !previousItem ||
        previousItem.updatedAt !== item.updatedAt ||
        previousItem.isDeleted !== item.isDeleted
      );
    })
    .map((item) => item.id);
};

const screenLoadingFallback = (
  <div className="py-24 text-center text-slate-400" role="status">
    <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-b-2 border-slate-600" />
    載入功能中...
  </div>
);

// --- 初始化 Supabase 雲端客戶端 ---
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const isLoopbackSupabaseUrl = (value: unknown): boolean => {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "[::1]" || hostname === "::1" ||
      /^127\.(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){2}$/.test(hostname);
  } catch {
    return false;
  }
};

// DEV 一律只能連線本機 Supabase；避免把測試帳號或測試資料送到正式資料庫。
const isDevProductionSupabaseBlocked = Boolean(
  import.meta.env.DEV && supabaseUrl?.trim() && !isLoopbackSupabaseUrl(supabaseUrl),
);

const supabase =
  !isDevProductionSupabaseBlocked &&
  supabaseUrl?.trim() && supabaseAnonKey?.trim()
    ? createClient(supabaseUrl, supabaseAnonKey, {
        global: {
          headers: {
            [APP_SOURCE_CLIENT_HEADER]: APP_SOURCE_CLIENT_ID,
          },
        },
      })
    : null;
type ConfiguredSupabaseClient = NonNullable<typeof supabase>;
const isLocalTestLoginEnabled = Boolean(
  import.meta.env.DEV &&
  isLoopbackSupabaseUrl(supabaseUrl),
);

const isIosStandalonePwa = () => {
  const navigatorWithStandalone = navigator as Navigator & {
    standalone?: boolean;
  };
  const isIosDevice =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  return isIosDevice && navigatorWithStandalone.standalone === true;
};

const finishAppLaunch = () => {
  const appBackgroundColor = "#fff3e8";
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute("content", appBackgroundColor);
  document.documentElement.style.backgroundColor = appBackgroundColor;
  document.body.style.backgroundColor = appBackgroundColor;
  document.getElementById("root")?.style.setProperty(
    "background-color",
    appBackgroundColor,
  );
  document.getElementById("app-launch-screen")?.remove();

  if (
    typeof performance !== "undefined" &&
    performance.getEntriesByName("tc_app_bootstrap_duration").length === 0
  ) {
    try {
      performance.mark("tc_app_bootstrap_end");
      performance.measure(
        "tc_app_bootstrap_duration",
        "tc_app_bootstrap_start",
        "tc_app_bootstrap_end",
      );
      const duration = performance.getEntriesByName("tc_app_bootstrap_duration")[0]?.duration;
      if (duration !== undefined) {
        console.info(`[Travel Companion Performance] tc_app_bootstrap_duration=${duration.toFixed(2)}ms`);
      }
    } catch {
      console.warn("App bootstrap performance measurement is unavailable");
    }
  }
};

const AppLaunchReady = () => {
  useEffect(() => {
    finishAppLaunch();
  }, []);

  return null;
};

export default function App() {
  useEffect(() => {
    if (!supabase) {
      finishAppLaunch();
    }
  }, []);

  if (!supabase) {
    if (isDevProductionSupabaseBlocked) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-800">
          <section className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
            <h1 className="text-xl font-semibold text-red-800">DEV 已停止</h1>
            <p className="mt-3 leading-7 text-slate-600">
              DEV 模式禁止連線正式 Supabase，已停止建立資料庫連線。請將
              <code className="mx-1 rounded bg-slate-100 px-1.5 py-0.5 text-sm">VITE_SUPABASE_URL</code>
              設為 localhost 或 127.0.0.1 的本機 Supabase 後再啟動。
            </p>
          </section>
        </main>
      );
    }
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-800">
        <section className="w-full max-w-lg rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-semibold">APP 設定尚未完成</h1>
          <p className="mt-3 leading-7 text-slate-600">
            目前缺少 Supabase 連線設定，請確認建置環境已設定
            <code className="mx-1 rounded bg-slate-100 px-1.5 py-0.5 text-sm">VITE_SUPABASE_URL</code>
            與
            <code className="mx-1 rounded bg-slate-100 px-1.5 py-0.5 text-sm">
              VITE_SUPABASE_ANON_KEY
            </code>
            後重新建置。
          </p>
        </section>
      </main>
    );
  }

  return <ConfiguredApp supabaseClient={supabase} />;
}

function ConfiguredApp({
  supabaseClient: supabase,
}: {
  supabaseClient: ConfiguredSupabaseClient;
}) {
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const updateVisibility = () => setShowBackToTop(window.scrollY > 0);
    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });
    return () => window.removeEventListener("scroll", updateVisibility);
  }, []);

  const {
    updateAvailable,
    promptMode,
    currentVersion,
    latestVersion,
    releaseDate,
    releaseNotes,
    currentReleaseDate,
    currentReleaseNotes,
    isMandatoryForCurrentClient,
    updateError,
    handoffRecoveryRequired,
    canRetryHandoff,
    isChecking,
    updatePhase,
    update,
    retryHandoff,
    copyUpdateDiagnostics,
    dismiss,
  } = useAppUpdate();
  const {
    userEmail,
    userId,
    isSessionReady,
    isOnline,
    setUserId,
    setUserEmail,
    tripOptions,
    setTripOptions,
    selectedTripId,
    setSelectedTripId,
    currentTrip,
    setCurrentTrip,
    isLoading,
    setIsLoading,
    currentScreen,
    setCurrentScreen,
    activeDay,
    setActiveDay,
    isMenuOpen,
    setIsMenuOpen,
    adminProfile,
    hasAnyManagementRole,
    setAdminProfile,
    hasEditPermission,
    setHasEditPermission,
    expenseBookTripId,
    setExpenseBookTripId,
    waitForPendingItinerarySaves,
    selectedTripMeta,
    currentCurrencyCode,
    currentCurrencySymbol,
    canUseExpense,
    isUsingSharedExpenseBook,
    expenseMembers,
    participantEmailMap,
    currentUserParticipantName,
    isSignedIn,
    isAssignedTrip,
    role,
    permission,
    createTrip,
    updateTrip,
    deleteTrip,
    refreshTripOptionsAndSelect,
    saveCurrentTripDetail,
    saveItineraryTripDetail,
    saveCurrentTripDetailLocally,
    reloadCurrentTrip,
    reconcileTripWorkspace,
    currentTripEditorEmails,
    superAdminEmails,
    defaultParticipantProfiles,
    refreshDefaultParticipantProfiles,
    invalidateWorkspaceAccess,
    itinerarySyncState,
    recordItineraryResolutionChoice,
    applyItineraryResolution,
  } = useTripWorkspace({ supabase });
  const {
    isSystemDeveloper,
    isUsageModalOpen,
    isUsageLoading,
    usageSummary,
    usageError,
    openUsageModal,
    closeUsageModal,
    refreshUsageSummary,
  } = useSystemUsage({ supabase, userId, userEmail, isOnline });
  const [historicalEvaluationTime, setHistoricalEvaluationTime] = useState(
    () => new Date(),
  );
  const isCurrentTripHistorical = Boolean(
    selectedTripMeta && isHistoricalTrip(selectedTripMeta, historicalEvaluationTime),
  );
  const isHistoricalOfflineReadOnly = Boolean(
    isCurrentTripHistorical && !isOnline,
  );
  const isHistoricalTripEditorReadOnly = Boolean(
    isCurrentTripHistorical && role === ROLE.TRIP_EDITOR,
  );
  const isSharedTripReadOnly =
    isHistoricalOfflineReadOnly || isHistoricalTripEditorReadOnly;
  const canEditSharedTrip = hasEditPermission && !isSharedTripReadOnly;
  const isHistoricalReadOnlyParticipant = Boolean(
    isCurrentTripHistorical &&
      role === ROLE.TRIP_EDITOR &&
      currentUserParticipantName,
  );
  const {
    noticeKind: tripDataNoticeKind,
    isTripMasterLocked,
    checkForRemoteTripChange,
    showConflict: showTripVersionConflict,
    reload: reloadForTripDataChange,
  } = useTripDataRevision({
    supabase,
    userId,
    userEmail,
    selectedTripId,
    role,
    hasAnyManagementRole,
    isOnline,
    onReconcileTrips: reconcileTripWorkspace,
  });
  const canEditTripMaster = canEditSharedTrip && !isTripMasterLocked;
  const [tripEditorMode, setTripEditorMode] = useState<"create" | "edit">("create");
  const [isTripEditorOpen, setIsTripEditorOpen] = useState(false);
  const [shownTripCoverIds, setShownTripCoverIds] = useState<Set<string>>(() => new Set());
  const tripCoverId = selectedTripMeta &&
    currentTrip?.id === selectedTripId &&
    !isLoading &&
    !isTripEditorOpen &&
    !shownTripCoverIds.has(selectedTripId) &&
    getTripCoverState(
      selectedTripMeta,
      currentTrip.content.showMemorialCover === true,
      historicalEvaluationTime,
    ).kind !== "hidden"
      ? selectedTripId
      : null;
  const [tripEditorTargetTripId, setTripEditorTargetTripId] = useState<string | null>(null);
  const [tripEditorLeaseStatus, setTripEditorLeaseStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const tripEditorLeaseHeartbeatRef = useRef<number | null>(null);
  const tripEditorLeaseInFlightRef = useRef(false);
  const tripEditorLeaseTripIdRef = useRef<string | null>(null);
  const tripEditorSubmitPromiseRef = useRef<Promise<void> | null>(null);
  const tripEditorUiCommitRef = useRef<{ operationRef: string; tripId: string } | null>(null);
  const itineraryIdentityLeaveRef = useRef<(() => Promise<void>) | null>(null);
  const logoutInProgressRef = useRef(false);
  const [isSharedDataManageMode, setIsSharedDataManageMode] = useState(false);
  const [isVersionInfoOpen, setIsVersionInfoOpen] = useState(false);
  const [isLoginSafetyOpen, setIsLoginSafetyOpen] = useState(false);
  const [savedPersonalExpenseAlias, setSavedPersonalExpenseAlias] = useState<{
    email: string;
    alias: string;
  } | null>(null);
  const [isPersonalExpenseAliasEditOpen, setIsPersonalExpenseAliasEditOpen] = useState(false);
  const [requestedOtherInfoFolderId, setRequestedOtherInfoFolderId] = useState<string | null>(null);
  const [otherInfoSyncStatus, setOtherInfoSyncStatus] = useState<
    OtherInfoSyncStatus | null
  >(null);
  const otherInfoSyncingTripsRef = useRef(new Set<string>());
  const [checklistCopySources, setChecklistCopySources] = useState<
    Array<{ tripId: string; title: string; items: ChecklistItem[] }>
  >([]);
  const handleSharedDataManageModeChange = useCallback(
    (isManaging: boolean) => setIsSharedDataManageMode(isManaging),
    [],
  );
  const registerItineraryIdentityLeave = useCallback(
    (handler: (() => Promise<void>) | null) => {
      itineraryIdentityLeaveRef.current = handler;
    },
    [],
  );

  useEffect(() => {
    void resumeDiagnosticSession();
  }, []);

  useEffect(() => {
    const pending = tripEditorUiCommitRef.current;
    if (!pending || !isRouteDiagnosticsActive()) return;
    const currentTripCommitted = currentTrip?.id === pending.tripId;
    const tripOptionsCommitted = tripOptions.some((trip) => trip.id === pending.tripId);
    if (!currentTripCommitted || !tripOptionsCommitted || isLoading || selectedTripId !== pending.tripId || isTripEditorOpen) return;
    recordDiagnosticEvent({
      domain: "trip_editor", event: "trip_editor.ui.state_commit",
      refs: { operationRef: pending.operationRef, tripRef: getRouteDiagnosticTripRef(pending.tripId) ?? undefined },
      data: { source: "trip-editor", stage: "ui_outcome", currentTripCommitted, tripOptionsCommitted, modalOpen: false, isLoading, selectedTripMatches: true },
    });
    tripEditorUiCommitRef.current = null;
    setCurrentDiagnosticOperationRef(null);
  }, [currentTrip?.id, tripOptions, isLoading, selectedTripId, isTripEditorOpen]);

  useEffect(() => {
    let timer = 0;
    const scheduleNextTaipeiDay = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setHistoricalEvaluationTime(new Date());
        scheduleNextTaipeiDay();
      }, getMillisecondsUntilNextTaipeiDay() + 50);
    };
    const refreshHistoricalState = () => {
      setHistoricalEvaluationTime(new Date());
      scheduleNextTaipeiDay();
    };

    scheduleNextTaipeiDay();
    document.addEventListener("visibilitychange", refreshHistoricalState);
    window.addEventListener("focus", refreshHistoricalState);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshHistoricalState);
      window.removeEventListener("focus", refreshHistoricalState);
    };
  }, []);

  const storedPersonalExpenseAlias = useMemo(
    () =>
      role === ROLE.USER && userEmail
        ? readPersonalExpenseAlias(userEmail)
        : null,
    [role, userEmail],
  );
  const personalExpenseAlias =
    savedPersonalExpenseAlias?.email === userEmail
      ? savedPersonalExpenseAlias.alias
      : storedPersonalExpenseAlias;
  const isPersonalExpenseAliasRequired =
    isSessionReady &&
    !isLoading &&
    role === ROLE.USER &&
    Boolean(userEmail) &&
    !personalExpenseAlias;

  const effectiveExpenseMembers = useMemo(
    () =>
      !isUsingSharedExpenseBook && personalExpenseAlias
        ? [personalExpenseAlias]
        : expenseMembers,
    [expenseMembers, isUsingSharedExpenseBook, personalExpenseAlias],
  );
  const effectiveDefaultPayerName = isUsingSharedExpenseBook
    ? currentUserParticipantName
    : personalExpenseAlias;

  const {
    newTitle,
    setNewTitle,
    newAmount,
    setNewAmount,
    newExpenseDate,
    setNewExpenseDate,
    newPayer,
    setNewPayer,
    editingExpenseId,
    editDraft,
    setEditDraft,
    newAttachmentFile,
    setNewAttachmentFile,
    editAttachmentFile,
    setEditAttachmentFile,
    removedAttachmentExpenseIds,
    isSyncingAttachments,
    attachmentSyncAttempt,
    pendingDeleteId,
    setActiveCurrency,
    formCurrency,
    setFormCurrency,
    safeExpenses,
    availableCurrencies,
    effectiveActiveCurrency,
    filteredExpenses,
    activeExpenseDate,
    setActiveExpenseDate,
    availableExpenseDates,
    dateFilteredExpenses,
    pendingAttachmentCount,
    hasUnsyncedLocalExpenseAttachments,
    attachmentSyncLabel,
    totalExpense,
    averageExpense,
    memberShareAmounts,
    paitAmounts,
    activeCurrencySymbol,
    exportsAllSharedExpenses,
    canManageExpense,
    handleAttachmentSelection,
    handleAddExpense,
    cancelPendingDelete,
    handleSaveEditExpense,
    handleDeleteExpense,
    handleOpenAttachment,
    handleSyncAttachments,
    handleExportXlsx,
    startEditExpenseHandler,
    cancelEditExpenseHandler,
    markEditAttachmentForRemoval,
    restoreEditAttachment,
  } = useExpenseBook({
    supabase,
    userEmail,
    userId,
    selectedTripId,
    expenseBookTripId,
    isUsingSharedExpenseBook,
    isExpenseBookPageActive:
      resolveTravelToolType(
        currentScreen,
        currentTrip?.sidebarConfig.find((screen) => screen.id === currentScreen),
      ) === "expense",
    canWriteSharedExpense: canEditSharedTrip,
    canExportAllSharedExpenses: role === ROLE.SUPER_ADMIN,
    currentCurrencyCode,
    currentCurrencySymbol,
    expenseMembers: effectiveExpenseMembers,
    participantEmailMap,
    defaultPayerName: effectiveDefaultPayerName,
    tripTitle: currentTrip?.title || selectedTripMeta?.title || selectedTripId || "travel",
  });

  const applyTripDefaults = useCallback((trip: TripMeta) => {
    setActiveCurrency("ALL");
    setFormCurrency(trip.currencyConfig.code);
  }, [setActiveCurrency, setFormCurrency]);

  const getBasePath = () => {
    const path = window.location.pathname;
    if (path.includes("/Travel-Companion")) return "/Travel-Companion/";
    return "/";
  };

  // Local-only test login: available only in Vite dev mode against localhost Supabase.
  const handleLocalTestLogin = async (email: string, password: string) => {
    if (!isLocalTestLoginEnabled) {
      throw new Error("本機測試登入僅能連線至本機 Supabase。");
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error("本機測試登入失敗，請確認測試帳號與密碼。");
    setIsLoginSafetyOpen(false);
  };

  const handleLocalTestSignUp = async (email: string, password: string) => {
    if (!isLocalTestLoginEnabled || !email.toLowerCase().endsWith("@example.invalid")) {
      throw new Error("本機測試帳號僅允許使用 @example.invalid Email。");
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { local_test: true, purpose: "v3101-weather-rc" } },
    });
    if (error) throw new Error("建立本機測試帳號失敗；若帳號已存在，請改用登入。");
    if (!data.session) throw new Error("本機 Auth 未建立登入 session，請檢查本機 Email 確認設定。");
    setIsLoginSafetyOpen(false);
  };

  // 登入 / 登出
  const handleGoogleLogin = async () => {
    setIsLoginSafetyOpen(false);
    const currentRedirectUrl = window.location.origin + getBasePath();
    const shouldUseIosPwaOAuthFallback = isIosStandalonePwa();
    const queryParams = shouldUseIosPwaOAuthFallback
      ? undefined
      : { prompt: "select_account" };
    const authPopup = shouldUseIosPwaOAuthFallback
      ? openPendingWindow()
      : null;

    if (authPopup) {
      authPopup.document.title = "Google 登入";
      const loadingMessage = authPopup.document.createElement("p");
      loadingMessage.textContent = "正在開啟 Google 登入...";
      loadingMessage.style.fontFamily =
        "-apple-system, BlinkMacSystemFont, sans-serif";
      loadingMessage.style.padding = "24px";
      loadingMessage.style.lineHeight = "1.6";
      loadingMessage.style.color = "#334155";
      authPopup.document.body.replaceChildren(loadingMessage);
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: currentRedirectUrl,
        queryParams,
        skipBrowserRedirect: shouldUseIosPwaOAuthFallback,
      },
    });

    if (error) {
      authPopup?.close();
      alert("無法開啟 Google 登入，請稍後再試。");
      return;
    }

    if (shouldUseIosPwaOAuthFallback) {
      if (data.url) {
        const trustedOAuthUrl = getTrustedHttpUrl(data.url, {
          allowedOrigins: [new URL(supabaseUrl).origin],
        });
        if (!trustedOAuthUrl) {
          authPopup?.close();
          alert("登入連結來源驗證失敗，請稍後再試。");
          return;
        }

        if (authPopup) {
          authPopup.location.href = trustedOAuthUrl;
        } else {
          window.location.href = trustedOAuthUrl;
        }
      } else {
        authPopup?.close();
        alert("無法取得 Google 登入連結，請稍後再試。");
      }
    }
  };

  const handleLogout = async () => {
    if (logoutInProgressRef.current) return;
    logoutInProgressRef.current = true;
    const previousEmail = userEmail ?? "";

    try {
      await waitForPendingItinerarySaves();
      await tripEditorSubmitPromiseRef.current;
      await itineraryIdentityLeaveRef.current?.();
      await closeTripEditor();
      invalidateWorkspaceAccess();

      const { error } = await supabase.auth.signOut();
      if (error) throw error;

      // Start privacy cleanup while the old identity is known, but do not let
      // slow attachment/cover deletion keep the signed-out screen loading.
      const cleanupTasks = readStoredTripRecords()
        .filter((record) => Boolean(record.cloudUpdatedAt))
        .map((record) =>
          clearSharedTripDataAfterAccessLoss(record.meta.id, previousEmail, true)
            .catch((error) => {
              console.warn("Shared Trip privacy cleanup failed after logout", error);
            }),
        );

      setCurrentTrip(null);
      setSelectedTripId("");
      setTripOptions([]);
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith("auth_") || key.startsWith("admin_profile_")) {
          localStorage.removeItem(key);
        }
      });
      setUserId(null);
      setUserEmail(null);
      setAdminProfile(null);
      setHasEditPermission(false);
      setExpenseBookTripId("");
      setCurrentScreen("itinerary");
      setIsMenuOpen(false);
      setIsLoading(false);
      void Promise.allSettled(cleanupTasks);
    } catch (error) {
      console.error("Logout cleanup failed", error);
      alert("登出前的保存或編輯權清理未能完成，請確認網路後重試。");
    } finally {
      setIsLoading(false);
      logoutInProgressRef.current = false;
    }
  };

  const handlePersonalExpenseAliasSave = useCallback(
    (alias: string) => {
      if (!userEmail || role !== ROLE.USER) return;
      const savedAlias = writePersonalExpenseAlias(userEmail, alias);
      setSavedPersonalExpenseAlias({ email: userEmail, alias: savedAlias });
      setNewPayer(savedAlias);
      setIsPersonalExpenseAliasEditOpen(false);
    },
    [role, setNewPayer, userEmail],
  );

  useEffect(() => {
    if (!selectedTripMeta) return;
    applyTripDefaults(selectedTripMeta);
  }, [applyTripDefaults, selectedTripMeta]);

  const payerDefaultScopeRef = useRef("");

  useEffect(() => {
    if (!expenseBookTripId) {
      payerDefaultScopeRef.current = "";
      return;
    }

    const payerScope = `${expenseBookTripId}:${isUsingSharedExpenseBook ? "shared" : "personal"}`;
    const fallbackPayer =
      effectiveDefaultPayerName || effectiveExpenseMembers[0] || userEmail || "";

    if (payerDefaultScopeRef.current !== payerScope) {
      payerDefaultScopeRef.current = payerScope;
      setNewPayer(fallbackPayer);
      return;
    }

    setNewPayer((currentPayer) =>
      currentPayer && effectiveExpenseMembers.includes(currentPayer)
        ? currentPayer
        : fallbackPayer,
    );
  }, [
    effectiveDefaultPayerName,
    effectiveExpenseMembers,
    expenseBookTripId,
    isUsingSharedExpenseBook,
    setNewPayer,
    userEmail,
  ]);

  const handleScreenSelect = (item: SidebarItemConfig) => {
    if (isAuthRequiredTravelTool(item.type) && !userEmail) {
      alert("此功能須先登入");
      setIsMenuOpen(false);
      return;
    }
    setRequestedOtherInfoFolderId(null);
    setCurrentScreen(item.id);
    if (item.type === "expense") {
      setActiveCurrency("ALL");
    }
    setIsMenuOpen(false);
  };

  const checklistData = currentTrip?.content?.checklistData || [];
  const appContextValue = useMemo(
    () => ({
      userEmail,
      userId,
      selectedTripId,
      isSignedIn,
      isAssignedTrip,
      role,
      permission,
    }),
    [
      isAssignedTrip,
      isSignedIn,
      permission,
      role,
      selectedTripId,
      userEmail,
      userId,
    ],
  );

  const getCurrentScreenType = () =>
    resolveTravelToolType(
      currentScreen,
      currentTrip?.sidebarConfig.find((s) => s.id === currentScreen),
    );
  const stopTripEditorLeaseHeartbeat = useCallback(() => {
    if (tripEditorLeaseHeartbeatRef.current !== null) {
      window.clearInterval(tripEditorLeaseHeartbeatRef.current);
      tripEditorLeaseHeartbeatRef.current = null;
    }
  }, []);

  const refreshTripEditorLease = useCallback(async (tripId: string): Promise<boolean> => {
    const leases = await listItineraryCardEditLeases(supabase, tripId);
    const current = leases.find((lease) => lease.cardId === "__trip__");
    if (!current) {
      setTripEditorLeaseStatus("error");
      return false;
    }
    if (current.ownerClientId === ITINERARY_EDIT_CLIENT_ID && current.ownerUserId === userId) {
      setTripEditorLeaseStatus("ready");
      return true;
    }
    setTripEditorLeaseStatus("error");
    return false;
  }, [supabase, userId]);

  const closeTripEditor = useCallback(async () => {
    stopTripEditorLeaseHeartbeat();
    const tripId = tripEditorLeaseTripIdRef.current;
    tripEditorLeaseTripIdRef.current = null;
    if (tripId) setLocallyHeldTripEditorLease(tripId, false);
    setIsTripEditorOpen(false);
    setTripEditorLeaseStatus("idle");
    if (tripId) {
      try { await releaseItineraryCardEditLease(supabase, tripId, "__trip__"); }
      catch (error) { console.warn("Trip editor Lease release failed; expiry will recover it", error); }
    }
  }, [stopTripEditorLeaseHeartbeat, supabase]);

  const previousWorkspaceUserIdRef = useRef(userId);
  useLayoutEffect(() => {
    if (previousWorkspaceUserIdRef.current === userId) return;
    previousWorkspaceUserIdRef.current = userId;
    if (logoutInProgressRef.current) return;
    const itineraryLeave = itineraryIdentityLeaveRef.current?.();
    void (async () => {
      await closeTripEditor();
      await itineraryLeave;
    })().catch((error) => {
      console.warn("Workspace identity transition cleanup failed; Lease expiry is fallback", error);
    });
  }, [closeTripEditor, userId]);

  useEffect(() => {
    if (!isTripEditorOpen || tripEditorMode !== "edit" || !tripEditorTargetTripId) return;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      void refreshTripEditorLease(tripEditorTargetTripId).then((owned) => {
        if (!owned) {
          stopTripEditorLeaseHeartbeat();
          setTripEditorLeaseStatus("error");
        }
      }).catch((error) => {
        stopTripEditorLeaseHeartbeat();
        setTripEditorLeaseStatus("error");
        console.warn("Trip editor Lease refresh failed", error);
      });
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [isTripEditorOpen, tripEditorMode, tripEditorTargetTripId, refreshTripEditorLease, stopTripEditorLeaseHeartbeat]);


  const startTripEditorLeaseHeartbeat = useCallback((tripId: string) => {
    stopTripEditorLeaseHeartbeat();
    tripEditorLeaseHeartbeatRef.current = window.setInterval(() => {
      if (tripEditorLeaseInFlightRef.current) return;
      tripEditorLeaseInFlightRef.current = true;
      void renewItineraryCardEditLease(supabase, tripId, "__trip__")
        .then((renewed) => {
          if (!renewed) throw new Error("Trip Lease renew rejected");
        })
        .catch((error) => {
          stopTripEditorLeaseHeartbeat();
          setTripEditorLeaseStatus("error");
          console.warn("Trip editor Lease renewal failed", error);
        })
        .finally(() => { tripEditorLeaseInFlightRef.current = false; });
    }, ITINERARY_EDIT_LEASE_HEARTBEAT_MS);
  }, [stopTripEditorLeaseHeartbeat, supabase]);
  const openCreateTrip = async () => {
    if (isHistoricalOfflineReadOnly || isTripMasterLocked) return;
    if (!isOnline || !navigator.onLine) {
      alert("新增旅程需要網路連線");
      return;
    }
    try {
      await refreshDefaultParticipantProfiles();
      setTripEditorMode("create");
      setTripEditorTargetTripId(null);
      setIsTripEditorOpen(true);
    } catch (error) {
      console.error("Failed to load administrator profiles:", error);
      alert("無法載入管理者名稱設定，請稍後再試。");
    }
  };
  const openEditTrip = async () => {
    if (!canEditTripMaster || !selectedTripId || !isOnline || !navigator.onLine) {
      alert("編輯旅程需要有效的編輯權限及網路連線。");
      return;
    }
    setTripEditorLeaseStatus("loading");
    try {
      const claim = await claimItineraryCardEditLease(supabase, selectedTripId, "__trip__");
      if (!claim.acquired || claim.ownerClientId !== ITINERARY_EDIT_CLIENT_ID || claim.ownerUserId !== userId) {
        setTripEditorLeaseStatus("error");
        alert("此旅程目前由其他裝置編輯，無法開啟編輯。");
        return;
      }
      tripEditorLeaseTripIdRef.current = selectedTripId;
      setLocallyHeldTripEditorLease(selectedTripId, true);
      await reloadCurrentTrip(true);
      const renewed = await renewItineraryCardEditLease(supabase, selectedTripId, "__trip__");
      if (!renewed) throw new Error("Trip Lease expired while refreshing the Trip editor.");
      setTripEditorMode("edit");
      setTripEditorTargetTripId(selectedTripId);
      setTripEditorLeaseStatus("ready");
      setIsTripEditorOpen(true);
      startTripEditorLeaseHeartbeat(selectedTripId);
    } catch (error) {
      stopTripEditorLeaseHeartbeat();
      const heldTripId = tripEditorLeaseTripIdRef.current;
      tripEditorLeaseTripIdRef.current = null;
      if (heldTripId) setLocallyHeldTripEditorLease(heldTripId, false);
      if (heldTripId === selectedTripId) {
        try { await releaseItineraryCardEditLease(supabase, selectedTripId, "__trip__"); }
        catch (releaseError) { console.warn("Trip editor Lease release failed; expiry is fallback", releaseError); }
      }
      setTripEditorLeaseStatus("error");
      console.error("Failed to acquire Trip editor Lease:", error);
      alert("無法取得旅程編輯權，請確認網路後重試。");
    }
  };
  const handleTripEditorSubmit = (
    input: TripEditorInput,
    tripCoverSelection?: { file: File; crop: ItineraryCoverCropTransform },
  ) => {
    const submit = (async () => {
    const operationRef = getCurrentDiagnosticOperationRef() ?? createRouteDiagnosticOperationRef();
    setCurrentDiagnosticOperationRef(operationRef);
    const diagnosticTripRef = getRouteDiagnosticTripRef(tripEditorMode === "edit" ? tripEditorTargetTripId : null);
    const recordSubmitEvent = (event: string, data?: Record<string, unknown>) => {
      if (operationRef && isRouteDiagnosticsActive()) recordDiagnosticEvent({
        domain: "trip_editor", event,
        refs: { operationRef, tripRef: diagnosticTripRef ?? undefined },
        data: { source: "trip-editor", ...data },
      });
    };
    recordSubmitEvent("trip_editor.submit_started", { stage: "submit" });
    if (logoutInProgressRef.current || !canEditTripMaster) {
      recordSubmitEvent("trip_editor.submit_blocked", { stage: "submit", reason: "permission_or_logout" });
      return;
    }
    const editingTripId = tripEditorMode === "edit" ? tripEditorTargetTripId : null;
    if (editingTripId) {
      if (!isOnline || !navigator.onLine || !tripEditorLeaseTripIdRef.current || tripEditorLeaseTripIdRef.current !== editingTripId || tripEditorLeaseStatus !== "ready") {
        alert("旅程編輯鎖目前無法確認，請關閉視窗後重新取得編輯權。");
        return;
      }
      try {
        recordSubmitEvent("trip_editor.lease_verification_started", { stage: "lease" });
        const renewed = await renewItineraryCardEditLease(supabase, editingTripId, "__trip__");
        if (!renewed) throw new Error("Trip Lease is no longer owned by this client");
        const currentLeases = await listItineraryCardEditLeases(supabase, editingTripId);
        const currentLease = currentLeases.find((lease) => lease.cardId === "__trip__");
        if (!currentLease || currentLease.ownerClientId !== ITINERARY_EDIT_CLIENT_ID || currentLease.ownerUserId !== userId) {
          throw new Error("Trip Lease owner changed before submit");
        }
        recordSubmitEvent("trip_editor.lease_verification_completed", { stage: "lease", resultPresent: true });
      } catch (error) {
        recordSubmitEvent("trip_editor.lease_verification_failed", { stage: "lease", errorCode: "unknown" });
        stopTripEditorLeaseHeartbeat();
        setTripEditorLeaseStatus("error");
        console.warn("Trip editor submit blocked by Lease verification", error);
        alert("旅程編輯權已失效或由其他裝置持有，未儲存任何旅程基本資料。請關閉後重新開啟編輯。");
        return;
      }
    }
    recordSubmitEvent("trip_editor.remote_change_check_started", { stage: "cloud_snapshot" });
    if (await checkForRemoteTripChange()) {
      recordSubmitEvent("trip_editor.submit_blocked", { stage: "cloud_snapshot", reason: "remote_change_detected" });
      if (editingTripId) await closeTripEditor();
      else setIsTripEditorOpen(false);
      return;
    }
    setIsLoading(true);
    recordSubmitEvent("trip_editor.remote_change_check_completed", { stage: "cloud_snapshot", resultPresent: true });
    const canManageEditors = adminProfile?.role === "super_admin";
    const nextInput = canManageEditors
      ? input
      : {
          ...input,
          participants: selectedTripMeta?.participants ?? input.participants,
          participantEmailMap:
            selectedTripMeta?.participantEmailMap ??
            currentTrip?.content.participantEmailMap ??
            input.participantEmailMap,
          editorEmails: currentTripEditorEmails,
          isPublic: selectedTripMeta?.isPublic ?? currentTrip?.isPublic,
        };

    try {
      if (tripEditorMode === "create") {
        const coverUploadError = await createTrip(nextInput, canManageEditors, tripCoverSelection);
        if (coverUploadError) {
          alert(`旅程已建立，但封面未能完成儲存：${coverUploadError}\n可稍後從「編輯旅程」的「其他設定」再次設定。`);
        }
      } else {
        await updateTrip(nextInput, canManageEditors, operationRef ?? undefined);
      }
      if (editingTripId && operationRef) tripEditorUiCommitRef.current = { operationRef, tripId: editingTripId };
      recordSubmitEvent("trip_editor.submit_completed", { stage: "ui_outcome", resultPresent: true });
      if (editingTripId) await closeTripEditor();
      else setIsTripEditorOpen(false);
      setIsMenuOpen(false);
    } catch (error) {
      recordSubmitEvent("trip_editor.submit_failed", { stage: "ui_outcome", errorCode: error instanceof TripVersionConflictError ? "conflict" : "unknown" });
      console.error("Trip save failed:", error);
      if (error instanceof DuplicateTripIdError) {
        alert("無法建立唯一的旅程識別碼，請重新開啟新增旅程後再試。");
      } else if (error instanceof TripCreationOfflineError) {
        alert("新增旅程需要網路連線");
      } else if (error instanceof HistoricalTripLockedError) {
        alert("歷史行程已鎖定，僅管理者可修改共用資料。");
      } else if (error instanceof TripVersionConflictError) {
        if (editingTripId) await closeTripEditor();
        else setIsTripEditorOpen(false);
        showTripVersionConflict();
      } else {
        alert("無法儲存旅程，請確認網路連線後再試一次。");
      }
      setIsLoading(false);
      throw error;
    }
    })();
    void submit.finally(() => {
      if (!tripEditorUiCommitRef.current) setCurrentDiagnosticOperationRef(null);
    });
    tripEditorSubmitPromiseRef.current = submit;
    const clearSubmitLock = () => {
      if (tripEditorSubmitPromiseRef.current === submit) {
        tripEditorSubmitPromiseRef.current = null;
      }
    };
    void submit.then(clearSubmitLock, clearSubmitLock);
    return submit;
  };
  const handleTripExcelCreate = async (
    workbook: ParsedTripExcel,
    requestId: string,
    currencyCode: string,
    currencySymbol: string,
    lookupOnly = false,
  ) => {
    if (tripEditorMode !== "create" || adminProfile?.role !== "super_admin") {
      throw new Error("只有 Super Admin 可以使用 Excel 建立 TRIP。");
    }
    if (!userId || !userEmail) {
      throw new Error("目前沒有有效的登入帳號，請重新登入後再試。");
    }
    if (!isOnline || !navigator.onLine) {
      throw new Error("新增旅程需要網路連線，Excel 建立已停止。");
    }

    setIsLoading(true);
    try {
      const result = await createTripFromExcel(supabase, {
        requestId,
        workbook,
        currencyCode,
        currencySymbol,
        expectedUserId: userId,
        expectedUserEmail: userEmail,
        lookupOnly,
      });

      const refreshed = await refreshTripOptionsAndSelect(result.tripId);
      if (!refreshed.didFindPreferredTrip || refreshed.selectedTrip?.id !== result.tripId) {
        throw new TripExcelCreateError(
          "REFRESH_UNCONFIRMED",
          "雲端已確認建立，但旅程清單尚未找到新 TRIP。請使用同一份 Excel 重試；系統會沿用相同建立請求，不會重複新增。",
        );
      }

      setIsTripEditorOpen(false);
      setIsMenuOpen(false);
    } catch (error) {
      setIsLoading(false);
      throw error;
    }
  };

  const handleTripDeletePreflight = async (): Promise<boolean> => {
    if (!selectedTripId || !canEditTripMaster) return false;
    if (await checkForRemoteTripChange()) {
      await closeTripEditor();
      return false;
    }
    return true;
  };

  const handleTripDelete = async () => {
    if (!selectedTripId || !canEditTripMaster) return;

    setIsLoading(true);
    try {
      await deleteTrip(selectedTripId);
      clearExchangePurchases(selectedTripId);
      await closeTripEditor();
      setIsMenuOpen(false);
    } catch (error) {
      console.error("Trip deletion failed:", error);
      if (error instanceof TripDeletionError) {
        const message =
          error.stage === "attachments"
            ? "旅程附件尚未完成刪除排程，旅程資料尚未刪除，請確認網路後再試一次。"
            : error.stage === "rpc"
              ? "旅程刪除交易尚未確認完成，請確認網路後再試一次。"
              : "旅程刪除回傳資料異常，請保留此畫面後再試一次。";
        alert(message);
      } else {
        alert("無法確認旅程已完整刪除，請保留此畫面並確認網路後再試一次。");
      }
      setIsLoading(false);
    }
  };
  const handleSaveChecklistData = async (
    items: ChecklistItem[],
    baseItems: ChecklistItem[] = checklistData,
  ): Promise<ChecklistItem[]> => {
    if (!currentTrip || isSharedTripReadOnly) return items;

    const cloudTrip = navigator.onLine
      ? (await getCloudTripRecords(supabase)).find(
          (record) => record.meta.id === selectedTripId,
        )
      : null;
    const mergedItems = cloudTrip
      ? mergeSharedChecklistItems(
          items,
          cloudTrip.detail.content.checklistData ?? [],
          baseItems,
        )
      : items;

    const didSaveTrip = await saveCurrentTripDetail(
      {
        ...currentTrip,
        content: {
          ...currentTrip.content,
          checklistData: mergedItems,
        },
      },
      "checklist",
    );
    if (!didSaveTrip) {
      throw new Error("共同清單旅程資料尚未成功寫入雲端");
    }

    const syncedChecklist = await syncCloudSharedChecklistSeedItems(
      supabase,
      selectedTripId,
      mergedItems,
      [],
      false,
    );
    if (!syncedChecklist) {
      throw new Error("共同清單項目尚未成功寫入雲端");
    }
    return mergedItems;
  };

  const applyCloudOtherInfoSnapshot = useCallback(async (): Promise<boolean> => {
    const tripId = selectedTripId;
    if (!tripId || !navigator.onLine) return false;

    const cloudItems = await getCloudOtherInfoItems(supabase, tripId);
    if (cloudItems === null) return false;

    writeStoredOtherInfoItems(tripId, cloudItems);
    if (currentTrip?.id === tripId) {
      saveCurrentTripDetailLocally({
        ...currentTrip,
        content: {
          ...currentTrip.content,
          otherInfoItems: cloudItems,
        },
      });
    }
    return true;
  }, [currentTrip, saveCurrentTripDetailLocally, selectedTripId, supabase]);

  const syncPendingOtherInfo = useCallback(async () => {
    const tripId = selectedTripId;
    if (
      !tripId ||
      !navigator.onLine ||
      !userId ||
      !permission.canEditReference ||
      isSharedTripReadOnly ||
      otherInfoSyncingTripsRef.current.has(tripId)
    ) {
      return;
    }

    otherInfoSyncingTripsRef.current.add(tripId);
    try {
      while (navigator.onLine) {
        const pending = readOtherInfoSyncState(tripId);
        if (!pending) {
          setOtherInfoSyncStatus(null);
          break;
        }

        const record = readStoredTripRecords().find(
          (item) => item.meta.id === tripId,
        );
        if (!record) break;

        const items = record.detail.content.otherInfoItems ?? [];
        // RC2 以前的 pending state 沒有 itemIds。這種舊狀態不可再把
        // 整份本機快照上傳，否則會把另一台裝置已 soft-delete 的資料復活。
        // 舊 pending 直接完成一次 no-op 後改以雲端 active rows 為權威。
        const pendingItemIds = new Set(pending.itemIds);
        const pendingItems = items.filter((item) => pendingItemIds.has(item.id));
        const didSyncItems = await syncCloudOtherInfoItems(
          supabase,
          tripId,
          pendingItems.filter((item) => !item.isDeleted),
          pendingItems.filter((item) => item.isDeleted).map((item) => item.id),
        );
        // Other Info 已有獨立資料表；不得再以本機快取整筆 upsert trips，
        // 否則舊分頁的待同步狀態可能把較新的 daysData 一併覆寫。
        if (!didSyncItems) {
          markOtherInfoSyncFailed(
            tripId,
            pending.revision,
            "Other Info 雲端同步未完成",
          );
          setOtherInfoSyncStatus("failed");
          break;
        }

        if (clearOtherInfoSyncState(tripId, pending.revision)) {
          setOtherInfoSyncStatus(null);
          await applyCloudOtherInfoSnapshot();
          break;
        }
      }
    } catch (error) {
      const pending = readOtherInfoSyncState(tripId);
      if (pending) {
        markOtherInfoSyncFailed(tripId, pending.revision, error);
        setOtherInfoSyncStatus("failed");
      }
    } finally {
      otherInfoSyncingTripsRef.current.delete(tripId);
    }
  }, [
    applyCloudOtherInfoSnapshot,
    isSharedTripReadOnly,
    permission.canEditReference,
    selectedTripId,
    supabase,
    userId,
  ]);

  const retryOtherInfoSync = useCallback(() => {
    void syncPendingOtherInfo();
  }, [syncPendingOtherInfo]);

  useEffect(() => {
    if (!selectedTripId || !isOnline) return;

    let refreshTimer: number | null = null;
    const refreshCurrentTrip = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        if (readOtherInfoSyncState(selectedTripId)) {
          void syncPendingOtherInfo();
        } else {
          void applyCloudOtherInfoSnapshot();
        }
      }, 400);
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshCurrentTrip();
    };

    const channel = supabase
      .channel(`travel-companion-other-info-${selectedTripId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "other_info_items",
          filter: `trip_id=eq.${selectedTripId}`,
        },
        refreshCurrentTrip,
      )
      .subscribe();

    window.addEventListener("focus", refreshCurrentTrip);
    window.addEventListener("online", refreshCurrentTrip);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      window.removeEventListener("focus", refreshCurrentTrip);
      window.removeEventListener("online", refreshCurrentTrip);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      void supabase.removeChannel(channel);
    };
  }, [
    applyCloudOtherInfoSnapshot,
    isOnline,
    selectedTripId,
    supabase,
    syncPendingOtherInfo,
  ]);

  const handleSaveOtherInfoFolders = async (folders: Folder[]) => {
    if (!currentTrip || isSharedTripReadOnly) return;

    const nextTrip = {
      ...currentTrip,
      content: {
        ...currentTrip.content,
        otherInfoFolders: folders,
      },
    };
    const didSave = await saveCurrentTripDetail(nextTrip, "other-info-folders");
    if (!didSave && navigator.onLine) {
      throw new Error("其他資訊分類尚未成功寫入雲端");
    }
  };

  const handleSaveOtherInfoItems = async (items: OtherInfoItem[]) => {
    if (!currentTrip || isSharedTripReadOnly) return;

    const nextTrip = {
      ...currentTrip,
      content: {
        ...currentTrip.content,
        otherInfoItems: items,
      },
    };
    const changedItemIds = getChangedOtherInfoItemIds(
      currentTrip.content.otherInfoItems ?? [],
      items,
    );
    writeStoredOtherInfoItems(selectedTripId, items);
    saveCurrentTripDetailLocally(nextTrip);
    markOtherInfoSyncPending(selectedTripId, changedItemIds);
    setOtherInfoSyncStatus("pending");
    void syncPendingOtherInfo();
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setOtherInfoSyncStatus(
        selectedTripId
          ? readOtherInfoSyncState(selectedTripId)?.status ?? null
          : null,
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedTripId]);

  useEffect(() => {
    const retry = () => void syncPendingOtherInfo();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") retry();
    };
    window.addEventListener("online", retry);
    window.addEventListener("focus", retry);
    document.addEventListener("visibilitychange", handleVisibility);
    retry();
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [syncPendingOtherInfo]);

  useEffect(() => {
    if (!navigator.onLine) return;
    const preload = () => {
      void Promise.allSettled([
        import("./components/expense/ExpenseScreen"),
        import("./components/ItineraryPage"),
        import("./components/ChecklistPage"),
        import("./components/PrivateChecklistPage"),
        import("./components/OtherInfoPage"),
        import("./components/ExchangeRatePage"),
        import("./components/TravelKnowledgePage"),
      ]);
    };
    const timer = window.setTimeout(preload, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isOnline || !userEmail) {
      return;
    }

    const now = new Date();
    const today = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");
    const preloadTripIds = tripOptions
      .filter((trip) => trip.departureDate >= today)
      .filter(
        (trip) =>
          role === ROLE.SUPER_ADMIN ||
          (role === ROLE.TRIP_EDITOR && trip.id === adminProfile?.trip_id),
      )
      .map((trip) => trip.id);

    if (preloadTripIds.length === 0) return;

    const normalizedEmail = userEmail.trim().toLowerCase();
    void Promise.allSettled(
      preloadTripIds.map((tripId) =>
        syncPrivateChecklistWithCloud(supabase, tripId, normalizedEmail),
      ),
    ).then((results) => {
      results.forEach((result, index) => {
        if (result.status === "rejected") {
          console.warn(
            `Private checklist preload failed: ${preloadTripIds[index]}`,
            result.reason,
          );
        }
      });
    });
  }, [adminProfile?.trip_id, isOnline, role, supabase, tripOptions, userEmail]);
  const currentScreenType = getCurrentScreenType();
  const currentSidebarItem = currentTrip?.sidebarConfig.find(
    (item) => item.id === currentScreen,
  );
  const isSpecialInfoPage = isSpecialInfoSidebarItem(currentSidebarItem);
  const specialInfoFolderId = getSpecialInfoFolderId(
    currentSidebarItem,
    currentTrip?.content.mode,
  );

  const defaultHomeScreen =
    userEmail && selectedTripId
      ? getDefaultHomeScreen(selectedTripId, userEmail)
      : null;

  const appliedDefaultHomeKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userEmail || !selectedTripId || !currentTrip || !defaultHomeScreen) return;
    const defaultHomeKey = `${selectedTripId}:${userEmail}:${defaultHomeScreen}`;
    if (appliedDefaultHomeKeyRef.current === defaultHomeKey) return;
    const validScreenIds = [
      ...currentTrip.sidebarConfig.map((item) => item.id),
      "privateChecklist",
      TRAVEL_KNOWLEDGE_SCREEN_ID,
    ];
    if (validScreenIds.includes(defaultHomeScreen)) {
      appliedDefaultHomeKeyRef.current = defaultHomeKey;
      setCurrentScreen(defaultHomeScreen);
    }
  }, [currentTrip, defaultHomeScreen, selectedTripId, setCurrentScreen, userEmail]);

  useEffect(() => {
    let isActive = true;

    const loadChecklistCopySources = async () => {
      const basePath = getBasePath();
      const storedTripsById = new Map(
        readStoredTripRecords().map((record) => [record.meta.id, record.detail]),
      );
      const hasCloudTrips = tripOptions.some((trip) => !isStaticSeedTripId(trip.id));
      const cloudRecords =
        isOnline && hasCloudTrips ? await getCloudTripRecords(supabase) : undefined;
      const sources = await Promise.all(
        tripOptions.map(async (trip) => {
          const detail = isOnline
            ? await getTripDetail(supabase, basePath, trip.id, trip, cloudRecords)
            : storedTripsById.get(trip.id) ??
              (trip.id === selectedTripId ? currentTrip : null);

          return {
            tripId: trip.id,
            title: `${trip.title} (${trip.departureDate})`,
            items: detail?.content.checklistData ?? [],
          };
        }),
      );

      if (isActive) {
        setChecklistCopySources(sources);
      }
    };

    void loadChecklistCopySources();

    return () => {
      isActive = false;
    };
  }, [currentTrip, isOnline, selectedTripId, supabase, tripOptions]);

  useEffect(() => {
    if (currentScreenType === "travelKnowledge") return;
    if (userEmail || !isAuthRequiredTravelTool(currentScreenType)) {
      return;
    }

    setCurrentScreen("itinerary");
  }, [currentScreenType, setCurrentScreen, userEmail]);

  useEffect(() => {
    if (!currentTrip || !isOnline || !supabase) return;

    void syncItineraryCoverOfflineCache(currentTrip, supabase).catch((error) => {
      console.warn("Failed to sync itinerary covers for offline use", error);
    });
  }, [currentTrip, isOnline, supabase]);

  const runAppUpdate = useCallback(() => {
    void update(async () => {
      if (!isSessionReady || !isOnline || !hasAnyManagementRole) return;
      await reconcileTripWorkspace();
      await reloadCurrentTrip();
    });
  }, [
    hasAnyManagementRole,
    isOnline,
    isSessionReady,
    reconcileTripWorkspace,
    reloadCurrentTrip,
    update,
  ]);
  const handleAppUpdate = useCallback(() => runAppUpdate(), [runAppUpdate]);
  const handleHandoffRetry = useCallback(() => {
    void retryHandoff();
  }, [retryHandoff]);

  return (
    <AppContext.Provider value={appContextValue}>
    {isSessionReady && !isLoading && <AppLaunchReady />}
    <UpdatePrompt
      isOpen={updateAvailable}
      mode={promptMode}
      currentVersion={currentVersion}
      latestVersion={latestVersion}
      releaseDate={releaseDate}
      releaseNotes={releaseNotes}
      isMandatoryUpdate={isMandatoryForCurrentClient}
      updateError={updateError}
      handoffRecoveryRequired={handoffRecoveryRequired}
      canRetryHandoff={canRetryHandoff}
      isChecking={isChecking}
      updatePhase={updatePhase}
      onUpdate={handleAppUpdate}
      onRetryHandoff={handleHandoffRetry}
      onDismiss={dismiss}
    />
    <InstallAppPrompt
      isAuthenticated={Boolean(userEmail)}
      isAppReady={isSessionReady && !isLoading}
    />
    <LoginSafetyModal
      isOpen={isLoginSafetyOpen}
      isIosStandalonePwa={isIosStandalonePwa()}
      isLocalTestLoginEnabled={isLocalTestLoginEnabled}
      onLocalTestLogin={handleLocalTestLogin}
      onLocalTestSignUp={handleLocalTestSignUp}
      onClose={() => setIsLoginSafetyOpen(false)}
      onConfirm={handleGoogleLogin}
    />
    <VersionInfoModal
      isOpen={isVersionInfoOpen}
      currentVersion={currentVersion}
      releaseDate={currentReleaseDate}
      releaseNotes={currentReleaseNotes}
      isMandatoryRelease={IS_MANDATORY_RELEASE}
      canUseDiagnostics={canUseAdminDiagnostics({
        isSignedIn,
        userEmail,
        role,
      })}
      onCopyPwaDiagnostics={copyUpdateDiagnostics}
      onClose={() => setIsVersionInfoOpen(false)}
    />
    <UsageSummaryModal
      isOpen={isUsageModalOpen}
      onClose={closeUsageModal}
      onRetry={() => void refreshUsageSummary()}
      isLoading={isUsageLoading}
      summary={usageSummary}
      error={usageError}
    />
    {(isPersonalExpenseAliasRequired || isPersonalExpenseAliasEditOpen) &&
      role === ROLE.USER &&
      userEmail && (
        <PersonalExpenseAliasModal
          email={userEmail}
          currentAlias={personalExpenseAlias}
          isRequired={isPersonalExpenseAliasRequired}
          onClose={() => setIsPersonalExpenseAliasEditOpen(false)}
          onSave={handlePersonalExpenseAliasSave}
        />
      )}

    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans antialiased overflow-x-hidden">
      <AppSidebar
        isMenuOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        selectedTripId={selectedTripId}
        tripOptions={tripOptions}
        currentTrip={currentTrip}
        userEmail={userEmail}
        userParticipantName={
          role === ROLE.USER ? personalExpenseAlias : currentUserParticipantName
        }
        isOnline={isOnline}
        isSessionReady={isSessionReady}
        hasEditPermission={hasEditPermission}
        adminProfile={adminProfile}
        currentScreen={currentScreen}
        canCreateTrip={
          adminProfile?.role === "super_admin" &&
          !isHistoricalOfflineReadOnly &&
          !isTripMasterLocked
        }
        canEditCurrentTrip={canEditTripMaster}
        onCreateTrip={openCreateTrip}
        onEditTrip={openEditTrip}
        onTripSelect={(tripId) => {
          setIsLoading(true);
          void refreshTripOptionsAndSelect(tripId).then(
            ({ didFindPreferredTrip, selectedTrip }) => {
              if (selectedTrip) {
                applyTripDefaults(selectedTrip);
              }

              if (!didFindPreferredTrip) setCurrentScreen("itinerary");

              setIsMenuOpen(false);
            },
          ).catch((error) => {
            console.warn(error);
            setIsLoading(false);
            alert("同步旅程資料失敗，請稍後再試。");
          });
        }}
        onLogout={handleLogout}
        onGoogleLogin={() => {
          setIsLoginSafetyOpen(true);
          return Promise.resolve();
        }}
        onScreenSelect={handleScreenSelect}
        defaultHomeScreen={defaultHomeScreen}
        onSetDefaultHome={(screenId) => {
          if (!userEmail || !selectedTripId) return;
          setDefaultHomeScreen(selectedTripId, userEmail, screenId);
          setCurrentScreen(screenId);
        }}
        appVersion={currentVersion}
        onOpenVersionInfo={() => setIsVersionInfoOpen(true)}
        personalExpenseAlias={personalExpenseAlias}
        canEditPersonalExpenseAlias={role === ROLE.USER}
        onEditPersonalExpenseAlias={() => {
          setIsPersonalExpenseAliasEditOpen(true);
        }}
        isSystemDeveloper={isSystemDeveloper}
        onOpenUsageModal={openUsageModal}
      />

      {isTripEditorOpen &&
        canEditTripMaster &&
        (tripEditorMode !== "edit" || tripEditorTargetTripId === selectedTripId) && (
        <Suspense fallback={null}>
        <TripEditorModal
          key={`${tripEditorMode}-${selectedTripId || "new"}`}
          supabase={supabase}
          mode={tripEditorMode}
          defaultCurrencyCode={DEFAULT_TRIP_CURRENCY.code}
          defaultCurrencySymbol={DEFAULT_TRIP_CURRENCY.symbol}
          trip={tripEditorMode === "edit" ? selectedTripMeta ?? null : null}
          tripDetail={tripEditorMode === "edit" ? currentTrip : null}
          editorEmails={tripEditorMode === "edit" ? currentTripEditorEmails : []}
          superAdminEmails={superAdminEmails}
          defaultParticipantProfiles={defaultParticipantProfiles}
          canManageEditors={adminProfile?.role === "super_admin"}
          userId={userId}
          isOpen={isTripEditorOpen}
          onClose={() => { void closeTripEditor(); }}
          onSubmit={handleTripEditorSubmit}
          onDiagnosticSubmitStart={() => {
            const operationRef = createRouteDiagnosticOperationRef();
            setCurrentDiagnosticOperationRef(operationRef);
            return operationRef;
          }}
          onDiagnosticEvent={(operationRef, event, data) => {
            if (!isRouteDiagnosticsActive()) return;
            recordDiagnosticEvent({
              domain: "trip_editor", event,
              refs: { operationRef, tripRef: getRouteDiagnosticTripRef(tripEditorTargetTripId) ?? undefined },
              data: { source: "trip-editor", ...data },
            });
          }}
          onDiagnosticSubmitEnd={() => setCurrentDiagnosticOperationRef(null)}
          onCreateFromExcel={handleTripExcelCreate}
          onDelete={
            tripEditorMode === "edit" && adminProfile?.role === ROLE.SUPER_ADMIN
              ? handleTripDelete
              : undefined
          }
          onBeforeDelete={
            tripEditorMode === "edit" && adminProfile?.role === ROLE.SUPER_ADMIN
              ? handleTripDeletePreflight
              : undefined
          }
          historicalTripEndDate={
            tripEditorMode === "edit" &&
            isCurrentTripHistorical &&
            selectedTripMeta &&
            role === ROLE.SUPER_ADMIN
              ? formatTripDate(getTripEndDate(selectedTripMeta))
              : undefined
          }
        />
        </Suspense>
      )}

      <AppHeader
        currentTrip={currentTrip}
        isUsingSharedExpenseBook={isUsingSharedExpenseBook}
        userEmail={userEmail}
        isOnline={isOnline}
        onOpenMenu={() => setIsMenuOpen(true)}
        headerBgClassName={getTravelToolHeaderBgClassName(currentScreenType)}
      />
      {tripCoverId && selectedTripMeta?.id === tripCoverId && currentTrip?.id === tripCoverId && (
        <TripIntroCover
          key={`${tripCoverId}:${currentTrip.content.tripCoverPhoto?.storagePath ?? "default"}`}
          trip={selectedTripMeta}
          memorial={isCurrentTripHistorical}
          supabase={supabase}
          coverStoragePath={currentTrip.content.tripCoverPhoto?.storagePath}
          onEnter={() => {
            setShownTripCoverIds((current) => new Set(current).add(tripCoverId));
            setCurrentScreen("itinerary");
          }}
        />
      )}

      <TripDataRevisionNotice kind={updateAvailable ? null : tripDataNoticeKind} onReload={reloadForTripDataChange} />
      {/* 主內容呈現區 */}
      <main className="max-w-md mx-auto p-4 pb-24">
        {isCurrentTripHistorical &&
          selectedTripMeta &&
          role === ROLE.TRIP_EDITOR &&
          !isHistoricalReadOnlyParticipant && (
          <section className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
            <p className="font-bold">歷史行程已鎖定</p>
            <p className="mt-1 leading-6 text-sky-800">
              本行程已於 {formatTripDate(getTripEndDate(selectedTripMeta))} 結束。自 {formatTripDate(getTripLockDate(selectedTripMeta))} 起，僅管理者可修改；你仍可查看完整資料。
            </p>
          </section>
        )}
        {isCurrentTripHistorical &&
          selectedTripMeta &&
          role === ROLE.SUPER_ADMIN &&
          isSharedDataManageMode && (
          <section className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-bold">正在編輯歷史行程</p>
            <p className="mt-1 leading-6 text-amber-800">
              本行程已於 {formatTripDate(getTripEndDate(selectedTripMeta))} 結束。你以管理者身分編輯；儲存後會直接更新歷史資料，請確認內容正確。
            </p>
          </section>
        )}
        {isLoading ? (
          <div className="text-center py-24 text-slate-400">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-600 mx-auto mb-4"></div>
            正在建立雲端 safe 連線...
          </div>
        ) : (
          <Suspense fallback={screenLoadingFallback}>
          <>
            {/* 1. 行程規劃模組 */}
            {currentScreenType === "itinerary" && currentTrip && (
              <ItineraryPage
                recoveryError={itinerarySyncState?.recoveryError ? itinerarySyncState.lastError ?? "原始 Pending 已保留，需進行 recovery。" : null}
                itinerarySyncState={itinerarySyncState}
                onItineraryResolutionChoice={recordItineraryResolutionChoice}
                onApplyItineraryResolution={applyItineraryResolution}
                key={`${selectedTripId}-${userEmail ?? "guest"}`}
                supabase={supabase}
                trip={currentTrip}
                activeDay={activeDay}
                hasEditPermission={canEditTripMaster}
                isSignedIn={isSignedIn}
                isHistoricalTripReadOnly={isSharedTripReadOnly}
                isOnline={isOnline}
                isMapCodeEligible={currentTrip.content.mode === "selfGuided" && selectedTripMeta?.currencyConfig.code === "JPY"}
                isSuperAdmin={adminProfile?.role === ROLE.SUPER_ADMIN}
                onActiveDayChange={setActiveDay}
                otherInfoFolders={(currentTrip.content.otherInfoFolders ?? getFolders(selectedTripId)).filter((folder) => folder.isVisible !== false).filter((folder) => {
                  const folderItems = (currentTrip.content.otherInfoItems ?? []).filter(
                    (item) => item.folderId === folder.id && !item.isDeleted,
                  );
                  return folderItems.length === 0 || folderItems.some(
                    (item) => isOtherInfoItemVisibleToRole(item, role),
                  );
                })}
                onOpenOtherInfoFolder={(folderId) => {
                  const screen = currentTrip.sidebarConfig.find(
                    (item) => item.type === "otherInfo" && !isSpecialInfoSidebarItem(item),
                  );
                  if (!screen) return;
                  setRequestedOtherInfoFolderId(folderId);
                  setCurrentScreen(screen.id);
                }}
                onSaveTripDetail={(trip, editBaseDaysData, saveOptions) => {
                  if (logoutInProgressRef.current) {
                    return Promise.resolve({ localSaved: false, cloudSynced: false });
                  }
                  return saveItineraryWithRevisionNotice(trip, {
                    canEdit: canEditTripMaster,
                    checkForRemoteTripChange,
                    save: (nextTrip) => saveItineraryTripDetail(nextTrip, editBaseDaysData, saveOptions),
                    showVersionConflict: showTripVersionConflict,
                    isVersionConflict: (error) => error instanceof TripVersionConflictError,
                  });
                }}
                onManageModeChange={handleSharedDataManageModeChange}
                onWaitForPendingSaves={waitForPendingItinerarySaves}
                onRegisterIdentityLeave={registerItineraryIdentityLeave}
              />
            )}

            {/* 2. 行李清單檢查模組 */}
            {currentScreenType === "checklist" && (
              <ChecklistPage
                key={`${selectedTripId}:${userEmail ?? "guest"}`}
                tripId={selectedTripId}
                userEmail={userEmail}
                checklistData={checklistData}
                supabase={supabase}
                canViewSharedChecklist={permission.canViewSharedChecklist}
                canToggleSharedChecklist={
                  (permission.canToggleSharedChecklist || Boolean(userEmail)) &&
                  !isSharedTripReadOnly
                }
                canReadCloudSharedChecklist={hasEditPermission}
                canSyncSharedChecklist={canEditSharedTrip}
                isOnline={isOnline}
                isSharedTripReadOnly={isSharedTripReadOnly}
                canManageSharedChecklist={
                  (canEditSharedTrip || Boolean(userEmail)) && !isSharedTripReadOnly
                }
                copySources={checklistCopySources}
                onSaveChecklistData={handleSaveChecklistData}
                onReloadChecklistData={reloadCurrentTrip}
                onManageModeChange={handleSharedDataManageModeChange}
              />
            )}

            {currentScreenType === "privateChecklist" && (
              <PrivateChecklistPage
                key={`${selectedTripId}:${userEmail ?? "guest"}`}
                tripId={selectedTripId}
                userEmail={userEmail}
                supabase={supabase}
                canViewPrivateChecklist={permission.canViewPrivateChecklist}
                canEditPrivateChecklist={
                  permission.canEditPrivateChecklist && !isHistoricalOfflineReadOnly
                }
                canTogglePrivateChecklist={
                  permission.canTogglePrivateChecklist && !isHistoricalOfflineReadOnly
                }
                canSyncPrivateChecklist={permission.canSyncPrivateChecklist}
                isOnline={isOnline}
                isHistoricalOfflineReadOnly={isHistoricalOfflineReadOnly}
                tripOptions={tripOptions}
              />
            )}

            {/* 3. 純文字/備忘錄模組 */}
            {currentScreenType === "text" && currentTrip && (
              <TextInfoPage content={currentTrip.content.custom_tab_1} />
            )}

            {/* 4. 其他資訊模組 */}
            {currentScreenType === "otherInfo" && currentTrip && (
              <OtherInfoPage
                key={`${selectedTripId}-${currentScreen}`}
                tripId={selectedTripId}
                canEdit={permission.canEditReference && !isSharedTripReadOnly}
                currentRole={role}
                items={currentTrip.content.otherInfoItems}
                folders={currentTrip.content.otherInfoFolders}
                onSaveItems={handleSaveOtherInfoItems}
                onSaveFolders={handleSaveOtherInfoFolders}
                pageTitle={currentSidebarItem?.title}
                isSpecialInfoPage={isSpecialInfoPage}
                specialFolderId={specialInfoFolderId}
                requestedFolderId={requestedOtherInfoFolderId}
                syncStatus={otherInfoSyncStatus}
                onRetrySync={retryOtherInfoSync}
                onManageModeChange={handleSharedDataManageModeChange}
              />
            )}

            {/* 5. 智慧多幣別記帳模組 */}
            {currentScreenType === "expense" && (
              <ExpenseScreen
                canUseExpense={canUseExpense && !isSharedTripReadOnly}
                isSharedTripReadOnly={isSharedTripReadOnly}
                isUsingSharedExpenseBook={isUsingSharedExpenseBook}
                exportsAllSharedExpenses={exportsAllSharedExpenses}
                canManageExpense={(item) =>
                  !isSharedTripReadOnly && canManageExpense(item)
                }
                safeExpenses={safeExpenses}
                filteredExpenses={filteredExpenses}
                activeExpenseDate={activeExpenseDate}
                setActiveExpenseDate={setActiveExpenseDate}
                availableExpenseDates={availableExpenseDates}
                dateFilteredExpenses={dateFilteredExpenses}
                availableCurrencies={availableCurrencies}
                effectiveActiveCurrency={effectiveActiveCurrency}
                setActiveCurrency={setActiveCurrency}
                currentCurrencyCode={currentCurrencyCode}
                currentCurrencySymbol={currentCurrencySymbol}
                expenseMembers={effectiveExpenseMembers}
                participantEmailMap={participantEmailMap}
                defaultPayerName={effectiveDefaultPayerName}
                totalExpense={totalExpense}
                averageExpense={averageExpense}
                memberShareAmounts={memberShareAmounts}
                paitAmounts={paitAmounts}
                activeCurrencySymbol={activeCurrencySymbol}
                attachmentSyncLabel={attachmentSyncLabel}
                pendingAttachmentCount={pendingAttachmentCount}
                hasUnsyncedLocalExpenseAttachments={hasUnsyncedLocalExpenseAttachments}
                isSyncingAttachments={isSyncingAttachments}
                attachmentSyncAttempt={attachmentSyncAttempt}
                newTitle={newTitle}
                newAmount={newAmount}
                newExpenseDate={newExpenseDate}
                newPayer={newPayer}
                formCurrency={formCurrency}
                setNewTitle={setNewTitle}
                setNewAmount={setNewAmount}
                setNewExpenseDate={setNewExpenseDate}
                setNewPayer={setNewPayer}
                setFormCurrency={setFormCurrency}
                newAttachmentFile={newAttachmentFile}
                setNewAttachmentFile={setNewAttachmentFile}
                editAttachmentFile={editAttachmentFile}
                setEditAttachmentFile={setEditAttachmentFile}
                removedAttachmentExpenseIds={removedAttachmentExpenseIds}
                editingExpenseId={editingExpenseId}
                editDraft={editDraft}
                setEditDraft={setEditDraft}
                pendingDeleteId={pendingDeleteId}
                handleAddExpense={(event) =>
                  isSharedTripReadOnly ? Promise.resolve() : handleAddExpense(event)
                }
                handleSaveEditExpense={(id) =>
                  isSharedTripReadOnly
                    ? Promise.resolve()
                    : handleSaveEditExpense(id)
                }
                handleDeleteExpense={(id) => {
                  if (!isSharedTripReadOnly) handleDeleteExpense(id);
                }}
                handleOpenAttachment={handleOpenAttachment}
                handleSyncAttachments={handleSyncAttachments}
                handleExportXlsx={handleExportXlsx}
                handleAttachmentSelection={handleAttachmentSelection}
                onStartEditExpense={(item) => {
                  if (!isSharedTripReadOnly) startEditExpenseHandler(item);
                }}
                onCancelEditExpense={cancelEditExpenseHandler}
                onCancelPendingDelete={cancelPendingDelete}
                onRemoveEditAttachment={markEditAttachmentForRemoval}
                onRestoreEditAttachment={restoreEditAttachment}
              />
            )}

            {currentScreenType === "exchangeRate" && selectedTripId && (
              <ExchangeRatePage
                key={selectedTripId}
                tripId={selectedTripId}
                defaultForeignCurrency={currentCurrencyCode}
                supabase={supabase}
                canViewCloudHistory={permission.canViewCloudExchangeHistory}
                canSyncCloudHistory={
                  permission.canSyncCloudExchangeHistory && !isSharedTripReadOnly
                }
                isReadOnly={isSharedTripReadOnly}
              />
            )}

            {currentScreenType === "travelKnowledge" && (
              <TravelKnowledgePage
                supabase={supabase}
                canManage={adminProfile?.role === ROLE.SUPER_ADMIN}
                isOnline={isOnline}
              />
            )}
          </>
          </Suspense>
        )}
      </main>
    </div>
    {showBackToTop && (
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        className="fixed bottom-6 right-4 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-700 text-white shadow-lg transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
        aria-label="回到頁面頂端"
        title="回到頁面頂端"
      >
        <ArrowUp size={20} />
      </button>
    )}
    </AppContext.Provider>
  );
}
