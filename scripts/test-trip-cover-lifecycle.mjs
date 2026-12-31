import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  getDaysUntilTripDeparture,
  getTripCoverDateLabel,
  getTripCoverDateRange,
  getTripCoverState,
} from "../src/utils/tripCoverLifecycle.ts";

const trip = (departureDate, dayCount = 1) => ({
  id: "trip-test",
  title: "測試旅程",
  departureDate,
  dayCount,
  participants: [],
  currencyConfig: { code: "TWD", symbol: "NT$" },
});

const middayTaipei = new Date("2026-12-11T04:00:00.000Z");
const upcoming = trip("2026-12-13", 3);
assert.deepEqual(getTripCoverState(upcoming, false, middayTaipei), {
  kind: "upcoming",
  daysUntilDeparture: 2,
});
assert.equal(getTripCoverDateLabel(upcoming, false, middayTaipei), "距離出發還有 2 天");
assert.equal(getDaysUntilTripDeparture("2026-12-13", middayTaipei), 2);
assert.equal(getDaysUntilTripDeparture("2026-12-11", middayTaipei), 0);
assert.equal(getDaysUntilTripDeparture("2026-12-10", middayTaipei), -1);
assert.ok(Number.isNaN(getDaysUntilTripDeparture("invalid", middayTaipei)));

const departureDay = trip("2026-12-11", 2);
assert.deepEqual(getTripCoverState(departureDay, false, middayTaipei), {
  kind: "upcoming",
  daysUntilDeparture: 0,
});
assert.equal(getTripCoverDateLabel(departureDay, false, middayTaipei), "今天出發");

const tomorrowDeparture = trip("2026-12-12", 2);
assert.equal(getTripCoverDateLabel(tomorrowDeparture, false, middayTaipei), "明天出發");

const lastTravelDay = new Date("2026-12-11T15:59:00.000Z");
const endedAtMidnightTaipei = new Date("2026-12-11T16:00:00.000Z");
const finishedTrip = trip("2026-12-09", 3);
assert.deepEqual(getTripCoverState(finishedTrip, true, lastTravelDay), { kind: "hidden" });
assert.deepEqual(getTripCoverState(finishedTrip, false, endedAtMidnightTaipei), { kind: "hidden" });
assert.deepEqual(getTripCoverState(finishedTrip, true, endedAtMidnightTaipei), { kind: "memorial" });
assert.equal(getTripCoverDateLabel(finishedTrip, true, endedAtMidnightTaipei), "旅程已結束");
assert.deepEqual(getTripCoverDateRange(finishedTrip), {
  startDate: "2026-12-09",
  endDate: "2026-12-11",
});

const [modalSource, workspaceSource, appSource, cloudSource, cropSource, rendererSource, editorSource, coverServiceSource, introSource, cardCropSource, cardRendererSource, photoUtilsSource, tripTypesSource] = await Promise.all([
  readFile(new URL("../src/components/TripEditorModal.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/hooks/useTripWorkspace.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/App.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/services/tripCloudService.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/utils/tripCoverCrop.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/utils/tripCoverRenderer.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/components/CoverPhotoCropEditor.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/services/itineraryCoverPhotoService.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/components/TripIntroCover.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/utils/itineraryCoverCrop.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/utils/itineraryCoverRenderer.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/utils/itineraryCoverPhoto.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/types/trip.ts", import.meta.url), "utf8"),
]);
// Trip covers use an immersive 9:19.5 output. Foreground always fills by width;
// vertical overflow is cropped, and any uncovered vertical space uses blurred fill.
// Attraction-card images stay square.
const cropModule = await import("../src/utils/tripCoverCrop.ts");
const portraitCover = cropModule.getTripCoverPlacement(852, 1846, cropModule.DEFAULT_TRIP_COVER_CROP);
assert.equal(portraitCover.mode, "blurred-vertical-fill");
assert.deepEqual(
  { x: portraitCover.x, y: portraitCover.y, width: portraitCover.width, height: portraitCover.height },
  { x: 0, y: 0, width: 540, height: 1170 },
);
const wideCover = cropModule.getTripCoverPlacement(1600, 900, cropModule.DEFAULT_TRIP_COVER_CROP);
assert.equal(wideCover.mode, "blurred-vertical-fill");
assert.equal(wideCover.width, cropModule.TRIP_COVER_OUTPUT_WIDTH);
assert.ok(wideCover.height < cropModule.TRIP_COVER_OUTPUT_HEIGHT);
const shortCover = cropModule.getTripCoverPlacement(400, 1000, cropModule.DEFAULT_TRIP_COVER_CROP);
assert.equal(shortCover.mode, "blurred-vertical-fill");
assert.equal(shortCover.width, cropModule.TRIP_COVER_OUTPUT_WIDTH);
assert.ok(shortCover.height > cropModule.TRIP_COVER_OUTPUT_HEIGHT);
const zoomedCrop = cropModule.getTripCoverPlacement(852, 1846, { zoom: 2, offsetX: 1, offsetY: -1 });
assert.equal(zoomedCrop.width, portraitCover.width * 2);
assert.equal(zoomedCrop.height, portraitCover.height * 2);
assert.throws(() => cropModule.getTripCoverPlacement(0, 1000, cropModule.DEFAULT_TRIP_COVER_CROP));
assert.match(cropSource, /TRIP_COVER_ASPECT_WIDTH = 9/);
assert.match(cropSource, /TRIP_COVER_ASPECT_HEIGHT = 19\.5/);
assert.match(cropSource, /TRIP_COVER_OUTPUT_WIDTH = 540/);
assert.match(cropSource, /TRIP_COVER_OUTPUT_HEIGHT = 1170/);
assert.match(rendererSource, /getTripCoverPlacement/);
assert.doesNotMatch(rendererSource, /itineraryCoverCrop|drawItineraryCover/);
assert.match(editorSource, /TRIP_COVER_OUTPUT_WIDTH/);
assert.match(editorSource, /TRIP_COVER_OUTPUT_HEIGHT/);
assert.match(editorSource, /aspect-\[9\/19\.5\]/);
assert.match(editorSource, /drawTripCover/);
assert.doesNotMatch(editorSource, /76×76 卡片預覽|itineraryCoverCrop|itineraryCoverRenderer/);
assert.match(coverServiceSource, /drawTripCover\(/);
assert.match(coverServiceSource, /canvas\.width = TRIP_COVER_OUTPUT_WIDTH/);
assert.match(coverServiceSource, /canvas\.height = TRIP_COVER_OUTPUT_HEIGHT/);
assert.match(coverServiceSource, /compressCommonsPhoto[\s\S]*?drawItineraryCover/);
assert.match(cardCropSource, /outputSize = 640/);
assert.match(cardRendererSource, /getItineraryCoverPlacement/);
assert.doesNotMatch(cardRendererSource, /tripCoverCrop|tripCoverRenderer/);
assert.match(photoUtilsSource, /isTripCoverPhoto/);
assert.match(photoUtilsSource, /legacyPortraitSquare/);
assert.match(photoUtilsSource, /legacySquare/);
assert.match(photoUtilsSource, /immersiveCover/);
assert.match(photoUtilsSource, /isItineraryCoverPhoto\(item\.coverPhoto\)/);
assert.match(tripTypesSource, /tripCoverPhoto\?: TripCoverPhoto/);
assert.match(tripTypesSource, /coverPhoto\?: ItineraryCoverPhoto/);
assert.match(introSource, /drawTripCover\(context, image, image\.naturalWidth, image\.naturalHeight, DEFAULT_TRIP_COVER_CROP\)/);
assert.match(introSource, /coverRenderUrl/);
assert.match(introSource, /coverLoadComplete/);
assert.match(introSource, /setCoverLoadCompletePath/);
assert.doesNotMatch(introSource, /setCoverImageUrl|setCoverRenderUrl|setCoverLoadComplete\(/);
assert.match(introSource, /createSignedUrl\(coverStoragePath, 3600\)/);
assert.match(introSource, /loadCachedCover/);
assert.match(introSource, /cachedUrl = await loadCachedCover\(\)[\s\S]*?if \(cachedUrl\) setLoadedSource\(cachedUrl\)[\s\S]*?createSignedUrl/);
assert.match(introSource, /Keep the cached cover visible when online access fails/);
assert.match(introSource, /\{coverStoragePath \? \(/);
assert.match(introSource, /aria-label="正在載入旅程封面"/);
assert.match(introSource, /TRIP_COVER_OUTPUT_WIDTH/);
assert.match(introSource, /TRIP_COVER_OUTPUT_HEIGHT/);
assert.doesNotMatch(introSource, /object-contain.*opacity-100/);
assert.match(introSource, /Math\.floor\(index \/ 8\)/, "Trip intro title must force a line break after every 8 characters.");
assert.match(introSource, /className="block"/, "Each 8-character title chunk must render on its own line.");
assert.match(introSource, /object-cover opacity-100/, "The full-screen cover image must retain full opacity.");
assert.match(introSource, /from-slate-950\/75 via-slate-950\/10 to-transparent/, "The text contrast gradient must be limited to the lower portion of the cover.");
assert.doesNotMatch(introSource, /blur-2xl/, "The full-screen cover no longer needs the old always-blurred background layer.");

const settingsStart = modalSource.indexOf('<summary className="cursor-pointer list-none text-sm font-bold text-slate-700">其他設定</summary>');
const coverEntry = modalSource.indexOf("旅程封面", settingsStart);
const settingsEnd = modalSource.indexOf("</details>", settingsStart);
assert.ok(settingsStart >= 0 && coverEntry > settingsStart && coverEntry < settingsEnd,
  "Trip cover entry must be inside Other Settings.");
const accountingEntry = modalSource.indexOf("記帳代號設定", settingsStart);
const editorsEntry = modalSource.indexOf("可編輯者 Google Email", settingsStart);
const publicEntry = modalSource.indexOf("公開行程", settingsStart);
assert.ok(accountingEntry > publicEntry && editorsEntry > accountingEntry && editorsEntry < settingsEnd,
  "Accounting aliases and trip editors must be the final entries inside Other Settings.");
assert.match(modalSource, /aspect-\[9\/19\.5\]/, "Saved cover preview must use the same portrait aspect ratio.");
assert.match(modalSource, /mode === "create" \|\| \(mode === "edit" && trip\)/,
  "Trip cover entry must render for both create and edit modes.");
assert.match(modalSource, /mode === "create" && tripCoverFile\s*\?\s*\{ file: tripCoverFile, crop: tripCoverCrop \}/,
  "New-trip cover selection must be passed to the create callback.");
assert.match(modalSource, /const uploadedCover = await uploadUserItineraryCoverPhoto/);
assert.match(modalSource, /const cloudRecord = await getCloudTripRecord\(supabase, trip\.id\)/,
  "After an edit save fails, read the cloud record before compensating the uploaded object");
assert.match(modalSource, /cloudRecord\.detail\.content\.tripCoverPhoto\?\.storagePath !== uploadedCoverPath/);
assert.match(modalSource, /scheduleItineraryCoverDeletion\(supabase, trip\.id, \[uploadedCoverPath\]\)/,
  "Only an uploaded cover that is not referenced after readback may enter ADR-007 cleanup");
assert.match(modalSource, /無法回讀雲端旅程，未清理新封面以避免誤刪/);
assert.match(coverServiceSource, /tc_create_itinerary_image_cleanup_intent/);
assert.match(coverServiceSource, /if \(intent\.status === "blocked"\)/);

// ADR-007 §12.2: pending cleanup status is queried and summarized by the service,
// while UI callers consume the typed summary instead of invoking the RPC directly.
assert.match(coverServiceSource, /export interface ItineraryImageCleanupStatusSummary/);
assert.match(coverServiceSource, /export const getItineraryImageCleanupStatusSummary/);
assert.match(coverServiceSource, /tc_list_pending_itinerary_image_cleanup_intents/);
assert.match(coverServiceSource, /throw error/);
assert.match(coverServiceSource, /pending:[\s\S]*blocked:[\s\S]*unknown:/);
assert.doesNotMatch(modalSource, /tc_list_pending_itinerary_image_cleanup_intents/);
assert.match(modalSource, /getItineraryImageCleanupStatusSummary\(supabase, trip\.id\)/);
assert.match(modalSource, /summary\.pending/);
assert.match(modalSource, /summary\.blocked/);
assert.match(modalSource, /summary\.unknown/);
assert.match(modalSource, /if \(!active\) return/);

const createCoverFlow = workspaceSource.indexOf("let coverUploadError: string | null = null;");
const uploadAfterCreate = workspaceSource.indexOf("uploadUserItineraryCoverPhoto(", createCoverFlow);
const persistCoverMetadata = workspaceSource.indexOf("saveTripRecordWithCloudSync(", uploadAfterCreate);
assert.ok(createCoverFlow >= 0 && uploadAfterCreate > createCoverFlow && persistCoverMetadata > uploadAfterCreate,
  "New-trip cover must upload after trip creation and then persist its metadata.");
assert.match(appSource, /createTrip\(nextInput, canManageEditors, tripCoverSelection\)/,
  "App must forward the selected cover to trip creation.");


// ADR-007: unknown results remain retryable, but only explicit Storage API confirmation
// may be persisted as success; unresolved/missing results must stay unknown.
assert.match(cloudSource, /item\.status === "pending" \|\| item\.status === "unknown"/);
assert.match(cloudSource, /supabase\.storage\.from\(ITINERARY_COVER_BUCKET\)\.remove\(batch\)/);
assert.match(cloudSource, /removed\.has\(path\)/);
assert.match(cloudSource, /tc_record_trip_itinerary_image_deletion_success/);
assert.match(cloudSource, /tc_mark_trip_itinerary_image_deletion_pending/);
assert.match(cloudSource, /response\.error/);

// ADR-007: card-photo replacement/removal cleanup must run only after the
// itinerary save path has confirmed cloud synchronization, and must compare
// the previous full Trip detail against the final cloud-confirmed detail.
const cardSaveStart = workspaceSource.indexOf("const saveItineraryTripDetail = useCallback(");
const cardSaveEnd = workspaceSource.indexOf("const recordItineraryResolutionChoice", cardSaveStart);
assert.ok(cardSaveStart >= 0 && cardSaveEnd > cardSaveStart,
  "Daily itinerary save callback must be discoverable.");
const cardSaveSource = workspaceSource.slice(cardSaveStart, cardSaveEnd);
const cleanupCalls = [...cardSaveSource.matchAll(/scheduleItineraryCoverDeletion\(/g)]
  .map((match) => match.index);
assert.equal(cleanupCalls.length, 2,
  "Both cloud-confirmed success paths must schedule old cover-photo cleanup.");
const alreadySyncedBranch = cardSaveSource.indexOf('if (reconciliation.status === "already-synced")');
const alreadySyncedReturn = cardSaveSource.indexOf("return { localSaved: true, cloudSynced: true };");
const casSaveResult = cardSaveSource.indexOf("const savedTrip =");
const confirmedSaveReturn = cardSaveSource.lastIndexOf("return { localSaved: true, cloudSynced: true };");
assert.ok(cleanupCalls[0] > alreadySyncedBranch && cleanupCalls[0] < alreadySyncedReturn,
  "Already-synced cloud readback must clean old paths before returning success.");
assert.ok(cleanupCalls[1] > casSaveResult && cleanupCalls[1] < confirmedSaveReturn,
  "CAS/readback-confirmed save must clean old paths before returning success.");
assert.match(cardSaveSource, /getUnusedItineraryCoverPaths\(/,
  "Cleanup must diff previous and final confirmed Trip photo paths.");
assert.match(cardSaveSource, /cloudRecord\.detail\.content\.daysData/,
  "Cleanup must use cloud-confirmed itinerary data.");
const offlineReturn = cardSaveSource.indexOf("if (!navigator.onLine)");
assert.ok(offlineReturn >= 0 && offlineReturn < cleanupCalls[0],
  "Offline saves must return before the cloud-confirmed cleanup path.");
assert.match(modalSource, /繼續未完成的旅程刪除/);
assert.match(modalSource, /tripImageDeletionTask\.status === "blocked"/);

console.log("UI-02 trip cover lifecycle, create/edit entry and create-upload regression tests passed.");
