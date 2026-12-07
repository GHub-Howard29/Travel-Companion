import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("src/App.tsx");
const itinerary = read("src/components/ItineraryPage.tsx");
const routeService = read("src/services/travelRouteService.ts");
const routeEdge = read("supabase/functions/travel-route/index.ts");
const failureCopy = read("src/utils/routeEstimateFailure.ts");

assert.match(app, /window\.scrollY > 0/);
assert.match(app, /window\.addEventListener\("scroll", updateVisibility, \{ passive: true \}\)/);
assert.match(app, /window\.scrollTo\(\{ top: 0, behavior: "smooth" \}\)/);
assert.match(app, /aria-label="回到頁面頂端"/);

assert.match(itinerary, /onDrop=\{\(event\) => \{[\s\S]*?handleUserCoverFile\(event\.dataTransfer\.files\?\.\[0\]\)/);
assert.match(itinerary, /onDragOver=\{\(event\) => \{/);
assert.match(itinerary, /MAX_USER_COVER_SOURCE_BYTES/);
assert.match(itinerary, /aria-label="使用相機拍照"/);
assert.match(itinerary, /aria-label="從裝置或圖庫選擇照片"/);
assert.match(itinerary, /border-slate-300 bg-slate-50\/70 hover:border-emerald-300/);
assert.match(itinerary, /<Plus size=\{28\} strokeWidth=\{1\.8\}/);
assert.match(itinerary, /將照片拖放到這裡/);

assert.match(itinerary, /aria-label="選擇交通工具"/);
assert.match(itinerary, /disabled=\{!canManageItinerary \|\| isOrderMode \|\| isClaimingManagedLease\}/);
assert.match(itinerary, /const openTravelPanelFromCard =/);
assert.match(itinerary, /claimManagedTripLease\(\)\.then\(\(claimed\) => \{\s*if \(claimed\) openPanel\(\);/);
assert.match(itinerary, /onClick=\{\(\) => handleRouteBrowse\([\s\S]*?preferredMode[\s\S]*?\)\}/);
assert.match(itinerary, /setActiveTravelSegment\(null\);\s*void closeManageMode\(\);/);
assert.match(itinerary, /getTransitEstimateFailureMessage\(error instanceof RouteFunctionInvokeError \? error\.resultKind : null\)/);

assert.match(routeService, /resultKind: RouteEstimateFailureKind \| null/);
assert.match(routeService, /isRouteEstimateFailureKind\(payload\.resultKind\)/);
assert.match(routeEdge, /resultKind: "no_transit_segment"/);
assert.match(routeEdge, /resultKind: "provider_auth_or_quota"/);
assert.match(routeEdge, /resultKind: "timezone_unavailable"/);
assert.match(routeEdge, /isGoogleRoutesTransitUnsupportedTimeZone\(routeTimeZone\)/);
assert.match(routeEdge, /resultKind: "service_region_restricted"/);
assert.match(routeEdge, /Google Routes API 目前不支援日本的大眾運輸路線資料/);
assert.ok(routeEdge.indexOf("isGoogleRoutesTransitUnsupportedTimeZone(routeTimeZone)") < routeEdge.indexOf("tc_claim_route_query_slot"));
assert.ok(routeEdge.indexOf("isGoogleRoutesTransitUnsupportedTimeZone(routeTimeZone)") < routeEdge.indexOf("route = await requestRoute"));
assert.match(routeEdge, /resultKind: "malformed"/);
assert.match(failureCopy, /resultKind === "service_region_restricted"/);
assert.match(failureCopy, /resultKind === "no_route" \|\| resultKind === "no_transit_segment"/);

console.log("UI-01 regression checks passed.");
