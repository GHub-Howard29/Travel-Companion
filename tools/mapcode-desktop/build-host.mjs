import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const hostDir = path.join(here, "host");
const distDir = path.join(here, "dist");
if (process.platform !== "win32" || process.arch !== "x64") {
  throw new Error("This package build currently targets Windows x64 only.");
}

const chromeCandidates = [
  path.join(process.env.ProgramFiles || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
  path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
  path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe")
];
const chromePath = chromeCandidates.find(candidate => candidate && existsSync(candidate));
if (!chromePath) throw new Error("Chrome installation not found. Install Google Chrome before using MapCode.");
const env = { ...process.env, MAPION_CHROME_PATH: chromePath };
const pkgCli = path.join(here, "node_modules", "@yao-pkg", "pkg", "lib-es5", "bin.js");

await rm(distDir, { recursive: true, force: true });
await mkdir(distDir, { recursive: true });

const applications = [
  ["mapcode-native-host.mjs", "mapcode-native-host.exe"],
  ["mapion-headless-runner.mjs", "mapion-headless-runner.exe"],
  ["mapion-coordinate-bridge.mjs", "mapion-coordinate-bridge.exe"]
];

for (const [entry, output] of applications) {
  const entryPath = path.join(hostDir, entry);
  const outputPath = path.join(distDir, output);
  const result = spawnSync(process.execPath, [
    pkgCli,
    entryPath,
    "--target", "node22-win-x64",
    "--output", outputPath,
    "--compress", "GZip"
  ], { cwd: here, env, stdio: "inherit", windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Packaging " + output + " failed (exit " + result.status + ").");
  const outputStat = await stat(outputPath);
  if (outputStat.size < 1024 * 1024) throw new Error(output + " is unexpectedly small: " + outputStat.size);
  console.log(JSON.stringify({ output: outputPath, bytes: outputStat.size, target: "node22-win-x64" }));
}

const packageDir = path.join(distDir, "Travel-Companion-MapCode-Windows-x64");
const runtimeDir = path.join(packageDir, "runtime");
await mkdir(packageDir, { recursive: true });
await mkdir(runtimeDir, { recursive: true });
await cp(path.join(here, "extension"), path.join(packageDir, "extension"), { recursive: true });
await cp(path.join(here, "installer"), path.join(packageDir, "installer"), { recursive: true });
await cp(path.join(hostDir, "com.travel_companion.mapcode.json"), path.join(packageDir, "host", "com.travel_companion.mapcode.json"));
await cp(path.join(here, "README.md"), path.join(packageDir, "README.md"));
for (const [, output] of applications) {
  await cp(path.join(distDir, output), path.join(runtimeDir, output));
}

const archivePath = path.join(distDir, "Travel-Companion-MapCode-Windows-x64.zip");
const archiveResult = spawnSync("tar.exe", [
  "-a", "-c", "-f", archivePath,
  "-C", packageDir,
  "extension",
  "host",
  "installer",
  "runtime",
  "README.md"
], { cwd: here, stdio: "inherit", windowsHide: true });
if (archiveResult.error) throw archiveResult.error;
if (archiveResult.status !== 0) throw new Error("Windows installer ZIP archive failed (exit " + archiveResult.status + ").");
const archiveStat = await stat(archivePath);

console.log(JSON.stringify({
  chromePath,
  outputs: applications.map(([, output]) => output),
  packageDir,
  archivePath,
  archiveBytes: archiveStat.size
}, null, 2));
