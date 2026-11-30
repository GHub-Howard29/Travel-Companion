# ADR-005-S3：跨 reload 診斷保存充分性評估 — 階段紀錄

- **所屬 ADR：** [ADR-005：PWA 接管執行過程記錄及後續改善判定](ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md)
- **狀態：** S3 EXIT PASS（2026-11-30；S4 已核准改善方案）
- **日期：** 2026-11-30
- **範圍：** 只評估既有 localStorage／sessionStorage、pending marker、reload marker、診斷事件及匯出內容；本階段未修改程式、測試程式、資料庫或儲存架構。
- **階段結果：** S3 最小改善候選已由 Product Owner 於 S4 核准，詳見 [ADR-005-S4](ADR-005-S4-diagnostic-export-and-admin-access-approval.md)。
- **唯一 Next Step：** S5 — 依 S4 核准範圍實作 A+B、固定版本資訊匯出入口及管理者權限。

## 評估問題與結論

**結論：現有 localStorage 足以承擔跨 reload marker 與本機診斷保存，不需要新增 IndexedDB、遠端資料表、RPC、同步服務或全域 UpdateSession ID；但目前新 document 的 bundle match／mismatch 結果沒有明確寫入診斷事件，診斷匯出也未包含實際 marker 狀態。建議只補足這兩個可追溯性缺口。**

## 現有資料保存機制

| 資料 | 目前位置／格式 | 實際用途與行為 |
|---|---|---|
| Pending target version | localStorage：`travel_companion_pending_update_version` | handoff 前寫入 target；新版 bundle match 後清除；mismatch／timeout 保留 |
| Reload attempt version | localStorage：`travel_companion_update_reload_attempt` | reload 前寫入 target；同 target 再次自動 reload 時防止循環；成功確認後清除 |
| Update diagnostics | localStorage：`travel_companion_update_diagnostics` | timestamp、event、details；最多保留最近 20 筆 |
| Manual recovery count | sessionStorage：`travel_companion_manual_recovery_attempt` | 限制同一頁面 session 僅執行一次手動恢復；bundle match 後清除 |

## 已取得的充分性證據

1. **跨 document 持久性：** A bundle 3.11.13 寫入 target 3.11.14 後 reload，marker 在新 document 可讀取；bundle mismatch 時 marker 保留，切換至 B bundle 3.11.14 後再 reload，match 確認成功並清除 marker。
2. **診斷事件跨 reload：** 實際 App 更新流程 reload 至 B 後，前一 document 寫入的 update／Worker lifecycle／handoff 診斷事件仍可由新 document 讀取。
3. **失敗及 recovery 保存：** no-op Worker fixture 的第一次 handoff timeout、一次 manual recovery 及第二次 timeout，共留下 19 筆診斷事件；active／waiting／controller／expectedWorker snapshot、target version 與事件時間均可判讀。
4. **防重複狀態：** sessionStorage recovery count 設為 1 後，第二次 recovery 被阻止；未產生第三次 update attempt。這證明同一頁面 session 內的限制有效，但不代表 Android standalone 結束程序後仍保留，該項留待 S5 實機驗收。
5. **容量：** 目前 20 筆上限可容納本次觀察到的一次 handoff timeout 加一次 manual recovery（19 筆）；目前沒有實際證據顯示一般單次失敗／恢復流程會超出上限。保留 bounded log，不因推測任意擴大。

## 已確認的診斷缺口

1. `confirmPendingUpdateForCurrentBundle()` 在 target mismatch 時目前只寫 `console.warn` 並保留 marker，沒有將「新 document 已載入，但 bundle version 不符」寫入 localStorage 診斷事件。
2. bundle match 時會更新 seen version 並清除 pending／reload marker，但也沒有明確的 bundle-confirmed event。成功只能從 seen version 變更及 marker 清除間接確認。
3. `copyUpdateDiagnostics()` 目前輸出 currentVersion、latestMetadata.version 與 diagnostics，沒有直接包含 pending target marker、reload-attempt marker 及 session recovery count。若 metadata 後續變動或診斷事件寫入失敗，匯出內容可能無法完整呈現當下 marker 狀態。
4. `skip-waiting-call-resolved` 不代表 Worker 收訊或執行成功；沒有 ACK 時仍無法直接區分 Worker 未收到訊息與收到後未執行。此限制不能靠更換儲存後端解決，也不建議在本階段新增 ACK／message contract。

## 最小改善候選（僅提案，未授權實作）

1. 沿用既有 localStorage，不新增資料庫、IndexedDB、遠端紀錄或全域 session ID。
2. 在 `confirmPendingUpdateForCurrentBundle()`：
   - target match 時，先記錄 `reload-bundle-confirmed`，內容至少包含 currentVersion、pendingTargetVersion、reloadAttemptVersion，再依既有順序更新 seen version、清除 pending／reload marker 與 recovery marker。
   - target mismatch 時，記錄 `reload-bundle-mismatch`，內容至少包含 currentVersion、pendingTargetVersion、reloadAttemptVersion；保留現有 marker，不改變既有失敗語意。
3. 在 `copyUpdateDiagnostics()` 匯出中加入當下 pending target、reload-attempt target 及 session recovery count，讓診斷包同時包含事件序列與 marker 快照。
4. 暫時維持 20 筆 bounded diagnostics、現有 marker key、reload owner、skipWaiting 次數、timeout、recovery 次數及清除條件；沒有證據支持新增儲存層或改變既有政策。
5. Android standalone 的 sessionStorage 跨程序生命週期仍未知，不在桌面證據不足時改成 localStorage；列入 S5 實機驗收。

## S3 Exit 判定

- 現有 localStorage／sessionStorage 已證明可支援目前跨 reload marker、有限診斷事件及同 session recovery guard。
- 不需要更換儲存架構。
- 存在可具體定位的 bundle match／mismatch 事件缺口及診斷匯出 marker 缺口；提出上述最小改善候選。
- **S3 EXIT PASS：已形成「沿用現有儲存、提出最小診斷改善」的證據化判定。**
- **後續狀態：** S4 已於 2026-11-30 完成核准；實作授權與範圍記錄於 [ADR-005-S4](ADR-005-S4-diagnostic-export-and-admin-access-approval.md)。
- **下一階段：** S5 實作與自動化驗證。
