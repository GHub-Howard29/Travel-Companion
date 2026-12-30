import type { OtherInfoItem } from "./otherInfo";
import type { Folder } from "./folder";

/** Shared default used by the existing manual-create form and Excel V1. */
export const DEFAULT_TRIP_CURRENCY = {
  code: "TWD",
  symbol: "NT$",
} as const;

// 1. 對應 list.json 的行程元資料型別
export interface TripMeta {
  id: string;
  title: string;
  departureDate: string; // 格式統一為 YYYY-MM-DD
  dayCount?: number;
  mode?: TripMode;
  detailPath?: string;
  participants: string[];
  participantEmailMap?: Record<string, string>;
  /** V3.9.26: Cloud visibility; legacy records remain publicly readable until migration. */
  isPublic?: boolean;
  currencyConfig: {
    code: string;
    symbol: string;
  };
}

export interface TripEditorInput {
  title: string;
  departureDate: string;
  dayCount: number;
  showLunarDate: boolean;
  showJapaneseWeekday: boolean;
  showMemorialCover: boolean;
  tripCoverPhoto?: TripCoverPhoto | null;
  mode: TripMode;
  participants: string[];
  participantEmailMap: Record<string, string>;
  /** Only super_admin may change this; server must enforce. */
  isPublic?: boolean;
  editorEmails: string[];
  currencyCode: string;
  currencySymbol: string;
}

export interface ConfirmedPlace {
  /** Google Maps 政策允許永久保存的穩定識別；顯示文案仍沿用使用者輸入。 */
  placeId: string;
  /** 地點確認時取得並隨卡片保存的原始 WGS84 座標；舊卡片可能缺值。 */
  latitude?: number;
  longitude?: number;
}

export type TravelMode = "drive" | "walk" | "transit";

export type TransitVehicle =
  | "bus"
  | "rail"
  | "subway"
  | "tram"
  | "ferry"
  | "other";

export interface SavedTravelEstimate {
  mode: TravelMode;
  durationSeconds: number;
  distanceMeters: number;
  originKey: string;
  destinationKey: string;
  queriedAt: string;
  expiresAt: string;
  departureTimeBasis?: string;
  transitDaytimeFallback?: boolean;
  transitVehicle?: TransitVehicle;
}

interface ItineraryCoverPhotoBase {
  storagePath: string;
  selectedAt: string;
  modified: true;
  width: number;
  height: number;
  mime: "image/webp";
  size: number;
}

export interface WikimediaItineraryCoverPhoto extends ItineraryCoverPhotoBase {
  source: "wikimedia-commons";
  fileTitle: string;
  sourcePageUrl: string;
  creator: string;
  credit?: string;
  license: string;
  licenseUrl?: string;
  sourceSha1?: string;
  sourceRevisionAt?: string;
  transformation?:
    | "cropped-resized-and-webp-transcoded"
    | "blurred-background-resized-and-webp-transcoded";
}

export interface UserUploadItineraryCoverPhoto extends ItineraryCoverPhotoBase {
  source: "user-upload";
  transformation: "blurred-background-resized-and-webp-transcoded";
}

export type ItineraryCoverPhoto = WikimediaItineraryCoverPhoto | UserUploadItineraryCoverPhoto;

/** Dedicated 4:5 portrait photo metadata for the trip intro / memorial cover. */
export interface TripCoverPhoto extends ItineraryCoverPhotoBase {
  source: "user-upload";
  transformation: "blurred-background-resized-and-webp-transcoded";
}

// 2. 對應詳細行程中的單一時間軸項目
export interface ItineraryItem {
  /** V3.8.0 起使用的穩定卡片識別；舊資料於下一次行程寫入時補齊。 */
  id?: string;
  /** 到達時間；舊資料沿用既有 time 欄位 */
  time: string;
  /** 離開時間；未輸入時儲存為到達時間 */
  departureTime?: string;
  title: string;
  type: string;
  typeColor: string;
  desc: string;
  location: string;
  /** 經管理者確認、可穩定供 Places／Routes 使用的地點。 */
  place?: ConfirmedPlace;
  /** MAPCODE value: either manually entered or returned by the desktop Mapion bridge. */
  mapCode?: string;
  /** Missing on legacy cards; manual values must never be overwritten by background conversion. */
  mapCodeSource?: "manual" | "automatic";
  /** Only a terminal Mapion round-trip coordinate mismatch is persisted; transient failures remain UI-only. */
  mapCodeStatus?: "rejected";
  /** V3.10.1：僅在卡片成功儲存後生效；舊資料缺值視為未啟用。 */
  showWeather?: boolean;
  /** 明確標記航班卡片；不依標題是否包含「機場」推測。 */
  travelKind?: "flight";
  /** V3.9.22：餐飲／其他卡片可覆寫是否納入交通節點；舊資料依類型套用預設。 */
  includeInTravelCalculation?: boolean;
  /** 永久保留的交通方式偏好；Google 預估資料過期後仍用於維持區段。 */
  travelModeToNext?: TravelMode;
  /** 日本 Google Routes Transit 受地區限制時，由使用者輸入的來源卡片人工交通分鐘數。 */
  manualTravelDurationMinutes?: number;
  /** 由本卡片前往下一張相鄰卡片的最後儲存交通結果。 */
  travelToNext?: SavedTravelEstimate;
  /** 管理者自 Wikimedia Commons 選定或自行上傳並保存至專案 Storage 的卡片照片。 */
  coverPhoto?: ItineraryCoverPhoto;
  /** 點擊後直接開啟「其他資訊」中的指定子分類。 */
  otherInfoFolderId?: string;
}

// 3. 對應詳細行程中的行前檢查清單項目
export interface ChecklistItem {
  id: string;
  category: string;
  label: string;
  updatedAt?: string;
}

export type TripMode = "guided" | "selfGuided";

// 4. 對應詳細行程中的自駕/客製化區塊
export interface CustomTabConfig {
  subtitle: string;
  mainText: string;
}

export type SidebarItemType =
  | "itinerary"
  | "checklist"
  | "privateChecklist"
  | "expense"
  | "exchangeRate"
  | "travelKnowledge"
  | "text"
  | "otherInfo";

export interface SidebarItemConfig {
  id: string;
  title: string;
  type: SidebarItemType;
}

// 5. 對應詳細行程（free-travel.json / group-tour.json）的完整內容架構
export interface TripDetail {
  id: string;
  title: string;
  departureDate: string;
  isPublic: boolean;
  sidebarConfig: SidebarItemConfig[];
  content: {
    mode?: TripMode;
    /** 僅供本機測試資料同步識別；不得用來判斷使用者或權限。 */
    testPurpose?: "three-way-sync";
    /** 未設定時沿用舊旅程行為：顯示農曆日期。 */
    showLunarDate?: boolean;
    /** 依西曆日期計算星期，並以日本常用一字星期代號顯示。舊旅程預設不顯示。 */
    showJapaneseWeekday?: boolean;
    /** 旅程結束後是否顯示紀念封面；舊旅程預設關閉。 */
    showMemorialCover?: boolean;
    /** 旅程封面圖片的 Storage 物件中繼資料；二進位內容只存於 Storage。 */
    tripCoverPhoto?: TripCoverPhoto;
    days: number[];
    custom_tab_1: CustomTabConfig;
    checklistData: ChecklistItem[];
    participantEmailMap?: Record<string, string>;
    /** 每一趟 Trip 專屬的其他資訊分類設定；舊資料未設定時由共同預設補齊。 */
    otherInfoFolders?: Folder[];
    otherInfoItems?: OtherInfoItem[];
    daysData: {
      [dayNumber: string]: ItineraryItem[]; // 動態對應 "1", "2", "3" 等天數的行程陣列
    };
  };
}
