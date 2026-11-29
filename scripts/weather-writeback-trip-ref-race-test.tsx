import React, { useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ItineraryPage } from "../src/components/ItineraryPage";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TripDetail } from "../src/types";

type Snapshot = Record<string, Array<{ id: string; title: string; showWeather?: boolean; place?: { placeId: string; name: string }; time?: string; departureTime?: string }>>;
type WeatherResult = { request_id: string; place_id: string; forecast_date: string; status: "ineligible"; arrival_time: string; departure_time: string };
declare global {
  interface Window {
    __weatherRefRaceResult?: { status: string; mode: string; renderedTitle?: string; savedTitle?: string; callbackCapturedTitle?: string; savedWeather?: boolean; saves: number; error?: string };
    __weatherRefRaceControl?: { updateTrip: () => void; resolveWeather: () => void; getRenderedTitle: () => string };
  }
}

const mode = new URLSearchParams(window.location.search).get("mode") ?? "after-render";
const TRIP_ID = "weather-ref-race-" + mode;
const WEATHER_CACHE_KEY = "travel-companion-weather-forecast-v1";
const originalWeatherCache = localStorage.getItem(WEATHER_CACHE_KEY);
let weatherResolve: ((value: { data: { results: WeatherResult[] }; error: null }) => void) | null = null;
let weatherInvokeCount = 0;
const weatherDeferred = new Promise<{ data: { results: WeatherResult[] }; error: null }>((resolve) => { weatherResolve = resolve; });
const saveSnapshots: Snapshot[] = [];
const saveCallbackCapturedTitles: string[] = [];
const card = (title: string) => ({
  id: "weather-card-a",
  title,
  type: "景點",
  time: "08:00",
  departureTime: "09:00",
  typeColor: "bg-purple-50 text-purple-700 border-purple-200",
  desc: "synthetic weather ref race",
  location: "",
  showWeather: true,
  place: { placeId: "weather-ref-place", name: "Synthetic place" },
});
const makeTrip = (title: string): TripDetail => ({
  id: TRIP_ID,
  title: "Weather Ref Race Trip",
  departureDate: "2099-12-31",
  isPublic: false,
  sidebarConfig: [],
  content: {
    days: ["1"],
    daysData: { "1": [card(title)] } as unknown as Snapshot,
    mode: "guided",
    otherInfoItems: [],
    otherInfoFolders: [],
  },
} as unknown as TripDetail);

const mockSupabase = {
  functions: {
    invoke: async (name: string) => {
      if (name !== "weather-forecast") throw new Error("Unexpected function " + name);
      weatherInvokeCount += 1;
      return weatherDeferred;
    },
  },
  storage: {
    from: () => ({
      createSignedUrl: async () => ({ data: null, error: { message: "No cover in fixture" } }),
      getPublicUrl: () => ({ data: { publicUrl: "https://invalid.example/no-cover" } }),
    }),
  },
} as unknown as SupabaseClient;

export function Harness() {
  const [trip, setTrip] = useState(() => makeTrip("Card A"));
  useLayoutEffect(() => {
    window.__weatherRefRaceControl = {
      updateTrip: () => setTrip((current) => ({
        ...current,
        content: { ...current.content, daysData: { "1": [card("Card B")] } as unknown as Snapshot },
      })),
      resolveWeather: () => {
        weatherResolve?.({
          data: {
            results: [{
              request_id: "weather-card-a",
              place_id: "weather-ref-place",
              forecast_date: "2099-12-31",
              status: "ineligible",
              arrival_time: "08:00",
              departure_time: "09:00",
            }],
          },
          error: null,
        });
      },
      getRenderedTitle: () => trip.content.daysData["1"]?.[0]?.title ?? "",
    };
  }, [trip]);
  return (
    <ItineraryPage
      supabase={mockSupabase}
      trip={trip}
      activeDay={1}
      hasEditPermission={true}
      isSignedIn={false}
      isHistoricalTripReadOnly={false}
      isOnline={true}
      onActiveDayChange={() => undefined}
      onSaveTripDetail={async (nextTrip) => {
        saveCallbackCapturedTitles.push(trip.content.daysData["1"]?.[0]?.title ?? "");
        saveSnapshots.push(structuredClone(nextTrip.content.daysData) as unknown as Snapshot);
        return { localSaved: true, cloudSynced: true };
      }}
      onWaitForPendingSaves={async () => undefined}
      otherInfoFolders={[]}
      onOpenOtherInfoFolder={() => undefined}
    />
  );
}

const waitFor = async (predicate: () => boolean, label: string, timeoutMs = 10000) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("Timeout: " + label);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

async function run() {
  try {
    const root = createRoot(document.getElementById("root")!);
    root.render(React.createElement(Harness));
    await waitFor(() => weatherInvokeCount === 1, "actual ItineraryPage weather request");
    const control = window.__weatherRefRaceControl;
    if (!control) throw new Error("Weather ref race controls unavailable");
    control.updateTrip();
    if (mode === "after-render") {
      await waitFor(() => window.__weatherRefRaceControl?.getRenderedTitle() === "Card B", "parent trip update render");
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    window.__weatherRefRaceControl?.resolveWeather();
    await waitFor(() => saveSnapshots.length === 1, "actual Weather ineligible writeback save");
    const savedCard = saveSnapshots[0]["1"][0];
    const renderedTitle = window.__weatherRefRaceControl?.getRenderedTitle();
    const preservesLatestTrip = savedCard.title === "Card B" && saveCallbackCapturedTitles[0] === "Card B";
    window.__weatherRefRaceResult = {
      status: preservesLatestTrip ? "PASS" : "FAIL",
      mode,
      renderedTitle,
      savedTitle: savedCard.title,
      callbackCapturedTitle: saveCallbackCapturedTitles[0],
      savedWeather: savedCard.showWeather,
      saves: saveSnapshots.length,
      ...(preservesLatestTrip ? {} : { error: "Weather writeback saved the pre-update Trip snapshot after the UI had rendered Card B." }),
    };
  } catch (error) {
    window.__weatherRefRaceResult = {
      status: "FAIL",
      mode,
      saves: saveSnapshots.length,
      error: String((error as Error)?.stack ?? error),
    };
  } finally {
    if (originalWeatherCache === null) localStorage.removeItem(WEATHER_CACHE_KEY);
    else localStorage.setItem(WEATHER_CACHE_KEY, originalWeatherCache);
    const output = document.getElementById("results");
    if (output && window.__weatherRefRaceResult) output.textContent = JSON.stringify(window.__weatherRefRaceResult, null, 2);
  }
}
void run();
