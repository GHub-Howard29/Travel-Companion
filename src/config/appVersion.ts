/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.32";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.31";

export const RELEASE_DATE = "2026-12-15";

export const RELEASE_NOTES = [
  "一般更新，不強制更新。",
  "新增旅程封面介紹頁與 9:19.5（540×1170）自適應封面裁切及顯示。",
  "新增旅程可選擇封面，並支援編輯、更換及移除旅程封面。",
  "修正公開旅程匿名讀取與封面 Signed URL 權限分流。",
  "改善景點照片與旅程封面清理生命週期及重試處理。"
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
