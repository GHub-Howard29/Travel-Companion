export interface PlaceCoordinates {
  placeId: string;
  latitude: number;
  longitude: number;
}

export const isValidWgs84Coordinate = (
  latitude: unknown,
  longitude: unknown,
): boolean =>
  typeof latitude === "number" &&
  Number.isFinite(latitude) &&
  latitude >= -90 &&
  latitude <= 90 &&
  typeof longitude === "number" &&
  Number.isFinite(longitude) &&
  longitude >= -180 &&
  longitude <= 180;

export const fetchPlaceCoordinates = async (
  placeId: string,
  apiKey: string,
  fetcher: typeof fetch = fetch,
): Promise<PlaceCoordinates | null> => {
  const normalizedPlaceId = placeId.trim();
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(normalizedPlaceId) || !apiKey) return null;

  try {
    const response = await fetcher(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(normalizedPlaceId)}`,
      {
        headers: {
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": "id,location",
        },
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!response.ok) return null;

    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    const details = payload as Record<string, unknown>;
    // Google may return a refreshed Place ID for the same place requested by its previous ID.
    // The Details lookup itself is anchored to normalizedPlaceId, so keep that requested ID
    // in our response contract while accepting Google's non-empty canonical response ID.
    if (typeof details.id !== "string" || !details.id.trim() ||
      !details.location ||
      typeof details.location !== "object" ||
      Array.isArray(details.location)) return null;

    const location = details.location as Record<string, unknown>;
    if (!isValidWgs84Coordinate(location.latitude, location.longitude)) return null;

    return {
      placeId: normalizedPlaceId,
      latitude: location.latitude as number,
      longitude: location.longitude as number,
    };
  } catch {
    return null;
  }
};
