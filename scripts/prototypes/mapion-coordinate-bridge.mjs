#!/usr/bin/env node
/**
 * Experimental Mapion browser bridge.
 * Requires Chrome started with --remote-debugging-port=9222 and Node.js 22+.
 * Uses Mapion's own page runtime and reads its data-mapcode attribute.
 * First reads a MAPCODE from the coordinate context menu, then decodes that MAPCODE
 * through Mapion's mapcode search and verifies the decoded coordinates against the input.
 * Does not copy Mapion's algorithm or bundle. Private React internals may change.
 *
 * Usage:
 *   node scripts/prototypes/mapion-coordinate-bridge.mjs 34.350688 134.046934 <requestId>
 *   MAPION_CDP=http://127.0.0.1:9222 node scripts/prototypes/mapion-coordinate-bridge.mjs 34.350688 134.046934 <requestId>
 */
import process from 'node:process';

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const [latitudeArg, longitudeArg, requestId] = process.argv.slice(2);
const latitude = Number(latitudeArg);
const longitude = Number(longitudeArg);
if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
    !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
    typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
  console.error('Usage: mapion-coordinate-bridge.mjs <latitude> <longitude> <requestId>');
  process.exit(2);
}

import { parseMapionSelectedCoordinates, matchesMapionRoundTripCoordinates } from './mapion-coordinate-contract.mjs';

const cdpBase = (process.env.MAPION_CDP || 'http://127.0.0.1:9222').replace(/\/$/, '');
const mapionUrl = 'https://www.mapion.co.jp/m2/15.00/' + latitude + '/' + longitude + '/0/0';

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('HTTP ' + response.status + ' from ' + url);
  return response.json();
}

const version = await getJson(cdpBase + '/json/version');
if (!version.webSocketDebuggerUrl) throw new Error('Chrome DevTools WebSocket endpoint unavailable');

const socket = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let nextId = 0;
const pending = new Map();
socket.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (!message.id) return;
  const waiter = pending.get(message.id);
  if (!waiter) return;
  pending.delete(message.id);
  if (message.error) waiter.reject(new Error(message.error.message));
  else waiter.resolve(message.result);
});

function send(method, params = {}, sessionId) {
  const id = ++nextId;
  const message = { id, method, params };
  if (sessionId) message.sessionId = sessionId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify(message));
  });
}

let targetId;
let sessionId;
try {
  ({ targetId } = await send('Target.createTarget', { url: 'about:blank' }));
  ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }));
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Page.navigate', { url: mapionUrl }, sessionId);

  const bridgeTimeoutMs = Number(process.env.MAPION_BRIDGE_TIMEOUT_MS || 30000);
  const deadline = Date.now() + bridgeTimeoutMs;
  let mapcode = '';
  let encodedCoordinates = '';
  let decodedCoordinates = '';
  let status = '';
  let rejectionCode;
  let contextMenuDispatched = false;
  while (Date.now() < deadline) {
    if (!contextMenuDispatched) {
      const triggered = await send('Runtime.evaluate', {
        expression: "(() => { if (document.readyState !== 'complete') return ''; const root = document.querySelector('#map'); const key = Object.keys(root || {}).find(k => k.startsWith('__reactFiber')); let fiber = key ? root[key].return : null; let map = null; for (let node = fiber; node && !map; node = node.return) { for (let hook = node.memoizedState; hook; hook = hook.next) { const value = hook.memoizedState; const candidate = value && typeof value === 'object' && 'current' in value ? value.current : null; if (candidate && typeof candidate.getCenter === 'function' && typeof candidate.project === 'function' && typeof candidate.unproject === 'function' && typeof candidate.fire === 'function') { map = candidate; break; } } } if (!map) return ''; if (document.querySelector('.custom-popup-content [data-mapcode]') || document.querySelector('#popup-item-coord')) return 'stale-menu'; window.__tcMapionRequestId = " + JSON.stringify(requestId) + "; const point = map.project([" + longitude + "," + latitude + "]); const lngLat = map.unproject(point); map.fire('contextmenu', { lngLat, point, originalEvent: { target: document.querySelector('#map canvas') } }); return 'triggered'; })()",
        returnByValue: true
      }, sessionId);
      if (triggered.exceptionDetails) throw new Error(triggered.exceptionDetails.text || 'Mapion first-pass contextmenu trigger failed');
      const triggerStatus = triggered.result?.value;
      if (triggerStatus === 'stale-menu') throw new Error('Mapion page exposed a pre-existing context menu before the first-pass request.');
      contextMenuDispatched = triggerStatus === 'triggered';
    }
    if (contextMenuDispatched) {
      const read = await send('Runtime.evaluate', {
        expression: "(() => { const node = document.querySelector('.custom-popup-content [data-mapcode]'); const coord = document.querySelector('#popup-item-coord'); return JSON.stringify({ requestId: window.__tcMapionRequestId || '', mapcode: node ? node.getAttribute('data-mapcode') : null, selectedCoordinates: coord ? coord.textContent.trim() : '' }); })()",
        returnByValue: true
      }, sessionId);
      if (read.exceptionDetails) throw new Error(read.exceptionDetails.text || 'Mapion first-pass MAPCODE lookup failed');
      const result = read.result && read.result.value ? JSON.parse(read.result.value) : {};
      if (result.requestId !== requestId) throw new Error('First-pass Mapion response belongs to a different request.');
      const rawMapcode = result.mapcode;
      const rawCoordinates = result.selectedCoordinates || '';
      const firstPassCoordinates = parseMapionSelectedCoordinates(rawCoordinates);
      if (typeof rawMapcode === 'string' && rawMapcode.trim().length > 0 && firstPassCoordinates) {
        mapcode = rawMapcode.trim();
        encodedCoordinates = rawCoordinates;

        const decodeUrl = new URL(mapionUrl);
        decodeUrl.searchParams.set('q', 'mapcode: ' + mapcode);
        await send('Page.navigate', { url: decodeUrl.toString() }, sessionId);

        while (Date.now() < deadline) {
          const decoded = await send('Runtime.evaluate', {
            expression: "(() => { if (document.readyState !== 'complete') return ''; const root = document.querySelector('#map'); const key = Object.keys(root || {}).find(k => k.startsWith('__reactFiber')); let fiber = key ? root[key].return : null; let map = null; for (let node = fiber; node && !map; node = node.return) { for (let hook = node.memoizedState; hook; hook = hook.next) { const value = hook.memoizedState; const candidate = value && typeof value === 'object' && 'current' in value ? value.current : null; if (candidate && typeof candidate.getCenter === 'function' && typeof candidate.project === 'function' && typeof candidate.unproject === 'function' && typeof candidate.fire === 'function') { map = candidate; break; } } } if (!map || !document.querySelector('.marker--selected')) return ''; const center = map.getCenter(); if (!center) return ''; return JSON.stringify({ latitude: Number(center.lat), longitude: Number(center.lng) }); })()",
            returnByValue: true
          }, sessionId);
          if (decoded.exceptionDetails) throw new Error(decoded.exceptionDetails.text || 'Mapion second-pass MAPCODE lookup failed');
          const decodedValue = decoded.result?.value;
          if (decodedValue) {
            const center = JSON.parse(decodedValue);
            const candidate = { latitude: center.latitude, longitude: center.longitude };
            if (Number.isFinite(candidate.latitude) && Number.isFinite(candidate.longitude)) {
              decodedCoordinates = candidate.latitude + ',' + candidate.longitude;
              const accepted = matchesMapionRoundTripCoordinates(candidate, latitude, longitude);
              status = accepted ? 'accepted' : 'rejected';
              rejectionCode = accepted ? undefined : 'MAPCODE_COORDINATE_MISMATCH';
              break;
            }
          }
          await new Promise(resolve => setTimeout(resolve, 250));
        }
        if (!decodedCoordinates) throw new Error('Mapion MAPCODE lookup did not expose decoded coordinates before timeout');
        break;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!mapcode || !encodedCoordinates || !decodedCoordinates || !status) {
    throw new Error('Mapion did not complete both MAPCODE lookup phases before timeout');
  }
  process.stdout.write(JSON.stringify({
    status,
    ...(rejectionCode ? { rejectionCode } : {}),
    requestId,
    latitude,
    longitude,
    mapcode,
    encodedCoordinates,
    decodedCoordinates,
    provider: 'Mapion page runtime',
    experimental: true
  }) + '\n');
} finally {
  if (targetId) {
    try { await send('Target.closeTarget', { targetId }); } catch {}
  }
  socket.close();
}
