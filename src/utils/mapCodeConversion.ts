import type { ItineraryItem, TripDetail } from "../types";

export interface MapCodeConversionResult {
  cardId: string;
  placeId: string;
  mapCode: string;
  coordinates: { latitude: number; longitude: number };
}

const truncateCoordinateToTwoDecimals = (value: number): number =>
  Math.trunc(Math.abs(value) * 100) / 100;

const coordinatePartsMatchAtTwoDecimalTruncation = (left: number, right: number): boolean =>
  Number.isFinite(left) &&
  Number.isFinite(right) &&
  Math.sign(left) === Math.sign(right) &&
  truncateCoordinateToTwoDecimals(left) === truncateCoordinateToTwoDecimals(right);

export const coordinatesMatchAtTwoDecimalTruncation = (
  left: { latitude: number; longitude: number },
  right: { latitude: number; longitude: number },
): boolean =>
  coordinatePartsMatchAtTwoDecimalTruncation(left.latitude, right.latitude) &&
  coordinatePartsMatchAtTwoDecimalTruncation(left.longitude, right.longitude);

export const updateCardMapCodeInLatestTrip = (
  latestTrip: TripDetail,
  result: MapCodeConversionResult,
): Record<string, ItineraryItem[]> | null => {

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

  const savedCoordinates = targetCard?.place;
  if (!targetDayKey || !targetCard || targetCard.place?.placeId !== result.placeId ||
      !savedCoordinates ||
      savedCoordinates.latitude !== result.coordinates.latitude ||
      savedCoordinates.longitude !== result.coordinates.longitude ||
      (typeof targetCard.mapCode === "string" && targetCard.mapCode.length > 0 &&
        targetCard.mapCodeSource !== "automatic")) return null;

  const currentDayItems = latestTrip.content.daysData[targetDayKey];
  if (!Array.isArray(currentDayItems)) return null;

  return {
    ...latestTrip.content.daysData,
    [targetDayKey]: currentDayItems.map(item => item.id === result.cardId
      ? { ...item, mapCode: result.mapCode, mapCodeSource: "automatic" as const, mapCodeStatus: undefined }
      : item),
  };
};

export const markMapCodeRejectedInLatestTrip = (
  latestTrip: TripDetail,
  target: {
    cardId: string;
    placeId: string;
    coordinates: { latitude: number; longitude: number };
  },
): Record<string, ItineraryItem[]> | null => {
  let targetDayKey: string | null = null;
  let targetCard: ItineraryItem | null = null;

  for (const [dayKey, items] of Object.entries(latestTrip.content.daysData)) {
    if (!Array.isArray(items)) continue;
    const found = items.find(item => item.id === target.cardId);
    if (found) {
      if (targetCard) return null;
      targetDayKey = dayKey;
      targetCard = found;
    }
  }

  if (!targetDayKey || !targetCard ||
      targetCard.place?.placeId !== target.placeId ||
      targetCard.place.latitude !== target.coordinates.latitude ||
      targetCard.place.longitude !== target.coordinates.longitude ||
      (typeof targetCard.mapCode === "string" && targetCard.mapCode.length > 0 &&
        targetCard.mapCodeSource === "manual") ||
      (typeof targetCard.mapCode === "string" && targetCard.mapCode.length > 0 &&
        targetCard.mapCodeSource !== "automatic" && targetCard.mapCodeStatus !== "rejected" &&
        targetCard.mapCodeSource !== undefined)) return null;

  const currentDayItems = latestTrip.content.daysData[targetDayKey];
  if (!Array.isArray(currentDayItems)) return null;

  return {
    ...latestTrip.content.daysData,
    [targetDayKey]: currentDayItems.map(item => item.id === target.cardId
      ? {
          ...item,
          ...(item.mapCodeSource === "automatic" || !item.mapCode || item.mapCodeStatus === "rejected"
            ? { mapCode: undefined, mapCodeSource: undefined }
            : {}),
          mapCodeStatus: "rejected" as const,
        }
      : item),
  };
};


export const requestMapCodeForCard = async (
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
  const coordinates = card.place &&
      Number.isFinite(card.place.latitude) &&
      card.place.latitude! >= -90 && card.place.latitude! <= 90 &&
      Number.isFinite(card.place.longitude) &&
      card.place.longitude! >= -180 && card.place.longitude! <= 180
    ? { latitude: card.place.latitude!, longitude: card.place.longitude! }
    : null;

  if (!cardId || !placeId) throw new Error("MapCode 轉換需要穩定卡片 ID 與已確認的 Place ID。");
  if (!requestId) throw new Error("MapCode 轉換需要本次請求識別碼。");
  if (!coordinates) {
    const error = new Error("此舊卡片沒有保存原始 WGS84 座標；請編輯卡片並重新確認地點後再轉換。");
    (error as Error & { code?: string }).code = "MAPCODE_ORIGINAL_COORDINATES_MISSING";
    throw error;
  }

  const response = await sendToDesktopBridge({
    requestId,
    latitude: coordinates.latitude,
    longitude: coordinates.longitude,
  });

  if (response.requestId !== requestId ||
      !Number.isFinite(response.latitude) ||
      !Number.isFinite(response.longitude) ||
      response.latitude !== coordinates.latitude ||
      response.longitude !== coordinates.longitude ||
      typeof response.mapcode !== "string" ||
      response.mapcode.trim().length === 0) {
    throw new Error("Mapion 回傳資料與本次原始座標請求不一致。");
  }

  return {
    cardId,
    placeId,
    mapCode: response.mapcode,
    coordinates,
  };
};
