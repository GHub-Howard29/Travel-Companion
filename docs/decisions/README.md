# Travel-Companion 決策總索引

本索引只保存有效決策的狀態、目前階段、下一步／阻塞及權威連結。技術細節、歷史提案與原始證據留在各 ADR／階段文件，不在索引重複保存。

**跨新對話續行（UUID gate）：** 只有使用者在新對話開啟訊息主動提供有效 handoff UUID，才自動恢復該 UUID 指向的工作；恢復前須核對本索引、權威主檔、授權範圍及唯一 Next Move。沒有 UUID 時只處理當前請求，不因本索引存在 Accepted／進行中項目而自動載入或續行其他工作；無效、未知或歧義 UUID 不得猜測。相同對話中使用者明確要求繼續，則依目前上下文續行。未提供 UUID 不代表工作結案或刪除。UUID 只定位工作，不擴大 commit／push／deploy／正式 DB／破壞性操作授權。完整規則見 [AGENTS.md](../../AGENTS.md) 與 [08 開發規範](../08_開發規範.md)「調查執行與跨對話續行」。

**文件治理：** 重要提案、使用者糾正及決策狀態依 [08 開發規範](../08_開發規範.md) 記錄；原提案及糾正沿革保留於所屬權威主檔／階段文件，索引僅提供定位入口，不複製長篇證據。

**近期決策歷程入口（2026-12-06～2026-12-10）：** 日本 Transit 供應商排除、Google Routes API 日本限制、方案 B 驗收、#4～#6 人工分鐘／Time Adjustment 契約、使用者糾正與簡化方案，以及 2026-12-10 Time Adjustment 狀態保留／排序解耦／當日路線重整評估，均保留於 [M-02 主檔](active/M-02-map-evidence-gap-and-minimal-proof.md) 的日期標題紀錄；排序後 `order-preview` 已核准移除，Time Adjustment 狀態保留與每日路線重整已另行核准、實作、驗證並隨 V3.11.28 正式發布。原提案、CORRECTED／SUPERSEDED、核准內容及驗收證據均以該主檔為準。索引不重貼快照，避免與主檔分叉。其他 ADR 的現行階段紀錄以主檔連結之階段文件為準；只有階段紀錄經核准歸檔後，才由 `history/` 原檔及主檔更新後的連結追溯。

## 資料夾清理檢討（2026-12-22）

- `.release`（初始約 123.84 MB）與舊離線救援原始碼 `tools/offline-itinerary-rescue` 已依使用者核准移除；事故調查與復原經過保留於 `docs/archive/v3.9.7/38_V3.9.7_每日行程版本歷程與復原操作.md`、`39_V3.9.7_完整資料快照與救援匯入方案.md`，現行操作入口 `docs/15_資料復原與離線救援操作.md` 已標示退役狀態。
- MAPCODE 封裝來源目錄仍保留至測試完成；`.worktrees` 及其他大型產物尚未檢討。
- `tmp/` 部分歷史資料依使用者 2026-12-22 核准清理：已刪除已結案的 seed candidate JSON、V3.11.32 部署 SQL 備份、local PostgreSQL dump、connection-storm 歷史觀測、updateTrip race 歷史輸出、BUG2 歷史 evidence、weather probe、未成功執行的 P0 setup 及無用途的 lease fixture。T-01 `trip-editor-daycount-cas-isolation-*` 169 個 run 目錄（339 files，約 26.88 MiB）明確依使用者指示完整保留，未檢查、未篩選、未刪除。剩餘 `tmp/` 僅含 T-01 run 證據；未 commit／push、未操作資料庫或部署。

## 有效決策

| ID | 決策／工作 | 狀態 | 目前階段／下一步 | 權威主檔 |
|---|---|---|---|---|
| [UI-01](active/UI-01-itinerary-usability-improvements.md) | 行程交通入口、Transit 失敗提示、照片拖拉上傳及全站回頂端 | Accepted；V3.11.25 已發布 | Android／手機實機回歸尚待驗收；未驗收前不標示 PASS。 | [UI-01](active/UI-01-itinerary-usability-improvements.md) |
| [UI-02](active/UI-02-trip-intro-cover-and-mobile-itinerary-improvements-plan.md) | 旅程首次進入封面介紹與行程介面改善（瀏覽器註解 1～5，含後續行程 UI 微調） | In Progress；V3.11.34 已正式部署；2026-12-17 使用者回報封面預覽、景點卡片圖片預覽框尺寸、自行上傳照片顯示及既定封面載入／權限 UI 驗收均 PASS | 不同真實登入角色的完整上傳／更換／移除／重新載入權限端到端及私人旅程未授權讀取仍依 UI-02 §9 追蹤。 | [UI-02](active/UI-02-trip-intro-cover-and-mobile-itinerary-improvements-plan.md) |
| [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) | 每日行程與編輯旅程共用 Trip Lease | Accepted；Implementation Completed | 已結案；決策仍有效，修訂須另行核准。 | [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) |
| [ADR-002](active/ADR-002-card-save-screen-flicker.md) | 卡片保存穩定性與登入身份生命週期 | Accepted；S1／S2 已結案 | W／M／S／T 調查依下方專線索引與 §14 工作定義推進；不得重查已排除的 43 次 Save RPC 或重跑 T0–T8。 | [ADR-002](active/ADR-002-card-save-screen-flicker.md) |
| [ADR-003](active/ADR-003-weather-interval-forecast.md) | 行程卡片時間區段天氣預報 | Accepted；V3.11.7 已發布 | 保留正式登入 Session 天氣刷新及 Android standalone 更新接管回歸；不重跑已 PASS 的 A／B／C。 | [ADR-003](active/ADR-003-weather-interval-forecast.md) |
| [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) | 交通資訊映射至自駕須知與雙頁獨立排序 | Accepted | 本機 CRUD 入口已驗證；仍需保存／編輯／刪除、reload、跨裝置讀回及實機驗收。 | [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) |
| [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) | PWA 接管執行記錄、更新準備效率計時、診斷匯出及管理者入口 | Accepted；2026-12-10 增補計時診斷核准 | S5 尚未整體 Exit PASS；依 S5 文件完成 Android standalone 實機驗收；更新準備效率計時依 ADR-005 新增核准範圍實作與驗證。 | [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) |
| [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) | 卡片地點變更後重新估算相鄰路段 | Accepted（僅核准行為與方向） | 實作前仍須完成 revision 保護、部分失敗及 CAS 競爭處理評估；程式修改另需授權。 | [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) |
| [ADR-007](active/ADR-007-immediate-itinerary-image-cleanup.md) | 行程景點照片與旅程封面更換／移除／旅程刪除後立即清理 | Accepted；8 筆 migration 已於 2026-12-15 套用正式環境；正式 ACL 維持已核准設定；2026-12-17 BUG041／042／043 手機實機驗收 PASS | 正式 DB／Storage 唯讀盤點完成：8 筆 itinerary-covers、2 筆 expense-attachments 未被現行 DB 引用，尚未刪除；不同真實登入角色完整 UI E2E 仍待驗。詳見 ADR-007 §8–12。 | [ADR-007](active/ADR-007-immediate-itinerary-image-cleanup.md) |
| [M-02](active/M-02-map-evidence-gap-and-minimal-proof.md) | Map 遺留問題、新發現缺陷與功能驗收 | MapCode 單一 `mapCode` 契約、型別／同步 merge-conflict、卡片即時顯示及 request lifecycle 修正已完成；2026-12-22 高松站重新轉換失敗已確認根因為 `toFixed(6)` 在十進位中點座標 `34.3506795` 的 binary floating-point 取整差異，Mapion 實際選單座標正確但被 Bridge 誤拒；已獲授權完成十進位 BigInt 六位小數量化修正，正／負中點及相鄰邊界測試通過；手機卡片保存與桌面重新取座標故障回歸已補，MapCode contracts 28/28、prototypes 27/27 PASS；真實 Mapion Headless 高松站中點座標成功回傳非空 MAPCODE，完整紀錄見 M-02 最新執行紀錄；2026-12-22 已重建 Host／Runner／Bridge，桌面安裝器升級為 1.1.0；單一 Setup.exe 已直接取代 `public/downloads/Travel-Companion-MapCode-Setup.exe` 舊檔（16,216,780 bytes，SHA-256 `F349C2919F102F4EF23150A999720FE2D346E0E4BFC2C3EC6D366167B955F387`），桌面 installer contract 10/10 PASS；實際升級安裝與實機驗收待執行。2026-12-22 管理模式轉換中提示已移至 MAPCODE 本文操作列左側，管理 footer 操作欄位不變，排序模式維持原行為；UI／layout 14/14、MapCode contracts 26/26、完整 build PASS。2026-12-22 真實本機 Chrome Extension → Native Messaging → Mapion → 測試資料庫保存／重載讀回 E2E PASS，測試轉換碼 `553 075 767*74`。安裝器使用 Inno Setup 7 與 Extension `{app}\\extension` 安裝路徑；安裝後只嘗試開啟 Chrome 擴充功能頁、不自動開啟檔案總管，完整路徑複製到剪貼簿。2026-12-22 使用者核准安裝完成提示與 PWA 下載引導文案並已更新；MapCode contracts 24/24、prototypes 25/25、desktop installer contract 10/10 PASS，完整 `npm run build` PASS。2026-12-22 最新安裝引導改為系統模態兩階段提示及 Chrome `--new-tab`；`npm run build:all`、installer contract 10/10 PASS，新 Setup.exe 16,214,159 bytes，SHA-256 `31569BBA8B79F18E796E88B959CBF2E10FF258DF9A5318C5C220B7E935778C28`，已更新至既有 public/downloads 並核對 dist hash 一致；重新安裝實機驗收待使用者執行。DEV Vite `http://localhost:5174/Travel-Companion/` 已啟動（HTTP 200、3.11.36）。實際重新下載及安裝後 Chrome 引導／MapCode 實機驗收待使用者執行。新版安裝後 Chrome 引導實機驗收待使用者重裝確認；本次調查 Patch 識別碼 `MAPCODE-PATCH-2026.12.21-01`（完整執行與驗證紀錄詳見 M-02 最新 execution record）；2026-12-23 MAPCODE 手動輸入規格 Accepted：基碼分段為 Zone（0～4 位）＋Block（3 位）＋Unit（3 位），手動輸入 Zone 上限採 1170（依使用者實測；DENSO 公開頁記載日本 1,162 個 Zone，不能直接推算最大編號 1161）；Block／Unit 各為 000～899；Zone 不可省略，手動輸入強制為 `Zone Block Unit` 三組完整格式，每段之間一個半形空格。全形數字／星號即時轉半形；HR 延續 Mapion UI 的 `*` 後 1～2 位、每位 0～8 輸入限制。所有來源 MAPCODE 均須連結 Mapion 以完整碼值搜尋。手動碼優先並抑制自動轉換。2026-12-24 純文字模式手動 MAPCODE 輸入框及卡片 Mapion 連結顯示缺陷已修正，MapCode contracts 42/42 PASS、使用者瀏覽器實機驗收 PASS；完整 build／commit／push／部署尚未執行。2026-12-23 使用者已授權三項功能實作；MapCode contracts 37/37、TypeScript／ESLint 與完整 build PASS，未部署；本次已固定 V3.11.37 候選版號，待完成 Git commit／push，使用者本機驗證後再決定發布時間。2026-12-24 Accepted amendment：保留原文字僅清除 Place 與自動／來源不明 MAPCODE，保留並顯示手動 MAPCODE 的 Mapion 連結；複製卡片完整沿用 Place、mapCode 與 mapCodeSource，不重複轉換；詳見 M-02 同日 amendment。 | 唯一旅程啟用條件 selfGuided + JPY；卡片保存後有效 WGS84 才背景轉換，持久化 Mapion `mapCode` 及可選來源 `mapCodeSource`，不持久化轉換狀態。雲端新增／清除與本機其他欄位並行保留，雙端不同碼值走單欄位衝突。成功回寫且確認最新卡片 mutation 套用後，卡片 UI 即時顯示本次保存碼值；失敗提示及 request lifecycle 已修正。手機端既有 Accepted UX：正常保存卡片並顯示「請在電腦版瀏覽器下再次嘗試」連結，點擊觸發當前裝置重試；不遠端控制其他裝置。桌面安裝引導 M-02-MAPCODE-INSTALL-01 已 Accepted；固定 Extension ID、Manifest V3 Extension／Service Worker、Windows Native Host／Runner／Bridge 三個免 Node EXE、HKCU installer／uninstaller 及 PWA 單一 EXE 下載入口已完成本機建置。ZIP 交付入口及舊 public ZIP 均已於 2026-12-22 淘汰。2026-12-22 真實本機 Chrome Extension → Native Messaging → Mapion → 測試資料庫保存／重載讀回 E2E PASS；新版安裝器改將 Extension 放於 `{app}\\extension`，安裝後只嘗試開啟 Chrome 擴充功能頁、不自動開啟檔案總管；完整路徑複製到剪貼簿。前一版 Setup.exe 為 16,213,242 bytes；2026-12-22 追加修正 post-install VBScript UTF-16 LE 編碼及 build-host dist 清理，`npm run build:all` 與 desktop tests 10/10 PASS。最新 Setup.exe 為 16,216,554 bytes，SHA-256 `581AB19892C6DF58C9B5BEAA491518CE8446572B77371C2872F2581B082D9250`，public/downloads 與 dist 一致；實機重新安裝及 Chrome 引導驗收待確認。安裝後 Chrome 引導尚待使用者重新安裝實機驗收；2026-12-22 景點卡片 MAPCODE 清除生命週期與顯示位置修正，本機完整 build PASS；追加修正首頁卡片空白 footer，MAPCODE／重試／轉換中共用本文操作列，首頁不再渲染空白底部欄位，管理模式 footer 僅保留原管理操作欄位、排序模式 footer 保持原樣；MapCode contracts 26/26 PASS，瀏覽器畫面待使用者確認；尚未部署。詳見 M-02 最新 execution record。 | [M-02](active/M-02-map-evidence-gap-and-minimal-proof.md) |
| [DIAG-01](active/DIAG-01-shared-diagnostics-architecture.md) | 共用診斷架構 | 部分 Accepted | 依主檔核對仍待完成的 Edge log 可用性、正式查閱及實機驗證；不重做已 PASS 的本機整合項。 | [DIAG-01](active/DIAG-01-shared-diagnostics-architecture.md) |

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
