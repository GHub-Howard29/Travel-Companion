# T-01 — Trip Editor 增加天數後首次儲存失敗調查

- **主線：** T（Trip Editor）
- **狀態：** BLOCKED（程式鏈盤點與診斷 instrumentation 已完成；尚缺有效登入 Session 下三種 T-01 操作的事件鏈證據，無法定位正式首次失敗點）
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

**產出：** 失敗階段結論或明確阻塞。

## 4. 完成條件（PASS）

- 五個分片均有紀錄與證據。
- 明確定位第一次失敗發生的階段；若缺乏證據，則列出無法定位的必要欄位及其來源／權限限制，狀態應為 BLOCKED，不以假設定根因。
- 能解釋第二次同目標重送為何成功，並比較增加／減少天數的 daysData 差異。
- 區分 Metadata CAS、Save RPC、readback、Pending 收斂及 UI sync 的不同成功／失敗狀態。
- 不使用無關 Route trace、已關閉歷史 Save RPC 或 T0–T8 代替本問題證據。
- 診斷埋點僅觀察既有流程，不改變業務保存、Lease、CAS、Pending 或 UI 行為；不新增 DB／RPC／Provider fetch／成功後 Readback。

## 5. 執行紀錄

| 分片 | 狀態 | 實際檢查／證據 | 結果／未完成 |
|---|---|---|---|
| T-01-A | PARTIAL | 使用者本輪重新提供兩份原始 V3.11.14 Route debug JSON，與 ADR-002 §13 的 session、commit、eventCount 相符；已直接檢查完整事件資料。第一份：session `63a00ec2-d396-4092-8393-e218734966a3`，188 events、`truncated=false`，startedAt `2026-12-01T02:35:32.176Z`，stoppedAt `2026-12-01T02:36:38.718Z`，exportedAt `2026-12-01T02:36:38.728Z`（台灣時間 10:35:32.176–10:36:38.718，匯出 10:36:38.728）。第二份：session `855a0150-e790-4d30-966f-96248fdb52be`，11 events、`truncated=false`，startedAt `2026-12-01T02:42:18.464Z`，stoppedAt `2026-12-01T02:42:52.598Z`，exportedAt `2026-12-01T02:42:52.600Z`（台灣時間 10:42:18.464–10:42:52.598，匯出 10:42:52.600）。兩份均為 V3.11.14、commit `77923ec9a808b640ae2e99963e3abc504f5439ad`。 | 原始 JSON 已核對 ADR-002 §13 摘要正確：第一份 188 events 中包含 itinerary page mount/unmount、route_panel_state_changed、saved_estimate_validation（含 valid／missing_estimate）；第二份 11 events 包含 diagnostic session start/stop、三組 itinerary page mount/unmount 與 Route panel state。兩份均沒有 Trip Editor 開啟／submit、dayCount、Metadata update、Lease、version read、Save RPC、readback、Pending 或 UI outcome。故已解除「缺原始 trace、無法獨立核對摘要」這一項資料缺口，但不增加任何 T 專屬保存階段證據；T-01-A 仍 PARTIAL，T-01 整體仍 BLOCKED。43 次 Save RPC／T0–T8／query_logs 均依規定不重查。 |
| T-01-B | PARTIAL | `TripEditorModal.tsx:571-668,807-808,1211-1218`；`App.tsx:845-856,966-1045,1669-1688`；`tripRepository.ts:665-732`；`useTripWorkspace.ts:792-887`。 | 新增日期會產生空 `daysData[day] = []`；減少日期會移除超出 dayCount 的 keys。Modal `handleSubmit` 在 await `onSubmit` 前設 `isSaving`，父層 `handleTripEditorSubmit` 會捕捉保存錯誤並正常 resolve，因此 Modal 後續仍執行 `setIsSaving(false)`；一般錯誤時 App 不關閉 Modal，Editor Lease heartbeat 仍維持，允許使用者再次送出。先前把缺少 `finally` 推成重試按鈕鎖死的疑慮已排除。`updateTripRecord` 依傳入的 `input.dayCount` 從目前來源 record 產生完整 desired daysData；但缺當次表單 input／本機快照，無法證明 retry 使用完全相同的 shape，也無法證明第一次失敗後實際 currentTrip／Pending／version 值。App submit 前 renew/list 驗證 Trip Lease、檢查遠端修改；通用錯誤提示不能定位失敗階段。 |
| T-01-C | PARTIAL | `App.tsx:929-951,966-995`；`useTripWorkspace.ts:817-853`；`tripRepository.ts:851-900`；`tripCloudService.ts:243-264,378-413`；`tripVersionRecovery.ts:80-104`；SQL migration `20261120120000_adr001_stage1_trip_itinerary_edit_enforcement.sql:237-321`。 | 編輯入口先 claim `__trip__` Lease，開啟後 heartbeat renew；送出前 App 再 renew/list 核對 owner user/client。`updateTrip()` 對已由此分頁持有的 Lease 會沿用，不重複 claim。Metadata update 先讀最新 Trip、保留雲端舊 daysData，以 `updated_at = expectedUpdatedAt` CAS 更新 row；CAS 無資料會成為 `TripVersionConflictError`。**新確認的中間失敗邊界：** CAS 更新成功後，`updateCloudTripRecord()` 還會 await `hydratePrivateParticipantEmails()`；該 helper 若有登入 session，會呼叫 `tc_read_trip_participant_email_map`，RPC error 會直接 throw。此時 Trip metadata row 可能已更新，但 `updateTrip()` 尚未做 post-metadata version read 或 Save RPC。再次提交會先重新取得 cloud snapshot，使用新 `updated_at` 再進 CAS，因此此路徑與「首次回報失敗、第二次成功」相容。這只是有原始碼支持的候選路徑，沒有本次 operation 的 CAS／hydration／RPC 時序，尚不能定因。 |
| T-01-D | PARTIAL | `itineraryCloudSaveService.ts:18-34,65-92`；同一 SQL migration `:237-321`；`useTripWorkspace.ts:824-840`。 | Save RPC 使用 `tc_save_itinerary_days`，帶 client id、expected version、daysData、每次新的 UUID operation id；RPC error、`saved=false`、回應格式錯誤、版本／時間欄位無效均會 throw。`updateTrip()` 只在此 Save RPC throw 時執行 readback；只有 readback version 高於 base version 且雲端 daysData 完全等於 desired，才將 RPC error 當成已保存，否則重拋原錯誤。另一個**可行但未確認**的狀況是 RPC 已成功寫入、但回應缺少有效 `updated_at`／版本欄位而 throw，再由 readback 成功補救；若 readback 本身失敗或不相等，仍會回報失敗。若前置 Metadata hydration 已 throw，則完全不會到 Save RPC。現無本次三次操作的 RPC／readback 證據，無法區分以上狀況。 |
| T-01-E | PARTIAL | `useTripWorkspace.ts:806-887,1027-1327,1497-1527`；`itinerarySyncStorage.ts:35-53,84-134`；`tripCloudService.ts:243-264,378-413`；`tripRepository.ts:1042-1094`；`App.tsx:1011-1045`。 | `daysDataChanged` 路徑在 Lease／雲端寫入前先保存 local Trip 與 Pending（base/pending daysData、base version、revision），並先更新 `currentTrip`；前段任何 error 都可能令 Pending 留在 pending。Save RPC 自己 throw 時，readback 僅在 version 前進且 daysData 完全相同才視為成功。保存成功後 Pending 只有 revision 仍相同才轉為 synced。後續封面清理失敗被 catch 為 warning；`syncTripEditorEmails()` 的 DB errors 也只 warn，並非此流程的 rejected failure；但 `getTripMetas()` 在最後會 throw，可能出現主要雲端資料已保存、最終 UI 仍走 App 通用錯誤提示的情況。另確認 local Pending auto-sync effect 在 `currentTrip` 更新且狀態 pending 時可再觸發 `saveItineraryTripDetail()`，但這是卡片 autosync path，不能當作 Trip Editor submit 的直接證據。因缺正式操作的 Pending snapshot／revision timeline，仍不能確認本次第一次失敗後 Pending 實際狀態及後續流程。 |

## 6. 結論與阻塞

**目前結論：BLOCKED，不判定根因。** 靜態程式鏈已盤點，確認「新增空白 daysData key」與「減少天數刪除超範圍 key」是結構差異；但空陣列是 JSON object 中的合法值，SQL Save RPC 只要求 `p_days_data` 為 object，沒有因空陣列而拒絕的專門檢查。現有證據不支持把空陣列定為根因。

仍缺的必要證據：
1. 三次操作（增加天數首次失敗、同目標重送成功、減少天數成功）各自的 submit 起訖、daysData 結構摘要及可跨階段關聯的 opaque operation ID。
2. 每次 Lease renew/list 結果；base／post-metadata／pre-save／readback itinerary version；Metadata CAS affected row／error；以及 CAS 後 `tc_read_trip_participant_email_map` 是否呼叫、是否成功。
3. `tc_save_itinerary_days` 是否真的送出、其 saved/current_version/updated_at 或 error；若進入 readback，需 version 及 daysData equality。
4. Pending status/revision 變化、最後 Trip metadata／itinerary version、最終 UI outcome。

兩份原始 Route JSON 已取得及核對，不再列為缺件；它們只有 Route validation/page lifecycle events，無法補充以上 Trip Editor 操作證據。正式 query_logs 權限拒絕，不存在可由此途徑補取的資料。

**限制：** 不重查 2026-11-28 43 次 Save RPC、不重跑 T0–T8、不重試 query_logs。本次已核准的診斷埋點以目前實作範圍為限，不再自行擴張；不修改正式 DB／Secrets／Cron 或部署，不新增遠端讀取。若實際操作後仍有事件缺口，記錄具體欄位與來源限制，新增埋點須另行取得授權；不得回溯推定舊操作。

## 7. T-01 診斷設計交付（2026-12-01）

已完成獨立設計文件：[T-01 Trip Editor 保存診斷補強設計](T-01-trip-editor-save-diagnostics-design.md)。文件涵蓋完整 submit→updateTrip 呼叫鏈、Cloud Snapshot、Lease、Metadata CAS、Participant hydration、itinerary Version、Save RPC／operationId、Readback、Pending／recovery、本機與雲端狀態、UI outcome、天數增加／減少／空日期／基本資料分支、重試／重複提交／部分成功、事件契約、流程圖、狀態圖、測試、驗收及隱私白名單。

設計明確維持既有 Lease、CAS、Pending、Save RPC 與 Readback 策略，不新增遠端診斷資料庫；優先沿用 temporaryRouteDiagnostics 的 IndexedDB Session／events、writeQueue 與 Version Info 匯出入口。另明確揭露 RPC error 後 Readback 也失敗時只能判為 outcome_unknown；在不增加成功後 Readback 或既有伺服器證據來源的前提下，不可宣稱雲端已保存。

**交付狀態：診斷設計與本地 instrumentation 均已完成。** 2026-12-02 依使用者明確授權，已將既有 Trip Editor submit／Lease／CAS／Participant hydration／Version／Save RPC／Readback／Pending／UI 流程補上診斷事件，並擴充 Recorder typed allowlist／enum；operationRef 從 Modal 延續至 App／Workspace，rpcOperationId 對應實際傳入 Save RPC 的 UUID，pendingRevisionId 獨立關聯。沒有新增遠端 RPC／DB query／Provider fetch／成功後 Readback，也未改變業務保存流程。`npm run lint`、Recorder persistence／export／privacy test、Trip version recovery regression 及完整 `npm run build` 均在 Node 22.23.2／npm 10.9.8 下 PASS。以上為本機驗證，尚未以有效登入 Session 完成三種操作的實際事件鏈驗收；本次 T-01 診斷埋點尚未另行部署。根因調查仍 BLOCKED。

## 8. 下一步

T-01 根因調查仍維持 BLOCKED；T-02／T-03 不得啟動。下一步是在已含本次診斷埋點的版本部署並啟用有效登入 Session 後，依序重現增加天數首次失敗、同目標重試成功、減少天數成功三種操作，匯出 JSON 並核對 CAS／hydration／Save RPC／Readback／Pending／UI 狀態。若事件鏈仍有缺口，只記錄具體缺失欄位及來源，不推定根因；不重查 2026-11-28 43 次 Save RPC、不重跑 T0–T8、不重試 query_logs。
