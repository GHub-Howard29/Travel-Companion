import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE_ROOT = path.join(ROOT, "scripts/fixtures/updateTrip-daysDataChanged-race");
const HARNESS_URL = "/index.html";
const CHROME_EXE = process.env.TC_CHROME_EXE ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const NODE_REQUIRED = "v22.23.2";
const EXPECTED_HEAD = "d1da2eb3ce407f5d9c77429c4c16e3b4fc6ce3ae";
const OUTPUT_ROOT = path.join(ROOT, "tmp");

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => new Date().toISOString();

const cloud = {
  record: null,
  initialSnapshot: null,
  version: 1,
  updatedAt: null,
  leaseOwner: null,
  staleNextClients: new Set(),
  logs: [],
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
      try {
        if (url.pathname === "/__race/seed" && request.method === "POST") {
          const body = await readJsonBody(request);
          cloud.record = clone(body.record);
          cloud.initialSnapshot = clone(body.record);
          cloud.version = 1;
          cloud.updatedAt = body.record.updatedAt;
          cloud.leaseOwner = null;
          cloud.staleNextClients.clear();
          cloud.logs = [];
          log({ kind: "seed", version: cloud.version, snapshot: clone(cloud.record) });
          return sendJson(response, 200, { ok: true });
        }
        if (url.pathname === "/__race/state" && request.method === "GET") {
          return sendJson(response, 200, {
            record: clone(cloud.record),
            initialSnapshot: clone(cloud.initialSnapshot),
            version: cloud.version,
            updatedAt: cloud.updatedAt,
            leaseOwner: clone(cloud.leaseOwner),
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
            if (single && cloud.staleNextClients.has(client)) {
              cloud.staleNextClients.delete(client);
              record = cloud.initialSnapshot;
              servedVersion = 1;
            }
            const row = rowFromRecord(record, record === cloud.initialSnapshot ? record?.updatedAt : cloud.updatedAt);
            const filtered = filters.id ? (row?.id === filters.id ? row : null) : row;
            log({
              kind: "cloud_read",
              client,
              single,
              filters,
              servedVersion: filtered ? servedVersion : null,
              snapshot: clone(filtered),
            });
            return sendJson(response, 200, { data: single ? filtered : (filtered ? [filtered] : []), error: null });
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
          log({ kind: "fake_table_read", table, client, single });
          return sendJson(response, 200, { data: single ? null : [], error: null });
        }
        if (url.pathname === "/__race/rpc" && request.method === "POST") {
          const client = url.searchParams.get("client") || "unknown";
          const { name, args = {} } = await readJsonBody(request);
          if (name === "tc_read_trip_participant_email_map") {
            log({ kind: "rpc", name, client, args: clone(args), result: null });
            return sendJson(response, 200, { data: null, error: null });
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
            const result = { version: cloud.version, updated_at: cloud.updatedAt };
            log({ kind: "rpc", name, client, clientId: args.p_client_id ?? null, args: clone(args), result: clone(result) });
            return sendJson(response, 200, { data: result, error: null });
          }
          if (name === "tc_save_itinerary_days") {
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
            });
            return sendJson(response, 200, { data: [result], error: null });
          }
          log({ kind: "rpc_unhandled", name, client, args: clone(args) });
          return sendJson(response, 200, { data: null, error: null });
        }
        return sendJson(response, 404, { error: "Unknown Fake Cloud endpoint" });
      } catch (error) {
        log({ kind: "fake_server_error", message: error?.stack || String(error) });
        return sendJson(response, 500, { error: error?.message || String(error) });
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
    try { page = await client.evaluate("({url: location.href, title: document.title, body: document.body?.innerText, html: document.documentElement?.outerHTML?.slice(0, 5000)})"); } catch {}
    throw new Error(error.message + "\nPage: " + JSON.stringify(page) + "\nCDP events: " + JSON.stringify(client.events.slice(-30)));
  }
  return client;
};

const invoke = async (client, method, argument) => {
  const args = argument === undefined ? "" : JSON.stringify(argument);
  return client.evaluate(`window.__raceApi.${method}(${args})`);
};

const readServerState = async (baseUrl) => fetch(`${baseUrl}/__race/state`).then((response) => response.json());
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

const main = async () => {
  assert.equal(process.version, NODE_REQUIRED, `Expected project Node ${NODE_REQUIRED}, received ${process.version}`);
  const actualHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  const actualBranch = execFileSync("git", ["branch", "--show-current"], { cwd: ROOT, encoding: "utf8" }).trim();
  assert.equal(actualHead, EXPECTED_HEAD, `This race harness targets ${EXPECTED_HEAD}; current HEAD is ${actualHead}`);
  assert.equal(actualBranch, "develop", `This race harness targets develop; current branch is ${actualBranch}`);
  assert.ok(existsSync(CHROME_EXE), `Chrome executable not found: ${CHROME_EXE}`);

  const vite = await createServer({
    configFile: false,
    root: FIXTURE_ROOT,
    appType: "spa",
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
  const outputDir = path.join(OUTPUT_ROOT, `updateTrip-daysDataChanged-race-${runStamp}`);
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
  try {
    await waitFor(async () => existsSync(devtoolsFile), "isolated Chrome DevTools endpoint", 15000);
    const activePortText = await readFile(devtoolsFile, "utf8");
    const debugPort = Number(activePortText.split(/\r?\n/)[0]);
    if (!Number.isInteger(debugPort)) throw new Error("Invalid DevToolsActivePort file");
    const versionInfo = await waitFor(async () => {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
      return response.ok ? response.json() : null;
    }, "Chrome DevTools version");
    browserWs = versionInfo.webSocketDebuggerUrl;
    browserClient = await new CdpClient(browserWs).connect();

    pageA = await openPage(debugPort, `${baseUrl}${HARNESS_URL}?client=A`);
    pageB = await openPage(debugPort, `${baseUrl}${HARNESS_URL}?client=B`);
    const readyA = await invoke(pageA, "waitReady");
    const readyB = await invoke(pageB, "waitReady");
    assert.notEqual(readyA.clientId, readyB.clientId, "Two tabs must have independent sessionStorage and Lease client IDs");

    scenarioResults.push(await runScenario({ scenario: "A", pageA, pageB, baseUrl }));
    scenarioResults.push(await runScenario({ scenario: "B", pageA, pageB, baseUrl }));

    await mkdir(outputDir, { recursive: true });
    const report = {
      status: "PASS",
      generatedAt: now(),
      head: EXPECTED_HEAD,
      branch: "develop",
      environment: {
        node: process.version,
        chrome: CHROME_EXE,
        chromeProfile: "temporary isolated profile (removed after run)",
        browserTabs: 2,
        origin: baseUrl,
        localStorage: "shared across A/B tabs on the same origin",
        sessionStorage: "separate per tab; verified by distinct Lease Client IDs",
        cloud: "in-memory Fake Cloud only; no Supabase endpoint configured",
        lease: "real itineraryCardEditLeaseService; only RPC responses are faked",
      },
      scenarios: scenarioResults,
    };
    await writeFile(path.join(outputDir, "results.json"), JSON.stringify(report, null, 2), "utf8");
    const summary = [
      "# updateTrip daysDataChanged Lease race — first-layer Fake Cloud",
      "",
      `Generated: ${report.generatedAt}`,
      `HEAD: ${report.head} (develop)`,
      "",
      ...scenarioResults.flatMap((item) => [
        `## ${item.label}`,
        `- A Client ID: ${item.clients.A}`,
        `- B Client ID: ${item.clients.B}`,
        `- A Cloud version: ${item.cloud.initialVersion} → ${item.cloud.versionAfterA}`,
        `- A Cloud Save RPC time: ${item.cloud.aSaveRpc.at}`,
        `- B local Trip written after Lease denial: ${item.interpretation.localTripPolluted}`,
        `- B Pending written/changed: ${item.interpretation.pendingPolluted}`,
        `- Reconciliation read authoritative V2: ${item.interpretation.reconciliationUsedAuthoritativeV2}`,
        `- Pending base version mismatches stale V1: ${item.interpretation.pendingBaseVersionMismatch} (Pending=${item.B.pendingAfterUpdate.baseCloudVersion}, Snapshot=1)`,
        `- Conflict produced: ${item.interpretation.conflictProduced}`,
        `- B autosync naturally attempted: ${item.B.autosync.naturalEffectObserved}`,
        `- B autosync Save RPC count: ${item.B.autosync.savePayloads.length}`,
        `- B autosync sent old data: ${item.interpretation.autosyncSentOldData}`,
        `- Pending status after reconciliation: ${item.B.reconciliation.status}`,
        "",
      ]),
      "Full snapshots, Pending revisions, RPC logs and payloads are in results.json.",
    ].join("\n");
    await writeFile(path.join(outputDir, "summary.md"), summary, "utf8");
    console.log(JSON.stringify({ status: "PASS", outputDir, scenarios: scenarioResults.map((item) => ({
      scenario: item.scenario,
      localTripPolluted: item.interpretation.localTripPolluted,
      pendingPolluted: item.interpretation.pendingPolluted,
      reconciliationUsedAuthoritativeV2: item.interpretation.reconciliationUsedAuthoritativeV2,
      conflictProduced: item.interpretation.conflictProduced,
      autosyncNatural: item.B.autosync.naturalEffectObserved,
      autosyncSaveCount: item.B.autosync.savePayloads.length,
      autosyncSentOldData: item.interpretation.autosyncSentOldData,
      pendingStatus: item.B.reconciliation.status,
    })) }, null, 2));
  } catch (error) {
    failure = error;
    const failedReport = {
      status: "FAIL",
      generatedAt: now(),
      head: EXPECTED_HEAD,
      branch: "develop",
      error: { name: error?.name || "Error", message: error?.message || String(error), stack: error?.stack || "" },
      cloudState: clone(cloud),
      completedScenarios: scenarioResults,
    };
    try {
      await writeFile(path.join(outputDir, "failure.json"), JSON.stringify(failedReport, null, 2), "utf8");
      await writeFile(path.join(outputDir, "failure.txt"), `${failedReport.error.name}: ${failedReport.error.message}\n\n${failedReport.error.stack}`, "utf8");
      console.error(`Failure evidence saved to ${outputDir}`);
    } catch (writeError) {
      console.error(`Could not persist failure evidence: ${writeError?.message || writeError}`);
    }
    throw error;
  } finally {
    pageA?.close();
    pageB?.close();
    try { await browserClient?.call("Browser.close"); } catch {}
    browserClient?.close();
    try { chrome.kill(); } catch {}
    try { await vite.close(); } catch {}
    try { await rm(profileDir, { recursive: true, force: true }); } catch {}
    if (failure) console.error(failure.stack || failure);
  }
};

await main();
