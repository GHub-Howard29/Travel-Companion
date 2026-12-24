import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(here, "dist");
const packageDir = path.join(distDir, "Travel-Companion-MapCode-Windows-x64");
const compilerCandidates = [
  path.join(process.env.LOCALAPPDATA || "", "Programs", "Inno Setup 7", "ISCC.exe"),
  path.join(process.env.LOCALAPPDATA || "", "Programs", "Inno Setup 6", "ISCC.exe"),
  path.join(process.env.ProgramFiles || "C:\\Program Files", "Inno Setup 7", "ISCC.exe"),
  path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Inno Setup 7", "ISCC.exe"),
  path.join(process.env.ProgramFiles || "C:\\Program Files", "Inno Setup 6", "ISCC.exe"),
  path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Inno Setup 6", "ISCC.exe")
];
const compiler = compilerCandidates.find(candidate => existsSync(candidate));
if (!compiler) {
  throw new Error("Inno Setup 6/7 compiler not found. Install Inno Setup before building the single-file installer.");
}
if (!existsSync(packageDir)) {
  throw new Error("Desktop runtime package is missing. Run build:host first.");
}
await mkdir(distDir, { recursive: true });
const result = spawnSync(compiler, [path.join(here, "installer", "Travel-Companion-MapCode.iss")], {
  cwd: here,
  stdio: "inherit",
  windowsHide: true
});
if (result.error) throw result.error;
if (result.status !== 0) throw new Error("Inno Setup compilation failed (exit " + result.status + ").");
const outputPath = path.join(distDir, "Travel-Companion-MapCode-Setup-1.1.1.exe");
const outputStat = await stat(outputPath);
if (outputStat.size < 1024 * 1024) throw new Error("Installer EXE is unexpectedly small: " + outputStat.size);
console.log(JSON.stringify({
  compiler,
  outputPath,
  bytes: outputStat.size,
  target: "Windows x64",
  packageDir
}, null, 2));
