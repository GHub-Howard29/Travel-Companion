import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [diagnostics, weatherService, edgeFunction, hourlyProvider] = await Promise.all([
  read("src/utils/temporaryRouteDiagnostics.ts"),
  read("src/services/weatherForecastService.ts"),
  read("supabase/functions/weather-forecast/index.ts"),
  read("supabase/functions/weather-forecast/open-meteo-hourly.ts"),
]);

for (const key of [
  "cacheDecision", "cacheReason", "triggerReason",
  "batchIndex", "batchCount", "retryAttempt", "durationMs", "httpStatus",
  "resultCount", "forecastType", "cacheHit", "cacheMiss", "refreshRequired",
  "leaseAcquired", "providerDispatched", "responseOk",
]) {
  assert.ok(diagnostics.includes(`"${key}"`), `diagnostic safe-key allowlist must include ${key}`);
}

assert.match(weatherService, /recordRouteDiagnosticEvent/);
assert.match(weatherService, /const diagnosticsActive = isRouteDiagnosticsActive\(\)/);
assert.match(weatherService, /const correlationId = diagnosticsActive \? createRouteDiagnosticTraceId\(\) : null/);
assert.match(weatherService, /correlation_id/);
assert.match(weatherService, /recordRouteDiagnosticEvent\("weather_local_cache_reused"[\s\S]*?\{ traceId: correlationId \}\)/);
assert.match(weatherService, /recordRouteDiagnosticEvent\("weather_local_cache_skipped"[\s\S]*?\{ traceId: correlationId \}\)/);
assert.match(weatherService, /requestTripWeatherBatch\(supabase, tripId, newItems, retryAttempt, correlationId\)/);
assert.match(weatherService, /weather_local_cache_reused/);
assert.match(weatherService, /weather_local_cache_skipped/);
assert.match(weatherService, /weather_target_inflight_reused/);
assert.match(weatherService, /weather_edge_invoke_started/);
assert.match(weatherService, /weather_edge_invoke_succeeded/);
assert.match(weatherService, /weather_edge_invoke_failed/);

assert.match(edgeFunction, /correlation_id/);
assert.match(edgeFunction, /daily_cache_decision/);
assert.match(edgeFunction, /interval_cache_decision/);
assert.match(edgeFunction, /lease_claim_result/);
assert.match(edgeFunction, /open_meteo_http_dispatched/);
assert.match(edgeFunction, /open_meteo_http_response/);
assert.match(edgeFunction, /WEATHER_DIAGNOSTICS_ENABLED/);
assert.match(edgeFunction, /logWeatherDiagnostic\("daily_cache_decision"[\s\S]*?\}, true, sessionCorrelationId\)/);
assert.match(edgeFunction, /logWeatherDiagnostic\("open_meteo_http_dispatched"[\s\S]*?\}, true, sessionCorrelationId\)/);
assert.match(edgeFunction, /!isCorrelationId\(sessionCorrelationId\)/);
assert.match(edgeFunction, /sessionCorrelationId: string \| null = null/);
assert.match(edgeFunction, /correlationId = isCorrelationId\(body\.correlation_id\) \? body\.correlation_id : null/);
assert.match(edgeFunction, /\.\.\.\(correlationId \? \{ correlation_id: correlationId \} : \{\}\)/);
assert.match(edgeFunction, /correlation_id:/);

assert.match(hourlyProvider, /fetcher: typeof fetch = fetch/);
assert.match(hourlyProvider, /fetcher\(url/);

assert.doesNotMatch(
  diagnostics,
  /"tripId"|"trip_id"|"cardId"|"card_id"|"placeId"|"place_id"|"latitude"|"longitude"|"authorization"|"token"/i,
  "diagnostic recorder must not whitelist identifying or secret fields",
);

console.log("Weather request diagnostics contract verification passed.");
