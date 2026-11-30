import { createObservedOpenMeteoFetcher } from "./index.ts";

Deno.test("Open-Meteo HTTP attempts emit correlated dispatch, response and failure logs", async () => {
  const originalFetch = globalThis.fetch;
  const originalInfo = console.info;
  const originalError = console.error;
  const originalDiagnosticsFlag = Deno.env.get("WEATHER_DIAGNOSTICS_ENABLED");
  const infoLogs: string[] = [];
  const errorLogs: string[] = [];
  const traceId = "6d6b3e7a-1f8c-4b5a-9c2d-8e7f6a5b4c3d";
  const requestUrl = "https://api.open-meteo.com/v1/forecast";
  try {
    console.info = (...args: unknown[]) => infoLogs.push(String(args[0]));
    console.error = (...args: unknown[]) => errorLogs.push(String(args[0]));
    Deno.env.set("WEATHER_DIAGNOSTICS_ENABLED", "true");
    const statuses = [503, 200];
    let attempt = 0;
    globalThis.fetch = async () => new Response("{}", { status: statuses[attempt++] });

    const observedFetch = createObservedOpenMeteoFetcher(traceId, "daily_forecast");
    const first = await observedFetch(requestUrl);
    const second = await observedFetch(requestUrl);
    if (first.status !== 503 || second.status !== 200) throw new Error("HTTP response passthrough failed");

    const parsedInfo = infoLogs.map((entry) => JSON.parse(entry));
    const dispatches = parsedInfo.filter((entry) => entry.event === "open_meteo_http_dispatched");
    const responses = parsedInfo.filter((entry) => entry.event === "open_meteo_http_response");
    if (dispatches.length !== 2 || responses.length !== 2) {
      throw new Error("each actual HTTP attempt must emit one dispatch and one response event");
    }
    if (dispatches[0].attempt !== 1 || dispatches[1].attempt !== 2 ||
      responses[0].attempt !== 1 || responses[1].attempt !== 2 ||
      responses[0].http_status !== 503 || responses[0].response_ok !== false ||
      responses[1].http_status !== 200 || responses[1].response_ok !== true) {
      throw new Error("HTTP status and response outcome were not recorded accurately");
    }
    for (const entry of [...dispatches, ...responses]) {
      if (entry.trace_id !== traceId || entry.correlation_id !== traceId || entry.stage !== "daily_forecast") {
        throw new Error("HTTP event correlation metadata is inconsistent");
      }
      if (typeof entry.duration_ms !== "number" && entry.event === "open_meteo_http_response") {
        throw new Error("HTTP response duration is missing");
      }
    }

    globalThis.fetch = async () => {
      throw new TypeError("SENSITIVE_ERROR_TEXT_MUST_NOT_BE_LOGGED");
    };
    try {
      await createObservedOpenMeteoFetcher(traceId, "interval_hourly")(requestUrl);
      throw new Error("network failure should be propagated");
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      if (error.message !== "SENSITIVE_ERROR_TEXT_MUST_NOT_BE_LOGGED") throw error;
    }
    const failure = JSON.parse(errorLogs[0] ?? "{}");
    if (failure.event !== "open_meteo_http_failed" || failure.trace_id !== traceId ||
      failure.correlation_id !== traceId || typeof failure.duration_ms !== "number") {
      throw new Error("network failure diagnostic is incomplete");
    }
    const allLogs = [...infoLogs, ...errorLogs].join("\n");
    if (allLogs.includes(requestUrl) || allLogs.includes("SENSITIVE_ERROR_TEXT_MUST_NOT_BE_LOGGED")) {
      throw new Error("provider URL or raw error message leaked into structured logs");
    }

    const logCountBeforeDisable = infoLogs.length + errorLogs.length;
    Deno.env.set("WEATHER_DIAGNOSTICS_ENABLED", "false");
    globalThis.fetch = async () => new Response("{}", { status: 200 });
    await createObservedOpenMeteoFetcher(traceId, "daily_forecast")(requestUrl);
    if (infoLogs.length + errorLogs.length !== logCountBeforeDisable) {
      throw new Error("WEATHER_DIAGNOSTICS_ENABLED=false did not disable temporary Edge diagnostics");
    }
  } finally {
    globalThis.fetch = originalFetch;
    console.info = originalInfo;
    console.error = originalError;
    if (originalDiagnosticsFlag === undefined) Deno.env.delete("WEATHER_DIAGNOSTICS_ENABLED");
    else Deno.env.set("WEATHER_DIAGNOSTICS_ENABLED", originalDiagnosticsFlag);
  }
});
