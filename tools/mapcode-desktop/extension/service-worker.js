const NATIVE_HOST = "com.travel_companion.mapcode";
const MAX_PENDING_MS = 60000;
const pendingNativeRequests = new Map();
let nativePort = null;
let connectPromise = null;

function connectNative() {
  if (nativePort) return Promise.resolve(nativePort);
  if (connectPromise) return connectPromise;

  connectPromise = new Promise((resolve, reject) => {
    let port;
    try {
      port = chrome.runtime.connectNative(NATIVE_HOST);
    } catch (error) {
      reject(error);
      return;
    }

    const onMessage = (message) => {
      if (!message || typeof message.requestId !== "string") return;
      const pending = pendingNativeRequests.get(message.requestId);
      if (!pending) return;
      pendingNativeRequests.delete(message.requestId);
      clearTimeout(pending.timer);
      pending.resolve(message);
    };

    port.onMessage.addListener(onMessage);
    port.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message || "Native Messaging Host disconnected.";
      nativePort = null;
      for (const [requestId, pending] of pendingNativeRequests) {
        clearTimeout(pending.timer);
        pending.reject(new Error(error));
        pendingNativeRequests.delete(requestId);
      }
    });

    nativePort = port;
    resolve(port);
  }).finally(() => {
    connectPromise = null;
  });
  return connectPromise;
}

function isValidRequest(message) {
  if (!message || typeof message !== "object" || Array.isArray(message)) return false;
  if (message.type === "mapcode:health-check") {
    return Object.keys(message).length === 1;
  }
  const keys = Object.keys(message).sort();
  if (keys.join(",") !== "latitude,longitude,requestId,type" || message.type !== "mapcode:convert") return false;
  if (typeof message.requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(message.requestId)) return false;
  return Number.isFinite(message.latitude) && message.latitude >= -90 && message.latitude <= 90 &&
    Number.isFinite(message.longitude) && message.longitude >= -180 && message.longitude <= 180;
}

const ALLOWED_PWA_ORIGINS = new Map([
  ["https://ghub-howard29.github.io", "https://ghub-howard29.github.io/Travel-Companion/"],
  ["http://127.0.0.1:5173", "http://127.0.0.1:5173/Travel-Companion/"]
]);

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  const allowedPathPrefix = ALLOWED_PWA_ORIGINS.get(sender.origin);
  if (sender.id || !allowedPathPrefix ||
      typeof sender.url !== "string" ||
      !sender.url.startsWith(allowedPathPrefix)) {
    sendResponse({ type: "error", code: "ORIGIN_NOT_ALLOWED", message: "Travel-Companion origin is not allowed." });
    return false;
  }
  if (!isValidRequest(message)) {
    sendResponse({ type: "error", code: "INVALID_REQUEST", message: "Invalid MapCode request." });
    return false;
  }
  if (message.type === "mapcode:health-check") {
    connectNative().then(() => {
      sendResponse({ type: "health:ok" });
    }).catch((error) => {
      sendResponse({
        type: "health:error",
        code: "NATIVE_HOST_UNAVAILABLE",
        message: error?.message || "Native Messaging Host unavailable."
      });
    });
    return true;
  }

  const request = {
    type: "convert",
    requestId: message.requestId,
    latitude: message.latitude,
    longitude: message.longitude
  };

  connectNative().then((port) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingNativeRequests.delete(request.requestId);
      reject(new Error("MapCode conversion timed out."));
    }, MAX_PENDING_MS);
    pendingNativeRequests.set(request.requestId, { resolve, reject, timer });
    try {
      port.postMessage(request);
    } catch (error) {
      pendingNativeRequests.delete(request.requestId);
      clearTimeout(timer);
      reject(error);
    }
  })).then((result) => {
    if (result.type === "error") {
      sendResponse({ type: "error", code: result.error?.code || "MAPION_UNAVAILABLE", requestId: result.requestId || request.requestId, message: result.error?.message || "Mapion conversion failed." });
      return;
    }
    sendResponse(result);
  }).catch((error) => {
    sendResponse({ type: "error", code: "NATIVE_HOST_UNAVAILABLE", message: error?.message || "Native Messaging Host unavailable." });
  });

  return true;
});
