/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.20";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.19";

export const RELEASE_DATE = "2026-12-04";

export const RELEASE_NOTES = [
  "此為 DEBUG／PATCH 版本，採一般更新（不強制更新）。",
  "修正增加旅程天數後首次保存的協調競態，補強跨 Session Pending／Lease 保護，並保留合併後仍有效的路段估算資料。",
  "修正 Weather interval 座標精度邊界判斷，避免浮點數微小差異造成錯誤的目標判定。",
  "Weather 新卡片即時顯示調查與最小補證已完成；未重現的歷史症狀保留為非阻塞未知。",
  "Trip Editor 的正式登入 Session／Supabase 讀回及跨裝置實機驗收、Map estimate 專屬雲端讀回證據仍依各自調查文件追蹤；本次發布不宣稱相關根因調查全部結案。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
