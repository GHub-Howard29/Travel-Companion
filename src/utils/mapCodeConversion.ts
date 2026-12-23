import type { ItineraryItem, TripDetail } from "../types";

export interface MapCodeConversionResult {
  cardId: string;
  placeId: string;
  mapCode: string;
}

export const roundCoordinateToSixDecimals = (value: number): number =>
  Number(value.toFixed(6));

export const coordinatesMatchAtSixDecimals = (
  left: { latitude: number; longitude: number },
  right: { latitude: number; longitude: number },
): boolean =>
  roundCoordinateToSixDecimals(left.latitude) === roundCoordinateToSixDecimals(right.latitude) &&
  roundCoordinateToSixDecimals(left.longitude) === roundCoordinateToSixDecimals(right.longitude);

export const updateCardMapCodeInLatestTrip = (
  latestTrip: TripDetail,
  result: MapCodeConversionResult,
  requestCoordinates: { latitude: number; longitude: number },
  currentCoordinates: { latitude: number; longitude: number },
): Record<string, ItineraryItem[]> | null => {
  if (!coordinatesMatchAtSixDecimals(requestCoordinates, currentCoordinates)) return null;

  let targetDayKey: string | null = null;
  let targetCard: ItineraryItem | null = null;

  for (const [dayKey, items] of Object.entries(latestTrip.content.daysData)) {
    if (!Array.isArray(items)) continue;
    const found = items.find(item => item.id === result.cardId);
    if (found) {
      if (targetCard) return null;
      targetDayKey = dayKey;
      targetCard = found;
    }
  }

  if (!targetDayKey || !targetCard || targetCard.place?.placeId !== result.placeId ||
      (targetCard.mapCodeSource === "manual" && typeof targetCard.mapCode === "string" && targetCard.mapCode.length > 0)) return null;

  const currentDayItems = latestTrip.content.daysData[targetDayKey];
  if (!Array.isArray(currentDayItems)) return null;

  return {
    ...latestTrip.content.daysData,
    [targetDayKey]: currentDayItems.map(item => item.id === result.cardId
      ? { ...item, mapCode: result.mapCode, mapCodeSource: "automatic" as const }
      : item),
  };
};

export const requestMapCodeForCard = async (
  getCoordinates: (tripId: string, placeId: string) => Promise<{ placeId: string; latitude: number; longitude: number }>,
  tripId: string,
  card: Pick<ItineraryItem, "id" | "place">,
  requestId: string,
  sendToDesktopBridge: (input: {
    requestId: string;
    latitude: number;
    longitude: number;
  }) => Promise<{ requestId: string; latitude: number; longitude: number; mapcode: string }>,
): Promise<MapCodeConversionResult & { coordinates: { latitude: number; longitude: number } }> => {
  const cardId = card.id;
  const placeId = card.place?.placeId;
  if (!cardId || !placeId) throw new Error("MapCode 轉換需要穩定卡片 ID 與已確認的 Place ID。");

  if (!requestId) throw new Error("MapCode 轉換需要本次請求識別碼。");
  const coordinates = await getCoordinates(tripId, placeId);
  if (coordinates.placeId !== placeId ||
      !Number.isFinite(coordinates.latitude) ||
      coordinates.latitude < -90 || coordinates.latitude > 90 ||
      !Number.isFinite(coordinates.longitude) ||
      coordinates.longitude < -180 || coordinates.longitude > 180) {
    throw new Error("Google Places Details 未回傳與卡片地點相符的有效 WGS84 座標。");
  }
  const response = await sendToDesktopBridge({
    requestId,
    latitude: coordinates.latitude,
    longitude: coordinates.longitude,
  });

  if (response.requestId !== requestId ||
      !Number.isFinite(response.latitude) ||
      !Number.isFinite(response.longitude) ||
      !coordinatesMatchAtSixDecimals(response, coordinates) ||
      typeof response.mapcode !== "string" ||
      response.mapcode.trim().length === 0) {
    throw new Error("Mapion 回傳資料與本次轉換請求不一致。");
  }

  return {
    cardId,
    placeId,
    mapCode: response.mapcode,
    coordinates,
  };
};
