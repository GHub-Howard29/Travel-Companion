import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  clampItineraryCoverCrop,
  getItineraryCoverCropMaxZoom,
  getItineraryCoverPlacement,
} from "../src/utils/itineraryCoverCrop.ts";
import { isItineraryCoverPhoto } from "../src/utils/itineraryCoverPhoto.ts";

const projectRoot = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(projectRoot, path), "utf8");

assert.equal(getItineraryCoverCropMaxZoom(320, 180), 2.5);
assert.deepEqual(clampItineraryCoverCrop({ zoom: 9, offsetX: -2, offsetY: 2 }, 2.5), {
  zoom: 2.5,
  offsetX: -1,
  offsetY: 1,
});
assert.deepEqual(getItineraryCoverPlacement(1600, 900, { zoom: 1, offsetX: 0, offsetY: 0 }), {
  x: 0,
  y: 140,
  width: 640,
  height: 360,
}, "100% 必須完整置入橫向照片");
assert.deepEqual(getItineraryCoverPlacement(900, 1600, { zoom: 1, offsetX: 0, offsetY: 0 }), {
  x: 140,
  y: 0,
  width: 360,
  height: 640,
}, "100% 必須完整置入直向照片");

const userUpload = {
  source: "user-upload",
  storagePath: "s_74726970/s_6974656d/12345678-1234-1234-1234-123456789abc.webp",
  selectedAt: "2026-09-18T00:00:00.000Z",
  modified: true,
  transformation: "blurred-background-resized-and-webp-transcoded",
  width: 640,
  height: 640,
  mime: "image/webp",
  size: 90_000,
};
assert.equal(isItineraryCoverPhoto(userUpload), true);
assert.equal(isItineraryCoverPhoto({ ...userUpload, transformation: "cropped-resized-and-webp-transcoded" }), false);
assert.equal(isItineraryCoverPhoto({ ...userUpload, source: "pixabay" }), false);
assert.equal(isItineraryCoverPhoto({ ...userUpload, width: 540, height: 1170 }), false);

const page = read("src/components/ItineraryPage.tsx");
const tripCoverEditor = read("src/components/CoverPhotoCropEditor.tsx");
const cardPhotoEditor = read("src/components/ItineraryCardPhotoCropEditor.tsx");
const renderer = read("src/utils/itineraryCoverRenderer.ts");
const service = read("src/services/itineraryCoverPhotoService.ts");
const tripTypes = read("src/types/trip.ts");

assert.match(page, /Wikimedia Commons/);
assert.match(page, /value="user-upload"/);
assert.match(page, /請勿上傳侵權圖片，亦不得任意下載、複製或重製他人照片。/);
assert.match(page, /capture="environment"/);
assert.match(page, /從裝置或圖庫選擇/);
assert.match(page, /const selectedCoverCropSource = coverPhotoSource === "wikimedia-commons" && selectedCommonsPhoto/);
assert.match(page, /userCoverObjectUrlRef\.current !== objectUrl/);
assert.doesNotMatch(page, /\["Pexels", "Pixabay"\]/);

// Trip-level covers retain their dedicated portrait crop component.
assert.match(tripCoverEditor, /9 比 19\.5 直式裁切區/);
assert.match(tripCoverEditor, /drawTripCover/);
assert.match(tripCoverEditor, /aspect-\[9\/19\.5\]/);
assert.match(tripCoverEditor, /100%～250%/);

// Attraction-card photos use an independent square crop/editor contract.
assert.match(page, /import \{ ItineraryCardPhotoCropEditor \} from "\.\/ItineraryCardPhotoCropEditor"/);
assert.doesNotMatch(page, /import \{ CoverPhotoCropEditor \} from "\.\/CoverPhotoCropEditor"/);
assert.match(page, /<ItineraryCardPhotoCropEditor/);
assert.match(page, /uploadUserItineraryCardPhoto/);
assert.match(cardPhotoEditor, /aspect-square/);
assert.match(cardPhotoEditor, /width=\{MAX_ITINERARY_COVER_EDGE\}/);
assert.match(cardPhotoEditor, /height=\{MAX_ITINERARY_COVER_EDGE\}/);
assert.match(cardPhotoEditor, /drawItineraryCover/);
assert.match(cardPhotoEditor, /景點照片 1 比 1 正方形裁切區/);
assert.doesNotMatch(cardPhotoEditor, /drawTripCover|TRIP_COVER_OUTPUT/);

// User-uploaded card images must serialize the exact 640×640 metadata contract.
assert.match(service, /compressUserItineraryCardPhoto/);
assert.match(service, /uploadUserItineraryCardPhoto/);
assert.match(service, /canvas\.width = MAX_ITINERARY_COVER_EDGE/);
assert.match(service, /canvas\.height = MAX_ITINERARY_COVER_EDGE/);
assert.match(service, /drawItineraryCover\(context, bitmap, bitmap\.width, bitmap\.height, safeCrop\)/);
assert.match(service, /Promise<ItineraryCoverPhoto>/);
assert.match(service, /uploadUserItineraryCoverPhoto/);
assert.match(service, /source\.type && !ALLOWED_SOURCE_MIME\.has\(source\.type\)/);
assert.match(renderer, /context\.filter = `blur/);
assert.match(renderer, /getItineraryCoverPlacement/);
assert.match(tripTypes, /source: "user-upload"/);

console.log("景點照片與旅程封面裁切／上傳規格分離驗證通過。");
