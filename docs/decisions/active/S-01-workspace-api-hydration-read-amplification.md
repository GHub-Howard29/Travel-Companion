# S-01 — Workspace API 讀取觸發鏈與重複 Hydration 調查

- **主線：** S（Workspace）
- **狀態：** PLANNED（已建立計畫，尚未執行）
- **前置：** 無；S-01 PASS 後才可開始 S-02。
- **基準：** V3.11.14；既有 V3.11.8 loadChecklistCopySources N×N 證據與 44 輪 Effect 歷史證據。
- **證據來源：** ADR-002 階段紀錄 §8／§11／§14、文件 116、相關前端 trace、Gateway／PostgREST／Edge logs。
- **跨線依賴：** S-01-A 可獨立先做既有證據與指標盤點；S-01-B／C 可先盤點 Workspace caller，但凡涉及 Weather／Route 的領域觸發與 request 歸因，必須等 W-01／M-01 PASS 後只引用其結果，不重查領域因果鏈。
- **獨立性：** S 只對 Workspace hydration、Trips／Participant Map／Other Info 及共用 state／Effect 對讀取的影響負責；不是再調查一次 Weather 或 Map。
- **共用資料單一負責人：** Weather trace／Edge 由 W-01 建立唯一分析；Route trace／Edge 由 M-01 建立唯一分析；Workspace／Gateway／PostgREST 聚合證據由 S-01 建立唯一分析。若其他主線需要同一資料，只引用負責文件的時間線、查詢條件及結果，不再次查詢或重算。

## 1. 問題與目標

調查 Workspace 的 Trips full-list、Participant Map RPC、Other Info 的讀取放大與重複 hydration，找出實際觸發入口、頻率、必要性及重複原因。Weather／Route 的領域呼叫由 W-01／M-01 分別負責；本線只在兩者結果完成後引用其 caller／request 摘要，核對與 Workspace hydration 的共時關係，不重新調查領域行為。

已確認的 V3.11.8 `loadChecklistCopySources` N×N full-list hydration 是既有事實；44 輪 Effect state update 的觸發入口尚未定位。此線不預設兩者有同一根因，也不宣稱 PostgreSQL connection pool 耗盡。

## 2. 範圍與禁止事項

**包含：**
- Trips full-list hydration 及其 caller。
- `tc_read_trip_participant_email_map` Participant Map RPC 的觸發頻率與呼叫關係。
- Other Info 讀取入口與重複 hydration。
- useEffect dependency、state update、focus／visibility／online／recovery 等實際觸發來源。
- LocalStorage cache hit 是否仍重新發出 Workspace API／RPC。
- 對 Weather／Route 僅引用 W-01／M-01 已確認的 caller／request 結果，核對其與 Workspace hydration 是否存在時間關聯；不在 S 線重做 Weather／Map 的 target、Edge、cache 或持久化因果分析。

**不包含：**
- 不重查 2026-11-28 的 43 次 Save RPC 歷史事件。
- 不重跑 T0–T8。
- 不重試已遭權限拒絕的 Supabase query_logs。
- 不把 API request 數、RPC 次數、DB query 數及 PostgreSQL connection 數混為一談。
- 不把既有 N×N 已確認證據當作需要重新證明的未知。
- 不修改程式、測試、DB、Secrets、Edge Function、部署或 Git；缺少資料時只記錄缺口與授權需求。

## 3. 固定分片與執行順序

### S-01-A — 既有證據與指標定義
1. 整理 ADR-002 §8／§11／§14、文件 116 及已知 N×N 證據。
2. 明確定義前端 API request、RPC、Gateway request、DB query 與 PostgreSQL connection 的差別。
3. 標記已完成分析與禁止重查資料。
4. 對 V3.11.14 Weather／Route trace 只登記既有檔案、時間窗與來源；詳細內容由 W-01／M-01 分析，不複製其分析工作。
5. 指標口徑定義完成後，S-01-A 可先行完成，不需等待 W-01／M-01。

**產出：** 既有證據表及指標口徑。

### S-01-B — Trips／Participant Map 呼叫鏈
1. 追查 full-list hydration caller 與觸發條件。
2. 追查 Participant Map RPC caller、批次／逐筆模式、快取與 in-flight 合併。
3. 以既有 trace／logs 對照每個觸發點實際呼叫次數。

**產出：** Trips／Participant Map trigger→caller→request 鏈。

### S-01-C — Other Info 讀取鏈
1. 追查 Other Info 的讀取入口與呼叫時機。
2. 對照 Trips hydration、selected-trip refresh、頁面 mount、focus／visibility／recovery 等入口。
3. 判斷重複 request 是必要讀回、重複 hydration 或其他生命週期事件。

**產出：** Other Info 呼叫鏈與重複依據。

### S-01-D — 共用 Effect／Workspace state update
1. 定位 44 輪 Effect state update 的實際入口；若現有證據不足，精確列出缺少的 event／correlation。
2. 判斷 effect dependency、state reference、cleanup／remount 是否造成重複 Workspace hydration 或 API／RPC request。
3. 僅引用 W-01／M-01 已完成的 Weather／Route caller 與 request 摘要，核對時間及觸發是否重疊；不得重新讀取／分析其 target、Edge、cache 或 provider 詳細資料。

**產出：** Workspace Effect／state update→hydration／API／RPC 因果鏈，以及對 W／M 結果的交叉參照。

### S-01-E — 讀取放大與必要性判定
1. 將各 caller 的呼叫次數按入口及操作情境分組。
2. 對照 LocalStorage cache hit／miss、API 是否仍被呼叫、DB 讀取是否發生（以實際可用證據為準）。
3. 分開列示 API／RPC／DB query／PostgreSQL connection 指標；不得從前者推定 connection pool 耗盡。
4. 列出已確認讀取放大、正常呼叫、未知及缺口。

**產出：** Workspace 讀取放大判定及可追溯證據矩陣。

## 4. 完成條件（PASS）

- 五個分片有執行紀錄及可追溯證據。
- 已確認與未確認的觸發入口明確分列。
- 已知 N×N 路徑僅引用既有證據，不重複執行相同歷史調查。
- 44 輪 Effect 的觸發來源已定位，或明確標示現有資料無法定位的具體缺口。
- API request、RPC、DB query、PostgreSQL connection 統計口徑分離。
- 每個重複／放大判斷都有 caller、觸發時機及次數證據。
- 不擴大為未授權的效能重構或資料庫壓力測試。

必要證據因權限或診斷缺漏無法取得時標記 BLOCKED，不重試已遭拒絕的查詢。

## 5. 執行紀錄

| 分片 | 狀態 | 實際檢查／證據 | 結果／未完成 |
|---|---|---|---|
| S-01-A | NOT STARTED | — | — |
| S-01-B | NOT STARTED | — | — |
| S-01-C | NOT STARTED | — | — |
| S-01-D | NOT STARTED | — | — |
| S-01-E | NOT STARTED | — | — |

## 6. 下一步

由 S-01-A 開始；S-01 未 PASS 前，不得開始 S-02。
