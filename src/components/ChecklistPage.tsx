import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, Check, Copy, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { ChecklistItem } from "../types";
import { useChecklistState } from "../hooks/useChecklistState";
import { readUserSharedChecklist, writeUserSharedChecklist } from "../storage/userSharedChecklistStorage";
import {
  clearPendingSharedChecklistOrder,
  readPendingSharedChecklistOrder,
  writePendingSharedChecklistOrder,
  type PendingSharedChecklistOrder,
} from "../storage/sharedChecklistSyncStorage";
import { SortableCard } from "./SortableCard";
import { releaseFocusedControl } from "../utils/viewportUtils";

const NEW_CATEGORY_VALUE = "__new_category__";

interface ChecklistPageProps {
  tripId: string;
  userEmail: string | null;
  checklistData: ChecklistItem[];
  supabase: SupabaseClient;
  canViewSharedChecklist: boolean;
  canToggleSharedChecklist: boolean;
  canReadCloudSharedChecklist: boolean;
  canSyncSharedChecklist: boolean;
  isOnline: boolean;
  isSharedTripReadOnly: boolean;
  canManageSharedChecklist: boolean;
  copySources: Array<{
    tripId: string;
    title: string;
    items: ChecklistItem[];
  }>;
  onSaveChecklistData: (
    items: ChecklistItem[],
    baseItems?: ChecklistItem[],
  ) => Promise<ChecklistItem[]>;
  onReloadChecklistData: () => Promise<void>;
  onManageModeChange?: (isManaging: boolean) => void;
}

export const ChecklistPage = ({
  tripId,
  userEmail,
  checklistData,
  supabase,
  canViewSharedChecklist,
  canToggleSharedChecklist,
  canReadCloudSharedChecklist,
  canSyncSharedChecklist,
  isOnline,
  isSharedTripReadOnly,
  canManageSharedChecklist,
  copySources,
  onSaveChecklistData,
  onReloadChecklistData,
  onManageModeChange,
}: ChecklistPageProps) => {
  const [isManageMode, setIsManageMode] = useState(false);

  useEffect(() => {
    onManageModeChange?.(isManageMode);
    return () => onManageModeChange?.(false);
  }, [isManageMode, onManageModeChange]);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isCopyOpen, setIsCopyOpen] = useState(false);
  const [copySourceTripId, setCopySourceTripId] = useState("");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [draftCategory, setDraftCategory] = useState("其他");
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [draftLabel, setDraftLabel] = useState("");
  const [isSavingList, setIsSavingList] = useState(false);
  const [isDeleteLocked, setIsDeleteLocked] = useState(false);
  const deleteUnlockTimerRef = useRef<number | null>(null);
  const inlineEditSavingRef = useRef(false);
  const inlineEditCancelledRef = useRef(false);
  const isLocalUserChecklist = Boolean(userEmail && !canReadCloudSharedChecklist);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const initialPendingCloudOrder =
    canSyncSharedChecklist && userEmail
      ? readPendingSharedChecklistOrder(tripId, userEmail)
      : null;
  const [cloudChecklistData, setCloudChecklistData] = useState<ChecklistItem[]>(
    initialPendingCloudOrder?.items ?? checklistData,
  );
  const pendingCloudOrderRef = useRef<PendingSharedChecklistOrder | null>(
    initialPendingCloudOrder,
  );
  const isCloudOrderSyncingRef = useRef(false);
  const cloudOrderSyncPromiseRef = useRef<Promise<void> | null>(null);
  const cloudOrderTimerRef = useRef<number | null>(null);
  const cloudOrderRetryTimerRef = useRef<number | null>(null);
  const syncOnManageExitRef = useRef<(() => Promise<void>) | null>(null);
  const [pendingSyncRetry, setPendingSyncRetry] = useState(0);
  const [, setLocalChecklistRevision] = useState(0);
  const localChecklistData =
    isLocalUserChecklist && userEmail
      ? readUserSharedChecklist(tripId, userEmail, checklistData)
      : checklistData;
  const activeChecklistData = isLocalUserChecklist ? localChecklistData : cloudChecklistData;
  const checklistSeedData = isLocalUserChecklist
    ? activeChecklistData
    : initialPendingCloudOrder?.items ?? checklistData;

  useEffect(() => () => {
    if (deleteUnlockTimerRef.current !== null) {
      window.clearTimeout(deleteUnlockTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!isLocalUserChecklist && !pendingCloudOrderRef.current) {
      setCloudChecklistData(checklistData);
    }
  }, [checklistData, isLocalUserChecklist]);

  const { items, syncStatus, isUserSyncing, toggleChecklistItem, reorderChecklistItems } =
    useChecklistState(
      tripId,
      checklistSeedData,
      supabase,
      canReadCloudSharedChecklist,
      canSyncSharedChecklist,
      isOnline,
      userEmail,
    );

  useEffect(() => {
    if (isLocalUserChecklist || pendingCloudOrderRef.current) return;
    setCloudChecklistData(
      items.map((item) => ({
        id: item.id,
        category: item.category,
        label: item.label,
        updatedAt: item.updatedAt,
      })),
    );
  }, [isLocalUserChecklist, items]);

  const flushPendingCloudOrder = useCallback(async () => {
    if (!canSyncSharedChecklist || !isOnline) return;
    if (cloudOrderSyncPromiseRef.current) {
      await cloudOrderSyncPromiseRef.current;
      return;
    }

    const syncPromise = (async () => {
      if (cloudOrderTimerRef.current !== null) {
        window.clearTimeout(cloudOrderTimerRef.current);
        cloudOrderTimerRef.current = null;
      }
      if (cloudOrderRetryTimerRef.current !== null) {
        window.clearTimeout(cloudOrderRetryTimerRef.current);
        cloudOrderRetryTimerRef.current = null;
      }

      isCloudOrderSyncingRef.current = true;
      try {
        while (navigator.onLine) {
          const pending = userEmail
            ? readPendingSharedChecklistOrder(tripId, userEmail)
            : pendingCloudOrderRef.current;
          if (!pending) break;

          const mergedItems = await onSaveChecklistData(
            pending.items,
            pending.baseItems,
          );
          // 重連時可能仍有舊的雲端快照在元件記憶體中；先以已完成三方
          // 合併的結果更新畫面，避免短暫回退到離線前資料而必須手動刷新。
          setCloudChecklistData(mergedItems);
          reorderChecklistItems(mergedItems);
          // 同步已完成後才讀回旅程快照，讓 App 的全域旅程資料也與共同清單
          // 一致；不依賴恢復連線提示框的手動整頁重新載入。
          await onReloadChecklistData();
          if (!userEmail) {
            pendingCloudOrderRef.current = null;
            break;
          }
          if (
            clearPendingSharedChecklistOrder(
              tripId,
              userEmail,
              pending.revision,
            )
          ) {
            pendingCloudOrderRef.current = null;
            break;
          }
        }
      } catch (error) {
        console.warn(error);
      } finally {
        isCloudOrderSyncingRef.current = false;
        const hasPending = userEmail
          ? Boolean(readPendingSharedChecklistOrder(tripId, userEmail))
          : Boolean(pendingCloudOrderRef.current);
        if (navigator.onLine && hasPending) {
          cloudOrderRetryTimerRef.current = window.setTimeout(() => {
            cloudOrderRetryTimerRef.current = null;
            setPendingSyncRetry((revision) => revision + 1);
          }, 1500);
        }
      }
    })();

    cloudOrderSyncPromiseRef.current = syncPromise;
    try {
      await syncPromise;
    } finally {
      if (cloudOrderSyncPromiseRef.current === syncPromise) {
        cloudOrderSyncPromiseRef.current = null;
      }
    }
  }, [
    isOnline,
    canSyncSharedChecklist,
    onReloadChecklistData,
    onSaveChecklistData,
    reorderChecklistItems,
    tripId,
    userEmail,
  ]);

  useEffect(() => {
    if (isOnline) {
      void flushPendingCloudOrder();
    }
  }, [flushPendingCloudOrder, isOnline, pendingSyncRetry]);

  const reloadCloudChecklist = useCallback(async () => {
    if (
      !isOnline ||
      !canReadCloudSharedChecklist ||
      pendingCloudOrderRef.current ||
      isCloudOrderSyncingRef.current
    ) {
      return;
    }

    try {
      await onReloadChecklistData();
    } catch (error) {
      console.warn(error);
    }
  }, [canReadCloudSharedChecklist, isOnline, onReloadChecklistData]);

  useEffect(() => {
    const reloadWhenVisible = () => {
      if (document.visibilityState === "visible") {
        void reloadCloudChecklist();
      }
    };

    window.addEventListener("focus", reloadCloudChecklist);
    window.addEventListener("online", reloadCloudChecklist);
    document.addEventListener("visibilitychange", reloadWhenVisible);
    void reloadCloudChecklist();

    return () => {
      window.removeEventListener("focus", reloadCloudChecklist);
      window.removeEventListener("online", reloadCloudChecklist);
      document.removeEventListener("visibilitychange", reloadWhenVisible);
    };
  }, [reloadCloudChecklist]);

  const deferCloudOrderSync = useCallback((nextItems: ChecklistItem[]) => {
    setCloudChecklistData(nextItems);
    reorderChecklistItems(nextItems);
    pendingCloudOrderRef.current = userEmail
      ? writePendingSharedChecklistOrder(
          tripId,
          userEmail,
          nextItems,
          activeChecklistData,
        )
      : null;

    if (cloudOrderTimerRef.current !== null) {
      window.clearTimeout(cloudOrderTimerRef.current);
    }
    cloudOrderTimerRef.current = window.setTimeout(() => {
      void flushPendingCloudOrder();
    }, 800);
  }, [activeChecklistData, flushPendingCloudOrder, reorderChecklistItems, tripId, userEmail]);

  const saveChecklistData = async (nextItems: ChecklistItem[]) => {
    if (isLocalUserChecklist && userEmail) {
      writeUserSharedChecklist(tripId, userEmail, nextItems);
      setLocalChecklistRevision((revision) => revision + 1);
      return;
    }
    deferCloudOrderSync(nextItems);
    if (isOnline) {
      await flushPendingCloudOrder();
    }
  };

  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") {
        void flushPendingCloudOrder();
      }
    };

    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
    };
  }, [flushPendingCloudOrder]);

  useEffect(() => () => {
    if (cloudOrderRetryTimerRef.current !== null) {
      window.clearTimeout(cloudOrderRetryTimerRef.current);
    }
  }, []);
  const checkedItemIds = items
    .filter((item) => item.isChecked)
    .map((item) => item.id);
  const visibleCheckedItemIds = checkedItemIds.filter((checkedItemId) =>
    items.some((item) => item.id === checkedItemId),
  );
  const categories = Array.from(
    new Set(activeChecklistData.map((item) => item.category)),
  );
  const syncOnManageExit = useCallback(async () => {
    releaseFocusedControl();
    await flushPendingCloudOrder();
  }, [flushPendingCloudOrder]);

  useEffect(() => {
    syncOnManageExitRef.current = syncOnManageExit;
  }, [syncOnManageExit]);

  useEffect(() => () => {
    void syncOnManageExitRef.current?.();
  }, []);

  const progressPercent =
    items.length > 0
      ? (visibleCheckedItemIds.length / items.length) * 100
      : 0;
  const availableCopySources = copySources.filter(
    (source) => source.tripId !== tripId && source.items.length > 0,
  );
  const selectedCopySource =
    availableCopySources.find((source) => source.tripId === copySourceTripId) ??
    availableCopySources[0];

  if (!canViewSharedChecklist) {
    return (
      <div className="text-center py-12 text-slate-400 bg-white border border-dashed border-slate-200 rounded-xl shadow-sm">
        目前角色無法查看共同檢查清單。
      </div>
    );
  }

  const resetForm = () => {
    setIsFormOpen(false);
    setEditingItemId(null);
    setDraftCategory(categories[0] ?? "其他");
    setIsCustomCategory(false);
    setDraftLabel("");
  };

  const exitManageMode = async (closeUi = true) => {
    await syncOnManageExit();
    if (!closeUi) return;
    setIsManageMode(false);
    setIsCopyOpen(false);
    resetForm();
  };

  const closeManageMode = () => {
    void exitManageMode(true);
  };

  const startCreateItem = () => {
    setEditingItemId(null);
    setDraftCategory(categories[0] ?? "其他");
    setIsCustomCategory(false);
    setDraftLabel("");
    setIsCopyOpen(false);
    setIsFormOpen(true);
  };

  const startEditItem = (item: ChecklistItem) => {
    inlineEditCancelledRef.current = false;
    setEditingItemId(item.id);
    setDraftLabel(item.label);
    setIsCopyOpen(false);
    setIsFormOpen(false);
  };

  const saveChecklistItem = async (event: FormEvent) => {
    event.preventDefault();
    const category = draftCategory.trim();
    const label = draftLabel.trim();
    if (!category || !label) return;

    setIsSavingList(true);
    const now = new Date().toISOString();
    const nextItems = [
      ...activeChecklistData,
      {
        id: `shared_${Date.now().toString(36)}`,
        category,
        label,
        updatedAt: now,
      },
    ];

    await saveChecklistData(nextItems);
    setIsSavingList(false);
    resetForm();
  };

  const saveInlineChecklistItem = async (itemId: string) => {
    if (inlineEditSavingRef.current) return;
    if (inlineEditCancelledRef.current) {
      inlineEditCancelledRef.current = false;
      return;
    }

    const item = activeChecklistData.find((currentItem) => currentItem.id === itemId);
    const label = draftLabel.trim();
    if (!item || !label || label === item.label) {
      setEditingItemId(null);
      setDraftLabel("");
      return;
    }

    inlineEditSavingRef.current = true;
    setIsSavingList(true);
    try {
      await saveChecklistData(
        activeChecklistData.map((currentItem) =>
          currentItem.id === itemId
            ? { ...currentItem, label, updatedAt: new Date().toISOString() }
            : currentItem,
        ),
      );
      setEditingItemId(null);
      setDraftLabel("");
    } finally {
      inlineEditSavingRef.current = false;
      setIsSavingList(false);
    }
  };

  const handleInlineEditKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    itemId: string,
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void saveInlineChecklistItem(itemId);
    }
    if (event.key === "Escape") {
      event.preventDefault();
      inlineEditCancelledRef.current = true;
      setEditingItemId(null);
      setDraftLabel("");
    }
  };

  const cancelInlineEdit = () => {
    inlineEditCancelledRef.current = true;
    setEditingItemId(null);
    setDraftLabel("");
  };

  const deleteChecklistItem = async (itemId: string) => {
    if (isDeleteLocked) return;
    const hasTargetItem = activeChecklistData.some((item) => item.id === itemId);
    if (!hasTargetItem) return;

    setIsDeleteLocked(true);
    setIsSavingList(true);
    try {
      await saveChecklistData(activeChecklistData.filter((item) => item.id !== itemId));
      resetForm();
    } finally {
      setIsSavingList(false);
      if (deleteUnlockTimerRef.current !== null) {
        window.clearTimeout(deleteUnlockTimerRef.current);
      }
      deleteUnlockTimerRef.current = window.setTimeout(() => {
        setIsDeleteLocked(false);
        deleteUnlockTimerRef.current = null;
      }, 1000);
    }
  };

  const moveChecklistItem = async (itemId: string, direction: -1 | 1) => {
    const currentIndex = activeChecklistData.findIndex((item) => item.id === itemId);
    const currentItem = activeChecklistData[currentIndex];
    if (!currentItem) return;

    const siblingIndexes = activeChecklistData
      .map((item, index) => (item.category === currentItem.category ? index : -1))
      .filter((index) => index >= 0);
    const siblingIndex = siblingIndexes.indexOf(currentIndex);
    const targetIndex = siblingIndexes[siblingIndex + direction];
    if (targetIndex === undefined) return;

    const nextItems = [...activeChecklistData];
    [nextItems[currentIndex], nextItems[targetIndex]] = [
      nextItems[targetIndex],
      nextItems[currentIndex],
    ];
    if (isLocalUserChecklist) {
      await saveChecklistData(nextItems);
      return;
    }
    deferCloudOrderSync(nextItems);
  };

  const handleChecklistDragEnd = (category: string, { active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const categoryItems = activeChecklistData.filter((item) => item.category === category);
    const oldIndex = categoryItems.findIndex((item) => item.id === active.id);
    const newIndex = categoryItems.findIndex((item) => item.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reorderedCategoryItems = arrayMove(categoryItems, oldIndex, newIndex);
    let categoryIndex = 0;
    const nextItems = activeChecklistData.map((item) =>
      item.category === category ? reorderedCategoryItems[categoryIndex++] : item,
    );
    if (isLocalUserChecklist) {
      void saveChecklistData(nextItems);
      return;
    }
    deferCloudOrderSync(nextItems);
  };

  const saveCategoryOrder = (nextCategories: string[]) => {
    const nextItems = nextCategories.flatMap((category) =>
      activeChecklistData.filter((item) => item.category === category),
    );

    if (isLocalUserChecklist) {
      void saveChecklistData(nextItems);
      return;
    }

    deferCloudOrderSync(nextItems);
  };

  const moveCategory = (category: string, direction: -1 | 1) => {
    const currentIndex = categories.indexOf(category);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= categories.length) {
      return;
    }

    saveCategoryOrder(arrayMove(categories, currentIndex, targetIndex));
  };

  const handleCategoryDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;

    const oldIndex = categories.findIndex((category) => `category_${category}` === active.id);
    const newIndex = categories.findIndex((category) => `category_${category}` === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    saveCategoryOrder(arrayMove(categories, oldIndex, newIndex));
  };

  const copyChecklistItems = async () => {
    if (!selectedCopySource) return;

    setIsSavingList(true);
    await saveChecklistData(
      selectedCopySource.items.map((item, index) => ({
        id: `shared_copy_${Date.now().toString(36)}_${index}`,
        category: item.category,
        label: item.label,
        updatedAt: new Date().toISOString(),
      })),
    );
    setIsSavingList(false);
    setIsCopyOpen(false);
  };

  const renderCategoryControl = () => (
    <div className="space-y-2">
      <select
        value={isCustomCategory ? NEW_CATEGORY_VALUE : draftCategory}
        onChange={(event) => {
          const value = event.target.value;
          if (value === NEW_CATEGORY_VALUE) {
            setIsCustomCategory(true);
            setDraftCategory("");
            return;
          }
          setIsCustomCategory(false);
          setDraftCategory(value);
        }}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500"
        aria-label="共同檢查清單分類"
      >
        {categories.length === 0 && <option value="其他">其他</option>}
        {categories.map((category) => (
          <option key={category} value={category}>
            {category}
          </option>
        ))}
        <option value={NEW_CATEGORY_VALUE}>新增分類…</option>
      </select>
      {isCustomCategory && (
        <input
          value={draftCategory}
          onChange={(event) => setDraftCategory(event.target.value)}
          placeholder="輸入新分類名稱"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
          autoComplete="off"
          required
        />
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
        <div className="flex justify-between items-center mb-2 text-sm font-bold text-slate-700">
          <span>準備進度</span>
          <span className="text-rose-700">
            {Math.round(progressPercent)}% ({visibleCheckedItemIds.length}/
            {items.length})
          </span>
        </div>
        <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
          <div
            className="bg-rose-600 h-full transition-all duration-500 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        {isSharedTripReadOnly && (
          <p className="mt-3 text-xs font-medium text-slate-500">
            歷史行程目前為唯讀；仍可查看共同清單，但無法勾選或管理。
          </p>
        )}
        {!isSharedTripReadOnly && !canToggleSharedChecklist && (
          <p className="mt-3 text-xs font-medium text-slate-500">
            目前角色可查看共同檢查清單，但不可勾選。
          </p>
        )}
        {!isSharedTripReadOnly && canSyncSharedChecklist && (
          <p className="mt-3 text-xs font-medium text-slate-500">
            {!isOnline && "離線，變更暫存本機"}
            {isOnline && (isUserSyncing || syncStatus === "syncing") && "同步中"}
            {isOnline && syncStatus === "synced" && "已同步"}
            {isOnline && syncStatus === "error" && "同步失敗，已保留本機變更"}
            {isOnline && syncStatus === "local" && "目前資料先保存於本機。"}
          </p>
        )}
        {!isSharedTripReadOnly && !canSyncSharedChecklist && userEmail && (
          <p className="mt-3 text-xs font-medium text-slate-500">
            已從雲端下載原始清單，編輯後只儲存在本地設備上。
          </p>
        )}
        {canManageSharedChecklist && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={isManageMode ? closeManageMode : () => setIsManageMode(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              {isManageMode ? <X size={14} /> : <Pencil size={14} />}
              {isManageMode ? "退出" : "管理"}
            </button>
          </div>
        )}
      </div>

        {canManageSharedChecklist && isManageMode && canSyncSharedChecklist && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">共同清單管理</h3>
            <button
              type="button"
              onClick={closeManageMode}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              aria-label="退出"
              title="退出"
            >
              <X size={15} />
            </button>
          </div>
          <div className="space-y-3">
            {canSyncSharedChecklist && <p className="rounded-lg border border-amber-300 bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900">
              若要複製舊清單，請先不要新增項目。
            </p>}
            {canSyncSharedChecklist && !isOnline && (
              <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700">
                目前為離線狀態，共同歷史清單須連線後才能複製；請恢復連線後再使用複製清單。
              </p>
            )}
            <div className={`grid gap-2 ${canSyncSharedChecklist ? "grid-cols-2" : "grid-cols-1"}`}>
              <button
                type="button"
                onClick={startCreateItem}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                <Plus size={14} />
                新增項目
              </button>
              {canSyncSharedChecklist && <button
                type="button"
                onClick={() => {
                  setCopySourceTripId(selectedCopySource?.tripId ?? "");
                  setIsFormOpen(false);
                  setIsCopyOpen(true);
                }}
                disabled={!isOnline || availableCopySources.length === 0}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Copy size={14} />
                複製清單
              </button>}
            </div>
          </div>
        </div>
      )}

      {canManageSharedChecklist && isManageMode && isCopyOpen && isOnline && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">複製共同清單</h3>
            <button
              type="button"
              onClick={() => setIsCopyOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              aria-label="關閉"
              title="關閉"
            >
              <X size={15} />
            </button>
          </div>
          <div className="space-y-3">
            <select
              value={selectedCopySource?.tripId ?? ""}
              onChange={(event) => setCopySourceTripId(event.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-rose-500"
            >
              {availableCopySources.map((source) => (
                <option key={source.tripId} value={source.tripId}>
                  {source.title}
                </option>
              ))}
            </select>
            <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-slate-100 bg-slate-50 p-3">
              {selectedCopySource?.items.map((item) => (
                <div key={item.id} className="text-sm text-slate-700">
                  <span className="font-bold text-slate-500">{item.category}</span>
                  <span className="mx-1 text-slate-300">/</span>
                  {item.label}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void copyChecklistItems()}
              disabled={!isOnline || !selectedCopySource || isSavingList}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-rose-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Copy size={16} />
              複製到目前旅程
            </button>
          </div>
        </div>
      )}

      {canManageSharedChecklist && isManageMode && isFormOpen && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">
              新增共同檢查事項
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="取消"
              title="取消"
            >
              <X size={15} />
            </button>
          </div>
          <form onSubmit={saveChecklistItem} className="space-y-2">
              {renderCategoryControl()}
              <input
                value={draftLabel}
                onChange={(event) => setDraftLabel(event.target.value)}
                placeholder="項目名稱"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                required
              />
              <button
                type="submit"
                disabled={isSavingList}
                className="w-full rounded-lg bg-rose-700 px-3 py-2 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-60"
              >
                {isSavingList ? "儲存中..." : "新增項目"}
              </button>
            </form>
        </div>
      )}

      {canManageSharedChecklist && isManageMode && !canSyncSharedChecklist && !isFormOpen && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">新增共同檢查事項</h3>
            <button
              type="button"
              onClick={closeManageMode}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="關閉"
              title="關閉"
            >
              <X size={15} />
            </button>
          </div>
          <form onSubmit={saveChecklistItem} className="space-y-2">
            {renderCategoryControl()}
            <input
              value={draftLabel}
              onChange={(event) => setDraftLabel(event.target.value)}
              placeholder="項目名稱"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              required
            />
            <button
              type="submit"
              disabled={isSavingList}
              className="w-full rounded-lg bg-rose-700 px-3 py-2 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-60"
            >
              {isSavingList ? "儲存中..." : "新增項目"}
            </button>
          </form>
        </div>
      )}

      {items.length === 0 && (
        <div className="text-center py-12 text-slate-400 bg-white border border-dashed border-slate-200 rounded-xl shadow-sm">
          此行程尚未配置檢查清單。
        </div>
      )}

      <DndContext sensors={sensors} onDragEnd={handleCategoryDragEnd}>
        <SortableContext
          items={categories.map((category) => `category_${category}`)}
          strategy={verticalListSortingStrategy}
        >
          {categories.map((category, categoryIndex) => (
            <SortableCard
              key={category}
              id={`category_${category}`}
              disabled={!canManageSharedChecklist || !isManageMode}
            >
              {(categoryDragHandle) => (
                <div className="space-y-2">
                  <div className="flex min-h-8 items-center gap-1 pl-1">
                    <h3 className="mr-auto text-sm font-extrabold uppercase tracking-wider text-slate-400">
                      {category}
                    </h3>
                    {canManageSharedChecklist && isManageMode && (
                      <div className="flex shrink-0 items-center gap-1">
                        {categoryDragHandle}
                        <button
                          type="button"
                          disabled={categoryIndex === 0 || isSavingList}
                          onClick={() => moveCategory(category, -1)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                          aria-label="上移分類"
                          title="上移分類"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={categoryIndex === categories.length - 1 || isSavingList}
                          onClick={() => moveCategory(category, 1)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                          aria-label="下移分類"
                          title="下移分類"
                        >
                          <ArrowDown size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                  <DndContext sensors={sensors} onDragEnd={(event) => handleChecklistDragEnd(category, event)}>
                    <SortableContext items={items.filter((item) => item.category === category).map((item) => item.id)} strategy={verticalListSortingStrategy}>
                      <div className="bg-white rounded-xl border border-slate-200/60 shadow-sm overflow-hidden divide-y divide-slate-100">
            {items
              .filter((item) => item.category === category)
              .map((item, itemIndex, categoryItems) => {
                const isChecked = item.isChecked;

                return (
                  <SortableCard
                    key={item.id}
                    id={item.id}
                    disabled={!canManageSharedChecklist || !isManageMode}
                  >
                  {(dragHandle) => <div
                    className={`flex w-full items-start gap-3 p-4 text-left transition-colors select-none ${
                      canToggleSharedChecklist
                        ? "hover:bg-slate-50/80 cursor-pointer"
                        : "cursor-not-allowed bg-slate-50/40"
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!canToggleSharedChecklist || editingItemId === item.id}
                      onClick={() => toggleChecklistItem(item.id)}
                      className="flex shrink-0 items-start text-left"
                      aria-label={isChecked ? `取消勾選 ${item.label}` : `勾選 ${item.label}`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all ${
                          isChecked
                            ? "bg-rose-600 border-rose-600 text-white shadow-sm scale-105"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {isChecked && <Check size={14} strokeWidth={3} />}
                      </span>
                    </button>
                    {editingItemId === item.id ? (
                      <input
                        value={draftLabel}
                        onChange={(event) => setDraftLabel(event.target.value)}
                        onBlur={() => void saveInlineChecklistItem(item.id)}
                        onKeyDown={(event) => handleInlineEditKeyDown(event, item.id)}
                        autoFocus
                        aria-label="編輯共同清單項目文字"
                        className="min-w-0 flex-1 rounded-md border border-rose-300 bg-white px-2 py-1 text-sm font-medium leading-relaxed text-slate-700 outline-none ring-2 ring-rose-200"
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={!canToggleSharedChecklist}
                        onClick={() => toggleChecklistItem(item.id)}
                        className={`min-w-0 flex-1 break-words text-left text-sm font-medium leading-relaxed transition-all ${
                          isChecked ? "text-slate-400 line-through" : "text-slate-700"
                        }`}
                      >
                        {item.label}
                      </button>
                    )}
                    {canManageSharedChecklist && isManageMode && (
                      <div className="flex shrink-0 items-center gap-1">
                        {editingItemId === item.id ? (
                          <>
                            <button
                              type="button"
                              disabled={isSavingList || !draftLabel.trim()}
                              onClick={() => void saveInlineChecklistItem(item.id)}
                              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                              aria-label="儲存"
                              title="儲存"
                            >
                              <Save size={14} />
                            </button>
                            <button
                              type="button"
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={cancelInlineEdit}
                              className="rounded-lg bg-white p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              aria-label="取消"
                              title="取消"
                            >
                              <X size={14} />
                            </button>
                          </>
                        ) : (
                          <>
                            {dragHandle}
                            <button
                              type="button"
                              disabled={itemIndex === 0 || isSavingList}
                              onClick={() => void moveChecklistItem(item.id, -1)}
                              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                              aria-label="上移項目"
                              title="上移"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              type="button"
                              disabled={itemIndex === categoryItems.length - 1 || isSavingList}
                              onClick={() => void moveChecklistItem(item.id, 1)}
                              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                              aria-label="下移項目"
                              title="下移"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button
                              type="button"
                              disabled={isSavingList}
                              onClick={() => startEditItem(item)}
                              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              aria-label="編輯共同清單項目"
                              title="編輯共同清單項目"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              disabled={isSavingList || isDeleteLocked}
                              onClick={() => void deleteChecklistItem(item.id)}
                              className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-30"
                              aria-label="刪除共同清單項目"
                              title="刪除共同清單項目"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>}
                  </SortableCard>
                );
              })}
                      </div>
                    </SortableContext>
                  </DndContext>
                </div>
              )}
            </SortableCard>
          ))}
        </SortableContext>
      </DndContext>
    </div>
  );
};
