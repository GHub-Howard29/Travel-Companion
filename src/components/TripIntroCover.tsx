import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TripMeta } from "../types";
import { formatTripDate, getTripEndDate } from "../utils/tripHelpers";
import { getTripCoverDateLabel } from "../utils/tripCoverLifecycle";
import { ITINERARY_COVER_CACHE_NAME } from "../services/itineraryCoverOfflineCache";
import { DEFAULT_TRIP_COVER_CROP, TRIP_COVER_OUTPUT_HEIGHT, TRIP_COVER_OUTPUT_WIDTH } from "../utils/tripCoverCrop";
import { drawTripCover } from "../utils/tripCoverRenderer";

interface TripIntroCoverProps {
  trip: TripMeta;
  memorial: boolean;
  coverStoragePath?: string;
  supabase: SupabaseClient;
  onEnter: () => void;
}

export const TripIntroCover = ({ trip, memorial, coverStoragePath, supabase, onEnter }: TripIntroCoverProps) => {
  const [coverSource, setCoverSource] = useState<{ path: string; url: string } | null>(null);
  const [coverRender, setCoverRender] = useState<{ path: string; url: string } | null>(null);
  const [coverLoadCompletePath, setCoverLoadCompletePath] = useState<string | null>(coverStoragePath ? null : "");
  const coverImageUrl = coverSource && coverSource.path === coverStoragePath ? coverSource.url : "";
  const coverRenderUrl = coverRender && coverRender.path === coverStoragePath ? coverRender.url : "";
  const coverLoadComplete = !coverStoragePath || coverLoadCompletePath === coverStoragePath;
  useEffect(() => {
    let active = true;
    let cachedObjectUrl: string | null = null;
    if (!coverStoragePath) return;
    const setLoadedSource = (url: string) => {
      if (active) {
        setCoverSource({ path: coverStoragePath, url });
        if (!url) setCoverLoadCompletePath(coverStoragePath);
      }
    };
    const loadCachedCover = async (): Promise<string> => {
      if (!("caches" in window)) return "";
      const cacheUrl = supabase.storage.from("itinerary-covers").getPublicUrl(coverStoragePath).data.publicUrl;
      const cache = await caches.open(ITINERARY_COVER_CACHE_NAME);
      const response = await cache.match(cacheUrl);
      if (!response) return "";
      cachedObjectUrl = URL.createObjectURL(await response.blob());
      return cachedObjectUrl;
    };
    const loadCover = async () => {
      let cachedUrl = "";
      try {
        cachedUrl = await loadCachedCover();
        if (cachedUrl) setLoadedSource(cachedUrl);
      } catch {
        // Continue with the signed URL when the local cache is unavailable.
      }

      if (!navigator.onLine) {
        if (!cachedUrl) setLoadedSource("");
        return;
      }

      try {
        const { data, error } = await supabase.storage.from("itinerary-covers").createSignedUrl(coverStoragePath, 3600);
        if (!error && data?.signedUrl) setLoadedSource(data.signedUrl);
        else if (!cachedUrl) setLoadedSource("");
      } catch {
        // Keep the cached cover visible when online access fails.
        if (!cachedUrl) setLoadedSource("");
      }
    };
    void loadCover();
    return () => {
      active = false;
      if (cachedObjectUrl) URL.revokeObjectURL(cachedObjectUrl);
    };
  }, [coverStoragePath, supabase]);
  useEffect(() => {
    let active = true;
    if (!coverImageUrl) return;
    const renderPath = coverStoragePath ?? "";
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!active) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = TRIP_COVER_OUTPUT_WIDTH;
        canvas.height = TRIP_COVER_OUTPUT_HEIGHT;
        const context = canvas.getContext("2d");
        let renderUrl = coverImageUrl;
        if (context) {
          drawTripCover(context, image, image.naturalWidth, image.naturalHeight, DEFAULT_TRIP_COVER_CROP);
          renderUrl = canvas.toDataURL("image/webp", 0.88);
        }
        setCoverRender({ path: renderPath, url: renderUrl });
      } catch {
        setCoverRender({ path: renderPath, url: coverImageUrl });
      } finally {
        setCoverLoadCompletePath(renderPath);
      }
    };
    image.onerror = () => {
      if (active) {
        setCoverRender({ path: renderPath, url: "" });
        setCoverLoadCompletePath(renderPath);
      }
    };
    image.src = coverImageUrl;
    return () => { active = false; image.src = ""; };
  }, [coverImageUrl, coverStoragePath]);
  const dateLabel = getTripCoverDateLabel(trip, memorial);
  const titleLines = Array.from(trip.title).reduce<string[]>((lines, character, index) => {
    const lineIndex = Math.floor(index / 8);
    lines[lineIndex] = (lines[lineIndex] ?? "") + character;
    return lines;
  }, []);

  return (
    <section
      className="fixed inset-0 z-[100] flex min-h-[100dvh] items-end justify-center overflow-y-auto bg-slate-950"
      aria-label={memorial ? "旅程紀念封面" : "旅程出發介紹"}
    >
      {coverStoragePath ? (
        coverRenderUrl ? (
          <img src={coverRenderUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-100" />
        ) : coverLoadComplete ? (
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_25%,rgba(16,185,129,0.38),transparent_58%),linear-gradient(145deg,#064e3b_0%,#0f2f2a_52%,#020617_100%)]" />
        ) : (
          <div className="absolute inset-0 bg-slate-950" aria-label="正在載入旅程封面" />
        )
      ) : (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_25%,rgba(16,185,129,0.38),transparent_58%),linear-gradient(145deg,#064e3b_0%,#0f2f2a_52%,#020617_100%)]" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/10 to-transparent" />
      <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-2xl flex-col justify-end px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-16 text-white sm:px-10">
        <p className="mb-3 text-xs font-semibold tracking-[0.28em] text-emerald-200">
          {memorial ? "TRAVEL MEMORIES" : "YOUR JOURNEY"}
        </p>
        <h1 className="max-w-xl break-words text-4xl font-bold leading-tight tracking-wide sm:text-5xl">
          {titleLines.map((line, index) => (
            <span key={`${index}-${line}`} className="block">{line}</span>
          ))}
        </h1>
        <p className="mt-4 text-base font-medium tracking-wide text-white/85">
          {formatTripDate(trip.departureDate)} — {formatTripDate(getTripEndDate(trip))}
        </p>
        <p className="mt-8 text-2xl font-semibold tracking-wide text-emerald-100" aria-live="polite">
          {dateLabel}
        </p>
        <button
          type="button"
          onClick={onEnter}
          className="mt-10 min-h-14 w-full rounded-2xl bg-white px-6 py-4 text-base font-bold text-emerald-950 shadow-xl transition hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300 sm:max-w-sm"
        >
          進入行程
        </button>
      </div>
    </section>
  );
};
