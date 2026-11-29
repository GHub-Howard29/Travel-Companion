import React, { useEffect, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import useTripWorkspace from "../src/hooks/useTripWorkspace";
import { saveItineraryWithRevisionNotice } from "../src/utils/itinerarySaveGate";
import { disableWeatherForMatchingTargets } from "../src/services/itinerarySync";
import type { TripDetail, ItineraryItem } from "../src/types";

type Snapshot = Record<string, Array<{ id: string; time: string; title: string; type: string; typeColor: string; desc: string; location: string; showWeather?: boolean; place?: { placeId: string; name?: string } }>>;
type Result = {
  status: "PASS" | "FAIL";
  hookState?: { isSessionReady: boolean; userId: string | null; userEmail: string | null; selectedTripId: string; currentTripId: string | null; hasEditPermission: boolean; isLoading: boolean; syncStatus: string | null; role?: string; isOnline?: boolean };
  scenarios: Record<string, { effectRenders: number; versionReads: number; saves: number; bodySizes: number[]; fingerprints: string[]; currentTripUpdates: number; dispatches?: Array<{ sequence: number; expectedVersion: unknown; snapshot: Snapshot }> }>;
  checks: string[];
  trace?: Array<Record<string, unknown>>;
  error?: string;
};
declare global {
  interface Window { __saveStormResult?: Result; __saveStormHookState?: Result["hookState"]; __saveStormTrace?: Array<Record<string, unknown>>; __saveStormQueueCurrent?: (snapshot: Snapshot, label: string, baseOverride?: Snapshot) => Promise<{ localSaved: boolean; cloudSynced: boolean }>; __saveStormQueueWeather?: () => Promise<{ localSaved: boolean; cloudSynced: boolean }> }
}

const TRIP_ID = "save-storm-mock-trip";
const EMAIL = "save-storm@example.invalid";
const originalStorage = Object.fromEntries(
  Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]),
) as Record<string, string | null>;

const card = (id: string, title: string, type: string, time: string) => ({
  id, title, type, time, typeColor: "bg-purple-50 text-purple-700 border-purple-200", desc: "synthetic test card", location: "",
});
const baseline: Snapshot = { "1": [card("a", "A", "景點", "08:00")] };
const changedSnapshot: Snapshot = { "1": [card("a", "A updated", "景點", "08:00"), card("b", "B", "餐飲", "09:00")] };
const weatherCloudBaseline: Snapshot = { "1": [{ ...card("a", "A", "景點", "08:00"), showWeather: true, place: { placeId: "synthetic-weather-place", name: "Synthetic place" } }] };
const weatherPendingSnapshot: Snapshot = { "1": [{ ...card("a", "A updated", "景點", "08:00"), showWeather: true, place: { placeId: "synthetic-weather-place", name: "Synthetic place" } }] };
const weatherWritebackSnapshot: Snapshot = { "1": [{ ...card("a", "A updated", "景點", "08:00"), showWeather: false, place: { placeId: "synthetic-weather-place", name: "Synthetic place" } }] };
const burstChangedSnapshot: Snapshot = { "1": [{ ...card("a", "A updated", "景點", "08:00"), showWeather: true, place: { placeId: "synthetic-weather-place", name: "Synthetic place" } }, card("b", "B", "餐飲", "09:00")] };
const rapidEditSnapshot: Snapshot = { "1": [{ ...card("a", "A rapid edit", "景點", "08:00"), showWeather: true, place: { placeId: "synthetic-weather-place", name: "Synthetic place" } }, card("b", "B rapid edit", "餐飲", "09:00")] };
const scenarios: Record<string, {
  snapshot: Snapshot;
  effectRenders: number;
  versionReads: number;
  saves: number;
  bodySizes: number[];
  fingerprints: string[];
  currentTripUpdates: number;
}> = {
  identical: { snapshot: structuredClone(baseline), effectRenders: 0, versionReads: 0, saves: 0, bodySizes: [], fingerprints: [], currentTripUpdates: 0 },
  changed: { snapshot: structuredClone(baseline), effectRenders: 0, versionReads: 0, saves: 0, bodySizes: [], fingerprints: [], currentTripUpdates: 0 },
  burst: { snapshot: structuredClone(weatherPendingSnapshot), effectRenders: 0, versionReads: 0, saves: 0, bodySizes: [], fingerprints: [], currentTripUpdates: 0 },
};
let activeScenario: "identical" | "changed" | "burst" = "identical";
const burstMode = new URLSearchParams(window.location.search).get("mode") ?? "combined";
if (!["weather-only", "rapid-edit-only", "combined"].includes(burstMode)) {
  throw new Error("Unsupported Save Storm burst mode: " + burstMode);
}
let renderCount = 0;
const currentSession = { user: { id: "save-storm-user", email: EMAIL } };
const authListeners = new Set<(event: string, session: typeof currentSession | null) => void>();
const mockTrace: Array<Record<string, unknown>> = [];
const saveRpcDispatches: Array<{ scenario: string; sequence: number; expectedVersion: unknown; snapshot: Snapshot }> = [];
let pendingSaveRpcCount = 0;
let pendingQueuedCallerCount = 0;
let queuedCallerSequence = 0;
const clone = <T,>(value: T): T => structuredClone(value);
let currentCloudDaysData: Snapshot = clone(baseline);
let currentCloudVersion = 1;

const trackQueuedCaller = (label: string, promise: Promise<{ localSaved: boolean; cloudSynced: boolean }>) => {
  pendingQueuedCallerCount += 1;
  return promise.then((result) => {
    mockTrace.push({ kind: "queued-caller-result", label, result });
    return result;
  }).finally(() => {
    pendingQueuedCallerCount -= 1;
  });
};

const mockSupabase = {
  auth: {
    getSession: async () => ({ data: { session: currentSession }, error: null }),
    onAuthStateChange: (callback: (event: string, session: typeof currentSession | null) => void) => {
      authListeners.add(callback);
      queueMicrotask(() => callback("SIGNED_IN", currentSession));
      return { data: { subscription: { unsubscribe: () => authListeners.delete(callback) } } };
    },
    signOut: async () => ({ error: null }),
  },
  rpc: async (name: string, args: Record<string, unknown>) => {
    const scenarioAtDispatch = activeScenario;
    const s = scenarios[scenarioAtDispatch];
    mockTrace.push({kind:"rpc",name,args:clone(args),scenario:scenarioAtDispatch});
    if (name === "tc_is_system_developer") return { data: false, error: null };
    if (name === "tc_read_itinerary_version") {
      s.versionReads += 1;
      return { data: [{ version: currentCloudVersion, updated_at: new Date(1_800_000_000_000 + currentCloudVersion - 1).toISOString() }], error: null };
    }
    if (name === "tc_claim_itinerary_trip_edit_lease") return { data: [{ acquired: true, owner_user_id: "save-storm-user", owner_client_id: sessionStorage.getItem("travel_companion_itinerary_edit_client_id"), expires_at: new Date(Date.now() + 60_000).toISOString() }], error: null };
    if (name === "tc_release_itinerary_trip_edit_lease") return { data: true, error: null };
    if (name === "tc_save_itinerary_days") {
      pendingSaveRpcCount += 1;
      const sequence = s.saves + 1;
      const dispatch = {
        scenario: scenarioAtDispatch,
        sequence,
        expectedVersion: args.p_expected_version,
        snapshot: clone(args.p_days_data as Snapshot),
      };
      saveRpcDispatches.push(dispatch);
      mockTrace.push({ kind: "save-rpc-dispatch", ...dispatch });
      s.saves += 1;
      s.bodySizes.push(new TextEncoder().encode(JSON.stringify(args)).length);
      s.fingerprints.push(JSON.stringify(args.p_days_data));
      try {
        if (scenarioAtDispatch === "burst" && sequence === 1) {
          const queueWeather = window.__saveStormQueueWeather;
          const queueCurrent = window.__saveStormQueueCurrent;
          if (!queueWeather || !queueCurrent) throw new Error("Synthetic Weather / rapid-edit callback is not ready");
          if (burstMode === "weather-only" || burstMode === "combined") {
            mockTrace.push({ kind: "weather-ineligible-writeback", snapshot: clone(weatherWritebackSnapshot), calls: 1, pendingBefore: clone(args.p_days_data), mode: burstMode });
            void trackQueuedCaller("weather-ineligible", queueWeather()).then((result) => mockTrace.push({ kind: "weather-writeback-result", result, pendingAfter: JSON.parse(localStorage.getItem("travel_companion_itinerary_sync_" + TRIP_ID) ?? "{}") }));
          }
          if (burstMode === "rapid-edit-only" || burstMode === "combined") {
            void trackQueuedCaller("rapid-edit-revision-c", queueCurrent(burstChangedSnapshot, "rapid-edit-revision-c", weatherPendingSnapshot)).then((result) => mockTrace.push({ kind: "rapid-edit-result", result, pendingAfter: JSON.parse(localStorage.getItem("travel_companion_itinerary_sync_" + TRIP_ID) ?? "{}") }));
          }
        }
        if (scenarioAtDispatch === "burst" && sequence === 2 && burstMode !== "weather-only") {
          const queueCurrent = window.__saveStormQueueCurrent;
          if (!queueCurrent) throw new Error("Synthetic final rapid-edit callback is not ready");
          void trackQueuedCaller("rapid-edit-revision-d", queueCurrent(rapidEditSnapshot, "rapid-edit-revision-d", burstChangedSnapshot)).then((result) => mockTrace.push({ kind: "rapid-edit-final-result", result, pendingAfter: JSON.parse(localStorage.getItem("travel_companion_itinerary_sync_" + TRIP_ID) ?? "{}") }));
        }
        if (scenarioAtDispatch === "changed" || scenarioAtDispatch === "burst") {
          await new Promise((resolve) => setTimeout(resolve, scenarioAtDispatch === "burst" ? 400 : 250));
        }
        currentCloudDaysData = clone(args.p_days_data as Snapshot);
        currentCloudVersion += 1;
        return { data: [{ saved: true, current_version: currentCloudVersion, updated_at: new Date(1_800_000_000_000 + currentCloudVersion - 1).toISOString() }], error: null };
      } finally {
        pendingSaveRpcCount -= 1;
        mockTrace.push({ kind: "save-rpc-settled", scenario: scenarioAtDispatch, sequence, remaining: pendingSaveRpcCount });
      }
    }
    if (name === "tc_get_trip_deletion_tombstones") return { data: [], error: null };
    if (name === "tc_read_trip_participant_email_map") return { data: {}, error: null };
    if (name === "tc_get_trip_editor_emails") return { data: [EMAIL], error: null };
    if (name === "tc_list_itinerary_trip_edit_leases") return { data: [], error: null };
    return { data: null, error: null };
  },
  from: (table: string) => {
    mockTrace.push({kind:"from",table});
    const filters: Record<string, unknown> = {};
    const query: Record<string, unknown> = {
      select() { return query; },
      eq(column: string, value: unknown) { filters[column] = value; return query; },
      is() { return query; },
      order() { return query; },
      limit() { return query; },
      maybeSingle() { mockTrace.push({kind:"maybeSingle",table,filters:clone(filters)}); return Promise.resolve({ data: table === "trips" ? {
        id: TRIP_ID, title: "Save Storm Synthetic Trip", departure_date: "2099-12-31",
        is_public: false, participants: [], currency_config: { code: "JPY", symbol: "¥" },
        sidebar_config: [], content: { days: ["1"], daysData: clone(currentCloudDaysData), mode: "guided" },
        updated_at: new Date(1_800_000_000_000).toISOString(),
      } : null, error: null }); },
      single() { return Promise.resolve({ data: null, error: null }); },
      then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
        mockTrace.push({kind:"then",table,filters:clone(filters)});
        if (table === "trips") {
          const data = [{
            id: TRIP_ID, title: "Save Storm Synthetic Trip", departure_date: "2099-12-31",
            is_public: false, participants: [], currency_config: { code: "JPY", symbol: "¥" },
            sidebar_config: [], content: { days: ["1"], daysData: clone(currentCloudDaysData) },
            updated_at: new Date(1_800_000_000_000).toISOString(),
          }];
          mockTrace.push({kind:"trips-return",scenario:activeScenario,data:clone(data)});
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
        if (table === "admin_users") {
          return Promise.resolve({ data: [{ email: EMAIL, role: "trip_editor", trip_id: TRIP_ID }], error: null }).then(resolve, reject);
        }
        if (table === "app_data_revision") return Promise.resolve({ data: [{ revision: 1 }], error: null }).then(resolve, reject);
        return Promise.resolve({ data: [], error: null }).then(resolve, reject);
      },
    };
    return query;
  },
} as unknown as SupabaseClient;

export function Probe() {
  const workspace = useTripWorkspace({ supabase: mockSupabase });
  const currentTrip = workspace.currentTrip;
  const saveItineraryTripDetail = workspace.saveItineraryTripDetail;
  useLayoutEffect(() => {
    const queue = async (snapshot: Snapshot, label: string, baseOverride?: Snapshot, saveOptions?: { mutateLatestTrip?: (latestTrip: TripDetail) => Record<string, ItineraryItem[]> | null }) => {
      if (!currentTrip) throw new Error("Workspace currentTrip is not ready");
      const editBaseDaysData = clone(baseOverride ?? currentTrip.content.daysData);
      const before = JSON.parse(localStorage.getItem("travel_companion_itinerary_sync_" + TRIP_ID) ?? "{}");
      const enqueueSequence = ++queuedCallerSequence;
      mockTrace.push({ kind: "queued-save-start", label, enqueueSequence, snapshot: clone(snapshot), beforeRevision: before.revision, beforeStatus: before.status, currentTripSnapshot: clone(currentTrip.content.daysData) });
      const asyncWaitMs = label.startsWith("rapid-edit") ? 50 : 0;
      const asyncWaitKind = label.endsWith("-c") ? "route-estimate" : label.endsWith("-d") ? "storage-upload" : "none";
      if (asyncWaitMs > 0) {
        mockTrace.push({ kind: "caller-async-wait-start", label, asyncWaitKind, editBaseDaysData: clone(editBaseDaysData), waitMs: asyncWaitMs });
        await new Promise((resolve) => setTimeout(resolve, asyncWaitMs));
        mockTrace.push({ kind: "caller-async-wait-settled", label });
      }
      const result = await saveItineraryWithRevisionNotice({
        ...currentTrip,
        content: { ...currentTrip.content, daysData: clone(snapshot) },
      }, {
        canEdit: true,
        checkForRemoteTripChange: async () => false,
        save: (nextTrip) => saveItineraryTripDetail(nextTrip, editBaseDaysData, saveOptions),
        showVersionConflict: () => undefined,
        isVersionConflict: () => false,
      });
      const after = JSON.parse(localStorage.getItem("travel_companion_itinerary_sync_" + TRIP_ID) ?? "{}");
      mockTrace.push({ kind: "queued-save-settled", label, result, afterRevision: after.revision, afterStatus: after.status });
      return result;
    };
    window.__saveStormQueueCurrent = (snapshot, label, baseOverride) => queue(snapshot, label, baseOverride);
    window.__saveStormQueueWeather = () => {
      if (!currentTrip) return Promise.reject(new Error("Workspace currentTrip is not ready"));
      return queue(currentTrip.content.daysData, "weather-ineligible", undefined, {
        mutateLatestTrip: (latestTrip) => disableWeatherForMatchingTargets(latestTrip, [{
          cardId: "a", placeId: "synthetic-weather-place", forecastDate: "2099-12-31", arrivalTime: "08:00", departureTime: "08:00",
        }], (departureDate, dayKey) => dayKey === "1" ? departureDate : null),
      });
    };
    return () => {
      window.__saveStormQueueCurrent = undefined;
      window.__saveStormQueueWeather = undefined;
    };
  }, [currentTrip, saveItineraryTripDetail]);
  useEffect(() => {
    renderCount += 1;
    const s = scenarios[activeScenario];
    s.currentTripUpdates += workspace.currentTrip?.id === TRIP_ID ? 1 : 0;
    window.__saveStormTrace = mockTrace.slice(-80);
    if (workspace.itinerarySyncState?.status === "pending") s.effectRenders += 1;
    window.__saveStormHookState = {
      isSessionReady: workspace.isSessionReady, userId: workspace.userId, userEmail: workspace.userEmail,
      selectedTripId: workspace.selectedTripId, currentTripId: workspace.currentTrip?.id ?? null,
      hasEditPermission: workspace.hasEditPermission, isLoading: workspace.isLoading,
      syncStatus: workspace.itinerarySyncState?.status ?? null,
      role: workspace.role, isOnline: workspace.isOnline,
      hasPendingStorage: localStorage.getItem("travel_companion_itinerary_sync_" + TRIP_ID) !== null,
      storageStatus: JSON.parse(localStorage.getItem("travel_companion_itinerary_sync_" + TRIP_ID) ?? "{}").status,
      storedProfile: localStorage.getItem("admin_profile_" + TRIP_ID),
    };
  }, [workspace.currentTrip, workspace.itinerarySyncState, workspace.isSessionReady, workspace.userId, workspace.userEmail, workspace.selectedTripId, workspace.hasEditPermission, workspace.isLoading, workspace.isOnline, workspace.role]);
  return null;
}

const checks: string[] = [];
const waitFor = async (predicate: () => boolean, label: string, timeoutMs = 5000) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("Timeout: " + label);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};
const assertCheck = (condition: unknown, label: string) => {
  if (!condition) throw new Error(label);
  checks.push("PASS — " + label);
};
async function resetScenario(name: "identical" | "changed" | "burst") {
  activeScenario = name;
  mockTrace.length = 0;
  saveRpcDispatches.length = 0;
  pendingSaveRpcCount = 0;
  pendingQueuedCallerCount = 0;
  queuedCallerSequence = 0;
  const localBase = name === "burst" ? weatherCloudBaseline : baseline;
  const scenarioSnapshot = name === "identical" ? baseline : name === "changed" ? changedSnapshot : weatherPendingSnapshot;
  currentCloudDaysData = clone(localBase);
  currentCloudVersion = 1;
  scenarios[name] = {
    snapshot: clone(scenarioSnapshot), effectRenders: 0, versionReads: 0, saves: 0,
    bodySizes: [], fingerprints: [], currentTripUpdates: 0,
  };
  localStorage.clear();
  localStorage.setItem("admin_profile_" + TRIP_ID, JSON.stringify({ email: EMAIL, role: "trip_editor", trip_id: TRIP_ID }));
  const { writeStoredTripRecords } = await import("../src/storage/tripStorage");
  writeStoredTripRecords([{
    meta: { id: TRIP_ID, title: "Save Storm Synthetic Trip", departureDate: "2099-12-31", dayCount: 1, mode: "guided", isPublic: false, participants: [], participantEmailMap: {}, currencyConfig: { code: "JPY", symbol: "¥" } },
    detail: { id: TRIP_ID, title: "Save Storm Synthetic Trip", departureDate: "2099-12-31", isPublic: false, sidebarConfig: [], content: { days: ["1"], daysData: clone(localBase), mode: "guided", participantEmailMap: {}, otherInfoItems: [] } },
    editorEmails: [EMAIL], updatedAt: new Date(1_800_000_000_000).toISOString(), cloudUpdatedAt: new Date(1_800_000_000_000).toISOString(),
  }]);
  // Drive the actual Hook's Pending auto-sync effect using the existing storage contract.
  const { createPendingItinerarySyncState } = await import("../src/services/itinerarySync");
  const pending = createPendingItinerarySyncState(TRIP_ID, "cloud-v1", localBase, scenarios[name].snapshot, null, 1);
  const { writeItinerarySyncState } = await import("../src/storage/itinerarySyncStorage");
  writeItinerarySyncState(pending);
}
async function run() {
  const results: Record<string, {
    effectRenders: number; versionReads: number; saves: number;
    bodySizes: number[]; fingerprints: string[]; currentTripUpdates: number;
    dispatches: Array<{ sequence: number; expectedVersion: unknown; snapshot: Snapshot }>;
  }> = {};
  let activeRoot: ReturnType<typeof createRoot> | null = null;
  try {
    for (const scenarioName of ["identical", "changed", "burst"] as const) {
      await resetScenario(scenarioName);
      renderCount = 0;
      activeRoot = createRoot(document.getElementById("root")!);
      activeRoot.render(React.createElement(Probe));
      await waitFor(() => renderCount > 0, scenarioName + " initial Hook render");
      if (scenarioName === "identical") {
        await waitFor(() => JSON.parse(localStorage.getItem("travel_companion_itinerary_sync_" + TRIP_ID) ?? "{}").status === "synced", "identical Pending snapshot startup reconciliation");
        await new Promise((resolve) => setTimeout(resolve, 300));
        const same = scenarios.identical;
        assertCheck(same.saves === 0, "identical Pending snapshot must not issue a Save RPC");
        assertCheck(same.versionReads === 0, "identical Pending snapshot is resolved by workspace reconciliation before autosync");
      } else if (scenarioName === "changed") {
        await waitFor(() => scenarios.changed.saves >= 1, "changed Pending snapshot Save request dispatched");
        await new Promise((resolve) => setTimeout(resolve, 50));
        const duringSave = scenarios.changed.saves;
        await waitFor(() => JSON.parse(localStorage.getItem("travel_companion_itinerary_sync_" + TRIP_ID) ?? "{}").status === "synced", "changed Pending snapshot Save confirmation");
        await new Promise((resolve) => setTimeout(resolve, 500));
        const changed = scenarios.changed;
        assertCheck(duringSave === 1, "only one Save RPC is in flight before the delayed response");
        assertCheck(changed.saves === 1, "currentTrip update after Save must not cause a duplicate Save");
        assertCheck(changed.versionReads === 1, "changed Pending snapshot performs one version read");
      } else {
        const expectedExplicitCallers = burstMode === "weather-only" ? 1 : burstMode === "rapid-edit-only" ? 2 : 3;
        await waitFor(() => mockTrace.filter((entry) => entry.kind === "queued-save-start").length === expectedExplicitCallers,
          "all " + burstMode + " caller intents have been enqueued");
        activeRoot?.unmount();
        activeRoot = null;
        await waitFor(() => pendingSaveRpcCount === 0 && pendingQueuedCallerCount === 0, "all " + burstMode + " Save RPCs and queued callers settled after Hook unmount", 15000);
        await new Promise((resolve) => setTimeout(resolve, 50));
        const burstRpcTrace = saveRpcDispatches.filter((entry) => entry.scenario === "burst");
        const explicitCallers = mockTrace.filter((entry) => entry.kind === "queued-save-start");
        assertCheck(explicitCallers.length === expectedExplicitCallers, burstMode + " mode enqueues the expected number of explicit callers");
        const delayedCallerCount = mockTrace.filter((entry) => entry.kind === "caller-async-wait-start").length;
        const settledDelayedCallerCount = mockTrace.filter((entry) => entry.kind === "caller-async-wait-settled").length;
        const expectedDelayedCallers = burstMode === "weather-only" ? 0 : 2;
        const delayedCallerKinds = new Set(mockTrace.filter((entry) => entry.kind === "caller-async-wait-start").map((entry) => entry.asyncWaitKind));
        assertCheck(delayedCallerCount === expectedDelayedCallers && settledDelayedCallerCount === expectedDelayedCallers &&
          (burstMode === "weather-only" || (delayedCallerKinds.has("route-estimate") && delayedCallerKinds.has("storage-upload"))),
          burstMode + " route-estimate / Storage-upload delays settle after caller base snapshots are captured");
        assertCheck(burstRpcTrace.length === scenarios.burst.saves, "dedicated dispatch log accounts for every " + burstMode + " Save RPC");
        assertCheck(burstRpcTrace.every((entry, index) => entry.sequence === index + 1), burstMode + " Save RPC sequence numbers are contiguous and ordered");
        assertCheck(burstRpcTrace.every((entry, index) => entry.expectedVersion === index + 1), burstMode + " Save dispatch uses the preceding committed cloud version");
        assertCheck(burstRpcTrace.every((entry) => typeof entry.expectedVersion === "number"), "every Save dispatch records its expected_version");
        assertCheck(pendingSaveRpcCount === 0 && pendingQueuedCallerCount === 0, "all Save RPCs and queued callers are settled before assertions");
        const { readStoredTripRecords } = await import("../src/storage/tripStorage");
        const { readItinerarySyncState } = await import("../src/storage/itinerarySyncStorage");
        const localDaysData = readStoredTripRecords().find((record) => record.meta.id === TRIP_ID)?.detail.content.daysData;
        const finalState = readItinerarySyncState(TRIP_ID);
        assertCheck(JSON.stringify(localDaysData) === JSON.stringify(currentCloudDaysData), burstMode + " LocalStorage and mock cloud snapshots converge");
        assertCheck(finalState?.status === "synced", burstMode + " Pending SyncState settles as synced");
        const finalCardA = localDaysData?.["1"]?.find((item) => item.id === "a");
        const finalCardB = localDaysData?.["1"]?.find((item) => item.id === "b");
        if (burstMode === "weather-only") {
          assertCheck(finalCardA?.title === "A updated" && finalCardA.showWeather === false && !finalCardB, "Weather-only command changes only the target Weather flag and preserves other fields");
        } else if (burstMode === "rapid-edit-only") {
          assertCheck(finalCardA?.title === "A rapid edit" && finalCardA.showWeather === true && finalCardB?.title === "B rapid edit", "rapid edits rebase without losing non-overlapping card fields");
        } else {
          assertCheck(finalCardA?.title === "A rapid edit" && finalCardA.showWeather === false && finalCardB?.title === "B rapid edit", "combined Weather and rapid edits preserve both caller intents");
        }
        mockTrace.push({ kind: "burst-dispatch-summary", mode: burstMode, dispatches: clone(burstRpcTrace) });
      }
      await waitFor(() => pendingSaveRpcCount === 0 && pendingQueuedCallerCount === 0, scenarioName + " all Save RPCs and queued callers settled", 15000);
      const current = scenarios[scenarioName];
      results[scenarioName] = {
        effectRenders: current.effectRenders,
        versionReads: current.versionReads,
        saves: current.saves,
        bodySizes: [...current.bodySizes],
        fingerprints: [...current.fingerprints],
        currentTripUpdates: current.currentTripUpdates,
        dispatches: saveRpcDispatches.filter((entry) => entry.scenario === scenarioName).map((entry) => ({
          sequence: entry.sequence,
          expectedVersion: entry.expectedVersion,
          snapshot: clone(entry.snapshot),
        })),
      };
      activeRoot?.unmount();
      activeRoot = null;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    window.__saveStormResult = { status: "PASS", scenarios: results, checks, trace: clone(mockTrace) };
  } catch (error) {
    window.__saveStormResult = {
      status: "FAIL",
      scenarios: Object.fromEntries(Object.entries(scenarios).map(([name, s]) => [name, {
        effectRenders: s.effectRenders, versionReads: s.versionReads, saves: s.saves,
        bodySizes: s.bodySizes, fingerprints: s.fingerprints, currentTripUpdates: s.currentTripUpdates,
      }])),
      checks,
      trace: clone(mockTrace),
      error: String((error as Error)?.stack ?? error),
    };
  } finally {
    try { activeRoot?.unmount(); } catch (error) { console.warn("Synthetic Hook unmount cleanup failed.", error); }
    const output = document.getElementById("results");
    if (output && window.__saveStormResult) output.textContent = JSON.stringify(window.__saveStormResult, null, 2);
    try {
      localStorage.clear();
      Object.entries(originalStorage).forEach(([key, value]) => { if (value !== null) localStorage.setItem(key, value); });
    } catch (error) { console.warn("Synthetic localStorage restoration failed.", error); }
  }
}
void run();
