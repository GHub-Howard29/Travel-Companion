/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.18";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.17";

export const RELEASE_DATE = "2026-12-02";

export const RELEASE_NOTES = [
  "此為 DEBUG／PATCH 版本。",
  "修正 PWA 更新失敗後的恢復入口：僅在同一新版 Service Worker 仍為 waiting／installed 時，提供一次真正的「重新接管」，不重新下載或重跑更新檢查。",
  "新增 Service Worker SKIP_WAITING MessageChannel ACK；只有預期 Worker 已 activated 且 active／controller 均完成接管，才會重新載入新版頁面。",
  "接管不可用或唯一一次人工重試失敗時，提示完整關閉並重新開啟 Travel-Companion。Android standalone 實機驗收仍待完成，尚不宣稱原始 Android handoff timeout 根因已排除。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
