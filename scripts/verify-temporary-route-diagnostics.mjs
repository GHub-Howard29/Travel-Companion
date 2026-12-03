import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

const diagnostics = await read("src/utils/temporaryRouteDiagnostics.ts");
const versionModal = await read("src/components/VersionInfoModal.tsx");
const itineraryTravel = await read("src/utils/itineraryTravel.ts");
const itineraryOrder = await read("src/utils/itineraryOrder.ts");
const itinerarySync = await read("src/services/itinerarySync.ts");
const itineraryPage = await read("src/components/ItineraryPage.tsx");
const routeService = await read("src/services/travelRouteService.ts");
const tripWorkspace = await read("src/hooks/useTripWorkspace.ts");
const routeEstimateContext = await read("src/utils/routeEstimateDiagnosticContext.ts");
const weatherService = await read("src/services/weatherForecastService.ts");
const weatherEdge = await read("supabase/functions/weather-forecast/index.ts");
const weatherEdgeTests = await read("supabase/functions/weather-forecast/diagnostics.test.ts");

assert.match(diagnostics, /indexedDB\.open/);
assert.match(diagnostics, /MAX_EVENTS_PER_SESSION/);
assert.match(diagnostics, /startDiagnosticSession/);
assert.match(diagnostics, /stopDiagnosticSession/);
assert.match(diagnostics, /diagnostic_session_started/);
assert.match(diagnostics, /stopAndExportRouteDiagnostics/);
assert.match(diagnostics, /exportRouteDiagnosticsSession/);
assert.match(diagnostics, /schemaVersion: 2/);
assert.match(diagnostics, /persistedEventCount/);
assert.match(diagnostics, /rejectedFieldCount/);
assert.match(diagnostics, /download/);
assert.match(diagnostics, /SAFE_DIAGNOSTIC_KEYS/);
assert.match(diagnostics, /key === "generation" \|\| key === "previousGeneration" \|\| key === "nextGeneration"/);
assert.match(diagnostics, /endpointRole: \["origin", "destination"\]/);
assert.match(diagnostics, /registerDiagnosticSessionStopListener/);
assert.doesNotMatch(diagnostics, /supabase|fetch\s*\(/i);

assert.match(versionModal, /BUG 診斷/);
assert.match(versionModal, /開始追蹤/);
assert.match(versionModal, /停止追蹤/);
assert.match(versionModal, /匯出 JSON/);
assert.match(versionModal, /startDiagnosticSession\(/);
assert.match(versionModal, /stopDiagnosticSession\(/);
assert.match(versionModal, /exportRouteDiagnosticsSession\(/);
assert.match(versionModal, /清除本機診斷資料/);

assert.match(itineraryTravel, /saved_estimate_validation/);
assert.match(itineraryTravel, /refs:\s*\{/);
assert.match(itineraryTravel, /cardRef:\s*originCardRef/);
assert.match(itineraryTravel, /placeRef:\s*originPlaceRef/);
assert.doesNotMatch(itineraryTravel, /originCardRef,\s*destinationCardRef/);
assert.match(diagnostics, /refs\?: DiagnosticEventInput\["refs"\]/);
assert.match(itineraryTravel, /transit_time_basis_mismatch/);
assert.match(itineraryTravel, /origin_key_mismatch/);
assert.match(itineraryTravel, /destination_key_mismatch/);
assert.match(itineraryTravel, /travel_estimate_removed/);
assert.match(itineraryPage, /route_estimate_endpoint_observed/);
assert.match(itineraryPage, /endpointRole: "origin"/);
assert.match(itineraryPage, /endpointRole: "destination"/);
for (const callerPattern of [
  /createRouteEstimateSaveDiagnostic\(estimate, origin, destination, "copy-cards-auto-route"/,
  /createRouteEstimateSaveDiagnostic\(item\.travelToNext, item, destination, "time-adjustment"/,
  /createRouteEstimateSaveDiagnostic\(previewEstimate, origin, destination, "manual-save"/,
  /createRouteEstimateSaveDiagnostic\(estimate, origin, destination, "card-save-auto-route"/,
  /createRouteEstimateSaveDiagnostic\(estimate, origin, destination, "card-delete-auto-route"/,
]) assert.match(itineraryPage, callerPattern, `missing endpoint pairing for ${callerPattern}`);
assert.match(itineraryPage, /getTravelNodeIndexes\(committedItems\)/);

assert.match(itineraryOrder, /travel_estimate_invalidated_by_order/);
assert.match(itinerarySync, /travel_estimate_invalidated_by_sync_merge/);

assert.match(itineraryPage, /route_panel_state_changed/);
assert.match(itineraryPage, /route_query_started/);
assert.match(itineraryPage, /route_query_response_ignored/);
assert.match(routeService, /route_edge_request_started/);
assert.match(routeService, /route_edge_response_received/);
assert.match(routeService, /isRouteDiagnosticsActive\(\)/);
assert.match(routeService, /diagnostic_correlation_id: traceId/);
assert.match(routeService, /cached/);

assert.match(tripWorkspace, /appendRouteEstimateReadbackContexts/);
assert.match(tripWorkspace, /consumeRouteEstimateReadbackContexts/);
assert.match(tripWorkspace, /registerDiagnosticSessionStopListener/);
assert.match(tripWorkspace, /cloudSnapshot && isRouteDiagnosticsActive\(\)/);
assert.match(tripWorkspace, /revision: loadRevision/);
assert.doesNotMatch(tripWorkspace, /routeEstimateReadbackContextRef\.current = routeEstimateDiagnostics/);
assert.match(routeEstimateContext, /ROUTE_ESTIMATE_CONTEXT_MAX_COUNT = 100/);
assert.match(routeEstimateContext, /ROUTE_ESTIMATE_CONTEXT_TTL_MS = 10 \* 60 \* 1000/);
assert.match(routeEstimateContext, /expiredContexts/);
assert.match(routeEstimateContext, /rejectedContexts/);
assert.doesNotMatch(routeEstimateContext, /localStorage|indexedDB/);
assert.match(tripWorkspace, /routeEstimateReadbackContextRef\.current = \[\]/);
assert.match(tripWorkspace, /routeEstimateReadbackIncompleteTripsRef\.current\.clear\(\)/);
assert.match(routeEstimateContext, /context\.revision < options\.revision/);
assert.match(routeEstimateContext, /compareRouteEstimatePersistence/);
assert.match(tripWorkspace, /basePresent/);
assert.match(tripWorkspace, /localPresent/);
assert.match(tripWorkspace, /latestPresent/);
assert.match(tripWorkspace, /resolvedPresent/);
assert.match(tripWorkspace, /baseShowWeather/);
assert.match(tripWorkspace, /latestShowWeather/);
assert.match(tripWorkspace, /resolvedShowWeather/);
assert.match(tripWorkspace, /chosenSource/);
assert.match(tripWorkspace, /conflict/);
assert.match(tripWorkspace, /expectedShowWeather/);
assert.match(tripWorkspace, /actualShowWeather/);
assert.match(tripWorkspace, /actualPresent/);
assert.match(tripWorkspace, /readbackOutcome/);
assert.match(tripWorkspace, /readbackVersion\.version/);
assert.match(tripWorkspace, /saveOptions\?\.operationRef/);
assert.match(routeEstimateContext, /baselineEstimate\.expiresAt === cloudEstimate\.expiresAt/);
assert.match(routeEstimateContext, /baselineEstimate\.departureTimeBasis === cloudEstimate\.departureTimeBasis/);
assert.match(routeEstimateContext, /result: "unknown"/);

assert.match(itineraryPage, /weatherCardOperationRefsRef/);
assert.match(itineraryPage, /previousShowWeather/);
assert.match(itineraryPage, /weather_show_weather_save_started/);
assert.match(itineraryPage, /weather_show_weather_save_completed/);
assert.match(itineraryPage, /autoDisableSaveResult\.cloudSynced/);
assert.match(itineraryPage, /autoDisableSaveResult\.localSaved/);
assert.match(itineraryPage, /previousShowWeather/);
assert.match(itineraryPage, /operationRefsByCard/);
assert.match(itineraryPage, /edgeRequestIdsByCard/);
assert.match(weatherService, /WeatherRequestDiagnosticContext/);
assert.match(weatherService, /weather_target_created/);
assert.match(weatherService, /weather_target_dispatched/);
assert.match(weatherService, /weather_local_cache_write/);
assert.match(weatherService, /diagnostic_effect_ref/);
assert.match(weatherService, /diagnostic_operation_ref/);
assert.match(weatherService, /edgeRequestId = correlationId \? createRouteDiagnosticTraceId\(\) : null/);
assert.match(weatherService, /edge_request_id: edgeRequestId/);
assert.match(weatherService, /edgeRequestIdEchoed/);
assert.match(weatherService, /diagnostic_edge_request_id/);
const weatherCachePersistence = weatherService.slice(
  weatherService.indexOf("export const storeWeatherForecastResults"),
  weatherService.indexOf("if (isRouteDiagnosticsActive()) for (const result of results)", weatherService.indexOf("export const storeWeatherForecastResults")),
);
for (const diagnosticField of ["diagnostic_edge_request_id", "diagnostic_effect_ref", "diagnostic_generation", "diagnostic_operation_ref"]) {
  assert.match(weatherCachePersistence, new RegExp(`delete persistedResult\\.${diagnosticField}`), `${diagnosticField} must not be persisted in local weather cache`);
}
assert.match(weatherEdge, /getStoredCandidateValidation/);
for (const reason of ["day_missing", "card_missing", "invalid_card_data", "show_weather_false", "place_missing", "place_mismatch", "forecast_date_mismatch", "time_snapshot_mismatch"]) {
  assert.match(weatherEdge, new RegExp(reason));
}
assert.match(weatherEdge, /edge_request_id: edgeRequestId/);
assert.match(weatherEdgeTests, /Edge ingress, per-target structured logs and response events must share one edgeRequestId/);

console.log("Temporary route diagnostics contract verification passed.");
