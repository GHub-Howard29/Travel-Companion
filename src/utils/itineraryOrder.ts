import type { ItineraryItem, TripDetail } from "../types";
import { getRouteDiagnosticCardRef, recordRouteDiagnosticEvent } from "./temporaryRouteDiagnostics.ts";
import { getItineraryTimeValue } from "./itineraryTime.ts";
import {
  getPreferredTravelMode,
  getTravelNodeIndexes,
  isIncludedInTravelCalculation,
} from "./itineraryTravel.ts";

export type ItineraryIdFactory = () => string;

export const createItineraryItemId: ItineraryIdFactory = () =>
  globalThis.crypto?.randomUUID?.() ??
  `itinerary-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const ensureItineraryDaysDataIds = (
  daysData: TripDetail["content"]["daysData"],
  createId: ItineraryIdFactory = createItineraryItemId,
): TripDetail["content"]["daysData"] => {
  const usedIds = new Set<string>();

  return Object.fromEntries(
    Object.entries(daysData).map(([day, items]) => {
      // Legacy daysData may contain metadata such as "mode"; only day arrays
      // contain itinerary items and should receive stable card IDs.
      if (!Array.isArray(items)) return [day, items];

      return [
        day,
        items.map((item) => {
          const candidate = item.id?.trim();
          if (candidate && !usedIds.has(candidate)) {
            usedIds.add(candidate);
            return candidate === item.id ? item : { ...item, id: candidate };
          }

          let id = createId();
          while (!id || usedIds.has(id)) id = createId();
          usedIds.add(id);
          return { ...item, id };
        }),
      ];
    }),
  );
};

const withoutStaleTravelEstimate = (item: ItineraryItem): ItineraryItem => {
  if (!item.travelToNext) return item;
  const nextItem = { ...item, travelModeToNext: getPreferredTravelMode(item) };
  delete nextItem.travelToNext;
  return nextItem;
};

/** 清除重新排列或插入後，有效交通目的地已改變的路線快取。 */
export const invalidateChangedTravelDestinations = (
  before: ItineraryItem[],
  after: ItineraryItem[],
): ItineraryItem[] => {
  const buildDestinationMap = (items: ItineraryItem[]) => {
    const destinationById = new Map<string, string | null>();
    const nodeIndexes = getTravelNodeIndexes(items);
    nodeIndexes.forEach((itemIndex, nodePosition) => {
      const item = items[itemIndex];
      if (!item.id) return;
      const nextNodeIndex = nodeIndexes[nodePosition + 1];
      destinationById.set(item.id, nextNodeIndex === undefined ? null : items[nextNodeIndex]?.id ?? null);
    });
    return destinationById;
  };

  const previousDestinationById = buildDestinationMap(before);
  const nextDestinationById = buildDestinationMap(after);

  return after.map((item) => {
    if (!isIncludedInTravelCalculation(item)) {
      if (item.travelToNext) {
        recordRouteDiagnosticEvent("travel_estimate_invalidated_by_order", {
          source: "itinerary-order",
          cardRef: getRouteDiagnosticCardRef(item.id),
          reason: "excluded_from_travel_calculation",
          hasTravelEstimate: true,
        });
      }
      return withoutStaleTravelEstimate(item);
    }
    if (!item.id || !previousDestinationById.has(item.id)) return item;
    const previousDestinationId = previousDestinationById.get(item.id) ?? null;
    const nextDestinationId = nextDestinationById.get(item.id) ?? null;
    if (previousDestinationId === nextDestinationId) return item;
    if (item.travelToNext) {
      recordRouteDiagnosticEvent("travel_estimate_invalidated_by_order", {
        source: "itinerary-order",
        cardRef: getRouteDiagnosticCardRef(item.id),
        reason: "destination_node_changed",
        previousDestinationRef: getRouteDiagnosticCardRef(previousDestinationId),
        nextDestinationRef: getRouteDiagnosticCardRef(nextDestinationId),
        hasTravelEstimate: true,
      });
    }
    return withoutStaleTravelEstimate(item);
  });
};

export const reorderItineraryItems = (
  items: ItineraryItem[],
  activeId: string,
  overId: string,
): ItineraryItem[] => {
  const fromIndex = items.findIndex((item) => item.id === activeId);
  const toIndex = items.findIndex((item) => item.id === overId);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return items;

  const nextItems = [...items];
  const [movedItem] = nextItems.splice(fromIndex, 1);
  nextItems.splice(toIndex, 0, movedItem);
  return invalidateChangedTravelDestinations(items, nextItems);
};

export const moveItineraryItem = (
  items: ItineraryItem[],
  itemId: string,
  direction: -1 | 1,
): ItineraryItem[] => {
  const currentIndex = items.findIndex((item) => item.id === itemId);
  const target = items[currentIndex + direction];
  return currentIndex < 0 || !target?.id
    ? items
    : reorderItineraryItems(items, itemId, target.id);
};

export const createItineraryCopy = (
  source: ItineraryItem,
  time: string,
  departureTime: string,
  createId: ItineraryIdFactory = createItineraryItemId,
): ItineraryItem => {
  const copy = { ...source, id: createId(), time, departureTime };
  delete copy.travelModeToNext;
  delete copy.travelToNext;
  // A terminal rejection belongs to the original card's saved location identity.
  delete copy.mapCodeStatus;
  // MAPCODE and its confirmed Place belong to the destination data, not the
  // outgoing route edge. Preserve manual, automatic, and legacy values as-is.
  return copy;
};

/** 依到達時間插入；同時間放在既有卡片之後，無有效時間則放在最後。 */
export const insertItineraryCopyByTime = (
  items: ItineraryItem[],
  copy: ItineraryItem,
): ItineraryItem[] => {
  const copyTime = getItineraryTimeValue(copy.time);
  const insertionIndex = copyTime === null
    ? items.length
    : items.findIndex((item) => {
        const itemTime = getItineraryTimeValue(item.time);
        return itemTime === null || itemTime > copyTime;
      });
  const targetIndex = insertionIndex < 0 ? items.length : insertionIndex;
  const nextItems = [...items];
  nextItems.splice(targetIndex, 0, copy);
  return invalidateChangedTravelDestinations(items, nextItems);
};

export const copyItineraryItemToDays = (
  daysData: TripDetail["content"]["daysData"],
  targetDays: number[],
  source: ItineraryItem,
  time: string,
  departureTime: string,
  createId: ItineraryIdFactory = createItineraryItemId,
): TripDetail["content"]["daysData"] => {
  const nextDaysData = { ...daysData };
  targetDays.forEach((day) => {
    const dayKey = String(day);
    nextDaysData[dayKey] = insertItineraryCopyByTime(
      nextDaysData[dayKey] ?? [],
      createItineraryCopy(source, time, departureTime, createId),
    );
  });
  return nextDaysData;
};
