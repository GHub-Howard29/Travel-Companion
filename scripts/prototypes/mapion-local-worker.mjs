#!/usr/bin/env node
/**
 * Experimental localhost HTTP worker for the Mapion headless runner.
 *
 * This process is intended to live for one browser-owned conversion session:
 * keep it available across conversions and stop it only when its owning
 * Native Messaging host/session ends. The per-conversion headless Chrome
 * instance and temporary profile are still created and removed by the runner.
 *
 * Start (PowerShell):
 *   $env:MAPION_WORKER_TOKEN = '<at least 32 random characters>'
 *   $env:MAPION_ALLOWED_ORIGINS = 'https://ghub-howard29.github.io'
 *   node scripts/prototypes/mapion-local-worker.mjs
 *
 * The worker binds only to 127.0.0.1. The token is never embedded in the PWA.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_ORIGIN = 'https://ghub-howard29.github.io';
const MAX_BODY_BYTES = 4096;
const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class WorkerError extends Error {
  constructor(code, status, message, retryAfterSeconds) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function sendJson(response, status, payload, origin) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(origin ? {
      'Access-Control-Allow-Origin': origin,
      'Vary': 'Origin'
    } : {})
  });
  response.end(JSON.stringify(payload));
}

function parseOrigin(request, allowedOrigins) {
  const origin = request.headers.origin;
  if (typeof origin !== 'string' || !allowedOrigins.has(origin)) {
    throw new WorkerError('ORIGIN_NOT_ALLOWED', 403, 'Request origin is not allowed.');
  }
  return origin;
}

function validateHost(request, port) {
  const hostHeader = request.headers.host;
  if (typeof hostHeader !== 'string') {
    throw new WorkerError('INVALID_HOST', 400, 'Invalid Host header.');
  }
  let parsed;
  try {
    parsed = new URL('http://' + hostHeader);
  } catch {
    throw new WorkerError('INVALID_HOST', 400, 'Invalid Host header.');
  }
  const hostname = parsed.hostname.toLowerCase();
  const hostPort = parsed.port ? Number(parsed.port) : 80;
  if (!['127.0.0.1', 'localhost'].includes(hostname) ||
      hostPort !== Number(port) ||
      parsed.username || parsed.password) {
    throw new WorkerError('INVALID_HOST', 400, 'Host must resolve to this localhost worker.');
  }
}

function isAuthorized(header, expectedToken) {
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(header.slice(7));
  const expected = Buffer.from(expectedToken);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new WorkerError('PAYLOAD_TOO_LARGE', 413, 'Request body exceeds the size limit.');
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new WorkerError('INVALID_REQUEST', 400, 'Request body must be valid JSON.');
  }
}

function validatePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new WorkerError('INVALID_REQUEST', 400, 'Request body must be a JSON object.');
  }
  const keys = Object.keys(payload).sort();
  if (keys.join(',') !== 'latitude,longitude,requestId') {
    throw new WorkerError('INVALID_REQUEST', 400, 'Only requestId, latitude and longitude are accepted.');
  }
  const { requestId, latitude, longitude } = payload;
  if (typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
    throw new WorkerError('INVALID_REQUEST', 400, 'requestId must be a UUID.');
  }
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) ||
      typeof longitude !== 'number' || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new WorkerError('INVALID_REQUEST', 400, 'Coordinates must be valid WGS84 latitude and longitude.');
  }
  return { requestId, latitude, longitude };
}

function terminateProcessTree(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    });
  } else {
    child.kill('SIGTERM');
    setTimeout(() => {
      if (child.exitCode === null) child.kill('SIGKILL');
    }, 1500).unref();
  }
}

function runHeadlessRunner({ latitude, longitude, requestId, runnerPath, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [runnerPath, String(latitude), String(longitude), requestId], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let outputTooLarge = false;

    const timer = setTimeout(() => {
      timedOut = true;
      terminateProcessTree(child);
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      stdout += chunk;
      if (stdout.length > 16384) {
        outputTooLarge = true;
        terminateProcessTree(child);
      }
    });
    child.stderr.on('data', chunk => {
      stderr += chunk;
      if (stderr.length > 4096) stderr = stderr.slice(-4096);
    });
    child.once('error', error => {
      clearTimeout(timer);
      reject(new WorkerError('MAPION_UNAVAILABLE', 502, 'Unable to start the Mapion runner.'));
    });
    child.once('close', code => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new WorkerError('MAPION_TIMEOUT', 504, 'Mapion conversion timed out.'));
        return;
      }
      if (outputTooLarge || code !== 0) {
        reject(new WorkerError('MAPION_UNAVAILABLE', 502,
          outputTooLarge ? 'Mapion runner output exceeded the limit.' : 'Mapion runner failed.'));
        return;
      }
      let result;
      try {
        result = JSON.parse(stdout.trim());
      } catch {
        reject(new WorkerError('INVALID_MAPCODE_RESPONSE', 502, 'Mapion runner returned invalid JSON.'));
        return;
      }
      if (result.requestId !== requestId ||
          result.latitude !== latitude || result.longitude !== longitude ||
          typeof result.mapcode !== 'string' || result.mapcode.trim().length === 0 ||
          typeof result.encodedCoordinates !== 'string' || result.encodedCoordinates.trim().length === 0 ||
          typeof result.decodedCoordinates !== 'string' || result.decodedCoordinates.trim().length === 0 ||
          !['accepted', 'rejected'].includes(result.status)) {
        reject(new WorkerError('INVALID_MAPCODE_RESPONSE', 502, 'Mapion runner response did not match the request or omitted first-pass and decoded MAPCODE coordinates.'));
        return;
      }
      resolve(result);
    });
  });
}

export function createMapionWorkerServer({
  token,
  allowedOrigins = [DEFAULT_ORIGIN],
  host = '127.0.0.1',
  port = 4179,
  cooldownMs = 60000,
  timeoutMs = 45000,
  idempotencyTtlMs = 300000,
  runnerPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mapion-headless-runner.mjs'),
  convert = runHeadlessRunner
} = {}) {
  if (typeof token !== 'string' || token.length < 32) {
    throw new Error('MAPION_WORKER_TOKEN must contain at least 32 characters.');
  }
  if (host !== '127.0.0.1') {
    throw new Error('Mapion worker must bind exclusively to 127.0.0.1.');
  }
  const origins = new Set(allowedOrigins);
  if (!origins.size || [...origins].some(value => {
    try { return new URL(value).origin !== value || !['https:', 'http:'].includes(new URL(value).protocol); }
    catch { return true; }
  })) {
    throw new Error('allowedOrigins must contain exact HTTP(S) origins only.');
  }

  let busy = false;
  let lastStartedAt = 0;
  const idempotency = new Map();

  const server = createServer(async (request, response) => {
    let origin;
    let requestId;
    try {
      validateHost(request, server.address()?.port ?? port);
      origin = parseOrigin(request, origins);

      if (request.method === 'OPTIONS') {
        const requestedMethod = request.headers['access-control-request-method'];
        const requestedHeaders = (request.headers['access-control-request-headers'] || '')
          .split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
        if (requestedMethod && !['GET', 'POST'].includes(requestedMethod)) {
          throw new WorkerError('CORS_METHOD_NOT_ALLOWED', 403, 'Requested CORS method is not allowed.');
        }
        if (requestedHeaders.some(value => !['authorization', 'content-type'].includes(value))) {
          throw new WorkerError('CORS_HEADER_NOT_ALLOWED', 403, 'Requested CORS header is not allowed.');
        }
        response.writeHead(204, {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Max-Age': '600',
          'Vary': 'Origin',
          ...(request.headers['access-control-request-private-network'] === 'true'
            ? { 'Access-Control-Allow-Private-Network': 'true' } : {})
        });
        response.end();
        return;
      }

      if (request.method === 'GET' && request.url === '/health') {
        sendJson(response, 200, { status: 'ok', provider: 'Mapion page runtime', experimental: true }, origin);
        return;
      }

      if (request.method !== 'POST' || request.url !== '/v1/mapcode/convert') {
        throw new WorkerError('NOT_FOUND', 404, 'Endpoint not found.');
      }
      if (!isAuthorized(request.headers.authorization, token)) {
        throw new WorkerError('UNAUTHORIZED', 401, 'A valid local worker bearer token is required.');
      }
      if (!/^application\/json(?:\s*;|$)/i.test(String(request.headers['content-type'] || ''))) {
        throw new WorkerError('INVALID_REQUEST', 415, 'Content-Type must be application/json.');
      }

      const input = validatePayload(await readJsonBody(request));
      requestId = input.requestId;
      const fingerprint = input.latitude + ',' + input.longitude;
      const now = Date.now();
      for (const [key, entry] of idempotency) {
        if (entry.expiresAt <= now) idempotency.delete(key);
      }
      const previous = idempotency.get(input.requestId);
      if (previous) {
        if (previous.fingerprint !== fingerprint) {
          throw new WorkerError('REQUEST_ID_CONFLICT', 409, 'requestId was already used for different coordinates.');
        }
        const cached = await previous.promise;
        sendJson(response, 200, cached, origin);
        return;
      }
      if (busy) {
        throw new WorkerError('RATE_LIMITED', 429, 'Another MAPCODE conversion is already running.', 1);
      }
      const elapsed = now - lastStartedAt;
      if (lastStartedAt && elapsed < cooldownMs) {
        throw new WorkerError('RATE_LIMITED', 429, 'MAPCODE conversion is cooling down.',
          Math.max(1, Math.ceil((cooldownMs - elapsed) / 1000)));
      }

      busy = true;
      lastStartedAt = now;
      const promise = Promise.resolve().then(() => convert({
        ...input,
        runnerPath,
        timeoutMs
      })).then(result => {
        if (!result || result.requestId !== input.requestId ||
            result.latitude !== input.latitude || result.longitude !== input.longitude ||
            typeof result.mapcode !== 'string' || result.mapcode.trim().length === 0 ||
            typeof result.encodedCoordinates !== 'string' || result.encodedCoordinates.trim().length === 0 ||
            typeof result.decodedCoordinates !== 'string' || result.decodedCoordinates.trim().length === 0 ||
            !['accepted', 'rejected'].includes(result.status)) {
          throw new WorkerError('INVALID_MAPCODE_RESPONSE', 502, 'Mapion did not return the active request with first-pass coordinates, decoded MAPCODE coordinates and status.');
        }
        if (result.status === 'rejected' && result.rejectionCode === 'MAPCODE_COORDINATE_MISMATCH') {
          throw new WorkerError('MAPCODE_COORDINATE_MISMATCH', 422, 'Coordinates decoded from the MAPCODE do not match the original request.');
        }
        if (result.status !== 'accepted' || result.rejectionCode) {
          throw new WorkerError('INVALID_MAPCODE_RESPONSE', 502, 'Mapion runner returned an unknown round-trip status.');
        }
        return {
          status: result.status,
          requestId: input.requestId,
          latitude: input.latitude,
          longitude: input.longitude,
          encodedCoordinates: result.encodedCoordinates,
          decodedCoordinates: result.decodedCoordinates,
          mapcode: result.mapcode,
          provider: 'Mapion page runtime',
          experimental: true
        };
      }).finally(() => {
        busy = false;
      });
      idempotency.set(input.requestId, {
        fingerprint,
        promise,
        expiresAt: now + idempotencyTtlMs
      });
      const result = await promise;
      sendJson(response, 200, result, origin);
    } catch (error) {
      const failure = error instanceof WorkerError
        ? error
        : new WorkerError('MAPION_UNAVAILABLE', 502, 'Mapion conversion failed.');
      if (failure.retryAfterSeconds) response.setHeader('Retry-After', String(failure.retryAfterSeconds));
      sendJson(response, failure.status || 500, {
        error: {
          code: failure.code || 'INTERNAL_ERROR',
          message: failure.message,
          retryable: failure.code !== 'MAPCODE_COORDINATE_MISMATCH',
          requestId: String(requestId || request.headers['x-request-id'] || '').slice(0, 80) || undefined
        }
      }, origin);
    }
  });

  server.requestTimeout = 10000;
  server.headersTimeout = 12000;
  server.maxHeadersCount = 32;
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const token = process.env.MAPION_WORKER_TOKEN;
  const allowedOrigins = (process.env.MAPION_ALLOWED_ORIGINS || DEFAULT_ORIGIN)
    .split(',').map(value => value.trim()).filter(Boolean);
  const port = Number(process.env.MAPION_WORKER_PORT || 4179);
  const server = createMapionWorkerServer({ token, allowedOrigins, port });
  server.listen(port, '127.0.0.1', () => {
    process.stdout.write('Mapion localhost worker listening on http://127.0.0.1:' + port +
      ' (experimental; allowed origins: ' + allowedOrigins.join(', ') + ')\n');
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
