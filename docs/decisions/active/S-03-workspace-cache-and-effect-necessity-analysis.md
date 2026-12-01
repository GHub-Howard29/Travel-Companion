# S-03 — Workspace Cache／Effect 重複讀取必要性分析

- **主線：** S
- **狀態：** PLANNED（不得提前執行）
- **前置：** S-02 PASS。
- **獨立性／等待：** 必須等待 S-02 PASS；若需判斷 Weather／Route 對照，引用 W-01／M-01 已完成的結果，不重開其領域調查。
- **跨線配合：** 本文件只分析 Workspace cache／Effect 對 Workspace hydration 與 API／RPC 的影響；Weather／Route cache 與 target validity 不屬本文件範圍。

## 1. 調查目的與固定範圍

只針對 S-02 已列出的 Workspace 呼叫，判定 cache hit 是否仍引發網路讀取、Effect 重新執行是否造成不必要 hydration、哪些讀取屬必要刷新；不提出或實作未授權的優化。Weather／Route 對照只引用 W-01／M-01 結果，不重查其 domain cache。

## 2. 固定分片與順序

- S-03-A：核對 LocalStorage/cache 命中與 Workspace API／RPC 行為；S-03-B：核對 Workspace Effect dependency／cleanup／state 更新關係；S-03-C：分類必要 refresh、重複 hydration、in-flight 合併或未知；S-03-D：對照既有 N×N 已知證據與 44 輪觸發來源。若需 Weather／Route 對照，只引用 W-01／M-01 結果。

## 3. 完成條件（PASS）

每個重複讀取判定有可追溯觸發及證據；cache hit 不被誤當成完全沒有 API；未知清楚標示。

## 4. 範圍控制

- 本文件只處理本文件標題及目的明確界定的工作，不因調查中看到其他相關問題就擴張。
- 若遇到足以改變原定分片的重大新事實，先記錄 BLOCKED 與證據，停止該分片；取得使用者核准後才可修訂計畫。
- 不重做先前文件已 PASS 且未因版本／環境／資料變化而失效的檢查。
- 不修改程式、測試、DB、Secrets、Edge Function、部署或 Git；需要時另行取得明確授權。

## 5. 執行紀錄

| 分片 | 狀態 | 實際檢查／證據 | 結果／未完成 |
|---|---|---|---|
| S-03-A | NOT STARTED | — | — |
| S-03-B | NOT STARTED | — | — |
| S-03-C | NOT STARTED | — | — |
| S-03-D | NOT STARTED | — | — |

## 6. 下一步

S-02 PASS 後開始；S-03 PASS 後才可開始 S-04。
