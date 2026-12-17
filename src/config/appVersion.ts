/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.34";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.33";

export const RELEASE_DATE = "2026-12-17";

export const RELEASE_NOTES = [
  "一般更新，不強制更新。",
  "修正旅程刪除後瀏覽器仍顯示舊旅程的快取同步問題。",
  "修正自行上傳的景點照片無法顯示，並將景點照片裁切與輸出獨立為 640×640。",
  "調整旅程封面顯示構圖：左右填滿，垂直留白以模糊背景補足。"
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
