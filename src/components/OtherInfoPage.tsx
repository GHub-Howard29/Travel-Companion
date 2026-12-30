import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  FileText,
  FolderOpen,
  LockKeyhole,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
  X,
} from "lucide-react";

import type { Folder, OtherInfoItem } from "../types";
import {
  createOtherInfoItem,
  deleteOtherInfoItem,
  getFolders,
  getItems,
  updateOtherInfoItem,
} from "../services/otherInfoService";
import {
  getStandaloneHttpUrl,
  getOtherInfoItemsByFolderId,
  getSelfGuidedTransportInfoItems,
  isSelfGuidedTransportInfoItem,
  isOtherInfoItemVisibleToRole,
  parseOtherInfoContentLinks,
  sortOtherInfoItemsByOrder,
  sortSelfGuidedTransportInfoItems,
} from "../utils/otherInfoUtils";
import { useOtherInfoForm } from "../hooks/useOtherInfoForm";
import { SortableCard } from "./SortableCard";
import {
  isRestrictedOtherInfoRoles,
  MANAGER_ONLY_ROLES,
  normalizeOtherInfoAllowedRoles,
  type Role,
} from "../permissions/roles";
import type { OtherInfoSyncStatus } from "../storage/otherInfoSyncStorage";
import {
  releaseFocusedControl,
  revealElementTopWhenViewportStable,
} from "../utils/viewportUtils";
import { openExternalUrl } from "../utils/browserSecurity";
import { getRichTextRuns, trimRichText } from "../utils/richText";
import { RichTextColorEditor } from "./RichTextColorEditor";
import { OtherInfoCategoryManager } from "./OtherInfoCategoryManager";
import { CollapsibleContent } from "./CollapsibleContent";

interface OtherInfoPageProps {
  tripId: string;
  canEdit: boolean;
  currentRole: Role;
  items?: OtherInfoItem[];
  folders?: Folder[];
  onSaveItems?: (items: OtherInfoItem[]) => Promise<void>;
  onSaveFolders?: (folders: Folder[]) => Promise<void>;
  pageTitle?: string;
  isSpecialInfoPage?: boolean;
  specialFolderId?: string;
  requestedFolderId?: string | null;
  syncStatus?: OtherInfoSyncStatus | null;
  onRetrySync?: () => void;
  onManageModeChange?: (isManaging: boolean) => void;
}

const renderContentWithLinks = (content: string) => {
  const lines = parseOtherInfoContentLinks(content);
  let contentOffset = 0;

  return lines.map((line, lineIndex) => {
    const renderedLine = (
      <span key={`${lineIndex}-${line.map((part) => part.text).join("")}`}>
        {line.map((part, partIndex) => {
          const partStart = contentOffset;
          contentOffset += part.text.length;
          const coloredText = getRichTextRuns(content, partStart, contentOffset).map(
            (run, runIndex) => (
              <span
                key={`${runIndex}-${run.text}`}
                style={run.color ? { color: run.color } : undefined}
              >
                {run.text}
              </span>
            ),
          );

          if (part.type === "text") {
            return <span key={`${partIndex}-${part.text}`}>{coloredText}</span>;
          }

          return (
            <a
              key={`${part.text}-${partIndex}`}
              href={part.text}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                event.preventDefault();
                openExternalUrl(part.text);
              }}
              className="break-all font-semibold text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900"
            >
              {coloredText}
            </a>
          );
        })}
        {lineIndex < lines.length - 1 && <br />}
      </span>
    );
    if (lineIndex < lines.length - 1) contentOffset += 1;
    return renderedLine;
  });
};

const isSensitiveItem = (item: OtherInfoItem): boolean =>
  isRestrictedOtherInfoRoles(item.allowedRoles);

export const OtherInfoPage = ({
  tripId,
  canEdit,
  currentRole,
  items: syncedItems,
  folders: syncedFolders,
  onSaveItems,
  onSaveFolders,
  pageTitle = "旅行資訊",
  isSpecialInfoPage = false,
  specialFolderId,
  requestedFolderId,
  syncStatus,
  onRetrySync,
  onManageModeChange,
}: OtherInfoPageProps) => {
  const [localFolders, setLocalFolders] = useState<Folder[]>(() => syncedFolders ?? getFolders(tripId));
  const folders = useMemo<Folder[]>(
    () => (syncedFolders ?? localFolders).slice().sort((a, b) => a.order - b.order),
    [localFolders, syncedFolders],
  );
  const visibleFolders = useMemo(
    () => folders.filter((folder) => folder.isVisible !== false),
    [folders],
  );
  const visibleFolderRows = useMemo(() => {
    const rows: Folder[][] = [];
    for (let index = 0; index < visibleFolders.length; index += 3) {
      rows.push(visibleFolders.slice(index, index + 3));
    }
    return rows;
  }, [visibleFolders]);
  const initialFolderId =
    (requestedFolderId && folders.some((folder) => folder.id === requestedFolderId)
      ? requestedFolderId
      : null) ??
    (isSpecialInfoPage && specialFolderId ? specialFolderId : visibleFolders[0]?.id || folders[0]?.id || "");
  const [localItems, setLocalItems] = useState<OtherInfoItem[]>(() => getItems(tripId));
  const [optimisticItems, setOptimisticItems] = useState<OtherInfoItem[] | null>(null);
  const pendingOrderItemsRef = useRef<OtherInfoItem[] | null>(null);
  const orderTimerRef = useRef<number | null>(null);
  const managePanelRef = useRef<HTMLDivElement | null>(null);
  const items = optimisticItems ?? syncedItems ?? localItems;
  const visibleItems = useMemo(
    () =>
      items.filter(
        (item) =>
          !item.isDeleted &&
          isOtherInfoItemVisibleToRole(item, currentRole),
      ),
    [currentRole, items],
  );
  const [activeFolderId, setActiveFolderId] = useState(initialFolderId);
  const [isManageMode, setIsManageMode] = useState(false);
  const [isCategoryManagerOpen, setIsCategoryManagerOpen] = useState(false);
  const effectiveActiveFolderId = isSpecialInfoPage
    ? activeFolderId
    : folders.find((folder) => folder.id === activeFolderId)?.isVisible !== false
      ? activeFolderId
      : visibleFolders[0]?.id ?? folders[0]?.id ?? "";

  useEffect(() => {
    onManageModeChange?.(isManageMode);
    return () => onManageModeChange?.(false);
  }, [isManageMode, onManageModeChange]);
  const [isSaving, setIsSaving] = useState(false);
  const [isSensitiveSaveConfirmationOpen, setIsSensitiveSaveConfirmationOpen] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const {
    editingItemId,
    form,
    isFormOpen,
    isSaveDisabled,
    closeForm,
    openCreateForm,
    openEditForm,
    syncFolderWhenNotEditing,
    updateForm,
  } = useOtherInfoForm(initialFolderId);

  const activeFolder = folders.find((folder) => folder.id === effectiveActiveFolderId);

  const scrollManagePanelToTop = () => {
    window.requestAnimationFrame(() => {
      const panel = managePanelRef.current;
      if (!panel) return;
      revealElementTopWhenViewportStable(panel, 8);
    });
  };

  const flushPendingOrder = useCallback(async () => {
    if (orderTimerRef.current !== null) {
      window.clearTimeout(orderTimerRef.current);
      orderTimerRef.current = null;
    }

    const pendingItems = pendingOrderItemsRef.current;
    if (!pendingItems) return;

    try {
      if (onSaveItems) {
        await onSaveItems(pendingItems);
      } else {
        setLocalItems(pendingItems);
      }
      pendingOrderItemsRef.current = null;
      setOptimisticItems(null);
    } catch (error) {
      console.warn(error);
    }
  }, [onSaveItems]);

  const deferOrderSync = useCallback((nextItems: OtherInfoItem[]) => {
    setOptimisticItems(nextItems);
    pendingOrderItemsRef.current = nextItems;

    if (!onSaveItems) {
      void flushPendingOrder();
      return;
    }

    if (orderTimerRef.current !== null) {
      window.clearTimeout(orderTimerRef.current);
    }
    orderTimerRef.current = window.setTimeout(() => {
      void flushPendingOrder();
    }, 800);
  }, [flushPendingOrder, onSaveItems]);

  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") {
        void flushPendingOrder();
      }
    };

    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
      void flushPendingOrder();
    };
  }, [flushPendingOrder]);
  const activeItems = useMemo(() => {
    if (!isSpecialInfoPage) {
      return sortOtherInfoItemsByOrder(
        getOtherInfoItemsByFolderId(visibleItems, effectiveActiveFolderId),
      );
    }

    const nativeItems = getOtherInfoItemsByFolderId(visibleItems, effectiveActiveFolderId);
    const mirroredItems = getSelfGuidedTransportInfoItems(visibleItems);
    const selfGuidedItems = [...nativeItems, ...mirroredItems];
    const hasSelfGuidedOrdering = selfGuidedItems.some(
      (item) => item.selfGuidedOrder !== undefined,
    );
    const itemsWithViewOrder = selfGuidedItems.map((item, index) => ({
      ...item,
      selfGuidedOrder:
        item.selfGuidedOrder ?? (hasSelfGuidedOrdering ? Number.MAX_SAFE_INTEGER + index : index + 1),
    }));

    return sortSelfGuidedTransportInfoItems(itemsWithViewOrder);
  }, [effectiveActiveFolderId, isSpecialInfoPage, visibleItems]);

  const closeManageMode = () => {
    releaseFocusedControl();
    void flushPendingOrder();
    setIsSensitiveSaveConfirmationOpen(false);
    setIsCategoryManagerOpen(false);
    setIsManageMode(false);
    closeForm(effectiveActiveFolderId);
  };

  const toggleManageMode = () => {
    if (isManageMode) {
      closeManageMode();
      return;
    }

    setIsManageMode(true);
  };

  const persistFolders = async (nextFolders: Folder[]) => {
    setLocalFolders(nextFolders);
    if (onSaveFolders) {
      await onSaveFolders(nextFolders);
    }
  };

  const persistItems = async (nextItems: OtherInfoItem[]) => {
    setOptimisticItems(nextItems);
    if (onSaveItems) {
      await onSaveItems(nextItems);
      setOptimisticItems(null);
      return;
    }

    setLocalItems(nextItems);
    setOptimisticItems(null);
  };

  const createSyncedOtherInfoItem = (
    folderId: string,
    title: string,
    content: string,
    isSensitive: boolean,
  ): OtherInfoItem => {
    const now = new Date().toISOString();
    const nextOrder =
      items.filter((item) => item.folderId === folderId && !item.isDeleted).length + 1;

    return {
      id: crypto.randomUUID(),
      tripId,
      folderId,
      title,
      content,
      allowedRoles: isSensitive
        ? normalizeOtherInfoAllowedRoles(MANAGER_ONLY_ROLES)
        : undefined,
      order: nextOrder,
      createdAt: now,
      updatedAt: now,
    };
  };

  const saveForm = async () => {
    if (isSaving) {
      return;
    }

    const title = form.title.trim();
    const content = trimRichText(form.content);

    if (!title || !content || !form.folderId) {
      return;
    }

    const targetFolderId = form.folderId;
    const allowedRoles = form.isSensitive
      ? normalizeOtherInfoAllowedRoles(MANAGER_ONLY_ROLES)
      : undefined;
    const nextItems = onSaveItems
      ? editingItemId
        ? items.map((item) =>
            item.id === editingItemId
              ? {
                  ...item,
                  folderId: targetFolderId,
                  title,
                  content,
                  allowedRoles,
                  updatedAt: new Date().toISOString(),
                }
              : item,
          )
        : [...items, createSyncedOtherInfoItem(targetFolderId, title, content, form.isSensitive)]
      : editingItemId
        ? updateOtherInfoItem(tripId, editingItemId, {
            folderId: targetFolderId,
            title,
            content,
            allowedRoles,
          })
        : createOtherInfoItem(tripId, targetFolderId, title, content, allowedRoles);

    setIsSaving(true);
    try {
      await persistItems(nextItems);
      setActiveFolderId(targetFolderId);
      closeForm(targetFolderId);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    if (isSaveDisabled) return;

    if (form.isSensitive) {
      setIsSensitiveSaveConfirmationOpen(true);
      return;
    }

    await saveForm();
  };

  const confirmSensitiveSave = async () => {
    setIsSensitiveSaveConfirmationOpen(false);
    await saveForm();
  };

  const handleDelete = async (item: OtherInfoItem) => {
    const nextItems = onSaveItems
      ? items.map((currentItem) =>
          currentItem.id === item.id
            ? {
                ...currentItem,
                isDeleted: true,
                updatedAt: new Date().toISOString(),
              }
            : currentItem,
        )
      : deleteOtherInfoItem(tripId, item.id);

    await persistItems(nextItems);

    if (editingItemId === item.id) {
      closeForm(effectiveActiveFolderId);
    }
  };

  const applyActiveOrder = (reorderedItems: OtherInfoItem[]) => {
    const orderById = new Map(reorderedItems.map((item, index) => [item.id, index + 1]));
    const now = new Date().toISOString();
    deferOrderSync(
      items.map((item) => {
        const nextOrder = orderById.get(item.id);
        if (nextOrder === undefined) return item;
        return isSpecialInfoPage
          ? { ...item, selfGuidedOrder: nextOrder, updatedAt: now }
          : { ...item, order: nextOrder, updatedAt: now };
      }),
    );
  };

  const moveActiveItem = (itemId: string, direction: -1 | 1) => {
    const currentIndex = activeItems.findIndex((item) => item.id === itemId);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= activeItems.length) {
      return;
    }

    const reorderedItems = [...activeItems];
    [reorderedItems[currentIndex], reorderedItems[targetIndex]] = [
      reorderedItems[targetIndex],
      reorderedItems[currentIndex],
    ];
    applyActiveOrder(reorderedItems);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const oldIndex = activeItems.findIndex((item) => item.id === active.id);
    const newIndex = activeItems.findIndex((item) => item.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    applyActiveOrder(arrayMove(activeItems, oldIndex, newIndex));
  };

  return (
    <section className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-stone-500">
            Reference
          </p>
          <h2 className="text-2xl font-extrabold text-slate-900">{pageTitle}</h2>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={toggleManageMode}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              isManageMode
                ? "bg-stone-900 text-white hover:bg-stone-700"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
            aria-label={isManageMode ? "退出管理" : "管理資訊"}
            title={isManageMode ? "退出管理" : "管理資訊"}
          >
            {isManageMode ? <X size={14} /> : <Settings2 size={14} />}
            {isManageMode ? "退出" : "管理"}
          </button>
        )}
      </div>

      {syncStatus && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
            syncStatus === "failed"
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <span>
              {syncStatus === "failed"
                ? "同步失敗，資料已保存在本機，連線恢復後會自動重試。"
                : "已儲存於本機，待連線同步。"}
            </span>
            {syncStatus === "failed" && onRetrySync && (
              <button
                type="button"
                onClick={onRetrySync}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-rose-700 transition-colors hover:bg-rose-100"
                aria-label="手動重新同步"
                title="手動重新同步"
              >
                <RefreshCw size={16} />
              </button>
            )}
          </div>
        </div>
      )}

      {!isSpecialInfoPage && (
        <div className="space-y-2">
          {visibleFolderRows.map((row, rowIndex) => (
            <div key={`other-info-folder-row-${rowIndex}`} className="flex flex-wrap gap-2">
              {row.map((folder) => {
                const isActive = folder.id === effectiveActiveFolderId;
                const count = getOtherInfoItemsByFolderId(visibleItems, folder.id).length;

                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => {
                      setActiveFolderId(folder.id);
                      syncFolderWhenNotEditing(folder.id);
                    }}
                    className={`inline-flex max-w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold transition-colors ${
                      isActive
                        ? "border-stone-900 bg-stone-900 text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:border-stone-300 hover:bg-stone-50"
                    }`}
                  >
                    <FolderOpen className="shrink-0" size={16} />
                    <span className="break-words text-left">{folder.title}</span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                        isActive ? "bg-white/15 text-white" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {canEdit && isManageMode && (
        <div ref={managePanelRef} className="scroll-mt-0 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-800">
              {isSpecialInfoPage ? `${pageTitle}管理` : "其他資訊管理"}
            </h3>

            <div className="flex shrink-0 items-center gap-2">
              {(!isSpecialInfoPage || Boolean(specialFolderId)) && !isCategoryManagerOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCategoryManagerOpen(false);
                    openCreateForm(effectiveActiveFolderId);
                    scrollManagePanelToTop();
                  }}
                  disabled={isSaving}
                  aria-pressed={isFormOpen}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-stone-700"
                >
                  <Plus size={14} />
                  新增
                </button>
              )}

              {!isSpecialInfoPage && !isFormOpen && (
                <button
                  type="button"
                  onClick={() => {
                    closeForm(effectiveActiveFolderId);
                    setIsCategoryManagerOpen((value) => !value);
                    scrollManagePanelToTop();
                  }}
                  disabled={isSaving}
                  aria-pressed={isCategoryManagerOpen}
                  aria-controls="other-info-category-manager"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-stone-700"
                >
                  <Settings2 size={14} />
                  排列
                </button>
              )}

            </div>
          </div>
        </div>
      )}

      {canEdit && isManageMode && isCategoryManagerOpen && (
        <div id="other-info-category-manager">
          <OtherInfoCategoryManager
            tripId={tripId}
            folders={folders}
            items={items}
            isSaving={isSaving}
            onSave={persistFolders}
            onCancel={() => setIsCategoryManagerOpen(false)}
            onDone={() => setIsCategoryManagerOpen(false)}
          />
        </div>
      )}

      {canEdit && isManageMode && isFormOpen && (
        <div className="rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
          <div className="mb-3">
            <h3 className="text-base font-bold text-slate-800">
              {editingItemId ? "編輯資訊" : "新增資訊"}
            </h3>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1" role="group" aria-label="資訊類型">
              <button
                type="button"
                onClick={() => updateForm({ isSensitive: false })}
                aria-pressed={!form.isSensitive}
                className={`rounded-md border px-3 py-2 text-xs font-bold transition-colors ${
                  form.isSensitive
                    ? "border-transparent bg-transparent text-slate-500"
                    : "border-slate-300 bg-white text-slate-700 shadow-sm"
                }`}
              >
                一般資訊
              </button>
              <button
                type="button"
                onClick={() => updateForm({ isSensitive: true })}
                aria-pressed={form.isSensitive}
                className={`inline-flex items-center justify-center gap-1 rounded-md border px-3 py-2 text-xs font-bold transition-colors ${
                  form.isSensitive
                    ? "border-sky-400 bg-white text-sky-800 shadow-sm"
                    : "border-transparent bg-transparent text-slate-500"
                }`}
              >
                <LockKeyhole size={14} />
                新增敏感資料
              </button>
            </div>

            <div className="text-xs leading-relaxed text-slate-400">
              <p>訂位代碼、私人電話或受限連結請選「敏感資料」。</p>
              <details className="mt-1">
                <summary className="cursor-pointer font-semibold text-slate-500">如何判斷</summary>
                <p className="mt-1">
                  訂房編號、租車確認碼、個資或受限文件連結屬敏感內容；一般公開網址可維持一般資訊，固定帳號保護的文件仍應視為敏感資料。
                </p>
                <p className="mt-1">
                  {form.isSensitive
                    ? "資料仍歸在目前分類，並自動套用管理者限定。"
                    : "進入管理時預設為一般資訊，需要保護時再選「敏感資料」。"}
                </p>
              </details>
            </div>

            {!isSpecialInfoPage && (
            <select
              value={form.folderId}
              onChange={(event) =>
                updateForm({
                  folderId: event.target.value,
                })
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-stone-500"
            >
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.title}
                </option>
              ))}
            </select>
            )}

            <div className="flex items-start gap-2">
              <input
                value={form.title}
                onChange={(event) =>
                  updateForm({
                    title: event.target.value,
                  })
                }
                className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-stone-500"
                placeholder="標題"
              />
              {form.folderId === "other-info-transport" && (
                <div className="w-28 shrink-0 rounded-lg border border-sky-200 bg-sky-50 px-2 py-2 text-[11px] leading-relaxed text-sky-900" role="note">
                  **自駕須知同步**
                  標題含「租車」或「自駕」即額外顯示於自駕須知，原始分類仍是交通。一般／敏感皆適用。
                </div>
              )}
            </div>

            <RichTextColorEditor
              value={form.content}
              onChange={(content) =>
                updateForm({
                  content,
                })
              }
              placeholder="內容"
            />
            <p className="text-xs leading-relaxed text-slate-400">
              提示：內容只填單一網址時，卡片標題會顯示為可點擊連結（支援
              https:// 與 https:\\ 格式）。
            </p>

            {form.isSensitive && (
              <div className="flex items-start gap-3 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2.5 text-sky-900" role="status">
                <LockKeyhole className="mt-0.5 shrink-0 text-sky-700" size={18} />
                <div className="space-y-1 text-xs leading-relaxed">
                  <p className="font-bold">僅行程管理者可查看（已自動套用）</p>
                  <p className="text-sky-800">本行程參與者與系統管理者可查看；訪客與一般使用者不會看到此卡片。</p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => closeForm(effectiveActiveFolderId)}
                disabled={isSaving}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <X size={16} />
                取消
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaveDisabled || isSaving}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Save size={16} />
                {isSaving ? "儲存中..." : "儲存"}
              </button>
            </div>
          </div>
        </div>
      )}

      {isSensitiveSaveConfirmationOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 px-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsSensitiveSaveConfirmationOpen(false);
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-amber-200 bg-white p-5 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sensitive-save-confirmation-title"
          >
            <div className="mb-3 flex items-start gap-3">
              <LockKeyhole className="mt-0.5 shrink-0 text-amber-600" size={20} />
              <div>
                <h3 id="sensitive-save-confirmation-title" className="text-base font-bold text-slate-900">
                  確認儲存敏感資料
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  訂房編號、訂位代碼、租車確認碼、私人電話、個資或受限文件連結，請設為「僅行程管理者可查看」。一般公開網路連結可視為非敏感；固定帳號保護的雲端文件仍屬敏感內容。
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsSensitiveSaveConfirmationOpen(false)}
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                返回修改
              </button>
              <button
                type="button"
                onClick={() => void confirmSensitiveSave()}
                className="flex-1 rounded-lg bg-stone-900 px-3 py-2 text-sm font-bold text-white hover:bg-stone-700"
              >
                確認儲存
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <h3 className="text-sm font-extrabold text-slate-700">
            {isSpecialInfoPage ? pageTitle : activeFolder?.title ?? "旅行資訊"}
          </h3>
          <span className="text-xs font-semibold text-slate-400">
            {activeItems.length} 筆
          </span>
        </div>

        {syncStatus === "pending" && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status" aria-live="polite">
            <RefreshCw size={15} className="shrink-0 animate-spin" aria-hidden="true" />
            <span>資料已暫存在本機，正在同步雲端…</span>
          </div>
        )}
        {syncStatus === "failed" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800" role="alert">
            <span>雲端同步失敗，這筆資料目前只保存在本機；其他裝置尚無法取得。</span>
            <button
              type="button"
              onClick={() => onRetrySync?.()}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-300 bg-white px-2.5 py-1.5 font-bold text-rose-700 hover:bg-rose-100"
            >
              <RefreshCw size={13} aria-hidden="true" />
              重新同步
            </button>
          </div>
        )}

        {activeItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-400">
            {isSpecialInfoPage ? "目前尚無資訊" : "這個資料夾目前沒有資訊"}
          </div>
        ) : (
          <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <SortableContext items={activeItems.map((item) => item.id)} strategy={verticalListSortingStrategy}>
          {activeItems.map((item, itemIndex) => (
            <SortableCard key={item.id} id={item.id} disabled={!canEdit || !isManageMode}>
            {(dragHandle) => <article
              key={item.id}
              className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
            >
              {(() => {
                const standaloneUrl = getStandaloneHttpUrl(item.content);

                return <>
              <div className="mb-2 flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2">
                  <FileText className="mt-0.5 shrink-0 text-stone-500" size={18} />
                  <h4 className="min-w-0 text-base font-bold leading-snug text-slate-800">
                    {standaloneUrl ? (
                      <a
                        href={standaloneUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(event) => {
                          event.preventDefault();
                          openExternalUrl(standaloneUrl);
                        }}
                        className="inline-flex items-center gap-1 text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900"
                      >
                        {item.title}
                        <ExternalLink size={14} aria-label="開啟連結" />
                      </a>
                    ) : (
                      item.title
                    )}
                  </h4>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1">
                  {canEdit && isManageMode && (
                    <div className="flex gap-1">
                      {dragHandle}
                      {(!isSpecialInfoPage || !isSelfGuidedTransportInfoItem(item)) && <>
                      <button
                        type="button"
                        disabled={itemIndex === 0}
                        onClick={() => void moveActiveItem(item.id, -1)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30"
                        aria-label="上移卡片"
                        title="上移"
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={itemIndex === activeItems.length - 1}
                        onClick={() => void moveActiveItem(item.id, 1)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30"
                        aria-label="下移卡片"
                        title="下移"
                      >
                        <ArrowDown size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          openEditForm(item);
                          scrollManagePanelToTop();
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        aria-label="編輯"
                        title="編輯"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                        aria-label="刪除"
                        title="刪除"
                      >
                        <Trash2 size={15} />
                      </button>
                      </>}
                    </div>
                  )}
                  {isSensitiveItem(item) && (
                    <div className="flex items-center gap-1 whitespace-nowrap rounded-md bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-700" title="僅管理者可查看">
                      <LockKeyhole size={12} aria-hidden="true" />
                      僅管理者可查看
                    </div>
                  )}
                </div>
              </div>
              {!standaloneUrl && (
                <CollapsibleContent className="text-sm text-slate-600">
                  {renderContentWithLinks(item.content)}
                </CollapsibleContent>
              )}

                </>;
              })()}
            </article>}
            </SortableCard>
          ))}
          </SortableContext>
          </DndContext>
        )}
      </div>
    </section>
  );
};
