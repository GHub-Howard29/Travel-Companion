# W-01 — 新增卡片儲存後天氣未立即顯示：完整因果鏈調查

- **主線：** W（Weather）
- **狀態：** BLOCKED（2026-12-01 三段 Windows Chrome DEBUG 與正式 Supabase Edge logs／Trip DB 已對齊部分操作；仍缺逐 target 前端 state write／render 與 Trip 切換前後狀態，無法完成端到端根因確認）
- **前置：** 無；本文件為 W 主線第一份調查。
- **完成後：** 本文件 PASS 後，才可開始 W-02。
- **基準：** V3.11.14；既有證據以 ADR-002 階段紀錄 §8、§11、文件 117 作為邊界參照。
- **獨立性：** W-01 是 Weather 領域調查，可獨立執行，不等待 M／S／T。
- **跨線配合：** S-01／S-02 需要引用本文件確認的 Weather caller、Effect 與 Edge request 結果；S 不得重跑本文件的 Weather 因果追查。若 S 先開始，只能盤點其 Workspace 範圍，不得提前判斷 Weather 根因。
- **共用證據規則：** 同一份 V3.11.14 trace／Edge log 只在首次讀取時建立來源、時間窗與識別碼索引；其他文件引用該索引及結論，不重新匯出、重查或重算相同資料。

## 1. 問題與目標

新增卡片儲存後，Weather 未立即顯示；切換到其他 Trip 再返回後，天氣才正常顯示。以同一張新卡為單位，找出資料從保存至 UI 顯示的完整因果鏈，以及第一次未能顯示的確切環節。

本次只追查「新卡保存後即時顯示」；BUG039 fresh-cache remount 是獨立問題，只供 cache／remount 機制對照，不併案。

**與 S 線的責任分界：** W 負責 Weather target 層級的因果鏈與顯示結果；S 僅負責 Workspace 是否重複觸發 hydration／讀取，以及跨模組呼叫量關係。S 可引用 W 的 caller／request 結論，不得再次完整追 Weather effect、cache 與 UI 根因。

## 2. 範圍與禁止事項

**包含：** 卡片新增與保存／rebase、daysData 與 React state 寫入讀取、Weather effect setup／cleanup／取消、逐 target Edge request／response、LocalStorage cache、DB cache 寫入與讀回、Trip 切換前後 state／render。

**不包含：**
- 不重新調查 BUG039 文件 117 已完成的 fresh-cache 去重實作；僅引用其證據。
- 不因發現相關性就擴大為全面 Weather 效能或供應商可靠性審查。
- 不修改程式、測試、DB、Secrets、Edge Function、部署或 Git。
- 不新增診斷埋點；若既有證據不足，記錄最小證據缺口及其所需授權，停止於缺口。

## 3. 固定分片與執行順序

### W-01-A — 既有證據盤點
1. 讀取本問題已提供的 V3.11.14 前端 trace、相關正式 Edge logs 與 ADR-002 §8／§11。
2. 對齊同一張卡片、操作時間、target 與可用 correlation ID。
3. 列出已存在證據、涵蓋範圍、缺失欄位；不得重查文件 117 已完成的機制。
4. 若資料同時包含 Workspace caller／Gateway／PostgREST 統計，只記錄來源與查詢條件，標記由 S-02 負責聚合；本分片不重複統計 Gateway／PostgREST。

**產出：** 證據時間線及缺口表。

### W-01-B — 保存與 state/rebase
1. 追查新增卡片的輸入、保存入口、Pending／rebase 與最終 daysData。
2. 確認保存前後卡片 identity、Weather 相關欄位及 state owner。
3. 判斷新卡資料是否被 merge、同步或後續 hydration 改寫／遺失。

**產出：** 保存至 state 的呼叫鏈、首次資料差異點或排除證據。

### W-01-C — Weather Effect lifecycle
1. 找出新卡 Weather effect 的觸發條件與 dependencies。
2. 對照 setup、cleanup、取消、generation／stale response 與 target 層級去重。
3. 判斷 effect 是否未啟動、被取消、結果被忽略或寫回錯誤卡片。

**產出：** Effect 時序及 target 對應結果。

### W-01-D — Edge 與快取鏈
1. 依 target 對照每筆 Edge invoke、HTTP 結果、cache hit/miss、Lease／provider refresh（若相關 log 可見）。
2. 核對 LocalStorage cache key、寫入／讀回、有效性及 UI 消費。
3. 區分前端 cache reuse、呼叫 Edge 後命中 DB cache、實際 provider request；不得混為一談。

**產出：** 每個 target 的請求與快取鏈；明確指出哪一層沒有可用資料。

### W-01-E — Trip 切換與 UI 首次恢復點
1. 對照切換 Trip 前、新卡所在 Trip 返回後的 state、effect 與 cache。
2. 找出切換／重返造成的具體重新讀取、重新觸發或 state 重建。
3. 將其與前述首次偏離點連接，形成端到端因果鏈。

**產出：** 根因結論或精確證據缺口。

## 4. 完成條件（PASS）

- 五個分片均有執行結果與證據引用。
- 能指出首次資料遺失／未顯示發生的確切層級，並有前後證據；或完整列出目前不可取得的必要證據及其阻塞來源。
- 明確區分已確認事實、推論、排除項與未知。
- 說明 Trip 切換後究竟哪一個實際動作使天氣恢復。
- 沒有把 cache hit、Edge 200 或 provider 成功單獨當成 UI 顯示成功。
- 範圍限制與不重複調查規則均遵守。

若必要證據因現有診斷未記錄而無法取得，狀態為 BLOCKED，不以猜測補足，也不自行新增埋點。

## 5. 執行紀錄

| 分片 | 狀態 | 實際檢查／證據 | 結果／未完成 |
|---|---|---|---|
| W-01-A | PARTIAL | 已讀取三份 2026-12-01 V3.11.14 Windows Chrome route-debug JSON：06:43:51–06:45:15 UTC（43 events）、06:45:25–06:46:55 UTC（234 events）、06:53:29–06:54:14 UTC（176 events）；皆未截斷。完成 trace ID／session 時間索引，並由正式 Supabase `travel-companion-db`（project ref `omnnmpcbcicpltkkobae`）唯讀查得對應 Trip `trip-764f1bf7-c6f9-4d8c-b168-b75a8c7f207a`，對齊第一段、第三段 Edge logs 及當前卡片 snapshot。 | 第一份、第二份、第三份都可對上 Edge trace；但現有 DEBUG 仍未記錄逐 target status、保存事件、Weather state write/render 或 Trip 切換事件。資料庫歷史只找到 06:44:16 UTC 一筆 `itinerary_day_history` 空陣列快照，無法重建第一次保存前後卡片狀態；故無法完成同卡端到端 UI 時間線。 |
| W-01-B | PARTIAL | 唯讀核對 `ItineraryPage.tsx` `saveItem()`、`useTripWorkspace.ts` `saveItineraryTripDetail()`、`itinerarySync.ts` `mergeItineraryDaysData()`：`saveItem()` 建構 `nextEvent` 時展開 draft 並保留 `showWeather`；新卡先由 `saveItineraryTripDetail()` 建立本機 Trip／Pending 並 `setCurrentTrip`，其後才執行雲端 version/readback/reconcile/CAS。Rebase 對既有卡片將 `showWeather` 歸在 `weather` 欄位組，按 base/local/cloud 變更合併；新插入卡片採 local insertion。第三段 DB 當前 snapshot 與使用者描述一致：卡 1 花蓮 false、卡 2 台東 true、後三卡 true。 | 只有目前最終 DB 狀態，沒有同一次操作的 edit base、local pending、cloud readback 與 revision snapshots；無法判定花蓮卡何時由 true 變 false，也無法確認 rebase／hydration 是否曾改寫。未找到足以支持「rebase 導致」的直接證據。 |
| W-01-C | PARTIAL | 唯讀核對 `ItineraryPage.tsx` Weather Effect 與 render：`weatherTargetSignature` 以 card/place/date/arrival/departure 變化觸發；Effect 先設定 waiting／取 LocalStorage cache，再呼叫 `requestTripWeather`；cleanup 設 `cancelled=true`，回應在 cancelled 時被丟棄；正常回應寫入 LocalStorage、`weatherByCardId`，最後 render 以卡片 ID、place ID、active day date 取用。第三段 DEBUG 能看到 trace `62658a50-eba1-4405-87f6-c1b6a8d215e4` invoke succeeded，但事件不含 state write/render。 | 無同一張卡的 effect setup／cleanup／取消／state write／render 觀測；因此不能確認 response 是否被 cleanup 丟棄、是否寫入正確 card ID，亦不能確認 UI 首次恢復事件。 |
| W-01-D | PARTIAL | 三份 trace 的所有已知主要 Edge trace ID 均已對到正式 Edge v17 結構化 logs。第一份：`dbeb031b-58be-4b4e-90db-eba931248130`（06:44:16–18 UTC）及 `d36bda60-f9c9-4a88-89b3-9ee1be0c6975`（06:44:43–44 UTC）皆為 interval eligibility cache：`cache_row_present=false`、`refresh_required=false`、`refresh_suppressed=true`，沒有 interval lease／hourly provider request。第二份：`89ea89e4-f12c-4dc4-a5c6-c96b2bcc22f5`、`6c8f3700-40d0-4597-b7c0-64362fdbb09b`、`dfb0f1c0-8dab-4b62-8a28-d49d665d1e43` 為 daily forecast，皆有 Open-Meteo 200、lease／cache readback；第三份：`62658a50-eba1-4405-87f6-c1b6a8d215e4` 進入 interval cache miss、成功取得 lease、hourly HTTP 200。資料庫唯讀查詢確認台東 12/1 interval forecast 有 24 個 hourly time entries；花蓮沒有 12/1 interval row。核對 `weatherForecastService.ts`、Edge `index.ts` 及 `target-selection.ts`：前端 batch 保留逐卡 request item；Edge interval 逐卡處理，只有 daily targets 會依 place/date 合併，故排除「同地點卡片合併漏掉 interval target」。 | 第一段 Edge eligibility 的確切分支結果（`arrival_passed` 或 `long_range`）沒有寫入現有 log；但程式碼確認非 eligible 時會抑制 provider refresh，無 usable interval cache 時回傳 ineligible／long_range。缺少 request body item snapshot 及前端逐 target result，因此無法把兩筆 Edge 結果完整歸屬至特定卡片，亦不能單憑 DB 現值反推當時結果。 |
| W-01-E | PARTIAL | 唯讀核對 `App.tsx`：ItineraryPage key 含 selectedTripId，切換 Trip 會 remount，Weather Effect 重新執行並讀取該 Trip LocalStorage cache／發出必要 request。正式 Edge logs 在第三段只有台東 interval trace，且 06:53:44.569 UTC 有 interval forecast row readback；之後 Trip 最後更新於 06:53:56.410 UTC，DB 當前卡片狀態花蓮 false／台東 true。 | 現有 log 未記錄實際 Trip 切換事件、Effect state、cache 消費及 UI render；無法指出返回 Trip 後哪個動作首次讓花蓮天氣顯示，也無法把 06:53:44 的台東 Edge 結果等同於 UI 成功顯示。 |

### 已確認事實、推論與未知

- **已確認（程式碼）：** 本機 Trip state 會在雲端 CAS 保存完成前更新；Weather Effect 可因新 target signature 立刻啟動。Edge Function 會重新從雲端 `trips` 讀取資料，並驗證候選卡片是否存在及時間 snapshot 是否一致。`saveItem()` 將 draft 的 `showWeather` 欄位帶入 `nextEvent`；`mergeItineraryDaysData()` 對既有卡片將 `showWeather` 放在獨立 `weather` 欄位組，新插入卡片則採 local insertion。`requestTripWeatherBatch()` 對同一 place/date 的請求仍攜帶所有卡片項目；Edge 只有 daily targets 合併 place/date，interval 逐卡處理。
- **已確認（正式 Edge）：** 第一份 trace 的兩筆 `arrival_hour` 請求皆在 interval eligibility 檢查後被抑制更新：無 interval cache row、`refresh_required=false`、`refresh_suppressed=true`，沒有 hourly provider dispatch；第二份 daily requests 有 Open-Meteo 200 及 daily cache readback；第三份台東 interval request 有 lease acquired、hourly HTTP 200，且 DB 可讀回 24 個 hourly time points。Edge 日誌沒有記錄第一段 eligibility 的具體分類（`arrival_passed` 或 `long_range`），因此不得宣稱已確認是哪一種資格限制。
- **已確認（資料庫現況）：** 第三段對應 Trip 在 06:53:56.410741 UTC 更新；最後狀態為第一張花蓮卡 `showWeather=false`、第二張台東卡 `showWeather=true`、後續三張卡均 true。`weather_interval_forecasts` 目前有台東 2026-12-01 資料，沒有花蓮該日區段資料。歷史快照僅找到 06:44:16 UTC 一筆 `itinerary_day_history` 空陣列紀錄，無法回溯保存前後值。
- **已確認（診斷限制）：** 前端 `weather_edge_invoke_succeeded` 只證明 Edge invoke 有回傳且 batch result 數量符合；不包含逐 target status，也不等於 UI 顯示成功。現有 trace 沒有 effect setup／cleanup／cancelled response／`weatherByCardId` state write／render consumption 事件；Edge `weather_request_received` 也只記 item count，沒有逐 target 結果摘要。
- **已排除：** 同地點卡片合併不是第一段 interval 遺漏原因：前端 request item 保留 card ID／時間 snapshot，Edge interval branch 逐卡處理；daily 分支才按 place/date 合併。BUG039 文件 117 的 fresh-cache remount 去重為獨立問題，不重跑。
- **未知：** 第一段兩筆 interval eligibility 具體回傳 status（arrival_passed／long_range）、逐 target 前端 response、雲端保存完成時間與 Edge trip read 時序、Effect 是否 cleanup 丟棄 response、LocalStorage cache 是否有適用項目、花蓮卡 `showWeather` 由 true 變 false 的實際環節，以及 Trip 返回後哪一事件首次使 UI 顯示天氣。

## 6. 下一步

**W-01 暫列 BLOCKED，不開始 W-02。** 本輪已使用三份既有 Chrome trace、正式 Edge v17 logs 與 Supabase DB 唯讀查詢，將原先「缺少 Edge logs」的缺口補上；W-01-A／D 由 BLOCKED 改為 PARTIAL，但不能因後端 HTTP 200／provider 200 推定 UI 顯示成功。仍需的最小補證：
1. 取得同一操作的前端逐 target 結果與 UI state/render 證據，至少能判定該 target result 是否寫入 `weatherByCardId`、對應卡片是否 render，以及 cleanup 是否丟棄 response。現有 route-debug JSON 不含這些欄位；依原計畫如需新增安全診斷，須先取得明確授權，本輪未新增埋點。
2. 若要確認花蓮 `showWeather` 由 true 變 false 的保存環節，需能觀測同一操作的 edit base、local Pending revision、rebase input/output 與 cloud readback 前後 `showWeather` 值。現有 DB history 無相應快照；不得將目前 DB 狀態推斷成當時變更點。
3. 若要確認 Trip 返回後的首次恢復點，需同一次操作的 Trip switch／remount／Weather Effect／cache consume／render 時序。現有 trace 無 Trip switch 與 UI render 事件。

另已完成獨立設計文件：[W-01 Weather 診斷補強設計](W-01-weather-diagnostics-design.md)，涵蓋逐 target correlation、Effect generation／cleanup、Cache／Edge／Provider、State／UI render、Trip／PWA lifecycle、showWeather provenance 與測試驗收；並已依 DIAG-01 對齊共用 v2 event envelope、random opaque refs、typed allowlist、10,000-event shared cap、Recorder integrity／partial export 及 Edge 邊界。四份文件目前等待整體審查；本次修訂不改變本文件「BLOCKED、不新增埋點」的限制，也不構成實作或部署授權。

**判定：** 已排除 interval target 被同 place/date 合併漏掉；已確認第一段 interval refresh 被 eligibility logic 抑制，但現有正式 Edge log 未記錄 `arrival_passed` 或 `long_range` 的具體分支；已確認第三段台東 hourly 預報成功寫入 DB。花蓮開關狀態的第一個偏離點、Trip 返回後首次顯示動作仍未知，故 W-01 未符合 PASS，不開始 W-02。

本輪僅唯讀檢查及更新 W-01 階段文件；未修改程式、測試、DB 資料、Secrets、Edge Function、部署或 Git。

### 2026-12-02 V3.11.16 DEBUG 操作紀錄（第二輪）

- **來源：** 使用者提供 `travel-companion-route-debug-2026-12-02T05-47-31-730Z(1).json`；Session `11b4a8ea-37e3-416d-9ef2-348d9d5975d6`；App V3.11.16；commit `9e007db1485a0f6408a5fdc9cfacdde0f4aac6e1`；Chrome／Windows／非 standalone；開始 `2026-12-02T05:47:31.730Z`、停止 `05:49:01.479Z`；497 persisted events、493 attempted、writeFailed=0、dropped=0、truncated=false、queueDrained=true，但 rejectedFieldCount=2008，integrityStatus=incomplete。此輪使用者操作描述：旅程 A-D2 新增台南（勾選天氣）保存後天氣欄位顯示異常；再新增高雄後，台南及高雄立即出現天氣；再新增屏東後立即出現天氣預報。
- **Weather 前端事件：** 05:47:41.182 首次 Weather effect setup（requestCount=0）；05:47:46.426 有一次 `weather_state_write`（requestStatus=pending、cacheDecision=invoke_required、stateCommitted=true、resultCount=14），同時建立 requestCount=14 的 effect。14 個 target 均記錄 LocalStorage cache_missing，隨後按 10＋4 分為兩批 dispatch；05:47:46.428／05:47:48.746 開始兩批 Edge invoke，05:47:48.746／05:47:49.210 兩批分別以 HTTP 200 回報，requestCount/resultCount 分別為 10/10 與 4/4、correlationMatched=true。其後 14 筆 `weather_target_result_received` 全部記錄 `requestStatus=skipped`、`resultPresent=false`、`stateCommitted=true`；四筆 `weather_ui_render_consumed` 只呈現兩組 pending／skipped、resultPresent=false、visible=true、hasWeather=true，帶有 cardRef／placeRef，但無法僅憑 opaque ref 對應到台南／高雄／屏東。
- **Effect／後續保存：** 05:47:51.545 出現一次 cleanup（cancelled=true、reason=target_signature_changed）。之後 05:48:02、05:48:13、05:48:20、05:48:32、05:48:46、05:48:57 有多次 page mount／Weather effect setup（皆 requestCount=0），但該 JSON 沒有更多 Weather target result、State write、render consumption 或 Edge invoke 事件。Trip Editor 事件有 7 次 submit_started、5 次 submit_completed、2 次 submit_failed、4 次 save_completed；其中一次 submit_failed（05:48:13.921）後於 05:48:15.829 出現 save_completed(saved=true, version=20)，其餘提交次序不能僅依 submit／save 事件安全映射到三張新增卡片。這項保存流程異常與本次 W-01 Weather 根因分開記錄，不據此延伸 Trip Editor 調查。
- **正式 Edge／Gateway 唯讀對照：** 同一時間窗查得 `weather-forecast` invocation OPTIONS 200 一筆、POST 200 兩筆：05:47:41.266（execution 2040 ms、request content-length 1961、Edge v20）及 05:47:41.726（execution 439 ms、content-length 857、Edge v20）。同窗 `function_logs` 兩筆 `weather_request_received` 分別為 10 與 4 items，使用相同 trace／correlation ID `b71a0654-3478-4cd6-8d4f-efc58cec1d71`，且同屬 Edge execution `c2700521-55a2-47e7-ad4b-f204fd5795e9`。合計 14 筆 `interval_cache_decision`，全部 `cache_row_present=false`、`cache_hit=false`、`cache_miss=true`、`refresh_required=false`、`refresh_suppressed=true`；沒有觀察到 daily cache decision、forecast Provider stage 的 Open-Meteo dispatch／response、interval lease 或 hourly fetch。另有 14 筆 Open-Meteo `destination_timezone` 查詢回應 HTTP 200，但這是時區查詢，不是天氣預報請求。前端 `weatherForecastService.ts` 將相同 arrival／departure 時間定義為 `arrival_hour`；Edge request handler 對所有非空 arrivalTime 均分派到 `getIntervalForecastForCandidate`，故本次 `interval_eligibility_cache` 代表 arrival-hour／interval 共用的 Edge 處理分支，不能僅依事件名稱稱為 interval 時段卡。此 Edge 證據與前端 14 筆 skipped／resultPresent=false 相符；HTTP 200 僅代表 Function invocation 正常回應，不代表取得 forecast 或 UI 顯示成功。
- **已確認：** 本輪第一次出現前端 Weather target dispatch、batch response、state write 與 UI render-consumed 的相關事件，較 V3.11.14 舊證據更完整；後端存在兩筆 authenticated Weather Function POST 200。使用者實際觀察亦確認後續新增高雄、屏東時舊卡與新卡皆顯示天氣。
- **尚未確認／診斷缺口：** `weather_target_result_received` 保留 effectRef／tripRef／cardRef／placeRef／targetRef，但回傳的 `ineligible`／`long_range` result 沒有 `trace_id`，因此此事件未產生可用 correlationId，不能直接串回 Edge trace；仍可用 opaque refs 做前端卡片關聯，但無法在不解碼 ref 的情況下辨識城市。14 筆 result 的 `skipped` 與 Edge eligibility 分支相符，惟 Edge log 未記錄 eligibility enum／daysAhead，無法區分實際狀態。四筆 `weather_ui_render_consumed` 帶有 cardRef／placeRef，但 data 的 `hasWeather=true` 是固定標記，不代表有 forecast payload，應以 resultPresent 判讀。後續高雄、屏東新增操作沒有對應 Weather Effect target/state/render 診斷事件。Session 的 2008 rejected fields 使 integrityStatus=incomplete；拒絕欄位未按事件分拆，不能直接歸因於 Weather 事件，亦不能將任何缺事件視為階段未執行。
- **分片狀態：** W-01-A／D 由既有證據補充為 PARTIAL（已補前端批次及正式 invocation 層證據）；W-01-B／C／E 仍 PARTIAL。未能確認台南首次顯示異常發生在哪個精確階段，也未能確認高雄加入後台南即時恢復的觸發原因；因此 W-01 維持 **BLOCKED，不開始 W-02**。
- **下一步：** 已唯讀核對 V3.11.16 前端 typed diagnostic allowlist、Weather handler 與正式 Edge structured logs。確認 `weather_target_result_received` 的 `skipped` 是前端把 Edge 回傳的 `ineligible`／`long_range` 合併分類；Edge 14 筆實際共用 arrival-hour／interval handler 的 eligibility 分支，但 log 沒有輸出 `eligibility` 枚舉／`daysAhead`，故不能區分 `long_range`、`date_passed` 或 `arrival_passed`。目前正式 Trip departure date 為 2026-12-03，只有兩張 Day 2 `showWeather=true` 卡（08:00、12:30），與本次使用者操作後的最終資料狀態不再相同；當前 `weather_interval_forecasts` 18 rows 均為近 48 小時資料、涵蓋 2026-12-02 至 2026-12-09，但這是後續現況，不是本次 05:47 操作時的 cache snapshot。禁止用當前 DB 值反推當時 eligibility 或卡片資料。下一步應以原始 Edge execution 的完整 log 時間線／其他可用 DB history 找本次當時 eligibility 輸入或回傳線索；若沒有既存證據，列出最小缺口與所需授權，不自行新增埋點／修改程式。釐清本輪 2008 rejected fields 的來源亦須依事件欄位驗證，不能先假定全由 Weather events 造成。不得將缺失以推測補齊。

本輪僅解析使用者提供的 JSON，並唯讀查詢正式 Supabase logs；未修改程式、測試、DB 資料、Secrets、Edge Function、部署或 Git。

### 2026-12-02 診斷缺口規格補強（依使用者要求）

- **目的：** 使用者明確指出無法自行取得原始 Edge／DB 歷史資料，要求若工程端無法自行取得則列出診斷程式缺口；本輪將補證責任收斂至既有診斷 JSON 與工程端既有 Edge logs 查詢，不要求使用者手工跨系統 join。
- **規格：** 已於 [W-01 Weather 診斷補強設計](W-01-weather-diagnostics-design.md) 新增 §15，先列明目前已具備／部分具備／待補欄位；其後依 DIAG-01 再核對，已將已定案共用契約移回引用，不重複定義。現行待補重點為逐 target ref 跨 Edge、eligibility reason、providerGroup 關聯、Effect cleanup／late response、LocalStorage、State commit／DOM render、showWeather save/rebase/readback provenance，以及完成補強後由使用者只需開啟 Session、重現操作、匯出 JSON 的流程。
- **現有證據對照：** `temporaryRouteDiagnostics.ts` 現行 legacy Weather batch event 將 `targetRefs` 陣列只提升第一個 targetRef；V3.11.16 前端 `weather_target_result_received` 只有在 result 帶 trace_id 時才能補 correlation；本次 14 筆 result 被歸併為 skipped；`weather_ui_render_consumed.hasWeather` 為固定標記，不能當 payload proof。Edge cache／lease／Provider 已有既存 structured logs，本規格只要求補 target／providerGroup 關聯與 eligibility reason，不重建既有 telemetry。
- **狀態：** W-01 維持 BLOCKED；設計文件不構成本輪程式修改授權；W-02 不啟動。
- **本輪範圍：** 僅更新 W-01 設計文件、W-01 階段紀錄及 README；未修改程式、測試、DB 資料、Secrets、Edge Function、部署或 Git。

### 2026-12-02 DIAG-01 契約核對與 §15 修正

- **核對來源：** `DIAG-01-shared-diagnostics-architecture.md` §5–§12、§14；本文件原有 §5–§8；`src/utils/temporaryRouteDiagnostics.ts`、`src/components/ItineraryPage.tsx`、`src/services/weatherForecastService.ts`、`supabase/functions/weather-forecast/index.ts`；另對照 V3.11.16 Session 11b4a8ea 實際匯出及既有 Edge v20 logs。
- **核對結論：** 上一版 §15 將多項 DIAG-01 已定案契約重複寫成新規格，並將 rejectedFieldCount 按 domain／event 分類當成必要要求；這兩項分類不正確，已修正。DIAG-01 已定案的 v2 envelope／random opaque refs／逐 target Edge ref echo／providerGroupRef／State 與 DOM 階段語意／typed allowlist／Session gating／不新增遠端讀取等內容，現在只列為遵循及驗收依據，不再重複定義。
- **程式證據確認的真實缺口：** targetRef 尚未於 target 建立時建立並跨 Edge request／response；batch event 只將第一筆 targetRef 提升至 envelope；Edge 無逐 item validation／result ref echo；eligibility enum 未進入 cache decision log；現有 cache／Provider logs 缺 providerGroupRef 關聯；前端 result status 合併分類；Effect generation／late response disposition 缺證；LocalStorage、React State commit、DOM render 尚非逐 target 證據；showWeather 操作／rebase provenance 尚未記錄。
- **2008 rejected fields：** DIAG-01 已要求 rejectedFieldCount 與 incomplete integrity；現有實作僅提供總數。尚不能將 2008 歸因於 Weather。按 domain／event/key 分類不是 DIAG-01 已核准 schema，本次已從必要規格移除；先以既有 sanitizer／allowlist 測試驗證 Weather 必要欄位，若仍需擴充計數再另提 Proposed。
- **責任邊界：** DIAG-01 明定前端 JSON export 與 Edge structured logs 是獨立來源，不新增 aggregator。使用者只需提供本機 JSON；Edge logs、execution／correlation 對照及平台 retention／query coverage 由工程端查核。尚未證實的 log coverage 一律 `not_observed`。
- **狀態與授權（本輪核對紀錄）：** 已修訂診斷設計 §17 及 README；當時 W-01 仍 BLOCKED，且尚未取得診斷補強實作核准；該輪未修改程式、測試、DB、Secrets、Edge Function、部署或 Git。後續授權與實作狀態另記於下節。

### 2026-12-02 診斷補強實作（使用者核准）
- 使用者明確核准 W-01／M-01 本機診斷缺口補齊；本次僅限程式、動態／靜態測試及權威文件更新。
- 已補齊 target 建立前識別、Edge per-target validation／echo／result、providerGroupRef、eligibility reason、LocalStorage cache decision/write result、Effect generation／cleanup／discard、React post-commit State、DOM visibility evidence。
- 已補齊 showWeather manual toggle、auto-disable save result、merge/rebase resolution 與既有 Cloud readback 欄位比較。
- 已新增 Weather Edge per-target integration test 與前端 targetRef echo 驗證；已通過 Weather／Route diagnostics tests、TypeScript、lint、production build 及 docs links。
- 正式 Edge log coverage／retention、React UI 真實使用者 Session、showWeather 實際 rebase／readback 仍待真實操作證據；W-01 根因調查仍 BLOCKED，不得開始 W-02。
- 未新增 DB／RPC／Provider fetch，未改變 Weather 業務行為，未部署／修改 Secrets／Cron，未 commit／push。

### 2026-12-02 V3.11.17 Android PWA Session 端到端證據

- **來源與完整性：** `travel-companion-route-debug-2026-12-02T12-57-26-658Z.json`；Session `2452f067-f811-45ab-be4f-f8d489ea33c4`；appVersion `3.11.17`；gitCommit `d46f1367e08ca21cedc3160877af17515e699636`；Android／Chrome／standalone PWA；12:57:26.658–12:59:45.503 UTC；371 events 全數 persisted，writeFailed=0、dropped=0、truncated=false、queueDrained=true；`rejectedFieldCount=764`，`integrityStatus=incomplete`。
- **Weather 前端鏈：** 本 Session 記錄六次 manual toggle，後續建立六個 unique target；但 toggle 匯出事件缺 cardRef，不能逐筆直接配對。Effect generation 2–7 的 targetCount 由 1 增至 6；因新 target signature 改變而重建 Effect。21 筆 target result 最終均為 fresh；LocalStorage 有 cache reuse／miss／write 記錄。六張卡最後一筆 `weather_ui_render_committed` 均為 `requestStatus=success`、`resultStatus=fresh`、`resultPresent=true`、`hasWeather=true`、`identityMatched=true`、`targetRefEchoed=true`、`domConnected=true`、`visible=true`。本 Session 最終 UI 顯示成功，不是六張卡都失敗。
- **正式 Edge 證據：** 同窗 Supabase `travel-companion-db` 的 `function_edge_logs` 有 8 筆 `weather-forecast` POST，全部 HTTP 200，Edge Function v21；`function_logs` 依六個 correlationId 對到六個 unique target。四個 target 首次驗證 accepted；另兩個 target 首次被拒絕：
  - `08d28fa1-324f-45b6-8ae8-0dc9e47e9565`／target `c87fe3a4-9933-469e-aa9d-053fce10c4e5`：12:58:28.437 `validation_result=rejected`、`validation_reason=stored_card_mismatch`，Edge 回傳 unavailable／resultPresent=false；重試於 12:58:29.648 accepted，後續 daily forecast HTTP 200、result fresh。
  - `cfac3b88-1cc1-42b9-b00b-354205af71b5`／target `21fc9eca-4f3f-442d-a690-54b7dc90c2f4`：12:59:34.515 首次同樣 rejected／stored_card_mismatch；重試於 12:59:35.760 accepted，後續 interval hourly HTTP 200、result fresh。
- **根因判讀：** Edge `getStoredCandidate()` 會重新讀取雲端 Trip，要求 stored candidate 的 cardId、showWeather、placeId、forecastDate 及時間 snapshot 與 request 相符；`stored_card_mismatch` 表示當時雲端資料找不到符合條件的候選卡片，不足以單獨判定是卡片尚未存在，還是欄位／時間尚未同步。前端只對 `waiting` 或 `WEATHER_CARD_NOT_FOUND` 等待 1,000 ms 後重試。兩次首次拒絕後，Session 內的 Trip Editor Save RPC 分別在 12:58:28.888、12:59:34.986 回報成功，接著相同 target 的重試才被 Edge 接受；時間順序強烈支持「本機 Weather Effect 先於雲端 Trip 保存完成」的競態，但 Weather targetRef 與 Save operationRef 尚無直接關聯欄位，故不能把該 Save RPC 精確歸屬至該 target。
- **不是 Provider 故障：** 兩次首次拒絕都發生在 Edge target validation，未進入 forecast Provider；重試後才執行 daily／interval Provider 並取得 HTTP 200。這是 cloud stored-candidate validation race，非 Open-Meteo HTTP failure。其餘四個 target 首次驗證即 accepted。
- **其他診斷限制：** 六筆 `weather_show_weather_changed` 匯出事件沒有 cardRef，雖然目前程式會嘗試從 draft.id 產生 cardRef；後續 `weather_target_created` 才有 cardRef，故 manual toggle operationRef 不能直接逐卡連到 target。五次 Effect cleanup 的 `cancelled=true` 同時 `abortRequested=false`、`pendingTargetCount=0`，沒有 `weather_effect_response_discarded` 事件；不能把 cleanup 欄位直接解讀為 Edge request 實際被 abort。`rejectedFieldCount=764` 是全 Session 計數，不可全歸因於 Weather；本次 W-01 程式核對另確認至少 101 個 Weather generation 欄位因 UUID-only sanitizer 被拒絕，其他 rejected fields 不在本次 W-01 範圍內拆解。
- **範圍判定：** 本 Session 已確認「新卡 Weather Effect 先觸發、Edge 雲端候選驗證暫時不符、1 秒 retry 後成功」這一條因果鏈；但沒有 Trip switch／返回原 Trip／完整 PWA 重啟事件，不能把它當成原始 Trip-return 顯示異常的完整根因。W-01 維持 BLOCKED，不開始 W-02；此 Session 不需要等待其他工作線才可作為 W-01 證據。
### 2026-12-02 V3.11.17 Session 完整評估與根因加速方案（W-01 專用）

#### A. 本次紀錄的證據覆蓋
- 共 371 events，其中 Weather 219；writeFailed=0、dropped=0、truncated=false、queueDrained=true，但 rejectedFieldCount=764，故 integrityStatus=incomplete。事件保存完整不代表欄位完整。
- 本 Session 有六次 manual toggle，另有六個 unique target／card；因 toggle event 缺 cardRef，無法證明六筆 toggle 與六個 target 一對一配對。六次 Effect setup 的 targetCount 依序為 1–6（generation 2–7）；共 21 筆 target_created／target_result_received，代表六個 unique target 隨後續 Effect generation 重複處理，不是 21 張卡。
- Cache 記錄 15 次 fresh reuse、8 次 cache_missing；21 筆 LocalStorage write 全 success 且 hasWeather=true。21 筆 target result 最終均 fresh、identityMatched=true、targetRefEchoed=true。33 筆 State commit 包含 6 missing、6 waiting、21 fresh；24 筆 UI render 包含 6 missing、6 waiting、12 fresh。六個 unique target 最後一次 UI render 全部 resultPresent=true、domConnected=true、visible=true。
- Edge 共 8 次 POST（六次首次請求、兩次 retry），皆 HTTP 200。四個 target 首次 accepted；另兩個首次 stored_card_mismatch，retry 後 accepted。前端 target_result_received 只記最終結果，首次拒絕的逐 target 細節來自同窗 Edge logs。
- 五次 Effect cleanup 均 pendingTargetCount=0、abortRequested=false，沒有 response_discarded。這不支持本 Session 曾因 cleanup 丟棄 in-flight response；cleanup.cancelled 不等於網路 request abort。
- 本 Session 沒有 Trip A→B→A、page reload、PWA restart 或第二個 bootRef。第一筆可見 Effect setup 已是 generation 2（previousGeneration=1），generation 1 baseline 不在本 Session 證據內。

#### B. 根因證據分級
**強烈支持的暫時性競態：** 前端本機卡片／Trip state 更新後，Weather Effect 可在 Cloud Save RPC 完成前啟動；Edge 重新讀取雲端 Trip 並驗證候選卡片。兩個 target 首次 stored_card_mismatch，約一秒後 retry 成功；同窗 Save RPC 成功時間落在首次拒絕與 retry 接受之間：
- target c87fe3a4：Edge reject 12:58:28.437；Save RPC 開始 12:58:28.781、成功 12:58:28.888；retry accepted 12:58:29.648。
- target 21fc9eca：Edge reject 12:59:34.515；Save RPC 開始 12:59:34.858、成功 12:59:34.986；retry accepted 12:59:35.760。
這是「本機先啟動 Weather、雲端候選資料稍後才符合」的強烈證據；但 Save RPC 沒有 tripRef／cardRef，Weather toggle 的 operationRef 也沒有傳到 Save，因此目前仍是時間對照，不是直接 operation join。

**本 Session 可排除／未觀察到：** Provider HTTP failure、LocalStorage write failure、最終 React State／DOM render failure；亦未觀察到 in-flight response 被 cleanup 丟棄、ineligible／long_range 或 auto-disable。

**尚未確認原始問題根因：** 本 Session 兩次首次拒絕均在一次 retry 後自行恢復，最終六張卡不需切換 Trip 即全部顯示。因此它證明了短暫雲端保存競態存在，但不能單獨解釋原始「持續未顯示、切換其他 Trip 再返回才恢復」現象。仍需區分 retry 時雲端尚未完成、response／State 未採用，或 Trip remount 後 LocalStorage／Effect 重新載入。

#### C. 實際程式核對後的診斷缺口
1. **generation sanitizer 缺陷：** DIAG-01 定義 generation 為 integer，但 `buildV2Event()` 對 `refs` 內所有值一律執行 `isUuidV4()`。本 Session 至少 101 個 Weather generation 欄位被拒絕：generation_replaced 6、effect_setup 6、cleanup 5、target_result_received 21、state_write 6、state_committed 33、UI render 24。JSON 因此沒有任何 top-level generation；UI render 也未帶 effectRef，無法精確歸屬 Effect 世代。應對 generation 作 bounded integer 驗證，opaque refs 才作 UUID 驗證，並加 persistence/export regression。
2. **操作關聯中斷：** 六筆 `weather_show_weather_changed` 有 operationRef 但沒有 cardRef；新卡 draft.id 可能尚未存在。該 operationRef 沒有傳入 saveItem／Save RPC／target_created。四筆 Save RPC 有 operationRef／rpcOperationId，但沒有 tripRef／cardRef。應在一次卡片 create/edit 開始時建立 parent operationRef，沿 checkbox → save start/completed → cardRef → target_created 傳遞。
3. **Effect／target／render 關聯不完整：** target_created／target_dispatched 沒有 effectRef／generation；UI render 有 targetRef 但沒有 effectRef，generation 又被 sanitizer 拒絕。應將既有 Effect context 傳到這些事件，不新增 request 或儲存通道。
4. **Edge stored_card_mismatch 過度籠統：** `getStoredCandidate()` 將 day missing、card missing、showWeather=false、place missing／mismatch、forecast date mismatch 等條件折疊為 null。應從同一次已讀取的 Trip snapshot 回傳安全 enum（如 day_missing、card_missing、show_weather_false、place_missing、place_mismatch、forecast_date_mismatch、invalid_card_data）；time_snapshot_mismatch 保持獨立。不新增 DB read、不改驗證結果。
5. **showWeather provenance 不足：** manual toggle 只記新值，沒有 previousEnabled；merge event 未記完整 base/local/cloud boolean、chosenSource／conflict／operationRef；readback event 未記 expected value／version／operationRef。應只補既有流程已取得的布林與版本，不新增 readback query。auto-disable 目前 await 的既有 onSaveTripDetail 回傳值含 localSaved／cloudSynced，但事件未保存這兩個結果；應直接記錄既有回傳值，不新增 readback。
6. **每次 POST／retry 的關聯仍靠時間：** 同一 retry family 沿用 correlationId，retryAttempt 只在前端 event 中區分，JSON 沒有 per-POST edgeRequestId。應依 DIAG-01 將每次 POST 的 edgeRequestId 對齊 Edge execution，並讓前端 response event 取得該 ID。
7. **Trip／PWA lifecycle 缺實機證據：** 本 Session 沒有 Trip switch、remount、cache restore、pageshow／new boot；下一次須明確觀測 A→B→A。若需驗證 PWA restart，再確認同 sessionId、new bootRef 的延續，不依賴 pagehide 一定發生。

#### D. 根因判斷加速順序
1. 先修 generation integer sanitizer，避免下一份 Session 再丟失 Effect 世代欄位。
2. 補 parent operationRef continuity、cardRef／tripRef，以及 Edge stored_card_mismatch 安全 subreason。這能直接區分卡片尚未存在，或 showWeather／place／date 尚未同步。
3. 補 effectRef／generation 至 target 建立與 UI render，並確認 per-POST edgeRequestId 可跨前端／Edge 對齊。
4. 做兩個隔離重現，不再一次新增六張卡混合多個操作：
   - **R1 原始症狀：** Session 啟動後只新增一張 showWeather=true 卡並保存；不做其他編輯，觀察 5 秒；若仍未顯示，再只做一次 Trip A→B→A，找出首次 cache restore、State commit、render 或 Edge request 的變化。
   - **R2 Effect signature 假設：** 另一個 Session 先新增一張卡並確認 Weather 狀態，再新增第二張卡；只觀察第二次 target signature 改變是否使第一張卡重新 cache reuse／State commit／render。不得與 R1 Trip switch 混合。
5. 以每張卡第一個未通過階段定因：未建 target＝showWeather／target eligibility；Edge rejected＝stored snapshot／保存競態；Edge accepted 但無前端 mapping＝response／generation；mapping 成功但無 cache write＝LocalStorage；cache 成功但無 State commit＝React state；State 成功但無 UI render＝selector／identity／DOM；只有 Trip remount 後恢復＝比較 cache restore 與新 Effect request 的第一個差異。

**W-01 判定：** 本 Session 將新卡保存競態從推測提升為兩次重現的強證據；也確認本 Session 最終 UI 正常，不能冒充原始 Trip-return 問題已重現。generation sanitizer、operation continuity、stored-card mismatch subreason 與 Trip A→B→A 實機證據是下一輪最高價值補強。W-01 仍 BLOCKED，不開始 W-02。以上僅為 W-01 評估與文件紀錄，未修改程式／測試／Edge／DB／Secrets，未部署、commit 或 push。

### 2026-12-03 W-01 修改範圍與 TDD 驗收方案整理

- 已依目前 develop 程式落點，把 §18 的 Proposed 診斷缺口展開為 WP-01～WP-08，包含優先級、預定檔案、最小允許修改與禁止擴張項目；詳見 [W-01 Weather 診斷補強設計 §18.5–§18.10](W-01-weather-diagnostics-design.md)。
- 已列出各工作包 RED／GREEN 測試、既有 package scripts、共通 privacy／disabled-session／BUG039 regression、整合品質閘門，以及 Android PWA R1／R2 分離驗收。這些是未來實作驗收要求，不代表本次已執行任何測試。
- WP-01 至 WP-06 屬 Proposed P0／P1 核心工作包；WP-07 為 P2；WP-08 只有在 R1 證實 viewport 證據缺口時才評估。須先交 dagi-01 檢視 operationRef scope、Effect context 傳遞、Edge snapshot subreason、per-POST edgeRequestId 及 showWeather provenance。
- 本次僅整理文件；未修改程式、測試、Edge Function、DB、Secrets／Cron，未部署、commit 或 push。未執行 TDD 測試，因此不得標記 implementation PASS。
- **狀態：** 文件方案已備妥，待 dagi-01 整合審查；W-01 根因調查仍 BLOCKED，不開始 W-02。
