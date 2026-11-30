# Travel-Companion 決策總索引

本文件是持續有效工程決策與工作進度的唯一總入口。開始相關工作時先讀本索引，再讀本次相關 ADR 主檔及依目前階段／工作需求選出的附屬文件；不得全量載入所有 ADR／階段附件。索引只維護狀態、階段、下一步、阻塞、載入條件及連結，詳細內容與證據留在各權威文件。

**跨對話續行：** 新對話／Agent 看到此索引列有 Accepted／進行中工作時，應依其下一步直接恢復並執行未完成工作，不得只做 startup status、要求手動交接 UUID、重複規劃或重跑已完成切片。執行規則及權限界線見根目錄 [AGENTS.md](../../AGENTS.md)「跨對話未完成工作自動續行」。每個切片即時保存階段紀錄並同步本索引，讓 repository 成為可接續的工作狀態來源。

## 有效決策與進度

| ID | 決策／工作 | 狀態 | 目前階段 | 下一步／阻塞 | 權威主檔 |
|---|---|---|---|---|---|
| [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) | 每日詳細行程與編輯旅程共用 Trip Lease 的互斥編輯協調 | Accepted（決策持續有效）／Implementation Completed（2026-11-24） | **原 S1／S2／S3／S4 均 Exit PASS；2026-11-24 核准新增範圍亦完成實作、自動化驗證及使用者人工 UI 驗收，Exit PASS。** | **已結案，無待辦。實作結案不代表 Accepted 決策退休；如需修改，須先核准 ADR 修訂。歷史階段紀錄由 ADR-001 主檔連結至 `history/`。** | [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) |
| [ADR-002](active/ADR-002-card-save-screen-flicker.md) | 移除已淘汰的每日行程 Preview／通知／同步衍生機制，並修復卡片保存／畫面穩定性與登入身份生命週期 | **Accepted（既有 S1／S2 Implementation Completed）；依使用者 2026-11-27 回報：BUG 6／7 已完成修正、BUG 1／4 目前觀察正常、BUG 2／3／5 仍待根因追查；BUG 編號狀態詳見新事件調查文件。BUG 3 keyed reservation 已隨 V3.11.8 部署；正式 log follow-up 進行中** | **V3.11.8 部署後正式 log 調查（UTC 10:20–10:30）：315 次 GET /trips（264 次同一 Chrome session 的 full-list GET、51 次其他 detail query），1,593 次 participant-map RPC；正式 DB 有 6 筆 Trip，264×6=1,584，與實際 RPC 數幾乎吻合。PostgREST Warp `Thread killed by timeout manager` 訊息 22 筆（依 upstream #4799 不能直接視為 API timeout；本窗 Gateway 無 5xx）；Realtime invalid-filter 10 筆；travel-route Edge 9 次 POST 全 200，但 cache／usage 只支持本窗 1 次成功 routeEstimate provider cache miss，其餘 8 次 action 未分類；Save 10 次 200、1 次 Lease gate 403。** | **BUG 2 Pending Save／Lease cleanup 最小修正已於 2026-11-28 完成實作與完整 build 驗證；2026-11-29 Weather cache 重複請求最小修正亦已實作並通過隔離動態測試、完整 production build；此修正不等同 43 次 Save RPC 已完成歸因或連線風暴已解決。**正式 logs 僅使用固定時間窗 A（2026-11-27 10:25:08 UTC，獨立對照）及 B（16:38–16:45 UTC，主要窗口），不得自行擴大查詢。本機真實 React Hook + Supabase Auth／Lease／Save RPC 動態重現 PASS：cleanup 先 Release 時 Save 403／42501；waitForPendingItinerarySaves() 等待後才 Release，Save 200。正式 Trip／client／page identity 仍缺，不能逐筆確認正式事件。已完成 helper-level rebase regression（非重疊欄位合併／同欄位 conflict，P0 PASS）。真實 React Hook + ItineraryPage synthetic integration harness 已重現 FAIL：Card B 已 commit／本機保存後 Weather callback 仍送 Card A；佇列形成 Card B → stale Card A（Weather off）→ Pending replay Card B（Weather on）三筆已 settle RPC，最終 Weather 關閉狀態遺失。證據與測試界線見新事件調查文件；產品修正已於 2026-11-29 核准；定案測試順序與驗收條件已記錄於新事件調查文件，最小修正已實作並通過本機回歸與完整 build；尚未 commit／push／deploy。正式 2026-11-28 窗口 43 次 Save RPC caller 歸因仍 OPEN，不重跑已完成 Weather cache 測試。Realtime invalid-filter、Route caller、workspace N×N 與 Other Info 資料問題均維持獨立，不併入本次因果判斷。詳細證據見新事件調查紀錄。** **連線風暴 T0–T8 已於 2026-11-29 在隔離 storm-test 完成。已觀察到 Weather POST 早於 cloud Save 約 1.35 秒，以及每次 Save 後 Trips GET 4／participant-map POST 4／Other Info GET 6 的固定 hydration 讀取放大；DB total 20–25、active 1–2，未重現正式 43 次 Save 或 DB connection storm。Realtime WebSocket 重連 18 次但無 handshake response，無 RateLimit。正式 43 次 Save caller 因果仍 OPEN；下一步只限一次 targeted caller／Weather eligibility 取證，不重跑 T0–T8，需先取得額外 UI Save 授權。證據見 tmp/connection-storm-observation-2026-11-29/。不改產品程式、不查 production、不 commit／push／deploy。** | [ADR-002](active/ADR-002-card-save-screen-flicker.md) |
| [ADR-003](active/ADR-003-weather-interval-forecast.md) | 行程卡片時間區段天氣預報（Interval V1） | **Accepted／Implementation Completed（V3.11.7 正式發布；2026-11-26）** | **A、B、C 全數 PASS（2026-11-26）。已驗證資料保護、APP → Edge → DB、時間修改／摘要重算、冷卻保護與自然恢復、Lease 收斂、Console／LocalStorage／UI 邊界；測試 Trip 已還原。Android standalone 更新接管於 2026-11-30 實機 FAIL，仍待根因確認與修正。** | **V3.11.7 已正式部署。正式登入 Session 天氣刷新與 Android standalone 實機更新接管仍為部署後回歸；本次 V3.11.12 trace 顯示新 Worker installed／waiting，SKIP_WAITING 後 handoff 15 秒 timeout，手動恢復後 30 秒 worker-ready timeout。詳見 [V3.11.12 更新接管失敗證據](active/ADR-002-2026-11-30-route-flicker-diagnostics.md) §10 與文件 112 §7.4。** | [ADR-003](active/ADR-003-weather-interval-forecast.md) |
| [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) | 交通資訊映射至自駕須知與雙頁獨立排序 | **Accepted（2026-11-27，已依 Product Owner 澄清管理邊界）；映射／雙排序使用者確認通過；原生卡片 CRUD 修正已實作** | **根因：isSpecialInfoPage 一刀切隱藏 CRUD，連原生卡片也被鎖住。現已按來源區分：原生自駕卡片可 CRUD，交通映射卡片唯讀。本機瀏覽器唯讀 UI 已確認新增入口、原生 CRUD 控制及映射卡片唯讀；未執行資料保存／刪除。** | **下一步：實際保存／編輯／刪除驗收、reload 與跨裝置讀回、實機 UI；已隨 V3.11.10 正式部署，但實際保存／reload／跨裝置與實機 UI 尚待補驗。V3.11.8 其他部署後待驗項目仍未結案。** | [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) |
| [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) | PWA 接管執行過程記錄及後續改善判定 | **Proposed（2026-11-30；計畫列管，不授權程式修改）** | **S1 EXIT PASS（2026-11-30）：已唯讀核對頁面呼叫、生成 Worker handler、lifecycle 觀測與測試缺口。** | **唯一下一步：S2 評估最小 page-side 動態測試及真實瀏覽器 Service Worker integration 可行性；程式修改／新增診斷埋點仍須另行明確授權。** | [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) |
| [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) | 卡片地點變更後重新估算相鄰路段 | **Accepted（2026-11-30；僅核准行為及實作方向，未授權程式修改）** | **方案 C：完成最終 rebase merge 後，丟棄受影響舊估算，重新估算上下相鄰路段，再與卡片修改放入同一份 Pending payload 保存。** | **下一步：依 ADR-006 實作前置條件評估／規劃；確認估算期間 revision 保護、部分失敗及 CAS 競爭處理。程式修改須另行授權。** | [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) |
| **[異常旅程資料修復](../09_待辦事項_TODO.md)** | **日本九州 Static Seed → 沖繩 Static→Dynamic** | **COMPLETED（2026-11-26）** | **九州及沖繩實機驗收全數通過：新增／刪除／編輯卡片、共用資料、私人資料、其他資料及帳本均正常；九州景點照片正常顯示。** | **已結案，無剩餘待驗項目。資料修正及文件均已同步 develop／main；四國相關正式旅程及 fixture 未觸碰。** | [TODO](../09_待辦事項_TODO.md) |

## ADR-002 階段與證據紀錄

| 紀錄 | 文件 | 狀態／用途 |
|---|---|---|
| V3.11.7 新事件調查與修正 | [新事件調查](active/ADR-002-V3.11.7-regression-investigation.md)／[2026-11-29 Weather cache 修正紀錄](active/ADR-002-2026-11-29-weather-cache-fix.md) | **原技術調查中的 BUG 1／2／3 子項局部修正及 Other Info 同步提示修正有各自的本機驗證紀錄；其中 BUG 3 keyed reservation 已隨 V3.11.8 部署。使用者另提供的 BUG 1–7 狀態已獨立記錄於新事件調查文件；兩套 BUG 編號尚未建立對照，不可直接視為同一項。2026-11-27 18:25 正式 log 事件已記錄：Route POST 9 次全 200；Save 1 次 Lease gate 403，約 53 秒後 Save 200；同窗另有 29 筆 PostgREST Warp `Thread killed by timeout manager` 訊息（不是已確認的 API timeout）、14 次 Realtime invalid filter 及大量 workspace／participant map 讀取。** | **本機真實 React Hook + Supabase Auth／Lease／Save RPC 動態重現 PASS：cleanup 先 Release 可重現 Save 403／42501；先等待 waitForPendingItinerarySaves() 再 Release 則 Save 200。正式 logs 僅限 A（2026-11-27 10:25:08 UTC）及 B（16:38–16:45 UTC），不擴大時間窗；正式 Trip／client／page identity 缺失，仍不能逐筆確認正式事件。2026-11-29 Weather cache 重複請求最小修正已完成，細節與測試結果見補充紀錄；43 次 Save RPC caller 歸因仍 OPEN。已完成 helper-level rebase regression（非重疊欄位合併／同欄位 conflict，P0 PASS）。真實 React Hook + ItineraryPage synthetic integration harness 已重現 FAIL：Card B 已 commit／本機保存後 Weather callback 仍送 Card A；佇列形成 Card B → stale Card A（Weather off）→ Pending replay Card B（Weather on）三筆已 settle RPC，最終 Weather 關閉狀態遺失。證據與測試界線見新事件調查文件；產品修正已於 2026-11-29 核准；定案測試順序與驗收條件已記錄於新事件調查文件，最小修正已實作並通過本機回歸與完整 build；尚未 commit／push／deploy。正式 2026-11-28 窗口 43 次 Save RPC caller 歸因仍 OPEN，不重跑已完成 Weather cache 測試。Realtime invalid-filter、Route caller、workspace N×N、Other Info 資料問題保持獨立，不併入本次根因。連線風暴後續只依 ADR-002 新增的「2026-11-29 連線風暴調查方向與分段觀測方式定案」執行；目前唯一下一步是 CDP Network collector + PostgreSQL sampler 就緒檢查，通過前不再進行 UI 重現；不得擴大正式查詢時間窗或併入 Route／Other Info／其他無關問題。** |
| 2026-11-30 Weather remount request review | [Weather cache 修正紀錄](active/ADR-002-2026-11-29-weather-cache-fix.md) | **已確認相同 target 的一般 fresh localStorage cache 在頁面 remount 後仍會再次 invoke weather-forecast，並造成一次 trips SELECT；隔離 RED 實驗重現。改善僅列 Proposed，未修改程式。Route remount 未發現 Route Edge request 證據。** |
| V3.11.11／V3.11.12／V3.11.13 路段診斷與修正 | [階段紀錄](active/ADR-002-2026-11-30-route-flicker-diagnostics.md) | **V3.11.11 診斷與 V3.11.12 rebase merge 修正已部署；新增卡片自動路徑 Android PWA／trace PASS。V3.11.13 刪除中間卡片後自動估算已部署；Android PWA 刪除 B 後 A→C 自動估算、刷新及重啟讀回 PASS。既有卡片修改 B 地點後自動重算實機／trace FAIL：兩段 Route request 成功，但 B→C estimate 隨 sync merge 清除。** | **唯一下一步：唯讀核對既有卡片編輯保存時的 rebase 三方輸入與 `mergeCardFields()` estimate invalidation；尚未授權程式修改。保留 DEBUG 診斷入口、本機資料及手動匯出；不涵蓋連線風暴。** |
| S1 Preview／Journal 拆除與卡片穩定性 | [ADR-002-S1](history/ADR-002-S1-root-cause-investigation.md) | **已歸檔（2026-11-26）；Exit PASS。** 主要卡片穩定性修正及 Preview／Journal 拆除已隨 V3.11.5 發布；沒有現行 S1 待辦。 |
| S2 登入身份切換與登出生命週期 | [ADR-002-S2](history/ADR-002-S2-auth-workspace-lifecycle.md) | **已歸檔（2026-11-26）；Exit PASS（2026-11-25）。** Step 1–4 完成，S2-01～14 全數 PASS；不重跑。 |
| 新增／刪除畫面跳動影片分析 | [影片證據](history/ADR-002-video-analysis.md) | **已歸檔（2026-11-26）。** 保留影片抽幀、動態量測及程式因果鏈；不是現行待辦。 |

## ADR-003 階段入口

| 階段 | 文件 | 按需載入條件 |
|---|---|---|
| Interval V1 必要整合收尾與產品驗收 | [ADR-003](active/ADR-003-weather-interval-forecast.md)／[執行證據](../112_區段預報P0技術驗證與實作前檢查紀錄.md) §7.4 | A／B／C 均 PASS；V3.11.7 已正式發布。下一步僅保留正式登入 Session 天氣刷新與 Android standalone 實機更新接管回歸；不要擴大壓力／效能測試。 |

## 載入規則

1. 每次任務必讀本 README；依工作範圍只讀對應 ADR 主檔及必要的一份階段文件。
2. ADR 主檔保存 Accepted 決策與適用範圍；進行中的階段文件是該階段持續執行紀錄的唯一維護位置，保存工作進度、執行細節、測試證據摘要、PASS／FAIL／BLOCKED、未完成項及下一步。階段完成後可依核准將完整執行紀錄移入 `history/`；此歸檔不改變 ADR 決策狀態。文件 116 僅保存根因調查、呼叫鏈分析及原始／補充證據，不承擔日常階段進度管理。三者不得互相複製大段內容。
3. 不在當前工作範圍內的階段文件不得預先載入；只有跨階段依賴、必要權威規格或故障追查時才額外讀取。
4. 開始、完成階段工作或進度／阻塞／下一步變更時，更新當前階段文件及本 README；README 只寫狀態、當前階段、下一步、阻塞與連結，不寫技術細節。
5. 新 Accepted 決策／決策修訂必須同步更新對應 ADR 主檔及本索引；不能只改階段文件。**ADR 決策主檔**只有在使用者明確核准解除／取代，或原決策明定的客觀解除條件已有可驗證證據成立時，才可移入 history；階段執行紀錄則可在工作完成並經核准後歸檔，兩者不可混淆。所有移轉均須保留原文並更新受影響連結。
6. Proposed 不構成實作授權；Accepted 僅在其明確範圍內有效。若內容或範圍不清楚，先釐清，不自行擴張。
7. 每次寫檔後回讀主檔、受影響階段文件及索引，驗證連結與狀態一致。

## 既有領域權威來源

| 領域 | 權威文件 | 使用限制 |
|---|---|---|
| 架構／V3-1 決定 | [002 V3-1 Architecture Decisions](../002%20V3-1_Architecture_Decisions.md) | 僅適用該文件明定範圍；歷史狀態須連同後續規格核對 |
| 專案目前狀態與目標 | [14 專案現況總覽](../14_專案現況總覽.md) | 不替代功能規格 |
| 功能及產品規格 | [06 功能規格](../06_功能規格.md) 與 [docs README](../README.md) 所列領域權威文件 | 依工作範圍按需讀取 |
| 工程流程及文件治理 | [08 開發規範](../08_開發規範.md) 與根目錄 [AGENTS.md](../../AGENTS.md) | 依各自責任範圍遵守 |

## 狀態定義

- `Proposed`：提案／待確認，不構成實作授權。
- `Accepted`：使用者已核准，於適用範圍內具約束力。
- `Superseded`：已被另一項核准決策取代，保留於 history。
- `Retired`：已核准解除或依明定條件失效，保留於 history。
- `Rejected`：已拒絕，不得作為實作依據；保留於 history。

## 單一權威來源

本目錄不取代既有領域規格、API／資料契約、資料庫設計及驗收文件。每個決策只指定一份完整權威內容；其他文件僅連結，不複製另一份可能漂移的規格。
