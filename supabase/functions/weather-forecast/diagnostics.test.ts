import { createObservedOpenMeteoFetcher, handleRequest } from "./index.ts";

Deno.test("Weather handler gates diagnostic-only logs on a valid frontend correlation and diagnostics flag", async () => {
  const originalInfo = console.info;
  const originalError = console.error;
  const originalFetch = globalThis.fetch;
  const originalEnv = {
    supabaseUrl: Deno.env.get("SUPABASE_URL"),
    anonKey: Deno.env.get("SUPABASE_ANON_KEY"),
    publishableKey: Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),
    serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    secretKey: Deno.env.get("SUPABASE_SECRET_KEY"),
    cronSecret: Deno.env.get("WEATHER_CRON_SECRET"),
    diagnosticsEnabled: Deno.env.get("WEATHER_DIAGNOSTICS_ENABLED"),
  };
  const infoLogs: string[] = [];
  const errorLogs: string[] = [];
  const correlationId = "6d6b3e7a-1f8c-4b5a-9c2d-8e7f6a5b4c3d";
  const restoreEnv = (name: string, value: string | undefined) => {
    if (value === undefined) Deno.env.delete(name);
    else Deno.env.set(name, value);
  };

  try {
    console.info = (...args: unknown[]) => infoLogs.push(String(args[0]));
    console.error = (...args: unknown[]) => errorLogs.push(String(args[0]));
    Deno.env.set("SUPABASE_URL", "https://weather-diagnostics-test.supabase.co");
    Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    Deno.env.set("WEATHER_DIAGNOSTICS_ENABLED", "true");
    Deno.env.delete("SUPABASE_PUBLISHABLE_KEY");
    Deno.env.delete("SUPABASE_SECRET_KEY");
    Deno.env.delete("WEATHER_CRON_SECRET");

    const requestFor = (body: Record<string, unknown>, authorization = "Bearer test-user") =>
      new Request("https://weather-diagnostics-test.supabase.co/functions/v1/weather-forecast", {
        method: "POST",
        headers: { authorization, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const emptyBatch = { trip_id: "test-trip", items: [] };
    const runRequest = async (body: Record<string, unknown>) => {
      const response = await handleRequest(requestFor(body));
      return { response, payload: await response.json() as Record<string, unknown> };
    };

    // A mocked Supabase REST boundary keeps this handler contract test isolated from external services.
    globalThis.fetch = async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("/rest/v1/trips?")) {
        return Response.json({ id: "test-trip", departure_date: "2026-12-02", content: { daysData: {} } });
      }
      throw new Error("Unexpected external request in empty-batch handler test");
    };

    const noCorrelation = await runRequest(emptyBatch);
    if (noCorrelation.response.status !== 200 || !Array.isArray(noCorrelation.payload.results)) {
      throw new Error("missing correlation changed the normal Weather response");
    }
    if ("correlation_id" in noCorrelation.payload) {
      throw new Error("missing frontend correlation must not be replaced in the response");
    }
    if (infoLogs.length !== 0) {
      throw new Error("missing frontend correlation emitted diagnostic-only success/cache/request logs");
    }
    if (errorLogs.length !== 0) {
      throw new Error("normal empty-batch request unexpectedly emitted error logs");
    }

    const validCorrelation = await runRequest({ ...emptyBatch, correlation_id: correlationId });
    if (validCorrelation.response.status !== 200 || validCorrelation.payload.correlation_id !== correlationId) {
      throw new Error("valid frontend correlation was not preserved in the response");
    }
    const validLogs = infoLogs.map((entry) => JSON.parse(entry));
    if (validLogs.length !== 1 || validLogs[0].event !== "weather_request_received" ||
      validLogs[0].trace_id !== correlationId || validLogs[0].correlation_id !== correlationId) {
      throw new Error("valid frontend correlation did not enable a consistently correlated diagnostic log");
    }

    infoLogs.length = 0;
    const invalidCorrelation = await runRequest({ ...emptyBatch, correlation_id: "not-a-uuid" });
    if (invalidCorrelation.response.status !== 200 || "correlation_id" in invalidCorrelation.payload) {
      throw new Error("invalid correlation changed the normal Weather response contract");
    }
    if (infoLogs.length !== 0) {
      throw new Error("invalid frontend correlation emitted diagnostic-only logs");
    }

    infoLogs.length = 0;
    Deno.env.set("WEATHER_DIAGNOSTICS_ENABLED", "false");
    const disabledFlag = await runRequest({ ...emptyBatch, correlation_id: correlationId });
    if (disabledFlag.response.status !== 200 || disabledFlag.payload.correlation_id !== correlationId) {
      throw new Error("disabling diagnostics changed the Weather business response");
    }
    if (infoLogs.length !== 0) {
      throw new Error("WEATHER_DIAGNOSTICS_ENABLED=false did not suppress diagnostic-only logs");
    }

    // Existing non-diagnostic error logs stay enabled and do not claim frontend correlation.
    infoLogs.length = 0;
    Deno.env.set("WEATHER_DIAGNOSTICS_ENABLED", "true");
    Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    Deno.env.delete("SUPABASE_SECRET_KEY");
    const errorResponse = await handleRequest(requestFor(emptyBatch));
    if (errorResponse.status !== 500) throw new Error("existing error path response changed unexpectedly");
    const capturedErrorLogs: string[] = [...infoLogs, ...errorLogs];
    if (capturedErrorLogs.length !== 1 || !capturedErrorLogs[0].includes('"event":"environment_variable_missing"')) {
      throw new Error(`existing invocation error log was not retained: ${JSON.stringify(capturedErrorLogs)}`);
    }
    const parsedInvocationError = JSON.parse(capturedErrorLogs[0]);
    if (parsedInvocationError.trace_id === correlationId || "correlation_id" in parsedInvocationError) {
      throw new Error("error log must use a separate invocation ID and omit frontend correlation when absent");
    }
    if (infoLogs.length !== 1) throw new Error("existing error event logging channel unexpectedly changed");

    // Cron processes an eligible daily target without a frontend Session.
    // A valid cache fixture exercises its diagnostic-only cache events without provider or RPC calls.
    infoLogs.length = 0;
    errorLogs.length = 0;
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    Deno.env.set("WEATHER_CRON_SECRET", "test-cron-secret");
    const cronTrip = {
      id: "cron-trip",
      departure_date: "2026-12-03",
      content: {
        daysData: {
          "1": [{ id: "cron-card", type: "scenic", place: { placeId: "cron-place" }, title: "Cron test" }],
        },
      },
    };
    const cachedForecast = {
      fetched_at: new Date().toISOString(),
      last_refresh_attempt_at: new Date().toISOString(),
      last_refresh_failed_at: null,
      timezone: "Asia/Taipei",
      latitude: 25.03,
      longitude: 121.56,
      weather_code: 1,
      temperature_2m_max: 24,
      temperature_2m_min: 18,
      precipitation_probability_max: 10,
      source_url: "https://open-meteo.com/en/docs",
    };
    globalThis.fetch = async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("/rest/v1/trips?")) {
        return Response.json(url.includes("limit=500") ? [cronTrip] : cronTrip);
      }
      if (url.includes("/rest/v1/weather_daily_forecasts?")) return Response.json(cachedForecast);
      if (url.includes("/rest/v1/weather_place_coordinates?")) {
        return Response.json({
          latitude: 25.03,
          longitude: 121.56,
          status: "valid",
          expires_at: new Date(Date.now() + 86400000).toISOString(),
        });
      }
      throw new Error("Unexpected external request in populated-cron handler test");
    };
    const cronRequest = new Request("https://weather-diagnostics-test.supabase.co/functions/v1/weather-forecast", {
      method: "POST",
      headers: { "x-weather-cron-secret": "test-cron-secret", "content-type": "application/json" },
      body: "{}",
    });
    const cronResponse = await handleRequest(cronRequest);
    const cronPayload = await cronResponse.json() as Record<string, unknown>;
    if (cronResponse.status !== 200 || !Array.isArray(cronPayload.results)) {
      throw new Error("Cron response behavior changed unexpectedly");
    }
    if (infoLogs.length !== 0 || errorLogs.length !== 0) {
      throw new Error("Cron without frontend Session emitted custom diagnostic logs");
    }
  } finally {
    console.info = originalInfo;
    console.error = originalError;
    globalThis.fetch = originalFetch;
    restoreEnv("SUPABASE_URL", originalEnv.supabaseUrl);
    restoreEnv("SUPABASE_ANON_KEY", originalEnv.anonKey);
    restoreEnv("SUPABASE_PUBLISHABLE_KEY", originalEnv.publishableKey);
    restoreEnv("SUPABASE_SERVICE_ROLE_KEY", originalEnv.serviceRoleKey);
    restoreEnv("SUPABASE_SECRET_KEY", originalEnv.secretKey);
    restoreEnv("WEATHER_CRON_SECRET", originalEnv.cronSecret);
    restoreEnv("WEATHER_DIAGNOSTICS_ENABLED", originalEnv.diagnosticsEnabled);
  }
});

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

    const observedFetch = createObservedOpenMeteoFetcher(traceId, "daily_forecast", traceId);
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
      await createObservedOpenMeteoFetcher(traceId, "interval_hourly", traceId)(requestUrl);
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
    await createObservedOpenMeteoFetcher(traceId, "daily_forecast", traceId)(requestUrl);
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

Deno.test("Weather per-target diagnostics echo target refs and correlate validation, cache decision and results", async () => {
  const originalFetch = globalThis.fetch;
  const originalInfo = console.info;
  const originalError = console.error;
  const originalEnv = {
    url: Deno.env.get("SUPABASE_URL"),
    anon: Deno.env.get("SUPABASE_ANON_KEY"),
    service: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    diagnostics: Deno.env.get("WEATHER_DIAGNOSTICS_ENABLED"),
    cron: Deno.env.get("WEATHER_CRON_SECRET"),
  };
  const logs: string[] = [];
  const correlationId = "6d6b3e7a-1f8c-4b5a-9c2d-8e7f6a5b4c3d";
  const edgeRequestId = "5d6b3e7a-1f8c-4b5a-9c2d-8e7f6a5b4c3d";
  const validTargetRef = "f0b37db7-7a26-42f0-a799-3a72b2e4a601";
  const invalidTargetRef = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
  const trip = {
    id: "trip-private-id",
    departure_date: "2026-12-03",
    content: {
      daysData: {
        "1": [{
          id: "card-private-id",
          place: { placeId: "place-private-id" },
          title: "Private test title",
          showWeather: true,
        }],
      },
    },
  };
  const cachedForecast = {
    fetched_at: new Date().toISOString(),
    last_refresh_attempt_at: new Date().toISOString(),
    last_refresh_failed_at: null,
    timezone: "Asia/Taipei",
    latitude: 25.03,
    longitude: 121.56,
    weather_code: 1,
    temperature_2m_max: 24,
    temperature_2m_min: 18,
    precipitation_probability_max: 10,
    source_url: "https://open-meteo.com/en/docs",
  };
  const restoreEnv = (name: string, value: string | undefined) => {
    if (value === undefined) Deno.env.delete(name);
    else Deno.env.set(name, value);
  };
  try {
    console.info = (...args: unknown[]) => logs.push(String(args[0]));
    console.error = (...args: unknown[]) => logs.push(String(args[0]));
    Deno.env.set("SUPABASE_URL", "https://weather-diagnostics-test.supabase.co");
    Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    Deno.env.set("WEATHER_DIAGNOSTICS_ENABLED", "true");
    Deno.env.delete("WEATHER_CRON_SECRET");
    globalThis.fetch = async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("/rest/v1/trips?")) return Response.json(trip);
      if (url.includes("/rest/v1/weather_daily_forecasts?")) return Response.json(cachedForecast);
      if (url.includes("/rest/v1/weather_place_coordinates?")) return Response.json({
        latitude: 25.03,
        longitude: 121.56,
        status: "valid",
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      });
      if (url.includes("/rpc/tc_weather_mark_scheduled_refresh")) return Response.json(true);
      throw new Error("Unexpected request in isolated per-target diagnostics test");
    };
    const request = new Request("https://weather-diagnostics-test.supabase.co/functions/v1/weather-forecast", {
      method: "POST",
      headers: { authorization: "Bearer test-user", "content-type": "application/json" },
      body: JSON.stringify({
        trip_id: trip.id,
        correlation_id: correlationId,
        edge_request_id: edgeRequestId,
        items: [
          {
            card_id: "card-private-id",
            place_id: "place-private-id",
            day_number: 1,
            forecast_date: "2026-12-03",
            arrival_time: "",
            departure_time: "",
            diagnostic_target_ref: validTargetRef,
          },
          {
            card_id: "card-private-id",
            place_id: "place-private-id",
            day_number: 1,
            forecast_date: "2026-12-03",
            arrival_time: "08:00",
            departure_time: "10:00",
            diagnostic_target_ref: invalidTargetRef,
          },
        ],
      }),
    });
    const response = await handleRequest(request);
    const payload = await response.json() as { correlation_id?: string; edge_request_id?: string; results?: Array<Record<string, unknown>> };
    if (response.status !== 200 || payload.correlation_id !== correlationId || payload.edge_request_id !== edgeRequestId || payload.results?.length !== 2) {
      throw new Error("per-target diagnostics changed the Weather response contract");
    }
    const validResult = payload.results.find((item) => item.diagnostic_target_ref === validTargetRef);
    const invalidResult = payload.results.find((item) => item.diagnostic_target_ref === invalidTargetRef);
    if (validResult?.status !== "fresh" || invalidResult?.status !== "unavailable") {
      throw new Error(`valid and rejected target results were not independently returned: ${JSON.stringify(payload.results)}; logs=${logs.join("|")}`);
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(validResult.provider_group_ref))) {
      throw new Error("valid target response omitted its opaque provider group ref");
    }
    const events = logs.map((entry) => JSON.parse(entry));
    const ingress = events.find((event) => event.event === "weather_request_received");
    const validation = events.filter((event) => event.event === "weather_target_validation_result");
    const decisions = events.filter((event) => event.event === "daily_cache_decision");
    const emitted = events.filter((event) => event.event === "weather_target_result_emitted");
    if (validation.length !== 2 || emitted.length !== 2 || decisions.length !== 1) {
      throw new Error("per-target validation, cache decision or result evidence is incomplete");
    }
    const accepted = validation.find((event) => event.diagnostic_target_ref === validTargetRef);
    const rejected = validation.find((event) => event.diagnostic_target_ref === invalidTargetRef);
    if (accepted?.validation_result !== "accepted" || rejected?.validation_result !== "rejected") {
      throw new Error("per-target validation outcomes do not match the request");
    }
    if (ingress?.edge_request_id !== edgeRequestId ||
      validation.some((event) => event.edge_request_id !== edgeRequestId) ||
      emitted.some((event) => event.edge_request_id !== edgeRequestId)) {
      throw new Error("Edge ingress, per-target structured logs and response events must share one edgeRequestId");
    }
    if (decisions[0].correlation_id !== correlationId ||
      decisions[0].diagnostic_target_ref !== validTargetRef ||
      decisions[0].provider_group_ref !== validResult.provider_group_ref) {
      throw new Error("cache decision lost target or provider-group correlation");
    }
    if (emitted.some((event) => event.correlation_id !== correlationId) ||
      !emitted.some((event) => event.diagnostic_target_ref === validTargetRef) ||
      !emitted.some((event) => event.diagnostic_target_ref === invalidTargetRef)) {
      throw new Error("Edge response result events did not retain per-target correlation");
    }
    const serializedLogs = logs.join("\n");
    if (serializedLogs.includes("card-private-id") || serializedLogs.includes("place-private-id") ||
      serializedLogs.includes("Private test title")) {
      throw new Error("per-target diagnostics leaked card, place or title data");
    }
  } finally {
    globalThis.fetch = originalFetch;
    console.info = originalInfo;
    console.error = originalError;
    restoreEnv("SUPABASE_URL", originalEnv.url);
    restoreEnv("SUPABASE_ANON_KEY", originalEnv.anon);
    restoreEnv("SUPABASE_SERVICE_ROLE_KEY", originalEnv.service);
    restoreEnv("WEATHER_DIAGNOSTICS_ENABLED", originalEnv.diagnostics);
    restoreEnv("WEATHER_CRON_SECRET", originalEnv.cron);
  }
});

Deno.test("Weather target validation diagnostics distinguish snapshot subreasons without extra Trip reads", async () => {
  const originalFetch = globalThis.fetch;
  const originalInfo = console.info;
  const originalError = console.error;
  const originalEnv = {
    url: Deno.env.get("SUPABASE_URL"), anon: Deno.env.get("SUPABASE_ANON_KEY"),
    service: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), diagnostics: Deno.env.get("WEATHER_DIAGNOSTICS_ENABLED"),
  };
  const logs: string[] = [];
  const correlationId = "6d6b3e7a-1f8c-4b5a-9c2d-8e7f6a5b4c3d";
  const trip = {
    id: "trip-private-id", departure_date: "2026-12-03",
    content: { daysData: { "1": [
      { id: "invalid-data", showWeather: "true", place: { placeId: "place-invalid" } },
      { id: "show-false", showWeather: false, place: { placeId: "place-false" } },
      { id: "place-missing", showWeather: true },
      { id: "place-mismatch", showWeather: true, place: { placeId: "actual-place" } },
      { id: "date-mismatch", showWeather: true, place: { placeId: "place-date" } },
      { id: "time-mismatch", showWeather: true, place: { placeId: "place-time" } },
      { id: "valid-card", showWeather: true, place: { placeId: "place-valid" } },
    ] } },
  };
  const cachedForecast = {
    fetched_at: new Date().toISOString(), last_refresh_attempt_at: new Date().toISOString(), last_refresh_failed_at: null,
    timezone: "Asia/Taipei", latitude: 25.03, longitude: 121.56, weather_code: 1,
    temperature_2m_max: 24, temperature_2m_min: 18, precipitation_probability_max: 10,
    source_url: "https://open-meteo.com/en/docs",
  };
  let tripReads = 0;
  const restoreEnv = (name: string, value: string | undefined) => value === undefined ? Deno.env.delete(name) : Deno.env.set(name, value);
  try {
    console.info = (...args: unknown[]) => logs.push(String(args[0]));
    console.error = (...args: unknown[]) => logs.push(String(args[0]));
    Deno.env.set("SUPABASE_URL", "https://weather-diagnostics-test.supabase.co");
    Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    Deno.env.set("WEATHER_DIAGNOSTICS_ENABLED", "true");
    globalThis.fetch = async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("/rest/v1/trips?")) { tripReads += 1; return Response.json(trip); }
      if (url.includes("/rest/v1/weather_daily_forecasts?")) return Response.json(cachedForecast);
      if (url.includes("/rest/v1/weather_place_coordinates?")) return Response.json({
        latitude: 25.03, longitude: 121.56, status: "valid", expires_at: new Date(Date.now() + 86400000).toISOString(),
      });
      if (url.includes("/rpc/tc_weather_mark_scheduled_refresh")) return Response.json(true);
      throw new Error(`Unexpected request in validation subreason test: ${url}`);
    };
    const item = (cardId: string, placeId: string, dayNumber = 1, forecastDate = "2026-12-03", arrivalTime = "", departureTime = "") => ({
      card_id: cardId, place_id: placeId, day_number: dayNumber, forecast_date: forecastDate,
      arrival_time: arrivalTime, departure_time: departureTime,
      diagnostic_target_ref: crypto.randomUUID(),
    });
    const request = new Request("https://weather-diagnostics-test.supabase.co/functions/v1/weather-forecast", {
      method: "POST", headers: { authorization: "Bearer test-user", "content-type": "application/json" },
      body: JSON.stringify({
        trip_id: trip.id, correlation_id: correlationId,
        items: [
          item("day-missing", "place-day", 2, "2026-12-04"),
          item("card-missing", "place-card"),
          item("invalid-data", "place-invalid"),
          item("show-false", "place-false"),
          item("place-missing", "place-missing"),
          item("place-mismatch", "place-expected"),
          item("date-mismatch", "place-date", 1, "2026-12-04"),
          item("time-mismatch", "place-time", 1, "2026-12-03", "08:00", "10:00"),
          item("valid-card", "place-valid"),
        ],
      }),
    });
    const response = await handleRequest(request);
    const payload = await response.json() as { results?: Array<Record<string, unknown>> };
    if (response.status !== 200 || payload.results?.length !== 9) throw new Error("validation reason diagnostics changed response contract");
    if (tripReads !== 1) throw new Error(`validation subreasons added Trip reads: ${tripReads}`);
    const validationEvents = logs.map((entry) => JSON.parse(entry)).filter((event) => event.event === "weather_target_validation_result");
    const expectedReasons: Record<string, string> = {
      "day-missing": "day_missing", "card-missing": "card_missing", "invalid-data": "invalid_card_data",
      "show-false": "show_weather_false", "place-missing": "place_missing", "place-mismatch": "place_mismatch",
      "date-mismatch": "forecast_date_mismatch", "time-mismatch": "time_snapshot_mismatch",
    };
    for (const reason of Object.values(expectedReasons)) {
      const event = validationEvents.find((candidate) => candidate.validation_reason === reason);
      if (!event || event.validation_result !== "rejected") throw new Error(`missing validation subreason ${reason}`);
    }
    if (!validationEvents.some((event) => event.validation_result === "accepted")) throw new Error("valid snapshot was not accepted");
    const resultById = new Map(payload.results.map((result) => [result.request_id, result]));
    if (resultById.get("valid-card")?.status !== "fresh" ||
      [...Object.keys(expectedReasons)].some((cardId) => resultById.get(cardId)?.status !== "unavailable")) {
      throw new Error("validation subreason changed accepted/rejected business results");
    }
    const serializedLogs = logs.join("\n");
    if (serializedLogs.includes("trip-private-id") || serializedLogs.includes("place-expected") || serializedLogs.includes("invalid-data")) {
      throw new Error("validation subreason logs leaked raw IDs or card data");
    }
  } finally {
    globalThis.fetch = originalFetch; console.info = originalInfo; console.error = originalError;
    restoreEnv("SUPABASE_URL", originalEnv.url); restoreEnv("SUPABASE_ANON_KEY", originalEnv.anon);
    restoreEnv("SUPABASE_SERVICE_ROLE_KEY", originalEnv.service); restoreEnv("WEATHER_DIAGNOSTICS_ENABLED", originalEnv.diagnostics);
  }
});
