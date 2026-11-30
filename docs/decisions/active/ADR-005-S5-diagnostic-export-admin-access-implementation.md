# ADR-005-S5：診斷匯出與管理者入口實作 — 階段紀錄

- **所屬 ADR：** [ADR-005：PWA 接管執行過程記錄及後續改善判定](ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md)
- **狀態：** S5 程式實作、專責自動化驗證、桌面 Chrome integration 及 V3.11.14 production smoke 均 PASS；Android standalone 實機驗收仍待使用者執行，S5 尚未整體 EXIT PASS。
- **日期：** 2026-11-30
- **範圍：** 完成 S4 核准的 A+B、版本資訊固定匯出入口，以及 BUG039／PWA 診斷共用管理者權限。
- **唯一 Next Step：** 使用者於 Android standalone 實機完成更新接管、重啟後診斷連續性及登入 Super Admin 後的版本資訊匯出入口驗收；若有異常，保留匯出資料與實機步驟。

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

### V3.11.14 正式部署與公開 smoke（2026-11-30）

- Release source commit：`77923ec9a808b640ae2e99963e3abc504f5439ad`；annotated tag：`v3.11.14`，tag object `41da0b0773d8b1564d17bb22afd3c5603f022c19`。
- develop／main 已 fast-forward 並同步發布後文件定稿 commit；tag 保留指向 source release commit。GitHub Pages workflow run `46458704890` conclusion=success，`gh-pages` artifact commit `dbb8d0328d51fab5d1ab11b419ed765d3ebc5c53`。
- Supabase `weather-forecast` Edge Function 已部署 ACTIVE v17；沒有新增 migration、正式 DB 寫入、Secrets 或 Cron 變更。
- 公開 cache-busting smoke 確認 metadata `3.11.14`／`2026-11-30`／minimumSupportedVersion=`3.9.27`／forceUpdate=`false`；首頁、實際引用 `ios-standalone.js`、`assets/index-zKfFvHp4.js`、`assets/index-BbZ6PX_Q.css`、manifest、`sw.js` 均 HTTP 200。
- Production Chrome 158.0.8127.88 重新載入後，Service Worker scope 為正式 PWA 路徑，active=`activated`、waiting／installing=null、controller=`activated` 且與 active worker 相同。
- 公開 smoke 未使用登入 Session；因此 Super Admin 入口真實登入顯示／剪貼簿操作仍待使用者驗收。正式 weather request 效益也沒有新合資格實機樣本，不宣稱已量化下降。

### BUG039 保護邊界

- `src/utils/temporaryRouteDiagnostics.ts` 未修改。
- `src/services/weatherForecastService.ts` 未修改。
- `supabase/functions/weather-forecast/index.ts` 未修改。
- BUG039 專屬測試未修改；文件 117 僅於發布收尾新增 §16 部署狀態，既有 §1–15 調查與驗收證據保留。
- S5 程式實作檢查時，BUG039 recorder／weather service／Edge Function 及專屬測試均通過 `git diff --quiet HEAD` 保護檢查；發布收尾只更新文件 117 的部署狀態，未修改 BUG039 記錄引擎與測試。

## 未完成／限制

- Android standalone 實機驗收尚未執行；桌面 Chrome integration 不可替代 Android standalone。
- 已部署 V3.11.14；但公開 Chrome smoke 未使用登入 Session，因此版本資訊內 Super Admin 匯出入口顯示與剪貼簿操作仍待使用者實機確認。
- V3.11.14 已 commit／push、develop／main fast-forward、tag、Edge Function 與 GitHub Pages 部署完成；沒有執行 DB migration 或正式資料寫入。
- **S5 尚未整體 EXIT PASS**，待 Android standalone 實機證據補齊後再判定。
