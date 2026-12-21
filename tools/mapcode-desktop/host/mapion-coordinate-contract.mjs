const roundToSixDecimals = value => Number(value.toFixed(6));

export function parseMapionSelectedCoordinates(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;

  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 ||
      longitude < -180 || longitude > 180) return null;

  return { latitude, longitude };
}

export function matchesMapionRequestedCoordinates(selected, latitude, longitude) {
  if (!selected ||
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return false;

  return roundToSixDecimals(selected.latitude) === roundToSixDecimals(latitude) &&
    roundToSixDecimals(selected.longitude) === roundToSixDecimals(longitude);
}
