import type { SupabaseClient } from "@supabase/supabase-js";
import type { SidebarItemConfig, TripDetail, TripMeta, TripMode } from "../types";
import type { StoredTripRecord } from "../storage/tripStorage";
import { ITINERARY_COVER_BUCKET } from "../constants/appConstants";
import { removeExpiredTravelEstimates } from "../utils/itineraryTravel";
import { sanitizeItineraryCoverPhotos } from "../utils/itineraryCoverPhoto";
import {
  saveNonItineraryTripCloudFields,
  type NonItineraryTripContentPatch,
} from "./nonItineraryTripCloudSave";

interface CloudTripRow {
  id: string;
  title: string;
  departure_date: string;
  is_public: boolean;
  participants: unknown;
  currency_config: unknown;
  sidebar_config: unknown;
  content: unknown;
  updated_at: string;
}

interface RawCloudTripRow extends CloudTripRow {
  content: {
    daysData?: Record<string, unknown>;
    [key: string]: unknown;
  };
}

interface TripDeletionTombstoneRow {
  trip_id: string;
  deleted_at: string;
  deletion_revision: number | string;
}

export interface TripDeletionTombstone {
  tripId: string;
  deletedAt: string;
  deletionRevision: number;
}

const toCloudTripInsert = (record: StoredTripRecord) => ({
  id: record.meta.id,
  title: record.meta.title,
  departure_date: record.meta.departureDate,
  is_public: record.meta.isPublic ?? record.detail.isPublic,
  participants: record.meta.participants,
  currency_config: record.meta.currencyConfig,
  sidebar_config: record.detail.sidebarConfig,
  content: {
    ...Object.fromEntries(Object.entries(sanitizeItineraryCoverPhotos(removeExpiredTravelEstimates(record.detail.content, Date.now(), "trip-cloud-serialize")))
      .filter(([key]) => key !== "participantEmailMap" && key !== "otherInfoItems")),
    mode: record.meta.mode ?? "guided",
    ...(record.meta.participantEmailMap !== undefined || record.detail.content.participantEmailMap !== undefined
      ? { participantEmailMap: record.meta.participantEmailMap ?? record.detail.content.participantEmailMap }
      : {}),
  },
});

export class TripVersionConflictError extends Error {
  constructor() {
    super("Trip row changed after the current client loaded it");
    this.name = "TripVersionConflictError";
  }
}

const STORAGE_REMOVE_BATCH_SIZE = 1_000;



export interface TripItineraryImageDeletionItem {
  object_name: string;
  status: "pending" | "succeeded" | "blocked" | "unknown";
}

export interface TripItineraryImageDeletionTask {
  task_id: string;
  trip_id: string;
  status: "prepared" | "cancelled" | "deleting" | "db_pending" | "completed" | "blocked";
  manifest_revision: number;
  items: TripItineraryImageDeletionItem[];
}

const parseTripItineraryImageDeletionTask = (value: unknown): TripItineraryImageDeletionTask => {
  if (!value || typeof value !== "object") throw new Error("無法讀取旅程圖片清理清單。");
  const task = value as Record<string, unknown>;
  if (typeof task.task_id !== "string" || typeof task.trip_id !== "string" ||
      typeof task.manifest_revision !== "number" || !Array.isArray(task.items)) {
    throw new Error("旅程圖片清理清單格式不正確。");
  }
  return task as unknown as TripItineraryImageDeletionTask;
};

export const prepareTripItineraryImageDeletion = async (
  supabase: SupabaseClient,
  tripId: string,
): Promise<TripItineraryImageDeletionTask> => {
  const { data, error } = await supabase.rpc("tc_prepare_trip_itinerary_image_deletion", {
    target_trip_id: tripId,
  });
  if (error) throw error;
  return parseTripItineraryImageDeletionTask(data);
};

export const getTripItineraryImageDeletion = async (
  supabase: SupabaseClient,
  tripId: string,
): Promise<TripItineraryImageDeletionTask | null> => {
  const { data, error } = await supabase.rpc("tc_get_trip_itinerary_image_deletion", {
    target_trip_id: tripId,
  });
  if (error) throw error;
  return data ? parseTripItineraryImageDeletionTask(data) : null;
};

export const cancelPreparedTripItineraryImageDeletion = async (
  supabase: SupabaseClient,
  taskId: string,
): Promise<void> => {
  const { error } = await supabase.rpc("tc_cancel_trip_itinerary_image_deletion", {
    target_task_id: taskId,
  });
  if (error) throw error;
};

export const confirmTripItineraryImageDeletion = async (
  supabase: SupabaseClient,
  task: TripItineraryImageDeletionTask,
): Promise<{ started: boolean; task: TripItineraryImageDeletionTask }> => {
  const { data, error } = await supabase.rpc("tc_confirm_trip_itinerary_image_deletion", {
    target_task_id: task.task_id,
    expected_manifest_revision: task.manifest_revision,
  });
  if (error) throw error;
  if (!data || typeof data !== "object") throw new Error("無法確認旅程圖片清理狀態。");
  const result = data as Record<string, unknown>;
  return {
    started: result.started === true,
    task: parseTripItineraryImageDeletionTask(result),
  };
};

const deleteTripItineraryImageTaskItems = async (
  supabase: SupabaseClient,
  task: TripItineraryImageDeletionTask,
): Promise<void> => {
  if (task.items.some((item) => item.status === "blocked")) {
    throw new Error("部分圖片仍被其他旅程引用，已停止刪除。");
  }
  // An unknown result means the previous Storage request may have failed before
  // deleting the object, or its response was lost. Retry the same manifest path
  // through Storage API; only an explicit returned object name can be persisted
  // as success by the database RPC. A missing/empty result remains unknown.
  const pendingPaths = task.items
    .filter((item) => item.status === "pending" || item.status === "unknown")
    .map((item) => item.object_name);

  for (let offset = 0; offset < pendingPaths.length; offset += STORAGE_REMOVE_BATCH_SIZE) {
    const batch = pendingPaths.slice(offset, offset + STORAGE_REMOVE_BATCH_SIZE);
    let removed: Set<string>;
    try {
      const response = await supabase.storage.from(ITINERARY_COVER_BUCKET).remove(batch);
      if (response.error) throw response.error;
      removed = new Set((response.data ?? []).map((item) => item.name));
    } catch (error) {
      await Promise.all(batch.map((path) => supabase.rpc("tc_mark_trip_itinerary_image_deletion_pending", {
        target_task_id: task.task_id,
        target_object_name: path,
        target_status: "unknown",
      })));
      throw error;
    }
    for (const path of batch) {
      if (!removed.has(path)) {
        const { error: markError } = await supabase.rpc("tc_mark_trip_itinerary_image_deletion_pending", {
          target_task_id: task.task_id,
          target_object_name: path,
          target_status: "unknown",
        });
        if (markError) throw markError;
        throw new Error("Storage 未能明確確認其中部分照片已刪除；旅程資料尚未刪除，請由管理者稍後續行。");
      }
      const { data: recorded, error: recordError } = await supabase.rpc("tc_record_trip_itinerary_image_deletion_success", {
        target_task_id: task.task_id,
        target_object_name: path,
      });
      if (recordError) throw recordError;
      if (recorded !== true) throw new Error("照片刪除已執行，但發現其他旅程引用，已阻止旅程刪除。");
    }
  }
};

export const executeTripItineraryImageDeletion = async (
  supabase: SupabaseClient,
  task: TripItineraryImageDeletionTask,
): Promise<void> => {
  const currentTask = task;

  if (currentTask.status === "blocked") {
    throw new Error("發現其他旅程仍引用清單中的圖片，已停止刪除；請先處理資料異常。");
  }
  if (currentTask.status === "deleting") {
    await deleteTripItineraryImageTaskItems(supabase, currentTask);
    const { error: completeError } = await supabase.rpc("tc_complete_trip_itinerary_image_deletion", {
      target_task_id: currentTask.task_id,
    });
    if (completeError) throw completeError;
  }
  if (currentTask.status === "db_pending" || currentTask.status === "deleting") {
    return;
  }
};

const isCurrencyConfig = (
  value: unknown,
): value is TripMeta["currencyConfig"] => {
  if (!value || typeof value !== "object") return false;
  const config = value as TripMeta["currencyConfig"];

  return typeof config.code === "string" && typeof config.symbol === "string";
};

const isSidebarConfig = (value: unknown): value is SidebarItemConfig[] => {
  return Array.isArray(value);
};

const isTripContent = (value: unknown): value is TripDetail["content"] => {
  if (!value || typeof value !== "object") return false;
  const content = value as TripDetail["content"];

  if (
    !Array.isArray(content.days) ||
    !content.daysData ||
    typeof content.daysData !== "object" ||
    Array.isArray(content.daysData)
  ) {
    return false;
  }

  // daysData may contain legacy metadata such as "mode" alongside day arrays.
  // Validate only keys declared in content.days; do not reject the whole Trip
  // because an auxiliary metadata property is not an itinerary array.
  return content.days.every((day) =>
    Array.isArray((content.daysData as Record<string, unknown>)[String(day)]),
  );
};

const toParticipantEmailMap = (value: unknown): Record<string, string> => {
  if (!value || typeof value !== "object") return {};

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(
        (entry): entry is [string, string] =>
          typeof entry[0] === "string" && typeof entry[1] === "string",
      )
      .map(([participant, email]) => [
        participant.trim(),
        email.trim().toLowerCase(),
      ])
      .filter(([participant, email]) => participant && email.includes("@")),
  );
};

const inferTripMode = (
  sidebarConfig: SidebarItemConfig[],
  content: TripDetail["content"],
): TripMode => {
  const rawMode = (content as { mode?: unknown }).mode;

  if (rawMode === "guided" || rawMode === "selfGuided") {
    return rawMode;
  }

  const specialTitle = sidebarConfig.find(
    (item) => item.id === "trip_special_info" || item.type === "otherInfo",
  )?.title;

  if (specialTitle?.includes("自駕") || specialTitle?.includes("租車")) {
    return "selfGuided";
  }

  return "guided";
};

const toTripRecord = (row: CloudTripRow): StoredTripRecord | null => {
  const participants = Array.isArray(row.participants)
    ? row.participants.filter((item): item is string => typeof item === "string")
    : [];

  if (
    !isCurrencyConfig(row.currency_config) ||
    !isSidebarConfig(row.sidebar_config) ||
    !isTripContent(row.content)
  ) {
    return null;
  }

  const mode = inferTripMode(row.sidebar_config, row.content);
  const participantEmailMap = toParticipantEmailMap(
    row.content.participantEmailMap,
  );
  const meta: TripMeta = {
    id: row.id,
    title: row.title,
    departureDate: row.departure_date,
    dayCount: row.content.days.length,
    mode,
    isPublic: row.is_public,
    participants,
    participantEmailMap,
    currencyConfig: row.currency_config,
  };
  const detail: TripDetail = {
    id: row.id,
    title: row.title,
    departureDate: row.departure_date,
    isPublic: row.is_public,
    sidebarConfig: row.sidebar_config,
    content: {
      ...sanitizeItineraryCoverPhotos(removeExpiredTravelEstimates(row.content, Date.now(), "trip-cloud-deserialize")),
      mode,
      participantEmailMap,
    },
  };

  return {
    meta,
    detail,
    editorEmails: [],
    updatedAt: row.updated_at,
    cloudUpdatedAt: row.updated_at,
  };
};

/** A private RPC supplies participant email mappings only to authorized Trip editors.
 * Guest/public Trip rows never contain this map in their content JSON.
 */
export type TripEditorHydrationDiagnostic = {
  record: (event: string, data: Record<string, unknown>) => void;
  stage: string;
};

const hydratePrivateParticipantEmails = async (
  supabase: SupabaseClient,
  record: StoredTripRecord | null,
  diagnostic?: TripEditorHydrationDiagnostic,
): Promise<StoredTripRecord | null> => {
  if (!record) return null;
  const startedAt = Date.now();
  let sessionPresent = false;
  let sessionLookupErrorPresent = false;
  let rpcWillRun = false;
  const emit = (result: string, errorCode = "unknown") => diagnostic?.record("trip_editor.participant_hydration.result", {
    stage: diagnostic.stage, sessionPresent, sessionLookupErrorPresent, rpcWillRun,
    result, durationMs: Date.now() - startedAt, errorCode,
  });
  try {
    const sessionResult = await supabase.auth.getSession();
    sessionPresent = Boolean(sessionResult.data.session);
    sessionLookupErrorPresent = Boolean(sessionResult.error);
  } catch {
    sessionLookupErrorPresent = true;
  }
  rpcWillRun = sessionPresent;
  diagnostic?.record("trip_editor.participant_hydration.started", { stage: diagnostic.stage, sessionPresent, rpcWillRun });
  if (!sessionPresent) {
    emit(sessionLookupErrorPresent ? "session_lookup_error_skipped" : "skipped_no_session");
    return record;
  }

  let data: unknown;
  try {
    const rpcResult = await supabase.rpc("tc_read_trip_participant_email_map", {
      target_trip_id: record.meta.id,
    });
    if (rpcResult.error) throw rpcResult.error;
    data = rpcResult.data;
  } catch (error) {
    emit("rpc_error");
    throw error;
  }
  if (data === null) {
    emit("rpc_success_null");
    return record;
  }
  let mapping;
  try {
    mapping = toParticipantEmailMap(data);
  } catch {
    emit("mapping_invalid");
    throw new Error("Participant mapping response invalid");
  }
  emit("rpc_success_mapping");
  return {
    ...record,
    meta: { ...record.meta, participantEmailMap: mapping },
    detail: {
      ...record.detail,
      content: { ...record.detail.content, participantEmailMap: mapping },
    },
  };
};

export const getCloudTripRecords = async (
  supabase: SupabaseClient,
): Promise<StoredTripRecord[]> => {
  if (!navigator.onLine) return [];

  try {
    return await getCloudTripRecordsStrict(supabase);
  } catch (error) {
    console.warn("Failed to load cloud trips", error);
    return [];
  }
};

export const getCloudTripRecordsStrict = async (
  supabase: SupabaseClient,
): Promise<StoredTripRecord[]> => {
  if (!navigator.onLine) throw new Error("Trip cloud reconciliation requires a network connection");

  const { data, error } = await supabase
    .from("trips")
    .select(
      "id, title, departure_date, is_public, participants, currency_config, sidebar_config, content, updated_at",
    )
    .order("departure_date", { ascending: false });

  if (error) throw error;

  const hydrated = await Promise.all(((data ?? []) as CloudTripRow[])
    .map(toTripRecord)
    .map((record) => hydratePrivateParticipantEmails(supabase, record)));
  return hydrated.filter((record): record is StoredTripRecord => Boolean(record));
};

export const getCloudTripRecord = async (
  supabase: SupabaseClient,
  tripId: string,
  diagnostic?: TripEditorHydrationDiagnostic,
): Promise<StoredTripRecord | null> => {
  const startedAt = Date.now();
  if (!navigator.onLine) {
    diagnostic?.record("trip_editor.metadata.snapshot", { stage: diagnostic.stage, found: false, hydrationStatus: "skipped", durationMs: Date.now() - startedAt });
    return null;
  }

  let responseData: CloudTripRow | null;
  try {
    const response = await supabase
      .from("trips")
      .select(
        "id, title, departure_date, is_public, participants, currency_config, sidebar_config, content, updated_at",
      )
      .eq("id", tripId)
      .maybeSingle();
    if (response.error) throw response.error;
    responseData = response.data as CloudTripRow | null;
  } catch (error) {
    diagnostic?.record("trip_editor.metadata.snapshot", { stage: diagnostic.stage, found: false, hydrationStatus: "unknown", durationMs: Date.now() - startedAt, errorCode: "unknown" });
    throw error;
  }

  if (!responseData) {
    diagnostic?.record("trip_editor.metadata.snapshot", { stage: diagnostic.stage, found: false, hydrationStatus: "skipped", durationMs: Date.now() - startedAt });
    return null;
  }
  let hydrationResult: string = "unknown";
  const scopedDiagnostic = diagnostic ? {
    stage: diagnostic.stage,
    record: (event: string, eventData: Record<string, unknown>) => {
      if (event === "trip_editor.participant_hydration.result" && typeof eventData.result === "string") hydrationResult = eventData.result;
      diagnostic.record(event, eventData);
    },
  } : undefined;
  try {
    const record = await hydratePrivateParticipantEmails(supabase, toTripRecord(responseData), scopedDiagnostic);
    const hydrationStatus = hydrationResult === "rpc_error" || hydrationResult === "mapping_invalid" ? "error" : hydrationResult.startsWith("rpc_success") ? "success" : "skipped";
    diagnostic?.record("trip_editor.metadata.snapshot", { stage: diagnostic.stage, found: true, hydrationStatus, durationMs: Date.now() - startedAt });
    return record;
  } catch (error) {
    const hydrationStatus = hydrationResult === "rpc_error" || hydrationResult === "mapping_invalid" ? "error" : "unknown";
    diagnostic?.record("trip_editor.metadata.snapshot", { stage: diagnostic.stage, found: true, hydrationStatus, durationMs: Date.now() - startedAt, errorCode: "unknown" });
    throw error;
  }
};

export const getTripDeletionTombstones = async (
  supabase: SupabaseClient,
): Promise<TripDeletionTombstone[]> => {
  if (!navigator.onLine) throw new Error("Trip tombstone reconciliation requires a network connection");

  const { data, error } = await supabase
    .from("trip_deletion_tombstones")
    .select("trip_id, deleted_at, deletion_revision")
    .order("deletion_revision", { ascending: true });

  if (error) throw error;

  return ((data ?? []) as TripDeletionTombstoneRow[]).map((row) => {
    const deletionRevision = Number(row.deletion_revision);
    if (!Number.isSafeInteger(deletionRevision) || deletionRevision < 0) {
      throw new Error(`Invalid Trip tombstone revision for ${row.trip_id}`);
    }
    return {
      tripId: row.trip_id,
      deletedAt: row.deleted_at,
      deletionRevision,
    };
  });
};

export const cloudTripTombstoneExists = async (
  supabase: SupabaseClient,
  tripId: string,
): Promise<boolean> => {
  const { data, error } = await supabase
    .from("trip_deletion_tombstones")
    .select("trip_id")
    .eq("trip_id", tripId)
    .maybeSingle();

  if (error) throw error;
  return Boolean(data);
};

export const upsertCloudTripRecord = async (
  supabase: SupabaseClient,
  record: StoredTripRecord,
): Promise<StoredTripRecord | null> => {
  if (!navigator.onLine) return null;

  const { data, error } = await supabase
    .from("trips")
    .upsert(toCloudTripInsert(record), { onConflict: "id" })
    .select(
      "id, title, departure_date, is_public, participants, currency_config, sidebar_config, content, updated_at",
    )
    .single();

  if (error) {
    console.warn("Failed to sync cloud trip", error);
    return null;
  }

  return hydratePrivateParticipantEmails(supabase, toTripRecord(data as CloudTripRow));
};

export const updateCloudTripRecord = async (
  supabase: SupabaseClient,
  record: StoredTripRecord,
  expectedUpdatedAt: string,
  diagnostic?: TripEditorHydrationDiagnostic & { operationRef?: string; tripRef?: string },
  hydrateParticipantEmailsAfterCas: typeof hydratePrivateParticipantEmails = hydratePrivateParticipantEmails,
): Promise<StoredTripRecord> => {
  // Generic Trip metadata updates must never change daysData. Preserve the latest
  // Cloud snapshot explicitly; itinerary changes are saved only by the RPC.
  const preflightDiagnostic = diagnostic ? { ...diagnostic, stage: "metadata_cas_preflight_snapshot" } : undefined;
  const snapshotStartedAt = Date.now();
  let latest: StoredTripRecord | null;
  let rawLatestContent: RawCloudTripRow["content"];
  let latestUpdatedAt: string | undefined;
  try {
    const response = await supabase
      .from("trips")
      .select("id, title, departure_date, is_public, participants, currency_config, sidebar_config, content, updated_at")
      .eq("id", record.meta.id)
      .maybeSingle();
    if (response.error) throw response.error;
    const rawLatest = response.data as RawCloudTripRow | null;
    if (!rawLatest) {
      latest = null;
      rawLatestContent = {};
    } else {
      latest = await hydratePrivateParticipantEmails(supabase, toTripRecord(rawLatest), preflightDiagnostic);
      rawLatestContent = rawLatest.content;
      latestUpdatedAt = rawLatest.updated_at;
    }
  } catch (error) {
    diagnostic?.record("trip_editor.metadata.snapshot", {
      stage: preflightDiagnostic?.stage ?? "metadata_cas_preflight_snapshot",
      found: false,
      hydrationStatus: "unknown",
      durationMs: Date.now() - snapshotStartedAt,
      errorCode: "unknown",
    });
    throw error;
  }
  if (!latest) {
    diagnostic?.record("trip_editor.metadata.snapshot", {
      stage: preflightDiagnostic?.stage ?? "metadata_cas_preflight_snapshot",
      found: false,
      hydrationStatus: "skipped",
      durationMs: Date.now() - snapshotStartedAt,
    });
    throw new Error("無法取得最新雲端旅程資料，非行程更新已停止。");
  }
  diagnostic?.record("trip_editor.metadata.snapshot", {
    stage: preflightDiagnostic?.stage ?? "metadata_cas_preflight_snapshot",
    found: true,
    hydrationStatus: "raw_snapshot",
    durationMs: Date.now() - snapshotStartedAt,
  });
  const payload = toCloudTripInsert(record);
  const safePayload = {
    ...payload,
    content: {
      ...payload.content,
      // Metadata-only CAS must copy the unmodified DB JSON. The domain-model
      // parser sanitizes expired travel estimates for rendering, which is not
      // permission to persist those transformations outside the itinerary RPC.
      daysData: rawLatestContent.daysData,
    },
  };
  const classifyMetadataCasError = (cause: unknown): string => {
    const code = cause && typeof cause === "object" && "code" in cause
      ? String((cause as { code?: unknown }).code ?? "")
      : "";
    if (/^08/.test(code)) return "db_08000";
    if (code === "57014") return "timeout";
    if (code === "42501") return "db_42501";
    if (code === "23514") return "db_23514";
    if (code === "23505") return "db_23505";
    if (code === "23503") return "db_23503";
    if (code === "23502") return "db_23502";
    if (code === "22P02") return "db_22P02";
    if (code === "40001") return "db_40001";
    if (code === "40P01") return "db_40P01";
    return code ? "db_other" : "unknown";
  };
  const startedAt = Date.now();
  diagnostic?.record("trip_editor.metadata.cas_started", {
    stage: "metadata", attempt: 1,
    expectedUpdatedAtPresent: Boolean(expectedUpdatedAt), snapshotUpdatedAtPresent: Boolean(latestUpdatedAt),
  });
  let data: unknown;
  let error: unknown;
  try {
    const response = await supabase
      .from("trips")
      .update(safePayload)
      .eq("id", record.meta.id)
      .eq("updated_at", expectedUpdatedAt)
      .select(
        "id, title, departure_date, is_public, participants, currency_config, sidebar_config, content, updated_at",
      )
      .maybeSingle();
    data = response.data;
    error = response.error;
  } catch (cause) {
    diagnostic?.record("trip_editor.metadata.cas_result", {
      stage: "metadata", result: "db_error", affectedRows: 0, durationMs: Date.now() - startedAt, errorCode: classifyMetadataCasError(cause),
    });
    throw cause;
  }

  if (error) {
    diagnostic?.record("trip_editor.metadata.cas_result", {
      stage: "metadata", result: "db_error", affectedRows: 0, durationMs: Date.now() - startedAt, errorCode: classifyMetadataCasError(error),
    });
    throw error;
  }
  if (!data) {
    diagnostic?.record("trip_editor.metadata.cas_result", {
      stage: "metadata", result: "no_row_conflict", affectedRows: 0, durationMs: Date.now() - startedAt, errorCode: "unknown",
    });
    throw new TripVersionConflictError();
  }
  diagnostic?.record("trip_editor.metadata.cas_result", {
    stage: "metadata", result: "updated", affectedRows: 1, durationMs: Date.now() - startedAt, errorCode: "unknown",
  });

  const cloudRecord = toTripRecord(data as CloudTripRow);
  if (!cloudRecord) {
    throw new Error("雲端回傳的旅程資料格式不正確");
  }
  try {
    const updatedRecord = await hydrateParticipantEmailsAfterCas(supabase, cloudRecord, diagnostic);
    if (!updatedRecord) throw new Error("雲端回傳的旅程資料格式不正確");
    return updatedRecord;
  } catch (hydrationError) {
    const fallbackParticipantEmailMap =
      record.meta.participantEmailMap ?? record.detail.content.participantEmailMap;
    if (!fallbackParticipantEmailMap) throw hydrationError;
    diagnostic?.record("trip_editor.participant_hydration.fallback", {
      stage: "metadata_cas_post_update",
      reason: "use_last_known_local_mapping",
      casAlreadyUpdated: true,
      mappingPresent: true,
    });
    return {
      ...cloudRecord,
      meta: { ...cloudRecord.meta, participantEmailMap: fallbackParticipantEmailMap },
      detail: {
        ...cloudRecord.detail,
        content: {
          ...cloudRecord.detail.content,
          participantEmailMap: fallbackParticipantEmailMap,
        },
      },
      editorEmails: record.editorEmails,
    };
  }
};

/**
 * Update only non-itinerary content while preserving the latest Cloud daysData.
 * The caller must pass a narrow, explicitly allowed content patch. A row CAS
 * protects the read/merge/write window: an itinerary save between the read and
 * update causes a conflict instead of allowing a stale snapshot to overwrite it.
 */
export const updateCloudTripNonItineraryFields = async (
  supabase: SupabaseClient,
  tripId: string,
  contentPatch: NonItineraryTripContentPatch,
): Promise<StoredTripRecord> => {
  if (!navigator.onLine) {
    throw new Error("非行程卡片雲端更新需要網路連線");
  }

  return saveNonItineraryTripCloudFields(tripId, contentPatch, {
    readLatest: (targetTripId) => getCloudTripRecord(supabase, targetTripId),
    compareAndSwap: (record, expectedUpdatedAt) =>
      updateCloudTripRecord(supabase, record, expectedUpdatedAt),
  });
};

export const cloudTripExists = async (
  supabase: SupabaseClient,
  tripId: string,
): Promise<boolean> => {
  if (!navigator.onLine) {
    throw new Error("新增旅程需要網路連線");
  }

  const { data, error } = await supabase
    .from("trips")
    .select("id")
    .eq("id", tripId)
    .maybeSingle();

  if (error) throw error;
  return Boolean(data);
};

export const insertCloudTripRecord = async (
  supabase: SupabaseClient,
  record: StoredTripRecord,
): Promise<StoredTripRecord> => {
  if (!navigator.onLine) {
    throw new Error("新增旅程需要網路連線");
  }

  const { data, error } = await supabase
    .from("trips")
    .insert(toCloudTripInsert(record))
    .select(
      "id, title, departure_date, is_public, participants, currency_config, sidebar_config, content, updated_at",
    )
    .single();

  if (error) throw error;

  const insertedRecord = await hydratePrivateParticipantEmails(supabase, toTripRecord(data as CloudTripRow));
  if (!insertedRecord) {
    throw new Error("雲端回傳的旅程資料格式不正確");
  }

  return insertedRecord;
};

export type TripDeletionStage = "attachments" | "rpc" | "result";

export class TripDeletionError extends Error {
  readonly stage: TripDeletionStage;
  readonly cause: unknown;

  constructor(stage: TripDeletionStage, message: string, cause?: unknown) {
    super(message);
    this.name = "TripDeletionError";
    this.stage = stage;
    this.cause = cause;
  }
}

export const deleteCloudTripRecord = async (
  supabase: SupabaseClient,
  tripId: string,
): Promise<boolean> => {
  if (!navigator.onLine) return false;

  // Retrying an already committed deletion is safe: the tombstone is the
  // durable proof that the Trip was removed and must never be recreated.
  if (await cloudTripTombstoneExists(supabase, tripId)) return true;

  // ADR-007: trip deletion must not create, refresh, or retry expense receipt
  // cleanup requests. Existing eight-day requests remain untouched.
  const { data, error } = await supabase.rpc("tc_delete_trip", {
    target_trip_id: tripId,
  });
  if (error) {
    // The request may have committed on the server even if the client received
    // an error or retried after losing the response. A committed tombstone is
    // authoritative and makes a retry idempotent.
    try {
      if (await cloudTripTombstoneExists(supabase, tripId)) return true;
    } catch (verificationError) {
      console.warn(
        "Trip deletion RPC failed and tombstone recovery could not be checked",
        verificationError,
      );
    }
    throw new TripDeletionError("rpc", "Trip deletion RPC failed", error);
  }

  const result = Array.isArray(data) ? data[0] as {
    deleted_trip_id?: unknown;
    deletion_revision?: unknown;
  } | undefined : undefined;
  const deletionRevision = Number(result?.deletion_revision);
  if (
    result?.deleted_trip_id !== tripId ||
    !Number.isSafeInteger(deletionRevision) ||
    deletionRevision < 0
  ) {
    throw new TripDeletionError(
      "result",
      "Trip deletion RPC did not return a valid tombstone",
    );
  }

  // tc_delete_trip creates the tombstone and returns its revision in the same
  // database transaction. Do not turn a committed deletion into a false
  // failure by requiring another network round-trip here.
  return true;
};
