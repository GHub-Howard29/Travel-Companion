import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(".");
const extensionId = "oakmbpkgpamojlklkbmfecoemdjonnpl";
const nativeOrigin = `chrome-extension://${extensionId}/`;
const pwaOrigin = "https://ghub-howard29.github.io";

const manifest = JSON.parse(await readFile(path.join(root, "extension/manifest.json"), "utf8"));
const hostManifest = JSON.parse(await readFile(path.join(root, "host/com.travel_companion.mapcode.json"), "utf8"));
const serviceWorker = await readFile(path.join(root, "extension/service-worker.js"), "utf8");
const hostSource = await readFile(path.join(root, "host/mapcode-native-host.mjs"), "utf8");
const installer = await readFile(path.join(root, "installer/install.ps1"), "utf8");
const uninstaller = await readFile(path.join(root, "installer/uninstall.ps1"), "utf8");
const buildHost = await readFile(path.join(root, "build-host.mjs"), "utf8");
const repoRoot = path.resolve(root, "../..");
const viteConfig = await readFile(path.join(repoRoot, "vite.config.ts"), "utf8");

test("Extension uses the fixed signed ID and exposes only the production PWA origin", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.key.length > 100, true);
  const keyDigest = createHash("sha256").update(Buffer.from(manifest.key, "base64")).digest();
  const derivedExtensionId = [...keyDigest.subarray(0, 16)]
    .map((byte) => String.fromCharCode(97 + (byte >> 4), 97 + (byte & 15)))
    .join("");
  assert.equal(derivedExtensionId, extensionId, "manifest signing key must derive the configured fixed Extension ID");
  assert.deepEqual(manifest.externally_connectable.matches, [
    `${pwaOrigin}/Travel-Companion/*`
  ]);
  assert.equal(manifest.background.service_worker, "service-worker.js");
  assert.deepEqual(manifest.permissions, ["nativeMessaging"]);
});

test("Native Messaging manifest restricts the caller to the exact Extension origin", () => {
  assert.equal(hostManifest.name, "com.travel_companion.mapcode");
  assert.equal(hostManifest.type, "stdio");
  assert.deepEqual(hostManifest.allowed_origins, [nativeOrigin]);
  assert.equal(hostManifest.path, "__INSTALLER_WRITES_ABSOLUTE_PATH__");
});

test("Extension verifies sender origin and request schema before Native Messaging", () => {
  assert.match(serviceWorker, /sender\.origin !== "https:\/\/ghub-howard29\.github\.io"/);
  assert.match(serviceWorker, /sender\.url\.startsWith\("https:\/\/ghub-howard29\.github\.io\/Travel-Companion\/"\)/);
  assert.match(serviceWorker, /chrome\.runtime\.connectNative\(NATIVE_HOST\)/);
  assert.match(serviceWorker, /message\.type !== "mapcode:convert"/);
});

test("PWA build injects the same fixed public Extension ID used by the desktop package", () => {
  assert.ok(viteConfig.includes("const MAPCODE_EXTENSION_ID = 'oakmbpkgpamojlklkbmfecoemdjonnpl'"));
  assert.match(viteConfig, /import\.meta\.env\.VITE_MAPCODE_EXTENSION_ID/);
  assert.match(viteConfig, /JSON\.stringify\(MAPCODE_EXTENSION_ID\)/);
});

test("Native Host verifies Chrome caller origin, strict request payload and disconnect cleanup", () => {
  assert.ok(hostSource.includes(`chrome-extension://${extensionId}/`));
  assert.match(hostSource, /validateExtensionOrigin\(callerOrigin, expectedExtensionOrigin\)/);
  assert.match(hostSource, /const callerOrigin = process\.argv\[2\]/);
  assert.match(hostSource, /const EXPECTED_EXTENSION_ORIGIN =/);
  assert.match(hostSource, /requestId, latitude and longitude/);
  assert.match(hostSource, /input\.once\('end', finish\)/);
  assert.match(hostSource, /abortController\.abort\(\)/);
});

test("installer checks prerequisites before writing registry and does not install the Chrome Extension silently", () => {
  assert.match(installer, /Test-Path \(Join-Path \$ExtensionPath "manifest\.json"\)/);
  assert.match(installer, /Test-Path \$HostExecutablePath/);
  assert.match(installer, /allowed_origins\[0\] -ne \$ExtensionOrigin/);
  assert.match(installer, /mapion-headless-runner\.exe/);
  assert.match(installer, /mapion-coordinate-bridge\.exe/);
  assert.match(installer, /Copy-Item \$ExtensionPath \$extensionTarget -Recurse -Force/);
  assert.match(installer, /HKCU:\\Software\\Google\\Chrome\\NativeMessagingHosts/);
  assert.match(installer, /Load unpacked/);
  assert.doesNotMatch(installer, /--load-extension|chrome\.exe.*--/);
});

test("desktop ZIP archive uses clean root-level paths that Windows Explorer can enumerate", () => {
  assert.ok(buildHost.includes('"extension"') && buildHost.includes('"host"') && buildHost.includes('"installer"') && buildHost.includes('"runtime"') && buildHost.includes('"README.md"'));
  assert.ok(buildHost.includes('"-C", packageDir'));
  assert.ok(!buildHost.includes('"-C", packageDir,\n  "."'));
});

test("single-file installer package is configured to install all components and generate a Windows uninstaller", async () => {
  const setup = await readFile(path.join(root, "installer/Travel-Companion-MapCode.iss"), "utf8");
  assert.match(setup, /UseSetupLdr=yes/i);
  assert.match(setup, /ArchitecturesInstallIn64BitMode=x64/);
  assert.match(setup, /OutputBaseFilename=Travel-Companion-MapCode-Setup/);
  assert.match(setup, /UninstallDisplayName=Travel-Companion MapCode/);
  assert.match(setup, /Source: "\.\.\\dist\\Travel-Companion-MapCode-Windows-x64\\\*"; DestDir: "\{app\}"/);
  assert.ok(setup.includes('{app}\\installer\\install.ps1'));
  assert.ok(setup.includes('{app}\\installer\\uninstall.ps1'));
  assert.equal((setup.match(/HostExecutablePath/g) || []).length, 2);
  assert.equal((setup.match(/runtime\\mapcode-native-host\.exe/g) || []).length, 2);
  assert.match(setup, /DefaultDirName=\{localappdata\}\\Programs\\Travel-Companion MapCode/);
  assert.doesNotMatch(setup, /^\[Registry\]/m);
  assert.match(setup, /ArchitecturesAllowed=x64compatible/);
  assert.match(setup, /RunOnceId: "RemoveTravelCompanionMapCode"/);
  const builder = await readFile(path.join(root, "build-installer.mjs"), "utf8");
  assert.match(builder, /ISCC\.exe/);
  assert.match(builder, /Travel-Companion-MapCode\.iss/);
});

test("uninstaller removes only the dedicated Travel-Companion host registration", () => {
  assert.match(uninstaller, /com\.travel_companion\.mapcode/);
  assert.match(uninstaller, /manifest\.name -ne \$HostName/);
  assert.match(uninstaller, /Chrome Extension must be removed separately/);
});
