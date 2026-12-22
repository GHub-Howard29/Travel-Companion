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

const descriptionStart = source.indexOf("<CollapsibleItineraryDescription");
const mapCodeRowStart = source.indexOf("data-mapcode-row", descriptionStart);
const mapCodeRowEnd = source.indexOf("</span>", mapCodeRowStart);
assert.ok(descriptionStart >= 0 && mapCodeRowStart > descriptionStart && mapCodeRowEnd > mapCodeRowStart,
  'MapCode value must be rendered in the location action row after the description');
const mapCodeRowRegion = source.slice(source.lastIndexOf("{(() => {", mapCodeRowStart), mapCodeRowEnd + 7);

test('successful MapCode is rendered in the location action row as the bare value without a visible label', () => {
  assert.match(mapCodeRowRegion, /event\.mapCode/, 'MapCode row must render the saved MapCode value');
  const valueIndex = mapCodeRowRegion.indexOf('event.mapCode');
  const valueContext = mapCodeRowRegion.slice(Math.max(0, valueIndex - 180), valueIndex + 180);
  assert.doesNotMatch(valueContext, />\s*MapCode\s*</i, 'do not add a MapCode label beside the value');
});

test('cards without an optimistic MapCode value or confirmed place do not dereference an absent value', () => {
  assert.match(mapCodeRowRegion, /optimisticValue && event\.place\?\.placeId && optimisticValue\.placeId === event\.place\.placeId/,
    'the optimistic value must exist before matching place IDs and reading its value');
});

test('pending conversion displays the exact compact status text without prescribing a persistence field', () => {
  assert.match(cardRegion, /轉換中/, 'pending conversion must display 轉換中');
});

test('first-install guidance explains the desktop components and offers an explicit recheck action', () => {
  assert.match(cardRegion, /data-mapcode-first-install-guide/, 'missing desktop components must show the first-install guide');
  assert.match(cardRegion, /尚未安裝 MapCode 轉換元件/, 'guide must use the accepted missing-component heading');
  assert.match(cardRegion, /下載 Windows x64 安裝程式（EXE，約 16 MiB）/, 'guide must identify the single-file Windows installer and its approximate size');
  assert.ok(cardRegion.includes('downloads/Travel-Companion-MapCode-Setup.exe'), 'setup download link must use the deployed PWA base path');
  assert.match(cardRegion, /下載並執行 Travel-Companion-MapCode-Setup\.exe/, 'guide must explain the one-file installer launch action');
  assert.match(cardRegion, /建立 Windows 解除安裝項目/, 'guide must explain the generated Windows uninstaller');
  assert.match(cardRegion, /設定 → 應用程式 → 已安裝的應用程式/, 'guide must explain the Windows Settings uninstall route');


  assert.match(cardRegion, /Native Messaging Host/, 'guide must describe the native host prerequisite');
  assert.match(cardRegion, /chrome:\/\/extensions/, 'guide must explain that the user manually loads the Chrome Extension');
  assert.match(cardRegion, /載入未封裝項目/, 'guide must explain the Chrome Extension load action');
  assert.match(cardRegion, /Chrome 會自行開啟資料夾選擇視窗/, 'guide must explain that Chrome opens its own folder picker');
  assert.match(cardRegion, /在視窗上方路徑列貼上安裝器已複製的完整路徑/, 'guide must provide a fallback using the copied File Explorer path');
  assert.match(cardRegion, /%LOCALAPPDATA%\\Programs\\Travel-Companion MapCode\\extension/, 'guide must show the default Windows installation path in standard form');
  assert.match(cardRegion, /Windows 10／11 x64/, 'guide must state its supported Windows platform');
  assert.match(cardRegion, /不需要解壓縮，也不需要另外安裝 Node\.js/, 'guide must state that the target PC does not need extraction or Node.js');
  assert.match(cardRegion, /我已完成安裝，重新檢查/, 'guide must let the user explicitly recheck after installation');
  assert.match(cardRegion, /不會靜默安裝 Chrome Extension/, 'guide must be explicit that extension installation requires user action');
  assert.match(source, /VITE_MAPCODE_EXTENSION_ID/);
  assert.match(source, /尚未設定專用 Extension ID/, 'missing build configuration must be distinguished from a per-device install gap');
});

test('mobile retry link re-attempts in the current environment without invoking desktop conversion on unsupported devices', () => {
  const retryText = '請在電腦版瀏覽器下再次嘗試';
  const retryIndex = cardRegion.indexOf(retryText);
  assert.ok(retryIndex >= 0, 'mobile retry link must use the approved wording');
  const retryContext = cardRegion.slice(Math.max(0, retryIndex - 500), retryIndex + retryText.length + 300);
  assert.match(retryContext, /onClick=/, 'retry text must be interactive');
  assert.match(retryContext, /handleMapCodeRetry\(event\)/,
    'mobile retry must route through an environment-aware retry handler');

  const handlerStart = source.indexOf('const handleMapCodeRetry =');
  const handlerEnd = source.indexOf('  const hasCurrentEditLeaseList', handlerStart);
  assert.ok(handlerStart >= 0 && handlerEnd > handlerStart, 'mobile retry handler must exist');
  const handler = source.slice(handlerStart, handlerEnd);
  assert.match(handler, /isMobileEnvironment/, 'retry must re-check the current environment');
  assert.match(handler, /if \(isMobileEnvironment\) return;/,
    'mobile retry must stop after checking that the current environment cannot convert');
  assert.match(handler, /runMapCodeConversionForSavedCard\(card\)/,
    'desktop retry must use the existing conversion flow');
  assert.doesNotMatch(handler, /setMapCodeUiState|sendMapCodeConversionRequest/,
    'mobile retry must not alter card status or invoke desktop messaging');

  const failedUiStart = source.indexOf('if (uiState === "failed")');
  const failedUiEnd = source.indexOf('return null;', failedUiStart);
  const failedUi = source.slice(failedUiStart, failedUiEnd);
  assert.match(failedUi, /isMobileEnvironment \? \([\s\S]*?請在電腦版瀏覽器下再次嘗試/,
    'mobile failed state must retain the same retry link');
  assert.match(failedUi, /: \([\s\S]*?重新轉換/,
    'desktop failed state must retain its conversion retry button');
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
  assert.match(conversion.slice(catchStart, finallyStart), /const setupRequired = \/.*Native Messaging host.*\//,
    'missing or inaccessible desktop components must be classified separately from a general conversion failure');
  assert.match(conversion.slice(catchStart, finallyStart), /\[cardId\]: setupRequired \? "setup-required" : "failed"/,
    'first-install guidance must only appear for an identified setup failure');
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
