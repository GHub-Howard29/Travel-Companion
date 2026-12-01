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
