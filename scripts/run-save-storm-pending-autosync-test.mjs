import assert from "node:assert/strict";
import { createServer } from "vite";

const root = process.cwd();
const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const memory = new Map();
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: (key) => memory.delete(key),
    clear: () => memory.clear(),
  },
});
const vite = await createServer({
  root,
  configFile: false,
  plugins: [(await import("@vitejs/plugin-react")).default()],
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
  logLevel: "error",
});
try {
  const React = await vite.ssrLoadModule("/node_modules/react/index.js");
  const { createRoot } = await vite.ssrLoadModule("/node_modules/react-dom/client.js");
  assert(React && createRoot, "React harness modules must load");
  console.log("SAVE_STORM_HARNESS_PREREQUISITES_PASS");
} finally {
  await vite.close();
  if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator);
  else delete globalThis.navigator;
  if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
  else delete globalThis.localStorage;
}
