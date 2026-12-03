import type { SavedTravelEstimate, TravelMode } from "../types";

export interface RouteEstimateDiagnostic {
  estimateRef: string;
  correlationId?: string | null;
  operationRef?: string | null;
  source: string;
  originCardId: string;
  destinationCardId: string;
  originCardRef: string;
  destinationCardRef: string;
  mode: TravelMode;
  durationSeconds: number;
  distanceMeters: number;
  originKey: string;
  destinationKey: string;
  expiresAt: string;
  departureTimeBasis?: string;
  baselineEstimate: SavedTravelEstimate;
}

export const ROUTE_ESTIMATE_CONTEXT_TTL_MS = 10 * 60 * 1000;
export const ROUTE_ESTIMATE_CONTEXT_MAX_COUNT = 100;

export interface RouteEstimateReadbackContext<T> {
  tripId: string;
  estimateRef: string;
  revision: number;
  createdAt: number;
  diagnostic: T;
}

export interface RouteEstimateContextAppendResult<T> {
  contexts: RouteEstimateReadbackContext<T>[];
  expiredContexts: RouteEstimateReadbackContext<T>[];
  rejectedContexts: RouteEstimateReadbackContext<T>[];
  incomplete: boolean;
  expiredCount: number;
  duplicateCount: number;
  rejectedCount: number;
}

export const appendRouteEstimateReadbackContexts = <T>(
  existing: RouteEstimateReadbackContext<T>[],
  incoming: RouteEstimateReadbackContext<T>[],
  options: { now?: number; ttlMs?: number; maxCount?: number } = {},
): RouteEstimateContextAppendResult<T> => {
  const now = options.now ?? Date.now();
  const ttlMs = options.ttlMs ?? ROUTE_ESTIMATE_CONTEXT_TTL_MS;
  const maxCount = options.maxCount ?? ROUTE_ESTIMATE_CONTEXT_MAX_COUNT;
  let expiredCount = 0;
  let duplicateCount = 0;
  let rejectedCount = 0;
  const expiredContexts: RouteEstimateReadbackContext<T>[] = [];
  const rejectedContexts: RouteEstimateReadbackContext<T>[] = [];
  const contexts = existing.filter((context) => {
    if (now - context.createdAt > ttlMs) {
      expiredCount += 1;
      expiredContexts.push(context);
      return false;
    }
    return true;
  });
  const identities = new Set(contexts.map((context) => `${context.tripId}:${context.estimateRef}`));
  for (const context of incoming) {
    if (!context.tripId || !context.estimateRef || !Number.isInteger(context.revision) || !Number.isFinite(context.createdAt)) {
      rejectedCount += 1;
      rejectedContexts.push(context);
      continue;
    }
    const identity = `${context.tripId}:${context.estimateRef}`;
    if (identities.has(identity)) {
      duplicateCount += 1;
      continue;
    }
    if (contexts.length >= maxCount) {
      rejectedCount += 1;
      rejectedContexts.push(context);
      continue;
    }
    identities.add(identity);
    contexts.push(context);
  }
  return {
    contexts,
    expiredContexts,
    rejectedContexts,
    incomplete: expiredCount > 0 || rejectedCount > 0,
    expiredCount,
    duplicateCount,
    rejectedCount,
  };
};

export interface RouteEstimateContextConsumeResult<T> {
  contexts: RouteEstimateReadbackContext<T>[];
  consumed: RouteEstimateReadbackContext<T>[];
  expiredContexts: RouteEstimateReadbackContext<T>[];
  incomplete: boolean;
  expiredCount: number;
}

export const consumeRouteEstimateReadbackContexts = <T>(
  existing: RouteEstimateReadbackContext<T>[],
  options: {
    tripId: string;
    revision: number;
    cloudSnapshotAvailable: boolean;
    now?: number;
    ttlMs?: number;
  },
): RouteEstimateContextConsumeResult<T> => {
  const now = options.now ?? Date.now();
  const ttlMs = options.ttlMs ?? ROUTE_ESTIMATE_CONTEXT_TTL_MS;
  let expiredCount = 0;
  const contexts: RouteEstimateReadbackContext<T>[] = [];
  const consumed: RouteEstimateReadbackContext<T>[] = [];
  const expiredContexts: RouteEstimateReadbackContext<T>[] = [];
  for (const context of existing) {
    if (now - context.createdAt > ttlMs) {
      expiredCount += 1;
      expiredContexts.push(context);
      continue;
    }
    if (
      options.cloudSnapshotAvailable &&
      context.tripId === options.tripId &&
      context.revision < options.revision
    ) {
      consumed.push(context);
      continue;
    }
    contexts.push(context);
  }
  return { contexts, consumed, expiredContexts, incomplete: expiredCount > 0, expiredCount };
};

export interface RouteEstimateEqualitySnapshot {
  originCardRef: string | null | undefined;
  destinationCardRef: string | null | undefined;
  estimate: SavedTravelEstimate | null | undefined;
}

export interface RouteEstimateEqualityResult {
  result: "matched" | "mismatch" | "unknown";
  expiryValid: boolean | null;
  originKeyMatches: boolean | null;
  destinationKeyMatches: boolean | null;
  departureTimeBasisMatches: boolean | null;
}

export const compareRouteEstimatePersistence = (
  baseline: RouteEstimateEqualitySnapshot,
  cloud: RouteEstimateEqualitySnapshot,
  now = Date.now(),
): RouteEstimateEqualityResult => {
  const baselineEstimate = baseline.estimate;
  const cloudEstimate = cloud.estimate;
  if (
    !baseline.originCardRef ||
    !baseline.destinationCardRef ||
    !cloud.originCardRef ||
    !cloud.destinationCardRef ||
    !baselineEstimate ||
    !cloudEstimate
  ) {
    return { result: "unknown", expiryValid: null, originKeyMatches: null, destinationKeyMatches: null, departureTimeBasisMatches: null };
  }
  const requiredValues = [
    baselineEstimate.originKey, baselineEstimate.destinationKey, baselineEstimate.mode,
    baselineEstimate.durationSeconds, baselineEstimate.distanceMeters, baselineEstimate.expiresAt,
    cloudEstimate.originKey, cloudEstimate.destinationKey, cloudEstimate.mode,
    cloudEstimate.durationSeconds, cloudEstimate.distanceMeters, cloudEstimate.expiresAt,
  ];
  if (
    requiredValues.some((value) => value === undefined || value === null || value === "") ||
    (baselineEstimate.mode === "transit" && (!baselineEstimate.departureTimeBasis || !cloudEstimate.departureTimeBasis)) ||
    !Number.isFinite(baselineEstimate.durationSeconds) ||
    !Number.isFinite(baselineEstimate.distanceMeters) ||
    !Number.isFinite(cloudEstimate.durationSeconds) ||
    !Number.isFinite(cloudEstimate.distanceMeters)
  ) {
    return { result: "unknown", expiryValid: null, originKeyMatches: null, destinationKeyMatches: null, departureTimeBasisMatches: null };
  }

  const originKeyMatches = baselineEstimate.originKey === cloudEstimate.originKey;
  const destinationKeyMatches = baselineEstimate.destinationKey === cloudEstimate.destinationKey;
  const departureTimeBasisMatches = baselineEstimate.mode === "transit"
    ? baselineEstimate.departureTimeBasis === cloudEstimate.departureTimeBasis
    : null;
  const contentMatches =
    baseline.originCardRef === cloud.originCardRef &&
    baseline.destinationCardRef === cloud.destinationCardRef &&
    originKeyMatches &&
    destinationKeyMatches &&
    baselineEstimate.mode === cloudEstimate.mode &&
    baselineEstimate.durationSeconds === cloudEstimate.durationSeconds &&
    baselineEstimate.distanceMeters === cloudEstimate.distanceMeters &&
    baselineEstimate.expiresAt === cloudEstimate.expiresAt &&
    (baselineEstimate.mode !== "transit" || departureTimeBasisMatches === true);
  const expiresAt = Date.parse(cloudEstimate.expiresAt);
  return {
    result: contentMatches ? "matched" : "mismatch",
    expiryValid: Number.isFinite(expiresAt) && expiresAt > now,
    originKeyMatches,
    destinationKeyMatches,
    departureTimeBasisMatches,
  };
};
