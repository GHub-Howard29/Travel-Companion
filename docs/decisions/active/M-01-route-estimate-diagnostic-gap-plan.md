# M-01 — Route Estimate 診斷缺口修改範圍與 TDD 驗收計畫

- **文件狀態：** Proposed；等待 DIAG-01 整合審查，尚未核准實作。
- **所屬主線：** M（Map）／M-01-D、M-01-E。
- **建立日期：** 2026-12-03。
- **工作基準：** Travel-Companion `develop`；本機工作樹可能包含其他工作線變更，實作前須重新讀取最新程式與文件。
- **目的：** 將目前 Route Estimate 端點身分、連續保存 context 與 Estimate 欄位比對的診斷缺口，整理成可由 DIAG-01 審查的有限修改包及可執行 TDD 驗收條件。
- **核准邊界：** 本文件只作範圍與驗收提案，不授權修改程式／測試、部署、資料庫、Secrets、Edge Function 或 Git commit／push。DIAG-01 整合審查及使用者另行授權前，不開始實作。

## 1. 背景與證據基準

### 1.1 已有操作證據

2026-12-02 V3.11.17 Android PWA Route 診斷 Session：

- Session：`2452f067-f811-45ab-be4f-f8d489ea33c4`；371 events；persisted 371；write failure 0；dropped 0；`rejectedFieldCount=764`，故 integrity incomplete。
- 四次 Route Estimate Save 均可透過相同 `operationRef` 對應 Trip Editor Save RPC，並取得 `rpcOperationId`；四次 RPC 均 `saved=true`，版本依序 6→7、7→8、9→10、10→11。
- 四筆 Route save cloud result 均為 `cloudSynced=true`、`readbackObserved=false`；本 Session 沒有 estimate-specific hydration/readback event。版本讀取事件只讀 version／updated_at，不代表 Estimate 欄位已讀回。
- 90 筆 `saved_estimate_validation` 中有 86 valid、4 missing。六個 opaque ref 原先放在 domain data，與 DIAG-01 要求 refs 放在 v2 envelope 的規則不符；這是已知診斷欄位拒收來源之一。其餘 rejected fields 不得推定屬於同一原因。
- **已落地（本次提交範圍）：** `getSavedTravelEstimate()` 的 `saved_estimate_validation` 已將 estimate owner 的 origin card/place opaque refs 放至頂層 `cardRef`／`placeRef`；`recordRouteDiagnosticEvent()` 已接受 envelope `refs`，將 refs 納入 dedupe signature，並從 domain data allowlist 移除六個舊 opaque-ref 欄位。Recorder persistence／JSON export regression 與 source contract verifier 已涵蓋此既有行為。使用時機：診斷 Session 有效，且既有 `getSavedTravelEstimate()` 執行 saved estimate eligibility validation 時；診斷關閉或沒有 active Session 時，Recorder 不寫入事件。舊 V3.11.17 JSON 不會回補。
- **與本計畫的重疊界線：** 上述既有修正已處理 validation event 的 origin owner refs 與通用 envelope refs 接收／去重，不再列為 M-D1 待實作。它沒有產生 Estimate origin／destination 成對 observation，也沒有補齊五種 Save caller 的 endpoint pairing；M-D1 剩餘提案只限該端點成對觀測及 caller matrix。

### 1.2 已核對程式位置

| 檔案 | 現況／缺口 | 本計畫用途 |
|---|---|---|
| `src/components/ItineraryPage.tsx` | `createRouteEstimateSaveDiagnostic` 目前只接收 originCardId；有 manual-save、card-save-auto-route、card-delete-auto-route、copy-cards-auto-route、time-adjustment 五種呼叫來源。 | 傳遞 estimate 的 origin／destination 端點資訊，產生一對 endpoint observation。 |
| `src/hooks/useTripWorkspace.ts` | `routeEstimateReadbackContextRef.current = routeEstimateDiagnostics` 每次 Save 覆寫前一批 context。 | 在同一 runtime 累積尚未由既有 Cloud hydration 核對的 context，並按 Trip／estimate 身分管理。 |
| `src/hooks/useTripWorkspace.ts` | `routeEstimateMatchesDaysData` 目前只核對 origin card、mode、durationSeconds、distanceMeters。 | 擴充 Estimate persistence equality 的完整比較基準。 |
| `src/utils/itineraryTravel.ts` | `getTravelNodeIndexes`、`getTravelSegmentsNeedingEstimate` 以旅行節點建立相鄰路段；`getSavedTravelEstimate` 核對 origin／destination keys、expiry、Transit departure basis。 | endpoint 來源須沿用旅行節點定義，不得以陣列下一個 item 代替 destination。 |
| `src/types/trip.ts` | `SavedTravelEstimate` 欄位包含 mode、durationSeconds、distanceMeters、originKey、destinationKey、queriedAt、expiresAt、departureTimeBasis、transitDaytimeFallback、transitVehicle。 | equality 欄位候選來源；哪些欄位屬持久化相等契約，須由 DIAG-01 明確確認。 |
| `src/utils/temporaryRouteDiagnostics.ts` | v2 envelope 支援 top-level opaque refs；domain data 使用 typed allowlist。 | endpoint refs 僅進 envelope；不得放寬任意字串白名單。 |
| `scripts/test-weather-diagnostic-recorder.mjs` | 既有 Recorder persistence／export 測試已有 Route validation opaque-ref regression。 | 延伸 endpoint pair 的持久化、匯出及隱私測試。 |
| `scripts/verify-temporary-route-diagnostics.mjs` | 既有 Route 診斷 source contract verifier。 | 延伸端點事件 wiring、欄位位置及禁止額外遠端讀取的靜態契約。 |

## 2. 修改範圍

本計畫只提議三個工作包：M-D1、M-D2、M-D4。三者皆只改善診斷證據，不得改變 Route／Trip 保存產品行為。

### M-D1 — Route Estimate 起訖點 opaque refs

**目的：** 讓每筆 Estimate 的起點與終點都能透過 DIAG-01 v2 envelope 的匿名化 refs 辨識，避免只知道 Estimate owner（origin），無法確認 endpoint pair。

**提議修改：**

1. 在 Estimate materialization 時，保留現有隨機 `estimateRef`／`correlationId` 關聯，並將起點與終點 card/place 的 opaque refs 帶入 Save diagnostic context。
2. 對每個 Estimate 記錄兩筆 endpoint observation，例如共用 event `route_estimate_endpoint_observed`，以固定 enum `endpointRole=origin|destination` 區分端點。
3. envelope 使用既有 `estimateRef`、`correlationId`、`operationRef`、`tripRef`、`cardRef`、`placeRef`；所有 raw Card ID、Place ID、place key、地址及 Estimate 內容不得放入 domain data 或匯出 JSON。
4. 五種既有 Save caller 均須提供正確的起訖點。卡片複製、刪除及時間調整等情境，destination 必須由相鄰旅行節點關係取得；不得使用陣列中下一個 item 的簡化假設。
5. opaque ref 生成不可用時，不得以業務 ID、hash 或固定字串代替；依 DIAG-01 表示 coverage 不完整或不輸出該 ref。

**不包含：** 不修改 Route estimate 計算、相鄰路段決策、cache、Provider fetch、保存 payload 或共用 envelope schema。

### M-D2 — 同一 runtime 內累積多筆 Save readback context

**目的：** 避免連續保存多筆 Estimate 時，後一次 Save 將前一次尚待核對的 context 覆寫，導致同一次既有 Cloud hydration 最多只能比對最後一批。

**提議修改：**

1. 將單一陣列覆寫行為改為以 Trip 與 runtime `estimateRef` 為識別的 context 累積／去重機制。
2. 同一 Trip 多次 Save 的待核對 Estimate 必須同時保留；不同 Trip 的 context 不得交叉。
3. 只有對應 Trip 的既有正常 Cloud hydration，或既有 Save error recovery readback 真正取得 Cloud snapshot 後，才可消費該次可核對 context。
4. local-only save、離線、Cloud snapshot 缺失、Cloud read 失敗、Trip 不符、stale revision 或其他未完成 hydration，不得清除未核對 context。
5. 同一 runtime context 的生命週期在 DIAG-01 定義範圍內管理；不得為了跨 runtime 保留而存入 LocalStorage、IndexedDB、DB 或新的遠端位置。

**不包含：** 不改 Save 排程、Pending、CAS、Lease、Trip load 次數或 Cloud read 策略；不新增成功後 Readback。

### M-D4 — Estimate persistence equality 完整性

**目的：** 既有 Cloud hydration／既有 error-recovery readback 發生時，避免僅比較 origin card、mode、duration、distance 就宣稱 Estimate 相同。

**提議比較欄位：**

| 欄位 | 比較目的 | 審查狀態 |
|---|---|---|
| Origin card／destination card opaque refs | 確認被比對的是同一匿名化路段 | Proposed |
| originKey／destinationKey | 確認保存的起訖地點 key 相同 | Proposed |
| mode | 確認交通方式相同 | Proposed |
| durationSeconds／distanceMeters | 確認估算結果相同 | Proposed |
| expiresAt | 確認保存的有效期限欄位相同 | Proposed |
| departureTimeBasis | 確認 Transit 估算依據的出發時間相同 | Proposed |
| queriedAt | 是否屬於持久化 equality 的必要欄位 | **待 DIAG-01 定義** |
| transitDaytimeFallback／transitVehicle | 是否屬於 equality，或只作額外 provenance | **待 DIAG-01 定義** |

**比較語意：**

- 將「保存內容 equality」與「當下仍可使用（expiry validity）」分開。Estimate 在保存後自然過期，仍可能是保存內容相同；不得把過期直接判成持久化 mismatch。
- 所需 baseline 或 endpoint identity 不完整時，輸出 `comparisonAvailable=false`／UNKNOWN，不得以缺欄位推定 mismatch。
- 只有同一 runtime context 與實際既有 Cloud snapshot 可建立可靠配對時才計算 equality；不以估算內容 hash、時間接近或跨 reload 固定 ID 假配對。
- Cloud hydration source（Cloud／Local／Pending override）與 Estimate equality 必須分開判讀；選擇 Local 或 Pending 不得稱為 Cloud 已被 UI 採用。

## 3. TDD 測試與驗收條件

測試順序遵循 Red → Green → Refactor。此節是待審的驗收規格，不代表本輪已執行測試。

### T1 — M-D1 endpoint envelope 與匯出隱私

**目標程式：** `ItineraryPage.tsx`、`temporaryRouteDiagnostics.ts`。

先建立失敗測試，再實作：

1. 一個 Estimate 產生 origin、destination 各一筆 endpoint observation；兩筆都帶相同 estimateRef／correlationId／operationRef。
2. origin event 的 envelope `cardRef`／`placeRef` 指向 origin；destination event 指向 destination。
3. domain data 只含允許的 `endpointRole` 等固定 enum／安全欄位；不得包含 raw cardId、placeId、originKey、destinationKey、address、coordinate 或 estimate payload。
4. IndexedDB persisted event 與 JSON export 均保留 envelope refs；有效 refs 不增加 rejectedFieldCount。
5. dedupe 不得將同一 Estimate 的 origin 與 destination 合併成同一事件；重複相同端點才依既有規則去重。
6. estimateRef／opaque ref 無法取得時，不產生假值；結果標示 coverage incomplete 或依 DIAG-01 決議省略。

**PASS：** 上述正／負向案例全數通過，匯出 JSON 無敏感原始識別資料，Recorder integrity 對有效 refs 不產生額外 rejected fields。

### T2 — M-D1 五種 caller 的 endpoint pairing

**目標程式：** `ItineraryPage.tsx`、`itineraryTravel.ts`。

1. manual-save、card-save-auto-route、card-delete-auto-route、copy-cards-auto-route、time-adjustment 均可取得正確的 origin／destination pair。
2. 行程中插入不納入交通計算的卡片時，destination 仍為下一個有效旅行節點，不是陣列下一筆。
3. 刪除中間旅行節點後，配對結果符合既有 `getTravelSegmentsAfterDeletion`／相鄰旅行節點語意。
4. 航班連接、地點未確認、沒有 Estimate 或 caller 未採用結果時，不得建立錯誤 endpoint pair。
5. 同一 origin 有上下兩段 Estimate 時，兩組 endpoint refs 不得互相混淆。

**PASS：** 五種 caller matrix 全數有正確端點配對；既有 Route 計算／相鄰路段結果完全不變。

### T3 — M-D2 多次 Save context 累積與隔離

**目標程式：** `useTripWorkspace.ts`。

1. 同一 Trip 連續 Save Estimate A、B、C，尚未 hydration 時，三筆 context 均存在，不因後續 Save 覆寫。
2. 同一 Estimate 重複進入同一保存批次時，依 estimateRef 去重，不產生重複比對。
3. Trip A、Trip B 分別有未核對 context；讀取 Trip A 不得清除或驗證 Trip B。
4. 既有 Cloud hydration 成功並提供 snapshot 時，僅核對該 Trip 且仍可配對的待驗 context；每筆結果與對應 Estimate 一致。
5. local-only save、offline、Cloud read failure、snapshot null、stale revision、切換 Trip 或失去 Session 時，不得錯誤消費尚未核對 context。
6. 同一 context 被同一 hydration 重複觸發時不得重複輸出相同 verification 結果。
7. runtime 結束後 context 不存在；不嘗試從新 runtime 的空 context 推導 mismatch。

**PASS：** 同一 runtime 多筆 context 可累積、隔離、精確消費；未匹配項目保留或依明確生命週期結束，不發生跨 Trip 誤配或 false PASS。

### T4 — M-D4 欄位 equality 與未知狀態

**目標程式：** `useTripWorkspace.ts`，必要時抽取純 comparison helper。

1. 所有 DIAG-01 確認屬 equality 的欄位完全相同時，結果為 matched。
2. 分別只變更 origin identity、destination identity、originKey、destinationKey、mode、duration、distance、expiresAt、Transit departureTimeBasis 時，對應差異可被識別為 mismatch。
3. expiresAt 已經過期但保存欄位一致時，content equality 仍可為 matched；另行標示 expiryValid=false。
4. 缺 baseline、端點 ref、必要比較欄位或 Cloud snapshot 時，結果為 comparison unavailable／UNKNOWN，不得降格當作 mismatch。
5. Cloud／Local／Pending override hydration source 獨立保留，不得因 Estimate equality matched 就改寫成 Cloud source。
6. queriedAt、transitDaytimeFallback、transitVehicle 的比較依 DIAG-01 審查定義；未定義前不可自行列為 PASS 必要欄位。

**PASS：** equality、mismatch、expired-but-equal、unknown、hydration source 分離案例全數通過；未確認欄位不得以推測納入正式比較契約。

### T5 — 與現有診斷及產品行為整合

**目標測試：** 既有 Recorder、Route 與 Itinerary 驗證入口。

1. `scripts/test-weather-diagnostic-recorder.mjs`：既有測試已涵蓋 `saved_estimate_validation` 的 origin owner envelope refs 持久化／export／privacy；本計畫若核准 M-D1，只新增 endpoint pair observation 的 persistence／export／dedupe／privacy 案例，不重複測試既有 origin owner 修正。
2. `scripts/verify-temporary-route-diagnostics.mjs`：既有 source contract 已驗證 `saved_estimate_validation` 將 origin `cardRef`／`placeRef` 放在 envelope；本計畫若核准 M-D1，只新增 endpoint event wiring 與五種 caller pairing 的契約檢查，不重複既有 refs 位置斷言。
3. `scripts/verify-travel-route.mjs`：確認 Route request／Edge／Provider 原有流程及行為契約未改變。
4. `scripts/verify-itinerary-travel.mjs`、`scripts/verify-itinerary-order.mjs`、`scripts/verify-v31012-itinerary-sync.mjs`、`scripts/verify-v370-time-adjustment.mjs`：確認 validity、相鄰節點、merge、時間調整既有規則不變。
5. 相關動態測試必須以 mock／fixture 驗證 context 和 hydration 判斷；不得為測試新增正式環境讀取、額外 Provider fetch 或真實資料寫入。
6. 全套驗證必須確認診斷 Session 關閉時無新增診斷資料或 correlation metadata，產品輸出與 Route request 數量不變。

**PASS：** 相關動態測試、既有 regression、TypeScript、lint、production build、docs links 及 `git diff --check` 全數通過；未引入遠端呼叫或產品行為差異。

## 4. 明確排除項目與跨文件約束

### 4.1 M-D3 — 跨完整 runtime reload baseline 持久化（排除）

- 不將 routeEstimateReadbackContext 存入 LocalStorage、IndexedDB、Supabase DB 或其他遠端儲存。
- 不以 fingerprint、estimate payload hash、card/place 業務 ID 或時間近似跨 runtime 假配對。
- 完整 runtime reload／PWA restart 後沒有 baseline 時，結果為 comparison unavailable／UNKNOWN；不得判 mismatch 或 PASS。

### 4.2 成功 Save 後新增 Cloud readback（禁止）

依 DIAG-01 §11.6：

- 不新增 targeted version RPC、DB query、RPC、Provider fetch 或成功 Save 後 Readback。
- 只觀察既有正常 Trip load／Cloud hydration，以及既有 Save error recovery readback。
- 正常 Save RPC 成功但本次沒有既有 Cloud hydration 時，只可記 Save acknowledged／cloudSynced 狀態；readback 保持 not observed／unknown，不得為了取得 PASS 主動讀取。
- 不增加 Trip reload、Workspace hydration、Edge invocation、Provider request 或任何業務呼叫次數。

### 4.3 不在本計畫範圍內

- 不修改 Route estimate eligibility、計算、cache、TTL、Reservation、query slot、Provider fallback、Retry、UI、Pending、CAS、Lease 或 Trip save 業務流程。
- 不修改資料庫、migration、RPC、trigger、cron、Secrets、Edge Function 部署或 Supabase 權限。
- 不回頭重做已 PASS 的新增卡片／刪除中間卡片案例。
- 不處理 M-01 歷史 V3.11.16 操作無法回溯歸屬的問題；不得將新增診斷設計寫成歷史證據補齊。
- 不把本計畫或診斷程式完成解讀為 M-01 根因確認、M-01 PASS 或 M-02 啟動條件成立。

## 5. DIAG-01 整合審查清單

以下項目請 DIAG-01 明確回覆，整合後才可形成實作基準：

1. **Endpoint event contract：** 是否接受單一 `route_estimate_endpoint_observed` event + `endpointRole` enum；opaque refs 僅用既有 envelope 欄位。
2. **Estimate equality contract：** `queriedAt`、`transitDaytimeFallback`、`transitVehicle` 是否列入 content equality，或僅作 provenance。
3. **Context lifecycle：** 同一 runtime 中的多批 Estimate context，是否以 Trip + estimateRef 作唯一去重／配對鍵；對不可配對項目的保留／清除條件。
4. **Hydration semantics：** 只在既有 Cloud snapshot 真正被讀取時執行比較；Cloud／Local／Pending source 與 persistence equality 分離。
5. **Missing baseline semantics：** 是否以 `comparisonAvailable=false`／UNKNOWN 統一表達；確認不把 unknown 轉成 mismatch。
6. **TDD coverage：** 確認五種 caller 的 endpoint pairing、multi-save、Trip isolation、expiry/content equality、privacy/export regression 已足夠，且不需額外遠端 read。
7. **Scope guard：** 確認 M-D3 與成功 Save 後新增 readback 明確排除，不與 DIAG-01 §11.6 衝突。

## 6. 實作前置與交付順序（待審）

DIAG-01 接受本計畫並由使用者另行授權後，建議依下列順序執行：

1. **T1／T2：** 先建立 endpoint envelope 與五種 caller pairing 失敗測試，再補 implementation。
2. **T3：** 建立多次 Save、Trip 隔離及 hydration 不消費錯誤 context 的失敗測試，再調整 context lifecycle。
3. **T4：** 依 DIAG-01 最終 equality 欄位契約建立純函式 comparison tests，再整合至既有 hydration/readback。
4. **T5：** 執行既有 Route／Itinerary／Recorder regression、完整 build 與文件連結檢查。
5. 僅回報本機實作／測試結果；部署、commit／push 及其他正式環境操作須各自依授權邊界處理。

## 7. 文件來源

- `docs/decisions/README.md`：W／M／S／T 主線狀態及 DIAG-01 統合入口。
- `docs/decisions/active/M-01-map-route-request-validity-persistence.md`：M-01 A–E 狀態、2026-12-02 V3.11.17 實機證據及 M-01-D／E BLOCKED 結論。
- `docs/decisions/active/M-01-map-route-diagnostics-design.md`：Route 診斷既有設計與 §15.3 本機 sanitizer 欄位修正。
- `docs/decisions/active/DIAG-01-shared-diagnostics-architecture.md`：尤其 §11.6 額外遠端讀取禁止、§11.7 階段結果語意、§12.3 Route 專屬驗收、§14 禁止事項。
- `docs/08_開發規範.md`：決策索引、階段進度文件及 Proposed／Accepted 邊界。
- `src/components/ItineraryPage.tsx`：Estimate materialization 與五種 Save caller。
- `src/hooks/useTripWorkspace.ts`：Save context、readback／hydration 比對及 cloud/local 狀態。
- `src/utils/itineraryTravel.ts`、`src/types/trip.ts`：相鄰旅行節點及 SavedTravelEstimate 欄位契約。
- `src/utils/temporaryRouteDiagnostics.ts`：v2 envelope、opaque refs 與 typed data sanitizer。
- `scripts/test-weather-diagnostic-recorder.mjs`、`scripts/verify-temporary-route-diagnostics.mjs`、`scripts/verify-travel-route.mjs`、`scripts/verify-itinerary-travel.mjs`、`scripts/verify-itinerary-order.mjs`、`scripts/verify-v31012-itinerary-sync.mjs`、`scripts/verify-v370-time-adjustment.mjs`：既有 TDD／regression 驗證入口。

---

## 8. 本次文件工作紀錄

- **2026-12-03：** 已依本機 develop 的 M-01 主檔、DIAG-01、Route 診斷設計及實際程式入口整理本計畫。
- **本次狀態：** Proposed，待 DIAG-01 整合審查；尚未實作、尚未執行本計畫測試、尚未部署、尚未 commit／push。
- **M-01 狀態：** M-01-D／M-01-E 仍 BLOCKED；本計畫完成不改變主線調查狀態。
