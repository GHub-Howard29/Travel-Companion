import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  Eye,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Plus,
  Search,
  Settings2,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";

import type { Folder, ItineraryItem, SavedTravelEstimate, TravelMode, TripDetail } from "../types";
import type { RouteEstimateDiagnostic } from "../utils/routeEstimateDiagnosticContext";
import type { ItineraryResolutionChoice, ItinerarySyncState } from "../storage/itinerarySyncStorage";
import {
  getGoogleMapsPlaceUrl,
  handlePlaceBrowse,
  handleRouteBrowse,
} from "../utils/navigationUtils";
import {
  focusAndRevealControl,
  releaseFocusedControl,
  revealElementTopWhenViewportStable,
} from "../utils/viewportUtils";
import { trimRichText } from "../utils/richText";
import {
  buildMapionMapCodeSearchUrl,
  isManualMapCode,
  normalizeManualMapCodeInput,
  validateManualMapCode,
} from "../utils/mapCodeManual";
import {
  formatCompleteNumericTimeInput,
  isDepartureBeforeArrival,
  sortItineraryItemsByTime,
  validateItineraryTime,
  validateRequiredItineraryTimeRange,
  type RequiredItineraryTimeError,
} from "../utils/itineraryTime";
import {
  formatTravelDistance,
  formatTravelDuration,
  getPlaceKey,
  getTravelSegmentsNeedingEstimate,
  getTravelSegmentsAfterDeletion,
  getPreferredTravelMode,
  getSavedTravelEstimate,
  getTravelModeLabel,
  getTravelNodeIndexes,
  getTravelTimeWarning,
  withTravelModePreference,
  hasDistinctConfirmedPlaces,
  isConfirmedPlace,
  isFlightConnection,
  isIncludedInTravelCalculation,
} from "../utils/itineraryTravel";
import {
  adjustTimePreviewArrival,
  calculateTimeAdjustment,
  materializeTimeAdjustmentEstimates,
  type TimeAdjustmentResult,
} from "../utils/itineraryTimeAdjustment";
import { getItineraryDayDate, getJapaneseWeekdayLabel, getLunarDateLabel } from "../utils/itineraryDate";
import { getGregorianWeekdayLabel } from "../utils/itineraryWeekday";
import { refreshItineraryRoutes } from "../utils/itineraryRouteRefresh";
import { getItineraryDayButtonClasses } from "../utils/itineraryDayStyle";
import {
  copyItineraryItemToDays,
  createItineraryItemId,
  ensureItineraryDaysDataIds,
  invalidateChangedTravelDestinations,
  moveItineraryItem,
  reorderItineraryItems,
} from "../utils/itineraryOrder";
import {
  getConfirmedPlace,
  getConfirmedPlaceCoordinates,
  getRouteEstimate,
  RouteFunctionInvokeError,
  searchPlaceCandidates,
  getPlaceCandidatePhotos,
  getCommonsEligibleCategoryPhotoBatch,
  getCommonsPhotoCategories,
  searchCommonsEligiblePhotoBatch,
  type CommonsPhotoCategory,
  type CommonsPhotoCandidate,
  type PlaceCandidate,
  type PlaceCandidatePhoto,
} from "../services/travelRouteService";
import {
  scheduleItineraryCoverDeletion,
  uploadItineraryCoverPhoto,
  uploadUserItineraryCardPhoto,
  MAX_USER_COVER_SOURCE_BYTES,
} from "../services/itineraryCoverPhotoService";
import { ITINERARY_COVER_BUCKET } from "../constants/appConstants";
import { ITINERARY_COVER_CACHE_NAME } from "../services/itineraryCoverOfflineCache";
import { getWeatherDescription, getWeatherReminders, getWeatherTimezoneLabel, getWeathernewsForecastUrl, isLongRangeForecast, loadWeatherForecastCache, requestTripWeather, storeWeatherForecastResults, type WeatherForecastItem } from "../services/weatherForecastService";
import { disableWeatherForMatchingTargets } from "../services/itinerarySync";
import {
  requestMapCodeForCard,
  updateCardMapCodeInLatestTrip,
  markMapCodeRejectedInLatestTrip,
} from "../utils/mapCodeConversion";
import {
  createRouteDiagnosticTraceId,
  createRouteDiagnosticOperationRef,
  getRouteDiagnosticCardRef,
  getRouteDiagnosticPlaceRef,
  getRouteDiagnosticEstimateRef,
  getRouteDiagnosticTargetRef,
  getRouteDiagnosticTripRef,
  isRouteDiagnosticsActive,
  recordDiagnosticEvent,
  recordRouteDiagnosticEvent,
} from "../utils/temporaryRouteDiagnostics";
import { getItineraryCoverPaths } from "../utils/itineraryCoverPhoto";
import { getTransitEstimateFailureMessage } from "../utils/routeEstimateFailure";
import { RichTextColorEditor } from "./RichTextColorEditor";
import { RichTextDisplay } from "./RichTextDisplay";
import { MaterialTravelModeIcon } from "./MaterialTravelModeIcon";
import { SortableCard } from "./SortableCard";
import { ItineraryCardPhotoCropEditor } from "./ItineraryCardPhotoCropEditor";
import { CoverPhotoViewer, type CoverPhotoViewerData } from "./CoverPhotoViewer";
import {
  DEFAULT_ITINERARY_COVER_CROP,
  type ItineraryCoverCropTransform,
} from "../utils/itineraryCoverCrop";


type CommonsPageStatus = "empty-first-page" | "duplicate-page" | "available-complete";

type CoverPhotoSourceChoice = "wikimedia-commons" | "user-upload";

interface UserCoverSelection {
  file: File;
  objectUrl: string;
  width: number;
  height: number;
}

interface ItineraryPageProps {
  recoveryError?: string | null;
  itinerarySyncState?: ItinerarySyncState | null;
  onItineraryResolutionChoice?: (choice: ItineraryResolutionChoice) => void;
  onApplyItineraryResolution?: () => Promise<boolean>;
  supabase: SupabaseClient;
  trip: TripDetail;
  activeDay: number;
  hasEditPermission: boolean;
  isSignedIn: boolean;
  isHistoricalTripReadOnly: boolean;
  isOnline: boolean;
  isMapCodeEligible: boolean;
  isSuperAdmin: boolean;
  onActiveDayChange: (day: number) => void;
  onSaveTripDetail: (
    trip: TripDetail,
    editBaseDaysData?: Record<string, ItineraryItem[]>,
    saveOptions?: {
      mutateLatestTrip?: (latestTrip: TripDetail) => Record<string, ItineraryItem[]> | null;
      routeEstimateDiagnostic?: RouteEstimateDiagnostic;
      routeEstimateDiagnostics?: RouteEstimateDiagnostic[];
      operationRef?: string | null;
      recalculateRouteSegments?: (daysData: Record<string, ItineraryItem[]>) => Promise<{
        daysData: Record<string, ItineraryItem[]>;
        routeEstimateDiagnostics: RouteEstimateDiagnostic[];
      }>;
    },
  ) => Promise<{ localSaved: boolean; cloudSynced: boolean }>;
  onWaitForPendingSaves: () => Promise<void>;
  otherInfoFolders: Folder[];
  onOpenOtherInfoFolder: (folderId: string) => void;
  onManageModeChange?: (isManaging: boolean) => void;
  onRegisterIdentityLeave?: (handler: (() => Promise<void>) | null) => void;
}

const ITINERARY_CONFLICT_FIELD_LABELS: Record<string, string> = {
  time: "到達／離開時間",
  title: "行程名稱",
  type: "類型",
  desc: "說明",
  location: "地點文字",
  place: "地圖地點",
  mapCode: "MapCode 欄位",
  weather: "天氣顯示",
  travelKind: "交通類型",
  travelMode: "交通模式／計算設定",
  otherInfoFolder: "其他資訊分類",
  coverPhoto: "封面照片",
  travelEstimate: "交通估算",
  "duplicate-create": "同一張卡片在兩端同時建立",
  deletion: "刪除與修改",
  dayKey: "跨日搬移",
  order: "當日排序",
  id: "卡片識別碼",
};

const getConflictKindLabel = (kind: string): string => ({
  field: "欄位衝突",
  "delete-edit": "刪除／修改衝突",
  move: "跨日搬移衝突",
  order: "排序衝突",
  "legacy-id": "缺少卡片識別碼",
  "duplicate-id": "卡片識別碼重複",
}[kind] ?? "資料衝突");

const ITINERARY_CONFLICT_FIELD_GROUPS = [
  { key: "time", label: "到達／離開時間" },
  { key: "title", label: "行程名稱" },
  { key: "type", label: "類型" },
  { key: "desc", label: "說明" },
  { key: "location", label: "地點文字" },
  { key: "place", label: "地圖地點" },
  { key: "mapCode", label: "MapCode" },
  { key: "weather", label: "天氣顯示" },
  { key: "travelKind", label: "交通類型" },
  { key: "travelMode", label: "交通模式／計算設定" },
  { key: "otherInfoFolder", label: "其他資訊分類" },
  { key: "coverPhoto", label: "封面照片" },
  { key: "travelEstimate", label: "交通估算" },
] as const;

const ITINERARY_TYPE_OPTIONS = [
  { type: "交通", typeColor: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { type: "住宿", typeColor: "bg-amber-50 text-amber-700 border-amber-200" },
  { type: "景點", typeColor: "bg-purple-50 text-purple-700 border-purple-200" },
  { type: "餐飲", typeColor: "bg-blue-50 text-blue-700 border-blue-200" },
  { type: "自駕", typeColor: "bg-orange-50 text-orange-700 border-orange-200" },
  { type: "其他", typeColor: "bg-slate-50 text-slate-700 border-slate-200" },
];

const renderConflictCardValue = (card: ItineraryItem | null | undefined): ReactNode => {
  if (!card) return <span className="text-slate-400">此版本已刪除此卡片</span>;
  return (
    <div className="space-y-1 text-xs text-slate-700">
      <p className="font-bold">{card.title || "未命名活動"}</p>
      <p>時間：{card.time || "—"}{card.departureTime ? ` – ${card.departureTime}` : ""}</p>
      <p>類型：{card.type || "—"}</p>
      <p>地點：{card.location || "—"}</p>
      {card.desc && <p className="whitespace-pre-wrap break-words">{card.desc}</p>}
    </div>
  );
};

const ItineraryConflictPanel = ({
  state,
  isOnline,
  canResolve,
  onChoice,
  onApply,
}: {
  state: ItinerarySyncState;
  isOnline: boolean;
  canResolve: boolean;
  onChoice?: (choice: ItineraryResolutionChoice) => void;
  onApply?: () => Promise<boolean>;
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const choices = state.resolutionChoices ?? [];
  const conflicts = state.conflicts ?? [];
  const unresolvedCount = conflicts.filter((conflict) =>
    conflict.kind === "legacy-id" || conflict.kind === "duplicate-id" ||
    !choices.some((choice) => choice.conflictId === conflict.id),
  ).length;
  const choiceFor = (conflictId: string) => choices.find((choice) => choice.conflictId === conflictId);
  const updateChoice = (choice: ItineraryResolutionChoice) => {
    setApplyError(null);
    onChoice?.(choice);
  };
  const apply = async () => {
    if (!onApply || isApplying || unresolvedCount > 0 || !isOnline || !canResolve) return;
    setIsApplying(true);
    setApplyError(null);
    try {
      const applied = await onApply();
      if (!applied) setApplyError("尚未確認雲端保存；所有衝突選擇仍保留，請重新連線後再試。");
    } catch (error) {
      setApplyError(error instanceof Error ? error.message : "衝突處理尚未完成；選擇與本機資料仍保留。");
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-bold">有 {conflicts.length} 筆行程衝突需要確認</p>
          <p className="mt-0.5 text-xs">尚有 {unresolvedCount} 筆未選擇處理方式；未完成前會保留本機資料。</p>
        </div>
        <button type="button" onClick={() => setIsExpanded((value) => !value)} aria-expanded={isExpanded} className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100">
          {isExpanded ? "收合衝突" : "檢視衝突"}
        </button>
      </div>
      {!isOnline && <p className="text-xs font-semibold text-amber-900" role="status">離線中；選擇只會保存在本機，標記為「待上線套用」，不會顯示已同步。</p>}
      {state.lastError && <p className="text-xs text-rose-800" role="alert">{state.lastError}</p>}
      {isExpanded && (
        <div className="space-y-3 border-t border-amber-200 pt-3">
          {conflicts.map((conflict) => {
            const selected = choiceFor(conflict.id);
            const cardTitle = conflict.localCard?.title ?? conflict.cloudCard?.title ?? conflict.baseCard?.title;
            const fieldGroups = conflict.kind === "field"
              ? ITINERARY_CONFLICT_FIELD_GROUPS.filter((field) => conflict.fields.includes(field.key))
              : [];
            const selectedFields = selected?.kind === "fields" ? selected.fields : {};
            const isStructural = conflict.kind === "legacy-id" || conflict.kind === "duplicate-id";
            const selectedForConflict = isStructural
              ? false
              : selected?.kind === "fields"
                ? fieldGroups.length > 0 && fieldGroups.every((field) => selected.fields[field.key] === "local" || selected.fields[field.key] === "cloud")
                : conflict.kind === "order"
                  ? selected?.kind === "order"
                  : Boolean(selected && (selected.kind === "local" || selected.kind === "cloud"));
            return (
              <article key={conflict.id} className="rounded-lg border border-amber-200 bg-white p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{cardTitle || (conflict.kind === "order" ? `第 ${conflict.dayKey ?? "?"} 天` : "無法識別的行程卡片")}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{conflict.dayKey ? `第 ${conflict.dayKey} 天 · ` : ""}{getConflictKindLabel(conflict.kind)} · {conflict.fields.map((field) => ITINERARY_CONFLICT_FIELD_LABELS[field] ?? field).join("、")}</p>
                  </div>
                  <span className="text-xs font-semibold text-amber-800">{selectedForConflict ? (!isOnline ? "待上線套用" : "已選擇，待套用") : "待處理"}</span>
                </div>
                {conflict.kind === "order" ? (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <button type="button" disabled={!canResolve || !onChoice} onClick={() => updateChoice({ conflictId: conflict.id, kind: "order", order: "local" })} className={`rounded-lg border px-3 py-2 text-xs font-bold ${selected?.kind === "order" && selected.order === "local" ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700"}`}>採用本機排序</button>
                    <button type="button" disabled={!canResolve || !onChoice} onClick={() => updateChoice({ conflictId: conflict.id, kind: "order", order: "cloud" })} className={`rounded-lg border px-3 py-2 text-xs font-bold ${selected?.kind === "order" && selected.order === "cloud" ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700"}`}>採用雲端排序</button>
                  </div>
                ) : isStructural ? (
                  <p className="mt-3 text-xs text-rose-800">此資料缺少可靠的卡片識別碼，系統不會猜測配對或自動覆寫。需先修復識別資料，才能安全處理。</p>
                ) : conflict.kind === "delete-edit" ? (
                  <>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-emerald-100 bg-emerald-50/50 p-2"><p className="mb-1 text-xs font-bold text-emerald-900">本機版本（第 {conflict.localDayKey ?? "—"} 天）</p>{renderConflictCardValue(conflict.localCard)}</div>
                      <div className="rounded-lg border border-sky-100 bg-sky-50/50 p-2"><p className="mb-1 text-xs font-bold text-sky-900">雲端版本（第 {conflict.cloudDayKey ?? "—"} 天）</p>{renderConflictCardValue(conflict.cloudCard)}</div>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <button type="button" disabled={!canResolve || !onChoice} onClick={() => updateChoice({ conflictId: conflict.id, kind: "local" })} className={`rounded-lg border px-3 py-2 text-xs font-bold ${selected?.kind === "local" ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700"}`}>{conflict.localCard ? "保留本機修改版本" : "保留本機刪除"}</button>
                      <button type="button" disabled={!canResolve || !onChoice} onClick={() => updateChoice({ conflictId: conflict.id, kind: "cloud" })} className={`rounded-lg border px-3 py-2 text-xs font-bold ${selected?.kind === "cloud" ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700"}`}>{conflict.cloudCard ? "採用雲端修改版本" : "採用雲端刪除"}</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-emerald-100 bg-emerald-50/50 p-2"><p className="mb-1 text-xs font-bold text-emerald-900">本機版本（第 {conflict.localDayKey ?? "—"} 天）</p>{renderConflictCardValue(conflict.localCard)}</div>
                      <div className="rounded-lg border border-sky-100 bg-sky-50/50 p-2"><p className="mb-1 text-xs font-bold text-sky-900">雲端版本（第 {conflict.cloudDayKey ?? "—"} 天）</p>{renderConflictCardValue(conflict.cloudCard)}</div>
                    </div>
                    {conflict.fields.includes("duplicate-create") && <p className="mt-2 text-xs text-amber-800">同一識別碼在本機與雲端各自建立；請選擇要保留的完整版本，不會自動合併。</p>}
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <button type="button" disabled={!canResolve || !onChoice} onClick={() => updateChoice({ conflictId: conflict.id, kind: "local" })} className={`rounded-lg border px-3 py-2 text-xs font-bold ${selected?.kind === "local" ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700"}`}>保留本機版本</button>
                      <button type="button" disabled={!canResolve || !onChoice} onClick={() => updateChoice({ conflictId: conflict.id, kind: "cloud" })} className={`rounded-lg border px-3 py-2 text-xs font-bold ${selected?.kind === "cloud" ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700"}`}>採用雲端版本</button>
                    </div>
                    {fieldGroups.length > 0 && conflict.localCard && conflict.cloudCard && (
                      <div className="mt-3 rounded-lg bg-slate-50 p-2">
                        <p className="mb-2 text-xs font-bold text-slate-700">逐欄選擇</p>
                        {fieldGroups.map((field) => (
                          <div key={field.key} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 py-2 first:border-0">
                            <span className="text-xs font-semibold text-slate-700">{field.label}</span>
                            <div className="flex gap-3 text-xs">
                              <label className="inline-flex items-center gap-1"><input type="radio" name={`resolution-${conflict.id}-${field.key}`} checked={selectedFields[field.key] === "local"} disabled={!canResolve || !onChoice} onChange={() => updateChoice({ conflictId: conflict.id, kind: "fields", fields: { ...selectedFields, [field.key]: "local" } })} />本機</label>
                              <label className="inline-flex items-center gap-1"><input type="radio" name={`resolution-${conflict.id}-${field.key}`} checked={selectedFields[field.key] === "cloud"} disabled={!canResolve || !onChoice} onChange={() => updateChoice({ conflictId: conflict.id, kind: "fields", fields: { ...selectedFields, [field.key]: "cloud" } })} />雲端</label>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 pt-3">
            <span className="text-xs text-slate-600">{unresolvedCount === 0 ? (!isOnline ? "全部已選擇；上線後仍須重新核對雲端版本" : "全部已選擇；套用前會再次確認最新雲端版本") : `尚有 ${unresolvedCount} 筆衝突未選擇`}</span>
            <button type="button" onClick={() => void apply()} disabled={!canResolve || !isOnline || isApplying || unresolvedCount > 0 || !onApply} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{isApplying ? "正在確認並套用…" : "確認並套用選擇"}</button>
          </div>
          {applyError && <p className="text-xs text-rose-800" role="alert">{applyError}</p>}
        </div>
      )}
    </div>
  );
};

const createEmptyItineraryDraft = (): ItineraryItem => ({
  time: "",
  departureTime: "",
  title: "",
  type: "景點",
  typeColor: "bg-purple-50 text-purple-700 border-purple-200",
  desc: "",
  location: "",
});

const CollapsibleItineraryDescription = ({
  value,
  actions,
}: {
  value?: string;
  actions?: ReactNode;
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const content = contentRef.current;
    if (!content || !value || isExpanded) return;

    let disposed = false;
    const measure = () => {
      if (disposed) return;
      setIsOverflowing(content.scrollHeight > content.clientHeight + 1);
    };
    const frame = window.requestAnimationFrame(() => {
      measure();
      window.requestAnimationFrame(measure);
    });
    const timer = window.setTimeout(measure, 150);
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    void document.fonts?.ready.then(measure);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [isExpanded, value]);

  return (
    <>
      {value && (
        <div
          ref={contentRef}
          className={`whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600 ${isExpanded ? "" : "line-clamp-3"}`}
        >
          <RichTextDisplay value={value} />
        </div>
      )}
      {isOverflowing && (
        <div className="mt-1 flex min-h-8 items-center">
          <button
            type="button"
            onClick={() => setIsExpanded((expanded) => !expanded)}
            aria-expanded={isExpanded}
            className="inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {isExpanded ? "收合" : "展開"}
          </button>
        </div>
      )}
      {actions && (
        <div className="mt-2 flex min-h-8 flex-wrap items-center border-t border-slate-100 pt-2">
          <div className="w-full flex min-h-8 flex-wrap items-center justify-between gap-2">{actions}</div>
        </div>
      )}
    </>
  );
};

export const ItineraryPage = ({
  recoveryError,
  itinerarySyncState,
  onItineraryResolutionChoice,
  onApplyItineraryResolution,
  supabase,
  trip,
  activeDay,
  hasEditPermission,
  isSignedIn,
  isSuperAdmin,
  isHistoricalTripReadOnly,
  isOnline,
  isMapCodeEligible,
  onActiveDayChange,
  onSaveTripDetail,
  onWaitForPendingSaves,
  otherInfoFolders,
  onOpenOtherInfoFolder,
  onManageModeChange,
  onRegisterIdentityLeave,
}: ItineraryPageProps) => {
  const [isManageMode, setIsManageMode] = useState(false);
  const [isOrderMode, setIsOrderMode] = useState(false);
  const [orderOriginal, setOrderOriginal] = useState<ItineraryItem[]>([]);
  const [orderDraft, setOrderDraft] = useState<ItineraryItem[]>([]);
  const [isOrderSaving, setIsOrderSaving] = useState(false);
  const [orderSaveError, setOrderSaveError] = useState<string | null>(null);
  const [showOrderSaved, setShowOrderSaved] = useState(false);
  const [copySource, setCopySource] = useState<ItineraryItem | null>(null);
  const [copyTargetDays, setCopyTargetDays] = useState<number[]>([]);
  const [copyArrivalTime, setCopyArrivalTime] = useState("");
  const [copyDepartureTime, setCopyDepartureTime] = useState("");
  const [copyTimeAlertErrors, setCopyTimeAlertErrors] = useState<string[] | null>(null);
  const [isCopySaving, setIsCopySaving] = useState(false);
  const [copySaveError, setCopySaveError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState<string | null>(null);
  const [isTimeAdjustmentMode, setIsTimeAdjustmentMode] = useState(false);
  const [timeAdjustmentStartIndex, setTimeAdjustmentStartIndex] = useState<number | null>(null);
  const [timeAdjustmentArrival, setTimeAdjustmentArrival] = useState("");
  const [timeAdjustmentDeparture, setTimeAdjustmentDeparture] = useState("");
  const [timeAdjustmentResult, setTimeAdjustmentResult] = useState<TimeAdjustmentResult | null>(null);
  const [timeAdjustmentSourceItems, setTimeAdjustmentSourceItems] = useState<ItineraryItem[]>([]);
  const timeAdjustmentRequestIdRef = useRef(0);
  const [acceptedTimeAdjustmentValues, setAcceptedTimeAdjustmentValues] = useState<Map<string, { time: string; departureTime: string }>>(new Map());
  const [manualTimeAdjustmentValues, setManualTimeAdjustmentValues] = useState<Map<string, { time: string; departureTime: string }>>(new Map());
  const [manualTimeAdjustmentIndex, setManualTimeAdjustmentIndex] = useState<number | null>(null);
  const [manualTimeAdjustmentArrival, setManualTimeAdjustmentArrival] = useState("");
  const [isTimeAdjustmentLoading, setIsTimeAdjustmentLoading] = useState(false);
  const [isTimeAdjustmentSaving, setIsTimeAdjustmentSaving] = useState(false);
  const [timeAdjustmentSaveError, setTimeAdjustmentSaveError] = useState<string | null>(null);
  const [timeAdjustmentSaveNotice, setTimeAdjustmentSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    onManageModeChange?.(isManageMode || isTimeAdjustmentMode || isOrderMode || Boolean(copySource));
    return () => onManageModeChange?.(false);
  }, [copySource, isManageMode, isOrderMode, isTimeAdjustmentMode, onManageModeChange]);

  useEffect(() => {
    const closeWeatherDisclosures = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      document.querySelectorAll<HTMLDetailsElement>(
        "details[data-weather-source-disclosure][open], details[data-weather-status-disclosure][open]",
      ).forEach((details) => {
        if (!details.contains(event.target as Node)) details.open = false;
      });
    };
    document.addEventListener("pointerdown", closeWeatherDisclosures);
    return () => document.removeEventListener("pointerdown", closeWeatherDisclosures);
  }, []);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editLeases, setEditLeases] = useState<Record<string, { ownerUserId: string; ownerClientId: string; expiresAt: string }>>({});
  const [editLeaseScope, setEditLeaseScope] = useState<string | null>(null);
  const [editLeaseStatus, setEditLeaseStatus] = useState<"disabled" | "loading" | "ready" | "error">("loading");
  const [editLeaseError, setEditLeaseError] = useState<string | null>(null);
  const [editClaimError, setEditClaimError] = useState<string | null>(null);
  const [isClaimingEdit, setIsClaimingEdit] = useState(false);
  const [claimingCardId, setClaimingCardId] = useState<string | null>(null);
  const [hasValidEditingLease, setHasValidEditingLease] = useState(false);
  const [editLeaseClientId, setEditLeaseClientId] = useState<string | null>(null);
  const editLeaseClientRef = useRef<string | null>(null);
  const editLeaseApiRef = useRef<null | typeof import("../services/itineraryCardEditLeaseService")>(null);
  const editLeaseRefreshRef = useRef<(() => Promise<void>) | null>(null);
  const releaseEditingLeaseRef = useRef<(() => Promise<boolean>) | null>(null);
  const editingLeaseCardIdRef = useRef<string | null>(null);
  const editLeaseHeartbeatRef = useRef<number | null>(null);
  const editLeaseVisibilityCleanupRef = useRef<(() => void) | null>(null);
  const managedLeaseHeartbeatRef = useRef<number | null>(null);
  const managedLeaseTripIdRef = useRef<string | null>(null);
  const managedLeaseApiRef = useRef<null | typeof import("../services/itineraryCardEditLeaseService")>(null);
  const [hasManagedTripLease, setHasManagedTripLease] = useState(false);
  const [isClaimingManagedLease, setIsClaimingManagedLease] = useState(false);
  const mapCodeUiScope = `${trip.id}:${isMapCodeEligible ? "enabled" : "disabled"}`;
  const [mapCodeUiState, setMapCodeUiState] = useState<{ scope: string; values: Record<string, "pending" | "failed" | "setup-required" | "rejected" | "coordinates-missing"> }>(() => ({
    scope: mapCodeUiScope,
    values: {},
  }));
  const [isMapCodeSetupChecking, setIsMapCodeSetupChecking] = useState(false);
  const [mapCodeSetupCheckMessage, setMapCodeSetupCheckMessage] = useState<string | null>(null);
  const [persistedMapCodeState, setPersistedMapCodeState] = useState<{
    scope: string;
    values: Record<string, { placeId: string; value: string }>;
  }>(() => ({
    scope: mapCodeUiScope,
    values: {},
  }));
  const mapCodeUiStateByCardId = mapCodeUiState.scope === mapCodeUiScope ? mapCodeUiState.values : {};
  const persistedMapCodeByCardId = persistedMapCodeState.scope === mapCodeUiScope ? persistedMapCodeState.values : {};
  const mapCodeRequestIdsRef = useRef(new Map<string, string>());
  const [draft, setDraft] = useState<ItineraryItem>(createEmptyItineraryDraft);
  const createFormRef = useRef<HTMLDivElement | null>(null);
  const mapCodeEligibleRef = useRef(isMapCodeEligible);
  const tripRef = useRef(trip);
  const mapCodeRequestScopeRef = useRef(mapCodeUiScope);
  useLayoutEffect(() => {
    mapCodeEligibleRef.current = isMapCodeEligible;
    tripRef.current = trip;
    if (mapCodeRequestScopeRef.current !== mapCodeUiScope) {
      mapCodeRequestIdsRef.current.clear();
      mapCodeRequestScopeRef.current = mapCodeUiScope;
    }
  }, [trip, isMapCodeEligible, mapCodeUiScope]);

  const canUseEditLeases = isSignedIn && hasEditPermission && !isHistoricalTripReadOnly && isOnline;
  const isMobileEnvironment = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const sendMapCodeConversionRequest = useCallback(async (input: {
    requestId: string;
    latitude: number;
    longitude: number;
  }): Promise<{ requestId: string; latitude: number; longitude: number; mapcode: string }> => {
    const extensionRuntime = (globalThis as typeof globalThis & {
      chrome?: {
        runtime?: {
          sendMessage?: (
            extensionId: string,
            message: unknown,
            callback: (response?: unknown) => void,
          ) => void;
          lastError?: { message?: string };
        };
      };
    }).chrome?.runtime;

    const extensionId = import.meta.env.VITE_MAPCODE_EXTENSION_ID;
    if (!extensionId) {
      throw new Error("MapCode 安裝尚未就緒：此 PWA 版本尚未設定專用 Extension ID，請先完成 Extension 整合設定。");
    }
    if (!extensionRuntime?.sendMessage) {
      throw new Error("此裝置尚未安裝或啟用 Travel-Companion MapCode Extension。");
    }

    return new Promise((resolve, reject) => {
      extensionRuntime.sendMessage!(
        extensionId,
        { type: "mapcode:convert", ...input },
        response => {
          const runtimeError = extensionRuntime.lastError;
          if (runtimeError) {
            reject(new Error(runtimeError.message || "MapCode Extension 無法連線。"));
            return;
          }
          if (!response || typeof response !== "object") {
            reject(new Error("MapCode Extension 沒有回傳有效結果。"));
            return;
          }
          const result = response as Record<string, unknown>;
          if (result.type === "error") {
            const error = new Error(typeof result.message === "string" ? result.message : "MapCode 轉換失敗。");
            (error as Error & { code?: string }).code = typeof result.code === "string" ? result.code : undefined;
            reject(error);
            return;
          }
          if (result.requestId !== input.requestId ||
              typeof result.latitude !== "number" ||
              typeof result.longitude !== "number" ||
              typeof result.mapcode !== "string") {
            reject(new Error("MapCode Extension 回傳資料不完整或 requestId 不符。"));
            return;
          }
          resolve({
            requestId: result.requestId,
            latitude: result.latitude,
            longitude: result.longitude,
            mapcode: result.mapcode,
          });
        },
      );
    });
  }, []);

  const checkMapCodeInstallation = useCallback(async () => {
    const extensionRuntime = (globalThis as typeof globalThis & {
      chrome?: {
        runtime?: {
          sendMessage?: (
            extensionId: string,
            message: unknown,
            callback: (response?: unknown) => void,
          ) => void;
          lastError?: { message?: string };
        };
      };
    }).chrome?.runtime;
    const extensionId = import.meta.env.VITE_MAPCODE_EXTENSION_ID;
    if (!extensionId) {
      throw new Error("此 PWA 尚未設定 MapCode Extension ID。");
    }
    if (!extensionRuntime?.sendMessage) {
      throw new Error("Chrome Extension API 不可用，請確認使用 Chrome 並啟用擴充功能。");
    }

    const response = await new Promise<unknown>((resolve, reject) => {
      extensionRuntime.sendMessage!(extensionId, { type: "mapcode:health-check" }, result => {
        const runtimeError = extensionRuntime.lastError;
        if (runtimeError) {
          reject(new Error(runtimeError.message || "無法連線至 MapCode Extension。"));
          return;
        }
        resolve(result);
      });
    });
    if (!response || typeof response !== "object" ||
        (response as Record<string, unknown>).type !== "health:ok") {
      const result = response && typeof response === "object" ? response as Record<string, unknown> : {};
      throw new Error(typeof result.message === "string" ? result.message : "Native Messaging Host 未回應健康檢查。");
    }
  }, []);

  const runMapCodeConversionForSavedCard = useCallback(async (card: ItineraryItem) => {
    const cardId = card.id;
    const placeId = card.place?.placeId;
    if (!mapCodeEligibleRef.current || !cardId || !placeId || isManualMapCode(card)) return;
    const initialTrip = tripRef.current;
    const initialCard = Object.values(initialTrip.content.daysData)
      .flatMap(items => Array.isArray(items) ? items : [])
      .find(item => item.id === cardId);
    if (!initialCard || initialCard.place?.placeId !== placeId || isManualMapCode(initialCard) || initialCard.mapCodeStatus === "rejected") return;

    const requestId = crypto.randomUUID();
    mapCodeRequestIdsRef.current.set(cardId, requestId);
    setMapCodeUiState(current => ({
      scope: mapCodeUiScope,
      values: { ...(current.scope === mapCodeUiScope ? current.values : {}), [cardId]: "pending" },
    }));
    setPersistedMapCodeState(current => current.scope === mapCodeUiScope
      ? current
      : { scope: mapCodeUiScope, values: {} });

    try {
      const converted = await requestMapCodeForCard(
        initialCard,
        requestId,
        sendMapCodeConversionRequest,
      );
      if (mapCodeRequestIdsRef.current.get(cardId) !== requestId ||
          tripRef.current.id !== initialTrip.id) return;

      const currentTrip = tripRef.current;
      const currentCard = Object.values(currentTrip.content.daysData)
        .flatMap(items => Array.isArray(items) ? items : [])
        .find(item => item.id === cardId);
      if (!currentCard || currentCard.place?.placeId !== placeId ||
          currentCard.place?.latitude !== converted.coordinates.latitude ||
          currentCard.place?.longitude !== converted.coordinates.longitude) return;

      let mapCodeAppliedToLatestTrip = false;
      const writeResult = await onSaveTripDetail(
        currentTrip,
        currentTrip.content.daysData,
        {
          mutateLatestTrip: latestTrip => {
            const nextDaysData = updateCardMapCodeInLatestTrip(
              latestTrip,
              converted,
            );
            mapCodeAppliedToLatestTrip = nextDaysData !== null;
            return nextDaysData;
          },
        },
      );
      if (!writeResult.localSaved || !mapCodeAppliedToLatestTrip) {
        throw new Error("MapCode 已取得，但最新卡片／座標未符合回寫條件，沒有顯示未保存的碼值。");
      }
      setPersistedMapCodeState(current => ({
        scope: mapCodeUiScope,
        values: {
          ...(current.scope === mapCodeUiScope ? current.values : {}),
          [cardId]: { placeId, value: converted.mapCode },
        },
      }));
    } catch (error) {
      if (mapCodeRequestIdsRef.current.get(cardId) !== requestId) return;
      const failureMessage = error instanceof Error ? error.message : String(error);
      const failureCode = error instanceof Error ? (error as Error & { code?: string }).code : undefined;
      if (failureCode === "MAPCODE_COORDINATE_MISMATCH") {
        const latestTrip = tripRef.current;
        let rejectedAppliedToLatestTrip = false;
        let rejectedWriteSaved = false;
        try {
          const writeResult = await onSaveTripDetail(
            latestTrip,
            latestTrip.content.daysData,
            {
              mutateLatestTrip: currentTrip => {
                const nextDaysData = markMapCodeRejectedInLatestTrip(currentTrip, {
                  cardId,
                  placeId,
                  coordinates: {
                    latitude: initialCard.place!.latitude!,
                    longitude: initialCard.place!.longitude!,
                  },
                });
                rejectedAppliedToLatestTrip = nextDaysData !== null;
                return nextDaysData;
              },
            },
          );
          rejectedWriteSaved = writeResult.localSaved && rejectedAppliedToLatestTrip;
        } catch (writeError) {
          console.warn("MapCode rejection persistence failed; keeping the rejection as transient UI state.", writeError);
        }
        if (!rejectedWriteSaved) {
          setMapCodeUiState(current => ({
            scope: mapCodeUiScope,
            values: { ...(current.scope === mapCodeUiScope ? current.values : {}), [cardId]: "rejected" },
          }));
          console.info("MapCode candidate rejected, but latest-card persistence was not applied; retry remains available after reload.");
          return;
        }
        setPersistedMapCodeState(current => ({
          scope: mapCodeUiScope,
          values: current.scope === mapCodeUiScope
            ? Object.fromEntries(Object.entries(current.values).filter(([id]) => id !== cardId))
            : {},
        }));
        setMapCodeUiState(current => ({
          scope: mapCodeUiScope,
          values: { ...(current.scope === mapCodeUiScope ? current.values : {}), [cardId]: "rejected" },
        }));
        console.info("MapCode candidate rejected by Mapion coordinate verification and persisted for this saved place.");
      } else if (failureCode === "MAPCODE_ORIGINAL_COORDINATES_MISSING") {
        setMapCodeUiState(current => ({
          scope: mapCodeUiScope,
          values: { ...(current.scope === mapCodeUiScope ? current.values : {}), [cardId]: "coordinates-missing" },
        }));
        console.info("MapCode conversion skipped because this legacy card has no saved original coordinates.");
      } else {
        const setupRequired = /尚未設定專用 Extension ID|尚未安裝或啟用 Travel-Companion MapCode Extension|Native Messaging host|Specified native messaging host not found|Native host has exited/i.test(failureMessage);
        setMapCodeUiState(current => ({
          scope: mapCodeUiScope,
          values: { ...(current.scope === mapCodeUiScope ? current.values : {}), [cardId]: setupRequired ? "setup-required" : "failed" },
        }));
        console.warn("MapCode background conversion failed.", error);
      }
    } finally {
      if (mapCodeRequestIdsRef.current.get(cardId) === requestId) {
        mapCodeRequestIdsRef.current.delete(cardId);
        setMapCodeUiState(current => {
          if (current.scope !== mapCodeUiScope) return current;
          const next = { ...current.values };
          if (next[cardId] === "pending") delete next[cardId];
          return { ...current, values: next };
        });
      }
    }
  }, [mapCodeUiScope, onSaveTripDetail, sendMapCodeConversionRequest]);

  const handleMapCodeRetry = (card: ItineraryItem) => {
    if (!mapCodeEligibleRef.current || !card.id) return;
    if (isMobileEnvironment) return;
    void runMapCodeConversionForSavedCard(card);
  };

  const hasCurrentEditLeaseList = canUseEditLeases && editLeaseScope === trip.id && editLeaseStatus === "ready";
  const currentEditLeases = editLeaseScope === trip.id ? editLeases : {};
  const [releasedWaitingCardIds, setReleasedWaitingCardIds] = useState<string[]>([]);
  const [isRemoteLeaseNoticeDismissed, setIsRemoteLeaseNoticeDismissed] = useState(false);
  const [showRemoteLeaseAttemptNotice, setShowRemoteLeaseAttemptNotice] = useState(false);
  const previousLeaseListRef = useRef<typeof editLeases>({});
  const waitingCardIdsRef = useRef<Set<string>>(new Set());
  const isCardLockedByOther = () => Boolean(
    hasCurrentEditLeaseList && currentEditLeases.__trip__ &&
    currentEditLeases.__trip__.ownerClientId !== editLeaseClientId,
  );
  const hasRemoteLeaseOnActiveDay = hasCurrentEditLeaseList && isCardLockedByOther();
  const canModifyCard = (cardId?: string) => canManageItinerary && isManageMode && hasManagedTripLease && managedLeaseTripIdRef.current === trip.id &&
    hasCurrentEditLeaseList && Boolean(cardId) && !isCardLockedByOther() && !isClaimingEdit && !isClaimingManagedLease;

  useEffect(() => {
    previousLeaseListRef.current = {};
    waitingCardIdsRef.current = new Set();
    if (!canUseEditLeases) {
      editLeaseRefreshRef.current = null;
      return;
    }

    let disposed = false;
    let refreshInFlight: Promise<void> | null = null;
    let refreshQueued = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let leaseApi: typeof import("../services/itineraryCardEditLeaseService") | null = null;

    const refresh = async () => {
      if (refreshInFlight) {
        refreshQueued = true;
        return refreshInFlight;
      }
      if (disposed || !leaseApi) return;
      if (refreshInFlight) return refreshInFlight;
      refreshInFlight = (async () => {
        try {
          const rows = await leaseApi!.listItineraryCardEditLeases(supabase, trip.id);
          if (disposed) return;
          // The local Trip lease is an internal save lifecycle signal, not remote UI state.
          // Excluding it prevents claim/release Realtime events from replacing the card-list state.
          const next = Object.fromEntries(rows
            .filter((lease) => lease.ownerClientId !== editLeaseClientRef.current)
            .map((lease) => [lease.cardId, {
              ownerUserId: lease.ownerUserId,
              ownerClientId: lease.ownerClientId,
              expiresAt: lease.expiresAt,
            }]));
          const previous = previousLeaseListRef.current;
          if (previous.__trip__ && !next.__trip__) {
            for (const waitingCardId of waitingCardIdsRef.current) {
              setReleasedWaitingCardIds((current) => current.includes(waitingCardId) ? current : [...current, waitingCardId]);
              waitingCardIdsRef.current.delete(waitingCardId);
            }
          }
          const hasRemoteLeaseForActiveDay = Boolean(
            next.__trip__ && next.__trip__.ownerClientId !== editLeaseClientRef.current,
          );
          if (!hasRemoteLeaseForActiveDay) {
            setIsRemoteLeaseNoticeDismissed(false);
            setShowRemoteLeaseAttemptNotice(false);
          }
          if (hasRemoteLeaseForActiveDay) {
            if (managedLeaseTripIdRef.current === trip.id) {
              managedLeaseApiRef.current?.setManagedItineraryTripLease(trip.id, false);
              managedLeaseTripIdRef.current = null;
              if (managedLeaseHeartbeatRef.current !== null) {
                window.clearInterval(managedLeaseHeartbeatRef.current);
                managedLeaseHeartbeatRef.current = null;
              }
              editLeaseVisibilityCleanupRef.current?.();
              editLeaseVisibilityCleanupRef.current = null;
              setHasManagedTripLease(false);
              setIsManageMode(false);
              setIsFormOpen(false);
              setEditingIndex(null);
              setCopySource(null);
            }
            setIsOrderMode(false);
            setOrderOriginal([]);
            setOrderDraft([]);
            setIsTimeAdjustmentMode(false);
            setTimeAdjustmentResult(null);
            setTimeAdjustmentSaveError("本日有卡片正在其他裝置編輯；管理、新增、排序及時間調整已停止。");
          }
          previousLeaseListRef.current = next;
          setEditLeases(next);
          setEditLeaseScope(trip.id);
          setEditLeaseStatus("ready");
          setEditLeaseError(null);
        } catch {
          if (disposed) return;
          setEditLeaseStatus("error");
          setEditLeaseError("目前無法確認其他裝置的編輯鎖定狀態，請稍後重試。");
        }
      })().finally(() => {
        refreshInFlight = null;
        if (refreshQueued && !disposed) {
          refreshQueued = false;
          void refresh();
        }
      });
      return refreshInFlight;
    };
    editLeaseRefreshRef.current = refresh;

    void import("../services/itineraryCardEditLeaseService").then((api) => {
      if (disposed) return;
      setEditLeaseStatus("loading");
      setEditLeaseError(null);
      leaseApi = api;
      editLeaseApiRef.current = api;
      editLeaseClientRef.current = api.ITINERARY_EDIT_CLIENT_ID;
      setEditLeaseClientId(api.ITINERARY_EDIT_CLIENT_ID);
      void refresh();
      channel = supabase
        .channel(`itinerary-card-edit-leases:${trip.id}`)
        .on("postgres_changes", {
          event: "*",
          schema: "public",
          table: "itinerary_trip_edit_leases",
          filter: `trip_id=eq.${trip.id}`,
        }, () => {
          void refresh();
        })
        .subscribe((status) => {
          if (disposed) return;
          if (status === "SUBSCRIBED") void refresh();
        });
    }).catch(() => {
      if (disposed) return;
      setEditLeaseStatus("error");
      setEditLeaseError("無法啟用卡片編輯鎖定服務。");
    });

    const refreshOnForeground = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", refreshOnForeground);
    window.addEventListener("focus", refreshOnForeground);
    return () => {
      disposed = true;
      editLeaseRefreshRef.current = null;
      document.removeEventListener("visibilitychange", refreshOnForeground);
      window.removeEventListener("focus", refreshOnForeground);
      if (channel) void supabase.removeChannel(channel);
    };
  // Trip-wide Lease subscription scope; card data updates do not restart the lifecycle.
  }, [canUseEditLeases, supabase, trip.id]);
  const [weatherByCardId, setWeatherByCardId] = useState<Record<string, WeatherForecastItem>>({});
  const [timeErrors, setTimeErrors] = useState<{
    arrival?: string;
    departure?: string;
  }>({});
  const [isPlaceSearchOpen, setIsPlaceSearchOpen] = useState(false);
  const [placeInputDraft, setPlaceInputDraft] = useState("");
  const [placeQuery, setPlaceQuery] = useState("");
  const [placeCandidates, setPlaceCandidates] = useState<PlaceCandidate[]>([]);
  const [placeCandidatePhotos, setPlaceCandidatePhotos] = useState<Record<string, PlaceCandidatePhoto>>({});
  const [isPlacePhotosLoading, setIsPlacePhotosLoading] = useState(false);
  const [isPlaceSearching, setIsPlaceSearching] = useState(false);
  const [placeSearchError, setPlaceSearchError] = useState<string | null>(null);
  const [isPlaceDecisionPending, setIsPlaceDecisionPending] = useState(false);
  const [activeTravelSegment, setActiveTravelSegment] = useState<{
    originIndex: number;
    destinationIndex: number;
    origin: ItineraryItem;
    destination: ItineraryItem;
  } | null>(null);
  const [selectedTravelMode, setSelectedTravelMode] = useState<TravelMode>("drive");
  const [previewEstimate, setPreviewEstimate] = useState<SavedTravelEstimate | null>(null);
  const [isRouteLoading, setIsRouteLoading] = useState(false);
  const routeRequestGenerationRef = useRef(0);
  const activeRouteTraceRef = useRef<string | null>(null);
  const routeEstimateDiagnosticRefsRef = useRef(new WeakMap<object, { estimateRef: string; correlationId: string }>());
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeFailureKind, setRouteFailureKind] = useState<RouteFunctionInvokeError["resultKind"]>(null);
  const [manualTravelDurationInput, setManualTravelDurationInput] = useState("");
  const [manualTravelDurationCleared, setManualTravelDurationCleared] = useState(false);

  useEffect(() => {
    recordRouteDiagnosticEvent("route_panel_state_changed", {
      source: "itinerary-page-state",
      isRouteLoading,
      previewEstimatePresent: Boolean(previewEstimate),
      previewMode: previewEstimate?.mode ?? null,
      routeErrorPresent: Boolean(routeError),
      activeSegmentPresent: Boolean(activeTravelSegment),
      mode: selectedTravelMode,
      generation: routeRequestGenerationRef.current,
    }, { traceId: activeRouteTraceRef.current });
  }, [activeTravelSegment, isRouteLoading, previewEstimate, routeError, selectedTravelMode]);

  useEffect(() => {
    recordRouteDiagnosticEvent("itinerary_page_mounted", { source: "itinerary-page" });
    return () => {
      recordRouteDiagnosticEvent("itinerary_page_unmounted", { source: "itinerary-page" });
    };
  }, []);
  const [isItemSaving, setIsItemSaving] = useState(false);
  const [itemSaveError, setItemSaveError] = useState<string | null>(null);
  const [autoRouteError, setAutoRouteError] = useState<string | null>(null);
  const [isRouteRefreshing, setIsRouteRefreshing] = useState(false);
  const [routeRefreshNotice, setRouteRefreshNotice] = useState<string | null>(null);
  const [coverTargetIndex, setCoverTargetIndex] = useState<number | null>(null);
  const [commonsQuery, setCommonsQuery] = useState("");
  const [commonsCandidates, setCommonsCandidates] = useState<CommonsPhotoCandidate[]>([]);
  const [commonsNextBatchToken, setCommonsNextBatchToken] = useState<string | null>(null);
  const [commonsPage, setCommonsPage] = useState(0);
  const [commonsStage, setCommonsStage] = useState<"search" | "categories" | "category-photos">("search");
  const [commonsCategories, setCommonsCategories] = useState<CommonsPhotoCategory[]>([]);
  const [selectedCommonsCategory, setSelectedCommonsCategory] = useState<string | null>(null);
  const [commonsCategoryCandidates, setCommonsCategoryCandidates] = useState<CommonsPhotoCandidate[]>([]);
  const [commonsCategoryNextBatchToken, setCommonsCategoryNextBatchToken] = useState<string | null>(null);
  const [commonsCategoryPage, setCommonsCategoryPage] = useState(0);
  const [selectedCommonsPhoto, setSelectedCommonsPhoto] = useState<CommonsPhotoCandidate | null>(null);
  const [coverPhotoSource, setCoverPhotoSource] = useState<CoverPhotoSourceChoice>("wikimedia-commons");
  const [userCoverSelection, setUserCoverSelection] = useState<UserCoverSelection | null>(null);
  const [userCoverLoadState, setUserCoverLoadState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [coverDialogStep, setCoverDialogStep] = useState<"search" | "confirm">("search");
  const [coverCrop, setCoverCrop] = useState<ItineraryCoverCropTransform>(DEFAULT_ITINERARY_COVER_CROP);
  const [photoViewer, setPhotoViewer] = useState<CoverPhotoViewerData | null>(null);
  const [isCommonsSearching, setIsCommonsSearching] = useState(false);
  const [isCoverSaving, setIsCoverSaving] = useState(false);
  const [coverPhotoError, setCoverPhotoError] = useState<string | null>(null);
  const [isCoverPhotoDragActive, setIsCoverPhotoDragActive] = useState(false);
  const [commonsPageStatus, setCommonsPageStatus] = useState<CommonsPageStatus | null>(null);
  const [failedCoverPaths, setFailedCoverPaths] = useState<Set<string>>(() => new Set());
  const [coverUrls, setCoverUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];
    const paths = [...getItineraryCoverPaths(trip)];
    void Promise.all(paths.map(async (path) => {
      let url: string | undefined;
      if (isOnline) {
        const { data, error } = await supabase.storage.from(ITINERARY_COVER_BUCKET)
          .createSignedUrl(path, 3600);
        if (!error) url = data?.signedUrl;
      }
      if (!url && "caches" in window) {
        const cacheKey = supabase.storage.from(ITINERARY_COVER_BUCKET).getPublicUrl(path).data.publicUrl;
        const cache = await caches.open(ITINERARY_COVER_CACHE_NAME);
        const response = await cache.match(cacheKey);
        if (response) {
          url = URL.createObjectURL(await response.blob());
          objectUrls.push(url);
        }
      }
      if (url && !cancelled) setCoverUrls((current) => ({ ...current, [path]: url }));
    })).catch((error) => console.warn("Failed to load authorized itinerary covers", error));
    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [trip, supabase, isOnline]);
  const editingCardRef = useRef<HTMLElement | null>(null);
  const coverDialogRef = useRef<HTMLElement | null>(null);
  const coverDialogOpenerRef = useRef<HTMLElement | null>(null);
  const photoViewerOpenerRef = useRef<HTMLElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const userCoverObjectUrlRef = useRef<string | null>(null);
  const copyTimeAlertButtonRef = useRef<HTMLButtonElement | null>(null);
  const copyTimeCompositionRef = useRef(false);
  const itineraryTimeCompositionRef = useRef(false);
  const timeAdjustmentCompositionRef = useRef(false);

  const orderSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => () => {
    if (userCoverObjectUrlRef.current) URL.revokeObjectURL(userCoverObjectUrlRef.current);
  }, []);

  useEffect(() => {
    const target = editingIndex === null
      ? isFormOpen ? createFormRef.current : null
      : editingCardRef.current;
    if (!target) return;

    let cancelReveal: (() => void) | null = null;
    const renderFrameId = requestAnimationFrame(() => {
      if (!target.isConnected) return;
      cancelReveal = revealElementTopWhenViewportStable(target, 8);
    });

    return () => {
      cancelAnimationFrame(renderFrameId);
      cancelReveal?.();
    };
  }, [editingIndex, isFormOpen]);

  useEffect(() => {
    if (coverTargetIndex === null) return;

    const frameId = requestAnimationFrame(() => {
      const dialog = coverDialogRef.current;
      if (!dialog || dialog.contains(document.activeElement)) return;
      dialog.querySelector<HTMLElement>(
        "a[href], input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex='-1'])",
      )?.focus();
    });

    return () => cancelAnimationFrame(frameId);
  }, [coverDialogStep, coverTargetIndex, isCommonsSearching]);

  useEffect(() => {
    if (coverTargetIndex === null) return;

    const body = document.body;
    const scrollY = window.scrollY;
    const previousPosition = body.style.position;
    const previousTop = body.style.top;
    const previousWidth = body.style.width;
    const previousOverflow = body.style.overflow;

    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    body.style.overflow = "hidden";

    return () => {
      body.style.position = previousPosition;
      body.style.top = previousTop;
      body.style.width = previousWidth;
      body.style.overflow = previousOverflow;
      window.scrollTo({ top: scrollY, left: 0, behavior: "auto" });
    };
  }, [coverTargetIndex]);

  const weatherDaysDataRef = useRef(trip.content.daysData);
  const weatherTripRef = useRef(trip);
  const weatherEffectGenerationRef = useRef(0);
  const weatherEffectSnapshotRef = useRef<{ tripId: string; signature: string; online: boolean; permission: boolean; supabase: typeof supabase } | null>(null);
  const weatherCardOperationRefsRef = useRef(new Map<string, string>());
  const weatherEffectMetaRef = useRef<{ effectRef: string | null; generation: number; tripRef: string | null; operationRefsByCard: Map<string, string>; effectRefsByCard: Map<string, string>; generationsByCard: Map<string, number>; edgeRequestIdsByCard: Map<string, string> } | null>(null);
  const onSaveTripDetailRef = useRef(onSaveTripDetail);
  useEffect(() => {
    weatherDaysDataRef.current = trip.content.daysData;
    weatherTripRef.current = trip;
  }, [trip, trip.content.daysData]);
  useEffect(() => {
    onSaveTripDetailRef.current = onSaveTripDetail;
  }, [onSaveTripDetail]);

  const weatherTargetSignature = useMemo(() => Object.entries(trip.content.daysData).flatMap(([dayKey, cards]) => {
    const forecastDate = getItineraryDayDate(trip.departureDate, Number(dayKey));
    return forecastDate ? cards.filter((card) => card.showWeather === true && card.id && card.place?.placeId)
      .map((card) => [card.id, card.place!.placeId, forecastDate, card.time ?? "", card.departureTime ?? card.time ?? ""].join("|")) : [];
  }).sort().join(";"), [trip.content.daysData, trip.departureDate]);

  useEffect(() => {
    const daysData = weatherDaysDataRef.current;
    const weatherEffectRef = createRouteDiagnosticTraceId();
    const tripDiagnosticRef = getRouteDiagnosticTripRef(trip.id);
    const previousSnapshot = weatherEffectSnapshotRef.current;
    const previousGeneration = weatherEffectGenerationRef.current;
    const generation = previousGeneration + 1;
    weatherEffectGenerationRef.current = generation;
    const replacementReason = !previousSnapshot ? "unknown"
      : previousSnapshot.tripId !== trip.id ? "trip_changed"
        : previousSnapshot.signature !== weatherTargetSignature ? "target_signature_changed"
          : previousSnapshot.online !== isOnline ? "online_changed"
            : previousSnapshot.permission !== hasEditPermission ? "permission_or_logout"
              : previousSnapshot.supabase !== supabase ? "effect_dependency_changed" : "unknown";
    if (previousSnapshot && previousSnapshot.tripId !== trip.id) weatherCardOperationRefsRef.current.clear();
    weatherEffectSnapshotRef.current = { tripId: trip.id, signature: weatherTargetSignature, online: isOnline, permission: hasEditPermission, supabase };
    const enabledCards = Object.entries(daysData).flatMap(([dayKey, cards]) => {
      const dayNumber = Number(dayKey);
      const forecastDate = getItineraryDayDate(trip.departureDate, dayNumber);
      return forecastDate ? cards.filter((card) => card.showWeather === true && card.id && card.place?.placeId)
        .map((card) => ({ card, forecastDate })) : [];
    });
    const operationRefsByCard = new Map<string, string>();
    for (const card of Object.values(daysData).flat()) {
      if (!card.id) continue;
      const operationKey = `${trip.id}:${card.id}`;
      const operationRef = weatherCardOperationRefsRef.current.get(operationKey);
      if (!operationRef) continue;
      if (card.showWeather === true && card.place?.placeId) {
        operationRefsByCard.set(card.id, operationRef);
        weatherCardOperationRefsRef.current.delete(operationKey);
      } else if (card.showWeather !== true) {
        weatherCardOperationRefsRef.current.delete(operationKey);
      }
    }
    weatherEffectMetaRef.current = { effectRef: weatherEffectRef, generation, tripRef: tripDiagnosticRef, operationRefsByCard, effectRefsByCard: new Map(), generationsByCard: new Map(), edgeRequestIdsByCard: new Map() };
    if (isRouteDiagnosticsActive()) {
      if (previousSnapshot) recordDiagnosticEvent({
        domain: "weather",
        event: "weather_effect_generation_replaced",
        refs: { effectRef: weatherEffectRef ?? undefined, tripRef: tripDiagnosticRef ?? undefined, generation },
        data: { source: "weather-effect", previousGeneration, nextGeneration: generation, replacementReason },
      });
      recordDiagnosticEvent({
        domain: "weather",
        event: "weather_effect_setup",
        refs: { effectRef: weatherEffectRef ?? undefined, tripRef: tripDiagnosticRef ?? undefined, generation },
        data: { source: "weather-effect", generation, targetCount: enabledCards.length, requestCount: enabledCards.length, hasWeather: enabledCards.length > 0, online: isOnline },
      });
    }
    if (!enabledCards.length) {
      setWeatherByCardId({});
      return;
    }
    const cached = loadWeatherForecastCache(trip.id);
    const waiting = Object.fromEntries(enabledCards.map(({ card, forecastDate }) => [card.id!, {
      request_id: card.id!, place_id: card.place!.placeId, forecast_date: forecastDate,
      status: "waiting" as const, message: "等候預報更新",
    }]));
    const cachedForCurrentDates = Object.fromEntries(enabledCards.flatMap(({ card, forecastDate }) => {
      const item = cached[card.id!];
      return item?.forecast_date === forecastDate && item.place_id === card.place?.placeId &&
        item.arrival_time === (card.time ?? "") &&
        (item.departure_time ?? item.arrival_time ?? "") === (card.departureTime ?? card.time ?? "")
        ? [[card.id!, item]] : [];
    }));
    if (!isOnline) {
      const offlineState = Object.fromEntries(enabledCards.map(({ card }) => {
        const item = cachedForCurrentDates[card.id!];
        if (item?.weather && item.fetched_at) return [card.id!, { ...item, message: "網路離線中，目前顯示的是歷史資料" }];
        return [card.id!, { ...waiting[card.id!], status: "unavailable" as const, message: "網路離線中，恢復網路後將嘗試自動更新" }];
      }));
      setWeatherByCardId(offlineState);
      if (isRouteDiagnosticsActive()) recordDiagnosticEvent({ domain: "weather", event: "weather_state_write", refs: { effectRef: weatherEffectRef ?? undefined, tripRef: tripDiagnosticRef ?? undefined, generation }, data: { source: "weather-effect", requestStatus: "unavailable", cacheDecision: "skipped", stateDispatched: true, stateCommitted: false, online: false, resultCount: Object.keys(offlineState).length } });
      return;
    }
    const initialWeatherState = Object.fromEntries(enabledCards.map(({ card }) => [card.id!, cachedForCurrentDates[card.id!] ?? waiting[card.id!]]));
    setWeatherByCardId(initialWeatherState);
    if (isRouteDiagnosticsActive()) recordDiagnosticEvent({ domain: "weather", event: "weather_state_write", refs: { effectRef: weatherEffectRef ?? undefined, tripRef: tripDiagnosticRef ?? undefined, generation }, data: { source: "weather-effect", requestStatus: "pending", cacheDecision: Object.keys(cachedForCurrentDates).length === enabledCards.length ? "reused_fresh" : "invoke_required", stateDispatched: true, stateCommitted: false, online: true, resultCount: Object.keys(initialWeatherState).length } });
    let cancelled = false;
    let responsePending = true;
    void requestTripWeather(supabase, trip.id, trip.departureDate, daysData, {
      effectRef: weatherEffectRef,
      generation,
      tripRef: tripDiagnosticRef,
      operationRefsByCard,
    })
      .then(async (results) => {
        responsePending = false;
        if (cancelled) {
          if (isRouteDiagnosticsActive()) for (const result of results) recordDiagnosticEvent({
            domain: "weather",
            event: "weather_effect_response_discarded",
            refs: {
              effectRef: result.diagnostic_effect_ref ?? weatherEffectRef ?? undefined,
              tripRef: tripDiagnosticRef ?? undefined,
              generation: result.diagnostic_generation ?? generation,
              cardRef: getRouteDiagnosticCardRef(result.request_id) ?? undefined,
              placeRef: getRouteDiagnosticPlaceRef(result.place_id) ?? undefined,
              targetRef: result.diagnostic_requested_target_ref ?? result.diagnostic_target_ref ?? undefined,
              edgeRequestId: result.diagnostic_edge_request_id ?? undefined,
              operationRef: result.diagnostic_operation_ref ?? undefined,
              correlationId: result.trace_id ?? undefined,
            },
            data: { source: "weather-effect", responseArrived: true, reason: "stale_generation", cacheWriteSkipped: true, stateWriteSkipped: true },
          });
          return;
        }
        for (const result of results) {
          if (result.diagnostic_code || result.trace_id) {
            console.warn("天氣更新診斷結果。", {
              request_id: result.request_id,
              error_code: result.diagnostic_code ?? null,
              trace_id: result.trace_id ?? null,
            });
          }
        }
        const currentWeatherMeta = weatherEffectMetaRef.current;
        if (currentWeatherMeta?.effectRef === weatherEffectRef) {
          for (const result of results) {
            if (result.diagnostic_effect_ref) currentWeatherMeta.effectRefsByCard.set(result.request_id, result.diagnostic_effect_ref);
            if (result.diagnostic_generation !== undefined) currentWeatherMeta.generationsByCard.set(result.request_id, result.diagnostic_generation);
            if (result.diagnostic_operation_ref) currentWeatherMeta.operationRefsByCard.set(result.request_id, result.diagnostic_operation_ref);
            if (result.diagnostic_edge_request_id) currentWeatherMeta.edgeRequestIdsByCard.set(result.request_id, result.diagnostic_edge_request_id);
          }
        }
        const storedResults = storeWeatherForecastResults(trip.id, results);
        setWeatherByCardId(storedResults);
        if (isRouteDiagnosticsActive()) {
          for (const result of results) {
            if (!result.trace_id && !result.diagnostic_requested_target_ref && !result.diagnostic_target_ref) continue;
            const targetCardRef = getRouteDiagnosticCardRef(result.request_id);
            const targetPlaceRef = getRouteDiagnosticPlaceRef(result.place_id);
            const expectedTarget = enabledCards.find(({ card }) => card.id === result.request_id);
            const identityMatched = Boolean(expectedTarget && expectedTarget.card.place?.placeId === result.place_id && expectedTarget.forecastDate === result.forecast_date);
            const targetStatus = result.status === "fresh" || result.status === "stale" ? "success" : result.status === "unavailable" ? "unavailable" : result.status === "waiting" ? "pending" : result.status === "ineligible" || result.status === "long_range" ? "skipped" : "unknown";
            recordDiagnosticEvent({
              domain: "weather",
              event: "weather_target_result_received",
              refs: { effectRef: result.diagnostic_effect_ref ?? weatherEffectRef ?? undefined, tripRef: tripDiagnosticRef ?? undefined, generation: result.diagnostic_generation ?? generation, operationRef: result.diagnostic_operation_ref ?? undefined, edgeRequestId: result.diagnostic_edge_request_id ?? undefined, cardRef: targetCardRef ?? undefined, placeRef: targetPlaceRef ?? undefined, targetRef: result.diagnostic_requested_target_ref ?? result.diagnostic_target_ref ?? undefined, providerGroupRef: result.provider_group_ref ?? undefined, correlationId: result.trace_id && /^[0-9a-f-]{36}$/i.test(result.trace_id) ? result.trace_id : undefined },
              dedupeKey: `weather-target-result:${weatherEffectRef}:${targetCardRef}:${targetPlaceRef}`,
              data: { source: "weather-effect", requestStatus: targetStatus, resultStatus: result.status, forecastType: result.forecast_type ?? (result.arrival_time === result.departure_time ? "interval" : "daily"), cacheDecision: result.status === "fresh" ? "reused_fresh" : result.status === "stale" ? "reused_stale" : result.status === "ineligible" ? "skipped" : "invoke_required", resultPresent: Boolean(result.weather), identityMatched, targetRefEchoed: result.diagnostic_target_ref_echoed ?? false, stateCommitted: false },
            });
          }
        }
        if (!hasEditPermission || !navigator.onLine) return;

        // Only disable cards after the server confirms ineligibility and no usable weather remains.
        const targetsToDisable = new Map(results.flatMap((result) => {
          const cached = storedResults[result.request_id];
          if (result.status !== "ineligible" || (cached?.weather && cached?.fetched_at)) return [];
          return [[result.request_id, result]];
        }));
        if (targetsToDisable.size === 0) return;
        const autoDisableOperationRef = createRouteDiagnosticOperationRef();

        try {
          const autoDisableSaveResult = await onSaveTripDetailRef.current(weatherTripRef.current, undefined, {
            mutateLatestTrip: (latestTrip) => disableWeatherForMatchingTargets(
              latestTrip,
              Array.from(targetsToDisable.values()).map((target) => ({
                cardId: target.request_id,
                placeId: target.place_id,
                forecastDate: target.forecast_date,
                arrivalTime: target.arrival_time,
                departureTime: target.departure_time,
              })),
              (departureDate, dayKey) => getItineraryDayDate(departureDate, Number(dayKey)),
            ),
          });
          if (isRouteDiagnosticsActive()) for (const target of targetsToDisable.values()) recordDiagnosticEvent({
            domain: "weather",
            event: "weather_show_weather_auto_disable",
            refs: {
              operationRef: target.diagnostic_operation_ref ?? autoDisableOperationRef ?? undefined,
              edgeRequestId: target.diagnostic_edge_request_id ?? undefined,
              effectRef: weatherEffectRef ?? undefined,
              generation,
              tripRef: tripDiagnosticRef ?? undefined,
              cardRef: getRouteDiagnosticCardRef(target.request_id) ?? undefined,
              placeRef: getRouteDiagnosticPlaceRef(target.place_id) ?? undefined,
              targetRef: target.diagnostic_requested_target_ref ?? target.diagnostic_target_ref ?? undefined,
            },
            data: {
              source: "weather-effect",
              showWeather: autoDisableSaveResult.localSaved ? false : true,
              reason: "eligibility_auto_disable",
              result: autoDisableSaveResult.cloudSynced ? "success" : autoDisableSaveResult.localSaved ? "unknown" : "failed",
              requestStatus: autoDisableSaveResult.cloudSynced ? "success" : autoDisableSaveResult.localSaved ? "pending" : "failed",
              localSaved: autoDisableSaveResult.localSaved,
              cloudSynced: autoDisableSaveResult.cloudSynced,
            },
          });
        } catch (error) {
          if (isRouteDiagnosticsActive()) for (const target of targetsToDisable.values()) recordDiagnosticEvent({
            domain: "weather",
            event: "weather_show_weather_auto_disable",
            refs: {
              operationRef: target.diagnostic_operation_ref ?? autoDisableOperationRef ?? undefined,
              edgeRequestId: target.diagnostic_edge_request_id ?? undefined,
              effectRef: weatherEffectRef ?? undefined,
              generation,
              tripRef: tripDiagnosticRef ?? undefined,
              cardRef: getRouteDiagnosticCardRef(target.request_id) ?? undefined,
              placeRef: getRouteDiagnosticPlaceRef(target.place_id) ?? undefined,
              targetRef: target.diagnostic_requested_target_ref ?? target.diagnostic_target_ref ?? undefined,
            },
            data: { source: "weather-effect", showWeather: true, reason: "eligibility_auto_disable", result: "unknown", requestStatus: "failed" },
          });
          console.warn("已過期且無可用天氣的卡片未能安全取消顯示；行程資料保持不變。", error);
        }
      })
      .catch(() => {
        responsePending = false;
        if (cancelled) {
          if (isRouteDiagnosticsActive()) for (const { card, forecastDate } of enabledCards) recordDiagnosticEvent({
            domain: "weather",
            event: "weather_effect_response_discarded",
            refs: {
              effectRef: weatherEffectRef ?? undefined,
              tripRef: tripDiagnosticRef ?? undefined,
              generation,
              cardRef: getRouteDiagnosticCardRef(card.id) ?? undefined,
              placeRef: getRouteDiagnosticPlaceRef(card.place?.placeId) ?? undefined,
              targetRef: getRouteDiagnosticTargetRef(`${card.id}|${card.place?.placeId ?? ""}|${forecastDate}|${card.time ?? ""}|${card.departureTime ?? card.time ?? ""}`) ?? undefined,
            },
            data: { source: "weather-effect", responseArrived: true, reason: "stale_generation", cacheWriteSkipped: true, stateWriteSkipped: true },
          });
          return;
        }
        setWeatherByCardId(Object.fromEntries(enabledCards.map(({ card }) => [card.id!, {
          ...(cachedForCurrentDates[card.id!] ?? waiting[card.id!]),
          status: cachedForCurrentDates[card.id!]?.weather ? "stale" as const : "unavailable" as const,
          message: cachedForCurrentDates[card.id!]?.weather ? "更新失敗，顯示上次資料" : "暫時無法取得天氣",
        }])));
      });
    return () => {
      cancelled = true;
      if (isRouteDiagnosticsActive()) recordDiagnosticEvent({
        domain: "weather",
        event: "weather_effect_cleanup",
        refs: { effectRef: weatherEffectRef ?? undefined, tripRef: tripDiagnosticRef ?? undefined, generation },
        data: {
          source: "weather-effect",
          cancelled: true,
          reason: "unknown",
          generation,
          targetCount: enabledCards.length,
          pendingTargetCount: responsePending ? enabledCards.length : 0,
          abortRequested: false,
        },
      });
    };
  }, [hasEditPermission, isOnline, supabase, trip.departureDate, trip.id, weatherTargetSignature]);

  useEffect(() => {
    if (!isRouteDiagnosticsActive()) return;
    const meta = weatherEffectMetaRef.current;
    if (!meta) return;
    for (const [dayKey, cards] of Object.entries(trip.content.daysData)) {
      const forecastDate = getItineraryDayDate(trip.departureDate, Number(dayKey));
      if (!forecastDate) continue;
      for (const card of cards) {
        if (card.showWeather !== true || !card.id || !card.place?.placeId) continue;
        const state = weatherByCardId[card.id];
        const identityMatched = Boolean(state && state.place_id === card.place.placeId && state.forecast_date === forecastDate);
        const cardEffectRef = meta.effectRefsByCard.get(card.id) ?? meta.effectRef;
        const cardGeneration = meta.generationsByCard.get(card.id) ?? meta.generation;
        recordDiagnosticEvent({
          domain: "weather",
          event: "weather_state_committed",
          refs: {
            effectRef: cardEffectRef ?? undefined,
            generation: cardGeneration,
            tripRef: meta.tripRef ?? undefined,
            operationRef: meta.operationRefsByCard.get(card.id),
            edgeRequestId: meta.edgeRequestIdsByCard.get(card.id),
            cardRef: getRouteDiagnosticCardRef(card.id) ?? undefined,
            placeRef: getRouteDiagnosticPlaceRef(card.place.placeId) ?? undefined,
            targetRef: state?.diagnostic_requested_target_ref ?? state?.diagnostic_target_ref ?? getRouteDiagnosticTargetRef(`${card.id}|${card.place.placeId}|${forecastDate}|${card.time ?? ""}|${card.departureTime ?? card.time ?? ""}`) ?? undefined,
            correlationId: state?.trace_id ?? undefined,
            providerGroupRef: state?.provider_group_ref ?? undefined,
          },
          dedupeKey: `weather-state-commit:${cardGeneration}:${card.id}:${forecastDate}`,
          data: {
            source: "weather-effect",
            requestStatus: state?.status === "fresh" || state?.status === "stale" ? "success" : state?.status === "waiting" ? "pending" : state?.status === "unavailable" ? "unavailable" : state ? "skipped" : "missing",
            resultStatus: state?.status ?? "unknown",
            resultPresent: Boolean(state?.weather),
            hasWeather: Boolean(state?.weather),
            identityMatched,
            targetRefEchoed: state?.diagnostic_target_ref_echoed ?? false,
            stateCommitted: true,
          },
        });
      }
    }
  }, [trip.content.daysData, trip.departureDate, trip.id, weatherByCardId]);

  const currentDayEvents = trip.content.daysData[String(activeDay)] || [];

  const displayedDayEvents = (isOrderMode ? orderDraft : currentDayEvents)
    .map((event, originalIndex) => ({ event, originalIndex }));
  const canSaveSelectedCrop = coverPhotoSource === "wikimedia-commons"
    ? Boolean(selectedCommonsPhoto)
    : Boolean(userCoverSelection);
  const selectedCoverCropSource = coverPhotoSource === "wikimedia-commons" && selectedCommonsPhoto
    ? {
      url: selectedCommonsPhoto.cropImageUrl,
      width: selectedCommonsPhoto.width,
      height: selectedCommonsPhoto.height,
    }
    : coverPhotoSource === "user-upload" && userCoverSelection
      ? {
        url: userCoverSelection.objectUrl,
        width: userCoverSelection.width,
        height: userCoverSelection.height,
      }
      : null;
  const displayedCommonsCandidates = commonsCandidates.slice(commonsPage * 6, commonsPage * 6 + 6);
  const displayedCategoryCandidates = commonsCategoryCandidates.slice(commonsCategoryPage * 6, commonsCategoryPage * 6 + 6);
  const renderCommonsCandidateCard = (candidate: CommonsPhotoCandidate) => {
    const isSelected = selectedCommonsPhoto?.fileTitle === candidate.fileTitle;
    const name = candidate.fileTitle.replace(/^File:/, "");
    return (
      <article key={candidate.fileTitle} className={`overflow-hidden rounded-xl border ${isSelected ? "border-emerald-600 ring-2 ring-emerald-100" : "border-slate-200"}`}>
        <button
          type="button"
          onClick={(clickEvent) => openPhotoViewer({
            url: candidate.thumbnailUrl,
            alt: name,
            sourceLabel: "Wikimedia Commons",
            sourcePageUrl: candidate.sourcePageUrl,
            creator: candidate.creator,
            credit: candidate.credit,
            license: candidate.license,
            licenseUrl: candidate.licenseUrl,
          }, clickEvent.currentTarget)}
          className="group relative block w-full outline-none ring-inset ring-emerald-500 focus:ring-2"
          aria-label={`放大檢視「${name}」`}
        >
          <img src={candidate.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-28 w-full bg-slate-100 object-cover" />
          <span className="absolute bottom-2 right-2 rounded-full bg-slate-950/70 p-1.5 text-white"><Eye size={14} /></span>
        </button>
        <div className="p-2">
          <strong className="line-clamp-2 block text-xs text-slate-800">{name}</strong>
          <span className="mt-1 block text-[11px] text-slate-500">{candidate.creator}</span>
          <span className="mt-1 block text-[11px] font-semibold text-emerald-700">{candidate.license}</span>
          <label className={`mt-2 flex w-full cursor-pointer items-center justify-center rounded-lg px-2 py-1.5 text-xs font-bold ${isSelected ? "bg-emerald-700 text-white" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"}`}>
            <input type="radio" name="commons-photo-candidate" checked={isSelected} onChange={() => setSelectedCommonsPhoto(candidate)} className="sr-only" />
            {isSelected ? "已選取" : "選取照片"}
          </label>
        </div>
      </article>
    );
  };

  const releaseEditingLease = useCallback(async () => {
    const cardId = editingLeaseCardIdRef.current;
    const leaseApi = editLeaseApiRef.current;
    if (editLeaseHeartbeatRef.current !== null) {
      window.clearInterval(editLeaseHeartbeatRef.current);
      editLeaseHeartbeatRef.current = null;
    }
    editLeaseVisibilityCleanupRef.current?.();
    editLeaseVisibilityCleanupRef.current = null;
    editingLeaseCardIdRef.current = null;
    setHasValidEditingLease(false);
    if (!cardId) return true;
    if (!leaseApi || !isSignedIn || !isOnline) {
      setEditClaimError("目前無法送出卡片編輯鎖釋放請求；請保持連線後重新確認。");
      return false;
    }
    try {
      await leaseApi.releaseItineraryCardEditLease(supabase, trip.id, cardId);
      await editLeaseRefreshRef.current?.();
      return true;
    } catch (error) {
      setEditClaimError(error instanceof Error
        ? `釋放卡片編輯鎖失敗：${error.message}`
        : "釋放卡片編輯鎖失敗；請重新確認。");
      return false;
    }
  }, [isOnline, isSignedIn, supabase, trip.id]);
  useEffect(() => {
    releaseEditingLeaseRef.current = releaseEditingLease;
  }, [releaseEditingLease]);

  useEffect(() => () => {
    void (async () => {
      await onWaitForPendingSaves();
      await releaseEditingLease();
    })();
  }, [onWaitForPendingSaves, releaseEditingLease]);

  useEffect(() => () => {
    void (async () => {
      await onWaitForPendingSaves();
      const managedTripId = managedLeaseTripIdRef.current;
      const leaseApi = managedLeaseApiRef.current;
      if (managedLeaseHeartbeatRef.current !== null) window.clearInterval(managedLeaseHeartbeatRef.current);
      managedLeaseHeartbeatRef.current = null;
      managedLeaseTripIdRef.current = null;
      managedLeaseApiRef.current?.setManagedItineraryTripLease(trip.id, false);
      if (managedTripId === trip.id && leaseApi) {
        await leaseApi.releaseItineraryCardEditLease(supabase, trip.id, "__trip__");
      }
    })();
  }, [onWaitForPendingSaves, supabase, trip.id]);

  const resetForm = async () => {
    await releaseEditingLease();
    releaseFocusedControl();
    setIsFormOpen(false);
    setEditingIndex(null);
    setDraft(createEmptyItineraryDraft());
    setTimeErrors({});
    setIsPlaceSearchOpen(false);
    setPlaceInputDraft("");
    setPlaceCandidates([]);
    setPlaceCandidatePhotos({});
    setPlaceSearchError(null);
    setIsPlaceDecisionPending(false);
    setItemSaveError(null);
  };

  const resetTimeAdjustment = () => {
    releaseFocusedControl();
    timeAdjustmentRequestIdRef.current += 1;
    setTimeAdjustmentSourceItems([]);
    setIsTimeAdjustmentMode(false);
    setTimeAdjustmentStartIndex(null);
    setTimeAdjustmentArrival("");
    setTimeAdjustmentDeparture("");
    setTimeAdjustmentResult(null);
    setAcceptedTimeAdjustmentValues(new Map());
    setManualTimeAdjustmentValues(new Map());
    setIsTimeAdjustmentLoading(false);
    setManualTimeAdjustmentIndex(null);
    setManualTimeAdjustmentArrival("");
    setTimeAdjustmentSaveError(null);
  };

  const resetOrder = () => {
    setIsOrderMode(false);
    setOrderOriginal([]);
    setOrderDraft([]);
    setOrderSaveError(null);
  };

  const closeCopyDialog = () => {
    if (isCopySaving) return;
    setCopySource(null);
    setCopyTargetDays([]);
    setCopyArrivalTime("");
    setCopyDepartureTime("");
    setCopyTimeAlertErrors(null);
    setCopySaveError(null);
  };

  const closeManageMode = async () => {
    if (isItemSaving || isOrderSaving || isTimeAdjustmentSaving || isCopySaving || isRouteRefreshing) {
      setEditClaimError("保存作業尚未完成；目前保留行程編輯權，請稍後退出管理。");
      return;
    }
    await cleanupManagementSession(true);
  };

  const updateDraft = (patch: Partial<ItineraryItem>) => {
    setDraft((currentDraft) => {
      const nextDraft = { ...currentDraft, ...patch };
      if (
        isIncludedInTravelCalculation(currentDraft) &&
        !isIncludedInTravelCalculation(nextDraft)
      ) {
        delete nextDraft.manualTravelDurationMinutes;
      }
      return nextDraft;
    });
  };

  const formatTimeInput = (value: string, previousValue: string, isComposing: boolean) => {
    const removedFormattedColon = /^\d{2}:\d{2}$/.test(previousValue) && value === previousValue.replace(":", "");
    return isComposing || removedFormattedColon ? value : formatCompleteNumericTimeInput(value);
  };

  const restoreTimeCaret = (input: HTMLInputElement, nextValue: string) => {
    requestAnimationFrame(() => input.setSelectionRange(nextValue.length, nextValue.length));
  };

  const updateArrivalTime = (value: string, input?: HTMLInputElement) => {
    const nextValue = formatTimeInput(value, draft.time, itineraryTimeCompositionRef.current);
    updateDraft({ time: nextValue });
    if (input && nextValue !== value) restoreTimeCaret(input, nextValue);
    setTimeErrors((current) => ({ ...current, arrival: undefined }));
  };

  const updateDepartureTime = (value: string, input?: HTMLInputElement) => {
    const nextValue = formatTimeInput(value, draft.departureTime ?? "", itineraryTimeCompositionRef.current);
    updateDraft({ departureTime: nextValue });
    if (input && nextValue !== value) restoreTimeCaret(input, nextValue);
    setTimeErrors((current) => ({ ...current, departure: undefined }));
  };

  const handleDayChange = (day: number) => {
    if (activeDay !== day) {
      closeManageMode();
    }
    onActiveDayChange(day);
  };

  const handleTypeChange = (type: string) => {
    const selectedType =
      ITINERARY_TYPE_OPTIONS.find((option) => option.type === type) ??
      ITINERARY_TYPE_OPTIONS[ITINERARY_TYPE_OPTIONS.length - 1];

    updateDraft({
      type: selectedType.type,
      typeColor: selectedType.typeColor,
      includeInTravelCalculation:
        selectedType.type === "餐飲"
          ? true
          : selectedType.type === "其他"
            ? false
            : undefined,
    });
  };

  useEffect(() => {
    if (canUseEditLeases || !isHistoricalTripReadOnly) return;
    if (editingLeaseCardIdRef.current) {
      void releaseEditingLeaseRef.current?.();
      setIsFormOpen(false);
      setEditingIndex(null);
      setEditClaimError("行程已切換為唯讀，編輯表單已關閉。");
    }
  }, [canUseEditLeases, isHistoricalTripReadOnly]);

  useEffect(() => {
    if (isOnline) return;
    if (!editingLeaseCardIdRef.current && !isFormOpen && !isManageMode) return;
    if (editLeaseHeartbeatRef.current !== null) {
      window.clearInterval(editLeaseHeartbeatRef.current);
      editLeaseHeartbeatRef.current = null;
    }
    editLeaseVisibilityCleanupRef.current?.();
    editLeaseVisibilityCleanupRef.current = null;
    editingLeaseCardIdRef.current = null;
    if (managedLeaseTripIdRef.current === trip.id) {
      managedLeaseApiRef.current?.setManagedItineraryTripLease(trip.id, false);
      managedLeaseTripIdRef.current = null;
      if (managedLeaseHeartbeatRef.current !== null) {
        window.clearInterval(managedLeaseHeartbeatRef.current);
        managedLeaseHeartbeatRef.current = null;
      }
      setHasManagedTripLease(false);
    }
    setHasValidEditingLease(false);
    setIsFormOpen(false);
    setEditingIndex(null);
    setIsManageMode(false);
    setIsTimeAdjustmentMode(false);
    setIsOrderMode(false);
    setEditClaimError("網路已中斷，卡片編輯已停止；重新連線並確認編輯權後才能修改。");
  }, [isOnline, isFormOpen, isManageMode, trip.id]);

  const startCreateItem = () => {
    if (!canManageItinerary || !isManageMode || !hasManagedTripLease || managedLeaseTripIdRef.current !== trip.id || hasRemoteLeaseOnActiveDay || editLeaseStatus !== "ready" || isItemSaving || isOrderSaving || isTimeAdjustmentSaving || isCopySaving || isRouteRefreshing) {
      setItemSaveError("目前未取得有效的行程編輯權，無法新增活動。");
      return;
    }
    releaseFocusedControl();
    setEditingIndex(null);
    setDraft(createEmptyItineraryDraft());
    setPlaceInputDraft("");
    setTimeErrors({});
    setIsFormOpen(true);
    setIsPlaceSearchOpen(false);
    setIsPlaceDecisionPending(false);
    setItemSaveError(null);
  };

  const startEditItem = async (event: ItineraryItem, index: number) => {
    releaseFocusedControl();
    if (!canModifyCard(event.id)) {
      setEditClaimError("目前未取得有效的行程編輯權，無法修改卡片。");
      return;
    }
    if (isCardLockedByOther()) {
      if (event.id) waitingCardIdsRef.current.add(event.id);
      setEditClaimError("此卡片目前由另一個裝置編輯中；釋放後會通知你，請勿持續嘗試編輯。");
      return;
    }
    setEditClaimError(null);
    setHasValidEditingLease(false);
    if (isHistoricalTripReadOnly) {
      setEditClaimError("歷史行程目前為唯讀，無法編輯卡片。");
      return;
    }
    if (!isOnline) {
      setEditClaimError("目前離線，無法確認卡片編輯權。");
      return;
    }
    if (!isSignedIn || !hasEditPermission) {
      setEditClaimError("目前帳號沒有編輯此行程的權限。");
      return;
    }
    if (editLeaseStatus !== "ready" || !editLeaseApiRef.current) {
      setEditClaimError(editLeaseError ?? "正在確認卡片編輯鎖定狀態，請稍後重試。");
      void editLeaseRefreshRef.current?.();
      return;
    }
    const cardId = event.id;
    if (!cardId) {
      setEditClaimError("此卡片缺少穩定識別碼，為避免覆蓋其他修改，暫時無法編輯。");
      return;
    }
    if (managedLeaseTripIdRef.current === trip.id && hasManagedTripLease) {
      setHasValidEditingLease(true);
      setEditingIndex(index);
      setDraft(event);
      setPlaceInputDraft(event.location || (!isConfirmedPlace(event.place) ? event.title : ""));
      setTimeErrors({});
      setIsFormOpen(true);
      setIsPlaceSearchOpen(false);
      setIsPlaceDecisionPending(false);
      setItemSaveError(null);
      return;
    }
    setIsClaimingEdit(true);
    setClaimingCardId(cardId);
    try {
      const claim = await editLeaseApiRef.current.claimItineraryCardEditLease(supabase, trip.id, cardId);
      if (!claim.acquired) {
        setEditClaimError("此卡片目前由另一個裝置編輯中，請稍後再試。");
        void editLeaseRefreshRef.current?.();
        return;
      }
      editingLeaseCardIdRef.current = cardId;
      setHasValidEditingLease(true);
      const leaseApi = editLeaseApiRef.current;
      let renewalInFlight = false;
      const renewLease = async () => {
        if (renewalInFlight || !editingLeaseCardIdRef.current || editingLeaseCardIdRef.current !== cardId) return;
        if (!navigator.onLine || document.visibilityState !== "visible") return;
        renewalInFlight = true;
        try {
          const renewed = await leaseApi.renewItineraryCardEditLease(supabase, trip.id, cardId);
          if (!renewed) {
            if (editLeaseHeartbeatRef.current !== null) {
              window.clearInterval(editLeaseHeartbeatRef.current);
              editLeaseHeartbeatRef.current = null;
            }
            editingLeaseCardIdRef.current = null;
            setHasValidEditingLease(false);
            setIsFormOpen(false);
            setEditingIndex(null);
            setEditClaimError("卡片編輯鎖定已失效，表單已關閉；請重新取得編輯權後再修改。");
          }
        } catch {
          if (editLeaseHeartbeatRef.current !== null) {
            window.clearInterval(editLeaseHeartbeatRef.current);
            editLeaseHeartbeatRef.current = null;
          }
          editingLeaseCardIdRef.current = null;
          setHasValidEditingLease(false);
          setEditClaimError("無法確認卡片編輯鎖是否仍有效，為避免覆蓋其他裝置修改，請關閉表單後重新取得編輯權。");
        } finally {
          renewalInFlight = false;
        }
      };
      const renewWhenVisible = () => {
        if (document.visibilityState === "visible") void renewLease();
      };
      document.addEventListener("visibilitychange", renewWhenVisible);
      window.addEventListener("focus", renewWhenVisible);
      editLeaseVisibilityCleanupRef.current = () => {
        document.removeEventListener("visibilitychange", renewWhenVisible);
        window.removeEventListener("focus", renewWhenVisible);
      };
      editLeaseHeartbeatRef.current = window.setInterval(
        () => void renewLease(),
        leaseApi.ITINERARY_EDIT_LEASE_HEARTBEAT_MS,
      );
      void editLeaseRefreshRef.current?.();
      setEditingIndex(index);
      setDraft(event);
      setPlaceInputDraft(event.location || (!isConfirmedPlace(event.place) ? event.title : ""));
      setTimeErrors({});
      setIsFormOpen(true);
      setIsPlaceSearchOpen(false);
      setIsPlaceDecisionPending(false);
      setItemSaveError(null);
    } catch (error) {
      setEditClaimError(error instanceof Error ? error.message : "無法取得卡片編輯權，請稍後重試。");
      void editLeaseRefreshRef.current?.();
    } finally {
      setIsClaimingEdit(false);
      setClaimingCardId(null);
    }
  };

  const releaseManagedTripLease = async (): Promise<boolean> => {
    const managedTripId = managedLeaseTripIdRef.current;
    const leaseApi = managedLeaseApiRef.current;
    if (managedLeaseHeartbeatRef.current !== null) {
      window.clearInterval(managedLeaseHeartbeatRef.current);
      managedLeaseHeartbeatRef.current = null;
    }
    managedLeaseTripIdRef.current = null;
    managedLeaseApiRef.current?.setManagedItineraryTripLease(trip.id, false);
    setHasManagedTripLease(false);
    if (!managedTripId) return true;
    if (managedTripId !== trip.id || !leaseApi || !isOnline) return false;
    try {
      await leaseApi.releaseItineraryCardEditLease(supabase, managedTripId, "__trip__");
      await editLeaseRefreshRef.current?.();
      return true;
    } catch (error) {
      setEditClaimError(error instanceof Error ? `釋放行程編輯權失敗：${error.message}` : "釋放行程編輯權失敗；租約將於到期後回收。");
      return false;
    }
  };

  const cleanupManagementSession = async (requireLeaseRelease: boolean): Promise<boolean> => {
    await onWaitForPendingSaves();
    const cardLeaseReleased = await releaseEditingLease();
    if (requireLeaseRelease && !cardLeaseReleased) return false;
    releaseFocusedControl();
    setIsRemoteLeaseNoticeDismissed(true);
    setReleasedWaitingCardIds([]);
    setIsManageMode(false);
    await resetForm();
    resetTimeAdjustment();
    resetOrder();
    const managedLeaseReleased = await releaseManagedTripLease();
    setCopySource(null);
    setCopyTargetDays([]);
    setCopyArrivalTime("");
    setCopyDepartureTime("");
    setCopyTimeAlertErrors(null);
    setCopySaveError(null);
    setShowOrderSaved(false);
    setCopySuccess(null);
    return cardLeaseReleased && managedLeaseReleased;
  };

  const prepareIdentityLeaveRef = useRef<() => Promise<void>>(async () => undefined);
  useEffect(() => {
    prepareIdentityLeaveRef.current = async () => {
      await cleanupManagementSession(false);
    };
  });

  useEffect(() => {
    const handler = () => prepareIdentityLeaveRef.current();
    onRegisterIdentityLeave?.(handler);
    return () => onRegisterIdentityLeave?.(null);
  }, [onRegisterIdentityLeave]);

  const claimManagedTripLease = async (): Promise<boolean> => {
    if (!canManageItinerary || editLeaseStatus !== "ready" || hasRemoteLeaseOnActiveDay || !editLeaseApiRef.current) {
      if (hasRemoteLeaseOnActiveDay) setShowRemoteLeaseAttemptNotice(true);
      setEditClaimError(hasRemoteLeaseOnActiveDay ? "目前另一個裝置持有行程編輯權。" : editLeaseError ?? "尚無法確認行程編輯權；請稍後重試。");
      return false;
    }
    setIsClaimingManagedLease(true);
    setEditClaimError(null);
    try {
      const leaseApi = editLeaseApiRef.current;
      const claim = await leaseApi.claimItineraryCardEditLease(supabase, trip.id, "__trip__");
      if (!claim.acquired || claim.ownerClientId !== leaseApi.ITINERARY_EDIT_CLIENT_ID) {
        setShowRemoteLeaseAttemptNotice(true);
        setEditClaimError("目前另一個裝置持有行程編輯權；管理模式未開啟。");
        void editLeaseRefreshRef.current?.();
        return false;
      }
      managedLeaseApiRef.current = leaseApi;
      managedLeaseTripIdRef.current = trip.id;
      leaseApi.setManagedItineraryTripLease(trip.id, true);
      setHasManagedTripLease(true);
      let renewalInFlight = false;
      const renew = async () => {
        if (renewalInFlight || managedLeaseTripIdRef.current !== trip.id || !navigator.onLine) return;
        renewalInFlight = true;
        try {
          const renewed = await leaseApi.renewItineraryCardEditLease(supabase, trip.id, "__trip__");
          if (!renewed) {
            managedLeaseApiRef.current?.setManagedItineraryTripLease(trip.id, false);
            managedLeaseTripIdRef.current = null;
            if (managedLeaseHeartbeatRef.current !== null) window.clearInterval(managedLeaseHeartbeatRef.current);
            managedLeaseHeartbeatRef.current = null;
            editLeaseVisibilityCleanupRef.current?.();
            editLeaseVisibilityCleanupRef.current = null;
            setHasManagedTripLease(false);
            setIsManageMode(false);
            setIsFormOpen(false);
            setEditingIndex(null);
            setIsOrderMode(false);
            setIsTimeAdjustmentMode(false);
            setCopySource(null);
            setEditClaimError("行程編輯權已失效；管理及所有編輯操作已停止。");
            return;
          }
        } catch {
          managedLeaseApiRef.current?.setManagedItineraryTripLease(trip.id, false);
          managedLeaseTripIdRef.current = null;
          if (managedLeaseHeartbeatRef.current !== null) window.clearInterval(managedLeaseHeartbeatRef.current);
          managedLeaseHeartbeatRef.current = null;
          editLeaseVisibilityCleanupRef.current?.();
          editLeaseVisibilityCleanupRef.current = null;
          setHasManagedTripLease(false);
          setIsManageMode(false);
          setIsFormOpen(false);
          setEditingIndex(null);
          setIsOrderMode(false);
          setIsTimeAdjustmentMode(false);
          setCopySource(null);
          setEditClaimError("無法確認行程編輯權是否仍有效；管理及所有編輯操作已停止。");
        } finally {
          renewalInFlight = false;
        }
      };
      const renewOnForeground = () => { if (document.visibilityState === "visible") void renew(); };
      document.addEventListener("visibilitychange", renewOnForeground);
      window.addEventListener("focus", renewOnForeground);
      editLeaseVisibilityCleanupRef.current = () => {
        document.removeEventListener("visibilitychange", renewOnForeground);
        window.removeEventListener("focus", renewOnForeground);
      };
      managedLeaseHeartbeatRef.current = window.setInterval(renew, leaseApi.ITINERARY_EDIT_LEASE_HEARTBEAT_MS);
      setIsManageMode(true);
      return true;
    } catch (error) {
      setEditClaimError(error instanceof Error ? `取得行程編輯權失敗：${error.message}` : "無法取得行程編輯權。");
      return false;
    } finally {
      setIsClaimingManagedLease(false);
    }
  };

  const toggleManageMode = () => {
    if (isManageMode) {
      void closeManageMode();
      return;
    }
    setIsRemoteLeaseNoticeDismissed(false);
    setEditClaimError(null);
    void claimManagedTripLease();
  };

  const canManageItinerary = hasEditPermission && isOnline && !isHistoricalTripReadOnly;
  const canAdjustItineraryTime = hasEditPermission && !isHistoricalTripReadOnly;
  const getCoverPublicUrl = (path: string) => coverUrls[path] ?? "";

  const activeDayDate = getItineraryDayDate(trip.departureDate, activeDay);
  const activeDayWeekday = activeDayDate ? getGregorianWeekdayLabel(activeDayDate) : null;
  const activeDayLunarDate = trip.content.showLunarDate !== false && activeDayDate
    ? getLunarDateLabel(activeDayDate)
    : null;

  const startTimeAdjustment = () => {
    if (!canManageItinerary || !isManageMode || !hasManagedTripLease || managedLeaseTripIdRef.current !== trip.id || editLeaseStatus !== "ready" || hasRemoteLeaseOnActiveDay || isRouteRefreshing) {
      setTimeAdjustmentSaveError(hasRemoteLeaseOnActiveDay
        ? "本日有卡片正在其他裝置編輯，請先等待釋放後再調整時間。"
        : "目前無法確認卡片編輯鎖定狀態；請稍後重試。");
      return;
    }
    resetForm();
    resetTimeAdjustment();
    resetOrder();
    setShowOrderSaved(false);
    setTimeAdjustmentSaveNotice(null);
    const stableItems = ensureItineraryDaysDataIds(trip.content.daysData)[String(activeDay)] ?? [];
    setTimeAdjustmentSourceItems(stableItems.map((item) => ({ ...item })));
    setIsTimeAdjustmentMode(true);
    setTimeAdjustmentStartIndex(null);
    setTimeAdjustmentArrival("");
    setTimeAdjustmentDeparture("");
    setTimeAdjustmentResult(null);
    setTimeAdjustmentSaveError(null);
  };

  const startOrderAdjustment = () => {
    if (!canManageItinerary || !isManageMode || !hasManagedTripLease || managedLeaseTripIdRef.current !== trip.id || isFormOpen || isItemSaving || isOrderSaving || isTimeAdjustmentSaving || isCopySaving || isRouteRefreshing || editLeaseStatus !== "ready" || hasRemoteLeaseOnActiveDay) {
      setOrderSaveError(hasRemoteLeaseOnActiveDay
        ? "本日有卡片正在其他裝置編輯，請先等待釋放後再調整順序。"
        : "目前無法確認卡片編輯鎖定狀態，或其他編輯作業尚未結束；請稍後重試。");
      return;
    }
    void resetForm();
    resetTimeAdjustment();
    setShowOrderSaved(false);
    setCopySuccess(null);
    const stableItems = ensureItineraryDaysDataIds(trip.content.daysData)[String(activeDay)] ?? [];
    setOrderOriginal(stableItems);
    setOrderDraft(stableItems);
    setOrderSaveError(null);
    setIsOrderMode(true);
  };

  const handleOrderDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setOrderDraft((items) => reorderItineraryItems(items, String(active.id), String(over.id)));
  };

  const saveOrder = async () => {
    if (isOrderSaving) return;
    if (!canManageItinerary || !isManageMode || !hasManagedTripLease || managedLeaseTripIdRef.current !== trip.id || editLeaseStatus !== "ready" || hasRemoteLeaseOnActiveDay || isRouteRefreshing) {
      setOrderSaveError(hasRemoteLeaseOnActiveDay
        ? "本日有卡片正在其他裝置編輯，請先等待釋放後再儲存順序。"
        : "目前無法確認卡片編輯鎖定狀態；請稍後重試。");
      return;
    }
    setIsOrderSaving(true);
    setOrderSaveError(null);
    try {
      const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);
      const savedItems = invalidateChangedTravelDestinations(orderOriginal, orderDraft);
      const saveResult = await onSaveTripDetail({
        ...trip,
        content: {
          ...trip.content,
          daysData: {
            ...stableDaysData,
            [String(activeDay)]: savedItems,
          },
        },
      }, stableDaysData);
      if (!saveResult.localSaved) throw new Error("本機行程資料未成功保存，排序草稿仍保留，請重試。");
      resetOrder();
      setShowOrderSaved(true);
    } catch (error) {
      setOrderSaveError(
        error instanceof Error
          ? `無法儲存順序：${error.message}`
          : "無法儲存順序，排序草稿已保留。",
      );
    } finally {
      setIsOrderSaving(false);
    }
  };

  const openCopyDialog = (event: ItineraryItem) => {
    if (!canModifyCard(event.id)) {
      setEditClaimError("此卡片目前由其他裝置編輯，暫時無法複製；請先重新確認卡片狀態。");
      return;
    }
    setCopySource(event);
    setCopyTargetDays([]);
    setCopyArrivalTime("");
    setCopyDepartureTime("");
    setCopyTimeAlertErrors(null);
    setCopySaveError(null);
    setCopySuccess(null);
  };

  const toggleCopyTargetDay = (day: number) => {
    setCopyTargetDays((days) =>
      days.includes(day) ? days.filter((value) => value !== day) : [...days, day],
    );
  };

  const copyTimeValidation = validateRequiredItineraryTimeRange(
    copyArrivalTime,
    copyDepartureTime,
  );

  const getCopyTimeErrorMessage = (
    field: "arrival" | "departure",
    error?: RequiredItineraryTimeError,
  ) => {
    if (error === "required") {
      return `請輸入${field === "arrival" ? "抵達" : "離開"}時間；可輸入 1400 或 14:00。`;
    }
    if (error === "before-arrival") {
      return "離開時間需等於或晚於抵達時間；跨午夜請分開建立行程。";
    }
    if (error === "invalid-range") {
      return `${field === "arrival" ? "抵達" : "離開"}時間需介於 00:00 至 23:59；例如 1400 或 14:00。`;
    }
    if (error === "invalid-format") {
      return `${field === "arrival" ? "抵達" : "離開"}時間請輸入四碼，例如 0930，或使用 H:MM／HH:MM，例如 9:30 或 09:30。`;
    }
    return undefined;
  };

  const copyArrivalError = getCopyTimeErrorMessage(
    "arrival",
    copyTimeValidation.arrivalError,
  );
  const copyDepartureError = getCopyTimeErrorMessage(
    "departure",
    copyTimeValidation.departureError,
  );

  const updateCopyTime = (
    field: "arrival" | "departure",
    value: string,
    input: HTMLInputElement,
  ) => {
    const previousValue = field === "arrival" ? copyArrivalTime : copyDepartureTime;
    const removedFormattedColon = /^\d{2}:\d{2}$/.test(previousValue) &&
      value === previousValue.replace(":", "");
    const nextValue = copyTimeCompositionRef.current || removedFormattedColon
      ? value
      : formatCompleteNumericTimeInput(value);
    if (field === "arrival") setCopyArrivalTime(nextValue);
    else setCopyDepartureTime(nextValue);
    if (nextValue !== value) {
      requestAnimationFrame(() => input.setSelectionRange(nextValue.length, nextValue.length));
    }
  };

  const finishCopyTimeComposition = (
    field: "arrival" | "departure",
    input: HTMLInputElement,
  ) => {
    copyTimeCompositionRef.current = false;
    const nextValue = formatCompleteNumericTimeInput(input.value);
    if (field === "arrival") setCopyArrivalTime(nextValue);
    else setCopyDepartureTime(nextValue);
    if (nextValue !== input.value) {
      requestAnimationFrame(() => input.setSelectionRange(nextValue.length, nextValue.length));
    }
  };

  const closeCopyTimeAlert = () => {
    const focusTarget = copyTimeValidation.arrivalError
      ? "copy-arrival-time-input"
      : "copy-departure-time-input";
    setCopyTimeAlertErrors(null);
    requestAnimationFrame(() => focusAndRevealControl(focusTarget));
  };

  const saveCopies = async () => {
    if (!copySource || isCopySaving) return;
    if (!canModifyCard(copySource.id)) {
      setCopySaveError("來源卡片目前由其他裝置編輯，無法複製；請先退出並重新確認卡片內容。");
      return;
    }
    if (!copyTimeValidation.isValid) {
      setCopyTimeAlertErrors(
        [copyArrivalError, copyDepartureError].filter((message): message is string => Boolean(message)),
      );
      requestAnimationFrame(() => copyTimeAlertButtonRef.current?.focus());
      return;
    }
    if (copyTargetDays.length === 0) return;
    setIsCopySaving(true);
    setCopySaveError(null);
    try {
      const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);
      const nextDaysData = copyItineraryItemToDays(
        stableDaysData,
        copyTargetDays,
        copySource,
        copyTimeValidation.arrivalTime,
        copyTimeValidation.departureTime,
      );
      let routeFailures = 0;
      const copiedCards: ItineraryItem[] = [];
      const routeEstimateDiagnostics: Array<Exclude<ReturnType<typeof createRouteEstimateSaveDiagnostic>, undefined>> = [];
      const routeEstimateSaveOperationRef = createRouteDiagnosticOperationRef();
      for (const dayNumber of copyTargetDays) {
        const dayKey = String(dayNumber);
        const previousItems = stableDaysData[dayKey] ?? [];
        let nextItems = nextDaysData[dayKey] ?? [];
        const copiedItem = nextItems.find((item) =>
          !previousItems.some((previousItem) => previousItem.id === item.id),
        );
        if (!copiedItem?.id) continue;
        copiedCards.push(copiedItem);
        const copiedIndex = nextItems.findIndex((item) => item.id === copiedItem.id);
        const routeSegments = getTravelSegmentsNeedingEstimate(nextItems, copiedIndex);
        for (const { originIndex, destinationIndex } of routeSegments) {
          const origin = nextItems[originIndex];
          const destination = nextItems[destinationIndex];
          const mode = getPreferredTravelMode(origin);
          try {
            const estimate = await requestTravelEstimate(origin, destination, mode, dayNumber, { source: "copy-cards-auto-route" });
            nextItems = nextItems.map((item, index) => index === originIndex
              ? { ...item, travelModeToNext: mode, travelToNext: estimate }
              : item);
            recordRouteEstimateDisposition(estimate, "adopted", "copy-cards-auto-route");
            const diagnostic = createRouteEstimateSaveDiagnostic(estimate, origin, destination, "copy-cards-auto-route", routeEstimateSaveOperationRef);
            if (diagnostic) routeEstimateDiagnostics.push(diagnostic);
          } catch {
            nextItems = nextItems.map((item, index) => index === originIndex
              ? withTravelModePreference(item, mode)
              : item);
            routeFailures += 1;
          }
        }
        nextDaysData[dayKey] = nextItems;
      }
      const saveResult = await onSaveTripDetail({
        ...trip,
        content: { ...trip.content, daysData: nextDaysData },
      }, stableDaysData, { routeEstimateDiagnostics });
      if (!saveResult.localSaved) throw new Error("目前無法完成複製保存，請確認編輯權限後再試一次。");
      // Copying an existing destination preserves its coordinates and MAPCODE.
      // It is not a new conversion trigger; retry remains available for missing codes.
      setAutoRouteError(routeFailures > 0
        ? `行程已複製，但有 ${routeFailures} 段路線自動查詢失敗；可在交通工具頁面重試。`
        : null);
      const copiedDays = [...copyTargetDays].sort((left, right) => left - right);
      setCopySource(null);
      setCopyTargetDays([]);
      setCopyArrivalTime("");
      setCopyDepartureTime("");
      setCopySuccess(`已複製到 ${copiedDays.map((day) => `Day ${day}`).join("、")}`);
    } catch (error) {
      setCopySaveError(
        error instanceof Error
          ? `無法複製行程：${error.message}`
          : "無法複製行程，所有日期均維持原狀。",
      );
    } finally {
      setIsCopySaving(false);
    }
  };

  const selectTimeAdjustmentStart = (sortedIndex: number, event: ItineraryItem) => {
    setTimeAdjustmentStartIndex(sortedIndex);
    setTimeAdjustmentArrival(event.time);
    setTimeAdjustmentDeparture(event.departureTime || event.time);
    setTimeAdjustmentResult(null);
    setAcceptedTimeAdjustmentValues(new Map());
    setManualTimeAdjustmentValues(new Map());
    setTimeAdjustmentSaveError(null);
    requestAnimationFrame(() => focusAndRevealControl("time-adjustment-arrival"));
  };

  const prepareTimeAdjustment = async (
    startIndex = timeAdjustmentStartIndex,
    arrivalTime = timeAdjustmentArrival,
    departureTime = timeAdjustmentDeparture,
  ) => {
    if (startIndex === null || isTimeAdjustmentLoading) return;
    const requestId = ++timeAdjustmentRequestIdRef.current;
    const remainingEvents = timeAdjustmentSourceItems.length
      ? timeAdjustmentSourceItems
      : currentDayEvents.map((item) => ({ ...item }));
    const timeRange = validateRequiredItineraryTimeRange(arrivalTime, departureTime);
    if (!timeRange.isValid) {
      const message = timeRange.departureError === "before-arrival"
        ? "新的離開時間不可早於新的到達時間。"
        : timeRange.arrivalError
          ? timeRange.arrivalError === "invalid-format" || timeRange.arrivalError === "invalid-range"
            ? "到達時間格式有誤。請輸入 H:MM、HH:MM 或四碼數字，例如 8:00、08:00、0800。"
            : "請輸入有效的新到達時間。"
          : timeRange.departureError === "invalid-format" || timeRange.departureError === "invalid-range"
            ? "離開時間格式有誤。請輸入 H:MM、HH:MM 或四碼數字，例如 8:00、08:00、0800。"
            : "請輸入有效的新離開時間。";
      setTimeAdjustmentResult(null);
      setTimeAdjustmentSaveError(message);
      requestAnimationFrame(() =>
        focusAndRevealControl(
          timeRange.arrivalError
            ? "time-adjustment-arrival"
            : "time-adjustment-departure",
        ),
      );
      return;
    }
    const fixedTimeById = new Map(manualTimeAdjustmentValues);
    for (const [id, value] of acceptedTimeAdjustmentValues) fixedTimeById.set(id, value);
    const acceptedStartItem = remainingEvents[startIndex];
    const acceptedStartTime = acceptedStartItem?.id
      ? fixedTimeById.get(acceptedStartItem.id)
      : undefined;
    if (acceptedStartItem?.id && acceptedStartTime && (
      acceptedStartTime.time !== timeRange.arrivalTime ||
      acceptedStartTime.departureTime !== timeRange.departureTime
    )) {
      fixedTimeById.delete(acceptedStartItem.id);
      setAcceptedTimeAdjustmentValues((accepted) => {
        const next = new Map(accepted);
        next.delete(acceptedStartItem.id!);
        return next;
      });
      setManualTimeAdjustmentValues((manual) => {
        const next = new Map(manual);
        next.delete(acceptedStartItem.id!);
        return next;
      });
    }
    const nodeIndexes = getTravelNodeIndexes(remainingEvents)
      .filter((index) => index >= startIndex);
    const needsTransitQuery = nodeIndexes.slice(0, -1).some((originIndex, nodePosition) => {
      const destinationIndex = nodeIndexes[nodePosition + 1];
      const origin = remainingEvents[originIndex];
      const destination = remainingEvents[destinationIndex];
      const validRoute = hasDistinctConfirmedPlaces(origin, destination) &&
        !isFlightConnection(origin, destination);
      const validManualMinutes = getPreferredTravelMode(origin) === "transit" &&
        Number.isSafeInteger(origin.manualTravelDurationMinutes) &&
        (origin.manualTravelDurationMinutes ?? 0) > 0;
      return (
        validRoute &&
        getPreferredTravelMode(origin) === "transit" &&
        !validManualMinutes &&
        !getSavedTravelEstimate(origin, destination, "time-adjustment-precheck")
      );
    });
    if (
      needsTransitQuery &&
      !confirm("此調整包含需重新查詢的大眾運輸區段，可能產生地圖服務費用。要繼續嗎？")
    ) return;

    setIsTimeAdjustmentLoading(true);
    setTimeAdjustmentSaveError(null);
    try {
      const result = await calculateTimeAdjustment(
        remainingEvents,
        startIndex,
        arrivalTime,
        departureTime,
        async (_originIndex, origin, destination) => {
          const cached = getSavedTravelEstimate(origin, destination, "time-adjustment-cache");
          if (cached) return cached;
          if (!isOnline) return null;
          return requestTravelEstimate(
            origin,
            destination,
            getPreferredTravelMode(origin),
            activeDay,
            { source: "time-adjustment" },
          );
        },
        fixedTimeById,
      );
      if (requestId !== timeAdjustmentRequestIdRef.current) {
        for (const segment of result.segments) {
          if (segment.kind === "estimate") recordRouteEstimateDisposition(segment.estimate, "ignored", "time-adjustment");
        }
        return;
      }
      for (const segment of result.segments) {
        if (segment.kind === "estimate") recordRouteEstimateDisposition(segment.estimate, "adopted", "time-adjustment");
      }
      setTimeAdjustmentResult(result);
      const blocker = result.blocker;
      if (blocker) {
        requestAnimationFrame(() => focusAndRevealControl(
          blocker.focusTarget === "departure"
            ? "time-adjustment-departure"
            : blocker.focusTarget === "arrival"
              ? "time-adjustment-arrival"
              : "time-adjustment-result",
        ));
      }
    } catch (error) {
      if (requestId !== timeAdjustmentRequestIdRef.current) return;
      setTimeAdjustmentSaveError(error instanceof Error ? error.message : "無法建立時間調整預覽，請稍後重試。");
      requestAnimationFrame(() => focusAndRevealControl("time-adjustment-result"));
    } finally {
      if (requestId === timeAdjustmentRequestIdRef.current) {
        setIsTimeAdjustmentLoading(false);
      }
    }
  };

  const confirmManualTimeAdjustment = () => {
    if (manualTimeAdjustmentIndex === null || !timeAdjustmentResult) return;
    const adjusted = adjustTimePreviewArrival(
      timeAdjustmentSourceItems,
      timeAdjustmentResult,
      manualTimeAdjustmentIndex,
      manualTimeAdjustmentArrival,
      new Map([...manualTimeAdjustmentValues, ...acceptedTimeAdjustmentValues]),
    );
    if (adjusted.blocker) {
      setTimeAdjustmentSaveError(adjusted.blocker.message);
      return;
    }
    const previousTarget = timeAdjustmentResult.items[manualTimeAdjustmentIndex];
    const nextTarget = adjusted.items[manualTimeAdjustmentIndex];
    const targetTimeChanged = Boolean(previousTarget && nextTarget && (
      previousTarget.time !== nextTarget.time ||
      (previousTarget.departureTime || previousTarget.time) !== (nextTarget.departureTime || nextTarget.time)
    ));
    setTimeAdjustmentResult(adjusted);
    if (targetTimeChanged && nextTarget?.id) {
      setManualTimeAdjustmentValues((manual) => new Map(manual).set(nextTarget.id!, {
        time: nextTarget.time,
        departureTime: nextTarget.departureTime || nextTarget.time,
      }));
      setAcceptedTimeAdjustmentValues((accepted) => {
        const next = new Map(accepted);
        next.delete(nextTarget.id!);
        return next;
      });
    }
    setManualTimeAdjustmentIndex(null);
    setManualTimeAdjustmentArrival("");
    setTimeAdjustmentSaveError(null);
  };

  const applyTimeAdjustment = async () => {
    if (!timeAdjustmentResult || timeAdjustmentResult.blocker || isTimeAdjustmentSaving) return;
    if (!canManageItinerary || !isManageMode || !hasManagedTripLease || managedLeaseTripIdRef.current !== trip.id || Object.keys(currentEditLeases).length > 0 || editLeaseStatus !== "ready") {
      setTimeAdjustmentSaveError("目前有卡片正在其他裝置編輯，或無法確認鎖定狀態；請重新確認後再套用時間調整。");
      return;
    }
    const unacceptedIndexes = timeAdjustmentResult.items.flatMap((item, index) => {
      const original = timeAdjustmentSourceItems[index];
      const changed = original && (original.time !== item.time ||
        (original.departureTime || original.time) !== (item.departureTime || item.time));
      return changed && isIncludedInTravelCalculation(item) &&
        (!item.id || !acceptedTimeAdjustmentValues.has(item.id)) ? [index] : [];
    });
    if (unacceptedIndexes.length > 0) {
      setTimeAdjustmentSaveError(`還有 ${unacceptedIndexes.length} 個變更站點尚未接受，請逐站確認後再套用。`);
      requestAnimationFrame(() => focusAndRevealControl("time-adjustment-result"));
      return;
    }
    setIsTimeAdjustmentSaving(true);
    setTimeAdjustmentSaveError(null);
    try {
      const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);
      const dayKey = String(activeDay);
      const stableActiveDay = stableDaysData[dayKey] ?? [];
      const committedItems = materializeTimeAdjustmentEstimates(timeAdjustmentResult);
      const routeEstimateSaveOperationRef = createRouteDiagnosticOperationRef();
      const travelNodeIndexes = getTravelNodeIndexes(committedItems);
      const routeEstimateDiagnostics = committedItems.flatMap((item, index) => {
        if (!item.id || !item.travelToNext) return [];
        const destinationIndex = travelNodeIndexes.find((nodeIndex) => nodeIndex > index);
        const destination = destinationIndex === undefined ? undefined : committedItems[destinationIndex];
        if (!destination?.id) return [];
        const diagnostic = createRouteEstimateSaveDiagnostic(item.travelToNext, item, destination, "time-adjustment", routeEstimateSaveOperationRef);
        return diagnostic ? [diagnostic] : [];
      });

      const saveResult = await onSaveTripDetail({
        ...trip,
        content: {
          ...trip.content,
          daysData: {
            ...stableDaysData,
            [dayKey]: committedItems.map((item, index) => ({
              ...item,
              id: stableActiveDay[index]?.id ?? item.id ?? createItineraryItemId(),
            })),
          },
        },
      }, stableDaysData, { routeEstimateDiagnostics });
      if (!saveResult.localSaved) {
        throw new Error("本機行程資料未成功保存，預覽仍保留，請重試或取消。");
      }
      setTimeAdjustmentSaveNotice(saveResult.cloudSynced
        ? "時間調整已保存並同步至雲端。"
        : "時間調整已保存至本機，雲端目前待同步；可稍後依既有同步流程處理。");
      resetTimeAdjustment();
    } catch (error) {
      setTimeAdjustmentSaveError(error instanceof Error ? `無法套用調整：${error.message}` : "無法套用調整，資料尚未變更。");
      requestAnimationFrame(() => focusAndRevealControl("time-adjustment-result"));
    } finally {
      setIsTimeAdjustmentSaving(false);
    }
  };

  const openPlaceSearch = () => {
    const query = placeInputDraft.trim();
    setPlaceQuery(query);
    setPlaceCandidates([]);
    setPlaceSearchError(null);
    setIsPlaceSearchOpen(true);
    setIsPlaceDecisionPending(Boolean(query));
    void searchPlaces(query);
  };

  const searchPlaces = async (queryValue = placeQuery) => {
    const query = queryValue.trim();
    if (query.length < 2) {
      setPlaceSearchError("請輸入至少 2 個字的地點名稱。");
      return;
    }

    setIsPlaceSearching(true);
    setPlaceSearchError(null);
    try {
      const candidates = await searchPlaceCandidates(
        supabase,
        trip.id,
        query,
      );
      setPlaceCandidates(candidates);
      if (candidates.length === 0) setPlaceSearchError("找不到相符地點，請調整關鍵字。");
      if (candidates.length > 0) {
        setIsPlacePhotosLoading(true);
        void getPlaceCandidatePhotos(
          supabase,
          trip.id,
          candidates.slice(0, 5).map((candidate) => candidate.placeId),
        ).then((result) => {
          setPlaceCandidatePhotos(Object.fromEntries(result.photos.map((photo) => [photo.placeId, photo])));
        }).catch(() => {
          setPlaceCandidatePhotos({});
        }).finally(() => setIsPlacePhotosLoading(false));
      }
    } catch (error) {
      setPlaceSearchError(error instanceof Error ? error.message : "地點搜尋暫時無法使用。");
    } finally {
      setIsPlaceSearching(false);
    }
  };

  const clearUserCoverSelection = () => {
    if (userCoverObjectUrlRef.current) URL.revokeObjectURL(userCoverObjectUrlRef.current);
    userCoverObjectUrlRef.current = null;
    setUserCoverSelection(null);
    setUserCoverLoadState("idle");
  };

  const selectCoverPhotoSource = (source: CoverPhotoSourceChoice) => {
    setCoverPhotoSource(source);
    setCoverPhotoError(null);
    if (source === "wikimedia-commons") clearUserCoverSelection();
  };

  const handleUserCoverFile = (file: File | undefined) => {
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) {
      setCoverPhotoError("請選擇照片檔案；可接受裝置能讀取的圖片格式。");
      return;
    }
    if (file.size <= 0 || file.size > MAX_USER_COVER_SOURCE_BYTES) {
      setCoverPhotoError("照片必須小於 20 MiB，請改選其他照片。");
      return;
    }
    clearUserCoverSelection();
    const objectUrl = URL.createObjectURL(file);
    userCoverObjectUrlRef.current = objectUrl;
    setUserCoverLoadState("loading");
    setCoverPhotoSource("user-upload");
    setCoverDialogStep("confirm");
    setCoverPhotoError(null);
    const image = new Image();
    image.onload = () => {
      if (userCoverObjectUrlRef.current !== objectUrl) return;
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      image.onload = null;
      image.onerror = null;
      setSelectedCommonsPhoto(null);
      setUserCoverSelection({ file, objectUrl, width, height });
      setUserCoverLoadState("ready");
      setCoverPhotoSource("user-upload");
      setCoverCrop(DEFAULT_ITINERARY_COVER_CROP);
      setCoverPhotoError(null);
      setCoverDialogStep("confirm");
    };
    image.onerror = () => {
      if (userCoverObjectUrlRef.current !== objectUrl) return;
      image.onload = null;
      image.onerror = null;
      URL.revokeObjectURL(objectUrl);
      userCoverObjectUrlRef.current = null;
      setUserCoverLoadState("error");
      setCoverPhotoError("無法讀取這張照片，請改選其他照片。");
    };
    image.src = objectUrl;
  };

  const openCoverPhotoDialog = (index: number, event: ItineraryItem) => {
    if (!canModifyCard(event.id)) {
      setEditClaimError("此卡片目前由其他裝置編輯，暫時無法設定照片；請先重新確認卡片狀態。");
      return;
    }
    const query = event.location.trim();
    coverDialogOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setCoverTargetIndex(index);
    setCommonsQuery(query);
    setCommonsCandidates([]);
    setCommonsNextBatchToken(null);
    setCommonsPage(0);
    setCommonsStage("search");
    setCommonsCategories([]);
    setSelectedCommonsCategory(null);
    setCommonsCategoryCandidates([]);
    setCommonsCategoryNextBatchToken(null);
    setCommonsCategoryPage(0);
    setSelectedCommonsPhoto(null);
    clearUserCoverSelection();
    setCoverPhotoSource("wikimedia-commons");
    setCoverDialogStep("search");
    setCoverCrop(DEFAULT_ITINERARY_COVER_CROP);
    setCoverPhotoError(null);
    setCommonsPageStatus(null);
    requestAnimationFrame(() => coverDialogRef.current?.querySelector<HTMLElement>("input:not([disabled]), button:not([disabled])")?.focus());
  };

  const closeCoverPhotoDialog = () => {
    if (isCoverSaving) return;
    setCoverTargetIndex(null);
    setCommonsCandidates([]);
    setCommonsNextBatchToken(null);
    setCommonsPage(0);
    setCommonsStage("search");
    setCommonsCategories([]);
    setSelectedCommonsCategory(null);
    setCommonsCategoryCandidates([]);
    setCommonsCategoryNextBatchToken(null);
    setCommonsCategoryPage(0);
    setSelectedCommonsPhoto(null);
    clearUserCoverSelection();
    setCoverPhotoSource("wikimedia-commons");
    setCoverDialogStep("search");
    setCoverCrop(DEFAULT_ITINERARY_COVER_CROP);
    setCoverPhotoError(null);
    setCommonsPageStatus(null);
    const opener = coverDialogOpenerRef.current;
    coverDialogOpenerRef.current = null;
    requestAnimationFrame(() => opener?.focus());
  };

  const handleCoverDialogKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (photoViewer) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeCoverPhotoDialog();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = [...(coverDialogRef.current?.querySelectorAll<HTMLElement>(
      "a[href], input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex='-1'])",
    ) ?? [])];
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable.at(-1)!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const openPhotoViewer = (photo: CoverPhotoViewerData, opener: HTMLElement) => {
    photoViewerOpenerRef.current = opener;
    setPhotoViewer(photo);
  };

  const closePhotoViewer = () => {
    const opener = photoViewerOpenerRef.current;
    photoViewerOpenerRef.current = null;
    setPhotoViewer(null);
    requestAnimationFrame(() => opener?.focus());
  };

  const startCommonsSearch = () => {
    setCommonsCandidates([]);
    setCommonsNextBatchToken(null);
    setCommonsPage(0);
    setSelectedCommonsPhoto(null);
    setCommonsPageStatus(null);
    setCommonsStage("search");
    void searchCommonsPhotos(commonsQuery);
  };

  const searchCommonsPhotos = async (
    queryValue = commonsQuery,
    batchToken?: string,
  ) => {
    const query = queryValue.trim();
    if (query.length < 2) {
      setCoverPhotoError("請輸入至少 2 個字的照片搜尋詞。");
      return;
    }
    if (!isOnline) {
      setCoverPhotoError("目前離線，無法搜尋、換一批或儲存照片。");
      return;
    }
    setIsCommonsSearching(true);
    setCoverPhotoError(null);
    setSelectedCommonsPhoto(null);
    try {
      const result = await searchCommonsEligiblePhotoBatch(
        supabase,
        trip.id,
        query,
        batchToken,
      );
      setCommonsCandidates(result.candidates);
      setCommonsPage(0);
      setCommonsNextBatchToken(result.nextBatchToken);
      if (result.candidates.length === 0) {
        setCommonsPageStatus(batchToken ? "duplicate-page" : "empty-first-page");
      } else {
        setCommonsPageStatus(result.reachedEnd ? "available-complete" : null);
      }
    } catch (error) {
      setCoverPhotoError(error instanceof Error ? error.message : "照片搜尋暫時無法使用。");
    } finally {
      setIsCommonsSearching(false);
    }
  };

  const openCommonsCategories = async () => {
    if (!selectedCommonsPhoto || isCommonsSearching) return;
    setIsCommonsSearching(true);
    setCoverPhotoError(null);
    try {
      const categories = await getCommonsPhotoCategories(supabase, trip.id, selectedCommonsPhoto.fileTitle);
      setCommonsCategories(categories);
      setCommonsStage("categories");
      if (categories.length === 0) setCoverPhotoError("這張照片沒有可用的公開類別，可直接確認照片。");
    } catch (error) {
      setCoverPhotoError(error instanceof Error ? error.message : "照片類別暫時無法使用。");
    } finally {
      setIsCommonsSearching(false);
    }
  };

  const openCommonsCategoryPhotos = async (category: string, batchToken?: string) => {
    if (isCommonsSearching) return;
    setIsCommonsSearching(true);
    setCoverPhotoError(null);
    try {
      const result = await getCommonsEligibleCategoryPhotoBatch(
        supabase,
        trip.id,
        category,
        batchToken,
      );
      setSelectedCommonsCategory(category);
      setCommonsCategoryCandidates(result.candidates);
      setCommonsCategoryNextBatchToken(result.nextBatchToken);
      setCommonsCategoryPage(0);
      setCommonsStage("category-photos");
      setCommonsPageStatus(
        result.candidates.length === 0
          ? batchToken ? "duplicate-page" : "empty-first-page"
          : result.reachedEnd ? "available-complete" : null,
      );
    } catch (error) {
      setCoverPhotoError(error instanceof Error ? error.message : "類別照片暫時無法使用。");
    } finally {
      setIsCommonsSearching(false);
    }
  };

  const saveCoverPhoto = async () => {
    if (coverTargetIndex === null || isCoverSaving) return;
    if (coverPhotoSource === "wikimedia-commons" && !selectedCommonsPhoto) return;
    if (coverPhotoSource === "user-upload" && !userCoverSelection) return;
    const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);
    const dayKey = String(activeDay);
    const target = stableDaysData[dayKey]?.[coverTargetIndex];
    if (!target?.id) return;
    if (!canModifyCard(target.id)) {
      setEditClaimError("此卡片已由其他裝置取得編輯權，照片未儲存；請重新確認最新卡片內容。");
      closeCoverPhotoDialog();
      return;
    }
    setIsCoverSaving(true);
    setCoverPhotoError(null);
    let uploadedPath: string | null = null;
    try {
      const coverPhoto = coverPhotoSource === "wikimedia-commons"
        ? await uploadItineraryCoverPhoto(supabase, trip.id, target.id, selectedCommonsPhoto!, coverCrop)
        : await uploadUserItineraryCardPhoto(supabase, trip.id, target.id, userCoverSelection!.file, coverCrop);
      uploadedPath = coverPhoto.storagePath;
      const nextTrip: TripDetail = {
        ...trip,
        content: {
          ...trip.content,
          daysData: {
            ...stableDaysData,
            [dayKey]: stableDaysData[dayKey].map((item, index) =>
              index === coverTargetIndex ? { ...item, coverPhoto } : item,
            ),
          },
        },
      };
      await onSaveTripDetail(nextTrip, stableDaysData);
      setCoverTargetIndex(null);
      setCommonsCandidates([]);
      setSelectedCommonsPhoto(null);
      clearUserCoverSelection();
    } catch (error) {
      if (uploadedPath) {
        try { await scheduleItineraryCoverDeletion(supabase, trip.id, [uploadedPath]); } catch { /* 保留待後續清理。 */ }
      }
      setCoverPhotoError(error instanceof Error ? error.message : "照片設定失敗，行程尚未變更。");
    } finally {
      setIsCoverSaving(false);
    }
  };

  const removeCoverPhoto = async (index: number) => {
    const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);
    const dayKey = String(activeDay);
    const target = stableDaysData[dayKey]?.[index];
    if (!target?.coverPhoto) return;
    if (!canModifyCard(target.id)) {
      setEditClaimError("此卡片目前由其他裝置編輯，無法移除照片；請先重新確認卡片狀態。");
      return;
    }
    const nextItem = { ...target };
    delete nextItem.coverPhoto;
    const nextTrip: TripDetail = {
      ...trip,
      content: {
        ...trip.content,
        daysData: {
          ...stableDaysData,
          [dayKey]: stableDaysData[dayKey].map((item, itemIndex) => itemIndex === index ? nextItem : item),
        },
      },
    };
    try {
      await onSaveTripDetail(nextTrip, stableDaysData);
    } catch (error) {
      setAutoRouteError(error instanceof Error ? `移除照片失敗：${error.message}` : "移除照片失敗，行程尚未變更。");
    }
  };

  const confirmPlaceCandidate = async (candidate: PlaceCandidate) => {
    setIsPlaceSearching(true);
    setPlaceSearchError(null);
    try {
      const previousPlaceId = draft.place?.placeId;
      const originalCoordinates = previousPlaceId === candidate.placeId &&
          Number.isFinite(draft.place?.latitude) &&
          Number.isFinite(draft.place?.longitude)
        ? {
            placeId: candidate.placeId,
            latitude: draft.place!.latitude!,
            longitude: draft.place!.longitude!,
          }
        : await getConfirmedPlaceCoordinates(supabase, trip.id, candidate.placeId);
      const place = getConfirmedPlace(candidate, originalCoordinates);
      const confirmedLocation = placeQuery.trim() || placeInputDraft.trim();
      recordRouteDiagnosticEvent("draft_travel_estimate_cleared", {
        source: "place-confirmation",
        cardRef: getRouteDiagnosticCardRef(draft.id),
        reason: "place_confirmed",
        hasTravelEstimate: Boolean(draft.travelToNext),
      });
      updateDraft({
        location: confirmedLocation,
        place,
        travelToNext: undefined,
      });
      setPlaceInputDraft(confirmedLocation);
      setIsPlaceDecisionPending(false);
      setIsPlaceSearchOpen(false);
      setPlaceCandidates([]);
    } catch (error) {
      setPlaceSearchError(error instanceof Error ? error.message : "無法確認所選地點。");
    } finally {
      setIsPlaceSearching(false);
    }
  };

  const openTravelPanel = (
    origin: ItineraryItem,
    destination: ItineraryItem,
    originIndex: number,
    destinationIndex: number,
  ) => {
    const savedEstimate = getSavedTravelEstimate(origin, destination, "travel-panel-open");
    routeRequestGenerationRef.current += 1;
    activeRouteTraceRef.current = null;
    recordRouteDiagnosticEvent("route_panel_opened", {
      source: "card-action",
      originCardRef: getRouteDiagnosticCardRef(origin.id),
      destinationCardRef: getRouteDiagnosticCardRef(destination.id),
      hasEstimate: Boolean(savedEstimate),
      mode: getPreferredTravelMode(origin),
      generation: routeRequestGenerationRef.current,
    });
    setIsRouteLoading(false);
    setActiveTravelSegment({ origin, destination, originIndex, destinationIndex });
    setSelectedTravelMode(getPreferredTravelMode(origin));
    setPreviewEstimate(savedEstimate);
    setRouteError(null);
    setRouteFailureKind(null);
    setManualTravelDurationInput(
      Number.isSafeInteger(origin.manualTravelDurationMinutes) && (origin.manualTravelDurationMinutes ?? 0) > 0
        ? String(origin.manualTravelDurationMinutes)
        : "",
    );
    setManualTravelDurationCleared(false);
  };

  const openTravelPanelFromCard = (
    origin: ItineraryItem,
    destination: ItineraryItem,
    originIndex: number,
    destinationIndex: number,
  ) => {
    if (!canManageItinerary || isOrderMode || isClaimingManagedLease) return;
    const openPanel = () => openTravelPanel(origin, destination, originIndex, destinationIndex);
    if (
      isManageMode &&
      hasManagedTripLease &&
      managedLeaseTripIdRef.current === trip.id &&
      editLeaseStatus === "ready"
    ) {
      openPanel();
      return;
    }
    void claimManagedTripLease().then((claimed) => {
      if (claimed) openPanel();
    });
  };

  const requestTravelEstimate = async (
    origin: ItineraryItem,
    destination: ItineraryItem,
    mode: TravelMode,
    dayNumber = activeDay,
    diagnostics?: { traceId?: string | null; source?: string },
  ): Promise<SavedTravelEstimate> => {
    const traceId = diagnostics?.traceId ?? createRouteDiagnosticTraceId();
    const source = diagnostics?.source ?? "itinerary-auto";
    const result = await getRouteEstimate(supabase, {
      tripId: trip.id,
      origin: origin.place!,
      destination: destination.place!,
      mode,
      departureTime: origin.departureTime || origin.time,
      tripDepartureDate: trip.departureDate,
      activeDay: dayNumber,
    }, { traceId, source });

    const estimate: SavedTravelEstimate = {
      mode,
      durationSeconds: result.durationSeconds,
      distanceMeters: result.distanceMeters,
      originKey: getPlaceKey(origin.place!),
      destinationKey: getPlaceKey(destination.place!),
      queriedAt: new Date().toISOString(),
      expiresAt: result.expiresAt,
      departureTimeBasis:
        mode === "transit" ? origin.departureTime || origin.time : undefined,
      transitDaytimeFallback: result.transitDaytimeFallback,
      transitVehicle: result.transitVehicle,
    };
    const estimateRef = traceId ? getRouteDiagnosticEstimateRef(traceId) : null;
    if (estimateRef && traceId && isRouteDiagnosticsActive()) {
      routeEstimateDiagnosticRefsRef.current.set(estimate, { estimateRef, correlationId: traceId });
      recordDiagnosticEvent({
        domain: "route",
        event: "route_estimate_materialized",
        refs: {
          correlationId: traceId,
          estimateRef,
          cardRef: getRouteDiagnosticCardRef(origin.id) ?? undefined,
        },
        data: { source: source === "unspecified" ? "unknown" : source, mode, resultPresent: true },
      });
    }
    recordRouteDiagnosticEvent("travel_estimate_created", {
      source,
      originCardRef: getRouteDiagnosticCardRef(origin.id),
      destinationCardRef: getRouteDiagnosticCardRef(destination.id),
      mode,
      resultPresent: true,
    }, { traceId });
    return estimate;
  };

  const createRouteEstimateSaveDiagnostic = (
    estimate: SavedTravelEstimate,
    origin: ItineraryItem | undefined,
    destination: ItineraryItem | undefined,
    source: string,
    operationRef: string | null,
  ): RouteEstimateDiagnostic | undefined => {
    if (!origin?.id || !destination?.id) return undefined;
    const diagnostic = routeEstimateDiagnosticRefsRef.current.get(estimate);
    if (!diagnostic || !isRouteDiagnosticsActive()) return undefined;
    const originCardRef = getRouteDiagnosticCardRef(origin.id);
    const destinationCardRef = getRouteDiagnosticCardRef(destination.id);
    if (!originCardRef || !destinationCardRef) return undefined;
    const originPlaceRef = origin.place && isConfirmedPlace(origin.place)
      ? getRouteDiagnosticPlaceRef(origin.place.placeId)
      : null;
    const destinationPlaceRef = destination.place && isConfirmedPlace(destination.place)
      ? getRouteDiagnosticPlaceRef(destination.place.placeId)
      : null;
    for (const endpoint of [
      { endpointRole: "origin" as const, cardRef: originCardRef, placeRef: originPlaceRef },
      { endpointRole: "destination" as const, cardRef: destinationCardRef, placeRef: destinationPlaceRef },
    ]) {
      recordDiagnosticEvent({
        domain: "route",
        event: "route_estimate_endpoint_observed",
        refs: {
          estimateRef: diagnostic.estimateRef,
          correlationId: diagnostic.correlationId,
          operationRef: operationRef ?? undefined,
          tripRef: getRouteDiagnosticTripRef(trip.id) ?? undefined,
          cardRef: endpoint.cardRef,
          placeRef: endpoint.placeRef ?? undefined,
        },
        data: { source: source === "unspecified" ? "unknown" : source, endpointRole: endpoint.endpointRole, mode: estimate.mode, resultPresent: true },
      });
    }
    return {
      ...diagnostic,
      operationRef,
      source,
      originCardId: origin.id,
      destinationCardId: destination.id,
      originCardRef,
      destinationCardRef,
      mode: estimate.mode,
      durationSeconds: estimate.durationSeconds,
      distanceMeters: estimate.distanceMeters,
      originKey: estimate.originKey,
      destinationKey: estimate.destinationKey,
      expiresAt: estimate.expiresAt,
      departureTimeBasis: estimate.departureTimeBasis,
      baselineEstimate: estimate,
    };
  };

  const recordRouteEstimateDisposition = (
    estimate: SavedTravelEstimate,
    disposition: "adopted" | "ignored",
    source: string,
    traceId?: string | null,
  ) => {
    const diagnostic = routeEstimateDiagnosticRefsRef.current.get(estimate);
    if (!diagnostic || !isRouteDiagnosticsActive()) return;
    recordDiagnosticEvent({
      domain: "route",
      event: "route_estimate_response_disposition",
      refs: { estimateRef: diagnostic.estimateRef, correlationId: traceId ?? diagnostic.correlationId },
      data: { source: source === "unspecified" ? "unknown" : source, disposition, resultPresent: true },
    });
  };

  const refreshCurrentDayRoutes = async () => {
    if (isRouteRefreshing) return;
    if (
      !canManageItinerary ||
      !isManageMode ||
      !hasManagedTripLease ||
      managedLeaseTripIdRef.current !== trip.id ||
      editLeaseStatus !== "ready" ||
      hasRemoteLeaseOnActiveDay ||
      isFormOpen ||
      isItemSaving ||
      isOrderSaving ||
      isTimeAdjustmentSaving ||
      isCopySaving ||
      editingIndex !== null ||
      activeTravelSegment
    ) {
      setRouteRefreshNotice(null);
      setAutoRouteError(hasRemoteLeaseOnActiveDay
        ? "本日有卡片正在其他裝置編輯，請先等待釋放後再重整路線。"
        : "目前無法確認行程編輯權限，或其他編輯作業尚未結束；請稍後重試。");
      return;
    }

    const dayKey = String(activeDay);
    const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);
    const sourceItems = stableDaysData[dayKey] ?? [];
    if (sourceItems.length < 2) {
      setRouteRefreshNotice("本日沒有足夠的行程站點可重整路線。");
      setAutoRouteError(null);
      return;
    }

    setIsRouteRefreshing(true);
    setAutoRouteError(null);
    setRouteRefreshNotice(null);
    const routeEstimateSaveOperationRef = createRouteDiagnosticOperationRef();
    let pendingRouteEstimateDispositions: SavedTravelEstimate[] = [];
    try {
      const refreshed = await refreshItineraryRoutes(sourceItems, {
        isOnline,
        resolveEstimate: (origin, destination, mode) =>
          requestTravelEstimate(origin, destination, mode, activeDay, { source: "route-refresh" }),
      });
      pendingRouteEstimateDispositions = refreshed.refreshedSegments.map(({ estimate }) => estimate);
      const failedRouteLabels = refreshed.failedSegments.map(({ originIndex, destinationIndex }) =>
        `${refreshed.items[originIndex]?.title || `第 ${originIndex + 1} 站`} → ${refreshed.items[destinationIndex]?.title || `第 ${destinationIndex + 1} 站`}`,
      ).join("、");

      if (refreshed.eligibleSegments === 0) {
        setRouteRefreshNotice("本日沒有符合條件的相鄰路線區段，未發出查詢。");
        return;
      }

      if (!refreshed.changed) {
        if (refreshed.failedSegments.length > 0) {
          setAutoRouteError(`重整路線失敗路段：${failedRouteLabels}。可再次重整。`);
        } else {
          setRouteRefreshNotice(
            `Day ${activeDay} 路線已核對：有效快取 ${refreshed.cacheHits} 段、人工估算 ${refreshed.manualSegments} 段，無需重新查詢。`,
          );
        }
        return;
      }

      const routeEstimateDiagnostics = refreshed.refreshedSegments.flatMap(({ originIndex, destinationIndex, estimate }) => {
        const diagnostic = createRouteEstimateSaveDiagnostic(
          estimate,
          refreshed.items[originIndex],
          refreshed.items[destinationIndex],
          "route-refresh",
          routeEstimateSaveOperationRef,
        );
        return diagnostic ? [diagnostic] : [];
      });
      const saveResult = await onSaveTripDetail({
        ...trip,
        content: {
          ...trip.content,
          daysData: {
            ...stableDaysData,
            [dayKey]: refreshed.items,
          },
        },
      }, stableDaysData, { routeEstimateDiagnostics });

      if (!saveResult.localSaved) {
        throw new Error("本機行程資料未成功保存，路線結果未套用；請重試。");
      }

      for (const { estimate } of refreshed.refreshedSegments) {
        recordRouteEstimateDisposition(estimate, "adopted", "route-refresh");
      }
      pendingRouteEstimateDispositions = [];
      const failedText = refreshed.failedSegments.length > 0
        ? `；未取得：${failedRouteLabels}，可再次重整`
        : "";
      setRouteRefreshNotice(
        `Day ${activeDay} 路線重整已保存：更新 ${refreshed.refreshedSegments.length} 段、沿用有效快取 ${refreshed.cacheHits} 段、沿用人工估算 ${refreshed.manualSegments} 段${failedText}。` +
        (saveResult.cloudSynced ? " 已同步雲端。" : " 已保存本機，雲端待同步。"),
      );
    } catch (error) {
      for (const estimate of pendingRouteEstimateDispositions) {
        recordRouteEstimateDisposition(estimate, "ignored", "route-refresh");
      }
      setAutoRouteError(error instanceof Error
        ? `重整路線失敗：${error.message}`
        : "重整路線失敗，原行程資料已保留；請稍後重試。");
    } finally {
      setIsRouteRefreshing(false);
    }
  };

  const queryTravelMode = async (mode: TravelMode) => {
    const requestGeneration = ++routeRequestGenerationRef.current;
    const traceId = createRouteDiagnosticTraceId();
    activeRouteTraceRef.current = traceId;
    setSelectedTravelMode(mode);
    setRouteError(null);
    setRouteFailureKind(null);
    if (!activeTravelSegment ||
      !isConfirmedPlace(activeTravelSegment.origin.place) ||
      !isConfirmedPlace(activeTravelSegment.destination.place)) {
      recordRouteDiagnosticEvent("route_query_skipped", {
        source: "travel-panel",
        reason: !activeTravelSegment ? "missing_active_segment" : "unconfirmed_endpoint",
        generation: requestGeneration,
        mode,
      }, { traceId });
      return;
    }

    const segment = activeTravelSegment;
    recordRouteDiagnosticEvent("route_query_started", {
      source: "travel-panel",
      originCardRef: getRouteDiagnosticCardRef(segment.origin.id),
      destinationCardRef: getRouteDiagnosticCardRef(segment.destination.id),
      generation: requestGeneration,
      mode,
    }, { traceId });
    setIsRouteLoading(true);
    try {
      const estimate = await requestTravelEstimate(
        segment.origin,
        segment.destination,
        mode,
        activeDay,
        { traceId, source: "travel-panel" },
      );
      if (requestGeneration !== routeRequestGenerationRef.current) {
        recordRouteEstimateDisposition(estimate, "ignored", "route-panel", traceId);
        recordRouteDiagnosticEvent("route_query_response_ignored", {
          source: "travel-panel",
          reason: "stale_generation_success",
          generation: requestGeneration,
          mode,
          resultPresent: true,
        }, { traceId });
        return;
      }
      setPreviewEstimate(estimate);
      recordRouteEstimateDisposition(estimate, "adopted", "route-panel", traceId);
      recordRouteDiagnosticEvent("route_query_succeeded", {
        source: "travel-panel",
        generation: requestGeneration,
        mode,
        resultPresent: true,
      }, { traceId });
    } catch (error) {
      if (requestGeneration !== routeRequestGenerationRef.current) {
        recordRouteDiagnosticEvent("route_query_response_ignored", {
          source: "travel-panel",
          reason: "stale_generation_failure",
          generation: requestGeneration,
          mode,
          resultPresent: false,
        }, { traceId });
        return;
      }
      const resultKind = error instanceof RouteFunctionInvokeError ? error.resultKind : null;
      setRouteFailureKind(resultKind);
      setRouteError(mode === "transit"
        ? getTransitEstimateFailureMessage(resultKind)
        : error instanceof Error ? error.message : "路線查詢暫時無法使用。");
      recordRouteDiagnosticEvent("route_query_failed", {
        source: "travel-panel",
        generation: requestGeneration,
        mode,
        requestStatus: "failed",
        errorCode: "ROUTE_QUERY_FAILED",
      }, { traceId });
    } finally {
      if (requestGeneration === routeRequestGenerationRef.current) {
        setIsRouteLoading(false);
        recordRouteDiagnosticEvent("route_query_finished", {
          source: "travel-panel",
          generation: requestGeneration,
          mode,
          requestStatus: "finished",
        }, { traceId });
      }
    }
  };

  const saveTravelEstimate = async () => {
    if (!activeTravelSegment || isRouteLoading) return;
    const estimate = previewEstimate?.mode === selectedTravelMode ? previewEstimate : undefined;
    const dayKey = String(activeDay);
    const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);
    const currentEvents = stableDaysData[dayKey] ?? [];
    const origin = activeTravelSegment.origin;
    const destination = activeTravelSegment.destination;
    const existingManualMinutes = origin.manualTravelDurationMinutes;
    const hasExistingManualMinutes = Number.isSafeInteger(existingManualMinutes) &&
      (existingManualMinutes ?? 0) > 0;
    const manualInputText = manualTravelDurationInput.trim();
    const parsedManualMinutes = /^\d+$/.test(manualInputText) ? Number(manualInputText) : null;
    const hasManualInput = parsedManualMinutes !== null &&
      Number.isSafeInteger(parsedManualMinutes) &&
      parsedManualMinutes > 0;
    const canCreateManualValue = selectedTravelMode === "transit" &&
      routeFailureKind === "service_region_restricted";
    if (!estimate && selectedTravelMode !== "transit" && !hasExistingManualMinutes && !manualTravelDurationCleared) return;
    if (selectedTravelMode === "transit" &&
      !manualTravelDurationCleared &&
      manualInputText.length > 0 &&
      !hasManualInput) {
      setRouteError("人工交通時間必須是大於 0 的安全整數分鐘。");
      return;
    }
    if (selectedTravelMode === "transit" &&
      hasManualInput &&
      !hasExistingManualMinutes &&
      !canCreateManualValue) {
      setRouteError("只有日本 Google Transit 明確回報地區限制時，才能新增人工交通時間。");
      return;
    }
    const traceId = activeRouteTraceRef.current;
    const saveOperationRef = createRouteDiagnosticOperationRef();
    const routeEstimateDiagnostic = estimate
      ? createRouteEstimateSaveDiagnostic(estimate, origin, destination, "manual-save", saveOperationRef)
      : undefined;
    const estimateRef = routeEstimateDiagnostic?.estimateRef;
    recordRouteDiagnosticEvent("travel_estimate_persist_requested", {
      source: "manual-save",
      originCardRef: getRouteDiagnosticCardRef(origin.id),
      destinationCardRef: getRouteDiagnosticCardRef(destination.id),
      mode: selectedTravelMode,
      resultPresent: Boolean(estimate),
    }, { traceId });
    const nextEvents = currentEvents.map((event, index) => {
      if (index !== activeTravelSegment.originIndex) return event;
      const updated = withTravelModePreference(event, selectedTravelMode, estimate);
      if (selectedTravelMode === "drive") {
        delete updated.manualTravelDurationMinutes;
      } else if (selectedTravelMode === "transit") {
        if (manualTravelDurationCleared) {
          delete updated.manualTravelDurationMinutes;
        } else if (hasManualInput) {
          updated.manualTravelDurationMinutes = parsedManualMinutes;
        }
      }
      return updated;
    });
    try {
      const saveResult = await onSaveTripDetail({
        ...trip,
        content: {
          ...trip.content,
          daysData: { ...stableDaysData, [dayKey]: nextEvents },
        },
      }, stableDaysData, routeEstimateDiagnostic ? { routeEstimateDiagnostic } : undefined);
      if (!saveResult.localSaved) {
        throw new Error("行程保存流程未完成本機保存；未退出管理模式，以保護尚未保存的修改。");
      }
      if (estimateRef && estimate && isRouteDiagnosticsActive()) {
        recordRouteEstimateDisposition(estimate, "adopted", "manual-save", traceId);
      }
      recordRouteDiagnosticEvent(estimate
        ? "travel_estimate_persist_succeeded"
        : "travel_mode_preference_persisted", {
        source: "manual-save",
        originCardRef: getRouteDiagnosticCardRef(origin.id),
        destinationCardRef: getRouteDiagnosticCardRef(destination.id),
        mode: selectedTravelMode,
        requestStatus: saveResult.cloudSynced ? "success" : "pending",
        resultPresent: Boolean(estimate),
        localSaved: true,
        cloudSynced: saveResult.cloudSynced,
      }, { traceId });
      setActiveTravelSegment(null);
      await closeManageMode();
    } catch (error) {
      recordRouteDiagnosticEvent("travel_estimate_persist_failed", {
        source: "manual-save",
        originCardRef: getRouteDiagnosticCardRef(origin.id),
        destinationCardRef: getRouteDiagnosticCardRef(destination.id),
        mode: selectedTravelMode,
        requestStatus: "failed",
        resultPresent: Boolean(estimate),
        localSaved: false,
        cloudSynced: false,
      }, { traceId });
      setRouteError(error instanceof Error ? error.message : "交通方式未能儲存，請稍後再試。");
    }
  };

  const saveItem = async () => {
    if (!draft.title.trim() || isPlaceDecisionPending || isItemSaving) return;
    if (!canManageItinerary || !isManageMode || !hasManagedTripLease || managedLeaseTripIdRef.current !== trip.id || hasRemoteLeaseOnActiveDay || editLeaseStatus !== "ready") {
      setItemSaveError("目前未取得有效的行程編輯權；保存已阻止。");
      return;
    }

    if (
      editingIndex !== null &&
      (!hasManagedTripLease && (!canUseEditLeases ||
        !editingLeaseCardIdRef.current ||
        !editLeaseClientRef.current ||
        !hasValidEditingLease))
    ) {
      setItemSaveError("卡片編輯權已失效，為避免覆蓋其他裝置的修改，請取消後重新取得編輯權。");
      return;
    }

    setItemSaveError(null);
    const manualMapCodeError = validateManualMapCode(draft.mapCodeSource === "manual" ? draft.mapCode ?? "" : "");
    if (draft.mapCodeSource === "manual" && draft.mapCode !== undefined && draft.mapCode !== "" && manualMapCodeError) {
      setItemSaveError(manualMapCodeError);
      requestAnimationFrame(() => focusAndRevealControl("itinerary-manual-mapcode-input"));
      return;
    }
    const dayKey = String(activeDay);
    const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);
    const currentEvents = stableDaysData[dayKey] ?? [];
    const arrivalResult = validateItineraryTime(draft.time);
    const departureResult = validateItineraryTime(draft.departureTime ?? "");
    const nextTimeErrors = {
      ...(!arrivalResult.isValid
        ? {
            arrival:
              "到達時間格式有誤。請輸入 H:MM、HH:MM 或四碼數字，例如 8:00、08:00、0800。",
          }
        : {}),
      ...(!departureResult.isValid
        ? {
            departure:
              "離開時間格式有誤。請輸入 H:MM、HH:MM 或四碼數字，例如 8:00、08:00、0800。",
          }
        : {}),
    };

    if (!arrivalResult.isValid || !departureResult.isValid) {
      setTimeErrors(nextTimeErrors);
      requestAnimationFrame(() => {
        focusAndRevealControl(
          !arrivalResult.isValid
            ? "itinerary-arrival-time-input"
            : "itinerary-departure-time-input",
        );
      });
      return;
    }

    if (
      arrivalResult.normalized &&
      departureResult.normalized &&
      isDepartureBeforeArrival(
        arrivalResult.normalized,
        departureResult.normalized,
      )
    ) {
      setTimeErrors({
        departure: "同一天內，離開時間不得早於到達時間。",
      });
      requestAnimationFrame(() => {
        focusAndRevealControl("itinerary-departure-time-input");
      });
      return;
    }

    setTimeErrors({});
    const arrivalTime = arrivalResult.normalized;
    const requestedDepartureTime = departureResult.normalized;
    const departureTime = requestedDepartureTime || arrivalTime;
    const previousItem = editingIndex === null ? null : currentEvents[editingIndex];
    const nextEvent: ItineraryItem = {
      ...draft,
      id: editingIndex === null
        ? draft.id ?? createItineraryItemId()
        : currentEvents[editingIndex]?.id ?? draft.id ?? createItineraryItemId(),
      time: arrivalTime || requestedDepartureTime,
      departureTime,
      title: draft.title.trim(),
      desc: trimRichText(draft.desc),
      location: draft.location.trim(),
    };
    const mapCodeLocationChanged = Boolean(previousItem && (
      previousItem.location !== nextEvent.location ||
      previousItem.place?.placeId !== nextEvent.place?.placeId ||
      previousItem.place?.latitude !== nextEvent.place?.latitude ||
      previousItem.place?.longitude !== nextEvent.place?.longitude ||
      (previousItem.mapCode && !nextEvent.mapCode)
    ));
    if (mapCodeLocationChanged) {
      delete nextEvent.mapCodeStatus;
    }
    if (mapCodeLocationChanged && nextEvent.mapCodeSource === "automatic") {
      delete nextEvent.mapCode;
      delete nextEvent.mapCodeSource;
    }
    if (mapCodeLocationChanged && previousItem && previousItem.mapCodeSource === undefined &&
        previousItem.mapCode && !nextEvent.mapCode) {
      nextEvent.mapCode = previousItem.mapCode;
      delete nextEvent.mapCodeSource;
    }
    if (nextEvent.travelKind === "flight") {
      delete nextEvent.travelToNext;
      delete nextEvent.travelModeToNext;
      delete nextEvent.manualTravelDurationMinutes;
    }
    const nextEvents =
      editingIndex === null
        ? [...currentEvents, nextEvent]
        : currentEvents.map((event, index) =>
            index === editingIndex ? nextEvent : event,
          );

    let savedEvents = editingIndex === null
      ? sortItineraryItemsByTime(nextEvents)
      : nextEvents;
    if (editingIndex !== null) {
      savedEvents = invalidateChangedTravelDestinations(currentEvents, savedEvents);
    }
    if (editingIndex !== null && JSON.stringify(currentEvents[editingIndex]) === JSON.stringify(nextEvent)) {
      const released = await releaseEditingLease();
      if (released) {
        releaseFocusedControl();
        setIsFormOpen(false);
        setEditingIndex(null);
        setDraft(createEmptyItineraryDraft());
        setEditClaimError(null);
      }
      return;
    }
    const routeEstimateDiagnostics: RouteEstimateDiagnostic[] = [];
    const weatherOperationRef = nextEvent.id
      ? weatherCardOperationRefsRef.current.get(`${trip.id}:${nextEvent.id}`) ?? weatherCardOperationRefsRef.current.get(`${trip.id}:${draft.id ?? ""}`)
      : undefined;
    if (weatherOperationRef && nextEvent.id) {
      weatherCardOperationRefsRef.current.set(`${trip.id}:${nextEvent.id}`, weatherOperationRef);
      if (draft.id && draft.id !== nextEvent.id) weatherCardOperationRefsRef.current.delete(`${trip.id}:${draft.id}`);
    }
    const routeEstimateSaveOperationRef = weatherOperationRef ?? createRouteDiagnosticOperationRef();

    setIsItemSaving(true);
    setAutoRouteError(null);
    try {
      if (weatherOperationRef && isRouteDiagnosticsActive()) recordDiagnosticEvent({
        domain: "weather",
        event: "weather_show_weather_save_started",
        refs: {
          operationRef: weatherOperationRef,
          tripRef: getRouteDiagnosticTripRef(trip.id) ?? undefined,
          cardRef: getRouteDiagnosticCardRef(nextEvent.id) ?? undefined,
          placeRef: nextEvent.place?.placeId ? getRouteDiagnosticPlaceRef(nextEvent.place.placeId) ?? undefined : undefined,
        },
        data: { source: "itinerary-card-render", stage: "save", requestStatus: "pending", showWeather: nextEvent.showWeather === true },
      });
      const recalculateRouteSegments = async (mergedDaysData: Record<string, ItineraryItem[]>) => {
        const finalDayKey = Object.keys(mergedDaysData).find((key) =>
          mergedDaysData[key].some((item) => item.id === nextEvent.id),
        );
        if (!finalDayKey) return { daysData: mergedDaysData, routeEstimateDiagnostics: [] };
        const finalItems = [...mergedDaysData[finalDayKey]];
        const finalChangedIndex = finalItems.findIndex((item) => item.id === nextEvent.id);
        if (finalChangedIndex < 0) return { daysData: mergedDaysData, routeEstimateDiagnostics: [] };
        const routeSegments = getTravelSegmentsNeedingEstimate(finalItems, finalChangedIndex);
        const recalculatedDiagnostics: RouteEstimateDiagnostic[] = [];
        for (const { originIndex, destinationIndex } of routeSegments) {
          const origin = finalItems[originIndex];
          const destination = finalItems[destinationIndex];
          const mode = getPreferredTravelMode(origin);
          try {
            const estimate = await requestTravelEstimate(origin, destination, mode, Number(finalDayKey), { source: "card-save-auto-route" });
            finalItems[originIndex] = { ...origin, travelModeToNext: mode, travelToNext: estimate };
            recordRouteEstimateDisposition(estimate, "adopted", "card-save-auto-route");
            const diagnostic = createRouteEstimateSaveDiagnostic(estimate, origin, destination, "card-save-auto-route", routeEstimateSaveOperationRef);
            if (diagnostic) recalculatedDiagnostics.push(diagnostic);
          } catch (error) {
            finalItems[originIndex] = withTravelModePreference(origin, mode);
            setAutoRouteError(mode === "transit"
              ? `活動已儲存。${getTransitEstimateFailureMessage(error instanceof RouteFunctionInvokeError ? error.resultKind : null)}`
              : error instanceof Error
                ? `活動已儲存，但自動路線規劃失敗：${error.message}`
                : "活動已儲存，但自動路線規劃暫時無法使用。");
          }
        }
        return {
          daysData: { ...mergedDaysData, [finalDayKey]: finalItems },
          routeEstimateDiagnostics: recalculatedDiagnostics,
        };
      };
      const saveResult = await onSaveTripDetail({
        ...trip,
        content: {
          ...trip.content,
          daysData: {
            ...stableDaysData,
            [dayKey]: savedEvents,
          },
        },
      }, stableDaysData, { routeEstimateDiagnostics, operationRef: weatherOperationRef, recalculateRouteSegments });
      if (!saveResult.localSaved && nextEvent.id) weatherCardOperationRefsRef.current.delete(`${trip.id}:${nextEvent.id}`);
      if (!saveResult.localSaved) throw new Error("目前無法完成行程保存，請確認編輯權限後再試一次。");
      if (weatherOperationRef && isRouteDiagnosticsActive()) recordDiagnosticEvent({
        domain: "weather",
        event: "weather_show_weather_save_completed",
        refs: {
          operationRef: weatherOperationRef,
          tripRef: getRouteDiagnosticTripRef(trip.id) ?? undefined,
          cardRef: getRouteDiagnosticCardRef(nextEvent.id) ?? undefined,
          placeRef: nextEvent.place?.placeId ? getRouteDiagnosticPlaceRef(nextEvent.place.placeId) ?? undefined : undefined,
        },
        data: {
          source: "itinerary-card-render", stage: "save",
          requestStatus: saveResult.cloudSynced ? "success" : saveResult.localSaved ? "pending" : "failed",
          showWeather: nextEvent.showWeather === true,
          localSaved: saveResult.localSaved,
          cloudSynced: saveResult.cloudSynced,
        },
      });
      const isNewConfirmedPlaceCard = editingIndex === null && Boolean(nextEvent.place?.placeId);
      if (isMapCodeEligible && nextEvent.place?.placeId && !isManualMapCode(nextEvent) &&
          (isNewConfirmedPlaceCard || mapCodeLocationChanged)) {
        void runMapCodeConversionForSavedCard(nextEvent);
      }
      resetForm();
    } catch (error) {
      if (weatherOperationRef && isRouteDiagnosticsActive()) recordDiagnosticEvent({
        domain: "weather",
        event: "weather_show_weather_save_completed",
        refs: {
          operationRef: weatherOperationRef,
          tripRef: getRouteDiagnosticTripRef(trip.id) ?? undefined,
          cardRef: getRouteDiagnosticCardRef(nextEvent.id) ?? undefined,
          placeRef: nextEvent.place?.placeId ? getRouteDiagnosticPlaceRef(nextEvent.place.placeId) ?? undefined : undefined,
        },
        data: { source: "itinerary-card-render", stage: "save", requestStatus: "failed", showWeather: nextEvent.showWeather === true, localSaved: false, cloudSynced: false },
      });
      if (nextEvent.id) weatherCardOperationRefsRef.current.delete(`${trip.id}:${nextEvent.id}`);
      setItemSaveError(
        error instanceof Error
          ? `無法儲存行程：${error.message}`
          : "無法儲存行程，請檢查網路後再試一次。",
      );
      requestAnimationFrame(() => {
        focusAndRevealControl("itinerary-item-save-error");
      });
    } finally {
      setIsItemSaving(false);
    }
  };

  const deleteItem = async (index: number) => {
    if (isItemSaving) return;
    const dayKey = String(activeDay);
    const stableDaysData = ensureItineraryDaysDataIds(trip.content.daysData);
    const currentEvents = stableDaysData[dayKey] ?? [];
    const targetEvent = currentEvents[index];
    if (!targetEvent) return;
    if (!canModifyCard(targetEvent.id)) {
      setEditClaimError("此卡片目前由其他裝置編輯，無法刪除；請先重新確認卡片內容。");
      return;
    }
    if (!confirm(`確定刪除「${targetEvent.title}」？`)) return;

    let savedEvents = invalidateChangedTravelDestinations(
      currentEvents,
      currentEvents.filter((_, eventIndex) => eventIndex !== index),
    );
    const routeSegments = getTravelSegmentsAfterDeletion(
      currentEvents,
      savedEvents,
      index,
    );
    const routeEstimateDiagnostics: Array<Exclude<ReturnType<typeof createRouteEstimateSaveDiagnostic>, undefined>> = [];
    const routeEstimateSaveOperationRef = createRouteDiagnosticOperationRef();

    setIsItemSaving(true);
    setAutoRouteError(null);
    try {
      for (const { originIndex, destinationIndex } of routeSegments) {
        const origin = savedEvents[originIndex];
        const destination = savedEvents[destinationIndex];
        const mode = getPreferredTravelMode(origin);

        try {
          const estimate = await requestTravelEstimate(
            origin,
            destination,
            mode,
            activeDay,
            { source: "card-delete-auto-route" },
          );
          savedEvents = savedEvents.map((event, eventIndex) =>
            eventIndex === originIndex
              ? { ...event, travelModeToNext: mode, travelToNext: estimate }
              : event,
          );
          recordRouteEstimateDisposition(estimate, "adopted", "card-delete-auto-route");
          const diagnostic = createRouteEstimateSaveDiagnostic(estimate, origin, destination, "card-delete-auto-route", routeEstimateSaveOperationRef);
          if (diagnostic) routeEstimateDiagnostics.push(diagnostic);
        } catch {
          savedEvents = savedEvents.map((event, eventIndex) => eventIndex === originIndex
            ? withTravelModePreference(event, mode)
            : event);
          // 刪除卡片仍須保留交通方式偏好；路段估算失敗不另外顯示刪除完成提醒。
        }
      }

      const saveResult = await onSaveTripDetail({
        ...trip,
        content: {
          ...trip.content,
          daysData: {
            ...stableDaysData,
            [dayKey]: savedEvents,
          },
        },
      }, stableDaysData, { routeEstimateDiagnostics });
      if (!saveResult.localSaved) {
        setAutoRouteError("卡片刪除未能保存，原行程資料已保留；請確認編輯權限後再試。");
        return;
      }
      resetForm();
    } catch (error) {
      setAutoRouteError(error instanceof Error
        ? `無法完成卡片刪除：${error.message}`
        : "無法完成卡片刪除，請稍後再試。");
    } finally {
      setIsItemSaving(false);
    }
  };

  const renderItemForm = (isInlineEdit: boolean) => {
    const errorIdPrefix = isInlineEdit ? `edit-${editingIndex}` : "create";
    const manualMapCodeValue = draft.mapCodeSource === "manual" ? draft.mapCode ?? "" : "";
    const manualMapCodeError = validateManualMapCode(manualMapCodeValue);

    return (
      <div
        className={isInlineEdit ? "space-y-2" : "mt-3 space-y-2"}
        aria-label={isInlineEdit ? `編輯行程：${draft.title}` : "新增行程"}
      >
        {isInlineEdit && (
          <div className="mb-3 flex items-center justify-between gap-3 border-b border-emerald-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-800">{draft.title || "未命名活動"}</h3>
            </div>
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              <X size={14} /> 取消
            </button>
          </div>
        )}

        {itemSaveError && (
          <p
            id="itinerary-item-save-error"
            tabIndex={-1}
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm leading-relaxed text-rose-700 outline-none focus:ring-2 focus:ring-rose-400"
            role="alert"
          >
            {itemSaveError}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-bold text-slate-600">到達時間</span>
            <input
              id="itinerary-arrival-time-input"
              value={draft.time}
              type="text"
              inputMode="numeric"
              onCompositionStart={() => { itineraryTimeCompositionRef.current = true; }}
              onCompositionEnd={(event) => {
                itineraryTimeCompositionRef.current = false;
                updateArrivalTime(event.currentTarget.value, event.currentTarget);
              }}
              onChange={(event) => updateArrivalTime(event.target.value, event.currentTarget)}
              placeholder="例如 08:00 或 0800"
              aria-invalid={Boolean(timeErrors.arrival)}
              aria-describedby={timeErrors.arrival ? `${errorIdPrefix}-arrival-time-error` : undefined}
              className={`w-full rounded-lg border px-3 py-2 text-base focus:outline-none focus:ring-2 sm:text-sm ${
                timeErrors.arrival
                  ? "border-rose-400 focus:ring-rose-400"
                  : "border-slate-200 focus:ring-emerald-500"
              }`}
            />
            {timeErrors.arrival && (
              <span id={`${errorIdPrefix}-arrival-time-error`} className="block text-xs leading-relaxed text-rose-700">
                {timeErrors.arrival}
              </span>
            )}
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-slate-600">離開時間</span>
            <input
              id="itinerary-departure-time-input"
              value={draft.departureTime ?? ""}
              type="text"
              inputMode="numeric"
              onCompositionStart={() => { itineraryTimeCompositionRef.current = true; }}
              onCompositionEnd={(event) => {
                itineraryTimeCompositionRef.current = false;
                updateDepartureTime(event.currentTarget.value, event.currentTarget);
              }}
              onChange={(event) => updateDepartureTime(event.target.value, event.currentTarget)}
              placeholder="例如 12:20 或 1220"
              aria-invalid={Boolean(timeErrors.departure)}
              aria-describedby={timeErrors.departure ? `${errorIdPrefix}-departure-time-error` : undefined}
              className={`w-full rounded-lg border px-3 py-2 text-base focus:outline-none focus:ring-2 sm:text-sm ${
                timeErrors.departure
                  ? "border-rose-400 focus:ring-rose-400"
                  : "border-slate-200 focus:ring-emerald-500"
              }`}
            />
            {timeErrors.departure && (
              <span id={`${errorIdPrefix}-departure-time-error`} className="block text-xs leading-relaxed text-rose-700">
                {timeErrors.departure}
              </span>
            )}
          </label>
        </div>

        <select
          value={draft.type}
          onChange={(event) => handleTypeChange(event.target.value)}
          aria-label="活動類型"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-emerald-500 sm:text-sm"
        >
          {ITINERARY_TYPE_OPTIONS.map((option) => (
            <option key={option.type} value={option.type}>
              {option.type}
            </option>
          ))}
        </select>

        {(draft.type === "餐飲" || draft.type === "其他") && (
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={isIncludedInTravelCalculation(draft)}
              onChange={(event) =>
                updateDraft({
                  includeInTravelCalculation: event.target.checked,
                  travelToNext: undefined,
                })
              }
            />
            納入交通計算
          </label>
        )}

        {draft.type === "交通" && (
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={draft.travelKind === "flight"}
              onChange={(event) =>
                updateDraft({
                  travelKind: event.target.checked ? "flight" : undefined,
                })
              }
            />
            此活動為航班（不建立機場到機場的地面交通區段）
          </label>
        )}

        <input
          value={draft.title}
          onChange={(event) => updateDraft({ title: event.target.value })}
          placeholder="活動標題"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-emerald-500 sm:text-sm"
        />
        <RichTextColorEditor
          value={draft.desc}
          onChange={(desc) => updateDraft({ desc })}
          placeholder="說明"
          minHeightClassName="min-h-24"
          focusClassName="focus:ring-2 focus:ring-emerald-500"
          textSizeClassName="text-base sm:text-sm"
        />

        <label className="block space-y-1">
          <span className="text-xs font-bold text-slate-600">其他資訊分類捷徑</span>
          <select
            value={draft.otherInfoFolderId ?? ""}
            onChange={(event) => updateDraft({ otherInfoFolderId: event.target.value || undefined })}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-emerald-500 sm:text-sm"
          >
            <option value="">不顯示捷徑</option>
            {otherInfoFolders.map((folder) => (
              <option key={folder.id} value={folder.id}>{folder.title}</option>
            ))}
          </select>
        </label>

        <div className="flex items-stretch gap-2">
          <input
            value={placeInputDraft}
            onChange={(event) => {
              const location = event.target.value;
              setPlaceInputDraft(location);
              updateDraft({
                location,
                place: undefined,
                mapCode: isManualMapCode(draft) ? draft.mapCode : undefined,
                mapCodeSource: isManualMapCode(draft) ? "manual" : undefined,
                mapCodeStatus: undefined,
                travelToNext: undefined,
              });
              setIsPlaceDecisionPending(Boolean(location.trim()));
              setIsPlaceSearchOpen(false);
              setPlaceCandidates([]);
              setPlaceSearchError(null);
            }}
            placeholder="地圖地點"
            className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-emerald-500 sm:text-sm"
          />
          <button
            type="button"
            onClick={openPlaceSearch}
            disabled={!isOnline || isPlaceSearching || placeInputDraft.trim().length < 2}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {isPlaceSearching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            確認地點
          </button>
        </div>
        <div className="mt-1 flex min-h-8 items-center justify-between gap-2">
          <p className={`min-w-0 flex-1 text-xs leading-relaxed ${
            isPlaceDecisionPending
              ? "text-amber-800"
              : "text-slate-500"
          }`}>
            {isConfirmedPlace(draft.place)
              ? "已確認可供路線服務識別的地點。"
              : isPlaceDecisionPending
                ? "地點已變更，請確認正確地點，或明確選擇保留原文字。"
                : draft.location.trim()
                  ? "已選擇文字模式保留"
                  : "可輸入地點並確認，讓系統自動建立交通區段。"}
          </p>
          <button
            type="button"
            onClick={() => setPlaceInputDraft(draft.title.trim())}
            disabled={!draft.title.trim()}
            className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-sky-700 underline underline-offset-2 hover:bg-sky-50 disabled:opacity-40"
          >
            帶入活動標題
          </button>
        </div>

        {isMapCodeEligible && (
          <label className="block space-y-1">
            <input
              id="itinerary-manual-mapcode-input"
              value={manualMapCodeValue}
              onChange={(event) => {
                const value = normalizeManualMapCodeInput(event.target.value);
                updateDraft({
                  mapCode: value || undefined,
                  mapCodeSource: value ? "manual" : undefined,
                  mapCodeStatus: undefined,
                });
              }}
              placeholder="可手動輸入 MapCode"
              aria-label="手動輸入 MapCode"
              aria-invalid={Boolean(manualMapCodeValue && manualMapCodeError)}
              aria-describedby={manualMapCodeValue && manualMapCodeError ? "itinerary-manual-mapcode-error" : undefined}
              className={`w-full rounded-lg border px-3 py-2 text-base focus:outline-none focus:ring-2 sm:text-sm ${
                manualMapCodeValue && manualMapCodeError
                  ? "border-rose-400 focus:ring-rose-400"
                  : "border-slate-200 focus:ring-emerald-500"
              }`}
            />
            {manualMapCodeValue && manualMapCodeError && (
              <span id="itinerary-manual-mapcode-error" className="block text-xs text-rose-700" role="alert">
                {manualMapCodeError}
              </span>
            )}
          </label>
        )}

        {isPlaceSearchOpen && (
          <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" aria-label="確認地點">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-800">確認正確地點</h4>
              <button
                type="button"
                onClick={() => setIsPlaceSearchOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="關閉地點搜尋"
              >
                <X size={16} />
              </button>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              已依輸入內容搜尋。請選擇正確地點，以取得穩定的交通估算；若結果不理想，請調整地點關鍵字後重新搜尋。
            </p>
            {isPlaceSearching && (
              <p className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-emerald-700" role="status">
                <Loader2 size={14} className="animate-spin" /> 正在搜尋「{placeQuery}」…
              </p>
            )}
            {placeSearchError && (
              <p className="mt-2 text-xs text-rose-700" role="alert">{placeSearchError}</p>
            )}
            {placeCandidates.length > 0 && (
              <div className="mt-3 space-y-2">
                {placeCandidates.map((candidate) => (
                  <div key={candidate.placeId} className="rounded-lg border border-slate-200 p-2 hover:border-emerald-300 hover:bg-emerald-50">
                    <button
                      type="button"
                      onClick={() => void confirmPlaceCandidate(candidate)}
                      disabled={isPlaceSearching}
                      className="flex w-full items-start gap-3 text-left disabled:opacity-60"
                    >
                      {placeCandidatePhotos[candidate.placeId] ? (
                        <img
                          src={placeCandidatePhotos[candidate.placeId].photoUri}
                          alt=""
                          width={76}
                          height={76}
                          referrerPolicy="no-referrer"
                          className="h-[76px] w-[76px] shrink-0 rounded-lg object-cover"
                        />
                      ) : isPlacePhotosLoading ? (
                        <span className="h-[76px] w-[76px] shrink-0 animate-pulse rounded-lg bg-slate-100" aria-hidden="true" />
                      ) : (
                        <span className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-lg bg-slate-100 text-emerald-600"><MapPin size={20} /></span>
                      )}
                      <span className="min-w-0 flex-1">
                        <strong className="block text-sm text-slate-800">{candidate.displayName}</strong>
                        {candidate.address && (
                          <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{candidate.address}</span>
                        )}
                        {placeCandidatePhotos[candidate.placeId]?.authorAttributions.length ? (
                          <span className="mt-1 block text-[11px] text-slate-500">
                            照片：{placeCandidatePhotos[candidate.placeId].authorAttributions.map((author) => author.displayName).join("、")}
                          </span>
                        ) : null}
                      </span>
                    </button>
                    <a
                      href={getGoogleMapsPlaceUrl(candidate.displayName, candidate.placeId)}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 flex justify-end text-[11px] font-semibold text-slate-500 hover:text-emerald-700"
                    >
                      在 Google Maps 查看地點資訊 <ExternalLink size={10} className="ml-1" />
                    </a>
                  </div>
                ))}
                <p className="text-right text-xs font-normal text-slate-500" translate="no">Google Maps</p>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                updateDraft({
                  location: draft.location.trim(),
                  place: undefined,
                  mapCode: isManualMapCode(draft) ? draft.mapCode : undefined,
                  mapCodeSource: isManualMapCode(draft) ? "manual" : undefined,
                  mapCodeStatus: undefined,
                });
                setPlaceInputDraft(draft.location.trim());
                setIsPlaceDecisionPending(false);
                setIsPlaceSearchOpen(false);
                setPlaceCandidates([]);
                setPlaceSearchError(null);
              }}
              className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              找不到正確地點，保留原文字
            </button>
          </section>
        )}

        {isConfirmedPlace(draft.place) && (
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={draft.showWeather === true}
              onChange={(event) => {
                const showWeather = event.target.checked;
                const previousShowWeather = draft.showWeather === true;
                const operationRef = isRouteDiagnosticsActive() ? createRouteDiagnosticOperationRef() : null;
                if (operationRef && draft.id) weatherCardOperationRefsRef.current.set(`${trip.id}:${draft.id}`, operationRef);
                if (operationRef) recordDiagnosticEvent({
                  domain: "weather",
                  event: "weather_show_weather_changed",
                  refs: {
                    operationRef,
                    tripRef: getRouteDiagnosticTripRef(trip.id) ?? undefined,
                    cardRef: getRouteDiagnosticCardRef(draft.id) ?? undefined,
                    placeRef: getRouteDiagnosticPlaceRef(draft.place?.placeId) ?? undefined,
                  },
                  data: { source: "itinerary-card-render", previousShowWeather, showWeather, reason: "manual_toggle" },
                });
                updateDraft({ showWeather });
              }}
            />
            顯示天氣
            <span className="text-xs text-slate-400">儲存卡片後才生效</span>
          </label>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={() => void resetForm()}
            disabled={isItemSaving}
            className="min-h-11 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void saveItem()}
            disabled={!draft.title.trim() || isPlaceDecisionPending || isPlaceSearching || isItemSaving}
            className="min-w-0 flex-1 min-h-11 rounded-lg bg-emerald-700 px-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {isItemSaving
              ? "正在儲存並規劃路線…"
              : editingIndex === null
                ? "新增行程"
                : "儲存行程"}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {recoveryError && (
        <div role="alert" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <div className="flex items-center gap-2 font-bold"><TriangleAlert size={18} />行程 Pending Recovery 阻擋</div>
          <p className="mt-1 whitespace-pre-wrap">{recoveryError}</p>
          <p className="mt-1">原始資料已保留；本行程卡片保存與衝突套用已停止，避免覆寫 recovery 資料。</p>
        </div>
      )}
      {itinerarySyncState && !itinerarySyncState.recoveryError && (
        <>
          {itinerarySyncState.status === "pending" && (!isOnline || Boolean(itinerarySyncState.lastError)) && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-sm text-amber-950" role={itinerarySyncState.lastError ? "alert" : "status"} aria-label="行程同步狀態">
              <p className="font-semibold">每日行程修改仍保留於本機，尚未完成雲端確認</p>
              <p className="mt-1 text-xs">{isOnline ? "背景同步未完成；系統不會清除本機待同步資料" : "目前離線；待上線後由系統自動同步"}</p>
              {itinerarySyncState.lastError && <p className="mt-1 whitespace-pre-wrap text-xs">{itinerarySyncState.lastError}</p>}
            </div>
          )}
          {itinerarySyncState.status === "conflict" && (
            <section className="mb-4 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-sm text-amber-950" aria-label="行程同步狀態">
              <ItineraryConflictPanel
                state={itinerarySyncState}
                isOnline={isOnline}
                canResolve={hasEditPermission && !isHistoricalTripReadOnly}
                onChoice={onItineraryResolutionChoice}
                onApply={onApplyItineraryResolution}
              />
            </section>
          )}
        </>
      )}
      <div className="grid grid-cols-5 gap-1.5 mb-6">
        {trip.content.days.map((day, index) => {
          const isActive = activeDay === day;
          const dayDate = getItineraryDayDate(trip.departureDate, day);
          const todayDate = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Taipei",
          }).format(new Date());
          const isToday = dayDate === todayDate;
          const colorClass = getItineraryDayButtonClasses(
            trip.content.days,
            index,
            { isActive, isToday },
          );

          return (
          <button
            key={day}
            onClick={() => handleDayChange(day)}
            aria-current={isActive ? "page" : undefined}
            className={`rounded-lg border px-1 py-2 text-xs font-semibold shadow-sm transition-all ${colorClass}`}
          >
            D{day}{trip.content.showJapaneseWeekday === true && dayDate && (
              <span className="ml-0.5">
                （{getJapaneseWeekdayLabel(dayDate)}）
              </span>
            )}
          </button>
          );
        })}
      </div>
      <div className="mb-4 border-b border-slate-200 pb-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-slate-900">
              {activeDayDate && (
                <>
                  {activeDayDate.slice(5).replace("-", "/")}
                  {activeDayWeekday && `（${activeDayWeekday}）`}
                  {activeDayLunarDate && <span className="text-slate-400">{`（${activeDayLunarDate}）`}</span>}
                </>
              )}
            </h2>
          </div>
          {canManageItinerary && (
            <button
              type="button"
              onClick={toggleManageMode}
              disabled={isClaimingManagedLease || (!isManageMode && editLeaseStatus !== "ready")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                isManageMode
                  ? "bg-slate-900 text-white hover:bg-slate-800"
                  : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {isManageMode ? <X size={14} /> : <Settings2 size={14} />}
              {isManageMode ? "退出" : "管理"}
            </button>
          )}
        </div>
      </div>

      {autoRouteError && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="alert">
          {autoRouteError}
        </p>
      )}
      {routeRefreshNotice && (
        <p className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800" role="status">
          {routeRefreshNotice}
        </p>
      )}

      {((hasRemoteLeaseOnActiveDay && showRemoteLeaseAttemptNotice && !isRemoteLeaseNoticeDismissed) || releasedWaitingCardIds.length > 0) && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-xs leading-relaxed text-amber-900" role="status">
          <p className="font-bold">{hasRemoteLeaseOnActiveDay ? "本日有卡片正在其他裝置編輯" : "卡片已釋放編輯鎖定"}</p>
          <p className="mt-1">{hasRemoteLeaseOnActiveDay
            ? "另一個裝置持有整趟行程編輯權；本端管理、新增、排序、時間調整、複製、修改及刪除均已停止。"
            : "其他裝置已結束對此卡片的編輯。請先退出目前操作，重新確認最新卡片內容；如需再次修改，請重新使用編輯功能。"}</p>
          <button
            type="button"
            onClick={() => {
              setShowRemoteLeaseAttemptNotice(false);
              setIsRemoteLeaseNoticeDismissed(true);
              void editLeaseRefreshRef.current?.();
            }}
            className="mt-2 rounded-md border border-amber-300 bg-white px-3 py-1.5 font-bold text-amber-900"
          >
            重新確認
          </button>
        </div>
      )}

      {(isManageMode || isTimeAdjustmentMode) && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap justify-start gap-2">
              <button
                type="button"
                onClick={() => void refreshCurrentDayRoutes()}
                disabled={!canManageItinerary || !isManageMode || !hasManagedTripLease || isClaimingManagedLease || hasRemoteLeaseOnActiveDay || isFormOpen || isItemSaving || isOrderSaving || isTimeAdjustmentSaving || isCopySaving || isRouteRefreshing || editingIndex !== null || Boolean(activeTravelSegment) || isTimeAdjustmentMode || isOrderMode || currentDayEvents.length < 2}
                className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-bold text-violet-800 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isRouteRefreshing ? "正在重整…" : "重整路線"}
              </button>
              <button
                type="button"
                onClick={startOrderAdjustment}
                disabled={!canManageItinerary || !hasManagedTripLease || isClaimingManagedLease || hasRemoteLeaseOnActiveDay || isFormOpen || isItemSaving || isOrderSaving || isTimeAdjustmentSaving || isCopySaving || isRouteRefreshing || editingIndex !== null || isTimeAdjustmentMode || isOrderMode || currentDayEvents.length < 2}
                className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                調整順序
              </button>
              <button
                type="button"
                onClick={startTimeAdjustment}
                disabled={!canAdjustItineraryTime || !hasManagedTripLease || isClaimingManagedLease || hasRemoteLeaseOnActiveDay || isFormOpen || isItemSaving || isOrderSaving || isTimeAdjustmentSaving || isCopySaving || isRouteRefreshing || editingIndex !== null || isTimeAdjustmentMode || isOrderMode}
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                調整時間
              </button>
              <button
                type="button"
                onClick={isFormOpen && editingIndex === null ? resetForm : startCreateItem}
                disabled={!canManageItinerary || !hasManagedTripLease || isClaimingManagedLease || hasRemoteLeaseOnActiveDay || isItemSaving || isOrderSaving || isTimeAdjustmentSaving || isCopySaving || isRouteRefreshing || (editingIndex !== null && !isFormOpen) || isTimeAdjustmentMode || isOrderMode}
                className={`rounded-lg border px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50 ${
                  isFormOpen && editingIndex === null
                    ? "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    : "border-slate-900 bg-slate-900 text-white hover:bg-slate-800"
                }`}
              >
                {editingIndex !== null
                  ? "卡片編輯中"
                  : isFormOpen
                    ? "取消"
                    : "新增活動"}
              </button>
            </div>
            <h3 className="text-sm font-bold text-slate-800">
              Day {activeDay} 行程管理
            </h3>
          </div>

          {!isSignedIn ? (
            <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600" role="status">
              登入後才能編輯與同步卡片。
            </p>
          ) : isHistoricalTripReadOnly ? (
            <p className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-800" role="status">
              歷史行程目前僅供檢視，無法修改卡片。
            </p>
          ) : !isOnline ? (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800" role="status">
              目前離線，卡片編輯鎖無法驗證；重新連線後才能編輯。
            </p>
          ) : !hasEditPermission ? (
            <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600" role="status">
              目前帳號沒有此行程的編輯權限。
            </p>
          ) : editLeaseStatus === "loading" ? (
            <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600" role="status">
              正在確認其他裝置的卡片編輯狀態…
            </p>
          ) : editLeaseStatus === "error" ? (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800" role="status">
              無法確認卡片編輯鎖定狀態，暫時不能編輯。
              <button type="button" onClick={() => void editLeaseRefreshRef.current?.()} className="ml-2 underline">
                重新確認
              </button>
            </p>
          ) : null}

          {editClaimError && (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800" role="status">
              {editClaimError}
            </p>
          )}
          {editLeaseError && canManageItinerary && (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800" role="status">
              {editLeaseError}
              <button type="button" onClick={() => void editLeaseRefreshRef.current?.()} className="ml-2 underline">
                重新確認
              </button>
            </p>
          )}
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
            新增依到達時間排序；編輯時間不改卡片順序。
          </p>

          {isOrderMode && (
            <section className="mt-3 rounded-xl border border-sky-200 bg-sky-50/60 p-3" aria-label="調整順序模式">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-sky-900">調整順序</h4>
                  <p className="mt-1 text-xs leading-relaxed text-sky-800">移動行程卡片只會改變排列順序，不會修改原本時間。儲存後可再預覽依新順序重新計算的時間。</p>
                </div>
                <span className="shrink-0 rounded-full bg-white px-2 py-1 text-xs font-bold text-sky-700">草稿</span>
              </div>
              {orderSaveError && <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">{orderSaveError}</p>}
              <div className="mt-3 flex justify-end gap-2">
                <button type="button" onClick={resetOrder} disabled={isOrderSaving} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">取消</button>
                <button type="button" onClick={() => void saveOrder()} disabled={isOrderSaving} className="rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-50">{isOrderSaving ? "正在儲存…" : "儲存順序"}</button>
              </div>
            </section>
          )}

          {showOrderSaved && (
            <section className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3" aria-label="順序儲存完成" role="status">
              <p className="text-sm font-bold text-emerald-900">順序已儲存</p>
              <p className="mt-1 text-xs leading-relaxed text-emerald-800">原本到達與離開時間均未變更；如需調整時間，請使用獨立的「調整時間」功能。</p>
              <div className="mt-3 flex justify-end">
                <button type="button" onClick={() => setShowOrderSaved(false)} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">完成</button>
              </div>
            </section>
          )}

          {copySuccess && (
            <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800" role="status">{copySuccess}</p>
          )}
          {timeAdjustmentSaveNotice && (
            <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800" role="status">{timeAdjustmentSaveNotice}</p>
          )}

          {isTimeAdjustmentMode && (
            <section className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3" aria-label="時間調整模式">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-emerald-900">
                    時間調整模式
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-emerald-800">
                    選擇起點，預覽後續時間
                  </p>
                </div>
                <button type="button" onClick={resetTimeAdjustment} className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50">退出</button>
              </div>
              {timeAdjustmentStartIndex !== null && (
                <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <label className="space-y-1">
                    <span className="text-xs font-bold text-slate-700">新的到達時間</span>
                    <input
                      id="time-adjustment-arrival"
                      value={timeAdjustmentArrival}
                      type="text"
                      inputMode="numeric"
                      onCompositionStart={() => { timeAdjustmentCompositionRef.current = true; }}
                      onCompositionEnd={(event) => {
                        timeAdjustmentCompositionRef.current = false;
                        const nextValue = formatTimeInput(event.currentTarget.value, timeAdjustmentArrival, false);
                        setTimeAdjustmentArrival(nextValue);
                        setTimeAdjustmentResult(null);
                        setTimeAdjustmentSaveError(null);
                        if (nextValue !== event.currentTarget.value) restoreTimeCaret(event.currentTarget, nextValue);
                      }}
                      onChange={(event) => {
                        const nextValue = formatTimeInput(event.target.value, timeAdjustmentArrival, timeAdjustmentCompositionRef.current);
                        setTimeAdjustmentArrival(nextValue);
                        setTimeAdjustmentResult(null);
                        setTimeAdjustmentSaveError(null);
                        if (nextValue !== event.target.value) restoreTimeCaret(event.currentTarget, nextValue);
                      }}
                      placeholder="例如 09:50 或 0950"
                      aria-invalid={Boolean(timeAdjustmentSaveError?.includes("到達時間格式有誤"))}
                      aria-describedby={timeAdjustmentSaveError?.includes("到達時間格式有誤") ? "time-adjustment-time-format-error" : undefined}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-base focus:outline-none focus:ring-2 sm:text-sm ${timeAdjustmentSaveError?.includes("到達時間格式有誤") ? "border-rose-400 focus:ring-rose-400" : "border-emerald-200 focus:ring-emerald-500"}`}
                    />
                    {timeAdjustmentSaveError?.includes("到達時間格式有誤") && <span id="time-adjustment-time-format-error" className="block text-xs leading-relaxed text-rose-700" role="alert">{timeAdjustmentSaveError}</span>}
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-bold text-slate-700">新的離開時間</span>
                    <input
                      id="time-adjustment-departure"
                      value={timeAdjustmentDeparture}
                      type="text"
                      inputMode="numeric"
                      onCompositionStart={() => { timeAdjustmentCompositionRef.current = true; }}
                      onCompositionEnd={(event) => {
                        timeAdjustmentCompositionRef.current = false;
                        const nextValue = formatTimeInput(event.currentTarget.value, timeAdjustmentDeparture, false);
                        setTimeAdjustmentDeparture(nextValue);
                        setTimeAdjustmentResult(null);
                        setTimeAdjustmentSaveError(null);
                        if (nextValue !== event.currentTarget.value) restoreTimeCaret(event.currentTarget, nextValue);
                      }}
                      onChange={(event) => {
                        const nextValue = formatTimeInput(event.target.value, timeAdjustmentDeparture, timeAdjustmentCompositionRef.current);
                        setTimeAdjustmentDeparture(nextValue);
                        setTimeAdjustmentResult(null);
                        setTimeAdjustmentSaveError(null);
                        if (nextValue !== event.target.value) restoreTimeCaret(event.currentTarget, nextValue);
                      }}
                      placeholder="例如 10:30 或 1030"
                      aria-invalid={Boolean(timeAdjustmentSaveError?.includes("離開時間格式有誤"))}
                      aria-describedby={timeAdjustmentSaveError?.includes("離開時間格式有誤") ? "time-adjustment-departure-format-error" : undefined}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-base focus:outline-none focus:ring-2 sm:text-sm ${timeAdjustmentSaveError?.includes("離開時間格式有誤") ? "border-rose-400 focus:ring-rose-400" : "border-emerald-200 focus:ring-emerald-500"}`}
                    />
                    {timeAdjustmentSaveError?.includes("離開時間格式有誤") && <span id="time-adjustment-departure-format-error" className="block text-xs leading-relaxed text-rose-700" role="alert">{timeAdjustmentSaveError}</span>}
                  </label>
                  <button type="button" onClick={() => void prepareTimeAdjustment()} disabled={isTimeAdjustmentLoading} className="self-end rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60">
                    {isTimeAdjustmentLoading ? "正在計算…" : "預覽調整"}
                  </button>
                </div>
              )}
              {timeAdjustmentResult && (
                <div id="time-adjustment-result" tabIndex={-1} className="mt-3 rounded-lg border border-emerald-100 bg-white p-3 outline-none focus:ring-2 focus:ring-emerald-500">
                  {timeAdjustmentResult.blocker ? (
                    <div className="space-y-3">
                      <p className="text-xs leading-relaxed text-rose-700" role="alert">⚠️ {timeAdjustmentResult.blocker.message}</p>
                      {[...timeAdjustmentSourceItems].map((acceptedEvent) => {
                        const acceptedTime = acceptedEvent.id
                          ? acceptedTimeAdjustmentValues.get(acceptedEvent.id)
                          : undefined;
                        const manualTime = acceptedEvent.id
                          ? manualTimeAdjustmentValues.get(acceptedEvent.id)
                          : undefined;
                        const fixedTime = acceptedTime ?? manualTime;
                        if (!acceptedEvent.id || !fixedTime) return null;
                        return (
                          <div key={acceptedEvent.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                            <span>{acceptedEvent.title}｜{acceptedTime ? "已接受" : "手動保留"}：到達 {fixedTime.time} → 離開 {fixedTime.departureTime}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setAcceptedTimeAdjustmentValues((accepted) => {
                                  const next = new Map(accepted);
                                  next.delete(acceptedEvent.id!);
                                  return next;
                                });
                                setManualTimeAdjustmentValues((manual) => {
                                  const next = new Map(manual);
                                  next.delete(acceptedEvent.id!);
                                  return next;
                                });
                                setTimeAdjustmentResult(null);
                              }}
                              className="rounded-md border border-amber-300 bg-white px-2 py-1 font-bold"
                            >
                              取消固定時間
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-3 text-sm text-slate-700">
                      {timeAdjustmentResult.items.slice(timeAdjustmentStartIndex ?? 0).map((event, index) => {
                        const absoluteIndex = (timeAdjustmentStartIndex ?? 0) + index;
                        const originalEvent = timeAdjustmentSourceItems[absoluteIndex];
                        const segment = timeAdjustmentResult.segments.find((entry) => entry.destinationIndex === absoluteIndex);
                        const isIncluded = isIncludedInTravelCalculation(event);
                        const changed = Boolean(
                          originalEvent &&
                          (originalEvent.time !== event.time ||
                            (originalEvent.departureTime || originalEvent.time) !==
                              (event.departureTime || event.time)),
                        );
                        return <Fragment key={event.id ?? `legacy-${activeDay}-${absoluteIndex}`}>
                          {segment?.kind === "manual" ? (
                            <div className="border-y border-slate-100 py-2 text-xs text-slate-600">人工估算｜{segment.durationMinutes} 分鐘</div>
                          ) : segment?.kind === "estimate" ? (
                            <div className="border-y border-slate-100 py-2 text-xs text-slate-600"><span className="inline-flex items-center gap-1 font-bold"><MaterialTravelModeIcon mode={segment.estimate.mode} />{getTravelModeLabel(segment.estimate.mode)}</span>｜約 {formatTravelDuration(segment.estimate.durationSeconds)}｜{formatTravelDistance(segment.estimate.distanceMeters)}</div>
                          ) : null}
                          <div className="rounded-lg border border-slate-100 p-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-slate-800">{event.title || "未命名活動"}</p>
                                {!isIncluded ? (
                                  <p className="mt-1 text-xs text-slate-500">不納入交通計算，時間保持不變</p>
                                ) : changed ? (
                                  <>
                                    <p className="mt-1 text-xs text-slate-500">原時間：到達 {originalEvent?.time || "—"} → 離開 {originalEvent?.departureTime || originalEvent?.time || "—"}</p>
                                    <p className="mt-0.5 text-xs font-semibold text-emerald-700">建議：到達 {event.time || "—"} → 離開 {event.departureTime || event.time || "—"}</p>
                                  </>
                                ) : (
                                  <p className="mt-1 text-xs text-slate-500">維持不變｜到達 {originalEvent?.time || "—"} → 離開 {originalEvent?.departureTime || originalEvent?.time || "—"}</p>
                                )}
                              </div>
                              {isIncluded && changed && (
                                <div className="flex flex-wrap justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!event.id) return;
                                      setAcceptedTimeAdjustmentValues((accepted) => {
                                        const next = new Map(accepted);
                                        if (next.has(event.id!)) next.delete(event.id!);
                                        else next.set(event.id!, { time: event.time, departureTime: event.departureTime || event.time });
                                        return next;
                                      });
                                    }}
                                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${event.id && acceptedTimeAdjustmentValues.has(event.id) ? "bg-emerald-700 text-white" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"}`}
                                  >
                                    {event.id && acceptedTimeAdjustmentValues.has(event.id) ? "取消接受" : "接受"}
                                  </button>
                                  {event.id && manualTimeAdjustmentValues.has(event.id) && (
                                    <button
                                      type="button"
                                      onClick={() => setManualTimeAdjustmentValues((manual) => {
                                        const next = new Map(manual);
                                        next.delete(event.id!);
                                        return next;
                                      })}
                                      className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
                                    >
                                      取消手動保留
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setManualTimeAdjustmentIndex(absoluteIndex);
                                      setManualTimeAdjustmentArrival(event.time);
                                      setTimeAdjustmentSaveError(null);
                                    }}
                                    className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
                                  >
                                    調整到達時間
                                  </button>
                                </div>
                              )}
                            </div>
                            {manualTimeAdjustmentIndex === absoluteIndex && (
                              <div className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-[1fr_auto_auto]">
                                <input
                                  value={manualTimeAdjustmentArrival}
                                  onChange={(changeEvent) => setManualTimeAdjustmentArrival(changeEvent.target.value)}
                                  placeholder="例如 14:30"
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setManualTimeAdjustmentIndex(null);
                                    setManualTimeAdjustmentArrival("");
                                    setTimeAdjustmentSaveError(null);
                                  }}
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600"
                                >
                                  取消
                                </button>
                                <button
                                  type="button"
                                  onClick={confirmManualTimeAdjustment}
                                  className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                                >
                                  確認調整
                                </button>
                              </div>
                            )}
                          </div>
                        </Fragment>;
                      })}
                    </div>
                  )}
                  {timeAdjustmentSaveError && <p className="mt-3 text-xs text-rose-700" role="alert">{timeAdjustmentSaveError}</p>}
                  <div className="mt-3 flex justify-end gap-2">
                    <button type="button" onClick={resetTimeAdjustment} disabled={isTimeAdjustmentSaving} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">取消調整</button>
                    <button type="button" onClick={() => void applyTimeAdjustment()} disabled={Boolean(timeAdjustmentResult.blocker) || isTimeAdjustmentSaving} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">{isTimeAdjustmentSaving ? "正在套用…" : "套用調整"}</button>
                  </div>
                </div>
              )}
              {timeAdjustmentSaveError && !timeAdjustmentResult && <p id="time-adjustment-result" tabIndex={-1} className="mt-3 text-xs text-rose-700" role="alert">{timeAdjustmentSaveError}</p>}
            </section>
          )}
        </div>
      )}

      {isFormOpen && editingIndex === null && (
        <div ref={createFormRef} className="mt-3 scroll-mt-2">
          {renderItemForm(false)}
        </div>
      )}

      {displayedDayEvents.length > 0 ? (
        <DndContext sensors={orderSensors} collisionDetection={closestCenter} onDragEnd={handleOrderDragEnd}>
        <SortableContext
          items={displayedDayEvents.map(({ event, originalIndex }) => event.id ?? `legacy-${activeDay}-${originalIndex}`)}
          strategy={verticalListSortingStrategy}
        >
        <div>
          {displayedDayEvents.map(({ event, originalIndex }, sortedIndex) => {
            const nextEntry = displayedDayEvents[sortedIndex + 1];
            const nextEvent = nextEntry?.event;
            const nextTravelEntry = isIncludedInTravelCalculation(event)
              ? displayedDayEvents
                  .slice(sortedIndex + 1)
                  .find(({ event: candidate }) => isIncludedInTravelCalculation(candidate))
              : undefined;
            const nextTravelEvent = nextTravelEntry?.event;
            const sortableId = event.id ?? `legacy-${activeDay}-${originalIndex}`;
            const hasEligiblePlaces = Boolean(
              nextTravelEvent &&
                hasDistinctConfirmedPlaces(event, nextTravelEvent) &&
                !isFlightConnection(event, nextTravelEvent),
            );
            const estimate = nextTravelEvent
              ? getSavedTravelEstimate(event, nextTravelEvent, "itinerary-card-render")
              : null;
            const preferredMode = getPreferredTravelMode(event);
            const hasManualTravelDuration = Number.isSafeInteger(event.manualTravelDurationMinutes) &&
              (event.manualTravelDurationMinutes ?? 0) > 0;
            const hasSavedTravelPreference = Boolean(event.travelModeToNext || event.travelToNext || hasManualTravelDuration);
            const warning = nextTravelEvent
              ? getTravelTimeWarning(event, nextTravelEvent, estimate)
              : null;
            const hasVisibleCover = Boolean(
              event.coverPhoto && Boolean(coverUrls[event.coverPhoto.storagePath]) && !failedCoverPaths.has(event.coverPhoto.storagePath),
            );
            const linkedOtherInfoFolder = event.otherInfoFolderId
              ? otherInfoFolders.find(
                (folder) => folder.id === event.otherInfoFolderId,
              )
              : undefined;

            return (
            <Fragment key={sortableId}>
            <SortableCard
              id={sortableId}
              disabled={!isOrderMode || (canUseEditLeases && editLeaseStatus !== "ready")}
              onKeyboardMove={(direction) => setOrderDraft((items) => moveItineraryItem(items, sortableId, direction))}
            >
            {(dragHandle) => <article
              ref={editingIndex === originalIndex ? editingCardRef : undefined}
              className={`rounded-xl border bg-white p-4 shadow-sm ${
                editingIndex === originalIndex
                  ? "border-emerald-300 ring-2 ring-emerald-100"
                  : "border-slate-200/60"
              }`}
            >
              {isFormOpen && editingIndex === originalIndex ? (
                renderItemForm(true)
              ) : (
                <>
              {event.showWeather === true && (
                <div
                  ref={(node) => {
                    if (!node || !isRouteDiagnosticsActive() || !event.id || !event.place?.placeId) return;
                    const storedWeather = weatherByCardId[event.id];
                    const identityMatched = Boolean(storedWeather && storedWeather.place_id === event.place.placeId && storedWeather.forecast_date === activeDayDate);
                    const rect = node.getBoundingClientRect();
                    const style = window.getComputedStyle(node);
                    const visible = node.isConnected && rect.width > 0 && rect.height > 0 &&
                      style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0;
                    const weatherMeta = weatherEffectMetaRef.current;
                    const generation = weatherMeta?.generationsByCard.get(event.id) ?? weatherMeta?.generation ?? 0;
                    const effectRef = weatherMeta?.effectRefsByCard.get(event.id) ?? weatherMeta?.effectRef;
                    recordDiagnosticEvent({
                      domain: "weather",
                      event: "weather_ui_render_committed",
                      refs: {
                        effectRef: effectRef ?? undefined,
                        generation,
                        operationRef: weatherMeta?.operationRefsByCard.get(event.id) ?? undefined,
                        edgeRequestId: weatherMeta?.edgeRequestIdsByCard.get(event.id) ?? undefined,
                        tripRef: getRouteDiagnosticTripRef(trip.id) ?? undefined,
                        cardRef: getRouteDiagnosticCardRef(event.id) ?? undefined,
                        placeRef: getRouteDiagnosticPlaceRef(event.place.placeId) ?? undefined,
                        targetRef: storedWeather?.diagnostic_requested_target_ref ?? storedWeather?.diagnostic_target_ref ?? getRouteDiagnosticTargetRef(`${event.id}|${event.place.placeId}|${activeDayDate}|${event.time ?? ""}|${event.departureTime ?? event.time ?? ""}`) ?? undefined,
                        correlationId: storedWeather?.trace_id ?? undefined,
                        providerGroupRef: storedWeather?.provider_group_ref ?? undefined,
                      },
                      dedupeKey: `weather-ui-commit:${generation}:${trip.id}:${event.id}:${activeDayDate}`,
                      data: {
                        source: "itinerary-card-render",
                        requestStatus: storedWeather?.status === "fresh" || storedWeather?.status === "stale" ? "success" : storedWeather?.status === "waiting" ? "pending" : storedWeather?.status === "unavailable" ? "unavailable" : storedWeather ? "skipped" : "missing",
                        resultStatus: storedWeather?.status ?? "unknown",
                        resultPresent: Boolean(storedWeather?.weather),
                        hasWeather: Boolean(storedWeather?.weather),
                        identityMatched,
                        targetRefEchoed: storedWeather?.diagnostic_target_ref_echoed ?? false,
                        domConnected: node.isConnected,
                        visible,
                      },
                    });
                  }}
                  className="mb-3 rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-slate-700"
                  aria-live="polite"
                >
                  {(() => {
                    const storedWeather = weatherByCardId[event.id ?? ""];
                    const weather = storedWeather?.place_id && event.place?.placeId &&
                      storedWeather.place_id === event.place.placeId && storedWeather.forecast_date === activeDayDate
                      ? storedWeather
                      : undefined;
                    const forecast = weather?.weather;
                    const description = getWeatherDescription(forecast?.weather_code);
                    const isLongRangeForecastWithWeather = Boolean(
                      forecast && weather && isLongRangeForecast(weather.forecast_date, weather.timezone),
                    );
                    const reminders = getWeatherReminders(forecast, isLongRangeForecastWithWeather);
                    let statusMessage = weather?.message ?? "天氣預報系統異常，請通知系統管理員處理";
                    if (!isOnline) {
                      statusMessage = weather?.weather ? "網路離線中，目前顯示的是歷史資料" : "網路離線中，恢復網路後將嘗試自動更新";
                    } else if (weather?.status === "waiting") {
                      statusMessage = "請稍後，系統將嘗試自動更新";
                    } else if (weather?.diagnostic_code === "WEATHER_REFRESH_COOLDOWN") {
                      statusMessage = "請稍後，系統將在 1 小時內嘗試自動更新";
                    } else if (weather?.status === "long_range" && weather.forecast_date) {
                      const dateParts = new Intl.DateTimeFormat("en-CA", { timeZone: weather.timezone || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
                      const part = (type: string) => dateParts.find((entry) => entry.type === type)?.value ?? "";
                      const destinationToday = part("year") + "-" + part("month") + "-" + part("day");
                      const daysAhead = Math.round((Date.parse(weather.forecast_date + "T00:00:00Z") - Date.parse(destinationToday + "T00:00:00Z")) / 86400000);
                      statusMessage = "目前尚未開放天氣預報，預計 " + Math.max(1, daysAhead - 11) + " 天後提供";
                    } else if (weather?.status === "long_range") {
                      statusMessage = "目前尚未開放天氣預報，請稍後再確認";
                    } else if (weather?.status === "ineligible") {
                      statusMessage = "預報已超過有效期限，系統已停止更新天氣資料";
                    } else if (weather?.status === "unavailable") {
                      statusMessage = "天氣預報系統異常，請通知系統管理員處理";
                    }
                    return (
                      <>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          {forecast ? (
                            <>
                              <span className="font-semibold">{description.icon} {description.label}</span>
                              {typeof forecast.temperature_2m_min === "number" && typeof forecast.temperature_2m_max === "number" && (
                                <span>{Math.round(forecast.temperature_2m_min)}°C–{Math.round(forecast.temperature_2m_max)}°C</span>
                              )}
                              {typeof forecast.precipitation_probability_max === "number" && (
                                <span>降雨機率 {forecast.precipitation_probability_max}%</span>
                              )}
                            </>
                          ) : (
                            <details className="weather-status-disclosure relative max-w-full" data-weather-status-disclosure>
                              <summary aria-label="查看天氣狀態詳情" title="查看天氣狀態詳情" className="flex h-6 min-w-8 cursor-pointer list-none items-center justify-center rounded-md px-2 text-slate-500 hover:bg-slate-200/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600">⋯</summary>
                              <div className="absolute left-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] break-words rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-xs font-normal text-slate-700 shadow-lg">
                                {statusMessage}
                              </div>
                            </details>
                          )}
                          {weather?.weather && weather.fetched_at && (
                            <span className="text-slate-500">
                              最後更新：{new Intl.DateTimeFormat("zh-TW", {
                                year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
                                hour12: false, timeZone: weather.timezone || "UTC",
                              }).format(new Date(weather.fetched_at))}（{getWeatherTimezoneLabel(weather.timezone)}）
                            </span>
                          )}
                          {reminders.length > 0 && (
                            <div className="w-full font-medium text-amber-800">
                              {reminders.length === 1 ? (
                                <ul className="list-inside list-disc">
                                  {reminders.map((reminder) => <li key={reminder}>{reminder}</li>)}
                                </ul>
                              ) : (
                                <details>
                                  <summary className="cursor-pointer">還有多項提醒</summary>
                                  <ul className="mt-1 list-inside list-disc">
                                    {reminders.map((reminder) => <li key={reminder}>{reminder}</li>)}
                                  </ul>
                                </details>
                              )}
                            </div>
                          )}
                          {(() => {
                            const weathernewsUrl = getWeathernewsForecastUrl(weather);
                            if (!forecast && !weathernewsUrl) return null;
                            return (
                              <div className="flex items-center gap-3">
                                {forecast && (
                                  <details className="weather-source-disclosure relative" data-weather-source-disclosure>
                                    <summary className="cursor-pointer list-none font-semibold text-emerald-700 underline underline-offset-2">資料來源</summary>
                                    <div className="absolute left-0 right-auto z-20 mt-1 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 break-words rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg sm:left-auto sm:right-0">
                                      <a href="https://open-meteo.com/?utm_source=chatgpt.com" target="_blank" rel="noreferrer" className="text-emerald-700 underline underline-offset-2">天氣資料來源：Open-Meteo.com</a>
                                      <p>依 <a href="https://creativecommons.org/licenses/by/4.0/?utm_source=chatgpt.com" target="_blank" rel="noreferrer" className="text-emerald-700 underline underline-offset-2">CC BY 4.0 國際授權條款</a> 授權使用。</p>
                                      <span>資料已經過整理、翻譯及格式調整。</span>
                                    </div>
                                  </details>
                                )}
                                {weathernewsUrl && (
                                  <a href={weathernewsUrl} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline underline-offset-2">
                                    Weathernews 預報
                                  </a>
                                )}
                              </div>
                            );
                          })()}
                          </div>
                      </>
                    );
                  })()}
                </div>
              )}
              {isOrderMode && (
                <div className="mb-3 flex items-center justify-between gap-3 border-b border-sky-100 pb-3">
                  <span className="text-xs font-bold text-sky-700">第 {sortedIndex + 1} 站</span>
                  <div className="flex shrink-0 items-center gap-1">
                    {dragHandle}
                    <button
                      type="button"
                      onClick={() => setOrderDraft((items) => moveItineraryItem(items, sortableId, -1))}
                      disabled={sortedIndex === 0}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-sky-100 hover:text-sky-800 disabled:opacity-30"
                      aria-label={`上移「${event.title || "未命名活動"}」`}
                      title="上移"
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderDraft((items) => moveItineraryItem(items, sortableId, 1))}
                      disabled={sortedIndex === displayedDayEvents.length - 1}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-sky-100 hover:text-sky-800 disabled:opacity-30"
                      aria-label={`下移「${event.title || "未命名活動"}」`}
                      title="下移"
                    >
                      <ArrowDown size={15} />
                    </button>
                  </div>
                </div>
              )}
              <div className={hasVisibleCover ? "flex min-w-0 items-start gap-3" : "min-w-0"}>
                {hasVisibleCover && event.coverPhoto && (
                  <div className="w-[76px] shrink-0">
                    <button
                      type="button"
                      onClick={(clickEvent) => openPhotoViewer({
                        url: getCoverPublicUrl(event.coverPhoto!.storagePath),
                        alt: `${event.title || "行程"}照片`,
                        sourceLabel: event.coverPhoto!.source === "wikimedia-commons" ? "Wikimedia Commons" : "自行上傳",
                        ...(event.coverPhoto!.source === "wikimedia-commons" ? {
                          sourcePageUrl: event.coverPhoto!.sourcePageUrl,
                          creator: event.coverPhoto!.creator,
                          credit: event.coverPhoto!.credit,
                          license: event.coverPhoto!.license,
                          licenseUrl: event.coverPhoto!.licenseUrl,
                        } : {}),
                        transformation: event.coverPhoto!.transformation,
                      }, clickEvent.currentTarget)}
                      className="block rounded-lg outline-none ring-emerald-500 focus:ring-2"
                      aria-label={`放大檢視「${event.title || "行程"}」照片`}
                    >
                      <img
                        src={getCoverPublicUrl(event.coverPhoto.storagePath)}
                        alt=""
                        width={76}
                        height={76}
                        loading="lazy"
                        className="h-[76px] w-[76px] rounded-lg bg-slate-100 object-cover"
                        onError={() => setFailedCoverPaths((paths) => new Set(paths).add(event.coverPhoto!.storagePath))}
                      />
                    </button>
                    {event.coverPhoto.source === "wikimedia-commons" ? (
                      <a
                        href={event.coverPhoto.sourcePageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 block text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        照片來源 ↗
                      </a>
                    ) : null}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    {event.time ? (
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-slate-500">
                        <span>到達 {event.time}</span>
                        <span className="text-slate-300" aria-hidden="true">→</span>
                        <span>離開 {event.departureTime || event.time}</span>
                      </div>
                    ) : <span />}
                    <span className={`shrink-0 rounded border px-2 py-0.5 text-xs font-semibold ${event.typeColor}`}>
                      {event.type}
                    </span>
                  </div>
                  <h3 className="break-words text-lg font-bold text-slate-800">
                    {event.title}
                  </h3>
                </div>
              </div>
              <div className="mt-3">
                <CollapsibleItineraryDescription
                  key={`${sortableId}-${event.desc ?? ""}`}
                  value={event.desc}
                  actions={(() => {
                    const hasMapLocation = isConfirmedPlace(event.place);
                    return hasMapLocation || isManualMapCode(event) || linkedOtherInfoFolder || (isManageMode && mapCodeUiStateByCardId[event.id ?? ""] === "pending") ? (
                    <>
                      {(() => {
                        const hasMapLocation = isConfirmedPlace(event.place);
                        const optimisticValue = persistedMapCodeByCardId[event.id ?? ""];
                        const uiState = event.mapCodeStatus === "rejected"
                          ? "rejected"
                          : mapCodeUiStateByCardId[event.id ?? ""];
                        const hasSavedOriginalCoordinates = Number.isFinite(event.place?.latitude) &&
                          event.place!.latitude! >= -90 && event.place!.latitude! <= 90 &&
                          Number.isFinite(event.place?.longitude) &&
                          event.place!.longitude! >= -180 && event.place!.longitude! <= 180;
                        const mapCodeValue = event.mapCodeSource !== "manual" && optimisticValue && event.place?.placeId && optimisticValue.placeId === event.place.placeId
                          ? optimisticValue.value
                          : event.mapCode;
                        const displayMapCodeValue = !isManualMapCode(event) && !hasSavedOriginalCoordinates
                          ? undefined
                          : mapCodeValue;
                        const hasPreservedLegacyMapCode = typeof event.mapCode === "string" &&
                          event.mapCode.length > 0 && event.mapCodeSource === undefined;
                        if ((isManualMapCode(event) || hasPreservedLegacyMapCode || uiState !== "rejected") &&
                            (hasMapLocation || isManualMapCode(event)) && displayMapCodeValue) {
                          return (
                            <a
                              href={buildMapionMapCodeSearchUrl(displayMapCodeValue!)}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-mapcode-row
                              data-mapcode-value
                              data-mapcode-link
                              className="min-w-0 break-all text-[1.125rem] font-semibold tracking-wide text-slate-700 underline decoration-slate-300 underline-offset-2 hover:text-emerald-700"
                            >
                              {displayMapCodeValue}
                            </a>
                          );
                        }
                        if (hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && uiState === "pending") {
                          return <span className="text-slate-500" role="status" aria-live="polite">轉換中</span>;
                        }
                        if (hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && uiState === "failed") {
                          return (
                            <span className="flex min-w-0 flex-wrap items-center gap-2 text-amber-700">
                              <span role="status">MapCode 轉換失敗</span>
                              {isMobileEnvironment ? (
                                <a href="#" data-mapcode-retry-row onClick={(clickEvent) => { clickEvent.preventDefault(); handleMapCodeRetry(event); }}
                                  className="font-semibold underline underline-offset-2">
                                  請在電腦版瀏覽器下再次嘗試
                                </a>
                              ) : (
                                <button type="button" data-mapcode-retry-row onClick={() => void runMapCodeConversionForSavedCard(event)}
                                  className="font-semibold underline underline-offset-2">
                                  重新轉換
                                </button>
                              )}
                            </span>
                          );
                        }
                        if (uiState === "coordinates-missing") {
                          return <span className="text-amber-700" role="status">請編輯卡片並重新確認地點，才能安全轉換 MapCode。</span>;
                        }
                        if (uiState === "setup-required") return null;
                        if (hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && isMapCodeEligible && !event.mapCodeStatus && !uiState && !isMobileEnvironment) {
                          return (
                            <button type="button" data-mapcode-retry-row onClick={() => void runMapCodeConversionForSavedCard(event)}
                              className="text-slate-500 underline underline-offset-2 hover:text-emerald-700">
                              重新轉換
                            </button>
                          );
                        }
                        if (hasMapLocation && isSuperAdmin && !isManageMode && !isOrderMode && isMapCodeEligible && !event.mapCodeStatus && !uiState && isMobileEnvironment) {
                          return (
                            <a href="#" data-mapcode-retry-row onClick={(clickEvent) => { clickEvent.preventDefault(); handleMapCodeRetry(event); }}
                              className="font-semibold text-emerald-700 underline underline-offset-2">
                              請在電腦版瀏覽器下再次嘗試
                            </a>
                          );
                        }
                        return null;
                      })()}
                      <div className="ml-auto flex min-h-8 flex-wrap items-center justify-end gap-2">
                        {linkedOtherInfoFolder && (
                          <button
                            type="button"
                            onClick={() => onOpenOtherInfoFolder(linkedOtherInfoFolder.id)}
                            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-sky-50 px-3 text-xs font-bold text-sky-700 transition-colors hover:bg-sky-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                          >
                            <FolderOpen size={14} /> {linkedOtherInfoFolder.title}
                          </button>
                        )}
                        {event.location && hasMapLocation && (
                          <button
                            type="button"
                            onClick={() => handlePlaceBrowse(event.location!, event.place)}
                            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-slate-100 px-3 text-xs font-bold text-slate-600 transition-colors hover:bg-emerald-50 hover:text-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          >
                            <MapPin size={14} className="text-emerald-600" /> 查看地圖
                          </button>
                        )}
                      </div>
                    </>
                    ) : undefined;
                  })()}
                />
              </div>
              {(isManageMode || isOrderMode || (isSuperAdmin && mapCodeUiStateByCardId[event.id ?? ""] === "setup-required")) && (
              <div data-mapcode-card-footer className="clear-both mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                {isSuperAdmin && (
                <div data-mapcode-technical-status className="flex min-h-8 min-w-0 flex-wrap items-center gap-2 text-xs">
                  {(() => {
                    const uiState = mapCodeUiStateByCardId[event.id ?? ""];
                    if (isOrderMode && uiState === "pending") {
                      return <span className="text-slate-500" role="status" aria-live="polite">轉換中</span>;
                    }
                    if (uiState === "setup-required") {
                      return (
                        <div className="w-full rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950" data-mapcode-first-install-guide>
                          <p className="font-semibold" role="status">尚未安裝 MapCode 轉換元件</p>
                          <p className="mt-1 leading-relaxed">這台電腦尚未完成安裝設定。</p>
                          <a
                            href={`${import.meta.env.BASE_URL}downloads/Travel-Companion-MapCode-Setup.exe`}
                            download="Travel-Companion-MapCode-Setup.exe"
                            className="mt-2 inline-flex min-h-9 items-center rounded-lg border border-amber-700 px-3 font-semibold text-amber-900 underline underline-offset-2 hover:bg-amber-100"
                          >
                            下載 Windows x64 安裝程式（EXE，約 16 MiB）
                          </a>
                          <p className="mt-2 text-sm font-semibold">安裝方式：</p>
                          <ol className="mt-1 list-decimal space-y-1 pl-5 leading-relaxed">
                            <li>下載並執行 Travel-Companion-MapCode-Setup.exe，直到安裝完成。完成後會自動開啟 Chrome 擴充功能管理頁，請依照指示安裝必要元件。</li>
                            <li>若安裝後沒有自動開啟頁面，請在網址列輸入 <code className="rounded bg-amber-100 px-1">chrome://extensions/</code>。</li>
                            <li>選取安裝目錄內的 <code className="break-all rounded bg-amber-100 px-1">extension</code> 資料夾並按「選擇資料夾」。如開啟資料夾非元件所在位置，請在視窗上方路徑列貼上安裝器已複製的完整路徑，或直接複製下列路徑貼上。<span className="mt-1 block">預設路徑格式：<code className="block break-all rounded bg-amber-100 p-2">%LOCALAPPDATA%\Programs\Travel-Companion MapCode\extension</code></span></li>
                            <li>確認「Travel-Companion MapCode Bridge」已啟用，重新啟動 Chrome。</li>
                            <li>回到此行程的景點卡片，按「我已完成安裝，重新檢查」。</li>
                          </ol>
                          <p className="mt-2 text-xs leading-relaxed">安裝程式適用 Windows 10／11 x64，需預先安裝 Google Chrome。安裝程式會自動安裝必要執行檔並建立 Windows 解除安裝項目；Chrome 擴充元件仍須依上方步驟手動載入。日後可到 Windows「已安裝的應用程式」，找到 Travel-Companion MapCode 並解除安裝。卡片已正常保存，完成安裝及重新檢查前不會顯示 MapCode。</p>
                          <button
                            type="button"
                            disabled={isMapCodeSetupChecking}
                            onClick={async () => {
                              setIsMapCodeSetupChecking(true);
                              setMapCodeSetupCheckMessage(null);
                              try {
                                await checkMapCodeInstallation();
                                setMapCodeUiState(current => ({
                                  scope: mapCodeUiScope,
                                  values: Object.fromEntries(
                                    Object.entries(current.scope === mapCodeUiScope ? current.values : {})
                                      .filter(([id]) => id !== event.id),
                                  ),
                                }));
                                setMapCodeSetupCheckMessage("MapCode 轉換元件與本機服務均正常。");
                              } catch (error) {
                                const message = error instanceof Error ? error.message : String(error);
                                setMapCodeSetupCheckMessage(`檢查失敗：${message}`);
                              } finally {
                                setIsMapCodeSetupChecking(false);
                              }
                            }}
                            className="mt-3 inline-flex min-h-9 items-center rounded-lg bg-amber-800 px-3 font-semibold text-white hover:bg-amber-900 disabled:opacity-60"
                          >
                            {isMapCodeSetupChecking ? "正在檢查元件…" : "我已完成安裝，重新檢查"}
                          </button>
                          {mapCodeSetupCheckMessage && (
                            <p className="mt-2 text-sm font-semibold" role="status" aria-live="polite">
                              {mapCodeSetupCheckMessage}
                            </p>
                          )}
                        </div>
                      );
                    }
                    if (uiState === "failed" && isConfirmedPlace(event.place)) {
                      return (
                        <span className="flex flex-wrap items-center gap-2 text-amber-700">
                          <span role="status">MapCode 轉換失敗</span>
                          {isMapCodeEligible && (isMobileEnvironment ? (
                            <a
                              href="#"
                              onClick={clickEvent => {
                                clickEvent.preventDefault();
                                handleMapCodeRetry(event);
                              }}
                              className="font-semibold underline underline-offset-2"
                            >
                              請在電腦版瀏覽器下再次嘗試
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void runMapCodeConversionForSavedCard(event)}
                              className="font-semibold underline underline-offset-2"
                            >
                              重新轉換
                            </button>
                          ))}
                        </span>
                      );
                    }
                    return null;
                  })()}
                </div>
                )}
                {canManageItinerary && isManageMode && !isOrderMode && (
                  <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => openCoverPhotoDialog(originalIndex, event)}
                    disabled={!canModifyCard(event.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ImageIcon size={13} /> {event.coverPhoto ? "更換照片" : "設定照片"}
                  </button>
                  {event.coverPhoto && (
                    <button
                      type="button"
                      onClick={() => void removeCoverPhoto(originalIndex)}
                      disabled={!canModifyCard(event.id)}
                      className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      移除照片
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openCopyDialog(event)}
                    disabled={!canModifyCard(event.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Copy size={13} /> 複製
                  </button>
                  <button
                    type="button"
                    onClick={() => void startEditItem(event, originalIndex)}
                    disabled={isClaimingEdit || !hasCurrentEditLeaseList || isCardLockedByOther()}
                    title={isCardLockedByOther() ? "此卡片目前由其他裝置編輯" : undefined}
                    className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isClaimingEdit && claimingCardId === event.id
                      ? "取得編輯權…"
                      : editLeaseStatus === "loading"
                        ? "確認鎖定…"
                        : editLeaseStatus === "error"
                          ? "鎖定狀態未知"
                          : "編輯"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteItem(originalIndex)}
                    disabled={!canModifyCard(event.id) || isItemSaving}
                    title={isCardLockedByOther() ? "此卡片目前由其他裝置編輯" : undefined}
                    className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    刪除
                  </button>
                  </div>
                )}
              </div>
              )}
              {canAdjustItineraryTime &&
                isTimeAdjustmentMode &&
                isIncludedInTravelCalculation(event) && (
                <div className="mt-3 flex justify-end border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => selectTimeAdjustmentStart(sortedIndex, event)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${timeAdjustmentStartIndex === sortedIndex ? "bg-emerald-700 text-white" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}
                  >
                    從這站開始
                  </button>
                </div>
              )}
                </>
              )}
            </article>}
            </SortableCard>
            {nextTravelEvent && (hasEligiblePlaces || warning) && (
              <div className="py-1">
                {(estimate || hasSavedTravelPreference || canManageItinerary) && hasEligiblePlaces && (
                  <div className="mr-auto inline-flex min-h-10 items-stretch overflow-hidden rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-bold text-slate-700 shadow-sm">
                    <button
                      type="button"
                      onClick={() => openTravelPanelFromCard(
                        event,
                        nextTravelEvent,
                        originalIndex,
                        nextTravelEntry.originalIndex,
                      )}
                      disabled={!canManageItinerary || isOrderMode || isClaimingManagedLease}
                      className="inline-flex min-h-10 items-center justify-center border-r border-emerald-200 px-3 text-emerald-700 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                      aria-label="選擇交通工具"
                      title={canManageItinerary && !isOrderMode ? "更換交通工具" : "目前沒有更換交通工具的管理權限"}
                    >
                      <MaterialTravelModeIcon mode={estimate?.mode ?? preferredMode ?? "drive"} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRouteBrowse(
                        event.place!,
                        event.location,
                        nextTravelEvent.place!,
                        nextTravelEvent.location,
                        preferredMode,
                      )}
                      className="flex min-h-10 items-center justify-start gap-2 px-3 transition-colors hover:bg-emerald-100"
                      aria-label="在 Google Maps 查看路線及導航"
                    >
                      {estimate ? (
                        <span>
                          約 {formatTravelDuration(estimate.durationSeconds)} · {formatTravelDistance(estimate.distanceMeters)}
                        </span>
                      ) : hasManualTravelDuration ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span>{event.manualTravelDurationMinutes} 分鐘</span>
                          <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">人工估算</span>
                        </span>
                      ) : preferredMode === "transit" && hasSavedTravelPreference ? (
                        <span>規劃結果無法順利取得，請連接 Google Maps 確認</span>
                      ) : hasSavedTravelPreference ? (
                        <span>路線資訊待更新</span>
                      ) : (
                        <span>查看預設路線</span>
                      )}
                      <span className="inline-flex items-center gap-1 font-normal text-slate-500">
                        Google Maps 查看路線／導航 <ExternalLink size={11} />
                      </span>
                    </button>
                  </div>
                )}
                {warning?.type === "conflict" && (
                  <div className="mx-1 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700" role="status">
                    <TriangleAlert size={15} className="mt-0.5 shrink-0" />
                    <span>行程時間順序衝突：前一站離開時間晚於下一站到達時間</span>
                  </div>
                )}
                {warning?.type === "insufficient" && (
                  <div className="mx-1 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
                    <TriangleAlert size={15} className="mt-0.5 shrink-0" />
                    <span>行程間隔可能不足 {warning.shortfallMinutes} 分鐘</span>
                  </div>
                )}
              </div>
            )}
            {!nextEvent ? null : !(hasEligiblePlaces || warning) ? <div className="h-2" /> : null}
            </Fragment>
            );
          })}
        </div>
        </SortableContext>
        </DndContext>
      ) : (
        <div className="text-center py-12 text-slate-400 bg-white border border-dashed border-slate-200 rounded-xl shadow-sm">
          此行程今日尚無規劃活動景點。
        </div>
      )}

      {coverTargetIndex !== null && (
        <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-950/40 sm:items-center sm:p-3" role="presentation" aria-hidden={photoViewer ? true : undefined}>
          <section
            ref={coverDialogRef}
            onKeyDown={handleCoverDialogKeyDown}
            className="h-dvh w-full overflow-y-auto overscroll-contain bg-white p-4 shadow-2xl sm:h-auto sm:max-h-[min(46rem,calc(100dvh-1.5rem))] sm:max-w-2xl sm:rounded-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="commons-photo-title"
          >
            <div className="sticky top-0 z-10 -mx-4 -mt-4 flex items-start justify-between gap-3 border-b border-slate-100 bg-white px-4 pb-3 pt-4 sm:static sm:m-0 sm:border-0 sm:p-0">
              <div>
                <h3 id="commons-photo-title" className="text-lg font-bold text-slate-800">{coverDialogStep === "search" ? "設定照片" : "確認照片與裁切"}</h3>
                <p className="mt-1 text-xs text-slate-500">{coverDialogStep === "search" ? "先選擇來源與候選照片；選取不會立即儲存。" : "確認照片代表正確地點，再調整正方形封面範圍。"}</p>
              </div>
              <button type="button" onClick={closeCoverPhotoDialog} disabled={isCoverSaving} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50" aria-label="關閉照片選擇">
                <X size={18} />
              </button>
            </div>
            {coverDialogStep === "search" ? (
              <>
                <fieldset className="mt-4">
                  <legend className="text-sm font-bold text-slate-700">照片來源</legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm font-bold ${coverPhotoSource === "wikimedia-commons" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700"}`}>
                      <input type="radio" name="cover-photo-source" value="wikimedia-commons" checked={coverPhotoSource === "wikimedia-commons"} onChange={() => selectCoverPhotoSource("wikimedia-commons")} className="mt-0.5 accent-emerald-700" />
                      Wikimedia Commons
                    </label>
                    <label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm font-bold ${coverPhotoSource === "user-upload" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700"}`}>
                      <input type="radio" name="cover-photo-source" value="user-upload" checked={coverPhotoSource === "user-upload"} onChange={() => selectCoverPhotoSource("user-upload")} className="mt-0.5 accent-emerald-700" />
                      自行上傳
                    </label>
                  </div>
                </fieldset>
                {coverPhotoSource === "wikimedia-commons" ? <>
                <form
                  className="mt-4 flex items-stretch gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    startCommonsSearch();
                  }}
                >
                  <input
                    value={commonsQuery}
                    onChange={(event) => {
                      setCommonsQuery(event.target.value);
                      setCommonsCandidates([]);
                      setCommonsNextBatchToken(null);
                      setCommonsPage(0);
                      setCommonsStage("search");
                      setSelectedCommonsPhoto(null);
                      setCommonsPageStatus(null);
                      setCoverPhotoError(null);
                    }}
                    aria-label="Commons 搜尋詞"
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-emerald-500 sm:text-sm"
                  />
                  <button type="submit" disabled={!isOnline || isCommonsSearching || commonsQuery.trim().length < 2} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
                    {isCommonsSearching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} 搜尋
                  </button>
                </form>
                {!isOnline && <p className="mt-3 text-xs text-amber-700" aria-live="polite">目前離線，無法搜尋、換一批或儲存照片。</p>}
                {coverPhotoError && <p className="mt-3 text-xs text-rose-700" aria-live="polite">{coverPhotoError}</p>}
                {commonsPageStatus && (
                  <p className="mt-3 text-xs text-slate-600" aria-live="polite">
                    {{
                      "empty-first-page": "目前沒有可用照片；可調整搜尋詞或改用其他來源。",
                      "duplicate-page": "下一批沒有新的合規照片；請調整搜尋詞或從目前候選中選擇。",
                      "available-complete": "已到達這個搜尋或分類的底端，沒有更多照片。",
                    }[commonsPageStatus]}
                  </p>
                )}
                {commonsStage === "search" && commonsCandidates.length > 0 && <>
                  <section className="mt-4" aria-labelledby="commons-broad-title">
                    <h4 id="commons-broad-title" className="text-sm font-bold text-slate-800">廣泛候選</h4>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">先選照片，確認後才會儲存。</p>
                    <details className="mt-1 text-xs leading-relaxed text-slate-500">
                      <summary className="cursor-pointer font-semibold">選圖規則</summary>
                      <p className="mt-1">每批 24 張、每頁 6 張；所有照片均由管理者自行確認。Commons 分類保留原文，繁體中文只作輔助判讀。</p>
                    </details>
                    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Commons 廣泛候選照片">{displayedCommonsCandidates.map(renderCommonsCandidateCard)}</div>
                  </section>
                  <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-600">
                    <button type="button" onClick={() => setCommonsPage((page) => Math.max(0, page - 1))} disabled={commonsPage === 0} className="rounded-lg border border-slate-200 px-3 py-2 font-bold disabled:opacity-40">上一頁</button>
                    <span>第 {commonsPage + 1} / {Math.ceil(commonsCandidates.length / 6)} 頁</span>
                    <button type="button" onClick={() => setCommonsPage((page) => Math.min(Math.ceil(commonsCandidates.length / 6) - 1, page + 1))} disabled={commonsPage >= Math.ceil(commonsCandidates.length / 6) - 1} className="rounded-lg border border-slate-200 px-3 py-2 font-bold disabled:opacity-40">下一頁</button>
                  </div>
                </>}
                {commonsStage === "categories" && <section className="mt-4" aria-labelledby="commons-category-title">
                  <div className="flex items-center justify-between gap-2"><h4 id="commons-category-title" className="text-sm font-bold text-slate-800">選擇照片類別</h4><button type="button" onClick={() => setCommonsStage("search")} className="text-xs font-bold text-emerald-700">返回照片</button></div>
                  <p className="mt-1 text-xs text-slate-600">選擇後以 Commons 原始分類名稱查詢照片。</p>
                  <div className="mt-3 space-y-2">{commonsCategories.map((category) => <button key={category.canonicalName} type="button" onClick={() => void openCommonsCategoryPhotos(category.canonicalName)} className="block w-full rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-bold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50"><span className="block">{category.canonicalName}</span>{category.displayChineseLabel && <span className="mt-1 block text-xs font-normal text-slate-500">{category.displayChineseLabel}</span>}</button>)}</div>
                </section>}
                {commonsStage === "category-photos" && <section className="mt-4" aria-labelledby="commons-category-photo-title">
                  <div className="flex items-center justify-between gap-2"><h4 id="commons-category-photo-title" className="text-sm font-bold text-slate-800">類別內照片</h4><button type="button" onClick={() => setCommonsStage("categories")} className="text-xs font-bold text-emerald-700">返回類別</button></div>
                  <p className="mt-1 text-xs text-slate-600">{selectedCommonsCategory}；依 Commons 原始順序，每批 24 張、每頁 6 張。</p>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Commons 類別照片">{displayedCategoryCandidates.map(renderCommonsCandidateCard)}</div>
                  {commonsCategoryCandidates.length > 0 && <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-600"><button type="button" onClick={() => setCommonsCategoryPage((page) => Math.max(0, page - 1))} disabled={commonsCategoryPage === 0} className="rounded-lg border border-slate-200 px-3 py-2 font-bold disabled:opacity-40">上一頁</button><span>第 {commonsCategoryPage + 1} / {Math.ceil(commonsCategoryCandidates.length / 6)} 頁</span><button type="button" onClick={() => setCommonsCategoryPage((page) => Math.min(Math.ceil(commonsCategoryCandidates.length / 6) - 1, page + 1))} disabled={commonsCategoryPage >= Math.ceil(commonsCategoryCandidates.length / 6) - 1} className="rounded-lg border border-slate-200 px-3 py-2 font-bold disabled:opacity-40">下一頁</button></div>}
                </section>}
                <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                  {commonsStage === "search" && commonsPage >= Math.ceil(commonsCandidates.length / 6) - 1 && commonsNextBatchToken && <button type="button" onClick={() => void searchCommonsPhotos(commonsQuery, commonsNextBatchToken)} disabled={!isOnline || isCommonsSearching || isCoverSaving} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">載入下一批 24 張</button>}
                  {commonsStage === "category-photos" && selectedCommonsCategory && commonsCategoryPage >= Math.ceil(commonsCategoryCandidates.length / 6) - 1 && commonsCategoryNextBatchToken && <button type="button" onClick={() => void openCommonsCategoryPhotos(selectedCommonsCategory, commonsCategoryNextBatchToken)} disabled={!isOnline || isCommonsSearching || isCoverSaving} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">載入下一批 24 張</button>}
                  <div className="flex flex-col gap-2 sm:ml-auto sm:flex-row">
                    <button type="button" onClick={closeCoverPhotoDialog} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">取消</button>
                    {commonsStage === "search" && <button type="button" onClick={() => void openCommonsCategories()} disabled={!selectedCommonsPhoto || isCommonsSearching} className="rounded-lg border border-emerald-200 bg-white px-4 py-2 text-sm font-bold text-emerald-700 disabled:opacity-50">查看照片類別</button>}
                    <button type="button" onClick={() => { setCoverCrop(DEFAULT_ITINERARY_COVER_CROP); setCoverDialogStep("confirm"); }} disabled={!selectedCommonsPhoto} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400">
                      確認候選照片
                    </button>
                  </div>
                </div>
                </> : (
                  <section
                    className={`mt-4 rounded-xl border-2 border-dashed p-4 transition-colors ${isCoverPhotoDragActive ? "border-emerald-500 bg-emerald-50" : "border-slate-300 bg-slate-50/70 hover:border-emerald-300"}`}
                    aria-labelledby="user-cover-upload-title"
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (!isCoverSaving) setIsCoverPhotoDragActive(true);
                    }}
                    onDragLeave={(event) => {
                      const relatedTarget = event.relatedTarget;
                      if (!(relatedTarget instanceof Node) || !event.currentTarget.contains(relatedTarget)) {
                        setIsCoverPhotoDragActive(false);
                      }
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      setIsCoverPhotoDragActive(false);
                      if (!isCoverSaving) handleUserCoverFile(event.dataTransfer.files?.[0]);
                    }}
                  >
                    <div className="flex min-h-36 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-4 py-5 text-center">
                      <div className="flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                        <Plus size={28} strokeWidth={1.8} aria-hidden="true" />
                      </div>
                      <h4 id="user-cover-upload-title" className="mt-3 text-sm font-bold text-slate-800">將照片拖放到這裡</h4>
                      <p className="mt-1 text-xs text-slate-500">或使用下方按鈕選擇照片</p>
                    </div>
                    <p className="mt-3 text-sm font-bold leading-relaxed text-rose-700" role="note">
                      請勿上傳侵權圖片，亦不得任意下載、複製或重製他人照片。
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">可接受裝置能讀取的圖片，單檔須小於 20 MiB。可直接將圖片拖曳至此區域，或使用下方按鈕選擇。</p>
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      aria-label="使用相機拍照"
                      onChange={(event) => {
                        handleUserCoverFile(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                    <input
                      ref={galleryInputRef}
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      aria-label="從裝置或圖庫選擇照片"
                      onChange={(event) => {
                        handleUserCoverFile(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      <button type="button" onClick={() => cameraInputRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800">
                        <Camera size={17} /> 拍照
                      </button>
                      <button type="button" onClick={() => galleryInputRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800 hover:bg-emerald-100">
                        <Upload size={17} /> 從裝置或圖庫選擇
                      </button>
                    </div>
                    {coverPhotoError && <p className="mt-3 text-xs text-rose-700" aria-live="polite">{coverPhotoError}</p>}
                    <div className="mt-4 flex justify-end border-t border-slate-100 pt-4">
                      <button type="button" onClick={closeCoverPhotoDialog} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">取消</button>
                    </div>
                  </section>
                )}
              </>
            ) : selectedCoverCropSource ? (
              <>
                <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_15rem]">
                  <ItineraryCardPhotoCropEditor
                    source={selectedCoverCropSource}
                    value={coverCrop}
                    onChange={setCoverCrop}
                  />
                  <aside className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                    {coverPhotoSource === "wikimedia-commons" && selectedCommonsPhoto ? <>
                      <strong className="block text-sm text-slate-800">{selectedCommonsPhoto.fileTitle.replace(/^File:/, "")}</strong>
                      <p className="mt-2">來源：Wikimedia Commons</p>
                      <p className="mt-1">作者：{selectedCommonsPhoto.creator}</p>
                      {selectedCommonsPhoto.credit && <p className="mt-1">Credit：{selectedCommonsPhoto.credit}</p>}
                      <p className="mt-1">授權：{selectedCommonsPhoto.license}</p>
                      <div className="mt-3 flex flex-col items-start gap-2">
                        <a href={selectedCommonsPhoto.sourcePageUrl} target="_blank" rel="noreferrer" className="font-bold text-emerald-700 hover:text-emerald-800">查看來源頁 ↗</a>
                        {selectedCommonsPhoto.licenseUrl && <a href={selectedCommonsPhoto.licenseUrl} target="_blank" rel="noreferrer" className="font-bold text-emerald-700 hover:text-emerald-800">查看授權 ↗</a>}
                      </div>
                      {/^CC BY(?: |$)/i.test(selectedCommonsPhoto.license) && <p className="mt-3 rounded-lg bg-white p-2">儲存後標示：已調整位置、縮放、加入同圖模糊背景並轉為 WebP</p>}
                    </> : <>
                      <strong className="block break-words text-sm text-slate-800">{userCoverSelection!.file.name || "自行上傳照片"}</strong>
                      <p className="mt-2">來源：自行上傳</p>
                      <p className="mt-3 rounded-lg bg-white p-2">儲存後只保留調整完成的 640×640 WebP，不保存來源原檔。</p>
                    </>}
                  </aside>
                </div>
                {coverPhotoError && <p className="mt-3 text-xs text-rose-700" aria-live="polite">{coverPhotoError}</p>}
                <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex flex-col gap-2 border-t border-slate-100 bg-white px-4 pb-4 pt-3 sm:static sm:mx-0 sm:flex-row sm:justify-end sm:bg-transparent sm:p-0 sm:pt-4">
                  <button type="button" onClick={() => { setCoverPhotoError(null); setCoverDialogStep("search"); }} disabled={isCoverSaving} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">返回來源</button>
                  <button type="button" onClick={closeCoverPhotoDialog} disabled={isCoverSaving} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">取消</button>
                  <button type="button" onClick={() => void saveCoverPhoto()} disabled={!isOnline || !canSaveSelectedCrop || isCoverSaving} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400">
                    {isCoverSaving ? "正在設定…" : "確認裁切並儲存"}
                  </button>
                </div>
              </>
            ) : (
              <section className="mt-4" aria-live="polite">
                <div className={`flex min-h-56 items-center justify-center rounded-xl border p-4 text-center text-sm font-bold ${userCoverLoadState === "error" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-slate-200 bg-slate-50 text-slate-600"}`}>
                  {userCoverLoadState === "error"
                    ? "無法讀取這張照片，請返回來源並重新選擇。"
                    : <span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" />讀取照片中…</span>}
                </div>
                <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                  <button type="button" onClick={() => { setCoverPhotoError(null); setCoverDialogStep("search"); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">返回來源</button>
                  <button type="button" onClick={closeCoverPhotoDialog} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">取消</button>
                  <button type="button" disabled className="rounded-lg bg-slate-200 px-4 py-2 text-sm font-bold text-slate-400">確認裁切並儲存</button>
                </div>
              </section>
            )}
          </section>
        </div>
      )}

      {photoViewer && <CoverPhotoViewer photo={photoViewer} onClose={closePhotoViewer} />}

      {copySource && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-3 sm:items-center" role="presentation">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void saveCopies();
            }}
            aria-hidden={copyTimeAlertErrors ? true : undefined}
            className="max-h-[min(42rem,calc(100dvh-1.5rem))] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="copy-itinerary-title"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 id="copy-itinerary-title" className="text-lg font-bold text-slate-800">跨日複製</h3>
                <p className="mt-1 truncate text-sm font-semibold text-slate-600">{copySource.title || "未命名活動"}</p>
              </div>
              <button type="button" onClick={closeCopyDialog} disabled={isCopySaving} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50" aria-label="關閉跨日複製">
                <X size={18} />
              </button>
            </div>

            <p className="mt-4 rounded-xl bg-sky-50 px-3 py-3 text-sm font-bold text-sky-800">
              來源時間：{copySource.time.trim() || "未設定"}–{copySource.departureTime?.trim() || "未設定"}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              請先設定副本時間，再選擇要複製的日期。所有所選 Day 將套用同一組時間。
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-xs font-bold text-slate-600">抵達時間（必填）</span>
                <span className="block text-xs text-slate-500">可輸入 1400 或 14:00。</span>
                <input
                  id="copy-arrival-time-input"
                  value={copyArrivalTime}
                  type="text"
                  onCompositionStart={() => { copyTimeCompositionRef.current = true; }}
                  onCompositionEnd={(event) => finishCopyTimeComposition("arrival", event.currentTarget)}
                  onChange={(event) => updateCopyTime("arrival", event.target.value, event.currentTarget)}
                  placeholder="例如 13:30"
                  inputMode="numeric"
                  autoComplete="off"
                  disabled={isCopySaving}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-sky-600 sm:text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-bold text-slate-600">離開時間（必填）</span>
                <span className="block text-xs text-slate-500">可輸入 1400 或 14:00。</span>
                <input
                  id="copy-departure-time-input"
                  value={copyDepartureTime}
                  type="text"
                  onCompositionStart={() => { copyTimeCompositionRef.current = true; }}
                  onCompositionEnd={(event) => finishCopyTimeComposition("departure", event.currentTarget)}
                  onChange={(event) => updateCopyTime("departure", event.target.value, event.currentTarget)}
                  placeholder="例如 15:00"
                  inputMode="numeric"
                  autoComplete="off"
                  disabled={isCopySaving}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-sky-600 sm:text-sm"
                />
              </label>
            </div>

            <fieldset className="mt-4">
              <legend className="pb-2 text-xs font-bold text-slate-700">複製到</legend>
              {trip.content.days.filter((day) => day !== activeDay).map((day) => {
                const date = getItineraryDayDate(trip.departureDate, day);
                const itemCount = trip.content.daysData[String(day)]?.length ?? 0;
                return (
                  <label key={day} className="flex cursor-pointer items-center gap-3 border-t border-slate-200 px-3 py-2.5 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={copyTargetDays.includes(day)}
                      onChange={() => toggleCopyTargetDay(day)}
                      disabled={isCopySaving}
                      className="h-4 w-4 accent-sky-700"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-slate-800">Day {day}{date ? `｜${date.slice(5)}` : ""}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">目前 {itemCount} 張卡片</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
            {trip.content.days.length <= 1 && <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">此旅程沒有其他 Day 可供複製。</p>}
            {copySaveError && <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">{copySaveError}</p>}
            <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={closeCopyDialog} disabled={isCopySaving} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">取消</button>
              <button type="submit" disabled={copyTargetDays.length === 0 || isCopySaving} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-bold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400">{isCopySaving ? "正在複製…" : "複製到所選 Day"}</button>
            </div>
          </form>
          {copyTimeAlertErrors && (
            <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/50 p-3 sm:items-center" role="presentation">
              <section
                className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="copy-time-alert-title"
                aria-describedby="copy-time-alert-description"
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    closeCopyTimeAlert();
                  } else if (event.key === "Tab") {
                    event.preventDefault();
                    copyTimeAlertButtonRef.current?.focus();
                  }
                }}
              >
                <h4 id="copy-time-alert-title" className="text-lg font-bold text-slate-800">請檢查時間格式</h4>
                <ul id="copy-time-alert-description" className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700">
                  {copyTimeAlertErrors.map((message) => <li key={message}>{message}</li>)}
                </ul>
                <div className="mt-4 flex justify-end">
                  <button ref={copyTimeAlertButtonRef} type="button" onClick={closeCopyTimeAlert} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-bold text-white hover:bg-sky-800">知道了</button>
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {activeTravelSegment &&
        isConfirmedPlace(activeTravelSegment.origin.place) &&
        isConfirmedPlace(activeTravelSegment.destination.place) && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-3 sm:items-center" role="presentation">
          <section
            className="w-full max-w-md rounded-2xl bg-white p-4 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="travel-mode-title"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 id="travel-mode-title" className="text-lg font-bold text-slate-800">交通方式</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {activeTravelSegment.origin.location} → {activeTravelSegment.destination.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  routeRequestGenerationRef.current += 1;
                  recordRouteDiagnosticEvent("route_panel_closed", {
                    source: "close-button",
                    generation: routeRequestGenerationRef.current,
                    isRouteLoading,
                    previewEstimatePresent: Boolean(previewEstimate),
                  }, { traceId: activeRouteTraceRef.current });
                  setIsRouteLoading(false);
                  setActiveTravelSegment(null);
                  void closeManageMode();
                }}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="關閉交通方式"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              {([
                { mode: "drive" as const, label: "開車" },
                { mode: "walk" as const, label: "步行" },
                { mode: "transit" as const, label: "大眾運輸" },
              ]).map((option) => (
                <button
                  key={option.mode}
                  type="button"
                  onClick={() => void queryTravelMode(option.mode)}
                  disabled={isRouteLoading}
                  aria-pressed={selectedTravelMode === option.mode}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-bold transition-colors disabled:opacity-60 ${
                    selectedTravelMode === option.mode
                      ? "border-emerald-700 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <MaterialTravelModeIcon mode={option.mode} size={18} />
                  {option.label}
                </button>
              ))}
            </div>

            <div className="mt-4 flex min-h-16 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-700" aria-live="polite">
              {previewEstimate && previewEstimate.mode === selectedTravelMode ? (
                <>
                  <MaterialTravelModeIcon mode={previewEstimate.mode} size={20} />
                  約 {formatTravelDuration(previewEstimate.durationSeconds)} · {formatTravelDistance(previewEstimate.distanceMeters)}
                  {isRouteLoading && <Loader2 size={16} className="animate-spin" aria-label="正在更新預估路線" />}
                </>
              ) : isRouteLoading ? (
                <><Loader2 size={18} className="animate-spin" /> 正在查詢預估路線…</>
              ) : (
                <span className="text-xs font-normal text-slate-500">點選交通方式取得預估結果</span>
              )}
            </div>
            {previewEstimate?.transitDaytimeFallback && previewEstimate.mode === selectedTravelMode && (
              <p className="mt-2 text-xs text-amber-700">此結果為日間班次估算</p>
            )}
            {routeError && <p className="mt-2 text-center text-xs text-rose-700" role="alert">{routeError}</p>}
            {(Boolean(activeTravelSegment.origin.manualTravelDurationMinutes) ||
              (selectedTravelMode === "transit" && routeFailureKind === "service_region_restricted" &&
                hasDistinctConfirmedPlaces(activeTravelSegment.origin, activeTravelSegment.destination) &&
                !isFlightConnection(activeTravelSegment.origin, activeTravelSegment.destination))) && (
              <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
                <label htmlFor="manual-transit-duration" className="block text-sm font-bold text-sky-900">
                  日本大眾運輸人工時間（分鐘）
                </label>
                <p className="mt-1 text-xs text-sky-800">
                  僅供日本 Google Transit 無法取得路線時使用。請輸入正整數分鐘；時間不會套用 Google 半小時進位。
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    id="manual-transit-duration"
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    value={manualTravelDurationInput}
                    onChange={(event) => {
                      setManualTravelDurationInput(event.target.value);
                      setManualTravelDurationCleared(false);
                    }}
                    className="min-w-0 flex-1 rounded-lg border border-sky-300 bg-white px-3 py-2 text-sm text-slate-800"
                    placeholder="例如 23"
                  />
                  {Boolean(activeTravelSegment.origin.manualTravelDurationMinutes) && (
                    <button
                      type="button"
                      onClick={() => {
                        setManualTravelDurationInput("");
                        setManualTravelDurationCleared(true);
                      }}
                      className="rounded-lg border border-sky-300 bg-white px-3 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100"
                    >
                      清除人工時間
                    </button>
                  )}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void saveTravelEstimate()}
              disabled={isRouteLoading || (selectedTravelMode !== "transit" && (!previewEstimate || previewEstimate.mode !== selectedTravelMode) && !activeTravelSegment.origin.manualTravelDurationMinutes)}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Check size={16} /> 儲存這個交通方式
            </button>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => handleRouteBrowse(
                  activeTravelSegment.origin.place!,
                  activeTravelSegment.origin.location,
                  activeTravelSegment.destination.place!,
                  activeTravelSegment.destination.location,
                  selectedTravelMode,
                )}
                className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
              >
                <MapPin size={14} className="text-emerald-600" /> 開啟 Google Maps 查看完整路線、班次與轉乘，並可直接導航 <ExternalLink size={10} />
              </button>
            </div>
            <p className="mt-3 text-right text-xs font-normal text-slate-500" translate="no">Google Maps</p>
          </section>
        </div>
      )}
    </>
  );
};
