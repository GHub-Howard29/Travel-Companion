# BUG039：頁面重新掛載後 Weather fresh cache 仍重複呼叫 Edge Function

**發現日期：** 2026-11-30
**狀態：** 前端最小修正、持續性 regression 與本機 APP → Edge → DB integration acceptance 均 PASS；已隨 V3.11.14 部署，`weather-forecast` Edge Function ACTIVE v17；正式 Android PWA 請求層效益尚無新樣本，暫不結案
**關聯：** [ADR-002](decisions/active/ADR-002-card-save-screen-flicker.md)（母項架構邊界）；[ADR-002 新事件調查](decisions/active/ADR-002-V3.11.7-regression-investigation.md)；[2026-11-29 Weather cache 修正紀錄](decisions/active/ADR-002-2026-11-29-weather-cache-fix.md)
**本次明確邊界（2026-11-30）：** 沿用既有前端 LocalStorage 快取／Weather service 與後端天氣快取、Lease、Cron；不新增快取索引表、不另建快取管理系統／DB Cron，不改後端 schema、RPC、Edge eligibility 或既有 provider refresh policy。修正只針對現有前端快取讀取與 Edge invoke 判斷未銜接的缺口。
**唯一進度主檔：** 本文件。BUG039 的重現證據、實作步驟、測試結果與結案狀態只在本文件維護；ADR-002 僅提供索引連結，不複製進度。
**追蹤入口：** [BUG 修正紀錄](03_Bug修正紀錄.md)／[待辦事項](09_待辦事項_TODO.md)

## 1. 問題描述

頁面刷新或切換頁面造成 ItineraryPage unmount/remount 後，即使相同 Weather target 已有一般 fresh localStorage cache，重新掛載的 Weather Effect 仍會再次呼叫 Supabase Edge Function `weather-forecast`。

這是非功能性缺陷，主要表現為不必要的網路／資料庫讀取增加；目前沒有證據顯示它造成天氣資料錯誤或資料遺失。

## 2. 重現條件與證據

1. ItineraryPage 已針對目前啟用天氣卡片建立 Weather target signature；一般卡片資料變動不再單獨觸發 Weather Effect，但元件真正 unmount/remount 時 Effect 仍會執行。
2. `requestWeatherTargets()` 對相同目標的 in-flight request 有去重；已完成請求的結果不會形成跨 remount 的 completed-result suppression。一般 fresh／stale localStorage cache 亦不會阻止再次 `functions.invoke("weather-forecast")`。
3. 隔離 Vite SSR characterization：第一次 request 回傳 `fresh` 並寫入 localStorage 後，再對完全相同 target 呼叫第二次 request，實際 invoke 次數為 2；若預期 fresh cache 下第二次不再 invoke，該測試結果為 RED。這是一次性隔離實驗，尚未成為持久化 regression test。
4. `supabase/functions/weather-forecast/index.ts` 的一般授權請求每次 invoke 都會執行一次 `trips SELECT`；因此重複 invoke 可確認會增加 Trips DB read。
5. 是否進一步呼叫 Open-Meteo，仍取決於 Edge Function 端遠端快取、Lease 與 refresh eligibility；本缺陷不代表每次重複 invoke 都會觸發 provider HTTP request。
6. Interval 遠端快取的刷新判斷約為 6 小時；前端顯示用的 24 小時 fresh 判定不能直接當成 24 小時禁止請求的依據。

## 3. Route 排除結果

本次同一輪頁面重新掛載檢查中，Route 面板讀取已保存的 `travelToNext`，並由 `getSavedTravelEstimate()` 在本機檢查有效性；該函式本身不發出 Route API request。Android trace 未出現 `route_edge_request_started`，因此目前沒有證據顯示此 remount 會自動再次呼叫 Route Edge Function。

BUG039 僅追蹤 Weather 重複請求，不擴大到 Route 路徑閃跳或既有 Route 編輯保存問題。

## 4. 影響與分類

- **缺陷類型：** 重複請求／不必要的資源使用（非功能性 Bug）。
- **已確認影響：** 相同 target 在頁面 remount 後再次 invoke `weather-forecast`，且每次一般授權 invoke 都會增加一次 `trips SELECT`。
- **尚未確認：** 每次重複 invoke 是否會觸發 Open-Meteo、額外寫入快取或 Lease；不得由 Edge invoke 數量直接推定。
- **資料正確性：** 目前沒有證據顯示天氣資料錯誤或資料遺失。
- **嚴重度：** 尚未正式分級；先前討論的 P2 僅為候選，不視為已定案。

## 5. 與 2026-11-29 Weather cache 修正的界線

2026-11-29 修正已處理 terminal `refresh_stopped`、`long_range` 暫時快取及 Weather Effect dependency 放大問題，並通過當時的隔離測試與完整 production build。

BUG039 是不同的剩餘情境：一般 fresh localStorage cache 在頁面重新掛載後仍會再次 invoke。不得將 2026-11-29 已完成的修正誤判為未完成，也不得因 BUG039 尚未修正而重跑已通過的既有測試。2026-11-28 的 43 次 Save RPC 歷史事件已依使用者 2026-11-30 決定移出追查與阻塞；原始證據保留於 ADR-002 新事件調查紀錄供未來事件比對，不與 BUG039 合併。

## 6. 修正方向與明確邊界（Proposed，2026-11-30）

BUG039 不需要新增索引表，也不需要建立第二套快取管理系統。專案已具備：
- APP 端 LocalStorage 天氣顯示快取與 Weather service；
- 前端只合併 in-flight Promise 的請求協調；
- 後端 `weather_place_coordinates`、`weather_daily_forecasts`、`weather_interval_forecasts`；
- 後端 Lease、刷新資格及既有 Cron。

本次已確認的缺口是：ItineraryPage 已讀取並顯示符合目前卡片目標的 LocalStorage 快取，卻仍呼叫 `requestTripWeather()`；service 端 in-flight Map 在請求完成後移除，且一般成功的 fresh／stale 快取沒有在 invoke 前形成有效的短路判斷。

**修正責任限定在前端既有快取與請求流程的銜接。** 沿用現有儲存格式、快取資料及服務模組；不得新增天氣索引表、另一套 cache manager、新 DB Cron，亦不得更動後端 schema／RPC、Edge Function 資料驗證、provider refresh eligibility 或現有約 6 小時 Interval refresh policy。

前端顯示快取的 24 小時 freshness、後端允許使用資料的期限及 provider 刷新資格是不同概念，不能互相替代。BUG039 的 APP 重用窗口以既有 Weather 後端約 6 小時刷新判斷為上限：成功且目標完全相符的快取，最多在取得後 6 小時內由 APP 直接沿用；超過此窗口即重新交由 Edge 判斷是否需要刷新。不得把 24 小時 display-fresh TTL 當成 24 小時請求抑制期限，也不得把每次 Edge invoke 等同 Open-Meteo provider HTTP。

若上一次 refresh 回傳 `waiting`／`unavailable`，仍保留最後成功天氣資料供 UI 顯示，但必須留下 `refresh_retry_required` 標記；此標記存在時不得套用成功快取重用，重新掛載仍應允許重試。目標不相符、快取逾期、沒有成功 weather／fetched_at 也不得抑制請求。不得改動後端刷新政策。

## 7. 執行進度與剩餘驗收（2026-11-30）

### Step 1 — 持續性 RED regression（完成）

在既有 `scripts/test-weather-request-dedupe.mjs` 擴充，使用實際 `weatherForecastService`、Vite SSR module 與 synthetic Supabase invoke，不連接正式 Supabase／Open-Meteo。

- 初始 RED 已重現：第一次成功快取寫入後，相同 target 第二次仍 invoke，實際 2 次、預期 1 次。
- 已加入 GREEN 驗證：同目標成功快取 6 小時內 remount 不重複 invoke；地點變更立即 invoke；超過重用窗口重新 invoke；跨 Trip 不共用快取；混合批次只對缺少快取的目標 invoke。
- 已驗證 `waiting`／`unavailable` 保留舊成功天氣供 UI 顯示，同時以 `refresh_retry_required` 允許 remount 後重試。
- 原有 `long_range`、`refresh_stopped`、24／48 小時快取保留及失敗資料保留測試持續通過。

### Step 2 — 快取可用條件與失效邊界（完成）

既有後端 Daily／Interval 都有約 6 小時的刷新判斷。APP 只重用「同 Trip、同卡片、同 place/date/arrival/departure、具成功 weather/fetched_at」且未超過 6 小時的結果；超過窗口即重新呼叫 Edge，由後端決定是否刷新。24 小時 UI fresh 判定不作為請求抑制期限。失敗 refresh 設 `refresh_retry_required`，避免舊成功天氣遮蔽重試需求。

### Step 3 — 前端最小修正（完成）

只修改 `src/services/weatherForecastService.ts` 現有請求流程及 LocalStorage 結果標記；沒有新增索引表、cache manager、migration、RPC、Edge Function 或 DB Cron。既有 Edge eligibility 與 provider refresh policy 未更動。

### Step 4 — 自動化驗收（完成）

| 檢查 | 結果 |
|---|---|
| `npm run test:weather-request-dedupe`（含 BUG039 remount／失敗重試） | PASS |
| `npm run test:weather-timezone-eligibility` | PASS |
| `npm run verify:v3101-weather-forecast` | PASS |
| 受影響檔案 ESLint | PASS |
| `tsc -p tsconfig.app.json --noEmit` | PASS |
| 完整 `npm run build`（含 app/node TypeScript、production bundle、PWA、postbuild browser security／weather bundle） | PASS，exit code 0 |
| `npm run verify:docs-links` | PASS，171 份 Markdown／432 個本地連結 |
| `git diff --check` | PASS |

### 剩餘驗收

尚未取得正式環境請求層證據，因此目前只確認本機行為與建置驗證，不宣稱正式流量或費用已下降。後續若進行部署後觀察，須分別確認前端是否省略 Edge invoke、Edge 是否命中後端快取、以及是否實際呼叫 Open-Meteo；不得把 Edge invoke 次數直接等同 provider HTTP 次數。

本次未執行 commit、push、資料庫同步或部署。

## 8. 已完成檢查與驗證基線（2026-11-30）

| 檢查 | 結果 | 證據界線 |
|---|---|---|
| `npm run test:weather-request-dedupe` | PASS | 已擴充 BUG039 同目標 remount、超過重用窗口、目標變更、跨 Trip、混合批次、失敗 refresh 後重試等案例 |
| `npm run test:weather-timezone-eligibility` | PASS | 目的地當地刷新資格回歸 |
| `npm run verify:v3101-weather-forecast` | PASS | 已更新靜態契約，驗證現有快取短路及 retry marker |
| 受影響檔案 ESLint | PASS | `weatherForecastService.ts`、request regression、weather verifier |
| `tsc -p tsconfig.app.json --noEmit` | PASS | APP TypeScript |
| 完整 `npm run build` | PASS，exit code 0 | 全部既有 verifiers、app/node TypeScript、Vite production、PWA 及 postbuild browser-security／weather-bundle |
| `npm run verify:docs-links` | PASS | 171 份 Markdown、432 個本地目標 |
| `git diff --check` | PASS | 本輪工作樹 |

## 9. 明確排除與安全邊界

- 本次未修改程式、測試、Edge Function、DB schema／RPC、正式資料、Secrets 或部署設定。
- 不以 BUG039 解釋 2026-11-28 的 43 次 Save RPC；該事件已列為歷史，不再追查或阻塞。
- 不重跑已完成的 T0–T8 連線風暴隔離測試，也不擴大正式資料庫查詢時間窗。
- 不將 Route 路徑閃跳、Route estimate invalidation、Other Info 或 Checklist hydration 問題併入 BUG039。
- 未經明確實作授權，不修改任何程式碼。

## 10. 正式實機驗證前的前端診斷記錄能力核對（2026-11-30）

**結論：現有版本資訊視窗的「BUG 診斷」匯出工具不能直接用於 BUG039 請求層驗收。** 核對範圍如下：

- `VersionInfoModal.tsx` 的 BUG 診斷按鈕實際連接 `temporaryRouteDiagnostics.ts`；其 IndexedDB session recorder 由 ItineraryPage、travelRouteService 等 Route 呼叫點寫入，事件內容是 Route panel／route query／estimate persist／sync merge 等，不包含 Weather request lifecycle。
- `temporaryRouteDiagnostics.ts` 的 `SAFE_DIAGNOSTIC_KEYS` 是 Route 專用白名單；`sanitizeData()` 會丟棄未列入的欄位。現有白名單沒有 Weather cache decision、Edge invoke、weather result status 或 Weather trace correlation 欄位。即使呼叫端傳入這些資料，也不會被保存。
- `weatherForecastService.ts` 目前只在 Edge invoke 失敗時輸出 `console.warn`；成功 invoke 沒有開始／完成事件。前端快取重用短路也沒有記錄命中／略過原因。
- `ItineraryPage.tsx` 只在回應帶有 `diagnostic_code`／`trace_id` 時輸出診斷警告；一般成功結果不提供可供前端記錄器關聯的 trace id。
- `supabase/functions/weather-forecast/index.ts` 現有 `logWeatherDiagnostic()` 主要記錄失敗與部分座標查詢事件；未看到每次成功天氣請求、Daily／Interval cache hit/miss 或 Open-Meteo HTTP 成功呼叫的完整事件鏈。因此前端記錄器不足以判斷後端快取及 provider HTTP。

**對 BUG039 驗收的影響：** 現有前端匯出檔不能證明「快取命中而未呼叫 Edge」，也不能證明「已呼叫 Edge 但後端命中快取」或「後端實際呼叫 Open-Meteo」。目前可用的前端錯誤警告只能提供部分失敗證據，不能作為完整請求層驗收依據。

**最低觀測缺口（僅列需求，未授權實作）：** 前端需能記錄快取重用／略過原因、Edge invoke start／success／failure、批次／重試及耗時，並以安全 opaque correlation ID 關聯；後端需能區分請求來源、Daily／Interval cache hit/miss、Lease 結果及 Open-Meteo HTTP 是否實際發出。不得記錄 Trip 內容、Place ID、座標、token、Authorization 或 provider 原始 body。

本次僅唯讀核對程式與文件；未修改程式、測試、Edge Function、DB、部署設定或正式環境。

## 11. BUG039 請求層可觀測性定案（2026-11-30）

**狀態：Accepted；核准記錄架構與觀測需求，未授權程式修改、部署或正式環境設定變更。** 本決策納入 ADR-002；本文件仍是 BUG039 根因、實作與驗收進度的唯一主檔。

### 決策

採用「前端 Debug 記錄＋既有 Supabase `weather-forecast` Edge Function 結構化日誌」雙層追蹤，使用同一個安全 opaque correlation ID 關聯一次前端操作與其 Edge request。沿用既有 BUG 診斷匯出及 Supabase Edge Function logs，不建立新的雲端資料庫日誌系統。

### 必須能區分的三種結果

1. **前端快取重用：** LocalStorage 命中並直接沿用，沒有發生 Edge invoke。
2. **Edge 後端快取命中：** 前端確實 invoke Edge，但 Daily／Interval DB cache 命中，沒有發出 Open-Meteo HTTP。
3. **Provider 實際請求：** Edge 確實發出 Open-Meteo HTTP，並記錄回應結果及耗時。

### 最低記錄欄位

- **前端：** cache hit／miss／reuse／skip reason、觸發原因、Edge invoke start／success／failure、批次與重試識別、耗時及 correlation ID。不得記錄真實 Trip／Card／Place 識別或座標。
- **Edge：** request received、Daily／Interval cache hit／miss、既有 Lease 結果、Open-Meteo HTTP dispatched／response status／耗時及 correlation ID。記錄內容需足以證明 Provider HTTP 是否實際發出，不以 Edge invoke 次數代替。
- **資料安全：** 不記錄 Trip／Card 內容、Place ID、座標、token、Authorization、provider 原始 body 或其他可識別使用者資料；僅保存驗證所需的最小安全 metadata。

### 明確排除與不變條件

- 不新增 DB table、RPC、Trigger、Cron、獨立 log storage 或新的 cache manager。
- 不改既有 DB schema、Weather cache 判斷、Edge 資料驗證、Lease、Provider refresh eligibility 或約 6 小時 refresh policy。
- 不將前端 Edge invoke 次數直接解讀為 Open-Meteo provider HTTP 次數或費用。
- 本決策不授權程式修改、正式 Supabase 設定變更或部署；開始實作前仍須依本次工作授權及專案規範確認範圍。

### 驗收條件

- 一次前端操作可由 correlation ID 對應前端與 Edge 事件。
- 測試可分別證明上述三種結果，且 cache hit／skip 與 Provider HTTP dispatched 不會混淆。
- 成功、失敗、重試、Daily／Interval cache hit／miss 均可判讀；必要欄位不會被既有診斷白名單 sanitizer 丟棄。
- 匯出記錄不包含上述禁止的個資、識別碼、座標或憑證。
- 記錄能力驗證通過後，才可進行 BUG039 正式實機請求層驗收；未取得完整記錄前不得宣稱 BUG039 正式驗收完成。

## 12. 定案後唯讀核對結果（2026-11-30）

本節依第 11 節定案方向，唯讀核對目前程式；未修改任何程式、測試、資料庫、部署設定或正式環境。

### 前端 Debug 記錄器

- `VersionInfoModal.tsx` 的診斷入口連接 `temporaryRouteDiagnostics.ts`；UI 明確標示記錄只存於此裝置，並由使用者停止後匯出 JSON。
- `temporaryRouteDiagnostics.ts` 使用 IndexedDB `travel-companion-route-debug` 保存 session／event；`SAFE_DIAGNOSTIC_KEYS` 目前是 Route 欄位白名單，`sanitizeData()` 會直接略過白名單以外欄位。
- `weatherForecastService.ts` 沒有呼叫既有診斷記錄器；`requestTripWeatherBatch()` 只有 Edge invoke 失敗時輸出 `console.warn`，沒有成功開始／完成／耗時事件；`requestWeatherTargets()` 有 LocalStorage 快取重用短路，但沒有記錄 hit／reuse／skip reason。
- **判定：** 可沿用既有本機 IndexedDB session recorder 與匯出 UI，但必須擴充安全白名單及 Weather 專用事件；目前版本無法記錄 BUG039 所需前端生命週期。

### Edge Function 與 Provider 記錄

- `supabase/functions/weather-forecast/index.ts` 的 `logWeatherDiagnostic()` 會以 JSON 字串寫入 `console.error`，包含 `scope`、`event`、`trace_id`、`stage` 及安全 details；目前呼叫點集中在錯誤、Lease release failure 及部分座標查詢事件。
- Daily 路徑先讀 `weather_daily_forecasts`，符合刷新條件時呼叫 `fetchForecast()`；目前沒有 cache hit／miss 事件，也沒有 Open-Meteo fetch start／success／耗時事件。`fetchForecast()` 的成功回傳本身不寫診斷事件。
- Interval 路徑先讀 `weather_interval_forecasts`，依既有 eligibility／refresh policy 決定是否 claim Lease，再呼叫 `fetchOpenMeteoHourly()`；目前沒有 cache hit／miss、Lease busy／claim outcome 或 Provider HTTP success／耗時的完整事件鏈。`open-meteo-hourly.ts` 直接執行 fetch 並驗證回應，沒有寫 Edge log。
- **判定：** 既有 Edge logs 可作為記錄載體，但目前只具部分錯誤診斷；Daily 與 Interval 兩條路徑均須補齊成功及快取判斷事件，才可證明是否實際呼叫 Provider。

### Correlation ID 缺口

- `handleRequest()` 會建立 request-level `traceId`，但一般授權請求的 Daily／Interval candidate loop 又各自建立新的 UUID 傳入各自處理函式。
- 前端 `supabase.functions.invoke("weather-forecast")` 沒有傳入 correlation ID；Edge 的一般成功 response 也沒有回傳 `trace_id`。現有 trace ID 不能直接把前端 invoke 與 Edge 成功事件關聯。
- **必要實作條件：** 由前端為每次 invoke batch 產生 opaque correlation ID，隨請求傳入；Edge 驗證後沿用於 request-level logs，必要時再保留 target-level 子 ID。成功與失敗結果均須能被同一 correlation ID 關聯。不得以 Trip／Card／Place ID 或座標充當 correlation ID。

### 核對結論

定案方向與現有架構相容：前端有可沿用的本機 Debug recorder／匯出入口，Edge 有可沿用的 JSON log helper 及 Supabase logs；不需要新增資料表或獨立 log storage。但目前兩層都尚未達成驗收要求，尤其 correlation ID 尚未跨越前後端邊界。**下一步是依第 11 節實作最小診斷增補，再以三種結果及 Daily／Interval 路徑驗證；本次唯讀核對不構成程式修改授權。**

## 13. 最小診斷增補實作與本地驗證（2026-11-30）

**當時狀態（§13 階段紀錄）：前端／Edge 診斷增補及自動化測試已完成；完整 Build、Lint、文件連結驗證均 PASS。本機 Edge＋DB 路徑整合驗收當時尚未完成；後續結果以 §15 為準。當時未部署 Edge Function，亦未修改正式 Supabase 設定或資料庫 Schema。**

### 前端 Debug recorder

- 沿用 temporaryRouteDiagnostics.ts 的 IndexedDB session／event 儲存與既有匯出 UI，擴充 SAFE_DIAGNOSTIC_KEYS，未另建儲存層。
- weatherForecastService.ts 已接入 LocalStorage 快取重用／略過事件，記錄 cache hit／miss、原因、結果狀態、觸發來源與 retry attempt；request-level／target-level in-flight reuse 也有獨立事件。
- Edge invoke 已記錄 start／success／failure、batch index／count、request／result count、retry attempt、HTTP status 與 duration。
- Debug session 啟用時，前端為一次 Weather request operation 產生 opaque UUID，LocalStorage cache decision、所有 Edge invoke batches、Edge logs 共用同一 correlation_id；以 batchIndex／batchCount 區分批次，retryAttempt 區分重試。未啟用 Debug 時不產生前端診斷 ID，也不增加本機診斷事件寫入。
- requestTripWeatherBatch() 對 invoke rejection 與 Supabase 回傳 error 均會記錄失敗事件，並保留原有 unavailable fallback。

### Edge Function 與 Provider

- logWeatherDiagnostic() 已輸出 correlation_id，一般事件使用 console.info，失敗事件使用 console.error。
- 一般授權請求會驗證傳入 UUID 格式，沿用同一 ID 作為該 request 的 trace_id／correlation_id；成功 response 回傳 correlation_id。
- 暫時性 Edge cache／Lease／Provider／request 診斷事件可由環境變數 WEATHER_DIAGNOSTICS_ENABLED=false 關閉；未設定時預設啟用。原有錯誤診斷仍保留。此環境變數尚未在正式 Supabase 設定中變更。
- Daily／Interval 路徑已增加 cache decision、cache hit／miss、refresh required／suppressed 與 Lease claim outcome 事件。
- Open-Meteo fetch 已透過觀測 fetcher 包裝，涵蓋 Daily forecast、destination timezone 及 Interval hourly；每次實際 HTTP attempt 分別記錄 attempt 序號、dispatched、HTTP status、response ok 與 duration，因此內部 retry 會留下多筆可計數的實際 HTTP 記錄。
- 記錄不包含 Trip／Card／Place 識別、座標、Authorization、token、provider URL／原始 body；不更動既有 cache／Lease／eligibility 邏輯。

### 已完成的本地驗證

- npm run verify:weather-request-diagnostics：PASS。
- npm run test:weather-diagnostic-recorder：PASS（以 IndexedDB 測試替身驗證事件確實寫入，白名單欄位保留，Trip／Card／Place ID、座標、Authorization、token、Provider URL／body 均被排除）。
- npm run test:weather-request-diagnostics：PASS（驗證 Debug session 啟用時 correlation ID 確實傳入 Edge invoke）。
- npm run test:weather-edge-diagnostics：PASS（驗證 Provider 每次 HTTP attempt 的 dispatch／attempt／status／duration、原始錯誤與 URL 不外洩，以及 WEATHER_DIAGNOSTICS_ENABLED=false 開關）。
- npm run test:weather-request-dedupe：PASS。
- npm run lint：PASS。
- npm run build：PASS（含前端 diagnostics verifier／tests、既有回歸 verifier、TypeScript app／node check、production build 與 postbuild verifier；Edge Deno test 另行執行並 PASS）。
- npm run verify:docs-links：PASS（172 份 Markdown、438 個本地目標）。
- deno check supabase/functions/weather-forecast/index.ts：PASS。
- npm run verify:v3101-weather-forecast：PASS。
- git diff --check：PASS。

### 尚未完成

本機 Supabase 唯讀檢查結果：trips 2 筆、啟用天氣卡片 1 張、Daily cache 0 筆、Interval cache 1 筆、座標 cache 2 筆；現有天氣卡片與 Interval cache 沒有 place／date 配對。**本次沒有寫入或修改本機資料庫。** 現有 fixture 不足以完整重現 Daily／Interval cache hit、Lease busy／claim 與 Provider refresh 的整合情境。

1. 以本機／隔離環境驗證 Daily、Interval 各自的 DB cache hit、cache miss、Lease busy／claim 及 Provider HTTP dispatched／response log；核對三種結果能由實際 Edge＋DB 執行記錄明確區分。此項尚未執行，不能以靜態 verifier 或 fetcher 單元測試替代。
2. 若要完成此項，需先建立可清除的合成本機測試資料，或另建完整的 Supabase mock integration fixture；前者會寫入本機測試 DB，尚未執行。
3. 完成隔離環境整合驗收後，再評估 BUG039 正式實機請求層驗收；正式部署仍須另行授權。

本次沒有 commit／push、正式環境設定變更或部署。

## 14. 本機測試環境 Edge／天氣快取連線核對（2026-11-30）

**結論：本機 PostgreSQL／PostgREST 可以連線天氣快取資料表；本輪開始時 Edge Runtime 停止，造成 Function HTTP 503。已啟動本機 weather-forecast Edge Runtime，路由 smoke 已恢復；尚未使用有效 Auth Session 讀取／刷新天氣快取。**

### 本次唯讀證據

- .env.local 的 VITE_SUPABASE_URL host 為 localhost:54321；以 Vite loadEnv() 實際解析，development mode 解析結果亦為 localhost:54321。因此本機 npm run dev 會將 Supabase API 請求送往本機 Kong。
- .env 指向正式 Supabase host。Production build 有獨立的 scripts/build-production.mjs，明確從 .env 解析正式環境並設定 process.env.VITE_SUPABASE_URL，且註明不讀取 .env.local；目前 dist/assets 亦只找到正式 Supabase host，未找到 localhost。不得把 production build 的連線目標與本機 DEV 混為一談。
- 本機 Supabase DB 與 Kong 容器為 healthy／running；PostgreSQL pg_isready 回報 accepting connections；GET http://127.0.0.1:54321/rest/v1/ 回應 HTTP 200。
- 本機 DB 存在 weather_daily_forecasts、weather_interval_forecasts、weather_place_coordinates 三張表；本次唯讀確認 tc_weather_interval_claim_lease、tc_weather_interval_release_lease 兩個 Interval Lease RPC 存在。未執行任何 DB 寫入。
- 初始 supabase status 將 supabase_edge_runtime_travel-companion 列為 stopped service；docker ps -a 沒有 Edge Runtime container。
- 初始 GET http://127.0.0.1:54321/functions/v1/weather-forecast 回 HTTP 503，body 為 {"message":"name resolution failed"}，證實 Kong 無法解析 Edge Runtime upstream。
- 已以本機命令 npx supabase functions serve weather-forecast --env-file supabase/.env.local 啟動 Runtime（OpenChatX managed process bash-18824）；容器目前 Up，CLI log 顯示 weather-forecast route 已註冊，使用 supabase-edge-runtime-1.77.8／Deno v2.1.4。
- 啟動後 GET 同一 Function route 回 HTTP 405、body {"error":"METHOD_NOT_ALLOWED"}；OPTIONS 回 HTTP 200。這證明 Kong 已成功路由到 Function handler，不代表已完成快取讀取。
- 本機 auth.users 中既有 weather-rc-test@example.invalid 帳號存在，public.admin_users 亦有對應 super_admin 記錄（僅查詢 EXISTS，未讀取密碼、token 或 session）。未帶有效使用者 JWT 的 POST 回 HTTP 401／UNAUTHORIZED，符合 Function 內部 Auth 驗證；未進入天氣快取讀寫流程。請求前後 DB row counts 不變：Daily 0、Interval 1、Coordinates 2。
- supabase/config.toml 的 [edge_runtime] enabled=true、[functions.weather-forecast] verify_jwt=false；Gateway 不強制 JWT 不代表 Function 內部免除使用者 Auth。

### 與既有決策及歷史紀錄的關係

- 2026-11-18 已決定三張天氣快取表不納入本機測試資料庫 Git 上／下載同步；另一台電腦要測試時，應在該機本地建立合成資料。詳見文件 112 §7.6（天氣快取同步範圍決策）。
- 文件 112 §7.8–§7.9 記錄過本機 Edge Runtime 診斷服務的啟停與清理；2026-11-26 §7.5–§7.6 另有完整本機 APP → Edge → DB 驗收 PASS 證據。故本機 DB 並非架構上不能存取 Weather cache；目前是 Runtime 沒有啟動，需恢復服務後才能重做 APP → Edge → DB 整合驗收。
- 文件 101「本機測試環境排查」亦記錄過相同類型的本機 Edge Runtime 停止造成 weather POST HTTP 503，當時重啟後 OPTIONS 200、測試 POST 進入 Function 並回傳 INVALID_REQUEST。本次回應內容不同，但故障層級同樣位於 Edge Runtime upstream。

### 下一步與安全界線

1. 本機 Edge Runtime 啟動及 route smoke 已完成；PostgreSQL／Kong 未重啟，schema 未修改。
2. 下一個必要條件是取得／確認可用的本機正常 Auth Session。未取得有效 Session 前，不得呼叫會進入 cache 路徑的請求。
3. 有效 Session 確認後，先以不匹配任何真實 cache key 的合成輸入確認 Auth／request path；若需建立 Trip／Place／日期 fixture，須先明確限定唯一識別值及清理條件，再執行 cache hit／miss、Lease 與 Provider 路徑驗收。
4. 天氣快取不隨 Git 測試資料集同步，故不能假設另一台電腦已有相同 cache row。正式驗收仍不得連到正式 Supabase、修改正式設定或部署。

本次只啟動本機 Edge Function 並執行不帶有效使用者 Session 的 route smoke；沒有建立合成資料、沒有寫入資料庫。Edge Runtime 目前保持執行，以供後續本機驗收。

## 15. APP → Edge → DB 天氣快取與 Remount 因果鏈整合驗收（2026-11-30）

**結論：本機受控整合驗收 PASS。已用前端與 Edge 共用 correlation ID 完整關聯一次初始載入、Lease retry 及 reload/remount；確認成功的 LocalStorage 天氣資料會被重用，不會再次呼叫 Edge。Remount 後仍出現的兩項 Edge 請求，對應的是沒有成功天氣資料、且資料庫 Lease 仍被占用的兩張卡片，不是已命中快取的四張卡片被重複刷新。**

本節為最新驗收結果，更新並取代 §14 的「尚未使用有效 Auth Session／尚未建立合成資料／Edge Runtime 保持執行」當時狀態；§14 保留為前一階段的歷史紀錄。

### 受控測試條件

- 測試環境為本機 Vite DEV（`http://127.0.0.1:5174`）及本機 Supabase（`http://127.0.0.1:54321`）；Edge Runtime 使用 supabase-edge-runtime 1.77.8／Deno v2.1.4。沒有連到正式 Supabase、沒有部署。
- 使用既有本機測試超級管理員 `weather-rc-test@example.invalid` 的有效 Auth Session；未重設密碼、未修改帳號角色。
- 先啟動前端診斷 Session（Session ID `118a5d32-811f-45e7-8107-c5836c8adcc4`，39 筆事件），再選取本次合成行程，避免前一輪在診斷啟動前發出的未關聯請求影響歸因。
- 合成行程包含 6 張天氣卡：Daily 3 張、Interval 3 張；每種分別設置一筆有效快取、一筆過期快取（允許刷新）、一筆過期快取加有效中的 Lease。座標、日期及卡片均使用唯一合成識別值。
- 診斷期間的 Edge request 均帶有效 correlation ID；前端回應記錄的 `correlationMatched=true`。

### 初始載入與 Lease retry

前端 operation correlation ID：`c246e674-0a26-40de-aeac-e2647944c005`。

1. 初始前端批次為 6 個 items，Edge 收到 6 個 items；前端 invoke duration 1,650 ms，回傳 6 個 results。
2. Daily 三筆候選中，一筆 DB cache hit；兩筆 cache miss，其中一筆成功取得 Lease，另一筆 Lease busy。
3. Interval 三筆候選中，一筆 DB cache hit；兩筆 cache miss，其中一筆成功取得 Lease，另一筆 Lease busy。
4. 成功取得 Lease 的 Daily 與 Interval 各發出一次 Open-Meteo HTTP：Daily HTTP 200／696 ms；Interval HTTP 200／222 ms。兩筆資料均寫入快取；Interval 保存 24 小時資料。
5. 兩筆 Lease busy 結果進入既有 retry 機制，約 1.5 秒後以前端 `retryAttempt=1` 再呼叫 Edge，批次為 2 items、invoke duration 146 ms。Edge 再次取得 Lease 均失敗，沒有新增 Open-Meteo HTTP。

### Reload／Remount 與前端快取判斷

第二次 operation correlation ID：`938c2801-d507-44bf-9de7-1c10cfa47bee`。

- 初始 6 張卡的結果已寫入 LocalStorage：4 張為 `fresh` 且有 weather／fetched_at；2 張因 Lease busy 而為 `unavailable`，沒有可顯示的成功天氣資料。
- reload 後再次執行天氣 effect，前端記錄 4 次 `weather_local_cache_reused`（`successful_cache_within_6h`），只有 2 張記錄 `weather_local_cache_skipped`（`cache_missing`）。
- 因此第二次 Edge invoke 只送出 2 items，duration 210 ms；不是將全部 6 張卡片重新送往 Edge。這兩張仍為 Lease busy，故 retryAttempt=1 再送 2 items（135 ms），Lease 仍未取得，沒有新增 Provider HTTP。
- LocalStorage 最終核對為 6 筆：4 筆 `fresh` 且有 weather，2 筆 `unavailable` 且無 weather。畫面亦分別顯示 D1 Daily cache hit、D4 Interval cache hit。

### Remount 與重複呼叫的程式因果

- `src/main.tsx` 以 `React.StrictMode` 包住 App；本機 DEV 診斷確實記錄到 ItineraryPage mount／unmount／mount 的立即重複生命週期。這是 React DEV StrictMode 的 effect 檢查行為，不能直接推論正式 production PWA 也會以相同方式雙重執行。
- `ItineraryPage.tsx` 的天氣 effect 在頁面掛載及依賴變動時呼叫 `requestTripWeather()`；依賴包括行程 ID、出發日、天氣目標簽章、網路狀態及編輯權限。
- `weatherForecastService.ts` 先以 LocalStorage 檢查同一卡片／地點／日期／時間目標；只有具有效 weather 與 fetched_at、狀態為 fresh／stale、未要求重試且未超過 6 小時的成功資料才重用。其餘未成功目標才進入 Edge invoke。
- 同一份完整目標操作仍在執行時，`weatherRequestsInFlight` 會重用同一 Promise。兩次 StrictMode mount 的診斷均出現 `weather_request_inflight_reused`；Edge 端沒有因第二次 mount 多收到一個相同批次。
- Lease busy 的兩張卡片沒有成功 weather／fetched_at，故不符合 LocalStorage 成功快取重用條件；既有設計會在初次等待後重試一次，頁面 reload/remount 時仍可再次嘗試。這會產生真實 Edge invoke，但 Lease 會阻止重複 Provider HTTP。

### 請求成本判讀

| 層級 | 本次受控測試 | 判讀 |
|---|---:|---|
| 前端天氣 operation | 2 | 初始載入及 reload/remount |
| Edge Function HTTP invoke | 4 | items 分別為 6、2、2、2；包含兩次既有 retry |
| Edge `trips` 讀取 | 每次 invoke 一次 | 由 Function 每次 request 的 `scoped.from("trips").select(...)` 路徑確認；此處是程式路徑核對，非獨立 PostgREST query counter |
| Open-Meteo HTTP | 2 | Daily 1 次、Interval 1 次，均 HTTP 200 |
| 已成功 LocalStorage 快取重用 | 4 張卡 | reload 後未再呼叫 Edge |
| Lease busy 目標 | 2 張卡 | retry／remount 會再呼叫 Edge，但沒有再呼叫 Provider |

**因此必須分開計算：LocalStorage cache reuse 不產生 Edge HTTP；Edge invoke 是實際 API request，且每次都會先讀取 Trip；Lease busy 可阻止 Open-Meteo 重複呼叫，但不會消除前端到 Edge 的 HTTP 與 Trip read 成本。** 本次四次 Edge invoke 中，只有兩次 Provider dispatch。

前一輪診斷 Session 啟動前曾出現四筆沒有 correlation ID 的 Edge requests（6、2、2、2 items），因沒有對應的前端事件，不納入因果歸因。本節的第二輪受控測試是在 Session 啟動後才選取合成行程，完整取得前後端關聯證據。

### 清理與環境恢復

- 本次合成 Trip、Daily 3 筆、Interval 3 筆、Coordinates 6 筆均已刪除；逐項核對測試識別值剩餘數量皆為 0。
- 前端只清除本次合成 Trip 對應的 `travel-companion-weather-forecast-v1` LocalStorage 項目；沒有清除其他行程資料。
- DB 恢復原數量：Trips 2、Coordinates 2、Daily 0、Interval 1；原本的 Interval `OPEN_METEO_HTTP_400` 資料未修改。
- 前端診斷 Session 已停止並匯出 39 筆事件；先前 38 筆診斷 Session 仍保留，沒有清除。
- Edge Runtime 已停止；PostgreSQL／Kong 維持原本 healthy 狀態。瀏覽器已切回原本的 ADR 003 B 測試行程，管理員 Session 保留。
- 未修改程式、資料庫 schema 或正式設定；未部署、未 commit／push。

### 調查結論與剩餘邊界

1. 本機 APP → Edge → DB 的 Daily／Interval cache hit、cache miss、Lease、Provider HTTP 及資料保存均已完成真實整合驗收。
2. 本次觀察到的 Edge retry／remount 請求可由「兩張卡片沒有成功 LocalStorage 天氣資料且 Lease 持續 busy」解釋；不是四張成功快取卡片重新呼叫 Edge，也不是 Provider 重複刷新。
3. 本機 DEV 的 StrictMode 雙重 mount 已由 in-flight Promise 去重；不可把 DEV StrictMode 行為當成正式 PWA 的雙重執行證據。
4. BUG039 原定的快取／invoke 因果鏈及本機整合驗收已補齊。若正式 Android PWA 仍觀察到已成功快取的卡片重複 invoke，下一個必要證據是該實機同一操作的前端 correlation events 與 Edge logs；目前沒有新的正式 PWA 關聯樣本，因此不擴大調查、不推定正式環境根因，也不修改程式。

## 16. V3.11.14 正式部署後狀態（2026-11-30）

**結論：BUG039 前端快取修正與 Edge correlation diagnostics 已隨 V3.11.14 正式部署；本節只記錄部署事實，不把公開 smoke 當成正式請求量／費用效益驗收。**

- Release source commit：`77923ec9a808b640ae2e99963e3abc504f5439ad`；annotated tag `v3.11.14`（tag object `41da0b0773d8b1564d17bb22afd3c5603f022c19`）。
- Supabase `weather-forecast` Edge Function 已部署 ACTIVE v17；沒有新增 migration、正式 DB 寫入、Secrets 或 Cron 變更。
- GitHub Pages workflow run `46458704890` conclusion=success，artifact commit `dbb8d0328d51fab5d1ab11b419ed765d3ebc5c53`。
- 公開 metadata 為 `3.11.14`／`2026-11-30`／minimumSupportedVersion=`3.9.27`／forceUpdate=`false`；首頁、實際引用 JS／CSS／iOS helper、manifest、Service Worker 均 HTTP 200。Production Chrome 158 確認 Service Worker active／controller 均 activated，waiting／installing 為 null。
- **正式請求層效益尚未驗證：**目前沒有新的正式 Android PWA 成功快取重複 invoke 樣本，因此不宣稱正式 Trips read、provider request 或費用已量化下降。若再觀察到同一問題，僅擷取該操作的前端 correlation events 與 Edge logs，沿既定因果鏈核對 Edge invoke、Trips read、後端 cache／Lease 與 Open-Meteo dispatch；沒有新樣本不擴大調查。
- 本機 APP → Edge → DB integration acceptance 與自動化測試仍是既有 PASS 證據；不可與正式環境實機觀察混為一談。
