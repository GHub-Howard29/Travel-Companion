# AI-01 — 自然語言旅遊助理與 Google Maps Experience agent tools 評估

- **工作 ID：** AI-01
- **狀態：** In Progress（唯讀可行性評估）
- **立案日期：** 2026-12-28
- **OpenChatX Goal：** AI-01
- **OpenChatX Agent：** a2e5e8d0-3f9b-4d91-9d2e-11f56f1c48ac
- **OpenChatX Task：** 9f6b1cc7-4a8e-44df-9d22-02a35c9a4811
- **Repository：** Travel-Companion；本次檢查工作樹位於 `D:\Project\Travel-Companion`，分支 `develop`，追蹤 `origin/develop`；初始檢查時工作樹乾淨，之後僅新增本 AI-01 評估文件並更新決策索引。
- **授權界線：** 本階段僅進行 repository、權威文件與公開官方規格之唯讀調查及文件紀錄。不得修改產品程式、測試、資料庫、Secrets、Edge Function、MCP 設定或部署；不執行會產生 Google Maps API 費用的即時查詢；不 commit／push。
- **已核准的存取政策：** AI 助理入口僅對管理員及該旅程參與者顯示並開放使用；其他使用者不得看見入口，也不得透過直接呼叫後端繞過權限。實際角色／旅程參與關係須沿用並核實專案既有權限資料，不另造身份來源。
- **本次成本調查界線：** 不登入或操作 Google Cloud Console、不讀取正式 Billing／Usage／Quota、API 啟用清單或 key 設定；未取得專案實際月用量與帳單前，不宣稱現有免費額度尚有多少。只使用官方公開價格與既有程式呼叫路徑建模。

## 1. 目標與使用者需求

評估在 Travel-Companion 加入自然語言 AI 旅遊助理，讓使用者以口語提出需求，系統理解上下文並組合查詢：

1. 以目前位置或指定地點為中心，搜尋附近指定車程／步行時間內的餐廳、景點及服務。
2. 搜尋目的地附近或既定旅程沿途的熱門店家與景點。
3. 依 Google Maps 評分、評論洞察、菜單特色、氣氛及實用訪客資訊整理候選。
4. 結合預計出發時間、路況、路線與店家營業時間，判斷預計抵達時是否仍在營業；資料不完整或特殊休假不能確認時，明確標示未知。
5. 比較前往候選店家的路線與繞路成本，呈現路線及地圖位置。
6. 由使用者決定是否將候選地點加入既有旅程；AI 搜尋本身不得修改已確認資料。

## 2. 範圍與排除

**納入：** AI Agent 與 Maps Experience agent tools（MCP／REST）的分工、現有 Maps API 呼叫與授權架構、Places 搜尋資料契約、營業時間與 ETA 判斷、路線／地圖呈現、成本、隱私與 Google 歸因政策、增量整合方案及驗收條件。

**排除：** 本階段不實作聊天 UI、不接入模型、不建立或變更 MCP server 設定、不啟用新的 Google API、不讀取或修改 Secrets、不進行正式／本機資料庫操作、不呼叫付費 API、不修改既有 MAPCODE／Place identity／WGS84 契約、不替換目前 Routes API、不改動日本 Transit 既定邊界。

## 3. 專案現況的直接原始碼證據

### 3.1 已確認的 Maps API 架構

- 前端 `src/services/travelRouteService.ts` 的 `invokeTravelRoute()` 透過 `supabase.functions.invoke("travel-route")` 統一呼叫後端；瀏覽器端並非直接持有 Google Maps API key。
- 現有前端服務包括：
  - `searchPlaceCandidates()`：`placeAutocomplete`，回傳 Place ID、名稱及次要地址文字。
  - `getConfirmedPlaceCoordinates()`：`placeCoordinates`，驗證回傳 Place ID 與查詢 ID 一致，並驗證 WGS84 合法範圍。
  - `getPlaceCandidatePhotos()`：`placePhotos`，讀取照片 URI 與作者 attribution。
  - `getRouteEstimate()`：`routeEstimate`，使用已確認起訖地點、交通方式、日期與行程日進行估算。
- `supabase/functions/travel-route/index.ts` 目前同時承載 Places Autocomplete、Place Coordinates、Place Photos 與 Routes estimate；Google key 由 Edge Function 環境變數 `GOOGLE_MAPS_API_KEY` 取得。
- `travel-route` 每個請求要求 `tripId`，先執行 `getAuthorizedClients(request, tripId)`，只有該旅程管理者（`trip_editor`）或 `super_admin` 才能使用。這是為現有旅程管理服務設計的權限契約，不適合直接承接不帶 Trip 的一般「附近／目的地」對話搜尋。
- 現有 `placeAutocomplete` 使用 Places API (New) Autocomplete，FieldMask 僅包含 placeId、顯示文字及次要文字；這是地點候選輸入／選取，不等同 AI 自然語言的餐廳探索，也沒有在該回傳契約中提供 rating、review、opening hours、current opening hours 等欄位。
- **WGS84 實際流向已確認：** `supabase/functions/travel-route/placeCoordinates.ts` 向 `https://places.googleapis.com/v1/places/{placeId}` 以 Place Details FieldMask `id,location` 取得 Google Places latitude/longitude；`ItineraryPage.tsx` 的 `confirmPlaceCandidate()` 呼叫 `getConfirmedPlaceCoordinates()`，並將結果加入 `draft.place`，後續由旅程保存流程持久化。`mapCodeConversion.ts` 讀取已保存的 `card.place.latitude/longitude` 作為 MAPCODE 轉換輸入。此處不是單純暫態顯示，與 Places API 座標 30 日暫存條款存在需查證的實際相容性問題。
- `placePhotos` 有既有 DB quota reservation（`tc_claim_place_photo_slots`）及作者 attribution 處理。新增候選照片不可繞開此既有配額與歸因治理。
- `travel-route` 路線 API 使用既有 Places／Routes 後端整合、cache／reservation／query-slot 與 diagnostics。MCP 的 route duration 不等於現有已保存的 `SavedTravelEstimate` 契約，兩者不可混寫。
- 對整個 repository 的 `navigator.geolocation`、`getCurrentPosition`、`watchPosition` 搜尋沒有找到任何實作；目前沒有證據顯示 PWA 已提供裝置目前位置取得功能。這是「附近餐廳」情境的前置缺口，需新增明確授權與拒絕／超時／定位失敗處理，不能假設可直接取得目前位置。
- 對 `src` 及 repository 的 `google.maps`、`MapContainer`、`GoogleMap`、MapLibre、Leaflet、Mapbox 等地圖 SDK／元件搜尋，只找到 `src/utils/navigationUtils.ts` 產生 Google Maps 地點／路線外部連結，以及 `ItineraryPage.tsx` 的「在 Google Maps 查看地點資訊」連結。未找到內嵌地圖元件或地圖 SDK。現階段可把搜尋結果呈現為清單及 Google Maps 外部連結；若要求在 PWA 內顯示 pin／route，須另增地圖元件及其歸因設計，不能沿用不存在的「既有內嵌地圖」。
- 專案現有 Supabase Edge Functions 只有 `travel-route`、`weather-forecast`、`taiwan-bank-exchange-rate` 三個 `index.ts` 入口（本次 glob 盤點結果）。未見獨立的 Conversational AI／Agent Edge Function。

### 3.2 AI 模型整合狀態

- 對 repository 的 `OPENAI|GEMINI|ANTHROPIC|GOOGLE_AI|AI_API_KEY|generateContent|chat.completions|@google/genai|@anthropic-ai|MCP` 搜尋，未發現 Travel-Companion 產品程式中的模型 API 呼叫或 agent orchestration。
- `package.json` 的 dependencies／devDependencies 未包含 OpenAI、Gemini、Anthropic 或其他模型 SDK／Agent SDK；配合全 repository 原始碼搜尋，未找到產品程式中的模型呼叫。
- `supabase/config.toml` 的 `[studio].openai_api_key = env(OPENAI_API_KEY)` 是 Supabase Studio 本機設定，註解明確表示用途是 Supabase AI for Studio；它不是應用程式已整合 OpenAI 的證據。
- 本機 `supabase/config.toml` 對 `travel-route` 設定 `verify_jwt = false`，並由 function 內自行驗證 Bearer token 與使用者角色；現有 `weather-forecast` 也以 function 內的 Trip visibility 檢查為主。這代表新 Assistant Function 若沿用相同 Supabase Gateway 設定，必須在 handler 內明確驗證登入身份／guest 能力、節流與配額，不可將 `verify_jwt = false` 誤認為允許未驗證請求。正式環境設定尚未核對，不能由本機 config 推定雲端部署值。
- 結論：目前可確認有 Maps API 後端能力，但尚無產品層 AI Agent、對話上下文或自然語言工具呼叫架構。需要新增獨立 agent orchestration 能力（位置與權限設計待深入評估）。

### 3.3 既有決策與不可破壞契約

- M-02 及 MAPCODE 已 Accepted 的地點身份規範：使用者確認地點時保存 Place ID 與原始 WGS84；MapCode 轉換使用已保存座標，不得重新查詢 Google 座標取代原始值。
- AI 搜尋結果不得自動覆寫已確認卡片的 Place ID、原始 WGS84、MAPCODE 或旅程內容。
- 日本 Transit 的既有限制僅針對現有 Google Routes API Transit 資料呼叫；不得將新工具的其他能力混同為現有 Transit API 的替代決策，也不得擅自重開已 Accepted 的供應商決策。
- 既有旅程編輯／同步依賴 Trip Lease、RLS、CAS、Pending Sync 等治理。AI 推薦與正式旅程寫入必須切成不同步驟，且需使用者明確確認。

## 4. Google Maps Experience agent tools 官方能力查證

資料來源：Google for Developers，Maps Experience agent tools 主文件及 Search places 指南（本次查閱日期 2026-12-28；Search places 文件標示更新 2026-12-16）。

- 該產品同時提供 MCP Server 與 REST method。兩者共用工具、認證及 Essentials／Pro SKU；MCP 是 Agent 工具呼叫介面，不是不同於 REST 的另一套地圖資料引擎。
- `search_places`：自然語言文字查詢，能設定 `location_bias`、`page_size`、語言及 `include_extended_details`；回傳摘要、Place ID、座標、Google Maps links 及 attribution。Essentials 最多 5 個地點；Pro 可 6–10 個地點及延伸評論／菜單／氣氛／訪客資訊洞察。
- 搜尋附近可以使用自然語言 query + location bias；但「5 分鐘內」是交通時間條件，不等同 5 分鐘半徑。應先取候選，再用路線工具逐一計算／排序，或使用沿途搜尋提供的繞路時間；不可把直線距離當車程。
- `search_along_route`：以 route retrieval token、route endpoints 或 polyline 搜尋沿途地點並回傳 detour distance/time；每次請求均計 Pro SKU。
- `compute_routes`：回傳 route distance、duration，DRIVE route 可提供 retrieval token 供沿途搜尋；Pro 可要求即時路況與更多中繼點。沒有 Pro traffic-aware option 的路線不計入 live traffic。
- 工具不提供逐步轉彎指示或導航；官方快速參考建議結構化地點資料使用 Places API、路線資料使用 Routes API。因此 Travel-Companion 現有路線估算及外部 Google Maps 導航入口仍有用途；Maps Experience 不應取代逐步導航。
- `lookup_weather` 提供天氣、空氣品質等；`resolve_names` 及 `resolve_maps_urls` 可將地名／網址解析成 Place ID。
- `search_places` Essentials 可進行一般地點探索並回傳地點及來源；Pro extended details 可取得評論洞察、菜單／招牌菜、氣氛及訪客提示。此處的 AI 摘要不可直接當作 Places API 的完整結構化 Place Details。
- 「抵達時是否營業」需要比對目的地時區和預計抵達時間。Google Places API (New) Place Details 提供 `currentOpeningHours`（今天起未來七天、包含特殊營業時間）、`regularOpeningHours`（不含特殊時段）及 IANA `timeZone`。建議由後端以 Place ID 另外查詢這些結構化欄位，再以目的地當地時間計算 ETA；若缺少 `currentOpeningHours`、未涵蓋到達日期或時間資料，必須顯示「無法確認」。不能只用 `openNow` 判斷未來營業狀態。
- **費用分類要分開看：** `Maps Experience search_places` 的 Essentials／Pro request 價格，不等於 Places API Place Details。依 Places API FieldMask SKU 規則，`currentOpeningHours` 會觸發 Place Details Enterprise SKU；`timeZone` 會觸發 Place Details Pro SKU；若同一 Place Details 請求同時要求兩者，依該 API 的最高適用 SKU 計費（Enterprise），不應誤用 Maps Experience Pro 的 USD 14／1,000 價格估算。評論等 Place Details 欄位可能再觸發 Enterprise + Atmosphere，若由 Experience tools 的 Pro extended details 提供則應按其自己的 SKU 計算。
- Maps Experience `search_places` 與 Places API Place Details 是不同工具路徑；應先確認 Extended Search 結果是否已給出足夠時段資料，只有需要精確特殊日期驗證時才查 Place Details，控制額外成本。
- 官方指出工具產生的自然語言摘要可能不完整或不等於原始結構化資料，回應必須以結構化回傳值及來源為準，不可只相信模型摘要。

## 5. 口語搜尋情境的可行性與限制

| 需求 | 可行性 | 技術說明／限制 |
|---|---|---|
| 「附近 10 分鐘車程內的拉麵店」 | 可行，須組合查詢 | 自然語言搜尋候選，再逐一用 route duration 篩選；location bias 不保證直接給出精確車程半徑。 |
| 「目的地附近評價好的餐廳」 | 可行 | Essentials 基本搜尋；評論洞察及更完整比較使用 Pro extended details。 |
| 「沿高松到琴平的路找午餐」 | 可行（Pro） | 先取得 DRIVE route retrieval token，再 search along route；日本自駕情境可用，但不延伸為日本 Transit API 支援。 |
| 「我們抵達時還有營業嗎？」 | 可行，但必須組合兩種查詢 | 先計算路線 ETA，再以 Places API Place Details 的 `currentOpeningHours`（未來七天含特殊時段）及 `timeZone` 比對目的地當地時間；超過資料涵蓋日期或欄位缺失時顯示未確認。MCP 回傳的 `openNow` 不能代替未來抵達時段判斷。 |
| 「現在很塞，哪間店順路？」 | 可行（Pro） | Traffic-aware route、沿途搜尋 detour time；需控制查詢數與 Pro 用量。 |
| 「當地人推薦」 | 部分可行 | 可用評論洞察呈現評論者常提及內容；Google 評論本身不等於驗證評論者是當地居民，不能杜撰當地人身份。 |
| 「幫我加入行程」 | 需額外整合 | 需使用既有 Trip Lease／CAS／保存流程及明確使用者確認；不能由 Maps MCP 直接改動 Trip。 |

## 6. 安全、政策與資料治理

- Google Maps Experience agent tools 可將 Maps Content 與 LLM 輸出組成 Grounded Output；模型不得使用 Maps Content 訓練、開發或改善 AI 系統，也不得用會將輸入用於模型訓練／改善的 LLM。模型供應商端的 retention、application state、abuse monitoring 與對話記錄設定必須逐項核實，不能只以「API 預設不訓練」代替資料保留評估。
- **Grounded Output 的保存有特別例外，需修正一般 Places API 的理解：** 現行 Google Maps Platform Service Specific Terms §10.2.2 允許 Grounded Output 為應用程式效能／呈現評估暫存最多 30 天；亦允許在單一終端使用者的應用程式 chat history 保存最多 2 年，目的限於讓該使用者查看聊天歷史或延續先前對話脈絡。這不是允許抽離其中 Maps Content、另存成一般地點資料庫或跨使用者重用；§10.3 仍禁止從 Grounded Output 抽取／分離 Maps Content、用於模型訓練／開發／改進，或修改／插入其他內容及妨礙完整顯示來源頁面。
- Grounded Output 必須帶有相應 Google Maps source links；來源需緊接支持它的生成內容，並在一次使用者互動內可見。每個地點須保留其 `googleMapsLinks.placeUrl` 與 attribution；若摘要引用評論洞察，需提供 reviews URL。UI 必須明確區分 Google Maps Content 與 Travel-Companion 自有內容，不可把非 Maps 內容插入 Grounded Output 區塊中。
- Places API 一般政策：Place ID 可無限期保存；Places API 座標可暫存最多 30 個連續日，屆期必須刪除；不得預取、索引、跨服務匯出、複製保存商家名稱／地址／評論等受限制內容。Places API 結果顯示於地圖時必須使用 Google Map；不顯示地圖時仍須顯示 Google Maps 標誌／文字歸因。這些一般 Places API 規則與 §10 的 Grounded Output chat history 特別例外要分開設計。
- 對話助理模型供應商條款也需逐項核對。以 OpenAI API 公開資料控制說明為例，API 請求與回應預設不會用於訓練模型，但 abuse-monitoring logs 預設最多保留 30 天；Zero Data Retention／Modified Abuse Monitoring 並非自動啟用，需符合資格並獲核准。故「不用於訓練」不能直接等同「不保存」或符合 Google 對 Grounded Output 的限制；在模型與 endpoint 選定前，不應宣稱合規。
- **既有 MAPCODE／WGS84 政策疑點（重大待釐清，未作變更）：** 專案 `supabase/functions/travel-route/placeCoordinates.ts` 以 Places API Place Details 讀取 `location.latitude/longitude`，前端 `getConfirmedPlaceCoordinates()` 再將其作為已確認地點 WGS84；既有 M-02 已 Accepted 的規則要求持續保存該原始 WGS84 以供 MAPCODE 流程使用。Google 現行 Places API policy 對這類座標一般只准暫存 30 天。現有保存契約是否屬 Google 條款允許的終端使用者功能／其他明確例外，尚未找到足夠依據，需進一步核對既有服務授權及法律／Google 支援意見；不得由本 AI-01 擅自修改 M-02 或刪除既有旅程座標。此問題可能影響既有功能合規，不只是新 AI 助理。
- 若使用 Routes API 的路線內容，不得與非 Google 地圖結合；Routes API 的座標暫存期限亦為 30 日。第一階段維持清單＋Google Maps 外部連結可避免新增非 Google map 使用衝突；若將來內嵌地圖，需使用 Google Map 並呈現歸因。
- 若未來增加語音優先介面，須另符合 companion UI 對話紀錄及主動／持續來源揭露要求；本次範圍尚未包含語音功能。
- API key 必須只在 server side；避免把 Google key 暴露至 PWA／瀏覽器或直接存入 MCP client bundle。MCP 官方配置使用 `X-Goog-Api-Key`，仍須依正式環境的 key restrictions 管理。
- 本階段沒有讀取 Secrets、沒有呼叫 Maps API、沒有建立 MCP 設定，也沒有驗證現有 Google Cloud project 是否已啟用 Maps Experience agent tools。

### 6.1 2026-12-28 Google Cloud Console 與 MCP 認證唯讀查核

**第二輪官方文件及 Console 查核補充（2026-12-28）**

**第三輪 Demo Key／PoC 前置邊界補充（2026-12-28）**
- Google 官方 Demo Key 專用設定頁（2026-12-10 更新）確認：使用個人 Google Account（例如 Gmail）登入，按官方「Get a Demo Key」連結並接受 Maps Demo Project Terms 後，金鑰會直接顯示並可立即使用；另會寄送如何回 Cloud Console 擷取金鑰的說明。無需先在 Travel Companion Maps Prod 建立憑證或啟用 API。
- Demo Key 明確支援 Maps Experience agent tools、Places API (New)、Geocoding API v4、Compute Routes、Weather API；每個支援 API 每日 100 次免費請求。達限制後暫停到隔日且不收費。它不提供使用者提交的照片及評論，因此無法驗證 Pro 的 review insights。每日配額及支援功能可能變動。
- Demo Key 僅可用於 prototype/evaluation，禁止 production use；每個 Google 帳戶同時只可有一個 Maps Demo Project authentication method；Google 可變更／歸零其限額或隨時終止服務，且不提供 SLA／支援。使用者須對其 Demo Project 下全部活動負責。故不得將 Demo Key 設為 Travel-Companion PWA 或正式 Edge Function 的憑證，即使只是暫時測試亦不應向旅程使用者開放。
- 對本案最安全的 L3/L4 邊界：由持有個人 Google Account 且符合所在地資格的人員自行在 Google 官方頁面領取 Demo Key；只放入獨立的臨時本機環境變數，僅用於隔離的本機 MCP client／測試程式，不寫入 repo、PWA、Supabase Secrets、Cloud Console 正式 Project，也不傳入對話內容或工具輸出。完成後從本機環境移除，不升級或附加 Billing Account。
- 本輪沒有點開官方「Get a Demo Key」條款接受頁，沒有領取、查看、複製或保存任何 Demo Key；沒有向 Google 發起 MCP handshake 或地圖工具請求。使用者明確同意條款及提供／設定金鑰前，僅完成文件與隔離測試方式規劃。
- 官方條款與操作來源：https://developers.google.com/maps/billing-and-pricing/demo-key-setup、https://developers.google.com/maps/ai/maps-experience-agent-tools、https://cloud.google.com/terms/maps-platform/demo-project-terms。官方說明頁面最後更新日期 2026-12-10／2026-12-16（UTC），查閱日期 2026-12-28。


- Google 官方目前明確指出 Maps Experience agent tools 使用 Streamable HTTP transport；API Key／OAuth 2.0 皆支援。官方 Overview 已列明 MCP server 在 `/mcp` endpoint 的標準配置；MCP client 以 `initialize`／`tools/list` 取得能力是 MCP transport 的協定流程，但官方計費頁只明列 Search places、Search along route、Compute routes、Lookup weather 等工具請求各形成一個 billing event，沒有單獨說明 initialize／tools/list 的計費分類。本文件將其列為「官方未明確說明」，不能假定免費。正式 Cloud project 須啟用 billing 及 `mapstools.googleapis.com`；API Key 必須在專案與 Key 本身都啟用此 service。OAuth 流程需要 OAuth Client、必要時設定 consent screen，並請求 scope `https://www.googleapis.com/auth/maps-platform.mapstools`。官方文件沒有將 Service Account 列為一般 MCP 連線必備憑證。
- Google 官方 Maps Demo Key 支援 Maps Experience agent tools；目前說明為每個支援 API 每日 100 次免費請求，達上限後暫停至隔日且不會產生費用。需個人 Google Account，Google Workspace 公司帳號不符合資格；Demo Key 不適用正式環境，也不提供使用者提交的照片與評論。對 Travel-Companion 而言，可用於基礎 MCP／工具功能原型，但不能驗證 Pro 的評論洞察或完整正式資料能力。
- 官方 Gemini CLI 範例在設定後以 `/mcp list` 確認 MCP server Ready 並列出 6 個工具。這確認工具列舉是客戶端健康檢查方式；Google 計費文件則將 Place Search、沿路線搜尋、Compute routes、Weather request 定義為各一個 billable event，沒有明確說明 MCP initialize／tools/list 會否計入 Maps Grounding SKU。故仍不得宣稱 handshake／tools/list 必定免費，應在 L3 以 Demo Key 驗證並記錄實際可用性。
- 官方目前列出的每專案每分鐘 quota：Search places、Search along route、Lookup weather、Compute routes 各 300 QPM；Resolve names、Resolve Maps URLs 各 600 QPM。Essentials／Pro 共用同一工具 quota；Pro request 不會額外消耗另一個 quota。這是每分鐘服務配額，不是月免費額度或費用硬上限。
- Google 官方主價格頁說明高用量級距依「同一 billing account 連結的所有專案」彙總計算。Console API Library 顯示的 TWD 230.9055／1K、184.7244、138.5433、69.27165、46.1811 為 Maps Grounding 價格卡上依月用量級距顯示的台幣換算；目前頁面把 Essentials／Pro 與 India 變體分別列為可選項，但純文字擷取無法確定當時每個 tier 價格卡的選取狀態及每 SKU 完整對應。不得把同一組 Console 級距數字直接套用 Essentials 及 Pro；正式估算仍以各 SKU Billing SKU detail／帳單匯出確認。官方基準價仍是 Essentials USD 7／1K、Pro USD 14／1K，兩者各自有不同免費量。
- Console 再查核時間約 2026-12-28 22:09（Asia/Taipei）：API dashboard 顯示 2026-12-27 22:09 至 2026-12-28 22:09 的流量、錯誤、延遲圖表為「所選時間範圍內沒有資料」；已啟用的 26 個 API 清單包含 Places API (New)、Routes API、Time Zone API 等，未包含 `mapstools.googleapis.com`。這只證明該頁選定期間沒有可見圖表資料，不是完整 30 日 Maps usage 或 credential/method 歸因報告。
- Console 的 Credentials 清單再確認：3 把 API Key，沒有 OAuth 2.0 Client、沒有 Service Account。既有 Maps Prod Server Key 仍只限 Places API (New)、Routes API、Time Zone API，Application restriction 為無。未讀取 Key 值。Cloud Console 的直接 Quotas URL 未成功開啟（回到 API Library 頁），不能據此宣稱已取得實際 quota 設定值。
- 官方 quota 基準及 Demo Key 能力已查證，但本專案尚未啟用服務，因此沒有可在此專案查看的 mapstools 專用 quota／usage 數據。需要在服務啟用後才能檢視的步驟仍未執行；本輪沒有啟用服務。

**服務識別與連線方式**
- Google Maps Experience agent tools 的 Cloud service name 為 `mapstools.googleapis.com`。官方 MCP HTTP endpoint：`https://mapstools.googleapis.com/mcp`。
- MCP 與 REST 為同一服務的不同介面，工具及 SKU 計價規則相同；選 MCP 不會產生另一份免費額度，也不代表必須部署自有 MCP server。
- 官方 MCP API Key 範例使用 HTTP Header `X-Goog-Api-Key: <API_KEY>`。OAuth 2.0 亦受支援，官方文件列出的 scope 為 `https://www.googleapis.com/auth/maps-platform.mapstools`。API Key 是最精簡的伺服器認證候選；OAuth 適用於需使用 OAuth 身分授權的 Host。未查得該服務要求以 Service Account 作為直接 MCP 認證的依據，因此不得把 Service Account 當成必要條件。
- 官方 Gemini CLI 範例（僅供了解格式，不得將正式 Key 貼入用戶端設定或版本控制）：
  ```bash
  gemini mcp add -s user -t http \
    -H 'X-Goog-Api-Key: YOUR_API_KEY' \
    maps-experience-agent-tools-mcp \
    https://mapstools.googleapis.com/mcp
  ```
- REST 可按官方 method reference 呼叫，例如 Search Text：`POST https://mapstools.googleapis.com/v1:searchText`；REST 不等同將 MCP JSON-RPC payload 原封不動送至 REST endpoint，需依各 REST method schema 組 payload。

**官方認證注意**
- 使用 API Key 時，服務須在目標 Cloud project 中啟用，且該 Key 的 API restrictions 必須允許 Maps Experience agent tools。不能因既有 Key 已限制 Places API／Routes API，就推定它自動可呼叫 `mapstools.googleapis.com`。
- 官方 OAuth 方式應依其 scope 與 OAuth client 設定辦理；本評估尚未建立 OAuth client，也未驗證本專案是否有任何需要採用 OAuth 而非 API Key 的應用需求。
- 本次不把「Service Account 未列為服務文件主要 MCP 範例」擴張解讀成所有 Google 產品流程都不支援 Service Account；僅記錄目前不應為本服務無故新增 Service Account。

**2026-12-28 Cloud Console 唯讀觀察（專案 `keen-enigma-483806-i9`／Travel Companion Maps Prod）**
- API Library 的 Maps Experience agent tools 頁面顯示「啟用」按鈕，表示當時尚未啟用 `mapstools.googleapis.com`；未點擊啟用。
- Credentials 頁面有三把 API Keys：`Travel-Companion-Local-Weather`（限制 Places API (New)）、`Travel Companion Translation Prod Server Key`（限制 Cloud Translation API）、`Travel Companion Maps Prod Server Key`（限制 Places API (New)、Routes API、Time Zone API）。
- `Travel Companion Maps Prod Server Key` 的 Application restrictions 當時顯示「無」；API restrictions 不含 `mapstools.googleapis.com`。因此它目前不是已完成限制的 Maps Experience 專用憑證，不應直接拿來做新服務測試，也不應為了測試而擴大現有正式 Key 權限。
- Credentials 頁面未看到 OAuth 2.0 Client 或 Service Account。這只記錄當時 Console 可見狀態，不代表建立 OAuth 或 Service Account 是使用服務的必要條件。
- 未讀取或複製任何 Key secret；未建立／修改憑證、API restriction 或 Application restriction；未啟用 API；未發出 Maps 請求。

### 6.2 憑證及連線準備建議（尚未授權執行）

- 優先評估 Google 官方提供的 Maps Demo Key 作為隔離原型測試方式；官方說明它可免設定 Cloud project／Billing account，但有每日使用限制且非所有正式功能皆可測。須先確認 Demo Key 能否涵蓋欲測的 MCP handshake 及目標工具，再決定 L3/L4 範圍。
- 若 Demo Key 不足，再另行評估建立專用測試 API Key；不得先修改 `Travel Companion Maps Prod Server Key`。測試 Key 的 API restriction 僅允許 `mapstools.googleapis.com` 及實際必要 API；Application restriction 應依執行環境限制。
- Supabase Edge Function 伺服器端 Key 的 IP restriction 必須先確認實際出口 IP 是否固定。若 Supabase 出口 IP 不固定，不可填入猜測 IP 或將 Key 留成 unrestricted 作為正式方案；需先選擇可落地的出口控制／代理方案，並以 server-side secret 注入。
- MCP Header 憑證不得放入 PWA、瀏覽器 local storage、前端 bundle、Git、一般診斷 log 或模型可見的工具參數。後端應只暴露受控的業務操作，不向一般前端回傳金鑰或原始認證設定。

### 6.3 建議連線及功能測試階段（提案；未執行）

| 階段 | 工作範圍 | 進入條件 | 通過條件 | 停止條件／費用控制 |
|---|---|---|---|---|
| L0 文件檢核 | 認證方式、MCP endpoint、工具 schema、SKU、資料政策、quota、IAM／Key restriction 檢查 | 官方文件與適用條款可取得 | 認證／資料流／計價及限制無重大未知 | endpoint、認證或保存條款仍有重大矛盾即停；不發 request |
| L1 本地靜態設定 | 檢查 MCP client 設定格式、Header 注入位置、Secret 來源、TLS/HTTP transport；不連 Google | L0 通過；已有隔離設定範本 | 靜態設定符合 schema，金鑰只由 server-side secret 注入 | 不讀出 Secret 明文、不連線、不發 request |
| L2 Mock | 以 mock server 回應模擬工具列表、成功、錯誤、timeout、重試、超額及未授權 | L1 通過 | 權限、旅程期間、旅程預算、單次工具呼叫上限及日配額攔截測試全數通過 | 使用本機假資料，不呼叫 Google、不產生 Maps 工具請求費 |
| L3 最小真實認證連線 | 使用 Demo Key 或另核准的專用測試 Key 完成 MCP initialize／tools list；優先不執行地圖搜尋 | L0–L2 通過；測試憑證範圍及 quota 已確認 | TLS/MCP handshake 成功、可列工具、認證與 project 歸屬可確認 | Demo Key 不涵蓋 handshake、出現未知計量或需擴大正式 Key 權限時即停；連線前核對其是否產生可計費服務事件 |
| L4 單項真實工具請求 | 只選一項低風險工具與固定測試輸入，例如一次 `search_places`；不允許 Agent 自主多輪呼叫 | L3 通過；本次預算、計數、SKU 監看及停損已準備 | 取得可核驗回應、usage/SKU 計量與來源歸因正確 | 僅一次請求；一旦用量／費率／資料回傳不明立即停止，不自動 retry、不擴大候選數 |

**費用時點區分**
- 建立 API Key 或 OAuth client 本身不等於 Maps 工具請求，通常不會僅因建立憑證而產生該服務的 request 費。
- 在 API Library 啟用服務本身，不等於已執行 Maps Grounding request；但正式使用設定要求專案啟用 billing，專案其他資源、帳單帳戶或持續性服務可能仍有獨立費用，不能把「啟用 API」等同整個 Cloud 專案零成本。
- 實際執行會被計量的 Maps 工具請求，才依各 SKU、免費額度及級距產生對應服務費；MCP initialize/tools list 是否被計入 Maps Grounding SKU，需以官方計量定義及實測報表核對，不先假定必定免費。
- Demo Key 的免 Billing 原型機制仍有每日限制；不得將其當正式服務憑證或無上限免費額度。
- Cloud Billing Budget alerts-only 不是硬上限；API quota hard cap 與應用層旅程預算／單次工具呼叫上限應並用。

### 6.4 仍待在 Cloud Console／測試環境確認

1. `mapstools.googleapis.com` 啟用後是否顯示正確的 service state、可用 quota 與 SKU。
2. Demo Key 是否能完成 MCP HTTP handshake、tools/list，以及各工具可用範圍；是否有測試請求計量事件。
3. 若需專用 API Key，API restriction 是否可選取 Maps Experience agent tools，及該 Key 的 Application restriction 可否滿足 Edge Function 執行環境。
4. Supabase Edge Function 實際出口 IP 是否穩定／可限制；若不可限制，確定正式 Key 的替代防護設計。
5. Maps Grounding Essentials／Pro 在 Cloud Billing 的實際 SKU 名稱、免費量、tier、幣別換算及帳單顯示單位；需以專案實際 Billing SKU 報表核實，不以 API Library 單一顯示價直接推算所有用量。
6. MCP initialize、tools/list、錯誤請求及重試是否被計量；取得官方說明或以核准的隔離測試報表查證。
7. OAuth client 若被採用，核實必要 consent screen、redirect URI、scope、測試使用者及 token 保存方式。
8. Google Places／Grounded Output 的內容保存界線，以及既有 MAPCODE/WGS84 持久化疑點，仍須按第 6 節及待辦清單處理。

## 7. 成本與呼叫數控制

資料基準：Google 官方全球 pay-as-you-go 價格表、Maps Experience agent tools、Places API Usage and Billing（2026-12-28 查閱）。以下不是實際專案帳單；免費額度依「每個 SKU」各自計算，不是所有 API 共用一個免費額度。

### 7.1 Google Maps Experience agent tools（MCP 與 REST 同價）

| SKU | 每月免費量 | 超額單價（首個價格級距） | 計費方式 |
|---|---:|---:|---|
| Maps Grounding Essentials | 10,000 次 | USD 7／1,000 次 | 每次 search_places／一般 compute_routes／lookup_weather 一個事件 |
| Maps Grounding Pro | 5,000 次 | USD 14／1,000 次 | search_along_route、extended details、6–10 個搜尋結果、traffic-aware 等 Pro 選項，一次呼叫仍只計一個 Pro 事件 |

MCP 不是另一個免費額度，也不是套在既有 Google Maps API key 上的「無限免費工具」。MCP 與 REST 共用 Experience 產品及 SKU；模型多次呼叫工具，就會多次計費。`resolve_names`／`resolve_maps_urls` 目前列入 Places Text Search Essentials (IDs Only)，單價為零且免費量無上限。以上超額單價只適用於該 Maps Experience SKU，不含 Places API Place Details。

### 7.2 Places API（現有程式及新增營業時間查詢）

全球一般免費額度為每個 SKU 分別計算：Essentials 10,000、Pro 5,000、Enterprise 1,000 次／月；IDs Only 及 Autocomplete Session Usage 特定 SKU 無限免費。Places API FieldMask 只要包含較高階欄位，整個請求就按最高 SKU 計費，不能把欄位拆成多筆後仍當 Essentials。

| SKU（全球價） | 免費量 | 超額單價（首級距） | 與本案關係 |
|---|---:|---:|---|
| Place Details Essentials (IDs Only) | 無上限 | 免費 | 只取 ID 類欄位；不能取得座標／營業時間／評分 |
| Place Details Essentials | 10,000 | USD 5／1,000 | 基礎 Places 欄位 |
| Place Details Pro | 5,000 | USD 17／1,000 | 例如 `timeZone` 欄位 |
| Place Details Enterprise | 1,000 | USD 20／1,000 | `currentOpeningHours` 等高階欄位；同時要求 timeZone 仍按最高 Enterprise SKU |
| Place Details Enterprise + Atmosphere | 1,000 | USD 25／1,000 | 加入評分／評論等 Atmosphere 欄位可能觸發 |
| Place Details Photos | 1,000 | USD 7／1,000 | 照片請求 |

**特別提醒：** `currentOpeningHours` 的營業時間查核會落在 Place Details Enterprise；如再要求 `timeZone`，整筆仍是 Enterprise。評論／評分若與 Place Details 一起要求，可能升至 Enterprise + Atmosphere。這些 SKU 有自己的 1,000 次免費額度及超額價格，不能使用前一節 Maps Grounding Pro 的 5,000 次免費額度或 USD 14 費率來估算。

### 7.3 口語情境的最低呼叫量模型

先定義：N = 用於篩選的 Places 候選數；M = 最後需要查營業時間的候選數（M ≤ N）。每個工具呼叫都是一個獨立計費事件；錯誤及重試亦須列入使用量風險，非成功請求也可能增加配額／帳務觀測量，不能無限重試。

| 情境 | 最低必要呼叫 | 可能升級的 SKU |
|---|---|---|
| 附近 10 分鐘車程內餐廳 | 1 次 `search_places` + N 次 `compute_routes`（需逐家計算車程，才能真正篩選 10 分鐘） | 若評論延伸／即時路況，相關呼叫升 Pro；此處暫不加 Place Details |
| 指定目的地熱門餐廳＋抵達時營業 | 1 次 `search_places` + 如需逐家比路線則 N 次 `compute_routes` + M 次 Place Details `currentOpeningHours`／`timeZone` | Search extended details 可升 Grounding Pro；營業查核每候選 1 次 Place Details Enterprise；若加評分／評論可能升 Enterprise + Atmosphere |
| DRIVE 沿途景點／餐廳 | 1 次 `compute_routes` + 1 次 `search_along_route` | `search_along_route` 固定 Grounding Pro；沿途結果本身可帶 detour time，不必再對每一個結果重算 route，除非有額外比較需求 |
| 使用者確認地點加入行程 | 不由 MCP 寫入 Trip；走既有 Place confirmation／Trip save 流程 | 可能觸發既有 Place Details 座標查詢；其座標保存條款問題須先釐清，且不應將 MCP Grounded Output 的 2 年 chat-history 例外挪用作 Trip DB 永久保存依據 |

### 7.4 超額費用示例（僅說明公式）

- Maps Grounding Essentials：`max(0, 月呼叫量 - 10,000) × USD 7 / 1,000`。
- Maps Grounding Pro：`max(0, 月呼叫量 - 5,000) × USD 14 / 1,000`。
- Place Details Enterprise：`max(0, 月呼叫量 - 1,000) × USD 20 / 1,000`。
- Place Details Enterprise + Atmosphere：`max(0, 月呼叫量 - 1,000) × USD 25 / 1,000`。

例如每月 500 次「目的地營業查核」若每次查 3 家店：新增約 1,500 次 Place Details Enterprise；在該 SKU 尚未被其他功能用量佔用的前提下，超過免費量 500 次，約 USD 10／月。若要求評分／評論而升 Enterprise + Atmosphere，超額 500 次則約 USD 12.50／月。這只是新增功能的毛用量示例，不代表整個 Google Cloud 專案最後帳單。

### 7.5 既有 API 的舊功能與重複計費風險

本次原始碼確認既有程式仍會呼叫：
- Places Autocomplete（Place 候選輸入）
- Place Details `id,location`（確認地點及取得 WGS84）
- Place Details `photos` + Places Photo Media（照片載入）
- Routes estimate（現有路段規劃／更新）
- Weather forecast 對 Place ID／座標及 Open-Meteo 的呼叫（後者不是 Google Maps SKU，但前置地點座標可能用到 Google Places）

所以未來成本不是只有 AI-01 新增用量，而是「既有功能實際帳務 + 新 Assistant 用量 + 其他舊 API／閒置 API 用量」。本次沒有取得 Google Cloud Console API 啟用清單或 SKU 報表，不能判定目前是否仍有舊版 API 啟用，也不能確認過去費用由哪個 API／金鑰產生。

必須以 Cloud Billing report 依 Project → Service → SKU 分組，並以 Maps Platform Overview／API usage report 依 API／credential／method 檢視。對照程式使用點與 API 啟用清單後，才能把閒置 API 分成「仍被呼叫」、「已無程式引用但仍啟用」、「未知來源流量」三類。**不能僅因程式搜尋不到就直接停用 API**，因可能有其他部署、舊版用戶或外部整合仍使用。

### 7.6 防止重演舊功能未清除而收費的控制

1. 先取得近 3–6 個月 Billing export／SKU 明細及近 30 日 API Usage report，建立既有基線；至少比較最近 3 個月以辨識週期性舊功能。
2. 每個 Google API request 都要可歸因至功能路徑與呼叫目的；先盤點現有 server-side 呼叫端、API key restrictions、啟用 API 清單與部署版本。未確認來源的流量列為阻塞，不開新功能。
3. 新 AI 助理採「旅程期間才開放」：平時不允許 AI 助理發出 Maps 查詢；僅在有效旅程期間啟用，旅程結束後自動停止。由後端強制驗證旅程有效期間，不得只依賴前端按鈕或畫面狀態。
4. 以每趟旅程設定專屬費用／用量上限，並限制每次使用者查詢的最大工具呼叫數、候選數及重試次數；工具 allowlist 與 MCP Pro 選項亦須受後端白名單控制，模型不得自行無限制循環或反覆調用。
5. 建立 Cloud Billing budget alerts（例如 50%／80%／100%）及 Cloud Monitoring API usage/quota alerts；一般 alerts-only budget 不會自動停止消費。Google API per-day quota hard cap 僅作異常流量的緊急保險，不取代旅程期間啟用、旅程費用上限及單次查詢呼叫上限；硬上限可能造成當日服務中斷。
6. 每次移除功能時，新增「程式引用搜尋 → 部署版本確認 → 過去 30 日零流量 → API/key 限制核對 → 停用或限制 → 觀察帳單」的退役清單；不可只刪前端按鈕而保留可觸發的 Edge Function、排程、舊 PWA 版本或金鑰。
7. API key 限制到實際使用的 API；所有服務端 key 不得暴露至前端。不同功能／環境的 key 若能分離，應分別追蹤成本來源；但不在本階段建立或修改 key。
8. 上線前先以 Google Maps Demo Key 或隔離的 no-billing PoC 驗證可用性（Demo Key 有每日限制，且不支援所有功能如 Places photos/reviews／computeRouteMatrix）；不得直接使用正式計費 key 測試新 MCP 功能。
9. 先完成舊 API 流量盤點與成本基線，再核准 PoC；未核准前禁止啟用新的 Maps Experience API、建立 MCP、或對正式專案做任何 Google API 呼叫。

### 7.7 已核准決策：旅程期間啟用與旅程專屬成本控制

- **決策 ID：** AI-01-COST-01
- **狀態：** Accepted（僅核准成本控制政策）
- **核准日期：** 2026-12-28
- **決策內容：** AI 旅遊助理只在有效旅程期間開放 Maps 查詢；平時不發出 AI 助理的 Maps API 請求，旅程結束後自動停止。每趟旅程設專屬費用／用量上限，每次使用者查詢另設工具呼叫數、候選數及重試上限。後端必須驗證旅程有效期間及旅程預算，不得只依賴前端狀態。Google API per-day quota hard cap 僅作異常流量緊急保險，不作主要啟用或費用控制機制。
- **適用範圍：** 未來 AI 旅遊助理新增的 Maps Experience／Places／Routes 查詢與其後端工具呼叫。
- **排除事項：** 本決策不會自動停止或限制既有 Places／Routes／Photos／Weather 功能；既有 API 呼叫仍須獨立盤點、歸因及退役判定。亦不改變 Google Cloud 月度免費額度／帳單週期，不代表目前專案仍有免費額度。
- **理由：** AI 助理的主要用途是旅途中突發問題的臨時查詢；非旅程期間沒有持續呼叫需求。以有效旅程作為啟用邊界，比單靠每月總額度更符合實際使用模式，並能降低非旅程期間誤觸與背景呼叫風險。
- **驗收／實作條件：** 未來實作須驗證旅程開始前拒絕呼叫、有效旅程期間可依預算查詢、旅程結束後拒絕呼叫、達旅程上限後停止後續工具呼叫、單次查詢達呼叫上限即停止，以及直接呼叫後端也無法繞過檢查。
- **授權界線：** 本次僅核准上述持續性成本政策並記錄；不構成產品程式、測試、資料庫、Secrets、MCP 設定、Google Cloud 設定、API 啟用、PoC、部署或 Git commit／push 的實作授權。

### 7.8 已核准決策：AI 助理入口與旅程存取權限

- **決策 ID：** AI-01-ACCESS-01
- **狀態：** Accepted（僅核准存取政策）
- **核准日期：** 2026-12-28
- **決策內容：** AI 助理僅允許管理員及目前旅程的參與者使用。符合資格者才可看見 AI 助理入口；不具管理員權限且非該旅程參與者的使用者，入口必須完全不顯示，不能只做 disabled／灰化處理。即使使用者知道後端端點，也必須由後端再次驗證管理員權限或該旅程參與者身份，不得以隱藏前端入口取代伺服器授權。
- **與成本政策的交集：** 存取資格不取代 AI-01-COST-01；實際發出 Maps 查詢仍須同時符合有效旅程期間、該旅程預算及單次查詢呼叫上限。管理員權限不構成旅程期間／預算限制的豁免。
- **適用範圍：** 未來 AI 助理入口顯示、對話操作及所有觸發 Maps Experience／Places／Routes 工具的後端請求。
- **權限資料來源：** 沿用 Travel-Companion 現有管理員角色及旅程參與關係的權威資料與授權判斷；實作前須核對現行角色名稱、參與者狀態及旅程存取規則，不另建一套平行身份或參與者名單。
- **驗收條件：** 管理員可在有效旅程脈絡使用；該旅程參與者可在有效旅程期間使用；非管理員且非該旅程參與者看不到入口；對未授權身份直接呼叫後端亦必須拒絕。入口顯示與後端授權須分別驗證。
- **排除事項：** 本決策不修改既有 Trip、Participant、RLS、Auth 或其他功能的權限，不授權任何程式／資料庫／Secrets／MCP／Google Cloud 設定變更、PoC、部署或 Git commit／push。

## 8. 初步架構判斷（Proposed，尚未核准為設計）

- 既有 Maps API／`travel-route` 保留正式地圖與既有旅程流程。
- 另增獨立 Conversational Assistant backend／Edge Function 作為自然語言入口；不直接把一般附近搜尋塞入要求 tripId 的 `travel-route` action。
- Agent orchestration 由後端控制，Maps Experience tools 可採 MCP 或 REST；若正式部署環境不支援穩定 MCP client，REST 仍是同一服務的可行替代，不能把 MCP transport 當成產品必要依賴。
- 對話上下文只保留使用者提供的條件、執行狀態及合規可保存資料；Google Maps Grounded Output 依來源政策即時呈現，不寫入歷史對話永久資料、分析紀錄或模型訓練資料。
- AI 回傳暫態推薦卡片：Place ID、座標、Map URL、來源 attribution、查詢時刻、來源時區、route ETA 與營業時間判斷證據；其欄位能否暫態傳遞／保留須逐條按 Google 政策核實。若要「加入旅程」，由使用者確認後走現有地點確認流程，且仍以保存時的原始 Place ID/WGS84 為正式依據。
- 目前沒有可重用的 PWA 內嵌地圖元件；第一階段可用候選清單＋Google Maps place/route links。若產品要求在 PWA 內直接呈現搜尋 pin 與 route polyline，須把地圖 SDK／元件列為新增範圍，先完成 Google attribution、來源連結、行動裝置效能及 PWA offline 行為評估。
- 既有 Google Maps 外部導航連結及 Routes estimate 保留；MCP 回傳的 duration 不能自動當作既有 `SavedTravelEstimate` 持久化資料。

## 9. 目前已確認的差異與阻塞

1. **最大整合缺口是 Agent，不是 Maps API。** 專案可確認已有 Places／Routes server-side Edge 管道，但未發現產品程式的 LLM 呼叫、自然語言 Agent 或對話上下文。
2. **已取得 Billing report，但免費額度餘額與舊流量歸因仍未完成。** Travel Companion Maps Prod 專案近 90 天（報表以月份分組，畫面涵蓋 2026/09–12）Places／Routes／Time Zone SKU 有實際用量，但淨費用均為 TWD 0；尚未取得 Maps Platform Usage、Quota、Enabled APIs、credential／method 指標，不能據此計算剩餘免費量，也不能把每筆用量精確歸因至功能或舊版部署。帳單帳戶同期間另有 TWD 15.25 Secret Manager 費用，經專案篩選確認屬 Repair-Record-System，不屬 Travel Companion Maps Prod。
3. **Nearby 搜尋缺少目前位置入口。** 全 repository 未找到 Geolocation API 實作；需新增使用者明確授權、定位失敗處理，以及拒絕定位時改用指定地點搜尋的 fallback。
4. **目前沒有 PWA 內嵌地圖。** 現有只有 Google Maps 外部地點／路線連結；第一階段應以候選清單＋Google Maps links 呈現。互動地圖及 pin/polyline 是獨立新增範圍。
5. **現有 `travel-route` 是旅程編輯服務，不是通用搜尋服務。** 它要求 `tripId` 並驗證登入 Bearer token 與該旅程管理者角色；不得為 Nearby、未選取 Trip 或訪客搜尋而放寬此權限。對話服務須獨立定義 authenticated／guest、速率限制、配額與濫用防護。
6. **「抵達時是否營業」需要結構化時段及目的地時區。** 應先算 Route ETA，再按目的地 IANA timezone 及 `currentOpeningHours` 比對；該欄位涵蓋查詢當地日期起未來七天，缺資料／超過涵蓋期／特殊休假無法確定時必須回報未知，不能只看 `openNow`。
7. **Google Grounded Output 有專用保留及呈現規則。** 同一終端使用者的 app chat history 可在限定目的內保存最多兩年，但不得抽取或分離 Maps Content、跨使用者重用、拿來訓練模型；來源 URL 與 attribution 必須緊接相關內容顯示。一般 Places API 欄位則另受其自身保存政策約束。
8. **模型供應商的 data retention 尚未核准。** 不訓練不等於不保存；須確認 abuse-monitoring logs、application state、response storage 及 ZDR／MAM 等控制是否符合 Google 對 LLM 的限制。
9. **成本不是一次對話一次查詢。** 需要依場景計算 search、每個候選的 route、沿途 search、Place Details 的分開計費；尤其 `currentOpeningHours` 會觸發 Places API Place Details Enterprise SKU，不能只用 Maps Experience Pro 的單價估算。
10. **既有 MAPCODE／WGS84 儲存存在重大政策疑點。** 現有程式使用 Places API Place Details 取回座標，將座標存入正式旅程，再供 MAPCODE 轉換；Places API 一般座標保存上限為 30 日，而 M-02 已 Accepted 的規則要求保留原始 WGS84。尚未確認有何條款例外可涵蓋此流程。這是既有功能層級的合規疑點，必須另行釐清；本 AI-01 不會自行修改 M-02、清除座標或更動既有資料。
11. **日本 Transit 的既有決策不受本案改動。** 新工具的 DRIVE 沿途搜尋與 traffic-aware routing，不等同現有 Transit 路線／呈現能力，不得視作 Transit 替代方案。

## 10. 唯讀評估工作清單

- [x] 建立 OpenChatX Goal AI-01。
- [x] 確認 repository 工作樹乾淨及 develop/origin/develop 關係。
- [x] 盤點 Maps service 與 Edge Functions。
- [x] 查核 AI／MCP 整合是否已存在。
- [x] 查核 Google 官方 Maps Experience agent tools、Search places、定價、SKU、歸因與 LLM 限制。
- [x] 盤點 PWA 地理定位：全 repository 沒有 `navigator.geolocation`／`getCurrentPosition`／`watchPosition` 實作；Nearby 目前無可重用定位能力。
- [x] 盤點地圖 UI：未找到任何內嵌地圖 SDK／元件；目前只提供 Google Maps 外部地點／路線連結。清單可作第一階段結果呈現，互動式內嵌地圖屬新增範圍。
- [x] 盤點目前地圖 Edge Function 權限：`travel-route` 要求登入 Bearer token、tripId，驗證 `super_admin` 或該 trip 的 `trip_editor`；沒有通用 Nearby／無 Trip 入口。尚未讀取完整 RLS／JWT 設定，對話入口的最終授權模型待深入核對。
- [ ] 完成 Google 條款逐欄核對：Grounded Output 的 2 年 chat-history 例外與一般 Places API 的保存限制需分流；核實座標 30 日條款是否有適用於既有旅程／MAPCODE 的例外，並記錄可採信的 Google／法務依據。不得自行改動 M-02。
- [ ] 選定候選 LLM/API endpoint 後，核對供應商 no-training、abuse-monitoring retention、application state、response storage 及 ZDR／MAM 實際資格，判定能否符合 Google 的 LLM data-handling 限制。
- [ ] 完成 Auth／Guest／RLS／JWT／CORS 的實際設定核對，並定義對話入口的身份、速率限制、用量配額及濫用防護。
- [x] 建立四種口語場景的初步最少工具呼叫序列及 SKU 分流：附近時間篩選需候選 routes；目的地營業時間需 currentOpeningHours/timeZone Place Details；沿途搜尋需 DRIVE route token + search_along_route；加入旅程走既有確認流程。
- [x] 完成各 SKU 免費額度／超額價格查證，以及 N 候選、M 個營業時間查核的單次對話用量模型與超額費用公式；尚未取得實際月流量，不能計算本專案現有免費額度餘額。
- [ ] 完成四種情境的月成本估算（以實際每月對話數、平均 N/M、Pro／traffic 比例分開計算 Maps Experience 與 Places Details 各 SKU）。
- [ ] 取得近 3–6 個月 Google Cloud Billing SKU 明細、近 30 日 Maps API Usage report 與啟用 API／憑證清單，與 repository 呼叫端逐項對照，找出舊功能／閒置 API／未知流量的費用來源。
- [ ] 完成舊 API／舊金鑰退役判定及費用防護方案；未核准前不得停用可能仍有流量的 API 或金鑰。
- [ ] 提出最小化整合方案與明確驗收標準：獨立後端 Assistant、MCP 或 REST 決策、模型選擇、位置授權、候選清單／外部 Google Maps links，以及若要求內嵌地圖時新增範圍。
- [ ] 完成後更新本文件及 decisions 索引；向 Product Owner 提出下一階段是否授權隔離 PoC。

## 11. 本輪證據來源

### Repository
- `src/services/travelRouteService.ts`（本次讀取 lines 1–315）
- `supabase/functions/travel-route/index.ts`（本次讀取 lines 600–734；完整檔共 1,469 lines，另外以 grep 檢視路由 action／provider 呼叫點）
- `supabase/functions/travel-route/placeCoordinates.ts`
- `supabase/functions/travel-route/diagnostics.ts`
- `supabase/functions/weather-forecast/index.ts`
- `supabase/config.toml`（讀取 `functions.travel-route` 與 `functions.weather-forecast` 設定；未取得正式 Cloud 部署設定）
- `docs/08_開發規範.md`「調查執行與跨對話續行」
- `docs/decisions/README.md`
- `docs/decisions/active/M-02-map-evidence-gap-and-minimal-proof.md`
- `AGENTS.md`

### Google 官方
- Maps Experience agent tools overview: https://developers.google.com/maps/ai/maps-experience-agent-tools
- Google Maps Platform global SKU price list: https://developers.google.com/maps/billing-and-pricing/pricing
- Places API Usage and Billing / FieldMask SKU rules: https://developers.google.com/maps/documentation/places/web-service/usage-and-billing
- Reporting and Monitoring overview: https://developers.google.com/maps/reporting-and-monitoring/overview
- Cloud Billing budgets and alerts: https://cloud.google.com/billing/docs/how-to/budgets
- Google Maps Platform cost management / API quota caps: https://developers.google.com/maps/billing-and-pricing/manage-costs
- Search places: https://developers.google.com/maps/ai/maps-experience-agent-tools/search-places
- Places API (New) Place resource／Place Details field definitions: https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places?hl=zh-TW
- Attribution: https://developers.google.com/maps/ai/maps-experience-agent-tools/attribution
- Search along route: https://developers.google.com/maps/ai/maps-experience-agent-tools/search-along-route
- Compute routes: https://developers.google.com/maps/ai/maps-experience-agent-tools/compute-routes
- Places API policies: https://developers.google.com/maps/documentation/places/web-service/policies?hl=en
- Maps Platform Service Specific Terms: https://cloud.google.com/maps-platform/terms/maps-service-terms
- Places API Place Details SKU field table: https://developers.google.com/maps/billing-and-pricing/sku-details#places-details-enterprise
- OpenAI API data controls (provider example, not model decision): https://developers.openai.com/api/docs/guides/your-data
- Maps Experience agent tools overview／billing／quota／Demo Key 文件：https://developers.google.com/maps/ai/maps-experience-agent-tools、https://developers.google.com/maps/billing-and-pricing/demo-key-setup、https://developers.google.com/maps/billing-and-pricing/pricing。
- 本次查核之 Google 頁面資料：2026-12-28；Search places 頁面標示更新 2026-12-16。

### 調查限制
- 未取得 Google Cloud Console 專案設定、API key service restrictions、正式 Billing／SKU 報表、近 30 日 API usage、API enabled list 或 quota values，因此未確認 Experience agent tools 是否已在目前 Google Cloud project 啟用，也無法計算現有免費額度餘額或追溯歷史費用來源。
- 未讀取任何 key／secret 值、未查詢正式 DB／Supabase Secrets、未觸發付費工具請求。
- 未檢視本地瀏覽器中的真實定位權限互動，尚不能宣稱 PWA Geolocation E2E 可用。

## 12. 唯一下一步

已取得一個 Cloud Billing 帳單帳戶的報表，並確認 Travel Companion Maps Prod 近 90 天帳單淨費用為 TWD 0；但尚未取得 Maps Platform Usage、Quota、Enabled APIs 與 credentials 指標。下一步依 Service + SKU + API + credential + method 對照現有程式呼叫端，確認舊功能流量來源、各 SKU 實際使用量／剩餘免費額度及是否有不明流量；未釐清前不新增正式 API 請求。接著核對 Places 座標 30 日保存條款是否適用於既有 WGS84／MAPCODE 持久化（不變更 M-02），完成 Grounded Output／Places API 欄位保存界線及模型供應商 retention 核對。未經另行核准，不停用 API 或金鑰、不進行程式實作、建立 MCP 設定、API 實際請求或部署。

### 12.1 本輪之後的成本調查續行

**Billing 已完成初步唯讀查核；下一輪補齊用量與設定證據，不先做 MCP PoC。** 目前報表尚未涵蓋完整 3–6 個月逐月明細，也無法顯示 API method／credential 與剩餘免費額度；後續優先查看：
1. Cloud Billing Reports：最近 3–6 個完整月份，分組 Project → Service → SKU，匯出每個 SKU 的用量、費用、折抵與日期；如果曾有多個 Billing Account／Project，必須一併核對。
2. Maps Platform Overview／APIs & Services Usage：最近 30 日 API usage、QPM、error、credential／API method；另外查看 Quotas 的現有 per-day／per-minute 值。
3. Enabled APIs 與 Credentials：記錄所有已啟用 Maps API 及 credential 的限制狀態；只記名稱、API 類型及末四碼，不複製完整 key／secret。
4. 將每個實際 Billing SKU 與 repository 呼叫點、Edge Function、已部署版本及可能的舊入口對應；異常流量未能歸因前不啟用新功能。
5. 完成現有月使用量基線後，再把 AI-01 的預估呼叫數加總到每個 SKU 的既有用量，計算新增後是否跨越免費上限。若 Google Console 未提供權限，請使用者提供 Billing／Usage CSV 匯出；不要要求提供 key／secret。

### 12.2 2026-12-28 Google Cloud Billing 唯讀查核結果

- **帳單帳戶：** 控制台顯示一個運作中的帳單帳戶；該帳戶已連結 `Travel Companion Maps Prod`（project ID `keen-enigma-483806-i9`）及 `Repair-Record-System`。帳單總覽顯示 2026/12/01–12/28 本月費用 TWD 0；最近 30 天總額亦顯示 TWD 0。
- **Travel Companion Maps Prod：** Billing Reports 選取最近 90 天、按 SKU 分組並只篩選此專案。報表按月份分組，畫面涵蓋 2026/09–12 的整月區段（非精確逐日 90 天）。篩選後總費用 TWD 0，表內共 8 個 SKU：
  | SKU | 用量 | 使用費／淨費用 |
  |---|---:|---:|
  | Places API Place Details Pro | 11 次 | TWD 0.00 |
  | Autocomplete Requests | 394 次 | TWD 0.00 |
  | Places API Place Details Essentials (IDs Only) | 1,548 次 | TWD 0.00 |
  | Places API Place Details Essentials | 354 次 | TWD 0.00 |
  | Time Zone | 49 次 | TWD 0.00 |
  | Places API Place Details Photos | 1,414 次 | TWD 0.00 |
  | Routes: Compute Routes Essentials | 449 次 | TWD 0.00 |
  | Neural Translation Model Predictions | 246 次 | 使用費 TWD 0.16，折抵 TWD -0.16，淨費用 TWD 0.00 |
- 該專案目前可見的報表沒有 Maps Experience agent tools SKU／用量紀錄；這只表示所選報表期間沒有顯示該 SKU，不能據此判定 API 是否已啟用。AI 助理尚未實作／上線，故本報表不包含新助理的實際使用成本。
- **帳單帳戶的其他費用：** 最近 90 天帳單帳戶總額 TWD 15.25；以專案篩選確認該費用屬 `Repair-Record-System`，主要 SKU 為 Secret version replica storage（38.53 month；使用費 TWD 30.47、折抵 TWD -15.22、淨費用 TWD 15.25），不是 Travel Companion Maps Prod 的費用。此例顯示即使 Maps API 使用量未超免費額度，其他雲端資源（例如 Secret Manager 儲存）仍可能獨立產生費用。
- **初步判斷：** 目前 Travel Companion Maps Prod 的 Places／Routes／Time Zone 實際帳單 SKU 淨費用為 TWD 0；報表未顯示這些 SKU 因目前用量而產生超額費用。但 Billing Reports 不提供剩餘免費額度、API method／credential 歸因、每日配額或已啟用 API 清單，因此尚不能證明免費額度餘額，也不能保證新增 AI 助理後整體雲端費用必定為零。各 Maps SKU 仍須分開計算；模型 API、後端運算、Secret Manager 等費用亦不共用 Maps 免費額度。
- **安全界線：** 本次僅讀取 Billing Console 與報表；未下載／讀取 API key 或 Secret、未變更帳單／Cloud 設定、未停用 API／憑證、未發出 Maps API 請求、未建立 MCP／PoC、未修改程式或部署。

Cloud Billing 一般 alerts-only budget 不是費用硬上限；API 的每日 quota hard cap 才可把該 API 的請求限制在指定數量，但可能造成當日服務停止。Budget alerts 應搭配 API quota hard caps、API key restrictions 及應用層工具呼叫上限，不應單獨作為停損保證。

## 13. 2026-12-29 Gemini × Google Maps Demo Key 測試提案與整合評估

**狀態：Proposed（技術方向待驗證；未核准執行 PoC／設定變更）**

### 13.1 使用者提供的整合提案

使用者提供 Gemini 對話中的建議：先以 Google Maps Demo Key 連接官方 Maps Experience agent tools MCP，驗證旅遊功能，再以正式環境專用 Key 取代測試憑證。核心設計為單一 Maps Adapter，讓 Gemini Prompt、工具輸出 Schema 與 PWA 呈現不因憑證環境切換而改寫。

預定驗證能力：
1. 地點檢索：以 `search_places` 查詢景點／餐飲。
2. 車程估算：以 `compute_routes` 計算 DRIVE 路線距離與預估時間。
3. 來源標示：每筆地圖結果緊接顯示原始 `Google Maps` attribution 與對應地點／路線連結。
4. 沿途補點可列為後續測項；`search_along_route` 使用 Pro SKU，非第一輪必要條件。
5. 單次任務工具請求上限建議不超過 5 次；遇 429、配額耗盡或認證錯誤立即停止，不自動重試。
6. Demo Key 階段不測使用者提交的照片及評論原文／評論洞察。

### 13.2 本輪已核實的官方事實（2026-12-29）

- Google 官方 Maps Experience agent tools MCP endpoint 為 `https://mapstools.googleapis.com/mcp`，使用 Streamable HTTP transport。
- 官方支援以 Maps Demo Key 或一般 API Key 認證；API Key 透過 HTTP Header `X-Goog-Api-Key` 傳入。Google 官方文件亦提供 Gemini CLI 設定範例，以及 Google ADK Python／TypeScript `MCPToolset` 範例。
- 官方 MCP 工具清單為六項：`search_places`、`compute_routes`、`search_along_route`、`lookup_weather`、`resolve_names`、`resolve_maps_urls`。
- Maps Demo Key 支援 Maps Experience agent tools、Places API (New)、Geocoding API v4、Compute Routes 及 Weather API；每個受支援 API 每日 100 次免費請求，達上限後暫停至隔日。Demo Key 不提供使用者提交的照片及評論，且不得用於 Production。
- 一般 API Key 必須確認 Maps Experience agent tools 服務在目標 Cloud project 已啟用，並確認 Key 的 API restrictions 允許該服務；不能因現有 Key 可呼叫 Places／Routes 就推定可呼叫 Maps Experience agent tools。
- 本輪只查閱官方文件，未向 MCP endpoint 發送 initialize、tools/list 或任何地圖工具請求；未讀取、複製或設定任何 Demo／正式 Key。

### 13.3 Gemini 與 OpenChatX 的連線路徑必須分開

- **Gemini App 路徑：** OpenChatX v1.6.0+ 的 Gemini Custom Apps 整合使用 OpenTunnel 與配對／OAuth 流程，讓 Gemini 網頁版在對話中呼叫 OpenChatX。本能力不等同於自有 PWA 可直接呼叫 Gemini，也不能推定 Gemini API 自動沿用 Gemini App 的 OAuth 配對狀態。
- **PWA／自有 Agent 路徑：** Google 官方 ADK 提供 `MCPToolset`，可由伺服器端 Agent 連接 Maps MCP，並以環境變數／伺服器端 Secret 注入 `X-Goog-Api-Key`。這是目前有官方範例支持的 PWA 後端候選路線。
- **尚未證實事項：** 本輪未確認 Gemini Interactions API 本身是否原生接受任意遠端 MCP endpoint；不得把 ADK 的 MCPToolset 支援擴大解讀為所有 Gemini API endpoint 都原生支援 MCP。若選用 Interactions API，需另核實其工具呼叫介面，或由 ADK／後端 MCP client 負責 MCP 連線。
- OpenChatX 可作另一個獨立 MCP 工具來源，供 Agent 呼叫 Browser／Computer／本機能力；OpenChatX Gemini Custom Apps 的現有連線方式與 Maps MCP 的 API Key 認證是兩個不同連線及授權機制。兩者是否能在同一 PWA Agent Runtime 中穩定並存，仍需隔離驗證。

### 13.4 Adapter 與 Demo／Production 憑證抽換原則（提案）

- PWA 只呼叫自有後端提供的固定業務工具介面；不直接連 Google Maps MCP、不持有 Google Key，也不把 Key 放入 Prompt、前端 bundle、瀏覽器儲存或模型可見工具參數。
- 後端 Maps Adapter 統一 MCP endpoint、固定輸入／輸出 Schema、來源 attribution、錯誤分類、工具呼叫計數及停止條件。
- Demo／Production 使用不同 Secret 與環境設定；切換時不改 Prompt 或 PWA 顯示邏輯。Adapter 可降低切換成本，但 Production 上線不只是替換 Secret：仍須確認正式 Cloud project 已啟用服務、正式專用 Key 的 API／Application restrictions、Billing、SKU quota、預算與請求攔截策略。
- 不直接擴大既有 `Travel Companion Maps Prod Server Key` 權限。2026-12-28 Console 唯讀觀察顯示該 Key 的 API restrictions 尚不含 `mapstools.googleapis.com`，且 Application restriction 為無；如正式導入，應另行評估專用憑證及最小權限。
- 工具結果使用固定 Schema，至少區分 Place ID、名稱、地址、距離／預估時間、Google Maps URI、來源 attribution、缺漏欄位與查詢時間。來源標示須使用工具實際回傳的 attribution／URL，不得自行拼造或只在整份回答末尾放一個泛用來源標籤。
- 429、每日配額耗盡、未授權及未知計量狀態均採停止／安全降級；不得以背景重試或模型多輪循環突破單次任務上限。

### 13.5 與既有 L0–L4 閘門的關係

本提案延續第 6.3 節既有 L0–L4，不取代原有進入條件：
- L0：確認 Demo Key 條款、MCP endpoint／transport／工具 Schema、認證與計量未知項。
- L1：只檢查隔離 MCP client／ADK 設定、Header 注入位置與 Secret 來源，不連線。
- L2：以 Mock 驗證固定 Schema、來源欄位、工具次數上限、429／timeout／未授權及停止行為。
- L3：在 L0–L2 通過且使用者明確同意 Demo Key 條款、憑證取得與測試範圍後，才進行最小 MCP 認證連線；initialize／tools/list 是否計量仍不得預設免費。
- L4：另經明確核准後，最多 5 次真實工具請求，先測一次地點搜尋及一次 DRIVE 車程估算，驗證 attribution／Google Maps URL；不測評論原文／使用者照片，不自動重試。每次請求與實際計量需留存非敏感證據。

### 13.6 本輪狀態與唯一下一步

- 使用者提供的規劃提案已納入本評估；官方 endpoint、Streamable HTTP、API Key Header、六項工具及 Demo Key 限制已查核。
- 使用者提及已有 Google Maps Demo Key；本輪未讀取或驗證該 Key 是否已取得、是否有效、是否完成條款接受或目前歸屬。不得要求使用者在 Prompt／聊天中貼出 Key。
- **尚未執行：** 未建立／修改 Adapter、MCP client、Gemini Agent 或 PWA；未設定 Secret；未建立 OpenChatX／Google Maps MCP 連線；未呼叫 Google API；未修改 Cloud／Supabase；未部署、commit 或 push。
- **唯一下一步：** 先完成 L0/L1 的文件與隔離設定檢核，並釐清自有 PWA 採 Google ADK MCPToolset 或其他 Gemini API 工具路徑；確認 Demo Key 的取得／條款狀態及測試授權後，才可進入 L2/L3。不得因本提案記錄而視為 PoC 已獲授權。

### 13.7 本輪新增官方參考來源

- Maps Experience agent tools：https://developers.google.com/maps/ai/maps-experience-agent-tools
- Maps Experience MCP Reference：https://developers.google.com/maps/ai/maps-experience-agent-tools/reference/mcp
- Maps Demo Key：https://developers.google.com/maps/demo-key
- Maps Demo Project Terms：https://cloud.google.com/terms/maps-platform/demo-project-terms
- OpenChatX Gemini／ChatGPT MCP 整合說明：https://github.com/WealthyV/openchatx-mcp/blob/main/README.zh-TW.md

查閱日期：2026-12-29。
