# ADR-005-S4：診斷匯出與管理者入口改善核准 — 階段紀錄

- **所屬 ADR：** [ADR-005：PWA 接管執行過程記錄及後續改善判定](ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md)
- **狀態：** S4 EXIT PASS（2026-11-30；Product Owner 已核准 A+B 與管理者入口調整）
- **範圍：** 核准 PWA bundle confirmation diagnostics、匯出快照、固定匯出入口及管理者權限；不修改 BUG039 記錄引擎。
- **唯一 Next Step：** S5 — 依本紀錄實作並完成自動化驗證；不 commit、push 或部署。

## Product Owner 核准內容

### A. Bundle confirmation events

- 新 document 載入後，若 pending target version 與目前 `APP_VERSION` 相同，先記錄 `reload-bundle-confirmed`，至少包含 `currentVersion`、`pendingTargetVersion`、`reloadAttemptVersion`，再依原有順序更新 seen version 並清除 pending／reload／recovery markers。
- 若版本不符，記錄 `reload-bundle-mismatch`，包含相同欄位；保留既有 marker 與原有失敗語意。
- 診斷記錄失敗不得改變更新流程。

### B. PWA export snapshot

- `copyUpdateDiagnostics()` 匯出加入 `pendingTargetVersion`、`reloadAttemptVersion`、`sessionRecoveryCount`。
- 只讀取既有 LocalStorage／SessionStorage；Storage API 存取失敗時以 `null` 表示不可取得，不能使匯出流程失敗。
- 維持最近 20 筆診斷事件，不新增儲存層、遠端記錄、DB／RPC、自動上傳或額外識別碼。

### 固定入口與管理者權限

- PWA 診斷匯出入口固定放在 `VersionInfoModal`（版本資訊），不再放在 `UpdatePrompt` 更新錯誤提示內；不依賴更新提示是否出現。
- 未登入一律不顯示、不允許操作。
- 僅已登入且目前登入 Email 對應的 `admin_users` 角色為 `super_admin` 時可使用；正式資料目前只有兩筆 `super_admin` 帳號。一般參與者、`trip_editor`、旅程擁有者身份均不構成管理者權限。
- 不將 Email 明文硬編碼至前端；沿用既有 `useTripWorkspace` 以登入 Email 查詢 `admin_users` 的權限來源。未登入、沒有登入 Email 或角色不是 `super_admin` 時一律拒絕。這也保留現有登入 Session 與快取管理角色在離線狀態下的既有行為。
- BUG039 的既有診斷工作階段入口與匯出入口必須使用完全相同的管理者權限判斷。只調整其入口授權條件，不修改 BUG039 recorder、weather service、Edge Function、診斷格式或測試。

## S4 唯讀核對證據

1. `src/components/UpdatePrompt.tsx` 原本只在更新錯誤提示出現「複製診斷資訊」，不具固定入口。
2. `src/components/VersionInfoModal.tsx` 已是 BUG039 診斷工作階段的固定入口，並以 `canUseDiagnostics` 控制顯示。
3. 原本 `App.tsx` 將 `canUseDiagnostics` 設為 `role === ROLE.SUPER_ADMIN`；`mapRole()` 對未登入狀態會先回傳 `GUEST`。
4. `useTripWorkspace` 以目前登入 Email 查詢 `admin_users`，僅當該 Email 對應 `role='super_admin'` 時才映射為 `ROLE.SUPER_ADMIN`；`trip_editor` 只在指定旅程內映射為 `ROLE.TRIP_EDITOR`。
5. 正式 Supabase `admin_users` 唯讀查詢確認目前 `role='super_admin'` 共 2 筆；不在此文件記錄 Email 明文。

## 明確排除

- 不修改 BUG039 的 `src/utils/temporaryRouteDiagnostics.ts`、`src/services/weatherForecastService.ts`、`supabase/functions/weather-forecast/` 及 BUG039 專屬測試／追蹤文件。
- 不改變 PWA reload owner、`skipWaiting` 次數、15 秒 handoff timeout、active/controller 確認條件、recovery 次數或既有更新政策。
- 不新增資料庫 schema／migration，不修改正式 Supabase 資料。
- 不 commit、push、merge、release 或部署。

## S4 Exit 判定

- A+B 最小改善方案已核准。
- PWA 匯出入口位置與管理者規則已明確定案。
- BUG039 權限核對及統一權限條件已納入本次實作範圍，BUG039 記錄引擎保持保護。
- **S4 EXIT PASS。**
