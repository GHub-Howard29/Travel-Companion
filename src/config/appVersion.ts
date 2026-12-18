/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.36";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.35";

export const RELEASE_DATE = "2026-12-18";

export const RELEASE_NOTES = [
  "DEBUG 診斷版本，不強制更新。",
  "修正既有旅程封面 metadata-only CAS 將 sanitizer 修改後的 daysData 寫回資料庫，改為保留原始 DB daysData snapshot，維持 ADR-001 Save RPC 保護。",
  "既有旅程封面上傳後若 metadata 保存失敗，先回讀雲端引用，再透過 ADR-007 cleanup intent 安全清理未引用的新圖片；無法確認時保留圖片並提示，不冒險刪除。"
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
