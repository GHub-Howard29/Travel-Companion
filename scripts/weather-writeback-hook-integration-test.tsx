import React, { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TripDetail } from "../src/types";
import type { ItineraryItem } from "../src/types";
import useTripWorkspace from "../src/hooks/useTripWorkspace";
import { ItineraryPage } from "../src/components/ItineraryPage";
import { writeStoredTripRecords, readStoredTripRecords } from "../src/storage/tripStorage";
import { createSyncedItineraryState } from "../src/services/itinerarySync";
import { writeItinerarySyncState, readItinerarySyncState } from "../src/storage/itinerarySyncStorage";

type Snapshot = Record<string, ItineraryItem[]>;
type WeatherResult = { request_id: string; place_id: string; forecast_date: string; status: "ineligible"; arrival_time: string; departure_time: string };
type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};
const TRIP_ID = "weather-hook-integration-synthetic";
const EMAIL = "weather-hook-integration@example.invalid";
const INITIAL_DATE = "2099-12-31";
const raceMode = new URLSearchParams(window.location.search).get("mode") ?? "immediate";
const iso = (n: number) => new Date(1_800_000_000_000 + n * 1000).toISOString();
const clone = <T,>(value: T): T => structuredClone(value);
const card = (title: string, showWeather = true): ItineraryItem => ({
  id: "weather-card-a", title, type: "??", time: "08:00", departureTime: "09:00",
  typeColor: "bg-purple-50 text-purple-700 border-purple-200", desc: "synthetic weather / hook race",
  location: "", showWeather, place: { placeId: "weather-hook-place", name: "Synthetic place" },
} as unknown as ItineraryItem);
const baseline: Snapshot = { "1": [card("Card A")] };
const editB: Snapshot = { "1": [card("Card B")] };
const localMeta = { id: TRIP_ID, title: "Weather Hook Integration Trip", departureDate: INITIAL_DATE, dayCount: 1, mode: "guided" as const,
  isPublic: false, participants: [], participantEmailMap: {}, currencyConfig: { code: "JPY", symbol: "?" } };
const localTrip = (): TripDetail => ({ id: TRIP_ID, title: localMeta.title, departureDate: INITIAL_DATE, isPublic: false,
  sidebarConfig: [], content: { days: ["1"], daysData: clone(baseline), mode: "guided", participantEmailMap: {}, otherInfoItems: [], otherInfoFolders: [] } } as unknown as TripDetail);

const weatherWait = deferred<{ data: { results: WeatherResult[] }; error: null }>();
const saveWait = deferred<{ data: Array<{ saved: boolean; current_version: number; updated_at: string }>; error: null }>();
let weatherInvokes = 0;
let saveRpcCalls = 0;
let saveRpcInFlight = 0;
let saveRpcSettled = 0;
let cloudDaysData: Snapshot = clone(baseline);
let cloudVersion = 1;
let workspaceSnapshot: ReturnType<typeof useTripWorkspace> | null = null;
let weatherSaveCallbackPromise: Promise<unknown> | null = null;
let userSavePromise: Promise<unknown> | null = null;
let cardBCommittedBeforeWeatherResolve = false;
const events: Array<Record<string, unknown>> = [];
const callerPromises: Promise<unknown>[] = [];
let cardBRenderObserved = false;
const rpcSaveSnapshots: Array<{ sequence: number; expectedVersion: number; snapshot: Snapshot }> = [];

const mockSupabase = {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: "weather-hook-user", email: EMAIL } } }, error: null }),
    onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
      let active = true;
      queueMicrotask(() => { if (active) callback("SIGNED_IN", { user: { id: "weather-hook-user", email: EMAIL } }); });
      return { data: { subscription: { unsubscribe: () => { active = false; } } } };
    },
  },
  functions: {
    invoke: async (name: string) => {
      if (name !== "weather-forecast") throw new Error("Unexpected function " + name);
      weatherInvokes += 1;
      events.push({ kind: "weather-request", count: weatherInvokes });
      return weatherWait.promise;
    },
  },
  storage: {
    from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: "No cover" } }),
      getPublicUrl: () => ({ data: { publicUrl: "https://invalid.example/no-cover" } }) }),
  },
  rpc: async (name: string, args: Record<string, unknown>) => {
    if (name === "tc_is_system_developer") return { data: false, error: null };
    if (name === "tc_get_trip_deletion_tombstones") return { data: [], error: null };
    if (name === "tc_read_trip_participant_email_map") return { data: {}, error: null };
    if (name === "tc_get_trip_editor_emails") return { data: [EMAIL], error: null };
    if (name === "tc_list_itinerary_trip_edit_leases") return { data: [], error: null };
    if (name === "tc_claim_itinerary_trip_edit_lease") return { data: [{ acquired: true, owner_user_id: "weather-hook-user", owner_client_id: sessionStorage.getItem("travel_companion_itinerary_edit_client_id"), expires_at: iso(60) }], error: null };
    if (name === "tc_release_itinerary_trip_edit_lease") return { data: true, error: null };
    if (name === "tc_read_itinerary_version") return { data: [{ version: cloudVersion, updated_at: iso(cloudVersion) }], error: null };
    if (name === "tc_save_itinerary_days") {
      saveRpcCalls += 1;
      saveRpcInFlight += 1;
      const sequence = saveRpcCalls;
      const snapshot = clone(args.p_days_data as Snapshot);
      const expectedVersion = Number(args.p_expected_version);
      rpcSaveSnapshots.push({ sequence, expectedVersion, snapshot });
      events.push({ kind: "save-rpc-start", sequence, expectedVersion, snapshot });
      try {
        if (sequence === 1) {
          const reply = await saveWait.promise;
          if (reply.error) return reply;
          cloudDaysData = clone(snapshot);
          cloudVersion = reply.data[0].current_version;
          events.push({ kind: "save-rpc-finish", sequence, cloudVersion, snapshot });
          return reply;
        }
        if (expectedVersion !== cloudVersion) return { data: [{ saved: false, current_version: cloudVersion, updated_at: iso(cloudVersion) }], error: null };
        cloudDaysData = clone(snapshot);
        cloudVersion += 1;
        const reply = { data: [{ saved: true, current_version: cloudVersion, updated_at: iso(cloudVersion) }], error: null };
        events.push({ kind: "save-rpc-finish", sequence, cloudVersion, snapshot });
        return reply;
      } finally {
        saveRpcInFlight -= 1;
        saveRpcSettled += 1;
      }
    }
    return { data: null, error: null };
  },
  from: (table: string) => {
    const filters: Record<string, unknown> = {};
    const query: Record<string, unknown> = {
      select: () => query,
      eq: (column: string, value: unknown) => { filters[column] = value; return query; },
      is: () => query, order: () => query, limit: () => query,
      maybeSingle: async () => ({ data: table === "trips" ? {
        id: TRIP_ID, title: localMeta.title, departure_date: INITIAL_DATE, is_public: false,
        participants: [], currency_config: localMeta.currencyConfig, sidebar_config: [],
        content: { days: ["1"], daysData: clone(cloudDaysData), mode: "guided", participantEmailMap: {} },
        updated_at: iso(cloudVersion),
      } : null, error: null }),
      single: async () => ({ data: null, error: null }),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
        if (table === "trips") return Promise.resolve({ data: [{
          id: TRIP_ID, title: localMeta.title, departure_date: INITIAL_DATE, is_public: false,
          participants: [], currency_config: localMeta.currencyConfig, sidebar_config: [],
          content: { days: ["1"], daysData: clone(cloudDaysData), mode: "guided", participantEmailMap: {} },
          updated_at: iso(cloudVersion),
        }], error: null }).then(resolve, reject);
        if (table === "admin_users") return Promise.resolve({ data: [{ email: EMAIL, role: "trip_editor", trip_id: TRIP_ID }], error: null }).then(resolve, reject);
        if (table === "app_data_revision") return Promise.resolve({ data: [{ revision: 1 }], error: null }).then(resolve, reject);
        return Promise.resolve({ data: [], error: null }).then(resolve, reject);
      },
    };
    return query;
  },
} as unknown as SupabaseClient;

const waitFor = async (predicate: () => boolean, label: string, timeoutMs = 12000) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("Timeout: " + label);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};
const summarize = () => {
  const stored = readStoredTripRecords().find((record) => record.meta.id === TRIP_ID);
  const localCard = stored?.detail.content.daysData["1"]?.[0] as ItineraryItem | undefined;
  const cloudCard = cloudDaysData["1"]?.[0] as ItineraryItem | undefined;
  const pending = readItinerarySyncState(TRIP_ID);
  return {
    weatherInvokes, saveRpcCalls, saveRpcSettled, cardBCommittedBeforeWeatherResolve,
    weatherSaveCallbackPromiseStarted: Boolean(weatherSaveCallbackPromise),
    localTitle: localCard?.title ?? null, localWeather: localCard?.showWeather ?? null,
    cloudTitle: cloudCard?.title ?? null, cloudWeather: cloudCard?.showWeather ?? null,
    pendingStatus: pending?.status ?? null, pendingTitle: pending?.pendingDaysData?.["1"]?.[0]?.title ?? null,
    rpcSaves: rpcSaveSnapshots.map((entry) => ({ ...entry, snapshot: clone(entry.snapshot) })), events: clone(events),
  };
};

export function Harness() {
  const workspace = useTripWorkspace({ supabase: mockSupabase });
  const currentTrip = workspace.currentTrip;
  useLayoutEffect(() => {
    workspaceSnapshot = workspace;
    if (currentTrip?.id === TRIP_ID && currentTrip.content.daysData["1"]?.[0]?.title === "Card B" &&
        currentTrip.content.daysData["1"]?.[0]?.showWeather === true && !cardBRenderObserved) {
      cardBRenderObserved = true;
      cardBCommittedBeforeWeatherResolve = true;
      events.push({ kind: "parent-layout-commit-card-b" });
      const cardBAtCommit = currentTrip.content.daysData["1"]?.[0];
      if (cardBAtCommit?.title === "Card B" && !events.some((event) => event.kind === "weather-result-resolved")) {
        const resolveWeather = () => {
          if (events.some((event) => event.kind === "weather-result-resolved")) return;
          events.push({ kind: "resolve-weather-after-card-b-commit", raceMode });
          weatherWait.resolve({ data: { results: [{ request_id: "weather-card-a", place_id: "weather-hook-place", forecast_date: INITIAL_DATE, status: "ineligible", arrival_time: "08:00", departure_time: "09:00" }] }, error: null });
          events.push({ kind: "weather-result-resolved" });
        };
        if (raceMode === "after-render") {
          window.setTimeout(resolveWeather, 50);
        } else {
          queueMicrotask(resolveWeather);
        }
      }
    }
  }, [currentTrip, workspace]);

  return currentTrip ? <><div data-testid="workspace-title">{currentTrip.content.daysData["1"]?.[0]?.title ?? ""}</div><ItineraryPage
    supabase={mockSupabase}
    trip={currentTrip}
    activeDay={workspace.activeDay}
    hasEditPermission={workspace.hasEditPermission}
    isSignedIn={workspace.isSignedIn}
    isHistoricalTripReadOnly={false}
    isOnline={workspace.isOnline}
    onActiveDayChange={workspace.setActiveDay}
    onSaveTripDetail={(nextTrip, editBaseDaysData, saveOptions) => {
      events.push({ kind: "itinerary-page-weather-save-callback", submittedTitle: nextTrip.content.daysData["1"]?.[0]?.title,
        currentTitleAtInvocation: workspace.currentTrip?.content.daysData["1"]?.[0]?.title,
        storedTitleAtInvocation: readStoredTripRecords().find((record) => record.meta.id === TRIP_ID)?.detail.content.daysData["1"]?.[0]?.title,
        usesLatestTripMutation: Boolean(saveOptions?.mutateLatestTrip),
        pendingRevisionAtInvocation: readItinerarySyncState(TRIP_ID)?.revision,
        pendingStatusAtInvocation: readItinerarySyncState(TRIP_ID)?.status });
      const promise = workspace.saveItineraryTripDetail(nextTrip, editBaseDaysData, saveOptions);
      weatherSaveCallbackPromise = promise;
      callerPromises.push(promise);
      return promise;
    }}
    onWaitForPendingSaves={workspace.waitForPendingItinerarySaves}
    otherInfoFolders={[]}
    onOpenOtherInfoFolder={() => undefined}
  /></> : <div data-testid="waiting">Workspace loading</div>;
}

async function run() {
  const originalStorage = Array.from({ length: localStorage.length }, (_, index) => {
    const key = localStorage.key(index);
    return key === null ? null : [key, localStorage.getItem(key)] as const;
  }).filter((entry): entry is readonly [string, string | null] => entry !== null);
  let root: ReturnType<typeof createRoot> | null = null;
  try {
    localStorage.clear();
    localStorage.setItem("admin_profile_" + TRIP_ID, JSON.stringify({ email: EMAIL, role: "trip_editor", trip_id: TRIP_ID }));
    writeStoredTripRecords([{ meta: localMeta as never, detail: localTrip(), editorEmails: [EMAIL], updatedAt: iso(1), cloudUpdatedAt: iso(1) }]);
    // Seed an already-confirmed baseline to prevent Hook initial reconciliation from changing test authority.
    writeItinerarySyncState(createSyncedItineraryState(TRIP_ID, iso(1), baseline, 1));

    root = createRoot(document.getElementById("root")!);
    root.render(React.createElement(Harness));
    await waitFor(() => workspaceSnapshot?.isSessionReady === true && workspaceSnapshot?.currentTrip?.id === TRIP_ID &&
      workspaceSnapshot?.hasEditPermission === true && workspaceSnapshot?.isLoading === false, "real Hook workspace and selected Trip hydration");
    await waitFor(() => weatherInvokes === 1, "real ItineraryPage Weather request start");
    const ws = workspaceSnapshot!;
    const tripB = { ...ws.currentTrip!, content: { ...ws.currentTrip!.content, daysData: clone(editB) } };
    events.push({ kind: "user-edit-start-card-b" });
    userSavePromise = ws.saveItineraryTripDetail(tripB);
    callerPromises.push(userSavePromise);
    await waitFor(() => saveRpcCalls === 1 && saveRpcInFlight === 1, "Card B Hook Save RPC dispatched and deferred");
    await waitFor(() => workspaceSnapshot?.currentTrip?.content.daysData["1"]?.[0]?.title === "Card B", "Hook committed Card B to parent currentTrip");
    await waitFor(() => cardBRenderObserved && document.querySelector('[data-testid="workspace-title"]')?.textContent === "Card B", "parent rendered and committed Card B");
    await waitFor(() => events.some((event) => event.kind === "weather-result-resolved"), "resolve Weather after parent Card B commit");
    await waitFor(() => weatherSaveCallbackPromise !== null, "actual ItineraryPage Weather callback fired");
    saveWait.resolve({ data: [{ saved: true, current_version: 2, updated_at: iso(2) }], error: null });
    await waitFor(() => saveRpcInFlight === 0 && saveRpcSettled >= 1, "initial Card B Save RPC settled");
    await waitFor(() => weatherSaveCallbackPromise !== null, "real Weather callback entered Hook save queue");
    await Promise.allSettled(callerPromises);
    await workspaceSnapshot?.waitForPendingItinerarySaves();
    await waitFor(() => saveRpcInFlight === 0 && saveRpcSettled === saveRpcCalls, "all queued Hook saves and Save RPCs settled");
    await new Promise((resolve) => setTimeout(resolve, 60));
    const final = summarize();
    const pendingReplayPrevented = final.saveRpcCalls === 2 && final.saveRpcSettled === 2;
    const latest = final.localTitle === "Card B" && final.localWeather === false && final.cloudTitle === "Card B" && final.cloudWeather === false && pendingReplayPrevented;
    window.__weatherHookIntegrationResult = { status: latest ? "PASS" : "FAIL", expected: { title: "Card B", showWeather: false, saveRpcCalls: 2 }, pendingReplayPrevented, final, error: latest ? undefined : "Final local/cloud snapshot lost Card B, failed to apply the valid Weather update, or replayed stale Pending." };
    root.unmount();
  } catch (error) {
    window.__weatherHookIntegrationResult = { status: "FAIL", error: String((error as Error)?.stack ?? error), final: summarize() };
  } finally {
    root?.unmount();
    localStorage.clear();
    for (const [key, value] of originalStorage) {
      if (value !== null) localStorage.setItem(key, value);
    }
    const output = document.getElementById("results");
    if (output && window.__weatherHookIntegrationResult) output.textContent = JSON.stringify(window.__weatherHookIntegrationResult, null, 2);
  }
}
declare global { interface Window { __weatherHookIntegrationResult?: Record<string, unknown> } }
void run();
