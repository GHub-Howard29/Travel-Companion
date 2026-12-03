# W-02 — Weather 即時顯示證據缺口與最小補證方案

- **主線：** W（Weather）
- **狀態：** **PASS（2026-12-03）**；W-01 已 PASS，W-02-A～D 已完成。歷史未重現症狀保留為非阻塞未知；若再次發生，依本文件既有診斷與最小判讀方案處理。
- **前置：** W-01 PASS。
- **目的：** 僅處理 W-01 已明確識別、且無法由既有證據補足的最小證據缺口；不重新執行 W-01 已完成的分析。
- **獨立性／等待：** 必須等待 W-01 PASS；不得由 S／M 的發現直接開啟本文件。
- **跨線配合：** 若缺口涉及 Workspace hydration 觸發，只引用 S 線已建立的 caller 索引；不得要求 S 重做 Weather 本身證據。

## 最高執行準則（Highest Governing Principle）

> 不要再為了追查已經無法重現的歷史症狀而無限循環，而是確認究竟還缺哪一段證據、如何以最小成本取得，以及取得後能否真正區分原因。

此準則優先約束 W-02 全部工作分片、調查方法及完成判定：

1. 不得將重現已無法重現的歷史症狀，設為唯一或無限期的結案門檻。
2. 先盤點 W-01 已有的 log、trace、source、cache 與驗收證據；只辨識仍未被證明的具體因果邊界。
3. 每個缺口只設計取得足以區分候選原因的最小證據，不得為了「可能有幫助」而擴大觀測、重跑已完成分析或新增診斷工作。
4. 必須說明預期觀測結果如何區分候選原因；若無法區分，該觀測不算有效補證方案。
5. 既有證據足以回答的項目不得重做；歷史症狀無法重現但不影響目前功能驗收的未知，應明確保留為歷史未知，不得藉此無限阻塞 W-02。
6. 任何需要新增埋點、正式設定、部署或資料庫操作的項目，仍須另行授權；本準則不構成這些操作的授權。

## 固定分片

### W-02-A — W-01 缺口核對
逐項引用 W-01 的 BLOCKED／未知項，確認缺口未被既有 log、trace、source 或 cache 證據覆蓋。

### W-02-B — 最小觀測欄位設計
只為每個未解因果邊界定義必要事件、關聯 ID、時間及安全欄位；禁止記錄 Trip／Card／Place 原文、座標、Email、token、Authorization 或 provider 原始 body。

### W-02-C — 證據取得方式與權限界線
列出可用的既有診斷、人工操作、合法 log 來源；如需埋點、正式設定、部署或資料庫操作，明確列為另行授權項，不執行。

### W-02-D — 證據充分性驗收
定義取得何種觀察結果才可區分候選分支，並記錄 W-01 哪些未知得以解決。

## 完成條件（PASS）

所有 W-01 阻塞項都有最小、可驗證且符合安全邊界的補證方式；若必須另行授權，列出精確授權項與預期證據。不得自行執行未獲授權的觀測／修改。

## 執行紀錄（2026-12-03）

| 分片 | 狀態 | 證據／結果 |
|---|---|---|
| W-02-A | PASS | 已核對 W-01 最新首頁、索引及 2026-12-03 Edge v23 回歸紀錄。Save／Edge read race、單次 retry、cache hit、LocalStorage／State／DOM 最終顯示、同地點不同時間獨立 target 均有直接證據，不需重做。 |
| W-02-B | PASS | 已定義只在同類故障再次發生時使用的最小證據集合：單卡 Save 起訖、target／effect／generation 關聯、每次 POST 的 edgeRequestId、Edge validation／cache／Provider／release／readback／summary 結果、LocalStorage write、State commit、DOM visibility 與 Trip lifecycle 時序；只用 opaque refs、安全 enum、布林值及 UTC 時間。 |
| W-02-C | PASS | 優先使用既有前端 DEBUG JSON、正式 Edge function_logs／Gateway edge_logs 及必要的唯讀 DB snapshot。操作只限一張新卡；靜置 5 秒，若仍未顯示才做一次 Trip A→B→A。無須新增正式設定、部署、DB 寫入或使用者手工跨系統 join。 |
| W-02-D | PASS | 已定義可區分的判讀分支與停止條件，詳見下方「最小證據判讀與授權界線」。現有 W-01 可驗收項目均有證據；未重現的歷史症狀及未直接重播的舊 R2 失敗分支列為非阻塞歷史未知。 |

## 最小證據判讀與授權界線

### 現有證據已回答的問題
1. **新卡保存競態：** 2026-12-03 Edge v23 首次 GET Trip 早於 Save RPC 完成；同一舊 snapshot 找不到新卡而回 card_missing。Save 完成後一次既有 retry 重新 GET，validation accepted 並命中 DB interval cache。這一分支已確認，不需再補證。
2. **最終顯示鏈：** 三筆新卡最終均有 fresh result、LocalStorage write、React State commit 及 DOM visible 證據；第二筆首次 miss、retry 後成功，不能誤記成首次 request 即成功。
3. **同地點不同時間：** 兩張卡具有不同 targetRef／providerGroupRef，證明 interval target 未被錯誤合併。
4. **座標容差修正：** 一 ULP 差異、超出容差及非有限值的回歸測試已通過；修正已部署至 Weather Edge v23。三筆新卡案例的首次 card_missing 發生在座標／cache 判斷之前，因此該案例不是座標容差修正的直接回歸證據。

### 尚未證明、但不阻塞的歷史未知
- 2026-12-01 原始持續性症狀未在 2026-12-03 新卡驗收中重現；不得把它當作無限期重現門檻。
- 舊 R2 曾出現 Provider HTTP 200 後回 unavailable；資料庫 row 在同一時間窗成功寫入，嚴格浮點相等比較是高可信根因候選，已修正並部署 v23，但未以完全相同的故障分支完成部署後重播。
- 部分 DEBUG export 的 integrityStatus=incomplete／rejectedFieldCount 不等於必要 Weather 證據全部缺失；不得為了追查總數而擴大欄位盤點。只要本次判讀所需的逐 target／Edge／State／DOM 證據存在，即可使用該證據並明確保留其餘完整性限制。

### 若同類故障再次發生：最小操作與判讀
1. 使用既有測試 Trip 與現有診斷能力，只新增一張 showWeather=true 卡並保存，其他編輯暫停；靜置 5 秒。
2. 若天氣仍未顯示，只做一次 Trip A→B→A，隨即停止操作並匯出既有 DEBUG JSON。不要為了製造更多事件新增其他卡片或反覆切換。
3. 工程端以 opaque targetRef／cardRef／tripRef、correlationId／edgeRequestId 及時間，對照既有 Edge logs；必要時只讀取該 target 的 DB cache row。不得記錄 Trip／Card／Place 原文、座標、Email、token、Authorization 或 provider 原始 body。
4. 依每張卡第一個未通過的階段判讀：
   - Edge GET／validation 早於 Save 完成且回 card_missing：Save／Edge snapshot race。
   - Validation accepted，Provider request 失敗：Provider 分支。
   - Provider HTTP 200 但 Edge unavailable：再以既有 cache row／release／readback／summary 結果區分資料寫入與後續判讀；不得由 HTTP 200 推定 cache 已可用。
   - Edge 回傳 fresh，但前端沒有對應 target result：response mapping／Effect generation／stale response。
   - target result 存在但 LocalStorage write 失敗：前端 cache 寫入。
   - cache write 成功但 State 未 commit：React State。
   - State 已 commit 但 DOM 不 visible：selector／render／DOM。
   - 只有 remount 後才恢復：比較 remount 前後第一個改變的 cache／Effect／request／State 階段；若本次操作仍未重現，保留歷史未知並停止。
5. 若既有 Edge logs 未提供足以區分 Provider 成功後的 lease release、DB readback 與 summary 分支，才提出**單一、最小的 Edge 安全診斷欄位補強**（release outcome、readback row usable 布林值、summary success／safe error code，並沿用既有 opaque refs）；該項需另行取得程式修改及正式部署授權。不得預先實作或擴大成新的診斷架構。

**權限界線：** 本次 W-02 僅完成既有證據核對及補證方案設計；沒有新增埋點、修改程式／測試、改正式設定、寫入資料庫或部署。未來若需上述動作，須另行授權。

**完成判定：** W-01 所有會影響目前功能驗收的項目均已有直接證據；剩餘未知均已明確界定為歷史非阻塞項，且有在症狀重現時可執行、可區分原因的最小證據取得方案。W-02 PASS；Weather 主線本輪調查計畫可進入 W-03。