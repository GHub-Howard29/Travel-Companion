/** App 發布版本設定；須與 public/app-version.json 保持一致。 */
export const APP_VERSION = "3.11.25";

/**
 * 最近一次已發布版本；此版本必須存在於 versionHistory.ts。
 * production build 會驗證這個規則，避免升版後遺漏版本歷史。
 */
export const PREVIOUS_RELEASE_VERSION = "3.11.24";

export const RELEASE_DATE = "2026-12-07";

export const RELEASE_NOTES = [
  "此為 DEBUG／PATCH 版本，採一般更新（不強制更新）。",
  "修正行程管理中取消交通方式選擇後未退出管理模式的問題，並改善照片拖放區提示。",
  "修正公共檢查清單同步提示在背景同步期間短暫空白的問題；Preview 反覆觀察已確認不再閃爍。",
  "補強 Transit 地區限制分類與偏好保存；非權限帳號入口驗證通過。",
];

/** 目前版本發布時保存的更新政策；不隨執行中客戶端是否已達最低版本而改變。 */
export const IS_MANDATORY_RELEASE = false;

/** 舊版 App 的橋接相容旗標；新版一律依最低支援版本計算是否為必要更新。 */
export const FORCE_UPDATE = false;
export const MINIMUM_SUPPORTED_VERSION = "3.9.27";
