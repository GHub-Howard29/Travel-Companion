/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.37";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.36";

export const RELEASE_DATE = "2026-12-24";

export const RELEASE_NOTES = [
  "新增 MAPCODE 手動輸入與嚴格格式／範圍驗證，支援全形數字及星號即時轉半形。",
  "手動 MAPCODE 優先於自動轉換；清除手動值後恢復自動轉換流程。",
  "純文字模式保留手動 MAPCODE 與 Mapion 搜尋連結；複製卡片完整沿用地點及 MAPCODE。",
  "強化已確認地點的座標讀取與驗證，支援 MAPCODE 桌面轉換流程。"
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
