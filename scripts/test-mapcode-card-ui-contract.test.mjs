import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('src/components/ItineraryPage.tsx', 'utf8');
const cardStart = source.indexOf('<CollapsibleItineraryDescription');
const cardEnd = source.indexOf('{canManageItinerary && isManageMode && !isOrderMode', cardStart);
assert.ok(cardStart >= 0 && cardEnd > cardStart, 'itinerary card description and footer region must exist');
const cardRegion = source.slice(cardStart, cardEnd);

test('successful MapCode is rendered as the bare numeric value without a visible label', () => {
  assert.match(cardRegion, /event\.mapCode/, 'card footer must render the saved MapCode value');
  const valueIndex = cardRegion.indexOf('event.mapCode');
  const valueContext = cardRegion.slice(Math.max(0, valueIndex - 180), valueIndex + 180);
  assert.doesNotMatch(valueContext, />\s*MapCode\s*</i, 'do not add a MapCode label beside the value');
});

test('pending conversion displays the exact compact status text without prescribing a persistence field', () => {
  assert.match(cardRegion, /轉換中/, 'pending conversion must display 轉換中');
});

test('mobile retry text is an actionable link', () => {
  const retryText = '請在電腦版瀏覽器下再次嘗試';
  const retryIndex = cardRegion.indexOf(retryText);
  assert.ok(retryIndex >= 0, 'mobile retry link must use the approved wording');
  const retryContext = cardRegion.slice(Math.max(0, retryIndex - 500), retryIndex + retryText.length + 300);
  assert.match(retryContext, /onClick=/, 'retry text must be interactive');
});
