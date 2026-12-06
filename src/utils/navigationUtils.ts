import type { ConfirmedPlace, TravelMode } from "../types";
import { openExternalUrl } from "./browserSecurity.ts";

/**
 * 開啟 Google Maps 地點頁面，供查看評論、照片與其他地點資料。
 */
export const handlePlaceBrowse = (
  location: string,
  place?: ConfirmedPlace,
) => {
  if (!location) return;

  openExternalUrl(getGoogleMapsPlaceUrl(location, place?.placeId));
};

export const getGoogleMapsPlaceUrl = (
  location: string,
  placeId?: string,
): string => {
  const params = new URLSearchParams({
    api: "1",
    query: location,
  });
  if (placeId) params.set("query_place_id", placeId);

  return `https://www.google.com/maps/search/?${params.toString()}`;
};

export const getGoogleMapsRouteUrl = (
  origin: ConfirmedPlace,
  originLabel: string,
  destination: ConfirmedPlace,
  destinationLabel: string,
  mode: TravelMode,
): string => {
  const params = new URLSearchParams({
    api: "1",
    origin: originLabel,
    destination: destinationLabel,
    travelmode: ({ drive: "driving", walk: "walking", transit: "transit" })[mode],
  });
  if (origin.placeId) params.set("origin_place_id", origin.placeId);
  if (destination.placeId) params.set("destination_place_id", destination.placeId);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
};

export const handleRouteBrowse = (
  origin: ConfirmedPlace,
  originLabel: string,
  destination: ConfirmedPlace,
  destinationLabel: string,
  mode: TravelMode,
) => {
  openExternalUrl(getGoogleMapsRouteUrl(origin, originLabel, destination, destinationLabel, mode));
};

/** @deprecated 改用 handlePlaceBrowse，避免把地點查看誤稱為導航。 */
export const handleNavigate = handlePlaceBrowse;
