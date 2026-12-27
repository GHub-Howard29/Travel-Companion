# Bug 修正紀錄

> 本文件只追蹤未修正、待補驗與近期修正。
>
> 重整前的完整 BUG001～BUG031 內容原檔保留於《[archive/bug-history/03_Bug修正紀錄_完整歷史](archive/bug-history/03_Bug修正紀錄_完整歷史.md)》，沒有刪除。
>
> 最後整理：2026-12-27

## 已修正並發布（V3.11.38）

### BUG045：境外座標 MAPCODE 結果被誤判為有效轉換

> 狀態：**已結案 — 實機整合驗收 PASS（2026-12-26）**。本條保留完整調查與修正歷史；現行結論以本節末的實機驗收紀錄為準。

- 發現日期：2026-12-24。
- 使用者回報：正式行程卡片的台灣地點顯示 MAPCODE，依碼值查詢後落在日本離岸區域。
- **新增直接證據（使用者提供的 Mapion 真實網頁）：**
  - 錯誤碼連結：`https://www.mapion.co.jp/m2/15.00/35.681045/139.767058/0/0?q=mapcode%3A+1093+285+605*85`；使用者實際開啟後，Mapion 左下角顯示「住所の取得に失敗しました」（地址取得失敗）。
  - 卡片碼連結：`https://www.mapion.co.jp/m2/15.00/35.681045/139.767058/0/0?q=mapcode%3A+1093+164+145*07`；使用者實際開啟後沒有出現上述錯誤訊息。
  - 兩個連結使用相同地圖中心／縮放參數，MAPCODE 查詢值不同。使用者實際觀察為第一組顯示地址錯誤、第二組未顯示；本輪已確認 `.address` 是地圖中心的 reverse-geocoder 狀態，不能直接代表 MAPCODE 查詢結果。
- **Mapion 搜尋流程已更正：** 原始 `q=mapcode:` URL 會由 Mapion bundle 的 `Ze()` 識別並呼叫本地 decoder `qe()`（正規表示式 `^mapcode\s*:\s*(.+)$`），建立指向解碼位置的 `marker--selected`；上一輪因只看搜尋欄、沒有 popup，誤判為只預填而未執行。搜尋後 map center 會移至解碼座標，`marker--selected` 位於中心，原始 URL 的 `url-point-marker` 移至視窗外。實測 `map.getCenter()` 可直接讀出 decoder 結果，對兩組原始碼、台北控制碼及父島控制碼均一致；本輪已將此流程整合進 Bridge round-trip 驗證。
- **原始兩碼解碼結果：** `1093 285 605*85` → `27.5847985476,142.1232432386`；`1093 164 145*07` → `27.5470244061,142.1206209021`，均在日本離岸區域。兩組精確座標的 ReverseGeocoder JSONP 回應均為 `status=0` 但 `where.full.address` 空字串；`.address` 是對 decoder 移動後 map center 的獨立非同步查詢，使用者觀察到第二組未顯示錯誤仍不能判定碼值有效，UI 差異尚待釐清。
- **台灣座標控制組：** Mapion contextmenu 對台北 101 `25.033964,121.564468` 產生非空碼 `1093 117 537*82`；再用 Mapion 自己的 `mapcode:` decoder 查詢，結果落在 `27.534034,142.229348`，與輸入相距約 2,076 km。這直接證明 Mapion 可對台灣座標產生非空但錯誤的 MAPCODE。
- **日本 round-trip 控制組（歷史證據）：** Mapion contextmenu encoder 與同一 bundle decoder 對七個日本點的實測誤差為：東京站 `647 313*21` 1.81 m；大阪城 `1 378 074*03` 3.49 m；札幌時計台 `9 522 149*21` 1.46 m；那霸國際通 `33 156 028*68` 1.11 m；廣島和平紀念公園 `22 219 082*58` 3.49 m；高松 `60 635 628*37` 4.13 m；父島附近 `882 308 701*82` 3.02 m。原始七點的輸入座標未保存，故不能宣稱本輪以相同七組輸入重跑。先前提出的 10 m 距離門檻已由 2026-12-24 使用者定案的兩位小數截斷比較取代。
- **本輪 packaged Bridge 實測：** 東京站輸入 `35.681236,139.767125` → `647 313*21` → 解碼 `35.6812335381,139.7671091648`，通過；高松輸入 `34.350688,134.046934` → `60 635 628*37` → 解碼 `34.3506779551,134.0469255836`，通過。台北 101 `25.033964,121.564468` 的非空錯碼仍由 decoder 解碼後被拒絕。
- **前次流程問題（2026-12-24）：** Bridge 曾在第一次以座標右鍵取回 MAPCODE 後，直接用同一次 context-menu 顯示的座標比對原始輸入。該座標只能證明第一次查詢指向正確位置，不能證明取回的 MAPCODE 再次查詢後仍指向相同位置。這是驗證流程不足，不代表第一次座標查詢或取碼本身錯誤。
- **新定案流程（2026-12-26）：** 必須執行兩次獨立查詢：① 使用原始 WGS84 緯經度開啟 Mapion，在該座標右鍵取得 MAPCODE；② 將第一次取得的 MAPCODE 放入 Mapion `q=mapcode:` 搜尋，再讀取該次解碼產生的 `marker--selected` 與 Map 實際中心經緯度。只有第二次解碼座標通過原始輸入的既定比對規則，才允許回傳／顯示 MAPCODE。第一次右鍵選單座標只作為第一階段取碼證據，不得作為最終核對依據。
- **第二階段座標比對規則：** 延用使用者於 2026-12-24 定案的規則：原始輸入與 MAPCODE 解碼後的緯度、經度，分別比較正負號、整數部分及小數點後兩位；採截斷，不四捨五入。任一軸不符、解碼 marker／中心缺失或座標無效，均拒絕釋放 MAPCODE。
- **程式修正（2026-12-26）：** Windows packaged Bridge 與 PWA prototype Bridge 均改為兩階段查詢：先以輸入座標在 Mapion context menu 取 MAPCODE，再以 Mapion `q=mapcode:` URL 搜尋該 MAPCODE，讀取第二次查詢產生的 `.marker--selected` 及 Map center，輸出 `encodedCoordinates`、`decodedCoordinates`。兩個 Native Host／Worker 回應驗證層均要求兩階段證據存在，最終只使用 `decodedCoordinates` 套用兩位小數截斷比對；不符合時回報 `MAPCODE_COORDINATE_MISMATCH`，不得釋放 MAPCODE。Extension 原有 Native Messaging 成功回應格式維持不變。
- **自動化與 packaged 驗證（2026-12-26）：** 座標契約、PWA local worker、prototype Native Host、正式 Native Host 共 37/37 測試通過；MapCode Desktop installer contract tests 10/10 PASS。正式 Windows packaged runner 實測東京站通過、台北 101 錯碼遭拒；PWA prototype runner 亦實測東京站通過、台北 101 拒絕。完整輸入座標、解碼座標及 installer 1.1.3 檔案大小／SHA-256／下載發布 commit 等細節保留於本文件既有歷史驗證資料。使用者其後回報的真實裝置整合結果，見本節最後的實機驗收紀錄。
- **錯誤文案語意：** 「住所の取得に失敗しました」是 reverse-geocoder 找不到 `value.body.where.full.address` 時顯示於 `.address` 的地址狀態；它與 MAPCODE encoder／decoder 不同路徑，不能單獨當作碼值錯誤或有效的判準。`addressFetchFailed` 是另一個不同文案「住所情報を取得できませんでした」。
- **修正結論：** Mapion encoder 對台灣座標產生錯碼的內部原因不在本次修正範圍；透過第二次 `q=mapcode:` 解碼座標作唯一 round-trip 證據，依使用者定案的兩軸兩位小數截斷規則，已能拒絕錯誤碼值。`.address` 不作為判準。
- **歷史 Next Move（已完成，2026-12-26）：** 原定在實際安裝的 Native Host／Chrome Extension／Travel-Companion PWA 環境進行使用者操作端到端驗收；已由使用者回報完成，現行結果見本節最後的實機驗收紀錄。
- **範圍與發布（2026-12-26）：** 依後續授權完成正式／prototype Extension Service Worker、PWA 自動轉換與回寫防護、兩階段 MAPCODE round-trip、桌面安裝器 1.1.3；PWA V3.11.38 與 `travel-route` v32 已正式部署。未新增正式 DB migration／schema／資料或 Secrets 變更。
- **狀態：實機整合驗收 PASS（2026-12-26）。** 使用者回報已完成轉換程式與 PWA 實機測試：台灣三個地點均正確拒絕／不顯示 MAPCODE，且不出現錯誤提醒；日本沖繩三個地點及東京車站等地點均正常轉換並顯示 MAPCODE。此回報確認轉換程式、Extension／PWA 操作鏈及前端顯示結果符合預期。原始個別地點名稱、輸入座標、轉換碼值、截圖及裝置／瀏覽器版本未隨本次回報提供，因此紀錄為使用者實機驗收回報，不宣稱已有逐點可重現的獨立測試封包。BUG045 功能驗收可結案；Map 主線 M-02 仍依其餘項目狀態管理，不因 BUG045 通過而擴大宣稱整條主線完成。

## V3.11.40 DEBUG 已修正並完成自動化發布

### BUG046：無編輯權限使用者仍看見「管理」入口

- 發現日期：2026-12-27。
- 使用者回報：未登入及其他一般使用者進入每日行程時，仍看見「管理」按鈕；按鈕呈無效／停用狀態，不應向無編輯權限者顯示。
- 程式直接證據：`src/components/ItineraryPage.tsx` 的 `canManageItinerary` 定義為 `hasEditPermission && isOnline && !isHistoricalTripReadOnly`；但約第 4284–4296 行的管理按鈕無條件渲染，只透過 `disabled={!canManageItinerary ...}` 停用。這是入口顯示條件遺漏，不是權限條件本身失效。
- 防護核對：`toggleManageMode` 會呼叫 `claimManagedTripLease()`；該函式在約第 1978–1982 行再次檢查 `canManageItinerary`，不符合即拒絕取得 Trip Lease。因此目前證據顯示是 UI 暴露問題，尚無證據顯示一般使用者能藉此進入管理模式或取得編輯鎖。
- 最小修正方向：只有 `canManageItinerary` 為 true 時才渲染管理入口；保留既有 Lease、handler 及編輯權限邏輯，不改變權限模型。
- 修正（V3.11.40，2026-12-27）：管理按鈕僅在既有 `canManageItinerary` 條件成立時渲染；保留 `toggleManageMode`、Trip-level Lease 與既有權限判斷，不更動權限模型。
- 自動化驗證：`verify-ui-02-itinerary-controls.mjs` PASS，涵蓋管理入口受 `canManageItinerary` 控制、點擊 handler 與「管理／退出」顯示仍在；完整 `npm run build` 的 UI／Trip／Lease 相關既有 regression 亦 PASS。具編輯權限者仍沿原 `canManageItinerary` 條件取得入口。
- Android 實機回歸（2026-12-27，使用者回報）：新版 V3.11.40 已完成三種身分完整回歸；未登入使用者及一般使用者均已看不到「管理」入口，管理者角色一併完成測試，整體 PASS。此處依使用者實機回報記錄，不補造未提供的裝置型號、OS 版本或截圖。
- 狀態：**V3.11.40 程式修正、自動化測試及 Android 三種身分實機回歸均 PASS。**

### BUG047：V3.11.39 重新載入後 ItineraryPage render exception 導致全畫面白屏

- 發現日期：2026-12-27。
- 使用者回報：V3.11.39 更新後，手機重新啟動 PWA 與桌面瀏覽器 Ctrl+F5，均短暫顯示旅程封面後變成空白白畫面，無法自行恢復。
- 正式站直接重現：在既有 Chrome 正式站分頁（V3.11.39）唯讀檢查後，以頁面層級錯誤捕捉器監看並重新載入，取得實際例外：`TypeError: Cannot read properties of undefined (reading 'forecast_date')`；stack 指向正式 bundle `assets/ItineraryPage-BI0Uj0_M.js:2:430715`，呼叫鏈包含 `SortableCard` 的 render-prop children。重載後 `#root` 為空，與使用者所見白屏一致。
- 對應原始碼根因：`src/components/ItineraryPage.tsx` 約第 4817–4819 行，`storedWeather?.place_id === event.place?.placeId && storedWeather.forecast_date === activeDayDate`。當 `storedWeather` 與 `event.place?.placeId` 同時為 `undefined` 時，第一個比較式會因 `undefined === undefined` 成立，接著直接讀取 `storedWeather.forecast_date` 而拋出 TypeError。
- 可達資料狀態：同檔約第 4132–4141 行「找不到正確地點，保留原文字」操作會將 `place` 設為 `undefined`，但沒有同步關閉 `showWeather`；卡片仍可能滿足外層 `event.showWeather === true` 而進入上述渲染分支。`ItineraryItem` 型別亦允許 `place` 選填。錯誤堆疊與這段程式路徑吻合；未讀取或記錄使用者旅程內容／卡片識別，故不指定實際觸發卡片。
- 白屏形成機制：`src/main.tsx` 直接以 `React.StrictMode` render `App`；`src/App.tsx` 的 `AppLaunchReady` 在 session ready 且載入完成後移除啟動畫面。`src` 未找到 React ErrorBoundary／`componentDidCatch`。ItineraryPage render 發生未捕捉例外時，整個 React root 被清空，已移除的啟動畫面不會代替應用程式恢復。
- Service Worker 排除證據：V3.11.39 診斷紀錄含 `handoff-controlled` 及 `reload-bundle-confirmed`，目標版本與目前 bundle 均為 3.11.39；本次重新載入後亦觀察到 active Service Worker 與頁面 controller 均為 activated。沒有證據支持 SW handoff 失敗為本次白屏根因。
- 修正（V3.11.40 DEBUG，2026-12-27）：天氣資料只有在 `storedWeather.place_id` 與當前卡片 `event.place.placeId` 均存在且相符，並且 `forecast_date` 相符時才會讀取／顯示；缺少有效地點或 Weather state 時將視為無匹配快取，不再進入不存在物件的欄位讀取。未修改行程資料、Weather service、Service Worker 或 DB。
- 可達狀態與回歸：保留卡片 `showWeather` 並無 Place ID 的合法舊資料／「保留原文字」情境，由 guard 安全回退；一般有效地點、已匹配 Weather cache、未匹配／缺失 cache 仍走既有顯示狀態。`verify-v3101-weather-forecast.mjs` PASS；MapCode card UI regression 20/20；MapCode contracts 59/59；prototype／Native Host 37/37；完整 `npm run build` PASS（含兩個 TypeScript checks、PWA generateSW 與 postbuild browser-security／weather bundle）。
- 正式站根因證據：V3.11.39 原 bundle 的 render exception stack 與原始碼不安全讀取吻合；PWA controller／handoff 已確認正常。V3.11.40 production bundle 使用 `ItineraryPage-B5lG22zj.js`；部署後公開 smoke 及實際 reload 驗證結果另記於 V3.11.40 發布紀錄。
- Android Standalone PWA 實機驗收（2026-12-27，使用者回報）：重新啟動後仍遇到白畫面時，刪除舊分頁，再由瀏覽器重新開啟新分頁；新版完成自動安裝更新後，白畫面已排除，PWA 可正常載入。Android Standalone PWA 重新啟動／更新後白畫面驗收 PASS。此為使用者實際操作結果，不補造未提供的裝置型號、OS 版本或截圖。
- 狀態：**V3.11.40 程式修正、自動化測試、Android Standalone PWA 重新啟動及自動更新實機驗收均 PASS；白畫面問題結案。**

## 尚未結案／待正式驗證

### BUG044：四國既有旅程封面照片無法保存

- 發現日期：2026-12-17。
- 問題：既有旅程「四國沿海秘境滑雪初體驗」選取新封面後，Storage 上傳成功但旅程資料保存失敗；資料庫封面欄位仍為 null。
- 已確認根因：metadata-only CAS 讀取／序列化 Cloud Trip snapshot 時，`removeExpiredTravelEstimates()` 會清理已過期交通估算或正規化每日卡片資料，間接改寫 `daysData`。前端正確判斷 `daysDataChanged=false` 並走 metadata-only，但 CAS payload 最終仍帶入被 sanitizer 改動的 daysData；正式 DB Trigger `private.tc_guard_itinerary_days_write()` 因非 Save RPC 寫入 daysData，回報 SQLSTATE `42501`／`ADR001_DAYS_DATA_SAVE_RPC_REQUIRED`，導致 HTTP 403。
- 直接證據：2026-12-17 17:23 UTC 診斷 JSON 記錄 `path=metadata_only`、`daysDataChanged=false`、metadata CAS `db_42501`；同一時間正式 Gateway Logs 記錄 PATCH `/rest/v1/trips` HTTP 403；PostgreSQL Logs 指向 `private.tc_guard_itinerary_days_write()` 並回報 `ADR001_DAYS_DATA_SAVE_RPC_REQUIRED`。正式 Storage 已有新上傳 WebP，但正式 `content.tripCoverPhoto` 仍為 null。
- 已完成修正：metadata-only CAS 直接讀取並保留未經 sanitizer 處理的最新 DB 原始 `content.daysData`；保留原有 updated_at CAS 與 ADR-001 Trigger。封面保存失敗補償先回讀雲端 Trip，只有新 path 未被引用時才呼叫既有 ADR-007 cleanup intent／Storage API。
- 本機驗證：metadata raw snapshot regression 已先 RED 重現舊錯誤，再 GREEN 通過；Trip cover lifecycle regression、ADR-001 S3 app integration、V3.9.8 version recovery、ESLint 及完整 production build 均 PASS。
- 狀態：**本機程式修正與驗證完成，已隨 V3.11.36 DEBUG 正式部署；四國旅程的正式端到端保存／重新載入驗收仍待使用者操作，因此 BUG044 尚未結案。** 本次未修改正式 DB／Storage，亦未清理舊有孤兒 WebP。詳細證據、修改及唯一進度見《[118_V3.11.35_四國旅程封面保存失敗BUG調查與修正紀錄](118_V3.11.35_四國旅程封面保存失敗BUG調查與修正紀錄.md)》。

### BUG043：資料庫已刪除的旅程仍由瀏覽器本機快取顯示

- 發現日期：2026-12-17。
- 使用者回報：本機及正式資料庫刪除旅程後，資料庫已查不到該筆資料，但瀏覽器仍顯示舊旅程；再次操作時畫面顯示無法取得編輯權限。
- 本機直接證據：Trip ID `trip-f66985d6-0c17-476b-94a7-77678332957e`（`ADR 003 B:本機 DB smoke TEST`）在 `public.trips` 為 0 rows；永久 tombstone 存在，deletion_revision=3317；零圖片 deletion task 已 completed。瀏覽器 `http://localhost:5173` 的 `localStorage.travel_companion_custom_trips` 仍保留同一筆 Trip，當時 `travel_companion_trip_cache_state.lastDeletionRevision=3316`。
- 復現／恢復驗證：同一瀏覽器重新載入後，tombstone reconciliation 將快取 revision 更新為 3317、刪除該筆 localStorage Trip；側邊欄不再顯示 smoke Trip，改選有效旅程，畫面顯示超級管理員可編輯。這證明資料庫刪除成功，舊畫面來自客戶端殘留狀態，而非資料庫仍有該 Trip。
- 修正內容：
  1. `getTripMetas` 在在線且呼叫端未提供已讀 tombstone 清單時，會與清單讀取並行查詢永久 tombstones；一般 Cloud rows、localStorage records 與非保護 seed metadata 均依 tombstone 排除，既有 protected static seed 保護不變。即使 Cloud 清單為空，也會將排除後的本機 records 寫回 localStorage。
  2. 初始 Cloud reconciliation 失敗而回退本機快取時，若瀏覽器仍在線，會獨立讀取 tombstones，使用 `decideTripReconciliation` 清理已刪除 Trip 及其本機資料，再載入剩餘清單。若 tombstone 查詢也失敗，保留未能確認狀態的本機資料，不以 Cloud list 缺席推定刪除；離線冷啟動仍優先直接讀本機資料。
  3. 遠端資料版本 Broadcast channel 成功訂閱時，立即補做一次 reconciliation，避免頁面啟動與 Realtime 訂閱建立之間發生刪除事件而漏接。
  4. 清單刷新若改選其他 Trip，先失效舊的 workspace／detail 非同步回應並清空舊 currentTrip 與編輯權限狀態，避免畫面短暫沿用已刪除旅程內容。
- 錯誤辨識：對不存在 Trip 查詢 edit lease 所得的 `ADR001_TRIP_NOT_FOUND` 表示 Trip row 不存在，不是使用者帳號真的失去 Super Admin 權限。零圖片數量不是刪除失敗原因；本次 DB tombstone 與 completed task 已證明刪除完成。
- 回歸驗證：`npm run verify:trip-lifecycle` PASS（含 tombstone fallback 決策、local-only 保留及清單排除）；`npm run verify:v364-trip-data-revision` PASS（含 Realtime 訂閱後補同步）；`node scripts/verify-v3923-state-resilience.mjs` PASS；`npm run build` PASS（全套既有 regression、TypeScript、Vite production build、PWA 與 postbuild security checks）；`npx tsc -p tsconfig.app.json --noEmit` PASS；本次修改檔案 ESLint PASS。瀏覽器本機驗證：人工放入一筆指向既有永久 tombstone 的 stale localStorage fixture，切換旅程觸發一般清單刷新後，該 fixture 已從 localStorage 移除，其他本機旅程仍保留，畫面正常切換且顯示 Super Admin 可編輯。
- 驗收補充（2026-12-17）：使用者已回報 BUG043 手機實機測試通過，並確認本次手機驗收涵蓋旅程封面預覽、景點卡片圖片預覽框尺寸及自行上傳照片顯示，三項均 **PASS**。本紀錄不補造未提供的裝置型號、OS 版本、測試步驟或截圖；未直接讀取正式瀏覽器 localStorage 作為內部診斷證據。`scripts/verify-v381-supabase-deletion.mjs` 仍因需要獨立 V3.8.1 Supabase service-role 測試憑證而未執行，這不推翻使用者已完成的手機功能驗收。
- 範圍：未修改資料庫 schema／migration、未寫入正式資料、未操作正式 Supabase／Secrets、未部署 Edge Function。前端已隨 V3.11.34 正式發布；source commit `e8ffed1756c9e3258d7106d4a7341c34ab8f28dd`、annotated tag `v3.11.34`、GitHub Pages artifact commit `74096a787a63d416e93faf5d1f2125c7de8c31e3`。公開 metadata `3.11.34` 及首頁／Service Worker／manifest HTTP smoke 均通過。
- 狀態：**程式修正與回歸驗證完成，已隨 V3.11.34 正式發布；使用者已確認本次手機實機驗收 PASS。未執行正式資料庫破壞性刪除操作，亦未以內部工具直接讀取正式瀏覽器 localStorage；兩者不作為否定已完成手機功能驗收的理由。**

### BUG040：手機版切換旅程時側邊欄延遲收合

- 發現日期：2026-12-17。
- 使用者回報：手機版從側邊欄選取另一個旅程後，側邊欄會卡住約 1～5 秒才完成切換；桌面版選取旅程後通常 1 秒內便開始收合並進入新旅程。
- 影響：旅程切換操作在手機上有明顯等待感；目前沒有資料遺失或切換失敗回報。
- 已確認的程式時序：`src/App.tsx` 的 `onTripSelect` 先呼叫 `refreshTripOptionsAndSelect(tripId)`，待 Promise 完成、同步套用旅程預設值後，才呼叫 `setIsMenuOpen(false)`；因此側邊欄收合動畫並非選取事件發生時立即開始。
- 已確認的等待工作：`src/hooks/useTripWorkspace.ts` 的 `refreshTripOptionsAndSelect` 先 await 單筆 `getCloudTripRecord`，再 await `getTripMetas`。前者會查詢指定 Trip，登入 session 存在時另執行 participant email map RPC；後者會讀取 `trips/list.json`、並行補取 static seed detail，之後再讀取整份 Cloud Trips 清單。
- 潛在放大因素：`getCloudTripRecords` 將每筆 Cloud Trip 都交由 `hydratePrivateParticipantEmails`；該 helper 會逐筆讀取 session，存在 session 時逐筆呼叫 `tc_read_trip_participant_email_map`。因此整份清單 hydration 可能增加等待時間；這與既有 Workspace caller／hydration 調查方向有交集，暫不將其擴大解讀為資料庫連線池耗盡。
- 動畫證據：`src/components/layout/AppSidebar.tsx` 側邊欄以 Tailwind `duration-300` 執行 300 ms transform transition；此動畫只在父層將 `isMenuOpen` 設為 false 後才啟動。
- 根因狀態：已確認「側邊欄收合被兩段非同步清單讀取完成條件阻擋」的程式因果；尚未取得手機／桌面相同操作的分段耗時或 Network trace，故不能量化各請求耗時，也不能排除手機端主執行緒／渲染延遲。1～5 秒的實際時間分布仍待量測。
- 範圍：本次僅唯讀檢查原始碼與記錄使用者回報；未修改程式、未執行測試、未操作 DB／Secrets／Edge Function、未部署，未操作 Git commit／push。
- 下一步：沿用本次證據，若要確認手機實際耗時，需取得同一操作的分段時間（點選、單筆 Trip 確認、Trip list refresh、側邊欄收合開始、收合動畫結束）及瀏覽器 Network／Performance trace；在確認前不實作修正。
- 狀態：**已定位明確的等待時序；手機端具體耗時根因尚未完全確認，待補實測證據。**

### BUG039：程式修正已隨 V3.11.14 部署；正式請求層效益待觀察

- 發現日期：2026-11-30。
- 問題：ItineraryPage unmount/remount 後，即使相同 Weather target 已有一般 fresh localStorage cache，Weather Effect 仍再次呼叫 Supabase Edge Function `weather-forecast`。
- 根因機制：ItineraryPage 已讀取並顯示符合卡片目標的 LocalStorage 快取，仍呼叫 `requestTripWeather()`；service 的 in-flight Map 只合併進行中請求，完成後即移除，且一般 fresh／stale 成功快取不會在 Edge invoke 前形成短路判斷。
- 重現證據：隔離 Vite SSR characterization 第一次 request 回傳 fresh 並寫入 localStorage 後，相同 target 第二次仍 invoke；實際 2 次，目標預期 1 次。後續已建立持續性 regression，並完成本機 APP → Edge → DB correlation integration acceptance。
- 已確認影響：每次一般授權 `weather-forecast` invoke 都會執行一次 `trips SELECT`，因此重複 invoke 增加 Trips DB read。是否進一步觸發 Open-Meteo，仍由遠端快取／Lease／refresh eligibility 決定，不能直接推定。
- 分類：非功能性重複請求／資源使用缺陷；目前沒有天氣資料錯誤或資料遺失證據。嚴重度尚未正式分級，P2 僅為候選。
- Route 排除：同輪 remount trace 未出現 `route_edge_request_started`；已保存路線估算由本機 `getSavedTravelEstimate()` 驗證，未發現 remount 自動呼叫 Route Edge 的證據。
- 架構邊界（2026-11-30）：沿用既有 LocalStorage、Weather service、後端 Daily／Interval cache、Lease 與 Cron；不新增索引表、第二套快取管理或 DB Cron，不改後端 schema／RPC、Edge eligibility 或 provider refresh policy。
- 修正結果：成功且目標相符的 LocalStorage 快取在 6 小時重用窗口內直接重用；waiting／unavailable 保留舊天氣並設 `refresh_retry_required`；目標變更或超出重用窗口重新進入 Edge 判斷。既有 Daily／Interval cache、Lease、provider refresh policy 與資料契約不變。
- 後續步驟：V3.11.14 已部署。若正式 Android PWA 仍觀察到成功快取重複 invoke，使用同一操作的前端 correlation events 與 Edge logs 核對前端 Edge invoke、Edge 後端 cache／Lease 及 Open-Meteo provider dispatch；目前沒有新異常樣本時不擴大調查。
- 狀態：**程式修正、持續性 regression、本機 APP → Edge → DB integration acceptance 均 PASS；已隨 V3.11.14 正式部署，`weather-forecast` Edge Function ACTIVE v17。正式 Android PWA 請求層效益尚無新合資格樣本，未宣稱正式流量／費用已量化下降。**完整證據與剩餘觀察條件見《[117_Weather_Fresh_Cache_Remount_重複請求BUG調查紀錄](117_Weather_Fresh_Cache_Remount_重複請求BUG調查紀錄.md)》。

## 已修正並發布（V3.11.34）

### BUG041：自行上傳照片無法顯示於景點卡片

- 發現日期：2026-12-17。
- 問題：Commons 景點照片可顯示，但使用者自行上傳的照片無法正常顯示於景點卡片。
- 根因：景點卡片照片誤用旅程封面照片處理規格（9:19.5／540×1170）；後續景點照片 640px 驗證／清理流程無法保留該格式的圖片資料，造成照片無法顯示，並可能留下未被旅程 JSON 引用的 Storage 物件。
- 修正方向：分離景點照片與旅程封面的圖片處理及資料驗證；景點照片依其既有 640×640 規格處理，不再套用封面 9:19.5 規格。
- 使用者驗收回報（2026-12-17）：**PASS**，自行上傳的照片已可顯示於景點卡片。
- Storage 殘留驗證（2026-12-17）：本輪本機 TEST 旅程的景點照片替換／移除清理 intent 均為 `completed`，對應 Storage object 已不存在；本輪 TEST trip scope 無未清理殘留。本機 2026-12-14 兩個歷史 orphan objects 已依 ADR-007 §11 清除並複核為 0；正式環境另有 10 筆未引用 objects，詳見 ADR-007 §12，未擅自刪除。
- 狀態：**修正已隨 V3.11.34 正式發布；自行上傳照片顯示及本輪 TEST 圖片清理驗收 PASS。正式環境另盤點出 10 筆未被現行資料引用的 Storage objects（8 筆 itinerary-covers、2 筆 expense-attachments），尚未刪除，詳見 ADR-007 §12。**

### BUG042：景點照片裁切預覽誤用旅程封面比例

- 發現日期：2026-12-17。
- 問題：景點照片裁切預覽誤用旅程封面 9:19.5 比例，造成景點照片與旅程封面的裁切規格混用。
- 修正：景點照片使用獨立的正方形 640×640 裁切流程，不再共用旅程封面 9:19.5 裁切編輯器。
- 使用者驗收回報（2026-12-17）：**PASS**，景點照片預覽框尺寸／裁切顯示已通過手機實機驗收。
- 狀態：**修正已隨 V3.11.34 正式發布；使用者已確認景點照片裁切修復。**

## 已修正但尚未發布

### BUG038：TRIP 清單讀取轉換失敗，導致本機旅程清單縮減

- 發現日期：2026-11-12。
- 使用者回報：離線問題已解決，但 Excel 匯入後讀取 TRIP 仍失敗；原本可見的多筆旅程一度只剩一筆。
- 根因：6/7 筆 cloud Trip 的 `content.daysData` 含合法 `mode: "guided"` metadata。`sanitizeItineraryCoverPhotos` 與 `removeExpiredTravelEstimates` 遍歷所有 `daysData` 值並直接呼叫 `.map()`，遇到 metadata 字串即拋出 `TypeError: items.map is not a function`，令 strict Trip list 整批轉換失敗。soft-failure 隨後回傳空清單。
- 次級資料保護問題：reconciliation 曾將某次 cloud list 缺席直接當作撤權依據，導致本機既有 Trip cache 被清理。清單查詢失敗／不完整並不等於永久刪除或撤權。
- 修正：兩個 sanitizer 限定只處理 `content.days` 宣告且確實為 array 的每日欄位；其他 metadata 原樣保留，缺少 `days` 的 legacy record safe no-op。`isTripContent()` 改為檢查宣告日數對應的每日陣列，不再要求 `daysData` 所有 values 都是 array。reconciliation 改為只有明確 permanent tombstone 或既有明確 pending cleanup IDs 才可清除整筆 local Trip。
- 資料／UI 恢復：Local Supabase RLS 仍可見 7 筆，participant Email map RPC 7/7 成功；修正後 strict cloud list 回傳 7 筆，Trip metas 共 8 個選項（另含 1 筆 static seed），本機 cache 由 1 筆恢復為 7 筆。瀏覽器重新載入後選單顯示 8 個項目，Test TRIP D1–D3 正常顯示。未刪除或新增 local DB rows，未清空 localStorage，未新增第三筆同名 Test TRIP。
- 回歸驗證：`npm run verify:trip-lifecycle`、`node scripts/verify-v3926-access-revocation.mjs`、`npm run verify:trip-excel-rpc`、`npm run verify:trip-excel-import`、`npm run test:trip-excel-create-service`、`npm run verify:itinerary-travel`、`npm run verify:v390-place-photos`、`npx tsc -p tsconfig.app.json --noEmit`、完整 `npm run build` 均通過。
- 範圍：保留同一工作樹中先前 Excel 建立及離線恢復相關變更；未操作正式 Supabase DB／Migration／Secrets，未 commit、push 或部署。
- 狀態：**本機修正、資料恢復及自動化驗證完成；尚未發布。** 詳細根因、檔案範圍與驗證清單見《[107_TRIP清單讀取失敗與資料保護修復紀錄](107_TRIP清單讀取失敗與資料保護修復紀錄.md)》。

### BUG032：離線前未開啟 Trip 時照片未預載

- 問題：Android PWA 在線時若沒有逐一點開各 Trip／行程卡片，切換離線後仍可看到文字內容，但該 Trip 的照片不會出現。
- 實機觀察：2026-09-26 驗證離線冷啟動時確認，照片必須先進入該 Trip 觸發載入後才會進入可離線使用狀態。
- 影響：目前「離線可用」實際只保證已載入過的文字／照片資源；使用者若未預先開啟每個 Trip，離線時內容不完整。
- 狀態：待釐清目前照片快取策略與預載範圍，再決定修正方式；Android 實機已穩定重現。

### BUG033：個人帳本顯示共用帳本代記文案

- 問題：沒有共用帳本權限的使用者進入個人帳本時，仍會看到「已依登入 Email 預設，可代其他成員記帳」。
- 預期：此文案只應在具有共用帳本／代其他成員記帳能力的情境出現；個人帳本作業不應顯示。
- 狀態：待修正顯示條件並回歸個人帳本與共用帳本兩種權限情境。

### BUG012：多人帳本 Realtime 即時同步未生效

- 問題：A、B 兩個設備同時停留在同一 Trip 帳本頁時，A 新增或刪除帳目後，B 不會透過 Realtime 立即看到變動。
- 實機觀察：2026-09-26 Android／跨裝置回歸確認新增與刪除皆可重現；既有 30 秒輪詢備援正常，B 最遲可在約 30 秒內自動取得變動，不需要切換功能頁面。
- 影響：資料最終會同步，沒有確認到資料遺失；問題限縮為 Realtime 即時更新路徑未生效，造成多人同時記帳時畫面延遲。
- 狀態：待重新檢查 Realtime subscription 生命週期、事件過濾與收到事件後的帳本 state 刷新；30 秒輪詢備援維持現況，不視為故障。

### BUG034：V3.10.8 發布紀錄混入 V3.10.9 內容

- 回歸測試（2026-10-30，HOWARD-NEWPC／Travel-Companion `develop`）：確認 V3.10.8 與 V3.10.9 分別保留於 `docs/101_V3.10.8_正式發布紀錄.md`、`docs/102_V3.10.9_正式發布紀錄.md`，`docs/101` 的交叉參照指向獨立 V3.10.9 紀錄；`npm run verify:release-history` 通過，`npm run verify:docs-links` 通過（121 份 Markdown、245 個本地目標）。本次未改寫版本歷史、未執行 Git commit/push 或發布操作。判定：文件邊界與連結回歸通過。
- 問題：`docs/101_V3.10.8_正式發布紀錄.md` 的主體標題／初始發布範圍屬於 V3.10.8，但文件後段另加入 V3.10.9 修正發布紀錄，包含 V3.10.9 的 Git 提交、部署 workflow、公開版本 metadata 與驗收狀態，導致單一版本文件的名稱與內容不一致。
- 證據：唯讀檢查 `main` 與 `develop` 的同名文件均確認存在此混入；GitHub commit `c7652a7`／完整 SHA `c7652a782d9696b3f5857b51b16641f4d7de7a21` 的標題為「發布 V3.10.9 天氣歷史快取提示修正」，而 `f9a3b51594fe6240c84afe9030d2cfd6ce3075eb` 的提交訊息為「更新 V3.10.9 正式部署與驗收紀錄」。
- 影響：查閱者可能將不同版本的原始程式、部署範圍、Edge Function 版本及驗收結論錯誤地歸屬至 V3.10.8，降低發布追溯的可靠性。
- 根因判定：已確認為發布文件版本邊界與內容歸檔未維持一致；具體是哪次編輯將 V3.10.9 內容追加至 V3.10.8 檔案，仍需進一步檢查文件歷史才能判定。
- 建議處理：分離 V3.10.8 與 V3.10.9 的版本專屬內容，依 Git 提交、部署及驗收證據將 V3.10.9 紀錄歸入正確的專屬文件，並檢查相關文件連結；保留原始證據，不改寫歷史部署事實。
- 處理結果（本次 HOWARD-NEWPC 文件整理）：已將 V3.10.9 的獨立發布紀錄整理至 `docs/102_V3.10.9_正式發布紀錄.md`，並從 `docs/101_V3.10.8_正式發布紀錄.md` 移除 V3.10.9 發布段落；`docs/README.md` 已更新為兩份獨立入口。原有發布日期、commit、workflow、公開 smoke、安全範圍與待驗收界線保留於 V3.10.9 專屬文件，尚待文件連結驗證。
- 驗證結果：`npm run verify:docs-links` 通過（120 份 Markdown、244 個本地目標）；本次文件拆分已完成，完整建置與本次變更的整體回歸均通過。
- 狀態：版本專屬發布紀錄已分離；歷史證據保留於 V3.10.9 專屬文件。

### BUG035：天氣卡片過期且無可用快取時未自動取消顯示天氣

- 回歸測試（2026-10-30，HOWARD-NEWPC／本機隔離驗證）：`npm run verify:v3101-weather-forecast` 通過，涵蓋 `ineligible` 回應、仍有快取時保留顯示、請求輸入一致性與 `showWeather: false` 經既有 `onSaveTripDetail` 儲存路徑的靜態契約；`npm run test:weather-timezone-eligibility` 通過，涵蓋目的地時區資格；完整 `npm run build` 通過（含 TypeScript 與現有回歸）。本次未啟動 Vite／瀏覽器 UI、未建立或改寫 Trip fixture、未連接正式天氣 API，因此跨裝置與真實行程 E2E 仍待補驗。判定：本機自動化回歸通過，UI／跨裝置與正式環境未驗證。
- 問題：行程卡片已超過目的地當地預報資格時間，且沒有可用的快取天氣資料時，畫面仍保留天氣欄位／三個點狀態提示，而不是自動取消「顯示天氣」勾選並隱藏整個天氣欄位。
- 預期：只有同時符合「卡片已過期」及「沒有可用天氣快取」才自動將該卡片 `showWeather` 設為 `false`；卡片尚未過期時仍走既有天氣載入流程。若有可顯示的歷史天氣資料，不得只因停止更新而自動取消勾選。日期、到達時間或地點變更後，應重新評估資格；不應自行重新勾選。
- 程式證據：`src/components/ItineraryPage.tsx` 天氣載入 effect（約第 450–480 行）會依 `showWeather === true` 建立啟用卡片，讀取瀏覽器天氣快取，並將無快取卡片進入等待／請求流程；目前此流程沒有將 `showWeather` 自動設為 `false`。行程卡片渲染區約第 2446 行只以 `event.showWeather === true` 決定天氣欄位是否顯示。
- 遠端唯讀證據：正式 Supabase 中，針對出發日 2026-10-24 的行程，以台灣當地日期／到達時間判斷，查得 16 張已勾選天氣的卡片其日期或到達時間已過；其中 12 張找不到相符的 `weather_daily_forecasts` 遠端快取紀錄。這只能證明遠端缺少相符紀錄，不能證明其瀏覽器 `localStorage` 也沒有可用快取。
- 影響：已過期且無可用快取的卡片仍會保留天氣欄位，重新開啟行程時也可能再次進入天氣請求流程；與使用者已確認的預期不符。
- 建議處理：在不直接於載入 effect 中任意改寫行程快照的前提下，設計可去重且符合既有 Trip 儲存／版本檢查流程的狀態轉換；先以目的地時區判定日期／到達時間，再確認沒有有效本機或遠端快取，才把 `showWeather` 設為 `false` 並透過既有儲存／同步路徑保存。需避免兩台裝置同時寫入時覆蓋其他行程修改、重複保存或形成同步循環。
- 本次修正：天氣回應只有在後端明確回報 `ineligible`、合併後本機快取沒有可用天氣與 `fetched_at`，且卡片 ID、地點、目的地日期與到達時間仍與請求一致時，才將該卡片 `showWeather` 設為 `false`。不符合條件的錯誤、等待或仍有歷史天氣資料情況不會自動取消勾選。
- 持久化與競態保護：使用既有 `onSaveTripDetail` 路徑，沿用上層遠端變更檢查及 `saveCurrentTripDetail` 版本衝突保護；使用最新 Trip 快照合併 `daysData`，不以舊快照覆蓋其他欄位。日期／地點／到達時間已變更或元件請求已取消時，不套用舊回應。離線或沒有編輯權限時不寫入。
- 本機驗證：`npm run verify:v3101-weather-forecast`、指定檔案 ESLint、`git diff --check` 與完整 `npm run build` 均通過；build 包含現有回歸、目的地時區資格測試、TypeScript、production build 及 browser-security。尚未執行正式資料庫操作、跨裝置實機或正式網站端到端驗收。
- 狀態：已完成實作與本機自動化驗證；待依既有流程進行跨裝置／正式版驗收，不在本台電腦操作 Supabase 部署或資料庫重建。

### BUG036：天氣文案未完全遵循定稿與仍出現舊訊息

- 驗收結案（2026-11-02）：Product Owner 確認正式環境 API／UI 已通過驗收，定稿 W15「目前為長期預報，請於出發前再次確認天氣」及舊訊息移除均符合預期；BUG036 正式解除。此結案以 Product Owner 的正式驗收確認為依據。既有資料未另保存本次 API response、正式函式 SHA 或驗收截圖，因此不補寫未取得的技術細節。


- 本機回歸測試（2026-10-30，HOWARD-NEWPC／隔離驗證）：`npm run verify:v3101-weather-forecast`、`npm run build` 中的 `verify:weather-forecast-bundle` 與 Deno `deno check supabase/functions/weather-forecast/index.ts` 均通過；確認 W15 定稿文案存在，兩句舊文案不再由對應本機程式／bundle 產生。此段僅記錄當時本機驗證範圍；正式環境驗收狀態以後續 2026-11-02 結案紀錄為準。
- 問題：正式畫面出現使用者已要求移除的「目前不更新天氣；顯示上次成功取得的資料」；另外，定稿 W15「目前為長期預報，請於出發前再次確認天氣」與前端實際顯示的「長期預報，仍可能變動」不一致。
- 定稿依據：`docs/95_天氣文案校稿與逐項確認紀錄.md` 的 W01–W23 為文案索引；W15 已定稿為「目前為長期預報，請於出發前再次確認天氣」。需遵守文案適用狀態，不得只因文字曾在舊版本出現就沿用。
- 前端證據：`src/components/ItineraryPage.tsx` 約第 2455–2472 行，`statusMessage` 預設取自 `weather.message`，再依狀態覆蓋訊息；若後端回傳不在前端覆蓋條件中的舊 `message`，前端會保留並顯示它。約第 2503 行仍直接渲染「長期預報，仍可能變動」，與 W15 定稿不一致。
- 後端證據（已完成正式部署原始碼比對）：正式 Supabase `weather-forecast` 為 ACTIVE version 14，部署原始碼 SHA-256 為 `d5b7a0115bc69ff0cd2435809a597c880baac172970ab6f983965e238b3fc684`。直接讀取正式 Edge Function 原始碼，確認其回應分支仍是 `eligibilityBlocksRefresh ? (isStale ? 歷史資料文案 : 「目前不更新天氣；顯示上次成功取得的資料」)`。但 `develop` 在 commit `2a88b8a6d00b8b5aa6a117aa8801565dddbfd4d3`（2026-10-21 22:43 +08:00）已將判斷改為 `cachedEligibility === "date_passed" || cachedEligibility === "arrival_passed"` 才回傳歷史資料文案，其他資格阻擋情境不再回傳這句舊訊息。正式部署原始碼仍保留舊判斷，與 Git 已修正版本不一致，直接證實正式 Edge Function 未包含該次修正。正式部署的 `updated_at` 為 Unix 毫秒 `1792574588722`（2026-10-21），晚於該修正提交時間，但部署內容仍舊，顯示更新時間不能當作程式內容已同步的證據。
- 精確觸發條件：正式部署舊分支在 `eligibilityBlocksRefresh` 為真、快取仍可用（`stillUsable` 為真）、且 `isStale` 為假時，會把舊訊息放進 response `message`。其中 `cachedEligibility` 可能是 `long_range` 等非 `date_passed`／`arrival_passed` 的資格阻擋狀態；因此只要仍有未超過 24 小時的可用預報快取，就會走到這句已撤回文案。這是從正式部署函式實際原始碼確認的可達路徑，不是僅由本機原始碼推測。
- 前端證據：`src/components/ItineraryPage.tsx` 約第 2455–2472 行，`statusMessage` 預設取自 `weather.message`，只有特定狀態條件才覆蓋；因此正式 Edge Function 回傳上述 `message` 時，前端會保留並顯示它。前端本身目前未發現另一個直接產生完全相同舊句子的程式分支。
- 發布流程證據：`docs/101_V3.10.8_正式發布紀錄.md` 的 V3.10.9 發布段落明確記載本次「只發布前端及版本 metadata；未執行正式 Supabase migration，未部署 Edge Function，未修改 Secrets」。同文件也記載 V3.10.9 的 W09 修正已修改後端 `weather-forecast/index.ts`，但正式部署仍沿用 V3.10.8 的 Edge Function version 14。GitHub Pages workflow `39626511840` 成功，只能證明前端網站資產發布成功，不能代表 Supabase Edge Function 已更新。
- 根因判定（確定）：**V3.10.9 修正了 Git 中的 Edge Function 原始碼，但發布流程只部署 GitHub Pages 前端，明確沒有部署正式 Edge Function**。因此正式 Supabase 持續執行 V3.10.8 的 version 14，仍可回傳已廢棄文案；前端則把後端 `message` 作為預設顯示內容，將該舊回應呈現在畫面上。正式部署原始碼與 Git 修正內容的直接比對，以及 V3.10.9 發布紀錄對「未部署 Edge Function」的明確記載，兩者共同確定根因。日誌未保存 response body，因此無法事後證明截圖那次 HTTP 回應的每個欄位；但發布遺漏、正式服務可達的舊文案分支、前端顯示路徑均已有直接證據，根因判斷不依賴推測 localStorage 或瀏覽器快取。
- 影響：使用者可能看到已撤回或未依定稿呈現的文案，並誤判預報資料狀態。
- 建議處理：以 W01–W23 作為唯一文案來源，釐清每個後端狀態到文案的映射；移除已撤回訊息的可達分支，校正 W15 前端文字；加入靜態檢查／契約測試，避免舊文案重新進入程式與正式 bundle。部署後以指定卡片情境檢查實際回應與 UI。
- 電腦限制變更（2026-10-30）：Product Owner 明確解除原先僅允許在 `TPEPC-TM7503-01` 實作的限制，理由是兩台電腦的工作目錄均為乾淨狀態；因此可在目前的 `HOWARD-NEWPC` 實作，不再因主機名稱阻擋本地程式修改。此變更只解除 BUG036 的實作主機限制，不代表正式環境部署已獲授權。
- 執行順序與交接：先確認本機與 `origin/develop` 同步，再完成 BUG034、BUG035、BUG036、BUG037 的相關回歸測試。程式修正與本機驗證完成後，仍須依正式發布流程，分別核對 GitHub Pages 與正式 `weather-forecast` Edge Function；正式部署原始碼／版本必須與 Git 修正一致，並以實際 API response 和正式 UI 驗證。GitHub Pages 成功不代表 Edge Function 已更新。
- 歷史狀態修正（2026-10-31）：當時僅確認 Git commit `9a08bd9` 已納入 V3.10.10，發布文件記載 `weather-forecast` 部署至 ACTIVE version 15；因缺少 SHA／API 證據，當時保留正式驗收待確認。此為 2026-10-31 當時狀態，已由 2026-11-02 Product Owner 正式 API／UI 驗收結案更新，不再是目前待辦。

### BUG037：長期預報的天氣欄位底色不符合已定案規則

- 驗收結案（2026-11-02）：Product Owner 確認修正已部署，並已通過 Android 手機實機驗收；外層天氣欄位淺藍、三點展開的額外狀態訊息淺綠，符合已定案規則。BUG037 正式解除。此結案以 Product Owner 的部署及 Android 實機驗收確認為依據；目前文件未另保存部署 commit／版本及實機截圖，不補寫未取得的技術細節。


- 問題：長期預報整個天氣欄位使用淺綠底色；需求是所有天氣預報欄位統一淺藍底色，只有點擊三個點後展開的額外狀態訊息使用淺綠底色。
- 前端證據：`src/components/ItineraryPage.tsx` 約第 2447 行的外層天氣容器，會在 `long_range` 或 `isLongRangeForecast(...)` 成立時套用 `border-emerald-100 bg-emerald-50`；約第 2489 行的三點展開訊息本身另有獨立 `border-emerald-100 bg-emerald-50`。因此目前長期預報的綠底是外層容器明確套用的條件結果，不是三點訊息樣式向外繼承。
- 需求：所有具有天氣預報資料的天氣欄位均用淺藍底色；三點展開的額外狀態訊息維持淺綠底色。若歷史資料另有已定案的特殊樣式，需按文案與視覺規格獨立處理，不得將長期預報判斷套用到外層底色。
- 影響：預報類別意外改變整個欄位的視覺語意，且與使用者明確要求不符。
- 建議處理：將外層容器底色規則與三點展開訊息分離；外層天氣預報容器固定淺藍，展開訊息固定淺綠。長期預報提醒文字也應同步核對 BUG036 的 W15 定稿。
- 本次修正：天氣欄位外層容器固定使用 `border-sky-100 bg-sky-50 text-slate-700`；移除長期預報／歷史快取狀態對外層底色的切換條件。三點展開的額外狀態訊息維持獨立淺綠底色，不改變其他文案或 BUG036 範圍。
- 本機驗證：`npm run verify:v3101-weather-forecast` 已通過，並以完整 `npm run build` 通過專項與既有回歸、目的地時區資格測試、TypeScript、production build 及 browser-security。
- 正式驗收結案（2026-11-02）：Product Owner 確認修正已部署，且 Android 手機實機驗收通過。此為正式部署／裝置驗收的最終狀態；先前「未部署、待補驗」僅代表當時本機驗證階段，已由本次結案更新。

## 已解除／不再列入待驗

### BUG007：帳本排序方式

- 解除日期：2026-10-30。
- 解除原因：重新檢查 `src/components/expense/ExpenseScreen.tsx` 與 `src/hooks/useExpenseBook.ts` 後，確認目前帳本已採記帳日期分頁，依記帳日期由新到舊排列；同一日期內再依建立時間由新到舊排列。新增記帳可自行選擇日期，沒有強制依建立時間輸入的限制。原 BUG007 所述「最新資料顯示於最下方」與現行實作不符，判定為先前已解除但文件未同步更新，不需要修改程式。
- 處理：自近期未修正清單及 TODO 移除 BUG007；完整歷史檔保留原始立案文字，供追溯。

### iOS 實機待驗管理決策：BUG003、BUG009、BUG010、BUG011、BUG015

- 決策日期：2026-10-30。
- 處理原則：上述功能已實作；因目前沒有 iOS 實體設備，過去保留的 iOS 待驗項目不再作為近期待辦或未結案 Bug。這不代表已取得 iOS 實機測試通過證據，也不宣稱 iOS 已驗證。
- 後續處理：若實際使用者回報 iOS 問題，依具體裝置、iOS／Safari 版本、操作步驟及錯誤證據重新立案，評估影響與修正範圍；不沿用舊的「無設備待驗」項目持續追蹤。
- BUG003：保留歷史上已實作的新增／編輯帳目拍照與相簿入口；未來有具體 iOS 回報再調查。
- BUG009：保留歷史上已實作的 iOS Safari「分享 → 加入主畫面」安裝引導；未來有具體 iOS 回報再調查。
- BUG010：保留歷史上已實作的 `upload_failed` 本機照片關聯恢復與重試處理；原始 iOS 上傳失敗根因沒有 iOS 實機證據，不再以待測方式追蹤，未來有具體回報再調查。
- BUG011：保留歷史上已實作的 Android 新增／編輯帳目拍照與相簿雙入口；2026-09-26 Android PWA 實機回歸已通過。原先僅剩 iOS 實機驗證，現不再因缺少設備列為待驗；未來有具體 iOS 回報再調查。
- BUG015：保留歷史上已實作的更新提示與 Service Worker 更新流程；未來有具體 iOS 回報再調查。

已完成驗證與舊修正紀錄移至《[archive/bug-history/03_Bug修正紀錄_完整歷史](archive/bug-history/03_Bug修正紀錄_完整歷史.md)》與版本更新紀錄保存。

## Bug 管理原則

- 新 Bug 先記錄問題、重現條件、影響、根因假設、修正與驗證結果。
- 已修正但仍有實機或風險補驗的項目，保留於本文件。
- 發布且驗證完整後，將詳細記錄搬入 `archive/bug-history/`，本文件不長期累積已結案流水帳。
- 歷史紀錄只搬檔、不刪除；本文件與《09_待辦事項_TODO》的未完成狀態必須一致。
