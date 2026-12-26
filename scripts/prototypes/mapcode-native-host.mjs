import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseMapionSelectedCoordinates, matchesMapionRoundTripCoordinates } from '../../tools/mapcode-desktop/host/mapion-coordinate-contract.mjs';

const MAX_MESSAGE_BYTES = 64 * 1024;
const MAX_OUTPUT_BYTES = 16 * 1024;
const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXTENSION_ORIGIN_PATTERN = /^chrome-extension:\/\/[a-p]{32}\/$/;

class NativeHostError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function writeLength(buffer, length) {
  if (os.endianness() === 'LE') buffer.writeUInt32LE(length, 0);
  else buffer.writeUInt32BE(length, 0);
}

function readLength(buffer) {
  return os.endianness() === 'LE' ? buffer.readUInt32LE(0) : buffer.readUInt32BE(0);
}

export function encodeNativeMessageFrame(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.alloc(4);
  writeLength(header, body.length);
  return Buffer.concat([header, body]);
}

function validateExtensionOrigin(actual, expected) {
  if (typeof expected !== 'string' || !EXTENSION_ORIGIN_PATTERN.test(expected)) {
    throw new Error('MAPCODE_EXTENSION_ORIGIN must be an exact Chrome extension origin.');
  }
  if (actual !== expected) {
    throw new Error('Native Messaging caller origin does not match the configured Extension.');
  }
}

function validateRequest(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new NativeHostError('INVALID_REQUEST', 'Message must be a JSON object.');
  }
  const keys = Object.keys(value).sort();
  if (keys.join(',') !== 'latitude,longitude,requestId,type' || value.type !== 'convert') {
    throw new NativeHostError('INVALID_REQUEST', 'Only type, requestId, latitude and longitude are accepted.');
  }
  if (typeof value.requestId !== 'string' || !REQUEST_ID_PATTERN.test(value.requestId)) {
    throw new NativeHostError('INVALID_REQUEST', 'requestId must be a UUID.');
  }
  if (typeof value.latitude !== 'number' || !Number.isFinite(value.latitude) ||
      typeof value.longitude !== 'number' || !Number.isFinite(value.longitude) ||
      value.latitude < -90 || value.latitude > 90 ||
      value.longitude < -180 || value.longitude > 180) {
    throw new NativeHostError('INVALID_REQUEST', 'Coordinates must be valid WGS84 latitude and longitude.');
  }
  return {
    type: 'convert',
    requestId: value.requestId,
    latitude: value.latitude,
    longitude: value.longitude,
  };
}

function terminateProcessTree(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
  const forceTimer = setTimeout(() => {
    if (child.exitCode === null) {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
    }
  }, 1500);
  forceTimer.unref();
}

export function runMapionHeadlessRunner({
  latitude,
  longitude,
  requestId,
  runnerPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mapion-headless-runner.mjs'),
  timeoutMs = 45000,
  signal,
} = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new NativeHostError('HOST_DISCONNECTED', 'Native Messaging connection closed.'));
      return;
    }
    const child = spawn(process.execPath, [runnerPath, String(latitude), String(longitude), requestId], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: process.platform !== 'win32',
    });
    let stdout = '';
    let outputTooLarge = false;
    let settled = false;

    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve(result);
    };
    const onAbort = () => {
      terminateProcessTree(child);
      finish(new NativeHostError('HOST_DISCONNECTED', 'Native Messaging connection closed.'));
    };
    const timer = setTimeout(() => {
      terminateProcessTree(child);
      finish(new NativeHostError('MAPION_TIMEOUT', 'Mapion conversion timed out.'));
    }, timeoutMs);

    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.setEncoding('utf8');
    child.stderr.pipe(process.stderr, { end: false });
    child.stdout.on('data', chunk => {
      stdout += chunk;
      if (Buffer.byteLength(stdout, 'utf8') > MAX_OUTPUT_BYTES) {
        outputTooLarge = true;
        terminateProcessTree(child);
      }
    });
    child.once('error', () => finish(new NativeHostError('MAPION_UNAVAILABLE', 'Unable to start the Mapion runner.')));
    child.once('close', code => {
      if (settled) return;
      if (outputTooLarge || code !== 0) {
        finish(new NativeHostError('MAPION_UNAVAILABLE',
          outputTooLarge ? 'Mapion runner output exceeded the size limit.' : 'Mapion runner failed.'));
        return;
      }
      let result;
      try {
        result = JSON.parse(stdout.trim());
      } catch {
        finish(new NativeHostError('INVALID_MAPCODE_RESPONSE', 'Mapion runner returned invalid JSON.'));
        return;
      }
      const decoded = parseMapionSelectedCoordinates(result.decodedCoordinates);
      if (result.requestId !== requestId ||
          result.latitude !== latitude || result.longitude !== longitude ||
          typeof result.mapcode !== 'string' || result.mapcode.trim().length === 0 || !decoded ||
          typeof result.encodedCoordinates !== 'string' || result.encodedCoordinates.trim().length === 0 ||
          !['accepted', 'rejected'].includes(result.status)) {
        finish(new NativeHostError('INVALID_MAPCODE_RESPONSE', 'Mapion runner response did not match the request or omitted first-pass and decoded MAPCODE coordinates.'));
        return;
      }
      if (result.status === 'rejected' && result.rejectionCode === 'MAPCODE_COORDINATE_MISMATCH') {
        if (matchesMapionRoundTripCoordinates(decoded, latitude, longitude)) {
          finish(new NativeHostError('INVALID_MAPCODE_RESPONSE', 'Mapion runner marked matching decoded MAPCODE coordinates as rejected.'));
          return;
        }
        finish(new NativeHostError('MAPCODE_COORDINATE_MISMATCH', 'Coordinates decoded from the MAPCODE do not match the original request.'));
        return;
      }
      if (result.status !== 'accepted' || result.rejectionCode ||
          !matchesMapionRoundTripCoordinates(decoded, latitude, longitude)) {
        finish(new NativeHostError('INVALID_MAPCODE_RESPONSE', 'Mapion runner returned an invalid MAPCODE round-trip candidate.'));
        return;
      }
      finish(null, result);
    });
  });
}

export function createNativeMessageHost({
  input,
  output,
  callerOrigin,
  expectedExtensionOrigin,
  convert = runMapionHeadlessRunner,
  maxMessageBytes = MAX_MESSAGE_BYTES,
  idempotencyTtlMs = 5 * 60 * 1000,
} = {}) {
  if (!input || typeof input.on !== 'function' || typeof output?.write !== 'function') {
    throw new Error('Native host requires readable input and writable output streams.');
  }
  validateExtensionOrigin(callerOrigin, expectedExtensionOrigin);
  if (!Number.isSafeInteger(maxMessageBytes) || maxMessageBytes < 1) {
    throw new Error('maxMessageBytes must be a positive safe integer.');
  }

  const abortController = new AbortController();
  const idempotency = new Map();
  let buffer = Buffer.alloc(0);
  let ended = false;
  let chain = Promise.resolve();
  let resolveDone;
  const done = new Promise(resolve => { resolveDone = resolve; });

  const send = payload => {
    if (!ended) output.write(encodeNativeMessageFrame(payload));
  };
  const sendError = (code, message, requestId) => send({
    type: 'error',
    ...(requestId ? { requestId } : {}),
    error: { code, message },
  });
  const finish = () => {
    if (ended) return;
    ended = true;
    abortController.abort();
    Promise.resolve(chain).finally(resolveDone);
  };

  const handleFrame = async frame => {
    if (ended) return;
    let parsed;
    try {
      parsed = JSON.parse(frame.toString('utf8'));
    } catch {
      sendError('INVALID_JSON', 'Message must contain valid UTF-8 JSON.');
      return;
    }

    let request;
    try {
      request = validateRequest(parsed);
    } catch (error) {
      sendError(error.code ?? 'INVALID_REQUEST', error.message);
      return;
    }

    const fingerprint = JSON.stringify([request.latitude, request.longitude]);
    const cached = idempotency.get(request.requestId);
    if (cached && cached.expiresAt > Date.now()) {
      if (cached.fingerprint !== fingerprint) {
        sendError('REQUEST_ID_CONFLICT', 'requestId was already used with different coordinates.', request.requestId);
      } else {
        send(cached.response);
      }
      return;
    }

    try {
      const result = await convert({
        requestId: request.requestId,
        latitude: request.latitude,
        longitude: request.longitude,
        signal: abortController.signal,
      });
      if (ended) return;
      const decoded = parseMapionSelectedCoordinates(result?.decodedCoordinates);
      if (!result || result.requestId !== request.requestId ||
          result.latitude !== request.latitude || result.longitude !== request.longitude ||
          typeof result.mapcode !== 'string' || result.mapcode.trim().length === 0 || !decoded ||
          typeof result.encodedCoordinates !== 'string' || result.encodedCoordinates.trim().length === 0 ||
          !['accepted', 'rejected'].includes(result.status)) {
        throw new NativeHostError('INVALID_MAPCODE_RESPONSE', 'Converter did not return the active request with first-pass and decoded MAPCODE coordinates.');
      }
      if (result.status === 'rejected' && result.rejectionCode === 'MAPCODE_COORDINATE_MISMATCH') {
        if (matchesMapionRoundTripCoordinates(decoded, request.latitude, request.longitude)) {
          throw new NativeHostError('INVALID_MAPCODE_RESPONSE', 'Converter marked matching decoded MAPCODE coordinates as rejected.');
        }
        throw new NativeHostError('MAPCODE_COORDINATE_MISMATCH', 'Coordinates decoded from the MAPCODE do not match the original request.');
      }
      if (result.status !== 'accepted' || result.rejectionCode ||
          !matchesMapionRoundTripCoordinates(decoded, request.latitude, request.longitude)) {
        throw new NativeHostError('INVALID_MAPCODE_RESPONSE', 'Converter did not return a valid MAPCODE round-trip candidate.');
      }
      const response = {
        type: 'result',
        requestId: request.requestId,
        latitude: request.latitude,
        longitude: request.longitude,
        mapcode: result.mapcode,
      };
      idempotency.set(request.requestId, {
        fingerprint,
        response,
        expiresAt: Date.now() + idempotencyTtlMs,
      });
      for (const [key, entry] of idempotency) {
        if (entry.expiresAt <= Date.now()) idempotency.delete(key);
      }
      while (idempotency.size > 100) idempotency.delete(idempotency.keys().next().value);
      send(response);
    } catch (error) {
      if (ended || abortController.signal.aborted) return;
      const code = error.code ?? 'MAPION_UNAVAILABLE';
      const message = code === 'MAPION_TIMEOUT'
        ? 'Mapion conversion timed out.'
        : code === 'INVALID_MAPCODE_RESPONSE'
          ? 'Converter returned an invalid result.'
          : code === 'MAPCODE_COORDINATE_MISMATCH'
            ? 'Mapion selected coordinates do not match the requested coordinates.'
            : 'Mapion conversion is unavailable.';
      sendError(code, message, request.requestId);
    }
  };

  input.on('data', chunk => {
    if (ended) return;
    buffer = Buffer.concat([buffer, Buffer.from(chunk)]);
    while (!ended && buffer.length >= 4) {
      const length = readLength(buffer);
      if (length > maxMessageBytes) {
        sendError('MESSAGE_TOO_LARGE', 'Native Messaging frame exceeds the size limit.');
        finish();
        return;
      }
      if (buffer.length < 4 + length) return;
      const frame = buffer.subarray(4, 4 + length);
      buffer = buffer.subarray(4 + length);
      chain = chain.then(() => handleFrame(frame)).catch(() => {
        sendError('HOST_INTERNAL_ERROR', 'Native host could not process the request.');
      });
    }
  });
  input.once('end', finish);
  input.once('close', finish);
  input.once('error', finish);

  return { done, close: finish };
}

async function main() {
  const expectedExtensionOrigin = process.env.MAPCODE_EXTENSION_ORIGIN;
  const callerOrigin = process.argv[2];
  const host = createNativeMessageHost({
    input: process.stdin,
    output: process.stdout,
    errorOutput: process.stderr,
    callerOrigin,
    expectedExtensionOrigin,
  });
  await host.done;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    process.stderr.write((error.message || String(error)) + '\\n');
    process.exitCode = 1;
  });
}
