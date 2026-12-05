# M-02 — Map 遺留問題、新發現缺陷與功能驗收

- **主線：** M（Map）
- **狀態：** ACCEPTED／IN PROGRESS（2026-12-04 使用者核准調整定位；M-01 已 PASS）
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

## 3. 完成條件（PASS）

- 每個納入問題均有明確影響、根因證據及排除／保留的假設。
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
| M-02-D | LOCAL IMPLEMENTATION COMPLETE／LOCAL VERIFICATION PASS／PRODUCTION EDGE DEPLOYED（ACTIVE v25）；Android PWA 實機驗收待補 | `routeTime.ts`／`diagnostics.ts`／`index.ts`、Deno regression、Route static verification、lint、完整 build、正式 Edge v25 | 兩項最小修正已實作：以起點 Place Details 座標解析 IANA timezone，再依當地 wall-clock 產生 UTC instant；省略或空 `routes` 分類為 `no_route`。10 項 Deno tests、Route contract verification、`deno check`、全專案 lint、完整 build 均 PASS。Google Time Zone API 已啟用；現有 Maps Server Key 已允許該 API，專案每日配額已設為 100 次。正式 `travel-route` Edge 已部署 ACTIVE v25；CORS OPTIONS HTTP 200，無登入授權的合法 JSON 請求回 403。Android PWA 松山案例仍待實機驗收。 |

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