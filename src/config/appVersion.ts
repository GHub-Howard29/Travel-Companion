/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.28";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.27";

export const RELEASE_DATE = "2026-12-10";

export const RELEASE_NOTES = [
  "此為一般 Patch 更新，不強制更新。",
  "時間調整保留已接受及手動設定的站點時間；重新調整其他站點時不再清除既有保留，並顯示未變動站點原本的到達與離開時間。",
  "新增每日「重整路線」，依當日順序重新整理合資格路段，優先沿用有效估算；部分路段失敗時保留成功結果。",
  "重整路線不修改卡片到達／離開時間，也不自動執行時間調整。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
