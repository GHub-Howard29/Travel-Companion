import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "vite";
import { saveItineraryDaysToCloud, ItineraryCloudVersionConflictError } from "../src/services/itineraryCloudSaveService.ts";
import { createNonItineraryTripCloudRecord, saveNonItineraryTripCloudFields } from "../src/services/nonItineraryTripCloudSave.ts";

const input = {
  tripId: "trip-test",
  clientId: "client-test",
  expectedVersion: 4,
  daysData: { "1": [{ id: "card-1", title: "test" }] },
  operationId: "operation-test",
};
const expectedArgs = {
  p_trip_id: input.tripId,
  p_client_id: input.clientId,
  p_expected_version: input.expectedVersion,
  p_days_data: input.daysData,
  p_operation_id: input.operationId,
};

const createRpcClient = (data, error = null) => ({
  rpc: async (name, args) => {
    assert.equal(name, "tc_save_itinerary_days");
    assert.deepEqual(args, expectedArgs);
    return { data, error };
  },
});

const saved = await saveItineraryDaysToCloud(createRpcClient([{
  saved: true,
  current_version: 5,
  updated_at: "2026-11-21T00:00:00.000Z",
}]), input);
assert.deepEqual(saved, {
  saved: true,
  currentVersion: 5,
  updatedAt: "2026-11-21T00:00:00.000Z",
});

await assert.rejects(
  saveItineraryDaysToCloud(createRpcClient([{
    saved: false,
    current_version: 5,
    updated_at: null,
  }]), input),
  (error) => error instanceof ItineraryCloudVersionConflictError && error.currentVersion === 5,
);
await assert.rejects(
  saveItineraryDaysToCloud(createRpcClient(null, new Error("rpc rejected")), input),
  /rpc rejected/,
);
await assert.rejects(
  saveItineraryDaysToCloud(createRpcClient({ saved: true, current_version: "bad", updated_at: "now" }), input),
  /回應格式錯誤/,
);
await assert.rejects(
  saveItineraryDaysToCloud(createRpcClient([{
    saved: true,
    current_version: 5,
    updated_at: null,
  }]), input),
  /未回傳確認時間/,
);
await assert.rejects(
  saveItineraryDaysToCloud(createRpcClient([]), { ...input, expectedVersion: 0 }),
  /版本基準無效/,
);

const latestCloudRecord = {
  meta: { id: "trip-test", title: "Fresh title" },
  detail: {
    id: "trip-test",
    content: {
      days: [1],
      daysData: { "1": [{ id: "fresh-card" }] },
      checklistData: [],
      otherInfoFolders: [],
      mode: "guided",
    },
  },
  updatedAt: "2026-11-21T00:00:00.000Z",
  cloudUpdatedAt: "2026-11-21T00:00:00.000Z",
};
const patch = { otherInfoFolders: [{ id: "folder-1", name: "Travel" }] };
const merged = createNonItineraryTripCloudRecord(latestCloudRecord, patch);
assert.deepEqual(merged.detail.content.daysData, latestCloudRecord.detail.content.daysData);
assert.deepEqual(merged.detail.content.otherInfoFolders, patch.otherInfoFolders);
assert.notEqual(merged.updatedAt, latestCloudRecord.updatedAt);
assert.equal(merged.cloudUpdatedAt, latestCloudRecord.updatedAt);

assert.throws(
  () => createNonItineraryTripCloudRecord(latestCloudRecord, { daysData: { "1": [] } }),
  /只允許 Checklist／Other Info folders/,
);
assert.throws(
  () => createNonItineraryTripCloudRecord(latestCloudRecord, {}),
  /只允許 Checklist／Other Info folders/,
);

let readCount = 0;
let comparedRecord;
let comparedVersion;
const adapter = {
  readLatest: async (tripId) => {
    assert.equal(tripId, "trip-test");
    readCount += 1;
    return latestCloudRecord;
  },
  compareAndSwap: async (record, expectedUpdatedAt) => {
    comparedRecord = record;
    comparedVersion = expectedUpdatedAt;
    return record;
  },
};
const repositorySaved = await saveNonItineraryTripCloudFields("trip-test", patch, adapter);
assert.equal(readCount, 1);
assert.equal(comparedVersion, latestCloudRecord.updatedAt);
assert.deepEqual(comparedRecord.detail.content.daysData, latestCloudRecord.detail.content.daysData);
assert.deepEqual(repositorySaved.detail.content.otherInfoFolders, patch.otherInfoFolders);

await assert.rejects(
  saveNonItineraryTripCloudFields("trip-test", patch, {
    readLatest: async () => null,
    compareAndSwap: async () => {
      throw new Error("compareAndSwap should not run without a current row");
    },
  }),
  /找不到雲端旅程/,
);

await assert.rejects(
  saveNonItineraryTripCloudFields("trip-test", patch, {
    readLatest: async () => latestCloudRecord,
    compareAndSwap: async () => {
      throw new Error("Trip row changed after the current client loaded it");
    },
  }),
  /Trip row changed/,
  "a concurrent itinerary update must fail CAS rather than overwrite fresh daysData",
);

const service = readFileSync(new URL("../src/services/itineraryCloudSaveService.ts", import.meta.url), "utf8");
assert.match(service, /tc_save_itinerary_days/);
assert.match(service, /p_expected_version/);
assert.doesNotMatch(service, /\.from\(["']trips["']\)\s*\.update/);

const cloudService = readFileSync(new URL("../src/services/tripCloudService.ts", import.meta.url), "utf8");
assert.match(cloudService, /updateCloudTripNonItineraryFields/);
assert.match(cloudService, /readLatest:.*getCloudTripRecord/s);
assert.match(cloudService, /compareAndSwap:.*updateCloudTripRecord/s);
assert.match(cloudService, /const rawLatest = response\.data as RawCloudTripRow \| null/);
assert.match(cloudService, /daysData: rawLatestContent\.daysData/,
  "Metadata CAS must use the unmodified DB daysData snapshot, not a sanitized domain record");
assert.doesNotMatch(cloudService, /daysData: latest\.detail\.content\.daysData/);

const rawDaysDataSnapshot = {
  "1": [{
    id: "expired-travel-card",
    travelToNext: {
      mode: "drive",
      durationSeconds: 1800,
      expiresAt: "2020-01-01T00:00:00.000Z",
    },
    travelModeToNext: "transit",
  }],
};
const storedMetadataRecord = {
  meta: {
    id: "trip-test",
    title: "Updated title",
    departureDate: "2027-02-09",
    isPublic: true,
    participants: ["A"],
    currencyConfig: { code: "TWD", symbol: "NT$" },
    mode: "guided",
  },
  detail: {
    id: "trip-test",
    title: "Updated title",
    departureDate: "2027-02-09",
    isPublic: true,
    sidebarConfig: [],
    content: {
      days: [1],
      daysData: rawDaysDataSnapshot,
      mode: "guided",
      tripCoverPhoto: {
        source: "user-upload",
        storagePath: "s_74726970/s_74726970/700e8018-4ff8-43bb-9332-6701f7ac4b1a.webp",
        selectedAt: "2026-12-18T00:00:00.000Z",
        modified: true,
        width: 540,
        height: 1170,
        mime: "image/webp",
        size: 1000,
        transformation: "blurred-background-resized-and-webp-transcoded",
      },
    },
  },
  updatedAt: "2026-12-18T00:00:00.000Z",
  cloudUpdatedAt: "2026-12-17T00:00:00.000Z",
  editorEmails: [],
};

const rawSnapshotRow = {
  id: "trip-test",
  title: "Existing title",
  departure_date: "2027-02-09",
  is_public: true,
  participants: ["A"],
  currency_config: { code: "TWD", symbol: "NT$" },
  sidebar_config: [],
  content: {
    days: [1],
    daysData: rawDaysDataSnapshot,
    mode: "guided",
  },
  updated_at: "2026-12-17T00:00:00.000Z",
};
let selectedTripId;
let casPayload;
let casFilters = [];
const cloudSaveClient = {
  from: (table) => {
    assert.equal(table, "trips");
    return {
      select: (columns) => {
        assert.match(columns, /content/);
        return {
          eq: (_column, value) => {
            selectedTripId = value;
            return {
              maybeSingle: async () => ({ data: rawSnapshotRow, error: null }),
            };
          },
        };
      },
      update: (payload) => {
        casPayload = payload;
        return {
          eq: (column, value) => {
            casFilters.push([column, value]);
            return {
              eq: (versionColumn, versionValue) => {
                casFilters.push([versionColumn, versionValue]);
                return {
                  select: () => ({
                    maybeSingle: async () => ({
                      data: { ...rawSnapshotRow, ...payload, updated_at: "2026-12-18T00:00:01.000Z" },
                      error: null,
                    }),
                  }),
                };
              },
            };
          },
        };
      },
    };
  },
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
  },
  rpc: async () => ({ data: null, error: null }),
};

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { onLine: true },
});
const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true },
  appType: "custom",
});
try {
  const { updateCloudTripRecord } = await vite.ssrLoadModule("/src/services/tripCloudService.ts");
  const updatedMetadataRecord = await updateCloudTripRecord(
    cloudSaveClient,
    storedMetadataRecord,
    rawSnapshotRow.updated_at,
  );
  assert.equal(selectedTripId, storedMetadataRecord.meta.id);
  assert.deepEqual(
    casPayload.content.daysData,
    rawDaysDataSnapshot,
    "metadata-only CAS must keep the exact raw DB daysData despite expired travel estimates",
  );
  assert.equal(casPayload.content.daysData["1"][0].travelToNext.expiresAt, "2020-01-01T00:00:00.000Z");
  assert.equal(casPayload.content.daysData["1"][0].travelModeToNext, "transit");
  assert.deepEqual(
    casPayload.content.tripCoverPhoto,
    storedMetadataRecord.detail.content.tripCoverPhoto,
  );
  assert.deepEqual(casFilters, [
    ["id", "trip-test"],
    ["updated_at", rawSnapshotRow.updated_at],
  ]);
  assert.equal(updatedMetadataRecord.detail.content.daysData["1"][0].travelToNext, undefined,
    "The returned application view may continue sanitizing expired estimates after the raw DB value is preserved");
} finally {
  await vite.close();
  if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
  else delete globalThis.navigator;
}


const repository = readFileSync(new URL("../src/services/tripRepository.ts", import.meta.url), "utf8");
assert.match(repository, /既有 Trip 不可透過非版本 upsert 保存/);
assert.match(repository, /insertCloudTripRecord\(supabase, record\)/, "new Trip creation must retain the dedicated insert path");
assert.match(repository, /updateTripWithVersionRecovery\(/, "existing Trip metadata saves must use the current version-recovery and CAS path");
assert.match(repository, /update: \(version\) => updateCloudTripRecord\(supabase, record, version, diagnostics\)/, "metadata writes must retain the expected cloud version");
assert.match(repository, /updateCloudTripNonItineraryFields\(/, "Checklist and Other Info must use the dedicated non-itinerary save path");

console.log("ADR-001 S2 Cloud Save and non-itinerary Repository contract tests passed.");
