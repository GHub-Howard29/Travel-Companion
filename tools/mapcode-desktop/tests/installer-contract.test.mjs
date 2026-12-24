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

test("Extension uses the fixed signed ID and exposes only the production and local test PWA origins", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.key.length > 100, true);
  const keyDigest = createHash("sha256").update(Buffer.from(manifest.key, "base64")).digest();
  const derivedExtensionId = [...keyDigest.subarray(0, 16)]
    .map((byte) => String.fromCharCode(97 + (byte >> 4), 97 + (byte & 15)))
    .join("");
  assert.equal(derivedExtensionId, extensionId, "manifest signing key must derive the configured fixed Extension ID");
  assert.deepEqual(manifest.externally_connectable.matches, [
    `${pwaOrigin}/Travel-Companion/*`,
    "http://127.0.0.1:5173/Travel-Companion/*"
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
  assert.match(serviceWorker, /\["https:\/\/ghub-howard29\.github\.io", "https:\/\/ghub-howard29\.github\.io\/Travel-Companion\/"\]/);
  assert.match(serviceWorker, /\["http:\/\/127\.0\.0\.1:5173", "http:\/\/127\.0\.0\.1:5173\/Travel-Companion\/"\]/);
  assert.match(serviceWorker, /ALLOWED_PWA_ORIGINS\.get\(sender\.origin\)/);
  assert.match(serviceWorker, /sender\.url\.startsWith\(allowedPathPrefix\)/);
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

test("installer checks prerequisites before writing registry and does not install the Chrome Extension silently", async () => {
  const setup = await readFile(path.join(root, "installer/Travel-Companion-MapCode.iss"), "utf8");
  const postInstallGuide = await readFile(path.join(root, "installer/post-install-guide.vbs"), "utf8");
  assert.match(postInstallGuide, /chrome:\/\/extensions\//);
  assert.match(postInstallGuide, /shell\.Run Chr\(34\) & chromePath & Chr\(34\) & " --new-tab chrome:\/\/extensions\/"/);
  assert.doesNotMatch(postInstallGuide, /explorer\.exe|Shell\.Application/i);
  assert.match(postInstallGuide, /chrome\.exe/);
  assert.match(postInstallGuide, /clip/);
  assert.match(postInstallGuide, /資料夾選擇視窗/);
  assert.match(postInstallGuide, /Travel-Companion MapCode 轉換元件已安裝完成/);
  assert.match(postInstallGuide, /請檢查並執行以下步驟完成Chrome瀏覽器擴充元件安裝/);
  assert.match(postInstallGuide, /請開啟 Chrome 擴充功能管理頁。並開啟「開發人員模式」，再按「載入未封裝項目」。/);
  assert.match(postInstallGuide, /如完全符合，直接按下「選擇資料夾」即可完成安裝/);
  assert.match(postInstallGuide, /未正確開啟路徑時：/);
  assert.match(postInstallGuide, /vbSystemModal/);
  assert.match(postInstallGuide, /vbOKCancel/);
  assert.ok(postInstallGuide.indexOf('vbOKCancel') < postInstallGuide.indexOf('--new-tab chrome://extensions/'));
  assert.match(postInstallGuide, /--new-tab chrome:\/\/extensions\//);
  assert.match(postInstallGuide, /完整路徑已複製到剪貼簿，可直接在視窗上方的路徑列貼上路徑，再按「選擇資料夾」/);
  assert.doesNotMatch(postInstallGuide, /Native Messaging Host 已安裝|Chrome 會自行開啟資料夾選擇視窗/);
  assert.match(postInstallGuide, /extensionPath/);
  assert.match(installer, /Test-Path \(Join-Path \$ExtensionPath "manifest\.json"\)/);
  assert.match(installer, /Test-Path \$HostExecutablePath/);
  assert.match(installer, /allowed_origins\[0\] -ne \$ExtensionOrigin/);
  assert.match(installer, /mapion-headless-runner\.exe/);
  assert.match(installer, /mapion-coordinate-bridge\.exe/);
  assert.match(installer, /Copy-Item -LiteralPath \$ExtensionPath -Destination \$extensionTarget -Recurse -Force/);
  assert.match(installer, /\[string\]\$InstallRoot/);
  assert.match(installer, /\$extensionTarget = Join-Path \$InstallRoot "extension"/);
  assert.match(installer, /\$hostTarget = \$HostExecutablePath/);
  assert.match(installer, /\$manifest\.path = \$hostTarget/);
  assert.doesNotMatch(installer, /Copy-Item \$HostExecutablePath|Remove-Item \$extensionTarget/);
  assert.match(installer, /MAPCODE_EXTENSION_PATH=\$extensionTarget/);
  assert.doesNotMatch(installer, /Start-Process|Set-Clipboard|SHGetKnownFolderPath|ExtensionDownloadRoot|Travel-Companion-MapCode-Extension/);
  assert.match(installer, /HKCU:\\Software\\Google\\Chrome\\NativeMessagingHosts/);
  assert.match(setup, /post-install-guide\.vbs/);
  assert.match(setup, /Filename: "\{sys\}\\wscript\.exe".*Flags: nowait skipifsilent/);
  assert.doesNotMatch(setup, /postinstall|CurStepChanged\(ssDone\)/);
  assert.doesNotMatch(setup, /postinstall/);
  assert.match(buildHost, /Buffer\.from\(\[0xff, 0xfe\]\)/);
  assert.ok(buildHost.includes('.replace(/^\\uFEFF/, "")'));
  assert.match(buildHost, /utf16le/);
  assert.doesNotMatch(buildHost, /rm\(distDir/);
  assert.ok(setup.indexOf("install.ps1") < setup.indexOf("post-install-guide.vbs"));
  assert.doesNotMatch(setup, /CurStepChanged|ShellExec/);
  assert.doesNotMatch(setup, /Description: "Open Chrome Extension setup instructions"/);
  assert.match(setup, /-InstallRoot ""\{app\}""/);
  assert.match(postInstallGuide, /載入未封裝項目/);
  assert.doesNotMatch(installer, /--load-extension|chrome\.exe.*--/);
});

test("desktop build prepares the installer source directory without creating a ZIP archive", () => {
  assert.ok(buildHost.includes('"extension"') && buildHost.includes('"host"') && buildHost.includes('"installer"') && buildHost.includes('"runtime"') && buildHost.includes('"README.md"'));
  assert.match(buildHost, /const packageDir = path\.join\(distDir, "Travel-Companion-MapCode-Windows-x64"\)/);
  assert.doesNotMatch(buildHost, /tar\.exe|archivePath|\.zip/i);
});

test("single-file EXE installer consumes the prepared directory directly", async () => {
  const setup = await readFile(path.join(root, "installer/Travel-Companion-MapCode.iss"), "utf8");
  assert.match(setup, /Source: "\.\.\\dist\\Travel-Companion-MapCode-Windows-x64\\\*"; DestDir: "\{app\}"/);
  assert.match(setup, /OutputBaseFilename=Travel-Companion-MapCode-Setup-1\.1\.1/);
  assert.doesNotMatch(setup, /{%USERPROFILE}\\\\Downloads/);
});

test("single-file installer package is configured to install all components and generate a Windows uninstaller", async () => {
  const setup = await readFile(path.join(root, "installer/Travel-Companion-MapCode.iss"), "utf8");
  assert.match(setup, /UseSetupLdr=yes/i);
  assert.match(setup, /ArchitecturesInstallIn64BitMode=x64compatible/);
  assert.match(setup, /OutputBaseFilename=Travel-Companion-MapCode-Setup-1\.1\.1/);
  assert.match(setup, /AppVersion=1\.1\.1/);
  assert.match(setup, /VersionInfoVersion=1\.1\.1\.0/);
  assert.match(setup, /VersionInfoProductVersion=1\.1\.1/);
  assert.match(setup, /UninstallDisplayName=Travel-Companion MapCode/);
  assert.match(setup, /Source: "\.\.\\dist\\Travel-Companion-MapCode-Windows-x64\\\*"; DestDir: "\{app\}"/);
  assert.ok(setup.includes('{app}\\installer\\install.ps1'));
  assert.ok(setup.includes('{app}\\installer\\uninstall.ps1'));
  assert.equal((setup.match(/HostExecutablePath/g) || []).length, 1);
  assert.equal((setup.match(/runtime\\mapcode-native-host\.exe/g) || []).length, 1);
  assert.match(setup, /DefaultDirName=\{localappdata\}\\Programs\\Travel-Companion MapCode/);
  assert.doesNotMatch(setup, /^\[Registry\]/m);
  assert.match(setup, /ArchitecturesAllowed=x64compatible/);
  assert.match(setup, /RunOnceId: "RemoveTravelCompanionMapCode"/);
  const builder = await readFile(path.join(root, "build-installer.mjs"), "utf8");
  assert.match(builder, /ISCC\.exe/);
  assert.match(builder, /Travel-Companion-MapCode\.iss/);
  assert.match(builder, /Travel-Companion-MapCode-Setup-1\.1\.1\.exe/);
});

test("uninstaller removes only the dedicated Travel-Companion host registration", () => {
  assert.match(uninstaller, /com\.travel_companion\.mapcode/);
  assert.match(uninstaller, /manifest\.name -ne \$HostName/);
  assert.match(uninstaller, /Chrome Extension must be removed separately/);
});
