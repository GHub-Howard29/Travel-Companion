import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1.0.14";
import {
  getRouteDiagnosticCorrelationId,
  recordRouteRequestReceived,
  requestRoute,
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
    recordRouteRequestReceived({ action: "routeEstimate" }, correlationId);
    recordRouteRequestReceived({ action: "unexpected-secret-value" }, correlationId);

    assertEquals(logs.length, 2);
    const known = JSON.parse(logs[0]);
    const unknown = JSON.parse(logs[1]);
    assertEquals(known.event, "diagnostic_route_request_received");
    assertEquals(known.correlationId, validCorrelationId);
    assertEquals(known.action, "routeEstimate");
    assertEquals(unknown.action, "unknown");
    assertEquals(Object.keys(known).sort(), ["action", "correlationId", "domain", "event", "schemaVersion"]);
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
    }, { correlationId: validCorrelationId, attemptIndex: 1 });
    assertEquals(route?.duration, "600s");
    assertEquals(logs.length, 2);
    const started = JSON.parse(logs[0]);
    const completed = JSON.parse(logs[1]);
    assertEquals(started.event, "diagnostic_route_provider_attempt_started");
    assertEquals(completed.event, "diagnostic_route_provider_attempt_completed");
    assertEquals(started.correlationId, validCorrelationId);
    assertEquals(completed.correlationId, validCorrelationId);
    assertEquals(started.providerAttemptId, completed.providerAttemptId);
    assertMatch(started.providerAttemptId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assertEquals(started.attemptIndex, 1);
    assertEquals(completed.resultPresent, true);
    assertEquals(Object.keys(completed).sort(), ["attemptIndex", "correlationId", "domain", "durationMs", "event", "httpStatus", "mode", "providerAttemptId", "resultPresent", "schemaVersion"].sort());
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
