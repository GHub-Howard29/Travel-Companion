# DIAG-01 — Weather／Route／Trip Editor 共用診斷架構統合設計

- **文件狀態：** 部分 Accepted（2026-12-01）：共用事件格式／識別碼、診斷開關主動啟動 Session、Session 與 Recorder 完整性、隱私保護、UI 階段語意、Route 診斷記錄受 Session 控制、JSON body correlation、Google Provider attempt 計數及不主動讀取 Billing 已核准；Edge log 實際保留／取樣／查詢完整度仍待核對。**本核准不包含程式實作、測試或部署授權。**
- **版本基準：** Travel-Companion V3.11.14
- **目的：** 統合 W-01、M-01、T-01 三份獨立診斷設計，定義可共用的 Session、事件封套、識別碼、Recorder、匯出、資料安全及完整性契約；保留各領域必要的專屬事件與判讀語意。
- **設計範圍：** 前端本機診斷、既有 Edge structured logs、跨層 correlation、JSON export、測試與驗收。
- **不包含：** Weather／Route／Trip Editor 根因調查、產品行為調整、診斷程式實作、測試執行、DB／RPC／Secrets 修改、Edge 部署、正式環境讀取策略變更、Git commit／push。
- **授權邊界：** 本文件包含已 Accepted 的診斷設計契約及仍待核對的 Edge log 可用性；Accepted 僅代表設計定案，不構成埋點、程式修改、測試、部署或正式資料操作授權。前端／Edge 實作、測試及正式 Edge 部署仍須另行核准。

---

## 1. 統合輸入與審查原則

### 1.1 三份領域設計

| 領域 | 原始設計文件 | 領域診斷責任 |
|---|---|---|
| Weather | [W-01 Weather 診斷補強設計](W-01-weather-diagnostics-design.md) | 同一卡片 target 從保存、Effect、Cache、Edge／Provider、State 到 DOM 顯示；包含 Trip／PWA lifecycle 與 `showWeather` provenance |
| Route | [M-01 Route 端到端診斷補強設計](M-01-map-route-diagnostics-design.md) | 前端 request、Edge action、Cache／Reservation、每次 Provider fetch、Estimate lifecycle、Save／Cloud readback |
| Trip Editor | [T-01 Trip Editor 保存診斷補強設計](T-01-trip-editor-save-diagnostics-design.md) | 一次 submit 的 Lease、Metadata CAS、Participant hydration、Version、Save RPC、Readback、Pending revision、local／cloud／UI 結果 |

三條線的問題定義及調查依賴仍以 `docs/decisions/README.md` 與 ADR-002 §13／§14 為準。本文件只統合診斷架構，不改變 W／M／T 各自獨立調查、BLOCKED、PASS 門檻或流水號順序。

### 1.2 統合時不得折疊的語意

1. Weather 的 target、Route 的 request／provider attempt、Trip Editor 的 save operation 是不同計數單位。
2. 一次使用者操作可以包含多個 request；一次 Edge request 可以包含多個 target；一次 Route request 可以包含多次 Provider fetch。
3. Local save、Pending 建立、Metadata CAS、Save RPC acknowledgement、Cloud readback、React State commit、DOM render 是不同完成階段。
4. 「沒有找到事件」不等於「階段沒有發生」。必須同時檢查 Session 是否啟動、事件是否截斷、寫入是否失敗、Edge log 是否完整。
5. 診斷只觀測既有流程，不改變 Cache、Lease、CAS、Retry、Eligibility、Provider dispatch、Save 或 UI 業務行為。

---

## 2. 現況核對與跨線差異

### 2.1 既有 Recorder 的已確認狀態

目前唯一前端診斷承載位於 `src/utils/temporaryRouteDiagnostics.ts`：

- IndexedDB：`travel-companion-route-debug`，`events`／`sessions` stores，DB version 1。
- LocalStorage 僅保存 active／last session marker。
- Session event 外層目前包含 IndexedDB key `id`，以及 `sessionId`、`eventId`、`timestamp`、`epochMs`、`event`、`traceId`、`data`。
- 每 Session 上限為 10,000 events。
- 事件以非同步 `writeQueue` 寫入；業務呼叫不等待每筆 IndexedDB 寫入。
- `SAFE_DIAGNOSTIC_KEYS` 是全域 key allowlist；`sanitizeData` 另以通用字串規則排除 Email、URL、UUID，但沒有逐欄位 enum／值域驗證。
- `eventCount` 在事件排入 queue 時先遞增；匯出時另以 IndexedDB 實際資料筆數計數。
- 寫入失敗目前只保留 `lastWriteError`；Stop／Export 等待 queue 後若有錯誤便 throw，不會輸出可辨識為 partial 的 JSON。
- 現有 `createId()` 在 `crypto.randomUUID()` 不可用時會退回 `debug-...` 字串；此 fallback 不保證符合 UUID v4。
- Entity ref（card／place）目前由記憶體 Map 建立，未持久化跨 reload 的原始 ID 對照。
- Session metadata 目前包含完整 userAgent、platform、language、timezone 及 standalone；這些欄位不在三份領域設計的最小事件白名單中，需納入匯出隱私審查。

以上為現況，不代表所有既有行為都應原樣延續。

### 2.2 三份設計的主要差異

| 主題 | W-01 | M-01 | T-01 | 統合方向 |
|---|---|---|---|---|
| 父層操作 ID | `operationRef` | `routeBatchId` | `parentOperationId`，原提案放在 `traceId` | 統一為頂層 `operationRef`；領域名稱只作語意別名 |
| Request correlation | `correlationId` | `routeTraceId` | 不另設 request ID | 統一為頂層 `correlationId`；每個邏輯 request 獨立 |
| Effect／target | `effectRef`、`generation`、`targetRef` | 無 Weather target 概念 | 無 | 保留 Weather 專屬欄位 |
| Edge／Provider | `providerGroupRef`、既有 Open-Meteo attempt | `edgeRequestId`、`providerAttemptId` | 無新增 Edge log | 共用欄位容器，保留不同 Provider 的領域語意 |
| Save RPC | `operationRef` 僅作父層關聯，不代替 RPC ID | `saveOperationId` | `saveRpcOperationId` | 統一為 `rpcOperationId`，必須等於實際 RPC `p_operation_id` |
| Pending | 保存／rebase 結果 | Pending／Cloud sync state | `pendingRevisionId` | 保留 T 專屬頂層 `pendingRevisionId` |
| 匯出版本 | 明確建議 schemaVersion 2 | 每筆事件提議 schemaVersion | v1 optional 欄位或 v2 尚待決定 | 建議 Export v2，並建立 v1／v2 相容讀取驗證 |
| 事件命名 | `weather_*` | 多數 `snake_case` | `trip_editor.*` | 新事件採 domain 欄位＋一致命名規則；舊事件名稱不改寫 |
| 診斷完整度 | write count／truncated／integrity | queue／truncated／missing logs | writeError／queueDrained／eventChainComplete | 統一 Session integrity，不把領域結果與 Recorder 健康混為一談 |

---

## 3. 共用架構與責任邊界

### 3.1 資料流

```mermaid
flowchart LR
  A["Weather／Route／Trip Editor"] --> B["共用前端 Diagnostic API"]
  B --> C["Typed allowlist + sanitizer"]
  C --> D["既有 IndexedDB Session／events"]
  D --> E["既有 VersionInfo 匯出入口"]
  E --> F["JSON Export v2"]
  A --> G["既有 Edge Function"]
  G --> H["既有 Structured Logs"]
  F -. "opaque IDs 精確關聯" .-> H
```

### 3.2 各層責任

| 層 | 共用責任 | 不負責 |
|---|---|---|
| 前端共用 Recorder | Session、事件封套、ID 欄位、白名單、queue、完整度、JSON export | 不做網路請求、不寫產品資料、不呼叫 Supabase |
| Weather domain | target／Effect／cache／response／State／DOM／showWeather 事件 | 不重新設計 BUG039 fresh-cache remount 去重 |
| Route domain | route request／Edge／Cache／Reservation／Provider attempt／Estimate／保存讀回事件 | 不把 fetch 數當成 Google billable count |
| Trip Editor domain | submit／Lease／CAS／hydration／Version／Save RPC／Pending／UI 事件 | 不借用 Route／Weather trace 代替 Save operation 證據 |
| Edge Functions | 各自記錄最小必要 ingress、stage、cache、provider、result 等 structured logs | 不接收 sessionId、不建立診斷資料庫、不自動上傳前端 Session |
| 匯出使用者 | 匯出本機 Session；需要時另行取得對應 Edge logs | 不假設 JSON 內含完整 Edge logs |

**唯一儲存原則：** 前端沿用現有 IndexedDB database、object stores、Session marker 及 VersionInfo 匯出入口；不建立第二套 Recorder、第二個診斷 DB、localStorage event queue、遠端 log aggregation service 或 Supabase 診斷資料表。

### 3.3 Recorder 命名與相容性（保留既有行為已核准）

目前模組路徑及 API 名稱偏 Route。統合設計建議：

- 暫時保留 `src/utils/temporaryRouteDiagnostics.ts` 路徑及既有 Route API，避免把文件設計擴張成無必要的檔案搬移。
- 在同一 Recorder 內提供 domain-neutral 的事件寫入契約；既有 `recordRouteDiagnosticEvent` 作為相容 wrapper。
- 新增的 Weather／Route／Trip Editor 事件共用同一 Session 與 queue；不得建立各自的 IndexedDB store 或匯出流程。
- **ADR-005 S4 相容限制：** BUG039 既有去重、Weather cache 行為、PWA bundle diagnostics snapshot、VersionInfoModal 固定入口及 super_admin 權限 gate 均維持不變；本設計不得藉由共用 Recorder 擴大或改寫上述已核准行為。若實作共用封套必須改動 BUG039 記錄引擎或 PWA export snapshot，須另行提出範圍與相容性核准。
- 是否日後更名模組，與本次診斷架構無關，不列入本次設計或實作範圍。

---

## 4. 共用 Session 契約

### 4.1 Session 範圍

- 一次使用者手動啟動的 Diagnostic Session 可同時包含 `diagnostics`、`weather`、`route`、`trip_editor` 多個 domain。
- `sessionId` 只留在本機 Session／Export，不傳給 Edge，不放入 Trip、Card、Pending 或其他業務資料。
- Session 可跨一般 reload／PWA restart 延續；新 JS runtime 必須建立新的 `bootRef`，不得假設舊 React State 或記憶體 Map 仍存在。
- Session 不自動啟動；沒有 active Session 時，不得宣稱取得完整前端診斷覆蓋。
- Session 啟動前不可補記歷史事件；沒有診斷覆蓋的時間區段標示為 unavailable／not_observed。

### 4.2 Session 基本欄位

建議保留既有欄位並新增：

| 欄位 | 用途 |
|---|---|
| `sessionId` | 本機 Session 隨機識別碼 |
| `appVersion`、`gitCommit` | 確認診斷對應版本 |
| `startedAt`、`stoppedAt`、`status` | Session lifecycle |
| `attemptedEventCount` | 已交給 Recorder 的事件數 |
| `persistedEventCount` | IndexedDB 實際讀回的事件數 |
| `writeFailedCount` | 已觀察到的事件寫入失敗數 |
| `droppedEventCount` | 因 event limit 等明確原因未接受的事件數；若跨 runtime 無法完整計數，標示 count completeness |
| `truncated` | 是否因上限或事件遺失而截斷 |
| `integrity` | Export 前的完整度摘要 |
| `device` | 僅允許經核准的粗粒度裝置資訊 |

### 4.3 裝置資訊隱私

現有 Session 會匯出完整 userAgent、platform、language、timezone。建議新 Export v2 不再輸出這些原始字串；如驗收確有需要，只保留粗粒度 browserFamily／osFamily enum 與 standalone boolean。舊 schema v1 檔案保持原樣，不回寫或改造歷史檔。

此項是 Proposed 隱私收斂，不代表已修改現有 Session 資料。

---

## 5. 共用事件封套與 Export Schema

### 5.1 Export 版本

**建議新匯出採 schemaVersion 2。**

理由：
- 新增 domain、operation／correlation 關聯欄位及 Recorder integrity metadata，已不只是單一 optional data key。
- W-01 已提出 schemaVersion 2；T-01 也要求明確解決 v1／v2 相容性。
- 舊 v1 匯出檔必須繼續可讀；v2 reader 必須能讀 v1 與 v2。
- 所有既有 JSON 分析腳本及匯入／人工分析流程，須在實作前完成 v1／v2 fixture 相容性測試；不能假設舊 parser 會忽略未知欄位。

### 5.2 v2 event envelope

所有新事件使用固定頂層欄位；不適用的 optional ID 省略，不填入空字串或虛構值。

| 欄位 | 型別 | 用途 |
|---|---|---|
| `id` | string | IndexedDB keyPath，沿用 `${sessionId}:${eventId}` 組合值 |
| `sessionId` | opaque UUID | 本機 Session |
| `eventId` | opaque UUID | 單筆事件識別 |
| `timestamp` | UTC ISO string | 事件牆鐘時間 |
| `epochMs` | number | 舊版排序相容 |
| `bootRef` | opaque UUID | 一次 JS runtime／頁面啟動 |
| `sequence` | integer | 同一 boot 內單調遞增序號 |
| `domain` | enum | `diagnostics`／`weather`／`route`／`trip_editor` |
| `event` | fixed event name | 事件名稱 |
| `schemaVersion` | integer | v2 event envelope 固定為 2 |
| `operationRef` | opaque UUID | 一次領域操作的父層識別碼 |
| `correlationId` | opaque UUID | 一次邏輯 request／batch family |
| `effectRef` | opaque ref | Weather Effect setup |
| `generation` | integer | Effect generation |
| `tripRef` | opaque ref | Weather domain 內的 Trip runtime alias，不是原始 Trip ID |
| `cardRef` | opaque ref | Weather domain 內的 Card runtime alias，不是原始 Card ID |
| `placeRef` | opaque ref | Weather domain 內的 Place runtime alias，不是地點文字／座標／原始 ID |
| `mountRef` | opaque ref | 一次 ItineraryPage mount lifecycle |
| `targetRef` | opaque ref | 單一 Weather target snapshot |
| `providerGroupRef` | opaque ref | Edge 聚合後的 provider/cache 查詢 group |
| `edgeRequestId` | opaque UUID | 一次 Edge invocation |
| `providerAttemptId` | opaque UUID | 一次實際 Provider fetch |
| `rpcOperationId` | opaque UUID | 一次實際 Save RPC 的 operation ID |
| `pendingRevisionId` | opaque UUID | 一個既有 Pending revision；僅在實際 revision 是 UUID v4 時輸出，非 UUID sentinel（例如 `recovery-error`）不得當作 ID |
| `tripLoadId` | opaque UUID | 一次 Trip hydration／reload |
| `estimateRef` | runtime-scoped opaque ref | Route Estimate 的診斷引用；由安全隨機來源產生，不跨 reload／PWA restart 穩定 |
| `retryOfOperationRef` | opaque UUID | 有可靠關聯時指向前次操作 |
| `traceId` | legacy only | 保留 v1 舊事件；新 v2 事件不再用它承載不同語意 |
| `data` | flat object | 僅允許該 domain 的明確欄位白名單 |

### 5.3 舊 traceId 的遷移規則

目前同一個 `traceId` 在不同設計中被賦予不同語意：Route／Weather request correlation，以及 T-01 parent operation ID。這是不能延續的歧義。

- 舊 v1 event 的 `traceId` 原值保留，不重寫歷史事件。
- 舊 Route／Weather event 的 `traceId` 可由 v1 reader 依既有事件名稱解讀為舊 request correlation。
- 舊 T-01 提案以 `traceId` 承載 parentOperationId 的設計，在 v2 改用 `operationRef`。
- 新 v2 event 不再以 `traceId` 同時承載父操作與 request correlation；兩者分別使用 `operationRef`、`correlationId`。
- 不得只憑 UUID 外觀推斷其語意；必須依欄位名稱及 domain contract 判讀。

### 5.4 事件順序

- 前端 `sequence` 僅保證同一 `bootRef` 內遞增；不同 boot 或 Edge layer 不宣稱全域總排序。
- Edge 可在同一 invocation 內記錄 layer sequence；若現有 logger 無法保證，省略即可。
- 跨層精確關聯依 opaque IDs，不依時間接近硬配對。
- `durationMs` 必須由同一執行層的 monotonic clock 計算；UTC timestamp 只供跨來源時間窗比對。

---

## 6. 共用識別碼語意與三線映射

### 6.1 通用 ID

| 共用欄位 | 唯一語意 | W-01 | M-01 | T-01 |
|---|---|---|---|---|
| `operationRef` | 一次使用者／系統領域操作 | 卡片新增／修改或 auto-disable 操作 | `routeBatchId` | `parentOperationId` |
| `correlationId` | 一次邏輯 request／request family | Weather request correlation | `routeTraceId` | 若無 request 子層可省略 |
| `rpcOperationId` | 一次實際 Save RPC 呼叫 | 若既有流程提供且需要關聯才使用 | 現有 `p_operation_id` | `saveRpcOperationId`，必須等於實際 `p_operation_id` |
| `pendingRevisionId` | 一個 Pending revision | 只有 Weather 操作確實進入既有 Pending 且有可用 revision 時才使用 | 同左 | T-01 必要欄位 |
| `edgeRequestId` | 一次 Edge Function invocation | Edge 產生 | Edge 產生 | 不新增 |
| `providerAttemptId` | 一次實際 Provider fetch | 每次 Open-Meteo fetch | 每次 Google Routes fetch | 不新增 |
| `bootRef` | 一次前端 runtime boot | 用於 reload／PWA lifecycle | 用於 reload／hydration | 用於 submit 中斷／頁面生命週期 |
| `tripLoadId` | 一次 Trip load／hydration | 可選 | M-01 使用 | 可選 |

### 6.2 Weather 專屬 ID

- `tripRef`／`cardRef`／`placeRef`：由安全隨機來源建立的 runtime-scoped opaque aliases；不得由原始 ID、地點文字、座標、日期／時間或其 hash 推導。只用於同一 runtime 內關聯事件。
- `mountRef`：每次 ItineraryPage mount 產生一個安全隨機 opaque ref，用於區分 unmount／remount。
- `effectRef`：每次 Effect setup 一個 cryptographically secure random opaque ref。
- `generation`：同一元件生命週期內區分 Effect 執行世代。
- `targetRef`：單一 Weather target snapshot；由安全隨機來源產生，不由 Card／Place ID、日期時間或其 hash 推導；只在同一 runtime target lifecycle 內穩定。place／date／time snapshot 改變、target 重建或 reload／PWA restart 後建立新 targetRef。
- `providerGroupRef`：Edge 以安全隨機來源建立的實際共用 Cache／Provider 查詢 group；Daily 一個 group 可 fan-out 至多個 targetRef。Group 成功不得推定每個 target mapping／State／UI 都成功。
- Cleanup 後忽略 response 不代表 HTTP request 已 Abort；只有實際傳入 AbortSignal 並呼叫 abort 才可記錄 network abort。

### 6.3 Route 專屬 ID

- 現有 source variable `routeBatchId` 序列化為共用 `operationRef`，一次使用者操作可包含多段 Route request。
- 現有 `routeTraceId`／`traceId` 值序列化為共用 `correlationId`，每次 `getRouteEstimate` 產生新的 request correlation；依已核准決策，透過既有 JSON body 的診斷專用欄位傳遞，不使用 header。
- `edgeRequestId` 每次 POST 到 Edge 時建立。
- `providerAttemptId` 每次實際 Google Routes fetch 前建立；Transit fallback 的第二次 fetch 必須有另一個 ID。
- `estimateRef` 是安全隨機產生的 runtime-scoped opaque ref，不使用 session-salted fingerprint／content hash，不跨 reload 穩定；跨 reload 只能在保存前 baseline 可核實時記 equality boolean，否則 comparisonAvailable=false／unknown。

### 6.4 Trip Editor 專屬 ID

- `parentOperationId` 映射為共用 `operationRef`；一次 submit attempt 一個新的 cryptographically secure UUID v4。
- 縮短天數確認流程沿用同一 operationRef；取消確認不呼叫 updateTrip。
- 每次真正 Save RPC 呼叫產生獨立 `rpcOperationId`；值必須與實際傳入 `p_operation_id` 完全相同，不得重用 parent operation ID，也不得在不同 RPC attempt 間重用。
- `pendingRevisionId` 與 operationRef、rpcOperationId 是三個不同識別碼；正常 Pending revision 由既有流程以 crypto.randomUUID() 產生並持久化，可跨 reload 關聯。
- 若 Pending revision 是 `recovery-error` 等非 UUID sentinel，不得放入 pendingRevisionId；只記錄固定 `pendingRevisionState`／`reasonCode` enum，省略 ID。
- 人工重試是新的 `operationRef`；只有可靠記憶體關聯存在時才填 `retryOfOperationRef`。
- 不適用／無法可靠產生的 optional ID 省略，不填 null／空字串；RPC error 且 Readback 也失敗時只能標示 `outcome_unknown`。

### 6.5 ID 產生與失敗

- `sessionId`、`eventId`、`bootRef` 及所有 UUID correlation／operation ID 必須是 cryptographically secure UUID v4；opaque refs（例如 targetRef／estimateRef／providerGroupRef）也必須由 cryptographically secure random source 產生。
- 不得以 `debug-\${timestamp}-random` 等非 UUID fallback 冒充 UUID。
- 若 Session／event 必要 ID 無法產生，不建立格式不完整的 Session／event；標示診斷 unavailable／incomplete，產品流程仍須正常。若 optional ID／opaque ref 不可用則省略該欄位，並將該次 correlation coverage 標示 incomplete；不得填 null／空字串或以 timestamp、Math.random 假冒 UUID／opaque ref，也不得因此改變產品操作。若該 ID 是跨層關聯必要條件，該段只標示 not correlated，不得猜測配對。
- 所有 ID 僅作診斷關聯，不作授權、Lease owner 判斷或業務資料主鍵。

---

## 7. Domain event 與命名規則

### 7.1 共通事件

共用事件只處理 Recorder／Session lifecycle：

- `diagnostics.session.started`
- `diagnostics.session.resumed`
- `diagnostics.session.stopped`
- `diagnostics.recorder.write_failed`
- `diagnostics.recorder.event_limit_reached`
- `diagnostics.export.completed`（只描述匯出動作，不代表資料完整）

### 7.2 領域事件保留

| Domain | 必須保留的事件群 |
|---|---|
| Weather | target created／excluded、Effect setup／cleanup／generation、cache decision、Edge result mapping、Provider group／attempt、State write／commit、DOM render／rejected、showWeather manual／auto／merge／readback |
| Route | request started／response／failed／ignored、Edge ingress／action、cache／Reservation／quota、Provider dispatch／response／failed、Estimate created／attached／invalidated／cleared、local／cloud save、readback／hydration |
| Trip Editor | submit／validation／preflight、Lease、Cloud snapshot、Metadata CAS、Participant hydration、Version、Save RPC、Readback、Pending transition／recovery、post-save、UI outcome |

### 7.3 命名相容

- 新 v2 事件必須有 `domain` 欄位。
- 新增事件建議採 `domain.phase.action`，例如 `weather.target.created`、`route.provider.dispatch_started`、`trip_editor.save_rpc.result`。
- 既有已部署事件名稱（如 `route_edge_request_started`、`weather_edge_invoke_succeeded`）不為統一命名而改名；在 v2 中補上 domain mapping。
- 不得只靠 event prefix 取代 domain 欄位；prefix 用於閱讀，domain 是結構化分類。
- 每個 start event 必須有 result／error／not_started／interrupted 等可判讀終態；但不可為了補事件而虛構未執行階段。

---

## 8. Edge correlation 與 Structured Logs

### 8.1 通用限制

- Edge 只接收領域需要的 opaque correlation 欄位；絕不接收 `sessionId`、使用者 ID、Trip／Card／Place 原始 ID或行程資料作為診斷識別。
- Edge 自行產生 `edgeRequestId`；每次實際 fetch 自行產生 `providerAttemptId`。
- Correlation header／body 欄位不是授權依據；缺失或格式錯誤不得改變既有業務授權及計算結果。
- Edge log 只輸出固定 schema 的 scalar／enum／boolean／count／duration／HTTP status；不輸出 URL、request／response body、原始 exception 或 Secret。
- Edge logs 與前端 JSON export 是兩個獨立來源；本文件不新增自動匯集服務。

### 8.2 Weather

- 沿用現有 `weather-forecast` request／response contract，逐 target 的隨機 opaque `diagnostic_target_ref` 由前端傳入、Edge 驗證格式後原樣回傳。
- `providerGroupRef` 由 Edge 以安全隨機來源依實際 grouping 建立；Daily group 可對應多個 targetRef。Edge log 的 `correlation_id` 必須承載前端同一個 correlationId，且不得傳遞 sessionId 或原始業務 ID。
- 既有 `WEATHER_DIAGNOSTICS_ENABLED` 僅維持目前成功／cache／request diagnosticOnly events 的開關語意；不得擴大為新的全域診斷開關或改變既有 error logs。
- 不重新調查 BUG039 文件 117；僅引用已完成的雙層 correlation／cache 去重機制。

### 8.3 Route

- `routeTraceId`／既有 `traceId` 值映射為 `correlationId`，依已核准決策透過 JSON body 診斷專用欄位傳給 `travel-route`；此傳遞只在有效診斷 Session 下啟用，不新增 header。
- JSON body 診斷專用 correlation 欄位必須經 UUID 格式及長度驗證；缺少／無效時不得拒絕 Route request，也不得改變授權或 Route 計算結果。因不採用 header，無須修改 CORS Allow-Headers。
- `edgeRequestId` 每個 POST 一個；`providerAttemptId` 每次 Google fetch 一個。
- 已核准：有效診斷 Session 下，所有 `travel-route` POST 均記錄一筆最小 action classification；Google Routes Provider 詳細 attempt 事件只限 routeEstimate 分支。診斷關閉時不新增這些自訂 log。
- Google fetch attempt、HTTP response、Google Cloud Usage／Billing 聚合是三種數字。沒有可驗證帳務來源時，billable count 必須維持 UNKNOWN。

### 8.4 Trip Editor

- Parent `operationRef` 留在前端診斷事件與記憶體 context。
- `rpcOperationId` 沿用既有 Save RPC 的 `p_operation_id`，只記錄實際傳入的同一個值。
- 不新增 RPC、Edge Function、DB table 或 remote diagnostic log。
- 不為診斷增加成功後 Readback；僅在既有程式分支執行 Readback 時記錄其結果。

### 8.5 Edge log 缺失判讀

- 沒有找到 Edge log 只能標示 `edge_ingress_not_observed`。
- 只有 Gateway／平台日誌完整涵蓋該 request 且能證明未進入 Function，才能標示 `edge_not_received_confirmed`。
- 未確認 log retention、sampling、query coverage 或延遲前，不可把缺 log 判定為 request 未到達。

---

## 9. 共用 Recorder、事件白名單與儲存完整性

### 9.1 Typed allowlist（已核准）

目前 SAFE_DIAGNOSTIC_KEYS 只驗 key 與通用型別／字串格式，無法確保 `source`、`reason` 等欄位一定是安全 enum。v2 必須改為：

1. 共用 envelope 欄位與每個 domain 的 data schema 分開驗證。
2. 每個欄位定義允許型別、enum 值、字串長度、數值上下限及是否可為 null。
3. 不允許任意巢狀 object；陣列只在明確定義的欄位及固定長度限制內允許。
4. Opaque UUID／ref 一律放頂層 envelope，不塞進 data。
5. 未知 key、錯誤型別、超出值域或疑似敏感值拒絕寫入該欄位，並增加 `rejectedFieldCount`；不得靜默丟棄後仍宣稱完整。
6. 不把原始 error.message、stack、SQL、RPC payload、provider body 或 user input 傳入 sanitizer。

### 9.2 Event budget（已核准）

- 沿用每個 Session 全域 10,000 events 上限；本次不提高上限。
- 上限由所有 domain 共用，不另設各 domain quota。
- 達上限時停止接受新事件並標記 `truncated=true`／`eventLimitReached=true`；不得因單一 domain 超量而清除其他 domain 事件。
- 事件數估算須在實作測試前以各線最小重現情境驗證；若超過上限，先減少重複／高頻事件，不直接提高 cap。

### 9.3 Recorder integrity（已核准）

Session／Export 必須分開記錄：

| 欄位 | 意義 |
|---|---|
| `attemptedEventCount` | Recorder 接收的事件數 |
| `persistedEventCount` | 從 IndexedDB 實際讀回的事件數 |
| `writeFailedCount` | 已觀察到的寫入失敗數 |
| `rejectedFieldCount` | 因 schema／value allowlist 拒絕的欄位數 |
| `droppedEventCount` | 因 cap 或明確條件未接受的事件數 |
| `queuePendingCount` | 目前尚未完成寫入的 queue 數 |
| `queueDrained` | Export 前是否已完成 queue |
| `truncated` | 是否已截斷 |
| `lastWriteErrorCode` | 安全錯誤 enum，不輸出原始錯誤文字 |
| `integrityStatus` | `complete`／`incomplete`／`truncated`／`write_failed`／`storage_unavailable`／`queue_not_drained` |

`persistedEventCount` 必須以 IndexedDB 實際讀回為準；不得將 queue attempted count 當成匯出筆數。

### 9.4 Partial export（已核准）

已核准採 best-effort export：

- 若 IndexedDB 可讀，即使先前部分 event write 失敗，仍匯出已持久化事件，並在 Export metadata 標示 `write_failed`／`incomplete`。
- 若 IndexedDB 本身無法讀取，不能假裝有完整匯出；回報 `storage_unavailable`。
- Export 只包含實際持久化事件；不得把 failed event count 補成虛構事件。
- 不新增 localStorage event queue、遠端 fallback 或業務 RPC retry。
- 診斷寫入失敗不得 await／阻塞卡片保存、Weather 顯示、Route 計算或 Trip Editor 保存。
- 診斷資料無法證明完整時，不得以該 Session 宣告領域端到端 PASS。

---

## 10. 隱私與安全契約（已核准）

### 10.1 共用允許資料

- cryptographically random opaque UUID／session-scoped refs。
- domain、event name、固定 enum／reason code。
- boolean、有限整數、count、duration、HTTP status、attempt index。
- Cache／Lease／CAS／RPC 結果狀態。
- `showWeather` boolean、是否存在 payload、是否 identity match。
- 結構摘要（例如 dayKeyCount、emptyDayCount、cardCount），不含原始 key 或內容。
- PWA standalone／visibility／Service Worker controlled 等必要 boolean／enum。

### 10.2 共用禁止資料

- Trip／Card／Place 原始 ID、使用者 ID、Email、參與者資料。
- Trip／Card 標題、描述、地址、座標、日期、到離時間、完整 daysData。
- 天氣數值、完整 Route 結果、完整 estimate payload、Provider 原始 request／response。
- API key、Authorization、JWT、Cookie、Session token、Lease／Reservation token、Secrets。
- 原始 SQL、RPC arguments、HTTP body、完整 URL、Error message／stack。
- 以低熵敏感業務資料直接 hash 得出的 digest。
- 任何可直接還原身份、地點或完整行程的自由文字。

### 10.3 Ref 與 fingerprint

- Ref 必須是 opaque random token 或經明確核准的不可逆 pseudonym；不得直接把原始業務 ID 改名後輸出。
- 不得將完整 Card／Place／Trip ID、地點或 estimate 內容 hash 後當成安全 ref。
- W／M／T 三份設計已統一採用 cryptographically secure random opaque refs；不採用 session-salted estimate fingerprint、業務欄位組合或 content-derived hash。
- `targetRef` 與 `estimateRef` 均為 runtime-scoped；跨 reload／PWA restart 重新產生，不宣稱 ref 身分延續。只有在當次正常流程仍有可核實保存前 baseline 時，才輸出 equality boolean；否則 `comparisonAvailable=false`／`unknown`，不得以時間接近或內容 hash 補配。

### 10.4 Session metadata

已核准：新 Export v2 只保留必要的粗粒度裝置資訊；不輸出完整 userAgent、platform、language、timezone 原始字串。既有 v1 匯出不回寫。Session metadata 的收斂不得改變 App 正常功能。

---

## 11. 跨線待審查決策與建議

本節分為已核准與待釐清事項。已核准部分只對應本文件明列的設計契約，不代表程式已實作；未列為已核准的 Edge／帳務／部署事項仍維持 Proposed。

### 11.1 Event envelope 與相容性（已核准）

**統合結果：** W／M／T 三份文件已對齊新 Export／event schemaVersion 2、明確 domain、共用 operationRef／correlationId 及 typed optional IDs；歷史 v1 event／Export 保持原樣。v2 reader 必須支援 v1／v2，實作前以既有 Route／Weather JSON fixtures 驗證相容性。

此項已核准（2026-12-01）：新事件使用 schemaVersion 2；歷史 v1 event／Export 保持原樣，v2 reader 必須支援 v1／v2。實作前仍須以既有 JSON fixtures 驗證相容性；本次核准不代表已修改 reader。

### 11.2 Operation／Correlation 欄位（已核准）

**統合結果：** 三份領域文件已採用頂層 `operationRef`／`correlationId`；T-01 的 Save RPC 與 Pending revision 分別使用 `rpcOperationId`／`pendingRevisionId`。新 v2 event 不使用 `traceId` 承載新語意；舊 v1 traceId 原值保留，依 domain／事件名稱解讀。

此項已核准：三線新事件採統一識別碼語意，不要求三條線重命名既有 source variable；僅適用新 v2 事件，舊 v1 traceId 保持原值。

### 11.3 Session event budget 與 integrity（已核准）

**統合結果：** W／M／T 三份文件已統一採每個 Session 全 domain 共用 10,000 events cap；新增 attempted／persisted／writeFailed／rejected／dropped／queue／truncated／integrity counters。IndexedDB 可讀時採 best-effort partial export，明確標示 incomplete／write_failed；不新增第二套 fallback queue 或遠端儲存。

此項已核准：每個 Session 共用 10,000 events 上限及完整度／部分匯出規則。實作前仍須驗證 IndexedDB queue／讀回與 v1／v2 fixture；本次核准不代表功能已實作。

### 11.4 Weather target continuity 與 Route estimateRef（已核准）

**統合結果：** W／M 已完成以下修訂：
- `targetRef`、`effectRef`、`providerGroupRef`、`estimateRef` 均使用安全隨機 opaque ref，不由業務 ID、日期／時間、estimate 欄位組合或 hash／fingerprint 推導。
- `targetRef`／`estimateRef` 只在同一 runtime lifecycle 內穩定；reload／PWA restart 後重新建立，不宣稱跨 runtime 身分延續。
- 若當次正常流程仍有可核實的保存前 baseline，可在記憶體內輸出 equality boolean；若無 baseline，必須標記 comparisonAvailable=false／unknown，不得以時間接近或內容 hash 配對。
- Daily providerGroupRef 可關聯多個 targetRef，但 Group success 不等於每個 Target／State／UI success。

此項已核准：使用安全隨機 opaque ref，不由業務資料或 hash 推導；ref 僅在同一 runtime 內有效，reload／PWA restart 後重新建立。缺少可核實 baseline 時標示 unknown，不得猜測配對。

### 11.5 診斷開關、Edge correlation 與 log 範圍（部分已核准）

**診斷開關執行契約（已核准）：**
- 診斷開關不是單純的 UI boolean。使用者切換為開啟時，前端必須主動呼叫共用診斷啟動命令 `startDiagnosticSession`，由 Recorder 建立新的診斷 Session，並立即將 `diagnostic_session_started` 啟動事件送入 Recorder write queue；只有 Session 建立且啟動事件已送入 queue 後，才可將介面顯示為「診斷已啟動」。
- `startDiagnosticSession` 必須在任何受診斷操作發生前執行；不可只設定 enabled flag，等待下一筆業務事件才被動建立 Session。啟動失敗時不得顯示已啟動，須呈現啟動失敗／未啟動狀態，且不得送出診斷 correlation 或 Edge 自訂診斷資料。
- 診斷開關切換為關閉時，必須主動呼叫 `stopDiagnosticSession`，停止接收新診斷事件並依既有 Recorder 規則收斂 queue／Session 狀態；匯出仍由既有匯出入口獨立執行，不因關閉開關自動上傳或新增遠端操作。
- 只有有效診斷 Session 存在時，Weather／Route／Trip Editor 才可產生本次新增的診斷事件及 opaque correlation IDs。關閉狀態不得產生、傳送或寫入額外診斷資料；不得因診斷關閉而停用既有產品必要流程或既有錯誤處理記錄。
- PWA reload／restart 的既有 Session continuity 依本文件及 ADR-005 既定規則處理；不得把沒有有效 Session 的新 runtime 假裝成已啟動，也不得補記啟動前事件。

**Route／Edge 已核准規則：**
- Route 的 `correlationId` 預設放入既有 JSON request body 的診斷專用欄位；僅在診斷 Session 有效時附加。診斷關閉時 request body 必須維持原有內容，不新增空值或 null；不採用 header，因此不修改 CORS Allow-Headers。
- `travel-route` 每次 POST 的 action classification 自訂 log，以及每次實際 Google Routes Provider fetch 的 attempt 診斷事件，只在有效診斷 Session／有效診斷 correlation context 下產生。action 僅使用固定 enum；Provider attempt 以每次實際 fetch 為單位，各自產生 providerAttemptId。
- 不傳 sessionId；不增加 remote aggregator。Supabase 平台自動 invocation logs 不受本開關控制，也不需要關閉；平台既有 status／duration 不重複寫入自訂 log。
- Weather 的成功／cache／request `diagnosticOnly` Edge events 必須同時符合既有 `WEATHER_DIAGNOSTICS_ENABLED` 環境旗標及有效診斷 Session／request correlation context；開關關閉或 Session 無效時，不新增這些診斷事件。既有 error logs 不受本開關控制，維持原樣；不得以新開關停用既有錯誤記錄。

**Weather Edge Session gating 缺口（已審查定案，Accepted：2026-12-02）：**
- 2026-12-02 核對 V3.11.15 DEBUG 的 `supabase/functions/weather-forecast/index.ts`：request handler 先以 `crypto.randomUUID()` 建立後端 `traceId`；收到 request body 後，若 `correlation_id` 是有效 UUID 才覆寫該值，否則保留後端自行產生的 UUID。
- 同檔 `logWeatherDiagnostic` 對 `diagnosticOnly=true` 的記錄條件，是環境旗標 `WEATHER_DIAGNOSTICS_ENABLED === "true"` 且 `traceId` 通過 UUID 驗證。後端 fallback UUID 因此也滿足目前條件；當正式環境旗標為 true，缺少前端有效 Session／correlation 的一般 Weather request 仍可能產生額外成功／cache／request 診斷 Edge logs。
- 這與上方已核准 Session gating 契約直接衝突。問題不是設計規範未定義，而是 Weather Edge 實作以後端 fallback ID 取代了「前端 Session 已有效」的資格證明。
- **建議修正方向：** 將「前端傳入的有效 correlation ID」與「後端 invocation／錯誤日誌識別」分離。只有 request body 含有效前端 `correlation_id`，且 `WEATHER_DIAGNOSTICS_ENABLED=true` 時，才允許 `diagnosticOnly` 類成功／cache／request 額外診斷事件；缺少或無效 correlation 時，這類事件不寫入。後端仍可保留獨立 invocation-local ID 供必要錯誤追蹤，但不得把 fallback ID 當成前端 Session 有效的證明，也不得回傳／傳送該 ID 以建立額外診斷關聯。
- 前端傳入的 correlation ID 僅用於診斷關聯，不得改變 Weather 業務處理、Cache、Provider dispatch、retry 或 response。既有非 `diagnosticOnly` 錯誤日誌維持原樣；平台自動 Edge invocation logs 亦不受此規則控制。
- Cron／排程或其他無前端 Session 的觸發路徑，不得因後端自行產生 UUID 而取得額外診斷資格；須逐一盤點其 `diagnosticOnly` logger 呼叫並套用相同 gating。若某類背景任務確實需要診斷，須另提明確啟動來源與授權，不得默認繞過前端 Session 契約。

**修正方案驗收條件（Accepted：2026-12-02）：**
1. `WEATHER_DIAGNOSTICS_ENABLED=true`、request 缺少 `correlation_id`：不產生任何 `diagnosticOnly` 成功／cache／request 類自訂 Edge log。
2. `WEATHER_DIAGNOSTICS_ENABLED=true`、request correlation 有效：允許產生這批額外診斷 log，且所有事件使用同一前端 correlation ID。
3. correlation 缺少、格式無效或環境旗標為 false：不產生 `diagnosticOnly` 類自訂 Edge log。
4. 既有非 `diagnosticOnly` error logs 與平台自動 invocation logs 保持原有行為。
5. Cron／無前端 Session 路徑不能以後端 UUID fallback 取得額外診斷資格；各呼叫點均須有測試覆蓋。
6. Route gating 行為保持不變；不得新增 DB／RPC／Provider request、不得改變 Weather 業務結果。
7. 自動化測試須分別驗證有／無／無效 correlation、旗標 true／false、既有錯誤記錄，以及排程觸發路徑。

**Weather Edge Session gating 實作紀錄（2026-12-02）：**
- 已依 Accepted 契約修改 `supabase/functions/weather-forecast/index.ts`：將前端 `correlationId` 與後端 `invocationId` 分離；`diagnosticOnly` logger 另行要求有效的 `sessionCorrelationId`，不再以任何後端 fallback UUID 作資格證明。
- 只有經驗證的前端 correlation 才沿 Weather daily／interval cache、lease、Open-Meteo fetch 診斷鏈傳遞；Cron／排程呼叫不帶 Session correlation，因此不能取得額外診斷資格。
- 無有效前端 correlation 時，response 不會回傳後端 fallback ID；既有錯誤追蹤仍保留 invocation-local ID，錯誤記錄與平台 invocation logs 不因本次 gating 停用。
- 未增加 DB／RPC／Provider 呼叫，未修改業務 cache、retry、eligibility 或 route gating。已增加 handler／Cron regression test，更新診斷靜態契約與 Edge 測試執行參數。
- 本機驗證：Weather Edge diagnostics 2/2、既有 Edge diagnostics 1/1、Open-Meteo hourly 5/5、target selection 7/7、target promise cache 3/3、timezone UTC 5/5；前端 correlation propagation、diagnostic recorder、timezone eligibility、Weather diagnostics static contract 均通過。Lint、Deno check、兩份 TypeScript noEmit check 與完整 `npm run build` 均通過。
- V3.11.16 DEBUG 已正式部署：source commit/tag 為 `9e007db1485a0f6408a5fdc9cfacdde0f4aac6e1`／`v3.11.16`；Supabase `weather-forecast` ACTIVE v20（原 v19），GitHub Pages artifact 為 `378384638b6d557322fb6f4cd2d4e79f5de2b92a`。公開 metadata、首頁及主要 JS／CSS／App chunk hash 與本機 dist 相符；manifest／Service Worker HTTP 200，manifest start_url／scope／icons 契約一致；Weather CORS OPTIONS 200、未授權 POST 401。
- 本次部署沒有新增 migration、DB query／RPC／Provider request、正式 DB 資料修改、Secret 或 Cron 變更；`travel-route` 維持 ACTIVE v23，未重部署。正式 migration ledger local／remote 59 筆一致。
- 尚未使用有效登入 Session 觸發真實 Weather card request 並讀取自訂診斷 logs；Android PWA Service Worker 接管、重啟後 Session 連續性與 Super Admin 匯出入口仍待端到端實機驗收。

**環境旗標意義（已核准）：** `WEATHER_DIAGNOSTICS_ENABLED` 僅允許 Weather Edge 的 `diagnosticOnly` 類事件進入記錄流程，不代表診斷 Session 已啟動；每筆 request 仍須具備有效前端 Session correlation 才有診斷資格。旗標為 false 時不產生這類額外事件，但既有 error logs 與平台 invocation logs 不受影響。V3.11.16 DEBUG 部署時旗標已設定為 true；本次 T-01 前端 instrumentation 修改未變更 Secret。

**Google Billing 邊界（已核准）：**
- 診斷 Session 只記錄程式實際發出的 Provider fetch attempts，不代表 Google 實際計費數。
- 不因開啟診斷而主動查詢 Google Cloud Usage／Monitoring／Billing，不新增 BigQuery export、不擴大 GCP 權限，也不要求使用者提供帳務連線。
- 只有使用者另行提供既有帳務彙總資料時，才可與 Provider attempt 依相同 UTC 時間桶作聚合核對；無資料時 billable count 必須標示 `UNKNOWN`，不得推算或虛構。

**已核對的現況：**
- Supabase 自動為每次 Edge Function HTTP invocation 留下記錄，包含 HTTP method、status code、execution time；OPTIONS preflight 也會是獨立 invocation，統計 POST 時必須篩選 method=POST。Invocation log 不保存 request／response body，因此不能只靠自動記錄辨識 `travel-route` 的 action 類型。
- `travel-route` 目前接受地點搜尋、Place Photo／Commons 照片流程及 routeEstimate 等多種 POST action；現有程式沒有每次 POST 的 action 分類 log，只有部分錯誤 log。依已核准決策，診斷 Session 有效時每次 POST 新增一筆固定 enum 的 action classification log；不重複記錄平台已提供的 status／duration。
- 自訂 log 僅允許固定 action enum、correlationId（若有）及必要的安全結果碼；不得記錄 tripId、placeId、地址、座標、request body、Authorization 或原始錯誤內容。每個 Function 每 10 秒最多 100 筆 log event；新增每 POST 一筆會增加 log ingestion，但不增加 Edge invocation、DB/RPC 或 Provider request。
- 目前 `travel-route` CORS Allow-Headers 未包含 `x-tc-route-trace-id`；本決策不採用該 header，correlationId 僅在診斷 Session 有效時放入既有 JSON body 的診斷專用欄位，因此不需修改 CORS Allow-Headers。Edge 在 body parse 後讀取該欄位；不得將 correlationId 寫入業務資料。
- Supabase 官方文件確認 invocation／console logs 的種類與限制，但目前尚未取得此專案實際 Edge log retention、sampling／查詢完整度設定；不可把 API／Database log retention 表直接當作 Edge Function log retention。實際設定未確認前，缺失 log 一律標示 `not_observed`，不推論該階段未執行。

**仍待核對（不是待使用者選擇）：**
- 此專案實際 Edge log retention、sampling／查詢完整度尚未確認；在取得可驗證設定與查詢證據前，缺失 Edge log 一律標示 `not_observed`，不得推論該階段未執行或宣稱 log 完整。

### 11.6 額外遠端讀取（已核准：不新增）

**已核准規則：**
- 不新增任何 RPC、DB query、Provider fetch 或成功後 Readback。
- T-01 維持 Save RPC error 才走現有 Readback；error 後 Readback 也失敗時 outcome_unknown。
- M-01 targeted `tc_read_itinerary_version` 不屬既有正常讀取鏈，明確不新增。只有既有正常 Trip load／既有 Readback 本來會執行時，才記錄該結果。
- Weather／Route cache readback 只有在既有業務流程已執行時才記錄；不得為診斷自行增加 DB read。

**已核准決策（2026-12-01）：** 不新增 M-01 targeted `tc_read_itinerary_version`，也不為診斷增加任何 RPC、DB query、Provider fetch 或成功後 Readback。若未來出現新的必要性，必須另提具體理由、觸發條件及呼叫次數，取得使用者明確核准後才可進行。

### 11.7 UI proof 與保存結果語意（已核准）

**建議：**
- Weather：State commit 與 DOM render 分開記錄；DOM connected、non-zero rect、computed visibility 作 render proof；IntersectionObserver 只作 viewport 補充，不代表使用者確實看見。
- Trip Editor：React state commit 與 modal／submit 最終 outcome 分開記錄；不新增截圖或 DOM 內容紀錄。
- Route：response adopted／ignored、Estimate materialized／attached、local save、Cloud sync、RPC acknowledgement、readback 分別判讀。
- 任何領域都不得用單一 success boolean 代表所有階段完成。

**已核准決策（2026-12-01）：** W-01 保留 State commit 與 DOM render／visibility proof；T-01 保留 React state／Modal／submit outcome commit；M-01 保留 response adopted／ignored、Estimate attached、Cloud save／readback。各 domain 的 UI proof 強度依實際產品語意不同，但共同遵守階段結果不得折疊原則。不得以單一 success boolean 代表所有階段完成。

### 11.8 實作與部署授權

**授權邊界與後續授權紀錄：**
- 本 ADR 最初只核准共用診斷設計契約，不構成實作授權。
- 使用者於 2026-12-01 後續明確要求依核准計畫開始程式落地，授權前端 Recorder／domain instrumentation、Weather／Route Edge 自訂診斷 log 與 JSON body correlation，以及相應本機測試；並於實作完成後明確要求 commit/push。上述實作與 Git 操作已完成，commit 為 `560ea756b3920e5b616161e10d3987be6eb3aad1`。
- 使用者於 2026-12-02 另行明確授權 T-01 Trip Editor 專屬診斷 instrumentation 補齊。授權範圍限於既有 Modal／App／Workspace／Metadata CAS／Participant hydration／Version／Save RPC／Readback／Pending／UI 流程的觀測事件、Recorder typed allowlist／enum 與相應本機 regression；不得新增遠端 RPC／DB query／Provider fetch／成功後 Readback，也不得改變業務保存流程。已完成本機實作及 lint／Recorder persistence-export-privacy／version-recovery regression／production build 驗證；本次授權不包含正式部署、正式 DB／Secrets／Cron 變更。
- 使用者於 2026-12-02 再明確授權 W-01／M-01 診斷缺口補齊，範圍限於既有 Weather／Route 前端、Edge 診斷 instrumentation、必要的本機動態／靜態 regression 與權威文件更新。W-01 增加逐 target targetRef 建立／Edge echo／providerGroupRef／eligibility／cache／Effect generation／response discard／React commit／DOM visibility／showWeather provenance；M-01 增加 edgeRequestId、Cache／Reservation／Query Slot／Provider／Store／Response stages、Provider result classification、Estimate disposition 與 Save／Cloud hydration correlation。不得新增 DB／RPC／query／Provider fetch／額外 readback，不得改變業務行為；正式部署、正式 DB／Secrets／Cron、Git commit／push 均不在本次授權內。已完成本機程式及測試驗證，實際驗收限制記於 W-01／M-01 設計與階段文件。
- 本次實作未採用診斷 header，不需修改 CORS Allow-Headers。
- 2026-12-01 初始共用診斷實作授權不包含正式 Edge deploy、正式 DB／Secrets 操作及正式環境讀取策略變更。Weather Edge Session gating 後續另依 §11.5 的 Accepted 方案及明確授權，隨 V3.11.16 DEBUG 部署；T-01 專屬 instrumentation 的 2026-12-02 授權僅限本機程式與測試，不包含部署或正式 DB／Secrets／Cron 變更。
- W-01／M-01／T-01 根因調查仍各自 BLOCKED；W-01／M-01 診斷程式本機補齊完成但尚未部署、未取得新的真實操作證據；設計／instrumentation 完成不代表根因調查 PASS，也不自動啟動 W-02／M-02／T-02。

---

## 12. 各領域驗收不可互相替代

### 12.1 共用 Recorder 驗收

1. 使用者開啟診斷開關時，會主動呼叫 `startDiagnosticSession`；Session 建立後第一筆事件為 `diagnostic_session_started`，不得只切換 UI boolean。
2. 啟動命令失敗時，介面不得顯示診斷已啟動，且不得送出 correlation 或 Edge 自訂診斷資料；關閉開關會主動呼叫 `stopDiagnosticSession`。
3. 同一 Session 可同時寫入四個 domain，事件不互相覆蓋。
4. v1 舊匯出仍可讀；v2 schema 與所有新欄位有明確型別驗證。
5. `operationRef`、`correlationId`、`rpcOperationId`、`pendingRevisionId` 不會混用。
6. ID 產生失敗時不輸出假 UUID，且 coverage 明確標示不完整。
7. data allowlist 同時驗 key、型別、enum、字串長度及數值範圍。
8. 不合法欄位不會進入 JSON；rejectedFieldCount 可觀測。
9. 10,000 event cap 由整個 Session 共用；超限標示 truncated。
10. write failure、queue pending、IndexedDB unavailable、partial export 均有可測試的 integrity 結果。
11. Recorder 故障不改變產品操作結果、不觸發額外業務 RPC。
12. Session reload／PWA restart 使用相同 sessionId、新 bootRef；不假設舊 React State 保留。

### 12.2 Weather 專屬驗收

- 每個 target 有 targetRef，並能串接 target creation、cache decision、Edge result、response mapping、State commit、UI render。
- Daily provider group 對多 target fan-out 時，每 target 都有獨立 result。
- Effect cleanup、response discard、network abort 三者可區分。
- LocalStorage、Daily／Interval DB cache、coordinate cache 分層。
- `showWeather` 手動、auto-disable、rebase、cloud readback provenance 可辨識。
- 不重新實作或重新調查 BUG039 fresh-cache remount 去重。

### 12.3 Route 專屬驗收

- 每個前端 route request 可用 correlationId 找到 Edge ingress，或標記 not_observed。
- 每個 Edge invocation 有 edgeRequestId；每次實際 Provider fetch 有獨立 providerAttemptId，開始／完成事件使用同一 ID。
- Cache hit、Reservation busy、quota denied、Provider dispatch、HTTP response、parse result、Estimate adoption 分開記錄。
- Route Edge 自動化測試須驗證：有效 UUID correlation 才輸出固定 action enum；缺少／無效 correlation 不輸出自訂診斷事件；Provider success／HTTP failure 都輸出 correlated start／completion；Transit fallback 的兩次 fetch 使用不同 providerAttemptId、相同 correlationId 及遞增 attemptIndex。
- Google fetch attempt／HTTP response／Cloud Billing 聚合分開統計；billable count 無來源時保持 UNKNOWN。
- Estimate invalidation、attachment、save、Cloud readback 與 reload source 分開判讀。
- 不重做已 PASS 的新增卡片／刪除中間卡片案例。

### 12.4 Trip Editor 專屬驗收

- 一次 submit 的 operationRef 串起 submit、Lease、CAS、hydration、Version、Save RPC、Readback、Pending 與 UI。
- rpcOperationId 與實際 p_operation_id 完全一致；不同 RPC attempt 不重用。
- Pending revision 獨立且 revision guard 不會被舊操作覆蓋。
- Metadata CAS 成功後 Participant hydration 失敗可明確辨識 Save RPC 尚未開始。
- Save RPC error + Readback failure 必須為 outcome_unknown。
- Save RPC saved=true 時維持既有策略，不額外新增成功後 Readback。
- 不重查 2026-11-28 的 43 次 Save RPC、不重跑 T0–T8、不重試 query_logs。

---

## 13. 實作前必要檢查與交付切分

本節只定義設計核准後應驗證的最小工作範圍，不是實作授權。

| 工作包 | 範圍 | 主要驗收 |
|---|---|---|
| DIAG-1 Recorder contract | 共用 envelope、domain、typed allowlist、ID、Session／Export v2、integrity | v1／v2 compatibility、sanitizer、queue、cap、partial export |
| DIAG-2 Weather instrumentation | target／Effect／cache／response／State／DOM／showWeather | Weather target end-to-end integration |
| DIAG-3 Route instrumentation | 診斷啟用時 JSON body correlation、Edge request／provider attempt、Estimate／save／readback | mock Edge／Provider／fallback／persistence |
| DIAG-4 Trip Editor instrumentation | submit／Lease／CAS／hydration／Save RPC／Pending／UI | 三種 Trip Editor 操作階段化重現 |
| DIAG-5 Edge／release validation | 依核准範圍驗證 Weather／Route Edge logs、Session gating、既有環境旗標與部署邊界 | 本機／測試／正式部署分開驗收 |

建議先完成 DIAG-1 的契約與相容性測試，再依各 domain 獨立實作；不要求三條線同時修改，也不改變各自調查依賴。

---

## 14. 尚未核准與禁止事項

- 不新增 DB、table、RPC、migration、Trigger、Cron、Edge Function、遠端診斷資料庫或第三方 log service。
- 不新增 Provider endpoint、不增加 Google Routes／Open-Meteo fetch 次數。
- 不增加成功後 Readback、不為診斷增加 Workspace hydration 或一般 Trip reload 次數。
- 不改 Weather／Route／Trip Editor 產品邏輯、Cache、Lease、CAS、Retry、Eligibility 或 UI 行為。
- 不把 sessionId、原始 Trip／Card／Place ID、Email、座標、日期、內容、Token 或 Secret 傳給 Edge。
- 不以時間接近、相同 dayCount、相同卡片數量或猜測 payload 將不同操作硬配對。
- 不將 Edge HTTP 200、Provider HTTP 200、Save Promise resolve、local Pending 寫入或 State setter 呼叫單獨判定為端到端成功。
- 不將診斷設計完成解讀為 W-01／M-01／T-01 根因調查完成。
- 不開始 W-02／M-02／T-02；T-02／T-03 仍受 T-01 PASS 前置限制。
- 未取得實作核准前，不修改任何程式、測試、DB、RPC、Secrets、Edge Function、部署或 Git。

---

## 15. 來源與依據

- `docs/decisions/README.md`：主線調查入口、狀態與流水號順序。
- `docs/decisions/active/ADR-002-2026-11-30-route-flicker-diagnostics.md` §13／§14：T-01 問題定義、W／M／S／T 獨立性與禁止重查條件。
- `docs/decisions/active/ADR-005-S4-diagnostic-export-and-admin-access-approval.md`：既有 PWA diagnostics snapshot、VersionInfoModal 固定入口、super_admin 權限 gate 與 BUG039 recorder 保護邊界。
- `docs/decisions/active/W-01-weather-new-card-forecast-visibility.md`：W-01 原始問題、BLOCKED 原因、BUG039 排除及 2026-12-02 核准後的本機診斷補強實作／驗證紀錄。
- `docs/decisions/active/M-01-map-route-request-validity-persistence.md`：M-01 現有證據、Route 計數單位、保存讀回缺口及不重做 PASS 案例限制。
- `docs/decisions/active/T-01-trip-editor-first-save-after-day-increase.md`：T-01 操作順序、候選路徑、根因 BLOCKED 及禁止重查事項。
- `docs/decisions/active/W-01-weather-diagnostics-design.md`：Weather target／Effect／State／UI／showWeather 設計。
- `docs/decisions/active/M-01-map-route-diagnostics-design.md`：Route correlation／Edge／Provider attempt／Estimate／Cloud readback 設計。
- `docs/decisions/active/T-01-trip-editor-save-diagnostics-design.md`：Trip Editor operation／Lease／CAS／Save RPC／Pending／Readback 設計。
- `src/utils/temporaryRouteDiagnostics.ts`：目前 IndexedDB、Session、event envelope、allowlist、writeQueue、event cap 及 JSON export 實作。
- `docs/08_開發規範.md`：決策索引、權威文件及 Proposed／Accepted 邊界。
- Supabase Edge Functions logging：<https://supabase.com/docs/guides/functions/logging>（invocation 自動記錄、body 不保存及自訂 log 限制）。
- Google Maps Platform Routes API Usage and Billing：<https://developers.google.com/maps/documentation/routes/usage-and-billing>；Reporting：<https://developers.google.com/maps/reporting-and-monitoring/reporting>（API request 與 SKU／帳務彙總的區別）。

---

## 16. 文件交付狀態

- **完成：** W-01、M-01、T-01 三份領域設計已直接修訂並對齊共用 v2 envelope、識別碼語意、random opaque refs、typed allowlist、10,000-event shared cap、Recorder integrity／partial export、v1／v2 相容性及領域專屬事件邊界；DIAG-01 已同步更新統合結果與 ADR-005 S4 相容限制。
- **已解決的設計衝突：** traceId／operationRef 語意混用、Target／Estimate fingerprint 隱私、跨 reload ref 假配對、每線 event budget 不一致、typed allowlist 不足、write failure 後無 partial export 規格、null／fallback ID 不一致。
- **已核准（2026-12-01）：** 共用 v2 event envelope／v1 相容原則、統一 operation／correlation ID、opaque refs 與 runtime 邊界、每 Session 10,000-event cap、Recorder integrity／partial export、typed allowlist、隱私保護、UI 階段語意、不新增診斷用遠端讀取、保留 ADR-005 S4／BUG039 既有行為、診斷開關主動呼叫 `startDiagnosticSession`／`stopDiagnosticSession`、Route POST action 自訂 log 與 Provider attempt 記錄僅在有效 Session 下執行、JSON body correlation、Billing 不主動查詢且無資料時標示 UNKNOWN。
- **仍待核對：** Edge log retention／sampling／查詢完整度；核對完成前缺失記錄維持 `not_observed`。
- **2026-12-01 平台文件核對（非專案設定證據）：** Supabase 文件將 Edge invocation 與 console output 分為 `function_edge_logs`／`function_logs`，可用 `execution_id` 關聯；自訂 console log 上限為每 Function 每 10 秒 100 筆、單筆訊息 10,000 字元，這是平台速率限制，不等同可設定 sampling rate。官方公開 retention 表只明確列出 API／Database logs，不能據此推定 Edge Function logs 的實際保留期。Logs Query allowance 超額可能使查詢降級、縮短 retention 或暫停存取，但本專案方案／用量狀態未取得。專案 ref `omnnmpcbcicpltkkobae`，目前 `weather-forecast` v17、`travel-route` v21 為 ACTIVE；此資訊不代表診斷版本已部署。**
- **2026-12-01 Dashboard 實證（Free plan）：** Logs 頁面篩選 Edge Function、Last 24 hours 顯示 140 筆；Log Drains 頁明確要求升級 Pro／Team／Enterprise，Free plan 無外部 Log Drain。`travel-route` Overview 列出 4 筆過去 24 小時 502 POST（10:19:11、09:23:05、09:22:50、09:22:40）；該頁提示統計可能延遲最多 24 小時。從 Overview 的 View logs 開啟歷史錯誤後，單筆 2026-12-01 10:19:11 POST 502 明細 Raw JSON 提供完整 `execution_id`、`function_id`、`version=21`、`execution_time_ms=793`、`response.headers.sb_error_code=EDGE_FUNCTION_ERROR`，並內嵌 `function_log_count=1` 及 `function_logs` 陣列。該陣列只有 `booted (time: 32ms)`（event_type=Boot），時間為 10:19:10.877；Timeline 顯示 OPTIONS 200、+52ms、POST 502、+861ms，之後 shutdown +75.02s。這已實證平台能在同一筆 invocation detail 中以 execution_id 對應並內嵌 Function log，但該案例只證明 boot event；未證實可取出自訂 route action／correlation log。該 event 不應被當成程式錯誤根因。
- **仍待核對：** 專案實際 Edge log retention、平台是否有 sampling（目前只能確認 rate limit，不等同 sampling）、跨頁查詢完整度／延遲；單筆實證不足以證明整段時間或所有 Function logs 完整。依既有規則不重試 `query_logs`。
- **後續明確授權與實作：** 使用者於 2026-12-01 另行明確要求依核准計畫開始程式落地，並於完成後要求 commit/push。實作已提交於 `560ea756b3920e5b616161e10d3987be6eb3aad1`（`實作共用診斷 Session 與三主線事件追蹤`）；範圍包含前端共用 Session／Recorder、Weather／Route／Trip Editor 診斷事件，以及 Weather／Route Edge 診斷記錄。targeted version read 仍明確不新增。
- **本次後續驗證（2026-12-01）：** `npm run lint` PASS；`npm run build` PASS（含 App／Node TypeScript no-emit、專案 regression、PWA build 與 postbuild security checks）；`verify:temporary-route-diagnostics`、`verify:weather-request-diagnostics`、`test:weather-diagnostic-recorder`、`test:weather-request-diagnostics`、`test:weather-edge-diagnostics` PASS；`verify:travel-route`、`verify:v3913-commons-batch`、`verify:v3913-commons-contract`、`verify:v390-place-photos` PASS；`deno check --cached-only supabase/functions/travel-route/index.ts` 與 `deno check --cached-only supabase/functions/weather-forecast/index.ts` 均 PASS。原 `travel-route` 23 個型別錯誤根因已確認：`ReturnType<typeof createClient>` 擷取泛型函式回傳型別時，Supabase schema 泛型退化為 `never`，造成資料表欄位推斷及 Client 參數相容性錯誤；改用明確 `SupabaseClient` 型別別名後 23 個錯誤全數消失，未修改資料表 schema 或 runtime 行為。一般非 cached-only `deno check` 本輪因依賴解析長時間無輸出而取消；cached-only 檢查已在既有依賴快取下完成完整型別檢查。另為通過 lint，`src/utils/temporaryRouteDiagnostics.ts` 啟動失敗包裝錯誤補上 `{ cause: error }`。上述本輪程式與文件修改尚未 commit。
- **2026-12-02 Route Edge 自動化測試補強：** 新增 `supabase/functions/travel-route/diagnostics.ts`，將 Route action correlation gate 與 Provider fetch 診斷封裝為可獨立測試、並由 `index.ts` 實際呼叫的共用 helper。新增 `supabase/functions/travel-route/diagnostics.test.ts`（4 tests）及 npm 入口 `npm run test:route-edge-diagnostics`。測試涵蓋有效／無效 correlation、固定 action enum／未知 action 降級、Provider success 與 HTTP 503 failure、無有效診斷 context 時靜默，以及 Transit fallback 兩次 fetch 的相同 correlation／不同 providerAttemptId／attemptIndex 1、2。測試揭露舊實作缺少 providerAttemptId，現已在每次實際 fetch 產生獨立 UUID v4，start／completion 共用該 ID。此為本機 mock fetch 測試，不呼叫 Google、Supabase 或正式環境；不證明正式 Edge logs 已部署或可查詢。
- **2026-12-02 驗證：** `npm run test:route-edge-diagnostics` 4/4 PASS；`npm run verify:travel-route` PASS；`deno check --cached-only` 對 `travel-route/index.ts`、`travel-route/diagnostics.test.ts`、`weather-forecast/index.ts` 均 PASS。`verify:travel-route` 曾因原本斷言 Provider fetch 必須位於 `index.ts` 而失敗；已更新靜態契約檢查，改核對抽出的 `diagnostics.ts` 並確認 `index.ts` 呼叫該 helper，重跑後 PASS。
- **已完成／尚待驗收：** Weather／Route Edge diagnostics instrumentation 已隨 V3.11.17 DEBUG 部署（`weather-forecast` ACTIVE v21；`travel-route` ACTIVE v24）；V3.11.16 Weather Session gating 為前一階段部署紀錄。未新增 migration、正式 DB 資料修改或 Secret／Cron 變更。T-01 前端 diagnostics instrumentation 尚未隨後續版本部署。仍待有效登入 Session 的自訂 Edge action／correlation logs 查閱、Edge log retention／sampling／查詢完整度，以及 Android PWA lifecycle／T-01 三種操作的實機事件鏈驗收；不得以本機測試代替正式端到端驗收。
- **2026-12-02 Weather Edge gating 舊盤點狀態更正：** §11.5 的 Accepted 修正已完成實作及 V3.11.16 DEBUG 部署；本項不再是 Proposed／待實作。部署版本、測試、正式環境變更邊界及仍待驗收項目，以 §11.5 實作紀錄與本節「已完成／尚待驗收」條目為準。
- **2026-12-02 T-01 Trip Editor diagnostics implementation（依使用者明確授權）：** 已補齊既有 Trip Editor 編輯保存鏈的診斷事件，不新增任何遠端 RPC／DB query／Provider fetch／成功後 Readback。範圍包含 Modal submit／validation／縮短天數二段確認、App Lease／remote-change preflight／UI state commit、Workspace cloud snapshot／path／local Pending write／version guard／metadata CAS／Pending settle／local convergence／post-save cleanup、Participant email hydration session lookup 與 RPC outcome、Version read、Save RPC dispatch／result／error、既有 error-only Readback、Metadata version conflict recovery、Lease release、封面清理／editor sync／Trip list refresh。T-01 operationRef 從 Modal 開始延續至 App／Workspace；rpcOperationId 為實際傳入 p_operation_id 的 UUID；pendingRevisionId 獨立關聯。Recorder typed allowlist／enum 已擴充 T-01 必要欄位，並修正 dot-style trip_editor event domain classification；session lookup error、無 Session、mapping invalid、RPC error 均分別辨識。一般 Trip load 與卡片 Pending autosync 不會被誤標成 Trip Editor submit；衝突解決 recovery 使用獨立 operationRef。變更檔案：`src/App.tsx`、`src/components/TripEditorModal.tsx`、`src/hooks/useTripWorkspace.ts`、`src/services/tripCloudService.ts`、`src/services/tripRepository.ts`、`src/services/itineraryCloudSaveService.ts`、`src/utils/tripVersionRecovery.ts`、`src/utils/temporaryRouteDiagnostics.ts`、`scripts/test-weather-diagnostic-recorder.mjs`、`scripts/verify-v398-trip-version-recovery.mjs`。自動驗證：公司端 Node 22.23.2／npm 10.9.8 下 `npm run lint` PASS、`node scripts/test-weather-diagnostic-recorder.mjs` PASS（含 Trip Editor event persistence／JSON export／privacy／operationRef／rpcOperationId assertions）、`node scripts/verify-v398-trip-version-recovery.mjs` PASS、完整 `npm run build` PASS（全專案既有 regression、App／Node TypeScript no-emit、PWA production build、postbuild browser-security／Weather bundle checks）。以上均為本機驗證；尚未以真實登入 Session 完成三種 T-01 操作（增加天數首次失敗、同目標重試、減少天數成功）的實機事件鏈驗收，因此 T-01 根因調查仍 BLOCKED，不宣稱已定位原始故障。本次未修改正式 DB／Secrets／Cron，未執行部署、commit 或 push。
- **仍待核對：** Edge log retention／sampling／查詢完整度，及使用者端實機 T-01 三種操作的事件鏈／UI commit；缺失 Edge 記錄仍標記 `not_observed`，不得推論未執行。
- **目前狀態：** 共用 Recorder、W-01 Weather、M-01 Route 及 T-01 Trip Editor 診斷 instrumentation 均已進入本機程式；本次 W／M／T-01 相關 TypeScript、Deno、Recorder／request tests、lint、production build 與 docs links 驗證 PASS。2026-12-02 W-01／M-01 新增前端與 Edge 診斷已隨 V3.11.17 部署；正式 Edge 為 weather-forecast v21、travel-route v24。W-01、M-01、T-01 根因調查仍各自 BLOCKED；設計、instrumentation 完成或 Edge 部署均不等於根因調查 PASS。
- **下一步：** 在有效登入 Session 分別重現 W-01 Weather 新增／修改卡片、M-01 Route request／estimate save／正常 Cloud reload，以及 T-01 三種已定義操作並匯出診斷 JSON；核對各自事件鏈與正式 Edge logs。依觀察到的證據判定根因，不新增遠端讀取。正式 Edge log retention／sampling／查詢完整度，以及有效 Session 的自訂 log 端到端查閱仍待完成；本次部署未變更 DB／Secrets／Cron。

---

## 17. 2026-12-03 M／W／T 新紀錄需求整合審查

### 17.1 審查範圍與基準

本輪依 `docs/decisions/README.md`、本文件 §3–§14、W-01 設計 §18、M-01 診斷缺口計畫、T-01 主線文件 §9、ADR-001／ADR-002 保存契約及目前 develop 工作樹進行唯讀整合審查。審查目的為確認新提案與既有 Accepted 契約的相容性、辨識需補充的 schema／生命週期條件，以及分開診斷需求與產品行為變更。

- Git 基準為 `develop`／`origin/develop` 同步於 `8db94d3`。審查開始時工作樹已有 5 個修改檔案；均屬既存工作，不覆寫、不重設、不提交。
- 本節僅記錄審查結果；不把 Proposed 升為 Accepted，不授權新程式／測試實作、Edge 部署、DB／Secrets／Cron 操作或 Git 操作。
- W-01、M-01、T-01 根因調查各自維持 BLOCKED；本輪的設計審查結果不能取代各主線實機證據及 Exit Gate。

### 17.2 共用契約核對

以下既有 Accepted 契約不因新提案而修訂：

1. v2 envelope 頂層識別碼及 opaque refs、typed allowlist、每 Session 共用 10,000-event cap、Recorder integrity／partial export、v1／v2 相容及隱私規則。
2. 只在有效診斷 Session 中產生新增的診斷事件／correlation；診斷關閉時不增加診斷資料。
3. 診斷只觀測既有業務流程；不增加 DB／RPC／Provider fetch／成功後 Readback，不改業務 Eligibility、Cache、Retry、Lease、CAS 或 UI 行為。
4. 前端 JSON 與 Edge structured logs 是兩個獨立證據來源；Edge log coverage、retention、sampling、查詢完整度未核實前，缺少事件只能標示 `not_observed`，不得推論該階段未執行。
5. ADR-005 S4／BUG039 既有入口、權限、紀錄與去重行為保持不變。

### 17.3 W-01 §18 提案審查

**審查結論：方向與既有診斷契約大致相容，仍為 Proposed；其中 WP-01 是修正目前程式未正確實現既有 Accepted envelope 型別的必要缺口。**

| 工作包 | 審查結果 | 必要邊界／待補條件 |
|---|---|---|
| WP-01 generation typed refs（P0） | 符合 DIAG-01 §5 的頂層 `generation` 整數語意；目前 `buildV2Event()` 對 `input.refs` 一律呼叫 UUID v4 validator，會拒絕合法整數 generation，並增加 rejectedFieldCount。 | 頂層 generation／previousGeneration／nextGeneration 使用各自既有 bounded integer 規則；所有 opaque refs 仍須 cryptographically secure UUID v4。不得放寬成任意 number/string，也不得變更 schemaVersion、Session、cap 或其他 ref 語意。 |
| WP-02 parent operation continuity（P0） | 可補足 toggle／save／target 因果鏈，與 operationRef 語意相符。 | 同一 create/edit operation 才共用 parent operationRef；新卡在正式 card identity 建立前不得產生 cardRef。並行卡片操作不可共用／覆寫單一全域 current operation context；事件須沿明確操作 context 傳遞，避免交錯污染。 |
| WP-03 Effect-to-target context（P0/P1） | effectRef／generation 從 target create 延續到 UI，可強化現有階段關聯。 | 只傳遞已存在的 Effect context；不改 Effect dependencies、cleanup、abort、cache、State 或 request 行為。generation 依 WP-01 的頂層整數契約處理。 |
| WP-04 Edge validation subreason（P0） | 可用同一次已取得的 Trip snapshot 將既有 broad rejection reason 細分為安全 enum。 | 必須證明 accepted／rejected 結果、HTTP／response 業務語意與 Provider dispatch 完全不變；不可增加 SELECT／DB read、RPC 或把原始 ID／內容寫入 log。 |
| WP-05 per-POST edgeRequestId（P1） | 與 DIAG-01 每 POST 一個 Edge request identity、每次 retry 使用新 request ID 的語意一致。 | 一次 POST 內 batch items／ingress／response 使用同一 ID；retry 產生新 edgeRequestId，logical correlationId 與 targetRef 維持原關聯。不得把 Supabase execution_id 當作自訂 edgeRequestId，兩者只有在有可驗證關聯時才可互相對照。 |
| WP-06 showWeather provenance（P1） | 可觀測既有 merge／readback 的欄位來源與結果。 | 僅記錄既有流程已取得的 boolean／enum／version presence 等摘要；不得加讀取、匯出原始 Trip/Card 欄位或完整 payload。 |
| WP-07 auto-disable save outcome（P2） | 可補足 Promise resolved 與實際 local／cloud save outcome 的差異。 | 只能使用既有 callback 回傳值；不得重複保存、增加 readback 或改 auto-disable 行為。 |
| WP-08 viewport observation（Conditional P2） | 非第一輪必要。 | 僅當 R1 證明 DOM connected／computed visible 仍不足以解釋實際不可見症狀時再考慮；不先行加入長期 observer。 |

**W-01 額外整合條件：**

- 現有 typed data allowlist 尚無 M 提案的 `endpointRole` enum；這是 domain data schema 缺項，不得將其混入頂層 refs。W 的 generation 則是頂層 envelope 數字，必須在 ref sanitizer 與 data sanitizer 之間明確分流。
- WP-02 與 WP-03 應以同一 operation／Effect context 傳遞模型整合，不能各自引入互相競爭的 context store。
- R1（原始症狀／Trip A→B→A）與 R2（Effect signature）需分開 Session；不混合測試。
- 本輪沒有新 Android 實機證據；W-01 根因仍 BLOCKED，不開始 W-02。

### 17.4 M-01 M-D1／M-D2／M-D4 提案審查

**審查結論：三項方向均可在既有 Recorder／v2 envelope 範圍內處理，但需先補足事件 schema、context 清理及 equality 定義；全數維持 Proposed。**

| 工作包 | 審查結果 | 必要邊界／待補條件 |
|---|---|---|
| M-D1 endpoint opaque refs | 與既有 top-level `estimateRef`／`cardRef`／`placeRef` 相容；一筆 Estimate 以 origin／destination 兩筆 observation 能避免把端點折疊。 | `endpointRole` 必須新增為 domain data 的明確 enum（僅 `origin`／`destination`）；目前 sanitizer 尚未定義此 key／enum。raw Card／Place ID、place key、地址、座標與 Estimate payload 不得輸出。五種 caller 均須使用既有 travel node adjacency 語意，不能假設陣列下一項就是 destination。 |
| M-D2 same-runtime context accumulation | 只在記憶體累積 Trip＋estimateRef context，並在對應的既有 Cloud hydration／error-recovery snapshot 上比較，符合不新增 remote read／不跨 runtime 持久化原則。 | 必須定義 consume／retain／discard 生命週期：僅正確 Trip、有效 revision 及真正 Cloud snapshot 可消費；Local／Pending、offline、null／failed snapshot、stale revision 不得消費。另需設定有限的 context 數量／生命週期及清理點；超限或 runtime 結束時只能標示不可比較／unknown，不可靜默遺失後宣稱完整，也不可把 context 寫入 LocalStorage／IndexedDB。 |
| M-D4 Estimate persistence equality | 將 content equality、expiry validity、hydration source 分開是正確方向；missing baseline 必須為 UNKNOWN。 | endpoint refs 是 runtime-scoped alias，不是 Cloud 持久化欄位；只能在同一 runtime 由既有 snapshot 重新映射同一 opaque refs 後比較，不可持久化或跨 reload 配對。原始 originKey／destinationKey、queriedAt／expiresAt、地址／日期時間不得寫入診斷 JSON；只能在記憶體內比較並輸出安全結果／boolean／enum。 |

**M-01 equality 欄位未決項：**

- `mode`、`durationSeconds`、`distanceMeters`、起訖端點身份及 Transit `departureTimeBasis` 是既有 Estimate 資料的語意欄位候選；仍需確認各欄位的精確比較規則及 optional/missing 語意。
- `expiresAt` 需拆成「保存欄位是否一致」與「目前 expiryValid」；已過期但保存內容相同，不得直接判為 persistence mismatch。
- `queriedAt`、`transitDaytimeFallback`、`transitVehicle` 暫不升為必要 equality 欄位；須先決定它們是 persisted content、calculation semantics 或 provenance。未定義前不得以缺少它們宣告 mismatch。
- 不論本次 hydration 選取 Cloud、Local 或 Pending，均須分開記錄 source 與 comparison result。沒有既有 Cloud snapshot 或 baseline 時為 comparison unavailable／UNKNOWN，不能以新增讀取補足。
- 工作樹既有 M-01 變更已將 Estimate owner refs 移入 v2 envelope 並擴充 dedupe signature；此變更與本提案方向相容，但不等同 M-D1 endpoint pair／M-D2 context／M-D4 完整 equality 已完成。

### 17.5 T-01 §9 提案範圍審查

**審查結論：T-01 診斷事件契約相容；但 §9.2 的主要修改不是「紀錄功能」，而是 Trip 保存產品行為與交易順序變更，不能納入 DIAG-01 診斷實作授權。**

- 已有 Trip Editor instrumentation 的 operationRef／rpcOperationId／pendingRevisionId／Lease／CAS／Save RPC／Readback／Pending／UI 階段語意，均符合 DIAG-01 §6、§7、§8、§12；現有已授權的本機診斷事件不需另造第二套。
- §9.2 的 per-Trip coordinator、Editor／autosync 互斥、修改 Pending dispatch 時點，以及增加天數 Save RPC→Metadata CAS、減少天數 Metadata CAS→Save RPC，會改變真正的保存順序、版本推進及中間雲端狀態，屬產品保存流程修正，而非單純 diagnostics instrumentation。
- 這些變更觸及 DIAG-01 §1.2／§14「只觀測、不改產品 Lease／CAS／Save／Retry 行為」邊界。不得以 DIAG-01 審查或既有 T-01 diagnostics 授權推導為已核准修改。
- T-01 §9.4 的 TDD-01～04、05～20 可作為獨立保存流程修正的候選驗收，但必須先由 T-01／ADR 決策路徑另行確認保存順序、CAS version／updated_at 與 DB trigger 相容性、部分成功 recovery 及 immutable Cloud baseline；尤其增加天數先 Save RPC 後 CAS 的版本基準與 CAS 失敗後 Pending recovery，尚不能只靠 Gateway 時序或靜態 parser 規則認定安全。
- 本輪不修訂 ADR-001、不放寬 `isTripContent()`／`toTripRecord()`、不變更 Lease／RPC／DB，也不開始 T-01 產品流程實作。T-01 根因與三種真實登入 Session Exit gate 仍 BLOCKED；T-02／T-03 不開始。

### 17.6 整合後的工作邊界與交付順序建議

1. **共用 Recorder contract 修正：** 先以 TDD 修正頂層 generation 數值驗證，保留 opaque UUID v4 驗證；同時在 schema 審查通過後為 M 的 `endpointRole` 加入明確 enum 與 privacy/export regression。這是共用 Recorder 層，不改 event schemaVersion、event cap、queue、Session 或歷史 v1 格式。
2. **W-01 diagnostic refinement：** WP-01 至 WP-07 依 P0→P1→P2 的相依順序補齊；WP-08 只由 R1 實機結果決定。WP-02／WP-03 共用 parent／Effect context，不建立第二套追蹤機制。
3. **M-01 Route Estimate diagnostic refinement：** M-D1 先建立雙 endpoint envelope observation 與五 caller pairing；M-D2 再驗證同 runtime context 累積／Trip 隔離／有限清理；M-D4 最後依明確欄位契約比較。不得加入成功 Save 後 Readback。
4. **T-01 保存流程方案：** 從 DIAG-01 instrumentation workstream 分離，沿 T-01／ADR 專案決策程序獨立審查。只有在另行核准保存行為變更後才可進行相應實作與 20 項 TDD。
5. 所有 Proposed 工作包均須使用 Red→Green→Regression，並分別記錄本機測試與 Android／正式 Edge 驗收；任何診斷 incomplete／not_observed 不可宣稱領域端到端 PASS。

### 17.7 審查狀態與下一步

- **本輪整合審查：** Review completed；沒有修改或取代既有 Accepted 契約。
- **仍為 Proposed：** W-01 §18 WP-01～WP-08；M-01 M-D1／M-D2／M-D4；以及 T-01 §9 的保存流程修正提案。
- **可確認符合既有契約的方向：** W generation typed validation、W operation／Effect continuity、W same-snapshot validation subreason、M endpoint opaque refs／same-runtime readback context／unknown equality、T 現有診斷階段事件語意。
- **尚待明確決策：** M `endpointRole` enum 及 equality 欄位；M context 清理政策；W／M 新診斷工作包的實作授權；T-01 保存順序與 coordinator 的獨立產品決策。
- **仍待外部證據：** 有效登入 Session 的 W／M／T 操作事件鏈、Android R1／R2、正式 Edge 自訂 log 可查閱性及 retention／sampling／query coverage。缺失資料仍標示 `not_observed`。
- **Git／程式狀態：** 本輪僅更新本文件與決策索引；未修改程式、測試、DB、Secrets、Cron、Edge 部署，未 stage／commit／push。原有工作樹修改保留。
- **下一步：** 等候使用者對 Proposed 診斷工作包與 T-01 獨立保存流程方案分別作成決策；未取得明確授權前，不開始新提案的程式／測試實作。

---

## 18. 2026-12-03 第二輪整合審查：DIAG-01 統一負責跨線診斷實作與 TDD

### 18.1 責任界定與本輪證據

DIAG-01 是 M／W／T 診斷紀錄程式的統合工作線，負責跨線需求審查、共用事件與 Recorder 契約、整合修改設計、跨線 TDD、實際整合及回歸驗收。W／M／T 保留領域問題定義、專屬事件語意及各自根因 Exit Gate；不得因此把共用診斷需求退回三條線分別設計／實作，也不得建立第二套 Recorder。

本輪重新讀取目前 develop 的 M-01 診斷設計、M-01 2026-12-03 gap／TDD plan、M-01 A–E 調查主檔、W-01 §15–§18、T-01 diagnostics design、T-01 §9 保存流程提案、DIAG-01 §5–§14、ADR-001／ADR-002 相關契約及實際 Recorder／caller 程式。不是沿用先前摘要作為審查證據。

Git 基準：develop／origin/develop 同步於 cdb33f9；工作樹僅有 DIAG-01 主檔及 docs/decisions/README.md 兩份既存修改。本輪保留，未重設、覆寫、commit／push。

本輪交付為重新審查與整合修改計畫；尚未開始程式／測試修改。Proposed 內容仍須使用者核准後實作。T-01 §9 產品保存交易變更另列，不因 DIAG-01 統合責任而自動納入診斷程式授權。

### 18.2 實際程式事實與上一輪更正

1. src/utils/temporaryRouteDiagnostics.ts 的 RouteDiagnosticEvent.generation 型別及 numberBounds 已定義 bounded integer；但 buildV2Event() 目前對 input.refs 逐欄一律呼叫 isUuidV4(value)。因此放在 envelope refs 的 generation／previousGeneration／nextGeneration 整數會被拒絕。這是共用 Recorder 對既有 DIAG-01 envelope 型別的實作缺口，應由 DIAG-01 統一修正。
2. 同檔 SAFE_DIAGNOSTIC_KEYS／stringEnums 尚未定義 M-01 提案的 endpointRole。它是 domain data 固定 enum，不是 opaque ref；須加入明確 enum allowlist，沿用一般 typed sanitizer 的拒絕及 rejectedFieldCount 行為。
3. src/hooks/useTripWorkspace.ts 的 routeEstimateReadbackContextRef 現在已是 array，但 Save 時仍以 routeEstimateReadbackContextRef.current = routeEstimateDiagnostics 覆蓋前一批。M-D2 真正缺口是多批 context 的累積、去重、Trip 隔離、revision 配對、成功消費及有限清理生命週期，不是把 scalar 改成 array。
4. M-01 gap plan 已將先前 owner refs 修正排除於 M-D1：saved_estimate_validation 的 origin owner cardRef/placeRef 已放入 envelope；尚缺每筆 Estimate 的 origin／destination paired endpoint observation 與五種 Save caller 正確配對。新計畫不應重做既有修正。
5. ItineraryPage 的五種 Save caller 為 manual-save、card-save-auto-route、card-delete-auto-route、copy-cards-auto-route、time-adjustment。端點配對必須沿用 itineraryTravel.ts 的有效旅行節點／相鄰路段語意，不可用陣列下一項推定 destination。
6. T-01 diagnostics design 的 operationRef／rpcOperationId／pendingRevisionId、Lease／Metadata CAS／Version／Save RPC／既有 Readback／Pending／UI 分層事件，已於 2026-12-02 取得明確授權並完成本機實作／驗證。這不是本輪待重新設計的 Proposed diagnostics 工作；DIAG-01 應將它納入共用 schema／privacy／cap／Session gating／跨 domain regression。
7. M-01 新計畫明確排除 M-D3 跨完整 runtime reload baseline 持久化，並禁止成功 Save 後新增 Cloud readback；兩者是整合硬性拒絕項，不得重新引入。

### 18.3 逐項審查意見

| 來源 | 審查決定 | DIAG-01 統合意見 |
|---|---|---|
| W WP-01 generation typed refs | 接受，修正實作 | 頂層 generation 依欄位 schema 做 bounded integer 驗證；opaque UUID refs 繼續 UUID v4 驗證。不能把 number 一概放行，也不能只在 data sanitizer 修補。 |
| W WP-02 parent operation continuity | 接受，修正 context 傳遞 | 一次 create/edit 使用單一 parent operationRef，連結 toggle／save／target；新卡正式 identity 建立前不產生 cardRef，Save 後僅使用既有正式 refs 補齊。並行操作不可使用單一 mutable global context。 |
| W WP-03 Effect-to-target context | 接受 | 沿既有 Effect context 傳遞 effectRef／generation／tripRef；不得改 Effect dependency、cleanup、abort、cache、State 或 request 行為。與 WP-02 共用明確 operation context。 |
| W WP-04 Edge validation subreason | 接受 | 以同一份已取得 Trip snapshot 的驗證結果回傳固定安全 enum；不得增加 SELECT／RPC，不得改 accepted/rejected、HTTP response 或 Provider dispatch。 |
| W WP-05 per-POST edgeRequestId | 接受 | 每次實際 POST 一個 edgeRequestId；POST 內 batch items／Edge events／response 共用；retry POST 使用新 ID，logical correlationId／targetRef 不變。不得與 Supabase execution_id 混為一談。 |
| W WP-06 showWeather provenance | 接受，限既有值 | 記錄現有 merge／readback 已取得的 boolean／enum／version presence、source／conflict 摘要；不得新增 readback 或輸出原始 Trip／Card。 |
| W WP-07 auto-disable save outcome | 接受，限既有 callback | 區分 Promise resolved 與 localSaved／cloudSynced；不重複保存、不新增 readback、不改 auto-disable。 |
| W WP-08 viewport observer | 暫不接受第一輪 | 只有 R1 仍證明 DOM connected／computed visible 不足以解釋症狀時，才另評估一次性 viewport observation；不加入常駐 observer。 |
| M M-D1 endpoint pair | 接受，補 schema | 每筆 Estimate 產生 origin／destination 兩筆 endpoint observation，共用 estimateRef／correlationId／operationRef；envelope cardRef／placeRef 分別指向端點；data 只增加 endpointRole=origin／destination enum。既有 owner refs 修正不重做。 |
| M M-D2 context accumulation | 接受，補生命週期 | 以 Trip＋estimateRef 作 runtime 內待核對 context identity；支援同 Trip 多次 Save、跨 Trip 隔離、重複 hydration 去重。只在對應既有 Cloud snapshot／既有 error-recovery readback 真正取得時消費。Local／Pending／offline／null／failed／stale revision 不得消費。須定義有界容量／TTL／Session stop／runtime teardown 清理；超限標 incomplete／UNKNOWN，不可靜默丟棄後宣稱完整。 |
| M M-D4 equality | 接受，收斂欄位語意 | 同一 runtime 有可核實 baseline 與既有 Cloud snapshot 才比較。endpoint identity、originKey／destinationKey、mode、durationSeconds、distanceMeters、expiresAt 欄位內容、Transit departureTimeBasis 為 content equality 候選；expiryValid 獨立計算。queriedAt、transitDaytimeFallback、transitVehicle 暫列 provenance，不列必要 equality。缺 baseline／欄位為 UNKNOWN，不推定 mismatch。 |
| M-D3 跨完整 runtime 持久化 | 拒絕 | 不寫 LocalStorage／IndexedDB／DB／遠端，不用 fingerprint／hash／時間近似跨 runtime 配對。reload／PWA restart 後沒有 baseline 即 UNKNOWN。 |
| 成功 Save 後新增 Cloud readback／targeted version RPC | 拒絕 | 違反 DIAG-01 §11.6；僅觀察既有正常 hydration 與既有 Save error recovery readback。 |
| T 已有 Trip Editor diagnostics instrumentation | 維持 Accepted／已完成 | 不另造 T 專屬 Recorder，不重新實作已完成 instrumentation；納入共用 schema／privacy／cap／Session gating／跨 domain regression。 |
| T-01 §9 per-Trip coordinator 與天數保存順序 | 不納入 DIAG-01 診斷實作 | 這是產品寫入互斥與交易順序變更，不是紀錄埋點。保留 T-01 Proposed，由獨立產品／ADR 決策核准後執行其 20 項 TDD。DIAG-01 只確認現有 diagnostics 能觀測其階段，不改 Lease／CAS／Save RPC／Pending。 |

### 18.4 M-01 尚需補足的設計細節

1. Endpoint pair 採兩筆 observation；每筆 event 只使用一組 envelope cardRef／placeRef，endpointRole 為 domain enum。若 Place ref 不存在則省略，不產生假值；兩端事件以相同 estimateRef／operationRef 關聯。
2. 五種 caller 的 destination 由 caller 當時有效旅行節點／segment 結果取得，不在 Recorder 層重新計算路段。無法證明 destination 時標 endpoint coverage incomplete，不可猜測。
3. M-D2 使用 runtime memory only；依 Session／Trip／estimateRef 管理。只對可配對 Cloud snapshot 消費。容量上限及 TTL 須於實作前依現有 event budget／合理最大同時保存數訂出保守常數；達上限時停止新增 context 並記 incomplete，不可驅逐仍可能被 hydration 核對的項目而回報完整。Session stop 與 runtime teardown 清理；Trip A hydration 不清除 Trip B。
4. M-D4 的 originKey／destinationKey 只在記憶體內比較，輸出 boolean／enum，不輸出 key。expiresAt 欄位 equality 與 expiry validity 分離。無 baseline、Cloud snapshot 或必要欄位時為 UNKNOWN；Cloud／Local／Pending source 獨立記錄。
5. Save RPC saved=true、version 前進或 readbackObserved=false 均不等於 Estimate equality PASS；沒有既有 Cloud hydration 時維持 not_observed／UNKNOWN。

### 18.5 DIAG-01 統合修改計畫（同一工作線負責實作及 TDD）

使用者核准實作後，由 DIAG-01 統一建立測試、修改共用 Recorder，再完成 W／M domain wiring 與跨線 regression。W／M 不各自另建 Recorder／schema；T 已完成 instrumentation 只納入回歸。

**既有成果保留與差異導向測試規則（所有工作包均適用）：**

1. 以 `cdb33f9` 為既有成果基準，先核對並保留已完成的 Estimate owner refs、v2 envelope refs 與 dedupe 實作；不得回退、重寫或以新實作取代，也不得把已完成項目重新列為待辦。
2. 基準盤點須逐一核對既有 tests／verifier 已覆蓋的行為與案例。原有測試及 verifier 已完整驗證的相同案例，不得再建立重複測試；只為本次確認的差異、缺口或新回歸風險增加測試。
3. 每個程式修改工作包開始修改前，先執行其相關既有測試／verifier，確認舊測試仍通過並記錄基準結果；若既有測試已失敗，先判明是否為基準既存問題，不得把它混入新測試或宣稱由本次修改造成。修改後再執行新增差異測試及必要的既有回歸。
4. M-D1 僅新增 Estimate origin／destination endpoint pair 與五種 Save caller 的正確配對測試；不得重測或重做已完成的 owner refs、envelope refs、dedupe 案例。`endpointRole` enum 若確有缺漏，僅補足此配對所需的 schema 欄位與型別驗證，不擴張成既有 refs／dedupe 重建。
5. M-D2 僅處理 context 覆寫、累積、Trip 隔離、重複去重，以及正確消費／保留／丟棄與清理生命週期；不重複測試 owner refs、endpoint pair 或 equality。
6. M-D4 僅補齊核准欄位的完整 equality 比較與 `UNKNOWN` 判斷（含缺少 baseline／必要欄位／可用 Cloud snapshot）；不重測 M-D1 配對或 M-D2 context lifecycle，也不新增 Readback。

| 順序 | 工作包 | 預定檔案／元件 | RED → GREEN → REGRESSION |
|---|---|---|---|
| 0 | 基準與測試盤點 | AGENTS.md、DIAG-01、Recorder／Weather／Route／Trip tests | 固定 `cdb33f9` 基準，逐項盤點既有測試／verifier 覆蓋及尚缺差異；先執行相關舊測試確認基準，不改程式。 |
| 1 | 共用 envelope typed refs | src/utils/temporaryRouteDiagnostics.ts、scripts/test-weather-diagnostic-recorder.mjs | RED：generation number 在 envelope refs 被拒絕；測有效／非法 UUID、負數／小數／超界 generation。GREEN：依欄位型別分流驗證，保留 UUID v4 與 bounded integer。REGRESSION：IndexedDB persistence、export、rejectedFieldCount、10,000 cap、v1／v2 fixture、partial export。 |
| 2 | 共用 domain enum | 同上 Recorder、scripts/verify-temporary-route-diagnostics.mjs | RED：endpointRole 缺 allowlist；任意字串／錯誤 enum 被拒絕。GREEN：只允許 origin／destination。REGRESSION：既有 domain allowlist、敏感欄位拒絕、診斷關閉無額外事件。 |
| 3 | M-D1 endpoint observations | src/components/ItineraryPage.tsx、src/utils/itineraryTravel.ts、必要 Recorder／Route tests | RED：只針對 origin／destination endpoint pair 缺口及五種 Save caller 配對錯誤建立測試；涵蓋會暴露錯配的非旅行節點與中間節點刪除情境。GREEN：沿用既有 owner refs／envelope refs／dedupe，僅補兩端 observation 與五 caller pairing。REGRESSION：只執行相關既有 Route verifier 確認未破壞相鄰節點語意及業務 request；不複製既有案例。 |
| 4 | M-D2 context lifecycle | src/hooks/useTripWorkspace.ts、必要純 helper／Hook tests | RED：只針對 context 覆寫造成前批遺失、同 Trip 多次 Save 累積、Trip 隔離、重複 hydration 去重，以及錯誤 consume／retain／discard／清理時機建立測試。GREEN：修正上述 context 管理與生命週期；不改 endpoint pairing 或 equality。REGRESSION：只核對既有 Pending／Local／error-recovery 路徑及 hydration／遠端呼叫數不變，不重建其既有案例。 |
| 5 | M-D4 equality | src/hooks/useTripWorkspace.ts 或純 comparison helper、M tests | RED：只針對核准欄位完整 equality、欄位差異、expiry 欄位相等但已過期，以及 baseline／必要欄位／Cloud snapshot 缺失時的 UNKNOWN 建立測試。GREEN：補齊 content equality、expiry validity 分離及 UNKNOWN 判斷；不改 context lifecycle 或 endpoint pairing。REGRESSION：確認 Cloud／Local／Pending source 判斷及不新增 Readback；不重複 M-D1／M-D2 測試。 |
| 6 | W WP-02／WP-03 context integration | src/components/ItineraryPage.tsx、src/services/weatherForecastService.ts、Weather request tests | RED：toggle／save／target operationRef 斷鏈；Effect context 在 target／UI 缺漏。GREEN：沿明確 per-operation context 傳遞，不用 global current context。REGRESSION：並行卡片、Effect replacement、stale response、cleanup／abort 區分、cache／State／DOM 原有行為不變。 |
| 7 | W WP-04 validation subreason | supabase/functions/weather-forecast/index.ts、diagnostics.test.ts | RED：同一 snapshot 不同拒絕原因被折疊。GREEN：固定安全 enum 描述既有驗證結果。REGRESSION：accepted/rejected、HTTP、Provider dispatch、Trip read 次數不變；Cron 無 Session 不取得 diagnosticOnly 資格。 |
| 8 | W WP-05 per-POST edgeRequestId | src/services/weatherForecastService.ts、Weather Edge handler／tests、前端 request tests | RED：同一 correlation 下首次 POST／retry 無法區分。GREEN：每 POST 一個 edgeRequestId；batch 共用，retry 新 ID。REGRESSION：不增加 POST 數、不取代 correlationId／execution_id。 |
| 9 | W WP-06／WP-07 provenance | src/components/ItineraryPage.tsx、src/hooks/useTripWorkspace.ts、Recorder／Hook tests | RED：既有 merge／readback／auto-disable outcome 欄位缺失。GREEN：只記錄已取得的安全摘要與 callback result。REGRESSION：不增加 readback／save，不改 showWeather。WP-08 不列入首輪。 |
| 10 | T instrumentation 共用回歸 | T-01 diagnostics tests、Recorder tests | 驗證 operationRef／rpcOperationId／pendingRevisionId 不混用；Metadata-only、Save RPC not_started、RPC error＋既有 readback、outcome_unknown、Pending revision guard、UI outcome 語意維持。只修診斷缺口，不實作 T-01 §9 coordinator／保存順序。 |
| 11 | 跨線整合驗收 | Recorder／Weather／Route／Trip diagnostics tests、相關 verifier、TypeScript／Deno／lint／build／docs links | 同一有效 Session 四 domain 共存；診斷 off 無新增 correlation／events；cap／integrity／privacy／v1-v2 compatibility PASS；業務呼叫計數與既有產品行為不變。 |

整合硬限制：不新增 DB／RPC／Provider fetch／成功 Save 後 Readback／遠端診斷儲存／新匯出入口；不改 Weather eligibility／cache／retry／showWeather、Route eligibility／cache／Reservation／quota／Provider fallback、Trip Lease／CAS／Save RPC／Pending／UI。Edge logs 僅在有效前端 Session correlation 及既有環境旗標符合契約時新增。前端 JSON 與 Edge logs 是獨立證據來源；coverage 未證明時標 not_observed。

### 18.6 T-01 §9 獨立審查意見（不併入診斷程式修改）

T-01 §9 的 per-Trip coordinator 方向有競爭寫入證據支持，但兩種天數保存順序仍是 Proposed，不能只依 Gateway 時序接受為安全交易設計。

- 可接受為待驗假設：Editor 與 Pending autosync 共用同一 Trip coordinator；鎖定權在 useTripWorkspace.ts；autosync 取得鎖後重讀 Pending revision；不同 Trip 可並行；所有路徑釋放鎖。
- 保存順序需額外證明：增加天數先 Save RPC 再 Metadata CAS，可能先擴大 daysData 而 days 尚未擴大；減少天數先 Metadata CAS 再 Save RPC，可能留下多餘 daysData。須用實際 DB trigger／updated_at／itinerary version／isTripContent()／toTripRecord() 契約驗證每個中間狀態及競爭寫入。
- 最高風險是部分成功恢復：增加天數 Save RPC 成功但後續 Metadata CAS 失敗時，重試必須辨識 Cloud 已存在的 daysData，不能盲目重送 Save RPC 或使用舊 expectedUpdatedAt；減少天數 Metadata CAS 成功但 Save RPC 失敗時，必須保留可解析的多餘 keys，並能安全完成清理。TDD-07／10／13／14／19 應提供可重入狀態轉換，而不只是保留 Pending。
- 不得以放寬 parser 解決：isTripContent()／toTripRecord() 是雲端內容有效性保護。若 proposed ordering 產生無法解析的中間 snapshot，先修正交易設計，不得先放寬 parser。
- ADR-001 邊界：Trip Lease、Save RPC 權限／期限／expected version、Trigger version 推進及 CAS 語意不得被 coordinator 取代或弱化。若保存順序需要改動既有 Accepted 契約，須先提出 ADR 修訂並取得核准。
- TDD-01～04 coordinator／交錯競態；05～10 增減天數兩段保存及部分成功；11 metadata-only；12／17 Pending revision settle；13／14 RPC outcome unknown；15 跨裝置 Lease／CAS；16 跨 Trip 並行；18 participant hydration／parser；19 recovery 重試；20 既有 Pending／merge／version regression。保留 deferred Promise 動態測試，不接受僅 source regex。
- 本輪不授權 T-01 §9 程式／測試實作；DIAG-01 只負責目前已 Accepted Trip diagnostics 及跨線整合回歸。

### 18.7 §18.5 核准後實作落地結果（2026-12-03）

**授權與基準**

- 使用者已核准 §18.5；DIAG-01 依同一工作線完成共用 Recorder、W-01、M-01 診斷修改及既有 T-01 instrumentation regression。
- 實作基準維持 `cdb33f9`。已完成的 Estimate owner refs、v2 envelope refs 與 dedupe 實作完整保留；未回退、重寫或重複建立其既有測試案例。
- 另以 detached worktree 在原始 `cdb33f9` 執行完整 `npm run build`，既有 tests／verifiers、TypeScript checks 與 production build 全數 PASS；本次 develop 修改後再次執行完整 build 亦 PASS。新增測試只覆蓋本輪差異與缺口。

**落地範圍**

1. **共用 Recorder：** generation／previousGeneration／nextGeneration 依 bounded integer 規則驗證；opaque refs 維持 UUID v4。新增 `endpointRole` 僅允許 `origin`／`destination`，並保留既有 privacy、export、cap 與 v1／v2 相容規則。
2. **M-D1：** 每筆 Estimate 輸出 origin／destination paired endpoint observations；五種 Save caller 依既有 travel-node adjacency 配對。既有 owner refs、envelope refs、dedupe 不重做。
3. **M-D2：** runtime memory context store 支援覆寫修正、多批累積、Trip 隔離、Trip＋estimateRef 去重、revision guard、Cloud snapshot 成功消費、Local／Pending／offline／null／failed／stale 保留；TTL 10 分鐘、容量 100，超限／過期標 incomplete／UNKNOWN，不靜默驅逐。Session stop 與 hook teardown 清理；不寫入 LocalStorage／IndexedDB。
4. **M-D4：** 比較 endpoint identity、originKey／destinationKey、mode、durationSeconds、distanceMeters、expiresAt 欄位內容及 Transit departureTimeBasis；expiry validity 獨立判斷。缺 baseline／必要欄位／Cloud snapshot 回報 UNKNOWN，不輸出原始 keys。
5. **W WP-02／WP-03：** per-card operationRef 從 showWeather toggle／Save 延續至 target create／dispatch、result、cache write、state commit、DOM observation；effectRef／generation 逐 target 傳遞。in-flight reuse 保留原 POST 的 target／operation／effect identity，另記錄 reuse 關聯；不使用 global current context。
6. **W WP-04：** 同一既有 Trip snapshot 細分 day_missing、card_missing、invalid_card_data、show_weather_false、place_missing、place_mismatch、forecast_date_mismatch、time_snapshot_mismatch；未增加 Trip read，accepted／rejected 與 response 業務結果不變。
7. **W WP-05：** 每次實際 POST／retry 產生獨立 edgeRequestId；同一 batch 共用，retry 使用新 ID。前端 dispatch、Edge ingress／structured logs、response 與後續 cache／state evidence 可對應；不增加 POST 數。
8. **W WP-06／WP-07：** showWeather merge 記錄 base／local／latest／resolved boolean、presence、conflict、chosenSource；既有 readback 記錄 expected／actual、version（可取得時）及 UNKNOWN；auto-disable 僅使用既有 Save callback 的 localSaved／cloudSynced 結果。不新增 Readback／Save。
9. **T instrumentation：** 既有 Trip diagnostics 僅納入共用 regression；未修改 T-01 §9 coordinator、Lease／CAS／Save RPC 或天數保存順序。M-D3、W WP-08 仍不納入本輪。

**驗證結果**

- `npm run build`：PASS；完整既有 verifier、Recorder／Route context／Weather request tests、TypeScript app/node checks、production Vite build、PWA precache 與 postbuild security／bundle checks 均通過。
- `npm run test:weather-edge-diagnostics`：4 passed、0 failed；包含 subreason、單次 Trip read、業務結果不變及 edgeRequestId ingress／response 關聯。
- `node scripts/test-trip-workspace-recovery-lifecycle.mjs`：PASS。
- `git diff --check`：PASS。

**未執行事項與狀態邊界**

- 未新增 DB／RPC／Provider fetch／成功 Save 後 Readback／遠端診斷儲存；未修改業務 eligibility、cache、retry、Lease、CAS、Save RPC 或 UI 行為。
- Edge Function 只有本機程式與測試變更，未部署；未操作 DB、Secrets、Cron。
- Git 未 stage／commit／push；既存 `docs/decisions/README.md` 修改保留。工作成果仍在 `develop` 本機工作樹。
- W-01、M-01、T-01 根因調查仍各自 BLOCKED；本輪診斷程式與本機測試 PASS 不代表 Android／正式 Edge 端到端證據完成，也不代表領域根因 Exit PASS。
- T-01 §9 產品保存方案仍須沿獨立 ADR／T-01 決策路徑核准；不得由本次 §18.5 授權推導實作權限。

### 18.8 2026-12-03 DIAG-01 重新驗收與缺陷修正紀錄

**重新驗收責任界線**

本次只處理 DIAG-01 已接受的共用診斷實作、跨 domain 整合、TDD 與驗證程序；不追蹤 W／T／M 領域根因調查進度，也不把領域根因 Exit Gate 納入本次 DIAG-01 本機整合驗收。未取得本節所列本機驗收證據前，不得宣告整合完成。

**本輪重新審查發現並修正**

1. **M-D4 非 Transit equality 缺陷：** 原 comparison 將非 Transit 的 `departureTimeBasis` 比較值直接作為 `contentMatches` 條件。當非 Transit Estimate 沒有此欄位時，該值應為 not applicable，而不是 equality failure。新增 Drive fixture，先確認測試因 `departureTimeBasisMatches` 與 equality 結果失敗，再修正為非 Transit 回傳 `null` 並從 Transit-only equality 排除。Transit 仍要求 baseline／Cloud 均有 departureTimeBasis，缺失維持 UNKNOWN。
2. **Weather cache diagnostic 欄位剝除：** 將診斷欄位從結果物件中明確刪除後再寫 LocalStorage，避免 destructuring 暫存變數觸發 no-unused-vars，同時保留診斷欄位不得進入產品 cache 的原契約。
3. **Edge validation 測試清理：** 移除驗證迴圈未使用的 `cardId` 解構變數，仍逐一驗證所有 validation subreason。
4. **靜態 verifier 語法耦合：** `verify:temporary-route-diagnostics` 原先只接受 `diagnostic_edge_request_id: _edgeRequestId` 解構寫法，無法驗證等效的明確欄位刪除。已改為只檢查 cache persistence 區段是否剝除四個診斷欄位：`diagnostic_edge_request_id`、`diagnostic_effect_ref`、`diagnostic_generation`、`diagnostic_operation_ref`。

**TDD／驗證證據**

- M-D4：新增非 Transit 無 `departureTimeBasis` fixture；修正前 RED，修正後 `npm run test:route-estimate-diagnostic-context` PASS。
- `npm run lint`：PASS（修正前 5 個 unused-vars 錯誤；修正後 0 error／0 warning）。
- `npm run verify:temporary-route-diagnostics`：PASS（已改為驗證 cache privacy contract，不依賴特定解構語法）。
- `npm run test:weather-diagnostic-recorder`：PASS；涵蓋 persistence、JSON export、privacy、v2 envelope refs、bounded generation、`endpointRole` enum、拒絕計數及 Session stop 清理通知。
- `npm run test:weather-request-diagnostics`：PASS；涵蓋 per-target correlation、Edge echo 與 Route HTTP context preservation。
- `npm run test:route-estimate-diagnostic-context`：PASS；涵蓋 context 累積、去重、Trip 隔離、revision guard、Cloud-only consume、TTL／capacity incomplete 及 equality／UNKNOWN。
- `npm run test:trip-workspace-recovery-lifecycle`：PASS。
- `npm run test:weather-edge-diagnostics`：4 passed、0 failed；涵蓋有效 Session／flag gating、Provider dispatch／response、per-target correlation、validation subreason 與單次 Trip read。
- `npm run build`：PASS；完整既有 build verifier、App／Node TypeScript no-emit、production Vite build、PWA precache、postbuild browser-security 及 weather bundle checks 均成功。
- `deno check --cached-only supabase/functions/weather-forecast/index.ts`：PASS。
- `npm run verify:docs-links`：PASS，192 份 Markdown／496 個本地目標。
- `git diff --check`：PASS。

**程式流核對與限制**

- Route Estimate context 僅在既有 `getCloudTripRecord` 已取得 Cloud snapshot，且 `getTripDetail` 成功後才可消費；未新增成功 Save 後 readback、targeted RPC 或其他 Cloud read。
- Context 僅存 runtime memory；Session stop listener 與 hook teardown 清理；未寫 LocalStorage／IndexedDB。
- Weather Edge 測試確認 validation subreason 共用單一既有 Trip snapshot，Trip read 次數維持 1；本輪未增加 DB／RPC／Provider fetch。
- Weather cache 只保存產品資料；四個 Edge diagnostic correlation 欄位不寫 LocalStorage。
- 本次未修改 Lease／CAS／Save RPC／Pending／產品 eligibility、業務 cache、retry 或 UI 行為；無新增 DB／migration／schema／正式資料修改，未變更 Secrets／Cron。為使 Weather diagnostics ingress／validation／correlation 變更正式生效，已部署既有 `weather-forecast` Edge Function 至 ACTIVE v22；未重部署 `travel-route`（ACTIVE v24）。
- V3.11.19 已完成 source Git、annotated tag、GitHub Pages 及必要 Weather Edge deployment。公開 metadata `3.11.19`、首頁引用資產／PWA runtime assets HTTP 200，已核對原始 bytes SHA-256 與本機 dist 一致；Weather Edge OPTIONS HTTP 200、未授權 POST HTTP 401。此為本機與公開部署整合驗收，不代表 Android 實機或有效登入 Session 的正式 Edge 自訂 log 端到端證據已取得，也不代表 W／T／M 領域根因已完成。
- **DIAG-01 本輪暫於 V3.11.19 結束。** 後續若有新的診斷整合需求，待使用者重新下達指令才重新啟動；不自動追蹤 W／T／M 根因調查進度。
