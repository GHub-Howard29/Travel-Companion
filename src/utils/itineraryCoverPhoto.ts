import type { ItineraryCoverPhoto, TripCoverPhoto, TripDetail } from "../types";
import {
  ITINERARY_COVER_BUCKET,
  MAX_ITINERARY_COVER_BYTES,
} from "../constants/appConstants.ts";

const HTTPS_URL = /^https:\/\/[^\s]+$/i;
const STORAGE_PATH = /^s_[0-9a-f]+\/s_[0-9a-f]+\/[0-9a-f-]{20,}\.webp$/;

export const isItineraryCoverPhoto = (
  value: unknown,
): value is ItineraryCoverPhoto => {
  if (!value || typeof value !== "object") return false;
  const photo = value as Partial<ItineraryCoverPhoto>;
  const commonValid =
    typeof photo.storagePath === "string" && STORAGE_PATH.test(photo.storagePath) &&
    typeof photo.selectedAt === "string" && !Number.isNaN(Date.parse(photo.selectedAt)) &&
    photo.modified === true &&
    Number.isSafeInteger(photo.width) && Number(photo.width) > 0 && Number(photo.width) <= 640 &&
    Number.isSafeInteger(photo.height) && Number(photo.height) > 0 && Number(photo.height) <= 640 &&
    photo.mime === "image/webp" &&
    Number.isSafeInteger(photo.size) && Number(photo.size) > 0 && Number(photo.size) <= MAX_ITINERARY_COVER_BYTES;
  if (!commonValid) return false;
  if (photo.source === "user-upload") {
    return photo.transformation === "blurred-background-resized-and-webp-transcoded";
  }
  if (photo.source !== "wikimedia-commons") return false;
  return typeof photo.fileTitle === "string" && photo.fileTitle.startsWith("File:") &&
    typeof photo.sourcePageUrl === "string" && HTTPS_URL.test(photo.sourcePageUrl) &&
    typeof photo.creator === "string" && Boolean(photo.creator.trim()) &&
    typeof photo.license === "string" && Boolean(photo.license.trim()) &&
    (photo.licenseUrl === undefined || HTTPS_URL.test(photo.licenseUrl)) &&
    (photo.transformation === undefined ||
      photo.transformation === "cropped-resized-and-webp-transcoded" ||
      photo.transformation === "blurred-background-resized-and-webp-transcoded") &&
    (photo.transformation === undefined || (
      typeof photo.credit === "string" && Boolean(photo.credit.trim()) &&
      typeof photo.licenseUrl === "string" && HTTPS_URL.test(photo.licenseUrl)
    ));
};

export const isTripCoverPhoto = (
  value: unknown,
): value is TripCoverPhoto => {
  if (!value || typeof value !== "object") return false;
  const photo = value as Partial<TripCoverPhoto>;
  const legacyPortraitSquare = photo.width === 512 && photo.height === 640;
  const legacySquare = photo.width === 640 && photo.height === 640;
  const immersiveCover = Number.isSafeInteger(photo.width) && Number(photo.width) > 0 && Number(photo.width) <= 540 &&
    Number.isSafeInteger(photo.height) && Number(photo.height) > 0 && Number(photo.height) <= 1170 &&
    Math.abs(Number(photo.width) / Number(photo.height) - 540 / 1170) < 0.001;
  return typeof photo.storagePath === "string" && STORAGE_PATH.test(photo.storagePath) &&
    typeof photo.selectedAt === "string" && !Number.isNaN(Date.parse(photo.selectedAt)) &&
    photo.modified === true &&
    (legacyPortraitSquare || legacySquare || immersiveCover) &&
    photo.mime === "image/webp" &&
    Number.isSafeInteger(photo.size) && Number(photo.size) > 0 && Number(photo.size) <= MAX_ITINERARY_COVER_BYTES &&
    photo.source === "user-upload" &&
    photo.transformation === "blurred-background-resized-and-webp-transcoded";
};

export const sanitizeItineraryCoverPhotos = (
  content: TripDetail["content"],
): TripDetail["content"] => {
  let changed = false;
  const tripCoverPhoto = content.tripCoverPhoto === undefined || isTripCoverPhoto(content.tripCoverPhoto)
    ? content.tripCoverPhoto
    : undefined;
  if (content.tripCoverPhoto !== undefined && tripCoverPhoto === undefined) changed = true;
  const declaredDays = new Set(Array.isArray(content.days) ? content.days.map(String) : []);
  const daysData = Object.fromEntries(
    Object.entries(content.daysData).map(([day, items]) => {
      if (!declaredDays.has(day) || !Array.isArray(items)) return [day, items];
      return [
        day,
        items.map((item) => {
          if (item.coverPhoto === undefined || isItineraryCoverPhoto(item.coverPhoto)) return item;
          changed = true;
          const nextItem = { ...item };
          delete nextItem.coverPhoto;
          return nextItem;
        }),
      ];
    }),
  );
  return changed ? { ...content, daysData, tripCoverPhoto } : content;
};

export const getItineraryCoverPaths = (trip: TripDetail): Set<string> =>
  new Set([
    ...(trip.content.tripCoverPhoto?.storagePath ? [trip.content.tripCoverPhoto.storagePath] : []),
    ...Object.values(trip.content.daysData)
      .flat()
      .map((item) => item.coverPhoto?.storagePath)
      .filter((path): path is string => Boolean(path)),
  ]);

export const getUnusedItineraryCoverPaths = (
  previous: TripDetail,
  next: TripDetail,
): string[] => {
  const nextPaths = getItineraryCoverPaths(next);
  return [...getItineraryCoverPaths(previous)].filter((path) => !nextPaths.has(path));
};

export const getItineraryCoverPublicUrl = (
  supabaseUrl: string,
  storagePath: string,
): string => `${supabaseUrl}/storage/v1/object/public/${ITINERARY_COVER_BUCKET}/${storagePath}`;
