# Travel-Companion 決策總索引

本文件是持續有效工程決策與工作進度的唯一總入口。開始相關工作時先讀本索引，再讀本次相關 ADR 主檔及依目前階段／工作需求選出的附屬文件；不得全量載入所有 ADR／階段附件。索引只維護狀態、階段、下一步、阻塞、載入條件及連結，詳細內容與證據留在各權威文件。

**跨對話續行：** 新對話／Agent 看到此索引列有 Accepted／進行中工作時，應依其下一步直接恢復並執行未完成工作，不得只做 startup status、要求手動交接 UUID、重複規劃或重跑已完成切片。執行規則及權限界線見根目錄 [AGENTS.md](../../AGENTS.md)「跨對話未完成工作自動續行」。每個切片即時保存階段紀錄並同步本索引，讓 repository 成為可接續的工作狀態來源。

## 有效決策與進度

| ID | 決策／工作 | 狀態 | 目前階段 | 下一步／阻塞 | 權威主檔 |
|---|---|---|---|---|---|
| [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) | 每日詳細行程與編輯旅程共用 Trip Lease 的互斥編輯協調 | Accepted（決策持續有效）／Implementation Completed（2026-11-24） | **原 S1／S2／S3／S4 均 Exit PASS；2026-11-24 核准新增範圍亦完成實作、自動化驗證及使用者人工 UI 驗收，Exit PASS。** | **已結案，無待辦。實作結案不代表 Accepted 決策退休；如需修改，須先核准 ADR 修訂。歷史階段紀錄由 ADR-001 主檔連結至 `history/`。** | [ADR-001](active/ADR-001-trip-daily-card-edit-lock-scope.md) |
| [ADR-002](active/ADR-002-card-save-screen-flicker.md) | 移除已淘汰的每日行程 Preview／通知／同步衍生機制，並修復卡片保存／畫面穩定性與登入身份生命週期 | **Accepted（既有 S1／S2 Implementation Completed）；使用者 2026-11-27 回報 BUG 1–7 的目前狀態，依各自事件紀錄管理。BUG 3 keyed reservation 已隨 V3.11.8 部署。** | **S1／S2 已結案。Pending Save／Lease cleanup、Weather cache request、Weather stale callback／Pending rebase 的既有修正狀態維持原紀錄；43 次 Save RPC 歷史事件已依使用者決定移出阻塞，不再追查。另有四條定案調查主線 W／M／S／T；W（Weather）已於 2026-12-04 收斂，M／S／T 依本索引「四條主線調查文件」各自的流水號及完成狀態推進；問題定義及既有證據邊界見 ADR-002 階段紀錄 §13／§14。** | **四條主線各自判定：W Weather 新卡片顯示／持久化、M Map 背景估算／API／有效性／持久化、S Workspace API 讀取放大、T Trip Editor 增加天數後首次保存失敗。各線流水號順序、PASS 前置與已建立文件連結，唯一以本索引「四條主線調查文件」列為準；本欄保留共同限制摘要。Workspace 既有正式證據支持 N×N API／RPC 讀取放大，但不支持宣稱 PostgreSQL connection pool 耗盡。BUG039 fresh-cache remount 仍由 [文件 117](../117_Weather_Fresh_Cache_Remount_重複請求BUG調查紀錄.md) 獨立追蹤，不等同 Weather 顯示／持久化主線。不得重查 2026-11-28 的 43 次 Save RPC 或重跑 T0–T8。** | [ADR-002](active/ADR-002-card-save-screen-flicker.md) |
| [ADR-003](active/ADR-003-weather-interval-forecast.md) | 行程卡片時間區段天氣預報（Interval V1） | **Accepted／Implementation Completed（V3.11.7 正式發布；2026-11-26）** | **A、B、C 全數 PASS（2026-11-26）。已驗證資料保護、APP → Edge → DB、時間修改／摘要重算、冷卻保護與自然恢復、Lease 收斂、Console／LocalStorage／UI 邊界；測試 Trip 已還原。Android standalone 更新接管於 2026-11-30 實機 FAIL，仍待根因確認與修正。** | **V3.11.7 已正式部署。正式登入 Session 天氣刷新與 Android standalone 實機更新接管仍為部署後回歸；本次 V3.11.12 trace 顯示新 Worker installed／waiting，SKIP_WAITING 後 handoff 15 秒 timeout，手動恢復後 30 秒 worker-ready timeout。詳見 [V3.11.12 更新接管失敗證據](active/ADR-002-2026-11-30-route-flicker-diagnostics.md) §10 與文件 112 §7.4。** | [ADR-003](active/ADR-003-weather-interval-forecast.md) |
| [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) | 交通資訊映射至自駕須知與雙頁獨立排序 | **Accepted（2026-11-27，已依 Product Owner 澄清管理邊界）；映射／雙排序使用者確認通過；原生卡片 CRUD 修正已實作** | **根因：isSpecialInfoPage 一刀切隱藏 CRUD，連原生卡片也被鎖住。現已按來源區分：原生自駕卡片可 CRUD，交通映射卡片唯讀。本機瀏覽器唯讀 UI 已確認新增入口、原生 CRUD 控制及映射卡片唯讀；未執行資料保存／刪除。** | **下一步：實際保存／編輯／刪除驗收、reload 與跨裝置讀回、實機 UI；已隨 V3.11.10 正式部署，但實際保存／reload／跨裝置與實機 UI 尚待補驗。V3.11.8 其他部署後待驗項目仍未結案。** | [ADR-004](active/ADR-004-other-info-mirrored-view-order.md) |
| [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) | PWA 接管執行過程記錄、診斷匯出與管理者入口 | **Accepted（2026-11-30；2026-12-02 核准有界人工重新接管／Worker ACK 修訂）** | **S1／S2／S3 EXIT PASS；S4 EXIT PASS；S5 原核准範圍與 2026-12-02 修訂均已實作；V3.11.18 source commit `409229b0b0dcdbfec8ed56c44e02cb93c1799e96`、annotated tag 與 GitHub Pages artifact 已發布（workflow `46887054520` success）。Focused handoff／ACK regression、相關既有 verifier、完整 `npm run build`、全專案 lint 及真實 Chrome generated-Service-Worker lifecycle integration PASS。新增 2026-12-02 使用者實機匯出：V3.11.17 handoff FAIL（15 秒 timeout；後續 bundle confirmation 不證明自動 reload）；V3.11.18 handoff PASS（expected Worker activated，Active／Controller 均指向 expected Worker，controlled 1,376 ms，bundle 3.11.18 confirmed）。原始 JSON 已保存於 S5 證據檔。Android standalone 其餘驗收仍待執行；原始 V3.11.17 timeout 根因未知，S5 尚未整體 EXIT PASS。** | **唯一下一步：使用者於 Redmi Note 17／HyperOS 3 Android standalone 完成剩餘 S5 實機驗收：timeout recovery、完整關閉重開、診斷連續性及 Super Admin 匯出入口；並補齊 Android OS build／Chrome 或 WebView 版本及 standalone 模式證據。多分頁 baseline race 與 V3.11.17 handoff 根因仍未確認。詳見 [ADR-005-S5](active/ADR-005-S5-diagnostic-export-admin-access-implementation.md) 及 [V3.11.18 原始診斷 JSON](active/ADR-005-S5-2026-12-02-v3.11.18-handoff-diagnostic.json)。** | [ADR-005](active/ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md) |
| [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) | 卡片地點變更後重新估算相鄰路段 | **Accepted（2026-11-30；僅核准行為及實作方向，未授權程式修改）** | **方案 C：完成最終 rebase merge 後，丟棄受影響舊估算，重新估算上下相鄰路段，再與卡片修改放入同一份 Pending payload 保存。** | **下一步：依 ADR-006 實作前置條件評估／規劃；確認估算期間 revision 保護、部分失敗及 CAS 競爭處理。程式修改須另行授權。** | [ADR-006](active/ADR-006-card-location-change-route-reestimate.md) |
| **[異常旅程資料修復](../09_待辦事項_TODO.md)** | **日本九州 Static Seed → 沖繩 Static→Dynamic** | **COMPLETED（2026-11-26）** | **九州及沖繩實機驗收全數通過：新增／刪除／編輯卡片、共用資料、私人資料、其他資料及帳本均正常；九州景點照片正常顯示。** | **已結案，無剩餘待驗項目。資料修正及文件均已同步 develop／main；四國相關正式旅程及 fixture 未觸碰。** | [TODO](../09_待辦事項_TODO.md) |

## ADR-002 階段與證據紀錄

| 紀錄 | 文件 | 狀態／用途 | 下一步／阻塞 |
|---|---|---|---|
| V3.11.7 新事件調查與修正 | [新事件調查與歷史事件證據](active/ADR-002-V3.11.7-regression-investigation.md)／[Weather cache 修正紀錄](active/ADR-002-2026-11-29-weather-cache-fix.md) | **保留原技術調查、歷史 log 與測試證據。2026-11-28 的 43 次 Save RPC／35 次 Weather POST 依使用者 2026-11-30 決定列為歷史，不再追查或阻塞；原始數據僅供未來新事件比對。T0–T8 未重現 PostgreSQL connection storm，但確認保存後存在 HTTP／RPC hydration 讀取放大，後續可獨立優化。** | **本機真實 React Hook + Supabase Auth／Lease／Save RPC 動態重現 PASS：cleanup 先 Release 可重現 Save 403／42501；先等待 waitForPendingItinerarySaves() 再 Release 則 Save 200。正式 logs 僅限 A（2026-11-27 10:25:08 UTC）及 B（16:38–16:45 UTC），不擴大時間窗；正式 Trip／client／page identity 缺失，該事件已列為歷史且不再追查。2026-11-29 Weather cache 修正及其部署狀態見補充紀錄。已完成 helper-level rebase regression（非重疊欄位合併／同欄位 conflict，P0 PASS）。Weather stale callback／Pending rebase 最初曾在真實 React Hook + ItineraryPage integration harness 重現舊 Card A snapshot 回寫；後續修正已提交 `ad6601d`，包含 Pending source revision guard、操作起始 edit base rebase 與 Weather card-level target guard。後續整合回歸、caller matrix、TypeScript／ESLint／production build 均有 PASS 紀錄，並包含於 V3.11.11、V3.11.12、V3.11.13 發布版本。程式修正與部署完成；獨立 Android E2E 尚未提供，不列為未部署阻塞。正式 2026-11-28 的 43 次 Save RPC 已列為歷史事件，不再追查；原始數據僅供未來新事件比對。Realtime invalid-filter、Route caller、workspace N×N、Other Info 資料問題保持獨立，不併入本次根因。原定針對 43 次歷史事件補做 caller／Weather eligibility 擷取已取消；未來僅在既有追蹤程式或新事件出現新的異常證據時，另建事件紀錄，不回頭重啟本次歸因。** |
| 2026-11-30 BUG039 Weather fresh-cache remount | [BUG039 唯一進度主檔](../117_Weather_Fresh_Cache_Remount_重複請求BUG調查紀錄.md) | **診斷實作與本機 APP → Edge → DB 整合驗收 PASS（2026-11-30）；前端 Debug＋既有 Edge 結構化日誌雙層追蹤及共享 correlation ID 已完成，Daily／Interval cache hit、provider refresh、Lease busy、retry、reload/remount 均已受控驗證。** | **已確認：reload/remount 後 4 張成功 LocalStorage 快取卡片被重用，不再呼叫 Edge；只有 2 張 Lease busy 且沒有成功 weather 的卡片再次 invoke，Lease 阻止重複 Open-Meteo HTTP。DEV StrictMode mount 重複已由 in-flight Promise 去重。程式修正已隨 V3.11.14 部署，`weather-forecast` Edge Function ACTIVE v17；正式 Android PWA 尚無新的成功快取重複 invoke 樣本，不宣稱正式效益已量化。若正式 Android PWA 仍觀察成功快取卡片重複 invoke，僅補該實機同一操作的前端 correlation events 與 Edge logs；不擴大調查。詳見文件 117 §15–16。** |
| **四條主線調查文件（唯一編號與完成狀態入口）** | **W Weather／M Map／S Workspace／T Trip Editor；W 線已於 2026-12-04 收斂（W-01／W-02 PASS，W-03 僅保留結案摘要，不再執行原定分片）。M／S／T 各自主線依流水號順序執行，同一主線前一份 PASS 才能開始下一份。跨主線依明確依賴條件判定，不設全域串行門檻：S-01-A 可先盤點既有 Workspace 證據；涉及 W／M 交叉歸因的 S-01 項目及 S-02 Weather／Route 矩陣，須引用 W-01／M-01 結果。所有計畫文件一次建立，後續不得邊調查邊擴張或臨時新增分片。** | **M-01-A／B／C／D／E 均 COMPLETE，M-01 整體 PASS。M-01-D 已在同一 V3.11.20 runtime 取得同一 estimateRef／operationRef 的 Estimate-specific Cloud hydration equality：comparable=true、readbackMatched=true、origin／destination key 相符、expiryValid=true；另有正式 Supabase 唯讀 snapshot 交叉核對。M-01-E 為有界分類：可觀察的 V3.11.20 操作確認 1 次前端 Route invoke、1 筆 Edge POST、1 次 Provider attempt，未發現多餘／重複請求；舊版 unknown 明確保留，不作全歷史零異常保證。M-02 尚未啟動，待使用者另行指示。詳見 [M-01](active/M-01-map-route-request-validity-persistence.md)。T-01 §9 已完成 TDD-01～20 逐項 coverage mapping；TDD-01～20 的發布前自動化 coverage 全數 PASS，五項原 PARTIAL 已補齊。`editorOwned` localStorage ownership 修正原先只依賴 Hook memory ref、reload 後遺失的 Editor Pending 保護；Cloud version read 前移至 Pending 建立前，沿用單次 RPC。跨 Session remote conflict＋reload＋Editor explicit retry Hook/Fake Cloud scenario 已於 2026-12-04 本輪實際執行 PASS；舊 Chrome timeout 本輪未重現，舊失敗缺 stderr，根因不能確證。lint、app/node TypeScript、production bundle/PWA、完整 build 與指定 focused tests 均 PASS。T-01 尚未 Exit PASS。V3.11.20 正式 Session 新增 1 天、再新增 2 天及刪除 3 天均保存成功（version 25→28），Pending 與 UI 正常；第二次新增不是同目標重試。正式 Supabase readback、正式 Session 同目標重試、真實兩裝置 Lease／操作及 conflict UI parity 尚未完成；TDD-19 自動化 PASS，不要求人工製造故障。V3.11.19 原始首次失敗根因仍 UNKNOWN；T-02／T-03 不得開始。詳見 [T-01 §9.6–9.8](active/T-01-trip-editor-first-save-after-day-increase.md)。** | **M-01 已 PASS，無剩餘 M-01-D 驗證待辦；M-02 尚未啟動，待使用者另行指示。M-01-E 的歷史 unknown 保留為有界限制，不影響本輪完成判定。T-01 §9 已完成 TDD-01～20 逐項 coverage mapping；TDD-01～20 的發布前自動化 coverage 全數 PASS，五項原 PARTIAL 已補齊。`editorOwned` localStorage ownership 修正原先只依賴 Hook memory ref、reload 後消失的 Editor Pending 保護；Cloud version read 前移至 Pending 建立前，沿用單次 RPC。跨 Session remote conflict＋reload＋Editor explicit retry Hook/Fake Cloud scenario 已於 2026-12-04 本輪實際執行 PASS；舊 Chrome timeout 本輪未重現，但舊失敗缺 stderr，根因不能確證。lint、app/node TypeScript、production bundle/PWA、完整 build 與指定 focused tests 均 PASS。T-01 尚未 Exit PASS。V3.11.20 正式 Session 新增 1 天、再新增 2 天及刪除 3 天均保存成功（version 25→28），Pending 與 UI 正常；第二次新增不是同目標重試。正式 Supabase readback、正式 Session 同目標重試、真實兩裝置 Lease／操作及 conflict UI parity 尚未完成；TDD-19 自動化 PASS，不要求人工製造故障。V3.11.19 原始首次失敗根因仍 UNKNOWN；T-02／T-03 不得開始。詳見 [T-01 §9.6–9.8](active/T-01-trip-editor-first-save-after-day-increase.md)。** |
| W Weather 新卡片即時顯示／持久化 | [W-01](active/W-01-weather-new-card-forecast-visibility.md)／[W-02](active/W-02-weather-evidence-gap-and-minimal-proof-plan.md)／[W-03](active/W-03-weather-causal-chain-final-synthesis.md) | **CLOSED（2026-12-04）：W-01 PASS、W-02 PASS；W-03 原定四個分片不執行，改以結案摘要記錄已確認結果、非阻塞未知與重啟條件。** | **無待辦。若新故障重現，直接依 W-02 最小取證方案處理；不重跑既有調查。BUG039 仍由文件 117 獨立追蹤。** |
| S1 Preview／Journal 拆除與卡片穩定性 | [ADR-002-S1](history/ADR-002-S1-root-cause-investigation.md) | **已歸檔（2026-11-26）；Exit PASS。** 主要卡片穩定性修正及 Preview／Journal 拆除已隨 V3.11.5 發布；沒有現行 S1 待辦。 |
| S2 登入身份切換與登出生命週期 | [ADR-002-S2](history/ADR-002-S2-auth-workspace-lifecycle.md) | **已歸檔（2026-11-26）；Exit PASS（2026-11-25）。** Step 1–4 完成，S2-01～14 全數 PASS；不重跑。 |
| 新增／刪除畫面跳動影片分析 | [影片證據](history/ADR-002-video-analysis.md) | **已歸檔（2026-11-26）。** 保留影片抽幀、動態量測及程式因果鏈；不是現行待辦。 |

## 共用診斷架構統合設計

| 工作 | 文件 | 狀態 | 下一步／阻塞 |
|---|---|---|---|
| W-01／M-01／T-01 共用診斷架構 | [DIAG-01](active/DIAG-01-shared-diagnostics-architecture.md) | **部分 Accepted（2026-12-01）；Weather Edge Session gating 缺口修正方向及驗收條件 Accepted（2026-12-02）；Edge log 可用性亦待核對** | 已核准共用 v2 envelope／ID 語意、random opaque refs、typed allowlist、10,000-event shared cap、Recorder integrity／partial export、v1／v2 相容性、隱私保護、UI 階段語意、不新增診斷用遠端讀取、保留 ADR-005 S4／BUG039 行為，以及診斷開關主動執行 `startDiagnosticSession`／`stopDiagnosticSession`、Route POST action log 與 Provider attempt 記錄僅在有效 Session 下執行、JSON body correlation、Billing 不主動查詢且無資料時標示 UNKNOWN。**2026-12-02 Weather Edge Session gating 缺口已依 Accepted 方案實作並納入 V3.11.16 DEBUG 正式發布：前端 correlation 與 invocation-local ID 分離，Cron 不取得額外診斷資格；Weather Edge ACTIVE v20、GitHub Pages 已部署，完整 lint／build 與相關 regression PASS。正式資料庫無新增 migration，Secrets／Cron 未變更。有效登入 Session 的自訂診斷 log 端到端查閱、Edge log retention／sampling／查詢完整度與 Android PWA 實機驗收仍待完成。** Supabase Dashboard（Free plan）已確認過去 24 小時 Edge Function Logs 畫面顯示 140 筆、無外部 Log Drain；單筆 `travel-route` POST 502 明細可讀到完整 `execution_id`，並內嵌 1 筆 Function log（boot event），證實平台內 invocation／Function log 關聯入口可用，但尚未驗證自訂 action／correlation log 內容及整體查詢完整度。專案 retention／sampling 仍未確認。targeted version read 已明確不新增。前端／Edge 診斷實作已依使用者後續明確指示完成並提交 `560ea756`；本機 lint/build、Recorder／Weather diagnostics tests 與 Weather Edge tests PASS。原 `travel-route` 23 個 Deno 型別錯誤已修正（`ReturnType<typeof createClient>` 改為明確 `SupabaseClient` 型別別名）；Route／Weather `deno check --cached-only`、相關 Route／Commons regression、完整 lint/build 均 PASS。2026-12-02 補齊 Route Edge diagnostics 自動化測試（4/4 PASS），並修正每次 Provider fetch 缺少獨立 `providerAttemptId` 的問題；本次完整 lint/build、文件連結及 Edge type checks 均 PASS。正式 Edge deploy 已完成：`travel-route` ACTIVE v23、`weather-forecast` ACTIVE v19；`WEATHER_DIAGNOSTICS_ENABLED=true` 已設定。Migration ledger local／remote 一致，無待套用 migration，未修改正式 DB 資料。Edge log retention／sampling／查詢完整度、自訂 action／correlation log 實際查閱及實機驗證仍待完成。W-01／M-01／T-01 根因調查仍各自 BLOCKED。2026-12-03 DIAG-01 本機整合驗收已完成，並納入 V3.11.19 DEBUG／PATCH 發布範圍；§18.8 記錄缺陷修正及 TDD 證據，版本帳冊記錄本次發布。完整 lint／build、Recorder／Weather／Route tests、Weather Edge 4/4、Deno check、文件連結及 diff check 均 PASS。這只代表 DIAG-01 本輪本機整合驗收，不代表正式 Edge／Android 端到端驗收或 W／T／M 領域根因完成。DIAG-01 本輪暫於 V3.11.19 結束；後續新整合需求待使用者重新下達指令才重新啟動，不自動追蹤 W／T／M 根因進度。M-D3／成功 Save 後新增 readback 明確排除；T-01 §9 產品保存方案仍沿獨立 Proposed 決策管理。2026-12-02 使用者核准 W-01／M-01 本機診斷缺口補齊；程式及本機測試已完成，並隨 V3.11.17 正式部署（weather-forecast v21、travel-route v24）；真實 Session 驗收仍待，兩條根因調查仍 BLOCKED。 |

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
