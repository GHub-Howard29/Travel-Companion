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

test("location edits clear automatic MapCode but preserve a manually supplied MapCode", () => {
  assert.match(source, /location,\s*place: undefined,\s*mapCode: isManualMapCode\(draft\) \? draft\.mapCode : undefined,\s*mapCodeSource: isManualMapCode\(draft\) \? "manual" : undefined/,
    "typing or clearing location text must preserve manual input but clear an automatic value");
  assert.match(source, /mapCodeLocationChanged && nextEvent\.mapCodeSource !== "manual"[\s\S]{0,180}delete nextEvent\.mapCode/,
    "location changes must explicitly remove only automatic MapCode values");
  assert.match(source, /mapCodeLocationChanged\)\) \{[\s\S]{0,100}runMapCodeConversionForSavedCard\(nextEvent\)/,
    "a changed location with no manual MapCode must trigger conversion after save");
});
