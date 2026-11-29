import type { SupabaseClient } from "@supabase/supabase-js";
import type { ItineraryItem } from "../types";
import { getItineraryDayDate } from "../utils/itineraryDate";

export interface WeatherForecastItem {
  request_id: string;
  place_id: string;
  forecast_date: string;
  status: "fresh" | "stale" | "waiting" | "unavailable" | "long_range" | "ineligible";
  fetched_at?: string;
  timezone?: string;
  latitude?: number;
  longitude?: number;
  source_url?: string;
  weather?: {
    weather_code: number | null;
    temperature_2m_max: number | null;
    temperature_2m_min: number | null;
    precipitation_probability_max: number | null;
  };
  forecast_type?: "interval";
  interval_start_hour?: number;
  interval_end_hour?: number;
  message?: string;
  /** Prevent further requests after destination-local arrival eligibility has expired. */
  refresh_stopped?: boolean;
  /** Retry a temporarily unavailable long-range forecast after this timestamp. */
  retry_after?: string;
  /** Arrival time associated with this card's cached result. */
  arrival_time?: string;
  /** Departure time snapshot used to invalidate cached summaries after time edits. */
  departure_time?: string;
  diagnostic_code?: string;
  trace_id?: string;
}

const OPEN_METEO_DOCS_ORIGIN = "open-meteo.com";
const OPEN_METEO_DAILY_FIELDS = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max";

const isCoordinatePair = (latitude: unknown, longitude: unknown): latitude is number =>
  typeof latitude === "number" && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
  typeof longitude === "number" && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;

export const getWeathernewsForecastUrl = (weather?: Pick<WeatherForecastItem, "latitude" | "longitude">): string | null => {
  if (!weather || !isCoordinatePair(weather.latitude, weather.longitude)) return null;
  return `https://weathernews.jp/onebox/${weather.latitude}/${weather.longitude}/`;
};

const isTrustedOpenMeteoUrl = (value: unknown): value is string => {
  if (typeof value !== "string" || !value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === OPEN_METEO_DOCS_ORIGIN;
  } catch {
    return false;
  }
};

/** Build the exact Open-Meteo documentation query used by the weather request. */
export const getOpenMeteoSourceUrl = (weather?: Pick<WeatherForecastItem, "forecast_date" | "latitude" | "longitude" | "source_url">): string | null => {
  if (isTrustedOpenMeteoUrl(weather?.source_url)) return weather.source_url;
  if (!weather || !isCoordinatePair(weather.latitude, weather.longitude) || !/^\d{4}-\d{2}-\d{2}$/.test(weather.forecast_date)) {
    return null;
  }
  const url = new URL("https://open-meteo.com/en/docs");
  url.search = new URLSearchParams({
    latitude: String(weather.latitude), longitude: String(weather.longitude), daily: OPEN_METEO_DAILY_FIELDS,
    start_date: weather.forecast_date, end_date: weather.forecast_date, timezone: "auto", temperature_unit: "celsius",
    models: "best_match", cell_selection: "land",
  }).toString();
  return url.toString();
};

const WEATHER_CODES: Record<number, { label: string; icon: string }> = {
  0: { label: "晴朗", icon: "☀️" },
  1: { label: "大致晴朗", icon: "🌤️" },
  2: { label: "局部多雲", icon: "⛅" },
  3: { label: "陰天", icon: "☁️" },
  45: { label: "有霧", icon: "🌫️" },
  48: { label: "霧凇", icon: "🌫️" },
  51: { label: "輕微毛毛雨", icon: "🌦️" },
  53: { label: "毛毛雨", icon: "🌦️" },
  55: { label: "強毛毛雨", icon: "🌧️" },
  56: { label: "凍毛毛雨", icon: "🌧️" },
  57: { label: "強凍毛毛雨", icon: "🌧️" },
  61: { label: "小雨", icon: "🌧️" },
  63: { label: "中雨", icon: "🌧️" },
  65: { label: "大雨", icon: "🌧️" },
  66: { label: "凍雨", icon: "🌧️" },
  67: { label: "強凍雨", icon: "🌧️" },
  71: { label: "小雪", icon: "🌨️" },
  73: { label: "中雪", icon: "🌨️" },
  75: { label: "大雪", icon: "❄️" },
  77: { label: "雪粒", icon: "🌨️" },
  80: { label: "小陣雨", icon: "🌦️" },
  81: { label: "陣雨", icon: "🌧️" },
  82: { label: "強陣雨", icon: "🌧️" },
  85: { label: "小陣雪", icon: "🌨️" },
  86: { label: "強陣雪", icon: "❄️" },
  95: { label: "雷雨", icon: "⛈️" },
  96: { label: "雷雨伴隨冰雹", icon: "⛈️" },
  97: { label: "強雷雨", icon: "⛈️" },
  99: { label: "強雷雨伴隨冰雹", icon: "⛈️" },
};

export const getWeatherDescription = (code: number | null | undefined) =>
  typeof code === "number" ? WEATHER_CODES[code] ?? { label: "天氣狀況暫無資料", icon: "🌡️" } : { label: "天氣狀況暫無資料", icon: "🌡️" };

/** Use a familiar geographic label instead of a technical time-zone name. */
export const getWeatherTimezoneLabel = (timezone?: string): string => {
  if (!timezone) return "目的地時間";
  const labels: Record<string, string> = {
    "Asia/Taipei": "台北時間",
    "Asia/Shanghai": "北京時間",
    "Asia/Tokyo": "東京時間",
    "Asia/Seoul": "首爾時間",
    "Asia/Hong_Kong": "香港時間",
    "Asia/Singapore": "新加坡時間",
    "Asia/Bangkok": "曼谷時間",
    "Asia/Kuala_Lumpur": "吉隆坡時間",
    "Asia/Manila": "馬尼拉時間",
    "Asia/Jakarta": "雅加達時間",
    "Europe/London": "倫敦時間",
    "Europe/Paris": "巴黎時間",
    "Europe/Rome": "羅馬時間",
    "Europe/Berlin": "柏林時間",
    "Europe/Madrid": "馬德里時間",
    "Europe/Amsterdam": "阿姆斯特丹時間",
    "Australia/Sydney": "雪梨時間",
    "Australia/Melbourne": "墨爾本時間",
    "Pacific/Auckland": "奧克蘭時間",
    "America/New_York": "美東時間",
    "America/Detroit": "美東時間",
    "America/Chicago": "美中時間",
    "America/Denver": "美山時間",
    "America/Los_Angeles": "美西時間",
    "America/Vancouver": "加拿大西岸時間",
  };
  if (labels[timezone]) return labels[timezone];
  const city = timezone.split("/").at(-1)?.replaceAll("_", " ").trim();
  return city ? `${city}時間` : "目的地時間";
};

export const isLongRangeForecast = (forecastDate: string, timezone?: string): boolean => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "UTC", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const today = `${get("year")}-${get("month")}-${get("day")}`;
  const daysAhead = Math.round((Date.parse(`${forecastDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  return daysAhead >= 8 && daysAhead <= 10;
};

export const getWeatherReminders = (weather: WeatherForecastItem["weather"]): string[] => {
  if (!weather) return [];
  const reminders: string[] = [];
  const rain = weather.precipitation_probability_max;
  if (typeof rain === "number" && rain >= 60) reminders.push("降雨機率高，建議評估戶外行程");
  else if (typeof rain === "number" && rain >= 40) reminders.push("可能降雨，建議攜帶雨具");
  if (typeof weather.temperature_2m_max === "number" && weather.temperature_2m_max >= 35) reminders.push("高溫，注意防曬、補水並避免長時間曝曬");
  if (typeof weather.temperature_2m_min === "number" && weather.temperature_2m_min <= 10) reminders.push("低溫，注意保暖並準備適當衣物");
  return reminders;
};

const WEATHER_CACHE_KEY = "travel-companion-weather-forecast-v1";
const WEATHER_REQUEST_RETRY_DELAY_MS = 1_000;
const weatherRequestsInFlight = new Map<string, Promise<WeatherForecastItem[]>>();
const weatherTargetRequestsInFlight = new Map<string, Promise<WeatherForecastItem>>();

const getWeatherTimeSnapshot = (card: ItineraryItem) => {
  const arrivalTime = card.time ?? "";
  const departureTime = card.departureTime ?? card.time ?? "";
  const forecastType = !arrivalTime && !departureTime
    ? "daily"
    : arrivalTime !== departureTime ? "interval" : "arrival_hour";
  return { arrivalTime, departureTime, forecastType };
};

/** Destination-local eligibility and remote-cache availability must be checked by the Edge Function. */
const waitForWeatherRetry = () => new Promise<void>((resolve) => {
  globalThis.setTimeout(resolve, WEATHER_REQUEST_RETRY_DELAY_MS);
});

export const loadWeatherForecastCache = (tripId: string): Record<string, WeatherForecastItem> => {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(WEATHER_CACHE_KEY) ?? "null") as {
      tripId?: string; items?: Record<string, WeatherForecastItem>;
    } | null;
    if (parsed?.tripId !== tripId || !parsed.items) return {};
    const now = Date.now();
    return Object.fromEntries(Object.entries(parsed.items).flatMap(([cardId, item]): [string, WeatherForecastItem][] => {
      const ageMs = item.fetched_at ? now - Date.parse(item.fetched_at) : Number.POSITIVE_INFINITY;
      // Keep terminal eligibility and short-lived long-range responses in cache so reopening
      // the itinerary does not immediately repeat an identical request.
      if (item.status === "long_range" && item.retry_after && Date.parse(item.retry_after) > now) {
        return [[cardId, item]];
      }
      if (item.refresh_stopped) {
        if (item.weather && item.fetched_at && ageMs < 48 * 3600000) return [[cardId, {
          ...item,
          status: ageMs >= 24 * 3600000 ? "stale" as const : "fresh" as const,
          message: "預報已超過有效期限，目前顯示的是歷史資料",
        }]];
        return [[cardId, {
          ...item,
          status: "ineligible" as const,
          weather: undefined,
          fetched_at: undefined,
          message: "預報已超過有效期限，系統已停止更新天氣資料",
        }]];
      }
      if (!item.weather || ageMs >= 48 * 3600000) return [];
      return [[cardId, {
        ...item,
        status: ageMs >= 24 * 3600000 ? "stale" as const : "fresh" as const,
      }]];
    }));
  } catch {
    return {};
  }
};

export const storeWeatherForecastResults = (
  tripId: string,
  results: WeatherForecastItem[],
): Record<string, WeatherForecastItem> => {
  const existing = loadWeatherForecastCache(tripId);
  const merged = { ...existing };
  for (const result of results) {
    if (result.weather && result.fetched_at) merged[result.request_id] = result;
    else if (result.status === "ineligible") merged[result.request_id] = {
      ...result,
      refresh_stopped: true,
      arrival_time: result.arrival_time,
      departure_time: result.departure_time,
    };
    else if (result.status === "long_range") merged[result.request_id] = {
      ...result,
      retry_after: result.retry_after ?? new Date(Date.now() + 6 * 3600000).toISOString(),
    };
    else if ((result.status === "unavailable" || result.status === "waiting") &&
      merged[result.request_id]?.forecast_date === result.forecast_date) merged[result.request_id] = {
      ...merged[result.request_id], message: result.message ?? "更新失敗，顯示上次資料",
    };
    else merged[result.request_id] = result;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({ tripId, items: merged }));
    } catch { /* Storage quota or privacy mode must not block itinerary viewing. */ }
  }
  return merged;
};

type WeatherRequestItem = {
  card_id: string;
  place_id: string;
  day_number: number;
  forecast_date: string;
  arrival_time: string;
  departure_time: string;
};

const getWeatherRequestItems = (
  departureDate: string,
  daysData: Record<string, ItineraryItem[]>,
): WeatherRequestItem[] => Object.entries(daysData).flatMap(([dayKey, cards]) => {
  const dayNumber = Number(dayKey);
  if (!Number.isSafeInteger(dayNumber) || dayNumber < 1) return [];
  const forecastDate = getItineraryDayDate(departureDate, dayNumber);
  if (!forecastDate) return [];
  return cards.flatMap((card) => card.showWeather === true && card.id && card.place?.placeId
    ? [{
      card_id: card.id, place_id: card.place.placeId, day_number: dayNumber, forecast_date: forecastDate,
      arrival_time: getWeatherTimeSnapshot(card).arrivalTime,
      departure_time: getWeatherTimeSnapshot(card).departureTime,
    }]
    : []);
});

const getWeatherTargetRequestKey = (
  tripId: string,
  item: WeatherRequestItem,
): string => JSON.stringify([
  tripId,
  item.card_id,
  item.place_id,
  item.forecast_date,
  item.arrival_time,
  item.departure_time,
  !item.arrival_time && !item.departure_time ? "daily" :
    item.arrival_time === item.departure_time ? "arrival_hour" : "interval",
]);

const requestTripWeatherBatch = async (
  supabase: SupabaseClient,
  tripId: string,
  items: WeatherRequestItem[],
): Promise<WeatherForecastItem[]> => {
  if (!items.length) return [];

  const targets = new Map<string, WeatherRequestItem[]>();
  for (const item of items) {
    const key = `${item.place_id}|${item.forecast_date}`;
    targets.set(key, [...(targets.get(key) ?? []), item]);
  }
  const targetGroups = [...targets.values()];
  const results: WeatherForecastItem[] = [];
  for (let offset = 0; offset < targetGroups.length; offset += 10) {
    const batch = targetGroups.slice(offset, offset + 10).flat();
    const { data, error } = await supabase.functions.invoke("weather-forecast", {
      body: { trip_id: tripId, items: batch },
      timeout: 45_000,
    });
    if (error) {
      console.warn("天氣 Edge Function 呼叫失敗。", {
        error_code: "WEATHER_FUNCTION_INVOKE_FAILED",
        http_status: error.context instanceof Response ? error.context.status : null,
      });
      results.push(...batch.map((item) => ({
        request_id: item.card_id,
        place_id: item.place_id,
        forecast_date: item.forecast_date,
        status: "unavailable" as const,
        arrival_time: item.arrival_time,
        departure_time: item.departure_time,
        message: "天氣服務逾時，請稍後重試",
        diagnostic_code: "WEATHER_FUNCTION_INVOKE_FAILED",
      })));
      continue;
    }
    if (Array.isArray(data?.results)) results.push(...data.results as WeatherForecastItem[]);
  }

  const resultsByRequestId = new Map(results.map((result) => [result.request_id, result]));
  return items.map((item) => {
    const result = resultsByRequestId.get(item.card_id);
    if (result?.place_id === item.place_id && result.forecast_date === item.forecast_date) return {
      ...result,
      arrival_time: item.arrival_time,
      departure_time: item.departure_time,
      ...(result.status === "ineligible" ? { refresh_stopped: true } : {}),
    };
    return {
      request_id: item.card_id,
      place_id: item.place_id,
      forecast_date: item.forecast_date,
      status: "unavailable" as const,
      arrival_time: item.arrival_time,
      departure_time: item.departure_time,
      message: "未取得有效天氣回應，請稍後重試",
    };
  });
};

/**
 * 同一份 Trip 快照沿用原批次 Promise；不同 snapshot 僅合併目標完全相同的卡片請求。
 * Edge Function 回報同步／租約忙碌或卡片尚未同步時，只對該等候項目做一次短暫重試。
 */
export const requestTripWeather = (
  supabase: SupabaseClient,
  tripId: string,
  departureDate: string,
  daysData: Record<string, ItineraryItem[]>,
): Promise<WeatherForecastItem[]> => {
  const items = getWeatherRequestItems(departureDate, daysData);
  if (!items.length) return Promise.resolve([]);

  const fingerprint = items.map((item) => getWeatherTargetRequestKey(tripId, item)).sort().join(";");
  const requestKey = `${tripId}|${departureDate}|${fingerprint}`;
  const existing = weatherRequestsInFlight.get(requestKey);
  if (existing) return existing;

  const request = (async () => {
    const firstResults = await requestWeatherTargets(supabase, tripId, items);
    const retryIds = new Set(firstResults.filter((result) =>
      result.status === "waiting" || result.diagnostic_code === "WEATHER_CARD_NOT_FOUND",
    ).map((result) => result.request_id));
    const finalResults = retryIds.size > 0
      ? await (async () => {
        await waitForWeatherRetry();
        const retryItems = items.filter((item) => retryIds.has(item.card_id));
        const retryResults = await requestWeatherTargets(supabase, tripId, retryItems);
        return [
          ...firstResults.filter((result) => !retryIds.has(result.request_id)),
          ...retryResults,
        ];
      })()
      : firstResults;

    return finalResults.map((result) => result.status === "waiting" ? {
      ...result,
      status: "unavailable" as const,
      message: "天氣資料仍在更新，請稍後重新開啟行程",
      diagnostic_code: result.diagnostic_code ?? "WEATHER_REFRESH_IN_PROGRESS",
    } : result);
  })();

  weatherRequestsInFlight.set(requestKey, request);
  const clearRequest = () => {
    if (weatherRequestsInFlight.get(requestKey) === request) weatherRequestsInFlight.delete(requestKey);
  };
  void request.then(clearRequest, clearRequest);
  return request;
};

const requestWeatherTargets = async (
  supabase: SupabaseClient,
  tripId: string,
  items: WeatherRequestItem[],
): Promise<WeatherForecastItem[]> => {
  const cached = loadWeatherForecastCache(tripId);
  const stoppedItems = items.filter((item) => {
    const previous = cached[item.card_id];
    const targetMatches = previous?.forecast_date === item.forecast_date && previous.place_id === item.place_id &&
      previous.arrival_time === item.arrival_time &&
      (previous.departure_time ?? previous.arrival_time ?? "") === item.departure_time;
    if (!targetMatches) return false;
    if (previous?.refresh_stopped === true) return true;
    return previous?.status === "long_range" && Boolean(previous.retry_after) &&
      Date.parse(previous.retry_after!) > Date.now();
  });
  const stoppedIds = new Set(stoppedItems.map((item) => item.card_id));
  const activeItems = items.filter((item) => !stoppedIds.has(item.card_id));
  if (!activeItems.length) return stoppedItems.map((item) => cached[item.card_id]);

  const resultPromises = new Map<string, Promise<WeatherForecastItem>>();
  const newItems: WeatherRequestItem[] = [];
  const reservations = new Map<string, {
    promise: Promise<WeatherForecastItem>;
    resolve: (result: WeatherForecastItem) => void;
    reject: (reason: unknown) => void;
  }>();
  for (const item of activeItems) {
    const key = getWeatherTargetRequestKey(tripId, item);
    const existing = weatherTargetRequestsInFlight.get(key);
    if (existing) {
      resultPromises.set(item.card_id, existing);
      continue;
    }
    let resolveTarget!: (result: WeatherForecastItem) => void;
    let rejectTarget!: (reason: unknown) => void;
    const targetPromise = new Promise<WeatherForecastItem>((resolve, reject) => {
      resolveTarget = resolve;
      rejectTarget = reject;
    });
    weatherTargetRequestsInFlight.set(key, targetPromise);
    resultPromises.set(item.card_id, targetPromise);
    reservations.set(item.card_id, { promise: targetPromise, resolve: resolveTarget, reject: rejectTarget });
    newItems.push(item);
  }

  if (newItems.length > 0) {
    void requestTripWeatherBatch(supabase, tripId, newItems).then((results) => {
      const resultsById = new Map(results.map((result) => [result.request_id, result]));
      for (const item of newItems) {
        const result = resultsById.get(item.card_id) ?? {
          request_id: item.card_id,
          place_id: item.place_id,
          forecast_date: item.forecast_date,
          status: "unavailable" as const,
          arrival_time: item.arrival_time,
          departure_time: item.departure_time,
          message: "未取得有效天氣回應，請稍後重試",
        };
        const key = getWeatherTargetRequestKey(tripId, item);
        const reservation = reservations.get(item.card_id);
        if (weatherTargetRequestsInFlight.get(key) === reservation?.promise) weatherTargetRequestsInFlight.delete(key);
        reservation?.resolve(result);
      }
    }).catch((error: unknown) => {
      for (const item of newItems) {
        const key = getWeatherTargetRequestKey(tripId, item);
        const reservation = reservations.get(item.card_id);
        if (weatherTargetRequestsInFlight.get(key) === reservation?.promise) weatherTargetRequestsInFlight.delete(key);
        reservation?.reject(error);
      }
    });
  }

  const resolved = await Promise.all([...resultPromises.values()]);
  return [
    ...stoppedItems.map((item) => cached[item.card_id]),
    ...resolved,
  ];
};
