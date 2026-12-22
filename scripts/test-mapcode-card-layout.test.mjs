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

test("MapCode value shares the location action row with the View Map button", () => {
  const description = source.indexOf("<CollapsibleItineraryDescription");
  const mapCodeRow = source.indexOf("data-mapcode-row", description);
  const viewMap = source.indexOf("查看地圖", description);
  const actionRow = component.indexOf('className="w-full flex min-h-8 flex-wrap items-center justify-between gap-2"');

  assert.ok(mapCodeRow > description, "MapCode must not be placed above the description body");
  assert.ok(actionRow >= 0 && mapCodeRow > description && viewMap > mapCodeRow,
    "MapCode and View Map must both be in the action slot after the description body");
  assert.match(component, /justify-between/, "the action slot must keep MapCode left and View Map right");
});

test("saving a card clears MapCode when its location text or confirmed place changes", () => {
  assert.match(source, /location,\s*place: undefined,\s*mapCode: undefined,\s*travelToNext: undefined/,
    "typing or clearing location text must clear the draft's old MapCode and confirmed place");
  assert.match(source, /mapCodeLocationChanged[\s\S]{0,300}delete nextEvent\.mapCode/,
    "location changes must explicitly remove the persisted MapCode field");
  assert.match(source, /mapCodeLocationChanged[\s\S]{0,500}runMapCodeConversionForSavedCard\(nextEvent\)/,
    "a changed location with a confirmed place must trigger conversion after save");
});
