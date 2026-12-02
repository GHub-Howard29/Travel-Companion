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

console.log("Temporary route diagnostics contract verification passed.");
