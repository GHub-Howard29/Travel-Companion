# Codex 協作指示

- 使用中文撰寫 commit 訊息。
- 未經明確指示，不自動 commit 或 push。**Git 與測試資料庫操作完全分離：** 一般 `commit`、`push`、`commit/push` 只依明確要求執行一般 Git commit／push。完整口令 `commit/push/資料庫` 已整個廢除，不再是有效指令；收到該完整口令時不執行任何動作，應告知使用者改用明確的 Git 指令或獨立資料庫口令。任何 Git 口令均不得呼叫 fixture export、upload、download、import、`testdata:handoff:publish` 或任何資料庫同步程式。
- **資料庫上傳觸發詞：** 使用者明確輸入 `/上傳資料庫` 時，只執行 `npm run testdata:upload`（`scripts/testdata-upload.mjs`）。此命令自行檢查並只上傳合格的本機合成 fixture 到 `origin/develop`；不得執行一般程式碼／文件 commit，不得 download/import，不得 pull，不得順便執行其他資料庫同步入口。必須保留既有分支、upstream、工作樹、敏感資料與 fixture 驗證安全停止條件；有無關／歸屬不明變更或安全檢查失敗時停止並回報。
- **資料庫下載觸發詞：** 使用者明確輸入 `/下載資料庫` 時，只執行 `npm run testdata:download`（`scripts/testdata-download.mjs`）。此命令只讀取本機 Git 已提交的 fixture 並更新目前主機自己的 loopback Supabase；不得執行 Git pull、commit、push、upload 或舊的 `db:sync:local`。若本機 Git 尚未取得目標 fixture，停止並明確提示需由使用者另外執行 Git pull／更新，不可自動替使用者執行。
- 上述 `/上傳資料庫`、`/下載資料庫` 是獨立資料庫操作口令；不得因一般任務完成、Git 操作、對話提及或另一口令而自動觸發。兩者皆不得連線或寫入正式 Supabase。
- 一般 Git 操作仍須檢查 Git 狀態、分支/upstream 與遠端差異，整理文件及執行適用驗證，只提交／推送本次任務範圍內且安全可交付的檔案；若工作樹含無關或歸屬不明變更、驗證失敗、分支／遠端狀態不安全，須保留現況並停止受影響的寫入操作，不可使用 `git add .`、強制覆寫或 reset。**一般 `commit`／`push`／`commit/push` 的唯一同步目標是本機 `develop` 與遠端 `origin/develop`：在 `develop` 上提交本次授權範圍的變更並推送 `origin/develop`，確認兩者同步後即完成。此類一般操作不得 checkout、pull、merge、rebase、push、更新或以任何方式同步本機／遠端 `main`；不得因 `main` 落後、分歧或看似可 fast-forward 而擴張授權。只有使用者明確說「進行發布流程」時，才可依標準發布流程操作與同步 `main`。**一般 Git 操作不部署、不清除資料、不自行切換分支；若不在 `develop`，不得自行切分支或推測同步方向，須回報狀態與阻礙。
- **敏感稽核資料排除同步：** `docs/decisions/active/GC-MERGE-01-google-cloud-project-consolidation-assessment.md` 全檔，以及 `docs/decisions/README.md` 中 GC-MERGE-01 的稽核索引列，屬內部敏感稽核資料，不得納入一般 Git commit／push 或發布流程。稽核主檔須從 Git index 取消追蹤並保留本機檔案，且由 `.gitignore` 排除；README 本身仍是正常受版本控制的共用索引，只移除 GC-MERGE-01 稽核列，不得整份排除。提交前必須確認主檔未被追蹤／stage、README 不含該稽核列，且不得因其他文件有變更而連帶提交。
- **新對話續行入口：** 新對話只有在使用者開啟訊息主動提供有效 handoff UUID 時，才恢復指定工作；未提供 UUID 時只處理當前請求，不自動接續其他工作。同一對話中明確要求繼續，則沿用目前上下文。完整條件、無效 UUID 處置、權威文件核對及授權邊界，以 [docs/08_開發規範.md](docs/08_開發規範.md)「調查執行與跨對話續行」為唯一權威。
- **文件修改防覆蓋規則（所有工作線適用）：** 編輯任何既有文件時，必須先讀取工作目錄中的最新文件狀態，直接以最新內容為基礎進行局部修改；不得使用先前讀取、快取或其他位置的舊版本文件，整份覆蓋目前文件。優先採用局部修改，保留既有內容及其他工作線已完成的修改。寫入前必須確認文件自讀取後未被其他工作線更新；若已變動，停止原寫入、重新讀取最新內容並整合修改，不得以舊內容強制覆寫。若工具支援條件式寫入／版本比對，應以讀取時的版本或雜湊作為寫入前置條件；若不支援，至少在寫入前重新讀取並比對相關內容，必要時使用可避免競爭寫入的鎖定或序列化方式。寫入後重新讀取文件並檢查 diff，確認沒有遺失、覆蓋或刪除非本次任務產生的內容。無法確認最新版本或安全整合時，不得強制覆寫，應保留現況並回報衝突。此規則不取代 Git 暫存、commit／push 的修改歸屬檢查。
- **低 Token 啟動：** 單純進入專案只回報最小必要狀態，不讀取舊工作；跨對話續行依上一條入口摘要及 `docs/08_開發規範.md` 的唯一權威規則。未變更檔案／Skill／Rule 不重讀；大型文件先定位再讀必要區段。不得為單純啟動執行 fetch、diff、build/test、列 Goals 或啟動子代理；發布審查僅在使用者明確要求時啟動。
- **低 Token 證據工作流程 Skill：** 當 Travel-Companion 任務屬於程式搜尋、除錯、跨檔案分析、程式碼審查、測試覆蓋／測試結果調查，或需要整理供子代理使用的證據包時，先使用 OpenChatX `skill_search` 搜尋 `travel-companion-evidence-efficient`，並將搜尋結果回傳的完整 `name` 原樣用於 `skill_search` 的 `load` 動作；依載入內容執行低成本定位、選擇性讀取與證據整理。單純專案啟動／狀態回報、一般文件閱讀或不涉及程式證據的任務，不需要載入此 Skill。若目標主機未安裝此 Skill、搜尋不到或載入失敗，應明確回報並沿用本文件既有讀取原則，不得假裝已套用或反覆搜尋。
- **調查／除錯工作：** 遵循 [docs/08_開發規範.md](docs/08_開發規範.md)「調查執行與跨對話續行」；只在此類任務載入，不將完整調查流程常駐於本檔。
- **同一對話續行：** 使用者在目前對話明確要求繼續時，沿用目前上下文與 `docs/08_開發規範.md` 所定的權威紀錄與唯一 Next Move。
- **決策文件流程：** 相關設計／實作／審查先讀 `docs/decisions/README.md`，再按需讀 ADR 主檔與階段文件；索引、決策狀態、階段進度及歷史移轉規範依 `docs/08_開發規範.md`，不得全量預載 ADR／附件。
- **提案與歷史管理：** Proposed 不構成實作授權；提案記錄、使用者糾正、Accepted 決策解除及移入 history，依 `docs/08_開發規範.md`「文件規範」執行。修改 Accepted 決策須先取得使用者核准。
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

# Supabase 本機測試資料同步（按需）
- 唯一詳細規格為 [docs/83_本機測試資料庫同步流程.md](docs/83_本機測試資料庫同步流程.md)；涉及同步時必須先讀取該文件，不在 AGENTS 重複資料範圍、時間戳、欄位及 transaction 規則。
- `/上傳資料庫` 與 `/下載資料庫` 是互斥的獨立操作，只執行各自指定入口；一般 Git 指令不觸發資料庫同步。兩者只可操作本機 loopback Supabase，絕不連線／寫入正式 Supabase。
- Excel RPC 案例集依文件 106 獨立管理；不納入一般六表同步。完整口令 `commit/push/資料庫` 已廢止。

# 每次開始工作前：Git 與 Supabase 核對
- 每項實際工作開始時，先檢查 `git status --short --branch` 並核對目前分支與 upstream；若目前分支不是 `develop`，一律回報目前分支及 upstream，停止工作並等待使用者下一步指令，不得自行切換分支。只有任務涉及遠端狀態、commit／push、發布或使用者要求最新遠端資訊時才 `git fetch origin`；單純文件／本機工作不自動 fetch。
- 不因開始一般任務而自動 pull。只有本次任務確實需要最新 `develop` 程式碼、已核對遠端僅有可安全 fast-forward 的新提交，且工作樹乾淨時，才可執行 `git pull --ff-only origin develop`；其他情況保留目前 checkout。
- 若工作目錄有未提交修改或 untracked 檔案，先判斷其歸屬與用途；一般任務不得自動切分支、stash、覆寫或 reset。使用者明確下達「進行發布流程」時，授權依完整標準發布流程整理並提交本次發布所需變更。**分支治理原則：`develop` 是唯一開發、整合及發布候選來源；`main` 是已驗收發布內容的承接分支，發布時應收斂至本次已驗收的 `develop` 提交，不得反向將 `main` 當成另一條開發線，也不得為保留不必要的分支差異而建立雙向 merge。** develop→main 必須同步完整專案內容與已提交歷史，不得以產品候選白名單限制 Git 整合或只挑選部分檔案；文件、Skill、作業工具、測試程式及本機測試 fixtures 均屬 repository 內容。候選白名單只用於辨識本次版本的產品功能與驗收範圍，不得當作 repo stage／整合排除規則。發布前仍須檢查工作樹、分支/upstream、遠端差異、main 獨有提交及實際 production build/deploy 執行範圍；若 `main` 有 `develop` 未包含的提交，先檢視其提交意圖與實際檔案差異：確有仍有效且應保留的內容，應先以明確、可追溯的方式納入 `develop`，再以 `develop` 作為唯一來源；已過時或不應保留的分歧不得只為保留歷史而合併回 `develop`。若 `main` 與 `develop` 已分歧且無法 fast-forward 收斂，停止改寫遠端分支的步驟，回報兩側獨有提交、檔案差異及安全對齊方案，取得明確授權後才可採用帶有預期舊 SHA 的 `--force-with-lease` 將 `main` 對齊指定 `develop` commit；不得使用無條件 force push。不得 stash、reset、任意覆寫或以 AI 自訂白名單／候選隔離流程取代完整專案整合。標準發布流程可依階段切換 develop/main。

- Git pull 只同步檔案，不代表 Supabase 本機資料庫已同步。若任務涉及資料庫或 migration，另行檢查 `npx supabase status` 與 `npx supabase migration list --local`；確認 Docker／本機 Supabase 正常後，檢視所有待套用 migration SQL，再決定是否執行 `npx supabase migration up --local`。
- 套用可能刪除／重建資料、改變欄位型別或主鍵、刪欄位／索引、改寫資料、影響附件關聯的 migration 前，必須先建立可辨識且可還原的本機資料備份，並確認備份檔存在且非空。若無法可靠備份、無法確認還原方式，或 migration 會影響 Supabase Storage 物件，先停止並回報，不得冒險執行。一般純新增且不破壞既有資料的 migration 仍須先檢視 SQL 與驗證條件。
- 不得自動執行 `db reset`、刪除 Docker volume、`migration repair`、`db push --linked` 或其他正式環境寫入操作；正式 Supabase 的部署、資料修復或其他不可逆操作必須先取得使用者明確核准。
- 同步或 migration 失敗時，保存完整錯誤訊息與當下 Git／migration 狀態；不要反覆重試可能有副作用的命令，也不要為了讓狀態看起來一致而略過檢查。

# 標準發布流程（按需載入）
- 僅在使用者明確下達「進行發布流程」時載入並遵循 docs/08_開發規範.md「標準發布流程」；一般 commit／push 不觸發。
- 未明確指定 DEBUG／PATCH 時，預設一般正常版本更新。發布口令授權範圍、Git 分支治理、六階段流程、部署停止線、證據及完成條件均以 docs/08 為唯一詳細規格。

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
