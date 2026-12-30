import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowDown, ArrowUp, BookOpen, FileText, FolderOpen, Pencil, Plus, RefreshCw, Save, Settings2, Trash2, X } from "lucide-react";
import type { TravelKnowledgeData, TravelKnowledgeFolder, TravelKnowledgeItem } from "../types";
import { deleteTravelKnowledgeFolder, deleteTravelKnowledgeItem, fetchTravelKnowledge, saveTravelKnowledgeFolder, saveTravelKnowledgeItem } from "../services/travelKnowledgeCloudService";
import { RichTextColorEditor } from "./RichTextColorEditor";
import { CollapsibleContent } from "./CollapsibleContent";
import { openExternalUrl } from "../utils/browserSecurity";
import { parseOtherInfoContentLinks } from "../utils/otherInfoUtils";
import { getRichTextRuns } from "../utils/richText";

interface TravelKnowledgePageProps {
  supabase: SupabaseClient;
  canManage: boolean;
  isOnline: boolean;
}

const renderContent = (content: string) => {
  const lines = parseOtherInfoContentLinks(content);
  let offset = 0;
  return lines.map((line, lineIndex) => {
    const result = (
      <span key={lineIndex}>
        {line.map((part, partIndex) => {
          const start = offset;
          offset += part.text.length;
          const colored = getRichTextRuns(content, start, offset).map((run, index) => (
            <span key={index} style={run.color ? { color: run.color } : undefined}>{run.text}</span>
          ));
          if (part.type === "text") return <span key={partIndex}>{colored}</span>;
          return <a key={partIndex} href={part.text} target="_blank" rel="noopener noreferrer"
            onClick={(event) => { event.preventDefault(); openExternalUrl(part.text); }}
            className="break-all font-semibold text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900">{colored}</a>;
        })}
        {lineIndex < lines.length - 1 && <br />}
      </span>
    );
    if (lineIndex < lines.length - 1) offset += 1;
    return result;
  });
};

const sortByOrder = <T extends { sortOrder: number; createdAt: string }>(items: T[]) =>
  [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));

const emptyData: TravelKnowledgeData = { folders: [], items: [] };

export default function TravelKnowledgePage({ supabase, canManage, isOnline }: TravelKnowledgePageProps) {
  const [data, setData] = useState<TravelKnowledgeData>(emptyData);
  const [activeFolderId, setActiveFolderId] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isManageMode, setIsManageMode] = useState(false);
  const [isFolderManagerOpen, setIsFolderManagerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ id?: string; folderId: string; title: string; content: string } | null>(null);
  const [folderDraft, setFolderDraft] = useState("");
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      const next = await fetchTravelKnowledge(supabase);
      setData({ folders: sortByOrder(next.folders), items: sortByOrder(next.items) });
      setError(null);
      setActiveFolderId((current) => next.folders.some((folder) => folder.id === current)
        ? current : sortByOrder(next.folders)[0]?.id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "旅行小知識讀取失敗。");
    } finally {
      setIsLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    let isActive = true;
    const load = async () => {
      try {
        const next = await fetchTravelKnowledge(supabase);
        if (!isActive) return;
        setData({ folders: sortByOrder(next.folders), items: sortByOrder(next.items) });
        setError(null);
        setActiveFolderId((current) => next.folders.some((folder) => folder.id === current)
          ? current : sortByOrder(next.folders)[0]?.id ?? "");
      } catch (cause) {
        if (isActive) setError(cause instanceof Error ? cause.message : "旅行小知識讀取失敗。");
      } finally {
        if (isActive) setIsLoading(false);
      }
    };
    void load();
    return () => { isActive = false; };
  }, [supabase]);

  const folders = useMemo(() => sortByOrder(data.folders), [data.folders]);
  const activeFolder = folders.find((folder) => folder.id === activeFolderId);
  const activeItems = useMemo(
    () => sortByOrder(data.items.filter((item) => item.folderId === activeFolderId)),
    [activeFolderId, data.items],
  );

  const runSave = async (operation: () => Promise<void>) => {
    if (!canManage || !isOnline || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      await operation();
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "儲存失敗。");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveItem = async () => {
    if (!form || !form.title.trim() || !form.folderId) return;
    await runSave(async () => {
      const sortOrder = form.id
        ? data.items.find((item) => item.id === form.id)?.sortOrder ?? activeItems.length
        : data.items.filter((item) => item.folderId === form.folderId).length;
      await saveTravelKnowledgeItem(supabase, {
        ...(form.id ? { id: form.id } : {}),
        folderId: form.folderId,
        title: form.title.trim(),
        content: form.content,
        sortOrder,
      });
      setForm(null);
    });
  };

  const handleMoveItem = async (_item: TravelKnowledgeItem, step: number) => {
    const index = activeItems.findIndex((entry) => entry.id === _item.id);
    const target = index + step;
    if (target < 0 || target >= activeItems.length) return;
    const next = [...activeItems];
    [next[index], next[target]] = [next[target], next[index]];
    await runSave(async () => {
      for (let order = 0; order < next.length; order += 1) {
        const current = next[order];
        await saveTravelKnowledgeItem(supabase, {
          id: current.id, folderId: current.folderId, title: current.title,
          content: current.content, sortOrder: order,
        });
      }
    });
  };

  const handleSaveFolder = async () => {
    const title = folderDraft.trim();
    if (!title) return;
    const existing = editingFolderId ? folders.find((folder) => folder.id === editingFolderId) : undefined;
    await runSave(async () => {
      const saved = await saveTravelKnowledgeFolder(supabase, {
        ...(existing ? { id: existing.id } : {}),
        title, sortOrder: existing?.sortOrder ?? folders.length,
      });
      setActiveFolderId(saved.id);
      setFolderDraft("");
      setEditingFolderId(null);
    });
  };

  const handleMoveFolder = async (_folder: TravelKnowledgeFolder, step: number) => {
    const index = folders.findIndex((entry) => entry.id === _folder.id);
    const target = index + step;
    if (target < 0 || target >= folders.length) return;
    const next = [...folders];
    [next[index], next[target]] = [next[target], next[index]];
    await runSave(async () => {
      for (let order = 0; order < next.length; order += 1) {
        const entry = next[order];
        await saveTravelKnowledgeFolder(supabase, { id: entry.id, title: entry.title, sortOrder: order });
      }
    });
  };

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2"><BookOpen size={20} className="text-teal-700" /><h2 className="text-lg font-bold text-slate-900">旅行小知識</h2></div>
        {canManage && (
          <button type="button" onClick={() => setIsManageMode((value) => !value)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${isManageMode ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
            {isManageMode ? <X size={14} /> : <Settings2 size={14} />}{isManageMode ? "退出" : "管理"}
          </button>
        )}
      </div>

      {isManageMode && canManage && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-slate-800">管理旅行小知識</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => { setIsFolderManagerOpen((value) => !value); setForm(null); }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"><FolderOpen size={14} />分類管理</button>
              <button type="button" disabled={!activeFolderId || isSaving || !isOnline}
                onClick={() => setForm({ folderId: activeFolderId, title: "", content: "" })}
                className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"><Plus size={14} />新增資訊</button>
            </div>
          </div>
          {!isOnline && <p className="text-xs text-amber-800">目前離線，管理功能暫停。</p>}
          {isFolderManagerOpen && (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
              <div className="flex gap-2">
                <input value={folderDraft} onChange={(event) => setFolderDraft(event.target.value)} maxLength={40}
                  placeholder="輸入分類名稱" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <button type="button" disabled={!folderDraft.trim() || isSaving || !isOnline} onClick={() => void handleSaveFolder()}
                  className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"><Save size={14} />{editingFolderId ? "儲存" : "新增"}</button>
                {editingFolderId && <button type="button" onClick={() => { setEditingFolderId(null); setFolderDraft(""); }}
                  aria-label="取消編輯分類" className="rounded-lg border border-slate-200 px-2"><X size={14} /></button>}
              </div>
              {folders.map((folder, index) => (
                <div key={folder.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{folder.title}</span>
                  <button type="button" disabled={index === 0 || isSaving} onClick={() => void handleMoveFolder(folder, -1)} aria-label="分類上移" className="rounded p-1 text-slate-500 disabled:opacity-30"><ArrowUp size={15} /></button>
                  <button type="button" disabled={index === folders.length - 1 || isSaving} onClick={() => void handleMoveFolder(folder, 1)} aria-label="分類下移" className="rounded p-1 text-slate-500 disabled:opacity-30"><ArrowDown size={15} /></button>
                  <button type="button" onClick={() => { setEditingFolderId(folder.id); setFolderDraft(folder.title); }} aria-label="編輯分類" className="rounded p-1 text-slate-500"><Pencil size={15} /></button>
                  <button type="button" disabled={data.items.some((item) => item.folderId === folder.id) || isSaving}
                    onClick={() => void runSave(() => deleteTravelKnowledgeFolder(supabase, folder.id))}
                    aria-label="刪除分類" title={data.items.some((item) => item.folderId === folder.id) ? "請先移除此分類內的資訊" : "刪除分類"}
                    className="rounded p-1 text-rose-600 disabled:opacity-30"><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
          )}
          {form && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
              <h3 className="text-sm font-bold text-slate-800">{form.id ? "編輯資訊" : "新增資訊"}</h3>
              <select value={form.folderId} onChange={(event) => setForm((current) => current ? { ...current, folderId: event.target.value } : current)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.title}</option>)}
              </select>
              <input value={form.title} onChange={(event) => setForm((current) => current ? { ...current, title: event.target.value } : current)}
                maxLength={100} placeholder="標題" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              <RichTextColorEditor value={form.content} onChange={(content) => setForm((current) => current ? { ...current, content } : current)} placeholder="內容" />
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600">取消</button>
                <button type="button" disabled={!form.title.trim() || isSaving || !isOnline} onClick={() => void handleSaveItem()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-stone-900 px-3 py-2 text-sm font-bold text-white disabled:opacity-40"><Save size={14} />儲存</button>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="alert">
          <span>{error}</span><button type="button" onClick={() => void reload()} className="shrink-0 underline">重新載入</button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {folders.map((folder) => {
          const count = data.items.filter((item) => item.folderId === folder.id).length;
          return (
            <button key={folder.id} type="button" onClick={() => { setActiveFolderId(folder.id); setForm(null); }}
              className={`flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-colors ${activeFolderId === folder.id ? "border-teal-700 bg-stone-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
              <FolderOpen size={14} className="shrink-0" /><span className="min-w-0 flex-1 truncate">{folder.title}</span>
              <span className={`rounded-full px-1.5 py-0.5 ${activeFolderId === folder.id ? "bg-white/15" : "bg-slate-100 text-slate-500"}`}>{count}</span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="py-12 text-center text-sm text-slate-400"><RefreshCw size={18} className="mx-auto mb-2 animate-spin" />正在載入旅行小知識…</div>
      ) : folders.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-400">{canManage ? "尚無分類，請進入管理後新增分類。" : "目前尚無旅行小知識。"}</div>
      ) : activeItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-400">{activeFolder?.title ?? "此分類"}目前尚無資訊</div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2"><h3 className="text-sm font-extrabold text-slate-700">{activeFolder?.title}</h3><span className="text-xs font-semibold text-slate-400">{activeItems.length} 筆</span></div>
          {activeItems.map((item, index) => (
            <article key={item.id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2"><FileText size={18} className="mt-0.5 shrink-0 text-stone-500" /><h4 className="min-w-0 text-base font-bold leading-snug text-slate-800">{item.title}</h4></div>
                {isManageMode && canManage && (
                  <div className="flex shrink-0 gap-1">
                    <button type="button" disabled={index === 0 || isSaving} onClick={() => void handleMoveItem(item, -1)} aria-label="資訊上移" className="rounded p-1 text-slate-500 disabled:opacity-30"><ArrowUp size={15} /></button>
                    <button type="button" disabled={index === activeItems.length - 1 || isSaving} onClick={() => void handleMoveItem(item, 1)} aria-label="資訊下移" className="rounded p-1 text-slate-500 disabled:opacity-30"><ArrowDown size={15} /></button>
                    <button type="button" onClick={() => setForm({ id: item.id, folderId: item.folderId, title: item.title, content: item.content })} aria-label="編輯資訊" className="rounded p-1 text-slate-500"><Pencil size={15} /></button>
                    <button type="button" disabled={isSaving} onClick={() => { if (window.confirm("確定刪除此筆旅行小知識？")) void runSave(() => deleteTravelKnowledgeItem(supabase, item.id)); }}
                      aria-label="刪除資訊" className="rounded p-1 text-rose-600 disabled:opacity-30"><Trash2 size={15} /></button>
                  </div>
                )}
              </div>
              <CollapsibleContent className="text-sm text-slate-600">{renderContent(item.content)}</CollapsibleContent>
            </article>
          ))}
        </div>
      )}
      {isSaving && <p className="text-center text-xs text-slate-400" role="status">正在儲存…</p>}
    </section>
  );
}
