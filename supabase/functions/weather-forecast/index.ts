import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";
import { getStoredWeatherCardTimes, getWeatherTimeHour, matchesStoredWeatherCardTimeSnapshot, preferSharedTargetCandidate, type WeatherCandidate } from "./target-selection.ts";
import { calculateIntervalSummary } from "./interval-summary.ts";
import { fetchOpenMeteoHourly } from "./open-meteo-hourly.ts";
import { createTargetPromiseCache } from "./target-promise-cache.ts";
import { getDestinationLocalEligibility } from "./timezone-eligibility.ts";

type WeatherSupabaseClient = SupabaseClient;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-travel-companion-client-id, x-weather-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
};
const WEATHER_CANDIDATE_TIMEOUT_MS = 35_000;
const WEATHER_TRIP_READ_TIMEOUT_MS = 10_000;
const withTimeout = async <T>(promise: PromiseLike<T>, timeoutMs: number, errorCode: string): Promise<T> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(errorCode)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
};
const logWeatherDiagnostic = (
  event: string,
  traceId: string,
  stage: string,
  details: Record<string, string | number | boolean | null> = {},
  diagnosticOnly = false,
  sessionCorrelationId: string | null = null,
) => {
  // Only the separately supplied frontend Session correlation grants diagnosticOnly eligibility.
  // A backend invocation ID is never accepted as proof that a frontend Session is active.
  if (diagnosticOnly && (
    Deno.env.get("WEATHER_DIAGNOSTICS_ENABLED") !== "true" ||
    !isCorrelationId(sessionCorrelationId)
  )) return;
  // Never pass API keys, authorization headers, request bodies, place IDs, or raw error messages here.
  const output = JSON.stringify({
    scope: "weather-forecast",
    event,
    trace_id: traceId,
    ...(isCorrelationId(sessionCorrelationId) ? { correlation_id: sessionCorrelationId } : {}),
    stage,
    ...details,
  });
  if (/(?:failed|failure|error|unavailable)/i.test(event)) console.error(output);
  else console.info(output);
};
const safeErrorCode = (error: unknown) => {
  const message = error instanceof Error ? error.message : "";
  const knownCodes = new Set([
    "COORDINATE_CACHE_READ_FAILED", "COORDINATE_CACHE_WRITE_FAILED", "PLACE_DETAILS_FAILED",
    "PLACE_DETAILS_RATE_LIMITED", "PLACE_DETAILS_TIMEOUT", "PLACE_DETAILS_NETWORK_ERROR",
    "PLACE_DETAILS_RESPONSE_ERROR", "PLACE_DETAILS_INVALID_COORDINATES", "PLACE_DETAILS_RETRY_COOLDOWN",
    "WEATHER_SERVICE_NOT_CONFIGURED", "WEATHER_LEASE_FAILED", "WEATHER_CACHE_WRITE_FAILED", "WEATHER_CACHE_READ_FAILED",
    "OPEN_METEO_FAILED", "OPEN_METEO_RATE_LIMITED", "OPEN_METEO_TIMEOUT", "OPEN_METEO_INVALID_RESPONSE",
    "ARRIVAL_TIME_PASSED", "WEATHER_SERVICE_FAILED", "WEATHER_REQUEST_TIMEOUT",
  ]);
  if (knownCodes.has(message) || /^(?:PLACE_DETAILS|OPEN_METEO)_HTTP_[1-5][0-9]{2}$/.test(message)) return message;
  return "UNCLASSIFIED_ERROR";
};
const createObservedOpenMeteoFetcher = (
  traceId: string,
  stage: string,
  sessionCorrelationId: string | null = null,
  providerGroupRef?: string,
): typeof fetch => {
  let attempt = 0;
  const observedFetcher: typeof fetch = async (input, init) => {
    const startedAt = Date.now();
    const attemptNumber = ++attempt;
    logWeatherDiagnostic("open_meteo_http_dispatched", traceId, stage, {
      method: "GET",
      attempt: attemptNumber,
      providerDispatched: true,
      ...(providerGroupRef ? { provider_group_ref: providerGroupRef } : {}),
    }, true, sessionCorrelationId);
    try {
      const response = await fetch(input, init);
      logWeatherDiagnostic("open_meteo_http_response", traceId, stage, {
        attempt: attemptNumber,
        http_status: response.status,
        response_ok: response.ok,
        duration_ms: Date.now() - startedAt,
        ...(providerGroupRef ? { provider_group_ref: providerGroupRef } : {}),
      }, true, sessionCorrelationId);
      return response;
    } catch (error) {
      logWeatherDiagnostic("open_meteo_http_failed", traceId, stage, {
        attempt: attemptNumber,
        error_code: safeErrorCode(error),
        duration_ms: Date.now() - startedAt,
        ...(providerGroupRef ? { provider_group_ref: providerGroupRef } : {}),
      }, true, sessionCorrelationId);
      throw error;
    }
  };
  return observedFetcher;
};

const WEATHER_CARD_NOT_FOUND = "WEATHER_CARD_NOT_FOUND";
const WEATHER_CACHE_UNAVAILABLE = "WEATHER_CACHE_UNAVAILABLE";
const WEATHER_REFRESH_COOLDOWN = "WEATHER_REFRESH_COOLDOWN";
const WEATHER_REFRESH_IN_PROGRESS = "WEATHER_REFRESH_IN_PROGRESS";
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isCorrelationId = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const isDiagnosticOpaqueRef = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const createWeatherProviderGroupRef = (): string | undefined => {
  try {
    return crypto.randomUUID();
  } catch {
    return undefined;
  }
};
const isValidDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const dayDate = (departureDate: string, dayNumber: number) => {
  const date = new Date(`${departureDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + dayNumber - 1);
  return date.toISOString().slice(0, 10);
};
const dateDistance = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
const isCoordinate = (latitude: unknown, longitude: unknown) =>
  typeof latitude === "number" && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
  typeof longitude === "number" && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;

type Candidate = WeatherCandidate & {
  diagnosticTargetRef?: string;
  providerGroupRef?: string;
};
interface WeatherResult {
  request_id: string;
  place_id: string;
  forecast_date: string;
  status: "fresh" | "stale" | "waiting" | "unavailable" | "long_range" | "ineligible";
  fetched_at?: string;
  timezone?: string;
  latitude?: number;
  longitude?: number;
  source_url?: string;
  weather?: {
    weather_code: number | null;
    temperature_2m_max: number | null;
    temperature_2m_min: number | null;
    precipitation_probability_max: number | null;
  };
  forecast_type?: "interval";
  interval_start_hour?: number;
  interval_end_hour?: number;
  message?: string;
  refresh_stopped?: boolean;
  diagnostic_code?: string;
  trace_id?: string;
  diagnostic_target_ref?: string;
  provider_group_ref?: string;
}

const OPEN_METEO_DAILY_FIELDS = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max";
const makeOpenMeteoSourceUrl = (latitude: number, longitude: number, forecastDate: string) => {
  const url = new URL("https://open-meteo.com/en/docs");
  url.search = new URLSearchParams({
    latitude: String(latitude), longitude: String(longitude), daily: OPEN_METEO_DAILY_FIELDS,
    start_date: forecastDate, end_date: forecastDate, timezone: "auto", temperature_unit: "celsius",
    models: "best_match", cell_selection: "land",
  }).toString();
  return url.toString();
};

const makeCandidate = (tripId: string, departureDate: string, dayNumber: number, card: unknown): Candidate | null => {
  if (!isRecord(card) || card.showWeather !== true || !isRecord(card.place) ||
    typeof card.place.placeId !== "string" || !card.place.placeId.trim() ||
    typeof card.id !== "string" || !card.id.trim()) return null;
  const forecastDate = dayDate(departureDate, dayNumber);
  const { arrivalTime, departureTime } = getStoredWeatherCardTimes(card);
  return {
    tripId, dayNumber, cardId: card.id, placeId: card.place.placeId.trim(), forecastDate,
    arrivalTime, departureTime,
  };
};

type StoredCandidateValidationReason =
  | "day_missing" | "card_missing" | "invalid_card_data" | "show_weather_false"
  | "place_missing" | "place_mismatch" | "forecast_date_mismatch";

const getStoredCandidateValidation = (
  trip: Record<string, unknown>,
  candidate: Candidate,
): { candidate: Candidate | null; reason: StoredCandidateValidationReason | null } => {
  const departureDate = typeof trip.departure_date === "string" ? trip.departure_date : "";
  const content = isRecord(trip.content) ? trip.content : {};
  const daysData = isRecord(content.daysData) ? content.daysData : {};
  const cards = daysData[String(candidate.dayNumber)];
  if (!Array.isArray(cards)) return { candidate: null, reason: "day_missing" };
  const card = cards.find((item) => isRecord(item) && item.id === candidate.cardId);
  if (!card) return { candidate: null, reason: "card_missing" };
  if (!isRecord(card) || typeof card.showWeather !== "boolean") return { candidate: null, reason: "invalid_card_data" };
  if (card.showWeather !== true) return { candidate: null, reason: "show_weather_false" };
  if (!isRecord(card.place) || typeof card.place.placeId !== "string" || !card.place.placeId.trim()) {
    return { candidate: null, reason: "place_missing" };
  }
  if (card.place.placeId.trim() !== candidate.placeId) return { candidate: null, reason: "place_mismatch" };
  if (dayDate(departureDate, candidate.dayNumber) !== candidate.forecastDate) {
    return { candidate: null, reason: "forecast_date_mismatch" };
  }
  const verified = makeCandidate(String(trip.id), departureDate, candidate.dayNumber, card);
  if (!verified) return { candidate: null, reason: "invalid_card_data" };
  return {
    candidate: {
      ...verified,
      diagnosticTargetRef: candidate.diagnosticTargetRef,
      providerGroupRef: candidate.providerGroupRef,
    },
    reason: null,
  };
};

const getStoredCandidate = (trip: Record<string, unknown>, candidate: Candidate): Candidate | null =>
  getStoredCandidateValidation(trip, candidate).candidate;

const getCoordinates = async (admin: WeatherSupabaseClient, placeId: string, traceId: string) => {
  const now = new Date();
  const { data: cached, error: cacheReadError } = await admin.from("weather_place_coordinates")
    .select("place_id, latitude, longitude, fetched_at, expires_at, status, last_error, updated_at")
    .eq("place_id", placeId).maybeSingle();
  if (cacheReadError) {
    logWeatherDiagnostic("coordinate_cache_read_failed", traceId, "coordinate_cache_read", {
      error_code: "COORDINATE_CACHE_READ_FAILED",
      database_code: cacheReadError.code ?? null,
    });
    throw new Error("COORDINATE_CACHE_READ_FAILED");
  }
  if (cached?.status === "valid" && isCoordinate(cached.latitude, cached.longitude) &&
    cached.expires_at && Date.parse(cached.expires_at) > now.getTime() && !cached.last_error) {
    return { latitude: cached.latitude as number, longitude: cached.longitude as number };
  }
  if (cached?.status === "failed" && cached.updated_at &&
    Date.parse(cached.updated_at) > now.getTime() - 3600000) {
    // Do not trust historical last_error text; it may predate the safe diagnostic-code policy.
    throw new Error("PLACE_DETAILS_RETRY_COOLDOWN");
  }

  let apiKey: string;
  try {
    apiKey = env("GOOGLE_MAPS_API_KEY");
  } catch {
    logWeatherDiagnostic("environment_variable_missing", traceId, "google_places_configuration", {
      variable: "GOOGLE_MAPS_API_KEY",
      configured: false,
    });
    throw new Error("WEATHER_SERVICE_NOT_CONFIGURED");
  }
  let lastError = "PLACE_DETAILS_FAILED";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
        headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "id,location" },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        lastError = response.status === 429 ? "PLACE_DETAILS_RATE_LIMITED" : `PLACE_DETAILS_HTTP_${response.status}`;
        logWeatherDiagnostic("google_places_http_error", traceId, "google_places_request", {
          error_code: lastError,
          http_status: response.status,
          attempt: attempt + 1,
        });
        if (response.status < 500 && response.status !== 429) break;
      } else {
        const payload = await response.json();
        const location = isRecord(payload) && isRecord(payload.location) ? payload.location : null;
        const latitude = location?.latitude;
        const longitude = location?.longitude;
        if (!isCoordinate(latitude, longitude)) { lastError = "PLACE_DETAILS_INVALID_COORDINATES"; break; }
        const fetchedAt = new Date().toISOString();
        const expiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
        const { data: stored, error } = await admin.rpc("tc_weather_store_coordinates", {
          p_place_id: placeId,
          p_latitude: latitude,
          p_longitude: longitude,
          p_fetched_at: fetchedAt,
          p_expires_at: expiresAt,
        });
        if (error || stored !== true) {
          logWeatherDiagnostic("coordinate_cache_write_failed", traceId, "coordinate_cache_write", {
            error_code: "COORDINATE_CACHE_WRITE_FAILED",
            database_code: error?.code ?? null,
            rpc_returned_true: stored === true,
          });
          throw new Error("COORDINATE_CACHE_WRITE_FAILED");
        }
        logWeatherDiagnostic("coordinate_lookup_succeeded", traceId, "coordinate_cache_write", {
          cache_write_succeeded: true,
        });
        return { latitude: latitude as number, longitude: longitude as number };
      }
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        lastError = "PLACE_DETAILS_TIMEOUT";
        logWeatherDiagnostic("google_places_timeout", traceId, "google_places_request", {
          error_code: lastError,
          attempt: attempt + 1,
        });
      } else if (error instanceof Error &&
        ["COORDINATE_CACHE_WRITE_FAILED", "WEATHER_SERVICE_NOT_CONFIGURED", "COORDINATE_CACHE_READ_FAILED"].includes(error.message)) {
        lastError = error.message;
        break;
      } else {
        if (error instanceof TypeError) lastError = "PLACE_DETAILS_NETWORK_ERROR";
        logWeatherDiagnostic("google_places_request_failed", traceId, "google_places_request", {
          error_code: error instanceof TypeError ? "PLACE_DETAILS_NETWORK_ERROR" : "PLACE_DETAILS_RESPONSE_ERROR",
          attempt: attempt + 1,
        });
      }
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 250 * (2 ** attempt)));
  }
  const failedAt = new Date().toISOString();
  // Preserve any previously stored coordinate values; a failed refresh must not erase them.
  const failureWriteResult = cached
    ? await admin.from("weather_place_coordinates").update({
      status: "failed", last_error: lastError, updated_at: failedAt,
    }).eq("place_id", placeId)
    : await admin.from("weather_place_coordinates").insert({
      place_id: placeId, status: "failed", last_error: lastError, updated_at: failedAt,
    });
  const failureWriteError = failureWriteResult.error;
  logWeatherDiagnostic("coordinate_lookup_failed", traceId, "coordinate_failure_record_write", {
    error_code: lastError,
    failure_record_write_succeeded: !failureWriteError,
    database_code: failureWriteError?.code ?? null,
  });
  throw new Error(lastError);
};

const fetchForecast = async (
  latitude: number,
  longitude: number,
  forecastDate: string,
  traceId: string,
  sessionCorrelationId: string | null = null,
  providerGroupRef?: string,
) => {
  const observedFetch = createObservedOpenMeteoFetcher(traceId, "daily_forecast", sessionCorrelationId, providerGroupRef);
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(latitude), longitude: String(longitude), daily: OPEN_METEO_DAILY_FIELDS,
    start_date: forecastDate, end_date: forecastDate, timezone: "auto", temperature_unit: "celsius",
    models: "best_match", cell_selection: "land",
  }).toString();
  let payload: unknown;
  let lastError = "OPEN_METEO_FAILED";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await observedFetch(url, { signal: AbortSignal.timeout(8000) });
      if (response.ok) {
        payload = await response.json();
        break;
      }
      lastError = response.status === 429 ? "OPEN_METEO_RATE_LIMITED" : `OPEN_METEO_HTTP_${response.status}`;
      if (response.status < 500 && response.status !== 429) throw new Error(lastError);
      if (attempt === 0) {
        const retryAfter = Number(response.headers.get("Retry-After"));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 5000) : 300;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    } catch (error) {
      if (attempt === 1 || (error instanceof Error && error.message.startsWith("OPEN_METEO_HTTP_4"))) throw error;
      lastError = error instanceof Error && error.name === "TimeoutError" ? "OPEN_METEO_TIMEOUT" : lastError;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  if (!payload) throw new Error(lastError);
  if (!isRecord(payload) || typeof payload.timezone !== "string" || !isRecord(payload.daily) ||
    !Array.isArray(payload.daily.time) || payload.daily.time[0] !== forecastDate) throw new Error("OPEN_METEO_INVALID_RESPONSE");
  const daily = payload.daily;
  const numberAt = (key: string): number | null => {
    const value = (daily[key] as unknown[] | undefined)?.[0];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  return {
    latitude,
    longitude,
    source_url: makeOpenMeteoSourceUrl(latitude, longitude, forecastDate),
    timezone: payload.timezone,
    weather_code: numberAt("weather_code"),
    temperature_2m_max: numberAt("temperature_2m_max"),
    temperature_2m_min: numberAt("temperature_2m_min"),
    precipitation_probability_max: numberAt("precipitation_probability_max"),
  };
};

const fetchDestinationTimezone = async (
  latitude: number,
  longitude: number,
  traceId: string,
  sessionCorrelationId: string | null = null,
): Promise<string> => {
  const observedFetch = createObservedOpenMeteoFetcher(traceId, "destination_timezone", sessionCorrelationId);
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(latitude), longitude: String(longitude), daily: OPEN_METEO_DAILY_FIELDS,
    forecast_days: "1", timezone: "auto", temperature_unit: "celsius",
    models: "best_match", cell_selection: "land",
  }).toString();
  let lastError = "OPEN_METEO_FAILED";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await observedFetch(url, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) {
        lastError = response.status === 429 ? "OPEN_METEO_RATE_LIMITED" : `OPEN_METEO_HTTP_${response.status}`;
        if (attempt === 0 && (response.status >= 500 || response.status === 429)) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          continue;
        }
        throw new Error(lastError);
      }
      const payload: unknown = await response.json();
      if (isRecord(payload) && typeof payload.timezone === "string" && payload.timezone.length > 0 &&
        isRecord(payload.daily) && Array.isArray(payload.daily.time) && payload.daily.time.length > 0) {
        return payload.timezone;
      }
      throw new Error("OPEN_METEO_INVALID_RESPONSE");
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("OPEN_METEO_HTTP_4")) throw error;
      lastError = error instanceof Error && error.message === "OPEN_METEO_INVALID_RESPONSE"
        ? error.message
        : error instanceof Error && error.name === "TimeoutError" ? "OPEN_METEO_TIMEOUT" : lastError;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  throw new Error(lastError);
};

const destinationTimezoneLookups = new Map<string, Promise<string>>();
const getDestinationTimezone = (
  latitude: number,
  longitude: number,
  traceId: string,
  sessionCorrelationId: string | null = null,
): Promise<string> => {
  const key = `${latitude},${longitude}`;
  const existing = destinationTimezoneLookups.get(key);
  if (existing) return existing;
  const lookup = fetchDestinationTimezone(latitude, longitude, traceId, sessionCorrelationId);
  destinationTimezoneLookups.set(key, lookup);
  const clearLookup = () => {
    if (destinationTimezoneLookups.get(key) === lookup) destinationTimezoneLookups.delete(key);
  };
  void lookup.then(clearLookup, clearLookup);
  return lookup;
};

const getForecastForCandidate = async (
  admin: WeatherSupabaseClient,
  candidate: Candidate,
  traceId: string = crypto.randomUUID(),
  sessionCorrelationId: string | null = null,
): Promise<WeatherResult> => {
  const requestId = candidate.cardId;
  let diagnosticCode: string | undefined;
  let leaseBusy = false;
  const diagnosticTargetFields = {
    ...(candidate.diagnosticTargetRef ? { diagnostic_target_ref: candidate.diagnosticTargetRef } : {}),
    ...(candidate.providerGroupRef ? { provider_group_ref: candidate.providerGroupRef } : {}),
  };
  const diagnosticFields = () => ({
    ...diagnosticTargetFields,
    ...(diagnosticCode ? { diagnostic_code: diagnosticCode, trace_id: traceId } : {}),
  });
  const { data: previous, error: cacheReadError } = await admin.from("weather_daily_forecasts").select("*")
    .eq("place_id", candidate.placeId).eq("forecast_date", candidate.forecastDate).maybeSingle();
  if (cacheReadError) {
    logWeatherDiagnostic("daily_cache_read_failed", traceId, "daily_cache_lookup", {
      database_code: cacheReadError.code ?? null,
    }, true, sessionCorrelationId);
  }
  const now = new Date();
  const cachedTimezone = previous?.fetched_at && typeof previous.timezone === "string" && previous.timezone.length > 0
    ? previous.timezone
    : null;
  // An initial placeholder timezone (for example UTC before the first successful fetch) is not authoritative.
  // Without a successful forecast timezone, UTC only bounds the request window; it never decides arrival eligibility.
  const cachedEligibility = cachedTimezone
    ? getDestinationLocalEligibility(now, candidate.forecastDate, candidate.arrivalTime, cachedTimezone)
    : null;
  const eligibilityBlocksRefresh = cachedEligibility !== null && cachedEligibility !== "eligible";
  const providerGroupRef = candidate.providerGroupRef;
  if (cachedEligibility === null) {
    const utcDaysAhead = dateDistance(now.toISOString().slice(0, 10), candidate.forecastDate);
    if (utcDaysAhead < -1) return {
      request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
      status: "ineligible", refresh_stopped: true, message: "預報已超過有效期限，系統已停止更新天氣資料",
    };
    if (utcDaysAhead > 11) return { request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate, status: "long_range", message: "尚未開放天氣預報" };
  }
  const usable = previous?.fetched_at && Date.parse(previous.fetched_at) > now.getTime() - 48 * 3600000 &&
    typeof previous.timezone === "string" && previous.timezone.length > 0;
  const ageSinceSuccess = previous?.fetched_at ? now.getTime() - Date.parse(previous.fetched_at) : Number.POSITIVE_INFINITY;
  const ageSinceAttempt = previous?.last_refresh_attempt_at ? now.getTime() - Date.parse(previous.last_refresh_attempt_at) : Number.POSITIVE_INFINITY;
  const failedRecently = Boolean(previous?.last_refresh_failed_at && Date.parse(previous.last_refresh_failed_at) > now.getTime() - 3600000);
  const failedAndRetryAllowed = Boolean(previous?.last_refresh_failed_at) && !failedRecently;
  const shouldRefresh = eligibilityBlocksRefresh ? false : (failedRecently ? false : (!usable || failedAndRetryAllowed ||
    (!previous?.last_refresh_failed_at && ageSinceSuccess >= 6 * 3600000 &&
      (ageSinceSuccess >= 24 * 3600000 || ageSinceAttempt >= 6 * 3600000))));
  logWeatherDiagnostic("daily_cache_decision", traceId, "daily_cache_lookup", {
    cache_row_present: Boolean(previous),
    cache_hit: Boolean(usable),
    cache_miss: !usable,
    refresh_required: shouldRefresh,
    refresh_suppressed: eligibilityBlocksRefresh || failedRecently,
    eligibility_reason: cachedEligibility ?? "unknown",
    ...diagnosticTargetFields,
  }, true, sessionCorrelationId);

  if (shouldRefresh) {
    try {
      const coords = await getCoordinates(admin, candidate.placeId, traceId);
      if (!cachedTimezone) {
        const destinationTimezone = await getDestinationTimezone(
          coords.latitude, coords.longitude, traceId, sessionCorrelationId,
        );
        const initialEligibility = getDestinationLocalEligibility(
          new Date(), candidate.forecastDate, candidate.arrivalTime, destinationTimezone,
        );
        if (initialEligibility !== "eligible") {
          return {
            request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
            status: initialEligibility === "long_range" ? "long_range" : "ineligible",
            ...(initialEligibility === "long_range" ? {} : { refresh_stopped: true }),
            message: initialEligibility === "date_passed" || initialEligibility === "arrival_passed"
              ? "預報已超過有效期限，系統已停止更新天氣資料"
              : "尚未開放天氣預報",
          };
        }
      }
      const { data: token, error: leaseError } = await admin.rpc("tc_weather_claim_lease", {
        p_place_id: candidate.placeId, p_forecast_date: candidate.forecastDate,
      });
      logWeatherDiagnostic("lease_claim_result", traceId, "daily_lease_claim", {
        lease_acquired: typeof token === "string" && Boolean(token),
        lease_error: Boolean(leaseError),
        lease_scope: "daily",
        database_code: leaseError?.code ?? null,
      }, true, sessionCorrelationId);
      if (leaseError) throw new Error("WEATHER_LEASE_FAILED");
      if (typeof token === "string" && token) {
        try {
          const forecast = await fetchForecast(
            coords.latitude, coords.longitude, candidate.forecastDate, traceId, sessionCorrelationId, providerGroupRef,
          );
          const destinationEligibility = getDestinationLocalEligibility(
            new Date(), candidate.forecastDate, candidate.arrivalTime, forecast.timezone,
          );
          if (destinationEligibility !== "eligible") {
            const ineligible = destinationEligibility === "date_passed" || destinationEligibility === "arrival_passed";
            await admin.rpc("tc_weather_release_lease", {
              p_place_id: candidate.placeId, p_forecast_date: candidate.forecastDate, p_token: token,
              p_success: false, p_error: ineligible ? "ARRIVAL_TIME_PASSED" : "FORECAST_OUT_OF_RANGE",
            });
            return {
              request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
              status: ineligible ? "ineligible" : "long_range",
              ...(ineligible ? { refresh_stopped: true } : {}),
              message: ineligible
                ? "預報已超過有效期限，系統已停止更新天氣資料"
                : "尚未開放天氣預報",
            };
          }
          // Capture predicate diagnostics immediately before the release RPC. Log booleans only:
          // never log Place IDs, coordinates, lease tokens, raw errors, or forecast payloads.
          const [releaseRowResult, releaseCoordinatesResult] = await Promise.all([
            admin.from("weather_daily_forecasts")
              .select("refresh_lease_token, latitude, longitude")
              .eq("place_id", candidate.placeId).eq("forecast_date", candidate.forecastDate).maybeSingle(),
            admin.from("weather_place_coordinates")
              .select("latitude, longitude, status, expires_at")
              .eq("place_id", candidate.placeId).maybeSingle(),
          ]);
          const releaseRow = releaseRowResult.data;
          const releaseCoordinates = releaseCoordinatesResult.data;
          const releaseDiagnostics = {
            row_exists: Boolean(releaseRow),
            lease_token_matches: releaseRow?.refresh_lease_token === token,
            coordinate_row_exists: Boolean(releaseCoordinates),
            coordinate_status_valid: releaseCoordinates?.status === "valid",
            coordinate_not_expired: Boolean(releaseCoordinates?.expires_at &&
              Date.parse(releaseCoordinates.expires_at) > Date.now()),
            forecast_latitude_matches_coordinate_cache: releaseRow?.latitude === releaseCoordinates?.latitude,
            forecast_longitude_matches_coordinate_cache: releaseRow?.longitude === releaseCoordinates?.longitude,
            payload_latitude_matches_coordinate_cache: coords.latitude === releaseCoordinates?.latitude,
            payload_longitude_matches_coordinate_cache: coords.longitude === releaseCoordinates?.longitude,
            forecast_timezone_present: typeof forecast.timezone === "string" && forecast.timezone.length > 0,
            forecast_source_url_valid: typeof forecast.source_url === "string" &&
              forecast.source_url.startsWith("https://open-meteo.com/en/docs"),
            forecast_weather_code_present: typeof forecast.weather_code === "number",
            forecast_temperature_max_present: typeof forecast.temperature_2m_max === "number",
            forecast_temperature_min_present: typeof forecast.temperature_2m_min === "number",
            forecast_precipitation_probability_present:
              typeof forecast.precipitation_probability_max === "number",
            diagnostic_query_error: Boolean(releaseRowResult.error || releaseCoordinatesResult.error),
          };
          const { data: releaseSucceeded, error: releaseError } = await admin.rpc("tc_weather_release_lease", {
            p_place_id: candidate.placeId, p_forecast_date: candidate.forecastDate, p_token: token,
            p_success: true, p_forecast: { ...forecast, ...coords },
          });
          // Keep SQL/RPC errors distinct from a successful RPC returning false.
          if (releaseError || releaseSucceeded !== true) {
            const [postRowResult, postCoordinatesResult] = await Promise.all([
              admin.from("weather_daily_forecasts")
                .select("refresh_lease_token, latitude, longitude, fetched_at, timezone, source_url")
                .eq("place_id", candidate.placeId).eq("forecast_date", candidate.forecastDate).maybeSingle(),
              admin.from("weather_place_coordinates")
                .select("latitude, longitude, status, expires_at")
                .eq("place_id", candidate.placeId).maybeSingle(),
            ]);
            const postRow = postRowResult.data;
            const postCoordinates = postCoordinatesResult.data;
            const postReleaseDiagnostics = {
              post_row_exists: Boolean(postRow),
              post_lease_token_matches: postRow?.refresh_lease_token === token,
              post_fetched_at_present: Boolean(postRow?.fetched_at),
              post_timezone_present: typeof postRow?.timezone === "string" && postRow.timezone.length > 0,
              post_source_url_present: typeof postRow?.source_url === "string" && postRow.source_url.length > 0,
              post_coordinate_row_exists: Boolean(postCoordinates),
              post_coordinate_status_valid: postCoordinates?.status === "valid",
              post_coordinate_not_expired: Boolean(postCoordinates?.expires_at &&
                Date.parse(postCoordinates.expires_at) > Date.now()),
              post_forecast_latitude_matches_coordinate_cache: postRow?.latitude === postCoordinates?.latitude,
              post_forecast_longitude_matches_coordinate_cache: postRow?.longitude === postCoordinates?.longitude,
              post_payload_latitude_matches_coordinate_cache: coords.latitude === postCoordinates?.latitude,
              post_payload_longitude_matches_coordinate_cache: coords.longitude === postCoordinates?.longitude,
              post_diagnostic_query_error: Boolean(postRowResult.error || postCoordinatesResult.error),
            };
            logWeatherDiagnostic("forecast_cache_release_failed", traceId, "forecast_cache_write", {
              error_code: releaseError ? "WEATHER_CACHE_RELEASE_RPC_ERROR" : "WEATHER_CACHE_RELEASE_RETURNED_FALSE",
              database_code: releaseError?.code ?? null,
              rpc_returned_true: releaseSucceeded === true,
              ...releaseDiagnostics,
              ...postReleaseDiagnostics,
            }, false, sessionCorrelationId);
            throw new Error("WEATHER_CACHE_WRITE_FAILED");
          }
        } catch (error) {
          const errorCode = safeErrorCode(error);
          diagnosticCode = errorCode;
          logWeatherDiagnostic("forecast_refresh_failed", traceId, "forecast_fetch_or_cache_write", {
            error_code: errorCode,
          }, false, sessionCorrelationId);
          const { data: failureReleaseSucceeded, error: releaseError } = await admin.rpc("tc_weather_release_lease", {
            p_place_id: candidate.placeId, p_forecast_date: candidate.forecastDate, p_token: token,
            p_success: false, p_error: errorCode,
          });
          if (releaseError || failureReleaseSucceeded !== true) {
            logWeatherDiagnostic("forecast_lease_release_failed", traceId, "forecast_lease_release", {
              error_code: "WEATHER_LEASE_RELEASE_FAILED",
              database_code: releaseError?.code ?? null,
              rpc_returned_true: failureReleaseSucceeded === true,
            }, false, sessionCorrelationId);
          }
        }
      } else {
        leaseBusy = true;
      }
    } catch (error) {
      diagnosticCode = safeErrorCode(error);
      logWeatherDiagnostic("forecast_refresh_failed", traceId, "coordinate_or_lease", {
        error_code: diagnosticCode,
      }, false, sessionCorrelationId);
    }
  }

  const { data: latest } = await admin.from("weather_daily_forecasts").select("*")
    .eq("place_id", candidate.placeId).eq("forecast_date", candidate.forecastDate).maybeSingle();
  const { data: currentCoordinates } = await admin.from("weather_place_coordinates")
    .select("latitude, longitude, status, expires_at")
    .eq("place_id", candidate.placeId).maybeSingle();
  const coordinatesMatch = currentCoordinates?.status === "valid" &&
    isCoordinate(currentCoordinates.latitude, currentCoordinates.longitude) &&
    currentCoordinates.expires_at && Date.parse(currentCoordinates.expires_at) > Date.now() &&
    latest?.latitude === currentCoordinates.latitude && latest?.longitude === currentCoordinates.longitude;
  const stillUsable = Boolean(coordinatesMatch && latest?.fetched_at &&
    Date.parse(latest.fetched_at) > Date.now() - 48 * 3600000 &&
    typeof latest.timezone === "string" && latest.timezone.length > 0);
  logWeatherDiagnostic("daily_cache_result", traceId, "daily_cache_readback", {
    cache_hit: stillUsable,
    cache_miss: !stillUsable,
    lease_busy: leaseBusy,
    refresh_required: shouldRefresh,
  }, true, sessionCorrelationId);
  if (!stillUsable && eligibilityBlocksRefresh) return {
    request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
    status: cachedEligibility === "long_range" ? "long_range" : "ineligible",
    ...(cachedEligibility === "long_range" ? {} : { refresh_stopped: true }),
    message: cachedEligibility === "long_range"
      ? "尚未開放天氣預報"
      : "預報已超過有效期限，系統已停止更新天氣資料",
  };
  if (!stillUsable && leaseBusy) return {
    request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
    status: "waiting", message: "天氣資料正在更新，請稍候",
    diagnostic_code: WEATHER_REFRESH_IN_PROGRESS,
    ...diagnosticFields(),
  };
  if (!stillUsable) return {
    request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
    status: "unavailable", message: "暫時無法取得天氣",
    diagnostic_code: diagnosticCode ?? (
      failedRecently ? WEATHER_REFRESH_COOLDOWN : WEATHER_CACHE_UNAVAILABLE
    ),
    ...diagnosticFields(),
  };
  const isStale = Date.parse(latest.fetched_at) <= Date.now() - 24 * 3600000;
  return {
    request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
    status: isStale ? "stale" : "fresh", fetched_at: latest.fetched_at, timezone: latest.timezone,
    ...(eligibilityBlocksRefresh ? { refresh_stopped: true } : {}),
    latitude: latest.latitude, longitude: latest.longitude, source_url: latest.source_url,
    weather: {
      weather_code: latest.weather_code,
      temperature_2m_max: latest.temperature_2m_max,
      temperature_2m_min: latest.temperature_2m_min,
      precipitation_probability_max: latest.precipitation_probability_max,
    },
    ...(eligibilityBlocksRefresh
      ? cachedEligibility === "date_passed" || cachedEligibility === "arrival_passed"
        ? { message: "預報已超過有效期限，目前顯示的是歷史資料" }
        : cachedEligibility === "long_range"
          ? { message: "目前為長期預報，請於出發前再次確認天氣" }
          : {}
      : latest.last_refresh_failed_at && isStale ? { message: "更新失敗，顯示上次資料" } : {}),
  };
};

interface IntervalTargetData {
  row: Record<string, unknown> | null;
  leaseBusy: boolean;
  diagnosticCode?: string;
}

const withSharedIntervalTarget = createTargetPromiseCache<IntervalTargetData>();

const getIntervalTargetData = (
  admin: WeatherSupabaseClient,
  placeId: string,
  forecastDate: string,
  destinationTimezone: string,
  traceId: string,
  allowRefresh: boolean,
  sessionCorrelationId: string | null = null,
  providerGroupRef?: string,
): Promise<IntervalTargetData> => {
  const key = `${placeId}|${forecastDate}`;
  return withSharedIntervalTarget(key, async (): Promise<IntervalTargetData> => {
    let diagnosticCode: string | undefined;
    let leaseBusy = false;
    try {
      const coords = await getCoordinates(admin, placeId, traceId);
      const { data: previous, error: readError } = await admin.from("weather_interval_forecasts")
        .select("*").eq("place_id", placeId).eq("forecast_date", forecastDate).maybeSingle();
      if (readError) {
        logWeatherDiagnostic("interval_cache_read_failed", traceId, "interval_cache_lookup", {
          database_code: readError.code ?? null,
        }, true, sessionCorrelationId);
        throw new Error("WEATHER_CACHE_READ_FAILED");
      }
      const now = Date.now();
      const coordinatesMatch = previous?.latitude === coords.latitude &&
        previous?.longitude === coords.longitude;
      const ageSinceSuccess = previous?.fetched_at
        ? now - Date.parse(previous.fetched_at)
        : Number.POSITIVE_INFINITY;
      const ageSinceAttempt = previous?.last_refresh_attempt_at
        ? now - Date.parse(previous.last_refresh_attempt_at)
        : Number.POSITIVE_INFINITY;
      const failedRecently = Boolean(previous?.last_refresh_failed_at &&
        Date.parse(previous.last_refresh_failed_at) > now - 3600000);
      const usable = Boolean(coordinatesMatch && previous?.fetched_at &&
        ageSinceSuccess < 48 * 3600000 &&
        typeof previous.timezone === "string" && previous.timezone.length > 0);
      const shouldRefresh = allowRefresh && !failedRecently &&
        (!usable || (Boolean(previous?.last_refresh_failed_at) && !failedRecently) ||
          (!previous?.last_refresh_failed_at && ageSinceSuccess >= 6 * 3600000 &&
            (ageSinceSuccess >= 24 * 3600000 || ageSinceAttempt >= 6 * 3600000)));
      logWeatherDiagnostic("interval_cache_decision", traceId, "interval_cache_lookup", {
        cache_row_present: Boolean(previous),
        cache_hit: usable,
        cache_miss: !usable,
        refresh_required: shouldRefresh,
        refresh_suppressed: !allowRefresh || failedRecently,
      }, true, sessionCorrelationId);

      if (shouldRefresh) {
        const { data: token, error: leaseError } = await admin.rpc("tc_weather_interval_claim_lease", {
          p_place_id: placeId,
          p_forecast_date: forecastDate,
        });
        logWeatherDiagnostic("lease_claim_result", traceId, "interval_lease_claim", {
          lease_acquired: typeof token === "string" && Boolean(token),
          lease_error: Boolean(leaseError),
          lease_scope: "interval",
          database_code: leaseError?.code ?? null,
        }, true, sessionCorrelationId);
        if (leaseError) throw new Error("WEATHER_LEASE_FAILED");
        if (typeof token === "string" && token) {
          const { data: afterClaim, error: afterClaimError } = await admin.from("weather_interval_forecasts")
            .select("latitude, longitude, fetched_at, last_refresh_failed_at")
            .eq("place_id", placeId).eq("forecast_date", forecastDate).maybeSingle();
          if (afterClaimError) throw new Error("WEATHER_CACHE_READ_FAILED");
          const refreshedAfterInitialRead = Boolean(
            afterClaim?.latitude === coords.latitude &&
            afterClaim?.longitude === coords.longitude &&
            afterClaim?.fetched_at &&
            Date.now() - Date.parse(afterClaim.fetched_at) < 6 * 3600000 &&
            !afterClaim.last_refresh_failed_at
          );
          // Another Edge isolate may have completed its refresh between our first read and lease claim.
          // In that race, skip the duplicate HTTP call; the short lease expires naturally.
          if (refreshedAfterInitialRead) {
            logWeatherDiagnostic("interval_refresh_skipped_after_lease", traceId, "interval_cache_recheck", {
              cache_hit: true,
              refresh_required: false,
            }, true, sessionCorrelationId);
          } else {
            try {
              const forecast = await fetchOpenMeteoHourly(
                coords.latitude,
                coords.longitude,
                forecastDate,
                destinationTimezone,
                createObservedOpenMeteoFetcher(traceId, "interval_hourly", sessionCorrelationId, providerGroupRef),
              );
              const { data: released, error: releaseError } = await admin.rpc(
                "tc_weather_interval_release_lease",
                {
                  p_place_id: placeId,
                  p_forecast_date: forecastDate,
                  p_token: token,
                  p_success: true,
                  p_forecast: {
                    latitude: forecast.latitude,
                    longitude: forecast.longitude,
                    timezone: forecast.timezone,
                    source_url: forecast.source_url,
                    hourly_data: forecast.hourly_data,
                  },
                },
              );
              if (releaseError || released !== true) throw new Error("WEATHER_CACHE_WRITE_FAILED");
            } catch (error) {
              const errorCode = safeErrorCode(error);
              diagnosticCode = errorCode;
              const { data: released, error: releaseError } = await admin.rpc(
                "tc_weather_interval_release_lease",
                {
                  p_place_id: placeId,
                  p_forecast_date: forecastDate,
                  p_token: token,
                  p_success: false,
                  p_error: errorCode,
                },
              );
              if (releaseError || released !== true) {
                logWeatherDiagnostic("interval_lease_release_failed", traceId, "interval_lease_release", {
                  error_code: "WEATHER_LEASE_RELEASE_FAILED",
                  database_code: releaseError?.code ?? null,
                  rpc_returned_true: released === true,
                }, false, sessionCorrelationId);
              }
            }
          }
        } else {
          leaseBusy = true;
        }
      }
      const { data: latest, error: latestError } = await admin.from("weather_interval_forecasts")
        .select("*").eq("place_id", placeId).eq("forecast_date", forecastDate).maybeSingle();
      if (latestError) throw new Error("WEATHER_CACHE_READ_FAILED");
      return { row: latest as Record<string, unknown> | null, leaseBusy, diagnosticCode };
    } catch (error) {
      diagnosticCode = safeErrorCode(error);
      logWeatherDiagnostic("interval_forecast_failed", traceId, "interval_cache_or_fetch", {
        error_code: diagnosticCode,
      }, false, sessionCorrelationId);
      const { data: latest } = await admin.from("weather_interval_forecasts")
        .select("*").eq("place_id", placeId).eq("forecast_date", forecastDate).maybeSingle();
      return { row: latest as Record<string, unknown> | null, leaseBusy, diagnosticCode };
    }
  });
};

const getIntervalForecastForCandidate = async (
  admin: WeatherSupabaseClient,
  candidate: Candidate,
  traceId: string = crypto.randomUUID(),
  scheduled = false,
  sessionCorrelationId: string | null = null,
): Promise<WeatherResult> => {
  const requestId = candidate.cardId;
  const diagnosticTargetFields = {
    ...(candidate.diagnosticTargetRef ? { diagnostic_target_ref: candidate.diagnosticTargetRef } : {}),
    ...(candidate.providerGroupRef ? { provider_group_ref: candidate.providerGroupRef } : {}),
  };
  const arrivalHour = getWeatherTimeHour(candidate.arrivalTime);
  const departureHour = getWeatherTimeHour(candidate.departureTime || candidate.arrivalTime);
  if (arrivalHour === null || departureHour === null || departureHour < arrivalHour) {
    return {
      request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
      status: "unavailable", message: "卡片時間格式無效",
      diagnostic_code: "INVALID_INTERVAL",
    };
  }

  const { data: cached, error: cacheError } = await admin.from("weather_interval_forecasts")
    .select("*").eq("place_id", candidate.placeId).eq("forecast_date", candidate.forecastDate).maybeSingle();
  if (cacheError) {
    logWeatherDiagnostic("interval_cache_read_failed", traceId, "interval_cache_lookup", {
      database_code: cacheError.code ?? null,
    }, true, sessionCorrelationId);
    return {
      request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
      status: "unavailable", message: "暫時無法取得天氣",
      diagnostic_code: "WEATHER_CACHE_READ_FAILED",
    };
  }

  let currentCoordinates: { latitude: number; longitude: number };
  try {
    currentCoordinates = await getCoordinates(admin, candidate.placeId, traceId);
  } catch (error) {
    return {
      request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
      status: "unavailable", message: "暫時無法取得天氣",
      diagnostic_code: safeErrorCode(error),
    };
  }
  const cachedCoordinatesMatch = cached?.latitude === currentCoordinates.latitude &&
    cached?.longitude === currentCoordinates.longitude;
  let eligibilityTimezone = cachedCoordinatesMatch && typeof cached?.fetched_at === "string" &&
      typeof cached?.timezone === "string" && cached.timezone.length > 0
    ? cached.timezone
    : null;
  if (!eligibilityTimezone) {
    try {
      eligibilityTimezone = await getDestinationTimezone(
        currentCoordinates.latitude, currentCoordinates.longitude, traceId, sessionCorrelationId,
      );
    } catch (error) {
      return {
        request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
        status: "unavailable", message: "暫時無法取得天氣",
        diagnostic_code: safeErrorCode(error),
      };
    }
  }

  const eligibility = getDestinationLocalEligibility(
    new Date(), candidate.forecastDate, candidate.arrivalTime, eligibilityTimezone,
  );
  const eligibilityBlocksRefresh = eligibility !== "eligible";
  const cachedUsable = Boolean(cachedCoordinatesMatch && cached?.fetched_at &&
    Date.parse(cached.fetched_at) > Date.now() - 48 * 3600000 &&
    typeof cached.timezone === "string" && cached.timezone.length > 0 &&
    isRecord(cached.hourly_data));
  if (eligibilityBlocksRefresh) {
    logWeatherDiagnostic("interval_cache_decision", traceId, "interval_eligibility_cache", {
      cache_row_present: Boolean(cached),
      cache_hit: cachedUsable,
      cache_miss: !cachedUsable,
      refresh_required: false,
      refresh_suppressed: true,
      eligibility_reason: eligibility,
      ...diagnosticTargetFields,
    }, true, sessionCorrelationId);
  }
  if (eligibilityBlocksRefresh && !cachedUsable) {
    const expired = eligibility === "date_passed" || eligibility === "arrival_passed";
    return {
      request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
      status: expired ? "ineligible" : "long_range",
      ...(expired ? { refresh_stopped: true } : {}),
      message: expired ? "預報已超過有效期限，系統已停止更新天氣資料" : "尚未開放天氣預報",
    };
  }

  const target: IntervalTargetData = eligibilityBlocksRefresh
    ? { row: cached as Record<string, unknown> | null, leaseBusy: false }
    : await getIntervalTargetData(
      admin, candidate.placeId, candidate.forecastDate, eligibilityTimezone, traceId, true, sessionCorrelationId, candidate.providerGroupRef,
    );
  const row = target.row;
  const stillUsable = Boolean(row?.fetched_at &&
    Date.parse(String(row.fetched_at)) > Date.now() - 48 * 3600000 &&
    row.latitude === currentCoordinates.latitude &&
    row.longitude === currentCoordinates.longitude &&
    typeof row.timezone === "string" && row.timezone.length > 0 &&
    isRecord(row.hourly_data));
  if (!row?.fetched_at || !stillUsable || !isRecord(row.hourly_data) ||
    typeof row.timezone !== "string" || !row.timezone) {
    if (target.leaseBusy) return {
      request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
      status: "waiting", message: "天氣資料正在更新，請稍候",
      diagnostic_code: WEATHER_REFRESH_IN_PROGRESS,
    };
    return {
      request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
      status: "unavailable", message: "暫時無法取得天氣",
      diagnostic_code: target.diagnosticCode ?? WEATHER_CACHE_UNAVAILABLE,
    };
  }

  const finalEligibility = getDestinationLocalEligibility(
    new Date(), candidate.forecastDate, candidate.arrivalTime, row.timezone,
  );
  const finalEligibilityBlocksRefresh = finalEligibility !== "eligible";
  if (finalEligibilityBlocksRefresh && Date.parse(String(row.fetched_at)) <= Date.now() - 48 * 3600000) {
    return {
      request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
      status: finalEligibility === "long_range" ? "long_range" : "ineligible",
      ...(finalEligibility === "long_range" ? {} : { refresh_stopped: true }),
      message: finalEligibility === "long_range" ? "尚未開放天氣預報" : "預報已超過有效期限，系統已停止更新天氣資料",
    };
  }

  try {
    const summary = calculateIntervalSummary(
      row.hourly_data as unknown as Parameters<typeof calculateIntervalSummary>[0],
      row.timezone,
      candidate.forecastDate,
      arrivalHour,
      departureHour,
    );
    if (scheduled) {
      await admin.rpc("tc_weather_interval_mark_scheduled_refresh", {
        p_place_id: candidate.placeId,
        p_forecast_date: candidate.forecastDate,
      });
    }
    const stale = Date.parse(String(row.fetched_at)) <= Date.now() - 24 * 3600000;
    return {
      request_id: requestId,
      place_id: candidate.placeId,
      forecast_date: candidate.forecastDate,
      status: stale ? "stale" : "fresh",
      fetched_at: String(row.fetched_at),
      timezone: row.timezone,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      source_url: typeof row.source_url === "string" ? row.source_url : undefined,
      weather: {
        weather_code: summary.weather_code,
        temperature_2m_max: summary.temperature_2m_max,
        temperature_2m_min: summary.temperature_2m_min,
        precipitation_probability_max: summary.precipitation_probability_max,
      },
      forecast_type: "interval",
      interval_start_hour: arrivalHour,
      interval_end_hour: departureHour,
      ...(finalEligibilityBlocksRefresh ? { refresh_stopped: true } : {}),
      ...(target.diagnosticCode && stale ? { message: "更新失敗，顯示上次資料" } : {}),
    };
  } catch (error) {
    return {
      request_id: requestId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
      status: "unavailable", message: "區段天氣資料不完整，請稍後重試",
      diagnostic_code: error instanceof Error ? error.message : "INTERVAL_SUMMARY_FAILED",
    };
  }
};

const handleRequest = async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  // Keep backend invocation identity separate from frontend Session correlation.
  const invocationId = crypto.randomUUID();
  let correlationId: string | null = null;
  let edgeRequestId: string | null = null;
  let stage = "environment_configuration";
  try {
    const url = env("SUPABASE_URL");
    const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? env("SUPABASE_PUBLISHABLE_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? env("SUPABASE_SECRET_KEY");
    const admin = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } }) as WeatherSupabaseClient;
    const cronSecret = Deno.env.get("WEATHER_CRON_SECRET");
    const providedCronSecret = request.headers.get("x-weather-cron-secret");
    stage = "request_authorization";
    if (providedCronSecret) {
      if (!cronSecret || providedCronSecret !== cronSecret) return json({ error: "UNAUTHORIZED" }, 401);
      const { data: trips, error } = await admin.from("trips").select("id, departure_date, content").limit(500);
      if (error) return json({ error: "TRIP_SCAN_FAILED" }, 500);
      const candidates: Candidate[] = [];
      for (const trip of trips ?? []) {
        const content = isRecord(trip.content) ? trip.content : {};
        const daysData = isRecord(content.daysData) ? content.daysData : {};
        for (const [dayKey, cards] of Object.entries(daysData)) {
          const dayNumber = Number(dayKey);
          if (!Number.isInteger(dayNumber) || dayNumber < 1 || !Array.isArray(cards)) continue;
          for (const card of cards) {
            const candidate = makeCandidate(trip.id, trip.departure_date, dayNumber, card);
            if (candidate) {
              // The cron scan has no destination timezone until the weather cache is consulted.
              // Include the adjacent UTC dates conservatively; getForecastForCandidate makes the
              // authoritative 0–10 day decision in the destination timezone.
              const utcDaysAhead = dateDistance(new Date().toISOString().slice(0, 10), candidate.forecastDate);
              if (utcDaysAhead >= -1 && utcDaysAhead <= 11) candidates.push(candidate);
            }
          }
        }
      }
      const results: WeatherResult[] = [];
      const dailyCandidates = candidates.filter((candidate) => !candidate.arrivalTime);
      const intervalCandidates = candidates.filter((candidate) => Boolean(candidate.arrivalTime));
      const unique = new Map<string, Candidate>();
      for (const candidate of dailyCandidates) {
        const key = `${candidate.placeId}|${candidate.forecastDate}`;
        unique.set(key, preferSharedTargetCandidate(unique.get(key), candidate));
      }
      const targets = [...unique.values()];
      for (let batchOffset = 0; batchOffset < targets.length; batchOffset += 10) {
        const batch = targets.slice(batchOffset, batchOffset + 10);
        for (let concurrencyOffset = 0; concurrencyOffset < batch.length; concurrencyOffset += 5) {
          const group = batch.slice(concurrencyOffset, concurrencyOffset + 5);
          const groupResults = await Promise.all(group.map(async (candidate) => {
            const { data: trip } = await admin.from("trips").select("id, departure_date, content").eq("id", candidate.tripId).maybeSingle();
            if (!trip || !getStoredCandidate(trip as Record<string, unknown>, candidate)) return null;
            const result = await getForecastForCandidate(admin, candidate);
            await admin.rpc("tc_weather_mark_scheduled_refresh", {
              p_place_id: candidate.placeId,
              p_forecast_date: candidate.forecastDate,
            });
            return result;
          }));
          results.push(...groupResults.filter((result): result is WeatherResult => result !== null));
        }
      }
      for (let offset = 0; offset < intervalCandidates.length; offset += 10) {
        const group = intervalCandidates.slice(offset, offset + 10);
        const groupResults = await Promise.all(group.map(async (candidate) => {
          const { data: trip } = await admin.from("trips").select("id, departure_date, content")
            .eq("id", candidate.tripId).maybeSingle();
          if (!trip || !getStoredCandidate(trip as Record<string, unknown>, candidate)) return null;
          return withTimeout(
            getIntervalForecastForCandidate(admin, candidate, crypto.randomUUID(), true),
            WEATHER_CANDIDATE_TIMEOUT_MS,
            "WEATHER_REQUEST_TIMEOUT",
          ).catch((error) => ({
            request_id: candidate.cardId,
            place_id: candidate.placeId,
            forecast_date: candidate.forecastDate,
            status: "unavailable" as const,
            message: "暫時無法取得天氣",
            diagnostic_code: safeErrorCode(error),
          }));
        }));
        results.push(...groupResults.filter((result): result is WeatherResult => result !== null));
      }
      return json({ results });
    }

    const authorization = request.headers.get("authorization");
    if (!authorization) return json({ error: "UNAUTHORIZED" }, 401);
    const scoped = createClient(url, publishableKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    }) as WeatherSupabaseClient;
    stage = "request_body_validation";
    const body = await request.json();
    if (!isRecord(body) || typeof body.trip_id !== "string" || !body.trip_id.trim()) return json({ error: "INVALID_REQUEST" }, 400);
    correlationId = isCorrelationId(body.correlation_id) ? body.correlation_id : null;
    edgeRequestId = correlationId && Deno.env.get("WEATHER_DIAGNOSTICS_ENABLED") === "true" && isDiagnosticOpaqueRef(body.edge_request_id)
      ? body.edge_request_id
      : null;
    logWeatherDiagnostic("weather_request_received", correlationId ?? invocationId, "request_body_validation", {
      request_item_count: Array.isArray(body.items) ? Math.min(body.items.length, 100) : 0,
      correlation_id_supplied: isCorrelationId(body.correlation_id),
      ...(edgeRequestId ? { edge_request_id: edgeRequestId } : {}),
    }, true, correlationId);
    stage = "trip_read";
    const { data: trip, error: tripError } = await withTimeout(
      scoped.from("trips").select("id, departure_date, content").eq("id", body.trip_id).maybeSingle(),
      WEATHER_TRIP_READ_TIMEOUT_MS,
      "WEATHER_REQUEST_TIMEOUT",
    );
    if (tripError || !trip) return json({ error: "TRIP_NOT_READABLE" }, 403);
    const traceId = correlationId ?? invocationId;
    const requestedItems = Array.isArray(body.items) ? body.items : [];
    const candidates: Candidate[] = [];
    const rejectedItems: WeatherResult[] = [];
    const providerGroupRefs = new Map<string, string>();
    for (const item of requestedItems.slice(0, 100)) {
      if (!isRecord(item) || !Number.isInteger(item.day_number) || !isValidDate(item.forecast_date) ||
        typeof item.card_id !== "string" || typeof item.place_id !== "string") {
        const invalidTargetRef = isRecord(item) && isDiagnosticOpaqueRef(item.diagnostic_target_ref)
          ? item.diagnostic_target_ref
          : undefined;
        if (correlationId && invalidTargetRef) logWeatherDiagnostic("weather_target_validation_result", traceId, "target_validation", {
          diagnostic_target_ref: invalidTargetRef,
          ...(edgeRequestId ? { edge_request_id: edgeRequestId } : {}),
          validation_result: "rejected",
          validation_reason: "invalid_request_item",
        }, true, correlationId);
        continue;
      }
      const candidate: Candidate = {
        tripId: trip.id, dayNumber: item.day_number as number, cardId: item.card_id,
        placeId: item.place_id, forecastDate: item.forecast_date, arrivalTime: "", departureTime: "",
      };
      const validation = getStoredCandidateValidation(trip as Record<string, unknown>, candidate);
      const verified = validation.candidate;
      const timeSnapshotMatches = Boolean(verified && matchesStoredWeatherCardTimeSnapshot(
        verified, item.arrival_time, item.departure_time,
      ));
      const diagnosticTargetRef = isDiagnosticOpaqueRef(item.diagnostic_target_ref)
        ? item.diagnostic_target_ref
        : undefined;
      const providerGroupKey = `${verified?.arrivalTime ? "interval" : "daily"}|${candidate.placeId}|${candidate.forecastDate}`;
      const providerGroupRef = correlationId && verified
        ? (providerGroupRefs.get(providerGroupKey) ?? createWeatherProviderGroupRef())
        : undefined;
      if (correlationId && providerGroupRef) providerGroupRefs.set(providerGroupKey, providerGroupRef);
      if (verified && timeSnapshotMatches) {
        const accepted = { ...verified, diagnosticTargetRef, providerGroupRef };
        candidates.push(accepted);
        if (correlationId) logWeatherDiagnostic("weather_target_validation_result", traceId, "target_validation", {
          diagnostic_target_ref: diagnosticTargetRef ?? null,
          ...(edgeRequestId ? { edge_request_id: edgeRequestId } : {}),
          provider_group_ref: providerGroupRef ?? null,
          validation_result: "accepted",
          forecast_type: accepted.arrivalTime ? (accepted.arrivalTime === accepted.departureTime ? "arrival_hour" : "interval") : "daily",
        }, true, correlationId);
      } else {
        if (correlationId) logWeatherDiagnostic("weather_target_validation_result", traceId, "target_validation", {
          diagnostic_target_ref: diagnosticTargetRef ?? null,
          ...(edgeRequestId ? { edge_request_id: edgeRequestId } : {}),
          validation_result: "rejected",
          validation_reason: verified ? "time_snapshot_mismatch" : validation.reason ?? "invalid_card_data",
        }, true, correlationId);
        // 不回傳 card／place 內容；只回傳安全診斷碼，避免前端將「卡片不存在」誤判成服務逾時。
        rejectedItems.push({
          request_id: candidate.cardId,
          place_id: candidate.placeId,
          forecast_date: candidate.forecastDate,
          status: "unavailable",
          message: "行程卡片資料尚未同步，請重新載入後再試",
          diagnostic_code: WEATHER_CARD_NOT_FOUND,
          ...(diagnosticTargetRef ? { diagnostic_target_ref: diagnosticTargetRef } : {}),
        });
      }
    }
    const dailyCandidates = candidates.filter((candidate) => !candidate.arrivalTime);
    const intervalCandidates = candidates.filter((candidate) => Boolean(candidate.arrivalTime));
    const allowedTargets = new Set<string>();
    for (const candidate of candidates) {
      const mode = candidate.arrivalTime ? "interval" : "daily";
      const key = `${mode}|${candidate.placeId}|${candidate.forecastDate}`;
      if (allowedTargets.has(key)) continue;
      if (allowedTargets.size < 10) allowedTargets.add(key);
    }
    const unique = new Map<string, Candidate>();
    for (const candidate of dailyCandidates) {
      const key = `${candidate.placeId}|${candidate.forecastDate}`;
      if (allowedTargets.has(`daily|${key}`)) {
        unique.set(key, preferSharedTargetCandidate(unique.get(key), candidate));
      }
    }
    const uniqueResults = new Map<string, WeatherResult>();
    const targets = [...unique.entries()];
    for (let offset = 0; offset < targets.length; offset += 5) {
      const group = targets.slice(offset, offset + 5);
      const groupResults = await Promise.all(group.map(async ([key, candidate]) => {
        const candidateTraceId = traceId;
        try {
          return [key, await withTimeout(
            getForecastForCandidate(admin, candidate, candidateTraceId, correlationId),
            WEATHER_CANDIDATE_TIMEOUT_MS,
            "WEATHER_REQUEST_TIMEOUT",
          )] as const;
        } catch (error) {
          const errorCode = safeErrorCode(error);
          logWeatherDiagnostic("forecast_request_failed", candidateTraceId, "candidate_timeout", {
            error_code: errorCode,
          });
          return [key, {
            request_id: candidate.cardId,
            place_id: candidate.placeId,
            forecast_date: candidate.forecastDate,
            status: "unavailable" as const,
            message: "暫時無法取得天氣",
            diagnostic_code: errorCode,
            trace_id: candidateTraceId,
          }] as const;
        }
      }));
      for (const [key, result] of groupResults) uniqueResults.set(key, result);
    }
    const dailyResults = dailyCandidates.map((candidate) => {
      const result = uniqueResults.get(`${candidate.placeId}|${candidate.forecastDate}`);
      return result ? {
        ...result,
        request_id: candidate.cardId,
        ...(candidate.diagnosticTargetRef ? { diagnostic_target_ref: candidate.diagnosticTargetRef } : {}),
        ...(candidate.providerGroupRef ? { provider_group_ref: candidate.providerGroupRef } : {}),
      } : {
        request_id: candidate.cardId, place_id: candidate.placeId, forecast_date: candidate.forecastDate,
        status: "unavailable" as const, message: "未取得有效天氣回應，請稍後重試",
        ...(candidate.diagnosticTargetRef ? { diagnostic_target_ref: candidate.diagnosticTargetRef } : {}),
        ...(candidate.providerGroupRef ? { provider_group_ref: candidate.providerGroupRef } : {}),
      };
    });
    const intervalTargetKeys = new Set(
      [...allowedTargets]
        .filter((key) => key.startsWith("interval|"))
        .map((key) => key.slice("interval|".length)),
    );
    const intervalTargets = intervalCandidates.filter((candidate) =>
      intervalTargetKeys.has(`${candidate.placeId}|${candidate.forecastDate}`)
    );
    const intervalResults: WeatherResult[] = intervalCandidates
      .filter((candidate) => !intervalTargetKeys.has(`${candidate.placeId}|${candidate.forecastDate}`))
      .map((candidate) => ({
        request_id: candidate.cardId,
        place_id: candidate.placeId,
        forecast_date: candidate.forecastDate,
        status: "unavailable" as const,
        message: "本次預報目標數量過多，請稍後重試",
        diagnostic_code: "WEATHER_BATCH_LIMIT",
        ...(candidate.diagnosticTargetRef ? { diagnostic_target_ref: candidate.diagnosticTargetRef } : {}),
        ...(candidate.providerGroupRef ? { provider_group_ref: candidate.providerGroupRef } : {}),
      }));
    for (let offset = 0; offset < intervalTargets.length; offset += 5) {
      const group = intervalTargets.slice(offset, offset + 5);
      const groupResults = await Promise.all(group.map(async (candidate) => {
        const candidateTraceId = traceId;
        try {
          return await withTimeout(
            getIntervalForecastForCandidate(admin, candidate, candidateTraceId, false, correlationId),
            WEATHER_CANDIDATE_TIMEOUT_MS,
            "WEATHER_REQUEST_TIMEOUT",
          );
        } catch (error) {
          const errorCode = safeErrorCode(error);
          logWeatherDiagnostic("interval_forecast_request_failed", candidateTraceId, "interval_candidate_timeout", {
            error_code: errorCode,
          });
          return {
            request_id: candidate.cardId,
            place_id: candidate.placeId,
            forecast_date: candidate.forecastDate,
            status: "unavailable" as const,
            message: "暫時無法取得天氣",
            diagnostic_code: errorCode,
            trace_id: candidateTraceId,
          };
        }
      }));
      intervalResults.push(...groupResults.map((result, index) => ({
        ...result,
        ...(group[index].diagnosticTargetRef ? { diagnostic_target_ref: group[index].diagnosticTargetRef } : {}),
        ...(group[index].providerGroupRef ? { provider_group_ref: group[index].providerGroupRef } : {}),
      })));
    }
    const responseResults = [...rejectedItems, ...dailyResults, ...intervalResults];
    if (correlationId) for (const result of responseResults) {
      logWeatherDiagnostic("weather_target_result_emitted", traceId, "target_result", {
        diagnostic_target_ref: result.diagnostic_target_ref ?? null,
        ...(edgeRequestId ? { edge_request_id: edgeRequestId } : {}),
        provider_group_ref: result.provider_group_ref ?? null,
        result_status: result.status,
        result_present: Boolean(result.weather),
        forecast_type: result.forecast_type ?? "daily",
      }, true, correlationId);
    }
    return json({
      results: responseResults,
      ...(correlationId ? { correlation_id: correlationId } : {}),
      ...(edgeRequestId ? { edge_request_id: edgeRequestId } : {}),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "WEATHER_SERVICE_FAILED";
    const missingVariable = /^Missing ([A-Z0-9_]+)$/.exec(message)?.[1];
    logWeatherDiagnostic(
      missingVariable ? "environment_variable_missing" : "request_failed",
      correlationId ?? invocationId,
      stage,
      missingVariable
        ? { variable: missingVariable, configured: false, error_code: "WEATHER_SERVICE_NOT_CONFIGURED", ...(edgeRequestId ? { edge_request_id: edgeRequestId } : {}) }
        : { error_code: safeErrorCode(error), ...(edgeRequestId ? { edge_request_id: edgeRequestId } : {}) },
    );
    return json({ error: missingVariable ? "WEATHER_SERVICE_NOT_CONFIGURED" : "WEATHER_SERVICE_FAILED" }, 500);
  }
};

if (import.meta.main) Deno.serve(handleRequest);
export { getCoordinates, safeErrorCode, createObservedOpenMeteoFetcher, handleRequest };
