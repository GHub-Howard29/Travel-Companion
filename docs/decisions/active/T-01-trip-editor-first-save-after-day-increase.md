# T-01 — Trip Editor 增加天數後首次儲存失敗調查

- **主線：** T（Trip Editor）
- **狀態：** **PASS（2026-12-04）**。TDD-01～20 coverage 全數 PASS；V3.11.20 正式登入 Session 的增加／減少天數操作 PASS；同目標 retry 由 Agent-controlled Hook／Fake Cloud 故障注入驗收，11 個 scenario 均將 Fake Cloud 與 browser storage 還原至 pre-scenario snapshot 並驗證。正式 Supabase 獨立 readback 為 POST-RELEASE；真實雙裝置 UI parity 不列為必要條件（依 ADR-001 S4 2026-11-22 修訂）。V3.11.19 歷史根因仍 UNKNOWN，交由 T-02／T-03 後續處理。
- **前置：** 無；T-01 PASS 後才可開始 T-02。
- **基準：** 問題操作與原始 trace 以 V3.11.14 為基準；診斷 instrumentation 以 2026-12-02 本機補齊的 V3.11.16 DEBUG source 為基準；ADR-002 階段紀錄 §13 及兩份原始操作 trace。
- **獨立性：** T-01 是 Trip Editor 保存流程的獨立調查，可與 W／M／S 平行進行，不等待其他主線。
- **不配合事項：** 不等待 Route／Weather trace，也不得將 W／M／S API 數據當成 Trip Editor Save 階段證據；只使用 T 專屬操作與保存階段資料。

## 1. 問題與目標

使用者已確認兩次相同操作順序：
1. 增加旅程天數後第一次儲存失敗。
2. 不改變操作目標，再次儲存成功。
3. 減少旅程天數後儲存成功。

目標是定位「增加天數後第一次保存」的實際失敗階段，並解釋第二次保存為何成功。不得簡化為一般網路不穩。

## 2. 範圍與禁止事項

**包含：** Trip Editor submit、dayCount／daysData 結構變化、Lease、version read、Metadata CAS、Save RPC、RPC 後 readback、Pending 收斂、cover/editor/list sync 與最終 UI outcome。

**不包含：**
- 不重查 2026-11-28 的 43 次 Save RPC。
- 不重跑 T0–T8。
- 不重試已遭權限拒絕的 Supabase query_logs。
- 不將 Route debug JSON 當 Trip Editor save phase trace。
- 不將 UI「網路錯誤」訊息當成真實故障階段。
- 本次 Trip Editor 診斷埋點與 Recorder allowlist 已依使用者 2026-12-02 明確授權完成；後續不得擴張至非 T-01 範圍或新增遠端讀取。未另行授權，不修改正式 DB、Secrets、Cron 或部署。

## 3. 固定分片與執行順序

### T-01-A — 操作與既有證據固定
1. 核對使用者確認的兩次操作順序及 V3.11.14 trace metadata。
2. 列出 trace 實際包含／不包含的 Trip Editor 階段事件。
3. 標記禁止重查的歷史事件與資料來源。

**產出：** 操作時間線及證據涵蓋表。

### T-01-B — Trip Editor 前端提交鏈
1. 追查 dayCount 變更如何產生 days／daysData。
2. 追查 submit handler、錯誤顯示及 submit lock 生命週期。
3. 確認第一次失敗後哪些本機 state／Pending／版本值仍保留，及第二次提交使用何種輸入。

**產出：** 前端提交與重試輸入鏈。

### T-01-C — Lease／Version／Metadata CAS
1. 逐段核對 Lease verify／claim 與版本讀取。
2. 核對 metadata update 的 payload、CAS 條件及成功／失敗回傳。
3. 確認 Metadata 已更新但後續階段失敗的可能性及可用證據，不以 source code 推定該次正式操作結果。

**產出：** 保存前半段階段圖及事件缺口。

### T-01-D — Save RPC 與錯誤後 readback
1. 核對 `tc_save_itinerary_days` 呼叫輸入、expected version、operation UUID 與結果處理。
2. 核對 RPC error／saved=false／timeout 的分支及後續 readback。
3. 比對第一次與第二次操作若有的 RPC、version、readback 證據；嚴格區分「未保存」與「已保存但回應／後續處理失敗」。

**產出：** Save RPC 至 readback 因果鏈或阻塞證據。

### T-01-E — Pending 收斂與 UI 最終結果
1. 核對 Pending 狀態轉換與本機資料收斂。
2. 核對 cover/editor/list sync 是否可能在雲端保存成功後才失敗。
3. 建立「第一次失敗、第二次成功、減少天數成功」三種結果的可比較階段矩陣。
4. 若既有 trace 沒有同一 operation ID 的階段事件，明確指出需要的最小安全事件與另行授權範圍。

**產出：** 失敗階段結論，或明確列出尚缺的歷史證據、合法來源及權限限制。

## 4. 完成條件（PASS）

- 五個分片均有紀錄與可核對證據；已完成項目與歷史證據缺口須明確區分。
- 定位第一次失敗發生的階段；若歷史證據不足，須列出未知階段、必要欄位、合法來源及權限限制，標記 UNKNOWN／evidence gap 並交由 T-02／T-03；不得假設定因。**歷史根因 UNKNOWN 本身不阻止 T-01 Exit PASS；只有 §9.5 明列的 Exit Gate 未完成才維持 BLOCKED。**
- 能以程式流程及受控測試說明同目標 retry 的可恢復機制，並比較增加／減少天數的 daysData 差異；須區分已驗證機制與未能回溯證實的歷史事件，不得把前者冒稱為後者。
- 區分 Metadata CAS、Save RPC、readback、Pending 收斂及 UI sync 的不同成功／失敗狀態。
- 不使用無關 Route trace、已關閉歷史 Save RPC 或 T0–T8 代替本問題證據。
- 診斷埋點僅觀察既有流程，不改變業務保存、Lease、CAS、Pending 或 UI 行為；不新增 DB／RPC／Provider fetch／成功後 Readback。

## 5. 執行紀錄

| 分片 | 狀態 | 實際檢查／證據 | 結果／未完成 |
|---|---|---|---|
| T-01-A | PARTIAL | 使用者本輪重新提供兩份原始 V3.11.14 Route debug JSON，與 ADR-002 §13 的 session、commit、eventCount 相符；已直接檢查完整事件資料。第一份：session `63a00ec2-d396-4092-8393-e218734966a3`，188 events、`truncated=false`，startedAt `2026-12-01T02:35:32.176Z`，stoppedAt `2026-12-01T02:36:38.718Z`，exportedAt `2026-12-01T02:36:38.728Z`（台灣時間 10:35:32.176–10:36:38.718，匯出 10:36:38.728）。第二份：session `855a0150-e790-4d30-966f-96248fdb52be`，11 events、`truncated=false`，startedAt `2026-12-01T02:42:18.464Z`，stoppedAt `2026-12-01T02:42:52.598Z`，exportedAt `2026-12-01T02:42:52.600Z`（台灣時間 10:42:18.464–10:42:52.598，匯出 10:42:52.600）。兩份均為 V3.11.14、commit `77923ec9a808b640ae2e99963e3abc504f5439ad`。 | 原始 JSON 已核對 ADR-002 §13 摘要正確：第一份 188 events 中包含 itinerary page mount/unmount、route_panel_state_changed、saved_estimate_validation（含 valid／missing_estimate）；第二份 11 events 包含 diagnostic session start/stop、三組 itinerary page mount/unmount 與 Route panel state。兩份均沒有 Trip Editor 開啟／submit、dayCount、Metadata update、Lease、version read、Save RPC、readback、Pending 或 UI outcome。故已解除「缺原始 trace、無法獨立核對摘要」這一項資料缺口，但不增加任何 T 專屬保存階段證據；T-01-A 仍 PARTIAL；此列記錄當時歷史證據狀態，不代表 2026-12-04 的 T-01 Exit 判定。43 次 Save RPC／T0–T8／query_logs 均依規定不重查。 |
| T-01-B | PARTIAL | `TripEditorModal.tsx:571-668,807-808,1211-1218`；`App.tsx:845-856,966-1045,1669-1688`；`tripRepository.ts:665-732`；`useTripWorkspace.ts:792-887`。 | 新增日期會產生空 `daysData[day] = []`；減少日期會移除超出 dayCount 的 keys。Modal `handleSubmit` 在 await `onSubmit` 前設 `isSaving`，父層 `handleTripEditorSubmit` 會捕捉保存錯誤並正常 resolve，因此 Modal 後續仍執行 `setIsSaving(false)`；一般錯誤時 App 不關閉 Modal，Editor Lease heartbeat 仍維持，允許使用者再次送出。先前把缺少 `finally` 推成重試按鈕鎖死的疑慮已排除。`updateTripRecord` 依傳入的 `input.dayCount` 從目前來源 record 產生完整 desired daysData；但缺當次表單 input／本機快照，無法證明 retry 使用完全相同的 shape，也無法證明第一次失敗後實際 currentTrip／Pending／version 值。App submit 前 renew/list 驗證 Trip Lease、檢查遠端修改；通用錯誤提示不能定位失敗階段。 |
| T-01-C | PARTIAL | `App.tsx:929-951,966-995`；`useTripWorkspace.ts:817-853`；`tripRepository.ts:851-900`；`tripCloudService.ts:243-264,378-413`；`tripVersionRecovery.ts:80-104`；SQL migration `20261120120000_adr001_stage1_trip_itinerary_edit_enforcement.sql:237-321`。 | 編輯入口先 claim `__trip__` Lease，開啟後 heartbeat renew；送出前 App 再 renew/list 核對 owner user/client。`updateTrip()` 對已由此分頁持有的 Lease 會沿用，不重複 claim。Metadata update 先讀最新 Trip、保留雲端舊 daysData，以 `updated_at = expectedUpdatedAt` CAS 更新 row；CAS 無資料會成為 `TripVersionConflictError`。**新確認的中間失敗邊界：** CAS 更新成功後，`updateCloudTripRecord()` 還會 await `hydratePrivateParticipantEmails()`；該 helper 若有登入 session，會呼叫 `tc_read_trip_participant_email_map`，RPC error 會直接 throw。此時 Trip metadata row 可能已更新，但 `updateTrip()` 尚未做 post-metadata version read 或 Save RPC。再次提交會先重新取得 cloud snapshot，使用新 `updated_at` 再進 CAS，因此此路徑與「首次回報失敗、第二次成功」相容。這只是有原始碼支持的候選路徑，沒有本次 operation 的 CAS／hydration／RPC 時序，尚不能定因。 |
| T-01-D | PARTIAL | `itineraryCloudSaveService.ts:18-34,65-92`；同一 SQL migration `:237-321`；`useTripWorkspace.ts:824-840`。 | Save RPC 使用 `tc_save_itinerary_days`，帶 client id、expected version、daysData、每次新的 UUID operation id；RPC error、`saved=false`、回應格式錯誤、版本／時間欄位無效均會 throw。`updateTrip()` 只在此 Save RPC throw 時執行 readback；只有 readback version 高於 base version 且雲端 daysData 完全等於 desired，才將 RPC error 當成已保存，否則重拋原錯誤。另一個**可行但未確認**的狀況是 RPC 已成功寫入、但回應缺少有效 `updated_at`／版本欄位而 throw，再由 readback 成功補救；若 readback 本身失敗或不相等，仍會回報失敗。若前置 Metadata hydration 已 throw，則完全不會到 Save RPC。現無本次三次操作的 RPC／readback 證據，無法區分以上狀況。 |
| T-01-E | PARTIAL | `useTripWorkspace.ts:806-887,1027-1327,1497-1527`；`itinerarySyncStorage.ts:35-53,84-134`；`tripCloudService.ts:243-264,378-413`；`tripRepository.ts:1042-1094`；`App.tsx:1011-1045`。 | `daysDataChanged` 路徑在 Lease／雲端寫入前先保存 local Trip 與 Pending（base/pending daysData、base version、revision），並先更新 `currentTrip`；前段任何 error 都可能令 Pending 留在 pending。Save RPC 自己 throw 時，readback 僅在 version 前進且 daysData 完全相同才視為成功。保存成功後 Pending 只有 revision 仍相同才轉為 synced。後續封面清理失敗被 catch 為 warning；`syncTripEditorEmails()` 的 DB errors 也只 warn，並非此流程的 rejected failure；但 `getTripMetas()` 在最後會 throw，可能出現主要雲端資料已保存、最終 UI 仍走 App 通用錯誤提示的情況。另確認 local Pending auto-sync effect 在 `currentTrip` 更新且狀態 pending 時可再觸發 `saveItineraryTripDetail()`，但這是卡片 autosync path，不能當作 Trip Editor submit 的直接證據。因缺正式操作的 Pending snapshot／revision timeline，仍不能確認本次第一次失敗後 Pending 實際狀態及後續流程。 |

**A～E 分片狀態說明（2026-12-04 Exit 判定）：** T-01-A～E 的 PARTIAL 表示原始歷史 Session 未保留完整的 Trip Editor 保存階段事件，並非 TDD-01～20 自動化 coverage 未通過。這些歷史證據缺口已整理為 T-02 的取證需求，不再作為 T-01 Exit Gate 阻塞；依 §9.5，T-01 可在根因 UNKNOWN 且缺口明確交接時 PASS。

## 6. 歷史根因結論與 T-02 證據需求

**歷史根因結論：UNKNOWN；T-01 整體狀態依 §9.5 為 PASS。** 靜態程式鏈已盤點，確認「新增空白 daysData key」與「減少天數刪除超範圍 key」是結構差異；但空陣列是 JSON object 中的合法值，SQL Save RPC 只要求 `p_days_data` 為 object，沒有因空陣列而拒絕的專門檢查。現有證據不支持把空陣列定為根因。

以下是仍缺的歷史證據，供 T-02 核對合法來源／權限；若已無法取得，須記錄具體限制，不回溯推定：
1. 三次操作（增加天數首次失敗、同目標重送成功、減少天數成功）各自的 submit 起訖、daysData 結構摘要及可跨階段關聯的 opaque operation ID。
2. 每次 Lease renew/list 結果；base／post-metadata／pre-save／readback itinerary version；Metadata CAS affected row／error；以及 CAS 後 `tc_read_trip_participant_email_map` 是否呼叫、是否成功。
3. `tc_save_itinerary_days` 是否真的送出、其 saved/current_version/updated_at 或 error；若進入 readback，需 version 及 daysData equality。
4. Pending status/revision 變化、最後 Trip metadata／itinerary version、最終 UI outcome。

兩份原始 Route JSON 已取得及核對，不再列為缺件；它們只有 Route validation/page lifecycle events，無法補充以上 Trip Editor 操作證據。正式 query_logs 權限拒絕，不存在可由此途徑補取的資料。

**限制：** 不重查 2026-11-28 43 次 Save RPC、不重跑 T0–T8、不重試 query_logs。本次已核准的診斷埋點以目前實作範圍為限，不再自行擴張；不修改正式 DB／Secrets／Cron 或部署，不新增遠端讀取。若實際操作後仍有事件缺口，記錄具體欄位與來源限制，新增埋點須另行取得授權；不得回溯推定舊操作。

## 7. T-01 診斷設計交付（2026-12-01）

已完成獨立設計文件：[T-01 Trip Editor 保存診斷補強設計](T-01-trip-editor-save-diagnostics-design.md)。文件涵蓋完整 submit→updateTrip 呼叫鏈、Cloud Snapshot、Lease、Metadata CAS、Participant hydration、itinerary Version、Save RPC／operationId、Readback、Pending／recovery、本機與雲端狀態、UI outcome、天數增加／減少／空日期／基本資料分支、重試／重複提交／部分成功、事件契約、流程圖、狀態圖、測試、驗收及隱私白名單。

設計明確維持既有 Lease、CAS、Pending、Save RPC 與 Readback 策略，不新增遠端診斷資料庫；優先沿用 temporaryRouteDiagnostics 的 IndexedDB Session／events、writeQueue 與 Version Info 匯出入口。另明確揭露 RPC error 後 Readback 也失敗時只能判為 outcome_unknown；在不增加成功後 Readback 或既有伺服器證據來源的前提下，不可宣稱雲端已保存。

**交付狀態：診斷設計與本地 instrumentation 均已完成。** 2026-12-02 依使用者明確授權，已將既有 Trip Editor submit／Lease／CAS／Participant hydration／Version／Save RPC／Readback／Pending／UI 流程補上診斷事件，並擴充 Recorder typed allowlist／enum；operationRef 從 Modal 延續至 App／Workspace，rpcOperationId 對應實際傳入 Save RPC 的 UUID，pendingRevisionId 獨立關聯。沒有新增遠端 RPC／DB query／Provider fetch／成功後 Readback，也未改變業務保存流程。`npm run lint`、Recorder persistence／export／privacy test、Trip version recovery regression 及完整 `npm run build` 均在 Node 22.23.2／npm 10.9.8 下 PASS。以上為本機驗證，尚未以有效登入 Session 完成三種操作的實際事件鏈驗收；本次 T-01 診斷埋點尚未另行部署。截至 2026-12-02 當時，根因調查仍 BLOCKED；2026-12-04 依 §9.5 修訂 Exit Gate 後，T-01 已 PASS，歷史根因仍 UNKNOWN。

## 8. 下一步

截至 2026-12-03 的歷史狀態為 T-01 BLOCKED；2026-12-04 依 §9.5 修訂 Exit Gate 並完成受控故障恢復驗證後，T-01 已 PASS。V3.11.19 原始 A／B／C 三次操作事件鏈仍見 §10；A 在 Metadata CAS 更新成功後、Save RPC 尚未啟動前的歷史錯誤階段及 C 的 Pending settle revision mismatch 均未定因，列為 T-02／T-03 後續證據工作。§9 保存流程修改的 Proposed 歷史狀態已由後續授權實作與 TDD 驗收承接；本節保留原始診斷限制，不重查 2026-11-28 43 次 Save RPC、不重跑 T0–T8、不重試 query_logs。

## 10. 2026-12-03 V3.11.19 A／B／C 實機診斷紀錄

### 10.1 Session 與完整性

- 匯出檔：`travel-companion-route-debug-2026-12-03T05-09-14-757Z.json`（使用者提供原始 JSON；未改寫內容）。
- App：V3.11.19；Git commit：`ce90d4e1732b6462be06d398e1de529c21cd835e`。
- 診斷 Session：`3a3f8272-45e8-4b68-b15e-b46b51c52fd4`；bootRef：`fc227773-418a-483e-be79-aaa304118398`。
- 台灣時間：2026-12-03 13:09:14.757 啟動，13:10:05.578 停止；Windows Chrome，非 standalone。
- 事件完整性：eventCount／attempted／persisted 均 371；writeFailedCount=0、droppedEventCount=0、queuePendingCount=0、queueDrained=true、truncated=false；rejectedFieldCount=73，integrityStatus=incomplete。故事件未截斷且 Recorder 寫入成功，但有 73 個欄位遭拒收，不能宣稱診斷欄位完全完整。
- 本 Session 共辨識三個 `operationRef`，依開始時間對應 A／B／C；未發現可用的 retryOfOperationRef。依操作順序與結構摘要判定 A、B 是同目標重送；關聯依據仍應以本輪人工操作順序為準，不以時間接近替代 operationRef。

### 10.2 A — 增加天數後第一次儲存失敗

- operationRef：`6300683a-c9b2-4a0a-86e6-18ad6e638911`。
- 台灣時間：13:09:24.125–13:09:27.606。
- Submit validation／確認：成功；Lease verification 與 remote-change check 均有完成事件。
- Cloud Snapshot：成功；Participant hydration（editor_initial_snapshot）為 `rpc_success_mapping`。
- 保存路徑：`itinerary_changed`；inputDayCount/resultDayCount 均為 6；daysDataChanged=true。
- 本機 Trip record 與 Pending 寫入成功；Pending revision：`c6989ba7-1847-4c69-9db0-1f0131e1f006`，狀態 pending。
- base itinerary version=11；Metadata CAS preflight snapshot hydration 成功；CAS `affectedRows=1`、result=`updated`。
- CAS 後沒有觀察到 `metadata_cas_post_update` Participant hydration result、post-metadata version read 或 `metadata_update_completed`；同一 operation 最終記錄 `submit_failed`，且 `save_rpc.not_started`（reason=`other`）。
- **判讀：** 可確認 Metadata CAS 已更新一筆資料，而 Editor Save RPC 沒有啟動。診斷資料沒有記錄出 CAS 後的具體 error stage／error code（只見 errorCode=`unknown`），因此尚不能區分 CAS response 解析／內容驗證、後續 Participant hydration、post-metadata version 或其他中間處理哪一處拋錯。不能直接將根因定為 participant hydration 或 autosync 競爭寫入。

### 10.3 B — 不修改目標再次儲存成功

- operationRef：`ce9b9f1d-72bc-4696-975e-1ddc3ec417a4`。
- 台灣時間：13:09:35.761–13:09:38.251。
- Submit validation／確認、Lease verification、Cloud Snapshot 及 Participant hydration 均成功。
- inputDayCount/resultDayCount=6；daysDataChanged=false；保存路徑為 `metadata_only`。
- Save RPC `not_started`，原因=`metadata_only`；Metadata CAS 更新 1 row，CAS 後 Participant hydration 成功。
- Submit completed；Trip list refresh 成功；UI state commit：currentTrip／tripOptions 已 commit、Modal closed、isLoading=false、selectedTripMatches=true。
- **判讀：** B 確實成功，但它不是重新執行 A 的 itinerary Save RPC，而是因 daysData 已無變更而走 metadata-only。這符合「不改目標重試成功」的外部操作結果，但不構成 A 的雲端 daysData Save RPC 成功證據。

### 10.4 C — 減少天數後儲存成功

- operationRef：`b60d2948-e3cf-4bc3-ac4c-0115ff9c27b1`。
- 台灣時間：13:09:48.708–13:10:00.138。
- 縮短天數確認：required，使用者 confirmed；Lease verification 與 Cloud Snapshot 成功；Participant hydration 成功。
- inputDayCount/resultDayCount=5；daysDataChanged=true；Pending revision：`c525b966-cd62-4d89-9484-9076357e51ab`。
- base itinerary version=12；Metadata CAS `affectedRows=1`、result=`updated`；CAS 後 Participant hydration 成功；post-metadata version=12。
- Save RPC 已實際 dispatch，expectedVersion=12、dayKeyCount=5、emptyDayCount=3、cardCount=6；回應 saved=true、currentVersion=13、updatedAtPresent=true。
- local convergence 成功；Pending settle 的 `expectedRevisionMatches=false`、transition=`skipped_newer_revision`，但 finalStatus=`synced`，並另有 `pending_revision_changed` 記錄 pendingStatus=synced／currentVersion=13。
- 封面清理、editor sync、Trip list refresh 均成功；submit completed；UI currentTrip／tripOptions commit 成功，Modal closed、isLoading=false、selectedTripMatches=true。
- **判讀：** C 的 Metadata 與 itinerary Save RPC 均成功，雲端 itinerary version 前進至 13，UI 結果成功。另有 Pending revision settle 不匹配事件；其後最終狀態標為 synced。這個 revision mismatch 必須單獨調查其來源，不能只因最終 synced 就略過，也不能直接判定資料遺失。

### 10.5 A／B／C 整體判讀與缺口

| 操作 | Metadata CAS | Participant hydration（CAS 後） | Save RPC | Pending | UI |
|---|---|---|---|---|---|
| A 首次增加天數 | updated／1 row | 未觀察到結果事件 | not_started／reason other | pending 保留 | submit_failed |
| B 同目標重試 | updated／1 row | success | not_started／metadata_only | 無新 Pending | submit_completed |
| C 減少天數 | updated／1 row | success | saved=true／version 12→13 | settle revision mismatch，final synced | submit_completed |

- 本輪新證據把 A 的失敗界線縮小到「Metadata CAS 已更新、Save RPC 未啟動」之間，但該區段的錯誤標記仍為 unknown；尚未完成根因定位。
- B 的 metadata_only 成功顯示 A 之後再次提交時，daysData 已不需要變更；但僅憑此 Session 不能判定 A 的 Metadata CAS 已留下何種完整雲端內容，也不能把 B 說成 A 的 Save RPC retry。
- C 證明減少天數路徑在此輪可以完成 Metadata CAS、Save RPC 與 UI 收斂；Pending settle 的 revision mismatch 是額外待釐清項。
- 本 JSON 有 73 個 rejected fields，且 A 缺少明確錯誤階段；本輪沒有提供正式 Gateway／資料庫 readback 證據。因此目前不能據此宣稱 A 的具體根因已確定、B 已驗證完整雲端 daysData、或 C 的 Pending revision guard 行為完全正常。
- 此為當時（2026-12-03）審查紀錄：T-01 尚未完成，§9 產品保存方案仍為 Proposed。後續使用者已授權最小必要修正，並於 2026-12-04 完成 TDD／正式正常操作／故障恢復驗收；目前 T-01 狀態以 §9.5–9.8 的 PASS 判定為準。

## 9. 具體修改範圍與 TDD 驗收條件（2026-12-03 使用者核准；已實作）

### 9.1 本輪證據與判斷邊界

本節依目前 develop 工作目錄程式、既有 T-01 診斷資料及 2026-12-02 Gateway 時序整理，供 DAGI-01 審查；**不是已核准的程式修改，也不代表 T-01 根因調查 PASS**。

已確認的程式事實：
- `src/hooks/useTripWorkspace.ts` 的 `updateTrip()` 是 Trip Editor 基本資料／天數保存路徑；增加天數時會先建立 Pending、寫入本機 Trip，再呼叫 `setCurrentTrip(record.detail)`，之後才進入 Lease／version／Metadata CAS／Save RPC。
- 同檔的 `saveItineraryTripDetail()` 是 Pending autosync 路徑；`itinerarySavePromisesRef` 只合併此 autosync 函式自身的呼叫，Trip Editor 的 `updateTrip()` 沒有使用同一個 per-trip 寫入協調器。
- Pending autosync effect 會在 Pending 存在且 `currentTrip` 更新時觸發；目前 Editor Lease 可被同一瀏覽器的 autosync 沿用。Lease 是跨裝置寫入授權，不是同一瀏覽器兩條寫入路徑的互斥鎖。
- `waitForPendingItinerarySaves()` 只等待呼叫當下已登記的 Promise，不能阻止等待期間新增另一筆寫入，不能單獨作為互斥保證。
- `src/services/tripCloudService.ts` 的 `isTripContent()` 要求 `content.days` 每一天在 `daysData` 都有陣列；Metadata CAS 會保留當時雲端舊 `daysData`。若先將 `days` 擴大而新日期的 `daysData` 尚未寫入，CAS 回傳列可能無法通過 `toTripRecord()` 的內容檢查。
- `tc_save_itinerary_days` 會更新 `daysData` 並使 itinerary version／Trip `updated_at` 前進；Metadata CAS 使用 `updated_at` 比對。兩條路徑交錯時，可能互相改變對方使用的版本基準。

已取得的事件時序支持兩種競爭順序：
1. **Autosync 先完成：** autosync 的 Save RPC 先更新 `daysData` 與 `updated_at`；Editor 隨後使用舊 Cloud Snapshot 的 `expectedUpdatedAt` 做 Metadata CAS，可能得到 no-row conflict，因而未啟動 Editor Save RPC。
2. **Editor Metadata CAS 先完成：** Editor 先把增加後的 `days` 寫入，但 Metadata payload 保留舊 `daysData`；回傳內容可能在 `toTripRecord()`／`isTripContent()` 檢查失敗，Editor Save RPC 尚未啟動。其後 autosync 寫入新增日期的 `daysData`，第二次 Editor 保存便可能成功。

**2026-12-03 controlled Hook reproduction：** 新增 `scripts/test-trip-editor-daycount-cas-isolation.mjs`，使用真實 `useTripWorkspace`、真實 Lease service、單一瀏覽器 Hook 狀態；Supabase table／RPC 由 in-memory Fake Cloud 取代，未連接正式 Supabase。以 deferred response 控制兩種交錯順序，兩者均可重現：
- **CAS response 先更新、autosync Save RPC 在 Editor 收到 CAS response 前完成：** CAS 回傳快照仍是 dayCount=4／daysData keys 1–3；Pending autosync 隨後以 expectedVersion=1 寫入 keys 1–4，version 前進至 2；Editor 收到原 CAS response 後因 itinerary version 已改變而停止自己的 Save，錯誤為 `非行程 metadata update 意外改變 itinerary version，已停止 Save。`。同目標重試以 metadata-only 成功，不增加 Save RPC；減少至 3 天時 CAS 暫留 key 4，後續 Save RPC 移除 key 4，version 前進至 3。
- **Editor CAS response 先被處理、沒有先行 autosync Save RPC：** CAS 更新 dayCount=4 但保留只有 keys 1–3 的 daysData；`toTripRecord()`／內容驗證失敗，錯誤為 `雲端回傳的旅程資料格式不正確`，Cloud row 無法讀取且 Editor Save RPC 次數為 0。這證實增加天數會產生無效中間內容的分支。
- **減少天數與 metadata-only 對照：** 4→3 的 CAS 可暫留多餘 key 4，Save RPC 成功清除；純 metadata-only 不增加 Save RPC。

測試輸出：`tmp/trip-editor-daycount-cas-isolation-20261203T060242Z/summary.md`、`tmp/trip-editor-daycount-cas-isolation-20261203T060242Z/results.json`（含完整事件順序、RPC payload 與 Cloud snapshot）。以上已在 Hook 層重現「同一 Trip 的 Editor 與 Pending autosync 交錯」及增加天數無效 CAS 回傳兩種分支，與原始 Gateway 時序相符；但仍屬 Fake Cloud 的受控重現，不能取代正式登入 Session 的雲端 readback／UI 驗證，也不能宣稱 T-01 Exit PASS。

Gateway 時序摘要：
- 2026-12-02 09:21 操作：2 天組合先見 Metadata PATCH 200（09:21:31.883Z），其後 `tc_save_itinerary_days` 200（09:21:33.917Z；診斷鏈歸屬 autosync）；3 天組合先見 autosync RPC 200（09:21:58.401Z），再見 Metadata PATCH（09:21:58.492Z）。
- 2026-12-02 09:29 操作：4 天組合先見 Metadata PATCH 200（09:29:37.271Z），再見 autosync RPC 200（09:29:42.454Z）；5 天組合先見 autosync RPC 200（09:29:57.025Z），再見 Metadata PATCH（09:29:57.042Z）。
- 兩份 Session 中第一次保存均未觀察到 Editor 自己的 Save RPC 啟動；同目標重試以 metadata_only 成功。這與上述競爭路徑相符，但**不能單憑 Gateway HTTP 200 或靜態程式碼宣稱正式根因已完全定位**。

### 9.2 建議修改目標

建立同一 Trip、同一瀏覽器內 Editor 與 Pending autosync 共用的 per-trip 寫入協調，並依天數變化採用不會產生無效中間雲端內容的保存順序。

**A. 共用 per-trip 寫入協調**
- 由 `src/hooks/useTripWorkspace.ts` 擁有單一 per-trip coordinator；Editor 保存與 `saveItineraryTripDetail()` autosync 必須使用同一協調入口。
- Editor 必須在寫入本機正式 Trip／Pending、以及 dispatch `currentTrip` 之前取得該 Trip 的協調權，避免自己的 Pending effect 在 Editor 保存尚未完成時插入第二條寫入。
- Autosync 取得協調權後，必須重新讀取最新 Pending 狀態及 revision；若觸發它的 source revision 已過期或已 settled，直接略過，不可使用先前捕捉的舊 snapshot 寫入。
- 協調範圍以 Trip ID 為單位；不同 Trip 不互相阻塞。所有成功、拒絕、例外及取消路徑均須釋放協調權。
- 避免巢狀取得同一把鎖造成死鎖：區分「負責取得／釋放鎖的外層流程」與「已持鎖的內部保存函式」。不可只把 `waitForPendingItinerarySaves()` 改成更多等待時間。

**B. 依天數增減採不同寫入順序**
- **增加天數：** 先以原始 Cloud Snapshot 的 itinerary version 執行 `tc_save_itinerary_days`，將新增日期及其空陣列一併寫入 `daysData`；取得 Save RPC 回傳的 `updated_at`／version 後，再以該最新 `updated_at` 執行 Metadata CAS，更新 `days`／dayCount。Metadata CAS 不得再使用 RPC 前的舊 `expectedUpdatedAt`。
- **減少天數：** 先執行 Metadata CAS，縮小 `days`／dayCount，但暫時保留雲端多出的舊 `daysData` keys；再執行 Save RPC 移除超出日期的 keys。因 `isTripContent()` 只要求目前 `days` 所列日期均有陣列，保留多餘 keys 不會造成缺少必要日期的中間內容。
- **純基本資料／metadata-only：** 維持不呼叫 `tc_save_itinerary_days` 的既有路徑。
- 任何一步失敗都不得把 Pending 標成 synced；保留可恢復的本機 Pending 與原始雲端版本基準，並讓下次重試重新讀取最新 Cloud Snapshot。

**C. Recovery、Pending 與錯誤語意**
- Recovery 必須以不可變的操作起始 Cloud Snapshot 作為比較基準；不可拿已經被本次操作改寫的本機 desired record 冒充原始雲端 baseline。
- Metadata CAS conflict、Lease denied、Save RPC rejected、RPC outcome unknown、readback mismatch、內容解析／participant hydration failure、Pending revision changed、post-save ancillary failure 必須可區分；不得全部轉成一般網路錯誤。
- Save RPC 發生錯誤或回應不確定時，只能依既有授權的 readback 判斷：version 確實前進且雲端 `daysData` 與本次 desired payload 完全一致，才可視為已保存；readback 無法取得或不相符時標示 outcome unknown／保留 Pending，不得盲目重送同一 RPC。
- Pending settle 前再次確認 revision 與本次操作一致；舊操作不得清除新 revision。
- 保留現有跨裝置 Lease、Metadata CAS、Save RPC 權限／版本檢查、Pending merge／conflict 保護與隱私規則。

### 9.3 預計檢視／修改檔案

| 檔案 | 預計責任 | 修改必要性 |
|---|---|---|
| `src/hooks/useTripWorkspace.ts` | `editorFailedPendingRevisionsRef` 是 Hook `useRef(Map<tripId, revision>)`，只在當前 Hook instance 有效；reload／新 Hook Session 後遺失。背景 autosync 可從 localStorage 讀回 Pending，而原記憶體 ref 不在。原流程亦在 local record／Pending 寫入、更新 currentTrip 後才讀同一 `tc_read_itinerary_version`；讀取失敗會在 Pending 已建立後發生。 | Editor failure 將 ownership 持久化至該 revision；autosync 依 ownership 略過；Editor retry rebase 後續存。另將原有同一次 Cloud version read 前移至 Pending 建立前並重用，未增加 RPC 次數，Save RPC／Metadata CAS 順序不變。`tmp/trip-editor-daycount-cas-isolation-20261204T060958Z/results.json` 驗證 stale expectedVersion=1 被 version=2 拒絕、遠端卡片保留、reload 後 Pending/ownership 存在，explicit Editor retry 後 version=3、dayCount=4、遠端卡片仍保留。version read 失敗不再先留下新 Pending。 | **A** | 保留兩項產品修正。尚缺新 Session autosync gate invocation 的直接 assertion；Snapshot 與 version 仍分開讀取、非原子快照，讀取間遠端更新窗口未直接測試。未發現新增 RPC、Save 次序改變或永久阻擋證據。 |
| `src/App.tsx` | 確認 Editor submit promise／Lease／Modal 的生命週期與 coordinator 呼叫邊界；若 hook 已完整承擔協調，不應為了轉接而擴大修改 | 視介面需要 |
| `src/services/tripCloudService.ts` | 驗證 Metadata CAS／`isTripContent()` 對中間 payload 的要求；保留現有內容驗證，不以放寬 parser 掩蓋無效雲端狀態 | 以測試確認，必要才改 |
| `src/services/itineraryCloudSaveService.ts` | 沿用 Save RPC 回傳的 version／updatedAt 作後續 Metadata CAS 基準；補足結果型別／錯誤分類若現有介面不足 | 視介面需要 |
| `src/services/tripRepository.ts`、`src/utils/tripVersionRecovery.ts` | 核對 Metadata CAS 與 Recovery 是否保留操作起始 Cloud Snapshot；避免用已變更本機資料作錯誤自癒比較 | 視 Recovery 實際呼叫鏈需要 |
| `scripts/test-p0-pending-autosync-idempotency.mjs`、`scripts/verify-v398-trip-version-recovery.mjs`、`scripts/verify-v31012-itinerary-sync.mjs` | 擴充既有重複 autosync、版本 Recovery、Pending merge／conflict 回歸 | 必須回歸 |
| `scripts/test-trip-editor-daycount-cas-isolation.mjs`、`scripts/fixtures/trip-editor-daycount-cas-isolation/harness.ts` | 已新增 Hook + Fake Cloud 專項測試；可控制 Metadata CAS response／Pending autosync Save RPC 順序，重現增加天數兩種失敗分支、metadata-only retry 與減少天數保存 | 已完成首輪重現；仍須擴充 TDD-01～20 及正式 Session 驗證 |

**預設不修改：** Supabase migration、`tc_save_itinerary_days` RPC／SQL、Lease schema／RPC、正式 DB、Secrets、Cron、Provider、診斷 Recorder／allowlist。只有 DAGI-01 證明現有介面無法滿足驗收條件時，才提出獨立變更理由及授權需求；不可先行擴張。

### 9.4 TDD 驗收條件

以下每項均須先建立會失敗的回歸測試，再實作最小修正，最後確認測試通過。測試不得只以 source regex／靜態字串存在作為行為驗收。

| ID | 測試情境 | 必須成立的結果 |
|---|---|---|
| TDD-01 | 同一 Trip 的 Editor 與 Pending autosync 同時開始 | 兩者進入同一 per-trip coordinator；任一時間最多一條雲端寫入流程執行，不得交錯 CAS／Save RPC |
| TDD-02 | Editor 開始增加天數保存 | 在 Editor 寫入 Pending／更新 currentTrip 觸發 effect 前，已取得協調權；autosync 不得搶先消費該 Pending |
| TDD-03 | 舊 Pending autosync 等待協調權期間產生新 revision | 取得協調權後重新讀取狀態，舊 source revision 被拒絕；新 revision 不被舊 snapshot 覆蓋或 settle |
| TDD-04 | 保存流程內部呼叫已持鎖 helper | 不會重複 acquire 同一把鎖或死鎖；正常、throw、return、Lease denied 等路徑都會釋放鎖 |
| TDD-05 | 增加天數（例如 2 天→3 天） | Save RPC 先寫入包含第 3 天陣列的完整 daysData；其回傳 updatedAt／version 成為後續 Metadata CAS 基準；雲端任何可讀中間狀態均符合 isTripContent |
| TDD-06 | 增加天數時 Save RPC 失敗／回應不確定 | Metadata CAS 不執行；Pending 保留；若 readback version 前進且 daysData 完全相同才確認已保存，否則 outcome unknown，不重送相同 RPC |
| TDD-07 | 增加天數時 Save RPC 成功、後續 Metadata CAS 失敗 | 不將 Pending 標為 synced；保留可恢復狀態；重試重新取得 Cloud Snapshot，不以舊 updatedAt 強制更新 |
| TDD-08 | 減少天數（例如 5 天→4 天） | Metadata CAS 先更新 days／dayCount，保留舊 daysData；之後 Save RPC 才刪除第 5 天 key；每個中間雲端 payload 均可解析 |
| TDD-09 | 減少天數時 Metadata CAS 失敗 | Save RPC 不執行；雲端 daysData 不被提前刪除；Pending／本機修改保留 |
| TDD-10 | 減少天數時 Metadata CAS 成功、Save RPC 失敗 | 雲端 metadata 已減少但多餘 daysData 暫存；Pending 不 settle，重試可安全完成清理，不丟失仍有效日期資料 |
| TDD-11 | 純 metadata-only 編輯 | 不呼叫 Save RPC；原本的 Metadata CAS／Lease 行為維持 |
| TDD-12 | 同一 Trip 兩次不同 Pending revision | 舊操作完成時不得清除、覆寫或標記新 revision 為 synced |
| TDD-13 | Save RPC 回應遺失但雲端已提交 | readback 僅在 version 前進且 daysData 完全相符時確認成功；不重播原 operation |
| TDD-14 | Save RPC 未提交／readback 不相符／readback 失敗 | 保留 Pending 並回報 outcome unknown 或明確 conflict；不得假稱已保存、不得盲目重試 |
| TDD-15 | 跨裝置 Lease 被拒絕或 Metadata CAS 發生真正遠端修改衝突 | 不繞過 Lease／CAS；不覆蓋遠端修改；保留本機可恢復資料並呈現明確衝突 |
| TDD-16 | 不同 Trip 同時保存 | 各自獨立協調，不因單一 Trip 的鎖而互相阻塞 |
| TDD-17 | 保存成功後 Pending settle | 僅在雲端資料確認成功且 revision 仍相同時轉為 synced；最終 days、daysData、dayCount、version／updatedAt 一致 |
| TDD-18 | Metadata CAS 後內容解析／participant hydration 失敗 | 能區分「CAS 已更新」與「後續讀取／hydration 失敗」；不可誤報為 CAS 未寫入，也不可把無法確認的內容標成已完成 |
| TDD-19 | Editor／autosync 任一階段失敗後再次提交相同目標 | 第二次操作使用最新 Cloud Snapshot／Pending revision，能完成必要剩餘階段；不得重複套用舊 payload 或重複刪除資料 |
| TDD-20 | 現有 Pending merge、跨裝置衝突與版本 Recovery 測試 | 既有非重疊欄位合併、同欄位衝突、舊版本保護、revision guard 均維持原行為，不因新增 coordinator 退化 |

### 9.5 驗證層級與 T-01 Exit Gate

1. **單元／純函式層：** coordinator acquire／release、同 Trip 排隊、不同 Trip 並行、過期 Pending revision、保存順序決策及錯誤分類。
2. **服務整合層：** 使用 deferred Supabase stub 控制 Metadata CAS、Save RPC、readback 的完成順序；斷言 RPC 次數、CAS expectedUpdatedAt、payload days／daysData 及 Pending settle。
3. **Hook／流程整合層：** 以真實 `useTripWorkspace` effect／state 生命週期重現 Editor 更新 currentTrip 後 Pending autosync 觸發，驗證不再出現兩條寫入交錯。
4. **既有回歸：** 執行本節列出的三支既有驗證腳本；另執行受影響測試、TypeScript／lint／production build（依實際修改範圍決定）。
5. **實際登入 Session：** 完成增加天數首次保存及減少天數保存，確認事件鏈、雲端版本／Pending 收斂與最終 UI 結果一致；同目標重試由隔離的 Agent-controlled Hook／Fake Cloud 故障注入測試驗收，不要求在正式 Session 人工製造故障。

**2026-12-04 驗證：** `node scripts/test-trip-editor-daycount-cas-isolation.mjs` PASS，TDD-01～TDD-20 coverage 全數 PASS；另完成 P0 Pending autosync、V3.9.8 recovery、V3.10.12 sync、coordinator、Pending revision guards、TypeScript、lint、production bundle／PWA 與完整 build。最新 day-count 測試報告為 `tmp/trip-editor-daycount-cas-isolation-20261204T142607Z/summary.md` 與 `results.json`。11 個 scenario 均在結束後將 Fake Cloud 與 browser localStorage／sessionStorage 還原至各自的 pre-scenario snapshot，逐項 deep-equal 驗證；suite cleanup 會等待 Chrome process exit，再刪除暫存 profile 並確認路徑不存在。另清除前輪遺留且無執行中 Chrome 使用的 175 個隔離 profile，確認剩餘 0 個。故障注入僅作用於本機 in-memory Fake Cloud，不連正式 Supabase。

**T-01 Exit PASS 必要條件：** TDD-01～TDD-20 全部通過；沒有同一 Trip Editor／autosync 競爭寫入；增加／減少天數均不產生無效雲端中間內容；Pending／Lease／CAS／跨裝置伺服器端保護維持；正式登入 Session 的增加天數首次保存及減少天數保存完成；同目標重試由可回溯、隔離的 Agent-controlled 故障注入與 retry 測試驗收，且每個 scenario 必須將 Fake Cloud 及 browser storage 還原並驗證與注入前快照完全一致。正式 Supabase 獨立 readback 列為 POST-RELEASE，不是 T-01 Exit Gate；真實雙裝置 UI parity 不列為必要條件，依 ADR-001 S4 既有 SR-11／S3 證據承接。V3.11.19 歷史根因可維持 UNKNOWN，由 T-02／T-03 後續處理。任一上述 Gate 缺證據即維持 BLOCKED；全部具備則 T-01 PASS，允許開始 T-02。

### 9.6 DAGI-01 整合審查核對結果與未決項目

1. **已核對：** per-Trip coordinator 獨立於 Hook，供 Editor 與 autosync 共用；以 Trip ID 為 key，不同 Trip 不互鎖。另提供非排隊式 `tryRun` 給背景 autosync；Editor 已持鎖時背景同步直接略過，不等待接手。測試已驗證同 Trip 序列化、不同 Trip 並行、try-run 拒絕與釋放後可重新取得，以及 throw／return 釋放。正式 UI 的 R1／R2 手勢競態保留為非 Exit 的後續驗證，不作 T-01 阻塞。
2. **已核對：** 依既有 RPC／trigger 版本語意，增加天數採 Save RPC→Metadata CAS，減少天數採 Metadata CAS→Save RPC；不變更 Accepted ADR-001／ADR-002 或 SQL／RPC／Lease schema。
3. **已完成：** `Remote Cloud version conflict and cross-Hook-Session Pending recovery` 直接驗證 rebased base snapshot 與 remote Cloud 相符、五欄 snapshot（dayCount／days／daysData keys／version／updatedAt）一致、遠端非重疊修改保留，並於 explicit Editor retry 後 Pending=synced；直接證據見 `tmp/trip-editor-daycount-cas-isolation-20261204T142607Z/results.json`。
4. **已完成：** Metadata CAS failure、Save failure、post-CAS／pre-Save version-read failure 均有同目標重試；遠端修改／CAS conflict 與跨 Hook Session recovery 已有 Hook/Fake Cloud scenario，必要剩餘階段完成且不重播已提交的 increase Save RPC。
5. **已核對：** 不放寬 `isTripContent()`／`toTripRecord()`；以正確保存順序避免無效中間 payload。
6. **已完成：** TDD-01～TDD-20 行為 coverage 全數 PASS；Hook/Fake Cloud、coordinator 與 Pending revision tests 均有直接證據。每個 day-count isolation scenario 結束後均回復並驗證 Fake Cloud／browser storage 的 pre-scenario snapshot。
7. **已核對：** 目前沒有變更 SQL／RPC／Lease 契約的必要證據，不納入本輪範圍。

**交付狀態：** 2026-12-03 使用者已明確授權依本節進行最小必要產品程式修正。DAGI-01 靜態契約核對確認維持 ADR-001 的 Trip Lease／Save RPC／itinerary version CAS，不變更 SQL／RPC／Lease schema。`tc_save_itinerary_days` 成功會推進 itinerary version 並回傳更新後的 `trips.updated_at`；故增加天數改為 Save RPC 先寫完整 `daysData`，再用 RPC 回傳的 `updated_at` 做 Metadata CAS；減少天數仍為 Metadata CAS 先縮小 `days`，保留額外 `daysData` keys，再由 Save RPC 清除；metadata-only 不呼叫 Save RPC。

**已實作：** 新增 `src/services/itineraryTripWriteCoordinator.ts`，以 Trip ID 對 Editor `updateTrip()` 與 Pending autosync 保存流程做同瀏覽器 per-Trip 協調；Editor 使用排隊式入口，背景 autosync 使用非排隊式 `tryRun`，若 Editor 正在寫入便略過，避免 CAS 失敗後背景流程接手 Editor Pending。不同 Trip 不互相阻塞，throw／return 路徑釋放 queue。增加／減少天數保存順序維持既定規則；重試僅在 Cloud version 已前進且完整 `daysData` 精確符合 desired 時略過已提交的 Save RPC，使用最新 Cloud `updated_at` 續行 Metadata CAS。`src/services/tripCloudService.ts` 在 Metadata CAS 已成功但 post-CAS participant hydration 失敗時，只有呼叫端有最後已知 participant mapping 才採用該 mapping 完成本次回傳，另記錄 `trip_editor.participant_hydration.fallback`；若沒有可信 mapping 仍拋出原錯誤，不會將未知資料宣告成功。`scripts/verify-adr001-s3-app-integration.mjs` 已更新為驗證新的保存順序契約。

**新增 TDD 驗證：**
- `node scripts/test-itinerary-trip-write-coordinator.mjs` PASS：同 Trip 序列化、不同 Trip 並行、try-run 在 Editor 持鎖時拒絕執行、釋放後可重新取得、reject／return 均釋放佇列。
- `node scripts/test-itinerary-pending-revision-guards.mjs` PASS：新 Pending revision 會使舊 source revision 失效；舊 payload 不可覆蓋新 Pending；settled／missing 狀態會使已排隊的舊 autosync 失效。
- `node scripts/test-trip-editor-daycount-cas-isolation.mjs` PASS；本輪更新後最新報告為 `tmp/trip-editor-daycount-cas-isolation-20261203T084607Z/summary.md` 與 `results.json`。除原有增加／減少天數、coordinator、CAS／Save RPC／readback、participant hydration 情境外，新增 shrink Metadata CAS failure 與 Save RPC failure 的巢狀 evidence 欄位完整性斷言，summary 現在逐項輸出第一次失敗及重試結果，不再讀取錯誤欄位層級而產生 `undefined`。
- 新增 `editorFailedPendingRevisionsRef` 寫入：Editor 保存失敗時，僅在本機 Pending 仍是該次 Editor 建立的 revision 且狀態仍為 pending 時，記錄該 revision；背景 autosync 依既有 revision guard 略過此 Editor-owned Pending。Editor 同目標重試會解除該 revision 的保護；若重試失敗則重新標記當次 revision。
- 補足增加天數 Save RPC 已提交、Metadata CAS 失敗後的 metadata-only 同目標重試：不重播已完成的 daysData Save RPC；只有同一 Pending revision 仍存在、Cloud daysData 與 desired 完全相同，且重新讀取的 Cloud version／updated_at 與 Cloud record 一致時才寫入 synced，否則保留 Pending。
- Hook/Fake Cloud 測試於 `2026-12-03T08:46:19.916Z` PASS。Summary 證據：Metadata CAS failure 後 Pending=pending、retry error=false、Save RPC 僅一次；shrink CAS failure 後 retry error=false、Cloud dayCount=3、keys=1,2,3、version=2；shrink Save RPC failure 後 Pending=pending、autosync 未多送 RPC、retry error=false、Cloud dayCount=3、keys=1,2,3、version=2。測試仍使用 in-memory Fake Cloud，不連正式 Supabase。
- Hook/Fake Cloud 使用真實 React Hook 與 Lease service，但 Supabase table／RPC 為 in-memory Fake Cloud。Pending revision guards 及 coordinator try-run 測試尚不能替代正式 UI 手勢、跨 session 與實際雲端 R1／R2 race。

**既有回歸（前序 2026-12-03 驗證紀錄）：** ADR-001 S3 integration、ADR-002 preview removal、P0 Pending autosync idempotency、V3.9.8 Trip version recovery、V3.10.12 itinerary sync、`npm run lint`、`npm run build` 與 `git diff --check` 曾有 PASS 紀錄。**本輪修改後重新驗證：** T-01 day-count Hook isolation、coordinator、Pending revision guards、P0 autosync idempotency、V3.9.8 recovery、V3.10.12 sync、`git diff --check`、修改檔限定 ESLint（略過既有未使用 import）及 `tsc -p tsconfig.app.json --noEmit --noUnusedLocals false` PASS；`node scripts/build-production.mjs` production bundle／PWA PASS。本輪在目前工作樹重新執行完整 `npm run lint` 與 `npm run build` 均 PASS；TypeScript app／node、production bundle／PWA 及相關 regression 亦 PASS。先前記錄的 lint／build blockers 在本輪驗證時未再重現；M-01 文件原有未提交修改由既有工作保留，未納入本次變更。未修改 DB／SQL／RPC／Lease schema／Secrets／Cron／Provider／診斷 Recorder，未部署、未 commit／push；其他 W／M／Weather 工作線的未提交變更保持不動。

**2026-12-04 發布前修改合理性審查：**
| `src/hooks/useTripWorkspace.ts` | `editorFailedPendingRevisionsRef` 是 Hook `useRef(Map<tripId, revision>)`，只在當前 Hook instance 有效；reload／新 Hook Session 後遺失。背景 autosync 可從 localStorage 讀回 Pending，而原記憶體 ref 不在。原流程亦在 local record／Pending 寫入、更新 currentTrip 後才讀同一 `tc_read_itinerary_version`；讀取失敗會在 Pending 已建立後發生。 | Editor failure 將 ownership 持久化至該 revision；autosync 依 ownership 略過；Editor retry rebase 後續存。另將原有同一次 Cloud version read 前移至 Pending 建立前並重用，未增加 RPC 次數，Save RPC／Metadata CAS 順序不變。`tmp/trip-editor-daycount-cas-isolation-20261204T060958Z/results.json` 驗證 stale expectedVersion=1 被 version=2 拒絕、遠端卡片保留、reload 後 Pending/ownership 存在，explicit Editor retry 後 version=3、dayCount=4、遠端卡片仍保留。version read 失敗不再先留下新 Pending。 | **A** | 保留兩項產品修正。尚缺新 Session autosync gate invocation 的直接 assertion；Snapshot 與 version 仍分開讀取、非原子快照，讀取間遠端更新窗口未直接測試。未發現新增 RPC、Save 次序改變或永久阻擋證據。 |

| 檔案 | 原始行為／既有保障 | 本次修改與直接證據 | 分類 | 建議 |
|---|---|---|---|---|
| `src/storage/itinerarySyncStorage.ts` | Pending 僅保存 revision、baseline 與 desired payload；舊資料格式沒有 ownership 欄位。 | 增加可選 `editorOwned` 並寫入既有 localStorage Pending；`verify-v31012-itinerary-sync.mjs` 驗證 JSON round-trip、舊 Pending 無此欄位仍可讀。 | **A** | 保留；欄位可選，不需 migration。 |
| `src/services/itinerarySync.ts` | `createPendingItinerarySyncState` 產生新 revision 時不帶 editor ownership。 | 新 Pending revision 沿用 current Pending 的 `editorOwned`，避免 editor-owned work 被改 revision 後自動降級為 background work。舊格式 undefined 仍為 undefined。直接 storage serialization／Hook retry 有測試，但「ownership 在多次 revision propagation、取消、替換及衝突 resolution 各路徑」未完整逐支覆蓋。 | **A** | 保留；在 TDD mapping 標明 lifecycle 邊界證據。未發現不同 Trip 互相影響，ownership/ref 均以 tripId 為 key。 |
| `scripts/verify-v31012-itinerary-sync.mjs` | 既有純函式 merge/conflict 與舊 pending revision 測試沒有 editor ownership serialized-session/backward-compat assertion。 | 新增 editorOwned localStorage JSON 還原、legacy Pending 讀取、cross-session merge/rebase/conflict 及 revision guard assertions；本輪執行 PASS。 | **C** | 保留；屬必要的新測試證據，不是產品修正。 |
| `scripts/test-trip-editor-daycount-cas-isolation.mjs` | 既有 Hook/Fake Cloud suite 已覆蓋增減天數、失敗重試、readback、metadata-only、participant hydration，但沒有 remote update + page reload + explicit Editor retry 的 Hook scenario。 | 新增 remote Cloud update、舊 version Save RPC rejection、reload/new Hook、ownership recovery、explicit Editor retry；本輪 Chrome isolated profile 真正進入 scenario，整支測試 exit 0。另發現新 scenario summary 輸出欄位層級不一致，`summary.md` 不能正確呈現部分 evidence；`results.json` 留有 scenario assertions/evidence。 | **C** | 保留測試；以 `results.json` 作本輪直接證據，修正 summary reporter 可另立小範圍測試工作，不得把 `undefined` summary 當作 Hook assertion 已通過。 |
| `scripts/fixtures/trip-editor-daycount-cas-isolation/harness.ts` | Fake Cloud fixture 原先沒有對既有 D1 卡片做第二端更新的路由／測試資料。 | 新增 remote-update 路由及 D1 既有卡片，讓測試可驗證遠端修改不被覆蓋；Hook/Fake Cloud scenario 確實使用並通過。 | **C** | 保留；測試夾具，不改正式 Cloud。 |
| `docs/decisions/active/T-01-trip-editor-first-save-after-day-increase.md` | 原有文件記錄到 2026-12-04 05:35 Chrome timeout，並把 Hook scenario 標成未通過。 | 2026-12-04 13:54 本輪完整 suite PASS；新增 pre-Save failure／same-target retry 與逐 scenario snapshot restoration；已同步更新 Exit Gate、歷史 evidence-gap 說明及 TDD mapping。 | **C** | 保留更新後的 PASS 與 UNKNOWN 分界，不把歷史根因未知誤列為 Exit blocker。 |
| `docs/decisions/README.md` | 索引原先仍以 Chrome timeout、跨 Session Hook 未通過作為 T-01 狀態。 | 已同步更新 T-01 Exit PASS、故障注入與逐 scenario restoration 證據、POST-RELEASE readback 及 ADR-001 雙裝置驗收界線。 | **C** | 僅更新 T-01 摘要，其他 W/M/S 紀錄不動。 |

**editorOwned 生命週期審查：** `editorFailedPendingRevisionsRef` 在 Hook mount 到 unmount 期間有效，reload/new Hook 不保留；localStorage `editorOwned` 讓 ownership 跨 reload。Editor explicit retry 會辨識標記，失敗時將仍有效 Pending 標記為 editorOwned；成功保存後以 synced state 取代 Pending。Background autosync 在觸碰 Cloud 前檢查 editorOwned/ref；不同 Trip 以 tripId 隔離。`createPendingItinerarySyncState` 對衍生 revision 傳遞 ownership。跨 Session scenario 證明 reload 後 Pending/ownership 存在、explicit Editor retry 成功；但新 Session autosync gate 尚無直接 invocation/skip assertion。取消、revision 替換、conflict resolution 及重試失敗／成功的全部組合尚未窮盡；未發現永久阻擋或跨 Trip 互相影響的直接重現證據。

**Cloud version 讀取順序審查：** `git show HEAD:src/hooks/useTripWorkspace.ts` 確認原流程是在 local record／Pending 寫入及 `setCurrentTrip` 之後才呼叫 `readItineraryCloudVersion`。本次只是把同一 read 前移到 Pending 產生前，並用於 `baseCloudVersion` 與首次 Save RPC，不新增 RPC 數量；既有 increase Save RPC→Metadata CAS、decrease Metadata CAS→Save RPC、metadata-only 不呼叫 Save RPC 的順序不變。若讀取失敗，現在不留下新的無可信 version Pending；離線或 Snapshot 不存在仍沿用原本的本機 Pending 路徑。Cloud Snapshot 與 version 仍分開取得，不是原子讀取；本次沒有證據證明這個既有窗口被新增或擴大，需以測試缺口記錄，不據此臆測產品 bug。

**Chrome timeout 診斷：** 舊資料夾 `tmp/trip-editor-daycount-cas-isolation-20261204T053543Z` 的 failure log 只記錄等待 `DevToolsActivePort` timeout；Chrome spawn 使用 `stdio: "ignore"`，沒有 stderr／process exit／port 綁定證據可供反推，因此無法確證 05:35 timeout 的根因。本輪檢查測試啟動器使用獨立 user-data-dir、`--remote-debugging-address=127.0.0.1`、`--remote-debugging-port=0`，直接讀取 profile 的 `DevToolsActivePort`，程式碼中沒有 `reserveLoopbackPort()`，故不存在本腳本 port reservation race 的實證。06:09 隔離 Chrome 測試已完整進入所有 scenario 並 exit 0；啟動故障本輪未重現，不能宣稱已找出舊 timeout 根因，也不作盲目啟動器修改。

**2026-12-04 本輪發布前驗證（主機 Node 22.23.2／npm 10.9.8）：**
- `node scripts/test-trip-editor-daycount-cas-isolation.mjs`：PASS，exit 0；報告 `tmp/trip-editor-daycount-cas-isolation-20261204T060958Z/results.json`。涵蓋增加／減少天數保存順序、metadata-only、coordinator、CAS／Save RPC failure/retry/readback、遠端 version 競爭、reload/new Hook、Editor retry、M01-B route rebase 及 post-CAS hydration fallback。新跨 Session case：remote version 1→2，舊 Save RPC expectedVersion=1 被拒，遠端卡片保留；reload 後 Pending editorOwned=true；explicit Editor retry 後 version=3、dayCount=4、遠端卡片修改仍存在、Pending=synced。
- `node scripts/test-itinerary-trip-write-coordinator.mjs` PASS；`node scripts/test-itinerary-pending-revision-guards.mjs` PASS；`node scripts/test-p0-pending-autosync-idempotency.mjs` PASS；`node scripts/verify-v398-trip-version-recovery.mjs` PASS；`node scripts/verify-v31012-itinerary-sync.mjs` PASS。
- `npm run lint` PASS；`npx tsc -p tsconfig.app.json --noEmit` PASS；`npx tsc -p tsconfig.node.json --noEmit` PASS；`node scripts/build-production.mjs` PASS；`npm run build` PASS；`git diff --check` PASS。以上每項皆 exit 0。完整 build 中 Weather diagnostic recorder 顯示 `Port 24678 is already in use` 訊息，但 recorder test 本身 PASS，完整 build 最終 exit 0。
- 所有 Hook/Fake Cloud 測試均為本機 in-memory Fake Cloud，不連正式 Supabase，沒有修改 DB／SQL／RPC／Lease schema 或正式資料。

### 9.7 TDD-01～TDD-20 逐項 Coverage Mapping（2026-12-04）

| ID | 狀態 | 直接證據／缺口 |
|---|---|---|
| TDD-01 | **PASS** | Hook/Fake Cloud Editor＋autosync 同 Trip coordination scenario；另 `test-itinerary-trip-write-coordinator.mjs` 驗證序列化與 tryRun arbitration。 |
| TDD-02 | **PASS** | Hook/Fake Cloud browser-runtime gate 先持有同一 Trip coordinator，再啟動 Editor；直接斷言 Pending/currentTrip dayCount 未改變、無 Save RPC／Metadata CAS，釋放 coordinator 後 Editor 才完成，Pending synced 且 coordinator release。 |
| TDD-03 | **PASS** | Hook scenario 在 Editor 等待期間產生新 Pending revision，舊 autosync 被 revision guard 拒絕，新 R2 payload 保留；`test-itinerary-pending-revision-guards.mjs` 另驗證 stale source/payload。 |
| TDD-04 | **PASS** | `test-itinerary-trip-write-coordinator.mjs` 直接驗證內層 helper 對同 Trip 不重複 acquire、nested callback 不執行；正常／reject／return 均釋放；Hook/Fake Cloud Lease denied scenario 另驗證外層 coordinator release。 |
| TDD-05 | **PASS** | Hook/Fake Cloud 直接斷言增加天數 Save RPC→Metadata CAS、完整 daysData 與 RPC updated_at 作 CAS expectedUpdatedAt。 |
| TDD-06 | **PASS** | Hook/Fake Cloud before-commit failure：無 Metadata CAS、Cloud version/daysData 不變、Pending=pending、Save RPC 不盲目重播；after-commit lost response 由 exact readback 確認。 |
| TDD-07 | **PASS** | Hook/Fake Cloud Metadata CAS failure/retry：Pending 保持 pending、重新讀取 Cloud、同一 Save RPC 不重播、CAS 使用該 RPC updated_at，最後 synced。 |
| TDD-08 | **PASS** | Hook/Fake Cloud shrink scenario 斷言 Metadata CAS 先更新 dayCount 並保留多餘 daysData，之後 Save RPC 才清除。 |
| TDD-09 | **PASS** | Hook/Fake Cloud shrink Metadata CAS failure：Save RPC count=0、Cloud dayCount/keys 不變、Pending 保留。 |
| TDD-10 | **PASS** | Hook/Fake Cloud shrink Save RPC failure：Metadata 已縮小但多餘 key 保留、Pending 保留；同目標 retry 後清除多餘 key 並 synced。 |
| TDD-11 | **PASS** | Hook/Fake Cloud metadata-only scenario：沒有 Save RPC，原 Metadata CAS 流程完成。 |
| TDD-12 | **PASS** | `test-itinerary-pending-revision-guards.mjs`＋Hook scenario：新 revision 令舊 source/payload stale，settled/missing 狀態不接受舊 autosync。 |
| TDD-13 | **PASS** | Hook/Fake Cloud Save RPC after-commit/lost-response：version 前進且 daysData exact match 才 readback 確認，Save RPC count=1。 |
| TDD-14 | **PASS** | Hook/Fake Cloud 分別注入 Save before-commit 後的 version readback RPC failure；斷言 Save 不重播、Metadata CAS 不執行、Cloud version/data 不變，原 Pending revision／editorOwned 保留。另涵蓋成功 readback 與 mismatch。 |
| TDD-15 | **PASS** | Hook/Fake Cloud 實際 Lease service claim 收到另一 client 持有時的 acquired=false；確認本機 Pending／editorOwned 保留、Cloud daysData／dayCount／version 不變、無 Save RPC／Metadata CAS、不釋放遠端 Lease，且 coordinator cleanup；解除遠端 Lease 後 Editor explicit retry 成功。真實兩裝置 UI parity 不列為 T-01 Exit 必要條件；依 ADR-001 S4 2026-11-22 修訂，由 SR-11 API／DB contract tests 與 S3 App integration 承接。 |
| TDD-16 | **PASS** | `test-itinerary-trip-write-coordinator.mjs` 以 deferred gate 證明不同 Trip 同時執行、不互相阻塞。 |
| TDD-17 | **PASS** | Hook/Fake Cloud 跨 Session Editor retry 直接斷言最終 days、daysData keys、dayCount、Pending synced 的 base／pending daysData、Cloud version／Pending baseCloudVersion、Cloud／Pending updatedAt 一致；同時確認遠端非重疊卡片編輯保留。Editor 成功分支的 Trip／Pending timestamp 改用 Metadata CAS 後 authoritative version readback。 |
| TDD-18 | **PASS** | Hook/Fake Cloud participant hydration fallback scenario：Metadata CAS 已更新後 hydration failure 有獨立處理，測試確認未將 CAS 誤判為未寫入。 |
| TDD-19 | **PASS** | Hook/Fake Cloud metadata CAS retry、Save failure retry、跨 Session rebase／explicit Editor retry；另以受控注入驗證 Metadata CAS 已提交、post-metadata version read 失敗且 Save RPC 尚未啟動時，同目標 Editor retry 能完成剩餘 Save RPC。11 個 scenario 每次均將 Fake Cloud 與 browser local／session storage 還原並逐項比對 pre-scenario snapshot；任何還原不一致即測試 FAIL。 |
| TDD-20 | **PASS** | `verify-v31012-itinerary-sync.mjs` 覆蓋非重疊 merge、同欄位 conflict、baseline/version preservation；V3.9.8 recovery 與 Pending revision guard 測試 PASS。 |

**發布前／發布後驗收界線：** TDD-01～TDD-20 的發布前自動化 coverage 全數 PASS；五項原 PARTIAL 已由 Hook／Fake Cloud 與 coordinator 測試補齊。跨 Session rebase、Lease denied、Save／version readback failure、五欄一致性及同目標 retry 均有直接 assertion。故障注入僅使用本機 in-memory Fake Cloud；11 個 scenario 每次都精確還原並驗證 Fake Cloud 與 browser storage 的 pre-scenario snapshot。lint、app／node TypeScript、指定 focused regression、production bundle／PWA 及完整 `npm run build` 均 PASS。正式 Supabase 獨立 readback 保留為 POST-RELEASE。真實兩裝置 UI parity 不屬 T-01 必要驗收：ADR-001 S4 已於 2026-11-22 取消雙瀏覽器／雙裝置競爭 UI 作為 Exit 條件，現有 SR-11 API／DB contract tests 與 S3 App integration 承接；T-01 不重啟該項驗收。

**T-01 狀態：** §9.5 Exit Gate 全部具備證據，T-01 **PASS**。V3.11.19 原始首次失敗根因仍 UNKNOWN，屬 T-02／T-03 後續調查範圍，不阻止 T-01 以已完成的程式流程驗證、自動化故障恢復及正式正常操作驗收結案。T-02 前置條件已滿足；T-03 仍須等待 T-02 PASS。

**未授權操作狀態：** 本輪未執行 commit／push／deploy／release，未連正式 Supabase 寫入，未修改 DB／SQL／RPC／Lease schema，未開始 T-02／T-03。

### 9.8 V3.11.20 正式登入 Session 驗收（2026-12-04）

**版本與 Session：**
- App：V3.11.20；commit：`a21af2a28e79fe46474ed0dba92d3c944181b364`。
- 診斷檔：`travel-companion-route-debug-2026-12-04T09-22-49-357Z.json`。
- sessionId：`3eee102f-c320-4c21-a7f9-7647e68c8986`；Android Chrome standalone PWA。
- 事件共 486 筆；writeFailed=0、dropped=0、truncated=false；rejectedFieldCount=126。欄位遭拒收不等於事件寫入失敗或事件遺失，解讀時仍須以實際保留事件為準。

**正式操作結果：**

| 操作 | dayCount | Save RPC | Metadata CAS | Pending／本機收斂 | 結果 |
|---|---:|---|---|---|---|
| 新增 1 天 | 5→6 | expectedVersion=25，saved=true，currentVersion=26 | updated，affectedRows=1 | local convergence success；Pending synced | PASS |
| 再新增 2 天 | 6→8 | expectedVersion=26，saved=true，currentVersion=27 | updated，affectedRows=1 | local convergence success；Pending synced | PASS |
| 刪除 3 天 | 8→5 | expectedVersion=27，saved=true，currentVersion=28 | updated，affectedRows=1 | local convergence success；Pending synced | PASS |

- 版本連續由 25→26→27→28；前兩次增加天數均依 Save RPC→Metadata CAS，刪除天數依 Metadata CAS→Save RPC，符合既有保存順序。
- 三筆操作均有對應 operationRef、Save RPC 成功結果、Metadata CAS 成功、版本讀取及 Pending 收斂事件；未見 error／fail／conflict／timeout 類事件。
- 使用者實際回報三次操作均無錯誤訊息，天數顯示正常，切換無障礙。故「正式登入 Session 增加天數首次保存」及「減少天數保存」已完成；第二次新增 2 天是另一個新目標操作，不是第一次操作的同目標重試。
- 此診斷事件鏈證明 Save RPC 回報 saved=true、版本推進及本機收斂；**不等同獨立正式 Supabase table readback**，不可將兩者混為一談。
- 這次 V3.11.20 正常操作不能反向證明或定位 V3.11.19 原始首次失敗的歷史根因；該根因仍標記 UNKNOWN。

**尚未完成／驗收界線：**
1. **同目標重試：自動化驗收 PASS，非正式 Session 故障重演。** `runPostCasPreSaveFailureRetryScenario` 於 4→3 shrink 測試中，在 Metadata CAS 已提交後注入 post-metadata version-read failure；確認 Save RPC count=0、Cloud dayCount=3 但 daysData keys 仍為 1–4、Pending=pending、Lease 已釋放。相同目標再次提交後，Save RPC 僅執行一次，Cloud dayCount=3、daysData keys=1–3、version=2、Pending=synced。這驗證 CAS 成功至 Save RPC 尚未啟動的可恢復路徑，但不是 V3.11.19 增加天數歷史故障的原樣重現；歷史根因仍 UNKNOWN。正式 Session 不需人工製造故障。
2. **故障流程復原：PASS。** `tmp/trip-editor-daycount-cas-isolation-20261204T142607Z/results.json` 記錄 11 個 scenario 的 Fake Cloud 與 browser localStorage／sessionStorage 均 `restored_exactly`；每次均與注入前 snapshot 比對，若復原失敗則 suite FAIL。測試只使用 in-memory Fake Cloud，沒有寫入正式 Supabase；suite cleanup 等待 Chrome process exit，刪除暫存 profile 並確認路徑不存在。另清除 175 個前輪遺留隔離 profile，最終剩餘 0 個。
3. **正式 Supabase 獨立 readback：未完成，列 POST-RELEASE。** 現有 JSON 是前端診斷事件，不是獨立資料表讀回證據；此項不阻擋 T-01 Exit。
4. **真實兩裝置 Lease／操作及 conflict UI parity：不列為 T-01 必要條件。** ADR-001 S4 已於 2026-11-22 取消雙瀏覽器／雙裝置競爭 UI 測試作為 Exit 必要條件；SR-11 API／DB contract tests 與 S3 App integration、TDD-15 承接伺服器端保護證據。
5. **歷史根因：未確認。** V3.11.19 原始 A 操作在 Metadata CAS 成功至 Save RPC 未啟動之間失敗，具體中間階段及 errorCode 仍 unknown；V3.11.20 正常 Session 與本輪受控測試均不能補造該次歷史事件的因果證據，交由 T-02／T-03 依原定分工處理。

**本次判定：** V3.11.20 正式環境增加／減少天數操作驗收 PASS；TDD-01～20 自動化 coverage、同目標 retry 與故障後完整復原均 PASS。§9.5 Exit Gate 全部具備證據，T-01 **PASS**；T-02 前置條件已滿足，T-03 仍等待 T-02 PASS。
