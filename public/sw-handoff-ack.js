// Workbox's generated message handler still owns skipWaiting().
// This listener only acknowledges receipt; page code must separately
// confirm Worker activation and controller ownership before reloading.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "SKIP_WAITING") return;

  const replyPort = event.ports?.[0];
  if (!replyPort) return;

  replyPort.postMessage({ type: "SKIP_WAITING_ACK" });
  replyPort.close();
});
