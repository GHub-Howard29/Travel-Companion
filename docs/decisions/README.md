# Travel-Companion 決策總索引

本索引只保存有效決策的狀態、目前階段、下一步／阻塞及權威連結。技術細節、歷史提案與原始證據留在各 ADR／階段文件，不在索引重複保存。

**跨新對話續行入口（UUID gate）：** 新對話須由使用者主動提供有效 handoff UUID 才恢復指定工作；同一對話則依目前上下文續行。本索引僅提示入口，不定義完整續行條件；唯一完整權威規則見 [08 開發規範](../08_開發規範.md)「調查執行與跨對話續行」。

**文件治理：** 重要提案、使用者糾正及決策狀態依 [08 開發規範](../08_開發規範.md) 記錄；原提案及糾正沿革保留於所屬權威主檔／階段文件，索引僅提供定位入口，不複製長篇證據。

**近期決策歷程入口（2026-12-06～2026-12-10）：** 日本 Transit 供應商排除、Google Routes API 日本限制、方案 B 驗收、#4～#6 人工分鐘／Time Adjustment 契約、使用者糾正與簡化方案，以及 2026-12-10 Time Adjustment 狀態保留／排序解耦／當日路線重整評估，均保留於 [M-02 主檔](active/M-02-map-evidence-gap-and-minimal-proof.md) 的日期標題紀錄；排序後 `order-preview` 已核准移除，Time Adjustment 狀態保留與每日路線重整已另行核准、實作、驗證並隨 V3.11.28 正式發布。原提案、CORRECTED／SUPERSEDED、核准內容及驗收證據均以該主檔為準。索引不重貼快照，避免與主檔分叉。其他 ADR 的現行階段紀錄以主檔連結之階段文件為準；只有階段紀錄經核准歸檔後，才由 `history/` 原檔及主檔更新後的連結追溯。

## 資料夾清理檢討（2026-12-22）

- `.release`（初始約 123.84 MB）與舊離線救援原始碼 `tools/offline-itinerary-rescue` 已依使用者核准移除；事故調查與復原經過保留於 `docs/archive/v3.9.7/38_V3.9.7_每日行程版本歷程與復原操作.md`、`39_V3.9.7_完整資料快照與救援匯入方案.md`，現行操作入口 `docs/15_資料復原與離線救援操作.md` 已標示退役狀態。
- MAPCODE 封裝來源目錄仍保留至測試完成；`.worktrees` 及其他大型產物尚未檢討。
- `tmp/` 部分歷史資料依使用者 2026-12-22 核准清理：已刪除已結案的 seed candidate JSON、V3.11.32 部署 SQL 備份、local PostgreSQL dump、connection-storm 歷史觀測、updateTrip race 歷史輸出、BUG2 歷史 evidence、weather probe、未成功執行的 P0 setup 及無用途的 lease fixture。T-01 `trip-editor-daycount-cas-isolation-*` 169 個 run 目錄（339 files，約 26.88 MiB）明確依使用者指示完整保留，未檢查、未篩選、未刪除。剩餘 `tmp/` 僅含 T-01 run 證據；未 commit／push、未操作資料庫或部署。

## 3D 圖片轉模型測試更正（2026-12-31）

- 使用者要求刪除錯誤的 TripoSR 隔離測試環境，該工作已移除 `TMP/TripoSR-CPU-Test` 整個資料夾（含 `.venv`、模型權重快取、輸入示意圖、GLB、BLEND 與 PNG 渲染）。重新檢查確認目標不存在，`TMP/PocketCity-Isolated-Test` 仍保留；該路徑由 `.gitignore` 的 `/tmp/` 規則忽略，沒有 Git tracked files。
- TripoSR 已明確排除：不得再選用、安裝或作為本專案圖片轉 3D 測試基準。
- 更正原因：前次執行擅自將測試名稱由原先使用者要求的 Hunyuan3D 改成 TripoSR CPU，且使用人工繪製示意圖代替使用者的行李箱照片，未遵循原始模型與素材要求；該次結果不得作為選型、品質或可行性結論。
- 後續開源圖片轉 3D 模型驗證應回到 Hunyuan3D 路線；具體版本、硬體相容與依賴先行確認，未經使用者同意不得替換模型名稱或工具路線。此記錄是流程更正，不代表 Hunyuan3D 已在本機完成測試。
- 變更僅限隔離測試資料夾及四國 Blender 工作稿中的更正紀錄；未修改正式專案程式、資料庫、設定或 Blender 既有正式樣品，未 commit／push／部署。

## 有效決策

| ID | 決策／工作 | 狀態 | 目前階段／下一步 | 權威主檔 |
|---|---|---|---|---|
| [GC-MERGE-01](active/GC-MERGE-01-google-cloud-project-consolidation-assessment.md) | Google Cloud 專案合併可行性盤點與遷移評估（travel-companion-auth／Travel Companion Maps Prod） | In Progress；FREE-FIRST 欄位模擬完成；已依授權開啟 Google Auth Platform 建立品牌精靈，停在第一步，尚未初始化／建立 Client／切換 Provider | 主檔 §3 已記錄 External + Testing + 基本 Sign-In scopes 的免費路徑、Web Client 欄位與正式值、Client ID／Secret 唯一填入 Supabase Auth → Google Provider 的位置；Postgres 不新增欄位／資料表／Migration，前端不修改。正式 origin、Supabase Site URL／3 筆 Redirect URLs 已核實；Maps Prod 尚無 OAuth Client。已點擊 Start 並確認建立品牌精靈要求應用程式名稱、使用者支援電子郵件、目標對象、專案聯絡電子郵件及 Google API 服務使用者資料政策同意；未填寫、未提交。下一步需確認聯絡信箱採用方式及政策同意後，才可完成初始化並核對 External + Testing、Data Access、Authorized domains 與 Verification。Production brand verification／Custom Domain 付費路徑現階段排除。 | [GC-MERGE-01](active/GC-MERGE-01-google-cloud-project-consolidation-assessment.md) |
| [AI-01](active/AI-01-conversational-travel-assistant-maps-experience-evaluation.md) | 自然語言旅遊助理與 Google Maps Experience agent tools 評估 | In Progress（唯讀評估）；2026-12-29 新增 Gemini × Maps Demo Key／官方 MCP／Adapter 提案，狀態 Proposed，未核准 PoC | 已核實官方 Maps MCP endpoint、Streamable HTTP、X-Goog-Api-Key、六項工具與 Demo Key 限制；Gemini App 的 OpenChatX Custom Apps 與自有 PWA Agent API 路徑須分開。下一步完成 L0/L1 檢核，確認 Demo Key 條款／有效性及自有 Agent 採 ADK MCPToolset 或其他 API 路徑；未授權連線或真實工具請求。 | [AI-01](active/AI-01-conversational-travel-assistant-maps-experience-evaluation.md) |
| [UI-01](active/UI-01-itinerary-usability-improvements.md) | 行程交通入口、Transit 失敗提示、照片拖拉上傳及全站回頂端 | Accepted；V3.11.25 已發布 | Android／手機實機回歸尚待驗收；未驗收前不標示 PASS。 | [UI-01](active/UI-01-itinerary-usability-improvements.md) |
| [UI-02](active/UI-02-trip-intro-cover-and-mobile-itinerary-improvements-plan.md) | 旅程首次進入封面介紹與行程介面改善（瀏覽器註解 1～5，含後續行程 UI 微調） | In Progress；V3.11.34 已正式部署；2026-12-17 使用者回報封面預覽、景點卡片圖片預覽框尺寸、自行上傳照片顯示及既定封面載入／權限 UI 驗收均 PASS | 不同真實登入角色的完整上傳／更換／移除／重新載入權限端到端及私人旅程未授權讀取仍依 UI-02 §9 追蹤。 | [UI-02](active/UI-02-trip-intro-cover-and-mobile-itinerary-improvements-plan.md) |
| [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) | 每日行程與編輯旅程共用 Trip Lease | Accepted；Implementation Completed | 已結案；決策仍有效，修訂須另行核准。 | [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) |
| [ADR-002](active/ADR-002-card-save-screen-flicker.md) | 卡片保存穩定性、登入身份生命週期與日期切換版面跳動 | Accepted；S1／S2 已結案；V3.11.41 日期按鈕最小修正已部署，桌面瀏覽器由使用者回報 PASS；Android／Standalone PWA D1～D8 真機回歸待驗 | 根因與實作、部署及公開 smoke 證據、手機待驗條件均保留於 [ADR-002](active/ADR-002-card-save-screen-flicker.md)。 |
| [ADR-003](active/ADR-003-weather-interval-forecast.md) | 行程卡片時間區段天氣預報 | Accepted；V3.11.7 已發布 | 保留正式登入 Session 天氣刷新及 Android standalone 更新接管回歸；不重跑已 PASS 的 A／B／C。 | [ADR-003](active/ADR-003-weather-interval-forecast.md) |
| [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) | 交通資訊映射至自駕須知與雙頁獨立排序 | Accepted | 本機 CRUD 入口已驗證；仍需保存／編輯／刪除、reload、跨裝置讀回及實機驗收。 | [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) |
| [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) | PWA 接管執行記錄、更新準備效率計時、診斷匯出及管理者入口 | Accepted；2026-12-10 增補計時診斷核准 | S5 尚未整體 Exit PASS；依 S5 文件完成 Android standalone 實機驗收；更新準備效率計時依 ADR-005 新增核准範圍實作與驗證。 | [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) |
| [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) | 卡片地點變更後重新估算相鄰路段 | Accepted（僅核准行為與方向） | 實作前仍須完成 revision 保護、部分失敗及 CAS 競爭處理評估；程式修改另需授權。 | [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) |
| [DB-01](active/DB-01-office-local-test-database-parity-and-isolation.md) | 辦公室本機測試資料庫與正式環境的一致性及隔離原則 | Accepted；僅適用辦公室環境；67 筆 Migration version/name 一致，但 4 個版本 SQL 內容有差異；20261213090000 已確認造成 runtime 漂移，其餘 3 個已初步歸因 | 整理 corrective Migration、Function／Relation／Default ACL 基準及測試前一致性檢查；目前僅唯讀盤點，未套用 Migration、未同步資料。家裡環境及其他電腦須分開建立與記錄。 | [DB-01](active/DB-01-office-local-test-database-parity-and-isolation.md) |
| [ADR-007](active/ADR-007-immediate-itinerary-image-cleanup.md) | 行程景點照片與旅程封面更換／移除／旅程刪除後立即清理 | **Closed（2027-01-02；使用者核准）**；8 筆 migration 已於 2026-12-15 套用正式環境；正式 ACL 維持已核准設定；2026-12-17 BUG041／042／043 手機實機驗收 PASS；2027-01-01 使用者確認 RPC 權限及整趟刪除流程驗收通過；單張照片失敗自動化測試 PASS | 已完成核准範圍並結案。尚無 Storage 狀態核對後解除 unknown 的 resolver RPC，列為未發生實際事故前的預防性改善缺口，不阻礙結案；若未來出現實際錯誤／事故，再另立追查或改善工作。正式 10 個歷史未引用 Storage 物件於 2026-12-18 複查為 10/10 不存在。詳見 ADR-007 §14。 | [ADR-007](active/ADR-007-immediate-itinerary-image-cleanup.md) |
| [M-02](active/M-02-map-evidence-gap-and-minimal-proof.md) | Map 遺留問題、新發現缺陷與功能驗收 | M-01／方案 B（Transit）已於 2026-12-06 完成其 Android standalone PWA reload／重開及第二裝置 readback 驗收 PASS，不屬目前 MAPCODE 阻塞。BUG045 兩階段 MAPCODE round-trip 篩選已於 2026-12-26 完成實機整合驗收並結案（台灣地點正確不顯示、日本地點正常顯示）。2026-12-26 Accepted amendment「只持久化 round-trip 終止拒絕」本機實作及自動化通過：MapCode contracts 59/59、prototype 37/37、App／Node TypeScript、diff check、完整 build PASS；V3.11.39 使用者回報五項實機驗收均 PASS：非日本地點不顯示候選碼、不產生錯誤／虛假結果、重新整理後狀態正確、另一裝置同步後狀態正確、日本地點正常顯示 MAPCODE。未提供逐點測試封包，依使用者實機回報記錄。2026-12-27 另完成「修改地點身份後清除 rejected」獨立實機回報：登出、其他一般使用者、管理者三種情境下非日本座標均未顯示 MAPCODE，全部 PASS；詳細限制見 M-02 amendment 紀錄。不得把 Transit 方案 B 案例或 BUG045 已通過案例重列為本次阻塞。V3.11.39 僅為協作文件／版本 metadata 發布，不代表此項實機驗收已完成。 | [M-02](active/M-02-map-evidence-gap-and-minimal-proof.md) |
| [DIAG-01](active/DIAG-01-shared-diagnostics-architecture.md) | 共用診斷架構 | 部分 Accepted | 依主檔核對仍待完成的 Edge log 可用性、正式查閱及實機驗證；不重做已 PASS 的本機整合項。 | [DIAG-01](active/DIAG-01-shared-diagnostics-architecture.md) |

## 資安評估與風險追蹤

| 工作 | 狀態 | 下一步 | 權威文件 |
|---|---|---|---|
| SEC-AUDIT-01：跨輪次資安評估總帳 | In Progress；2026-12-29 已重新檢驗 SEC-001～SEC-008 並改用證據分類 | SEC-002 三張天氣表的直接 API-role 存取已 NOT AFFECTED；SEC-003 靜態審查 NO FINDING（未做 23 RPC 全部動態負面測試）；SEC-006 目前 browser path NO FINDING（npm audit 訊號仍在）；SEC-001 MITIGATED；SEC-004／SEC-007 UNVERIFIED。下一步僅核實正式 REST exposed schemas 與完整 Git history secrets scan；不自動擴大範圍。未核准修復或正式設定變更。 | [資安評估與風險追蹤紀錄](../資安評估與風險追蹤紀錄.md) |
## 工程驗證治理待辦

| 工作 | 狀態 | 下一步 | 權威文件 |
|---|---|---|---|
| Build Pipeline 驗證矩陣與效能審查 | Closed／Archived；2026-12-22 使用者決定不進行後續移出作業 | 僅供日後重新評估時追溯；原始 55 項矩陣、A／B／C 分級、候選方案與實測數據完整保留於歷史紀錄。沒有移出任何 Build 驗證，現行 Build 與 CI 維持不變；`verify:release-history` 版本驗證及 PWA 六項硬性閘門持續每次 Build 必跑。 | [BUILD-PIPELINE-PERFORMANCE-REVIEW-2026-12-21](history/BUILD-PIPELINE-PERFORMANCE-REVIEW-2026-12-21.md) |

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
