import type { TripMeta } from "../types";
import { getTripEndDate, isHistoricalTrip } from "./tripHelpers.ts";

export type TripCoverState =
  | { kind: "upcoming"; daysUntilDeparture: number }
  | { kind: "memorial" }
  | { kind: "hidden" };

const taipeiDateString = (date: Date): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
};

const calendarDaysBetween = (from: string, to: string): number => {
  const parse = (value: string): number => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.slice(0, 10));
    if (!match) return Number.NaN;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  };
  return Math.round((parse(to) - parse(from)) / 86_400_000);
};

/** 依台灣曆日計算距離出發日；出發日為 0，已出發為負數。 */
export const getDaysUntilTripDeparture = (departureDate: string, now = new Date()): number =>
  calendarDaysBetween(taipeiDateString(now), departureDate);

export const getTripCoverState = (
  trip: TripMeta,
  showMemorialCover: boolean,
  now = new Date(),
): TripCoverState => {
  const today = taipeiDateString(now);
  const departureDate = trip.departureDate.slice(0, 10);
  if (departureDate >= today) {
    return { kind: "upcoming", daysUntilDeparture: calendarDaysBetween(today, departureDate) };
  }
  if (isHistoricalTrip(trip, now)) {
    return showMemorialCover ? { kind: "memorial" } : { kind: "hidden" };
  }
  // The final itinerary date is still an active travel day.
  return { kind: "hidden" };
};

export const getTripCoverDateLabel = (
  trip: TripMeta,
  memorial: boolean,
  now = new Date(),
): string => {
  if (memorial || isHistoricalTrip(trip, now)) return "旅程已結束";
  const daysUntilDeparture = calendarDaysBetween(taipeiDateString(now), trip.departureDate);
  if (daysUntilDeparture === 0) return "今天出發";
  if (daysUntilDeparture === 1) return "明天出發";
  return `距離出發還有 ${daysUntilDeparture} 天`;
};

export const getTripCoverDateRange = (trip: TripMeta): { startDate: string; endDate: string } => ({
  startDate: trip.departureDate.slice(0, 10),
  endDate: getTripEndDate(trip),
});
