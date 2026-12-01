# W-01 — 新增卡片儲存後天氣未立即顯示：完整因果鏈調查

- **主線：** W（Weather）
- **狀態：** PLANNED（已建立計畫，尚未執行調查）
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
| W-01-A | NOT STARTED | — | — |
| W-01-B | NOT STARTED | — | — |
| W-01-C | NOT STARTED | — | — |
| W-01-D | NOT STARTED | — | — |
| W-01-E | NOT STARTED | — | — |

## 6. 下一步

由 W-01-A 開始；本文件建立不代表任何調查分片已執行。W-01 未 PASS 前，不得開始 W-02。
