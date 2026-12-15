# Travel-Companion 決策總索引

本索引只保存有效決策的狀態、目前階段、下一步／阻塞及權威連結。技術細節、歷史提案與原始證據留在各 ADR／階段文件，不在索引重複保存。

**跨新對話續行（UUID gate）：** 只有使用者在新對話開啟訊息主動提供有效 handoff UUID，才自動恢復該 UUID 指向的工作；恢復前須核對本索引、權威主檔、授權範圍及唯一 Next Move。沒有 UUID 時只處理當前請求，不因本索引存在 Accepted／進行中項目而自動載入或續行其他工作；無效、未知或歧義 UUID 不得猜測。相同對話中使用者明確要求繼續，則依目前上下文續行。未提供 UUID 不代表工作結案或刪除。UUID 只定位工作，不擴大 commit／push／deploy／正式 DB／破壞性操作授權。完整規則見 [AGENTS.md](../../AGENTS.md) 與 [08 開發規範](../08_開發規範.md)「調查執行與跨對話續行」。

**文件治理：** 重要提案、使用者糾正及決策狀態依 [08 開發規範](../08_開發規範.md) 記錄；原提案及糾正沿革保留於所屬權威主檔／階段文件，索引僅提供定位入口，不複製長篇證據。

**近期決策歷程入口（2026-12-06～2026-12-10）：** 日本 Transit 供應商排除、Google Routes API 日本限制、方案 B 驗收、#4～#6 人工分鐘／Time Adjustment 契約、使用者糾正與簡化方案，以及 2026-12-10 Time Adjustment 狀態保留／排序解耦／當日路線重整評估，均保留於 [M-02 主檔](active/M-02-map-evidence-gap-and-minimal-proof.md) 的日期標題紀錄；排序後 `order-preview` 已核准移除，Time Adjustment 狀態保留與每日路線重整已另行核准、實作、驗證並隨 V3.11.28 正式發布。原提案、CORRECTED／SUPERSEDED、核准內容及驗收證據均以該主檔為準。索引不重貼快照，避免與主檔分叉。其他 ADR 的現行階段紀錄以主檔連結之階段文件為準；只有階段紀錄經核准歸檔後，才由 `history/` 原檔及主檔更新後的連結追溯。

## 有效決策

| ID | 決策／工作 | 狀態 | 目前階段／下一步 | 權威主檔 |
|---|---|---|---|---|
| [UI-01](active/UI-01-itinerary-usability-improvements.md) | 行程交通入口、Transit 失敗提示、照片拖拉上傳及全站回頂端 | Accepted；V3.11.25 已發布 | Android／手機實機回歸尚待驗收；未驗收前不標示 PASS。 | [UI-01](active/UI-01-itinerary-usability-improvements.md) |
| [UI-02](active/UI-02-trip-intro-cover-and-mobile-itinerary-improvements-plan.md) | 旅程首次進入封面介紹與行程介面改善（瀏覽器註解 1～5） | In Progress；9:19.5、540×1170 自適應 Renderer 已完成；封面介紹頁圖片不顯示的 CORS 根因已修正，封面生命週期 regression、目標檔 ESLint 與 TypeScript PASS | 待於瀏覽器實際確認已上傳封面可顯示，再完成 Android standalone 真機驗收；尚未 commit/push 或部署。 | [UI-02](active/UI-02-trip-intro-cover-and-mobile-itinerary-improvements-plan.md) |
| [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) | 每日行程與編輯旅程共用 Trip Lease | Accepted；Implementation Completed | 已結案；決策仍有效，修訂須另行核准。 | [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) |
| [ADR-002](active/ADR-002-card-save-screen-flicker.md) | 卡片保存穩定性與登入身份生命週期 | Accepted；S1／S2 已結案 | W／M／S／T 調查依下方專線索引與 §14 工作定義推進；不得重查已排除的 43 次 Save RPC 或重跑 T0–T8。 | [ADR-002](active/ADR-002-card-save-screen-flicker.md) |
| [ADR-003](active/ADR-003-weather-interval-forecast.md) | 行程卡片時間區段天氣預報 | Accepted；V3.11.7 已發布 | 保留正式登入 Session 天氣刷新及 Android standalone 更新接管回歸；不重跑已 PASS 的 A／B／C。 | [ADR-003](active/ADR-003-weather-interval-forecast.md) |
| [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) | 交通資訊映射至自駕須知與雙頁獨立排序 | Accepted | 本機 CRUD 入口已驗證；仍需保存／編輯／刪除、reload、跨裝置讀回及實機驗收。 | [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) |
| [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) | PWA 接管執行記錄、更新準備效率計時、診斷匯出及管理者入口 | Accepted；2026-12-10 增補計時診斷核准 | S5 尚未整體 Exit PASS；依 S5 文件完成 Android standalone 實機驗收；更新準備效率計時依 ADR-005 新增核准範圍實作與驗證。 | [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) |
| [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) | 卡片地點變更後重新估算相鄰路段 | Accepted（僅核准行為與方向） | 實作前仍須完成 revision 保護、部分失敗及 CAS 競爭處理評估；程式修改另需授權。 | [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) |
| [ADR-007](active/ADR-007-immediate-itinerary-image-cleanup.md) | 行程景點照片與旅程封面更換／移除／旅程刪除後立即清理 | Accepted；本機 RPC migration 已同步；13 項 SQL regression、旅程封面生命週期測試、景點卡片照片清理修正與完整 build/lint PASS；unknown item 重試程式修正已完成；景點照片更換／移除 UI Storage 端到端驗收及整趟旅程刪除端到端驗收仍待補 | Storage DELETE RLS 原先缺少 `authenticated` 對兩個 private helper 的 EXECUTE 權限，已由 `20261214130000`、`20261214131500` 修正；`test photos` 封面已透過 UI 重試清理並確認 Storage object count 為 0。整趟旅程刪除中 `unknown` item 不可續行的前端阻塞已修正：重試改為重新呼叫 Storage API `remove`，只有回應明確包含 object name 才寫入 success，空／缺漏回應維持 unknown。另已修正景點卡片保存流程漏掉 post-save cleanup：`saveItineraryTripDetail` 兩條雲端確認成功路徑均會比較保存前後未使用圖片並呼叫既有 Storage 清理服務；focused regression RED→GREEN、完整 lint/build PASS。下一步先於安全確認為本機資料的測試環境，透過 UI 驗證景點照片更換／移除的 Storage API 成功證據，再於已登入 Super Admin 的本機 UI 驗證既有 TEST-1 任務恢復清理及完整旅程刪除；一般 USER 公開旅程封面 Signed URL：2026-12-15 新增匿名專屬 Trip／Storage SELECT policy migration（`20261215190000`），本機 18/18 SQL regression、匿名 RLS 查詢及 Storage Signed URL＋圖片 GET PASS；anon 不具 helper EXECUTE，私有旅程模擬下匿名看不到旅程／封面。未登入 UI 已 PASS（TEMP 公開旅程可見，匿名 Signed URL 與 540×1170 封面圖片載入成功）；一般 USER／參與者登入 UI 尚待驗收；正式未部署。不得刪除其它測試旅程。尚未 commit／push。支出憑證仍維持八天排程。2026-12-15 正式／本機權限核對：四級 app role、核心 RLS、role helpers 及 system_developer 核心隔離一致；使用者提供的正式 Data API Settings 截圖確認 exposed schemas 僅含 graphql_public、public，private 未暴露，Storage cleanup metadata schema exposure 阻擋解除。本機最新 8 筆 migration 尚未部署（含 20261215190000）；production 仍有三個 system-developer public wrappers 額外授予 service_role EXECUTE，需決定是否先以明確 REVOKE migration 收斂 ACL parity。詳見 ADR-007 §8；正式部署尚未授權。 | [ADR-007](active/ADR-007-immediate-itinerary-image-cleanup.md) |
| [M-02](active/M-02-map-evidence-gap-and-minimal-proof.md) | Map 遺留問題、新發現缺陷與功能驗收 | Accepted 範圍內持續進行 | V3.11.27 排序後 `order-preview` 移除已發布；V3.11.28 已正式發布 Time Adjustment 狀態保留與每日路線重整。Android／手機實機回歸待驗。 | [M-02](active/M-02-map-evidence-gap-and-minimal-proof.md) |
| [DIAG-01](active/DIAG-01-shared-diagnostics-architecture.md) | 共用診斷架構 | 部分 Accepted | 依主檔核對仍待完成的 Edge log 可用性、正式查閱及實機驗證；不重做已 PASS 的本機整合項。 | [DIAG-01](active/DIAG-01-shared-diagnostics-architecture.md) |

## 調查專線入口

| 專線 | 現況 | 唯一工作定義／證據入口 |
|---|---|---|
| W — Weather | W-01／W-02 PASS；W-03 僅保留結案摘要，原定分片不執行。新事件才依 W-02 最小取證方案重啟。 | [W-01](active/W-01-weather-new-card-forecast-visibility.md)／[W-02](active/W-02-weather-evidence-gap-and-minimal-proof-plan.md)／[W-03](active/W-03-weather-causal-chain-final-synthesis.md) |
| M — Map | M-01 PASS；M-02 及後續遺留項依主檔目前狀態推進。 | [M-01](active/M-01-map-route-request-validity-persistence.md)／[M-02](active/M-02-map-evidence-gap-and-minimal-proof.md) |
| S — Workspace | 依既定 S-01 至 S-04 順序及跨線依賴執行；不得重複匯出 W／M 已建立的證據。 | [ADR-002 §14](active/ADR-002-2026-11-30-route-flicker-diagnostics.md) |
| T — Trip Editor | 獨立追查增加天數後首次保存失敗；不依賴 W／M／S 的 Route／Weather trace。 | [ADR-002 §13–14](active/ADR-002-2026-11-30-route-flicker-diagnostics.md) |

## 載入規則

1. 每項工程決策／調查任務只讀本索引、相關 ADR 主檔及本次必要的階段文件；沒有 UUID 的新對話不得因本索引中的待辦項而自動開始工作。
2. ADR 主檔保存 Accepted 決策與固定範圍；階段文件保存該階段的工作紀錄、測試證據摘要、PASS／FAIL／BLOCKED、未完成項及下一步。
3. 只在跨階段依賴、必要比較或驗證時載入其他階段；歷史文件只在追溯相關決策或證據時載入。
4. 進度、阻塞或下一步變更時同步更新階段文件及本索引；索引只寫狀態、階段、下一步、阻塞與連結。
5. Proposed 不構成實作授權；Accepted 僅在核准範圍內有效。決策解除／歷史移轉依 [08 開發規範](../08_開發規範.md) 執行。

## 單一權威來源

本索引不取代領域規格、API／資料契約、資料庫設計及驗收文件。每項決策只指定一份完整權威主檔；其他文件僅摘要並連結。
