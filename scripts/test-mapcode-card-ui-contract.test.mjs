import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('src/components/ItineraryPage.tsx', 'utf8');
const cardStart = source.indexOf('className="clear-both mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3"');
const cardEnd = source.indexOf('{canAdjustItineraryTime &&', cardStart);
assert.ok(cardStart >= 0 && cardEnd > cardStart, 'itinerary card description and footer region must exist');
const cardRegion = source.slice(cardStart, cardEnd);
const managerActionsStart = source.indexOf('{canManageItinerary && isManageMode && !isOrderMode && (', cardStart);
assert.ok(managerActionsStart > cardStart,
  'manager-only card action buttons must remain separate from the always-visible MapCode footer');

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

test('the actual saved MapCode is promoted to immediate card UI only after the latest-card write succeeded', () => {
  const conversionStart = source.indexOf('const runMapCodeConversionForSavedCard =');
  const conversionEnd = source.indexOf('}, [mapCodeUiScope, onSaveTripDetail, sendMapCodeConversionRequest, supabase]);', conversionStart);
  assert.ok(conversionStart >= 0 && conversionEnd > conversionStart, 'background conversion callback must exist');
  const conversion = source.slice(conversionStart, conversionEnd);

  const writeCheck = conversion.indexOf('if (!writeResult.localSaved || !mapCodeAppliedToLatestTrip)');
  const uiUpdate = conversion.indexOf('setPersistedMapCodeState', writeCheck);
  assert.ok(writeCheck >= 0 && uiUpdate > writeCheck,
    'the visible value must only update after the save result and latest-card mutation are both confirmed');
  assert.match(conversion, /value: converted\.mapCode/,
    'the immediate value must be the exact result that was written');
  assert.match(conversion, /mapCodeAppliedToLatestTrip = nextDaysData !== null/,
    'a no-op latest-card mutation must not be reported as a saved MapCode');
  assert.match(conversion, /setMapCodeUiState\(current => \(\{/,
    'pending state must be local UI state, not a persisted card field');
});

test('failed conversion state survives the final pending-state cleanup', () => {
  const conversionStart = source.indexOf('const runMapCodeConversionForSavedCard =');
  const conversionEnd = source.indexOf('}, [mapCodeUiScope, onSaveTripDetail, sendMapCodeConversionRequest, supabase]);', conversionStart);
  const conversion = source.slice(conversionStart, conversionEnd);
  const catchStart = conversion.indexOf('} catch (error) {');
  const finallyStart = conversion.indexOf('} finally {', catchStart);
  assert.ok(catchStart >= 0 && finallyStart > catchStart, 'conversion must expose catch and finally branches');
  assert.match(conversion.slice(catchStart, finallyStart), /\[cardId\]: "failed"/,
    'conversion failure must set a visible transient failed state');
  assert.match(conversion.slice(finallyStart), /if \(next\[cardId\] === "pending"\) delete next\[cardId\]/,
    'finally may clear pending state but must preserve failed state for the retry UI');
});

test('an unrelated trip object update does not invalidate an in-flight MapCode request', () => {
  const refEffectAnchor = source.indexOf('const mapCodeEligibleRef = useRef(isMapCodeEligible);');
  const effectStart = source.indexOf('useLayoutEffect(() => {', refEffectAnchor);
  const effectEnd = source.indexOf('}, [trip, isMapCodeEligible, mapCodeUiScope]);', effectStart);
  assert.ok(refEffectAnchor >= 0 && effectStart > refEffectAnchor && effectEnd > effectStart,
    'MapCode refs must update synchronously after commit while request invalidation remains scope-aware');
  const lifecycleEffect = source.slice(effectStart, effectEnd);
  assert.match(lifecycleEffect, /mapCodeEligibleRef\.current = isMapCodeEligible;/,
    'eligibility ref must track the current committed scope');
  assert.match(lifecycleEffect, /tripRef\.current = trip;/,
    'trip ref must track the latest committed trip before async writeback');
  assert.match(lifecycleEffect, /if \(mapCodeRequestScopeRef\.current !== mapCodeUiScope\) \{[\s\S]*?mapCodeRequestIdsRef\.current\.clear\(\)[\s\S]*?mapCodeRequestScopeRef\.current = mapCodeUiScope/,
    'only a trip ID or eligibility scope change may invalidate in-flight requests');
});

test('background writeback rechecks trip identity and reads the latest trip after async coordinate lookup', () => {
  const conversionStart = source.indexOf('const runMapCodeConversionForSavedCard =');
  const conversionEnd = source.indexOf('}, [mapCodeUiScope, onSaveTripDetail, sendMapCodeConversionRequest, supabase]);', conversionStart);
  const conversion = source.slice(conversionStart, conversionEnd);
  const conversionAwait = conversion.indexOf('const converted = await requestMapCodeForCard(');
  const coordinateLookup = conversion.indexOf('const currentCoordinates = await getConfirmedPlaceCoordinates', conversionAwait);
  const tripGuardAfterConversion = conversion.indexOf('tripRef.current.id !== initialTrip.id', conversionAwait);
  const tripGuardAfterCoordinateLookup = conversion.indexOf('tripRef.current.id !== initialTrip.id', coordinateLookup);
  const latestTripRead = conversion.indexOf('const currentTrip = tripRef.current', tripGuardAfterCoordinateLookup);
  assert.ok(conversionAwait >= 0 && coordinateLookup > conversionAwait,
    'background conversion must recheck the confirmed place coordinates before writeback');
  assert.ok(tripGuardAfterConversion > conversionAwait && tripGuardAfterConversion < coordinateLookup,
    'a conversion response must be discarded if the user has switched trips');
  assert.ok(tripGuardAfterCoordinateLookup > coordinateLookup && latestTripRead > tripGuardAfterCoordinateLookup,
    'the save must use the latest trip object after the asynchronous coordinate recheck');
});
