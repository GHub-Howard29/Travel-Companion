/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.14";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.13";

export const RELEASE_DATE = "2026-11-30";

export const RELEASE_NOTES = [
  "修正 Weather fresh cache 在頁面重新掛載後仍重複呼叫 Edge Function 的問題。",
  "補齊 PWA 更新接管 bundle 確認事件與診斷匯出快照，並將診斷入口固定於版本資訊。",
  "PWA 與 BUG039 診斷入口統一限制為已登入的 Super Admin。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
