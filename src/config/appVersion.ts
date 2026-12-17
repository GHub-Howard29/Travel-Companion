/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.35";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.34";

export const RELEASE_DATE = "2026-12-18";

export const RELEASE_NOTES = [
  "DEBUG 診斷版本，不強制更新。",
  "改善旅程封面照片壓縮：依序降低輸出尺寸，維持原始比例並以 120 KiB 為目標上限。",
  "補強 Metadata CAS 資料庫錯誤的 SQLSTATE 分類，供既有旅程封面保存失敗診斷；四國旅程個案根因仍待實際錯誤碼確認。"
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
