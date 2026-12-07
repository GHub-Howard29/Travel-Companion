# M-02 — Map 遺留問題、新發現缺陷與功能驗收

- **主線：** M（Map）
- **狀態：** ACCEPTED／COMPLETE（2026-12-06；M-01 已 PASS；方案 B 全部驗收完成）
- **前置：** M-01 PASS。
- **獨立性／等待：** 不等待 W／S／T；若涉及 Workspace trigger，引用 S 線資料，不重做 Workspace 調查。
- **前階段：** [M-01](M-01-map-route-request-validity-persistence.md) 已完成 Route estimate 呼叫、有效性、觸發、cache/provider 分層及保存／Cloud hydration 驗證。M-02 不重開 M-01 已 PASS 案例。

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