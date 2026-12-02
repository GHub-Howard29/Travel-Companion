# M-01 — Route 端到端診斷補強設計

- **文件狀態：** 部分 Accepted（2026-12-01）：DIAG-01 已核准的共用格式、隱私、Recorder 完整性、診斷開關主動啟動 Session、Route POST action log、JSON body correlation、Provider attempt 記錄及不主動查詢 Billing 適用於本文件；僅 Edge log 保留／取樣／查詢完整度仍待核對。**不構成實作或部署授權。**
- **所屬主線：** M（Map），作為 M-01 調查的獨立設計附件。
- **設計日期：** 2026-12-01
- **基準版本：** V3.11.14 Route Diagnostics、travelRouteService、travel-route Edge Function、現行 itinerary persistence／Trip hydration。
- **目的：** 建立可由單一使用者操作追蹤至 Provider、前端採用、雲端保存及重新載入的證據鏈。
- **核准邊界：** 本文件只定義診斷設計。不得據此修改程式、測試、Edge Function、資料庫、權限、Secrets、部署或 Git；須待統合審查及明確核准後另開實作工作。

## 1. 設計目標與不可變更事項

### 1.1 必須能回答的問題

1. 哪個前端操作產生 Route request，使用哪個 trace ID？
2. Edge 是否收到該 request？收到後實際走到哪個 action／分支？
3. Cache 是初次命中、等待 Reservation 時再次命中，還是 miss？
4. Reservation 是否取得、等待多久、是否 timeout／busy？每日 query slot 是否取得？
5. Google Routes API 的 fetch 實際執行幾次？每次是否收到 HTTP response、HTTP status、是否 timeout／network error？
6. 是否發生 Transit daytime fallback？第二次 Provider dispatch 的直接原因為何？
7. Edge 是否成功回傳？前端是否收到？收到後是採用還是忽略？忽略原因為何？
8. Estimate 何時建立、附加到哪個匿名化路段、被何種條件失效或清除？
9. Estimate 是否進入本機 Pending／Save payload？Save RPC 是否回報 saved=true、版本及 updatedAt？
10. 後續雲端讀回與 Trip hydration 最終採用 Cloud 或 Local？讀回的 Estimate 是否與保存時相同？

### 1.2 固定限制

- 沿用現有 temporaryRouteDiagnostics 的本機 IndexedDB session、手動匯出 JSON、事件白名單及既有管理入口。
- Edge 端只使用現有 Supabase Edge Function 平台日誌輸出結構化事件；不建立診斷資料表、不新增 RPC、不自動上傳 Route DEBUG、不新增遠端診斷資料庫。
- 不擴大 Supabase 權限，不讀取或記錄 Secret、API key、Authorization、Lease token。
- 不改 Route 計算規則、Cache key／TTL、Reservation TTL／等待策略、每日 query slot 限制、Transit fallback 條件、失敗處理或 UI 行為。
- 不因診斷而重複呼叫 Google Routes API；每個事件只能觀察既有執行，不得觸發新的業務請求。
- 不把 Edge POST、PostgREST RPC、Reservation claim、Provider fetch 或計費請求混成同一個數字。
- 診斷關閉時，前端不產生本機事件、不傳送診斷 correlationId；既有產品流程維持原樣。
- 所有 Route DEBUG 仍由使用者手動開始、停止及匯出；Edge 平台日誌依既有方式唯讀查詢。

## 2. 現況程式核對與已知缺口

### 2.1 前端 Route request

- ItineraryPage 的 requestTravelEstimate 會建立或沿用 createRouteDiagnosticTraceId()，並傳入 getRouteEstimate。
- createRouteDiagnosticTraceId() 只有在本機診斷 session 啟用時才產生 UUID；診斷關閉時為 null。
- travelRouteService.getRouteEstimate() 已記錄 route_edge_request_started、route_edge_response_received、route_edge_request_failed，事件含 traceId、source、mode、status、cached、durationMs、HTTP status 等白名單欄位。
- 目前 traceId 只進入本機 recordRouteDiagnosticEvent；呼叫 supabase.functions.invoke("travel-route") 時沒有把 traceId 傳給 Edge。
- invokeTravelRoute 已有可選 headers 參數，但 routeEstimate 呼叫目前未使用。
- travel-route 的 CORS Allow-Headers 目前沒有 Route 診斷 correlation header。
- invokeTravelRoute 在收到 Response error body 並解析出 payload.error 時，會重新 throw 一個一般 Error；原 Response status context 因此可能遺失。getRouteEstimate 的 catch 再讀 error.context 時便可能得到 null，讓原本 409／429／502 等 HTTP status 被記成 FUNCTION_INVOKE_ERROR。設計需在 service boundary 保留 status／errorClass，但不可記錄原始錯誤文字或 response body。

**缺口：** 前端與 Edge 沒有共同 correlation ID，不能以 ID 直接逐筆配對。

### 2.2 前端 response 與 stale response

- ItineraryPage 的交通面板使用 routeRequestGenerationRef；新查詢、切換路段及關閉面板會使舊 generation 失效。
- queryTravelMode 在成功／失敗 response 回來後檢查 generation；過期結果記錄 route_query_response_ignored，原因包含 stale_generation_success／stale_generation_failure。
- generation 失效是「不採用回應」，不是取消已送出的 Edge／Provider request；目前沒有在此流程使用 AbortController 取消整個 Route request。
- requestTravelEstimate 在 Edge 回應後建立 SavedTravelEstimate 並記錄 travel_estimate_created；此事件表示估算物件已建立，不等於已被 UI 採用、附加至卡片或保存。
- 交通面板有明確 ignored event；卡片新增／刪除、複製及時間調整等自動估算 caller，尚未形成統一的 response adopted／ignored 事件契約。

**缺口：** 目前不能對所有 caller 一致回答「response 收到後是否被採用」。不能把 generation 失效描述成 request cancelled。

### 2.3 Edge Function、Cache 與 Reservation

- travel-route 是共用 Edge Function，除 routeEstimate 外，也處理 placeAutocomplete、placePhotos、commonsPhotoSearch、commonsPhotoCategories、commonsCategoryPhotos 等 action；因此不能把此 Function 的全部 POST 算成 Route estimate。
- routeEstimate 分支先清理過期 route_estimate_cache，再查詢有效 cache；初次命中直接回傳 cached=true。
- Cache miss 後建立 reservationOwner，Reservation TTL 為 90 秒，等待期限為 30 秒，輪詢間隔 250ms；等待期間會再次查 cache。
- 等待期間 cache 出現時直接回傳 cached=true；Reservation 無法取得時回傳 409／in-progress。
- 取得 Reservation 後才呼叫 tc_claim_route_query_slot；每日限制為 100 個 query slot。slot 拒絕時回傳 429，不會進入 Provider。
- Reservation 在 finally 中 release；release 失敗目前只有 console.warn。
- 現有 Edge 程式沒有 Route 各階段的結構化事件；主要錯誤輸出為通用 console.error("travel-route failed", error)。

**缺口：** Edge ingress、action 分類、cache 階段、Reservation、query slot、store／release 沒有共用 trace ID 的事件鏈。

### 2.4 Google Routes Provider dispatch 與 fallback

- travel-route/index.ts 的 requestRoute() 內，Google Routes API 呼叫點為 fetch(GOOGLE_COMPUTE_ROUTES_URL)。
- fetch 使用 AbortSignal.timeout(20_000)。
- requestRoute 遇到 HTTP 非 2xx 會回傳 null；回應 JSON 無有效 routes[0] 亦回傳 null。
- routeEstimate 分支先呼叫一次 requestRoute；只有 mode=transit 且第一次回傳 null 時，才改用 daytime reference departure 再呼叫一次。
- 因此目前 Transit fallback 最多會有兩次 requestRoute／fetch；drive、walk 不會因這個 fallback 再呼叫一次。
- fetch reject／timeout 會 throw 至外層 catch，回傳 Edge HTTP 500；這條例外路徑不會進入「route 為 null」的 Transit fallback。
- 非 Transit 沒有 Route 時回傳 502；Transit 第一次為 null 時會執行 daytime fallback，第二次仍無 Route 才回傳 502。
- cache store owner check 失敗時回傳 409／reservation-expired；Provider 可能已經成功呼叫，但結果未能寫入 cache。
- Reservation polling、query slot claim、cache recheck 都不是 Provider request；不得算成 Google Routes API 呼叫。

**缺口：** 目前沒有每次 fetch 前後的獨立 Provider attempt ID、dispatch／response／timeout 記錄。單靠 cached=false、Edge 200 或 RPC 次數無法得知 Provider 實際呼叫幾次。

### 2.5 Estimate lifecycle 與 persistence

- 既有事件包括 travel_estimate_created、travel_estimate_materialized_by_time_adjustment、travel_estimate_invalidated_by_sync_merge、travel_estimate_invalidated_by_order、travel_estimate_removed、saved_estimate_validation 及 draft_travel_estimate_cleared。
- removeExpiredTravelEstimates 會在本機 Trip 讀取及 Cloud Trip 序列化／反序列化等路徑清除過期或 expiry 無效的估算。
- 直接修改草稿地點、納入交通計算等欄位也可能將 travelToNext 設為 undefined；部分直接清除位置尚未有統一的 invalidation event。
- ItineraryPage 手動保存估算會記錄 travel_estimate_persist_requested／travel_estimate_persist_succeeded；但後者只代表 onSaveTripDetail Promise resolve。
- useTripWorkspace.saveItineraryTripDetail 的回傳結果可能是 localSaved=true、cloudSynced=false；呼叫端目前沒有依 cloudSynced 判讀，就可能記錄 travel_estimate_persist_succeeded。
- saveItineraryDaysDataCloud 內部產生 crypto.randomUUID() operationId，呼叫 tc_save_itinerary_days；RPC 回傳 saved、current_version、updated_at。現有函式回傳 version／updatedAt，但沒有把 operationId 一起回傳給呼叫端。
- 正常 Save 成功路徑以 RPC 成功回應及版本更新標記 Pending synced；一般成功路徑沒有額外執行完整 Cloud Trip readback。Save RPC 拋錯時，既有 recovery 分支會讀版本及 Trip，再以 sameItineraryDaysData 比對。
- getTripDetail 會同時取得本機 storedTrip 與 Cloud Trip，通常由 chooseLatestRecord 選擇；特定 Other Info pending 狀態可能直接採用 storedTrip。
- useTripWorkspace 載入 Trip 後，若 itinerary sync state 是 pending／conflict，會以 pendingDaysData 覆蓋 tripData.daysData，再設定 currentTrip。
- 正常 Trip hydration 沒有一致記錄最後採用 Cloud／Local／Static seed 的診斷事件，也沒有將選中資料與先前 Save operation 的 estimate 欄位做比對。

**缺口：** 現有 persist_succeeded 名稱過度代表 Cloud 成功；Save operation ID、Cloud synced 狀態、版本、讀回來源與 Estimate equality 未形成一條關聯鏈。

### 2.6 既有診斷儲存及白名單

- temporaryRouteDiagnostics 使用 IndexedDB：travel-companion-route-debug；session metadata 的 active／last pointer 放在 LocalStorage。
- 每個 session 最多 10,000 events；超限會標記 truncated。
- recordRouteDiagnosticEvent 先經 SAFE_DIAGNOSTIC_KEYS 白名單清理 data，再排入非同步 writeQueue。
- stopAndExportRouteDiagnostics 會等待 writeQueue 完成，若 lastWriteError 存在則停止匯出；匯出 JSON 包含 schemaVersion、session、eventCount、truncated、events。
- 目前 event envelope 只有 sessionId、eventId、timestamp、epochMs、event、traceId、data；需要增加跨層 opaque IDs，並擴充受控白名單。

**缺口：** 現有儲存能力足以承載本機診斷事件，但 schema／白名單不足以關聯 Edge、Provider、Save 與 reload。

## 3. 端到端流程

~~~mermaid
flowchart TD
  A[使用者操作：新增／刪除／複製／時間調整／交通面板] --> B[ItineraryPage 建立 operationRef]
  B --> C[requestTravelEstimate 建立 correlationId]
  C --> D[travelRouteService：Route Edge invoke + correlationId 傳遞]
  D --> E[Edge ingress：edgeRequestId + action classification]
  E --> F{action = routeEstimate?}
  F -- No --> X[其他 action：獨立分類，不計入 Routes API]
  F -- Yes --> G[初次 Route cache lookup]
  G --> H{Cache hit?}
  H -- Yes --> R[Edge response cached=true]
  H -- No --> I[Reservation loop + cache recheck]
  I --> J{取得 Reservation?}
  J -- No --> Q[409 in-progress；Provider dispatch=0]
  J -- Yes --> K[tc_claim_route_query_slot]
  K --> L{Query slot allowed?}
  L -- No --> Q2[429 quota；Provider dispatch=0]
  L -- Yes --> M[Provider dispatch attempt 1]
  M --> N{Transit 且第一結果為 null?}
  N -- Yes --> O[Provider dispatch attempt 2：daytime fallback]
  N -- No --> P[解析 Route 結果]
  O --> P
  P --> S[Cache store if owner + Reservation release]
  S --> R
  R --> T[前端收到 Edge response]
  T --> U{前端 response disposition}
  U -- Adopted --> V[Estimate materialized／attached]
  U -- Ignored --> W[記錄 stale／superseded 等原因]
  V --> Y[本機 Pending／Save payload]
  Y --> Z[tc_save_itinerary_days：saved + version + updatedAt]
  Z --> AA[後續正常 Trip Cloud readback]
  AA --> AB[Hydration 選擇 Cloud／Local／Static + Pending override]
  AB --> AC[Estimate 欄位 equality／comparisonAvailable]
~~~

### 3.1 各層計數單位

| 層級 | 一筆代表什麼 | 不可混算成 |
|---|---|---|
| Frontend correlationId | 一次前端邏輯 Route request | Provider 次數 |
| Edge request／edgeRequestId | 一次 travel-route POST 到達 Edge | Provider 次數 |
| Cache lookup | 一次 cache 判斷階段 | Route request 或 Provider 次數 |
| Reservation claim／poll | 一次併發保護動作 | Provider 次數 |
| Query slot | 一次每日 quota claim | Provider 次數 |
| Provider attempt | 一次 requestRoute 實際呼叫 fetch | Edge request 數 |
| Provider HTTP response | Provider endpoint 回應一次 | 一定成功的 Route result |
| Save operationId | 一次 tc_save_itinerary_days RPC 操作 | Edge request 或 Provider 次數 |
| Trip load ID | 一次 Trip hydration／讀取流程 | Save operation |

## 4. 跨層 Correlation 契約

### 4.1 識別碼

共用 envelope 欄位使用 DIAG-01 名稱。現有 ItineraryPage source variable `routeBatchId` 序列化為 `operationRef`；現有 `traceId`／`routeTraceId` 值序列化為 `correlationId`；現有 `saveOperationId` 序列化為 `rpcOperationId`。這是診斷事件欄位映射，不要求為診斷而重命名既有業務變數。

所有 opaque refs 必須由 cryptographically secure random source 產生；不得由業務 ID、estimate 欄位或其組合／hash 推導。隨機來源不可用時省略該 ID 並標記 correlation coverage incomplete，不得改變 Route 業務流程。

| 欄位 | 產生位置 | 生命週期／用途 | 傳遞範圍 |
|---|---|---|---|
| sessionId | 本機診斷 session | 一次使用者手動追蹤 session | 只留在本機 DEBUG，不傳 Edge |
| operationRef | ItineraryPage 使用者操作入口 | 一次卡片保存／刪除／複製／時間調整等操作，可包含多段 Route request | 本機事件及 Save 事件 |
| correlationId | 每次 getRouteEstimate | 一次前端邏輯 Route request | 本機 DEBUG → 待定的 HTTP 傳遞方式 → Edge logs |
| edgeRequestId | Edge 收到 POST 時產生 | 一次 Edge invocation | Edge 各階段 log |
| providerAttemptId | 每次實際 fetch 前產生 | 一次 Google Routes API fetch attempt | Edge provider start／response／failure logs |
| rpcOperationId | saveItineraryDaysDataCloud 呼叫 RPC 前產生 | 一次 tc_save_itinerary_days 操作；沿用既有 p_operation_id | 本機 DEBUG 與既有 RPC 呼叫 |
| tripLoadId | 每次 getTripDetail／workspace Trip hydration 開始時產生 | 一次 Trip load／reload | 本機 DEBUG |
| estimateRef | 本機診斷層以 cryptographically secure random source 建立 | 單一 runtime 內指向一份 estimate；不跨 reload／PWA restart 穩定 | 本機 DEBUG，不寫入 Trip 資料 |

### 4.2 傳遞規則

現有程式變數 `traceId`／`routeTraceId` 的值，在新 v2 event envelope 一律序列化為頂層 `correlationId`；不得在新事件再建立另一個 routeTraceId 欄位。

1. correlationId 使用安全隨機 UUID；診斷啟用時才產生。若 UUID 產生失敗，新 v2 event envelope／傳輸欄位必須省略 correlationId，不得序列化 null 或使用時間戳／Math.random fallback 假冒 UUID，該次 correlation coverage 標記 incomplete。
2. correlationId 固定放在既有 JSON body 的診斷專用欄位；只有診斷 Session 有效時才附加，診斷關閉時 request body 維持原樣，不新增 null／空欄位。此方案不修改 CORS Allow-Headers。
3. Edge 僅讀取並驗證診斷欄位的 UUID 格式及長度；缺少／無效值視為 correlation missing／invalid，不得拒絕或改變 Route 業務請求。該欄位不得寫入 Trip 業務資料、Provider request 或任何持久化欄位。
4. correlationId 只用於診斷關聯，不得放入 Route provider request 或任何持久化業務欄位。
5. Edge 為每個 POST 另產生 edgeRequestId；每次 Provider fetch 另產生 providerAttemptId。不得用 correlationId 代替 attempt ID。
6. 同一 Transit fallback 的兩次 Provider dispatch 共用 correlationId／edgeRequestId，但各有獨立 providerAttemptId 與 attemptIndex。
7. 使用者再次點擊重試是新的 correlationId；若屬同一使用者操作流程，沿用 operationRef。
8. Save 使用獨立 rpcOperationId；同一 operationRef 可連結多筆 correlationId 與一筆 Save operation。operationRef 以診斷 context 傳入 Save 流程，不得寫入 Trip business object；若一個批次分段保存，則每次 RPC 使用不同 rpcOperationId。
9. Trip 重載使用新的 tripLoadId 與新的 runtime estimateRef；不得依賴舊 estimateRef 跨 reload 配對。只有當次正常流程仍保有可核實保存前 baseline 時才輸出 equality；否則 comparisonAvailable=false／unknown，不依靠時間接近或 Trip／Card／Place ID／內容 hash 補配。
10. Supabase platform request_id／execution_id 保留作 Edge log 的平台識別；不得假設它等於前端 correlationId。

### 4.3 未匹配事件的判讀

- 前端有 route_edge_request_started，但沒有同 correlationId 的 Edge ingress：標記 edge_ingress_not_observed。
- 只有在 Gateway／平台日誌完整涵蓋該 request 且能證明未進入 Function 時，才可提升為 edge_not_received_confirmed。
- 單純沒有找到 Edge log 不足以證明 Edge 沒收到；必須保留 log 延遲、取樣、查詢時間窗或保留期限等證據完整性限制。
- Edge ingress 有 `correlation_id`，但沒有 provider_dispatch_started：可依最後一個 Edge stage 判斷 cache hit、Reservation busy、quota denied、validation/auth failure 或其他 dispatch 前終止。
- Edge ingress 沒有 correlation_id：代表無法與前端逐筆關聯；仍可依 edgeRequestId、action、Provider attempt 事件獨立統計，不得用時間接近硬配對。

## 5. 事件契約

新事件遵循 DIAG-01 的 schemaVersion 2 共用 event envelope，使用 `domain=route`、頂層 `operationRef`、`correlationId`、`edgeRequestId`、`providerAttemptId`、`rpcOperationId`、`tripLoadId` 及適用的 `estimateRef`；`traceId` 僅保留於歷史 v1 event。所有事件使用 UTC ISO timestamp、同一 boot／layer 內可用的單調 sequence、eventId。跨層時間排序只作輔助；精確關聯以 opaque IDs 為準。durationMs 由同一執行層以 monotonic clock 計算。下列事件表中所有 opaque IDs 均屬 envelope 頂層欄位，不放入 `data`；`data` 僅允許 Route domain 扁平 typed allowlist 欄位；未知 key、錯誤型別、enum、長度或數值範圍須拒絕並計入 rejectedFieldCount，不得靜默丟棄後仍宣稱完整。

### 5.1 Frontend Route request／response

| Event | 產生時點 | 必要欄位 |
|---|---|---|
| route_batch_started | 一次使用者操作開始 | operationRef、source、預期 route segment count |
| route_edge_request_started | 呼叫 Edge 前 | correlationId、operationRef、source、mode、generation（適用時） |
| route_edge_response_received | invoke 收到成功 response | correlationId、HTTP status、cached、durationMs、transitDaytimeFallback、resultPresent |
| route_edge_request_failed | invoke 失敗 | correlationId、HTTP status（可得時）、errorClass、errorCode、durationMs |
| route_response_disposition | caller 決定是否採用 | correlationId、operationRef、disposition=adopted／ignored、reason、generation |
| travel_estimate_materialized | 形成 SavedTravelEstimate 物件 | correlationId、estimateRef、mode、resultPresent |
| travel_estimate_attached | Estimate 實際寫入本次待保存資料 | operationRef、estimateRef、source、mode |
| route_batch_finished | 一次使用者操作結束 | operationRef、requested／success／failed／ignored counts |

response disposition reason 使用固定 enum，例如：current_generation、stale_generation、panel_closed、segment_changed、mode_changed、trip_changed、superseded、caller_rejected、save_payload_rebase_removed。不可記錄自由文字錯誤訊息。

### 5.2 Edge ingress／action

| Event | 產生時點 | 必要欄位 |
|---|---|---|
| edge_request_received | POST 進入 Function 後 | correlationId（可省略，不填 null）、edgeRequestId、method、receivedAt |
| edge_action_classified | body action 判定後 | edgeRequestId、action enum、isRouteEstimate |
| edge_authorization_result | getAuthorizedClients 完成 | edgeRequestId、authorized、reason enum |
| edge_response_sent | 每個 Route action return 前 | correlationId、edgeRequestId、HTTP status、outcome enum、cached（適用時） |

action enum 至少涵蓋 routeEstimate、placeAutocomplete、placePhotos、commonsPhotoSearch、commonsPhotoCategories、commonsCategoryPhotos、commonsPrecisionSearch、unknown。只有 routeEstimate 納入 Google Routes API Route estimate 統計；其他 action 依各自 Provider 分類，不得混入 Routes API。

### 5.3 Cache／Reservation／Query slot

| Event | 產生時點 | 必要欄位 |
|---|---|---|
| route_cache_lookup | 每次初始或等待中 cache lookup 完成 | correlationId、edgeRequestId、stage=initial／reservation_recheck、result=hit／miss／error |
| route_reservation_result | Reservation loop 結束 | outcome=acquired／cache_appeared／busy_timeout／error、pollCount、waitDurationMs |
| route_query_slot_result | tc_claim_route_query_slot 回應後 | allowed、limit、reason enum |
| route_cache_store_result | tc_store_route_estimate_if_owner 回應後 | stored、reason=stored／owner_expired／rpc_error |
| route_reservation_release_result | finally release 完成 | attempted、success、errorCode |

不逐筆記錄每 250ms poll，避免高頻事件；以 pollCount 與總等待時間摘要。cache hit 必須區分 initial 與 reservation_recheck。cache lookup error 不可歸類為 miss。

### 5.4 Provider 每次 dispatch 獨立事件

每次 requestRoute 真正呼叫 fetch 前，建立新的 providerAttemptId。不可只在 routeEstimate 入口記錄一次。

| Event | 產生時點 | 必要欄位 |
|---|---|---|
| provider_dispatch_started | 緊鄰 fetch 呼叫前 | correlationId、edgeRequestId、providerAttemptId、provider=google_routes、attemptIndex、mode、purpose=primary／transit_daytime_fallback |
| provider_http_response_received | fetch resolve 後 | providerAttemptId、httpStatus、ok、durationMs |
| provider_dispatch_failed | fetch reject／timeout | providerAttemptId、errorClass=timeout／network／other、durationMs、deliveryStatus=unknown |
| provider_result_parsed | HTTP response body parse／route validation 後 | providerAttemptId、result=route_found／no_route／malformed／parse_error |

規則：

- provider_dispatch_started 數量代表應用程式實際呼叫 fetch 的次數，是 Provider attempt 的程式端計數。
- provider_http_response_received 可證明收到 HTTP response；HTTP 4xx／5xx 仍算一次 Provider response，不算成功 Route result。
- fetch reject／timeout 只能標示 deliveryStatus=unknown；不能斷言 Google 一定未收到，也不能單憑此事件判定是否計費。
- routeEstimate 第一次 requestRoute 回傳 null 後，若 mode=transit，第二次必須有獨立 providerAttemptId，purpose=transit_daytime_fallback。
- fallbackReason 應記錄可辨識類別：provider_http_non_2xx、no_route、malformed_response；不得將 fetch timeout／network reject 誤記為目前程式會觸發的 Transit fallback。
- Reservation busy、cache hit、quota denied、auth／validation failure均不得產生 provider_dispatch_started。
- 不記錄 Google request body、response body、API key、完整 URL 或原始 exception message。

### 5.5 Estimate 建立／更新／失效／清除

| Event | 產生時點 | 必要欄位 |
|---|---|---|
| travel_estimate_materialized | 形成 estimate 物件 | estimateRef、correlationId、mode、resultPresent |
| travel_estimate_attached | 寫入卡片／Pending 候選 payload | estimateRef、operationRef、mode |
| travel_estimate_invalidated | 因依賴改變而清除 | estimateRef（可得時）、source、reason、dependencyFieldsChanged |
| travel_estimate_removed | 過期／expiry 無效清除 | estimateRef、source、reason=expired／invalid_expiry |
| travel_estimate_cleared | 使用者直接修改輸入而清除 | estimateRef、source、reason=place_changed／include_changed／flight_changed／explicit_clear |
| saved_estimate_validation | render／eligibility 驗證 | estimateRef（可得時）、source、reason、mode、expiryValid、endpointMatch booleans、departureTimeBasisMatches |

失效 reason 至少包含：place_changed、location_changed、include_in_travel_calculation_changed、travel_mode_dependency_changed、order_changed、adjacent_segment_changed、sync_merge_dependency_change、expired、invalid_expiry、flight_connection、explicit_clear。只記錄欄位名稱及 boolean，不記錄欄位值。

`estimateRef` 必須是 cryptographically secure random source 產生的 runtime-scoped opaque ref，不得由 estimate 欄位、Trip／Card／Place 資料、欄位組合或其 hash／fingerprint 推導；不得持久化 salt 或以 content-derived digest 延續跨 reload 身分。每次 reload／PWA restart 重新建立 estimateRef。跨 reload 僅可使用當次正常流程已取得的 Cloud／Local snapshot，在記憶體內比較並輸出 equality booleans／欄位完整性摘要；若缺少可核實的保存前 baseline，記錄 `comparisonAvailable=false`／`comparisonOutcome=unknown`，不得用時間接近或內容 hash 補配，也不得宣稱已證明與先前保存的 estimate 相同。

### 5.6 Save operation／雲端保存

| Event | 產生時點 | 必要欄位 |
|---|---|---|
| route_save_payload_prepared | 最終 route estimate 進入待保存 daysData | operationRef、estimateRef count、added／updated／removed counts |
| itinerary_local_save_result | 本機 Trip／Pending 寫入後 | localSaved、pendingStatus、revisionChanged |
| itinerary_cloud_save_started | 呼叫 tc_save_itinerary_days 前 | rpcOperationId、expectedVersion、operationRef、estimateRef count |
| itinerary_cloud_save_result | RPC 回應後 | rpcOperationId、saved、currentVersion、updatedAt、result=success／cas_conflict |
| itinerary_cloud_save_failed | RPC／網路錯誤 | rpcOperationId、errorClass、httpStatus（可得時）、recoveryReadbackStarted |
| itinerary_cloud_sync_state_changed | Pending 狀態變化 | operationRef、status=pending／synced／conflict、revisionChanged |

注意：

- Save RPC 的 saved=true／currentVersion／updatedAt 是雲端保存確認，不等於重新讀回已驗證。
- localSaved=true、cloudSynced=false 必須明確記為部分成功；不可發出代表 Cloud persistence 成功的事件。
- 現有 travel_estimate_persist_succeeded 不可再單獨作為 Cloud Save PASS。新契約須拆分 local save、Cloud RPC acknowledgement、Cloud readback。
- rpcOperationId 沿用既有 RPC p_operation_id；不新增資料表、不修改 RPC schema、不將 operation ID 寫入 Trip content。
- 若一次使用者操作含多個 Estimate，透過 operationRef 與 estimateRef count 連結，不把多個 correlationId 塞入自由文字欄位。

### 5.7 Cloud Readback／Trip hydration／reload

| Event | 產生時點 | 必要欄位 |
|---|---|---|
| trip_hydration_started | getTripDetail／Trip load 開始 | tripLoadId、operationRef（有待驗證 Save 時） |
| trip_cloud_fetch_result | Cloud fetch 完成或失敗 | tripLoadId、result=success／empty／offline／error、errorClass（固定 enum） |
| trip_cloud_snapshot_received | Cloud Trip record 取得後 | tripLoadId、cloudUpdatedAt、cloudEstimateCount、cloudEstimateFieldsPresent |
| trip_local_snapshot_received | Local storedTrip 取得後 | tripLoadId、localUpdatedAt、localEstimateCount、localEstimateFieldsPresent |
| trip_record_source_selected | chooseLatestRecord／特殊分支選擇完成 | tripLoadId、selectedSource=cloud／local／static_seed／none、selectionReason、pendingStatus、conflictStatus |
| trip_cloud_version_observed | 使用既有或診斷限定的 tc_read_itinerary_version 回應後 | tripLoadId、version、updatedAt |
| trip_estimate_reload_comparison | Cloud readback 與最終 currentTrip 選擇完成後 | tripLoadId、rpcOperationId（僅同 runtime 有可靠關聯時）、estimateRef（本次 runtime 新 ref）、comparisonAvailable、cloudReadbackMatch、selectedSource、selectedEstimateMatch、expiryValid |

讀回規則：

1. 優先使用 Trip hydration 本來就會取得的 Cloud Trip record，不重複讀取完整 daysData。
2. 不得為診斷自行增加 `tc_read_itinerary_version` 呼叫。只有當正常 Trip load／既有 Readback 本來就會執行該 RPC，或使用者另行核准 DIAG-01 §11 的限定讀取方案後，才能記錄其結果；否則 version 不可取得時標記 unavailable／unknown。
3. 比對在記憶體內完成；只輸出本次 runtime 的 estimateRef、版本、來源、comparisonAvailable 與 equality booleans，不輸出 daysData、端點識別或任何 content-derived fingerprint。
4. Cloud record 與 Local record 必須分開記錄；最終選中 Local 不可偽裝成 Cloud reload。
5. 若 pending／conflict 的 pendingDaysData 覆蓋 Cloud tripData，selectedSource 應記為 pending_local_override，而不是 cloud。
6. Cloud readback match 與 UI 最終採用資料 match 是兩個獨立結果。Cloud 已保存但 UI 選到舊 Local，應分別呈現，不合併成單一 PASS。
7. 只有 Save RPC 確認成功、版本一致，且有可核實的保存前 baseline 可與 Cloud readback 及 reload 最終採用資料逐項比較時，才可判定 Route estimate end-to-end persistence PASS；若 comparisonAvailable=false／baseline 不存在，只能回報已觀察到的 Cloud／Local snapshot 關係，不得判 end-to-end PASS。
8. 若沒有重新載入事件，只能判定 Cloud Save acknowledged，不得宣稱 reload PASS。

## 6. Provider 實際呼叫與計費核對

### 6.1 三種數字必須分開

1. **Provider fetch attempt count：** 同一 correlationId 下 provider_dispatch_started 的去重 providerAttemptId 數量。代表程式實際執行 fetch 的次數。
2. **Provider response count：** provider_http_response_received 的 providerAttemptId 數量。代表收到 Google HTTP response 的次數；需分開統計 2xx、4xx、5xx。
3. **Google 實際計費請求數：** 以 Google Cloud 專案的 Routes API 使用量／SKU 帳務資料為準；不能由前兩者直接推算。

### 6.2 核對程序

- 先依 providerAttemptId 去重，按 correlationId、edgeRequestId、mode、attemptIndex 統計應用程式 fetch attempts。
- 對照 provider response／failure，分開列出已收到 response、timeout、network error、unknown delivery。
- 以 Google Cloud Monitoring／API 使用量及 Billing export 的 Routes API 服務／SKU、專案及相同 UTC 時間桶做聚合對照。
- 帳務資料通常是聚合時間桶，不保證能回連單一 providerAttemptId；不得虛構逐筆帳務 correlation。
- 若 Cloud metrics／Billing export 未提供或尚未到帳，實際 billable count 標記 UNKNOWN；不擴大 GCP 權限、不讀取 Secret。
- Transit fallback 的兩個 providerAttemptId 必須計為兩次 fetch attempt；一個 Edge request 或一個 query slot 不得只計一次 Provider request。
- Cache hit、Reservation busy、quota denied、validation/auth failure且沒有 provider_dispatch_started，Provider attempt count 為 0。
- fetch timeout 即使沒有 HTTP response，也保留一筆 attempt；是否已到達 Google及是否計費標示 UNKNOWN，等待 Cloud usage/billing 聚合核對。

## 7. 必須能區分的結果矩陣

| 情境 | 前端 | Edge | Cache／Reservation | Provider | 判讀 |
|---|---|---|---|---|---|
| 前端送出但 Edge 未收到 | request started；invoke error／timeout | 無相同 correlationId ingress | 無 | 0 筆已觀察 attempt | 先標 edge_ingress_not_observed；有 Gateway 完整證據才確認未收到 |
| Edge 收到但未呼叫 Provider | request started | ingress／action 有紀錄 | auth／validation／quota／busy 等提前終止 | 0 | 由最後一個 Edge stage 定位 |
| Cache 初次命中 | response cached=true | ingress／cache hit／response | initial hit | 0 | 正常 cache hit |
| Reservation 等待後 Cache 命中 | response cached=true | ingress／recheck hit／response | miss → wait → recheck hit | 0 | 不能誤判為 Provider miss |
| Cache miss、Provider 一次 | response success cached=false | route action | reservation acquired、slot allowed、store | 1 attempt | 一個 Provider fetch |
| Transit fallback | response 依最終結果 | 同一 Edge request | 一次 reservation／slot | 最多 2 attempts | 每個 attempt 獨立計數 |
| Provider 成功、前端忽略 | Edge response success | Provider response／Edge response success | 可已寫 cache | 至少 1 | 前端 response_disposition=ignored，記錄原因 |
| 前端建立 estimate、Cloud Save 失敗 | materialized／attached | 已完成 Edge | 不適用 | 可能成功 | localSaved／cloudSynced 分開；不能報 persistence PASS |
| Cloud Save 成功、重載選到 Local | Save saved=true/version | 不適用 | 不適用 | 不適用 | Cloud Save acknowledged；UI reload source 仍是 Local |
| Cloud Save 成功、Cloud readback 不一致 | Save saved=true/version | 不適用 | 不適用 | 不適用 | persistence FAIL／data mismatch |
| Cloud readback 相同、reload 選到 Cloud 且相同 | Save saved=true/version | 不適用 | 不適用 | 不適用 | end-to-end persistence PASS |
| Provider 成功、cache store 失敗 | 前端收到 409／失敗 | Edge 有 Provider success、store owner failure | store=false／reservation-expired | 已有 attempt | Provider 成功不等於 Route result 已回前端 |
| Provider timeout | invoke 失敗 | Edge error／500 | reservation finally release | attempt started、無 HTTP response | delivery／billing unknown；不得推定零成本 |

## 8. 正常、失敗、取消、重試及部分成功序列

### 8.1 正常 Cache miss、Provider 一次、保存及重載

1. route_batch_started → route_edge_request_started。
2. edge_request_received → edge_action_classified(routeEstimate) → edge_authorization_result(allowed)。
3. route_cache_lookup(initial, miss) → route_reservation_result(acquired) → route_query_slot_result(allowed)。
4. provider_dispatch_started(attemptIndex=1) → provider_http_response_received(2xx) → provider_result_parsed(route_found)。
5. route_cache_store_result(stored) → route_reservation_release_result(success) → edge_response_sent(200)。
6. route_edge_response_received(cached=false) → route_response_disposition(adopted) → travel_estimate_materialized → travel_estimate_attached。
7. itinerary_local_save_result(localSaved=true) → itinerary_cloud_save_result(saved=true, version)。
8. 後續 trip_hydration_started → trip_cloud_snapshot_received → trip_record_source_selected(cloud) → trip_estimate_reload_comparison(match=true)。

### 8.2 Cache hit

- Edge ingress/action 後，route_cache_lookup(initial, hit)。
- edge_response_sent(cached=true)；不得有 reservation acquired、query slot 或 provider dispatch。
- 前端收到後仍須記錄 adopted／ignored；cache hit 不代表 UI 一定採用。

### 8.3 Reservation busy／等待後 Cache hit

- 初次 cache miss；Reservation claim 未取得。
- 等待期間再次查 cache；若 hit，記錄 reservation outcome=cache_appeared，回傳 cached=true。
- 若等待期限到達且仍無 cache，回傳 409／in-progress；provider dispatch=0。
- 不逐筆記錄 250ms polling，只記 pollCount、waitDurationMs 與最終結果。

### 8.4 Query slot denied

- Cache miss、Reservation acquired 後 query slot denied。
- Edge 回傳 429；Provider dispatch=0；Reservation release 必須記錄。
- 不把 query slot claim 次數當作 Provider 次數。

### 8.5 Transit fallback

- attempt 1 必須記錄獨立 providerAttemptId。
- 僅當目前 requestRoute 回傳 null 且 mode=transit 時記錄 fallback decision，再建立 attempt 2。
- attempt 2 有自己的 providerAttemptId；結果成功與否獨立記錄。
- fetch reject／timeout 是 throw 路徑，不得偽記為目前程式會執行的 null fallback。

### 8.6 Provider timeout／HTTP error

- Timeout／network reject：dispatch_started 後沒有 response event，記錄 dispatch_failed 與 deliveryStatus=unknown。
- HTTP non-2xx：記錄 response_received(status)，requestRoute 目前將其轉成 null；若為 Transit，現有邏輯可能走 daytime fallback。
- 不記錄原始 error.message、response body 或 API key。

### 8.7 Provider 成功但前端忽略

- Edge 有 provider success、cache store 及 response。
- 前端 route_edge_response_received 後記錄 route_response_disposition(ignored)。
- ignored reason 必須指出 stale_generation、panel_closed、segment_changed、superseded 或 caller_rejected。
- 不能因前端 ignored 就把 Provider attempt 從計數中扣除。

### 8.8 部分成功與保存失敗

- operationRef 可能包含多個 estimateRef；每段 Route request 獨立成功／失敗。
- Save payload 只記實際納入的 estimateRef count；不要求失敗段重試、不自動新增 Provider 呼叫。
- localSaved=true、cloudSynced=false 時標記 partial success／pending；不得記 Cloud persistence succeeded。
- RPC CAS conflict、RPC error、readback recovery、Pending revision changed 均記錄不同 outcome；不得把其中任何一種折疊成單一「網路錯誤」。

### 8.9 取消與 stale

- 目前 routeRequestGenerationRef 只阻止舊 response 更新 UI，並不取消已送出的 request。
- 因關閉面板／切換路段而失效，應記 response_ignored(reason=panel_closed／segment_changed)，不是 request_cancelled。
- 只有未來若實際加入 AbortController 並取得 abort outcome，才可使用 request_cancelled；本設計不要求新增取消行為。

## 9. 隱私、安全及資料白名單

### 9.1 明確禁止記錄

- Trip ID、Card ID、Place ID、Google placeId、originKey、destinationKey。
- 行程名稱、卡片標題、地點原文、地址、座標、完整 daysData。
- Google Routes request／response body、完整 URL、API key、Authorization、apikey、JWT、Session、Secret。
- Supabase service role key、Lease token、Reservation owner token、user ID、Email。
- 原始 provider exception、自由文字錯誤訊息、未經分類的任意 request／response 欄位。
- 任何可由事件直接還原完整行程或使用者身份的欄位。

### 9.2 允許欄位

- opaque UUID：sessionId（僅本機）、operationRef、correlationId、edgeRequestId、providerAttemptId、rpcOperationId、tripLoadId、runtime-scoped estimateRef。
- 事件名稱、schemaVersion、UTC timestamp、sequence、layer、source enum、action enum、mode enum。
- HTTP status、durationMs、attemptIndex、pollCount、waitDurationMs、quota limit／allowed、cache stage／hit／miss。
- timeout／network／HTTP／parse／validation 等固定 errorClass／errorCode。
- saved、cloudSynced、localSaved、selectedSource、equality booleans、estimate count、欄位完整性 count。
- runtime-scoped random opaque estimateRef；不由 estimate content hash／fingerprint 產生，不持久化 salt，不傳 Edge、不寫入 Trip。

### 9.3 診斷資料流

- 前端事件只寫入既有 IndexedDB，經 DIAG-01 定義的 per-domain typed allowlist 驗證（沿用 SAFE_DIAGNOSTIC_KEYS 白名單概念），使用者手動匯出。
- Edge 事件只輸出最小 JSON 到既有 Supabase Edge Function platform logs；不寫 Supabase table，不新增 RPC，不自動上傳前端 session。
- JSON body 的診斷專用 correlation 欄位只包含共用 `correlationId` opaque UUID；不得承載任何業務資料或權限資訊，且只在有效診斷 Session 下附加。
- Edge 不信任 correlation 欄位作為授權依據；格式錯誤或缺失不得改變原有 authorization／Route 計算結果。
- 診斷 event write failure、session truncated、Edge log missing 都必須可辨識；證據不完整時標記 UNKNOWN，不推定為沒有發生。

## 10. 預計影響檔案（僅供核准後實作評估）

| 檔案 | 設計涉及範圍 |
|---|---|
| src/utils/temporaryRouteDiagnostics.ts | 擴充 event envelope、opaque IDs、estimateRef、白名單及匯出 schema |
| src/services/travelRouteService.ts | 診斷啟用時以 JSON body 診斷欄位傳遞 correlationId、Edge invoke outcome 分類 |
| src/components/ItineraryPage.tsx | operationRef、response disposition、estimate materialized／attached／clear events |
| src/utils/itineraryTravel.ts | validity、expiry removal 事件 |
| src/utils/itineraryOrder.ts | order／adjacent invalidation 事件 |
| src/services/itinerarySync.ts | merge invalidation 事件 |
| src/services/itineraryCloudSaveService.ts | 將既有 operationId 隨 Save result 回傳給呼叫端，不改 RPC contract |
| src/hooks/useTripWorkspace.ts | local／cloud save 結果、Pending、Cloud version、hydration source 與 reload comparison |
| src/services/tripRepository.ts | Cloud／Local／Static source selection event |
| src/services/tripCloudService.ts | Cloud Trip snapshot provenance；只在有待驗證 marker 時配合既有 version RPC |
| supabase/functions/travel-route/index.ts | ingress/action/cache/reservation/provider attempt/store/release/response 結構化 log |
| scripts/verify-temporary-route-diagnostics.mjs | 前端事件 schema、白名單、correlation contract verifier |
| scripts/verify-travel-route.mjs | Edge action、cache、Reservation、Provider attempt/fallback contract regression |

不新增 migration、table、RPC、Edge Function、Secrets、遠端診斷儲存或額外 Provider endpoint。

## 11. 測試案例與驗收條件

### 11.1 前端與 correlation

1. 診斷開關開啟時必須先主動執行 DIAG-01 `startDiagnosticSession`，建立 Session 並將 `diagnostic_session_started` 送入 Recorder queue 後才可開始記錄；不能只設定 UI boolean。
2. 診斷關閉時必須執行 `stopDiagnosticSession`；不產生 Route DEBUG／Edge 自訂診斷事件、不傳送 correlationId，Route request body 與既有業務行為維持原樣。
3. 診斷 Session 有效時，每個 correlationId 只對應一個邏輯前端 request；Edge 從 JSON body 診斷專用欄位取得相同值，不使用 header、不修改 CORS。
4. 多路段同一操作：共用 operationRef、每段各自 correlationId；Save operation 可關聯該批次。
5. Edge 缺少／格式錯誤 correlationId：Edge 不因診斷 ID 拒絕 Route request；診斷 Session 有效且應有 correlation 時，記錄 correlation missing／invalid。
6. Edge request 以不同 action 進入：診斷 Session 有效時 action 自訂 log 分類正確；Session 關閉時不新增自訂 action log。Place Photo／Commons 不納入 Routes API 數量。

### 11.2 Cache／Reservation／Provider

6. Initial cache hit：Edge request=1、Provider attempt=0。
7. Cache miss、Reservation acquired、query slot allowed：Provider attempt=1。
8. Reservation 等待期間 cache 出現：Provider attempt=0，cache stage=reservation_recheck hit。
9. Reservation busy timeout：回 409，Provider attempt=0。
10. Query slot denied：回 429，Provider attempt=0，Reservation release 有結果。
11. Transit primary 有 route：Provider attempt=1，不發 fallback。
12. Transit primary 回 null：attempt 1 與 fallback attempt 2 各有獨立 ID；fallback reason 可辨識。
13. Transit primary fetch timeout：不錯誤觸發目前未有的 null fallback；記錄 attempt timeout／delivery unknown。
14. Provider HTTP non-2xx／malformed／no route：HTTP response、parse outcome、fallback 與最終 Edge status 可完整重建。
15. Provider 成功但 cache store owner check 失敗：Provider attempt=1、store=false、Edge 409；不得誤判為無 Provider 呼叫。
16. Provider fetch attempt count 與 Cloud usage/billing 聚合差異：能標出已知、unknown 及時間桶，不強制逐筆配對。

### 11.3 Frontend response／Estimate lifecycle

17. 最新 generation response：disposition=adopted，Estimate materialized／attached。
18. 舊 generation success／failure：disposition=ignored，理由 stale_generation；不改變 UI state。
19. 關閉面板／切換 segment 後 response 返回：記 ignored，不記 cancelled。
20. card save、delete、copy、time adjustment、travel panel 各 caller 都有 request source、response disposition。
21. 地點、位置、納入交通計算、交通方式、排序、merge、expiry、flight、explicit clear：每個實際 Estimate 清除都有單一 reason。
22. Estimate materialized 但 caller 未附加到 daysData：不得記成 attached 或 persisted。

### 11.4 Save／reload persistence

23. 本機保存成功、Cloud sync 成功：localSaved=true、cloudSynced=true，Save RPC saved=true 並記錄 operationId/version/updatedAt。
24. 本機保存成功、Cloud sync pending／failed：localSaved=true、cloudSynced=false；不得記 Cloud persistence success。
25. Save RPC CAS conflict／HTTP error／lost response：依現有 recovery path 記錄 readback result；不得重播同一 RPC 以湊成功事件。
26. Save RPC saved=true，但 reload Cloud record 缺 estimate：readback mismatch，persistence FAIL。
27. Save RPC saved=true，Cloud readback 相同，但 hydration 選 Local：Cloud persistence 可獨立 PASS；UI reload source 不得標成 Cloud。
28. Save RPC saved=true、Cloud version 符合，且可用保存前 baseline 證明 Cloud readback 與 reload 最終採用資料相等：end-to-end persistence PASS；若沒有 baseline 或 comparisonAvailable=false，不得以 estimateRef 相同（跨 reload 不保證）宣稱 PASS。
29. Pending／Conflict 覆蓋 Cloud data：selectedSource=pending_local_override，不得假稱 Cloud estimate 已被 UI 採用。
30. 無 reload event：只可判 Save acknowledged，不得判 reload PASS。

### 11.5 驗收門檻

- 每筆前端 Route request 能依 correlationId 找到 Edge ingress，或被標為 edge_ingress_not_observed；不可依時間猜測配對。
- 每個 Edge routeEstimate action 都能分類 cache、Reservation、query slot、Provider attempt 及最終 response；未知階段明確標 UNKNOWN。
- 每個 Provider fetch invocation 都有唯一 providerAttemptId；同一 Edge request 的多次 dispatch 可逐筆統計。
- Provider fetch attempt、HTTP response、Google Cloud usage/billing count 分欄，不能互相替代。
- 所有 caller 的 response disposition 可辨識 adopted／ignored；忽略原因明確。
- Estimate 建立、附加、失效、清除及 validity 結果可依 estimateRef 重建。
- Save local、Cloud RPC、version、Pending、readback、hydration source 與 equality 可串成同一批次證據。
- 任何保存／讀回缺資料、log 遺失、session truncated、Provider timeout delivery unknown，都不得被判 PASS。
- 診斷開啟與關閉兩種模式下，Route 計算、Cache、Reservation、Provider 次數及 UI 結果不得因診斷而改變；只允許新增觀測事件及診斷 correlation metadata。
- 不增加新的 Provider dispatch；不新增資料庫、RPC、migration 或 Supabase 權限。

## 12. 現有測試基礎與本次未執行項目

現有可沿用的驗證入口：

- scripts/verify-temporary-route-diagnostics.mjs：目前驗證 IndexedDB、白名單、事件存在及診斷模組不使用 fetch／Supabase。
- scripts/verify-travel-route.mjs：目前驗證 Route input/auth、CORS、Reservation SQL contract、Provider timeout、Route panel generation／stale response／顯示行為。
- scripts/test-route-estimate-reservation.sql：既有 Reservation SQL regression，使用 transaction rollback。
- scripts/verify-itinerary-travel.mjs、scripts/verify-itinerary-order.mjs、scripts/verify-v31012-itinerary-sync.mjs、scripts/verify-v370-time-adjustment.mjs：分別涵蓋 estimate validity、排序／相鄰路段、merge 及時間調整的既有回歸。

設計實作後仍需補足動態測試：mock Supabase invoke、mock Google fetch、Transit fallback 兩次 attempt、Edge log event contract、Save RPC result、Trip Cloud／Local hydration source、runtime estimateRef 隨機性及跨 reload comparisonAvailable／equality boolean。不得使用 fingerprint 延續 estimate 身分，也不得只靠 source regex 宣稱端到端通過。

**本次工作只做程式與規格唯讀核對及設計文件撰寫；沒有執行上述測試，沒有修改程式、測試、Edge、DB、Secrets、部署或 Git commit/push。**

## 13. Route 專屬已核准決策、待核對事項與授權邊界

共用 event envelope、識別碼欄位、random opaque refs、typed allowlist、10,000-event Session cap、Recorder integrity／partial export、診斷 Session 開關及實作授權均依 DIAG-01 §11，本文件不再另訂規格。Route 專屬待核對事項如下：

1. **POST action 記錄（已核准）：** 診斷 Session 有效時，每次 `travel-route` POST 產生一筆固定 enum 的短自訂 log；不重複記錄 Supabase 平台已提供的 status／duration，也不得記錄業務識別資料。診斷關閉時不產生此自訂 log。
2. **Correlation 傳遞（已核准）：** 預設使用既有 JSON body 的診斷專用欄位；只有診斷 Session 有效時附加，關閉時 body 不變，不使用 header、不修改 CORS。
3. **Provider attempt 與 Billing（已核准）：** 診斷 Session 有效時，每次實際 Google Routes fetch 都記錄獨立 providerAttemptId；這只代表程式端 fetch 次數，不代表實際計費。診斷開啟不主動查詢 Google Cloud Usage／Monitoring／Billing，不新增 BigQuery export、不擴大 GCP 權限。若使用者另行提供既有帳務彙總資料才進行 UTC 時間桶聚合核對；沒有資料時 billable count 標示 UNKNOWN。
4. **Hydration version read：** 已核准不新增 targeted `tc_read_itinerary_version`，也不增加任何診斷用遠端讀取。若正常 Trip load 沒有可用 version，reload persistence 保留 unknown／not verified。


5. **Edge log 保留／完整性：** 官方文件說明 Edge invocation 與 console logs 的內容，但本專案實際保留期限、sampling／查詢完整度仍未確認；API／Database log retention 不可直接套用至 Edge Function logs。未證明完整前，缺失 ingress event 只能標記 `not_observed`。
6. **部署邊界：** 前端本機診斷與 Edge Function log 改動分開驗收；正式 Edge Function 部署仍須獨立核准。



## 14. 設計結論與狀態

- 本設計可沿用現有本機 Route Diagnostics、Supabase Edge 平台日誌、既有 Save RPC 與正常 Trip hydration／version read；不得為診斷自行增加 targeted version RPC。除非另行明確核准，不需要新增遠端診斷資料庫、migration、RPC 或權限。
- 主要缺口是跨層 correlation、每次 Provider fetch 獨立事件、全 caller response disposition、Save operation result、Cloud／Local hydration source 及 reload estimate equality。
- 既有 travel_estimate_persist_succeeded 不能單獨代表 Cloud persistence；實作時必須拆分 localSaved、cloudSynced、Save RPC acknowledgement 與 readback verification。
- Google Routes API fetch attempt 可由每次 provider_dispatch_started 逐筆計數；Google 實際計費數仍須由 Cloud usage／Billing 聚合核對，無法以 Edge POST 或 fetch count 取代。
- 本設計不改變 Route 計算及 Cache 策略；新增觀測事件只用於診斷。依 2026-12-01 已核准決策，不新增 targeted version read，也不為診斷增加任何遠端讀取。
- 本文件已依 DIAG-01 對齊 v2 event envelope、`operationRef`／`correlationId`／`rpcOperationId` 語意、random opaque estimateRef、typed allowlist、共用 Recorder integrity 及跨 reload 不可假配對規則；Route 因果鏈、Provider 計數與保存分層保持不變。
- 共用 event budget、partial export、診斷 Session 開關及其他 Recorder 規範引用 DIAG-01，不在本文件另訂版本；targeted version read 已明確排除。POST action log、JSON body correlation、Provider attempt 記錄與不主動查詢 Billing 均已核准；Edge log 保留／完整性仍待實際核對，缺失記錄維持 not_observed。
- **目前狀態：** Route 診斷程式及本機測試已補齊；正式 Edge Function 已隨 V3.11.17 部署（travel-route ACTIVE v24）；Edge log 可用性、真實 Route session、保存／Cloud reload 實證仍待核對。M-01 根因調查仍 BLOCKED；不得開始 M-02。

## 15. 2026-12-02 診斷缺口補齊實作與部署狀態

### 15.1 已實作的觀測鏈
- travel-route invoke error 保留原始 Response context、HTTP status 與安全錯誤碼。
- Edge request 在有效 correlation 下產生獨立 edgeRequestId；request received、Provider attempt、cache lookup、reservation claim、query-slot、provider result、cache store、response emitted 階段以 correlationId + edgeRequestId 關聯。識別碼生成失敗時回傳 null，不影響業務請求。
- Provider 結果區分 route_found、no_route、malformed、parse_error、http_error、network／timeout。
- 前端 Route Estimate 建立 estimateRef，route panel、copy、card save／delete、time adjustment 呼叫路徑記錄 adopted／ignored disposition。
- 保存鏈記錄 estimateRef／operationRef、payload prepared、local save、cloud save 結果；既有 RPC 失敗後的正常 Cloud readback 記錄 estimate equality；既有正常 Cloud reload 記錄 hydration source 與 equality，不新增 targeted version RPC 或額外 Cloud read。

### 15.2 驗證與限制
- 已新增 Route diagnostics tests：Provider no-route／malformed／parse-error 分類、stage event correlation、診斷關閉時靜默。
- 前端 request test 驗證 Route invoke error 保留 HTTP status／Response context；verify-travel-route 靜態契約檢查確認 edgeRequestId 與各 stage wiring。
- 已通過 deno check（travel-route／weather-forecast）、相關 Deno diagnostics tests、前端 TypeScript、Recorder／Weather request tests、Route／Weather static verification、lint、production build 及 docs links。
- Route handler 的完整 Supabase Reservation／Query Slot／Provider／Cache Store 串接尚未以獨立 mocked handler integration test 覆蓋；目前由 stage helper 動態測試與 handler static wiring 驗證。尚無正式環境的新實際 route session／save／reload 證據。
- hydration correlation 僅在同一診斷 Session 的正常 Cloud reload 可沿用記憶體中的 estimate context；完整瀏覽器重啟後不保存額外 baseline，跨重啟 equality 仍須新實際 session 證據，不得推定 PASS。
- **M-01 根因調查仍 BLOCKED**：本次完成本機診斷補強，不代表原本 route request／estimate persistence 問題已確認根因；不得開始 M-02。
- 本次未新增 DB／RPC／query／Provider fetch，未改變 Route 業務行為，未修改 DB／Secrets／Cron。診斷 Edge 已隨 V3.11.17 部署；M-01 根因調查仍待新 Session／保存讀回證據。

### 15.3 V3.11.17 實機 trace 後的本機欄位修正

- V3.11.17 Android PWA Session `2452f067-f811-45ab-be4f-f8d489ea33c4` 顯示 90 筆 `saved_estimate_validation` 的六個 origin／destination opaque refs 放在 domain `data`；DIAG-01 §5.2／§11.1 要求 opaque refs 放在 v2 envelope。`sanitizeTypedData()` 沒有這六個 ref 的 typed branch，故每筆六欄被拒，合計可解釋 540 個 `rejectedFieldCount`。
- 本機 develop 已修正：`recordRouteDiagnosticEvent` 接受既有 envelope `refs` 並將 refs 納入 dedupe signature；`saved_estimate_validation` 只把 estimate owner 的 origin card／place refs 放入頂層 `cardRef`／`placeRef`，並自 domain data 與 data allowlist 移除六個 opaque ref 欄位。Destination 仍以既有 confirmed／key-match booleans 表達；此 legacy path 沒有 runtime `estimateRef` handle，故不從 Card／Place／estimate content 推導。
- **使用時機與開關：** 此路徑隨既有 `getSavedTravelEstimate()` 在估算 eligibility validation 時執行；只有存在有效 Diagnostic Session 時才會被 Recorder 寫入並匯出。沒有 active Session 或已停止 Session 時，`recordRouteDiagnosticEvent()` 不記錄事件。此處是診斷觀測，不改 estimate validity／Route 業務流程；既有 Session 以外的歷史事件不會補寫。
- Recorder persistence／JSON export regression 與 source contract verifier 已更新，覆蓋 envelope refs、dedupe、export 與 domain-data privacy；Node 22.23.2／npm 10.9.8 下完整 `npm run build`、`npm run verify:docs-links`、`git diff --check` 曾通過。本次變更仍待提交；未部署，舊 V3.11.17 JSON 不會回補欄位。
- **與後續 M-D1 的界線：** 本修正只解決 saved-estimate validation event 的 origin owner refs 保存；沒有提供 Estimate 的 origin／destination paired endpoint observations，也沒有覆蓋五種 Save caller 的 endpoint pairing。這兩項仍屬 M-D1 剩餘待審範圍。此修正不新增遠端讀取、不補足 estimate-specific Cloud readback；M-01-D／E 仍 BLOCKED。
