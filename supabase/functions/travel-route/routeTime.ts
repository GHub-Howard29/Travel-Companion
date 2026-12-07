const getTimeZoneParts = (date: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
};

const localDateTimeToUtc = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date => {
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidate = targetAsUtc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = getTimeZoneParts(new Date(candidate), timeZone);
    const representedAsUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    const offset = representedAsUtc - candidate;
    const nextCandidate = targetAsUtc - offset;
    if (nextCandidate === candidate) break;
    candidate = nextCandidate;
  }
  const result = new Date(candidate);
  const verified = getTimeZoneParts(result, timeZone);
  if (
    verified.year !== year ||
    verified.month !== month ||
    verified.day !== day ||
    verified.hour !== hour ||
    verified.minute !== minute
  ) {
    throw new Error("ROUTE_TIME_LOCAL_DATETIME_INVALID");
  }
  return result;
};

export const isGoogleRoutesTransitUnsupportedTimeZone = (timeZone: string): boolean =>
  timeZone === "Asia/Tokyo";

export const getReferenceDeparture = (
  tripDepartureDate: string,
  activeDay: number,
  departureTime: string,
  useDaytimeFallback: boolean,
  timeZone: string,
  now = new Date(),
): string | null => {
  const tripDate = new Date(`${tripDepartureDate}T00:00:00Z`);
  if (Number.isNaN(tripDate.getTime())) return null;
  tripDate.setUTCDate(tripDate.getUTCDate() + Math.max(0, activeDay - 1));
  const targetWeekday = tripDate.getUTCDay();

  const earliest = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  const [hourText, minuteText] = (useDaytimeFallback ? "12:00" : departureTime)
    .split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (
    !Number.isInteger(hour) || !Number.isInteger(minute) || hour > 23 ||
    minute > 59
  ) return null;

  const candidate = new Date(earliest);
  candidate.setUTCHours(12, 0, 0, 0);
  while (candidate.getUTCDay() !== targetWeekday || candidate <= earliest) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }

  let departure = localDateTimeToUtc(
    candidate.getUTCFullYear(),
    candidate.getUTCMonth() + 1,
    candidate.getUTCDate(),
    hour,
    minute,
    timeZone,
  );

  const nowLocal = getTimeZoneParts(now, timeZone);
  const departureLocal = getTimeZoneParts(departure, timeZone);
  const isSameLocalDateAsNow = departureLocal.year === nowLocal.year &&
    departureLocal.month === nowLocal.month &&
    departureLocal.day === nowLocal.day;

  if (isSameLocalDateAsNow && departure.getTime() <= now.getTime()) {
    candidate.setUTCDate(candidate.getUTCDate() + 7);
    departure = localDateTimeToUtc(
      candidate.getUTCFullYear(),
      candidate.getUTCMonth() + 1,
      candidate.getUTCDate(),
      hour,
      minute,
      timeZone,
    );
  }

  return departure.toISOString();
};
