# Codex 協作指示

- 使用中文撰寫 commit 訊息。
- 未經明確指示，不自動 commit 或 push。**Git 與測試資料庫操作完全分離：** 一般 `commit`、`push`、`commit/push` 只依明確要求執行一般 Git commit／push。完整口令 `commit/push/資料庫` 已整個廢除，不再是有效指令；收到該完整口令時不執行任何動作，應告知使用者改用明確的 Git 指令或獨立資料庫口令。任何 Git 口令均不得呼叫 fixture export、upload、download、import、`testdata:handoff:publish` 或任何資料庫同步程式。
- **資料庫上傳觸發詞：** 使用者明確輸入 `/上傳資料庫` 時，只執行 `npm run testdata:upload`（`scripts/testdata-upload.mjs`）。此命令自行檢查並只上傳合格的本機合成 fixture 到 `origin/develop`；不得執行一般程式碼／文件 commit，不得 download/import，不得 pull，不得順便執行其他資料庫同步入口。必須保留既有分支、upstream、工作樹、敏感資料與 fixture 驗證安全停止條件；有無關／歸屬不明變更或安全檢查失敗時停止並回報。
- **資料庫下載觸發詞：** 使用者明確輸入 `/下載資料庫` 時，只執行 `npm run testdata:download`（`scripts/testdata-download.mjs`）。此命令只讀取本機 Git 已提交的 fixture 並更新目前主機自己的 loopback Supabase；不得執行 Git pull、commit、push、upload 或舊的 `db:sync:local`。若本機 Git 尚未取得目標 fixture，停止並明確提示需由使用者另外執行 Git pull／更新，不可自動替使用者執行。
- 上述 `/上傳資料庫`、`/下載資料庫` 是獨立資料庫操作口令；不得因一般任務完成、Git 操作、對話提及或另一口令而自動觸發。兩者皆不得連線或寫入正式 Supabase。
- 一般 Git 操作仍須檢查 Git 狀態、分支/upstream 與遠端差異，整理文件及執行適用驗證，只提交／推送本次任務範圍內且安全可交付的檔案；若工作樹含無關或歸屬不明變更、驗證失敗、分支／遠端狀態不安全，須保留現況並停止受影響的寫入操作，不可使用 `git add .`、強制覆寫或 reset。一般 Git 操作不合併 `main`、不部署、不清除資料、不自行切換分支；若不在 `develop`，不得自行切分支或推測同步方向，須回報狀態與阻礙。
- **跨對話未完成工作自動續行（優先規則）：** 新對話／新 Agent 進入本 Project 時，若權威工作文件存在明確的進行中工作、未完成項或 Next Move（例如 Accepted ADR 的進行中階段、驗證未完的 issue/task、階段紀錄中標記 ACTIVE／PENDING／BLOCKED 且有可執行下一步），不得把啟動視為 startup-only，也不得只回報狀態、要求使用者提供交接 UUID、重新規劃或重複已完成切片。應以 README／決策索引定位唯一權威進度文件，讀取該工作主檔及目前階段文件最小必要區段，確認最近工作狀態、完成證據、未完成項與下一步後，直接接續執行；不再重跑已通過且未因環境／內容變動而失效的驗證。若有多項工作，依權威索引所列優先順序與明確 Next Move 接續；只有優先順序不明且會影響決策時才詢問。對話／上下文限制不得成為工作終止理由：每個可完成切片立即更新權威進度文件及索引，保存實際證據與下一步，然後在可用的新工作階段繼續。不得依賴使用者手動提供 handoff UUID；UUID 只能作補充，repository 權威文件才是持續工作狀態入口。未完成工作自動續行僅限已核准／已明確授權的工作範圍，不自動授權 commit、push、deploy、正式 DB 操作、破壞性動作或其他原本需核准的事項。
- **文件修改防覆蓋規則（所有工作線適用）：** 編輯任何既有文件時，必須先讀取工作目錄中的最新文件狀態，直接以最新內容為基礎進行局部修改；不得使用先前讀取、快取或其他位置的舊版本文件，整份覆蓋目前文件。優先採用局部修改，保留既有內容及其他工作線已完成的修改。寫入前必須確認文件自讀取後未被其他工作線更新；若已變動，停止原寫入、重新讀取最新內容並整合修改，不得以舊內容強制覆寫。若工具支援條件式寫入／版本比對，應以讀取時的版本或雜湊作為寫入前置條件；若不支援，至少在寫入前重新讀取並比對相關內容，必要時使用可避免競爭寫入的鎖定或序列化方式。寫入後重新讀取文件並檢查 diff，確認沒有遺失、覆蓋或刪除非本次任務產生的內容。無法確認最新版本或安全整合時，不得強制覆寫，應保留現況並回報衝突。此規則不取代 Git 暫存、commit／push 的修改歸屬檢查。
- **低 Token 專案啟動與讀取規則：** 僅在沒有可接續的明確未完成工作時，使用者只要求「進入專案／開啟專案」才視為 startup-only。只需沿用已啟用的 OpenChatX session／Project，取得一次精簡 Git 狀態（branch、HEAD、工作樹、upstream ahead/behind），回報並停止。不得為單純進入專案而重複 start_here、載入通用 Skill、讀取完整 AGENTS／README／TODO／專案總覽／RC 文件、fetch、掃描歷史、diff、執行 build/test、列 Goals 或啟動子代理。若使用者要求「準備繼續」或對話直接承接未完成任務，適用上一條自動續行規則，startup-only 不得阻止執行。實際工作開始後，按範圍載入必要規則與證據；已讀且未變更的檔案／Skill／Rule 不得無理由重讀或重載。大型文件先 grep 定位再讀必要區段，禁止同一檔案全文與局部重複讀取。對發布審查僅在使用者明確要求時啟動。
- **低 Token 證據工作流程 Skill：** 當 Travel-Companion 任務屬於程式搜尋、除錯、跨檔案分析、程式碼審查、測試覆蓋／測試結果調查，或需要整理供子代理使用的證據包時，先使用 OpenChatX `skill_search` 搜尋 `travel-companion-evidence-efficient`，並將搜尋結果回傳的完整 `name` 原樣用於 `skill_search` 的 `load` 動作；依載入內容執行低成本定位、選擇性讀取與證據整理。單純專案啟動／狀態回報、一般文件閱讀或不涉及程式證據的任務，不需要載入此 Skill。若目標主機未安裝此 Skill、搜尋不到或載入失敗，應明確回報並沿用本文件既有讀取原則，不得假裝已套用或反覆搜尋。
- **工程問題解決優先規則（跨對話、跨 Agent 持續有效）：** 本專案的除錯／調查以「解決問題並達成驗收」為核心，不以產生分析報告、補齊診斷 instrumentation、增加紀錄或維持 BLOCKED 狀態作為工作成果。每輪工作必須推進至少一個可驗證的未知項，並採以下閉環：① 明確描述觀察到的故障及影響；② 建立有限、互斥或可區分的根因假設，逐項列出支持證據、反證、信心與可推翻條件；③ 優先用已存在的 traces／logs／DB snapshots／source／tests 交叉比對，不得只因缺少某一類證據就停止；④ 對每個假設選擇成本最低且安全的檢驗方式，包含靜態呼叫鏈、序列化／資料流分析、本機隔離測試、現有測試擴充評估或受控實驗；⑤ 每次檢驗後更新假設排序，明確標記已確認、已排除、仍待驗證及其理由；⑥ 根因確認後，提出最小修正與回歸驗收；僅在授權範圍內實作，未授權的修改／部署／正式資料操作仍須停止於提案，不得自行越權。
- **不得以等待取代調查：** 「等待自然發生的事件／Cloud hydration／新 Session」不是預設下一步。只有在已列出其他可行檢驗方式、逐一說明為何不能回答問題，且所缺證據確實只能由該事件產生時，才可把等待列為必要外部依賴；同時須列出明確觸發條件、所需事件、如何取得、預期判讀及未發生時的替代路徑。不得只回報「等待使用者提供資料」或重複要求已提供過的紀錄。
- **根因假設淘汰與結論要求：** 不得將候選問題永久掛在清單上而不驗證。每個假設均須有 falsifiable test／反證條件；若證據足以排除，立即標記排除及依據；若只能支持候選，指出目前最強候選、信心及唯一關鍵未知；若多個假設仍無法區分，設計能最大程度區分它們的最小實驗。報告必須回答「目前最可能的原因是什麼、哪些原因已排除、下一個實際驗證是什麼、完成條件是什麼」，不可只列已讀文件及事件統計。
- **每輪工作完成門檻：** 一輪調查不能只因讀檔、grep、工具成功、產生進度回報或發現證據不足就結束。停止前至少要交付一個具體結果：根因已確認／假設被排除／關鍵因果鏈已定位／可執行的最小實驗已明確定義，並將未完成狀態、證據、阻塞及唯一 Next Move 寫入權威階段文件及 `docs/decisions/README.md`。若無法再推進，必須具體說明已嘗試哪些可行替代方式、各自結果，以及真正不可繞過的依賴；不可用籠統 BLOCKED 代替分析。
- **跨對話延續與工作責任：** 新對話／新 Agent 必須從 repository 權威文件和既有證據接續上述閉環，先完成已核准範圍內可做的工作，不得把前一輪對話承諾當成唯一依據，也不得因上下文重置重新要求使用者說明問題。handoff UUID 僅供加速恢復，不是續行前置條件。每次交接前保存唯一 Next Move；下次啟動直接執行該步驟，直到原定完成條件滿足或有具體不可排除的外部依賴。
- Travel-Companion 每次開始設計討論、除錯、程式修改、測試或審查前，必須先讀 `docs/decisions/README.md` 決策總索引，定位本次相關 ID、狀態、階段、下一步／阻塞及載入連結；讀相關 ADR 主檔確認 Accepted 決策與範圍，再依索引與工作需求按需讀階段文件及 evidence。只在跨階段依賴、必要比較或驗證時額外讀其他階段；不得全量載入所有 ADR／附件。索引、主檔或必要階段文件無法讀取時，不得開始受影響的修改。README 只記狀態、目前階段、下一步、阻塞與載入連結；ADR 主檔保存 Accepted 決策及階段導航；目前階段文件是該階段持續執行紀錄的唯一維護位置，保存每輪工作、測試證據摘要、PASS／FAIL／BLOCKED、未完成項與下一步；根因調查／領域文件只保存其專責分析及原始證據，不取代階段進度日誌。進度、阻塞或下一步變更時同步更新階段文件與 README。文件管理權責及完整載入流程以 `docs/08_開發規範.md` 為權威。
- **提出即記錄、糾正即修訂（跨工作線持續規則）：** Agent 在分析、設計或執行過程中提出任何可能影響後續工作、範圍、實作、驗收或風險判斷的界線／假設／方案／限制時，必須在提出的同一工作切片，先記入該工作線唯一權威階段文件，標明日期、提出者（Agent）、內容、狀態（FACT／INFERENCE／PROPOSED／UNVERIFIED）、依據／反證、適用範圍、排除項及其對下一步的影響；並於 README 同步必要的狀態與權威連結。不得因尚未取得使用者核准、使用者尚未回應、或它不是 Accepted decision，就省略留存。使用者後續糾正／調整時，必須保留原提案與原始依據，將其標為 CORRECTED／SUPERSEDED，記錄使用者修正後的精確內容、日期、原因與適用範圍，更新現行摘要及受影響驗收條件；不得默默刪除原提案，也不得繼續沿用已被糾正的內容。未經使用者明確批准的提案仍是 Proposed，不構成實作授權；使用者明確核准的持續性決策仍依「定案即落檔」更新 ADR 主檔。每個後續切片開始前，先核對同一工作線權威文件中的現行界線、已糾正／廢止提案及尚待確認項，不能只依賴聊天記憶。
- **歷史移轉時機：** 不得因實作完成、發布、文件變舊或 AI 自認不再需要而移除 Accepted 決策。僅在使用者明確核准解除／取代，或原決策預先定義的客觀解除條件已有可驗證證據成立時，才可移入 `docs/decisions/history/`。有疑義就保持 Accepted 並詢問。
- **歷史移轉程序：** 記錄解除／取代日期、原因、證據及替代決策 ID；保留原文、標示 Retired／Superseded、移入 history、更新索引，最後讀回驗證路徑及連結。不得刪除或只在聊天／交接摘要中修改。
- 探索性討論與未核准提案不登記為 Accepted。修改違反既有 Accepted 決策時先停止受影響動作並取得核准。
- 若發現邏輯缺口、互相衝突的條件、未經證實的假設或可能影響結果的認知偏差，應直接說明具體證據、影響與可執行的改善方式。若差異會實質改變結果且無法安全推定，再請使用者決定。
- 不因迎合而隱瞞問題，也不為反對而反對；在安全、授權與既定範圍內，仍應忠實執行使用者的明確要求。
- 清楚區分已確認事實、合理推論、建議方案與尚未完成的驗證，不把未測試或未發布的結果描述成已完成。
# Node.js 執行環境辨識（OpenChatX Home／OpenChatX 通用）
- **不得將 OpenChatX 內建 Node.js 當成專案 Node.js。** OpenChatX Home／OpenChatX 的 Bash、MCP 或其他命令程序可能預設使用 OpenChatX 自帶的 runtime Node；例如家用端曾回報 `C:\Users\A-Haw\AppData\Local\Programs\OpenChatX\runtime\bin\node.exe`（v22.18.0），公司端曾回報 `C:\Users\ahow_ho\AppData\Local\Programs\OpenChatX\runtime\bin\node.exe`（v22.18.0）。這些都是 OpenChatX 工具執行環境，不代表 Travel-Companion 的 Node 版本，也不代表專案所安裝的 Node 不存在或版本錯誤。實際路徑及版本須以當次命令程序的檢查結果為準，不可把某一台主機的使用者目錄或 runtime 路徑套用到另一台主機。
- Travel-Companion 專案 Node 版本以專案 `.nvmrc`、`package.json` 的 `engines.node` 及指定主機上的實際安裝目錄為準；目前專案要求 `22.23.2`。家用端與公司端均應使用各自主機實際安裝的專案 Node，不可因兩端安裝位置不同而改變專案版本要求。其他主機不得未經檢查直接假定使用公司端或家用端的 Node 路徑。
- **Node 工作流程（兼顧正確性與 Token／命令成本）：**
  1. 每次開始一項 Travel-Companion 專案任務時，先確認目前實際執行主機身分（Windows `COMPUTERNAME`／`USERDOMAIN`）；若本次工作階段已取得且主機未切換，可沿用該身分，不需在每條命令重複查詢。
  2. 對該主機，優先沿用本工作階段或可信診斷紀錄中已驗證的專案 Node 安裝目錄；只有首次接觸該主機、路徑未記錄、檔案不存在、版本不符或疑似安裝異動時，才重新搜尋與驗證實際路徑。不得直接套用另一台主機的路徑。
  3. 每次執行依賴 Node／npm 的命令（包含 Node／npm 版本檢查、依賴安裝、測試、lint、build、Supabase CLI）時，必須在該次命令程序內將已確認的專案 Node 目錄放到 PATH 最前端，再執行命令。PowerShell 範例：`$env:PATH = '<該主機已確認的專案 Node 目錄>;' + $env:PATH`。這是單次程序設定，不寫入使用者或系統永久環境變數。
  4. 不需每次執行所有 Node 工具版本檢查；只檢查本次任務實際使用的工具，且必要時記錄 `(Get-Command node).Source`，確認解析到專案 Node 而非 OpenChatX `runtime\\bin\\node.exe`。
  5. 若主機身分、Node 路徑或版本有疑義，先停止依賴該環境的命令並查證；不得把 OpenChatX 內建 Node 的版本誤報為專案版本錯誤，也不得因此要求使用者重裝 Node。
- 公司端目前已驗證專案 Node 位於 `C:\nvm\v22.23.2\node.exe`，npm 為 `10.9.8`；此路徑只適用於已確認的公司主機 `TPEPC-TM7503-01`／`NICE-GREEN`，其他主機必須獨立確認。
- **瀏覽器操作工具選擇原則：** 在任何主機、環境或專案執行瀏覽器操作、分頁讀取、頁面導覽、網頁互動或 UI 驗證時，Agent 可依任務需求、工具可用性、可靠性、效率及安全性，自行選擇已授權且可用的瀏覽器操作工具，包括原生 CLI、Browser MCP 或其他已配置的瀏覽器操作工具。不得將單一工具指定為永久唯一工具，也不得僅因既有規則而排除其他可用工具。若工具切換涉及新的權限、外部連線、資料安全、敏感操作或不可逆操作，仍須遵守既有安全及授權規則。若某工具無法使用，Agent 應評估其他已授權且可用的工具，並在符合安全規則的前提下繼續完成工作，而非因單一工具失效就直接中止。
- 公司端原生 CLI 可執行檔目前已驗證位於 `C:\nvm\v22.23.2\node_modules\open-browser-use\native\windows-amd64\open-browser-use.exe`，版本 `0.1.42`；CLI npm wrapper 入口為 `C:\nvm\v22.23.2\node_modules\open-browser-use\cli\open-browser-use.js`。以上路徑僅適用已確認的公司主機；若日後升級、搬移或更換工具，需經使用者核准後更新。
- 專案工具檢查及測試命令可採單次程序 PATH 覆寫；不得擅自修改 OpenChatX 全域 runtime、安裝目錄或使用者全域 Node 設定。除非使用者另行授權，不做永久性環境變數修改。
- **既有診斷更正原則：** 過去若只在 OpenChatX 預設 shell 讀到 v22.18.0，應更正為「OpenChatX 內建 Node v22.18.0；專案 Node 版本須依專案設定及該主機安裝位置，在專案 PATH 下另行驗證」，不得將其列為專案工具阻塞。

# Supabase A/B 雙機測試資料同步規則
> **權威規格：** `docs/83_本機測試資料庫同步流程.md` 是唯一現行詳細規格。本節只摘要實作邊界。
- A（公司端）與 B（家用端）各自只操作本機 loopback Supabase。Git `origin/develop` 保存一份六表同步資料集，位置為 `supabase/test-fixtures/local-database/`；不複製 Docker volume，也不使用正式資料庫 dump。
- **三個時間欄位：** `local_last_changed_at` 與 `last_synced_at` 分別保存於每台電腦自己的本機 metadata；`git_last_changed_at` 保存於 Git manifest。A、B 的 `last_synced_at` 各自獨立，不會因另一台上傳／下載而自動改變。
- 本機專用 SQL `scripts/sql/testdata-sync-clock.sql` 由上／下載入口自動套用，建立單筆 metadata 與六個 INSERT／UPDATE／DELETE Trigger；它不是 Supabase migration，不得部署至正式資料庫。只保留最後變更時間，不記錄逐筆歷史或遞增版本號。
- **唯一方向判斷：** `local_last_changed_at > last_synced_at` 與 `git_last_changed_at > last_synced_at`。本機有變更且 Git 無變更才允許上傳；Git 有變更且本機無變更才允許下載；兩者都變更即停止；兩者都未變更則 unchanged。時間戳使用 UTC、固定微秒精度；不使用 checksum、hash、revision、parent、applied state 或 Git commit 時間判斷。
- **首次同步：** 初始來源明確執行 `npm run testdata:upload -- --initialize`；接收端先取得 Git 最新提交，再於本機同步範圍為空時明確執行 `npm run testdata:download -- --initialize`。NULL 基準不可套用一般四象限公式。
- 同步資料範圍為六張表：`trips`（僅 `is_public=false`）、`checklists`（僅 `scope=shared`）、其對應 `checklist_items`，以及私有行程的 `expenses`、`exchange_purchases`、`other_info_items`。不要求 `testPurpose`、`__testFixture` 或固定 TRIP ID／名稱。
- 不跨機傳輸 Auth users、參與者／participant Email map、owner／creator 身分、expense payer、帳戶／個資、session、token、密碼、附件中繼資料與 Storage 檔案；Trip 的本機參與者欄位及其他非同步範圍資料必須保留。敏感欄位／Email／憑證檢查不合格時停止。
- 下載先驗證資料結構、欄位、關聯與刪除影響，再於單一 SQL transaction 套用六表、驗證並將下載端 `local_last_changed_at`／`last_synced_at` 校正為 Git 時間；若刪除 Trip 會影響同步範圍以外的外鍵資料，停止而不連帶刪除。
- `/上傳資料庫` 只執行 `npm run testdata:upload`；通過判斷後只提交／推送資料集檔案並更新上傳端自己的 `last_synced_at`。`/下載資料庫` 只執行 `npm run testdata:download`；不執行 Git pull／commit／push。兩者皆不得操作正式 Supabase。
- Excel RPC 案例集是獨立資料集，依文件 106 及 `excel-rpc:dataset:*` 指令管理，不納入一般六表時間戳或上／下載判斷。完整口令 `commit/push/資料庫` 已廢止。

# 每次開始工作前：Git 與 Supabase 核對
- 每次開始任何專案任務，先在專案根目錄檢查 `git status --short --branch`、目前分支與 upstream；再執行 `git fetch origin`，確認本機與遠端差異。不得因任務看似只改文件就跳過。
- 若工作目錄乾淨、目前分支是 `develop`，且遠端只有可安全 fast-forward 的新提交，允許直接執行 `git pull --ff-only origin develop`，然後確認最新 commit 與工作目錄狀態。
- 若工作目錄有未提交修改或 untracked 檔案，先判斷其歸屬與用途；一般任務不得自動切分支、stash、覆寫或 reset。使用者明確下達「進行發布流程」時，授權依完整標準發布流程整理並提交本次發布所需變更。**分支治理原則：`develop` 是唯一開發、整合及發布候選來源；`main` 是已驗收發布內容的承接分支，發布時應收斂至本次已驗收的 `develop` 提交，不得反向將 `main` 當成另一條開發線，也不得為保留不必要的分支差異而建立雙向 merge。** develop→main 必須同步完整專案內容與已提交歷史，不得以產品候選白名單限制 Git 整合或只挑選部分檔案；文件、Skill、作業工具、測試程式及本機測試 fixtures 均屬 repository 內容。候選白名單只用於辨識本次版本的產品功能與驗收範圍，不得當作 repo stage／整合排除規則。發布前仍須檢查工作樹、分支/upstream、遠端差異、main 獨有提交及實際 production build/deploy 執行範圍；若 `main` 有 `develop` 未包含的提交，先檢視其提交意圖與實際檔案差異：確有仍有效且應保留的內容，應先以明確、可追溯的方式納入 `develop`，再以 `develop` 作為唯一來源；已過時或不應保留的分歧不得只為保留歷史而合併回 `develop`。若 `main` 與 `develop` 已分歧且無法 fast-forward 收斂，停止改寫遠端分支的步驟，回報兩側獨有提交、檔案差異及安全對齊方案，取得明確授權後才可採用帶有預期舊 SHA 的 `--force-with-lease` 將 `main` 對齊指定 `develop` commit；不得使用無條件 force push。不得 stash、reset、任意覆寫或以 AI 自訂白名單／候選隔離流程取代完整專案整合。一般任務若目前分支不是 `develop`，不得自行切換；標準發布流程可依階段切換 develop/main。
- **舊換電腦／資料庫交接流程（已停用，2026-11-04）：** 本段後續內容是歷史存檔，不得照此執行。歷史完整口令 `commit/push/資料庫` 已不再觸發資料庫交接。現行三個互斥入口為：一般 `commit`／`push`／`commit/push`（包括歷史完整口令 `commit/push/資料庫`）只做 Git；`/上傳資料庫` 只執行 `npm run testdata:upload`；`/下載資料庫` 只執行 `npm run testdata:download`。不得互相串接。
- **舊規則正文（已廢止、不可執行，僅留歷史）：** 原規則曾規定只有使用者明確輸入 `commit/push/資料庫` 才執行完整交接；一般 `commit`、`push`、`commit/push`、單次工作完成、暫停對話或提及換電腦都不觸發。收到完整指令後，先檢查分支/upstream、遠端差異與工作樹，確認哪些變更屬於本次交接；整理相關文件並執行適用驗證，僅對本次任務範圍內、驗證合格且無無關／歸屬不明變更的一般程式碼與文件進行精確 stage、commit、push。不可用 `git add .`，不可覆蓋、reset、強制推送或自動切換分支。**提交前 Fixture 格式相容性檢查：** 若本次一般程式碼／文件變更修改 `scripts/testdata-sync.mjs` 的 `readFixture`／manifest schema 驗證、`scripts/lib/testdata-revision.mjs` 的 revision 驗證，或其他會提高 Fixture manifest 格式要求的路徑，必須在一般 commit 前執行 `npm run testdata:validate:active`；`assertHandoffGitState()` 亦會在偵測到這些同步驗證程式變更時自動呼叫同一驗證函式，確保完整 `commit/push/資料庫` 流程不會漏掉檢查。此命令逐一讀取所有現存 `tc-test-*` fixture，僅對 `active`／`regression_pending` 狀態套用新版完整 manifest、父版本 Git 歷史、資料結構、筆數、敏感欄位與 checksum 驗證，任一此類 fixture 不合格即停止一般 commit/push。驗證成功後，才可提交同步程式／文件；若本次同時修正 fixture manifest，應將精確修正一併納入同一組已驗證變更，確保遠端程式與 fixture 格式相容。此檢查只讀檔案，不連線或修改資料庫；不得因格式驗證而執行 fixture publish。之後在 `develop` 直接執行 `npm run testdata:handoff:publish`；不可先執行 `npm run testdata:handoff`，避免先產生 fixture 差異而觸發安全停止。此 publish 入口自行判斷有無合格 fixture 變更，無變更就略過 commit/push；有變更時只有安全檢查全數通過才會精確提交／推送 fixture。若不在 `develop`、本機 Supabase 不可用、存在無關／歸屬不明變更、驗證失敗或 Git／fixture 安全檢查失敗，停止受影響的寫入操作並回報未完成項目，不可繞過檢查或宣稱已同步。最後提供一般 commit/push、fixture 交接、剩餘未提交內容與接收端接手指引。此流程不是正式發布：不合併 `main`、不部署、不清除資料；一般 commit/push 指令本身仍不授權執行本流程。
- Git pull 只同步檔案，不代表 Supabase 本機資料庫已同步。若任務涉及資料庫或 migration，另行檢查 `npx supabase status` 與 `npx supabase migration list --local`；確認 Docker／本機 Supabase 正常後，檢視所有待套用 migration SQL，再決定是否執行 `npx supabase migration up --local`。
- 套用可能刪除／重建資料、改變欄位型別或主鍵、刪欄位／索引、改寫資料、影響附件關聯的 migration 前，必須先建立可辨識且可還原的本機資料備份，並確認備份檔存在且非空。若無法可靠備份、無法確認還原方式，或 migration 會影響 Supabase Storage 物件，先停止並回報，不得冒險執行。一般純新增且不破壞既有資料的 migration 仍須先檢視 SQL 與驗證條件。
- 不得自動執行 `db reset`、刪除 Docker volume、`migration repair`、`db push --linked` 或其他正式環境寫入操作；正式 Supabase 的部署、資料修復或其他不可逆操作必須先取得使用者明確核准。
- 同步或 migration 失敗時，保存完整錯誤訊息與當下 Git／migration 狀態；不要反覆重試可能有副作用的命令，也不要為了讓狀態看起來一致而略過檢查。

# 標準發布流程（「進行發布流程」觸發）
- 使用者明確下達「進行發布流程」時，將其視為啟動本節完整標準發布工作流的指令，無須再要求使用者重複列出 commit、push、合併、部署、部署後整理文件及切回 develop。此指令明確授權在已確認的發布範圍內執行必要的 Git commit／push、develop 合併至 main、Git 版本標籤及既定部署命令；不代表核准尚未定案的產品內容。第四階段所需的正式部署動作（包括必要的正式 Supabase migration／schema 更新、正式資料庫部署或寫入、Edge Function 部署、Secrets 設定，以及 GitHub Pages 部署）均視為已獲授權，依本次已確認發布範圍直接執行，不再逐項要求使用者確認，並於完成後直接銜接第五階段及後續發布後驗收、切回 develop、文件定稿與再次 commit／push。此授權僅限第四階段為完成本次發布所必要且已審查的操作；仍須遵守 migration 審查、備份、相容性、資料安全、Secrets 最小揭露與既有停止條件，不得擴大到破壞性資料修復、清除資料、未列入本次發布範圍的正式環境變更，或尚未定案的產品內容。
- 全程以根目錄 `AGENTS.md` 的 Git 安全規則為優先。開始先檢查工作樹、目前分支、upstream 並 `git fetch origin`。若有與本次發布無關的未提交變更、untracked 檔案、分支／upstream 異常、尚未完成判讀的遠端分歧、無法判定變更歸屬或無法安全整合，停止受影響的發布寫入操作，保留現況並依階段 3 判讀／回報；不得 stash、reset、任意覆寫或以 `git add .` 混入無關檔案。
- **階段 1｜develop 準發布整理**：從 `develop` 開始；先確認本次發布範圍、版本號、release notes、路線圖、版本 metadata、程式碼與測試結果。依 `docs/08_開發規範.md` 的「發布前停止線」整理文件，確認 `14_專案現況總覽` 仍標示未發布／發布候選，盤點版本專屬文件與連結，標明尚未實作、未驗證及人工補驗事項。產品內容／版本資訊未定案、必要驗證失敗或發布範圍不清楚時停止並詢問，不得猜測。
- **階段 2｜develop 準發布驗證與 commit/push**：執行本次發布所需的 lint、測試、build、文件連結及其他專案專屬驗證；涉及 PWA／Service Worker、正式天氣鏈路或 Supabase 時，另執行實際相關的硬性檢查。檢視完整 `develop` 相對 `main` 的提交與檔案差異，確認每項產品變更的狀態、文件一致性，以及測試 fixtures／作業 scripts 不會被 production build/deploy 誤執行。完整專案內容均屬 Git 同步範圍；文件、Skill、作業工具、測試程式及本機測試 fixtures 不得僅因不屬產品功能而排除。只對本次確實需要的新變更精確 stage，禁止 `git add .`；若工作樹原本乾淨且 develop 已完整提交並推送，無須為了建立候選而製造額外提交。驗證通過後，以繁體中文建立必要提交並推送 `origin/develop`；若有真實未解決的程式錯誤、衝突或正式產物污染風險，停止受影響步驟並提供證據。
- **階段 3｜使 main 收斂至 develop 與發布驗證**：確認 `develop` 已推送且工作樹乾淨後，切換／更新 `main`，先檢查兩分支共同歷史、各自獨有提交及完整檔案差異。`develop` 是唯一發布來源；`main` 不得反向合併回 `develop`，也不得只為保留 main 的分支歷史而建立雙向 merge。若 `main` 有 develop 未包含的獨有提交，逐一檢視其提交意圖及實際檔案差異：仍有效且應保留的內容，先以可追溯方式納入 `develop` 並重新完成必要驗證／推送；已過時或不應保留的內容，不得為保留歷史而合併回 `develop`。若 `main` 是 `develop` 的祖先，將 `main` fast-forward 至已驗收的 `develop` commit；若兩者已分歧，且無法透過 fast-forward 使 `main` 指向該 `develop` commit，停止改寫遠端 `main`，列出兩側獨有提交、檔案差異與建議對齊目標，取得使用者明確授權後，才可使用指定預期舊 SHA 的 `--force-with-lease` 將 `main` 精確對齊已驗收的 `develop` commit；不得使用無條件 force push。整合目標是讓 `main` 與該次已驗收 `develop` commit 的檔案內容及分支指標一致，完整 repository 檔案均隨之同步，不得以產品候選白名單挑選檔案或刻意讓文件、Skill、作業工具、測試程式、fixtures 長期留在 develop。完成對齊後執行必要 lint／build／版本一致性驗證，再推送 `origin/main`，並核對本機／遠端 `main` 與 `develop` 是否指向預期的同一 commit。若有真實檔案衝突或無法可靠判定 main 獨有內容的處置方式，停止受影響步驟並具體回報，不得自行採取雙向 merge 或丟棄內容。
- **階段 4｜Git 版本標籤與正式部署**：確認 `main` 上的候選提交、版本號、版本 metadata、必要 migration／函式與驗收範圍一致後，依專案既定格式建立 annotated Git 版本標籤並推送。接著直接執行本次已確認發布範圍內完成部署所必要的全部正式環境動作，包括必要的正式 Supabase migration／schema 更新、正式資料庫部署或寫入、Edge Function 部署、Secrets 設定，以及 GitHub Pages 部署；以上均由「進行發布流程」口令預先授權，不必逐項再次詢問。完成後直接銜接階段 5 的部署結果確認、發布後 smoke、切回 `develop`，再進入階段 6 文件定稿及再次 commit/push。不得只憑命令成功、HTTP 200、metadata 或空結果宣告完整端到端驗收通過；依 `AGENTS.md` 的 PWA／天氣規則區分已驗證與待補驗項目。所有操作仍須先審查 migration／SQL、確認必要備份與回復方式、核對變更範圍及相容性，並遵守 Secrets 最小揭露、資料安全與既有安全停止條件。此授權不包含破壞性資料修復、清除資料、未列入本次發布範圍的正式環境變更或尚未定案的產品內容；若遇資料安全風險、無法可靠備份／回復、範圍不明或驗證失敗，仍須停止受影響操作並回報。
- **階段 5｜確認部署結果並回到 develop**：只有取得實際部署成功證據及 Product Owner／既定驗收流程要求的確認，才能把版本標記為「已發布」。不論部署成功或失敗，完成當次部署嘗試的狀態蒐集後，都必須安全返回 `develop`；切換前確認工作樹乾淨，若有未提交的部署紀錄或必要修改，先依明確檔案清單保存到安全的 develop 工作流程，不得遺失或覆寫。若無法安全切回，停止並明確回報目前分支，不能默默結束在 main。
- **階段 6｜develop 部署後文件定稿、再次 commit/push 並同步 main**：回到 `develop` 後，依實際部署證據整理文件，將 `14_專案現況總覽`、`02_產品開發路線圖`、版本更新紀錄、`archive/README.md`、本版專屬文件及所有相對連結更新為真實狀態；只把已實作、已部署且有證據的內容寫成完成，將未部署、失敗、未驗證及待補驗項目保留為明確狀態。完成檔案位置／連結盤點、`npm run verify:docs-links`、`git diff --check` 及必要檢查後，只 stage 本次發布後文件，使用繁體中文 commit 並推送 `origin/develop`。接著將 `main` fast-forward 至此最終 `develop` commit，推送 `origin/main`；若無法 fast-forward，依階段 3 的規則檢查分歧並取得必要授權，不得反向 merge `main` 回 `develop` 或自行改寫遠端歷史。最後核對本機及遠端 `main`、`develop` 均指向同一最終 commit，並將工作分支留在 `develop`。若部署未成功，文件不得宣告已發布；應記錄失敗／阻塞與下一步，再按同樣方式保存並推送狀態，仍須完成 main 對齊與最終分支核對。
- **階段完成條件**：發布工作只有在「候選版已驗證並推送 develop、`main` 已收斂並推送至該次已驗收的 develop commit、版本標籤與部署結果已核對、部署後文件已反映證據並再次 commit/push、最終本機及遠端 `main`／`develop` 指向同一 commit、工作分支回到 develop 且工作樹乾淨」全部完成時，才能回報完整完成。任何階段遇阻，回報已完成階段、阻塞原因、目前分支／Git 狀態、已部署與未部署事項、下一個安全步驟；不得把部分完成說成發布完成。
- 發布流程每次都須在回覆中提供階段狀態摘要，至少包含：develop 候選 commit、main 合併／推送結果、Git 版本標籤、部署證據與未通過驗收、部署後文件 commit、最終分支與工作樹狀態。不得因流程很長而省略「切回 develop」及「部署後文件再次 commit/push」兩個收尾步驟。
- **發布執行效率與重試控制（強制）：**
  1. 開始前一次盤點本次發布所需的檔案、指令、環境、驗證項目及證據來源，建立階段清單；先讀現有權威規範與最新狀態，不重複搜尋已確認的資訊。
  2. 將互相獨立的唯讀檢查合併／平行執行；有先後相依或副作用的命令必須分開，前一步成功並核對輸出後才執行下一步。不得為追求批次而把 migration、部署、Git 寫入或其他具副作用命令混成不可判讀的一串。
  3. 同一階段的檔案內容應以一次足夠範圍的讀取取得；修改前先列完整受影響檔案及連結，再集中修改，避免逐個檔案反覆讀取、修改、驗證。局部文字修改使用精確替換；涉及移動／刪除則先確認全部引用。
  4. 每個部署／寫入動作記錄唯一識別資訊及結果（例如 commit SHA、tag、migration version、workflow ID、job 狀態、部署 URL）。重試前先查詢原動作是否已成功或仍在執行；已成功的步驟不得重跑，狀態不明時先唯讀核對，禁止盲目重試可能有副作用的操作。
  5. 建置或部署失敗時，先保存完整錯誤、退出碼、當下分支／工作樹及產物／遠端狀態；只修復已證實的原因，再重跑最小必要步驟。若環境前置條件缺失（例如 `.env`／憑證／工具路徑），先確認是否應存在及其來源，不建立猜測性連結、不複製或輸出秘密；補齊後只重跑受影響步驟，不回頭重做已成功的 migration、tag 或其他部署。
  6. 公開 smoke 的 URL 必須由部署目標設定、實際公開 HTML／metadata 或部署輸出取得；先解析實際引用的 JS／CSS／manifest 路徑，再逐一檢查。禁止自行拼接未經確認的資產 URL。公開 HTTP 200、metadata 正確與應用端到端功能驗收分開記錄，不得互相替代。
  7. 驗證結果以階段證據表記錄「檢查項目、執行命令／來源、結果、識別碼或摘要、未涵蓋範圍」。同一證據在同一發布流程中只驗證一次；只有內容、部署版本或環境狀態改變時才重驗，並說明原因。
  8. 遇到錯誤先分類為環境、工具、程式／資料、外部服務或驗證證據問題；同一錯誤最多進行一次有根據的修正重試。再次失敗即停止該步驟並回報，不得用連續換工具／換命令碰運氣。
- **發布紀錄唯一歸檔規則（強制）：** 已發布版本的正式摘要與完整版本清單只寫入 `docs/archive/07_版本更新紀錄.md`；`docs/14_專案現況總覽.md` 只記目前版本與近期狀態摘要，`docs/02_產品開發路線圖.md` 只保留已發布版本精簡索引。RC／專項測試文件可獨立保留為驗證證據，但不得另建每版本一份的正式發布紀錄文件。正式發布證據需較長時，附於 `07` 對應版本條目或在該帳冊內設置版本小節；其他文件只連結 `07` 或必要的 RC／規格來源，不複製完整發布紀錄。歷史既有獨立紀錄不強制一次性搬遷，僅在本次發布收尾或明確文件整理時處理。

# 本專案回覆語言偏好
- 所有回覆皆使用繁體中文。

# PWA 更新接管硬性規則
- 必須沿用 V3.9.24／V3.9.27 已驗證的更新接管方案；不得以延長等待時間或再次執行下載檢查取代接管狀態修正。
- 驗證更新時仍必須同時核對頁面顯示版本、`registration.active`、`waiting`、`installing` 與 `navigator.serviceWorker.controller`；單一 metadata 或單次載入結果不足以證明流程正常。
- 當新版 worker 已是 activated replacement（`registration.active !== previousController`、狀態為 `activated`，且沒有 `waiting`／`installing`），由 `useAppUpdate` 唯一 reload owner 寫入最新版本並直接 reload；不得轉入 `ready-to-reload` 或要求使用者再次點擊。
- 初始自動更新流程對當次捕捉的 waiting Worker 最多送出一次 `SKIP_WAITING`；若 handoff timeout，只有同一 Worker 仍是 `registration.waiting` 且狀態為 `installed` 時，才可提供一次使用者明確觸發的「重新接管」。此入口只能對該 Worker 再送一次 `SKIP_WAITING`，不得呼叫 `registration.update()`、重新下載、重跑版本檢查或資料 preflight；每個 target version 最多一次人工 retry。
- `SKIP_WAITING` 的 Worker ACK 只證明訊息已送達 Worker；只有預期 Worker 已 `activated`、`registration.active` 與 `navigator.serviceWorker.controller` 均指向該 Worker，才算接管成功並由唯一 reload owner reload。ACK 不得取代 lifecycle／controller 證據。
- 沒有符合條件的 waiting Worker，或唯一一次人工重新接管失敗時，停止本次更新流程並提示使用者從 Android 最近使用的 App 完整關閉 Travel-Companion 後重新開啟；不得再顯示「重試更新」，不得以單純 reload 取代接管。
- 只有上述已驗證的 active／controlled 狀態可以完成更新；真正 timeout／error 必須保留目前版本並停止自動流程，不得宣告已更新。不得以靜態 metadata、單純 reload 或延長 timeout 取代 active／handoff 證據。
- 每次 `npm run build` 必須執行 `npm run verify:pwa-update-policy`，檢查目前 App／package／公開 metadata 版本與更新設定一致，以及 Vite PWA prompt 模式與版本 metadata 不進入 precache。此腳本只做設定一致性與 build 子測試掛載檢查，不重複實作版本演算法或 Worker lifecycle 測試。
- PWA 行為測試由專責腳本負責：`verify:update-policy`（版本政策演算法）、`verify:v3924-update-handoff`（主動更新與 handoff）、`test:service-worker-handoff`（MessageChannel／Worker ACK helper 與 Worker listener）、`verify:v31011-pwa-reload-confirmation`（stable replacement、waiting-only、pending marker／新頁面確認）、`verify:v3913-update-race`（更新與行程修訂競態）。這些項目必須保留在 build 鏈中；避免在新測試複製相同案例。若未來經 Product Owner 核准更動政策，才同步調整相關測試與規格。
- 任何修改 `useAppUpdate`、Service Worker、版本 metadata 或發布流程的工作，除 build 內的 `verify:pwa-update-policy` 外，都必須更新並通過 `npm run verify:v3924-update-handoff`、`npm run test:service-worker-handoff`、`npm run verify:v31011-pwa-reload-confirmation` 與 `npm run verify:v3913-update-race`；不得以靜態 metadata、單純 reload 或單次本機頁面載入取代 active/controller handoff 證據。

# 天氣正式鏈路驗證硬性規則
- 本機 Edge Function 成功不代表正式天氣鏈路成功；正式發布前必須區分 endpoint／授權、Google Places 座標、座標快取、Open-Meteo、lease／RPC、天氣快取寫入及 APP 顯示結果。
- 沒有正式環境合資格天氣卡片的實際 `fresh` 或 `stale` 結果時，不得宣告正式天氣端到端驗收通過；`results=[]`、OPTIONS 200、未授權 401 或空結果只算邊界／路由驗證。
- 天氣失敗只能回傳安全診斷碼與 opaque trace ID；不得回傳或記錄 API key、Authorization、Trip 內容、place ID、原始 provider body 或 secret 值。

# 診斷紀錄自動維護規則
- **診斷與階段紀錄分流規則：** 每次對 Travel-Companion 執行有意義的階段工作、診斷、除錯或驗證後，必須在同一工作階段更新對應既有權威文件。若屬 ADR 階段工作，工作進度、執行紀錄、測試狀態、阻塞及下一步一律更新在當前階段文件（例如 `ADR-001-S1-db-enforcement.md`），並同步更新 `docs/decisions/README.md`；根因調查文件（例如文件 116）只在新增／修正其專責根因分析或原始證據時更新，不得作為階段日誌。其他領域的持續追查仍更新其既定主文件，例如天氣 V3.10.7 RC 的 `docs/92_V3.10.7_多日天氣快取回寫追查計畫.md`。
- 每筆階段紀錄至少包含：日期／時間或測試輪次、工作範圍與環境、觀察到的證據、已確認事實、推論與尚未確認事項、PASS／FAIL／BLOCKED、未完成項、下一步、驗證結果及安全邊界。明確區分正式唯讀證據、本機隔離測試與正式寫入／部署，不能把假設寫成結論。
- 若診斷結果會影響發布狀態或專案當前目標，同步更新相應權威文件；不要重複建立多份內容相同的日誌。記錄完成後確認文件 diff，並保留原有未提交變更。
- 診斷日誌不得包含 API key、Authorization、Secrets、原始 provider body、完整座標、lease token 或不必要的個人／行程資料；以安全錯誤碼、布林結果與必要的 trace 關聯資訊為限。沒有明確授權不得因此部署正式函式、修改正式資料庫／Secrets、清除快取或進行 Git 發布操作。
