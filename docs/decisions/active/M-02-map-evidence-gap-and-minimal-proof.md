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
