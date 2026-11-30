# ADR-005-S5：診斷匯出與管理者入口實作 — 階段紀錄

- **所屬 ADR：** [ADR-005：PWA 接管執行過程記錄及後續改善判定](ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md)
- **狀態：** S5 程式實作、專責自動化驗證及桌面 Chrome Service Worker integration 均 PASS；Android standalone 實機驗收待部署後執行。
- **日期：** 2026-11-30
- **範圍：** 完成 S4 核准的 A+B、版本資訊固定匯出入口，以及 BUG039／PWA 診斷共用管理者權限。
- **唯一 Next Step：** 取得部署授權並部署後，完成 Android standalone 更新接管與重啟後診斷連續性實機驗收；本階段未 commit、push 或部署。

## 實作結果

### A. Bundle confirmation events

- `src/hooks/useAppUpdate.ts` 在 pending target 與目前 `APP_VERSION` 不一致時，記錄 `reload-bundle-mismatch`，內容包含 `currentVersion`、`pendingTargetVersion`、`reloadAttemptVersion`；保留既有 marker，不清除 pending／reload／recovery 狀態。
- 版本一致時，先記錄 `reload-bundle-confirmed`，再沿用既有順序更新 seen version 並清除 pending／reload／recovery markers。
- 新事件所需的 reload marker 透過安全讀取 helper 取得；診斷寫入失敗由既有 `recordUpdateDiagnostic()` 捕捉，不影響更新流程。

### B. PWA export snapshot

- 匯出加入 `pendingTargetVersion`、`reloadAttemptVersion`、`sessionRecoveryCount`。
- LocalStorage／SessionStorage 讀取均有 try/catch；不可讀時回傳 `null`，session key 不存在時回傳 `0`。
- 匯出函式只讀取資料，不清除或變更 markers；剪貼簿成功／失敗以 boolean 回報給版本資訊 UI。
- 保留原有診斷記錄 key、最近 20 筆限制與本機保存方式。

### 固定入口與權限

- PWA「複製 PWA 更新診斷」固定放在 `VersionInfoModal`（版本資訊），不再出現在 `UpdatePrompt` 的更新錯誤提示。
- 入口不依賴更新提示是否出現，也不需先手動啟動診斷工作階段；PWA 更新事件照常自動記錄。
- 新增共用 `canUseAdminDiagnostics()`，條件為已登入、目前登入 Email 存在、目前帳號角色為 `super_admin`。
- `useTripWorkspace` 以目前登入 Email 查詢 `admin_users`，角色依該 Email 的資料列映射；目前正式資料的 `super_admin` 帳號共 2 筆。未登入、一般參與者及 `trip_editor` 均不符合。
- PWA 匯出入口與 BUG039 的診斷工作階段／匯出入口都使用 `VersionInfoModal` 的同一個 `canUseDiagnostics` gate。BUG039 recorder、weather service、Edge Function、診斷資料格式及專屬測試均未修改。

## 驗證證據

### 專責自動化與建置

以下全部 PASS：

- `npm run verify:adr005-pwa-diagnostics`
- `npm run verify:pwa-update-policy`
- `npm run verify:v3924-update-handoff`
- `npm run verify:v31011-pwa-reload-confirmation`
- `npm run verify:temporary-route-diagnostics`
- `npx eslint src/hooks/useAppUpdate.ts src/components/UpdatePrompt.tsx src/components/VersionInfoModal.tsx src/App.tsx src/permissions/diagnosticsAccess.ts`
- `npm run build`：完整既有 regression suite、weather diagnostics tests、TypeScript app/node checks、Vite production build、PWA generateSW、postbuild security／bundle checks 全數 PASS。
- `git diff --check` PASS。

### 真實瀏覽器 Service Worker integration

使用本機 production build preview 與 Chrome 158.0.8127.88 headless（DevTools Protocol），未部署至正式環境：

1. **Bundle match：** 注入 pending／reload marker = `3.11.13` 後載入新 document；瀏覽器實際寫入 `reload-bundle-confirmed`，事件欄位值正確，之後 pending／reload markers 清除，seen version 更新為 `3.11.13`。
2. **Bundle mismatch：** 注入 pending marker = `99.0.0`、reload marker = `98.0.0` 後重新載入；瀏覽器實際寫入 `reload-bundle-mismatch`，欄位值正確，兩個 markers 均保留。
3. 瀏覽器實際註冊本機 PWA Service Worker，registration scope 為本機 preview path，active state 為 `activated`。
4. 此次瀏覽器驗證共確認 2 筆 bundle confirmation events。

### BUG039 保護邊界

- `src/utils/temporaryRouteDiagnostics.ts` 未修改。
- `src/services/weatherForecastService.ts` 未修改。
- `supabase/functions/weather-forecast/index.ts` 未修改。
- BUG039 專屬測試與追蹤文件未修改。
- `git diff --quiet HEAD` 對上述保護檔案檢查通過。

## 未完成／限制

- Android standalone 實機驗收尚未執行；桌面 Chrome integration 不可替代 Android standalone。
- 尚未部署，因此實機版本資訊入口顯示與剪貼簿操作需在部署後確認。
- 本次未 commit、push、merge、release 或部署；正式 Supabase 僅執行唯讀的 super_admin 筆數查詢，沒有資料修改。
- **S5 尚未整體 EXIT PASS**，待 Android standalone 實機證據補齊後再判定。
