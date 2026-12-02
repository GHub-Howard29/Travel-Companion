import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const ackScriptPath = "public/sw-handoff-ack.js";
const helperPath = "src/utils/serviceWorkerHandoff.ts";

assert.ok(existsSync(ackScriptPath), "生成的 Service Worker 必須載入 Worker ACK listener");
assert.ok(existsSync(helperPath), "頁面端必須提供 MessageChannel SKIP_WAITING ACK helper");

const viteConfig = readFileSync("vite.config.ts", "utf8");
assert.match(viteConfig, /importScripts:\s*\[\s*['"]sw-handoff-ack\.js['"]\s*\]/,
  "Workbox generated Service Worker 必須 import ACK listener");

const workerAckSource = readFileSync(ackScriptPath, "utf8");
let registeredMessageHandler;
const workerSelf = {
  addEventListener(type, handler) {
    if (type === "message") registeredMessageHandler = handler;
  },
};
runInNewContext(workerAckSource, { self: workerSelf, queueMicrotask });
assert.equal(typeof registeredMessageHandler, "function", "Worker ACK listener 必須註冊 message handler");

let ackMessage = null;
registeredMessageHandler({
  data: { type: "SKIP_WAITING" },
  ports: [{ postMessage(message) { ackMessage = message; }, close() {} }],
});
await new Promise((resolve) => queueMicrotask(resolve));
assert.equal(ackMessage?.type, "SKIP_WAITING_ACK", "Worker 收到 SKIP_WAITING 後必須回覆 ACK");

ackMessage = null;
registeredMessageHandler({
  data: { type: "UNRELATED_MESSAGE" },
  ports: [{ postMessage(message) { ackMessage = message; }, close() {} }],
});
assert.equal(ackMessage, null, "Worker 不得對其他 message 回覆 SKIP_WAITING ACK");

const { sendSkipWaitingWithAck } = await import("../src/utils/serviceWorkerHandoff.ts");
const posted = [];
const acknowledgingWorker = {
  postMessage(message, transfer) {
    posted.push(message);
    transfer[0].postMessage({ type: "SKIP_WAITING_ACK" });
  },
};
assert.equal(await sendSkipWaitingWithAck(acknowledgingWorker, 50), true,
  "收到 Worker ACK 時 helper 必須回傳 acknowledged");
assert.deepEqual(posted, [{ type: "SKIP_WAITING" }],
  "helper 必須只傳送既有 SKIP_WAITING message");

const silentWorker = { postMessage() {} };
assert.equal(await sendSkipWaitingWithAck(silentWorker, 10), false,
  "未收到 ACK 時 helper 必須有界 timeout 並回傳 false");

const messageChannelDescriptor = Object.getOwnPropertyDescriptor(globalThis, "MessageChannel");
Object.defineProperty(globalThis, "MessageChannel", { ...messageChannelDescriptor, value: undefined });
const fallbackMessages = [];
assert.equal(await sendSkipWaitingWithAck({ postMessage(message) { fallbackMessages.push(message); } }), false,
  "MessageChannel 不可用時仍須送出既有 SKIP_WAITING message");
assert.equal(fallbackMessages[0]?.type, "SKIP_WAITING");
Object.defineProperty(globalThis, "MessageChannel", messageChannelDescriptor);

const transferFallbackMessages = [];
const transferFallbackWorker = {
  postMessage(message, transfer) {
    if (transfer?.length) throw new Error("transfer unsupported");
    transferFallbackMessages.push(message);
  },
};
assert.equal(await sendSkipWaitingWithAck(transferFallbackWorker, 10), false,
  "MessagePort transfer 失敗時應降級為不帶 ACK port 的 SKIP_WAITING message");
assert.equal(transferFallbackMessages[0]?.type, "SKIP_WAITING");

console.log("Service Worker SKIP_WAITING ACK focused tests passed.");
