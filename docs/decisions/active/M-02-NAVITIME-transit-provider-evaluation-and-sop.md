# M-02 附屬文件 — NAVITIME 日本大眾運輸供應商評估與作業標準書

> **NAVITIME 淘汰決策（2026-12-06）：** 使用者明確決定，若無法直接以 Travel-Companion 現有起點／終點座標完成地點到地點的大眾運輸規劃，且路線包含步行接駁，便放棄該服務；不得要求先將座標轉成車站名稱，也不得以額外座標轉換／地點轉站流程繞過此門檻。依此標準，NAVITIME 官方 `/route_transit` 規格原本具備座標起訖及步行路段能力，但本專案既有 NAVITIME 方案 A 已於 2026-12-06 被方案 B 取代，且使用者現已明確要求不再評估，因此將 NAVITIME 標記為 **Rejected for future evaluation（不再評估）**。既有歷史證據保留，不得重新啟動 NAVITIME 評估或整合；除非使用者日後主動重新開案。現行日本 Transit 決策仍以 [M-02-B：Google Routes API＋非阻斷式 Transit 規劃](M-02-map-evidence-gap-and-minimal-proof.md) 為準。

> **座標直通評估門檻（2026-12-06）：** 候選服務必須能以既有起點及終點座標直接規劃，並將步行接駁納入同一段大眾運輸路線；不接受以先找最近車站、轉換成車站 ID／站名，再執行車站到車站轉乘查詢的方案。未符合者直接淘汰，不再投入後續比較。

- **所屬主線：** M（Map）／M-02-B、M-02-C
- **文件狀態：** 方案 A（NAVITIME）Superseded 歷史評估紀錄與測試 SOP。既有 RapidAPI／直接合約能力、授權與巴士涵蓋證據完整保留，僅供歷史追溯；現行日本 Transit 實作依據改為方案 B。不得據本文件啟動 NAVITIME 簽約、付費、Secrets 或程式整合。
- **建立日期：** 2026-12-05
- **適用服務：** NAVITIME Route(totalnavi)／RapidAPI Marketplace `GET route_transit`
- **關聯主檔：** [M-02 — Map 遺留問題、新發現缺陷與功能驗收](M-02-map-evidence-gap-and-minimal-proof.md)
- **NAVITIME 官方規格：** https://api-sdk.navitime.co.jp/api/specs/api_guide/route_transit.html

## 1. 文件目的與範圍

記錄 NAVITIME 作為日本大眾運輸路線資料來源的初步可行性、目前已取得的實測證據、已知功能限制，以及日後重複執行 API 驗證的標準步驟。

本文件只涵蓋供應商評估及 API 測試，不授權下列工作：
- 將 NAVITIME 整合至 Travel-Companion 程式、前端或 Edge Function。
- 修改 Google Routes API 現有邏輯、路線供應商選擇或 fallback 行為。
- 將任何 API Key 寫入正式 Supabase Secrets、正式環境或 Git。
- 修改資料庫、部署、發布或執行 Git commit／push。
- 未經另行授權，不購買付費方案或啟用額外付費資料服務；本專案目前不規劃商業化或廣告。

上述事項須由 Product Owner 另行明確核准。

## 2. 評估摘要

### 方案 A — NAVITIME 日本大眾運輸時間規劃（Superseded，2026-12-06）

本節及後續 §11 是方案 A 原始核准內容及供應商評估證據的歷史紀錄。Product Owner 已核准方案 B 取代 A；NAVITIME 不再是現行 Transit 資料來源，也不得據此啟動導入。原有供應商能力、授權、快取、巴士與費用證據保留，不因替代決策而改寫。

### 方案 B — Google Routes API 原服務＋非阻斷式 Transit 規劃（Accepted，2026-12-06；取代方案 A）

**方案定位：** 不新增地圖／路線服務商，繼續使用既有 Google Routes API。核心不是保證每次都能取得大眾運輸路線，而是將「成功取得可用 Transit 路線」與「無法取得可用規劃結果」明確分流，並確保第二種情況不阻斷使用者編排行程及保存資料。

**B-1：成功取得有效 Transit 路線**
- Google Routes API 回傳可解析、可供本專案採用的大眾運輸路線時，沿用目前開車／步行估算的 UI 呈現方式，顯示路線估算時間及既有相同類型的操作行為。
- 「有效」必須以實際存在可採用的公共運輸路段及必要欄位可解析為準；HTTP 200 本身不代表有可用路線。合法 no-route、空 routes、格式不符及 Provider／網路錯誤須能區分，不能把無路線誤判成可用結果。

**B-2：無法取得有效 Transit 規劃結果（本方案主要內容）**
- 對使用者不顯示系統錯誤或阻斷式錯誤；改以非阻斷提示，例如：「規劃結果無法順利取得，請連接 Google Maps 確認」。正式文案仍可再確認。
- Transit 估算失敗不得阻止使用者繼續編輯及儲存行程；儲存流程不應因 Transit estimate 缺失而失敗，也不得以虛構的時間或成功狀態代替。
- 使用者點擊既有外部規劃快捷鍵時，仍直接開啟 Google Maps 的大眾運輸規劃結果／規劃入口，操作方式比照開車與步行；不可因內部估算失敗而停用或攔截該入口。
- 必須確認目前 Google Maps URL 對 Transit 的 `travelmode`、起訖點（及可用的 Place ID）是否確實能開啟大眾運輸規劃。若現有 URL 生成器未涵蓋 Transit，則需把這項列為 B 方案必要驗收，不得只憑「按鈕可點」判定成功。

**目前狀態與邊界**
- 方案 B 已由 Product Owner 於 2026-12-06 正式 Accepted，並取代方案 A；方案 A 原始記錄標記 Superseded，歷史內容完整保留。
- 本決策核准產品行為與下列保存／錯誤分類驗收規格；不代表授權程式／測試修改、DB／資料契約變更、Secrets、部署、發布或 Git 操作。實作授權須另行明確下達。
- Transit estimate 是可缺省的衍生資料，不是行程卡片／Trip 保存成功的必要條件。不得因此把行程本體的驗證、持久化、Lease／CAS、Pending、雲端同步或權限錯誤降級。
- **既有正常功能不得受影響（強制回歸門檻）：** 本次 Transit 估算及保存容錯修改，不得破壞或改變既有正常的開車、步行、行程新增、編輯、刪除、複製、排序、保存及同步行為；既有 Google Maps 開車／步行外部規劃入口亦須維持正常。Transit 估算失敗只能影響受影響路段的估算結果，不得清除行程資料、改寫使用者交通方式設定，或連帶影響整份行程。不得以新增容錯為理由降低任何既有功能的成功條件。

**歷史決策（原 Accepted，2026-12-06；現 Superseded）：** 原核准內容為使用 NAVITIME Route(totalnavi) 取得多筆候選、選有效公共運輸候選中最短總耗時，細節及導航維持 Google Maps。此決策已由方案 B 取代，僅保留為歷史與供應商評估依據，不再作為現行產品或實作要求。

| 評估面向 | 目前結果 | 證據狀態 |
|---|---|---|
| 日本松山路線可用性 | 同一酒店座標至松山駅座標，2027-02-13 08:30 JST，HTTP 200、回傳 5 條候選 | 已實測 |
| 路線組成 | 回傳 `local_train` 與 `walk` 路段，並有分段時間／距離 | 已實測 |
| 時間資訊 | 有起訖時間及估計所需時間；RapidAPI Marketplace 預設採 `train_data=average` | 已實測／官方規格 |
| 真實列車班次 | 平均時間或指定出發時間的班表規劃均可；非硬性限定模式 | 依實際可用方案選擇，最終取候選中總耗時最短者 |
| 路線巴士 | 以大和魯內酒店 → emifull MASAKI 為固定基準，Basic 預設及排除列車測試均未取得 `local_bus`；一般路線巴士未通過 | 已實測 FAIL_BUS_COVERAGE；Funliday 同條件及授權未知 |
| 繁體中文 | API 2.0 規格列出 `zh-TW`，但多語系需選配，Marketplace 不可使用該參數 | 官方規格已確認；RapidAPI 方案尚未驗證繁中輸出 |
| 票價 | 本次結果有票價與 IC 票價欄位 | 已實測；實際使用前仍需確認價格時效及使用條款 |
| 地圖路線形狀 | 規格可透過 `shape=true` 取得 shapes，但本次未測試 | 待驗證 |
| 導航整合 | 可由 Travel-Companion 另行產生 Google Maps URL；NAVITIME API 回傳不等於已完成導航整合 | 設計方向，未實作 |
| 使用授權／成本 | 專案不規劃商業化或廣告；仍須確認非商業產品使用是否允許，以及免費額度、超額費率與服務持續性 | 待 NAVITIME／RapidAPI 條款及方案確認 |


## 方案 B — Google Routes API＋非阻斷式 Transit 規劃（Accepted）

- **狀態：** Accepted（2026-12-06），正式取代方案 A（NAVITIME）；方案 A 的原始決策與供應商證據保留並標記 Superseded。
- **適用範圍：** Travel-Companion 日本大眾運輸估算及其卡片保存、同步與外部規劃入口。
- **資料來源：** 沿用既有 Google Maps Platform，不新增路線服務商；但日本 Transit 資料不在 Google Routes API 支援範圍，須依官方限制提前分類，不得對日本重複發送無效 Transit 請求。
- **產品行為：** 有有效 Transit 結果時沿用開車／步行的時間呈現；無有效結果時顯示非阻斷提示，使用者仍可編輯及保存行程；既有 Google Maps Transit 外部規劃入口仍可用。
- **授權邊界：** 本決策核准產品行為、保存失敗邊界及錯誤分類驗收條件；不授權程式／測試修改、DB schema／資料契約、Secrets、部署、發布或 Git 操作。這些操作須另行明確授權。

### B-1. 保存資料契約與失敗邊界

1. **行程本體是主要保存目標；Transit estimate 是可缺省的衍生資料。** Estimate 不可被當作卡片／Trip 保存成功的必要條件。路線估算失敗、逾時、無路線或格式不可用，不得阻止卡片新增、編輯、刪除、複製、排序或整份行程保存。
2. **保存成功不得偽造估算成功。** Estimate 不可用時，不得寫入 0 秒、預設分鐘數、前一次不同起訖點的時間、未驗證的 Provider duration，亦不得把 unavailable 標記為成功。該路段 estimate 欄位應省略／清除，使資料明確表示目前沒有可用估算。
3. **保留使用者的交通模式偏好。** 估算失敗只清除該路段的衍生 estimate，不得因而清除使用者選定的 `travelModeToNext=transit`。交通模式偏好與 estimate 狀態是不同資料。
4. **禁止舊估算復活。** 起點、終點、交通模式或有效性條件改變時，舊 estimate 立即失效；新估算失敗後不得由 local/cloud merge、Pending rebase、reload、跨裝置 hydration 或舊快取把不匹配的 estimate 還原。
5. **儲存流程不因估算分支改變。** 在 Transit estimate unavailable 的情況，行程本體仍照既有驗證、Lease、Pending、revision/CAS、local persistence、cloud sync 流程保存；不得為此新增資料表、欄位或放寬現有保存交易約束。
6. **保存／同步失敗不得吞掉。** 權限／登入失效、輸入資料驗證錯誤、Lease／CAS 衝突、Pending 建立或持久化失敗、本機保存失敗、雲端 RPC／DB 寫入失敗、同步衝突及資料完整性錯誤，必須維持原有失敗語意、提示及重試／衝突處理；不得轉成「Transit 估算失敗但已保存」。
7. **部分成功必須如實呈現。** 只有行程本體已完成既有要求的持久化步驟時，才可提示「行程已保存，但大眾運輸時間暫無估算」；若僅寫入 Pending 而雲端尚未確認，應沿用既有 Pending／待同步狀態，不可宣稱雲端保存完成。
8. **估算錯誤與保存錯誤分離。** Transit unavailable 可以與保存成功同時發生；保存錯誤不能被記錄為 Transit unavailable。記錄／診斷須可辨識兩種結果，不得以一個通用 catch 把所有錯誤轉成成功或 unavailable。

### B-2. Transit 結果分類與使用者行為

| 分類 | 判定條件 | Estimate 狀態 | 使用者行為／保存結果 |
|---|---|---|---|
| `service_region_restricted` | Google 官方文件明確記載該地區 Transit 資料不在 Routes API 支援範圍；目前日本以起點 IANA 時區 `Asia/Tokyo` 辨識 | unavailable；不呼叫 Routes Provider，不消耗 Provider query slot；清除該路段舊 estimate | 顯示日本服務限制的明確提示；保留 Transit 模式偏好、行程保存及既有 Google Maps 外部入口 |
| `success` | HTTP 成功且 schema 完整；至少一條可採用 route，含有效 Transit leg／必要 transit details，duration 可解析且大於 0 | 保存有效 estimate 及其既有來源／有效期限欄位 | 正常顯示時間；行程依既有流程保存 |
| `no_route` | 合法 Provider 回應明確沒有路線；包含 `routes` 省略、null、空陣列或沒有符合條件的 Transit route | unavailable；清除該路段舊 estimate | 非阻斷提示；可繼續編輯／保存 |
| `no_transit_segment` | 有 route 物件但只有步行或其他非公共運輸路段，沒有可採用 Transit leg | unavailable；不得把純步行時間當 Transit 時間 | 非阻斷提示；可繼續編輯／保存 |
| `invalid_route` | route 存在但缺少／無法解析必要 Transit details、duration 無效、duration ≤ 0 或結構不符合本專案採用契約 | unavailable；不得部分採用或保存不完整 estimate | 非阻斷提示；可繼續編輯／保存；保留診斷原因 |
| `provider_unavailable` | Provider HTTP 5xx、服務端暫時不可用、明確上游拒絕或暫時性服務故障 | unavailable | 非阻斷提示；可繼續編輯／保存 |
| `timeout` / `network_error` | 請求逾時、連線中斷、DNS／傳輸層錯誤 | unavailable | 非阻斷提示；可繼續編輯／保存 |
| `provider_auth_or_quota` | Google API key／API 權限錯誤、配額耗盡、billing／授權設定問題或 Provider 端明確限制 | unavailable，但必須保留可診斷的系統分類，不可偽裝成一般 no-route | 不阻斷行程保存；對使用者採中性提示，記錄可供管理者追查的原因 |
| `timezone_unavailable` | 取得必要 IANA timezone 失敗或 Time Zone API 暫時不可用，且只影響 Transit departure 計算 | unavailable | 不阻斷行程保存；保留明確診斷原因 |
| `route_request_invalid` | 路線查詢專用欄位缺失／不合法（例如路線座標、departure timestamp、Transit request 欄位），或 Provider 明確回報該路線 request 不可接受 | unavailable；不呼叫 Provider 或保留 Provider request error；清除該路段舊 estimate | 只降級 Transit estimate，不阻擋有效行程資料保存；必要時提示補齊路線資訊並保留診斷 |
| `itinerary_validation_error` | 行程卡片／Trip 本身缺少既有資料契約要求的必要欄位，或違反既有行程驗證規則（不含僅供估算的路線查詢欄位） | 與 route result 無關 | **阻斷本次保存成功宣告**；清楚指出行程資料須修正，保留使用者輸入 |
| `provider_request_error` | Google 回應未知或未分類的 Provider HTTP 4xx／request 錯誤，無法證明為 no-route 或可接受路線 | unavailable；不得寫入 estimate；清除受影響路段舊 estimate | 保留 Provider status／reason 診斷；只降級 estimate，不阻擋有效行程資料保存 |
| `persistence_error` | 行程本體保存失敗，包括本機／Pending／雲端 DB／RPC 寫入錯誤 | 與 route result 無關 | **阻斷本次保存成功宣告**；保留使用者輸入與既有資料，呈現原保存錯誤 |
| `lease_or_cas_conflict` | 編輯權限、Lease、revision／CAS 或同步衝突 | 與 route result 無關 | **不得宣告保存成功**；依既有衝突處理與 rebase 流程處理，不得當成 estimate unavailable |
| `auth_or_permission_error` | 使用者登入／授權失效、無權編輯或資料存取遭拒 | 與 route result 無關 | **不得宣告保存成功**；沿用既有登入／權限處理 |
| `data_integrity_error` | 保存前後資料不一致、關聯資料完整性失敗或 hydration 驗證不匹配 | 與 route result 無關 | **不得宣告保存成功**；保留證據並依完整性錯誤處理 |

### B-3. 不可降級與可降級的明確界線

**Google 官方日本 Transit 支援限制（2026-12-06 補查）**
- 官方 FAQ 明確說明 Routes API 支援 Google Transit 合作夥伴，但日本合作夥伴不在支援範圍：[Google Maps Platform FAQ](https://developers.google.com/maps/faq)（「In which countries are transit directions available?」）。
- Routes API Transit 指南說明，Transit 路線使用各地區可用的大眾運輸選項：[Get a transit route](https://developers.google.com/maps/documentation/routes/transit-route)。
- 這是 Routes API Transit 的資料支援限制，不代表 Google Maps Platform 整體在日本不可用，也不代表 Google Maps 網站／App 無法提供日本 Transit 規劃。
- 日本以起點 IANA timezone `Asia/Tokyo` 作為本專案目前可取得的地理識別，於 Edge 呼叫 Routes Provider 前分類為 `service_region_restricted`；其他時區不得套用日本限制，仍依實際 Provider 回應分類。


- **可降級為 unavailable，且不阻止行程保存：** `service_region_restricted`、`no_route`、`no_transit_segment`、`invalid_route`、`provider_unavailable`、`timeout`、`network_error`、`provider_auth_or_quota`、`timezone_unavailable`、`route_request_invalid`、`provider_request_error`。降級只作用於 Transit estimate，不作用於整筆行程保存；路線查詢欄位錯誤不等於行程卡片本身不合法。
- **不可降級為保存成功：** `itinerary_validation_error`、`persistence_error`、`lease_or_cas_conflict`、`auth_or_permission_error`、`data_integrity_error`。這些是行程本體／保存權限／同步完整性失敗，必須保留原失敗語意。
- `route_request_invalid` 與 `provider_request_error` 是估算 request 的問題，應明確回傳 estimate unavailable 並保留診斷；只有實際觸犯既有行程卡片／Trip 必填資料契約時，才使用 `itinerary_validation_error` 阻止保存。
- 不得以單一 HTTP status 或 catch-all 判斷全部狀態。Edge/API response 必須有明確、可辨識的結果分類；不得以 HTTP 200 + 空／缺失必要欄位冒充估算成功。
- Provider HTTP 4xx 不可一律當作 no-route：若明確是路線資料無解，分類 no_route；若為 API key、quota、billing，分類 provider_auth_or_quota；若為路線 request 欄位格式／缺漏，分類 route_request_invalid；未知 4xx 保留為 provider_request_error 並留下診斷。這些路線估算錯誤不得阻斷有效行程資料保存，但不得偽裝成 no_route。
- Timeout/network/provider 暫時故障可對使用者隱藏系統細節，但診斷層不可失去原始分類、HTTP 狀態、是否有 provider response 及 correlation 關聯。
- 若保存錯誤與估算錯誤同時發生，保存錯誤優先決定本次保存結果；estimate unavailable 仍可作為附帶診斷，但絕不覆蓋保存錯誤。

### B-4. Google Maps Transit 外部入口與既有畫面保護

- **沿用目前既有 UI 與連外入口，不新增按鈕、連結、顯示區塊或另一套操作方式，也不任意調整入口位置及呈現方式。** 本項以保護現有使用流程為原則；只有檢查證實現有功能有缺陷，且修正是完成本項驗收所必要時，才可在授權範圍內做最小修改。
- 使用者在大眾運輸規劃失敗時，當下畫面目前已有可連外至 Google Maps 的入口，且可正確顯示規劃路徑。**這項既有行為必須完整保留，不得因本次保存容錯修改而移除、停用、攔截、改變連結內容或改變顯示方式。**
- 既有路線外連入口使用 Transit mode 與正確起訖點開啟 Google Maps。外連入口是否可用，不得依賴 estimate 是否存在、是否過期或 Provider 是否回應；即使 estimate 為 unavailable、尚未查詢或已失效，仍須可啟動。
- 驗收必須檢查實際產生的 URL 具有 `api=1`、`travelmode=transit` 及正確 origin／destination（若有 Place ID，應保留）；不能只驗按鈕可點。
- 使用者在規劃失敗畫面選擇儲存並返回行程卡片畫面後，**相鄰兩張卡片中間的既有交通連結，必須保留使用者原先設定的 Transit 交通方式及正確起訖點**；點擊後仍須開啟 Google Maps 的正確大眾運輸規劃路徑，不得因 estimate unavailable 而消失、改成其他交通方式、使用錯誤起訖點或失去連外能力。
- 不要求 Google Maps 與 PWA 的時間或路線結果相同；Google Maps 自行計算其詳細路線與班次。
- 若因起點／終點資料本身缺失而無法組 URL，應提示資料不足；不可把這種情況誤判成 route estimate failure。

### B-5. 驗收條件（全部必須 PASS）

1. **成功路線：** 合法且包含可用 Transit leg 的 Google response，產生有效 estimate，UI 顯示正常時間，並可正常保存／reload／跨裝置讀回。
2. **無路線形狀：** 分別測試 omitted routes、`routes:null`、`routes:[]`、無符合 Transit leg；全部分類為 no_route 或 no_transit_segment，不產生假 estimate。
3. **不完整／畸形回應：** route 物件缺必要欄位、transitDetails 缺失、duration 格式錯誤、0／負值、型別錯誤；分類 invalid_route，不以部分欄位成功保存。
4. **上游錯誤：** 覆蓋 Provider 4xx、5xx、auth／quota、timeout、network、JSON parse error；每一個都進入對應分類，不得全部映射同一個 no-route。
5. **時區錯誤：** timezone 查詢失敗時只降級 estimate；不得阻斷行程本體保存。
6. **保存錯誤隔離：** 對本機保存、Pending 寫入、雲端 RPC／DB、Lease、CAS、auth／permission、integrity failure 注入失敗；每一種都不得顯示保存成功，既有卡片／輸入不能遺失。
7. **卡片操作矩陣：** 新增、編輯、刪除、複製、排序、變更起點／終點、切換 Transit／Drive／Walk，分別在 Transit estimate success 與 unavailable 情況操作。Unavailable 時只有受影響路段的 estimate 被清除；保留使用者模式偏好及所有非路線欄位。
8. **相鄰路段／舊值：** 地點或順序改變後，兩側受影響 estimate 必須失效；估算失敗、reload、Pending rebase、Cloud merge、跨裝置 hydration 後不得復活舊起訖點／舊 mode estimate。
9. **保存結果語意：** Local save、Pending queued、Cloud committed 必須沿用既有分階段狀態。只完成本地／Pending 階段時不可宣稱 Cloud 已保存；雲端確認後才可呈現既有 Cloud saved 狀態。
10. **外部入口：** estimate success／unavailable／expired／not queried 四種狀態下，Google Maps Transit URL 都可正確產生並開啟，並核對起訖點及 travelmode。
11. **既有正常功能完整回歸（強制門檻）：** 除 Drive／Walk 的錯誤語意、估算結果、UI 與保存行為必須維持正常外，還須驗證行程新增、編輯、刪除、複製、排序、保存及同步，以及既有 Google Maps Drive／Walk 外部規劃入口均未受影響。須在本次修改涉及的成功及 Transit unavailable 情境下執行適當回歸；任何既有功能失敗均為阻斷性 FAIL，不得以 Transit 新功能通過抵銷。
12. **資料與操作隔離：** Transit estimate 失敗只能清除受影響路段的失效估算，必須保留 `travelModeToNext=transit`、其他路段與卡片欄位、行程內容及使用者輸入；不得造成整份行程被清空、覆寫、回退或保存失敗。
13. **診斷可追溯：** 每次 estimate 操作可辨識 outcome category、correlation、Provider 是否實際呼叫及保存交易是否成功；不得將 Estimate unavailable 記為 itinerary save success，也不得把 itinerary save failure 記為 provider failure。
14. **規劃失敗當下畫面保護：** 在 Provider 無法回傳可用 Transit 結果時，確認目前規劃畫面既有的 Google Maps 外連入口仍存在、顯示方式及操作方式不變，並能以 Transit mode、正確起點及終點開啟正確規劃路徑。此項是既有功能保護，不得以新增入口或改版 UI 取代。
15. **失敗後儲存及卡片連結：** 在 Transit estimate unavailable 的情境下執行儲存並返回行程卡片畫面；確認行程本體依既有保存流程成功，兩張相鄰卡片中間的既有交通連結仍保留使用者設定的 Transit 模式及正確起訖點，點擊後可正確開啟 Google Maps Transit 規劃路徑。另須確認 reload／重新進入後設定仍一致；保存或同步本身若失敗，仍依原有錯誤處理，不得顯示成功。
16. **日本服務限制分類：** 以 `Asia/Tokyo` 起點執行 Transit estimate，確認 Edge 回傳 `service_region_restricted`、不呼叫 Routes Provider、不消耗 Provider query slot，且交通模式偏好、行程保存及 Google Maps 外連維持正常；以 `Asia/Taipei` 起點確認不套用日本限制，仍執行既有 Provider 流程。

### B-6. 完成判定

- 所有 B-5 驗收條件全數 PASS，才可宣告 B 的程式實作完成。
- 單純 Provider `no_route` 不代表 B 失敗；B 的核心是資料真實性及行程保存不中斷。
- 任何行程本體保存失敗、舊 estimate 復活、模式偏好被意外清除、Google Maps 外部入口因 estimate 缺失而失效，均為阻斷性 FAIL。
- B-5 第 11 項既有正常功能回歸、第 12 項資料與操作隔離、第 14 項規劃失敗當下畫面保護或第 15 項失敗後儲存及卡片連結，任一未通過，均為阻斷性 FAIL；不得宣告 B 方案完成。
- 自動化測試 PASS 不取代必要的 PWA 實際操作驗收；未驗的項目必須明確標記未驗證。
- 本 Accepted decision 原始紀錄不含程式變更授權；本次程式實作、測試、部署與 V3.11.24 發布均依 Product Owner 後續明確授權完成。

**V3.11.24 發布後確認（2026-12-06）**
- `travel-route` 已正式部署為 ACTIVE v28；CORS OPTIONS HTTP 200，合法 `routeEstimate` 未登入 POST 回 403。`weather-forecast` 維持 ACTIVE v23，未重部署。
- GitHub Pages workflow #133 SUCCESS；公開 metadata 3.11.24，首頁、metadata、Service Worker 及 dist 66 個檔案全部 HTTP 200。
- 程式 source commit `84f7c12`、annotated tag `v3.11.24` 已推送；Pages artifact commit `a00ce3c34158b0ce598a0b10ed84802181e6ab8e`。
- Android standalone PWA 實際操作及跨裝置雲端同步驗收仍未完成；M-02 維持 IN PROGRESS，未宣告 B-5／B-6 Exit PASS。

### 方案 B 實作與 TDD 記錄（2026-12-06）

**本輪實作內容**
- Transit estimate unavailable 時，仍可儲存使用者選擇的 Transit 模式；只清除該路段不再有效的估算，不寫入虛構時間，也不沿用其他交通模式的舊估算。Drive／Walk 仍維持原本必須有有效估算才能透過此面板儲存的條件。
- 新增、刪除、複製、排序及重新估算流程遇到 Transit estimate failure 時，保留相應交通方式偏好；行程本體未完成本機保存時，不清空表單／面板或誤報成功。
- Google Routes 回應分類補強：省略／null／空 routes 為 `no_route`；沒有實際 Transit segment 為 `no_transit_segment`；HTTP 400、401／403／429、5xx、其他 4xx、timeout、network 及 parse error 各自保留分類。只有 `no_route`／`no_transit_segment` 才執行日間 fallback，避免 Provider 權限／配額或服務故障造成不必要的第二次 API 呼叫。
- Google Maps 既有入口及畫面不變；只將原 URL 組裝抽成可測試函式，確認 Drive／Walk／Transit 的 travel mode、起訖文字及 Place ID 正確。
- 未新增 UI、資料表、欄位或資料庫 migration；未變更 Secrets、API 配額、正式環境或部署。

**TDD 與本機驗證結果**
- 先新增回歸測試確認原本 Transit estimate unavailable 無法保存交通方式，及外連 URL 無法直接單元測試；確認 RED 後完成最小修改，相關測試轉為 GREEN。
- `npm run test:route-edge-diagnostics`：**19 passed／0 failed**（Route diagnostics 11 項、Route time 8 項）。
- `npm run verify:itinerary-travel`、`npm run verify:itinerary-order`、`npm run verify:travel-route`、`npm run verify:temporary-route-diagnostics`：PASS。
- `npm run test:route-estimate-reservation`、`npm run test:p0-pending-autosync-idempotency`、`npm run test:trip-workspace-recovery-lifecycle`：PASS。
- `npm run lint`、Deno `check`、前端及 Node TypeScript `tsc --noEmit`、production build script、`npm run postbuild`、`git diff --check`：PASS。
- 完整 `npm run build` 初次執行曾因本機 `node_modules` 未安裝既有開發依賴 `fake-indexeddb` 而中止；該套件原已列於 `package.json`／`package-lock.json`，依 Lockfile 執行 `npm ci --include=dev --ignore-scripts` 後完成安裝，`npm run test:weather-request-diagnostics` 通過，完整 `npm run build` 與 `npm run postbuild` 亦通過。未新增／變更套件版本或依賴宣告。另 `test:adr001-cloud-save-service` 的舊斷言原要求已不符合現行架構的直接保存路徑，已改為驗證目前的版本復原／CAS 與非行程欄位專用保存流程；該測試通過。

**尚未完成的驗收**
- 尚未在 Android standalone PWA 實際操作規劃失敗、儲存、返回卡片、點擊卡片間交通連結及 reload；也尚未完成跨裝置雲端同步的實機驗收。這些項目不得以自動化測試代替。
- 本輪程式修改目前只在本機工作樹，尚未 commit／push；未部署 Edge Function、未發布前端。B-6 尚不能宣告完成，M-02 維持 IN PROGRESS。

## 3. 已實測案例與結果

### 3.1 固定測試案例

| 欄位 | 測試值 |
|---|---|
| 起點 | 松山大和魯內酒店 |
| 起點 WGS84 | `33.8415157,132.7715136` |
| 終點 | 松山駅（松山站） |
| 終點 WGS84 | `33.8396814,132.7508984` |
| 出發時間 | `2027-02-13T08:30:00`（日本當地時間，JST） |
| API | RapidAPI `GET route_transit` |
| 時間資料 | Marketplace 預設平均所需時間；未取得真實時刻表 |
| 請求結果 | HTTP 200；`items` 共 5 筆 |

### 3.2 候選路線摘要

| 路線 | 抵達時間 | 總時間 | 步行距離 | 票價欄位 |
|---|---:|---:|---:|---:|
| 1 | 08:53 | 23 分 | 574 m | 單程 ¥250／IC ¥230 |
| 2 | 08:55 | 25 分 | 566 m | 單程 ¥250／IC ¥230 |
| 3 | 09:00 | 30 分 | 1,475 m | 單程 ¥250／IC ¥230 |
| 4 | 09:00 | 30 分 | 1,475 m | 單程 ¥250／IC ¥230 |
| 5 | 09:01 | 31 分 | 2,381 m | 純步行，回傳 fare 為 null |

路線 1 的路段摘要：
- 08:30–08:33：步行 167 m。
- 08:36–08:46：`local_train` 乘車 10 分鐘，約 1,900 m。
- 08:46–08:53：步行 407 m。

**產品解讀：** `train_data=average` 回傳的是平均所需時間模型，適合本專案用來比較路線與大致交通時間。畫面及資料不得把它描述成已查證的特定列車班次或保證可搭乘的發車時刻；實際搭乘班次由使用者另以 Google Maps 或其他方式確認。

### 3.3 Google Routes API 對照

M-02 已記錄同一松山路線在 Google Routes API Transit 的兩次 Provider attempt 均 HTTP 200／`no_route`，當時 Edge 最終回 502。NAVITIME 同類座標及參考時刻能取得路線，表示 NAVITIME 是具實際可行性的替代資料來源候選。

此對照不能直接推論兩家供應商資料完全等價：兩者資料合作夥伴、時刻表模式、路線排序及步行／轉乘規則可能不同；本次 NAVITIME 是平均時間模型，而 Google 查詢依原 M-02 的 request 條件執行。後續比較應保留兩家資料來源及時間模型標記。

### 3.4 固定巴士路線涵蓋測試基準：大和魯內酒店 → emifull MASAKI

此案例由使用者指定為後續驗證 NAVITIME 一般巴士路線涵蓋的標準案例。使用者回報 Funliday 對同一起訖點會優先顯示巴士路線；Funliday 是否使用 NAVITIME、是否另有資料授權或自有資料來源，尚無證據，不作任何推定。

| 欄位 | 固定測試值 |
|---|---|
| 起點 | Daiwa Roynet Hotel Matsuyama（松山大和魯內酒店） |
| 起點 WGS84 | `33.8415157,132.7715136` |
| 起點地址 | 2-6-5 Ichibancho, Matsuyama, Ehime 790-0001, Japan |
| 終點 | emifull MASAKI（エミフルMASAKI） |
| 終點 WGS84 | `33.789716,132.716075` |
| 終點地址 | 850 Tsutsui, Masaki, Iyo District, Ehime 791-3120, Japan |
| 標準出發時間 | `2027-02-13T08:30:00`（JST；先沿用既有固定測試時間，若要與 Funliday 做嚴格逐項比較，須再使用 Funliday 相同日期、時間及出發／抵達設定） |
| API | RapidAPI `GET route_transit` |
| 資料模式 | Marketplace 預設 `train_data=average`、`bus_data=none` |

**RapidAPI Basic 實測（2026-12-05）：**
- 預設請求：HTTP 200、5 筆候選；交通路段類型只有 `local_train`、`ultraexpress_train`、`walk`，沒有 `local_bus`、`highway_bus` 或 `shuttle_bus`。
- 排除 `local_train`：HTTP 200、1 筆步行候選，沒有巴士路段。
- 排除全部列車類型：HTTP 200、1 筆步行候選，沒有巴士路段。
- 因此本案例在目前 Marketplace 方案下，**一般巴士路線未取得（FAIL_BUS_COVERAGE）**；不是 API HTTP 錯誤，也不能據此推論 Funliday 使用相同供應商或相同資料授權。

**驗收標準：** 此案例至少須回傳一條包含 `local_bus` 的可解析路線，並具備上下車站／路線名稱及合理的總時間，才算一般巴士路線 PASS。只回傳鐵路、機場接駁 `shuttle_bus`、步行，或僅 HTTP 200，均不算通過。比較 Funliday 時必須固定起終點、出發日期時間及路線偏好；未取得 Funliday 同條件結果前，不對路線時間或排序做等價判定。

## 4. 官方規格確認與限制

依 NAVITIME API 2.0 `route_transit` 官方文件：

1. `/route_transit` 是 Total Navi 路線搜尋，結合鐵路（含航空路線）及步行，可指定起點、終點及經由點。
2. `start`、`goal` 必填；可用地點 JSON、NAVITIME node ID 或 `lat,lon` 座標字串。
3. `start_time`、`goal_time`、`first_operation`、`last_operation` 四者必須且只能指定一項。Marketplace 不支援 `first_operation`／`last_operation`。
4. `train_data` 可使用 `average` 或 `timetable`（依合約／方案提供能力）。本專案不把平均時間列為硬性條件；API 回傳多筆候選時，以每筆可解析的總耗時選出最短者。若只有平均資料，就使用該模式結果；若可提供依指定出發時間的班表路線，亦可使用。
5. `bus_data` 預設 `none`；Marketplace 不提供 `local_bus`／`highway_bus` 時刻表資料。本專案不要求真實班次，但仍需確認目前方案是否能提供需要的巴士路線及大致時間；若不支援，記錄為交通方式覆蓋限制。
6. `lang=zh-TW` 雖列在語言選項內，但多語系為選配功能，且 Marketplace 不可使用該參數。因此不得假定 RapidAPI Basic 回傳中文站名／路線名。
7. `limit` 預設 5、範圍 1–10；`term` 預設 1440 分鐘，最大 2880 分鐘。
8. `order` 可選 `time_optimized`、`total_distance`、`walk_distance`、`fare`、`time`、`transit` 等排序策略。
9. `unuse` 可排除指定交通方式；例如 `ultraexpress_train` 表示排除特急、`superexpress_train` 表示排除新幹線。未指定時不應自行推定所有交通類型一定適用於 Marketplace。
10. 路線形狀可透過 `shape=true` 要求，但需額外驗證 RapidAPI 套件是否允許及是否計入額度。

**官方來源：** https://api-sdk.navitime.co.jp/api/specs/api_guide/route_transit.html

## 5. 大眾運輸工具產品使用情境與區域供應策略（2026-12-05 使用者定義）

本節記錄 Product Owner 明確定義的產品使用情境及供應策略，作為後續 M-02 供應商評估與設計依據；僅此需求定義不授權程式、API、資料庫、Secrets、部署或付費服務變更。

### 5.1 使用情境

1. **初期行程規劃（方案 A 歷史行為）：** 當兩個行程地點之間可能使用大眾運輸時，原規劃呼叫 NAVITIME 取得多筆候選並選出最短總耗時；此規劃已由 §2 方案 B 取代，僅供歷史參考。
2. **調整行程時間：** 以目前有效的路段估算時間協助使用者調整前一站離開時間及下一站到達時間；若 Transit estimate unavailable，不得以估算值調整時間，應保留使用者既有時間並提供非阻斷提示。
3. **PWA 與詳細規劃分工：** PWA 對有效 Transit 結果依方案 B 呈現估算時間；詳細路線、重新規劃、班次、轉乘、地圖或導航仍由既有 Google Maps 外部入口自行計算與呈現，且該入口不依賴內部 estimate 是否存在。

### 5.2 地區與交通方式供應策略

- **開車及步行：** 維持使用 Google API。
- **大眾運輸—日本（歷史決策，Superseded）：** 原先核准以 NAVITIME Route(totalnavi) 提供候選規劃並選擇最短總耗時；此方案已於 2026-12-06 由方案 B 取代。NAVITIME 的巴士覆蓋、授權、快取與費用證據保留於本文件 §11，僅供歷史追溯；現行規劃以本文件 §2 方案 B 為準。
- **大眾運輸—日本（現行）：** 依 §2 方案 B 使用既有 Google Routes API；估算失敗不阻斷行程本體保存。
- **大眾運輸—日本以外地區：** 目前維持 Google API。
- **未來擴充：** 日後若發現其他地區 Google API 不提供所需大眾運輸服務，再逐步評估並增加適用的地區／供應商 API；不預先建立未經需求證實的全球多供應商架構。

### 5.3 方案 A：NAVITIME 時間選用與 Google Maps 詳細規劃入口（Superseded，2026-12-06；僅保留歷史）

1. PWA 以行程卡片起點、終點及指定出發時間呼叫 NAVITIME `/route_transit`，取得候選規劃結果。
2. 從可解析且具有效總耗時的候選中，以總耗時由短至長排序，選出最短的一筆；PWA 僅使用該筆總耗時更新行程交通時間。不得把 API 回傳的第一筆當成最短，除非已確認排序參數與排序保證。
3. 如 API 回傳的候選只有步行、沒有公共交通路段，不能將其當成大眾運輸時間；應回報無可用公共交通結果，不可用純步行候選冒充 Transit。
4. PWA 不呈現 NAVITIME 的路線明細、轉乘站、票價、路線圖形或導航 UI；不需特別加註「可能與實際班次不同」的警語。此項為方案 A 歷史要求，不再約束現行方案 B。
5. 方案 A 時期的詳細路線檢視、地圖、重新規劃與導航沿用 Google Maps；現行外部入口依 §2 方案 B 驗收，且不依賴內部 estimate 是否存在。
6. 方案 A 原先不要求更動 Google Maps 內部規劃／排序／UI，也不新增 PWA 路線選擇 UI；現行實作只按方案 B 的必要驗收調整，不擴大重構。

### 5.4 方案 A 歷史待確認事項（Superseded，不再作為現行待辦）

以下項目原屬 NAVITIME 方案 A 的供應商與授權評估，保留以供追溯，不再阻塞現行日本 Transit 工作：一般路線巴士（`local_bus`）覆蓋、平均時間／時刻表模式、非商業用途授權、費用與額度、快取／保存條款、服務持續性，以及 NAVITIME 與 Google Maps 結果並存方式。

現行產品／工程規格依本文件 §2 方案 B；不得將本節歷史問題視為仍須完成的 NAVITIME 導入工作。

## 6. API 測試作業標準（SOP；僅供方案 A 歷史追溯，不再執行）

### 6.1 憑證與環境

1. 僅使用 RapidAPI 免費 Basic 方案執行初期評估；測試前先核對控制台當前方案、剩餘月額度及端點訂閱狀態。
2. API Key 僅保存在本機 `D:\Project\Travel-Companion\.env.local`，名稱為 `NAVITIME_RAPIDAPI_KEY`。
3. `.env.local` 必須維持 Git ignore；禁止把 Key 放入程式碼、文件、命令列參數、終端輸出、截圖、診斷 JSON、Git 或聊天內容。
4. 發出請求時使用 HTTP headers：`x-rapidapi-key` 與 `x-rapidapi-host: navitime-route-totalnavi.p.rapidapi.com`。
5. 僅在本機測試程序讀取 Key；輸出只記錄 Key 是否存在及 HTTP 狀態，禁止記錄 Key 本身或可逆表示。
6. 不得因 API Key 存在就自動寫入 Supabase Secrets；正式環境 Secret 設定須另行授權。

### 6.2 標準請求

本 SOP 的基本請求欄位：

| 參數 | 值／規則 |
|---|---|
| `start` | WGS84 `latitude,longitude`，順序固定為緯度、經度 |
| `goal` | WGS84 `latitude,longitude`，順序固定為緯度、經度 |
| `start_time` | `YYYY-MM-DDTHH:mm:ss`，採路線所在地當地時間，不附 UTC `Z`，不可把 JST wall-clock 誤當 UTC |
| `datum` | `wgs84` |
| `limit` | 先採預設 5；有比較需求才改為 1–10 |
| `term` | 先採預設 1440；只有明確測試需求才修改，最大 2880 |
| `train_data` | 初期不傳，使用 Marketplace 預設 `average`；記錄此資料模式 |
| `bus_data` | 初期不傳，預設 `none`；§3.4 固定案例已測但未取得 `local_bus`，目前判定 FAIL_BUS_COVERAGE |
| `lang` | 初期不傳；RapidAPI Marketplace 不支援多語系選配參數 |

端點：`https://navitime-route-totalnavi.p.rapidapi.com/route_transit`

**時間規則：** 使用者行程的出發時間為日本當地 wall-clock 時間。發出 API request 前須保留該時區語意；不可直接將 `08:30 JST` 轉成 `08:30Z`。本 SOP 固定案例 `2027-02-13T08:30:00`。

### 6.3 執行步驟

1. 確認目前主機、Project 與工作目錄為 `D:\Project\Travel-Companion`。
2. 讀取 `.env.local`，確認 `NAVITIME_RAPIDAPI_KEY` 存在且非空；不可輸出值。
3. 核對 RapidAPI BASIC 訂閱有效、Host 名稱及本月剩餘額度。
4. 依序測試既有松山酒店 → 松山駅控制案例，以及 §3.4 大和魯內酒店 → emifull MASAKI 固定巴士涵蓋案例；呼叫 `GET /route_transit` 時只使用已核對參數。巴士案例先測 Marketplace 預設，再視需要以 `unuse` 排除列車，確認是否存在巴士候選；`start_time`／`goal_time` 四選一規則必須遵守。
5. 記錄 HTTP status、回傳 `items` 筆數、各路線摘要及必要路段欄位；不可把整份 raw response 長期保存，除非另有資料治理核准。
6. 一般 Transit 控制案例檢查是否至少有一筆含公共交通路段（例如 `local_train`）；巴士涵蓋案例則必須至少有一筆含 `local_bus`。兩者均須確認 `sections` 的路段類型、起訖站／地點、時間、距離與路線名稱可正確解析。只有 HTTP 200 或回傳鐵路／步行，不算巴士測試通過。
7. 將 `summary.move.from_time`、`to_time`、`time`、`transit_count`、`walk_distance`、`reference_fare` 等摘要欄位與實際 sections 交叉核對。
8. 若 response 含 `fare=null`，不可自行推測票價；若 `items` 為空，分類為無路線結果，不可當 HTTP 錯誤。
9. 完成後重新檢查 API 額度及本機 Git 狀態，確認沒有把 `.env.local` 或任何 Key 加入 Git 變更。

### 6.4 結果分類

| 類別 | 判定 | 後續處置 |
|---|---|---|
| PASS_ROUTE | HTTP 200 且 `items` 至少一筆，並含可解析的公共交通路段 | 記錄摘要，進入資料品質／功能限制評估 |
| PASS_WALK_ONLY | HTTP 200 且只有步行路線 | 不是公共交通成功，標記未滿足 Transit 測試 |
| FAIL_BUS_COVERAGE | 固定巴士案例 HTTP 200，但候選路線均無 `local_bus`；排除列車後仍只有步行 | 記錄為目前方案未滿足一般路線巴士需求；不得誤判為 API 故障或 Funliday 授權證據 |
| NO_ROUTE | HTTP 200、`items` 空或沒有可用路線 | 記錄查詢條件及資料模式；不重複盲目重試 |
| AUTH_OR_PLAN_ERROR | HTTP 401／403 或供應商訊息指出 Key／訂閱／方案限制 | 核對 Key、訂閱狀態及 Host；不得把此類結果當路線資料問題 |
| RATE_LIMIT | HTTP 429 或額度／頻率限制 | 停止重試，核對免費額度與重置時間 |
| PARAMETER_ERROR | HTTP 400 | 先讀取官方參數表及錯誤本文，逐項核對必填欄位與型別；不堆疊猜測參數 |
| PROVIDER_ERROR | HTTP 5xx、network error 或 timeout | 保存非敏感錯誤摘要，有限次重試；不得連續呼叫消耗額度 |
| PARSE_ERROR | HTTP 200 但回應結構不符合預期 | 不視為無路線；保留必要的去識別化欄位形狀供分析 |

### 6.5 測試記錄最低欄位

- 測試日期及環境（local／RapidAPI Marketplace）。
- 方案名稱及當時配額狀態（不記錄 Key）。
- 起終點的測試案例代號；對外文件避免不必要保存完整個人行程資訊。
- 出發時間及時區。
- `train_data`／`bus_data` 模式。
- HTTP status、items count、公共交通段數、步行段數。
- 路線總時間、抵達時間、步行距離、轉乘次數、票價欄位是否存在。
- PASS／FAIL／BLOCKED 分類與具體原因。
- 仍未覆蓋的能力（巴士路線涵蓋、多語系、shape、導航）。

## 7. 方案 A（NAVITIME）歷史風險與待確認事項（Superseded；不再執行）

1. **估算適用性：** RapidAPI Basic 目前測試的是平均所需時間模式，符合本專案提供路線選項及大致交通時間的用途。結果不是實際班次，不應作為搭乘保證；使用者會在實際搭乘前另行查證班次。
2. **巴士路線涵蓋：** 已新增大和魯內酒店 → emifull MASAKI 固定基準。RapidAPI Basic 預設與排除列車測試均未回傳 `local_bus`；目前判定 FAIL_BUS_COVERAGE。NAVITIME 官方規格將 `local_bus`／`highway_bus` 列為額外契約且 Marketplace 不可用；`shuttle_bus` 是不同交通類型，不能代替一般路線巴士。使用者回報 Funliday 對同一起訖點優先顯示巴士，但其供應商、資料授權及查詢時間條件未知，尚不能作為 NAVITIME 可用或另簽契約的證據。
3. **語言：** Marketplace 不可用 `lang=zh-TW` 多語系選項；需確認站名／路線名是否預設日文、前端是否需要自行翻譯，以及翻譯資料是否符合條款。
4. **非商業使用授權：** 專案不規劃商業化或廣告；仍須確認 RapidAPI／NAVITIME 是否允許非商業產品使用，以及快取、儲存、展示、流量及資料更新限制。
5. **成本與額度：** 記錄當前免費方案頁面顯示每月 500 次等資訊，但以帳戶控制台與供應商當前條款為準；不可假定未來價格固定。
6. **路線品質：** 已新增一組一般巴士固定案例，但目前 Basic 未通過；仍未覆蓋跨城市、其他巴士路線、渡輪、無障礙、末班車、節假日、長步行及路線形狀。
7. **外部導航：** NAVITIME 路線結果尚未驗證能否以外部 Google Maps URL 重建同一公共交通路線；導航入口不應假稱會保留 NAVITIME 班次／轉乘細節。
8. **資料新鮮度：** 平均時間與票價可能因營運／費率更新而改變；應確認更新週期、資料免責聲明及快取允許期限。
9. **架構：** 目前沒有決定建立多供應商抽象層、路線 fallback 或跨國 provider routing；須待驗收與產品成本確認後另行設計。

## 8. 方案 A（NAVITIME）原導入前驗收門檻（歷史，Superseded；不再執行）

以下檢核項目均屬方案 A 的供應商導入前門檻，只保留歷史紀錄，不再作為現行 M-02 的工作或阻塞：

- [ ] NAVITIME／RapidAPI 條款已確認允許本專案非商業、無廣告的產品使用，並釐清快取、儲存、展示及流量限制。
- [ ] 免費額度、超額費率（如有）、併發／速率限制及必要營運成本已確認；不以商業化收入或廣告收入作為成本模型前提。
- [x] **停止執行（2026-12-06）：** 本項屬方案 A（NAVITIME）導入前門檻。因方案 A 已 Superseded，不再作為現行 M-02 待辦；原供應商測試與授權證據保留供歷史追溯。
- [ ] 繁體中文站名／路線名稱呈現方案已確認。
- [ ] 至少涵蓋松山短程、松山跨區、跨城市、鐵路＋巴士、無路線及多轉乘案例的資料品質測試完成。
- [ ] Google Maps 導航 URL 行為已獨立驗證，不假定可重現 NAVITIME 結果。
- [ ] API 回應欄位、錯誤分類、快取規則、資料保存限制及隱私風險已完成評估。
- [x] **歷史決策已被取代（2026-12-06）：** 原 Product Owner 曾核准 NAVITIME 日本時間規劃與 Google Maps 詳細路線分工；同日後續決策已由方案 B 正式取代，原核准內容僅保留歷史證據。

以上供應商 API／合約與技術驗收門檻均屬方案 A Superseded 前的歷史資料，不再構成現行決策或導入待辦。現行日本大眾運輸產品方向、保存邊界及實作驗收依本文件 §2 方案 B Accepted 規格。

## 9. 參考來源

- NAVITIME API 2.0 `/route_transit` 官方規格： https://api-sdk.navitime.co.jp/api/specs/api_guide/route_transit.html
- NAVITIME Route(totalnavi) RapidAPI Marketplace： https://rapidapi.com/navitimejapan/api/navitime-route-totalnavi
- RapidAPI 訂閱與用量條款：以 RapidAPI 帳戶控制台當前顯示及當時服務條款為準。

## 10. 變更紀錄

- 2026-12-05：建立初版 RapidAPI 評估／SOP，記錄松山鐵路案例成功及大和魯內酒店 → emifull MASAKI 一般巴士案例 FAIL_BUS_COVERAGE。當時尚未有產品決策；後續先於 2026-12-06 接受方案 A，再於同日由方案 B 取代。現行決策見本文件 §2，§11 僅保留方案 A 歷史。

## 11. 方案 A（NAVITIME）原 Accepted 決策與供應商證據（Superseded，2026-12-06；僅供歷史追溯）

### 11.1 方案 A 原核准決策（歷史 Accepted；現 Superseded）

- 日本大眾運輸時間由 NAVITIME Route(totalnavi) 規劃。PWA 傳入行程卡片起點、終點與指定出發時間，取得多筆候選結果。
- 以各候選可解析的總耗時為依據，選出最短一筆；PWA 只顯示並使用該筆總交通時間。不得假設 API 第一筆必然最短，除非已確認 API 的排序條件及保證。
- 不具公共運輸路段的純步行候選不得視為大眾運輸結果；沒有可用公共運輸候選時，回報無可用 Transit 結果。
- 平均時間不是硬性要求。能依指定出發時間提供班表規劃就可以採用；只有供應商方案只提供平均估算時，才使用平均時間模式。
- PWA 不展示 NAVITIME 詳細路線、轉乘站、票價、路線圖形或導航 UI，也不需另加估算與實際班次差異的特別警語。
- 詳細路線檢視、路線 UI、地圖、重新規劃、路線排序、班次及導航，一律保留既有 Google Maps 外部快捷入口，由 Google Maps 自行計算及呈現。Google Maps 無須重現 NAVITIME 所選候選，也不要求時間一致。
- 本決策核准產品行為與日本資料來源方向；不等於核准簽約、付費、API Key／Supabase Secrets 設定、程式／DB 修改、部署或發布。

### 11.2 方案 A 一般巴士資料能力：歷史規格審查

**官方規格查證結果：RapidAPI Marketplace 目前不提供一般路線巴士 `local_bus`／`highway_bus` 資料選配；若使用直接合約，需另向 NAVITIME 確認巴士資料來源、涵蓋及可提供的時間規劃模式。此限制與本專案不限定平均時間模式的產品決策分開處理。**

- `/route_transit` 的 `train_data` 支援 `average`（平均時間）及 `timetable`；`bus_data` 則只有 `none`（不使用巴士時刻表資料）及 `timetable`（使用巴士時刻表資料），沒有 `average` 選項。
- `local_bus`／`highway_bus` 僅在巴士資料選配啟用時輸出；NAVITIME 文件將其列為額外合約，API Marketplace 不提供。`shuttle_bus` 是機場／長途接駁類型，不得替代一般路線巴士。
- NAVITIME 平均時間說明所述平均候車時間及平均乘車／轉乘時間，明確描述的是鐵路等平均時間模型；目前不能延伸推定一般巴士也有同等的平均時間模型。
- 因此 RapidAPI Basic 固定巴士案例 `FAIL_BUS_COVERAGE` 與官方規格相符。即使直接合約可取得巴士資料，仍須向 NAVITIME 確認：巴士資料選配是否必須依真實時刻表運作、是否能提供不依賴特定班次的平均估算總時間，以及沒有時刻表查詢需求時是否仍須購買該選配。
- 本項目前判定：**BLOCKED／未通過**。不可用 HTTP 200、鐵路＋步行結果或純步行結果宣稱一般巴士能力通過。

### 11.3 方案 A 授權、快取、展示與成本：歷史條款審查

**RapidAPI Marketplace：**
- NAVITIME RapidAPI 使用條款第 5 條第 5 項明文禁止將透過服務取得的資料保存於 cache 等形式；未見可供本專案現有 30 日 `route_estimate_cache` 使用的通用快取授權。
- 同條第 1 項限制未經 NAVITIME 事前書面同意，不得以規約以外的方式使用或讓第三方使用；第 3 項要求不得移除著作權、商標及其他權利標示。條款未提供足以直接確認本產品可將估算值長期儲存並展示給使用者的明確授權。
- RapidAPI Route(totalnavi) 公開頁目前顯示 Basic 免費 500 requests／月、50 requests／分鐘；Pro 為 USD 200／月、5,000 requests／月、100 requests／分鐘；Ultra 為 USD 300／月、10,000 requests／月、150 requests／分鐘，另有頁面列出的頻寬費。超額與方案條件應以結帳／帳戶頁當下顯示為準。惟即使付費，現有公開 Marketplace 仍不提供 `local_bus`／`highway_bus` 巴士資料選配，也不能解決快取禁止問題。

**NAVITIME 直接合約（方案 A 歷史評估）：**
- 直接合約條款第 3 條明定，服務功能、使用期間、使用範圍、可保存資料及用途、使用費用均由個別申請書約定；第 5 條第 5 項原則上禁止快取，除非申請書已明確約定允許保存的資料及用途，或取得 NAVITIME 事前書面同意。
- 直接合約提供 90 日試用供評估，但試用本身不等於正式產品授權。費用依合約及申請書，公開文件未提供可直接套用本專案的固定報價；官方另列初期導入費用及月費／超額計費可能性。
- 直接合約曾是方案 A 唯一值得向供應商正式詢問的候選管道；原評估要求在申請書／書面回覆中明確納入：Travel-Companion PWA 的非商業、無廣告使用；伺服器端取得估算結果；僅保存估算總分鐘數及必要來源／有效期限欄位；跨使用者或跨裝置讀取既有行程估算；在 PWA 畫面展示估算總時間；快取期限與失效／刪除規則；NAVITIME 歸屬／標示要求；一般巴士資料選配及其平均估算能力；月費、導入費、額度、超額費與速率限制。
- 在 NAVITIME 書面確認上述使用方式前，不得把現有資料庫快取設計視為已獲授權，也不得以「只展示總時間、不展示路線」推定已符合條款。

### 11.4 方案 A 原導入門檻結果（歷史評估，已停止）

以下狀態是方案 A 被 Superseded 前的供應商評估紀錄；只保留歷史依據，不構成現行方案 B 的工作、阻塞或驗收條件。

| 導入門檻 | 原方案 A 評估結果 | 歷史原因 |
|---|---|---|
| 一般巴士路線資料 | **BLOCKED／待直接合約確認** | RapidAPI Marketplace 不提供 `local_bus`／`highway_bus`；直接合約的業者／地區覆蓋及時間規劃模式尚待書面確認 |
| 非商業 PWA 使用及估算值展示 | **未確認** | 直接合約需在申請書約定用途；RapidAPI 條款不足以直接授權本產品展示方式 |
| 估算結果快取／持久化 | **RapidAPI 不符合；直接合約待確認** | RapidAPI 明文禁止快取；直接合約僅在申請書明定保存資料及用途時例外 |
| 費用及額度 | **RapidAPI 公開價可查；直接合約待報價** | Marketplace 價格如上，但無法滿足巴士及快取需求；直接合約費用需詢價 |
| 方案 A 原產品分工（歷史） | **Superseded（2026-12-06）** | NAVITIME 只保留歷史證據；現行分工以 §2 方案 B 為準 |

**方案 A Superseded 前的歷史供應商詢問項（不再執行）：**
1. 巴士：指定一般路線巴士案例能否取得可用的公共運輸候選及總耗時？若必須啟用 bus timetable 選配，其適用巴士業者／區域、回傳的規劃時間模式及資料使用限制為何？
2. 授權與商務：是否允許非商業、無廣告的 Travel-Companion PWA 以伺服器端 API 取得估算總時間、將必要數值快取／持久化至行程資料、供同一行程受邀使用者跨裝置讀取，並於 PWA 顯示？允許的欄位、快取期限、標示方式、月費、導入費、額度、超額費及速率限制為何？

以上為方案 A（NAVITIME）Superseded 前所保留的供應商證據與歷史評估結論，不構成現行導入指示。現行日本 Transit 產品與工程規格改依本文件 §2 方案 B；NAVITIME 不再是本專案現行 Transit 資料來源。

### 11.5 參考來源

- NAVITIME `/route_transit` 官方規格： https://api-sdk.navitime.co.jp/api/specs/api_guide/route_transit.html
- NAVITIME 平均時間模型說明： https://api-sdk.navitime.co.jp/api/specs/tips/averagetime.html
- NAVITIME API 合約方式、費率及選配比較： https://api-sdk.navitime.co.jp/api/specs/description/about_navitime_api.html
- NAVITIME 直接合約條款： https://api-sdk.navitime.co.jp/api/specs/description/ntj_tou.html
- NAVITIME RapidAPI 使用條款： https://api-sdk.navitime.co.jp/api/specs/description/rapid_tou.html
- NAVITIME Route(totalnavi) RapidAPI 方案： https://rapidapi.com/navitimejapan-navitimejapan/api/navitime-route-totalnavi/pricing

### 2026-12-06 決策生命週期紀錄

- 方案 A（NAVITIME）原於 2026-12-06 Accepted；Product Owner 同日明確核准由方案 B 取代，A 狀態改為 Superseded。原始供應商評估、測試輸出、條款及費用證據保留為歷史，不刪除、不再作現行實作依據。
- 方案 B（既有 Google Routes API＋非阻斷式 Transit 規劃）於 2026-12-06 Accepted；現行規格以本文件 §2 的 B 決策及 [M-02 階段紀錄](M-02-map-evidence-gap-and-minimal-proof.md) §「方案 B」為準。
- 本次核准範圍包含 Transit 估算失敗／不可用分類、衍生估算欄位缺省規則、保存／同步失敗邊界與驗收條件；不包含程式／測試修改、DB schema／資料契約、Secrets、部署、發布或 Git commit/push。