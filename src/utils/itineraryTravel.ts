import type {
  ConfirmedPlace,
  ItineraryItem,
  SavedTravelEstimate,
  TransitVehicle,
  TravelMode,
  TripDetail,
} from "../types";
import { getItineraryTimeValue } from "./itineraryTime.ts";
import {
  getRouteDiagnosticCardRef,
  getRouteDiagnosticPlaceRef,
  recordRouteDiagnosticEvent,
} from "./temporaryRouteDiagnostics.ts";

export type TravelTimeWarning =
  | { type: "conflict" }
  | { type: "insufficient"; shortfallMinutes: number }
  | null;

export const isConfirmedPlace = (
  place: ConfirmedPlace | null | undefined,
): place is ConfirmedPlace =>
  Boolean(
    place &&
      typeof place.placeId === "string" &&
      place.placeId.trim().length >= 10,
  );

export const getPlaceKey = (place: ConfirmedPlace): string =>
  `place:${place.placeId.trim()}`;

const isTravelMode = (value: unknown): value is TravelMode =>
  value === "drive" || value === "walk" || value === "transit";

export const isIncludedInTravelCalculation = (item: ItineraryItem): boolean => {
  if (item.type === "餐飲") return item.includeInTravelCalculation !== false;
  if (item.type === "其他") return item.includeInTravelCalculation === true;
  return true;
};

export const getTravelNodeIndexes = (items: ItineraryItem[]): number[] =>
  items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => isIncludedInTravelCalculation(item))
    .map(({ index }) => index);

export const getPreferredTravelMode = (
  origin: ItineraryItem,
): TravelMode => {
  if (isTravelMode(origin.travelModeToNext)) return origin.travelModeToNext;
  if (isTravelMode(origin.travelToNext?.mode)) return origin.travelToNext.mode;
  return "drive";
};

export const isFlightConnection = (
  origin: ItineraryItem,
  destination: ItineraryItem,
): boolean => {
  void destination;
  return origin.travelKind === "flight";
};

export const hasDistinctConfirmedPlaces = (
  origin: ItineraryItem,
  destination: ItineraryItem,
): boolean =>
  isConfirmedPlace(origin.place) &&
  isConfirmedPlace(destination.place) &&
  getPlaceKey(origin.place) !== getPlaceKey(destination.place);

/**
 * 找出剛儲存的活動前後，已具備兩個有效地點但尚無可用估算的交通區段。
 * 回傳值是每個區段起點在 items 中的索引。
 */
export interface TravelSegmentIndexPair {
  originIndex: number;
  destinationIndex: number;
}

export const getTravelSegmentsNeedingEstimate = (
  items: ItineraryItem[],
  changedIndex: number,
): TravelSegmentIndexPair[] => {
  const nodeIndexes = getTravelNodeIndexes(items);
  const pairs = nodeIndexes.slice(0, -1).map((originIndex, index) => ({
    originIndex,
    destinationIndex: nodeIndexes[index + 1],
  }));

  return pairs.filter(({ originIndex, destinationIndex }) => {
    if (changedIndex < originIndex || changedIndex > destinationIndex) return false;
    const origin = items[originIndex];
    const destination = items[destinationIndex];
    return Boolean(
      origin &&
        destination &&
        hasDistinctConfirmedPlaces(origin, destination) &&
        !isFlightConnection(origin, destination) &&
        !getSavedTravelEstimate(origin, destination, "estimate-eligibility"),
    );
  });
};

export const getTravelSegmentsAfterDeletion = (
  before: ItineraryItem[],
  after: ItineraryItem[],
  deletedIndex: number,
): TravelSegmentIndexPair[] => {
  const previousNodeIndexes = getTravelNodeIndexes(before);
  const deletedNodePosition = previousNodeIndexes.indexOf(deletedIndex);
  if (
    deletedNodePosition <= 0 ||
    deletedNodePosition >= previousNodeIndexes.length - 1
  ) {
    return [];
  }

  const previousOrigin = before[previousNodeIndexes[deletedNodePosition - 1]];
  if (!previousOrigin?.id) return [];

  const newOriginIndex = after.findIndex((item) => item.id === previousOrigin.id);
  if (newOriginIndex < 0) return [];

  return getTravelSegmentsNeedingEstimate(after, newOriginIndex).filter(
    ({ originIndex }) => originIndex === newOriginIndex,
  );
};

export const getAdjacentTravelOriginIndexesNeedingEstimate = (
  items: ItineraryItem[],
  changedIndex: number,
): number[] =>
  getTravelSegmentsNeedingEstimate(items, changedIndex).map(
    ({ originIndex }) => originIndex,
  );

export const getSavedTravelEstimate = (
  origin: ItineraryItem,
  destination: ItineraryItem,
  source = "unspecified",
): SavedTravelEstimate | null => {
  const originPlaceConfirmed = isConfirmedPlace(origin.place);
  const destinationPlaceConfirmed = isConfirmedPlace(destination.place);
  const flightConnection = isFlightConnection(origin, destination);
  const estimate = origin.travelToNext;
  const now = Date.now();
  const expiresAt = estimate ? new Date(estimate.expiresAt).getTime() : Number.NaN;
  const expiryValid = Number.isFinite(expiresAt);
  const expired = expiryValid && expiresAt <= now;
  const departureTimeBasisMatches = Boolean(
    !estimate || estimate.mode !== "transit" ||
    estimate.departureTimeBasis === (origin.departureTime || origin.time)
  );
  const originKeyMatches = Boolean(
    estimate && originPlaceConfirmed && estimate.originKey === getPlaceKey(origin.place!),
  );
  const destinationKeyMatches = Boolean(
    estimate && destinationPlaceConfirmed && estimate.destinationKey === getPlaceKey(destination.place!),
  );

  let reason: string | null = null;
  if (!originPlaceConfirmed) reason = "origin_place_unconfirmed";
  else if (!destinationPlaceConfirmed) reason = "destination_place_unconfirmed";
  else if (flightConnection) reason = "flight_connection";
  else if (!estimate) reason = "missing_estimate";
  else if (!expiryValid) reason = "invalid_expiry";
  else if (expired) reason = "expired";
  else if (!departureTimeBasisMatches) reason = "transit_time_basis_mismatch";
  else if (!originKeyMatches) reason = "origin_key_mismatch";
  else if (!destinationKeyMatches) reason = "destination_key_mismatch";

  const isValid = reason === null && Boolean(estimate);
  const originCardRef = getRouteDiagnosticCardRef(origin.id);
  const destinationCardRef = getRouteDiagnosticCardRef(destination.id);
  recordRouteDiagnosticEvent(
    "saved_estimate_validation",
    {
      source,
      reason: reason ?? "valid",
      originCardRef,
      destinationCardRef,
      originPlaceRef: getRouteDiagnosticPlaceRef(origin.place?.placeId),
      destinationPlaceRef: getRouteDiagnosticPlaceRef(destination.place?.placeId),
      estimateOriginPlaceRef: typeof estimate?.originKey === "string" && estimate.originKey.startsWith("place:")
        ? getRouteDiagnosticPlaceRef(estimate.originKey.slice(6))
        : null,
      estimateDestinationPlaceRef: typeof estimate?.destinationKey === "string" && estimate.destinationKey.startsWith("place:")
        ? getRouteDiagnosticPlaceRef(estimate.destinationKey.slice(6))
        : null,
      mode: estimate?.mode ?? null,
      hasEstimate: Boolean(estimate),
      originPlaceConfirmed,
      destinationPlaceConfirmed,
      flightConnection,
      expiryValid,
      expired,
      expiresInMs: expiryValid ? expiresAt - now : null,
      departureTimeBasisMatches,
      originKeyMatches,
      destinationKeyMatches,
    },
    { dedupeKey: `saved-estimate:${origin.id ?? "unknown"}:${destination.id ?? "unknown"}:${source}` },
  );

  return isValid && estimate ? estimate : null;
};

export const getTravelTimeWarning = (
  origin: ItineraryItem,
  destination: ItineraryItem,
  estimate: SavedTravelEstimate | null,
): TravelTimeWarning => {
  if (isFlightConnection(origin, destination)) return null;
  const departure = getItineraryTimeValue(origin.departureTime || origin.time);
  const arrival = getItineraryTimeValue(destination.time);
  if (departure === null || arrival === null) return null;
  if (departure > arrival) return { type: "conflict" };
  if (!estimate) return null;

  const availableSeconds = (arrival - departure) * 60;
  if (availableSeconds >= estimate.durationSeconds) return null;

  return {
    type: "insufficient",
    shortfallMinutes: Math.max(
      1,
      Math.ceil((estimate.durationSeconds - availableSeconds) / 60),
    ),
  };
};

export const formatTravelDuration = (durationSeconds: number): string => {
  const minutes = Math.max(1, Math.round(durationSeconds / 60));
  if (minutes < 60) return `${minutes} 分鐘`;

  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} 小時 ${remainder} 分鐘` : `${hours} 小時`;
};

export const formatTravelDistance = (distanceMeters: number): string => {
  if (distanceMeters < 1_000) return `${Math.max(1, Math.round(distanceMeters))} 公尺`;
  return `${(distanceMeters / 1_000).toFixed(distanceMeters < 10_000 ? 1 : 0)} 公里`;
};

export const getTravelModeLabel = (mode: TravelMode): string =>
  ({ drive: "開車", walk: "步行", transit: "大眾運輸" })[mode];

export const getTransitVehicleLabel = (
  vehicle: TransitVehicle | undefined,
): string =>
  ({
    bus: "公車",
    rail: "鐵路",
    subway: "捷運",
    tram: "路面電車",
    ferry: "渡輪",
    other: "大眾運輸",
  })[vehicle ?? "other"];

/** 讀取與再次同步時移除已超過 Google Maps 允許快取期限的交通結果。 */
export const removeExpiredTravelEstimates = (
  content: TripDetail["content"],
  now = Date.now(),
  source = "unspecified",
): TripDetail["content"] => {
  let changed = false;
  const declaredDays = new Set(Array.isArray(content.days) ? content.days.map(String) : []);
  const daysData = Object.fromEntries(
    Object.entries(content.daysData).map(([day, items]) => {
      if (!declaredDays.has(day) || !Array.isArray(items)) return [day, items];
      return [
        day,
        items.map((item) => {
          if (!item.travelToNext) return item;
          const preferredMode = getPreferredTravelMode(item);
          const preferredModeChanged = item.travelModeToNext !== preferredMode;
          const itemWithPreference = preferredModeChanged
            ? { ...item, travelModeToNext: preferredMode }
            : item;
          if (preferredModeChanged) {
            changed = true;
            recordRouteDiagnosticEvent("travel_mode_preference_normalized", {
              source,
              cardRef: getRouteDiagnosticCardRef(item.id),
              mode: preferredMode,
              preferredModeChanged: true,
            });
          }
          const expiresAt = new Date(item.travelToNext.expiresAt).getTime();
          if (Number.isFinite(expiresAt) && expiresAt > now) return itemWithPreference;
          changed = true;
          recordRouteDiagnosticEvent("travel_estimate_removed", {
            source,
            cardRef: getRouteDiagnosticCardRef(item.id),
            reason: Number.isFinite(expiresAt) ? "expired" : "invalid_expiry",
            mode: item.travelToNext.mode,
            expiresInMs: Number.isFinite(expiresAt) ? expiresAt - now : null,
          });
          const nextItem = { ...itemWithPreference };
          delete nextItem.travelToNext;
          return nextItem;
        }),
      ];
    }),
  );

  return changed ? { ...content, daysData } : content;
};
