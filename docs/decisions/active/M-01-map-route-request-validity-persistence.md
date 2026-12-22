# M-01 — Map 路段估算呼叫、有效性與持久化調查

- **主線：** M（Map）
- **狀態：** PASS（M-01-A／B／C／D／E 均完成。M-01-D 已在同一 V3.11.20 App runtime 取得同一 estimateRef／operationRef 的 Estimate-specific Cloud hydration equality：comparable=true、readbackMatched=true、origin／destination key 相符、expiryValid=true。M-01-E 為有界結論，舊版歷史 unknown 保留。M-02 尚未啟動，待另行指示）
- **前置：** 無；M-01 PASS 後才可開始 M-02。
- **基準：** V3.11.14 route-debug JSON 與同一操作時間窗的 travel-route Edge logs。
- **既有決策：** ADR-006 只規範地點變更後相鄰路段重估行為，不作背景呼叫異常的根因證據。
- **獨立性：** M-01 是 Map 領域調查，可獨立執行，不等待 W／S／T。
- **跨線配合：** S-01／S-02 引用本文件已確認的 Route caller、Edge／cache/provider 分層及請求結果；S 不得重跑 Map estimate、merge invalidation 或保存／重載的領域因果鏈。
- **共用證據規則：** V3.11.14 route-debug JSON 與同一時間窗 travel-route Edge logs 由 M-01 建立唯一時間線與統計；其他文件引用該時間線，不重新匯出或重算同一窗口。

## 1. 問題與目標

使用者已確認畫面反覆「規劃中／完成」的閃跳目前不再出現。本線不再把視覺閃跳當作現行故障；本次調查 Map estimate 的讀取、有效性判斷、重新規劃觸發、Route API 呼叫及保存／重載持久化，確認是否存在不必要的背景請求或資料遺失。

## 2. 範圍與禁止事項

**包含：** estimate eligibility／validity、trigger source、target、cache hit/miss、Edge request／response、retry／duplicate、merge invalidation、保存與重載讀回；診斷補強與各領域根因 Exit Gate 分開判定。

**不包含：**
- 不重做已 PASS 的新增卡片、刪除中間卡片案例。
- 不重做使用者已確認正常的視覺閃跳驗證。
- 不將 ADR-006 的產品行為直接當成 API 異常根因。
- 只有新證據再次顯示 estimate 被 merge 清除，才追查該次 rebase 三方輸入。
- 不把 Edge invoke 次數等同 provider API 次數；cache hit 與 miss 必須分開。
- 不修改程式、測試、DB、Secrets、Edge Function、部署或 Git；缺證據時只列缺口及授權需求。

## 3. 固定分片與執行順序

### M-01-A — 既有 trace 與已 PASS 案例盤點
1. 盤點 V3.11.14 route-debug JSON、同操作時間窗 travel-route Edge logs、既有使用者操作結果及 ADR-002 §8／§11／§12。
2. 標記已 PASS 且禁止重做的案例，以及本次仍可用的新證據。
3. 定義此次調查的 target、時間窗與可用關聯鍵。
4. 若資料同時包含 Workspace caller／Gateway／PostgREST 統計，只記錄來源與查詢條件，標記由 S-02 負責聚合；本分片不重複統計 Gateway／PostgREST。

**產出：** 證據目錄與排除清單。

### M-01-B — Estimate 讀取與有效性
1. 追查 estimate 讀取入口、資料來源及有效性判斷。
2. 核對端點、時間、交通模式、納入計算設定、過期及其他 invalidation 條件。
3. 判斷無效結果是否正確，或是否由資料讀取／序列化造成。

**產出：** estimate validity 決策鏈。

### M-01-C — 重新規劃觸發與 Edge 呼叫
1. 依每筆 request 記錄 source、target、觸發事件、時間及結果。
2. 與同操作時間窗 travel-route Edge logs 關聯。
3. 分開統計前端 invoke、Edge 收到、DB cache hit/miss、provider request；辨識 retry 與相同 target 重複請求。

**產出：** trigger→invoke→Edge→cache/provider 時間線。

### M-01-D — Merge／保存／重載持久化
1. 核對 estimate 建立後是否被 merge invalidation、Pending rebase 或其他 state 更新清除。
2. 核對保存 payload、雲端寫入結果及後續 readback。
3. 只在本輪新證據顯示 estimate 再次被 merge 清除時，才深入該次 base/local/cloud 三方輸入；否則不重跑已完成的歷史案例。

**產出：** estimate 建立至持久化讀回的證據鏈。

### M-01-E — 異常判定與結論
1. 對照實際請求頻率與使用者操作，判定有無不必要背景呼叫。
2. 逐項列出已確認異常、正常行為、排除項與未知。
3. 確認 UI 閃跳不是本次驗收條件，也不把其未復發當成 API 正常證據。

**產出：** Map 呼叫／持久化結論及缺口。

**與 S 線的責任分界：** M 負責 Map estimate 有效性、重新規劃觸發、target Route 呼叫及持久化。S 只核對這些已確認呼叫是否與 Workspace hydration／Effect 觸發重疊，不重做 Map 領域判斷。

## 4. 完成條件（PASS）

- 五個分片均有證據與結果。
- 至少能由 trigger source 追到 request／Edge／cache/provider 分層結果；不可取得部分明確標示。
- 每個被判為重複或多餘的請求均指出其重複依據與操作關聯。
- 保存及重載結果有獨立證據；Edge 200 或 UI loading 結束不能替代。
- 已 PASS 案例及 ADR-006 決策邊界未被重做或混用。
- 明確區分確認事實、推論、排除及未知。

必要證據缺失且無法由既有資料補齊時標記 BLOCKED；不自行新增埋點或擴大測試。診斷 instrumentation 已核准／落地亦不降低此門檻：只有新操作提供必要的 Estimate-specific Cloud hydration comparison，才可判 persistence PASS。

## 5. 執行紀錄

| 分片 | 狀態 | 實際檢查／證據 | 結果／未完成 |
|---|---|---|---|
| M-01-A | COMPLETE | 三份 V3.11.14 原始 route-debug、2026-12-02 兩份 V3.11.16 原始 route-debug、各自同窗 Supabase Edge／Function logs | 已確認 2026-12-02 第一份操作 10 筆 `travel-route` POST：2 筆 `routeEstimate`、4 筆 `placePhotos`、4 筆 `placeAutocomplete`（後者依前端呼叫順序及相應 trace 內部行為歸因；Gateway 未保留 body action）。第二份操作 1 筆 Route POST，與刪除後重估 correlation 一致。既有舊版 2026-12-01 14 筆 POST 的歷史未知項不回頭重查。 |
| M-01-B | COMPLETE | 既有 `getSavedTravelEstimate`、preferred mode、include／節點過濾、expiry 清理、雲端序列化／反序列化及 2026-12-02 validity events | 既有四筆 V3.11.14 estimate 均由 missing_estimate 觸發並建立；159 次 validity 全 valid。2026-12-02 新增／刪除操作後，前端 invalidation 與新 estimate 建立均有記錄；未發現本次新 estimate 被 merge 清除。 |
| M-01-C | COMPLETE（本次操作鏈） | V3.11.16 前端 correlation、`travel-route` Edge v23 Function logs、PostgREST trace、cache／reservation／Provider attempt | 新增高雄與屏東各一筆、刪除中間高雄後一筆，三筆皆有 Route estimate correlation；各自 Provider attemptIndex=1、HTTP 200、resultPresent=true；三筆皆 cached=false，cache reservation／query-slot／store／release 流程成功。第一筆 Session 額外 8 筆 POST 已分類為 4 組候選地點搜尋及照片取得，非額外 Route estimate。 |
| M-01-D | COMPLETE | V3.11.17 Android PWA Session `2452f067-f811-45ab-be4f-f8d489ea33c4`：4 筆 Route estimate save 均以相同 `operationRef` 對上 `trip_editor.save_rpc.started/result`，取得 `rpcOperationId`，RPC 均 `saved=true`。V3.11.20 Android PWA 刪除中間地點案例：127 events persisted、writeFailed=0、dropped=0、truncated=false；正式 Supabase 唯讀核對確認估算仍存在於 `trips.content` 與 `route_estimate_cache`，使用者完整關閉 PWA process 後重新開啟仍正常顯示。另以 V3.11.20 同一 Chrome App runtime 完成 M-D2：Session `1511f99f-3846-4b1a-b243-19dfcb641bb3`，159 events／159 persisted、writeFailed=0、dropped=0、truncated=false；`estimateRef=8ff1a6ed-7752-4001-a3e2-781274300b17`、`operationRef=d44142ca-f35f-48d3-acf2-6d7023ca8505`。Save payload identityMatched=true、originKeyMatches=true、destinationKeyMatches=true、expiryValid=true；`route_estimate_save_cloud_result` cloudSynced=true；同一 operation 的 `route_estimate_hydration_observed` comparable=true、readbackMatched=true、readbackOutcome=matched、originKeyMatches=true、destinationKeyMatches=true、expiryValid=true。 | **M-01-D 持久化驗收 PASS。** 同一 runtime 中 Estimate-specific Cloud hydration equality 已由同一 estimateRef／operationRef 完整配對；另有正式 Supabase 唯讀 snapshot 確認 D2 Drive estimate（164,721 m、7,398 s、相同 origin／destination key、queriedAt 與 expiry）存在。第一次 Drive Save 曾因當時未持有有效 Trip Lease 而回傳 `ADR001_EDIT_LEASE_REQUIRED`／HTTP 403；重新進入管理模式並確認有效 lease 後，新的 Save 成功，該 403 是測試操作前置條件未滿足，不作為產品缺陷判定。D1 Transit Save 因 `departureTimeBasis` 空值而得到 `unknown`，未拿來當 PASS；最終 PASS 證據採 D2 Drive。診斷匯出 `rejectedFieldCount=75` 是 Session 全域欄位拒絕數，不歸因於 Route；159 筆事件仍全部持久化，無 dropped／write failure／truncation。 |
| M-01-E | COMPLETE（有界結論；歷史 unknown 保留） | V3.11.20 Android PWA Session `ebd1825e-b8a2-43ee-8987-d51d818c9f73`、同窗 Supabase function／gateway logs、Route 呼叫鏈與既有回歸測試 | 本次刪除中間地點：1 次前端 Route invoke → 1 筆 Edge POST（action=`routeEstimate`）→ 1 次 Provider fetch（attemptIndex=1、HTTP 200、route_found）；cache miss、reservation/query-slot/store 均成功，無第二次 POST、retry 或 Transit fallback。程式核對所有 Route estimate 均經單一 `getRouteEstimate` invoke；現有呼叫入口屬卡片複製、時間調整、交通面板查詢、卡片保存重估及刪除中間卡片重估等明確操作流程，未找到 Effect 背景呼叫。舊版 2026-12-01 Edge action／cache lookup／Provider attempt unknown 仍保留，不據此宣稱歷史所有 POST 均已歸因；因此結論限於「可觀察的新版操作未發現多餘／重複呼叫」，不是全歷史零異常保證。 |

### 2026-12-01｜M-01 啟動與 A 初步證據盤點

**環境與範圍**
- 專案 `Travel-Companion`，分支 `develop`，啟動時 HEAD `d7a7a8e`，工作樹乾淨。
- 僅讀取 repository、V3.11.14 route-debug 匯出及正式 Supabase logs；未執行程式修改、測試、資料庫寫入、Secrets、Edge Function 或部署操作。
- 依 ADR-002 §14，M-01 可獨立於 W-01／S-01／T-01；未重跑既有新卡片新增與刪除中間卡片 A→C PASS 案例。

**V3.11.14 前端診斷證據**
- 檔案：`travel-companion-route-debug-2026-12-01T02-08-58-289Z.json`。
- appVersion `3.11.14`；gitCommit `77923ec9a808b640ae2e99963e3abc504f5439ad`；session `0f110598-9685-4c02-a845-cff3d2954cd8`；時間 2026-12-01 02:08:58.289–02:11:12.045 UTC；115 events；`truncated=false`。
- 本 session 僅觀察到 2 筆 `route_edge_request_started`、2 筆 `route_edge_response_received`、2 筆 `travel_estimate_created`，皆為 `card-save-auto-route`、drive：
  - 02:09:52.860 UTC，card-1→card-2，前端 traceId `99dfe141-33dc-459c-8d03-b50c2bb65cfc`；前置 validity 為 `missing_estimate`，兩端 place 已確認；回應 success、`cached=false`、950ms；02:09:53.909 UTC render validation 為 `valid`。
  - 02:10:33.022 UTC，card-2→card-3，前端 traceId `fb0ee91e-04f0-4d68-ac75-1377d1414371`；前置 validity 為 `missing_estimate`；回應 success、`cached=false`、943ms；02:10:34.035 UTC render validation 為 `valid`。
- 此 session 未觀察到 `travel_estimate_invalidated` 或 `itinerary-sync-merge` event；未找到明確 save completed、database readback 或 reload event。因此目前只證明前端 request→estimate creation→render validity，不代表持久化 PASS。
- trace 為 Windows Chrome 桌面瀏覽器，非 Android standalone。

**正式 Supabase logs 與關聯限制**
- 2026-12-01 02:08–02:12 UTC 的 `function_edge_logs` 有 4 筆 OPTIONS 與 8 筆 POST；其中 2 筆 POST content length 272，6 筆 POST content length 103／109／240。gateway request_id／execution_id 不等於前端診斷 UUID；M 僅記錄此證據來源與查詢時間窗，不負責 gateway／PostgREST 聚合，額外 caller/action 歸屬留由 S-02 處理。
- `edge_logs` 的 PostgREST `trace_id` 可由 gateway `request_id` 去除連字號得到，已確認兩條 Edge 內部流程：
  - `01a22f5d78dc7bc09bc9985ba72e70c7`：過期 cache DELETE、cache GET、`tc_claim_route_estimate_reservation`、`tc_claim_route_query_slot`、`tc_store_route_estimate_if_owner`、`tc_release_route_estimate_reservation`，各操作均為 2xx。
  - `01a22f5e165072e08ee7c04ea4441461`：同樣的 cache／reservation／store／release 流程，各操作均為 2xx。
- 以上是單一 Edge request 內部的快取與併發控制操作，不是額外前端 Route API 呼叫。gateway request_id 與 PostgREST trace_id 可直接關聯；但前端 route traceId 沒有傳入 `supabase.functions.invoke` headers/body，故前端 trace 與後端 request 不能以 ID 直接 join。前端事件時間與 gateway 時間亦有數秒差異，不以時間接近單獨判定一對一。
- 此時間窗的 Edge/PostgREST logs 未提供可辨識的 Google Routes outbound request/response 記錄；不能將 `cached=false`、RPC 2xx 或 Edge 成功單獨當成 provider 直接 log 證據。

**程式鏈路初核**
- `getSavedTravelEstimate` 有效性依序檢查起終點 place confirmed、非 flight connection、estimate 存在、expiry 可解析且未過期、transit departure time basis 相符、origin／destination place key 相符。此函式本身不檢查 `includeInTravelCalculation`；該欄位在 `getTravelNodeIndexes` 建立相鄰節點前先過濾路段：餐飲預設納入（除非明確 false）、其他預設排除（只有明確 true 才納入）、其他類型一律納入。
- `getPreferredTravelMode` 優先採 `travelModeToNext`，其次既有 estimate.mode，最後 fallback drive；`getTravelSegmentsNeedingEstimate` 只會對 changedIndex 涵蓋的相鄰節點、兩端已確認且不同 place、非 flight、且目前 estimate 無效的路段觸發。
- `removeExpiredTravelEstimates` 會在本機 `tripStorage.readStoredTripRecords`、雲端序列化及反序列化三處執行；只處理 `content.days` 宣告的日別，當 estimate expiry 不可解析或已到期時刪除 `travelToNext` 並記錄 `travel_estimate_removed`。若 origin 的 preferred mode 與 `travelModeToNext` 不一致，則先將偏好正規化為 `getPreferredTravelMode` 的結果。此處理不會因 `includeInTravelCalculation` 單獨清除估算。
- `tripCloudService.toTripRecord` 只驗證 `days` 與 `daysData` 的結構，之後保留 content 並套用上述 expiry 清理；沒有發現將有效 `travelToNext` 重新命名或序列化時刻意排除的欄位轉換。
- `itinerarySync.mergeCardFields` 將 `travelToNext` 作為獨立欄位組合併；place／location／include calculation 依賴改變會 invalidation，若其他依賴有改變但保留 estimate.mode 與合併後 preferred mode 不符，也會刪除 estimate。
- `ItineraryPage.tsx` 保存卡片時依 `getTravelSegmentsNeedingEstimate(savedEvents, changedIndex)` 取待估算路段，逐段以 `card-save-auto-route` 呼叫 `requestTravelEstimate`，將估算寫回 origin card 的 `travelModeToNext` 與 `travelToNext`，再呼叫 `onSaveTripDetail` 保存。
- `travelRouteService.ts` 的前端診斷 traceId 只用於本機 `recordRouteDiagnosticEvent`；呼叫 `supabase.functions.invoke("travel-route")` 時未把該 ID 傳給伺服器。
- `travel-route` Edge 程式在 cache miss、reservation 與 query slot 通過後，呼叫 `requestRoute` 發出 Google Compute Routes fetch，再以 `tc_store_route_estimate_if_owner` 寫入 cache 並 release reservation。此為程式路徑證據，尚非該次 provider 網路交換的獨立正式 log 證據。
- `itinerarySync.ts` 在 base/local/cloud 的 place、location 或 travel mode 相依條件改變時會刪除 `travelToNext` 並記錄 `travel_estimate_invalidated_by_sync_merge`；本次 route-debug session 沒有觀察到該事件。

**目前判讀**
- 已確認：此 route-debug session 有 2 筆前端 auto-route invoke，對應兩個不同相鄰路段；兩筆均成功建立 estimate 且即時 render validity 通過，沒有觀察到前端重複 request 或 merge invalidation。
- 已確認：兩條 Edge 內部流程完成 cache miss 後的 reservation、query slot、cache store 與 release；這些內部 RPC 不得重複計為 client Route request。
- 尚未知：前端 trace 與 gateway request 的直接 ID 關聯、provider outbound 的獨立 log 證據、其他 6 筆 gateway POST 的 action/caller、保存後雲端讀回與 reload persistence。
- 不得將 gateway 2xx、PostgREST RPC 2xx 或 render validity 當成 persistence PASS；本輪亦不據此判定異常重複呼叫。

**分片判定**
- A：COMPLETE（現有證據分類）。14 筆 Edge POST：3 筆有完整 Route cache miss／reservation/store 流程；5 筆有 Place Photo slot claim；1 筆只有 Route cache lookup、命中結果未知；5 筆 action unknown。未知項保留，不宣稱全部歸因。
- B：COMPLETE（分層對照）。前端 4 筆 Route invoke 與 14 筆 Edge POST、內部 DB RPC 分欄；因無共同 request ID，不強制逐筆配對。前端沒有觀察到重複 invoke；provider 實際 HTTP attempt 數未知。
- C：PARTIAL。唯讀確認目前 Trip 雲端仍有 4 筆對應前端操作時間區間的 drive estimate，四筆均具 mode、duration、distance、expiry、originKey、destinationKey、queriedAt；現行 itinerary version 為 17。Trip 在原始 Route traces 後已有更新，不能證明目前資料是未變更的原操作 snapshot；因此不執行 close/reopen。現況快照不是指定 Save 操作與 reload 前後同值證明。
- D：BLOCKED。舊 logs 沒有 Save request body／RPC response 的 saved/version／operationId，也沒有 reload 前後相同 estimate 欄位的版本比對。現有 version 17 與四筆 estimate 不能補足該證據。
- E：NOT STARTED。A/B 已完成現有資料分類；由於 5 筆 action unknown，不宣稱已排除所有 Edge 額外請求；無新增埋點授權，先不擴大調查。

**目前結論**
- 已確認（限本 route-debug session）：兩筆不同路段的 `card-save-auto-route` invoke 均成功建立 estimate，回應為 cache miss，render validation 均為 valid；session 內沒有觀察到重複 invoke、expiry removal 或 sync merge invalidation。
- 已確認（後端 trace 層）：兩條 Edge request 各有完整 cache miss 後保護與 cache store 流程；PostgREST 內部 RPC 不應重複計為 Route API request。
- 未確認：兩筆前端 trace 各自對應哪一筆 gateway request、Google provider 的獨立實際呼叫、其他 gateway POST 的 action/caller、兩筆 estimate 是否寫入同一張卡片並雲端讀回／重載仍有效。
- 所以目前不能判定有異常重複 Route 呼叫，也不能判定保存／重載 PASS；這不是「沒有問題」的結論。

### 2026-12-01｜三份額外 Route DEBUG 與同窗 Edge logs 交叉核對

**證據範圍**
- 使用者提供三份 V3.11.14 Route DEBUG：
  - `travel-companion-route-debug-2026-12-01T06-43-51-082Z.json`，session `bfb5a269-4d7c-4adf-844c-8cbc95f41088`，06:43:51.082–06:45:15.661 UTC，43 events，未截斷。
  - `travel-companion-route-debug-2026-12-01T06-45-25-400Z.json`，session `326556c0-db44-4d29-9e7e-a4537155daea`，06:45:25.400–06:46:55.646 UTC，234 events，未截斷。
  - `travel-companion-route-debug-2026-12-01T06-53-29-410Z.json`，session `edf0b6bc-6fb5-438c-a375-40fbe44402a4`，06:53:29.410–06:54:14.388 UTC，176 events，未截斷。
- 三份皆為 appVersion `3.11.14`、gitCommit `77923ec9a808b640ae2e99963e3abc504f5439ad`、Windows Chrome 一般瀏覽器，`standalone=false`。
- 僅讀取三份 DEBUG 與 Supabase 專案 `omnnmpcbcicpltkkobae` 的三個相同操作時窗 Edge logs；未修改任何 Trip／DB 資料、程式、測試、Secrets 或 Edge Function，未部署、未執行 Git 寫入。

**前端 Route DEBUG 結果**
- 第一份 session：1 筆 `card-save-auto-route`，`card-1 → card-2`，06:44:50.551Z 開始；06:44:51.220Z 成功，669ms，`cached=false`，並記錄 `travel_estimate_created`。
- 第二份 session：3 筆 `card-save-auto-route`，各自對應不同相鄰路段，均成功建立估算：
  - 06:45:55.959Z，`card-2 → card-3`，672ms，`cached=false`。
  - 06:46:15.778Z，`card-3 → card-4`，259ms，`cached=true`。
  - 06:46:38.563Z，`card-4 → card-5`，1,382ms，`cached=false`。
- 第三份 session：沒有 `route_edge_request_started`、`route_edge_response_received` 或 `travel_estimate_created`。共 159 筆 `saved_estimate_validation`，其中 156 筆為 `itinerary-card-render`、3 筆為 `estimate-eligibility`；159 筆的 `reason` 全部是 `valid`。可見路段的端點 key、時間基準及 expiry 均通過當時的前端有效性判斷。
- 前兩份合計 4 筆新估算，四筆在觸發時均先記錄 `missing_estimate`，之後皆成功建立；可見後續 validity 驗證均為 `valid`。三份 DEBUG 沒有觀察到 `travel_estimate_invalidated` 或 `itinerary-sync-merge` 事件。
- 使用者表示其中一筆有調整時間後重新規劃。DEBUG 確實記錄第二份 session 共有三筆不同路段的規劃請求；但事件 schema 沒有獨立的「時間已修改」事件、修改前後 departure value 或 replan reason，故不能從這三份資料確定哪一筆是時間調整直接觸發，也不能用時間基準匹配成功反推時間變更原因。

**Route Edge／PostgREST logs 結果**
- 依三份 session 各自時間窗查詢：前兩個時間窗合計有 14 筆 `travel-route` Edge function POST，均 HTTP 200；第三份時間窗沒有 `travel-route` POST。這 14 筆是 Edge 接收的實際 POST 數，不等同 14 次 Google provider 呼叫。
- 前端 DEBUG 僅有 4 筆可見 Route invoke，而兩個時間窗的 Edge POST 合計 14 筆；現行前端 `traceId` 沒有傳入 `supabase.functions.invoke("travel-route")` 的 headers/body。兩層事件沒有可直接 join 的共同識別碼，且部分 Edge POST 時間早於 DEBUG 中相應操作事件，因此不能以時間接近或 payload 長度推定一對一歸屬，也不能把 14 筆全部認定為本次手動操作造成。
- Edge/PostgREST 可確認三組完整內部 route cache transaction，每組均包含 `tc_claim_route_estimate_reservation`、`tc_claim_route_query_slot`、`tc_store_route_estimate_if_owner`、`tc_release_route_estimate_reservation`，四種 RPC 均 HTTP 200。各組 PostgREST `trace_id` 是其 Edge request_id 去除連字號後的值，證明這些 RPC 屬於該 Edge request 的內部流程，不是額外前端 Route invoke。
- 前端 4 筆中 3 筆回報 `cached=false`、1 筆 `cached=true`。三組內部 reservation/query-slot/store/release 流程與前端四筆沒有直接共同 traceId；只能確認 Edge 內部有這三組成功流程，不能指定哪一組逐筆對應哪個前端 trace。`cached=true` 與沒有新增 cache-store 流程相容，但仍不以此作無 ID 情況下的逐筆配對。
- 已查詢的正式 function logs 沒有可獨立辨識的 Google Routes provider request／response 記錄。程式分支可說明 cache miss 後會走 `requestRoute` provider path，但 `cached=false`、Edge HTTP 200 或內部 RPC 200 都不能單獨證明實際 provider outbound 次數。

**保存／重載證據**
- 三個時間窗均可見 `tc_save_itinerary_days` POST HTTP 200；但 gateway logs 沒有保存 payload、response body 中的 `saved`／version、estimate 專屬 operation ID，無法判斷哪一次 Save 包含上述四筆估算。
- 三份 DEBUG 均沒有明確的 save-completed、雲端 readback 或 reload event。第三份的 159 次 `valid` 是前端當時的有效性驗證，不能單獨證明資料來自本次重新開啟後的雲端讀回。
- 因此目前只證明前端 estimate 建立及有效性；不證明 estimate 已持久化，也不證明重新載入後仍由雲端恢復。

**Weather／W-01 證據隔離**
- 三份 DEBUG 同時含 Weather events，且各自使用 Weather trace／correlation ID；這些呼叫與 `travel-route` 是不同 Edge Function，不納入 M-01 Route request 數。
- 第一份的 Weather trace 包含 `dbeb031b-58be-4b4e-90db-eba931248130`、`d36bda60-f9c9-4a88-89b3-9ee1be0c6975`；第二份包含 `89ea89e4-f12c-4dc4-a5c6-c96b2bcc22f5`、`6c8f3700-40d0-4597-b7c0-64362fdbb09b`、`dfb0f1c0-8dab-4b62-8a28-d49d665d1e43`；第三份為 `62658a50-eba1-4405-87f6-c1b6a8d215e4`。其 Weather provider／cache／retry 結果留給 W-01 使用，本文件不重複進行 Weather 根因分析，也未修改 W-01 文件。

**本輪判定**
- 已確認：四筆前端 route estimate 都成功；其中一筆前端回報 cache hit；第三份 session 內前端持有的估算均通過 validity check，且無新 Route invoke。
- 已確認：同窗 Edge 有 14 筆 `travel-route` POST 200，以及三組完整且均為 2xx 的內部 cache reservation/store/release RPC 流程。
- 尚未知：14 筆 Edge POST 與 4 筆前端 Route invoke 的逐筆關聯、超出前端事件的 Edge POST 來源、Google Routes provider 實際 outbound 次數、四筆 estimate 寫入哪次 Save payload，以及重開／重載後的雲端讀回結果。
- 使用者所述「調整時間後重新規劃」已保留為操作背景；但 DEBUG 沒有時間變更前後值或明確 replan reason，現有證據不足以將某一筆 Route request 唯一歸因於時間變更。
- **M-01 PASS。** 五個分片 A／B／C／D／E 均已達成各自完成條件；M-01-E 的歷史 unknown 仍保留，不作全歷史零異常保證。M-02 尚未啟動。

## 6. 排除計畫（2026-12-01；僅既有證據與最小安全驗證）

### 目標與限制
本計畫只排除兩個未決問題：同窗 14 筆 `travel-route` POST 的 action／Route estimate 歸屬，以及 estimate 是否經保存後能從雲端讀回。不得把 Edge POST 數、前端 Route invoke 數、Google provider HTTP 次數或 DB RPC 次數混為同一指標。不得改動正式 Trip、正式 DB、Secrets、Edge Function、部署、程式或測試；不得重做新增卡片／刪除中間卡片既有 PASS 案例，也不擴大到 W-01 Weather 歸因。

### A. 先用現有 14 筆 Edge POST 排除非 Route request（不要求使用者重做操作）
1. 以既有三份 DEBUG 的 UTC 時窗重新使用既有 Edge logs，不擴張時間窗；列出每筆 `travel-route` POST 的 `request_id`、`execution_id`、時間、HTTP status、content_length。不得輸出 JWT、apikey、使用者識別或 IP。
2. 以 Edge Function 的 `execution_id` 將同一次 function invocation 的 log 聚合；對每筆 POST 僅判定以下類別：
   - 非 200／驗證拒絕／失敗；
   - 不是 `routeEstimate` action（由 action 分支的可驗證 RPC／log 證據排除；不得只依 content_length 猜 action）；
   - `routeEstimate` cache hit（有 cache GET 命中、無 reservation／query-slot／store 流程）；
   - `routeEstimate` cache miss（有 reservation／query-slot；若有 store 亦記錄）；
   - 無足夠 invocation 內部證據，列為 unknown。
3. 對 cache miss 再區分「Edge 進入 provider requestRoute 分支」及「provider 實際 HTTP attempt」。目前 Edge 程式在 transit 首次無結果時會 fallback 再呼叫一次 provider；因此一個 Route estimate invocation 可能對應 1 或 2 次 provider HTTP。除非既有 function log 有可識別 dispatch／response，否則只標記「程式分支可達，實際 attempt 數 unknown」，不由 `cached=false` 推斷實際數量。
4. 以同一 execution 的所有 PostgREST request_id／trace_id 做內部 join；這是可驗證的直接關聯。前端 trace UUID 未送入 Edge request，現有 14 筆無法直接 join 至 4 筆前端 trace。時間相近、content_length 相同、同一使用者或同一 session 均不是充分配對依據。
5. 完成後輸出分類總表：Edge POST 總數、可證明 Route estimate 數、可證明非 Route 數、cache hit、cache miss、失敗、unknown；另列內部 DB RPC 次數，不計入 Edge POST 次數。若既有 log 不足以分類，停止在 unknown，不新增埋點。

**A 完成判準：** 每筆 Edge POST 有一個有證據支持的分類，或明確列 unknown；非 Route action、Route estimate、內部 RPC 三者分離。若仍有 unknown，A 可完成「現有證據分類」，但不能宣稱 14 筆已全部歸因。

### B. 只用既有資料確認 Route estimate 分支，不再手動重跑已 PASS 案例
1. 以前端 DEBUG 的 4 筆 request 及第三份 159 筆 validity events 作為唯一前端事件來源。
2. 以 Edge invocation 的 cache／reservation／query-slot／store 內部記錄作後端分層來源；不嘗試以時間或 payload 長度強制配對。
3. 將前端記錄的 `cached=false/true` 與 Edge 可證明狀態並列，不把它們當成同一 request 的證明。
4. 時間調整情境只保留使用者操作敘述及現有三筆 route request；既有資料沒有記錄修改前後 departure time 與 replan reason，不再推斷是哪一筆。若後續自然取得此類證據再引用，不要求為此單獨重做時間調整。
5. provider 數量若無 request-level dispatch／response log，維持 unknown；不另外查整體 Google 帳單或擴大到其他日期。

**B 完成判準：** 已把前端 4 筆、Edge POST、cache hit/miss、provider 可證明範圍分欄呈現；清楚標示不可配對項目。

### C. 以現有保存程式契約及人工一次性重載驗證持久化（只有在使用者確認可用現存原始 Trip 操作時才執行）
1. 先從現有程式路徑確認保存結果的既有證據：`saveItineraryDaysDataCloud` 呼叫 `tc_save_itinerary_days` 時已有 `operationId=crypto.randomUUID()`、回傳 `saved/currentVersion/updatedAt`；`useTripWorkspace` 的錯誤分支會讀取 cloud version 與完整 Trip，再以 `sameItineraryDaysData` 比對。這些是程式具備能力，不代表三份舊操作已留下相關 trace。
2. 不再用 Gateway 的 `POST 200` 充當 Save 完成；只接受同一次操作能對應的前端 save completion／RPC result，或能獨立確認版本與 `daysData` 內容相等的雲端 readback。
3. 若使用者手上那筆現有操作仍保留原本卡片及 estimate，才做一次最小操作：不修改卡片、不重新規劃，只關閉該 Trip，再重新開啟一次；必要時使用一般瀏覽器重新整理一次。重新開啟後只檢查原 estimate 的 mode、duration／distance、expiry 與相鄰端點關係是否仍有效，不記錄 Trip/Card/Place ID 或完整行程內容。
4. 匯出一份包含該次既有操作與重載的 Route DEBUG；只核對有無既有事件。若沒有 save completion／readback 記錄，UI 重開後仍看到 estimate 只能證明頁面恢復該值，不能單獨證明來自雲端（可能來自 LocalStorage）。
5. 只有在 reload 前後可取得雲端 itinerary version，且重載後 `daysData` 的指定 estimate 欄位相等，才能判定 persistence PASS。若當前 DEBUG 沒有這些欄位，現行正式版本無法靠 UI／Edge logs 完成此證明；將 D 保持 BLOCKED，不臨時加埋點。
6. 如現有原始 Trip 已經不存在或已被改動，不要求使用者重建／修改正式行程，也不對正式 DB 發出補查寫入；將本輪 persistence 証據缺口列明，等待未來正常工作中自然產生的合格讀回證據。

**C 完成判準：** 取得估算特定的雲端保存版本及重載內容比對；否則清楚判定目前版本證據不足、維持 BLOCKED，不把 UI 可見性或 Save HTTP 200 當成持久化。

### D. 最終排除判定
1. 只有 A 完成後，才判斷 14 筆 Edge POST 有多少為 Route estimate、多少為其他 action、多少仍 unknown。
2. 只有 B 完成後，才判斷 4 筆前端 Route invoke 是否有已知重複；不以 14 對 4 的差值直接判異常。
3. 只有 C 取得估算特定 readback 證據，才判定 persistence PASS。
4. 若 A 的 unknown 不影響「前端 4 筆沒有重複 invoke」的結論，可以保留該局部結論；但不得宣稱所有 Edge extra POST 已排除。若 C 無法取得雲端讀回證據，M-01 依既有 PASS 條件維持 BLOCKED，M-02 不得開始。

### 本計畫不做
- 不為了湊出 14 對 4 的一對一映射而靠時間猜測。
- 不要求再次新增卡片、刪除中間卡片或重做已 PASS 情境。
- 不因「調整時間後重新規劃」單獨重跑一輪操作；現有資料沒有時間變更事件。
- 不查詢／修改正式 Trip 資料，不清 cache，不改資料庫 schema，不增加正式 log／telemetry，不部署。
- 不把 Weather trace 或 W-01 的 Edge 請求納入 M-01 統計。

### 2026-12-01｜排除計畫 A／B 執行結果與 C 雲端快照核對

**A — 既有 14 筆 Edge POST 分類**
- 使用原有時間窗 `2026-12-01T06:43:40Z`–`2026-12-01T06:47:05Z` 查詢 `function_edge_logs` 與 `edge_logs`，未擴張日期或時間範圍。14 筆 `POST /functions/v1/travel-route` 全為 HTTP 200；依 `execution_id` 分為兩組：`3e78ebf4-d18d-4bd3-92fc-2f80764af0d5` 共 5 筆（06:44:11.753–06:44:43.120 UTC），`a1fd3691-4968-4fc5-9540-331db1dd4049` 共 9 筆（06:45:43.472–06:46:31.847 UTC）。
- 以每筆 gateway request_id 去除連字號後，對照 PostgREST `trace_id`，可將內部操作回連到特定 Edge POST。可直接證明：3 筆 POST 各自執行完整 route cache miss 路徑（過期 cache 清理／cache lookup、`tc_claim_route_estimate_reservation`、`tc_claim_route_query_slot`、`tc_store_route_estimate_if_owner`、`tc_release_route_estimate_reservation`，均 2xx）；5 筆 POST 各自出現 `tc_claim_place_photo_slots`，可確定其執行 Place Photo slot claim，不計為 route estimate；另 1 筆 POST 只有 route cache 清理與 lookup 記錄，無法從 HTTP GET status 確認 cache 是否命中；剩餘 5 筆沒有足以辨認 action 的內部事件，列 unknown。
- 分類總表：14 Edge POST = 3 個有完整 Route cache miss 證據 + 5 個 Place Photo slot claim + 1 個 Route cache lookup（命中結果 unknown）+ 5 個 action unknown；14 筆 POST 全為 HTTP 200，失敗 0。內部 Route RPC 各 3 次 claim reservation、claim query slot、store、release，合計 12 次 RPC；另有 5 次 Place Photo slot claim。內部 RPC 是 Edge request 的子操作，不另算 Edge POST。
- 上述只能證明 3 個 Edge POST 走過 route cache miss／reservation/store；沒有 request-level provider dispatch／response log，故 Google Routes provider 實際 HTTP attempt 數仍 unknown。程式路徑在 transit fallback 情境可能再次呼叫 provider，不由 cache miss 或 Edge 200 推算次數。
- A 判定：**完成現有資料分類**。仍有 5 筆 action unknown，另 1 筆 cache lookup 不能確認 hit；不得宣稱 14 筆已全部歸因，也不得用 content_length 或時間強行分類。

**B — 前端、Edge、cache/provider 分層**
- 前端基準仍為三份 DEBUG 中 4 筆成功 Route invoke：3 筆 cached=false、1 筆 cached=true；第三份 session 159 筆 validity 全為 valid，沒有新 Route invoke。前端 traceId 未送入 Edge request，不能將四筆前端事件與上述三筆 cache miss POST 逐筆配對。
- Edge 層可證明 3 筆 route cache miss transaction、5 筆 Place Photo slot claim、1 筆 route cache lookup 但命中結果不明、5 筆 unknown。故 14 與 4 的數量差不能直接判為多餘 Route request；目前沒有證據顯示前端四筆有重複 invoke。
- Provider 實際 HTTP attempt 數仍 unknown。使用者所述時間調整後重新規劃仍無可識別的 edit-before/after 與 replan reason；不推斷是哪筆。
- B 判定：**完成分層對照**；Edge action unknown 與 provider attempt unknown 保留，不宣稱全部排除。

**C — 現有正式 Trip 雲端快照（唯讀）**
- 以既有 Edge route cache log 所見 Trip 定位進行唯讀查詢，沒有讀取或輸出完整行程內容、卡片名稱或地點。`public.trips.content.daysData` 有第 1 天 5 張卡片，其中 4 張有非 null `travelToNext`；四筆皆為 drive，具備 duration、distance、expiry、originKey、destinationKey、queriedAt。四筆 expiry 在查詢時皆未到期。
- 四筆目前雲端 estimate 的 `queriedAt` 分布為 `2026-12-01T06:44:51.220Z` 至 `2026-12-01T06:46:39.945Z`，與前端四筆 Route estimate 成功完成時間區間相符。此為高度一致的雲端現存快照佐證：**目前正式 Trip 雲端資料確有四筆對應時間區間的 drive estimates**。
- `itinerary_trip_versions` 現行版本為 17，版本表 `updated_at=2026-12-01 06:53:56.427456+00`；`trips.updated_at=2026-12-01 06:53:56.410741+00`。同窗另可見多筆 `tc_save_itinerary_days` POST 200 及 Trip GET 200，但 logs 沒有 Save request body、RPC response body 的 `saved/currentVersion/updatedAt`，也沒有 estimate 專屬 operation ID 或 reload 前版本，因此無法證明哪次 Save 寫入這四筆、也無法從現存資料完成 reload 前後同一欄位的版本比對。
- C 判定：**雲端現存資料快照已確認；指定四筆 estimate 的保存操作歸屬與 reload 前後同值仍未證明**。不得將現況存在、Save HTTP 200 或 Trip GET 200直接宣告為完整 persistence PASS。瀏覽器已可見同一測試 Trip，但 DB `updated_at` 為 `2026-12-01T06:53:56.410741Z`，晚於前兩份原始 Route 操作 trace，且亦是第三份 Weather DEBUG 操作時窗中的後續更新；目前無法證明原始 route 操作 snapshot 未被後續操作改動。因此依 C-6 不以目前 Trip 進行 close/reopen，避免把後續改動後的資料誤當成原始估算 persistence 驗證。未執行 UI 關閉／重開；未修改正式 Trip／DB。

**本輪整體判定**
- A、B 已依現有資料完成分類與分層；未知項目有明確保留。
- C 已取得目前雲端現存 4 筆 estimate 與 version 17 證據；但目前瀏覽器顯示的 Trip 在原始 Route DEBUG 操作後仍有更新（`trips.updated_at=2026-12-01T06:53:56.410741Z`），因此不能證明它仍是未變更的原始操作快照。本輪未執行 UI 關閉／重開，避免把較晚更新後的現況冒充原始操作的 reload 驗證。缺少估算特定 operation／前後版本／reload 同值證據，因此 M-01 仍 **BLOCKED**，M-02 不得開始。
- 本輪全程唯讀；未修改正式資料、程式、測試、Secrets、Edge Function 或部署；未執行 commit/push，未觸碰 W-01／T-01。

## 7. 下一步與可執行改善方向

### 7.1 原始時間窗的補查結果（2026-12-01；唯讀）
- 以 Supabase `query_logs` 在原時間窗 `2026-12-01T06:43:40Z`–`2026-12-01T06:47:05Z` 重新查核 `POST /rest/v1/rpc/tc_save_itinerary_days`：共有 **9 筆 POST HTTP 200**，另有 2 筆 OPTIONS 200。POST 時間為 06:44:16.423、06:44:18.471、06:44:43.411、06:44:45.224、06:44:59.559、06:44:59.827、06:45:48.847、06:46:08.279、06:46:32.129 UTC。這只證明 RPC 請求成功到達並回應 HTTP 200，不證明每筆回傳 `saved=true` 或包含四筆 Route estimates。
- 核對 `private.itinerary_save_authorizations` 欄位及資料：表目前 0 rows；原時間窗沒有可對應的 transaction／operation ID。
- 核對 `private.itinerary_day_history`：原時間窗只有 1 筆快照，`captured_at=06:44:16.471443Z`、`source_updated_at=02:45:49.296106Z`、當日 `previous_items` 為空陣列；不能代表四筆估算保存前的內容，也無法連到九筆 Save RPC 中的任何一筆。
- `private.tc_capture_itinerary_day_history()` 的實際函式定義使用 `ON CONFLICT (trip_id, day, bucket_start) DO NOTHING`，且每 Trip／day／hour 只保留一筆舊資料快照（每 day 最多 30 筆）。因此這份 history 本身不是逐次 Save audit log；在同一小時內不會保存每次完整前後狀態。該筆 history 的 `previous_items` 為空陣列，也不是四筆 estimate 的保存前快照。
- 權限查核：目前 Supabase SQL 工具連線角色是 `postgres`，已具 `private` schema USAGE 及相關表 SELECT 權限；該角色亦有寫入類權限。`query_logs` 是 read-only。**不需要擴大任何資料庫權限；也不應為 M-01 再授予權限。** 本輪只執行 SELECT／read-only logs，未寫入資料。

### 7.2 目前不要做的事
1. 不要關閉／重開目前那筆 Trip 來冒充原始 Route 操作的 reload 驗證：其 `updated_at` 晚於原 Route traces，原始操作 snapshot 已無法證明未被後續操作改動。
2. 不要求使用者重做新增卡片、刪除中間卡片或時間調整；也不為原始資料不足而建立新的正式 Trip 測試情境。這些都不是目前計畫授權的補證方式。
3. 不擴大 DB 權限、不加查所有歷史 Trip、不查帳單、不推算 provider request 數，也不改正式資料。

### 7.3 真正缺失的證據與最小診斷補強（需另行核准後才實作）
- **前端 Route→Edge 關聯缺口：** `src/services/travelRouteService.ts:getRouteEstimate()` 產生的 `traceId` 只寫入本機診斷；`supabase.functions.invoke("travel-route")` 沒有傳送該 ID。需要未來由前端送出 opaque correlation ID，Edge 以相同 ID 記錄 ingress／action 分支，才能逐筆 join。不得記錄 Trip、Card、Place ID、座標、API key 或 provider body。
- **Provider HTTP attempt 缺口：** `travel-route` 的 `requestRoute()` 可能在 Transit fallback 再呼叫一次；目前只有 Edge ingress、cache／RPC 事件，沒有每次 provider dispatch／response 的結構化事件。最小補強是在每次 provider fetch 前後記錄同一 opaque correlation ID、attempt 序號、mode、結果類別／HTTP status／耗時；不記錄 request body、response body 或 API key。
- **Save／readback 缺口：** `src/services/itineraryCloudSaveService.ts:saveItineraryDaysDataCloud()` 已產生 `operationId`，RPC 亦回傳 `saved/current_version/updated_at`，但目前沒有將這些資料寫入 Route DEBUG；`src/hooks/useTripWorkspace.ts` 的成功路徑亦未留下對應的 readback evidence。最小補強是在 save completion 記錄 opaque operation ID、saved、currentVersion、updatedAt；在實際雲端讀回時記錄 observedVersion、updatedAt、estimate 欄位比對布林結果。不得輸出 daysData、Trip/card/place identifiers 或完整估算內容。
- 上述需要修改前端診斷及 `travel-route` Edge logging，屬程式／Edge 診斷變更；**目前沒有授權實作、部署或修改任何程式**。若之後核准，先在本機測試驗證資料白名單及關聯，再由使用者另行核准正式發布／Edge 部署。
- 2026-12-01 已完成獨立設計附件：[M-01 Route 端到端診斷補強設計](M-01-map-route-diagnostics-design.md)，並已依 DIAG-01 對齊共用 v2 event envelope、operationRef／correlationId／rpcOperationId、random opaque estimateRef、typed allowlist、10,000-event shared cap、Recorder integrity／partial export 及跨 reload 不可假配對規則。四份文件目前等待整體審查；不構成實作或部署授權。

### 7.4 M-01 下一個實際動作
- 原始 2026-12-01 操作的 Save 歸屬及 reload 同值證據，已由既有 logs、private save authorization 與 day history 的資料保留能力證明不可恢復；不再重查同一時間窗、不再重開已變動 Trip，也不再擴權。
- **M-01 維持 BLOCKED**：原始案例的持久化驗證缺口無法由既有資料補齊；M-02 不得開始。
- 若未來日常操作自然產生新的合格 Route／Save／readback trace，才可作為新的證據追加；若要主動重做控制式操作或補強診斷程式，必須先取得使用者對新驗證／診斷變更範圍的明確核准。此為 2026-12-01 階段結論；後續核准與實作另記於下節。

### 7.5 2026-12-02 診斷缺口補齊（使用者核准）
- 使用者明確核准 W-01／M-01 本機診斷缺口補齊；範圍僅限程式、測試與文件，不包含部署、DB、Secrets、Cron、commit／push。
- 已補齊 Route invoke error 的 HTTP Response context／status 保留、Edge edgeRequestId、cache／reservation／query-slot／provider／cache-store／response 階段事件，以及 Provider no-route／malformed／parse-error 分類。
- 已補齊前端 estimateRef materialization、panel／copy／card save／delete／time-adjustment adopted／ignored disposition，以及 route estimate payload、local save、cloud save、既有 readback 與正常 Cloud reload hydration correlation。
- 已新增 Route diagnostics 動態測試與靜態 wiring 驗證；已通過 Deno diagnostics tests、Edge deno check、前端 TypeScript、lint、production build、docs links。
- Route Edge 完整 mocked handler integration、正式 Edge log coverage／retention、真實 Route／Save／reload session 仍未驗證；同一 runtime reload 以外的完整瀏覽器重啟無法延續記憶體 baseline。M-01 根因調查仍 BLOCKED，不得開始 M-02。
- 未新增 DB／RPC／query／Provider fetch，未改變 Route 業務行為，未部署／修改 Secrets／Cron，未 commit／push。

### 7.6 2026-12-02 V3.11.17 Android PWA Route／Save 實機證據

- **來源：** `travel-companion-route-debug-2026-12-02T12-57-26-658Z.json`；Session `2452f067-f811-45ab-be4f-f8d489ea33c4`；appVersion `3.11.17`；gitCommit `d46f1367e08ca21cedc3160877af17515e699636`；Android／Chrome／standalone PWA；371 events，371 persisted，writeFailed=0、dropped=0、truncated=false、queueDrained=true；`rejectedFieldCount=764`，故 `integrityStatus=incomplete`。
- **Route estimate→Save RPC 關聯：** 本 Session 有 4 筆 `route_estimate_save_cloud_result`。每筆 `operationRef` 均與同一操作的 `trip_editor.save_rpc.started/result` 相同，並可取得 `rpcOperationId`；4 次 RPC 均 `saved=true`。版本依序為 expected/current 6→7、7→8、9→10、10→11。`route_estimate_save_payload_prepared` 與 local save 階段的 `identityMatched=true`，證明估算在送出前的本地 payload 中存在。

| Route correlationId | operationRef | rpcOperationId | Version |
|---|---|---|---|
| `92d0ea51-a4c9-41a1-8ec7-065d5a8ad153` | `4a71a870-e962-4baf-80c7-ad1ceee5d283` | `3a46f879-7977-49d4-b22d-80c28c192512` | 6→7 |
| `91894bf9-26f1-4c29-9fc6-77cbf7460a22` | `d914671a-a24f-4dc6-8cd1-7479bd6b48dd` | `9935f309-6ae8-4e2f-81ae-9ab7a705186f` | 7→8 |
| `766f48d6-8c25-4d2e-97a1-9b1c626bd0ec` | `d230630d-b072-4388-a5b3-5f901e38d1d9` | `5297c9d2-9e5b-4183-abaa-94e3307f13b8` | 9→10 |
| `3790bedd-b464-4586-b1b3-6e4bb099fec3` | `0bde68ef-1a5e-4ac7-a53a-64eeaf8aecf1` | `23a4e118-43dc-475b-bc86-91ef318fe48a` | 10→11 |

- **仍缺 estimate-specific readback：** 四筆 `route_estimate_save_cloud_result` 全為 `cloudSynced=true`、`readbackObserved=false`；本 Session 沒有 `route_estimate_hydration_observed` 或 `route_estimate_save_readback`。`trip_editor.version_read` 的 `stage=readback` 只讀取版本，不是 estimate 欄位讀回。故可確認 Save RPC 成功及 operation 關聯，不能宣稱四筆 estimate 已經雲端讀回同值。
- **readback context 限制：** `useTripWorkspace.ts` 的 `routeEstimateReadbackContextRef.current` 在每次 Save 以 `routeEstimateDiagnostics` 覆寫；後續 `reloadCurrentTrip(true)` 只會比較當時仍保留的 context。連續完成四次 Save 後才做一次 Cloud reload，最多只能驗證最後一次 Save 的 estimate；若要逐筆驗證，需每次 Save 後各自觸發 readback，或另行核准調整診斷 context 保存方式。
- **validity 診斷欄位丟失根因：** 本 Session 有 90 筆 `saved_estimate_validation`（86 `valid`、4 `missing_estimate`）。`getSavedTravelEstimate()` 每筆都傳入 `originCardRef`、`destinationCardRef`、`originPlaceRef`、`destinationPlaceRef`、`estimateOriginPlaceRef`、`estimateDestinationPlaceRef` 六個 opaque refs；雖列在 `SAFE_DIAGNOSTIC_KEYS`，但 `sanitizeTypedData()` 沒有 opaque-ref 字串型別分支，這六個欄位不在 `boundedStringKeys`，最後落入只接受 number／boolean 的 fallback 而被拒絕。因此此路徑預期造成 90×6=540 個 rejected fields；764 總數中其餘 224 個來源尚未拆解，不可歸因到特定 domain。這也解釋匯出 JSON 為何看不到 validation 的卡片／地點參照。
- **判定：** 本 Session 已補足 Route estimate→Save RPC operationRef／rpcOperationId 關聯，但沒有 estimate-specific Cloud readback；M-01-D／E 維持 BLOCKED，M-02 不得開始。六個 opaque refs 原先放在 `data` 與 DIAG-01 §5.2／§11.1「opaque UUID／ref 一律放頂層 envelope」規則衝突；不可單純放寬 `boundedStringKeys` 讓 refs 留在 data。
- **診斷修正（本機 develop，尚未部署）：** `recordRouteDiagnosticEvent` 現在可接收既有 envelope `refs`，並將 refs 納入 dedupe signature；`saved_estimate_validation` 改為將 estimate owner 的 `originCardRef`／`originPlaceRef` 放在頂層 `cardRef`／`placeRef`，從 domain data 移除六個 opaque refs，並自 data allowlist 移除這六個鍵。此處只保留 estimate owner（origin）識別；destination 的確認與 key-match 仍以既有 boolean 欄位表達，不保留 destination card/place 的 opaque refs，也沒有擴充共用 schema。此 legacy validation path 目前沒有可沿用的 runtime `estimateRef` handle，因此依設計的「estimateRef（可得時）」規則先不輸出；不得以 Card／Place ID 或 estimate content 推導 estimateRef。
- **驗證：** 新增 recorder persistence/export regression，確認 `cardRef`、`placeRef`、`correlationId` 出現在 v2 envelope、domain data 不含 opaque refs，且有效 refs 不增加 `rejectedFieldCount`；更新 source contract verifier。使用 Node 22.23.2／npm 10.9.8 執行 `npm run build` 全鏈成功（含 Route diagnostics verifier、recorder tests、兩份 TypeScript noEmit、Vite production build 與 postbuild security/weather bundle checks）；`npm run verify:docs-links` 與 `git diff --check` 亦通過。尚未部署、commit 或 push。
- **後續驗收界線：** 下一份含此修正的 Android/PWA 診斷匯出，應確認 90 筆 `saved_estimate_validation` 的 origin card/place refs 能出現在頂層，且不再由這六個 data 欄位造成約 540 次 rejected fields；其餘 224 個舊 Session rejected fields 來源仍未知。這項診斷修正不補足 estimate-specific Cloud readback，M-01-D／E 仍 BLOCKED。

### 2026-12-03｜M-D1／M-D2／M-D4 修改範圍與 TDD 驗收計畫

- **文件整理：** 新增 [M-01 Route Estimate 診斷缺口修改範圍與 TDD 驗收計畫](M-01-route-estimate-diagnostic-gap-plan.md)，狀態 Proposed，交由 DIAG-01 進行整合審查。
- **修改包：** M-D1 endpoint opaque refs；M-D2 同一 runtime 內按 Trip／estimateRef 累積及隔離多筆未核對 context；M-D4 完整 Estimate content equality 與 expiry validity 分離。
- **TDD 範圍：** endpoint envelope／匯出隱私、五種 Save caller 的起訖節點配對、多次 Save context 累積與 Trip 隔離、欄位 equality／unknown 狀態，以及既有 Route／Itinerary／Recorder regression。
- **明確排除：** M-D3 跨完整 runtime reload baseline 持久化；成功 Save 後新增 Cloud readback；任何新增 RPC／DB query／Provider fetch／Trip reload；業務保存及 Route 行為修改。
- **待 DIAG-01 決定：** `queriedAt`、`transitDaytimeFallback`、`transitVehicle` 是否屬於 equality 契約；endpoint event／context lifecycle／unknown 語意細節。
- **狀態與限制：** 本次只整理文件，未修改程式或測試，未執行 TDD；M-01-D／E 及 M-01 整體仍 BLOCKED，M-02 不得開始。未 commit／push。

### 2026-12-03｜DIAG-01 §18 核准修改與 M-01 診斷 TDD 驗證

**核准與實作狀態**
- DIAG-01 §18.5 已獲使用者核准；DIAG-01 作為共用診斷工作線統一負責 Recorder／W／M 的診斷實作與 TDD。M-01 不再將 M-D1／M-D2／M-D4 列為 Proposed 待審。
- M-D1 已落地：每筆 Estimate 的 origin／destination paired endpoint observations，五種 Save caller 依有效旅行節點配對；`endpointRole` 限定 `origin`／`destination`。既有 origin owner refs、envelope refs 與 dedupe 保留，不重做。
- M-D2 已落地：runtime memory context 支援同 Trip 多批累積、Trip 隔離、Trip＋estimateRef 去重、revision guard；只在對應既有 Cloud snapshot／error-recovery readback 成功時消費。Local／Pending／offline／null／failed／stale revision 保留；TTL 10 分鐘、容量 100，超限／過期標 incomplete／UNKNOWN；Session stop／hook teardown 清理。不寫 LocalStorage／IndexedDB。
- M-D4 已落地：比較 endpoint identity、originKey／destinationKey、mode、durationSeconds、distanceMeters、expiresAt 欄位內容及 Transit departureTimeBasis；expiry validity 獨立判斷；queriedAt／transitDaytimeFallback／transitVehicle 僅作 provenance；baseline／必要欄位／Cloud snapshot 缺失時回報 UNKNOWN，不輸出原始 keys。
- 明確排除仍有效：M-D3 跨完整 runtime baseline 持久化、成功 Save 後新增 Cloud readback、任何額外 RPC／DB query／Provider fetch／Trip reload；不改業務 Route／Trip 保存行為。

**本輪重新驗證（TPEPC-TM7503-01／NICE-GREEN，Node 22.23.2／npm 10.9.8）**
- `npm run test:route-estimate-diagnostic-context`：PASS（context accumulation／dedupe／Trip isolation／revision guard／Cloud-only consume／TTL／capacity／equality／UNKNOWN，含非 Transit departureTimeBasis 不適用案例）。
- `npm run verify:temporary-route-diagnostics`：PASS。
- `npm run verify:travel-route`：PASS。
- `npm run verify:itinerary-travel`：PASS。
- `npm run verify:itinerary-order`：PASS。
- `npm run verify:v31012-itinerary-sync`：PASS。
- `npm run verify:v370-time-adjustment`：PASS。
- `npm run lint`：PASS，exit code 0。
- `npm run build`：PASS，包含完整 verifier、Recorder／Route context／Weather diagnostics tests、TypeScript、Vite production build、PWA precache 與 postbuild checks。
- `deno check --cached-only supabase/functions/travel-route/index.ts`：PASS。
- `npm run verify:docs-links`：PASS，192 份 Markdown／501 個本地目標。
- `git diff --check`：PASS。

**本輪判定與剩餘驗收**
- DIAG-01 M-D1／M-D2／M-D4 implementation／TDD gate：PASS（本機自動化證據）。
- M-01 A／B／C：沿用既有 COMPLETE 證據分類；本輪不重做已 PASS 的新增卡片／刪除中間卡片情境。
- M-01-D／E 及主線整體：仍 BLOCKED。尚需一個新而合格的真實操作 Session，讓每筆 Estimate 的 paired endpoint observations、Save operationRef／rpcOperationId、saved result、同一 runtime context 與其後既有正常 Cloud hydration／error-recovery snapshot 形成可核對鏈，並取得完整 content equality／expiry validity／hydration source 結果。僅有 Save `saved=true`、version read、UI 顯示或 validity=`valid` 均不足以 PASS。
- 如連續多筆 Save，為使每筆均可比對，操作需在同一 runtime 中逐次保存並讓其後既有正常 Cloud hydration 發生；M-D2 context 可累積多筆，不需要額外 reload。不要在成功 Save 後主動新增 readback，不要為了比對而額外呼叫 RPC／Provider。
- 正式 Edge log coverage／retention／查詢完整度仍未確認；沒有可證明完整的 invocation log 時，Edge missing 只能標 not_observed，不推斷未收到。
- 未操作正式 Trip／DB／Secrets／Cron，未部署 Edge，未執行 Git stage／commit／push；未開始 M-02。

### 2026-12-03｜V3.11.19 Route validity Session 分析

**來源與完整性**
- 檔案：`travel-companion-route-debug-2026-12-03T05-37-22-012Z.json`。
- Session `a4d92c3d-baf5-4910-a594-e046fee77952`；appVersion `3.11.19`；gitCommit `ce90d4e1732b6462be06d398e1de529c21cd835e`；Windows／Chrome／standalone=false。
- 時間：2026-12-03 05:37:22.012–05:38:18.478 UTC；154 events；attempted／persisted 均 154；writeFailed=0、dropped=0、truncated=false、queueDrained=true。`rejectedFieldCount=19`，因此 Session integrity 仍為 incomplete；這 19 筆跨 domain，不能直接歸因於 Route。

**Route validity 結果**
- Route domain 共 87 筆 `saved_estimate_validation`：86 筆 source=`itinerary-card-render`、1 筆 source=`estimate-eligibility`；reason 全為 `valid`，mode 全為 `drive`。
- 僅涉及兩組 top-level `cardRef`／`placeRef` 配對，分別出現 43 與 44 次。87 筆均為 hasEstimate=true、origin／destination place confirmed、非 flight connection、expiryValid=true、expired=false、departureTimeBasisMatches=true、originKeyMatches=true、destinationKeyMatches=true。
- 本 Session 可確認這兩組既有路段在本次觀察時通過前端 validity check；未觀察到 missing／expired／key mismatch／departure basis mismatch。高頻重複 validity event 本身是 render／eligibility 檢查次數，不等於 Route request 或 Provider 呼叫次數。

**Route request／保存／讀回證據**
- 本 Session 的 Route domain 沒有 `route_edge_request_started`、`route_edge_response_received`、`provider_dispatch_started`、`provider_http_response_received`、Estimate materialization／disposition、Estimate Save 或 Estimate hydration/readback 事件。
- 全 Session 唯一 `trip_editor` 事件為 `trip_editor.version_read`，stage=`readback`、version=13。它只證明讀取版本值，不代表讀回 Estimate 欄位；不能作為 Estimate-specific Cloud readback。
- 因此本次操作沒有提供可分析的 Route request→Edge→Provider 鏈，也沒有提供 Estimate→Save RPC→Cloud hydration equality 鏈。匯出中沒有 Route request event，不代表已證明同一時窗完全沒有其他來源的 Edge POST；本輪未查詢 Supabase Edge logs，也不以時間猜配對。

**對 DIAG-01／M-D1 修正的驗證**
- 87 筆 `saved_estimate_validation` 均已將 estimate owner 的 `cardRef`／`placeRef` 放在 v2 event envelope 頂層，未放入 `data`；證明前一輪已落地的 origin owner refs envelope 修正在 V3.11.19 匯出中可觀察到。
- 本 Session 的 validation event 未提供 destination endpoint opaque refs 或成對 endpoint observation；這與 M-D1 目前 Proposed 的剩餘範圍一致，不能把既有 owner refs 修正誤判為 M-D1 全數完成。
- 19 個 rejected fields 是全域統計，匯出未提供足以把它們歸因至 Route 或特定欄位的資料；不把這個數字判成 Route sanitizer regression，也不推定全部與 Route 無關。

**分片判定與結論**
- A／B：本 Session 沒有 Route request，不能新增 trigger／Edge／cache／Provider 歸因；既有 A／B COMPLETE 結論不變。
- C／D：沒有 Estimate Save result 或 Estimate-specific Cloud hydration comparison；本 Session 不補足持久化證據，D 維持 BLOCKED。
- E：沒有新增可判定請求是否多餘的證據；E 維持 BLOCKED。M-01 整體仍 BLOCKED，M-02 不得開始。
- 本輪僅分析使用者提供的 JSON 與既有權威文件；未查詢或修改正式 Trip／DB、未呼叫 Edge／Provider、未修改程式／測試／Secrets／部署，未執行 Git 寫入。

### 2026-12-03｜Trip A 專用測試 Trip 新 Route／Save Session

**測試授權與環境**
- 使用者明確確認 Trip A（2026-12-04，Trip ref 對應本 Session 的 opaque tripRef）為專用測試旅程，授權在該 Trip 執行受控操作；未操作其他 Trip。
- V3.11.19；Windows／Chrome／standalone=false；gitCommit `ce90d4e1732b6462be06d398e1de529c21cd835e`。
- 匯出檔：`D:\Users\ahow_ho\Downloads\travel-companion-route-debug-2026-12-03T06-02-47-825Z.json`。
- Session `ad1c4ac0-4248-42a4-a7b9-2eb96d566595`；2026-12-03 06:02:47.825–06:04:46.841 UTC；56 events／56 persisted、writeFailed=0、dropped=0、truncated=false、queueDrained=true；rejectedFieldCount=37，故 integrityStatus=incomplete。37 筆為全域統計，不能歸因到 Route。

**Route／Save 實際操作**
- 在 D3「中壢區 → 苗栗」路段，將交通方式由 Drive 改為 Walk，觸發一次 Route request。correlationId `cd7c4e94-05b0-4722-81aa-a1db84486ea3`；Edge request started 06:04:00.559Z，response 06:04:02.582Z success、cached=false、durationMs=2023；route query succeeded，estimate materialized／created，estimateRef `76421e5a-83bc-4ce8-aa77-d22a3efbf0c9`。
- Save 前有成對 endpoint observations：origin 與 destination 均帶同一 estimateRef／correlationId／operationRef，endpointRole 分別為 origin／destination；兩端均有 opaque cardRef／placeRef。
- Save operationRef `0fc057f8-3b94-4f49-8be9-0aca53ff2ba5`；rpcOperationId `426c9409-1a7b-4ad5-8f0d-15b8e28f7365`。Save expectedVersion=16；RPC result saved=true、currentVersion=17、updatedAtPresent=true、durationMs=178；save_completed 同樣 saved=true／version 17。
- `route_estimate_save_cloud_result`：source=manual-save、mode=walk、localSaved=true、cloudSynced=true、result=success，但 `readbackObserved=false`。Estimate persist succeeded；Save 前 payload/local result 的 `readbackOutcome=matched`、identityMatched=true、expiryValid=true、originKeyMatches／destinationKeyMatches=true，這是本地 payload／estimate 對照，不是 Save 後 Cloud snapshot equality。
- Save 後 validity event 顯示 mode=walk、reason=valid、expiryValid=true、expired=false、兩端 key match；這只能證明前端 validity，不代表 Cloud hydration readback。唯一 `trip_editor.version_read` 為 Save 前 version=16 的 stage=readback，並非 Estimate 欄位讀回。
- 匯出沒有 `route_estimate_hydration_observed` 或 `route_estimate_save_readback`；Save 後未發生可識別的既有正常 Cloud hydration／error-recovery snapshot。沒有為補證而新增 readback、RPC、DB query、Provider fetch 或 Trip reload。

**判定**
- M-D1：本 Session 實際觀察到同一 Estimate 的 origin／destination paired endpoint observations，兩端 refs 與 operationRef 關聯完整。
- Route→Save：本次 Route request、estimateRef、paired endpoints、Save operationRef／rpcOperationId、saved=true／version 16→17 已形成可關聯證據。
- M-D4／持久化：尚無 Save 後既有 Cloud snapshot，無法比較 Cloud content equality；不能將本地 `readbackOutcome=matched`、Save `saved=true`、version 17 或 validity=valid 誤當 Cloud readback PASS。
- M-01-D／E 與整體主線維持 **BLOCKED**；M-02 不得開始。原「下一步僅能等待自然發生 Cloud hydration」更正為不充分的工作指示：先由既有程式及本地測試分析 M-D2 context 建立／保存／消費各路徑、Cloud snapshot 的實際觸發來源與目前是否可在安全隔離環境驗證；只有證明必要證據確實只能由正式操作中的既有 hydration 產生，才將該操作列為外部依賴，並明確定義觸發條件與判讀方式。不得新增成功 Save 後遠端 readback、RPC／DB query／Provider fetch 或強制 reload；但不得以此限制為由停止可在本機完成的因果分析與測試。
- 測試 Trip 目前保留 Walk 路段估算（畫面約 16 小時 8 分鐘／70 公里）；未還原 Drive，避免再增加一輪不必要的 Route／Save 操作。

### 2026-12-03｜M-D2 Cloud hydration 觸發路徑與可驗證性分析

**檢查範圍**
- 唯讀檢查 `src/hooks/useTripWorkspace.ts`、`src/services/tripRepository.ts`、`src/App.tsx`、`src/utils/routeEstimateDiagnosticContext.ts` 及既有 `scripts/test-route-estimate-diagnostic-context.mjs`；沒有修改程式或測試。
- 在目前公司主機以專案 Node 22.23.2／npm 10.9.8 執行 `npm run test:route-estimate-diagnostic-context`：PASS。此測試證明 helper 的累積、去重、Trip 隔離、Cloud-only consume、revision guard、TTL／capacity incomplete、equality／UNKNOWN 與 expiry validity 分離；它不模擬 Hook／App 實際觸發入口，也不構成正式 Trip Cloud hydration 證據。

**已確認的程式因果鏈**
1. 成功 Save 的 `saveItineraryTripDetail` 先完成既有保存流程；一般成功路徑只記錄 `route_estimate_save_cloud_result` 且 `readbackObserved=false`。之後 `saveWithContext` 在 localSaved=true 時才把每筆 Estimate 記入 runtime context，保存當時的 `tripId`、`estimateRef`、目前 `tripLoadRevision` 與建立時間。這是待配對 baseline，不是 Cloud readback。
2. 正常的選取旅程載入 Effect 使用 `getTripDetail()`；該方法可取得 `getCloudTripRecords()` 並與 local record 選擇／合併，但這條 Effect 沒有呼叫 `consumeRouteEstimateReadbackContexts`，亦沒有輸出 `route_estimate_hydration_observed`。因此單純切換 Trip、重新選取 Trip 或一般初始載入，即使底層取得 Cloud records，也不能當成 M-D2 Estimate hydration 比對已執行。
3. 目前唯一呼叫 `reloadCurrentTrip(true)` 的 App 入口是使用者開啟 Trip Editor（`openEditTrip`）：先 claim Trip editor Lease，再取得 preferCloud Cloud snapshot；`reloadCurrentTrip` 只有在 Cloud snapshot 存在、`getTripDetail` 成功且 load revision 仍是最新時，才會以同 Trip 與新 revision 呼叫 `consumeRouteEstimateReadbackContexts`，逐筆比對 Estimate 並記錄 `route_estimate_hydration_observed`。App update 的 `reloadCurrentTrip()` 未傳 true，沒有 Cloud snapshot，不會消費 context。
4. 既有 Save error recovery 會在保存錯誤／結果不明時，依原有流程取得 version 與 Cloud trip record，直接對本次 `routeEstimateDiagnostics` 記錄 `route_estimate_save_readback`；這是 error-only recovery 證據，不可拿來替代一般成功 Save 的 Cloud hydration，也不應為了產生錯誤分支而刻意製造失敗。
5. Context 僅在同一 runtime memory 中；Session stop／hook teardown 會清空。配對還要求同一 Trip、Cloud snapshot 成功、載入 revision 大於 Save context revision，且在 10 分鐘 TTL／100 筆容量限制內。換 Session、重啟／reload、過期或容量不足均不能跨 runtime 補配；相應情況必須維持 UNKNOWN／incomplete。

**結論與未完成項**
- 本機 helper TDD 已 PASS；M-D2 helper 本身沒有發現需新增讀取或改變業務流程的理由。
- 目前已證明：單純 Trip 切換不是有效驗證入口；成功 Save 後的一般流程沒有立即 Cloud readback；既有可配對成功 Save baseline 的 Cloud hydration 入口是「同一 runtime／同一有效診斷 Session 中，Save 完成後再開啟 Trip Editor 所觸發的 `reloadCurrentTrip(true)`」。該入口會 claim／renew／release editor Lease，但不要求修改 Trip 欄位或再次保存。
- Trip A 先前 Session `ad1c4ac0-4248-42a4-a7b9-2eb96d566595` 已結束，且 context 隨 Session stop 清除；不能用該 Session 的舊 Save 或匯出檔搭配新 Session 的 hydration。需要新的有效 Session，在同一 Session 內先建立 Route estimate 並成功 Save，再由既有入口取得 Cloud snapshot。
- 尚未取得此「同一 Session Save → openEditTrip Cloud hydration」實際操作事件鏈；因此 D／E 維持 BLOCKED，M-01 整體維持 BLOCKED，M-02 不得開始。未執行真實 Trip 操作、未查詢正式 DB／Edge logs、未修改程式／測試／部署／Secrets，未執行 Git 寫入。
- 下一個最小外部驗證條件：使用者在專用測試 Trip 與有效網路／編輯權限下啟動一個新的 Route diagnostics Session；於該 Session 中僅執行一筆新的 Route estimate 與既有 Save，確認 saved=true 後保持同一 App runtime／Session，接著開啟 Trip Editor 讓既有 `reloadCurrentTrip(true)` 取得 Cloud snapshot。驗收需看到同一 `estimateRef`／`operationRef` 的 paired endpoints、Save RPC result，以及 `route_estimate_hydration_observed` 的 `source=cloud-read`、`readbackObserved=true`、`readbackOutcome`、各欄位 equality 與 `expiryValid`。不得另加成功 Save 後 readback／RPC、不得重載頁面或重新啟動 App；若使用者不進行該既有操作，維持 not_observed／BLOCKED，不以等待或猜測代替證據。

### 2026-12-03｜M-D2 revision guard 與 Hook 觸發路徑第二輪核驗

**驗證範圍及實際命令**
- 以公司主機 `TPEPC-TM7503-01`、專案 Node `C:\\nvm\\v22.23.2\\node.exe`（Node 22.23.2／npm 10.9.8）核驗；同一程序 PATH 指向專案 Node。
- `npm run verify:temporary-route-diagnostics`：PASS。
- `npm run test:route-estimate-diagnostic-context`：PASS。
- 使用既有純 helper 做三種 revision 情境的唯讀受控試算；未修改測試檔及產品程式。

**新確認事實**
1. 現有測試邊界：`verify:temporary-route-diagnostics` 只驗證 Recorder／Hook source contract（含 append／consume 呼叫及 cache privacy）；`test:route-estimate-diagnostic-context` 只測純 helper 的 context lifecycle／equality。兩者均未執行 React Hook、Save Promise、App `openEditTrip()` 或 `reloadCurrentTrip(true)` 整合時序；故不可把兩項 PASS 解讀為 Hook integration PASS。
2. Context revision 實際取自 `rememberRouteEstimateReadbackContexts()` 執行當下的 `tripLoadRevisionRef.current`；此函式由 `saveWithContext` 的 Promise resolve／reject continuation 呼叫，不是在 Save payload 建立或 Save RPC 成功點立即呼叫。成功 Save 主流程在 `saveTripRecord()`／Pending 更新後先 `setCurrentTrip()`，再將 `tripLoadRevisionRef.current += 1`，其後還會完成 Cloud reconciliation／Lease release 才 resolve。
3. `consumeRouteEstimateReadbackContexts()` 的 consume 條件是 `context.revision < hydrationRevision`。受控試算結果：context revision=9／hydration revision=9 時 consumed=0、retained=1；9／10 時 consumed=1；若 context 延遲 append 時 revision 已是 10、hydration revision 也為 10，仍 consumed=0、retained=1。這證明嚴格 revision guard 的邊界，不證明實際發生過漏配對。
4. 一般 selected-trip Effect 在開始時即 `++tripLoadRevisionRef.current`，使用一般 `getTripDetail()`；它不 consume Route context。`setCurrentTrip()` 本身會讓該 Effect 重新執行，但當前仍選取同一 Trip 時，這個一般載入會推進 revision 並可能先於 Save Promise continuation 完成。此時 context append 會記錄較新的 revision；後續 `openEditTrip()` 的 Cloud reload 仍會再取得更高 revision，理論上仍可 consume。故「Save render 必然使 context 與 hydration revision 相同而永久漏配」不成立；真正需要動態 Hook trace 才能判定的是 append 前後一般 Effect 的排程、失敗／取消的 readback 及是否有多個 reload 競爭。
5. 目前只有 `App.tsx` `openEditTrip()` 呼叫 `reloadCurrentTrip(true)`；App update 及 Checklist reload 呼叫預設 false。Cloud snapshot 取得後若 Trip detail 載入失敗、回傳 null 或被較新 load revision 淘汰，該次不 consume，context 留待下一次合格 Cloud snapshot；TTL／Session teardown 仍可使 coverage incomplete。`openEditTrip()` 本身先 claim Lease，成功 reload 後 renew Lease，失敗則 release。
6. 不匹配 context 不會在每次 Cloud hydration 被直接丟棄：成功比對的 context 被 consume；expired context 會標記 coverage incomplete；Trip B hydration 保留 Trip A context。若同 Trip 存在未過期但 revision 不小於 hydration revision 的 context，該筆保留，沒有對應的明確 event 立即說明是 `revision_not_advanced`。

**假設更新**
- H1「revision guard 本身錯誤，接受同 revision」：排除。嚴格小於是目前明確設計；受控 helper 試算與設計一致。
- H2「一般 Save render 後 Effect 必然造成永久漏配對」：排除其必然性。該 Effect 可推進 revision，但之後 `openEditTrip(true)` 會另起更高 revision；尚無實際 Hook trace 證明漏配對。
- H3「實際 Cloud hydration 不會發生／沒有呼叫者」：排除。App 有唯一明確呼叫者 `openEditTrip()`，且 source 有 `route_estimate_hydration_observed` 產生路徑；先前 Session 未執行此操作，不代表功能不存在。
- 仍待驗證：真實 Hook 在 Save resolve → context append → openEditTrip Cloud snapshot → hydration event 的完整時序，以及若 Cloud detail 載入／revision guard 未通過時的 context 保留／coverage 可觀察性。

**判定與 Next Move**
- 本輪 Cloud equality／hydration 缺口仍在；M-01-D／E、M-01 整體維持 BLOCKED；M-02 不得開始。
- 目前優先事項已改為追查 2026-12-03 V3.11.19 重現的既有卡片地點修改流程。詳見下一節；不得把刪除 B→A-C PASS 案例當作此問題的替代驗收。

## 2026-12-03｜M-01-B 再現：B 地點更新後的新 B→C estimate 被 Cloud reconciliation merge 清除

**實機／診斷輸入**
- 使用者再次照原始操作執行 A→B→C，修改既有中間卡片 B 的有效地點並保存；回報結果：A→B 重算顯示，B→C 停在「資訊待更新」，需進入交通方式修改、切換模式、等待重算並保存後才恢復顯示。
- 診斷檔：`travel-companion-route-debug-2026-12-03T08-04-24-627Z.json`；Session `eab800a5-3625-4060-ae6a-0a78f3f48b55`；V3.11.19；commit `ce90d4e1732b6462be06d398e1de529c21cd835e`；Windows Chrome、非 standalone；257 events，persisted 257、writeFailed=0、dropped=0、truncated=false、queueDrained=true，但 `rejectedFieldCount=66`／`integrityStatus=incomplete`。不得將此匯出當作完整欄位零遺失的 trace。
- 08:05:01.827Z，A→B 舊估算檢查 `destination_key_mismatch`；B→C 為 `missing_estimate`。08:05:01.827Z 與 08:05:02.320Z 分別觸發兩次 `route_edge_request_started`，來源均為 `card-save-auto-route`；Edge 在 08:05:02.319Z／02.585Z 均成功回應，`cached=true`，兩個 estimate 均 materialized／created。
- 08:05:02.676Z–02.677Z，兩筆 `route_estimate_save_payload_prepared` 均顯示 `identityMatched=true`、`readbackOutcome=matched`、`expiryValid=true`、`originKeyMatches=true`、`destinationKeyMatches=true`；08:05:02.679Z 兩筆 local result 亦均 success。08:05:02.682Z–02.683Z，兩段 render validation 均為 `valid`。
- 08:05:02.773Z 讀取 Cloud itinerary version 23；08:05:02.939Z 出現 `travel_estimate_invalidated_by_sync_merge`（sequence 194，event payload 僅保留 `hasTravelEstimate=true`，其他欄位可能受 66 個 rejected fields 影響）；08:05:02.946Z B→C validation 已變成 `missing_estimate`，A→B 仍 valid。隨後 `trip_editor.save_rpc.started` expectedVersion=23，08:05:03.842Z RPC 回 `saved=true`、version 24。兩筆 `route_estimate_save_cloud_result` 顯示 cloudSynced=true、`readbackObserved=false`。故此問題不是 Route Edge request／回應失敗，也不是 Save RPC 未提交；新 B→C estimate 在 Save RPC dispatch 前的 merge 階段已消失。

**程式呼叫鏈與根因確認**
1. `src/components/ItineraryPage.tsx:2922–3135` `saveItem()`：將編輯後 B 寫入 `savedEvents`，透過 `getTravelSegmentsNeedingEstimate()` 找出受影響路段；逐段呼叫 `requestTravelEstimate()`，把回傳結果寫入該路段 origin card，最後呼叫 `onSaveTripDetail(updatedTrip, stableDaysData, ...)`。即本次新 estimate 已在 Save 入口前存在於 local payload。
2. `src/hooks/useTripWorkspace.ts:1676–1697`：本機 Pending 保存後讀取 Cloud version／Cloud Trip，再呼叫 `reconcilePendingItinerarySyncState(currentPending, cloudRecord.detail.content.daysData, ...)`。
3. `src/services/itinerarySync.ts` reconciliation 使用 `state.baseDaysData`、`state.pendingDaysData`、當前 Cloud `daysData` 做三方 merge；當 Cloud 還保留舊 B 地點時，正是「base 舊 B／pending 新 B＋已重算 B→C／cloud 舊 B」的情境。
4. 原始失效規則曾在卡片欄位 merge 階段，只因 `place`／`location`／include-calculation 變更就直接刪除 `travelToNext`，沒有先比較 estimate 是否已針對最終合併後的相鄰端點重新建立。2026-12-03 實機 trace 與當時 helper 受控試算均確認該行為會清除新 B→C estimate。
5. **本輪核對目前工作樹：** `src/services/itinerarySync.ts` 已存在一份尚未提交的 post-merge route estimate validation 變更；該變更移除欄位 merge 階段的無條件 invalidation，改在三方 merge、排序完成且沒有 merge conflict 後，依最終相鄰且納入計算的節點，驗證 origin／destination key、端點有效性、preferred mode 與 `getSavedTravelEstimate()`（包含 expiry／transit time basis），只有不符合者才清除。本輪沒有再次修改這份產品程式 diff，以免覆寫工作樹內其他工作線的修改。
6. 本輪以目前工作樹程式直接重放 base=舊 B／local=新 B＋有效新 B→C estimate／cloud=舊 B，結果 `status=merged`、B 新地點保留、B→C estimate 原樣保留。另新增專項 regression，直接把該 Pending payload 送入 `mergeItineraryDaysData()`，不再以「先清空 estimate，再手動於 merge 後補估」代替原始故障情境。

**根因結論**
- 已確認直接根因：Cloud reconciliation 的三方 merge 將「B 地點相對 base 改變」視為 B→C estimate 一律失效，沒有判斷目前 local estimate 是否已用合併後 B、C 的端點產生且通過 identity／expiry／origin key／destination key validation。於是本次成功重算的新 B→C estimate 也被錯誤清除，B→C 不會在 merge 後自動再次觸發，介面遂顯示待更新。
- 這是保存合併的 Route estimate invalidation 規則缺陷；不是 cache miss、Route Edge provider 失敗、Save RPC 失敗或單純 render bug。兩筆 Edge 均 `cached=true`，因此本次只證明 Edge 回應成功與快取命中，不證明 provider fetch。
- 歷史 2026-11-30 V3.11.13 Android trace 已觀察到同類 `place/location` merge invalidation；本次 V3.11.19 Windows Chrome 以完整操作再次重現，證明先前版本修正未覆蓋此路徑。新增卡片問題 A 與刪除 B→A-C 案例維持各自獨立判定，不可取代本項驗收。

**2026-12-03｜本機修正核對與 TDD**
- 使用者已明確授權本機最小修正及 TDD regression；授權不包含部署、正式 DB／Secrets 或 Git stage／commit／push。
- 工作樹已有未提交的 `src/services/itinerarySync.ts` post-merge estimate validity 變更；本輪確認其移除欄位 merge 階段無條件 invalidation，改在最終排序完成後驗證 estimate 的 adjacent included nodes、端點 key、mode、confirmed/distinct place 及有效期限。此程式 diff 已存在於本輪開始前的多工作線 dirty tree，本輪未覆寫該產品檔案。
- 本輪修改 `scripts/verify-v31012-itinerary-sync.mjs`，加入精準 M-01-B regression：base=舊 B；local=新 B 且已含有效新 B→C estimate；cloud=舊 B。斷言 merge 保留 B→C estimate、A→B 舊 estimate 清除，且 B→C 不再被判定需要重估。
- 同一測試另覆蓋：estimate 已過期必須清除；交通模式不匹配必須清除；includeInTravelCalculation 改變後不得保留失效 estimate；雙方地點欄位不同修改仍進 conflict；原有 endpoint mismatch／stale estimate 測試仍保留。
- 實際驗證（公司端 Node 22.23.2／npm 10.9.8）：
  - `node --experimental-strip-types --no-warnings scripts/verify-v31012-itinerary-sync.mjs`：PASS。
  - `npm run verify:v31012-itinerary-sync`：PASS。
  - `npm run verify:itinerary-travel`：PASS。
  - `npm run verify:travel-route`：PASS。
  - `git diff --check`：已執行，待最終單獨 readback 核對。
  - `npm run lint`：BLOCKED by other dirty workstream files: `src/hooks/useTripWorkspace.ts:78` unused imports；`weather-request-dedupe-probe.mjs:380` unterminated string（該歷史探測檔已於 2026-12-22 依使用者核准清理）。
  - `npx tsc -p tsconfig.app.json --noEmit`：BLOCKED by `src/hooks/useTripWorkspace.ts:78` unused import declaration。
  - `npm run build`：前段多項驗證（含 itinerary sync／travel／route）PASS；在 `scripts/test-weather-diagnostic-recorder.mjs:293` 失敗，actual=`destination`、expected=`undefined`，屬其他工作線 Weather Recorder 測試。
- 本輪未部署、未操作正式 DB／Secrets、未執行 Git stage／commit／push；所有其他工作線修改保持原狀。
- 判定：M-01-B 的 merge helper 本機 regression PASS；這只證明目前工作樹的 merge 行為及純 helper 合約，不等同原始 UI 操作及 Cloud 保存／reload 實機驗收。M-01-B 尚不能標記整體 PASS。

**2026-12-03｜M-01-B React Hook + Fake Cloud 整合驗證**
- 沿用 `scripts/test-trip-editor-daycount-cas-isolation.mjs` 既有 Headless Chrome／真實 `useTripWorkspace` Hook／in-memory Fake Cloud fixture，新增獨立 M-01 scenario；不連正式 Supabase、不部署、不操作正式 Trip。
- 初始 Fake Cloud A→B→C：A→B 為舊端點估算，B→C 為舊 B→C estimate；編輯 B place 到 `place-bnewbbbb` 後，透過 Hook 的 `recalculateRouteSegments` callback 針對 merge 後 A/B/C snapshot 重算 B→C。
- 驗證結果（2026-12-03 09:34:55 UTC 左右，完整結果見 `tmp/trip-editor-daycount-cas-isolation-20261203T093446Z/results.json`）：
  - Hook 收到的 rebase/recalculation input 中 B place 為 `place-bnewbbbb`。
  - Fake route recalculation output 的 B→C estimate endpoint keys 為 origin `place:place-bnewbbbb`、destination `place:place-ccccccccc`，expiry 有效。
  - Save RPC 僅一次，version 1→2，`saved=true`；Save payload Day 1 卡片 ID 明確為 `route-a`、`route-b`、`route-c`，不是空資料或截斷行程；B 卡片的 B→C estimate 與 Cloud readback 完全一致。
  - Fake Cloud readback：B→C estimate 保留；A→B 因 destination 已改變而清除；Pending 最終為 `synced`；整份 Cloud `daysData` 與 Pending `pendingDaysData` 完全相同。
- 測試同時明確斷言 Save RPC payload 必須包含 A/B/C 三卡，避免先前測試摘要只有 route estimate 但 payload 空陣列的假陽性。Fake estimate 由 deterministic callback 建立；本測試不涵蓋真實 Route Edge／Provider fetch、實際 UI click，也不代表跨重新載入／瀏覽器重啟後實機驗收。
- fixture 的 Fake Cloud metadata CAS 僅在 M-01 synthetic scenario 保留傳入的 `daysData`；既有 Trip day-count CAS scenario 仍保留原本隔離天數資料的行為。其他既有 scenario 已維持原 seed 流程。
- 本機 merge regression `scripts/verify-v31012-itinerary-sync.mjs` 仍 PASS；M-01 Hook/Fake Cloud scenario PASS。未部署、未操作正式 DB／Secrets、未執行 Git stage／commit／push。

**2026-12-04｜V3.11.20 刪除中間地點後重估、雲端保存及 PWA 完整重啟驗收**

**使用者操作與診斷匯出**
- 版本：V3.11.20，已由使用者確認部署。
- 使用者執行刪除中間地點，前後地點自動重新估算；診斷匯出共 127 events，成功持久化 127、寫入失敗 0、遺失 0、queue pending 0；匯出 integrityStatus=incomplete（rejectedFieldCount=53），故只採用可核對欄位，不將匯出視為所有診斷欄位完整。
- Route Edge 回應 success，估算端點 identityMatched=true；估算 localSaved=true、cloudSynced=true。Trip Editor Save RPC success，version 24→25。`route_estimate_save_cloud_result` 的 `readbackObserved=false`，未出現 `route_estimate_hydration_observed`。

**正式 Supabase 唯讀核對**
- 依診斷估算的 origin／destination place key、mode、distance、duration、queriedAt、expiry 等欄位 fingerprint，定位 matching Trip（診斷 opaque tripRef 與 DB trip ID 不同，故不是以 ID 直接相等配對）。
- matching `trips.content` 的 `travelToNext` 與 `route_estimate_cache` 有相同估算端點、交通方式、距離 355,640 m、時間 14,051 s、expiry 2027-01-03T09:18:07.454Z；cache row created 2026-12-04T09:18:07.515Z。Trip version 後續已更新至 28，估算仍保留。
- 本次只執行正式 Supabase SELECT／read-only logs；未寫入 Trip、cache 或其他正式資料。

**使用者實機重新啟動**
- 使用者確認將 PWA 從 Android 最近使用的 App 完整關閉，使其從記憶體退出，再全新開啟；原路段路徑時間正常顯示。
- 此操作證明已保存資料可跨 PWA process restart 重新載入並正常顯示。它不是原診斷 Session 內的 Cloud hydration event：完整退出會終止原 runtime memory context，不能補出該 Session 的 `route_estimate_hydration_observed` 或 M-D2 equality 欄位比對。

**判定**
- M-01-D：同一 V3.11.20 runtime 已取得同一 estimateRef／operationRef 的 `route_estimate_hydration_observed`，`comparable=true`、`readbackMatched=true`、origin／destination key 相符、`expiryValid=true`；產品層雲端持久化及跨 PWA process restart 顯示亦已實證。
- M-01-E：本次操作未見額外 retry／重複 Provider attempt；其後已完成前端→Edge→Provider 全鏈路關聯及呼叫來源核對，歷史 unknown 依界線保留。詳見本文件末尾「2026-12-04｜M-01-E 背景呼叫判定」。
- M-01-B 原始 A→B→C 中間卡片修改後 B→C 被 merge 清除的缺陷已有本機 merge regression 及 Hook/Fake Cloud 驗證；本次是刪除中間地點案例，不替代該修改地點案例的 UI 驗收。

**狀態與下一步**
- M-01-A／B／C：保留既有 COMPLETE 證據，不重跑。
- M-01-D：COMPLETE；Cloud hydration equality PASS，estimateRef／operationRef 完整配對，readbackOutcome=matched，expiryValid=true。
- M-01-E：COMPLETE（有界結論）；可觀察的 V3.11.20 操作未發現多餘／重複 Route request，舊版歷史 unknown 已明確列示，不作全歷史零異常保證。
- M-01 整體 PASS；M-02 尚未啟動，是否開始依使用者後續指示執行。
- 本輪未修改產品程式、測試、DB、Secrets、Edge Function 或部署；未執行 Git stage／commit／push。

### 2026-12-04｜M-01-D 同一 Runtime Cloud hydration equality 驗收

**執行環境與診斷完整性**
- App：V3.11.20；Chrome／Windows desktop runtime；Git commit `a21af2a28e79fe46474ed0dba92d3c944181b364`。
- Route diagnostics Session：`1511f99f-3846-4b1a-b243-19dfcb641bb3`；開始 `2026-12-04T11:02:39.708Z`、停止 `2026-12-04T11:05:24.461Z`；159 events／159 persisted、writeFailed=0、dropped=0、truncated=false。rejectedFieldCount=75 為 Session 全域欄位拒絕數，不歸因於 Route；不影響本次必要事件已持久化。
- 匯出檔名：`travel-companion-route-debug-2026-12-04T11-02-39-708Z.json`。

**同一操作的 Save → Cloud hydration 配對**
- 操作：D2「台北→台中」Drive estimate；`estimateRef=8ff1a6ed-7752-4001-a3e2-781274300b17`；`operationRef=d44142ca-f35f-48d3-acf2-6d7023ca8505`。
- sequence 96 `route_estimate_save_started`：source=manual-save、mode=drive。
- sequence 97 `route_estimate_save_payload_prepared`：identityMatched=true、originKeyMatches=true、destinationKeyMatches=true、expiryValid=true、readbackOutcome=matched。
- sequence 98 `route_estimate_save_local_result`：localSaved=true、result=success、readbackOutcome=matched。
- sequence 113 `route_estimate_save_cloud_result`：cloudSynced=true、localSaved=true、result=success。
- 在同一 App runtime 開啟 Trip Editor，觸發既有 `reloadCurrentTrip(true)` Cloud hydration；sequence 133 `route_estimate_hydration_observed` 與 Save 的 estimateRef／operationRef 完全相同，source=cloud-read、comparable=true、readbackObserved=true、readbackOutcome=matched、readbackMatched=true、originKeyMatches=true、destinationKeyMatches=true、expiryValid=true。
- 這是 Estimate-specific Cloud hydration equality 證據，不是單靠 Save HTTP 200、Trip version、一般 UI 顯示或跨 process restart 推論。

**正式 Supabase 唯讀交叉核對**
- 以唯讀 SELECT 檢查專用測試 Trip `trip-99f05da7-4c98-4b2a-acd1-7748ffd2f62e` 的 D2 第一段 `travelToNext`；Cloud snapshot 為 mode=drive、distanceMeters=164721、durationSeconds=7398、originKey／destinationKey 與本次估算相符、queriedAt=`2026-12-04T11:04:23.701Z`、expiresAt=`2027-01-01T12:58:09.674+00:00`。
- 僅執行 SELECT；未對正式 DB 寫入資料。

**測試操作中的排除與限制**
- 初次 Drive Save 因先前開啟 Trip Editor 已結束管理模式並釋放 Trip Lease，當時未持有有效 Lease，回傳 `ADR001_EDIT_LEASE_REQUIRED`／HTTP 403。重新進入管理模式並以唯讀 SQL 確認有效 Lease 後，新的 Save 操作成功；該次 403 是測試操作前置條件未滿足，不作為產品缺陷。
- D1 Transit Save 的 `departureTimeBasis` 為空值，該筆 hydration comparable=false／unknown；未拿來當 PASS。最終驗收採 D2 Drive，避免將 Transit 欄位未知誤作成功。
- 未新增 Save 後 readback RPC、未新增診斷 instrumentation、未強制 reload／重啟 App；Cloud hydration 由既有 Trip Editor 入口觸發。

**判定**
- M-D1／M-D2／M-D4 的實際執行證據鏈已完整：paired estimate identity → local Save equality → cloudSynced=true → 同 operation Cloud hydration equality matched → expiry validity true。
- **M-01-D COMPLETE；M-01 整體 PASS。** M-01-E 的歷史 unknown 仍保留，不擴大成全歷史零異常保證；M-02 尚未啟動，等待使用者另行指示。

### 2026-12-04｜M-01-E 背景呼叫判定

**一、V3.11.20 實機操作：前端 → Edge → Provider 一對一關聯**
- Session：`ebd1825e-b8a2-43ee-8987-d51d818c9f73`；Android Chrome standalone PWA；V3.11.20；127 events 均持久化，writeFailed=0、dropped=0、truncated=false、queueDrained=true。`rejectedFieldCount=53` 使 integrityStatus=incomplete；這是全域欄位拒絕數，不能歸因到 Route，也不改變 persisted event count。
- 前端只出現 1 筆 `route_edge_request_started`（sequence 17，source=`card-delete-auto-route`、mode=`drive`），及 1 筆對應 `route_edge_response_received`（sequence 20，success、cached=false、durationMs=1283、transitDaytimeFallback=false）。同一 correlationId=`859093b8-a0cd-4efe-be6a-5ba8d8ceaa3d`；另有 1 筆 materialized、1 筆 created、1 筆 response disposition，未出現 `route_edge_request_failed`、`route_query_started` 或第二筆 Route request。
- 正式 Supabase gateway：同窗只有 1 筆 `travel-route` POST HTTP 200（execution time 861ms、Function version 24），另有 1 筆 OPTIONS preflight。POST request_id=`01a24058-bb7c-7024-8111-5f5128315323`、execution_id=`72768aa2-92e1-41c3-994a-22581a5eeb14`；OPTIONS 不計為 Route invoke。
- 同一 execution 的 function logs 以 correlationId 對上前端事件，edgeRequestId=`264de96e-a51e-4976-bf4a-fbb9f63920cf`；`diagnostic_route_request_received` 明確標示 action=`routeEstimate`。cache_lookup 為 miss（cacheHit=false、cacheRowPresent=false）；reservation_claim acquired=true／attemptIndex=1；query_slot granted=true。
- Provider 僅 1 筆 `diagnostic_route_provider_attempt_started`，providerAttemptId=`8d06c07c-f4a5-4cbc-8bfd-4b9006aeacec`、attemptIndex=1、mode=drive；同一 attempt completed，HTTP 200、durationMs=183、resultKind=`route_found`。其後 cache_store succeeded=true、response_emitted resultPresent=true。故本次實機操作完整確認 **1 次使用者觸發的 Route invoke → 1 筆 Edge POST → 1 次 Provider HTTP attempt**，無額外 POST、retry 或 Transit fallback 第二次 fetch。
- 同一 Session 有 30 筆 `saved_estimate_validation`；這是前端 render／eligibility 驗證，不是 Edge request 或 Provider 呼叫，不得把 30 次 validation 當成 30 次背景請求。事件數完整性如上，但 53 個 rejected fields 仍使 domain 欄位完整性不成立。

**二、目前程式呼叫鏈與觸發來源核對**
- `src/services/travelRouteService.ts` 只有一個 `supabase.functions.invoke("travel-route")` 共用 wrapper；`getRouteEstimate()` 透過該 wrapper送出 action=`routeEstimate`，wrapper 單次 invoke，錯誤即向上拋出，沒有前端自動 retry loop。全 `src` 搜尋只有 `ItineraryPage.tsx` 一處 `getRouteEstimate()` 呼叫，集中於 `requestTravelEstimate()`。
- `requestTravelEstimate()` 的呼叫入口為明確操作流程：複製卡片後自動估算（`copy-cards-auto-route`）、使用者時間調整預覽（`time-adjustment`）、交通面板選擇交通方式（`travel-panel`）、卡片保存後相鄰路段重估（`card-save-auto-route`）、刪除中間交通節點後重估（`card-delete-auto-route`）。未找到 `useEffect`／render effect 直接呼叫 `getRouteEstimate` 或 `requestTravelEstimate` 的背景觸發點。
- 刪除流程先由 `getTravelSegmentsAfterDeletion()` 找出刪除中間交通節點後新形成的相鄰路段，再透過 `getTravelSegmentsNeedingEstimate()` 篩選：僅限刪除前後原本夾在中間節點兩側的新路段、兩端地點已確認且不同、非航班連接、且沒有有效既有 estimate。最後只對篩選結果逐段呼叫一次 `requestTravelEstimate()`。
- `scripts/verify-itinerary-travel.mjs` 對刪除中間卡片明確斷言只重估 A→C；刪除首卡／末卡、刪除未納入交通計算的節點、新路段端點未確認、航班連接均斷言不發出重估請求。本輪重新執行該 verifier：PASS。
- Edge 的 Transit 首次無結果時可按既有設計 fallback 再發一次 Provider attempt；`supabase/functions/travel-route/diagnostics.test.ts` 六項測試全 PASS，包含 fallback attempt 使用不同 providerAttemptId、維持同一 correlation。這是明確的 Transit fallback 行為，不等同無條件重試；本次 drive request 的 `transitDaytimeFallback=false` 且只觀察到 attemptIndex=1。

**三、既有歷史請求與未知項分層**
- 2026-12-02 V3.11.16 已分類操作：第一份操作 10 筆 `travel-route` POST，分為 2 筆 routeEstimate、4 筆 placePhotos、4 筆 placeAutocomplete；第二份刪除中間地點操作 1 筆 Route POST，與刪除後重估 correlation 一致。M-01-C 另已記錄三筆 Route estimate 各自 Provider attemptIndex=1、HTTP 200；第一份 Session 額外 8 筆 POST 已分類為 4 組候選地點搜尋及照片取得，不是額外 Route estimate。
- 2026-12-01 V3.11.14 舊時間窗仍有歷史 unknown：02:08–02:12 時窗 8 筆 POST 中，2 筆有 Route 內部 cache reservation/store 流程，另外 6 筆 action 未能直接分類；06:43–06:47 相關時窗 14 筆 POST 中，3 筆有完整 Route cache-miss／reservation/store 流程、5 筆有 Place Photo slot claim、1 筆只有 cache lookup 且結果未知、5 筆 action unknown。這些舊版事件缺少可把前端 trace 與 Edge invocation 直接關聯的共同 ID，且當時沒有逐次 Provider dispatch／response event；不得用時間接近、payload length 或使用者相同推定 Route 歸屬，也不得將未知項推論成重複 Route request。
- 上述 V3.11.14 unknown 是明確保留的歷史限制，不再擴大查詢或重做使用者操作；它們不構成「已證明異常」，也不能被本次 V3.11.20 單一成功操作反向消除。Provider 實際 attempt 數只在有逐次 dispatch／completion 記錄的 V3.11.16／V3.11.20 證據中計數。

**四、M-01-E 結論**
- **已確認正常：** V3.11.20 刪除中間交通節點後只產生一筆必要的新相鄰路段估算；前端、Edge action、Provider attempt 一對一，快取 miss／reservation／query slot／Provider／cache store 流程正常；未觀察到多餘 Route request、重複 POST 或非預期 Provider retry。
- **已排除的誤計：** OPTIONS preflight、Edge 內部 cache／reservation／query-slot／store／release RPC、前端 saved-estimate validity checks、Place Photo／Place Autocomplete POST 均不計為 Route estimate request 或 Provider attempt。
- **已確認設計行為：** Transit fallback 在首次無結果時可能有第二次 Provider attempt，但有獨立 attempt ID 與測試覆蓋；本次 drive 操作未觸發 fallback。
- **未知保留：** 舊版 V3.11.14 的 6 筆及 5 筆 action unknown、1 筆 cache lookup 結果 unknown，以及該批 Provider attempt 數，因當時缺少 correlation／attempt logs 無法回溯。這些未知不影響本次新版一對一關聯結論，但不允許宣稱所有歷史 POST 均已歸因。
- **判定：M-01-E COMPLETE（有界結論）。** 在可直接關聯的 V3.11.16／V3.11.20 證據及目前 Route 呼叫鏈中，未確認多餘／重複背景 Route 呼叫；歷史 unknown 依證據規則保留。UI flicker 不作為 M-01-E 的通過條件，亦不由此判定 M-01 根因已全部排除。
- 本輪只讀取程式／文件、正式 Supabase logs，執行三項既有 focused verifier／test；未修改產品程式／測試、正式 DB、Secrets、Edge Function 或部署，未新增任何 instrumentation，未執行 Git stage／commit／push。
