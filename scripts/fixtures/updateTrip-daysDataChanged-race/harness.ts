import React, { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import useTripWorkspace from "../../../src/hooks/useTripWorkspace.ts";
import { createTripRecord } from "../../../src/services/tripRepository.ts";
import { getCloudTripRecord } from "../../../src/services/tripCloudService.ts";
import { readItineraryCloudVersion } from "../../../src/services/itineraryCloudSaveService.ts";
import {
  ITINERARY_EDIT_CLIENT_ID,
  claimItineraryCardEditLease,
  releaseItineraryCardEditLease,
  setLocallyHeldTripEditorLease,
} from "../../../src/services/itineraryCardEditLeaseService.ts";
import { readStoredTripRecords, upsertStoredTripRecord } from "../../../src/storage/tripStorage.ts";
import { readItinerarySyncState } from "../../../src/storage/itinerarySyncStorage.ts";

const TRIP_ID = "trip-daysdata-lease-race-fixture";
const USER_ID = "fake-race-user";
const USER_EMAIL = "race-test@example.invalid";
const endpoint = (path) => `/__race/${path}`;
const jsonFetch = async (path, options) => {
  const response = await fetch(endpoint(path), options);
  const payload = await response.json();
  if (!response.ok || payload.error) {
    throw new Error(payload.error || `Fake test server returned HTTP ${response.status}`);
  }
  return payload;
};

const fakeSession = {
  access_token: "fake-access-token",
  refresh_token: "fake-refresh-token",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: {
    id: USER_ID,
    aud: "authenticated",
    role: "authenticated",
    email: USER_EMAIL,
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {},
    created_at: new Date().toISOString(),
  },
};

class FakeQuery {
  constructor(table, clientId) {
    this.table = table;
    this.clientId = clientId;
    this.filters = {};
    this.single = false;
  }
  select() { return this; }
  eq(key, value) { this.filters[key] = value; return this; }
  order() { return this; }
  limit() { return this; }
  range() { return this; }
  in(key, value) { this.filters[key] = value; return this; }
  is(key, value) { this.filters[key] = value; return this; }
  maybeSingle() { this.single = true; return this.execute(); }
  single() { this.single = true; return this.execute(); }
  then(resolve, reject) { return this.execute().then(resolve, reject); }
  async execute() {
    const params = new URLSearchParams({
      table: this.table,
      client: this.clientId,
      single: String(this.single),
      filters: JSON.stringify(this.filters),
    });
    return fetch(`${endpoint("query")}?${params}`).then((response) => response.json());
  }
}

const createFakeSupabase = (clientLabel) => {
  const authListeners = new Set();
  const auth = {
    onAuthStateChange(callback) {
      authListeners.add(callback);
      queueMicrotask(() => callback("SIGNED_IN", fakeSession));
      return { data: { subscription: { unsubscribe: () => authListeners.delete(callback) } } };
    },
    async getSession() { return { data: { session: fakeSession }, error: null }; },
    async getUser() { return { data: { user: fakeSession.user }, error: null }; },
    async refreshSession() { return { data: { session: fakeSession }, error: null }; },
  };
  return {
    auth,
    from(table) { return new FakeQuery(table, clientLabel); },
    async rpc(name, args = {}) {
      return jsonFetch(`rpc?client=${encodeURIComponent(clientLabel)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, args }),
      });
    },
    storage: {
      from() {
        return {
          async list() { return { data: [], error: null }; },
          async remove() { return { data: [], error: null }; },
        };
      },
    },
  };
};

let workspace = null;
let root = null;
const clientLabel = new URLSearchParams(location.search).get("client") || "unknown";
const supabase = createFakeSupabase(clientLabel);

function Harness() {
  const currentWorkspace = useTripWorkspace({ supabase });
  useEffect(() => {
    workspace = currentWorkspace;
    document.documentElement.dataset.hookReady = currentWorkspace.isSessionReady ? "true" : "false";
  }, [currentWorkspace]);
  return React.createElement("main", { id: "hook-mounted" }, "useTripWorkspace mounted");
}

root = createRoot(document.getElementById("root"));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
await act(async () => {
  root.render(React.createElement(Harness));
});

const waitForSession = async () => {
  const deadline = Date.now() + 8000;
  while (!workspace?.isSessionReady && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  if (!workspace?.isSessionReady) throw new Error(`${clientLabel} Hook session did not become ready`);
};

const makeCard = (id, title, desc) => ({
  id,
  time: "09:00",
  departureTime: "10:00",
  title,
  type: "景點",
  typeColor: "#4f86c6",
  desc,
  location: "測試地點",
});

const baseInput = {
  title: "Lease race fixture",
  departureDate: "2027-02-09",
  dayCount: 3,
  showLunarDate: false,
  mode: "guided",
  participants: ["A", "B"],
  participantEmailMap: {},
  isPublic: false,
  editorEmails: [],
  currencyCode: "TWD",
  currencySymbol: "NT$",
};

const makeRecord = (scenario) => {
  const record = createTripRecord(baseInput, () => TRIP_ID);
  const daysData = scenario === "A"
    ? { "1": [], "2": [], "3": [] }
    : { "1": [], "2": [], "3": [makeCard("shared-d3-card", "D3 原始卡片", "base-v1")] };
  record.detail.content.daysData = daysData;
  record.meta.dayCount = 3;
  record.updatedAt = "2026-11-30T00:00:00.000Z";
  record.cloudUpdatedAt = record.updatedAt;
  return record;
};

const setWorkspaceRecord = async (record) => {
  await act(async () => {
    workspace.setTripOptions([record.meta]);
    workspace.setSelectedTripId(record.meta.id);
    workspace.setCurrentTrip(record.detail);
    workspace.setIsLoading(false);
  });
  const deadline = Date.now() + 5000;
  while ((!workspace.adminProfile || !workspace.hasEditPermission) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  if (workspace.adminProfile?.role !== "super_admin" || !workspace.hasEditPermission) {
    throw new Error(`${clientLabel} Hook did not resolve Fake Cloud super_admin profile`);
  }
};

const readWorkspaceSnapshot = () => ({
  isSessionReady: workspace?.isSessionReady,
  userId: workspace?.userId,
  userEmail: workspace?.userEmail,
  selectedTripId: workspace?.selectedTripId,
  selectedTripMeta: workspace?.selectedTripMeta,
  currentTripId: workspace?.currentTrip?.id ?? null,
  adminRole: workspace?.adminProfile?.role ?? null,
  hasEditPermission: workspace?.hasEditPermission,
  role: workspace?.role,
  isOnline: workspace?.isOnline,
});

const readLocalSnapshot = () => {
  const stored = readStoredTripRecords().find((record) => record.meta.id === TRIP_ID) ?? null;
  const pending = readItinerarySyncState(TRIP_ID);
  return {
    storedRecord: stored,
    daysData: stored?.detail.content.daysData ?? null,
    pending,
    rawTripStorage: localStorage.getItem("travel_companion_custom_trips"),
    rawPendingStorage: localStorage.getItem(`travel_companion_itinerary_sync_${TRIP_ID}`),
  };
};

const api = {
  clientLabel,
  clientId: ITINERARY_EDIT_CLIENT_ID,
  async waitReady() { await waitForSession(); return { clientId: ITINERARY_EDIT_CLIENT_ID }; },
  async seed(scenario) {
    const record = makeRecord(scenario);
    await jsonFetch("seed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ record }),
    });
    localStorage.clear();
    upsertStoredTripRecord(record);
    await setWorkspaceRecord(record);
    await new Promise((resolve) => setTimeout(resolve, 250));
    await act(async () => { workspace.setCurrentTrip(record.detail); });
    return { clientId: ITINERARY_EDIT_CLIENT_ID, record, local: readLocalSnapshot() };
  },
  async attach() {
    const state = await jsonFetch("state");
    if (!state.record) throw new Error("Fake Cloud has no seeded Trip");
    await setWorkspaceRecord(state.record);
    await new Promise((resolve) => setTimeout(resolve, 250));
    await act(async () => { workspace.setCurrentTrip(state.record.detail); });
    return { clientId: ITINERARY_EDIT_CLIENT_ID, record: state.record };
  },
  async acquireLease() {
    const claim = await claimItineraryCardEditLease(supabase, TRIP_ID, "__trip__");
    if (!claim.acquired || claim.ownerClientId !== ITINERARY_EDIT_CLIENT_ID) {
      throw new Error("A could not acquire the real Lease service claim");
    }
    setLocallyHeldTripEditorLease(TRIP_ID, true);
    return { claim, clientId: ITINERARY_EDIT_CLIENT_ID };
  },
  async saveA(daysData) {
    const nextTrip = {
      ...workspace.currentTrip,
      content: { ...workspace.currentTrip.content, daysData },
    };
    let saveResult;
    await act(async () => { saveResult = await workspace.saveItineraryTripDetail(nextTrip); });
    const cloudRecord = await getCloudTripRecord(supabase, TRIP_ID);
    const cloudVersion = await readItineraryCloudVersion(supabase, TRIP_ID);
    return {
      saveResult,
      workspace: readWorkspaceSnapshot(),
      cloudVersion,
      cloudRecord,
      local: readLocalSnapshot(),
    };
  },
  async updateBToTwoDays() {
    const input = {
      ...baseInput,
      dayCount: 2,
      title: workspace.currentTrip.title,
      departureDate: workspace.currentTrip.departureDate,
      mode: workspace.currentTrip.content.mode || "guided",
      participants: ["A", "B"],
      participantEmailMap: {},
      editorEmails: [],
      currencyCode: "TWD",
      currencySymbol: "NT$",
    };
    let error = null;
    await act(async () => {
      try { await workspace.updateTrip(input, false); }
      catch (caught) { error = { name: caught?.name || "Error", message: caught?.message || String(caught) }; }
    });
    return { error, local: readLocalSnapshot() };
  },
  async reconcile() {
    let selectedTripRemoved = null;
    await act(async () => { selectedTripRemoved = await workspace.reconcileTripWorkspace(); });
    return { selectedTripRemoved, local: readLocalSnapshot() };
  },
  async releaseLease() {
    await releaseItineraryCardEditLease(supabase, TRIP_ID, "__trip__");
    setLocallyHeldTripEditorLease(TRIP_ID, false);
    return { released: true, clientId: ITINERARY_EDIT_CLIENT_ID };
  },
  readLocal() { return readLocalSnapshot(); },
  async readCloud() {
    return {
      version: await readItineraryCloudVersion(supabase, TRIP_ID),
      record: await getCloudTripRecord(supabase, TRIP_ID),
    };
  },
  async destroy() {
    await act(async () => root.unmount());
    return { unmounted: true };
  },
};

await waitForSession();
window.__raceApi = api;
document.documentElement.dataset.hookReady = "true";
