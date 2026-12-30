export interface TravelKnowledgeFolder {
  id: string;
  title: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface TravelKnowledgeItem {
  id: string;
  folderId: string;
  title: string;
  content: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface TravelKnowledgeData {
  folders: TravelKnowledgeFolder[];
  items: TravelKnowledgeItem[];
}
