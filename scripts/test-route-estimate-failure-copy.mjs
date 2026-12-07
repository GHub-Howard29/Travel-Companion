import assert from "node:assert/strict";
import { getTransitEstimateFailureMessage } from "../src/utils/routeEstimateFailure.ts";

const region = getTransitEstimateFailureMessage("service_region_restricted");
assert.equal(
  region,
  "Google Routes API 目前不支援日本的大眾運輸路線資料；仍可儲存交通方式，並使用 Google Maps 查看完整路線。",
);

const noRoute = getTransitEstimateFailureMessage("no_route");
assert.match(noRoute, /找不到可用的大眾運輸路線/);
assert.doesNotMatch(noRoute, /地區及系統使用條文限制/);

for (const kind of [
  "provider_unavailable",
  "provider_auth_or_quota",
  "timeout",
  "network_error",
  "malformed",
  "route_request_invalid",
  "provider_request_error",
  "timezone_unavailable",
  "unknown",
  null,
  undefined,
]) {
  const message = getTransitEstimateFailureMessage(kind);
  assert.match(message, /暫時無法取得大眾運輸時間/);
  assert.doesNotMatch(message, /地區及系統使用條文限制/);
}

console.log("Transit failure copy tests passed.");
