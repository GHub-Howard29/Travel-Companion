const roundToSixDecimals = value => {
  const sign = value < 0 ? -1 : 1;
  const [coefficient, exponentText = '0'] = Math.abs(value).toString().toLowerCase().split('e');
  const [integerPart, fractionalPart = ''] = coefficient.split('.');
  const digits = BigInt(`${integerPart}${fractionalPart}`);
  const shift = Number(exponentText) - fractionalPart.length + 6;

  let rounded;
  if (shift >= 0) {
    rounded = digits * (10n ** BigInt(shift));
  } else {
    const divisor = 10n ** BigInt(-shift);
    const quotient = digits / divisor;
    const remainder = digits % divisor;
    rounded = quotient + (remainder * 2n >= divisor ? 1n : 0n);
  }

  return sign * Number(rounded) / 1_000_000;
};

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

function truncateToHundredths(value) {
  const sign = value < 0 || Object.is(value, -0) ? '-' : '+';
  const [coefficient, exponentText = '0'] = Math.abs(value).toString().toLowerCase().split('e');
  const [integerPart, fractionalPart = ''] = coefficient.split('.');
  const digits = BigInt(`${integerPart}${fractionalPart}`);
  const shift = Number(exponentText) - fractionalPart.length + 2;
  const truncated = shift >= 0
    ? digits * (10n ** BigInt(shift))
    : digits / (10n ** BigInt(-shift));
  return `${sign}${truncated}`;
}

export function matchesMapionRoundTripCoordinates(selected, latitude, longitude) {
  if (!selected ||
      !Number.isFinite(selected.latitude) || selected.latitude < -90 || selected.latitude > 90 ||
      !Number.isFinite(selected.longitude) || selected.longitude < -180 || selected.longitude > 180 ||
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return false;

  return truncateToHundredths(selected.latitude) === truncateToHundredths(latitude) &&
    truncateToHundredths(selected.longitude) === truncateToHundredths(longitude);
}
