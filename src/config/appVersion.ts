/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.21";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.20";

export const RELEASE_DATE = "2026-12-05";

export const RELEASE_NOTES = [
  "此為 DEBUG／PATCH 版本，採一般更新（不強制更新）。",
  "修正大眾運輸路線估算將行程所在地時間誤當 UTC 的問題，依路線起點 IANA 時區轉換出發時間與日間 fallback。",
  "修正 Google Routes API 省略空 routes 欄位時被誤判為 malformed 的問題，正確區分無可用路線與格式錯誤回應。",
  "Transit 路線快取未命中時，使用 Places 座標與 Google Time Zone API 確認路線所在地時區；正式 API 每日配額上限為 100 次。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
