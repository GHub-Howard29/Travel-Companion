# S-02 — Workspace 呼叫觸發鏈與頻率矩陣

- **主線：** S
- **狀態：** PLANNED（不得提前執行）
- **前置：** S-01 PASS；若矩陣涉及 Weather／Route request 分類，另須 W-01／M-01 PASS，或明確標示尚未納入的項目。
- **獨立性／等待：** S-01 完成後才可開始；Weather／Route 交叉欄位等待 W-01／M-01 結果，不阻擋先整理 Trips／Participant Map／Other Info。
- **跨線配合：** Weather target／Edge 明細只引用 W-01；Route target／Edge 明細只引用 M-01；本文件只整理 Workspace caller／頻率及跨線時間關聯，不重算領域 request。
- **共用證據所有權：** Gateway／PostgREST 聚合統計由 S-02 統一計算；W／M 文件引用其結果，不另外查相同時間窗的 Gateway／PostgREST 數據。

## 1. 調查目的與固定範圍

只將 S-01 已定位的 Workspace caller 與可用 logs 轉成可核對的入口／頻率矩陣；不重跑已確認的 N×N 舊歷史、不做壓力測試。Weather／Route 明細只引用 W-01／M-01 結果，避免跨線重複統計。

## 2. 固定分片與順序

- S-02-A：列出 Trips full-list caller 與入口；S-02-B：列出 Participant Map RPC caller／頻率；S-02-C：列出 Other Info caller／頻率；S-02-D：引用 W-01／M-01 已完成的 Weather／Route caller 與 request 摘要，僅做與 Workspace hydration 的時間／觸發關聯；若 W-01／M-01 尚未 PASS，該分片維持 WAITING，不得自行補做 Weather／Route 領域調查；S-02-E：標示每項證據的時間窗、環境與統計口徑。

## 3. 完成條件（PASS）

每個請求類別可追至 caller、trigger、時間窗及請求數；區分 API/RPC/DB query/connection；無證據的欄位不得估算。

## 4. 範圍控制

- 本文件只處理本文件標題及目的明確界定的工作，不因調查中看到其他相關問題就擴張。
- 若遇到足以改變原定分片的重大新事實，先記錄 BLOCKED 與證據，停止該分片；取得使用者核准後才可修訂計畫。
- 不重做先前文件已 PASS 且未因版本／環境／資料變化而失效的檢查。
- 不修改程式、測試、DB、Secrets、Edge Function、部署或 Git；需要時另行取得明確授權。

## 5. 執行紀錄

| 分片 | 狀態 | 實際檢查／證據 | 結果／未完成 |
|---|---|---|---|
| S-02-A | NOT STARTED | — | — |
| S-02-B | NOT STARTED | — | — |
| S-02-C | NOT STARTED | — | — |
| S-02-D | WAITING（W-01／M-01 PASS） | — | — |
| S-02-E | NOT STARTED | — | — |

## 6. 下一步

S-01 PASS 後開始；S-02 PASS 後才可開始 S-03。
