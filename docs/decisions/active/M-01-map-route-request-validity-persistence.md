# M-01 — Map 路段估算呼叫、有效性與持久化調查

- **主線：** M（Map）
- **狀態：** PLANNED（已建立計畫，尚未執行）
- **前置：** 無；M-01 PASS 後才可開始 M-02。
- **基準：** V3.11.14 route-debug JSON 與同一操作時間窗的 travel-route Edge logs。
- **既有決策：** ADR-006 只規範地點變更後相鄰路段重估行為，不作背景呼叫異常的根因證據。
- **獨立性：** M-01 是 Map 領域調查，可獨立執行，不等待 W／S／T。
- **跨線配合：** S-01／S-02 引用本文件已確認的 Route caller、Edge／cache/provider 分層及請求結果；S 不得重跑 Map estimate、merge invalidation 或保存／重載的領域因果鏈。
- **共用證據規則：** V3.11.14 route-debug JSON 與同一時間窗 travel-route Edge logs 由 M-01 建立唯一時間線與統計；其他文件引用該時間線，不重新匯出或重算同一窗口。

## 1. 問題與目標

使用者已確認畫面反覆「規劃中／完成」的閃跳目前不再出現。本線不再把視覺閃跳當作現行故障；本次調查 Map estimate 的讀取、有效性判斷、重新規劃觸發、Route API 呼叫及保存／重載持久化，確認是否存在不必要的背景請求或資料遺失。

## 2. 範圍與禁止事項

**包含：** estimate eligibility／validity、trigger source、target、cache hit/miss、Edge request／response、retry／duplicate、merge invalidation、保存與重載讀回。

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

必要證據缺失且無法由既有資料補齊時標記 BLOCKED；不自行新增埋點或擴大測試。

## 5. 執行紀錄

| 分片 | 狀態 | 實際檢查／證據 | 結果／未完成 |
|---|---|---|---|
| M-01-A | NOT STARTED | — | — |
| M-01-B | NOT STARTED | — | — |
| M-01-C | NOT STARTED | — | — |
| M-01-D | NOT STARTED | — | — |
| M-01-E | NOT STARTED | — | — |

## 6. 下一步

由 M-01-A 開始；M-01 未 PASS 前，不得開始 M-02。
