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

T-01 根因調查仍維持 BLOCKED；T-02／T-03 不得啟動。下一步先由 DAGI-01 整合審查 §9 的競爭寫入判斷、修改範圍、保存順序與 TDD 驗收條件；審查結論及必要調整完成後，再由使用者決定是否授權實作。未經授權不得修改程式、部署或變更資料庫。若後續核准實作，須先完成 §9 所列 TDD 與既有回歸，再於有效登入 Session 重現增加天數首次保存、同目標重試及減少天數三種操作，核對完整事件鏈、雲端資料及最終 UI 結果，才可評估 T-01 Exit PASS。不重查 2026-11-28 43 次 Save RPC、不重跑 T0–T8、不重試 query_logs。

## 9. 具體修改範圍與 TDD 驗收條件（交 DAGI-01 整合審查；Proposed）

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
| `src/hooks/useTripWorkspace.ts` | Editor／autosync 共用 per-trip coordinator；Editor 寫入 Pending 前取得協調權；autosync 持鎖後重讀 Pending revision；依增減天數安排保存順序 | 核心必要 |
| `src/App.tsx` | 確認 Editor submit promise／Lease／Modal 的生命週期與 coordinator 呼叫邊界；若 hook 已完整承擔協調，不應為了轉接而擴大修改 | 視介面需要 |
| `src/services/tripCloudService.ts` | 驗證 Metadata CAS／`isTripContent()` 對中間 payload 的要求；保留現有內容驗證，不以放寬 parser 掩蓋無效雲端狀態 | 以測試確認，必要才改 |
| `src/services/itineraryCloudSaveService.ts` | 沿用 Save RPC 回傳的 version／updatedAt 作後續 Metadata CAS 基準；補足結果型別／錯誤分類若現有介面不足 | 視介面需要 |
| `src/services/tripRepository.ts`、`src/utils/tripVersionRecovery.ts` | 核對 Metadata CAS 與 Recovery 是否保留操作起始 Cloud Snapshot；避免用已變更本機資料作錯誤自癒比較 | 視 Recovery 實際呼叫鏈需要 |
| `src/services/itinerarySync.ts`、`src/storage/itinerarySyncStorage.ts` | 沿用 Pending revision、merge、conflict、settle guard；只有測試證明現有契約不足才修改 | 預設不改 |
| `scripts/test-p0-pending-autosync-idempotency.mjs`、`scripts/verify-v398-trip-version-recovery.mjs`、`scripts/verify-v31012-itinerary-sync.mjs` | 擴充既有重複 autosync、版本 Recovery、Pending merge／conflict 回歸 | 必須回歸 |
| `scripts/test-t01-trip-editor-save-coordination.mjs`（建議新增） | 以可控制的 deferred Promise／stub RPC 重現 Editor 與 autosync 的兩種交錯順序、增減天數保存順序及失敗恢復 | 建議新增專項測試 |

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
5. **實際登入 Session：** 仍須依 T-01 原定流程完成增加天數首次保存、同目標重試、減少天數三種實際操作，並確認事件鏈、雲端資料及最終 UI 結果一致。

**T-01 Exit PASS 必要條件：** TDD-01～TDD-20 全部通過；沒有同一 Trip Editor／autosync 競爭寫入；增加／減少天數均不產生無效雲端中間內容；Pending／Lease／CAS／跨裝置衝突保護維持；三種有效登入 Session 操作完成；雲端 readback 與 UI 結果相符。任一項缺證據即維持 BLOCKED，不得開始 T-02／T-03。

### 9.6 DAGI-01 整合審查待確認

1. per-trip coordinator 的唯一 owner 與鎖定生命週期，是否放在 `useTripWorkspace.ts`，以及 Editor／autosync 是否可共用而不引入 hook re-entrancy。
2. 增加天數採 Save RPC→Metadata CAS、減少天數採 Metadata CAS→Save RPC 的順序，是否與現有 DB trigger、version／updated_at 更新及 Accepted ADR-001／ADR-002 契約完全相容。
3. Recovery 的 immutable Cloud Snapshot 應如何沿 `updateTrip()` → `saveTripRecordWithCloudSync()` 傳遞，避免使用已變更的 local desired record 比較。
4. Save RPC 成功但後續 Metadata CAS 失敗時，如何安全保留 Pending 並讓重試完成，不重複寫入或錯誤清除資料。
5. 是否需要修改 `isTripContent()`／`toTripRecord()`；原則上應先由保存順序避免無效中間 payload，不得只放寬 parser 來掩蓋資料不完整。
6. 現有三支測試腳本應如何分配新增案例；是否採新增 T-01 專項整合測試檔，避免只做 source regex 驗證。
7. 是否有必要變更 SQL／RPC／Lease 契約；目前沒有證據要求變更，預設不納入。

**交付狀態：** 本節已整理具體修改提案、檔案責任、20 項 TDD 驗收條件及 Exit Gate，狀態為 Proposed／待 DAGI-01 審查。未修改程式、資料庫、診斷設定或部署；未啟動 DAGI-01；T-01 根因調查仍 BLOCKED；T-02／T-03 不得開始。
