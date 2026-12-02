import type { SupabaseClient } from "@supabase/supabase-js";
import { ITINERARY_EDIT_CLIENT_ID } from "./itineraryCardEditLeaseService.ts";
import { getCurrentDiagnosticOperationRef, isRouteDiagnosticsActive, recordDiagnosticEvent } from "../utils/temporaryRouteDiagnostics.ts";

export interface ItineraryCloudVersion {
  version: number;
  updatedAt: string;
}

export class ItineraryCloudVersionConflictError extends Error {
  readonly currentVersion: number;
  constructor(currentVersion: number) {
    super("雲端每日行程已更新，需重新校正本機資料。");
    this.name = "ItineraryCloudVersionConflictError";
    this.currentVersion = currentVersion;
  }
}

export const readItineraryCloudVersion = async (
  supabase: SupabaseClient,
  tripId: string,
  diagnostic?: {
    purpose: "base" | "post_metadata" | "readback";
    record: (event: string, data: Record<string, unknown>) => void;
  },
): Promise<ItineraryCloudVersion> => {
  const startedAt = Date.now();
  diagnostic?.record("trip_editor.version.read_started", { stage: "version", purpose: diagnostic.purpose });
  let data: unknown;
  try {
    const response = await supabase.rpc("tc_read_itinerary_version", {
      p_trip_id: tripId,
    });
    if (response.error) throw response.error;
    data = response.data;
  } catch (error) {
    diagnostic?.record("trip_editor.version.read_result", { stage: "version", purpose: diagnostic.purpose, versionRead: false, result: "error", durationMs: Date.now() - startedAt, errorCode: "unknown" });
    if (diagnostic?.purpose === "readback") diagnostic.record("trip_editor.readback.version_result", { stage: "readback", versionRead: false, durationMs: Date.now() - startedAt, errorCode: "unknown" });
    throw error;
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || !Number.isSafeInteger(Number(row.version)) || Number(row.version) < 1) {
    const invalidResponse = new Error("可信每日行程版本讀取回應無效。");
    diagnostic?.record("trip_editor.version.read_result", { stage: "version", purpose: diagnostic.purpose, versionRead: false, result: "error", durationMs: Date.now() - startedAt, errorCode: "invalid_response" });
    if (diagnostic?.purpose === "readback") diagnostic.record("trip_editor.readback.version_result", { stage: "readback", versionRead: false, durationMs: Date.now() - startedAt, errorCode: "invalid_response" });
    throw invalidResponse;
  }
  const version = Number(row.version);
  const updatedAt = typeof row.updated_at === "string" ? row.updated_at : "";
  diagnostic?.record("trip_editor.version.read_result", { stage: "version", purpose: diagnostic.purpose, versionRead: true, version, updatedAtPresent: Boolean(updatedAt), result: "success", durationMs: Date.now() - startedAt });
  if (diagnostic?.purpose === "readback") diagnostic.record("trip_editor.readback.version_result", { stage: "readback", versionRead: true, readbackVersion: version, durationMs: Date.now() - startedAt, errorCode: "unknown" });
  if (!diagnostic && isRouteDiagnosticsActive()) recordDiagnosticEvent({ domain: "trip_editor", event: "trip_editor.version_read", data: { version, stage: "readback" }, refs: { operationRef: getCurrentDiagnosticOperationRef() ?? undefined } });
  return { version, updatedAt };
};

export interface ItineraryCloudSaveResult {
  saved: boolean;
  currentVersion: number;
  updatedAt: string | null;
}
export const saveItineraryDaysToCloud = async (
  supabase: SupabaseClient,
  input: { tripId: string; clientId: string; expectedVersion: number; daysData: Record<string, unknown[]>; operationId: string },
): Promise<ItineraryCloudSaveResult> => {
  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) throw new Error("Save RPC 版本基準無效。");
  const { data, error } = await supabase.rpc("tc_save_itinerary_days", {
    p_trip_id: input.tripId,
    p_client_id: input.clientId,
    p_expected_version: input.expectedVersion,
    p_days_data: input.daysData,
    p_operation_id: input.operationId,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.saved !== "boolean" || !Number.isSafeInteger(Number(row.current_version))) {
    throw new Error("每日行程 Save RPC 回應格式錯誤。");
  }
  if (!row.saved) throw new ItineraryCloudVersionConflictError(Number(row.current_version));
  if (typeof row.updated_at !== "string" || !row.updated_at) throw new Error("Save RPC 未回傳確認時間。");
  return { saved: row.saved, currentVersion: Number(row.current_version), updatedAt: row.updated_at };
};

export { ItineraryCloudVersionConflictError as ItineraryCasConflictError };

export const saveItineraryDaysDataCloud = async (
  supabase: SupabaseClient,
  tripId: string,
  expectedVersion: number,
  daysData: Record<string, unknown[]>,
  diagnosticRefs?: { operationRef?: string; pendingRevisionId?: string },
): Promise<ItineraryCloudVersion> => {
  const operationId = crypto.randomUUID();
  const diagnosticsEnabled = Boolean(diagnosticRefs?.operationRef && isRouteDiagnosticsActive());
  const startedAt = Date.now();
  const eventRefs = { ...(diagnosticRefs?.operationRef ? { operationRef: diagnosticRefs.operationRef } : {}), ...(diagnosticRefs?.pendingRevisionId ? { pendingRevisionId: diagnosticRefs.pendingRevisionId } : {}), rpcOperationId: operationId };
  const emit = (event: string, data: Record<string, unknown>) => {
    if (diagnosticsEnabled) recordDiagnosticEvent({ domain: "trip_editor", event: `trip_editor.${event}`, data: { stage: "save", ...data }, refs: eventRefs });
  };
  const dayEntries = Object.values(daysData);
  const dayKeyCount = Object.keys(daysData).length;
  const emptyDayCount = dayEntries.filter((cards) => cards.length === 0).length;
  const cardCount = dayEntries.reduce((total, cards) => total + cards.length, 0);
  emit("save_rpc.started", { expectedVersion, dayKeyCount, emptyDayCount, cardCount, dispatch: true });

  let data: unknown;
  try {
    const response = await supabase.rpc("tc_save_itinerary_days", {
      p_trip_id: tripId,
      p_client_id: ITINERARY_EDIT_CLIENT_ID,
      p_expected_version: expectedVersion,
      p_days_data: daysData,
      p_operation_id: operationId,
    });
    if (response.error) throw response.error;
    data = response.data;
  } catch (error) {
    emit("save_rpc.error", { errorCode: "unknown", errorClass: "unknown", durationMs: Date.now() - startedAt, dispatchMayHaveReachedServer: true });
    if (diagnosticsEnabled) recordDiagnosticEvent({ domain: "trip_editor", event: "trip_editor.save_failed", data: { stage: "save", rpcCalled: true, errorCode: "unknown" }, refs: eventRefs });
    throw error;
  }

  const row = (Array.isArray(data) ? data[0] : data) as { saved?: unknown; current_version?: unknown; updated_at?: unknown } | null;
  if (!row || typeof row.saved !== "boolean") {
    emit("save_rpc.error", { errorCode: "invalid_response", errorClass: "response", durationMs: Date.now() - startedAt, dispatchMayHaveReachedServer: true });
    if (diagnosticsEnabled) recordDiagnosticEvent({ domain: "trip_editor", event: "trip_editor.save_failed", data: { stage: "save", rpcCalled: true, errorCode: "invalid_response" }, refs: eventRefs });
    throw new Error("每日行程 Save RPC 回應格式無效。");
  }
  const currentVersion = Number(row.current_version);
  const currentVersionValid = Number.isSafeInteger(currentVersion) && currentVersion >= 1;
  const updatedAtPresent = typeof row.updated_at === "string" && row.updated_at.length > 0;
  emit("save_rpc.result", {
    saved: row.saved, currentVersionValid, ...(currentVersionValid ? { currentVersion } : {}), updatedAtPresent,
    durationMs: Date.now() - startedAt,
  });
  if (!row.saved) {
    if (diagnosticsEnabled) recordDiagnosticEvent({ domain: "trip_editor", event: "trip_editor.save_conflict", data: { stage: "save", saved: false, ...(currentVersionValid ? { currentVersion } : {}) }, refs: eventRefs });
    throw new ItineraryCloudVersionConflictError(currentVersion);
  }
  if (!currentVersionValid) {
    emit("save_rpc.error", { errorCode: "invalid_response", errorClass: "response", durationMs: Date.now() - startedAt, dispatchMayHaveReachedServer: true });
    if (diagnosticsEnabled) recordDiagnosticEvent({ domain: "trip_editor", event: "trip_editor.save_failed", data: { stage: "save", saved: true, errorCode: "invalid_response" }, refs: eventRefs });
    throw new Error("每日行程保存成功但版本回應無效。");
  }
  if (diagnosticsEnabled) recordDiagnosticEvent({ domain: "trip_editor", event: "trip_editor.save_completed", data: { stage: "save", saved: true, currentVersion }, refs: eventRefs });
  return {
    version: Number(row.current_version),
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : "",
  };
};
