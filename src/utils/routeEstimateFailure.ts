export type RouteEstimateFailureKind =
  | "service_region_restricted"
  | "no_route"
  | "no_transit_segment"
  | "malformed"
  | "provider_unavailable"
  | "provider_auth_or_quota"
  | "route_request_invalid"
  | "provider_request_error"
  | "timeout"
  | "network_error"
  | "parse_error"
  | "timezone_unavailable"
  | "unknown";

const ROUTE_FAILURE_KINDS = new Set<RouteEstimateFailureKind>([
  "service_region_restricted", "no_route", "no_transit_segment", "malformed",
  "provider_unavailable", "provider_auth_or_quota", "route_request_invalid",
  "provider_request_error", "timeout", "network_error", "parse_error",
  "timezone_unavailable", "unknown",
]);

export const isRouteEstimateFailureKind = (value: unknown): value is RouteEstimateFailureKind =>
  typeof value === "string" && ROUTE_FAILURE_KINDS.has(value as RouteEstimateFailureKind);

const REGION_RESTRICTION_MESSAGE =
  "Google Routes API 目前不支援日本的大眾運輸路線資料；仍可儲存交通方式，並使用 Google Maps 查看完整路線。";

const NO_ROUTE_MESSAGE =
  "目前條件下找不到可用的大眾運輸路線；仍可儲存交通方式，並使用 Google Maps 查看路線。";

const TEMPORARY_FAILURE_MESSAGE =
  "目前暫時無法取得大眾運輸時間，請稍後再試；仍可儲存交通方式，並使用 Google Maps 查看路線。";

export const getTransitEstimateFailureMessage = (
  resultKind: RouteEstimateFailureKind | null | undefined,
): string => {
  if (resultKind === "service_region_restricted") return REGION_RESTRICTION_MESSAGE;
  if (resultKind === "no_route" || resultKind === "no_transit_segment") return NO_ROUTE_MESSAGE;
  return TEMPORARY_FAILURE_MESSAGE;
};
