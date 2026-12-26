import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createMapionWorkerServer } from './mapion-local-worker.mjs';

const ORIGIN = 'https://ghub-howard29.github.io';
const TOKEN = 'test-only-local-worker-token-0123456789';
const REQUEST_ID = 'd45d9c8a-9f7e-4a4b-8f21-2b45e5c87a11';
const INPUT = { requestId: REQUEST_ID, latitude: 34.350688, longitude: 134.046934 };

async function withServer(options, run) {
  const server = createMapionWorkerServer({
    token: TOKEN,
    allowedOrigins: [ORIGIN],
    port: 0,
    cooldownMs: 0,
    ...options
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const baseUrl = 'http://127.0.0.1:' + address.port;
  try {
    await run({ server, baseUrl, port: address.port });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

function headers(extra = {}) {
  return { Origin: ORIGIN, ...extra };
}

function authHeaders(extra = {}) {
  return headers({
    Authorization: 'Bearer ' + TOKEN,
    'Content-Type': 'application/json',
    ...extra
  });
}

async function post(baseUrl, body = INPUT, extraHeaders = authHeaders()) {
  return fetch(baseUrl + '/v1/mapcode/convert', {
    method: 'POST',
    headers: extraHeaders,
    body: JSON.stringify(body)
  });
}

test('worker refuses weak tokens and any bind host other than loopback', () => {
  assert.throws(() => createMapionWorkerServer({ token: 'short' }), /at least 32/);
  assert.throws(() => createMapionWorkerServer({ token: TOKEN, host: '0.0.0.0' }), /127\.0\.0\.1/);
});

test('health endpoint is local-origin scoped and returns no-store', async () => {
  await withServer({}, async ({ baseUrl }) => {
    const response = await fetch(baseUrl + '/health', { headers: headers() });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
      status: 'ok',
      provider: 'Mapion page runtime',
      experimental: true
    });
  });
});

test('CORS preflight accepts only the PWA origin and required headers', async () => {
  await withServer({}, async ({ baseUrl }) => {
    const response = await fetch(baseUrl + '/v1/mapcode/convert', {
      method: 'OPTIONS',
      headers: headers({
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type',
        'Access-Control-Request-Private-Network': 'true'
      })
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN);
    assert.match(response.headers.get('access-control-allow-headers'), /Authorization/i);
    assert.equal(response.headers.get('access-control-allow-private-network'), 'true');
  });
});

test('rejects an unlisted origin and a DNS-rebinding Host header', async () => {
  await withServer({}, async ({ baseUrl }) => {
    const badOrigin = await fetch(baseUrl + '/health', { headers: { Origin: 'https://evil.example' } });
    assert.equal(badOrigin.status, 403);
    assert.equal((await badOrigin.json()).error.code, 'ORIGIN_NOT_ALLOWED');

    const badHostStatus = await new Promise((resolve, reject) => {
      const request = httpRequest({
        hostname: '127.0.0.1',
        port: Number(new URL(baseUrl).port),
        path: '/health',
        headers: { Origin: ORIGIN, Host: 'attacker.example:' + new URL(baseUrl).port }
      }, response => {
        response.resume();
        resolve(response.statusCode);
      });
      request.once('error', reject);
      request.end();
    });
    assert.equal(badHostStatus, 400);
  });
});

test('conversion requires a valid bearer token', async () => {
  await withServer({}, async ({ baseUrl }) => {
    const response = await post(baseUrl, INPUT, headers({ 'Content-Type': 'application/json' }));
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'UNAUTHORIZED');
  });
});

test('accepts valid WGS84 coordinates worldwide and rejects coordinates outside WGS84', async () => {
  await withServer({
    convert: async input => ({
      status: 'accepted',
      requestId: input.requestId,
      latitude: input.latitude,
      longitude: input.longitude,
      encodedCoordinates: `${input.latitude},${input.longitude}`,
      decodedCoordinates: `${input.latitude},${input.longitude}`,
      mapcode: 'Mapion returned code'
    })
  }, async ({ baseUrl }) => {
    for (const [latitude, longitude] of [
      [25.033, 121.5654],
      [37.5665, 126.978],
      [21.3069, -157.8583],
      [-90, -180],
      [90, 180]
    ]) {
      const response = await post(baseUrl, {
        ...INPUT,
        requestId: crypto.randomUUID(),
        latitude,
        longitude
      });
      assert.equal(response.status, 200, `expected WGS84 coordinate ${latitude},${longitude} to pass`);
    }

    for (const [latitude, longitude] of [
      [-90.000001, 0],
      [90.000001, 0],
      [0, -180.000001],
      [0, 180.000001],
      [Number.NaN, 0],
      [0, Number.POSITIVE_INFINITY]
    ]) {
      const response = await post(baseUrl, {
        ...INPUT,
        requestId: crypto.randomUUID(),
        latitude,
        longitude
      });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, 'INVALID_REQUEST');
    }
  });
});

test('returns Mapion MAPCODE verbatim without imposing a numeric format or length', async () => {
  let received;
  const mapionValue = 'Mapion supplied value — extended/custom code';
  await withServer({
    convert: async input => {
      received = input;
      return { status: 'accepted', requestId: input.requestId, latitude: input.latitude, longitude: input.longitude, encodedCoordinates: `${input.latitude},${input.longitude}`, decodedCoordinates: `${input.latitude},${input.longitude}`, mapcode: mapionValue };
    }
  }, async ({ baseUrl }) => {
    const response = await post(baseUrl);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: 'accepted',
      requestId: REQUEST_ID,
      latitude: INPUT.latitude,
      longitude: INPUT.longitude,
      encodedCoordinates: `${INPUT.latitude},${INPUT.longitude}`,
      decodedCoordinates: `${INPUT.latitude},${INPUT.longitude}`,
      mapcode: mapionValue,
      provider: 'Mapion page runtime',
      experimental: true
    });
    assert.deepEqual({
      requestId: received.requestId,
      latitude: received.latitude,
      longitude: received.longitude
    }, INPUT);
    assert.equal(received.timeoutMs, 45000);
  });
});

test('same requestId and coordinates are deduplicated; changed coordinates conflict', async () => {
  let calls = 0;
  await withServer({
    convert: async input => {
      calls += 1;
      await new Promise(resolve => setTimeout(resolve, 30));
      return { status: 'accepted', requestId: input.requestId, latitude: input.latitude, longitude: input.longitude, encodedCoordinates: `${input.latitude},${input.longitude}`, decodedCoordinates: `${input.latitude},${input.longitude}`, mapcode: '60 635 628*37' };
    }
  }, async ({ baseUrl }) => {
    const first = post(baseUrl);
    const second = post(baseUrl);
    const [a, b] = await Promise.all([first, second]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.deepEqual(await a.json(), await b.json());
    assert.equal(calls, 1);

    const conflict = await post(baseUrl, { ...INPUT, latitude: 34.35 });
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).error.code, 'REQUEST_ID_CONFLICT');
  });
});

test('enforces one-at-a-time execution and one-minute cooldown', async () => {
  let release;
  let calls = 0;
  const gate = new Promise(resolve => { release = resolve; });
  await withServer({
    cooldownMs: 60000,
    convert: async input => {
      calls += 1;
      await gate;
      return { status: 'accepted', requestId: input.requestId, latitude: input.latitude, longitude: input.longitude, encodedCoordinates: `${input.latitude},${input.longitude}`, decodedCoordinates: `${input.latitude},${input.longitude}`, mapcode: '60 635 628*37' };
    }
  }, async ({ baseUrl }) => {
    const active = post(baseUrl);
    await new Promise(resolve => setTimeout(resolve, 20));
    const busy = await post(baseUrl, {
      ...INPUT,
      requestId: 'e45d9c8a-9f7e-4a4b-8f21-2b45e5c87a11'
    });
    assert.equal(busy.status, 429);
    assert.equal(busy.headers.get('retry-after'), '1');
    release();
    assert.equal((await active).status, 200);

    const cooled = await post(baseUrl, {
      ...INPUT,
      requestId: 'f45d9c8a-9f7e-4a4b-8f21-2b45e5c87a11'
    });
    assert.equal(cooled.status, 429);
    assert.ok(Number(cooled.headers.get('retry-after')) >= 1);
    assert.equal(calls, 1);
  });
});

test('hard timeout terminates a stuck runner and returns MAPION_TIMEOUT', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'mapion-worker-timeout-test-'));
  const runnerPath = path.join(tempDir, 'stuck-runner.mjs');
  await writeFile(runnerPath, 'setInterval(() => {}, 1000);\n', 'utf8');
  try {
    await withServer({
      runnerPath,
      timeoutMs: 150,
      cooldownMs: 0
    }, async ({ baseUrl }) => {
      const response = await post(baseUrl);
      assert.equal(response.status, 504);
      assert.equal((await response.json()).error.code, 'MAPION_TIMEOUT');
    });
  } finally {
    await rm(tempDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('preserves a complete coordinate-mismatch rejection as a terminal response', async () => {
  await withServer({
    convert: async input => ({
      status: 'rejected',
      rejectionCode: 'MAPCODE_COORDINATE_MISMATCH',
      requestId: input.requestId,
      latitude: input.latitude,
      longitude: input.longitude,
      encodedCoordinates: `${input.latitude},${input.longitude}`,
      decodedCoordinates: `${input.latitude + 0.01},${input.longitude}`,
      mapcode: 'Mapion supplied value'
    })
  }, async ({ baseUrl }) => {
    const response = await post(baseUrl);
    assert.equal(response.status, 422);
    const payload = await response.json();
    assert.equal(payload.error.code, 'MAPCODE_COORDINATE_MISMATCH');
    assert.equal(payload.error.retryable, false);
    assert.equal(payload.error.requestId, REQUEST_ID);
  });
});

test('rejects missing first-pass or decoded MAPCODE coordinates as a retryable response error', async () => {
  for (const convert of [
    async input => ({ status: 'accepted', requestId: input.requestId, latitude: input.latitude, longitude: input.longitude, encodedCoordinates: '', decodedCoordinates: `${input.latitude},${input.longitude}`, mapcode: 'Mapion supplied value' }),
    async input => ({ status: 'accepted', requestId: input.requestId, latitude: input.latitude, longitude: input.longitude, encodedCoordinates: `${input.latitude},${input.longitude}`, decodedCoordinates: '', mapcode: 'Mapion supplied value' }),
    async input => ({ status: 'accepted', requestId: input.requestId, latitude: input.latitude, longitude: input.longitude, encodedCoordinates: `${input.latitude},${input.longitude}`, decodedCoordinates: `${input.latitude},${input.longitude}`, mapcode: '   ' })
  ]) {
    await withServer({ convert }, async ({ baseUrl }) => {
      const response = await post(baseUrl);
      assert.equal(response.status, 502);
      assert.equal((await response.json()).error.code, 'INVALID_MAPCODE_RESPONSE');
    });
  }
});
