/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.19";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.18";

export const RELEASE_DATE = "2026-12-03";

export const RELEASE_NOTES = [
  "此為 DEBUG／PATCH 版本。",
  "整合並修正 DIAG-01 本輪 Weather／Route 診斷觀測缺口及驗收缺陷，保留既有業務流程與診斷資料隱私邊界。",
  "修正非 Transit Route Estimate equality 對 Transit departureTimeBasis 的不適用比較；診斷差異不再誤判為 mismatch。",
  "明確剝除 Weather Edge diagnostic correlation 欄位，避免寫入 LocalStorage cache；校正靜態 verifier 以驗證契約而非特定語法。",
  "DIAG-01 本輪工作於 V3.11.19 暫時結束；後續新整合需求待使用者重新下達指令。此版本不代表 W／T／M 領域根因調查完成。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
