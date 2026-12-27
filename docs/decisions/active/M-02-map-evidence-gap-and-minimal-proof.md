# M-02 — Map 遺留問題、新發現缺陷與功能驗收

- **主線：** M（Map）
- **狀態（2026-12-27）：** M-01／方案 B（Transit）主線維持 ACCEPTED／COMPLETE（2026-12-06）；其 Android standalone PWA reload／重開及第二裝置 readback 驗收已於 2026-12-06 回報 PASS，不列為本次 MAPCODE 阻塞。MAPCODE 的 BUG045 兩階段 round-trip 篩選已於 2026-12-26 完成實機整合驗收，並隨 V3.11.38 正式發布結案。2026-12-26 核准的 `mapCodeStatus: "rejected"` 持久化 amendment，已完成本機實作、自動化驗證及 V3.11.39 五項使用者實機驗收回報 PASS（詳見下方 amendment 紀錄）。2026-12-27 使用者另回報「修改地點身份後清除 rejected」獨立實機測試：登出狀態、其他一般使用者及管理者帳號三種情境下，非日本座標均未顯示 MAPCODE，全部 PASS；此為使用者實機回報，未附卡片 ID／座標／裝置資料。此項補足地點身份變更後的獨立實機驗收紀錄，不擴大其他驗收項目。Transit、Google Maps、一般 CRUD 或 BUG045 已通過基礎案例均不列為本次待驗。
- **前置：** M-01 PASS。
- **獨立性／等待：** 不等待 W／S／T；若涉及 Workspace trigger，引用 S 線資料，不重做 Workspace 調查。
- **前階段：** [M-01](M-01-map-route-request-validity-persistence.md) 已完成 Route estimate 呼叫、有效性、觸發、cache/provider 分層及保存／Cloud hydration 驗證。M-02 不重開 M-01 已 PASS 案例。

## 截至 2026-12-26 的現行定案與實作狀態（BUG045及後續 MapCode 資料契約）

> 本節是目前執行與驗收的狀態入口。後文較早的 PROPOSED、Not Ready、單次選單座標驗收及各次測試數字均為歷史決策／快照；若與本節或 2026-12-26 最新 Accepted amendment 衝突，以最新 amendment 及本節為準。歷史資料保留供追溯，不作現行實作指示。

### 已定案的產品行為
- **啟用條件：** 唯一旅程門檻為 `selfGuided + JPY`；符合後所有有效 WGS84 座標（包含非日本座標）均送交 Mapion。不設日本地理／國別／時區 gate，不讀 `.address`，不以 10 m 距離門檻作判斷。
- **兩階段 MAPCODE round-trip：** 第一階段使用原始 WGS84 座標在 Mapion 取得候選 MAPCODE。第二階段將候選碼送入 Mapion `q=mapcode:` 做獨立查詢，讀取第二次查詢的 `.marker--selected`／Map center 作為 `decodedCoordinates`。
- **唯一最終核對：** 只以第二次解碼座標與原始輸入逐軸比較正負號、整數部分及小數點後兩位；小數直接截斷、不四捨五入。兩軸都一致才可釋放 MAPCODE；任一軸不符即拒絕、不顯示、不保存且不重試。第一次右鍵選單的 `#popup-item-coord` 只記錄為第一階段 `encodedCoordinates`，不得替代第二次解碼驗證。
- **回傳與錯誤分類：** Mapion 非空 MAPCODE 原樣保留，不增加位數／長度／分組／字元格式限制。第二次解碼座標有效但不符時回報 `MAPCODE_COORDINATE_MISMATCH` 並終止本次候選碼；必要資料缺失、無效、頁面或通訊錯誤不得假報成功，依錯誤分類處理。
- **原始座標權威來源：** 新確認地點將 Place ID 與原始 WGS84 緯經度一併保存於既有卡片 `place` JSON；Mapion 使用此保存值，不於轉換階段重新查詢 Google 座標。舊卡片缺少座標時不補造、不呼叫 Bridge、不顯示未驗證自動碼。
- **資料契約（2026-12-26 最新 Accepted amendment）：** `ItineraryItem` 使用可選 `mapCode?: string`、`mapCodeSource?: "manual" | "automatic"`，並新增唯一持久化轉換結果 `mapCodeStatus?: "rejected"`。只有第二階段解碼座標有效、但與卡片保存的原始 WGS84 不符合既定兩位小數截斷核對時，才保存 `rejected`；不保存 `pending`／`failed`／`setup-required`／`coordinates-missing`。拒絕狀態不代表地點屬於日本以外，也不產生 MAPCODE；只用來記住本次候選已被終止拒絕，避免刷新後重新出現轉換入口。地點／Place ID／原始座標變更時清除拒絕狀態；手動碼優先且不受拒絕狀態影響。沿用既有 `daysData` JSON 與同步機制，不新增 DB schema／migration。
- **觸發與安全回寫：** 符合旅程資格且卡片成功保存後，桌面端非阻塞觸發轉換；手機端不呼叫桌面 Extension，顯示待桌面執行／重試提示。回寫前於最新行程資料重新定位 cardId，核對卡片仍存在、Place ID 與保存 WGS84 未改變，只更新目標卡片並沿用既有保存／同步協調流程；地點或原始座標變更不得讓舊結果覆蓋新資料。

### 已完成的程式與封裝
- 已修改前端地點確認／卡片保存／背景 MapCode 流程、原始 WGS84 持久化、回寫防護、手動／自動來源保護及拒絕結果 UI。
- **2026-12-26 終止拒絕持久化實作：** `ItineraryItem.mapCodeStatus?: "rejected"` 已加入；只在 `MAPCODE_COORDINATE_MISMATCH` 且最新卡片 cardId／Place ID／原始 WGS84 仍一致時，透過既有 `onSaveTripDetail` latest-trip mutation／Lease／Pending Sync／CAS 保存。同步 group `mapCode` 原子包含 `mapCode`、`mapCodeSource`、`mapCodeStatus`；地點／Place ID／原始座標改變、手動碼更新時清除 rejected；複製卡片不繼承 rejected；來源不明的舊碼保守保留。重載後 rejected 抑制自動再次轉換入口，不生成成功碼值。其他錯誤仍只保留暫態 UI 狀態。
- 已修改 Mapion Bridge／Runner、prototype 與正式 Native Host、PWA local Worker，以及 Extension Service Worker 的訊息轉送；Bridge／Runner 提供 `encodedCoordinates` 與 `decodedCoordinates`，Host／Worker 只依第二次解碼座標核對。
- 已修改 Google Places `placeCoordinates` 回應驗證：接受非空回應 Place ID（Google 可能更新 Place ID），但仍要求有效 location 與 WGS84；前端保留卡片原請求 Place ID 及原始座標作為回寫核對基準。
- **桌面安裝器歷史：** 舊正式下載資產為 1.1.2；2026-12-26 已升級 1.1.3 並發布，版本與 PWA V3.11.38 分開管理。1.1.3 的歷史發布證據與 SHA-256 保留於本節下方既有紀錄。
- **桌面安裝器 1.1.4（2026-12-27）：** 因先前封裝來源目錄仍含舊版 Extension，已重新建置 Windows x64 runtime package，確認封裝內 service-worker.js SHA-256 與目前原始碼相同（`E984C1889906F83BF7D974A9B53D68B2B1B5C1433C77331DB97AAAF7B14FD838`），並將桌面 package／lock、Inno Setup AppVersion／FileVersion／ProductVersion、輸出名稱及 installer contract tests 升級為 1.1.4。Inno Setup 7.1.1 成功封裝；安裝器 16,222,989 bytes，FileVersion 1.1.4.0、ProductVersion 1.1.4，SHA-256 `6D43E784C1BBE5846016F2739C6FEB9A0E203CF53703BC316116D0053E000CE2`。installer contract tests 10/10 PASS；實際執行 1.1.4 安裝後，Windows DisplayVersion 為 1.1.4，安裝目錄 Extension hash、Native Messaging manifest／HKCU 註冊與 Host／Runner／Bridge 均核對一致。
- **正式下載 1.1.4：** [MapCode 安裝器](https://ghub-howard29.github.io/Travel-Companion/downloads/Travel-Companion-MapCode-Setup.exe)。僅替換 `gh-pages` 的下載 EXE，發布 commit `fe4ae690ad1306f8e2f9c8dce3d2f5f0000b8add`；正式 Pages URL HTTP 200 實際下載驗證為 16,222,989 bytes、FileVersion 1.1.4.0、ProductVersion 1.1.4，SHA-256 與本機建置檔一致（`6D43E784C1BBE5846016F2739C6FEB9A0E203CF53703BC316116D0053E000CE2`）。

### 驗證證據與尚未完成項
- 2026-12-26 終止拒絕 amendment 本機驗證：`npm run test:mapcode-contracts` **59/59 PASS**；`npm run test:mapcode-prototypes` **37/37 PASS**；`npx tsc -p tsconfig.app.json --noEmit`、`npx tsc -p tsconfig.node.json --noEmit` 均 PASS；變更檔 ESLint **0 errors／1 React Hook dependency warning**；`git diff --check` PASS；完整 `npm run build` **exit 0**，包含 PWA `generateSW`（68 precache entries）及 postbuild browser-security／weather-bundle checks。
- 上述僅為本機自動化與 production build 證據；尚未在瀏覽器實際驗證 rejected 經重新整理、重新登入及第二裝置同步後仍不顯示重新轉換入口，也未驗證地點變更後重新轉換的完整人工流程。尚未部署，未操作正式／本機資料庫，未 commit／push。
- 最新兩階段 MAPCODE prototype／Native Host 專項測試 **37/37 PASS**；桌面 installer contract tests **10/10 PASS**；`npm run build:all` 成功，重建 Windows x64 Native Host、Headless Runner、Coordinate Bridge 及 1.1.3 安裝器。
- Packaged runner 的東京站兩階段 round-trip 通過；台北 101 雖取得非空候選碼，但第二次解碼座標落在錯誤位置，已被拒絕。PWA prototype runner 也實測東京通過、台北 101 拒絕。不得把第一次選單座標 smoke test 當成最終碼值驗證。
- **使用者實機整合驗收 PASS（2026-12-26）：** 使用者確認轉換程式與 PWA 測試均通過。台灣三個地點均正確判定為不提供 MAPCODE，畫面不顯示碼值且不出現錯誤提醒；日本沖繩三個地點、東京車站等地點均正常轉換並顯示 MAPCODE。此回報作為真實使用流程的人工端到端驗收證據。
- **證據限制：** 本次使用者回報未附各地點名稱清單、原始座標、回傳 MAPCODE、裝置／Chrome 版本或截圖；因此保留為使用者實機驗收紀錄，不宣稱有逐點可獨立重跑的測試封包。自動化測試數字仍以實際執行結果為準。
- **BUG045：** 功能與實機整合驗收已 PASS，可由 OPEN 結案；此結論只涵蓋 BUG045，不推翻 M-02 其他獨立項目或擴大宣稱整條 M-02 主線重新驗收完成。

## 1. 調查目的與範圍

承接 M-01 完成後仍存在或於其調查／實際使用中發現的 Map 領域問題，目標是找出可驗證根因、提出最小修正、在獲授權範圍內完成修正與回歸驗收。M-02 不限於補足 M-01 的文件或診斷證據；問題解決及使用者可驗收的結果才是完成目的。

納入範圍：
- M-01 遺留且仍有實際影響的 Map 問題。
- M-01 調查過程中發現、但不屬原 M-01 Exit 條件的新缺陷。
- 實際操作暴露的 Map 路線服務可用性／結果差異。
- 修正後必要的自動化回歸與實際操作驗收。

排除：
- 不重做 M-01 已 PASS 的案例，除非版本、環境或新證據使舊驗證失效。
- 不把單純文件整理、診斷埋點或增加紀錄當成問題解決成果。
- 不擴張至 Weather、Workspace 或 Trip Editor 領域；跨線依賴只引用其權威結果。
- 未獲明確授權前，不修改程式、測試、DB、Secrets、Edge Function，不部署、不執行正式環境寫入或 Git 操作。

## 2. 固定工作項目與執行順序

### M-02-A — 收斂 M-01 遺留項與新發現
整理 M-01 的未知項，區分仍影響產品的問題、歷史證據限制及已不具影響的未知；將新發現問題納入同一 Map 主線，不為相同問題另立重複工作線。

### M-02-B — 大眾運輸無結果與 Google Maps 差異調查（首項）

以使用者提供的「松山大和魯內酒店 → JR 松山站」案例為基準，核對 PWA 請求條件、Route Edge／Provider 每次嘗試及結果分類，並與 Google Maps 外連的路線可用性比較。必須區分 Provider 無路線、HTTP／網路錯誤、timeout、資料格式不完整及前端採用／顯示失敗；不可只以 Google Maps 有路線便推定 Routes API 必定應回傳。

### M-02-C — 根因確認與最小修正方案
對 M-02-A／B 已確認且仍有產品影響的問題，提出可反證的根因與最小修正；若是 Google Maps 與 Routes API 產品能力／資料覆蓋差異，明確評估可行替代方式及成本／限制，不先假定需要更換 API。

### M-02-D — 修正與驗收
程式／測試修改須依使用者授權範圍執行。完成相關 regression、lint／typecheck／build（依變更範圍）及對應操作驗收；未取得正式部署授權時，只能標示本機完成，不得宣稱正式環境已修復。

### 2026-12-06 — 日本大眾運輸供應商最終決策（Accepted）
- **最終決定：** 日本大眾運輸繼續使用現行 Google Maps Platform API，不引進任何其他第三方路線 API。不得再以替換供應商為目的重新評估本次淘汰清單；只有使用者日後明確主動重開此決策，才可重新立案。
- **已評估／排除的服務廠商：** NAVITIME（官方 Route API 有座標及步行路段功能，但既有方案 A 已被取代，且使用者明確要求不再評估）；日本 Transit API（非官方服務，公開資料不足以確認步行接駁完整支援）；mixway（公開多模式資料不足以確認本專案所需座標直通及步行接駁）。以上廠商及排除理由均保留於此，避免未來重複研究。
- **既有 Google 服務分工與官方限制（2026-12-06 查證）：** Google Routes API 保留為 APP 內唯一既有路線估算服務，不引進其他供應商；但 Google 官方 Maps Platform FAQ 明確指出 Routes API 支援 Google Transit 合作夥伴，**日本的合作夥伴不在支援範圍**（[Google Maps Platform FAQ](https://developers.google.com/maps/faq)，問題「In which countries are transit directions available?」）。Routes API Transit 指南說明其路線取決於各地區可用的大眾運輸選項（[Get a transit route](https://developers.google.com/maps/documentation/routes/transit-route)）。因此日本 Transit 不應繼續呼叫 Routes Provider；依起點時區辨識 `Asia/Tokyo`，在 Provider 呼叫前回傳 `service_region_restricted`。此限制只針對 Routes API Transit 資料，不代表 Google Maps Platform 整體在日本不可用，也不代表 Google Maps 網站／App 無法規劃日本大眾運輸。Google Maps 官方網站／App 仍作為使用者查看完整路線、班次、轉乘及導航的外部入口。
- **使用者介面文案方向：** 清楚提示「可在 Google Maps 查看完整路線、班次與轉乘資訊，並使用 Google Maps 導航」；外連應保留目前正確起點、終點及所選交通方式。若目前 URL 未傳日期／時間，文案不得暗示一定沿用行程指定出發時間，需提示使用者於 Google Maps 核對或調整出發時間。
- **本次授權範圍：** 使用者已決定供應商及外連文案方向，並要求修改使用者可見文案；本次可依下列不改變既有行為的文案修訂完成必要 UI 文字。不得修改既有路線 URL 參數、路由搜尋、交通方式判斷、導航動作或版面配置，不得移除既有外連，不得部署／發布；如須改變任何上述行為，須另行核准。

### 2026-12-06 — 後續供應商評估的硬性淘汰門檻
- 候選服務必須直接接收本專案既有起點及終點座標，完成地點到地點的大眾運輸規劃，且路線結果本身包含必要步行接駁。
- 不接受先用座標查最近車站，再把起訖轉成站名／站 ID 後進行車站到車站查詢；不接受為配合服務而修改或轉換本專案既有地點資料。
- 無法從官方規格確認上述能力者，直接淘汰，不進一步評估其餘功能。
- NAVITIME 已由使用者明確決定不再評估。既有方案 A 歷史資料保留，不得重新開啟；只有使用者日後主動要求才可重啟。
- 本輪其他服務篩選（更正）：Google Routes API 的一般產品規格支援座標起訖、Transit 及往返車站的步行指示，但 Google 官方 FAQ 明確排除日本 Transit 合作夥伴資料；不得將一般產品能力描述成日本可用。日本 Transit API（api.transit.ls8h.com）公開文件有 `geo:` 座標起訖範例，但目前未確認其完整 Transit 回應是否明確包含起終點步行接駁，而且服務標示為非官方，故不列為合格候選；mixway API 的公開資料可確認多模式公共交通規劃，但未確認座標起訖及同一路線步行接駁，故不列為合格候選。以上未達門檻者不繼續評估其他功能。
- 本輪只確認官方／公開規格，不代表已申請、簽約、取得 API 憑證、實測或授權導入。

## 3. 完成條件（PASS）

### 3.1 方案 B 決策（Accepted，2026-12-06；取代方案 A）

- 日本大眾運輸維持既有 Google Maps Platform，不新增 NAVITIME 或其他路線服務商；Google 官方已確認 Routes API Transit 不支援日本合作夥伴資料，因此日本 Transit 由 Edge 依 `Asia/Tokyo` 起點時區提前分類為 `service_region_restricted`，不呼叫 Routes Provider。Google Maps 網站／App 外連仍保留。
- 有效 Transit 路線正常顯示估算時間；無有效估算時以非阻斷提示呈現，使用者仍可編輯、保存行程。
- Transit estimate 是可缺省的衍生資料；卡片／Trip 保存、Pending、Lease／CAS、local persistence、cloud sync 均維持既有交易規則。估算失敗不得阻止行程保存；保存失敗不得偽裝成估算失敗或保存成功。
- 估算失敗只清除受影響路段失效的 estimate，保留 `travelModeToNext=transit` 及其他非路線欄位；不得讓錯誤起訖點／錯誤 mode 的舊 estimate 經 merge、rebase、reload 或跨裝置讀取復活。
- Google Maps Transit 外部規劃入口獨立於 estimate 狀態；估算成功、失敗、過期、尚未查詢均可用正確起訖點開啟。

### 3.2 保存失敗與錯誤分類驗收（B-1 至 B-6）

方案 B 的完整規範、錯誤分類矩陣、失敗邊界及 12 項驗收案例，唯一權威文件為 [NAVITIME 評估／SOP §2「方案 B」](M-02-NAVITIME-transit-provider-evaluation-and-sop.md)。雖文件保留 NAVITIME 歷史證據，其 §2 的方案 B 是現行 Accepted 決策；不得以本階段摘要取代該規範。

以下為 M-02 執行時的最低 Exit 門檻：
1. Provider success、no route、no Transit segment、invalid route、provider unavailable、timeout、network、auth／quota、timezone 失敗均能分開辨識；只有 Estimate 變為 unavailable，行程仍可保存。
2. Local/Pending/Cloud persistence、Lease/CAS、auth/permission、request validation、data integrity 的錯誤維持原失敗狀態，不得被吞掉或降級。
3. Estimate unavailable 時清除舊估算、保留使用者交通模式偏好；reload、Pending rebase、Cloud merge、跨裝置 hydration 後不得復活錯誤估算。
4. Google Maps Transit URL 驗證實際含正確 travel mode 與起訖點；不依賴 estimate 是否存在。
5. Drive／Walk 行為不受 Transit 降級影響。
6. 自動化回歸、必要的 PWA 操作驗收均完成；未驗證項目不得標為 PASS。

**授權：** 2026-12-06 核准的是方案 B 決策與驗收條件；程式／測試修改、資料契約／DB schema、Secrets、部署、發布及 Git 操作仍須另行明確授權。
- 對可修正問題完成最小修正及相關回歸驗證；無法由程式修正的第三方服務限制，須確認實際限制及可接受替代方案。
- 本次 Transit 案例至少能定位失敗發生於 PWA 請求、Edge 邏輯、Provider、資料解析或 UI 採用的哪一層；若需實機／正式環境證據，列明最小操作及取得方式。
- 明確區分本機驗證、正式部署與實機驗收；不以報告或埋點完成代替問題解決。

## 4. 範圍與安全控制

- 問題可持續納入 M-02，但每次新增需有具體 Map 使用者影響；避免把無關改善或純想法列為缺陷。
- 不重跑已 PASS 且未失效的 M-01 案例。
- 先用現有 source、logs、diagnostics、測試及可用證據；新增 instrumentation 僅在確有必要且獲授權後進行。
- 不修改正式 DB／Secrets／Edge、部署或執行正式資料操作，除非使用者另行明確授權。
- 保持 Git 工作樹及其他工作線變更，不混入無關修改。

## 5. 執行紀錄

### 2026-12-06 — Google Routes API 日本 Transit 官方限制補查與程式更正
- **官方查證：** Google Maps Platform FAQ「In which countries are transit directions available?」明確記載 Routes API 支援 Google Transit 合作夥伴，但日本的合作夥伴不在支援範圍（https://developers.google.com/maps/faq）。Routes API Transit 指南亦明確說明 Transit 選項依各地區可用的大眾運輸資料提供（https://developers.google.com/maps/documentation/routes/transit-route）。
- **範圍釐清：** 此為 Routes API Transit 的日本資料支援限制；不可推論 Google Maps Platform 所有 API 在日本不可用，也不可推論 Google Maps 網站／App 無法規劃日本 Transit。
- **更正先前調查缺口：** 先前只確認 API 錯誤回應沒有專用地區限制分類，卻未先查閱 Google 官方國家／Transit 支援 FAQ，錯把「沒有專用錯誤碼」當成「沒有可確認的地區限制」。這項調查流程錯誤已更正並記錄，後續遇到 API 可用性問題，必須先查產品官方支援範圍及條款，再解讀執行期錯誤。
- **本機實作：** Edge 已使用既有 Places／Time Zone 查詢取得起點時區；當 mode 為 Transit 且時區為 `Asia/Tokyo`，在 Routes Provider 呼叫前回傳 `service_region_restricted`，不執行 Provider request／不消耗每日 Provider query slot。其他時區仍走既有流程，`no_route` 不會被推定為地區限制。沿用既有 Google Maps 外連、交通方式保存及估算失敗非阻斷行為；不引進其他 API。
- **測試：** 新增時區分類測試，確認 `Asia/Tokyo` 受限制而 `Asia/Taipei`、`America/Los_Angeles` 不受此分類。完整測試結果以本次 UI-01 階段紀錄及驗證命令結果為準。
- **尚未完成：** 本機驗證完成前不標示 PASS；瀏覽器／Android 實機驗收、commit、push、deploy 均未執行。本次授權不包含正式環境部署。


### M-02-A — M-01 遺留項收斂結果（COMPLETE）

- M-01-A／B／C／D／E 均已由權威主檔判定 COMPLETE，M-01 整體 PASS；沒有仍阻擋 M-01 Exit 的項目，不重開已通過分片。
- **保留為後續驗收候選：** M-01-B「修改中間卡片 B 後新 B→C estimate 被 Cloud reconciliation merge 清除」根因已確認；目前工作樹所含修正及 merge helper／React Hook + Fake Cloud regression 有 PASS 證據，但 M-01 記錄明確指出該測試不等於實際 UI 操作驗收。此項不推翻 M-01 PASS，列為 M-02 後續 Map 殘留驗收候選。
- **歷史證據限制，不視為已確認缺陷：** V3.11.14 舊時窗仍有 Edge action unknown、cache lookup 結果 unknown 及 Provider attempt 數 unknown；因當時缺少 correlation／attempt logs，無法回溯，也不能推論為重複 Route request。依 M-01-E 結論不擴大查詢。
- **Transit 診斷限制：** M-01-D 最終 PASS 使用 Drive estimate；先前 Transit estimate 因 `departureTimeBasis` 缺失而 comparable=false／unknown。這不證明 Transit 持久化故障，但也不宣稱已完成 Transit-specific hydration equality 驗收。

### M-02-B — 松山大和魯內酒店 → JR 松山站：第一輪 source／證據調查

**使用者觀察**
- PWA 顯示「目前查不到可用的路線結果」；Google Maps 外連可找到伊予鐵道市內線等路面電車方案，至少一組含轉乘資訊及預估時間。
- 兩者目前不能視為同條件比較：尚未證明使用相同出發日期／時間、站點 Place ID、路線偏好或資料請求。

**已確認的程式行為**
- `ItineraryPage.tsx` 將行程卡片的 `origin.departureTime || origin.time`（HH:mm 行程當地時間）、`trip.departureDate`、`activeDay` 傳給 `getRouteEstimate()`。
- Edge `getReferenceDeparture()` 取行程日期的星期，選擇鄰近現在的同星期參考日期；但直接以 `setUTCHours(hour, minute)` 將卡片 HH:mm 寫入 UTC，再以 `toISOString()` 傳給 Routes API。程式沒有依路線所在地時區轉換這個 wall-clock time。
- **已比對正式部署版本：** Supabase `travel-route` ACTIVE v24 的 `getReferenceDeparture()` 與本機 source 相同，確認正式環境也直接 `setUTCHours(hour, minute)`，未依路線所在地時區轉換。
- 松山位於日本。以本次使用者提供的第一張卡片時間為準：08:00 抵達、**08:30 離開**；第二張卡片 09:14 抵達、09:49 離開，兩卡之間可用行車／交通時間為 44 分鐘。行程日期為 2027-02-09；依 2026-12-04 當下參考星期，現行程式會選擇 2026-12-01 作為參考日期。現行首請求把 08:30 wall-clock 直接寫成 `2026-12-01T08:30:00Z`（日本當地 17:30）；Transit fallback 則固定為 `2026-12-01T12:00:00Z`（日本當地 21:00）。因此這次使用者實際的 08:30 日本當地出發時間，被錯誤轉成 17:30 JST 查詢；fallback 仍是 21:00 JST。這是已確認的正式程式時間轉換缺陷；結合後續 Provider HTTP 200／malformed 診斷及 ProtoJSON 空 repeated 欄位可省略的規格，最可能使錯置時段的 no-route 回應被 v24 parser 誤分類，詳見下方 M-02-C 根因分析。
- Routes API request 使用 `travelMode=TRANSIT`、Place ID 起訖點、`computeAlternativeRoutes=false`；未設定 `transitPreferences`。依 [Google Routes API computeRoutes 官方規格](https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes)，`departureTime` 是 RFC 3339 Timestamp（可帶時區 offset），Transit 僅支援現在起往前 7 天／往後 100 天；`computeAlternativeRoutes` 與 `transitPreferences` 均為選用欄位，不能單憑未設定便判定為錯誤。官方亦明確說明成功回應的 `routes[]` 為空代表找不到路線。
- **正式故障請求已定位：** 2026-12-04 14:20:08.451Z `travel-route` POST 回 HTTP 502，部署 v24，Edge execution 約 783 ms。相同 trace 的兩次 route cache GET 均回 200、空結果（cache miss）；reservation claim、query-slot claim 均成功，最後 reservation release 成功，沒有 cache store 呼叫。這排除 cache hit、reservation busy 及 query quota 拒絕。
- 依 v24 實際執行分支，Transit 首次 `requestRoute()` 回 null 後會無條件以 `12:00` UTC 再試；第二次仍回 null 才會進入這個 502 分支。因此本次可確認首請求與 fallback 請求都沒有取得 route object，但 null 可能是 `routes=[]`、HTTP 非 2xx、network error 或 malformed payload，不能直接等同 Google 明確回覆 no-route。兩次合計 783 ms，與程式設定的單次 20 秒 timeout 不相符，timeout 並非目前優先假設。
- **第一次正式日誌（14:20:08Z）**：該次 Edge execution 沒有 `diagnostic_route_provider_attempt_*`／`diagnostic_route_stage` 事件；因此單靠第一次正式日誌仍無法分類 Provider 回應，也無法回溯 Place ID／departure timestamp。這個限制已由後續同一操作重現的第二次診斷補足，不再要求使用者重做。
- **第二次實機診斷與正式 Edge logs 已完成 correlation 對照（2026-12-04 14:52Z）**：使用者匯出 Session `bd09f628-e7af-4f27-ae11-38bf117d7669`，App V3.11.20、gitCommit `a21af2a28e79fe46474ed0dba92d3c944181b364`；129 events 均持久化、無 write failure／dropped／truncated，但 `rejectedFieldCount=23`，整體 integrity 標示 incomplete。診斷紀錄的 Transit query correlation ID `33f874df-e354-4207-90ee-25024f58bc6f` 對應 Edge request ID `4aa3b7fc-6e54-46b1-8a47-95934852e345`、deployment v24。PWA 在 14:52:33Z 發起 Transit，14:52:35.730Z 收到 HTTP 502，前端量測 2,284 ms。正式 Edge logs 確認 cache miss、reservation claim 成功、query-slot 成功；Google Provider 兩次均回 HTTP 200，但 attempt 1 為 112 ms、attempt 2 為 152 ms，兩次皆 `resultPresent=false`、`resultKind=malformed`；Edge `provider_result`／`response_emitted` 均為 `provider_error`。
- **malformed 的程式定義與 API 序列化規格已交叉核對**：`requestRoute()` 已成功執行 `response.json()`，只有 payload 是 object、`routes` 是 array 且 `routes[0]` 是 object 才視為 route found；`routes` 是空 array 才分類為 `no_route`。但 Google Routes API 將 `routes[]` 定義為 repeated 欄位；Google 文件說明空陣列代表 no route，[Protocol Buffers ProtoJSON 規格](https://protobuf.dev/programming-guides/json/)則說明沒有 presence 的空 repeated 欄位預設會從 JSON 輸出省略。因此合法的 no-route 回應可能省略 `routes`，而 v24 parser 會把這種情況錯判為 `malformed`。本次兩次 `resultKind=malformed` 只能證明 parser 沒有取得 `routes[0]` object，不能證明 Provider 回傳了不合法 JSON／錯誤結構；原始 response body 未留存，故不能直接確認本次是否就是省略 `routes` 的合法 no-route payload。
- 這次實機卡片時間補足為第一張卡片 departure 08:30、第二張卡片 arrival 09:14；程式現行首請求的參考時間可重算為 `2026-12-01T08:30:00Z`（17:30 JST），fallback 為 `2026-12-01T12:00:00Z`（21:00 JST）。目前沒有實際 outbound timestamp／Place ID log 欄位，因此這是依已核對的 v24 程式邏輯與使用者提供 HH:mm 推導，不是從 Provider request body 直接擷取。
- **目前最可能的故障鏈（高可信推論，非原始 payload 直接證明）**：行程卡片 08:30 JST 被當 UTC，首請求實際查詢 17:30 JST；首請求無可用路線時，fallback 又固定查 21:00 JST。Google 對空 repeated `routes` 欄位可能省略該欄位；v24 parser 將缺少 `routes` 誤判 malformed，兩次 attempt 都回 null，Edge 最終回 502。這可同時解釋時間錯置、兩次 HTTP 200／malformed 分類及 PWA 502。仍缺 Provider 原始 JSON，故不能宣稱此次實際 payload 一定省略了 `routes`。
- 因此 M-02-B 已將故障定位到 **Edge 的 Provider response／parser 邊界**；M-02-C 的最可能根因組合為「出發時間時區轉換錯誤」加上「將省略的空 repeated `routes` 欄位誤判 malformed」。

**證據界線與假設排序**
1. **H1 — 當地時間被當 UTC（正式程式缺陷已確認；是本次無路線的高可信促成因素）：** caller 傳入行程卡片 HH:mm，部署 v24 將其當 UTC；本次 08:30 JST 會被查成 17:30 JST，fallback 12:00Z 則是 21:00 JST。這兩個查詢時段均偏離使用者原定早晨出發時間，合理解釋 Provider 沒有找到符合該請求時間的 Transit route；但沒有原始 request／response body，仍不能證明時間偏移是唯一直接原因。
2. **H2 — Routes API 對錯置後的實際查詢時刻沒有可用 Transit 結果（高可信推論，非直接證明）：** Provider HTTP 200 且沒有可用 route object；Google API 文件定義空 `routes[]` 代表 no route，ProtoJSON 又允許空 repeated 欄位從 JSON 省略，符合本次 parser 將其記為 malformed 的可能情境。原始 body 未留存，故仍不能確認兩次實際回應是否為省略 `routes` 的 no-route payload。
3. **H3 — `requestRoute()` 將省略的空 `routes` 誤分類為 malformed（程式缺陷已確認；是否正是本次 payload 形狀仍待原始 body）：** 現行 parser 將 `routes` 欄位缺失視為 malformed；但對 ProtoJSON repeated 欄位而言，缺失可以等價於空陣列。最小修正應將 object payload 中缺失的 `routes` 視為 no-route，保留 `routes` 明確為非 array、或第一筆不是 object 時的 malformed 分類。不是 HTTP／network／timeout 問題。
4. **H4 — Place ID／站點定位差異（未確認）：** 本次診斷不含 Place ID，仍需在不新增不必要診斷資料的前提下，確認現有 request payload／使用者可見站點是否足以核對；不能只比較文字名稱。

**本輪非目標診斷檔**
- 下載目錄另有 V3.11.20 Route diagnostics Session `29fdec4e-ce9d-4421-b07d-e4750357c886`；該 Session 的 Transit request 成功（Edge success、`transitDaytimeFallback=false`），但匯出沒有可識別的松山酒店／JR 松山站關聯，且 `rejectedFieldCount=99`。它不是本次失敗案例證據，不用來替 target case 背書。

| 分片 | 狀態 | 實際檢查／證據 | 結果／未完成 |
|---|---|---|---|
| M-02-A | COMPLETE | M-01 主檔、決策索引及 M-01-E 歷史限制核對 | 無 M-01 Exit 阻塞；M-01-B UI 後驗收及 Transit-specific hydration 僅列後續候選，不重開 M-01 |
| M-02-B | COMPLETE | 使用者實機診斷 Session `bd09f628-e7af-4f27-ae11-38bf117d7669`；PWA correlation `33f874df-e354-4207-90ee-25024f58bc6f` 與正式 Edge logs 對照；v24 Provider attempt 兩次 HTTP 200／malformed | 已定位失敗在 Edge `requestRoute()` 的 Provider response／parser 邊界；非 PWA 未送出、cache／reservation／query-slot、HTTP／network／timeout 或 UI 採用問題。日本 08:30 被轉成 17:30 JST 的正式程式缺陷亦確認 |
| M-02-C | COMPLETE（根因組合高可信；Provider 原始 body 未留存） | 正式 v24 source、兩次 Provider attempt logs、使用者卡片時間、Google Routes API response contract、Protocol Buffers ProtoJSON repeated-field 規格 | 最可能根因：08:30 JST 被錯轉為 17:30 JST，fallback 再查 21:00 JST；無路線時空 repeated `routes` 可能在 JSON 中省略，v24 parser 將缺失欄位誤判 malformed。原始 body 未留存，故不宣稱本次 payload shape 已直接證實。最小修正方案見下方 |
| M-02-D | COMPLETE／V3.11.24 PRODUCTION DEPLOYED／REAL-DEVICE ACCEPTANCE PASS | `routeTime.ts`／`diagnostics.ts`／`index.ts`、Deno regression、Route static verification、lint、完整 build、正式 Edge v28、使用者兩項實機驗收回報 | 兩項最小修正已實作：以起點 Place Details 座標解析 IANA timezone，再依當地 wall-clock 產生 UTC instant；省略或空 `routes` 分類為 `no_route`。後續自動化、lint、完整 build 與 V3.11.24 正式部署均依 §284–290 及方案 B SOP 驗證通過。2026-12-06 使用者確認 Android standalone PWA reload／完整關閉重開後 Transit 選擇、卡片資料及起訖點連結保留；第二裝置開啟同一行程後雲端讀回一致，兩項實機驗收 PASS。 |

## 6. 下一步

**MAPCODE 功能方案（歷史決策脈絡；以本文件開頭「截至 2026-12-26 的現行定案與實作狀態」及最新 Accepted amendment 為準）**

### 需求目標與已定案行為
- 將行程中已確認地點的座標（Google Maps／Places 的 latitude、longitude）透過 Mapion 網頁轉換為 MAPCODE，並將轉換結果保存於該地點資料，使行程在無網路時仍可讀取代碼。MAPCODE 是否適用於特定日本車機，由使用者依卡片地點資訊自行判斷。
- MAPCODE 是日本自駕目的地識別資訊，補充原始座標及既有 Google Maps 路線規劃結果；不是路線服務商或 Google Routes Transit Provider。不替換 Google Maps、既有 `travel-route`、Transit 封鎖、Drive／Walk 路線計算，也不改變 Google Maps 外部規劃入口。
- 本功能採離線優先而非完全離線：景點卡片可先依既有流程保存；符合條件且有有效最終座標時，卡片保存成功後才在背景呼叫轉換服務。轉換成功後的 MAPCODE 隨該卡片資料保存，可離線查閱。離線或桌面轉換服務不可用時，卡片仍正常保存，MAPCODE 保持待轉換／未取得狀態，日後可重試。
- **唯一旅程啟用門檻：** 旅程型態為 `selfGuided`（Trip Editor 現有選項標示「自助 / 自駕」），且旅程預設幣別為 `JPY`。符合兩項條件後，不論景點座標位於日本或其他國家／地區，都允許進行 Mapion `/m2/` 網頁轉換；不建立 JPN 地理資格 gate、不使用日本行政區域 Polygon、不以時區或粗略座標範圍限制轉換。只有在景點卡片成功保存且具有有效最終 WGS84 座標時，才透過桌面轉換橋接操作 Mapion 網頁；不呼叫 Mapcode Foundation API、不複製 Mapion 演算法／bundle，也不自行計算 MAPCODE。`JPY` 是使用者選擇的旅程功能啟用條件，不宣稱代表地點位於日本。Mapion 對非日本座標也可能回傳數字 MAPCODE；結果只代表 Mapion 對該座標產生了碼值，不保證可供日本車機導航。使用者依卡片上的地點資訊自行判斷是否使用。跟團旅程或非 JPY 旅程不呼叫轉換。
- **轉換觸發時機（最新 Accepted）：** 不在搜尋候選、確認／替換地點或編輯草稿時執行轉換。使用者按下景點卡片「儲存」時，先依既有流程保存卡片及本次最終有效地點座標；卡片保存成功後，再以剛保存的最終座標於背景啟動 MAPCODE 轉換。此轉換不得等待或阻擋卡片保存，也不得阻擋使用者繼續操作其他卡片／功能；不需要鎖定搜尋地圖景點按鈕，也不要求使用者額外按轉換按鈕。單純搜尋、瀏覽候選、選擇候選但尚未儲存卡片，均不觸發轉換。
- **結果回寫與資料一致性：** 轉換結果不再回寫尚未保存的編輯草稿。只有在背景轉換成功且通過座標關聯、碼值格式及本次請求新鮮度檢查後，才更新該張已保存的景點卡片並顯示 MAPCODE；不另做日本國別資格檢查。若卡片尚未保存、儲存失敗或沒有有效最終座標，不得啟動轉換；若地點／座標在轉換期間再次改變，回傳結果必須確認卡片仍存在且目前保存座標仍與本次請求座標相同，否則丟棄結果，不得覆蓋較新的卡片資料。此處採最終保存資料比對作為必要防護，不要求另建座標版本／revision 系統。
- **舊碼清除：** 若卡片保存時地點或座標已變更，先隨該次卡片保存清除原 MAPCODE，再以新保存的有效座標背景轉換；若只有文字或沒有有效座標，不保留舊 MAPCODE，也不呼叫轉換。取消編輯或卡片保存失敗，不得改寫已保存卡片或其 MAPCODE。
> **SUPERSEDED（2026-12-26）：** 本段原先要求以第一次右鍵選單座標四捨五入至六位小數比對，並驗證自訂 DENSO 數字 MAPCODE 分組／長度格式。最新 Accepted 規則已改為兩階段 round-trip：第一次選單座標僅為取碼階段證據；候選 MAPCODE 必須再以 `q=mapcode:` 獨立解碼，僅使用第二次解碼座標依正負號、整數部分及小數後兩位截斷規則核對。Mapion 非空碼值原樣傳遞，不設專案自訂碼值格式白名單。非阻塞保存、手機不呼叫桌面 Extension、桌面保存後背景轉換／人工重試，以及失敗不得回滾已保存卡片等產品行為仍有效；現行細節以本文件開頭「截至 2026-12-26 的現行定案與實作狀態」為準。
- MAPCODE 不得成為地點主鍵，不得覆寫 latitude／longitude。若卡片保存時地點或座標變更，該次保存須先清除舊 MAPCODE；背景轉換成功後，只有在卡片仍存在且目前保存座標與本次請求座標相同時才可回寫。座標與 MAPCODE 不要求同一個交易內完成，也不要求額外座標 revision 系統；以「先保存／清舊碼、後背景轉換／回寫前核對最終座標」維持一致性。
- 已定案的是 `selfGuided + JPY` 唯一旅程啟用門檻、符合條件後對所有有效保存座標無差別轉換、Mapion 網頁自動化取碼、卡片保存後非阻塞觸發、桌面 Extension + Extension Service Worker + Native Messaging host 架構，以及結果座標／碼值檢核原則。明確不建立 JPN 地理資格 gate，也不引入 Polygon 或其他國別資料。卡片資料欄位與狀態表示、重試機制及既有保存／同步管線整合仍須依現有契約設計。此決策不授權安裝 Extension、修改 Registry／Manifest、修改正式 PWA／DB／Secrets／Edge Function、部署或 Git 操作。

### 歷史 API／演算法研究（2026-12-18；SUPERSEDED，不作現行實作依據）

> 本節以下 Mapcode Foundation API、`territories`／`local.territory`、`mapcode-ts`、Bespired、自行 host、DENSO Posting Policy／API provider 等研究，均屬先前候選路線的歷史沿革。現行取碼方式已改為操作 Mapion `/m2/` 網頁並讀取 `data-mapcode`；不得再把 API 欄位、API 授權／費率、`mapcode-ts` 或 DENSO Posting Policy 當成現行實作前置條件。後續 2026-12-20 Accepted amendment 已明確取消 JPN 地理資格 gate；本節任何日本 territory／邊界判定均僅供歷史追溯，不是現行規格。

### 外部證據與原始碼審查（2026-12-18 歷史資料；非現行 provider 契約）
- DENSO SOLUTION 官方說明 MAPCODE 是將日本地點緯度／經度轉為代碼；日本以 1,162 個 zone 組成，之後分成 block、unit；一般 unit 約 30m × 30m，支援 High Resolution Expansion 的車機可使用約 3m × 3m 的 S core。只有相容車機才能輸入 MAPCODE，不能推定所有租車車機都支援。來源：[DENSO MAPCODE 說明](https://www.denso-solution.com/mapcode/en/whats.html)。DENSO 官方也指示租車使用者先向租車店確認車載導航是否支援 MAPCODE。來源：[DENSO 使用說明](https://www.denso-solution.com/mapcode/en/howto.html)。
- DENSO 官方表示搜尋及使用 MAPCODE 免費；公開刊載於印刷品／網站亦不需事先申請，但須遵守 Posting Policy：應附 MAPCODE logo，無法放置 logo 時須依政策在號碼旁標示 MAPCODE，並加註 DENSO 註冊商標聲明；高精度擴充須依規定標示 `MAPCODE-HR`，並須確保車機有 `*` 輸入能力。這些公開使用政策不等於取得 DENSO 專有演算法／資料表授權。來源：[DENSO 商業使用說明](https://www.denso-solution.com/mapcode/en/howto02.html)、[DENSO Posting Policy](https://www.denso-solution.com/mapcode/en/ad.html)。
- `mapcode-ts` 是 Mapcode Foundation 的 Apache-2.0 TypeScript port，README 明確稱其對應 `mapcode-java` 2.4.19；宣告可在 browser／Node.js 執行且無外部依賴。GitHub 目前可見 release v1.0.3（2026-10-30），main 最新列出的更新為 2026-11-01。來源：[mapcode-ts repository](https://github.com/mapcode-foundation/mapcode-ts)、[package.json](https://github.com/mapcode-foundation/mapcode-ts/blob/main/package.json)。
- 原始碼已確認 `Territory.JPN` 存在（內部 Territory index 184，名稱 Japan，支援 KATAKANA／ROMAN alphabet）。`encodeToShortest(lat, lon, Territory.JPN)` 透過該 territory 的 boundary records 尋找結果；若沒有 JPN boundary record 命中，會丟出 `UnknownMapcodeError`。這代表可以實作 JPN-only encoding 與 no-result handling，但不代表 boundary records 等同政治／行政疆界。來源：[territory.ts](https://github.com/mapcode-foundation/mapcode-ts/blob/main/src/territory.ts)、[codec.ts](https://github.com/mapcode-foundation/mapcode-ts/blob/main/src/codec.ts)、[encoder.ts](https://github.com/mapcode-foundation/mapcode-ts/blob/main/src/encoder.ts)。
- `mapcode-ts` 測試包含大量從 `mapcode-java` 移植的固定測試、5,000 個隨機點的 encode/decode round-trip，及參照 C++ implementation 的 reference files；這可作演算法移植一致性的強證據，但不是 DENSO 官方 MAPCODE 的獨立日本碼值驗證。已找到其他獨立日本轉換器候選 Bespired：其 README 感謝 Saibara GEO conversion，但程式只公開 Japan zone rectangle 清單及自行計算 block／unit／core，未交代 zone 座標清單的正式資料來源、版本或足以證明與 DENSO 演算法等價的測試；目前僅可列為研究／交叉比較候選，不可作為權威 oracle，也不可直接採用。來源：[encoder.test.ts](https://github.com/mapcode-foundation/mapcode-ts/blob/main/test/encoder.test.ts)、[encode-decode.test.ts](https://github.com/mapcode-foundation/mapcode-ts/blob/main/test/encode-decode.test.ts)、[reference-file.test.ts](https://github.com/mapcode-foundation/mapcode-ts/blob/main/test/reference-file.test.ts)、[Bespired repository](https://github.com/bespired/mapcode)、[Zone.js](https://github.com/bespired/mapcode/blob/main/src/helpers/Zone.js)、[ZoneCoords.js](https://github.com/bespired/mapcode/blob/main/src/helpers/ZoneCoords.js)。
- 重要 territory 邊界限制：`mapcode-ts` 明確指出基礎 encoder 使用 Mapcode territory rectangles；靠近／位於多 territory 區域時，可能回傳多個有效代碼，並不能僅由 `Territory.JPN` 存在推論座標在政治／行政邊界內。`mapcode-ts-borders` 使用 OpenStreetMap 行政邊界 polygon 對 territory 候選排序，資料來源為 OSM，license ODbL；其目前邊界 snapshot 標示 2026-05。這是另一份獨立資料及額外約 23 MB binary，不得在未評估 PWA bundle／下載量、ODbL 義務及離線快取策略前直接引入。來源：[mapcode-ts README](https://github.com/mapcode-foundation/mapcode-ts)、[mapcode-ts-borders README](https://github.com/mapcode-foundation/mapcode-ts-borders)。
- Mapcode Foundation 公開 REST API 文件僅建議用於 demo、trial、light use；正式或高頻使用建議自行 host。此限制代表公開 demo API 尚不能直接視為正式產品依賴。已定案的產品行為是在符合旅程與卡片條件、景點卡片成功保存後，以最終保存座標於背景觸發轉換；正式環境應先確認服務供應者、production 使用權／限制、可用性、費用、速率限制、隱私及服務條款，再決定採用 Mapcode Foundation 公開 API、自行 host 或其他具授權的 API。來源：[Mapcode REST API 文件](https://www.mapcode.com/en/api-docs)、[Mapcode 開發指引](https://www.mapcode.com/en/developers)。

### 歷史 API 方案相容性與尚待確認事項（SUPERSEDED）

> **SUPERSEDED（2026-12-20）：** 本節及緊接的「歷史已定案方案」屬 Mapcode Foundation API 候選路線，已由後續 Mapion 網頁自動化 Accepted amendment 取代。`territories`、`local.territory`、API provider／授權／費率／SLA、DENSO Posting Policy 及 JPN gate 均不是現行實作條件；現行規格以本文件最新 Mapion amendment 為準。以下保留原文只作決策沿革。
- **與既有 Accepted 決策相容：** 使用地點既有座標轉換，不新增路線供應商、不呼叫 Google Routes API，不影響 M-02 已 Accepted 的日本 Transit 限制；MAPCODE 是離線可讀的目的地識別資訊，不取代既有路線規劃及地圖功能。
- **日本資格判定：** 不使用時區 resolver。旅程 `selfGuided + JPY` 僅決定是否呼叫 API；日本地理證據及可用碼值一律依同一次未加 territory filter 的完整 API 回應檢查 `territories`、`local.territory` 與 `local.mapcode`。
- **API 正式使用條件：** 公開 Mapcode Foundation REST API 的 demo／trial／light-use 限制不能直接視為 production 授權。須確認正式服務的使用權、SLA／可用性、費用、rate limit、隱私／座標處理及服務條款，再選擇具正式使用權的服務或自行 host。
- **格式及碼值：** 仍須用 DENSO 官方日本地點碼值／可信固定 fixture 驗證 API 回傳格式及絕對值；確認一般碼、HR／`*` 格式及車機可輸入長度。`mapcode-ts` 的公開測試不等於 DENSO 官方日本碼值驗證。
- **邊界判定風險：** `Territory.JPN` 的 Mapcode territory boundary records 不等同政治／行政疆界；須涵蓋離島、海岸、鄰近海域及邊界點。不得把 OSM polygon 或 territory 命中視為 DENSO 官方國界判定。
- **授權／商標邊界：** Apache-2.0 程式碼授權不自動授予 DENSO 商標背書，也不代表專有資料／實作授權。須遵循 DENSO Posting Policy 的標示要求。
- **資料來源衝突：** Mapcode 不可作為 Google Place ID、地點主鍵或路線估算資料，不可覆寫原始 latitude／longitude。

### 歷史已定案方案（Mapcode Foundation API；SUPERSEDED 2026-12-20）
1. **旅程資格：** 只在 Trip Editor 的旅程型態為 `selfGuided`（目前 UI 顯示「自助 / 自駕」）且旅程預設幣別為 `JPY` 時呼叫 MAPCODE API；`guided` 跟團旅程或非 JPY 旅程不呼叫。
2. **呼叫與結果資格：** 只有 `selfGuided` 且旅程預設幣別為 `JPY` 才呼叫 MAPCODE API；觸發時必須已有成功保存的景點卡片及有效的最終保存座標。呼叫後檢查同一次完整回應：`territories` 必須是有效陣列且包含 `alphaCode === "JPN"`，同時 `local.territory === "JPN"` 且 `local.mapcode` 是有效非空字串，才顯示／保存。缺欄位、null、空陣列、不含 JPN、local territory 不符或 local mapcode 無效，一律不顯示／不保存；不得退回 international code。不可使用 `territory=JPN` filter 取代完整回應。
3. **觸發時機：** 使用者儲存景點卡片時，先依既有流程保存卡片及最終有效座標；卡片保存成功後才在背景啟動轉換。搜尋候選、瀏覽候選、選擇候選但尚未儲存卡片，以及單純編輯草稿均不觸發。不得等待轉換完成才回報卡片保存成功，不得鎖定地點搜尋／選擇操作，也不要求額外的轉換按鈕。
4. **非阻塞與結果回寫：** MAPCODE 是卡片附加資料，不是卡片保存的必要條件。背景轉換未完成或失敗，不得阻止卡片保存、其他卡片操作或其他功能。只有轉換成功且通過完整日本資格檢查後，才更新已保存的該張卡片並顯示 MAPCODE；不回寫尚未保存的編輯草稿。
5. **舊碼清除與取消：** 若卡片保存時地點或座標已變更，先隨卡片保存清除舊 MAPCODE，再以新保存座標轉換；沒有有效座標時清除舊碼且不呼叫。取消編輯或卡片保存失敗，不得改寫已保存卡片或其 MAPCODE。
6. **失敗／離線：** 桌面服務未啟動、無網路、逾時、HTTP error、invalid payload、no-result 或不符合日本資格時，不保存／不顯示新 MAPCODE，並保留待轉換／失敗狀態供後續重試；不得回滾或阻止已成功保存的卡片。恢復可用時，只能依目前已保存的有效座標重試。
7. **手機／電腦 UI：** 手機端無法直接執行桌面 Extension／Native Messaging，因此卡片仍正常保存，符合條件但尚未轉換時顯示待轉換提醒，不得假報成功。電腦端符合條件時於卡片保存成功後自動背景轉換；保留「再次執行轉換」按鈕作為待轉換／失敗時的人工備援入口。
8. **回寫防護：** 背景回應準備更新前，確認目標卡片仍存在，且該卡片目前保存的有效座標仍與本次請求使用的座標相同；若卡片已刪除或座標已改變，丟棄舊回應。這項最終資料核對是必要的輕量防護，不另建座標版本／revision 系統。
9. **資料與離線：** MAPCODE 不得成為地點主鍵，不得覆寫 latitude／longitude。已保存的 MAPCODE 與行程資料一起供離線查閱；首次離線保存且尚未取得 MAPCODE 時，卡片照常保存並標示待轉換，不顯示舊碼或猜測值。
10. **不變條件：** 不修改原始座標、不以 MAPCODE 取代地點 ID／Place ID，不變更 Google Maps 路線及現有 Transit／Drive／Walk 行為。

### TDD 規劃與測試歷史快照（原型階段；不得作現行資料契約／工作樹狀態依據）

> 以下測試清單反映 2026-12-20 前後的早期規劃。當時所稱「未追蹤檔案」及 `mapCode`／`mapCodeStatus` 候選欄位，不代表目前 repository 狀態或核准資料模型。現行檔案、實際測試結果及資料契約，以本文件開頭 2026-12-26 現況摘要與本次 Git diff 為準。

**當時規劃的測試檔（歷史快照；測試結果以最新實際執行紀錄為準）：**
- `scripts/test-mapcode-card-layout.test.mjs`：景點卡片說明展開控制位置與三行截斷契約。
- `scripts/test-mapcode-card-ui-contract.test.mjs`：純數字 MAPCODE 顯示、`轉換中` 文案、手機端重試連結。
- `scripts/test-mapcode-sync-contract.test.mjs`：當時曾以 `mapCode`／`mapCodeStatus` 作為 daysData merge／equality／ID normalization 候選欄位；**`mapCodeStatus` 未獲採用**，正式持久化欄位僅為 `mapCode` 與 `mapCodeSource`。

**後續 RED 驗證（不以 Mapcode Foundation API 契約為基礎）：**
> **SUPERSEDED（2026-12-26）：** 下列早期 RED 規劃只比對第一次右鍵選單 `#popup-item-coord` 至六位小數，且僅期待 `selectedCoordinates`。現行唯一最終驗證為第二次 `q=mapcode:` 解碼後的 `decodedCoordinates`，按兩軸正負號／整數部分／小數後兩位截斷核對；此流程已實作於 packaged Bridge／Native Host 與 PWA prototype Bridge／Worker，測試證據見本文件現況摘要及 BUG045 日期紀錄。
- **MAPCODE 輸出處理：** 以 Mapion 網站實際回傳為唯一格式依據；網站提供幾碼、何種分組或位數，就原樣接受並記錄，不得自行增加首組位數、總長度、分組或字元白名單。只做必要的傳輸完整性／空值檢查：Mapion 確實回傳非空 MAPCODE 就保存及顯示；沒有回傳或結果為空就不顯示。不得以專案自訂 regex 拒收 Mapion 已提供的值。
- **新鮮度／結果關聯：** 每次轉換必須在本次 Mapion 事件後取得新選單結果；不能讀取上一筆留下的 DOM 值。回應中的輸入座標、選單座標與 requestId 必須屬於同一請求，任何一項不一致即丟棄。
- **日本地理資格：不適用。** 依 2026-12-20 最新 Accepted amendment，取消獨立 JPN gate；台北、首爾、檀香山等非日本座標的有效 Mapion 結果亦屬允許結果，不新增國別判定測試或資料。
- **旅程呼叫門檻與觸發時機：** 只有 `selfGuided + JPY + saved card + valid final coordinates` 才符合呼叫條件；`guided`、非 JPY、未保存候選、純文字及無效座標不得呼叫。搜尋／瀏覽／選擇候選及編輯草稿不得呼叫；只有景點卡片成功保存後才以最終保存座標啟動背景轉換。
- **非阻塞保存：** 以 deferred／never-resolving converter 驗證卡片保存先成功返回；轉換未回傳或失敗時仍可操作其他卡片及功能，不得鎖定地點搜尋。
- **舊碼清除／取消／保存失敗：** 地點或座標變更時隨成功保存先清舊 MAPCODE；無有效座標不呼叫；取消或保存失敗不得呼叫、不得改寫已保存卡片。
- **回寫防護與同步：** 轉換回應晚到時，若卡片已刪除或目前保存座標已不同，丟棄結果；卡片仍存在且座標相同才回寫。同步測試必須先確認實際資料契約，不得把候選欄位當成定案。
- **裝置路由／重試／失敗：** 手機不呼叫桌面 Extension／Native Messaging，正常保存並顯示待轉換提醒；桌面保存後自動背景轉換並保留人工重試。離線、timeout、host unavailable、HTTP error、invalid payload、no-result、座標不符及碼值格式錯誤均不得阻止卡片保存，並依暫時失敗分類處理；不設 JPN gate 或地理資格失敗狀態。
> **歷史授權狀態（截至 2026-12-20；已由 2026-12-26 明確授權後續實作所取代）：** 當時僅核准文件／測試規劃，尚未核准產品程式修改。2026-12-26 已有後續明確授權，並完成本文件開頭列出的前端、Worker、Bridge、Native Host、Extension Service Worker、測試與桌面安裝器 1.1.3 修改。不得再把本段舊授權狀態解讀為現行禁做或未實作。
- **人工驗收：** 五組 WGS84 fixture 與高松重複結果已提供初步 Mapion 一致性證據；Chrome 真實 `runtime.connectNative()` lifecycle、browser-close、Extension restart／reconnect 及最終 PWA 整合仍需隔離驗證。真實車機輸入測試可作為使用者端相容性補充，不作為 Mapion 網頁取碼功能的 API／演算法替代驗收。

### 2026-12-20 — 使用者修正 MapCode 自動觸發規則（Accepted amendment；後續日本資格判定已再修正）
- **SUPERSEDED（2026-12-20）：** 本次曾核准「確認有效地點後立即轉換、結果先回寫草稿、儲存時持久化」；此觸發時機及草稿回寫方式已由同日較新的「景點卡片成功保存後才背景轉換」Accepted amendment 完整取代，不再是現行規則。
- 本節當時記載的 `Asia/Tokyo` 地點門檻及 timezone resolver 日本判定，亦已由後續 2026-12-20 使用者更正取代；時區不參與 MapCode 啟動或日本資格判定。
- 手機端無法呼叫桌面 Extension／Native Messaging；依最新規則，卡片仍先正常保存，待轉換時顯示提醒且不得假報成功。電腦端保留「再次執行轉換」按鈕供待轉換／失敗時備援。
- 程式／測試整合、正式 API provider、DB／Secrets／Edge、Extension 安裝及部署仍未授權。

### 2026-12-20 — 使用者再次更正日本資格判定（Accepted amendment；API 專屬判斷已由 Mapion 路線取代）
- **仍有效部分：** 只有 `selfGuided` 且旅程預設幣別為 `JPY` 才啟動轉換；JPY 是旅程層級的功能啟動門檻，不是地理判定結果。時區不參與 MapCode 呼叫資格或日本資格判定；Place ID → 有效座標取得路徑已完成測試，不再列為待調查阻塞。
- **SUPERSEDED（Mapcode Foundation API 專屬回應契約）：** `territories` 陣列、`alphaCode === "JPN"`、`local.territory === "JPN"`、`local.mapcode` 三項檢查只適用於先前已放棄的 Mapcode Foundation API 回應，不能套用到 Mapion DOM，也不再要求呼叫該 API。
- **SUPERSEDED（後續 Mapion 非日本實測已證實）：** Mapion DOM 沒有等價的 `JPN` territory 欄位，且會對台北、首爾、檀香山產生數字 MAPCODE；現行粗略座標範圍亦會放行首爾。必須使用獨立地理資格 gate，不能由 Mapion 結果推定 JPN。
- 當時保留的「確認地點即觸發」及「結果先回寫草稿」已由 2026-12-20 同日較新的 Accepted amendment 取代；現行觸發時機以景點卡片成功保存後背景轉換為準。手機提醒／桌面重試方式及桌面 Extension + Native Messaging host 生命週期仍保留。此修正不授權程式、測試、DB、Secrets、Edge Function、Extension 安裝、部署或 Git commit／push。

### 2026-12-20 — 使用者核准景點卡片保存後非阻塞轉換（產品行為仍 Accepted；API 結果門檻已被後續 Mapion amendment 取代）

- **觸發點：** 只有使用者按下景點卡片儲存，且卡片及最終有效地點座標已成功保存後，才啟動 MapCode 轉換。搜尋候選、瀏覽候選、選擇候選但尚未儲存，以及編輯草稿期間均不觸發；`confirmPlaceCandidate()` 不再是轉換入口。
- **執行方式：** 卡片先依既有流程保存成功，再於背景使用本次最終保存座標呼叫轉換服務。MapCode 尚未回傳或轉換失敗，都不得延遲／阻止卡片保存、鎖定搜尋地點操作或影響其他功能；MapCode 是卡片附加資訊，不是保存必要條件。
- **SUPERSEDED（2026-12-20 後續 amendment）：** 本段當時要求獨立日本地理資格檢查，已由下方「Mapion 網頁自動化取碼、輸出檢核及非日本座標無差別轉換」Accepted amendment 取代。現行結果只需通過座標關聯、碼值格式及本次請求新鮮度檢查，不做 JPN 地理判定。
- **舊碼清除：** 卡片保存時若地點或座標已變更，先隨該次保存清除舊 MAPCODE，再以新座標背景轉換；沒有有效座標時清除舊碼且不呼叫。取消編輯或卡片保存失敗，不得改寫已保存卡片或 MAPCODE。
- **背景回寫防護：** 回傳結果準備寫入前，確認卡片仍存在且目前保存座標與本次請求座標相同；卡片已刪除或座標已變更就丟棄結果。以這項最終資料比對防止舊結果覆蓋，不另建座標版本／revision 系統。
- **失敗與裝置差異：** 服務未啟動、離線、逾時、HTTP error、invalid payload 或 no-result 時，卡片及其他功能照常使用，狀態維持待轉換／失敗以供重試。非日本座標不是失敗或不適用條件。手機端不呼叫桌面 Extension／Native Messaging，卡片照常保存並顯示待轉換提醒，不得假報成功；電腦端卡片保存後自動背景轉換，並保留人工再次執行作為待轉換／失敗備援。
- 本 amendment 完整取代同日先前「確認地點後立即轉換、草稿回寫、儲存時持久化」的觸發與資料流程規則；旅程資格、桌面 Extension + Extension Service Worker + Native Messaging host 生命週期及不改動既有地圖／路線功能等其他規則不變。API 專屬三項日本檢查已由後續 Mapion amendment 取代。此產品行為定案不授權程式、測試、DB、Secrets、Edge Function、Extension 安裝、部署或 Git commit／push。

### 2026-12-20 — Mapion 網頁自動化取碼、輸出檢核及非日本座標無差別轉換（Accepted amendment）

- **取碼來源：** 使用已驗證的 Mapion `/m2/` 網頁流程，輸入卡片最終保存的 WGS84 latitude／longitude，觸發 Mapion 頁面既有右鍵選單處理，讀取 `.custom-popup-content [data-mapcode]`；不呼叫 Mapcode Foundation API、不複製 Mapion bundle／演算法、不自行實作轉換演算法。
> **SUPERSEDED（2026-12-26）：** 此 2026-12-20 amendment 的第一階段選單座標六位小數比對與「Worker／Native Host 尚未完成」均為當時規則及實作快照。現行第二階段獨立解碼與 `decodedCoordinates` 最終核對，取代本條；見本文件開頭現況摘要及 2026-12-26 最新 Accepted amendment。
- **結果檢核二 — Mapion 原樣輸出：** 以 Mapion 網站實際回傳為唯一格式依據；Mapion 提供非空 `data-mapcode` 就原樣接受、記錄及顯示，沒有提供或結果為空就不顯示。不得自行限制位數、分組、總長度或字元格式；只做必要的傳輸完整性與空值檢查。
- **結果檢核三 — 本次請求新鮮度：** 結果必須由本次新觸發的選單產生，並與同一 requestId／輸入座標關聯；不得沿用前一筆殘留的 DOM 值。選單座標、請求座標或 requestId 任一不一致即丟棄。
- **非日本座標實測與後續決策：** 2026-12-20 實際操作 Mapion `/m2/`，以臨時測試副本解除原型程式的日本粗略座標限制，分別輸入台北 `25.033,121.5654`、首爾 `37.5665,126.978`、檀香山 `21.3069,-157.8583`。三者均成功取得 `data-mapcode` 數字碼，且 `#popup-item-coord` 顯示座標與輸入值一致（六位小數）。使用者定案：只要旅程符合 `selfGuided + JPY`，所有有效保存座標一律交由 Mapion 網站轉換；Mapion 有提供 MAPCODE 就記錄並顯示，沒有提供就不顯示。不得自行依座標是否位於日本而拒絕轉換。
- **核准決策與範圍（2026-12-20）：** `selfGuided + JPY` 是唯一旅程啟用條件；符合後，所有成功保存且有有效最終 WGS84 座標的景點均交由 Mapion 網頁轉換，不論座標是否在日本。明確取消獨立 JPN 地理資格 gate，不採用 MLIT N03、日本行政區域 Polygon、OSM 邊界、時區或粗略經緯度範圍；不增加外部地理資料、下載量或維護工作。Mapion 有提供 MAPCODE 就照網站回傳原樣保存及顯示，沒有提供就不顯示；不自行制定碼值位數、分組、總長度或字元格式限制。保留輸入座標與選單座標關聯及本次請求新鮮度檢查。
- **排除項：** Mapcode Foundation API provider／使用權／費率／SLA、`territories`／`local.territory` 三欄位 API 契約、`mapcode-ts`、DENSO Posting Policy，以及 MAPCODE 車機相容性調查，均不是目前 Mapion 網頁取碼路線的實作阻塞或驗收條件。不得再調查或質疑 Mapion 回傳值是否適用日本車機。
> **當時授權界線（2026-12-20，歷史）：** 此 amendment 當時僅定案取碼來源與輸出驗證原則，尚未授權產品程式、正式 PWA／DB／Secrets／Edge Function 修改、Extension 安裝、Registry／Manifest 寫入、部署或 Git commit／push。2026-12-26 後續授權已明確允許本機程式、測試、安裝器修改、文件與程式 commit／push，以及 PWA／Edge Function 正式發布；V3.11.38 現已正式部署。正式 DB／Secrets 未變更，Registry／Manifest 未由本次發布流程修改。

> **歷史資料模型快照（截至 2026-12-20；已由後續 2026-12-26 實作更新）：** 當時 `ConfirmedPlace` 僅保存 `placeId`、尚未持久化 WGS84／MapCode。現行模型已在 `place` 中保存 Place ID 與原始 WGS84；`ItineraryItem` 採 `mapCode`、`mapCodeSource`，詳見本文件開頭現況摘要。仍有效的基礎決策：旅程資格依 `selfGuided + JPY`，不可誤用 `travelModeToNext` 單段 `drive`；轉換在卡片成功保存後執行，不以 `confirmPlaceCandidate()` 作觸發點。
> **歷史產品程式快照（2026-12-20；SUPERSEDED by 2026-12-26 implementation）：** 當時 `src/` 尚無 MapCode production code，只有 `scripts/prototypes/` PoC；僅修正文檔／索引，PWA 自動觸發與手機提示尚未實作。這不代表目前程式狀態；現行前端自動觸發、手動重試、手機提示、資料回寫及 Extension Worker 已實作，後續 2026-12-26 使用者實機回報已確認轉換程式與 PWA 測試通過。
- **地點座標取得路徑（已測試；非本輪待辦）：** Place ID → 有效 latitude／longitude 的取得路徑已完成測試。MapCode 整合直接使用景點卡片保存流程取得並即將保存的最終座標，不另依賴 Weather 的 `showWeather` 篩選、30 天座標快取或 timezone resolver；不新增 `placeGeography` 時區 action，也不改動 Weather 流程。

### 尚待解決（2026-12-20 盤點快照；已由 2026-12-26 實作狀態更新）
> 本清單是程式實作授權前的歷史阻塞列表，不再代表目前未完成工作。前 3 項及第 4 項已於後續實作與 2026-12-26 使用者實機驗收完成；以下第 4 項僅保留當時待驗範圍的歷史描述，現行結論以本文件開頭及 V3.11.38 發布紀錄為準。
- **日本地理資格 gate：** 已由 2026-12-20 使用者 Accepted amendment 明確取消，維持不採用 MLIT N03、行政區域 Polygon、OSM 邊界、時區或粗略經緯度 gate。此為仍有效的排除規則，不是待辦。
- **Mapion 結果驗證：已完成並替換舊規則。** 最新兩階段 round-trip 已實作於 Windows Bridge／Native Host 及 PWA prototype／Worker；僅第二次 `q=mapcode:` 解碼座標作最終核對。不可再按本清單舊文期待 `selectedCoordinates` 作最終驗收。
- **既有資料管線整合：已完成本機實作。** 原始 WGS84／Place ID、`mapCode`／`mapCodeSource`、save-success 非阻塞觸發、手動優先與回寫防護已整合於既有卡片保存／同步管線；不新增 DB schema／migration。
- **真實安裝端到端驗收（2026-12-20 歷史待驗項，已由 2026-12-26 使用者實機回報完成）：** 當時規劃驗證 Chrome `runtime.connectNative()` lifecycle、browser-close／disconnect、Extension restart／reconnect、安全配對，以及 PWA 保存後自動轉換／重試和卡片保存／寫回。後續使用者已回報轉換程式與 PWA 實機測試通過；台灣三個地點正確不顯示碼值且無錯誤提醒，沖繩三個地點與東京車站等日本地點正常輸出 MAPCODE。BUG045 已結案。
> - **既有資料一致性（當時尚待實作；現已完成）：** 現行背景回寫前會於最新行程資料重新核對卡片存在、Place ID 及原始 WGS84；不另建座標 revision／版本系統。
> - **當時授權邊界（2026-12-20，歷史）：** 當時尚未授權產品程式、正式 PWA／DB／Secrets／Edge Function、Extension 安裝、部署或 Git commit／push。2026-12-26 後續明確授權本機產品／測試／安裝器修改、文件與版本 commit／push、PWA／Edge Function 發布；正式 PWA V3.11.38 與 `travel-route` v32 已部署。正式 DB migration／資料／Secrets 未變更，Extension Registry／Manifest 未由本次流程修改。

### 2026-12-18 — MAPCODE 時區取得與座標資料生命週期補充討論（歷史 PROPOSED；時區判定及其當時轉換觸發／資料流程均非現行規則，已由 2026-12-20 Accepted amendments 取代）

> 本節僅保留當時討論沿革，不作為現行實作依據。現行流程以本節上方最新 Accepted amendment 為準：景點卡片成功保存後，才以最終保存座標背景轉換；不使用時區判定日本，不回寫編輯草稿，也不要求座標 revision 系統。

**使用者提出的架構方向**
- 不論地點是否勾選「顯示天氣」，都可呼叫既有天氣取得流程，取得／登記該地點的座標與 IANA 時區，供 MAPCODE 等功能共用；天氣勾選只控制天氣資訊是否呈現在行程介面，不應再成為是否取得共用地理資料的門檻。
- 當時提議 MAPCODE 讀取同一次地點取得流程產生的時區，只有 `Asia/Tokyo` 才執行轉換。**此項日本資格判定已被後續 Accepted amendment 取代，不再是現行規則。**
- 使用者理解此方向可能增加 API 呼叫次數，並表示本專案為自用，能接受合理增加的呼叫成本。實際呼叫量及是否重用既有快取仍須依現有天氣規格與實作確認，不得簡化或改寫天氣既有規則。

**使用者對座標持久化的更正**
- 不應先假設 MAPCODE 必須額外永久保存一份座標快照。每次真正需要執行 MAPCODE 轉換時，應取得該次有效地點的最新座標，並以同一份座標完成時區取得／判斷及 MAPCODE 轉換。
- 既有天氣座標快取依原本生命週期管理；不因 MAPCODE 而延長 TTL、禁止清理、複製成另一份永久座標資料，亦不需要為了保存 MAPCODE 而改動既有座標快取紀錄。
- MAPCODE 是轉換成功後保存的一組地點資料，不是快取：不設 TTL、不定期刷新、不因天氣快取更新或清理而重新轉換。地點／有效座標變更時，依既有 Accepted 規則先清除舊碼，再以新座標重新判斷及轉換；地點刪除時依地點刪除流程一併刪除 MAPCODE。既有地點未變更時保留已保存的 MAPCODE。
- **歷史提案（已被最新 Accepted amendment 取代）：** 當時曾將一致性描述為「本次座標、時區判斷與 MAPCODE API 使用同一份座標」，並保留 revision／請求識別待評估。現行規則不使用時區、不要求座標 revision；改為卡片成功保存後以最終保存座標背景轉換，回寫前只核對卡片仍存在且座標未變。

**與既有規格的關係及待確認事項**
- 本節記錄本次補充方向，狀態為 PROPOSED；不自行改寫 §6 已 Accepted 的產品行為，也不代表實作授權。待確認後再決定是否正式修訂 Accepted 條文。
- 現行 Weather 規格及程式原本以 `showWeather` 作為天氣請求條件；本提案會改變「未勾選天氣時是否仍啟動取得流程」的既有條件。需先確認共用取得流程如何沿用現有座標快取、時區解析、預報快取、更新排程及清理規則，不能把 Weather 快取簡化成單一 48 小時期限，也不能因本提案破壞原有每 6 小時更新等規則。
- 「未勾選天氣」不再作為是否啟動既有天氣取得流程的條件；符合現有日期／預報資格與快取更新規則時，仍可取得天氣資料並登記共用地理資料，只是行程介面不顯示天氣。這可能增加預報 API 呼叫次數，使用者已表示自用專案可接受合理增加；仍須沿用既有 eligibility、快取新鮮度、每 6 小時更新排程及清理規則，不代表無條件對所有地點／日期重複請求預報。
- 不新增 MAPCODE 專用座標持久化表或快取作為預設方案；先依現有 Place ID／地點取得流程確認每次轉換如何取得當次有效座標。

**本次更正紀錄**
- 先前助理將「MAPCODE 與座標一致」推論成「必須永久保存額外座標快照」，並建議未勾選天氣時完全不執行天氣預報取得。使用者已指出前者並非必要前提，且提出以共用取得流程取得／登記地理資料的方向。此更正以本節為準；未經核准前不覆寫既有 Accepted 條文。

**技術可行性初評（2026-12-18；持續評估中，仍屬 PROPOSED）**

已確認的現況：
- 前端 ItineraryPage.tsx 的 weatherTargetSignature、enabledCards 與 Weather Effect 都只納入 showWeather === true 的卡片；weatherForecastService.ts 的 getWeatherRequestItems 也再次以此欄位過濾。因此目前未勾選卡片不會進入前端 Weather request。
- Edge Function weather-forecast/index.ts 的 makeCandidate 同樣要求 showWeather === true；getStoredCandidateValidation 會拒絕未勾選卡片；Cron 掃描也使用同一個 makeCandidate。只調整前端不足以完成補充方向，前端、Edge request validation 與 Cron candidate selection 必須一致拆分「地理資料取得資格」和「天氣顯示狀態」。
- 現有 getCoordinates 會重用 weather_place_coordinates 中尚未到期的座標，快取有效期目前由寫入時設定為 30 天；該表只保存 Place ID、latitude／longitude、fetched_at、expires_at 與狀態，沒有 timezone 欄位。若「每次 MAPCODE 轉換取得新的座標」是指每次都重新向 Google Places 取回座標，現有 resolver 並不保證這件事；若是指每次轉換都取得當下 resolver 所認定的有效座標，則可重用未過期座標。兩種語意需在後續設計中明確區分，不可將既有快取誤稱為每次重新查詢。
- IANA timezone 目前由 Open-Meteo timezone=auto 回應取得；getDestinationTimezone 只有 Edge 執行個體內的 in-flight Promise 去重，沒有獨立持久化。成功天氣資料的 timezone 分別存於 weather_daily_forecasts 或 weather_interval_forecasts，以 (place_id, forecast_date) 為鍵；不是 Place ID 層級的共用 timezone 記錄。每日／區段預報資料過期清理後，不能保證仍有可供 MAPCODE 直接讀取的 timezone。
- 每日預報流程在進入座標取得前，會先使用已存 timezone／UTC 粗略日期範圍決定是否可能查詢；超出粗略 11 天範圍時直接回傳 long_range。區段預報也先依目的地日期資格處理。故單純把 showWeather 過濾移除，仍不能保證超過預報範圍的旅程能取得座標及 timezone。MAPCODE 轉換不應依賴「成功產生一筆每日／區段預報」才能取得 timezone。
- Weather 規格第 2.1、2.4、2.5 節及第 33 項明定目前勾選狀態會參與預報需求資格；並保留 0–10 天預報範圍、目的地當地日期／到達時間排除、APP 開啟檢查、每 6 小時排程、失敗重試冷卻、Lease、24／48 小時快取與日期過期清理。這些規則不能因共用地理資料需求而被簡化或取消。

可行性判斷與建議方向：
1. **可行，但不宜只把 showWeather 條件改成不檢查。** 應將「地點有效、Place ID 有效」的共用地理資料解析，與「預報日期／到達時間／快取／排程」的天氣預報工作分成兩個判斷層；showWeather 僅保留在 UI 顯示判斷。
2. 共用地理解析應能在預報超過 10 天、卡片已過到達時間、或沒有可顯示天氣需求時仍取得當次有效座標及 IANA timezone；預報工作則仍完整遵守原本日期範圍、到達時間、冷卻、Lease、更新與清理規則。如此 MAPCODE 不會被天氣預報資格阻擋，也不需要為 MAPCODE 建立另一套國家辨識／時區解析器。
3. timezone 的持久化落點尚未決定。現有 weather_place_coordinates 沒有 timezone；每日／區段預報表的 timezone 是按日期保存且受預報快取生命週期管理。進一步檢查發現，既有 getDestinationTimezone 已能用當次座標呼叫 Open-Meteo /v1/forecast（forecast_days=1）取得 IANA timezone，不依賴目標行程日期是否在 10 天預報範圍；但目前只做 Edge 執行個體內的 in-flight 去重，沒有寫入共用 Place ID 記錄。現有 tc_weather_store_coordinates RPC 以交易方式保存座標，座標變更時同步刪除每日及區段預報快取；該 RPC 目前不接收 timezone。可優先評估將 timezone 作為同一筆 Place ID 地理快取的欄位，沿用既有 30 天生命週期，並在座標快取過期清理時一併清除；這不需要額外永久保存座標或新增 MAPCODE 專用座標表，但需同步檢查 RPC 參數／授權、Edge 讀寫及清理規則。此為候選方向，尚未定案。
4. 座標是否每次轉換都強制重新呼叫 Google Places，與是否重用有效的 30 天座標快取，是獨立成本／新鮮度問題。若要求每次都重新查詢，會增加 Google Places 呼叫；若重用現有有效座標，則必須接受其快取有效期內不一定反映 Place Details 後續變動。這點需依使用者所說「每次取得新的座標」的精確語意確認。
5. 若未勾選天氣的卡片也要持續參與每 6 小時預報刷新，Cron 也必須納入這些卡片，預報工作量會增加；若未勾選只需要共用座標／timezone，則不應因此讓它們進入每日／區段預報刷新。這是「共用地理資料取得」與「未顯示天氣時是否仍刷新預報」的範圍分界，尚待評估，不能自行選定。

本輪結論：補充架構在技術上可行，但現況至少有前端、Edge 驗證、Cron 三層 showWeather 門檻，以及 timezone 持久化位置與預報日期資格耦合等缺口。建議先完成地理資料解析與預報工作分層的設計評估，再討論最小修改面；本輪未修改程式、資料庫、Schema、Secrets、Edge Function 或部署，也未改寫既有 Accepted 規則。

**歷史提案：以旅程預設幣別 JPY 作為 MAPCODE 啟用條件（2026-12-18；當時 PROPOSED，已由 2026-12-20 Accepted amendment 採納）**

使用者提出：若旅程預設幣別為 JPY，則對旅程中所有具有有效座標的地點直接嘗試 MAPCODE 轉換；轉換沒有有效結果時不顯示 MAPCODE，避免桃園機場等境外地點產生錯誤顯示。

現況與可行性：
- TripMeta.currencyConfig.code 是旅程層級保存的幣別設定，TripEditorModal 允許旅程建立／編輯時選擇；因此 JPY 可被程式讀取作為旅程層級條件，但它描述的是記帳幣別，不是地理位置或國家。
- Mapcode REST API 可直接接收任意有效經緯度；若不檢查完整回應，境外座標也可能得到 international mapcode，不能把「有回傳任何碼值」當作日本地點判定。後續 Accepted 規則不採用 `territory=JPN` filter，而是檢查完整回應中的 `territories` 證據及 `local` 日本碼值。
- 官方 API 文件另指出 territory=JPN 是結果限制，不保證該 territory 對座標而言是地理上正確的領域；Mapcode territory rectangles 並非政治／行政疆界。官方完整回應在未指定 territory filter 時會附帶 territories 陣列，資料來源為 OSM 行政邊界。後續 Accepted 規則已採用單次完整回應先確認 territories 含 JPN，再確認 `local.territory === "JPN"` 與有效 `local.mapcode`；不使用 JPN filter，也不以 JPN code 命中代替地理證據。OSM 邊界缺漏、離島、海岸及海上座標限制仍須按已知資料風險處理。
- Mapcode Foundation 公開 REST API 只建議 demo／trial／light use；若對所有地點在每次儲存時呼叫，須先解決正式 API provider／自架服務、可用性與資料傳輸成本。另一候選是本地 mapcode-ts 以 Territory.JPN 轉換，沒有每座標外部 API 請求，但其 territory rectangle 同樣不等於行政國界，不能單靠 no-result 保證國家正確。
- JPY 作為觸發條件可能漏掉以 TWD 等幣別記帳的日本旅程，也可能誤啟用以 JPY 記帳的非日本旅程；使用者修改旅程幣別時，還會產生已保存 MAPCODE 是否隱藏／保留、是否重新轉換等生命週期歧義。因此幣別不適合作為國家辨識依據；若只把它當成使用者自行選擇的功能開關，仍屬隱性耦合，須評估其 UX 與資料相容性。
- 此構想當時被視為可減少對 Weather timezone resolver 的依賴；其後使用者已採納 JPY 作為旅程啟動門檻，並採用完整 API 回應驗證日本資格。此段僅保留討論沿革，不代表現行規則。

歷史評估結論（已被後續使用者決策取代）：當時曾不建議以 JPY 代表日本；使用者後續明確採納 JPY 作為旅程層級的功能啟動門檻，並要求由完整 API 回應逐地點驗證日本資格。現行規則以 §6「需求目標與已定案行為」為準；JPY 不代表地點位於日本。

### 2026-12-18 — Mapcode OSM territories 實際回應與邊界驗證（原始實測；其完整回應判斷順序已由後續 Accepted amendment 採納）

本輪目標：驗證未指定 territory filter 的 Mapcode 完整回應，能否用 OSM 行政邊界的 `territories` 作為「是否屬於日本」的判斷門檻，並檢查離島、海岸／海上與境外座標的行為。以下為少量公開 API 即時抽樣，不代表完整地理資料集驗收。

**官方實作與資料來源確認：**
- Mapcode Foundation 官方 REST API 文件及 TypeScript REST service 說明：未指定 territory filter 的 `/mapcode/codes/{lat},{lon}` 完整回應，會附帶由 OSM administrative-boundary polygons 執行 point-in-polygon 後排序的 `territories`；最具體領域優先。不得先使用 `territory=JPN` 過濾，再把 JPN code 命中當成地理證據。
- TypeScript REST service 的正式 `borders.fgb` 約 22 MB，由舊 Java repository 的 `tools/build-borders.py` 建置流程產生。該流程讀取 OSM `admin_level=2` 國家與 `admin_level=4` 第一層行政區 polygon，依 ISO-3166 tags 對應 Mapcode territory，對沒有獨立 Mapcode territory 的行政區回退至母國 territory，並以 Douglas–Peucker 約 50 m tolerance 簡化幾何。故這不是政府核定國界資料；邊界結果受 OSM 資料完整性、更新時間及約 50 m 幾何簡化影響。官方文件未明確提供公開服務目前 borders.fgb 的更新頻率／資料日期，仍待確認。
- OSM 行政邊界在海域可能涵蓋內水及領海；是否將海域納入各國或次級行政區邊界，依國家資料而異。因此 `territories=JPN` 證明的是該點落入目前 OSM 邊界資料所標示的日本行政 polygon，不等同「位於日本陸地」，也不是法律上的主權裁定。

**公開 API 抽樣結果（2026-12-18）：**

| 座標樣本 | 完整回應的 territories | JPN local code | 判讀 |
|---|---|---|---|
| 桃園機場 | TWN | 無 | 正確排除日本 |
| 高松機場、東京澀谷 | JPN | 有 | 日本本島樣本命中 |
| 沖繩那霸、石垣島、與那國島、波照間島 | JPN | 有 | 西南離島樣本命中 |
| 小笠原父島、硫磺島、佐渡島、禮文島 | JPN | 有 | 遠離本州的離島樣本命中 |
| 南鳥島 | JPN | 無 | OSM 日本 polygon 命中，但該點沒有 JPN local code；不可退回 international code 假裝成日本車機碼 |
| 東京灣水域、瀨戶內海水域 | JPN | 有 | OSM 行政 polygon 可涵蓋日本內水／近岸海域；僅靠 territories 不能判定是陸地導航目的地 |
| 東京以東太平洋外海 | 回應未提供 territories 欄位 | 仍有 JPN local code | 關鍵反例：Mapcode 編碼器可回退產生 JPN code，但沒有 OSM 行政 polygon 命中；必須拒絕顯示 |

註：官方說明將無行政 polygon 命中描述為空 territories；本次公開 API 的外海實際 JSON 回應中，該欄位未出現，而不是明確的空陣列。客戶端應將欄位缺失、null、空陣列及不含 JPN 的陣列一律視為「沒有日本領域證據」，不可依賴固定存在的陣列欄位。抽樣結果只記地點類型與判讀，不將原始完整座標或 provider response 寫入文件。

**目前採用的 API 完整回應判斷順序（Accepted；依 2026-12-20 更正）：**
1. 以原始有效 latitude／longitude 呼叫未指定 `territory`／`country` filter 的完整 API；不得呼叫 JPN-filtered response 作國家判斷。
2. 僅當 `territories` 是有效陣列，且至少一筆 `alphaCode === "JPN"` 時，才視為有日本 OSM 行政邊界證據。欄位缺失、null、空陣列或不含 JPN，均不顯示 MAPCODE；不可使用 `local.territory` 或 `mapcodes[].territory` 反向補足缺失的地理證據。
3. 通過地理門檻後，還必須確認 `local.mapcode` 是非空有效字串，且 `local.territory === "JPN"`；兩項同時成立才保存／顯示。若 territories 命中 JPN 但沒有 JPN local code（南鳥島樣本），視為沒有可用日本車機碼，不退回 international code。
4. API timeout、HTTP error、無效 payload 與「成功回應但沒有 JPN territory」必須分開分類：前者是暫時性／資料錯誤，應依既有待轉換與重試規則處理；後者才是本次沒有日本地理證據，不能顯示 MAPCODE。兩者都不得保留與新座標不相符的舊碼。
5. 另需決定產品是否只接受陸地導航目的地。東京灣與瀨戶內海水域樣本均命中 JPN，代表 territories 本身不能排除海上座標；若「MAPCODE 顯示」必須代表可供汽車導航的陸上目的地，還需有 land-only 驗證或可信的地點類型／道路可達性依據。此需求尚未確認，不應現在直接增加第二套邊界資料。

**初步結論：**
- 對桃園機場等境外點，以及一般日本本島／多個離島樣本，`territories` 門檻有實際區辨效果；比「JPN Mapcode 有沒有產生」可靠得多。
- 但它不是無條件完整的日本國界判定：OSM 資料及約 50 m 簡化有邊界誤差，海域也可能命中日本行政 polygon；公開 API 的 borders 資料版本／更新頻率尚未確認。
- 使用者已採納「完整回應先驗證 territories，再驗證 local JPN code」作為 Accepted 規則，具體條件見本節第 302–306 行及 §6 最新 amendment。這項產品判斷已定案；陸地／海域是否另設限制仍未確認，不得自行增加第二套邊界資料。正式 API provider／使用權及程式整合仍待調查與另行授權。

來源：
- Mapcode REST API 文件：https://www.mapcode.com/en/api-docs
- Mapcode TypeScript REST service：https://github.com/mapcode-foundation/mapcode-rest-service-ts
- Mapcode borders 建置流程：https://github.com/mapcode-foundation/mapcode-rest-service/blob/master/tools/README.md
- OSM 行政邊界對內水／領海的定義與國別差異：https://wiki.openstreetmap.org/wiki/Tag:boundary%3Dadministrative

### 2026-12-18 — 日本車載導航 MAPCODE 格式相容性與公開 API 量測（CORRECTED / PROPOSED）

本輪依使用者補充，產品判斷以「日本一般車載導航／租車導航是否能輸入並辨識」為準，不再把車輛無法抵達的水域或地點當成主要產品限制。

**先修正前一輪的關鍵假設：Mapcode Foundation 的 JPN local code 不可直接視為 DENSO 日本車載 MAPCODE。**
- 本專案前輪實際呼叫 Mapcode Foundation API，回傳例為 `60.F4LZ`、`4M.FL`、`J45R.M4`，屬英數字 Mapcode 格式。
- DENSO 官方對日本車載 MAPCODE 的定義是日本全國座標數值化的代碼，基本碼為 6–12 位數字，另有支援高解析擴展的 `*xx` 形式；DENSO 明確註明僅限支援 MAPCODE 的車載導航機種。Toyota Rent a Car 官方導航說明亦以數字 MAPCODE 輸入目的地；Panasonic／Honda／Nissan 導航手冊可交叉確認數字輸入格式。
- Mapcode Foundation API 的 `/alphabets` 實測回傳 28 種文字書寫系統（ROMAN、KATAKANA、ARABIC 等），沒有 DENSO 的純數字日本 MAPCODE 編碼格式；`alphabet` 是文字系統轉換，不是 DENSO 數字碼轉換。
- 因此即使 Foundation API 的 `territories` 命中 JPN，且回傳 `local.territory=JPN`，仍只證明產生了 Foundation 的 JPN territory code，不代表能輸入日本租車導航。前輪 OSM territories 抽樣仍可作為「Foundation API 自身領域欄位」的行為證據，但不能當成 DENSO 車載 MAPCODE 相容性驗收。
- DENSO 說明 MAPCODE 搜尋／使用免費，且許多導航系統採用，但也明確限制為支援 MAPCODE 的機種；故產品應輸出 DENSO 數字格式，並在使用說明提醒租車導航需確認機型支援，不可宣稱所有車載導航都支援。使用者預定租用的 Times CAR RENTAL 高松機場分店官方頁面本身列有 DENSO 數字 MAPCODE `60 212 025*55`；但 Times 官方另說明導航設備類型依地區而異且不能指定，因此分店有提供 MAPCODE 不等於每一台實際出租車機都保證支援。

**DENSO 數字 MAPCODE 的正式取得管道：**
- 已查 DENSO 官方 MAPCODE 說明與公開 API 文件：找到官方 MAPCODE 概念、格式及 Drive! NIPPON 查詢入口，但目前未找到可供第三方正式整合、文件化的座標轉換 REST API／SDK／服務 SLA／配額條款。
- Mapion 等網站能提供 DENSO 數字 MAPCODE 查詢，但目前未取得其正式開放 API 契約與授權條款。不得把未文件化網頁內部 endpoint、反向工程或 HTML scraping 當成可直接採用的正式方案。
- 後續需確認 DENSO 是否提供合作／授權整合介面，或是否存在可合法使用且可維護的正式數字碼轉換套件／資料授權。這是目前 MAPCODE 技術路徑的首要阻塞；在此確認前，不應決定使用 Mapcode Foundation API 或其 mapcode-ts 產生車載 MAPCODE。

**Mapcode Foundation 公開 API 的量化觀測（2026-12-18）：**
- 即時 `/version` 回 HTTP 200，版本 `2.12.0`；`/status` 回 HTTP 200。
- 以同一東京座標連續呼叫 10 次，間隔約 1 秒：10/10 HTTP 200；回應時間 300–349 ms，平均 313.6 ms，中位數 306 ms，樣本 P95 約 344 ms。這只是低頻、單一來源、短時間的連線觀測，不是壓力測試、容量測試或 SLA 證明。
- 這 10 次回應未見 `Retry-After` 或 rate-limit 類 HTTP headers。未找到官方公開文件中的每秒請求上限、每日配額、429 門檻、併發限制、SLA 或可用率承諾；「沒有看到限制 header」不代表沒有限制。
- 官方公開 API 頁面明示該免費服務只供 demonstration，對可用性／可靠性不作保證；正式或高頻使用建議自架 TypeScript REST API。官方沒有公布可直接用來判斷「light use」的數值門檻。
- 官方 TypeScript REST service README 表示其 borders package 使用 OpenStreetMap May 2026 資料；這是該版本套件所載資料日期，不足以單獨證明公開 API 執行環境當下載入的資料版本。
- 因沒有官方公佈的公共 API 容量上限，不能用 10 次低頻測試推導可承受最大 RPS；也不應未經服務方同意對公共服務做高併發壓力測試。

**對 Travel-Companion 的需求量估算方法（非實際流量）：**
- 若採「地點新增／座標變更／首次啟用時轉換一次，結果持久保存」，API 呼叫量約等於首次待轉換地點數 + 後續座標變更地點數 + 必要重試數；不應每次開啟旅程或每次畫面 render 重複呼叫。
- 例：每旅程 30 個地點，1 次初始轉換約 30 calls；100 個旅程約 3,000 calls；1,000 個旅程約 30,000 calls。若 3,000 calls 分散在一天，平均約 0.035 req/s；若 30,000 calls 分散一天，平均約 0.35 req/s。這些是容量規劃情境，不是目前產品使用量或公共 API 可承受量。
- 實際容量評估應先取得本產品預估活躍旅程／地點數及批次回填窗口，再對自架候選環境執行有授權的逐級負載測試，量測 p50／p95 latency、錯誤率、CPU、記憶體、啟動載入時間及尖峰併發；公共 API 只做低頻功能與延遲觀測，不對其進行未授權壓測。
- 即使 Foundation API 自架後能改善服務可用性及負載控制，也不會把英數字 Foundation Mapcode 自動轉成 DENSO 數字 MAPCODE；格式相容性與服務容量是兩個獨立問題。

**本輪結論與下一步：**
1. 前輪「Foundation API 產生 JPN local code 即可作為日本車載 MAPCODE」假設標記為 CORRECTED，不可作為實作依據。
2. 日本車載 MAPCODE 應以 DENSO 數字碼格式及實際導航機相容性驗收；車輛可達性不另設產品過濾條件。
3. 原先只聚焦正式授權 API／服務的評估順序，依 2026-12-19 使用者明確同意，調整為零新增費用技術可行性優先：先評估純 JavaScript／Node.js 本地轉換，再以獨立演算法與既有查詢網站建立交叉比對；Mapion HTTP／前端運算邏輯列為並行核對及備援，真實瀏覽器操作最後評估。其他既有供應商／服務候選仍保留為次要路線，不刪除、不視為已採用。
4. Foundation API 的 OSM territories 可留作研究參考，但不可取代 DENSO 數字碼來源，也不可宣稱其 JPN code 可直接輸入車機。
5. 全部仍屬 Proposed／調查中；沒有程式、資料庫、Secrets、正式環境或部署授權。

### 2026-12-19 — 零新增費用 MAPCODE 轉換技術路線優先序（PROPOSED；使用者同意評估方向）

**範圍及約束**
- 本次只調整技術評估優先順序，不改寫 §6 已 Accepted 的 MAPCODE 產品行為，不代表選定正式轉換器或授權實作。
- 新增費用必須為 NT$0：不增加付費 API、雲端主機、資料庫服務或瀏覽器服務。沿用既有執行環境及已存在的 Google 座標取得流程；Google 座標只在首次地點設定／轉換時作為輸入，轉換成功後僅保存 MAPCODE 數值，不另保存座標快照、不新增座標快取或跨使用者座標快取。
- 轉換只在使用者設定／保存有效地點時觸發；不是大量背景批次爬取。設計請求節奏上限依使用者描述為每分鐘最多一次。此頻率限制不等於服務條款授權，仍需遵守來源網站條款及合理請求限制。

**同意的評估優先順序**
1. **首要：純程式碼本地計算。** 評估 Bespired `mapcode` JavaScript 專案（MIT）能否在既有 Node.js 環境獨立執行；同時研究 Saibara Convert GEO 的推定演算法／可重用程式碼，釐清程式授權、Zone 覆蓋、邊界及碼值差異。不得因 MIT 程式碼授權就推定其引用資料或 DENSO 商標／專有資料一併授權。
2. **交叉驗證來源：Mapion。** 研究新版 `/m2/` 之座標定位及 MAPCODE 顯示功能；先檢查能否用低頻 HTTP 取得必要公開資料或觀察前端輸出，再評估是否能在 Node.js 複用不依賴 DOM／瀏覽器 API 的計算部分。Mapion 結果作為比對參考，尚非已核准的正式 API 或授權來源。
3. **次順位備援：HTTP 模擬／直接查詢。** 找出是否存在穩定、非繞過存取控制的既有查詢端點；先確認回傳格式、可用性與條款，不把未文件化 endpoint 當正式契約。
4. **最後備援：真實瀏覽器自動化。** 參考 zenkuni 的 Google Maps → Mapion Chrome Extension 流程，評估 Playwright 操作 Mapion 右鍵選單並讀取 MAPCODE。只有純 Node.js／HTTP 路線不符合準確度或可用性要求時才深入此路線；不得假設第三方擴充功能取得 Mapion 授權。
5. 其餘 Japan Mapcode、Mappu、acgotaku Chrome Extension 及其他已盤點候選保留為次要方案／交叉參考，不提升為首要，也不刪除。

**候選專案與功能關聯**
- `bespired/mapcode`：本地 DENSO Japan Mapcode 風格演算法實作，公開 `Zone.js`、`ZoneCoords.js`；可直接研究純 JavaScript 運算，但需驗證演算法正確性、Zone 重疊選取及座標基準轉換。
- Saibara Convert GEO：獨立推定演算法及人工查詢參考；作者已聲明演算法並非官方授權、部分區域／高精度行為未完全掌握且不保證正確。只作獨立交叉比對，不當作權威 oracle。
- `acgotaku/japan-mapcode`：Google Maps 座標擷取及 MAPCODE 查詢的 Chrome Extension；目前 README 引用 `japanmapcode.com` 的查詢端點，應視為另一條網站查詢流程參考，不能假設它與 Mapion 自動化或 Bespired 本地演算法相同。
- `zenkuni` Google Maps to Mapcode Converter：透過 Mapion 網頁右鍵選單擷取結果的 Chrome Extension；它是瀏覽器操作流程參考，不是演算法套件或官方 API。
- Mapion `/m2/`：第三方討論指出其網頁前端含 MAPCODE 計算，但本專案尚未獨立確認其 bundle 內部模組、相依性、可否脫離 DOM 執行或自動化條款。

**驗證方法與完成門檻**
- 使用共同測試向量比較 Bespired、Saibara、Mapion 網頁及可取得的獨立查詢結果；涵蓋東京、高松、琴平、松山、四國山區、其他日本本島／離島及 Zone 邊界附近座標。
- 所有參與比對的輸入必須明確是同一組 WGS84 latitude／longitude；不可把地址地理編碼誤差與 MAPCODE 演算法差異混為一談。先比較基本數字碼，再獨立確認 `*xx`／HR 的處理。
- 對每個候選記錄：可重現輸入、輸出、碼值格式、執行環境、依賴、授權、錯誤／越界行為及與參考結果的差異。單一樣本相符不算通過；邊界或多 Zone 命中結果不一致時須追查，不得直接取第一筆。
- 只有在固定碼值／邊界測試達到可接受一致性、確認可合法使用其程式與資料、在既有 Node.js 環境可執行且不增加任何費用後，才可提出採用建議。實際車載導航輸入仍需另行驗收。

**目前狀態**
- 使用者同意的是上述評估優先順序；不代表 Bespired、Saibara、Mapion 或任何 Chrome Extension 已獲選為正式方案。
- 尚未完成三方共同 fixture 實測、Saibara 可重用程式授權確認、Mapion 新版前端程式獨立執行驗證及車機驗收。
- 未修改應用程式、測試、資料庫、Schema、Secrets、Edge Function；未部署，未執行 commit／push。

來源：
- DENSO MAPCODE 格式與車機支援限制：https://www.denso-solution.com/mapcode/en/whats.html
- Toyota Rent a Car 車載導航 MAPCODE 輸入：https://rent.toyota.co.jp/global_eng/service/navi.html
- Times CAR RENTAL 高松機場分店 MAPCODE：https://www.timescar-rental.com/en/kagawa/shop/3708/
- Times CAR RENTAL 導航設備類型及選擇限制：https://www.timescar-rental.com/en/price/option.html
- Mapcode Foundation 公開 API 說明：https://www.mapcode.com/en/api-docs
- Mapcode Foundation TypeScript REST service：https://github.com/mapcode-foundation/mapcode-rest-service-ts
- Mapion 數字 MAPCODE 查詢說明：https://help.mapion.co.jp/search/mapcode.html

### 2026-12-19 — Mapion Headless Chrome／Node-CDP 原型端到端實測（PROPOSED；未形成產品採用決策）

**本輪範圍**
- 僅修改獨立研究原型 `scripts/prototypes/mapion-coordinate-bridge.mjs` 並更新研究紀錄；未修改 PWA、正式應用程式、DB、Schema、Secrets、Edge Function、部署或 Git commit／push。
- 實測主機：Howard-NewPC（Windows x64）；目前此執行環境 Node.js `v22.18.0`、npm `10.9.8`；Chrome 位於 `C:\Program Files\Google\Chrome\Application\chrome.exe`。此 Node 版本與先前另一輪記錄的 `v22.23.2` 不同，兩筆環境資訊不可混為一談。

**A. 原型修正與執行**
- 已找到既有原型檔案，確認它使用 CDP 連接已啟動的 Chrome、建立 Mapion 分頁、讀取 `data-mapcode`。舊版依賴 Mapion 私有 React Fiber 內部狀態觸發 contextmenu，在 Headless Chrome 實測失敗，30 秒內無法取得 MAPCODE。
- 初版改用 CDP `Input.dispatchMouseEvent` 對 MapLibre Canvas 發送右鍵事件，雖可取得 MAPCODE，但畫布像素中心與輸入座標有微小偏移，不能用於精確座標驗收。
- 進一步檢查 Mapion React Fiber hook，找到保存 MapLibre map instance 的 ref；改由 `map.project([longitude, latitude])`／`map.unproject(point)` 建立指定 WGS84 座標，再對 map instance 觸發 `contextmenu`，讀取選單的 `data-mapcode` 及 `popup-item-coord`。此方式使選單顯示座標與輸入座標一致；但仍依賴 Mapion 私有 React Fiber／hook 結構，頁面更新可能使定位失效。
- 以 Windows 隱藏啟動 Headless Chrome，使用獨立暫存 user-data-dir 及 CDP port 9223；Node 原型成功連線、導覽 Mapion、以指定座標觸發右鍵處理、讀取 JSON。沒有開啟可見瀏覽器視窗。

**B. 實測結果與精度注意事項**
| Fixture | 輸入 WGS84 座標 | Mapion 選單實際座標 | 回傳 MAPCODE | 執行結果 |
|---|---|---|---|---|
| TYO-01 東京站周邊 | `35.68169100, 139.76902900` | `35.681691, 139.769029` | `647 380*86` | 成功 |
| TAK-01 高松站 ATM 圖心 | `34.35068800, 134.04693400` | `34.350688, 134.046934` | `60 635 628*37` | 成功；另以相同輸入重跑 2 次，結果一致 |
| KOT-01 金刀比羅宮候選點 | `34.18399700, 133.80939000` | `34.183997, 133.809390` | `77 352 613*02` | 成功 |
| MAT-01 松山城天守 | `33.84554900, 132.76569500` | `33.845549, 132.765695` | `53 347 065*78` | 成功 |
| SHK-01 姫鶴平周邊候選點 | `33.46750900, 132.96250000` | `33.467509, 132.962500` | `666 160 654*57` | 成功 |

- 最終版本透過 MapLibre `project/unproject` 對指定輸入座標產生事件，不再使用 Canvas 中心像素近似；五個測試點的選單座標均與輸入 WGS84 座標一致到頁面顯示的 6 位小數。
- 五筆 MAPCODE 與先前一般瀏覽器對相同 WGS84 fixture 的 Mapion `/m2/` 結果一致；高松同一組座標額外重跑兩次，均回傳 `60 635 628*37`。這是五組固定座標的 Headless 端到端證據，不代表已完成全日本覆蓋率、所有邊界或 DENSO 官方 oracle 驗證。
- 早期 Canvas pointer 測試曾因像素落點產生微小座標偏移及不同 `*xx` 後綴；該方法已由指定座標的 MapLibre map instance 事件取代，不作為最終測試結果。

**C. 背景執行與自動退出**
- 本輪以 PowerShell wrapper 啟動隱藏 Headless Chrome，使用完畢後透過 `taskkill /T /F` 結束本輪啟動的 Chrome process tree，並刪除獨立暫存 profile。
- 清理後實際核對：CDP port 9223 listener 數量為 0；命令列含本輪 `remote-debugging-port=9223`／`mapion-headless-` 的 Chrome process 數量為 0；本輪暫存 profile 數量為 0。未對使用者原有 Chrome 視窗或其他 Chrome process 執行終止。
- 因此已驗證「受控主機可在無可見視窗的背景執行 Headless Chrome，完成後關閉本輪瀏覽器及暫存資料」。目前自動啟動／關閉流程由測試 wrapper 負責；Node 原型本身仍要求外部 Chrome CDP endpoint，不是單一自啟動可執行檔。

**初步結論**
1. **Headless Chrome + Node/CDP 的技術路徑可行**：Mapion 頁面可在無可見視窗的背景模式載入，CDP 右鍵事件可取得數字 MAPCODE JSON。
2. **自動清理已實測通過**：本輪專用 Chrome process tree、CDP listener 與暫存 profile 均已清除。
3. **精確座標對應已在五組 fixture 通過初步驗證**：透過 MapLibre `project/unproject` 對指定 WGS84 座標觸發 Mapion contextmenu，東京、高松、琴平、松山及四國山區五點的選單座標均與輸入值一致到 6 位小數；高松重複兩次結果一致。尚未覆蓋離島及 Zone 邊界，也未以 DENSO 官方 oracle 驗證。
4. **執行位置限制不變**：PWA／Service Worker 本身不能直接啟動使用者電腦上的 Chrome。若要讓 PWA 使用者無感，需由受控後端／既有主機提供 Node + Headless Chrome 執行端點；是否符合 NT$0、既有主機可用性及服務條款仍需分開評估。
5. 本輪只更新獨立原型與研究文件；不代表 Mapion 自動化使用已取得正式授權，也不代表已核准正式整合。

**唯一 Next Move**
- 擴充共同 WGS84 fixture 至日本離島及 Zone 邊界／重疊點，對同一座標重複執行並核對基本碼與 `*xx` 穩定性；同時評估 React Fiber／hook 定位是否能降低對 Mapion 私有結構的脆弱依賴。之後再評估把 Chrome 啟動／退出 wrapper 封裝成受控背景工作；不修改 PWA 或部署。

---

### 2026-12-19 — 共同 WGS84 測試初評、Bespired 實測與 Mapion `/m2/` 前端確認（PROPOSED；未形成採用決策）

**本輪範圍**
- 只進行程式與網站行為調查、固定座標低頻觀察及紀錄；不修改 Travel-Companion 應用程式、測試、資料庫、Schema、Secrets、Edge Function 或正式環境。
- 沿用前述 NT$0、每個地點設定／保存時最多觸發一次轉換、成功後只保存 MAPCODE 數值、不增加座標快取的產品限制。網站可人工查詢不等於允許自動化整合；尚未取得 Mapion 對自動化擷取的明確授權。

**A. Bespired `mapcode` 原始碼與本地執行**
- 下載公開 GitHub `bespired/mapcode` main branch ZIP 至本機暫存目錄，未複製進 Travel-Companion repository；以既有 Node.js `v22.23.2`、npm `10.9.8` 直接 import 純演算模組測試，沒有安裝 Vue/Vite 等整個前端依賴，也沒有改動原始碼（僅在暫存副本調整相對 import 以便 Node 執行）。
- `package.json` 顯示這是 Vue/Vite 網頁應用，沒有提供 package `exports`、Node API 或可直接呼叫的正式套件入口；演算主要在 `src/helpers/Zone.js`，Zone 矩形表在 `ZoneCoords.js`。MIT LICENSE 可確認 repository 程式碼授權，但不能推導 DENSO 官方演算法／資料授權，也不能證明輸出準確。
- `Zone.mapCode()` 逐筆檢查 Zone 矩形，遇到第一個符合項目即採用 `zones[0]`；琴平測試座標同時命中 Zone `77` 與 `391`，模組未提供多 Zone 仲裁或歧義檢查。這是實際程式碼觀察到的風險，不是只有文件猜測。
- 對五個相同 WGS84 fixture，Bespired 本地結果如下；這些是實際執行輸出，不是 DENSO oracle：

| Fixture | WGS84 latitude, longitude | Bespired Zone 命中 | Bespired 輸出 | 同點 Mapion `/m2/` 輸出／狀態 |
|---|---|---|---|---|
| TYO-01 東京站周邊 | 35.68169100, 139.76902900 | `0` | `647 349*96` | `647 380*86`（同一右鍵點位） |
| TAK-01 高松站 ATM 圖心 | 34.35068800, 134.04693400 | `60` | `60 635 628*20` | `60 635 628*37`（同一右鍵點位） |
| KOT-01 金刀比羅宮候選點 | 34.18399700, 133.80939000 | `77`, `391` | `77 352 612*19`（採第一個 Zone 77） | `77 352 613*02`（同一右鍵點位） |
| MAT-01 松山城天守 | 33.84554900, 132.76569500 | `53` | `53 347 035*71` | `53 347 065*78`（同一右鍵點位） |
| SHK-01 姫鶴平周邊候選點 | 33.46750900, 132.96250000 | `666` | `666 160 623*77` | `666 160 654*57`（同一右鍵點位） |

- **初步對照：5/5 筆 Mapion 與 Bespired 的數字基本碼／高精度後綴皆不相同。** 表中座標為 Mapion 右鍵選單實際顯示的游標位置，而非頁面 URL 的初始中心參數；右鍵落點會因畫布像素位置而有約公尺級偏移。Bespired 已另以這五組右鍵顯示座標重跑，確保兩方案的輸入座標完全相同。琴平、松山、姫鶴平先前 POI 電話簿候選碼可能屬不同點位，因此不作本表依據。
- Bespired 的輸出差異不宜直接解讀為單純錯誤：原始碼中缺少可見的 WGS84→Tokyo Datum／EPSG:4301 轉換，而 Mapion bundle 內明確先執行 EPSG:4326→EPSG:4301 轉換。更重要的是，Mapion 官方未公開數字碼演算規格，且兩邊使用的 Zone 表／區域邊界及精度規則可能不同。當前證據足以判定 **Bespired 未通過共同 fixture 一致性初評，不能直接採用**；未足以定位所有差異的根因，也不能據此宣稱 Mapion 是 DENSO 官方演算法 oracle。

**B. Mapion 新版 `/m2/` 前端行為**
- HTTP GET `/m2/{lat},{lon},16` 回傳的是 MapLibre SPA 頁面，原始 HTML 只有地圖容器，沒有 MAPCODE；單純 GET HTML 不足以取得結果。
- 以一般瀏覽器開啟東京、高松、琴平、松山、姫鶴平五個固定座標頁面，操作地圖右鍵選單後，皆可顯示 MAPCODE。頁面右鍵 menu 與等待時間是必要步驟；Mapion 依點選位置／地圖點位產生結果。這也驗證 zenkuni 的主要操作橋接模式在目前新版 `/m2/` 仍可運作。
- 實際下載目前頁面 bundle `main.dca71190.js`（約 1.81 MB）並查閱對應函式。發現 Mapion 自行在瀏覽器前端以 `mapcode` 計算函式處理座標：先透過 Proj4 將 `EPSG:4326` WGS84 座標轉成 `EPSG:4301`（Bessel／Tokyo Datum，帶 `towgs84=-146.414,507.337,680.507,0,0,0,0`），再以 `Mn.Area` 區域表、每格 30 秒分割及高精度子格編碼生成結果；右鍵選單約 200 ms 後呼叫該函式並寫入 `data-mapcode`。此項已從下載 bundle 中直接讀到，並非只依賴第三方 gist 推測。
- 這證明 Mapion 有純前端計算路徑，技術上值得再評估從現有 bundle 中隔離純計算函式、Proj4 與 Area 表；但目前函式依賴 obfuscated bundle 內 Decimal／Proj4、區域資料和頁面版本，沒有正式模組介面。**尚未證明可合法再散布／重用 Mapion 的程式碼或 Area 資料，也尚未完成獨立 Node.js 模組化執行。** 不應把解包／複製 bundle 當成可直接整合的許可。
- 目前低頻人工瀏覽器檢查未呼叫任何未文件化 Mapion HTTP Mapcode endpoint，也未做自動化批次請求。Mapion 官方公開說明支持使用地圖中心點及電話簿查詢 MAPCODE，但目前沒有取得第三方自動化／批次存取的 API 契約、授權、配額或 SLA；此點仍是正式採用阻塞。

**C. zenkuni Extension 原始碼檢查**
- 下載並檢查 zenkuni 2026-04-04 文章提供的 Chrome Extension ZIP（SHA-256：`381DA9259E2907E658E294A090129E6418D0724E10F6D4B3026563CB8207969E`）。Manifest V3，版本 4.7；權限 `activeTab`、`tabs`、`storage`；Host permissions 僅 `www.mapion.co.jp` 及 `msearch.gsi.go.jp`。未見 `<all_urls>`、cookies、webRequest、nativeMessaging 或遠端程式載入權限；這是依目前 ZIP 檔案的有限靜態檢視，不構成完整安全稽核。
- 單筆流程讀 Google Maps URL 中的 `!3d...!4d...` 或 `@lat,lon`，開啟 Mapion `/m2/{lat},{lon},16`；Mapion content script 對地圖畫布發送右鍵事件、尋找右鍵選單文字「マップコード」、讀取頁面中的數字碼並複製。批次流程另依地址呼叫日本國土地理院 GSI Address Search API，取得首筆地理編碼結果後才依序開 Mapion 背景分頁，每筆約等待數秒並有 40 秒 timeout。
- 因此 zenkuni 是 **Google Maps/GSI → Mapion UI 自動化取碼工具**，不是 MAPCODE 演算法、不是獨立轉換套件，也不是 Mapion 官方 API。其批次模式使用地址地理編碼，不能拿來當作固定 WGS84 座標同點比對的純計算模組。ZIP 未提供清楚的獨立軟體授權條款；Mapion 自動化使用條款也未獲確認。其 UI selector／右鍵選單對 Mapion 頁面變動敏感。
- 文章作者提醒大量請求會造成服務負載並建議合理使用，屬作者提醒而非 Mapion 正式授權。即使專案需求設每分鐘最多一次，也不代表已取得自動化使用許可。

**D. 精度與來源參考的必要區分**
- Saibara Convert GEO 開發者公開說明：無擴展碼時，他將基本 Mapcode 的擴展部視作 `*00`（區域中心）；Mapion 顯示 `*55`（區域西南側位置），兩者行為不同。不得把基本碼相同、`*xx` 後綴差異視為同一精度結果；本次五筆同點比較已同時記錄後綴。
- 目前五筆是東京、高松、琴平、松山與四國山區的初步樣本，尚未包含日本其他島嶼與 Zone 邊界／重疊邊界系統測試；KOT-01 也實證 Bespired 有雙 Zone 命中。不能以 5 筆樣本推估全日本覆蓋率或宣稱演算法普遍失準。

**初步評估結論（截至 2026-12-19）**
1. Bespired 可在既有 Node.js 執行環境直接執行主要演算函式，不需新增服務或付費依賴；但共同 fixture 5/5 與 Mapion 結果不一致，且東京 Datum 轉換、Zone 重疊仲裁和精度規則存在實質疑點。**目前不建議採用 Bespired 作正式 MAPCODE 轉換器。**
2. Mapion `/m2/` 已證實用瀏覽器前端運算數字 MAPCODE；技術上比 zenkuni 的整體瀏覽器自動化更值得研究，因其可能抽出計算層。但目前仍有程式／Area 資料授權與模組獨立性問題，不能直接複製 bundle 投產。
3. zenkuni 能作為 Mapion UI 操作參考或人工輔助驗證，不是後端轉換方案；其 Extension 授權與 Mapion 自動化條款未清楚，暫不推薦作正式依賴。
4. Saibara 作為獨立交叉驗證仍有價值，但作者未保證演算法精確；必須先統一基準轉換及 `*xx` 精度定義，才判斷基本碼是否可接受。
5. 本輪沒有找到 DENSO 官方公開的第三方數字 MAPCODE API／SDK，也沒有取得 Mapion 可供本產品自動整合的契約。**初步技術研究有進展，但沒有任何候選通過正式採用門檻。**

**唯一 Next Move**
- 以同一組 WGS84 fixture，先釐清 Bespired／Saibara／Mapion 的 Tokyo Datum 轉換與基本碼／高精度後綴規則；接續驗證 Mapion `vs()` 函式所需純依賴和 `Mn.Area` 資料能否在既有 Node.js 環境獨立執行，並先確認程式／資料使用權限。只有得到可重現、合法、同點一致的結果後，才再擴增 Zone 邊界／離島樣本；在此之前不選型、不改應用程式。

來源：
- Mapion 官方 MAPCODE 查詢／中心點操作說明：https://help.mapion.co.jp/search/mapcode.html
- Mapion 官方地圖頁（本輪五筆座標均以此頁右鍵選單取得）：https://www.mapion.co.jp/m2/35.68168207,139.76902899,16 ; https://www.mapion.co.jp/m2/34.35067939,134.04693391,16 ; https://www.mapion.co.jp/m2/34.183988,133.809390,16 ; https://www.mapion.co.jp/m2/33.84553972,132.7656948,16 ; https://www.mapion.co.jp/m2/33.4675,132.9625,16
- Mapion 本輪讀取之網頁 bundle：https://www.mapion.co.jp/m2/static/js/main.dca71190.js（本輪下載檢查時檔案名 `main.dca71190.js`，約 1.81 MB；日後 hash／檔名可能更新）
- Bespired 原始碼與 MIT LICENSE：https://github.com/bespired/mapcode
- Saibara Convert GEO 精度與非官方說明：https://tmy.skr.jp/map/convgeo.cgi
- zenkuni Extension 文章、操作與作者使用提醒：https://note.com/zenkuni/n/ne40fe61b5052
- DENSO MAPCODE 格式與車機支援限制：https://www.denso-solution.com/mapcode/en/whats.html

### 2026-12-18 — DENSO 數字 MAPCODE 可用服務候選盤點（PROPOSED；未取得正式整合授權）

本輪目標：延續 DENSO 數字 MAPCODE 正式來源調查，盤點目前可實際輸入座標並回傳數字 MAPCODE 的服務／程式，區分「人工查詢可用」、「可技術呼叫但授權未明」及「可正式整合」；不把能呼叫的網頁內部介面直接視為可採用 API。

**候選服務盤點：**

| 候選 | 已確認能力 | 整合／授權狀態 | 初步判斷 |
|---|---|---|---|
| Japan Mapcode（japanmapcode.com） | 網站支援地名、地址、座標搜尋及地圖點選，顯示 DENSO 數字型 MAPCODE；公開頁面可作人工查詢。 | 找到第三方文章記錄其網站曾使用 POST /mapcode，參數 lat、lng；但未找到官方 API 文件、服務條款中的 API 授權、配額、SLA 或商用整合契約。網站自述為個人專案。 | **功能最接近的候選，但目前僅列技術調查候選，不可直接依賴未文件化 endpoint。** |
| Mapion（マピオン） | 官方說明可從地圖中心點／電話簿查詢 DENSO 數字 MAPCODE；2026 年公開開發者討論指出 Mapion 新版地圖頁已有 client-side MAPCODE 計算；另有 Chrome Extension 第三方實作透過 Mapion 地圖操作右鍵選單擷取結果。 | Mapion Biz 有正式企業地圖／搜尋／地理編碼 API 與申請、報價流程，但公開 API 目錄未列 MAPCODE 座標轉換；未取得 Mapcode 功能包含於商業 API 契約的證據。 | **保留 HTTP／Node.js 前端邏輯／瀏覽器自動化三種低成本技術驗證方式；不得把第三方擴充功能或未文件化 endpoint 當成官方 API／正式授權。** |
| Mappu（mappu.app） | 網站明示可貼上 latitude／longitude 即時轉換為日本 MapCode，亦支援反查。 | 目前未找到公開 REST API、SDK、批次介面、SLA 或商業授權文件；網站定位為小型個人旅行工具。 | **可作為人工查詢／交叉比對候選，不是已確認的後端服務。** |
| Saibara Convert GEO | 網頁可輸入 WGS84 座標並顯示 MAPCODE，亦支援反向轉換及其他地理編碼格式。 | 未找到正式 API 契約、維護承諾、商業授權或足以確認演算法與 DENSO 官方資料等價的文件。 | **可作獨立人工交叉驗證樣本，不宜直接當正式轉換依賴。** |
| Bespired / mapcode（GitHub） | 開源前端專案自述為 Denso Mapcode 地圖查詢工具；MIT 專案授權；公開 `Zone.js` 與 `ZoneCoords.js`，可供純 JavaScript 本地計算研究。 | 專案 README 致謝 DENSO、Saibara、Mapion；沒有證據顯示取得 DENSO 演算法／資料授權或提供正式服務。MIT 僅涵蓋該 repository 的程式碼，不自動授權 DENSO 專有資料、商標或其他來源內容。作者曾提及需持續驗證 zone／碼值正確性，且實作在多個 Zone 命中時取第一筆。 | **列為純 JavaScript 本地演算法首要候選之一；先與 Saibara 及 Mapion 結果比對，不可直接視為準確的正式轉換器。** |
| Saibara 原始碼／Convert GEO | 網頁可輸入 WGS84 座標並顯示 DENSO 數字型 MAPCODE；開發者公開說明其演算法是自行研究／推定，並非 DENSO 授權實作。 | 作者公開指出部分 Zone／高階範圍的掌握程度與碼值準確性有限，輸出不保證正確；目前未確認可獨立重用的正式套件授權或維護承諾。 | **列為純程式演算法交叉比對候選；先確認原始碼取得方式、使用授權及測試向量，不可直接作正式轉換依賴。** |
| Japan Mapcode to/from Google Maps Chrome Extension（acgotaku/japan-mapcode） | Chrome Extension，可從 Google Maps 位置取得座標、輸入座標查詢 MAPCODE；README 引用 japanmapcode.com 的查詢入口。 | Extension 需要瀏覽器；其程式是否能脫離 Chrome 使用尚未驗證，且其轉換依賴及服務端點未確認為正式授權 API。 | **作為操作流程與座標擷取參考，不視為獨立純演算法或正式服務。** |
| Google Maps to Mapcode Converter（zenkuni） | 第三方 Chrome Extension 由 Google Maps 座標開啟 Mapion、操作右鍵選單並擷取 MAPCODE；附有單筆及批次頁面。 | 需確認 ZIP 原始碼、授權、實際穩定性及 Mapion 自動化使用條款；這是瀏覽器流程自動化，並非 Mapion API。 | **作為 Mapion 瀏覽器自動化可行性證據／參考實作，僅在 HTTP 與 Node.js 獨立計算無法滿足時評估。** |
| DENSO 官方／Drive! NIPPON | DENSO 官方確認可免費搜尋及使用 MAPCODE，Drive! NIPPON 提供查詢入口。 | 本輪仍未找到公開第三方座標轉換 API／SDK 契約；官方有一般聯絡入口，可正式詢問企業整合、授權資料或合作方式。 | **正式授權首選洽詢對象；尚未確認有可購買／申請的 API。** |

**重要技術風險：**
- Japan Mapcode 的 /mapcode POST 介面目前只由第三方文章觀察記錄，並非服務提供者公布的穩定 API 契約。即使目前可呼叫，也不能推定 endpoint、輸入格式、可用率或使用權不會改變。
- Mapion 公開討論提及新版地圖頁使用前端程式與區域資料計算 MAPCODE；這只證明可能存在可研究的實作線索，不等於 Mapion 授權將其程式／資料抽離整合至 Travel-Companion。另有 Tokyo Datum／WGS84 轉換與區塊邊界定位細節，未完成獨立驗證前不可自行複製成產品演算法。
- Japan Mapcode、Mappu、Saibara 與 Bespired 的數字碼外觀符合 DENSO 格式，不代表所有座標的碼值、精度（含 *xx）及邊界結果都與 DENSO 官方查詢一致。
- DENSO 官方說明 MAPCODE 搜尋及使用免費，不能延伸解讀為任何第三方 API、資料擷取、批次商業整合或演算法重製均自動獲授權。

**可用性分級：**
1. **現在可用於人工查詢／建立測試向量：** DENSO Drive! NIPPON、Mapion、Japan Mapcode、Mappu、Saibara。其結果仍須以 DENSO 官方／可信來源交叉核對。
2. **現在可供技術研究、但未達產品採用門檻：** Japan Mapcode 未文件化 POST endpoint、Mapion 網頁前端計算線索、Bespired 開源專案。不得直接上線、批次呼叫或以 scraping／reverse engineering 代替授權。
3. **已確認正式可整合的 DENSO 數字 MAPCODE API／SDK：** 本輪仍為 **0 家**。Mapion Biz 雖有正式企業 API 產品，但尚未確認其契約涵蓋 MAPCODE 轉換。

**下一步（調查中）：**
1. 優先透過 DENSO Solution 官方聯絡管道詢問：是否有座標→DENSO 數字 MAPCODE 的法人 API／SDK、資料授權、批次服務或合作方案；取得書面規格、費率、配額、SLA、資料使用限制。
2. 向 Mapion Biz 詢問其 MAPCODE 功能是否能以正式 API／客製服務提供，並要求明確確認座標輸入、數字碼與 *xx 輸出、商業／個人專案使用權、速率及 SLA。
3. 將 DENSO 官方已公布的分店 MAPCODE 作為固定測試向量；候選服務需以相同 WGS84 座標轉換並比對碼值／精度，另抽樣日本本島及離島。僅格式相似或單一座標吻合不足以驗收。
4. 在取得正式授權前，不採用 Japan Mapcode 隱藏 endpoint、Mapion 網頁內部計算、scraping 或未授權反向工程作為產品方案；不將 Foundation 英數 Mapcode 混入候選。
5. 本輪僅更新研究文件；沒有程式、DB、Schema、Secrets、正式環境、部署或 Git commit／push 變更。

來源：
- DENSO MAPCODE 官方說明：https://www.denso-solution.com/mapcode/en/whats.html
- DENSO Solution 官方聯絡入口：https://www.denso-solution.com/contact/
- Japan Mapcode 查詢網站：https://japanmapcode.com/en
- Japan Mapcode 介面研究（第三方文章，非官方 API 規格）：https://hackmd.io/1fyAO-8jSZaWl6j9B7noYw
- Mapion 官方 MAPCODE 查詢說明：https://help.mapion.co.jp/search/mapcode.html
- Mapion Biz 企業 API 服務目錄：https://www.mapion.co.jp/sales/service/api/
- Mapion 新版前端計算線索（第三方討論，非授權證據）：https://gist.github.com/thany/a21281f2d9847d1c94c8c9d8a2447968
- Mappu 座標查詢功能：https://www.mappu.app/index.html
- Saibara Convert GEO：https://tmy.skr.jp/map/convgeo.cgi
- Bespired 開源專案：https://github.com/bespired/mapcode




**M-02-C 最小修正方案（已依授權實作）**
1. **時間語意：** 新增 `routeTime.ts`，以 IANA timezone 將行程卡片 wall-clock `HH:mm` 轉成正確 UTC instant；fallback 使用同一時區當地 12:00。Edge 先以起點 Place Details 取得座標，再呼叫 Google Time Zone API 取得 IANA timezone。時區解析失敗時回傳明確錯誤，不退回 UTC／裝置時區，也不消耗每日 Route query slot。
2. **no-route 分類：** Provider HTTP 200 且 JSON payload 為 object 時，`routes` 欄位缺失或為空 array 分類為 `no_route`；`routes` 明確存在但不是 array，或非空 array 第一筆不是 object，仍分類為 `malformed`。HTTP／network／timeout／JSON parse error 分類不變。
3. **回歸測試：** `routeTime.test.ts` 覆蓋日本 08:30、當地 12:00 fallback、DST offset 與未知時區拒絕；`diagnostics.test.ts` 覆蓋 `{}`／`{ "fallbackInfo": {} }`／`{ "routes": [] }` 的 no-route fixture，以及 null／非 array／錯誤 route entry／非 object payload 的 malformed fixture。

**實作與驗收紀錄（2026-12-04）**
- 修改 `supabase/functions/travel-route/index.ts`：Transit cache miss 後，以 origin Place ID 讀取 Places `location`，再呼叫 Google Time Zone API 取得 `timeZoneId`；時區解析失敗明確回 502，且發生於 query-slot claim 之前。Drive／Walk 不新增時區查詢。
- 新增 `supabase/functions/travel-route/routeTime.ts` 與 `routeTime.test.ts`，以 IANA timezone／Intl 處理 UTC offset 與 DST。
- 修改 `supabase/functions/travel-route/diagnostics.ts`／`diagnostics.test.ts`：符合 ProtoJSON 的省略 `routes` 欄位改判 `no_route`，保留明確錯誤格式的 `malformed`。
- `package.json` 將 route time tests 納入 `test:route-edge-diagnostics`；`scripts/verify-travel-route.mjs` 增加靜態契約檢查。
- RED：新增測試後，兩個時區測試因缺少實作而 TS2307；加入初版實作後，兩個預期值測試失敗，依既有參考日期選擇規則校正 fixture，非放寬實作。
- GREEN：`deno test supabase/functions/travel-route/routeTime.test.ts supabase/functions/travel-route/diagnostics.test.ts`：**10 passed／0 failed**；`npm run verify:travel-route` PASS；`deno check supabase/functions/travel-route/index.ts` PASS；`npm run lint` PASS；`npm run build` PASS（含 app/node TypeScript、production bundle、PWA、postbuild security/weather checks）。Node v22.23.2／npm 10.9.8。
- 未修改正式 Edge／DB／Secrets，未部署，未執行 Git 操作。工作樹原有 M-01／T-01／fixture 未提交變更均保留。

**下一步與授權界線**
- M-02-D 本機實作與自動化驗證已完成，正式 `travel-route` Edge 已部署 ACTIVE v25；Android standalone PWA 松山案例實機驗收尚未完成。
- Google Cloud 專案 `keen-enigma-483806-i9` 已啟用 **Google Time Zone API**；既有 Maps Server Key 的 API target restrictions 保留 Places／Routes，並新增 Time Zone API。`timezone-backend.googleapis.com/billable_default` 專案每日 quota override 已設定為 100 次，核對 EffectiveLimit=100。Billing enabled；一次實際 Taipei smoke request 回 `Status=OK`、`timeZoneId=Asia/Taipei`。未輸出或更換 API key／Supabase Secrets。
- 使用者於 2026-12-05 核准 V3.11.21 完整發布流程；正式 `travel-route` Edge 已部署 ACTIVE v25。部署後 CORS OPTIONS smoke HTTP 200，缺少登入授權的合法 JSON POST 回 403。Android PWA 松山案例重測仍須由實際 Android standalone PWA 操作驗收，不以本機測試或 Edge smoke 代替。

### 2026-12-05 — 授權後既有實作復核（LOCAL VERIFICATION PASS）

- 以目前工作樹中的 M-02-D 修改為基礎完成唯讀程式審查；本輪未新增或修改程式碼。確認 Transit cache miss 後先以起點 Place Details 取得座標，再呼叫 Google Time Zone API 取得 IANA `timeZoneId`，並以該時區轉換行程 wall-clock `HH:mm`；fallback 使用同一地點當地 12:00。時區解析失敗會明確回報，且不消耗 Route query slot；Drive／Walk 不呼叫時區 API。
- 確認 Provider HTTP 200 的 object payload 若省略 `routes` 或回傳空 array，會分類為 `no_route`；明確錯誤型別仍分類為 `malformed`。
- 新鮮驗證：`npm run test:route-edge-diagnostics` **10 passed／0 failed**；`npm run verify:travel-route` PASS；`deno check supabase/functions/travel-route/index.ts` PASS；`npm run lint` PASS；`npm run build` PASS（含完整既有驗證鏈、TypeScript、production bundle、PWA 及 postbuild checks）。環境：Node v22.23.2／npm 10.9.8／Deno 2.9.8。
- 本段 LOCAL VERIFICATION 階段尚未執行 Google Cloud API 實際呼叫或正式 Edge 部署；後續已於 2026-12-05 完成 Google Time Zone API 啟用、既有 key API target restriction、每日 quota 設定，並於 V3.11.21 將 `travel-route` 部署為 ACTIVE v25。正式 Android PWA 松山案例驗收仍待實機操作。
- 本次 API 啟用只修改 Google Cloud API service 狀態、既有 Maps Server Key 的 API target restriction 及專案 quota override；未修改 Supabase Secrets、正式 DB、migration 或程式碼。Edge Function 部署與 Git 操作依後續 V3.11.21 發布流程完成。

### 2026-12-05 — V3.11.21 正式發布與部署（PRODUCTION EDGE DEPLOYED）
- Git source commit `2ee6f7a8dd3d9d65d5efabf19aa5bb81ccc2c2e9`；annotated tag `v3.11.21`（tag object `594563ba40c0997b97b69447bc3b6e5a88ddd1af`）；`develop`／`main` 均同步至 source commit。
- Supabase project `omnnmpcbcicpltkkobae` 的 `travel-route` Edge Function 已部署為 ACTIVE v25；`weather-forecast` 維持 ACTIVE v23。CORS OPTIONS 回 HTTP 200；缺少登入授權的合法 JSON POST 回 HTTP 403。
- GitHub Pages artifact commit `7981f1c5dd855eb411e1f05ccf07e3af1fdd078f`，Pages API build status `built`；公開 metadata 為 `3.11.21`／`2026-12-05`。dist 66 個檔案全部 HTTP 200，正規化 CRLF／LF 後 SHA-256 與本機 dist 全數一致。
- Google Time Zone API 已啟用，既有 Maps Server Key 的 API target restrictions 保留 Places／Routes 並新增 Time Zone API；專案每日 quota `100`，一次 Taipei smoke 回 `Status=OK`、`timeZoneId=Asia/Taipei`。未輸出或更換 key，未修改 Supabase Secrets。
- 無新增 DB migration／schema／正式資料／Supabase Secrets／Cron 變更。Android standalone PWA 松山 Transit 案例仍待使用者實機驗收；在此之前不宣稱 M-02 整體 Exit PASS。

### 2026-12-05 — V3.11.21 Transit 再現：Google Maps 有路線、PWA 無結果

**使用者操作順序**
- 進入管理 → 選擇交通方式；目視初始為開車 → 手動切換大眾運輸 → 等待結果，PWA 顯示查不到可用路線 → 切回開車，正常取得結果 → 再切大眾運輸，仍顯示查不到路線 → 結束。
- 使用者之後點選地圖外連，Google Maps 顯示多組伊予鐵道／步行轉乘方案；截圖上方為「立即出發」，列出約 13:40 起的班次。這證明 Google Maps 對其外連條件有路線，不等同證明與 Edge Routes API 的出發日期／時間及起訖 Place ID 完全相同。

**PWA Route Diagnostics（上傳 Session）**
- Session `e72734b6-5067-4d98-b0d0-85e0cba61e00`；App `3.11.21`；source commit `2ee6f7a8dd3d9d65d5efabf19aa5bb81ccc2c2e9`；裝置紀錄為 Chrome／Windows、`standalone=false`。全 Session 174 events persisted、writeFailed／dropped／truncated 均為 0，但 `rejectedFieldCount=55`、integrity `incomplete`；本次 Route 必要欄位仍可用。
- 第一次 Transit：correlation `4dfca15b-af03-4981-a110-f2d64b87a60b`，PWA generation 11，Edge 回 HTTP 502（2,282 ms）。正式 `travel-route` ACTIVE v25 logs 對應 Provider attempt 1／2 均 HTTP 200，`resultPresent=false`、`resultKind=no_route`（分別 109／158 ms）；cache miss、reservation claim 與 query-slot claim 均成功。
- 切換 Drive：correlation `c2c974ec-64da-4362-929e-fa61d0903906`，generation 12，HTTP success、`cached=true`、636 ms；這是既有 Drive cache hit，不是 Transit 成功的對照。
- 第二次 Transit：correlation `51458315-fa3f-4637-9351-be686cd72c5b`，PWA generation 13，Edge 回 HTTP 502（700 ms）。正式 v25 logs 對應 Provider attempt 1／2 均 HTTP 200，`resultPresent=false`、`resultKind=no_route`（分別 74／56 ms）；cache miss、reservation claim 與 query-slot claim 均成功。
- 兩次 Transit 都有兩次 Provider attempt；不是前端未發 request，也不是 cache hit、reservation busy 或 query-slot 拒絕。v25 已將合法省略／空 `routes` 分類為 `no_route`，本次日誌直接證實目前 Provider 回應已分類為 `no_route`，不再是 v24 的 `malformed` 分類問題。PWA 顯示的「查不到路線」與這個 no-route 結果一致。

**目前判讀與限制**
- 本次新證據將問題進一步定位為：Routes API 對兩次 Transit 查詢均回 HTTP 200、但沒有可用 route；v25 正確分類為 `no_route`，所以 Edge 以 502 回傳目前查不到路線。這不是「Provider 有回路線但 PWA 沒有採用／顯示」的證據。
- Google Maps 截圖選擇「立即出發」，顯示約 13:40 的班次。唯讀 source 核對已確認 `handleRouteBrowse()` 產生的 Google Maps URL 只帶 `api=1`、起訖文字、`travelmode` 及可選的起訖 Place ID；**沒有帶入行程日期、卡片離開時間或 `departure_time`**，因此 Google Maps 以「立即出發」顯示當下約 13:40 的路線。
- 相對地，PWA 的 `ItineraryPage.tsx` 將行程卡片 `origin.departureTime || origin.time`、`trip.departureDate`、`activeDay` 傳給 `getRouteEstimate()`；Edge v25 的 `getReferenceDeparture()` 依行程日期的星期選取參考日期，再用卡片 HH:mm 與起點 IANA timezone 轉成 UTC。Transit fallback 另以同一參考日期當地 12:00 查詢。兩邊目前不是相同的出發時間／日期條件；Google Maps 顯示現在有班次，不能反證 Routes API 在 PWA 指定的參考時間也應有班次。
- 因此目前最強解釋是**查詢時間條件不同**，而不是「Google Maps 已證明同一條路線存在，但 PWA 收到後未顯示」。兩次 v25 Provider attempts 都是 HTTP 200／`no_route`，PWA 的查無路線狀態與回應一致。尚未直接從本次 PWA diagnostics 取得實際 request departure instant／Place ID，故仍需核對本次卡片 HH:mm、activeDay 及 Edge reference date 是否符合預期；不能先歸因為 v25 時區轉換失效或 UI 顯示缺陷。
- 本 Session 明確記錄 `standalone=false`，因此它是桌面 Chrome 網頁環境的有效新案例，但不能取代 M-02 原定 Android standalone PWA 驗收。
- **下一步（本次核對後更新）：** 已確認 2027/02/13 相對 2026/12/05 為 70 天，超過 Google Maps Transit Partner 文件所述兩個月遠期行程範圍；但本專案 Edge v25 並未把該未來日期直接送給 Routes API，而是只取目標日期星期，再選擇目前附近相同星期的參考日期。以本次操作時間 2026-12-05T04:35:23Z、目標星期六計算，參考日期為 2026/12/05。故「超過兩個月」可解釋 Google Maps 若直接查 2027/02/13 時可能缺少時刻表，不能直接解釋本次 PWA 對 2026/12/05 參考日期的 no_route。仍須核對本次卡片 departureTime／activeDay／trip departureDate，尤其卡片時間是否早於目前時間；本次診斷沒有保存這些欄位或實際 Provider departure timestamp。暫不修改程式、測試、DB、Secrets、Edge Function 或部署。

### 2026-12-05 — Google Transit 遠期時刻表限制與 PWA 參考日期核對

**Google 官方資料**
- Google Transit Partners「General errors」將「We don't have the most recent timetables for this area」列為常見回報問題；同頁對「No transit schedule data available」列出多種可能原因，包括指定時間沒有可行班次、GTFS feed 已到期／有錯誤，以及行程超過兩個月。該文件不能證明畫面上的特定警告必然由兩個月限制造成，但確認兩個月是 Google Maps Transit 的遠期行程限制之一：[Google Transit Partners — General errors](https://support.google.com/transitpartners/answer/10761734?hl=en)。
- Google Transit feed 說明指出，多數服務 feed 的有效資料通常在 60 天內到期；若未延伸或更新服務期間，可能出現資料缺口；feed 更新文件亦要求在舊 feed 到期前更新並維持服務日期連續：[Update data in the static feed](https://support.google.com/transitpartners/answer/6377344?hl=en)。
- Google Routes API Transit 的 API 層接受未來最多 100 天，但官方同時提醒遠期班次會變動，不能保證預測結果一致：[Routes API — Get a transit route](https://developers.google.com/maps/documentation/routes/transit-route)。因此 Routes API 的 100 天參數上限，不代表 Google Maps App／底層業者 feed 能提供完整 100 天的時刻表。

**與本次 PWA 請求的關係**
- 2026/12/05 至 2027/02/13 相差 70 天；按日曆兩個月界線 2027/02/05 計算，2027/02/13 超出 8 天。
- 但 supabase/functions/travel-route/routeTime.ts 的 getReferenceDeparture()（本機目前 V3.11.21 source）先從 tripDepartureDate + activeDay 取得目標星期，再從目前日期附近選出同星期參考日期；它沒有把 2027/02/13 原樣作為 Routes API departure date。
- 本次 Session 的操作時間為 2026-12-05T04:35:23Z，即日本當地 13:35 左右。若目標日為 2027/02/13（星期六），目前附近相同星期的參考日期計算為 2026/12/05。實際 Provider 查詢時間仍由卡片 departureTime 決定；fallback 為參考日期當地 12:00。
- 因此，70 天遠期限制可能影響使用者在 Google Maps 手動指定 2027/02/13 的查詢，但本次 PWA Edge v25 實際採用的是 2026/12/05 的同星期參考日期，不能把本次 no_route 直接歸因為 2027/02/13 超過兩個月。
- 本次 Google Maps 外連已核對未帶行程日期／卡片時間，畫面為「立即出發」；所以該截圖本身也不是 2027/02/13 的遠期班次驗證。
- 使用者提供的行程截圖已明確確認：D5 為 2027/02/13（六）；起點「松山大和魯內酒店」抵達 08:00、離開 08:30；終點「特急宇和海 7 號／或開車」抵達 09:14、離開 09:49。故本次 Transit 估算的卡片出發時間為 08:30 JST。
- 以本次參考日期 2026/12/05 配合 08:30 JST 換算，Provider departure timestamp 為 2026-12-04T23:30:00Z。截圖手機時間為 13:16 JST；Route Diagnostics 操作時間為 2026-12-05T04:35:23Z（13:35:23 JST）。因此 PWA 查詢時間比當時操作時間早約 4 小時 46 分至 5 小時 5 分。
- Google Routes API 官方規格明確允許 Transit 查詢過去最多 7 天，因此 08:30 已過去並不代表 API request 非法或必然被拒絕；但它代表 PWA 查的是當天已過的班次時刻，而 Google Maps 外連未帶行程日期／卡片時間，畫面採「立即出發」。兩者不是同一查詢條件，不能直接用 Google Maps 現在有路線來反證 PWA 08:30 的歷史時刻查詢應有路線：[Routes API computeRoutes](https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes)。
- PWA diagnostics 未保存本次完整的 departureTime／activeDay／tripDepartureDate／Provider timestamp；但使用者截圖已補足卡片時間，且 Edge v25 source 的參考日期演算法已核對。仍需以相同起訖 Place、相同 2026/12/05 08:30 JST 條件做對照，才可判定 no_route 是否符合當時歷史班次資料。

**目前判定**
- 2027/02/13 超過 Google Maps Transit 兩個月遠期範圍，是使用者在 Google Maps 直接查未來日期時的合理限制線索；但不是本次 PWA no_route 的直接根因證據，因 PWA 已映射至近端參考日期。
- 本次 PWA 實際參考時刻是 2026/12/05 08:30 JST，已比操作時間早約五小時；Google Maps 外連則採立即出發。先前兩者比較不等時，不能據此判定 PWA parser／API 異常。
- 本段當時提出的 Google Maps／Provider 同時刻對照方案，已由後續 source 核對及 TDD 確認更直接的參考日期缺陷取代；最新根因、修正及唯一 Next Move 以本文件後續「同日參考出發時間已過：TDD 修正」段落為準。
- 本輪只做 source／官方文件唯讀核對；未修改程式、測試、DB、Secrets、Edge Function 或部署。

### 2026-12-05 — 同日參考出發時間已過：TDD 修正（LOCAL PASS）

**使用者操作條件與根因**
- 使用者截圖確認 D5 為 2027/02/13（六），起點松山大和魯內酒店離開時間 08:30 JST；Route Diagnostics 操作時間為 2026-12-05T04:35:23Z（13:35:23 JST）。
- `2026-12-04T23:30:00Z` 與 `2026/12/05 08:30 JST` 是同一個 instant，UTC 日期前一天是正常表示，並非時區轉換錯誤。先前將 UTC 日期變更描述成時區錯誤，已更正。
- 真正缺陷位於 `getReferenceDeparture()` 的參考日期選擇：它選出 2026/12/05 這個符合星期六的參考日期後，雖然依 IANA 時區正確轉換 08:30，卻沒有比較該 instant 是否已早於當下 13:35 JST，因此把已過的當日 08:30 傳給 Provider。Transit fallback 當地 12:00 在同一操作時間也已過，亦受相同缺口影響。

**TDD 與最小修正**
- RED：新增「同星期且當地指定出發時間已過」回歸測試；修正前實際值為 `2026-12-04T23:30:00.000Z`（12/05 08:30 JST），預期為 `2026-12-11T23:30:00.000Z`（12/12 08:30 JST），測試依預期失敗。
- GREEN：在 `routeTime.ts` 完成既有候選時間的 IANA local datetime 轉換後，取得當下與候選時間的當地日期；只有當候選日期就是當地今天、且候選 instant 小於或等於 now 時，才把參考日期往後移 7 天並重新轉換。主要出發時間及 12:00 fallback 共用此邏輯。
- 保留既有參考日期策略：若原候選是今天以前的最近同星期日期，不因其時間已在過去而一律改成未來日期；避免改變既有以近端歷史同星期資料作為參考的行為。既有測試持續覆蓋此相容性。
- 新增測試涵蓋：同日時間已過移至下週、同日時間尚未到仍保留今天、時間恰好等於 now 時移至下週，以及 fallback 當地 12:00 已過移至下週。

**驗證證據**
- RED：新回歸測試在修正前 FAIL，實際值與預期值差一週，確認測試命中目標缺陷。
- `npm run test:route-edge-diagnostics`：**14 passed／0 failed**（Route time 8 項、diagnostics 6 項）。
- `deno check supabase/functions/travel-route/index.ts`：PASS。
- `npm run verify:travel-route`：PASS。
- `npm run lint`：PASS。
- `npm run build`：PASS，包含 TypeScript、既有驗證鏈、production bundle、PWA 及 postbuild checks。
- 本次執行環境：Deno 2.9.8、Node v22.23.2、npm 10.9.8（公司主機 TPEPC-TM7503-01，已使用專案 Node 路徑）。
- Git 工作樹原有兩份 M-02 文件未提交修改予以保留；本輪新增／修改範圍為 `routeTime.ts`、`routeTime.test.ts` 及 M-02 文件。 `git diff --check` PASS。

**狀態與邊界**
- 本機程式與自動化驗證 PASS；V3.11.22 release source commit `803ffd96a8009126c582a4aa7f864200f165648c`、annotated tag `v3.11.22`（tag object `072ebaf560b97c54f63f1f5490fd18d10e9bee81`）已推送，`develop`／`main` 均同步至 source commit。正式 Supabase `travel-route` 已部署 ACTIVE v26；GitHub Pages artifact commit `4849af1d25fcbe3ccbe53a5b7edff09a8d2ded61`、workflow #131 SUCCESS，公開 metadata 3.11.22，66 個資產 HTTP 200／SHA-256 66/66 相符。CORS OPTIONS HTTP 200；無 Bearer token 的合法 JSON POST 由函式授權檢查拒絕（403）。
- 本次本機回歸未呼叫 Google Routes／Time Zone API；未新增 DB migration／schema／正式資料，未變更 Secrets、Cron、Google API quota；只部署既有 `travel-route` Edge Function。`weather-forecast` 維持 ACTIVE v23。
- M-02 保持 IN PROGRESS。V3.11.22 時間修正與 V3.11.23 診斷補強均已正式發布；`travel-route` ACTIVE v27。Android standalone PWA 松山案例仍待實機驗收；不以版本發布或診斷欄位部署視為根因已解決。

### 2026-12-05 — Transit Provider 實際出發時間診斷補強（V3.11.23 PRODUCTION DEPLOYED）

**授權範圍**
- 使用者同意補強診斷，不修改路線計算邏輯；其後明確授權以 V3.11.23 進行發布。
- 僅部署 `travel-route` Edge Function 與 GitHub Pages 前端；不新增 DB migration／schema／正式資料，不變更 Secrets／Cron／Google API quota。

**實作**
- Transit primary／daytime fallback 各記錄參考出發時間及其用途；Provider attempt 同時記錄實際送出的 `departureTime`，可用同一 correlation ID 比對。
- 診斷紀錄不包含起訖 Place ID、Trip ID、原始 Provider response body 或 API key；沒有有效診斷 correlation 時不增加診斷 log。
- 未修改路線時間計算、fallback 決策、Provider request 行為或結果解析邏輯。

**驗證與發布**
- Route diagnostics／時間回歸：**15 passed／0 failed**。
- `npm run lint`、完整 `npm run build`（含 TypeScript、PWA 與 postbuild checks）、Route verifier、Edge `deno check`、文件連結（192 份 Markdown／495 個本地目標）、`git diff --check`：PASS。
- GitHub Pages 公開 metadata 為 `3.11.23`，minimumSupportedVersion=`3.9.27`、`forceUpdate=false`；66 個公開檔案全部 HTTP 200，正規化 CRLF／LF 後 SHA-256 66/66 相符。
- 正式 `travel-route` ACTIVE v27；CORS OPTIONS HTTP 200；無 Bearer token 的合法 JSON POST 由函式授權檢查拒絕（403）。
- Release source commit `fbb9053570e093f2b273e6a57a8a3b57e31b9536`；annotated tag `v3.11.23`；GitHub Pages artifact `6d712e10bdedf80f9a684cc18e088367b2d8d08a`，workflow #47502312333 SUCCESS。


### 2026-12-06 — 方案 A：NAVITIME（SUPERSEDED）

方案 A 原核准內容及歷史決策證據完整保留於 [NAVITIME 評估／SOP](M-02-NAVITIME-transit-provider-evaluation-and-sop.md) §11；Product Owner 已明確核准由方案 B 取代。此段不再作現行實作依據。

### 2026-12-06 — 方案 B：Google Routes API 原服務＋非阻斷式 Transit 規劃（ACCEPTED）

方案 B 已由 Product Owner 正式 Accepted 並取代方案 A。其唯一完整權威規格為 [方案 B 保存／錯誤分類與驗收條件](M-02-NAVITIME-transit-provider-evaluation-and-sop.md) §2（B-1 至 B-6）；本階段僅保留進度與驗收結果，不重複維護完整分類矩陣。

**方案定位**
- 不新增地圖／路線服務商，延續既有 Google Routes API 作為 Transit 規劃來源。
- 有效 Transit 路線正常顯示時間；無有效估算時只有 estimate 降級為 unavailable，使用者仍可編輯及保存行程。
- 行程本體保存／同步、Lease／CAS、權限及資料完整性錯誤維持原有失敗語意，不能因 estimate 降級而被吞掉。
- Google Maps Transit 外部入口不依賴內部估算狀態，且以正確 travel mode 與起訖點開啟。
- 本決策核准產品行為與驗收條件，不授權程式／測試修改、DB schema、Secrets、部署、發布或 Git 操作。

**方案 B 驗收摘要**
- 無有效估算時提供非阻斷提示，Transit estimate 可缺省；不得以虛構時間／成功狀態取代缺失估算。
- Transit 估算失敗不得阻擋行程編輯及保存；保存／同步、Lease／CAS、權限與資料完整性失敗仍須照原流程回報，不能被吞掉。
- 只清除受影響路段的 estimate，保留 `travelModeToNext=transit`；不可讓舊起訖點／舊 mode estimate 經 rebase、merge、reload 或跨裝置 hydration 復活。
- Google Maps Transit 外部入口與估算狀態獨立，必須用正確 Transit mode 與起訖點開啟。**規劃失敗當下畫面既有的連外入口及其顯示／操作方式必須維持不變，不新增按鈕、連結或 UI 區塊。**完整分類及驗收案例見 NAVITIME 評估／SOP §2 B-1 至 B-6。
- **失敗後保存與卡片連結（新增強制驗收）：** Transit API 無法取回有效結果時，使用者仍須能依既有流程保存並返回卡片畫面；兩張相鄰卡片中間的既有交通連結，必須保留使用者設定的 Transit 模式及正確起訖點，點擊後可正確開啟 Google Maps Transit 規劃路徑。不得因 estimate unavailable 而遺失設定或改變連外行為。
- **既有正常功能不得受影響（強制回歸門檻）：** 必須驗證既有開車、步行、行程新增、編輯、刪除、複製、排序、保存及同步行為仍正常；既有 Google Maps 開車／步行外部規劃入口仍正常。Transit 估算失敗只可影響該路段估算，不得清除行程資料、改變使用者交通方式設定，或連帶影響整份行程。上述任一既有功能回歸失敗，即不得宣告 B 方案驗收完成；不得以 Transit 容錯已通過抵銷既有功能退步。

**目前狀態與邊界**
- 方案 B 已 Accepted 並取代方案 A（Superseded）；完整邊界與驗收條件以 NAVITIME 評估／SOP §2 B-1 至 B-6 為準。
- 本決策原始內容核准產品行為及驗收條件，不含程式／測試修改、DB／資料契約變更、Secrets、部署、發布或 Git 操作授權；後續程式實作、TDD、Git 與 V3.11.24 部署／發布已依 Product Owner 另行明確授權完成。
- Estimate 缺省、相鄰路段清除、保存失敗隔離、既有規劃失敗畫面外連保護，以及失敗後返回卡片畫面仍保留 Transit 設定與正確連外路徑的完整規範與驗收案例，統一以 NAVITIME 評估／SOP §2 B-1 至 B-6 為準。

**方案 A 歷史供應商限制（僅供追溯）**
- NAVITIME 方案 A 的 RapidAPI 巴士覆蓋、快取條款、直接合約授權及費用等歷史資料完整保留於 NAVITIME 評估／SOP §11；因方案 A 已 Superseded，這些項目不再是現行 M-02 導入阻塞或後續工作。

**後續工作邊界**
- Product Owner 已另行授權本機程式修改及 TDD；本輪程式實作與自動化驗證紀錄見 NAVITIME 評估／SOP §2「方案 B 實作與 TDD 記錄」。
- 沿用既有 Google Maps Transit 外部入口及 URL 行為，不新增 UI 或另一套連結；只將原 URL 組裝抽成可測試函式，輸出參數及操作方式維持不變。
- M-02 原 Android standalone PWA 松山 D5 實機驗收仍是獨立遺留驗收項目，依既有範圍完成，不得與 A/B 決策狀態混為一談。

### 2026-12-06 — 方案 B 程式實作、TDD 與 V3.11.24 發布進度

- 已完成 Transit estimate unavailable 時保存交通方式偏好、失效估算清除、舊估算防止沿用、行程本體保存失敗保留使用者輸入，以及 Google Routes 回應分類與 fallback 條件補強。
- 已驗證既有 Google Maps 入口仍沿用原 UI，Drive／Walk／Transit 的外連模式、起訖點及 Place ID 均有自動化測試。
- `fake-indexeddb` 原已列於 package manifest／lock，僅本機 node_modules 缺少安裝；依既有 Lockfile 執行 `npm ci --include=dev --ignore-scripts` 後完成安裝，未變更依賴版本或宣告。完整 `npm run build`、`npm run postbuild`、`npm run lint`、Route diagnostics／route time **19 passed／0 failed**、ADR001 Cloud Save、行程交通／排序、Route verifier、reservation、Pending idempotency、workspace recovery、Deno check、docs-links（193 份 Markdown／504 個本地目標）及 `git diff --check` 均 PASS。
- `test:adr001-cloud-save-service` 已移除要求保留舊版保存路徑的過時斷言，改驗證目前版本復原／CAS 與非行程欄位專用保存流程；測試 PASS。
- V3.11.24 已正式發布：程式 source commit `84f7c12`、annotated tag `v3.11.24` 已推送；GitHub Pages workflow #133 SUCCESS，公開 metadata 3.11.24、dist 66 個檔案全部 HTTP 200；正式 `travel-route` ACTIVE v28，CORS OPTIONS 200、合法 routeEstimate 未登入 POST 403。自動化及建置驗證通過，細節見 NAVITIME 評估／SOP §2「V3.11.24 發布後確認」。Android standalone PWA 實際操作及跨裝置雲端同步驗收仍未完成。故 M-02 維持 IN PROGRESS，不宣告 B-5／B-6 全部完成。

### 2026-12-06 — V3.11.24 使用者實際操作回報

- **日本 Transit unavailable 情境：** 使用者實際操作確認，原先無法取得大眾運輸規劃結果時，現在可保存最後選擇的交通方式，返回主畫面；原有規劃失敗畫面上的 Google Maps 外連入口仍可正常使用，並能開啟起點、終點正確的 Transit 路線規劃。此結果符合原有入口不變及失敗後保存／卡片連結的主要操作要求。
- **台灣 Transit success 情境：** 使用者確認 Google API 可正常取得大眾運輸規劃結果，估算時間正常顯示於 UI；既有成功規劃流程未因本次修改而回歸失效。
- **證據界線：** 本次及後續均為 Product Owner 實際操作回報；不推定未回報的其他裝置、資料或環境狀態。
- **目前驗收判定：** B-5 #14 規劃失敗當下既有外連入口與正確起訖點操作，依使用者回報 PASS；B-5 #15 的失敗後保存、返回及卡片間 Transit 連結主要流程依回報 PASS。台灣有效 Transit 時間顯示依回報 PASS；Android standalone PWA reload／完整關閉重開後設定及資料保留 PASS；第二裝置雲端讀回一致 PASS。
- **最終驗收結果（2026-12-06）：** 使用者確認 Android standalone PWA 重新載入及完整關閉後重新開啟，日本行程的 Transit 選擇、卡片資料及正確起訖點連結均保留，PASS；第二台裝置開啟同一行程後，雲端讀回結果一致，PASS。兩項結果均為 Product Owner 實際操作回報。
- **M-02 Exit 判定：** M-02-A／B／C／D 均 COMPLETE；方案 B B-5／B-6 的必要驗收已依自動化驗證、V3.11.24 正式部署及使用者實機回報完成。M-02 整體 ACCEPTED／COMPLETE（2026-12-06）。

**下一步**
- Android standalone PWA 完整關閉再開啟，重做松山 D5 Transit 手動估算；以同一 correlation ID 對照參考時間、實際送出時間及 Provider 結果。
- M-02 仍 IN PROGRESS；尚未取得部署後 Android standalone 實機證據，不宣稱問題已解決或 M-02 Exit PASS。

### 2026-12-08 — 日本 Transit 地區封鎖與人工預估功能評估（ASSESSMENT ONLY）

**使用者指示與決策邊界**
- 使用者重申既有決策：日本 Transit 屬地區封鎖範圍，不得呼叫 Google Routes Transit API；其理由依既有 Google Maps Platform 服務限制處理，不得把封鎖結果誤判為一般 `no_route`、Provider failure 或可重試 API 異常。
- **2026-12-08 封鎖邊界再次明確確認：封鎖只作用於 Travel-Companion 向 Google Routes API 索取 Transit 路線資料的 API 管道；不封鎖使用者直接開啟 Google Maps 網頁預覽／規劃 Transit 路線。`handleRouteBrowse()`／`navigationUtils.ts` 的外部 Maps URL 路徑必須維持可用；Drive／Walk API 亦不受影響。不得把 API 封鎖擴大成停用整體 Transit 規劃功能。封鎖結果須與 `no_route`、Provider failure 區分。
- 使用者確認既有「時區＋地區判定」足夠，不另建國家比對系統；不得以單一 `Asia/Tokyo` 作為國家唯一依據，亦不得新增國家對照資料庫、country lookup service 或另一套地理識別架構。
- 本次只授權歷史紀錄定位、唯讀程式調查、補記評估進度及完成六項缺口分析；**未授權程式／測試實作、正式資料庫變更、Edge／Secrets 修改、部署或 Git commit／push**。

**歷史決策與外部依據**
- 已搜尋 repository 的決策索引、active／history 決策、M-01／M-02 及相關程式碼；尚未定位一份包含「日本 Transit 條款理由、地區判定輸入、封鎖時點及全 Route caller 適用範圍」的原始權威紀錄。故本次把使用者在 2026-12-08 重申的內容記為既有決策邊界，原始歷史紀錄位置維持 UNKNOWN；不自行補寫過往討論內容或把 Proposed 設計升格 Accepted。
- Google 官方日文 Transit FAQ 的公開說明指出，Routes API 的 Google Transit partner 支援國家範圍排除日本（外部佐證：Google Maps Platform FAQ，見本次研究來源）。這支持日本 Transit 資料合作夥伴覆蓋限制；該 FAQ 本身不是服務條款全文，也不能單獨證明法律上禁止發送所有日本請求。產品封鎖仍依使用者既定決策，不擴大到日本 Drive／Walk。
- 本次檢查到的 M-02 V3.11.22／V3.11.23 既有機制，是 Transit cache miss 後依起點 Place Details 座標取得 IANA timezone，再將卡片當地 wall-clock 時間轉 UTC，並記錄 Provider 實際送出的時間；它解決時間語意及診斷，不等於日本地區封鎖器。

**既有地理／時區判定入口調查（本機 repository 快照；不代表正式部署）**
- 前端 `ConfirmedPlace` 目前只有 `placeId`；`ItineraryItem.place` 沒有持久化 destination timezone、country／region 或 region decision 欄位。前端搜尋地點結果的 `PlaceCandidate` 有 placeId、displayName、address，但 `getConfirmedPlace()` 只保存 placeId。
- 前端未找到可供 Route caller 共用的既有地區判定 helper。Weather result 雖有 `timezone`，但它是個別天氣回應資料，並非 ConfirmedPlace 的穩定地區欄位；天氣未啟用、尚無快取或尚未回應時，不能假定它存在。
- **本機 repository 快照**中的 Edge `resolvePlaceTimeZone()` 只向 Places Details 請求 `location`，再依座標呼叫 Google Time Zone API，回傳 IANA `timeZoneId`；該本機快照未見行政區／國家元件或 region/country classification。此結論已由下方正式 ACTIVE v30 部署原始碼讀取結果修正：正式 v30 在 timezone resolution 後另有 `Asia/Tokyo` region guard。
- 本機快照的 timezone lookup 位於 route cache miss 且 reservation 取得之後；cache 初查命中及 reservation 等待期間二次命中都會直接回傳快取。正式 ACTIVE v30 亦確認保留這兩個 cache-hit direct-return 分支。**後續使用者已明確澄清封鎖目標為不發送 Google Routes Transit API request，故這兩個 cache-hit 分支不執行 region guard 是符合目標的行為，不是封鎖缺口；本段舊判斷已 CORRECTED，現行定義見下方 2026-12-08 修正紀錄。**
- 結論：本機資料模型仍未保存 country／region 欄位；但不能因此推論正式 Edge 沒有既有判定。正式 ACTIVE v30 的實際判定輸入為 origin 的 Google Time Zone API IANA `timeZoneId`，helper 對 `Asia/Tokyo` 回傳 unsupported。這是已存在的 timezone-derived guard，不是 Weather cache 或 Places address component，也不應由本機快照否定。

**Route caller 與封鎖覆蓋盤點（caller 列表可沿用；Edge 行為以 production v30 為準）**
- 正式前端 Route estimate API 的唯一直接 caller 是 `ItineraryPage.tsx` 的共用 `requestTravelEstimate()` → `getRouteEstimate()` → Supabase `travel-route` Edge。repository 其他 `getRouteEstimate()` 命中是診斷測試／測試腳本，不是第二個產品 UI caller。另有 `handleRouteBrowse()` 外部 Maps URL 路徑，並不呼叫 `travel-route` Edge。
- 已定位五種產品觸發情境，均匯入同一 helper：① 交通方式視窗手動查詢（`travel-panel`）；② 時間調整預覽缺少有效 estimate 時查詢（`time-adjustment`）；③ 複製卡片後自動估算相鄰段（`copy-cards-auto-route`）；④ 新增／修改卡片保存後重估（`card-save-auto-route`）；⑤ 刪除卡片後重估新相鄰段（`card-delete-auto-route`）。
- 本機舊快照曾記載 Edge 沒有 Japan Transit guard；此說法已由正式 ACTIVE v30 bundle 修正。現行正式行為：Transit cache miss、reservation success 後，以 origin Google Time Zone API IANA timezone 判斷；`Asia/Tokyo` 在 query-slot／Provider 前回 422 `service_region_restricted`。初次 cache hit 與 reservation 期間二次 cache hit 則都早於 guard，會直接回 cache。**依使用者其後澄清，兩種 cache hit 均不發送 Google Routes API request，故直接回傳符合封鎖目標；舊稱「cache-hit bypass 缺口」的判斷已 CORRECTED，不再作為現行缺口。**
- 封鎖適用範圍維持 Transit-only：不能阻擋 Drive、Walk、Places autocomplete、照片服務或使用者主動開啟 Google Maps 外連。production v30 對兩種 cache-hit 直接回傳符合「不發送 Transit Provider request」的封鎖目標；cache-miss `Asia/Tokyo` guard 則確保在準備發送 Provider 前回 422、Provider attempt=0。

**2026-12-08 唯讀資料來源追查與完整覆蓋矩陣（ASSESSMENT ONLY；本機舊快照與正式部署證據須分開解讀）**

**歷史紀錄搜尋結果**
- 已再次檢查 `docs/decisions/README.md`、M-02／M-01 權威文件與歷史紀錄、Weather 時區專責文件、現有程式及可用 Chrome 瀏覽紀錄。未找到先前所指「時區＋地區判定」原始定案的可引用紀錄，也未找到國家／行政區判定 helper 或已保存的 region decision 欄位。原始對話／決策位置仍為 UNKNOWN；不得把此次程式推論回填成過去已定案內容。

**現有資料來源逐項辨識（本機舊快照；不代表 production v30）**
1. **Weather 時區來源（已確認存在，但非地區／國家判定）：** `supabase/functions/weather-forecast/index.ts` 的 `fetchDestinationTimezone()` 以既有 Place 座標呼叫 Open-Meteo Forecast API，指定 `timezone=auto` 並讀取回應 `timezone`；成功結果保存於 `weather_daily_forecasts.timezone`／`weather_interval_forecasts.timezone`。Daily 使用成功 forecast cache 的 timezone，沒有可用成功 cache 時才重新取座標及 Open-Meteo timezone；Interval 先核對 cached coordinates，再使用 cache timezone 或重新呼叫 Open-Meteo。資料只對已啟用天氣且曾成功取得資料的 Place／日期存在，並非所有 itinerary Place 都有；`timezone` 僅為 IANA 時區，不是 country code。
2. **Route 時區來源（已確認存在，但非地區／國家判定）：** `supabase/functions/travel-route/index.ts` 的 `resolvePlaceTimeZone()` 使用 origin Place ID 呼叫 Places Details，FieldMask 目前只有 `location`，取回座標後呼叫 Google Time Zone API，回傳 `timeZoneId`。它不要求 `addressComponents`、行政區或 country 欄位，不產生國家判定。
3. **前端持久資料（已確認不含該來源）：** `src/types/trip.ts` 的 `ConfirmedPlace` 只有 `placeId`；`ItineraryItem` 沒有 timezone、country／region 或封鎖判定欄位。`getConfirmedPlace()` 亦只保存 Place ID。Places autocomplete 回傳 `placeId`、`displayName` 及次要地址文字，但次要文字不是結構化 country 欄位，且不持久化到 ConfirmedPlace。
4. **來源可用性結論：** 目前唯一可確認的持續存在時區資料是 Weather cache 的 IANA timezone；但它不是所有 Route 請求的穩定來源，亦無法單憑 timezone 判定國家。Route 自己的 Time Zone API 查詢只在 cache miss／取得 reservation 後呼叫，無法覆蓋 cache hit。故截至本輪，未找到使用者所指、可供所有 Route caller 與 cache 狀態共用的既有「時區＋地區」資料來源；不得以 `Asia/Tokyo`、裝置時區、顯示地址文字或天氣 cache 是否存在來替代。

**Route caller × cache × region block × Provider attempt 矩陣（本機舊快照；production 現況請見下方 ACTIVE v30 矩陣）**

| 產品入口／操作 | API／外部 URL | Cache 狀態／Edge 分支 | 現有地區判定 | 現有 Provider attempt | 日本 Transit 封鎖覆蓋結果 |
|---|---|---|---|---|---|
| 交通方式視窗手動查詢（`travel-panel`） | `requestTravelEstimate()` → `getRouteEstimate()` → `travel-route` | 初次 cache hit | 無；直接回傳 cached estimate | 0 | **符合封鎖目標**；無 Provider request，直接回傳 cache |
| 同上 | 同上 | cache miss，reservation 期間二次 cache hit | 無；直接回傳 currentCache | 0 | **符合封鎖目標**；無 Provider request，直接回傳 cache |
| 同上 | 同上 | cache miss，成功取得 reservation | timezone-derived guard；若為日本則 query-slot／Provider 前 422 | 日本 0；非封鎖區主請求 1，若 null 再 fallback 1（最多 2） | **封鎖區受 guard 保護；非封鎖區照常呼叫** |
| 時間調整預覽缺少有效 estimate（`time-adjustment`） | 同一共用 API helper | 同上三種 Edge 分支 | 同上 | 同上 | **共用 Edge 契約；無 caller-specific guard** |
| 複製卡片後自動重估（`copy-cards-auto-route`） | 同一共用 API helper | 同上三種 Edge 分支 | 同上 | 同上 | **共用 Edge 契約；無 caller-specific guard** |
| 卡片新增／修改保存後重估（`card-save-auto-route`） | 同一共用 API helper | 同上三種 Edge 分支 | 同上 | 同上 | **共用 Edge 契約；無 caller-specific guard** |
| 卡片刪除後重估新相鄰段（`card-delete-auto-route`） | 同一共用 API helper | 同上三種 Edge 分支 | 同上 | 同上 | **共用 Edge 契約；無 caller-specific guard** |
| 使用者直接開啟 Google Maps Transit 網頁規劃（`handleRouteBrowse()`） | `https://www.google.com/maps/dir/?...&travelmode=transit` | 不進入 `travel-route`；沒有此 API cache | 不適用 | Google Routes API attempt 0 | **按已確認邊界允許**；不可由 API guard 阻擋 |
| 使用者直接開啟 Google Maps Drive／Walk 網頁規劃 | 同一 Maps URL，`travelmode=driving`／`walking` | 不進入 `travel-route` | 不適用 | Google Routes API attempt 0 | **允許**；不屬日本 Transit API 封鎖範圍 |
| Route estimate Drive／Walk API | `getRouteEstimate()` → `travel-route` | cache hit／miss | 不應套用 Transit 封鎖 | hit 0；miss 1 | **允許**；不屬封鎖模式 |

**Edge 狀態及 Provider 次數補充**
- 第一層 route cache hit 及 reservation loop 中的第二層 cache hit 都在 `resolvePlaceTimeZone()` 之前回傳；依 production ACTIVE v30 bundle，這兩條路徑均未產生 `service_region_restricted` 或執行 region 判定。**此行為依使用者修正後的封鎖定義屬符合目標的 direct-return，不構成第 7／8 項缺口。**
- Cache miss 取得 reservation 後：Transit 才會呼叫 `resolvePlaceTimeZone()`；若 timezone 解析失敗，回 `timezone_unavailable`／502，Provider attempt 0。若 query slot 未取得，回 429，Provider attempt 0；reservation 等待逾時回 409，Provider attempt 0。
- Transit `requestRoute()` 主請求最多 1 次；若主請求回 null（包括 no route、network／HTTP／parse 類失敗），目前會再發 daytime fallback 1 次，因此單次 cache miss 最多 2 次 Provider attempt。Drive／Walk miss 各 1 次，不執行 Transit fallback。
- 本機舊快照缺少 region block 結果／UI handling；正式 ACTIVE v30 已於 Transit cache miss、reservation acquired 後在 query-slot／Provider 前提供 HTTP 422 `service_region_restricted`。兩種 cache hit 不需該回應，直接回傳 cache。
- 外部 Google Maps URL 是獨立路徑，沒有 `getRouteEstimate()`／`travel-route` 依賴；保留其 Transit 選項即可符合使用者確認的 API-only 範圍，不需要把網頁規劃關閉。

**矩陣結論與未完成項**
- 五種產品觸發情境全數共用單一 frontend caller；以上矩陣只描述本機 repository 舊快照，不可作為正式部署狀態結論。正式 ACTIVE v30 的現況及各 cache 分支，以下方部署原始碼矩陣為準。
- 歷史原始決策紀錄位置仍 UNKNOWN；但這不妨礙依最新正式部署證據判讀現況。使用者已明確指示不再追查 v29，後續不把取得 v29 當作推進前置條件。
- 正式 v30 的 timezone-derived 判定與兩層 cache-hit direct-return 行為已可完成靜態覆蓋分類。曾提出追查 cache-hit 日本歷史 cache 內容與觸發頻率，目的是驗證 cache return 可能影響；使用者其後澄清封鎖目標只要求不發出 Provider request，因此這項歷史快取內容／觸發頻率調查不再影響封鎖結果，標記為 SUPERSEDED／非阻塞，不作為目前工作或驗收前置。


**六項既有缺口與兩項新增缺口：目前判定及文件規劃（2026-12-08；僅計畫，不是實作授權）**
1. **歷史權威決策來源：原始紀錄未定位，正式降為非阻塞歷史未知。** 已檢查 repository 決策索引、active／history、M-01／M-02 與可用瀏覽紀錄，仍無法找回最初核准原文。現行執行邊界已由使用者再次明確確認，且 production ACTIVE v30 已提供可核對的實際機制證據，因此原始來源不再影響本次八項缺口補齊與規劃正確性。依使用者指示停止追查，不再列為 M-02 blocker；保留 UNKNOWN 與本文件中的歷史查找結果，不刪除、不推測、不重建原決策。若未來發生具體決策衝突，再依當時證據處理。
2. **正式時區／地區判定來源已定位；前端持久欄位不是必要前置。** production ACTIVE v30 由 origin Place ID → Places Details location → Google Time Zone API → IANA `timeZoneId`，再呼叫既有 `isGoogleRoutesTransitUnsupportedTimeZone()`，`Asia/Tokyo` 判定為 unsupported。此來源是 timezone-derived guard，不是 country code／行政區辨識、Weather cache 或 ConfirmedPlace 持久欄位。它僅在 Transit cache miss、reservation success 且流程將進入 Provider request 時執行；cache hit 不發送 Google Routes API request，照 v30 直接回傳既有 cache，無需執行地區判定。禁止另建 country matcher／資料庫；也不再以找回另一份歷史 helper 作為前置。
3. **Route caller 封鎖覆蓋：共用 Edge 是統一控制點；cache hit 直接回傳符合封鎖目標。** 五種產品情境共用 `requestTravelEstimate()`，最終都進入同一 `travel-route` Edge。封鎖目標僅是不向日本發出 Google Routes API Transit route request；初次 cache hit 與 reservation 等待期間二次 cache hit 均不會發出 Provider request，因此照正式 v30 直接回傳既有 cache，且不得為此增加 Places／Time Zone 查詢。只有兩次 cache lookup 均 miss、reservation acquired 後，才沿用既有 timezone-derived guard；Drive／Walk 及外部 Google Maps Transit 網頁規劃保持可用。舊版將 cache hit 列為封鎖缺口的方案已由使用者澄清修正，保留於後續修正紀錄，不再作為現行設計依據。
4. **人工估算資料契約：缺口已證實；資料 owner 已收斂，欄位 schema 仍 Proposed。** `ItineraryItem` 現有路段 owner 是來源卡片：`travelModeToNext` 保存交通方式偏好，`travelToNext: SavedTravelEstimate` 保存來源卡片前往下一個有效交通節點的 Google 結果。若加入人工估算，資料 owner 應沿用同一來源卡片／同一路段語意，不能存於目的地卡片、Trip 全域欄位或 Google Routes cache。Proposed：使用獨立人工欄位保存明確的整數分鐘數及人工來源語意，不假扮 `SavedTravelEstimate`、不把人工分鐘數寫入 `durationSeconds`；欄位名稱、型別版本及 null／delete 語意仍待定案。既有 time-adjustment resolver 僅接受 `SavedTravelEstimate | null`，因此人工估算不得直接塞入該 resolver；時間調整的人工值處理歸 #6 決定。每日行程 Proposed 文案為「時間依照人工輸入暫定，請連接 Google Maps 確認」。此人工資料只針對既定封鎖範圍的 Transit；Drive／Walk 與非封鎖區既有 API 行為不變。

**2026-12-08 — Agent 提案／假設先記錄、使用者糾正後保留歷史並修訂現行界線（工作治理紀錄）**
- 使用者要求：Agent 已提出並可能影響後續工作的界線、假設、方案或限制，必須先落入 repository 權威文件；不得採取「提出後若使用者未要求，就不記錄」的模式，避免過程隨聊天／記憶消失。
- 執行規則：提出當下即記入本工作線唯一權威階段文件，標示提出日期、提出者、狀態（FACT／INFERENCE／PROPOSED／UNVERIFIED）、依據、適用範圍、排除項及影響。使用者後續糾正或調整時，不刪除原提案；將原內容標示 CORRECTED／SUPERSEDED，保留原始依據，並明確記錄使用者修正後內容、日期、原因與適用範圍，更新現行摘要及驗收條件。
- 提案與決策狀態分離：尚未核准的內容仍是 Proposed，不因記錄而變成 Accepted，也不取得實作授權；使用者明確批准時，才依定案即落檔流程更新 ADR 主檔。每次續行先讀取權威文件中的現行邊界、已糾正／廢止提案及待確認項，不以聊天記憶為依據。
- 已同步將此規則寫入根目錄 `AGENTS.md` 的「提出即記錄、糾正即修訂（跨工作線持續規則）」。本紀錄是工作治理要求，不改變 M-02 #4–8 的產品設計決策狀態。

**2026-12-08 — #5 既有路段失效入口續查（唯讀；schema-independent）**
- `src/utils/itineraryOrder.ts:40–94,97–151`：`invalidateChangedTravelDestinations(before, after)` 依來源卡片 ID 比對最終下一個有效交通節點 ID；目的地節點變更或卡片被排除交通計算時會透過 `withoutStaleTravelEstimate()` 清除 `travelToNext`。`reorderItineraryItems()`、上下移動及 `insertItineraryCopyByTime()` 都共用此 helper；但 helper 本身只檢查／刪除 `travelToNext`。若新增人工路段欄位，它不會自動清除。
- `src/utils/itineraryOrder.ts:124–133,154–170`：複製卡片會建立新 ID，並明確刪除 `travelModeToNext`、`travelToNext`；以時間插入目標 Day 後會再檢查相鄰節點並清除受影響來源卡片的 `travelToNext`。人工欄位若代表來源卡片的下一段路線，同樣不可複製舊路段值，也需在因插入而改變前後相鄰關係時清除。
- `src/components/ItineraryPage.tsx:2998–3025`：一般卡片儲存時若是航班，會刪除 Google `travelToNext` 與 `travelModeToNext`；編輯既有卡片時再呼叫 `invalidateChangedTravelDestinations()`。新增卡片則時間排序後也經過排序 helper。航班轉換、編輯地點／時間／交通節點納入資格，都可能改變路段含義；人工欄位目前沒有對應清除。
- `src/components/ItineraryPage.tsx:3330–3358,3398–3405,2604–2620`：餐飲／其他卡片切換「納入交通計算」會設 `travelToNext: undefined`；地圖地點文字變更或確認 Place 時也會清除 draft 的 Google estimate。人工估算若共用路段 owner，以上入口均須列入同樣清除語意；是否因單純時間編輯就失效，需依人工 estimate 的產品定義決定，不能只從 Google 的 TTL／key 邏輯類推。
- `src/services/itinerarySync.ts:351–388`：跨日 move merge 發現目的 Day 與 base 不同時，只 `delete mergedFields.card.travelToNext`；若人工欄位留在卡片，會隨卡片 ID 保留到新 Day，即使來源卡片的下一有效交通節點已改變。此處是明確的跨日 stale-value 風險。
- `src/services/itinerarySync.ts:465–495`：rebase 無 conflict 時，以最終卡片陣列重建相鄰交通節點，並檢查 `travelToNext` 的 originKey／destinationKey／mode／distinct endpoints；無效時只刪 Google estimate。新增人工欄位時，必須增加與其 schema 相符的最終段落關係驗證；不能讓人工欄位因 Google estimate 不存在而略過檢查。
- `src/services/itinerarySync.ts:694–750`：衝突處理會移除舊 card，再選 local／cloud／restore／fields 版本。`fields` 選擇按 `CARD_FIELD_GROUPS` 欄位群組套用；當地點／location／travelModeToNext 與 base 不同時，目前只刪 `travelToNext`。若人工欄位未列入 group，衝突選擇無法明確保留／清除該欄位；若它代表同一路段，也需與目的地變更一併失效。
- `src/components/ItineraryPage.tsx:3150–3217`：刪除卡片會先呼叫 `invalidateChangedTravelDestinations()` 比對刪除前後有效相鄰節點，接著 `getTravelSegmentsAfterDeletion()` 找出新形成的路段並呼叫 Route API 重估，成功結果寫回新來源卡片 `travelToNext`。因此人工欄位如果代表人工確認的路段時間，卡片刪除後不應盲目沿用舊人工值；但新形成路段是否應清空、沿用或轉移人工輸入，須由 #5 定義，不能自動把 Google API 重估結果當成人工值。
- `src/hooks/useTripWorkspace.ts:1612–1622,1778–1808,1793–1808,2203–2235`：同一 Trip 的保存透過 write coordinator 佇列化，後續 save 會 await existing save，並以 Pending revision／stale queued save 檢查避免舊輸入覆蓋較新狀態；離線時 Pending 保留，自動同步只讀取當前 Pending revision，rebase 前後再次比較 revision。初步證據顯示 queue／revision 提供競態防護，但尚不能證明人工欄位 clear 在所有 old pending／cloud rebase 時序都不復活；#5 必須增加 clear-vs-stale-snapshot 的專門測試，尤其「較舊 save 完成後較新 clear 已產生」及「rebase 讀雲端期間出現更新 revision」兩種順序。

**2026-12-08 — #5 先行探索紀錄（SUPERSEDED AS NEXT STEP；保留證據，不構成 #5 啟動授權）**

- 本段原本將 workspace recovery／CAS readback 競態 harness 列為唯一下一步。使用者於 2026-12-08 明確確認 #4 → #5 → #6 的依賴順序後，該 Next Move 已被取代：**#4 尚未完成，不得推進 #5 的契約定案、完整生命週期規則、競態 harness 或實作。** 本段以下程式觀察保留為既有探索證據，只供 #4 完成後的 #5 使用，不得作為繼續 #5 的理由。

**原探索證據（保留；非目前工作項）**
- **修正前述 coordinator 描述的適用範圍：** `src/services/itineraryTripWriteCoordinator.ts:6–22,28–47` 明確分成兩種 API。`runWithItineraryTripWriteCoordinator` 會依同一 Trip 排隊等待；`tryRunWithItineraryTripWriteCoordinator` 在已有寫入時立即回傳 `{ acquired: false }`，不排隊。`updateTrip()`（`src/hooks/useTripWorkspace.ts:847–850`）走 queued `runWith`；卡片／Route save 與背景 autosync 使用 `tryRun`，忙碌即略過本次保存。故「所有 Trip 寫入皆由 queue 序列化」不成立；原紀錄保留，現行描述依本項修正。
- **已確認的正常保存防護：** `saveItineraryTripDetail()` 在 try-run 取得同 Trip coordinator 後才寫本機 Trip／Pending（`useTripWorkspace.ts:1612–1622,1731–1767`）；同分頁另一個 queued Editor write 會等待，第二個 try-run 會被拒絕。一般 reconcile 先驗證 Pending revision，再於寫回前二次讀取 revision（`1787–1808`）；CAS 成功 settle 另檢查 revision（`1918–1922`）。這些保護只涵蓋經該入口執行的寫入，不可推論涵蓋所有 workspace/cache writer。
- **CAS conflict readback 候選缺口（尚未證實使用者可觸發舊值復活）：** `useTripWorkspace.ts:1906–1913` 的 `ItineraryCasConflictError` 分支以先前捕捉的 `reconciledState` 作為 reconcile source，直接 `writeItinerarySyncState(freshReconciliation.state)`，沒有像一般 reconcile 一樣在兩個 readback await 後先確認目前 Pending revision。這是明確缺少 defensive revision check；但 `saveItineraryTripDetail` 同分頁持有 try-run lock，普通卡片保存無法同時進入；一般 save 若 reconcile 成 conflict 亦在 CAS RPC 前停止（`1810–1814`）。`applyItineraryResolution()` 雖不走 coordinator，但只接受既存 `status=conflict`（`2017–2023`），現有程式流程未證實它能與同一正常 Pending CAS save 重疊。因此目前列為 **DEFENSIVE-GUARD GAP / reachable race unproven**，不可寫成已重現資料復活。
- **Workspace recovery 的可競態窗口（cache snapshot replacement 候選）：** `reconcileTripWorkspaceWithResult()` 先在 `useTripWorkspace.ts:390` 擷取 `storedRecords`，再對 Pending trip 執行非同步 Cloud version reads（`396–405`），之後無重新讀取 Trip records 即呼叫 `decideTripReconciliation(storedRecords, ...)` 並 `replaceStoredTripRecords(decision.storedRecords)`（`410–422`）；整段不使用 Trip write coordinator。`decideTripReconciliation`（`src/services/tripReconciliation.ts:49–93`）會重新讀取當前 Pending revision 並在寫 Pending 前比對 revision，但產出的 Trip records 仍以較早傳入的 `storedRecords` 為基礎。故存在舊 Trip cache snapshot 經 Cloud await 後整批替換的時間窗口；其是否會覆蓋較新的卡片 clear，需專項 harness 證實，不可由 Pending revision guard 單獨排除。
- **其他非 coordinator 寫入路徑及已確認隔離：** `updateTrip` 於 Cloud metadata write 後先 `saveTripRecord(finalRecord)`，再檢查 Pending revision（`useTripWorkspace.ts:1117–1135`）；`applyItineraryResolution` 及 workspace recovery 亦不經 coordinator。Other Info 的 `syncPendingOtherInfo` 特別使用獨立資料表，並明確禁止以舊 Trip 快取整筆 upsert `trips`，以免覆蓋 `daysData`（`src/App.tsx:1273–1287`）；但其他資訊 UI 對 Trip cache 的本機更新仍有使用 `currentTrip` 快照的入口（`App.tsx:1226–1244,1393–1411`），是否與 Pending clear 交錯需要測試，不能假設由 coordinator 保護。
- **既有測試覆蓋邊界：** `scripts/test-itinerary-pending-revision-guards.mjs` 僅驗證 stale revision／queued payload 純函式；`scripts/test-itinerary-trip-write-coordinator.mjs` 驗證 run queue、try-run skip；`scripts/test-trip-workspace-recovery-lifecycle.mjs` 僅驗證 lifecycle event／去重／重試；`scripts/test-updateTrip-daysDataChanged-race.mjs` 是 Editor day-count race harness；`scripts/save-storm-pending-autosync-test.tsx` 驗證 autosync 與多 caller save storm。這些均未直接驗證 recovery 擷取 `storedRecords` → Cloud version await → `replaceStoredTripRecords` 期間發生較新 clear 的結果；亦未涵蓋 CAS readback 分支與跨 Tab Trip cache snapshot。
- **可執行的最小專項驗證（PROPOSED；本輪未建立／執行）：** 在 local-only synthetic harness 中，先寫入包含 route value 的 Trip cache／Pending；觸發 workspace recovery 並暫停 `readItineraryCloudVersion`，確認 `storedRecords` 已擷取；期間經正常保存入口寫入較新 revision 並清除該 route field；放行 version read 及 recovery；斷言 Pending 與 `readStoredTripRecords()` 兩者都不能出現舊人工路段值。第二案例則對 `saveItineraryTripDetail` 的 CAS readback 注入 deferred readback，並用可達的非 coordinator writer 變更 revision，斷言舊 `reconciledState` 不可被寫回。保留目前程式狀態，先由驗證決定是否存在 bug，再決定最小修正範圍。
- **本輪結論：** 人工 estimate 的路段失效入口缺口仍已證實；舊 Pending clear 復活風險有具體 cache/revision 寫入窗口，但未完成可達 interleaving 的動態重現。#5 維持 `PLANNED`，本輪未修改程式／測試，未執行測試或正式資料操作，未部署、未 commit／push。唯一下一步：建立並執行上述 local-only workspace-recovery clear-vs-stale-cache harness（另視結果再驗 CAS readback 分支）。
- **#5 已確認的最小待辦集合（FACT／PROPOSED，尚未定案）：** 必須覆蓋 (a) 欄位 merge group／三方 local-cloud 衝突及 delete clear；(b) 最終相鄰交通節點檢查；(c) 排序、上下移動、時間插入與複製；(d) 新增／編輯、Place 變更／確認、卡片納入／排除交通、航班切換、刪除後新路段處理；(e) 跨日 move merge；(f) conflict fields resolution；(g) Pending revision／CAS／write coordinator queue 期間 clear 不復活；(h) Cloud／不同裝置 readback。這些屬既有程式缺少新欄位的映射清單，不代表人工欄位已獲核准或需一律照抄 Google estimate 行為；具體失效規則仍由 #5 決定。

**2026-12-08 — #4 人工估算資料契約續查：Pending／有效性／舊規格證據**
- `src/storage/itinerarySyncStorage.ts:12–55,86–126`：Pending 結構以完整 `ItineraryItem[]` 保存 `baseDaysData`、`pendingDaysData`，以及 Cloud conflict snapshot；卡片型別本身決定每張卡的欄位形狀。Storage 只驗證外層 day data 是 object-of-arrays，未逐欄驗證 ItineraryItem 的人工分鐘值。因此新欄位會落在 Pending snapshot，但需要另定該欄位的數值驗證；單靠 JSON parse 不保證資料合法。
- `src/services/itinerarySync.ts:503–560,562–612`：每次 reconcile 使用 base/local/cloud 三方 snapshots，產生新的 Pending revision，保存新的 baseCloudVersion 與 baseDaysData；queued save/autosync 另外檢查 snapshot／revision 是否 stale。這些機制能支援欄位的 rebase 與 revision 防舊工作回寫，但不會自行判斷新欄位是否有效或清除過時路段值。#5 必須把人工欄位加入正確 merge group，並以測試確認刪除不被舊 Pending 復活。
- `src/services/itinerarySync.ts:465–495` 與 `src/utils/itineraryOrder.ts:40–94,124–133`：目前最終相鄰交通節點／有效性檢查只看 `travelToNext`；排序／插入及排除交通節點只清除該 Google 欄位。跨日 move merge 路徑亦於 dayKey 改變時只 `delete travelToNext`。因此人工欄位如果代表同一來源卡片到下一個節點的路段時間，#5 必須決定並實作同樣的路段相鄰關係失效處理；不能因卡片 ID 沒變就保留舊的人工估算。
- `docs/115_V3.11.4_批次調整時間修正規格與實作驗收基準.md:88–98,120–149`：既有 time-adjustment 的使用者操作是 preview／Apply，取消不改正式行程，本機保存成功即依既有離線同步流程結束批次；T02 的分鐘輸入邊界是「交通可行性」判斷，不是人工 route duration 的合法上下限。這份規格沒有訂出人工交通估算的分鐘範圍，不能拿 14:10／14:31 等手動時間例子推定人工路段時間上限。
- 舊版 `docs/archive/v3.6/15_V3.6.0_地點間預估移動資訊規格.md:269` 曾明確寫「不提供手動交通時間」；這是當時歷史範圍，不能當作目前新需求的禁止依據，也沒有提供新人工估算欄位之範圍。
- **目前可收斂的 #4 schema 候選（PROPOSED，未核准）：** 在來源 `ItineraryItem` 新增一個 optional 的整數分鐘欄位，欄位自身即代表「此數值是人工輸入」，不另存重複的 `source="manual"`／provider enum；不使用 `null` 或 `0` 代表未設定，欄位缺席／`undefined` 表示未設定或清除。此候選符合現有 optional-field、JSON omission、merge 的 undefined-delete 語意；但數值允許範圍仍無既有規格或程式依據，必須保留待決，不猜上限。是否採用該命名／方案由 #4 核准，不在本輪擅自定案。

**2026-12-08 — #4 人工估算資料 owner 唯讀收斂紀錄**
- `src/types/trip.ts:104–127`：`ItineraryItem` 是每日卡片資料 owner；現有 `travelModeToNext` 是來源卡片的交通方式偏好，`travelToNext` 是該來源卡片到下一個有效交通節點的 Google estimate。故若要保存人工分鐘，歸屬來源卡片的獨立路段欄位最符合既有 owner，不應放在目的地卡片或 Trip 全域欄位。
- `src/services/itinerarySync.ts:129–142,144–183`：目前 `CARD_FIELD_GROUPS` 將 mode 與 Google estimate 分組。`mergeCardFields()` 以 base/local/cloud 三方值比較欄位群組；一方刪除欄位（值為 `undefined`）時，若該方相對 base 有變更且另一方未變更，會從合併結果刪除該欄位；若雙方對同欄位有不同變更，記錄 group conflict 並採 local 欄位值（`undefined` 仍代表刪除）。這證明新增的單欄位可沿用既有三方 merge 和明確刪除機制，但衝突政策是 local-wins，且需要在 `CARD_FIELD_GROUPS` 明列欄位；不是自動同步。欄位是否獨立 group、與模式欄位是否綁成同一 group，及 stale pending 防復活仍留 #5 定案。本輪不增欄位、不改 merge。
- `src/services/tripCloudService.ts:39–55`：Cloud Trip serialization 會將 `record.detail.content` 清理後的內容欄位展開寫入 `content`，再排除特定敏感／獨立管理欄位；不是逐一白名單列出 `ItineraryItem` 的所有欄位。因此人工估算若加入卡片物件，結構上會隨 itinerary content 一併序列化到 Cloud；但這不取代同步 merge 欄位分組、有效性清理或跨裝置驗收。
- `src/utils/itineraryOrder.ts:40–94,124–133`：有效交通目的地改變時清除舊 Google estimate；複製卡片不複製來源路段的 mode／estimate。人工欄位如獲核准，必須與相同路段失效及 copy 清理規則相容，具體規則留給 #5。
- `src/utils/itineraryTimeAdjustment.ts:18–40,42–78`：TimeAdjustmentSegment 與 resolver 僅接受 `SavedTravelEstimate`，且 materialize 時寫回來源卡片的 `travelToNext`。人工分鐘不可直接送入或覆寫這條 Google estimate 流程；其在 time-adjustment 的使用方式留給 #6。
- 本次核准前的唯讀證據支持資料 owner 與明確分離人工／Google 資料，但當時尚不能決定 schema 欄位名稱、整數分鐘合法範圍、nullable／刪除語意或時間調整流程；當時仍為 PLANNED，未修改程式碼或測試。其後已由使用者核准，現行決策以下方 ACCEPTED 紀錄為準。
- **歷史探索備註（供 #5 使用）：** 先前 schema-independent 入口盤點觀察到，`undefined` 只表達欄位清除，不會自行觸發所有入口的清除。#4 已定案，該背景可供 #5 依既定範圍核對，但不能取代 #5 的實際驗證。嚴格依賴為 #4 → #5 → #6.

**2026-12-08 — #4 合法分鐘範圍及型別命名續查（核准前唯讀證據）**

**2026-12-08 — #4 人工估算資料契約定案（使用者核准）**
- **決策狀態：ACCEPTED。** 使用者明確核准：人工估算分鐘數不設定固定產品上限，只限制為正整數及 JavaScript 安全整數。
- **欄位：** `ItineraryItem.manualTravelDurationMinutes?: number`；欄位存在即代表人工輸入，不另設重複 provenance enum；欄位缺席／`undefined` 代表未設定或清除，不使用 `null` 或 `0` 表示清除。
- **合法值：** 必須同時符合 `Number.isInteger(value)`、`value > 0` 及 `Number.isSafeInteger(value)`。不另設 720 分鐘或其他固定產品最大值。
- **跨日邊界：** 資料欄位本身不以 12 小時限制；在 #6 實際套用人工交通時間時，依出發時間與人工分鐘數計算結果，若超出同一行程日／跨日，則不得套用。此為套用時的行程邊界檢查，不是欄位最大值。#6 的一般保存及 time-adjustment 完整操作契約仍須依既定順序於 #5 完成後定義。
- **理由：** 固定 12 小時不能準確代表跨日邊界；是否跨日取決於實際出發時間。資料契約不應用固定時長代替行程日有效性判斷。
- **依賴更新：** #4 已完成定案，解除 #5 的前置阻塞；唯一下一步轉為 #5 人工估算持久化／失效生命週期。#6 仍等待 #5 完成。
- **授權界線：** 本次核准的是資料契約與跨日限制原則，不等於授權程式／測試修改、資料庫操作、部署或 Git commit／push。
- 對 `docs/**/*.md` 搜尋「人工交通／移動時間、手動路段、人工預估、manualTravel、travelDurationMinutes、durationMinutes」後，除 M-02 本身、Route caller 歷史描述及舊版 v3.6 規格外，未找到目前人工路段分鐘數的產品需求、欄位命名或上下限定義。舊版 v3.6「不提供手動交通時間」屬歷史範圍，不能當作本次新增功能的限制。
- `src/types/trip.ts:58–69` 的 `SavedTravelEstimate.durationSeconds` 是 Provider estimate 的秒數；`src/utils/itineraryTravel.ts:205–235` 只將其用於交通可行性警告及顯示格式，未定義可轉用於人工輸入的分鐘上下限。`itineraryTimeAdjustment.ts` 對 Google 秒數的檢查為 finite 且非負，這是另一個資料型別的既有處理，不足以決定人工分鐘欄位必須允許 0 或其最大值。
- `ItineraryItem` 現有欄位命名以語意＋`ToNext`／`travelToNext` 表示來源卡片路段；若採獨立人工欄位，`manualTravelDurationMinutes` 能清楚表達人工來源、路段時長與分鐘單位，且不與 `travelToNext` 混淆。此為命名建議，不是既有命名慣例已強制的唯一答案。
- **#4 已核准資料契約（2026-12-08）：** `ItineraryItem.manualTravelDurationMinutes?: number`；欄位存在即代表人工輸入，不另存重複 provenance enum；只接受正整數且必須符合 JavaScript `Number.isSafeInteger()`；不設定固定產品最大值。未設定／清除以欄位缺席（`undefined`）表達，不用 `null` 或 `0` 表示清除。此為資料欄位合法性，不代表任何長度的路段都能套用到當日行程；跨日限制由 #6 在實際套用時間時檢查。
- 本輪原始查證只新增 #4 證據紀錄，未修改程式／測試；其後使用者於 2026-12-08 明確核准正整數＋`Number.isSafeInteger()`、不設固定產品上限，並將跨日檢查留給 #6 實際套用時間時處理。核准內容已於下方決策紀錄落檔；本次仍未修改程式／測試，未執行 DB／Edge／Secrets／部署或 Git commit／push。

5. **人工估算持久化／失效生命週期：缺口已證實。** 既有同步 `CARD_FIELD_GROUPS` 只分組交通模式與 Google estimate；最終相鄰節點驗證只清除 `travelToNext`；`itineraryOrder` 重排／插入只清除 Google estimate，複製卡片只剝除現有 mode／estimate。Proposed：人工欄位須納入本機／Pending／Cloud 三方 merge、明確刪除、欄位衝突選擇、地點或模式改變、跨日搬移、排序／插入／刪除、交通節點排除及複製清理；依最終相鄰交通節點驗證，避免舊 Pending 將已刪人工估算復活。需另驗證 CAS／revision 語意及不同裝置讀回。
6. **操作來源與保存／取消行為：待規劃確認。** 現有交通方式視窗的 `saveTravelEstimate()` 會直接保存正式 Trip 並關閉 Panel；時間調整則是獨立 preview／Apply 流程，`TimeAdjustmentEstimateResolver` 只接受 `SavedTravelEstimate | null`，並以 durationSeconds 計算。規劃須分開定義一般 itinerary 的持久化，以及 time-adjustment 的暫存、返回原 UI、取消還原與不得提前保存正式 Trip；兩者都不得退出管理模式。人工分鐘數與 Google 秒數須定義明確單位及轉換契約，不得混用。

**Proposed 約束（不是實作核准）**
- 只針對既定封鎖地區的 Transit 使用人工預估；Drive／Walk 及非封鎖地區既有 API 行為不變。
- 地區判定沿用 production ACTIVE v30 已存在的 timezone-derived helper；不建立替代 country matcher／國家資料庫。`Asia/Tokyo` 是目前正式 guard 的判定值；任何擴大／縮小條件須另有決策，不在本次計畫中變更。
- 人工估算以來源卡片的獨立路段欄位保存，不寫入 provider cache、不覆寫 `travelToNext`，也不假扮 `SavedTravelEstimate`。欄位 owner、名稱、型別、合法值、人工來源及 unset／clear 語意已由 #4 核准；同步 merge／失效語意仍由 #5 定義。尚未授權程式／測試修改。
- `time-adjustment` 的 resolver 目前只接受 `SavedTravelEstimate | null`；人工估算若需參與時間調整，須由 #6 另行定義轉換與暫存／Apply／取消契約，不可把人工分鐘數塞入 Google estimate 或 `durationSeconds` 欄位。
- 顯示文案及時間調整使用規則依上列缺口的 Proposed 描述；任何程式／測試變更仍須另行明確授權。

**第七、八項既有 cache-hit return path 行為確認（production ACTIVE v30 source-confirmed；不構成缺口）**
7. **Transit 初次 cache hit 不執行 guard（符合封鎖目標，不是缺口）。** `travel-route` 在初次 route cache lookup 命中後直接回傳 cached estimate。此路徑不會發出 Google Routes API Transit request，因此依使用者澄清及正式 v30 行為直接回傳 cache 即符合目標；不解析 origin timezone、不呼叫 Places／Time Zone API，也不新增 region decision。先前將此路徑列為封鎖缺口並提議 guard 優先於 cache 的方案，已由使用者糾正，保留為 CORRECTED 歷史提案，不得再作為現行實作或驗收依據。
8. **Transit reservation 等待期間二次 cache hit 不執行 guard（符合封鎖目標，不是缺口）。** 初次 miss 後進入 reservation 等待 loop，若其他請求先完成並寫入 cache，現行 v30 在 `currentCache` 命中時直接回傳。此路徑不會發出 Google Routes API Transit request，因此照 v30 直接回傳 `currentCache`，保留原有 reservation cleanup／release；不解析 timezone、不新增 Places／Time Zone 查詢或 region decision。先前將此路徑列為封鎖缺口並提議在第二次 cache return 前執行 guard 的方案，已由使用者澄清修正，保留其歷史紀錄但不得作為現行實作或驗收依據。

**八項缺口定案／規劃追蹤表（唯一逐項完成檢查表）**

狀態定義：`DECIDED`＝範圍與方案已定案；`PLANNED`＝已有方向但仍缺關鍵設計決策；`EVIDENCE CONFIRMED`＝問題已由證據確認；`NOT IMPLEMENTED`＝尚未實作；`NOT VERIFIED`＝尚未驗收。不可把證據確認或計畫完成等同於設計定案／功能完成。

| # | 缺口 | 問題／來源確認 | 方案定案狀態 | 尚須寫入／核准的內容 | 完成驗收條件 |
|---:|---|---|---|---|---|
| 1 | 原始歷史決策來源 | `UNKNOWN`；已依使用者指示停止追查 | `DECIDED`：非阻塞歷史未知，不再列為前置 | 無；保留 UNKNOWN，不推測或重建原文 | README 與本表一致標示不再追查；未來僅具體衝突才重開 |
| 2 | 時區／地區判定來源 | production ACTIVE v30 已確認 origin Place ID → Places Details location → Google Time Zone API → IANA timezone → `Asia/Tokyo` helper | `DECIDED`：沿用現有 helper，不新增 country matcher；不自行改變封鎖時區集合 | 未授權擴大／修改 timezone 條件 | cache miss、cache hit 兩條路徑均用同一判定語意；Drive／Walk 不受影響；不新增國家系統 |
| 3 | 五種 Route caller 覆蓋 | 五種入口共用 `requestTravelEstimate()`，均進同一 Edge | `DECIDED`：以共用 Edge 作主要封鎖控制點，不建五套 caller guard | 前端錯誤結果呈現及所有入口傳遞／顯示契約須核對 | 五種 caller 均能收到並正確呈現同一 `service_region_restricted`；不混成 no-route／provider failure |
| 4 | 人工估算資料契約（CURRENT） | 已確認人工分鐘數不可冒充 Google `SavedTravelEstimate` 或寫入 provider cache；資料 owner 為來源卡片，依來源卡片既有 `travelModeToNext` 偏好跟隨，不以目的卡片 Place ID／相鄰路段變動作自動失效依據 | `DECIDED`（2026-12-08 欄位契約；2026-12-09 使用者確認跟隨來源卡片的生命週期） | `manualTravelDurationMinutes?: number`；正整數且 `Number.isSafeInteger()`；不設固定產品上限；欄位缺席／`undefined` 表示未設定或清除；欄位存在即代表人工來源。持續保留至使用者明確選擇不規劃／取消，或將交通方式改為駕駛 | 欄位／單位／來源／保留及清除條件已定案；非法值及舊資料相容驗證已隨 #5 完成 |
| 5 | 人工估算持久化／生命週期 | **Accepted 並已實作／驗證：** `manualTravelDurationMinutes` 加入來源卡片、正整數／SafeInteger UI 輸入驗證、`travelMode` merge/conflict group、來源 true→false／改 Drive／flight 清除；RecoveryError 單筆 Cloud-authoritative daily `daysData` restore、逐 Trip 隔離、避免合成空 snapshot 覆蓋畫面；保留 ADR-001 原有 managed Lease／heartbeat／Save RPC／CAS | `IMPLEMENTED／VERIFIED（V3.11.26 已正式發布）`；未新增每次保存 renew、八個 caller gate、handler tracker、DB schema／RPC | 已完成；其他功能、Weather、一般合法 Pending、DB schema／RPC 均未擴大 | TypeScript／sync verifier／workspace recovery lifecycle／ESLint／完整 build 與 postbuild PASS；Cloud row missing／invalid／query error 保留 local／Pending；不以合成空 snapshot 覆蓋可用畫面；人工欄位正整數／SafeInteger，沿用既有 `travelMode` merge/conflict；只在來源明確不規劃或改 Drive／flight 清除；ADR-001 離線只讀維持 |
| 6 | 日本受限 Transit 的人工分鐘與 Time Adjustment 整合 | **Accepted 並已實作／驗證：** 日本 `Asia/Tokyo` Google Routes API Transit 明確回傳 `service_region_restricted` 專用；其他可正常取得 Google Transit 的區域維持既有流程 | `IMPLEMENTED／VERIFIED（V3.11.26 已正式發布）`；新增輸入入口、manual segment、精確分鐘傳播、費用/API 抑制、跨日 blocker、Apply／取消沿用原流程；2026-12-10 核准移除排序後獨立 `order-preview` | 已完成；不擴大其他區域，不改正常 Google Transit API／費用／一般 Time Adjustment | 日本人工值輸入、一般 Time Adjustment 精確分鐘傳播、manual／Google segment 區分、費用/API 抑制、跨日 blocker、Apply／取消與既有流程驗證通過；排序保存不再提供 `order-preview`；其他正常區域不顯示／消費本案人工分鐘；不偽裝為 Google `SavedTravelEstimate` |
| 7 | Transit 初次 cache hit bypass | production v30 source-confirmed：初次 cache hit 直接 return，不發送 Provider request | `DECIDED`：照 v30 直接回傳 cache；不加 timezone／region lookup | 無；使用者已明確糾正先前 guard 提案，保留更正歷史 | 日本與非日本初次 cache hit 均直接回傳；Provider attempt=0；不呼叫 Places／Time Zone API；Drive／Walk 不變 |
| 8 | Transit reservation 期間二次 cache hit bypass | production v30 source-confirmed：`currentCache` hit 直接 return，不發送 Provider request | `DECIDED`：照 v30 直接回傳 `currentCache`，保留既有 cleanup／release | 無新增地區查詢；reservation 原有生命週期照 v30 | 二次 cache hit 直接回傳；Provider attempt=0；不呼叫 Places／Time Zone API；reservation 正確結束；Drive／Walk 不變 |

**目前總結：** 八項均已納入本表，#1–4、#7–8 的行為邊界維持原狀；#5 簡化方案及 #6 日本受限 Transit／Time Adjustment 契約均已 Accepted，並已完成本機實作與驗證。#6 僅適用日本 `Asia/Tokyo` Google Routes API Transit 明確回傳 `service_region_restricted` 的情境，其他可正常取得 Google Transit 規劃的區域完全維持既有流程。人工分鐘依來源卡片 `travelModeToNext` 保存，僅來源有效納入狀態 true→false 或明確改為 Drive／flight 時清除；不因目的卡片、Place ID、排序或時間變更自動清除。人工欄位沿用既有 `travelMode` merge／conflict group。#5 保留 ADR-001 managed Trip Lease、heartbeat、Cloud Save RPC server-side enforcement 及 CAS；不增加每次保存 renew 或 handler tracker。RecoveryError 使用基本 Cloud authoritative daily `daysData` restore、單 Trip 局部隔離及非空本機 snapshot 保護。#6 manual segment 不偽裝成 Google `SavedTravelEstimate`，跨日 blocker 在預覽階段生效。TypeScript、focused verifiers、workspace recovery lifecycle、ESLint、完整 `npm run build` 與 postbuild 均 PASS；V3.11.26 source／annotated tag 已推送，GitHub Pages workflow #135 成功，公開 metadata 與首頁、Service Worker、manifest、App／ItineraryPage chunks、CSS smoke 均 HTTP 200。正式 `travel-route` 維持 ACTIVE v30、`weather-forecast` 維持 ACTIVE v23；本版沒有 Edge Function source 變更，未重部署 Edge，亦無 DB migration／schema／正式資料／Secrets／Cron／Google quota 變更。

**規劃結論摘要**
- 五種 Route 產品 caller：交通方式視窗手動查詢 `travel-panel`；時間調整預覽缺少有效 estimate 時查詢 `time-adjustment`；複製卡片自動估算 `copy-cards-auto-route`；新增／修改卡片保存後重估 `card-save-auto-route`；刪除卡片後重估相鄰段 `card-delete-auto-route`。五者共用 `requestTravelEstimate()`，不需要五套不同封鎖設計；真正的覆蓋控制點是共用 Edge。
- **【HISTORICAL；#4→#5→#6 工作順序已完成】人工估算工作順序（依使用者 2026-12-08 確認）：** ① #4 欄位契約 `manualTravelDurationMinutes?: number`，正整數且 `Number.isSafeInteger()`，不設固定產品上限，`undefined` 表示未設定／清除；② #5 已完成 Pending／Cloud merge、來源卡片生命週期與 RecoveryError 單 Trip 隔離；③ #6 已完成日本受限 Transit 人工分鐘及 Time Adjustment Apply／取消整合。人工欄位沿用既有 `travelMode` merge group／衝突流程，不新增專屬群組或 UI；跨日限制在實際套用時驗證，不等同固定欄位數值上限。V3.11.26 已正式發布。
- **已糾正的第 7／8 項方案影響（僅保留歷史，不是待辦）：** 舊提案曾考慮將 timezone lookup／guard 前移至 cache read-return 前，會增加 Places Details／Time Zone API 查詢與延遲／配額消耗，且需要處理 reservation 競態。使用者澄清後此方案已廢止；不前移 guard、不為 cache hit 做 lookup、不變更 reservation 的既有 direct-return／cleanup 順序。`service_region_restricted` 仍須在真正 cache-miss 且準備發送 Transit Provider request 的共用 Edge 路徑維持獨立分類。
- 人工估算規劃可能涉及卡片型別／Trip 持久化、Pending／Cloud merge、rebase、相鄰路段失效、複製／刪除／排序／跨日移動、UI 顯示與 time-adjustment resolver；影響範圍比兩個 cache guard 修正廣，應分開定案與驗收，避免一次變更把 Route API 封鎖與人工欄位 schema 綁成單一不可回復變更。
- 歷史原始決策來源正式維持 UNKNOWN／不再追查；它不阻礙以上計畫。只有當未來遇到新證據與現行邊界直接衝突，才重新開啟定向查證。
- 本次只有文件及計畫紀錄；上述所有實作、測試、DB、Edge、Secrets、部署、Git 操作均未獲授權。

**2026-12-08 補充：直接讀取正式 Supabase travel-route 部署原始碼（唯讀）**
- 直接讀取 Supabase project `omnnmpcbcicpltkkobae` 的 `travel-route` 部署 metadata 及完整部署 bundle。現行 ACTIVE 版本為 **v30**（不是 v29），Function ID `1da63c50-50cf-4815-827a-c867de1f193d`，`verify_jwt=false`，bundle SHA-256 `490aca696d2da59924acf172fab4780e15b1f4d0abc5ab900a989b8686acd99f`。本輪未修改或部署任何正式資源。
- v30 的 `travel-route/routeTime.ts` 明確定義 `isGoogleRoutesTransitUnsupportedTimeZone(timeZone)`，條件為 `timeZone === "Asia/Tokyo"`；`index.ts` 在 Transit cache miss、reservation 取得後，透過 origin Place Details location → Google Time Zone API 取得 IANA timezone，再呼叫該 helper。
- v30 若判定 unsupported，會在 query-slot RPC 及 `requestRoute()` 之前回 HTTP 422、`resultKind: "service_region_restricted"`；回應文案允許繼續使用 Google Maps 查看完整路線。這證明正式 v30 確實具備日本 Transit API 封鎖及專用結果分類。Drive／Walk 不進入此 guard，Google Maps 外部 URL 不呼叫此 Edge。
- **正式 v30 的 cache-hit 行為（本段舊結論已 CORRECTED）：** 初次 route cache hit 及 reservation loop 的二次 cache hit 都在 timezone lookup 前直接回傳。依使用者澄清的封鎖目標（不向日本發送 Google Routes Transit API request），兩條 direct-return 路徑不發出 Provider request，故符合目標，不是正式部署覆蓋缺口；不得移動 guard 或增加 cache-hit 地區查詢。
- v30 診斷型別已包含 `service_region_restricted`；daytime fallback 已收斂為只對 `no_route`／`no_transit_segment` 執行。前述封鎖分支不執行 Provider attempt，也不申請 query slot。
- **歷史版本界線：** 本次以現行 ACTIVE v30 作為正式狀態依據。使用者已明確指示不再追回 v29；因此不對 v29 歷史內容作任何推定，也不將 v29 精確比對列為 M-02 下一步或阻塞。
- **本機 repository 現況（以 develop source 為準）：** `supabase/functions/travel-route/routeTime.ts` 尚無 `isGoogleRoutesTransitUnsupportedTimeZone`；`index.ts` 尚無 `service_region_restricted` branch；`diagnostics.ts` result kind 也尚未包含此 enum。故 develop current source 與 production v30 在 cache-miss 日本 Transit guard 上不一致，不能把 repository 盤點當作部署內容。此 source parity 差異不得延伸解讀為 cache-hit guard 缺口；兩層 cache hit 直接回傳是正式 v30 及 develop source 共同的正確行為。
- 本次修正前一節資料來源結論：正式 v30 已有 timezone-derived region guard，但它只存在於正式部署版本，未出現在目前本機 source；判定輸入為 origin 的 Google Time Zone API IANA timezone，並非 Places country/address component，也不是 Weather cache timezone。`Asia/Tokyo` 是既有單值條件，不新增國家對照系統。
- 原始使用者決策紀錄尚未定位；部署原始碼能證明功能存在，不能替代該決策的核准歷史來源。

**矩陣更新：正式 ACTIVE v30 現況（以已讀取的 production bundle 為準；已覆蓋五種產品 caller）**

五種產品入口均透過 `ItineraryPage.tsx` 的 `requestTravelEstimate()` 進入同一 `getRouteEstimate()`／`travel-route` Edge，因此每列 cache／guard 行為均適用以下五種情境：`travel-panel`、`time-adjustment`、`copy-cards-auto-route`、`card-save-auto-route`、`card-delete-auto-route`。

| 產品入口（共用同一 Edge 路徑） | Route mode | Cache／Edge 分支 | v30 region 判定／結果 | Google Routes Provider attempt | 封鎖覆蓋／其他結果 |
|---|---|---|---|---:|---|
| 五種 caller | Transit | 初次 route cache hit | guard 不執行；cached result 直接回傳 | 0 | **符合封鎖目標；無 Provider request，直接回傳 cache** |
| 五種 caller | Transit | 初次 miss，reservation 等待期間二次 cache hit | guard 不執行；`currentCache` 直接回傳 | 0 | **符合封鎖目標；無 Provider request，直接回傳 cache** |
| 五種 caller | Transit | cache miss，reservation success，timezone=`Asia/Tokyo` | guard 命中；HTTP 422、`service_region_restricted` | 0 | **已封鎖；發生於 query-slot claim／Provider dispatch 前** |
| 五種 caller | Transit | cache miss，reservation success，timezone 非 `Asia/Tokyo` | guard 不封鎖；進入 query-slot／Provider 流程 | Primary 1；僅 `no_route`／`no_transit_segment` 可再 fallback 1（最多 2） | 正常處理；fallback 不因一般 provider／network error 啟動 |
| 五種 caller | Transit | cache miss，timezone lookup 無法取得 | 沒有足夠 timezone 輸入，回 `timezone_unavailable`／HTTP 502 | 0 | **不是 region block，也不是 no-route** |
| 五種 caller | Transit | cache miss，timezone 非封鎖區，query-slot denied | region guard 已執行且未封鎖；回 HTTP 429 | 0 | query quota／slot 阻擋，非 region block |
| 五種 caller | Transit | cache miss，reservation 等待逾時 | reservation timeout 分支先結束 | 0 | HTTP 409；未到 timezone guard／Provider |
| 五種 caller | Transit | cache miss，origin timezone=`Asia/Tokyo` | 先執行 region guard | 0 | 因順序在 query-slot 之前，不會 claim query slot |
| 任一產品呼叫 | Drive／Walk | cache hit | Transit region guard 不套用 | 0 | **允許；回傳 cache** |
| 任一產品呼叫 | Drive／Walk | cache miss + reservation success | Transit region guard不套用 | 1 | **允許；正常呼叫 Routes API** |
| `handleRouteBrowse()` 外部 Google Maps URL | Transit | 不進 `travel-route` Edge | 不適用 | Google Routes API attempt 0 | **允許使用者直接開啟 Google Maps 網頁規劃／預覽** |
| `handleRouteBrowse()` 外部 Google Maps URL | Driving／Walking | 不進 `travel-route` Edge | 不適用 | Google Routes API attempt 0 | **允許** |

**2026-12-08 — 第 7／8 項封鎖目標與最小流程修正（DESIGN REVISED；未核准程式實作）**

**使用者澄清的封鎖目標**
- 封鎖目標是：**不向日本發出 Google Routes API 的 Transit route request**。不是禁止日本使用者取得任何既有快取路線，也不是停用 Transit UI／Google Maps 網頁規劃。
- 因此，日本 Transit 舊快取命中仍可回傳；快取命中沒有發出 Google Routes API request，符合本次封鎖目標。不得再要求在快取回傳前執行地區判斷。
- 初次 cache lookup 與 reservation wait loop 的第二次 cache lookup 均為既有快取讀取；這兩次讀取本身不是 Google Routes API request，也不為本次封鎖增加 Provider 成本。保留現行兩次快取查詢及命中直接回傳順序。
- 只有快取未命中、流程確實準備進入 Transit Provider request 時，才使用既有 timezone-derived guard 判斷是否可發出 Google Routes API request。

**EDGE v30 唯一參考基準（必要時才可提出差異，不得自行重寫）**
- 正式 Supabase `travel-route` ACTIVE v30，Function ID `1da63c50-50cf-4815-827a-c867de1f193d`，bundle SHA-256 `490aca696d2da59924acf172fab4780e15b1f4d0abc5ab900a989b8686acd99f`，是本次快取讀取位置、兩層 cache lookup 順序及 Transit 封鎖方式的權威參考。
- v30 的第一層 cache lookup：`route_estimate_cache` 讀取後，命中即直接回傳，不先做 timezone resolution。
- v30 的第二層 cache lookup：reservation wait loop 內讀取 `currentCache`，命中即依現有 return／cleanup 路徑處理，不先做 timezone resolution。
- v30 的日本 Transit 攔截方式：只有初次及等待期間再次 cache lookup 均 miss、reservation acquired 後，才執行 `resolvePlaceTimeZone(origin.placeId)`，接著呼叫 `isGoogleRoutesTransitUnsupportedTimeZone(routeTimeZone)`；若命中 `Asia/Tokyo`，在 `tc_claim_route_query_slot` 與 `requestRoute()` 前回 HTTP 422 `service_region_restricted`，Provider attempt=0。
- v30 的 resolver 方式是 origin Place ID → Google Places Details `location` → Google Time Zone API `timeZoneId`。此既有兩段查詢僅發生在 cache miss 後、reservation acquired 的 Transit 路徑；不應移至 cache lookup 前，也不得在非日本 cache-miss 路徑另行重複查詢。
- 本次後續檢視、設計、測試預期與必要文件說明都以 v30 的實際分支位置及方式為準。除非發現明確必要差異且取得使用者授權，禁止額外新增、移動、重構或變更程式碼；禁止為了覆蓋 cache hit 而增加地區查詢。

**最小控制流程（對照 EDGE v30；不要求程式碼改動）**
1. Drive／Walk：完全維持 v30 現有 cache hit／miss 及 Provider 流程，不執行日本 Transit guard。
2. Transit 初次 cache hit：照 v30 直接回傳 cache；不呼叫 Places Details／Time Zone API，不執行 region decision。
3. Transit 初次 miss、reservation wait 中二次 cache hit：照 v30 直接回傳 `currentCache`；不新增地區查詢，不改變既有 reservation owner／release 行為。
4. Transit 兩次 cache lookup 均未命中，且已取得 reservation：照 v30 沿用 `resolvePlaceTimeZone()` → `isGoogleRoutesTransitUnsupportedTimeZone()` 判斷，不增加第二次 lookup。
5. timezone 判定為 `Asia/Tokyo`：照 v30 在 query-slot claim 與 Google Routes Provider dispatch 前回既有 HTTP 422 `service_region_restricted`；Provider attempt=0，不發出 Transit Routes API request。
6. timezone 非封鎖區：照 v30 沿用既有 query-slot、Provider、fallback 流程，正常發出 Transit Routes API request；不得因本次封鎖修正增加任何 Places／Time Zone API 查詢。
7. timezone 無法取得：照 v30 沿用既有 `timezone_unavailable`／錯誤分類，不得改稱 `service_region_restricted` 或 `no_route`。
8. Google Maps 網頁 Transit 規劃／預覽、Drive／Walk、Places autocomplete、照片服務皆維持可用。

**API 成本及呼叫順序**
- Transit cache miss 的正常非日本路徑，v30 已在 Provider 前呼叫 Places Details 與 Google Time Zone API；沿用既有一次判斷，不增加 API 次數。
- Transit cache hit（包含初次 hit 與 reservation wait 中二次 hit）不呼叫 Places／Time Zone API；直接回傳既有快取。非日本 cache hit 不增加外部 API 費用或延遲。
- 本次封鎖不新增 cache 層、不新增地點分類資料庫、不新增 country matcher、不新增前端 caller guard、不新增跨請求或持久化地區快取。
- 未經明確核准，不新增、移動、重構或變更程式碼；如有發現 v30 以外的差異，先以證據說明必要性與影響，再等待授權。

**最小回歸矩陣／驗收**
| Case | 條件 | 預期結果 | Google Routes Provider |
|---|---|---|---:|
| A | Transit 初次 cache hit；日本來源 | 回傳既有 cached estimate；無 region lookup | 0 |
| B | Transit 初次 cache hit；非日本來源 | 回傳既有 cached estimate；無 region lookup | 0 |
| C | Transit 初次 miss；reservation wait 中二次 cache hit | 回傳既有 `currentCache`；保留既有 cleanup／release | 0 |
| D | Transit 兩次 cache miss；timezone `Asia/Tokyo` | 422 `service_region_restricted`；query-slot 前攔截 | 0 |
| E | Transit 兩次 cache miss；timezone 非封鎖區 | 沿用現有查詢流程；不得新增 Places／Time Zone lookup | 原規則（最多 2） |
| F | Transit 兩次 cache miss；timezone lookup failure | 沿用既有 `timezone_unavailable` | 0 |
| G | Drive／Walk cache hit／miss | 完全維持現有結果及呼叫次數 | 原行為 |
| H | 使用者直接開啟 Google Maps Transit 網頁規劃 | 維持可用，不進入 `travel-route` Edge | 0 |

五種產品 caller（`travel-panel`、`time-adjustment`、`copy-cards-auto-route`、`card-save-auto-route`、`card-delete-auto-route`）仍共用同一 Edge。需確認五種入口在 cache miss 且日本 Transit 時均收到既有 `service_region_restricted`，不混成 no-route／provider failure；不新增 caller-specific guard。

**唯讀比對結果與技術範圍**
- 本機 `supabase/functions/travel-route/index.ts` 與正式 ACTIVE v30 的兩次 cache lookup 順序一致：初次 cache hit 直接 return；初次 miss 後 reservation wait loop 再查 `currentCache`，命中也直接 return。兩條命中路徑均未執行時區查詢，也未呼叫 Google Routes Provider，符合本次封鎖目標。**本段前述的 cache-hit 不執行 region guard 並非缺陷；不得以缺少 cache-hit guard 作為 source parity 待辦。**
- 本機 cache miss 後已存在 `resolvePlaceTimeZone()`（origin Place ID → Places Details `location` → Google Time Zone API `timeZoneId`），但本機 `routeTime.ts` 未包含正式 v30 的 `isGoogleRoutesTransitUnsupportedTimeZone()`；本機 `index.ts` 在 timezone lookup 後直接進入 `tc_claim_route_query_slot`，沒有 `service_region_restricted` 分支。正式 ACTIVE v30 則有該 helper 及 query-slot／Provider 前 HTTP 422 guard。
- 因此，正式 v30 的行為已符合目標；repository `develop` source 並未完整帶有該正式 guard。這是目前唯一確認的本機／正式差異。依使用者指示，不自行補寫或改動程式碼；除非確認確有必要並取得明確授權，後續不得新增、移動、重構或變更任何程式碼。
- 不變更既有封鎖條件（正式 v30 helper 僅判斷 `Asia/Tokyo`），不處理人工估算 #4–6、其他 Edge、歷史 v29 或全站 cache 設計。
- **待補齊缺口（source parity；未授權實作）：** `develop` 本機 `travel-route` 尚缺正式 EDGE v30 已驗證的 `isGoogleRoutesTransitUnsupportedTimeZone()` helper，以及在 `resolvePlaceTimeZone()` 成功後、`tc_claim_route_query_slot` 前回 HTTP 422 `service_region_restricted` 的 guard 分支。此缺口必須持續追蹤，不得因正式 v30 已正常運作而結案或遺漏；但本階段只做文件評估，不修改程式碼。

**決策／授權狀態**
- 使用者已明確澄清封鎖目標及可接受的 cache 語意；本節依該目標修正先前 cache-hit guard 提案。
- 使用者另明確要求：快取讀取位置／順序及 API 攔截位置／方式，均參照正式 EDGE v30；除非有必要且獲得明確授權，不得額外新增、移動、重構或變更程式碼。
- 本次僅允許唯讀比對及既有 M-02 文件／索引維護；未授權程式／測試修改、正式 DB／Edge／Secrets 操作、部署或 Git commit／push。

**下一步與目前結論**
- 唯讀比對已完成：兩層 cache-hit 路徑與正式 v30 一致；正式 v30 的 cache-miss 日本 Transit guard 亦已核實。develop 本機 source 缺少正式 v30 的 helper／422 guard，已列為明確待補齊的 source parity 缺口，不可結案或漏追。
- 正式 ACTIVE v30 已達成本次封鎖目標；無需為 cache hit 增加地區查詢，也無需改動正式 Edge。repository develop 與 production v30 的差異仍待解決，不能以「正式環境已符合」取代 repository 缺口收斂。
- **目前唯一下一步：** #5 依已核准的 clear marker 保留及非法值處置原則，繼續收斂尚未核准的 merge group／conflict policy、路段失效條件及 marker metadata 形狀；來源時間單獨變更且路段身分不變時保留人工分鐘數亦已核准。不得重複開啟 #4 已定案內容，也不得提前進入 #6。
- **#5 — IN PROGRESS（首輪唯讀調查完成；部分契約已核准）：** 已確認現有 merge、copy、destination invalidation 均不處理新欄位；一般 Pending revision／Trip CAS 不足以單獨表示跨裝置明確清除意圖。使用者已核准 clear marker 長期保留至同一路段明確新設定取代，以及非法欄位保留原始 Pending 並停止該 Trip 同步、不寫入 Cloud；merge／衝突／路段失效與 marker 精確表示方式仍待定案，尚未實作或驗證人工欄位。
- **#6 — BLOCKED BY #5：** 等 #5 持久化／失效規則收斂後，再定義一般交通方式保存及 time-adjustment 暫存、Apply、取消與 UI 返回行為；跨日檢查須在實際套用人工分鐘數時阻止跨日結果。
- **嚴格順序：** #4 已定案，依序推進 #5；#5 未完成不得進入 #6。任何會實質推進後續項目設計／驗證的獨立探索，不得繞過此依賴順序。develop 的 cache-miss 日本 Transit guard source parity 差異另列追蹤，不與人工估算 #4–6 混在一起。
- 人工估算 #4 已 DECIDED；#5 IN PROGRESS（clear marker 保留及非法值處置已部分核准，其餘契約待定）；#6 BLOCKED BY #5，與日本 Transit source parity 工作分開處理。
- 本輪僅唯讀檢查、既有測試及文件紀錄；沒有修改程式／測試、DB、Edge、Secrets，沒有部署、commit 或 push。M-02 維持 IN PROGRESS。

**2026-12-08 — #5 Pending／Cloud merge、失效與競態首輪驗證（READ-ONLY；方案仍 Proposed）**

**範圍與現況**
- 依已核准 #4 欄位契約調查 `manualTravelDurationMinutes?: number` 在本機卡片、Pending、三方 merge、Cloud JSONB、衝突選擇、路段失效、CAS／revision 與跨裝置同步的實際行為。
- `src` 目前尚無 `manualTravelDurationMinutes` 實作；本輪不新增程式／測試，不操作正式或本機 DB，不修改 Edge／Secrets，不部署，不 commit／push。

**已確認事實**
- `src/services/itinerarySync.ts:129–187` 的 `CARD_FIELD_GROUPS` 只分組 `travelModeToNext`／`includeInTravelCalculation` 及 Google `travelToNext`；`mergeCardFields()` 只複製這些已列欄位。未列入群組的人工欄位不會參與三方 merge，也不會進入欄位衝突集合。
- 使用當前 repository 原始 merge function 執行唯讀 one-off probe：local 新增人工值 45、base／cloud 無值，merge 結果遺失該值；base／cloud 為 45、local 清除，merge 結果仍保留 45；cloud 單方面新增 45、base／local 無值，merge 結果亦不保留該值。輸出分別為 `localAdd merged undefined`、`localClear merged 45`、`cloudAdd merged undefined`。這是欄位未加入 merge group 的直接證據。
- `src/services/itinerarySync.ts:465–495,694–742`：最終相鄰交通節點驗證只檢查／刪除 `travelToNext`；`applyItineraryResolutionChoices()` 只依 `CARD_FIELD_GROUPS` 套用欄位選擇。人工欄位未納入有效性清理或衝突欄位選擇。
- `src/utils/itineraryOrder.ts:40–94,124–152`：目的地改變／排除交通節點時，`withoutStaleTravelEstimate()` 只刪除 `travelToNext`；`createItineraryCopy()` 以 spread 複製原卡片，只刪除 `travelModeToNext`／`travelToNext`。唯讀 probe 已確認：複製卡片會帶走人工分鐘 45；下一有效目的地改變後，原來源卡片的人工分鐘 45 仍保留。
- `src/components/ItineraryPage.tsx:2604–2620,2998–3024,3330–3405`：確認 Place、編輯地點文字、航班切換／保存、排除交通計算等入口目前只清除 Google estimate／mode，未有人工欄位清除邏輯。刪除卡片後會重建新相鄰 Route segment 並呼叫 Google estimate；人工值不能自動轉移到新路段。
- `src/storage/itinerarySyncStorage.ts:61–110`：Pending 的 `baseDaysData`／`pendingDaysData` 保存完整卡片陣列，但 `isDaysData()` 只檢查外層 object-of-arrays，未逐卡驗證人工分鐘數；`writeItinerarySyncState()` 以 JSON 序列化整份 Pending。
- `src/services/tripCloudService.ts:39–55,190–229`：Cloud content serialization／deserialization 以通用 spread 保留 `daysData` 內欄位；`isTripContent()` 只檢查日資料陣列形狀。現有 RPC `tc_save_itinerary_days`（migration `20261120120000_adr001_stage1_trip_itinerary_edit_enforcement.sql:237–320`）以 JSONB 整份更新 `content.daysData`，所以人工欄位本身不需要新增資料表或欄位；但若需跨裝置保存刪除 tombstone，仍須選擇其 JSONB 表示方式。
- `src/services/itinerarySync.ts:503–612` 與 `src/hooks/useTripWorkspace.ts:1612–1622,1692–1737,1787–1920`：既有三方 merge 以 base/local/cloud snapshots 判斷變更；Pending 使用 UUID revision，autosync／save 有 stale revision 檢查，Cloud save 使用 Trip-level numeric CAS version，成功後再核對 Pending revision。這些機制保護已表達於 snapshot 的變更，但沒有獨立記錄「base 原本沒有人工值、後來新增又清除」的欄位刪除意圖。
- **跨裝置防復活風險（INFERENCE，尚未真實雙裝置重現）：** 若裝置 A 在 Cloud baseline 尚無人工值時先新增再清除，Pending 的 base 與 desired 最後都沒有該欄位；裝置 B 的舊 Pending 仍可能把該值寫入 Cloud。A 後續 merge 時，沒有 clear marker 可辨識這是使用者明確清除而非本機未修改；反向順序下，B 的舊 Pending 也可能在 Cloud 已清除後重新提出舊值。Trip-level CAS 只阻止舊版本直接覆寫，不會單獨表達欄位刪除語意。這是需以專項 regression 驗證的風險，不宣稱已在真實 Cloud race 重現。
- **Workspace recovery／CAS readback 競態（DEFENSIVE RISK；未證實可達復現）：** workspace recovery 在 Cloud await 前擷取 `storedRecords`，之後才進行 Pending reconcile；CAS conflict readback 亦有以先前 `reconciledState` 進行後續 reconcile 的路徑。現有 Pending revision guard 與 write coordinator 測試通過，但尚無人工欄位 clear-vs-stale-cache／跨 Tab 的動態案例；不得把候選防禦缺口寫成已確認資料復活。

**既有驗證（本輪實際執行；均 PASS）**
- `npm run verify:v31012-itinerary-sync`。
- `scripts/verify-itinerary-order.mjs`、`scripts/verify-itinerary-travel.mjs`。
- `scripts/test-p0-pending-autosync-idempotency.mjs`。
- `scripts/test-itinerary-pending-revision-guards.mjs`、`scripts/test-itinerary-trip-write-coordinator.mjs`、`scripts/test-trip-workspace-recovery-lifecycle.mjs`。
- 以上是現有一般同步／排序／revision／coordinator regression；它們沒有人工欄位測試，不能視為 #5 驗收 PASS。執行主機為 `TPEPC-TM7503-01`，Node `22.23.2`、npm `10.9.8`。

**#5 Proposed 契約（尚未核准，不構成實作授權）**
1. 將人工分鐘欄位納入 `travelMode` merge group（與 `travelModeToNext`／`includeInTravelCalculation` 同組），但仍與 Google `travelToNext` 分離。理由：人工分鐘只適用於既定 Transit 封鎖範圍；模式或交通計算資格變更時，人工值不能獨立保留成不相容路段資料。
2. 同欄位兩端修改不同值時進入既有 field conflict，交由使用者選 local／cloud；不得靜默覆蓋。使用者選定後仍須跑最終路段有效性檢查。
3. 人工值只屬來源卡片到「同一行程日下一個有效交通節點」的路段。來源 Place／目的 Place 或 next-node 身分改變、模式離開 Transit、來源被排除交通計算、轉為航班、跨日移動，或排序／插入／刪除導致下一有效節點改變時，清除人工值；只在實際形成新路段時清除，不把舊值轉移到新路段。**單獨修改來源卡片的抵達／出發時間，若 Place、交通模式及下一有效交通節點均未改變，保留人工分鐘數，不觸發失效。** 複製卡片一律不複製人工值。
4. 最終 rebase 後，人工值須獨立驗證：欄位存在時必須是正整數且 `Number.isSafeInteger()`；來源與目的地須為有效、不同的確認地點，來源仍納入交通計算、模式仍符合 Transit，且路段仍在同一行程日。無效欄位不得因 Google estimate 缺席而略過檢查。
5. 為防止跨裝置舊 Pending 復活，需在 #4 欄位之外保存可跨裝置讀寫的 clear tombstone／等效刪除意圖（例如卡片路段層級的同步 metadata）；`manualTravelDurationMinutes` 本身仍以欄位缺席／`undefined` 表示清除，不使用 `null`。tombstone 必須保留到 Cloud 已確認清除，且舊裝置讀回時能辨識該清除；若 Cloud 與本機同時有不同意圖，走既有 conflict 流程。具體 metadata 形狀及清除時機待定。
6. legacy 卡片沒有此欄位時視為合法；欄位存在但不符合 #4 數值契約時，實作階段需定義安全處置，不得因單一卡片欄位異常而靜默丟棄整份 Pending。

**尚待確認**
- **已核准（使用者 2026-12-08 確認）：** 來源卡片只修改抵達／出發時間，且 Place、交通模式及下一有效交通節點均未改變時，保留人工分鐘數；不因時間單獨變更而清除。
- clear tombstone 的確切 JSONB metadata 形狀、衝突顯示及 readback 清除時機，仍待 #5 契約定案；本輪只提出必要能力，不指定欄位名稱或擅自修改 #4。

**本輪結論**
- #5 的 merge、copy、路段失效及逐卡驗證缺口均有現行程式直接證據；現有一般 regression 通過，但不覆蓋人工欄位。
- 跨裝置 clear tombstone 是基於三方 merge 資訊不足提出的必要候選方案，尚未真實雙裝置重現，亦未獲核准。
- #5 維持 IN PROGRESS；#6 繼續 BLOCKED BY #5。未修改程式／測試、未操作 DB／Edge／Secrets、未部署、未 commit／push。

**2026-12-08 — #5 clear tombstone 與非法 legacy 值處置收斂（READ-ONLY；兩項已核准，其餘仍 PROPOSED）**

**新增確認事實**
- `src/services/tripCloudService.ts:39–55,131–150,190–229`：Cloud Trip `content` 以 spread 保留未知的內容／卡片欄位；`isTripContent()` 只驗證 `content.days` 對應的 day arrays，允許 `daysData` 內存在非日期 metadata key。Cloud RPC 更新的是 `content.daysData` JSONB 整體內容。`src/utils/itineraryTravel.ts:259–299` 與 `src/utils/itineraryCoverPhoto.ts:42–63` 在改寫卡片時使用 spread 並保留其他卡片欄位，未見會剝除新增同步 metadata 的白名單投影。故 route sync metadata 可由既有 JSONB 持久化，不必新增資料表或 migration；但 Pending 的 `baseDaysData`／`pendingDaysData` 型別與 `isDaysData()` 只接受 day arrays，metadata 若要參與 Pending 三方 merge，應隨卡片 snapshot 一起保存，而不是只放在 `daysData` 額外 key。
- 現有 Pending revision 是單一裝置本機 UUID，Trip CAS version 是 Cloud Trip 層級版本；目前沒有裝置註冊／逐裝置 ACK／已讀水位。因而「任一裝置讀回 Cloud 已清除」不能證明其他離線裝置的舊 Pending 已消失，也不能作為 tombstone 的安全回收條件。
- `mergeCardFields()` 的三方語意可直接解釋防復活風險：base 與 local 都沒有欄位時，local 被判定為未修改；若 Cloud 新增了明確清除狀態以外的普通欄位值，會由 Cloud 採用；反之，當 Cloud 有明確 clear marker 而舊 local Pending 仍有值，兩端相對 base 都有變更，必須形成可辨識的衝突，而不能只看 `manualTravelDurationMinutes` 欄位缺席。

**最小候選設計（第 3 項 marker 保留政策及第 4 項非法值處置已核准；其餘仍 Proposed）**
1. 將 clear intent 作為來源卡片的同步 metadata，與該卡片的人工路段值一起進入 base／local／cloud snapshot；不另建 DB table／migration。metadata 必須綁定完整路段身分：行程日 `dayKey`、來源卡片 ID、下一個有效目的卡片 ID。僅用來源卡片 ID 不足，因同一來源卡片的下一有效目的地可能改變。
2. 同一路段的人工值與 clear intent 視為同一個邏輯欄位狀態：未設定、明確設定分鐘數、明確清除。local／cloud 對同一路段同時做出不同變更時進入既有 field conflict；衝突欄位顯示人工交通時間，選 Cloud 必須保留 clear intent，選 Local 則代表使用者明確重新設定／恢復該路段值。最終路段有效性檢查仍優先於衝突選擇結果。
3. **Marker 回收（已核准，2026-12-08）：** 現有架構沒有逐裝置 ACK，不能在一次 Cloud save 或單一裝置 readback 後刪除 tombstone。同一路段的 clear marker 持續保留；只有該路段後續有明確的新人工設定時，才以較新的設定狀態取代該路段 clear。路段身分改變時，舊 marker 不套用到新路段；舊路段 marker 不做自動 GC。此方案可能累積少量歷史路段 metadata，使用者已核准接受；若未來要求有限期自動回收，必須另定逐裝置 ACK／watermark 機制，不能假設目前已有。
4. **非法值處置（已核准，2026-12-08）：** 人工欄位驗證分三類：欄位缺席是合法 legacy；欄位存在且為正整數／`Number.isSafeInteger()` 才合法；欄位存在但值為 `null`、0、負數、小數、字串或不安全整數均非法，不得 coercion。最小安全處置是保留原始 Pending JSON、不自動覆寫、不將錯誤值寫入 Cloud，回報明確可恢復的欄位驗證錯誤，並暫停該 Trip 的同步直到資料修正；不得因單一非法欄位而靜默刪除整份 Pending。其他 Trip 的同步不受影響。若要允許同一 Pending 內其他卡片繼續同步，則需額外設計 per-card quarantine／修復 UI，這不是現有 recoveryError 可直接提供的能力，先不擴張。
5. 驗收至少需要合成三方案例：Cloud clear marker 對舊 local value 必須產生 conflict；使用者選 Cloud 後舊值不得復活；選 Local 後視為明確新設定；marker 不因單一裝置 readback 消失；同一路段後續新設定可取代 marker；day／source／destination 任一身分改變時舊 marker 不得套用新路段。另需驗證非法欄位不會觸發整份 Pending 靜默遺失或 Cloud 寫入。

**目前判斷與未定案事項**
- `content.daysData` 的 JSONB 與既有整體 CAS 足以保存卡片級 metadata；無須先引入新表或 migration。這是現有資料通道能力的確認，不等於 metadata 欄位形狀已核准。
- 以「來源卡片 ID＋目的卡片 ID＋dayKey」作為路段識別及 clear marker 的精確 metadata 形狀，仍是本輪提出的候選政策，尚未獲使用者核准。**marker 長期保留至同一路段明確新人工設定才取代，以及非法欄位保留原始 Pending、停止該 Trip 同步且不寫入 Cloud，已由使用者於 2026-12-08 明確核准。**
- 若要求有限期限自動刪除 marker，現有系統缺少可證明所有離線裝置均已讀取的 ACK／watermark；在未增加該能力前，無法保證清除後不被舊 Pending 復活。
- 2026-12-08 使用者核准上述兩項政策後，本輪僅更新既有 M-02 契約紀錄及決策索引；未修改程式／測試、未操作 DB／Edge／Secrets、未部署、未 commit／push。#5 仍 IN PROGRESS；#6 仍 BLOCKED BY #5。

**使用者核准紀錄（2026-12-08）**
- **A｜跨裝置清除防復活：** 同一路段的 clear marker 不因單次 Cloud save 或單一裝置讀回就刪除；持續保留，直到該路段後續有明確的新人工設定才由新設定取代。目的在防止其他裝置仍持有的舊 Pending 將已刪除分鐘數重新同步。現有架構沒有逐裝置 ACK／watermark，因此不承諾自動回收舊路段 marker；精確 metadata 形狀與路段識別仍待定案。
- **B｜非法人工分鐘值處置：** 欄位存在但不是正整數／`Number.isSafeInteger()` 時，保留原始 Pending 與行程資料、不自動轉型或覆寫、不寫入 Cloud；明確回報可修正的資料錯誤，暫停該 Trip 的同步直到修正。不得因單一欄位錯誤而丟棄整份行程；其他 Trip 的同步不受影響。
- 本次核准只涵蓋 A、B；未核准 merge group／conflict policy、完整路段失效規則及 marker 精確 metadata schema。故 #5 持續 IN PROGRESS，未授權程式／測試實作；#6 仍 BLOCKED BY #5。

**2026-12-09 — #5 merge 群組與路段識別再檢查（READ-ONLY；歷史提案，部分已由後續決策取代）**

**新增程式證據**
- `src/services/itinerarySync.ts:129–183`：`mergeCardFields()` 以 `CARD_FIELD_GROUPS` 作為整組欄位的三方比較單位；同一 group 任一欄位在 local／cloud 各自變更且結果不同，就產生整組 conflict，並先以 local 欄位值組成暫存結果。故將人工分鐘數直接併入既有 `travelMode` group，會讓「一端改交通模式、另一端改人工分鐘數」產生整組衝突，衝突選擇還可能一併覆蓋交通模式／納入交通計算設定。
- `src/components/ItineraryPage.tsx:183–225,308–366`：欄位衝突 UI 以 group key 對應顯示名稱與本機／雲端選擇；新增獨立人工欄位 group 時，須同步新增專屬顯示名稱，才能讓使用者只選人工交通時間的版本。
- `src/utils/itineraryOrder.ts:47–94`：現有路段失效只比較來源卡片 ID 對應的下一有效目的卡片 ID，並處理來源被排除；不比較來源／目的地的 `place.placeId`。因此同一張卡片 ID 不變、但地圖確認地點被換掉時，現有 helper 不會清除舊路段資料。另 `reorderItineraryItems()`／`invalidateChangedTravelDestinations()` 目前沒有 `dayKey` 參數；若 marker 識別包含行程日，需由已知呼叫端傳入 dayKey，或在具備完整 daysData 的保存／rebase 層統一驗證，不能在不知道日期的 helper 內猜測。
- `src/components/ItineraryPage.tsx:2998–3025`：航班轉換目前只刪除 `travelToNext` 與 `travelModeToNext`；人工欄位若存在，也必須隨航班轉換失效。一般編輯及排序／刪除流程都會呼叫 `invalidateChangedTravelDestinations()`，可作為集中處理路段身分變更的入口；最終 rebase／衝突選擇後仍須再驗證一次。
- `src/utils/itineraryTravel.ts:36–70,138–203`：交通節點資格由 `isIncludedInTravelCalculation()` 決定；`getPreferredTravelMode()` 依來源卡片偏好／Google estimate 推斷，預設 Drive；Google estimate 驗證另外檢查確認 Place ID、兩端不同、航班排除及 Transit 出發時間基準。人工值不會有 Google estimate 的 expiry／departureTimeBasis，必須獨立驗證，且只有 Transit 才適用。

**歷史提案及後續核准／修正狀態（原提案保留供追溯）**
1. **SUPERSEDED（2026-12-09 使用者後續修正）：** 本段當時提出將 `manualTravelDurationMinutes` 設為獨立人工交通時間 group，並搭配專屬 field conflict。使用者後續明確修正為沿用既有 `travelMode` merge group／衝突流程，不新增專屬衝突群組、UI 或另一套衝突判斷；此處保留原提案與當時理由作歷史，不再作現行設計依據。現行決策見本文件後段「2026-12-09 使用者修正：編輯鎖與同步衝突設計簡化」。
2. 交通模式、來源納入資格、航班狀態、行程日或路段端點變更時，最終路段驗證優先：人工分鐘數失效，並為舊路段識別留下 clear marker；衝突 Apply 後必須再跑同一驗證。為防止離線裝置持有的舊值在路段條件日後恢復時重新變有效，**即使目前裝置看不到人工分鐘數，也要在這類自動失效轉換時建立舊路段 clear marker**。例如先把交通方式從大眾運輸改成開車、之後又改回大眾運輸；沒有 marker 時，另一台尚未同步的舊裝置可能把先前分鐘數重新帶回。此規則及可能增加長期 route metadata 的成本，已由使用者於 2026-12-09 明確核准；精確 metadata 形狀與完整路段失效規則仍待定案。
3. **CORRECTED：** 原先只用 `dayKey＋sourceCardId＋destinationCardId` 作為路段識別並不足夠。同一來源／目的卡片 ID 可能在編輯時換掉已確認的地圖地點；若 marker 不含端點 Place ID，舊路段的清除紀錄可能錯誤套用到新地點。候選路段識別修正為 `dayKey＋sourceCardId＋destinationCardId＋originPlaceId＋destinationPlaceId`。時間不納入路段識別；使用者已核准來源卡片單獨改時間、路段身分不變時保留人工分鐘數。交通模式／納入資格／航班狀態是人工值的適用條件，不作為 marker 路段身分；離開 Transit 時清除人工值並保留原路段 marker，日後切回 Transit 也不恢復舊分鐘數，只有重新明確輸入才取代 marker。
4. 路段身分變更時，舊 marker 留在舊路段識別上，不轉移到新路段；同一張卡片複製成新 ID 時，不複製人工分鐘數或舊 marker。插入／刪除／排序導致下一有效目的卡片改變時，清除來源人工分鐘數並保留舊路段 marker。Place ID 改變即使卡片 ID 不變，也視為新路段。**來源卡片抵達／出發時間單獨修改且路段身分不變時保留人工分鐘數，這點已獲使用者核准；目的卡片時間單獨修改是否同樣保留，仍是 Proposed，建議不使路段失效。**
5. 地區適用範圍沿用已核准 #4：人工時間只用於既定封鎖範圍的 Transit，不擴大到 Drive／Walk 或非封鎖區。#5 的持久化／merge 驗證只核對已存人工值所屬的 Transit 路段及端點身分，不新增 Places／Time Zone 查詢或另一套地區判定；是否及如何在 UI 只於 `service_region_restricted` 情境提供人工輸入，屬 #6 使用流程範圍。

**2026-12-09 — 正式部署交通工具入口核對（CORRECTED：取代僅依 develop V3.11.23 得出的舊結論）**
- 前一輪本機 checkout／dist 為 `f0b0417`／V3.11.23（dist build 2026-12-05），不能代表正式部署。正式 GitHub Pages 即時 metadata 為 V3.11.25（2026-12-07），實際載入 `ItineraryPage-DgbBFo1t.js`；live DOM／React handler 顯示車輛圖示是獨立 `選擇交通工具` 按鈕，`title=更換交通工具`，handler 導向 `openTravelPanelFromCard()`；Google Maps 是相鄰的另一個按鈕，才呼叫 `handleRouteBrowse()`。
- V3.11.25 source commit `8e6e8a33d5233b052a39450ec05e2a8342438a30` 的 `ItineraryPage.tsx` 約 4475–4490 行確認交通入口依編輯權限開放，不要求先進入管理模式；`openTravelPanelFromCard()` 會沿用同一 Trip 已持有 managed Lease，否則先 claim，成功才開面板。Pages artifact `d06519b045fbbae3ffa634bf328f2eec86bcf24a`、workflow #134／run `47826770826` 均成功。結論：使用者描述與正式部署一致；差異源於本機 repository／dist 落後，不是使用者記錯，也無證據顯示正式 PWA cache 是原因。

**2026-12-09 使用者修正：編輯鎖與同步衝突設計簡化（DECIDED SCOPE；未授權程式實作）**

- **使用者核准：** 將每日卡片上的「修改交通方式」入口之交通工具選擇／變更及估算保存，納入既有 Trip Lease 協調；不建立交通工具專用鎖或第三套編輯鎖。
- **入口差異追查（2026-12-09；原判讀已 CORRECTED）：** 前一輪只讀本機 `develop` 快照 `f0b0417`（本機 `dist` metadata 為 V3.11.23、建置時間 2026-12-05），該舊版把車輛圖示放在 Google Maps 按鈕內，另以受 `isManageMode` 限制的「修改交通方式」按鈕開啟面板；此證據不能代表正式部署，也把兩個不同版本的 UI 結構混為一談。已直接檢查正式 GitHub Pages：公開 metadata 為 V3.11.25（2026-12-07），載入 chunk `ItineraryPage-DgbBFo1t.js`；即時 DOM 顯示橘圈中的車輛圖示是獨立按鈕，`aria-label="選擇交通工具"`、`title="更換交通工具"`，React `onClick` 導向 `openTravelPanelFromCard()`；相鄰 Google Maps 按鈕是另一個獨立按鈕，事件才是 `handleRouteBrowse()`。正式 V3.11.25 source commit `8e6e8a33d5233b052a39450ec05e2a8342438a30` 的 `ItineraryPage.tsx`（約 4475–4490 行）亦確認：交通按鈕依 `canManageItinerary`、`isOrderMode`、`isClaimingManagedLease` 控制，不要求先進入管理模式；`openTravelPanelFromCard()` 在已有有效 managed Trip Lease 時直接開啟，否則先呼叫 `claimManagedTripLease()`，成功後才開啟面板。GitHub Pages 發布紀錄確認 artifact commit `d06519b045fbbae3ffa634bf328f2eec86bcf24a`、workflow #134（run `47826770826`）三個 job 均 SUCCESS。故使用者描述與正式部署行為一致；真正差異是本機 checkout／dist 落後於正式 V3.11.25，而非使用者記錯入口，也沒有證據需要歸因為正式部署的 PWA 快取問題。
- **入口鎖路徑已確認（正式 V3.11.25 source）：** 每日卡片交通圖示先走 `openTravelPanelFromCard()`；若本裝置已有同一 Trip 的有效 managed Lease，直接開啟；否則先 claim 既有 managed Trip Lease，claim 成功才開啟面板。保存仍沿用同一 Trip Lease 協調，不新增交通工具專用鎖。此為正式 V3.11.25 source 證據；本機 `develop` 舊快照尚未包含相同入口實作。
- **衝突設計 CORRECTED／SUPERSEDED：** 前一輪提出的「人工交通時間獨立 merge group＋專屬 conflict UI」不再採用。人工分鐘欄位沿用現有 `travelMode` merge group 及既有欄位衝突流程；不新增獨立衝突群組、衝突 UI 或另一套衝突判斷。Trip Lease 降低同一 Trip 的線上編輯競態；既有 CAS／revision／一般衝突處理仍保留，不視為全部衝突機制取消。
- **仍需保留的資料保護界線：** Trip Lease 不會自行表示欄位明確清除，也不能讓已存在的舊 Pending 自動失效。因此 2026-12-08 已核准的 clear marker 長期保留政策及非法值處置仍有效；不可因擴大編輯鎖而刪除這兩項保護。
- **仍為 Proposed 的路段規則：** 候選路段識別為 `dayKey＋sourceCardId＋destinationCardId＋originPlaceId＋destinationPlaceId`；交通模式／納入資格／航班狀態屬適用條件，不納入路段身分。Place／相鄰目的節點／行程日改變時，舊 marker 留在舊路段，不轉移到新路段；複製卡片不複製人工值或 marker。來源卡片時間單獨修改且路段身分不變時保留人工分鐘數，已核准；目的卡片時間單獨修改建議同樣保留，因時間不屬路段身分，但仍待確認。
- **最小 metadata 候選（尚未核准）：** 將 marker 放在來源 `ItineraryItem` 的卡片級同步欄位，例如 `manualTravelClearMarkers?: Array<{ dayKey: string; destinationCardId: string; originPlaceId: string; destinationPlaceId: string }>`；來源卡片 ID 由所屬卡片隱含，不重複保存。這樣 marker 隨來源卡片進入現有 Pending／Cloud JSONB snapshot，不需新增 Trip-level metadata key、DB table 或 migration；多筆歷史 marker 可保留，只有同一路段明確重新輸入人工分鐘數時移除該路段 marker。卡片刪除時 marker 隨卡片移除；現有 merge 對「Cloud 刪除、Local 修改」會產生 `delete-edit` conflict，未修改的 stale card 則由 Cloud deletion 勝出，可沿用既有處理，不另建 tombstone store。複製卡片須排除整個 marker 欄位。這是最小候選表示，不是已核准 schema。
- **使用者核准（2026-12-09）：** 自動失效時，即使目前裝置沒有人工分鐘數，也要建立舊路段 clear marker。此規則用來防止另一裝置仍持有的舊 Pending，在 Transit → 非 Transit → Transit 後重新帶回已失效的人工分鐘數；使用者已接受可能增加長期 route metadata 的成本。
- 地區適用範圍沿用 #4：人工時間只用於既定封鎖範圍的 Transit；不新增 Places／Time Zone 查詢或另一套地區判定。是否及如何在 UI 只於 `service_region_restricted` 情境提供人工輸入，屬 #6。

**目前結論**
- 每日卡片上的車輛圖示是獨立的「選擇交通工具」按鈕，正式 V3.11.25 依編輯權限直接開放，不要求先進入管理模式；點擊先沿用或 claim 同一 Trip 的 managed Lease，再開啟交通方式面板。相鄰 Google Maps 按鈕是另一個獨立操作。前一輪本機 V3.11.23 source／dist 判讀已更正；正式 V3.11.25 Pages metadata、live DOM／React handler 與該版 GitHub source 已相互吻合。
- 不新增人工交通時間專屬衝突群組或 UI；欄位沿用現有 `travelMode` group 與既有衝突流程。
- #5 仍需完成路段識別／失效與 clear marker 的最小契約；未修改程式／測試、未操作 DB／Edge／Secrets、未部署、未 commit／push。#6 仍 BLOCKED BY #5。

**2026-12-09 #5 唯讀審查補充（develop `36d4509`；未修改程式／測試）**

**已核對的現行程式行為**
- `src/services/itinerarySync.ts:141–198`：現有 `travelMode` merge group 僅包含 `travelModeToNext`、`includeInTravelCalculation`；群組內採整組三方比較，雙方不同變更會產生同一 `travelMode` conflict，暫存結果採 local，套用逐欄選擇時再整組取回 local／cloud。依使用者 2026-12-09 修正，人工分鐘欄位須沿用這個既有 group／conflict 流程，不新增 group key 或 UI。**此選擇的既有行為後果**是：一端只改交通模式、另一端只改人工分鐘數時，仍會成為同一組衝突；這是沿用既有 group 的直接結果，不另提出新衝突機制。
- `src/services/itinerarySync.ts:363–400`：跨日移動與另一端欄位修改同時發生時，merge 先合併欄位，最後只刪除 `travelToNext`；沒有人工欄位或 marker 的最終路段驗證。故人工欄位不能只加入 `CARD_FIELD_GROUPS`，還必須在最終合併後按最終 day／相鄰節點／Place ID 驗證，否則跨日舊值可能保留。
- `src/services/itinerarySync.ts:736–759`：逐欄衝突選擇會按 group 複製欄位；目前只在 Place／location／travelMode 改變時刪除 Google `travelToNext`。人工值及 clear marker 必須在衝突選擇套用後再跑同一套最終路段驗證，不能只依衝突選擇前的結果。
- `src/utils/itineraryOrder.ts:47–101,131–159`：現行排序／插入失效只清除 Google `travelToNext`；`withoutStaleTravelEstimate()` 在沒有 Google estimate 時直接回傳原卡片，因此不會替「本機已無人工值」的自動失效建立 marker。`createItineraryCopy()` 使用 spread 複製來源卡片，目前只排除 `travelModeToNext`／`travelToNext`；人工分鐘數及 marker 若新增，必須明確排除，否則複製卡片會帶入來源路段的人工資料。
- `src/components/ItineraryPage.tsx:3057–3060`：卡片轉為航班時只刪除 Google estimate 與交通模式偏好；人工分鐘數及 clear marker 尚無清理。刪除卡片／重排／插入／編輯保存等入口也需在同一最終路段規則下處理，不能只補一個 helper 呼叫。
- `src/utils/itineraryOrder.ts:59–69` 的相鄰路段比較目前只用卡片 ID；不檢查來源／目的 Place ID，也沒有 dayKey 參數。若沿用 M-02 候選的完整路段身分 `dayKey＋sourceCardId＋destinationCardId＋originPlaceId＋destinationPlaceId`，必須在具有 dayKey 與完整最終 daysData 的層級驗證，不能在目前只收到單日 items 的 helper 中猜日期。
- `scripts/verify-itinerary-order.mjs` 已覆蓋排序／插入／複製的既有 Google estimate 行為；`scripts/verify-v31012-itinerary-sync.mjs` 已覆蓋既有三方 merge、Place／eligibility／mode 變更及衝突。`scripts/test-itinerary-pending-revision-guards.mjs` 只證明同一裝置較舊 Pending revision／queued payload 會被拒絕；`scripts/test-itinerary-trip-write-coordinator.mjs` 只證明同一執行環境的 per-Trip write 排隊。這些測試都沒有 `manualTravelDurationMinutes` 或 clear marker 案例，不能視為 #5 驗收。

**審查判斷／仍未收斂的契約**
1. **路段身分：** `dayKey＋sourceCardId＋destinationCardId＋originPlaceId＋destinationPlaceId` 仍是合理候選，尚未獲核准。它能區分同一卡片 ID 更換已確認地點的情況；來源／目的 Place ID 缺失或未確認時，不應將舊人工分鐘數視為可套用，但舊 marker 的保留／清理語意仍須明確。
   - **本輪建議（PROPOSED，待使用者核准）：** 將上述五項固定為路段識別欄位；Place ID 以已確認的實際值記錄，未確認／缺失時明確記為 `null`，不得用地址文字或卡片 ID 代替 Place ID。只要任一端 Place ID 為 `null`，該路段不得套用人工分鐘數；日後 Place ID 確認後視為新路段，舊 `null` 路段 marker 留在原識別上，不轉移。這可避免同一卡片 ID 更換地點後誤套用舊人工時間，也避免未確認地點被當成同一路段。
2. **自動失效條件：** 已核准自動失效時即使本機沒有人工分鐘數也建立舊路段 marker。至少必須涵蓋：來源／目的 Place ID 改變、下一個有效目的卡片改變（含插入／刪除／排序／納入資格改變）、Transit 轉為非 Transit、航班連線、跨日搬移。時間單獨變更且路段身分不變時，來源卡片時間保留人工分鐘數已核准；目的卡片時間單獨變更是否同樣保留仍是 Proposed，不能寫成已定案。
3. **模式／資格的語意：** mode／eligibility／flight 是人工值的適用條件，不是路段身分。離開適用 Transit 條件時清除人工值並對舊路段留下 marker；即使日後切回 Transit，也不能恢復舊值，只有明確重新輸入才取代同一路段 marker。此原則已核准；精確執行條件仍須與最終相鄰路段檢查整合。
4. **marker 位置與生命週期：** 來源卡片級 array 是候選，不是核准 schema。需確認來源卡片被刪除時 marker 隨卡片消失是否足夠；現有 `delete-edit` conflict 可要求選擇完整卡片版本，但選擇保留本機修改版本可能恢復整張舊卡片及其舊人工值，應列入合成驗收，確認這是明確使用者選擇而非靜默復活。不得另建 marker store 或 DB migration，除非另有明確核准。
5. **非法值：** 已核准欄位存在但非正整數／`Number.isSafeInteger()` 時保留原始 Pending、不寫 Cloud、停止該 Trip 同步；但目前一般卡片／Cloud content 驗證不等於逐卡欄位驗證。後續需明確唯一驗證入口與錯誤傳遞，確保不會先把非法值投影／清除後才檢查，也不會只因讀取 legacy card 缺少新欄位就判非法。
6. **跨裝置防復活：** Trip Lease 與同裝置 coordinator 降低同時編輯／寫入競態，但不取代已核准的長期 clear marker；Pending revision 只能防同裝置舊 queued payload，不能證明其他離線裝置已讀取 marker。需要以合成三方 merge／readback 測試驗證，不可將既有 revision／coordinator PASS 當作跨裝置防復活證據。

**本輪結論**
- 使用者已核准的設計邊界可保留：沿用 `travelMode` group／conflict 流程；自動失效即使本機沒有人工值仍建立 marker；來源卡片時間單獨修改且路段身分不變時保留人工分鐘數；marker 長期保留至同一路段明確新設定取代；非法值保留 Pending 並停止該 Trip 同步。
- 尚未定案：完整路段識別 schema、目的卡片時間單獨修改規則、marker 儲存位置／欄位形狀、刪除來源卡片及 delete-edit resolution 後的 marker 語意、最終驗證入口與非法值檢查入口。
- 尚未實作或驗證人工欄位；本輪唯讀審查，未修改程式／測試、DB／Edge／Secrets，未部署、未 commit／push。#5 維持 IN PROGRESS；#6 維持 BLOCKED BY #5。

**2026-12-09 — 使用者更正「鎖定」語意（CORRECTED）**
- 本工作討論的「鎖定」是**資料跟隨／路段資料有效性**，不是編輯鎖（Trip Lease／Edit Lock），也不是限制誰能修改卡片。
- 原 Google 路段資料以來源卡片的 `travelToNext`／`travelModeToNext` 表達來源卡片至下一個有效交通節點的關係；排序、插入、刪除、納入資格及端點變更時，既有相鄰節點比對與失效流程負責清除舊路段估算，刪除卡片後再對新形成路段重新估算。這是本次人工分鐘數生命週期應優先比照的既有資料跟隨模型。
- 人工分鐘數應沿用相同的來源卡片與相鄰目的節點關係，當路段身分／適用條件改變時清除舊值並保留已核准的跨裝置 clear marker；它是人工資料，不應呼叫 Google API 自動重算，也不應被當成 `travelToNext` 的 Google estimate。單純時間變更是否保留，依已核准的來源卡片時間規則及尚待確認的目的卡片時間規則處理。
- 此更正只釐清資料跟隨的設計方向，不新增編輯鎖、Lease、獨立衝突機制或 UI，也不代表 #5 其餘路段識別／marker schema 已定案或授權程式實作。

**2026-12-09 — #5 目的卡片時間規則核准及既有資料跟隨機制唯讀審查**
- **使用者核准：** 目的卡片單純修改時間，若來源／目的 Place ID、卡片 ID、dayKey 與最終相鄰交通節點關係均未改變，保留 `manualTravelDurationMinutes`。此與先前已核准的來源卡片單純修改時間保留規則一致；時間欄位不構成路段身分。
- `src/utils/itineraryOrder.ts:47–101`：`invalidateChangedTravelDestinations()` 以來源卡片 ID 建立前後有效交通節點的下一目的卡片 ID 對照；當目的卡片 ID 改變或來源卡片不再納入交通計算時，呼叫 `withoutStaleTravelEstimate()`。但該 helper 在 `!item.travelToNext` 時直接返回，故目前只清除 Google estimate 存在的卡片；新增人工欄位後若無 Google estimate，人工分鐘數不會被清除，也不會建立 marker。這是人工資料不能只照搬既有 helper 實作的直接證據。
- 同一 helper 目前以卡片 ID 判斷相鄰關係，沒有比對來源／目的 Place ID。卡片 ID 不變但已確認地點改變時，單靠這個 helper 不能識別路段已換端點；人工路段驗證需在可取得最終兩端 Place ID 的層級補足，不應把地址文字代替 Place ID。
- `src/services/itinerarySync.ts:141–198`：既有 `travelMode` merge group 包含 `travelModeToNext`、`includeInTravelCalculation`，採三方整組比較及既有 conflict 流程；人工分鐘欄位沿用該 group 是已核准方向。`src/services/itinerarySync.ts:363–400,465–510,736–759` 顯示跨日 move、最終 merge segment validation 及 fields conflict resolution 目前只清除／驗證 Google `travelToNext`，未處理人工欄位或 marker；這些是 #5 必須覆蓋的既有入口，不代表應新增獨立 conflict group。
- `src/services/tripCloudService.ts:39–55` 顯示 Cloud serialization 會將 Trip content 清理後展開寫入 JSONB，未逐一白名單列舉 `ItineraryItem` 欄位；人工分鐘欄位及若放在 Trip content 內的同步 metadata 在結構上可隨 content 保存。但通用序列化不會自動提供 marker merge、路段有效性或逐欄合法值驗證。
- **本輪結論：** 沿用既有相鄰節點判斷作為失效觸發基礎是可行且最小的方向；需擴充為不依賴 Google estimate 是否存在、並比較最終兩端 Place ID 的路段有效性處理。來源／目的卡片單純時間修改均保留人工分鐘數。尚未決定 marker 儲存位置／形狀、來源卡片刪除與 delete-edit restore 語意、marker 在既有 conflict choice 後的保留方式、最終驗證與非法值檢查唯一入口；尚未修改程式／測試、DB／Edge／Secrets，未部署、未 commit／push。#5 維持 IN PROGRESS；#6 維持 BLOCKED BY #5。

**2026-12-09 — #5 clear marker 持久化位置與既有 conflict 流程唯讀審查**
- `src/storage/itinerarySyncStorage.ts:12–55,86–126`：Pending 的 base／local／cloud conflict snapshots 都以 `daysData` 為資料核心，並只做外層 day-data shape validation；`src/services/itinerarySync.ts` 的 `mergeItineraryDaysData()` 亦以每日卡片資料作三方 merge。若把 route marker 只放在 `TripDetail.content` 的 `daysData` 之外，現有 Pending snapshots 不會自然攜帶它，必須擴充 sync-state schema／rebase 才能防止跨裝置 stale Pending 復活，並非最小沿用方式。
- `daysData` 的非數字輔助 key 雖可被舊 storage shape 接受，但 `mergeItineraryDaysData()` 對非數字 key 不做三方欄位 merge，只選取 local／base／cloud 其中一份；因此不適合將 route marker 偽裝成 `daysData` 的非數字 key。
- 將 marker 放在來源卡片的 `ItineraryItem` 內，會自然進入 Pending snapshots、卡片三方 merge、conflict snapshots 及 Cloud content JSONB，最接近現有資料路徑，且不需 DB migration。但 `CARD_FIELD_GROUPS` 會整組複製選定來源的欄位；marker 若只當一般欄位，既有 conflict fields resolution 選擇另一端時可能丟失較新的 clear marker。需在既有 conflict 流程內保留 marker 的單調性／合併結果，不另增 conflict group 或 UI。
- `mergeItineraryDaysData()` 對「一端刪除、另一端修改」會建立 `delete-edit` conflict；`applyItineraryResolutionChoices()` 可依使用者選擇恢復完整 local／cloud card snapshot。來源卡片刪除時，卡片內 marker 會隨卡片消失；若使用者之後明確選擇 restore，舊卡片快照可能連同舊 `manualTravelDurationMinutes` 一起恢復。這不是靜默復活，但與「marker 持續至同一路段明確新人工設定才取代」的已核准原則之間仍需定義：restore 是否清除舊人工分鐘並要求重新輸入，或將整張卡片快照視為明確恢復舊路段。
- **目前最小候選（PROPOSED，未核准）：** marker 隨來源卡片路段 metadata 保存於卡片資料，沿用既有 Pending／Cloud 路徑；marker 在三方 merge／conflict resolution 中須保留已存在的清除意圖，不讓單純選取舊卡片欄位快照視為新人工設定；若來源卡片經 delete-edit resolution 恢復，最終路段驗證需清除舊人工分鐘數並重新建立舊路段 marker。此方案仍需明確定義 marker 欄位形狀、同一路段新人工輸入如何取代 marker，以及最終驗證唯一入口。
- 本輪仍為唯讀審查；未修改程式／測試、DB／Edge／Secrets，未部署、未 commit／push。#5 維持 IN PROGRESS；#6 維持 BLOCKED BY #5。

**2026-12-09 — #5 路段變更入口與刪除後新路段資料跟隨唯讀追查**
- `src/utils/itineraryTravel.ts:95–145`：卡片保存與刪除後重估使用 `getTravelSegmentsNeedingEstimate()`／`getTravelSegmentsAfterDeletion()`，其職責是找出最終相鄰、Place 已確認、非航班且缺少有效 Google estimate 的路段；它們不是人工路段失效器，也不會清除 `manualTravelDurationMinutes`。
- **可直接推導的失效缺口（目前欄位尚未實作，故屬新增欄位後的必測情境）：** A→B 原有人工分鐘數、無 Google `travelToNext`；刪除 B 後形成 A→C。`invalidateChangedTravelDestinations()` 會呼叫 `withoutStaleTravelEstimate(A)`，但後者因 `!A.travelToNext` 直接回傳 A，人工 A→B 分鐘數會留在來源 A；後續刪除流程只對 A→C 嘗試 Google 重估，成功／失敗分支都沒有清除人工欄位。若不擴充失效處理，A→B 的舊人工分鐘數就會錯掛到 A→C。
- 相同問題適用於插入／排序／上下移動造成下一個有效交通節點改變；Place ID 變更則是另一個入口缺口：現有 `invalidateChangedTravelDestinations()` 只比對目的卡片 ID，不比對 Place ID。故人工路段身分檢查必須比較最終來源／目的 Place ID，不能只依賴既有 card-ID adjacency helper。
- `getTravelSegmentsNeedingEstimate()` 只知道 Google estimate 是否有效，不知道人工分鐘數；不可把「缺少 Google estimate」當成「缺少任何可用路段時間」，也不可讓 Route API 成功結果覆寫或取代人工來源。這項估算觸發／優先順序屬 #6 使用流程的後續範圍；#5 目前只要求先確保人工欄位依路段身分正確保留或失效，不提前定義 UI／Apply 行為。
- **本輪新增確認：** 人工值的失效必須與相鄰關係／Place ID 變更同時發生，且即使 `travelToNext` 不存在仍須清除人工值並建立 marker；刪除後重新估算 Google 路線不能轉移或保留舊人工值。這是具體可驗證的 #5 驗收案例。未修改程式／測試、DB／Edge／Secrets，未部署、未 commit／push；#5 維持 IN PROGRESS，#6 維持 BLOCKED BY #5。

**2026-12-09 — #5 人工分鐘欄位逐卡合法值驗證入口唯讀審查**
- `src/storage/tripStorage.ts:63–88`：本機 Trip cache 的 `isStoredTripRecord()` 只驗證外層 meta/detail ID 與 editorEmails；`sanitizeStoredTripRecord()` 只處理過期 Google estimate 與卡片照片，未逐卡驗證 `ItineraryItem` 欄位。
- `src/storage/itinerarySyncStorage.ts:61–126`：Pending parser 的 `isDaysData()` 只檢查 numeric day key 對應陣列；不檢查陣列內每張卡片的人工分鐘欄位。若新欄位非法，現有 parser 仍會接受 Pending。
- `src/services/tripCloudService.ts:125–225`：`isTripContent()` 只檢查 days／daysData 外層結構及每日陣列；Cloud deserialize 不驗證卡片欄位。`toCloudTripInsert()` 將清理後的 content 展開寫入 JSONB，也沒有人工欄位驗證。
- `src/hooks/useTripWorkspace.ts:1517–1750`：卡片保存路徑先處理最新資料／rebase、可選的 route recalculation，再建立 Pending 與本機 Trip record；目前沒有人工分鐘欄位驗證。既有 `recoveryError` 能阻止 Pending 被覆寫，且 save entry 已檢查此狀態，但尚未有將逐卡非法值轉成保留原始 Pending／停止該 Trip 同步的驗證入口。
- **審查結論：** 現有三個資料邊界（本機 Trip cache、Pending snapshots、Cloud Trip content）均沒有逐卡欄位驗證；不能只在 UI 輸入框驗證，否則舊 Pending／Cloud readback／其他裝置 payload 仍可繞過。最小方向是共用單一 `ItineraryItem` 人工分鐘驗證器，並在讀取 Pending、接受本機保存 payload、Cloud serialize／deserialize 的資料邊界使用；非法 Pending 必須保留原始 localStorage bytes／snapshot 並阻止該 Trip 寫 Cloud，不影響其他 Trip。**此處「不影響其他 Trip」目前是驗收要求，並非現有行為已證實：** recoveryError 在 `tripReconciliation.ts` 可能中止整批 workspace reconciliation，且載入路徑可能採用空 Pending；隔離與畫面快照保護須另行補齊。具體共用入口與錯誤傳遞仍待定案；本輪未修改程式／測試、DB／Edge／Secrets，未部署、未 commit／push。#5 維持 IN PROGRESS；#6 維持 BLOCKED BY #5。

**2026-12-09 — #5 使用者更正人工時間資料跟隨生命週期（取代先前自動失效提案）**
- **使用者定案：** 手動輸入後，人工交通方式與分鐘數直接跟隨來源卡片，沿用既有 `travelModeToNext` 的來源卡片持有邏輯。目的卡片地點／Place ID 改變、目的卡片更換、卡片排序／插入／刪除造成下一張卡片改變、或來源／目的卡片時間變更，均不得由系統自動清除人工交通方式或分鐘數。人工資料不是 Google 自動估算，系統不會因地點變動自動重新取得人工值。
- **唯一明確清除條件：** 使用者明確設定不規劃／取消交通規劃，或將交通方式改為駕駛時，清除 `manualTravelDurationMinutes`；該明確清除仍須沿用既有同步／衝突流程並保留 clear marker，避免其他裝置的舊 Pending 復活。其他交通方式仍保留使用者設定的人工分鐘數。
- **沿用既有卡片資料行為：** `src/types/trip.ts:123–127` 定義 `travelModeToNext` 為永久保留的交通方式偏好；`src/utils/itineraryOrder.ts:49–101` 在排序／插入／目的節點變更時只清除 Google `travelToNext`，保留來源卡片 `travelModeToNext`。人工分鐘數應跟隨來源卡片保留，不套用 Google estimate 的目的地失效規則。`src/utils/itineraryOrder.ts:132–140` 的 `createItineraryCopy()` 會清除複製卡片的 `travelModeToNext`／`travelToNext`，因此複製卡片亦不複製人工分鐘數；來源卡片刪除時，其卡片資料及人工分鐘數隨卡片一併移除。
- **既有 merge／使用者操作入口：** `src/services/itinerarySync.ts:141–149` 的 `CARD_FIELD_GROUPS` 已有 `travelMode` group，現含 `travelModeToNext`、`includeInTravelCalculation`；實作時將 `manualTravelDurationMinutes` 納入同一 group，沿用現有三方 merge 及 fields conflict choice，不新增 group。`src/components/ItineraryPage.tsx:2880–2910` 的 `saveTravelEstimate()` 透過 `withTravelModePreference()` 保存使用者選定的交通方式；選擇 drive 時需一併清除人工分鐘數，使用者明確取消／不規劃時亦清除並保留 clear marker。
- **取代先前提案：** 本文件前述要求人工值比較兩端 Place ID、相鄰目的卡片、目的卡片變動時清除、刪除目的卡片後清除並建立舊路段 marker、或因 Place ID 變更而失效的建議，均由本次使用者決策明確取代，不再作為 #5 要求或驗收條件。Google `travelToNext` 自動估算仍照既有邏輯失效，不因本決策改變。
- **#5 剩餘範圍：** 逐卡正整數／安全整數驗證（涵蓋本機 cache、Pending、Cloud decode／serialize 及最終保存 payload）；來源卡片有效納入狀態由 true 轉 false 時清除人工值；沿用既有 `travelMode` merge／衝突流程；明確清除／改駕駛時的跨裝置 clear marker 防復活；recoveryError 的逐 Trip 隔離及非空行程快照顯示；並補足上述回歸測試。未修改程式／測試、DB／Edge／Secrets，未部署、未 commit／push；#5 維持 IN PROGRESS，#6 維持 BLOCKED BY #5。

**2026-12-09 — #5 人工交通時間在沒有目的卡片時的 UI 顯示唯讀調查**
- **目前實作事實：** `manualTravelDurationMinutes` 尚未出現在 `src` 程式碼中，人工分鐘數功能仍處於決策／設計階段，故目前沒有可直接驗證的人工分鐘 UI 顯示結果。
- **既有卡片顯示條件：** `src/components/ItineraryPage.tsx:4078–4095` 會從來源卡片之後尋找下一個納入交通計算的 `nextTravelEvent`；`src/components/ItineraryPage.tsx:4462–4464` 的交通規劃列必須有 `nextTravelEvent` 且符合 `hasEligiblePlaces || warning`，其中交通方式／路線顯示區又要求 `hasEligiblePlaces`。因此，若來源卡片後方沒有任何下一個納入交通計算的目的節點，交通方式與路線結果列不會顯示；即使來源卡片仍保有 `travelModeToNext`，也只保留資料，不會單獨顯示一列結果。交通方式面板本身亦要求有效的 origin／destination segment（`src/components/ItineraryPage.tsx:4900`）。
- **資料與顯示需分開：** 此行為不等於人工資料應清除。依本日已定案生命週期，人工分鐘數仍跟隨來源卡片保留；若之後新增下一個交通節點，既有來源卡片偏好及人工分鐘數可隨該來源卡片繼續使用。若未來希望「沒有目的卡片時仍在來源卡片上顯示人工時間」，需另定 UI 呈現方式；本次使用者只要求調查現況，尚未核准新增獨立顯示列，因此不列入目前實作範圍。
- **明確清除入口現況（2026-12-09 使用者糾正前述判斷）：** `src/types/trip.ts:48` 的 `TravelMode` 雖只有 `drive`／`walk`／`transit`，沒有獨立的「不規劃」枚舉值，但產品已有明確的「不規劃」操作入口：`src/components/ItineraryPage.tsx:3386–3400` 僅在「餐飲」與「其他」卡片顯示「納入交通計算」checkbox，取消勾選即表示該卡片不參與交通規劃。預設值由 `src/utils/itineraryTravel.ts:36–39` 決定：餐飲預設納入（除非明確 false），其他預設不納入（只有明確 true 才納入）；其餘類型不顯示選項且一律納入。此入口目前只清除被操作卡片自己的 Google `travelToNext`，不清除 `travelModeToNext`；人工分鐘欄位尚未實作，故未來 #5 應將「來源卡片取消勾選」視為使用者明確不規劃並清除該來源卡片自己的人工分鐘數。若取消勾選的是目的卡片，只排除該目的卡片作為交通節點，不清除前一來源卡片持有的人工分鐘數；這符合人工值沿用來源卡片且不因目的卡片／相鄰關係改變而自動失效的既定決策。先前「不能把 checkbox 當成人工時間明確清除動作」的判斷在此更正為 SUPERSEDED。
- **結論：** 目前答案為「不會顯示路線規劃結果，但來源卡片的交通設定可保留」。本輪唯讀調查，未修改程式／測試、DB／Edge／Secrets，未部署、未 commit／push。#5 維持 IN PROGRESS；#6 維持 BLOCKED BY #5。

**2026-12-09 — #5 人工時間明確清除入口與 Pending 隔離風險唯讀審查**
- **清除入口收斂（本次文件更新）：** checkbox 與卡片類別選擇不是兩套規劃狀態，也不需要分別追蹤事件。兩者最後都寫入同一個 `includeInTravelCalculation` 欄位：checkbox 的 `onChange` 設定布林值；`handleTypeChange()`（`src/components/ItineraryPage.tsx:1420–1435`）則依類別預設設定餐飲 `true`、其他 `false`、其餘 `undefined`。有效納入狀態已有唯一判斷函式 `isIncludedInTravelCalculation(item)`（`src/utils/itineraryTravel.ts:36–40`）。因此未來人工值清除應在保存時比較同一來源卡片修改前後的有效納入狀態；只有來源卡片由納入轉為不納入時，清除該來源自己的人工分鐘數。這同時涵蓋 checkbox 取消與類別變更，不另建追蹤狀態、不只掛 checkbox handler。若被排除的是目的卡片，只改變該卡片作為交通節點的資格，不清除前一來源卡片的人工值。
- **最小沿用原則（本次文件更新；設計收斂，不等於新增實作授權）：** 人工分鐘數是來源卡片既有交通設定的附加欄位，不另建交通規劃系統。沿用來源卡片 `travelModeToNext` 的資料歸屬、既有 `withTravelModePreference()` 交通方式更新入口、`CARD_FIELD_GROUPS.travelMode` 三方合併／衝突流程，以及既有 Pending／Local／Cloud 卡片資料保存管線；`manualTravelDurationMinutes` 加入既有 `travelMode` 群組，不新增衝突群組或 UI。選擇 drive 時由共用交通方式更新路徑一併清除人工分鐘數；自動 Google `travelToNext` 的目的地失效／重新估算規則維持原狀，不套用到人工值。
- **需要額外處理的唯一特殊同步語意：** 使用者明確清除人工值後，跨裝置舊 Pending 不得把舊分鐘數復活。這不是新增另一套一般交通狀態；而是既有同步／衝突流程必須保留清除意圖。單純把 clear marker 當一般欄位交給現有 group merge／整組 local/cloud 選擇，已知不能保證單調保留；具體因果識別及合併規則仍屬待審查技術方案，不能將 generation token 等候選視為已定案。
- `saveItem()`（同檔 `3046–3073`）以 `...draft` 建立 `nextEvent`，再執行既有 `invalidateChangedTravelDestinations()`；目前後者只清除 Google `travelToNext`，尚未處理尚未實作的人工欄位。
- **非法 Pending 的跨 Trip 隔離風險（已由現行程式控制流程確認）：** `readItinerarySyncState()` 在 shape validation 失敗時回傳 `recoveryError: true` 且 `status: "conflict"`，原始 localStorage bytes 保留；`writeItinerarySyncState()` 對此狀態明確拒絕寫入。可是 `src/services/tripReconciliation.ts:58–75` 只判斷 `status` 是否為 pending／conflict，會把 `recoveryError` 當成一般 conflict，並在第 75 行呼叫 `writeItinerarySyncState(reconciliation.state)`；該呼叫必然因 recoveryError 拋錯。此函式在 `storedRecords.flatMap()` 內執行，例外會中止整次 `decideTripReconciliation()`，使 `useTripWorkspace.ts:410–421` 無法取得決策並完成 `replaceStoredTripRecords()`。觸發條件是：有一筆 Pending 解析／欄位驗證失敗的 Trip，且同一 Trip 仍存在 Cloud record 並進入 workspace reconciliation。這會使整批 workspace reconciliation 失敗，而不只是隔離該 Trip，與「其他 Trip 不受影響」驗收要求衝突。
- **既有測試覆蓋缺口：** `scripts/verify-v31012-itinerary-sync.mjs:560–567` 已驗證損壞 Pending 原始 bytes 保留及禁止覆寫；`scripts/verify-trip-lifecycle.mjs` 覆蓋一般 Pending／Cloud reconciliation，但未覆蓋「recoveryError + 同 ID Cloud record + 其他正常 Trip」的隔離案例。因此現有測試不能證明非法欄位只阻斷單一 Trip。
- **recoveryError 的畫面資料也會被替換成空行程：** `readItinerarySyncState()` 的 `recoveryErrorState()` 將 `pendingDaysData` 設為 `{}` 並將 `status` 設為 `conflict`（`src/storage/itinerarySyncStorage.ts:95–99`）；`src/hooks/useTripWorkspace.ts:589–598` 對任何 `pending` 或 `conflict` 狀態都優先採用 `itineraryState.pendingDaysData`，所以 recoveryError 會讓目前 Trip 的 `daysData` 被替換成空物件，而不是顯示可用的 Cloud／本機行程快照。這是原始 Pending 雖未被覆寫，但 UI 仍可能呈現空白行程的獨立問題；不能把 `recoveryError` 當成一般可顯示的 conflict snapshot。
- **clear marker 合併風險：** `src/services/itinerarySync.ts:141–198` 的 `mergeCardFields()` 以整組欄位進行三方 merge；同組雙方均變更且不同時，合併暫存結果採 local 欄位。`applyItineraryResolutionChoices()` 第 744–752 行又依 `travelMode` group 將選定來源的整組欄位覆蓋到結果。若 marker 納入一般 group 欄位，可能被舊 Pending／衝突選擇覆蓋；若不納入 group，現有 merge 也不會自動把 local／cloud marker 合併進 base-derived result。故不能只把 marker 當一般欄位加入 `travelMode` group；必須在既有 group／conflict 流程內另有單調保留 clear intent 的合併規則，且不得新增獨立 group 或 UI。`createPendingItinerarySyncState()` 會在既有 pending/conflict 時沿用原始 base snapshot（`itinerarySync.ts:610–629`），`reconcilePendingItinerarySyncState()` 以該 base、pending local 與最新 cloud 做三方 merge（`520–576`）；單靠同裝置 Pending revision 無法證明另一裝置已讀取 clear marker。
- **clear marker 的因果識別需求（技術候選，尚未定案）：** 單一 boolean marker 無法區分「另一裝置在清除前已存在的舊 Pending」與「裝置尚未讀到 clear marker 時又新輸入的人工值」；兩者在三方 merge 中都可能表現為 local group changed。`reconcilePendingItinerarySyncState()` 雖接收 Cloud version，但 `mergeItineraryDaysData()` 的欄位選擇只依 base／local／cloud 快照，不以 `baseCloudVersion` 判定欄位先後；fields conflict resolution 又可整組選 local／cloud。因此若要保證舊 Pending 不復活且不新增 group／UI，需要可辨識清除世代的因果資訊（例如每張來源卡片的 clear-generation token；清除時更新 token，新人工輸入只沿用裝置已讀取的 token，舊 Pending token 不匹配時不得恢復人工值），或等效方案。此為程式審查推導的必要能力，不代表已核准新增欄位或實作方式。
- **逐卡驗證缺口再核對：** `src/storage/tripStorage.ts:59–85` 的本機 Trip cache 僅驗證外層 meta/detail ID 與 editorEmails；`sanitizeStoredTripRecord()` 只清理過期 Google estimate／照片，不驗證每日卡片欄位。`src/services/tripCloudService.ts:131–150,190–228` 的 Cloud content decode 只驗證 daysData 外層與每日陣列；`toCloudTripInsert()`（同檔 `39–55`）直接展開清理後 content，沒有逐卡欄位驗證。`src/hooks/useTripWorkspace.ts:1652–1713` 雖會阻止既有 recoveryError Pending 被覆寫，但在 `saveDaysData` 完成 rebase／route callback 後，直接建立 Pending，沒有驗證最終 payload 的 `manualTravelDurationMinutes`。因此若非法值經非 UI 路徑進入 local record／Cloud record／保存 payload，現有邊界仍會接受；只驗證輸入框或只驗證 Pending parser 都不足。驗證必須涵蓋讀取 Pending、讀取本機 Trip cache、Cloud decode／serialize，以及保存前最終 `saveDaysData`；缺欄位仍代表 legacy unset，存在但非正整數／安全整數則必須保留原始 Pending 並停止該 Trip 同步，不得先清理、轉型或寫 Cloud。
- **【HISTORICAL；由下方 Accepted 簡化方案與實作紀錄取代】本輪唯讀審查判斷：** 當時確認類別切換清除入口、recoveryError 逐 Trip 隔離風險、非空快照顯示風險及人工欄位驗證缺口。原提及的 clear marker／generation token 方案並未獲接受，後續已由 #5 簡化方案明確排除；不得作為現行需求。`#5 IN PROGRESS`／`#6 BLOCKED BY #5` 為當時狀態，現已由本文件八項追蹤表標示的 `IMPLEMENTED／VERIFIED` 取代。

## 2026-12-09 #5／#6 implementation 與驗證紀錄

- **授權與範圍：** 使用者已接受 #5／#6，並明確授權程式實作及完成後測試。#6 僅限日本 `Asia/Tokyo` Google Routes API Transit 明確回傳 `service_region_restricted`；其他可正常取得 Google Transit 規劃的地區，不顯示／建立／消費本案人工分鐘，既有 Google estimate、API 查詢、費用確認及 Time Adjustment 維持原狀。
- **人工分鐘資料與交通面板：** `ItineraryItem.manualTravelDurationMinutes?: number` 已加入；輸入限正整數及 `Number.isSafeInteger()`。新值僅在日本受限 Transit 查詢明確回報 `service_region_restricted` 且起訖 Places 不同有效、非航班時開放。既有值重開面板仍顯示，可修改／清除，不因查詢成功或暫時錯誤自動清除。儲存沿用來源卡片保存路徑；欄位加入既有 `travelMode` merge/conflict group。來源有效納入交通計算狀態 true→false、明確改 Drive 或轉為 flight 時清除；目的卡片與路段關係變更不清除來源值。
- **Time Adjustment：** segment 區分 Google estimate 與 manual duration。人工分鐘只在日本受限 Transit 的有效路段優先使用，精確分鐘參與一般 Time Adjustment 的首次預覽、incoming feasibility、手動抵達調整及後續站點傳播；可用人工值時不呼叫該路段 Routes API、不要求費用確認。排序保存後的獨立 `order-preview` 已於 2026-12-10 依使用者核准移除，不再屬於 #6 現行契約。無有效 Places 維持 reserved gap；同 Place 不建立 manual segment；flight 保持 blocker；Drive／Walk 不消費人工值。Manual segment 不 materialize 為 Google `SavedTravelEstimate`／`travelToNext`；UI 顯示「人工估算」與分鐘數、不顯示 Google distance。Google estimate 原有半小時進位及 materialization 保持。
- **Apply／取消及跨日：** Apply 沿用既有 managed Lease、逐站接受及 `onSaveTripDetail()`；保存失敗保留預覽；取消不保存並維持管理模式。人工時間推算到達或後續離開時間達 24:00 時，預覽階段 blocker、Apply disabled；不設固定欄位上限。
- **RecoveryError：** 僅處理每日卡片 Pending。單筆 RecoveryError 不進一般 conflict merge，不以合成空 snapshot 覆蓋畫面。Cloud row 可讀且有效時，只以 Cloud `daysData` 還原該 Trip，保留同一 Trip 其他 local content。Cloud row missing／invalid 或 query error 時保留 local Trip 與原始 Pending；單筆失敗不阻擋其他 Trip reconciliation。不新增 raw Pending backup、逐卡 strict validator、通用 Recovery framework、DB schema 或 RPC。
- **實際修改檔案：** `src/types/trip.ts`、`src/services/itinerarySync.ts`、`src/utils/itineraryTimeAdjustment.ts`、`src/components/ItineraryPage.tsx`、`src/services/tripReconciliation.ts`、`src/hooks/useTripWorkspace.ts`、`scripts/verify-v370-time-adjustment.mjs`、`scripts/verify-v31012-itinerary-sync.mjs`。
- **驗證結果：** 專案指定 Node.js v22.23.2／npm 10.9.8。以下全部 PASS：
  1. `npx tsc --noEmit`。
  2. `node scripts/verify-v370-time-adjustment.mjs`：人工精確分鐘、無多餘 resolver、manual 不 materialize、手動到達與下游傳播、midnight blocker、非法值 fallback、same-Place reserved gap。
  3. `node scripts/verify-v31012-itinerary-sync.mjs`：人工欄位單邊 merge、雙邊不同人工值衝突、travelMode group 衝突、RecoveryError snapshot 保護及逐 Trip 隔離。
  4. `node --experimental-strip-types --no-warnings scripts/test-trip-workspace-recovery-lifecycle.mjs`。
  5. `npm run lint`。
  6. 完整 `npm run build`：既有 regression、production TypeScript、Vite production bundle、PWA service worker 及 postbuild browser security／weather bundle checks 均 PASS；PWA precache 66 entries。
  7. `git diff --check`。
- **工作樹／發布：** source／tests／decision docs 已納入 V3.11.26；source commit `54b899efbe488f33f40f99f228ed2d9d2a199417`，release metadata commit `0f41b7b54648b5519ab5f1afd9f3d05b42b56be0`；annotated tag `v3.11.26` tag object `292b3ebe799f66b4db15d3730456e6db54d77652`。GitHub Pages artifact commit `ab2fbb8980abc6c4600847ce26a89f6e5f1338bb`，workflow #135／run `48348929408` build／deploy／report-build-status 全部 SUCCESS；公開 smoke 已確認 metadata `3.11.26`、首頁／metadata／SW／manifest／ios-standalone／主 JS／App chunk／ItineraryPage chunk／CSS HTTP 200。正式 `travel-route` ACTIVE v30、`weather-forecast` ACTIVE v23；無 Edge source 變更、未重部署 Edge，無新增 DB migration／schema／正式資料／Secrets／Cron／Google quota 變更。

## 2026-12-10 — Time Adjustment／順序保存／當日路線重整評估（原始評估；後續已追加核准）

### 使用者需求與授權範圍

使用者確認以下需求理解正確，並要求評估及正式記錄：

1. 在同一輪時間調整中，修改其中一站到達時間時，不應自動清除其他站已接受、已手動設定或應保留的時間；未變動的站點仍須顯示原本到達與離開時間，供核對下一段行程。
2. 調整卡片順序只負責改變順序並保存；時間調整應由獨立的「調整時間」功能負責，不應把時間重新安排變成排序保存的必要步驟。
3. 在每日行程管理列的「調整順序」左側新增「重整路線」入口。使用者明確觸發後，依當日最終卡片順序、相鄰地點及各來源卡片已設定的交通方式，重新取得當日合資格路段規劃；優先使用有效快取，無有效快取才進一步查詢。

原始評估階段僅授權唯讀評估與文件記錄。使用者於 2026-12-10 另行明確核准移除排序保存後的「預覽新時間」入口及專屬 `order-preview` 流程；本次實作授權僅限此項移除及必要回歸測試／決策文件更新，不包含其餘兩項新需求、資料庫／Edge／Secrets 操作、部署或 Git commit／push。

### 現況確認（source-confirmed）

**A. 時間調整狀態被重算／接受狀態遺失**

- `src/components/ItineraryPage.tsx:2184–2209` 的 `confirmManualTimeAdjustment()` 將固定的 `timeAdjustmentSourceItems` 傳給 `adjustTimePreviewArrival()`；接受狀態則以陣列 index 保存，並依本次變動的 index 過濾。
- `src/utils/itineraryTimeAdjustment.ts:95–190` 的 `adjustTimePreviewArrival()` 每次都從 `sourceItems` 複製一份原始資料重新計算，而非以目前已調整的 `result.items` 作為新的時間基準。因此，先前手動調整／接受的時間可能在再次調整其他站時被原始快照覆蓋；下游時間變動也會使相應 index 的接受狀態被移除。這是目前程式結構可解釋使用者觀察到的現象，仍應以回歸案例驗證完整操作順序。
- `src/components/ItineraryPage.tsx:4049–4058` 對未變動站點只顯示「時間不變」，沒有列出原到達與離開時間；使用者無法直接核對時間銜接。

**B. 原始程式快照：排序保存與時間預覽曾是兩個操作，排序後曾提供預覽入口**

- `saveOrder()`（`src/components/ItineraryPage.tsx:1855–1890`）將新順序及 `invalidateChangedTravelDestinations()` 的結果交給既有 `onSaveTripDetail()` 保存；這條路徑本身沒有呼叫 `startOrderTimePreview()`，也沒有執行時間重算。
- 保存成功後，`showOrderSaved` 區塊（同檔約 3919–3935 行）仍顯示「原本時間尚未變更，可先預覽依新順序計算的時間」及「預覽新時間」按鈕。該按鈕會進入 `order-preview`，再執行時間計算；它是額外提供的後續操作，不是目前排序保存成功的必要條件。
- `invalidateChangedTravelDestinations()`（`src/utils/itineraryOrder.ts:55–102`）只在有效下一個交通節點改變時清除來源卡片上的舊 Google `travelToNext`，不會在排序時自動發送 Route Edge 請求。這是避免舊路段估算被錯誤沿用，不應為了保留舊估算而取消。
- **決策更新（2026-12-10，使用者核准）：** 排序保存後的「預覽新時間」入口及專屬 `order-preview` 流程移除；M-02 #6 的人工分鐘傳播僅保留於一般「調整時間」功能。此核准不移除一般 Time Adjustment，也不改變其人工分鐘精確傳播、Apply／取消、跨日 blocker 或其他既有行為。

**C. 路線快取與查詢目前已有可重用的兩層機制**

- `getSavedTravelEstimate()`（`src/utils/itineraryTravel.ts:152–217`）可檢查卡片已保存的估算是否仍有效，包含有效期限、起訖 Place key，以及 Transit 出發時間基準。
- `requestTravelEstimate()`（`src/components/ItineraryPage.tsx:2715–2769`）呼叫既有 `getRouteEstimate()`／`travel-route` Edge；前端若先命中有效卡片估算，可不發送 Edge request。
- `supabase/functions/travel-route/index.ts:1135–1173` 先查 `route_estimate_cache`，命中時直接回傳 `cached: true`；未命中才進 reservation／Provider 查詢流程，成功後寫入快取（約 1395–1439 行）。目前快取有效期為 30 天，cache key 包含 Trip、起訖地點、交通方式及 Transit 出發時間 bucket。
- 因此成本必須區分：有效卡片估算命中＝不發 Edge request；卡片估算未命中但 Edge cache hit＝有 Edge request、沒有 Google Routes Provider request；Edge cache miss＝才可能產生 Provider request／配額消耗。不能把每次 Edge request 都當成一次 Google Provider 計費。
- M-02 #6 已定案的日本受限 Transit 人工分鐘不是 Google estimate；重整路線時應沿用人工分鐘並跳過該段 Google Routes 查詢，不得覆寫人工欄位或將其偽裝成 Provider cache。

### 原始評估方案（當時 PROPOSED；後續核准與實作結果見追加紀錄）

**1. 時間調整以卡片身分保存已接受／保留的時間**

- 以穩定卡片 ID 而非陣列 index 識別每站的接受狀態。
- 每次手動調整應以目前預覽狀態為基礎增量重算；已接受或明確保留的時間應作為後續計算的固定約束，不可因另一站重新計算而無聲消失。
- 若上游時間變更導致已接受時間與路段可行性衝突，應明確顯示衝突／阻擋原因，交由使用者調整；不得自動清除接受狀態來迴避衝突。
- 未變動站點顯示原時間，例如「維持不變｜到達 HH:mm → 離開 HH:mm」；有變動站點則同時顯示原時間與建議時間。
- 驗收至少涵蓋：先接受後站，再調整前站；先調整前站，再接受後站；同一站多次調整；接受站點因上游變更而不可行；未變動站點的原到達／離開時間顯示。

**2. 排序保存不觸發時間重算**

- 排序儲存只保存卡片順序及必要的舊 Google estimate 失效結果，不呼叫時間調整、不發路線規劃請求、不改寫卡片到達／離開時間。
- 時間變更一律由「調整時間」入口操作。
- 排序成功提示應清楚表示「順序已儲存，原時間未變更」，避免讓使用者誤以為必須再完成時間預覽才能保存順序。
- **已定案（2026-12-10）：** 使用者明確核准移除排序成功後的「預覽新時間」按鈕及專屬 `order-preview` 流程；不再保留為排序後的可選操作。

**3. 新增當日「重整路線」**

- 入口放在每日行程管理列，位於「調整順序」左側；只由使用者明確點擊觸發，不因排序保存或時間調整自動觸發。
- 以當日最終卡片順序，沿用既有交通節點規則建立每一段相鄰路線；使用來源卡片設定的交通方式。
- 跳過未納入交通計算、未確認地點、起訖相同及航班等不符合既有規劃資格的路段。
- 日本受限 Transit 若有合法人工分鐘，保留並使用人工值，不呼叫 Google Routes API；不得覆寫 `manualTravelDurationMinutes`。
- 每段先檢查有效的卡片估算；命中即沿用。未命中才呼叫既有 Route Edge，由 Edge 再檢查共享快取；Edge cache hit 直接採用，只有 cache miss 才進 Provider 流程。
- 成功取得的 Google estimate 寫回該路段來源卡片；整日結果透過既有保存／Pending／CAS 管線保存，避免逐段獨立保存造成中間狀態。
- 部分路段失敗時，保留成功結果並明確標示失敗路段及可再次重整的入口；不得恢復已失效的舊端點估算，也不得因單一路段失敗而丟棄整日成功結果。
- 必須沿用既有 managed Trip Lease、revision／rebase 與保存競態保護；路線重整不修改卡片時間、不自動進入 Time Adjustment。
- 此為使用者主動觸發的「整日路線刷新」，與 ADR-006 的「卡片地點變更後只重估受影響相鄰路段」是不同入口及觸發條件；不改寫 ADR-006 的自動重估範圍、保存時序或驗收條件。優先重用既有 Route Edge／快取，不另建 API 或快取服務。

### 狀態、未完成驗證與下一步

- **原始評估當時狀態：部分決策已 Accepted，其餘仍 PROPOSED。** 當時已 Accepted 的範圍只有移除排序後 `order-preview` 入口／流程；時間調整狀態保留及當日路線重整仍為候選方案。後續追加授權與實作結果見本文件末尾 2026-12-10 追加紀錄。
- 已確認時間調整重算使用原始快照、接受狀態以 index 保存、未變動列缺少原時間顯示、排序保存不自動呼叫時間預覽，以及 Route Edge 具備 cache-first 查詢流程。
- **已完成的核准項目（2026-12-10）：** 移除排序成功後「預覽新時間」按鈕及專屬 `order-preview` state／啟動流程；排序成功提示改為說明原到達／離開時間不變，時間變更請使用獨立「調整時間」。一般 Time Adjustment 保留，標題、起點選擇、預覽、取消及套用均維持一般調整語意。
- **驗證：** 先將 `verify:v3922-time-preview` 更新為拒絕 `order-preview` 與排序後預覽入口；修正前測試因仍存在按鈕而按預期 FAIL。修改完成後 `npm run verify:v3922-time-preview` PASS；完整 `npm run build` PASS（含專案既有驗證鏈、TypeScript、Vite production build、PWA precache 66 entries 及 postbuild security／weather bundle checks）；`git diff --check` PASS。執行環境為公司主機 TPEPC-TM7503-01，Node v22.23.2／npm 10.9.8。
- 原本實作階段未修改 DB／Edge／Secrets，未部署、未 commit／push；未進行 Android／手機實機驗收。其後使用者於 2026-12-10 另行要求將本次變更訂為 V3.11.27 並進行標準發布流程，發布授權依 `docs/08_開發規範.md` 第十四節執行，僅涵蓋已核准的排序後 `order-preview` 移除。
- **V3.11.27 當時已核准的產品實作範圍：** 移除排序成功後的「預覽新時間」入口及專屬 `order-preview` 模式；一般「調整時間」功能維持原樣。時間調整狀態保留及當日路線重整兩項需求後續已另行核准，見本文件末尾追加紀錄。

## 2026-12-10 — V3.11.27 一般 Patch 正式發布紀錄

- **版本設定：** `3.11.27`；上一版 `3.11.26`；最低支援版本 `3.9.27`；`forceUpdate=false`。Release notes 僅記錄排序後預覽入口／流程移除、排序不改變到達／離開時間，以及保留獨立 Time Adjustment。
- **驗證：** `npm run verify:release-history` PASS；`npm run verify:v3922-time-preview` PASS；全專案 `npm run lint` PASS；`npm run verify:docs-links` PASS（194 份 Markdown／495 個本地目標）；完整 `npm run build` PASS（既有 regression、前端／Node TypeScript、Vite 8.0.16／1949 modules、PWA precache 66 entries／6967.24 KiB、browser-security／weather-bundle postbuild）。`npm run deploy` 的 predeploy build 再次 PASS，部署命令回報 `Published`。
- **Git／部署證據：** source commit `982d7976f794617b83be0d307fbfc27055a94271`；annotated tag `v3.11.27`（tag object `59801ef595a206aff0af940fd8c64b1a2daf64a5`）已推送，指向 source commit。GitHub Pages artifact commit `e04035fa6c5a00fa74e5a748502b399e4c02bdc6`。公開網址 `https://ghub-howard29.github.io/Travel-Companion/`：首頁、`app-version.json`、`sw.js`、`manifest.webmanifest`、`ios-standalone.js` 及首頁引用 JS／CSS 均 HTTP 200；公開 metadata `3.11.27`／`2026-12-10`／minimumSupportedVersion=`3.9.27`／forceUpdate=false。dist 67 個檔案全部 HTTP 200；文字資產正規化 CRLF／LF 後與本機產物一致，二進位資產 SHA-256 相符；manifest 另行核對內容一致。
- **正式環境影響：** 無 Edge Function source 變更，`travel-route` 維持 ACTIVE v30、`weather-forecast` 維持 ACTIVE v23；無 DB migration／schema／正式資料／Secrets／Cron／Google API quota 變更。Android／手機實機驗收尚未執行；公開 smoke 不等同 Android 實機或完整端到端驗收。
- **產品範圍：** 僅移除排序成功後的「預覽新時間」入口及專屬 `order-preview` 流程；一般 Time Adjustment 保留。時間調整狀態保留及當日路線重整仍為 PROPOSED，未納入 V3.11.27。

## 2026-12-10 — 追加授權：時間調整狀態保留／當日路線重整

- **授權依據：** 使用者於 2026-12-10 明確同意接續完成上述兩項功能的必要評估、補足必要決策確認，並在確認後實作、測試及記錄。原 2026-12-10 評估中的「尚未取得實作授權」狀態自本紀錄起更新；V3.11.27 已發布內容不回溯變更。
- **核准範圍：** (A) 一般 Time Adjustment 的接受／手動時間保留及原時間核對；(B) 每日行程管理列新增「重整路線」。不包含排序後時間預覽、不修改 ADR-006 的自動重估範圍、不新增資料庫／Edge／Secrets。當時未包含正式部署、版本發布或 Git commit／push；使用者其後另行授權 V3.11.28 標準發布流程，詳見本文件末尾發布紀錄。

### A. Time Adjustment 狀態保留

- 以穩定卡片 ID 管理每站接受時間與手動調整時間，不再以陣列 index 管理接受狀態。
- 手動調整後以目前預覽結果作為下一次增量計算基準；手動設定的到達／離開時間與使用者接受的時間均成為固定時間約束。
- 上游變更後，若新路段最早可到達時間不晚於固定時間，保留固定站點原到達／離開時間並以其離開時間繼續計算；若最早可到達時間晚於固定時間，明確阻擋並列出衝突站點，不得覆蓋固定時間。
- 使用者可明確取消接受／手動保留；手動調整仍須逐站接受後才能 Apply。修改某站本身時，只解除該站原接受狀態並更新該站手動固定時間，不清除其他站的固定時間。
- 未變動站點顯示「維持不變｜到達 HH:mm → 離開 HH:mm」；變動站點同時顯示原時間與建議時間。

### B. 每日「重整路線」

- 入口位於每日行程管理列「調整順序」左側，只由使用者明確點擊觸發。
- 依當日最終卡片順序與既有交通節點規則處理相鄰路段，沿用來源卡片交通方式；跳過未納入交通計算、未確認地點、起訖相同及航班等不合資格路段。
- 優先檢查有效卡片估算；未命中才呼叫既有 `requestTravelEstimate()`／Route Edge，由 Edge 再使用既有共享快取。日本受限 Transit 若有合法人工分鐘，保留人工值並跳過該段 Provider 查詢。
- 路段逐段處理；部分失敗時保留成功結果、清除失效舊估算，明確列出失敗路段並提供再次重整。整日結果只經既有 `onSaveTripDetail()` 保存一次，沿用 managed Trip Lease、revision／rebase 及既有 Pending／CAS 管線。
- 不改寫卡片到達／離開時間，不自動啟動 Time Adjustment，也不因排序保存而觸發。

### 實作與驗證狀態

- **實作狀態：已完成。** `src/utils/itineraryTimeAdjustment.ts` 與 `src/components/ItineraryPage.tsx` 已改為依穩定卡片 ID 保留接受／手動固定時間，使用目前預覽結果增量計算；可行時維持固定時間，不可行時顯示 blocker，並提供取消固定時間入口。未變動站點已顯示原到達／離開時間。每日路線重整由 `src/utils/itineraryRouteRefresh.ts` 執行，管理列入口位於「調整順序」左側，結果透過既有保存管線一次保存。
- **驗證：** `npm run verify:v370-time-adjustment` PASS；`npm run verify:itinerary-route-refresh` PASS（有效卡片快取優先、人工 Transit 不呼叫 Provider、無效路段略過、部分失敗保留成功並清除失效估算）；`npm run verify:v3922-time-preview` PASS；`npm run lint` PASS；`npm run verify:docs-links` PASS（194 份 Markdown／495 個本地目標）；`npm run build` PASS（全專案 regression、前端／Node TypeScript、Vite 8.0.16／1950 modules、PWA precache 66 entries／6973.90 KiB、browser-security／weather-bundle postbuild）；`git diff --check` PASS。
- **發布狀態：** V3.11.28 已完成 source commit／push、`main` fast-forward／push、annotated tag `v3.11.28` 及 GitHub Pages 正式部署。未修改正式 DB／Edge／Secrets，未新增 migration／schema／正式資料／Cron／Google API quota；`travel-route` 維持 ACTIVE v30、`weather-forecast` 維持 ACTIVE v23。Android／手機實機驗收尚未執行，仍列部署後待驗。

## 2026-12-10 — V3.11.28 一般 Patch 正式發布紀錄

- **版本設定：** `3.11.28`；上一版 `3.11.27`；最低支援版本 `3.9.27`；`forceUpdate=false`。Release notes 記錄 Time Adjustment 接受／手動時間保留、未變動站點原時間顯示，以及每日「重整路線」；路線重整不修改卡片時間、不自動啟動 Time Adjustment。
- **驗證：** `npm run verify:release-history` PASS；`npm run verify:v370-time-adjustment` PASS；`npm run verify:itinerary-route-refresh` PASS；`npm run verify:v3922-time-preview` PASS；全專案 `npm run lint` PASS；`npm run verify:docs-links` PASS（194 份 Markdown／495 個本地目標）；完整 `npm run build` PASS（全專案 regression、前端／Node TypeScript、Vite 8.0.16／1950 modules、PWA precache 66 entries／6973.90 KiB、browser-security／weather-bundle postbuild）；`git diff --check` PASS。`npm run deploy` predeploy build 再次 PASS，部署命令回報 `Published`。
- **Git／部署證據：** source commit `bb6086fd4b4af32af2501215f546277bff52e837`；annotated tag `v3.11.28`（tag object `c22b71f39447a62dd74c1de895d4467a583ea6d5`）已推送並指向 source commit。`develop`、`main`、`origin/develop`、`origin/main` 均指向 source commit。GitHub Pages artifact commit `015de9c9c07140bf191789efe147832c8954739e`。公開網址 `https://ghub-howard29.github.io/Travel-Companion/` 的首頁、`app-version.json`、`sw.js`、`manifest.webmanifest`、`ios-standalone.js` 及 dist 67 個檔案全部 HTTP 200；67/67 產物內容比對一致，文字資產以 CRLF／LF 正規化後比對。
- **正式環境影響：** 無 Edge Function source 變更，`travel-route` 維持 ACTIVE v30、`weather-forecast` 維持 ACTIVE v23；無 DB migration／schema／正式資料／Secrets／Cron／Google API quota 變更。公開 metadata 為 `3.11.28`／`2026-12-10`／minimumSupportedVersion=`3.9.27`／forceUpdate=false。Android／手機實機驗收尚未執行；公開 smoke 不等同 Android 實機或完整端到端驗收。

### 2026-12-19 — MAPCODE 技術評估優先序更正（CORRECTED / PROPOSED）

**更正原因**
- 使用者指出前一版把 Bespired 本地演算法排在第一順位，偏重自行開發便利性，與「先重用既有技術，再驗證準確性；自行開發最後考慮」的目標不符。
- 本節更正同日先前提出的優先序；保留舊紀錄作為決策沿革，但舊版「本地 JS／Node.js 優先」不再是目前評估順序。

**目前評估優先順序**
1. **zenkuni：Google Maps to Mapcode Converter。** 第一個檢查既有完成品；其公開說明描述由 Google Maps 座標開啟 Mapion，操作右鍵選單並擷取 MAPCODE。先取得並檢查完整原始檔／ZIP、manifest 權限、資料流程、外部依賴、授權及 Mapion 自動化使用條款，確認能否直接沿用。文章描述不等於原始碼已檢查，也不等於 Mapion 授權。
2. **Mapion 新版 `/m2/` 網站。** 研究能否以正常、低頻 HTTP 或網站既有前端功能取得數字 MAPCODE；優先確認是否存在可合法重用的既有功能，不把未文件化 endpoint 當成正式 API。
3. **acgotaku/japan-mapcode。** 檢查現成 Chrome Extension 的完整查詢流程、原始碼、依賴服務及 MIT 授權範圍；README 指向 japanmapcode.com，不能假設它使用 Mapion 或與 zenkuni 相同技術。
4. **其他既有查詢服務／程式。** Japan Mapcode、Mappu、Saibara 等作為現成查詢與交叉驗證來源；逐一確認可用性、使用條款及是否能穩定取得同一格式的 DENSO 數字碼。
5. **既有演算法直接重用。** 若前述網站／擴充功能包含可獨立執行、授權允許且不依賴瀏覽器 DOM 的既有運算模組，再評估直接重用；不因看得到程式碼就自行重寫。
6. **自行開發轉換演算法。** 僅在現成方案無法滿足準確性、穩定性、合法使用或既有執行環境需求時才考慮。Bespired、Saibara 等可作為研究與比對資料，但不得將其輸出直接視為權威正確答案，也不得預設自行實作會比既有方案準確。

**準確性驗證原則**
- 所有候選以相同 WGS84 latitude／longitude 測試向量比較；地址地理編碼差異不得混入演算法比對。
- 先確認 DENSO 日本車載數字 MAPCODE 格式，再比較基本數字碼及 `*xx`／HR 擴展；涵蓋一般地點、離島、Zone 邊界及可能多 Zone 命中位置。
- 候選結果不一致時，以 DENSO 官方可查證碼值或其他可信且可獨立核對的參考資料追查；多個第三方演算法彼此一致仍不等於官方正確。
- 需記錄每個候選的原始輸入、結果、重現方式、版本、授權、依賴、錯誤及邊界行為。單一樣本相符不構成準確性驗收。

**既有證據與限制**
- zenkuni 文章描述 Chrome Extension 操作 Mapion 右鍵選單取得 MAPCODE，並提醒短時間大量存取會增加服務負載；目前尚未檢查 ZIP 原始碼及其授權。
- Mapion 舊版 `SendMobile_map.html` 查詢端點已實測 HTTP 404；這只證明舊端點失效，不代表新版 `/m2/` 沒有 MAPCODE 功能。
- Mapion 新版 `/m2/` 已確認頁面可載入，但前端 bundle 的 MAPCODE 模組尚未獨立定位及驗證。
- `acgotaku/japan-mapcode` 是獨立的 Chrome Extension／網站查詢路線，README 指向 japanmapcode.com；其服務端點的正式 API 契約及授權仍未確認。
- Bespired 與 Saibara 僅為候選實作／參考來源；其程式授權、引用資料授權、Zone 覆蓋及碼值正確性必須分開確認。

**維持不變的約束**
- 預算 NT$0，不新增付費 API、雲端主機、資料庫服務或瀏覽器服務；優先使用既有程式及執行環境。
- 轉換依既有地點設定／保存時機觸發；使用者提出每分鐘最多一次的請求節奏上限，但仍須遵守來源服務條款與合理使用限制，不得以低頻為由推定已獲授權。
- 不新增座標快照、MAPCODE 專用座標快取或跨使用者座標快取；成功後只保存 MAPCODE 數值。既有 §6 Accepted 產品行為不因本次技術排序更正而改變。
- 本節僅更正評估順序，狀態仍為 PROPOSED；不代表選定任何方案或授權程式、測試、DB、Secrets、Edge Function、部署及 Git commit／push。

參考來源：
- zenkuni Google Maps to Mapcode Converter 說明：https://note.com/zenkuni/n/nc49a0e6eac09
- acgotaku/japan-mapcode：https://github.com/acgotaku/japan-mapcode
- Bespired/mapcode：https://github.com/bespired/mapcode
- Mapion MAPCODE 查詢說明：https://help.mapion.co.jp/search/mapcode.html
### 2026-12-19 — Tokyo Datum、*xx 精度語意與 Mapion 授權核對（PROPOSED；初步結論）

**Tokyo Datum／WGS84**
- Mapion /m2/ bundle 先前實際讀到的轉換為 EPSG:4326 → EPSG:4301，使用 towgs84=-146.414,507.337,680.507,0,0,0,0。
- EPSG:4301 定義確認其基準為 Tokyo Datum、Bessel 1841 橢球；公開 CRS 定義列出相同七參數。EPSG 另列 Tokyo → WGS84 geocentric translation，前三項為 -146.414、507.337、680.507 m。這支持 Mapion 使用可辨識的 Tokyo Datum 轉換參數。
- Saibara 頁面確認其自行推定程式以 WGS84 與日本測地系（Bessel）分別處理座標，並假設輸入點高度為 0 m；但未公開與 Mapion 相同的完整參數、運算順序或原始碼。因此不能宣稱兩者採用完全相同的 datum transformation。
- 尚未完成：以同一 WGS84 fixture，分別套用可追溯的 EPSG:4326／EPSG:4301 轉換前後，對照 Bespired 基本碼變化；另須確認轉換方向、軸序及高度假設。EPSG CRS 定義不是 DENSO MAPCODE 演算法規格。

**基本碼與 HR 後綴**
- DENSO 官方資料確認基本 unit 約 30 m × 30 m；支援 High Resolution Expansion 的機種可進一步定位至約 3 m × 3 m 的 S core。Posting Policy 確認 HR 格式需要輸入 * 及後綴。
- Saibara 明確說明：只使用基本 MAPCODE 時，其程式將擴展部視為 *00（該區域中心）；Mapion 顯示／反解時採 *55（該區域西南角）。這是 Saibara 對兩套工具行為的說明，不是 DENSO 公布的完整 *xx 編碼規格。
- 比對必須分層：先比較 zone／block／unit 基本數字碼，再比較 HR S-core 後綴。基本碼相同而 *xx 不同，不能直接判定基本位置演算法錯誤；基本碼不同仍是實質差異，不能用中心／西南角慣例解釋。
- 五點結果中，高松基本碼相同而後綴不同；東京、琴平、松山及四國山區的基本碼也不同。因此 *xx 慣例只能解釋部分差異，不能解釋 Bespired 5/5 全部輸出不同。

**Mapion 程式／資料重用權限**
- Mapion 現行使用規約適用於網站及應用程式的所有服務使用者。第 10 條將地圖、文字、照片、影像、音訊等內容素材的權利歸屬 Mapion 或相關第三方；除規約明列的個人端末使用／保存及私用範圍外，未經權利人許可不得複製、改作、傳送或二次利用。
- 第 12 條第 4 款明列禁止對內容素材進行 reverse engineering、decompilation、disassembly 或類似行為。Mapion /m2/ bundle 中的混淆程式與 Mn.Area 區域資料沒有獨立授權文件；目前沒有證據允許將其抽離、改寫、重新散布或嵌入 Travel-Companion。
- **停止把 Mapion bundle／Area 表抽離成產品依賴的路線。** 除非 Mapion／相關權利人以書面明確授權，否則不得再以反編譯、複製程式或資料的方式完成獨立 Node 模組。一般瀏覽器人工查詢可繼續作低頻比對參考，但不等於取得自動化擷取、批次查詢或 API 整合權。
- Mapion Biz 公開 API 目錄列有地圖顯示、地理編碼、路線等服務，但未見 MAPCODE 座標轉換項目；目前沒有證據顯示其標準企業 API 契約包含 DENSO 數字 MAPCODE。

**Saibara／Bespired／現成工具**
- Saibara Convert GEO 公開頁面聲明其 MAPCODE 演算法是作者依公開資訊自行分析、解釋及推定，非 DENSO 技術授權；結果完全不保證，Zone 0–1161 以外仍有未完整掌握的範圍，並可能未經通知變更。頁面提供人工輸入介面，但未提供可確認的獨立套件授權或可再散布原始碼。
- Bespired repository 的 MIT LICENSE 只涵蓋該 repository 中受其授權的程式碼；不代表 DENSO 演算法／資料、其他致謝來源或商標取得授權。其五點同點比較及琴平雙 Zone 第一筆命中風險仍未解決。
- zenkuni 是 Mapion UI 自動化流程，不是獨立演算法；ZIP 未見明確授權，且 Mapion 使用規約不支持未經許可的程式／內容素材反向工程或二次利用。不得把 Extension 可操作當成整合授權。
- 目前沒有任何已檢查候選同時滿足：可在現有 Node 環境獨立執行、DENSO 數字碼／HR 正確性有可信驗證、程式與資料均有可重用授權、零新增費用及可維護性。

**初步結論與唯一 Next Move**
1. Tokyo Datum 是目前可確認的關鍵差異來源之一；EPSG:4301 的 Bessel 1841 與 Mapion 所用轉換參數可由公開 CRS 定義交叉驗證。但尚未證明 Bespired／Saibara 的轉換方向、參數與精度處理完全一致。
2. *xx 的中心／西南角差異已找到 Saibara 的明確說明；需與基本數字碼分開比較。它不能解釋四個 fixture 的基本碼差異。
3. Mapion bundle／Area 資料未取得重用許可，且現行條款明列反向工程及未授權二次利用限制；不再沿此路線抽離或重製其程式／資料。
4. **目前沒有任何候選通過正式採用門檻；Bespired 不採用，Mapion 不作程式／資料依賴，Saibara 只保留人工交叉參考，zenkuni 不作產品整合。**
5. 唯一下一步：在不複製 Mapion 程式／資料的前提下，使用可合法取得的 EPSG 轉換工具與相同 WGS84 fixture，驗證 Tokyo Datum 轉換對 Bespired 基本碼的影響；並以 Saibara 人工輸出分開核對基本碼與 *xx。若基本碼仍不一致，維持無可採用方案，不自行開發演算法，除非使用者另行授權評估該路線。

本輪僅新增研究證據與限制紀錄；未修改應用程式、測試、DB、Schema、Secrets、Edge Function 或部署，未執行 commit／push。

來源：
- EPSG:4301 Tokyo CRS：https://epsg.io/4301
- EPSG:15484 Tokyo to WGS 84：https://epsg.io/15484
- Saibara Convert GEO（測地系與 *00／*55 說明）：https://tmy.skr.jp/map/convgeo.cgi
- DENSO MAPCODE 結構與精度：https://www.denso-solution.com/mapcode/en/whats.html
- DENSO Posting Policy：https://www.denso-solution.com/mapcode/en/ad.html
- Mapion 使用規約：https://help.mapion.co.jp/smp/info/terms.html
- Mapion 地圖著作權說明：https://help.mapion.co.jp/faq/map/author.html
- Mapion Biz API 服務目錄：https://www.mapion.co.jp/sales/service/api/


### 2026-12-19 — Mapion 服務查詢入口、輸入能力與 Travel-Companion 資料對接評估（PROPOSED；新優先序）

**本輪方向更正**
- 使用者指出前一輪把研究重心放在選擇／自行建立轉換器，順序不合理；應先研究既有服務商能否透過正常查詢介面取得 MAPCODE，再評估本專案可提交的資料、查詢命中率及合法通訊方式。
- 本節取代同日「Tokyo Datum、*xx 精度語意與 Mapion 授權核對」段落中原列的唯一 Next Move（先以 EPSG fixture 追查 Bespired）。歷史證據及停止抽離 Mapion bundle／Area 資料的限制仍有效；不再把 Bespired datum 測試列為目前第一順位。
- 只調整研究順序，不改 §6 Accepted 產品行為，不代表授權呼叫未文件化 endpoint、擷取網站內容、修改程式或整合服務。

**Mapion 官方網站可用的查詢輸入**
- 官方搜尋說明列出：地圖、地址、店家／設施、郵遞區號、車站／路線名稱及 MAPCODE。店家／設施可輸入關鍵字，並可加上查詢區域縮小候選；官方提醒名稱需按實際表記輸入，數字與漢字寫法不同可能找不到。
- 地址搜尋接受日本正式地址；若找不到，會顯示候選地址清單。官方提醒非正式通稱／道路俗稱可能無法搜尋。
- 郵遞區號可用 7 碼或 3 碼查詢，但結果是地址範圍，不能當成精確設施座標。
- 車站／路線名稱可搜尋並開啟車站周邊地圖。
- MAPCODE 查詢說明確認：地圖頁的「＋便利工具 → 地圖 URL」會顯示地圖中心點 MAPCODE；電話帳詳細頁的「詳細情報」也會列出 MAPCODE。
- 電話帳首頁自稱「電話番号検索サービス」，並稱收錄全國約 900 萬筆主要地點的電話、地圖及地址資料；一般搜尋表單直接輸入電話號碼「0877-75-2121」已實測回傳 5 筆琴平町 POI，證明電話反查可用，但同一總機號碼可能對應神社、寶物館、圖書館等多筆記錄，不能視為唯一鍵。
- 官方一般搜尋文件未承諾中文名稱查詢。中文名稱可作為使用者原始文字，但不能假定 Mapion 能準確命中；若有可信日文正式名稱，應另列為測試輸入，不應未驗證就自動翻譯後採用。

**Mapion Biz 公開 API 的輸入與回傳**
- 官方周邊／地標搜尋 API 明確記載：周邊搜尋可用 lat、lon 指定中心座標；可選 radius（1–20,000 公尺，預設 3,000 公尺），也可指定分類及關鍵字。
- API 的 q 搜尋欄位包含名稱／讀音、地址、電話號碼、分類、最近車站及路線名稱；可選類別包含電話帳店家、地標、車站及混合 POI。
- 公開回應範例包含 POI code、名稱、讀音、座標、都道府縣／市區町村、地址、郵遞區號、電話號碼及最近車站。這可用來確認候選地點與座標，但公開範例沒有 MAPCODE 欄位。
- Mapion Biz 公開 API 目錄列有自由文字／最近搜尋、地址目錄、郵遞區號、地標、車站／路線、正反向地理編碼及路線 API；目前公開目錄與範例均未列出座標→DENSO 數字 MAPCODE API，也未證明標準 API 回應會附帶 MAPCODE。
- 商業 API 公開價格為初期費用 JPY 200,000、月費 JPY 50,000（每月最多 100,000 requests）；頁面提供部分 API 30 日試用及申請完整規格。此方案不符合本專案 NT$0 新增費用限制，除非日後使用者另行變更預算。

**輸入能力矩陣（官方文件可證實程度）**

| 輸入 | 網站查詢 | Biz API | 對 TC 的用途／限制 |
|---|---|---|---|
| 日文正式設施名稱 | 支援 | q 名稱欄位 | 適合設施 POI；需以地區上下文消歧 |
| 日文完整地址 | 支援 | q 地址欄位 | 可定位地址，但地址中心不一定等於設施入口／實際導航點 |
| GPS latitude／longitude | 可用座標開啟地圖，再由地圖中心查看 MAPCODE | lat／lon 可做周邊 POI 搜尋 | 最符合 TC 既有 Place ID 轉座標流程；但公開 API 沒有證明會直接回 MAPCODE |
| 郵遞區號 | 支援 | 有郵遞區號搜尋 API | 只能縮小地址區域，精度不足以單獨決定 MAPCODE |
| 車站／路線名稱 | 支援 | 有車站／路線 API | 適用車站 POI；不等於附近景點 |
| 電話號碼 | 一般搜尋表單已實測可反查；0877-75-2121 回傳 5 筆 POI | q 搜尋欄位明列電話號碼 | 僅適用有登錄電話的 POI；同一總機可能對應多筆記錄，不是唯一鍵 |
| 中文名稱 | 官方文件未保證 | 公開文件未保證 | 僅能列為待測輸入，不當成穩定依賴 |

**Travel-Companion 現有資料對接檢查（唯讀 source）**
- ItineraryItem 已保存 title、location 及選用的 place.placeId；ConfirmedPlace 僅持久保存 Google Place ID。卡片目前沒有持久保存 latitude／longitude、日文正式地址或電話號碼欄位。
- 地點搜尋候選 PlaceCandidate 會暫時回傳 placeId、displayName 及選用的 address；目前確認地點時只保存 placeId，候選地址不是既有持久化資料。
- 現有 travel-route Edge 已示範可用 Google Place ID 呼叫 Places Details，FieldMask 取回 location.latitude／location.longitude；既有 Time Zone resolver 亦沿用這個方式取得座標。因此 MAPCODE 研究可把「Place ID → 現有 Google Places Details → WGS84 座標」列為可行資料取得路徑，但本輪不新增呼叫、不擴充保存欄位，也不推定該 API 使用成本／政策可忽略。
- title／location 是使用者輸入文字，語言可能是中文、日文或其他語言；不保證等同 Google Places 的正式日文名稱或地址。若 Mapion 查詢要靠文字，須先驗證其命中正確 POI 的能力；不能只因畫面文字看似相同就視為同一地點。
- 目前可確認 TC 最穩定可供後續取座標的既有識別是 Google Place ID；座標可在需要時重新取得。電話號碼、日文正式名稱及日文完整地址不是目前卡片的必要持久欄位。

**五個共同 fixture 的 Mapion 正常網站人工查詢結果（2026-12-19）**
- 測試方式：使用 Mapion 首頁一般搜尋表單提交日文關鍵字／地址／電話號碼，開啟公開搜尋結果及電話帳詳細頁讀取頁面上顯示的 MAPCODE；未呼叫未文件化 endpoint，未批次擷取或使用 Biz API。
- 比對基準：右鍵選取同一 fixture WGS84 點位取得的既有 Mapion MAPCODE；電話帳詳細頁的 MAPCODE 是服務商對 POI 記錄提供的值，兩者不同不代表 Mapion 自身錯誤，而是需要確認 POI 記錄中心是否就是使用者想導航的點。

| Fixture | 一般搜尋輸入 | 搜尋結果／詳細頁 | 詳細頁 MAPCODE | 同點位 Mapion 既有碼 | 結果 |
|---|---|---|---|---|---|
| TYO-01 東京站周邊 | 東京駅 | 搜尋顯示 15 個車站結果、3,965 個設施結果；東京站詳細頁地址東京都千代田区丸の内 1 | 647 339*68 | 647 380*86 | 不同基本碼；找到正確車站 POI，但 POI 頁不等於指定周邊座標 |
| TAK-01 高松站 ATM 圖心 | 高松駅 ATM | 138 筆結果；第一筆為香川銀行ＪＲ高松駅 ATM，香川県高松市浜ノ町1-243 2階 | 60 635 628*37 | 60 635 628*37 | 完全一致；此筆證明「地區＋設施類別／關鍵字」可命中正確 POI |
| KOT-01 金刀比羅宮候選點 | 金刀比羅宮 | 126 筆結果；第一筆為香川県仲多度郡琴平町琴平892-1，電話 0877-75-2121 | 77 352 613*03 | 77 352 613*02 | 基本碼一致，HR 後綴差 1；POI 中心與 fixture 點不是完全同一位置 |
| MAT-01 松山城天守 | 松山城 | 80 筆結果；第一筆為愛媛県松山市丸之内 | 53 347 065*76 | 53 347 065*78 | 基本碼一致，HR 後綴差 2；搜尋「松山城 天守」反而無結果 |
| SHK-01 姫鶴平周邊候選點 | 姫鶴平 | 2 筆結果；第一筆為愛媛県上浮穴郡久万高原町西谷自然地名 | 666 161 870*75 | 666 160 654*57 | 基本碼不同；命中的是姫鶴平地名 POI，不是指定山區座標 |

**補充輸入測試**
- 公開詳細頁的 POI 中心座標與 fixture 座標差距：TYO 約 274m（35.68134893, 139.76602896）；TAK 約 0.96m（34.35067939, 134.04693391）；KOT 約 2.66m（34.18399403, 133.80941793）；MAT 約 3.51m（33.84552957, 132.76573084）。因此 TAK 頁碼恰好相同、KOT／MAT 只差 HR 後綴、TYO 基本碼不同，均與 POI 中心點相對 fixture 點的位置差異一致；不能把 POI 詳細頁碼視為座標轉換器輸出。
- 高松 ATM 完整地址「香川県高松市浜ノ町1-243 2階」搜尋得到 2 筆設施（香川銀行 ATM、CanDo），證明完整地址能把候選縮小，但同一建物／樓層仍可能有多筆 POI，需再用名稱或類別確認。
- 金刀比羅宮電話「0877-75-2121」可直接搜尋，結果 5 筆，包含金刀比羅宮、寶物館、圖書館、活動會場及社務所；電話反查已實測可用，但同一總機號碼可能關聯多筆設施，不能視為唯一鍵。
- 高松站單獨搜尋「高松駅」會出現多個同名車站，首筆甚至是東京都立川市的高松站；加上「香川県高松市」可縮小區域，但仍可能先回傳車站／巴士站，而非目標 ATM。
- 「松山城 天守」沒有搜尋結果，顯示追加描述詞不一定提升命中率；必須依服務實際索引表記測試，不能假設更長的字串更準。
- **郵遞區號實測（一般網頁表單）：** 輸入 7 碼 `760-0011`，Mapion 回傳 1 筆地址「香川県高松市浜ノ町」，點選後的地圖連結中心為 `34.3471778, 134.0428694`；該中心是町域／地址範圍代表點，不是高松站 ATM 的 fixture 座標。輸入 3 碼 `760`，Mapion 回傳 79 筆結果（首頁 20 筆），包含高松市多個町域，`浜ノ町` 對應 `760-0011`。此結果證實 7 碼可縮小到町域，3 碼僅能列出大量同郵遞區號前綴地區，兩者都不能單獨指定設施入口或導航點。
- **完整地址重測：** 一般搜尋表單輸入 `香川県高松市浜ノ町1-243 2階`，結果仍為 2 筆設施：香川銀行ＪＲ高松駅 ATM 與 CanDo，兩筆地址相同。地址能定位建物／樓層，但不能單獨決定同址內的目標 POI；仍需設施名稱或類別消歧。
- **座標地圖頁重測：** 以既有 TAK-01 WGS84 座標直接開啟 `/m2/15.00/34.350688/134.046934/0/0`，新版 MapLibre 地圖正常載入，頁面顯示地址「香川県高松市浜ノ町１」及周邊車站；本次瀏覽器操作尚未成功從右鍵選單讀出中心 MAPCODE，因此本次只確認座標定位頁可正常載入，不把它記為新的一筆座標取碼成功。既有五點右鍵 MAPCODE fixture 結果仍沿用前述紀錄。

**實測後結論**
1. 對有登錄的店家／設施，完整日文地址＋具體設施名稱／類別，是目前五點中最有希望的文字查詢組合；TAK-01 已得到完全相同的 MAPCODE，但這是單一成功樣本，不能推論普遍準確率。
2. 電話號碼確實可由一般搜尋表單查詢，但可能回傳同一電話號碼下的多個 POI；它適合作為輔助辨識欄位，不適合作為唯一識別。
3. 只有地點名稱時，搜尋可找到正確 POI，但候選數量及同名歧義很高；加上都道府縣／市町村可縮小範圍，仍需核對 POI 類型、地址及地圖位置。
4. 大範圍自然地名（姫鶴平）及周邊任意座標（東京站周邊）顯示，POI 詳細頁 MAPCODE 可能與使用者指定的實際座標點不同。若產品需求是保存「這個座標點」而非「這個設施 POI」，應以座標定位地圖中心為基準，不可直接用設施頁的 MAPCODE 取代。
5. KOT-01、MAT-01 的 POI 詳細頁與右鍵點位基本碼一致但 HR 後綴不同；這只能說 POI 位置落在相鄰／不同 HR 子格，不能當成完全相同點位。
6. 因此目前排序是：精確 WGS84 座標定位（點位語意最佳，但自動化合法取碼介面未確認）＞完整日文地址＋設施名稱／類別（已見成功樣本）＞電話號碼（商業 POI 輔助辨識）＞單獨地名／車站名稱（歧義較高）＞郵遞區號（只縮小區域）。此排序是本輪樣本的工程判斷，不是統計準確率結論。

**HTTP 模擬、網頁擷取與授權界線**
- 「模擬一般網頁通訊」是傳輸方式，不是獨立授權類型。直接向公開頁面送出正常 HTTP request，與讀取／擷取其回應內容、呼叫未文件化內部 endpoint、複製內容素材，是不同層次，必須分開評估。
- **已驗證公開 POI 詳細頁可直接 GET 讀取：** Mapion 一般搜尋表單使用 GET，搜尋結果會連到公開電話帳詳細頁。以 TAK-01 的「香川銀行ＪＲ高松駅 ATM」詳細頁為例，直接讀取 URL https://www.mapion.co.jp/phonebook/M18004/37201/ILSP0000445524_ipclm/ ，回應頁面包含 MAPCODE 60 635 628*37，並在地圖初始化資料中包含 lat=34.35067939、lon=134.04693391；與 fixture 座標 34.35068800、134.04693400 幾乎相同。這證明不開啟互動式瀏覽器，也能以公開詳細頁 GET 取得該 POI 的 MAPCODE 與座標；但它只是網站頁面，不是正式 API 規格或服務承諾。
- 這條 GET 路徑的輸入不是任意座標直接轉換，而是先找到一筆 Mapion POI 詳細頁；POI 的中心座標及 MAPCODE 可能與 TC 想保存的任意座標不同（TYO-01、SHK-01 已出現差異）。因此不能將 POI 詳細頁 GET 等同於已完成任意 WGS84 座標→MAPCODE 轉換。
- 另從 TAK POI 詳細頁的「大きい地図を見る」連結直接 GET 其座標地圖頁（/m2/15.00/34.35067939/134.04693391/0/0?poi=...）；回應只有 iframe 外殼，沒有可直接讀取的 MAPCODE 文字。這表示「任意座標→地圖中心→MAPCODE」仍未找到靜態 GET 可直接取得結果的證據，不能把 POI 頁的成功外推到座標地圖頁。
- Mapion 現行規約第 10 條將地圖、文字等內容素材權利歸屬 Mapion／第三方，僅明列允許的個人端末使用／保存等行為；第 12 條第 4 款禁止對內容素材反向工程、反編譯、反組譯或類似行為，第 12 條亦禁止侵害權利及妨礙服務營運。
- 因此不能推論「HTTP 不開瀏覽器」就自動合法；也不能把網站目前能正常回傳、瀏覽器開發者工具看得到 request、或每分鐘只呼叫一次，當成自動擷取／商業整合授權。未文件化 endpoint 目前沒有穩定性、版本、配額、SLA 或內容再利用契約。
- Mapion Biz 正式 API 是可詢問授權與服務條件的通道，但公開規格沒有 MAPCODE 欄位，且公開費率不符合 NT$0。若要取得 MAPCODE 自動化取值權，須向 ONE COMPATH／Mapion 明確詢問是否有未列於公開目錄的正式 MAPCODE API 或客製服務，並取得書面授權、輸入／輸出規格、費用、配額、SLA 及資料保存／再利用限制。
- 在取得明確許可前，維持低頻人工網站查詢作為比對參考；不自動化抓取 MAPCODE、不呼叫未文件化端點、不抽離 bundle／Area 資料、不使用規避存取限制的方法。

**本輪初步判斷**
1. Mapion 網站端的輸入能力比前輪理解更完整；地址、設施名稱、郵遞區號、車站／路線均有官方說明，地圖中心點亦有官方 MAPCODE 顯示流程。
2. 若 TC 已有 Google Place ID，透過既有 Places Details 取得 WGS84 座標，是比依賴使用者輸入日文地址更穩定的候選輸入路徑；Mapion 地圖頁能以座標定位，但自動取得 MAPCODE 的合法、文件化介面仍未確認。
3. Mapion Biz API 可用座標做周邊 POI 查詢、用 q 查名稱／地址／電話等，卻沒有公開證據顯示它回傳 DENSO MAPCODE；且其公開費率不符合零新增費用條件。因此不能把「Mapion 有企業 API」當成已解決 MAPCODE 轉換。
4. 五個 fixture 的人工網站查詢已完成初步比對：TAK-01 的「高松駅 ATM」POI MAPCODE 與同點位右鍵碼完全一致；KOT-01、MAT-01 基本碼相同但 HR 後綴不同；TYO-01、SHK-01 的 POI 頁碼與指定座標點不同。這證明文字搜尋可以找到 POI，但不能保證 POI MAPCODE 等於使用者指定座標的 MAPCODE。
5. **已找到一條技術上可行、但尚未取得授權的候選路線：** 一般搜尋可導向公開電話帳詳細頁，該頁可直接以 GET 讀取且 HTML 內容包含 MAPCODE 與該 POI 座標；但這不是正式 API 契約，對內容進行自動擷取／產品再利用的許可仍未確認，因此目前仍不得整合。Mapion Biz 公開 API 未顯示 MAPCODE 輸出且價格不符 NT$0；未文件化內部 endpoint 不採用。

**更新後研究順序與唯一 Next Move**
1. 以 TC 的實際需求固定語意：若使用者保存的是一個 WGS84 座標點，MAPCODE 必須對應該座標點；POI 詳細頁的 MAPCODE 只代表該 POI 記錄的位置，不能因名稱相同就取代。
2. 將已驗證的公開電話帳詳細頁 GET 保留為 POI 候選路線：Place ID／日文名稱／地址／電話可協助找出 Mapion POI，再讀取詳細頁的 MAPCODE 與頁面座標；只有當頁面座標與 TC 目標座標符合既定容差時，才可視為同一地點。這仍需服務方授權。
3. 對任意座標路線，下一項人工驗證是逐一確認五筆 fixture 的 Mapion 地圖中心點及官方「＋便利工具 → 地圖 URL」MAPCODE，並與既有右鍵碼比對；目前已知 /m2/{lat},{lon},16 可將地圖定位到指定座標，但尚未證明有可合法自動化取回 MAPCODE 的公開介面。
4. 向 ONE COMPATH／Mapion 詢問是否允許產品以 HTTP GET 讀取公開 POI 詳細頁並擷取 MAPCODE／座標，或是否提供正式 MAPCODE API／客製服務；要求書面授權、規格、費用、配額、SLA 及內容再利用限制。未取得明確許可前，不建立自動化抓取或產品整合。
5. 若服務方不提供可接受的授權／費用，才回到 Bespired／Saibara 或其他本地轉換方案；不得因服務路線受阻就自動授權自行開發。
- 本輪完成官方文件、TC source 與五點人工網站搜尋；另以單筆公開 POI 詳細頁 URL 做 direct GET 讀取，確認回應內容。未呼叫 Mapion Biz API／未文件化 endpoint，未由 TC Node／Edge 執行自動化查詢或批次擷取，未修改程式、測試、DB、Schema、Secrets、Edge Function 或部署，未執行 Git commit／push。

來源：
- Mapion 官方搜尋方式總覽：https://help.mapion.co.jp/
- Mapion 店家／設施名稱搜尋：https://help.mapion.co.jp/search/place.html
- Mapion 地址搜尋：https://help.mapion.co.jp/search/address.html
- Mapion 郵遞區號搜尋：https://help.mapion.co.jp/search/postal.html
- Mapion 車站／路線搜尋：https://help.mapion.co.jp/search/station.html
- Mapion MAPCODE 查詢與地圖中心點顯示：https://help.mapion.co.jp/search/mapcode.html
- Mapion 電話帳首頁（電話番号検索サービス與周邊搜尋表單）：https://www.mapion.co.jp/phonebook/
- TYO-01 東京駅 POI 詳細頁：https://www.mapion.co.jp/phonebook/M06007/13101/ILSP0000660302_ipclm/
- TAK-01 香川銀行ＪＲ高松駅 ATM 詳細頁：https://www.mapion.co.jp/phonebook/M18004/37201/ILSP0000445524_ipclm/
- TAK-01 座標地圖頁（直接 GET 僅回傳 iframe 外殼）：https://www.mapion.co.jp/m2/15.00/34.35067939/134.04693391/0/0?poi=ILSP0000445524_ipclm
- KOT-01 金刀比羅宮詳細頁：https://www.mapion.co.jp/phonebook/M06005/37403/ILSP0000082405_ipclm/
- MAT-01 松山城詳細頁：https://www.mapion.co.jp/phonebook/M06003/38201/ILSP0000083624_ipclm/
- SHK-01 姫鶴平詳細頁：https://www.mapion.co.jp/phonebook/M07008/38386/L0653684/
- Mapion Biz 地圖 API 目錄：https://www.mapion.co.jp/sales/service/api/
- Mapion Biz 周邊／ランドマーク搜尋 API（含 q、lat、lon、radius、回傳欄位與價格）：https://sasp.mapion.co.jp/sales/contents/v1/search_word_spot.html
- Mapion Biz 周邊搜尋 API 詳細參數（含 q 可搜尋電話欄位）：https://mbiz-api-doc.mapion.co.jp/apitop/archives/4055/
- Mapion 現行使用規約：https://help.mapion.co.jp/smp/info/terms.html
- Travel-Companion 現有資料契約：src/types/trip.ts、src/services/travelRouteService.ts、supabase/functions/travel-route/index.ts

### 2026-12-19 — Mapion 查詢輸入補測與授權風險分層修正（PROPOSED；持續研究）

**本輪實測**
- Mapion 首頁一般搜尋表單可切換「全国検索、周辺検索、乗換案内、ドライブルート、郵便番号、マップコード」；一般搜尋使用 GET，郵遞區號搜尋使用 `/s/q={query}/t=zip/`。
- 7 碼郵遞區號 `760-0011` 回傳 1 筆「香川県高松市浜ノ町」；點選後地圖 URL 的中心座標為 `34.3471778,134.0428694`。這是町域／地址範圍定位，不是高松站 ATM 的目標座標。
- 3 碼郵遞區號 `760` 回傳 79 筆結果，首頁顯示 20 筆，涵蓋高松市多個町域；其中浜ノ町對應 760-0011。證實 3 碼只適合粗略縮小區域，不能決定 POI。
- 完整地址 `香川県高松市浜ノ町1-243 2階` 重測回傳 2 筆設施：香川銀行ＪＲ高松駅 ATM、CanDo；兩筆地址完全相同。地址可定位建物／樓層，但仍須名稱或類別辨識同址 POI。
- **五個 WGS84 fixture 的座標直查已完成（5/5）：** 逐一將 fixture 座標帶入 Mapion `/m2/15.00/{lat}/{lon}/0/0` 地圖頁，待地圖載入後觸發該頁 MapLibre 的 contextmenu（地圖右鍵）事件，從 Mapion 自己產生的 popup 讀取中心座標與 MAPCODE。五筆中心座標均與輸入值一致至 6 位小數，MAPCODE 亦全部與既有 Mapion 基準碼完全相同。

  | Fixture | WGS84 latitude, longitude | Mapion popup MAPCODE | 既有基準碼 | 結果 |
  |---|---|---|---|---|
  | TYO-01 東京 | 35.681691, 139.769029 | 647 380*86 | 647 380*86 | 完全一致 |
  | TAK-01 高松 | 34.350688, 134.046934 | 60 635 628*37 | 60 635 628*37 | 完全一致 |
  | KOT-01 琴平 | 34.183997, 133.809390 | 77 352 613*02 | 77 352 613*02 | 完全一致 |
  | MAT-01 松山 | 33.845549, 132.765695 | 53 347 065*78 | 53 347 065*78 | 完全一致 |
  | SHK-01 四國山區 | 33.467509, 132.962500 | 666 160 654*57 | 666 160 654*57 | 完全一致 |

  這是「任意 WGS84 座標 → Mapion 地圖頁 → 地圖中心 MAPCODE」可行的直接證據，不再只是 POI 搜尋或地址反查。此次讀值由 Mapion 正常地圖頁的 contextmenu UI handler 產生 popup；未呼叫 Biz API、未呼叫未文件化 HTTP endpoint，也未自行重算或複製 MAPCODE 演算法。
- **座標頁穩定性補測：** TAK-01 同一座標在 zoom 10、15、18 的地圖頁都回傳 `60 635 628*37`，中心座標不變，顯示本次樣本的 MAPCODE 不受縮放級別影響。
- **高精度座標補測：** 輸入 `34.35067939,134.04693391` 時，當前 MapLibre map center 保留 8 位小數，popup 回傳 `60 635 628*37`；Mapion 將網址路徑正規化為 `34.350679/134.046934`（6 位小數）。重新載入正規化網址後，中心座標變為 6 位小數，但此測試點的 MAPCODE 仍相同。這只證明此樣本不受該次四捨五入影響，不能推論所有格網邊界點都安全。
- **PWA 跨來源讀取測試：** 從 Travel-Companion GitHub Pages origin 對 Mapion `/m2/` 頁面執行一般 `fetch`，瀏覽器回傳 `TypeError: Failed to fetch`；同一 URL 的 HTTP response headers 未見 `Access-Control-Allow-Origin`。將 Mapion 地圖頁放入 iframe 時會觸發 load，且 iframe 存在，但 TC 頁面的 `contentDocument` 為 null，無法直接讀取 Mapion popup DOM。故「純 PWA fetch／iframe 直接讀取 MAPCODE」目前不可行；需評估受控瀏覽器或其他跨來源讀取架構，不能只靠前端 fetch。
- 官方說明確認郵遞區號可輸入 7 碼或 3 碼；地圖頁「＋便利工具 → 地圖 URL」會顯示地圖中心點 MAPCODE。這是網站已公開說明的正常使用流程，不是未文件化 API。

**Travel-Companion 可提供的搜尋資料**
- 主要穩定輸入仍是既有 Google Place ID；現有 Places Details 可在需要時取得 WGS84 latitude／longitude。這應作為座標定位的首選輸入，不必要求卡片額外持久保存日文地址或電話。
- 現有 title／location 可作為 POI 搜尋的輔助文字，但可能是中文或使用者自訂名稱，不保證等於 Mapion 索引的日文正式名稱。
- 若有可取得的日文完整地址，可搭配設施名稱／類別與都道府縣、市町村做消歧；電話只作輔助；郵遞區號只作區域縮小。
- 不應把「查到一筆 POI」直接當成座標轉換成功。必須核對 POI 座標與 TC 目標座標；地址、郵遞區號或名稱命中本身不足以證明同點。

**目前輸入優先序（工程判斷，非統計準確率）**
1. WGS84 latitude／longitude：最符合 TC 實際保存語意；五個共同 fixture 以座標直接開啟 Mapion 地圖頁並觸發頁面右鍵事件，5/5 取得 MAPCODE 且與既有基準完全一致。這是目前最有力的查詢輸入路徑。
2. 日文完整地址＋設施名稱／類別＋地區：適合尋找 POI；已知 TAK-01 成功，但同地址仍可能有多筆 POI。
3. 地名／設施名稱＋都道府縣、市町村：可縮小範圍，但有同名與大量結果歧義。
4. 電話號碼：可輔助商業 POI 識別，但同一總機可能對應多筆記錄。
5. 郵遞區號：7 碼縮至町域、3 碼回傳大量區域，不能定位設施入口或任意座標。

**授權風險分層修正**
- 前一輪把「一般網頁查詢」「公開頁面 GET」「擷取並再利用資料」「抽離或重用網站程式／資料」的風險界線寫得過於接近，容易讓人誤以為正常查詢也必須先取得商業授權；此處予以修正。
- 使用者透過一般公開網頁查詢資料、以正常 HTTP GET 讀取公開頁面，不能僅因為是程式執行就直接判定必須購買 Biz API 或先取得商業授權。這些行為不等同於使用付費企業 API。
- 但「頁面公開可讀」也不代表對其內容可無限制大量擷取、長期保存、重新展示、散布或作為產品資料來源。評估時應依實際操作（頻率、頁面種類、擷取欄位、保存方式、展示／再利用方式）核對當時有效條款及存取限制；不得繞過登入、驗證、存取控制或其他技術限制。
- Mapion 條款對內容素材、反向工程／反編譯等另有規範；這主要影響抽離／重用 bundle、Area 資料或複製網站實作，不應被擴大解讀成一般搜尋或正常讀取公開頁面一律禁止。
- 因此，後續研究可繼續以合理低頻、正常公開介面驗證輸入與輸出能力；在決定把 MAPCODE／頁面資料自動擷取並整合進 Travel-Companion 前，再針對確切使用方式評估條款。此處不預先宣稱已取得產品再利用權，也不以授權問題提前終止技術驗證。

**下一步（更正優先序：先解決 PWA ↔ Mapion 資料交換）**
1. **第一優先：確認可供 PWA 使用的機器可讀資料交換通道。** 必須同時解決座標送出與 DENSO 數字 MAPCODE 回傳；僅能在人工瀏覽器畫面看到 MAPCODE 不算完成。
2. Mapion 官方說明使用者可由地圖頁「＋便利工具 → 地圖URL」查看地圖中心點 MAPCODE；但官方個人／企業網站連結規範明確表示不接受以 frame 方式顯示 Mapion。故 iframe 不應列為產品整合方案；本專案既有跨來源 DOM 不可讀是瀏覽器安全限制，另有官方 frame 使用限制。
3. Mapion 官方公開的 Mapion Biz API 產品頁列出地圖顯示、地圖資訊搜尋、地址／郵遞區號、路線及經緯度轉換等服務，但公開頁面未列出 DENSO 數字 MAPCODE 座標轉換 API。不可把一般地圖 API 或地理編碼 API 誤認為 MAPCODE API。
4. OpenChatX Home 現有受控 Chrome 工具可操作該主機的瀏覽器 DOM；這是研究／人工代理工具，不是部署在 Travel-Companion PWA 的 runtime。它不能直接成為每位 PWA 使用者的資料交換通道；若要以瀏覽器擴充功能橋接，需另行評估使用者端安裝、權限、手機相容性及資料回傳機制。
5. Mapcode Foundation 公開 REST API 雖提供座標→JSON 的直接交換介面，但回傳的是 Foundation 英數字 Mapcode，已確認不等同日本車機使用的 DENSO 數字 MAPCODE，因此不是本功能可直接採用的替代 API。
6. 依序檢查：是否有 Mapion 官方／可用的數字 MAPCODE 機器介面；是否能以現有允許的正常網頁互動建立可控的資料回傳橋接；若兩者都不可行，再比較本地演算法路線。完成資料交換可行性判斷前，暫停格網邊界精度延伸測試及其他次要輸入方式研究。
7. 維持 NT$0 新增費用、每地點保存時最多一次轉換；不呼叫付費 Biz API、不安裝新套件、不批次掃描網站。

**本輪界線**
- 僅核對 Mapion 官方說明、官方連結／frame 政策、Mapion Biz 公開 API 服務目錄及現有 OpenChatX 受控瀏覽器能力；未呼叫 Mapion Biz API、未呼叫未文件化內部 endpoint、未批次擷取。
- 未修改應用程式、測試、資料庫、Schema、Secrets、Edge Function 或部署；未執行 Git commit／push。

來源：
- Mapion 官方 MAPCODE 查詢說明：https://help.mapion.co.jp/search/mapcode.html
- Mapion 官方地圖中心點與地圖 URL 說明：https://help.mapion.co.jp/map/fs/other.html
- Mapion 個人網站連結規範（明確不接受 frame 顯示）：https://help.mapion.co.jp/link/indivisual.html
- Mapion 企業／團體連結規範：https://help.mapion.co.jp/link/company.html
- Mapion Biz 公開 API 服務目錄：https://www.mapion.co.jp/sales/service/api/
- Mapion Biz API 範例：https://www.mapion.co.jp/sales/service/api/sample/
- Mapion 首頁一般搜尋表單：https://www.mapion.co.jp/
- Mapion 現行使用規約：https://help.mapion.co.jp/smp/info/terms.html

### 2026-12-19 — Mapion 新版 MAPCODE 產生機制確認（資料交換調查）

**結論：Mapion 新版 `/m2/` 的 DENSO 數字 MAPCODE 是由瀏覽器端 JavaScript 計算，不是呼叫一個 MAPCODE HTTP API 再接收結果。** 這修正了前一輪「可能還有未找到的 Mapion MAPCODE endpoint」的假設。

**實際證據：**
- 以受控 Chrome 開啟高松座標頁：`https://www.mapion.co.jp/m2/15.00/34.350688/134.046934/0/0`；目前載入的前端 bundle 為 `https://www.mapion.co.jp/m2/static/js/main.dca71190.js`。
- 讀取該頁實際載入的 bundle，找到 `function vs(e,t)`：預設輸出精度參數為 9；先以 Proj4 將 WGS84 `EPSG:4326` 轉為 Tokyo Datum `EPSG:4301`，再將座標換算成角秒（向下取至 0.001 秒），依內嵌 `Mn.Area` 區域表找出區域索引，計算 30 秒格網碼及 `*xx` 子格網尾碼，最後組成數字 MAPCODE 字串。
- `Mn.Area` 與轉換函式都存在於下載的前端 bundle；這段 MAPCODE 產生流程沒有對應的 fetch／XHR／JSONP 呼叫。當前頁面 Network resource 可見 POI、ReverseGeocoder、地圖圖磚、天氣及高程等請求，但沒有 MAPCODE request。這表示 MAPCODE 是頁面本機計算結果，不是漏抓到一個 MAPCODE response。
- 目前實際操作右鍵尚未成功在新版頁面顯示 popup，因此本輪沒有宣稱已由 UI 讀出新的 MAPCODE 樣本；但前端函式本身已足以確認計算是在 client-side 執行。舊版／先前五點 5/5 的結果仍保留為既有證據，不把它冒充為本輪新版 UI 的重新驗收。
- 同一 bundle 的 popup 建構程式會先顯示「マップコード 計算中...」，再直接呼叫 `vs(lat,lng)`，將結果寫入 popup 節點的 `data-mapcode` attribute；點擊複製時才從該 DOM attribute 取值。這是可辨識的頁面資料出口，但只存在於 Mapion 自己的頁面 DOM。

**對 PWA ↔ Mapion 資料交換的影響：**
1. PWA 直接 fetch Mapion 頁面仍受 CORS 阻擋；即使載入頁面，iframe 也無法讓 PWA 讀取跨來源 DOM，且 Mapion 官方規範不接受 frame 顯示。因此不能把 `vs()` 當作 PWA 可直接呼叫的 API。
2. 目前未找到 Mapion 對外公開的 machine-readable MAPCODE API；新版頁面實際證據進一步顯示，MAPCODE 本身不需要 server request。
3. **瀏覽器擴充功能橋接在技術上有明確可行點：** 使用者端 extension 可在 Mapion 頁面內讀取 popup 的 `data-mapcode`，再透過 extension messaging／`window.postMessage` 將數字 MAPCODE 傳回 PWA；PWA 可將座標放進 Mapion URL 作為輸入。但這需要使用者安裝 extension、授予網站權限並維持頁面互動；一般 Android Chrome／手機 PWA 不能假定支援此 extension，因此不能視為全平台產品解法。
4. OpenChatX Home 受控 Chrome 只能證明研究主機能操作頁面，不會自動替每位 PWA 使用者提供 extension 或回傳通道。
5. Mapion bundle 的程式及 `Mn.Area` 資料屬網站自身實作。一般正常公開頁面查詢不等於未授權，但若要抽離、複製或重新使用其程式／資料，需另外核對使用規約及權利；本輪沒有複製該 bundle、區域表或把它納入專案。

**新增候選：Japan Mapcode 第三方 JSON API（尚未核准採用）**
- 第三方 GitHub Gist 曾記錄舊 DENSO 網域 `post.denso-communications.jp/dn/navicon_start.php` 可用 POST 座標取得 HTML MAPCODE；但本輪直接開啟該網址時，已導向「網域出售中」頁面，舊端點不可視為現行可用服務。這是第三方歷史紀錄，不是 DENSO 官方 API 文件。
- 同一 Gist 提及 `japanmapcode.com`。本輪實際開啟其現行網站，讀取其前端 JavaScript，確認 API base URL 為 `https://api.japanmapcode.com`，座標轉換路徑為 `GET /mapcode?lat={latitude}&lng={longitude}`。
- 從 Japan Mapcode 網站自身 origin 呼叫該 endpoint 成功，HTTP 200 JSON 回應格式為 `{success:true,data:{mapcode:"3 434 300*71"}}`；回傳為 DENSO 數字型 MAPCODE 格式（數字分組及 `*xx`），不是 Mapcode Foundation 的英數字格式。另以網站公開的高千穗峽與萬座毛頁面座標交叉測試，API 分別回傳 `330 711 671*87`、`206 312 128*16`，與網站公開頁面顯示的 MAPCODE 完全一致。這證明 API 與該網站自身顯示流程一致，但尚未與 Mapion／DENSO 官方獨立基準或本專案五個共同 fixture 逐一核對，也不代表服務 SLA／正式可用性。
- 從 Travel-Companion PWA origin `https://ghub-howard29.github.io/Travel-Companion/` 直接 fetch 同一 API 時，瀏覽器回報 `TypeError: Failed to fetch`。檢查 PWA 的 CSP meta policy，`connect-src` 只允許 `'self'`、Supabase、上傳圖片來源，未包含 `https://api.japanmapcode.com`；Network resource 也沒有產生該 API request，因此**PWA 當前失敗的直接原因已確認是 CSP connect-src 阻擋**，不是已證實的 CORS response。
- 為分離 CSP 與 CORS，再從沒有相同 CSP 限制的 `https://example.com` 頁面呼叫同一 API，仍回報 `TypeError: Failed to fetch`；從 `https://japanmapcode.com` 自身 origin 則 HTTP 200。這表示 API 很可能另有 origin/CORS 限制，但本輪未取得原始 response header，尚不能斷言其精確 allowlist。即使未來把 API 網域加入 PWA CSP，也不能假定 browser fetch 就會成功。
- Japan Mapcode 隱私政策最後更新 2026-07-14，明列使用者輸入的地點、座標及 MAPCODE 搜尋詞會用於服務改善與統計；另有 IP abuse／crawl detection、GA4 及 Google AdSense。若由本專案呼叫 API，必須把旅程地點座標傳給第三方服務；不可把政策中「不傳送精確位置」的敘述誤解為不包含使用者主動輸入的座標查詢。
- 本輪未找到該 API 的公開 developer documentation、明確 rate limit、SLA、費用／商用條款或正式支援承諾。網站可正常使用、API 回傳 JSON，不等於允許第三方 PWA 長期直接整合；需先查明服務營運者條款與資料處理政策。

**目前判斷與唯一下一步：**
- Mapion 本身沒有可由 PWA 直接呼叫的公開 MAPCODE 機器介面；其前端本地計算與跨來源 DOM 限制仍成立。
- Japan Mapcode 是目前第一個實測可回傳 DENSO 數字格式 JSON 的候選 API，值得優先評估；但 PWA origin 直連失敗，且 API 非 DENSO 官方、無公開整合規格。若要驗證後端代理可行性，須先查明服務條款／營運者聯絡回覆、費用及資料處理，再測試後端單次呼叫與正式五點 fixture；不得直接把它接入正式程式或批次使用。
- 下一步先完成 Japan Mapcode API 的使用條款／營運者／費用／穩定性確認，並確認 API 的 CORS origin 規則；PWA 自身的 `connect-src` 阻擋已確認，若要 browser 直連，還需同時滿足 CSP 與 API CORS。若條件不成立，再回到 DENSO 官方可用方案或桌面 extension。不得直接複製 Mapion bundle／`Mn.Area`，也不回頭做格網邊界精度延伸。
- 本輪僅檢視公開頁面載入的前端程式與網路資源；未呼叫 Mapion Biz API 或 Mapion 未文件化內部 endpoint；僅以三筆公開測試座標驗證 Japan Mapcode 第三方 JSON endpoint。未修改程式／測試／DB／Schema／Secrets／Edge Function／部署，未 commit／push。

來源：
- Mapion 新版頁面前端 bundle（本輪實際載入）：https://www.mapion.co.jp/m2/static/js/main.dca71190.js
- Mapion 現行使用規約：https://help.mapion.co.jp/smp/info/terms.html
- DENSO MAPCODE 官方說明：https://www.denso-solution.com/mapcode/
- DENSO 官方說明 MAPCODE 搜尋／使用免費，並以 1,162 個 zone、每 zone 900 blocks、每 block 900 units 說明基本結構；支援 HR 的導航可再細分至約 3 m 的 S core：https://www.denso-solution.com/mapcode/whats.html
- DENSO 官方網站刊載政策：網站／電子媒體刊載 MAPCODE 不需事前申請，但須依規範標示 MAPCODE、建議使用 Logo，並在媒體適當位置加入 DENSO 註冊商標聲明：https://www.denso-solution.com/mapcode/ad.html
- DENSO 官方已查頁面未提供座標轉換 API／SDK 文件；目前只能確認免費搜尋／使用／刊載，不可推論有公開程式介面。
- Nissan 導航手冊對數字 MAPCODE 與 `*xx` 的說明：https://www.nissan.co.jp/OPTIONAL-PARTS/NAVIOM/MOP/manual_T00NA-JG05A-12.pdf
- EPSG:4301 Tokyo Datum 定義：https://epsg.io/4301
- Japan Mapcode 現行網站與公開使用說明（自稱個人專案）：https://japanmapcode.com/en/whats
- Japan Mapcode 隱私政策（2026-07-14 更新）：https://japanmapcode.com/en/privacy
- Japan Mapcode 公開地點頁面（API 結果交叉核對）：https://japanmapcode.com/en/place/ChIJLwml_t0sRzURix_JnSldeVg（高千穗峽）；https://japanmapcode.com/zh-TW/place/ChIJ-adBh3gD5TQRGFnnzG897N8（萬座毛）
- 第三方歷史 Gist（記錄舊 DENSO endpoint 及 Japan Mapcode）：https://gist.github.com/thany/a21281f2d9847d1c94c8c9d8a2447968

**2026-12-19 — Mapion 瀏覽器自動化橋接 PoC（頁面 runtime 驗證；獨立 Node 程式尚待執行）**

**本輪實際驗證**
- 重新開啟 Mapion 高松座標頁：`https://www.mapion.co.jp/m2/15.00/34.350688/134.046934/0/0`。確認新版頁面載入 MapLibre canvas，並以 React fiber 檢查到 Mapion 地圖元件保存的 MapLibre instance。
- 從當前載入的 `main.dca71190.js` 找到 Mapion 自己註冊的 `contextmenu` handler：它建立 `.custom-popup-content`，約 200 ms 後呼叫頁面內部 `vs(lat,lng)`，並把結果寫入 `#popup-item-mapcode[data-mapcode]`。
- 透過該頁 MapLibre instance 觸發 Mapion 原有的 `contextmenu` handler，成功讀取 DOM 結果：輸入中心座標 `34.350688, 134.046934`，頁面回傳數字 MAPCODE **`60 635 628*37`**。Popup 同時顯示相同 MAPCODE。這是本輪新版 Mapion 頁面實際執行計算並由 DOM 讀回的成功證據；不是直接呼叫第三方 API，也沒有複製其 MAPCODE 演算法。
- 先前以 CDP 右鍵 mousePressed／mouseReleased 未成功顯示 popup；本輪成功方式是呼叫 MapLibre map instance 的既有 `fire('contextmenu', ...)`，讓 Mapion 已註冊的頁面 handler 執行。故目前驗證的是頁面 runtime 橋接可行，尚未證明一般滑鼠右鍵事件、headless Chrome 或整支 Node 程式已端到端成功。
- 新增獨立研究原型 `scripts/prototypes/mapion-coordinate-bridge.mjs`：使用 Node 22 原生 fetch／WebSocket 與 Chrome DevTools Protocol，建立暫時分頁、導向帶座標的 Mapion URL、觸發頁面 handler、讀取 `data-mapcode`，最後關閉暫時分頁及 WebSocket。沒有新增 npm dependency、沒有修改正式 PWA、資料庫、Edge、Secrets 或部署。
- 原型目前使用 Mapion React component 的私有 fiber／hook 位置取得 MapLibre instance；這是易變的內部實作細節，Mapion 更新後可能失效。原型檔已建立，但本輪沒有在具備可控 Node shell／獨立 headless Chrome 的環境執行該檔，因此**獨立程式端到端狀態仍為 NOT YET VERIFIED**。目前唯一成功實測的是受控 Chrome 現有 Mapion 頁面的 runtime handler 與 DOM 讀回。

**對 PWA 無感執行的判斷**
- 若把此 Node 原型放在伺服器／受控主機執行，並以無頭 Chromium 啟動，瀏覽器程序與暫時分頁可在背景運作；完成後關閉分頁／程序，只把 MAPCODE JSON 回傳 PWA。使用者端不必開啟 Mapion 頁面，也不會看到瀏覽器視窗。
- 這不等於在 PWA 本身執行瀏覽器自動化。一般 PWA／Service Worker 無法自行啟動或控制另一個 Chrome、讀取 Mapion 跨來源 DOM，亦不能把本機 Node 程式當成前端功能。要有無感體驗，必須有可執行 Node／Chromium 的後端服務或受控執行環境，PWA 只負責送出座標並接收回應。
- 因為目前 PoC 依賴 Mapion 私有 React／MapLibre runtime，後端化之前仍需確認 headless 環境可載入頁面、Mapion 是否接受此類自動化流量、執行時間與併發限制，以及失敗／timeout／頁面改版的回退策略。不得宣稱此方法已具備正式服務穩定性。
- 這條路徑可先繼續做隔離原型驗證；它不會因成功而自動取得正式 PWA 整合、部署或批次呼叫授權。

**目前狀態與下一步**
- PWA ↔ Mapion 的資料交換路徑已有初步技術證據：座標可由 Mapion URL 輸入；Mapion 自己執行計算；結果可從該頁 DOM 的 `data-mapcode` 讀回。這比「PWA 直接 fetch Mapion API」更接近使用者要求的收發流程。
- **下一步唯一工作：** 在已確認的家用／公司主機 Node 22 環境，以獨立 headless Chrome 啟動方式實際執行 `scripts/prototypes/mapion-coordinate-bridge.mjs`，用同一高松座標驗證 JSON 回傳、暫時分頁自動關閉，再測一個不同日本座標確認輸入座標確實會改變輸出。若私有 fiber hook 不穩定，先改用 Mapion頁面可見 UI 事件／更穩定的 DOM 行為，不複製 bundle。
- 本輪新增一份隔離研究原型及文件證據；未修改正式應用程式／測試／DB／Schema／Secrets／Edge Function／部署，未 commit／push。

### 2026-12-19 — 專案 Node runtime 確認與 Headless runner 自啟動封裝

**環境更正**
- 依專案 `AGENTS.md` 的 Node.js Rule，先確認主機 `HOWARD-NEWPC`，再使用明確指定路徑 `C:\nvm\v22.23.2\node.exe`；同一命令程序將 `C:\nvm\v22.23.2` 放到 PATH 最前端。
- 實際解析路徑為 `C:\nvm\v22.23.2\node.exe`，`node -v` 為 `v22.23.2`，`npm -v` 為 `10.9.8`，符合專案規則。
- 前一輪讀到的 `v22.18.0` 是 OpenChatX 內建 Runtime，不是專案 Node；不得再把該值當成專案版本或據此搜尋／推測另一個 Node 安裝路徑。

**Headless runner 封裝**
- 新增 `scripts/prototypes/mapion-headless-runner.mjs`，將 Chrome 啟動／退出納入單一 Node 程序：建立隔離暫存 profile、以 `--headless=new` 和 `--remote-debugging-port=0` 啟動隱藏 Chrome、讀取 Chrome 產生的 `DevToolsActivePort`、呼叫既有 `mapion-coordinate-bridge.mjs`，最後關閉本輪 Chrome process tree 並刪除暫存 profile。
- CDP 改用動態 port，不再依賴固定 9223；Chrome 路徑可由 `MAPION_CHROME_PATH` 指定，Windows 預設使用本機 Chrome 安裝位置。子程序沿用目前 Node 的 `process.execPath`，不會重新解析到 OpenChatX runtime。
- 首次自啟動測試已成功取得高松 `60 635 628*37`，但 Windows 在 Chrome Crashpad 尚未釋放檔案時回報 `EBUSY`。已加入延遲及 `fs.rm` retry，再次執行成功，JSON 正常輸出且程序以 exit code 0 結束。
- 清理後再次檢查：`mapion-headless-*` 暫存 profile 數量 0、本輪 Chrome process 數量 0、相關 listener 數量 0。兩支原型程式均通過 `node --check`。
- 這代表目前已有「單一 Node CLI 自行啟動 Headless Chrome、取得 MAPCODE JSON、自動清理退出」的可重複原型；尚不是 HTTP service，也未接入 PWA。

**範圍**
- 本輪依使用者指示不執行離島或 Zone 邊界測試；不修改正式 PWA、測試套件、DB、Schema、Secrets、Edge Function、部署或 Git commit／push。

**下一步**
- 此項已於 2026-12-19 完成初步評估；最新架構比較、HTTP 契約草案、主機部署條件及未解阻塞見下方「受控 HTTP 背景服務介面評估」。

### 2026-12-19 — 受控 HTTP 背景服務介面評估（歷史候選；已由同機 localhost 方向取代）

> 狀態註記（2026-12-19）：本節保留當時 Edge＋HTTPS Tunnel＋遠端 Node Worker 的比較紀錄；使用者後續明確偏好由開啟 PWA 的同一台 Windows 電腦執行查詢，避免額外 24 小時主機。本節架構與 Quick Tunnel 下一步不再是目前執行方向，改以本文最新「同機 localhost Worker PoC」紀錄為準。

**評估範圍與現況證據**
- 本輪只評估現有 mapion-headless-runner.mjs 如何成為 PWA 可呼叫的背景服務；不修改 PWA、Edge Function、DB、Schema、Secrets、部署或 Git commit／push。
- 本機 PWA 已透過 supabase.functions.invoke() 呼叫 Edge Function（例如 src/services/travelRouteService.ts）；travel-route 在 verify_jwt=false 下自行以 auth.getUser(token) 驗證登入者，再核對 admin_users 的 super_admin／該旅程 trip_editor 權限。可沿用這種「閘道 JWT 驗證＋旅程權限檢查」模式，不讓瀏覽器持有後端服務密鑰。
- Supabase 官方限制：Edge Function 使用 Deno runtime，每個 worker 256 MB、CPU 2 秒、request idle timeout 150 秒（Free plan wall-clock 150 秒，付費方案 400 秒）。這適合做認證、輸入驗證及 HTTP 轉送，不適合在 Edge Function 內啟動 Chrome／Node runner。
- 本機實際環境：主機 HOWARD-NEWPC，Chrome 安裝存在；cloudflared 目前未安裝。專案 Node 路徑仍依 AGENTS：C:\nvm\v22.23.2\node.exe（v22.23.2／npm 10.9.8）。
- 現有 runner 已自動啟動／清理 Chrome，但 bridge 子程序等待目前沒有明確的整體執行 deadline；HTTP service 化前必須補上 request timeout、子程序逾時終止及 Chrome/profile 最終清理保證。這是服務化的必要工作，不代表本輪已修改 runner。

**架構比較**
1. **PWA 直接呼叫 Node Worker：不建議。** Worker 若直接暴露給瀏覽器，需自行重做使用者／旅程權限驗證；任何放在 PWA 的共享密鑰都可被使用者取得。CORS 只限制瀏覽器跨來源讀取，不是認證或授權機制。
2. **PWA → Supabase Edge Function → Node Worker：建議的目標架構。** PWA 只呼叫 Supabase Function；Edge Function 驗證 Supabase 使用者 JWT、沿用旅程管理權限檢查、驗證座標，再以 server-side secret 呼叫 Worker。Worker 只接受服務對服務請求，執行既有 Headless runner 並回傳 JSON。瀏覽器不直接接觸 Worker，因此 Worker 不需要開放 PWA CORS。
3. **把 Chrome 放進 Supabase Edge Function：排除。** Edge runtime 是 Deno isolate，資源限制及執行模型不適合啟動／管理本機 Chromium process tree；應保留 Chrome 在獨立 Node 主機。

**最小 HTTP 契約草案（Edge → Worker；尚未定案）**
- Method／path：POST /v1/mapcode/convert
- Headers：Content-Type: application/json、Authorization: Bearer <server-only token>、X-Request-Id: <UUID>。
- Request JSON：

      {
        "requestId": "uuid",
        "latitude": 34.350688,
        "longitude": 134.046934
      }

- Success（HTTP 200）：

      {
        "requestId": "uuid",
        "latitude": 34.350688,
        "longitude": 134.046934,
        "mapcode": "60 635 628*37",
        "provider": "Mapion page runtime",
        "experimental": true
      }

- Error 使用穩定分類：INVALID_REQUEST（400）、UNAUTHORIZED（401）、RATE_LIMITED（429，附 Retry-After）、MAPION_TIMEOUT（504）、MAPION_UNAVAILABLE／INVALID_MAPCODE_RESPONSE（502）。不得在錯誤回應中回傳 Chrome profile 路徑、內部 token 或敏感環境資訊。
- Worker 僅接收 latitude／longitude／requestId；不需要使用者 email、Trip 內容或 Place ID。Trip 權限在 Edge 層完成，減少資料傳遞。

**安全、併發及時間控制**
- Worker 只綁定 127.0.0.1，外部入口由 tunnel 轉送；不可直接監聽 0.0.0.0 或開放路由器 inbound port。
- Worker 僅允許 Edge Function 使用的 server-side bearer token；token 只存在 Supabase Function Secret 與 Worker 本機環境，不得寫入 PWA、repository 或 log。以 HTTPS tunnel 傳輸；支援輪替 token。
- Edge Function 應先驗證登入者及該旅程管理權限，再轉送 Worker；Worker 再獨立驗證服務 token。CORS 只配置在 PWA → Supabase Edge 這一段。
- Worker 同時間只執行一個 Chrome job；同一 requestId 重送應去重。依既有評估限制控制最多每分鐘一次；冷卻期間回 429／Retry-After，不無限制排隊、不併發啟動多個 Chrome。
- Worker 為整個 runner 設定硬性 deadline（初步建議 45 秒），逾時終止 bridge 與本次 Chrome process tree，並清理 profile；Edge 對 Worker 設較短於 Supabase 150 秒 idle timeout 的總 timeout（初步建議 60 秒）。實際值需以實測 p95 延遲校準。
- Edge 轉送失敗／Worker 離線／逾時時，回傳可分類的 retryable error；遵循既有 MAPCODE 產品規則，不得保留與新座標不一致的舊碼，後續只能依目前已保存座標補轉。

**零新增費用部署比較**
- **短期驗證：Cloudflare Quick Tunnel。** 官方文件確認不需 Cloudflare 帳號或網域，可將本機 HTTP 服務暫時公開為隨機 trycloudflare.com HTTPS URL；但 URL 每次重啟會變更、停止程序即失效、沒有 uptime 保證，適合一次性串接驗證，不適合正式 PWA 固定 endpoint。任何知道 URL 的人都可能嘗試存取，因此 Worker bearer token 仍不可省略。
- **穩定服務：Cloudflare Named Tunnel。** Tunnel 服務列為 all plans 可用，採主機向外連線，不需公開 IP／入站防火牆；但公開 hostname 的設定前提包含 Cloudflare 帳號及已加入 Cloudflare 的網域。若使用者已持有符合條件的網域，Tunnel 本身可不增加付費方案；若沒有，網域成本尚未確認，不能宣稱整體一定 NT$0。
- **Worker 主機：現有 HOWARD-NEWPC。** 不增加雲端 VM／付費 API，且已有指定 Node 與 Chrome；但它是單點服務，必須保持開機、網路連線、Node Worker 與 cloudflared 常駐。睡眠、關機、Windows 更新或家用網路中斷都會使 MAPCODE 轉換暫時不可用。這符合「零新增主機費」的候選，不等於 24/7 SLA。
- **雲端 Node／Chromium 主機：目前不選。** 未找到可在不增加費用前提下，保證常駐 Chromium、穩定外部呼叫與足夠執行時間的現成服務；免費額度／冷啟動／休眠限制未完成驗證，不應假設免費託管可承擔正式流程。

**初步結論**
- 目標架構採候選 **PWA → Supabase Edge Function（JWT／trip 權限／輸入驗證）→ HTTPS Tunnel → HOWARD-NEWPC Node HTTP Worker → 現有 Headless runner**；Edge 不啟動 Chrome，PWA 不直接呼叫 Worker。
- 第一個串接 PoC 可用 Quick Tunnel，不需先購買網域；正式穩定 endpoint 則以「使用者已有 Cloudflare 管理網域」為條件評估 Named Tunnel。若沒有既有網域，NT$0 穩定公開入口尚未證實。
- 當時評估曾將 Mapion 網頁自動化使用權列為產品採用阻塞；依使用者後續補充，本專案為個人非商業使用、不轉售資訊，後續技術 PoC 不再把額外商業授權或授權確認列為前置阻塞。此處保留原評估脈絡，不擴大成新的授權要求。
- 本輪未安裝 cloudflared、未啟動 HTTP server／tunnel、未建立 Edge Function／Secrets、未修改 PWA／DB／部署；未執行 Git commit／push。

**當時下一步（已被同機 localhost 方向取代）**
- 原提案為先做本機 Node HTTP Worker，再以 Quick Tunnel 做遠端串接；使用者後續改選同一台 Windows 電腦 localhost 直接供 PWA 呼叫，因此不安裝 cloudflared、不建立 Tunnel、不增加 24 小時主機。實際執行結果與目前下一步見下方最新紀錄。

來源：
- Supabase Edge Function limits：https://supabase.com/docs/guides/functions/limits
- Supabase Edge Function architecture：https://supabase.com/docs/guides/functions
- Cloudflare Tunnel（all plans）：https://developers.cloudflare.com/tunnel/
- Cloudflare Quick Tunnels（無帳號／網域、僅測試）：https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/
- Cloudflare Named Tunnel setup（公開 hostname 需 Cloudflare 帳號及網域）：https://developers.cloudflare.com/tunnel/get-started/

### 2026-12-19 — 同機 localhost Mapion Worker PoC（使用者授權；未整合正式 PWA）

**使用者方向與範圍**
- 使用者偏好由「正在開啟 Travel-Companion PWA 的同一台 Windows 電腦」執行 Node／Headless Chrome，不增加另一台 24 小時主機。
- 本次授權建立獨立 localhost Worker 原型與本機測試；不代表正式 PWA／Edge 整合、Windows 登入自啟、產品 token 配對或部署已核准完成。
- 目前候選流程：同一台電腦上的 Chrome／Edge PWA → `http://127.0.0.1:<port>` → Node localhost Worker → 既有 Headless runner → 隱藏 Chrome → Mapion → MAPCODE JSON。**不經 Supabase Edge、不使用 Tunnel、不需要第二台主機。**
- 舊節「受控 HTTP 背景服務介面評估」保留作歷史比較；其中 Edge＋Quick／Named Tunnel 架構及 Quick Tunnel 下一步已被本方向取代。

**新增原型**
- 新增 `scripts/prototypes/mapion-local-worker.mjs`，Node 原生 HTTP server，只能 bind `127.0.0.1`；拒絕其他 bind host，並核對 Host hostname／port，避免 DNS rebinding 將外部網域導向 loopback。
- `GET /health` 回報原型服務狀態；`POST /v1/mapcode/convert` 僅接受 `requestId`、`latitude`、`longitude`，不接收 Trip／使用者資料。
- CORS 使用精確 Origin allowlist，預設為 `https://ghub-howard29.github.io`；只允許 GET／POST 及 Authorization／Content-Type，支援瀏覽器送出的 Local Network Access 舊式 private-network preflight header。CORS 不作為認證。
- Worker 以環境變數 `MAPION_WORKER_TOKEN` 接受至少 32 字元的 Bearer token，採固定時間比較；Token 不寫入 PWA source、repository 或 log。測試時由本機程序注入一次性 token。
- 目前尚未完成 PWA 安全配對／取得短期 token 的流程；不可把環境變數 token 硬編碼到前端。正式整合前仍需設計使用者明確觸發的本機配對方式，且不能讓未授權頁面只靠 CORS 就呼叫轉換。
- Worker 同時只執行一個轉換；全域冷卻 60 秒；同一 requestId／相同座標在 5 分鐘內去重，requestId 重用但座標不同回 409；冷卻或忙碌回 429／Retry-After。
- **已被 2026-12-20 Accepted 決策取代：** 原型曾設定日本群島粗略座標外框檢查（lat 20–46、lon 122.9–154.3），2026-12-21 已依後續決策移除；僅保留 WGS84 有效範圍檢查。
- Worker 只做 request 輸入完整性、回傳座標對應及 MAPCODE 非空字串檢查；不自行驗證 MAPCODE 格式／位數。錯誤使用穩定分類，包括 INVALID_REQUEST、UNAUTHORIZED、RATE_LIMITED、MAPION_TIMEOUT、MAPION_UNAVAILABLE、INVALID_MAPCODE_RESPONSE。
- Worker 對整支 runner 設 45 秒硬逾時；為保留清理時間，runner 的 CDP 啟動等待縮至 10 秒、Mapion bridge 等待縮至 25 秒，讓 runner 能在 Worker deadline 前執行 finally、終止 Chrome process tree 並清除暫存 profile。相關修改僅在獨立 prototype scripts。

**驗證結果**
- 新增 `scripts/prototypes/mapion-local-worker.test.mjs`，Node test runner **11 passed／0 failed**：loopback bind／弱 token 拒絕、health、CORS preflight、Origin／Host 防護、Bearer 驗證、WGS84 輸入驗證、JSON 回應、requestId 去重／衝突、單工／每分鐘冷卻、runner 逾時終止、回傳座標及非空 MAPCODE 檢查。
- 真實 HTTP 整合測試使用獨立背景 Worker process 及臨時 port：`/health` HTTP 200、PWA origin preflight HTTP 204；POST 透過 Headless Chrome／Mapion 成功回傳高松 `60 635 628*37`，requestId／輸入座標一致。
- 整合測試結束後，Worker listener 數量為 0；Mapion 暫存 profile 測試前後均為 0。另以既有 runner 單獨重跑高松，仍成功取得相同 MAPCODE。
- Node 執行環境：HOWARD-NEWPC，`C:/nvm/v22.23.2/node.exe` v22.23.2／npm 10.9.8。

**尚未驗證／未實作**
- 尚未從實際 Chrome 中的 HTTPS PWA tab 發出 fetch；瀏覽器管理工具本輪無法建立 tab。因此 Chrome Local Network Access 權限提示、使用者授權後的真實瀏覽器 CORS／fetch 行為仍未驗證。PowerShell preflight 成功不能替代此項驗證。
- 尚未建立 Windows 登入自動啟動／背景常駐管理；本輪 Worker 是受控啟動並在測試後停止。
- 尚未建立 PWA token 配對流程、尚未修改 PWA、Edge Function、DB、Schema、Secrets；未安裝 cloudflared、未建立 Tunnel、未部署、未 commit／push。
- 本機 Worker 目前沒有 Supabase 使用者 JWT／Trip 權限判斷；因它只接受 loopback 請求且仍是原型，正式 PWA 整合前必須讓既有 PWA 儲存／權限流程作為唯一呼叫入口，並完成 token 配對與呼叫端安全驗證。不能把目前原型描述成已具備正式產品安全性。

**目前結論與唯一 Next Move**
- 已證明同一台 Windows 電腦可同時提供 PWA 的 localhost HTTP 入口，並在背景啟動 Headless Chrome、取得 MAPCODE JSON、完成後清理程序；不需要 24 小時第二台主機或 Tunnel。
- 下一步先用實際 Chrome PWA tab 驗證 Local Network Access permission 與 HTTPS → localhost fetch；再設計最小本機配對 token 生命週期及 Windows 登入自啟。這兩項完成前不修改正式 PWA／Edge／DB，不宣稱已完成無感產品整合。
- 依使用者指示不執行離島／Zone 邊界測試。

### 2026-12-19 — 本機 Supabase／DEV PWA 隔離驗證

**本機資料庫準備**
- 專案主機為 HOWARD-NEWPC；本機 Supabase Docker stack 原本已運行約 47 小時，API 綁定 loopback `127.0.0.1:54321`，Postgres 綁定 `127.0.0.1:54322`，本機資料庫版本為 PostgreSQL 17.6。
- `.env.local` 的 `VITE_SUPABASE_URL` 指向 `localhost`；根目錄 `.env` 則保留遠端 Supabase URL。當前程序環境沒有覆寫 `VITE_SUPABASE_URL`，Vite 以 `.env.local` 覆蓋 `.env`，因此本輪 DEV PWA 使用本機 API。
- 本機資料庫原先已套用 59 筆 migration，repo 有 67 筆；本機最新版本停在 `20261127120000`。檢查 8 筆待套用 migration 後，以明確的 `supabase migration up --local` 套用，沒有使用 reset、drop volume、dump/import 或遠端部署。
- 待套用 migration 中，兩筆會將舊 `itinerary-covers` deletion queue 項目先歸檔再從操作 queue 移除；執行前本機該 queue 為 0 筆。其餘變更為函式定義、ACL、RLS policy 與 schema 對齊。
- 套用後以 `supabase db query --local` 唯讀核對：本機 migration 67 筆、最新 `20261215190000`；六張測試業務表均存在；cleanup archive／intent／deletion task tables 均存在；舊 itinerary queue 仍為 0。Trip 筆數維持 5，未清空本機測試資料。當時六表筆數為 trips 5、checklists 24、checklist_items 5、expenses 0、exchange_purchases 0、other_info_items 2。
- **CLI 注意：** 本輪曾執行 `supabase migration list --local`，但輸出同時出現 Local／Remote 欄位；僅憑該輸出無法排除 CLI 讀取 linked remote migration metadata。該命令未執行遠端寫入；後續嚴格隔離檢查改用 `supabase db query --local` 直接讀取本機 `supabase_migrations.schema_migrations`，不再使用 migration list 比對遠端。

**本機 PWA 與 Worker 實測**
- 啟動本機 Vite DEV：`http://127.0.0.1:5173/Travel-Companion/`；使用獨立 Chrome Profile，不接管使用者原本的 Chrome Profile。
- PWA 頁面正常載入；瀏覽器資源主機只有 `127.0.0.1:5173` 與 `localhost:54321`，沒有對 `.supabase.co` 發出請求。唯讀核對 Performance Resource Timing：57 筆本機 Supabase 資源中，6 筆 HTTP 200（包含 `trips`、`trip_deletion_tombstones`、`other_info_items` 查詢），51 筆 HTTP 400 均為本機 Storage signed URL 請求；本機未同步相應圖片物件，因此不能把圖片載入視為通過。
- Worker 僅在本輪測試期間允許本機 DEV Origin `http://127.0.0.1:5173`，使用一次性隨機 token，綁定 `127.0.0.1:41880`。由該 PWA 頁面實際 fetch：`GET /health` HTTP 200；`POST /v1/mapcode/convert` HTTP 200，座標 `34.350688, 134.046934` 回傳 `60 635 628*37`，requestId 與座標一致。
- 測試結束後已停止 Worker、關閉隔離 Chrome 並移除暫存 Profile；確認 Worker／Chrome debug ports 無 listener。後續 HTTPS 測試結束時亦已停止本機 Vite DEV、HTTPS reverse proxy，刪除短效憑證／PFX 與兩組隔離 Chrome Profile；5173、41880、4443、9226、9227 均無 listener。

**驗證界線**
- 已驗證：本機 DB migration 對齊、本機 PWA 對本機 Supabase 的 REST 查詢、本機 PWA 到 localhost Worker 的真實瀏覽器 fetch／CORS，以及 Worker 到 Mapion 的實際轉換。另重新執行 `node --test scripts/prototypes/mapion-local-worker.test.mjs`，11 passed／0 failed。
- HTTP loopback DEV 的結果不能代表 HTTPS／LNA。後續另以 HTTPS 本機代理與公開 HTTPS 測試頁分別驗證，詳見下方 2026-12-19 HTTPS DEV／LNA 測試紀錄。
- 本輪未修改 PWA／Edge Function／測試程式碼／Secrets，未部署或對正式資料庫寫入；唯一 DB 變更是明確限定在本機的 8 筆 migration。未執行 Git commit／push。
- 下一步：公開 HTTPS Origin 的 LNA 請求目前停在 permission prompt 狀態，尚未取得使用者核准；需由使用者在 Chrome 明確允許後，才能完成同一請求的成功回應驗證。

**HTTPS 隔離測試失敗紀錄（同日後續）**
- 曾嘗試以隔離 Chrome 開啟正式 HTTPS PWA，並在導覽前透過 CDP 設定封鎖 `*supabase.co*`。封鎖未能達成隔離；頁面 Performance Resource Timing 顯示 71 筆 Supabase 資源，其中 55 筆 `responseStatus=200`、16 筆 `responseStatus=0`。
- 因此這次正式 PWA 頁面確實取得了遠端 Supabase 回應資料，不能視為本機資料庫測試。當時沒有登入、點擊儲存或執行任何明確寫入操作；但未保存每筆請求的 HTTP method，故不能以現有證據絕對排除頁面自動請求中的寫入。沒有執行任何遠端 SQL、migration、deploy 或手動資料寫入命令。
- 已立即關閉該隔離 Chrome 並刪除臨時 Profile；確認 HTTPS 測試 Chrome debug port 與 Worker port 均無 listener。不得再以正式 PWA 作為本機測試入口，也不得假設 CDP URL block 已生效，必須先以可驗證的網路層隔離方式建立測試環境。
- 後續 HTTPS 測試改為本機 DEV PWA + 本機 Supabase，並使用可控的 HTTPS reverse proxy／測試憑證；先確認瀏覽器所有 Supabase 請求都只到 `localhost:54321`，再測試 HTTPS → localhost Worker。

### 2026-12-19 — 本機 HTTPS DEV 與公開 Origin LNA 實測
- 建立暫時 HTTPS reverse proxy `https://mapcode-test.local:4443`，只綁定本機 LAN IP `192.168.31.140`，上游 Vite 仍只綁定 `127.0.0.1:5173`。使用短效自簽憑證及獨立 Chrome Profile（僅此 Profile 使用 `--ignore-certificate-errors`）；Chrome 回報 `isSecureContext=true`。未修改 repo Vite 設定或正式 PWA。
- Chrome 啟動時以 host resolver rule `MAP *.supabase.co ~NOTFOUND` 阻斷遠端 Supabase 網域。HTTPS DEV 頁面只連到 `mapcode-test.local:4443` 與 `localhost:54321`；主動探測正式 Supabase host 得到 `TypeError: Failed to fetch`，其唯一 Performance Resource Timing 項目 `responseStatus=0`、`transferSize=0`。沒有取得遠端 Supabase HTTP 回應。
- HTTPS DEV 的 57 筆本機 Supabase 資源中，6 筆 HTTP 200（trips、trip_deletion_tombstones、other_info_items），51 筆 HTTP 400 是本機 Storage signed URL；本機沒有相應圖片物件。這不影響確認 DB API host 為 localhost，但圖片／Storage 本機資料尚未完整。
- Worker 暫時允許 `https://mapcode-test.local:4443` 後，由 HTTPS DEV 頁面呼叫 `POST http://127.0.0.1:41880/v1/mapcode/convert` 成功 HTTP 200，取得 `60 635 628*37`。此測試曾使用 `--ignore-certificate-errors`，且未依 Chrome 新版要求查詢／宣告 granular `loopback-network`／`targetAddressSpace`；只能記為 HTTPS fetch PoC，不可當作 LNA 權限驗收。
- 先前 `https://example.com/` 測試只查詢舊權限名稱 `local-network-access`，且 fetch 未宣告 `targetAddressSpace`；其 7 秒 timeout 不能單獨作為 LNA prompt 證據，已由下方使用新版 granular permission 的同專案 Origin 測試取代。
- Chrome 版本 `159.0.8154.59`。兩次 Worker 測試均使用一次性 token，測後停止；未將 token 寫入 repo、PWA 或 Secrets。
- 本輪未修改程式碼、Vite 設定、正式 DB、Edge Function、Secrets，未部署或 commit/push。短效憑證與代理均為暫存測試資產；結束時應移除暫存 Profile／憑證檔及停止代理。
- **結論：** 本機 HTTPS DEV → localhost Worker 的 fetch PoC 已成功，但因測試憑證略過驗證，不列為 LNA PASS。公開 Origin 的正式 LNA 驗收改用下方同專案 Origin、granular `loopback-network` 與 `targetAddressSpace:'loopback'` 測試；目前等待使用者在 Chrome 明確觸發並允許該請求。

**使用者回報 `https://mapcode-test.local:4443/Travel-Companion/` 顯示不安全網站 — 憑證與監聽設定診斷**
- 檢查 Windows 憑證存放區，找到指紋 `22D384985E159A0C840732559BFFBC57A766B18A`，Subject／Issuer 均為 `CN=mapcode-test.local`（自簽葉憑證），有效期僅 2026-12-19 至 2026-12-21。該憑證位於 `CurrentUser\CA`（中繼憑證存放區），不在 `CurrentUser\Root`（受信任根憑證存放區）；Root 中找不到相同指紋。這足以解釋一般 Chrome 將網站判為不安全；之前隔離 Chrome 使用 `--ignore-certificate-errors` 只是略過錯誤，不是建立可信任憑證。
- `Resolve-DnsName mapcode-test.local` 未取得 DNS 記錄，hosts 檔也沒有對應項目；`.local` 會涉及 mDNS 名稱解析，不適合作為這個 Windows 本機測試的固定名稱。
- 4443 代理曾監聽 `192.168.31.140`（LAN 介面），不是 `127.0.0.1` loopback。這超出本機測試所需暴露面；後續代理必須只綁定 `127.0.0.1`。
- 本次檢查時代理程序與 4443 listener 已不存在。未匯入／安裝任何根憑證、未更動 Windows 憑證信任設定。
- 修正方向：改用解析至 loopback 的 `*.localhost` 測試名稱或 `localhost`，使用含正確 SAN 的憑證，並由使用者明確同意後才將專用本機 CA 安裝至 `CurrentUser\Root`；代理固定綁定 `127.0.0.1`。不可用 `--ignore-certificate-errors` 作為驗收方式。

### 2026-12-19 — Chrome 新版 LNA granular permission／同專案 Origin 驗證
- 依 Chrome 官方 Local Network Access 指南（https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access）：Chrome 已拆分 `local-network` 與 `loopback-network`；由 public 或 local origin 存取 `127.0.0.1`／`localhost` 必須檢查 `loopback-network`。對 HTTP localhost endpoint，`fetch`／`Request` 必須宣告 `targetAddressSpace: 'loopback'`；權限為 `prompt` 時，必須由明確使用者手勢觸發。舊 `local-network-access` 不再作為本專案實測依據。
- Chrome 159.0.8154.59 的獨立 Profile 開啟 `https://ghub-howard29.github.io/Travel-Companion/robots.txt`。該 URL 回 HTTP 404，使用 GitHub Pages 靜態錯誤頁；**不是 Travel-Companion PWA**，沒有載入應用程式 JS、沒有觸發 Supabase 請求。Chrome 以 host resolver rule 阻斷 `*.supabase.co`。
- 此頁 Origin 與正式 PWA 完全相同：`https://ghub-howard29.github.io`。granular 權限查詢結果：`local-network=prompt`、`loopback-network=prompt`；`targetAddressSpace` RequestInit 支援。
- Worker 只允許該精確 Origin，仍綁定 `127.0.0.1:41880`，使用一次性隨機 Bearer token。頁面已放置「測試 Travel-Companion 本機服務」按鈕；按鈕事件會以使用者手勢建立 `Request`，指定 `targetAddressSpace:'loopback'`，再呼叫 `/v1/mapcode/convert`。**目前尚未按下按鈕，亦未送出 Worker 請求**；Chrome 視窗與 Worker 暫時保持開啟，等待使用者操作。
- 使用者按下頁面按鈕後，若 Chrome 顯示 Local Network Access／Loopback network 權限提示，請選擇「允許」。完成後再核對 `loopback-network=granted`、同一請求 HTTP 200 與 MapCode `60 635 628*37`；未經使用者允許前不得自動授權或標記 PASS。
- 這次使用的是正式 PWA 的同一 Origin，但只載入靜態 404 頁，不是正式 PWA，也不連正式 Supabase；因此可驗證瀏覽器對該 Origin 的 loopback 權限，而不重犯正式 PWA 資料隔離錯誤。測試完成後須停止 Worker、關閉隔離 Chrome 並移除暫存 Profile。

### 2026-12-20 - Chrome Loopback LNA test result and CSP root cause

**Result: FAIL at the browser policy layer; Loopback LNA itself is not yet evaluated.**

- Reused the existing Chrome 9230 profile `mapion-lna-project-origin-test`; did not run the blocked 9226 flow and did not delete any profile.
- PWA loaded at `https://ghub-howard29.github.io/Travel-Companion/`. Chrome permissions read back as `loopback-network=granted` and `local-network=granted`.
- After the user clicked `TEST LOOPBACK ACCESS`, the page returned `TypeError: Failed to fetch`.
- Worker PID 15192 remained listening on `127.0.0.1:41880`, but its log received no `/health` request.
- Chrome Log explicitly reported CSP blocking `http://127.0.0.1:41880/health`: the document `connect-src` is `'self'`, the configured Supabase HTTPS/WSS origins, and `https://upload.wikimedia.org`; the loopback Worker origin is absent. The browser blocked the request before it reached the Worker.
- Source inspection confirms `vite.config.ts` builds production `connect-src` from `'self'`, Supabase origins, and `https://upload.wikimedia.org`; it does not include the local Worker origin. DEV mode removes the CSP meta placeholder.
- Therefore this result does NOT prove a Loopback LNA failure or success. The immediate confirmed blocker is the PWA CSP `connect-src` allowlist. A previous direct PowerShell 403 was caused by an unapproved Origin and is not evidence about the browser request.
- Antivirus blocked a separate legacy 9226 / `mapion-local-db-https-chrome` PowerShell command. It was not allowed. The existing 9230 environment and Worker remain running.
- Next: use an isolated test build with the minimum loopback CSP allowlist (`http://127.0.0.1:41880`) only; do not modify or deploy the production PWA. Re-test browser-to-Worker delivery, then test the real MapCode conversion endpoint.
- This round changed only this decision record. No application code, production PWA, database, Secrets, or deployment was changed; no commit or push was made.
### 2026-12-20 - Same-origin PWA Loopback LNA and MapCode end-to-end test

**Result: PASS in the isolated test session.**

- The user allowed both loopback-network (Chrome UI: Apps on your device) and local-network (Chrome UI: Local network) for the PWA Origin. CDP readback showed both permissions as granted; the page was a secure context.
- The first button test was blocked by the page CSP before reaching the Worker. The confirmed cause was the missing http://127.0.0.1:41880 origin in connect-src, not a Worker failure or an LNA permission denial.
- Without changing repository files or the deployed PWA, a one-time Chrome CDP Document-response override was applied to the isolated test tab. The original CSP was preserved and only http://127.0.0.1:41880 was added to connect-src.
- After the user clicked again, fetch to http://127.0.0.1:41880/health with targetAddressSpace=loopback returned HTTP 200 and status=ok. This confirms the authorized same-origin HTTPS page reached the localhost Worker.
- The same PWA tab then called POST /v1/mapcode/convert with latitude=34.3428, longitude=134.0466, a UUID requestId, and the Worker Bearer token. The endpoint returned HTTP 200 and MapCode 60 605 687*05. Provider was Mapion page runtime; experimental=true. The token was not written to this document or repository.
- Conclusion: Chrome granular Loopback permission, same-origin HTTPS-to-localhost fetch/CORS, and the Mapion runtime conversion endpoint all passed in this isolated session. This remains an experimental PoC. Because CSP was overridden only for one page response, the production PWA CSP has not been changed or validated for this integration.
- Application source, production database, Secrets, and deployment were not changed. No commit or push was made. The Chrome 9230 test profile and Worker remain available for follow-up testing.
### 2026-12-20 - Headless runner background execution and process cleanup verification

**Result: Headless execution and per-request Chrome cleanup PASS; Windows logon auto-start not yet configured.**

- Ran the existing worker test suite: 11/11 tests passed, including loopback-only bind, exact Origin allowlist, CORS preflight, bearer-token enforcement, payload validation, idempotency, one-at-a-time/cooldown, hard timeout, and invalid runner response rejection.
- Executed mapion-headless-runner.mjs directly on the same Windows machine with coordinates 34.3428,134.0466. It started a separate headless Chrome with an ephemeral profile and dynamic CDP port, obtained Mapion result 60 605 687*05, then exited successfully.
- Post-run process verification found 0 Chrome processes using a mapion-headless temporary profile, 0 remaining mapion-headless temporary profile directories, and 0 runner-owned listeners. The pre-existing isolated Chrome 9230 test session was not terminated. The localhost Worker on 127.0.0.1:41880 remains running as intended for this test session.
- Syntax checks for mapion-headless-runner.mjs and mapion-coordinate-bridge.mjs passed; git diff --check passed.
- Windows Task Scheduler currently has no Mapion/MapCode scheduled task. No logon task or Startup-folder entry was created; auto-start at Windows login remains unverified and unconfigured.
- **Integration gap identified:** the Worker requires a Bearer token, but the PWA does not yet have a supported secure way to obtain the per-process token. The current successful PWA API call used a test token supplied through the isolated CDP test harness. This must be resolved before claiming unattended PWA-to-Worker integration; do not embed a permanent secret in the PWA bundle.
- Current execution model supported by evidence: a local Worker process stays available on the same PC; each conversion starts a hidden headless Chrome instance and automatically closes it and removes its temporary profile after completion. It does not require a separate 24-hour computer, but the same Windows PC must be powered on and the Worker must be running when conversion is requested.
- No application source, production database, Secrets, deployment, Windows startup configuration, or scheduled tasks were changed. No commit or push was made.

### 2026-12-20 - On-demand launcher investigation (no Windows logon auto-start)

**User scope correction**
- Windows logon auto-start, Startup-folder entries, Task Scheduler, and a permanently running Worker are NOT requirements. The previous entry describing unconfigured logon auto-start as a gap was scope expansion and is superseded by this correction.
- Required execution model: the PWA requests a conversion; a local launcher starts the Worker only when needed; the Worker exits and cleans up after the request. No second 24-hour computer is required.

**Local environment findings**
- A web page cannot directly spawn a Windows Node.js or EXE process. Fetch to localhost can only contact a listener that is already running; it cannot start that listener.
- The machine has an Open Browser Use Chrome Native Messaging host registered as com.ifuryst.open_browser_use.extension. Its manifest allows only chrome-extension://bgjoihaepiejlfjinojjfgokghnodnhd/, not the Travel-Companion HTTPS origin. The PWA therefore cannot call this existing host directly.
- The host uses the extension-only stdio Native Messaging channel. This investigation only read its registry entry and manifest; it did not modify or reuse the Open Browser Use installation.
- The prototype Worker is currently a standalone HTTP server with no idle shutdown. The Headless Chrome child already exits and removes its temporary profile after each conversion. Thus per-request Chrome cleanup is PASS; Worker on-demand startup and shutdown are not implemented or verified.

**Architecture assessment**
- A PWA-triggerable local entry point is required. One candidate is a custom Windows URL protocol handler: a user click in the PWA launches a short-lived local launcher, which starts the Worker; the PWA then polls and calls localhost. This requires a one-time local protocol registration and validation of Chrome's external-app consent, argument validation, launcher lifecycle, and Worker idle shutdown. No handler has been registered and no Windows settings have been changed.
- A dedicated Chrome extension plus Native Messaging is another option, but adds extension installation and maintenance. The existing Open Browser Use host cannot be reused by the PWA because its allowlist excludes the PWA origin.
- The protocol-launcher design remains a candidate, not an accepted decision.

**Browser constraints and evidence**
- Chrome's official PWA protocol-handler guidance says the first invocation displays a user consent dialog; a rejected handler is ignored. Programmatic non-user-initiated navigation may not open an app, and the protocol URL must be used in a top-level browsing context. Therefore fully silent first-run activation cannot be assumed; the trigger must be an explicit user gesture. Reference: https://developer.chrome.com/docs/web-platform/best-practices/url-protocol-handler
- Chrome Native Messaging documentation confirms that the host is launched as a separate process and communicates with an extension over stdin/stdout; the host manifest allowlist identifies extension origins. Reference: https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging

**Scope and next step**
- This was a read-only inspection of registry, Native Messaging manifest, and repository prototypes. No protocol registration, extension installation, persistent service, logon auto-start, scheduled task, PWA/DB/Secrets change, or deployment was performed.
- Next: validate a user-gesture protocol launch from the Chrome PWA and safe argument handling before any persistent registration. If viable, build an isolated launcher prototype and verify launcher-to-Worker startup plus Worker idle shutdown.
- Secure token pairing remains a separate integration gap. Never embed a permanent Bearer token in the PWA bundle.

### 2026-12-20 - User-confirmed conversion process lifecycle correction

**This section supersedes the per-request Worker shutdown model recorded above.**

- Start the local conversion process only when the user initiates a MapCode conversion from Travel-Companion. Do not require a Windows logon trigger, Startup-folder entry, Task Scheduler, always-on host, or background execution.
- Once started, keep the conversion process available across subsequent conversions. Do not automatically terminate it when an individual conversion finishes.
- The process/session becomes invalid when the user closes the process, closes the browser, or shuts down the computer. The exact browser-close termination mechanism remains to be technically verified; do not claim it is implemented until tested.
- If the process is closed while a conversion is in progress, treat that request as interrupted. On the next conversion request, detect that the local process is unavailable and start it again; do not require the user to manually launch a background service.
- A process explicitly closed by the user must not be silently resurrected in the absence of a new conversion request.
- Keep the existing per-conversion Headless Chrome cleanup behavior: the temporary headless browser instance/profile used for Mapion interaction is still cleaned up after that conversion. This is distinct from the lifetime of the local conversion Worker.
- This is a user-confirmed local execution lifecycle requirement, not approval to register a Windows protocol handler, modify Windows startup settings, install an extension, change production PWA/Edge/DB/Secrets, deploy, or commit/push.

**Implementation implications / acceptance checks**
- The local entry point must be triggered by an explicit conversion action in the PWA and must be able to start the Worker if it is absent.
- Repeated conversions during the same valid process session must reuse the existing Worker rather than spawn duplicate listeners.
- Closing the Worker during an active request must cause a clear interrupted/unavailable result; the next user conversion action must start a fresh Worker and succeed.
- Browser-close feasibility investigation (2026-12-20): Chrome's Page Lifecycle documentation identifies `visibilitychange` to `hidden` as an observable event when a tab is closed or the browser is minimized/closed, but the same event also occurs when switching tabs; it is therefore not a precise browser-close signal. Chrome documents that hidden pages can be frozen (suspending timers/fetch callbacks) or discarded without lifecycle events, and `pagehide`/`unload` cannot be treated as guaranteed cleanup callbacks. A PWA-only heartbeat or unload callback cannot reliably guarantee Worker termination on browser close. Reference: https://developer.chrome.com/docs/web-platform/page-lifecycle-api
- Chrome Native Messaging offers the best current candidate for the requested lifecycle: `runtime.connectNative()` starts the host and keeps it running until its messaging port is destroyed. A dedicated extension can open that port only when the PWA requests conversion, keep the host/Worker available across repeated conversions, and let Chrome close the connection when the browser shuts down. If the user closes the host process during work, the extension can detect disconnection and reconnect on the next conversion request. This is event-driven and does not require a 24-hour Windows service, logon auto-start, or scheduled task; it does require an extension service worker (a Chrome-managed background component) plus one-time extension and Native Messaging host registration. Reference: https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging
- The existing Open Browser Use host cannot be reused because its allowlist excludes the Travel-Companion origin. A dedicated extension/host is therefore a new installation and maintenance item. No extension was installed and no registry/manifest was changed.
- Current technical conclusion: PWA + custom protocol alone cannot reliably guarantee browser-close termination. Native Messaging is the leading candidate if an event-driven Chrome extension service worker is acceptable; if the user rejects any extension background component, the browser-close termination requirement cannot currently be guaranteed without changing that constraint. This remains a proposal, not an accepted implementation decision.
- Verify that the process does not require hidden/background operation, Windows logon auto-start, scheduled tasks, or a second computer.
- Keep the Bearer token out of the PWA bundle, command line, protocol URL, and logs; secure per-session pairing remains unresolved and must be addressed before PWA-to-Worker integration can be called complete.

**2026-12-20 recommendation and mobile compatibility assessment (research only; not implementation approval):**
- Recommendation: prefer browser-owned termination (Option 1) over leaving the Worker alive after browser closure (Option 2). It avoids orphaned local processes and naturally matches the requested session boundary. Chrome Native Messaging `runtime.connectNative()` keeps the host alive while its port exists; browser/extension connection teardown can end the host. Source: https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging
- Important constraint: this requires a Chrome Extension service worker to broker PWA messages and hold the native port. It is Chrome-managed/event-driven, not a Windows logon service or 24-hour daemon, but it is technically a background extension component. If “no background execution” means absolutely no background extension component, Option 1 conflicts with that constraint; a PWA + custom protocol alone cannot reliably detect whole-browser shutdown. This distinction must be accepted before implementation.
- Android: the desktop Chrome Native Messaging + Windows host design cannot run directly on Android. Google's Chrome Web Store help says extensions can only be installed on computers, not mobile devices. Source: https://support.google.com/chrome_webstore/answer/1698338
- Mobile PWA can still initiate a conversion only if a separate bridge routes the request to an available Windows PC. That PC must be powered on and its conversion host/session active; the current Worker listens only on 127.0.0.1, so a phone cannot reach it via the phone's own localhost. A secure LAN or authenticated relay path would need separate design and implementation. No 24-hour host is inherently required, but the PC must be available at conversion time.
- Running conversion wholly on Android would require a separate Android-native execution/browser-automation approach; this is not provided by the desktop Native Messaging design and has not been investigated or approved.

**Current status:** lifecycle requirement recorded; implementation, browser-close behavior, launcher startup/reuse, interruption recovery, and secure token pairing remain unimplemented/unverified.

**Live local-process observation (2026-12-20):**
- Read-only process inspection found the existing Worker running as PID 15192, listening on 127.0.0.1:41880; `GET /health` with the Travel-Companion Origin returned HTTP 200 and `{ status: "ok" }`.
- The isolated Chrome test session remained on CDP port 9230 (PID 38844). Neither process was stopped or modified during this check.
- This confirms the current Worker implementation can remain alive and answer repeated health checks; it does not prove on-demand launcher startup, browser-close invalidation, process recovery, or secure PWA token delivery.

### 2026-12-20 — M-02-MAPCODE-DESKTOP-01：桌面 MapCode Worker 瀏覽器工作階段生命週期（Accepted）

- **ID：** M-02-MAPCODE-DESKTOP-01
- **標題：** 桌面 MapCode Worker 採用 Chrome Extension + Extension Service Worker + Native Messaging host。
- **狀態／核准日期：** Accepted；使用者於 2026-12-20 明確同意方案一。
- **決策：** Travel-Companion 桌面版在使用者發起 MapCode 轉換時，透過專用 Chrome Extension 建立 Native Messaging 連線並啟動本機 host／Worker。連線與 Worker 在同一瀏覽器工作階段內保持可用，後續轉換重用既有程序；單次轉換完成不關閉 Worker。瀏覽器關閉導致 Native Messaging port 失效後，host／Worker 應結束；若轉換期間連線中斷，該次請求回報中斷，下一次使用者發起轉換時重新建立連線及啟動程序。
- **適用範圍：** Windows 桌面 Chrome／Travel-Companion PWA 的本機 MapCode 轉換入口與 Worker 生命週期。每次轉換所使用的 Headless Chrome 暫存 browser/profile 仍依既有規則在單次轉換結束後清理，不改變其生命週期。
- **限制與排除：** 不使用 Windows 登入自動啟動、Startup folder、Task Scheduler、24 小時常駐服務或第二台主機；不得將永久 Bearer token 放入 PWA bundle、命令列、protocol URL 或 log。Android 不支援此桌面 Extension 路徑；手機透過 Windows Worker 的安全 LAN／relay 橋接屬獨立待評估範圍，不在本決策內。此決策不授權安裝 Extension、註冊／修改 Native Messaging host registry 或 manifest、修改正式 PWA／Edge／DB／Secrets、部署、commit 或 push。
- **理由與證據：** PWA 的 `unload`／`pagehide`／heartbeat 無法可靠保證整個瀏覽器關閉時清理程序；Chrome Native Messaging 的 `runtime.connectNative()` 可按需啟動 host，並以 port 生命週期管理連線。這是目前最符合「需求時啟動、同工作階段重複使用、瀏覽器關閉後結束」的桌面機制。參考：https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging 及 https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle。
- **驗收／失效條件：** 實作前及實作中須證明：使用者轉換動作才啟動；連續多次轉換重用同一 Worker；單次完成不關閉；瀏覽器關閉後 Native Messaging port 斷開且 host 與其子程序確實終止；工作中途關閉可回報中斷；下一次使用者轉換重新啟動成功；不產生重複 listener／孤兒程序；安全配對不暴露永久 token。若 Chrome 無法確實終止 host 子程序，須修正程序管理設計並重新驗收，不得降低瀏覽器關閉即失效的要求。
- **權威規格：** 本節及 M-02 §6 的 MapCode 產品行為為決策依據；本節只核准桌面啟動／連線／生命週期架構，不核准正式整合或安裝作業。

**目前執行狀態：** 架構方向已 Accepted；專用 Extension／Native Messaging host 尚未建立，host 子程序終止行為、重複連線、崩潰恢復及安全配對尚未實測。現有 Mapion HTTP Worker 本身可跨多筆轉換維持同一程序；它尚未由 Native Messaging port 管理，因此不能視為瀏覽器關閉即結束的生命週期已完成。每筆轉換仍各自啟動並清理 Headless Chrome 與暫存 profile。下一步僅進行隔離 PoC 與驗收設計；任何安裝、registry／manifest 寫入或正式應用整合須另依明確授權執行。

### 2026-12-20 — MapCode 實作前就緒度盤點與三項前置工作

**範圍與基線**
- 使用者要求持續完成：(1) 將已定案的 MapCode／卡片 UI 行為整理為 TDD RED 測試；(2) 核對景點卡片保存、座標來源、MapCode 持久化與同步契約；(3) 完成 Chrome Extension／Native Messaging 的隔離整合驗證，並持續記錄。
- 本輪基線：`develop`，HEAD／`origin/develop` 均為 `71044cbff4a43e025217b4f59571dc3a32a04c04`；工作樹只有既存未追蹤 `scripts/prototypes/`，未修改或清理。Node `v22.23.2`／npm `10.9.8`。
- 僅依既有 M-02 Accepted 決策盤點；沒有修改應用程式、測試、資料庫、Secrets、Edge Function、Extension 安裝／Registry／Native Messaging manifest、部署或 Git。

**工作 1 — TDD RED 測試範圍（測試案例已拆解；尚未執行 RED）**
- 既有 `scripts/prototypes/mapion-local-worker.test.mjs` 11/11 PASS，覆蓋 Worker loopback／Origin／Host／Bearer、輸入驗證、requestId 去重、單工／冷卻、逾時與回傳格式；它不是 PWA 產品整合測試。
- **歷史 RED 規劃更正：** 本段原先列出的 `territories`／`local.territory`／`local.mapcode` 三欄位 API 驗證已由 Mapion 網頁自動化路線取代，不再作為測試條件。
- 現有三個產品層 TDD 檔已建立：卡片 layout 1 項 RED、卡片 UI 3 項 RED、sync contract 3 項 RED／2 項 PASS。這些是刻意建立的 RED 規格測試，不代表產品功能已實作；sync 測試的 `mapCode`／`mapCodeStatus` 仍是未核准候選欄位。
- Mapion 輸出尚需補測：非空 `data-mapcode` 原樣接受、空值不顯示、`selectedCoordinates` 與請求 WGS84 座標一致，以及本次選單／requestId 新鮮度。不得測試或增加專案自訂 MAPCODE 格式有效性規則。2026-12-20 非日本實測證實 Mapion 對台北、首爾、檀香山均可產生數字 MAPCODE；依使用者最新 Accepted amendment，這是允許的行為，不建立 JPN gate。
- **其餘未覆蓋 RED：** 旅程門檻、保存成功後才觸發、非阻塞保存、取消／保存失敗不觸發、舊碼清除、背景回寫卡片存在及座標一致性、手機不呼叫桌面橋接、桌面自動轉換及人工重試、離線／timeout／host unavailable／invalid payload 分類。需先依實際保存／同步管線確認資料契約，不得猜測正式欄位。

**工作 2 — 卡片保存／資料契約核對**
- `src/types/trip.ts`：`ItineraryItem` 目前含可選 `id`、`place?: { placeId }`、`showWeather`、`travelToNext` 等欄位；沒有卡片層級 `latitude`／`longitude`、`mapCode` 或 MapCode 狀態欄位。`ConfirmedPlace` 只保存 Google Place ID。
- `src/services/itineraryCloudSaveService.ts`：正式每日行程雲端保存呼叫 `tc_save_itinerary_days`，傳入整份 `daysData` JSONB、client ID、expected version、operation ID；RPC 回傳 CAS／version 結果。`supabase/migrations/20261120120000_adr001_stage1_trip_itinerary_edit_enforcement.sql` 顯示 RPC 會驗證使用者、Trip 編輯權限、有效 Lease、Trip row lock、expected version，並透過 transaction-bound authorization marker 允許 `daysData` 更新；版本由 trigger 單一負責。
- 因此 MapCode 欄位若最終放入 `ItineraryItem`，其保存載體可沿用既有 `daysData` JSONB，不代表可直接對 `trips.content` 做 PATCH。背景結果回寫必須遵守既有 Lease／CAS／Pending／sync／history 邊界，不能以舊版 `daysData` 整份覆蓋使用者較新的卡片編輯。
- 已找到可沿用的現有寫入入口：`useTripWorkspace` 的 `saveOptions.mutateLatestTrip`（型別定義約第 113 行）會在 `tryRunWithItineraryTripWriteCoordinator` 內，以最新 `storedRecord`／Pending `daysData` 建立 `latestLocalTrip`，再將 mutation 結果送入原本 Pending、Lease、CAS 及雲端保存流程。現有 Weather Effect 的自動停用卡片也使用此入口（`ItineraryPage.tsx` 約第 1079–1090 行）。MapCode 回寫可用同樣模式，只在 latestTrip 中重新定位 cardId，核對 Place ID 與本次座標後更新 MapCode 欄位；不得自行呼叫 RPC 或 PATCH `trips.content`。此為沿用既有機制的候選，不需先新增資料表。
- 座標解析能力與卡片保存整合必須分開判定：Place ID → Google Places Details `location.latitude/longitude` 的 API 路徑已在 `weather-forecast` Edge Function 測試過（`getCoordinates()` 與 `diagnostics_test.ts`）；但該 helper 是 Weather 私有流程，會讀寫 `weather_place_coordinates` 30 天快取，且 `getStoredCandidateValidation()` 明確要求 `showWeather === true` 及有效預報日期。它不能直接當成現行 MapCode 的座標取得入口，也不得為 MapCode 改動／繞過 Weather 規則。`travel-route` 的 `placeAutocomplete` 只回傳 Place ID／名稱／地址；`placePhotos` 的 Place Details FieldMask 只有 `photos`。`confirmPlaceCandidate()` 只將 Place ID 寫入 draft；卡片保存 handler 建立 `nextEvent` 後呼叫 `onSaveTripDetail()`，沒有取得或攜帶 latitude／longitude。因此，既有 Place ID → 座標 API 路徑有測試證據，但「卡片成功保存後、不依賴 Weather、取得本次最終座標」尚未接通。最小候選是新增獨立、受既有 trip manager 權限保護的 Places Details coordinate lookup action（沿用既有 Google Maps API key，不寫 Weather cache），由保存成功後的背景流程呼叫；結果回寫前再確認卡片仍存在、Place ID 未變，並以同一解析來源核對當前座標。這是設計候選，尚未實作／授權。
- **資料契約結論：** 不需因 `daysData` JSONB 欄位增加就預設新增資料表；但目前不能定案 `mapCode`／pending 狀態如何表達、失敗狀態是否持久化、背景回寫如何安全通過 Lease/CAS，以及舊卡片缺欄位相容方式。未經使用者授權不得改 DB／migration。

**工作 3 — Extension／Native Messaging 隔離整合驗證**
- 已有證據：Worker 11/11 單元測試 PASS；同機 DEV PWA → localhost Worker → Mapion 端到端 HTTP fetch 曾成功；相同 HTTPS PWA Origin 的隔離測試，在只對測試頁暫時覆寫 CSP 後，Loopback LNA／CORS／Mapion 轉換成功。正式 PWA CSP 尚未修改；測試使用的 Bearer token 由隔離 harness 提供。
- 已知阻塞：Worker 目前需要 Bearer token，PWA 沒有安全配對／取得短期 token 的正式流程；不得把永久 token 放進 bundle、命令列、protocol URL 或 log。專用 Chrome Extension、Extension Service Worker、Native Messaging host 尚未建立；既有 Open Browser Use Native Messaging host 的 allowlist 不包含 Travel-Companion Origin，不能重用。
- Chrome Native Messaging 的真實 host 啟動、stdio framing、port 斷線後子程序終止、瀏覽器關閉清理、重連與安全配對，均尚無實測證據。現有 LNA fetch PoC 不等於 Native Messaging PASS。
- M-02-MAPCODE-DESKTOP-01 已核准架構方向，但明確未授權 Extension 安裝、Registry／manifest 寫入或正式 PWA 整合。本輪因此不執行註冊／安裝；可先完成不接觸系統註冊的 protocol harness 設計，但不能把模擬測試宣稱為 Chrome 真實生命週期驗收。
- **安全配對候選（尚未實測／Accepted）：** 不把既有 HTTP Worker 的 Bearer token 配對搬進 PWA。PWA 只向固定 Extension ID 發 `runtime.sendMessage`；Extension manifest 的 `externally_connectable.matches` 僅列正式 PWA 精確 Origin，`onMessageExternal` 再核對 `sender.url`／Origin 及嚴格訊息 schema。Extension 透過 `runtime.connectNative()` 建立長連線；Native host manifest `allowed_origins` 只列該 Extension ID，Host 再核對 Chrome 傳入的 caller origin。這是雙層 Origin／Extension allowlist，不是把 Extension ID 當秘密；可避免永久 Bearer token 進入 PWA、命令列或 protocol URL。Chrome 官方文件確認網頁可透過 `externally_connectable` 向指定 Extension 發訊息，並可由 `sender.url` 驗證呼叫來源；Native Messaging host 只允許 manifest 中列出的 Extension origin。來源：[Chrome message passing](https://developer.chrome.com/docs/extensions/develop/concepts/messaging)、[Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)。
- **隔離 protocol harness 驗收設計：** 用 Node `node:test` 子程序啟動未註冊的 Native Host 測試程式，stdin/stdout 使用 4-byte native-endian length prefix + UTF-8 JSON frame；stdout 僅輸出協定 frame，診斷只寫 stderr。測試需涵蓋 partial frame／多 frame 合併、超長 frame、非法 JSON／schema、未允許 caller origin、requestId 去重、單工及 timeout、轉換結果回傳、stdin EOF 時取消工作並終止 Chrome／Runner process tree、下一次新 host process 可重新啟動。測試 Host 不寫 Registry、不安裝 Extension、不呼叫正式 PWA，也不使用真實永久 token。Chrome 官方 Native Messaging 規格確認 32-bit native-endian 長度前綴、UTF-8 JSON、`runtime.connectNative()` port 存續期間 Host 保持執行，port 銷毀後 Host 結束；模擬 harness 只能驗證 framing／Host 邏輯，最終仍須另做真實 Chrome port／browser-close 驗收。

**阻塞與下一步**
1. 先查明卡片儲存流程中最終座標的實際來源、作用域與保存成功回呼順序，並確認背景回寫如何安全取得現行 Lease／CAS；這是 TDD 可執行化前的必要資料契約。
2. 取得正式可採用的 DENSO 數字 MAPCODE 轉換來源／授權，或由使用者明確決定是否接受目前 Mapion 網頁自動化 PoC 的使用風險。現有 PoC 的技術成功不等於合法、穩定的產品 provider；此項仍是產品轉換器選型阻塞。
3. 安全配對方案及 Extension／Native Messaging 的安裝／註冊授權未完成前，只能進行離線 protocol harness／測試設計，不能完成 Chrome 真實整合驗收。
4. 上述資料契約明確後，建立最小可執行 RED 測試並先確認因目標行為缺失而失敗，再進入 GREEN；不得先寫正式 PWA 功能。

**本輪狀態：** 三項前置工作已完成證據盤點與測試範圍拆解；尚未完成可執行 RED、最終資料契約或真實 Native Messaging 驗收。技術上仍有明確阻塞，尚不能宣稱可直接進入正式功能實作。
### 2026-12-20 — 後續執行紀錄：TDD RED、回寫契約與 Native Messaging 安全設計

**工作 1 — TDD**
- 新增隔離測試 `scripts/test-mapcode-card-layout.test.mjs`，使用專案既有 Node `node:test`，不新增套件。
- 首次執行得到預期 RED：`bottom action row must follow the expand control`。失敗精確指出目前 `CollapsibleItineraryDescription` 把「展開／收合」放在底部 actions row，而不是本文後面；三行 `line-clamp-3` 行為目前仍存在。這是目標行為尚未實作造成的預期失敗，不是測試環境錯誤。
- 既有 Worker 原型測試重新執行：11/11 PASS。
- 既有 `scripts/test-p0-pending-autosync-idempotency.mjs` 重新執行：PASS。
- 尚未建立 MapCode 完整 UI／轉換 RED：持久化欄位與狀態值仍是設計候選，且 DENSO 數字碼 provider 尚未選定；目前不以猜測欄位或 mock provider 自身的方式製造假 RED。
- 專案未安裝 Vitest／React Testing Library／JSDOM；目前相鄰回歸驗證採 Node 腳本式 source contract。若後續需要元件互動測試，優先沿用現有驗證架構或用實際 Chrome 驗收，不為單一功能引入大型測試依賴。

**工作 2 — 保存／座標／回寫契約**
- 更正前次紀錄：Place ID → Google Places Details location 的解析能力已由 Weather Edge Function `getCoordinates()` 及 `diagnostics_test.ts` 測試；但該路徑是 Weather 專用，依賴 `showWeather`、預報日期與 30 天 Weather 座標快取。它不是現行 MapCode 可直接呼叫的入口；依 Accepted 規則，不可為 MapCode 修改或依賴 Weather。
- 現行景點卡片保存 handler 只保存 Place ID，沒有在保存流程取得／攜帶最終 latitude／longitude。候選最小整合為新增獨立 Places Details coordinate lookup action，沿用既有 Google Maps API key 與 trip manager 權限，不寫 Weather cache；卡片成功保存後才呼叫。
- 找到安全回寫路徑：`saveOptions.mutateLatestTrip` 已由既有保存協調器在最新本機／Pending 資料上執行，後續沿用 Lease、Pending Sync、CAS 與既有雲端保存。Weather Effect 已有實際 caller。MapCode 回寫可沿用此入口，先重新定位 cardId，核對 Place ID 及重新解析的座標，再只更新目標卡片；不得用轉換開始時的舊 daysData 覆蓋較新編輯。
- 資料欄位候選（尚未 Accepted）：在 `ItineraryItem` JSONB 加入可選 `mapCode?: string` 及 `mapCodeStatus?: "pending" | "failed" | "not-applicable"`；成功狀態由有效 `mapCode` 本身表示，避免再增加冗餘 `ready`。不保存額外 latitude／longitude 快照，不新增資料表／migration。新卡片保存後標 pending；轉換進行中由 UI 暫態顯示「轉換中」；失敗保留 failed 供重試；有效回應確認非日本時標 not-applicable，避免每次載入重複查詢；地點變更時同次保存清除舊碼並重設 pending。此欄位方案仍需在 RED／相容性審查後確認，不是已定案規格。

**工作 3 — Extension／Native Messaging**
- 重新核對既有原型：目前 HTTP Worker 依賴 Bearer token；這是 PoC 的安全設計，不應直接複製為正式 PWA 配對。
- 根據 Chrome 官方文件整理出較小的雙層來源限制候選：PWA 透過固定 Extension ID 傳訊；Extension 的 `externally_connectable.matches` 只列 PWA 精確 Origin，並在 `onMessageExternal` 再驗證 `sender.url`；Native Host manifest `allowed_origins` 只列專用 Extension ID，Host 也驗證 Chrome 傳入的 caller origin。這可避免永久 Bearer token 放入 PWA、命令列或 protocol URL；仍需實作／隔離驗證，不能宣稱已完成安全配對。
- 已寫出未註冊 protocol harness 的驗收清單：4-byte native-endian length prefix + UTF-8 JSON framing、partial／multiple frames、超長 frame、非法 JSON/schema、caller origin、requestId 去重、單工／timeout、stdout/stderr 分離、stdin EOF 中止並清理 Chrome／Runner process tree、下一次新程序重啟。
- 目前沒有專用 Native Host／Extension 原型，亦未完成真實 Chrome lifecycle 測試。未寫 Registry、未安裝 Extension、未修改 manifest 或正式 PWA。

**目前判定**
- TDD：卡片展開位置已有一項真實 RED；MapCode 轉換與回寫 RED 尚待資料欄位／provider 契約確認。
- 保存：已找到可沿用的安全寫入協調器；最終座標仍缺獨立非 Weather lookup action。
- Native Messaging：安全來源限制及 protocol 驗收方案已有可執行設計；Host 實測仍未完成。
- 仍有實質阻塞：DENSO 數字 MAPCODE 來源／演算法的獨立固定碼值驗證、座標 lookup action、MapCode 狀態欄位相容方案，以及 Native Host 真實生命週期驗收。
- 本次只新增一個預期 RED 測試檔並更新本文件；沒有修改產品程式、資料庫、Secrets、Edge Function、Extension 安裝／Registry、部署或 Git commit／push。

### 2026-12-20 — 交接續作：MapCode 同步 RED 與 Native Messaging Host protocol harness

**工作 1 — TDD／RED**
- 既有 `scripts/test-mapcode-card-layout.test.mjs` 重新執行仍為預期 RED：展開／收合控制目前仍位於底部 actions row，尚未移至本文之後；原三行截斷 class 仍存在。
- 新增 `scripts/test-mapcode-card-ui-contract.test.mjs`，3 項預期 RED：成功時顯示純 MapCode 數值、不加「MapCode」標籤；pending 顯示「轉換中」；手機顯示可操作文字「請在電腦版瀏覽器下再次嘗試」並重新進入轉換流程。現有產品 UI 尚無這些元素，故 3/3 RED。
- 新增 `scripts/test-mapcode-sync-contract.test.mjs`，共 5 項：3 項預期 RED、2 項 PASS。PASS 證實 `ensureItineraryDaysDataIds()` 保留可選欄位，且 `sameItineraryDaysData()` 會察覺 MapCode 狀態差異。RED 確認一個新的實質資料同步缺口：`mergeCardFields()` 只複製 `CARD_FIELD_GROUPS` 列出的欄位，現有清單沒有 MapCode；當雲端 MapCode 背景回寫與本機其他卡片欄位編輯併發時，MapCode 會被丟失；兩端 MapCode 不同也不會產生衝突；舊卡片與新狀態合併時狀態同樣會丟失。
- 後續實作時必須把 `mapCode` 與其狀態作為同一個原子欄位群組納入 `CARD_FIELD_GROUPS`，確保併發合併不丟值且能正確報衝突；目前只建立 RED，未修改同步程式。
- 本輪新增的 UI／同步 RED 都是依已接受產品行為及現行同步函式建立，不代表已核准正式 UI、資料欄位或 provider 實作。

**工作 2 — 保存／資料契約補充核對**
- `ensureItineraryDaysDataIds()` 對既有卡片保留原物件；補 ID 時以 `{ ...item, id }` 展開，因此可選 MapCode 欄位不會被這個步驟清除。
- `sameItineraryDaysData()` 使用遞迴完整值比較，會察覺 MapCode 欄位差異；真正缺口在 `mergeCardFields()` 的白名單群組，不是 JSONB 或完整相等比較。
- `useTripWorkspace` 的 `saveOptions.mutateLatestTrip` 會以最新 stored record／Pending `daysData` 建立 `latestLocalTrip`，再交回既有 Pending、Lease、CAS 與雲端保存流程；MapCode 背景回寫應沿用此入口，不直接 PATCH `trips.content`，也不可用轉換開始時的舊 `daysData` 覆蓋最新卡片。
- `confirmPlaceCandidate()` 只把 `getConfirmedPlace(candidate)` 寫入 draft，而 `getConfirmedPlace()` 只回傳 `{ placeId }`；沒有取得座標。
- `saveItem()` 建立 `nextEvent` 後，直接把包含 Place ID、但不含 latitude／longitude 的卡片交給 `onSaveTripDetail()`。只有 `saveResult.localSaved === true` 才結束保存流程。故目前不存在「Google Places Details 已取得最終座標、但卡片保存尚未發生」的確切位置；此版本的卡片 save path 完全尚未取得該座標。
- `travel-route` 的 Places Details `FieldMask: location` 僅出現在 `resolvePlaceTimeZone(origin.placeId)`，而且只在 Transit route cache miss／reservation 流程中呼叫；取得的 origin 座標只用於 Time Zone API，不回傳／保存至景點卡片。Autocomplete FieldMask 僅取 Place ID／名稱／地址；`placePhotos` 的 Details FieldMask 僅取 `photos`。
- Weather Edge `getCoordinates()` 雖會取得 Google Places Details `id,location`，但需有 Weather 候選卡片／預報條件，使用獨立 `weather_place_coordinates` 快取及 `tc_weather_store_coordinates` RPC。它不屬卡片保存，也不能改用此 Weather 專用路徑當 MapCode 座標來源。
- **結論：** 最終座標取得尚未與 ItineraryPage save handler 接線，不是已存在卻未保存。下一個整合點應在既有卡片 save 成功後的背景階段，經獨立非 Weather Places Details lookup 取得該 Place ID 的 WGS84，再進 Mapion 流程；本次只定位問題，沒有實作 lookup action 或更改產品流程。
- `saveOptions.mutateLatestTrip` 可在既有保存 coordinator 取得最新 stored／Pending daysData 後安全修改目標卡片，並重走既有 Lease、Pending Sync、CAS 路徑；但目前沒有座標 lookup action 或 MapCode 回寫 caller 接入此機制。
- 欄位仍是候選、未 Accepted：`ItineraryItem.mapCode?: string`；`mapCodeStatus?: "pending" | "failed" | "not-applicable"`。成功以有效 `mapCode` 表示；新保存且待轉換的卡片為 pending；轉換／座標取得失敗為 failed。不得因座標位於日本以外而標示 not-applicable；旅程不符合 `selfGuided + JPY` 時不觸發轉換。舊卡片缺欄位必須保持可讀，不做全量回填或新增 DB migration。此候選尚待實作前相容性審查及正式定案。

**工作 3 — Extension／Native Messaging 隔離驗證**
- 新增 `scripts/prototypes/mapcode-native-host.mjs`：實作 4-byte native-endian length prefix + UTF-8 JSON framing、partial／multiple frame 解碼、64 KiB inbound frame 上限、嚴格 request schema、精確 Extension Origin 比對、requestId 去重與衝突偵測、單工序列處理、MapCode 回應格式／座標一致性驗證。
- Host 將 Chrome 傳入的 caller origin（Node `process.argv[2]`）與 `MAPCODE_EXTENSION_ORIGIN` 設定值做精確比對；正式 Chrome Native Messaging 文件確認 caller origin 是 host 的第一個命令列參數，並確認 `connectNative()` port 存續期間 host 持續執行。此處以測試用 Extension ID 驗證，不代表已有正式 Extension ID 或 manifest。
- Host stdin EOF 會 abort 當前轉換；`runMapionHeadlessRunner()` 收到 abort／timeout 時會終止 Runner process tree。stdout 僅輸出協定 frame，Runner 診斷導向 stderr；不含永久 Bearer token。
- 新增 `scripts/prototypes/mapcode-native-host.test.mjs`，9/9 PASS：Origin allowlist、partial frame、multi-frame、requestId 去重／衝突、schema／JSON／座標驗證、超長 frame、EOF abort、Runner 及 descendant process tree 終止、真實 CLI stdio framing。
- **驗證界線：** 這是離線 protocol harness，不是 Chrome 真實 Native Messaging 驗收；尚未安裝專用 Extension、建立正式 host manifest／Registry、驗證真實 `runtime.connectNative()` port、Chrome 關閉與 Extension Service Worker 重連生命週期。不得把 9/9 PASS 說成 Chrome 整合完成。

**目前判定與阻塞**
- TDD：卡片展開位置 1 項 RED、MapCode UI 3 項 RED、MapCode 同步合併 3 項 RED；尚未進入 GREEN。
- 保存契約：最新資料回寫入口已確認；MapCode 欄位群組缺口已由可執行測試證實；獨立非 Weather 座標 lookup action 尚未建立。
- Native Messaging：protocol harness 已完成且 9/9 PASS；真實 Chrome／Extension lifecycle 尚未驗收。
- 仍未解除的產品阻塞：獨立非 Weather 座標 lookup action；MapCode 欄位候選定案與 merge group RED 修復；Mapion 選單座標／新鮮度驗證；專用 Extension／host 的真實 Chrome 驗收（需另行明確授權安裝／註冊）。DENSO API provider／使用權及其官方 fixture 已由 Mapion 取碼決策取代，不再是阻塞。
- 本次新增兩個隔離 Native Host prototype 檔、兩個 MapCode RED 測試檔並更新本文件；未修改 `src/` 產品程式、`package.json`、DB、Secrets、Edge Function、正式 PWA CSP、Extension manifest／Registry；未安裝、部署、commit 或 push。

**本次實際驗證結果**
- `scripts/prototypes/mapion-local-worker.test.mjs`：11/11 PASS。
- `scripts/prototypes/mapcode-native-host.test.mjs`：9/9 PASS。
- `scripts/test-p0-pending-autosync-idempotency.mjs`：PASS。
- 本次新增／既有 5 個 MapCode 測試檔及 Native Host prototype：ESLint PASS。
- 三組 MapCode RED（卡片展開 1 項、UI 3 項、同步合併 3 項）均維持預期失敗，確認失敗點是尚未實作的目標行為，不是測試啟動或環境錯誤。

### 2026-12-20 — 三項前置工作續行：Native Host 端到端 EOF、資料契約與標準衝突核對

**工作 1 — TDD RED 測試補強**
- 重新執行卡片展開位置測試：1/1 預期 RED，失敗點仍是展開控制尚未移到本文之後；三行截斷行為保留檢查已執行。
- 調整 MapCode UI RED：pending 測試不再假設未 Accepted 的 `mapCodeStatus` 欄位；手機重試測試只要求核准文案及互動入口，不綁定尚未定案的 handler 函式名稱。3/3 預期 RED，分別缺少成功數值顯示、轉換中狀態文案及手機重試連結。
- 同步合併測試維持 3 RED／2 PASS。RED 直接呼叫正式 `mergeItineraryDaysData()`，證實 MapCode 候選欄位目前未列入 `CARD_FIELD_GROUPS`；PASS 證實舊卡片補 ID 與完整資料比較不會清除／忽略可選欄位。
- **測試界線：** 目前 UI 測試沿用專案既有 Node source-contract 方式，尚非 React 元件互動測試；它們只能證明現有程式碼尚無指定呈現片段，不能證明未來 handler 的完整行為。MapCode 欄位及狀態仍未 Accepted，故不得進入 GREEN 或據此修改產品型別／同步程式。

**工作 2 — 保存／同步契約核對**
- 重新核對 `ItineraryItem`：目前只有 `place?: ConfirmedPlace`（Place ID），沒有 latitude／longitude、MapCode 或狀態欄位。
- `saveItem()` 建立 `nextEvent` 後呼叫 `onSaveTripDetail()`；只有 `saveResult.localSaved === true` 才結束保存流程。現行保存可能是 local pending、尚未 cloudSynced；這符合離線優先的保存形態，但 MapCode 背景轉換必須明確以本機已保存的最新卡片為來源，不可要求雲端同步先完成。
- `mutateLatestTrip` 在既有 coordinator 中取得最新 stored record／Pending `daysData`；MapCode 背景回寫應在該 callback 內重新定位 cardId，重新讀取該卡片目前 Place ID／座標，通過核對後只修改目標卡片，再交回既有保存協調器。不能直接 PATCH `trips.content`，也不能以轉換開始時的舊 `daysData` 覆蓋新編輯。
- `CARD_FIELD_GROUPS` 是卡片欄位三方合併的白名單；未列入欄位不會自動參與雲端／本機合併。若未來採用 `mapCode` 與狀態欄位，兩者應以單一原子群組處理，避免成功碼與狀態分裂；這是相容性必要條件，不代表欄位方案已核准。
- Place ID → Places Details 座標能力已有 Weather 私有流程測試，但其 `showWeather`／預報日期／Weather 座標快取不是 MapCode 可用入口。景點卡片保存 handler 目前不取得最終座標；獨立非 Weather coordinate lookup action 仍是未完成設計，不可偷用 Weather 流程。
- 不新增座標快照或 revision。背景回寫前必須確認卡片仍存在，且重新解析的目前有效座標與本次轉換座標一致；不一致即丟棄結果。

**工作 3 — Native Messaging 隔離整合**
- 在既有 9 項測試上新增一項組合測試：Native Host 收到有效轉換 frame 後啟動 Mapion Runner 與其 descendant，再以 stdin EOF 模擬 Native Messaging port 關閉；確認 Host abort、Runner 及 descendant process tree 均終止。
- `scripts/prototypes/mapcode-native-host.test.mjs` 現為 **10/10 PASS**。這補上先前兩個分離測試之間的整合缺口（Host EOF abort → Runner signal → Windows process-tree termination）。
- 此測試仍是離線模擬；不等同 Chrome 真實 `runtime.connectNative()` port disconnect、Chrome browser-close、Extension Service Worker restart／reconnect、安全配對或正式 Extension 安裝驗收。這些仍受未授權安裝／Registry 寫入限制。

**外部標準／provider 衝突（SUPERSEDED；僅保留歷史研究，不再是現行阻塞）**
- 以下曾比較 DENSO 官方 MAPCODE、Mapcode Foundation API 與 DENSO Posting Policy；當時的疑慮已由使用者確認的 Mapion 網頁自動化取碼方向取代。
- 現行流程直接讀取 Mapion 頁面產生的日本數字 MAPCODE，不使用 Mapcode Foundation API，也不以其 `territories`／`local.territory` 回應作資格依據。
- DENSO Posting Policy 不再列為此 PWA 景點卡片純數字顯示的前置阻塞；不得因此自行增加 logo／標籤或改變既定 UI。這不代表本專案開發 DENSO 商業導航服務，也不代表取得其專有演算法／資料授權；本專案不複製演算法，只讀取 Mapion 網頁結果。
- 本段所列舊 API／政策研究只保留作為決策沿革，不再要求重新選 provider、申請 API、評估費率／SLA 或建立 DENSO API fixture。

**本次重新核對（截至 2026-12-20 的既有狀態；2026-12-21 本輪測試另記於下方 Accepted amendment）**
- 五個 MapCode 產品層測試檔合計 30 項：23 PASS、7 RED。7 項 RED 分別是 layout 1、UI 3、sync 3；均因產品功能／同步欄位尚未實作或測試候選欄位尚未進入正式資料契約，不是 Mapion Worker／Native Host 測試失敗。
- `scripts/prototypes/mapion-local-worker.test.mjs`：截至該日 11/11 PASS。
- `scripts/prototypes/mapcode-native-host.test.mjs`：截至該日 10/10 PASS。
- `npm run verify:docs-links`：截至該日 197 份 Markdown、521 個本地目標通過。
- `git diff --check`：截至該日 PASS。以上為 2026-12-20 歷史快照；本次 2026-12-21 測試、文件檢查及未修改範圍另見下方 Accepted amendment。

**現行待辦**
- 現行實作準備審查結論：**Not Ready**。先完成本文件末尾「2026-12-20 — MapCode 實作準備度技術審查」列出的阻塞；不得重開已定案的 Mapion 取碼路線或 JPN gate，也不得回到 API provider 比較。

### 2026-12-20 — MapCode 實作準備度技術審查（Not Ready）

**審查範圍與依據**
- 依本 ADR 最新 Accepted 決策，檢查 ItineraryItem／ConfirmedPlace 型別、saveItem() → onSaveTripDetail() → saveItineraryTripDetail() 保存路徑、itinerarySync.ts 卡片合併規則、Mapion bridge／runner／Native Host 原型及五個 MapCode 測試檔。
- 2026-12-20 原審查只做文件與技術審查，未修改 src/ 產品程式、原型程式、測試程式、資料庫、Secrets、Edge Function、Extension／Registry／Manifest；未安裝、部署、commit 或 push。原審查的測試狀態為該日快照，2026-12-21 原型更新測試結果見本文件末尾 amendment。

**確定阻塞（未達實作標準）**
1. **已解除（2026-12-21 Accepted）：輸入座標驗證。** Worker、Native Host、Headless runner、Mapion browser bridge 均改為只驗證 finite WGS84 合法範圍（latitude -90..90、longitude -180..180），不再設日本座標框；Worker／Native Host worldwide 座標回歸測試通過。
2. **已解除（2026-12-21 Accepted）：MAPCODE 格式限制。** Worker 與 Native Host 已移除 `MAPCODE_PATTERN`，只檢查字串非空並原樣傳遞 Mapion 回傳值；不限制位數、長度、分組或字元。空白／空字串視為未提供，不顯示。
3. **選單座標尚未真正驗證。** Bridge 會回傳 selectedCoordinates，但 Worker／Native Host 只核對 runner 回傳的 latitude／longitude（即輸入座標回傳值），沒有解析 selectedCoordinates 並與本次輸入比較。因此現有「座標一致」測試證據不足以證明 Mapion 選單實際選中的座標相同。
4. **request freshness／關聯鏈未完成。** requestId 在 Worker／Native Messaging 外層處理，但 Mapion bridge 輸出的 DOM 結果沒有帶入並驗證同一請求關聯；目前也沒有明確的選單新結果事件／nonce 驗證。每次 runner 使用全新 Headless Chrome 可降低跨請求殘留風險，但不能取代選單座標及結果新鮮度的明確檢查。
5. **資料欄位與同步契約尚未定案。** ItineraryItem 沒有 MapCode 欄位；itinerarySync.ts 的 CARD_FIELD_GROUPS 是明確白名單，尚未包含 MapCode 值／狀態欄位。同步 RED 已證實候選 MapCode 結果可能在三方合併時遺失或無法正確形成衝突。欄位名稱與狀態枚舉仍不得直接採用測試中的候選值；定案後值與狀態須作為同一原子群組，並同步納入衝突呈現／處理。
6. **保存後安全回寫尚未接線。** saveItem() 只有在 saveResult.localSaved === true 才結束保存；saveItineraryTripDetail() 會先處理最新 Pending／rebase／路線重算，再保存本機資料。其回傳值只有 localSaved／cloudSynced，不回傳最終 rebase 後卡片。背景結果不可用轉換開始時的舊 daysData 覆蓋後續編輯；須沿用既有 write coordinator／mutateLatestTrip，重新定位 cardId 並核對目前 Place ID／WGS84 座標後，只更新目標卡片。另外 ItineraryPage 尚有複製卡片等其他保存入口；實作時須盤點所有會產生含已確認 Place ID 卡片的保存路徑，不能只接一般 saveItem() 而漏掉其他已保存卡片。
7. **正式 Extension／Chrome 整合尚未存在。** Native Host protocol harness 截至 2026-12-21 為 11/11 PASS，只證明 framing、Origin 驗證、requestId、EOF abort 及子程序清理邏輯；專用 Extension、Extension Service Worker、正式 Native Messaging manifest／Registry、runtime.connectNative() 真實 port、browser-close、restart／reconnect、安全配對及 PWA 訊息入口均未實測。這是正式端到端驗收阻塞，且安裝／註冊仍須另行明確授權。

**測試結果與有效性判讀**
- 本輪實際執行五個 MapCode 測試檔：30 項，23 PASS、7 FAIL。其中 mapion-local-worker.test.mjs 11/11 PASS、mapcode-native-host.test.mjs 10/10 PASS；MapCode／卡片契約測試合計 9 項，2 PASS、7 FAIL。
- 7 項 FAIL 分布：卡片展開位置 1 項、MapCode UI 3 項、同步 3 項。UI 3 項分別缺少成功碼值顯示、轉換中、手機端可操作重試連結；同步其中 2 項確實證明 MapCode 欄位未納入 merge／conflict 白名單，另 1 項仍期待 not-applicable，但此狀態隨 JPN gate 取消已不再適用，該測試案例應修正，不可當作現行需求。
- 卡片展開位置測試是既有卡片 UI 契約，與 MapCode 轉換核心分開追蹤；它目前失敗是因展開／收合控制仍在底部 action row，尚未達該項 UI 契約。
- UI 測試目前是 Node source-contract 測試，不是 React 元件互動測試；通過後仍需元件層級測試。現有 MapCode 測試尚未涵蓋旅程資格、保存成功後觸發、非阻塞保存、舊碼清除、取消／保存失敗、stale-result guard、手機不呼叫桌面橋接、桌面自動轉換／人工重試及離線／timeout／host unavailable。
- 這些測試目前以手動 node --test 執行，package.json 尚未提供 MapCode 專用 test script；後續需納入可重複的標準驗證入口。

**已確認可沿用的既有欄位**
- 旅程資格不需要新增欄位：TripMeta 已有 currencyConfig.code，TripMeta.mode 與 TripDetail.content.mode 也已有旅程型態資訊。但 mode 對舊資料可能缺值，實作須沿用專案既有 legacy mode normalization／fallback，不可只讀某一個 optional mode 欄位；幣別應讀取旅程預設 currencyConfig.code，而非費用項目的個別幣別。

**非阻塞風險／原型界線**
- mapion-coordinate-bridge.mjs 透過 Mapion 頁面私有 React Fiber／hook 內部取得 MapLibre map instance，再觸發 contextmenu。這沒有複製 Mapion bundle／演算法，但屬非公開頁面內部結構；Mapion 前端更新可能使流程失效，需保留明確失敗回報並建立真實頁面 smoke test。
- mapion-local-worker.mjs 與 mapcode-native-host.mjs 是隔離原型，尚不是已安裝的正式 Extension + Native Messaging 現行入口；日本座標限制與 MAPCODE regex 已依 2026-12-21 amendment 移除。Native Host 程序可在同一 Native Messaging session 內接收多筆 frame，透過 stdin EOF／close 終止並取消進行中 runner；實際 Chrome browser-close → port close → host termination 仍未在已安裝 Extension 中驗收。
- 每次轉換建立及清理獨立 Headless Chrome 暫存 profile，與已 Accepted 的「Native Host／Worker 在同一瀏覽器工作階段重用」並不衝突；但必須由真實 Extension lifecycle 證明 Host 重用、單次 Chrome 清理及 browser-close 終止。

**達到實作標準前的 Next Move（歷史審查清單；SUPERSEDED／已由 2026-12-21 至 2026-12-26 後續實作逐項更新）**
> 本清單記錄 2026-12-20 審查時的 Not Ready 狀態，不是目前待辦。原型、資料欄位、保存觸發、背景回寫、兩階段 round-trip 與本機測試的最新實作狀態，請以本文件開頭的現行狀態及 2026-12-26 發布紀錄為準；後續使用者已回報轉換程式與 PWA 實機測試通過。
1. 當時規劃依 2026-12-21 Accepted amendment 修正 prototype 的全球有效 WGS84 及 Mapion 非空碼值原樣傳遞；已在後續實作完成。
2. 當時待補的 Mapion 最終驗證，已於 2026-12-26 改定為兩階段 round-trip：以第二次 `q=mapcode:` 解碼座標作唯一最終核對，並已實作於 Bridge／Runner／Native Host／PWA Worker。
3. `ItineraryItem.mapCode`、手動／自動來源、保存契約與既有同步合併的缺口，已在後續產品程式及回歸測試完成；不新增 DB migration。
4. 保存成功後背景轉換、舊碼保護、stale-result guard、手機／桌面路由與重試已依後續核准範圍實作及測試。尚待實際安裝後完成專用 Extension／Native Host 真實 Chrome lifecycle 與 PWA 卡片 UI 寫回驗收。
5. prototype／Native Host 測試 37/37、桌面 installer contract tests 10/10 已通過；安裝器 1.1.3 建置並發布下載資產。BUG045 在實機整合驗收完成前維持 OPEN。

**結論（歷史摘要；SUPERSEDED 2026-12-26）：** 本段曾將第一次 Mapion 右鍵選單的 `#popup-item-coord` 當作 MAPCODE 最終核對座標，並寫明不得執行第二次 `q=mapcode:` 解碼。此流程已被本文件後段「### 2026-12-26 — BUG045 兩階段 MAPCODE round-trip 驗證（Accepted amendment；取代同日舊流程）」完整取代。現行唯一規則為：第一階段用原始 WGS84 取得候選 MAPCODE；第二階段將候選碼送入 Mapion `q=mapcode:` 獨立解碼，只以第二次解碼座標依兩軸正負號／整數部分／小數點後兩位截斷規則核對。第一次選單座標僅為取碼紀錄，不作最終接受依據。其餘全球有效座標、不設日本地理 gate、Mapion 原樣碼值、requestId 與錯誤分類原則依後續最新 Accepted amendment 維持。

### 2026-12-20 — 使用者再次釐清 Mapion 結果接受規則（Accepted amendment；後續 2026-12-21 原型定案延續本規則）

1. **座標範圍：** 只要旅程符合既定 `selfGuided + JPY` 啟用條件，所有有效 WGS84 座標一律送交 Mapion 網站處理，不論位於日本或非日本。不得增加日本地理 gate、國別判定、時區判定或日本附近座標框；此規則只決定哪些輸入送交 Mapion，不代表 Mapion 的非空回傳值可直接接受。
2. **輸出接受：** Mapion 網站提供非空 MAPCODE 後，必須先依 2026-12-24 已 Accepted 的 round-trip 座標比對規則，核對原始請求 WGS84 與 Mapion 使用同一 MAPCODE 解碼所得座標；緯度、經度兩軸各自的正負號、整數部分及小數點後前兩位都相同（小數直接截取／截斷，不四捨五入）才接受，並原樣記錄、保存及顯示。任一軸不符、解碼座標缺失或無效，均拒絕該 MAPCODE、不顯示且不得交給 Host／PWA 當作成功結果。不得自行制定 MAPCODE 首組位數、總長度、分組或字元格式限制；不得以自訂 regex 或其他格式規則拒絕已通過座標比對的 Mapion 回傳值。Mapion 無回傳非空值仍是不提供結果，不顯示。
3. **車機相容性：** 不再調查、驗證或質疑 Mapion 回傳值是否適用日本車機。此項不是技術審查、實作阻塞或驗收條件。
4. **延續決策：** 本 amendment 只澄清座標範圍與 Mapion 輸出接受方式，並取代本文件先前任何相反的日本座標限制、MAPCODE 位數／格式白名單及車機相容性調查要求。既有 `selfGuided + JPY` 旅程門檻、卡片成功保存後背景轉換、非阻塞保存、手機／桌面路由、座標關聯、request freshness、保存後安全回寫及 Extension + Native Messaging 架構均維持原定案；沒有實際衝突不得重開。
5. **授權界線：** 本 amendment 授權更新決策文件及索引，不代表授權修改產品程式、測試程式、資料庫、Secrets、Edge Function、安裝 Extension、寫入 Registry／Manifest、部署或 Git commit／push。

### 2026-12-21 — Mapion 原型移除日本座標限制及自訂碼值限制（Accepted；使用者本次定案）

**技術決策生效範圍**
- 本節將 2026-12-20 已接受的「全球有效 WGS84、Mapion 非空碼值原樣接受」規則轉成 prototype 具體驗收條件；不重新開放 geo gate 討論。
- 同一規則適用 Worker 與 Native Host 的 request ingress、runner response validation；Headless runner 與 browser bridge 亦只驗證 WGS84 數值有效性。此處的「碼數限制」指自訂 MAPCODE pattern／位數／長度限制，不涉及 JSON／IPC frame 或 stdout 傳輸安全上限。

**卡片保存與 Google Places Details 時序調查（2026-12-21 更新；只記錄目前整合進度）**
- `confirmPlaceCandidate()` 仍只把 `getConfirmedPlace(candidate)` 寫入 draft；`getConfirmedPlace()` 仍只回傳 `{ placeId }`，候選確認時不查座標。
- `saveItem()` 建立 `nextEvent` 後仍先呼叫 `onSaveTripDetail()` 保存不含座標的卡片。只有 `saveResult.localSaved === true` 才會排入 MapCode 背景流程；因此座標查詢不阻塞卡片保存，也不在候選搜尋／選取時執行。
- 已新增獨立 `travel-route` action `placeCoordinates`，使用既有 trip manager 權限及 `GOOGLE_MAPS_API_KEY`，Google Places Details FieldMask 僅取 `id,location`，核對回傳 Place ID 與 WGS84 後即時回傳座標；不讀寫 Weather cache，不新增 DB 欄位／表／migration。
- 座標查詢抽出為 `supabase/functions/travel-route/placeCoordinates.ts`；`placeCoordinates.test.ts` 覆蓋精確 FieldMask、Place ID 不符、缺少 location、無效 WGS84、輸入錯誤及上游失敗。
- `travel-route` 其他 Places Details 使用仍維持原狀：Transit timezone resolver 只供 Time Zone API；Autocomplete 只回 Place ID／名稱／地址；Photos action 只取 photos。
- Weather Edge `getCoordinates()` 仍是獨立 Weather 生命週期，MapCode 不依賴或修改它。
- App 透過已正規化的 `currentTrip.content.mode` 與 `selectedTripMeta.currencyConfig.code` 傳入 `isMapCodeEligible`；只有 `selfGuided + JPY` 旅程排入桌面轉換。
- ItineraryPage 已在一般新增卡片、確認地點變更及跨日複製卡片的保存成功分支接入非阻塞轉換；複製卡片在建立新 ID 時會去除來源 MapCode，避免複製舊地點碼。轉換中的 pending／failed 僅為暫態 UI 狀態，不持久化。
- MapCode 座標回寫使用 `saveOptions.mutateLatestTrip`，於最新 stored／Pending daysData 中重新定位唯一 cardId、核對 Place ID 與重新取得之 WGS84，僅更新目標卡片並走既有 Lease／Pending Sync／CAS。獨立 writeback tests 覆蓋最新其他欄位保留、卡片刪除／Place ID 變更／座標變更、重複 cardId 及六位小數核對。
- **資料契約已於 2026-12-21 Accepted；產品實作尚未完成：** `ItineraryItem` 採用可選獨立字串欄位 `mapCode?: string`，只持久化 Mapion 成功回傳的非空碼值原文；不加入 `mapCodeStatus`，不把碼值併入 `desc`，也不保存 pending／failed／not-applicable 等持久化狀態。`CARD_FIELD_GROUPS` 必須新增只包含 `mapCode` 的獨立原子群組，讓既有三方 merge／conflict 流程涵蓋此欄位。未列入白名單前的同步 RED 仍是有效缺口；產品型別與 merge 尚未實作，跨裝置同步尚未達可用標準。舊卡片缺少 `mapCode` 時維持原樣，不回填、不新增 DB migration。
- **Extension 界線：** PWA 已有以固定 Extension ID 訊息呼叫的候選 adapter，但本機尚無正式 Extension ID／Extension service worker 專案，亦未安裝／註冊；因此真實桌面轉換入口仍待既有 Extension 授權及整合。手機不呼叫桌面 adapter，手機提示／重試 UI 尚未接線。

**本次原型改動與驗證**
- `mapion-local-worker.mjs`、`mapion-headless-runner.mjs`、`mapion-coordinate-bridge.mjs`、`mapcode-native-host.mjs` 的輸入驗證統一為 finite WGS84：latitude `-90..90`、longitude `-180..180`；非日本台北、首爾、檀香山及 WGS84 四角極值可通過驗證，超出數值範圍仍拒絕。
- Worker 與 Native Host 的 runner 輸出檢查及 Native Host 訊息回應不再使用數字 MAPCODE regex，接受任何非空字串並原樣傳回；只空白字串視為無碼，不回傳有效碼值。保留 stdout transport size guard，該限制是傳輸完整性保護，不是 MAPCODE 格式／碼數限制。
- `scripts/prototypes/mapion-local-worker.test.mjs`：11/11 PASS，涵蓋全球 WGS84 與自訂非數字／不同長度碼值原樣輸出。
- `scripts/prototypes/mapcode-native-host.test.mjs`：11/11 PASS，涵蓋全球 WGS84／界線、回傳非數字／不同長度碼值原樣輸出、空值與座標不一致拒絕、Native Messaging frame／EOF／子程序清理。
- 另以隔離 CLI smoke check 驗證 Headless runner 的台北座標已通過 WGS84 gate 並進入 Chrome 啟動階段（用刻意不存在的 Chrome executable 得到 spawn ENOENT）；Bridge 的台北座標已通過 WGS84 gate 並進入 CDP 連線階段（本機 9222 未啟動時得到 ECONNREFUSED）；超出 WGS84 的 Bridge 輸入仍於入口以 exit 2 拒絕。未連接真實 Chrome／Mapion 重跑轉換。
- Bridge 選單實際 selectedCoordinates 與輸入座標比對，以及 request freshness 仍未實作，屬既有獨立阻塞，非本次核准的座標範圍／碼值限制修正範圍。

**生命週期落實邊界**
- 延續 `M-02-MAPCODE-DESKTOP-01`：同一 Chrome session 的 Native Messaging host／Worker 重用；單筆 Headless Chrome／temporary profile 每次轉換建立並清理。
- Native Host prototype 已可在單一 Native Messaging session 內處理多筆 frame；stdin EOF／close 會取消 active conversion 並終止 runner process tree。獨立 `mapion-local-worker.mjs` 仍是 HTTP 原型，尚未掛接 Native Messaging port；真正的 browser close → port disconnect → host termination 未安裝 Extension 實測。未改用每筆轉換結束關閉 Native Host，也未加入 Windows auto-start、Task Scheduler 或常駐服務設定。

1. **輸入座標驗證：** Worker、Native Host、Headless runner、Mapion browser bridge 四層一致僅驗證 WGS84 數值有效性：latitude 為 finite number 且介於 -90 至 90；longitude 為 finite number 且介於 -180 至 180。不得加入日本或其他地理區域限制，不論輸入位於日本或其他國家／地區皆可繼續 Mapion 轉換流程。
2. **MAPCODE 接受：** Worker 與 Native Host 不得以自訂 regex、位數、長度、分組或字元格式限制 Mapion 的輸出。Mapion 提供非空字串時，必須原樣傳遞；空字串／僅空白字串視為沒有提供結果，不傳遞為有效碼值。transport JSON／runner 輸出完整性限制仍可保留，但不得把它用作碼值格式白名單。
3. **瀏覽器工作階段生命週期：** 延續既有 `M-02-MAPCODE-DESKTOP-01`，不重新定義：Native Messaging host／Worker 在同一個 Chrome 瀏覽器工作階段內保持可用並重用，單次轉換完成不可關閉 Worker；Chrome 關閉造成 Native Messaging port 失效時，host／Worker 應終止。每一筆轉換使用的 Headless Chrome 與暫存 profile 仍在該筆轉換結束後清理。不得將「每次轉換建立／清理 Headless Chrome」誤解為「每次轉換結束關閉 Worker」，亦不得啟用 Windows 開機／登入自動啟動或 24 小時常駐服務。
4. **本輪原型落實：** 已更新 `mapion-local-worker.mjs`、`mapcode-native-host.mjs`、`mapion-headless-runner.mjs`、`mapion-coordinate-bridge.mjs` 的座標界線；Worker 與 Native Host 的兩階段輸出檢核均改為只檢查非空 MAPCODE，保留原始字串。Native Host session 可跨多筆 Native Messaging frames 重用；runner 每次仍建立隔離 Headless Chrome profile 並於結束清理。
5. **生命週期驗證狀態：** Native Host stdin EOF／close → abort → runner process tree termination 已有隔離測試；但本輪沒有建立／安裝 Extension、Native Messaging host manifest 或 Registry，因此真正 Chrome browser-close → Native Messaging port disconnect → host 終止，仍須在既有隔離 Host／Chrome 整合驗收中證明，不得標示已完成。
6. **授權範圍：** 本次核准只包含 Mapion 隔離 prototype、其針對性測試與 M-02／索引文件更新；不授權修改產品 `src/`、正式 PWA／Edge Function／DB／Secrets、Extension 安裝、Registry／Manifest、部署、commit 或 push。

### 2026-12-21 — MapCode 簡化為卡片獨立持久化文字值及成功即時顯示（Accepted amendment）

**使用者核准的資料契約**
- MapCode 以一般卡片文字資料的持久化方式處理：在 `ItineraryItem` 使用可選獨立欄位 `mapCode?: string`。它與 `desc` 分開，不併入本文；本文編輯與 MapCode 保存／合併彼此獨立。
- 只保存 Mapion 已成功回傳且通過既有座標關聯／request freshness 檢查的非空 MAPCODE 原始字串。保留 Mapion 原始分組、字元及格式，不另行正規化。
- 不持久化 `mapCodeStatus` 或其他轉換狀態欄位；不保存 `pending`、`failed`、`not-applicable` 或冗餘的 `ready`。轉換中的 pending、失敗及重試提示只屬目前畫面的暫態 UI 狀態，不寫入旅程資料。舊候選 `mapCodeStatus` 與 `not-applicable` 全面標記為 SUPERSEDED，不得再作為產品型別或測試契約。
- 舊卡片沒有 `mapCode` 欄位時保持可讀及不變；不做全量回填、不新增資料表／DB migration。MapCode 不得寫入 `desc`，也不得因本文變更而清除或重設。

**觸發、顯示與刷新契約**
- 只有卡片已成功保存（`localSaved === true`）後才啟動非阻塞背景流程；對已確認 Place ID 取得有效最終 WGS84 座標後才執行 Mapion 轉換。不得在搜尋／瀏覽／選擇候選或未保存草稿時轉換；不得等待 MapCode 完成才回報卡片保存成功。
- 在背景轉換尚未完成且卡片尚無已保存碼值時，卡片不得顯示任何猜測或舊碼；桌面端應明確顯示暫態「轉換中」，手機端依既有桌面轉換限制顯示待桌面執行／重試提示。不得讓空白狀態看起來像已成功取得。
- **成功回寫後必須主動讓使用者立即看見碼值。** 背景流程將 `mapCode` 經既有保存管線成功寫回後，必須同步更新目前畫面所使用的卡片資料／觸發必要 refresh，讓該卡片立即顯示剛保存的 MapCode；不可只在背景完成持久化卻讓畫面繼續停留在「轉換中」、空白或舊快照。成功碼值沿用既有 UI 規格，顯示在景點卡片底部操作列左側，不另加「MapCode」標籤。此為明確驗收條件：使用者不需手動重整頁面，也能確認已取得數值。畫面顯示的數值必須來自本次成功回寫的持久化值。
- 若轉換或回寫失敗，不得顯示成功碼值；目前畫面可顯示暫態失敗／可重試提示。因失敗狀態不持久化，重新載入後不得假裝仍知道先前的失敗／待轉換狀態；應依目前保存資料及裝置能力呈現可執行的操作提示。

**同步、地點變更及安全回寫**
- 在 `src/services/itinerarySync.ts` 的 `CARD_FIELD_GROUPS` 新增獨立原子群組 `{ key: "mapCode", fields: ["mapCode"] }`（實際型別依現有定義），不可與 `desc` 或其他不相關欄位共組。沿用既有 base／local／cloud 三方 merge、conflict snapshot 及欄位衝突處理；MapCode 與本文可在不同端同時修改並各自保留。雙端對 MapCode 作不同修改時，交由現有 conflict 機制處理，不自行宣稱自動解決。
- 欄位白名單是跨裝置同步必要條件；單靠 `mutateLatestTrip` 安全回寫不足以保證同步。MapCode 作為獨立 group 後，必須確保欄位衝突呈現／選擇可正確處理 `mapCode` 的新增與清除。
- 卡片地點／有效座標變更時，須在該次卡片成功保存時先清除舊 `mapCode`，再以新保存地點的有效座標背景轉換；無有效座標則維持無碼且不呼叫。複製卡片不可複製來源卡片的 MapCode。轉換回寫前仍須以最新卡片重新核對唯一 cardId、Place ID 與本次 WGS84；卡片已刪除或地點／座標已變更即丟棄舊結果。
- 背景結果仍必須透過既有 `saveOptions.mutateLatestTrip` 及 Lease／Pending Sync／CAS 保存流程；不得直接 PATCH `trips.content`，不得以轉換開始時的舊 `daysData` 覆蓋較新的本機編輯。

**測試契約修正（2026-12-21 implementation progress）**
- 已將 `scripts/test-mapcode-sync-contract.test.mjs` 舊 `mapCodeStatus` 狀態測試改為只驗證獨立 `mapCode` 欄位：雲端 MapCode 與本機 title／desc 並行修改保留、雙端不同碼值產生單一 mapCode conflict、legacy 無欄位相容、ID normalization 保留可選值、增加／修改／清除 equality，以及雲端清除與其他本機修改並行。
- `ItineraryItem` 已新增可選 `mapCode?: string`；`CARD_FIELD_GROUPS` 已加入獨立原子 mapCode 群組；衝突欄位名稱已納入 MapCode；複製卡片只清除來源 mapCode，不再使用任何狀態欄位契約。
- 卡片 UI 已在一般卡片底部操作列左側（不只管理模式）顯示實際 `event.mapCode` 原始值；轉換中／失敗與重試只使用 component-local transient state。手機待桌面重試入口已加入。背景寫回通過 local save 且 latest-trip mutation 確實套用後，才以 React state 即時顯示本次持久化碼值；若 callback 回報 localSaved 但 mutation no-op，禁止顯示未保存碼值。
- 針對性 Node tests：4 個 MapCode scripts 合計 16 tests，16 PASS／0 FAIL；複製卡片驗證 PASS；修改檔 ESLint PASS；`tsc -p tsconfig.app.json --noEmit` 與 `tsc -p tsconfig.node.json --noEmit` PASS；Vite production build／PWA generateSW PASS。
- 完整 `npm run build` 曾在既有 `test:weather-diagnostic-recorder` 中止：Vite FSWatcher 對 `.baseline-cdb33f9/node_modules` junction 發生 UNKNOWN stat error（該路徑指向專案 node_modules）；非 MapCode 測試。之後已獨立完成兩個 TypeScript 專案編譯與 Vite production build。
- 本次未實際連接 Chrome Extension／Native Messaging／Mapion 做端到端轉換；實機背景回寫與即時畫面效果尚未經 Extension 真實回傳驗收，不標示端到端 PASS。

**決策界線及完成狀態**
- 本次 Accepted 只核准以上資料契約、同步規則及可見性驗收規格，並授權更新 M-02 與決策索引；沒有授權修改產品程式、測試程式、資料庫、Secrets、Edge Function、Extension／Registry／Manifest、部署或 Git commit／push。
- 後續實作授權於 2026-12-21 明確取得，允許依上述契約修改產品型別、卡片同步 merge／conflict、複製卡片 MapCode 清除行為、相關測試及卡片即時顯示 UI；不包含 DB／migration、Secrets、Edge Function、Extension 安裝、Registry／Manifest 或部署。
- 使用者於 2026-12-21 另行明確要求將目前工作樹全部提交，以便換電腦工作；本輪因此授權 commit／push 本次核對的工作樹變更，仍不包含部署。
- 目前實作進度及測試證據以本 amendment 後續追加的 execution record 為準；未通過的實機／Extension 整合驗證仍不可標示 PASS。

### 2026-12-21 — MapCode 生命週期缺陷修正、Mapion 五點實測與完整 build 驗證

**本輪新增修正**
- 修正 MapCode request lifecycle：原 Effect 依賴整個 `trip` 物件，每次旅程資料更新都清空 request IDs，可能讓另一張卡片的保存取消正在進行的轉換。現在最新 trip／eligibility refs 仍即時更新，但只有 trip ID 或 eligibility 改變時才清除 request IDs。
- 修正失敗提示生命週期：原 `finally` 無條件刪除卡片 UI state，導致 catch 設定的 `failed` 立即消失。現在只清除 `pending`，保留 `failed` 供使用者看到失敗及重試。
- 補上 trip identity stale guard：Mapion 回傳後、座標重新確認前後都核對仍在同一 trip；第二次非同步座標查詢完成後才重新讀取最新 trip／card，再進入安全回寫，避免切換旅程期間使用舊 trip snapshot。
- 新增三項 UI source-contract regression，均先確認原實作 RED，修正後 3 PASS。
- 修正 Headless runner／Bridge 使用說明，明確列出必要的 `requestId` 第三個參數。

**產品與原型自動化驗證**
- `npm run test:mapcode-contracts`：19/19 PASS，包含欄位同步合併／衝突、legacy 相容、清除、最新卡片安全回寫、即時顯示、失敗提示保留及 request lifecycle。
- `npm run test:mapcode-prototypes`：25/25 PASS，涵蓋 Mapion selected-coordinate parser、全球 WGS84、非空碼值原樣傳遞、Native Messaging frame／requestId、Host EOF abort 與 runner process-tree 清理、Worker Origin／Host／Token／timeout／dedupe。
- 上述兩個專用 npm scripts 均已納入 `npm run build`，避免 MapCode 產品契約及 prototype 回歸測試只靠人工手動執行。
- 完整 `npm run build`：exit code 0。既有驗證、兩組 MapCode 測試、App／Node TypeScript、Vite production build、PWA `generateSW`、postbuild browser-security 及 weather bundle 全部通過。
- 完整 build 的 Windows FSWatcher 阻塞已解除：根因是兩個 Vite middleware-mode 測試掃描 `.baseline-*` 暫存目錄內的 junction 時發生 UNKNOWN stat。已在 `test-weather-diagnostic-recorder.mjs` 與 `test-weather-request-diagnostics.mjs` 的測試 watcher 排除該暫存路徑；沒有刪除或修改 baseline 目錄／junction。

**真實 Headless Chrome／Mapion 五點驗證**
- 使用本機 Chrome、每次獨立暫存 profile，實際載入 Mapion `/m2/` 頁面、觸發 context menu、讀取選單座標及 `data-mapcode`，並核對本次 requestId。
- 五個既有共同 fixture 均 5/5 通過；Mapion selectedCoordinates 與輸入 WGS84 六位小數完全一致，回傳碼值亦與既有 fixture 完全相同：

| Fixture | WGS84 | Mapion 回傳 |
|---|---|---|
| TYO-01 東京 | `35.681691, 139.769029` | `647 380*86` |
| TAK-01 高松 | `34.350688, 134.046934` | `60 635 628*37` |
| KOT-01 琴平 | `34.183997, 133.809390` | `77 352 613*02` |
| MAT-01 松山 | `33.845549, 132.765695` | `53 347 065*78` |
| SHK-01 四國山區 | `33.467509, 132.962500` | `666 160 654*57` |

- 五次 runner 均 exit code 0，回傳 requestId 與本次請求相同；測試後 Mapion 暫存 profile 數量為 0，runner 專用 Chrome process 數量為 0。這是實際 Mapion provider／座標選單的 Headless smoke evidence，不等同 PWA 背景回寫端到端驗收。

**仍待完成的正式整合邊界**
- PWA adapter 目前需要 `VITE_MAPCODE_EXTENSION_ID` 並呼叫 Chrome Extension messaging；本機 `.env*` 沒有設定該 ID。
- Chrome Native Messaging registry 中沒有 MapCode Host 註冊項目；目前只有其他產品的 Native Messaging hosts。
- 因此目前已證明產品資料／同步／回寫邏輯、Mapion Headless 真實取碼及 Native Host／Worker 隔離契約，但尚未完成「PWA 保存卡片 → 正式 Extension → Native Messaging Host → Mapion → PWA 安全回寫 → 畫面立即顯示」的真實整合驗收。
- 不擅自安裝 Extension、建立／寫入 Registry 或 Native Host manifest、不修改 Secrets／DB／Edge Function，也不部署；這些仍在本輪既有授權界線之外。

**手機端重試入口（既有 Accepted UX；依 2026-12-21 使用者更正釐清實作）**
- 手機 PWA 發起 MapCode 流程時，卡片仍正常保存；手機端明確提示目前無法直接執行桌面 Chrome Extension／Native Messaging 轉換，並顯示可操作連結「請在電腦版瀏覽器下再次嘗試」。
- 此連結只觸發目前裝置上的一次重新嘗試／環境能力檢查，不是遙控電腦端瀏覽器，也不向另一台裝置發送命令。若目前環境仍不具備轉換能力，維持原提示並再次顯示同一連結；不得改成建立雲端命令、跨裝置通知或命令佇列。
- 手機本身不執行桌面 Chrome Extension／Native Messaging。只有目前環境具備桌面轉換能力時，才進入既有 `runMapCodeConversionForSavedCard` 流程；桌面端既有保存後自動背景轉換及人工重試行為不變。
- 手機首次轉換失敗後亦必須維持相同提示與重試連結，不可改顯示桌面端的「重新轉換」按鈕。
- **實作紀錄（2026-12-21）：** 修正 `ItineraryPage` 手機重試 handler，使手機點擊僅重新檢查目前環境並維持原狀；桌面環境則沿用既有卡片轉換流程。補上手機失敗狀態仍顯示相同連結的回歸測試。沒有新增跨裝置通訊、雲端命令或持久化轉換狀態。

### 2026-12-21 — M-02-MAPCODE-INSTALL-01：桌面 MapCode 轉換元件安裝引導（Accepted）

- **ID：** M-02-MAPCODE-INSTALL-01
- **標題：** 桌面 PWA 偵測 MapCode 轉換元件並引導使用者安裝。
- **狀態／核准日期：** Accepted；使用者於 2026-12-21 明確定案。
- **決策：**
  1. 使用者在電腦開啟 Travel-Companion PWA。
  2. PWA 檢查目前瀏覽器是否具備可用的 MapCode 轉換能力，包含專用 Chrome Extension 與 Native Messaging Host。
  3. 若未安裝或無法連線，顯示「尚未安裝 MapCode 轉換元件」。
  4. 提供安裝指引或安裝程式下載，讓使用者自行完成安裝與必要設定。
  5. 使用者完成安裝後，PWA 重新檢查元件可用性；確認可用後，啟用既有的桌面卡片保存後自動背景轉換流程。
- **適用範圍：** 每一台需要使用桌面 MapCode 自動轉換功能的 Windows／Chrome 電腦。每台電腦均須具備自己的 Extension 與 Native Messaging Host 安裝及註冊；不要求未使用 MapCode 的裝置安裝。
- **安裝與安全限制：** 這是明確告知並引導使用者自行安裝，不是靜默安裝。PWA 不得自行下載後執行安裝程式、寫入 Registry、註冊 Native Messaging Manifest 或繞過 Chrome／Windows 權限提示。安裝前不得假報轉換能力可用；安裝未完成或檢查失敗時，卡片仍依既有規則正常保存，MapCode 維持待轉換／未取得。
- **與既有決策的關係：** 本決策補足 M-02-MAPCODE-DESKTOP-01 的每台桌面電腦安裝與首次使用引導，不改變 Chrome Extension + Extension Service Worker + Native Messaging Host 架構、按需啟動及瀏覽器工作階段生命週期，也不改變手機端既有 Accepted UX。
- **驗收條件：** 未安裝時能正確偵測並顯示指定訊息及安裝入口；完成安裝後重新檢查能辨識元件可用並啟用自動轉換；元件缺失、未授權或 Host 無法啟動時不得誤判成功；整個流程不進行靜默安裝。
- **權威規格：** 本節與 M-02 §6 的 MapCode 產品行為及 M-02-MAPCODE-DESKTOP-01 共同構成桌面 MapCode 安裝引導規格。此決策核准記錄與後續實作，不代表本輪已授權實際安裝、Registry／Manifest 寫入、正式 PWA 修改、部署或 Git commit／push。

### 2026-12-25 — MapCode 轉換技術 UI 依角色分層顯示（Accepted amendment）

- **核准原則：** 只有 `super_admin` 可看到 MapCode 轉換技術管理資訊，包括元件安裝／下載入口、轉換中與錯誤狀態、重試及再次轉換操作。
- **`trip_editor` 權限保留：** 不因隱藏 MapCode 技術資訊而撤銷既有行程管理、卡片新增／編輯／複製／刪除、照片管理及手動輸入 MapCode 的權限。手動 MapCode 仍依原有驗證、保存及優先於自動轉換的規則運作。
- **一般公開讀者：** 只顯示公開行程內已保存的有效自動／手動 MapCode 數值及既有 Mapion 連結；不顯示轉換管理資訊、狀態、錯誤、下載或重試入口。
- **不變更的既有行為：** `selfGuided + JPY` 資格、卡片保存成功後的非阻塞背景轉換、有效手動碼優先、MapCode 寫回／同步、Mapion 連結及桌面 Bridge／Host 生命週期均維持原規格。本次只限制 UI 可見性，不改變背景轉換觸發或持久化行為。
- **安全界線：** 隱藏公開下載入口屬 UI 可見性控制，不構成靜態安裝檔 URL 的存取授權機制；本次不新增下載 URL 保護、資料庫權限或伺服器端轉換授權。
- **實作與驗證：** `App.tsx` 將 `adminProfile?.role === ROLE.SUPER_ADMIN` 以獨立 `isSuperAdmin` prop 傳入 `ItineraryPage`；轉換技術 UI 僅由該 prop 控制，不共用 `hasEditPermission`。新增／更新 source-contract tests，確認非管理者技術資訊隱藏、`trip_editor` 一般卡片管理及手動碼入口保留，以及 MapCode 數值／Mapion 連結行為不變。

### 2026-12-21 — 本機 PWA 首次實際轉換失敗診斷

- 使用者已在本機 PWA 看到 MapCode 轉換失敗狀態；卡片本身已正常顯示，失敗發生於背景 MapCode 流程。
- 檢查 `src/components/ItineraryPage.tsx` 的 `sendMapCodeConversionRequest()`：PWA 必須同時取得 `VITE_MAPCODE_EXTENSION_ID`，並能呼叫 `chrome.runtime.sendMessage`，才會向專用 Extension 發送 `mapcode:convert`。任一條件缺失即在呼叫 Extension 前拒絕，訊息為「桌面 MapCode Extension 尚未安裝或尚未完成安全配對」。
- 本機 `.env*` 未設定 `VITE_MAPCODE_EXTENSION_ID`；既有 M-02 環境盤點亦確認專用 MapCode Extension／Service Worker 尚未安裝，Chrome Native Messaging Registry 沒有 MapCode Host 註冊。故目前失敗點是 **PWA → 專用 Extension 的入口尚未建置／配對**，不是 Mapion 對座標沒有回傳 MAPCODE，也不是五點 Mapion Headless 測試失敗。
- Mapion 五點 Headless 真實查詢仍維持 5/5 PASS；這只能證明隔離 runner 可從 Mapion 取得碼值，不能代替 PWA → Extension → Native Host 的正式端到端連線。
- 本次只讀取產品程式與本機環境設定，未呼叫 Google／Mapion 外網 API，未安裝 Extension、寫入 Registry／Manifest、修改 Secrets／DB／Edge Function、部署或改動正式產品程式。
- 下一個必要工作是依已 Accepted 的 `M-02-MAPCODE-INSTALL-01` 建立專用 Extension／Service Worker 與 Native Host 安裝引導，再依明確授權完成本機安裝／註冊及端到端驗收；不可用現有 Open Browser Use Host 取代，因其 Origin allowlist 不包含 Travel-Companion。

### 2026-12-21 — M-02 桌面首次安裝提示 UI 接線（LOCAL TEST PASS；安裝套件尚未提供）

**本次變更**
- `src/components/ItineraryPage.tsx` 將 MapCode 入口失敗原因分流：缺少 `VITE_MAPCODE_EXTENSION_ID` 明確顯示 PWA build／Extension 整合設定尚未完成；目前瀏覽器沒有 `chrome.runtime.sendMessage` 時，標記為桌面元件尚未安裝／啟用。
- 景點卡片轉換失敗若判定為元件安裝／連線前置條件缺失，改顯示首次安裝引導區塊「尚未安裝 MapCode 轉換元件」，內容列明專用 Extension、Native Messaging Host、使用者安裝順序、重新啟動 Chrome，以及「我已完成安裝，重新檢查」按鈕。一般 Mapion／其他轉換錯誤仍顯示既有一般失敗與重新轉換 UI。
- 重新檢查按鈕只重新執行目前裝置既有轉換入口；沒有新增遠端命令、雲端配對或自動安裝行為。缺少 build-time Extension ID 時會明確提示整合設定未完成，不會假裝只安裝本機套件便能成功。
- 新增 `scripts/test-mapcode-card-ui-contract.test.mjs` 回歸檢查，覆蓋首次安裝提示、前置條件區分及重新檢查按鈕。

**實際狀態與限制**
- 本機確認主機為 `TPEPC-TM7503-01`／`NICE-GREEN`；Node `v22.23.2`、npm `10.9.8`。
- 修改前既有 MapCode UI contract tests：7/7 PASS。修改後：8/8 PASS。
- 尚無正式 Chrome Extension／Service Worker 套件、Extension ID、Native Messaging Host 安裝包／manifest／installer，也尚未註冊 MapCode Host。因此目前完成的是 PWA 首次安裝訊息與重試入口，不代表其他設備已能真正完成安裝；該裝置安裝模擬需待專用安裝套件交付後才能執行。
- 未進行安裝或 Windows Registry／Manifest 寫入，未修改 `.env*`、Secrets、DB、Edge Function，未部署，未 commit／push。保留工作樹既有其他變更。

### 2026-12-23 — MAPCODE 手動輸入、分段驗證與 Mapion 搜尋（輸入規格 Accepted；三項功能已授權實作；LOCAL BUILD PASS）

**使用者新增需求與討論方向**
- 使用者希望將每日卡片既有 MAPCODE 數字放大 50%，不改變卡片其他資訊的字體／按鈕尺寸。
- 使用者希望在符合既有 MAPCODE 旅程啟用條件時，於卡片編輯表單中提供手動 MAPCODE 輸入欄，placeholder 使用淡色文字「可手動輸入 MapCode」，取代原本該位置左側的狀態提示。
- 手動欄位非空時，必須優先使用手動值：不得啟動自動 Mapion 轉換，也不得讓背景自動轉換結果覆蓋手動值。欄位空白時才沿用現有自動轉換規則。手動值必須隨卡片保存、讀取及跨裝置同步保留；使用者清空手動值後，恢復既有自動轉換行為。
- 手動輸入不代表格式或位置正確。格式不合法時必須在保存前顯示錯誤並阻止儲存；格式合法只代表符合輸入格式，不可宣稱已證明位置正確。MAPCODE 與自動轉換來源須可區分，避免重試、地點變更或同步流程誤覆寫手動值。
- 使用者提出 MAPCODE 數值應成為超連結，直接交由 Mapion 以該組 MAPCODE 搜尋並顯示對應地圖，以便使用者核對該碼是否指向正確位置。**不採用以卡片 WGS84 座標直接開地圖作為本需求的驗證方法**；也不為開啟地圖而把 MAPCODE 再轉換成座標。
- **使用者已確認並定案的手動輸入規格（Accepted，2026-12-23）：** 全形數字及全形星號在輸入時自動轉成半形，並即時顯示轉換後的半形結果。基碼必須依 Zone、Block、Unit 順序完整輸入三組；Zone 不可省略，唯一格式為 `Zone Block Unit`。Block 固定 3 位，Unit 固定 3 位，各自數值範圍 000～899；Zone 最多 4 位；使用者實測上限為 1170，手動欄位依此接受 0～1170。DENSO 技術資料記載 Zone 為 0～4 位，官方現行介紹頁記載日本全境分為 1,162 個 Zone；不能直接用 1,162 個 Zone 推算編號最大值 1161，因 Zone 編號可能非連續配置。各組間必須且只能使用一個半形空格；不得接受無空格、任意切分、前後空白、連續空格、Tab、全形空格、字母、其他標點及多個星號。基碼總長度為 7～10 位；必須包含 Zone、Block、Unit 三組。HR 尾碼按 Mapion 現行 UI 輸入規則使用半形星號後 1～2 位，每位 0～8；此為 Mapion UI 可接受範圍，不宣稱已證明 DENSO 所有設備的完整 HR grammar。
- **Mapion 連結適用所有 MAPCODE：** 不論來源為手動輸入或自動轉換，每張顯示 MAPCODE 的行程卡片都必須可點擊連到 Mapion，並以該卡片實際顯示的完整 MAPCODE 搜尋地圖。查詢必須保留分組空格及 `*` HR 尾碼並正確 URL encode；不得用卡片座標取代 MAPCODE 搜尋，也不得為連結新增 MAPCODE→座標轉換。採已實測的 `mapcode:` 搜尋 query 深連結形式。

**本輪官方資料查證（2026-12-23；補充分段結構確認）**
- Mapion 官方「マップコードで探す／マップコードを調べる」說明：搜尋 MAPCODE 時必須連同半形空格及 `＊`（星號）輸入；Mapion 地圖頁另可顯示該地圖中心點 URL 與 MAPCODE。來源：https://help.mapion.co.jp/search/mapcode.html 。
- Mapion 官方「マップコードについて」說明：Mapion 可直接依 MAPCODE 搜尋，也可由地圖／電話帳查詢 MAPCODE；官方描述 MAPCODE 為 6～12 位數字的定位碼。來源：https://help.mapion.co.jp/map/benri/mapcode.html 。
- **Mapion 官方搜尋能力（已確認）：** 官方說明指出，網站上方搜尋表單可切換「マップコード」，輸入 6～12 位數字後即可移動至該代碼所示地圖；搜尋必須保留半形空格及 `＊`。來源：https://help.mapion.co.jp/search/mapcode.html 及 https://help.mapion.co.jp/map/benri/mapcode.html 。
- **Mapion 現行前端流程（以 2026-12-23 實際頁面及其載入的 `localsearchbox.js?202103` 核對）：** 使用者選擇「マップコード」分頁並提交後，Mapion 前端將原始輸入送至同源 endpoint `/f/mapion/api/mapcode.html?mcode=...`（JSONP）；成功取得 `nl`／`el` 後，由 Mapion 前端套用其自身座標校正，再導向 `/m2/17.00/{latitude}/{longitude}/0/0`。因此網站確實是接受 MAPCODE 搜尋，並由 Mapion 自己完成後續定位流程；本專案不需要自製 MAPCODE→座標演算法。
- **真實搜尋操作驗證：** 在獨立 Mapion 瀏覽器分頁選取「マップコード」模式、輸入 `553 075 767*74` 並提交，Mapion 導向 `https://www.mapion.co.jp/m2/17.00/26.694320/127.878162/0/0`，畫面位於沖繩縣國頭郡本部町字石川（美麗海水族館周邊）。此證明 Mapion UI 可按完整含空格及 HR 尾碼的碼值完成搜尋。
- **Mapion endpoint 抽樣（2026-12-23）：** 以頁面同源請求觀察 Mapion 搜尋程式使用的 JSONP endpoint：`553 075 767*74` 及 `60 635 628*37` 均回傳非空座標 payload；`553 075 767*8`、`*88` 亦有回應，`*89`、`*90`、`*99` 為 HTTP 200 但 body 空白。無星號的 `553 075 767` 也有回應。這是對 Mapion 目前未公開 endpoint 的行為觀察，不是官方公開 API 契約，不能直接當作穩定的產品整合介面。
- **Mapion 一鍵搜尋深連結（已由官方範例及實際瀏覽器操作驗證）：** 新版 Mapion 官方 WebView Help 在「場所を検索する」及「マップコードの検索方法」明確要求以 `mapcode:` 前綴搜尋，並提供東京站範例的實際連結：https://www.mapion.co.jp/m2/15.00/35.681045/139.767058/0/0?q=mapcode%3A+647+313 。這代表可透過地圖頁 query `q=mapcode:+{完整MAPCODE}` 觸發 Mapion 自己的搜尋流程，不需本專案呼叫未公開 endpoint，也不需本專案把 MAPCODE 轉成座標。
- **真實深連結測試（2026-12-23）：** 使用相同的官方 URL 結構，刻意把 path 中心座標先設成東京，query 改為 `mapcode: 553 075 767*74`，Mapion 載入後自動將 URL 改為 `/m2/15.00/26.694320/127.878000/0/0?q=mapcode: 553 075 767*74`，實際地圖轉到美麗海水族館周邊；再以 `mapcode: 60 635 628*37` 測試，Mapion 自動轉至 `/m2/15.00/34.350657/134.046908/0/0`，對應高松 fixture。兩筆都證明 q query 會由 Mapion 解析並自動定位，path 原先座標不會取代成功的 MAPCODE 搜尋。
- **無結果的失敗表現：** 以 `553 075 767*99` 測試，Mapion 未能解析該查詢，沒有顯示明確的 MAPCODE 無效錯誤，而是回到預設東京地圖位置。因此 PWA 只能提供 Mapion 搜尋連結供使用者核對，不能因為頁面成功開啟就宣稱查詢成功；手動欄位的輸入格式阻擋仍需在 PWA 保存前完成。
- **DENSO 官方分段結構與示例圖（2026-12-23 已查證）：** DENSO 官方英文說明確認 Zone → Block → Unit 三段順序、日本全境 1,162 Zones、每 Zone 900 Blocks、每 Block 900 Units，並說明 MAPCODE 為 6～12 位數字；官方示例圖顯示 `6 180 013*70`、`6 122 454*55`、`4 348 423*75`、`12 644 207*03`，可辨識為 Zone（1～2 位示例）＋Block（3 位）＋Unit（3 位）及可選 HR。官方英文頁未公開逐條列出所有 Zone 位數及區域編號上限；Zone 0～1161（四位數內）依 1,162 個 Zone 的連續編號解讀，Block／Unit 000～899 依每個母層各 900 個子格解讀。DENSO 對印刷／網站顯示建議在三層之間使用半形空格。來源：https://www.denso-solution.com/mapcode/en/whats.html 及示例圖 https://www.denso-solution.com/mapcode/img/whats/exam_image.jpg ，以及 https://www.denso-solution.com/mapcode/ad.html 。
- **Mapion 現行網站輸入檢查（實際載入 localsearchbox.js?202103）：** Mapion 表單只對星號後綴套用 ^[^*]*$|^[^*]*\\*[0-8]{1,2}$，並顯示「* 以後請指定 0–8 的數值，最多 2 位」。這段檢查沒有驗證星號前是否全為數字、基碼長度、Zone／Block／Unit 分組或空格位置。因此這只是 Mapion UI 的局部輸入限制，不是完整 MAPCODE 驗證器，更不能據此宣稱 DENSO 全規格就是 [0-8]{1,2}。
- **Mapion 同源查詢 endpoint 抽樣（非公開 API，不可作為產品整合契約）：** 直接讀取 Mapion 頁面載入的搜尋程式並於同源瀏覽器執行 GET。抽樣結果：1、12345、123456 至 123456789 均回傳非空座標 payload；1234567890、11～13 位測試字串回空 payload。基碼 553 075 767 與未分組 553075767 都回非空 payload。HR *7、*07、*8、*08、*88 及甚至 *000 都曾回非空 payload；*89、*90、*99、雙星號與全形字元樣本回空 payload。注意：這是未公開 endpoint 的觀察；Mapion UI 會拒絕三位尾碼 *000，但 endpoint 仍回資料，證明 endpoint 的解析能力不能代替 UI／產品規格。另，數字字串回傳座標不表示該字串是有效、符合 DENSO 正式規格或指向預期地點。
- **手動輸入驗證矩陣（依使用者 Accepted 決策）：** 僅接受 `Zone Block Unit` 三組完整格式；Zone 必須存在，為 1～4 位且數值 0～1170（依使用者實測上限）；Block、Unit 必須各 3 位且數值 000～899。基碼總位數 7～10 位。HR `*N`／`*NN` 依 Mapion UI 現行輸入限制。全形數字與星號先明確轉為半形並即時顯示；其他非允許字元及錯誤分隔拒絕。自動回傳碼仍原樣保存，不套用手動欄位正規化或猜測分組。

  | 測試類型 | 樣本 | 候選結果 | 理由 |
  |---|---|---|---|
  | 缺少 Zone | 000 000 | 格式拒絕 | 手動輸入強制要求 Zone／Block／Unit 三組完整 |
  | Zone 最大值邊界 | 1170 899 899 | 格式接受 | Zone 採使用者實測上限 1170；Block／Unit 最大 899 |
  | Block／Unit 不足三位 | 12 34 | 格式拒絕 | Block、Unit 必須各 3 位 |
  | Zone 超過範圍 | 1171 000 000 | 格式拒絕 | 超過本產品手動輸入上限 1170 |
  | 完全無空格 | 553075767 | 格式拒絕 | 使用者定案：必須分段 |
  | 有 Zone 三段 | 553 075 767 | 格式接受 | Zone／Block／Unit 各段明確 |
  | HR 兩位 | 553 075 767*74 | 格式接受 | 現有真實 fixture；Mapion UI 搜尋成功 |
  | 缺少 Zone | 742 770 | 格式拒絕 | 不接受兩組格式，Zone 不可省略 |
  | 非半形分隔 | 553　075 767 | 格式拒絕 | 不接受全形空格 |
  | HR 三位 | 553 075 767*000 | 格式拒絕 | Mapion UI 限制最多兩位 |
  | 重複星號 | 553 075 767**74 | 格式拒絕 | 非 Mapion UI 接受形式，endpoint 無結果 |
  | 全形字元 | ５５３ ０７５ ７６７＊７４ | 即時正規化後接受格式檢查 | 欄位顯示 `553 075 767*74`；再套用分段與 HR 驗證 |
  | 非數字 | 553 ABC 767 | 格式拒絕 | 基碼只接受數字 |
  | 空白 | 空字串 | 不套用手動碼 | 沿用自動轉換規則 |

- **格式與解析界線：** 本產品手動輸入依使用者 Accepted 規格採嚴格三段驗證；Mapion endpoint 對不符合本產品格式的短數字或無分組字串仍可能回傳座標，不可據此放寬手動欄位。Mapion UI 的 HR 尾碼限制是目前可觀察的輸入相容規則，不等同所有車機對 HR 的支援保證。
- **現有資料契約影響（唯讀檢查）：** src/types/trip.ts 的 ItineraryItem 目前只有 mapCode?: string，沒有手動／自動來源欄位；src/utils/mapCodeConversion.ts 的背景回寫在座標及 Place ID 相符後直接寫入 mapCode，沒有檢查手動來源。若要保證手動值不被任何自動流程覆寫，實作時必須設計可持久化來源識別／明確手動欄位，並在所有轉換入口與最終回寫守門；不能只在表單 UI 阻止觸發。此處僅為現有程式結構影響評估，沒有修改程式。
- **MAPCODE 正規化界線：** 手動輸入僅將全形數字、全形星號轉為半形並即時呈現；Zone／Block／Unit 分組不自動猜測或插入，必須依手動輸入的明確空格切分。Mapion query 使用完整顯示值並完整 URL encode。自動轉換結果維持原樣保存。
- **自動轉換驗證界線：** 自動轉換碼沿用現有 provider 回傳值原樣保存與呈現，不套用手動輸入的強制分段格式化，也不因 Mapion endpoint 回應就宣稱其來源碼或座標經過額外驗證。手動格式規則僅管使用者手動欄位。

**修正前一輪評估的錯誤建議**
- 前一輪曾建議點擊 MAPCODE 後以卡片原始 WGS84 座標開啟 Mapion 地圖；此做法只能顯示原座標附近地圖，無法驗證手動輸入的 MAPCODE 是否指向相同位置，與使用者原始目的不符。此建議撤回。
- 後續設計應以完整 MAPCODE 字串（保留分組半形空格、`*` 及 HR 尾碼）作為 Mapion 搜尋輸入；不需新增 MAPCODE→座標轉換功能。已確認的官方 `mapcode:` query 深連結應同時套用手動碼與自動碼，不能只連結其中一種來源。

**Accepted 規格與驗收矩陣**
1. **分組空格必填：** 手動基碼唯一格式為 `Zone Block Unit`；Zone 不可省略，為 1～4 位且數值 0～1170（依使用者手動測試邊界）；Block／Unit 各固定 3 位、數值 000～899。各組間必須且只能一個半形空格。禁止無空格、前後空白、連續空格、Tab、全形空格或其他分隔。
2. **輸入字元正規化：** 全形數字及全形星號輸入時自動轉成半形，且欄位應即時顯示轉換後結果；不得靜默轉換而讓使用者看不到實際保存值。其餘非允許字元拒絕。
3. **基碼與 HR：** 手動基碼為 7～10 位，且必須包含 Zone、Block、Unit 三組。HR 使用半形星號後 1～2 位數字，每位限 0～8，依 Mapion 現行 UI 輸入檢查；此限制不宣稱為所有 DENSO 車機的完整 HR 相容規格。
4. **手動／自動來源識別：** 現有 `ItineraryItem` 只有 `mapCode?: string`，並無來源欄位。實作設計須決定最小可持久化的手動／自動識別，涵蓋舊卡片相容、地點變更、複製卡片、清除手動值、同步及衝突合併。
5. **自動轉換抑制：** 手動值非空時，保存後背景轉換、人工重試、setup-required 檢查及任何其他轉換入口均不得啟動，且最終背景回寫必須再檢查手動來源。清空手動值後才恢復既有 `selfGuided + JPY + saved card + valid final coordinates` 自動流程。
6. **Mapion 連結（對手動與自動碼一體適用）：** 每張卡片只要顯示 MAPCODE，就將顯示中的完整碼值作為 Mapion 搜尋 query，保留必填分組空格與 HR 星號，完整 URL encode。採已驗證的 `q=mapcode:+{encoded MAPCODE}` 深連結。不得以原始卡片座標代替碼值搜尋，不新增本專案的 MAPCODE→座標轉換；新舊自動碼均必須具有相同連結行為。
7. **卡片呈現：** MAPCODE 數字放大 50%；所有顯示中的手動碼與自動碼均可點擊開啟 Mapion 新分頁；無碼時不顯示連結。不得與既有「查看地圖」按鈕事件互相攔截，外部連結使用安全的 opener 防護。
8. **驗收：** 手動輸入格式邊界／分組矩陣測試、全形轉半形即時顯示、非法字元阻止保存、手動優先且零轉換呼叫、背景競態不得覆寫手動碼、刷新及跨裝置持久化、清除手動值恢復自動流程、手動及自動 MAPCODE 皆產生正確 Mapion query、新舊碼含 HR／空格的 URL encoding、手機／桌面字體及卡片互動測試。

**授權與工作界線**
- 使用者於 2026-12-23 明確授權開始實作本記錄中的三項 MAPCODE 功能：手動輸入與嚴格格式驗證、手動值優先及自動轉換抑制、手動／自動 MAPCODE 共用 Mapion 深連結。
- 本次授權涵蓋應用程式程式碼、型別、必要同步欄位與對應測試；不包含 DB／migration、Secrets、Edge Function、Extension、部署、commit 或 push。
- 實作採最小持久化來源識別：既有 `mapCode` 保存實際顯示值，新增可選 `mapCodeSource`（`manual`／`automatic`）；舊資料缺值維持相容，並在同步合併時將值與來源視為同一欄位群組。
- 實作驗收仍須符合上述輸入驗證矩陣、手動值跨裝置保存／清除後恢復自動流程、背景競態不得覆寫手動值，以及手動與自動碼均以完整顯示值開啟 Mapion。
- 不得因本次實作授權擴大為發布或遠端操作；完成程式修改與本機驗證後另行回報。

**實作結果（2026-12-23；LOCAL PASS）**
- 手動輸入：新增全形數字／星號即時轉半形、嚴格 `Zone Block Unit` 三組格式與範圍驗證；非法值在保存前阻止，空白代表清除手動值。
- 來源優先：新增可選 `mapCodeSource`，手動值在背景轉換入口及最新資料回寫兩處均受保護；手動碼不因地點文字變更而被自動清除；清空手動碼後恢復原自動流程。舊卡片缺少來源欄位仍可正常沿用既有自動碼。
- 同步與複製：`mapCode` 與 `mapCodeSource` 在跨裝置衝突合併中視為同一欄位群組；複製卡片會一併清除碼值及來源，避免把原卡片位置碼帶到新卡片。
- Mapion 連結：卡片顯示碼值改為新分頁連結，使用完整顯示字串作為 `mapcode:` query，保留空格及 HR 星號；字體由原 12px 提升至 18px（增加 50%）。
- 新增 `scripts/test-mapcode-manual-input.test.mjs`，並擴充既有 MAPCODE contract tests；`npm run test:mapcode-contracts`：37/37 PASS。
- TypeScript app／node 檢查 PASS；本次變更檔案 ESLint PASS；完整 `npm run build` PASS（含既有 release-history／版本驗證、PWA build 與 postbuild browser-security／weather bundle 驗證）；`git diff --check` PASS。
- 未修改 DB／migration、Secrets、Edge Function 或 Extension；未部署、未 commit／push。瀏覽器實機操作與跨裝置實際同步驗收尚未執行。

### 2026-12-22 — 淘汰 MapCode ZIP 交付，保留 EXE 封裝來源（LOCAL CONTRACT PASS；實際重新封裝待驗證）

**決策執行範圍**
- 使用者核准依單一 EXE 安裝體驗淘汰 ZIP 交付流程。
- `build-host.mjs` 保留三個 Native Host／Runner／Bridge EXE 產生與安裝來源目錄組裝；移除 ZIP 壓縮步驟。該目錄仍是 `build-installer.mjs`／Inno Setup 的直接輸入。
- 安裝交付維持 `Travel-Companion-MapCode-Setup.exe`。不改變 Extension ID、Manifest V3、Native Messaging、HKCU 註冊、安裝／解除安裝安全邏輯或 PWA 既有安裝授權邊界。
- 移除 ZIP 專屬 contract test，改為驗證 build-host 產生安裝來源目錄且不再呼叫 ZIP 壓縮，以及 Inno Setup 仍直接讀取該目錄產生 Setup.exe。
- 更新桌面套件 README，改為 EXE 安裝指引。

**修改檔案**
- `tools/mapcode-desktop/build-host.mjs`
- `tools/mapcode-desktop/tests/installer-contract.test.mjs`
- `tools/mapcode-desktop/README.md`

**實際驗證（2026-12-22，公司主機 TPEPC-TM7503-01）**
- Node：`C:\nvm\v22.23.2\node.exe`，v22.23.2；npm 10.9.8。
- `npm --prefix tools/mapcode-desktop test`：10/10 PASS，含新建置契約（不產生 ZIP）及 Inno Setup 直接讀取 packageDir 的契約。
- `node tools/mapcode-desktop/build-host.mjs`：exit 0；成功重新產生 Host／Runner／Bridge 三個 node22-win-x64 standalone EXE（各約 57.65 MB）及安裝來源目錄。
- Inno Setup 7.1.1 `ISCC.exe tools/mapcode-desktop/installer/Travel-Companion-MapCode.iss`：Successful compile；新 Setup.exe 16,212,370 bytes。編譯器輸出一項既有架構識別警告：`x64` deprecated 並自動替代為 `x64os`，同時建議使用 `x64compatible`；本次不擴大修改安裝器架構設定。
- 新產生的 `tools/mapcode-desktop/dist/Travel-Companion-MapCode-Setup.exe` 已複製至 `public/downloads/Travel-Companion-MapCode-Setup.exe`；兩者 SHA-256 均為 `08A9916EF4CAF8BA6173744A82FA9981C0ED4A409991210EB5D1EAA1F1348D8C`，16,212,370 bytes。
- 複製前的原 public EXE 已另存至公司主機使用者 TEMP：`Travel-Companion-MapCode-Setup-before-20261222.exe`，原檔 16,211,573 bytes、SHA-256 `B3D935ED4CCBA6EEB743B2487E9C40171018D7F693A86D8B4BAB939B67BE6D25`，作為本機回復備份。
- `git diff --check`：PASS。ZIP 產生器已移除；舊 public ZIP 尚在，未刪除。

**結果及限制**
- 已證明重新封裝 EXE 不需要 ZIP；建置輸入為 `Travel-Companion-MapCode-Windows-x64/` 目錄，Inno Setup 直接將該目錄封裝進 EXE。
- 本次未實際執行安裝器、寫入 Registry、載入 Chrome Extension 或驗證真實 Native Messaging／Mapion E2E；不得將 build 成功等同安裝 E2E PASS。
- 原 ZIP 解包封裝目錄及既有 Host → Runner → Bridge → Headless Chrome → Mapion 成功證據仍保留於歷史紀錄；本次沒有依賴 ZIP 本身來產生 EXE。
- 未部署、未操作 DB／Secrets／Edge Function、未 commit／push。

**後續清理決議與執行（2026-12-23，本機 HOWARD-NEWPC）**
- 使用者核准清除可重新產生的封裝中間產物，保留原始碼、測試及最終 Setup EXE。
- 清理前 `npm --prefix tools/mapcode-desktop test`：10/10 PASS；Node v22.23.2、npm 10.9.8。測試未產生 coverage、test-results 等額外測試輸出目錄。
- 已刪除 `tools/mapcode-desktop/dist/Travel-Companion-MapCode-Windows-x64/`、`mapcode-native-host.exe`、`mapion-coordinate-bridge.exe`、`mapion-headless-runner.exe` 及舊 `Travel-Companion-MapCode-Windows-x64.zip`。共清除約 329 MB 可重建產物；`dist/` 現僅保留 `Travel-Companion-MapCode-Setup.exe`。
- `host/`、`extension/`、`installer/`、`tests/`、建置腳本、`package.json`、`package-lock.json` 均保留。Chrome Extension 的 unpacked 來源仍須供 Chrome 載入，不屬於可刪除的 EXE 中間檔。
- 驗證界線：未重跑 build，避免再次生成剛清除的封裝產物；既有測試結果通過，且測試本身未留下可見測試輸出資料夾。日後重新封裝必須先執行 `npm --prefix tools/mapcode-desktop run build:host` 再執行 installer build（或 `npm --prefix tools/mapcode-desktop run build:all`），不能只直接編譯 Inno Setup。
- **正式 EXE 雜湊差異提醒：** 清理前本機 `tools/mapcode-desktop/dist/Travel-Companion-MapCode-Setup.exe` 為 16,211,573 bytes、SHA-256 `B3D935ED4CCBA6EEB743B2487E9C40171018D7F693A86D8B4BAB939B67BE6D25`；`public/downloads/Travel-Companion-MapCode-Setup.exe` 為 16,216,780 bytes、SHA-256 `F349C2919F102F4EF23150A999720FE2D346E0E4BFC2C3EC6D366167B955F387`。兩者不一致，且均不同於先前紀錄的 16,212,370 bytes／`08A991...`；本次均未覆寫或刪除，需另行查明來源差異。
- 最終確認：`git diff --check` PASS；`git status --short` 僅顯示本決策文件既有未提交修改；未 commit／push、未部署、未修改 DB／Secrets／Edge Function。

### 2026-12-21 — M-02 MapCode Windows x64 桌面安裝套件與 PWA 下載入口（LOCAL BUILD PASS）

**安裝體驗補強（2026-12-21）**
- PWA 下載入口明確標示 ZIP 格式與約 62 MiB 大小，並列出完整初次安裝順序：解壓縮至固定位置、關閉 Chrome、執行 `installer/install.ps1`、在 `chrome://extensions` 開啟 Developer Mode 並載入安裝後的 Extension、確認啟用、重啟 Chrome，最後返回 PWA 重新檢查。
- ZIP 內 README 同步補充逐步操作、下載 ZIP 不等於安裝完成、安裝錯誤處理及解除安裝說明。因 Accepted 決策禁止 PWA 靜默執行安裝器或寫入 Registry，下載按鈕會實際下載 ZIP；使用者仍須明確執行安裝器及手動載入 Extension，不宣稱單擊下載即完成安裝。
- 擴充 UI contract test，明確驗證解壓縮、PowerShell installer、Chrome Extension 載入方式、支援環境及不需另裝 Node.js。

**交付內容**
- 建立 `tools/mapcode-desktop/` 專用套件來源：Chrome Manifest V3 Extension／Service Worker、Native Messaging Host、Mapion Headless Runner／Coordinate Bridge、Windows 安裝／解除安裝腳本、建置腳本及 README。
- 固定 Chrome Extension ID：`oakmbpkgpamojlklkbmfecoemdjonnpl`。Extension manifest 使用對應公開 signing key；以 SHA-256 derivation test 確認 key 產生的 ID 與設定值一致。簽署私鑰只保留在本機暫存目錄，未放入 repository 或安裝 ZIP。
- Extension 僅允許正式 PWA Origin `https://ghub-howard29.github.io/Travel-Companion/*`，且在 `onMessageExternal` 核對 sender origin、URL 及嚴格 request schema；只申請必要的 `nativeMessaging` permission。Native Host manifest `allowed_origins` 僅允許該 Extension ID；Host 再核對 Chrome 傳入的 caller origin。
- PWA 透過 Vite build define 注入相同 Extension ID；初版交付曾提供 ZIP 下載，已於 2026-12-22 由單一 `Travel-Companion-MapCode-Setup.exe` 取代，現行下載入口不再引用 ZIP。
- Windows x64 套件包含三個 Node 22 standalone EXE（Host／Runner／Bridge），目標電腦不需安裝 Node；安裝器複製三個 EXE 及 Extension 至 `%LOCALAPPDATA%\\Travel-Companion\\MapCode`，並只在目前使用者 HKCU Chrome NativeMessagingHosts key 註冊 Host。安裝器不會靜默安裝 Extension；使用者仍需在 `chrome://extensions` 開啟 Developer Mode 並載入 unpacked Extension。解除安裝先核對 manifest 名稱及 Extension allowlist，無法確認註冊來源時拒絕移除。
- 不使用 Windows 登入自動啟動、Task Scheduler 或常駐服務；Host 由 Chrome Native Messaging 按需啟動，Runner／Bridge 與 Host 一起使用安裝目錄內的 sibling EXE。

**實際建置與驗證**
- 建置目標：`node22-win-x64`；Host、Runner、Bridge 每個約 57.6 MB；最終 `Travel-Companion-MapCode-Windows-x64.zip` 為 64,644,098 bytes（約 61.7 MiB）。
- 安裝套件契約測試：`npm --prefix tools/mapcode-desktop test`，7/7 PASS；涵蓋固定 signing key／Extension ID、PWA Origin allowlist、Native Host allowlist、Extension message schema、PWA build define、安裝與解除安裝安全契約。
- MapCode UI／sync／writeback：`npm run test:mapcode-contracts`，20/20 PASS；既有 prototype tests 由完整 build 執行並通過。
- 完整 `npm run build`：exit code 0，包含全專案 verify／test、MapCode 合約與 prototype 測試、app/node TypeScript checks 及 production build。
- PowerShell Parser：`installer/install.ps1` 及 `installer/uninstall.ps1` 均無語法錯誤；`git diff --check` PASS。
- Production output 核對：`dist/downloads/Travel-Companion-MapCode-Windows-x64.zip` 與 public ZIP SHA-256／bytes 一致；production JS 含固定 Extension ID 及下載路徑；`sw.js` 未 precache 64 MB 安裝包。
- **乾淨目錄端到端實測：** 從最終 ZIP 解壓至全新暫存目錄，直接啟動解壓後的 `runtime/mapcode-native-host.exe`，送入一筆有效 request；Host 啟動同目錄 Runner／Bridge、Headless Chrome 並實際連線 Mapion，回傳 `60 635 628*37`（requestId／座標一致），Host exit code 0，stderr 空白。此為 packaged Host → Runner → Bridge → Headless Chrome → Mapion 實測，不是 mock。

**尚未完成／驗證界線**
- 尚未在任何 Windows profile 實際執行安裝器、寫入 Registry、載入 Extension 或操作 Chrome 的真實 `runtime.connectNative()` port；未安裝本機現有 Chrome profile，亦未執行另一台設備的人工首次安裝驗收。因此不得標示 Chrome Extension → Native Messaging → PWA 完整整合 PASS。
- PWA 下載連結目前已改為單一 `Travel-Companion-MapCode-Setup.exe`；本次淘汰 ZIP 交付後，使用者不再下載／解壓縮 ZIP。安裝器及 Extension 尚未在任何 Windows profile 實際安裝，真實 Chrome runtime.connectNative() port 與 PWA 最終即時回寫仍待驗收。
- 套件目前限定 Windows x64、已安裝 Google Chrome，並需網路連線至 Mapion。Chrome Extension 由使用者手動載入是目前明確流程，非安裝失敗。
- 未部署、未修改 DB／Secrets／Edge Function／`.env*`，未 commit／push；工作分支仍為 `develop`，保留先前四個既有 dirty files。

### 2026-12-21 — MapCode 轉換程式三輪調查與 Patch 識別

**調查結論**
- PWA 實際轉換入口要求 `VITE_MAPCODE_EXTENSION_ID` 且可呼叫 `chrome.runtime.sendMessage`；既有本機環境盤點顯示未設定此 ID，且沒有專用 MapCode Extension／Native Messaging Host 註冊。因此 PWA 的轉換失敗發生在呼叫 Mapion 之前，根因是桌面橋接入口尚未在該環境完成設定／安裝，不是 Mapion 沒有回傳 MAPCODE。
- 本機重新建置桌面套件另有明確阻塞：`npm --prefix tools/mapcode-desktop run build:host` 在 Node 22.23.2 下因找不到 `tools/mapcode-desktop/node_modules/@yao-pkg/pkg/lib-es5/bin.js` 而失敗。`build-host.mjs` 直接依賴該本機套件路徑；本次未執行 npm install，也未變更依賴或 lockfile。這是本機重建失敗的根因，不代表現存 ZIP 內 EXE 損壞。
- 另以隔離實驗確認 `scripts/prototypes/mapion-local-worker.mjs` 的 idempotency 對轉換失敗也保留 rejected promise；同一 requestId／座標立即重試仍回 502，converter 只執行一次。這是 HTTP Worker 原型的 retry 缺陷；現行桌面路徑採 Extension → Native Host，對 Host 做相同測試時第一次失敗、第二次成功且 converter 執行兩次，故該 Worker 缺陷不是本次桌面正式路徑的根因。
- Bridge 的 requestId 目前由頁面腳本在觸發選單前寫入全域值，再從同一全域值讀回；此讀回本身不能獨立證明 DOM 選單結果由本次請求事件產生。這是 request freshness 證據強度不足，尚無證據顯示本輪實際回傳錯碼，不能據此宣稱為本次故障根因。

**本次驗證**
- `npm --prefix tools/mapcode-desktop test`：7/7 PASS。
- `node --test scripts/prototypes/mapion-coordinate-contract.test.mjs scripts/prototypes/mapion-local-worker.test.mjs scripts/prototypes/mapcode-native-host.test.mjs`：25/25 PASS；另以上述兩項定向失敗重試實驗確認 Worker 與 Native Host 行為差異。
- `git diff --check`：PASS。
- 現存 `public/downloads/Travel-Companion-MapCode-Windows-x64.zip` 為 64,644,098 bytes，SHA-256 `C94E9AA7DD38FF4DFE752D579E49DB7D4EC5DBB7C58124B1BB376FFCD3433B4A`；本次未覆寫。其既有乾淨目錄 packaged Host → Runner → Bridge → Headless Chrome → Mapion 成功證據仍以本節上方既有紀錄為準。

**版本識別與範圍**
- 本次 MapCode 轉換程式調查／Patch 識別碼：`MAPCODE-PATCH-2026.12.21-01`。此為工作 Patch 識別碼，不代表已升級 package／Extension SemVer、產生新安裝包或發布。
- 本次只完成根因判定、隔離重現及版本識別；沒有修改產品程式、測試程式、依賴、安裝套件、Extension／Registry／Manifest、`.env*`、DB／Secrets／Edge Function；未安裝、部署、commit 或 push。未經另行授權，不將調查發現直接改成程式修正。

### 2026-12-22 — Windows 安裝器修正與本機測試資料庫 MAPCODE E2E 驗收

**安裝器與首次測試結果**
- 修正 Windows Downloads 位置解析：以 `SHGetKnownFolderPath(FOLDERID_Downloads)` 取得實際下載 Known Folder，不再硬編碼 `%USERPROFILE%\\Downloads`；Extension 唯一載入目錄為 `Travel-Companion-MapCode-Extension`。
- 修正 Inno Setup 編譯器搜尋：增加 `%LOCALAPPDATA%\\Programs\\Inno Setup 7\\ISCC.exe`，避免漏判使用者層級安裝。
- 使用者已安裝 Extension 並重新啟動 Chrome，但本機測試頁仍無法呼叫。實際瀏覽器分頁 URL 為 `http://127.0.0.1:5173/Travel-Companion/`；原 Extension `externally_connectable.matches` 及 Service Worker sender-origin guard 只允許正式站 `https://ghub-howard29.github.io/Travel-Companion/`，故本機 PWA 的 `window.chrome.runtime` 為 `undefined`，請求無法進入 Extension。此為本次安裝後仍無法轉換的已確認根因，並非 Native Host 未註冊或 Mapion 轉換失敗。
- Extension allowlist 僅新增精確本機來源 `http://127.0.0.1:5173/Travel-Companion/*`；Service Worker 同步核對該 origin 與路徑 prefix。正式站來源及 Native Host 的固定 Extension ID allowlist 均保留；不開放其他 localhost、port 或網域。

**實際安裝環境與端到端驗證**
- Windows Native Messaging Registry `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.travel_companion.mapcode` 存在；註冊 manifest 存在，`path` 指向 `%LOCALAPPDATA%\\Travel-Companion\\MapCode\\mapcode-native-host.exe`，Host、Runner、Bridge 三個 EXE 均存在；manifest `allowed_origins` 與 Chrome Extension ID 相符。
- 修正版 Extension manifest／Service Worker 已更新至使用中的 Windows Downloads Extension 目錄，並在 `chrome://extensions` 重新載入。重新整理本機 PWA 後，瀏覽器實測 `typeof window.chrome.runtime === "object"` 且 `sendMessage` 為 function。
- 在本機測試資料庫旅程「MAPCODE轉換測試用」的「美麗海水族館」卡片實際觸發轉換，成功取得 `553 075 767*74`。重新載入 PWA 並重新選取該測試旅程後，卡片仍顯示相同 MapCode，確認轉換結果已經過既有保存／讀回流程持久化。此為本機測試資料庫寫入與讀回，不涉及正式 Supabase。
- `npm --prefix tools/mapcode-desktop test`：10/10 PASS；涵蓋正式站與本機來源白名單、Service Worker origin guard、固定 Extension ID、Native Host manifest 與安裝器契約。
- Native Host／Runner／Bridge 重新封裝及 Inno Setup 7.1.1 編譯成功；修正版 EXE `public/downloads/Travel-Companion-MapCode-Setup.exe` 為 16,213,096 bytes，SHA-256 `C3D3597A6C109215AED56F9A83DD1F0DDBCED05C6BAC8F15C9A410CE4A649EB1`，本機下載 URL HTTP 200，下載回應長度相符。

**範圍與限制**
- 本次已驗收本機測試頁 → Chrome Extension → Native Messaging Host → Mapion Runner／Bridge → MAPCODE 回傳 → 本機測試資料庫保存及重載讀回。
- 未對正式 Supabase、Secrets、Edge Function 或部署環境執行操作；未 commit／push。其他工作線既有修改均保留。
- 正式站的 Extension 呼叫權限未放寬；本機測試來源只涵蓋目前 Vite 測試網址 `127.0.0.1:5173`。

### 2026-12-22 — MAPCODE Extension 改置安裝目錄與安裝後引導

**核准範圍與實作**
- 依使用者核准，Extension 不再複製到 Windows Downloads；改由安裝器放置於 Inno Setup `{app}\\extension`，即預設 `%LOCALAPPDATA%\\Programs\\Travel-Companion MapCode\\extension`。Native Host、Runner、Bridge 與 Extension 同屬一個安裝根目錄。
- 安裝後 PowerShell 安裝腳本輸出完整檔案總管路徑，嘗試以 `Set-Clipboard` 將該路徑複製到剪貼簿，開啟 `explorer.exe` 至 Extension 目錄，並嘗試開啟 Chrome `chrome://extensions/`。Chrome 的「載入未封裝項目」仍由使用者手動確認；不以命令列參數或其他方式繞過 Chrome 安全確認。
- Inno Setup 一般互動安裝改由 postinstall launch 安裝指引腳本，以便在安裝精靈結束後顯示 Explorer／Chrome；Silent 安裝仍保持隱藏執行、不啟動 UI。
- README 已改為新安裝流程，列出檔案總管路徑格式及複製路徑備援方法；明確說明實際完整路徑會依使用者及安裝目錄而變。

**驗證與交付**
- `npm --prefix tools/mapcode-desktop test`：10/10 PASS。
- `installer/install.ps1` PowerShell Parser：PASS。
- `git diff --check`：PASS。
- Native Host／Runner／Bridge 重新封裝；Inno Setup 7.1.1 成功編譯新版單一 EXE，16,213,242 bytes。
- 新版 `public/downloads/Travel-Companion-MapCode-Setup.exe` 與 dist 建置檔 SHA-256 一致：`5CFE0EE0E074DDB3278FF09B633B2A67A886169E5F8D0B7D50F1D87895A1B72A`；本機下載路由 HTTP 200、Content-Length 相符。
- 本次未實際執行新版安裝器驗證安裝結束後的 Explorer／Chrome 啟動體驗；此部分待使用者重新安裝驗收。未 commit／push、未部署、未操作資料庫。

### 2026-12-22 — 修正安裝後 VBScript 編碼與建置輸出清理

**使用者實機錯誤與根因**
- 使用者重新安裝後，Windows Script Host 仍回報 `post-install-guide.vbs` 第 1 行第 1 字元錯誤 `800A0408`，Chrome 擴充功能引導未執行。
- 直接讀取目前安裝目錄檔案，確認實際安裝檔仍是 UTF-8 BOM（起始 bytes `EF-BB-BF`），不是預期 UTF-16 LE BOM。故前次雖已加入建置轉碼程式，但前次 `build:all` 在 `build-host` 清理整個 `dist` 時，因舊 Setup.exe 被鎖定而以 `EBUSY unlink` 中止；後續編譯使用的仍是未完成轉碼的舊 dist 套件。前次宣稱修正已進入安裝包並不正確，依此紀錄更正。

**修正**
- `tools/mapcode-desktop/build-host.mjs` 改為只清除本次產生的 package 目錄及三個 Host／Runner／Bridge EXE，不再刪除整個 `dist`，避免清理時誤刪或因 Setup.exe 鎖定而中止；VBS 轉碼時先移除 UTF-8 BOM，再輸出單一 UTF-16 LE BOM。
- `tools/mapcode-desktop/tests/installer-contract.test.mjs` 增加 BOM 正規化、UTF-16 LE 轉碼及保留既有 Setup.exe 的契約檢查。
- 保留已核准安裝流程：一般安裝後自動執行引導，不顯示可取消的 `postinstall` 勾選；靜默安裝不啟動互動 UI。

**驗證與交付**
- `node --test tests/installer-contract.test.mjs`：10/10 PASS；`npm test`：10/10 PASS。
- `npm run build:all`：PASS；Host／Runner／Bridge 重建及 Inno Setup 7.1.1 完整編譯成功。
- 封裝後 VBS 起始 bytes 為 `FF-FE-4F-00`，確認單一 UTF-16 LE BOM；Windows `cscript.exe` 語法解析 PASS。
- 新版 `public/downloads/Travel-Companion-MapCode-Setup.exe`：16,216,554 bytes，SHA-256 `581AB19892C6DF58C9B5BEAA491518CE8446572B77371C2872F2581B082D9250`；public 檔案與 dist 編譯產物 SHA-256 完全一致。
- 目前已安裝目錄仍是先前失敗版本（UTF-8 BOM），尚未以本次新 EXE 重新安裝；因此 Chrome 開啟、剪貼簿與使用者端擴充功能載入仍待重新安裝後實機驗收。未 commit／push、未部署、未操作資料庫。

### 2026-12-22 — 修正景點卡片 MAPCODE 清除生命週期與顯示位置

**使用者回報與根因**
- 使用者以瀏覽器註解指出：刪除／更換已確認地點、改成純文字後，卡片仍顯示舊 MAPCODE；另 MAPCODE 位於說明文字下方，展開控制也落在說明操作列，而非三行本文正下方。
- 根因：編輯草稿由舊卡片展開，地點輸入時雖清除 `place`，但沒有同步清除草稿中的 `mapCode`；保存後自動轉換條件只比較 Place ID，未涵蓋地點文字變更及已清除的碼值，因此舊碼可隨卡片資料保存。UI 則將成功碼值放在卡片底部 footer，`CollapsibleItineraryDescription` 將「展開」與查看地圖操作共用同一列。

**修正**
- 地點文字輸入／清空時，同步將草稿 `mapCode` 設為 `undefined` 並清除已確認 `place`；保存時再比對前後地點文字、Place ID 與碼值是否被清除，變更即刪除 `nextEvent.mapCode`。只有成功保存後且新卡片仍有確認 Place ID 時才啟動背景轉換；純文字／無地點卡片不觸發轉換。
- 更正第一次實作的欄位理解：MAPCODE 不應移到本文上方。成功 MAPCODE 放在說明本文下方、與「查看地圖」同一操作列；碼值靠左，查看地圖及資料夾操作靠右，不另立一列。說明維持三行截斷，「展開／收合」緊接本文正下方。
- 依 2026-12-22 使用者核准，首頁「重新轉換／請在電腦版瀏覽器下再次嘗試」與成功 MAPCODE 共用上述左側狀態位置，互斥顯示；移除首頁卡片 footer 原先的獨立重試欄位。此狀態槽僅在首頁模式啟用，管理模式與排序模式的卡片操作區不變。
- 保留既有 MapCode 欄位契約、背景非阻塞轉換、最新卡片回寫及雲端同步 merge 行為；未新增資料庫欄位或狀態欄位。

**驗證**
- 原地點編輯與同步契約驗證已通過；本次欄位位置更正後，`node --test scripts/test-mapcode-card-layout.test.mjs scripts/test-mapcode-card-ui-contract.test.mjs scripts/test-mapcode-sync-contract.test.mjs scripts/test-mapcode-writeback.test.mjs`：24/24 PASS。
- 本次欄位位置更正後，`npm run test:mapcode-contracts`：24/24 PASS；完整 `npm run build`：PASS（專案全部既有驗證、TypeScript app/node 與 production build 完成）；`git diff --check`：PASS。
- 尚未取得使用者端瀏覽器重新整理後的畫面確認，也尚未手動驗收「刪除座標／改換地點／輸入純文字」後的真實保存與重載；本次只做本機程式與建置驗證，未部署、未操作資料庫。

### 2026-12-22 — 安裝後 Chrome 引導順序與置頂提示修正

- 使用者要求將安裝後互動調整為：先按「確定」完成安裝提示，之後才開啟 Chrome 擴充功能管理頁；優先交由原本已執行的 Chrome 接手新分頁，Chrome 未執行才新開瀏覽器；瀏覽器導頁後再顯示置頂安裝提醒。
- 使用者提供新版完整提示文案：要求開啟 Chrome 擴充功能管理頁、開發人員模式及「載入未封裝項目」；資料夾選擇視窗出現後比對動態 Extension 安裝路徑，完全符合即可直接選擇；路徑不符時才使用剪貼簿貼上完整路徑；最後確認 Bridge 已啟用並重新啟動 Chrome。
- `post-install-guide.vbs` 現改成兩階段系統模態訊息：第一階段提供確定／取消，確定後才複製 Extension 路徑並發出 Chrome `--new-tab chrome://extensions/` 導頁命令；導頁命令送出後顯示第二階段 `vbSystemModal` 安裝提醒。呼叫 Chrome 的既有 URL 參數會由原 Chrome 程序接手；若 Chrome 未執行則由 Windows 啟動新程序。未加入 Explorer／Shell.Application 呼叫。
- 保留原本「載入未封裝項目」由使用者手動點擊 Chrome 按鈕的流程；本次沒有改動其開啟正確 Extension 資料夾的既有自動定位行為。
- 提示文案按使用者最新版本更新，包含「未正確開啟路徑時」的備援段落；安裝根目錄仍是預設 `%LOCALAPPDATA%\\Programs\\Travel-Companion MapCode\\extension`，實際使用時顯示目前使用者的完整路徑。
- 更新 `tools/mapcode-desktop/tests/installer-contract.test.mjs`，驗證兩階段先後次序、系統模態、Chrome 新分頁導頁參數、使用者核准文案及不呼叫 Explorer。
- 驗證：`node --test tests/installer-contract.test.mjs` 10/10 PASS；`npm run build:all` 完整完成，Host／Runner／Bridge 三個執行檔重建及 Inno Setup 7.1.1 編譯 PASS。封裝內 VBS bytes 起始 `FF-FE-4F-00`，確認單一 UTF-16LE BOM；核對新版標題、全部核准文案、系統模態設定及 Chrome 導頁參數，且無 Explorer／Shell.Application 呼叫。
- 新版 `Travel-Companion-MapCode-Setup.exe` 為 16,214,159 bytes，SHA-256 `31569BBA8B79F18E796E88B959CBF2E10FF258DF9A5318C5C220B7E935778C28`；已複製至原有 `public/downloads/Travel-Companion-MapCode-Setup.exe`，並核對 dist／public SHA-256 完全一致。保留既有下載路徑，沒有改動「載入未封裝項目」自動開啟正確資料夾的實作。
- **實機驗收完成（2026-12-23，使用者回報）：** 使用者已確認目前可正常從 PWA 下載安裝檔、執行安裝無異常，且重新轉換功能正常。此回報覆蓋先前「重新安裝及轉換仍待使用者驗收」的狀態；安裝器 1.1.0 實際下載／安裝與再次轉換流程可記為使用者端驗收通過。Chrome 引導各子步驟（原 Chrome 程序接管新分頁、第二階段提示置頂、Extension 資料夾自動定位）未逐項獨立回報，不另宣稱逐項通過。此為使用者實機回報，非本代理重複執行安裝；未部署、未操作資料庫、未 commit／push。

### 2026-12-22 — 修正每日行程首頁卡片多餘空白 footer

**使用者回報與根因**
- 使用者提供重新整理後的瀏覽器畫面，指出「重新轉換／查看地圖」已在本文操作列，但卡片底部仍保留分隔線及空白區域。
- 根因是前次只將 MAPCODE／重試操作移入 `CollapsibleItineraryDescription`，卻沒有對外層 `clear-both mt-3 ... border-t ... pt-3` footer 做條件渲染。首頁在沒有 MapCode UI 狀態時，footer 內部雖回傳 `null`，外層容器仍照常產生底部分隔線與留白。

**修正**
- 首頁只有進入首次安裝指引（`setup-required`）時才顯示卡片 footer；一般首頁不再渲染空白 footer。
- 成功 MAPCODE、一般重試、失敗提示／重試及轉換中狀態共用說明本文下方左側狀態位置；「查看地圖」維持右側。
- `isManageMode`／`isOrderMode` 仍保留原 footer 容器及內部管理按鈕，不改動管理／排序模式欄位配置；首次安裝指引仍保留原有完整說明。
- 未變更資料契約、轉換請求、保存／同步或資料庫。

**驗證**
- 先新增首頁 footer 條件及失敗重試位置回歸測試，確認原程式在缺少 footer marker 時 FAIL；修正後通過。
- `npm run test:mapcode-contracts`：26/26 PASS（含首頁 footer 隱藏、管理／排序 footer 保留、狀態共用操作列及既有 sync/writeback 契約）。
- 完整 `npm run build`：PASS；`git diff --check`：PASS。
- 重新整理目前瀏覽器分頁後，該分頁已切換至「天氣」旅程且當日無景點，未取得 MAPCODE 測試卡片的最終畫面驗收；使用者仍需確認首頁卡片底部留白已消失及管理頁欄位未變。
- 未部署、未操作資料庫、未 commit／push。

### 2026-12-22 — 管理模式 MAPCODE 轉換中提示位置統一

- 使用者指出管理模式下「轉換中」仍顯示在卡片 footer、靠近「設定照片」，與已保存 MAPCODE 的位置不同。
- 已將管理模式 pending 狀態移至景點說明本文下方、MAPCODE 原有左側位置；該位置與成功碼值互斥，不會同時顯示。
- 管理 footer 不再顯示 pending 狀態；「設定照片／更換照片、複製、編輯、刪除」及其原有欄位配置不變。排序模式仍保留原本 pending footer 行為。
- 回歸測試先確認舊程式在「管理模式 pending 必須出現在 MAPCODE 操作列」條件下 FAIL；修改後相關 UI／layout tests 14/14 PASS，npm run test:mapcode-contracts 26/26 PASS，完整 npm run build PASS，git diff --check PASS。
- 僅修改前端顯示位置與測試；未變更轉換請求、保存／同步、資料契約或資料庫。未部署、未 commit／push。

### 2026-12-22 — 高松站桌面重新轉換失敗根因確認（唯讀診斷）

- **故障重現：** 使用測試卡片保存的 Place ID 重新呼叫 Google Places Details，實際取得 WGS84 座標（latitude 34.3506795、longitude 134.0469281）；Mapion Headless Chrome 實際產生非空 MAPCODE，並讀取同次選單的 `#popup-item-coord` 與 requestId。
- **直接證據：** Mapion 選單回傳顯示座標 `34.350680,134.046928`，與請求座標在六位小數的預期顯示結果一致；但現行 `roundToSixDecimals(value) = Number(value.toFixed(6))` 對請求 latitude `34.3506795` 得到 `34.350679`，而選單 `34.350680` 得到 `34.35068`，比較結果為 false。Node v22.23.2 實測亦確認 `34.3506795.toFixed(6) === "34.350679"`。
- **已確認根因：** JavaScript binary floating-point 與 `Number.prototype.toFixed(6)` 在此十進位中點值產生向下結果，與 Mapion 顯示值的六位小數四捨五入不一致；Bridge 因此把實際正確對應本次請求的 Mapion 選單結果拒絕，Runner 回傳非零退出，Native Host 對外統一呈現 `MAPION_UNAVAILABLE`。不是 Place ID 遺失、Google 座標未重新取得、Mapion 未產生 MAPCODE 或 Extension 未收到請求。
- **驗證方式：** 以專案外暫存副本插入診斷輸出，未修改 repository 檔案；獨立啟動 Headless Chrome 與 Mapion，擷取請求座標、選單顯示字串及解析值。暫存診斷資料夾與 Chrome profile 已於測試結束清除。
- **測試缺口（已補正）：** 原測試匯入的是 `scripts/prototypes/mapion-coordinate-contract.mjs` 的舊副本，而非 Bridge 實際使用的 production contract；本次已改為直接匯入 `tools/mapcode-desktop/host/mapion-coordinate-contract.mjs`，避免測試與產品程式分叉。
- **處置與驗收（2026-12-22）：** 已獲使用者明確授權，僅修改 production contract 的六位小數量化函式及對應測試。改以 `Number#toString()` 的十進位表示拆解數字，透過 BigInt 執行十進位精確量化；正負中點採遠離零的 half-up 規則，沒有放寬容差，仍要求六位小數完全相同。新增正／負中點與中點兩側相鄰值測試。
- **真實 Mapion Headless 驗證：** 使用隔離 Headless Chrome、動態 CDP port 及正式 Bridge，輸入高松站 latitude `34.3506795`、longitude `134.0469281`；Mapion 同次選單回傳 `34.350680,134.046928` 與非空 MAPCODE `60 635 628*37`，Bridge 成功輸出同一 requestId 及完整結果，座標驗證通過。測試使用獨立暫存 Chrome profile，結束後已清除。
- **手機故障回歸：** 新增 UI contract 自動測試，確認卡片 local save 成功後才 fire-and-forget 啟動轉換；Extension 不存在時轉換只分類為 `setup-required`，不等待轉換、不回滾卡片保存。另確認手機重試不會呼叫桌面 Extension。
- **桌面故障回歸：** 新增自動測試確認桌面重試重新取得 Place Details 座標，轉換後再查一次目前座標，僅在六位小數一致時回寫。Production coordinate contract 測試涵蓋正／負中點與相鄰邊界。
- **測試結果：** `npm run test:mapcode-contracts` 28/28 PASS；`npm run test:mapcode-prototypes` 27/27 PASS。上述測試均使用公司端 Node v22.23.2／npm 10.9.8。真實 Bridge Headless 第二輪以明確擷取子程序退出碼重新驗證，Bridge 輸出成功 JSON 且 `BRIDGE_EXIT=0`，包裝程序 exit code 亦為 0。
- **未執行項目：** 未重建安裝套件、未安裝或寫入 Registry、未操作資料庫、未部署、未 commit／push；未在實際手機硬體上操作，手機端以程式契約故障模擬驗證。

### 2026-12-22 — MapCode 桌面元件重新打包與安裝器 1.1.0

- 依使用者明確授權，將桌面安裝器版本由 1.0.0 升級為 1.1.0；同步更新 `tools/mapcode-desktop/package.json`、`package-lock.json` 與 Inno Setup `AppVersion`／`VersionInfoVersion`／`VersionInfoProductVersion`。固定 Extension ID 與 Extension 本身版本未變更。
- 使用公司端 Node v22.23.2／npm 10.9.8 執行 `npm run build:all`；Native Host、Mapion Headless Runner、Mapion Coordinate Bridge 三個 Windows x64 免 Node EXE 均重新編譯，並重新封裝 Extension、Host manifest、安裝／解除安裝腳本及安裝引導，Inno Setup 7.1.1 成功產生單一 Setup.exe。
- 新安裝器大小 16,216,780 bytes；FileVersion `1.1.0.0`、ProductVersion `1.1.0`；SHA-256 `F349C2919F102F4EF23150A999720FE2D346E0E4BFC2C3EC6D366167B955F387`。已直接取代 `public/downloads/Travel-Companion-MapCode-Setup.exe` 舊檔，不保留舊版備份；dist 與 public 產物 SHA-256 完全一致，PWA 下載路徑不變。
- 驗證：桌面 installer contract 10/10 PASS；MapCode contracts 28/28 PASS；MapCode prototypes 27/27 PASS；`git diff --check` PASS。build:all exit code 0。
- 僅完成建置與公開下載檔案替換；未執行安裝程式、未寫入 HKCU Registry、未移除既有安裝、未部署 PWA、未操作資料庫、未 commit／push。實際升級安裝及 Chrome Native Messaging／Mapion 實機驗收仍待執行。

### 2026-12-23 — MAPCODE 手動輸入功能與 V3.11.37 候選版本固定

- 使用者已授權三項功能實作：手動 MAPCODE 輸入及嚴格驗證；手動碼優先並抑制自動轉換；手動／自動 MAPCODE 均提供 Mapion 完整碼值搜尋連結。
- 實作包含 `mapCodeSource` 來源標記、全形數字／星號即時正規化、Zone／Block／Unit／HR 格式及範圍驗證、手動值保護與清除後恢復自動轉換、同步欄位原子合併及複製卡片清除舊碼來源。
- 驗證：`npm run test:mapcode-contracts` 37/37 PASS；`npx tsc -p tsconfig.app.json --noEmit`、`npx tsc -p tsconfig.node.json --noEmit`、變更檔 ESLint（`--max-warnings 0`）、完整 `npm run build`、`git diff --check` 均 PASS。瀏覽器手動操作及實際跨裝置同步尚未驗收。
- 依使用者要求，本次將此未部署內容固定為 **V3.11.37 候選版本**；`package.json`、`package-lock.json`、`public/app-version.json` 與路線圖／現況文件同步更新。`public/app-version.json` 的 `releaseDate` 暫保留最近正式發布日 2026-12-18，待使用者決定正式發布時間時再更新。
- 本次僅準備並提交／推送 `develop` Git source；不建立 tag、不合併 `main`、不部署 GitHub Pages／Supabase／Edge Function。正式發布時間待使用者完成本機驗證後決定。

### 2026-12-24 — MAPCODE 純文字保留與複製卡片完整沿用（Accepted amendment；LOCAL TEST PASS）

**使用者本次更正與定案**
- 「找不到正確地點，保留原文字」只解除 Google Confirmed Place／Place ID 與自動地點關聯，不代表使用者要求刪除手動 MAPCODE。若卡片已有非空且來源標記為 `manual` 的 MAPCODE，必須保留 `mapCode` 與 `mapCodeSource: "manual"`，並在純文字卡片仍顯示可點擊的 Mapion 完整碼值搜尋連結。
- 純文字卡片沒有已確認 Place／有效地點座標，因此不得顯示「查看地圖」地點瀏覽入口，不得啟動 MAPCODE 自動轉換，也不得提供以 Place ID／座標為前提的自動重試入口。手動 MAPCODE 連結直接以完整碼值搜尋，不依賴 Place。
- 「保留原文字」時自動 MAPCODE（包含舊卡片來源標記缺值、無法證明為手動的既有碼）隨 Place 關聯一起清除；不得把自動碼錯配給未確認的自由文字。使用者手動輸入的碼則保留。
- **複製卡片應複製地點目的資料，而非重新建立轉換工作：** 保留來源卡片的 `location`、`place`（含 Place ID／既有座標關聯）以及完整 `mapCode`／`mapCodeSource`。手動、automatic 與舊資料來源標記缺值的 MAPCODE 均原樣複製，不清除、不重新轉換、不另查 Mapion。MAPCODE 的 Mapion URL 是依 `mapCode` 即時計算的呈現連結，不另存一份 URL；複製碼值即自然得到相同完整搜尋連結。
- 複製時仍建立新的卡片 ID，套用指定到達／離開時間；來源卡片的 outgoing route edge（`travelModeToNext`、`travelToNext`）仍不複製，因其屬於來源卡片到下一交通節點的路段資料，不屬於目的地本身。
- MAPCODE `pending`／`failed`／`setup-required` 為執行期間 UI 狀態，不是持久化卡片資料；複製不繼承這些暫態狀態，也不為它們建立新的轉換請求。碼值及來源標記才是複製的持久化狀態。
- 這項修訂取代本節 2026-12-23「複製卡片清除碼值及來源」的舊規則；以本 amendment 為最新 Accepted 行為。

**根因與程式落點**
- `src/utils/itineraryOrder.ts:createItineraryCopy()` 原先只保留 manual MAPCODE，會刪除 automatic／legacy MAPCODE。
- `src/components/ItineraryPage.tsx:saveCopies()` 在保存副本後，對有 Place ID、非手動且無碼的副本呼叫 `runMapCodeConversionForSavedCard()`；因 helper 已先刪掉自動碼，這個分支便重新轉換，造成重複動作。
- 「保留原文字」按鈕原先無條件清除 `mapCode` 與 `mapCodeSource`；卡片呈現也要求 `hasMapLocation` 才顯示 Mapion 連結，所以即使手動碼仍存在，也無法在純文字卡片顯示。
- 本次已修改：複製 helper 保留來源卡片 MapCode 與 Place；複製保存流程不再啟動 MAPCODE conversion；保留原文字動作保留手動碼並清除自動／來源不明碼；純文字卡片可顯示手動 MAPCODE 的 Mapion 連結，但仍不顯示地點瀏覽或自動轉換操作。

**本次驗證**
- 先更新 `scripts/test-mapcode-card-layout.test.mjs`，確認原「保留原文字」行為對手動碼保留條件 RED（5 PASS／1 FAIL）；實作後 MapCode contracts 39/39 PASS，layout／UI contract 6/6 PASS。
- `node scripts/verify-itinerary-order.mjs` PASS；新增 automatic、manual 及 legacy markerless MAPCODE 複製測試，並確認 Place ID 保留及 outgoing route edge 仍不複製。
- TypeScript app／node 檢查、變更檔 ESLint（`--max-warnings 0`）及 `git diff --check` 均 PASS。未進行完整 build 或瀏覽器實機驗收；不宣稱已通過。
- 本次僅修改本機程式、測試及決策文件；未操作 DB／migration、Secrets、Edge Function、Extension 安裝／Registry、部署或 Git commit／push。

**2026-12-24 實機回報後補充修正**
- 使用者提供畫面確認：手動 MAPCODE 已留在編輯欄位，但純文字卡片仍未顯示。根因不是碼值遺失，而是 `CollapsibleItineraryDescription` 的 `actions` 外層條件只允許 `hasMapLocation`、其他資訊資料夾或管理模式 pending 狀態；純文字手動碼卡片因此整個 action slot 未掛載，內層既有 `isManualMapCode(event)` 顯示判斷無法執行。
- 修正 `src/components/ItineraryPage.tsx`：外層 action slot 條件加入 `isManualMapCode(event)`。純文字手動碼因此能顯示既有 Mapion 連結；不會增加 Place 瀏覽入口、自動轉換或 Place 重試。
- 新增 UI contract regression test：先前版本 RED（1 FAIL／15 PASS）；修正後 `node --test scripts/test-mapcode-card-ui-contract.test.mjs` 16/16 PASS，`npm run test:mapcode-contracts` 41/41 PASS。完整 build 與瀏覽器重新實測尚未執行；本次未 commit／push／部署。

**2026-12-24 第二次實機回報：文字模式手動輸入欄位消失**
- 使用者畫面確認：選擇「已選擇文字模式保留」後，編輯表單中的手動 MAPCODE 輸入框整個消失，無法繼續查看／編輯手動碼。
- 根因：輸入框外層條件除 `isMapCodeEligible` 外，又要求 `isConfirmedPlace(draft.place)` 或 `draft.mapCodeSource === "manual"`。文字模式解除 Place 後，只要來源標記在該次 draft 狀態更新中未滿足第二條件，整個輸入框即被隱藏；這與「純文字仍可手動輸入 MAPCODE」的使用需求不符。
- 最小修正：輸入框現在只受旅程既有 `isMapCodeEligible` 功能資格控制，不再要求已確認 Place 或既有手動碼來源。原有輸入值綁定、手動來源標記、輸入正規化及保存驗證不變；純文字模式仍不會啟動自動轉換或 Place 瀏覽。
- TDD：新增輸入框可用性 regression test，修正前 RED（1 FAIL／16 PASS），修正後 UI contract 17/17 PASS；`npm run test:mapcode-contracts` 42/42 PASS；`npx tsc -p tsconfig.app.json --noEmit` PASS；變更檔 ESLint `--max-warnings 0` PASS。
- 使用者已於 2026-12-24 完成修改後瀏覽器實機驗收，明確回報「已測試修改後功能通過」；故文字模式下手動 MAPCODE 輸入框與卡片顯示行為均已取得使用者實機驗收 PASS。

### 2026-12-24 — V3.11.37 正式發布紀錄

- Release metadata：`3.11.37`／`2026-12-24`／`minimumSupportedVersion=3.9.27`／`forceUpdate=false`；release 類型依本次一般功能更新採一般更新。
- Source commit：`24b55b7a90519bb80a073fc5fc2499387fa3e765`，已推送 `develop`／`main` 並 fast-forward 對齊。Annotated tag `v3.11.37`，tag object `b763867c89eb1e4528720a7eb8bb59f70e99b000`，peeled target 指向 source commit。GitHub Pages artifact branch commit `084059c8c476d10862a0089b61299a794e6a2f56`。
- `npm run build`／`npm run deploy` predeploy build 均 PASS（Node 22.23.2／npm 10.9.8、Vite 8.0.16、1958 modules、PWA precache 68 entries／7026.69 KiB；postbuild browser-security、weather-bundle PASS）；MAPCODE contracts 42/42、Mapion prototypes 27/27、App／Node TypeScript、release-history、docs-links（198 份 Markdown／529 個本地目標）均 PASS。
- 公開 GitHub Pages smoke：入口顯示 `v3.11.37`；`app-version.json`、`sw.js`、manifest、入口 JS `assets/index-BNRoCYxp.js`、iOS standalone JS 均 HTTP 200，公開 metadata 版本／日期一致，SW precache 引用本版 bundle。CDN 初次讀取曾短暫回應舊版 metadata，經 Pages artifact 更新後再次獨立讀取，已確認新版本生效。
- Supabase 正式 `travel-route` Edge Function 由 ACTIVE v30 更新至 ACTIVE v31，部署新增 `placeCoordinates` action；無新增 migration／DB schema／正式資料／Secrets／Cron 變更。
- **仍待實機驗收：**桌面 MapCode 安裝器 1.1.0 實際升級安裝、Chrome 擴充功能頁引導及 Native Messaging／Mapion 操作。此項未因 build、installer contract 或瀏覽器功能驗收而標示 PASS。 Android standalone／跨裝置完整驗收亦未在本次執行，不宣稱通過。

### 2026-12-24 — BUG045：境外座標 MAPCODE 結果被誤判為有效轉換（立案／根因待查）

**使用者回報與直接證據**
- 使用者指出：正式行程卡片的台灣地點顯示 MAPCODE，依碼值查詢後落在日本離岸區域。
- 使用者提供兩個 Mapion 真實頁面連結，並實際比較左下方頁面訊息：
  - 錯誤碼：`https://www.mapion.co.jp/m2/15.00/35.681045/139.767058/0/0?q=mapcode%3A+1093+285+605*85`；使用者確認頁面左下角顯示「住所の取得に失敗しました」（地址取得失敗）。
  - 卡片碼：`https://www.mapion.co.jp/m2/15.00/35.681045/139.767058/0/0?q=mapcode%3A+1093+164+145*07`；使用者確認該頁面沒有上述錯誤訊息。
  - 兩個連結的地圖中心／縮放參數相同，MAPCODE 查詢碼不同。此處記錄使用者實際觀察，不推定兩組碼的來源座標相同。
- 這項證據已確認 Mapion 頁面確實可能顯示可見的地址取得錯誤；目前未知的是該訊息的觸發條件、與 MAPCODE 查詢成功的關係，以及 Bridge 是否檢查此狀態。

**對既有假設的使用者糾正**
- 2026-12-20 曾記錄 Mapion 對台北、首爾及檀香山測試點均可產生非空 `data-mapcode`，據此接受境外碼值亦可照常顯示。
- 使用者本次以真實頁面錯誤訊息指出，非空碼值不能直接視為有效轉換。前述「Mapion 有非空值就足以視為成功」標記為 **CORRECTED／SUPERSEDED**；保留原始歷史文字與測試證據，不改寫為 Mapion 當時已明確報錯。
- 本次尚未定案應採用日本矩形上下限或其他地理 gate；不得先據此修改座標範圍、增加 Polygon 或外部地理資料。

**已確認程式檢查邊界（source review）**
- `src/utils/mapCodeConversion.ts:requestMapCodeForCard()` 目前只驗證全球 WGS84 合法數值範圍；Bridge 回傳後檢查 requestId、回傳座標與請求座標關聯，以及 mapcode 非空。
- 桌面 `tools/mapcode-desktop/host/mapion-coordinate-bridge.mjs` 觸發 Mapion contextmenu 後，只讀取 `.custom-popup-content [data-mapcode]` 與 `#popup-item-coord`；沒有讀取「住所の取得に失敗しました」或其他頁面錯誤狀態。`mapcode-native-host.mjs` 只依 requestId、回傳座標及非空 mapcode 判定轉換結果。**因此 Bridge／Host 漏讀頁面錯誤狀態的程式缺口已由 source review 確認**；但尚未證明這就是本次境外碼值產生的唯一根因。
- 以相同兩個使用者 URL 讀取 Mapion 頁面回應，第一組 MAPCODE 查詢最終解析路徑為 `27.584799, 142.123243`，第二組為 `27.547024, 142.120621`；兩者均在日本離岸區域。第二組沒有使用者觀察到的地址錯誤文案，仍然落在離岸位置，故錯誤文案有無不能單獨作為 MAPCODE 對應台灣輸入座標正確與否的判準。此為本次頁面回應／最終路徑觀察，非使用者瀏覽器同 session 的 DOM／Network／Console 證據。
- 上述 source omission 已確認，但兩組碼值的原始轉換輸入座標、Mapion 選單選取座標及地址錯誤觸發條件仍未建立同次 request 關聯；2026-12-20 境外座標原型結果亦不能替代正式卡片證據。

**實際 Chromium／Mapion bundle 補充（2026-12-24）**
- **修正前一輪判讀：** 原始 `q=mapcode:` URL 並非只預填搜尋欄。Mapion bundle 會由 `Ze()` 識別 `^mapcode\s*:\s*(.+)$`，再呼叫本地 decoder `qe()`；頁面會建立 `marker--selected` 指向解碼結果。搜尋後 map center 會移至解碼座標，`marker--selected` 位於中心，原始 URL 的 `url-point-marker` 則移到視窗外。實測 `map.getCenter()` 可直接讀出 decoder 結果；對兩組原始碼、台北控制碼及父島控制碼均與解碼座標一致，提供了 round-trip prototype 的簡單讀取方式。一般 `/m2/api/v1/suggest` 的空結果不是 MapCode 解碼請求，不能當成無結果證據。
- 兩組使用者碼值已由 Mapion 本地 decoder 解碼：`1093 285 605*85` → `27.5847985476,142.1232432386`；`1093 164 145*07` → `27.5470244061,142.1206209021`。均落在日本離岸區域。
- 對上述兩組**精確解碼座標**直接讀取 Mapion `ReverseGeocoder.json` JSONP：兩筆回應均為 `header.status=0`，但 `value.body.where.full.address` 為空字串。`q=mapcode:` 搜尋會把 map center 移到解碼位置，因此 `.address` 會對該位置執行獨立的 reverse-geocoder 查詢；其顯示是非同步狀態。使用者觀察到第二組未顯示地址錯誤，不能解讀成第二組碼值有效；兩組 API 回應均無地址，UI 顯示差異仍待釐清。
- Mapion bundle 將「住所の取得に失敗しました」定義為 `locationInfo.messages.addressError`；`Us()` 在回應缺少 `value.body.where.full.address` 時回傳該文案。`addressFetchFailed` 是另一個不同文案「住所情報を取得できませんでした」。地址 reverse-geocoder 與 MAPCODE encoder／decoder 是不同資料路徑。
- **台灣座標控制組（實際 Chromium）：** 對台北 101 `25.033964,121.564468` 觸發 Mapion contextmenu，頁面實際產生非空 `data-mapcode=1093 117 537*82`，同時 `.address` 顯示「住所の取得に失敗しました」。再以 Mapion 自己的 `q=mapcode:` decoder 查詢該碼，解碼位置為 `27.534034,142.229348`（日本離岸區域），與原始台灣輸入相距約 **2,076 km**。這是直接證據：**Mapion 可以對台灣座標產生非空但無法回到原座標的 MAPCODE**。
- **日本 round-trip 控制組（Mapion contextmenu encoder + 同一 bundle decoder）：** 七個分布於北海道、本州、四國、沖繩及小笠原的點均成功產生碼值，解碼誤差如下：東京站 `647 313*21` 1.81 m；大阪城 `1 378 074*03` 3.49 m；札幌時計台 `9 522 149*21` 1.46 m；那霸國際通 `33 156 028*68` 1.11 m；廣島和平紀念公園 `22 219 082*58` 3.49 m；高松 `60 635 628*37` 4.13 m；父島附近 `882 308 701*82` 3.02 m。高松碼由 headless Bridge 實際回傳；父島附近碼由 60 秒 prototype headless runner 實際回傳。七點最大誤差 4.13 m；**10 m 可作 round-trip 門檻候選，但尚未定案**，仍需補測其他邊界／不同縮放及正式卡片座標。
- **Bridge 時序補充：** 台北 101 的 prototype headless runner 預設 25 秒執行逾時；將同一 runner 暫時複製到 `%TEMP%`、只把 timeout 延長至 60 秒後，成功回傳 `1093 117 537*82`（輸入座標仍是 `25.033964,121.564468`）。另一個隔離 probe 在 `document.readyState=interactive`、`map.loaded=false`、`styleLoaded=false` 時觸發 contextmenu，也成功讀到同一碼。這表示延長 timeout 只會讓錯碼更容易被讀到，並非修正；現行 `document.readyState=complete` gate 可能是 25 秒逾時來源之一，但精確觸發點尚未隔離。本次執行的是 prototype source runner，未執行已安裝 EXE。
- **根因邊界：** Mapion 的 contextmenu encoder 已被證明可產生非空錯碼；Bridge／Host 目前只驗證 requestId、輸入座標關聯及 mapcode 非空，沒有將回傳碼再交給 Mapion decoder 做座標 round-trip 比對。因此最直接的接受缺口是「非空即成功」，不是單純漏讀 `.address`。地址錯誤訊息本身仍不能單獨作為 MAPCODE 有效性判準。

**待驗證假設與剩餘缺口**
1. **已確認主要失敗模式：** 台灣座標 `25.033964,121.564468` 會得到非空碼 `1093 117 537*82`，但 Mapion 自己解碼後落在離岸區域；Bridge／Host 的非空檢查會接受這種錯碼。
2. **待確認最小驗證邊界：** 應在 Bridge 或 Host 對回傳 MAPCODE 執行 round-trip decode，將解碼座標與本次請求座標比較；七個日本控制點誤差為 1.11–4.13 m，10 m 是可測試的候選門檻，但尚未定案。
3. **待確認 Mapion encoder 內部原因：** 已證明台灣輸入會產生不相符碼值，但尚未完全定位 Mapion `vs(lat,lng)` 內部 area selection／座標轉換的錯誤分支；不需要先複製或重寫 Mapion 演算法。
4. **獨立時序問題：** headless Bridge 有逾時與延遲後成功的差異，需確認 `document.readyState`、map/style readiness、contextmenu handler 與單次 dispatch 的關係。
5. 原始正式卡片的精確輸入座標尚未取得；本輪以台北 101 作為可重現控制組，不能冒充原始卡片座標。

**最小修正候選（分析建議，未定案／未授權實作）**
- 在 Bridge 取得候選碼後，導向 Mapion 自己的 `q=mapcode:` decoder；等待 `marker--selected` 建立並讀取 `map.getCenter()` 作為解碼座標，再與本次原始輸入座標計算距離。解碼不存在或距離超過門檻即拒絕，不以 `.address` 或日本矩形座標作為替代判準。四組實測碼已證明此讀取方式可取得 decoder 結果。
- 目前七個日本控制點最大 round-trip 誤差 4.13 m，台北控制組誤差約 2,076 km；10 m 是可行候選門檻，但尚未定案。先以獨立 prototype 驗證 decoder 結果擷取與距離計算，不改正式 Bridge／Host。
- 若 prototype 可行，再評估 Bridge 回傳 `decodedCoordinates`／`roundTripDistanceMeters`，由 Host 維持 requestId、原始輸入座標及 round-trip 狀態檢查；不重寫 Mapion encoder。
- Headless readiness 候選方向：不再硬性等待 `document.readyState=complete`；以 Mapion map instance 可用為起點，dispatch 後確認 popup／`data-mapcode` 已由本次事件建立，必要時重試事件。不要只把 25 秒 timeout 加大，因 60 秒雖可讀到錯碼，並未修正錯碼。

**調查完成度與下一步**
- **Round-trip decoder 證據（歷史調查）：** `q=mapcode:` 搜尋後讀取 Mapion `map.getCenter()` 可取得解碼座標；曾以兩組原始碼、台北錯誤控制碼及父島有效控制碼確認。七個日本控制點歷史距離誤差 1.11–4.13 m；台北錯碼偏移約 2,076 km。先前 10 m 候選門檻已被下方 Accepted amendment 的兩位小數截斷規則取代。
- **仍待處理：** 原始正式卡片的精確輸入座標未取得；原始七個日本控制點的輸入座標亦未保存。實際安裝的 Native Host／Chrome Extension／PWA 操作端到端驗收仍待執行。
- **下一步：** 在實際安裝的 Native Host／Chrome Extension／Travel-Companion PWA 環境完成使用者操作端到端驗收；本輪尚未安裝或部署。
- **前一輪完成標準（已由 2026-12-24 Accepted amendment 更新）：** 原定以 10 m 候選門檻驗證七個日本控制點；使用者已改定為兩位小數截斷比較，且原始七點輸入座標未保存，不能宣稱本輪已用同一組七點重跑。現行驗收以兩個可重現日本輸入（東京站、高松）、台北 101 錯碼拒絕、邊界單元測試及實際安裝環境端到端驗收為準。

**本輪授權與狀態**
- **前一輪調查範圍（2026-12-24，歷史紀錄）：** 僅執行唯讀 source review、實際 Chromium／Mapion 測試、隔離 headless 診斷及文件更新；未修改程式、測試、座標上下限、Extension、Native Messaging、資料庫、部署或 Git commit／push。本輪程式實作與授權範圍另記於下方 Accepted amendment。
- **前一輪狀態（已更新）：** BUG045 OPEN／已確認 Mapion 會對台灣座標產生非空但錯誤的 MAPCODE；當時 Bridge／Host 尚缺 round-trip 驗證。`.address` 是獨立 reverse-geocoder 狀態，不能當作碼值有效性判準。
- **前一輪 Next Move（已由下方 2026-12-24 Accepted amendment 取代）：** 原定以距離門檻校準 round-trip，並等待程式修改授權；不再沿用 10 m 候選門檻。

### 2026-12-24 — BUG045 Round-trip 粗略座標一致性驗證（Accepted amendment）

- **目的：** 只排除 Mapion 對輸入座標產生明顯錯誤的 MAPCODE；不追求道路／門牌級定位精度，也不以此判定日本行政國界。
- **解碼來源：** Bridge 取得 Mapion 非空候選 MAPCODE 後，使用 Mapion 自己的 `q=mapcode:` 搜尋流程重新解碼，等待 `marker--selected` 建立並讀取 Mapion map instance 的 `getCenter()` 作為解碼座標；不自行實作 MAPCODE 解碼器、不複製 Mapion bundle。
- **核對規則（定案）：** 原始請求座標與解碼座標的緯度、經度，分別比較「正負號、整數部分及小數點後前兩位」是否相同。比較採**直接截取／截斷至小數點後兩位，不四捨五入**；第三位以後不參與判斷。緯度與經度兩軸都相同才通過。
> **2026-12-24 當時規則（已由 2026-12-26 兩階段流程修訂）：** 當時將 Mapion context-menu `selectedCoordinates` 六位小數關聯檢查與 round-trip 檢查並列。現行保留 requestId／原始請求座標／第一階段事件新鮮度關聯，但第一次選單座標不再作最終碼值正確性檢查；最終只以第二次 `q=mapcode:` 解碼座標核對，見 2026-12-26 Accepted amendment。
- **明確排除：** 不採 10 m 距離門檻、不比較第三／第四位、不做四捨五入、不增加日本矩形／Polygon／時區／行政區地理 gate，也不讀取 `.address` 作為碼值有效性判準。此規則是粗略異常篩選，不代表座標一定位於日本或地址一定可反查。
> **以下為 2026-12-24 實作快照（歷史；部分驗證契約已於 12/26 更新）：** 當時完成兩位小數截斷 helper、單次 Mapion 解碼讀取、Native Host 驗證及 map readiness。其測試數 31/31、42/42 與 12/24 的 packaged runner 結果僅代表該階段，不能取代最新 12/26 兩階段 round-trip 測試 37/37、桌面 installer tests 10/10 及新版 packaged runner 記錄。原始七個日本控制點未保存的限制仍成立。12/24 授權只涵蓋 Bridge／Host 最小實作；12/26 後續授權及實作見下方最新 Accepted amendment。

### 2026-12-26 — BUG045 兩階段 MAPCODE round-trip 驗證（Accepted amendment；取代同日舊流程）

- **使用者更正並核准的流程：** 先以已保存卡片的原始 WGS84 latitude／longitude 查詢 Mapion `/m2/`，由該座標右鍵選單取得候選 MAPCODE；再將此 MAPCODE 放入 Mapion `q=mapcode:` 搜尋，執行第二次獨立查詢並讀取該次解碼後的 `.marker--selected` 與 Map center 經緯度。不得在第一次選單座標符合時就釋放 MAPCODE。
- **證據分工：** 第一次右鍵選單的 `data-mapcode` 是待驗證候選值；同次 `#popup-item-coord` 只保留為第一階段取碼紀錄，不作為 MAPCODE 最終正確性的核對依據。第二次查詢回傳的解碼座標才是最終核對值，且必須與本次原始輸入及 requestId 關聯。只有第二次解碼資料完整、有效且比對通過，才可回傳／顯示／保存 MAPCODE。
- **最終核對規則（維持 2026-12-24 已定案標準）：** 原始輸入座標與第二次 MAPCODE 解碼座標的緯度、經度分別比較正負號、整數部分及小數點後前兩位；小數直接截取／截斷，不四捨五入。緯度與經度兩軸都符合才通過。不得以第一次選單座標的吻合替代第二次 round-trip 核對。
- **拒絕與錯誤分類：** 第二次查詢取得有效解碼座標但任一軸不符時，回報 `MAPCODE_COORDINATE_MISMATCH`，不顯示、不保存、不提供該次候選碼重試；第二次查詢無 marker／中心座標、座標無效、requestId 不符或必要資料缺失時，視為未完成驗證，不得釋放 MAPCODE，並依既有必要資料／通訊錯誤分類處理。MAPCODE 原樣保留 Mapion 回傳格式，不增加位數、分組、長度或字元白名單。
- **下游契約：** Bridge／Runner 必須區分 `encodedCoordinates`（第一次選單座標）與 `decodedCoordinates`（第二次 MAPCODE 解碼座標），並輸出候選 MAPCODE 及 accepted／rejected 狀態；Native Host／Worker 必須驗證兩階段資料完整，且只用 `decodedCoordinates` 套用兩位小數截斷規則。`MAPCODE_COORDINATE_MISMATCH` 必須保留為終止型拒絕，PWA 不顯示自動 MAPCODE；通訊、頁面或必要資料未取得則不可假報成功。
- **其他既定規則不變：** `selfGuided + JPY` 是唯一旅程啟用門檻；符合條件的全球有效 WGS84 座標均送交 Mapion，不設日本地理 gate；卡片成功保存後背景非阻塞觸發；保留回寫前卡片仍存在且保存座標未變的核對；不改資料庫、原始座標、路線／地圖流程或 MAPCODE 格式規則。
- **核准／授權（2026-12-26）：** 使用者明確指定並確認兩階段查詢流程，授權更新權威文件、修改本機 Bridge／Runner／Native Host／Worker 及必要回歸測試。後續另明確授權將本次桌面安裝程式升級至 1.1.3，並替換正式 GitHub Pages 下載路徑；不包含 Extension 安裝、Registry／Manifest 寫入、正式資料庫操作或 PWA 部署。

**本機修正與驗證紀錄（2026-12-26；兩階段流程）：**
- `tools/mapcode-desktop/host/mapion-coordinate-bridge.mjs` 與 `scripts/prototypes/mapion-coordinate-bridge.mjs` 均先以原始座標觸發 Mapion 右鍵選單並讀取候選 MAPCODE，再導向該碼的 `q=mapcode:` URL；等待第二次查詢的 `.marker--selected` 後讀取 Mapion map center 作為 `decodedCoordinates`。第一次 `#popup-item-coord` 僅記為 `encodedCoordinates`，不再用於最終接受判斷。
- 正式／prototype Native Host 及 PWA local worker 均要求第一、第二階段座標與 MAPCODE 資料齊全，只以 `decodedCoordinates` 和原始請求座標做兩位小數截斷核對。錯碼回傳 `MAPCODE_COORDINATE_MISMATCH`，不釋放候選碼。
- MAPCODE prototype／Native Host 專項測試 **37/37 PASS**；`npm run test:mapcode-prototypes` PASS；`npm run test:mapcode-contracts` PASS。兩個 Bridge 及 Native Host `node --check` PASS。Windows x64 Native Host、Headless Runner、Coordinate Bridge 三個 EXE 已以專案 Node v22.23.2／npm 10.9.8 重建。
- Packaged runner 真實 Mapion 測試：東京站 `35.681236,139.767125` 取得 `647 313*21`，第一次座標 `35.681245,139.767125`，第二次解碼 `35.68123380262607,139.76711086652722`，通過；台北 101 `25.033964,121.564468` 取得候選 `1093 117 537*82`，第一次座標 `25.033974,121.564468`，第二次解碼 `27.533790299532768,142.22730916209775`，拒絕。PWA prototype runner 也實測東京通過、台北 101 解碼至 `27.534034237542826,142.2293476939683` 後拒絕。
- **桌面安裝器 1.1.3 正式發布（2026-12-26）：** 使用者另行要求確認並先升級版本號再上傳；確認舊版為 1.1.2 後，已將桌面專案 `package.json`／lock、Inno Setup AppVersion／FileVersion／ProductVersion、輸出檔名及 installer contract tests 全部升級為 1.1.3。`npm test` 10/10 PASS；`npm run build:all` exit code 0，重建 Native Host、Headless Runner、Coordinate Bridge 三個 Windows x64 EXE 及安裝器。安裝器 `Travel-Companion-MapCode-Setup-1.1.3.exe` 大小 16,223,695 bytes，FileVersion `1.1.3.0`、ProductVersion `1.1.3`，SHA-256 `1A2CA5879BFB85A3174447FC4650EDF0505A55C4C28D09CC93BCA70654A4F7CC`。以隔離 `gh-pages` worktree 只替換 `downloads/Travel-Companion-MapCode-Setup.exe`，提交並推送 `gh-pages` commit `ec0478e6fb1f8b9159957adbcf12409bca8bcf34`（parent `6b9bd3dc196d2832eee41ec772490fb473c23290`）；未修改／推送 develop 或 main，未部署 PWA。正式下載 URL HTTP 200 實際下載驗證：16,223,695 bytes、FileVersion `1.1.3.0`、ProductVersion `1.1.3`、SHA-256 與本機完全一致。
- **尚未驗收：** 未安裝新 EXE／Extension，未執行已安裝 Native Messaging → Extension → PWA 的 UI 端到端流程，亦未在正式 PWA 卡片操作實際寫回。未操作 DB／Registry／Manifest，未部署 PWA。

**2026-12-26 — PWA 自動轉換及來源不明舊碼保護（本機修正）**
- **修正範圍：** 依使用者核准，只處理 PWA 自動轉換座標核對、拒絕結果顯示，以及來源不明舊碼保護；手動輸入欄位、格式驗證與持久化／同步流程未重構。
- **座標核對：** `src/utils/mapCodeConversion.ts` 新增逐軸比較：正負號、整數部分與小數點後兩位直接截斷（不四捨五入）。背景 Bridge 回應核對、重新取得最新座標後的確認、最新卡片寫回 helper 全部採相同規則；PWA 不再引用六位小數比較 helper。
- **來源保護：** 自動寫回只允許替換明確標記為 `automatic` 的既有碼。已存在碼值但 `mapCodeSource` 缺失的舊資料，視為來源不明並保守保留；卡片地點變更時只清除明確 `automatic`，來源不明舊碼不推定為自動碼清除。
- **拒絕顯示：** 本次自動轉換狀態為 `rejected` 時，不顯示自動碼值；若卡片明確標記為 `manual`，手動碼仍優先顯示，不受自動核對拒絕狀態影響。
- **針對性驗證：** MAPCODE contract tests **46/46 PASS**（包含原手動輸入格式、手動碼持久化／同步回歸、automatic 寫回、來源不明舊碼保護與 UI rejected 狀態）；prototype／Native Host tests **35/35 PASS**；App／Node TypeScript、變更檔 ESLint（`--max-warnings 0`）及 `git diff --check` PASS。
- **完整建置：** 專案版本 `3.11.38` 的 `npm run build` exit code 0；完整驗證鏈、MAPCODE contracts／prototypes、App／Node TypeScript、production build、browser-security 及 weather-bundle postbuild 均完成。
- **邊界：** 未修改手動輸入持久化實作；未操作正式 DB／資料、Secrets、Edge Function、Extension 安裝、Registry／Manifest；未部署、未 commit／push。既有工作樹其他未提交變更保留。

**2026-12-25 — 舊條文與 Accepted BUG045 驗收規則一致性修訂（澄清，非新決策）**
- 依 2026-12-24 已 Accepted 的 BUG045 規則，更正本主檔 2026-12-20 amendment 及其摘要結論：全球有效 WGS84 的送交範圍保持不變；Mapion 非空回傳僅為候選值，必須通過既定兩軸兩位小數截斷 round-trip 比對後才接受。
- 這不是新增日本國別 gate，也不是將輸入範圍改為日本；兩位小數比對只用來拒絕 Mapion 對輸入座標產生的錯誤 MAPCODE。
- 通過比對：原樣保存／顯示 MAPCODE。任一軸不符、Mapion 無法解碼、解碼座標缺失或無效：拒絕碼值，不顯示，且不應分類為一般 Mapion 無回傳失敗後持續重試；非空但錯誤碼值屬座標核對拒絕結果。
- 保留 requestId、原始請求座標及本次選單事件的新鮮度關聯；**SUPERSEDED（2026-12-26）：** 不再要求 selectedCoordinates 與原始座標六位小數相等，選單座標只依兩軸正負號／整數部分／小數前兩位截斷規則驗收；不新增程式實作授權。

### 2026-12-24 — MapCode Windows 安裝器 1.1.1 重封裝

- **版本調整：** MapCode 桌面安裝器由 1.1.0 升級為 1.1.1；同步更新 Inno Setup `AppVersion`、`VersionInfoVersion`、`VersionInfoProductVersion`、桌面子專案 `package.json`／`package-lock.json` 版本及 installer contract tests。
- **輸出識別：** 新安裝檔命名為 `Travel-Companion-MapCode-Setup-1.1.1.exe`，避免覆寫舊版。舊 `Travel-Companion-MapCode-Setup.exe` 保留，實測檔案長度 16,216,780 bytes，時間戳仍為 2026-12-22 21:10:19。
- **封裝內容：** 先以專案 Node.js v22.23.2／npm 10.9.8 重建 Windows x64 Native Host、Headless Runner、Coordinate Bridge，再以 Inno Setup 7.1.1 編譯新版單檔安裝器。
- **驗證：** `npm test`（tools/mapcode-desktop）10/10 PASS；`npm run build:host` PASS；`npm run build:installer` PASS。實際輸出 16,224,060 bytes；PE FileVersion `1.1.1.0`、ProductVersion `1.1.1`；SHA-256 `994874855F24E2C6E2A9E6ABAB584AD234B7369C7CA913E23998636A4A213BDC`。建置腳本修正輸出路徑後再執行一次，確認摘要正確指向版本化 EXE。
- **限制：** 本次重封裝當時只完成本機版本更新；未執行安裝、未驗證 Chrome Extension／PWA 實機流程，未部署，未 commit／push。Git 工作樹原有 MAPCODE 實作與文件變更保留，另增加本次安裝器版本相關變更。

### 2026-12-24 — MapCode 1.1.1 正式下載資產更新

- **發布範圍：** 只更新 GitHub Pages `gh-pages` 的安裝程式下載資產；未執行 `npm run deploy`、未重建／發布 PWA bundle，未修改正式 DB／Edge Function，也未 commit／push `develop`／`main`。
- **正式下載路徑：** `https://ghub-howard29.github.io/Travel-Companion/downloads/Travel-Companion-MapCode-Setup.exe`。以 1.1.1 封裝檔取代原路徑上的 1.1.0 EXE，維持原檔名與下載 URL。
- **導引連結：** `src/components/ItineraryPage.tsx` 原有 `BASE_URL + downloads/Travel-Companion-MapCode-Setup.exe` 路徑已正確；已檢查正式 `gh-pages` bundle，確認編譯後連結為 `/Travel-Companion/downloads/Travel-Companion-MapCode-Setup.exe`，因此不需改動 PWA 原始碼或重新部署整個網站。
- **發布證據：** `gh-pages` commit `02b948994af85d4fc32ac89b4014ec61d1287e32`；GitHub raw branch file 與正式下載 URL 取得檔案均為 16,224,060 bytes，SHA-256 `994874855F24E2C6E2A9E6ABAB584AD234B7369C7CA913E23998636A4A213BDC`，FileVersion `1.1.1.0`。正式下載 URL HTTP 200，回應內容雜湊與本機封裝檔完全一致。
- **後續驗收：** 已完成正式下載資產更新與連結路徑核對；1.1.1 的實際下載操作、Windows 安裝、Chrome Extension 載入及 PWA Native Messaging 端到端驗收仍待使用者在測試環境執行。

### 2026-12-26 — BUG045 原始卡片 WGS84 座標核對修正（初次盤點歷史快照；以 2026-12-26 最新實作及 Accepted amendment 為準）

> **初次根因分析（2026-12-26；歷史快照，已由後續兩階段流程補強）：** 前一階段只修正 Google Places Details 回應 Place ID 更新造成的座標查詢 502；D3「101」取得 `1093 117 628*66` 僅證明曾取得非空候選碼，不能證明 BUG045 驗收通過。當時 PWA 原流程將新查詢 Google 座標送入 Bridge，Bridge 只核對該輸入與同次 Mapion 選單座標；寫回時又重查 Google。後續已將卡片建立／確認時保存的原始 WGS84 作為唯一輸入基準，並進一步採用第二次解碼座標作 MAPCODE 最終核對，現行流程見置頂狀態摘要。
- **規則維持：** 不變更已 Accepted 的兩軸規則：正負號一致、整數部分一致、小數點後兩位直接截斷一致（不四捨五入）。Google 座標與原始座標不同但仍落在此截斷規則內者，依既定規則視為通過；本次不因 101 範例差異另行提高精度或新增容差。
> **原始座標修正的初版實作紀錄（2026-12-26；歷史快照）：** `ConfirmedPlace` 增加可選 `latitude`／`longitude` 欄位；新確認地點時讀取並驗證 Google Places Details WGS84，連同 Place ID 一起保存於卡片 JSON。相同 Place ID 編輯時保留原保存座標，避免重新查詢後覆寫原始基準。當時要求 Bridge 回傳座標與本次保存輸入精確相同；後續 12/26 Accepted amendment 已將最終 MAPCODE 核對明確改為第二次 Mapion 解碼座標按兩位小數截斷比較。回寫仍核對 Place ID 與原始座標未變，避免卡片被改動或舊請求寫入。
- **舊卡片安全處理：** 缺少原始座標的歷史卡片不以即時 Google 查詢結果回填、不呼叫 Bridge、不自動寫回；自動碼值亦不顯示。管理者會看到需編輯卡片並重新確認地點的提示。手動碼仍可依既有規則顯示與保存。
- **資料與同步邊界：** 座標欄位保存在既有 `daysData` 卡片 JSON，不新增 SQL schema／migration；`place` 作為既有同步衝突欄位整體合併，避免座標與 Place ID 分離。變更地點或原始座標會使自動碼失效；使用者明確保存的新確認資料才可成為後續基準。
- **自動化驗證（2026-12-26）：** `npm run test:mapcode-contracts` **50/50 PASS**；`npm run test:mapcode-prototypes` **35/35 PASS**；`npx tsc -p tsconfig.app.json --noEmit`、`npx tsc -p tsconfig.node.json --noEmit` 均 PASS；`git diff --check` PASS（僅顯示既有 installer test 檔 CRLF→LF 提醒）。完整 `npm run build` exit code 0：完整驗證鏈、MapCode contracts／prototypes、App／Node TypeScript、production build、browser-security 與 weather-bundle postbuild 均完成。建置版本仍為 3.11.38。
- **初次盤點時的驗收狀態：** 當時本機實作與針對性測試完成，但尚未完成全套驗證，也尚未在 PWA 瀏覽器對 D3「101」執行保存原始座標、實際 Bridge／Mapion 選單核對及寫回驗收。此為該次盤點的歷史狀態；最新驗證與目前未完成項以本檔後續「原始卡片 WGS84 修正後實際 Mapion 驗證補記」為準。未部署、未操作正式 DB、未 commit／push。



- **使用者回報：** D3 新增景點「101」後，PWA 一直顯示 `MapCode 轉換失敗`。起初將原因誤判為 PWA 缺少 `VITE_MAPCODE_EXTENSION_ID`；後續核對 `vite.config.ts`、Extension manifest 及本機執行環境後，確認此判斷不正確：Vite config 已設定固定 Extension ID `oakmbpkgpamojlklkbmfecoemdjonnpl`，安裝目錄內 Extension manifest 以相同 key 計算出的 ID 相符，Native Messaging Host Registry 與 EXE 亦存在。
- **實際故障證據：** 按 D3「101」重新轉換時，PWA 的 `travel-route` `placeCoordinates` 請求回傳 HTTP 502，錯誤為「目前無法取得與已確認地點相符的有效 WGS84 座標」；故障發生在送出 `mapcode:convert` 至 Chrome Extension 之前，並非 Mapion 座標核對失敗。
- **根因：** `supabase/functions/travel-route/placeCoordinates.ts` 對 Google Places Details 回傳的 `details.id` 強制要求與請求 Place ID 完全相同。以本次 D3 卡片的已保存 Place ID 直接呼叫 Google Places API，Google 回傳 HTTP 200、有有效座標（`25.0346445,121.5648407`），但回應 Place ID 已更新為另一個值，因此舊程式錯誤將有效結果當成不相符而回傳 502。Google 官方 Place ID 文件明確說明：同一地點可能有多個 Place ID，ID 會變動，且 Place Details 回應可能包含不同於請求的 Place ID（[Google Places API — Place IDs](https://developers.google.com/maps/documentation/places/web-service/place-id)；[Place Details for iOS — Place ID note](https://developers.google.com/maps/documentation/places/ios-sdk/legacy/place-details)）。
- **最小修正：** `fetchPlaceCoordinates()` 仍以已保存的 Place ID 作為 Google Details 請求路徑；接受 Google 回應中的非空 Place ID（不再要求字串完全相等），但仍必須存在有效 `location` 並通過 WGS84 範圍／有限數值檢查。回傳契約保留原本已保存的請求 Place ID，避免更動卡片識別與前端比對／回寫流程。沒有變更 DB schema、卡片 placeId、Extension ID、Native Host、Bridge 或安裝器。
- **回歸測試：** `supabase/functions/travel-route/placeCoordinates.test.ts` 新增 Google 回傳更新 Place ID 時仍接受同一請求結果、並保留原始請求 Place ID 的案例；另保留缺少 response ID、缺少座標、無效 WGS84 及 upstream 失敗拒絕測試。Deno 2.9.8 實測 **5/5 PASS**。
- **實機瀏覽器驗證：** 重新啟動本機 Vite 5173 開發伺服器，使既有設定重新載入；重新啟動本機 Supabase Edge Runtime，使更新後的 `travel-route` Edge Function 程式生效。未重新封裝／安裝桌面轉換程式，未重新安裝 Chrome Extension。回到 `http://127.0.0.1:5173/Travel-Companion/`，在「測試MAPCODE轉換」旅程 D3 對既有「101」卡片按「重新轉換」後，卡片成功顯示 `1093 117 628*66`；重新檢查瀏覽器 localStorage 中 `baseDaysData`、`pendingDaysData` 及 `travel_companion_custom_trips` 三處均保留同一 MAPCODE，`mapCodeSource` 均為 `automatic`，Place ID 保持原值。
- **邊界：** 僅修改 `placeCoordinates.ts` 與其單元測試；重啟的是本機 Vite 與本機 Supabase Edge Runtime。未修改 `.env`、未讀出或顯示 API key、未操作正式資料庫、未部署、未安裝／重封裝 Extension 或 EXE、未 commit／push。

### 2026-12-26 — 原始卡片 WGS84 修正後實際 Mapion 驗證補記

- **原始座標保存／使用：** `ConfirmedPlace` 現已保存 Place ID 與確認時取得的原始 WGS84 緯經度；Mapion 轉換直接使用卡片保存值，不再於轉換時重查 Google 座標。寫回前重新核對卡片 Place ID、latitude、longitude；任一值變動即不寫回。舊卡片缺少原始座標時不呼叫 Bridge、不補造座標、不顯示未核對自動碼；手動碼不受影響。
> **歷史驗證快照（SUPERSEDED 為最終驗收依據；2026-12-26 後續改採兩階段流程）：** 以下記錄當時真實 Mapion Bridge 第一次右鍵查詢的結果，只證明第一次選單能取得候選碼，不能作為現行 MAPCODE round-trip 通過證據。
>
> - 東京輸入 `35.681236,139.767125`，第一次選單座標 `35.681245,139.767125`、候選 MAPCODE `647 313*21`；台灣輸入 `25.033964,121.564468`，第一次選單座標 `25.033974,121.564468`、候選 MAPCODE `1093 117 537*82`。兩次均由真實 Mapion 頁面回傳，requestId 與原始輸入座標一致；隔離 Chrome profile 均已清理。
> - 當時依舊的一次查詢規則接受台灣樣本；該結果是促成新一輪驗證的歷史證據。最新 2026-12-26 Accepted amendment 已明確規定：第一次選單座標不作最終核對，必須第二次 `q=mapcode:` 解碼後才按兩位小數截斷規則接受或拒絕。現行兩階段測試結果及安裝器 1.1.3 發布證據見前述 BUG045 兩階段 amendment。
- **原始卡片 WGS84 修正階段驗證（2026-12-26 當時快照）：** `npm run test:mapcode-contracts`、`npm run test:mapcode-prototypes`、App／Node TypeScript 與完整 `npm run build` 均 exit code 0。當時真實 Mapion Bridge 僅完成第一次右鍵選單 smoke test；這是歷史測試階段，不代表後續兩階段 Accepted round-trip 已完成，也不作為目前最終碼值驗收依據。該階段尚未重建 EXE／安裝器；其後已另依兩階段 amendment 重建並發布 1.1.3，詳見上方 2026-12-26 兩階段驗證紀錄。
- **當時驗收界線（2026-12-26 使用者回報前的歷史快照）：** 原始座標保存、傳遞、回寫防護、兩階段 Bridge／Runner／Native Host／Worker 驗證及 1.1.3 下載資產發布均已完成本機與下載檔核對；當時 BUG045 尚待使用者實際安裝環境驗收。此快照已由文件開頭的實機驗收紀錄及 V3.11.38 正式發布結果更新，不再代表目前狀態。

### 2026-12-26 — 持久化 MAPCODE round-trip 終止拒絕結果（Accepted amendment；V3.11.39 實機驗收 PASS，2026-12-27）

**核准與修訂理由**
- 使用者於 2026-12-26 明確核准：在原本只持久化成功 `mapCode` 的契約上，增加唯一的持久化拒絕結果，避免已完成第二階段座標核對且遭終止拒絕的卡片，在瀏覽器刷新／重新載入後再次出現「重新轉換」入口。
- 2026-12-21 Accepted amendment 原先全面禁止持久化 `mapCodeStatus`；本 amendment 明確取代該禁止條款，但只開放下列 `rejected` 終止結果，不恢復早期候選的完整狀態機。

**最新資料契約（Accepted，2026-12-26）**
- `ItineraryItem` 新增可選欄位 `mapCodeStatus?: "rejected"`。唯一允許持久化的狀態值為 `rejected`；不增加 `pending`、`failed`、`setup-required`、`coordinates-missing`、`not-applicable` 或 `ready`。
- **唯一寫入條件：** 本次 Mapion 第二階段 `q=mapcode:` 解碼已取得有效 `decodedCoordinates`，但與本卡片保存的原始 WGS84 依既定逐軸正負號、整數部分及小數點後兩位直接截斷規則核對不一致，且流程以 `MAPCODE_COORDINATE_MISMATCH` 終止。只有這種「候選碼已完成核對但被拒絕」結果可保存 `rejected`。
- **實機驗收結果（V3.11.39，2026-12-27；使用者回報）：** 本次五項驗收均 PASS：① 台灣等非日本地點不顯示 MAPCODE 候選結果；② 不顯示 MAPCODE 時不產生錯誤或虛假轉換結果；③ 重新整理後上述篩選／不顯示狀態仍正確；④ 同步至另一裝置後狀態仍正確；⑤ 日本地點仍正常取得並顯示 MAPCODE。使用者未逐項提供測試卡片 ID、原始座標、裝置／瀏覽器版本或截圖；因此記錄為使用者實機驗收回報 PASS，不宣稱有獨立可重跑的測試封包。
- `rejected` 不代表已判定地點位於日本以外；不得加入國別／日本地理判斷。它只記錄本次候選 MAPCODE 已被 round-trip 核對拒絕，不產生、不顯示、不保存候選碼值，也不得將它當作轉換成功。
- 網路、Extension／Native Host 安裝或連線、Mapion 頁面、必要資料缺失／無效、座標取得失敗等非終止核對結果，仍只顯示目前頁面的暫態錯誤／重試提示，不得寫入 `rejected`。舊卡片缺少原始 WGS84 時仍依既有規則顯示需重新確認地點，不得標記 `rejected`。
- `mapCodeStatus` 與 `mapCode`、`mapCodeSource` 必須作為同一個 MapCode 原子同步欄位群組處理。現有 `CARD_FIELD_GROUPS` 的 `mapCode` group 已包含 `mapCode`、`mapCodeSource`；實作時將 `mapCodeStatus` 納入同一 group，保留既有衝突識別名稱 `mapCode`。不得讓拒絕狀態與手動／自動碼值在跨裝置 merge 後分裂。
- 拒絕結果只適用於當時保存的卡片地點。卡片 `location`、Place ID、原始 latitude 或 longitude 任一改變時，必須在同次卡片保存中清除 `mapCodeStatus`；若舊碼為 automatic，依既有規則清除舊自動碼並重新轉換。複製卡片不得繼承來源卡片的 `rejected`。
- 手動 MAPCODE 優先。卡片具有有效手動碼時，`rejected` 不得隱藏／覆蓋手動碼或 Mapion 連結；保存手動碼時清除不再適用的 `rejected`。使用者清除手動碼後，沿用既有自動轉換規則，不得被舊拒絕狀態阻擋。
- 刷新、重新登入或跨裝置同步後，`mapCodeStatus === "rejected"` 的卡片不得再次顯示自動「重新轉換」入口，也不得自動重送同一筆轉換；不顯示 MAPCODE 數值或錯誤提示。僅 `super_admin` 技術 UI 的既有角色界線維持不變；一般讀者及 `trip_editor` 不得因此看到轉換技術狀態。
- 沿用既有 `daysData` 卡片 JSON、Lease／Pending Sync／CAS 與三方 merge，不新增資料表、SQL 欄位或 DB migration；不改變 BUG045 兩階段 round-trip、原始 WGS84 權威來源、Mapion 兩位小數截斷規則或桌面 Bridge／Host 生命週期。

**修正計畫與執行紀錄（2026-12-26）**

原核准的六步驟計畫已完成本機程式、同步及自動化驗證階段。實際執行的檔案為 `src/types/trip.ts`、`src/services/itinerarySync.ts`、`src/utils/mapCodeConversion.ts`、`src/components/ItineraryPage.tsx`、`src/utils/itineraryOrder.ts`，以及四份 MapCode card／sync／writeback contract tests。測試先以 RED 證明 rejected 尚未參與 merge，再完成 GREEN。

- 同步契約測試涵蓋 rejected 與 MapCode／source 原子 merge、地點變更清除、衝突、legacy optional field 及 ID normalization。
- 寫回測試涵蓋唯一 cardId、Place ID／原始 WGS84 精確一致、刪除／重複 ID／手動碼保護、來源不明舊碼保留、既有自動碼清除與重複拒絕冪等。
- UI／版面測試涵蓋 persisted rejected 載入後的重試抑制、角色顯示界線、手動碼及來源不明舊碼仍可顯示、地點變更清除狀態，以及複製卡片不繼承 rejected。
- 驗證結果：`npm run test:mapcode-contracts` **59/59 PASS**；`npm run test:mapcode-prototypes` **37/37 PASS**；App／Node TypeScript 均 PASS；ESLint 0 errors／1 React Hook dependency warning；`git diff --check` PASS；完整 `npm run build` **exit 0**，包括 V3.11.38 production build、PWA generateSW 68 entries 及 postbuild security／weather bundle checks。

**原核准修正計畫（執行步驟）**
1. **先補同步契約測試（RED）：** 在 `scripts/test-mapcode-sync-contract.test.mjs` 增加 rejected 狀態跨雲端／本機 merge、與 `mapCode`／`mapCodeSource` 原子保留、狀態清除同步、舊卡片無欄位相容、ID normalization，以及地點變更與舊 rejected 結果併發時不得把舊拒絕套到新地點等案例。確認測試能捕捉缺少欄位或不正確 merge 的現況。
2. **擴充型別與同步群組：** 修改 `src/types/trip.ts`，將 `mapCodeStatus?: "rejected"` 加入 `ItineraryItem`；修改 `src/services/itinerarySync.ts`，將狀態加入既有 `mapCode` 原子 group，沿用既有 conflict／resolution 流程，不建立第二套同步路徑。若併發測試顯示單純同組仍可能讓舊 rejected 附著於新 Place／WGS84，必須在同一既有 merge 邊界增加最小防護，不能以只測單裝置為完成。
3. **持久化終止拒絕結果：** 修改 `src/components/ItineraryPage.tsx` 的 Mapion 轉換錯誤處理；只在 `MAPCODE_COORDINATE_MISMATCH` 且 requestId、cardId、Place ID、原始 WGS84 仍與最新卡片相符時，透過既有 latest-trip mutation／保存協調流程寫入 `mapCodeStatus: "rejected"`。不得使用轉換開始時的舊 daysData 覆蓋較新編輯；其他錯誤維持暫態狀態。
4. **清除與 UI 規則：** 同檔調整卡片保存生命週期：地點文字、Place ID、原始座標改變或保存手動碼時清除 rejected；複製新卡片時不繼承 rejected。卡片重新載入後依持久化 rejected 隱藏自動重新轉換入口，但不顯示成功碼值；維持 `super_admin` 技術 UI 權限及一般使用者隱藏規則。必要時更新 `scripts/test-mapcode-card-ui-contract.test.mjs` 與 `scripts/test-mapcode-card-layout.test.mjs`。
5. **針對性驗證：** 執行 `npm run test:mapcode-contracts`，並確認其涵蓋新增同步與 UI 案例；執行 App／Node TypeScript 檢查、變更檔 ESLint、`git diff --check`，再執行完整 `npm run build`。若測試入口或聚合腳本名稱已變更，以當前 `package.json` 為準，不另造重複測試入口。
6. **本 amendment 專屬實機驗收（V3.11.39，2026-12-27）：** 使用者回報本次五項驗收均 PASS：非日本地點不顯示 MAPCODE 候選結果；不顯示時不產生錯誤或虛假轉換結果；重新整理後狀態正確；另一裝置同步後狀態正確；日本地點正常取得並顯示 MAPCODE。以上為使用者實機回報，未附逐點測試資料或裝置資訊，故不宣稱有獨立可重跑封包。
7. **修改地點身份後清除 rejected 獨立實機測試（2026-12-27，使用者回報）：** 使用者另行回報在修改地點身份後，分別以登出狀態、其他一般使用者帳號及管理者帳號進行實機檢查，三種情境的非日本座標均未顯示 MAPCODE，全部 PASS。此項獨立回報補足先前未有實機紀錄的地點身份變更情境；未提供卡片 ID、原始／更新後 Place ID 與 WGS84、裝置／瀏覽器資訊或截圖，因此僅記錄使用者實機回報，不宣稱有獨立可重跑封包，也不推論未明確回報的其他細節。BUG045 原有台灣／日本基礎行為沿用 2026-12-26 已結案紀錄，不重開。

**範圍與授權界線**
- 使用者已於 2026-12-26 另行明確核准依此 amendment 進行本機產品程式與測試修正；本輪已在該範圍內修改 `src/`、相關測試及權威文件，完成本機完整 build。
- 本輪不包含版本號升級、桌面安裝器重建、部署、正式／本機資料庫操作或 Git commit／push；目前工作樹保留未提交狀態。不得將本次實作核准擴張解讀為部署或發布授權。
- **驗收完成條件：** 持久化拒絕結果能跨刷新／重新登入／跨裝置保留；只在原始地點身份未變時生效；地點變更、手動碼優先、暫態錯誤重試、既有成功碼值及角色可見性全部通過；完整驗證通過後才可將本 amendment 標示為實作完成。