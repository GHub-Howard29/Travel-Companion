# T-01 Trip Editor 保存診斷補強設計

- **主線：** T（Trip Editor）
- **文件性質：** T-01 Trip Editor 診斷設計與實作依據；共用契約由 DIAG-01 管理。
- **狀態：** 部分 Accepted（2026-12-01）；T-01 專屬 diagnostics instrumentation 於 2026-12-02 經使用者明確授權並已完成本機實作／驗證。根因調查仍 BLOCKED，實機操作驗收未完成。
- **適用基準：** Travel-Companion V3.11.14 Trip Editor／Workspace 保存鏈及目前 develop 原始碼
- **範圍：** 既有 Trip 編輯（updateTrip）；新增旅程／Excel 建立不是本設計的保存主路徑
- **授權邊界：** 本文件原為觀測設計；使用者於 2026-12-02 明確授權依本設計補齊既有流程的診斷事件與 Recorder allowlist，已完成本機程式／測試。授權不包含改變 Lease、CAS、Pending、RPC 業務行為，亦不包含新增遠端讀取、正式 DB／Secrets／Cron 變更或部署；後續新增範圍仍須另行授權。
- **診斷 Session：** 開關開啟時須依 DIAG-01 §11.5 主動執行 `startDiagnosticSession`，建立 Session 並將 `diagnostic_session_started` 啟動事件送入 Recorder queue 後才開始記錄；關閉時執行 `stopDiagnosticSession`。診斷關閉不得產生本次新增事件，亦不得影響保存流程。

## 1. 設計目標與不可變更原則

本設計要求對每次 Trip Editor 編輯保存建立一條可匯出的完整事件鏈，從表單 submit、App 前置檢查、Workspace updateTrip、雲端 Snapshot、Lease、Metadata CAS、Participant hydration、itinerary Version、Save RPC、Readback、Pending 收斂、本機快取及最終 UI 狀態，使用同一個父層 operation ID 串接。

診斷結果必須能把下列狀態分開，不得以單一「網路錯誤」取代：

1. Metadata CAS 已成功，但 Save RPC 根本沒有送出。
2. Save RPC 已送出，資料庫回傳錯誤或 saved=false。
3. Save RPC 可能已寫入，但前端收到錯誤／逾時／無效回應。
4. Save RPC 發生不確定結果，既有 Readback 失敗，無法判定是否寫入。
5. 雲端 itinerary 已確認保存，但 Pending 沒有依 revision 收斂。
6. 雲端及本機資料已保存，但後續 Trip list refresh 或 UI state 更新失敗。
7. UI 顯示成功／關閉 Modal，但本機或雲端狀態實際未達成預期。

**保持既有行為：**

- 不改 Lease claim／renew／release 的取得、期限、owner 驗證及釋放策略。
- 不改 trips.updated_at Metadata CAS 條件及衝突處理。
- 不改 itinerary version、tc_save_itinerary_days、operation UUID、RPC 交易及 Trigger。
- 不改 Pending 的建立、rebase、revision guard、synced/conflict/pending 狀態及 recovery 策略。
- 不新增遠端診斷資料庫、RPC、Trigger、Edge Function、Cron 或後端 schema。
- 診斷不得阻塞保存，不得改變保存成功／失敗分支；診斷失敗只能標記診斷不完整，不得改變業務流程。
- 不記錄任何 Trip／Card／Place ID、內容、參與者資料、Email、座標、Token、Authorization 或原始錯誤訊息。

## 2. 現況呼叫鏈與已確認保存分支

### 2.1 Trip Editor submit 至 updateTrip

目前已核對的主要入口：

1. TripEditorModal 的 handleSubmit 驗證必填欄位、參與者格式、重複參與者及管理員 Email；縮短天數若有移除資料影響，先進入確認步驟。
2. 確認後設置 isSaving，呼叫 App 傳入的 onSubmit。
3. App 的 handleTripEditorSubmit 先檢查登出／編輯權限；編輯既有 Trip 時檢查網路及 Modal Lease 狀態，再 renew Lease、list Lease、比對 owner；接著 checkForRemoteTripChange。
4. 前置檢查通過後設 isLoading，依角色建立 nextInput，呼叫 updateTrip(nextInput, canManageEditors)。
5. updateTrip 完成後 App 關閉 Modal、關閉選單；例外由 App catch 顯示特定或通用訊息，並清除 isLoading。submit Promise settle 後清除 submit lock。
6. App catch 會捕捉一般保存錯誤並正常結束 Promise，因此 Modal 的 await onSubmit 後仍會執行 setIsSaving(false)。這不表示保存成功，只代表表單可再次操作。

### 2.2 updateTrip 的兩條不同保存路徑

updateTrip 先執行：

- 確認 selectedTripId／selectedTripMeta／currentTrip 及可寫權限。
- 線上時呼叫 getCloudTripRecord 取得 Cloud Snapshot；該讀取會經過 Participant Email hydration。
- 以 Cloud Snapshot（若有）或現有資料建立 updateTripRecord，重建 days 與 daysData。
- 比較 desiredDaysData 與 Cloud Snapshot 的 daysData，決定 daysDataChanged。

| 路徑 | 條件 | 本機／Pending | Lease／雲端 | Save RPC |
|---|---|---|---|---|
| itinerary changed | daysDataChanged=true，例如新增／刪除日期 key | 先 saveTripRecord、建立 Pending、更新 currentTrip | 必要時 claim Lease；讀 itinerary base version；Metadata CAS 保留雲端舊 daysData；再讀 itinerary version | 版本未變才呼叫 tc_save_itinerary_days；RPC throw 時執行既有 Readback |
| metadata only | daysDataChanged=false，例如只改基本資料 | 不建立 itinerary Pending；最終 currentTrip 更新在後段 | 必須在線且有 Cloud Snapshot；必要時 claim Lease；以 trips.updated_at CAS 更新 Metadata | 不呼叫 tc_save_itinerary_days |

因此「基本資料更新成功」不能推定「itinerary Save RPC 有執行」；反之，新增／減少天數的 itinerary changed 路徑也不能把 Metadata CAS 與 Save RPC 合併成一個保存步驟。

### 2.3 itinerary changed 的實際順序

1. 取得 Cloud Snapshot（包含其 Participant hydration）。
2. 建立 record、desiredDaysData，計算 daysDataChanged。
3. 建立 Pending（新的 revision、base/pending daysData）；先 saveTripRecord，再 writeItinerarySyncState，再 refresh Pending UI state，再 setCurrentTrip(record.detail)。
4. 若在線且 Snapshot 存在，沿用已由 Modal 持有的 Trip Lease；否則 claim Trip Lease。
5. readItineraryCloudVersion 取得 base itinerary version。
6. 建立 metadataRecord，刻意把 daysData 換回 Cloud Snapshot 的舊 daysData，呼叫 saveTripRecordWithCloudSync。
7. saveTripRecordWithCloudSync 經 updateTripWithVersionRecovery 呼叫 updateCloudTripRecord。該函式再讀一次 Cloud Trip，保留最新雲端 daysData，以 trips.updated_at 作 CAS；CAS 成功後再做 Participant Email hydration。
8. Metadata helper 成功返回後，再讀 itinerary version；若與 base version 不同，停止 Save RPC。
9. 呼叫 tc_save_itinerary_days。RPC throw 時，既有程式先讀 itinerary version，再 getCloudTripRecord，只有版本高於 base 且雲端 daysData 與 desiredDaysData 完全相同才視為已保存；否則重新拋出錯誤。
10. 保存確認後更新 finalRecord／本機 Trip；只有 Pending revision 仍等於本次建立的 revision 才寫入 synced state；之後 refresh Pending UI。
11. finally 釋放本流程自行 claim 的 Lease；已由 Modal 管理的 Lease 留給 Modal close lifecycle。
12. 後續執行封面清理（錯誤只 warning）、可編輯者 Email sync、getTripMetas、setTripOptions、setCurrentTrip、screen/day/loading 更新。

### 2.4 Metadata CAS、Version 與 Participant hydration 必須分開

- trips.updated_at 是 Metadata CAS 使用的 row timestamp。
- tc_read_itinerary_version 回傳的 version 是每日行程版本。
- 兩者不是同一個版本欄位，診斷必須分開命名及記錄。
- getCloudTripRecord 會先讀 trips row，再呼叫 hydratePrivateParticipantEmails。
- updateCloudTripRecord 會再讀一次 Cloud Trip，保留最新 daysData 後以 updated_at CAS；CAS 成功後還會再 hydrate Participant Email map。
- 若登入 Session 不存在，hydration 不會呼叫 RPC；若有 Session，才呼叫 tc_read_trip_participant_email_map。RPC error 會直接 throw。
- 目前 helper 只解構 getSession() 的 data，沒有檢查其 error 欄位；診斷應額外記 sessionLookupErrorPresent，但不得改變現有分支。若沒有 Session 且 lookup 同時回 error，結果應標記 session_lookup_error_skipped，而不是單純 skipped_no_session。
- 因此 hydration 可能在初始 Snapshot、Metadata CAS 前的 Snapshot、CAS 後回傳資料、Version recovery 或 Readback 讀取階段發生。每次必須標示 hydrationStage，不能只記一個泛稱 hydration failed。

### 2.5 Metadata Version Recovery

saveTripRecordWithCloudSync 使用 updateTripWithVersionRecovery。若第一次 Metadata CAS 發生 TripVersionConflictError 且存在 currentStoredRecord，會讀取最新 Cloud Record，使用 canRecoverStaleTripVersion 比較；只有可安全 recovery 才用最新 updatedAt 再執行一次 update。這是 Metadata CAS recovery，不是 itinerary Save RPC retry。診斷須分別記錄 recovery load、比較結果、是否重試及第二次 CAS 結果。

## 3. 完整保存流程圖

~~~mermaid
flowchart TD
  A[TripEditorModal submit] --> B[Form validation]
  B -->|invalid| X[UI validation error / no updateTrip]
  B -->|shrink impact| C[Await user confirmation]
  C -->|cancel| Y[Cancelled before dispatch]
  C -->|confirm| D[App handleTripEditorSubmit]
  B -->|valid| D
  D --> E[Permission / online / Lease renew + list]
  E -->|blocked| Z[UI blocked / no updateTrip]
  E --> F[Remote Trip change check]
  F -->|changed| Z
  F --> G[updateTrip]
  G --> H[Cloud Snapshot + participant hydration]
  H --> I[Build record / compare daysData]
  I --> J{daysDataChanged?}
  J -->|no| K[Metadata-only path]
  K --> L[Lease if needed]
  L --> M[Metadata CAS + post-CAS hydration]
  M --> N[Release temporary Lease]
  J -->|yes| O[Local Trip + Pending + currentTrip]
  O --> P[Lease if needed]
  P --> Q[Read base itinerary version]
  Q --> R[Metadata CAS path]
  R --> S[Post-CAS participant hydration]
  S --> T[Read itinerary version again]
  T --> U{Version unchanged?}
  U -->|no| V[Stop before Save RPC]
  U -->|yes| W[Save RPC with new RPC operationId]
  W -->|success response| AA[Persist final local record]
  W -->|error / saved=false / invalid response| AB[Existing Readback]
  AB -->|version advanced + exact daysData match| AA
  AB -->|mismatch / readback failure| AC[Cloud outcome not confirmed]
  AA --> AD{Pending revision still matches?}
  AD -->|yes| AE[Pending -> synced]
  AD -->|no| AF[Keep newer Pending / do not overwrite]
  N --> AG[Post-save async work]
  AE --> AG
  AF --> AG
  AC --> AG
  V --> AG
  AG --> AH[Cover cleanup / editor sync / Trip list refresh]
  AH --> AI[Final App UI result]
~~~

圖中的「Metadata-only path」不包含 Pending、itinerary version read 或 Save RPC；不得在診斷報表中把未執行欄位填成失敗。

## 4. 狀態轉換圖與狀態模型

### 4.1 父層 operation 狀態

~~~mermaid
stateDiagram-v2
  [*] --> submitted
  submitted --> validation_blocked
  submitted --> awaiting_confirmation
  awaiting_confirmation --> cancelled
  awaiting_confirmation --> preflight
  submitted --> preflight
  preflight --> blocked
  preflight --> snapshot
  snapshot --> local_pending: itinerary changed
  snapshot --> metadata_only: daysData unchanged
  local_pending --> lease
  lease --> base_version
  base_version --> metadata_cas
  metadata_only --> lease
  metadata_cas --> post_cas_hydration
  post_cas_hydration --> post_metadata_version: itinerary changed
  post_cas_hydration --> post_save_work: metadata only
  post_metadata_version --> save_rpc
  post_metadata_version --> failed_before_rpc
  save_rpc --> readback: rpc error / invalid result / conflict
  save_rpc --> cloud_confirmed: saved true
  readback --> cloud_confirmed: exact match
  readback --> outcome_unknown: readback failed
  readback --> cloud_not_confirmed: mismatch
  cloud_confirmed --> pending_settle
  pending_settle --> pending_synced
  pending_settle --> pending_unsettled
  pending_synced --> post_save_work
  pending_unsettled --> post_save_work
  cloud_not_confirmed --> post_save_work
  outcome_unknown --> post_save_work
  failed_before_rpc --> post_save_work
  post_save_work --> ui_success
  post_save_work --> ui_failure
  post_save_work --> ui_partial
  ui_success --> [*]
  ui_failure --> [*]
  ui_partial --> [*]
  blocked --> [*]
  cancelled --> [*]
  validation_blocked --> [*]
~~~

### 4.2 不可合併的狀態維度

每筆 operation 的最終摘要必須保留下列獨立欄位：

| 維度 | 允許狀態 | 說明 |
|---|---|---|
| form | valid／invalid／awaiting_confirmation／cancelled | 表單驗證與使用者確認 |
| localRecord | unchanged／saved／save_failed／unknown | 本機 Trip record |
| pending | not_created／pending／synced／conflict／revision_changed／recovery_error／write_failed | Pending 實際狀態 |
| lease | existing_owner／claimed／renewed／not_owned／released／release_failed／not_required | Trip Lease |
| metadata | not_started／snapshot_loaded／cas_saved／cas_conflict／cas_error／unknown | trips row |
| participantHydration | not_run／skipped_no_session／rpc_success／rpc_error／mapping_invalid／unknown | Email map hydration |
| itineraryVersion | not_read／base_read／unchanged_after_metadata／unexpectedly_changed／read_error | itinerary version |
| saveRpc | not_required／not_started／started／saved／saved_false／rpc_error／response_invalid／outcome_unknown | Save RPC |
| readback | not_required／not_run／matched／mismatch／version_read_failed／trip_read_failed／hydration_failed | 僅在現有分支執行時填值 |
| postSave | not_started／completed／warning／failed | cover、editor sync、Trip list refresh |
| ui | validation_error／blocked／saving／success／failure／partial／interrupted | 最終 UI 結果 |

不得只用 success=true/false 表示上述多個資料層的狀態。

## 5. Operation ID 與關聯契約

### 5.1 父層 operationId

- 每次使用者提交動作建立新的 cryptographically secure UUID v4，命名為 operationRef；不得使用 timestamp／Math.random fallback 假冒 UUID。若安全隨機來源不可用，省略 operationRef、標示 correlation coverage incomplete，不得改變保存流程。
- 建立點在 TripEditorModal 的一次 submit attempt；若縮短天數需要確認，ID 隨 pendingShrink 一起保留，confirmShrink 使用同一 ID；使用者取消確認則記錄 cancelled，不呼叫 updateTrip。
- 表單驗證失敗也可保留該 ID 作為 blocked attempt，但不得產生 Cloud／Save RPC 事件。
- App handleTripEditorSubmit、useTripWorkspace.updateTrip、tripRepository、tripCloudService、Lease、Version、Pending、Save RPC、Readback、post-save work 全程傳遞同一診斷 context。
- 在新 schemaVersion 2 event envelope 中以頂層 `operationRef` 承載一次 submit attempt 的父層識別；`traceId` 僅保留於歷史 v1 event，不再承載新操作語意。所有 opaque IDs 均放在 envelope 頂層，不放入 data。
- ID 只存在於診斷事件及記憶體中的診斷 context，不寫入 Trip、Pending、LocalStorage 業務資料或雲端資料。

### 5.2 Save RPC operationId

- 每一次實際 tc_save_itinerary_days 呼叫仍產生新的 UUID v4，命名為 `rpcOperationId`；它必須與傳入 `p_operation_id` 的值完全相同。
- 不得將 `operationRef` 直接當成 RPC operationId，也不得在不同 RPC attempt 間重用 rpcOperationId。
- 在產生 RPC UUID 後、呼叫 supabase.rpc 前，記錄 save_rpc.started；事件頂層新增 `rpcOperationId` 欄位。
- save_rpc.result／save_rpc.error／readback 事件同時攜帶頂層 `operationRef`（若仍有可靠父操作關聯）與相同 `rpcOperationId`。
- 若 RPC helper 在產生 operationId 前即因 expectedVersion 驗證失敗，記錄 save_rpc.not_started；因 v2 optional ID 不填空值，尚未產生時省略 `rpcOperationId`。
- 若沒有呼叫 Save RPC（metadata-only、Lease／CAS／hydration／version 前置失敗），記錄 save_rpc.not_started 及安全 reason enum。

### 5.3 Pending revision 關聯

- Pending revision 是獨立於 operationRef、rpcOperationId 的第三種識別碼。
- 建立／更新／收斂／recovery 事件以頂層 pendingRevisionId 記錄 revision；不得把 revision 當成 parent operationId。
- 若 Pending autosync／recovery 在稍後執行，使用 `pendingRevisionId` 找回原先建立 Pending 的事件；若無法取得 operationRef，該事件省略 operationRef，不得填 null 或猜測關聯。
- 新的人工 retry 是新的 operationRef；可選擇以頂層 `retryOfOperationRef` 指向前次失敗操作，但只有同一診斷 Session 仍保有可靠關聯時才填入。不得只憑相同 dayCount 推斷為相同 payload。

## 6. 事件契約

### 6.1 共通事件封套

新 Trip Editor 事件遵循 DIAG-01 的 schemaVersion 2 共用 event envelope，`domain=trip_editor`。共用欄位（id、sessionId、eventId、timestamp、epochMs、bootRef、sequence、schemaVersion、event、data）及頂層 `operationRef`、`rpcOperationId`、`pendingRevisionId`、`retryOfOperationRef` 依 DIAG-01 定義；不適用的 optional ID 一律省略，不填 null／空字串。`traceId` 僅保留於歷史 v1 event。

| 頂層欄位 | 型別 | 規則 |
|---|---|---|
| operationRef | opaque UUID | 一次 submit attempt 的父層操作；recovery 無可靠關聯時省略 |
| rpcOperationId | opaque UUID | 只在 Save RPC 已產生實際 p_operation_id 後使用，值必須完全相同 |
| pendingRevisionId | opaque UUID | 對應既有 Pending revision；僅當實際 revision 是 UUID v4 時輸出。`recovery-error` 等非 UUID sentinel 不得當作 ID，改記固定 pendingRevisionState／reasonCode；無有效 revision 時省略 |
| retryOfOperationRef | opaque UUID | 可選；僅在同一 Session 有可靠前次操作關聯時填入 |

每個事件都包含共用 envelope 必要欄位。data 只允許第 6.3 節列出的 Trip Editor typed allowlist 欄位；不允許任意物件、錯誤 message 或業務 payload。

### 6.2 事件命名與觸發位置

事件名使用 trip_editor.<phase>.<event>。每個 start 都要有對應 result／error，或明確 not_run；同步操作可用單一 result event。

| 事件名稱 | 觸發位置 | 必要欄位 |
|---|---|---|
| submit.started | Modal 每次 submit attempt 開始 | mode、dayCount、previousDayCount、dayCountDelta、validationPending=true |
| submit.validation_result | 表單驗證完成 | valid、validationCode、participantRowCount、invalidRowCount、duplicateCount |
| submit.confirmation_required | 減少天數需確認 | removedDayCount、removedCardCount、emptyRemovedDayCount |
| submit.confirmation_result | confirmShrink／取消確認 | decision=confirmed／cancelled |
| submit.in_flight_state | App submit lock 檢查點 | submitLockPresent、overlapSuspected、inFlightCount |
| submit.preflight_result | 權限／登出／網路檢查 | allowed、online、logoutInProgress、editPermission、blockReason |
| lease.action_started | 所有 claim／renew／list／release RPC 前 | action、trigger、scope=trip、localMarkerPresent |
| lease.action_result | Lease RPC 返回或 throw | action、acquired、renewed、leaseFound、ownerUserMatches、ownerClientMatches、expiresInMs、durationMs、errorCode |
| submit.remote_change_check | checkForRemoteTripChange 前後 | result=unchanged／changed／error、remoteUpdatedAtChanged、durationMs |
| workspace.update_started | updateTrip 入口 | mode、syncEditors、online |
| cloud_snapshot.started | getCloudTripRecord 開始 | stage、purpose |
| cloud_snapshot.result | Snapshot 與 hydration 完成 | stage、found、updatedAtPresent、dayCount、dayKeyCount、emptyDayCount、cardCount |
| cloud_snapshot.error | Snapshot 或 hydration throw | stage、errorCode、durationMs |
| input.normalized | updateTripRecord 後 | inputDayCount、resultDayCount、dayCountDelta、addedDayCount、removedDayCount、addedEmptyDayCount、removedCardCount |
| save_path.selected | daysDataChanged 比較後 | path=itinerary_changed／metadata_only、daysDataChanged、dayKeyCountBefore／After、cardCountBefore／After |
| local_record.write_result | saveTripRecord 前後 | result、stage=pre_pending／post_cloud／metadata_cache、dayCount、cardCount |
| pending.transition | Pending create／write／rebase／synced／conflict／clear | action、previousStatus、nextStatus、revisionMatched、baseVersionPresent、pendingDayCount、pendingCardCount |
| current_trip.state_update | setCurrentTrip 前後／effect commit | stage=local_pending／final_record、stateDispatched、stateCommitted、selectedTripMatches |
| version.read_started | readItineraryCloudVersion 前 | purpose=base／post_metadata／readback |
| version.read_result | Version RPC 返回 | purpose、valid、version、updatedAtPresent、durationMs |
| metadata.snapshot | updateCloudTripRecord 內部 getCloudTripRecord | stage=cas_preflight／recovery、found、hydrationStatus |
| metadata.cas_started | trips update CAS 前 | attempt、expectedUpdatedAtPresent、snapshotUpdatedAtPresent |
| metadata.cas_result | CAS 返回 | result=updated／no_row_conflict／db_error、affectedRows、durationMs、errorCode |
| participant_hydration.started | hydratePrivateParticipantEmails 取得 session 後、RPC 前 | stage、sessionPresent、rpcWillRun |
| participant_hydration.result | hydration 分支結束 | stage、sessionLookupErrorPresent、result=skipped_no_session／session_lookup_error_skipped／rpc_success_null／rpc_success_mapping／rpc_error／mapping_invalid、durationMs、errorCode |
| metadata.recovery_started | updateTripWithVersionRecovery 衝突後 | attempt、conflictDetected |
| metadata.recovery_result | latest Cloud Record 與 comparable check 後 | cloudFound、comparable、retryAttempted、result |
| save_rpc.not_started | itinerary changed 路徑未到達 RPC 或 metadata-only | reason=metadata_only／lease_failed／metadata_failed／hydration_failed／version_changed／version_read_failed／other |
| save_rpc.started | saveItineraryDaysDataCloud 產生 UUID 後、RPC 前 | expectedVersion、dayKeyCount、emptyDayCount、cardCount、dispatch=true |
| save_rpc.result | RPC 正常回應 | saved、currentVersionValid、currentVersion、updatedAtPresent、durationMs |
| save_rpc.error | RPC throw 或 response contract error | errorCode、errorClass、durationMs、dispatchMayHaveReachedServer |
| readback.started | 既有 Save RPC catch 分支 | trigger=rpc_error／saved_false／invalid_response |
| readback.version_result | 既有 readback version RPC 結果 | versionRead、readbackVersion、versionAdvanced |
| readback.trip_result | 既有 getCloudTripRecord 結果 | tripFound、hydrationResult、daysDataMatchesDesired、result=matched／mismatch／unknown |
| readback.error | Readback 任一子步驟失敗 | failedStep=version／trip_select／participant_hydration、errorCode |
| local_convergence.result | Save RPC／Readback 確認後 saveTripRecord | localRecordUpdated、cloudUpdatedAtPresent |
| pending.settle_result | Pending revision guard 後 | expectedRevisionMatches、transition=written_synced／skipped_newer_revision／write_failed、finalStatus |
| pending.recovery_result | pending autosync／reload recovery／conflict resolution | trigger、statusBefore、statusAfter、sourceRevisionMatches、recoveryError、result |
| lease.release_result | updateTrip finally／Modal close | owner=modal／temporary_update、result、errorCode |
| post_save.cover_cleanup | 封面清理完成或 warning | result=success／warning、durationMs、errorCode |
| post_save.editor_sync | syncEditors 分支完成 | attempted、result=success／warning／skipped |
| post_save.trip_list_refresh | getTripMetas 前後 | result、tripCount、durationMs、errorCode |
| ui.state_commit | React state effect 確認 | currentTripCommitted、tripOptionsCommitted、modalOpen、isLoading、selectedTripMatches |
| operation.completed | App 最終成功／catch／interrupted | outcome、errorStage、errorCode、localRecordStatus、metadataStatus、participantHydrationStatus、itineraryVersionStatus、saveRpcStatus、readbackStatus、pendingStatus、leaseStatus、postSaveStatus、uiStatus、durationMs、eventChainComplete |
| operation.interrupted | pagehide／component unmount 等非預期中斷 | interruptionType、lastKnownStage、rpcMayBeInFlight、outcome=unknown |

### 6.3 data 白名單

除封套關聯欄位外，data 僅允許以下型別與欄位；此清單是事件表的完整白名單，不得以通用 Record 或巢狀 object 放寬：

- 狀態 enum：mode、path、stage、purpose、action、trigger、scope、result、outcome、reason、blockReason、errorCode、errorClass、failedStep、decision、transition、owner、validationCode、interruptionType、lastKnownStage、readbackOutcome、previousStatus、nextStatus、statusBefore、statusAfter、hydrationStatus、hydrationResult、finalStatus、localRecordStatus、metadataStatus、participantHydrationStatus、itineraryVersionStatus、saveRpcStatus、readbackStatus、pendingStatus、leaseStatus、postSaveStatus、uiStatus、errorStage。
- 布林值：online、allowed、valid、found、saved、sessionPresent、sessionLookupErrorPresent、validationPending、rpcWillRun、dispatch、acquired、renewed、leaseFound、ownerUserMatches、ownerClientMatches、daysDataChanged、revisionMatched、expectedRevisionMatches、daysDataMatchesDesired、versionAdvanced、localRecordUpdated、stateDispatched、stateCommitted、modalOpen、isLoading、rpcMayBeInFlight、submitLockPresent、overlapSuspected、logoutInProgress、editPermission、remoteUpdatedAtChanged、syncEditors、localMarkerPresent、expectedUpdatedAtPresent、snapshotUpdatedAtPresent、currentVersionValid、updatedAtPresent、cloudUpdatedAtPresent、tripFound、versionRead、sourceRevisionMatches、baseVersionPresent、selectedTripMatches、cloudFound、comparable、retryAttempted、conflictDetected、recoveryError、lastErrorPresent、currentTripCommitted、tripOptionsCommitted、attempted、shapeEquivalent、dispatchMayHaveReachedServer、eventChainComplete、diagnosticWriteHealthy、truncated、queueDrained。
- 整數：dayCount、previousDayCount、dayCountDelta（允許負值）、inputDayCount、resultDayCount、addedDayCount、removedDayCount、addedEmptyDayCount、emptyRemovedDayCount、removedCardCount、dayKeyCount、dayKeyCountBefore、dayKeyCountAfter、emptyDayCount、cardCount、cardCountBefore、cardCountAfter、participantRowCount、invalidRowCount、duplicateCount、attempt、retryAttempt、inFlightCount、affectedRows、version、expectedVersion、currentVersion、readbackVersion、tripCount、pendingDayCount、pendingEmptyDayCount、pendingCardCount、conflictCount、resolutionChoiceCount。
- 耗時／期限：durationMs、expiresInMs；不得記錄 Lease expiry 原始資料或 token。
- 形狀摘要：dayKeyCount、emptyDayCount、cardCount、added／removed counts；不得記錄 dayKey 陣列、Card 欄位、內容或 JSON。
- 版本：只記 itinerary version 整數與版本是否有效；Metadata updated_at 只記 presence／changed／CAS affected rows，不記完整 row payload。

字串值必須是固定 enum；不得讓 Supabase error.message、Error.stack、PostgREST response body 或任意使用者輸入流入診斷資料。

### 6.4 未執行階段的判讀

每一條分支都要留下明確證據：

- metadata_only：save_rpc.not_started reason=metadata_only；pending.transition 不應出現 create。
- 初始 Cloud Snapshot 失敗：不得出現 local Pending、Lease claim、Metadata CAS 或 Save RPC；operation.completed.errorStage=cloud_snapshot。
- Metadata CAS 成功後 hydration 失敗：metadata.cas_result=updated、participant_hydration.result=rpc_error、沒有 post_metadata version read／save_rpc.started；最終 metadata=cas_saved、itinerary=not_started、pending=pending。
- Metadata CAS conflict：metadata.cas_result=no_row_conflict；若啟動 recovery，需有 recovery_started/result；不得把 conflict 與 Save RPC conflict 混為一談。
- post-metadata itinerary version 不一致：version.read_result purpose=post_metadata 顯示 version changed；save_rpc.not_started reason=version_changed。
- Save RPC 未送出：沒有 save_rpc.started，且必須有 not_started reason；不得由缺事件推論 RPC 失敗。
- Save RPC 已送出但無回應：有 save_rpc.started、無 result，並有 save_rpc.error 或 operation.interrupted；dispatchMayHaveReachedServer=true 時結果為 unknown，必須觀察既有 Readback。
- RPC saved=false：save_rpc.result saved=false，接續 readback；這是 CAS conflict／未接受寫入，不是網路錯誤。
- RPC saved=true：雲端 itinerary 依 RPC 回應確認；現行保存策略不會在此分支額外 Readback，readback=not_run，不得增加讀取只為診斷。
- RPC error 後 Readback 完全相同且版本前進：雲端保存確認成功，RPC response=error／lost，readback=matched。
- RPC error 後 Readback mismatch：cloud write not confirmed；記錄 mismatch 及版本，不能稱為「已保存」。
- RPC error 後 Readback 失敗：outcome_unknown；只能說 Readback 無法確認，不能宣稱雲端成功或失敗。
- Pending revision 不一致：雲端保存結果仍獨立保留；pending=revision_changed／pending，禁止用舊 revision 覆寫新 Pending。
- 後續 Trip list refresh 失敗：若 RPC／Readback 已確認，cloud state 仍是 saved；postSave=failed、ui=failure_or_partial，不能回報為 Save RPC 失敗。

## 7. Lease 診斷欄位與事件時序

Lease 觀測只記錄行為結果，不記錄 tripId、clientId、ownerUserId、ownerClientId 或 Lease token。

| 操作 | 現行觸發點 | 必要診斷 |
|---|---|---|
| claim | 編輯 Modal 開啟時；updateTrip 在沒有本機持有標記時 fallback claim | trigger、acquired、ownerClientMatches、expiresInMs、durationMs、errorCode |
| renew | Modal heartbeat；App submit 前 renew | trigger=heartbeat／submit_preflight、renewed、durationMs、errorCode |
| list | App submit 前 list Lease | leaseFound、ownerClientMatches、ownerUserMatches、durationMs、errorCode |
| release | Modal close；updateTrip finally 釋放本流程自行 claim 的 Lease | owner=modal／temporary_update、result、durationMs、errorCode |

判讀要求：

- local marker 只代表前端本機認知；Server RPC 才是 Lease owner／期限權威。
- claim 回應 acquired=true 但 ownerClientMatches=false，不能標記為本機持有。
- renew=false、list 找不到、owner 不符均須標記 Lease gate failed，並記錄 Save RPC not started。
- release 失敗只標記 release_failed；不可推論前面的 Metadata／Save RPC 也失敗。
- 既有 Modal Lease 與 updateTrip 臨時 Lease 要分開標記，避免把「未釋放」誤判為「沒有取得」。

## 8. Metadata CAS、Version 與 Participant hydration 判讀

### 8.1 Metadata CAS

事件需能辨識：

1. Metadata CAS 前讀取的 Cloud Snapshot 是否成功。
2. CAS expectedUpdatedAt 是否存在。
3. CAS update 是否回傳 row（affectedRows=1）。
4. 沒有 row 是 CAS conflict，不是網路錯誤。
5. Supabase 回傳 error 是 CAS request error；若沒有 row/error 的明確結果，標記 unknown。
6. CAS 成功後 Participant hydration 是否執行及結果。
7. Metadata recovery 是否重讀 Cloud Snapshot、比較成功並重新 CAS。

### 8.2 Itinerary version

至少記錄：

- base version read；
- Metadata CAS／hydration 完成後的 version read；
- Save RPC 的 expectedVersion 與 currentVersion；
- Readback version（僅既有 Readback 分支）。

baseVersion 與 postMetadataVersion 不同代表 Metadata 更新期間 itinerary version 已變化，現行流程會停止 Save RPC。不可把 trips.updated_at 當成 itinerary version。

### 8.3 Participant hydration

每次 hydration 都記錄 stage：

- editor_initial_snapshot；
- metadata_cas_preflight_snapshot；
- metadata_cas_post_update；
- metadata_version_recovery；
- save_rpc_readback；
- final_trip_list_refresh（若能將診斷 context 傳至此呼叫鏈）。

結果必須區分：

- skipped_no_session：沒有 Session，因此沒有 RPC；
- session_lookup_error_skipped：getSession 回傳 error 且沒有可用 Session；目前程式仍走 no-session skip，不應記成 RPC error；
- rpc_success_null：RPC 成功但 data=null；
- rpc_success_mapping：RPC 成功並完成 mapping；
- rpc_error：RPC 回傳 error；
- mapping_invalid：回傳資料無法轉成預期 mapping；
- lookup_unknown：Session lookup 本身無法確認。

Participant hydration error 若發生在 Metadata CAS 後，應形成「metadata=cas_saved、participantHydration=rpc_error、saveRpc=not_started」的明確狀態組合。

## 9. Save RPC 與 Readback 判讀

### 9.1 Save RPC

- 記錄 RPC dispatch 前事件，並將實際 p_operation_id 放在事件封套 rpcOperationId。
- 回應需記錄 saved、current_version 是否為有效整數、updated_at 是否存在、durationMs。
- error 只記固定 errorCode／errorClass；不可記原始 message、SQL、參數或 response body。
- saved=false 是明確未接受保存／版本衝突；saved=true 是 RPC 回傳已保存。
- 網路斷線／逾時／連線中斷可能發生在 Server commit 前或 commit 後；若無 response，不能直接判定未寫入。
- 現行 saveItineraryDaysDataCloud 對 updated_at 以字串型別回傳空字串的情況仍可能回傳成功；診斷應記 updatedAtPresent=false 作為 response contract anomaly，不得在本設計中擅自改變其處理。

### 9.2 Readback

Readback 僅沿用現有 Save RPC catch 分支，不在正常 saved=true 後增加新讀取：

1. readback.started 記錄原始 RPC error 類型。
2. 先記錄 readItineraryCloudVersion 結果。
3. 再記錄 getCloudTripRecord 結果及其 Participant hydration 結果。
4. 比較 readback version > baseVersion。
5. 比較 readback daysData 與本次 desiredDaysData 的完整相等結果；診斷只記 true／false，不輸出任何資料。
6. 兩條件都成立才是 readback matched、cloud itinerary confirmed。
7. 版本未前進或資料不相同為 mismatch／not confirmed。
8. version read、Trip select 或 hydration 任一步驟失敗，readback failed；雲端寫入結果為 unknown。

**不可突破的可觀測性限制：** 若 Save RPC 回傳 error，且 Readback 隨後也失敗，前端沒有足夠證據判斷 RPC 是否已 commit。正確標籤是 outcome_unknown，不是「雲端已成功但 Readback 失敗」。若要求在這種情況仍確證雲端已寫入，必須另有伺服器端既有 operationId 查詢證據；目前本設計不新增遠端資料表／RPC，也不宣稱已有此能力。正常 saved=true 分支不執行 Readback，因此不得為滿足診斷而增加額外雲端讀取。

## 10. Pending 建立、更新、清除與 Recovery

### 10.1 必須觀測的 Pending 欄位

只記錄 metadata，不記錄 daysData：

- previousStatus／nextStatus：synced／pending／conflict／missing／recovery_error；
- pendingRevisionId（封套欄位）；
- baseCloudVersion 是否存在及整數值；
- baseCloudUpdatedAt 是否存在（不記原始值）；
- pendingDayKeyCount、pendingEmptyDayCount、pendingCardCount；
- conflict count、resolution choice count；
- recoveryError、lastErrorPresent（不記 lastError 內容）；
- revision guard 結果。

### 10.2 主要轉換

1. createPendingItinerarySyncState：建立新 revision、status=pending；若舊狀態是 pending/conflict，沿用原 base snapshot/version，只更新 pendingDaysData 與 revision。
2. writeItinerarySyncState：寫入 localStorage；寫入失敗需記 pending write_failed，原始資料保護規則不變。
3. reconcilePendingItinerarySyncState：結果可能是 conflict、already-synced 或新的 pending/rebased revision。
4. createSyncedItineraryState：只有雲端確認後且 revision guard 通過才建立 synced revision。
5. revision guard 不符合：不得寫入舊 operation 的 synced state；保留較新的 Pending。
6. clearItinerarySyncState：若既有流程呼叫，記錄 requested revision、cleared=true／false、reason=not_found／revision_mismatch／cleared；不得因診斷主動清除。
7. recoveryError：原始 Pending 無法解析／shape 驗證失敗時，記錄 recovery_error，並保留原始資料；不得記錄 raw JSON 或 lastError。

### 10.3 Recovery／autosync

- 記錄 Pending autosync 啟動原因、source revision、是否仍為當前 revision、是否因 in-flight duplicate／synced／conflict／stale queued snapshot 而 skip。
- 記錄每次 recovery 的 cloud version read、Cloud Snapshot、reconcile 結果、revision guard、Save RPC 與 settle 結果。
- 若 recovery 發生在原 Trip Editor operation 完成後，仍以 pendingRevisionId 關聯；無可靠 operationRef 時省略 operationRef，不得以 traceId 或時間接近補配。
- 不把 autosync 當成 Trip Editor submit 的同一 RPC；它有自己的觸發與操作生命週期。
- 同一個 Pending revision 的讀取不逐次記錄；只記狀態改變、決策分支及實際遠端請求，避免診斷事件放大。

## 11. 本機資料、雲端資料及 UI 最終狀態

### 11.1 本機

至少分開記錄：

- saveTripRecord 是否成功；
- Pending write 是否成功；
- currentTrip local pending state 是否 dispatch；
- Save RPC／Readback 確認後 finalRecord 是否寫回；
- finalRecord cloudUpdatedAt 是否存在；
- Pending 是否因 revision guard 成功轉 synced；
- 最後 currentTrip React state 是否 commit。

### 11.2 雲端

至少分開記錄：

- Metadata Snapshot 是否讀到；
- Metadata CAS 是否更新 row；
- Participant hydration 是否完成；
- itinerary version base／post-metadata；
- Save RPC 是否實際 dispatch；
- Save RPC saved／current_version；
- Readback 是否執行及結果；
- 不得以 Metadata CAS 成功代表 daysData 已保存。

### 11.3 後續非同步工作

- scheduleItineraryCoverDeletion 失敗目前只 warning，不等於 Trip／itinerary Save 失敗。
- syncTripEditorEmails 的 DB error 目前只 warning；應記錄 attempted/result，不得把它與 participant hydration RPC 混為一談。
- getTripMetas 可能在核心雲端保存後 throw；需獨立記錄 Trip list refresh 結果。
- setTripOptions、setCurrentTrip、screen、activeDay、isLoading 的 dispatch 與 React commit 分開記錄。
- App 最後 Modal close／alert 顯示必須有 UI outcome 事件；React state dispatch 不等於畫面已 commit。

### 11.4 最終 operation.completed

至少輸出：

- outcome：success／failure／partial／blocked／cancelled／interrupted／unknown；
- errorStage：validation／submit_preflight／cloud_snapshot／lease／metadata_snapshot／metadata_cas／participant_hydration／itinerary_version／save_rpc／readback／pending／local_record／post_save／ui；
- localRecord；
- metadata；
- participantHydration；
- itineraryVersion；
- saveRpc；
- readback；
- pending；
- lease；
- postSave；
- ui；
- durationMs；
- eventChainComplete、diagnosticWriteHealthy、truncated。

不得用單一 success/failure 覆蓋各資料層的結果。

## 12. 正常、失敗、取消、重試、部分成功與重複提交案例

| 案例 | 預期事件／狀態判讀 |
|---|---|
| 天數增加，新增日期為空陣列，完整保存成功 | path=itinerary_changed；addedEmptyDayCount>0；Pending 建立；Metadata CAS；hydration；version unchanged；Save RPC saved=true；Pending synced；UI success |
| 天數減少且有被移除卡片 | confirmation required／confirmed；removedDayCount、removedCardCount；其餘流程同 itinerary changed |
| 天數減少但無移除資料 | 無 shrink confirmation；仍依 daysDataChanged 判定分支 |
| 空日期新增但雲端已存在相同空 key | 若 daysDataChanged=false，應記 metadata_only；不得假設一定呼叫 Save RPC |
| 只修改標題、日期、幣別等基本資料 | path=metadata_only；不建立 Pending、不讀 itinerary version、不呼叫 Save RPC |
| 初始 Cloud Snapshot 失敗 | localRecord unchanged、Pending not_created、Save RPC not_started |
| 初始 Participant hydration 失敗 | cloud_snapshot.error stage=editor_initial_snapshot；updateTrip 未開始本機 Pending |
| saveTripRecord 本機寫入失敗 | localRecord=save_failed；Pending not_created；Lease／Metadata／Save RPC 均 not_started |
| saveTripRecord 成功但 Pending write 失敗 | localRecord=saved、Pending=write_failed／not_created、currentTrip 尚未更新；Lease／Metadata／Save RPC 均 not_started |
| Submit Lease renew=false／owner 不符 | blocked；updateTrip 未執行；Save RPC not_started |
| updateTrip fallback claim 被拒絕 | Pending 若已建立則保留；Save RPC not_started；Lease not_owned |
| Metadata CAS 無 row | metadata.cas_result=no_row_conflict；記錄 recovery 是否啟動及結果；不得記成 Save RPC conflict |
| Metadata CAS 成功，CAS 後 hydration error | metadata=cas_saved；participantHydration=rpc_error；saveRpc=not_started；Pending 留存；此案例專門驗證第一種使用者症狀候選 |
| Metadata CAS 成功，post-metadata version 改變 | version=unexpectedly_changed；Save RPC not_started；Pending 保留 |
| Save RPC 回傳 saved=false | saveRpc=saved_false；Readback 按現行 catch 執行；若雲端不匹配則 not confirmed |
| Save RPC DB error 且資料未寫入 | saveRpc=rpc_error；Readback mismatch／version unchanged；cloud itinerary not confirmed |
| Save RPC timeout，但資料庫已 commit | saveRpc=outcome_unknown；Readback version advanced 且 daysData exact match；cloud confirmed、Pending settle |
| Save RPC timeout，Readback version read 失敗 | saveRpc=outcome_unknown；readback=version_read_failed；不得宣稱成功或失敗 |
| Save RPC timeout，Readback Trip hydration 失敗 | readback=hydration_failed；cloud outcome unknown；錯誤階段明確 |
| Save RPC saved=true，Pending revision 已被較新操作取代 | cloud itinerary saved；pending=revision_changed；舊操作不得覆寫新 Pending；UI 狀態獨立呈現 |
| Save RPC saved=true，Pending synced write 失敗 | cloud saved；pending=write_failed／pending；記錄本機收斂失敗 |
| Pending JSON parse／shape recovery error | pending=recovery_error；原始資料保護；禁止診斷覆寫或清除 |
| getTripMetas 在雲端保存後失敗 | cloud state 保持已確認；postSave.trip_list_refresh=failed；UI failure／partial；不可歸類成 Save RPC error |
| 封面清理失敗 | postSave.cover_cleanup=warning；不改寫核心 Save 結果 |
| editor Email sync warning | postSave.editor_sync=warning；與 participant hydration 分開 |
| 使用者取消縮短天數確認 | submit.confirmation_result=cancelled；updateTrip 未執行；Save RPC not_started |
| 使用者在保存期間切換／關閉頁面 | operation.interrupted；若 RPC 已 dispatch，rpcMayBeInFlight=true；不得標為 cancelled 或未寫入 |
| 同一表單快速重複提交 | 每個實際 submit attempt 各有 operationRef；記錄 in-flight overlap；不新增去重／阻擋策略 |
| 第一次失敗後相同目標重試 | 新 operationRef；可選 retryOfOperationRef；記錄 shapeEquivalent=true/false（只代表結構摘要相同，不代表內容相同）；兩次階段獨立比較 |
| 第一次失敗後修改輸入再重試 | 新 operationRef；shapeEquivalent 或 changedFieldGroups；不可把它當相同 payload retry |
| RPC 回應 saved=true 但 updated_at 缺失 | 記 updatedAtPresent=false；依現行行為仍記錄 RPC result，不由診斷改變成功／失敗判定 |

## 13. 測試案例與明確驗收條件

### 13.1 單元／契約測試

1. 父層 operationId 在一般 submit 與 shrink confirm 前後保持相同。
2. 每次新 submit attempt 都產生新的 operationRef。
3. Save RPC operationId 與實際 p_operation_id 完全一致，且不同 RPC attempt 不重複。
4. 同一事件若三種關聯皆適用，分別以頂層 operationRef、rpcOperationId、pendingRevisionId 記錄；不以 traceId 代替 operationRef。
5. event data 只允許白名單；未知欄位、原始錯誤 message、Email、URL、Trip／Card／Place ID、UUID 字串不會流入 data。
6. 診斷關閉時不產生本次新增診斷事件、不傳送 correlation、不改業務結果；開啟時必須先主動執行 `startDiagnosticSession` 並將 `diagnostic_session_started` 送入 Recorder queue，關閉時執行 `stopDiagnosticSession`。
7. 診斷事件寫入失敗不影響 Trip Editor 保存 Promise、Lease、CAS、Pending 或 Save RPC。
8. Event queue 完成後匯出 `persistedEventCount` 與 IndexedDB 實際讀回筆數一致；`attemptedEventCount` 不得冒充 persisted count；write failure／truncated 必須明確標示。

### 13.2 整合測試

1. itinerary changed 正常成功：驗證完整事件順序與 Pending synced。
2. metadata-only：確認沒有 Pending／itinerary version／Save RPC 事件，並有 not_required/not_started 判讀。
3. saveTripRecord 失敗，以及 local record 成功但 Pending write 失敗：確認本機部分狀態及後續 Lease／Cloud／Save RPC 均未執行。
4. Metadata CAS 後 hydration throw：確認 metadata CAS success、Save RPC not started。
5. Metadata CAS conflict + version recovery：確認第一次 conflict、recovery read、比較及 retry attempt。
6. post-metadata version changed：確認 Save RPC not started。
7. RPC saved=false：確認 conflict 與 Readback 事件順序。
8. RPC error + Readback exact match：確認雲端保存成功但 response error。
9. RPC error + Readback mismatch：確認雲端未獲確認。
10. RPC error + Readback failure：確認 outcome_unknown，不宣稱雲端已保存。
11. Pending revision changed：確認舊操作不會把新 revision 改為 synced。
12. Pending recoveryError：確認不覆寫原始 Pending。
13. getTripMetas failure after cloud success：確認雲端狀態與 UI failure 分開記錄。
14. duplicate submit overlap：確認事件可辨識並行 operation，不改現有阻擋行為。
15. shrink confirmation cancelled：確認 updateTrip 未執行。
16. pagehide／unmount during RPC：確認結果 unknown／interrupted，不標記為 cancelled。

### 13.3 三種實機重現

診斷部署／啟用後，在同一版本、同一診斷 Session 依序執行：

A. 增加天數，第一次保存失敗的原始操作。
B. 不改變操作目標再次保存成功。
C. 減少天數後保存成功。

每次都必須保存完整事件鏈與相同 Session ID；三次 operationRef 不同，若 B 是 A 的人工 retry，需有 retryOfOperationRef 或可核實的前次關聯。每次匯出後核對 truncated=false、event write health、operation.completed 是否存在。

### 13.4 Exit／驗收條件

- [ ] 從 Modal submit 至 updateTrip、Cloud Snapshot、Lease、Metadata CAS、Participant hydration、Version、Save RPC、Readback、Pending、local cache、post-save、UI 都有明確事件或 not_run reason。
- [ ] 每個 async start 均有 result／error；沒有未解釋的事件斷層。
- [ ] Parent operationId 能關聯同一次保存所有事件。
- [ ] Save RPC operationId 與實際 p_operation_id 完全相同。
- [ ] Lease claim／renew／list／release 能判斷是否執行、是否成功、owner 是否相符；不輸出 owner ID 或 token。
- [ ] Metadata CAS 與 itinerary version 分開記錄。
- [ ] Participant hydration 能區分 skipped、success、error、mapping invalid 及 unknown。
- [ ] Save RPC 能區分 not started、saved=true、saved=false、RPC error、response invalid、outcome unknown。
- [ ] Readback 能區分 matched、mismatch、version read failure、Trip read failure、hydration failure。
- [ ] Pending 能追蹤 revision 建立、更新、conflict、synced、clear、recoveryError 與 revision guard。
- [ ] 本機 Trip record、雲端 Metadata、雲端 itinerary、Pending、UI 各有獨立最終狀態。
- [ ] 能完整辨識正常、失敗、取消、重試、部分成功、重複提交及頁面中斷案例。
- [ ] 診斷停用時業務行為完全不變；診斷寫入失敗不影響保存。
- [ ] 不新增遠端資料庫／RPC／Trigger／Cron；不改 Lease、CAS、Pending、Save RPC 策略。
- [ ] 匯出資料無敏感欄位、無 raw payload、無 raw error message／stack。
- [ ] 三種實機重現均有完整、未截斷的事件鏈，且可以逐筆判讀最終狀態。

## 14. 隱私、安全與診斷儲存設計

### 14.1 儲存與匯出

優先沿用 src/utils/temporaryRouteDiagnostics.ts：

- IndexedDB database：travel-companion-route-debug。
- events／sessions object stores。
- localStorage 只保留 active／last session 指標。
- recordRouteDiagnosticEvent 的非同步 writeQueue、Session eventCount、event limit 與 stopAndExportRouteDiagnostics 匯出流程。
- VersionInfoModal 現有診斷狀態與匯出入口。
- 不建立新遠端資料表、Supabase RPC、Edge Function、Trigger、Cron 或第二套診斷儲存系統。

目前記錄器是 Route 專用：SAFE_DIAGNOSTIC_KEYS 只接受現有 Route／Weather 欄位；sanitizeData 會剔除不在白名單的 key，並拒絕 data 中看似 UUID 的字串。依 DIAG-01，實作時需在同一 Recorder 增加 domain-neutral v2 event envelope、`trip_editor` typed allowlist 及頂層 operationRef／rpcOperationId／pendingRevisionId／retryOfOperationRef；不得放寬成任意 key／任意 object。歷史 v1 traceId 原值及既有 Route／Weather 事件語意必須保持可讀；不得改變 BUG039 去重或既有診斷行為。

新事件以 `trip_editor.` 前綴辨識；新匯出遵循 DIAG-01 schemaVersion 2，舊 schemaVersion 1 Route／Weather JSON 必須仍可讀，v2 reader 必須支援 v1／v2。實作前以既有 Route JSON fixture 驗證相容性；不得破壞既有 Route 分析流程。

### 14.2 診斷可靠性

- 記錄器不得 await 在保存主流程中，也不得讓 IndexedDB 故障改變保存結果。
- 每個 Session 沿用 DIAG-01 全 domain 共用 10,000-event cap，並回報 attemptedEventCount、persistedEventCount、writeFailedCount、rejectedFieldCount、droppedEventCount、queuePendingCount、queueDrained、truncated、lastWriteErrorCode、integrityStatus。
- stop/export 前等待既有 writeQueue；persistedEventCount 以 IndexedDB 實際讀回為準。IndexedDB 可讀時允許 best-effort partial export 並明確標記 incomplete／write_failed；不可讀時標記 storage_unavailable。
- 事件達到上限或資料庫寫入失敗時，operation.completed 應標記 eventChainComplete=false。不得把 attempted／queued count 當成實際匯出筆數。
- 不得為診斷事件重試任何業務 RPC；診斷 write retry 與業務 Save retry 完全分離。
- 不得記錄每次 React render／每次 Pending read；只記錄有意義的階段、狀態轉換、實際 RPC 與分支決策，避免診斷本身放大請求及事件數。

### 14.3 明確禁止欄位

禁止記錄：

- tripId、trip UUID、clientId、ownerUserId、ownerClientId、userId、email、participant names。
- Trip title、departure date、currency amount、participants、editorEmails。
- daysData、Card JSON、Card ID、Place ID、地點名稱、座標、照片路徑或任何旅程內容。
- Lease token、access／refresh token、JWT、Authorization、Cookie、API key、Secret。
- Supabase 原始 error.message、SQL、RPC arguments、HTTP request／response body、stack trace、URL。
- 對敏感內容直接 hash 的 payload digest；低熵欄位可能被猜測還原。

允許資料限於共用 envelope 頂層的隨機 opaque refs，以及 data 中依 domain typed allowlist 驗證的固定 enum、布林值、整數版本、數量、耗時及不含內容的資料結構摘要。未知 key／錯誤型別／超長字串／超界數值均拒絕並計入 rejectedFieldCount。

## 15. 實作核對與仍待驗收事項

共用 Session、v2 event envelope、operationRef／rpcOperationId／pendingRevisionId 欄位位置、typed allowlist、10,000-event cap、Recorder integrity、partial export 與 v1／v2 相容性均依 DIAG-01，不在本文件重複提出不同版本。T-01 專屬核對結果如下：

1. **Readback 的證明邊界（維持不變）：** 只在 RPC throw／saved=false 等既有分支執行 Readback，不新增正常 saved=true 後讀取；RPC error 且 Readback 失敗只能標為 outcome_unknown。
2. **Participant hydration context（已實作）：** 診斷 context 已傳遞至既有 cloud snapshot／metadata CAS 後 hydration，分別記錄 session lookup、無 Session、RPC 與 mapping outcome；不改 RPC 次數及執行條件。
3. **Trip Editor UI commit（已實作）：** 已補充 Modal／App 的 submit、validation、state commit 與 completion 診斷事件；事件在實際 state／Modal lifecycle 完成後記錄，不以 setState dispatch 代替 commit。沒有新增截圖或 DOM 內容紀錄。
4. **實機測試（待驗收）：** 使用同一個手動啟動的有效診斷 Session，依序重現增加天數首次失敗、同目標重試成功、減少天數成功；停止 Session 後匯出 JSON。無須正式 DB query_logs 權限。

實作授權及跨線權限邊界見 DIAG-01 §11.8；本次實作細節與測試結果見 DIAG-01 §16 及 T-01 階段主檔。

## 16. 來源與程式定位

本設計依目前已讀原始碼及權威文件整理；以下是實作時應使用的定位入口：

| 範圍 | 檔案／位置 | 已確認用途 |
|---|---|---|
| Modal submit／shrink confirmation | src/components/TripEditorModal.tsx:571-677 | 表單驗證、確認、isSaving、onSubmit |
| App submit／Lease preflight | src/App.tsx:966-1045 | Lease renew/list、remote change check、updateTrip、錯誤 UI、submit lock |
| Modal callback | src/App.tsx:1687 | onSubmit 綁定 handleTripEditorSubmit |
| Workspace updateTrip | src/hooks/useTripWorkspace.ts:792-887 | Cloud Snapshot、分支、Pending、Lease、Metadata CAS、Version、Save RPC、Readback、settle、post-save |
| Trip input normalization | src/services/tripRepository.ts:665-794 | dayCount、days、daysData、空日期 key／刪除超範圍 key |
| Metadata CAS／Participant hydration | src/services/tripCloudService.ts:243-264,378-413 | getCloudTripRecord hydration、Metadata CAS、CAS 後 hydration |
| Metadata version recovery | src/utils/tripVersionRecovery.ts:63-103 | CAS conflict 後讀取最新 Cloud Record、比較與最多一次 recovery retry |
| Lease RPC | src/services/itineraryCardEditLeaseService.ts:3-127 | session client marker、claim／renew／release／list |
| Itinerary version／Save RPC | src/services/itineraryCloudSaveService.ts:18-92 | version read、tc_save_itinerary_days、RPC operation UUID、response parse |
| Pending state model | src/storage/itinerarySyncStorage.ts:1-135 | synced／pending／conflict、revision、base/pending data、recoveryError、conditional clear |
| Pending transition/reconcile | src/services/itinerarySync.ts:509-635 | merge、already-synced、pending、conflict、revision guard |
| Pending save/recovery path | src/hooks/useTripWorkspace.ts:1027-1327 | local pending、Lease、cloud read、reconcile、Save RPC、Readback、revision settle |
| Existing diagnostic storage/export | src/utils/temporaryRouteDiagnostics.ts:1-560 | IndexedDB Session／events、allowlist sanitizer、traceId、writeQueue、export、clear |
| Existing diagnostics UI | src/components/VersionInfoModal.tsx:220-270 | Session 狀態及匯出入口 |
| Current T-01 issue／constraints | docs/decisions/active/T-01-trip-editor-first-save-after-day-increase.md | 三次操作、唯讀證據、候選路徑及禁止事項 |
| T-01 problem definition | docs/decisions/active/ADR-002-2026-11-30-route-flicker-diagnostics.md §13 | 使用者確認操作順序、trace 缺口、既有程式鏈摘要 |

## 17. 本文件交付狀態

- 完成：呼叫鏈、兩種保存路徑、流程圖、狀態圖、事件契約、operationRef／rpcOperationId／pendingRevisionId 關聯、Lease、Metadata CAS、Participant hydration、Save RPC、Readback、Pending、UI、測試案例、驗收條件及隱私白名單。
- 已依 DIAG-01 對齊 schemaVersion 2 event envelope、頂層 operationRef／rpcOperationId／pendingRevisionId／retryOfOperationRef、typed allowlist、10,000-event shared cap、Recorder integrity／partial export；原有保存、Lease、CAS、Pending、Readback 行為不變。
- 原先需另行核對的 Participant hydration context 與 Trip Editor UI commit 已納入本次 instrumentation；目前仍待有效登入 Session 下三種操作的端到端事件鏈驗收。
- 使用者於 2026-12-02 已明確授權並完成本文件所述範圍的本機診斷埋點與測試；此紀錄不擴張為部署、正式資料操作或其他主線程式修改授權。T-01 根因調查仍維持 BLOCKED；T-02／T-03 不得啟動。
