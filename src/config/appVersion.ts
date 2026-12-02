/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.15";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.14";

export const RELEASE_DATE = "2026-12-02";

export const RELEASE_NOTES = [
  "此為 DEBUG 版本。",
  "新增共用診斷 Session／Recorder，整合 Weather、Route、Trip Editor 診斷事件。",
  "補齊 Route Edge action correlation 與每次 Provider fetch 的獨立 attempt ID，附 4 項自動化測試。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
