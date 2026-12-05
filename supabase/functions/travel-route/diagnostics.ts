type RouteDiagnosticRecord = Record<string, unknown>;

const ROUTE_ACTIONS = new Set([
  "routeEstimate",
  "placeAutocomplete",
  "placePhotos",
  "commonsPhotoSearch",
  "commonsPhotoCategories",
  "commonsCategoryPhotos",
  "commonsPrecisionSearch",
]);

const isRecord = (value: unknown): value is RouteDiagnosticRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const getRouteDiagnosticCorrelationId = (body: unknown): string | null => {
  if (!isRecord(body) || typeof body.diagnostic_correlation_id !== "string") return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.diagnostic_correlation_id)
    ? body.diagnostic_correlation_id
    : null;
};

export const createRouteDiagnosticEdgeRequestId = (): string | null => {
  try {
    return crypto.randomUUID();
  } catch {
    return null;
  }
};

export const recordRouteRequestReceived = (
  body: unknown,
  correlationId: string | null,
  edgeRequestId: string | null = null,
): void => {
  if (!correlationId) return;
  const action = isRecord(body) && typeof body.action === "string" && ROUTE_ACTIONS.has(body.action)
    ? body.action
    : "unknown";
  console.info(JSON.stringify({
    event: "diagnostic_route_request_received",
    schemaVersion: 2,
    domain: "route",
    correlationId,
    ...(edgeRequestId ? { edgeRequestId } : {}),
    action,
  }));
};

export type RouteDiagnosticStage =
  | "cache_lookup"
  | "reservation_claim"
  | "query_slot"
  | "provider_result"
  | "cache_store"
  | "response_emitted";

export const recordRouteDiagnosticStage = (
  correlationId: string | null,
  edgeRequestId: string | null,
  stage: RouteDiagnosticStage,
  details: {
    cacheHit?: boolean;
    cacheRowPresent?: boolean;
    reservationAcquired?: boolean;
    querySlotGranted?: boolean;
    storeSucceeded?: boolean;
    resultPresent?: boolean;
    httpStatus?: number;
    durationMs?: number;
    attemptIndex?: number;
    resultKind?: "route_found" | "no_route" | "malformed" | "provider_error" | "timezone_unavailable" | "unknown";
  } = {},
): void => {
  if (!correlationId) return;
  console.info(JSON.stringify({
    event: "diagnostic_route_stage",
    schemaVersion: 2,
    domain: "route",
    correlationId,
    ...(edgeRequestId ? { edgeRequestId } : {}),
    stage,
    ...details,
  }));
};

export interface RouteProviderDiagnosticContext {
  correlationId: string;
  edgeRequestId?: string;
  attemptIndex: number;
  attemptPurpose?: "primary" | "daytime_fallback";
}

export const requestRoute = async (
  apiKey: string,
  input: {
    origin: { placeId: string };
    destination: { placeId: string };
    mode: string;
    departureTime?: string;
  },
  diagnostic?: RouteProviderDiagnosticContext,
): Promise<Record<string, unknown> | null> => {
  const body: Record<string, unknown> = {
    origin: { placeId: input.origin.placeId },
    destination: { placeId: input.destination.placeId },
    travelMode: ({ drive: "DRIVE", walk: "WALK", transit: "TRANSIT" } as Record<string, string>)[input.mode],
    computeAlternativeRoutes: false,
    languageCode: "zh-TW",
    units: "METRIC",
  };
  if (input.mode === "transit" && input.departureTime) body.departureTime = input.departureTime;

  const providerAttemptId = diagnostic ? crypto.randomUUID() : null;
  const startedAt = Date.now();
  if (diagnostic && providerAttemptId) console.info(JSON.stringify({
    event: "diagnostic_route_provider_attempt_started",
    schemaVersion: 2,
    domain: "route",
    correlationId: diagnostic.correlationId,
    ...(diagnostic.edgeRequestId ? { edgeRequestId: diagnostic.edgeRequestId } : {}),
    providerAttemptId,
    attemptIndex: diagnostic.attemptIndex,
    attemptPurpose: diagnostic.attemptPurpose ?? "primary",
    mode: input.mode,
    ...(input.mode === "transit" ? { departureTime: input.departureTime ?? null } : {}),
  }));

  let response: Response;
  try {
    response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.legs.steps.transitDetails.transitLine.vehicle.type",
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    if (diagnostic && providerAttemptId) console.info(JSON.stringify({
      event: "diagnostic_route_provider_attempt_completed",
      schemaVersion: 2,
      domain: "route",
      correlationId: diagnostic.correlationId,
      ...(diagnostic.edgeRequestId ? { edgeRequestId: diagnostic.edgeRequestId } : {}),
      providerAttemptId,
      attemptIndex: diagnostic.attemptIndex,
      mode: input.mode,
      errorCode: error instanceof DOMException && error.name === "TimeoutError" ? "timeout" : "network",
      resultKind: error instanceof DOMException && error.name === "TimeoutError" ? "timeout" : "network_error",
      durationMs: Math.max(0, Date.now() - startedAt),
    }));
    return null;
  }

  if (!response.ok) {
    if (diagnostic && providerAttemptId) console.info(JSON.stringify({
      event: "diagnostic_route_provider_attempt_completed",
      schemaVersion: 2,
      domain: "route",
      correlationId: diagnostic.correlationId,
      ...(diagnostic.edgeRequestId ? { edgeRequestId: diagnostic.edgeRequestId } : {}),
      providerAttemptId,
      attemptIndex: diagnostic.attemptIndex,
      mode: input.mode,
      httpStatus: response.status,
      durationMs: Math.max(0, Date.now() - startedAt),
      resultPresent: false,
      resultKind: "http_error",
    }));
    return null;
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (diagnostic && providerAttemptId) console.info(JSON.stringify({
      event: "diagnostic_route_provider_attempt_completed",
      schemaVersion: 2,
      domain: "route",
      correlationId: diagnostic.correlationId,
      ...(diagnostic.edgeRequestId ? { edgeRequestId: diagnostic.edgeRequestId } : {}),
      providerAttemptId,
      attemptIndex: diagnostic.attemptIndex,
      mode: input.mode,
      httpStatus: response.status,
      durationMs: Math.max(0, Date.now() - startedAt),
      resultPresent: false,
      resultKind: "parse_error",
    }));
    throw new Error("ROUTE_PROVIDER_PARSE_FAILED");
  }
  const payloadRecord = isRecord(payload) ? payload : null;
  const routes = payloadRecord?.routes;
  const route = Array.isArray(routes) && isRecord(routes[0]) ? routes[0] : null;
  const resultKind = route ? "route_found"
    : payloadRecord && routes === undefined ? "no_route"
    : Array.isArray(routes) && routes.length === 0 ? "no_route"
    : "malformed";
  if (diagnostic && providerAttemptId) console.info(JSON.stringify({
    event: "diagnostic_route_provider_attempt_completed",
    schemaVersion: 2,
    domain: "route",
    correlationId: diagnostic.correlationId,
    ...(diagnostic.edgeRequestId ? { edgeRequestId: diagnostic.edgeRequestId } : {}),
    providerAttemptId,
    attemptIndex: diagnostic.attemptIndex,
    mode: input.mode,
    httpStatus: response.status,
    durationMs: Math.max(0, Date.now() - startedAt),
    resultPresent: Boolean(route),
    resultKind,
  }));
  return route;
};
