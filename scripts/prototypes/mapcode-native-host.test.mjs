import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import {
  createNativeMessageHost,
  encodeNativeMessageFrame,
  runMapionHeadlessRunner,
} from './mapcode-native-host.mjs';

const EXTENSION_ORIGIN = 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/';
const REQUEST_ID = 'd45d9c8a-9f7e-4a4b-8f21-2b45e5c87a11';
const INPUT = {
  type: 'convert',
  requestId: REQUEST_ID,
  latitude: 34.350688,
  longitude: 134.046934,
};
const MAPCODE = '60 635 628*37';

function rawFrame(body) {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
  const header = Buffer.alloc(4);
  if (os.endianness() === 'LE') header.writeUInt32LE(bytes.length, 0);
  else header.writeUInt32BE(bytes.length, 0);
  return Buffer.concat([header, bytes]);
}

function withHost(options = {}) {
  const input = new PassThrough();
  const output = new PassThrough();
  const messages = [];
  let buffer = Buffer.alloc(0);
  output.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4) {
      const length = os.endianness() === 'LE'
        ? buffer.readUInt32LE(0)
        : buffer.readUInt32BE(0);
      if (buffer.length < 4 + length) return;
      const frame = buffer.subarray(4, 4 + length);
      buffer = buffer.subarray(4 + length);
      messages.push(JSON.parse(frame.toString('utf8')));
    }
  });
  const { convert = async ({ requestId, latitude, longitude }) => ({ status: 'accepted', requestId, latitude, longitude, encodedCoordinates: `${latitude},${longitude}`, decodedCoordinates: `${latitude},${longitude}`, mapcode: MAPCODE }), ...hostOptions } = options;
  const host = createNativeMessageHost({
    input,
    output,
    callerOrigin: EXTENSION_ORIGIN,
    expectedExtensionOrigin: EXTENSION_ORIGIN,
    ...hostOptions,
    convert,
  });
  return { input, output, messages, host };
}

async function waitForMessages(messages, count, timeoutMs = 1500) {
  const deadline = Date.now() + timeoutMs;
  while (messages.length < count && Date.now() < deadline) await delay(5);
  assert.equal(messages.length, count, 'expected protocol response count');
}

test('rejects any caller origin other than the exact configured Chrome Extension origin', () => {
  const input = new PassThrough();
  const output = new PassThrough();
  assert.throws(() => createNativeMessageHost({
    input,
    output,
    callerOrigin: 'chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/',
    expectedExtensionOrigin: EXTENSION_ORIGIN,
  }), /does not match/);
  assert.throws(() => createNativeMessageHost({
    input,
    output,
    callerOrigin: EXTENSION_ORIGIN,
    expectedExtensionOrigin: 'https://example.com',
  }), /exact Chrome extension origin/);
});

test('decodes partial native frames and returns a validated result frame', async () => {
  let calls = 0;
  const rawMapionCode = 'Mapion provided — custom code with another length';
  const { input, messages, host } = withHost({
    convert: async ({ requestId, latitude, longitude }) => {
      calls += 1;
      return { status: 'accepted', requestId, latitude, longitude, encodedCoordinates: `${latitude},${longitude}`, decodedCoordinates: `${latitude},${longitude}`, mapcode: rawMapionCode };
    },
  });
  const frame = encodeNativeMessageFrame(INPUT);
  input.write(frame.subarray(0, 2));
  input.write(frame.subarray(2, 9));
  input.write(frame.subarray(9));
  await waitForMessages(messages, 1);
  assert.deepEqual(messages[0], {
    type: 'result',
    requestId: REQUEST_ID,
    latitude: INPUT.latitude,
    longitude: INPUT.longitude,
    mapcode: rawMapionCode,
  });
  assert.equal(calls, 1);
  input.end();
  await host.done;
});

test('processes multiple frames in order and deduplicates requestId with identical coordinates', async () => {
  let calls = 0;
  const { input, messages, host } = withHost({
    convert: async ({ requestId, latitude, longitude }) => {
      calls += 1;
      return { status: 'accepted', requestId, latitude, longitude, encodedCoordinates: `${latitude},${longitude}`, decodedCoordinates: `${latitude},${longitude}`, mapcode: MAPCODE };
    },
  });
  const duplicate = { ...INPUT, requestId: 'e45d9c8a-9f7e-4a4b-8f21-2b45e5c87a11' };
  input.write(Buffer.concat([
    encodeNativeMessageFrame(INPUT),
    encodeNativeMessageFrame(duplicate),
    encodeNativeMessageFrame(duplicate),
  ]));
  await waitForMessages(messages, 3);
  assert.equal(calls, 2);
  assert.deepEqual(messages[1], messages[2]);
  input.end();
  await host.done;
});

test('rejects requestId reuse with different coordinates and strict extra fields', async () => {
  const { input, messages, host } = withHost();
  const changed = { ...INPUT, latitude: 35.681691 };
  const extra = { ...INPUT, requestId: 'f45d9c8a-9f7e-4a4b-8f21-2b45e5c87a11', tripId: 'must-not-cross-boundary' };
  input.write(Buffer.concat([
    encodeNativeMessageFrame(INPUT),
    encodeNativeMessageFrame(changed),
    encodeNativeMessageFrame(extra),
  ]));
  await waitForMessages(messages, 3);
  assert.equal(messages[0].type, 'result');
  assert.equal(messages[1].error.code, 'REQUEST_ID_CONFLICT');
  assert.equal(messages[2].error.code, 'INVALID_REQUEST');
  input.end();
  await host.done;
});

test('rejects converter output with a MAPCODE whose decoded coordinates disagree or incomplete phase evidence', async () => {
  for (const convert of [
    async ({ requestId, latitude, longitude }) => ({
      requestId,
      latitude,
      longitude,
      status: 'accepted',
      mapcode: 'Mapion provided but for another coordinate',
      encodedCoordinates: `${latitude},${longitude}`,
      decodedCoordinates: `${latitude + 0.01},${longitude}`,
    }),
    async ({ requestId, latitude, longitude }) => ({
      requestId,
      latitude,
      longitude,
      mapcode: '   ',
      encodedCoordinates: `${latitude},${longitude}`,
      decodedCoordinates: `${latitude},${longitude}`,
    }),
    async ({ requestId, latitude, longitude }) => ({
      requestId,
      latitude,
      longitude,
      mapcode: MAPCODE,
      encodedCoordinates: `${latitude},${longitude}`,
    }),
    async ({ requestId, latitude, longitude }) => ({
      requestId,
      latitude,
      longitude,
      mapcode: MAPCODE,
      decodedCoordinates: `${latitude},${longitude}`,
    }),
  ]) {
    const { input, messages, host } = withHost({ convert });
    input.write(encodeNativeMessageFrame({
      ...INPUT,
      requestId: 'b45d9c8a-9f7e-4a4b-8f21-2b45e5c87a11',
    }));
    await waitForMessages(messages, 1);
    assert.equal(messages[0].error.code, 'INVALID_MAPCODE_RESPONSE');
    input.end();
    await host.done;
  }
});

test('accepts worldwide valid WGS84 coordinates and rejects out-of-range values', async () => {
  const { input, messages, host } = withHost({
    convert: async ({ requestId, latitude, longitude }) => ({ status: 'accepted', requestId, latitude, longitude, encodedCoordinates: `${latitude},${longitude}`, decodedCoordinates: `${latitude},${longitude}`, mapcode: MAPCODE }),
  });
  const acceptedCoordinates = [
    [25.033, 121.5654],
    [37.5665, 126.978],
    [21.3069, -157.8583],
    [-90, -180],
    [90, 180],
  ];
  const rejectedCoordinates = [
    [-90.000001, 0],
    [90.000001, 0],
    [0, -180.000001],
    [0, 180.000001],
  ];
  input.write(Buffer.concat([
    rawFrame('{invalid'),
    encodeNativeMessageFrame({ type: 'convert', requestId: 'not-a-uuid', latitude: 34, longitude: 134 }),
    ...acceptedCoordinates.map(([latitude, longitude], index) =>
      encodeNativeMessageFrame({
        ...INPUT,
        requestId: `${String(index + 1).padStart(8, '0')}-9f7e-4a4b-8f21-2b45e5c87a11`,
        latitude,
        longitude,
      }),
    ),
    ...rejectedCoordinates.map(([latitude, longitude], index) =>
      encodeNativeMessageFrame({
        ...INPUT,
        requestId: `c45d9c8a-9f7e-4a4b-8f21-2b45e5c87a${String(index + 1).padStart(3, '0')}`,
        latitude,
        longitude,
      }),
    ),
    encodeNativeMessageFrame({
      ...INPUT,
      requestId: 'e45d9c8a-9f7e-4a4b-8f21-2b45e5c87a11',
      latitude: 34,
      longitude: 134,
    }),
  ]));
  await waitForMessages(messages, 3 + acceptedCoordinates.length + rejectedCoordinates.length);
  assert.equal(messages[0].error.code, 'INVALID_JSON');
  assert.equal(messages[1].error.code, 'INVALID_REQUEST');
  for (const message of messages.slice(2, 2 + acceptedCoordinates.length)) {
    assert.equal(message.type, 'result');
  }
  for (const message of messages.slice(2 + acceptedCoordinates.length, 2 + acceptedCoordinates.length + rejectedCoordinates.length)) {
    assert.equal(message.error.code, 'INVALID_REQUEST');
  }
  assert.equal(messages.at(-1).type, 'result');
  input.end();
  await host.done;
});

test('rejects an oversized frame and closes the host session', async () => {
  const { input, messages, host } = withHost({ maxMessageBytes: 8 });
  const header = Buffer.alloc(4);
  if (os.endianness() === 'LE') header.writeUInt32LE(9, 0);
  else header.writeUInt32BE(9, 0);
  input.write(header);
  await waitForMessages(messages, 1);
  assert.equal(messages[0].error.code, 'MESSAGE_TOO_LARGE');
  await host.done;
});

test('stdin EOF aborts an active conversion without writing a late response', async () => {
  let startedResolve;
  let receivedSignal;
  const started = new Promise(resolve => { startedResolve = resolve; });
  const { input, messages, host } = withHost({
    convert: ({ signal }) => new Promise((resolve, reject) => {
      receivedSignal = signal;
      startedResolve();
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    }),
  });
  input.write(encodeNativeMessageFrame(INPUT));
  await started;
  input.end();
  await host.done;
  assert.equal(receivedSignal.aborted, true);
  assert.equal(messages.length, 0);
});

test('runner abort terminates the runner process tree and descendants', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'mapcode-native-host-test-'));
  const runnerPath = path.join(tempDir, 'stuck-runner.mjs');
  const runnerPidPath = path.join(tempDir, 'runner.pid');
  const childPidPath = path.join(tempDir, 'grandchild.pid');
  const runnerSource = [
    "import { spawn } from 'node:child_process';",
    "import { writeFileSync } from 'node:fs';",
    `writeFileSync(${JSON.stringify(runnerPidPath)}, String(process.pid));`,
    "const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });",
    `writeFileSync(${JSON.stringify(childPidPath)}, String(child.pid));`,
    "setInterval(() => {}, 1000);",
  ].join('\n');
  await writeFile(runnerPath, runnerSource, 'utf8');
  const controller = new AbortController();
  let runnerPid;
  let childPid;
  try {
    const running = runMapionHeadlessRunner({
      latitude: INPUT.latitude,
      longitude: INPUT.longitude,
      runnerPath,
      signal: controller.signal,
      timeoutMs: 10000,
    });
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      try {
        runnerPid = Number(await readFile(runnerPidPath, 'utf8'));
        childPid = Number(await readFile(childPidPath, 'utf8'));
        if (Number.isInteger(runnerPid) && Number.isInteger(childPid)) break;
      } catch {
        await delay(10);
      }
    }
    assert.ok(Number.isInteger(runnerPid) && Number.isInteger(childPid), 'runner must start itself and its child process');
    controller.abort();
    await assert.rejects(running, error => error.code === 'HOST_DISCONNECTED');

    const pids = [runnerPid, childPid];
    const exitDeadline = Date.now() + 3000;
    let alive = [...pids];
    while (alive.length > 0 && Date.now() < exitDeadline) {
      alive = alive.filter(pid => {
        try {
          process.kill(pid, 0);
          return true;
        } catch (error) {
          if (error.code === 'ESRCH') return false;
          throw error;
        }
      });
      if (alive.length > 0) await delay(25);
    }
    assert.deepEqual(alive, [], 'runner and descendant must be terminated with the process tree');
  } finally {
    if (Number.isInteger(runnerPid) && process.platform === 'win32') {
      spawnSync('taskkill.exe', ['/PID', String(runnerPid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else if (Number.isInteger(runnerPid)) {
      try { process.kill(-runnerPid, 'SIGKILL'); } catch { /* already exited */ }
    }
    await rm(tempDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('Native Host stdin EOF terminates the Mapion runner and its descendants', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'mapcode-native-host-test-'));
  const runnerPath = path.join(tempDir, 'stuck-runner.mjs');
  const runnerPidPath = path.join(tempDir, 'runner.pid');
  const childPidPath = path.join(tempDir, 'grandchild.pid');
  const runnerSource = [
    "import { spawn } from 'node:child_process';",
    "import { writeFileSync } from 'node:fs';",
    "writeFileSync(" + JSON.stringify(runnerPidPath) + ", String(process.pid));",
    "const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });",
    "writeFileSync(" + JSON.stringify(childPidPath) + ", String(child.pid));",
    "setInterval(() => {}, 1000);",
  ].join('\n');
  await writeFile(runnerPath, runnerSource, 'utf8');
  const { input, host } = withHost({
    convert: ({ latitude, longitude, signal }) => runMapionHeadlessRunner({
      latitude,
      longitude,
      runnerPath,
      signal,
      timeoutMs: 10000,
    }),
  });
  let runnerPid;
  let childPid;
  try {
    input.write(encodeNativeMessageFrame(INPUT));
    const startDeadline = Date.now() + 3000;
    while (Date.now() < startDeadline) {
      try {
        runnerPid = Number(await readFile(runnerPidPath, 'utf8'));
        childPid = Number(await readFile(childPidPath, 'utf8'));
        if (Number.isInteger(runnerPid) && Number.isInteger(childPid)) break;
      } catch {
        await delay(10);
      }
    }
    assert.ok(Number.isInteger(runnerPid) && Number.isInteger(childPid), 'Native Host must start runner and descendant');
    input.end();
    await host.done;

    const exitDeadline = Date.now() + 3000;
    let alive = [runnerPid, childPid];
    while (alive.length > 0 && Date.now() < exitDeadline) {
      alive = alive.filter(pid => {
        try {
          process.kill(pid, 0);
          return true;
        } catch (error) {
          if (error.code === 'ESRCH') return false;
          throw error;
        }
      });
      if (alive.length > 0) await delay(25);
    }
    assert.deepEqual(alive, [], 'stdin EOF must terminate runner and descendant processes');
  } finally {
    if (Number.isInteger(runnerPid) && process.platform === 'win32') {
      spawnSync('taskkill.exe', ['/PID', String(runnerPid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else if (Number.isInteger(runnerPid)) {
      try { process.kill(-runnerPid, 'SIGKILL'); } catch { /* already exited */ }
    }
    await rm(tempDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('Native Messaging CLI writes protocol frames only to stdout', async () => {
  const child = spawn(process.execPath, [
    path.resolve('scripts/prototypes/mapcode-native-host.mjs'),
    EXTENSION_ORIGIN,
  ], {
    env: { ...process.env, MAPCODE_EXTENSION_ORIGIN: EXTENSION_ORIGIN },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const stdout = [];
  const stderr = [];
  child.stdout.on('data', chunk => stdout.push(Buffer.from(chunk)));
  child.stderr.on('data', chunk => stderr.push(Buffer.from(chunk)));
  const closed = new Promise(resolve => child.once('close', resolve));
  child.stdin.end(rawFrame('{invalid'));
  const exitCode = await closed;
  assert.equal(exitCode, 0);
  const bytes = Buffer.concat(stdout);
  assert.ok(bytes.length > 4);
  const length = os.endianness() === 'LE' ? bytes.readUInt32LE(0) : bytes.readUInt32BE(0);
  assert.equal(bytes.length, length + 4);
  assert.deepEqual(JSON.parse(bytes.subarray(4).toString('utf8')), {
    type: 'error',
    error: { code: 'INVALID_JSON', message: 'Message must contain valid UTF-8 JSON.' },
  });
  assert.equal(Buffer.concat(stderr).length, 0);
});
