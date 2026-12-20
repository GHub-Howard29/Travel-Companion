import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1.0.14";
import {
  getRouteDiagnosticCorrelationId,
  recordRouteDiagnosticStage,
  recordRouteRequestReceived,
  requestRoute,
  hasTransitSegment,
  shouldUseTransitDaytimeFallback,
} from "./diagnostics.ts";

const validCorrelationId = "d20d9f5b-e06e-488a-8766-e899fd223809";

Deno.test("Route action log requires a valid diagnostic correlation and uses a fixed action enum", () => {
  const logs: string[] = [];
  const originalInfo = console.info;
  console.info = (...args: unknown[]) => logs.push(String(args[0]));
  try {
    assertEquals(getRouteDiagnosticCorrelationId({ action: "routeEstimate" }), null);
    assertEquals(getRouteDiagnosticCorrelationId({ diagnostic_correlation_id: "not-a-uuid" }), null);
    recordRouteRequestReceived({ action: "routeEstimate" }, null);
    assertEquals(logs.length, 0);

    const correlationId = getRouteDiagnosticCorrelationId({
      action: "routeEstimate",
      diagnostic_correlation_id: validCorrelationId,
    });
    assertEquals(correlationId, validCorrelationId);
    const edgeRequestId = "f0b37db7-7a26-42f0-a799-3a72b2e4a601";
    recordRouteRequestReceived({ action: "routeEstimate" }, correlationId, edgeRequestId);
    recordRouteRequestReceived({ action: "placeCoordinates" }, correlationId, edgeRequestId);
    recordRouteRequestReceived({ action: "unexpected-secret-value" }, correlationId, edgeRequestId);

    assertEquals(logs.length, 3);
    const known = JSON.parse(logs[0]);
    const coordinates = JSON.parse(logs[1]);
    const unknown = JSON.parse(logs[2]);
    assertEquals(known.event, "diagnostic_route_request_received");
    assertEquals(known.correlationId, validCorrelationId);
    assertEquals(known.edgeRequestId, edgeRequestId);
    assertEquals(known.action, "routeEstimate");
    assertEquals(coordinates.action, "placeCoordinates");
    assertEquals(unknown.action, "unknown");
    assertEquals(Object.keys(known).sort(), ["action", "correlationId", "domain", "edgeRequestId", "event", "schemaVersion"]);
  } finally {
    console.info = originalInfo;
  }
});

Deno.test("Route Provider success emits correlated start/completion with a unique providerAttemptId", async () => {
  const logs: string[] = [];
  const originalInfo = console.info;
  const originalFetch = globalThis.fetch;
  console.info = (...args: unknown[]) => logs.push(String(args[0]));
  globalThis.fetch = async () => new Response(JSON.stringify({
    routes: [{ duration: "600s", distanceMeters: 1200 }],
  }), { status: 200 });
  try {
    const route = await requestRoute("test-key", {
      origin: { placeId: "origin" },
      destination: { placeId: "destination" },
      mode: "drive",
    }, { correlationId: validCorrelationId, edgeRequestId: "f0b37db7-7a26-42f0-a799-3a72b2e4a601", attemptIndex: 1 });
    assertEquals(route?.duration, "600s");
    assertEquals(logs.length, 2);
    const started = JSON.parse(logs[0]);
    const completed = JSON.parse(logs[1]);
    assertEquals(started.event, "diagnostic_route_provider_attempt_started");
    assertEquals(completed.event, "diagnostic_route_provider_attempt_completed");
    assertEquals(started.correlationId, validCorrelationId);
    assertEquals(completed.correlationId, validCorrelationId);
    assertEquals(started.edgeRequestId, "f0b37db7-7a26-42f0-a799-3a72b2e4a601");
    assertEquals(completed.edgeRequestId, started.edgeRequestId);
    assertEquals(started.providerAttemptId, completed.providerAttemptId);
    assertMatch(started.providerAttemptId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assertEquals(started.attemptIndex, 1);
    assertEquals(started.attemptPurpose, "primary");
    assertEquals(started.departureTime, undefined);
    assertEquals(completed.resultPresent, true);
    assertEquals(completed.resultKind, "route_found");
    assertEquals(Object.keys(completed).sort(), ["attemptIndex", "correlationId", "domain", "durationMs", "edgeRequestId", "event", "httpStatus", "mode", "providerAttemptId", "resultKind", "resultPresent", "schemaVersion"].sort());
  } finally {
    console.info = originalInfo;
    globalThis.fetch = originalFetch;
  }
});

Deno.test("Transit Provider diagnostics record the exact outbound departure timestamp without place IDs", async () => {
  const logs: string[] = [];
  const originalInfo = console.info;
  const originalFetch = globalThis.fetch;
  const requestBodies: string[] = [];
  console.info = (...args: unknown[]) => logs.push(String(args[0]));
  globalThis.fetch = async (_input, init) => {
    requestBodies.push(String(init?.body));
    return Response.json({ routes: [] });
  };
  try {
    await requestRoute("test-key", {
      origin: { placeId: "private-origin-id" },
      destination: { placeId: "private-destination-id" },
      mode: "transit",
      departureTime: "2026-12-11T23:30:00.000Z",
    }, {
      correlationId: validCorrelationId,
      attemptIndex: 1,
      attemptPurpose: "primary",
    });
    const outboundBody = JSON.parse(requestBodies[0]);
    assertEquals(outboundBody.departureTime, "2026-12-11T23:30:00.000Z");
    const started = JSON.parse(logs[0]);
    assertEquals(started.departureTime, outboundBody.departureTime);
    assertEquals(started.attemptPurpose, "primary");
    assertEquals(logs.some((entry) => entry.includes("private-origin-id") || entry.includes("private-destination-id")), false);
  } finally {
    console.info = originalInfo;
    globalThis.fetch = originalFetch;
  }
});

Deno.test("Route Provider fallback attempts have distinct IDs and retain the same correlation", async () => {
  const logs: string[] = [];
  const originalInfo = console.info;
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  console.info = (...args: unknown[]) => logs.push(String(args[0]));
  globalThis.fetch = async () => {
    fetchCount += 1;
    return fetchCount === 1
      ? new Response("{}", { status: 503 })
      : new Response(JSON.stringify({ routes: [{ duration: "900s", distanceMeters: 2000 }] }), { status: 200 });
  };
  try {
    const input = {
      origin: { placeId: "origin" },
      destination: { placeId: "destination" },
      mode: "transit",
    };
    const first = await requestRoute("test-key", input, { correlationId: validCorrelationId, attemptIndex: 1 });
    const second = first ?? await requestRoute("test-key", input, { correlationId: validCorrelationId, attemptIndex: 2 });
    assertEquals(second?.duration, "900s");
    assertEquals(fetchCount, 2);
    const events = logs.map((entry) => JSON.parse(entry));
    const starts = events.filter((event) => event.event === "diagnostic_route_provider_attempt_started");
    const completions = events.filter((event) => event.event === "diagnostic_route_provider_attempt_completed");
    assertEquals(starts.length, 2);
    assertEquals(completions.length, 2);
    assertEquals(starts.map((event) => event.attemptIndex), [1, 2]);
    assertEquals(starts[0].correlationId, validCorrelationId);
    assertEquals(starts[1].correlationId, validCorrelationId);
    assert(starts[0].providerAttemptId !== starts[1].providerAttemptId);
    assertEquals(completions[0].httpStatus, 503);
    assertEquals(completions[0].resultPresent, false);
    assertEquals(completions[1].httpStatus, 200);
    assertEquals(completions[1].resultPresent, true);
  } finally {
    console.info = originalInfo;
    globalThis.fetch = originalFetch;
  }
});

Deno.test("Route Provider diagnostics are silent without an active diagnostic context", async () => {
  const logs: string[] = [];
  const originalInfo = console.info;
  const originalFetch = globalThis.fetch;
  console.info = (...args: unknown[]) => logs.push(String(args[0]));
  globalThis.fetch = async () => new Response(JSON.stringify({ routes: [] }), { status: 200 });
  try {
    await requestRoute("test-key", {
      origin: { placeId: "origin" },
      destination: { placeId: "destination" },
      mode: "drive",
    });
    assertEquals(logs.length, 0);
  } finally {
    console.info = originalInfo;
    globalThis.fetch = originalFetch;
  }
});

Deno.test("Route Provider reports outcome to fallback logic even when diagnostics are disabled", async () => {
  const logs: string[] = [];
  const outcomes: string[] = [];
  const originalInfo = console.info;
  const originalFetch = globalThis.fetch;
  console.info = (...args: unknown[]) => logs.push(String(args[0]));
  globalThis.fetch = async () => Response.json({ routes: null });
  try {
    await requestRoute("test-key", {
      origin: { placeId: "origin" },
      destination: { placeId: "destination" },
      mode: "transit",
    }, {
      attemptIndex: 1,
      onResultKind: (kind) => outcomes.push(kind),
    });
    assertEquals(outcomes, ["no_route"]);
    assertEquals(logs.length, 0);
  } finally {
    console.info = originalInfo;
    globalThis.fetch = originalFetch;
  }
});

Deno.test("Route Provider distinguishes no-route, malformed and parse-error results", async () => {
  const logs: string[] = [];
  const originalInfo = console.info;
  const originalFetch = globalThis.fetch;
  let response: Response;
  console.info = (...args: unknown[]) => logs.push(String(args[0]));
  globalThis.fetch = async () => response;
  const input = {
    origin: { placeId: "origin" },
    destination: { placeId: "destination" },
    mode: "drive" as const,
  };
  try {
    for (const [attemptIndex, payload] of [
      [1, {}],
      [2, { fallbackInfo: {} }],
      [3, { routes: [] }],
      [4, { routes: null }],
    ] as const) {
      response = Response.json(payload);
      assertEquals(await requestRoute("test-key", input, { correlationId: validCorrelationId, attemptIndex }), null);
      assertEquals(JSON.parse(logs.at(-1)!).resultKind, "no_route");
    }

    for (const [attemptIndex, payload] of [
      [5, { routes: "invalid" }],
      [6, { routes: ["invalid-route"] }],
      [7, []],
    ] as const) {
      response = Response.json(payload);
      assertEquals(await requestRoute("test-key", input, { correlationId: validCorrelationId, attemptIndex }), null);
      assertEquals(JSON.parse(logs.at(-1)!).resultKind, "malformed");
    }

    response = new Response("not-json", { status: 200 });
    let parseError = false;
    try {
      await requestRoute("test-key", input, { correlationId: validCorrelationId, attemptIndex: 8 });
    } catch (error) {
      parseError = error instanceof Error && error.message === "ROUTE_PROVIDER_PARSE_FAILED";
    }
    assert(parseError);
    assertEquals(JSON.parse(logs.at(-1)!).resultKind, "parse_error");
    const parseOutcomes: string[] = [];
    response = new Response("not-json", { status: 200 });
    try {
      await requestRoute("test-key", input, {
        correlationId: validCorrelationId,
        attemptIndex: 9,
        onResultKind: (kind) => parseOutcomes.push(kind),
      });
    } catch {
      // The caller receives the parse failure; diagnostics retain its explicit category.
    }
    assertEquals(parseOutcomes, ["parse_error"]);
  } finally {
    console.info = originalInfo;
    globalThis.fetch = originalFetch;
  }
});

Deno.test("Transit routes require an actual transit segment, not a walk-only route", () => {
  assertEquals(hasTransitSegment({
    legs: [{ steps: [{ transitDetails: { transitLine: { vehicle: { type: "BUS" } } } }] }],
  }), true);
  assertEquals(hasTransitSegment({
    legs: [{ steps: [{ distanceMeters: 800, staticDuration: "600s" }] }],
  }), false);
  assertEquals(hasTransitSegment({ legs: [] }), false);
});

Deno.test("Transit daytime fallback retries only no-route outcomes, not provider failures", () => {
  assertEquals(shouldUseTransitDaytimeFallback("no_route"), true);
  assertEquals(shouldUseTransitDaytimeFallback("no_transit_segment"), true);
  for (const resultKind of [
    "provider_auth_or_quota",
    "provider_unavailable",
    "route_request_invalid",
    "provider_request_error",
    "timeout",
    "network_error",
    "parse_error",
    "malformed",
    null,
  ] as const) {
    assertEquals(shouldUseTransitDaytimeFallback(resultKind), false);
  }
});

Deno.test("Route Provider classifies upstream HTTP failures for non-blocking estimate handling", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { status: 503 });
  try {
    for (const [status, expected] of [
      [403, "provider_auth_or_quota"],
      [429, "provider_auth_or_quota"],
      [503, "provider_unavailable"],
      [400, "route_request_invalid"],
      [404, "provider_request_error"],
    ] as const) {
      globalThis.fetch = async () => new Response("{}", { status });
      const outcomes: string[] = [];
      await requestRoute("test-key", {
        origin: { placeId: "origin" },
        destination: { placeId: "destination" },
        mode: "transit",
      }, {
        correlationId: validCorrelationId,
        attemptIndex: status,
        onResultKind: (kind) => outcomes.push(kind),
      });
      assertEquals(outcomes, [expected]);
    }
    for (const [failure, expected] of [
      [new Error("network down"), "network_error"],
      [new DOMException("request timed out", "TimeoutError"), "timeout"],
    ] as const) {
      globalThis.fetch = async () => { throw failure; };
      const outcomes: string[] = [];
      await requestRoute("test-key", {
        origin: { placeId: "origin" },
        destination: { placeId: "destination" },
        mode: "transit",
      }, {
        correlationId: validCorrelationId,
        attemptIndex: 10,
        onResultKind: (kind) => outcomes.push(kind),
      });
      assertEquals(outcomes, [expected]);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("Route stage events correlate cache, reservation, quota, provider and store stages", () => {
  const logs: string[] = [];
  const originalInfo = console.info;
  console.info = (...args: unknown[]) => logs.push(String(args[0]));
  try {
    recordRouteDiagnosticStage(null, null, "cache_lookup", { cacheHit: true });
    recordRouteDiagnosticStage(validCorrelationId, "f0b37db7-7a26-42f0-a799-3a72b2e4a601", "cache_lookup", {
      cacheHit: false,
      cacheRowPresent: false,
      durationMs: 4,
    });
    recordRouteDiagnosticStage(validCorrelationId, "f0b37db7-7a26-42f0-a799-3a72b2e4a601", "reservation_claim", {
      reservationAcquired: true,
      attemptIndex: 1,
    });
    recordRouteDiagnosticStage(validCorrelationId, "f0b37db7-7a26-42f0-a799-3a72b2e4a601", "query_slot", { querySlotGranted: true });
    recordRouteDiagnosticStage(validCorrelationId, "f0b37db7-7a26-42f0-a799-3a72b2e4a601", "provider_result", {
      resultPresent: true,
      resultKind: "route_found",
    });
    recordRouteDiagnosticStage(validCorrelationId, "f0b37db7-7a26-42f0-a799-3a72b2e4a601", "cache_store", { storeSucceeded: true });
    const events = logs.map((entry) => JSON.parse(entry));
    assertEquals(events.length, 5);
    assertEquals(events.map((event) => event.stage), ["cache_lookup", "reservation_claim", "query_slot", "provider_result", "cache_store"]);
    assert(events.every((event) => event.correlationId === validCorrelationId));
    assert(events.every((event) => event.edgeRequestId === "f0b37db7-7a26-42f0-a799-3a72b2e4a601"));
  } finally {
    console.info = originalInfo;
  }
});
