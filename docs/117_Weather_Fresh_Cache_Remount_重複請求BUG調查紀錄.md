# BUG039：頁面重新掛載後 Weather fresh cache 仍重複呼叫 Edge Function

**發現日期：** 2026-11-30
**狀態：** 未修正；根因機制已由隔離測試重現；改善方案 Proposed，尚未核准實作
**關聯：** [ADR-002](decisions/active/ADR-002-card-save-screen-flicker.md)（母項索引／背景決策）；[ADR-002 新事件調查](decisions/active/ADR-002-V3.11.7-regression-investigation.md)；[2026-11-29 Weather cache 修正紀錄](decisions/active/ADR-002-2026-11-29-weather-cache-fix.md)
**唯一進度主檔：** 本文件。BUG039 的重現證據、實作步驟、測試結果與結案狀態只在本文件維護；ADR-002 僅提供索引連結，不複製進度。
**追蹤入口：** [BUG 修正紀錄](03_Bug修正紀錄.md)／[待辦事項](09_待辦事項_TODO.md)

## 1. 問題描述

頁面刷新或切換頁面造成 ItineraryPage unmount/remount 後，即使相同 Weather target 已有一般 fresh localStorage cache，重新掛載的 Weather Effect 仍會再次呼叫 Supabase Edge Function `weather-forecast`。

這是非功能性缺陷，主要表現為不必要的網路／資料庫讀取增加；目前沒有證據顯示它造成天氣資料錯誤或資料遺失。

## 2. 重現條件與證據

1. ItineraryPage 已針對目前啟用天氣卡片建立 Weather target signature；一般卡片資料變動不再單獨觸發 Weather Effect，但元件真正 unmount/remount 時 Effect 仍會執行。
2. `requestWeatherTargets()` 對相同目標的 in-flight request 有去重；已完成請求的結果不會形成跨 remount 的 completed-result suppression。一般 fresh／stale localStorage cache 亦不會阻止再次 `functions.invoke("weather-forecast")`。
3. 隔離 Vite SSR characterization：第一次 request 回傳 `fresh` 並寫入 localStorage 後，再對完全相同 target 呼叫第二次 request，實際 invoke 次數為 2；若預期 fresh cache 下第二次不再 invoke，該測試結果為 RED。這是一次性隔離實驗，尚未成為持久化 regression test。
4. `supabase/functions/weather-forecast/index.ts` 的一般授權請求每次 invoke 都會執行一次 `trips SELECT`；因此重複 invoke 可確認會增加 Trips DB read。
5. 是否進一步呼叫 Open-Meteo，仍取決於 Edge Function 端遠端快取、Lease 與 refresh eligibility；本缺陷不代表每次重複 invoke 都會觸發 provider HTTP request。
6. Interval 遠端快取的刷新判斷約為 6 小時；前端顯示用的 24 小時 fresh 判定不能直接當成 24 小時禁止請求的依據。

## 3. Route 排除結果

本次同一輪頁面重新掛載檢查中，Route 面板讀取已保存的 `travelToNext`，並由 `getSavedTravelEstimate()` 在本機檢查有效性；該函式本身不發出 Route API request。Android trace 未出現 `route_edge_request_started`，因此目前沒有證據顯示此 remount 會自動再次呼叫 Route Edge Function。

BUG039 僅追蹤 Weather 重複請求，不擴大到 Route 路徑閃跳或既有 Route 編輯保存問題。

## 4. 影響與分類

- **缺陷類型：** 重複請求／不必要的資源使用（非功能性 Bug）。
- **已確認影響：** 相同 target 在頁面 remount 後再次 invoke `weather-forecast`，且每次一般授權 invoke 都會增加一次 `trips SELECT`。
- **尚未確認：** 每次重複 invoke 是否會觸發 Open-Meteo、額外寫入快取或 Lease；不得由 Edge invoke 數量直接推定。
- **資料正確性：** 目前沒有證據顯示天氣資料錯誤或資料遺失。
- **嚴重度：** 尚未正式分級；先前討論的 P2 僅為候選，不視為已定案。

## 5. 與 2026-11-29 Weather cache 修正的界線

2026-11-29 修正已處理 terminal `refresh_stopped`、`long_range` 暫時快取及 Weather Effect dependency 放大問題，並通過當時的隔離測試與完整 production build。

BUG039 是不同的剩餘情境：一般 fresh localStorage cache 在頁面重新掛載後仍會再次 invoke。不得將 2026-11-29 已完成的修正誤判為未完成，也不得因 BUG039 尚未修正而重跑已通過的既有測試。2026-11-28 的 43 次 Save RPC 歷史事件已依使用者 2026-11-30 決定移出追查與阻塞；原始證據保留於 ADR-002 新事件調查紀錄供未來事件比對，不與 BUG039 合併。

## 6. 最小改善方向（Proposed，未核准實作）

僅評估對相同 Weather target 增加短時間 completed-result dedupe，涵蓋頁面 remount；target 欄位變更時仍允許立即請求。不得直接把 24 小時 display-fresh TTL 當成 request suppression TTL。

冷卻時間尚未定案。任何實作需保留：
- target 變更後立即重新請求；
- 冷卻到期後可再次請求；
- `waiting`／`unavailable` 的既有重試語意；
- `long_range` 與 `refresh_stopped` 的既有行為；
- 遠端刷新資格及約 6 小時 Interval refresh policy，不得被前端 24 小時顯示快取判定取代。

## 7. 後續處理步驟

### Step 1 — 建立持久化 RED regression

新增或擴充隔離動態測試，直接使用實際 `weatherForecastService` 模組與 synthetic Supabase invoke，至少驗證：
1. 第一次相同 target 回傳 fresh 並寫入 localStorage 後，第二次模擬 remount 不再 invoke；
2. target 的 card／date／place／arrival／departure 任一識別欄位改變時，立即允許新 invoke；
3. completed-result dedupe 到期後，相同 target 可再次 invoke；
4. `waiting`／`unavailable` 不被錯誤地套用成功結果抑制；
5. `long_range`／`refresh_stopped` 原有測試與行為維持。

在尚未實作前，應先確認新測試可因目前行為失敗（RED），且測試本身不連接正式 Supabase／Open-Meteo。

### Step 2 — 確認 suppression 邊界

依現有 Edge refresh eligibility 與前端 cache 語意，定義短時間去重的開始點、有效時間及 target fingerprint。不得先假設 60 秒或其他數值已獲驗證；應記錄選值理由及對 waiting／unavailable 的影響。

### Step 3 — 取得明確實作授權後才修改

本文件只建立追蹤與處理順序，不授權修改程式。取得明確授權後，才依 TDD 先完成 RED，再做最小修正，並執行專項測試、相關 verifier、ESLint、TypeScript 及適用的完整 build。

### Step 4 — 驗收與結案

確認同 target remount 不再產生多餘 Edge invoke；target 變更與 dedupe 到期仍能刷新；waiting／unavailable／long_range／refresh_stopped 行為未退化。另以實際請求證據確認 Edge invoke 與 provider refresh 的差異。未取得正式環境證據前，不宣稱正式流量已改善。

## 8. 已完成檢查與驗證基線（2026-11-30）

| 檢查 | 結果 | 證據界線 |
|---|---|---|
| `npm run test:weather-request-dedupe` | PASS | 既有測試；不涵蓋 BUG039 fresh-cache remount |
| `npm run verify:v3101-weather-forecast` | PASS | 既有 source／weather contract |
| `node --experimental-strip-types --no-warnings scripts/verify-itinerary-travel.mjs` | PASS | 已保存路線估算 helper |
| `node --experimental-strip-types --no-warnings scripts/verify-travel-route.mjs` | PASS | Route service／契約 |
| 相關 ESLint | PASS | 本輪已執行的相關檔案 |
| `git diff --check` | PASS | 本輪檢查時的工作樹 |
| fresh-cache remount 隔離 characterization | FAIL（預期 RED） | 實際 invoke 2 次；尚未建立持久化 regression |
| 完整 production build | 未執行 | 本輪未修改程式 |

## 9. 明確排除與安全邊界

- 本次未修改程式、測試、Edge Function、DB schema／RPC、正式資料、Secrets 或部署設定。
- 不以 BUG039 解釋 2026-11-28 的 43 次 Save RPC；該事件已列為歷史，不再追查或阻塞。
- 不重跑已完成的 T0–T8 連線風暴隔離測試，也不擴大正式資料庫查詢時間窗。
- 不將 Route 路徑閃跳、Route estimate invalidation、Other Info 或 Checklist hydration 問題併入 BUG039。
- 未經明確實作授權，不修改任何程式碼。
