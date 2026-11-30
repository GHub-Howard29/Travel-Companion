# ADR-005-S1：PWA 接管執行過程記錄 — 階段紀錄

- **所屬 ADR：** [ADR-005：PWA 接管執行過程記錄及後續改善判定](ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md)
- **狀態：** PENDING
- **建立日期：** 2026-11-30
- **目前 Step：** S1 — 唯讀確認接管實際機制
- **唯一 Next Step：** 以唯讀方式核對目前頁面端更新呼叫、Vite／Workbox 生成的實際 Worker、message handler 與 lifecycle 事件來源，建立觀測來源及可測性清單。
- **範圍限制：** 本階段不修改程式、不增設 ACK／message contract、不改 timeout／reload／skipWaiting 政策。

## 階段目標與 Exit

完成接管因果鏈清單，逐項標示直接證據、間接推論、未確認及不可直接觀測部分；並提出最小的 page-side、真實瀏覽器 SW integration 與 Android standalone 驗證策略。

## 執行紀錄

### 2026-11-30 — 建立階段入口

**工作範圍：** 建立 ADR-005 計畫與階段追蹤文件。

**既有證據摘要（沿用已存在紀錄，尚未在本階段重新驗證）：**
- 新 Worker 曾進入 installed／waiting。
- 呼叫端 `skip-waiting-call-resolved` 不足以證明 Worker 已接收訊息或完成 `skipWaiting()`。
- 曾發生 handoff 15 秒 timeout，以及手動恢復後 worker-ready 30 秒 timeout。
- 現有診斷使用 localStorage 與 pending target version／reload marker 跨 reload 關聯；bundle mismatch 目前僅記 console warning。
- 既有專責驗證腳本不能單獨證明真實瀏覽器訊息派送與 Android standalone Worker lifecycle。

**狀態：** PENDING（階段尚未執行；以上僅為既有交接證據摘要）。

**未完成項：**
1. 唯讀核對實際 Worker 生成及 Workbox／message handler 接線。
2. 對每個因果節點標記資料來源、可觀測性與測試方式。
3. 確認目前工具對真實瀏覽器 SW integration 的可行性；不將 mock 誤作真實 lifecycle 證據。

**下一步：** 執行 S1 唯讀呼叫鏈與測試可行性盤點。完成後更新本階段紀錄及決策總索引。

## 證據與結果

| 項目 | 狀態 | 證據／說明 |
|---|---|---|
| 頁面端發送接管訊息 | PENDING | 待 S1 核對實際呼叫點及事件記錄 |
| Worker 收到訊息 | PENDING | 需確認既有 Workbox handler 是否有可觀測證據；不可假定 |
| Worker 執行 skipWaiting | PENDING | 待確認實際 handler、呼叫及結果可觀測性 |
| registration／Worker lifecycle | PENDING | 待核對事件與狀態讀取來源 |
| controllerchange／controller 身分 | PENDING | 待核對監聽與判斷依據 |
| timeout／recovery snapshot | PENDING | 待核對目前狀態讀取及保存位置 |
| reload 前 marker 與 reload 後版本確認 | PENDING | 待核對寫入順序、讀取、match／mismatch 與清除路徑 |
| 動態測試分層 | PENDING | 待確認 mock、真實瀏覽器及 Android 實機的可測性差異 |

## 階段完成紀錄

尚未完成。未有本階段測試或程式變更；本文件不宣稱根因已確認。
