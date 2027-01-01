import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE_ROOT = path.join(ROOT, "scripts/fixtures/trip-editor-daycount-cas-isolation");
const HARNESS_URL = "/index.html";
const CHROME_EXE = process.env.TC_CHROME_EXE ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const NODE_REQUIRED = "v22.23.2";
const TRIP_ID = "trip-daysdata-lease-race-fixture";
const OUTPUT_ROOT = path.join(ROOT, "tmp");

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => new Date().toISOString();
const cloud = {
  record: null,
  initialSnapshot: null,
  initialSnapshotUpdatedAt: null,
  version: 1,
  updatedAt: null,
  leaseOwner: null,
  staleNextClients: new Set(),
  blockSaveRpc: false,
  releaseSaveRpc: null,
  failNextSaveRpc: null,
  failNextMetadataCas: null,
  blockMetadataCas: false,
  releaseMetadataCas: null,
  participantMapCallCount: 0,
  failParticipantMapOnCall: null,
  failReadbackVersionAfterSaveFailure: false,
  failNextVersionRead: null,
  failPostMetadataVersionReadAfterCas: false,
  activeMutations: 0,
  logs: [],
  storageRemoveResult: { data: [], error: null },
};

const log = (event) => cloud.logs.push({ at: now(), ...event });
const rowFromRecord = (record, updatedAt) => record ? ({
  id: record.meta.id,
  title: record.meta.title,
  departure_date: record.meta.departureDate,
  is_public: record.meta.isPublic ?? record.detail.isPublic,
  participants: record.meta.participants,
  currency_config: record.meta.currencyConfig,
  sidebar_config: record.detail.sidebarConfig,
  content: record.detail.content,
  updated_at: updatedAt || record.updatedAt,
}) : null;

const sendJson = (response, status, value) => {
  response.statusCode = status;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.end(JSON.stringify(value));
};

const readJsonBody = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
};

const fakeCloudPlugin = {
  name: "tc-isolated-fake-cloud-lease",
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      const url = new URL(request.url || "/", "http://127.0.0.1");
      if (!url.pathname.startsWith("/__race/")) return next();
      const tracksMutation = request.method === "POST" && url.pathname !== "/__race/restore";
      if (tracksMutation) cloud.activeMutations += 1;
      try {
        if (url.pathname === "/__race/seed" && request.method === "POST") {
          const body = await readJsonBody(request);
          if (body.coverPhotoPath) {
            const card = body.record.detail.content.daysData?.["1"]?.find((item) => item.id === "existing-day-one-card");
            if (!card) return sendJson(response, 400, { error: "Cover photo fixture card is missing" });
            card.coverPhoto = {
              storagePath: body.coverPhotoPath,
              selectedAt: new Date().toISOString(),
              modified: true,
              width: 640,
              height: 640,
              mime: "image/webp",
              size: 1024,
              source: "user-upload",
              transformation: "blurred-background-resized-and-webp-transcoded",
            };
          }
          cloud.record = clone(body.record);
          cloud.initialSnapshot = clone(body.record);
          cloud.initialSnapshotUpdatedAt = body.record.updatedAt;
          cloud.version = 1;
          cloud.updatedAt = body.record.updatedAt;
          cloud.leaseOwner = null;
          cloud.staleNextClients.clear();
          cloud.blockSaveRpc = body.blockSaveRpc === true;
          cloud.releaseSaveRpc = null;
          cloud.failNextSaveRpc = body.failNextSaveRpc ?? null;
          cloud.failNextMetadataCas = body.failNextMetadataCas ?? null;
          cloud.blockMetadataCas = body.blockMetadataCas === true;
          cloud.releaseMetadataCas = null;
          cloud.participantMapCallCount = 0;
          cloud.failParticipantMapOnCall = Number.isSafeInteger(body.failParticipantMapOnCall) ? body.failParticipantMapOnCall : null;
          cloud.failReadbackVersionAfterSaveFailure = body.failReadbackVersionAfterSaveFailure === true;
          cloud.failNextVersionRead = body.failNextVersionRead ?? null;
          cloud.failPostMetadataVersionReadAfterCas = body.failPostMetadataVersionReadAfterCas === true;
          cloud.storageRemoveResult = body.storageRemoveResult ?? { data: [], error: null };
          cloud.logs = [];
          log({ kind: "seed", storageRemoveResult: clone(cloud.storageRemoveResult), version: cloud.version, snapshot: clone(cloud.record), blockSaveRpc: cloud.blockSaveRpc, requestedBlockSaveRpc: body.blockSaveRpc, requestedBlockMetadataCas: body.blockMetadataCas });
          return sendJson(response, 200, { ok: true, blockSaveRpc: cloud.blockSaveRpc, received: { blockSaveRpc: body.blockSaveRpc, blockMetadataCas: body.blockMetadataCas, failNextSaveRpc: body.failNextSaveRpc, failNextMetadataCas: body.failNextMetadataCas, failNextVersionRead: body.failNextVersionRead, failReadbackVersionAfterSaveFailure: body.failReadbackVersionAfterSaveFailure, failPostMetadataVersionReadAfterCas: body.failPostMetadataVersionReadAfterCas, storageRemoveResult: body.storageRemoveResult, seededCoverPhotoPath: body.coverPhotoPath } });
        }
        if (url.pathname === "/__race/fail-next-version-read" && request.method === "POST") {
          cloud.failNextVersionRead = "reconciliation_version_read_failure";
          log({ kind: "reconciliation_version_read_failure_armed" });
          return sendJson(response, 200, { ok: true });
        }
        if (url.pathname === "/__race/hold-remote-lease" && request.method === "POST") {
          cloud.leaseOwner = { ownerUserId: "remote-fake-user", ownerClientId: "remote-device-client" };
          log({ kind: "remote_lease_hold", leaseOwner: clone(cloud.leaseOwner) });
          return sendJson(response, 200, { ok: true, leaseOwner: clone(cloud.leaseOwner) });
        }
        if (url.pathname === "/__race/release-remote-lease" && request.method === "POST") {
          if (cloud.leaseOwner?.ownerClientId === "remote-device-client") cloud.leaseOwner = null;
          log({ kind: "remote_lease_release", leaseOwner: clone(cloud.leaseOwner) });
          return sendJson(response, 200, { ok: true, leaseOwner: clone(cloud.leaseOwner) });
        }
        if (url.pathname === "/__race/remote-update" && request.method === "POST") {
          const body = await readJsonBody(request);
          if (!cloud.record) return sendJson(response, 404, { error: "No seeded Cloud Trip" });
          const dayKey = String(body.dayKey ?? "1");
          const cards = cloud.record.detail.content.daysData?.[dayKey];
          if (!Array.isArray(cards)) return sendJson(response, 400, { error: "Remote update day does not exist" });
          const target = cards.find((item) => item.id === body.cardId);
          if (!target) return sendJson(response, 404, { error: "Remote update card does not exist" });
          const field = body.field === "desc" ? "desc" : "title";
          target[field] = String(body.value);
          cloud.version += 1;
          cloud.updatedAt = now();
          cloud.record.updatedAt = cloud.updatedAt;
          cloud.record.cloudUpdatedAt = cloud.updatedAt;
          log({ kind: "remote_update", source: "another_device", dayKey, cardId: body.cardId, field, value: body.value, version: cloud.version, updatedAt: cloud.updatedAt });
          return sendJson(response, 200, { ok: true, record: clone(cloud.record), version: cloud.version, updatedAt: cloud.updatedAt });
        }
        if (url.pathname === "/__race/storage-remove" && request.method === "POST") {
          const body = await readJsonBody(request);
          log({ kind: "storage_remove", paths: clone(body.paths), result: clone(cloud.storageRemoveResult) });
          return sendJson(response, 200, { result: clone(cloud.storageRemoveResult) });
        }
        if (url.pathname === "/__race/release-save" && request.method === "POST") {
          const release = cloud.releaseSaveRpc;
          cloud.releaseSaveRpc = null;
          release?.();
          cloud.blockSaveRpc = false;
          log({ kind: "save_rpc_gate_released" });
          return sendJson(response, 200, { ok: true });
        }
        if (url.pathname === "/__race/release-cas" && request.method === "POST") {
          const release = cloud.releaseMetadataCas;
          cloud.releaseMetadataCas = null;
          release?.();
          cloud.blockMetadataCas = false;
          log({ kind: "metadata_cas_gate_released" });
          return sendJson(response, 200, { ok: true });
        }
        if (url.pathname === "/__race/update" && request.method === "POST") {
          const body = await readJsonBody(request);
          const existing = cloud.record;
          log({ kind: "metadata_cas_received", filters: clone(body.filters), payloadDayCount: body.payload?.content?.days?.length ?? null, currentUpdatedAt: cloud.updatedAt, currentVersion: cloud.version });
          const failureMode = cloud.failNextMetadataCas;
          cloud.failNextMetadataCas = null;
          if (failureMode === "before_commit") {
            log({ kind: "metadata_cas", result: "injected_db_error", filters: body.filters, committed: false });
            return sendJson(response, 200, { data: null, error: { message: "Injected Metadata CAS failure before commit" } });
          }
          if (!existing || body.filters?.id !== existing.meta.id || body.filters?.updated_at !== cloud.updatedAt) {
            log({ kind: "metadata_cas", result: "no_row_conflict", filters: body.filters });
            return sendJson(response, 200, { data: null, error: null });
          }
          const payload = body.payload;
          const isM01RouteScenario = existing.detail.content.daysData?.["1"]?.some((item) => item.id === "route-a") === true;
          const isCrossSessionRebaseScenario = existing.detail.content.daysData?.["1"]?.some((item) =>
            item.id === "existing-day-one-card" && item.desc === "Remote device update") === true;
          const preservedDaysData = isM01RouteScenario || isCrossSessionRebaseScenario
            ? clone(payload.content?.daysData ?? existing.detail.content.daysData)
            : clone(existing.detail.content.daysData);
          cloud.record = {
            ...existing,
            meta: {
              ...existing.meta,
              title: payload.title ?? existing.meta.title,
              departureDate: payload.departure_date ?? existing.meta.departureDate,
              isPublic: payload.is_public ?? existing.meta.isPublic,
              participants: payload.participants ?? existing.meta.participants,
              currencyConfig: payload.currency_config ?? existing.meta.currencyConfig,
              dayCount: payload.content?.days?.length ?? existing.meta.dayCount,
            },
            detail: {
              ...existing.detail,
              title: payload.title ?? existing.detail.title,
              departureDate: payload.departure_date ?? existing.detail.departureDate,
              sidebarConfig: payload.sidebar_config ?? existing.detail.sidebarConfig,
              content: { ...payload.content, daysData: preservedDaysData },
            },
            updatedAt: now(),
            cloudUpdatedAt: now(),
          };
          cloud.updatedAt = cloud.record.updatedAt;
          if (cloud.failPostMetadataVersionReadAfterCas) {
            cloud.failPostMetadataVersionReadAfterCas = false;
            cloud.failNextVersionRead = "post_metadata_after_cas";
            log({ kind: "post_metadata_version_read_failure_armed", afterCommittedCas: true, beforeSaveRpc: true });
          }
          const row = rowFromRecord(cloud.record, cloud.updatedAt);
          log({ kind: "metadata_cas", result: "updated", dayCount: row.content.days.length, dayDataKeys: Object.keys(row.content.daysData), returnedRow: clone(row) });
          if (cloud.blockMetadataCas) {
            log({ kind: "metadata_cas_waiting" });
            await new Promise((resolve) => { cloud.releaseMetadataCas = resolve; });
          }
          log({ kind: "metadata_cas_response_sent", blockSaveRpc: cloud.blockSaveRpc });
          return sendJson(response, 200, { data: row, error: null });
        }
        if (url.pathname === "/__race/snapshot" && request.method === "GET") {
          if (cloud.activeMutations > 0 || cloud.releaseSaveRpc || cloud.releaseMetadataCas || cloud.blockSaveRpc || cloud.blockMetadataCas) {
            return sendJson(response, 409, { error: "Cannot snapshot Fake Cloud while a mutation or gated request is pending" });
          }
          return sendJson(response, 200, {
            state: {
              record: clone(cloud.record),
              initialSnapshot: clone(cloud.initialSnapshot),
              initialSnapshotUpdatedAt: cloud.initialSnapshotUpdatedAt,
              version: cloud.version,
              updatedAt: cloud.updatedAt,
              leaseOwner: clone(cloud.leaseOwner),
              staleNextClients: [...cloud.staleNextClients],
              blockSaveRpc: cloud.blockSaveRpc,
              failNextSaveRpc: cloud.failNextSaveRpc,
              failNextMetadataCas: cloud.failNextMetadataCas,
              blockMetadataCas: cloud.blockMetadataCas,
              participantMapCallCount: cloud.participantMapCallCount,
              failParticipantMapOnCall: cloud.failParticipantMapOnCall,
              failReadbackVersionAfterSaveFailure: cloud.failReadbackVersionAfterSaveFailure,
              failNextVersionRead: cloud.failNextVersionRead,
              failPostMetadataVersionReadAfterCas: cloud.failPostMetadataVersionReadAfterCas,
              failNextSaveRpc: cloud.failNextSaveRpc,
              storageRemoveResult: clone(cloud.storageRemoveResult),
              logs: clone(cloud.logs),
            },
          });
        }
        if (url.pathname === "/__race/restore" && request.method === "POST") {
          const { state } = await readJsonBody(request);
          if (!state || typeof state !== "object") return sendJson(response, 400, { error: "Missing Fake Cloud snapshot" });
          cloud.record = clone(state.record);
          cloud.initialSnapshot = clone(state.initialSnapshot);
          cloud.initialSnapshotUpdatedAt = state.initialSnapshotUpdatedAt;
          cloud.version = state.version;
          cloud.updatedAt = state.updatedAt;
          cloud.leaseOwner = clone(state.leaseOwner);
          cloud.staleNextClients = new Set(state.staleNextClients ?? []);
          cloud.blockSaveRpc = state.blockSaveRpc === true;
          cloud.releaseSaveRpc = null;
          cloud.failNextSaveRpc = state.failNextSaveRpc ?? null;
          cloud.failNextMetadataCas = state.failNextMetadataCas ?? null;
          cloud.blockMetadataCas = state.blockMetadataCas === true;
          cloud.releaseMetadataCas = null;
          cloud.participantMapCallCount = state.participantMapCallCount ?? 0;
          cloud.failParticipantMapOnCall = state.failParticipantMapOnCall ?? null;
          cloud.failReadbackVersionAfterSaveFailure = state.failReadbackVersionAfterSaveFailure === true;
          cloud.failNextVersionRead = state.failNextVersionRead ?? null;
          cloud.failPostMetadataVersionReadAfterCas = state.failPostMetadataVersionReadAfterCas === true;
          cloud.storageRemoveResult = clone(state.storageRemoveResult ?? { data: [], error: null });
          cloud.logs = clone(state.logs ?? []);
          return sendJson(response, 200, { ok: true });
        }
        if (url.pathname === "/__race/state" && request.method === "GET") {
          return sendJson(response, 200, {
            record: clone(cloud.record),
            initialSnapshot: clone(cloud.initialSnapshot),
            version: cloud.version,
            updatedAt: cloud.updatedAt,
            leaseOwner: clone(cloud.leaseOwner),
            blockSaveRpc: cloud.blockSaveRpc,
            blockMetadataCas: cloud.blockMetadataCas,
            logs: clone(cloud.logs),
          });
        }
        if (url.pathname === "/__race/arm-stale" && request.method === "POST") {
          const client = url.searchParams.get("client");
          cloud.staleNextClients.add(client);
          log({ kind: "stale_snapshot_armed", client });
          return sendJson(response, 200, { ok: true, client });
        }
        if (url.pathname === "/__race/query" && request.method === "GET") {
          const table = url.searchParams.get("table");
          const client = url.searchParams.get("client") || "unknown";
          const single = url.searchParams.get("single") === "true";
          const filters = JSON.parse(url.searchParams.get("filters") || "{}");
          if (table === "trips") {
            let record = cloud.record;
            let servedVersion = cloud.version;
            let servedUpdatedAt = cloud.updatedAt;
            if (single && cloud.staleNextClients.has(client)) {
              cloud.staleNextClients.delete(client);
              record = cloud.initialSnapshot;
              servedVersion = 1;
              servedUpdatedAt = cloud.initialSnapshotUpdatedAt;
            }
            const row = rowFromRecord(record, servedUpdatedAt);
            const filtered = filters.id ? (row?.id === filters.id ? row : null) : row;
            log({
              kind: "cloud_read",
              client,
              single,
              filters,
              servedVersion: filtered ? servedVersion : null,
              snapshot: clone(filtered),
            });
            if (single) return sendJson(response, 200, { data: filtered, error: null });
            return sendJson(response, 200, { data: filtered ? [filtered] : [], error: null });
          }
          if (table === "trip_deletion_tombstones") {
            log({ kind: "tombstone_read", client });
            return sendJson(response, 200, { data: [], error: null });
          }
          if (table === "admin_users") {
            const profiles = [{ email: "race-test@example.invalid", role: "super_admin", trip_id: null }];
            log({ kind: "fake_table_read", table, client, single, profiles });
            return sendJson(response, 200, { data: single ? profiles[0] : profiles, error: null });
          }
          if (table === "admin_profiles") {
            const profiles = [{ email: "race-test@example.invalid", role: "super_admin", trip_id: null, include_in_new_trip: true }];
            log({ kind: "fake_table_read", table, client, single, profiles });
            return sendJson(response, 200, { data: single ? profiles[0] : profiles, error: null });
          }
          log({ kind: "fake_table_read", table, client, single });
          return sendJson(response, 200, { data: single ? null : [], error: null });
        }
        if (url.pathname === "/__race/rpc" && request.method === "POST") {
          const client = url.searchParams.get("client") || "unknown";
          const { name, args = {} } = await readJsonBody(request);
          if (name === "tc_read_trip_participant_email_map") {
            cloud.participantMapCallCount += 1;
            const metadataCasResponseSent = cloud.logs.some((item) => item.kind === "metadata_cas_response_sent");
            const shouldFail = cloud.failParticipantMapOnCall === -1 && metadataCasResponseSent && !cloud.logs.some((item) => item.kind === "rpc" && item.name === name && item.injectedFailure);
            const result = shouldFail ? null : null;
            const error = shouldFail ? { message: "Injected participant mapping hydration failure" } : null;
            log({ kind: "rpc", name, client, args: clone(args), callCount: cloud.participantMapCallCount, result, error, injectedFailure: shouldFail });
            return sendJson(response, 200, { data: result, error });
          }
          if (name === "tc_claim_itinerary_trip_edit_lease") {
            const clientId = args.p_client_id;
            const acquired = !cloud.leaseOwner || cloud.leaseOwner.ownerClientId === clientId;
            if (acquired) {
              cloud.leaseOwner = { ownerUserId: "fake-race-user", ownerClientId: clientId };
            }
            const result = {
              acquired,
              owner_user_id: cloud.leaseOwner?.ownerUserId ?? null,
              owner_client_id: cloud.leaseOwner?.ownerClientId ?? null,
              expires_at: new Date(Date.now() + 60000).toISOString(),
            };
            log({ kind: "rpc", name, client, clientId, args: clone(args), result: clone(result) });
            return sendJson(response, 200, { data: [result], error: null });
          }
          if (name === "tc_release_itinerary_trip_edit_lease") {
            const clientId = args.p_client_id;
            const released = cloud.leaseOwner?.ownerClientId === clientId;
            if (released) cloud.leaseOwner = null;
            const result = { released, ownerAfter: clone(cloud.leaseOwner) };
            log({ kind: "rpc", name, client, clientId, args: clone(args), result });
            return sendJson(response, 200, { data: null, error: null });
          }
          if (name === "tc_read_itinerary_version") {
            const shouldFailReadback = cloud.failReadbackVersionAfterSaveFailure &&
              cloud.logs.some((item) => item.name === "tc_save_itinerary_days" && item.injectedFailure === "before_commit") &&
              !cloud.logs.some((item) => item.kind === "rpc" && item.name === name && item.injectedFailure === "readback_failure");
            const failureKind = shouldFailReadback ? "readback_failure" : cloud.failNextVersionRead;
            if (failureKind) {
              cloud.failReadbackVersionAfterSaveFailure = false;
              cloud.failNextVersionRead = null;
              log({ kind: "rpc", name, client, clientId: args.p_client_id ?? null, args: clone(args), injectedFailure: failureKind, result: null });
              return sendJson(response, 200, { data: null, error: { message: failureKind === "readback_failure" ? "Injected readback version RPC failure" : "Injected reconciliation version RPC failure" } });
            }
            const result = { version: cloud.version, updated_at: cloud.updatedAt };
            log({ kind: "rpc", name, client, clientId: args.p_client_id ?? null, args: clone(args), result: clone(result) });
            return sendJson(response, 200, { data: result, error: null });
          }
          if (name === "tc_save_itinerary_days") {
            if (cloud.blockSaveRpc) {
              log({ kind: "save_rpc_blocked", client, expectedVersion: args.p_expected_version });
              await new Promise((resolve) => { cloud.releaseSaveRpc = resolve; });
            }
            const failureMode = cloud.failNextSaveRpc;
            cloud.failNextSaveRpc = null;
            if (failureMode === "before_commit") {
              if (cloud.failReadbackVersionAfterSaveFailure) cloud.failReadbackVersionAfterSaveFailure = true;
              log({ kind: "rpc", name, client, clientId: args.p_client_id, expectedVersion: args.p_expected_version, payload: clone(args.p_days_data), injectedFailure: failureMode, committed: false });
              return sendJson(response, 500, { data: null, error: { message: "Injected Save RPC failure before commit" } });
            }
            const clientId = args.p_client_id;
            const ownerMatches = cloud.leaseOwner?.ownerClientId === clientId;
            const versionMatches = Number(args.p_expected_version) === cloud.version;
            let result;
            if (ownerMatches && versionMatches && cloud.record) {
              cloud.record.detail.content.daysData = clone(args.p_days_data);
              cloud.version += 1;
              cloud.updatedAt = now();
              cloud.record.updatedAt = cloud.updatedAt;
              cloud.record.cloudUpdatedAt = cloud.updatedAt;
              result = { saved: true, current_version: cloud.version, updated_at: cloud.updatedAt };
            } else {
              result = { saved: false, current_version: cloud.version, updated_at: cloud.updatedAt };
            }
            log({
              kind: "rpc",
              name,
              client,
              clientId,
              expectedVersion: args.p_expected_version,
              operationId: args.p_operation_id,
              payload: clone(args.p_days_data),
              ownerMatches,
              versionMatches,
              result: clone(result),
              injectedFailure: failureMode || null,
            });
            if (failureMode === "after_commit" && result.saved) {
              return sendJson(response, 500, { data: null, error: { message: "Injected lost Save RPC response after commit" } });
            }
            return sendJson(response, 200, { data: [result], error: null });
          }
          log({ kind: "rpc_unhandled", name, client, args: clone(args) });
          return sendJson(response, 200, { data: null, error: null });
        }
        return sendJson(response, 404, { error: "Unknown Fake Cloud endpoint" });
      } catch (error) {
        log({ kind: "fake_server_error", message: error?.stack || String(error) });
        return sendJson(response, 500, { error: error?.message || String(error) });
      } finally {
        if (tracksMutation) cloud.activeMutations = Math.max(0, cloud.activeMutations - 1);
      }
    });
  },
};

class CdpClient {
  constructor(url) {
    this.url = url;
    this.socket = null;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }
  async connect() {
    this.socket = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("CDP WebSocket open timeout")), 10000);
      this.socket.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
      this.socket.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("CDP WebSocket connection failed")); }, { once: true });
    });
    this.socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (!message.id) { this.events.push(message); return; }
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
    return this;
  }
  call(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 20000);
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timeout); resolve(value); },
        reject: (error) => { clearTimeout(timeout); reject(error); },
      });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const response = await this.call("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description ||
        response.exceptionDetails.text || "Browser evaluation failed");
    }
    return response.result?.value;
  }
  close() {
    try { this.socket?.close(); } catch {}
  }
}

const waitFor = async (predicate, label, timeoutMs = 12000) => {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await predicate();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await delay(50);
  }
  throw new Error(`Timeout waiting for ${label}${lastError ? `: ${lastError.message}` : ""}`);
};

const openPage = async (debugPort, url) => {
  const response = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(url)}`, { method: "PUT" });
  if (!response.ok) throw new Error(`Chrome /json/new failed: HTTP ${response.status} ${await response.text()}`);
  const target = await response.json();
  const client = await new CdpClient(target.webSocketDebuggerUrl).connect();
  await client.call("Runtime.enable");
  await client.call("Log.enable");
  try {
    await waitFor(() => client.evaluate("document.documentElement.dataset.hookReady === 'true'"), "React Hook ready");
  } catch (error) {
    let page = null;
    try { page = await client.evaluate("({url: location.href, title: document.title, body: document.body?.innerText, html: document.documentElement?.outerHTML?.slice(0, 5000), harness: await fetch('/harness.ts').then(async r => ({status: r.status, text: (await r.text()).slice(0, 5000)}))})"); } catch {}
    throw new Error(error.message + "\nPage: " + JSON.stringify(page) + "\nCDP events: " + JSON.stringify(client.events.slice(-30)));
  }
  return client;
};

const invoke = async (client, method, argument) => {
  const args = argument === undefined ? "" : JSON.stringify(argument);
  return client.evaluate(`window.__raceApi.${method}(${args})`);
};

const reloadHarness = async (client, url) => {
  await client.call("Page.enable");
  await client.call("Page.navigate", { url });
  await waitFor(
    () => client.evaluate("Boolean(window.__raceApi && document.documentElement?.dataset.hookReady === 'true')"),
    "React Hook ready after isolated scenario reload",
  );
  await invoke(client, "waitReady");
};

const readLocalHarnessState = async (page) => page ? page.evaluate("({autosyncResult: localStorage.getItem('__autosyncResult'), storedTrips: localStorage.getItem('travel_companion_custom_trips'), pending: localStorage.getItem('travel_companion_itinerary_sync_trip-daysdata-lease-race-fixture')})") : null;
const readServerState = async (baseUrl) => fetch(`${baseUrl}/__race/state`).then((response) => response.json());
const readFakeCloudSnapshot = async (baseUrl) => {
  const response = await fetch(`${baseUrl}/__race/snapshot`);
  if (!response.ok) throw new Error(`Fake Cloud snapshot failed: HTTP ${response.status}`);
  return response.json().then((payload) => payload.state);
};
const restoreFakeCloudSnapshot = async (baseUrl, state) => {
  const response = await fetch(`${baseUrl}/__race/restore`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ state }),
  });
  if (!response.ok) throw new Error(`Fake Cloud restore failed: HTTP ${response.status}`);
};
const readBrowserStorageSnapshot = async (page) => page.evaluate(`({
  localStorage: Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => {
    const key = localStorage.key(index); return [key, localStorage.getItem(key)];
  })),
  sessionStorage: Object.fromEntries(Array.from({ length: sessionStorage.length }, (_, index) => {
    const key = sessionStorage.key(index); return [key, sessionStorage.getItem(key)];
  })),
})`);
const restoreBrowserStorageSnapshot = async (page, snapshot) => page.evaluate(`(() => {
  const snapshot = ${JSON.stringify(snapshot)};
  localStorage.clear(); sessionStorage.clear();
  for (const [key, value] of Object.entries(snapshot.localStorage)) localStorage.setItem(key, value);
  for (const [key, value] of Object.entries(snapshot.sessionStorage)) sessionStorage.setItem(key, value);
  return true;
})()`);
const assertSuccessfulItinerarySnapshot = ({ cloudState, localSnapshot, label }) => {
  const cloud = cloudState.record;
  const dayCount = cloud.meta.dayCount;
  const expectedDayKeys = Array.from({ length: dayCount }, (_, index) => String(index + 1)).sort();
  assert.deepEqual(cloud.detail.content.days, Array.from({ length: dayCount }, (_, index) => index + 1),
    `${label}: days must match dayCount`);
  assert.deepEqual(Object.keys(cloud.detail.content.daysData).sort(), expectedDayKeys,
    `${label}: daysData keys must match dayCount`);
  assert.equal(cloud.detail.content.daysData["1"]?.find((item) => item.id === "existing-day-one-card")?.desc, "Remote device update",
    `${label}: the remote card edit must remain preserved`);
  assert.equal(cloudState.version, localSnapshot.pending?.baseCloudVersion,
    `${label}: synced Pending baseCloudVersion must match authoritative Cloud version`);
  assert.equal(localSnapshot.pending?.status, "synced",
    `${label}: successful write must settle Pending`);
  assert.deepEqual(localSnapshot.pending?.baseDaysData, cloud.detail.content.daysData,
    `${label}: synced Pending baseline must match Cloud daysData`);
  assert.deepEqual(localSnapshot.pending?.pendingDaysData, cloud.detail.content.daysData,
    `${label}: synced Pending payload must match Cloud daysData`);
  assert.equal(localSnapshot.pending?.baseCloudUpdatedAt, cloudState.updatedAt,
    `${label}: Pending timestamp must match authoritative Cloud updatedAt`);
  assert.equal(cloud.cloudUpdatedAt ?? cloud.updatedAt, cloudState.updatedAt,
    `${label}: Cloud record timestamp must match authoritative Cloud updatedAt`);
  assert.equal(cloudState.version, 3,
    `${label}: expected exactly one successful post-rebase itinerary version increment`);
  return { dayCount, days: cloud.detail.content.days, daysDataKeys: expectedDayKeys, version: cloudState.version, updatedAt: cloudState.updatedAt };
};

const expectedDays = (scenario) => scenario === "A"
  ? {
      "1": [],
      "2": [{ id: "a-d2-card", time: "09:00", departureTime: "10:00", title: "A 新增 D2", type: "景點", typeColor: "#4f86c6", desc: "A-D2", location: "測試地點" }],
      "3": [{ id: "a-d3-card", time: "11:00", departureTime: "12:00", title: "A 新增 D3", type: "景點", typeColor: "#4f86c6", desc: "A-D3", location: "測試地點" }],
    }
  : {
      "1": [],
      "2": [],
      "3": [{ id: "shared-d3-card", time: "09:00", departureTime: "10:00", title: "D3 原始卡片", type: "景點", typeColor: "#4f86c6", desc: "A 修改後", location: "測試地點" }],
    };

const waitForSecondBClaim = async (baseUrl, bClientId) => waitFor(async () => {
  const state = await readServerState(baseUrl);
  const claims = state.logs.filter((item) =>
    item.name === "tc_claim_itinerary_trip_edit_lease" && item.clientId === bClientId);
  return claims.length >= 2 ? { state, claims } : null;
}, "B natural autosync Lease claim", 5000);

const runScenario = async ({ scenario, pageA, pageB, baseUrl }) => {
  const label = scenario === "A"
    ? "A 新增 D2／D3 卡片，B 舊快照縮短天數"
    : "A 修改 D3 既有卡片，B 舊快照縮短天數";
  const aSeed = await invoke(pageA, "seed", scenario);
  const bAttach = await invoke(pageB, "attach");
  const aClientId = aSeed.clientId;
  const bClientId = bAttach.clientId;
  assert.notEqual(aClientId, bClientId, "A/B must have separate sessionStorage Lease Client IDs");

  const initialState = await readServerState(baseUrl);
  const initialCloudSnapshot = clone(initialState.record);
  assert.equal(initialState.version, 1);

  const aLease = await invoke(pageA, "acquireLease");
  assert.equal(aLease.claim.acquired, true);
  assert.equal(aLease.claim.ownerClientId, aClientId);

  const aWriteDaysData = expectedDays(scenario);
  if (scenario === "B") {
    aWriteDaysData["3"][0].desc = "A 修改後";
  }
  const aWriteStartedAt = now();
  const aWrite = await invoke(pageA, "saveA", aWriteDaysData);
  const afterAState = await readServerState(baseUrl);
  const aSaveRpc = afterAState.logs.find((item) =>
    item.name === "tc_save_itinerary_days" && item.clientId === aClientId);
  assert.ok(aSaveRpc?.result?.saved, "A must issue a successful Fake Cloud Save RPC");
  assert.equal(aWrite.saveResult?.cloudSynced, true, "A Hook save must report Cloud sync");
  assert.equal(afterAState.version, 2, "A Fake Cloud save must advance itinerary version");
  assert.deepEqual(afterAState.record.detail.content.daysData, aWriteDaysData);
  assert.deepEqual(aWrite.cloudRecord.detail.content.daysData, aWriteDaysData, "A must read back its saved Fake Cloud snapshot");

  const bLocalBefore = await invoke(pageB, "readLocal");
  const bPendingBefore = bLocalBefore.pending;
  await fetch(`${baseUrl}/__race/arm-stale?client=B`, { method: "POST" });

  const bUpdateStartedAt = now();
  const bUpdate = await invoke(pageB, "updateBToTwoDays");
  const bUpdateFinishedAt = now();
  assert.ok(bUpdate.error, "B updateTrip must be rejected by the A-owned Lease");
  assert.match(bUpdate.error.message, /另一個裝置持有旅程編輯權/);
  const bLocalAfterUpdate = bUpdate.local;
  assert.equal(bLocalAfterUpdate.storedRecord?.meta.dayCount, 2, "B local Trip should show shortened dayCount after updateTrip writes");
  assert.ok(bLocalAfterUpdate.pending, "B Pending should exist after updateTrip writes");
  assert.notEqual(bLocalAfterUpdate.pending.revision, bPendingBefore?.revision ?? null, "B Pending revision should change");

  const autosyncEvidence = await waitForSecondBClaim(baseUrl, bClientId);
  const bClaimsBeforeRelease = autosyncEvidence.claims;
  assert.equal(bClaimsBeforeRelease[0].result.acquired, false, "B updateTrip Lease claim must be denied");
  assert.equal(bClaimsBeforeRelease[1].result.acquired, false, "B natural autosync Lease claim must also be denied");

  const stateBeforeRelease = await readServerState(baseUrl);
  const bSavePayloadsBeforeRelease = stateBeforeRelease.logs.filter((item) =>
    item.name === "tc_save_itinerary_days" && item.clientId === bClientId);
  const releaseResult = await invoke(pageA, "releaseLease");
  await delay(750);
  const stateAfterRelease = await readServerState(baseUrl);
  const bClaimsAfterRelease = stateAfterRelease.logs.filter((item) =>
    item.name === "tc_claim_itinerary_trip_edit_lease" && item.clientId === bClientId);
  const bSavePayloadsAfterRelease = stateAfterRelease.logs.filter((item) =>
    item.name === "tc_save_itinerary_days" && item.clientId === bClientId);

  const reconciliation = await invoke(pageB, "reconcile");
  const finalState = await readServerState(baseUrl);
  const bLocalAfterReconcile = reconciliation.local;
  const bSavePayloads = finalState.logs.filter((item) =>
    item.name === "tc_save_itinerary_days" && item.clientId === bClientId);
  const bCloudReads = finalState.logs.filter((item) =>
    item.kind === "cloud_read" && item.client === "B");
  const staleSnapshotRead = bCloudReads.find((item) => item.single && item.servedVersion === 1);
  const authoritativeReconcileRead = bCloudReads.find((item) => !item.single && item.servedVersion === 2);

  assert.ok(staleSnapshotRead, "B updateTrip must actually receive the captured V1 Cloud Snapshot");
  assert.ok(authoritativeReconcileRead, "B reconciliation must read authoritative V2 Cloud Snapshot");
  assert.equal(finalState.version, 2, "B must not have written Fake Cloud after Lease denial");
  assert.equal(bSavePayloads.length, 0, "B autosync must not send a Save RPC while Lease is denied");
  assert.equal(bClaimsAfterRelease.length, bClaimsBeforeRelease.length,
    "Lease Release alone must not cause a new natural autosync effect");
  assert.equal(bSavePayloadsAfterRelease.length, bSavePayloadsBeforeRelease.length,
    "No B Save RPC should appear after A releases Lease without a dependency change");

  return {
    scenario,
    label,
    clients: { A: aClientId, B: bClientId },
    leaseOwner: {
      afterAClaim: aLease.claim.ownerClientId,
      BClaimAttempts: bClaimsBeforeRelease.map((claim) => claim.result),
      afterARelease: stateAfterRelease.leaseOwner,
    },
    cloud: {
      initialVersion: initialState.version,
      initialSnapshot: initialCloudSnapshot,
      aWriteStartedAt,
      aSaveRpc,
      aWrite,
      authoritativeAfterA: afterAState.record,
      versionAfterA: afterAState.version,
      finalVersion: finalState.version,
      finalSnapshot: finalState.record,
    },
    B: {
      staleSnapshotRead: staleSnapshotRead.snapshot,
      reconciliationSnapshotRead: authoritativeReconcileRead.snapshot,
      updateStartedAt: bUpdateStartedAt,
      updateFinishedAt: bUpdateFinishedAt,
      updateError: bUpdate.error,
      localBefore: bLocalBefore,
      localAfterUpdate: bLocalAfterUpdate,
      pendingBefore: bPendingBefore,
      pendingAfterUpdate: bLocalAfterUpdate.pending,
      localAfterReconciliation: bLocalAfterReconcile,
      reconciliation: {
        selectedTripRemoved: reconciliation.selectedTripRemoved,
        status: bLocalAfterReconcile.pending?.status ?? null,
        conflicts: bLocalAfterReconcile.pending?.conflicts ?? [],
        pendingRevision: bLocalAfterReconcile.pending?.revision ?? null,
      },
      autosync: {
        naturalEffectObserved: bClaimsBeforeRelease.length >= 2,
        leaseClaims: bClaimsBeforeRelease,
        claimsAfterARelease: bClaimsAfterRelease.length,
        savePayloadsBeforeRelease: bSavePayloadsBeforeRelease,
        savePayloadsAfterRelease: bSavePayloadsAfterRelease,
        savePayloads: bSavePayloads,
      },
    },
    releaseResult,
    rpcAndCloudReadLog: finalState.logs,
    interpretation: {
      localTripPolluted: JSON.stringify(bLocalAfterUpdate.daysData) !== JSON.stringify(initialCloudSnapshot.detail.content.daysData),
      pendingPolluted: Boolean(bLocalAfterUpdate.pending && bLocalAfterUpdate.pending.status !== "synced"),
      reconciliationUsedAuthoritativeV2: Boolean(authoritativeReconcileRead),
      pendingBaseVersionMismatch: bLocalAfterUpdate.pending?.baseCloudVersion !== 1,
      pendingBaseUpdatedAtMatchesStaleSnapshot: bLocalAfterUpdate.pending?.baseCloudUpdatedAt === staleSnapshotRead.snapshot?.updated_at,
      pendingBaseDaysMatchStaleSnapshot: JSON.stringify(bLocalAfterUpdate.pending?.baseDaysData) === JSON.stringify(staleSnapshotRead.snapshot?.content?.daysData),
      conflictProduced: bLocalAfterReconcile.pending?.status === "conflict",
      autosyncSentOldData: bSavePayloads.some((item) =>
        JSON.stringify(item.payload) === JSON.stringify(staleSnapshotRead.snapshot?.content?.daysData) ||
        JSON.stringify(item.payload) === JSON.stringify(bLocalAfterUpdate.pending?.pendingDaysData)),
    },
  };
};

const runDayCountScenario = async ({ pageA, baseUrl }) => {
  await invoke(pageA, "seed", "A");
  const increase = await invoke(pageA, "updateTripToFourDays");
  assert.equal(increase.error, null, "increasing the Trip day count must complete");
  const afterIncrease = await readServerState(baseUrl);
  const increaseSave = afterIncrease.logs.find((item) => item.name === "tc_save_itinerary_days");
  const increaseCas = afterIncrease.logs.find((item) => item.kind === "metadata_cas_received");
  assert.ok(increaseSave?.result?.saved, "the increase Save RPC must commit before Metadata CAS");
  assert.ok(increaseCas, "the increase Metadata CAS must execute");
  assert.ok(afterIncrease.logs.indexOf(increaseSave) < afterIncrease.logs.indexOf(increaseCas),
    "increase order must be Save RPC before Metadata CAS");
  assert.deepEqual(Object.keys(increaseSave.payload).sort(), ["1", "2", "3", "4"],
    "the increase Save RPC must include the new day key");
  assert.equal(increaseCas.filters.updated_at, increaseSave.result.updated_at,
    "increase Metadata CAS must use the updated_at returned by the Save RPC");
  assert.equal(increaseCas.currentVersion, increaseSave.result.current_version,
    "Metadata CAS must observe the version advanced by the Save RPC");
  assert.deepEqual(Object.keys(afterIncrease.record.detail.content.daysData).sort(), ["1", "2", "3", "4"],
    "the Cloud row must remain readable after increasing the Trip day count");
  const cloudAfterIncrease = await invoke(pageA, "readCloud");
  assert.ok(cloudAfterIncrease.record, "Cloud readback must accept the increased Trip row");
  assert.equal(afterIncrease.version, 2);

  const retry = await invoke(pageA, "updateTripToFourDays");
  assert.equal(retry.error, null, "retry with unchanged four-day target must complete");
  const afterRetry = await readServerState(baseUrl);
  assert.equal(afterRetry.version, 2, "metadata-only retry must not dispatch another itinerary Save RPC");
  assert.equal(afterRetry.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1);

  const shrink = await invoke(pageA, "updateTripToThreeDays");
  assert.equal(shrink.error, null, "shrinking the Trip must complete");
  const afterShrink = await readServerState(baseUrl);
  const shrinkSave = afterShrink.logs.filter((item) => item.name === "tc_save_itinerary_days").at(-1);
  const shrinkCas = afterShrink.logs.filter((item) => item.kind === "metadata_cas_received").at(-1);
  assert.ok(shrinkCas && shrinkSave?.result?.saved, "shrink must complete both Metadata CAS and Save RPC");
  assert.ok(afterShrink.logs.indexOf(shrinkCas) < afterShrink.logs.indexOf(shrinkSave),
    "shrink order must be Metadata CAS before the trimming Save RPC");
  assert.equal(shrinkCas.payloadDayCount, 3);
  assert.deepEqual(Object.keys(afterShrink.record.detail.content.daysData).sort(), ["1", "2", "3"]);
  assert.equal(afterShrink.version, 3);
  const cloudAfterShrink = await invoke(pageA, "readCloud");
  assert.ok(cloudAfterShrink.record, "Cloud readback must accept the reduced Trip row");
  return {
    label: "Trip Editor day-count save ordering",
    evidence: {
      increase: { error: increase.error, saveBeforeCas: true, saveRpcPayloadKeys: Object.keys(increaseSave.payload).sort(), casUpdatedAtMatchesSaveRpc: increaseCas.filters.updated_at === increaseSave.result.updated_at, cloudReadable: Boolean(cloudAfterIncrease.record), version: afterIncrease.version },
      metadataOnly: { error: retry.error, saveRpcCount: afterRetry.logs.filter((item) => item.name === "tc_save_itinerary_days").length, cloudVersion: afterRetry.version },
      shrink: { error: shrink.error, casBeforeSave: true, casDayCount: shrinkCas.payloadDayCount, finalDayDataKeys: Object.keys(afterShrink.record.detail.content.daysData), cloudVersion: afterShrink.version },
      logs: afterShrink.logs,
    },
  };
};

const runDayCountScenarioV2 = async ({ pageA, baseUrl }) => {
  await invoke(pageA, "seed", "A-no-autosync");
  const increase = await invoke(pageA, "updateTripToFourDays");
  assert.ok(increase.error, "increasing days while Cloud daysData lacks the new key must fail before Save RPC");
  const afterIncrease = await readServerState(baseUrl);
  const increaseCas = afterIncrease.logs.find((item) => item.kind === "metadata_cas" && item.result === "updated");
  assert.ok(increaseCas, "the metadata CAS must have updated the row");
  assert.equal(increaseCas.dayCount, 4);
  assert.deepEqual(increaseCas.dayDataKeys.sort(), ["1", "2", "3"]);
  assert.equal(afterIncrease.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 0,
    "Editor Save RPC must not start after the invalid CAS response mapping");
  const invalidCloud = await invoke(pageA, "readCloud");
  assert.equal(invalidCloud.record, null,
    "getCloudTripRecord must reject the Cloud row whose days array references a missing daysData key");

  await invoke(pageA, "seed", "shrink");
  const unchangedRetry = await invoke(pageA, "updateTripToFourDays");
  assert.equal(unchangedRetry.error, null, "valid four-day metadata-only update must complete");
  const afterMetadataOnly = await readServerState(baseUrl);
  assert.equal(afterMetadataOnly.version, 1, "metadata-only update must not increment itinerary version");
  assert.equal(afterMetadataOnly.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 0);

  const shrink = await invoke(pageA, "updateTripToThreeDays");
  assert.equal(shrink.error, null, "shrinking from four to three days must complete");
  const afterShrink = await waitFor(async () => {
    const state = await readServerState(baseUrl);
    const saves = state.logs.filter((item) => item.name === "tc_save_itinerary_days");
    return saves.length === 1 && saves[0].result?.saved === true ? state : null;
  }, "the shrink itinerary Save RPC", 12000);
  const shrinkCas = afterShrink.logs.filter((item) => item.kind === "metadata_cas" && item.result === "updated").at(-1);
  assert.equal(shrinkCas.dayCount, 3);
  assert.deepEqual(shrinkCas.dayDataKeys.sort(), ["1", "2", "3", "4"]);
  assert.equal(afterShrink.version, 2);
  assert.deepEqual(Object.keys(afterShrink.record.detail.content.daysData).sort(), ["1", "2", "3"]);
  return {
    label: "Editor increase without concurrent autosync",
    evidence: {
      increase: { error: increase.error, casDayCount: increaseCas.dayCount, casDayDataKeys: increaseCas.dayDataKeys, saveRpcCount: 0, cloudRecordReadable: false, local: { storedDayCount: increase.local?.storedRecord?.meta.dayCount, pendingStatus: increase.local?.pending?.status, pendingBaseCloudVersion: increase.local?.pending?.baseCloudVersion } },
      metadataOnly: { error: unchangedRetry.error, saveRpcCount: 0, cloudVersion: afterMetadataOnly.version },
      shrink: { error: shrink.error, casDayCount: shrinkCas.dayCount, casDayDataKeys: shrinkCas.dayDataKeys, finalDayDataKeys: Object.keys(afterShrink.record.detail.content.daysData), cloudVersion: afterShrink.version },
      logs: afterShrink.logs,
    },
  };
};

const runEditorAutosyncCoordinatorScenario = async ({ pageA, baseUrl }) => {
  const seedResult = await invoke(pageA, "seed", { scenario: "A", options: { blockSaveRpc: true } });
  const seededState = await readServerState(baseUrl);
  assert.equal(seededState.blockSaveRpc, true, `the Fake Cloud Save RPC gate must be armed for the coordinator race test: seed=${JSON.stringify(seedResult)} state=${JSON.stringify({ blockSaveRpc: seededState.blockSaveRpc, lastLog: seededState.logs.at(-1) })}`);
  const editorPromise = invoke(pageA, "updateTripToFourDays");
  const blocked = await waitFor(async () => {
    const state = await readServerState(baseUrl);
    return state.logs.some((item) => item.kind === "save_rpc_blocked") ? state : null;
  }, "Editor Save RPC enters the coordinator gate", 12000);
  assert.equal(blocked.logs.filter((item) => item.kind === "save_rpc_blocked").length, 1);
  const autosyncStart = await invoke(pageA, "startAutosyncToFourDays");
  assert.equal(autosyncStart.started, true);
  await delay(150);
  const newerPending = await invoke(pageA, "replacePendingRevisionWithNewCard");
  assert.notEqual(newerPending.oldRevision, newerPending.newRevision,
    "a newer Pending edit must replace the queued autosync source revision");
  const whileEditorBlocked = await readServerState(baseUrl);
  assert.ok(whileEditorBlocked.logs.some((item) => item.kind === "save_rpc_blocked"),
    `the Editor Save RPC must still be blocked while autosync queues: ${JSON.stringify(whileEditorBlocked.logs.slice(-16))}`);
  assert.equal(whileEditorBlocked.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 0,
    "the blocked Save RPC request must not have completed");
  assert.equal(whileEditorBlocked.logs.filter((item) => item.kind === "metadata_cas_received").length, 0,
    "the Editor must remain inside its save section while the first RPC is blocked");
  await invoke(pageA, "releaseSaveRpc");
  const editorResult = await editorPromise;
  assert.equal(editorResult.error, null, "Editor should finish after its Save RPC gate is released");
  const settled = await waitFor(async () => {
    const state = await readServerState(baseUrl);
    const local = await readLocalHarnessState(pageA);
    const autosync = local?.autosyncResult ? JSON.parse(local.autosyncResult) : null;
    return autosync || state.logs.some((item) => item.name === "tc_save_itinerary_days") ? { state, local, autosync } : null;
  }, "queued autosync completes or skips after Editor settles", 12000);
  assert.equal(settled.state.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1,
    "Editor and autosync must persist the same Pending revision only once");
  assert.equal(settled.state.version, 2);
  assert.deepEqual(Object.keys(settled.state.record.detail.content.daysData).sort(), ["1", "2", "3", "4"]);
  assert.equal(settled.state.record.detail.content.daysData["1"].find((item) => item.id === "existing-day-one-card")?.desc, "base D1",
    "the old queued autosync revision must not remove the seeded D1 card");
  const finalLocal = await invoke(pageA, "readLocal");
  assert.deepEqual(finalLocal.pending?.pendingDaysData?.["1"], [{ id: "newer-r2-card", title: "Newer R2 card", time: "14:00" }],
    "newer Pending R2 content must remain intact after the stale autosync turn is released");
  const finalSettled = await waitFor(async () => {
    const state = await readServerState(baseUrl);
    const local = await invoke(pageA, "readLocal");
    const saves = state.logs.filter((item) => item.name === "tc_save_itinerary_days");
    return saves.length === 2 &&
      saves[1].result?.saved === true &&
      local.pending?.status === "synced" &&
      state.version === 3
      ? { state, local }
      : null;
  }, "newer autosync Pending revision Save RPC settles in Cloud and local state", 12000);
  assert.deepEqual(finalSettled.state.record.detail.content.daysData["1"], [{ id: "newer-r2-card", title: "Newer R2 card", time: "14:00" }],
    "the newer Pending revision must be the final Fake Cloud snapshot");
  assert.equal(finalSettled.local.pending?.status, "synced",
    "the latest Pending revision must settle after its own cloud Save RPC");
  return {
    label: "Editor and Pending autosync share per-Trip write coordinator",
    evidence: {
      saveRpcCountWhileEditorBlocked: 1,
      finalSaveRpcCount: settled.state.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
      cloudVersion: settled.state.version,
      cloudDayDataKeys: Object.keys(settled.state.record.detail.content.daysData),
      autosyncResult: settled.autosync,
    },
  };
};

const runRemoteCloudConflictAndCrossSessionRecoveryScenario = async ({ pageA, baseUrl }) => {
  await invoke(pageA, "seed", { scenario: "A", options: { blockSaveRpc: true } });
  const savePromise = invoke(pageA, "updateTripToFourDays");
  const blocked = await waitFor(async () => {
    const state = await readServerState(baseUrl);
    return state.logs.some((item) => item.kind === "save_rpc_blocked") ? state : null;
  }, "T-01 Save RPC blocked before remote Cloud update", 12000);
  assert.equal(blocked.version, 1, "the editor request must be based on the initial Cloud version");
  const remote = await fetch(`${baseUrl}/__race/remote-update`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ dayKey: "1", cardId: "existing-day-one-card", field: "desc", value: "Remote device update" }),
  }).then((response) => response.json());
  assert.equal(remote.version, 2, "the simulated second device must advance the real Fake Cloud itinerary version");
  assert.equal(remote.record.detail.content.daysData["1"].find((item) => item.id === "existing-day-one-card")?.desc, "Remote device update");
  await invoke(pageA, "releaseSaveRpc");
  const firstAttempt = await savePromise;
  const afterConflict = await readServerState(baseUrl);
  const afterConflictSaveRpc = afterConflict.logs.filter((item) => item.name === "tc_save_itinerary_days");
  assert.equal(afterConflictSaveRpc.length, 1, "the old Editor attempt must issue only one Save RPC");
  assert.equal(afterConflictSaveRpc[0].expectedVersion, 1, "the stale Editor Save RPC must use the original Cloud version");
  assert.equal(afterConflictSaveRpc[0].result?.saved, false,
    "the stale Save RPC must be rejected after the other device advances the itinerary version");
  assert.equal(afterConflictSaveRpc[0].result?.current_version, 2);
  assert.ok(firstAttempt.error, "the Editor must report the stale write as an unsuccessful attempt");
  const recoveryCas = afterConflict.logs.filter((item) => item.kind === "metadata_cas_received");
  assert.equal(recoveryCas.length, 0, "a stale Save RPC conflict must not be followed by a blind Metadata CAS");
  assert.equal(afterConflict.record.meta.dayCount, 3, "the Cloud day-count metadata must remain unchanged after a failed save");
  assert.equal(afterConflict.record.detail.content.daysData["1"].find((item) => item.id === "existing-day-one-card")?.desc, "Remote device update",
    "the remote device update must remain intact after the stale Save RPC is rejected");
  assert.ok(afterConflict.logs.some((item) => item.kind === "remote_update"), "the remote version change must be recorded");
  const pendingBeforeReload = await invoke(pageA, "readLocal");
  assert.equal(pendingBeforeReload.pending?.status, "pending", "the failed editor revision must be retained locally");
  const baseDaysBeforeReload = pendingBeforeReload.pending?.baseDaysData;
  assert.equal(baseDaysBeforeReload?.["1"]?.find((item) => item.id === "existing-day-one-card")?.desc, "base D1",
    "the persisted operation baseline must remain the original Cloud snapshot");
  const scenarioUrl = `${baseUrl}${HARNESS_URL}?client=A`;
  await invoke(pageA, "armReconciliationVersionReadFailure");
  const failedReconcile = await invoke(pageA, "reconcileAndReadPending");
  assert.equal(failedReconcile.pending?.status, "pending",
    "a failed reconciliation version read must not clear or settle the Editor Pending");
  assert.equal(failedReconcile.pending?.baseCloudVersion, 1,
    "a failed authoritative version read must not advance Pending's stored CAS version");
  assert.equal(failedReconcile.pending?.baseDaysData?.["1"]?.find((item) => item.id === "existing-day-one-card")?.desc, "base D1",
    "a failed authoritative version read must preserve the old baseline snapshot");
  const failedVersionReadState = await readServerState(baseUrl);
  assert.ok(failedVersionReadState.logs.some((item) => item.name === "tc_read_itinerary_version" && item.injectedFailure === "reconciliation_version_read_failure"),
    "the reconciliation version read failure must be injected through the real RPC path");

  const successfulReconcile = await invoke(pageA, "reconcileAndReadPending");
  assert.equal(successfulReconcile.pending?.status, "pending");
  assert.equal(successfulReconcile.pending?.baseCloudVersion, 2,
    "a successful authoritative read must rebase Pending to Cloud version 2");
  assert.equal(successfulReconcile.pending?.baseDaysData?.["1"]?.find((item) => item.id === "existing-day-one-card")?.desc, "Remote device update",
    "a successful authoritative read must rebase Pending to the latest Cloud snapshot");
  await reloadHarness(pageA, scenarioUrl);
  const restoredPending = await invoke(pageA, "readLocal");
  const restoredPendingStatus = restoredPending.pending?.status;
  assert.equal(restoredPendingStatus, "pending", "a new Hook Session must retain the Editor-owned Pending revision");
  assert.equal(restoredPending.pending?.editorOwned, true, "Editor ownership must survive the Session boundary");
  assert.equal(restoredPending.pending?.baseDaysData?.["1"]?.find((item) => item.id === "existing-day-one-card")?.desc, "Remote device update",
    "the new Session must advance the baseline only after rebasing to the latest remote Cloud Snapshot");
  assert.equal(restoredPending.pending?.baseCloudVersion, 2,
    "workspace reconciliation must advance the rebase baseline to the exact Cloud version it read");
  const cloudBeforeRetry = await invoke(pageA, "readCloud");
  assert.equal(cloudBeforeRetry.version?.version, 2,
    "background autosync must not consume an Editor-owned Pending after Session reload");
  assert.equal(cloudBeforeRetry.record.meta.dayCount, 3);
  const retryResult = await invoke(pageA, "updateTripToFourDays");
  assert.equal(retryResult.error, null, "an explicit Editor retry in the new Session must complete successfully");
  const recovered = await waitFor(async () => {
    const local = await invoke(pageA, "readLocal");
    const cloudState = await readServerState(baseUrl);
    return local.pending?.status === "synced" ? { local, cloudState } : null;
  }, "explicit Editor retry in the new Hook Session reconciles and settles Pending", 12000);
  assert.equal(recovered.cloudState.record.meta.dayCount, 4,
    "recovery must complete the local day-count metadata after rebase");
  const fiveFieldSnapshot = assertSuccessfulItinerarySnapshot({
    cloudState: recovered.cloudState,
    localSnapshot: recovered.local,
    label: "TDD-17 cross-session Editor retry",
  });
  return {
    label: "Remote Cloud version conflict and cross-Hook-Session Pending recovery",
    evidence: {
      remoteVersion: remote.version,
      rejectedEditorSave: firstAttempt.saveResult,
      pendingRetainedBeforeReload: pendingBeforeReload.pending?.status,
      rebasedBaseSnapshotMatchesRemote: JSON.stringify(restoredPending.pending?.baseDaysData) === JSON.stringify(remote.record.detail.content.daysData),
      recoveredCloudVersion: recovered.cloudState.version,
      recoveredDayCount: recovered.cloudState.record.meta.dayCount,
      fiveFieldSnapshot,
      remoteEditPreserved: recovered.cloudState.record.detail.content.daysData["1"].find((item) => item.id === "existing-day-one-card")?.desc,
      pendingAfterRecovery: recovered.local.pending?.status,
    },
  };
};

const runAdr007SaveFailurePreservesOldCoverScenario = async ({ pageA, baseUrl }) => {
  const oldCover = "s_74726970/s_63617264/00000000-0000-4000-8000-000000000021.webp";
  const newCover = "s_74726970/s_63617264/00000000-0000-4000-8000-000000000022.webp";
  const seed = await invoke(pageA, "seed", {
    scenario: "A",
    options: { failNextSaveRpc: "before_commit", coverPhotoPath: oldCover },
  });
  assert.equal(seed.seedResponse.received.failNextSaveRpc, "before_commit");
  assert.equal(seed.seededRecord.detail.content.daysData["1"][0].coverPhoto.storagePath, oldCover);
  const result = await invoke(pageA, "saveA", {
    "1": [{ id: "existing-day-one-card", title: "edited", time: "09:00", coverPhoto: { storagePath: newCover } }],
    "2": [],
    "3": [],
  });
  assert.ok(result.error, "the injected cloud save failure must be surfaced by the real Hook");
  const after = await readServerState(baseUrl);
  assert.deepEqual(after.record.detail.content.daysData["1"][0].coverPhoto, { storagePath: oldCover },
    "a failed cloud save must preserve the old cover reference in authoritative Fake Cloud");
  assert.equal(after.logs.filter((item) => item.kind === "storage_remove").length, 0,
    "cover cleanup must not run before the cloud save has been confirmed");
  assert.equal(after.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1,
    "only the injected failed save is allowed");
  return {
    label: "ADR-007 Hook cloud-save failure preserves previous cover",
    evidence: {
      saveError: result.error,
      oldCoverPreserved: after.record.detail.content.daysData["1"][0].coverPhoto.storagePath === oldCover,
      cleanupCalls: after.logs.filter((item) => item.kind === "storage_remove").length,
      saveRpcCount: after.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
      cloudVersion: after.version,
    },
  };
};

const runSaveRpcReadbackScenario = async ({ pageA, baseUrl }) => {
  const afterCommitSeed = await invoke(pageA, "seed", { scenario: "A", options: { failNextSaveRpc: "after_commit" } });
  assert.equal(afterCommitSeed.seedResponse.received.failNextSaveRpc, "after_commit");
  const afterCommitResult = await invoke(pageA, "updateTripToFourDays");
  assert.equal(afterCommitResult.error, null,
    "a committed Save RPC with a lost response must be confirmed by exact Cloud readback");
  const afterCommitState = await readServerState(baseUrl);
  assert.equal(afterCommitState.version, 2);
  assert.equal(afterCommitState.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1,
    "an ambiguous committed Save RPC must never be blindly replayed");
  assert.ok(afterCommitState.logs.some((item) => item.kind === "metadata_cas" && item.result === "updated"),
    "an exact readback may allow the Metadata CAS to continue");
  assert.deepEqual(Object.keys(afterCommitState.record.detail.content.daysData).sort(), ["1", "2", "3", "4"]);

  const beforeCommitSeed = await invoke(pageA, "seed", { scenario: "A", options: { failNextSaveRpc: "before_commit" } });
  assert.equal(beforeCommitSeed.seedResponse.received.failNextSaveRpc, "before_commit");
  const beforeCommitResult = await invoke(pageA, "updateTripToFourDays");
  assert.ok(beforeCommitResult.error,
    "a Save RPC failure without a matching Cloud readback must remain an error");
  const beforeCommitState = await readServerState(baseUrl);
  assert.equal(beforeCommitState.version, 1, "failed uncommitted Save RPC must not advance Cloud version");
  assert.equal(beforeCommitState.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1,
    "failed Save RPC must not be retried blindly");
  assert.equal(beforeCommitState.logs.filter((item) => item.kind === "metadata_cas" && item.result === "updated").length, 0,
    "Metadata CAS must not execute after an unconfirmed day increase");
  assert.deepEqual(Object.keys(beforeCommitState.record.detail.content.daysData).sort(), ["1", "2", "3"],
    "uncommitted Save RPC must preserve Cloud daysData");
  const beforeCommitLocal = await invoke(pageA, "readLocal");
  assert.equal(beforeCommitLocal.pending?.status, "pending",
    "the unconfirmed local Pending revision must remain available for a safe retry");

  const failedReadbackSeed = await invoke(pageA, "seed", {
    scenario: "A",
    options: { failNextSaveRpc: "before_commit", failReadbackVersionAfterSaveFailure: true },
  });
  assert.equal(failedReadbackSeed.seedResponse.received.failNextSaveRpc, "before_commit");
  const failedReadbackResult = await invoke(pageA, "updateTripToFourDays");
  assert.ok(failedReadbackResult.error, "the Editor must not claim success when its readback RPC also fails");
  const failedReadbackState = await readServerState(baseUrl);
  const failedReadbackLocal = await invoke(pageA, "readLocal");
  const failedReadbackRpc = failedReadbackState.logs.find((item) =>
    item.name === "tc_read_itinerary_version" && item.injectedFailure === "readback_failure");
  assert.ok(failedReadbackRpc, "the Fake Cloud must inject an actual readback version RPC error after Save RPC failure");
  assert.equal(failedReadbackState.version, 1, "failed Save and failed readback must leave Cloud version unchanged");
  assert.equal(failedReadbackState.record.meta.dayCount, 3, "metadata must not be committed without confirmed itinerary save");
  assert.deepEqual(Object.keys(failedReadbackState.record.detail.content.daysData).sort(), ["1", "2", "3"]);
  assert.equal(failedReadbackState.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1,
    "an ambiguous Save/readback failure must not replay Save RPC");
  assert.equal(failedReadbackState.logs.filter((item) => item.kind === "metadata_cas_received").length, 0,
    "Metadata CAS must not run when readback cannot confirm the Save RPC");
  assert.equal(failedReadbackLocal.pending?.status, "pending",
    "Pending must remain recoverable when the readback version RPC itself fails");
  assert.equal(failedReadbackLocal.pending?.editorOwned, true,
    "the failed Editor Pending must remain protected from autosync after readback failure");
  const retryLocal = await invoke(pageA, "readLocal");
  assert.equal(retryLocal.pending?.revision, failedReadbackLocal.pending?.revision,
    "the exact Pending revision must survive the failed readback without replacement");

  return {
    label: "Save RPC error and exact readback recovery",
    evidence: {
      afterCommit: { error: afterCommitResult.error, cloudVersion: afterCommitState.version, saveRpcCount: afterCommitState.logs.filter((item) => item.name === "tc_save_itinerary_days").length, metadataCasUpdated: afterCommitState.logs.some((item) => item.kind === "metadata_cas" && item.result === "updated") },
      beforeCommit: { error: beforeCommitResult.error, cloudVersion: beforeCommitState.version, saveRpcCount: beforeCommitState.logs.filter((item) => item.name === "tc_save_itinerary_days").length, metadataCasUpdated: beforeCommitState.logs.some((item) => item.kind === "metadata_cas" && item.result === "updated"), pendingStatus: beforeCommitLocal.pending?.status },
      readbackFailure: { error: failedReadbackResult.error, readbackRpcFailed: Boolean(failedReadbackRpc), cloudVersion: failedReadbackState.version, saveRpcCount: failedReadbackState.logs.filter((item) => item.name === "tc_save_itinerary_days").length, metadataCasCount: failedReadbackState.logs.filter((item) => item.kind === "metadata_cas_received").length, pendingStatus: failedReadbackLocal.pending?.status, editorOwned: failedReadbackLocal.pending?.editorOwned, revisionRetained: retryLocal.pending?.revision === failedReadbackLocal.pending?.revision },
    },
  };
};

const runCoordinatorBeforePendingScenario = async ({ pageA, baseUrl }) => {
  await invoke(pageA, "seed", "A");
  const heldStatus = await invoke(pageA, "holdCoordinatorForEditorTest");
  assert.equal(heldStatus.held, true,
    "the test must hold the exact browser Hook coordinator before invoking the Editor");
  const updateStart = await invoke(pageA, "startUpdateTripToFourDays");
  assert.equal(updateStart.started, true);
  assert.equal(updateStart.coordinatorInProgress, true);
  assert.equal(updateStart.currentTripDayCount, 3,
    "the Editor currentTrip state must remain untouched until its coordinator turn is acquired");
  assert.equal(updateStart.pending, null,
    "Editor Pending must not be written while the same Trip coordinator is held by the preceding write");
  const stateWhileQueued = await readServerState(baseUrl);
  assert.equal(stateWhileQueued.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 0,
    "the queued Editor must not start a Save RPC before acquiring its coordinator turn");
  assert.equal(stateWhileQueued.logs.filter((item) => item.kind === "metadata_cas_received").length, 0,
    "the queued Editor must not start Metadata CAS before acquiring its coordinator turn");

  await invoke(pageA, "releaseCoordinatorForEditorTest");
  const completed = await waitFor(async () => {
    const value = await invoke(pageA, "readCoordinatedEditorResult");
    return value ? JSON.parse(value) : null;
  }, "Editor work starts and finishes after coordinator release", 12000);
  assert.equal(completed.error, null,
    `the Editor must complete once its coordinator turn is acquired: ${JSON.stringify(completed)}`);
  const finalState = await readServerState(baseUrl);
  const finalLocal = await invoke(pageA, "readLocal");
  assert.equal(finalLocal.pending?.status, "synced",
    "the same Editor Pending must settle only after the coordinated write completes");
  assert.ok(finalState.logs.some((item) => item.name === "tc_save_itinerary_days" && item.result?.saved),
    "the Editor Save RPC must occur after the test-held coordinator is released");
  const coordinatorStatus = await invoke(pageA, "readLeaseCoordinatorStatus");
  assert.equal(coordinatorStatus.coordinatorInProgress, false,
    "the Hook outer coordinator must be released after its nested cloud save helpers finish");
  return {
    label: "Editor acquires coordinator before Pending/currentTrip side effects",
    evidence: {
      queuedPendingAbsent: updateStart.pending === null,
      saveRpcCountWhileQueued: stateWhileQueued.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
      metadataCasCountWhileQueued: stateWhileQueued.logs.filter((item) => item.kind === "metadata_cas_received").length,
      finalPendingStatus: finalLocal.pending?.status,
      finalCoordinatorReleased: !coordinatorStatus.coordinatorInProgress,
      saveRpcCountAfterRelease: finalState.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
    },
  };
};

const runLeaseDeniedCoordinatorReleaseScenario = async ({ pageA, baseUrl }) => {
  await invoke(pageA, "seed", "A");
  await fetch(`${baseUrl}/__race/hold-remote-lease`, { method: "POST" });
  const denied = await invoke(pageA, "updateTripToFourDays");
  assert.ok(denied.error, "Editor submission must reject when the remote Fake Cloud Lease is held by another client");
  assert.match(denied.error.message, /另一個裝置持有旅程編輯權/);
  const state = await readServerState(baseUrl);
  const local = await invoke(pageA, "readLocal");
  const status = await invoke(pageA, "readLeaseCoordinatorStatus");
  const leaseClaim = state.logs.find((item) =>
    item.name === "tc_claim_itinerary_trip_edit_lease" && item.result?.acquired === false);
  assert.ok(leaseClaim, "the actual Lease service claim must receive an explicit acquired=false response");
  assert.equal(local.pending?.status, "pending",
    "local Pending must remain available when another device owns the Lease");
  assert.equal(local.pending?.editorOwned, true,
    "the denied Editor Pending must be protected from background autosync");
  assert.equal(local.storedRecord?.meta.dayCount, 4,
    "the local Editor change remains available for retry");
  assert.equal(state.record.meta.dayCount, 3,
    "the remote Cloud metadata must remain unchanged after Lease denial");
  assert.equal(state.version, 1, "Lease denial must not alter itinerary version");
  assert.deepEqual(Object.keys(state.record.detail.content.daysData).sort(), ["1", "2", "3"],
    "Lease denial must not alter Cloud daysData");
  assert.equal(state.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 0,
    "Save RPC must not run after Lease denial");
  assert.equal(state.logs.filter((item) => item.kind === "metadata_cas_received").length, 0,
    "Metadata CAS must not run after Lease denial");
  assert.equal(state.logs.filter((item) => item.name === "tc_release_itinerary_trip_edit_lease").length, 0,
    "a denied client must not release the remote device Lease");
  assert.equal(status.locallyHeldLease, false);
  assert.equal(status.coordinatorInProgress, false,
    "the outer coordinator must be released even when the inner Lease claim rejects");
  const protectedRevision = local.pending.revision;

  await invoke(pageA, "releaseRemoteLease");
  const retry = await invoke(pageA, "updateTripToFourDays");
  assert.equal(retry.error, null, "an explicit Editor retry must work after the remote Lease is released");
  const afterRetry = await readServerState(baseUrl);
  const retryLocal = await invoke(pageA, "readLocal");
  assert.equal(retryLocal.pending?.status, "synced");
  assert.equal(afterRetry.record.meta.dayCount, 4);
  assert.deepEqual(Object.keys(afterRetry.record.detail.content.daysData).sort(), ["1", "2", "3", "4"]);
  assert.equal(afterRetry.version, 2);
  return {
    label: "Real Hook Lease denial, Pending protection and coordinator release",
    evidence: {
      deniedLeaseClaim: leaseClaim.result,
      localPendingStatus: local.pending.status,
      localPendingEditorOwned: local.pending.editorOwned,
      cloudUntouched: state.record.meta.dayCount === 3 && state.version === 1,
      saveRpcCount: state.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
      metadataCasCount: state.logs.filter((item) => item.kind === "metadata_cas_received").length,
      coordinatorReleased: !status.coordinatorInProgress,
      pendingRevisionProtected: protectedRevision === local.pending.revision,
      retryError: retry.error,
      retryPendingStatus: retryLocal.pending?.status,
      retryCloudVersion: afterRetry.version,
    },
  };
};
const runMetadataCasFailureRetryScenario = async ({ pageA, baseUrl }) => {
  const seed = await invoke(pageA, "seed", {
    scenario: "A",
    options: { failNextMetadataCas: "before_commit" },
  });
  assert.equal(seed.seedResponse.received.failNextMetadataCas, "before_commit");
  const first = await invoke(pageA, "updateTripToFourDays");
  assert.ok(first.error, "the injected Metadata CAS failure must fail the first Editor attempt");
  const firstState = await readServerState(baseUrl);
  const firstLocal = await invoke(pageA, "readLocal");
  assert.equal(firstState.version, 2,
    "the Save RPC must have committed daysData before the injected Metadata CAS failure");
  assert.deepEqual(Object.keys(firstState.record.detail.content.daysData).sort(), ["1", "2", "3", "4"]);
  assert.equal(firstState.record.meta.dayCount, 3,
    "failed Metadata CAS must leave Cloud dayCount unchanged");
  assert.equal(firstState.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1,
    "the first attempt must commit exactly one Save RPC");
  assert.equal(firstState.logs.filter((item) => item.kind === "metadata_cas" && item.result === "injected_db_error").length, 1);
  assert.equal(firstLocal.pending?.status, "pending",
    "Pending must remain recoverable after Save RPC success and Metadata CAS failure");
  await delay(250);
  const afterFailedAutosync = await readServerState(baseUrl);
  const pendingAfterFailedAutosync = await invoke(pageA, "readLocal");
  assert.equal(afterFailedAutosync.version, 2,
    "background autosync must not settle an Editor-owned Pending revision after Metadata CAS failure");
  assert.equal(afterFailedAutosync.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1,
    "background autosync must not replay or settle Editor-owned Pending work");
  assert.equal(pendingAfterFailedAutosync.pending?.status, "pending");

  const retry = await invoke(pageA, "updateTripToFourDays");
  const retryState = await readServerState(baseUrl);
  assert.equal(retry.error, null, "a same-target retry must complete the remaining Metadata CAS");
  assert.equal(retryState.version, 2,
    "the retry must not re-submit the already committed daysData Save RPC");
  assert.equal(retryState.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1,
    "only the first attempt may submit the Save RPC");
  assert.equal(retryState.record.meta.dayCount, 4);
  assert.deepEqual(Object.keys(retryState.record.detail.content.daysData).sort(), ["1", "2", "3", "4"]);
  const casEvents = retryState.logs.filter((item) => item.kind === "metadata_cas_received");
  assert.equal(casEvents.length, 2, "first attempt and retry must each perform Metadata CAS");
  const saveRpcUpdatedAt = retryState.logs.find((item) => item.name === "tc_save_itinerary_days")?.result?.updated_at;
  assert.equal(casEvents[0].filters.updated_at, saveRpcUpdatedAt,
    "the first Metadata CAS must use the successful Save RPC updated_at");
  assert.equal(casEvents[1].filters.updated_at, saveRpcUpdatedAt,
    "the retry Metadata CAS must use the latest Cloud updated_at, not the pre-Save snapshot");
  const local = await invoke(pageA, "readLocal");
  assert.equal(local.pending?.status, "synced",
    "Pending may settle only after the retry confirms metadata convergence");
  return {
    label: "Metadata CAS failure and safe retry",
    evidence: {
      first: {
        error: first.error,
        cloudVersion: firstState.version,
        casFailed: firstState.logs.some((item) => item.kind === "metadata_cas" && item.result === "injected_db_error"),
        pendingStatus: firstLocal.pending?.status,
        saveRpcCount: firstState.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
      },
      retry: {
        error: retry.error,
        cloudVersion: retryState.version,
        casUpdated: retryState.logs.some((item) => item.kind === "metadata_cas" && item.result === "updated"),
        saveRpcResults: retryState.logs.filter((item) => item.name === "tc_save_itinerary_days").map((item) => item.result),
        casExpectedUpdatedAt: casEvents.map((item) => item.filters.updated_at),
        finalDayCount: retryState.record.meta.dayCount,
        pendingStatus: local.pending?.status,
      },
    },
  };
};

const runPostCasPreSaveFailureRetryScenario = async ({ pageA, baseUrl }) => {
  const seed = await invoke(pageA, "seed", {
    scenario: "shrink",
    options: { failPostMetadataVersionReadAfterCas: true },
  });
  assert.equal(seed.seedResponse.received.failPostMetadataVersionReadAfterCas, true);
  const first = await invoke(pageA, "updateTripToThreeDays");
  assert.ok(first.error, "the injected post-CAS version-read failure must stop before Save RPC");
  const failedState = await readServerState(baseUrl);
  const failedLocal = await invoke(pageA, "readLocal");
  const failedVersionRead = failedState.logs.find((item) =>
    item.name === "tc_read_itinerary_version" && item.injectedFailure === "post_metadata_after_cas");
  assert.ok(failedState.logs.some((item) => item.kind === "metadata_cas" && item.result === "updated"),
    "Metadata CAS must commit before the injected failure");
  assert.ok(failedVersionRead, "the injected failure must occur on the version read after Metadata CAS");
  assert.equal(failedState.record.meta.dayCount, 3,
    "the committed Metadata CAS must retain the target dayCount");
  assert.deepEqual(Object.keys(failedState.record.detail.content.daysData).sort(), ["1", "2", "3", "4"],
    "the pre-Save failure must preserve the not-yet-trimmed Cloud daysData key");
  assert.equal(failedState.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 0,
    "Save RPC must not start after the injected post-CAS version-read failure");
  assert.equal(failedLocal.pending?.status, "pending",
    "the same target must remain recoverable as Pending after the post-CAS failure");
  assert.equal(failedState.leaseOwner, null,
    "the Editor Lease must be released even when the post-CAS version read fails");

  const retry = await invoke(pageA, "updateTripToThreeDays");
  assert.equal(retry.error, null, "same-target Editor retry must finish the remaining Save RPC");
  const retryState = await readServerState(baseUrl);
  const retryLocal = await invoke(pageA, "readLocal");
  assert.equal(retryState.record.meta.dayCount, 3);
  assert.deepEqual(Object.keys(retryState.record.detail.content.daysData).sort(), ["1", "2", "3"]);
  assert.equal(retryState.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1,
    "the retry must perform exactly one Save RPC after the pre-Save failure");
  assert.equal(retryState.version, 2,
    "the retry must advance the itinerary version exactly once");
  assert.equal(retryLocal.pending?.status, "synced",
    "Pending may settle only after the retry completes Cloud save and readback");
  return {
    label: "Post-Metadata-CAS failure before Save RPC and same-target Editor retry",
    evidence: {
      firstAttempt: {
        error: first.error,
        metadataCasCommitted: Boolean(failedVersionRead),
        failedStep: "post_metadata_version_read",
        saveRpcCount: failedState.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
        cloudDayCount: failedState.record.meta.dayCount,
        cloudDaysDataKeys: Object.keys(failedState.record.detail.content.daysData),
        pendingStatus: failedLocal.pending?.status,
        leaseReleased: failedState.leaseOwner === null,
      },
      sameTargetRetry: {
        error: retry.error,
        saveRpcCount: retryState.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
        cloudVersion: retryState.version,
        cloudDayCount: retryState.record.meta.dayCount,
        cloudDaysDataKeys: Object.keys(retryState.record.detail.content.daysData),
        pendingStatus: retryLocal.pending?.status,
      },
    },
  };
};

const runShrinkFailureRecoveryScenario = async ({ pageA, baseUrl }) => {
  const casSeed = await invoke(pageA, "seed", {
    scenario: "shrink",
    options: { failNextMetadataCas: "before_commit" },
  });
  assert.equal(casSeed.seedResponse.received.failNextMetadataCas, "before_commit");
  const casFailure = await invoke(pageA, "updateTripToThreeDays");
  assert.ok(casFailure.error, "a failed shrink Metadata CAS must reject the Editor operation");
  const afterCasFailure = await readServerState(baseUrl);
  const localAfterCasFailure = await invoke(pageA, "readLocal");
  assert.equal(afterCasFailure.record.meta.dayCount, 4,
    "failed shrink Metadata CAS must leave Cloud dayCount unchanged");
  assert.deepEqual(Object.keys(afterCasFailure.record.detail.content.daysData).sort(), ["1", "2", "3", "4"],
    "failed shrink Metadata CAS must not dispatch a Save RPC that removes day 4");
  assert.equal(afterCasFailure.version, 1);
  assert.equal(afterCasFailure.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 0,
    "shrink Save RPC must not run after Metadata CAS failure");
  assert.equal(localAfterCasFailure.pending?.status, "pending",
    "the local shrink Pending revision must remain recoverable after CAS failure");

  const casRetry = await invoke(pageA, "updateTripToThreeDays");
  assert.equal(casRetry.error, null, "retry must complete shrink after re-reading latest Cloud Snapshot");
  const afterCasRetry = await readServerState(baseUrl);
  assert.equal(afterCasRetry.record.meta.dayCount, 3);
  assert.deepEqual(Object.keys(afterCasRetry.record.detail.content.daysData).sort(), ["1", "2", "3"]);
  assert.equal(afterCasRetry.version, 2);
  assert.equal(afterCasRetry.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1);
  assert.equal((await invoke(pageA, "readLocal")).pending?.status, "synced");

  const saveSeed = await invoke(pageA, "seed", {
    scenario: "shrink",
    options: { failNextSaveRpc: "before_commit" },
  });
  assert.equal(saveSeed.seedResponse.received.failNextSaveRpc, "before_commit");
  const saveFailure = await invoke(pageA, "updateTripToThreeDays");
  assert.ok(saveFailure.error, "a failed shrink Save RPC must reject the Editor operation");
  const afterSaveFailure = await readServerState(baseUrl);
  const localAfterSaveFailure = await invoke(pageA, "readLocal");
  assert.equal(afterSaveFailure.record.meta.dayCount, 3,
    "successful shrink Metadata CAS may commit before the itinerary Save RPC");
  assert.deepEqual(Object.keys(afterSaveFailure.record.detail.content.daysData).sort(), ["1", "2", "3", "4"],
    "failed shrink Save RPC must leave the extra Cloud daysData key intact");
  assert.equal(afterSaveFailure.version, 1,
    "failed shrink Save RPC must not advance the itinerary version");
  assert.equal(afterSaveFailure.logs.filter((item) => item.kind === "metadata_cas" && item.result === "updated").length, 1);
  assert.equal(afterSaveFailure.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1);
  assert.equal(localAfterSaveFailure.pending?.status, "pending",
    "Pending must remain pending when shrink Metadata CAS succeeds but Save RPC fails");

  await delay(250);
  const afterFailedAutosync = await readServerState(baseUrl);
  const localAfterFailedAutosync = await invoke(pageA, "readLocal");
  assert.equal(afterFailedAutosync.version, 1,
    "background autosync must not retry an Editor-owned Pending revision after its cloud save failed");
  assert.equal(afterFailedAutosync.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 1,
    "background autosync must not issue a second Save RPC after Editor failure");
  assert.equal(localAfterFailedAutosync.pending?.status, "pending");

  const saveRetry = await invoke(pageA, "updateTripToThreeDays");
  assert.equal(saveRetry.error, null, "same-target shrink retry must finish trimming Cloud daysData");
  const afterSaveRetry = await readServerState(baseUrl);
  assert.equal(afterSaveRetry.record.meta.dayCount, 3);
  assert.deepEqual(Object.keys(afterSaveRetry.record.detail.content.daysData).sort(), ["1", "2", "3"]);
  assert.equal(afterSaveRetry.version, 2);
  assert.equal(afterSaveRetry.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 2);
  assert.equal((await invoke(pageA, "readLocal")).pending?.status, "synced");

  const evidence = {
    metadataCasFailure: {
      error: casFailure.error,
      cloudDayCount: afterCasFailure.record.meta.dayCount,
      cloudDaysDataKeys: Object.keys(afterCasFailure.record.detail.content.daysData),
      saveRpcCount: afterCasFailure.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
      pendingStatus: localAfterCasFailure.pending?.status,
      retryError: casRetry.error,
      finalDayCount: afterCasRetry.record.meta.dayCount,
      finalDaysDataKeys: Object.keys(afterCasRetry.record.detail.content.daysData),
      finalVersion: afterCasRetry.version,
    },
    saveRpcFailure: {
      error: saveFailure.error,
      cloudDayCount: afterSaveFailure.record.meta.dayCount,
      cloudDaysDataKeys: Object.keys(afterSaveFailure.record.detail.content.daysData),
      saveRpcCount: afterSaveFailure.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
      pendingStatus: localAfterSaveFailure.pending?.status,
      retryError: saveRetry.error,
      finalDayCount: afterSaveRetry.record.meta.dayCount,
      finalDaysDataKeys: Object.keys(afterSaveRetry.record.detail.content.daysData),
      finalVersion: afterSaveRetry.version,
    },
  };
  for (const [scenarioName, scenarioEvidence] of Object.entries(evidence)) {
    for (const [field, value] of Object.entries(scenarioEvidence)) {
      assert.notEqual(value, undefined, `${scenarioName}.${field} must be recorded in shrink failure evidence`);
    }
  }
  return {
    label: "Shrink day-count CAS and Save RPC failures",
    evidence,
  };
};

const runM01RouteRebaseScenario = async ({ pageA, baseUrl }) => {
  await invoke(pageA, "seed", "M-01");
  const result = await invoke(pageA, "saveEditedMiddleCardWithRecalculation");
  assert.equal(result.saveResult?.localSaved, true,
    `M-01 edit must be written to local Pending: ${JSON.stringify({ saveResult: result.saveResult, pending: result.local.pending, storedB: result.local.daysData?.["1"]?.find((item) => item.id === "route-b"), cloudVersion: result.cloudVersion })}`);
  assert.equal(result.saveResult?.cloudSynced, true,
    `M-01 edit must synchronize to Fake Cloud: ${JSON.stringify({ saveResult: result.saveResult, pending: result.local.pending, cloudVersion: result.cloudVersion, cloudLogs: (await readServerState(baseUrl)).logs })}`);
  assert.equal(result.cloudVersion?.version, 2, "M-01 Save RPC must advance Fake Cloud version exactly once");
  assert.ok(result.recalculationInput, "route recalculation must run after the final merged card snapshot is produced");
  const recalculatedB = result.local.pending?.pendingDaysData?.["1"]?.find((item) => item.id === "route-b");
  const cloudB = result.cloudRecord?.detail?.content?.daysData?.["1"]?.find((item) => item.id === "route-b");
  const cloudA = result.cloudRecord?.detail?.content?.daysData?.["1"]?.find((item) => item.id === "route-a");
  assert.equal(recalculatedB?.place?.placeId, "place-bnewbbbb");
  assert.equal(recalculatedB?.travelToNext?.originKey, "place:place-bnewbbbb");
  assert.equal(recalculatedB?.travelToNext?.destinationKey, "place:place-ccccccccc");
  assert.equal(cloudB?.travelToNext?.originKey, "place:place-bnewbbbb",
    "Fake Cloud must persist the fresh B→C estimate instead of dropping it during reconciliation");
  assert.equal(cloudB?.travelToNext?.destinationKey, "place:place-ccccccccc");
  assert.equal(cloudA?.travelToNext, undefined,
    "the old A→B estimate must be invalidated because its destination changed");
  assert.equal(result.local.pending?.status, "synced", "Pending must settle after successful Cloud readback");
  const state = await readServerState(baseUrl);
  const saveRpc = state.logs.filter((item) => item.name === "tc_save_itinerary_days");
  assert.equal(saveRpc.length, 1, "M-01 edit must issue exactly one Save RPC");
  assert.equal(saveRpc[0].result?.saved, true);
  const savePayloadDayOne = saveRpc[0].payload["1"];
  assert.deepEqual(savePayloadDayOne.map((item) => item.id), ["route-a", "route-b", "route-c"],
    "the Save RPC payload must contain the original A→B→C cards, not an empty or truncated itinerary");
  const savePayloadB = savePayloadDayOne.find((item) => item.id === "route-b");
  assert.deepEqual(savePayloadB?.travelToNext, cloudB.travelToNext,
    "the Save RPC payload must contain the recalculated B→C estimate");
  assert.equal(savePayloadB?.travelToNext?.originKey, "place:place-bnewbbbb");
  assert.equal(savePayloadB?.travelToNext?.destinationKey, "place:place-ccccccccc");
  return {
    label: "M-01-B existing middle card place edit, post-rebase route recalculation and Fake Cloud readback",
    evidence: {
      saveResult: result.saveResult,
      cloudVersion: result.cloudVersion,
      saveRpcCount: saveRpc.length,
      saveRpcDayOneCardIds: savePayloadDayOne.map((item) => item.id),
      pendingStatus: result.local.pending?.status,
      recalculationInputBPlace: result.recalculationInput["1"].find((item) => item.id === "route-b")?.place?.placeId,
      localBtoC: recalculatedB?.travelToNext,
      cloudBtoC: cloudB?.travelToNext,
      cloudAtoB: cloudA?.travelToNext ?? null,
      cloudReadbackMatchesPending: JSON.stringify(result.cloudRecord.detail.content.daysData) === JSON.stringify(result.local.pending?.pendingDaysData),
    },
  };
};

const runParticipantHydrationFallbackScenario = async ({ pageA, baseUrl }) => {
  await invoke(pageA, "seed", "A");
  const result = await invoke(pageA, "updateTripHydrationFailure");
  assert.equal(result.error, null, "CAS hydration failure must use the last-known mapping and continue safely");
  assert.equal(result.cloudRecord.meta.dayCount, 3, "metadata CAS must remain applied after participant hydration failure");
  assert.deepEqual(Object.keys(result.cloudRecord.detail.content.daysData).sort(), ["1", "2", "3"],
    "metadata CAS hydration fallback must preserve the existing authoritative Cloud daysData snapshot");
  assert.deepEqual(result.cloudRecord.meta.participantEmailMap, { A: "a@example.invalid", B: "b@example.invalid" },
    "fallback must use only the last-known participant mapping supplied by the caller");
  assert.ok(result.events.some((event) => JSON.stringify(event).includes("trip_editor.participant_hydration.fallback")),
    `fallback must be explicitly recorded without hiding the hydration failure: ${JSON.stringify(result.events)}`);
  const state = await readServerState(baseUrl);
  assert.equal(state.logs.filter((item) => item.kind === "metadata_cas" && item.result === "updated").length, 1,
    "the metadata CAS must commit exactly once");
  assert.equal(state.logs.filter((item) => item.name === "tc_save_itinerary_days").length, 0,
    "the direct Metadata CAS hydration test must not invoke the itinerary Save RPC");
  return {
    label: "Post-CAS participant hydration failure fallback",
    evidence: {
      updateError: result.error,
      metadataCasCount: 1,
      saveRpcCount: state.logs.filter((item) => item.name === "tc_save_itinerary_days").length,
      saveRpcResults: state.logs.filter((item) => item.name === "tc_save_itinerary_days").map((item) => ({
        expectedVersion: item.expectedVersion,
        result: item.result,
        injectedFailure: item.injectedFailure ?? null,
      })),
      participantMapping: result.cloudRecord.meta.participantEmailMap,
      fallbackRecorded: true,
      cloudVersion: state.version,
    },
  };
};

const main = async () => {
  assert.equal(process.version, NODE_REQUIRED, `Expected project Node ${NODE_REQUIRED}, received ${process.version}`);
  const actualHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  const actualBranch = execFileSync("git", ["branch", "--show-current"], { cwd: ROOT, encoding: "utf8" }).trim();
  assert.equal(actualBranch, "develop", `This isolated harness targets develop; current branch is ${actualBranch}`);
  assert.ok(existsSync(CHROME_EXE), `Chrome executable not found: ${CHROME_EXE}`);

  const vite = await createServer({
    configFile: false,
    root: FIXTURE_ROOT,
    appType: "spa",
    optimizeDeps: { force: true },
    plugins: [fakeCloudPlugin],
    server: { host: "127.0.0.1", port: 0, strictPort: false },
    logLevel: "error",
  });
  await vite.listen();
  const address = vite.httpServer.address();
  const port = typeof address === "object" && address ? address.port : null;
  if (!port) throw new Error("Could not determine isolated Vite server port");
  const baseUrl = `http://127.0.0.1:${port}`;

  const runStamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const outputDir = path.join(OUTPUT_ROOT, `trip-editor-daycount-cas-isolation-${runStamp}`);
  await mkdir(outputDir, { recursive: true });
  const profileDir = path.join(os.tmpdir(), `tc-race-chrome-profile-${process.pid}-${Date.now()}`);
  await mkdir(profileDir, { recursive: true });
  const chrome = spawn(CHROME_EXE, [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--disable-extensions",
    "--disable-features=Translate,MediaRouter",
    "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDir}`,
    "about:blank",
  ], { stdio: "ignore", windowsHide: true });

  let pageA;
  let pageB;
  let browserWs;
  let browserClient;
  let scenarioResults = [];
  let failure = null;
  const devtoolsFile = path.join(profileDir, "DevToolsActivePort");
  let environmentClosed = false;
  const cleanupEnvironment = async () => {
    if (environmentClosed) return;
    pageA?.close();
    pageB?.close();
    try { await browserClient?.call("Browser.close"); } catch {}
    browserClient?.close();
    if (chrome.exitCode === null && chrome.signalCode === null) {
      const waitForChromeExit = new Promise((resolve, reject) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          resolve();
        };
        const timeout = setTimeout(() => {
          if (settled) return;
          settled = true;
          chrome.off("exit", finish);
          reject(new Error("Timed out waiting for isolated Chrome to exit before profile cleanup"));
        }, 10000);
        chrome.once("exit", finish);
        if (chrome.exitCode !== null || chrome.signalCode !== null) finish();
      });
      chrome.kill();
      await waitForChromeExit;
    }
    await vite.close();
    await rm(profileDir, { recursive: true, force: true });
    if (existsSync(profileDir)) throw new Error(`Temporary Chrome profile still exists after cleanup: ${profileDir}`);
    for (const item of scenarioResults) {
      if (item.restoration) item.restoration.temporaryChromeProfile = "removed_after_suite";
    }
    environmentClosed = true;
  };
  try {
    await waitFor(async () => existsSync(devtoolsFile), "isolated Chrome DevTools endpoint", 15000);
    let activePortText = "";
    for (let attempt = 0; attempt < 20; attempt += 1) {
      try { activePortText = await readFile(devtoolsFile, "utf8"); break; }
      catch (error) {
        if (error?.code !== "EBUSY" || attempt === 19) throw error;
        await delay(100);
      }
    }
    const debugPort = Number(activePortText.split(/\r?\n/)[0]);
    if (!Number.isInteger(debugPort)) throw new Error("Invalid DevToolsActivePort file");
    const versionInfo = await waitFor(async () => {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
      return response.ok ? response.json() : null;
    }, "Chrome DevTools version");
    browserWs = versionInfo.webSocketDebuggerUrl;
    browserClient = await new CdpClient(browserWs).connect();

    pageA = await openPage(debugPort, `${baseUrl}${HARNESS_URL}?client=A`);
    await invoke(pageA, "waitReady");
    const scenarioUrl = `${baseUrl}${HARNESS_URL}?client=A`;
    const runIsolatedScenario = async (scenario) => {
      await reloadHarness(pageA, scenarioUrl);
      await pageA.evaluate("localStorage.clear(); sessionStorage.clear();");
      await reloadHarness(pageA, scenarioUrl);
      await invoke(pageA, "waitReady");
      await delay(250);
      const baselineCloud = await readFakeCloudSnapshot(baseUrl);
      const baselineBrowser = await readBrowserStorageSnapshot(pageA);
      await fetch(`${baseUrl}/__race/restore`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ state: baselineCloud }),
      });
      let result;
      let scenarioError = null;
      try {
        result = await scenario({ pageA, baseUrl });
      } catch (error) {
        scenarioError = error;
      }
      let restorationError = null;
      try {
        await fetch(`${baseUrl}/__race/release-save`, { method: "POST" });
        await fetch(`${baseUrl}/__race/release-cas`, { method: "POST" });
        await waitFor(async () => {
          try { return await readFakeCloudSnapshot(baseUrl); }
          catch { return null; }
        }, "all Fake Cloud mutations to settle before restoring scenario baseline", 8000);
        await restoreFakeCloudSnapshot(baseUrl, baselineCloud);
        await restoreBrowserStorageSnapshot(pageA, baselineBrowser);
        await reloadHarness(pageA, scenarioUrl);
        await restoreFakeCloudSnapshot(baseUrl, baselineCloud);
        const restoredCloud = await readFakeCloudSnapshot(baseUrl);
        const restoredBrowser = await readBrowserStorageSnapshot(pageA);
        assert.deepEqual(restoredCloud, baselineCloud,
          "Fake Cloud record, version, lease, injected-fault flags and logs must return to the exact pre-scenario snapshot");
        assert.deepEqual(restoredBrowser, baselineBrowser,
          "browser localStorage and sessionStorage must return to the exact pre-scenario snapshot");
        if (result) {
          result.restoration = {
            fakeCloud: "restored_exactly",
            browserStorage: "restored_exactly",
            baselineTripPresent: Boolean(baselineCloud.record),
            temporaryChromeProfile: "isolated_until_suite_cleanup",
          };
        }
      } catch (error) {
        restorationError = error;
      }
      if (scenarioError && restorationError) {
        throw new AggregateError([scenarioError, restorationError], "Scenario failed and its pre-scenario state could not be fully restored");
      }
      if (restorationError) throw restorationError;
      if (scenarioError) throw scenarioError;
      scenarioResults.push(result);
    };
    await runIsolatedScenario(runDayCountScenario);
    await runIsolatedScenario(runEditorAutosyncCoordinatorScenario);
    await runIsolatedScenario(runCoordinatorBeforePendingScenario);
    await runIsolatedScenario(runLeaseDeniedCoordinatorReleaseScenario);
    await runIsolatedScenario(runRemoteCloudConflictAndCrossSessionRecoveryScenario);
    await runIsolatedScenario(runMetadataCasFailureRetryScenario);
    await runIsolatedScenario(runSaveRpcReadbackScenario);
    await runIsolatedScenario(runPostCasPreSaveFailureRetryScenario);
    await runIsolatedScenario(runShrinkFailureRecoveryScenario);
    await runIsolatedScenario(runM01RouteRebaseScenario);
    await runIsolatedScenario(runParticipantHydrationFallbackScenario);

    await cleanupEnvironment();
    await mkdir(outputDir, { recursive: true });
    const report = {
      status: "PASS",
      generatedAt: now(),
      head: actualHead,
      branch: "develop",
      environment: {
        node: process.version,
        chrome: CHROME_EXE,
        chromeProfile: "temporary isolated profile (removed after run)",
        browserTabs: 1,
        origin: baseUrl,
        localStorage: "isolated to the single test tab",
        sessionStorage: "isolated single-tab session",
        cloud: "in-memory Fake Cloud only; no Supabase endpoint configured",
        lease: "real itineraryCardEditLeaseService; only RPC responses are faked",
      },
      scenarios: scenarioResults,
    };
    await writeFile(path.join(outputDir, "results.json"), JSON.stringify(report, null, 2), "utf8");
    const summary = [
      "# Trip Editor day-count CAS isolation",
      "",
      `Generated: ${report.generatedAt}`,
      `HEAD: ${report.head} (develop)`,
      "",
      ...scenarioResults.flatMap((item) => {
        const evidence = item.evidence;
        if (item.label === "Editor and Pending autosync share per-Trip write coordinator") {
          return [
            `## ${item.label}`,
            `- Save RPC count while Editor blocked=${evidence.saveRpcCountWhileEditorBlocked}; final Save RPC count=${evidence.finalSaveRpcCount}; Cloud version=${evidence.cloudVersion}`,
            `- Cloud daysData keys=${evidence.cloudDayDataKeys.join(",")}; autosync result=${JSON.stringify(evidence.autosyncResult)}`,
            "",
          ];
        }
        if (item.label === "Metadata CAS failure and safe retry") {
          return [
            `## ${item.label}`,
            `- First attempt: error=${Boolean(evidence.first.error)}; Cloud version=${evidence.first.cloudVersion}; CAS failure=${evidence.first.casFailed}; Pending=${evidence.first.pendingStatus}; RPC count=${evidence.first.saveRpcCount}`,
            `- Retry: error=${Boolean(evidence.retry.error)}; Cloud version=${evidence.retry.cloudVersion}; CAS updated=${evidence.retry.casUpdated}; Save RPC results=${JSON.stringify(evidence.retry.saveRpcResults)}`,
            "",
          ];
        }
        if (item.label === "Save RPC error and exact readback recovery") {
          return [
            `## ${item.label}`,
            `- Commit then lose response: version=${evidence.afterCommit.cloudVersion}; Save RPC count=${evidence.afterCommit.saveRpcCount}; Metadata CAS updated=${evidence.afterCommit.metadataCasUpdated}`,
            `- Fail before commit: version=${evidence.beforeCommit.cloudVersion}; Save RPC count=${evidence.beforeCommit.saveRpcCount}; Metadata CAS updated=${evidence.beforeCommit.metadataCasUpdated}; Pending=${evidence.beforeCommit.pendingStatus}`,
            "",
          ];
        }
        if (item.label === "Post-Metadata-CAS failure before Save RPC and same-target Editor retry") {
          return [
            `## ${item.label}`,
            `- First attempt: failed step=${evidence.firstAttempt.failedStep}; CAS committed=${evidence.firstAttempt.metadataCasCommitted}; Save RPC count=${evidence.firstAttempt.saveRpcCount}; dayCount=${evidence.firstAttempt.cloudDayCount}; daysData keys=${evidence.firstAttempt.cloudDaysDataKeys.join(",")}; Pending=${evidence.firstAttempt.pendingStatus}; Lease released=${evidence.firstAttempt.leaseReleased}`,
            `- Same-target retry: error=${Boolean(evidence.sameTargetRetry.error)}; Save RPC count=${evidence.sameTargetRetry.saveRpcCount}; version=${evidence.sameTargetRetry.cloudVersion}; dayCount=${evidence.sameTargetRetry.cloudDayCount}; daysData keys=${evidence.sameTargetRetry.cloudDaysDataKeys.join(",")}; Pending=${evidence.sameTargetRetry.pendingStatus}`,
            "",
          ];
        }
        if (item.label === "Shrink day-count CAS and Save RPC failures") {
          return [
            `## ${item.label}`,
            `- Metadata CAS failure: error=${Boolean(evidence.metadataCasFailure.error)}; Cloud dayCount=${evidence.metadataCasFailure.cloudDayCount}; daysData keys=${evidence.metadataCasFailure.cloudDaysDataKeys.join(",")}; Save RPC count=${evidence.metadataCasFailure.saveRpcCount}; Pending=${evidence.metadataCasFailure.pendingStatus}`,
            `- CAS retry: error=${Boolean(evidence.metadataCasFailure.retryError)}; final dayCount=${evidence.metadataCasFailure.finalDayCount}; keys=${evidence.metadataCasFailure.finalDaysDataKeys.join(",")}; version=${evidence.metadataCasFailure.finalVersion}`,
            `- Save RPC failure: error=${Boolean(evidence.saveRpcFailure.error)}; Cloud dayCount=${evidence.saveRpcFailure.cloudDayCount}; daysData keys=${evidence.saveRpcFailure.cloudDaysDataKeys.join(",")}; Save RPC count=${evidence.saveRpcFailure.saveRpcCount}; Pending=${evidence.saveRpcFailure.pendingStatus}`,
            `- Save retry: error=${Boolean(evidence.saveRpcFailure.retryError)}; final dayCount=${evidence.saveRpcFailure.finalDayCount}; keys=${evidence.saveRpcFailure.finalDaysDataKeys.join(",")}; version=${evidence.saveRpcFailure.finalVersion}`,
            "",
          ];
        }
        if (item.label === "Post-CAS participant hydration failure fallback") {
          return [
            `## ${item.label}`,
            `- Metadata CAS count=${evidence.metadataCasCount}; Save RPC count=${evidence.saveRpcCount}; version=${evidence.cloudVersion}; fallback recorded=${evidence.fallbackRecorded}`,
            `- Save RPC results=${JSON.stringify(evidence.saveRpcResults)}`,
            `- Participant mapping=${JSON.stringify(evidence.participantMapping)}`,
            "",
          ];
        }
        if (item.label === "Trip Editor day-count save ordering") {
          return [
            `## ${item.label}`,
            `- Increase 3 → 4: Save RPC before CAS=${evidence.increase.saveBeforeCas}; payload keys=${evidence.increase.saveRpcPayloadKeys.join(",")}; CAS uses Save updated_at=${evidence.increase.casUpdatedAtMatchesSaveRpc}; Cloud readable=${evidence.increase.cloudReadable}; version=${evidence.increase.version}`,
            `- Metadata-only: Save RPC count=${evidence.metadataOnly.saveRpcCount}; version=${evidence.metadataOnly.cloudVersion}`,
            `- Shrink 4 → 3: CAS before Save RPC=${evidence.shrink.casBeforeSave}; final keys=${evidence.shrink.finalDayDataKeys.join(",")}; version=${evidence.shrink.cloudVersion}`,
            "",
          ];
        }
        return [
          `## ${item.label}`,
          `- Evidence=${JSON.stringify(evidence)}`,
          "",
        ];
      }),
      "Per-scenario cleanup: Fake Cloud and browser localStorage/sessionStorage were restored to exact pre-scenario snapshots and verified; temporary Chrome profile removed after the suite.",
      "Full request/response logs and snapshots are in results.json.",
    ].join("\n");
    await writeFile(path.join(outputDir, "summary.md"), summary, "utf8");
    console.log(JSON.stringify({ status: "PASS", outputDir, scenarios: scenarioResults.map((item) => ({ label: item.label, evidence: item.evidence })) }, null, 2));
  } catch (error) {
    failure = error;
    const failedReport = {
      status: "FAIL",
      generatedAt: now(),
      head: actualHead,
      branch: "develop",
      error: { name: error?.name || "Error", message: error?.message || String(error), stack: error?.stack || "" },
      cloudState: clone(cloud),
      completedScenarios: scenarioResults,
    };
    try {
      await writeFile(path.join(outputDir, "failure.json"), JSON.stringify({ ...failedReport, pendingState: await readLocalHarnessState(pageA).catch(() => null) }, null, 2), "utf8");
      await writeFile(path.join(outputDir, "failure.txt"), `${failedReport.error.name}: ${failedReport.error.message}\n\n${failedReport.error.stack}`, "utf8");
      console.error(`Failure evidence saved to ${outputDir}`);
    } catch (writeError) {
      console.error(`Could not persist failure evidence: ${writeError?.message || writeError}`);
    }
    throw error;
  } finally {
    if (!environmentClosed) await cleanupEnvironment();
    if (failure) console.error(failure.stack || failure);
  }
};

await main();
