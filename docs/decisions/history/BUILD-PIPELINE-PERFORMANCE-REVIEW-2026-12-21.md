# Build Pipeline 驗證矩陣與效能審查紀錄

> 歷史狀態：Closed / Archived
> 歸檔日期：2026-12-22
> 停止決定：使用者於 2026-12-22 明確決定不進行後續 Build 驗證項目移出、套件化或 CI 觸發改造。
> 原始審查矩陣：`docs/12_Build_Pipeline_驗證矩陣.md`（曾為未追蹤文件；已將完整盤點、分級、候選方案與效能紀錄保留於本歷史紀錄）。

## 1. 工作目的與最終決定

本工作檢視 Travel-Companion 的 55 個 Build 驗證入口，評估在不降低回歸保護的條件下，是否能減少每次一般 Build 執行時間。

最終決定：**不進行後續移出作業。** 不新增領域 suite，不改寫 `package.json` 的 Build chain，不新增或調整 GitHub Actions／CI path triggers，不刪除或停用任何驗證入口。現行每次 Build 的 55 個驗證入口、兩項 TypeScript 檢查、production build 與兩項 postbuild checks 繼續照常執行。

此決定只終止本輪 Build 瘦身／移出評估的後續實作，不代表取消或弱化既有 Build 驗證政策。尤其 `verify:release-history` 版本號及版本歷史驗證，必須持續保留每次 Build 必跑；PWA 六項硬性驗證與既有 postbuild security checks 亦維持原狀。

## 2. 審查範圍及原始盤點

盤點基準為 Travel-Companion `package.json`（版本 3.11.36）、`AGENTS.md`、55 個 Build 驗證腳本原始碼、現有決策文件及 V3.9.3 建置優化歷史。

| 範圍 | 數量 |
|---|---:|
| Build 內 `npm run` 驗證入口 | 55 |
| TypeScript 檢查 | 2 |
| Production build | 1 |
| Build 前置命令段數 | 58 |
| Postbuild 驗證 | 2 |
| package.json 所有 scripts entries | 114 |

55／55 個 Build 入口均完成原始碼／斷言層級複核。審查按測試實際證據分為靜態契約／架構檢查、純函式／模擬測試、本機整合／工具測試，以及正式／實機驗收邊界。靜態 source assertion 不等於 Browser、PWA、Edge、Supabase、Android 或正式資料端到端通過。

分類數量：A 級明確 Build 硬性閘門 6 項、B 級跨模組／資料／安全風險檢查 23 項、C 級領域回歸候選 25 項；分類依風險與替代觸發可行性，不代表測試深度排序。具體 55 項清單、每項斷言及測試邊界以本紀錄 §6／§7 的保留原始矩陣為準。

## 3. 效能量測環境

- 日期：2026-12-21
- 主機：`HOWARD-NEWPC`
- 專案路徑：`D:\Project\Travel-Companion`
- Node.js：`v22.23.2`
- npm：`10.9.8`
- `node_modules`：已存在
- 量測為同一主機本機執行；未改變專案 Build／CI 設定。

## 4. 現行完整 Build 基線

現行 `npm run build` 連續執行三次：

| 次數 | 耗時 | 結果 |
|---|---:|---|
| 1 | 101.835 秒 | exit 0 |
| 2 | 80.015 秒 | exit 0 |
| 3 | 97.844 秒 | exit 0 |
| 平均 | **93.231 秒** | 三次 PASS |

Postbuild 三次量測：

| 次數 | 耗時 | 結果 |
|---|---:|---|
| 1 | 2.533 秒 | exit 0 |
| 2 | 2.329 秒 | exit 0 |
| 3 | 2.136 秒 | exit 0 |

55 個 Build `npm run` 子項另逐項獨立執行一次，全部 exit 0。獨立命令計時總和為 56.884 秒，包含每個 npm 程序的啟動固定開銷，不能視為完整 Build 可直接節省的時間。

## 5. 受控候選鏈效能對照（僅模擬，未採用）

依原矩陣候選方案，臨時組合保留 33 個驗證入口、兩項 TypeScript 檢查及 production build 的命令鏈；不寫入 `package.json`。另將 22 個一般領域候選各自獨立重跑三次。

| 項目 | 數值 |
|---|---:|
| 一般領域候選入口 | 22 |
| 候選入口三次重跑後平均耗時加總 | 26.713 秒 |
| 保留的驗證入口 | 33 |
| 受控候選鏈第一次 | 55.714 秒，PASS |
| 受控候選鏈第二次 | 55.376 秒，PASS |
| 受控候選鏈平均 | **55.545 秒** |
| 現行 Build 三次平均 | 93.231 秒 |
| 推估差異 | **37.686 秒／約 40.4%** |

此數字只代表在當時主機及相同工作目錄下，執行受控候選鏈相對於現行完整 Build 的觀察值。它不是修改後正式 Build 的 A/B 測試；候選鏈模擬也沒有建立實際 domain suite、PR path triggers 或失敗阻擋機制。因此，37.686 秒／40.4% 僅作歷史評估參考，不得引用為已部署或已生效的 Build 效能改善。

## 6. 關鍵保留條件及候選審查摘要

### 6.1 必須持續保留的 Build 保護

- `verify:release-history`：每次 Build 核對 App／package／lockfile／public metadata／版本歷史，避免版本號漏更新；不得改成 Release Gate only。
- PWA 六項 A 級硬性驗證：依 `AGENTS.md` 維持每次 Build 常駐。
- 兩項 TypeScript checks 及 production build。
- Postbuild `verify:browser-security` 與 `verify:weather-forecast-bundle`。

### 6.2 原審查評估過的候選領域

原矩陣曾提出可能以固定套件及變更觸發方式承接以下項目：Expense、Checklist／Other Info、Photos／Commons、Weather／Route、Diagnostics、Itinerary、Shared UI，以及純 wrapper。這些皆為 Proposed 分析方向，並非獲准移出或停用。

關鍵限制：

1. 候選各自可能包含互補的 assertions、fixtures 或安全／ACL／隱私邊界，不能依名稱或局部重疊直接刪除。
2. 靜態 source guard 與純函式行為測試不是同一證據層級，不能彼此任意替代。
3. 若移出 Build，必須先具備固定 suite entry、完整檔案／migration／Edge／workflow／package 觸發範圍、PR／CI 失敗阻擋與可追溯的 child test 執行結果。
4. 上述替代執行及治理並未實作；本次停止後不再推進該工作。

## 7. 完整原始矩陣保存位置

本文件是本次已停止工作唯一歷史入口，完整保留原始審查矩陣內容，包括：
- 55 項 Build 入口的 A／B／C 分類與逐檔斷言分析；
- 不在 Build 的重要測試入口與測試覆蓋缺口；
- 重疊／聚合關係；
- 原先 domain suite 架構構想與觸發條件；
- PWA、版本驗證、核心資料及安全驗證不得弱化的限制；
- 三次現行 Build、逐項計時及受控候選鏈效能測試數據；
- 本次停止後不進行移出作業的決定。

本文件在 §7 後附完整矩陣原文，作為未來若重新評估時的來源依據；重新評估必須依當時最新的 `package.json`、`AGENTS.md`、測試原始碼及量測重新核實，歷史數字不可直接視為當前基線。

---

## 附錄 A — 原始權威矩陣完整內容

以下保留原始 `docs/12_Build_Pipeline_驗證矩陣.md` 內容（原矩陣檔案曾為未追蹤檔，已確認完整附錄複製雜湊比對一致，後續不再保留獨立矩陣檔）。因本次決定終止後續移出作業，此檔案不再作為有效待辦入口；其內容在此歷史紀錄中持續可追溯。


# Build Pipeline 驗證矩陣與治理評估

> 狀態：55 個 Build 驗證入口已完成原始碼／斷言層級複核與初步分類；本輪未執行測試或 Build，亦未核准修改 `package.json`、測試腳本或 CI。
>
> 盤點基準：Travel-Companion `package.json`（版本 3.11.36）、`AGENTS.md`、Build 中各驗證腳本原始碼，以及既有 V3.9.3 建置優化紀錄。
>
> 最後核對：2026-12-21。本文是持續維護的權威盤點文件；每次 Build／scripts 變更後應同步更新此矩陣及決策總索引。

## 1. 結論摘要

**目前不建議直接從 Build 移除任何一項驗證。** 主要原因不是所有 55 項都必須永久綁在每次 Build，而是部分項目已有明確 Build 強制規範，其餘若移出，也必須先建立能被持續執行的替代套件與觸發條件。目前尚未證明存在涵蓋這些領域的通用 CI 必跑機制，也沒有本輪 Build 耗時基線，無法量化移動測試可帶來的時間收益。

本輪已核對的數量：

| 範圍 | 數量 | 說明 |
|---|---:|---|
| Build 內 `npm run` 驗證入口 | 55 | 本文件逐項列出，順序與 `scripts.build` 相同 |
| TypeScript 檢查 | 2 | App 與 Node 兩個 tsconfig |
| Production build | 1 | `scripts/build-production.mjs` |
| Build 前置命令總段數 | 58 | 55 + 2 + 1 |
| Postbuild 驗證 | 2 | 不計入上述 55 項 |
| `scripts` 中所有 script entries | 114 | 含 release、資料集、工具等非驗證入口 |

Postbuild 另外執行：

- `npm run verify:browser-security`
- `npm run verify:weather-forecast-bundle`

不得將這兩項與 Build 前置 55 項混算。另有 `npm run lint`，目前既不在 Build 也不在 postbuild。

## 2. 證據與評估方法

### 2.1 已確認事實（FACT）

1. `scripts.build` 以 `&&` 串接 55 個 `npm run` 驗證入口，再執行兩個 TypeScript checks 及 production build；因此前一段失敗會使後續段落不再執行。
2. `scripts.postbuild` 有 browser security 與 weather bundle 兩個獨立驗證入口。
3. `AGENTS.md` 明定 `verify:pwa-update-policy` 每次 Build 必須執行；並明定 PWA 專責行為測試必須留在 build chain，相關政策未經 Product Owner 核准不得任意改動。
4. `AGENTS.md` 也要求 browser security 與 weather bundle 的 postbuild checks 保留，並設定 Weather 正式驗收及診斷資料的安全邊界。
5. 專案過去 V3.9.3 曾將舊版深度驗證分級移出 Build，保留個別可執行入口、核心檢查及 TypeScript 閘門。這是歷史先例，不等於目前每項可以直接移除。
6. 本次查得 `.github/workflows` 有四個版本專項 Supabase validation workflows（v364、v381、v390、v391）。本輪未找到一個可證明會對所有一般程式修改自動執行完整領域回歸的通用 CI workflow；故不能把「移至 CI」當作現成替代方案。
7. 本次沒有執行完整 Build，也沒有量測 55 項各自或整體耗時；不對 Build 是否過慢、各腳本實際耗時或移出後可節省多少時間作未經測量的結論。

### 2.2 評估判準

每項測試依其實際讀取的驗證程式，辨識其證據層級：

- **靜態契約／架構檢查**：讀取 TypeScript、SQL、設定或 workflow 原始碼並進行斷言。可防止已知契約回退，但不代表真實瀏覽器、Edge、資料庫或裝置端端到端通過。
- **純函式／模擬測試**：以 fixture、fake timers、fake events 或記憶體模型檢查邏輯；可證明特定輸入與生命週期案例，不等於正式服務實際運作。
- **本機整合／工具測試**：可能透過 Vite、Deno、Supabase CLI 或本機 fixture 執行；需另核實環境前置條件及資料副作用。
- **正式／實機驗收**：真實帳號、真實 Android PWA、正式資料或正式外部服務；不能用靜態測試或本機 fixture 取代。

本矩陣對每項的「用途」以已檢視來源可證實的範圍為限。未完整閱讀的腳本會明確標記「依命名／入口初判」，不假裝已驗證其全部斷言。

本次已完成 55 個 Build 入口的「腳本斷言證據層級」原始碼複核：依 `scripts.build` 順序逐項閱讀各腳本，辨識純函式／mock 行為測試、靜態 source／migration contract、混合型與 wrapper。只有讀取腳本或執行局部純函式，仍不能推論已完成 Browser／PWA／Edge／Supabase 真實端到端驗收。逐檔結果見 §3.4 及 §3.5；本輪未執行這 55 項測試。

## 3. 分級結果

### 3.1 A 級：Build 必須保留的明確硬性閘門（6 項）

| Build 序號 | 指令 | 保留理由 |
|---:|---|---|
| 6 | `verify:pwa-update-policy` | `AGENTS.md` 明定每次 Build 必跑；核對 App／package／公開 metadata 版本與更新設定，以及 PWA prompt／precache 政策。這是政策與設定閘門，不取代下列行為測試。 |
| 7 | `verify:v3924-update-handoff` | `AGENTS.md` 指定的 PWA 主動更新與 Worker handoff 專責測試。 |
| 8 | `test:service-worker-handoff` | `AGENTS.md` 指定的 MessageChannel／Worker ACK helper 與 Worker listener 測試。 |
| 10 | `verify:v31011-pwa-reload-confirmation` | `AGENTS.md` 指定的 stable replacement、waiting-only、pending marker 與新頁面確認測試。 |
| 21 | `verify:update-policy` | `AGENTS.md` 指定的更新政策演算法測試；與設定檢查及 Worker lifecycle 測試分工，不是重複測試。 |
| 22 | `verify:v3913-update-race` | `AGENTS.md` 指定的 PWA 更新與 Trip revision 競態測試；保護更新和行程資料修訂間的互動。 |

上述六項是政策明確指定的 Build 常駐集合。其中第 6 項亦是每次 Build 的強制規定。**不得只因測試名稱較舊或 Build 項目數量偏多而移除。**

### 3.2 B 級：目前建議留在 Build 的跨模組、資料、安全與營運風險檢查（23 項）

這些項目沒有逐項寫入 PWA 那種「不得移出」的明文規範，但驗證涵蓋資料完整性、權限、隱私、同步競態、版本發布或外部 API 成本等共用風險。目前尚無已證明可強制執行的替代觸發機制，故建議先留在 Build。

| Build 序號 | 指令 | 已確認／初步驗證範圍 | 初步處置 |
|---:|---|---|---|
| 1 | `verify:adr002-preview-removal` | ADR-002 舊 Preview／Journal 移除後的程式契約與相關同步／刪除邊界。靜態架構檢查。 | 暫留；待 ADR-002 舊架構驗收與替代架構套件完成後再評估。 |
| 2 | `verify:checklist-copy-source-hydration` | 確保 Checklist 複製來源載入共用同一份 cloud Trip snapshot，避免 effect 重複讀取／請求放大。 | 暫留；屬效能與雲端讀取成本保護。 |
| 3 | `verify:release-history` | 版本歷史、App/package／公開版本 metadata 同步。 | 暫留；發布正確性。 |
| 4 | `verify:temporary-route-diagnostics` | Route／Weather 診斷契約、關聯資訊與安全紀錄要求。 | 暫留；診斷工作仍在進行，檔名中的 temporary 不代表可直接刪除。 |
| 5 | `verify:adr005-pwa-diagnostics` | PWA diagnostics 的管理者入口、授權／存取邊界與匯出契約。 | 暫留；權限與診斷隱私。 |
| 14 | `verify:v31012-itinerary-sync` | 行程同步、Lease／CAS／版本邊界及相關靜態與行為斷言。 | 暫留；核心資料同步風險。 |
| 15 | `verify:adr001-s3-app-integration` | Trip Lease、Save RPC、非行程欄位 CAS、daysData 原始資料保留及雲端整合契約。 | 暫留；Trip 寫入與資料保護。 |
| 16 | `verify:v3923-state-resilience` | 多模組狀態復原、離線啟動、Workspace recovery、付款人／Checklist 等恢復案例。 | 暫留；跨模組狀態復原。 |
| 17 | `verify:v3922-rc3-data-consistency` | 雲端 snapshot、CAS、tombstone、冪等刪除與估算結果提交一致性。 | 暫留；不可逆資料結果與一致性。 |
| 27 | `verify:v3916-offline-cover-cache` | 離線封面快取、快取清理／容量與圖片資產生命週期契約。 | 暫留；PWA 離線資產與 Storage 生命週期。 |
| 28 | `verify:v3916-offline-revision-personal-book` | 離線 revision 與個人帳本私人資料隔離。 | 暫留；隱私／離線資料邊界。 |
| 29 | `verify:v3917-rc2-sync-boundaries` | Checklist shared/private 與 Other Info 同步邊界。 | 暫留；共用與私人資料不得互相污染。 |
| 30 | `verify:v3917-rc3-sync-authority` | Pending authoritative sync、Checklist／Other Info 權威資料來源契約。 | 暫留；同步權威性。 |
| 31 | `verify:taiwan-bank-exchange-rate` | 臺灣銀行匯率 Edge Function CORS／OPTIONS、config JWT 設定與前端函式名稱契約。 | 暫留；外部 Edge endpoint 與存取設定。 |
| 32 | `verify:v392-production-environment` | Production HTTPS／loopback 拒絕與正式環境判斷。 | 暫留；部署環境安全。 |
| 38 | `verify:trip-lifecycle` | Trip UUID、刪除 tombstone、受保護 Seed、Workspace reconciliation、migration RLS／RPC／fallback。 | 暫留；267 行的跨層生命週期契約。 |
| 40 | `verify:travel-route` | Route Edge 驗證、角色／CORS、reservation SQL／quota、timeout、診斷關聯、前端 request generation race。 | 暫留；外部路線 API 成本與併發／授權風險。 |
| 41 | `verify:v390-place-photos` | 舊景點照片 endpoint、分頁／導覽、metadata／license、Storage cleanup、migration 與相關安全契約。 | 暫留；不與 Commons 三階段測試視為完全重複。 |
| 43 | `verify:v393-system-usage` | 系統使用資料的 SQL／RLS／安全函式，以及 UI／啟動量測契約。 | 暫留；資料庫安全與系統層級邊界。 |
| 45 | `verify:v397-itinerary-recovery` | 依名稱與既有專項用途，屬 Itinerary recovery 驗證；細節仍應在正式移動前再逐段核對。 | 暫留；恢復／資料安全，來源檢查未完成前不建議移動。 |
| 46 | `verify:v398-trip-version-recovery` | Trip 版本差異與 stale-version recovery。 | 暫留；版本衝突復原。 |
| 47 | `verify:v397-application-snapshots` | Application snapshot、migration／retention／cleanup 與資料保存引用契約。 | 暫留；備份／還原完整性。 |
| 48 | `verify:v3101-weather-forecast` | Weather 前端／Edge／migration／cache／Lease 等跨層契約。 | 暫留；天氣正式鏈路的跨層依賴，靜態 PASS 不等於正式 fresh/stale E2E PASS。 |
| 49 | `verify:weather-request-diagnostics` | Weather 診斷碼、request correlation 與安全資料契約。 | 暫留；診斷與隱私保護。 |

### 3.3 C 級：領域回歸候選（25 項；**完成替代套件與觸發機制前仍暫留 Build**）

這些項目較集中於特定產品領域、UI、圖片、功能行為或輔助診斷。它們是可優先規劃分組的候選，不代表現在可以移出 Build。

| Build 序號 | 指令 | 已確認／初步用途 | 建議替代歸屬（需建立且強制觸發） |
|---:|---|---|---|
| 9 | `test:trip-cover-lifecycle` | Trip cover 日期／狀態、9:19.5 封面與方形卡片圖片區隔、圖片裁切及相關 UI／Storage 契約。 | Trip Cover／Photos lifecycle suite |
| 11 | `verify:v3925-expense-attachment-retry` | Expense 附件失敗重試、離線停止、重試終止狀態。 | Expense／Attachment suite |
| 12 | `verify:v3926-checklist-exit-sync` | Checklist 管理流程退出前的 pending sync 等待。 | Checklist／Pending Sync suite |
| 13 | `verify:v3929-day-button-colors` | 日期按鈕配色、今天／選取與短行程樣式。 | Itinerary UI suite |
| 18 | `verify:v3922-time-preview` | 時間預覽及套用前後契約。 | Itinerary／Time Adjustment suite |
| 19 | `verify:v3920-other-info-categories` | Other Info 分類管理、可見性、排序、自駕鏡像、同步狀態與隱私提醒。 | Other Info suite |
| 20 | `verify:v3919-copy-card-layout` | 跨頁面卡片文案／排版與管理控制項契約；範圍跨多個 UI 區域。 | Shared UI／Copy／Permissions suite |
| 23 | `verify:v3913-commons-batch` | Commons eligible batch 0／3／24／25／48+、buffer、去重、lookahead 上限與來源失敗。 | Commons／Photo Search suite |
| 24 | `verify:v3913-commons-contract` | Commons／Translation batch v2 的 Edge、migration、client/UI 契約與秘密值檢查；含安全斷言。 | Commons／Translation suite（其安全檢查不可刪） |
| 25 | `verify:v3915-expense-mobile` | Expense 手機 UI、Realtime／個人帳本 alias／照片 modal 等跨模組回歸。 | Mobile／Expense suite |
| 26 | `verify:v3916-personal-expense-alias` | 個人帳本付款人 alias 與私人資料邊界。 | Expense／Identity suite |
| 33 | `verify:itinerary-time` | 行程時間資料／時間處理契約。 | Itinerary／Time suite |
| 34 | `verify:itinerary-travel` | 交通路段、Drive／Transit／Walk 及相關行程 UI／保存契約。 | Itinerary／Travel suite |
| 35 | `verify:itinerary-route-refresh` | 行程變更後交通估算刷新／快取與 eligibility 契約。 | Itinerary／Route suite |
| 36 | `verify:itinerary-day-style` | 日期按鈕／行程天數顯示樣式。 | Itinerary UI suite |
| 37 | `verify:itinerary-order` | 行程順序相關 UI／資料契約（本輪未逐段展開所有斷言）。 | Itinerary／Ordering suite |
| 39 | `verify:v370-time-adjustment` | 461 行時間調整算法；涵蓋人工分鐘、午夜、缺地點、已接受站點、估算有效性與日期。 | Itinerary／Time Adjustment suite |
| 42 | `verify:v391:all` | 聚合執行 `verify:v391-cover-photo` 與 `verify:v3912-three-stage`；wrapper 以 `execFileSync(process.execPath, [npm_execpath, "run", child])` 逐一啟動兩個 children，沒有額外 assertion。 | Commons／Photos suite；這是可合併的執行入口，不是額外測試覆蓋。替代 runner 若確實執行兩個 children，可移除重複 wrapper，但不得遺失 child 執行。 |
| 44 | `verify:v394-user-cover` | 使用者上傳封面裁切與 Trip 封面／卡片圖片分離契約；部分裁切 helper 與其他 Cover 測試重疊，但範圍不完全相同。 | Trip Cover／Photos suite |
| 50 | `test:weather-diagnostic-recorder` | Weather 診斷 recorder／IndexedDB 紀錄生命週期。 | Weather Diagnostics suite |
| 51 | `test:route-estimate-diagnostic-context` | Route 診斷 context、TTL／去重／容量及讀回。 | Route Diagnostics suite |
| 52 | `test:weather-request-diagnostics` | Weather 診斷資料保存與安全欄位行為（fake IndexedDB 測試）。 | Weather Diagnostics suite |
| 53 | `test:weather-timezone-eligibility` | Weather 目的地當地時間與預報資格判斷。 | Weather suite |
| 54 | `test:mapcode-contracts` | MapCode card UI／layout、sync contract 與 writeback 測試群組。 | MapCode suite；因 M-02 正在驗收，不可失去強制回歸入口。 |
| 55 | `test:mapcode-prototypes` | Mapion 座標契約、local worker 與 Native Host prototype 測試。 | MapCode Desktop／Native Host suite；需要特別標註平台與安裝驗收邊界。 |

**C 級候選的移動條件**：每個命令都必須指定新的固定套件入口、對應程式／文件變更觸發條件、PR／CI 或 release 必跑時機及失敗阻擋政策。沒有這些條件，只把命令從 Build 移除會使測試變成「仍存在但無人執行」。

### 3.4 本輪逐檔原始碼斷言複核（2026-12-21）

本節記錄本輪實際讀取 script 本體後可確認的斷言層級。**此處的「已複核」代表已靜態讀取測試程式及其明確斷言，不代表本輪已執行測試或通過實際 runtime。** 未列於本節者仍依 §8 標為未完成原始碼審查。

| Build 序號／指令 | 實際測試型態 | 原始碼可證實的重點 | 邊界／評估 |
|---|---|---|---|
| B-1 `verify:adr002-preview-removal` | 靜態 migration／source contract | 確認 revision publisher、DELETE tombstone、Realtime broadcast；移除舊 journal／preview 的 migration／App／Hook references；保留 remote access、access-loss cleanup、conflict gate 與 alertdialog。 | 沒有執行 SQL migration 或 Realtime；是舊架構移除及新保護邊界的 source contract。 |
| B-2 `verify:checklist-copy-source-hydration` | 靜態 source contract | 限定 loader effect 的程式區塊；確認只對 online dynamic Trip 取得一次完整 cloud snapshot，並由每筆 `getTripDetail` 共用，且在 `Promise.all` 前完成。 | 未量測正式請求數或實際網路；可防止 N 倍重複 hydration 的程式結構退化。 |
| B-3 `verify:release-history` | 靜態 metadata／本機 Git repo-state | 核對 app/package/lock/public version metadata、release notes、forceUpdate、minimumSupportedVersion、previous release history；另讀 `git tag --list v*` 並比較最新較舊 semver tag。 | 不觸發發布；結果依本機 Git tags 完整度而定，CI 若使用 shallow checkout 或未抓 tags 可能有環境差異。 |
| B-4 `verify:temporary-route-diagnostics` | 廣域靜態 source contract | 檢查 IndexedDB 診斷 session lifecycle、schema v2、safe-key allowlist、opaque refs、origin/destination pairing、Route caller coverage、cache/readback、TTL／容量、Weather／Edge correlation，並排除 recorder 直接呼叫 Supabase／fetch。 | 範圍跨 UI／service／workspace／Edge；本身不跑瀏覽器或 Edge。名稱的 temporary 不能推論工作已結束，尚須依 ADR-002 的正式清理條件處理。 |
| B-5 `verify:adr005-pwa-diagnostics` | 混合：純函式執行＋靜態 source contract | 真正呼叫 `canUseAdminDiagnostics` 驗證 super_admin 與 signed-out／無 Email／trip_editor／user／guest 拒絕；另檢查角色來源、reload bundle 確認、diagnostic storage fallback、export 不改寫 storage、共用權限 gate。 | 角色純函式案例是真正執行；其餘為 source assertion，未驗證真實登入 session 或 PWA UI。 |
| B-14 `verify:v31012-itinerary-sync` | 混合：純函式／本機狀態測試＋靜態 source contract | 841 行；直接 import itinerarySync、tripReconciliation、itineraryTravel、syncStorage，測試三方 merge、欄位衝突、舊 metadata、路線快取失效、Pending revisions、重試／rebase／resolution、tombstone reconciliation 等大量 fixture。 | 屬核心 domain 行為測試而非單純 regex；仍不等於兩個真實瀏覽器、正式 DB 或正式 RPC E2E。 |
| B-15 `verify:adr001-s3-app-integration` | 廣域靜態 source contract | 讀 workspace、cloud save、Lease、Trip cloud service、App、Itinerary Page；檢查 Trip-level Lease 取得順序、CAS／readback、版本衝突、metadata 更新保留 raw DB `daysData`、權限及清理邊界。 | 檔名含 app-integration，但無真實 App UI／Supabase；不可當正式資料庫整合測試。 |
| B-16 `verify:v3923-state-resilience` | 靜態 source contract＋少量計數斷言 | 檢查離線啟動、state hydration、避免無常態 Health polling、Workspace recovery 狀態，以及 Expense／Checklist 資料處理等多模組結構。 | 未建立 Realtime／Browser 實例；主要是結構 regression。 |
| B-17 `verify:v3922-rc3-data-consistency` | 靜態 source／migration contract | 核對 authoritative cloud snapshot、tombstone、idempotent delete、TripDeletionError stage、migration 與時間調整 estimate materialization 呼叫位置。 | 未執行 migration／RPC；只確認程式與 SQL 文字契約。 |
| B-27 `verify:v3916-offline-cover-cache` | 靜態 source／Vite config contract | 限時 signed URL、Cache API match、`cache: no-store` fetch、mime／size／entry cap、舊 URL 清理、trip/access cleanup，以及 Vite CacheFirst route。 | 沒有瀏覽器 Cache API／Service Worker 實際離線重播；不能視為離線實機驗收。 |
| B-28 `verify:v3916-offline-revision-personal-book` | 靜態 source/UI contract | 核對離線 revision early return、個人帳本 local-only 文案、避免 alert、access-loss shared data cleanup。 | 無真實 offline／登入／localStorage UI 驗收。 |
| B-29 `verify:v3917-rc2-sync-boundaries` | 靜態 source／migration contract | 核對 shared Checklist category 欄位、舊 summary functions 清理、seed hydration refs、共同／私人清單及 Other Info 的雲端同步來源與 UI contract。 | 無實際 DB migration 或跨裝置同步。 |
| B-30 `verify:v3917-rc3-sync-authority` | 靜態 source contract | 核對 pending item id tracking、changed rows write/delete、authoritative refresh、pending／failed/retry 範圍。 | 無實際雲端 request 或 Realtime。 |
| B-32 `verify:v392-production-environment` | 純函式執行 | import production environment 判斷函式，對 loopback、HTTPS、無效 URL、process env 與 env file precedence 執行案例。 | 沒有呼叫 production endpoint；是環境判斷單元測試。 |
| B-38 `verify:trip-lifecycle` | 混合：純函式／localStorage mock＋靜態 SQL/workflow contract | 執行 Trip ID、reconciliation、tombstone filter、protected seed、pending itinerary state 案例；另讀 migration、RPC、fixture SQL、workflow。 | 不連線 Supabase；SQL／RLS 權限仍僅靜態讀取。 |
| B-40 `verify:travel-route` | 混合：Edge validator 純函式＋靜態 Edge／SQL contract | 執行 Place／時間／日期／duration／transit vehicle validators；另檢查 auth、role、CORS、reservation migration、diagnostics／quota 等。 | 不呼叫 Google Routes、Edge deployment 或實際 SQL；不等於 Route E2E。 |
| B-41 `verify:v390-place-photos` | 混合：metadata／cleanup helper 行為＋靜態 Edge／migration／workflow | 驗證 photo metadata、拒絕危險 URL／過大檔案、跨日 copy 引用、最後引用刪除及 sanitizer；另核對舊 photos endpoint、Commons、Storage RLS、workflow。 | 未實際上傳／刪除 Storage object，SQL／workflow 未執行。 |
| B-43 `verify:v393-system-usage` | 混合：summary parser 純函式＋靜態 migration/UI contract | 執行 system usage summary parser 合法／非法資料；檢查 private table/RLS/function 權限、啟動量測及 modal keyboard accessibility。 | 不查正式 system usage 資料，不執行 SQL 或真實 UI。 |
| B-45 `verify:v397-itinerary-recovery` | 混合：sessionStorage mock＋靜態 migration／App／workspace/admin-tool contract | 核對 day history table 限制與 advisory lock、external return trip/day 消費一次、Other Info shortcuts、admin restore compare-and-check 操作。 | 僅在記憶體 sessionStorage mock 測 return context；不執行備份復原 SQL 或管理工具。 |
| B-46 `verify:v398-trip-version-recovery` | 混合：真實 repository utility behavior＋靜態 service contract | 執行 stale version recovery eligibility、只 retry 一次、真正跨裝置衝突不 retry、非版本錯誤不額外讀雲端等案例。 | 透過 injected fake adapters／fixture，不是正式 Supabase concurrency test。 |
| B-47 `verify:v397-application-snapshots` | 靜態 migration／admin-tool/service contract | 核對 application snapshot tables、選定資料表、checksum、retention、ACL、pre-restore tool、deferred storage cleanup／object references。 | 不建立／還原 snapshot，不刪 Storage，不跑 migration。 |
| B-48 `verify:v3101-weather-forecast` | 跨模組靜態 source／migration/config contract | 檢查 Weather UI、cache、timezone、Edge、quota／Lease、migration、schedule、ACL 與 Supabase config。 | 沒有 Edge runtime、SQL 或 provider 呼叫；不可稱正式 Weather E2E。 |
| B-49 `verify:weather-request-diagnostics` | 靜態 source/privacy contract | 核對 diagnostic safe fields、opaque correlation、provider response stage 與禁止儲存敏感資料的邊界。 | 不跑真實 Weather request；動態 recorder／IndexedDB 證據由其他 test script 補足。 |
| C-9 `verify:v3925-expense-attachment-retry` | 靜態 source contract | 核對自動重試 5 次／3 秒、離線立即停止、只重傳失敗項目、最終 failure 寫入、UI 顯示 attempt count。 | 未模擬實際網路或附件 Storage；非 upload integration test。 |
| C-12 `verify:v3926-checklist-exit-sync` | 靜態 source contract | 核對管理流程 exit 共用函式、等待 in-flight sync、卸載／visibility hidden 的 flush 邊界。 | 無 React render、Promise race 或跨裝置驗收。 |
| C-13 `verify:v3929-day-button-colors` | 純函式執行 | import `getItineraryDayButtonClasses`，執行 1／2／3／5 日、today／selected／first／middle／last 等 class 組合斷言。 | 驗證 class output，不是實際 CSS render／viewport screenshot。 |
| C-18 `verify:v3922-time-preview` | 靜態跨模組 source contract | 檢查時間調整 helper 呼叫、納入交通計算、Preview UI 移除／替代、套用／取消、保存 gate、remote conflict check。 | 沒有實際執行 time preview 演算；與 V3.7.0 演算純函式測試分工。 |
| C-19 `verify:v3920-other-info-categories` | 靜態 source／migration contract | 檢查自訂分類、顯示隱藏、排序草稿、恢復預設、自駕鏡像／獨立排序、敏感資料提醒與欄位 migration。 | 沒有 DB migration／UI browser interaction。 |
| C-20 `verify:v3919-copy-card-layout` | 靜態跨頁 UI/copy/accessibility contract | 檢查行程、登入、安裝、Checklist、帳本、匯率、裁切、更新文案與控制項。 | 字串／class regex 對語意與真實排版證明有限，適合按領域聚合而非視為 E2E。 |
| C-23 `verify:v3913-commons-batch` | 純函式執行 | import `buildCommonsEligibleBatch`；執行 0／3／24／25／48+、buffer、cursor、rank、去重、lookahead cap、來源 timeout/failure fixture。 | 有效 domain unit suite；不呼叫 Wikimedia。 |
| C-24 `verify:v3913-commons-contract` | 靜態 Edge／client／SQL／UI/security contract | 檢查 Translation API secret 僅在 Edge、RLS revoke、batch v2／session token／UI，以及遞迴 `src` secret 名稱洩漏掃描。 | 不呼叫 Google Translate／Wikimedia，migration 不執行。安全檢查不可因屬 C 級而移失。 |
| C-25 `verify:v3915-expense-mobile` | 靜態 SQL／Realtime／UI contract | 檢查 Expense Realtime publication、事件 lifecycle、不做 30 秒輪詢、mobile modal scroll lock、square/portrait crop。 | 無實機 mobile viewport 或 Realtime server。 |
| C-33 `verify:itinerary-time` | 混合：時間純函式＋靜態 UI contract | 執行全半形時間、格式正規化、無效區間、排序；另檢查輸入欄位／IME composition／alertdialog。 | 不做 DOM/browser interaction；可歸 Itinerary time unit/UI suite。 |
| C-34 `verify:itinerary-travel` | 混合：多個 utility behavior＋廣域 UI/workspace source contract | 執行 travel distance/duration、segment eligibility、manual/transit、cache、URL、delete/copy/save 邊界等；並核對 UI 與 workspace save/Lease diagnostics。 | 與 order/route refresh 有相鄰責任，但包含跨 UI/workspace transaction guard，不能只依名稱去重。 |
| C-35 `verify:itinerary-route-refresh` | 混合：route refresh utility＋UI integration contract | 執行 cache hit 不呼叫 resolver、Drive/Walk refresh、manual Transit bypass、partial failure、eligibility；靜態檢查 UI refresh lease/save/diagnostic。 | 不是 Edge/Google API E2E。 |
| C-37 `verify:itinerary-order` | 純函式執行 | 執行穩定 ID、舊 metadata 保留、reorder/move、路線快取失效、copy、跨日複製排序、MapCode 不沿用、cover photo ref 保留。 | 與 itinerary-travel 相鄰但重點為 item ordering/copy data utility，非重複。 |
| C-39 `verify:v370-time-adjustment` | 大型純函式 domain suite＋靜態 UI contract | import time-adjustment engine；涵蓋人工分鐘、未知地點、無效範圍、午夜、同地點、skip、已接受時間、上下游重算、估算 materialize 與日期。 | 461 行實質行為測試，不應視為只為舊版本保留的淺層 source check；與 `verify:itinerary-time`／V3922 preview 有互補範圍。 |
| C-42 `verify:v391:all` | Wrapper／child orchestration | `execFileSync` 以目前 Node 與 `npm_execpath` 依序執行 `verify:v391-cover-photo`、`verify:v3912-three-stage`。 | Wrapper 不增加 assertions；兩個 children 仍各自承載 cover crop helper 行為及 Commons 三階段靜態契約。 |
| C-44 `verify:v394-user-cover` | 混合：裁切／metadata helper 行為＋靜態 UI/service contract | 執行 crop geometry、zoom clamp、metadata accept/reject；靜態檢查 Trip portrait cover 與 attraction-card square photo 分離、WebP upload／renderer。 | 與 V391 crop helper 有交集，但 V394 對使用者上傳及兩種圖片規格分離有額外覆蓋。 |
| C-50 `test:weather-diagnostic-recorder` | Vite SSR module＋fake browser/IndexedDB 測試 | 建立假的 IndexedDB/localStorage/window/document，透過 Vite `ssrLoadModule` 載入 recorder；驗 session start/stop、schema v2、事件 whitelist／rejected fields、opaque refs、origin/destination correlation、JSON export privacy。 | 不是瀏覽器真 IndexedDB／實機測試；但屬有動態狀態／資料落盤模擬的高價值 regression，不應降格為靜態檢查。 |
| C-51 `test:route-estimate-diagnostic-context` | 純函式／state model tests | 執行 context accumulation/dedupe/consume、cloud snapshot gate、revision match、Trip isolation、capacity、TTL、route estimate equality/mismatch/unknown/provenance。 | 是 Route readback diagnostic 的單元測試，非 DB readback E2E。 |
| C-52 `test:weather-request-diagnostics` | Vite SSR module＋fake IndexedDB＋fake Supabase client | 執行 `requestTripWeather`，以 fake Supabase invoke 回傳 deterministic payload，核對 correlation／opaque target refs／echo／provider group ref 與 recorder。 | 未呼叫真實 Edge／Open-Meteo；有 request/response orchestration 覆蓋，但不是 production Edge E2E。 |
| C-53 `test:weather-timezone-eligibility` | 純函式執行 | 以固定 UTC Date 測試台北／東京／洛杉磯 destination timezone、arrival passed、date passed、long range、同地點不同卡片 eligibility。 | 有動態 timezone logic 覆蓋，無真實 Edge／遠端 cache。 |

### 3.5 續行：剩餘 17 項逐檔原始碼斷言複核（2026-12-21）

本輪依 `scripts.build` 清單核對剩餘 17 個入口，逐一讀取對應 `.mjs` 原始碼；以下只記錄可直接從 assertions 證實的測試層級，不代表本輪執行結果。所有驗證仍保留在 Build，沒有修改 `package.json`、腳本或 CI。

| Build 序號／指令 | 實際測試型態 | 原始碼可證實的重點 | 邊界／評估 |
|---|---|---|---|
| 11 `verify:v3925-expense-attachment-retry` | 靜態 source contract | 核對最多 5 次、每次 3 秒、離線中止、僅重傳失敗附件、成功項不重複上傳、重試錯誤分類、最終失敗落盤與 UI attempt counter。 | 不模擬網路、Storage 或實際上傳；屬附件重試流程結構 regression。 |
| 12 `verify:v3926-checklist-exit-sync` | 靜態 source contract | 核對統一 `exitManageMode`、退出前等待 pending／in-flight sync、取消／確認按鈕共用退出路徑、unmount 與 visibility hidden flush。 | 沒有 React render、Promise race 或跨裝置同步；不等於退出流程 runtime 測試。 |
| 7 `verify:v3924-update-handoff` | 廣域靜態 source／config contract | 核對瀏覽器／standalone 更新提示、iOS 與 mandatory update 分支、回前景檢查節流、stable replacement／waiting worker／單次 SKIP_WAITING ACK、pending version、reload ownership／timeout、diagnostic retention 與人工 retry 限制。 | 未建立真實 Service Worker、MessageChannel 或 PWA client；與 A 級 reload-confirmation／handoff 行為測試互補，不可因 source-only 而視為重複。 |
| 10 `verify:v31011-pwa-reload-confirmation` | 混合：純函式執行＋靜態 source contract | 執行 `hasStableActivatedReplacement` 四組 true／false Worker state fixture；另核對 APP／package／public version metadata、pending marker、waiting flow、舊 document 不提前確認版本、新 document bundle 確認、單次 reload gate。 | Worker 判斷 helper 有實際輸入輸出測試；其餘為 source assertions，沒有真實 Service Worker／PWA runtime。 |
| 14 `verify:v31012-itinerary-sync` | 混合：純函式與 storage mock＋靜態 source contract | 841 行；直接測試 itinerary 三方 merge、不同欄位合併／同欄衝突、順序／插入、路線估算有效性與失效、Pending revision／rebase／resolution、tombstone recovery、損毀資料保留及 Lease RPC fake response。 | 是實質 domain behavior suite；使用 mock／fixture，並非真實雙瀏覽器、Supabase RPC 或 DB E2E。 |
| 16 `verify:v3923-state-resilience` | 靜態 source contract | 核對付款人選擇保留、私人 Checklist pending-aware refresh、手機金額文字輸入、離線冷啟動／本機 Trip fallback、避免常態 Health polling、Workspace recovery gate／event cleanup、Expense Realtime 僅在帳本頁啟用。 | 沒有建立 Browser、Realtime 或 Supabase mock；屬跨模組結構 regression。 |
| 17 `verify:v3922-rc3-data-consistency` | 靜態 source／migration contract | 核對 authoritative cloud snapshot、CAS／expectedUpdatedAt、Trip deletion tombstone／冪等錯誤階段、migration revision／Realtime broadcast，以及 Time Adjustment estimate materialization 時序。 | 不執行 SQL migration、RPC 或資料庫刪除；只能證明程式／SQL 文字契約。 |
| 18 `verify:v3922-time-preview` | 靜態跨模組 source contract | 核對 itinerary travel eligibility、時間調整 UI／套用取消／reset、estimate materialization、保存前 remote change gate、version conflict 與地點欄位提交邊界。 | 未 import／執行時間預覽演算；計算邏輯由既有 `verify:v370-time-adjustment` 行為測試覆蓋。 |
| 20 `verify:v3919-copy-card-layout` | 靜態跨頁 UI／copy／accessibility contract | 核對行程卡片、登入安全、安裝提示、共同／私人 Checklist、Other Info、Trip editor、個人帳本、匯率、圖片裁切及更新提示的文案、class 與 aria attributes。 | regex／字串檢查不會 render DOM 或檢查 viewport；可防已知文案／class 契約回退，不能當 UI E2E。 |
| 23 `verify:v3913-commons-batch` | 純函式執行 | 執行 Commons rank sorting、0／3／24／25／48 筆候選、buffer／cursor 延續、空尾頁、去重、lookahead page cap 與來源 timeout/error fixture。 | 有真實 batch helper 輸入輸出覆蓋，但不呼叫 Wikimedia。 |
| 24 `verify:v3913-commons-contract` | 靜態 Edge／client／SQL／UI／security contract | 核對 Cloud Translation secret 僅存在 Edge source、translation endpoint／zh-TW、batch v2/session token、三張 private table 的 RLS／revoke/service-role grants、client 與正式 UI contract；遞迴掃描 `src` 不洩漏 secret identifier。 | 不呼叫 Google Translate／Wikimedia，不執行 migration；secret boundary 與 ACL assertions 具安全價值，不能因 C 級而丟失。 |
| 25 `verify:v3915-expense-mobile` | 靜態 migration／Realtime／UI contract | 核對 expenses Realtime publication、subscription event lifecycle／reconnect、避免 30 秒輪詢、帳本條件、行程 modal body scroll lock／restore、portrait crop editor layout。 | 沒有實際套用 migration、Realtime server 或手機 viewport；不是 mobile／Realtime E2E。 |
| 27 `verify:v3916-offline-cover-cache` | 靜態 source／Vite config contract | 核對 3600 秒 signed URL、Cache API match、以 signed URL fetch 並 `cache: no-store`、WebP／容量／250 entries 限制、舊 URL 清理、Trip/access cleanup 與 Vite CacheFirst route。 | 沒有 Browser Cache API／Service Worker 實際離線 replay；不是離線實機驗收。 |
| 28 `verify:v3916-offline-revision-personal-book` | 靜態 source／UI contract | 核對 offline／缺 trip／缺 email 時 revision early return、個人帳本不阻斷儲存、不顯示 alert、本機專屬提示及 access-loss shared data cleanup。 | 無真實 offline、登入 Session、localStorage 或 PWA UI 模擬。 |
| 29 `verify:v3917-rc2-sync-boundaries` | 靜態 source／migration contract | 核對 shared Checklist category migration／欄位保存、seed hydration refs、共同／私人 Checklist Realtime pending-aware refresh、Other Info／Trip cover cleanup 順序。 | 不執行 DB migration／跨裝置同步；只能證明 source／SQL 結構契約。 |
| 30 `verify:v3917-rc3-sync-authority` | 靜態 source contract | 核對 shared/private Checklist 不被舊 pending 永久阻擋、Other Info changed item IDs、pending／failed／retry UI、只同步變更 rows、完成後 authoritative cloud snapshot refresh。 | 未建立 Supabase client／Realtime event；不證明真實雲端同步時序。 |
| 36 `verify:itinerary-day-style` | 純函式執行 | 直接 import `getItineraryDayTone`／`getItineraryDayButtonClasses`，測試 1／5 日首中末日位置、當日且選取、當日未選取、已選取非當日的 class 組合。 | 驗證 helper 回傳值，不是 CSS render／實際 viewport screenshot；與 V3929 Build fixture 互補，不能僅因同類 helper 就判定重複。 |

#### 本輪複核結論

1. 本輪補齊 17 項後，55／55 個 Build `npm run` 驗證入口均已有原始碼／斷言層級紀錄；這是 source inspection 完成，不是 55 項測試執行 PASS。
2. 17 項中可辨識出純函式／mock 行為測試、混合型及靜態契約；source-only 並不代表沒有防回歸價值，尤其 PWA 更新、資料同步、ACL／secret boundary、離線快取與附件重試。
3. `verify:v3924-update-handoff` 與 `verify:v31011-pwa-reload-confirmation` 雖然題材相近，前者涵蓋更新提示／diagnostic／retry 等較廣 source contract，後者實際測試 stable activated replacement helper 與新版 document 確認；沒有等價證據可以刪除其中之一。
4. `verify:itinerary-day-style` 與 `verify:v3929-day-button-colors` 是兩個不同 Build fixture suite；前者明確測 day tone 與三種 selected/today class 組合，後者測額外 2／3／5 日狀態。非 Build 的 V3928 只作為旁證，不納入 55 項計數。
5. 本輪沒有執行任何 Build 驗證或完整 Build，亦未修改 Build chain、測試腳本或 CI。所有 55 項繼續保留，是否建立套件／CI 及未來是否移出，留待後續獨立決策。

#### 本輪額外核對之 C 級相鄰／非 Build 入口

| 指令／檔案 | 觀察 | 治理含義 |
|---|---|---|
| `verify:v3928-day-button-colors`（不在 Build）與 Build 內 `verify:v3929-day-button-colors` | 兩者都 import 同一 `getItineraryDayButtonClasses`；但 fixture 並非完全一樣。V3928 檢查 3 日非 selected 無紅框／ring；V3929 檢查 3 日 selected、2 日 selected 與長行程中間今日。 | 可考慮在未來 Itinerary UI suite 合併 fixtures；目前兩份 script 都有不同斷言，不足以判定完全重複。V3928 本身不應冒充 Build 已涵蓋。 |
| `verify:v391:all`、`verify:v391-cover-photo`、`verify:v3912-three-stage` | Wrapper 只負責 sequential child orchestration。V391 cover child 有 crop geometry／metadata helper 行為測試；V3912 child 是 Edge/client/UI source contract。 | 可以保留 children 而用統一 suite 呼叫，wrapper 本身屬冗餘執行包裝；先確保兩個 children 在相同 gate 都執行。 |
| `verify:v391-cover-photo` vs `verify:v394-user-cover` | 兩者共用 cover crop／metadata helper，但 V394 增加使用者上傳、方形景點照片 vs 直式 Trip cover、WebP source/renderer 分離檢查。 | 局部 helper 可共用，整體覆蓋不等價；不得直接移除其一。 |
| `verify:v3928-day-button-colors` vs `verify:v3929-day-button-colors` | 同一日按鈕 style helper，不同 first/middle/last/today/selected fixture。 | 可能重複部分輸出斷言，但應先整併 fixtures 並確保每一種組合保留，再移動或刪除。 |
| `test:route-estimate-reservation`（不在 Build） | 以 in-memory Map 模擬 reservation store、owner claim/release、TTL expiry、same-target 競態、cache reuse、failure release。 | 它不是 SQL test；必須與 `test:route-estimate-reservation:sql` 分開安排，不能將 memory model PASS 當 SQL lease PASS。 |
| `test:expense-realtime-lifecycle`、`test:trip-workspace-recovery-lifecycle`、`test:p0-pending-autosync-idempotency`、`test:adr001-cloud-save-service`（均不在 Build） | 已讀取其中多份原始碼：Fake timers/events 模擬 Realtime lifecycle；workspace recovery 測試 session-ready gate、dedupe、pending retention、offline guard；P0 pending autosync 測 stale revision／duplicate save／weather mutation target；ADR-001 Save service 使用 fake RPC／CAS adapter 核對 expectedVersion、conflict、raw DB daysData 保留。 | 這些非 Build 測試有可執行邏輯覆蓋，Build 55 項並不代表全部高風險領域均已納入 Build。應作為 domain suite 組裝時的重要現有資產，避免只審 Build 55 項而忽略已存在的非 Build gate。 |

#### 初步分類修正與風險結論

1. **不能以「B／C」推斷測試深度。** B 級中包含大型實際純函式測試（如 V3.10.12 itinerary sync、Trip lifecycle、Route validator、Trip version recovery）；C 級也含 461 行時間調整算法、Vite＋fake IndexedDB recorder、Weather fake Supabase orchestration。應按斷言類型、資料邊界、依賴與觸發方式重組，不是把 C 當成可丟棄輕測試。
2. **`verify:v391:all` 是唯一本輪已確認的純 wrapper 候選。** 即使移出，也僅可移 wrapper；兩個 children 還有各自的 domain 覆蓋，不可一起消失。
3. **V3928／V3929 日期樣式檢查存在局部重複但不是相同案例。** 應建立合併 fixture 後逐一保留差異斷言；現在直接刪任何一份會遺失不同輸入組合。
4. **靜態契約腳本不提供 runtime coverage。** migration、RLS、Edge／PWA／Realtime／Storage 的 regex assertion 可防止原始碼／設定退化，但不得視為 migration 實際套用、server ACL、正式 API 或 Android offline pass。
5. **部分非 Build suite 比部分 Build 靜態腳本更接近 domain behavior。** 在治理中需要同時盤點 `package.json` 全部 tests／verification scripts，而不只 Build 55。尤其 Route SQL reservation、Workspace recovery、Pending autosync、ADR-001 cloud save、Expense Realtime 都是目前 Build 之外的風險覆蓋。
6. 本節屬 source inspection；沒有執行所有 script。是否成功執行仍須下一階段另做受控驗證，不能把斷言讀取誤標 PASS。

## 4. 不在 Build 的重要測試與缺口

以下是本輪從 `package.json` 看到、未直接列在 Build 55 項中的重要測試入口。它們不是 Build 55 項的子項，也不可與 Build 項目混計。

| 非 Build 入口 | 類型／重要性 | 建議安排 |
|---|---|---|
| `test:expense-realtime-lifecycle` | Fake timers／events 測試 Realtime 訂閱、無 30 秒輪詢、重連／focus／offline／visibility 與 cleanup。 | 加入 Expense／Realtime suite。 |
| `test:trip-workspace-recovery-lifecycle` | 測試 Session Ready gate、offline guard、in-flight dedupe、失敗保留、成功清除與事件 cleanup。 | 加入 Workspace／Recovery suite。 |
| `test:p0-pending-autosync-idempotency` | 測試 Pending revision stale、duplicate save、Weather mutation target、rebase／conflict 及避免 async snapshot 覆寫。 | 建議列為 Trip Sync 核心回歸，不應因目前未在 Build 而忽略。 |
| `test:adr001-cloud-save-service` | 測試 Trip Save RPC 回應、版本衝突、非行程欄位 CAS、保留 raw DB daysData。 | 加入 Trip Persistence／ADR-001 必跑套件。 |
| `test:route-estimate-reservation` | 記憶體模型測試 reservation owner／release／expiry、同目標競態、失敗重試。 | 加入 Route unit suite。 |
| `test:route-estimate-reservation:sql` | 透過 Supabase CLI 執行 SQL reservation regression。 | 指定本機 Supabase integration／pre-release 必跑；不能以記憶體模型替代。 |
| `test:route-edge-diagnostics` | Deno Route Edge diagnostics／route time 測試。 | Route Edge suite。 |
| `test:weather-edge-diagnostics`、`test:weather-timezone-utc` | Deno Weather Edge／timezone 測試。 | Weather Edge suite。 |
| `test:weather-request-dedupe` | Weather request 去重測試。 | Weather client suite。 |
| `verify:static-seed-trip-priority` | Seed Trip 優先級／保護契約。 | Trip lifecycle suite。 |
| `verify:trip-excel-import`、`verify:trip-excel-rpc`、`test:trip-excel-create-service` | Excel 建立／RPC／Service 契約。 | Excel feature suite。 |
| `test:trip-excel-rpc-local-integration` | 本機 RPC integration。 | 本機 Supabase integration／release 必跑，須檢查 fixture 與資料隔離。 |
| `verify:v362-trip-lock`、`verify:v363-front-end`、`verify:v364-trip-data-revision`、`verify:v364-release`、`verify:v365-performance` | 舊版本專項驗證。 | 依 V3.9.3 歷史策略個別保留為按需／歷史回歸入口，除非產品再修改相同範圍。 |
| `verify:adr002-s2-auth-workspace-lifecycle` | ADR-002 S2 auth/workspace lifecycle 歷史專項。 | 先依 ADR-002 狀態檢查是否已被後續測試完整取代，再定義按需執行或歸檔。 |
| `verify:docs-links` | Markdown 本地連結檢查。 | 文件變更／release 的文件驗收 gate；不需要每一個產品 build 都跑，但必須有固定觸發。 |
| `lint` | ESLint 全域檢查。 | 建議列為 PR／release 必跑 quality gate；不能因未在 Build 就當成 Build 自帶保障。 |

此外，`regression:local:*` 是本機回歸資料與瀏覽器 fixture 工作流程，不屬於一般無副作用的單元 Build；其 prepare／fixture 操作前必須依各自規範檢查資料庫與測試資料生命週期，不應為了增加 Build 覆蓋而直接加入一般 build。

## 5. 重疊與聚合關係

| 項目群 | 重疊／相依評估 | 處置判斷 |
|---|---|---|
| PWA update tests | policy config、policy algorithm、Worker handoff、ACK helper、reload confirmation、Trip revision race 各守不同層次。 | 不是重複測試；依 `AGENTS.md` 全數保留。 |
| `verify:v391:all`、兩個 children | `verify:v391:all` 僅呼叫 `verify:v391-cover-photo` 與 `verify:v3912-three-stage`。 | 聚合 wrapper 與 children 不構成額外 assertion；若未來建統一 Commons suite，保留 children 及同一 suite 入口即可，不必在 Build 再重複列 wrapper。 |
| V390 place photos vs V391 Commons tests | V390 包含舊 endpoint／路由、metadata／license、Storage 清理與 migration；V391 children 針對新三階段 Commons 流程與使用者封面。 | 有局部交集但非等價重複；不得直接刪除其一。 |
| V391 cover vs V394 user cover | crop helper 部分重疊，但 V394 另檢查使用者上傳來源與 Trip portrait cover／card square image 的分離。 | 可評估共用 fixture/helper，但尚不足以刪除重複斷言。 |
| V3928 vs V3929 day buttons | V3928 不在 Build；不同案例覆蓋 Today／first／middle／last／短行程，不能只看名字判為同一測試。 | 建議合併 fixtures 或歸於同一 Itinerary UI suite，未完成逐項等價比較前不刪除。 |
| Route / Weather diagnostics | 靜態契約、request correlation、IndexedDB recorder、context TTL、timezone eligibility 各自負責不同層。 | 具有聚合成 Diagnostics suite 的價值，不等於可丟棄。 |
| MapCode contracts / prototypes | 一組聚焦卡片顯示／sync/writeback，另一組聚焦座標與桌面 native host。 | 分成 MapCode App 與 Desktop Host 子套件；需保持兩者可獨立執行。 |
| `verify:travel-route` / Route sub-tests | travel-route 靜態契約測試 Edge auth／quota／reservation SQL contract，額外 in-memory reservation test 與 SQL rollback test 提供不同執行證據。 | 不可用 in-memory model 取代 SQL test，也不可用靜態契約取代實際 Edge／DB 驗收。 |

## 6. 建議的未來套件架構（尚未實作）

這是治理建議，不是已核准修改。目標是讓每項測試有固定且可自動觸發的歸屬，不再依賴單一超長 Build chain。

| 建議入口／套件 | 收納範圍 | 強制觸發條件（建議） |
|---|---|---|
| `verify:core` | PWA hard gates、版本／發布一致性、Production env、瀏覽器安全、核心 Trip Lease／CAS／sync／lifecycle、安全與隱私。 | 每次 Build／PR／release。 |
| `test:trip-sync` | ADR-001 Save service、Pending autosync idempotency、Workspace recovery、Trip lifecycle、Trip version recovery、snapshot／recovery。 | 修改 Trip／Checklist／sync／CAS／Lease／local persistence 相關程式時；PR 必跑。 |
| `test:itinerary` | itinerary time/travel/order/style、route refresh、Time Adjustment preview。 | 修改 itinerary UI／date／time／route interaction 時；PR 必跑。 |
| `test:expense` | Expense attachment retry、Realtime lifecycle、mobile/photo、personal alias。 | 修改 Expense／Realtime／Attachment／Personal Book 時；PR 必跑。 |
| `test:checklist-other-info` | Checklist exit sync、hydration、Other Info category／private/shared authority。 | 修改 Checklist／Other Info 及跨頁同步時；PR 必跑。 |
| `test:photos-commons` | V390 photos、V391 cover／three-stage、V394 user cover、Trip cover lifecycle。 | 修改照片、Commons、cover／Storage cleanup 時；PR 必跑。 |
| `test:weather-route` | Weather cache/timezone/diagnostics、Route Edge、reservation／diagnostics context。 | 修改 Weather／Route／Edge／API quota／diagnostics 時；PR 必跑。 |
| `test:mapcode` | MapCode card contract／prototype／desktop package／Native Host 安裝驗收。 | 修改 MapCode PWA／extension／native host 時；PR 必跑，Windows host acceptance 另有人工 gate。 |
| `test:excel-rpc` | Excel import/service/RPC contract 與 local integration。 | 修改 Excel RPC 或 migration 時；隔離的本機 Supabase integration 必跑。 |
| `verify:docs-links` | 文件路徑與連結完整性。 | 文件有新增／改名／移動時及 release。 |
| `lint` | 全域 ESLint。 | PR／release 必跑。 |
| `verify:release` | Docs links、production metadata、browser security、weather bundle、正式 build。 | Release gate。 |

### 6.1 觸發機制必須可證明

要將測試移出 Build，至少要先做到：

1. 每一個移出項目在 `package.json` 仍保留可執行的獨立 script 或固定 suite entry。
2. 有明確檔案路徑／範圍觸發規則或 PR 必跑規則；不可只寫在文件讓人記得手動執行。
3. 觸發失敗會阻止相應 PR／release，或明確進入需要人工核准的 BLOCKED 狀態。
4. 觸發範圍包含套件組態、migration、Edge Function、UI、types 及測試本身的修改，避免只看 `src/` 而漏掉資料庫或契約。
5. 可從 CI log／本機統一報告查明每項執行與結果；不能只憑 aggregate exit code 判斷所有測試已執行。
6. Build 失敗時，目前 `&&` 會停止後續檢查。若要同時取得完整失敗清單，需要另一個可聚合報告的 runner；這是獨立設計變更，不應在本次分析順手改造。

## 7. Build 次序與執行策略風險

- **序列短路**：55 項透過 `&&` 串接，第一個非零 exit code 會中止後續驗證。這確保失敗 Build 不會繼續到 production bundle，但一次執行無法提供後續所有測試的完整結果。
- **失敗報告品質**：若需要完整診斷，建議未來的 suite runner 逐組執行、彙總失敗再回傳非零；但 release build 的硬性 gate 仍須維持阻擋功能。
- **初步效能量測（2026-12-21，HOWARD-NEWPC，Node 22.23.2／npm 10.9.8，node_modules 已存在）**：現行完整 Build 連續執行 3 次為 101.835／80.015／97.844 秒，平均 93.231 秒（各次皆 exit 0）；postbuild 三次完整量測另為 2.533／2.329／2.136 秒，且均 exit 0。55 個 Build `npm run` 子項逐項各執行一次，全部 exit 0；各項獨立命令計時總和 56.884 秒（包含每次 npm 啟動成本與各程序啟動固定開銷），不等於 Build 的精確可省時間。依 §9.1 所列一般領域候選（排除 wrapper 及 21 個其他候選／suite 化項目，共 22 個現行入口）各重跑 3 次，平均耗時合計 26.713 秒；保留的 33 個驗證入口＋兩個 TypeScript checks＋production build 候選鏈連續跑 2 次為 55.714／55.376 秒，平均 55.545 秒。故候選鏈對比現行 Build 三次平均約減少 37.686 秒（40.4%）；但這是受控候選鏈實測，不是已修改現行 Build 的正式 A/B，領域套件與 CI 強制觸發仍未建立。原候選 22 項並非全部適合直接排除；需先依 §9.1 建立替代 suite／觸發與阻擋後才可移動。
- **執行成本不等於風險**：靜態腳本可能很快但可防止高風險 regression；長測試亦可能是資料或整合層必要驗收。不能只按 duration 砍測試。
- **Lint 不在 Build**：如果 Release／PR 需要 ESLint，應以獨立 gate 明確強制，而不是錯誤描述為 Build 已涵蓋。
- **postbuild**：browser security 與 weather bundle 必須保持在 production bundle 建立後驗證，不能無條件前移至 prebuild。

## 8. 尚未完成的審查與驗收缺口

1. §3.4 與 §3.5 已完成 55／55 個 Build `npm run` 驗證入口的原始碼／斷言層級複核；此為靜態 source inspection，未執行這些測試，亦不等於 Browser／PWA／Edge／Supabase 真實 E2E PASS。
2. 尚未量測 55 項和兩個 TypeScript checks 的獨立耗時，也沒有完整 Build 冷／暖執行基線。
3. 尚未建立或實測能自動觸發所有 Domain suites 的通用 CI workflow。現有四個版本專項 workflows 不足以證明所有目前 Build 候選均已有 CI 替代。
4. 尚未驗證 Windows Native Host、Chrome Extension 的每種支援環境安裝驗收如何併入自動化 suite；真實桌面安裝仍是人工驗收邊界。
5. 本矩陣沒有把靜態檢查宣稱為正式 PWA、Android、Edge、Supabase 或多裝置端到端通過。
6. 尚未修改任何 Build chain、test scripts 或 CI 設定，也沒有執行 Build／測試以免擴大本次唯讀評估範圍。

## 9. 建議決策

**本輪評估目標調整為減少每次一般 Build 執行的非必要領域測試；不是刪除測試覆蓋。** 下表列出優先候選，但目前仍是 Proposed，尚未核准修改 `package.json`／CI；因此現況 Build 55 項與 postbuild 2 項保持原樣。PWA 六項硬閘門、`verify:release-history` 版本驗證、TypeScript、production build 與 postbuild 安全檢查均保留在每次 Build。只有一般領域測試可評估移至具強制 PR 觸發及失敗阻擋的領域 suite；沒有替代觸發與阻擋前，不實際移出。

> **使用者更正／決策紀錄（2026-12-21）：** `verify:release-history` 不得移出一般 Build 或降為僅 Release Gate。必須每次 Build 核對 App／package／lockfile／public metadata／版本歷史，避免漏更新版本號；Release Gate 可額外重跑，但不能取代 Build 常駐驗證。

### 9.1 優先級候選（Proposed，不代表已移出）

| 優先度 | 現行 Build 入口 | 建議調整 | 理由與必須保留的替代防護 |
|---|---|---|---|
| P0 | `verify:v391:all` | 移除 wrapper 的獨立 Build 呼叫；在 Photos／Commons suite 直接執行兩個 children。 | 純 wrapper、不增加 assertion；`verify:v391-cover-photo` 與 `verify:v3912-three-stage` 必須在固定 suite／release gate 持續執行。 |
| 保留 | `verify:release-history` | 維持每次一般 Build 必跑；Release Gate 可額外重跑，不取代 Build 驗證。 | 每次建置持續核對 App／package／lockfile／public metadata／版本歷史，攔截漏更新版本號；CI 執行時須取得完整 Git tags。 |
| P1 | `verify:v3919-copy-card-layout` | 移至 Shared UI／Copy／Accessibility suite；對其涵蓋的 12 個 UI 檔案及共用 layout／文案資產變更觸發，release 前再執行。 | 72 行 regex／ARIA 文案 contract，跨很多頁但無 DOM render；保留可獨立執行入口，不可當作視覺 E2E。 |
| P1 | `verify:v3923-state-resilience` | 移至 Trip Recovery／Expense／Checklist suite；按 `App.tsx`、`useTripWorkspace`、`tripWorkspaceRecoveryLifecycle`、Expense／Private Checklist hook 等路徑觸發。 | 多數 assertions 對應的更深層 `test:trip-workspace-recovery-lifecycle`、`test:expense-realtime-lifecycle`、`test:p0-pending-autosync-idempotency` 已存在於非 Build；將它們納入必跑套件，保留此靜態檢查做跨模組 wiring guard。 |
| P1 | `verify:v3101-weather-forecast` | 移至 Weather／Route suite；僅 Weather service、Itinerary weather UI、weather Edge、migration、Supabase config 變更觸發，並作為 Weather release gate。 | 235 行靜態檢查涵蓋正式功能、Edge、migration、Lease／ACL；不能刪除。搭配既有 `test:weather-request-diagnostics`、`test:weather-diagnostic-recorder`、`test:weather-timezone-eligibility` 及 Deno Edge tests，補足純 source assertions 的執行證據。 |
| P1 | `verify:temporary-route-diagnostics`、`verify:weather-request-diagnostics` | 移至 Diagnostics suite；診斷 recorder／Route／Weather caller／Edge log 變更觸發，並在診斷功能發版前執行。 | `temporary` 不代表工作已結束。前者保護 IndexedDB schema／隱私 allowlist／Route＋Weather caller coverage；後者保護 Weather safe-key／opaque correlation／Edge 診斷契約。不可只保留其中一個。 |
| P1 | `verify:adr002-preview-removal` | 從一般 Build 移至 Trip Sync／migration release suite。 | 屬 ADR-002 已完成架構移除後的靜態 migration／access/tombstone/conflict guard；若後續修改相關 migration／刪除／revision publisher，仍須執行。 |
| P1 | `verify:adr005-pwa-diagnostics` | 移至 PWA Diagnostics suite；管理者診斷入口、權限、匯出、storage 或 reload confirmation 變更觸發。 | 保留 `canUseAdminDiagnostics` 真實純函式角色案例及 source privacy assertions；不是每個一般功能 Build 都需要重複跑。 |
| P1 | `verify:v3925-expense-attachment-retry`、`verify:v3916-personal-expense-alias`、`verify:v3916-offline-revision-personal-book`、`verify:v3915-expense-mobile` | 合併至 Expense suite；Expense UI／Hook／Realtime／personal book／attachment／photo modal 路徑觸發。 | 四項目前大部分為靜態契約；保留各專項獨立測試檔並由一個固定 suite 入口聚合，不能因合併入口而刪斷言。 |
| P1 | `verify:v3926-checklist-exit-sync`、`verify:v3917-rc2-sync-boundaries`、`verify:v3917-rc3-sync-authority`、`verify:checklist-copy-source-hydration` | 合併至 Checklist／Other Info suite；Checklist／Other Info／shared-private sync／migration 路徑觸發。 | pending、Realtime、雲端權威資料來源及避免 hydration 請求放大均不同；按 suite 聚合，不等於互相取代。 |
| P1 | `verify:v3920-other-info-categories` | 移至 Other Info suite；OtherInfoPage／CategoryManager／folder／OtherInfo cloud service／相關 migration 變更觸發。 | 128 行廣域靜態 migration／UI contract；與 Checklist suite 可共用 runner，但只在相關程式變更時執行。 |
| P1 | `verify:v3922-time-preview` | 移至 Itinerary Time Adjustment suite；時間調整 UI／utility／save gate／Trip persistence 改動觸發。 | 只核對預覽整合與保存契約，時間演算由 `verify:v370-time-adjustment` 實際執行；仍須同組執行並保留。 |
| P2 | `verify:itinerary-day-style` | 與 `verify:v3929-day-button-colors` 共用 Itinerary UI suite，將兩組 fixture 一併執行。 | 兩者測不同的 day tone／selected/today／2、3、5 日組合；可移至同一 suite，不能刪其中一個 fixture。 |
| P2 | `verify:v3916-offline-cover-cache`、`test:trip-cover-lifecycle`、`verify:v394-user-cover`、`verify:v391-cover-photo` | 合併至 Photos／Cover suite；Photo service／cache／Storage／cover UI／Vite PWA route 變更觸發。 | 行為層 crop／metadata tests、offline cache static contract、Storage cleanup 各守不同邊界。`verify:v3912-three-stage` 也併入 Photos／Commons suite，但不可和 V390 place-photo endpoint 混為同一測試。 |

### 9.2 暫不移出一般 Build 的項目

| 項目 | 原因 |
|---|---|
| PWA 六個 A 級入口 | `AGENTS.md` 明文要求 Build 常駐，不在本提案中調整。 |
| `verify:v31012-itinerary-sync`、`verify:adr001-s3-app-integration`、`verify:v3922-rc3-data-consistency`、`verify:trip-lifecycle`、`verify:v398-trip-version-recovery`、`verify:v397-itinerary-recovery`、`verify:v397-application-snapshots` | Trip save／Lease／CAS／tombstone／復原／snapshot 是核心資料完整性邊界；尚未證明全套可由既有行為測試完全取代，先列為 Build core。 |
| `verify:travel-route`、`verify:v390-place-photos`、`verify:v393-system-usage`、`verify:v3913-commons-contract` | 含 Edge auth／quota／RLS／Storage／secret/privacy 等高風險 contract；須先建強制安全 suite。 |
| `test:mapcode-contracts`、`test:mapcode-prototypes` | MapCode M-02 正在正式驗收；Card sync/writeback、Mapion、Worker、Native Host 不可成為偶發手動測試。後續須獨立 MapCode suite／Windows host gate，現階段保留。 |
| `verify:taiwan-bank-exchange-rate`、`verify:v392-production-environment` | Edge endpoint／production environment access boundary 高風險；仍留在 core 直到替代強制 gate 證明。 |

### 9.3 執行順序建議

1. 先新增 domain suite／PR path filters，所有候選仍留在原 Build；以一段時間雙重執行證明 suite 觸發涵蓋正常 source、migration、Edge、workflow、package 變更。
2. 確認 suite 失敗能 block PR／release，並留存每個 child script 的執行結果，而不只 suite 整體 exit code。
3. `verify:release-history` 永久列為每次 Build 常駐驗證；只按領域逐批評估其餘 P1／P2 候選，每批比較結果一致且無漏觸發，才調整 Build chain。
4. Build reduction 後再量 cold／warm baseline，與同機器、同 Node/npm、同 dependency cache 狀態的原始 55 項 baseline 比較，量化真正節省時間。

以上全是 Proposed，未授權本輪改動程式或 CI。

不建議：
- 只因命令名稱含舊版版本號便移除。
- 只因單一腳本與另一腳本有部分相似就刪除其中一項。
- 把靜態 source assertions 描述為真實使用者端到端證據。
- 把測試從 Build 移出後只留下手動執行說明，卻沒有強制觸發。
- 把 MapCode、PWA、Weather、Route、Trip Sync 的專項檢查直接放入「不常執行」的歷史歸檔。
- 在未有耗時數據前聲稱此次改動可節省特定 Build 時間。
- 不可把 Proposed 的 suite 方案視為已核准；修改 `package.json`、workflow、CI 或測試腳本前須先取得 Product Owner 明確批准。

## 10. 待辦／下一步

| 狀態 | 工作 |
|---|---|
| 已完成 | 從 package.json 確認 Build 55 項、2 個 TypeScript checks、1 個 production build、2 個 postbuild checks。 |
| 已完成 | 完成 55 項 Build 入口的唯一序號與初步 A／B／C 分級。 |
| 已完成 | 核對 AGENTS.md PWA 強制規則及 V3.9.3 歷史瘦身先例。 |
| 已完成 | §3.4／§3.5 已完成 55／55 項 Build scripts 的原始碼／斷言層級複核；未移除任何驗證。 |
| 已完成 | 2026-12-21 HOWARD-NEWPC 完整 Build 三次實測：101.835／80.015／97.844 秒，平均 93.231 秒；三次皆 PASS。postbuild 三次：2.533／2.329／2.136 秒，皆 PASS。 |
| 已完成 | 55 個 Build 子項逐項執行一次，全數 exit 0；已依 Proposed 候選建立未寫入 package.json 的受控 Build 命令，在 33 個保留子項＋TypeScript／production build 下連續執行兩次，55.714／55.376 秒，均 PASS。 |
| 已完成 | 22 個一般領域候選各獨立重跑三次，平均耗時加總 26.713 秒；以候選鏈實測均值對照現行完整 Build 均值，預估每次 Build 可減少約 37.686 秒（40.4%），此為受控候選鏈估算，不是正式修改後的 A/B 結果。 |
| 待辦 | 建立領域 suite 的實際 npm scripts 與可強制執行的 CI／PR 觸發（需另行核准實作）。 |
| 待辦 | 逐批驗證替代 suite 的測試覆蓋、觸發與失敗阻擋後，再提出具體移出 Build 的核准清單。 |

### 授權邊界

本文件是詳細評估及建議，不是執行核准。修改 `package.json`、測試腳本、GitHub Actions、CI 觸發、Node 工具設定、資料庫或部署流程，均須另有明確授權。此矩陣不改變 `AGENTS.md` 現行強制規範。

