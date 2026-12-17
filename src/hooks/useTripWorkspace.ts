import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_TRIP_CURRENCY,
  type AdminProfile,
  type AdminUser,
  type ItineraryItem,
  type TripDetail,
  type TripEditorInput,
  type TripMeta,
} from "../types";
import {
  findDefaultTrip,
  getDefaultActiveDay,
  isHistoricalTrip,
  sortTripsByDateDesc,
} from "../utils/tripHelpers";
import {
  getParticipantAliasByEmail,
  mergeParticipantEmailMaps,
} from "../utils/participantUtils";
import { toPersonalBookTripId } from "../storage/expenseStorage";
import { createPermission } from "../permissions/permission";
import { mapRole } from "../permissions/roleMapper";
import {
  createTripRecord,
  createTripRecordWithCloudSync,
  createTripRecordFromDetail,
  createTripRecordFromExisting,
  deleteTripRecordWithCloudSync,
  DuplicateTripIdError,
  getAdminProfiles,
  getTripDetail,
  getTripEditorEmails,
  getTripMetas,
  getSuperAdminEmails,
  HistoricalTripLockedError,
  saveTripRecord,
  saveTripRecordWithCloudSync,
  saveTripNonItineraryFieldsWithCloudSync,
  syncTripEditorEmails,
  updateTripRecord,
} from "../services/tripRepository";
import { ROLE, type Role } from "../permissions/roles";
import { startTripWorkspaceRecoveryLifecycle } from "../utils/tripWorkspaceRecoveryLifecycle";
import {
  appendRouteEstimateReadbackContexts,
  consumeRouteEstimateReadbackContexts,
  compareRouteEstimatePersistence,
  type RouteEstimateDiagnostic,
  type RouteEstimateReadbackContext,
} from "../utils/routeEstimateDiagnosticContext";
import { createDiagnosticRef, createRouteDiagnosticOperationRef, getRouteDiagnosticCardRef, getRouteDiagnosticTripRef, isRouteDiagnosticsActive, recordDiagnosticEvent, registerDiagnosticSessionStopListener } from "../utils/temporaryRouteDiagnostics";
import {
  readStoredTripRecords,
  readTripCacheState,
  removeRestrictedOtherInfoFromStoredTrip,
  replaceStoredTripRecords,
  upsertStoredTripRecord,
  writeTripCacheState,
} from "../storage/tripStorage";
import { removeRestrictedStoredOtherInfoItems } from "../storage/otherInfoStorage";
import { upsertCloudOtherInfoItems } from "../services/otherInfoCloudService";
import { uploadUserItineraryCoverPhoto } from "../services/itineraryCoverPhotoService";
import type { ItineraryCoverCropTransform } from "../utils/itineraryCoverCrop";
import {
  getCloudTripRecord,
  getCloudTripRecordsStrict,
  getTripDeletionTombstones,
  TripVersionConflictError,
} from "../services/tripCloudService";
import { decideTripReconciliation, restoreDailyItineraryFromCloud } from "../services/tripReconciliation";
import { readItineraryCloudVersion, saveItineraryDaysDataCloud, ItineraryCasConflictError, ItineraryCloudVersionConflictError } from "../services/itineraryCloudSaveService";
import { ITINERARY_EDIT_CLIENT_ID, claimItineraryCardEditLease, releaseItineraryCardEditLease, isManagedItineraryTripLeaseActive, isLocallyHeldTripEditorLease } from "../services/itineraryCardEditLeaseService";
import {
  runWithItineraryTripWriteCoordinator,
  tryRunWithItineraryTripWriteCoordinator,
} from "../services/itineraryTripWriteCoordinator";
import { clearSharedTripDataAfterAccessLoss } from "../storage/sharedTripDataStorage";
import { isProtectedSeedTripId, isStaticSeedTripId } from "../constants/appConstants";
import { getUnusedItineraryCoverPaths } from "../utils/itineraryCoverPhoto";
import { scheduleItineraryCoverDeletion } from "../services/itineraryCoverPhotoService";
import { clearItineraryCoverOfflineCache } from "../services/itineraryCoverOfflineCache";
import {
  createPendingItinerarySyncState,
  createSyncedItineraryState,
  reconcilePendingItinerarySyncState,
  saveItineraryResolutionChoice,
  applyItineraryResolutionChoices,
  sameItineraryDaysData,
  mergeItineraryDaysData,
  shouldSkipDuplicateItinerarySave,
  isStaleQueuedItinerarySave,
  isStalePendingAutosyncRevision,
} from "../services/itinerarySync";
import {
  clearItinerarySyncState,
  readItinerarySyncState,
  writeItinerarySyncState,
} from "../storage/itinerarySyncStorage";
import {
  consumeExternalReturnDay,
  getExternalReturnTripId,
  rememberExternalReturnContext,
} from "../utils/externalReturnContext";

interface UseTripWorkspaceOptions {
  supabase: SupabaseClient;
}

type ItinerarySaveOptions = {
  sourcePendingRevision?: string;
  mutateLatestTrip?: (latestTrip: TripDetail) => Record<string, ItineraryItem[]> | null;
  routeEstimateDiagnostic?: RouteEstimateDiagnostic;
  routeEstimateDiagnostics?: RouteEstimateDiagnostic[];
  operationRef?: string | null;
  recalculateRouteSegments?: (daysData: Record<string, ItineraryItem[]>) => Promise<{
    daysData: Record<string, ItineraryItem[]>;
    routeEstimateDiagnostics: RouteEstimateDiagnostic[];
  }>;
};

interface TripWorkspaceReconciliationResult {
  completed: boolean;
  selectedTripWasRemoved: boolean;
}

const LAST_AUTHENTICATED_EMAIL_KEY = "travel_companion_last_authenticated_email";

const readLastAuthenticatedEmail = (): string | null => {
  const email = localStorage.getItem(LAST_AUTHENTICATED_EMAIL_KEY)?.trim().toLowerCase() ?? "";
  return email || null;
};

const rememberAuthenticatedEmail = (email: string | null | undefined) => {
  const normalizedEmail = email?.trim().toLowerCase() ?? "";
  if (normalizedEmail) {
    localStorage.setItem(LAST_AUTHENTICATED_EMAIL_KEY, normalizedEmail);
  }
};

export default function useTripWorkspace({ supabase }: UseTripWorkspaceOptions) {
  const startsOffline = !navigator.onLine;
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(() =>
    startsOffline ? readLastAuthenticatedEmail() : null,
  );
  const [isSessionReady, setIsSessionReady] = useState(startsOffline);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [tripOptions, setTripOptions] = useState<TripMeta[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string>("");
  const [currentTrip, setCurrentTrip] = useState<TripDetail | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [currentScreen, setCurrentScreen] = useState<string>("itinerary");
  const [activeDay, setActiveDay] = useState(1);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [adminProfile, setAdminProfile] = useState<AdminUser | null>(null);
  const [hasAnyManagementRole, setHasAnyManagementRole] = useState(false);
  const [hasEditPermission, setHasEditPermission] = useState<boolean>(false);
  const [expenseBookTripId, setExpenseBookTripId] = useState<string>("");
  const [currentTripEditorEmails, setCurrentTripEditorEmails] = useState<string[]>([]);
  const [superAdminEmails, setSuperAdminEmails] = useState<string[]>([]);
  const [defaultParticipantProfiles, setDefaultParticipantProfiles] = useState<
    AdminProfile[]
  >([]);
  // 防止重連時較早開始的讀取，在較新的儲存後才回寫舊快照。
  const tripLoadRevisionRef = useRef(0);
  const initialCloudRecordsRef = useRef<Awaited<ReturnType<typeof getCloudTripRecordsStrict>> | null>(null);
  const reconciliationPromiseRef = useRef<{
    userId: string | null;
    epoch: number;
    promise: Promise<TripWorkspaceReconciliationResult>;
  } | null>(null);
  const itinerarySavePromisesRef = useRef(new Map<string, Promise<{ localSaved: boolean; cloudSynced: boolean }>>());
  const editorFailedPendingRevisionsRef = useRef(new Map<string, string>());
  const routeEstimateReadbackContextRef = useRef<RouteEstimateReadbackContext<RouteEstimateDiagnostic>[]>([]);
  const routeEstimateReadbackIncompleteTripsRef = useRef(new Set<string>());
  const selectedTripIdRef = useRef(selectedTripId);
  const userIdRef = useRef(userId);
  const userEmailRef = useRef(userEmail);
  const connectivityRecoveryPendingRef = useRef(startsOffline);
  const activeDayRef = useRef(activeDay);
  const currentTripIdRef = useRef<string | null>(null);
  // Invalidate stale async responses before an account transition or logout.
  const workspaceEpochRef = useRef(0);
  const invalidateWorkspaceAccess = useCallback(() => {
    workspaceEpochRef.current += 1;
    tripLoadRevisionRef.current += 1;
    initialCloudRecordsRef.current = null;
  }, []);

  useEffect(() => {
    const clearRouteEstimateContexts = () => {
      routeEstimateReadbackContextRef.current = [];
      routeEstimateReadbackIncompleteTripsRef.current.clear();
    };
    const unregister = registerDiagnosticSessionStopListener(clearRouteEstimateContexts);
    return () => {
      unregister();
      clearRouteEstimateContexts();
    };
  }, []);

  useEffect(() => {
    selectedTripIdRef.current = selectedTripId;
    userIdRef.current = userId;
    userEmailRef.current = userEmail;
  }, [selectedTripId, userId, userEmail]);

  useEffect(() => {
    activeDayRef.current = activeDay;
    currentTripIdRef.current = currentTrip?.id ?? null;
  }, [activeDay, currentTrip?.id]);

  useEffect(() => {
    const remember = () => rememberExternalReturnContext(selectedTripIdRef.current, activeDay);
    const rememberFromLink = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('a[target="_blank"]')) remember();
    };
    window.addEventListener("travel-companion:external-link-opening", remember);
    document.addEventListener("click", rememberFromLink);
    return () => {
      window.removeEventListener("travel-companion:external-link-opening", remember);
      document.removeEventListener("click", rememberFromLink);
    };
  }, [activeDay]);

  const selectedTripMeta = tripOptions.find((trip) => trip.id === selectedTripId);
  const currentMembers = useMemo(
    () => selectedTripMeta?.participants ?? ["我", "小明", "小華"],
    [selectedTripMeta?.participants],
  );
  const currentCurrencyCode = selectedTripMeta?.currencyConfig.code || DEFAULT_TRIP_CURRENCY.code;
  const currentCurrencySymbol = selectedTripMeta?.currencyConfig.symbol || DEFAULT_TRIP_CURRENCY.symbol;
  const canUseExpense = Boolean(userEmail);
  const isUsingSharedExpenseBook = canUseExpense && hasEditPermission;
  const expenseMembers =
    isUsingSharedExpenseBook || !userEmail ? currentMembers : [userEmail];
  const participantEmailMap = mergeParticipantEmailMaps(
    selectedTripMeta?.participantEmailMap,
    currentTrip?.content.participantEmailMap,
  );
  const currentUserParticipantName = (() => {
    const participantName = getParticipantAliasByEmail(
      userEmail,
      participantEmailMap,
    );

    return participantName && currentMembers.includes(participantName)
      ? participantName
      : null;
  })();
  const isSignedIn = Boolean(userEmail);
  const isAssignedTrip =
    adminProfile?.role === "trip_editor" && adminProfile.trip_id === selectedTripId;
  const role = useMemo(
    () =>
      mapRole({
        isSignedIn,
        adminRole: adminProfile?.role ?? null,
        isAssignedTrip,
      }),
    [adminProfile?.role, isAssignedTrip, isSignedIn],
  );
  const permission = useMemo(
    () =>
      createPermission({
        role,
        isSignedIn,
        isAssignedTrip,
      }),
    [isAssignedTrip, isSignedIn, role],
  );
  const canWriteSelectedTripNow = useCallback(
    () =>
      Boolean(
        adminProfile?.role === ROLE.SUPER_ADMIN ||
          (hasEditPermission &&
            role === ROLE.TRIP_EDITOR &&
            selectedTripMeta &&
            !isHistoricalTrip(selectedTripMeta)),
      ),
    [adminProfile?.role, hasEditPermission, role, selectedTripMeta],
  );

  const getBasePath = useCallback(() => {
    const path = window.location.pathname;
    if (path.includes("/Travel-Companion")) return "/Travel-Companion/";
    return "/";
  }, []);

  const refreshDefaultParticipantProfiles = useCallback(async () => {
    const expectedEpoch = workspaceEpochRef.current;
    const profiles = await getAdminProfiles(supabase);
    if (workspaceEpochRef.current !== expectedEpoch) return [];
    setDefaultParticipantProfiles(profiles);
    return profiles;
  }, [supabase]);

  useEffect(() => {
    let authEventReceived = false;
    const applySession = (session: Session | null, event?: string) => {
      const nextUserId = session?.user.id ?? null;
      const nextEmail = session?.user.email?.trim().toLowerCase() ?? null;
      if (userIdRef.current !== nextUserId) {
        userIdRef.current = nextUserId;
        invalidateWorkspaceAccess();
        setCurrentTrip(null);
        setTripOptions([]);
        setIsLoading(true);
        setAdminProfile(null);
        setHasEditPermission(false);
        setHasAnyManagementRole(false);
        setExpenseBookTripId("");
        setCurrentTripEditorEmails([]);
        setSuperAdminEmails([]);
      }
      userEmailRef.current = nextEmail;
      if (session) {
        setUserId(nextUserId);
        setUserEmail(session.user.email || null);
        rememberAuthenticatedEmail(session.user.email);
      } else if (event === "SIGNED_OUT" || navigator.onLine) {
        setUserId(null);
        setUserEmail(null);
        if (event === "SIGNED_OUT") localStorage.removeItem(LAST_AUTHENTICATED_EMAIL_KEY);
      }
      setIsSessionReady(true);
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      authEventReceived = true;
      applySession(session, event);
    });

    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (!authEventReceived) applySession(session);
    }).catch((error) => {
      console.warn("Failed to restore Supabase session", error);
      if (!authEventReceived) setIsSessionReady(true);
    });

    return () => subscription.unsubscribe();
  }, [supabase, invalidateWorkspaceAccess]);

  // A second tab can revoke a Trip and remove its local copy. Do not keep
  // rendering the old in-memory private content after the storage change.
  useEffect(() => {
    const onTripCacheChanged = (event: StorageEvent) => {
      if (event.key !== "travel_companion_custom_trips") return;
      const selected = selectedTripIdRef.current;
      if (!selected) return;
      const stillCached = readStoredTripRecords().some((record) => record.meta.id === selected);
      if (stillCached) return;
      const previousCloudTrip = tripOptions.find((trip) => trip.id === selected);
      if (!previousCloudTrip || isProtectedSeedTripId(selected)) return;
      invalidateWorkspaceAccess();
      setCurrentTrip(null);
      setSelectedTripId("");
      setTripOptions((trips) => trips.filter((trip) => trip.id !== selected));
      setAdminProfile(null);
      setHasEditPermission(false);
      setCurrentTripEditorEmails([]);
    };
    window.addEventListener("storage", onTripCacheChanged);
    return () => window.removeEventListener("storage", onTripCacheChanged);
  }, [invalidateWorkspaceAccess, tripOptions]);

  const reconcileTripWorkspaceWithResult = useCallback(async (): Promise<TripWorkspaceReconciliationResult> => {
    if (!isSessionReady || !navigator.onLine) {
      return { completed: false, selectedTripWasRemoved: false };
    }
    const expectedEpoch = workspaceEpochRef.current;
    const expectedUserId = userIdRef.current;
    const existingReconciliation = reconciliationPromiseRef.current;
    if (
      existingReconciliation &&
      existingReconciliation.userId === expectedUserId &&
      existingReconciliation.epoch === expectedEpoch
    ) {
      return existingReconciliation.promise;
    }
    const reconciliation = (async (): Promise<TripWorkspaceReconciliationResult> => {
      const [cloudRecords, tombstones] = await Promise.all([
        getCloudTripRecordsStrict(supabase),
        getTripDeletionTombstones(supabase),
      ]);
      if (workspaceEpochRef.current !== expectedEpoch) {
        return { completed: false, selectedTripWasRemoved: false };
      }
      const storedRecords = readStoredTripRecords();
      const recoveryErrorTripIds = storedRecords.flatMap((record) =>
        readItinerarySyncState(record.meta.id)?.recoveryError ? [record.meta.id] : [],
      );
      const pendingTripIds = storedRecords.flatMap((record) => {
        const pending = readItinerarySyncState(record.meta.id);
        return pending?.status === "pending" && !pending.recoveryError ? [record.meta.id] : [];
      });
      const itineraryVersions = new Map<string, number>();
      await Promise.all(pendingTripIds.map(async (tripId) => {
        try {
          const version = await readItineraryCloudVersion(supabase, tripId);
          itineraryVersions.set(tripId, version.version);
        } catch (error) {
          console.warn("Unable to confirm Cloud itinerary version during workspace reconciliation", {
            tripId,
            error,
          });
        }
      }));
      if (workspaceEpochRef.current !== expectedEpoch) {
        return { completed: false, selectedTripWasRemoved: false };
      }
      const tombstoneIdsBeforeRestore = new Set(tombstones.map((tombstone) => tombstone.tripId));
      const recoveredTripIds = new Set<string>();
      for (const tripId of recoveryErrorTripIds) {
        if (workspaceEpochRef.current !== expectedEpoch) {
          return { completed: false, selectedTripWasRemoved: false };
        }
        if (tombstoneIdsBeforeRestore.has(tripId)) continue;
        try {
          const cloudRecord = await getCloudTripRecord(supabase, tripId);
          if (!cloudRecord) {
            console.warn("Daily itinerary RecoveryError kept local because the Cloud Trip row is missing or invalid", { tripId });
            continue;
          }
          const localRecord = storedRecords.find((record) => record.meta.id === tripId);
          if (!localRecord) continue;
          const restoredRecord = restoreDailyItineraryFromCloud(localRecord, cloudRecord);
          upsertStoredTripRecord(restoredRecord);
          const recoveryState = readItinerarySyncState(tripId);
          if (!recoveryState?.recoveryError || !clearItinerarySyncState(tripId, recoveryState.revision)) {
            throw new Error("Recovery Pending changed before it could be cleared.");
          }
          recoveredTripIds.add(tripId);
        } catch (error) {
          console.warn("Daily itinerary RecoveryError restore failed; local Trip and original Pending were retained", {
            tripId,
            error,
          });
        }
      }
      const recordsAfterRecovery = readStoredTripRecords();
      const decision = decideTripReconciliation(
        recordsAfterRecovery,
        cloudRecords,
        tombstones,
        readTripCacheState(),
        itineraryVersions,
      );

      if (workspaceEpochRef.current !== expectedEpoch) {
        return { completed: false, selectedTripWasRemoved: false };
      }
      const recoveredRecords = new Map(
        recordsAfterRecovery
          .filter((record) => recoveredTripIds.has(record.meta.id))
          .map((record) => [record.meta.id, record]),
      );
      const recordsWithLocalNonItineraryContent = decision.storedRecords.map((record) => {
        const localRecord = recoveredRecords.get(record.meta.id);
        if (!localRecord) return record;
        return {
          ...record,
          meta: localRecord.meta,
          editorEmails: localRecord.editorEmails,
          detail: {
            ...record.detail,
            ...localRecord.detail,
            content: {
              ...record.detail.content,
              ...localRecord.detail.content,
              daysData: localRecord.detail.content.daysData,
            },
          },
          updatedAt: localRecord.updatedAt,
          cloudUpdatedAt: record.cloudUpdatedAt,
        };
      });
      replaceStoredTripRecords(recordsWithLocalNonItineraryContent);
      writeTripCacheState(decision.nextState);
      for (const tripId of decision.cleanupTripIds) {
        if (workspaceEpochRef.current !== expectedEpoch) {
          return { completed: false, selectedTripWasRemoved: false };
        }
        await clearSharedTripDataAfterAccessLoss(
          tripId,
          userEmailRef.current ?? "",
          true,
        );
      }
      writeTripCacheState({
        ...decision.nextState,
        pendingCleanupTripIds: [],
      });

      const tombstoneIds = new Set(tombstones.map((tombstone) => tombstone.tripId));
      const nextTrips = await getTripMetas(
        supabase,
        getBasePath(),
        cloudRecords,
        tombstoneIds,
      );
      if (workspaceEpochRef.current !== expectedEpoch) {
        return { completed: false, selectedTripWasRemoved: false };
      }
      const currentSelectedTripId = selectedTripIdRef.current;
      const selectedTripWasRemoved = Boolean(
        currentSelectedTripId &&
        !nextTrips.some((trip) => trip.id === currentSelectedTripId),
      );

      setTripOptions(nextTrips);
      if (selectedTripWasRemoved || !currentSelectedTripId) {
        const returnTripId = getExternalReturnTripId(nextTrips.map((trip) => trip.id));
        const nextTrip = nextTrips.find((trip) => trip.id === returnTripId) ??
          findDefaultTrip(nextTrips) ?? nextTrips[0] ?? null;
        tripLoadRevisionRef.current += 1;
        initialCloudRecordsRef.current = cloudRecords.filter(
          (record) => !tombstoneIds.has(record.meta.id),
        );
        setCurrentTrip(null);
        setCurrentScreen("itinerary");
        setActiveDay(1);
        setSelectedTripId(nextTrip?.id ?? "");
        setIsLoading(Boolean(nextTrip));
      }

      return { completed: true, selectedTripWasRemoved };
    })().finally(() => {
      if (reconciliationPromiseRef.current?.promise === reconciliation) {
        reconciliationPromiseRef.current = null;
      }
    });

    reconciliationPromiseRef.current = {
      userId: expectedUserId,
      epoch: expectedEpoch,
      promise: reconciliation,
    };
    return reconciliation;
  }, [getBasePath, isSessionReady, supabase]);

  const reconcileTripWorkspace = useCallback(async (): Promise<boolean> => {
    const result = await reconcileTripWorkspaceWithResult();
    return result.selectedTripWasRemoved;
  }, [reconcileTripWorkspaceWithResult]);

  useEffect(() => {
    if (!isSessionReady || !userId || !navigator.onLine) return;
    void reconcileTripWorkspaceWithResult().catch((error) => {
      console.warn("Workspace reconciliation after identity change failed", error);
    });
  }, [isSessionReady, userId, reconcileTripWorkspaceWithResult]);

  useEffect(() => {
    const recovery = startTripWorkspaceRecoveryLifecycle({
      windowTarget: window,
      documentTarget: document,
      isSessionReady: () => isSessionReady,
      isOnline: () => navigator.onLine,
      reconcile: reconcileTripWorkspaceWithResult,
      setOnline: (online) => setIsOnline(online),
      initiallyPending: connectivityRecoveryPendingRef.current,
      onPendingChange: (pending) => {
        connectivityRecoveryPendingRef.current = pending;
      },
    });

    return () => recovery.stop();
  }, [isSessionReady, reconcileTripWorkspaceWithResult]);

  useEffect(() => {
    if (!isSessionReady) return;

    let isActive = true;
    const expectedEpoch = workspaceEpochRef.current;
    const expectedUserId = userId;
    const isCurrentIdentity = () =>
      workspaceEpochRef.current === expectedEpoch &&
      userIdRef.current === expectedUserId;

    const loadStoredWorkspace = async () => {
      let sortedTrips: TripMeta[];
      if (navigator.onLine) {
        try {
          const tombstones = await getTripDeletionTombstones(supabase);
          const tombstoneIds = new Set(tombstones.map((tombstone) => tombstone.tripId));
          const decision = decideTripReconciliation(
            readStoredTripRecords(),
            [],
            tombstones,
            readTripCacheState(),
          );
          replaceStoredTripRecords(decision.storedRecords);
          writeTripCacheState(decision.nextState);
          for (const tripId of decision.cleanupTripIds) {
            if (!isActive || !isCurrentIdentity()) return;
            await clearSharedTripDataAfterAccessLoss(
              tripId,
              userEmailRef.current ?? "",
              true,
            );
          }
          writeTripCacheState({
            ...decision.nextState,
            pendingCleanupTripIds: [],
          });
          sortedTrips = await getTripMetas(
            supabase,
            getBasePath(),
            [],
            tombstoneIds,
          );
        } catch (error) {
          console.warn(
            "Unable to confirm Trip deletion tombstones during cached workspace fallback; retaining remaining local Trips",
            error,
          );
          sortedTrips = sortTripsByDateDesc(
            readStoredTripRecords().map((record) => record.meta),
          );
        }
      } else {
        const storedRecords = readStoredTripRecords();
        sortedTrips = storedRecords.length > 0
          ? sortTripsByDateDesc(storedRecords.map((record) => record.meta))
          : await getTripMetas(supabase, getBasePath(), []);
      }
      if (!isActive || !isCurrentIdentity()) return;

      const currentSelectedTripId = selectedTripIdRef.current;
      if (
        currentSelectedTripId &&
        !sortedTrips.some((trip) => trip.id === currentSelectedTripId)
      ) {
        invalidateWorkspaceAccess();
        setCurrentTrip(null);
        setAdminProfile(null);
        setHasEditPermission(false);
        setCurrentTripEditorEmails([]);
      }
      setTripOptions(sortedTrips);
      if (sortedTrips.length > 0) {
        const returnTripId = getExternalReturnTripId(sortedTrips.map((trip) => trip.id));
        const defaultTrip = sortedTrips.find((trip) => trip.id === returnTripId) ??
          findDefaultTrip(sortedTrips) ?? sortedTrips[0];
        initialCloudRecordsRef.current = [];
        setSelectedTripId(defaultTrip.id);
      } else {
        setCurrentTrip(null);
        setSelectedTripId("");
        setIsLoading(false);
      }
    };

    const loadInitialWorkspace = async () => {
      if (!navigator.onLine) {
        await loadStoredWorkspace();
        return;
      }

      try {
        await reconcileTripWorkspace();
      } catch (error) {
        if (!isActive || !isCurrentIdentity()) return;
        console.warn("Initial cloud workspace load failed; using cached trip data", error);
        // A failed reconciliation can be caused by parsing, permissions, or
        // local storage errors; it does not prove that the browser is offline.
        if (!navigator.onLine) setIsOnline(false);
        await loadStoredWorkspace();
      }
    };

    void loadInitialWorkspace().catch((error) => {
      if (!isActive || !isCurrentIdentity()) return;
      console.error(error);
      setIsLoading(false);
    });

    return () => {
      isActive = false;
    };
  }, [getBasePath, invalidateWorkspaceAccess, isSessionReady, reconcileTripWorkspace, supabase, userId]);

  useEffect(() => {
    if (!selectedTripId || !selectedTripMeta) return;

    const loadTripAndAuthData = async () => {
      const expectedEpoch = workspaceEpochRef.current;
      const loadRevision = ++tripLoadRevisionRef.current;
      const initialCloudRecords = initialCloudRecordsRef.current;
      initialCloudRecordsRef.current = null;
      try {
        const tripData = await getTripDetail(
          supabase,
          getBasePath(),
          selectedTripId,
          selectedTripMeta,
          initialCloudRecords ?? undefined,
        );
        if (tripData && tripLoadRevisionRef.current === loadRevision && workspaceEpochRef.current === expectedEpoch) {
          const itineraryState = readItinerarySyncState(tripData.id);
          const protectedDaysData = !itineraryState?.recoveryError &&
            (itineraryState?.status === "pending" || itineraryState?.status === "conflict")
            ? itineraryState.pendingDaysData
            : tripData.content.daysData;
          const resolvedTrip = {
            ...tripData,
            content: {
              ...tripData.content,
              daysData: protectedDaysData,
            },
          };
          const rememberedDay = consumeExternalReturnDay(resolvedTrip.id, resolvedTrip.content.days);
          const canPreserveActiveDay =
            currentTripIdRef.current === resolvedTrip.id &&
            resolvedTrip.content.days.includes(activeDayRef.current);
          setCurrentTrip(resolvedTrip);
          setActiveDay(
            rememberedDay ??
              (canPreserveActiveDay
                ? activeDayRef.current
                : getDefaultActiveDay(resolvedTrip.departureDate, resolvedTrip.content.days)),
          );

          if (tripData.sidebarConfig?.length > 0) {
            const validScreenIds = [
              ...tripData.sidebarConfig.map((screen) => screen.id),
              "privateChecklist",
            ];
            setCurrentScreen((screen) =>
              validScreenIds.includes(screen)
                ? screen
                : tripData.sidebarConfig[0].id,
            );
          }
        }
      } catch (error) {
        console.error(error);
      }

      if (workspaceEpochRef.current !== expectedEpoch) return;
      if (userEmail) {
        getTripEditorEmails(supabase, selectedTripId)
          .then((emails) => { if (workspaceEpochRef.current === expectedEpoch) setCurrentTripEditorEmails(emails); })
          .catch((error) => {
            if (workspaceEpochRef.current !== expectedEpoch) return;
            console.warn(error);
            setCurrentTripEditorEmails([]);
          });
      } else {
        setCurrentTripEditorEmails([]);
      }

      let profile: AdminUser | null = null;
      const cachedProfile = localStorage.getItem(`admin_profile_${selectedTripId}`);

      if (userEmail && isOnline) {
        try {
          const { data, error } = await supabase
            .from("admin_users")
            .select("email, role, trip_id")
            .eq("email", userEmail);

          if (workspaceEpochRef.current !== expectedEpoch) return;
          if (!error && data) {
            const profiles = data as AdminUser[];
            setHasAnyManagementRole(
              profiles.some(
                (item) =>
                  item.role === ROLE.SUPER_ADMIN || item.role === ROLE.TRIP_EDITOR,
              ),
            );
            profile =
              profiles.find((item) => item.role === "super_admin") ||
              profiles.find(
                (item) =>
                  item.role === "trip_editor" && item.trip_id === selectedTripId,
              ) ||
              null;

            if (profile) {
              localStorage.setItem(
                `admin_profile_${selectedTripId}`,
                JSON.stringify(profile),
              );
            }
          }
        } catch (error) {
          console.warn(error);
        }
      }

      if (workspaceEpochRef.current !== expectedEpoch) return;
      if (!profile && cachedProfile) {
        try {
          const parsedProfile = JSON.parse(cachedProfile) as AdminUser;
          profile = parsedProfile.email === userEmail ? parsedProfile : null;
        } catch {
          profile = null;
        }
      }

      if (!userEmail) {
        setHasAnyManagementRole(false);
      } else if (profile) {
        setHasAnyManagementRole(true);
      }

      setAdminProfile(profile);

      const isAuthorized =
        profile?.role === "super_admin" ||
        (profile?.role === "trip_editor" && profile.trip_id === selectedTripId);

      setHasEditPermission(isAuthorized);

      const resolvedRole: Role = mapRole({
        isSignedIn: Boolean(userEmail),
        adminRole: profile?.role ?? null,
        isAssignedTrip: profile?.role === ROLE.TRIP_EDITOR &&
          profile?.trip_id === selectedTripId,
      });

      if (resolvedRole === ROLE.GUEST || resolvedRole === ROLE.USER) {
        removeRestrictedOtherInfoFromStoredTrip(selectedTripId);
        removeRestrictedStoredOtherInfoItems(selectedTripId);
        setCurrentTrip((current) => {
          if (!current || current.id !== selectedTripId) return current;

          const visibleItems = (current.content.otherInfoItems ?? []).filter(
            (item) => !item.allowedRoles || item.allowedRoles.length === 0,
          );
          if (visibleItems.length === (current.content.otherInfoItems ?? []).length) {
            return current;
          }

          return {
            ...current,
            content: {
              ...current.content,
              otherInfoItems: visibleItems,
            },
          };
        });
      }

      if (profile?.role === "super_admin") {
        getSuperAdminEmails(supabase)
          .then((emails) => { if (workspaceEpochRef.current === expectedEpoch) setSuperAdminEmails(emails); })
          .catch((error) => {
            if (workspaceEpochRef.current !== expectedEpoch) return;
            console.warn(error);
            setSuperAdminEmails([]);
          });
        refreshDefaultParticipantProfiles()
          .catch((error) => {
            if (workspaceEpochRef.current !== expectedEpoch) return;
            console.warn(error);
            setDefaultParticipantProfiles([]);
          });
      } else {
        setSuperAdminEmails([]);
        setDefaultParticipantProfiles([]);
      }

      if (isAuthorized) {
        localStorage.setItem(`auth_${selectedTripId}`, "true");
      }

      if (!userEmail) {
        setExpenseBookTripId("");
        setIsLoading(false);
        return;
      }

      const bookTripId = isAuthorized
        ? selectedTripId
        : toPersonalBookTripId(selectedTripId, userEmail);

      setExpenseBookTripId(bookTripId);
      setIsLoading(false);
    };

    void loadTripAndAuthData();
  }, [
    getBasePath,
    isOnline,
    refreshDefaultParticipantProfiles,
    selectedTripId,
    selectedTripMeta,
    supabase,
    userEmail,
    userId,
  ]);

  const [itinerarySyncSnapshot, setItinerarySyncSnapshot] = useState(() => ({
    tripId: selectedTripId,
    state: selectedTripId ? readItinerarySyncState(selectedTripId) : null,
  }));
  const refreshItinerarySyncState = useCallback((tripId: string): void => {
    setItinerarySyncSnapshot({ tripId, state: readItinerarySyncState(tripId) });
  }, []);
  const itinerarySyncState = itinerarySyncSnapshot.tripId === selectedTripId
    ? itinerarySyncSnapshot.state
    : selectedTripId ? readItinerarySyncState(selectedTripId) : null;

  const createTrip = useCallback(
    async (
      input: TripEditorInput,
      syncEditors = true,
      coverSelection?: { file: File; crop: ItineraryCoverCropTransform },
    ): Promise<string | null> => {
      let record = createTripRecord(input);
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const localTestPurpose =
        import.meta.env.DEV &&
        typeof supabaseUrl === "string" &&
        ["localhost", "127.0.0.1", "::1"].includes(new URL(supabaseUrl).hostname) &&
        (await supabase.auth.getUser()).data.user?.user_metadata?.local_test === true;
      if (localTestPurpose) {
        record = {
          ...record,
          detail: {
            ...record.detail,
            content: { ...record.detail.content, testPurpose: "three-way-sync" },
          },
        };
      }
      try {
        record = await createTripRecordWithCloudSync(
          supabase,
          record,
          tripOptions.map((trip) => trip.id),
        );
      } catch (error) {
        if (!(error instanceof DuplicateTripIdError)) throw error;
        record = createTripRecord(input);
        record = await createTripRecordWithCloudSync(
          supabase,
          record,
          tripOptions.map((trip) => trip.id),
        );
      }
      let coverUploadError: string | null = null;
      if (coverSelection) {
        try {
          const tripCoverPhoto = await uploadUserItineraryCoverPhoto(
            supabase,
            record.meta.id,
            "trip-cover",
            coverSelection.file,
            coverSelection.crop,
          );
          const recordWithCover = updateTripRecord(
            record.meta.id,
            { ...input, tripCoverPhoto },
            record,
          );
          if (!recordWithCover) throw new Error("無法更新新旅程的封面資料。");
          const synced = await saveTripRecordWithCloudSync(
            supabase,
            recordWithCover,
            record.cloudUpdatedAt ?? record.updatedAt,
          );
          if (!synced) throw new Error("封面已上傳，但雲端尚未確認封面資料保存。");
          record = readStoredTripRecords().find((item) => item.meta.id === record.meta.id) ?? recordWithCover;
        } catch (error) {
          coverUploadError = error instanceof Error ? error.message : "旅程已建立，但封面未能完成儲存。";
        }
      }
      if (syncEditors) {
        await syncTripEditorEmails(supabase, record.meta.id, record.editorEmails);
      }
      // V3.9.26: initial Other Info is stored under dedicated RLS rules.
      const initialItems = record.detail.content.otherInfoItems ?? [];
      if (initialItems.length && !await upsertCloudOtherInfoItems(supabase, record.meta.id, initialItems)) {
        console.warn("Unable to sync initial Trip Other Info; local copy retained");
      }

      const nextTrips = await getTripMetas(supabase, getBasePath());
      setTripOptions(nextTrips);
      setSelectedTripId(record.meta.id);
      setCurrentTrip(record.detail);
      setCurrentScreen("itinerary");
      setActiveDay(getDefaultActiveDay(record.detail.departureDate, record.detail.content.days));
      setIsLoading(false);
      return coverUploadError;
    },
    [getBasePath, supabase, tripOptions],
  );

  const updateTrip = useCallback(
    async (input: TripEditorInput, syncEditors = true, diagnosticOperationRef?: string) => {
      return runWithItineraryTripWriteCoordinator(selectedTripId, async () => {
      let editorPendingRevision: string | null = null;
      try {
      const diagnosticsActive = Boolean(diagnosticOperationRef && isRouteDiagnosticsActive());
      const diagnosticTripRef = getRouteDiagnosticTripRef(selectedTripId);
      let operationErrorStage = "cloud_snapshot";
      let pendingRevisionId: string | null = null;
      let metadataCasResult: string | null = null;
      let participantHydrationResult: string | null = null;
      let saveRpcStarted = false;
      const recordTripEvent = (event: string, data: Record<string, unknown>, refs: { rpcOperationId?: string; pendingRevisionId?: string } = {}) => {
        if (typeof data.stage === "string" && event !== "trip_editor.operation.completed") operationErrorStage = data.stage;
        if (event === "trip_editor.metadata.cas_result" && typeof data.result === "string") metadataCasResult = data.result;
        if (event === "trip_editor.participant_hydration.result" && typeof data.result === "string") participantHydrationResult = data.result;
        if (event === "trip_editor.save_rpc.started") saveRpcStarted = true;
        if (diagnosticsActive && isRouteDiagnosticsActive()) recordDiagnosticEvent({
          domain: "trip_editor", event,
          refs: { operationRef: diagnosticOperationRef, tripRef: diagnosticTripRef ?? undefined, pendingRevisionId: refs.pendingRevisionId ?? pendingRevisionId ?? undefined, rpcOperationId: refs.rpcOperationId },
          data: { source: "trip-editor", ...data },
        });
      };
      const operationStartedAt = Date.now();
      const recordSaveRpcNotStarted = (reason: string) => recordTripEvent("trip_editor.save_rpc.not_started", { stage: "save", reason, dispatch: false });
      const recordOperationCompleted = (outcome: string, errorStage: string, errorCode: string) => {
        recordTripEvent("trip_editor.operation.completed", {
          stage: "ui_outcome", outcome, errorStage: operationErrorStage || errorStage, errorCode,
          localRecordStatus: metadataCasResult === "updated" ? "updated" : "unknown",
          metadataStatus: metadataCasResult === "updated" ? "cas_saved" : metadataCasResult === "no_row_conflict" || metadataCasResult === "db_error" ? "failed" : "unknown",
          participantHydrationStatus: participantHydrationResult === "rpc_error" || participantHydrationResult === "mapping_invalid" ? "error" : participantHydrationResult?.startsWith("rpc_success") ? "success" : "unknown",
          itineraryVersionStatus: "unknown", saveRpcStatus: saveRpcStarted ? "started" : "not_started",
          readbackStatus: "unknown", pendingStatus: pendingRevisionId ? "pending" : "unknown",
          leaseStatus: "unknown", postSaveStatus: "unknown", uiStatus: outcome,
          durationMs: Date.now() - operationStartedAt, eventChainComplete: false,
        });
      };
      recordTripEvent("trip_editor.update_started", { stage: "cloud_snapshot" });
      if (!selectedTripId || !selectedTripMeta || !currentTrip) {
        recordSaveRpcNotStarted("other");
        recordOperationCompleted("blocked", "cloud_snapshot", "unknown");
        return;
      }
      if (!canWriteSelectedTripNow()) {
        recordSaveRpcNotStarted("permission_or_logout");
        recordOperationCompleted("blocked", "validation", "unknown");
        throw new HistoricalTripLockedError();
      }

      const cloudSnapshotStartedAt = Date.now();
      recordTripEvent("trip_editor.cloud_snapshot.started", { stage: "cloud_snapshot", online: navigator.onLine });
      let cloudSnapshot: Awaited<ReturnType<typeof getCloudTripRecord>>;
      try {
        cloudSnapshot = navigator.onLine ? await getCloudTripRecord(supabase, selectedTripId, diagnosticsActive ? { stage: "editor_initial_snapshot", record: recordTripEvent } : undefined) : null;
        recordTripEvent("trip_editor.cloud_snapshot.result", { stage: "cloud_snapshot", tripFound: Boolean(cloudSnapshot), durationMs: Date.now() - cloudSnapshotStartedAt, result: cloudSnapshot ? "success" : "not_found" });
      } catch (error) {
        recordTripEvent("trip_editor.cloud_snapshot.error", { stage: "cloud_snapshot", errorCode: "unknown", durationMs: Date.now() - cloudSnapshotStartedAt });
        throw error;
      }
      const record = updateTripRecord(selectedTripId, input, cloudSnapshot ?? undefined) ??
        createTripRecordFromExisting(selectedTripMeta, currentTrip, input);
      const desiredDaysData = record.detail.content.daysData;
      const cloudDaysData = cloudSnapshot?.detail.content.daysData ?? currentTrip.content.daysData;
      const daysDataChanged = !sameItineraryDaysData(desiredDaysData, cloudDaysData);
      recordTripEvent("trip_editor.submit.path_decided", { stage: "submit", path: daysDataChanged ? "itinerary_changed" : "metadata_only", daysDataChanged, inputDayCount: input.dayCount, resultDayCount: record.detail.content.days.length });
      const expectedUpdatedAt = cloudSnapshot?.cloudUpdatedAt ?? cloudSnapshot?.updatedAt;
      const isExplicitEditorRetry = (pending: ReturnType<typeof readItinerarySyncState>) =>
        Boolean(pending?.status === "pending" && (
          pending.editorOwned === true ||
          editorFailedPendingRevisionsRef.current.get(selectedTripId) === pending.revision
        ));
      const existingPendingBeforeEditorSubmit = readItinerarySyncState(selectedTripId);
      const explicitEditorRetryPending = isExplicitEditorRetry(existingPendingBeforeEditorSubmit)
        ? existingPendingBeforeEditorSubmit
        : null;
      if (explicitEditorRetryPending) {
        editorPendingRevision = explicitEditorRetryPending.revision;
        editorFailedPendingRevisionsRef.current.delete(selectedTripId);
      }
      let finalRecord = record;
      const saveItineraryDaysWithReadback = async (
        baseVersion: Awaited<ReturnType<typeof readItineraryCloudVersion>>,
      ): Promise<Awaited<ReturnType<typeof readItineraryCloudVersion>>> => {
        try {
          return await saveItineraryDaysDataCloud(
            supabase,
            selectedTripId,
            baseVersion.version,
            desiredDaysData,
            { operationRef: diagnosticOperationRef, pendingRevisionId: pendingRevisionId ?? undefined },
          );
        } catch (saveError) {
          const trigger = saveError instanceof ItineraryCloudVersionConflictError ? "saved_false" : "rpc_error";
          recordTripEvent("trip_editor.readback.started", { stage: "readback", trigger }, { pendingRevisionId: pendingRevisionId ?? undefined });
          let readbackVersion: Awaited<ReturnType<typeof readItineraryCloudVersion>>;
          try {
            readbackVersion = await readItineraryCloudVersion(supabase, selectedTripId, { purpose: "readback", record: recordTripEvent });
          } catch (readbackError) {
            recordTripEvent("trip_editor.readback.error", { stage: "readback", failedStep: "version", errorCode: "unknown" }, { pendingRevisionId: pendingRevisionId ?? undefined });
            throw readbackError;
          }
          let readback;
          try {
            readback = await getCloudTripRecord(supabase, selectedTripId, diagnosticsActive ? { stage: "save_rpc_readback", record: recordTripEvent } : undefined);
          } catch (readbackError) {
            const hydrationFailed = participantHydrationResult === "rpc_error" || participantHydrationResult === "mapping_invalid";
            recordTripEvent("trip_editor.readback.error", { stage: "readback", failedStep: hydrationFailed ? "participant_hydration" : "trip_select", errorCode: "unknown" }, { pendingRevisionId: pendingRevisionId ?? undefined });
            throw readbackError;
          }
          const readbackMatched = Boolean(
            readback &&
            readbackVersion.version > baseVersion.version &&
            sameItineraryDaysData(readback.detail.content.daysData, desiredDaysData),
          );
          recordTripEvent("trip_editor.readback.trip_result", {
            stage: "readback", tripFound: Boolean(readback),
            hydrationResult: participantHydrationResult ?? "unknown",
            daysDataMatchesDesired: Boolean(readback && sameItineraryDaysData(readback.detail.content.daysData, desiredDaysData)),
            result: readbackMatched ? "matched" : readback ? "mismatch" : "unknown",
          }, { pendingRevisionId: pendingRevisionId ?? undefined });
          recordTripEvent("trip_editor.readback_completed", {
            stage: "readback", readbackMatched,
            versionAdvanced: readbackVersion.version > baseVersion.version,
            version: readbackVersion.version,
          }, { pendingRevisionId: pendingRevisionId ?? undefined });
          if (readbackMatched) return readbackVersion;
          throw saveError;
        }
      };

      if (daysDataChanged) {
        const currentPending = readItinerarySyncState(selectedTripId);
        if (currentPending?.recoveryError) throw new Error(currentPending.lastError ?? "Pending recovery error；原始資料已保護。");
        let baseVersion: Awaited<ReturnType<typeof readItineraryCloudVersion>> | null = null;
        if (navigator.onLine && cloudSnapshot) {
          try {
            baseVersion = await readItineraryCloudVersion(supabase, selectedTripId, { purpose: "base", record: recordTripEvent });
          } catch (error) {
            recordSaveRpcNotStarted("version_read_failed");
            throw error;
          }
        }
        const pending = createPendingItinerarySyncState(
          selectedTripId, cloudSnapshot?.updatedAt ?? record.cloudUpdatedAt ?? null,
          cloudDaysData, desiredDaysData, currentPending, currentPending?.baseCloudVersion ?? baseVersion?.version ?? null,
        );
        editorPendingRevision = pending.revision;
        editorFailedPendingRevisionsRef.current.delete(selectedTripId);
        if (diagnosticsActive && pending.revision) {
          pendingRevisionId = createDiagnosticRef();
          recordTripEvent("trip_editor.pending_created", { stage: "pending", pendingStatus: pending.status, localRevision: pending.revision }, { pendingRevisionId });
        }
        recordTripEvent("trip_editor.local_record.save_started", { stage: "local_record" });
        try {
          saveTripRecord({ ...record, cloudUpdatedAt: cloudSnapshot?.updatedAt ?? record.cloudUpdatedAt });
          recordTripEvent("trip_editor.local_record.save_result", { stage: "local_record", result: "success", localRecordUpdated: true });
        } catch (error) {
          recordTripEvent("trip_editor.local_record.save_result", { stage: "local_record", result: "failed", localRecordUpdated: false, errorCode: "unknown" });
          recordSaveRpcNotStarted("other");
          throw error;
        }
        recordTripEvent("trip_editor.pending.write_started", { stage: "pending", pendingStatus: pending.status, localRevision: pending.revision });
        try {
          writeItinerarySyncState(pending);
          recordTripEvent("trip_editor.pending.write_result", { stage: "pending", result: "success", pendingStatus: pending.status, localRevision: pending.revision });
        } catch (error) {
          recordTripEvent("trip_editor.pending.write_result", { stage: "pending", result: "failed", pendingStatus: "pending", localRevision: pending.revision, errorCode: "unknown" });
          recordSaveRpcNotStarted("other");
          throw error;
        }
        refreshItinerarySyncState(selectedTripId);
        setCurrentTrip(record.detail);
        recordTripEvent("trip_editor.local_record.current_trip_dispatch", { stage: "local_record", stateDispatched: true, localRecordUpdated: true });
        if (navigator.onLine && cloudSnapshot) {
          const ownsEditorLease = isLocallyHeldTripEditorLease(selectedTripId);
          if (!ownsEditorLease) {
            try {
              const lease = await claimItineraryCardEditLease(supabase, selectedTripId, "__trip__");
              if (!lease.acquired || lease.ownerClientId !== ITINERARY_EDIT_CLIENT_ID) throw new Error("另一個裝置持有旅程編輯權；本機天數及卡片修改已保留待同步。");
              recordTripEvent("trip_editor.lease.claim_result", { stage: "lease", acquired: true, ownerClientMatches: true, result: "success" });
            } catch (error) {
              recordTripEvent("trip_editor.lease.claim_result", { stage: "lease", acquired: false, ownerClientMatches: false, result: "failed", errorCode: "unknown" });
              recordSaveRpcNotStarted("lease_failed");
              throw error;
            }
          }
          try {
            if (!baseVersion) throw new Error("可信每日行程版本讀取失敗；尚未執行雲端保存。");
            recordTripEvent("trip_editor.base_version_read", { stage: "version", version: baseVersion.version });
            const increasesDayCount = record.detail.content.days.length > cloudSnapshot.detail.content.days.length;
            let savedVersion: Awaited<ReturnType<typeof readItineraryCloudVersion>> | null = null;
            const pendingBaseVersion = currentPending?.baseCloudVersion;
            const cloudAlreadyHasDesiredDaysData = Boolean(
              increasesDayCount &&
              currentPending?.status === "pending" &&
              typeof pendingBaseVersion === "number" &&
              baseVersion.version > pendingBaseVersion &&
              sameItineraryDaysData(cloudDaysData, desiredDaysData),
            );
            if (cloudAlreadyHasDesiredDaysData) {
              savedVersion = baseVersion;
              recordTripEvent("trip_editor.itinerary_save_order", {
                stage: "save",
                order: "metadata_cas_only_after_cloud_readback",
                reason: "previous_save_rpc_committed_metadata_cas_failed",
                pendingBaseVersion,
                currentCloudVersion: baseVersion.version,
                daysDataMatchesDesired: true,
              });
            } else if (increasesDayCount) {
              recordTripEvent("trip_editor.itinerary_save_order", {
                stage: "save", order: "save_rpc_before_metadata_cas", reason: "day_count_increase",
              });
              savedVersion = await saveItineraryDaysWithReadback(baseVersion);
            }
            const metadataRecord = {
              ...record,
              detail: {
                ...record.detail,
                content: {
                  ...record.detail.content,
                  daysData: increasesDayCount ? desiredDaysData : cloudDaysData,
                },
              },
            };
            const metadataExpectedUpdatedAt = increasesDayCount ? savedVersion!.updatedAt : expectedUpdatedAt;
            recordTripEvent("trip_editor.metadata_update_started", {
              stage: "metadata", version: increasesDayCount ? savedVersion!.version : baseVersion.version,
              dayCountIncreaseSaveCompleted: increasesDayCount,
            });
            try {
              await saveTripRecordWithCloudSync(supabase, metadataRecord, metadataExpectedUpdatedAt, true, {
                stage: "metadata_cas_post_update",
                operationRef: diagnosticOperationRef,
                tripRef: diagnosticTripRef ?? undefined,
                record: recordTripEvent,
              });
            } catch (error) {
              const reason = metadataCasResult === "updated" && ["rpc_error", "mapping_invalid"].includes(participantHydrationResult ?? "")
                ? "hydration_failed"
                : metadataCasResult === "no_row_conflict" || metadataCasResult === "db_error"
                  ? "metadata_failed"
                  : "other";
              if (!saveRpcStarted) recordSaveRpcNotStarted(reason);
              throw error;
            }
            recordTripEvent("trip_editor.metadata_update_completed", { stage: "metadata", resultPresent: true });
            let postMetadataVersion: Awaited<ReturnType<typeof readItineraryCloudVersion>>;
            try {
              postMetadataVersion = await readItineraryCloudVersion(supabase, selectedTripId, { purpose: "post_metadata", record: recordTripEvent });
            } catch (error) {
              recordSaveRpcNotStarted("version_read_failed");
              throw error;
            }
            const expectedMetadataVersion = savedVersion?.version ?? baseVersion.version;
            if (postMetadataVersion.version !== expectedMetadataVersion) {
              recordSaveRpcNotStarted("version_changed");
              throw new Error("非行程 metadata update 意外改變 itinerary version，已停止後續保存。");
            }
            recordTripEvent("trip_editor.pre_save_version_verified", {
              stage: "version", version: postMetadataVersion.version,
              dayCountIncreaseSaveCompleted: Boolean(savedVersion),
            });
            if (!savedVersion) {
              recordTripEvent("trip_editor.itinerary_save_order", {
                stage: "save", order: "metadata_cas_before_save_rpc",
                reason: "day_count_same_or_decrease",
              });
              savedVersion = await saveItineraryDaysWithReadback(baseVersion);
            }
            finalRecord = { ...record, cloudUpdatedAt: postMetadataVersion.updatedAt, updatedAt: postMetadataVersion.updatedAt };
            try {
              saveTripRecord(finalRecord);
              recordTripEvent("trip_editor.local_convergence.result", { stage: "local_record", localRecordUpdated: true, cloudUpdatedAtPresent: Boolean(postMetadataVersion.updatedAt), result: "success" }, { pendingRevisionId: pendingRevisionId ?? undefined });
            } catch (error) {
              recordTripEvent("trip_editor.local_convergence.result", { stage: "local_record", localRecordUpdated: false, cloudUpdatedAtPresent: Boolean(postMetadataVersion.updatedAt), result: "failed", errorCode: "unknown" }, { pendingRevisionId: pendingRevisionId ?? undefined });
              throw error;
            }
            const latestPending = readItinerarySyncState(selectedTripId);
            if (latestPending?.revision === pending.revision) {
              editorFailedPendingRevisionsRef.current.delete(selectedTripId);
              writeItinerarySyncState(createSyncedItineraryState(selectedTripId, postMetadataVersion.updatedAt, desiredDaysData, postMetadataVersion.version));
              recordTripEvent("trip_editor.pending.settle_result", { stage: "pending", expectedRevisionMatches: true, transition: "written_synced", finalStatus: "synced" }, { pendingRevisionId: pendingRevisionId ?? undefined });
              recordTripEvent("trip_editor.pending_synced", { stage: "pending", pendingStatus: "synced", localRevision: pending.revision, currentVersion: savedVersion.version }, { pendingRevisionId: pendingRevisionId ?? undefined });
            } else {
              recordTripEvent("trip_editor.pending.settle_result", { stage: "pending", expectedRevisionMatches: false, transition: "skipped_newer_revision", finalStatus: latestPending?.status ?? "unknown" }, { pendingRevisionId: pendingRevisionId ?? undefined });
              recordTripEvent("trip_editor.pending_revision_changed", { stage: "pending", pendingStatus: latestPending?.status ?? "unknown", localRevision: latestPending?.revision ?? 0, currentVersion: savedVersion.version }, { pendingRevisionId: pendingRevisionId ?? undefined });
            }
            refreshItinerarySyncState(selectedTripId);
          } finally {
            if (!ownsEditorLease) {
              try {
                await releaseItineraryCardEditLease(supabase, selectedTripId, "__trip__");
                recordTripEvent("trip_editor.lease.release_result", { stage: "lease", released: true, result: "success" });
              } catch (releaseError) {
                recordTripEvent("trip_editor.lease.release_result", { stage: "lease", released: false, result: "failed", errorCode: "unknown" });
                console.warn("Trip editor Lease release failed", releaseError);
              }
            }
          }
        }
      } else {
        recordSaveRpcNotStarted("metadata_only");
        if (!navigator.onLine || !cloudSnapshot) {
          throw new Error("旅程基本資料更新需要連線並取得最新雲端資料，已停止保存。");
        }
        const ownsEditorLease = isLocallyHeldTripEditorLease(selectedTripId);
        if (!ownsEditorLease) {
          const leaseStartedAt = Date.now();
          try {
            const lease = await claimItineraryCardEditLease(supabase, selectedTripId, "__trip__");
            const acquired = lease.acquired && lease.ownerClientId === ITINERARY_EDIT_CLIENT_ID;
            recordTripEvent("trip_editor.lease.claim_result", { stage: "lease", acquired, ownerClientMatches: acquired, result: acquired ? "success" : "failed", durationMs: Date.now() - leaseStartedAt });
            if (!acquired) throw new Error("另一個裝置持有旅程編輯權，旅程基本資料未保存。");
          } catch (error) {
            recordTripEvent("trip_editor.lease.claim_result", { stage: "lease", acquired: false, ownerClientMatches: false, result: "failed", durationMs: Date.now() - leaseStartedAt, errorCode: "unknown" });
            recordSaveRpcNotStarted("lease_failed");
            throw error;
          }
        }
        try {
          await saveTripRecordWithCloudSync(supabase, record, expectedUpdatedAt, true, diagnosticsActive ? {
            stage: "metadata_cas_post_update",
            operationRef: diagnosticOperationRef,
            tripRef: diagnosticTripRef ?? undefined,
            record: recordTripEvent,
          } : undefined);
          finalRecord = record;
        } finally {
          if (!ownsEditorLease) {
            try {
              await releaseItineraryCardEditLease(supabase, selectedTripId, "__trip__");
              recordTripEvent("trip_editor.lease.release_result", { stage: "lease", released: true, result: "success" });
            } catch (releaseError) {
              recordTripEvent("trip_editor.lease.release_result", { stage: "lease", released: false, result: "failed", errorCode: "unknown" });
              console.warn("Trip metadata Lease release failed", releaseError);
            }
          }
        }
      }
      if (!daysDataChanged && explicitEditorRetryPending?.status === "pending") {
        const latestPending = readItinerarySyncState(selectedTripId);
        if (
          latestPending?.status === "pending" &&
          latestPending.revision === explicitEditorRetryPending.revision &&
          cloudSnapshot &&
          sameItineraryDaysData(cloudSnapshot.detail.content.daysData, desiredDaysData)
        ) {
          const confirmedVersion = await readItineraryCloudVersion(supabase, selectedTripId, {
            purpose: "post_metadata",
            record: recordTripEvent,
          });
          const confirmedCloud = await getCloudTripRecord(supabase, selectedTripId);
          if (
            confirmedCloud &&
            sameItineraryDaysData(confirmedCloud.detail.content.daysData, desiredDaysData) &&
            confirmedVersion.updatedAt === (confirmedCloud.cloudUpdatedAt ?? confirmedCloud.updatedAt)
          ) {
            writeItinerarySyncState(createSyncedItineraryState(
              selectedTripId,
              confirmedVersion.updatedAt,
              desiredDaysData,
              confirmedVersion.version,
            ));
            editorFailedPendingRevisionsRef.current.delete(selectedTripId);
            refreshItinerarySyncState(selectedTripId);
            recordTripEvent("trip_editor.pending.settle_result", {
              stage: "pending",
              expectedRevisionMatches: true,
              transition: "written_synced_after_metadata_retry",
              finalStatus: "synced",
              localRevision: latestPending.revision,
              currentVersion: confirmedVersion.version,
            });
          } else {
            throw new Error("Editor 重試後雲端行程回讀仍未確認；Pending 保留待再次確認。");
          }
        }
      }
      const coverCleanupStartedAt = Date.now();
      try {
        await scheduleItineraryCoverDeletion(supabase, finalRecord.meta.id, getUnusedItineraryCoverPaths(currentTrip, finalRecord.detail));
        recordTripEvent("trip_editor.post_save.cover_cleanup", { stage: "post_save", cleanupSucceeded: true, durationMs: Date.now() - coverCleanupStartedAt, result: "success" });
      } catch (error) {
        recordTripEvent("trip_editor.post_save.cover_cleanup", { stage: "post_save", cleanupSucceeded: false, durationMs: Date.now() - coverCleanupStartedAt, result: "warning", errorCode: "unknown" });
        console.warn("Failed to remove unused itinerary covers", error);
      }
      if (syncEditors) {
        const editorSyncStartedAt = Date.now();
        try {
          await syncTripEditorEmails(supabase, finalRecord.meta.id, finalRecord.editorEmails);
          recordTripEvent("trip_editor.post_save.editor_sync", { stage: "post_save", editorSyncAttempted: true, durationMs: Date.now() - editorSyncStartedAt, result: "success" });
        } catch (error) {
          recordTripEvent("trip_editor.post_save.editor_sync", { stage: "post_save", editorSyncAttempted: true, durationMs: Date.now() - editorSyncStartedAt, result: "warning", errorCode: "unknown" });
          throw error;
        }
      } else {
        recordTripEvent("trip_editor.post_save.editor_sync", { stage: "post_save", editorSyncAttempted: false, result: "skipped" });
      }
      const listRefreshStartedAt = Date.now();
      let nextTrips: TripMeta[];
      try {
        nextTrips = await getTripMetas(supabase, getBasePath());
        recordTripEvent("trip_editor.post_save.trip_list_refresh", { stage: "final_trip_list_refresh", listRefreshSucceeded: true, tripCount: nextTrips.length, durationMs: Date.now() - listRefreshStartedAt, result: "success" });
      } catch (error) {
        recordTripEvent("trip_editor.post_save.trip_list_refresh", { stage: "final_trip_list_refresh", listRefreshSucceeded: false, durationMs: Date.now() - listRefreshStartedAt, result: "failed", errorCode: "unknown" });
        throw error;
      }
      setTripOptions(nextTrips);
      setCurrentTrip(finalRecord.detail);
      setCurrentScreen("itinerary");
      setActiveDay(getDefaultActiveDay(finalRecord.detail.departureDate, finalRecord.detail.content.days));
      setIsLoading(false);
      } catch (error) {
        if (selectedTripId && editorPendingRevision) {
          const latestPending = readItinerarySyncState(selectedTripId);
          if (latestPending?.status === "pending" && latestPending.revision === editorPendingRevision) {
            editorFailedPendingRevisionsRef.current.set(selectedTripId, editorPendingRevision);
            if (!latestPending.editorOwned) {
              writeItinerarySyncState({ ...latestPending, editorOwned: true });
              refreshItinerarySyncState(selectedTripId);
            }
          }
        }
        throw error;
      }
      });
    },
    [canWriteSelectedTripNow, currentTrip, getBasePath, refreshItinerarySyncState, selectedTripId, selectedTripMeta, supabase],
  );

  const refreshTripOptionsAndSelect = useCallback(
    async (preferredTripId?: string): Promise<{
      didFindPreferredTrip: boolean;
      selectedTrip: TripMeta | null;
    }> => {
      const confirmedRecord = preferredTripId
        ? await getCloudTripRecord(supabase, preferredTripId)
        : null;
      const nextTrips = await getTripMetas(supabase, getBasePath());
      const tripMetasById = new Map(nextTrips.map((trip) => [trip.id, trip]));
      if (confirmedRecord) {
        tripMetasById.set(confirmedRecord.meta.id, confirmedRecord.meta);
      }
      const mergedTrips = sortTripsByDateDesc(Array.from(tripMetasById.values()));
      const preferredTrip = preferredTripId
        ? mergedTrips.find((trip) => trip.id === preferredTripId) ?? null
        : null;
      const fallbackTrip = findDefaultTrip(mergedTrips) ?? mergedTrips[0] ?? null;
      const nextTrip = preferredTrip ?? fallbackTrip;

      setTripOptions(mergedTrips);
      if (nextTrip?.id !== selectedTripId) {
        invalidateWorkspaceAccess();
        setCurrentTrip(null);
        setCurrentTripEditorEmails([]);
        setAdminProfile(null);
        setHasEditPermission(false);
      }
      setSelectedTripId(nextTrip?.id ?? "");
      setCurrentScreen("itinerary");
      setActiveDay(1);

      if (!nextTrip) {
        setCurrentTrip(null);
        setIsLoading(false);
      }

      if (nextTrip?.id === selectedTripId) {
        setIsLoading(false);
      }

      return {
        didFindPreferredTrip: Boolean(preferredTrip && confirmedRecord),
        selectedTrip: nextTrip,
      };
    },
    [getBasePath, invalidateWorkspaceAccess, selectedTripId, supabase],
  );

  const deleteTrip = useCallback(async (tripId: string) => {
    if (!tripId) return;

    await deleteTripRecordWithCloudSync(supabase, tripId);
    await clearItineraryCoverOfflineCache(tripId);
    const nextTrips = await getTripMetas(supabase, getBasePath());
    const nextTrip = findDefaultTrip(nextTrips) ?? nextTrips[0];

    setTripOptions(nextTrips);
    setSelectedTripId(nextTrip?.id ?? "");
    setCurrentTrip(null);
    setCurrentScreen("itinerary");
    setActiveDay(1);
    setIsLoading(Boolean(nextTrip));
  }, [getBasePath, supabase]);

  const saveCurrentTripDetail = useCallback(
    async (
      nextTrip: TripDetail,
      scope: "checklist" | "other-info-folders",
    ): Promise<boolean> => {
      if (!selectedTripMeta) return false;
      if (!canWriteSelectedTripNow()) return false;

      tripLoadRevisionRef.current += 1;

      const record = createTripRecordFromDetail(
        selectedTripMeta,
        nextTrip,
        currentTripEditorEmails,
      );

      const contentPatch = scope === "checklist"
        ? { checklistData: nextTrip.content.checklistData ?? [] }
        : { otherInfoFolders: nextTrip.content.otherInfoFolders ?? [] };
      const didSync = await saveTripNonItineraryFieldsWithCloudSync(
        supabase,
        record,
        contentPatch,
      );
      const savedDetail = didSync
        ? readStoredTripRecords().find((item) => item.meta.id === record.meta.id)?.detail ?? record.detail
        : record.detail;
      setCurrentTrip(savedDetail);
      setIsLoading(false);

      if (didSync && currentTrip) {
        void scheduleItineraryCoverDeletion(
          supabase,
          record.meta.id,
          getUnusedItineraryCoverPaths(currentTrip, savedDetail),
        ).catch((error) => {
          console.warn("Failed to remove unused itinerary covers", error);
        });
      }

      return didSync;
    },
    [
      currentTripEditorEmails,
      canWriteSelectedTripNow,
      currentTrip,
      selectedTripMeta,
      supabase,
    ],
  );

  const saveCurrentTripDetailLocally = useCallback(
    (nextTrip: TripDetail) => {
      if (!selectedTripMeta) return null;
      if (!canWriteSelectedTripNow()) return null;

      tripLoadRevisionRef.current += 1;

      const record = createTripRecordFromDetail(
        selectedTripMeta,
        nextTrip,
        currentTripEditorEmails,
      );
      const currentStoredRecord = readStoredTripRecords().find(
        (item) => item.meta.id === record.meta.id,
      );
      // Other Info 採獨立同步時只更新本機 Trip 快取；必須保留最後成功
      // 的雲端版本，否則下一次行程儲存會拿本機時間做樂觀鎖比對而誤判衝突。
      saveTripRecord({
        ...record,
        cloudUpdatedAt:
          currentStoredRecord?.cloudUpdatedAt ?? currentStoredRecord?.updatedAt,
      });
      setCurrentTrip(record.detail);
      setIsLoading(false);
      return record;
    },
    [canWriteSelectedTripNow, currentTripEditorEmails, selectedTripMeta],
  );

  const recordWeatherShowWeatherMerge = (
    tripId: string,
    baseDaysData: Record<string, ItineraryItem[]>,
    localDaysData: Record<string, ItineraryItem[]>,
    latestDaysData: Record<string, ItineraryItem[]>,
    resolvedDaysData: Record<string, ItineraryItem[]>,
    operationRef?: string | null,
  ) => {
    if (!isRouteDiagnosticsActive()) return;
    const readValues = (daysData: Record<string, ItineraryItem[]>) => new Map(
      Object.values(daysData).flat().filter((item) => item.id).map((item) => [item.id!, item.showWeather === true]),
    );
    const base = readValues(baseDaysData);
    const local = readValues(localDaysData);
    const latest = readValues(latestDaysData);
    const resolved = readValues(resolvedDaysData);
    const ids = new Set([...base.keys(), ...local.keys(), ...latest.keys(), ...resolved.keys()]);
    for (const cardId of ids) {
      const basePresent = base.has(cardId);
      const localPresent = local.has(cardId);
      const latestPresent = latest.has(cardId);
      const resolvedPresent = resolved.has(cardId);
      const baseValue = base.get(cardId) ?? false;
      const localValue = local.get(cardId) ?? false;
      const latestValue = latest.get(cardId) ?? false;
      const resolvedValue = resolved.get(cardId) ?? false;
      const localChanged = localPresent !== basePresent || localValue !== baseValue;
      const latestChanged = latestPresent !== basePresent || latestValue !== baseValue;
      if (!localChanged && !latestChanged) continue;
      const conflict = localChanged && latestChanged && (localPresent !== latestPresent || localValue !== latestValue);
      const resolvedMatchesLocal = resolvedPresent === localPresent && resolvedValue === localValue;
      const resolvedMatchesLatest = resolvedPresent === latestPresent && resolvedValue === latestValue;
      const chosenSource = !resolvedPresent ? "unknown" : !localChanged ? "cloud" : !latestChanged ? "local" : !conflict ? "both" : resolvedMatchesLocal ? "local" : resolvedMatchesLatest ? "cloud" : "unknown";
      recordDiagnosticEvent({
        domain: "weather",
        event: "weather_show_weather_merge_resolved",
        refs: {
          operationRef: operationRef ?? undefined,
          tripRef: getRouteDiagnosticTripRef(tripId) ?? undefined,
          cardRef: getRouteDiagnosticCardRef(cardId) ?? undefined,
        },
        data: {
          source: "sync-merge",
          basePresent,
          localPresent,
          latestPresent,
          resolvedPresent,
          baseShowWeather: baseValue,
          localShowWeather: localValue,
          latestShowWeather: latestValue,
          resolvedShowWeather: resolvedValue,
          conflict,
          chosenSource,
          showWeather: resolvedValue,
          localChanged,
          latestChanged,
          reason: "remote_change_detected",
          result: resolvedMatchesLocal || resolvedMatchesLatest ? "matched" : "mismatch",
        },
      });
    }
  };

  const recordWeatherShowWeatherReadback = (
    tripId: string,
    expectedDaysData: Record<string, ItineraryItem[]>,
    readbackDaysData: Record<string, ItineraryItem[]> | null,
    readbackVersion?: number | null,
    operationRef?: string | null,
  ) => {
    if (!isRouteDiagnosticsActive() || !readbackDaysData) return;
    const expected = new Map(Object.values(expectedDaysData).flat().filter((item) => item.id).map((item) => [item.id!, item.showWeather === true]));
    const actual = new Map(Object.values(readbackDaysData).flat().filter((item) => item.id).map((item) => [item.id!, item.showWeather === true]));
    for (const [cardId, expectedValue] of expected) {
      const actualPresent = actual.has(cardId);
      const actualValue = actual.get(cardId);
      const readbackOutcome = !actualPresent ? "unknown" : expectedValue === actualValue ? "matched" : "mismatch";
      recordDiagnosticEvent({
        domain: "weather",
        event: "weather_show_weather_readback",
        refs: {
          operationRef: operationRef ?? undefined,
          tripRef: getRouteDiagnosticTripRef(tripId) ?? undefined,
          cardRef: getRouteDiagnosticCardRef(cardId) ?? undefined,
        },
        data: {
          source: "cloud-read",
          expectedPresent: true,
          actualPresent,
          expectedShowWeather: expectedValue,
          actualShowWeather: actualValue,
          showWeather: actualValue,
          readbackObserved: true,
          readbackMatched: actualPresent && expectedValue === actualValue,
          readbackOutcome,
          ...(readbackVersion !== undefined && readbackVersion !== null ? { version: readbackVersion } : {}),
          result: readbackOutcome,
        },
      });
    }
  };

  const saveItineraryTripDetail = useCallback(
    (nextTrip: TripDetail, editBaseDaysData?: Record<string, ItineraryItem[]>, saveOptions?: ItinerarySaveOptions): Promise<{ localSaved: boolean; cloudSynced: boolean }> => {
      const routeEstimateDiagnostics = [
        ...(saveOptions?.routeEstimateDiagnostics ?? []),
        ...(saveOptions?.routeEstimateDiagnostic ? [saveOptions.routeEstimateDiagnostic] : []),
      ];
      const markRouteEstimateContextIncomplete = (tripId: string, count: number) => {
        routeEstimateReadbackIncompleteTripsRef.current.add(tripId);
        if (!isRouteDiagnosticsActive()) return;
        recordDiagnosticEvent({
          domain: "route",
          event: "route_estimate_context_incomplete",
          refs: { tripRef: getRouteDiagnosticTripRef(tripId) ?? undefined },
          data: { source: "unknown", result: "unknown", reason: "other", comparable: false, resultCount: count },
        });
      };
      const rememberRouteEstimateReadbackContexts = () => {
        if (!routeEstimateDiagnostics.length || !isRouteDiagnosticsActive()) return;
        const now = Date.now();
        const incoming = routeEstimateDiagnostics.map((diagnostic) => ({
          tripId: nextTrip.id,
          estimateRef: diagnostic.estimateRef,
          revision: tripLoadRevisionRef.current,
          createdAt: now,
          diagnostic,
        }));
        const appended = appendRouteEstimateReadbackContexts(routeEstimateReadbackContextRef.current, incoming);
        routeEstimateReadbackContextRef.current = appended.contexts;
        const incompleteCounts = new Map<string, number>();
        for (const context of [...appended.expiredContexts, ...appended.rejectedContexts]) {
          incompleteCounts.set(context.tripId, (incompleteCounts.get(context.tripId) ?? 0) + 1);
        }
        for (const [tripId, count] of incompleteCounts) markRouteEstimateContextIncomplete(tripId, count);
      };
      const routeEstimateMatchesDaysData = (
        diagnostic: RouteEstimateDiagnostic,
        daysData: Record<string, ItineraryItem[]>,
      ) => {
        const items = Object.values(daysData).flat();
        const savedOrigin = items.find((item) => item.id === diagnostic.originCardId);
        const savedDestination = items.find((item) => item.id === diagnostic.destinationCardId);
        return compareRouteEstimatePersistence(
          {
            originCardRef: diagnostic.originCardRef,
            destinationCardRef: diagnostic.destinationCardRef,
            estimate: diagnostic.baselineEstimate,
          },
          {
            originCardRef: savedOrigin?.id ? getRouteDiagnosticCardRef(savedOrigin.id) : null,
            destinationCardRef: savedDestination?.id ? getRouteDiagnosticCardRef(savedDestination.id) : null,
            estimate: savedOrigin?.travelToNext,
          },
        );
      };
      const recordRouteEstimateSaveEvent = (
        event: string,
        data: Record<string, unknown>,
        identityDaysData?: Record<string, ItineraryItem[]>,
      ) => {
        if (!routeEstimateDiagnostics.length || !isRouteDiagnosticsActive()) return;
        for (const diagnostic of routeEstimateDiagnostics) {
          const equality = identityDaysData
            ? routeEstimateMatchesDaysData(diagnostic, identityDaysData)
            : undefined;
          const identityMatched = equality?.result === "matched";
          recordDiagnosticEvent({
            domain: "route",
            event,
            refs: {
              estimateRef: diagnostic.estimateRef,
              correlationId: diagnostic.correlationId ?? undefined,
              operationRef: diagnostic.operationRef ?? undefined,
              tripRef: getRouteDiagnosticTripRef(nextTrip.id) ?? undefined,
              cardRef: getRouteDiagnosticCardRef(diagnostic.originCardId) ?? undefined,
            },
            data: {
              source: diagnostic.source,
              mode: diagnostic.mode,
              ...data,
              ...(identityDaysData ? { identityMatched } : {}),
              ...(equality ? {
                readbackOutcome: equality.result,
                expiryValid: equality.expiryValid ?? undefined,
                originKeyMatches: equality.originKeyMatches ?? undefined,
                destinationKeyMatches: equality.destinationKeyMatches ?? undefined,
                departureTimeBasisMatches: equality.departureTimeBasisMatches ?? undefined,
              } : {}),
              ...(event === "route_estimate_save_readback"
                ? { readbackMatched: Boolean(identityMatched && data.daysDataMatchesDesired === true && data.versionAdvanced === true) }
                : {}),
            },
          });
        }
      };
      const existingSave = itinerarySavePromisesRef.current.get(nextTrip.id);
      recordRouteEstimateSaveEvent("route_estimate_save_started", {
        saveStage: "started",
        resultPresent: true,
        rpcMayBeInFlight: Boolean(existingSave),
      });
      const save = tryRunWithItineraryTripWriteCoordinator(nextTrip.id, async (): Promise<{ localSaved: boolean; cloudSynced: boolean }> => {
        if (existingSave) {
          recordRouteEstimateSaveEvent("route_estimate_save_wait_existing", {
            saveStage: "preflight",
            rpcMayBeInFlight: true,
            resultPresent: true,
          });
          await existingSave;
          const latestState = readItinerarySyncState(nextTrip.id);
          if (saveOptions?.sourcePendingRevision && isStalePendingAutosyncRevision(latestState, saveOptions.sourcePendingRevision)) {
            return { localSaved: true, cloudSynced: latestState?.status === "synced" };
          }
          if (!editBaseDaysData && isStaleQueuedItinerarySave(latestState, nextTrip.content.daysData)) {
            return { localSaved: true, cloudSynced: false };
          }
        }
        if (!selectedTripMeta || selectedTripMeta.id !== nextTrip.id) {
          recordRouteEstimateSaveEvent("route_estimate_save_rejected", { saveStage: "preflight", result: "not_found", reason: "selected_trip_mismatch" });
          throw new Error("目前選取的行程尚未完成載入，請重新載入行程後再保存交通方式。");
        }
        if (!canWriteSelectedTripNow()) {
          recordRouteEstimateSaveEvent("route_estimate_save_rejected", { saveStage: "preflight", result: "failed", reason: "permission_denied" });
          throw new Error("目前帳號沒有這趟行程的寫入權限，請重新確認行程管理權限。");
        }
        if (!currentTrip || currentTrip.id !== nextTrip.id) {
          recordRouteEstimateSaveEvent("route_estimate_save_rejected", { saveStage: "preflight", result: "not_found", reason: "current_trip_mismatch" });
          throw new Error("目前行程資料尚未同步完成，請重新載入行程後再保存交通方式。");
        }

        const tripId = nextTrip.id;
        const storedRecord = readStoredTripRecords().find((item) => item.meta.id === tripId);
        if (!storedRecord) {
          throw new Error("找不到本機旅程快取，無法安全保存每日卡片；請重新載入旅程後再試。");
        }

        const currentState = readItinerarySyncState(tripId);
        if (currentState?.recoveryError) throw new Error(currentState.lastError ?? "Pending recovery error；原始資料已保護。");
        if (
          saveOptions?.sourcePendingRevision &&
          (currentState?.editorOwned === true || editorFailedPendingRevisionsRef.current.get(tripId) === saveOptions.sourcePendingRevision)
        ) {
          return { localSaved: true, cloudSynced: false };
        }
        if (saveOptions?.sourcePendingRevision && isStalePendingAutosyncRevision(currentState, saveOptions.sourcePendingRevision)) {
          return { localSaved: true, cloudSynced: currentState?.status === "synced" };
        }
        if (currentState?.status === "conflict") {
          throw new Error("這趟行程仍有尚未處理的卡片衝突；請先完成衝突處理，再繼續修改。");
        }

        const latestLocalDaysData = currentState?.status === "pending"
          ? currentState.pendingDaysData
          : storedRecord.detail.content.daysData;
        let saveDaysData = nextTrip.content.daysData;
        if (saveOptions?.mutateLatestTrip) {
          const latestLocalTrip: TripDetail = {
            ...storedRecord.detail,
            content: { ...storedRecord.detail.content, daysData: latestLocalDaysData },
          };
          const mutatedDaysData = saveOptions.mutateLatestTrip(latestLocalTrip);
          if (!mutatedDaysData) {
            return { localSaved: true, cloudSynced: currentState?.status === "synced" };
          }
          saveDaysData = mutatedDaysData;
        } else if (editBaseDaysData && !sameItineraryDaysData(editBaseDaysData, latestLocalDaysData)) {
          const rebased = mergeItineraryDaysData(editBaseDaysData, saveDaysData, latestLocalDaysData);
          if (rebased.status === "conflict") {
            const conflictDetails = rebased.conflicts
              .map((conflict) => `${conflict.cardId ?? `Day ${conflict.dayKey ?? "?"}`}: ${conflict.fields.join("、")}`)
              .join("；");
            throw new Error(`本次修改與較新的本機行程資料發生衝突（${conflictDetails}）；較新資料已保留，請重新確認後再保存。`);
          }
          recordWeatherShowWeatherMerge(tripId, editBaseDaysData, saveDaysData, latestLocalDaysData, rebased.daysData, saveOptions?.operationRef);
          saveDaysData = rebased.daysData;
        }
        if (saveOptions?.recalculateRouteSegments) {
          const recalculated = await saveOptions.recalculateRouteSegments(saveDaysData);
          saveDaysData = recalculated.daysData;
          routeEstimateDiagnostics.push(...recalculated.routeEstimateDiagnostics);
        }
        recordRouteEstimateSaveEvent("route_estimate_save_payload_prepared", {
          saveStage: "payload_prepared",
          resultPresent: true,
        }, saveDaysData);
        if (shouldSkipDuplicateItinerarySave(currentState, saveDaysData, Boolean(existingSave))) {
          return { localSaved: true, cloudSynced: currentState?.status === "synced" };
        }
        const baseDaysData = currentState?.status === "pending"
          ? currentState.baseDaysData
          : storedRecord.detail.content.daysData;
        const pendingState = createPendingItinerarySyncState(
          tripId,
          currentState?.baseCloudUpdatedAt ?? storedRecord.cloudUpdatedAt ?? storedRecord.updatedAt,
          baseDaysData,
          saveDaysData,
          currentState,
        );
        const localRecord = createTripRecordFromDetail(
          selectedTripMeta,
          {
            ...storedRecord.detail,
            content: {
              ...storedRecord.detail.content,
              daysData: saveDaysData,
            },
          },
          currentTripEditorEmails,
        );

        // 編輯入口已持有 Lease 時直接沿用；無既有 Lease 的線上背景保存先取得暫時 Lease。
        const ownsExistingLease =
          isManagedItineraryTripLeaseActive(tripId) ||
          isLocallyHeldTripEditorLease(tripId);
        let leaseAcquired = false;
        if (navigator.onLine && !ownsExistingLease) {
          const lease = await claimItineraryCardEditLease(supabase, tripId, "__trip__");
          leaseAcquired = lease.acquired && lease.ownerClientId === ITINERARY_EDIT_CLIENT_ID;
          if (!leaseAcquired) {
            // Claim 被拒絕時不重寫 shared Trip／Pending；既有 Pending 仍保留。
            if (currentState?.status === "pending") {
              return { localSaved: true, cloudSynced: false };
            }
            throw new Error("目前另一個裝置持有旅程編輯權；本次保存未寫入本機資料。");
          }
        }

        // 先取得必要的保存權，再更新本機正式資料及 Pending；任一步驟失敗都回復原始本機紀錄。
        try {
          saveTripRecord({
            ...localRecord,
            cloudUpdatedAt: storedRecord.cloudUpdatedAt ?? storedRecord.updatedAt,
          });
          writeItinerarySyncState(pendingState);
          recordRouteEstimateSaveEvent("route_estimate_save_local_result", {
            saveStage: "local_save",
            localSaved: true,
            result: "success",
          }, saveDaysData);
        } catch (error) {
          recordRouteEstimateSaveEvent("route_estimate_save_local_result", {
            saveStage: "local_save",
            localSaved: false,
            result: "failed",
          });
          try {
            saveTripRecord(storedRecord);
          } catch {
            // 保留原始保存錯誤；不得將失敗回報成保存成功。
          }
          if (
            leaseAcquired &&
            !isManagedItineraryTripLeaseActive(tripId) &&
            !isLocallyHeldTripEditorLease(tripId)
          ) {
            try { await releaseItineraryCardEditLease(supabase, tripId, "__trip__"); }
            catch (releaseError) { console.warn("Trip edit lease release failed after local save error", releaseError); }
          }
          throw error;
        }
        refreshItinerarySyncState(tripId);
        setCurrentTrip(localRecord.detail);
        setIsLoading(false);
        tripLoadRevisionRef.current += 1;

        if (!navigator.onLine) {
          if (
            leaseAcquired &&
            !isManagedItineraryTripLeaseActive(tripId) &&
            !isLocallyHeldTripEditorLease(tripId)
          ) {
            try { await releaseItineraryCardEditLease(supabase, tripId, "__trip__"); }
            catch (releaseError) { console.warn("Trip edit lease release failed after connection loss", releaseError); }
          }
          recordRouteEstimateSaveEvent("route_estimate_save_cloud_result", {
            saveStage: "cloud_save",
            localSaved: true,
            cloudSynced: false,
            result: "not_run",
          });
          return { localSaved: true, cloudSynced: false };
        }

        try {
          const cloudVersion = await readItineraryCloudVersion(supabase, tripId);
          const cloudRecord = await getCloudTripRecord(supabase, tripId);
          if (!cloudRecord) {
            throw new Error("無法確認雲端旅程是否存在；本機卡片修改已保留。");
          }
          const currentPending = readItinerarySyncState(tripId);
          if (!currentPending || currentPending.revision !== pendingState.revision) {
            throw new Error("卡片資料已再次修改，請重新同步最新版本。");
          }
          const reconciliation = reconcilePendingItinerarySyncState(
            currentPending,
            cloudRecord.detail.content.daysData,
            cloudRecord.updatedAt,
            cloudVersion.version,
          );
          const reconciledState = reconciliation.state;
          const latestBeforeReconcileWrite = readItinerarySyncState(tripId);
          if (latestBeforeReconcileWrite?.revision !== currentPending.revision) {
            throw new Error("卡片資料已再次修改；本次雲端校正不會覆蓋較新的本機狀態。");
          }
          writeItinerarySyncState(reconciledState);
          refreshItinerarySyncState(tripId);
          if (reconciliation.status === "conflict") {
            setCurrentTrip((current) => current?.id === tripId
              ? { ...current, content: { ...current.content, daysData: reconciledState.pendingDaysData } }
              : current);
            throw new Error("偵測到每日行程卡片衝突；本機修改已保留，請先處理衝突。");
          }
          const pendingLocalRecord = readStoredTripRecords().find((item) => item.meta.id === tripId);
          if (pendingLocalRecord) {
            saveTripRecord({
              ...pendingLocalRecord,
              meta: cloudRecord.meta,
              detail: {
                ...pendingLocalRecord.detail,
                content: {
                  ...pendingLocalRecord.detail.content,
                  daysData: reconciledState.pendingDaysData,
                },
              },
              cloudUpdatedAt: storedRecord.cloudUpdatedAt ?? storedRecord.updatedAt,
            });
          }
          setCurrentTrip((current) => current?.id === tripId
            ? { ...current, content: { ...current.content, daysData: reconciledState.pendingDaysData } }
            : current);
          if (reconciliation.status === "already-synced") {
            const latestPending = readItinerarySyncState(tripId);
            if (latestPending?.revision !== currentPending.revision) {
              throw new Error("卡片資料已再次修改，雲端確認結果未套用；本機修改已保留。");
            }
            const confirmedRecord = readStoredTripRecords().find((item) => item.meta.id === tripId);
            if (confirmedRecord) {
              saveTripRecord({
                ...confirmedRecord,
                meta: cloudRecord.meta,
                detail: {
                  ...confirmedRecord.detail,
                  content: {
                    ...confirmedRecord.detail.content,
                    daysData: cloudRecord.detail.content.daysData,
                  },
                },
                updatedAt: cloudRecord.updatedAt,
                cloudUpdatedAt: cloudRecord.updatedAt,
              });
            }
            refreshItinerarySyncState(tripId);
            setCurrentTrip((current) => current?.id === tripId
              ? { ...current, content: { ...current.content, daysData: cloudRecord.detail.content.daysData } }
              : current);
            try {
              const previousDetail: TripDetail = {
                ...storedRecord.detail,
                content: {
                  ...storedRecord.detail.content,
                  daysData: storedRecord.detail.content.daysData,
                },
              };
              const confirmedDetail: TripDetail = {
                ...cloudRecord.detail,
                content: {
                  ...cloudRecord.detail.content,
                  tripCoverPhoto: storedRecord.detail.content.tripCoverPhoto,
                },
              };
              await scheduleItineraryCoverDeletion(
                supabase,
                tripId,
                getUnusedItineraryCoverPaths(previousDetail, confirmedDetail),
              );
            } catch (cleanupError) {
              console.warn("Failed to remove unused itinerary covers after confirmed card save", cleanupError);
            }
            recordRouteEstimateSaveEvent("route_estimate_save_cloud_result", {
              saveStage: "cloud_save",
              localSaved: true,
              cloudSynced: true,
              result: "success",
              readbackObserved: false,
            });
            return { localSaved: true, cloudSynced: true };
          }

          const latestStored = readStoredTripRecords().find((item) => item.meta.id === tripId);
          if (!latestStored) throw new Error("找不到本機旅程快取；卡片待同步狀態已保留。");
          const mergedRecord = {
            ...latestStored,
            meta: cloudRecord.meta,
            detail: {
              ...latestStored.detail,
              content: {
                ...latestStored.detail.content,
                daysData: reconciledState.pendingDaysData,
              },
            },
            editorEmails: latestStored.editorEmails,
            updatedAt: new Date().toISOString(),
            cloudUpdatedAt: cloudRecord.updatedAt,
          };
          if (reconciledState.baseCloudVersion === null) throw new Error("缺少可信 itinerary version baseline；待同步資料已保留。");
          let savedVersion;
          try {
            savedVersion = await saveItineraryDaysDataCloud(supabase, tripId, reconciledState.baseCloudVersion, reconciledState.pendingDaysData, {
              ...(routeEstimateDiagnostics[0]?.operationRef ? { operationRef: routeEstimateDiagnostics[0].operationRef } : {}),
            });
          } catch (saveError) {
            // A lost response is resolved by readback, never by replaying the same RPC.
            const readbackVersion = await readItineraryCloudVersion(supabase, tripId);
            const readbackTrip = await getCloudTripRecord(supabase, tripId);
            recordWeatherShowWeatherReadback(tripId, reconciledState.pendingDaysData, readbackTrip?.detail.content.daysData ?? null, readbackVersion.version, saveOptions?.operationRef);
            const readbackDaysDataMatches = Boolean(readbackTrip && sameItineraryDaysData(readbackTrip.detail.content.daysData, reconciledState.pendingDaysData));
            recordRouteEstimateSaveEvent("route_estimate_save_readback", {
              saveStage: "readback",
              readbackObserved: Boolean(readbackTrip),
              daysDataMatchesDesired: readbackDaysDataMatches,
              versionAdvanced: readbackVersion.version > reconciledState.baseCloudVersion,
            }, readbackTrip?.detail.content.daysData);
            if (readbackTrip && readbackVersion.version > reconciledState.baseCloudVersion &&
              readbackDaysDataMatches) {
              savedVersion = readbackVersion;
            } else if (saveError instanceof ItineraryCasConflictError && readbackTrip) {
              const freshReconciliation = reconcilePendingItinerarySyncState(
                reconciledState, readbackTrip.detail.content.daysData, readbackTrip.updatedAt, readbackVersion.version,
              );
              writeItinerarySyncState(freshReconciliation.state);
              refreshItinerarySyncState(tripId);
              setCurrentTrip((current) => current?.id === tripId ? { ...current, content: { ...current.content, daysData: freshReconciliation.state.pendingDaysData } } : current);
              throw new Error("CAS競爭：已重新校正並保留最新待同步資料，請再次確認後保存。", { cause: saveError });
            } else {
              throw saveError;
            }
          }
          const latestState = readItinerarySyncState(tripId);
          if (latestState?.revision !== reconciledState.revision) throw new Error("保存期間本機 Pending 已變更，確認結果不會清除新資料。");
          writeItinerarySyncState(createSyncedItineraryState(tripId, savedVersion.updatedAt || cloudRecord.updatedAt, reconciledState.pendingDaysData, savedVersion.version));
          const syncedRecord = readStoredTripRecords().find((item) => item.meta.id === tripId);
          if (syncedRecord) saveTripRecord({ ...syncedRecord, cloudUpdatedAt: savedVersion.updatedAt || syncedRecord.cloudUpdatedAt });
          refreshItinerarySyncState(tripId);
          const savedTrip = readStoredTripRecords().find((item) => item.meta.id === tripId)?.detail ?? mergedRecord.detail;
          setCurrentTrip((current) => current?.id === tripId ? savedTrip : current);
          try {
            const previousDetail: TripDetail = {
              ...storedRecord.detail,
              content: {
                ...storedRecord.detail.content,
                daysData: storedRecord.detail.content.daysData,
              },
            };
            const confirmedDetail: TripDetail = {
              ...savedTrip,
              content: {
                ...savedTrip.content,
                tripCoverPhoto: storedRecord.detail.content.tripCoverPhoto,
              },
            };
            await scheduleItineraryCoverDeletion(
              supabase,
              tripId,
              getUnusedItineraryCoverPaths(previousDetail, confirmedDetail),
            );
          } catch (cleanupError) {
            console.warn("Failed to remove unused itinerary covers after confirmed card save", cleanupError);
          }
          recordRouteEstimateSaveEvent("route_estimate_save_cloud_result", {
            saveStage: "cloud_save",
            localSaved: true,
            cloudSynced: true,
            result: "success",
            readbackObserved: false,
          });
          return { localSaved: true, cloudSynced: true };
        } catch (error) {
          const latestState = readItinerarySyncState(tripId);
          if (latestState?.status === "pending") {
            writeItinerarySyncState({
              ...latestState,
              lastError: error instanceof Error ? error.message : String(error),
            });
            refreshItinerarySyncState(tripId);
          }
          if (latestState?.status === "conflict" || error instanceof TripVersionConflictError) {
            recordRouteEstimateSaveEvent("route_estimate_save_cloud_result", {
              saveStage: "cloud_save",
              localSaved: true,
              cloudSynced: false,
              result: "conflict",
            });
            throw error;
          }
          recordRouteEstimateSaveEvent("route_estimate_save_cloud_result", {
            saveStage: "cloud_save",
            localSaved: true,
            cloudSynced: false,
            result: "failed",
          });
          return { localSaved: true, cloudSynced: false };
        } finally {
          if (
            leaseAcquired &&
            !isManagedItineraryTripLeaseActive(tripId) &&
            !isLocallyHeldTripEditorLease(tripId)
          ) {
            try { await releaseItineraryCardEditLease(supabase, tripId, "__trip__"); }
            catch (releaseError) { console.warn("Trip edit lease release failed; lease will expire", releaseError); }
          }
        }
      });

      const saveWithContext = save.then((outcome) => {
        if (!outcome.acquired) {
          throw new Error("另一筆行程保存作業仍在進行中；本次交通方式尚未保存，請稍後再試。");
        }
        if (outcome.result.localSaved) rememberRouteEstimateReadbackContexts();
        return outcome.result;
      }, (error) => {
        const syncState = readItinerarySyncState(nextTrip.id);
        if (syncState?.status === "pending" || syncState?.status === "conflict") rememberRouteEstimateReadbackContexts();
        throw error;
      });
      itinerarySavePromisesRef.current.set(nextTrip.id, saveWithContext);
      const clearSaveLock = () => {
        if (itinerarySavePromisesRef.current.get(nextTrip.id) === saveWithContext) {
          itinerarySavePromisesRef.current.delete(nextTrip.id);
        }
      };
      void saveWithContext.then(clearSaveLock, clearSaveLock);
      return saveWithContext;
    },
    [
      canWriteSelectedTripNow,
      currentTrip,
      currentTripEditorEmails,
      selectedTripMeta,
      supabase,
      refreshItinerarySyncState,
    ],
  );

  const recordItineraryResolutionChoice = useCallback((
    choice: Parameters<typeof saveItineraryResolutionChoice>[1],
  ): void => {
    if (!selectedTripId || !canWriteSelectedTripNow()) {
      throw new Error("目前沒有每日行程修改權限。");
    }
    const currentState = readItinerarySyncState(selectedTripId);
    if (currentState?.recoveryError) throw new Error(currentState.lastError ?? "Pending recovery error；原始資料已保護。");
    if (currentState?.status !== "conflict") {
      throw new Error("目前沒有待處理的行程衝突。");
    }
    if (!currentState.conflicts?.some((item) => item.id === choice.conflictId)) {
      throw new Error("找不到這筆衝突，請重新整理衝突清單。");
    }
    writeItinerarySyncState(saveItineraryResolutionChoice(currentState, choice));
    refreshItinerarySyncState(selectedTripId);
  }, [canWriteSelectedTripNow, refreshItinerarySyncState, selectedTripId]);

  const applyItineraryResolution = useCallback(async (): Promise<boolean> => {
    if (!selectedTripId || !selectedTripMeta || !canWriteSelectedTripNow()) return false;
    const tripId = selectedTripId;
    const state = readItinerarySyncState(tripId);
    if (state?.recoveryError) throw new Error(state.lastError ?? "Pending recovery error；原始資料已保護。");
    if (state?.status !== "conflict") throw new Error("目前沒有待處理的行程衝突。");

    const prepared = applyItineraryResolutionChoices(state);
    if (prepared.unresolved.length) {
      throw new Error(`還有 ${prepared.unresolved.length} 筆衝突尚未選擇處理方式。`);
    }
    const recoveryOperationRef = createRouteDiagnosticOperationRef();
    const recoveryStartedAt = Date.now();
    const recoveryStatusRef: { current: string } = { current: state.status };
    const recordPendingRecoveryEvent = (event: string, data: Record<string, unknown>) => {
      if (!recoveryOperationRef || !isRouteDiagnosticsActive()) return;
      recordDiagnosticEvent({
        domain: "trip_editor", event: `trip_editor.${event}`,
        refs: { operationRef: recoveryOperationRef, tripRef: getRouteDiagnosticTripRef(tripId) ?? undefined },
        data: { source: "trip-editor", stage: "pending", ...data },
      });
    };
    recordPendingRecoveryEvent("pending.recovery_started", { trigger: "conflict_resolution", statusBefore: state.status, localRevision: state.revision });
    const recordPendingRecoveryCheckpoint = (nextStatus: string, sourceRevisionMatches: boolean, result: string) => {
      recoveryStatusRef.current = nextStatus;
      recordPendingRecoveryEvent("pending.recovery_checkpoint", {
        trigger: "conflict_resolution", statusBefore: state.status, statusAfter: nextStatus,
        sourceRevisionMatches, recoveryError: false, result,
      });
    };
    const finishRecovery = (statusAfter: string, result: string, recoveryError: boolean, sourceRevisionMatches: boolean) => {
      recordPendingRecoveryEvent("pending.recovery_result", {
        trigger: "conflict_resolution", statusBefore: recoveryStatusRef.current, statusAfter,
        sourceRevisionMatches, recoveryError, result, durationMs: Date.now() - recoveryStartedAt,
      });
    };
    // 決策已先持久化；離線可完成預選，但不得宣告同步成功。
    if (!navigator.onLine) {
      finishRecovery(state.status, "not_run", false, true);
      return false;
    }
    const ownsExistingLease =
      isManagedItineraryTripLeaseActive(tripId) ||
      isLocallyHeldTripEditorLease(tripId);
    let leaseAcquired = false;
    if (!ownsExistingLease) {
      try {
        const lease = await claimItineraryCardEditLease(supabase, tripId, "__trip__");
        if (!lease.acquired || lease.ownerClientId !== ITINERARY_EDIT_CLIENT_ID) {
          throw new Error("目前另一個裝置持有旅程編輯權；原衝突資料保留。");
        }
        leaseAcquired = true;
      } catch {
        finishRecovery(state.status, "failed", true, readItinerarySyncState(tripId)?.revision === state.revision);
        throw new Error("目前另一個裝置持有旅程編輯權；原衝突資料保留。");
      }
    }
    try {
    const cloudVersion = await readItineraryCloudVersion(supabase, tripId);
    const cloudRecord = await getCloudTripRecord(supabase, tripId);
    if (!cloudRecord) throw new Error("無法確認雲端旅程狀態；原衝突資料仍保留。");
    const latestState = readItinerarySyncState(tripId);
    if (!latestState || latestState.revision !== state.revision) {
      throw new Error("衝突處理期間資料已再次變更，請重新檢視後再套用。");
    }

    const cloudSnapshotChanged =
      latestState.conflictCloudVersion !== cloudVersion.version ||
      !sameItineraryDaysData(
        latestState.conflictCloudDaysData ?? {},
        cloudRecord.detail.content.daysData,
      );
    if (cloudSnapshotChanged) {
      const refreshedReconciliation = reconcilePendingItinerarySyncState(
        latestState,
        cloudRecord.detail.content.daysData,
        cloudRecord.updatedAt,
        cloudVersion.version,
      );
      writeItinerarySyncState({
        ...refreshedReconciliation.state,
        // 舊選擇僅適用於使用者當時檢視的完整快照；只要雲端有任何更新就要求重新確認。
        resolutionChoices: [],
        lastError: "雲端資料在衝突確認後又有變更；所有選擇已重設，請檢視最新版本。",
      });
      recordPendingRecoveryCheckpoint(refreshedReconciliation.state.status, readItinerarySyncState(tripId)?.revision === state.revision, "cloud_snapshot_changed");
      refreshItinerarySyncState(tripId);
      setCurrentTrip((current) => current?.id === tripId
        ? { ...current, content: { ...current.content, daysData: refreshedReconciliation.state.pendingDaysData } }
        : current);
      throw new Error("雲端已有新的行程變更，原選擇已重設；請重新確認衝突。");
    }

    const latestMerge = reconcilePendingItinerarySyncState(
      latestState,
      cloudRecord.detail.content.daysData,
      cloudRecord.updatedAt,
      cloudVersion.version,
    );
    if (latestMerge.status !== "conflict") {
      writeItinerarySyncState({
        ...latestMerge.state,
        lastError: "最新版本未能重建原衝突，請重新檢視行程。",
      });
      recordPendingRecoveryCheckpoint(latestMerge.state.status, readItinerarySyncState(tripId)?.revision === state.revision, "conflict_rebuilt_as_non_conflict");
      refreshItinerarySyncState(tripId);
      throw new Error("衝突狀態已改變，請重新檢視行程後再試。");
    }

    const resolved = applyItineraryResolutionChoices({
      ...latestMerge.state,
      pendingDaysData: latestMerge.state.pendingDaysData,
      resolutionChoices: state.resolutionChoices,
    });
    if (resolved.unresolved.length) throw new Error("仍有未完成的衝突選擇。");

    const latestStored = readStoredTripRecords().find((item) => item.meta.id === tripId);
    if (!latestStored) throw new Error("找不到本機旅程快取；衝突資料仍保留。");
    // Resolution uses the sole Save RPC and trusted version CAS.
    let resolvedSaved;
    try {
      resolvedSaved = await saveItineraryDaysDataCloud(supabase, tripId, cloudVersion.version, resolved.daysData);
    } catch (saveError) {
      const outcomeCloud = await getCloudTripRecord(supabase, tripId);
      const outcomeVersion = await readItineraryCloudVersion(supabase, tripId);
      if (!outcomeCloud || outcomeVersion.version <= cloudVersion.version || !sameItineraryDaysData(outcomeCloud.detail.content.daysData, resolved.daysData)) {
        throw saveError;
      }
      resolvedSaved = outcomeVersion;
    }
    const savedDaysData = resolved.daysData;
    const confirmedCloud = await getCloudTripRecord(supabase, tripId);
    const confirmedVersion = await readItineraryCloudVersion(supabase, tripId);
    if (!confirmedCloud || confirmedVersion.version !== resolvedSaved.version || !sameItineraryDaysData(confirmedCloud.detail.content.daysData, savedDaysData)) {
      const latestAfterRead = readItinerarySyncState(tripId);
      if (latestAfterRead?.status === "conflict") {
        writeItinerarySyncState({
          ...latestAfterRead,
          lastError: "雲端回讀未確認衝突解決結果；本機選擇與版本已保留。",
        });
        refreshItinerarySyncState(tripId);
      }
      throw new Error("雲端回讀尚未確認，已保留本機處理結果但不宣告同步完成。");
    }

    const latestAfterRead = readItinerarySyncState(tripId);
    if (latestAfterRead?.revision !== latestState.revision) {
      throw new Error("衝突處理期間本機選擇已變更，雲端結果不會清除新的本機狀態；請重新確認。");
    }

    saveTripRecord({
      ...latestStored,
      meta: confirmedCloud.meta,
      detail: { ...latestStored.detail, content: { ...latestStored.detail.content, daysData: savedDaysData } },
      updatedAt: confirmedCloud.updatedAt,
      cloudUpdatedAt: confirmedCloud.updatedAt,
    });
    writeItinerarySyncState(createSyncedItineraryState(tripId, confirmedCloud.updatedAt, savedDaysData, confirmedVersion.version));
    refreshItinerarySyncState(tripId);
    setCurrentTrip((current) => current?.id === tripId
      ? { ...current, content: { ...current.content, daysData: savedDaysData } }
      : current);
    recoveryStatusRef.current = "synced";
    finishRecovery("synced", "success", false, true);
    return true;
    } catch (error) {
      const latestRecoveryState = readItinerarySyncState(tripId);
      finishRecovery(
        latestRecoveryState?.status ?? "unknown",
        "failed",
        true,
        latestRecoveryState?.revision === state.revision,
      );
      throw error;
    } finally {
      if (
        leaseAcquired &&
        !isManagedItineraryTripLeaseActive(tripId) &&
        !isLocallyHeldTripEditorLease(tripId)
      ) {
        try { await releaseItineraryCardEditLease(supabase, tripId, "__trip__"); }
        catch (releaseError) { console.warn("Trip edit lease release failed after conflict resolution", releaseError); }
      }
    }
  }, [canWriteSelectedTripNow, refreshItinerarySyncState, selectedTripId, selectedTripMeta, supabase]);

  useEffect(() => {
    if (
      !isSessionReady ||
      !isOnline ||
      !selectedTripId ||
      !currentTrip ||
      currentTrip.id !== selectedTripId ||
      !canWriteSelectedTripNow()
    ) return;

    const syncState = readItinerarySyncState(selectedTripId);
    if (syncState?.status !== "pending") return;
    const pendingTrip: TripDetail = {
      ...currentTrip,
      content: {
        ...currentTrip.content,
        daysData: syncState.pendingDaysData,
      },
    };
    void saveItineraryTripDetail(pendingTrip, undefined, { sourcePendingRevision: syncState.revision }).catch((error) => {
      console.warn("每日行程卡片待同步資料仍保留於本機；自動同步未完成。", error);
    });
  }, [
    canWriteSelectedTripNow,
    currentTrip,
    isOnline,
    isSessionReady,
    saveItineraryTripDetail,
    selectedTripId,
  ]);

  const waitForPendingItinerarySaves = useCallback(async (): Promise<void> => {
    await Promise.allSettled(Array.from(itinerarySavePromisesRef.current.values()));
  }, []);

  const reloadCurrentTrip = useCallback(async (preferCloud = false) => {
    if (!selectedTripId || !navigator.onLine) return;

    const loadRevision = ++tripLoadRevisionRef.current;
    const isStaticSeed = isStaticSeedTripId(selectedTripId);
    const shouldPreferCloud = preferCloud && !isStaticSeed;
    const cloudSnapshot = shouldPreferCloud
      ? await getCloudTripRecord(supabase, selectedTripId)
      : null;
    if (shouldPreferCloud && !cloudSnapshot) {
      throw new Error("目前旅程已不存在，請重新載入旅程清單。");
    }

    const nextTrip = await getTripDetail(
      supabase,
      getBasePath(),
      selectedTripId,
      selectedTripMeta ?? undefined,
      cloudSnapshot ? [cloudSnapshot] : undefined,
      shouldPreferCloud,
    );
    if (nextTrip && tripLoadRevisionRef.current === loadRevision) {
      if (cloudSnapshot && currentTrip?.id === selectedTripId) {
        recordWeatherShowWeatherReadback(selectedTripId, currentTrip.content.daysData, nextTrip.content.daysData);
      }
      if (cloudSnapshot && isRouteDiagnosticsActive()) {
        const consumedContexts = consumeRouteEstimateReadbackContexts(routeEstimateReadbackContextRef.current, {
          tripId: selectedTripId,
          revision: loadRevision,
          cloudSnapshotAvailable: true,
        });
        routeEstimateReadbackContextRef.current = consumedContexts.contexts;
        for (const expiredContext of consumedContexts.expiredContexts) {
          routeEstimateReadbackIncompleteTripsRef.current.add(expiredContext.tripId);
          recordDiagnosticEvent({
            domain: "route",
            event: "route_estimate_context_incomplete",
            refs: { tripRef: getRouteDiagnosticTripRef(expiredContext.tripId) ?? undefined },
            data: { source: "cloud-read", result: "unknown", reason: "other", comparable: false, resultCount: 1 },
          });
        }
        const hydratedItems = Object.values(nextTrip.content.daysData).flat();
        for (const context of consumedContexts.consumed) {
          const diagnostic = context.diagnostic;
          const hydratedOrigin = hydratedItems.find((item) => item.id === diagnostic.originCardId);
          const hydratedDestination = hydratedItems.find((item) => item.id === diagnostic.destinationCardId);
          const equality = compareRouteEstimatePersistence(
            {
              originCardRef: diagnostic.originCardRef,
              destinationCardRef: diagnostic.destinationCardRef,
              estimate: diagnostic.baselineEstimate,
            },
            {
              originCardRef: hydratedOrigin?.id ? getRouteDiagnosticCardRef(hydratedOrigin.id) : null,
              destinationCardRef: hydratedDestination?.id ? getRouteDiagnosticCardRef(hydratedDestination.id) : null,
              estimate: hydratedOrigin?.travelToNext,
            },
          );
          recordDiagnosticEvent({
            domain: "route",
            event: "route_estimate_hydration_observed",
            refs: {
              estimateRef: diagnostic.estimateRef,
              correlationId: diagnostic.correlationId ?? undefined,
              operationRef: diagnostic.operationRef ?? undefined,
              tripRef: getRouteDiagnosticTripRef(selectedTripId) ?? undefined,
              cardRef: getRouteDiagnosticCardRef(diagnostic.originCardId) ?? undefined,
            },
            data: {
              source: "cloud-read",
              mode: diagnostic.mode,
              saveStage: "hydration",
              readbackObserved: true,
              readbackMatched: equality.result === "matched",
              readbackOutcome: equality.result,
              comparable: equality.result !== "unknown",
              result: equality.result,
              expiryValid: equality.expiryValid ?? undefined,
              originKeyMatches: equality.originKeyMatches ?? undefined,
              destinationKeyMatches: equality.destinationKeyMatches ?? undefined,
              departureTimeBasisMatches: equality.departureTimeBasisMatches ?? undefined,
            },
          });
        }
        if (routeEstimateReadbackIncompleteTripsRef.current.has(selectedTripId)) {
          recordDiagnosticEvent({
            domain: "route",
            event: "route_estimate_context_coverage",
            refs: { tripRef: getRouteDiagnosticTripRef(selectedTripId) ?? undefined },
            data: { source: "cloud-read", result: "unknown", readbackOutcome: "unknown", reason: "other", comparable: false },
          });
          routeEstimateReadbackIncompleteTripsRef.current.delete(selectedTripId);
        }
      }
      setCurrentTrip(nextTrip);
      if (cloudSnapshot) {
        setTripOptions((current) =>
          current.map((trip) =>
            trip.id === cloudSnapshot.meta.id ? cloudSnapshot.meta : trip,
          ),
        );
      }
    }
  }, [currentTrip, getBasePath, selectedTripId, selectedTripMeta, supabase]);

  return {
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
    selectedTripMeta,
    currentMembers,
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
    waitForPendingItinerarySaves,
    saveCurrentTripDetailLocally,
    reloadCurrentTrip,
    reconcileTripWorkspace,
    itinerarySyncState,
    recordItineraryResolutionChoice,
    applyItineraryResolution,
    currentTripEditorEmails,
    superAdminEmails,
    defaultParticipantProfiles,
    refreshDefaultParticipantProfiles,
    invalidateWorkspaceAccess,
  };
}
