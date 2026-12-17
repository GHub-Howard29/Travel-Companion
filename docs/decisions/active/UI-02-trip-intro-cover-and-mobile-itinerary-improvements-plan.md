# UI-02：旅程首次進入封面介紹與行程介面改善規劃

- **ID：** UI-02
- **狀態：** In Progress（2026-12-11；註解 1～4 已實作並完成自動化驗證；使用者已明確授權註解 5 程式落地，初版已完成並通過 build／lint／日期生命週期回歸；Android standalone 實機與封面視覺驗收待完成）
- **建立日期：** 2026-12-11
- **範圍：** 依 2026-12-10 瀏覽器註解 1～5，規劃每日行程管理列、日期頁籤、日本星期表示、編輯旅程取消／儲存操作，以及切換旅程後首次進入的滿版封面介紹頁。
- **決策原則：** 以手機操作為優先；介面密度、封面構圖及觸控操作以直式手機畫面為基準。
- **授權邊界：** 使用者已明確授權註解 5 程式落地實作；本次授權不包含正式資料庫 migration 套用、正式部署，亦不包含本次程式變更的 Git commit/push。

## 1. 目標

將五項瀏覽器註解收斂為可實作、可驗收的 UI 規格。封面介紹頁是本次新增的主要流程；其餘四項為獨立的小幅介面改善，不應因封面流程而被遺漏或延後。

## 2. 註解 1：每日行程管理列調整

### 現況
每日行程管理區塊目前先顯示「Day N／行程管理」，下一排才是「重整路線、調整順序、調整時間、新增活動」四個入口。

### 規劃
1. 將四個操作入口移至區塊第一排。
2. 原本的「Day N／行程管理」移至第二排。
3. 保留四個入口既有功能、權限、按鈕文字與觸發行為，不在本次改變操作語意。
4. 第一排按鈕在手機窄螢幕需保持可辨識與可觸控；必要時允許合理換行，不得擠壓到文字重疊或按鈕過窄。
5. 既有提示文字維持在管理區塊內，位於兩排內容之後或目前提示位置的合理延續位置，不改寫其功能說明。

### 驗收
- 四個入口出現在管理區塊上排，Day N／行程管理在下排。
- 四個按鈕仍可正常使用，權限限制不變。
- 手機寬度下無水平溢出、文字重疊或觸控區過小。

## 3. 註解 2、3：日本星期表示設定

### 使用者需求（依後續澄清修正）
- 在「編輯旅程」增加「顯示日本星期表示」設定；勾選後顯示日本星期字元，不需要辨識旅程目的地國家。
- 此設定是旅程層級的顯示偏好，與旅程型態／地區無關。
- 勾選後，日期頁籤在 D1、D2 等代號旁增加日本星期代號；未勾選時維持原樣。

### 規劃
1. 在旅程編輯設定中，新增獨立核取選項「顯示日本星期表示」。
2. 此選項不依旅程地區或型態條件顯示，所有旅程均可自行決定是否使用日本星期字元。
3. 設定值保存於旅程資料，切換裝置或重新載入後仍保留。
4. 日期頁籤格式建議為「D1（月）」、「D2（火）」、「D3（水）」；採日本常用的一字星期標示：日、月、火、水、木、金、土。
5. 星期依旅程日期計算，不依使用者裝置目前日期或所在地時區推算。
6. 只有選項啟用時顯示星期代號；選項關閉時不顯示日本星期字元。
7. 本設定不改變日期頁籤原本日期、農曆標示、天數或行程資料。

### 驗收
- 任一旅程勾選時，各日期頁籤顯示正確星期代號。
- 任一旅程未勾選時，頁籤維持原顯示。
- 星期計算跨月份、跨年度及閏年日期正確。
- 儲存、重新載入及另一裝置讀取後設定一致。

## 4. 註解 4：編輯旅程底部操作

### 使用者需求
將目前單一「儲存旅程」按鈕改為兩個並列操作：左側取消、右側儲存。取消按鈕外觀必須與專案其他既有取消按鈕一致。

### 規劃
1. 表單底部採左右並列的「取消」與「儲存旅程」。
2. 左側取消按鈕沿用專案既有取消按鈕的元件／樣式，不另創一種取消視覺規範。
3. 右側儲存沿用現有儲存流程、驗證、載入狀態及成功／失敗處理。
4. 取消只關閉編輯介面並放棄尚未保存的表單變更；不得清除已保存的旅程內容。
5. 若現有表單存在未保存變更提示／離開保護，沿用其既有規則；不額外新增不同的確認機制。

### 驗收
- 手機畫面中取消位於左、儲存位於右，兩者均完整可見且易於觸控。
- 取消按鈕樣式與專案現有取消按鈕一致。
- 取消不寫入表單變更；儲存仍走既有保存流程。
- 儲存進行中仍遵守既有防重複提交機制。

## 5. 註解 5：切換旅程後首次進入的滿版封面介紹頁

### 5.1 顯示生命週期與旅程狀態

1. 只對尚未出發的旅程顯示滿版封面介紹頁；每趟旅程在目前 PWA 執行期間最多顯示一次。
2. 同一趟旅程在本次 PWA 執行期間完成「進入行程」後，再次離開並切回，不再顯示封面介紹頁。
3. 重新啟動 PWA 後，尚未出發的旅程可再次顯示一次。各旅程獨立判定；A 旅程的顯示紀錄不得影響 B 旅程。
4. 顯示紀錄只存在目前 PWA 執行生命週期的記憶體狀態，不寫入雲端旅程資料、不跨裝置同步，也不永久保存為旅程偏好。PWA 在封面頁期間關閉，因尚未完成「進入行程」，下次啟動仍可再次顯示。
5. 旅行進行中時，直接進入每日行程，不顯示倒數／封面介紹頁；不得為展示封面而增加進入行程的步驟。
6. 旅程已結束時，預設直接進入每日行程，不顯示封面。旅程結束後可由使用者啟用「顯示旅程紀念封面」開關；啟用後，該旅程可在每次 PWA 執行期間首次進入時顯示紀念封面一次。關閉開關則直接進入每日行程。
7. 「顯示旅程紀念封面」為每趟旅程獨立的持久化設定，預設關閉；只在旅程已結束後提供設定。開啟或關閉不刪除封面圖片、不改變旅程日期或行程資料。
8. 不新增常駐首頁或另一個常態導覽頁。封面頁只作為進入每日行程前的短暫展示；主要操作「進入行程」直接進入原有每日行程畫面。

### 5.2 畫面內容、日期狀態與直式構圖

- 以手機直式畫面為優先，不採橫式 16:9 作為主規格。
- 封面素材優先採用手機直式 9:19.5；輸出採 540×1170 WebP。來源比例較寬時，依實際取景需求水平裁切；來源比例較窄時，保留主體完整構圖，使用同圖模糊背景補足上下區域。編輯預覽、儲存輸出及正式封面均使用同一 Renderer 與比例。
- 畫面包含：旅程封面、旅程名稱、旅程起訖日期及依旅程狀態顯示的日期文字。
- 尚未出發時顯示距離出發日期的日曆日倒數；前一天顯示「明天出發」，出發日顯示「今天出發」，不得顯示負數倒數。
- 旅行進行中不顯示封面介紹頁，直接進入每日行程。
- 旅程已結束且使用者啟用紀念封面時，顯示旅程圖片、名稱、起訖日期，日期狀態文字改為「旅程已結束」，不顯示倒數。
- 文字需加上足夠對比的漸層／遮罩，避免圖片明暗造成資訊不可讀。
- 介紹／紀念封面的主要操作為「進入行程」，直接開啟既有每日行程；不新增首頁、常駐導覽或額外的進入步驟。

### 5.3 封面圖片存放與資料關係

**決策方向：** 使用者自訂封面放 Supabase Storage；旅程資料只保存 Storage path 與必要中繼資料。專案內只保留系統預設封面素材。

- 圖片屬於旅程，不屬於個別成員；有權讀取該旅程的人看到相同封面。
- 圖片是否可替換／移除，沿用既有旅程編輯權限。
- Storage 讀取權限必須與旅程可見性／成員權限一致；私人旅程不得使用任何人取得 URL 即可讀取的公開資產配置。
- 不把圖片二進位資料放入旅程資料表。
- 圖片移除或旅程刪除時，Storage 檔案清理需與既有刪除／權限流程一致，避免孤兒檔案；實作前須確認目前 Storage bucket、RLS 與旅程刪除流程。
- 不新增第二套圖片服務或遠端圖片資料庫。

### 5.4 圖片匯入入口與操作

- 圖片入口放在新增／編輯旅程的「其他設定」內。
- 支援手機相簿及桌面檔案選擇。
- 選圖後顯示直式預覽；提供必要的裁切／取景調整，確認後才上傳。
- 支援更換與移除圖片。
- 新增旅程時即可選擇封面；建立後仍可從編輯旅程的「其他設定」更換或移除。
- 上傳成功才更新旅程封面路徑；失敗時保留原封面與原旅程資料，不得留下只有路徑、沒有檔案的半完成狀態。

### 5.5 圖片技術規格（規劃建議，實作前依現有上傳能力確認）

| 項目 | 規劃值 |
|---|---|
| 主要比例 | 9:19.5 直式 |
| 建議輸出尺寸 | 540 × 1170 px |
| 來源格式 | WebP、JPEG、PNG |
| 壓縮格式 | WebP |
| 單張壓縮後上限 | 120 KiB（沿用目前 Storage bucket 限制） |
| 顯示方式 | 手機畫面滿版；寬圖水平裁切，窄圖保留主體並以模糊背景補足上下 |

以上為建議規格而非現存系統限制。實作前需核對手機常見照片方向／EXIF、瀏覽器解碼與現有照片上傳流程，避免因轉檔失敗或方向錯誤造成封面旋轉。

### 5.6 沒有封面圖片的預設狀態

- 未上傳圖片時使用專案內建品牌底圖，不顯示空白，也不隨機抓取不相關風景。
- 預設樣式採品牌深綠色系／漸層，顯示旅程名稱、出發日期與倒數資訊。
- 封面圖片後續新增時，下一次顯示介紹頁改用使用者圖片。
- 移除使用者圖片後回到品牌預設底圖。
- 預設圖片由專案資產管理及版本部署，不依賴網路圖片來源。

### 5.7 驗收

- 尚未出發旅程：每趟旅程在每次 PWA 執行期間最多顯示一次；完成「進入行程」後，當次執行期間再次切回不重複顯示；重新啟動 PWA 後可再次顯示。
- 旅行進行中：直接進入每日行程，不顯示封面／倒數頁。
- 旅程已結束：預設直接進入每日行程；「顯示旅程紀念封面」開關預設關閉，啟用後每次 PWA 執行期間最多顯示一次紀念封面。
- A／B 旅程顯示狀態各自獨立；PWA 在封面頁期間關閉，下次啟動仍可再次顯示。
- 尚未出發的封面顯示正確日曆日倒數；前一天為「明天出發」、出發當天為「今天出發」；紀念封面顯示「旅程已結束」且不顯示倒數。
- 封面顯示直式構圖、旅程名稱、起訖日期及圖片；手機直式尺寸下無裁切文字、無水平捲動，主要操作可觸及。
- 「進入行程」直接進入原有每日行程，不新增常駐首頁或額外導覽頁。
- 自訂圖片上傳、預覽、更換、移除與重新載入皆正常。
- 無圖片時使用專案品牌預設底圖。
- 共用旅程成員依既有旅程權限看到同一張封面；未授權者無法讀取私人封面。
- 上傳失敗、旅程編輯取消、切換旅程及 PWA 關閉／重啟不造成錯誤封面狀態。

## 6. 共通範圍與非目標

### 範圍內
- 五項註解所描述的 UI 與旅程封面行為。
- 封面圖片的 Storage／資料庫欄位設計、上傳入口及權限評估。
- 手機直式版面及桌面瀏覽器合理適配。
- 對應自動化測試與 Android standalone 實機驗收規劃。

### 不在本規劃範圍
- 改變每日行程卡片順序／到達與離開時間邏輯。
- 改變旅程分享、成員角色或現有資料權限模型。
- 建立使用者圖片公共圖庫、圖片搜尋服務或自動選圖服務。
- 自動把網路圖片指定為使用者旅程封面。
- 修改無關的行程、天氣、路線、PWA 更新或同步功能。
- 本次註解 5 授權僅涵蓋程式修改與本機驗證；正式資料庫 migration 套用、正式部署及本次程式變更的 commit／push 仍需另行明確授權。

## 7. 實作前必要確認

1. 旅程結束判定以旅程設定的結束日期為界：結束日期當天仍屬旅行進行中，進入結束日期的下一個日曆日才視為已結束。
2. 倒數及旅程狀態以旅程日期的日曆日期比較，不用小時／分鐘 timestamp 計算日數，避免負數倒數與跨日時間差誤差；實作前仍須核對日期資料型別及時區轉換，確保不因裝置時區造成日期偏移。
3. 旅程資料的持久化欄位與 Storage bucket／RLS／分享權限實際結構。
4. 目前旅程刪除流程能否安全清理 Storage 封面；若無法原子完成，需定義失敗重試／孤兒檔案處理。
5. PWA 本次執行生命週期的封面已顯示狀態應使用目前既有 app-level state 或等價記憶體狀態；不預設新增 localStorage／資料庫欄位。紀念封面開關則是旅程層級持久化設定，僅在旅程已結束後提供。
6. 「顯示旅程紀念封面」的開關需放在編輯旅程設定中，預設關閉；僅當旅程已結束時顯示，並只影響是否顯示紀念封面，不影響圖片或旅程資料。
7. 取消按鈕需沿用目前專案既有元件與樣式，不建立獨立規範。
8. 日期頁籤的日本星期應依旅程日期的日曆日期計算；時間值及時區轉換需避免日期偏移。

## 8. 建議實作順序

1. 先完成五項現有 UI 的輕量調整（註解 1～4），各自建立可重現的 UI／契約驗收。
2. 盤點旅程資料保存、Storage、RLS、分享與刪除流程，確認封面資料契約。
3. 實作編輯旅程的直式封面匯入、預覽、更換、移除及預設底圖。
4. 實作切換旅程後首次滿版介紹頁與本次 PWA 執行期間顯示狀態。
5. 完成自動化驗證、桌面瀏覽器驗收及 Android standalone 實機驗收。

使用者已明確授權註解 5 的程式落地與本機驗證；正式資料庫 migration 套用、正式部署及本次程式變更的 commit／push 不在本次授權範圍。

## 9. 驗收總表

- [x] 註解 1：四個每日行程入口移至第一排，Day N／行程管理移至第二排（自動化回歸已通過；手機視覺仍待實機驗收）。
- [x] 註解 2／3：旅程可選擇顯示日本星期代號，日期轉換與設定持久化已實作並通過自動化驗證；手機實機視覺仍待驗收。
- [x] 註解 4：取消／儲存並列，取消樣式沿用專案既有取消按鈕（自動化回歸已通過；手機視覺仍待實機驗收）。
- [x] 註解 5 顯示生命週期初版：尚未出發旅程每次 PWA 執行期間每趟最多顯示一次；完成「進入行程」後同次執行不再顯示；顯示紀錄只存在 App 記憶體。
- [x] 旅程已結束預設直接進入每日行程；已結束旅程的「顯示旅程紀念封面」開關預設關閉，開啟後顯示「旅程已結束」且不顯示倒數。
- [x] 旅程結束日期當天仍屬旅行進行中；結束日期的下一個台灣日曆日起視為已結束；倒數依台灣日曆日期計算，已有自動化回歸。
- [x] 旅程封面裁切採獨立 9:19.5 直式 540×1170 WebP 管線；符合比例的手機直式圖片優先完整顯示，寬圖水平裁切，窄圖保留前景並以模糊背景補足上下；編輯器預覽與儲存輸出共用同一 Renderer，正式封面使用滿版顯示。每日景點照片維持原本獨立的正方形裁切、renderer 與 metadata validator，不共用封面裁切規格。
- [ ] Android standalone 實機視覺與實際登入角色下的照片上傳／更換／移除／重新載入、私人旅程未授權讀取仍待端到端驗收。
- [x] 封面入口已加入新增／編輯旅程的「其他設定」；圖片存 Supabase Storage，旅程資料只保存 Storage path／中繼資料；支援選圖、預覽裁切、更換與移除。
- [x] 無封面時使用專案品牌深綠漸層預設底圖。
- [ ] 已確認沿用 private `itinerary-covers` bucket 與 V3.9.26 SELECT policy；讀取依 `trip.is_public`、Super Admin 或 Trip Editor 權限。V3.9.7 已移除既有 Storage DELETE policy；行程圖片立即刪除、刪除授權及失敗重試依 ADR-007 設計，尚未實作或套用 migration。
- [ ] 完成真實登入角色下的上傳／更換／移除／重新載入端到端驗收，以及 Android standalone 實機驗收後，才可標示整體驗收通過。

## 10. 決策與實作邊界

使用者已同意本規劃方向，並明確修正封面採直式手機優先；2026-12-11 已授權註解 5 初版程式落地。UI-02 目前為 In Progress，不代表整體驗收完成。封面 metadata 沿用既有旅程 content JSON 與 private Storage bucket；圖片讀取政策沿用 V3.9.26。圖片刪除生命週期已由 ADR-007 獨立核准，該決策可能需要新增 migration 以建立受限刪除意圖及 Storage API 權限，取代本文件初版沿用延遲刪除的假設。

### 2026-12-11 註解 1～4 實作狀態

- **註解 1：已實作。** `src/components/ItineraryPage.tsx` 每日行程管理區塊已將四個操作入口移至上排，Day N／行程管理標題移至第二排；按鈕 handler、權限及 disabled 條件未變。
- **註解 2、3：已實作。** 「顯示日本星期表示」是旅程層級的使用者顯示偏好，不依賴目的地國家辨識。勾選後每日日期頁籤及目前日期標題顯示日本一字星期（日、月、火、水、木、金、土）；未勾選時維持原顯示。星期由旅程西曆日期計算。舊旅程缺少設定時預設不顯示。
- **註解 4：已實作。** `src/components/TripEditorModal.tsx` 底部已改為左取消、右儲存；取消沿用專案既有白底、灰框、深灰文字樣式及 `releaseFocusedControl()`／`onClose()` 關閉流程，儲存沿用原 submit handler、驗證與載入狀態。
- **新增回歸檢查：** `scripts/verify-ui-02-itinerary-controls.mjs`。
- **2026-12-11 交接後重新驗證：** UI-02 controls regression PASS；UI-01 itinerary regression PASS；itinerary day-style regression PASS；itinerary-time regression PASS；日本星期日期映射執行測試 PASS（閏日、跨月、跨年、無效日期及實際四國行程日期）；App TypeScript `npx tsc -p tsconfig.app.json --noEmit` PASS；`npm run lint` PASS（durable job exitCode=0）；完整 `npm run build` PASS（既有 build regression chain、App/Node TypeScript、Vite production build、PWA precache 66 entries、postbuild browser-security 與 weather bundle checks）；`git diff --check` PASS。
- **本次修正：** `getWeekdayLabel()` 原本產生「星期四」等中文前綴，`getJapaneseWeekdayLabel()` 卻以 `weekday.slice(2)` 取星期索引，導致有效日期全部回傳 null；改為日本一字星期陣列直接依日期 `getDay()` 取得標籤，並保留日期有效性驗證。回歸腳本新增檢查有效日期判斷條件。
- **2026-12-11 V3.11.31 正式版瀏覽器驗收（公司端 Chrome，正式站 https://ghub-howard29.github.io/Travel-Companion/，已登入管理者，既有四國旅程唯讀）：** 桌面 viewport 1680×901 實際讀取每日行程頁，D1～D7 日本星期標籤與 02/09（星期二）日期標題正確；展開「管理」後，重整路線／調整順序／調整時間／新增活動四入口位於上排，Day 1 行程管理位於下排。編輯旅程視窗中「其他設定」初始 details.open=false；展開後顯示農曆、日本星期、公開行程三項，原有值均保留為 checked；取消在左、儲存在右，桌面 viewport 兩按鈕各 197×46 px。**未按儲存或修改表單值**，最後使用取消離開。
- **2026-12-11 響應式模擬（同一正式站）：** Chrome CDP 390×844 mobile emulation，文件寬度 390 px，無水平 overflow；「其他設定」寬 358 px；取消／儲存各 175×46 px，並列完整可見。這只是桌面 Chrome viewport 模擬，不等同 Android standalone 真機、瀏覽器安全區／工具列、實際觸控或 PWA 更新接管驗收。
- **2026-12-11 Android 手機實機驗收（使用者現場確認）：** 使用者已在手機上實際確認每日管理列、日期頁籤、編輯旅程設定區，以及取消／儲存按鈕的呈現與觸控操作，回報驗證通過。此紀錄依使用者明確驗收回報，不補寫未提供的手機型號、OS、截圖或獨立測試數據。註解 1～4 的手機實機驗收項目通過；註解 5 另於下方記錄實作進度，尚未完成手機驗收。
- **Git／發布（註解 1～4 文件記錄階段）：** 當時僅依使用者手機實機驗收回報更新文件；未修改程式、資料庫或正式旅程資料，未 commit、push 或部署。

### 2026-12-11 註解 5 初版實作狀態

- **顯示生命週期：** `src/App.tsx` 以 App state 的 `Set<tripId>` 記錄本次 PWA 執行期間已完成「進入行程」的旅程；每趟獨立，重新載入後重置，未寫入 localStorage／雲端。封面顯示條件由 `src/utils/tripCoverLifecycle.ts` 集中判斷。
- **日期規則：** 以 `Asia/Taipei` 日曆日期計算；出發當日顯示「今天出發」、前一天顯示「明天出發」；旅程最後一天仍視為進行中，結束日的下一個台灣日曆日起才視為結束。回歸測試覆蓋出發倒數、出發日、最後旅行日及跨日結束判定。
- **封面頁：** 新增 `src/components/TripIntroCover.tsx`，顯示旅程名稱、起訖日期、日期狀態及「進入行程」；無自訂照片時使用專案深綠漸層底圖。旅行進行中不顯示封面；已結束旅程僅在持久化開關開啟時顯示，且不顯示倒數。
- **旅程設定／圖片：** `src/components/TripEditorModal.tsx` 僅在旅程已結束時顯示預設關閉的「顯示旅程紀念封面」開關；旅程封面可在新增／編輯旅程的「其他設定」選圖、預覽裁切、更換及移除。 `TripRepository` 將開關與 Storage path／中繼資料保存於旅程 content；圖片二進位不進旅程資料。
- **Storage／權限（初版現況，非最終清理方案）：** 沿用既有 private `itinerary-covers` bucket、V3.9.26 SELECT policy 及上傳流程；`getItineraryCoverPaths()` 已納入旅程層級封面，既有離線快取及路徑收集可涵蓋此圖片。初版仍使用 V3.9.7 八天延遲刪除佇列；該 migration 已移除 Storage DELETE policy，且其背景函式直接 DELETE `storage.objects` 並非有效的 Storage 二進位刪除方式。此初版清理方式將依 ADR-007 改為有授權、可追蹤及可重試的 Storage API 刪除；尚未新增或套用相關 migration。
- **既有圖片管線限制：** 本次沿用現有正方形 640×640 WebP、約 120 KB 上限的裁切／壓縮流程（Storage bucket 上限 122,880 bytes），並在封面畫面以直式 `cover` 呈現；尚未改為規劃建議的 1200×1500／4:5 輸出，編輯器目前仍是正方形裁切。此差異列為手機視覺驗收時需確認的項目，不宣稱已完成 4:5 原生裁切。
- **自動化驗證：** `npm run test:trip-cover-lifecycle` PASS；`npm run lint` PASS；完整 `npm run build` PASS（含 App／Node TypeScript、既有 build regression chain 與 production build）；`git diff --check` PASS。
- **尚待驗收：** Android standalone 實機的滿版構圖、文字遮罩與觸控；實際登入角色下的照片上傳／更換／移除／重新載入，以及私人旅程未授權讀取的端到端驗證。現階段只完成程式與既有政策檢查，未執行正式旅程資料修改。
- **Git／發布：** 文件記錄階段的規則已於 commit `4cb7a98` push 至 `origin/develop`。本次註解 5 程式變更與文件進度更新目前保留在本機工作樹，尚未 commit／push；未部署、未套用正式資料庫 migration。

本節記錄註解 5 初版實作與目前限制；未完成 Android standalone 及真實權限端到端驗收前，不標示整體驗收 PASS。

### 2026-12-14 新增／編輯旅程封面入口調整

- **使用者核准範圍：** 新增旅程時即可選擇旅程封面；新增與編輯旅程的封面入口統一移至「其他設定」。
- **實作方式：** 編輯既有旅程沿用原有上傳／更換／移除流程；新增旅程先建立旅程記錄，再使用新旅程 ID 上傳封面並保存 Storage path／中繼資料。若旅程已建立但封面保存失敗，顯示明確提示，避免使用者誤以為建立失敗而重複建立旅程。
- **驗證狀態：** `npm run test:trip-cover-lifecycle` PASS（含新增／編輯入口位置、建立後上傳及 metadata 保存順序 regression）；App TypeScript PASS；`npm run lint` PASS；完整 `npm run build` PASS（既有 regression chain、App／Node TypeScript、Vite production build、PWA precache、postbuild security／bundle checks）；`git diff --check` PASS。Local browser UI 已分別確認新增與編輯旅程的「其他設定」內均顯示「旅程封面／選擇照片」。未在瀏覽器實際建立旅程或上傳照片，以避免改動既有雲端資料；實際 Storage 上傳仍待使用者驗收。
- **Git／發布：** 未 commit、push 或部署。

### 2026-12-14 封面介紹頁文字與照片辨識度調整

- **使用者需求：** 旅程名稱固定每 8 個字元換行；實際上傳照片在封面介紹頁顯示過暗，需提高照片原始辨識度。
- **實作：** `src/components/TripIntroCover.tsx` 以 Unicode code point 每 8 字元分組並逐行顯示標題；前景封面圖片由 `opacity-75` 改為 `opacity-100`，保留原本 4:5 `object-contain`；文字對比漸層由全幅較重遮罩改為底部 `from-slate-950/75 via-slate-950/10 to-transparent`，不再對整張照片套用整體降亮。
- **實際瀏覽器驗證：** 本機頁面選取「四國沿海秘境滑雪初體驗」後，Chrome mobile emulation 390×844 顯示標題為「四國沿海秘境滑雪」／「初體驗」兩行；前景圖片載入完成，natural size 512×640、object-fit contain、opacity 1；模糊背景仍獨立維持 opacity 0.55。此為桌面 Chrome 手機尺寸模擬，不等同 Android standalone 真機驗收。
- **自動化驗證：** `npm run test:trip-cover-lifecycle` PASS（先新增失敗斷言確認舊實作未強制 8 字換行，再完成實作）；`npm run lint` PASS（exitCode 0）；完整 `npm run build` PASS（既有 regression chain、App／Node TypeScript、Vite production build、PWA precache 68 entries、postbuild security／weather bundle checks）。
- **範圍與安全：** 僅調整封面介紹頁呈現與對應 regression；未儲存或更換旅程照片、未修改旅程資料／Storage／資料庫，未 commit、push 或部署。工作樹其他既有修改均保留。

### 2026-12-14 旅程封面 9:19.5 自適應顯示

- **使用者核准規格：** 以 9:19.5 手機直式為優先；來源比例不符時依寬高比決定左右裁切或上下模糊補景，且編輯預覽、儲存輸出、正式封面均呈現相同處理結果。
- **實作：** 封面輸出改為 540×1170 WebP；`tripCoverCrop.ts` 以 3.5% 比例容差選擇 `horizontal-crop` 或 `blurred-vertical-fill`。寬圖按輸出高度等比縮放並裁切左右；較窄圖按輸出寬度等比縮放並置中，上下剩餘區僅補同圖模糊背景。`CoverPhotoCropEditor`、上傳 service、`TripIntroCover` 正式封面均共用 `drawTripCover`；正式顯示會先轉成 540×1170，再滿版呈現。舊 512×640／640×640 封面 metadata 仍可辨識，不會因新 validator 被清掉。每日景點照片仍維持獨立 640×640 管線。
- **回歸與建置：** `test-trip-cover-lifecycle`、`verify-v3915-expense-mobile`、`verify-v394-user-cover` PASS；`npm run lint` PASS；完整 `npm run build` PASS（全部既有 regression chain、App／Node TypeScript、Vite production build、PWA precache 68 entries、postbuild security/weather checks）。
- **瀏覽器驗收限制：** 本機瀏覽器已確認既有四國封面原圖 metadata 為 512×640，編輯器容器採 9:19.5；尚未實際選取新的 9:19.5 原始圖片或開啟封面介紹頁完成預覽／正式顯示視覺比對，因此尚不能宣稱所見即所得已完成驗收。未按儲存，未上傳或更換旅程照片。
- **Git／資料安全：** 未修改旅程資料／Storage／資料庫，未 commit、push 或部署；既有未提交變更保留。

### 2026-12-15 V3.11.32 正式發布與待驗項目

- **正式部署：** V3.11.32 已完成正式 Supabase 八筆 ADR-007 migration、Git source／annotated tag 與 GitHub Pages 部署。公開 `app-version.json` 已回傳 `3.11.32`，Pages API status `built`。
- **權限決策：** 正式環境三個 public system-developer wrapper 原有 `service_role EXECUTE` 依最終決策保留；未新增 REVOKE Migration。細節與正式 ACL readback 見 [ADR-007 §10](ADR-007-immediate-itinerary-image-cleanup.md)。
- **已完成驗證：** 本機 anon 公開旅程／Signed URL／540×1170 封面 UI PASS；SQL regression 18/18、封面生命週期 regression、lint、完整 production build PASS。
- **仍待驗收：** 一般 USER／旅程參與者登入後的封面及權限 UI、Android standalone 真機封面視覺與觸控操作。未重設既有帳號密碼、未新增測試帳號、未偽造登入 Session；上述項目未驗收前不標示 UI-02 整體完成。

### 2026-12-16 行程介面、天氣提醒與封面離線回退調整

- **使用者核准範圍：** (1) 地圖地點欄下方的操作說明與「帶入活動標題」按鈕整合為同一列、相同高度，使表單更緊湊；(2) 長期預報提醒納入額外天氣提醒清單，顯示規則修訂為僅 1 項直接顯示，超過 1 項（2 項以上）全部收縮並顯示「還有多項提醒」，展開後顯示完整提醒；(3) 旅程封面沿用現有 Cache Storage，不另建快取系統，雲端封面讀取失敗時也嘗試讀取已下載的本機封面。
- **實作：** `src/components/ItineraryPage.tsx` 將地點操作說明與「帶入活動標題」按鈕放在同列，保留不同地點狀態下的原說明文字與手動帶入行為。長期預報文字由獨立段落移入 `getWeatherReminders`；提醒清單只有 `length === 1` 時直接顯示，`length >= 2` 全部收縮，展開內容含所有提醒。系統狀態提示（離線、等待、預報未開放、更新異常等）仍維持原位置及規則。 `src/services/weatherForecastService.ts` 擴充提醒組合器以納入長期預報提醒。 `src/components/TripIntroCover.tsx` 改為先嘗試 Signed URL，若離線、簽名失敗或網路請求失敗則使用既有 `travel-companion-itinerary-covers-v1` 快取；圖片／完成狀態以 Storage path 標記，避免封面切換時誤用上一張圖片結果，並移除 Effect 開始時同步清空狀態的寫法。
- **回歸測試：** 更新 `scripts/verify-ui-02-itinerary-controls.mjs` 檢查說明與按鈕同列；更新 `scripts/verify-v3101-weather-forecast.mjs` 檢查長期提醒整合及單項顯示門檻；更新 `scripts/test-trip-cover-lifecycle.mjs` 檢查雲端失敗後本機快取回退及封面狀態不在 Effect 起始同步清空。以下腳本均 PASS：`verify-ui-02-itinerary-controls`、`verify-v31012-itinerary-sync`、`verify-v3101-weather-forecast`、`test-trip-cover-lifecycle`、`verify-v3916-offline-cover-cache`。
- **驗證：** 本次修改檔案 ESLint PASS；App／Node TypeScript PASS；完整 `npm run build` PASS（全部既有 regression chain、PWA precache 68 entries、postbuild browser-security 與 weather bundle checks）。
- **後續瀏覽器註解修正（12/16）：** 將「顯示天氣」核取欄位移至地點候選確認區塊下方，維持僅在已確認地點時顯示及原本儲存行為；移除「還有多項提醒」外層容器與 details 額外的上方 margin，讓提醒列與上、下資訊列使用父層一致的 gap 間距。已更新 `scripts/verify-ui-02-itinerary-controls.mjs`，先確認舊位置測試失敗，再完成移動與間距修正；回歸腳本、目標 ESLint、App／Node TypeScript 與完整 `npm run build` 均 PASS。
- **安全邊界：** 僅修改本機前端、對應回歸腳本及本文件；未修改旅程資料、Storage 物件、資料庫、Secrets，未 commit、push 或部署。上述兩項瀏覽器註解及前述三項變更仍待本機瀏覽器視覺驗收；Android standalone 驗收須待後續正式部署後進行。

### 2026-12-17 旅程封面快取優先載入改善

- **使用者回報：** 封面照片載入仍有延遲，要求評估能否改善。
- **確認的延遲路徑：** 原本線上載入先等待 Supabase Signed URL，只有簽名失敗／離線時才查詢既有 Cache Storage；即使照片已快取，仍會被雲端簽名請求延遲。取得圖片 URL 後仍需載入圖片並產生 540×1170 Canvas 輸出。
- **最小改善：** `src/components/TripIntroCover.tsx` 改為先查詢既有 `travel-companion-itinerary-covers-v1` 快取，有命中即先顯示；同時背景取得 Signed URL，取得成功後再以雲端來源更新。雲端簽名失敗時保留已顯示快取；離線仍使用本機快取。沒有新增快取機制，也沒有變更 Storage／資料庫。
- **回歸驗證：** 更新 `scripts/test-trip-cover-lifecycle.mjs`，確認載入順序為 cache-first、接續 Signed URL，且線上存取失敗時保留快取。`test:trip-cover-lifecycle`、`verify:v3101-weather-forecast`、`verify:v31012-itinerary-sync`、`verify:v3916-offline-cover-cache`、`verify-ui-02-itinerary-controls`、目標 ESLint、App／Node TypeScript 及完整 `npm run build` 均 PASS。
- **驗收界線：** 已確認程式路徑不再等待 Signed URL 才顯示已快取照片，但尚未量測真實裝置載入時間；本次改善效果仍須以正式站實際載入驗收確認。一般 USER／參與者登入後的封面權限 UI，以及 Android standalone 真機封面視覺與觸控操作仍待驗收；V3.11.33 已正式部署，可開始實機驗收。
- **安全邊界：** 僅修改前端封面載入及其 regression、更新本文件；未讀寫旅程內容、Storage 物件、資料庫或 Secrets，未部署。

### 2026-12-17 使用者驗收狀態整理

- **使用者確認：** 除下列三項外，其餘本階段功能與介面驗證均已通過；依使用者確認更新驗收狀態，不重複列為待驗。
- **已通過：** 地點操作說明與「帶入活動標題」同列；長期預報提醒整合、單項直接顯示／多項收合；「顯示天氣」欄位位置與提醒間距；其餘本階段行程介面與天氣提醒相關驗證。自動化 regression、目標 ESLint、App／Node TypeScript 及 production build 亦已有 PASS 紀錄。
- **2026-12-17 後續使用者驗收回報：** 原列三項待驗全部通過：(1) 封面快取優先載入優化的實際載入效果／延遲改善；(2) 一般 USER／旅程參與者登入後的封面顯示及權限 UI；(3) 手機實機驗證，包含 Android standalone 的封面視覺與觸控操作。此狀態依使用者明確回報記錄，未補寫未提供的裝置型號、量測數據或操作證據。
- **範圍界線：** 上述三項已不再列為待驗；本回報不自動代表本文件 §9 其他獨立的 Storage 上傳／更換／移除／重新載入及未授權讀取端到端條件全部通過。UI-02 整體完成狀態仍依 §9 尚未完成的明確條件判定。

### 2026-12-17 V3.11.33 正式部署結果

- **正式版本：** V3.11.33 已完成 Git source、annotated tag、`develop`／`main` 同步及 GitHub Pages 部署。
- **發布識別：** source commit `8500760f869b55f4ff48f6fc52019f7ed9a1cf39`；tag `v3.11.33`；GitHub Pages artifact commit `448c2e6602be9b018459a795ddaf7c0bb1b49c0d`。
- **公開 Smoke：** 首頁、`app-version.json`、`sw.js`、manifest 均 HTTP 200；公開 metadata 確認 `3.11.33`／`2026-12-17`／`minimumSupportedVersion=3.9.27`／`forceUpdate=false`。
- **資料庫範圍：** 本版無新增 Supabase migration／Edge Function source 變更，未執行資料庫或 Edge Function 部署。
- **部署後待驗：** 封面快取實際載入效果；一般 USER／旅程參與者登入後封面與權限 UI；Android standalone／手機封面視覺及觸控操作。上述項目待使用者實際驗收，不預先標示 PASS。

### 2026-12-14 封面介紹頁未顯示已上傳照片：根因確認與修復

- **使用者回報：** 封面介紹頁未載入已上傳的旅程封面，畫面直接顯示品牌預設底圖。
- **已確認資料狀態：** 本機瀏覽器目前選取的「四國沿海秘境滑雪初體驗」有非空 `coverStoragePath`；Supabase Storage `itinerary-covers` 的 `createSignedUrl` 成功，圖片可載入且原圖尺寸為 540×1170。封面元件實際收到正確 Storage path，並非旅程 metadata 遺失或 Storage 物件不存在。
- **已確認根因：** `src/components/TripIntroCover.tsx` 載入跨來源 signed URL 時，建立 `Image` 後直接指定 `src`，未先設定 `crossOrigin = "anonymous"`。圖片雖可正常載入，但接著繪製至 Canvas 後呼叫 `canvas.toDataURL()` 會因 Canvas taint 拋出 `SecurityError`；例外未被處理，`coverRenderUrl` 因而維持空字串，畫面持續顯示預設底圖。
- **區辨實驗：** 對同一 Storage signed URL 執行瀏覽器唯讀測試：未設定 CORS 模式時圖片載入成功但 `toDataURL` 回傳 `SecurityError`；設定 `crossOrigin = "anonymous"` 後，圖片載入成功且可正常輸出 WebP。此結果確認上述因果鏈。
- **程式修復：** 已在 `src/components/TripIntroCover.tsx` 建立 `Image` 後、設定 `src` 前加入 `image.crossOrigin = "anonymous"`，確保瀏覽器以 CORS 模式取得跨來源圖片，Canvas 可正常輸出 WebP。沿用既有圖片 fallback 與呈現流程，未擴大修改範圍。
- **驗證：** `npm run test:trip-cover-lifecycle` PASS；目標檔 ESLint PASS；`npx tsc --noEmit` PASS。尚未在正式站部署或 Android standalone 實機驗收。
- **安全邊界：** 僅修改封面圖片載入程式；未上傳／更換／刪除圖片，未寫入旅程資料或資料庫，未 commit、push 或部署。

### 2026-12-11 行程圖片即時清理決策（ADR-007）

- **適用範圍：** `itinerary-covers` bucket 內的每日行程卡片景點照片與旅程封面；不包含 `expense-attachments` 支出憑證。
- **核准行為：** 更換／移除圖片時，雲端旅程資料先保存成功，再立即透過 Supabase Storage API 刪除舊圖；刪除旅程時先記錄完整圖片路徑與刪除意圖，確認 `tc_delete_trip` 已提交後再刪除圖片。
- **快照取捨：** 不再因 application snapshot 保存舊圖片路徑而保留已淘汰的 `itinerary-covers` 物件；旅程資料快照本身仍保留，但不保證能還原已刪除圖片。
- **權限與失敗處理：** v397 已移除 Storage DELETE policy，故需建立最小權限的刪除意圖及 Storage API 刪除授權；失敗必須保留待處理狀態、讓使用者可見並可重試，不能只記錄 warning。
- **重要技術更正：** v397 背景函式以 SQL DELETE `storage.objects` 不會刪除底層 Storage 二進位，不能當作清理成功；ADR-007 要求行程圖片改用 Storage API，並驗證 API 刪除結果。
- **權威計劃：** [ADR-007：行程圖片更換、移除與旅程刪除後立即清理](ADR-007-immediate-itinerary-image-cleanup.md)。此 ADR 記錄已核准的圖片保留政策及完整實作／驗收計劃；程式與 migration 尚未修改，待使用者審閱計劃並授權後執行。
