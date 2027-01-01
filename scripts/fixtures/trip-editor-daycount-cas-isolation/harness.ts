import React, { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import useTripWorkspace from "../../../src/hooks/useTripWorkspace.ts";
import { createTripRecord } from "../../../src/services/tripRepository.ts";
import { getCloudTripRecord, updateCloudTripRecord } from "../../../src/services/tripCloudService.ts";
import { readItineraryCloudVersion } from "../../../src/services/itineraryCloudSaveService.ts";
import {
  ITINERARY_EDIT_CLIENT_ID,
  claimItineraryCardEditLease,
  releaseItineraryCardEditLease,
  isLocallyHeldTripEditorLease,
  setLocallyHeldTripEditorLease,
} from "../../../src/services/itineraryCardEditLeaseService.ts";
import { readStoredTripRecords, upsertStoredTripRecord } from "../../../src/storage/tripStorage.ts";
import { readItinerarySyncState, writeItinerarySyncState } from "../../../src/storage/itinerarySyncStorage.ts";
import { createPendingItinerarySyncState } from "../../../src/services/itinerarySync.ts";
import {
  isItineraryTripWriteInProgress,
  runWithItineraryTripWriteCoordinator,
} from "../../../src/services/itineraryTripWriteCoordinator.ts";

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
    this.singleResult = false;
    this.updatePayload = null;
  }
  select() { return this; }
  update(payload) { this.updatePayload = payload; return this; }
  eq(key, value) { this.filters[key] = value; return this; }
  order() { return this; }
  limit() { return this; }
  range() { return this; }
  in(key, value) { this.filters[key] = value; return this; }
  is(key, value) { this.filters[key] = value; return this; }
  maybeSingle() { this.singleResult = true; return Promise.resolve(this.execute()).then((result) => ({ data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data, error: result.error })); }
  single() { this.singleResult = true; return Promise.resolve(this.execute()).then((result) => ({ data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data, error: result.error })); }
  then(resolve, reject) { return this.execute().then(resolve, reject); }
  async execute() {
    if (this.updatePayload) {
      return fetch(endpoint("update"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ filters: this.filters, payload: this.updatePayload }),
      }).then((response) => response.json());
    }
    const params = new URLSearchParams({
      table: this.table,
      client: this.clientId,
      single: String(this.singleResult),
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
          async remove(paths) {
            const response = await jsonFetch("storage-remove", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ paths }),
            });
            return response.result;
          },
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

const makeCard = (id, title, desc, extra = {}) => ({
  id,
  time: "09:00",
  departureTime: "10:00",
  title,
  type: "景點",
  typeColor: "#4f86c6",
  desc,
  location: "測試地點",
  ...extra,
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
  const dayCount = scenario === "shrink" ? 4 : 3;
  const record = createTripRecord({ ...baseInput, dayCount }, () => TRIP_ID);
  const daysData = scenario === "A"
    ? { "1": [], "2": [], "3": [] }
    : scenario === "shrink"
      ? { "1": [], "2": [], "3": [], "4": [] }
      : { "1": [], "2": [], "3": [makeCard("shared-d3-card", "D3 原始卡片", "base-v1")] };
  record.detail.content.daysData = daysData;
  record.meta.dayCount = dayCount;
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
  const deadline = Date.now() + 8000;
  while (
    (workspace.selectedTripId !== record.meta.id || !workspace.isSessionReady ||
      workspace.adminProfile?.role !== "super_admin" || !workspace.hasEditPermission) &&
    Date.now() < deadline
  ) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  if (workspace.selectedTripId !== record.meta.id || !workspace.isSessionReady ||
    workspace.adminProfile?.role !== "super_admin" || !workspace.hasEditPermission) {
    throw new Error(`${clientLabel} Hook did not resolve Fake Cloud super_admin profile: ${JSON.stringify(readWorkspaceSnapshot())}`);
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
  async readLocal() { return readLocalSnapshot(); },
  async readCloud() {
    const record = await getCloudTripRecord(supabase, TRIP_ID);
    return { record, version: await readItineraryCloudVersion(supabase, TRIP_ID) };
  },
  async updateTripHydrationFailure() {
    const cloudRecord = await getCloudTripRecord(supabase, TRIP_ID);
    if (!cloudRecord) throw new Error("Seeded Cloud Trip is not readable");
    const knownMapping = { A: "a@example.invalid", B: "b@example.invalid" };
    const record = {
      ...cloudRecord,
      meta: { ...cloudRecord.meta, title: "Metadata CAS hydration fallback", participantEmailMap: knownMapping },
      detail: {
        ...cloudRecord.detail,
        title: "Metadata CAS hydration fallback",
        content: { ...cloudRecord.detail.content, participantEmailMap: knownMapping },
      },
      editorEmails: [],
    };
    const events = [];
    const result = await updateCloudTripRecord(
      supabase,
      record,
      cloudRecord.updatedAt,
      { stage: "test_hydration_failure", record: (event, data) => events.push({ event, ...data }) },
      async () => { throw new Error("Injected participant mapping hydration failure"); },
    );
    return { error: null, cloudRecord: result, events };
  },
  async seed(seedInput, options = {}) {
    await waitForSession();
    const scenario = typeof seedInput === "object" ? seedInput.scenario : seedInput;
    if (typeof seedInput === "object") options = seedInput.options ?? {};
    const record = makeRecord(scenario);
    if (scenario === "A") {
      record.detail.content.daysData = {
        "1": [makeCard("existing-day-one-card", "D1 原始卡片", "base D1", options.coverPhotoPath ? {
          coverPhoto: {
            storagePath: options.coverPhotoPath,
            selectedAt: new Date().toISOString(),
            modified: true,
            width: 640,
            height: 640,
            mime: "image/webp",
            size: 1024,
            source: "user-upload",
            transformation: "blurred-background-resized-and-webp-transcoded",
          },
        } : {})],
        "2": [],
        "3": [],
      };
    }
    if (scenario === "M-01") {
      const place = (placeId) => ({ placeId });
      record.detail.content.daysData = {
        "1": [
          makeCard("route-a", "A", "base A", { place: place("place-aaaaaaaaa"), location: "A", travelModeToNext: "drive", travelToNext: {
            mode: "drive", durationSeconds: 600, distanceMeters: 5000,
            originKey: "place:place-aaaaaaaaa", destinationKey: "place:place-bbbbbbbbb",
            queriedAt: "2026-12-01T00:00:00.000Z", expiresAt: "2099-12-01T00:00:00.000Z",
          } }),
          makeCard("route-b", "舊 B", "base B", { place: place("place-bbbbbbbbb"), location: "舊 B", travelModeToNext: "drive", travelToNext: {
            mode: "drive", durationSeconds: 600, distanceMeters: 5000,
            originKey: "place:place-bbbbbbbbb", destinationKey: "place:place-ccccccccc",
            queriedAt: "2026-12-01T00:00:00.000Z", expiresAt: "2099-12-01T00:00:00.000Z",
          } }),
          makeCard("route-c", "C", "base C", { place: place("place-ccccccccc"), location: "C" }),
        ],
        "2": [],
        "3": [],
      };
    }
    const seedResponse = await jsonFetch("seed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        record,
        blockSaveRpc: options.blockSaveRpc === true,
        blockMetadataCas: options.blockMetadataCas === true,
        failNextSaveRpc: options.failNextSaveRpc,
        failNextMetadataCas: options.failNextMetadataCas,
        failParticipantMapOnCall: options.failParticipantMapOnCall,
        failReadbackVersionAfterSaveFailure: options.failReadbackVersionAfterSaveFailure === true,
        failNextVersionRead: options.failNextVersionRead ?? null,
        failPostMetadataVersionReadAfterCas: options.failPostMetadataVersionReadAfterCas === true,
        storageRemoveResult: options.storageRemoveResult ?? { data: [], error: null },
        coverPhotoPath: options.coverPhotoPath ?? null,
      }),
    });
    localStorage.clear();
    upsertStoredTripRecord(record);
    const seededRecord = scenario === "M-01"
      ? await getCloudTripRecord(supabase, TRIP_ID)
      : record;
    if (!seededRecord) throw new Error(`Seeded ${scenario} Cloud Trip is not readable`);
    await setWorkspaceRecord(seededRecord);
    await new Promise((resolve) => setTimeout(resolve, 250));
    await act(async () => { workspace.setCurrentTrip(seededRecord.detail); });
    return { clientId: ITINERARY_EDIT_CLIENT_ID, seedResponse, seededRecord };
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
    let saveError = null;
    await act(async () => {
      try {
        saveResult = await workspace.saveItineraryTripDetail(nextTrip);
      } catch (error) {
        saveError = { name: error?.name || "Error", message: error?.message || String(error) };
      }
    });
    const cloudRecord = await getCloudTripRecord(supabase, TRIP_ID);
    const cloudVersion = await readItineraryCloudVersion(supabase, TRIP_ID);
    return {
      saveResult,
      error: saveError,
      workspace: readWorkspaceSnapshot(),
      cloudVersion,
      cloudRecord,
      local: readLocalSnapshot(),
    };
  },
  async saveEditedMiddleCardWithRecalculation() {
    const currentTrip = workspace.currentTrip;
    const currentDaysData = currentTrip.content.daysData;
    const dayKey = "1";
    const storedBeforeSave = readStoredTripRecords().find((record) => record.meta.id === TRIP_ID) ?? null;
    const cloudBeforeSave = await getCloudTripRecord(supabase, TRIP_ID);
    const preSaveCardIds = {
      hook: (currentDaysData[dayKey] ?? []).map((item) => item.id),
      local: (storedBeforeSave?.detail.content.daysData[dayKey] ?? []).map((item) => item.id),
      cloud: (cloudBeforeSave?.detail.content.daysData[dayKey] ?? []).map((item) => item.id),
      workspace: readWorkspaceSnapshot(),
    };
    if (!["route-a", "route-b", "route-c"].every((id) =>
      preSaveCardIds.hook.includes(id) &&
      preSaveCardIds.cloud.includes(id))) {
      throw new Error(`M-01 Hook/Cloud pre-save data diverged: ${JSON.stringify(preSaveCardIds)}`);
    }
    if (!storedBeforeSave || !["route-a", "route-b", "route-c"].every((id) => preSaveCardIds.local.includes(id))) {
      upsertStoredTripRecord(cloudBeforeSave);
    }
    const localForSave = readStoredTripRecords().find((record) => record.meta.id === TRIP_ID);
    if (!localForSave || !["route-a", "route-b", "route-c"].every((id) => (localForSave.detail.content.daysData[dayKey] ?? []).some((item) => item.id === id))) {
      throw new Error(`M-01 local Trip cache could not be initialized from the Fake Cloud seed: ${JSON.stringify(preSaveCardIds)}`);
    }
    const baseDaysData = currentDaysData;
    const baseItems = currentDaysData[dayKey] ?? [];
    const routeCardIds = baseItems.map((item) => item.id);
    if (!["route-a", "route-b", "route-c"].every((id) => routeCardIds.includes(id))) {
      throw new Error(`M-01 fixture did not hydrate A/B/C into the Hook: ${JSON.stringify({ routeCardIds, workspace: readWorkspaceSnapshot() })}`);
    }
    const target = baseItems.find((item) => item.id === "route-b");
    if (!target) throw new Error("M-01 fixture is missing middle card B");
    const newPlaceId = "place-bnewbbbb";
    const localItems = baseItems.map((item) => item.id === "route-b"
      ? { ...item, place: { placeId: newPlaceId }, location: "新 B" }
      : item);
    const nextTrip = {
      ...currentTrip,
      content: { ...currentTrip.content, daysData: { ...currentDaysData, [dayKey]: localItems } },
    };
    let recalculationInput = null;
    let recalculationOutput = null;
    let saveResult;
    const nextTripCardIds = (nextTrip.content.daysData[dayKey] ?? []).map((item) => item.id);
    await act(async () => {
      saveResult = await workspace.saveItineraryTripDetail(nextTrip, baseDaysData, {
        recalculateRouteSegments: async (mergedDaysData) => {
          recalculationInput = JSON.parse(JSON.stringify(mergedDaysData));
          recalculationOutput = null;
          const items = [...mergedDaysData[dayKey]];
          const bIndex = items.findIndex((item) => item.id === "route-b");
          const cIndex = items.findIndex((item) => item.id === "route-c");
          if (bIndex < 0 || cIndex < 0) throw new Error("M-01 final merged B/C nodes are missing");
          const estimate = {
            mode: "drive",
            durationSeconds: 900,
            distanceMeters: 12000,
            originKey: "place:place-bnewbbbb",
            destinationKey: "place:place-ccccccccc",
            queriedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
          };
          items[bIndex] = { ...items[bIndex], travelModeToNext: "drive", travelToNext: estimate };
          recalculationOutput = { ...mergedDaysData, [dayKey]: items };
          return { daysData: recalculationOutput, routeEstimateDiagnostics: [] };
        },
      });
    });
    const cloudRecord = await getCloudTripRecord(supabase, TRIP_ID);
    const cloudVersion = await readItineraryCloudVersion(supabase, TRIP_ID);
    return {
      saveResult,
      nextTripCardIds,
      recalculationInput,
      recalculationOutput,
      cloudVersion,
      cloudRecord,
      local: readLocalSnapshot(),
    };
  },
  async startAutosyncToFourDays() {
    const currentPending = readItinerarySyncState(TRIP_ID);
    const nextTrip = {
      ...workspace.currentTrip,
      content: {
        ...workspace.currentTrip.content,
        daysData: currentPending?.pendingDaysData ?? workspace.currentTrip.content.daysData,
      },
    };
    const promise = workspace.saveItineraryTripDetail(nextTrip, undefined, { sourcePendingRevision: currentPending?.revision });
    void promise.then(
      (result) => localStorage.setItem("__autosyncResult", JSON.stringify({ result })),
      (error) => localStorage.setItem("__autosyncResult", JSON.stringify({ error: { name: error?.name || "Error", message: error?.message || String(error) } })),
    );
    return { started: true, sourcePendingRevision: currentPending?.revision };
  },
  async replacePendingRevisionWithNewCard() {
    const current = readItinerarySyncState(TRIP_ID);
    if (!current || current.status !== "pending") throw new Error("Expected an active Pending revision");
    const nextDaysData = {
      ...current.pendingDaysData,
      "1": [{ id: "newer-r2-card", title: "Newer R2 card", time: "14:00" }],
    };
    const next = createPendingItinerarySyncState(
      TRIP_ID,
      current.baseCloudUpdatedAt,
      current.baseDaysData,
      nextDaysData,
      current,
      current.baseCloudVersion,
    );
    writeItinerarySyncState(next);
    return { oldRevision: current.revision, newRevision: next.revision, newDaysData: next.pendingDaysData };
  },
  async updateTripToFourDays() {
    const storedRecord = readStoredTripRecords().find((record) => record.meta.id === TRIP_ID) ?? null;
    if (!storedRecord) throw new Error("No local Trip is available for Editor retry");
    if (!workspace.currentTrip || workspace.selectedTripId !== TRIP_ID ||
        workspace.adminProfile?.role !== "super_admin" || !workspace.hasEditPermission) {
      await setWorkspaceRecord(storedRecord);
    }
    const currentTrip = workspace.currentTrip ?? storedRecord.detail;
    const input = {
      ...baseInput,
      dayCount: 4,
      title: currentTrip.title ?? baseInput.title,
      departureDate: currentTrip.departureDate ?? baseInput.departureDate,
      mode: currentTrip.content.mode || "guided",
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
  async autosyncToFourDays() {
    const currentPending = readItinerarySyncState(TRIP_ID);
    const nextTrip = {
      ...workspace.currentTrip,
      content: {
        ...workspace.currentTrip.content,
        daysData: currentPending?.pendingDaysData ?? { "1": [], "2": [], "3": [], "4": [] },
      },
    };
    const promise = workspace.saveItineraryTripDetail(nextTrip, undefined, { sourcePendingRevision: currentPending?.revision });
    void promise.then(
      (result) => { localStorage.setItem("__autosyncResult", JSON.stringify({ result })); },
      (error) => { localStorage.setItem("__autosyncResult", JSON.stringify({ error: { name: error?.name || "Error", message: error?.message || String(error) } })); },
    );
    return { started: true, pendingRevision: currentPending?.revision, pendingStatus: currentPending?.status, locallyHeldLease: isLocallyHeldTripEditorLease(TRIP_ID), leaseOwner: await jsonFetch("state").then((s) => s.leaseOwner) };
  },
  async startUpdateTripToFourDays() {
    const input = {
      ...baseInput,
      dayCount: 4,
      title: workspace.currentTrip.title,
      departureDate: workspace.currentTrip.departureDate,
      mode: workspace.currentTrip.content.mode || "guided",
      participants: ["A", "B"],
      participantEmailMap: {},
      editorEmails: [],
      currencyCode: "TWD",
      currencySymbol: "NT$",
    };
    const promise = workspace.updateTrip(input, false).then(
      () => localStorage.setItem("__coordinatedEditorResult", JSON.stringify({ error: null })),
      (error) => localStorage.setItem("__coordinatedEditorResult", JSON.stringify({
        error: { name: error?.name || "Error", message: error?.message || String(error) },
      })),
    );
    return {
      started: true,
      coordinatorInProgress: isItineraryTripWriteInProgress(TRIP_ID),
      currentTripDayCount: workspace.currentTrip.content.days.length,
      pending: readItinerarySyncState(TRIP_ID),
      promiseStarted: Boolean(promise),
    };
  },
  async readCoordinatedEditorResult() {
    return localStorage.getItem("__coordinatedEditorResult");
  },
  async readReconciledPendingState() {
    return readItinerarySyncState(TRIP_ID);
  },
  async readReconciledStoredTrip() {
    return readStoredTripRecords().find((record) => record.meta.id === TRIP_ID) ?? null;
  },
  async holdCoordinatorForEditorTest() {
    let release;
    let signalEntered;
    const entered = new Promise((resolve) => { signalEntered = resolve; });
    const gate = new Promise((resolve) => { release = resolve; });
    const holder = runWithItineraryTripWriteCoordinator(TRIP_ID, async () => {
      signalEntered();
      await gate;
    });
    await entered;
    (window as typeof window & { __tcCoordinatorGate?: { release: () => void } }).__tcCoordinatorGate = { release };
    void holder.finally(() => {
      delete (window as typeof window & { __tcCoordinatorGate?: { release: () => void } }).__tcCoordinatorGate;
    });
    return { held: isItineraryTripWriteInProgress(TRIP_ID) };
  },
  async releaseCoordinatorForEditorTest() {
    const gate = (window as typeof window & { __tcCoordinatorGate?: { release: () => void } }).__tcCoordinatorGate;
    if (!gate) throw new Error("The test coordinator gate is not held");
    gate.release();
    return { released: true };
  },
  async readLeaseCoordinatorStatus() {
    return {
      coordinatorInProgress: isItineraryTripWriteInProgress(TRIP_ID),
      locallyHeldLease: isLocallyHeldTripEditorLease(TRIP_ID),
    };
  },
  async releaseRemoteLease() {
    return jsonFetch("release-remote-lease", { method: "POST" });
  },
  async updateTripToThreeDays() {
    const input = {
      ...baseInput,
      dayCount: 3,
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
  async releaseSaveRpc() {
    await jsonFetch("release-save", { method: "POST" });
    return { released: true };
  },
  async releaseMetadataCas() {
    await jsonFetch("release-cas", { method: "POST" });
    return { released: true };
  },
  async reconcile() {
    let selectedTripRemoved = null;
    await act(async () => { selectedTripRemoved = await workspace.reconcileTripWorkspace(); });
    return { selectedTripRemoved, local: readLocalSnapshot() };
  },
  async reconcileAndReadPending() {
    let selectedTripRemoved = null;
    await act(async () => { selectedTripRemoved = await workspace.reconcileTripWorkspace(); });
    return {
      selectedTripRemoved,
      pending: readItinerarySyncState(TRIP_ID),
      storedTrip: readStoredTripRecords().find((record) => record.meta.id === TRIP_ID) ?? null,
    };
  },
  async armReconciliationVersionReadFailure() {
    await jsonFetch("fail-next-version-read", { method: "POST" });
    return { armed: true };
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
