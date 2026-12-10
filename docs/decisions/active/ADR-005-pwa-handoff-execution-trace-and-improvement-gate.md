# ADR-005：PWA 接管執行過程記錄及後續改善判定

- **ID：** ADR-005
- **狀態：** Accepted（2026-11-30；2026-12-02 核准 S5 有界人工重新接管與 Worker ACK 修訂）
- **記錄日期：** 2026-11-30
- **適用範圍：** PWA Service Worker 更新接管、跨 reload 更新結果確認、PWA 診斷匯出及管理者權限
- **既有政策依據：** 根目錄 `AGENTS.md`「PWA 更新接管硬性規則」；既有更新行為與專責驗證維持原狀，僅依 2026-12-02 S5 核准範圍增加 Worker ACK 與一次有界人工重新接管
- **目前階段紀錄：** [ADR-005-S5 實作與自動化驗證](ADR-005-S5-diagnostic-export-admin-access-implementation.md)；S4 核准：[S4](ADR-005-S4-diagnostic-export-and-admin-access-approval.md)；前序：[S3](ADR-005-S3-localstorage-cross-reload-diagnostics-assessment.md)、[S1](ADR-005-S1-pwa-handoff-execution-trace.md)、[S2](ADR-005-S2-dynamic-evidence-and-failure-snapshot.md)
- **相關既有證據：** [V3.11.12 更新接管失敗證據／路段診斷紀錄](ADR-002-2026-11-30-route-flicker-diagnostics.md) §10；[ADR-003](ADR-003-weather-interval-forecast.md) 部署後回歸脈絡
- **專案狀態入口：** [決策總索引](../README.md)

## 目的

針對 Android standalone PWA 更新過程中，曾觀察到新 Service Worker 安裝後停留於 waiting、接管等待逾時，以及手動恢復後再次發生 worker-ready timeout 的情況，建立可追溯的執行過程記錄，查明接管流程實際發生了什麼，並依證據判定後續是否需要改善及其最小範圍。

本 ADR 管理調查、診斷改善及驗收。S4 已核准沿用既有 LocalStorage／SessionStorage 補足 bundle confirmation events 與匯出 marker snapshot，並將 PWA 診斷匯出固定放在版本資訊、限制現有兩位 super_admin Email 使用。2026-12-02 另核准 S5 最小更新接管修訂：加入 Worker message ACK／狀態觀測，並在首次 handoff timeout 後，僅對仍為 `registration.waiting` 且 `installed` 的同一 Worker 提供一次人工 `SKIP_WAITING` retry；不重新下載、不重跑 `registration.update()`／版本檢查／資料 preflight。只有預期 Worker 已 activated 且同時成為 `registration.active` 與頁面 controller 才 reload；沒有符合條件的 waiting Worker 或人工 retry 失敗，則停止並提示完整關閉／重新開啟 PWA。

## 現況與待釐清因果鏈

目前可確認的現象與限制：

- 新 Worker 曾完成 installed 並進入 waiting。
- 呼叫端記錄的 `skip-waiting-call-resolved` 只能證明呼叫端 Promise resolve，不能證明 Worker 收到訊息、執行 `skipWaiting()` 或成功進入 activated。
- 曾發生 15 秒 handoff timeout；後續手動恢復流程又發生 30 秒 worker-ready timeout。
- 現有診斷使用 localStorage 保存有限筆事件，並透過 pending target version／reload marker 跨 reload 關聯。
- Bundle 版本不符目前僅有 console warning，尚不足以形成可跨 reload 查證的完整失敗紀錄。
- S2 已以桌面 Chrome 真實瀏覽器驗證 App 原生更新流程、Worker lifecycle、controller 接管、reload 後 bundle match／mismatch，以及 handoff timeout／manual recovery 快照；此證據不能替代 Android standalone 實機驗收。Worker 端沒有 ACK，失敗時仍無法直接判斷訊息是否抵達。

調查必須把以下階段分開觀測，不得以其中一項替代另一項：

1. 頁面端發送接管訊息。
2. Service Worker 是否實際收到訊息；若既有機制沒有 ACK，須明確記錄此可觀測性限制，不自行增設協定。
3. Worker 是否呼叫 `skipWaiting()`，以及可取得的執行結果。
4. Worker registration 狀態與 lifecycle 轉換（installing／waiting／active 等）。
5. `controllerchange` 是否發生，以及 controller 是否確實指向預期 Worker。
6. handoff／worker-ready timeout 的實際觸發點與進入 recovery 的狀態快照。
7. reload 前 pending marker 的建立，以及新 document 啟動後 bundle version 與 target version 的比對結果。
8. 成功、失敗或版本不符時，marker 的保留／清除結果與可追溯事件。

每項觀測均須標明資料來源、時間點、是否為直接證據，以及「未取得」和「不存在」的差別。

## 執行階段與退出條件

### S1 — 唯讀確認接管實際機制

- 讀取目前頁面端更新呼叫、Vite／Workbox Service Worker 生成方式、message handler 與 lifecycle 事件來源。
- 確認現有程式可直接觀測的事件、只能間接推論的事件，以及現有工具／測試是否可觸發與捕捉。
- 不新增 message contract、ACK、第二套 handoff 協定或額外 skipWaiting 呼叫。
- **交付物：** 以實際檔案及呼叫鏈為依據的因果鏈清單、觀測來源表、目前不可觀測的環節及最小測試策略。
- **Exit：** 每個因果環節均標示已確認／未確認／不可直接觀測，並有對應證據或明確阻塞原因。

### S2 — 補足必要的動態證據與失敗快照

- 先以最小測試驗證 page-side 控制流程，再評估真實瀏覽器 Service Worker integration 的可行性。
- 對 timeout／recovery 保存足以判讀的階段、時間及 registration／worker／controller 狀態；無法取得的欄位明確標示 unavailable，不得臆測為 null 或不存在。
- 明確區分 mock、真實瀏覽器 Service Worker integration 與 Android standalone 實機證據；mock 不可宣稱驗證真實瀏覽器訊息派送或 Android lifecycle。
- **交付物：** 動態測試證據、timeout 至 recovery 的狀態快照、尚未覆蓋的觀測環節。
- **Exit：** 能以測試證據區分呼叫端完成、Worker 接收／執行、controller 接管與 reload 後版本確認；不能取得的部分已明確列為限制。

### S3 — 判定跨 reload 診斷保存是否需要改善

- 依 S1／S2 證據，判定現有 localStorage 是否足以保存必要關聯資訊及事件。
- 優先沿用現有儲存方式；只有證據證明容量、跨 context 可見性或可靠性不足時，才提出替代儲存方案。不得預設引入 IndexedDB。
- 明確定義 pending marker／診斷事件的寫入順序、reload 前保存、new bundle match／mismatch 結果，以及何時清除 marker；不得先清除 marker 再記錄確認結果。
- 診斷僅限本機，不增加遠端 DB／RPC／自動上傳；遵循最小資料 allowlist，不記錄 URL query、credentials、Token、使用者或 Trip 內容。
- **交付物：** 是否需要改善的判定及理由；若需要，提出最小資料模型、寫入時序、失敗語意、相容性與清理策略。
- **Exit：** 有證據支持「維持現況」或「提出最小改善方案」其中一項，不以增加架構本身作為完成標準。

### S4 — 改善方案審核與授權閘門（EXIT PASS）

- 2026-11-30 Product Owner 核准 S3 的 A+B 最小改善：新增 `reload-bundle-confirmed`／`reload-bundle-mismatch` 事件，匯出加入 pending target、reload-attempt 與 session recovery snapshot；Storage 讀取失敗不得使匯出失敗。
- 同日核准 PWA 診斷匯出入口固定移至 `VersionInfoModal`（版本資訊），從 `UpdatePrompt` 移除；僅已登入且目前登入 Email 對應 `admin_users.role='super_admin'` 時可見及使用。正式資料目前有兩筆 super_admin 帳號；BUG039 入口必須採用相同權限判斷。
- 不硬編碼 Email；沿用 `useTripWorkspace` 以登入 Email 查詢 `admin_users` 的既有權限來源。未登入、沒有登入 Email、一般參與者或 `trip_editor` 一律拒絕。
- S4 不核准任何更新協定、reload owner、skipWaiting、timeout、controller／recovery 政策變更。
- **S4 EXIT PASS：** A+B、入口位置、管理者權限及 BUG039 權限一致性範圍均已明確核准。詳細決策見 [ADR-005-S4](ADR-005-S4-diagnostic-export-and-admin-access-approval.md)。

### S5 — 實作、驗證及 Android standalone 驗收

S4 已取得明確程式修改授權，依 S4 核准範圍執行：

- 只實作 S4 與 2026-12-02 S5 修訂核准的最小變更，不順帶重構更新流程或建立通用診斷平台。
- 增加現有 `SKIP_WAITING` message 的 Worker ACK；初始自動接管失敗 timeout 後，只對同一個仍為 `registration.waiting`／`installed` 的 Worker 開放一次人工 retry，且不得重跑更新檢查、下載或資料 preflight。
- 人工 retry 成功與否仍以預期 Worker activated、`registration.active` 與頁面 controller 一致為準；成功後沿用唯一 reload owner，失敗或無 waiting Worker 則提示完整關閉／重新開啟 PWA。
- 保留並更新既有專責驗證，不重複建立相同測試：
  - `npm run verify:pwa-update-policy`
  - `npm run verify:v3924-update-handoff`
  - `npm run verify:v31011-pwa-reload-confirmation`
  - `npm run verify:v3913-update-race`
  - `npm run build`
- 依修改範圍加入真實瀏覽器 Service Worker integration 驗證；mock 結果不得代替真實瀏覽器 lifecycle。
- 最終以 Android standalone 實機驗收：成功接管及 reload 後版本確認、接管失敗與 timeout recovery、重複操作防護，以及重啟後診斷紀錄連續性。
- **Exit：** 所有適用自動化驗證通過，Android standalone 實機項目有實際證據；未通過或無法執行者明確標示 FAIL／BLOCKED，不得宣稱完成。

## 2026-12-10 核准：PWA 更新準備效率計時診斷

使用者於 2026-12-10 明確核准新增最小更新準備效率診斷，作為 ADR-005 既有本機更新診斷的延伸；本項只量測與記錄，不改變更新產品行為。

### 核准範圍

- 沿用 `src/hooks/useAppUpdate.ts` 現有 `recordUpdateDiagnostic()`、LocalStorage 診斷 key、版本資訊匯出及既有事件保存限制。
- 分別記錄更新呼叫開始、`registration.update()` 完成耗時、Worker `installing` 開始與狀態轉換、Worker 進入 `installed`／`waiting`、worker-ready 結果，以及從更新呼叫開始至 Worker 可接管的 `updatePreparationElapsedMs`。
- 記錄可觀測的安裝失敗／`redundant` 結果與耗時；無法取得的階段不得推測或填入虛構數值。
- 所有計時使用同一頁面生命週期內的單調計時來源（`performance.now()`）；事件時間戳仍沿用既有診斷格式。若需要跨 reload 比對，只輸出既有資料模型可表達的摘要，不增加全域追蹤 ID 或新的長期儲存機制。
- 明確區分 `registration.update()` 檢查耗時、Worker 安裝準備耗時及整體準備耗時；不得將其描述為精確網路下載時間或下載速度。瀏覽器未提供個別 precache 資源下載耗時時，不推算單檔／總網路傳輸速度。

### 排除範圍與不變條件

- 不新增資料庫、RPC、Edge Function、遠端監控、自動上傳或新的診斷入口。
- 不新增 IndexedDB、全域 UpdateSession ID、長期保留機制或重複的計時架構。
- 不改 `registration.update()` 呼叫頻率、更新檢查時機、`SKIP_WAITING`、Worker ACK、handoff timeout、人工 retry 次數、唯一 reload owner、reload gate、版本政策或 UI 更新行為。
- 診斷失敗不得阻斷或改變更新流程；不得記錄 URL query、credentials、Token、個人資料或行程內容。
- 只更新必要的既有專責測試與本階段紀錄；不 commit、push、發布或部署。

### 驗收條件

- 自動化測試可驗證各階段耗時計算、安裝成功／`redundant`／ready timeout 的結果，以及計時診斷失敗不影響更新流程。
- 既有 PWA 更新政策、handoff、Worker ACK、reload confirmation 與 race 專責驗證全部通過，完整 build 通過。
- 診斷匯出可辨識檢查耗時、Worker 安裝耗時及整體準備耗時；欄位與事件語意不宣稱瀏覽器未提供的網路傳輸效能。
- 本機自動化與桌面瀏覽器證據不得冒充 Android standalone 實機驗收；未執行的實機項目保持待驗。

## 全程硬性邊界

1. 不延長 handoff timeout；handoff recovery 狀態不得保留會重新執行下載檢查的「重試更新」入口。尚未進入 handoff 的下載／資料 preflight 錯誤可保留原本合法的更新重試。
2. 唯一 reload owner 維持不變；初始自動更新流程只送一次 `SKIP_WAITING`。只有首次 handoff timeout 且同一 Worker 仍為 waiting／installed 時，才允許一次使用者明確觸發的人工 retry。
3. 人工 retry 不得呼叫 `registration.update()`、重新下載、重跑版本檢查或資料 preflight；以 target version 限制每次更新最多一次人工 retry。
4. Worker ACK 只證明訊息抵達；只有預期 Worker 已 activated，且 `registration.active` 與 `navigator.serviceWorker.controller` 均指向該 Worker，才可 reload。
5. 沒有符合條件的 waiting Worker 或人工 retry 失敗時，停止更新並提示使用者完整關閉／重新開啟 PWA；不得單純 reload。
6. 不新增第二套 handoff protocol；ACK 僅使用現有 `SKIP_WAITING` message 搭配 MessageChannel 回覆。
7. 不新增 IndexedDB、全域 UpdateSession ID 或長期保留機制。S4 已明確核准 PWA 手動複製匯出入口，固定位於 `VersionInfoModal`，並限現有兩位 super_admin Email 使用；BUG039 既有入口沿用相同權限判斷。
8. 診斷資料採本機最小化保存；不得增加遠端記錄、DB/RPC 或自動上傳。
9. 不執行 commit、push、部署或正式資料庫操作；須依各自流程另行授權。
10. 一個 Step 完成即檢查交付物與退出條件；若失敗只處理該失敗點，不重跑已通過項目、不無限換方式調查。確實無法取得證據時記錄 BLOCKED、原因與唯一下一步。

## 驗證層級

| 層級 | 可證明事項 | 不可替代事項 |
|---|---|---|
| Mock／page-side test | 呼叫端狀態機、timeout/recovery 分支、marker 時序 | 真實 Worker message delivery、瀏覽器 lifecycle |
| 真實瀏覽器 Service Worker integration | 瀏覽器中的 message dispatch、Worker handler、registration/controller lifecycle | Android standalone 實機相容性 |
| Android standalone 實機 | 實際 PWA 更新、reload、重啟後診斷連續性 | 不得由桌面瀏覽器或 User-Agent 模擬代替 |

## 退出與維護

- 本計畫的目標是完成接管因果鏈的可追溯證據，並對是否改善作出可驗證判定；不以「新增了多少診斷事件」或「完成程式修改」作為唯一成功指標。
- 若 S1–S4 證明現有機制已足夠且沒有必要改善，得以「維持現況／不修改」結案，並保留證據。
- 每輪只在當前階段紀錄更新工作進度、證據摘要、PASS／FAIL／BLOCKED、未完成項及下一步；目前階段為 [ADR-005-S5](ADR-005-S5-diagnostic-export-admin-access-implementation.md)，S4 核准紀錄為 [ADR-005-S4](ADR-005-S4-diagnostic-export-and-admin-access-approval.md)，前序紀錄為 [S3](ADR-005-S3-localstorage-cross-reload-diagnostics-assessment.md)、[S1](ADR-005-S1-pwa-handoff-execution-trace.md) 與 [S2](ADR-005-S2-dynamic-evidence-and-failure-snapshot.md)。本 ADR 維護固定範圍及階段入口。
- **工作啟動後的續行指引：** 本工作已由有效 handoff UUID 或同一對話的明確續行指示啟動後，先讀決策總索引、本 ADR 及目前階段紀錄，從唯一明確 Next Step 接續；不得重新盤點已完成階段或重跑已通過驗證。

## 2026-12-02 V3.11.18 實機證據補充

- 使用者提供的診斷匯出已保存於 [ADR-005-S5 V3.11.18 handoff diagnostic JSON](ADR-005-S5-2026-12-02-v3.11.18-handoff-diagnostic.json)，判讀與階段狀態記錄於 [ADR-005-S5](ADR-005-S5-diagnostic-export-admin-access-implementation.md)「2026-12-02 V3.11.18 實機更新接管結果」。
- 同一匯出中，V3.11.17 handoff 為 timeout；後續 bundle confirmation 因 `reloadAttemptVersion=null`，不能證明自動 reload。V3.11.18 則觀察到 expected Worker `activating → activated`、`controllerchange`、Active／Controller 均指向 expected Worker，handoff 結果為 `controlled`，並確認 3.11.18 bundle。
- 本次證據增加一筆 V3.11.18 實機更新接管 PASS 樣本，不改變 S5 整體狀態：Android standalone 其他既定驗收仍待完成，且 V3.11.17 timeout 的平台根因尚未確定。
