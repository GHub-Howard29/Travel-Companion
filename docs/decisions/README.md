# Travel-Companion 決策總索引

本文件是持續有效工程決策與工作進度的唯一總入口。開始相關工作時先讀本索引，再讀本次相關 ADR 主檔及依目前階段／工作需求選出的附屬文件；不得全量載入所有 ADR／階段附件。索引只維護狀態、階段、下一步、阻塞、載入條件及連結，詳細內容與證據留在各權威文件。

**跨對話續行：** 新對話／Agent 看到此索引列有 Accepted／進行中工作時，應依其下一步直接恢復並執行未完成工作，不得只做 startup status、要求手動交接 UUID、重複規劃或重跑已完成切片。執行規則及權限界線見根目錄 [AGENTS.md](../../AGENTS.md)「跨對話未完成工作自動續行」。每個切片即時保存階段紀錄並同步本索引，讓 repository 成為可接續的工作狀態來源。

## 有效決策與進度

| ID | 決策／工作 | 狀態 | 目前階段 | 下一步／阻塞 | 權威主檔 |
|---|---|---|---|---|---|
| [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) | 每日詳細行程與編輯旅程共用 Trip Lease 的互斥編輯協調 | Accepted（決策持續有效）／Implementation Completed（2026-11-24） | **原 S1／S2／S3／S4 均 Exit PASS；2026-11-24 核准新增範圍亦完成實作、自動化驗證及使用者人工 UI 驗收，Exit PASS。** | **已結案，無待辦。實作結案不代表 Accepted 決策退休；如需修改，須先核准 ADR 修訂。歷史階段紀錄由 ADR-001 主檔連結至 `history/`。** | [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) |
| [ADR-002](active/ADR-002-card-save-screen-flicker.md) | 移除已淘汰的每日行程 Preview／通知／同步衍生機制，並修復卡片保存／畫面穩定性與登入身份生命週期 | **Accepted（既有 S1／S2 Implementation Completed）；使用者 2026-11-27 回報 BUG 1–7 的目前狀態，依各自事件紀錄管理。BUG 3 keyed reservation 已隨 V3.11.8 部署。** | **S1／S2 已結案。Pending Save／Lease cleanup、Weather cache request、Weather stale callback／Pending rebase 的既有修正狀態維持原紀錄；43 次 Save RPC 歷史事件已依使用者決定移出阻塞，不再追查。另有三條定案的集中調查主線，Trip Editor 增加天數首次保存失敗則另列 §13 獨立問題；詳見本文件下方「集中調查三條主線」及階段紀錄 §13／§14。** | **三條定案主線不可互相取代：① Weather 新增卡片後顯示／持久化異常；② Map 背景估算／API 呼叫、有效性與持久化追查（目前畫面閃跳已不再出現）；③ Workspace full-list hydration／API 讀取放大。Trip Editor 增加天數首次保存失敗另列 §13 獨立問題。Workspace 既有正式證據支持 N×N API／RPC 讀取放大，但不支持宣稱 PostgreSQL connection pool 耗盡。BUG039 fresh-cache remount 仍由 [文件 117](../117_Weather_Fresh_Cache_Remount_重複請求BUG調查紀錄.md) 獨立追蹤，不等同 Weather 顯示／持久化主線。不得重查 2026-11-28 的 43 次 Save RPC 或重跑 T0–T8。** | [ADR-002](active/ADR-002-card-save-screen-flicker.md) |
| [ADR-003](active/ADR-003-weather-interval-forecast.md) | 行程卡片時間區段天氣預報（Interval V1） | **Accepted／Implementation Completed（V3.11.7 正式發布；2026-11-26）** | **A、B、C 全數 PASS（2026-11-26）。已驗證資料保護、APP → Edge → DB、時間修改／摘要重算、冷卻保護與自然恢復、Lease 收斂、Console／LocalStorage／UI 邊界；測試 Trip 已還原。Android standalone 更新接管於 2026-11-30 實機 FAIL，仍待根因確認與修正。** | **V3.11.7 已正式部署。正式登入 Session 天氣刷新與 Android standalone 實機更新接管仍為部署後回歸；本次 V3.11.12 trace 顯示新 Worker installed／waiting，SKIP_WAITING 後 handoff 15 秒 timeout，手動恢復後 30 秒 worker-ready timeout。詳見 [V3.11.12 更新接管失敗證據](active/ADR-002-2026-11-30-route-flicker-diagnostics.md) §10 與文件 112 §7.4。** | [ADR-003](active/ADR-003-weather-interval-forecast.md) |
| [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) | 交通資訊映射至自駕須知與雙頁獨立排序 | **Accepted（2026-11-27，已依 Product Owner 澄清管理邊界）；映射／雙排序使用者確認通過；原生卡片 CRUD 修正已實作** | **根因：isSpecialInfoPage 一刀切隱藏 CRUD，連原生卡片也被鎖住。現已按來源區分：原生自駕卡片可 CRUD，交通映射卡片唯讀。本機瀏覽器唯讀 UI 已確認新增入口、原生 CRUD 控制及映射卡片唯讀；未執行資料保存／刪除。** | **下一步：實際保存／編輯／刪除驗收、reload 與跨裝置讀回、實機 UI；已隨 V3.11.10 正式部署，但實際保存／reload／跨裝置與實機 UI 尚待補驗。V3.11.8 其他部署後待驗項目仍未結案。** | [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) |
| [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) | PWA 接管執行過程記錄、診斷匯出與管理者入口 | **Accepted（2026-11-30；S4 已核准 A+B、版本資訊固定入口及現有兩位 super_admin Email 權限）** | **S1／S2／S3 EXIT PASS；S4 EXIT PASS；S5 程式實作、專責自動化驗證、桌面 Chrome Service Worker integration 及 V3.11.14 production smoke PASS。PWA 診斷複製入口已固定於 VersionInfoModal；BUG039 與 PWA 匯出共用相同登入 super_admin gate。** | **V3.11.14 已部署。下一步：完成 Android standalone 更新接管、重啟後診斷連續性及登入 Super Admin 後匯出入口實機驗收；S5 尚未整體 EXIT PASS。詳見 [ADR-005-S4](active/ADR-005-S4-diagnostic-export-and-admin-access-approval.md) 與 [ADR-005-S5](active/ADR-005-S5-diagnostic-export-admin-access-implementation.md)。** | [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) |
| [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) | 卡片地點變更後重新估算相鄰路段 | **Accepted（2026-11-30；僅核准行為及實作方向，未授權程式修改）** | **方案 C：完成最終 rebase merge 後，丟棄受影響舊估算，重新估算上下相鄰路段，再與卡片修改放入同一份 Pending payload 保存。** | **下一步：依 ADR-006 實作前置條件評估／規劃；確認估算期間 revision 保護、部分失敗及 CAS 競爭處理。程式修改須另行授權。** | [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) |
| **[異常旅程資料修復](../09_待辦事項_TODO.md)** | **日本九州 Static Seed → 沖繩 Static→Dynamic** | **COMPLETED（2026-11-26）** | **九州及沖繩實機驗收全數通過：新增／刪除／編輯卡片、共用資料、私人資料、其他資料及帳本均正常；九州景點照片正常顯示。** | **已結案，無剩餘待驗項目。資料修正及文件均已同步 develop／main；四國相關正式旅程及 fixture 未觸碰。** | [TODO](../09_待辦事項_TODO.md) |

## ADR-002 階段與證據紀錄

| 紀錄 | 文件 | 狀態／用途 |
|---|---|---|
| V3.11.7 新事件調查與修正 | [新事件調查與歷史事件證據](active/ADR-002-V3.11.7-regression-investigation.md)／[Weather cache 修正紀錄](active/ADR-002-2026-11-29-weather-cache-fix.md) | **保留原技術調查、歷史 log 與測試證據。2026-11-28 的 43 次 Save RPC／35 次 Weather POST 依使用者 2026-11-30 決定列為歷史，不再追查或阻塞；原始數據僅供未來新事件比對。T0–T8 未重現 PostgreSQL connection storm，但確認保存後存在 HTTP／RPC hydration 讀取放大，後續可獨立優化。** | **本機真實 React Hook + Supabase Auth／Lease／Save RPC 動態重現 PASS：cleanup 先 Release 可重現 Save 403／42501；先等待 waitForPendingItinerarySaves() 再 Release 則 Save 200。正式 logs 僅限 A（2026-11-27 10:25:08 UTC）及 B（16:38–16:45 UTC），不擴大時間窗；正式 Trip／client／page identity 缺失，該事件已列為歷史且不再追查。2026-11-29 Weather cache 修正及其部署狀態見補充紀錄。已完成 helper-level rebase regression（非重疊欄位合併／同欄位 conflict，P0 PASS）。Weather stale callback／Pending rebase 最初曾在真實 React Hook + ItineraryPage integration harness 重現舊 Card A snapshot 回寫；後續修正已提交 `ad6601d`，包含 Pending source revision guard、操作起始 edit base rebase 與 Weather card-level target guard。後續整合回歸、caller matrix、TypeScript／ESLint／production build 均有 PASS 紀錄，並包含於 V3.11.11、V3.11.12、V3.11.13 發布版本。程式修正與部署完成；獨立 Android E2E 尚未提供，不列為未部署阻塞。正式 2026-11-28 的 43 次 Save RPC 已列為歷史事件，不再追查；原始數據僅供未來新事件比對。Realtime invalid-filter、Route caller、workspace N×N、Other Info 資料問題保持獨立，不併入本次根因。原定針對 43 次歷史事件補做 caller／Weather eligibility 擷取已取消；未來僅在既有追蹤程式或新事件出現新的異常證據時，另建事件紀錄，不回頭重啟本次歸因。** |
| 2026-11-30 BUG039 Weather fresh-cache remount | [BUG039 唯一進度主檔](../117_Weather_Fresh_Cache_Remount_重複請求BUG調查紀錄.md) | **診斷實作與本機 APP → Edge → DB 整合驗收 PASS（2026-11-30）；前端 Debug＋既有 Edge 結構化日誌雙層追蹤及共享 correlation ID 已完成，Daily／Interval cache hit、provider refresh、Lease busy、retry、reload/remount 均已受控驗證。** | **已確認：reload/remount 後 4 張成功 LocalStorage 快取卡片被重用，不再呼叫 Edge；只有 2 張 Lease busy 且沒有成功 weather 的卡片再次 invoke，Lease 阻止重複 Open-Meteo HTTP。DEV StrictMode mount 重複已由 in-flight Promise 去重。程式修正已隨 V3.11.14 部署，`weather-forecast` Edge Function ACTIVE v17；正式 Android PWA 尚無新的成功快取重複 invoke 樣本，不宣稱正式效益已量化。若正式 Android PWA 仍觀察成功快取卡片重複 invoke，僅補該實機同一操作的前端 correlation events 與 Edge logs；不擴大調查。詳見文件 117 §15–16。** |
| **集中調查三條定案主線（唯一階段入口）** | [三線總覽 §14](active/ADR-002-2026-11-30-route-flicker-diagnostics.md) | **1. Weather：新卡保存後天氣未立即顯示，整合追查保存／前端 state／Effect lifecycle／Edge／cache。2. Map：畫面反覆規劃閃跳已由使用者確認目前不再出現；依 V3.11.14 前端診斷與 Edge logs 追查背景估算／API 呼叫、有效性、保存及重載持久化。3. Workspace API：Trips、Participant Map RPC、Other Info、Weather／Route 讀取放大與重複 hydration；既有 N×N 路徑已確認，觸發 state update 尚待定位。** | **三條主線整合既有證據並分別判定，不建立重複平行工作；細節與下一步見階段紀錄 §14。Trip Editor 增加天數首次保存失敗仍是 §13 的額外獨立問題；BUG039 Weather fresh-cache remount 仍由文件 117 獨立追蹤。Workspace 現有證據不支持 PostgreSQL connection pool 耗盡結論。禁止重查 2026-11-28 43 次 Save RPC、禁止重跑 T0–T8；唯讀範圍及其他限制見 §14。** |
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
