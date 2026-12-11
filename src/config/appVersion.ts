/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.31";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.30";

export const RELEASE_DATE = "2026-12-11";

export const RELEASE_NOTES = [
  "此為一般 Patch 更新，不強制更新。",
  "每日行程日期標題移除重複的 Day 代號，保留西曆星期及農曆日期。",
  "編輯旅程中的顯示農曆日期、顯示日本星期表示及公開行程，收合至預設關閉的「其他設定」。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
