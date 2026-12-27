import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('src/components/ItineraryPage.tsx', 'utf8');
const appSource = fs.readFileSync('src/App.tsx', 'utf8');
const conversionSource = fs.readFileSync('src/utils/mapCodeConversion.ts', 'utf8');
const cardStart = source.indexOf('data-mapcode-card-footer');
const cardEnd = source.indexOf('{canAdjustItineraryTime &&', cardStart);
const mapCodeManagementFooter = source.slice(source.indexOf('isSuperAdmin && (isManageMode || isOrderMode', cardStart), cardEnd);
assert.ok(cardStart >= 0 && cardEnd > cardStart, 'itinerary card description and footer region must exist');
const cardRegion = source.slice(cardStart, cardEnd);
const managerActionsStart = source.indexOf('{canManageItinerary && isManageMode && !isOrderMode && (', cardStart);
assert.ok(managerActionsStart > cardStart,
  'manager-only card action buttons must remain inside the management-only footer');

const descriptionStart = source.indexOf("<CollapsibleItineraryDescription");
const mapCodeRowStart = source.indexOf("data-mapcode-row", descriptionStart);
const mapCodeRowEnd = source.indexOf("</span>", mapCodeRowStart);
assert.ok(descriptionStart >= 0 && mapCodeRowStart > descriptionStart && mapCodeRowEnd > mapCodeRowStart,
  'MapCode value must be rendered in the location action row after the description');
const mapCodeRowRegion = source.slice(source.lastIndexOf("{(() => {", mapCodeRowStart), mapCodeRowEnd + 7);

test('MapCode technical UI is restricted to super_admin while trip_editor retains itinerary editing and manual input', () => {
  assert.match(source, /isSuperAdmin: boolean;/,
    'ItineraryPage must receive a dedicated super_admin capability instead of reusing itinerary edit permission');
  assert.match(appSource, /isSuperAdmin=\{adminProfile\?\.role === ROLE\.SUPER_ADMIN\}/,
    'App must derive the technical UI capability from the authenticated administrator role');
  assert.ok(source.includes('{isSuperAdmin && (\n                <div data-mapcode-technical-status'),
    'only the MapCode technical status region must be wrapped in the super_admin condition');
  assert.match(source, /hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && uiState === "pending"/,
    'pending conversion status must be hidden from every non-super-admin role');
  assert.match(source, /hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && uiState === "failed"/,
    'conversion failure and retry controls must be hidden from every non-super-admin role');
  assert.match(source, /hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && isMapCodeEligible && !event\.mapCodeStatus && !uiState/,
    'automatic re-conversion entry points must be hidden for persisted rejected cards as well as every non-super-admin role');
  assert.match(source, /event\.mapCodeStatus === "rejected"[\s\S]{0,90}\? "rejected"/,
    'persisted rejected status must survive UI-state initialization after reload');
  assert.match(source, /event\.mapCodeStatus === "rejected"/,
    'persisted rejected status must suppress automatic MAPCODE display');
  assert.match(source, /hasPreservedLegacyMapCode[\s\S]{0,180}uiState !== "rejected"/,
    'unknown-source legacy MapCodes must remain visible when a new automatic candidate is rejected');
  assert.match(source, /mapCodeStatus: undefined/,
    'saving a manual MAPCODE or confirming a changed location clears stale rejected state');
  assert.match(source, /\(isManageMode \|\| isOrderMode \|\| \(isSuperAdmin && mapCodeUiStateByCardId\[event\.id \?\? ""\] === "setup-required"\)\)/,
    'installation guide must only cause the footer to render for super_admin');
  assert.match(source, /isMapCodeEligible && \(\s*<label className="block space-y-1">\s*<input\s*id="itinerary-manual-mapcode-input"/,
    'manual MapCode input must remain independent of the super_admin technical UI capability');
  assert.match(source, /\{canManageItinerary && isManageMode && !isOrderMode && \(/,
    'trip_editor itinerary card management actions must remain outside the super_admin-only technical region');
  assert.match(source, /hasEditPermission,/,
    'existing itinerary edit permission must remain an independent capability');
});

test('manual MapCode input remains available in text-only mode', () => {
  const formStart = source.indexOf('const renderItemForm =');
  const inputStart = source.indexOf('id="itinerary-manual-mapcode-input"', formStart);
  const inputEnd = source.indexOf('</label>', inputStart);
  const inputRegion = source.slice(source.lastIndexOf('{isMapCodeEligible', inputStart), inputEnd);
  assert.match(inputRegion, /\{isMapCodeEligible && \(/,
    'manual MapCode input should remain available whenever the trip is MapCode-eligible');
  assert.doesNotMatch(inputRegion, /isConfirmedPlace\(draft\.place\)|draft\.mapCodeSource === "manual"/,
    'text-only mode must not hide the input based on Place confirmation or existing MapCode source');
});

test('manual MapCode without a confirmed Place still mounts the location action row', () => {
  const descriptionActions = source.slice(descriptionStart, cardStart);
  assert.match(descriptionActions, /return hasMapLocation \|\| isManualMapCode\(event\)/,
    'text-only manual MapCode cards must enter the action slot so their Mapion link can render');
});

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

test('homepage conversion retry is not rendered in the card footer', () => {
  assert.match(source, /data-mapcode-retry-row[\s\S]{0,700}重新轉換/,
    'homepage retry must share the description action slot');
  assert.doesNotMatch(cardRegion, /data-mapcode-retry-row/,
    'homepage retry must not be placed in the trailing card footer');
});

test('pending conversion status shares the MapCode position in homepage and management modes', () => {
  const descriptionActions = source.slice(descriptionStart, cardStart);
  assert.match(descriptionActions, /uiState === "pending"[\s\S]{0,220}轉換中/,
    'pending conversion must display 轉換中 beside the location action row');
  assert.match(descriptionActions, /isManageMode && mapCodeUiStateByCardId\[event\.id \?\? ""\] === "pending"/,
    'management mode must render the shared location action row while conversion is pending');
  assert.match(cardRegion, /isOrderMode && uiState === "pending"/,
    'the separate pending status may remain in order mode, but not management mode');
});

test('first-install guidance explains the desktop components and offers an explicit recheck action', () => {
  assert.match(cardRegion, /data-mapcode-first-install-guide/, 'missing desktop components must show the first-install guide');
  assert.match(cardRegion, /尚未安裝 MapCode 轉換元件/, 'guide must use the accepted missing-component heading');
  assert.match(cardRegion, /下載 Windows x64 安裝程式（EXE，約 16 MiB）/, 'guide must identify the single-file Windows installer and its approximate size');
  assert.ok(cardRegion.includes('downloads/Travel-Companion-MapCode-Setup.exe'), 'setup download link must use the deployed PWA base path');
  assert.match(cardRegion, /下載並執行 Travel-Companion-MapCode-Setup\.exe/, 'guide must explain the one-file installer launch action');
  assert.match(cardRegion, /建立 Windows 解除安裝項目/, 'guide must explain the generated Windows uninstaller');
  assert.match(cardRegion, /Windows「已安裝的應用程式」/, 'guide must explain where to find the Windows uninstaller');
  assert.match(cardRegion, /這台電腦尚未完成安裝設定。/, 'guide must use the approved concise setup status');
  assert.match(cardRegion, /直到安裝完成。完成後會自動開啟 Chrome 擴充功能管理頁/, 'guide must explain the installer completion and browser handoff');
  assert.match(cardRegion, /若安裝後沒有自動開啟頁面/, 'guide must provide the manual extensions-page fallback');
  assert.match(cardRegion, /extension/, 'guide must identify the unpacked extension folder');
  assert.match(cardRegion, /如開啟資料夾非元件所在位置/, 'guide must explain how to use the copied extension path');
  assert.match(cardRegion, /%LOCALAPPDATA%\\Programs\\Travel-Companion MapCode\\extension/, 'guide must show the default Windows installation path in standard form');
  assert.match(cardRegion, /Windows 10／11 x64/, 'guide must state its supported Windows platform');
  assert.match(cardRegion, /Chrome 擴充元件仍須依上方步驟手動載入/, 'guide must clarify that Chrome extension loading is manual');
  assert.match(cardRegion, /我已完成安裝，重新檢查/, 'guide must let the user explicitly recheck after installation');
  const healthStart = source.indexOf('const checkMapCodeInstallation =');
  const healthEnd = source.indexOf('const runMapCodeConversionForSavedCard =', healthStart);
  assert.ok(healthStart >= 0 && healthEnd > healthStart, 'installation check must be independent from itinerary conversion');
  assert.match(source.slice(healthStart, healthEnd), /mapcode:health-check/);
  assert.match(cardRegion, /checkMapCodeInstallation\(\)/, 'recheck button must call standalone installation check');
  assert.match(cardRegion, /mapCodeSetupCheckMessage/, 'recheck must display success or failure details');
  const installCheckStart = source.indexOf('const checkMapCodeInstallation =');
  const installCheckEnd = source.indexOf('const runMapCodeConversionForSavedCard =', installCheckStart);
  assert.ok(installCheckStart >= 0 && installCheckEnd > installCheckStart,
    'installation health check must be a standalone operation independent of itinerary cards');
  assert.match(source.slice(installCheckStart, installCheckEnd), /mapcode:health-check/,
    'installation health check must use the dedicated extension health protocol');
  const recheckStart = cardRegion.indexOf('onClick={async () => {', cardRegion.indexOf('我已完成安裝，重新檢查') - 1800);
  const recheckEnd = cardRegion.indexOf('</button>', recheckStart);
  assert.ok(recheckStart >= 0 && recheckEnd > recheckStart, 'installation recheck button handler must exist');
  assert.doesNotMatch(cardRegion.slice(recheckStart, recheckEnd), /runMapCodeConversionForSavedCard/,
    'installation recheck must not depend on a saved card Place ID or conversion request');
  assert.match(cardRegion, /checkMapCodeInstallation\(\)/,
    'the recheck button must invoke the standalone installation health check');
  assert.match(cardRegion, /mapCodeSetupCheckMessage/,
    'the recheck result must be reported visibly to the user');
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

  const failedUiStart = source.indexOf('if (hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && uiState === "failed")');
  const failedUiEnd = source.indexOf('return null;', failedUiStart);
  const failedUi = source.slice(failedUiStart, failedUiEnd);
  assert.match(failedUi, /isMobileEnvironment \? \([\s\S]*?請在電腦版瀏覽器下再次嘗試/,
    'mobile failed state must retain the same retry link');
  assert.match(failedUi, /: \([\s\S]*?重新轉換/,
    'desktop failed state must retain its conversion retry button');
});

test('mobile save remains successful when the desktop Extension is unavailable', async () => {
  const saveStart = source.indexOf('const saveResult = await onSaveTripDetail({', source.indexOf('const saveItem = async'));
  const saveEnd = source.indexOf('      resetForm();', saveStart);
  assert.ok(saveStart >= 0 && saveEnd > saveStart, 'new card save flow must exist');
  const saveFlow = source.slice(saveStart, saveEnd);
  const localSaveGuard = saveFlow.indexOf('if (!saveResult.localSaved)');
  const mapCodeTrigger = saveFlow.indexOf('void runMapCodeConversionForSavedCard(nextEvent)');
  assert.ok(localSaveGuard >= 0 && mapCodeTrigger > localSaveGuard,
    'MapCode conversion must start only after the card is locally saved');
  assert.match(saveFlow.slice(mapCodeTrigger), /void runMapCodeConversionForSavedCard/,
    'background conversion must be fire-and-forget, not awaited by card save');
  assert.doesNotMatch(saveFlow.slice(mapCodeTrigger), /await runMapCodeConversionForSavedCard/,
    'MapCode failure must not turn a successful card save into a save failure');

  const conversionStart = source.indexOf('const runMapCodeConversionForSavedCard =');
  const conversionEnd = source.indexOf('}, [mapCodeUiScope, onSaveTripDetail, sendMapCodeConversionRequest, supabase]);', conversionStart);
  const conversion = source.slice(conversionStart, conversionEnd);
  assert.match(conversion, /尚未安裝或啟用 Travel-Companion MapCode Extension/,
    'missing mobile Extension must become a handled conversion failure');
  assert.match(conversion, /setupRequired \? "setup-required" : "failed"/,
    'missing Extension must be classified as setup-required rather than card-save failure');
});

test('confirmed place coordinates are captured once and persisted with the saved card', () => {
  const confirmationStart = source.indexOf('const confirmPlaceCandidate = async');
  const confirmationEnd = source.indexOf('  const openTravelPanel =', confirmationStart);
  const confirmation = source.slice(confirmationStart, confirmationEnd);
  assert.match(confirmation, /getConfirmedPlaceCoordinates\(supabase, trip\.id, candidate\.placeId\)/,
    'selected place coordinates must be obtained at confirmation time');
  assert.match(confirmation, /getConfirmedPlace\(candidate, originalCoordinates\)/,
    'the confirmed-place object must persist the original WGS84 pair');
  assert.match(conversionSource, /card\.place\.latitude/);
  assert.match(conversionSource, /card\.place\.longitude/);
});

test('desktop conversion uses saved original card coordinates and never re-fetches Google Places coordinates', () => {
  const conversionStart = source.indexOf('const runMapCodeConversionForSavedCard =');
  const conversionEnd = source.indexOf('}, [mapCodeUiScope, onSaveTripDetail, sendMapCodeConversionRequest, supabase]);', conversionStart);
  const conversion = source.slice(conversionStart, conversionEnd);
  assert.match(conversion, /requestMapCodeForCard\(\s*initialCard,\s*requestId/);
  assert.doesNotMatch(conversion, /getConfirmedPlaceCoordinates/,
    'verification must not substitute fresh Google Places coordinates for the original saved coordinates');
  assert.match(conversion, /currentCard\.place\?\.latitude !== converted\.coordinates\.latitude/);
  assert.match(conversion, /currentCard\.place\?\.longitude !== converted\.coordinates\.longitude/);
  assert.match(conversion, /updateCardMapCodeInLatestTrip\(\s*latestTrip,\s*converted,?\s*\)/);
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

test('background writeback rechecks trip identity and reads the latest saved card after conversion', () => {
  const conversionStart = source.indexOf('const runMapCodeConversionForSavedCard =');
  const conversionEnd = source.indexOf('}, [mapCodeUiScope, onSaveTripDetail, sendMapCodeConversionRequest, supabase]);', conversionStart);
  const conversion = source.slice(conversionStart, conversionEnd);
  const conversionAwait = conversion.indexOf('const converted = await requestMapCodeForCard(');
  const tripGuardAfterConversion = conversion.indexOf('tripRef.current.id !== initialTrip.id', conversionAwait);
  const latestTripRead = conversion.indexOf('const currentTrip = tripRef.current', tripGuardAfterConversion);
  const cardRead = conversion.indexOf('.find(item => item.id === cardId)', latestTripRead);
  assert.ok(conversionAwait >= 0 && tripGuardAfterConversion > conversionAwait,
    'a conversion response must be discarded if the user has switched trips');
  assert.ok(latestTripRead > tripGuardAfterConversion && cardRead > latestTripRead,
    'the save must use the latest trip and card after the Mapion response');
  assert.match(conversion.slice(cardRead), /currentCard\.place\?\.latitude !== converted\.coordinates\.latitude/);
  assert.match(conversion.slice(cardRead), /currentCard\.place\?\.longitude !== converted\.coordinates\.longitude/);
});

test('manual MapCode input normalizes full-width characters and blocks save on invalid grouped values', () => {
  assert.match(source, /placeholder="可手動輸入 MapCode"/);
  assert.match(source, /normalizeManualMapCodeInput\(event\.target\.value\)/);
  assert.match(source, /validateManualMapCode\(manualMapCodeValue\)/);
  assert.match(source, /if \(draft\.mapCodeSource === "manual" && draft\.mapCode !== undefined && draft\.mapCode !== "" && manualMapCodeError\)/);
  assert.match(source, /focusAndRevealControl\("itinerary-manual-mapcode-input"\)/);
});

test('manual MapCode source suppresses automatic conversion and unknown legacy values are protected', () => {
  assert.match(source, /!mapCodeEligibleRef\.current \|\| !cardId \|\| !placeId \|\| isManualMapCode\(card\)/);
  assert.match(source, /!initialCard \|\| initialCard\.place\?\.placeId !== placeId \|\| isManualMapCode\(initialCard\)/);
  assert.match(conversionSource, /targetCard\.mapCodeSource !== "automatic"/);
  assert.match(conversionSource, /typeof targetCard\.mapCode === "string" && targetCard\.mapCode\.length > 0/);
});

test('manual and automatic MapCodes share a Mapion deep link using the exact displayed value', () => {
  assert.match(source, /href=\{buildMapionMapCodeSearchUrl\(displayMapCodeValue!\)\}/);
  assert.match(source, /target="_blank"[\s\S]*?rel="noopener noreferrer"[\s\S]*?data-mapcode-link/);
  assert.match(source, /text-\[1\.125rem\]/);
});

test('coordinate mismatch and missing original coordinates are terminal states without retry UI', () => {
  assert.match(conversionSource, /coordinatesMatchAtTwoDecimalTruncation/);
  assert.doesNotMatch(source, /coordinatesMatchAtTwoDecimalTruncation\(converted\.coordinates, currentCoordinates\)/);
  const conversionStart = source.indexOf('const runMapCodeConversionForSavedCard =');
  const conversionEnd = source.indexOf('}, [mapCodeUiScope, onSaveTripDetail, sendMapCodeConversionRequest, supabase]);', conversionStart);
  const conversion = source.slice(conversionStart, conversionEnd);
  assert.match(source, /"pending" \| "failed" \| "setup-required" \| "rejected" \| "coordinates-missing"/);
  assert.match(conversion, /failureCode === "MAPCODE_COORDINATE_MISMATCH"[\s\S]*?markMapCodeRejectedInLatestTrip/);
  assert.match(conversion, /rejectedWriteSaved = writeResult\.localSaved && rejectedAppliedToLatestTrip/);
  assert.match(conversion, /initialCard\.place!\.latitude![\s\S]*?initialCard\.place!\.longitude!/);
  assert.match(conversion, /failureCode === "MAPCODE_ORIGINAL_COORDINATES_MISSING"[\s\S]*?\[cardId\]: "coordinates-missing"/);
  assert.match(conversion, /\[cardId\]: setupRequired \? "setup-required" : "failed"/);
  const actionRegion = source.slice(descriptionStart, cardStart);
  assert.match(actionRegion, /uiState === "failed"[\s\S]*?重新轉換/);
  assert.match(actionRegion, /!uiState[\s\S]*?重新轉換/);
  assert.doesNotMatch(actionRegion, /uiState === "rejected"[\s\S]*?重新轉換/);
  assert.match(actionRegion, /uiState === "coordinates-missing"/);
});
