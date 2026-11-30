# ADR-005-S1：PWA 接管執行過程記錄 — 階段紀錄

- **所屬 ADR：** [ADR-005：PWA 接管執行過程記錄及後續改善判定](ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md)
- **狀態：** S1 EXIT PASS（2026-11-30；唯讀原始碼／建置產物核對完成；未做動態 Worker 測試）
- **建立日期：** 2026-11-30
- **完成日期：** 2026-11-30
- **目前 Step：** S1 — 唯讀確認接管實際機制（完成）
- **唯一 Next Step：** 進入 S2 前，先依本階段可測性結論選定最小 page-side 動態測試與真實瀏覽器 Service Worker integration 驗證入口；不得把 mock／source assertions 當成 Worker 實際收訊證據。S2 不得修改產品程式或新增埋點，除非另有明確授權。
- **範圍限制：** 本階段未修改程式、不增設 ACK／message contract、不改 timeout／reload／skipWaiting 政策；本次僅更新階段文件與決策索引。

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

**當時狀態：** PENDING（建立階段入口時尚未執行 S1；以上僅為既有交接證據摘要）。後續 S1 執行結果見本文件「因果鏈及可觀測性結果」與「階段完成紀錄」。

**當時待查項目（已由後續 S1 核對）：**
1. 唯讀核對實際 Worker 生成及 Workbox／message handler 接線。
2. 對每個因果節點標記資料來源、可觀測性與測試方式。
3. 確認目前工具對真實瀏覽器 SW integration 的可行性；不將 mock 誤作真實 lifecycle 證據。

**當時下一步：** 執行 S1 唯讀呼叫鏈與測試可行性盤點；此項已於 2026-11-30 完成，結果見後續 S1 紀錄。

## 因果鏈及可觀測性結果

| 因果節點 | S1 狀態 | 實際來源／證據 | 直接可證明事項與限制 |
|---|---|---|---|
| 頁面端發送接管訊息 | 已確認（呼叫端） | `src/hooks/useAppUpdate.ts`：waiting 分支記錄 `skip-waiting-requested`，呼叫 `updateServiceWorker(false)`；`registerSW()` 由 `onRegisteredSW` 保存回傳的 registration。 | 可證明頁面程式執行到呼叫 Workbox 更新函式；不能單靠 `skip-waiting-call-resolved` 證明 message 已送達或 Worker 已處理。 |
| Worker 收到訊息 | 目前不可直接觀測 | 目前生成產物 `dist/sw.js` 存在 `message` listener；只處理 `data.type === "SKIP_WAITING"`。 | listener 存在不代表特定一次訊息已被送達／處理。既有 trace 沒有 Worker 端 message-received 事件。 |
| Worker 執行 `skipWaiting()` | 程式路徑已確認；特定執行結果未確認 | `dist/sw.js` handler 在符合訊息條件時呼叫 `self.skipWaiting()`。 | 沒有 Worker 端 invoked／Promise fulfilled／rejected 的持久化直接證據；頁面端 Promise resolve 不等同其結果。 |
| registration／Worker lifecycle | 頁面觀測已確認 | `useAppUpdate.ts` 讀取 `installing`／`waiting`／`active` 的 state、scriptURL；監聽 `updatefound`、installing／expected worker `statechange`。 | 可記錄頁面可見的 registration snapshot 及特定監聽事件；第一次 handoff timeout 後至手動恢復前的 waiting 變化，在既有 trace 中缺少中間事件。 |
| `controllerchange`／controller 身分 | 頁面觀測已確認 | `waitForServiceWorkerHandoff()` 監聽 `navigator.serviceWorker` 的 `controllerchange`，記錄 controller state／scriptURL／是否預期 Worker；成功條件同時要求 controller 與 registration.active 指向 expected Worker 且 state 為 activated。 | event 未出現只能表示目前紀錄未觀察到，不足以推論瀏覽器從未發生任何 lifecycle 變化。 |
| timeout／recovery snapshot | 已確認 | `HANDOFF_TIMEOUT_MS = 15000`；`waitForUpdateWorkerReady()` 預設 30000 ms；`recordWorkerSnapshot()` 保存 installing／waiting／active／controller／expectedWorker 快照；診斷最多保留 20 筆。 | timeout 時可保存當時頁面可讀的狀態；無法回補未被監聽的中間 lifecycle。手動 recovery 次數由 sessionStorage 限制一次。 |
| reload 前 marker 與 reload 後版本確認 | 已確認（成功／不符分支） | reload 前先寫 `UPDATE_RELOAD_ATTEMPT_KEY` 與 `PENDING_UPDATE_VERSION_KEY`，再 `window.location.reload()`；新 document 啟動 effect 執行 `confirmPendingUpdateForCurrentBundle()`。 | 版本相符時更新 seen version 並清除 pending／reload marker；版本不符時只 `console.warn` 並保留 marker，沒有持久化 mismatch event。 |
| 動態測試分層 | 已確認現況與缺口 | 既有 `verify-v3924-update-handoff`、`verify-v31011-pwa-reload-confirmation`、`verify:pwa-update-policy` 為 source assertions／helper policy 測試；`package.json` build 鏈包含這些驗證。Repository 搜尋未找到 Playwright／Puppeteer 或 SW integration 測試入口。 | 現有測試無法證明真實 Worker message delivery／handler 執行／瀏覽器 lifecycle；Android standalone 需實機驗收，不可由 desktop 或 mock 代替。 |

## 關鍵既有實機證據（引用，不重跑）

來源：`docs/decisions/active/ADR-002-2026-11-30-route-flicker-diagnostics.md` §10，V3.11.12 Android standalone trace（UTC 04:09–04:10）。

- 新 Worker 由 installing 進入 installed／waiting；呼叫端記錄 `skip-waiting-requested` 後 8 ms 出現 `skip-waiting-call-resolved`。
- 15 秒後新 Worker 仍 waiting／installed，舊 Worker 仍 active／controller；沒有取得 expected-worker statechange 或 controllerchange 記錄。
- 手動恢復時 waiting／installing 已為 null；第二次 update 後 30 秒未觀察到 waiting Worker，進入 worker-ready timeout。
- trace 沒有 Worker message-received／skipWaiting invoked／fulfilled-or-rejected，也沒有第一次 timeout 到第二次 update-start 間的完整狀態變化。
- 因此根因仍未確認：無法區分訊息未送達／未處理，或 Worker 收到訊息後啟用失敗；不得從 `skip-waiting-call-resolved` 推定其中任何一項。

## S1 結論與最小測試策略

1. **頁面端控制流程：** 可由既有 page-side／helper 測試覆蓋 timeout、recovery、marker 時序與條件分支；既有 source assertions 已覆蓋部分靜態政策，但不是動態事件證據。
2. **真實瀏覽器 Service Worker integration：** 目前 repository 沒有既成測試入口。要直接證明 message dispatch、Worker handler 與 registration/controller lifecycle，需要可註冊本機 SW 的真實瀏覽器測試環境；不得以 mock 替代。此項屬 S2 可行性／最小策略，不在本 S1 建置或新增測試。
3. **Android standalone：** 仍需實機對照正式 PWA 更新、reload、重新啟動後的狀態；桌面瀏覽器 integration 不等同 Android standalone 驗收。
4. **既有可觀測性限制：** Worker 端未回報收訊或 `skipWaiting()` 結果；bundle mismatch 只有 console warning；診斷保留上限 20 筆，可能在事件較多時淘汰早期線索。此處只確認現況，不提出或實作修正。

**S1 Exit 判定：PASS。** 所有因果節點均已標示直接觀測、間接證據或不可直接觀測；未確認根因及測試層級限制已明確列出。S1 不包含動態重現、程式修改或新增埋點。

## 階段完成紀錄

### 2026-11-30 — S1 唯讀機制核對

**執行範圍：** `src/hooks/useAppUpdate.ts`、`vite.config.ts`、目前 `dist/sw.js`／Workbox bundle、既有 PWA verifier、ADR-002 §10 Android standalone trace、`package.json` 測試入口；僅讀取。

**檢查結果：** S1 EXIT PASS。頁面端接管呼叫、timeout／controller 判定、marker 時序、生成 Worker message handler 與 clientsClaim 已核對；Worker 實際收訊及 skipWaiting 執行結果仍無直接證據。現有自動化不包含真實 SW integration；Android standalone 仍須實機證明。

**未完成／不屬 S1：** 真實瀏覽器 SW integration 可行性及 page-side 最小動態驗證安排，留待 S2；Worker 端收訊／skipWaiting 直接證據是否需補足，必須先經 S2／S3 證據評估，不授權本次新增埋點。

**唯一下一步：** S2 先評估並確定最小 page-side 動態測試及真實瀏覽器 Service Worker integration 的可行性與邊界；未取得使用者對程式修改或新增診斷埋點的明確授權前，只能進行不修改產品程式的測試設計／隔離驗證。
