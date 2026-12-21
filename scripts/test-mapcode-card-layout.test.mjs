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
  const actionRow = source.indexOf('className="mt-3 flex min-h-8 flex-wrap items-center gap-2 border-t border-slate-100 pt-2"');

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
