# ADR-002 階段紀錄：V3.11.11 路段資訊閃跳診斷與 V3.11.12 修正

**狀態：** V3.11.11 診斷已部署並取得 trace；V3.11.12 DEBUG rebase merge 修正已發布；V3.11.13 刪除中間卡片後自動估算修正已正式發布，部署後 Android PWA 驗收待完成。
**核准日期：** 2026-11-30
**目標版本：** V3.11.11（DEBUG 診斷來源）／V3.11.12（rebase merge 修正已發布）／V3.11.13（刪除中間卡片自動估算修正已發布）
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
- V3.11.12 DEBUG 保留所有 V3.11.11 診斷碼與入口，未移除本機診斷資料功能；公開 smoke 與 helper regression 不等同 Android 實機端到端驗收。V3.11.13 PATCH 沿用此診斷能力，新增刪除中間卡片後自動估算新相鄰路段修正，已正式部署 GitHub Pages；部署後仍須補 Android PWA 刪除與持久化實機驗收。

## 9. 未完成項目與下一步

1. **新增卡片自動路徑：Android PWA／trace PASS（2026-11-30）。** 三段 `card-save-auto-route` 均成功建立 drive estimate；使用者確認有效地點卡片保存後，路徑即時出現且不需手動選擇交通工具。
2. **刪除中間卡片後的新相鄰路段自動估算：本機修正與自動化驗證 PASS（2026-11-30）；尚待部署後 Android PWA 驗收。** 刪除 B 後只重新估算新形成的 A→C，成功結果與刪除後卡片資料一起保存；TDD、相關 regression、ESLint 及完整 build 均 PASS。尚未 commit／push／deploy。
3. **編輯既有卡片地點後的相鄰路段重算與重載持久化：仍待驗。** 此情境與刪除卡片不同，不以本次刪除結果代替；待刪除修正部署並完成實機驗收後再執行。
4. 保留 V3.11.11／V3.11.12 DEBUG 診斷入口。待刪除／編輯情境驗收完成、追蹤資料已留存且確認不再需要診斷後，才依第 7 節完整移除診斷碼並另行發布清理版本。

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

## 11. 2026-11-30 Android PWA V3.11.12 第二輪路段驗證回報

### 輸入證據與使用者實測回報

- 使用者交付 `travel-companion-route-debug-2026-11-30T04-16-33-530Z.json`。
- Session：`d6c27883-be3d-4e8d-926d-e75fda2a4238`；V3.11.12；release commit `00315c494678d839b6849dbcb8c7419fe5bfba2c`；Android standalone；313 events；`truncated=false`。
- Session 時間：UTC 04:16:33–04:18:46（台灣時間 12:16:33–12:18:46）。
- 使用者確認：目前已不再出現「規劃中 → 規劃完成 → 規劃中」重複更新資訊。
- 使用者確認：第一張卡片已有有效地點時，第二張卡片設定有效地點並儲存後，兩張卡片之間的路徑會及時自動規劃並顯示，不必手動選擇交通工具。

### JSON 事件證據

- 全 session 313 events：`saved_estimate_validation` 299、`draft_travel_estimate_cleared` 3、Route Edge request／response 各 3、`travel_estimate_created` 3、session start／stop 各 1。
- 三次 Route Edge 請求來源均為 `card-save-auto-route`，模式均為 `drive`，全部成功：
  - UTC 04:16:54.829 開始 Card 1 → Card 2；04:16:55.601 成功，772 ms；04:16:55.602 建立 estimate。
  - UTC 04:17:16.028 開始 Card 2 → Card 3；04:17:16.622 成功，595 ms；04:17:16.623 建立 estimate。
  - UTC 04:17:47.187 開始 Card 4 → Card 1；04:17:47.655 成功，468 ms；同時建立 estimate。
- 三筆均非 cache hit（`cached=false`），沒有 Route Edge 失敗或同一路段重複 request。
- 299 次 estimate validation 中，296 次為 `valid`；3 次 `missing_estimate` 均發生在新路段自動估算啟動前的 eligibility check，後續該三段均有 estimate 建立，render validation 轉為 `valid`。沒有 expired、origin／destination key mismatch、sync merge invalidation 或 travel estimate removal。
- 294 次 `itinerary-card-render` validation 顯示 React render 期間會重複執行唯讀有效性檢查；此數量本身不代表畫面閃跳，也不能據此認定為根因。
- 本 session 沒有輸出 `route_panel_state_changed` 或頁面 mount／unmount 事件，因此 JSON 無法獨立重建每次畫面狀態轉換。畫面不再重複更新的結論依使用者實機觀察記錄，不冒充為 JSON 已直接量測的結果。

### 本輪判斷

- **PASS（本次 session 範圍）：** 新增／保存有效地點卡片後，自動 drive route 已成功觸發並建立 estimate；不需要手動選擇交通工具。三段均有事件證據。
- **使用者實機回報 PASS：** 重複「規劃中／完成」更新現象目前不再出現。
- **尚未完成：** 本次 JSON 與回報尚未涵蓋既有卡片修改地點後，相鄰兩段路徑是否自動重算，以及重載後持久化是否維持。
- 不再把「重複 render validation」當成現行畫面故障；不為此單獨安排修正或新增埋點。

### 下一步驗證內容（Android standalone PWA，唯讀觀察）

**目的：** 補足「既有卡片編輯地點 → 前後路段自動重算 → 保存後重載仍存在」的 UI／持久化驗收；不重跑本輪已通過的新增卡片自動規劃案例。

1. 使用 V3.11.12 Android standalone PWA，選擇至少有三張連續有效地點卡片 A → B → C，且 A→B、B→C 原本都有路徑估算的測試行程。
2. 開始一個新的 BUG 診斷 session；記錄版本、session 起訖及操作情境。
3. 編輯中間卡片 B，將地點改為另一個有效且不同的地點，確認地點後儲存。
4. 保存後直接觀察 A→B、B→C：兩段均應自動重新規劃並顯示預設 drive 估算；不應要求手動開啟交通方式面板或選擇交通工具；畫面不應反覆切換「規劃中／完成」。
5. 關閉並重新開啟 PWA（或重新載入行程），確認 A→B、B→C 兩段估算仍顯示，且對應新的 B 地點；不得出現舊端點估算被沿用。
6. 停止並匯出 JSON，交付本機診斷資料。核對兩段各自有 `card-save-auto-route` request／success／`travel_estimate_created`，後續 validation 為 `valid`；重載後仍有效，且沒有 sync merge invalidation／estimate removal。

**PASS 條件：** B 保存後兩段路徑均自動更新；全程不需手動選交通工具；沒有重複規劃狀態；重載後兩段估算仍存在且端點與新地點相符。

**FAIL／需保留證據的情況：** 任一相鄰路段未自動規劃、仍需手動選模式、畫面再次重複更新、重載後估算消失／回復舊地點／端點不符，或診斷事件顯示 estimate 建立後又被 merge／其他流程移除。

**安全邊界：** 本步只操作測試行程與 Android PWA UI，僅匯出本機診斷 JSON；不修改程式、不清除診斷資料、不操作正式 DB、不部署。此項完成前保留 DEBUG 診斷入口。

## 12. 2026-11-30 Android PWA 刪除中間卡片後未自動估算 A→C

### 使用者實機回報

- 使用者實際刪除中間卡片 B，原本相鄰結構 A→B→C 改為 A→C。
- 刪除後 A→C 沒有自動估算路徑。
- 退出並重新啟動 PWA 後，A→C 仍沒有估算。
- 本次尚未收到此刪除操作專屬的 JSON session；以上 UI 結果為使用者回報，程式因果路徑則由下列唯讀原始碼核對。

### 已確認的程式因果鏈

1. `src/components/ItineraryPage.tsx:2731-2755` 的 `deleteItem(index)`：
   - 先取得目前卡片陣列。
   - 刪除指定卡片後呼叫 `invalidateChangedTravelDestinations(currentEvents, filteredEvents)`。
   - 接著只呼叫 `onSaveTripDetail(...)` 保存新陣列。
   - 此刪除流程沒有呼叫 `getTravelSegmentsNeedingEstimate()`，也沒有呼叫 `requestTravelEstimate()`。
2. `src/utils/itineraryOrder.ts:48-94` 的 `invalidateChangedTravelDestinations()` 只比較刪除前後各交通節點的目的地 ID；A 原本指向 B，刪除後改指向 C，因此會清除 A 的舊 `travelToNext`。此 helper 只負責使舊估算失效，不會建立新估算。
3. `src/utils/itineraryTravel.ts:81-103` 的 `getTravelSegmentsNeedingEstimate()` 能找出 A→C 這類缺少估算的相鄰路段，但刪除流程沒有呼叫它。現有新增卡片保存流程在 `ItineraryPage.tsx:2678-2696` 會呼叫該 helper 並執行 `requestTravelEstimate()`；刪除流程沒有對應步驟。
4. `getSavedTravelEstimate()` 是有效性判斷／診斷 helper，不會在缺少估算時主動發出 Route request。頁面 render validation 也不會補算。
5. 因此，刪除後 A→C 的舊估算被正確清除，但沒有任何後續自動估算觸發；PWA reload 只會重新讀取這個「已無估算」的狀態，並不會自動修復。

### 現有測試缺口

- `scripts/verify-itinerary-order.mjs:65-84` 驗證排序造成目的地改變時會清除舊路徑。
- 同一測試檔 116-147 行驗證插入卡片時會清除插入點前方的舊路徑。
- 現有測試只涵蓋 stale estimate invalidation，沒有驗證刪除中間卡片後是否觸發新相鄰路段的 route estimate。
- 因此現有 helper／order regression PASS 不代表刪除後自動規劃功能已驗收。

### 調查時的判斷與狀態（修正前）

- **已確認程式缺口：** 刪除卡片流程有舊估算失效處理，沒有新相鄰路段自動估算處理。
- **使用者實機結果：FAIL：** 刪除 B 後 A→C 沒有自動估算；PWA 重啟後仍未補算。
- **根因範圍：** 已定位在 `ItineraryPage.deleteItem()` 缺少刪除後的相鄰路段估算流程；不是 Route Edge API 已回傳失敗，也不是單純 PWA 重啟問題。本次尚無專屬 trace，未宣稱 API request 有實際發出。
- **調查當時的授權狀態：** 當時只完成唯讀調查與文件紀錄，尚未修改程式、測試、正式 DB、設定或部署；後續使用者已明確授權本機程式與測試修正，結果記錄於本節下方。

### 修正前定義的 TDD 驗收案例（已依下方紀錄執行）

1. 建立三張有效地點卡片 A→B→C，A→B 與 B→C 都有既存估算。
2. 執行刪除 B 的操作。
3. 驗證舊 A→B estimate 不得沿用；新 A→C 必須觸發且只觸發一次預設／既有偏好交通模式的 Route request。
4. Route 成功後，A 卡片必須保存新的 A→C estimate，origin／destination key 分別對應 A、C。
5. 保存完成後重新載入 PWA，A→C estimate 仍須存在且通過 `getSavedTravelEstimate()` validation。
6. 同時驗證刪除首卡、末卡、非交通節點卡片，以及相鄰節點之一為未確認地點／航班等不應估算的邊界；不得對不合資格路段發出請求。

### 2026-11-30 修正與驗證

- 使用者已明確授權修正刪除卡片後未自動估算新相鄰路段的問題；範圍僅限 `deleteItem()` 與必要的路段判定／回歸測試，不修改其他卡片異動流程。
- **TDD RED：** `scripts/verify-itinerary-travel.mjs` 新增刪除流程整合契約檢查；修正前執行時於「刪除卡片後必須找出新相鄰路段並觸發自動估算」斷言失敗，確認原始刪除流程缺少觸發。
- **GREEN：** `src/utils/itineraryTravel.ts` 新增 `getTravelSegmentsAfterDeletion(before, after, deletedIndex)`，只在刪除的是交通節點且前後仍有交通節點時，找出新形成且缺少估算的前向路段；排除刪除首／末節點、未納入交通計算卡片、未確認地點及航班連接。
- `src/components/ItineraryPage.tsx` 的 `deleteItem()` 現在先清除舊目的地估算，再針對新相鄰路段呼叫 `requestTravelEstimate()`（source=`card-delete-auto-route`），成功後將 `travelModeToNext` 與 `travelToNext` 寫回起點卡片，並與刪除結果透過同一次 `onSaveTripDetail()` 保存。估算失敗時仍保存卡片刪除並顯示警告；估算／保存期間停用重複刪除操作。
- 回歸案例涵蓋：刪除 B 後 A→C 僅產生一段待估算路徑、舊 A→B estimate 不沿用、保留原交通方式偏好、刪除首卡／末卡不多算、刪除未納入交通計算卡片不觸發、未確認地點／航班連接不觸發，以及估算成功後寫回並隨刪除結果保存。
- **RED 證據：** 修正前 `node --experimental-strip-types --no-warnings scripts/verify-itinerary-travel.mjs` exit 1，失敗位置為刪除流程缺少 `getTravelSegmentsAfterDeletion`。
- **PASS：** 同一 verifier 修正後通過；`verify-itinerary-order.mjs`、`verify-v31012-itinerary-sync.mjs`、`verify-v370-time-adjustment.mjs`、`verify-travel-route.mjs`、`test-p0-pending-autosync-idempotency.mjs` 全數通過。
- **PASS：** 對三個修改檔執行 ESLint（`--max-warnings 0`）通過；完整 `npm run build` exit 0，包含既有 regression、TypeScript app/node、production build、PWA precache、browser-security 及 weather bundle 驗證。
- 執行環境：`TPEPC-TM7503-01`，Node `v22.23.2`、npm `10.9.8`。Build 使用正式環境設定鎖定既有 Supabase project URL，但未讀取 `.env.local`；本次未連線／寫入正式 DB、未執行 migration。V3.11.13 GitHub Pages 部署已成功；release source commit `a26b7496c4fda06e50ab291c6e6e18652135e890`、tag `v3.11.13`、artifact commit `5a8cbcdba5f45ad99af767827e40df2b18012899`；公開 smoke metadata／首頁／主 JS／CSS／ItineraryPage chunk／manifest／Service Worker 全部 HTTP 200。
- **部署後 Android PWA 實機驗收：PASS（2026-11-30，使用者回報）。** 使用者在 Android 獨立 PWA 實際操作 A→B→C，刪除中間卡片 B 後，系統自動重新計算新相鄰路段 A→C。
- **持久化驗收：PASS（2026-11-30，使用者目視確認）。** A→C 路徑資料在 PWA 刷新後仍存在；關閉並重啟 PWA 後仍存在。使用者確認資料確實持續保存。
- 本次不另要求 Android 診斷 JSON。既有 Windows Chrome 診斷 JSON 用於證明刪除後 Route request／成功回應／estimate 建立及有效性驗證；Android 目視回報補足獨立 PWA 刷新與重啟後讀回結果。兩類證據分工互補，不將 Windows 瀏覽器環境記錄冒充 Android standalone 診斷資料。
- **既有卡片修改地點後的相鄰路段重算與持久化：FAIL（2026-11-30，Android standalone 實機／trace）。** 使用者回報 A→B→C 修改 B 的有效地圖地點並保存後，路徑短暫顯示規劃完成，隨即回到規劃中；未觀察到先前反覆「規劃中／完成」現象。Trace 顯示兩段 A→B、B→C 都有自動估算 request 並成功建立 estimate，但其中 B→C 的新 estimate 隨後遭 `itinerary-sync-merge` 以 `dependency_change` 清除。此項驗收未通過；不可沿用刪除 B 情境的 PASS 結果。
- **本次事件的範圍與證據：** Android standalone、V3.11.13、69 events、`truncated=false`；session `09b7f0a5-5da1-41c0-968d-5cafec9d7023`，git commit `a26b7496c4fda06e50ab291c6e6e18652135e890`。UTC 07:53:00.769Z，B（card-2）確認新地點後 draft estimate cleared；07:53:02.872Z，A→B eligibility 顯示 `destination_key_mismatch`，B→C 顯示 `missing_estimate`。07:53:02.873Z 及 07:53:03.291Z 先後啟動 A→B、B→C 的 `card-save-auto-route`，兩筆 Route Edge 均成功，耗時分別 417 ms、274 ms，且均 `cached=true`；兩筆 `travel_estimate_created` 均有記錄。07:53:03.721Z，兩段端點均已對應新 B 地點且 validation=`valid`。07:53:04.027Z，`itinerary-sync-merge` 對 card-2 記錄 `dependency_change`，`dependencyFieldsChanged=[place, location]`，`hasTravelEstimate=true`；緊接 07:53:04.054Z，B→C validation 變為 `missing_estimate`，而 A→B 仍為 `valid`。其後直到 session 停止，A→B 持續 valid，B→C 未再出現新 Route request 或 estimate created。
- **已確認的直接失效點：** 本次新 B→C estimate 建立後，在同步合併階段因 card-2 的 `place`、`location` 依賴欄位變更而被清除。不是兩段 Route API 未執行或回應失敗；也不是單純 render validation 造成的顯示問題。兩筆請求均為 `cached=true`，代表本次有呼叫既有 Route Edge，但回應使用快取結果，不能將兩次成功等同兩次 provider cache miss。
- **尚未確認的部分：** JSON 有 `travel_estimate_invalidated_by_sync_merge` 直接證據，但沒有輸出 merge 的 base／local／cloud 三方完整欄位值，因此尚未確認是哪一側的舊快照或 rebase 輸入使 `place`／`location` 被判定為依賴變更。JSON 也沒有重載／重啟後的事件；本次使用者回報與 trace 已足以判定保存流程 FAIL，尚不能據此判定重載後持久化結果。
- **下一步（唯讀根因追查）：** 依既有調查方向核對 `saveItem()` 編輯分支、`useTripWorkspace` 保存／rebase 呼叫端，以及 `mergeCardFields()` 的 base/local/cloud 欄位比較與 estimate invalidation 時序；以本次 trace 的 session／事件時間及既有 V3.11.12 merge 修正作對照。確認精確三方輸入及直接觸發條件前，不修改程式、不新增診斷埋點、不重跑已通過的刪除 B 案例。

## 13. 2026-12-01 Trip Editor 增加天數後首次儲存失敗（新增獨立調查線）

### 使用者確認的操作順序

使用者針對兩份 2026-12-01 操作紀錄明確更正並確認，兩次重現的操作順序均為：

1. 增加旅程天數 → 儲存 → 第一次失敗。
2. 不改變操作目標，再次儲存 → 成功。
3. 減少旅程天數 → 儲存 → 成功。

這個順序是使用者對實際 UI 操作的確認，不是診斷 JSON 自行記錄到的交易順序。重複發生的特徵是「增加天數後的第一次保存失敗」；減少天數在同一操作過程中保存成功。不得簡化成泛稱網路不穩，也不得將兩種不同的 daysData 變化忽略。

### 輸入診斷資料

- 第一份操作 trace：`travel-companion-route-debug-2026-12-01T02-35-32-176Z.json`；session `63a00ec2-d396-4092-8393-e218734966a3`；V3.11.14；commit `77923ec9a808b640ae2e99963e3abc504f5439ad`；188 events、`truncated=false`。
- 第二份補充 trace：`travel-companion-route-debug-2026-12-01T02-42-18-464Z (1).json`；session `855a0150-e790-4d30-966f-96248fdb52be`；V3.11.14；同一 commit；11 events、`truncated=false`。
- 第二份只記錄三次 ItineraryPage unmount／mount 與 Route panel state；兩份均沒有 Trip Editor 開啟／送出、dayCount 變更、Metadata update、版本讀取、Lease、Save RPC、回讀或錯誤階段事件。因此 trace 可證明頁面生命週期活動，但不能獨立證明第一次保存在哪一階段失敗。
- 正式 Supabase `query_logs` 對該時間窗回覆權限不足；不可重試同一權限受限查詢，也不可宣稱已從正式後端確認第一次失敗與第二次成功的交易結果。

### 唯讀程式核對（V3.11.14 source）

1. `src/services/tripRepository.ts:updateTripRecord()`（約 665–732）：依 `input.dayCount` 重建 `days` 與 `daysData`。增加天數時，新日期使用空陣列；減少天數時，超出新範圍的日期 key 被移除。
2. `src/hooks/useTripWorkspace.ts:updateTrip()`（約 792–887）：只要 `daysDataChanged` 為 true，便走同一保存分支：本機 Pending → 必要時 claim Trip Lease → 讀 itinerary version → Metadata CAS update（保持雲端舊 daysData）→ 再讀 version → `tc_save_itinerary_days` 寫入 `desiredDaysData` → 若 RPC 回報錯誤，讀版本及 Trip 回讀，檢查雲端是否其實已保存 → 本機記錄與 Pending 收斂 → cover/editor sync／Trip list 重新讀取。
3. `src/services/tripCloudService.ts:updateCloudTripRecord()`（約 378–413）：先讀最新雲端 Trip，組成不含新 daysData 的 metadata payload，使用 `updated_at` CAS 更新，再 hydrate participant emails。這是與 `tc_save_itinerary_days` 分離的第一段雲端保存。
4. `src/services/itineraryCloudSaveService.ts:saveItineraryDaysDataCloud()`（約 65–91）：呼叫 `tc_save_itinerary_days`，使用當前 expected version 及新 daysData，並產生 operation UUID。
5. `supabase/migrations/20261120120000_adr001_stage1_trip_itinerary_edit_enforcement.sql`（約 237–321）：RPC 驗證登入、輸入、編輯權限、Lease owner／期限及 expected version；版本不符時回傳 `saved=false`，否則透過同一交易更新 `trips.content.daysData`，由 Trigger 推進 version。該定義未見針對新增空白日期 key 的特別拒絕邏輯。
6. `src/App.tsx:handleTripEditorSubmit()`（約 966–1045）：一般例外會統一顯示「無法儲存旅程，請確認網路連線後再試一次」；送出 Promise 結束後清除 submit lock，因此使用者可再次送出。此 UI 提示不能區分失敗的真實階段，也不能證明後端沒有完成寫入。

### 初步判斷與待驗證假設

- **已確認：** 新增天數會在 `daysData` 增加一個或多個空日期陣列，進而進入分階段保存流程；減少天數亦會進入此分支，但其輸出是移除超出範圍的日期 key。
- **未確認：** 第一次失敗點可能在 Lease／Metadata CAS／版本核對／Save RPC／錯誤後 readback／其後本機收斂或其他後續步驟。現有 trace 沒有階段時間線，不足以在這些邊界間歸因。
- **未確認：** RPC 回應遺失或逾時、伺服器已完成但前端未收到、metadata 已提交而第二階段失敗等情況，均不能由「網路錯誤」提示判定。`updateTrip()` 內的錯誤後 readback 只在 `saveItineraryDaysDataCloud()` 拋錯時執行；其他階段錯誤會直接冒泡。
- **未確認：** 增加日期的空陣列是否為必要觸發條件。SQL RPC 本身沒有發現空日期拒絕條件，但仍需以實際使用的正式 migration／後端狀態及具階段事件的重現驗證，不能單靠 repository migration 靜態內容排除所有資料層原因。

### 下一步（唯讀調查；不代表埋點或修正已獲授權）

- 把 Trip Editor 保存流程視為此集中調查的獨立第四條問題線，不併入 BUG039 Weather，也不併入 ADR-006 Route re-estimate。
- 下一個必要證據應來自同一筆 Trip Editor 操作的階段化事件：submit start、dayCount／daysData 結構摘要（只記安全計數與日期 key 數，不記行程內容）、Lease verify／claim、version read、metadata update start／success／failure、post-metadata version、Save RPC start／success／error、readback version／data equality、Pending status transition、後續 cover/editor/list sync 及最終 UI outcome。每個階段須共用安全 opaque operation ID，並避免 Trip／Card／Place ID、行程內容、座標、token 或 Authorization。
- 若既有診斷系統沒有這些事件，不可把 Route trace 假稱足夠；應先確認增加這類 Trip Editor 事件所需的授權，再執行最小重現。
- 不重查 2026-11-28 的 43 次 Save RPC 歷史事件，不重跑 T0–T8，不重試已遭權限拒絕的 Supabase query_logs。未獲明確授權前，不修改程式、測試、DB、Secrets、部署或 Git。

**目前狀態：** 本節建立 Trip Editor 增加天數首次保存失敗的獨立追蹤線；兩次重複現象已由使用者確認，但失敗階段與根因尚未確認。既有「卡片修改地點後 Route estimate 被 merge 清除」調查仍獨立維持前述狀態；本文件同時保留兩條與目前 route diagnostics／ADR-002 有關的調查紀錄。

## 14. 四條主線調查文件總覽與跨對話入口（2026-12-01 更新）

**本節保留為四條主線的問題定義及既有證據導航。** 四條主線的流水號文件、分片順序與執行狀態，以 `docs/decisions/README.md` 的調查文件索引為唯一入口；本節不另行維護完成編號，避免雙重權威。

### 調查依賴與證據分工（2026-12-01 補充）

| 工作 | 可獨立開始 | 必須等待／配合 | 唯一證據責任 |
|---|---|---|---|
| W-01 Weather 領域因果鏈 | 是 | 不等待 M／S／T；S 的 Weather 交叉分析須引用 W-01 | Weather trace、weather-forecast Edge、target／cache／UI 因果 |
| M-01 Map 領域因果鏈 | 是 | 不等待 W／S／T；S 的 Route 交叉分析須引用 M-01 | route-debug、travel-route Edge、estimate／provider／保存讀回因果 |
| S-01 Workspace caller／hydration | 是，可先做 Workspace caller 盤點 | 涉及 Weather／Route 交叉歸因時，等待 W-01／M-01 PASS；只引用結果 | Workspace caller、Trips／Participant Map／Other Info、共用 Effect 與 hydration |
| S-02 Workspace request 頻率矩陣 | S-01 PASS 後 | Weather／Route 欄位須引用 W-01／M-01；Trips／Participant Map／Other Info 可獨立整理 | Gateway／PostgREST 聚合統計與 Workspace request matrix |
| S-03 Workspace cache／Effect | S-02 PASS 後 | 只分析 Workspace cache／Effect；W／M cache 細節不可重查 | Workspace cache hit 與 hydration 行為 |
| S-04 Workspace 最終結論 | S-03 PASS 後 | 跨線矩陣只需 W-01／M-01，不需等待 W-02／W-03 或 M-02／M-03 | Workspace 結論及跨線關聯 |
| T-01 Trip Editor 保存流程 | 是 | 不等待 W／M／S，不使用 Route／Weather trace | Trip Editor 專屬 submit／Lease／CAS／Save RPC／readback |
| W-02／W-03、M-02／M-03、T-02／T-03 | 各自依前序文件 PASS | 僅處理其前序文件的明確缺口及最終整合 | 不重查已 PASS 的前序證據 |

**避免重複調查的固定規則：**
- 同一原始 trace／log 僅由上表指定的主線建立一次完整時間線、查詢條件與統計；其他主線引用其產物，不重新匯出或重新計數。
- W 與 M 不必等待 S；S 也不必等待 W-03／M-03 才能整理 Workspace 本身。只有跨線欄位依賴 W-01／M-01 的領域結果。
- T 與其他三線無需互等，僅可引用 ADR-001 已定案的共用 Lease／Save 契約，不以其他線的 request 統計代替 T 的操作證據。
- 若某項證據在既有文件已完成，先引用原始紀錄位置；只有資料版本、操作、環境或問題條件不同且影響結論時，才允許新增一次針對性驗證。

| 主線 | 問題定義 | 既有權威紀錄／邊界 |
|---|---|---|
| **W — Weather** | 新增卡片儲存後天氣未立即顯示，切換旅程再返回才正常。以同一張卡追保存／rebase、state、Effect lifecycle、逐 target Edge、LocalStorage／DB cache 與 Trip 切換前後 UI。 | 本文件 §8、§11；[BUG039 文件 117](../../117_Weather_Fresh_Cache_Remount_重複請求BUG調查紀錄.md)只作 fresh-cache remount 對照，不併案。 |
| **M — Map** | 追查 estimate 讀取、有效性、重新規劃觸發、背景請求、Edge/cache/provider 分層及保存／重載持久化。畫面反覆「規劃中／完成」閃跳已由使用者確認目前未再出現，不作現行故障。 | 本文件 §8、§11、§12；V3.11.14 route-debug JSON 與同操作時間窗 travel-route Edge logs；[ADR-006](ADR-006-card-location-change-route-reestimate.md)只規範地點變更後相鄰路段重估行為。 |
| **S — Workspace** | 追查 Trips full-list、Participant Map RPC、Other Info、Weather／Route 呼叫讀取放大及重複 hydration。V3.11.8 `loadChecklistCopySources` N×N 已確認；44 輪 Effect state update 觸發入口仍待定位。 | 本文件 §8、§11；[文件 116](../../116_卡片編輯故障根因與旅程級編輯契約調查紀錄.md)保存正式 Gateway／Realtime／PostgREST 歷史證據。API request、RPC、DB query、PostgreSQL connection 必須分開判讀。 |
| **T — Trip Editor** | 增加旅程天數後首次儲存失敗；不改目標再次儲存成功；減少天數儲存成功。須定位實際失敗階段。 | 本文件 §13。不得把 Route trace 當 Trip Editor 階段證據。 |

### 四線共通限制

- 四條主線各自判定，不得以其他主線的 PASS／FAIL 代替。
- 不重查 2026-11-28 的 43 次 Save RPC；不重跑 T0–T8；不重試已遭權限拒絕的 Supabase query_logs。
- Map 不重做已 PASS 的新增卡片與刪除中間卡片案例；只有新證據再次顯示 estimate 被 merge 清除時，才追該次 rebase 三方輸入。
- Workspace 不得把 API request、RPC 次數推論成 PostgreSQL connection pool 耗盡。
- BUG039 fresh-cache remount 繼續由文件 117 獨立追蹤，只能交叉引用機制，不得合併成 Weather 新卡顯示問題。
- 每一份流水號調查文件預先定義完整分片、執行順序、證據要求及 PASS 條件；本主線文件組建立完成後，不因調查中出現一般相關線索就擴張分片。若遇真正改變範圍的新事實，先記錄為 BLOCKED／範圍衝突，另行取得核准後才可修訂計畫。
- 每次調查停下前，必須先更新當前流水號文件；每次文件更新後立即回報更新文件編號及變更內容。
- 本次文件建立與後續調查原則上不授權修改程式、測試、DB、Secrets、Edge Function、部署或 Git。例外僅限使用者於 2026-12-02 明確授權的 T-01 Trip Editor 診斷 instrumentation，已依 T-01／DIAG-01 文件所列範圍完成本機實作與驗證；不延伸授權 W-01／M-01／S-01 程式修改、正式 DB／Secrets／Cron 變更或部署。使用者另於 2026-12-02 明確授權本次相關文件與程式變更 commit/push，僅限本次核對的工作樹變更，不構成通用 Git 操作授權。