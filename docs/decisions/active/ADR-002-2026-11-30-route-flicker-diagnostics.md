# ADR-002 階段紀錄：V3.11.11 路段資訊閃跳診斷與 V3.11.12 修正

**狀態：** V3.11.11 診斷已部署並取得 trace；V3.11.12 DEBUG 修正已於 2026-11-30 正式發布 GitHub Pages
**核准日期：** 2026-11-30
**目標版本：** V3.11.11（DEBUG 診斷來源）／V3.11.12（DEBUG 修正已發布）
**範圍：** 僅卡片間路段資訊閃跳；不涵蓋連線風暴或其他 BUG。

## 1. 使用者定案

- 部署到正式 Travel-Companion PWA。
- 使用者在實際 Android PWA 操作重現，不要求手動抓時間或截圖。
- 診斷資料只儲存在裝置本機，使用者手動匯出 JSON，再附加給 OpenChatX Home Agent。
- 不建立 Supabase 診斷資料表、不新增 RPC、不自動上傳、不修改正式 DB。
- 版本更新說明只標示「此為 DEBUG 版本。」。
- 根因確認、最小修正及回歸驗證完成後，必須完整移除診斷碼並另行發布清理版本。

## 2. 入口與出口

### 入口

側邊欄 → 版本資訊 → Super Admin 專用「BUG 診斷」。

- 「開始追蹤」：建立一個診斷 session。
- 使用者照常操作直到路段資訊閃跳。
- 「停止並匯出」：停止 session 並下載 JSON。
- 停止後可重新匯出；Agent 已取得檔案後可按「清除本機診斷資料」。
- 同一裝置一次只保留一個 session；清除前不允許啟動新 session，避免上一份證據被覆蓋。

### 出口

使用者將 travel-companion-route-debug-*.json 手動附加給 OpenChatX Home Agent。Agent 依 sessionId、traceId、timestamp、eventId 排序及關聯事件，確認第一個狀態偏離點；不得只依單一程式碼位置推定根因。

## 3. 儲存與隱私

- IndexedDB：保存結構化事件；單一 session 上限 10,000 筆。
- localStorage：只保存 active session metadata／計數指標，讓 PWA reload 後可續記。
- 匯出 JSON 包含 schemaVersion、appVersion、gitCommit、裝置環境摘要、session 起訖、事件數、truncated flag 及事件陣列。
- 事件 payload 採 SAFE_DIAGNOSTIC_KEYS 白名單；card／place ID 轉成 session 內別名。
- 不記錄 Trip ID、使用者 Email、Token、行程名稱、地點原文、地址、座標、完整 Route request／response body。
- 診斷模組不使用 fetch、Supabase client、Edge Function 或 RPC；只有既有 Route API 本身仍照原業務流程執行。
- 診斷預設關閉；關閉時 logger 只做快取狀態檢查，不寫入資料。

## 4. 診斷事件範圍

1. getSavedTravelEstimate()：記錄有效／無效及第一個失效原因，包括端點確認、Flight、missing／expired、Transit time basis、origin／destination key mismatch。
2. removeExpiredTravelEstimates()：記錄實際刪除原因與來源（本機讀取、雲端序列化／反序列化）。
3. mergeCardFields()：記錄同步合併時因哪些依賴欄位變更而刪除估算。
4. invalidateChangedTravelDestinations()：記錄排序／刪除等操作造成的下一個交通節點變更及估算失效。
5. ItineraryPage：記錄頁面 mount／unmount、路段面板開關、loading／preview state、query generation、成功／失敗／stale response。
6. travelRouteService：記錄既有 travel-route Edge Function 呼叫起訖、HTTP status、duration 及 Edge 回傳的 cache hit 結果；不記錄 provider body。

## 5. 實作檔案清單

- 新增 src/utils/temporaryRouteDiagnostics.ts：IndexedDB、session、事件白名單、trace、JSON 匯出及清除。
- 修改 src/components/VersionInfoModal.tsx：診斷操作入口。
- 修改 src/App.tsx：僅 Super Admin 顯示入口。
- 修改 src/components/ItineraryPage.tsx：路段面板、查詢與 UI state 埋點。
- 修改 src/utils/itineraryTravel.ts：估算有效性與過期刪除埋點。
- 修改 src/utils/itineraryOrder.ts：下一個交通節點變更埋點。
- 修改 src/services/itinerarySync.ts：同步合併失效埋點。
- 修改 src/services/travelRouteService.ts：既有 Route Edge request／response 埋點。
- 修改 src/utils/itineraryTimeAdjustment.ts：時間調整後估算物化埋點。
- 修改 src/storage/tripStorage.ts、src/services/tripCloudService.ts：標記過期估算清理來源。
- 修改 scripts/build-production.mjs：將 build commit SHA 注入 VITE_GIT_COMMIT。
- 新增 scripts/verify-temporary-route-diagnostics.mjs，並接入 build verifier。
- 修改 scripts/verify-travel-route.mjs：同步診斷事件插入後的 route generation／panel invalidation 行為。

## 6. 驗證與發布

- 靜態診斷契約 verifier：PASS。
- verify:itinerary-travel、verify:itinerary-time、verify:v370-time-adjustment、verify:travel-route：PASS。
- tsconfig.app 與 tsconfig.node TypeScript：PASS。
- 全專案 ESLint：PASS。
- 完整 npm run build：PASS；Vite 8.3.8、2,265 modules、51 precache entries／6,916.15 KiB。
- PWA update handoff、browser-security、weather bundle regression：PASS（完整 build pipeline）。
- 文件連結：166 份 Markdown／405 個本地目標 PASS。
- develop 已推送；main 已合併 develop 並推送；annotated tag v3.11.11 已推送。
- Release commit：78d70616068747cae22e384668c5e5bd4b924554；GitHub Pages gh-pages commit：d061a1a56804ac69248be7cc5c913fa690b13301；Pages API status：built。
- 公開 cache-busting smoke：app-version.json 3.11.11／2026-11-30／minimumSupportedVersion 3.9.27／forceUpdate false／releaseNotes 僅「此為 DEBUG 版本。」；首頁、manifest、Service Worker、App chunk、ItineraryPage chunk 均 HTTP 200；正式 JS bundle 含 release commit SHA。
- 無新增 Supabase migration、無正式 DB 修改、無 Edge Function／Secrets／Cron 部署。
- Android PWA 真實操作與診斷匯出仍待使用者執行；未取得 JSON 前不得宣稱根因已確認。

## 7. 完成追查後的完整移除清單

- 移除 src/utils/temporaryRouteDiagnostics.ts。
- 移除 VersionInfoModal 的 BUG 診斷區塊、狀態與 handlers。
- 移除 App.tsx 的 canUseDiagnostics prop。
- 移除 ItineraryPage 所有 route／UI diagnostic imports、refs、effects、events。
- 移除 itineraryTravel.ts、itineraryOrder.ts、itinerarySync.ts、travelRouteService.ts、itineraryTimeAdjustment.ts 的 diagnostic imports／events。
- 移除 tripStorage.ts、tripCloudService.ts 的診斷來源參數（若無其他用途則還原原簽章）。
- 移除 VITE_GIT_COMMIT build metadata（若確認只供本次診斷使用）。
- 移除 scripts/verify-temporary-route-diagnostics.mjs 及 package build／script 引用。
- 移除 scripts/verify-travel-route.mjs 中只為診斷事件而調整的 regex；保留原 route generation regression assertions。
- 版本資訊回復正式產品 release notes，發布下一個清理版本。
- 使用者匯出並交付 JSON 後，清除 PWA 本機 IndexedDB 診斷 session；清理後以 Android PWA 驗證不再顯示入口、不再產生診斷資料。

## 8. 2026-11-30 Android PWA 實機追蹤結果

### 輸入證據

- 使用者交付 `travel-companion-route-debug-2026-11-30T00-31-27-048Z(1).json`。
- Session：`a455cdb3-ee71-4578-a5a0-1470cd121c75`；V3.11.11；release commit `78d70616068747cae22e384668c5e5bd4b924554`；Android standalone；170 events；`truncated=false`。
- 使用者目視回報：原本「規劃中 → 完成規劃 → 規劃中」反覆現象目前未再出現；新問題是卡片保存後沒有顯示預設開車路徑，手動進入交通方式面板重新選擇／保存後才顯示。

### 事件證據

- `00:31:57.201Z`：`card-save-auto-route` 以 `drive` 開始 Route Edge request。
- `00:31:58.386Z`：Route Edge 回應成功，耗時 1,185 ms；`00:31:58.387Z` 建立 card-2 → card-3 的 drive estimate。
- `00:31:58.938Z`：`itinerary-sync-merge` 立即以 `dependency_change` 使該 estimate 失效；唯一記錄的依賴欄位是 `travelModeToNext`。
- `00:32:06.848Z`：開啟該路段面板時 `hasEstimate=false`；同時間 `saved_estimate_validation` 為 `missing_estimate`。
- 第二組亦重現相同順序：`00:33:00.981Z` auto route drive request、`00:33:01.774Z` 成功、`00:33:01.775Z` 建立 card-3 → card-4 estimate、`00:33:02.096Z` 被 sync merge 因 `travelModeToNext` 變動失效。
- 手動路線流程則成功建立 drive estimate，並於 `00:32:14.016Z` 完成 `manual-save` 持久化；後續卡片 render 驗證為 `valid`。

### 程式因果鏈與判斷

- `src/components/ItineraryPage.tsx:2677-2697`：卡片保存時計算缺少估算的區段，呼叫 `requestTravelEstimate(..., mode, { source: "card-save-auto-route" })`；成功後同時寫入 `travelModeToNext: mode` 與 `travelToNext: estimate`。
- `src/hooks/useTripWorkspace.ts:1080-1088`：當 `editBaseDaysData` 與最新本機 `daysData` 不同時，保存流程呼叫 `mergeItineraryDaysData(editBaseDaysData, saveDaysData, latestLocalDaysData)` 進行 rebase。
- `src/services/itinerarySync.ts:150-158`：`mergeCardFields()` 將 `travelModeToNext` 納入 `hasDependencyChange` 判斷。
- `src/services/itinerarySync.ts:193-210`：只要偵測到依賴變更，就刪除 `result.travelToNext`；目前沒有檢查被保留的 `travelToNext.mode` 是否與新 `travelModeToNext` 相符，也沒有區分這筆 estimate 是否剛由同一次保存流程重新計算。
- **已確認的直接失效原因：** 本次自動規劃成功建立的 estimate，在保存 rebase merge 時因同筆卡片的 `travelModeToNext` 被判定為依賴變更而遭清除。故障點不是預設 drive 未觸發，也不是 Route Edge 查詢失敗；而是新 estimate 被同步合併的失效規則誤刪。兩組實機事件均符合此因果鏈。
- **尚未由本次埋點直接記錄的細節：** rebase 被觸發的 `editBaseDaysData` 與 `latestLocalDaysData` 完整差異，以及 merge 三方對該 `travelModeToNext` 的 base/local/cloud 具體值；診斷事件只記錄變更欄位名稱，未輸出資料內容。這不影響確認「merge 因 travelModeToNext 變更而刪除剛建立 estimate」的直接原因，但修正時仍須用隔離測試重現完整三方輸入。

### 狀態與下一步

- 路段無限規劃閃跳：使用者本輪目視未再觀察到；本 session 未記錄無限重複請求。
- 卡片保存後預設 drive 路徑未顯示：FAIL；直接失效原因已定位於 `mergeCardFields()` 的估算失效條件。
- 本輪唯讀診斷已完成；使用者已於 2026-11-30 核准依 TDD 修正 `mergeCardFields()` 的 estimate invalidation 條件。
- TDD RED：`scripts/verify-v31012-itinerary-sync.mjs` 新增同次卡片保存（mode=drive + estimate.mode=drive）經 rebase merge 必須保留 estimate 的回歸案例；以 Node 22.23.2 執行該 verifier，於斷言 `savedAutoRoute.daysData["1"][0].travelToNext` 時失敗，實際值 `undefined`，預期為完整 estimate。失敗符合欲修正的行為，不是環境或 fixture 錯誤。
- Green：`src/services/itinerarySync.ts` 僅在合併結果中的 estimate mode 與合併後 `travelModeToNext` 不一致時，因交通模式變更清除估算；地點／位置／納入計算設定仍獨立觸發失效。
- Regression：`node scripts/verify-v31012-itinerary-sync.mjs`、`node --experimental-strip-types --no-warnings scripts/verify-itinerary-travel.mjs`、`... verify-itinerary-order.mjs`、`... verify-v370-time-adjustment.mjs`、`... verify-travel-route.mjs`、`... test-p0-pending-autosync-idempotency.mjs` 全數 PASS。
- TypeScript：`tsc -p tsconfig.app.json --noEmit` 與 `tsc -p tsconfig.node.json --noEmit` PASS。
- ESLint：`eslint src/services/itinerarySync.ts scripts/verify-v31012-itinerary-sync.mjs --max-warnings 0` PASS。
- 完整 `npm run build`（V3.11.12）：exit 0；Vite 8.0.16，1,944 modules transformed；PWA generateSW 64 entries／6,874.17 KiB；browser-security 與 weather-forecast-bundle postbuild verifier PASS。
- TypeScript app/node、全專案 ESLint、完整 regression、release-history、docs links（166 份 Markdown／407 個本地目標）及 `git diff --check` PASS。
- Git release source commit `00315c494678d839b6849dbcb8c7419fe5bfba2c`；annotated tag `v3.11.12`，tag object `0f9e3df4eb70ecfcbb969ea88b86d2fc728ec24d`；develop／main 均已推送。GitHub Pages artifact commit `265536e8d1ad260538ac03809f9813862845fa2b`。
- 公開 cache-busting smoke（`https://ghub-howard29.github.io/Travel-Companion/`）：`app-version.json` 回傳 3.11.12／2026-11-30／minimumSupportedVersion=3.9.27／forceUpdate=false／DEBUG note；首頁、實際引用 bootstrap JS／CSS、ItineraryPage chunk、manifest、Service Worker HTTP 200。
- Build 使用 production build 設定鎖定正式 Supabase project URL（未讀取 `.env.local`）；本版未執行 migration、Edge Function、正式 DB 寫入、Secrets 或 Cron 變更。正式部署僅涉及 GitHub Pages。
- V3.11.12 DEBUG 保留所有 V3.11.11 診斷碼與入口，未移除本機診斷資料功能；公開 smoke 與 helper regression 不等同 Android 實機端到端驗收。

## 9. 未完成項目與下一步

1. 以 Android PWA 新增卡片、編輯卡片各重演一次：確認預設 drive 路徑在保存後顯示，重載後仍保留。helper-level merge regression 已通過，但不取代完整 React／UI／持久化驗收。
2. 保留 V3.11.11／V3.11.12 DEBUG 診斷入口，待使用者完成追蹤並交付所需 JSON 後，才依第 7 節完整移除診斷碼並另行發布清理版本。

## 10. 2026-11-30 Android PWA V3.11.12 更新接管失敗

### 輸入證據

- 使用者提供 V3.11.11 → V3.11.12 更新提示畫面及 update diagnostics JSON；畫面顯示目前 3.11.11、目標 3.11.12，提示新版尚未下載完成並提供「重新啟動 App」恢復入口。
- 診斷時間為 UTC 04:09–04:10（台灣時間 12:09–12:10）；`online=true`，Worker script URL 為正式 `/Travel-Companion/sw.js`。

### 事件證據

- `04:09:22.081Z` update-start：舊 Worker 為 active／controller；沒有 installing 或 waiting。
- `04:09:22.217Z` updatefound：新 Worker 進入 installing。
- `04:09:35.495Z` installing-worker-statechange：新 Worker 進入 installed。
- `04:09:35.500Z` worker-ready：新 Worker 已在 `registration.waiting`，state=installed；舊 Worker 仍 active 並控制頁面。
- `04:09:35.505Z` skip-waiting-requested：程式對 waiting Worker 發出一次接管要求。
- `04:09:35.509Z` skip-waiting-call-resolved：8 ms 後呼叫端 Promise resolve；這個事件**不能證明 SKIP_WAITING message 已送達或由 Worker 處理**（見下方程式證據）。
- `04:09:50.506Z` handoff-timeout：15 秒後新 Worker 仍為 waiting／installed，舊 Worker 仍為 active／controller；沒有觀察到 expected-worker statechange 或 controllerchange。
- `04:10:11.652Z` manual-recovery-start；`04:10:16.257Z` 第二次 update-start 時，waiting／installing 均為 null，active／controller 仍是舊 Worker。
- 第二次 `registration.update()` 在 312 ms 後完成，但其後 30 秒都沒有 waiting Worker；`04:10:46.573Z` worker-ready timeout。這次沒有取得 Worker 從第一次 timeout 到第二次 update-start 之間的狀態轉換事件。

### 程式證據與判斷

- `src/hooks/useAppUpdate.ts:560-570`：waiting 分支呼叫 `updateServiceWorker(false)`，並將其 Promise resolve 記錄為 `skip-waiting-call-resolved`。
- 實際安裝的 `vite-plugin-pwa/dist/client/build/register.js:19-23`：`updateServiceWorker()` 只 `await registerPromise`，之後呼叫 `sendSkipWaitingMessage()` 即返回；該 Promise resolve 不代表 message ack 或 Worker lifecycle transition。
- `vite-plugin-pwa/dist/client/build/register.js:35-36` 將 `sendSkipWaitingMessage` 指向 `wb.messageSkipWaiting()`；`workbox-window/Workbox.js:453-456` 只在 Workbox 自己的 registration 有 waiting Worker 時呼叫 `messageSW()`，而且不等待其 Promise。
- `dist/sw.js` 確認包含 `message` listener：收到 `data.type === "SKIP_WAITING"` 時呼叫 `self.skipWaiting()`；同一生成檔也呼叫 `clientsClaim()`。因此正式建置產物具備接收該訊息及 claim clients 的程式碼，但這不證明本次 Android 實機訊息實際送達或 handler 已執行。
- `scripts/verify-v3924-update-handoff.mjs` 與 `scripts/verify-v31011-pwa-reload-confirmation.mjs` 主要以 source regex／helper assertions 驗證流程結構，沒有模擬 Workbox message delivery、Service Worker message handler、skipWaiting Promise 或 Android standalone 的真實 Worker lifecycle。
- **已確認：** 本次更新卡在「waiting Worker 未轉為 activated／controller 未切換」；不是版本 metadata 沒偵測到更新，也不是新 Worker 未安裝。`skip-waiting-call-resolved` 是過度命名的呼叫端訊號，不能作為命令已執行的證據。
- Workbox registration 同一性已由原始碼確認：`registerSW` 的 `onRegisteredSW` 收到 `Workbox.register()` 回傳的 `_registration`（`workbox-window/Workbox.js:299, 360-362`）；`messageSkipWaiting()` 也讀取同一個 Workbox `_registration.waiting`（`Workbox.js:453-456`）。因此目前沒有證據支持「頁面 registration 與 Workbox 使用不同 Registration 物件」這個假設；不能把它列為根因候選。
- **尚未確認根因：** 現有 trace 沒有 Worker 端 message-received／skipWaiting invoked／skipWaiting fulfilled-or-rejected 記錄；因此仍無法區分 `postMessage` 未送達／未處理，或 Worker 收到訊息後啟用失敗。第二次嘗試 waiting 變成 null 的中間轉換也未被記錄。不得將其中任一候選直接定為根因。

### 狀態與下一步

- V3.11.12 Android standalone 更新接管：FAIL；頁面仍為 3.11.11，未 reload 至 3.11.12。
- 自動 handoff：15 秒 timeout；一次手動恢復：30 秒 worker-ready timeout；使用者畫面仍提示 3.11.12 可更新。
- **下一步（唯讀調查／測試設計）：** 盤點目前測試是否能建立 Workbox message channel 與 Service Worker state transition 的動態測試。若現有資料仍不足，下一個 DEBUG 證據應記錄 message post 目標 Worker state/scriptURL、Worker 端 message handler 收到事件、`skipWaiting()` Promise 成功／拒絕，以及第一次 timeout 後至第二次 update-start 的 waiting／installing／active 變化。這些是診斷建議，尚未修改程式或獲得新增埋點授權。
- 本輪未修改程式、設定、Service Worker 或部署；未執行 Git commit／push。
