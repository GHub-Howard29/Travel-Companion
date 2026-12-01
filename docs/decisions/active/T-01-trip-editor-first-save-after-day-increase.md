# T-01 — Trip Editor 增加天數後首次儲存失敗調查

- **主線：** T（Trip Editor）
- **狀態：** PLANNED（已建立計畫，尚未執行）
- **前置：** 無；T-01 PASS 後才可開始 T-02。
- **基準：** V3.11.14 source；ADR-002 階段紀錄 §13 及本次已知兩份操作 trace。
- **獨立性：** T-01 是 Trip Editor 保存流程的獨立調查，可與 W／M／S 平行進行，不等待其他主線。
- **不配合事項：** 不等待 Route／Weather trace，也不得將 W／M／S API 數據當成 Trip Editor Save 階段證據；只使用 T 專屬操作與保存階段資料。

## 1. 問題與目標

使用者已確認兩次相同操作順序：
1. 增加旅程天數後第一次儲存失敗。
2. 不改變操作目標，再次儲存成功。
3. 減少旅程天數後儲存成功。

目標是定位「增加天數後第一次保存」的實際失敗階段，並解釋第二次保存為何成功。不得簡化為一般網路不穩。

## 2. 範圍與禁止事項

**包含：** Trip Editor submit、dayCount／daysData 結構變化、Lease、version read、Metadata CAS、Save RPC、RPC 後 readback、Pending 收斂、cover/editor/list sync 與最終 UI outcome。

**不包含：**
- 不重查 2026-11-28 的 43 次 Save RPC。
- 不重跑 T0–T8。
- 不重試已遭權限拒絕的 Supabase query_logs。
- 不將 Route debug JSON 當 Trip Editor save phase trace。
- 不將 UI「網路錯誤」訊息當成真實故障階段。
- 不修改程式、測試、DB、Secrets、部署或 Git；若缺少階段化證據，先記錄精確缺口與所需授權，不自行增加埋點。

## 3. 固定分片與執行順序

### T-01-A — 操作與既有證據固定
1. 核對使用者確認的兩次操作順序及 V3.11.14 trace metadata。
2. 列出 trace 實際包含／不包含的 Trip Editor 階段事件。
3. 標記禁止重查的歷史事件與資料來源。

**產出：** 操作時間線及證據涵蓋表。

### T-01-B — Trip Editor 前端提交鏈
1. 追查 dayCount 變更如何產生 days／daysData。
2. 追查 submit handler、錯誤顯示及 submit lock 生命週期。
3. 確認第一次失敗後哪些本機 state／Pending／版本值仍保留，及第二次提交使用何種輸入。

**產出：** 前端提交與重試輸入鏈。

### T-01-C — Lease／Version／Metadata CAS
1. 逐段核對 Lease verify／claim 與版本讀取。
2. 核對 metadata update 的 payload、CAS 條件及成功／失敗回傳。
3. 確認 Metadata 已更新但後續階段失敗的可能性及可用證據，不以 source code 推定該次正式操作結果。

**產出：** 保存前半段階段圖及事件缺口。

### T-01-D — Save RPC 與錯誤後 readback
1. 核對 `tc_save_itinerary_days` 呼叫輸入、expected version、operation UUID 與結果處理。
2. 核對 RPC error／saved=false／timeout 的分支及後續 readback。
3. 比對第一次與第二次操作若有的 RPC、version、readback 證據；嚴格區分「未保存」與「已保存但回應／後續處理失敗」。

**產出：** Save RPC 至 readback 因果鏈或阻塞證據。

### T-01-E — Pending 收斂與 UI 最終結果
1. 核對 Pending 狀態轉換與本機資料收斂。
2. 核對 cover/editor/list sync 是否可能在雲端保存成功後才失敗。
3. 建立「第一次失敗、第二次成功、減少天數成功」三種結果的可比較階段矩陣。
4. 若既有 trace 沒有同一 operation ID 的階段事件，明確指出需要的最小安全事件與另行授權範圍。

**產出：** 失敗階段結論或明確阻塞。

## 4. 完成條件（PASS）

- 五個分片均有紀錄與證據。
- 明確定位第一次失敗發生的階段；若缺乏證據，則列出無法定位的必要欄位及其來源／權限限制，狀態應為 BLOCKED，不以假設定根因。
- 能解釋第二次同目標重送為何成功，並比較增加／減少天數的 daysData 差異。
- 區分 Metadata CAS、Save RPC、readback、Pending 收斂及 UI sync 的不同成功／失敗狀態。
- 不使用無關 Route trace、已關閉歷史 Save RPC 或 T0–T8 代替本問題證據。
- 不新增埋點、不修改程式或資料庫，不超出唯讀授權。

## 5. 執行紀錄

| 分片 | 狀態 | 實際檢查／證據 | 結果／未完成 |
|---|---|---|---|
| T-01-A | NOT STARTED | — | — |
| T-01-B | NOT STARTED | — | — |
| T-01-C | NOT STARTED | — | — |
| T-01-D | NOT STARTED | — | — |
| T-01-E | NOT STARTED | — | — |

## 6. 下一步

由 T-01-A 開始；T-01 未 PASS 前，不得開始 T-02。
