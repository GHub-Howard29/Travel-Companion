/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.17";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.16";

export const RELEASE_DATE = "2026-12-02";

export const RELEASE_NOTES = [
  "此為 DEBUG 版本。",
  "補齊 Weather 逐 target 診斷：追蹤 target correlation、Edge result、cache、Effect lifecycle、React State／DOM visibility 與 showWeather 保存來源。",
  "補齊 Route／Map 診斷：追蹤 Edge request、Cache／Reservation／Provider stages、估算採用狀態及 Save／Cloud reload correlation。",
  "診斷只觀測既有流程，不新增 DB／RPC／Provider request，不改變 Weather／Route 業務行為。W-01／M-01 根因調查仍待真實 Session 與正式 Edge logs 驗證。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
