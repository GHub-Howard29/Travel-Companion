import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  TravelKnowledgeData,
  TravelKnowledgeFolder,
  TravelKnowledgeItem,
} from "../types";

interface FolderRow {
  id: string;
  title: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface ItemRow {
  id: string;
  folder_id: string;
  title: string;
  content: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

const toFolder = (row: FolderRow): TravelKnowledgeFolder => ({
  id: row.id,
  title: row.title,
  sortOrder: row.sort_order,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toItem = (row: ItemRow): TravelKnowledgeItem => ({
  id: row.id,
  folderId: row.folder_id,
  title: row.title,
  content: row.content,
  sortOrder: row.sort_order,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const throwOnError = (error: { message: string; code?: string } | null) => {
  if (!error) return;
  const missingSchema = error.code === "42P01" || error.code === "PGRST205";
  throw new Error(missingSchema
    ? "旅行小知識資料表尚未部署，請先套用專案 migration。"
    : error.message);
};

export const fetchTravelKnowledge = async (
  supabase: SupabaseClient,
): Promise<TravelKnowledgeData> => {
  const [folderResult, itemResult] = await Promise.all([
    supabase
      .from("travel_knowledge_folders")
      .select("id, title, sort_order, created_at, updated_at")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("travel_knowledge_items")
      .select("id, folder_id, title, content, sort_order, created_at, updated_at")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);
  throwOnError(folderResult.error);
  throwOnError(itemResult.error);
  return {
    folders: ((folderResult.data ?? []) as FolderRow[]).map(toFolder),
    items: ((itemResult.data ?? []) as ItemRow[]).map(toItem),
  };
};

export const saveTravelKnowledgeFolder = async (
  supabase: SupabaseClient,
  input: Pick<TravelKnowledgeFolder, "title" | "sortOrder"> & { id?: string },
): Promise<TravelKnowledgeFolder> => {
  const payload = {
    ...(input.id ? { id: input.id } : {}),
    title: input.title.trim(),
    sort_order: input.sortOrder,
  };
  const { data, error } = await supabase
    .from("travel_knowledge_folders")
    .upsert(payload)
    .select("id, title, sort_order, created_at, updated_at")
    .single();
  throwOnError(error);
  return toFolder(data as FolderRow);
};

export const deleteTravelKnowledgeFolder = async (
  supabase: SupabaseClient,
  folderId: string,
): Promise<void> => {
  const { error } = await supabase
    .from("travel_knowledge_folders")
    .delete()
    .eq("id", folderId);
  throwOnError(error);
};

export const saveTravelKnowledgeItem = async (
  supabase: SupabaseClient,
  input: Pick<TravelKnowledgeItem, "folderId" | "title" | "content" | "sortOrder"> & { id?: string },
): Promise<TravelKnowledgeItem> => {
  const payload = {
    ...(input.id ? { id: input.id } : {}),
    folder_id: input.folderId,
    title: input.title.trim(),
    content: input.content,
    sort_order: input.sortOrder,
  };
  const { data, error } = await supabase
    .from("travel_knowledge_items")
    .upsert(payload)
    .select("id, folder_id, title, content, sort_order, created_at, updated_at")
    .single();
  throwOnError(error);
  return toItem(data as ItemRow);
};

export const deleteTravelKnowledgeItem = async (
  supabase: SupabaseClient,
  itemId: string,
): Promise<void> => {
  const { error } = await supabase
    .from("travel_knowledge_items")
    .delete()
    .eq("id", itemId);
  throwOnError(error);
};
