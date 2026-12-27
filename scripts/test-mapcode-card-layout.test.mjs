import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync("src/components/ItineraryPage.tsx", "utf8");
const componentStart = source.indexOf("const CollapsibleItineraryDescription =");
const componentEnd = source.indexOf("\n};", componentStart);
assert.ok(componentStart >= 0 && componentEnd > componentStart, "description component must exist");
const component = source.slice(componentStart, componentEnd);

test("itinerary description expand control sits immediately after the article body, not in the bottom action row", () => {
  const bodyStart = component.indexOf("className={`whitespace-pre-wrap");
  const bodyEnd = component.indexOf("</div>", bodyStart);
  const expandControl = component.indexOf('{isExpanded ? "收合" : "展開"}');
  const actionRow = component.indexOf('className="mt-2 flex min-h-8 flex-wrap items-center border-t border-slate-100 pt-2"');

  assert.ok(bodyStart >= 0, "three-line article body must remain present");
  assert.ok(bodyEnd > bodyStart, "article body boundary must be identifiable");
  assert.ok(expandControl > bodyEnd, "expand control must follow the article body");
  assert.ok(actionRow > expandControl, "bottom action row must follow the expand control");

  const actionRowSource = component.slice(actionRow);
  assert.doesNotMatch(actionRowSource, /\{isExpanded \? "收合" : "展開"\}/,
    "bottom action row must not own the expand control");
  assert.match(component, /isExpanded \? "" : "line-clamp-3"/,
    "original three-line truncation and expanded rendering must remain unchanged");
});

test("homepage MapCode and conversion retry share the location action row", () => {
  const description = source.indexOf("<CollapsibleItineraryDescription");
  const mapCodeRow = source.indexOf("data-mapcode-row", description);
  const retrySlot = source.indexOf("data-mapcode-retry-row", description);
  const viewMap = source.indexOf("查看地圖", description);
  const actionRow = component.indexOf('className="w-full flex min-h-8 flex-wrap items-center justify-between gap-2"');

  assert.ok(mapCodeRow > description, "MapCode must remain below the description body");
  assert.ok(retrySlot >= 0 && mapCodeRow > description, "retry status must be identifiable in the homepage action slot");
  assert.ok(actionRow >= 0 && viewMap > actionRow, "View Map must remain in the description action slot");
  assert.match(component, /justify-between/, "the shared action slot must keep status left and View Map right");
  assert.match(source, /data-mapcode-retry-row[\s\S]{0,500}重新轉換/,
    "homepage retry action must be rendered in the shared status slot");
  const retryContext = source.slice(retrySlot - 600, retrySlot + 400);
  assert.match(retryContext, /!isManageMode && !isOrderMode/,
    "the shared retry slot must be gated to homepage view, not management mode");
});

test("homepage hides the otherwise-empty card footer while management keeps its existing footer", () => {
  const footer = source.indexOf("data-mapcode-card-footer");
  assert.ok(footer >= 0, "the card footer must have a stable contract marker");
  const footerGate = source.slice(Math.max(0, footer - 500), footer);
  assert.match(footerGate, /isManageMode[\s\S]*mapCodeUiStateByCardId[\s\S]*setup-required|mapCodeUiStateByCardId[\s\S]*setup-required[\s\S]*isManageMode/,
    "the footer must only remain for management controls or first-install guidance");
  assert.match(source, /uiState === "failed"[\s\S]{0,500}data-mapcode-retry-row/,
    "homepage failed-state retry must share the description action row");
});

test("text-mode status uses the concise approved wording", () => {
  assert.ok(source.includes('"已選擇文字模式保留"'),
    "text-mode status must use the concise approved wording");
  assert.ok(!source.includes("已選擇保留原文字；可查看地圖，但不會建立交通區段。"),
    "obsolete status wording must be removed");
});

test("keep-as-text action removes the confirmed Place but preserves the manual MAPCODE and clears automatic MAPCODE", () => {
  const textOnlyActionStart = source.indexOf("updateDraft({", source.indexOf("找不到正確地點，保留原文字") - 1000);
  assert.ok(textOnlyActionStart >= 0, "keep-as-text action must update draft state");
  const textOnlyAction = source.slice(textOnlyActionStart, source.indexOf("找不到正確地點，保留原文字"));
  assert.match(textOnlyAction, /location: draft\.location\.trim\(\),[\s\S]*place: undefined,[\s\S]*mapCode: isManualMapCode\(draft\) \? draft\.mapCode : undefined,[\s\S]*mapCodeSource: isManualMapCode\(draft\) \? "manual" : undefined/);
  assert.doesNotMatch(textOnlyAction, /travelToNext/,
    "removing the confirmed map location lets route calculation naturally remove the segment");
  assert.ok(textOnlyAction.includes("setPlaceInputDraft(draft.location.trim())"));
  assert.ok(textOnlyAction.includes("setIsPlaceDecisionPending(false)") && textOnlyAction.includes("setIsPlaceSearchOpen(false)"));
});

test("keep-as-text cards show a manual Mapion link but no map browsing or automatic retry actions", () => {
  assert.ok(source.includes("{isMapCodeEligible && (\n          <label className=\"block space-y-1\">\n            <input\n              id=\"itinerary-manual-mapcode-input\""),
    "the manual MapCode input must remain available for eligible trips in text-only mode");
  const cardStart = source.lastIndexOf("<CollapsibleItineraryDescription", source.indexOf("data-mapcode-card-footer"));
  const cardEnd = source.indexOf("data-mapcode-card-footer", cardStart);
  const card = source.slice(cardStart, cardEnd);
  assert.ok(card.includes("const hasMapLocation = isConfirmedPlace(event.place);"),
    "card actions must derive from the confirmed-place state");
  assert.ok(card.includes("{event.location && hasMapLocation && ("),
    "map browsing must require a confirmed place");
  assert.ok(card.includes("(isManualMapCode(event) || hasPreservedLegacyMapCode || uiState !== \"rejected\") &&"),
    "manual and unknown-source legacy values remain visible even when an automatic attempt was rejected");
  assert.ok(card.includes("(hasMapLocation || isManualMapCode(event)) && displayMapCodeValue"),
    "a manual MAPCODE must remain visible as a Mapion search link even without a confirmed Place");
  assert.ok(card.includes("href={buildMapionMapCodeSearchUrl(displayMapCodeValue!)}"),
    "the Mapion link must use the guarded display value");
  assert.match(card, /!isManualMapCode\(event\) && !hasSavedOriginalCoordinates[\s\S]*?undefined/,
    "automatic MapCodes must not display when the legacy card has no saved original coordinates");
  assert.match(card, /hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && isMapCodeEligible/,
    "desktop conversion retry must require a confirmed place and super_admin visibility");
  assert.match(card, /hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && isMapCodeEligible && !event\.mapCodeStatus && !uiState && isMobileEnvironment/,
    "mobile conversion retry must require a confirmed place and super_admin visibility");
  assert.match(card, /hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && uiState === "failed"/,
    "failure status and retry must require a confirmed place and super_admin visibility");
  assert.match(source, /\{isSuperAdmin && \([\s\S]{0,120}data-mapcode-technical-status/,
    "only the MapCode technical status container is role-restricted");
  assert.match(source, /\{canManageItinerary && isManageMode && !isOrderMode && \(/,
    "trip_editor retains its card-management actions outside the MapCode technical container");
  assert.ok(!card.includes("actions={(event.location ||"),
    "plain-text location must not activate the map action row");
});

test("location edits clear automatic MapCode but preserve a manually supplied MapCode", () => {
  assert.match(source, /location,\s*place: undefined,\s*mapCode: isManualMapCode\(draft\) \? draft\.mapCode : undefined,\s*mapCodeSource: isManualMapCode\(draft\) \? "manual" : undefined/,
    "typing or clearing location text must preserve manual input but clear an automatic value");
  assert.match(source, /mapCodeLocationChanged && nextEvent\.mapCodeSource === "automatic"[\s\S]{0,180}delete nextEvent\.mapCode/,
    "location changes must explicitly remove known automatic MapCode values");
  assert.match(source, /previousItem && previousItem\.mapCodeSource === undefined[\s\S]{0,180}nextEvent\.mapCode = previousItem\.mapCode/,
    "location edits must keep legacy MapCodes with unknown source rather than assuming they are automatic");
  assert.match(source, /if \(mapCodeLocationChanged\) \{\s*delete nextEvent\.mapCodeStatus/,
    "a changed place identity must clear the persisted rejected outcome");
  assert.match(source, /runMapCodeConversionForSavedCard\(nextEvent\)/,
    "a changed location with no manual MapCode must trigger conversion after save");
});
