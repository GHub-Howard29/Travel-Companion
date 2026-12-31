/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.41";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.40";

export const RELEASE_DATE = "2026-12-31";

export const RELEASE_NOTES = [
  "更新版本提示文案，清楚呈現本次版本內容。",
  "新增全球旅行小知識與每日行程出發倒數（出發當天隱藏）。",
  "資訊卡片支援展開／收合，並改善共用元件穩定性。",
  "修正日期切換選取樣式，避免桌面版短暫位移與手機星期文字換行。"
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
