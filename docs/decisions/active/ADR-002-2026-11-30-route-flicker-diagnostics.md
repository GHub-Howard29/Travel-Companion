# ADR-002 階段紀錄：V3.11.11 路段資訊閃跳診斷埋點

**狀態：** Implementation／Release in progress
**核准日期：** 2026-11-30
**目標版本：** V3.11.11（DEBUG）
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

- 靜態診斷契約 verifier：PASS（待完整 build 再驗）。
- verify:itinerary-travel：PASS。
- verify:itinerary-time：PASS。
- verify:v370-time-adjustment：PASS。
- verify:travel-route：PASS。
- tsc -p tsconfig.app.json --noEmit：PASS（本階段最新程式變更後需再跑完整 build）。
- 尚待：完整 npm run build、tsconfig.node、docs links、PWA update handoff、Git develop/main release flow、GitHub Pages deploy、公開 smoke。
- Android PWA 真實操作與診斷匯出仍待使用者在部署後執行；未取得 JSON 前不得宣稱根因已確認。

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

## 8. 未完成項目與唯一下一步

1. 完成全套 build／驗證及正式發布 V3.11.11 DEBUG。
2. 使用者在正式 PWA 開始追蹤並重現路段資訊閃跳，停止並匯出 JSON。
3. Agent 依 JSON 確認根因與最小修正；修正及回歸通過後，執行第 7 節完整移除。
