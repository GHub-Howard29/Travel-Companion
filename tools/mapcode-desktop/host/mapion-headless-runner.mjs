#!/usr/bin/env node
/**
 * Experimental self-contained Mapion Headless runner.
 *
 * Starts an isolated headless Chrome instance, waits for its ephemeral CDP
 * endpoint, invokes mapion-coordinate-bridge.mjs, then kills the Chrome
 * process tree and removes the temporary profile.
 *
 * Usage:
 *   node scripts/prototypes/mapion-headless-runner.mjs <latitude> <longitude> <requestId>
 *
 * Optional:
 *   MAPION_CHROME_PATH=C:\\path\\to\\chrome.exe
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const [latitudeArg, longitudeArg, requestId] = process.argv.slice(2);
const latitude = Number(latitudeArg);
const longitude = Number(longitudeArg);
if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
    !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
    typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
  console.error('Usage: mapion-headless-runner.mjs <latitude> <longitude> <requestId>');
  process.exit(2);
}

const here = path.dirname(process.execPath);
const bridgePath = path.join(here, 'mapion-coordinate-bridge.exe');
const chromeCandidates = process.platform === 'win32' ? [
  path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe')
] : [];
const chromePath = process.env.MAPION_CHROME_PATH || chromeCandidates.find(existsSync) || '';
if (!chromePath) {
  console.error('Set MAPION_CHROME_PATH to the Chrome/Chromium executable.');
  process.exit(2);
}

let profilePath;
let chrome;
let bridge;
let stdout = '';
let stderr = '';

async function waitForCdpPort(profile, child, timeoutMs = 10000) {
  const activePortFile = path.join(profile, 'DevToolsActivePort');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.spawnError) throw child.spawnError;
    if (child.exitCode !== null) {
      throw new Error('Headless Chrome exited before CDP became ready (exit ' + child.exitCode + ')');
    }
    try {
      const [portLine] = (await readFile(activePortFile, 'utf8')).split(/\r?\n/);
      const port = Number(portLine);
      if (Number.isInteger(port) && port > 0 && port < 65536) return port;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await delay(100);
  }
  throw new Error('Timed out waiting for Chrome DevToolsActivePort');
}

async function stopChrome(child) {
  if (!child || !child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => child.once('exit', resolve)),
      delay(3000)
    ]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
}

try {
  profilePath = await mkdtemp(path.join(os.tmpdir(), 'mapion-headless-'));
  chrome = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0',
    '--user-data-dir=' + profilePath,
    'about:blank'
  ], { stdio: 'ignore', windowsHide: true });

  chrome.once('error', error => {
    chrome.spawnError = error;
    stderr += error.message + '\\n';
  });

  const port = await waitForCdpPort(profilePath, chrome);
  bridge = spawn(bridgePath, [String(latitude), String(longitude), requestId], {
    env: {
      ...process.env,
      MAPION_CDP: 'http://127.0.0.1:' + port,
      MAPION_BRIDGE_TIMEOUT_MS: '25000'
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });

  bridge.stdout.setEncoding('utf8');
  bridge.stderr.setEncoding('utf8');
  bridge.stdout.on('data', chunk => { stdout += chunk; });
  bridge.stderr.on('data', chunk => { stderr += chunk; });

  const exitCode = await new Promise((resolve, reject) => {
    bridge.once('error', reject);
    bridge.once('close', resolve);
  });

  if (exitCode !== 0) {
    throw new Error('Mapion bridge failed with exit code ' + exitCode + (stderr ? ': ' + stderr.trim() : ''));
  }
  process.stdout.write(stdout);
} catch (error) {
  console.error(error.message || String(error));
  process.exitCode = 1;
} finally {
  if (bridge && bridge.exitCode === null) {
    bridge.kill('SIGTERM');
  }
  await stopChrome(chrome);
  if (profilePath) {
    await delay(500);
    await rm(profilePath, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 250
    });
  }
}
