# BUG 2 Pending Save／Lease Release 競態補充證據（2026-11-28）

## 本次結果
- 本機 loopback Supabase 中，使用隔離 fixture Auth user A 與私有 synthetic Trip。
- 透過真實 Supabase Auth session 執行 Claim → Release → Save RPC，三者使用相同的 trip_id 與 client_id。
- Claim 成功；Release 完成後才送出 Save RPC。
- Save 被拒絕：HTTP/Postgres 權限錯誤 SQLSTATE `42501`，訊息 `ADR001_EDIT_LEASE_REQUIRED`。
- 後置 SQL 唯讀查核：Lease row = 0；Trip itinerary version 維持 1；兩張合成卡片標題與內容未變。
- 結論：**RPC 層成功重現「Lease 已 Release，延遲 Save 到達時遭 ADR001_EDIT_LEASE_REQUIRED」**。這證實正式 log 錯誤碼可由預期的 Lease 時序產生，但尚未證明正式三筆事件逐筆對應同一 Trip/client。

## 源碼交叉證據
- `src/hooks/useTripWorkspace.ts`：Pending auto-sync effect 會呼叫 `saveItineraryTripDetail()`；Save 開始時只計算一次 `ownsExistingLease`，沿用 managed/local Lease 後跨越版本讀取、Trip 讀取及 reconciliation awaits，Save RPC 前沒有重新 claim／renew／確認 Lease 仍有效。
- Hook 內已有 `waitForPendingItinerarySaves()`，目前只在 App logout flow 使用。
- `src/components/ItineraryPage.tsx`：
  - `closeManageMode()` 僅檢查一般 UI saving flags；背景 Pending save 不設定這些 flags。
  - `cleanupManagementSession()` 會進入 `releaseManagedTripLease()`，未等待 Pending save。
  - managed Trip unmount cleanup（約 1038–1047 行）會停止 heartbeat、清除 managed 標記並 fire-and-forget Release RPC，未等待 Pending save。
  - Heartbeat Renew 回傳 false／錯誤時也會清除 managed 標記、停止 heartbeat 並關閉管理 UI，未等待 Pending save。
- `ITINERARY_EDIT_CLIENT_ID` 同時用於 Claim／Renew／Release 與 Save RPC；本次確認 client id 不變，差異在 Lease row 已被先行釋放。

## React Hook 動態測試（2026-11-28）
- 使用 ReactDOM 在獨立 Chrome profile 掛載真實 `useTripWorkspace` Hook；透過本機 Supabase Auth 登入隔離 fixture user，使用真實 Claim／Release／Version／Save RPC。Pending 狀態透過正式 storage contract 建立，再由 Hook 的 Pending auto-sync effect 自動觸發；沒有直接呼叫 `saveItineraryTripDetail()` 代替 effect。
- **Scenario 1（重現競態）：** 在 `tc_read_itinerary_version` await 設閘門；確認 Lease 已 Claim，先執行與管理 cleanup 相同的 managed flag clear + Release RPC，再放行版本讀取。後續 Save RPC 實際回傳 HTTP 403、SQLSTATE `42501`、`ADR001_EDIT_LEASE_REQUIRED`；Pending state 保留，雲端 itinerary version 維持 1。
- **Scenario 2（等待後釋放）：** 重新 Claim Lease，Pending effect 再次自動觸發；`waitForPendingItinerarySaves()` 在 Save 被閘門暫停期間保持 pending。放行後 Save HTTP 200、`saved=true`、sync state 轉為 `synced`、雲端 version 升至 2；wait 完成後才 Release，未發生 Lease gate error。
- **結論：** 已由真實 React Hook + 本機 Supabase Auth／Lease／Save RPC 動態確認「背景 Pending Save 沿用 managed Lease → cleanup 先 Release → Save 後到」可在現行程式路徑重現；等待 API 能避免該時序。這比先前 RPC-only reproduction 更進一步。
- **限制：** 測試沒有掛載完整 `ItineraryPage` 並實際點擊退出／觸發 React unmount；它在 Hook 層執行了與該元件 cleanup 相同的 managed marker clear + 真實 Release RPC。實際 UI cleanup 不等待 Pending Save 的結論仍由 `ItineraryPage.tsx` source path 交叉確認。因此可確認 Hook／Lease 競態機制，但不宣稱已完成 UI 事件端到端驗收。
- 沒有修改產品程式、正式資料庫、migration、RLS 或部署；隔離 Vite、Chrome profile、runner 與憑證均已停止／刪除。

## 本機 fixture 清理例外
- 本輪 fixture Auth user、對應 `admin_users` role 已刪除；Lease row = 0。獨立 Chrome profile、Vite server、測試腳本及 fixture credentials 已清除。
- 本輪 synthetic Trip：`bug2-hook-0e36d7df-7571-4a7e-801b-5d825e22df15`，為 private Trip，第二輪成功保存後 itinerary version = 2。清理前發現有一筆非本輪 fixture user 所有的私人 checklist 關聯，因此保留 Trip 與 version，避免把別人的清單變成孤兒。
- 該關聯資料：checklist `ad0db6cb-afe2-4d25-aac9-b710e7c8787b`，title `私人確認清單`，建立時間 2026-11-28 09:48:10 UTC，owner／creator 均為既有 `weather-rc-test` 測試身分，`checklist_items` = 0。不是本輪 fixture user 所有，未刪除或改寫。
- 該 checklist 在測試期間出現，但目前沒有證據能把它的建立歸因到 Hook runner；因此只記錄時間關聯，不將其列為 BUG 2 因果證據。
- 先前 RPC-only fixture cleanup 的另一筆既有 checklist `98720dc0-2393-46c6-8191-4ba1ab282c01` 仍保留且未觸碰；其 cleanup digest guard 曾阻止恢復 sync clock。這筆與本輪新關聯 checklist 是不同資料列。

## 結論與下一步
1. **本機 Hook 級競態已重現；正式三筆 Release → Save 403 仍缺 Trip／client／page identity，不能宣稱已逐筆確認正式因果。**
2. 下一步若要進入修正，需由使用者明確授權；最小修正方向是讓管理模式退出／cleanup 與 unmount 在 Release 前等待 in-flight Pending Save，並以本次受控時序測試作回歸。未獲授權前不修改產品程式。
3. 不擴大正式日誌時間窗；Realtime invalid-filter、workspace N×N、Weather、Route caller 仍保持獨立調查項目。
