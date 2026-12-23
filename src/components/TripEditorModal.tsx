import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  LoaderCircle,
  Save,
  X,
} from "lucide-react";
import {
  parseTripExcelWorkbook,
  type ParsedTripExcel,
  type TripExcelValidationIssue,
} from "../services/tripExcelImport";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AdminProfile,
  TripDetail,
  TripEditorInput,
  TripMeta,
  TripMode,
} from "../types";
import { releaseFocusedControl } from "../utils/viewportUtils";
import {
  getRemovedDayImpacts,
  isHistoricalTrip,
  type RemovedDayImpact,
} from "../utils/tripHelpers";
import { isProtectedSeedTripId } from "../constants/appConstants";
import { CoverPhotoCropEditor, type CoverPhotoCropSource } from "./CoverPhotoCropEditor";
import { DEFAULT_TRIP_COVER_CROP, type TripCoverCropTransform } from "../utils/tripCoverCrop";
import {
  retryPendingItineraryCoverDeletion,
  scheduleItineraryCoverDeletion,
  uploadUserItineraryCoverPhoto,
} from "../services/itineraryCoverPhotoService";
import { getTripDeletionTaskWithCloudSync, prepareTripDeletionWithCloudSync } from "../services/tripRepository";
import {
  cancelPreparedTripItineraryImageDeletion,
  confirmTripItineraryImageDeletion,
  executeTripItineraryImageDeletion,
  getCloudTripRecord,
  getTripItineraryImageDeletion,
  type TripItineraryImageDeletionTask,
} from "../services/tripCloudService";
import {
  createInitialTripExcelPendingRequest,
  getTripExcelRecoveryDelay,
  isTripExcelPendingRequest,
  TRIP_EXCEL_CREATE_RECOVERY_DELAY_MS,
  type TripExcelPendingRequest,
} from "../services/tripExcelCreateRetry";

interface TripEditorModalProps {
  supabase: SupabaseClient;
  mode: "create" | "edit";
  defaultCurrencyCode: string;
  defaultCurrencySymbol: string;
  trip: TripMeta | null;
  tripDetail: TripDetail | null;
  editorEmails: string[];
  superAdminEmails: string[];
  defaultParticipantProfiles: AdminProfile[];
  canManageEditors: boolean;
  userId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: TripEditorInput, tripCoverSelection?: { file: File; crop: TripCoverCropTransform }) => Promise<void>;
  onDiagnosticSubmitStart?: () => string | null;
  onDiagnosticEvent?: (operationRef: string, event: string, data: Record<string, unknown>) => void;
  onDiagnosticSubmitEnd?: (operationRef: string) => void;
  onDiagnosticValidation?: (operationRef: string, valid: boolean) => void;
  onCreateFromExcel: (
    workbook: ParsedTripExcel,
    requestId: string,
    currencyCode: string,
    currencySymbol: string,
    lookupOnly?: boolean,
  ) => Promise<void>;
  onDelete?: () => Promise<void>;
  onBeforeDelete?: () => Promise<boolean>;
  historicalTripEndDate?: string;
}

const CURRENCY_OPTIONS = [
  { code: "TWD", symbol: "NT$", label: "TWD NT$" },
  { code: "JPY", symbol: "¥", label: "JPY ¥" },
  { code: "KRW", symbol: "₩", label: "KRW ₩" },
  { code: "USD", symbol: "$", label: "USD $" },
  { code: "EUR", symbol: "€", label: "EUR €" },
];

const splitLines = (value: string): string[] => {
  return value
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
};

const toTextareaValue = (items: string[]): string => items.join("\n");

const EXCEL_PENDING_REQUEST_KEY = "tc_v311_excel_pending_request";

const getExcelRequestFingerprint = async (
  workbook: ParsedTripExcel,
  currencyCode: string,
  currencySymbol: string,
): Promise<string> => {
  const payload = JSON.stringify({
    title: workbook.title.trim(),
    departureDate: workbook.departureDate,
    cards: workbook.cards.map(({ day, item }) => ({
      day,
      time: item.time,
      departureTime: item.departureTime,
      title: item.title,
      type: item.type,
      desc: item.desc ?? "",
    })),
    currencyCode,
    currencySymbol,
  });
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(payload),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

const readPendingExcelRequest = (): TripExcelPendingRequest | null => {
  try {
    const raw = localStorage.getItem(EXCEL_PENDING_REQUEST_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isTripExcelPendingRequest(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const writePendingExcelRequest = (pending: TripExcelPendingRequest): boolean => {
  try {
    localStorage.setItem(EXCEL_PENDING_REQUEST_KEY, JSON.stringify(pending));
    return true;
  } catch {
    return false;
  }
};

const clearPendingExcelRequest = (requestId: string): void => {
  const pending = readPendingExcelRequest();
  if (pending?.requestId !== requestId) return;
  try {
    localStorage.removeItem(EXCEL_PENDING_REQUEST_KEY);
  } catch {
    // A stale local record is harmless after the request has been verified.
  }
};

const getPendingExcelRequest = (
  userId: string,
  fingerprint: string,
): TripExcelPendingRequest => {
  const pending = readPendingExcelRequest();
  return pending?.userId === userId && pending.fingerprint === fingerprint
    ? pending
    : createInitialTripExcelPendingRequest(userId, fingerprint, crypto.randomUUID());
};


const toParticipantAssignmentText = (
  participants: string[],
  participantEmailMap?: Record<string, string>,
  defaultProfiles: AdminProfile[] = [],
): string => {
  if (participants.length === 0 && defaultProfiles.length > 0) {
    return defaultProfiles
      .filter((profile) => profile.include_in_new_trip)
      .sort(
        (left, right) =>
          left.sort_order - right.sort_order ||
          left.email.localeCompare(right.email),
      )
      .map((profile) => `${profile.display_name}=${profile.email}`)
      .join("\n");
  }

  return participants
    .map((participant) => {
      const email = participantEmailMap?.[participant] ?? "";
      return email ? `${participant}=${email}` : `${participant}=`;
    })
    .join("\n");
};

const parseParticipantAssignments = (
  value: string,
): Array<{ participant: string; email: string; raw: string }> => {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [participant, ...emailParts] = line.split("=");

      return {
        participant: participant.trim(),
        email: emailParts.join("=").trim().toLowerCase(),
        raw: line,
      };
    });
};

const getInitialTripMode = (
  trip: TripMeta | null,
  tripDetail: TripDetail | null,
): TripMode => {
  if (trip?.mode === "guided" || trip?.mode === "selfGuided") {
    return trip.mode;
  }

  if (
    tripDetail?.content.mode === "guided" ||
    tripDetail?.content.mode === "selfGuided"
  ) {
    return tripDetail.content.mode;
  }

  const specialTitle = tripDetail?.sidebarConfig.find(
    (item) => item.id === "trip_special_info" || item.type === "otherInfo",
  )?.title;

  return specialTitle?.includes("自駕") || specialTitle?.includes("租車")
    ? "selfGuided"
    : "guided";
};

export const TripEditorModal = ({
  supabase,
  mode,
  defaultCurrencyCode,
  defaultCurrencySymbol,
  trip,
  tripDetail,
  editorEmails,
  superAdminEmails,
  defaultParticipantProfiles,
  canManageEditors,
  userId,
  isOpen,
  onClose,
  onSubmit,
  onDiagnosticSubmitStart,
  onDiagnosticEvent,
  onDiagnosticSubmitEnd,
  onDiagnosticValidation,
  onCreateFromExcel,
  onDelete,
  onBeforeDelete,
  historicalTripEndDate,
}: TripEditorModalProps) => {
  const isDeleteProtected = Boolean(trip && isProtectedSeedTripId(trip.id));
  const [title, setTitle] = useState(trip?.title ?? "");
  const [departureDate, setDepartureDate] = useState(
    trip?.departureDate ?? new Date().toISOString().slice(0, 10),
  );
  const [dayCount, setDayCount] = useState(tripDetail?.content.days.length ?? 1);
  const [showLunarDate, setShowLunarDate] = useState(
    mode === "create" ? false : tripDetail?.content.showLunarDate !== false,
  );
  const [showJapaneseWeekday, setShowJapaneseWeekday] = useState(
    mode === "create" ? false : tripDetail?.content.showJapaneseWeekday === true,
  );
  const [showMemorialCover, setShowMemorialCover] = useState(
    mode === "edit" && trip ? tripDetail?.content.showMemorialCover === true : false,
  );
  const canConfigureMemorialCover = mode === "edit" && trip !== null && isHistoricalTrip(trip);
  const [tripCoverFile, setTripCoverFile] = useState<File | null>(null);
  const [tripCoverCrop, setTripCoverCrop] = useState<TripCoverCropTransform>(DEFAULT_TRIP_COVER_CROP);
  const [tripCoverSource, setTripCoverSource] = useState<CoverPhotoCropSource | null>(null);
  const [removeTripCoverPhoto, setRemoveTripCoverPhoto] = useState(false);
  const [existingTripCoverUrl, setExistingTripCoverUrl] = useState("");
  useEffect(() => {
    let active = true;
    const path = tripDetail?.content.tripCoverPhoto?.storagePath;
    if (!path) return;
    void supabase.storage.from("itinerary-covers").createSignedUrl(path, 3600)
      .then(({ data, error }) => {
        if (active) setExistingTripCoverUrl(!error && data?.signedUrl ? data.signedUrl : "");
      })
      .catch(() => { if (active) setExistingTripCoverUrl(""); });
    return () => { active = false; };
  }, [supabase, tripDetail?.content.tripCoverPhoto?.storagePath]);
  useEffect(() => () => {
    if (tripCoverSource?.url.startsWith("blob:")) URL.revokeObjectURL(tripCoverSource.url);
  }, [tripCoverSource?.url]);
  const handleTripCoverFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const source = { url: URL.createObjectURL(file), width: bitmap.width, height: bitmap.height };
      bitmap.close();
      setTripCoverFile(file);
      setTripCoverSource(source);
      setTripCoverCrop(DEFAULT_TRIP_COVER_CROP);
      setRemoveTripCoverPhoto(false);
    } catch {
      setFormError("無法讀取這張照片，請改選 JPG、PNG 或 WebP。");
    }
  };
  const [tripMode, setTripMode] = useState<TripMode>(() =>
    getInitialTripMode(trip, tripDetail),
  );
  const [isPublic, setIsPublic] = useState(mode === "create" ? false : (trip?.isPublic ?? tripDetail?.isPublic ?? true));
  const [participantAssignments, setParticipantAssignments] = useState(
    toParticipantAssignmentText(
      trip?.participants ?? [],
      trip?.participantEmailMap ?? tripDetail?.content.participantEmailMap,
      mode === "create" ? defaultParticipantProfiles : [],
    ),
  );
  const [editorEmailText, setEditorEmailText] = useState(
    toTextareaValue(editorEmails),
  );
  const [currencyCode, setCurrencyCode] = useState(
    trip?.currencyConfig.code ?? defaultCurrencyCode,
  );
  const [currencySymbol, setCurrencySymbol] = useState(
    trip?.currencyConfig.symbol ?? defaultCurrencySymbol,
  );
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [tripImageDeletionTask, setTripImageDeletionTask] = useState<TripItineraryImageDeletionTask | null>(null);
  const [tripImageDeletionLoadError, setTripImageDeletionLoadError] = useState("");
  const [hasLoadedTripDeletionState, setHasLoadedTripDeletionState] = useState(false);
  const [pendingPhotoCleanupCount, setPendingPhotoCleanupCount] = useState(0);
  const [blockedPhotoCleanupCount, setBlockedPhotoCleanupCount] = useState(0);
  const [unknownPhotoCleanupCount, setUnknownPhotoCleanupCount] = useState(0);
  const [photoCleanupLoadError, setPhotoCleanupLoadError] = useState("");
  const [isRetryingPhotoCleanup, setIsRetryingPhotoCleanup] = useState(false);
  const [pendingShrink, setPendingShrink] = useState<{
    input: TripEditorInput;
    impacts: RemovedDayImpact[];
  } | null>(null);
  const diagnosticOperationRef = useRef<string | null>(null);
  const startDiagnosticSubmit = () => {
    if (mode !== "edit" || diagnosticOperationRef.current) return diagnosticOperationRef.current;
    const operationRef = onDiagnosticSubmitStart?.() ?? null;
    diagnosticOperationRef.current = operationRef;
    if (operationRef) onDiagnosticEvent?.(operationRef, "trip_editor.submit.started", { stage: "submit", source: "trip-editor" });
    return operationRef;
  };
  const recordDiagnosticSubmit = (event: string, data: Record<string, unknown>) => {
    if (diagnosticOperationRef.current) onDiagnosticEvent?.(diagnosticOperationRef.current, event, data);
  };
  const endDiagnosticSubmit = () => {
    if (diagnosticOperationRef.current) onDiagnosticSubmitEnd?.(diagnosticOperationRef.current);
    diagnosticOperationRef.current = null;
  };
  const [shrinkConfirmationStep, setShrinkConfirmationStep] = useState<1 | 2>(1);
  const [creationMethod, setCreationMethod] = useState<"manual" | "excel">("manual");
  const [isExcelCancelHovered, setIsExcelCancelHovered] = useState(false);
  const [isExcelCancelFocused, setIsExcelCancelFocused] = useState(false);
  const isExcelCancelActive = isExcelCancelHovered || isExcelCancelFocused;
  const [excelPreview, setExcelPreview] = useState<ParsedTripExcel | null>(null);
  const [excelIssues, setExcelIssues] = useState<TripExcelValidationIssue[]>([]);
  const [excelFileName, setExcelFileName] = useState("");
  const [isParsingExcel, setIsParsingExcel] = useState(false);
  const [excelRequestId, setExcelRequestId] = useState<string | null>(null);
  const [isExcelResultUnconfirmed, setIsExcelResultUnconfirmed] = useState(false);
  const [isExcelWaitingForConfirmation, setIsExcelWaitingForConfirmation] = useState(false);
  const [canReimportExcel, setCanReimportExcel] = useState(false);
  const excelRequestFingerprintRef = useRef<string | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const excelRecoveryTimerRef = useRef<number | null>(null);
  const handleExcelCreateRef = useRef<
    (action: "create" | "lookup" | "reimport") => Promise<void>
  >(async () => undefined);

  useEffect(() => () => {
    if (excelRecoveryTimerRef.current !== null) {
      window.clearTimeout(excelRecoveryTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || mode !== "edit" || !trip || !canManageEditors) return;
    let active = true;
    void getTripDeletionTaskWithCloudSync(supabase, trip.id)
      .then((task) => {
        if (active) {
          setTripImageDeletionTask(task);
          setTripImageDeletionLoadError("");
          setHasLoadedTripDeletionState(true);
        }
      })
      .catch((error) => {
        if (active) {
          setTripImageDeletionLoadError(error instanceof Error ? error.message : "無法讀取旅程圖片清理狀態。");
          setHasLoadedTripDeletionState(false);
        }
      });
    void supabase.rpc("tc_list_pending_itinerary_image_cleanup_intents", { target_trip_id: trip.id })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setPhotoCleanupLoadError(error.message);
          return;
        }
        setPendingPhotoCleanupCount(Array.isArray(data) ? data.filter((item: { status?: string }) => item.status === "pending").length : 0);
        setBlockedPhotoCleanupCount(Array.isArray(data) ? data.filter((item: { status?: string }) => item.status === "blocked").length : 0);
        setUnknownPhotoCleanupCount(Array.isArray(data) ? data.filter((item: { status?: string }) => item.status === "unknown").length : 0);
        setPhotoCleanupLoadError("");
      });
    return () => { active = false; };
  }, [canManageEditors, isOpen, mode, supabase, trip]);

  const scheduleExcelRecoveryLookup = (
    pending: TripExcelPendingRequest,
    delay: number,
  ) => {
    if (excelRecoveryTimerRef.current !== null) {
      window.clearTimeout(excelRecoveryTimerRef.current);
    }
    setIsExcelWaitingForConfirmation(true);
    excelRecoveryTimerRef.current = window.setTimeout(() => {
      excelRecoveryTimerRef.current = null;
      void handleExcelCreateRef.current("lookup");
    }, delay);
    // Keep the timer associated with this exact request.
    excelRequestFingerprintRef.current = pending.fingerprint;
  };

  const handleExcelFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setExcelPreview(null);
    setExcelIssues([]);
    setExcelFileName(file?.name ?? "");
    setExcelRequestId(null);
    setIsExcelResultUnconfirmed(false);
    setIsExcelWaitingForConfirmation(false);
    setCanReimportExcel(false);
    excelRequestFingerprintRef.current = null;
    if (excelRecoveryTimerRef.current !== null) {
      window.clearTimeout(excelRecoveryTimerRef.current);
      excelRecoveryTimerRef.current = null;
    }
    if (!file) return;
    if (!canManageEditors || !userId) {
      setExcelIssues([{
        worksheet: "新增 TRIP",
        row: 1,
        field: "權限",
        message: "只有已登入的 Super Admin 可以使用 Excel 建立 TRIP。",
      }]);
      return;
    }
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setExcelIssues([{
        worksheet: "新增 TRIP",
        row: 1,
        field: "檔案",
        message: "請選擇 .xlsx 格式的 Excel 檔案。",
      }]);
      return;
    }

    setIsParsingExcel(true);
    try {
      const result = await parseTripExcelWorkbook(await file.arrayBuffer());
      if (result.success) {
        const selectedCurrencyCode = defaultCurrencyCode.trim();
        const selectedCurrencySymbol = defaultCurrencySymbol.trim();
        const fingerprint = await getExcelRequestFingerprint(
          result.data,
          selectedCurrencyCode,
          selectedCurrencySymbol,
        );
        const storedPending = readPendingExcelRequest();
        if (storedPending && storedPending.userId !== userId) {
          clearPendingExcelRequest(storedPending.requestId);
        } else if (
          storedPending &&
          storedPending.userId === userId &&
          storedPending.fingerprint !== fingerprint
        ) {
          setExcelIssues([{
            worksheet: "新增 TRIP",
            row: 1,
            field: "待確認請求",
            message: "目前有另一份 Excel 的建立結果尚未確認。請先選取原本的 Excel，完成確認後再匯入其他檔案。",
          }]);
          return;
        }

        const pendingRequest = getPendingExcelRequest(userId, fingerprint);
        setExcelPreview(result.data);
        excelRequestFingerprintRef.current = fingerprint;
        setExcelRequestId(pendingRequest.requestId);

        const hasStoredPending = storedPending?.userId === userId &&
          storedPending.fingerprint === fingerprint;
        if (hasStoredPending) {
          setIsExcelResultUnconfirmed(true);
          if (pendingRequest.lookupAttempted) {
            setCanReimportExcel(true);
          } else {
            scheduleExcelRecoveryLookup(
              pendingRequest,
              getTripExcelRecoveryDelay(pendingRequest),
            );
          }
        }
      } else {
        setExcelIssues(result.issues);
        if (import.meta.env.DEV && result.diagnostics.length > 0) {
          console.groupCollapsed(
            `[Trip Excel import diagnostics] ${file.name}: ${result.diagnostics.length} invalid cell(s)`,
          );
          console.table(result.diagnostics);
          console.groupEnd();
        }
      }
    } catch {
      setExcelIssues([{
        worksheet: "新增 TRIP",
        row: 1,
        field: "工作簿",
        message: "讀取檔案時發生錯誤，請確認檔案完整後再試。",
      }]);
    } finally {
      setIsParsingExcel(false);
      event.target.value = "";
    }
  };

  const handleCurrencyChange = (code: string) => {
    const selectedCurrency = CURRENCY_OPTIONS.find((item) => item.code === code);
    setCurrencyCode(code);
    setCurrencySymbol(selectedCurrency?.symbol ?? "");
    if (excelPreview) {
      void getExcelRequestFingerprint(excelPreview, code, selectedCurrency?.symbol ?? "")
        .then((fingerprint) => {
          if (!userId) return;
          const storedPending = readPendingExcelRequest();
          if (storedPending?.userId === userId && storedPending.fingerprint !== fingerprint) {
            setExcelRequestId(null);
            setFormError("目前有另一份 Excel 的建立結果尚未確認，請先完成原請求確認。");
            return;
          }
          const pendingRequest = getPendingExcelRequest(userId, fingerprint);
          excelRequestFingerprintRef.current = fingerprint;
          setExcelRequestId(pendingRequest.requestId);
          setIsExcelResultUnconfirmed(pendingRequest.resultUnconfirmedAt !== null);
          setCanReimportExcel(pendingRequest.lookupAttempted);
        })
        .catch(() => {
          setExcelRequestId(null);
          setFormError("無法建立安全的重試識別碼，請重新載入 Excel 檔案。");
        });
    }
  };

  const handleExcelCreate = async (action: "create" | "lookup" | "reimport" = "create") => {
    if (!excelPreview || !canManageEditors || !userId || isSaving) return;
    if (action === "lookup" && !excelRequestId) return;
    if (action === "create" && (isExcelWaitingForConfirmation || isExcelResultUnconfirmed)) return;

    if (action === "reimport") {
      const confirmed = window.confirm(
        "上一次建立可能已在雲端成功。重新匯入可能產生重複旅程；若出現重複，請自行檢查旅程清單並選擇、刪除多餘旅程。確定要重新匯入嗎？",
      );
      if (!confirmed) return;
      const oldPending = readPendingExcelRequest();
      if (oldPending?.userId === userId) clearPendingExcelRequest(oldPending.requestId);
      setCanReimportExcel(false);
      setIsExcelResultUnconfirmed(false);
      setIsExcelWaitingForConfirmation(false);
    }

    const selectedCurrencyCode = defaultCurrencyCode.trim();
    const selectedCurrencySymbol = defaultCurrencySymbol.trim();
    if (!selectedCurrencyCode || !selectedCurrencySymbol) {
      setFormError("目前新增 TRIP 的預設幣別設定不完整，Excel 建立已停止。");
      return;
    }

    setFormError("");
    setIsSaving(true);
    setIsExcelWaitingForConfirmation(action === "lookup");
    releaseFocusedControl();
    let pendingForRecovery: TripExcelPendingRequest | null = null;
    let lookupStarted = false;
    try {
      const fingerprint = await getExcelRequestFingerprint(
        excelPreview,
        selectedCurrencyCode,
        selectedCurrencySymbol,
      );
      const pending = action === "reimport"
        ? createInitialTripExcelPendingRequest(userId, fingerprint, crypto.randomUUID())
        : getPendingExcelRequest(userId, fingerprint);
      pendingForRecovery = pending;

      if (action === "lookup" && pending.lookupAttempted) {
        setCanReimportExcel(true);
        setIsExcelWaitingForConfirmation(false);
        return;
      }
      if (action === "lookup") {
        pending.lookupAttempted = true;
      }

      if (!writePendingExcelRequest(pending)) {
        throw new Error("無法保存待確認請求，為避免失去原 request ID，已停止送出建立請求。請確認瀏覽器儲存空間後重試。");
      }
      lookupStarted = action === "lookup";

      excelRequestFingerprintRef.current = fingerprint;
      setExcelRequestId(pending.requestId);

      await onCreateFromExcel(
        excelPreview,
        pending.requestId,
        selectedCurrencyCode,
        selectedCurrencySymbol,
        action === "lookup",
      );

      clearPendingExcelRequest(pending.requestId);
      setExcelRequestId(null);
      setExcelPreview(null);
      setIsExcelResultUnconfirmed(false);
      setIsExcelWaitingForConfirmation(false);
      setCanReimportExcel(false);
      excelRequestFingerprintRef.current = null;
    } catch (error) {
      const errorCode = error instanceof Error && "code" in error
        ? String(error.code)
        : "";
      if (errorCode === "RESULT_UNCONFIRMED" && pendingForRecovery) {
        setIsExcelResultUnconfirmed(true);
        if (action === "lookup") {
          pendingForRecovery.lookupAttempted = true;
          setCanReimportExcel(true);
          setIsExcelWaitingForConfirmation(false);
        } else {
          pendingForRecovery.resultUnconfirmedAt = Date.now();
          pendingForRecovery.lookupAttempted = false;
        }
        if (!writePendingExcelRequest(pendingForRecovery)) {
          setCanReimportExcel(false);
          setFormError("無法更新待確認紀錄，請勿重新匯入，以免產生重複旅程。請確認瀏覽器儲存空間後重新開啟原 Excel 流程。");
          if (action !== "lookup") {
            scheduleExcelRecoveryLookup(pendingForRecovery, TRIP_EXCEL_CREATE_RECOVERY_DELAY_MS);
          }
        } else if (action !== "lookup") {
          scheduleExcelRecoveryLookup(pendingForRecovery, TRIP_EXCEL_CREATE_RECOVERY_DELAY_MS);
          setFormError("");
        }
      } else if (errorCode === "REFRESH_UNCONFIRMED") {
        if (pendingForRecovery) clearPendingExcelRequest(pendingForRecovery.requestId);
        setExcelRequestId(null);
        setIsExcelResultUnconfirmed(false);
        setIsExcelWaitingForConfirmation(false);
        setCanReimportExcel(false);
        setFormError("雲端已確認建立成功，但旅程清單尚未更新。請重新整理頁面確認；不要再次匯入，以免產生重複旅程。");
      } else if (action !== "lookup") {
        if (pendingForRecovery) clearPendingExcelRequest(pendingForRecovery.requestId);
        setIsExcelResultUnconfirmed(false);
        setIsExcelWaitingForConfirmation(false);
        setCanReimportExcel(false);
        setFormError(error instanceof Error ? error.message : "Excel 建立失敗，請檢查資料後再試。");
      } else {
        setIsExcelWaitingForConfirmation(false);
        if (lookupStarted) {
          setIsExcelResultUnconfirmed(true);
          setCanReimportExcel(true);
        } else {
          setCanReimportExcel(false);
        }
        setFormError(error instanceof Error ? error.message : "第二次查詢未能確認建立結果；上一次建立仍可能成功，重新匯入前請留意重複旅程風險。");
      }
    } finally {
      setIsSaving(false);
    }
  };
  useEffect(() => {
    handleExcelCreateRef.current = handleExcelCreate;
  });

  const saveTripInput = async (input: TripEditorInput) => {
    setIsSaving(true);
    let uploadedCoverPath: string | null = null;
    try {
      const nextInput: TripEditorInput = { ...input };
      if (removeTripCoverPhoto) {
        nextInput.tripCoverPhoto = null;
      } else if (tripCoverFile && mode === "edit" && trip) {
        const uploadedCover = await uploadUserItineraryCoverPhoto(
          supabase,
          trip.id,
          "trip-cover",
          tripCoverFile,
          tripCoverCrop,
        );
        uploadedCoverPath = uploadedCover.storagePath;
        nextInput.tripCoverPhoto = uploadedCover;
      }
      await onSubmit(
        nextInput,
        mode === "create" && tripCoverFile
          ? { file: tripCoverFile, crop: tripCoverCrop }
          : undefined,
      );
      setTripCoverFile(null);
      setTripCoverSource(null);
      setRemoveTripCoverPhoto(false);
    } catch (error) {
      let cleanupWarning = "";
      if (uploadedCoverPath && mode === "edit" && trip) {
        try {
          // A rejected save may still have committed before its response was lost.
          // Read back the Trip first; only queue cleanup when it does not reference
          // this new path. ADR-007 then rechecks references before Storage removal.
          const cloudRecord = await getCloudTripRecord(supabase, trip.id);
          if (!cloudRecord) {
            cleanupWarning = "；無法回讀雲端旅程，未清理新封面以避免誤刪，請稍後重試。";
          } else if (cloudRecord.detail.content.tripCoverPhoto?.storagePath !== uploadedCoverPath) {
            await scheduleItineraryCoverDeletion(supabase, trip.id, [uploadedCoverPath]);
          }
        } catch (cleanupError) {
          console.warn("Failed to compensate an uncommitted Trip cover upload", cleanupError);
          cleanupWarning = "；新封面照片清理狀態尚未確認，請保留紀錄並稍後重試清理。";
        }
      }
      const saveError = error instanceof Error
        ? error.message
        : uploadedCoverPath || tripCoverFile || removeTripCoverPhoto
          ? "旅程封面儲存失敗，請稍後再試。"
          : "無法儲存旅程，請檢查網路連線及編輯權限後再試。";
      setFormError(saveError + cleanupWarning);
    } finally {
      setIsSaving(false);
      endDiagnosticSubmit();
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (mode === "edit") startDiagnosticSubmit();
    if (!title.trim() || !departureDate || dayCount < 1) {
      recordDiagnosticSubmit("trip_editor.submit.validation_result", { stage: "validation", valid: false, reason: "unknown" });
      endDiagnosticSubmit();
      return;
    }

    const participantRows = parseParticipantAssignments(participantAssignments);
    const nextParticipants = canManageEditors
      ? participantRows.map((row) => row.participant)
      : trip?.participants ?? [];
    if (canManageEditors && nextParticipants.length === 0) {
      const message = "請至少輸入一位參與者後再儲存。";
      setFormError(message);
      alert(message);
      return;
    }

    const invalidParticipantRows = participantRows.filter(
      (row) => !row.participant || !row.email,
    );
    const invalidParticipantEmails = participantRows.filter(
      (row) => row.email && !row.email.includes("@"),
    );
    const duplicatedParticipants = nextParticipants.filter(
      (participant, index) => nextParticipants.indexOf(participant) !== index,
    );

    if (canManageEditors && invalidParticipantRows.length > 0) {
      const message = `請用「名稱=Email」格式填寫參與者，例如 Howard=howard@example.com。格式不完整：${invalidParticipantRows.map((row) => row.raw).join("、")}。`;
      setFormError(message);
      alert(message);
      return;
    }

    if (canManageEditors && invalidParticipantEmails.length > 0) {
      const message = `以下參與者的 Email 格式不正確：${invalidParticipantEmails.map((row) => row.participant).join("、")}。`;
      setFormError(message);
      alert(message);
      return;
    }

    if (canManageEditors && duplicatedParticipants.length > 0) {
      const message = `參與者名稱不可重複：${Array.from(new Set(duplicatedParticipants)).join("、")}。`;
      setFormError(message);
      alert(message);
      return;
    }

    const participantEmailMap = canManageEditors
      ? Object.fromEntries(
          participantRows.map((row) => [row.participant, row.email]),
        )
      : trip?.participantEmailMap ?? tripDetail?.content.participantEmailMap ?? {};

    const nextEditorEmails = splitLines(editorEmailText).map((email) =>
      email.toLowerCase(),
    );
    const superAdminEmailSet = new Set(
      superAdminEmails.map((email) => email.toLowerCase()),
    );
    const duplicatedSuperAdminEmails = nextEditorEmails.filter((email) =>
      superAdminEmailSet.has(email),
    );

    if (canManageEditors && duplicatedSuperAdminEmails.length > 0) {
      const message = `以下 Email 已是 super_admin 管理員帳號，不需要加入可編輯者：${duplicatedSuperAdminEmails.join("、")}。請清除後再儲存。`;
      setFormError(message);
      alert(message);
      return;
    }

    if (mode === "edit" && diagnosticOperationRef.current) {
      onDiagnosticValidation?.(diagnosticOperationRef.current, true);
      recordDiagnosticSubmit("trip_editor.submit.validation_result", { stage: "validation", valid: true, result: "success" });
    }

    const input: TripEditorInput = {
      title,
      departureDate,
      dayCount,
      showLunarDate,
      showJapaneseWeekday,
      showMemorialCover: canConfigureMemorialCover && showMemorialCover,
      mode: tripMode,
      participants: nextParticipants,
      participantEmailMap,
      ...(canManageEditors ? { isPublic } : {}),
      editorEmails: nextEditorEmails,
      currencyCode,
      currencySymbol,
    };
    const impacts =
      mode === "edit" && tripDetail
        ? getRemovedDayImpacts(tripDetail, dayCount)
        : [];

    setFormError("");
    releaseFocusedControl();
    if (impacts.length > 0) {
      recordDiagnosticSubmit("trip_editor.submit.confirmation_required", { stage: "submit", removedDayCount: impacts.length, result: "pending" });
      setShrinkConfirmationStep(1);
      setPendingShrink({ input, impacts });
      return;
    }

    recordDiagnosticSubmit("trip_editor.submit.confirmation_result", { stage: "submit", decision: "confirmed", result: "success" });
    await saveTripInput(input);
  };

  const confirmShrink = async () => {
    if (!pendingShrink) return;

    recordDiagnosticSubmit("trip_editor.submit.confirmation_result", { stage: "submit", decision: "confirmed", result: "success" });
    await saveTripInput(pendingShrink.input);
  };

  const runTripDeletion = async (task: TripItineraryImageDeletionTask): Promise<void> => {
    if (!onDelete || !trip) return;
    if (task.status === "completed") {
      setTripImageDeletionTask(null);
      await onDelete();
      return;
    }
    if (task.status === "blocked") {
      throw new Error("清單中有圖片仍被其他旅程引用，已停止刪除；請先處理資料異常。");
    }
    if (task.status === "prepared") {
      const confirmation = await confirmTripItineraryImageDeletion(supabase, task);
      if (!confirmation.started) {
        setTripImageDeletionTask(confirmation.task);
        throw new Error("兩次確認期間圖片清單有變動。請重新核對更新後的圖片清單，再次確認。");
      }
      if (confirmation.task.status === "blocked") {
        setTripImageDeletionTask(confirmation.task);
        throw new Error("更新後的清單仍有其他旅程引用圖片，已停止刪除。");
      }
      task = confirmation.task;
      setTripImageDeletionTask(task);
    }
    if (task.status === "deleting") {
      await executeTripItineraryImageDeletion(supabase, task);
      task = await getTripItineraryImageDeletion(supabase, trip.id) ?? task;
      setTripImageDeletionTask(task);
    }
    if (task.status === "db_pending") {
      setTripImageDeletionTask(null);
      await onDelete();
      return;
    }
    if (task.status !== "completed") {
      throw new Error("旅程圖片尚未全部確認清理完成，旅程資料仍保留。");
    }
    setTripImageDeletionTask(null);
    await onDelete();
  };

  const handleDelete = async () => {
    if (
      mode !== "edit" ||
      !trip ||
      !onDelete ||
      !canManageEditors ||
      isDeleteProtected
    ) return;
    if (!hasLoadedTripDeletionState) {
      setFormError("尚未成功確認旅程刪除狀態，請重新載入後再試。");
      return;
    }

    const firstConfirm = confirm(`確定要刪除「${trip.title}」整個旅程？\n\n系統會先整理這趟旅程的景點照片與旅程封面，並顯示待清理數量；目前不會刪除任何資料。`);
    if (!firstConfirm) return;

    setIsDeleting(true);
    releaseFocusedControl();
    try {
      if (onBeforeDelete && !(await onBeforeDelete())) return;
      const task = await prepareTripDeletionWithCloudSync(supabase, trip.id);
      setTripImageDeletionTask(task);
      await requestTripDeletionConfirmation(task);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "無法準備旅程圖片清理。");
    } finally {
      setIsDeleting(false);
    }
  };

  const requestTripDeletionConfirmation = async (
    task: TripItineraryImageDeletionTask,
  ): Promise<void> => {
    if (!trip) return;
    if (task.status === "blocked") {
      setFormError("圖片清單發現其他旅程引用，已停止刪除；旅程資料未刪除。");
      return;
    }
    if (task.status !== "prepared") {
      await runTripDeletion(task);
      return;
    }
    const blockedItems = task.items.filter((item) => item.status === "blocked");
    if (blockedItems.length > 0) {
      setFormError("圖片清單發現其他旅程引用，已停止刪除；旅程資料未刪除。");
      return;
    }
    const unresolvedItems = task.items.filter((item) => item.status === "unknown");
    if (unresolvedItems.length > 0) {
      setFormError("部分圖片的刪除狀態尚未確認，需先核對 Storage 狀態。");
      return;
    }
    const imagePaths = task.items.map((item) => item.object_name);
    const summary = imagePaths.length > 0
      ? imagePaths.join("\n")
      : "這趟旅程目前沒有需要清理的景點照片或封面。";
    const secondConfirm = confirm(
      `【第二次確認】\n\n旅程：${trip.title}\n立即清理圖片：${imagePaths.length} 張\n\n${summary}\n\n確認後將立即清理以上圖片。只有全部成功後才會刪除旅程；支出憑證仍維持八天排程。此步驟開始後不可取消。`,
    );
    if (!secondConfirm) {
      await cancelPreparedTripItineraryImageDeletion(supabase, task.task_id);
      setTripImageDeletionTask(null);
      return;
    }
    await runTripDeletion(task);
  };

  const retryPendingPhotoCleanup = async (): Promise<void> => {
    if (!trip) return;
    setIsRetryingPhotoCleanup(true);
    setPhotoCleanupLoadError("");
    try {
      await retryPendingItineraryCoverDeletion(supabase, trip.id);
      const { data, error } = await supabase.rpc("tc_list_pending_itinerary_image_cleanup_intents", { target_trip_id: trip.id });
      if (error) throw error;
      setPendingPhotoCleanupCount(Array.isArray(data) ? data.filter((item: { status?: string }) => item.status === "pending").length : 0);
      setBlockedPhotoCleanupCount(Array.isArray(data) ? data.filter((item: { status?: string }) => item.status === "blocked").length : 0);
      setUnknownPhotoCleanupCount(Array.isArray(data) ? data.filter((item: { status?: string }) => item.status === "unknown").length : 0);
      if (Array.isArray(data) && data.some((item: { status?: string }) => item.status === "blocked" || item.status === "unknown")) {
        setPhotoCleanupLoadError("仍有照片因其他旅程引用而無法刪除，請先處理資料異常。");
      }
    } catch (error) {
      setPhotoCleanupLoadError(error instanceof Error ? error.message : "照片清理尚未完成。");
    } finally {
      setIsRetryingPhotoCleanup(false);
    }
  };

  const resumeTripDeletion = async (): Promise<void> => {
    if (!trip || !tripImageDeletionTask) return;
    setIsDeleting(true);
    setFormError("");
    try {
      if (tripImageDeletionTask.status === "prepared") {
        await requestTripDeletionConfirmation(tripImageDeletionTask);
      } else {
        await runTripDeletion(tripImageDeletionTask);
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "旅程圖片清理尚未完成。");
    } finally {
      setIsDeleting(false);
    }
  };

  if (!isOpen) return null;

  if (pendingShrink) {
    const originalDayCount = tripDetail?.content.days.length ?? dayCount;
    const firstDay = pendingShrink.impacts[0].day;
    const lastDay = pendingShrink.impacts[pendingShrink.impacts.length - 1].day;
    const dayRange = firstDay === lastDay
      ? `第 ${firstDay} 天`
      : `第 ${firstDay} 天至第 ${lastDay} 天`;
    const dangerLabel = firstDay === lastDay
      ? `刪除第 ${firstDay} 天並儲存`
      : `刪除第 ${firstDay} 天至第 ${lastDay} 天並儲存`;

    return (
      <div className="fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center">
        <section
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="shrink-trip-title"
          className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 flex max-h-[92vh] flex-col gap-4"
        >
          <div className="flex items-start gap-3">
            <span className="rounded-full bg-rose-100 p-2 text-rose-700">
              <AlertTriangle size={20} />
            </span>
            <div>
              <h2 id="shrink-trip-title" className="text-lg font-bold text-slate-900">
                {shrinkConfirmationStep === 1
                  ? "確認縮短行程影響"
                  : "最後確認永久刪除"}
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                {shrinkConfirmationStep === 1 ? (
                  <>
                    你正將行程從 {originalDayCount} 天改為 {pendingShrink.input.dayCount} 天。
                    請先確認下列受影響的每日行程資料。
                  </>
                ) : (
                  <>
                    儲存後，{dayRange}的行程卡片與路線資訊會永久刪除，且無法復原。
                  </>
                )}
              </p>
            </div>
          </div>

          {shrinkConfirmationStep === 1 && (
            <div className="min-h-0 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
              <ul className="space-y-2 text-sm text-slate-700">
                {pendingShrink.impacts.map((impact) => (
                  <li key={impact.day} className="rounded-lg bg-white px-3 py-2 shadow-sm">
                    <span className="font-bold">第 {impact.day} 天：</span>
                    {impact.cardCount === 0 && impact.routeCount === 0
                      ? "沒有行程卡片或路線資訊"
                      : `${impact.cardCount > 0 ? `${impact.cardCount} 張行程卡片` : "沒有行程卡片"}、${impact.routeCount > 0 ? `${impact.routeCount} 段路線資訊` : "沒有路線資訊"}`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold leading-6 text-rose-800">
            {shrinkConfirmationStep === 1
              ? "共同準備清單、共同帳本及其他資訊不受影響。"
              : `這是最後確認。${dayRange}的每日行程資料刪除後無法復原。`}
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                recordDiagnosticSubmit("trip_editor.submit.confirmation_result", { stage: "submit", decision: "cancelled", result: "cancelled" });
                endDiagnosticSubmit();
                setPendingShrink(null);
                setShrinkConfirmationStep(1);
              }}
              disabled={isSaving}
              className="rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {shrinkConfirmationStep === 1 ? "返回修改" : "取消"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (shrinkConfirmationStep === 1) {
                  setShrinkConfirmationStep(2);
                  return;
                }
                void confirmShrink();
              }}
              disabled={isSaving}
              className="rounded-lg bg-rose-700 px-4 py-3 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-60"
            >
              {isSaving
                ? "儲存中..."
                : shrinkConfirmationStep === 1
                  ? "繼續確認"
                  : dangerLabel}
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[70] bg-black/40 flex items-end sm:items-center justify-center">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 space-y-4 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            {mode === "create" ? "新增旅程" : "編輯旅程"}
          </h2>
          {!(mode === "create" && creationMethod === "excel") && (
            <button
              type="button"
              onClick={() => {
                releaseFocusedControl();
                onClose();
              }}
              disabled={isSaving}
              className="p-2 rounded-full text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="關閉"
              title="關閉"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {mode === "create" && creationMethod !== "excel" && (
          <section className="rounded-xl border border-slate-200 p-3">
            <p className="text-sm font-bold text-slate-700">建立方式</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setCreationMethod("manual");
                  setExcelPreview(null);
                  setExcelIssues([]);
                  setExcelRequestId(null);
                  setIsExcelResultUnconfirmed(false);
                  excelRequestFingerprintRef.current = null;
                }}
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800 shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-emerald-300 hover:bg-emerald-100 hover:shadow-md active:translate-y-0 active:scale-[0.97] active:shadow-inner focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 has-[+button:hover]:border-slate-200 has-[+button:hover]:bg-white has-[+button:hover]:text-slate-700 has-[+button:focus-visible]:border-slate-200 has-[+button:focus-visible]:bg-white has-[+button:focus-visible]:text-slate-700"
              >
                手動新增
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreationMethod("excel");
                  setExcelPreview(null);
                  setExcelIssues([]);
                  setExcelRequestId(null);
                  setIsExcelResultUnconfirmed(false);
                  excelRequestFingerprintRef.current = null;
                }}
                disabled={!canManageEditors}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition-all duration-150 hover:-translate-y-0.5 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800 hover:shadow-md active:translate-y-0 active:scale-[0.97] active:shadow-inner focus-visible:border-emerald-200 focus-visible:bg-emerald-50 focus-visible:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="inline-flex items-center justify-center gap-1.5">
                  <FileSpreadsheet size={16} /> Excel 建立
                </span>
              </button>
            </div>
            {!canManageEditors && (
              <p className="mt-2 text-xs text-slate-500">Excel 建立僅限 Super Admin 使用。</p>
            )}
          </section>
        )}

        {mode === "create" && creationMethod === "excel" ? (
          <section className="space-y-3">
            <div>
              <p className="text-sm font-bold text-slate-800">匯入標準 Excel 範本</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                請使用 V1 標準範本。系統先完整驗證，再顯示預覽；建立時會以單一雲端交易建立全新 TRIP。
              </p>
            </div>
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              disabled={isSaving || isParsingExcel}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-lg border px-4 py-3 text-sm font-bold shadow-sm transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${isExcelCancelActive ? "border-slate-200 bg-white text-slate-700" : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100"}`}
            >
              <FileSpreadsheet size={17} />
              {excelFileName ? "重新選擇 Excel 檔案" : "選擇 Excel 檔案"}
            </button>
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleExcelFileChange}
              disabled={isSaving || isParsingExcel}
              className="hidden"
              aria-label="選擇新增 TRIP Excel 檔案"
            />
            {excelFileName && (
              <div
                aria-live="polite"
                className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
              >
                {isParsingExcel ? (
                  <LoaderCircle size={15} className="shrink-0 animate-spin" />
                ) : excelPreview ? (
                  <CheckCircle2 size={15} className="shrink-0" />
                ) : (
                  <FileSpreadsheet size={15} className="shrink-0" />
                )}
                <span className="min-w-0 break-all">
                  {isParsingExcel
                    ? `正在驗證：${excelFileName}`
                    : excelPreview
                      ? `已選取並完成驗證：${excelFileName}`
                      : `已選取：${excelFileName}`}
                </span>
              </div>
            )}
            {excelIssues.length > 0 && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                <p className="text-sm font-bold text-rose-800">Excel 驗證失敗，尚未建立任何 TRIP。</p>
                <ul className="mt-2 space-y-1 text-xs text-rose-700">
                  {excelIssues.map((issue, index) => (
                    <li key={`${issue.worksheet}-${issue.row}-${issue.field}-${index}`}>
                      {issue.worksheet} 第 {issue.row} 列／{issue.field}：{issue.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {excelPreview && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                <p className="text-sm font-bold text-slate-900">預覽資料</p>
                <dl className="mt-2 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">TRIP 名稱</dt>
                    <dd className="font-semibold text-slate-800">{excelPreview.title}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">出發日期</dt>
                    <dd className="font-semibold text-slate-800">{excelPreview.departureDate}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">旅程天數</dt>
                    <dd className="font-semibold text-slate-800">{excelPreview.dayCount} 天</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">行程卡片</dt>
                    <dd className="font-semibold text-slate-800">{excelPreview.cardCount} 張</dd>
                  </div>
                </dl>
                <div className="mt-3 space-y-2">
                  {excelPreview.days.map((day) => {
                    const items = excelPreview.daysData[String(day)] ?? [];
                    return (
                      <div key={day} className="rounded-lg border border-slate-200 bg-white p-2.5">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-bold text-slate-800">第 {day} 天</p>
                          <span className="text-xs text-slate-500">{items.length} 張卡片</span>
                        </div>
                        {items.length > 0 ? (
                          <ul className="mt-1 space-y-1">
                            {items.map((item) => (
                              <li key={item.id} className="text-xs leading-5 text-slate-700">
                                <span className="font-semibold">{item.time}–{item.departureTime}</span>
                                {" · "}{item.title}
                                <span className="ml-1 text-slate-500">（{item.type}）</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-1 text-xs text-slate-400">此日沒有卡片，將保留為空白日。</p>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs leading-5 text-amber-900">
                  本次新 TRIP 將使用系統預設幣別：<strong>{defaultCurrencyCode}（{defaultCurrencySymbol}）</strong>。
                  此設定不會從 Excel 讀取，請留意旅程目的地所使用的幣別。
                  {isExcelWaitingForConfirmation && " 建立結果尚未確認，系統會在 30 秒後自動查詢一次，請稍候。"}
                  {canReimportExcel && " 第二次查詢後仍無法確認上一次結果。上一次建立可能已成功；重新匯入可能產生重複旅程，若發現重複，請自行檢查、選擇並刪除多餘旅程。"}
                  {isExcelResultUnconfirmed && !isExcelWaitingForConfirmation && !canReimportExcel && " 建立結果尚未確認，請勿重新匯入；請依上方提示恢復網路／登入狀態後，再開啟原 Excel 流程確認。"}
                </div>
                {formError && (
                  <div role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">
                    {formError}
                  </div>
                )}
                {canReimportExcel ? (
                  <button
                    type="button"
                    onClick={() => void handleExcelCreate("reimport")}
                    disabled={isSaving || !canManageEditors}
                    className="mt-3 w-full rounded-lg bg-amber-700 px-4 py-3 text-sm font-bold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    再次匯入（可能產生重複旅程）
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleExcelCreate("create")}
                    disabled={!excelRequestId || isSaving || !canManageEditors || isExcelResultUnconfirmed}
                    className="mt-3 w-full rounded-lg bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    {isSaving
                      ? (isExcelWaitingForConfirmation ? "正在確認建立結果，請稍候…" : "正在建立並確認雲端資料…")
                      : isExcelResultUnconfirmed ? "等待確認結果…" : "建立 TRIP"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    // Leaving the UI does not cancel an in-flight cloud request.
                    // Keep the minimal request identity in localStorage for recovery.
                    setExcelPreview(null);
                    setExcelIssues([]);
                    setExcelFileName("");
                    setExcelRequestId(null);
                    setIsExcelResultUnconfirmed(false);
                    setIsExcelWaitingForConfirmation(false);
                    setCanReimportExcel(false);
                    if (excelRecoveryTimerRef.current !== null) {
                      window.clearTimeout(excelRecoveryTimerRef.current);
                      excelRecoveryTimerRef.current = null;
                    }
                    setFormError("");
                    excelRequestFingerprintRef.current = null;
                    setCreationMethod("manual");
                  }}
                  disabled={isSaving}
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  離開匯入流程，返回建立方式
                </button>
              </div>
            )}
          </section>
        ) : historicalTripEndDate && (
          <section className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <p className="font-bold">正在編輯歷史行程</p>
            <p className="mt-1 leading-6 text-amber-800">
              本行程已於 {historicalTripEndDate} 結束。你以管理者身分編輯；儲存後會直接更新歷史資料，請確認內容正確。
            </p>
          </section>
        )}

        {mode === "create" && creationMethod === "excel" ? (
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            onMouseEnter={() => setIsExcelCancelHovered(true)}
            onMouseLeave={() => setIsExcelCancelHovered(false)}
            onFocus={() => setIsExcelCancelFocused(true)}
            onBlur={() => setIsExcelCancelFocused(false)}
            className={`w-full rounded-lg border px-4 py-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${isExcelCancelActive ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100" : "border-slate-300 bg-white text-slate-700"}`}
          >
            取消
          </button>
        ) : (
          <>
        {formError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">
            {formError}
          </div>
        )}

        <label className="block">
          <span className="text-xs font-bold text-slate-500">旅程名稱</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            required
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-bold text-slate-500">出發日期</span>
            <input
              type="date"
              value={departureDate}
              onChange={(event) => setDepartureDate(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              required
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-slate-500">天數</span>
            <input
              type="number"
              min={1}
              max={30}
              value={dayCount}
              onChange={(event) => setDayCount(Number(event.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              required
            />
          </label>
        </div>

        <details className="rounded-lg border border-slate-200 px-3 py-2.5">
          <summary className="cursor-pointer list-none text-sm font-bold text-slate-700">其他設定</summary>
          <div className="mt-3 space-y-3">
            {(mode === "create" || (mode === "edit" && trip)) && (
              <section className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-700">旅程封面</p>
                    <p className="mt-0.5 text-xs text-slate-500">選擇一張照片作為這趟旅程的封面；圖片會存放在受旅程權限保護的 Storage。</p>
                  </div>
                  <label className="shrink-0 cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
                    選擇照片
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { void handleTripCoverFileChange(event); }} className="sr-only" aria-label="選擇旅程封面照片" />
                  </label>
                </div>
                {tripCoverSource ? (
                  <div className="mt-3">
                    <CoverPhotoCropEditor source={tripCoverSource} value={tripCoverCrop} onChange={setTripCoverCrop} />
                    <button type="button" onClick={() => { setTripCoverFile(null); setTripCoverSource(null); }} className="mt-2 text-xs font-semibold text-slate-600 underline">取消選取</button>
                  </div>
                ) : mode === "edit" && tripDetail?.content.tripCoverPhoto?.storagePath && existingTripCoverUrl && !removeTripCoverPhoto ? (
                  <div className="mt-3">
                    <div className="mx-auto aspect-[9/19.5] max-h-[40dvh] w-full max-w-[min(100%,22dvh)] overflow-hidden rounded-xl bg-slate-900">
                      <img src={existingTripCoverUrl} alt="目前旅程封面" className="h-full w-full object-contain" />
                    </div>
                    <button type="button" onClick={() => setRemoveTripCoverPhoto(true)} className="mt-2 text-xs font-semibold text-rose-700 underline">移除封面</button>
                  </div>
                ) : (
                  <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-5 text-center text-sm text-emerald-900">使用品牌預設封面</p>
                )}
                {removeTripCoverPhoto && (
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                    <span>儲存後將移除目前封面。</span>
                    <button type="button" onClick={() => setRemoveTripCoverPhoto(false)} className="font-semibold underline">復原</button>
                  </div>
                )}
              </section>
            )}
            <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
          <span>
            <span className="block text-sm font-bold text-slate-700">顯示農曆日期</span>
            <span className="mt-0.5 block text-xs text-slate-500">
              開啟後會在西洋月日後顯示農曆月日。
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={showLunarDate}
            onChange={(event) => setShowLunarDate(event.target.checked)}
            className="h-5 w-9 shrink-0 accent-emerald-700"
            aria-label="顯示農曆日期"
          />
        </label>

        <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
          <span>
            <span className="block text-sm font-bold text-slate-700">顯示日本星期表示</span>
            <span className="mt-0.5 block text-xs text-slate-500">
              在每日行程日期旁顯示日本常用星期代號（日、月、火、水、木、金、土）。
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={showJapaneseWeekday}
            onChange={(event) => setShowJapaneseWeekday(event.target.checked)}
            className="h-5 w-9 shrink-0 accent-emerald-700"
            aria-label="顯示日本星期表示"
          />
        </label>

        {canConfigureMemorialCover && (
          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
            <span>
              <span className="block text-sm font-bold text-slate-700">顯示旅程紀念封面</span>
              <span className="mt-0.5 block text-xs text-slate-500">開啟後，每次啟動 PWA 首次進入這趟已結束旅程時，顯示圖片、名稱與起訖日期；不顯示倒數。</span>
            </span>
            <input type="checkbox" role="switch" checked={showMemorialCover} onChange={(event) => setShowMemorialCover(event.target.checked)} className="h-5 w-9 shrink-0 accent-emerald-700" aria-label="顯示旅程紀念封面" />
          </label>
        )}

        {canManageEditors && (
          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
            <span>
              <span className="block text-sm font-bold text-slate-700">公開行程</span>
              <span className="mt-0.5 block text-xs text-slate-500">公開後所有使用者及訪客可閱覽；不公開時僅管理員和本行程受邀編輯者可閱覽。</span>
            </span>
            <input type="checkbox" role="switch" checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} className="h-5 w-9 shrink-0 accent-emerald-700" aria-label="公開行程" />
          </label>
        )}
        <label className="block">
          <span className="text-xs font-bold text-slate-500">記帳代號設定（不授予本行程編輯權）</span>
          <div className="mt-1 text-xs leading-relaxed text-slate-400">
            <p>每行一人，例如 Howard=howard@example.com。此處只設定記帳名稱，不授予編輯權。</p>
            <details className="mt-1">
              <summary className="cursor-pointer font-semibold text-slate-500">完整說明</summary>
              <p className="mt-1">
                左側名稱顯示為記帳付款人；右側 Email 用於辨識預設登入者，記帳時仍可代其他同行者記帳。既有內容會自動帶入；若要授權編輯旅程，請將 Email 填入下方「可編輯者 Google Email」。
                {!canManageEditors && " 記帳代號設定僅限系統管理者編輯。"}
              </p>
            </details>
          </div>
          <textarea
            value={participantAssignments}
            onChange={(event) => setParticipantAssignments(event.target.value)}
            disabled={!canManageEditors}
            rows={3}
            placeholder="Howard=howard@example.com&#10;Carol=carol@example.com"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-500"
            required
          />
        </label>
        <label className="block">
          <span className="text-xs font-bold text-slate-500">可編輯者 Google Email</span>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            填入這裡的 Email，會賦予編輯旅程相關資訊以及共用帳本紀錄的權利。
          </p>
          <textarea
            value={editorEmailText}
            onChange={(event) => setEditorEmailText(event.target.value)}
            disabled={!canManageEditors}
            rows={3}
            placeholder="howard@example.com&#10;carol@example.com"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-500"
          />
        </label>
          </div>
        </details>
        <label className="block">
          <span className="text-xs font-bold text-slate-500">旅程型態</span>
          <select
            value={tripMode}
            onChange={(event) => setTripMode(event.target.value as TripMode)}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="guided">跟團</option>
            <option value="selfGuided">自助 / 自駕</option>
          </select>
        </label>

        <div className="grid grid-cols-[1fr_84px] gap-3">
          <label className="block">
            <span className="text-xs font-bold text-slate-500">預設幣別</span>
            <select
              value={currencyCode}
              onChange={(event) => handleCurrencyChange(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {CURRENCY_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-bold text-slate-500">符號</span>
            <input
              value={currencySymbol}
              onChange={(event) => setCurrencySymbol(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              required
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              releaseFocusedControl();
              onClose();
            }}
            disabled={isSaving || isDeleting}
            className="rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={isSaving || isDeleting}
            className="flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Save size={16} />
            {isSaving ? "儲存中..." : "儲存旅程"}
          </button>
        </div>

        {mode === "edit" && onDelete && canManageEditors && (
          <div className="border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={isSaving || isDeleting || isDeleteProtected}
              className="w-full rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
            >
              {isDeleting ? "刪除中..." : "刪除整個旅程"}
            </button>
            {isDeleteProtected && (
              <p className="mt-2 text-xs leading-5 text-slate-500">
                此為系統保留旅程，無法刪除；仍可編輯旅程內容。
              </p>
            )}
            {tripImageDeletionLoadError && (
              <p role="alert" className="mt-2 text-xs text-rose-700">{tripImageDeletionLoadError}</p>
            )}
            {!hasLoadedTripDeletionState && (
              <p className="mt-2 text-xs text-amber-800">正在核對旅程圖片清理狀態；核對完成前不會開始刪除。</p>
            )}
            {tripImageDeletionTask && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-bold text-amber-900">
                  {tripImageDeletionTask.status === "prepared"
                    ? "旅程圖片清單已準備，尚未開始刪除。"
                    : tripImageDeletionTask.status === "deleting"
                      ? "旅程圖片清理尚未完成。旅程資料仍保留。"
                      : tripImageDeletionTask.status === "db_pending"
                        ? "圖片已清理完成，等待完成旅程刪除。"
                        : tripImageDeletionTask.status === "blocked"
                          ? "圖片仍被其他旅程引用，已停止刪除。"
                          : "旅程圖片清理遇到資料異常，已停止。"}
                </p>
                <p className="mt-1 text-xs text-amber-800">
                  共 {tripImageDeletionTask.items.length} 張；已完成 {tripImageDeletionTask.items.filter((item) => item.status === "succeeded").length} 張。
                  {tripImageDeletionTask.items.some((item) => item.status === "unknown") && " 部分圖片結果未明，需先核對。"}
                </p>
                <button
                  type="button"
                  onClick={() => void resumeTripDeletion()}
                  disabled={isDeleting || tripImageDeletionTask.status === "blocked" || tripImageDeletionTask.status === "completed"}
                  className="mt-2 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-bold text-amber-900 disabled:opacity-60"
                >
                  {isDeleting ? "處理中..." : tripImageDeletionTask.status === "prepared" ? "再次檢視並確認圖片清單" : "繼續未完成的旅程刪除"}
                </button>
              </div>
            )}
            {(pendingPhotoCleanupCount > 0 || blockedPhotoCleanupCount > 0 || unknownPhotoCleanupCount > 0) && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                {pendingPhotoCleanupCount > 0 && <p className="text-sm font-bold text-amber-900">有 {pendingPhotoCleanupCount} 張已更換／移除的照片尚未完成清理。</p>}
                {blockedPhotoCleanupCount > 0 && <p className="mt-1 text-sm text-rose-800">有 {blockedPhotoCleanupCount} 張照片被其他旅程引用，已停止刪除。</p>}
                {unknownPhotoCleanupCount > 0 && <p className="mt-1 text-sm text-rose-800">有 {unknownPhotoCleanupCount} 張照片的刪除結果未明，需先核對 Storage 狀態；系統不會把找不到圖片直接當成成功。</p>}
                {pendingPhotoCleanupCount > 0 && (
                  <button type="button" onClick={() => void retryPendingPhotoCleanup()} disabled={isRetryingPhotoCleanup || isDeleting} className="mt-2 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-bold text-amber-900 disabled:opacity-60">
                    {isRetryingPhotoCleanup ? "清理中..." : "重試清理舊照片"}
                  </button>
                )}
              </div>
            )}
            {photoCleanupLoadError && <p role="alert" className="mt-2 text-xs text-rose-700">{photoCleanupLoadError}</p>}
            {formError && <p role="alert" className="mt-2 text-sm text-rose-700">{formError}</p>}
          </div>
        )}
          </>
        )}
      </form>
    </div>
  );
};
