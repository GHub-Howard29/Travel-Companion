import type { SupabaseClient } from "@supabase/supabase-js";
import type { ItineraryCoverPhoto, TripCoverPhoto } from "../types";
import type { CommonsPhotoCandidate } from "./travelRouteService";
import {
  ITINERARY_COVER_BUCKET,
  MAX_ITINERARY_COVER_BYTES,
  MAX_ITINERARY_COVER_EDGE,
} from "../constants/appConstants";
import { clampItineraryCoverCrop, getItineraryCoverCropMaxZoom, type ItineraryCoverCropTransform } from "../utils/itineraryCoverCrop";
import { drawItineraryCover } from "../utils/itineraryCoverRenderer";
import {
  clampTripCoverCrop,
  TRIP_COVER_MAX_BYTES,
  TRIP_COVER_OUTPUT_HEIGHT,
  TRIP_COVER_OUTPUT_WIDTH,
  type TripCoverCropTransform,
} from "../utils/tripCoverCrop";
import { drawTripCover } from "../utils/tripCoverRenderer";

const STORAGE_REMOVE_BATCH_SIZE = 1_000;

interface ImageCleanupIntent {
  intent_id: string;
  status: "pending" | "blocked";
}

export interface ItineraryImageCleanupStatusSummary {
  pending: number;
  blocked: number;
  unknown: number;
}

interface ItineraryImageCleanupIntentRow {
  intent_id: string;
  object_name: string;
  status: "pending" | "blocked" | "unknown";
}

export const getItineraryImageCleanupStatusSummary = async (
  supabase: SupabaseClient,
  tripId: string,
): Promise<ItineraryImageCleanupStatusSummary> => {
  const { data, error } = await supabase.rpc("tc_list_pending_itinerary_image_cleanup_intents", {
    target_trip_id: tripId,
  });
  if (error) throw error;

  const summary: ItineraryImageCleanupStatusSummary = { pending: 0, blocked: 0, unknown: 0 };
  const intents = Array.isArray(data) ? data as ItineraryImageCleanupIntentRow[] : [];
  for (const intent of intents) {
    if (intent.status === "pending") summary.pending += 1;
    else if (intent.status === "blocked") summary.blocked += 1;
    else if (intent.status === "unknown") summary.unknown += 1;
  }
  return summary;
};

const MAX_SOURCE_PHOTO_BYTES = 2 * 1024 * 1024;
export const MAX_USER_COVER_SOURCE_BYTES = 20 * 1024 * 1024;
const ALLOWED_SOURCE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

const encodeScope = (value: string): string => {
  const bytes = new TextEncoder().encode(value);
  return `s_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
};

const canvasToBlob = (canvas: HTMLCanvasElement, quality: number): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("無法建立照片檔案。")),
      "image/webp",
      quality,
    );
  });

export const compressCommonsPhoto = async (
  candidate: CommonsPhotoCandidate,
  crop: ItineraryCoverCropTransform,
): Promise<{ blob: Blob; width: number; height: number }> => {
  const requiresAttribution = /^CC BY(?:-SA)? (?:1\.0|2\.0|2\.5|3\.0|4\.0)$/i.test(candidate.license.trim());
  if (requiresAttribution && (!candidate.credit?.trim() || !candidate.licenseUrl?.startsWith("https://"))) {
    throw new Error("照片缺少 Creative Commons 必要的 credit 或授權連結，請改選其他照片。");
  }
  const requestedUrl = new URL(candidate.cropImageUrl);
  if (requestedUrl.protocol !== "https:" || requestedUrl.hostname !== "upload.wikimedia.org") {
    throw new Error("照片下載位置不符合安全規則，請改選其他照片。");
  }
  const response = await fetch(candidate.cropImageUrl, { cache: "no-store", redirect: "follow" });
  if (!response.ok) throw new Error("照片下載失敗，請改選其他照片。 ");
  const responseUrl = new URL(response.url);
  if (responseUrl.protocol !== "https:" || responseUrl.hostname !== "upload.wikimedia.org") {
    throw new Error("照片下載位置不符合安全規則，請改選其他照片。");
  }
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  const contentType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentLength > MAX_SOURCE_PHOTO_BYTES || !contentType || !ALLOWED_SOURCE_MIME.has(contentType) || contentType !== candidate.thumbnailMime) {
    throw new Error("照片格式或大小不符合儲存規則，請改選其他照片。");
  }
  const sourceBlob = await response.blob();
  if (sourceBlob.size > MAX_SOURCE_PHOTO_BYTES) throw new Error("照片超過 2 MiB，請改選其他照片。");
  const bitmap = await createImageBitmap(sourceBlob);
  if (Math.min(bitmap.width, bitmap.height) < MAX_ITINERARY_COVER_EDGE) {
    bitmap.close();
    throw new Error("照片衍生圖短邊不足 640px，請改選其他照片。");
  }
  const safeCrop = clampItineraryCoverCrop(crop, getItineraryCoverCropMaxZoom(bitmap.width, bitmap.height));
  const width = MAX_ITINERARY_COVER_EDGE;
  const height = MAX_ITINERARY_COVER_EDGE;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("目前裝置無法處理照片。 ");
  drawItineraryCover(context, bitmap, bitmap.width, bitmap.height, safeCrop);
  bitmap.close();

  for (const quality of [0.82, 0.72, 0.62, 0.52, 0.42]) {
    const blob = await canvasToBlob(canvas, quality);
    if (blob.size <= MAX_ITINERARY_COVER_BYTES) return { blob, width, height };
  }
  throw new Error("照片壓縮後仍超過 120 KiB，請改選其他照片。 ");
};

export const compressUserCoverPhoto = async (
  source: Blob,
  crop: TripCoverCropTransform,
): Promise<{ blob: Blob; width: number; height: number }> => {
  if (source.type && !source.type.startsWith("image/")) throw new Error("請選擇照片檔案。");
  if (source.size <= 0 || source.size > MAX_USER_COVER_SOURCE_BYTES) throw new Error("照片必須小於 20 MiB，請改選其他照片。");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    throw new Error("無法讀取這張照片，請改選 JPG、PNG 或 WebP。");
  }
  try {
    // Keep the full-resolution 9:19.5 output whenever possible. If a detailed
    // photograph still exceeds the strict 120 KiB budget, progressively reduce
    // pixel dimensions while preserving the exact aspect ratio.
    const outputScales = [1, 0.9, 0.8, 0.7, 0.6, 0.5];
    const qualities = [0.82, 0.72, 0.62, 0.52, 0.42, 0.36, 0.3, 0.24];

    for (const scale of outputScales) {
      const canvas = document.createElement("canvas");
      canvas.width = TRIP_COVER_OUTPUT_WIDTH;
      canvas.height = TRIP_COVER_OUTPUT_HEIGHT;
      if (scale !== 1) {
        canvas.width = Math.max(1, Math.round(TRIP_COVER_OUTPUT_WIDTH * scale));
        canvas.height = Math.max(1, Math.round(TRIP_COVER_OUTPUT_HEIGHT * scale));
      }
      const context = canvas.getContext("2d");
      if (!context) throw new Error("目前裝置無法處理照片。");

      drawTripCover(
        context,
        bitmap,
        bitmap.width,
        bitmap.height,
        clampTripCoverCrop(crop),
      );

      for (const quality of qualities) {
        const blob = await canvasToBlob(canvas, quality);
        if (blob.size <= TRIP_COVER_MAX_BYTES) {
          return { blob, width: canvas.width, height: canvas.height };
        }
      }
    }
  } finally {
    bitmap.close();
  }

  throw new Error("照片已嘗試降低畫質及尺寸，仍無法符合 120 KiB 上限，請改選其他照片。");
};

export const uploadItineraryCoverPhoto = async (
  supabase: SupabaseClient,
  tripId: string,
  itemId: string,
  candidate: CommonsPhotoCandidate,
  crop: ItineraryCoverCropTransform,
): Promise<ItineraryCoverPhoto> => {
  const compressed = await compressCommonsPhoto(candidate, crop);
  const storagePath = `${encodeScope(tripId)}/${encodeScope(itemId)}/${crypto.randomUUID()}.webp`;
  const { error } = await supabase.storage
    .from(ITINERARY_COVER_BUCKET)
    .upload(storagePath, compressed.blob, { contentType: "image/webp", upsert: false });
  if (error) throw error;
  return {
    source: "wikimedia-commons",
    storagePath,
    fileTitle: candidate.fileTitle,
    sourcePageUrl: candidate.sourcePageUrl,
    creator: candidate.creator,
    credit: candidate.credit,
    license: candidate.license,
    licenseUrl: candidate.licenseUrl,
    sourceSha1: candidate.sourceSha1,
    sourceRevisionAt: candidate.sourceRevisionAt,
    selectedAt: new Date().toISOString(),
    modified: true,
    transformation: /^CC BY(?:-SA)?(?: |$)/i.test(candidate.license)
      ? "blurred-background-resized-and-webp-transcoded"
      : undefined,
    width: compressed.width,
    height: compressed.height,
    mime: "image/webp",
    size: compressed.blob.size,
  };
};

export const compressUserItineraryCardPhoto = async (
  source: Blob,
  crop: ItineraryCoverCropTransform,
): Promise<{ blob: Blob; width: number; height: number }> => {
  if (source.type && !ALLOWED_SOURCE_MIME.has(source.type)) {
    throw new Error("請選擇 JPG、PNG 或 WebP 照片。");
  }
  if (source.size <= 0 || source.size > MAX_USER_COVER_SOURCE_BYTES) {
    throw new Error("照片必須小於 20 MiB，請改選其他照片。");
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    throw new Error("無法讀取這張照片，請改選 JPG、PNG 或 WebP。");
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = MAX_ITINERARY_COVER_EDGE;
    canvas.height = MAX_ITINERARY_COVER_EDGE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("目前裝置無法處理照片。");

    const safeCrop = clampItineraryCoverCrop(
      crop,
      getItineraryCoverCropMaxZoom(bitmap.width, bitmap.height),
    );
    drawItineraryCover(context, bitmap, bitmap.width, bitmap.height, safeCrop);

    for (const quality of [0.82, 0.72, 0.62, 0.52, 0.42]) {
      const blob = await canvasToBlob(canvas, quality);
      if (blob.size <= MAX_ITINERARY_COVER_BYTES) {
        return { blob, width: canvas.width, height: canvas.height };
      }
    }
  } finally {
    bitmap.close();
  }

  throw new Error("照片壓縮後仍超過 120 KiB，請改選其他照片。");
};

export const uploadUserItineraryCardPhoto = async (
  supabase: SupabaseClient,
  tripId: string,
  itemId: string,
  source: Blob,
  crop: ItineraryCoverCropTransform,
): Promise<ItineraryCoverPhoto> => {
  const compressed = await compressUserItineraryCardPhoto(source, crop);
  if (
    compressed.width !== MAX_ITINERARY_COVER_EDGE ||
    compressed.height !== MAX_ITINERARY_COVER_EDGE
  ) {
    throw new Error("景點照片輸出尺寸不符合 640×640 規格，未上傳照片。");
  }

  const storagePath = `${encodeScope(tripId)}/${encodeScope(itemId)}/${crypto.randomUUID()}.webp`;
  const { error } = await supabase.storage
    .from(ITINERARY_COVER_BUCKET)
    .upload(storagePath, compressed.blob, { contentType: "image/webp", upsert: false });
  if (error) throw error;

  return {
    source: "user-upload",
    storagePath,
    selectedAt: new Date().toISOString(),
    modified: true,
    transformation: "blurred-background-resized-and-webp-transcoded",
    width: compressed.width,
    height: compressed.height,
    mime: "image/webp",
    size: compressed.blob.size,
  };
};

export const uploadUserItineraryCoverPhoto = async (
  supabase: SupabaseClient,
  tripId: string,
  itemId: string,
  source: Blob,
  crop: TripCoverCropTransform,
): Promise<TripCoverPhoto> => {
  const compressed = await compressUserCoverPhoto(source, crop);
  const storagePath = `${encodeScope(tripId)}/${encodeScope(itemId)}/${crypto.randomUUID()}.webp`;
  const { error } = await supabase.storage
    .from(ITINERARY_COVER_BUCKET)
    .upload(storagePath, compressed.blob, { contentType: "image/webp", upsert: false });
  if (error) throw error;
  return {
    source: "user-upload",
    storagePath,
    selectedAt: new Date().toISOString(),
    modified: true,
    transformation: "blurred-background-resized-and-webp-transcoded",
    width: compressed.width,
    height: compressed.height,
    mime: "image/webp",
    size: compressed.blob.size,
  };
};

const removeItineraryCoverBatch = async (
  supabase: SupabaseClient,
  paths: string[],
): Promise<string[]> => {
  const { data, error } = await supabase.storage.from(ITINERARY_COVER_BUCKET).remove(paths);
  if (error) throw error;
  const removed = new Set((data ?? []).map((item) => item.name));
  const confirmed = paths.filter((path) => removed.has(path));
  if (confirmed.length !== paths.length) {
    throw new Error(`Storage 未能明確確認 ${paths.length - confirmed.length} 張舊照片已刪除；系統已保留待核對狀態。`);
  }
  return confirmed;
};

export const retryPendingItineraryCoverDeletion = async (
  supabase: SupabaseClient,
  tripId: string,
  intentId?: string,
): Promise<void> => {
  const { data, error } = await supabase.rpc("tc_list_pending_itinerary_image_cleanup_intents", {
    target_trip_id: tripId,
  });
  if (error) throw error;
  const intents = Array.isArray(data) ? data as ItineraryImageCleanupIntentRow[] : [];
  if (intentId) {
    const target = intents.find((intent) => intent.intent_id === intentId);
    if (!target) {
      // No outstanding intent means either it was completed, or the server could
      // not expose it to this caller. Never infer success from a missing row.
      const completed = await supabase.rpc("tc_get_itinerary_image_cleanup_intent", {
        target_intent_id: intentId,
        target_trip_id: tripId,
      });
      if (completed.error) throw completed.error;
      if (completed.data !== "completed") {
        throw new Error("找不到可核對的照片清理紀錄，不能把它視為已刪除。");
      }
      return;
    }
  }
  const selected = intents.filter((intent) => (!intentId || intent.intent_id === intentId) && intent.status === "pending");
  if (intentId && selected.length === 0) {
    if (intents.some((intent) => intent.intent_id === intentId && intent.status === "blocked")) {
      throw new Error("這張照片仍被其他旅程引用，系統已停止刪除並保留異常紀錄。");
    }
    if (intents.some((intent) => intent.intent_id === intentId && intent.status === "unknown")) {
      throw new Error("這張照片的刪除結果尚未確認，不會自動重試或視為成功；請先核對 Storage 中的實際圖片狀態。");
    }
  }
  if (!intentId && intents.some((intent) => intent.status === "unknown" || intent.status === "blocked")) {
    throw new Error("部分舊照片的清理狀態需要核對，已停止批次重試以避免誤判刪除成功。");
  }
  const intentIds = [...new Set(selected.map((intent) => intent.intent_id))];
  for (const currentIntentId of intentIds) {
    const pendingPaths = selected.filter((intent) => intent.intent_id === currentIntentId).map((intent) => intent.object_name);
    for (let offset = 0; offset < pendingPaths.length; offset += STORAGE_REMOVE_BATCH_SIZE) {
      const batch = pendingPaths.slice(offset, offset + STORAGE_REMOVE_BATCH_SIZE);
      let removed: string[];
      try {
        removed = await removeItineraryCoverBatch(supabase, batch);
      } catch (error) {
        await Promise.all(batch.map((path) => supabase.rpc("tc_mark_itinerary_image_cleanup_unknown", {
          target_intent_id: currentIntentId,
          target_object_name: path,
          target_error_code: "storage_result_unknown",
        })));
        throw error;
      }
      for (const removedPath of removed) {
        const { data: completed, error: completeError } = await supabase.rpc("tc_record_itinerary_image_cleanup_success", {
          target_intent_id: currentIntentId,
          target_object_name: removedPath,
        });
        if (completeError) throw completeError;
        if (completed !== true) throw new Error("照片已從 Storage 移除，但清理紀錄尚未完成；請稍後重試。");
      }
    }
  }
};

export const scheduleItineraryCoverDeletion = async (
  supabase: SupabaseClient,
  tripId: string,
  paths: Iterable<string>,
): Promise<void> => {
  const uniquePaths = [...new Set(paths)].filter((path) => typeof path === "string" && path.length > 0);
  for (const path of uniquePaths) {
    const { data, error } = await supabase.rpc("tc_create_itinerary_image_cleanup_intent", {
      target_trip_id: tripId,
      target_object_name: path,
    });
    if (error) throw error;
    const intent = data as ImageCleanupIntent | null;
    if (!intent?.intent_id) throw new Error("無法建立照片清理紀錄。");
    if (intent.status === "blocked") {
      throw new Error("這張照片仍被其他旅程引用，系統已停止刪除並保留異常紀錄。");
    }

    await retryPendingItineraryCoverDeletion(supabase, tripId, intent.intent_id);
  }
};