import type { ItineraryItem, SavedTravelEstimate, TravelMode } from "../types";
import {
  getPreferredTravelMode,
  getSavedTravelEstimate,
  getTravelNodeIndexes,
  hasDistinctConfirmedPlaces,
  isFlightConnection,
  withTravelModePreference,
} from "./itineraryTravel.ts";

export interface ItineraryRouteRefreshFailure {
  originIndex: number;
  destinationIndex: number;
  reason: "offline" | "request-failed";
}

export interface ItineraryRouteRefreshResult {
  items: ItineraryItem[];
  eligibleSegments: number;
  cacheHits: number;
  manualSegments: number;
  refreshedSegments: Array<{
    originIndex: number;
    destinationIndex: number;
    estimate: SavedTravelEstimate;
  }>;
  failedSegments: ItineraryRouteRefreshFailure[];
  changed: boolean;
}

export interface ItineraryRouteRefreshOptions {
  isOnline: boolean;
  resolveEstimate: (
    origin: ItineraryItem,
    destination: ItineraryItem,
    mode: TravelMode,
  ) => Promise<SavedTravelEstimate>;
}

/**
 * Refresh all eligible adjacent route segments for one day.
 * Valid card estimates and manual transit durations take precedence over provider requests.
 * Individual request failures do not discard successful segments; stale estimates are cleared.
 */
export const refreshItineraryRoutes = async (
  sourceItems: ItineraryItem[],
  options: ItineraryRouteRefreshOptions,
): Promise<ItineraryRouteRefreshResult> => {
  const items = sourceItems.map((item) => ({ ...item }));
  const nodeIndexes = getTravelNodeIndexes(sourceItems);
  const refreshedSegments: ItineraryRouteRefreshResult["refreshedSegments"] = [];
  const failedSegments: ItineraryRouteRefreshFailure[] = [];
  let eligibleSegments = 0;
  let cacheHits = 0;
  let manualSegments = 0;
  let changed = false;

  for (let position = 0; position < nodeIndexes.length - 1; position += 1) {
    const originIndex = nodeIndexes[position];
    const destinationIndex = nodeIndexes[position + 1];
    const origin = items[originIndex];
    const destination = items[destinationIndex];
    if (
      !hasDistinctConfirmedPlaces(origin, destination) ||
      isFlightConnection(origin, destination)
    ) {
      continue;
    }

    eligibleSegments += 1;
    const mode = getPreferredTravelMode(origin);
    const hasManualDuration = mode === "transit" &&
      Number.isSafeInteger(origin.manualTravelDurationMinutes) &&
      (origin.manualTravelDurationMinutes ?? 0) > 0;

    if (hasManualDuration) {
      if (origin.travelToNext) {
        items[originIndex] = withTravelModePreference(origin, mode);
        changed = true;
      }
      manualSegments += 1;
      continue;
    }

    if (getSavedTravelEstimate(origin, destination, "route-refresh-cache")) {
      cacheHits += 1;
      continue;
    }

    if (!options.isOnline) {
      if (origin.travelToNext) {
        items[originIndex] = withTravelModePreference(origin, mode);
        changed = true;
      }
      failedSegments.push({ originIndex, destinationIndex, reason: "offline" });
      continue;
    }

    try {
      const estimate = await options.resolveEstimate(origin, destination, mode);
      items[originIndex] = {
        ...origin,
        travelModeToNext: mode,
        travelToNext: estimate,
      };
      refreshedSegments.push({ originIndex, destinationIndex, estimate });
      changed = true;
    } catch {
      if (origin.travelToNext) {
        items[originIndex] = withTravelModePreference(origin, mode);
        changed = true;
      }
      failedSegments.push({ originIndex, destinationIndex, reason: "request-failed" });
    }
  }

  return {
    items,
    eligibleSegments,
    cacheHits,
    manualSegments,
    refreshedSegments,
    failedSegments,
    changed,
  };
};
