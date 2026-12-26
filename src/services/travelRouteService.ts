import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ConfirmedPlace,
  TransitVehicle,
  TravelMode,
} from "../types";
import { createRouteDiagnosticTraceId, isRouteDiagnosticsActive, recordRouteDiagnosticEvent } from "../utils/temporaryRouteDiagnostics.ts";
import { isRouteEstimateFailureKind, type RouteEstimateFailureKind } from "../utils/routeEstimateFailure.ts";

interface FunctionErrorBody {
  error?: string;
  resultKind?: unknown;
}

export class RouteFunctionInvokeError extends Error {
  readonly context: Response | null;
  readonly httpStatus: number | null;
  readonly resultKind: RouteEstimateFailureKind | null;

  constructor(message: string, context: Response | null, resultKind: RouteEstimateFailureKind | null = null) {
    super(message);
    this.name = "RouteFunctionInvokeError";
    this.context = context;
    this.httpStatus = context?.status ?? null;
    this.resultKind = resultKind;
  }
}

export interface PlaceCandidate {
  placeId: string;
  displayName: string;
  address?: string;
}

export interface PlaceCandidatePhoto {
  placeId: string;
  photoUri: string;
  authorAttributions: Array<{ displayName: string; uri?: string }>;
}

export interface PlaceCandidatePhotoResult {
  photos: PlaceCandidatePhoto[];
  limitReached: boolean;
}

export interface CommonsPhotoCandidate {
  fileTitle: string;
  thumbnailUrl: string;
  cropImageUrl: string;
  thumbnailMime: "image/jpeg" | "image/png" | "image/webp";
  sourcePageUrl: string;
  creator: string;
  credit?: string;
  license: string;
  licenseUrl?: string;
  sourceSha1?: string;
  sourceRevisionAt?: string;
  width: number;
  height: number;
}

export interface CommonsPhotoBatch {
  candidates: CommonsPhotoCandidate[];
  nextOffset: number | null;
}

export interface CommonsEligiblePhotoBatch {
  candidates: CommonsPhotoCandidate[];
  nextBatchToken: string | null;
  hasMoreEligibleCandidates: boolean;
  reachedEnd: boolean;
}

export interface CommonsPhotoCategory {
  /** V3.9.12 compatibility alias; canonicalName is the authoritative Commons category value. */
  name: string;
  canonicalName: string;
  chineseLabel?: string;
  displayChineseLabel?: string;
  translationSource?: "wikidata" | "google-nmt";
  translationStatus: "ready" | "unavailable";
}

export interface CommonsCategoryPhotoBatch {
  candidates: CommonsPhotoCandidate[];
  continuation: string | null;
}

export interface CommonsEligibleCategoryPhotoBatch {
  candidates: CommonsPhotoCandidate[];
  nextBatchToken: string | null;
  hasMoreEligibleCandidates: boolean;
  reachedEnd: boolean;
}

export interface RouteEstimateResult {
  durationSeconds: number;
  distanceMeters: number;
  transitDaytimeFallback?: boolean;
  transitVehicle?: TransitVehicle;
  cached: boolean;
  expiresAt: string;
}

const invokeTravelRoute = async <T>(
  supabase: SupabaseClient,
  body: Record<string, unknown>,
  headers?: Record<string, string>,
): Promise<T> => {
  const { data, error } = await supabase.functions.invoke("travel-route", {
    body,
    ...(headers ? { headers } : {}),
  });

  if (error) {
    const context = error.context instanceof Response ? error.context : null;
    let message = error.message || "地圖服務暫時無法使用。";
    let resultKind: RouteEstimateFailureKind | null = null;
    if (context) {
      try {
        const payload = (await context.clone().json()) as FunctionErrorBody;
        if (typeof payload.error === "string" && payload.error) message = payload.error;
        if (isRouteEstimateFailureKind(payload.resultKind)) resultKind = payload.resultKind;
      } catch {
        // Preserve the original invocation context even when the error body is not valid JSON.
      }
    }
    throw new RouteFunctionInvokeError(message, context, resultKind);
  }

  return data as T;
};

export const searchPlaceCandidates = async (
  supabase: SupabaseClient,
  tripId: string,
  input: string,
): Promise<PlaceCandidate[]> => {
  const result = await invokeTravelRoute<{ candidates: PlaceCandidate[] }>(
    supabase,
    { action: "placeAutocomplete", tripId, input },
  );
  return result.candidates;
};

export interface PlaceCoordinates {
  placeId: string;
  latitude: number;
  longitude: number;
}

export const getConfirmedPlaceCoordinates = async (
  supabase: SupabaseClient,
  tripId: string,
  placeId: string,
): Promise<PlaceCoordinates> => {
  const result = await invokeTravelRoute<PlaceCoordinates>(supabase, {
    action: "placeCoordinates",
    tripId,
    placeId,
  });
  if (result.placeId !== placeId ||
    !Number.isFinite(result.latitude) ||
    result.latitude < -90 || result.latitude > 90 ||
    !Number.isFinite(result.longitude) ||
    result.longitude < -180 || result.longitude > 180) {
    throw new Error("Google Places Details 未回傳與已確認地點相符的有效座標。");
  }
  return result;
};

export const getPlaceCandidatePhotos = async (
  supabase: SupabaseClient,
  tripId: string,
  placeIds: string[],
): Promise<PlaceCandidatePhotoResult> =>
  invokeTravelRoute<PlaceCandidatePhotoResult>(supabase, {
    action: "placePhotos",
    tripId,
    placeIds,
  });

export const searchCommonsPhotoCandidates = async (
  supabase: SupabaseClient,
  tripId: string,
  query: string,
  offset = 0,
): Promise<CommonsPhotoBatch> => invokeTravelRoute<CommonsPhotoBatch>(
  supabase, { action: "commonsPhotoSearch", tripId, query, offset },
);

export const searchCommonsEligiblePhotoBatch = async (
  supabase: SupabaseClient,
  tripId: string,
  query: string,
  batchToken?: string,
): Promise<CommonsEligiblePhotoBatch> => invokeTravelRoute<CommonsEligiblePhotoBatch>(
  supabase,
  {
    action: "commonsPhotoSearch",
    tripId,
    query,
    batchContractVersion: 2,
    ...(batchToken ? { batchToken } : {}),
  },
);

export const getCommonsPhotoCategories = async (
  supabase: SupabaseClient,
  tripId: string,
  fileTitle: string,
): Promise<CommonsPhotoCategory[]> => {
  const result = await invokeTravelRoute<{ categories: CommonsPhotoCategory[] }>(
    supabase, { action: "commonsPhotoCategories", tripId, fileTitle },
  );
  return result.categories;
};

export const getCommonsCategoryPhotos = async (
  supabase: SupabaseClient,
  tripId: string,
  category: string,
  continuation?: string,
): Promise<CommonsCategoryPhotoBatch> => invokeTravelRoute<CommonsCategoryPhotoBatch>(
  supabase, { action: "commonsCategoryPhotos", tripId, category, ...(continuation ? { continuation } : {}) },
);

export const getCommonsEligibleCategoryPhotoBatch = async (
  supabase: SupabaseClient,
  tripId: string,
  category: string,
  batchToken?: string,
): Promise<CommonsEligibleCategoryPhotoBatch> => invokeTravelRoute<CommonsEligibleCategoryPhotoBatch>(
  supabase,
  {
    action: "commonsCategoryPhotos",
    tripId,
    category,
    batchContractVersion: 2,
    ...(batchToken ? { batchToken } : {}),
  },
);

export const getConfirmedPlace = (
  candidate: PlaceCandidate,
  coordinates: PlaceCoordinates,
): ConfirmedPlace => {
  if (coordinates.placeId !== candidate.placeId ||
    !Number.isFinite(coordinates.latitude) || coordinates.latitude < -90 || coordinates.latitude > 90 ||
    !Number.isFinite(coordinates.longitude) || coordinates.longitude < -180 || coordinates.longitude > 180) {
    throw new Error("所選地點未取得有效的原始 WGS84 座標，無法完成地點確認。");
  }
  return {
    placeId: candidate.placeId,
    latitude: coordinates.latitude,
    longitude: coordinates.longitude,
  };
};

export const getRouteEstimate = async (
  supabase: SupabaseClient,
  input: {
    tripId: string;
    origin: ConfirmedPlace;
    destination: ConfirmedPlace;
    mode: TravelMode;
    departureTime?: string;
    tripDepartureDate: string;
    activeDay: number;
  },
  diagnostics?: { traceId?: string | null; source?: string },
): Promise<RouteEstimateResult> => {
  const diagnosticsActive = isRouteDiagnosticsActive();
  const traceId = diagnosticsActive ? (diagnostics?.traceId ?? createRouteDiagnosticTraceId()) : null;
  const startedAt = Date.now();
  const source = diagnostics?.source ?? "unspecified";
  recordRouteDiagnosticEvent("route_edge_request_started", {
    source,
    mode: input.mode,
    requestStatus: "started",
  }, { traceId });

  try {
    const result = await invokeTravelRoute<RouteEstimateResult>(supabase, {
      action: "routeEstimate",
      ...input,
      ...(traceId ? { diagnostic_correlation_id: traceId } : {}),
    });
    recordRouteDiagnosticEvent("route_edge_response_received", {
      source,
      mode: input.mode,
      requestStatus: "success",
      cached: result.cached,
      durationMs: Date.now() - startedAt,
      transitDaytimeFallback: Boolean(result.transitDaytimeFallback),
    }, { traceId });
    return result;
  } catch (error) {
    const context =
      typeof error === "object" && error !== null && "context" in error
        ? (error as { context?: unknown }).context
        : null;
    const httpStatus = context instanceof Response ? context.status : null;
    recordRouteDiagnosticEvent("route_edge_request_failed", {
      source,
      mode: input.mode,
      requestStatus: "failed",
      httpStatus,
      errorCode: httpStatus ? "http_error" : "network",
      durationMs: Date.now() - startedAt,
    }, { traceId });
    throw error;
  }
};
