const SKIP_WAITING_MESSAGE = { type: "SKIP_WAITING" } as const;
const SKIP_WAITING_ACK = "SKIP_WAITING_ACK";

type ServiceWorkerMessageTarget = Pick<ServiceWorker, "postMessage">;

/**
 * Send the existing Workbox SKIP_WAITING message and wait briefly for the
 * Worker-side receipt acknowledgement. Handoff success still requires the
 * caller to verify activation and controller ownership separately.
 */
export const sendSkipWaitingWithAck = (
  worker: ServiceWorkerMessageTarget,
  timeoutMs = 3000,
): Promise<boolean> => {
  if (typeof MessageChannel === "undefined") {
    try {
      worker.postMessage(SKIP_WAITING_MESSAGE);
    } catch {
      // Lifecycle verification remains the source of truth when ACK is unavailable.
    }
    return Promise.resolve(false);
  }

  return new Promise<boolean>((resolve) => {
    const channel = new MessageChannel();
    let settled = false;
    const timeoutId = setTimeout(() => finish(false), timeoutMs);

    const finish = (acknowledged: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      channel.port1.onmessage = null;
      channel.port1.onmessageerror = null;
      channel.port1.close();
      resolve(acknowledged);
    };

    channel.port1.onmessage = (event: MessageEvent<{ type?: string }>) => {
      finish(event.data?.type === SKIP_WAITING_ACK);
    };
    channel.port1.onmessageerror = () => finish(false);

    try {
      worker.postMessage(SKIP_WAITING_MESSAGE, [channel.port2]);
    } catch {
      channel.port2.close();
      try {
        worker.postMessage(SKIP_WAITING_MESSAGE);
      } catch {
        // The caller will report the bounded handoff failure from lifecycle state.
      }
      finish(false);
    }
  });
};
