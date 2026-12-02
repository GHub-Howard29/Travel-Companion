# W-01 Weather 診斷補強設計

- **文件狀態：** DIAG-01 共用格式／隱私／Recorder 契約部分 Accepted（2026-12-01）；W-01 主要 Weather 診斷補強已依 2026-12-02 明確授權實作並隨 V3.11.17 部署。§18 為後續 Proposed refinement，尚未核准實作。**診斷設計或補強完成均不代表 W-01 根因調查 PASS。**
- **設計目的：** 建立可由使用者卡片新增／修改起始，逐 target 追蹤至 Weather 資料進入 React State、完成 DOM render 並符合顯示條件的診斷鏈。
- **起始盤點基準：** Travel-Companion V3.11.14 Weather 前端／Edge；後續依 V3.11.16 實際程式與 DEBUG 匯出更新缺口。涵蓋 LocalStorage／DB cache、Open-Meteo Provider、Trip 保存／rebase、Trip 切換與 PWA reload／restart。
- **實作狀態：** 主要 Weather instrumentation 已依核准範圍完成並隨 V3.11.17 部署；2026-12-02 Android PWA Session 已驗證 target→Edge→Cache→State／UI 首輪鏈路。實際 Session 仍揭露 generation integer 被 sanitizer 拒絕、toggle/save/target operationRef 無法連續關聯、stored_card_mismatch 缺少細分原因，以及 Trip A→B→A／PWA restart 尚未驗證等缺口；詳見 §18 與 W-01 階段紀錄。診斷補強完成不代表 W-01 根因調查 PASS，也不自動授權後續程式變更或部署。
- **既有診斷承載：** 優先沿用 `src/utils/temporaryRouteDiagnostics.ts` 的 Route Diagnostics Session／IndexedDB／JSON export，以及 Edge Function 現有結構化 log；不新增資料庫、RPC、遠端記錄服務或第二套診斷儲存。

---

## 1. 設計目標與判定原則

診斷必須能對每個 Weather target 回答以下問題，並以事件證據而非推測作結論：

1. 使用者新增／修改卡片後，該卡是否保存成功，且最終 `showWeather` 是否為 true？
2. 該卡是否被建立成 Weather target？若沒有，在哪個 eligibility／資料條件被排除？
3. Weather Effect 是否啟動？由哪個 dependency 變更觸發？是否因 cleanup／remount 被替換？
4. target 是否被 LocalStorage cache reuse、停止規則、in-flight dedupe 或 batch request 處理？
5. Edge 是否收到該 target？是否通過 Trip／card／time snapshot 驗證？是否被 daily grouping、batch limit 或其他分支處理？
6. Edge 使用何種 forecast cache 結果？是否 refresh、suppressed、lease busy、呼叫 Provider、重試或寫入 DB？
7. Edge 回傳的逐 target 結果是否正確映射回前端 target？
8. 前端是否寫入 LocalStorage cache、是否呼叫 React State setter、State 是否實際 commit？
9. 對應卡片的 render 條件是否通過？DOM 是否實際存在且可見？
10. 若切換 Trip、頁面 reload 或 PWA 重啟，舊 Effect／State 如何結束，新頁面是否從正確 Trip cache 恢復？
11. `showWeather` 是否由使用者手動修改、Edge ineligible 自動關閉、Pending／rebase／cloud readback 改變？
12. 任一事件缺失時，能否明確標示「診斷資料不完整」，而不是把缺事件解讀成該階段沒有執行？

**核心規則：**

- 診斷開關開啟時，必須先依 DIAG-01 §11.5 主動執行 `startDiagnosticSession`，建立 Session 並將 `diagnostic_session_started` 啟動事件送入 Recorder queue；不可只切換 UI boolean。關閉時執行 `stopDiagnosticSession`，無有效 Session 不產生本次新增的診斷事件或 correlation IDs。
- 一個前端批次 correlation ID 不等於一個 target。必須有獨立 target-level correlation。
- Edge HTTP 200、Open-Meteo HTTP 200、DB cache write 成功、LocalStorage write 成功、React State setter 被呼叫，都不能單獨代表 UI 已顯示。
- 「取消」必須區分 Effect cleanup 後不再消費 response，與真正取消網路請求。現行 Weather Effect cleanup 只設定 `cancelled=true`，未傳 AbortSignal；網路請求可繼續完成，但回應 callback 會被忽略。
- Cache hit、stale data reuse、refresh suppressed、provider refresh、lease busy、retry、ineligible、long_range 是不同結果，不可合併成單一 success／failure。
- 所有事件都由既有 Route Diagnostics 本機 IndexedDB 儲存及匯出；Edge 使用既有 Supabase Function structured logs。不得將完整 Trip／Card／Place 資料送往診斷系統。

## 2. 現況調查：實際執行鏈與已存在的診斷

### 2.1 前端 Weather Effect

位置：`src/components/ItineraryPage.tsx`

- `weatherTargetSignature` 由 `trip.content.daysData` 中 `showWeather === true` 且具 card ID／place ID 的卡片組成，包含 card、place、forecast date、arrival time、departure time；signature 排序後作為 Effect dependency。
- Effect dependencies 為 `hasEditPermission`、`isOnline`、`supabase`、`trip.departureDate`、`trip.id`、`weatherTargetSignature`。
- Effect 從 `weatherDaysDataRef.current` 取得 daysData，建立 enabled targets、讀取 LocalStorage cache、先寫入 waiting／cache state；離線時直接以 cache 或 unavailable state 結束。
- 線上時呼叫 `requestTripWeather()`。Response callback 開始時若 `cancelled` 已為 true，直接 return；否則呼叫 `storeWeatherForecastResults()`，再呼叫 `setWeatherByCardId()`。
- Edge 回傳 ineligible 且無可用 weather 時，會呼叫 `disableWeatherForMatchingTargets()`，再透過 `onSaveTripDetail` 自動把符合 target snapshot 的卡片 `showWeather` 設為 false。
- Cleanup 只設定 `cancelled=true`；沒有取消 Edge HTTP request 的 AbortController／AbortSignal。
- 目前已存在 `itinerary_page_mounted`／`itinerary_page_unmounted`；沒有 Weather Effect setup／cleanup／generation、response discarded、state write／commit 或 UI render consumption 事件。

### 2.2 前端 Weather service、target 與 batch

位置：`src/services/weatherForecastService.ts`

- Target 建立條件：卡片 `showWeather === true`、有 card ID／place ID，且可由 departure date／day number 得到 forecast date。
- Target snapshot 包含 card ID、place ID、day number、forecast date、arrival time、departure time；forecast type 為 daily、arrival_hour 或 interval。
- Target in-flight key 包含 Trip、Card、Place、forecast date、arrival／departure time、forecast type。
- `requestTripWeather()` 產生一個 correlation ID，對相同 request fingerprint 使用 batch in-flight Promise；retry 僅針對 waiting 或 `WEATHER_CARD_NOT_FOUND` target，等待 1 秒後重試一次，並沿用同一 correlation ID。
- `requestWeatherTargets()` 會先讀 LocalStorage cache：符合停止條件者 reuse；有成功 weather 且未超過 6 小時者 reuse；其他 target 才送 Edge。相同 target 的 in-flight Promise 可被其他呼叫共用。
- Batch 先按 place/date 分組，每批最多 10 個 group；每個 group 展開為卡片 items。Edge invoke 現有 started／succeeded／failed 事件記錄 batchIndex、batchCount、retryAttempt、requestCount、resultCount、duration、HTTP status 及 correlation match。
- Edge result 依 request_id／place_id／forecast_date 映射回每張卡；缺少或不匹配時產生 unavailable fallback。但目前沒有逐 target mapping event。
- LocalStorage key 為 `travel-companion-weather-forecast-v1`，內容以單一 Trip ID 加 items map 儲存。成功 weather 保留；ineligible 會記錄 refresh_stopped；long_range 記錄 retry_after；unavailable／waiting 可能保留舊 weather 並標示 refresh_retry_required。LocalStorage write 例外目前被忽略，不會阻止行程顯示。
- 現有事件包含 `weather_request_inflight_reused`、`weather_local_cache_reused`、`weather_local_cache_skipped`、`weather_target_inflight_reused`、`weather_edge_invoke_started`、`weather_edge_invoke_succeeded`、`weather_edge_invoke_failed`；這些事件大多只有 request／batch correlation，未帶 targetRef。

### 2.3 Edge Function、Cache 與 Provider

位置：`supabase/functions/weather-forecast/index.ts`

- Edge 會驗證 request body，使用 Trip ID 讀取雲端 Trip，逐 item 驗證卡片存在及 time snapshot；不符合者回傳 `WEATHER_CARD_NOT_FOUND`。
- Daily targets 會依 place/date 合併，使用 shared candidate；Interval targets 仍逐卡處理，但 interval cache／provider target 以 place/date 共用 Promise／資料。
- Daily cache 使用 `weather_daily_forecasts`；Interval cache 使用 `weather_interval_forecasts`；地點座標另使用 `weather_place_coordinates`。這三種 cache 必須分開記錄。
- Edge 已有 structured events：`weather_request_received`、`daily_cache_decision`、`interval_cache_decision`、`lease_claim_result`、`daily_cache_result`、`open_meteo_http_dispatched`、`open_meteo_http_response`、`open_meteo_http_failed`、座標查詢／cache 事件及 refresh／lease 失敗事件。
- Open-Meteo fetch wrapper 已逐次記錄 attempt、stage、HTTP status、response_ok、duration 或安全 error code；不記錄 provider URL、body 或原始錯誤文字。這一層已有 Provider attempt 基礎，不應重複建立另一套 provider logger。
- 現有 Edge logs 的 trace_id／correlation_id 是整個 invoke 的 ID；多個 candidate 的 `candidateTraceId` 仍沿用同一 traceId。Provider attempt 因而可確認「此批次發生幾次 HTTP」，但不能在多個 target 間逐筆歸屬。
- Edge 回傳結果有逐卡 request_id，但一般成功結果沒有每 target 專屬的 log correlation；目前無法只靠 Edge logs 將某個 provider attempt 唯一連到某張卡。
- `WEATHER_DIAGNOSTICS_ENABLED=false` 會關閉標記為 diagnosticOnly 的暫時性成功／cache／request diagnostics；此外，這些 Edge 診斷事件也必須有有效的診斷 Session／request correlation context 才可記錄。診斷開關關閉或 Session 無效時不新增 diagnosticOnly events；既有 error diagnostics 保留，不改變業務邏輯。

### 2.4 Route Diagnostics recorder

位置：`src/utils/temporaryRouteDiagnostics.ts`

- Session metadata 與 event records 儲存在 IndexedDB：`travel-companion-route-debug`；active／last session marker 存在 LocalStorage。
- Session event 有 sessionId、eventId、timestamp、epochMs、event、traceId、data；資料經 SAFE_DIAGNOSTIC_KEYS allowlist 過濾。
- 已有 cardRef／placeRef 對照表，可避免在 event data 寫入原始 Card ID／Place ID；traceId 存在 event 的專用欄位，不放入 data。
- 每 Session 上限 10,000 events；超限會標示 truncated。
- Event write 以 writeQueue 非同步串行寫入 IndexedDB；寫入錯誤會存入記憶體 lastWriteError，stop/export 時才回報。當前沒有即時寫入失敗事件、pending／failed write counter 或可靠的診斷完整度狀態。
- Session 可在頁面 reload 後從 LocalStorage active marker 與 IndexedDB 延續；目前沒有專用 app boot／session resumed／pagehide／pageshow／visibility lifecycle event。
- Export 會等待 writeQueue 並輸出 JSON；不使用遠端記錄服務。

### 2.5 保存、rebase 與 showWeather

位置：`src/components/ItineraryPage.tsx`、`src/services/itinerarySync.ts`、`src/hooks/useTripWorkspace.ts`

- 編輯表單的「顯示天氣」checkbox 寫入 draft.showWeather；`saveItem()` 建立 nextEvent 時展開 draft，保存卡片時會帶入 showWeather。
- `saveItem()` 呼叫 `onSaveTripDetail()`；Weather Effect 依最終 Trip daysData／signature 觸發。
- `itinerarySync.ts` 將 showWeather 放在獨立的 `weather` field group；rebase 時依 base／local／cloud 三方變更決定欄位來源。
- `disableWeatherForMatchingTargets()` 只會在卡片仍符合 card/place/date/time snapshot、showWeather 仍為 true 時，將其改為 false。
- `useTripWorkspace.saveItineraryTripDetail()` 可能先更新本機 Trip／Pending，再讀雲端、reconcile／rebase、CAS 保存、再更新 local record／React state。保存與 readback 不只有單一位置。
- 現有 Route Diagnostics 沒有手動 checkbox 變更、saveItem 前後 showWeather、auto-disable、rebase field resolution、Pending revision、cloud readback 或 state hydration 對照事件。

### 2.6 Trip 切換與 PWA

- `src/App.tsx` 的 ItineraryPage key 為 `selectedTripId-userEmail`；切換 Trip 或登入身份會 remount ItineraryPage，`weatherByCardId` local component state 會重新建立。
- 新 mount 會重新執行 Weather Effect，按 Trip ID 讀 LocalStorage Weather cache，再視 cache／online 狀態決定是否 request Edge。
- 現有 page mounted／unmounted event 可看到 component lifecycle，但沒有 previous／current Trip opaque ref、mount sequence、cache restore outcome 或新 Effect generation。
- Route Diagnostics Session marker 與 IndexedDB 可跨一般頁面 reload／PWA restart 保留；但目前沒有事件證明新 JS runtime 已接續同一 Session，也沒有記錄 pagehide／pageshow／Service Worker controller state。
- 瀏覽器／OS 強制終止時不保證會觸發 pagehide；設計不得依賴 pagehide 作為最後一筆紀錄一定成功的保證。

## 3. 診斷架構與責任分層

只沿用兩個既有輸出通道：

| 層 | 記錄位置 | 責任 | 不負責 |
|---|---|---|---|
| 前端 lifecycle／target／cache／state／render／showWeather | Route Diagnostics IndexedDB session | 保存同一操作的完整前端事件序列 | 不直接寫遠端 DB |
| Edge request／cache／lease／provider／candidate result | Supabase Edge Function structured logs | 記錄 Edge 收到什麼、每個 provider group 做了什麼、回傳每 target 什麼結果 | 不記錄完整 request／response body |
| 匯出與整合 | 現有 Route Diagnostics JSON export + 既有 Edge logs | 以 correlation ID、targetRef、providerGroupRef 對齊 | 不新增 log aggregation service |

### 3.1 三層識別碼

| 識別碼 | 範圍 | 產生端 | 用途 |
|---|---|---|---|
| `sessionId` | 一次診斷 session，可跨頁面 reload／PWA restart | Route Diagnostics | 匯出及事件排序 |
| `operationRef` | 一次卡片新增／修改或自動 showWeather 變更 | 前端 | 串起卡片輸入、保存、rebase 與後續 Effect |
| `effectRef` + `generation` | 一次 Weather Effect setup | ItineraryPage | 區分 Effect 重跑、cleanup 與舊 response |
| `correlationId` | 一次 Weather service request／batch family | weatherForecastService | 現有 Edge correlation_id；同一 request 的多批及一次 retry 沿用 |
| `targetRef` | 一張卡片的一個 Weather target snapshot | 前端安全隨機來源 | 跨 Effect／batch／response／state／render 追蹤；僅同一 runtime target lifecycle 內穩定 |
| `providerGroupRef` | Edge 正規化後的一個 Provider/cache 查詢 group | Edge Function | Daily 多張卡共用一個 place/date provider target 時，將 provider attempt 對應至該 group |

**識別碼規則：**

- `targetRef` 必須是由 cryptographically secure random source 產生的 opaque ref；不得由 Card／Place ID、日期、時間、欄位組合或其 hash／fingerprint 推導。可使用 UUID v4 或等效隨機 opaque token；只在目前 runtime 的 target lifecycle 內維持穩定。
- 同一 target snapshot 在同一 runtime lifecycle 內沿用其 targetRef；place/date/time snapshot 改變、target 重建或 reload／PWA restart 後，建立新的 targetRef，不宣稱跨 boot 穩定。舊 targetRef 不得被新 snapshot 覆蓋。
- `cardRef`、`placeRef`、`tripRef`、`effectRef` 亦須為隨機 opaque refs；若使用 session-local mapping，mapping value 不得由原始 ID 可推導產生，且不得將原始 ID 寫入事件。
- in-flight Promise reuse 必須保留原始 operationRef／correlationId；join event 沿用同一組頂層 ID，並以固定 `requestDisposition=joined_existing` enum 證明目前呼叫只是加入既有工作，而不是新 Edge request。不得新增 joinedOperationRef／joinedCorrelationRef 等未列入共用 envelope 的替代識別碼。若現有 Map 只存 Promise，未來診斷實作需在不改變 dedupe 行為前提下，為 Promise 附帶這些 opaque metadata。
- `providerGroupRef` 代表 Edge 實際執行的查詢單位，由 Edge 以安全隨機來源產生；它不等於 targetRef。Daily 多張卡合併查詢時，一個 providerGroupRef 可關聯多個 targetRef；Interval 逐卡結果仍各自回傳 targetRef，即使底層 place/date cache 查詢可共用。
- `correlationId` 是共用 v2 event envelope 的頂層欄位，語意為一次 Weather request／batch family；Edge structured log 使用既有 `correlation_id` 欄位承載相同值。`targetRef` 是獨立的隨機 opaque 欄位，不取代 correlationId。建議 request item 欄位固定命名為 `diagnostic_target_ref`，Edge response 以同名欄位原樣回傳；這是既有 Function request／response contract 的向後相容擴充，不涉及 DB／RPC schema。
- Edge 不得從 Card ID／Place ID 計算 hash 或 fingerprint；由前端提供隨機 targetRef，Edge 僅驗證格式、記錄並原樣回傳。Edge 建立的 providerGroupRef 亦須是隨機 opaque ref。
- 若 UUID／隨機來源不可用，不得使用 timestamp、Math.random 或業務資料 hash 假冒 UUID／opaque ref；省略該 ID 並標示 correlation coverage incomplete，不得改變 Weather 業務流程。
- 若 Route Diagnostics session 未啟動，現有 `createRouteDiagnosticTraceId()` 可能在內部回傳 null；新 v2 event envelope 必須省略 `correlationId`，不得序列化 null。此時不得宣稱取得完整端到端診斷；若未來要求完整診斷，必須先啟動既有 Route Diagnostics Session。沒有 active session 時不會有 session-resumed event；新 session 只能從 `diagnostic_session_started` 起算，不能補記先前事件。

## 4. 完整事件流程圖

```mermaid
flowchart TD
  A["使用者新增／修改卡片"] --> B["showWeather draft 變更／保存"]
  B --> C["本機 Trip／Pending 更新"]
  C --> D["Cloud read／rebase／CAS／readback"]
  D --> E["最終 Trip daysData + showWeather"]
  E --> F["weatherTargetSignature 改變"]
  F --> G["Weather Effect setup：effectRef + generation"]
  G --> H["建立逐卡 targetRef／target snapshot"]
  H --> I{"showWeather／place／date 有效？"}
  I -- "否" --> I1["記錄 target 排除原因／清除 State"]
  I -- "是" --> J["讀 LocalStorage Weather cache"]
  J --> K{"cache reuse／stop／in-flight reuse？"}
  K -- "是" --> K1["target cache result"]
  K -- "否" --> L["建立 batch + correlationId + targetRef"]
  L --> M["Edge ingress／Trip read／逐 item validation"]
  M --> N["daily group／interval target selection"]
  N --> O["coordinate cache／forecast cache／eligibility"]
  O --> P{"refresh required？"}
  P -- "否" --> P1["cache／ineligible／long_range／suppressed result"]
  P -- "是" --> Q["Lease claim／cache recheck"]
  Q --> R["Open-Meteo provider attempt(s)"]
  R --> S["DB cache write／release／readback"]
  P1 --> T["Edge per-target result"]
  S --> T
  T --> U["前端 response map／identity validation"]
  U --> V["LocalStorage cache write"]
  V --> W["React State setter"]
  W --> X["React State commit"]
  X --> Y["Card render condition／data match"]
  Y --> Z["DOM committed／visible check"]
  Z --> AA["UI display outcome"]
  G --> AB["Effect cleanup：cancelled=true"]
  AB --> AC["late response discarded；不寫 cache／state"]
  AC --> AD["記錄 discard reason／generation"]
  E --> AE["Trip switch／page reload／PWA restart"]
  AE --> AF["page unmount／new boot／session resume"]
  AF --> G
```

**流程圖判讀：** Edge 與 Provider 是後端資料取得；LocalStorage、React State、DOM render 是三個獨立前端階段。只有 targetRef 能一路對齊至 `weather_ui_render_committed`，且顯示條件成立，才能判定該 target 已進入 UI。若要確認使用者當下視窗可見，再看 viewport visibility event；不能把 DOM 存在等同使用者已看見。

## 5. 事件規格

### 5.1 共通欄位

新事件遵循 DIAG-01 的 schemaVersion 2 共用 event envelope；`sessionId`、`eventId`、`timestamp`、`epochMs`、`bootRef`、`sequence`、`domain`、`event`、`operationRef`、`correlationId`、`effectRef`、`generation`、`targetRef`、`providerGroupRef` 等適用欄位放在頂層。`traceId` 僅保留於歷史 v1 event，不用於新 v2 event。

- `data` 僅放 Weather domain 明確定義的扁平欄位；沿用 SAFE_DIAGNOSTIC_KEYS 的欄位白名單概念，但必須升級為逐欄位型別、enum、長度及數值範圍驗證。`requestDisposition` 僅允許 `new_request`／`joined_existing`，`joinKind` 僅允許 `request`／`target`；未知欄位或值域錯誤須拒絕並計入 `rejectedFieldCount`，不得靜默丟棄後仍宣稱完整。
- Edge event 共通欄位沿用 `scope`、`event`、`trace_id`、`correlation_id`、`stage`；Edge 的 correlation_id 與前端 envelope correlationId 語意一致。
- 所有時間均記錄 UTC event timestamp；耗時用 durationMs；不記錄使用者輸入的日期／時間字串。

### 5.2 App／Trip／Effect 事件

| Event | 觸發位置 | 必要欄位 | 判讀方式 |
|---|---|---|---|
| `weather_diagnostic_context_resumed` | Route Diagnostics active Session 被新頁面 runtime 接續時 | `bootRef`、`bootKind`（navigate／reload／unknown）、`standalone`、`visibilityState`、`serviceWorkerControlled`、`controllerState` | 新 boot 是否沿用原 session；沒有 active session 時不會產生此 event，新 session 從 started event 起算 |
| `weather_page_lifecycle` | window pageshow／pagehide、document visibilitychange | `lifecycleEvent`、`persisted`、`visibilityState`、`standalone`、`serviceWorkerControlled` | 區分一般頁面顯示／隱藏、BFCache restore、頁面離開；pagehide 缺失不能視為無異常 |
| `weather_service_worker_controller_changed` | navigator.serviceWorker controllerchange | `controllerPresent`、`controllerState`、`standalone` | 對照 PWA controller 是否在 reload／更新時改變；不記 script URL 或 worker 內容 |
| `weather_trip_selection_changed` | useTripWorkspace selectedTripId 變更後 | `previousTripRef`、`currentTripRef`、`selectionSource`（若可辨識）、`activeDayChanged` | 證明 Trip selection 真正變更；只記 opaque ref |
| `itinerary_page_mounted`／`itinerary_page_unmounted` | 現有 ItineraryPage mount／cleanup 位置補欄位 | `tripRef`、`mountRef`、`effectGeneration`（若已存在） | 現有事件可沿用，不再另建重複 page mount event |
| `weather_effect_setup` | Weather Effect callback 開始 | `tripRef`、`effectRef`、`generation`、`triggerReason`、`dependencyChanges`、`targetCount`、`isOnline`、`hasEditPermission` | 確認 Effect 是否啟動及由何種 dependency 變化觸發 |
| `weather_effect_no_targets` | Effect 找不到 enabled targets | `effectRef`、`generation`、`reason`、`previousTargetCount` | 區分無 target、showWeather=false、place 缺失、日期無法解析 |
| `weather_effect_cleanup` | Effect cleanup callback | `effectRef`、`generation`、`targetCount`、`pendingTargetCount`、`cancelFlagSet`、`networkAbortRequested` | 現行設計預期 cancelFlagSet=true、networkAbortRequested=false；代表停止消費而非中止網路 |
| `weather_effect_response_discarded` | Effect response／catch callback 發現 generation 已失效或 cancelled | `effectRef`、`generation`、`targetRef`、`responseArrived`、`discardReason`、`cacheWriteSkipped`、`stateWriteSkipped` | 明確證明 response 到達但被 cleanup 丟棄；不能記成 request cancelled |
| `weather_effect_generation_replaced` | 新 setup 接續前一 generation cleanup | `previousGeneration`、`nextGeneration`、`replacementReason` | 依 dependency snapshot 判斷 trip／target／online／permission／supabase 變化；無法判斷時記 unknown |

### 5.3 Target 建立與 LocalStorage cache

下列欄位中的 `operationRef`、`correlationId`、`effectRef`、`generation`、`targetRef`、`providerGroupRef`、`cardRef`、`placeRef`、`tripRef`、`mountRef` 等關聯欄位均放在 v2 event envelope 頂層；狀態／原因／數量才放入 domain typed `data`。

| Event | 觸發位置 | 必要欄位 | 判讀方式 |
|---|---|---|---|
| `weather_target_created` | Effect 建立 enabledCards／request items 後，每 target 一筆 | `effectRef`、`generation`、`targetRef`、`cardRef`、`placeRef`、`forecastType`、`showWeatherEnabled`、`placePresent`、`forecastDateDerived`、`arrivalTimePresent`、`departureTimePresent` | target snapshot 建立成功；不記錄日期、時間、地點或原始 ID |
| `weather_target_excluded` | Target builder 排除卡片時 | `effectRef`、`generation`、`cardRef`、`reason`（show_weather_disabled／card_id_missing／place_missing／invalid_day／date_unavailable） | 讓「未建立 target」有明確證據，不把缺少後續 request 當作漏呼叫 |
| `weather_local_cache_lookup` | `loadWeatherForecastCache()` 後每 target | `targetRef`、`cacheDecision`、`cacheReason`、`targetMatches`、`hasWeather`、`status`、`ageBucket`、`refreshStopped`、`retryAfterActive` | 區分 key 不存在、target mismatch、fresh／stale reuse、過期移除、retry required、terminal stop |
| `weather_target_inflight_joined` | 相同 target in-flight Promise 被重用 | 頂層 `operationRef`／`correlationId`／`targetRef`；data：`requestDisposition=joined_existing`、`joinKind`（request／target）、`retryAttempt` | 區分真正新 request 與共用既有 Promise；沿用原始頂層 IDs，不新增替代 correlation 欄位，也不增加 provider request 數 |

### 5.4 Edge invoke、逐 target response 與 Provider group

| Event | 觸發位置 | 必要欄位 | 判讀方式 |
|---|---|---|---|
| `weather_edge_invoke_started`（現有） | 每批 invoke 前 | `correlationId`（外層 traceId）、`batchIndex`、`batchCount`、`retryAttempt`、`requestCount`、`targetRefCount`、`forecastType` | 一次 batch request 的起點；requestCount 不等於 provider attempts |
| `weather_request_received`（現有） | Edge request body 驗證後 | `request_item_count`、`correlation_id_supplied`、`target_ref_count` | 證明 Edge ingress；不記 Trip ID／body |
| `weather_target_validation_result` | Edge 每 item 完成 Trip/card/time snapshot validation | `targetRef`、`accepted`、`rejectionReason`（invalid_item／trip_unreadable／card_not_found／time_snapshot_mismatch／batch_limit） | 證明 target 是否進入 Edge 候選流程；安全碼不得帶原始資料 |
| `weather_provider_group_formed` | Edge daily grouping／interval target selection 完成 | `providerGroupRef`、`forecastType`、`targetRefCount`、`groupingKind`（daily_shared／interval_per_card）、`batchLimitAccepted` | 說明多張卡如何共用一個 daily provider group，或為何 target 被 batch limit 排除 |
| `weather_provider_group_result` | 每個 Edge provider group 完成 | `providerGroupRef`、`forecastType`、`resultStatus`、`cacheSource`、`hasWeather`、`refreshSuppressedReason`、`providerAttemptCount`、`leaseBusy`、`durationMs` | Provider/cache 的最終 group outcome；不等同每張卡的 UI outcome |
| `weather_target_result_emitted` | Edge 將結果映射回每個 request item 前 | `targetRef`、`providerGroupRef`、`resultStatus`、`hasWeather`、`diagnosticCode`、`resultMapped` | 讓每個 target 都有 Edge result，即使多張卡共用 daily provider group |
| `weather_edge_invoke_succeeded`（現有） | 前端 invoke 返回無 invoke error | `resultCount`、`durationMs`、`correlationMatched`、`missingTargetCount`、`duplicateTargetCount` | 只代表 batch response 收到；須再看逐 target map |
| `weather_edge_invoke_failed`（現有） | invoke error／timeout／reject | `httpStatus`、`durationMs`、`cacheReason`、`retryAttempt` | 整批 invoke 層失敗；不得偽造逐 target Edge result |

**逐 target response map：**

| Event | 觸發位置 | 必要欄位 | 判讀方式 |
|---|---|---|---|
| `weather_target_response_mapped` | 前端將 Edge results 對回原始 items 後，每 target 一筆 | `targetRef`、`providerGroupRef`（若有）、`resultFound`、`identityMatched`、`resultStatus`、`hasWeather`、`diagnosticCode`、`retryAttempt`、`fallbackReason` | 找出 Edge 有回應但 request_id／place/date 不吻合、result 缺漏或 fallback 的位置 |
| `weather_target_retry_scheduled` | requestTripWeather 判定 waiting／card_not_found 後 | `targetRef`、`retryAttempt`、`retryReason`、`delayMs` | 區分一次受控 retry 與新 Effect 造成的再次請求 |
| `weather_target_retry_completed` | 第二次 request target 完成 | `targetRef`、`retryAttempt`、`resultStatus`、`hasWeather` | 確認 retry 最終結果；Provider 內部 retry 另看 Provider attempt event |

### 5.5 Edge Cache／Lease／Provider 事件

| Event | 觸發位置 | 必要欄位 | 判讀方式 |
|---|---|---|---|
| `coordinate_cache_decision` | Edge 查詢 weather_place_coordinates 後 | `providerGroupRef`、`rowPresent`、`cacheHit`、`cacheReason`、`refreshRequired` | 座標 cache 與 forecast cache 分開 |
| `daily_cache_decision`（現有） | daily forecast cache 判斷後 | `providerGroupRef`、`rowPresent`、`cacheHit`、`cacheMiss`、`refreshRequired`、`refreshSuppressed`、`suppressedReason`、`ageBucket` | daily cache 的可用性與 refresh 決策 |
| `interval_cache_decision`（現有） | interval forecast cache／eligibility 判斷後 | 同上，另含 `coordinateMatch`、`eligibilityResult` | interval cache、座標一致性與 arrival eligibility 分開判讀 |
| `weather_lease_result`（沿用 lease_claim_result） | claim lease 後 | `providerGroupRef`、`leaseScope`、`leaseAcquired`、`leaseBusy`、`databaseCode` | 區分 lease busy 與 Provider failure |
| `open_meteo_http_dispatched`（現有） | 每次 fetch 前 | `providerGroupRef`、`stage`、`attempt`、`method` | 每個實際 fetch 一筆；不記 URL／座標 |
| `open_meteo_http_response`（現有） | 每次 fetch 收到 Response | `providerGroupRef`、`stage`、`attempt`、`httpStatus`、`responseOk`、`durationMs` | 區分 HTTP response 與資料解析／後續 DB write |
| `open_meteo_http_failed`（現有） | fetch throw | `providerGroupRef`、`stage`、`attempt`、`errorCode`、`durationMs` | 網路／timeout failure；不得記 raw error |
| `weather_forecast_cache_write_result` | daily／interval release RPC 成功或失敗後 | `providerGroupRef`、`writeAttempted`、`writeSucceeded`、`databaseCode` | Provider 200 但 DB write 失敗時，能在此分層定位 |
| `weather_forecast_cache_readback` | cache write 後重新讀回 | `providerGroupRef`、`rowPresent`、`usable`、`hasForecastData`、`readbackSucceeded` | 證明資料已可從 DB cache 讀回；不等於前端取得或顯示 |

**Cache status 建議使用明確 enum：**

- LocalStorage：`missing`、`target_mismatch`、`reused_fresh`、`reused_stale`、`terminal_stopped`、`long_range_retry_window`、`expired`、`write_failed`。
- Edge forecast cache：`row_missing`、`usable_fresh`、`usable_stale`、`coordinate_mismatch`、`expired`、`read_failed`。
- Refresh：`required`、`suppressed_ineligible`、`suppressed_recent_failure`、`suppressed_not_allowed`、`lease_busy`、`skipped_after_lease_recheck`、`completed`、`failed`。
- Provider：`not_dispatched`、`dispatched`、`http_non_2xx`、`network_failed`、`response_invalid`、`succeeded`。HTTP response success 與 forecast payload validation success 必須分開。

### 5.6 Frontend LocalStorage／State／UI 消費

| Event | 觸發位置 | 必要欄位 | 判讀方式 |
|---|---|---|---|
| `weather_local_cache_write_result` | LocalStorage setItem 後 | `targetRef`、`writeAttempted`、`writeSucceeded`、`storedStatus`、`hasWeather`、`errorCode` | cache write 是否完成；目前 catch 被忽略，設計需回傳安全成功／失敗結果 |
| `weather_state_write_requested` | 每次 setWeatherByCardId 前 | `effectRef`、`generation`、`targetRef`、`stateStatus`、`hasWeather`、`source`（cache／edge／offline／error） | 記錄準備寫入的資料摘要，不把 setter 呼叫當作 commit |
| `weather_state_committed` | 專用 effect 在 React state 更新 commit 後 | `effectRef`、`generation`、`targetRef`、`stateEntryPresent`、`stateStatus`、`hasWeather`、`targetIdentityMatched` | 證明 React state 已包含該 target 的資料 |
| `weather_ui_render_committed` | DOM commit 後的 layout/effect observer | `targetRef`、`cardRef`、`showWeatherEnabled`、`stateEntryPresent`、`placeMatch`、`forecastDateMatch`、`weatherPayloadPresent`、`renderedStatus`、`domNodeFound`、`elementConnected`、`rectNonZero`、`computedVisible` | 證明對應卡片的 Weather 區塊已進入 DOM，且顯示條件成立 |
| `weather_ui_viewport_visibility` | 若採 IntersectionObserver，target 進入／離開 viewport | `targetRef`、`isIntersecting`、`documentVisible` | 區分 DOM 已 render 但目前在螢幕可視範圍外；不作為一般 render PASS 的必要條件 |
| `weather_ui_render_rejected` | render selector 發現條件不符 | `targetRef`、`reason`（show_weather_false／state_missing／place_mismatch／date_mismatch／no_weather_payload） | 明確定位資料未被 UI 消費的原因 |

**State／UI 判定：**

- `weather_state_write_requested` 只證明呼叫 setter 前的意圖。
- `weather_state_committed` 才證明 React State 已更新。
- `weather_ui_render_committed` 必須在 React commit 後檢查實際對應卡片的 DOM marker，確認 node connected、尺寸非零、computed style 非 hidden；不可在 render function 內直接寫診斷 event。
- `weather_ui_viewport_visibility` 是附加證據；卡片位於頁面下方而未進 viewport，不代表 render 失敗。
- UI 顯示成功定義為：`showWeatherEnabled=true`、`stateEntryPresent=true`、place/date identity match、`weatherPayloadPresent=true`、DOM node connected、computedVisible=true。若只有 status message 而沒有 forecast payload，應記錄 `renderedStatus`，不可宣稱預報數值已顯示。

### 5.7 showWeather 自動／手動變更與保存

| Event | 觸發位置 | 必要欄位 | 判讀方式 |
|---|---|---|---|
| `weather_setting_changed` | checkbox onChange／updateDraft | `operationRef`、`cardRef`、`previousEnabled`、`nextEnabled`、`changeSource=user_toggle` | 使用者手動開關 |
| `weather_card_save_started` | saveItem 驗證完成、建立 nextEvent 前 | `operationRef`、`cardRef`、`operationKind`（create／edit）、`previousEnabled`、`draftEnabled`、`placePresent`、`timeSnapshotChanged` | 記錄草稿與原卡的 Weather 欄位差異 |
| `weather_card_save_completed` | onSaveTripDetail 回傳後 | `operationRef`、`cardRef`、`localSaved`、`cloudSynced`、`finalEnabled`、`saveOutcome` | 區分本機 Pending 保存與雲端同步完成 |
| `weather_auto_disable_evaluated` | Edge result 為 ineligible 後 | `operationRef`、`targetRef`、`resultStatus`、`cachedWeatherPresent`、`disableEligible` | 證明自動關閉的判斷條件 |
| `weather_auto_disable_save_started` | disableWeatherForMatchingTargets 回傳有變更，準備 onSaveTripDetail | `operationRef`、`targetRef`、`previousEnabled=true`、`nextEnabled=false`、`matchResult=true` | 明確區分系統自動關閉與使用者操作 |
| `weather_auto_disable_save_completed` | 自動保存 promise 完成／失敗 | `operationRef`、`targetRef`、`localSaved`、`cloudSynced`、`outcome`、`errorCode` | 判斷自動修改是否真正保存 |
| `weather_merge_field_resolved` | mergeItineraryDaysData 對 showWeather 欄位完成 base/local/cloud 決策 | `operationRef`、`cardRef`、`baseEnabled`、`localEnabled`、`cloudEnabled`、`localChanged`、`cloudChanged`、`chosenSource`、`conflict` | 找出 showWeather 是否在 rebase／merge 被改寫 |
| `weather_cloud_readback_compared` | cloud readback／reconcile 後 | `operationRef`、`targetRef`、`pendingEnabled`、`cloudEnabled`、`valuesMatch`、`readbackVersionObserved` | 比對 Pending 與雲端欄位，不記 Trip content |

**必要規則：**

- 所有 showWeather 事件均使用 `operationRef`；手動新增／修改與 Edge 自動 disable 不共用同一 operationRef。
- `showWeather=false` 不代表預報資料被刪除；應分開記錄卡片設定、cache 資料及 UI render gate。
- 自動 disable 只有在 Edge 回傳 ineligible 且沒有可用 weather、target snapshot 仍匹配時才進入保存；診斷必須逐項記錄判斷布林值。
- 若 rebase 選擇 cloud 值或發生 conflict，記錄欄位來源及布林結果，不輸出 base/local/cloud 完整卡片內容。

## 6. Effect generation、cleanup 與 cancel 判讀

### 6.1 Generation 模型

- 每次 Effect setup 遞增 `generation`，並建立 `effectRef`。
- 每個 target 在該 generation 具有 targetRef 與 target snapshot revision。
- 每次 request／response／state／render event 必須同時帶 effectRef、generation、targetRef。
- 新 generation 啟動時，將前一 generation 標記為 superseded；不得因同一 targetRef 在新 generation 仍存在，就把新 generation response 認成舊 generation response。

### 6.2 Cleanup 判讀

現行 cleanup 僅設 `cancelled=true`，沒有取消 request transport。設計採以下語意：

| 觀察到的事件序列 | 判定 |
|---|---|
| setup → response → cache/state/render | 正常完成 |
| setup → cleanup → response_discarded | Effect 已失效；網路結果到達但未被消費 |
| setup → cleanup → 沒有 response event | 無法判斷 request 是否仍在執行、是否 timeout 或 log 缺失；標記 incomplete |
| setup → cleanup → 新 setup | Effect 被 dependency change 或 remount 取代；依兩次 setup snapshot 比較原因 |
| setup → page unmount → cleanup | component lifecycle 結束；不等於 request 被中止 |
| setup → response → state commit → cleanup → render event | 若 generation 已失效，應核對 render 的 effectRef；不可讓舊 target 結果覆蓋新 snapshot |
| setup → ineligible response → auto-disable save start → cleanup | 自動保存已啟動；cleanup 不會自動撤回已開始的 save，需繼續記錄 save outcome |

### 6.3 Cleanup reason

React cleanup callback 本身不一定知道是 dependency change 還是 unmount。不要在 cleanup 當下猜測原因：

1. cleanup event 先記 `cleanupReason=awaiting_next_setup_or_unmount`。
2. 若隨後出現新 setup，以新舊 dependency snapshot 比對，追加 `weather_effect_generation_replaced`，reason 為 trip_changed、target_signature_changed、online_changed、permission_changed、supabase_instance_changed 或 unknown。
3. 若同時出現 itinerary_page_unmounted，歸類為 component_unmount。
4. 開發模式 StrictMode 的 setup-cleanup-setup 必須獨立標示為 lifecycle replay；不得計成使用者操作造成的第二次 Weather request。

### 6.4 真正取消與忽略 response

- `cancelFlagSet=true`：Effect callback 不再消費 response。
- `networkAbortRequested=true`：只有未來真的傳入 AbortSignal 並呼叫 abort 才可記 true。
- `response_discarded`：response 已到達，但因 generation 不匹配／cancelled 被忽略。
- `request_timeout`：服務端／fetch timeout 的安全錯誤碼。
- `transport_aborted`：只有 fetch 明確以 AbortError 結束才可使用。
- 不得將 cleanup 事件直接命名為 `request_cancelled`。

## 7. Cache、stale、refresh、Edge 與 Provider 區分

| 層級 | Cache／事件 | 判定依據 | 不可推論 |
|---|---|---|---|
| 前端 LocalStorage | `weather_local_cache_lookup` | card target snapshot match、weather payload、status、fetched_at age bucket、refresh flags | 不代表 Edge DB cache 命中 |
| 前端 in-flight | `weather_target_inflight_joined` | request／target Promise 已存在 | 不代表新增一次 Edge invoke |
| Edge 座標 cache | `coordinate_cache_decision` | weather_place_coordinates row／validity／expiry | 不代表 forecast cache hit |
| Edge daily cache | `daily_cache_decision` | daily row、timezone、48h usable、eligibility、refresh decision | 不代表 Provider 已執行 |
| Edge interval cache | `interval_cache_decision` | interval row、coordinates match、48h usable、arrival eligibility | 不代表每張卡都得到同一個 UI 結果 |
| Lease | `weather_lease_result` | claim result、lease busy、after-claim recheck | lease busy 不等於 Provider failure |
| Provider | `open_meteo_http_*` | 每次 fetch dispatch／response／failure、attempt、stage、status、duration | HTTP 200 不代表 payload valid 或 DB write success |
| DB cache write/readback | `weather_forecast_cache_write_result`／`readback` | release RPC result、row readback、usable data | 不代表前端收到 response |
| Edge target result | `weather_target_result_emitted` | 每個 target 的 status／weather presence | 不代表前端已 mapping |
| Frontend response | `weather_target_response_mapped` | targetRef、identity match、status | 不代表 State 已 commit |
| React State | `weather_state_committed` | React commit 後 state entry | 不代表 render selector 使用正確資料 |
| UI | `weather_ui_render_committed` | selector identity、DOM node／visibility | 不代表 Provider／cache 必然在本次操作更新；可能是舊 cache reuse |

**Stale 定義：**

- 前端 LocalStorage 目前依 fetched_at age 將 24 小時以上標 stale、48 小時以上通常移除；terminal refresh_stopped 有不同保留分支。
- Edge forecast cache 的 usable 判斷主要為 fetched_at 48 小時內，refresh 判斷另看 6／24 小時與最近失敗時間。
- 診斷使用 `ageBucket`（lt_6h、6_24h、24_48h、gte_48h、unknown），不輸出實際 fetched_at 或完整預報日期。
- 「stale + hasWeather」是舊資料仍可顯示，不等於本次 Provider refresh 成功。
- 「refresh_suppressed」必須帶安全 reason；eligible／ineligible、recent_failure、long_range、not_allowed 等不可混用。

## 8. Trip 切換、頁面 reload 與 PWA restart

### 8.1 Trip 切換

在 useTripWorkspace selectedTripId 變更時記錄 `weather_trip_selection_changed`；ItineraryPage key 變更會 remount，必須觀察：

1. 舊 Trip page unmount。
2. 舊 Effect cleanup／pending targets。
3. 新 Trip page mount。
4. 新 Trip 的 LocalStorage cache lookup。
5. 新 Effect setup／target create／Edge invoke（若有）。
6. State commit 與 UI render。

每個事件使用 tripRef；不得用原始 Trip ID。

### 8.2 Reload／PWA restart

- Route Diagnostics active marker 在 LocalStorage，events／sessions 在 IndexedDB；一般 reload／PWA restart 預期能讀回同一 active session。
- 新 JS runtime 啟動時記錄 `weather_diagnostic_context_resumed`，並包含 session continuation 是否成功。
- 記錄 pageshow／pagehide／visibilitychange 與 standalone／serviceWorkerControlled／controllerState，與既有 PWA diagnostics 對照；不改動 PWA update 流程。
- PWA restart 後應看到同 sessionId、不同 bootRef、新 page mount、新 Effect generation；不得把 session resume 當成舊 component state 仍存在。
- 若 IndexedDB／LocalStorage 被清除、瀏覽器儲存被回收或 OS 強制終止，缺少最後事件是可預期限制；需由 export metadata 標示 session incomplete／truncated／write failure，不得補造事件。

## 9. 診斷紀錄缺失、寫入失敗與完整度

### 9.1 Recorder 健康狀態

沿用 DIAG-01 定義的共用 Recorder integrity 契約，不新增遠端儲存或第二套 fallback queue：

- 全部 domain 共用每個 Session 10,000 events 上限；不是每個 domain 各有 10,000。達上限即停止接受新事件並標示 `truncated`／`eventLimitReached`。
- Session／Export 必須分別提供 `attemptedEventCount`、`persistedEventCount`、`writeFailedCount`、`rejectedFieldCount`、`droppedEventCount`、`queuePendingCount`、`queueDrained`、`truncated`、`lastWriteErrorCode` 與 `integrityStatus`。
- `persistedEventCount` 以 IndexedDB 實際讀回為準；不得把 attempted／queued count 當成匯出筆數。
- IndexedDB 可讀時允許 best-effort partial export，並明確標示 `incomplete`／`write_failed`；IndexedDB 不可讀時標示 `storage_unavailable`。舊 schemaVersion 1 匯出保持可讀，新匯出使用 schemaVersion 2；不要求新增或變更 IndexedDB object store。
- 診斷寫入失敗不得阻止卡片保存、天氣顯示、cache 或業務操作；不得以 Console Log 代替結構化診斷，也不得把事件 fallback 寫入 Weather cache 或 Trip data。
- 不新增 localStorage 第二套事件佇列；只使用既有 Route Diagnostics IndexedDB 與共用 Recorder integrity metadata。

### 9.2 事件缺失判讀

| 缺失情況 | 判讀 |
|---|---|
| 無 session／session 未啟動 | 沒有診斷覆蓋，不得判斷事件未發生 |
| target_created 缺失但 target_excluded 存在 | 有明確排除原因 |
| target_created 後沒有 Edge invoke，且有 local cache reuse／inflight join | 正常未呼叫 Edge |
| target_created 後沒有 Edge invoke，也沒有 cache／inflight／offline／stop event | 前端診斷鏈缺事件，標記 incomplete |
| Edge ingress 有、candidate validation 無 | Edge 中途失敗或 log 缺失，不能推定 target rejected |
| provider dispatch 有、response／failed 無 | Provider attempt 結果未知或 Edge log 中斷 |
| Edge result 有、frontend map 無 | 前端 response mapping／Effect cleanup／diagnostic gap 待判 |
| State write requested 有、state committed 無 | React commit 未確認或 recorder 缺事件 |
| state committed 有、UI render rejected 有 | UI selector／showWeather／place/date gate 未通過 |
| State commit 有、render event 無 | UI observer 缺失或 render 未完成，不能判 UI 成功 |
| Session truncated=true 或 writeFailedCount>0 | 本次事件時間線不完整；不得作端到端 PASS |

## 10. 隱私、安全與資料白名單

### 10.1 允許記錄

- Session／operation／effect／correlation／target／providerGroup 的 opaque refs。
- cardRef／placeRef 等 Route Diagnostics session 內短代號。
- boolean、count、enum、duration、HTTP status、attempt、retry、cache age bucket。
- showWeather true／false、是否存在 weather payload、是否 match、是否成功 readback。
- Trip 切換使用 tripRef；PWA standalone、visibility state、Service Worker controlled／controller state。
- 安全錯誤碼與診斷完整度狀態。

### 10.2 禁止記錄

- 原始 Trip ID、Card ID、Place ID、使用者 ID、Email、參與者資訊。
- 地點名稱、地址、完整座標、旅程標題、卡片標題／描述、完整 daysData。
- 精確行程日期／到離時間；必要時僅記 forecastType、day index、time presence／changed boolean。
- API key、Authorization、JWT、session token、lease token、Secrets。
- Provider URL query、request／response body、完整錯誤文字、原始 SQL／RPC payload。
- Weather 數值本身（溫度、降雨機率、weather code）；只記 `hasWeather` 與欄位完整性布林值即可判斷顯示鏈。
- 任何能直接識別使用者或行程的資料。

### 10.3 Allowlist 原則

- 沿用 SAFE_DIAGNOSTIC_KEYS 的明確欄位白名單，但 v2 必須按 domain 驗證每個欄位的型別、固定 enum、字串長度、數值上下限及 nullability；不允許任意物件展開或任意巢狀 object。
- `operationRef`、`correlationId`、`effectRef`、`generation`、`tripRef`、`cardRef`、`placeRef`、`mountRef`、`targetRef`、`providerGroupRef`、`bootRef` 等關聯欄位放在共用 event envelope 頂層，不塞入 data。所有 opaque refs 必須由 cryptographically secure random source 產生；不得由原始業務 ID、業務欄位組合或 hash／fingerprint 推導。
- UUID v4 產生失敗時不得使用 timestamp／Math.random fallback 假冒 UUID；缺少必要 ID 時標示 correlation coverage incomplete，不得改變業務操作。
- Edge log function 僅接受固定 schema 的 scalar／enum／boolean／count／duration／HTTP status；targetRef／providerGroupRef 需驗證格式與長度。
- 事件測試必須以敏感假資料驗證輸出 JSON 不含上述禁止欄位與原始字串；被拒欄位必須反映在 `rejectedFieldCount`。

## 11. 正常、失敗、取消、重試及部分成功案例

| 案例 | 預期事件序列 | 最終判定 |
|---|---|---|
| A. 新卡 Weather 正常顯示 | setting/save → target_created → effect_setup → local_cache_lookup → edge invoke → Edge target result → response_mapped → cache_write → state_committed → ui_render_committed | target end-to-end PASS |
| B. LocalStorage fresh cache reuse | target_created → local_cache_lookup(reused_fresh) → state_committed → ui_render_committed；沒有 Edge invoke | 正常 cache reuse，不是漏呼叫 |
| C. LocalStorage stale display + refresh | local_cache_lookup(stale_display) → state commit stale → Edge invoke／refresh → response map → cache update → state commit fresh → UI update | stale 舊資料可先顯示，同時嘗試 refresh；refresh 結果另判 |
| D. Edge eligibility suppress | Edge validation → cache/eligibility decision(refresh suppressed) → target result(ineligible／long_range) → frontend map → state／UI status；若 ineligible 且無 usable weather，showWeather auto-disable flow | 沒有 Provider attempt 是預期分支；自動關閉另驗保存 |
| E. Provider 503 後 retry 200 | provider dispatch attempt 1 → response 503 → dispatch attempt 2 → response 200 → cache write/readback → target result | Provider retry success；不可把第一次失敗抹除 |
| F. Provider timeout／network failure | dispatch → failed(error code) → cache write failure marker／readback → target unavailable 或 stale retained → frontend state／UI | Provider failure；若舊 weather 顯示，標 stale fallback |
| G. Edge invoke timeout | invoke_started → invoke_failed(timeout) → target unavailable fallback → LocalStorage retry flag → state commit → UI status | invoke failure；沒有 Edge candidate result |
| H. Partial batch success | 同 batch 多個 target，Edge result 部分成功；逐 target response map 對成功／缺漏／mismatch 各自記錄 | 成功 target 可 PASS；失敗 target 各自判定，不以 batch overall success 蓋過 |
| I. Effect cleanup 後 response 到達 | effect_setup → request started → cleanup(cancelFlag=true, abort=false) → response_discarded | Effect stale response 被忽略；不能標 request aborted |
| J. Trip switch | old Trip page unmount → old Effect cleanup → trip selection change → new page mount → new Trip cache lookup／Effect → UI render | 新舊 Trip target 不得交叉寫入 |
| K. PWA restart | old session active → new boot/session resumed → page mount → cache lookup → Effect generation → state／UI | 同 session 延續；舊 React State 不應被假設保留 |




| L. showWeather auto-disable | Edge ineligible + no cached weather → auto_disable_evaluated → auto_disable_save_started → local Pending／rebase／cloud readback → auto_disable_save_completed | 只有最終欄位保存成功才判 showWeather 關閉完成 |
| M. showWeather rebase conflict | manual toggle → save → merge field resolved(conflict or cloud chosen) → cloud readback compare | 明確指出 showWeather 是否被 cloud／local 選擇或衝突保護 |


| N. Diagnostic write failure | business event occurs → recorder write failure counter → export integrity=write_failed | 業務流程不中斷；該次診斷不能宣稱完整 |
| O. Event limit reached | event limit event → session truncated → subsequent events absent | 本次 session 不符合端到端診斷 PASS |



## 12. 測試案例與驗收條件

### 12.1 Unit／contract tests

1. TargetRef 建立：同一 runtime target lifecycle 內保持穩定；place/date/time 改變或 reload／PWA restart 後建立新的隨機 targetRef；不得由原始 ID 或其 hash 推導。
2. Target builder：showWeather=false、place missing、invalid day/date 各自產生排除原因。
3. Local cache：fresh、stale、48h expired、target mismatch、refresh_stopped、long_range retry window、refresh_retry_required 均有正確 cacheDecision。
4. In-flight：same request reuse 與 same target Promise reuse 可區分；不重複計算 Edge invoke。
5. Batch mapping：Edge 回傳缺漏、duplicate、unknown targetRef、place/date mismatch 時，各 target 得到正確 fallback event。
6. Retry：waiting／WEATHER_CARD_NOT_FOUND 只重試一次；retryAttempt=1；provider 內部 attempt 與 client retry 不混淆。
7. Edge daily grouping：多張卡同 place/date 共用 providerGroupRef，但每張卡各有 targetRef result；Interval 每 target 結果仍可獨立追蹤。
8. Provider attempt：每次 fetch 都有 dispatch + response 或 failed；HTTP 200 但 payload invalid、DB write fail 均不得標 provider group success。
9. showWeather：手動 true／false、auto-disable、base/local/cloud rebase、cloud readback mismatch 都有獨立事件。
10. Typed sanitizer：未知欄位、錯誤型別、超長字串、超界數值及不在 enum 的值均被拒絕並計入 rejectedFieldCount；敏感欄位不出現在 export／Edge log。
11. Recorder：IndexedDB unavailable、quota／transaction failure、write queue error、全 Session 共用 10,000 event limit、partial export 均正確標示 integrityStatus，且不影響業務流程。

### 12.2 React integration tests

1. 新增卡片 showWeather=true，Effect 只啟動一次，targetRef 全鏈一致。
2. 修改 place／date／arrival／departure 後，舊 generation cleanup、新 generation setup，舊 response 不可寫入新 target state。
3. Effect cleanup 發生在 Edge response 前；response 到達後必須記錄 discarded，不可寫 LocalStorage／State。
4. Edge response 先到、State commit 後再 cleanup；應能辨識已 commit 的舊 generation，不可把它誤認新 generation。
5. LocalStorage cache reuse 不呼叫 Edge，仍可 State commit／UI render。
6. Offline branch：cache 有 weather 顯示歷史資料；無 cache 顯示 unavailable；兩者均不呼叫 Edge。
7. Edge batch partial success：一張卡成功、一張卡 unavailable；UI 各自呈現正確狀態。
8. UI selector place/date mismatch：state 存在但 render rejected，指出 mismatch 原因。
9. DOM node 已 render 但 hidden／zero-size：不得記 UI visible。
10. Trip switch：舊 Trip cleanup 與新 Trip mount 分離；不把舊 Trip response 寫入新 Trip state。

### 12.3 Save／showWeather integration tests

1. 使用者 checkbox false→true，保存後 local／cloud 值及 target creation 對應。
2. 使用者 checkbox true→false，保存後 Effect 不再建立該 target；舊 cache 不得被誤認為仍顯示。
3. Edge ineligible + no usable weather，auto-disable save 成功；事件完整記錄 before／after 與 cloud sync outcome。
4. Edge ineligible 但 cache 有 usable weather，不應自動 disable；UI 顯示歷史資料／狀態依現行規則。
5. Auto-disable save 與使用者同時修改 showWeather，rebase 必須記錄 field resolution；不得覆蓋較新使用者選擇。
6. Cloud readback 值與 Pending 不同，記錄 mismatch 並保持 BLOCKED，不宣稱同步完成。

### 12.4 Trip／PWA lifecycle tests

1. Trip A→B→A：sessionId 不變、每個 boot 內 tripRef 關聯正確、ItineraryPage mount／unmount 次序正確；不同 runtime 不以 ref 相同推定同一 Trip。
2. Browser reload：同一 session 恢復、新 bootRef、新 page mount、新 Effect generation 及新 targetRef；不得要求 targetRef 跨 boot 穩定。
3. PWA standalone restart：記錄 standalone=true、session resume、Service Worker controlled/controller state；建立新 bootRef／targetRef，不依賴舊 component state 或舊 runtime refs。
4. pagehide 不觸發的模擬強制終止：export integrity 需允許 incomplete，不可假設最後事件已寫入。
5. IndexedDB 被清除：新 session 不得假稱承接舊 session；既有資料不可被覆蓋。

### 12.5 明確驗收條件

設計實作完成後，至少符合：

- **Target coverage：** 每個建立的 target 都有唯一 targetRef，且能在前端 target create → cache／Edge decision → response map → state commit → UI render 之間逐筆對齊；任何無法對齊均標示 incomplete。
- **Effect lifecycle：** 每個 generation 有 setup；結束時有 cleanup 或明確 session termination；late response 能辨識 discarded／aborted／timeout。
- **Edge coverage：** 每個 Edge 接收 item 都有 validation result；每個 provider group 有 cache／refresh／provider／final result；每個 target 都有 result emitted。
- **Cache correctness：** LocalStorage cache、daily cache、interval cache、coordinate cache 各自獨立；fresh／stale／miss／suppressed／refresh／lease busy／readback 不混淆。
- **UI proof：** State commit 與 DOM render committed 分別有證據；UI PASS 必須滿足 showWeather、identity match、payload present、DOM connected、visible。
- **showWeather provenance：** 每次 true／false 變更可判斷是 user toggle、auto-disable、rebase、cloud readback 或其他明確來源。
- **Lifecycle continuity：** Trip switch、reload、PWA restart 可用同一 session 的事件順序還原；每次 reload／restart 使用新 bootRef 及新 runtime refs，不以時間或內容 hash 假配對。
- **Recorder integrity：** 全 domain 共用 10,000-event Session cap；export 提供 attempted／persisted／failed／rejected／dropped counters 及 integrityStatus；write failure／truncation 不得被宣稱為完整診斷。
- **Privacy：** 自動化測試確認沒有原始 Trip／Card／Place IDs、個資、座標、行程內容、token、API key、Provider body 或 Weather payload。
- **No remote schema expansion：** 不新增 DB、RPC、table、Edge logging service；Edge 僅沿用既有 Function structured logs。
- **No product behavior change：** 診斷事件不參與 Weather eligibility、retry、cache、State、保存或 UI 業務判斷。

## 13. 最小實作切片建議（供統合審查，不是實作授權）

| 切片 | 範圍 | 主要檔案 | 完成證據 |
|---|---|---|---|
| W-DIAG-1 Recorder contract | Route Diagnostics allowlist、targetRef mapping、write health／export integrity | `src/utils/temporaryRouteDiagnostics.ts`、相關 recorder tests | allowlist、sanitizer、IndexedDB failure、event limit tests |
| W-DIAG-2 Frontend target／Effect | target creation、generation、cleanup、cache decisions、batch response mapping | `src/components/ItineraryPage.tsx`、`src/services/weatherForecastService.ts` | React integration tests；每 target correlation |
| W-DIAG-3 Edge candidate／Provider | request targetRef、candidate validation、providerGroupRef、cache／lease／provider／result logs | `supabase/functions/weather-forecast/index.ts`、既有 Edge tests | Edge tests；provider attempts 能歸屬 providerGroupRef |
| W-DIAG-4 State／UI／showWeather | State commit、DOM render proof、manual／auto showWeather、rebase／readback | `ItineraryPage.tsx`、`itinerarySync.ts`、`useTripWorkspace.ts` | React integration tests；UI 與欄位來源可還原 |
| W-DIAG-5 Lifecycle／PWA | Trip switch、page lifecycle、session resume | `useTripWorkspace.ts`、`App.tsx`、Route Diagnostics recorder | reload／Trip switch／standalone restart tests |

切片只是交付分層；是否合併或調整順序由統合審查決定。不得因本文件提出切片就開始修改。

## 14. 統合後仍需確認的 Weather 專屬事項

共用 Event Envelope、ID 產生、Typed allowlist、10,000-event budget、Recorder integrity、partial export 與實作／部署授權統一由 DIAG-01 §11 定義，本文件不再重複提出不同版本。Weather 專屬待確認事項如下：

1. **Daily shared target：** daily 多張卡共用 place/date provider group 時，是否接受一個 providerGroupRef 對應多個 targetRef，並以逐 target result event 記錄 fan-out？（本設計建議接受。）
2. **UI proof：** 是否接受 State commit 與 DOM render 分開記錄，並以 DOM connected、non-zero rect、computed visibility 作 render proof；IntersectionObserver 僅作 viewport 補充？最終共用原則見 DIAG-01 §11.7。
3. **Effect cleanup：** 本設計保留現行業務行為，只診斷 cleanup 忽略 response；是否另開獨立設計評估真正 AbortSignal cancellation？本文件不預設修改取消行為。
4. **showWeather readback：** 是否只記錄欄位 boolean／match 與 version observed，不記完整 Trip／daysData？本設計建議採此最小資料量。
5. **Edge 診斷開關（已核准）：** 成功／cache／request `diagnosticOnly` events 必須同時符合既有 `WEATHER_DIAGNOSTICS_ENABLED` 環境旗標及有效診斷 Session／request correlation context；診斷關閉或 Session 無效時不新增這些事件。既有 error events 照常保留，不得改變 BUG039 行為，也不得把環境旗標擴大為全域共用開關。

實作授權、Edge 部署及其他跨線決策統一見 DIAG-01 §11.8；本文件不自行授權。

## 15. DIAG-01 核對後的 W-01 實際缺口（待補實作／驗證）

本節不是新增或重複定義診斷架構。共用契約以 [DIAG-01 §5–§12](DIAG-01-shared-diagnostics-architecture.md) 為準；Weather 專屬事件名稱、觸發位置及必要欄位以本文件 §5–§8 為準。本節只列出核對 DIAG-01、W-01 既有設計、目前程式及 V3.11.16 匯出後，仍未落實或尚未取得證據的項目。

### 15.1 已由 DIAG-01 定案，不得重複當成新規格

以下已是既有契約，後續實作只需遵循及驗收，不另造第二套：

- v2 event envelope、頂層 `operationRef`／`correlationId`／`effectRef`／`generation`／`targetRef`／`providerGroupRef`、安全隨機 opaque refs 及 runtime scope：DIAG-01 §5–§6。
- Weather target 建立／排除、Effect generation／cleanup、LocalStorage、逐 target Edge result／response mapping、Provider group、State commit／DOM render、showWeather 手動／自動／merge／readback：本文件 §5–§8，並由 DIAG-01 §7、§12.2 統合。
- `diagnostic_target_ref` 由前端逐 target 傳入、Edge 驗證格式後原樣回傳；Edge 以 `providerGroupRef` 關聯實際 cache／Provider group：DIAG-01 §8.2。
- 共用 typed allowlist、10,000 events cap、Recorder integrity／partial export、v1／v2 相容、隱私限制：DIAG-01 §9–§10。
- Session gating、Weather Edge `WEATHER_DIAGNOSTICS_ENABLED` 與有效前端 correlation 的雙重條件，以及不改既有 error logs：DIAG-01 §11.5；Weather Edge gating 已於 V3.11.16 落地，不列為本輪待補項。
- 不新增 DB／RPC／Provider fetch／成功後 Readback，不改業務 Eligibility／Cache／Retry／UI 行為：DIAG-01 §11.6、§14。

### 15.2 已由程式與 V3.11.16 證據確認的實作缺口

| 項目 | 現有程式／匯出證據 | 真正待補項（依既有契約） |
|---|---|---|
| Target 建立與跨層識別 | `ItineraryPage.tsx` 目前在收到 Edge 結果時才呼叫 `getRouteDiagnosticTargetRef()`；`weather_edge_invoke_started` 的 legacy wrapper 只把 `targetRefs` 第一筆提升到 envelope。V3.11.16 Edge request／response 沒有逐 target ref | 在 target 建立時產生並保存每個 targetRef；同一 ref 隨 request item 傳至 Edge、由 Edge 原樣回傳，再供前端 result／cache／State／DOM 事件沿用。批次事件不得假裝代表第一個 target |
| Edge item validation／result | Edge 目前只有 `weather_request_received` 的批次 item count；候選驗證、batch limit、daily／interval mapping 沒有逐 item 的診斷事件，response 也未回傳 `diagnostic_target_ref` | 依 W-01 §5.4 實作既定 `weather_target_validation_result`、`weather_target_result_emitted` 及 response ref echo；不新增 request、RPC 或資料讀取 |
| Eligibility reason | `getDestinationLocalEligibility()` 已計算具體 eligibility；`interval_cache_decision` 只輸出 cache hit/miss、refresh required/suppressed 等欄位。V3.11.16 14 筆無法區分 `long_range`／`date_passed`／`arrival_passed` | 在既有 cache decision event 補上 DIAG-01 typed allowlist 可接受的 eligibility enum／安全 reason 與必要 bucket；不改 Eligibility 判斷 |
| Provider group 關聯 | Edge 已有 coordinate／daily／interval cache、lease、Open-Meteo dispatched／response／failed logs；目前沒有依 W-01 契約把實際 group 與 target refs 串起來 | 沿用既有 logs，補既定 `providerGroupRef` 及 targetRef 關聯；明確保留 `destination_timezone` 與 `daily`／`interval` forecast stage 區別，不重建 Provider logger |
| 前端 result mapping | 已有 `weather_target_result_received`，但將 `ineligible`／`long_range` 合併成 `skipped`；result correlation 依賴 response 的 `trace_id`。V3.11.16 14 筆均為 skipped | 沿用／調整既有事件以保留原始安全 result enum、targetRef、providerGroupRef、identity match、result presence；不得把不同 Edge 結果折疊 |
| Effect generation／response disposition | 有 `weather_effect_setup`／`cleanup`，但 setup 未記 generation／dependency；cleanup 固定記 `target_signature_changed`；response callback 在 cancelled 時直接 return，沒有 discard event | 依 W-01 §5.2／§6 補 generation、replacement reason、pending target 數及 response discarded／consumed 證據；`networkAbortRequested` 只能反映實際 AbortSignal，不可把 cleanup 說成網路取消 |
| LocalStorage cache | 已有逐 item `weather_local_cache_reused`／`weather_local_cache_skipped` 事件，但未帶 targetRef／cardRef／placeRef；沒有獨立 write outcome | 沿用現有 lookup 事件並補既定 opaque refs；補 LocalStorage write 成功／失敗結果、payload presence／age bucket；不增加 cache read 或 DB query |
| React State | 現有 `weather_state_write` 是 aggregate event，呼叫 setter 後即記 `stateCommitted=true`，沒有 React commit 後的逐 target 證據 | 依 W-01 §5.6 將 setter 前 request 與 React commit 後 state proof 分開，逐 target 關聯同一 targetRef |
| DOM／UI proof | `weather_ui_render_consumed` 只在 weather state entry 存在時記錄；`resultPresent` 有檢查 forecast，但 `visible=true`、`hasWeather=true` 是固定值，且沒有 targetRef／DOM connected／rect／computed visibility proof | 依 W-01 §5.6／DIAG-01 §11.7、§12.2 記錄實際 payload、identity、DOM 與 visibility；不得以固定常數或 render function 執行代替 DOM commit |
| showWeather provenance | 目前未見 Weather 專屬手動 toggle、save、auto-disable、merge field resolution、cloud readback 的診斷事件 | 依 W-01 §5.7 記錄既有保存／rebase 流程實際發生的來源與結果；只觀測既有流程，不增加 readback |
| Trip／PWA lifecycle | 有一般 Session resumed 及 ItineraryPage mount/unmount 基礎事件；W-01 尚未能以 tripRef／mountRef／Effect generation 證明 Trip A→B→A、cache restore 與新 runtime | 依 W-01 §5.2、§8 補足 Weather 關聯欄位與 lifecycle evidence；不要求 pagehide 一定存在，也不修改 PWA 更新行為 |

### 15.3 Recorder／allowlist 的既有契約與本次證據限制

- DIAG-01 §9 已要求 typed allowlist、`rejectedFieldCount`、integrity 狀態及 partial export；目前程式已有總數計數及 `integrityStatus=incomplete` 判定。
- V3.11.16 的 `rejectedFieldCount=2008` 只能證明欄位被拒絕，不能證明 2008 筆全屬 Weather。DIAG-01 沒有核准「按 domain／event／key 分類」作為共用 Export schema 的必要欄位，因此本節不把該分類擅自列為 Accepted 規格。
- W-01 實作驗收必須先以既有 sanitizer／allowlist 測試，確認本節 §15.2 所需 Weather 欄位及 enum 可被接受，且不得把原始敏感值寫入事件。若仍無法判定 2008 筆來源，應將其列為 Recorder 層的獨立證據限制；若要擴充分類計數，另列 Proposed，不得混入本次既定 Weather 最小缺口。

### 15.4 Edge logs 的責任邊界與驗證

- 前端 JSON export 與 Supabase Edge structured logs 依 DIAG-01 §3.2／§8.1 是兩個獨立來源；JSON 不承諾包含 Edge logs，也不新增 aggregator。
- 使用者只需提供既有本機 JSON。Edge logs 的查詢、`correlationId`／`edgeRequestId` 對照及 retention／sampling／query coverage 核對由工程端執行；不得要求使用者自行查 Dashboard、SQL 或人工 join。
- 平台自動 invocation log、Function 自訂 log、`execution_id` 與 `correlation_id` 的可查閱性須分別驗證。DIAG-01 已確認單筆 execution detail 可顯示 Function logs，但尚未證明自訂 Weather events 在實際 Session 下可完整查閱，也未證明整段查詢窗口完整。
- 缺少 Edge event 一律依 DIAG-01 §8.5 標示 `edge_ingress_not_observed`／`not_observed`；未證明 log coverage 前不得推論該階段沒有執行。

### 15.5 W-01 最小完成條件

診斷補強只需落實 §15.2 的既定缺口，並通過下列驗收；不得藉此新增診斷架構或業務行為：

1. 每個 target 在建立時取得獨立隨機 targetRef，從前端 request item、Edge validation／result、response mapping、LocalStorage、State commit 到 DOM render 可逐筆對齊。
2. Eligibility 的實際結果能由既有 Edge log 分辨；cache／lease／Provider 事件沿用現有紀錄並可按 providerGroupRef 關聯。
3. Effect cleanup、response discard、State commit 與 DOM render 能分開判讀。
4. showWeather 手動／自動／merge／既有 readback 的欄位來源可追溯。
5. JSON export 的 integrity 與 Weather typed fields 通過既有 DIAG-01 驗收；Edge logs 由工程端獨立核對。資料缺失時明確標記 incomplete／not_observed。
6. 不新增 DB、RPC、Provider fetch、成功後 Readback、遠端診斷儲存或匯出入口；不改 Weather 業務邏輯、Cache、Eligibility、Retry、showWeather 行為或 UI。

### 15.6 補強完成後的使用者操作

1. 在既有 VersionInfoModal 診斷入口開啟 Session。
2. 在同一 Trip 依序新增／保存卡片，重現舊卡片天氣未立即顯示、後續新增卡片後才恢復的現象。
3. 關閉診斷 Session，使用既有入口匯出 JSON，提供給工程端。

使用者不需自行查 Dashboard、SQL、Edge logs 或整理多份資料。工程端依 JSON correlation 與 Edge execution 查詢既有 logs；若平台保留／查詢限制使證據不可得，明確回報 `not_observed` 與平台限制，不要求使用者補抓不存在的歷史資料。



## 16. 範圍排除與完成狀態
- 不重新調查 BUG039 文件 117 的 fresh-cache remount 去重；僅沿用其既有雙層診斷與 shared correlation 經驗。
- 不將 W-01 擴大為全面 Weather 效能、Provider SLA、帳務或資料庫權限審查。
- 不新增資料庫、RPC、table、遠端 log service、第三方監控平台或新的診斷匯出入口。
- 不修改 Weather 業務邏輯、cache lifetime、retry policy、eligibility、showWeather 產品行為或 UI 文案。
- 原設計階段不授權修改程式／測試、DB、Secrets、Edge Function 或部署；使用者於 2026-12-02 另行核准本機診斷程式／測試補強（詳 §17），不包含正式部署、DB／Secrets／Cron 或 commit／push。
- 本文件已依 DIAG-01 對齊共用 v2 event envelope、識別碼、random opaque refs、typed allowlist、10,000-event shared cap、integrity／partial export 及 Edge 邊界；Weather 專屬事件與因果鏈保持不變。
- BUG039 文件 117 的 fresh-cache remount 去重與既有診斷行為不在本設計修改範圍；不得因共用 Recorder 提案重複設計或改變 BUG039 業務行為。
- **共用設計部分已 Accepted（2026-12-01）**，以 DIAG-01 明列核准範圍為準。Weather 專屬事件設計沿用本文件；使用者於 2026-12-02 另行核准 W-01 本機診斷程式／測試補強，已完成本機實作與驗證；正式 Edge 已依使用者 2026-12-02 發布授權隨 V3.11.17 部署（weather-forecast ACTIVE v21）；新 Session 端到端實證仍待完成。W-01 根因調查仍維持 BLOCKED，本文件與 instrumentation 核准不等於 W-01 PASS，也不代表 W-02 可開始。

## 17. 2026-12-02 診斷缺口補齊實作與部署狀態

### 17.1 已實作的觀測鏈
- 前端於 Weather target 建立時先產生 opaque targetRef，隨 request item 傳送；Edge 逐 item 驗證並 echo，前端另記錄 targetRefEchoed，不以本機 ref 假裝 Edge echo 成功。
- Edge 對每個合格／拒絕 target 記錄 validation result；daily／interval cache decision 記錄 eligibility reason 與 providerGroupRef；Provider fetch logs 沿用同一 provider group ref；Edge response 逐 target 回傳 target／provider refs。
- 前端 LocalStorage cache decision 與 write result 逐 target 記錄；Effect setup／generation replacement／cleanup 記錄 generation、target count、pending target count 與 abortRequested=false；晚到 response 記錄 discarded，不寫入 cache／React state。
- React State setter 與實際 weather_state_committed 分開；UI 事件在 DOM ref commit 後讀取 isConnected、bounding rect、display／visibility／opacity，不再硬寫 visible／hasWeather。
- showWeather 記錄手動切換、ineligible auto-disable 保存結果、sync merge resolution，以及既有 Cloud readback 的欄位 equality；不新增 readback query。

### 17.2 驗證與限制
- 已新增 Weather Edge per-target integration test：涵蓋 accepted／rejected target、targetRef echo、providerGroupRef、cache decision、result event correlation 與敏感資料不外洩。
- 已新增前端 request test：驗證 targetRef 在送出前建立、Edge echo 被明確比對，並涵蓋 Route invoke error 的 HTTP Response context 保留。
- 已通過 deno check（weather-forecast／travel-route）、相關 Deno diagnostics tests、Recorder／Weather request tests、Weather／Route static verification、TypeScript、lint、production build 及 docs links；完整命令與結果記於 W-01 階段紀錄。
- React State／DOM visibility 已在 2026-12-02 Android PWA Session 對六個 unique target 完成首輪端到端驗證；但本 Session 沒有 Trip switch／remount／PWA restart，showWeather merge／readback event 也未出現，不能視為 rebase／lifecycle 驗收完成。Edge logs 的正式環境 retention／sampling／查詢完整度仍待實際核對。
- **W-01 根因調查仍 BLOCKED**：本 Session 證明兩個 stored_card_mismatch 經 retry 後成功，且六張卡最終 visible；它沒有重現持續至 Trip-return 才恢復的原始症狀。需完成 §18 的診斷精度補強評估及 R1 Trip A→B→A 實機驗收，才可判斷是否找到完整根因；不得開始 W-02。
- 本輪未新增 DB／RPC／Provider fetch、未改變 Weather 業務行為，未修改 DB／Secrets／Cron。主要診斷補強已隨 V3.11.17 部署；§18 後續 refinement 尚未核准實作。

## 18. 2026-12-02 V3.11.17 Session 後的 W-01 診斷缺口再評估（Proposed）

本節是依 V3.11.17 Android PWA Session 與目前 develop 程式碼核對後的診斷精度建議，不改寫 DIAG-01 已 Accepted 的共用契約，也不代表已授權實作。

### 18.1 本次 Session 已證明可用的鏈路

- 六個 unique targetRef 可跨前端／Edge result 對齊；providerGroupRef 能隨成功結果回到前端。
- LocalStorage write／fresh reuse、per-target State commit、DOM connected／computed visibility 已有實際事件證據。
- 兩個 stored_card_mismatch target 經一次 retry 後成功；六張卡最後均 fresh 且 visible。
- 五次 Effect cleanup 均 pendingTargetCount=0，沒有 response_discarded；本 Session 不支持 cleanup 丟棄 response 是本次失敗原因。

### 18.2 缺口調整優先級

| 優先級 | 缺口 | 建議調整 | 預期效益 |
|---|---|---|---|
| P0 | generation number 被 UUID-only refs sanitizer 拒絕 | 依 DIAG-01 將 generation 分離為 bounded integer 驗證；加 persistence/export regression | 恢復 Effect／State／UI 世代關聯，避免 rejectedFieldCount 持續污染 |
| P0 | toggle operationRef 未延續到 Save／target；新卡 toggle 時 cardRef 可能不存在 | 一次 create/edit 共用 parent operationRef；Save 完成後帶上最終 cardRef／tripRef，傳至 target_created | 直接串起使用者設定、Save RPC、雲端保存與 Weather target |
| P0 | stored_card_mismatch 折疊多種候選失敗原因 | 從同一次已讀取的 Trip snapshot 增加安全 validation subreason enum；不新增 DB read、不改驗證結果 | 分清 card_missing、show_weather_false、place/date mismatch 等原因 |
| P1 | target_created／UI render 缺 effectRef／generation | 傳遞既有 Effect context 至 target 建立、dispatch 與 UI render | 精確定位哪個 generation 建立 target、哪個 generation 完成 render |
| P1 | 同 correlationId 的首次 POST／retry 缺 per-POST 關聯 | 沿用 DIAG-01 edgeRequestId per POST，讓 Edge response／structured log 可回傳或關聯該 ID | 不再只靠 timestamp 配對 retry |
| P1 | showWeather merge／readback 只記部分結果 | 補既有流程已取得的 base/local/cloud boolean、chosenSource／conflict、expected／actual、version、operationRef；不新增 readback query | 定位欄位在 Pending／rebase／Cloud readback 哪個階段改變 |
| P2 | auto-disable 未保存 localSaved／cloudSynced | 直接記錄既有 onSaveTripDetail 回傳的 local／cloud outcome | 避免把 Promise resolve 誤判為完整雲端同步，不新增 readback |
| P2 | DOM visible 不代表位於 viewport | 若實際症狀仍涉及畫面位置，再加一次性 IntersectionObserver；非首輪必要 | 區分 DOM 已 render 但不在視窗與 render failure |

### 18.3 最小重現與判定

- **R1 原始症狀：** 單張新卡保存後靜置 5 秒；若仍未顯示，只做一次 Trip A→B→A，找出首次 cache restore、State commit、render 或 Edge request 的變化。
- **R2 Effect signature：** 另一 Session 先新增一張卡並確認 Weather 狀態，再新增第二張；只觀察 target signature 改變是否使第一張卡重新 cache reuse／State commit／render。不得與 R1 Trip switch 混合。
- 每張卡以第一個未通過階段定因：target eligibility → Edge validation → response mapping → LocalStorage → React State → DOM render。Edge accepted 不代表 UI success；DOM visible 不代表 Trip reload／restart continuity 已通過。

### 18.4 驗收界線

1. generation 以 integer 保存且不增加 rejectedFieldCount；effectRef／generation／targetRef 能串起 target 建立至 UI render。
2. 一個 operationRef 串起 manual toggle、卡片保存結果及 target；Save／target 有可核對的 tripRef、cardRef。
3. Edge 能區分 stored_card_mismatch 的安全子原因，不改既有驗證結果。
4. 同一 Session 可還原 Trip A→B→A 的 cleanup、new mount、cache restore、request 與 render；需要 restart 時再驗證同 sessionId／new bootRef。
5. 不新增 DB／RPC／query／Provider fetch／成功後 readback，不改 Weather eligibility、cache、retry、showWeather 業務行為或 UI。

**狀態：** §18 為 Proposed diagnostic refinement，需依使用者明確授權才可進行程式／測試變更。W-01 根因調查仍 BLOCKED；不得開始 W-02。

### 18.5 具體修改工作包與檔案邊界（Proposed）

本節把 §18.2 的缺口轉成可執行的最小修改範圍。列出的程式／測試檔是審查與未來實作的預定落點，不代表已修改或取得實作授權。正式實作前仍須依 DIAG-01 Accepted 契約及 dagi-01 整合審查結果確認。

| 工作包 | 優先級 | 預定檔案 | 允許的最小修改 | 不得順帶修改 |
|---|---|---|---|---|
| WP-01 Typed refs | P0 | `src/utils/temporaryRouteDiagnostics.ts`；`scripts/test-weather-diagnostic-recorder.mjs` | 將 v2 envelope refs 由一律 UUID 驗證改為依欄位型別驗證；opaque refs 仍須 UUID v4；`generation`／`previousGeneration`／`nextGeneration` 以既有 bounds 驗證整數；持久化及 export 保留原值 | 不改 schemaVersion、Session lifecycle、event cap、partial export、其他 Route／Map refs 語意 |
| WP-02 Parent operation continuity | P0 | `src/components/ItineraryPage.tsx`；必要時 `src/App.tsx` save callback 邊界；`src/hooks/useTripWorkspace.ts`；`src/services/weatherForecastService.ts`；對應前端測試 | 卡片 create/edit 操作建立一個 parent operationRef；manual toggle、Save start／completion、已存在的最終 tripRef／cardRef、Weather target_created 沿用同一 ref。新卡在取得正式 card identity 前不得假造 cardRef；在 Save 後補上 | 不增加 Save RPC、遠端 readback、資料欄位或新的儲存通道；不改 Save／rebase／Pending 行為 |
| WP-03 Effect-to-target context | P0/P1 | `src/components/ItineraryPage.tsx`；`src/services/weatherForecastService.ts`；`scripts/test-weather-request-diagnostics.mjs` | 將已存在的 effectRef、generation、tripRef 透過 Weather request context 傳到 target_created／target_dispatched；同一 targetRef 延續至 response、LocalStorage、State commit、DOM render；UI render 補既有 effectRef | 不另建 Effect、不得改 dependencies、cleanup、request cancellation、cache lifetime 或 State 更新流程 |
| WP-04 Edge validation subreason | P0 | `supabase/functions/weather-forecast/index.ts`；`supabase/functions/weather-forecast/diagnostics.test.ts` | 把既有單次 Trip snapshot 驗證結果改為「候選值＋安全 reason」；至少區分 day_missing、card_missing、invalid_card_data、show_weather_false、place_missing、place_mismatch、forecast_date_mismatch，另保留 time_snapshot_mismatch；日誌僅記安全 enum | 不新增 Trip SELECT／DB read、RPC、表欄位；不改 accepted/rejected 結果、HTTP response 業務語意或 forecast dispatch |
| WP-05 Per-POST edgeRequestId | P1 | `src/services/weatherForecastService.ts`；`supabase/functions/weather-forecast/index.ts`；`supabase/functions/weather-forecast/diagnostics.test.ts`；`scripts/test-weather-request-diagnostics.mjs` | 每次實際 functions.invoke POST 產生一個 edgeRequestId；同一 POST 的 batch items／Edge ingress／structured log／response event 共用；retry POST 使用新 ID，logical correlationId 仍保持不變 | 不增加 HTTP POST，不將每張 target 誤作獨立 POST；不取代 correlationId 或 Supabase execution_id |
| WP-06 showWeather provenance | P1 | `src/components/ItineraryPage.tsx`；`src/hooks/useTripWorkspace.ts`；`src/utils/temporaryRouteDiagnostics.ts`；相關 Recorder／Hook regression | manual change 記 previous／next；merge 只記現有 base／local／cloud(latest)／resolved 布林、實際選擇來源及 conflict；既有 readback 記 expected／actual、已取得的 version 及 operationRef | 不增加 readback query；不得記錄完整 Trip/Card payload、名稱、地點或使用者資料 |
| WP-07 Auto-disable save outcome | P2 | `src/components/ItineraryPage.tsx`；前端測試 | 對既有 `onSaveTripDetail` 回傳值記錄 `localSaved`／`cloudSynced`，區分 Promise resolved 與實際保存結果 | 不增加保存或查詢；不改 auto-disable 條件及 showWeather 業務行為 |
| WP-08 Viewport observation | Conditional P2 | 僅在 R1 證實 DOM connected／computed visible 但實際畫面仍不可見時，才評估 `src/components/ItineraryPage.tsx` 及 DOM 測試 | 如確有必要，使用一次性 viewport intersection 證據 | 不列入第一輪必做；不以此擴成 UI 重構或長期 observer |

**依賴順序：** WP-01 先完成，避免後續事件再遺失 generation；WP-02 與 WP-03 共用 parent／Effect context，先由 dagi-01 確認 operationRef scope 與 save callback 傳遞方式，再實作；WP-04 可獨立使用同一份已讀 Trip snapshot；WP-05 接續既有 DIAG-01 edgeRequestId 契約；WP-06／WP-07 只補既有值。WP-08 僅由 R1 結果決定。這些工作包不是新增主線編號，也不改變 W-01／W-02 的先後規則。

### 18.6 TDD 驗收規格（RED → GREEN → REGRESSION）

每個工作包必須先增加／調整測試並確認測試在舊行為下以預期原因 RED，再做最小實作至 GREEN；不得先改程式再補一個只驗證新程式的測試。

| 工作包 | RED：先寫入的失敗測試 | GREEN：實作後必須成立 |
|---|---|---|
| WP-01 | Recorder 測試輸入有效 UUID refs 加上 `generation=1`、`previousGeneration=0`、`nextGeneration=1`；現況應證明 numeric refs 被拒絕；另測負數、小數、超界值及 UUID 格式錯誤 | 有效 generation 以 number 保存在 event envelope、IndexedDB 及匯出 JSON；合法 opaque refs 仍通過；非法 numeric/ref 依 typed contract 被拒絕；有效欄位不增加 rejectedFieldCount；無敏感值洩漏 |
| WP-02 | 前端整合測試由未保存 draft 開始，切換 showWeather 後保存；先驗證目前 toggle operationRef 無法出現在同一操作的 Save／target 事件；另測兩張卡並行操作 | 同一卡片操作的 toggle、Save started/completed、target_created 使用相同 parent operationRef；保存後的 tripRef/cardRef 正確；新卡在身份未建立前 ref 可缺省、建立後補齊；兩個操作不互相污染 |
| WP-03 | request-service 測試建立 Effect generation N target，並讓 Effect 替換或 callback 延遲；驗證 target_created／dispatch 及最終 UI 事件目前缺 context 或世代錯置 | 同一 targetRef 的 create／dispatch／response／cache／State／DOM 事件帶相同 effectRef、generation、tripRef、cardRef；替換後舊 callback 依原有 stale guard 被捨棄且記錄正確 disposition；不得把 cleanup 誤記成實際 network abort |
| WP-04 | Edge 單次 snapshot fixture 分別建立 day missing、card missing、invalid card、showWeather=false、place missing／mismatch、date mismatch、time mismatch、valid；先驗證現況 broad reason 無法區分 | 各拒絕 case 回報指定安全 enum，valid 仍 accepted；驗證判斷與 response status 與舊業務邏輯等價；同一請求的 Trip read 次數不增加；日誌／錯誤不得含 raw trip/card/place ID 或內容 |
| WP-05 | 前端 invoke mock 設定首次 POST 回傳需 retry 的結果，再讓 retry 成功；斷言兩次 POST 目前沒有不同 per-POST ID | 每次實際 POST 有唯一 edgeRequestId；同一 POST 內所有 batch items、Edge event、response mapping 對應同一 ID；retry ID 不同、logical correlationId 相同；targetRef 不因 retry 而重建；不增加 POST 數 |
| WP-06 | Hook／component 測試分別安排 manual toggle、local/cloud merge 衝突、既有 readback match／mismatch；先驗證輸出事件缺少比較兩側的欄位或操作關聯 | 事件完整保留已存在的 boolean provenance：manual previous/next、merge base/local/latest/resolved 與 chosen source/conflict、readback expected/actual/version/operationRef；未發生的 readback 不得補造事件 |
| WP-07 | auto-disable 測試讓既有 save callback 分別回傳成功同步、僅本機保存、保存失敗；驗證目前事件無法區分 | 事件精確記錄既有回傳的 localSaved/cloudSynced，且保存呼叫次數、auto-disable 條件與使用者可見行為不變 |
| WP-08 | 僅在 R1 有明確 viewport 證據缺口時才新增測試 | 有 IntersectionObserver 時可分辨 intersects／not-intersecting；不支援／未觸發時標示 not_observed；不影響 DOM visibility 原有判定 |

**共通 negative／regression 測試：**
- 診斷 Session 未啟動或診斷停用時，不產生新增的 diagnostic-only events；Weather request、cache、retry、UI 結果與 Edge response contract 不變。
- typed allowlist 對敏感 key／值維持拒絕；不得記錄 raw tripId、cardId、placeId、place name、地址、座標、token、authorization、request body 或天氣 payload。
- 已有 Route／Map／Trip Editor v2 event refs、v1 匯出相容性、event cap、partial export、queue drain／integrity、BUG039 fresh-cache 行為均需回歸，不可因修正 generation sanitizer 而破壞。
- Edge validation 僅允許增加安全診斷 reason；拒絕／接受結果、cache、lease、provider dispatch 次數及 Weather response 業務資料不得改變。

### 18.7 預定測試檔與執行命令

先沿用既有測試位置，不另建重複測試架構：

| 測試範圍 | 預定測試檔 | 已存在的 package script |
|---|---|---|
| Recorder typed refs／persistence／export | `scripts/test-weather-diagnostic-recorder.mjs` | `npm run test:weather-diagnostic-recorder` |
| Front-end target／effect／operation／POST correlation | `scripts/test-weather-request-diagnostics.mjs`，必要時擴充既有 component／Hook harness | `npm run test:weather-request-diagnostics` |
| Edge validation subreason／edgeRequestId／privacy | `supabase/functions/weather-forecast/diagnostics.test.ts` | `npm run test:weather-edge-diagnostics` |
| 現有 Weather 行為與相容性 | 既有 Weather regression suites | `npm run test:weather-request-dedupe`、`npm run test:weather-timezone-eligibility`、`npm run verify:weather-request-diagnostics`、`npm run verify:v3101-weather-forecast` |

TDD GREEN 後的整合閘門：`npx tsc --noEmit`、`npm run lint`、`npm run build`、`npm run verify:docs-links`，並執行上述相關 Weather tests。Edge 型別檢查須依專案既有 Deno cache／權限環境執行，至少覆蓋 `supabase/functions/weather-forecast/index.ts` 及其 diagnostics tests。命令結果需附實際 exit code／摘要；未執行不得標示 PASS。完整 `npm run build` 已涵蓋大量專案驗證，若因既有工作樹的其他主線變更失敗，需分清失敗來源，不得擅自修改其他主線修復。

### 18.8 Android PWA 實機驗收（程式測試通過後）

- **R1：** 單一 Session、單張新卡、showWeather=true、儲存後靜置 5 秒；若天氣仍未出現，只執行一次 Trip A→B→A。按 targetRef／operationRef／effectRef／generation／edgeRequestId 找出最早斷裂階段；若症狀未重現，記錄 not_reproduced，不以人工重複操作製造其他干擾。
- **R2：** 全新獨立 Session，先建立並確認第一張卡 Weather 正常，再新增第二張卡；檢查 signature 改變後第一張卡仍能沿原 target 正常 cache reuse／State commit／render。不得與 R1 的 Trip switch 混在同一 Session。
- 若後續確有 PWA restart 驗收需求，另建立明確操作步驟，核對同 sessionId／new bootRef；不得把一般頁面 unmount 當作 PWA restart。
- 端到端證據需包含 JSON integrity、target／operation／effect／POST 關聯完整度，以及工程端可取得的同窗 Edge structured logs。Edge coverage 未確認時，缺少事件標為 `not_observed`，不得當成未執行。

### 18.9 整體驗收／完成定義

本輪 Proposed instrumentation refinement 只有在以下全部成立時才可標記 implementation PASS：
1. WP-01 至 WP-06 的必要 P0／P1 測試 RED→GREEN，WP-07 依核准範圍完成；WP-08 只有符合觸發條件才納入。
2. 所有有效 generation／opaque refs 可在 JSON persistence/export 還原；預期欄位不再造成 rejectedFieldCount；Recorder integrity／queue 狀態如實反映。
3. Weather target 的 parent operation、Effect 世代及每次 POST 可分別追溯，retry 不會覆用 edgeRequestId，也不會更換邏輯 targetRef。
4. Edge validation subreason 由同次 Trip snapshot 計算，沒有新增 DB read；安全 enum 可區分拒絕原因但不改既有業務結果。
5. showWeather provenance 僅取自既有流程中的已知值；未執行的 readback 不造事件。
6. 所列 TypeScript、lint、相關 Recorder／Weather／Edge tests、整合 build 均以實際結果 PASS。
7. Android R1／R2 分開驗收；原始 Trip-return 症狀若未重現，W-01 仍不能因 instrumentation PASS 而結案。

**W-01 根因完成條件仍獨立於本節程式測試：** 必須取得能判定原始故障第一個未通過階段的 R1 證據，並完成同窗 Edge logs／lifecycle 核對。診斷工具補強 PASS 不等於根因已確認；W-01 在根因證據不足時仍 BLOCKED，不開始 W-02。

### 18.10 實作邊界、審查要求與授權狀態

- 本文件僅提出 Proposed 工作包；在 dagi-01 整合審查及使用者後續明確授權前，不修改任何程式、測試、Edge Function 或部署元件。
- 不新增資料庫 schema／migration／RPC／table／遠端 log service／Provider fetch／成功後 readback；不改 Weather eligibility、cache、retry、showWeather 行為、UI 文案或 BUG039 的既有行為。
- 不將 DIAG-01 已 Accepted 的 v2 envelope、opaque refs、edgeRequestId、typed allowlist、Session gating 重新定義；本節只落實 W-01 目前程式與已 Accepted 契約的落差。
- dagi-01 應優先審查：WP-02 parent operationRef 穿越 save callback 的生命週期及併發隔離；WP-03 Effect context 是否可在不改 Effect dependencies 的前提傳遞；WP-04 validation subreason 是否完整且只用同一 Trip snapshot；WP-05 edgeRequestId 與實際 Edge execution 的關聯方式；WP-06 僅使用既有 merge/readback 值是否足夠。
- 審查若要求擴大範圍、改變 DIAG-01 Accepted 契約或新增遠端讀取，應退回重新決策，不可直接併入本次工作包。
- **目前狀態：Proposed／待 dagi-01 整合審查／未授權實作。** W-01 根因調查仍 BLOCKED；本節完成文件化不構成實作 PASS，也不授權開始 W-02。
