# GC-MERGE-01 — Google Cloud 專案合併可行性盤點與遷移評估

- **工作 ID：** GC-MERGE-01
- **狀態：** In Progress（唯讀盤點；尚未形成整合決策）
- **立案日期：** 2026-12-29
- **OpenChatX Goal：** GC-MERGE-01
- **Project A：** `travel-companion-auth`（Project ID：`travel-companion-auth`）
- **Project B：** `Travel Companion Maps Prod`（Project ID：`keen-enigma-483806-i9`）
- **Repository：** Travel-Companion；`D:\Project\Travel-Companion`
- **唯一調查目的：** 判斷兩個 Google Cloud Project 是否有必要整合、可否安全整合、哪個適合作為候選主 Project，以及整合前必須處理的相依性。
- **授權界線：** 僅允許 Google Cloud／Firebase Console 與 repository 的唯讀盤點、官方文件查核及本文件更新。不得修改 Cloud/Firebase 設定、啟用或停用 API、建立／刪除專案或憑證、改動 OAuth/Firebase 使用者資料、Secrets、產品程式、資料庫、MCP 設定或部署；不得進行可能計費的 Google API 呼叫；不得 commit／push。任何真正遷移、刪除及設定變更均須另行核准。**本輪使用者要求釐清欄位與正確操作程序，未授權建立 OAuth Client 或修改 Supabase Provider；所有操作欄位僅作研究紀錄。**
- **紀錄治理：** 每完成一輪盤點、取得新證據、排除假設、發現阻塞或改變下一步，必須立即更新本文件及 `docs/decisions/README.md`。每輪均標示 FACT／INFERENCE／UNVERIFIED；維持固定調查範圍，不因旁支線索擴張。只保留一個明確 Next Move。

## 1. 核心問題與完成條件

回答：
1. 兩個 Project 分別實際承載哪些 Cloud、Maps、OAuth、Firebase、IAM、Billing 資源？
2. Travel-Companion 現行正式版、開發版及部署設定實際依賴哪個 Project／Client ID／API credential？
3. 哪些資源可在同一 Project 共存，哪些需要重新建立、更新應用程式設定或搬移資料？
4. Firebase Authentication 是否真的在任一 Project 啟用；是否存在 Firebase App、Identity Platform、使用者、Provider、OAuth client 等需保留資源？
5. 合併的成本／配額／安全邊界及停機風險為何？
6. 推薦主 Project 與遷移順序；若不可安全合併，說明維持分開的理由。

完成條件：兩邊必要資源及程式依賴有直接證據；各項缺漏明確列出；可以提出可追溯的主 Project 建議與分階段遷移方案。盤點文件完成不等於核准實際遷移。

## 2. 固定調查範圍與排除

**納入：**
- Project metadata、組織／資料夾位置、IAM principals／roles。
- Enabled APIs；API Keys 的名稱、限制及用途（絕不讀出完整金鑰）。
- OAuth consent／Google Auth Platform branding、audience、scopes、OAuth Web Client IDs、authorized origins／redirect URIs。
- Firebase project association、Firebase Apps、Authentication providers、Identity Platform 狀態及可安全取得的使用者數量／設定摘要；不得讀取個人敏感帳號資料。
- Billing account link、已發生費用、近 90 日／可用期間的 Service／SKU 明細。
- Repository 中 OAuth Client ID、Firebase config、Maps／Translation key 的引用位置及環境區分；不得讀取或輸出 Secret 值。
- 對照應用程式正式／預覽部署依賴及現有 AI-01 設計。

**排除：**
- 不調查 Repair-Record-System、Default Gemini Project、My Project 等其他 Cloud Project，除非證據證明它們是上述兩者的必要依賴。
- 不調查 Maps API 功能設計細節、AI 模型選型或產品 UI；這些由 AI-01 管理。
- 不將「Project 名稱」當成服務用途證據。
- 不以建立新 Project、刪除 Project、API 啟用／停用、Key rotation 或 OAuth 設定寫入作為盤點方法。

## 3. 盤點紀錄 — 2026-12-29 第一輪

### 3.1 Project 資源管理清單

**FACT — Google Cloud Resource Manager 畫面：**
- `travel-companion-auth`：清單中存在，顯示最近存取日期 2026-12-29。
- `Travel Companion Maps Prod`：Project ID `keen-enigma-483806-i9`，清單中存在，顯示費用欄位 US$0.00。
- 此畫面只能證明 Project 存在及當時顯示欄位，不能證明其資源完整性、實際服務用途或歷史費用為零。

### 3.2 已啟用 API

**FACT — Cloud Console「API 和服務」儀表板：**
- `travel-companion-auth` 顯示 22 項 API；可見項目包括 Analytics Hub、BigQuery 系列、Cloud Logging、Cloud Monitoring、Cloud SQL、Cloud Storage、Dataform、Google Cloud APIs、Service Management／Usage 等。當時可見清單未見 Places API (New)、Routes API 或 Cloud Translation API。
- `keen-enigma-483806-i9` 顯示 26 項 API；可見 Places API (New)、Routes API、Time Zone API、Cloud Translation API，以及 BigQuery／Cloud Logging／Cloud Monitoring／Cloud Storage 等。
- API 儀表板顯示的是當前啟用清單；不等於 API 實際正在被呼叫，亦不等於其他未列出的服務從未使用。

### 3.3 API Credentials

**FACT — Cloud Console「憑證」畫面：**
- `travel-companion-auth`：沒有顯示 API Key；有一個 OAuth 2.0 Web Client，名稱「我的旅行小幫手」，建立日期 2026-06-21，Client ID 僅於畫面部分遮蔽；沒有顯示 Service Account。
- `keen-enigma-483806-i9`：有 3 個 API Keys：
  - `Travel-Companion-Local-Weather`，建立日期 2026-10-16，限制欄顯示 Places API (New)。
  - `Travel Companion Translation Prod Server Key`，建立日期 2026-09-26，限制欄顯示 Cloud Translation API。
  - `Travel Companion Maps Prod Server Key`，建立日期 2026-08-30，限制欄顯示 3 個 API。
- `keen-enigma-483806-i9` 畫面未顯示 OAuth 2.0 Client 或 Service Account。
- 本輪未揭露、複製或儲存完整 API Key／OAuth Client secret。

### 3.4 Google Auth Platform／Firebase Authentication

**FACT — Google Auth Platform 畫面：**
- `keen-enigma-483806-i9` 的 Google Auth Platform「品牌」頁顯示「尚未設定 Google 驗證平台」。
- `travel-companion-auth` 品牌頁載入時出現 Console error，未取得可確認的 branding／audience／client 設定細節。
- 「Google Auth Platform 尚未設定」不能單獨證明 Firebase Authentication 未啟用；Google OAuth client 與 Firebase Authentication 是不同資源。

**FACT — Firebase Console 本輪結果：**
- 以兩個 Project ID 嘗試進入 Firebase project overview/authentication providers，Console 實際落回 Firebase 首頁／「將 Firebase 新增至 Google Cloud 專案」引導。
- Firebase project 列表當時只顯示 Repair-Record-System（repair-record-system）。
- 未取得兩個目標 Project 的 Firebase Authentication provider、Firebase App、Identity Platform 或使用者資料證據。

**UNVERIFIED：**
- `travel-companion-auth` 是否已關聯 Firebase、是否啟用 Firebase Authentication／Identity Platform。
- OAuth Web Client「我的旅行小幫手」是否供 Travel-Companion 登入使用、其 redirect URI／authorized origins、同意畫面及發行環境。
- Firebase Authentication 是否在別的 Project 或使用不同帳號／Firebase Console 視圖中管理。

### 3.5 Billing

**FACT — Billing linked account 頁面：**
- `travel-companion-auth` 顯示「未連結至帳單帳戶」。
- `keen-enigma-483806-i9` 已連結帳單帳戶 `018AA2-DC8356-837370`；帳單總覽頁面顯示 2026-12-01 至 2026-12-29 累計費用 US$0.00。
- 這是頁面當下顯示的總費用，並未取得按 Service／SKU 分組的細項或較長期間資料；不能推論所有歷史費用均為零，也不能推論未來使用不會收費。

### 3.6 第一輪初步解讀

- **INFERENCE：** Maps Prod 是目前已能直接證明承載 Places／Routes／Translation API 與三個相關 API Key 的 Project；因此目前較適合作為「候選主 Project」進一步評估。
- **INFERENCE：** travel-companion-auth 的主要已知特殊資源是一個 OAuth Web Client；其名稱與 Travel-Companion 相關，但尚未核對程式端 Client ID，不能認定它只服務目前產品或可直接搬移。
- **UNVERIFIED：** Firebase Authentication 是否屬於 travel-companion-auth。不可沿用前一輪僅依 Project 名稱所做的「登入專案」推測。
- 本輪尚未盤點 IAM 詳細 principals／roles、OAuth redirect/origin、Billing SKU 明細、Firebase 實際關聯與程式環境設定。

### 3.7 Repository 認證／Google API 依賴對照（第二輪，2026-12-29）

**FACT — `src/App.tsx`：**
- 前端只以 `import.meta.env.VITE_SUPABASE_URL` 與 `VITE_SUPABASE_ANON_KEY` 建立 Supabase client（約第 172–202 行）；repository 未發現另外建立 Firebase client 或直接載入 Google Identity／Google OAuth SDK 的程式碼。
- Google Login handler 使用 `supabase.auth.signInWithOAuth({ provider: "google" ... })`（約第 678–709 行），並將目前 App origin/base path 作為 redirectTo。程式本身沒有硬編碼 Google OAuth Web Client ID。
- **FACT — Supabase Auth Google Provider（第四輪補充，2026-12-29）：**
- 已登入正式 Supabase Dashboard `travel-companion-db`（project ref `omnnmpcbcicpltkkobae`）→ Authentication → Sign In / Providers，Google 狀態顯示 `ENABLED`。
- 開啟 Google provider 詳細設定，Client ID 欄位只讀、長度 72；與 `travel-companion-auth` 中「我的旅行小幫手」OAuth Web Client 的完整 Client ID 完全一致（文件不重複記錄 ID）。
- Supabase Provider callback 顯示為 `https://omnnmpcbcicpltkkobae.supabase.co/auth/v1/callback`，與該 Google Cloud OAuth Client 的唯一 Authorized redirect URI 相同。
- Client Secret 欄位存在且為非空遮蔽值（只核對存在與欄位狀態，不揭露／讀取值）；Google provider 已啟用。`Skip nonce checks` 與 `Allow users without an email` 均為關閉。
- **FACT / 已完成對照：** 正式 Supabase Google Provider 確實引用 `travel-companion-auth` 的「我的旅行小幫手」OAuth Client；不再只是推論。

**FACT — 正式 Supabase Edge Function Secrets（第四輪補充，2026-12-29）：**
- 已登入正式 Supabase project `travel-companion-db` → Edge Functions → Secrets，Custom secrets 清單存在 `GOOGLE_MAPS_API_KEY`（2026-08-29 更新）及 `GOOGLE_CLOUD_TRANSLATE_API_KEY`（2026-09-26 更新）。
- 同清單另有 `WIKIMEDIA_CONTACT_URL`、`COMMONS_PRECISION_TOKEN_SECRET`、`WEATHER_CRON_SECRET`、`WEATHER_DIAGNOSTICS_ENABLED`；本輪只關注兩個 Google API 變數，不擴大調查。
- 僅查看 Secret 名稱、SHA256 digest 與更新時間；未讀取、顯示或複製任何 Secret 值。兩個 Google Secret 名稱均在正式專案存在。
- Edge Functions 清單顯示 `travel-route` v32（3 days ago）、`weather-forecast` v23（1 month ago）；與既有 repository／Supabase connector 記錄吻合。

**FACT — Supabase 專案配額告警（第四輪補充，2026-12-29）：**
- Dashboard 顯示 `Grace period is over`，提示配額用完時專案將無法處理請求，並要求查看 Billing。此為帳戶／服務可用性告警，不能當作 Google Cloud API 費用數字，也不代表 Google Cloud 專案帳單有費用。

**FACT — Google Cloud OAuth Web Client 詳細設定（第三輪補充，2026-12-29）：**
- `travel-companion-auth` 的「我的旅行小幫手」是已啟用的 Web OAuth Client；Cloud Console 顯示最近使用日期為 2026-12-28。
- 該 Client 的 Authorized redirect URI 唯一值為 `https://omnnmpcbcicpltkkobae.supabase.co/auth/v1/callback`，與正式 Supabase project `travel-companion-db` 的 Auth callback 完全相符；沒有看到額外 redirect URI。為避免憑證資訊擴散，Client ID 不在文件重複抄錄。
- **INFERENCE（高度吻合，仍待 Supabase 設定頁直接確認）：** 此 OAuth Client 是正式 Supabase Auth Google provider 使用的 Web Client。Google OAuth 詳細設定頁的 Supabase callback + repository 使用 Supabase `provider: google` 登入 + 近期使用日期三項證據一致。
- `keen-enigma-483806-i9` 的 Google Auth Platform 仍顯示「尚未設定 Google 驗證平台」，沒有可見 OAuth Client；故目前兩個專案承載的憑證職責有明確區分。

**FACT — Billing 帳戶關聯（第三輪補充，2026-12-29）：**
- Billing Account `018AA2-DC8356-837370` 的「帳戶管理」頁面列出兩個已連結專案：`Repair-Record-System` 與 `Travel Companion Maps Prod`；沒有列出 `travel-companion-auth`。
- `travel-companion-auth` 的 Billing linked-account 頁面仍顯示未連結帳單帳戶。
- Maps Prod 當月（2026-12-01 至 2026-12-29）帳單報表總額顯示 US$0.00；只選取 Maps Prod 的報表篩選結果顯示沒有可顯示的費用明細。這是指定期間與報表當下可取得資料，不代表歷史所有月份皆零或未來使用不會收費。
- 2026-11 月 Billing account 合併發票總額為 TWD 0.00，但當時唯一可見的服務行項是 Repair-Record-System 的 Cloud Storage；不可將這張帳單解讀成 Maps Prod 的歷史用量證據。

**INFERENCE — 目前職責分離：**
- `travel-companion-auth`：承載正式 Supabase Auth Google 登入所需 OAuth Web Client 的高度可能性已獲直接 redirect URI 證據支持；沒有 API Key，亦沒有 Billing account。
- `Travel Companion Maps Prod`：承載 Maps／Routes／Translation API credentials 並連結 Billing；Google Auth Platform 尚未設定。
- 兩者不是「Firebase Auth Project + Maps Project」的已證實關係；目前看起來是「Supabase Auth 的 Google OAuth 憑證 Project + Google Maps／Translation API Project」。

**FACT — Google Maps／Translation Edge Functions：**
- `supabase/functions/travel-route/index.ts` 以 `GOOGLE_MAPS_API_KEY` 呼叫 Places／Routes／Time Zone 服務（例如約第 628、667、689、1120 行）。
- `supabase/functions/weather-forecast/index.ts` 亦讀取 `GOOGLE_MAPS_API_KEY`（約第 266 行）。這表示同一個環境變數名稱被兩支 Edge Function 使用；本次沒有讀取實際 Secret 值，也未取得 Secret 管理後端的 Project 所屬資訊。
- `travel-route/index.ts` 翻譯路徑讀取 `GOOGLE_CLOUD_TRANSLATE_API_KEY`（約第 478–496 行），用於 Cloud Translation API。
- **INFERENCE：** 這些命名與 Maps Prod Console 中的三把 key 名稱及 API 限制相符；實際哪把 key 對應哪個 Edge secret、部署到哪個 Supabase project 尚未由 Secret 值或安全 metadata 證實。

**FACT — production build／部署環境：**
- `scripts/lib/production-environment.mjs` 只解析／驗證 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_ANON_KEY`；`scripts/build-production.mjs` 將這兩個值注入 production build。Google Maps／Translation key 不在 Vite production env 契約中。
- `.env.example` 只有 Supabase 兩個前端變數範例。
- repository `.env` 的非 Secret URL hostname 為 `omnnmpcbcicpltkkobae.supabase.co`；多份權威／歷史紀錄將此 ref 識別為正式 Supabase project `travel-companion-db`。依 Supabase 官方文件，Project URL 的 project-ref 可識別所屬 Supabase project。<https://supabase.com/docs/guides/graphql>
- 已啟用的 Supabase Edge Functions 由正式 Supabase project 承載；既有紀錄亦明確指出正式 `travel-route`／`weather-forecast` 部署目標為 ref `omnnmpcbcicpltkkobae`。這是 Supabase Project ref，不是 Google Cloud Project ID。

**與 Google Cloud Project 對照：**
- **FACT（既有正式發布紀錄）：** `docs/archive/v3.6/21_V3.6.0_發布前測試與正式發布流程.md` 明確記錄正式 Supabase ref `omnnmpcbcicpltkkobae` 與 Google Cloud project ID `keen-enigma-483806-i9` 曾作為同一正式部署架構的目標。
- **INFERENCE：** Travel-Companion 正式 Supabase backend（`travel-companion-db`）所用的 Maps／Translation Edge secrets，很可能使用 Maps Prod Google Cloud Project 的 API credentials；目前專案命名、API 啟用清單、key 用途及歷史部署目標彼此吻合。
- **UNVERIFIED：** 尚未以 Supabase Edge secret metadata／安全 Console mapping 核對每個 Secret 的實際來源 key；未核對 staging／其他 Supabase project 是否共用相同 Secret 名稱或其他 key。

**Firebase 判斷更新：**
- 目前 repository 中沒有 Firebase SDK／Firebase config／Firebase Auth initialization 的直接證據；應用程式登入走 Supabase Auth Google provider。
- 因此「travel-companion-auth 是 Firebase Authentication 專案」目前沒有程式端證據支持；Cloud Console 的 OAuth Web Client 可能是 Supabase Google provider 憑證，仍需由 Supabase Auth provider 設定核實。

## 3.8 合併效益與 API 配額集中風險評估（第五輪，2026-12-29）

**FACT — Google Cloud 配額作用範圍與配額專屬性（官方文件）：**
- Cloud Quotas 文件指出，多數 quota 按 Project 層級執行；同一 Project 內各應用程式共用的是「該項資源／服務的 quota」，不是把所有不同 API 的請求數混成一個總池。各 API／服務及 quota metric 各有對應限制；使用某 Project 的某項資源不會扣減另一 Project 的該項 Project-level quota。另有少數 quota 位於 Folder、Organization、User 或 Service Account 層級，不能一概認定全部都是 Project quota。來源：https://docs.cloud.google.com/docs/quotas/overview
- Google 官方以 Compute Engine 為例，API rate quota 是限制 Compute Engine API 方法群組的請求量，並非跟其他 API 共用一個總量。各 API 詳細上限可在該 API 的 Quotas & System Limits 查看。來源：https://docs.cloud.google.com/compute/api-quota 及 https://docs.cloud.google.com/docs/quotas/view-manage
- Cloud API 的 quota project 亦依 API method 類型決定：resource-based API 以資源所屬 Project 提供 quota；client-based API 可依 request 指定 quota project，或以 API key 所屬 Project 作為 quota project。Cloud Translation API 是 client-based API 的例子。來源：https://docs.cloud.google.com/docs/quotas/quota-project
- Google Maps Platform 的 Maps quota 只限制相應 Maps service 在該 Google Cloud Project 的用量；成功請求及造成 server error 的請求計入 quota，認證失敗不計入。每日 quota 可以限制服務量與費用暴露上限，調高 quota 會提高這個 API 的可計費用量上限。來源：https://developers.google.com/maps/billing-and-pricing/manage-costs
- Google Maps Platform 依 SKU 的 billable event 計費；同一 Billing Account 下連結的所有 Projects，其 Maps 使用量會彙總判定當月適用的 volume pricing tier。這是「計費級距彙總」，不是 API quota 混合共用。來源：https://developers.google.com/maps/billing-and-pricing/pay-as-you-go
- Google Cloud 專案建立數量 quota 與 API quotas 是不同 quota 類別；被 soft-delete 的 Project 仍占用名額，30 天後才完成刪除。來源：https://docs.cloud.google.com/resource-manager/docs/creating-managing-projects

**FACT — 本案已知狀態：**
- `travel-companion-auth` 目前未連結 Billing Account；`keen-enigma-483806-i9` 已連結 Billing Account `018AA2-DC8356-837370`。
- 正式 Supabase Auth Google Provider 使用 `travel-companion-auth` 的 OAuth Web Client；Maps／Routes／Translation API Keys 位於 Maps Prod Project。
- 目前未取得兩個 Project 的個別 API quota 設定值、日／分鐘使用量、實際帳單 SKU 明細，也未查明 Google Cloud project creation quota 的剩餘名額及是否接近上限。

**FACT — Google OAuth Client 的專案綁定與新憑證需求（官方文件）：**
- Google OAuth Client 是建立於特定 Cloud Project 的憑證。Google 官方文件指出 Client 建立於所選 Project；本案要將 OAuth credential 集中到 Maps Prod，應在目的 Project 建立新的 Client，更新 Supabase Provider 設定，而非期待將舊 Client 移動。來源：https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid、https://developers.googleblog.com/en/get-smart-about-preparing-your-app-for-oauth-verification/
- Supabase 官方 Google Provider 指引明確要求：建立 OAuth Client 時選擇 **Web application**；在 **Authorized JavaScript origins** 填入應用程式網站的 origin（只有 scheme + hostname + optional port，不含 path）；在 **Authorized redirect URIs** 填入 Supabase Google Provider 頁面顯示的 callback URL；建立後將 **Client ID** 與 **Client Secret** 填回該 Supabase Google Provider 設定。來源：https://supabase.com/docs/guides/auth/social-sign-in/auth-google（2026-12-21 更新；本輪查閱 2026-12-29）。
- **本案目前 Supabase callback 值：** `https://omnnmpcbcicpltkkobae.supabase.co/auth/v1/callback`。此值來自正式 Supabase Auth Google Provider 畫面，亦與舊 OAuth Client 唯一 Authorized redirect URI 相同。若維持 Supabase 預設網域，新 Client 的 Redirect URI 必須逐字使用該值；不要填 App 網址、Supabase Site URL、Google 帳號網址或前端 redirectTo。若先啟用 Supabase Custom Domain，Auth 會立即改用 custom domain callback，必須重新從 Provider 頁面讀取 callback，Google Client 需登記新 callback；不得沿用預設 callback 猜值。
- **Authorized JavaScript origins 的欄位規則與本案正式值：** 填入實際 App origin（scheme + hostname + optional port），不得含 path。已於 2026-12-29 開啟正式站確認網址為 `https://ghub-howard29.github.io/Travel-Companion/`，因此 production origin 是 `https://ghub-howard29.github.io`，不得填入 `/Travel-Companion/`。Supabase 最新 Google 指引要求加入 App origin；Google production OAuth policy 同時要求 production Client 不得包含僅供開發團隊使用的 test／pre-release origins。故 production Client 不應加入 localhost／preview origins；若確實需要獨立本機 Google OAuth 測試，須另行規劃 development Client／Project，不得把測試 origins 混入 production Client。舊 Client 目前 Authorized JavaScript origins 為空，不能據此推定新 Client 也應留空。來源：https://supabase.com/docs/guides/auth/social-sign-in/auth-google、https://developers.google.com/identity/verification/authentication-policy-compliance
- **Google Auth Platform Audience／consent 設定：** 一般公開使用者登入需使用 **External**，不是 Internal（只允許組織成員）或 Personal（僅限建立者帳號）。本次直接核對舊 `travel-companion-auth` 為 **External + Testing**，0 位測試使用者；Google 官方明定若只使用 `openid`、`userinfo.email`、`userinfo.profile`（Google Sign-In 基本認證範圍），Testing 例外允許任何 Google 帳號登入，不需列入 test users、不顯示測試警告、授權不會七天到期。這解釋了舊 Project 雖為 Testing 仍可提供公開登入，但它並不等於 In production。Maps Prod 的 Audience 目前尚未設定。若將新 Project 發布為 **In production**，須另外完成符合 production policy 的品牌與網域條件；不得把「Testing 基本 scopes 例外」誤當成正式發布或品牌驗證豁免。來源：https://support.google.com/cloud/answer/15549945、https://developers.google.com/identity/verification/authentication-policy-compliance
- **Data Access／Scopes：** Supabase Google Auth 官方必要 scopes 為 `openid`（需手動加入）、`https://www.googleapis.com/auth/userinfo.email` 與 `https://www.googleapis.com/auth/userinfo.profile`（後兩者預設加入）。舊 Project Data Access 畫面中非機密、機密、受限制 scopes 均沒有額外列項；Maps Prod Data Access 尚未設定。不得為本案額外加入 Drive、Maps 或其他 Google API scopes，因 Travel-Companion 沒有代表使用者呼叫 Google API 的需求。來源：https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- **Authorized domains 的本案候選值（若維持目前網址）：** `ghub-howard29.github.io`（正式 App homepage／origin 的 top private domain）與 `omnnmpcbcicpltkkobae.supabase.co`（Supabase callback 的 top private domain；`supabase.co` 本身是 Public Suffix List private suffix）。Google 要求填入所有相關 top private domains 並以 Search Console 驗證；這兩個候選值目前都沒有本帳戶已驗證的證據。若改用自有 Supabase custom domain，callback 對應的 Authorized domain 需改為自有網域的 registrable/top-private domain，實際值以網域及 Provider callback 確認後再填。
- **Branding／Verification：** 若新 Project 採 External + In production，且要在 consent screen 顯示產品名稱／Logo，須完成 Google brand verification；即使只使用 Google Sign-In 基本 scopes，Google production policy 仍要求 authentication-only app 提交 brand verification。Production 首頁必須公開可讀、說明 App 功能，並連結隱私政策；首頁、隱私政策及相關 OAuth origins／redirect domains 必須符合 Google 網域所有權與 Search Console 驗證要求。舊 `travel-companion-auth` 目前是 Testing，因此 Branding 畫面顯示不需驗證；該畫面有 App name `我的旅行小幫手`、支援聯絡信箱已設定、沒有 Logo，App homepage／Privacy Policy／Terms URL 欄位未填，Authorized domains 只有 `omnnmpcbcicpltkkobae.supabase.co`。目前正式 GitHub Pages App 頁面沒有可見 Privacy Policy／Terms 連結，repository 也未找到對應政策文件；因此不能直接把舊 Branding 複製到一個 In production 的新 Project。來源：https://developers.google.com/identity/verification/authentication-policy-compliance、https://developers.google.com/identity/verification/authentication-verification、https://support.google.com/cloud/answer/13807376
- **OAuth Client 建立欄位清單（已核對官方說明）：**
  - Application type：`Web application`（必須）。
  - Name：例如 `Travel-Companion Supabase Auth Production`；僅供 Console 管理辨識，不影響 OAuth 技術行為。
  - Authorized JavaScript origins：production Client 的已確認候選值為 `https://ghub-howard29.github.io`，不含 `/Travel-Companion/`；不可把 localhost／preview test origins 加入 production Client。若需要本機 Google OAuth 測試，另立 development Client／Project 與 Supabase provider 對應方式後再填。
  - Authorized redirect URIs：正式 Supabase callback `https://omnnmpcbcicpltkkobae.supabase.co/auth/v1/callback`；若有另一個 Supabase project，其 callback 必須先由該 Project Provider 頁面讀取確認，不得以猜測值替代。
  - Google 額外 URI 欄位若 Console 未要求，保持空白；不得把 Site URL、localhost 或前端 redirectTo 當成 callback。
  - Create 後保存 Client ID 與 Client Secret 到密碼管理器或受控秘密保存位置；不寫進 repository、一般文件、聊天或截圖。
- **Supabase Provider 欄位清單（正式 project ref：`omnnmpcbcicpltkkobae`）：**
  - Provider：Google；維持 **Enabled**。
  - Client ID：替換成剛建立的 Maps Prod Web OAuth Client ID。
  - Client Secret：替換成同一 Client 產生的 Secret；確認兩者配對，不可混用舊 Secret 或 Maps API Key。
  - Skip nonce checks：維持目前已核對的 **Off**。
  - Allow users without an email：維持目前已核對的 **Off**。
  - Callback URL：唯讀顯示／複製核對，不修改；其值必須與 Google Client 的 Authorized redirect URI 逐字一致。若日後啟用 Supabase Custom Domain，Auth callback 會改用 custom domain，需重新讀取該頁顯示值並同步 Google Client；不得假設舊 `supabase.co` callback 仍是唯一值。
  - 不切換 Provider、不關閉 Google provider、不更動上述其他既有開關。
- **Supabase Auth URL Configuration（與 Google Client 欄位分開）：**
  - **Site URL 已唯讀核實：** `https://ghub-howard29.github.io/Travel-Companion/`；不要因搬 OAuth Client 就任意更動。
  - **Redirect URLs 已唯讀核實，共 3 筆：** `https://ghub-howard29.github.io/Travel-Companion/`、`http://localhost:4173/Travel-Companion/`、`http://localhost:5173/Travel-Companion/`。這份 allowlist 用於 Supabase 驗證 `redirectTo`，不是 Google OAuth Client 的 Authorized redirect URI。
  - 本次程式 `handleGoogleLogin` 的 `redirectTo` 是 `window.location.origin + getBasePath()`；正式站實際 host 已由瀏覽器確認，base path 為 `/Travel-Companion/`。
- Google OAuth Policy 建議 production、development、staging 使用不同 Cloud Projects。Google production Client 不得包含僅供開發團隊使用的測試／預發布 origins 或 redirect URIs。Supabase URL allowlist 內有 localhost 不代表應把它們加入 production Google Client；若本機需 Google OAuth，須先確認開發環境的 Supabase project／provider mapping，再規劃獨立 development OAuth。來源：https://developers.google.com/identity/verification/authentication-policy-compliance

**FREE-FIRST — 2026-12-29 使用者明確修正本案評估前提：一切以免費為優先，不為了把 OAuth 移入 Maps Prod 而新增付費服務、網域或方案。** 因此目前採用的模擬路徑是「新 Google Cloud Project 沿用舊 Project 的 External + Testing + Google Sign-In 基本 scopes」，而不是 External + In production。Google 官方明文規定，Testing 狀態若只請求 `openid`、`userinfo.email`、`userinfo.profile`，一般 Google 帳號不必加入 test users、不顯示測試警告、授權不會七天到期；Supabase 也明確將這三項列為 Google 登入基本 scopes。此免費路徑不需要為 OAuth 本身購買 Supabase Pro、Custom Domain 或 Google 品牌驗證；不可因本案而新增這些費用。只有未來確定需要超出基本 scopes 或 Google 政策改變時，才重新評估發布模式。來源：https://support.google.com/cloud/answer/15549945、https://supabase.com/docs/guides/auth/social-sign-in/auth-google

**FREE-FIRST — 新 Google Project 欄位模擬與資料目的地（不是實際設定指令）：**
1. **Google Cloud → Google Auth Platform → Audience**
   - User type：`External`，讓一般 Google 帳號可登入。
   - Publishing status：維持 `Testing`；不得按 `Publish app`，也不需要為基本 Sign-In scopes 列入 test users（Google 官方例外如上）。
2. **Google Auth Platform → Branding**
   - App name：沿用舊 Project 已使用的「我的旅行小幫手」。
   - User support email：沿用舊 Project 已設定的支援信箱（實際信箱不複製到一般文件）。
   - Developer contact email：填入負責維護此 OAuth Project 的聯絡信箱；新 Project 的實際欄位值尚未建立／核實。
   - Logo、App homepage、Privacy Policy、Terms URL：Testing + 基本 scopes 的免費路徑不為品牌驗證而新增付費網域或政策網站；若 Console 允許可先留空。若建立流程強制要求某欄，先停下核實，不可自行編造網址或轉向付費方案。
   - Authorized domains：本案 Web Client 使用的正式 App origin 與 Supabase callback 對應 top domains 為 `ghub-howard29.github.io`、`omnnmpcbcicpltkkobae.supabase.co`。若 Branding 頁面要求登錄相關網域，填入這兩個值；Google 官方說明 External + Testing 不要求 Branding verification，因此本免費路徑不先做 Search Console 所有權驗證。新 Project Console 是否會在儲存時強制此欄位仍待實際畫面核對；若出現付費／驗證要求即停止，不轉向付費方案。
3. **Google Auth Platform → Data Access**
   - 只使用 `openid`、`https://www.googleapis.com/auth/userinfo.email`、`https://www.googleapis.com/auth/userinfo.profile`。
   - 不增加 Drive、Maps、Calendar 或其他 scopes；Travel-Companion 的 Google 登入只用來識別 Google 帳號，不代表應用程式要存取使用者 Google API 資料。
4. **Google Auth Platform → Clients → Create OAuth client**
   - Application type：`Web application`。
   - Name：`Travel-Companion Supabase Auth`（管理辨識用，可自行命名）。
   - Authorized JavaScript origins：`https://ghub-howard29.github.io`（不含 `/Travel-Companion/` path）。
   - Authorized redirect URIs：`https://omnnmpcbcicpltkkobae.supabase.co/auth/v1/callback`（完整 Supabase callback，不可用 App URL 代替）。
   - 其他未要求的 URI 欄位留空；建立後 Google 產生一組 Client ID 與 Client Secret。
5. **兩個 Google 產生值的唯一正式目的地：Supabase Dashboard → Authentication → Sign In / Providers → Google**
   - `Client ID` 欄位 ← 新 Google Web OAuth Client 的 Client ID。
   - `Client Secret` 欄位 ← 同一個 OAuth Client 配對的 Client Secret。
   - `Enabled` 保持開啟；`Skip nonce checks` 保持 Off；`Allow users without an email` 保持 Off；Callback URL 只讀取並與 Google Client Redirect URI 逐字核對。
   - 這是 Supabase Auth Provider 設定，不是 `public` schema 的資料表，也不是要在 SQL Editor INSERT／UPDATE 的欄位。
6. **Supabase Dashboard → Authentication → URL Configuration**
   - Site URL 與現有 3 筆 Redirect URLs 維持不變；它們不是 Client ID／Secret 的存放位置，也不是 Google Client 的 callback 欄位。
7. **Postgres／應用程式資料庫**
   - 不新增資料表、不新增欄位、不建立 migration、不把 Client ID／Secret 寫入 `auth.users`、`auth.identities`、`public.admin_users`、`admin_profiles` 或其他業務資料表。
   - 使用者首次成功 Google 登入時，Supabase Auth 自動建立／更新 `auth.users` 與 `auth.identities` 的使用者／身分紀錄；這些紀錄不是 OAuth Client 憑證設定位置。
   - `src/App.tsx` 只呼叫 `supabase.auth.signInWithOAuth({ provider: "google" })`，前端不持有 Google Client ID／Secret；因此不修改前端程式、Vite 環境變數或正式部署。
8. **本機 Supabase（與正式雲端分開）：** repository `supabase/config.toml` 目前沒有 `[auth.external.google]` 設定；本機若日後需要 Google OAuth，才依 Supabase 官方方式另外設定本機 `auth.external.google.client_id` 與 `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_SECRET` 環境變數。這不是本次正式雲端切換必須修改的檔案，Secret 不得寫入 Git。

**成本與停止條件：** 上述 OAuth External + Testing + 基本 scopes 路徑不需要 Supabase Custom Domain／Pro、網域購買或 Google Branding verification；OAuth Client 建立及 Google Sign-In 本身不會呼叫 Maps／Routes／Translation API，也不會因此新增 API 用量費。這不代表既有 Maps API 或 Supabase 專案的其他用量必然免費；那些費用仍依原有服務用量／方案獨立計算。若 Google Console 在 Testing 路徑仍強制要求付費方案、購買網域、品牌驗證或超出基本 scopes 的要求，停止並回報，不自行接受費用或改採 In production。

**FACT — 2026-12-29 第六輪 Google／Supabase Console 唯讀核對：**
- **Maps Prod（Travel Companion Maps Prod）：** 2026-12-29 重新唯讀開啟 Google Auth Platform Branding／Audience，兩頁都明確顯示「尚未設定 Google 驗證平台」並提供 `Start`；Data Access 路徑回傳找不到相符網址，Verification 頁面載入錯誤（追蹤號碼 `c3368724915740874`）。因此新 Project 尚未初始化 Google Auth Platform。`Start` 是開始設定應用程式身分的初始化入口，可能建立／改變 Project Auth Platform 設定；本次未點擊，因原授權僅限唯讀。API & Services → Credentials 顯示沒有 OAuth 2.0 Client，只有既有 API Keys。沒有按下 Start、Create、Save、Publish 或其他設定操作。
- **舊 travel-companion-auth：** Audience 為 External + Testing，0 位 test users；Data Access 的 non-sensitive、sensitive、restricted scopes 均沒有額外列項；Verification 明確顯示因 Testing 狀態不需要驗證。Testing 仍可對任何 Google 帳號提供單純 Sign in with Google，因官方基本 scopes 例外；但它不是 In production。
- **舊 Branding：** App name 為「我的旅行小幫手」；使用者支援信箱已設定；Logo 未上傳；App homepage、Privacy Policy、Terms URL 欄位未填；Authorized domains 僅有 omnnmpcbcicpltkkobae.supabase.co。此設定因舊 Project 為 Testing 而未被要求驗證。
- **舊 Web OAuth Client：** 名稱「我的旅行小幫手」；Application type 為 Web application；Authorized redirect URIs 只有 https://omnnmpcbcicpltkkobae.supabase.co/auth/v1/callback；Authorized JavaScript origins 為空；「讓 AI 代理使用這個用戶端」未勾選。未讀取 Client Secret。
- **正式 Supabase Google Provider：** Google Provider Enabled；目前 Client ID 對應舊 OAuth Client；Client Secret 欄位已設定但本次未讀取 Secret 值；Skip nonce checks = Off；Allow users without an email = Off；Callback 與舊 Client redirect URI 逐字相同。
- **Supabase Auth URL Configuration：** Site URL 為 https://ghub-howard29.github.io/Travel-Companion/；Redirect URLs 共 3 筆：正式網址 https://ghub-howard29.github.io/Travel-Companion/、http://localhost:4173/Travel-Companion/、http://localhost:5173/Travel-Companion/。這三筆是 Supabase redirect allowlist，不等於 Google Client 的 JavaScript origins。
- **正式 App／政策文件：** 已開啟目前正式頁面，確認正式 URL 為 https://ghub-howard29.github.io/Travel-Companion/，production origin 為 https://ghub-howard29.github.io。頁面沒有可見 Privacy Policy／Terms 連結；repository tracked files 未找到 CNAME 或隱私政策／服務條款文件。
- **Search Console：** 目前瀏覽器登入帳戶對三個 URL-prefix property（https://ghub-howard29.github.io/Travel-Companion/、https://ghub-howard29.github.io/、https://omnnmpcbcicpltkkobae.supabase.co/）均顯示無存取權；尚無已驗證所有權的證據。未點擊「驗證擁有權」，未新增 Search Console property。
- **Search Console 驗證方法差異：** Google 支援 URL-prefix property 以 HTML file／HTML tag 驗證；Domain property 則只能用 DNS 驗證。Google 文件指出已驗證的 parent property 會自動驗證 child properties，但 child property 不會反向驗證 parent。故只在 GitHub Pages 的 `/Travel-Companion/` path 驗證，不可先假定已證明 top-private domain `ghub-howard29.github.io`；若要驗證 root URL-prefix property，需要能在 `https://ghub-howard29.github.io/` root 發布驗證檔／標籤。可能路徑是建立 GitHub Pages user-site root repo，或改用自有網域；目前未找到已確認的 user-site root repo，也未做任何新增。
- **網域驗證風險：** Google production brand verification 要求驗證與首頁、Privacy Policy、Terms、Authorized JavaScript origins、OAuth redirect URIs 相關的 top private domain。Public Suffix List 將 github.io 與 supabase.co 都列為 private suffix，因此本案 GitHub Pages host 的 top-private domain 是 ghub-howard29.github.io；Supabase callback 的 top-private domain 則是 project-specific host omnnmpcbcicpltkkobae.supabase.co（不是整個 supabase.co）。目前 Search Console root／project-path／Supabase project-host URL-prefix properties 均未證明由本帳戶擁有，尚未證明 GitHub Pages project-site 與 Supabase project subdomain 能滿足 Google OAuth 的 top-private-domain 驗證要求。Supabase project subdomain 雖是獨立 registrable domain，但 DNS／服務平台由 Supabase 管理；若 Search Console 無法透過可控的 URL-prefix 驗證方式確認所有權，需評估改用自有 custom domain。來源：https://developers.google.com/identity/verification/authentication-policy-compliance、https://url.spec.whatwg.org/#host-registrable-domain、https://publicsuffix.org/list/public_suffix_list.dat、https://support.google.com/webmasters/answer/9008080
- **可能的 Supabase custom domain 成本與 callback 影響（僅風險資料，未啟用）：** Supabase Custom Domains 不包含在 Free plan，必須使用付費方案；Pro 起價 $25/month，Custom Domain add-on 為 $10/month（每 domain／project），若本案需要此方案，最低標示費用約 $35/month，未計其他用量／稅費。Custom Domain 必須是使用者擁有的子網域，需以 CNAME 指向 Supabase project domain 並加入 TXT 記錄驗證；啟用後 Supabase Auth 會立即改用 custom domain，OAuth flows 會公布新的 callback URL，Google Client 必須新增該 callback。Supabase 另有 experimental vanity subdomain（例如 brand.supabase.co），雖可為專案指定獨立子網域，但仍由 Supabase 平台提供且需要付費方案；其 Search Console top-private-domain 所有權驗證是否可由使用者完成尚未證實，不能先認定它能取代自有 custom domain。若最終證明 production brand verification 必須將 Supabase callback 改為自有網域，可能增加此持續費用與 callback 切換步驟；目前不得把它當成已決定支出。來源：https://supabase.com/pricing、https://supabase.com/docs/guides/platform/custom-domains、https://supabase.com/docs/guides/platform/manage-your-usage/custom-domains、https://developers.google.com/identity/verification/authentication-policy-compliance

**FACT — Google Cloud Project hierarchy migration 與本案 Project consolidation 不同：**
- Google 官方所稱 Project migration 是將「整個 Project」移至另一個 Organization／Resource hierarchy，不是把單一 OAuth Client、API Key 或服務資源移入另一個 Project。整個 Project 搬遷會保留 Project ID／number、資源與直接 IAM，但可能失去來源 Organization／Folder 繼承的 IAM／政策／quota，並套用目的端政策。來源：https://docs.cloud.google.com/resource-manager/docs/project-migration
- 本案兩個 Project 是同一管理帳戶下不同用途資源，使用者討論的合併是要將 OAuth 憑證重新建立於 Maps Prod 後，逐步退役 Auth Project；不能套用 Organization migration 文件中的「整個 Project 搬遷通常不中斷資源」結論。

**風險評估分級（INFERENCE；依使用者 2026-12-29 進一步釐清後修正）：**
- **最高等級／Critical：正式 Supabase Google Provider 憑證切換步驟錯誤。** 本案的應用程式不直接持有 Google OAuth Client ID／Secret，也不自行管理 Google 帳號或 Google 權限；前端透過 Supabase Auth 的 `provider: google` 發起登入。真正的切換點是正式 Supabase Auth → Google Provider 中的 Client ID／Client Secret。若指引錯誤、填錯欄位、使用錯誤 Client 類型／Secret、Callback／origin 不吻合，會使新登入流程失敗。使用者明確指出，最大災難風險在於引導的操作步驟不正確，而非 OAuth 架構本身複雜；後續若形成實施指引，必須先依目前 Console 畫面與 Supabase 官方文件逐步核對、保留原設定並先驗證新 Client，不能憑印象指示使用者直接覆寫。
- **高等級／High：新 Google OAuth Client 的必要設定不完整。** 新 Client 必須是 Web application 類型，Authorized JavaScript origins 需涵蓋 production App origin，Authorized redirect URI 必須精確等於正式 Supabase callback；新 Project 的 OAuth consent／audience／publishing／authorized domains／scopes 等設定也須檢查。這些是新憑證能否正確工作的設定前置條件，不代表要重建 Supabase 使用者、帳號或權限。
- **條件式最高風險／Critical（若選 In production）：** 目前正式 App 沒有可見 Privacy Policy 連結；Search Console 對 GitHub Pages project-site URL 顯示目前帳戶無存取權；Supabase callback 使用由 Supabase 管理的 project-specific domain。若 Google production brand verification 要求驗證這些 top private domains，而 GitHub Pages project path 或 Supabase project subdomain 無法完成所有權驗證，則新 OAuth Project 可能無法順利發布／驗證。若需 Supabase Custom Domain，官方方案要求付費方案；Pro 起價 $25/month，另加約 $10/month domain add-on，最低約 $35/month。這會使本案由單純 OAuth Client 遷移擴大成有持續費用的網域與品牌驗證工程。此風險尚未證實為必然阻塞，但在確認前不得將 In production 路徑視為可直接執行。
- **中等級／Medium：新舊 Client 切換及回復操作。** 新 Client 與舊 Client 是兩個獨立憑證；先在目的 Project 建立新 Client，並保留舊 Client 不動。Supabase Provider 更新後若新登入失敗，應能將 Provider 還原為原 Client ID／Secret。回復前必須安全保留原值；不得將 Secret 寫入文件、聊天或截圖。舊 Client 在確認新流程穩定前不得刪除。
- **待驗證／UNVERIFIED：既有 Google grant 與 Supabase Session 細節。** 使用者目前的產品用途僅驗證登入者確實控制該 Email，沒有代使用者呼叫 Google API 或持有 Google API 權限的功能。故不應將 Google API 授權範圍、Google access/refresh token 搬移或外部服務授權延續列為本案必要遷移工作。新 Client 是否讓使用者在首次新流程時重新看到同意畫面，及既有 Supabase session 在切換後是否仍有效，尚未由本案實測；這些應列為驗收觀察項目，不可先假定必然失效或必然不受影響。
- **低等級／Low（本案範圍）：Maps API quota／費用。** 單純新增 OAuth Web Client 並將其設定於 Supabase Google Provider，不會觸發 Maps／Routes／Translation API 請求，也不會變更現有 API Keys、Edge Function secrets 或 Supabase 使用者資料。

**FACT — 本次對 repository 登入入口的核對：**
- `src/App.tsx` 的 `handleGoogleLogin` 只呼叫 `supabase.auth.signInWithOAuth({ provider: "google" })`，將 `window.location.origin + getBasePath()` 作為 `redirectTo`；一般瀏覽器另帶 `prompt=select_account`。沒有在前端指定 Google Client ID／Secret，也沒有使用 Google API scope 的程式參數。
- 正式 App 使用 GitHub Pages 專案路徑 `/Travel-Companion/`（由 `vite.config.ts` 的 base 設定確認）。因此 JavaScript origin 必須是實際公開主機 origin，不可包含 `/Travel-Companion/` 路徑。Google 文件說 origin 由 scheme、hostname 與 optional port 構成，不含 path。來源：https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid
- **正式 JavaScript origin 已由正式站瀏覽器網址確認：** https://ghub-howard29.github.io。正式 App 完整 URL 為 https://ghub-howard29.github.io/Travel-Companion/，path /Travel-Companion/ 不得放進 JavaScript origins。preview origin 尚未核實；localhost:4173／5173 只在 Supabase Redirect URLs allowlist 中出現，不能據此加入 production Google Client。
- `redirectTo` 是 Supabase OAuth 成功後返回 App 的位址，與 Google Cloud OAuth Client 的 Authorized redirect URI 不同。Google Client callback 應是 Supabase Auth callback；App 的最終導回 URL 仍受 Supabase Auth URL Configuration 的 Site URL／Redirect URLs allowlist 控制。兩個欄位不能互換。

**INFERENCE — 遷移風險總評（修正）：**
- 使用者的核心認知成立：Google OAuth Client credential、Google 帳號所有權驗證、Supabase User／Identity 與應用程式資料庫權限是不同層次。本案只利用 Google 證明登入者控制該 Email；專案程式透過 Supabase Auth 接收登入結果，並非把 Google API 權限或 Google 帳號管理權交給應用程式。
- 本案必要技術變更範圍可縮小為「在 Maps Prod 建立正確的新 Web OAuth Client → 核對 origins／Supabase callback／Audience／Scopes／branding → 將 Client ID／Secret 更新至正式 Supabase Google Provider → 以實際登入流程驗收」。不需更改前端登入程式、Supabase User／Identity 資料、資料庫角色／權限、Maps API keys、Edge secrets 或部署程式。
- **最高風險應精確定義為正式設定操作錯誤，而不是整套身分系統遷移。** 風險控制重點是把每個 Console 步驟做成經官方文件與實際欄位核對的操作清單，並在切換前記錄可回復的舊 Client 設定。尚未取得明確實施授權，本文件仍是唯讀評估。
- **FREE-FIRST 候選執行順序：** 在 Maps Prod 將 Audience 設為 External + Testing、只設定 Google Sign-In 基本 scopes，按上述模擬欄位建立一個 Web OAuth Client；不按 Publish app、不送品牌驗證、不購買網域或升級 Supabase。取得 Client ID／Secret 後，先安全保存新值，舊 Client 與舊 Secret 保持可回復；再於正式 Supabase Authentication → Sign In / Providers → Google 只替換 Client ID／Client Secret，其他開關不動；最後以既有測試帳號登出後重新登入，核對 Google Email、Supabase identity、session 與返回 App 路徑。驗收完成前不刪舊 Client。此為模擬方案，未獲實施授權前不得建立 Client 或修改 Provider。
- **明確排除的付費路徑：** External + In production 所需的品牌驗證、隱私政策網頁、網域所有權驗證與可能的 Supabase Custom Domain／Pro 費用，不是目前 Next Move；只有未來使用者另行決定需要正式發布或新增超出基本登入的 Google scopes 時才重新評估。

**INFERENCE — 合併會如何影響 API 配額：**
- 合併 Project 不會把 Maps Places、Routes、Time Zone、Cloud Translation 等不同 API 的配額混成一個總配額池；不同 API／service 仍各自有 quota metric 與限制。即使位於同一 Project，也只是各 API 各自的配額在同一 Project 下管理，並非 Place 請求會扣掉 Translation 請求額度。
- 只有同一 API／同一 quota metric（或 Google 明確定義的共用 quota group）才會出現同一 Project 內共用／競爭配額的情況；不同 API 間不可泛化。即使同一 API，仍需逐項確認 quota metric、method group、per-minute／per-day／per-user 等維度。
- 本案目前 Google Maps／Routes／Translation API 已集中在 Maps Prod；Auth Project 尚未啟用這些 Maps／Translation APIs、沒有相關 API Keys，亦未連結 Billing。若只把 OAuth Web Client 搬到 Maps Prod，對現有 Maps／Routes／Translation quota 的使用量及配額上限，預期不會有直接改變；OAuth 登入也不等於 Maps API billable event。
- 因此，前述「合併可能把 Maps API 配額集中，擴大成本暴露」不適用於本案目前已知資源分工，應撤回該泛化風險。真正值得檢查的是未來是否把其他 Maps／Translation API 使用者或服務也放進同一 Project，以及各 API 自身的 quota 設定、API key 限制和日用量上限；但這不是單純合併 OAuth Web Client 的直接後果。
- Maps Platform 月度價格級距仍是另一個計費層面的問題：同一 Billing Account 下連結的所有 Projects，其 Maps 使用量會彙總判定當月 volume pricing tier。這是計費級距彙總，不是各 API quota 合併；即使 Project 分開也可能依共同 Billing Account 彙總。

- 所謂「多出一個 Google Project 配額」是 Project 建立數量名額，不是 API 呼叫配額。只有在帳戶確實接近 Project 建立上限時，釋出名額才有實際邊際效益；而 Project 刪除後須經 30 天才真正釋出名額。本案目前沒有證據顯示建立名額不足或接近上限。

**UNVERIFIED — 尚待補齊的項目：**
- 兩個 Project 各 API 的目前 quota 上限、實際使用率及是否有獨立的 per-user／per-minute 限制。
- Maps／Routes／Places／Time Zone／Translation 各 SKU 的實際用量、免費額度適用情形與歷史成本。
- Project creation quota 的實際剩餘數量。
- 是否存在 staging Supabase project／額外部署環境，以及各自 Google Client／Auth Provider mapping；若本機需要 Google OAuth，production Client 不得混入 localhost／preview origins。
- Maps Prod 的 Audience／Branding 頁面在初始化前顯示尚未設定；Data Access 路徑無法載入、Verification 頁面載入錯誤；Credentials 無 OAuth Client。使用者授權後已點擊 Start，開啟建立品牌精靈，但尚未提交任何設定。
- 建立品牌精靈第一步要求應用程式名稱與使用者支援電子郵件；後續包含目標對象、專案聯絡電子郵件及 Google API 服務使用者資料政策同意。因尚未取得聯絡信箱選擇及政策同意，未按下一步或建立；External + Testing、Data Access、Authorized domains 與 Verification 的實際設定欄位仍待完成初始化後核對。
- preview deployment origin、local Google OAuth 是否實際需要，以及是否需要獨立 development Client／Project，尚未確認；不影響本輪只模擬正式 Web Client 的欄位對應。
- External + In production 的網域驗證及 Supabase Custom Domain 成本保留為未來替代路徑資料，依使用者免費優先修正，現階段不調查、不執行。
- 切換新 Client 後，首次登入是否顯示新的 Google consent 畫面、既有 Supabase session 是否持續有效；應列入實際驗收，不得預判一定失效或一定不受影響。
- Client Secret 的回復保存方式與執行時可接受的切換窗口；秘密值只可安全保存在密碼管理器／受控秘密位置，不寫入文件或聊天。

**評估結論（INFERENCE）：**
- 「釋出一個 Project 名額」屬於潛在管理效益，但現階段未證明名額稀缺，且需真正刪除舊 Project 並等待 30 天，效益尚不能視為已實現。
- 對本案現有資源而言，單純將 Supabase Google OAuth Web Client 與 Maps／Translation API credentials 放在同一 Project，不會讓不同 API 的 quota 互相扣抵，也沒有證據顯示會增加現有 Maps API 的可用上限或實際請求量。
- 因此，不應將「不同 API quota 合併導致 Maps API 用量上升」列為本案合併的直接風險。成本控制仍應依 Maps 各 SKU 的 billable events 與對應 API quota 個別管理；同 Billing Account 跨 Project 的月度價格級距彙總則獨立考慮。
- 現階段仍需比較 Project 名額效益、OAuth 遷移風險、IAM／資源管理簡化程度，以及是否存在跨 API quota group 或組織層級限制。尚無足夠證據作出合併／維持分離的最終建議。

### 3.9 第八輪：經授權進入 Google Auth Platform 初始化精靈（2026-12-29）

**FACT — Maps Prod Start 入口與精靈實際欄位：**
- 使用者已明確授權「只初始化 Google Auth Platform，以便核對免費 Testing 模式實際欄位；不建立 OAuth Client、不更換 Supabase Provider」。本輪在 `keen-enigma-483806-i9` 的 Google Auth Platform 總覽確認「尚未設定 Google 驗證平台」，並點擊 `開始`（Start）。
- `Start` 開啟 `/auth/overview/create?project=keen-enigma-483806-i9` 的「建立品牌」精靈；目前停留在第一步，尚未完成精靈或提交設定。
- 第一階段顯示必填欄位：應用程式名稱、使用者支援電子郵件；並有「下一步」。支援信箱為帳戶選擇欄位，選單顯示目前登入帳戶可用的信箱及群組選項；本輪未選取。
- 精靈步驟標示為：1 應用程式資訊、2 目標對象、3 聯絡資訊、4 完成。DOM 中可見目標對象選項「內部」（目前停用）與「外部」；聯絡資訊含必填電子郵件地址欄位，說明為專案異動通知用途；另有必須勾選的「我同意《Google API 服務：使用者資料政策》」核取方塊，以及最終「建立」按鈕。
- 本輪未填入應用程式名稱、未選擇支援信箱／目標對象、未輸入聯絡信箱、未勾選政策同意、未按下一步或建立；沒有建立品牌設定、沒有儲存任何設定，也沒有建立 OAuth Client。Google Auth Platform 仍未完成初始化。
- 由於必須勾選政策同意，且需決定支援／聯絡信箱，不能把使用者對 `Start` 的授權擴大解讀為已同意政策條款或授權代填聯絡資料。此精靈目前尚未顯示完成後的 Testing／Scopes／Authorized domains 等頁面，因此這些實際欄位仍待核對。

**目前狀態與唯一 Next Move：**
- FREE-FIRST 模擬欄位與資料目的地已完成；實際精靈只確認到建立品牌第一步及後續步驟結構，尚未完成初始化。
- 下一步需使用者確認是否以目前登入 Google 帳戶作為使用者支援信箱與專案聯絡信箱，並明確同意勾選 Google API 服務使用者資料政策；取得確認後才可填寫並完成品牌初始化，再繼續核對 External + Testing、Data Access、Authorized domains 與 Verification 實際畫面。
- 仍禁止建立 OAuth Client、修改 Supabase Provider、按 Publish app、購買網域／升級方案、讀取或輸出任何 Client Secret／API Key。

## 4. 調查輪次更新紀錄

| 輪次 | 日期 | 範圍 | 結果 | 狀態 | 唯一下一步 |
|---|---|---|---|---|---|
| 1 | 2026-12-29 | Project 清單、Enabled APIs、Credentials、Auth Platform、Firebase Console、Billing link／總覽 | 取得 §3 所列直接畫面證據；Firebase 關聯及 OAuth 作用仍未確認 | 部分完成 | 盤點 repository 正式 OAuth Client ID／Firebase config／Maps key 引用位置，與 Console 遮蔽 client ID 比對；只讀取非 Secret 設定，絕不讀取 key 值。 |
| 2 | 2026-12-29 | Repository 認證初始化、OAuth 流程、Maps／Translation secret 引用及部署環境變數契約；以 Supabase connector 核對正式 Project 與 Edge Function | 確認前端以 Supabase URL／anon key 建立唯一 Supabase client；Google Login 透過 Supabase Auth `provider: google`，程式中未發現 Google OAuth Client ID 直接寫入。`travel-route`、`weather-forecast` 都讀取伺服器端 `GOOGLE_MAPS_API_KEY`；翻譯讀取 `GOOGLE_CLOUD_TRANSLATE_API_KEY`。Production build 只將 Supabase URL／anon key 注入 Vite build。Supabase connector 以 project ref `omnnmpcbcicpltkkobae` 讀回正式 Project `travel-companion-db`、region `ap-northeast-1`、狀態 ACTIVE_HEALTHY；Edge Function 清單確認 `travel-route` ACTIVE v32、`weather-forecast` ACTIVE v23。repository `.env` 的 hostname ref、正式歷史紀錄、Supabase project metadata 及 Edge Function 清單彼此吻合。尚未核對 Supabase Auth Google provider 的實際 Client ID 及 Edge secrets 的 metadata 對應。 | 部分完成 | 以 Google OAuth Client 的 redirect URI 及 Billing 關聯補充第三輪證據；下一步確認 Supabase Auth Google Provider 目前是否啟用及實際 Client ID 是否與此 Client 相同，另確認 Edge Secret 名稱存在性。 |\n| 3 | 2026-12-29 | Google OAuth Web Client 詳細設定、Cloud Billing account 關聯及指定期間費用報表 | 直接確認 `travel-companion-auth` 的已啟用 Web OAuth Client 最近使用日期為 2026-12-28，唯一 redirect URI 指向正式 Supabase Auth callback；Maps Prod OAuth 平台未設定。Billing account 只連結 Repair-Record-System 與 Maps Prod，Auth 專案未連結；Maps Prod 12 月篩選報表顯示無費用資料。2026-11 月合併發票的唯一明細是 Repair-Record-System Cloud Storage，不能代表 Maps Prod 使用量。Supabase Dashboard 目前要求重新登入，無法在此工作階段直接檢視 Auth Provider；未操作登入或取得帳密，亦未觸碰任何 Secret。 | 部分完成 | 使用者可在已登入 Supabase Dashboard 的工作階段核對 Google Provider 啟用狀態及遮蔽 Client ID；同一頁面核對 Edge Secrets 名稱是否存在（只看名稱，不顯示值）。 |

| 4 | 2026-12-29 | 正式 Supabase Auth Google Provider 與 Edge Function Secrets 交叉核對 | Supabase Google Provider `ENABLED`；Client ID 與 `travel-companion-auth` 的 Web OAuth Client 完全相同，callback URI 完全相同，Client Secret 非空且未揭露。正式 Edge Secrets 清單存在 `GOOGLE_MAPS_API_KEY`、`GOOGLE_CLOUD_TRANSLATE_API_KEY`；未讀取任何 Secret 值。Edge Functions 清單為 `travel-route` v32、`weather-forecast` v23。Dashboard 顯示 Supabase Free plan `Grace period is over`，提示專案可能因配額用盡而無法服務請求，需另查 Supabase billing/quota；不可誤認為 Google Cloud 費用。 | 完成（本輪 Next Move） | 綜合 Cloud OAuth／API／Billing 與 Supabase Auth／Secrets 的證據，評估是否維持兩個 Google Cloud Project 分離；不得修改任何設定或遷移資源。 |
| 5 | 2026-12-29 | OAuth 新 Client 必要欄位規格、Supabase callback／Provider 欄位、repository 登入流程及 Vite base path 對照 | 已確認 Web application、callback、基本 scopes 與欄位差異；當時正式 host、Supabase URL Configuration、Maps Prod Auth Platform 現況尚未讀取。 | 部分完成（歷史輪次） | 由第 6 輪接續補證。 |
| 6 | 2026-12-29 | Google 舊／新 Project Auth Platform 比較、舊 Client 欄位、正式 App origin、Supabase URL Configuration、production brand/domain verification 條件 | Maps Prod Auth Platform 尚未設定且無 OAuth Client；舊 Project 為 External + Testing、無 test users、僅基本 Sign-In scopes；舊 Client 只有 Supabase callback、沒有 JS origins。已確認正式 origin、Supabase Site URL／3 筆 Redirect URLs。Production 網域驗證與 Custom Domain 費用僅為替代路徑資料，不是免費優先方案。未建立 Client、未修改 Provider／Cloud 設定、未讀取 Secret。 | 部分完成（免費路徑另於第 7 輪修正） | 依使用者免費優先修正，停止 production publishing／付費網域調查，改以 External + Testing 基本 scopes 模擬欄位及資料目的地。 |
| 7 | 2026-12-29 | FREE-FIRST 新 Google Project 欄位模擬、Client ID／Secret 實際目的地、Supabase Auth 與 Postgres 資料表邊界 | 已整理 Audience External + Testing、基本三項 scopes、Branding 欄位候選、Web Client 類型／正式 origin／Supabase callback，以及新 Client ID／Secret 唯一填入 Supabase Auth → Google Provider 的對應。已核實不需新增 Postgres 欄位／資料表／Migration；`auth.users`／`auth.identities` 只在登入後由 Auth 自動建立身分紀錄。正式 Supabase Site URL／3 筆 Redirect URLs 不變；前端 `src/App.tsx` 不需修改。官方 Testing 基本 scopes 例外可讓一般 Google 帳號登入而不列 test users、不顯示測試警告、授權不七天到期。未建立 Client、未修改 Provider／Cloud 設定、未讀取 Secret。 | 完成（欄位模擬與目的地對照） | 第 8 輪已完成 Start 入口核對；下一步依第 8 輪記錄確認聯絡信箱與政策同意。 |
| 8 | 2026-12-29 | 經授權點擊 Google Auth Platform Start，檢查 Maps Prod 建立品牌精靈 | Start 已開啟建立品牌精靈；確認必填應用程式名稱、使用者支援電子郵件、目標對象、專案聯絡電子郵件，以及 Google API 服務使用者資料政策同意核取方塊。未填值、未選擇、未同意、未按下一步／建立；未儲存設定、未建立 OAuth Client、未修改 Supabase Provider。 | 部分完成（停在第一步，尚未初始化） | 使用者確認支援／聯絡信箱採用方式，並明確同意政策條款後，才完成品牌初始化，再核對 External + Testing、Data Access、Authorized domains 與 Verification。 |

## 5. 調查停止線與防失焦規則

1. 每輪只推進本文件 §4 的唯一 Next Move；不得同時展開 IAM、完整 Billing 歷史、其他 Project、AI 模型或 API 功能研究。
2. 新證據先記錄來源、日期、畫面／檔案路徑及完整性；再寫 FACT／INFERENCE／UNVERIFIED。抽查結果不得外推為全量結果。
3. 每輪結束立即更新本文件 §4 和索引。若沒有新證據，明確記錄原因及阻塞，不重複做相同檢查。
4. 對完整金鑰、Client secret、OAuth token、Firebase 使用者個資只記錄存在性、名稱、遮蔽 ID 或安全摘要，不複製值。
5. 發現旁支資訊時，僅記錄線索；只有它直接阻礙本輪 Next Move 時才檢查最小必要內容。
6. 所有修改 Cloud／Firebase 設定或遷移資源的作業均需另立實施計畫及明確核准。本文件不構成實際變更授權。

## 6. 唯一 Next Move

**下一步（受授權停止線阻擋）：** FREE-FIRST Testing 路徑的欄位模擬與 Client ID／Secret 目的地對照已完成。Maps Prod 的 Google Auth Platform 尚未初始化；Branding／Audience 只顯示 `Start`，Data Access／Verification 無法讀取。要取得新 Project 表單的實際必填欄位，必須先點擊 `Start` 初始化 Google Auth Platform，這已超出目前唯讀授權。未取得使用者明確核准前，停止於此，不點擊 Start、不建立 Client、不修改 Supabase Provider。

只有在 FREE-FIRST Testing 路徑的欄位要求逐項確認後，才整理「Google 新 Web Client 欄位 → Supabase Provider 只更換 Client ID／Secret → 實際登入驗收 → 回復」逐頁操作清單。Project creation quota、各 API quota／usage、Maps SKU 費用是後續獨立工作，不得因此偏離本輪 OAuth 欄位核對；不得發出可能計費的 API 請求。

目前不得修改 Google Cloud、Supabase、OAuth、API Keys、Secrets、IAM、程式或部署，也不授權移轉、刪除或重建資源；若日後建議變更，另立實施計畫並取得明確核准。
