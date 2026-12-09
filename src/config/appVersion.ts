/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.26";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.25";

export const RELEASE_DATE = "2026-12-10";

export const RELEASE_NOTES = [
  "此為 DEBUG／PATCH 版本，採一般更新（不強制更新）。",
  "日本 Google Transit 明確受地區服務限制時，可輸入精確分鐘數作為該路段人工交通時間，並套用於後續時間調整預覽；其他地區維持原有 Google Transit 規劃流程。",
  "補強人工交通時間的卡片保存、合併／衝突處理及 RecoveryError 隔離，避免單筆異常阻斷其他旅程資料恢復。",
  "修正刪除卡片後路段估算失敗時出現多餘提醒的問題，保留原有交通方式偏好。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
