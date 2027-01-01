# ADR-007：行程圖片更換、移除與旅程刪除後立即清理

- **ID：** ADR-007
- **狀態：** **Closed（2027-01-02；使用者核准結案）**。2026-12-13 計劃審查通過並授權實作；2026-12-15 八筆 ADR-007 Migration 已正式部署，正式三個 system-developer wrapper 原有 `service_role EXECUTE` 權限依最終結論保留；SQL regression 18/18、旅程封面生命週期測試、lint/build 通過；2026-12-17 使用者回報三項手機實機功能驗收 PASS。2027-01-01 使用者確認新 ADR-007 RPC 權限拒絕及旅程整體刪除流程驗收通過；單張照片保存／清理失敗、Storage API 錯誤／部分回傳、unknown 防盲目重試及舊圖保留之隔離自動化測試亦已通過（詳 §14）。結案判定：已完成並驗證的核准範圍足以結案；尚未發生實際事故前的預防性缺口不構成阻礙，待實際發生相關錯誤／事故時再另立追查或改善工作。不得以 V3.8.1 舊 `tc_delete_trip` 角色測試代替新 ADR-007 流程驗收。
- **核准日期：** 2026-12-11（原決策）；2026-12-12、2026-12-13（修訂）
- **範圍：** Supabase Storage private bucket `itinerary-covers`，包含每日行程卡片景點照片（`daysData.*.coverPhoto`）及旅程封面（`tripCoverPhoto`）。
- **排除：** `expense-attachments` 支出憑證、僅存在瀏覽器本機的附件、外部網站圖片 URL，以及其他非 `itinerary-covers` 物件。

## 1. 核准決策

1. 行程圖片一旦被更換或移除，舊圖片應在雲端旅程資料成功保存後立即透過 Supabase Storage API 刪除，不再常態等待 8 天。
2. 新圖片必須先完成 Storage 上傳，並且新圖片路徑已成功寫入雲端旅程資料，才可刪除舊圖片。若旅程資料保存失敗，舊圖片必須保留。
3. 移除圖片時，必須先成功保存已移除該圖片路徑的旅程資料，再立即刪除舊圖片。
4. **旅程整體刪除流程（2026-12-12 修訂核准）：** 維持單一刪除流程及兩段式確認。第一次確認時，先整理該旅程全部 `itinerary-covers` 圖片路徑並建立可追蹤的刪除意圖清單，不實際刪除圖片，也不刪除旅程資料。第二次確認後，先依該清單透過 Storage API 刪除圖片；確認清單內所有圖片均有 Storage API 成功證據後，先由受控 RPC 將任務轉為 `db_pending`，再呼叫既有 `tc_delete_trip` 刪除旅程資料並建立 tombstone，整體刪除才算完成。此流程不建立、更新或重試 `expense-attachments` 的八天刪除排程，支出憑證保留原有資料與既有排程狀態。
5. 若第二次確認後 Storage 圖片僅部分刪除或流程中斷，旅程資料仍保留，待刪除意圖與路徑清單必須保留，供再次執行同一刪除流程時續行。重試須重新核對清單路徑：已確認透過 Storage API 成功刪除的物件可略過，尚未成功刪除者繼續處理；不得只因物件回報 not found／空結果，就在缺少先前成功刪除證據時當成已刪除。待 manifest 全部項目均取得 Storage API 成功證據後，由受控 RPC 將任務轉為 `db_pending`，再執行 `tc_delete_trip`。
6. 圖片刪除必須有明確成功／失敗結果。失敗不得只寫入 console warning 或被當成成功；需保留可重試狀態並讓使用者看得到尚未完成的清理。
7. 不再為了 `private.application_snapshots` 中的舊 `itinerary-covers` 路徑保留圖片。旅程資料快照仍保留，但還原舊快照時，不保證已刪除的行程圖片能一併復原。
8. 本決策不改變 `expense-attachments` 的既有保留政策與處理流程；不得順手擴大到支出憑證。

## 2. 決策理由與已確認證據

- 行程景點照片及旅程封面主要是網路素材或使用者自行製作後上傳的素材，不是不可重建的旅行原始紀念照；相較於保留已淘汰圖片以支援快照還原，優先避免無用圖片長期佔用 Storage。
- V3.9.7 migration（`20260924110000_v397_deferred_storage_cleanup.sql`）將刪除時間設為 8 天後，並以 `private.application_snapshots.payload.storage_references` 判斷是否保留；同一 migration 也移除了 `itinerary-covers` 的既有 Storage DELETE policy。
- V3.8.1 的 `tc_delete_trip` 仍要求透過受控 RPC 刪除旅程，並在同一資料庫交易建立 tombstone；不能為了清理圖片而繞過此刪除入口。
- **Storage 二進位刪除必須使用 Storage API。** Supabase 官方文件明確指出，直接以 SQL 刪除 `storage.objects` 只會移除資料庫 metadata，不會刪除底層物件，可能留下仍佔用空間的 orphaned files。因此不得把 `DELETE FROM storage.objects` 當成圖片刪除成功的方式。
  - [Supabase：Delete Objects](https://supabase.com/docs/guides/storage/management/delete-objects)
  - [Supabase：Storage schema](https://supabase.com/docs/guides/storage/schema/design)
  - [Supabase：Storage permissions](https://supabase.com/docs/guides/storage/security/permissions)
- 因此，現有 V3.9.7 背景清理不能作為本決策的成功證據；其對 Storage metadata 的 SQL 刪除方式也必須在本次 `itinerary-covers` 實作中停止使用。這不等於已證明某一張使用者照片的實際殘留原因，正式物件狀態仍需獨立查證。

## 3. 安全與資料一致性約束

1. 所有二進位刪除都使用 `supabase.storage.from('itinerary-covers').remove(...)` 或等效的官方 Storage API；禁止由前端直接操作 `storage.objects`，也禁止以 SQL DELETE 代替 Storage API。
2. V3.9.7 移除 DELETE policy 後，必須建立最小權限的 Storage SELECT／DELETE 授權機制。Supabase `remove()` 需要 SELECT 與 DELETE 權限；目前前端也使用 `createSignedUrl()` 顯示行程圖片，因此 SELECT policy 必須精確區分操作：**允許 `storage.object.sign` 依既有公開旅程／旅程編輯權限產生簽名 URL；允許 `storage.object.delete_many` 僅在有效的單張圖片清理意圖或整趟旅程刪除任務、且其對應權限與精確路徑條件全部符合時執行；不得授權一般 `object.list`／`object.list_v2` 或其他未需要的讀取／列舉操作。DELETE policy 僅允許符合有效刪除意圖的精確 object path。** 旅程整體刪除的意圖清單第一次確認時只建立 `prepared` 狀態，不授予 Storage 刪除權；第二次確認成功將任務轉為 `deleting` 後，才允許該任務的 Super Admin 對清單內精確路徑執行必要的 SELECT／DELETE。此階段可刪除目標旅程本身仍引用的圖片。系統沒有跨旅程圖片共用功能，正常刪除不需設計共用圖片的人工解除流程；資料庫仍保留其他旅程引用檢查，若意外發現同一路徑被其他旅程引用，視為資料異常，拒絕該次刪除並記錄異常，不將其當成一般操作流程。不得因此開放一般 `object.list`、任意 bucket 列舉或任意物件刪除，也不得恢復成整個 bucket 可刪除的寬鬆政策。
3. 旅程整體刪除任務必須綁定 trip、發起 Super Admin、完整 manifest、建立時間及任務狀態；每個 manifest item 必須綁定 bucket、object path、目標 trip 與 Storage API 成功刪除證據。整個旅程刪除流程（建立 manifest、第二次確認、Storage 刪除、資料庫刪除及重試）僅限目前具 Super Admin 身分的兩個管理帳號，透過既有 `private.tc_is_super_admin()` 動態檢查，不硬編碼帳號，也不得沿用一般 Trip Editor 的清理權限。任一目前有效的 Super Admin 均可續行既有任務；發起者欄位僅供稽核，不限制另一位 Super Admin 接手。任務紀錄不得以 `trips` row 作為級聯刪除的外鍵，旅程刪除後仍須保留，以便核對 tombstone／完成狀態。
4. `prepared` 任務尚未進入第二次確認時，不授予 Storage 刪除權；可由目前有效的 Super Admin 取消並解除該任務建立的路徑限制。第二次確認將任務轉為 `deleting` 後，不再允許取消或釋放路徑；若中斷只能由目前有效的 Super Admin 沿原 manifest 續行，避免已刪除部分圖片重新被引用。資料庫必須防止其他旅程後續寫入重新引用待刪除路徑；但目標旅程在刪除前仍保留的既有引用是本次核准的例外，不得因該引用本身阻止刪除。
5. 正常更換／移除時，以雲端資料保存成功為刪除前置條件；旅程整體刪除時，先完成 manifest 內所有圖片的 Storage API 刪除並取得逐項成功證據，再由受控 RPC 將任務轉為 `db_pending`，最後呼叫 `tc_delete_trip`。只有 tombstone／RPC 結果確認資料庫交易已提交，才可標記整體任務完成。若 RPC 回應遺失，先查 tombstone／任務狀態，確認是否已提交後再決定重試。
6. Storage DELETE policy 每次執行時仍須檢查其他現存 `public.trips.content` 是否意外引用同一路徑；目標 trip 自己的引用可在有效 `deleting` 任務下排除。系統設計不支援跨旅程圖片共用，正常刪除不需人工解除引用；若檢查意外發現其他旅程引用，視為資料異常，拒絕該次刪除並記錄異常，保留任務供修正後續行。快照中的舊引用不再阻止 `itinerary-covers` 刪除；其他 bucket 的快照保護不在本決策範圍。
7. 只有 Storage API 明確回報該 object path 已刪除，並完成必要的物件不存在核對，才可標記清理成功。若 API 只回報 not found／空結果，且沒有先前 Storage API 成功刪除的持久化證據，不得直接當成成功；需保留為待查狀態，避免把舊 SQL 刪除 metadata 後留下的 orphaned binary 誤判為已清除。
8. Storage API 刪除失敗、確認失敗或刪除意圖完成回寫失敗時，保留待處理紀錄；介面顯示「旅程資料已保存／刪除，但圖片清理尚未完成」及可重試入口，不得回報整體清理成功。
9. 批次刪除遵守 Supabase Storage API 單次最多 1,000 個 object 的限制，超過時分批執行。
10. 旅程圖片 manifest 建立時必須檢查每個 object path 是否也被其他旅程引用；Storage DELETE policy 執行時再次檢查。所有旅程 `content` 寫入入口（包含 `trips` INSERT／UPDATE 與使用 RPC 寫入的路徑）必須受資料庫端防護，禁止其他旅程在單張圖片 `pending`／`completed` 意圖或整趟旅程 `prepared`／`deleting`／`completed` manifest 存在時新增該 path 引用；取消 `prepared` 後才可解除該任務限制。目標旅程在 `prepared` 期間仍可編輯，但第二次確認啟動前必須重新核對圖片路徑集合與 manifest 完全一致；若有新增／變動，必須更新 manifest 並重新取得第二次確認。進入 `deleting` 後，目標旅程也不得新增 manifest 以外的圖片路徑，只能保留既有引用直到旅程資料刪除。建立 manifest 與旅程內容寫入必須有交易級序列化，避免同時操作時漏過引用檢查。
11. 單張圖片更換／移除使用獨立的精確刪除意圖：僅在雲端旅程資料已成功移除舊路徑後，由對該 trip 有寫入權限的使用者建立意圖並立即透過 Storage API 刪除。系統不支援跨旅程圖片共用，正常情況直接刪除該旅程專屬路徑；若資料庫意外發現其他現存旅程引用同一路徑，視為資料異常，拒絕該次刪除並記錄異常，不建立人工解除共用流程。單張圖片意圖不得沿用整趟旅程刪除的 Super Admin 限制，也不得使用 8 天 SQL queue。

## 4. 實作計劃

### A. 資料庫與 Storage 權限

1. 新增 migration，建立單張圖片刪除意圖紀錄，以及可恢復的旅程圖片刪除任務及逐項 manifest（可採任務主表＋item 明細表，並與既有 `private.storage_deletion_requests` 明確分工），至少記錄 trip_id、發起使用者／Super Admin、建立時間、完整 object path 清單、遞增的 manifest revision、意圖／任務狀態與每張圖片的 Storage API 成功證據。第二次確認 RPC 必須接收前端確認畫面所持有的 `expected_manifest_revision`；若版本不符或路徑集合已變動，僅更新 manifest revision 並回傳新清單，不得啟動刪除。必須由使用者針對新 revision 再次明確確認，RPC 才能接受該 revision 並原子轉入 `deleting`；逾時重試舊 revision 不得因清單已更新而自動開始刪除。任務表不得對 `public.trips` 建立會在旅程刪除時級聯移除任務的外鍵；每趟旅程同時最多一個未完成刪除任務，第一次確認及第二次確認 RPC 均須具冪等性，逾時重試不可建立第二份 manifest 或重複啟動刪除。任務狀態須能區分 `prepared`、`cancelled`、`deleting`、`db_pending`、`completed`；每個 item 須能區分待刪除、已取得 Storage API 成功證據及狀態未明。第一次確認建立 manifest 時不刪圖；第二次確認以受控 RPC 原子轉為 `deleting` 後才授予刪除權。`prepared` 可取消；一旦進入 `deleting`，只能續行。任一目前有效的 Super Admin 均可接手續行，並以資料庫鎖定避免兩位管理者同時重複處理同一 item。任務、item、旅程資料寫入與刪除 RPC 必須採一致的鎖定順序，避免死鎖。既有 `expense-attachments` 八天排程維持原表／原流程，不得因擴充而改變其排程與權限。
2. 正常更換／移除所建立的 `itinerary-covers` 刪除意圖設為立即透過 Storage API 處理；旅程整體刪除的 manifest 則必須維持 `prepared`，直到第二次確認才進入 `deleting`。既有通用 `tc_schedule_storage_deletion` RPC 應限制為 `expense-attachments`，避免新的 `itinerary-covers` 項目繼續進入 8 天 SQL queue；`expense-attachments` 的 8 天排程、權限及處理保持不變。
3. 新增受限 RPC：單張圖片更換／移除另提供精確刪除意圖 RPC，要求呼叫者對路徑所屬 trip 具有既有寫入權限、雲端旅程資料已不再引用該 path，且沒有任何現存 trip 引用該 path；若意外發現其他旅程仍引用，視為資料異常，記錄異常並拒絕該次刪除，不建立人工解除引用流程。整趟旅程刪除的第一次確認建立 manifest 前，先檢查目標 trip 存在且不是受保護的 seed trip；受保護旅程不得建立刪除任務或先行刪除圖片。第一次確認再透過受控 RPC 查詢 `storage.objects` metadata，不使用前端 Storage `.list()`；第二次確認啟動前，重新查詢目標 trip 的圖片路徑集合及 `storage.objects` metadata，與 manifest 比對；若在兩次確認間有新增／變動，更新清單並要求使用者重新確認，不得以舊 manifest 開始刪除。通過比對後才將同一任務由 `prepared` 原子轉為 `deleting`；另提供查詢任務／逐項狀態、記錄 Storage API 成功證據及僅供 `prepared` 任務取消的操作。建立、啟動、查詢整體刪除任務及重試均須檢查目前呼叫者為 Super Admin；兩位 Super Admin 均可接手，不要求一定是原發起者。Manifest 清單範圍明確限於 `storage.objects` metadata 可查得、且屬於該 trip scope 的 `itinerary-covers` 物件；metadata 已遺失但底層 binary 仍存在的歷史 orphan 不宣稱可由本流程自動找回。
4. 新增專用 Storage SELECT／DELETE RLS policy／security-definer helper。SELECT policy 使用 `storage.allow_any_operation(ARRAY['storage.object.sign', 'storage.object.delete_many'])`：簽名 URL 維持既有可見範圍，`delete_many` 僅允許有效清理意圖／任務中的精確路徑；不可授權一般 `object.list`／`object.list_v2`。因 `remove()` 同時需要 SELECT 與 DELETE，SELECT policy 必須允許 `delete_many` 操作，DELETE policy 則使用 `storage.allow_only_operation('storage.object.delete_many')`，並分成兩個授權分支：單張圖片意圖由目前對該 trip 有寫入權限的使用者刪除已不再被任何旅程引用的精確 path；整趟旅程任務則僅允許目前有效的 Super Admin 刪除已進入 `deleting` manifest 的 path，允許目標 trip 自己的既有引用，但仍拒絕其他 trip 引用。
5. 新增資料庫端路徑引用防護：對 `public.trips` INSERT／UPDATE（包含 Save RPC 所觸發的更新）檢查新內容中的 `storagePath`；若路徑已有單張圖片 `pending`／`completed` 意圖或整趟旅程 `prepared`／`deleting`／`db_pending`／`completed` manifest，禁止其他 trip 新增引用。目標 trip 在 `prepared` 期間可修改圖片，但第二次確認前須重新核對路徑集合；進入 `deleting` 後，目標 trip 也不得新增 manifest 以外的圖片路徑。另須更新 `itinerary-covers` Storage INSERT policy：`prepared` 期間允許符合既有旅程寫入權限的上傳，並與第二次確認共用同一旅程級交易鎖；若上傳先完成，第二次確認須把新物件納入新 revision 並要求重新確認；若任務先轉為 `deleting`，上傳必須遭拒。進入 `deleting` 或 `db_pending` 後，禁止該目標旅程再上傳新 `itinerary-covers` 物件。manifest 建立、第二次確認、Storage INSERT 及旅程內容寫入需以一致的交易級鎖定策略序列化，避免檢查與寫入競態；目標 trip 在刪除任務中保留的既有引用不受此防護阻擋。
6. 調整 `tc_storage_object_is_referenced`／背景清理範圍：`itinerary-covers` 不再受 application snapshot 舊引用阻擋；既有每日 SQL cron 必須完全跳過 `itinerary-covers` 刪除任務／意圖，避免在受控 Storage API 流程外處理圖片，也不得直接 DELETE `storage.objects` 來宣稱刪除圖片。行程圖片的正常處理與重試一律使用 Storage API；既有 `expense-attachments` 八天排程、權限及清理行為不在本次修改範圍。
7. 新版 migration 必須保留並隔離既有 `storage_deletion_requests` 中歷史 `itinerary-covers` queue rows；cron 停止處理該 bucket 後，不得靜默刪除這些舊紀錄，也不得把缺少建立者／Storage API 成功證據的歷史項目當成已清理。由 Super Admin 查詢並列入人工核對；`expense-attachments` rows 繼續由原八天排程處理。
8. 保留舊刪除意圖的可追蹤性；對沒有發起者／建立時物件存在證據的歷史意圖，提供 Super Admin 可查詢及透過 Storage API 調查／重試的處理方式。API 回報 not found 且沒有物件存在證據時，必須列為狀態未明並另行查核，不可直接刪除 queue row 來假裝圖片已清理。
9. 修改 `tc_delete_trip`，要求呼叫者目前為 Super Admin，且必須存在對應 trip 的 `db_pending` 刪除任務（該狀態僅能在所有 manifest item 均已取得 Storage API 成功刪除證據後，由受控 RPC 原子轉入），所有 manifest item 均已達成核准的終態；維持現有先鎖定 `public.trips` row 的順序，再鎖定任務及 item。若旅程已刪除且 tombstone／任務已完成，重試應回傳既有結果，不得重建或重複刪除。在同一資料庫交易內刪除旅程、建立 tombstone 並將任務標記 `completed`。不可只依前端流程順序，必須由資料庫端阻止繞過圖片清理直接刪除旅程。

### B. 前端圖片生命週期

1. 將目前 `scheduleStorageDeletion` 的單純排程行為拆分：`expense-attachments` 維持原八天 `tc_schedule_storage_deletion`；`itinerary-covers` 改為「建立精確刪除意圖 → 呼叫 Storage API → 記錄成功證據／狀態未明」，不再寫入 8 天 SQL queue。
2. 景點照片與旅程封面共用同一清理服務，避免兩種圖片採用不同刪除規則。
3. 旅程資料保存必須先成功完成雲端 CAS／同步確認，再建立單張圖片刪除意圖並執行 Storage API；不能因本機快取更新或離線保存就刪除雲端舊圖片。
4. **旅程整體刪除維持單一流程及兩段式確認：** 第一次確認後，前端先呼叫受控 RPC，只整理該 trip scope 的 `itinerary-covers` metadata 並建立可追蹤 manifest；此階段不排程支出憑證、不刪除任何圖片或旅程資料。完成後向使用者顯示待處理圖片清單／數量，再進行第二次確認。第二次確認啟動前必須再次核對目標旅程目前的圖片路徑集合與 manifest；若清單有變動，先更新清單並要求使用者重新確認，不得直接刪除舊清單。通過核對後，先以受控 RPC 將同一任務由 `prepared` 原子轉為 `deleting`，此後不可取消。進入 `deleting` 後，直接依 manifest 透過 Storage API 刪除 `itinerary-covers` 行程圖片；此流程不建立、不更新也不等待 `expense-attachments` 刪除排程。所有 manifest item 均取得 Storage API 成功證據後，再由受控 RPC 原子將任務轉為 `db_pending`，最後呼叫 `tc_delete_trip` 刪除旅程及建立 tombstone；若圖片清理或旅程刪除失敗，支出憑證仍維持其原有資料與既有排程狀態；本流程不建立、更新或重試支出憑證排程，也不更改其背景清理機制。若使用者在第二次確認前取消，須取消 `prepared` 任務並解除路徑限制；第二次確認啟動刪除後不可取消，只能續行。若圖片部分刪除後中斷，保留旅程、manifest 與逐項刪除結果；再次執行時沿用原 manifest，略過已有 Storage API 成功證據的項目，繼續處理未完成項目。不得將支出憑證圖片列入立即刪除 manifest，也不得改變其既有八天保留政策及引用檢查。
5. Storage API 刪除失敗時保留待處理意圖，提供即時結果、跨重新載入可查詢的狀態及重試入口；不得只記錄 warning 後繼續顯示成功。只有 Storage API 成功刪除的持久化證據才能用來略過重試；not found／空結果且沒有先前成功證據時列為狀態未明，不可直接視為完成。
6. 新照片上傳成功但旅程資料保存失敗時，不刪除仍被使用中的舊照片；新上傳但未被保存引用的孤兒檔案則透過同一待處理清理機制處理。

### C. 測試與驗收

1. 單元測試：路徑去重、旅程封面與所有日期卡片照片收集、跨日資料、跨旅程引用異常防護及批次分割。
2. 服務測試：上傳成功／失敗、雲端保存成功／失敗、移除、Storage API 成功／失敗、物件已不存在、完成意圖失敗及冪等重試。
3. 本機 Supabase 整合測試：非 Super Admin（包含 Trip Editor）不得建立、啟動、查詢或重試整趟旅程刪除任務；只有目前 Super Admin 可操作。Trip Editor 對自己有寫入權限的旅程，仍可建立單張圖片刪除意圖並刪除已不再被任何旅程引用的舊圖；若意外發現其他 trip 仍引用該路徑，應記錄資料異常、拒絕該次刪除且不得刪除圖片。整趟旅程刪除時，目標 trip 自己引用的 manifest path 在 `deleting` 狀態可刪除；若其他 trip 仍引用同一路徑則 Storage DELETE 必須被拒絕；公開旅程／Super Admin／Trip Editor 原有 `createSignedUrl()` 權限維持；Storage `.remove()` 僅在符合單張刪除意圖或有效 `deleting` manifest 時通過 SELECT／DELETE；一般 `object.list`／`object.list_v2` 仍不可用；prepared 未授權刪除、prepared 取消可解除限制、deleting／completed 不可取消；所有相關旅程寫入入口均不得重新引用已進入刪除中的 path。快照舊引用不阻止行程圖片刪除。
4. 旅程刪除測試：第一次確認由受控 RPC 先拒絕受保護 seed trip，再讀取 `storage.objects` metadata 並建立完整 manifest，不執行 Storage 刪除、不建立或變更支出憑證排程、不刪旅程資料；零張圖片亦須建立可完成的任務。第二次確認必須帶入目前畫面顯示的 `expected_manifest_revision`；若兩次確認間目標旅程圖片路徑集合改變，RPC 僅更新 manifest 並回傳新 revision，不得啟動舊 manifest。模擬更新 manifest 後 RPC 回應遺失，再用舊 revision 重試，必須仍拒絕啟動刪除；只有使用者看到新清單並再次明確確認新 revision 後，才可進入 `deleting`。另測試 `prepared` 期間成功完成的 Storage INSERT 會被納入最新 manifest 並要求重新確認；`deleting`／`db_pending` 期間對目標旅程的 Storage INSERT、`public.trips.content` 新圖片路徑寫入均遭拒絕，並驗證 INSERT 與 manifest 轉態在併發下依同一旅程鎖序列化。第二次確認通過並進入 `deleting` 後，直接按 manifest 使用 Storage API 刪除行程圖片；此流程不建立或更新支出憑證八天排程。圖片刪除失敗／中斷時保留任務與逐項狀態，並沿用原 manifest、僅略過已有 Storage API 成功證據的圖片項目。所有圖片項目均取得成功證據後，由受控 RPC 原子轉入 `db_pending`，再呼叫 `tc_delete_trip`；若清理中斷，重試只處理原 manifest 尚未取得成功證據的圖片項目，不觸碰支出憑證排程。若 RPC 失敗／回應遺失，使用 tombstone／任務狀態恢復判斷並安全重試，且不重複建立新任務。資料庫刪除完成前旅程資料必須保留；DB 刪除確認後才算整體 PASS。
5. 驗收必須有 Storage API 明確刪除成功的回應及對應核對；僅確認 `storage.objects` metadata row 不存在不算 PASS。若 API 回報 not found 且沒有先前成功刪除證據，應列為歷史 orphan／狀態未明，不得列為刪除 PASS。
6. 回歸確認 `expense-attachments` 的保留政策與功能未被本次變更改動；歷史 `itinerary-covers` queue rows 已隔離且未被原 cron 意外處理。

### 2026-12-14 本機人工驗收紀錄

本次續行修正：整趟旅程刪除工作若因 Storage API 權限／網路錯誤而把 manifest item 記為 `unknown`，不得永久禁止續行。再次執行時，對相同 manifest path 重新呼叫 Storage API `remove`；只有回應明確包含該 object name 才可呼叫 success RPC。Storage 回應未包含該 path 時維持 `unknown`，絕不以「查不到物件」或空結果推定刪除成功。本次修正只影響前端重試流程，尚未驗證現場已能以 Super Admin UI 完整執行。

### 2026-12-14 景點卡片照片即時清理修正

- **範圍：** 僅修正 `saveItineraryTripDetail`（ItineraryPage 景點卡片更換／移除照片的保存路徑）；不變更旅程封面流程、整趟旅程刪除流程、Storage RLS／RPC、Commons 快取或 `expense-attachments`。
- **根因：** 卡片照片寫入經 `App.tsx` 的 `onSaveTripDetail` 路由至 `saveItineraryTripDetail`。該函式的雲端確認成功分支原先直接回傳，未呼叫 `scheduleItineraryCoverDeletion`；清理呼叫只存在 Trip Editor／其他資料保存路徑，因此舊照片未建立單張清理意圖。
- **修正：** 在 `already-synced`（雲端讀回已含目標資料）及 CAS 保存／讀回確認成功兩條路徑中，使用保存前的本機 Trip 快照與雲端確認後的最終 Trip 資料計算未使用路徑，再呼叫既有清理服務。比較時保留 Trip 封面路徑，避免只保存每日卡片時誤把封面列為待刪除。
- **安全界線：** 離線／本機 Pending、雲端 CAS 未確認、衝突或保存失敗均不觸發舊圖清理。清理服務錯誤不回滾已確認的旅程資料保存，保留原有待清理意圖／重試機制並寫入警告。
- **回歸測試：** 擴充 `scripts/test-trip-cover-lifecycle.mjs`，先確認未修正程式因缺少清理呼叫而 FAIL；修正後測試 PASS，檢查兩條雲端確認成功路徑、保存前後路徑差異及離線路徑先返回。
- **驗證：** 專案 Node.js 22.23.2／npm 10.9.8；`npm run lint` PASS；完整 `npm run build` PASS（含全部 build-chain 驗證、TypeScript、production bundle、postbuild browser-security 及 weather bundle）；`git diff --check` PASS。
- **未驗證／限制：** 尚未以 UI 再次更換／移除景點照片並核對 Storage object count、cleanup intent 與 Storage API remove 成功證據；因此這次為程式路徑修正及自動化驗證 PASS，端到端人工驗收仍待執行。未手動刪除 Storage 物件、未執行 migration、未寫入正式 DB、未部署、未 commit／push。

| 測試項目 | 操作／查核 | 結果 | 證據與處置 |
|---|---|---|---|
| 景點照片新增後更換（天母棒球場） | 使用者依序新增景點照片、再更換景點照片。核對本機旅程 `天氣`（`trip-2f0603c0-cf98-4fa5-b21a-f405467400d2`）第 4 天卡片 `天母棒球場`（`5a146679-dbdc-42bb-84e7-be790f91f22d`）的旅程 JSON 與 `itinerary-covers` Storage 物件。 | **FAIL／待集中處理** | 旅程 JSON 僅引用新物件 `.../a6570a3f-0935-4bad-81b4-dcc4bf6e94f2.webp`（Storage 建立時間 `2026-12-14 01:45:47.782773+00`）；同一卡片 Storage prefix 下仍有舊物件 `.../a9c1b493-bb91-4aca-8502-dc4cd9329153.webp`（建立時間 `2026-12-14 01:45:11.694066+00`），且該舊路徑未被旅程 JSON 引用。查無該旅程對應的 `itinerary_image_cleanup_intents` 紀錄。兩個 Storage 物件均保留，未執行刪除；待全部人工驗收完成後，與其他問題一併追查及處理。 |
| 景點照片移除（天母棒球場） | 使用者移除同一卡片照片後，核對本機旅程 JSON 與相同 Storage prefix 下的物件，並查詢該旅程的單張圖片刪除意圖。 | **FAIL／待集中處理** | 卡片 JSON 已不含 `coverPhoto`／照片 `storagePath`；但 Storage 仍保留上述兩個物件：舊照片 `.../a9c1b493-bb91-4aca-8502-dc4cd9329153.webp`（object id `f4904dd5-3c7f-4c92-9127-d9a0560f7253`）及更換後照片 `.../a6570a3f-0935-4bad-81b4-dcc4bf6e94f2.webp`（object id `f488d7a1-99f6-4a06-85b3-9a6720b4149e`）；兩者均未被該旅程 JSON 引用。`private.itinerary_image_cleanup_intents` 查得 0 筆。表示照片路徑雖已從卡片資料移除，Storage 物件仍未刪除，且未建立單張清理意圖。未手動刪除任何物件；依使用者指示，待全部人工驗收完成後與其他缺失一併處理。 |
| 旅程封面移除後刪除整趟旅程（TEST-旅程） | 2026-12-14 使用者執行旅程刪除時，截圖顯示「旅程圖片清理尚未完成」共 1 張、已完成 0 張，錯誤為 `permission denied for function tc_itinerary_image_path_is_referenced`。以本機 Super Admin UI 重試單張照片清理，重現 Storage API DELETE 階段相同錯誤；查詢 Storage policy 確認 `itinerary_covers_delete_adr007` 會由 `authenticated` 角色呼叫 `private.tc_itinerary_image_path_is_referenced` 與 `private.tc_storage_object_trip_id`。 | **根因已確認；本機 Storage API 清理路徑 PASS** | 兩個 private helper 原先均未授予 `authenticated` EXECUTE，Storage RLS policy 因而拒絕 DELETE；這才是畫面權限錯誤的直接原因。`tc_prepare`／`tc_confirm` 在 authenticated Super Admin SECURITY DEFINER 路徑本身可正常執行。已新增 migration `20261214130000_adr007_storage_rls_helper_execute.sql` 及 `20261214131500_adr007_storage_trip_scope_rls_execute.sql`，僅授予 authenticated 執行兩個 private helper，仍拒絕 anon／service_role；private schema 未加入 PostgREST exposed schemas。修正後由 UI「重試清理舊照片」成功走完 Storage API remove 與 success RPC。 |
| `test photos` 封面照片移除 | 2026-12-14 本機 DB 唯讀查核確認旅程 `trip-58b1d327-58d3-47e7-8709-1a08826d2003` 的 `content.tripCoverPhoto.storagePath` 已清空；對應封面兩個清理 intent 均為 `completed`，各自 Storage object count 為 0。 | **PASS／封面已清理** | intents：`c43d1f76-a7ff-4502-ae43-68ec5af44b4b`（原封面）與 `088bb9b8-1823-45cd-9236-35816d188542`（本輪新增後移除封面），兩者物件均已不存在。 |
| `test photos` 景點照片新增後更換 | 查核同一旅程 `daysData[1]` 景點「陽明山」的 JSON `coverPhoto.storagePath`，並與該 Trip Storage scope 中所有 `itinerary-covers` object 比較。 | **FAIL／Storage 留有 1 張未引用舊照片** | Storage 共有 2 個景點照片物件：`cb5ccf1d-06cd-4574-b254-894dd1d6d37a.webp`（reference_count=0，無 cleanup intent）及 `c91561e0-51c9-48b6-8787-d2a7d820a6fc.webp`（reference_count=1，為目前 JSON 引用）。目前使用中的照片只有 1 張，但 Storage 總數為 2 張，未符合「更換後舊照片立即清理」；未手動刪除該孤兒物件。 |
| `test photos` Storage 最終盤點 | 2026-12-14 以本機 Supabase PostgreSQL 直接唯讀查詢 `storage.objects`、`public.trips`、`private.itinerary_image_cleanup_intents`。 | **FAIL／非全部維持 1 張** | 此 Trip scope 目前 Storage 共 2 張（皆為景點相片 prefix）；封面 Storage 為 0 張，封面欄位為空。已完成清理 intents 2 筆，未完成 intent 0 筆；另有 1 個 Storage object 未被旅程 JSON 引用且無清理意圖。 |
| TEST-1 整趟旅程刪除 | 查核 Trip row、tombstone、deletion task/items 及該 Trip Storage scope object count。 | **PASS／刪除完整** | Trip `trip-b72d3105-9a64-40fb-bcce-4805b99201f3` 的 `public.trips` row count=0；tombstone 存在，deletion revision `3260`；任務 `03af6e1c-d1db-4501-940c-c55e3b3ebc8f9` 狀態 `completed`，item `succeeded`；該 Trip Storage scope object count=0。旅程已完整刪除。 |
| ADR-007 本機修正驗證狀態 | 2026-12-14 本機 Supabase loopback 已套用四筆向前 migration：`20261214120000`（旅程刪除 RPC）、`20261214123000`（單張照片清理 RPC）、`20261214130000`（Storage RLS 引用檢查 helper 權限）、`20261214131500`（Storage RLS 路徑解析 helper 權限）；linked remote 欄位空白，未部署。 | **PASS／本機 schema、Storage RLS 與清理端到端驗收通過** | `npx supabase db test supabase/tests/adr007_image_cleanup_regression.sql`：13/13 PASS；`npm run test:trip-cover-lifecycle` PASS；`npm run lint` PASS；完整 `npm run build`（含整套 verify/test 與 TypeScript）PASS；`git diff --check` PASS。authenticated Super Admin prepare＋confirm transaction 測試 PASS。UI「重試清理舊照片」實際執行 `test photos` 的 Storage API remove 與 success RPC 後，intent `c43d1f76-a7ff-4502-ae43-68ec5af44b4b` 為 `completed`，指定 Storage object count 為 `0`。未刪除旅程本身；未寫入正式 Supabase，未 commit／push。 |
| 一般 USER 公開旅程封面 Signed URL | 2026-12-14 本機 loopback；臨時 fixture `tmp-public-cover-test-20261214` 已建立，含一張有效 540×1170 WebP 封面；目前 `is_public=false`。 | **BLOCKED／需 Super Admin 發布及有效一般 USER Session** | `private.tc_guard_trip_visibility_and_email_map()` 明確限制只有 `super_admin` 能將旅程設為公開，未繞過此保護。以 anon 呼叫 Signed URL 回 HTTP 400 `permission denied for table itinerary_image_cleanup_intents`；`anon` 無該 private table 的 SELECT 權限，`authenticated` 有 SELECT 權限，因此此結果不能代替一般 USER 測試。`test-1@example.invalid` 本輪未取得有效 Auth 成功回應。下一步需先由本機 Super Admin UI 將臨時旅程公開，再由一般 USER 重新登入，完成 Signed URL 簽發及圖片 GET 驗證；完成後刪除臨時旅程與 Storage object。未修改程式、RLS 或正式環境。 |
7. 驗證 `tc_delete_trip` 只有在對應任務為 `db_pending` 且 manifest 所有項目均已解決時才可執行；任務完成狀態與 tombstone 必須在同一資料庫交易提交，且旅程刪除後任務紀錄仍存在。直接呼叫 `tc_delete_trip` 不得繞過圖片清理前置條件。
8. 不連線或寫入正式 Supabase；migration 套用至正式環境、正式資料清理、部署、Git commit／push 均需另行授權。

## 5. 預期修改位置

以下依目前程式呼叫鏈定位，實作前仍須讀取最新檔案及核對工作樹：

- `src/services/deferredStorageDeletionService.ts`
- `src/services/itineraryCoverPhotoService.ts`
- `src/services/tripCloudService.ts`
- `src/hooks/useTripWorkspace.ts`
- `src/services/tripRepository.ts`（包含旅程刪除狀態及失敗提示）
- `src/components/TripEditorModal.tsx`、`src/App.tsx`（兩段確認、prepared 取消、既有任務續行及失敗狀態呈現）
- `supabase/migrations/` 新增 migration，並更新既有 `tc_delete_trip` 定義、`trips` content 寫入 trigger 及 V3.9.7 cleanup cron
- 對應的既有回歸腳本或新增最小必要測試

## 6. 非目標與後續注意

- 不改變支出憑證 `expense-attachments` 的保存與刪除政策。
- 不改變旅程資料快照本身、快照排程、旅程資料復原流程或其他資料表的保留規則。
- 不承諾舊快照可以復原已刪除的 `itinerary-covers` 圖片。
- 本次修正不會自動找回或清除過去可能因直接 SQL 刪除 `storage.objects` metadata 而留下的歷史 orphaned binary。若需盤點／清理這類歷史物件，必須另行使用 Supabase 支援的 Storage／S3 方式調查，並在確認清單及取得正式環境操作授權後執行。

## 7. 實作退出條件

- 景點照片與旅程封面更換／移除均在雲端資料保存成功後立即呼叫 Storage API，且確認舊物件不存在。
- 刪除整趟旅程時，第一次確認建立 `prepared` manifest；第二次確認必須使用目前畫面顯示的 manifest revision，通過後轉為 `deleting`，直接透過 Storage API 刪除行程圖片，不建立或更新支出憑證排程；全部項目取得成功證據後轉為 `db_pending`，再呼叫 `tc_delete_trip`。若圖片未全部完成，旅程資料仍保留且任務可續行；若 manifest 更新回應遺失，舊 revision 重試不得啟動刪除；若資料庫刪除回應遺失，可由 tombstone／任務狀態安全判斷及重試。進入 `deleting` 後禁止該旅程新增圖片上傳及新路徑引用。
- 刪除權限、待處理狀態、重試及冪等性測試全部通過。
- application snapshot 不再阻止已淘汰的 `itinerary-covers` 清理，且旅程資料快照功能仍正常。
- `expense-attachments` 不受影響。
- 相關自動化測試、TypeScript、lint、build 及 `git diff --check` 通過。
- 完成上述項目後，才可將本 ADR 的實作狀態標示完成；正式 migration／部署／Git 發布仍依各自授權邊界執行。

## 8. 2026-12-15 正式環境權限分級／Migration 部署前核對（唯讀）

- **比對範圍：** linked production Supabase（project ref `omnnmpcbcicpltkkobae`）與本機 loopback；使用唯讀 SQL、migration list 與本機 REST schema probe。未執行正式寫入、migration deploy、資料修復或 Storage 刪除。
- **四級角色結果：PASS。** `guest`、`user`、`trip_editor`、`super_admin` 的 `admin_users`／`trips` ACL 與 RLS policies 在 production/local 一致；`tc_is_super_admin`、`tc_is_trip_editor`、`tc_can_write_shared_trip`、`tc_other_info_role` 定義一致；`admin_users` 唯一索引及主鍵一致。公開旅程讀取仍限 `is_public`，Trip Editor 仍依指派 Trip 判斷，寫入仍受 `tc_can_write_shared_trip` 限制。
- **system_developer 隔離：PASS（核心能力）。** production/local 均有 `private.system_developers` 與 `private.user_usage_summaries`，兩表 RLS 啟用，anon/authenticated 無直接 SELECT；private core functions 僅 authenticated EXECUTE。system_developer 仍是附加 capability，不是第五種 app role。
- **ADR-007 Storage 權限：PASS（exposure boundary 已確認）。** 本機 cleanup intent/task/item tables 未啟用 RLS，但 `private` 未列入本機 `supabase/config.toml` 的 PostgREST exposed schemas；本機以 anon REST 請求 `private` schema 回 HTTP 406。使用者提供的正式 Supabase Dashboard「Integrations → Data API → Settings」截圖顯示 `2 of 3 schemas exposed`，勾選項為 `graphql_public`、`public`，`private` 未勾選；因此正式 Data API 不暴露 private cleanup metadata。新增的 anon SELECT 權限是 Storage RLS policy 讀取 cleanup 關聯所需的 SQL ACL，僅 SELECT，沒有 INSERT／UPDATE／DELETE；Storage itinerary cover INSERT／DELETE policy 仍限 authenticated，delete_many 仍受 intent/task 狀態與角色 helper 約束。截圖亦顯示「Automatically expose new tables」為 ON；此設定不會把未加入 Exposed schemas 的 `private` schema 自動變成 exposed schema，但未來若調整 exposed schemas，仍須重新核對其 table grants。
- **尚存 ACL 差異：** production 的三個 public system-developer wrappers（`tc_is_system_developer()`、`tc_record_usage_session()`、`tc_get_usage_summary()`；正式 DB 查得三者 identity arguments 均為空）均有 `service_role EXECUTE`；本機只有 authenticated EXECUTE。三個 private core functions 均拒絕 service_role EXECUTE，因此目前 wrapper grant 不構成實際 capability bypass，但不符合 migration 註解所述的 authenticated-only wrapper contract；現有 7 筆 pending migrations 未明確 revoke service_role，套用後不會自動清除此遠端 ACL。若要達到 ACL parity，需另有 migration 明確 revoke 這三個 wrapper 的 service_role EXECUTE；本次僅確認差異，未新增 migration。
- **Migration 狀態（2026-12-15 本次修正前快照）：** production 最新 `20261127120000`；當時本機最新 `20261215113000`；原列 7 筆本機 migration 尚未部署：`20261213090000`、`20261213213000`、`20261214120000`、`20261214123000`、`20261214130000`、`20261214131500`、`20261215113000`。後續 migration 與現況以本節日期較新的追加紀錄為準。
- **結論／退出條件（當時核對）：** 四級 app role 核心授權邏輯未發現擴權，正式 Data API 未暴露 `private`；三個 public system-developer wrapper 的 `service_role EXECUTE` 與本機 ACL 不同，但 private core functions 仍拒絕 service_role，未構成實際 capability bypass。此差異後續經釐清函式實際用途後，最終決策為維持正式環境原有設計，不新增 REVOKE Migration；正式部署時保留原有三項 grant。
- **Git／安全狀態：** 2026-12-15 後續整理第七筆更新，僅修改 `20261215113000_adr007_public_signed_url_anon_rls.sql`：移除重複的 `private` schema USAGE 授權，以及 `private.tc_is_trip_editor(text)`、`public.tc_is_trip_editor(text)` 兩項 anon EXECUTE 授權；保留三張 cleanup metadata tables 的 anon SELECT，沒有新增或撤銷正式環境既有 ACL。另更新 `supabase/tests/adr007_image_cleanup_regression.sql`，新增檢查 anon 保留必要 SELECT、且不具有兩個 helper EXECUTE 的回歸測試。使用本機測試資料庫驗證 anon 權限邊界，完整 SQL regression 最終 18/18 PASS；`npm run test:trip-cover-lifecycle` PASS。
- **2026-12-15 Dashboard 證據補充：** 使用者提供的 Data API Settings 截圖顯示 exposed schemas 僅勾選 `graphql_public` 與 `public`（2 of 3），`private` 未勾選；此為正式平台設定的直接畫面證據，優先於先前無法透過 Management API 取得設定的狀態。`Automatically expose new tables` 為 ON，但 private schema 仍未列入 exposed schemas。正式 DB 唯讀 SQL 對 `pg_db_role_setting`／`current_setting('pgrst.db_schemas', true)` 的查詢結果為 NULL，僅記為輔助證據，不用來推論平台 exposed schema 設定。本輪沒有呼叫 PATCH／設定修改 API，未變更正式環境。



## 9. 2026-12-15 匿名公開旅程／封面可見性修正

- **問題與根因：** 未登入 anon 與 authenticated 共用 `trips_select_policy` 及 `itinerary_covers_select_adr007`。兩條 policy 在 `is_public`／`trip.is_public` 判斷之外，仍引用 `tc_is_super_admin`、`tc_is_trip_editor`；當 anon 沒有 helper EXECUTE 權限時，即使目標旅程公開，RLS 仍可能評估受限 helper，回報 `permission denied for function tc_is_trip_editor`。根因不是圖片缺失或 Signed URL 前端 renderer。
- **修正：** 新增 `20261215190000_adr007_split_anonymous_public_read_policies.sql`。`public.trips` 拆成 anon 專用 `trips_select_public_anon`（只允許 `is_public`）與 authenticated 原權限 `trips_select_policy`；Storage 拆成 anon 專用 `itinerary_covers_select_anon_public`（只允許公開旅程的 `storage.object.sign`）及 authenticated 原 `itinerary_covers_select_adr007`。authenticated 管理者／旅程編輯者權限與原 `delete_many` 的 pending／unknown、Super Admin 判斷均保留；未授予 anon 任何管理者／編輯者 helper EXECUTE。
- **RED／GREEN：** 先新增 4 項 policy regression，舊 schema 下新增的 4 項全部 FAIL；套用修正後 `npx supabase db test supabase/tests/adr007_image_cleanup_regression.sql` 18/18 PASS。
- **本機實際驗證：** loopback migration 已套用。以資料庫 anon role 查詢可讀 3 筆公開旅程、0 筆私人旅程；本機 PostgREST anon GET 成功回傳公開 TEST fixture 1 筆；公開 TEST fixture 的封面 object 在 `storage.object.sign` 情境可見 1 筆，且 anon 的 `public.tc_is_trip_editor(text)` EXECUTE 仍為 false。以 anon publishable key 呼叫本機 Storage Signed URL API 成功，圖片 GET 回 HTTP 200、`image/webp`、107204 bytes。另在 transaction 內暫時將 TEST fixture 改為 private（停用 trigger 僅限該交易），anon 查詢該旅程及簽名封面均為 0；交易已 rollback，原 fixture 公開狀態未變。
- **驗證：** `npm run lint` PASS；完整 `npm run build` PASS（含 build-chain、TypeScript、PWA、browser-security 及 weather bundle checks）；SQL regression 18/18 PASS。Migration list 已確認新 migration 套用於本機 loopback。
- **未登入 UI 驗收（2026-12-15）：PASS。** 使用獨立 `http://localhost:5173/Travel-Companion/` 瀏覽器來源，確認沒有 Auth Session；旅程選單可見 `TEMP 公開封面權限測試`。選取後封面介紹頁正常呈現旅程名稱與日期；瀏覽器 Resource Timing 確認實際呼叫本機 Storage `object/sign/itinerary-covers/...` Signed URL，封面 `<img>` `complete=true`、原始尺寸 `540×1170`，無圖片載入錯誤。此為未登入 UI 與實際 Signed URL／圖片載入證據，不只依賴 SQL／API 測試。
- **尚未完成／安全界線：** 一般 USER 與旅程參與者登入後的 UI 回歸尚未驗收；目前可用的登入瀏覽器 Session 是 Super Admin，未重設既有帳號密碼、未新增測試帳號，也未偽造登入 Session。正式 Supabase 尚未部署、正式 DB 未修改。相關程式、8 筆 migration、SQL regression 與 ADR 已於 2026-12-15 提交並推送至 `develop`（`2df6252`、`a54649d`）。此處描述的是正式部署前狀態；最終 ACL 決策及實際部署結果見 §10。

## 10. 2026-12-15 最終決策與正式部署結果

- **ACL 最終決策：** 經逐一說明三個 public system-developer wrapper 的實際用途及 private core function 的限制後，決定維持正式環境原有設計；保留 `tc_is_system_developer()`、`tc_record_usage_session()`、`tc_get_usage_summary()` 的 `service_role EXECUTE`，不新增 REVOKE Migration。此決策不是以追求 local／production ACL parity 為目標，而是保留既有正式功能入口；private core functions 仍拒絕 `service_role EXECUTE`。
- **正式部署前備份：** 曾建立 private schema data dump（3,785,627 bytes）及 private／public／storage schema dump（292,380 bytes）。兩份本機 SQL 備份已依 2026-12-22 使用者核准清理，未納入 Git；本次部署未進行還原演練。
- **Migration 部署：** 2026-12-15 依序成功套用八筆 migration：`20261213090000`、`20261213213000`、`20261214120000`、`20261214123000`、`20261214130000`、`20261214131500`、`20261215113000`、`20261215190000`。部署後 `supabase migration list --linked` 確認 local／remote 八筆版本全數一致。
- **正式 ACL readback：** 唯讀 SQL 再次確認三個 wrapper 的 `service_role EXECUTE=true`、`authenticated EXECUTE=true`，與最終決策一致。
- **驗證界線：** 本機 SQL regression 18/18 PASS、旅程封面生命週期 regression、全專案 lint 與 production build PASS。2026-12-17 使用者回報旅程封面預覽、景點卡片圖片預覽框尺寸、自行上傳照片顯示三項手機實機驗收 PASS；不同真實登入角色的上傳／更換／移除權限端到端仍待補。

## 11. 2026-12-17 BUG041／BUG042／BUG043 手機實機驗收與 TEST 圖片生命週期

- **BUG041／BUG042／BUG043 手機實機驗收（2026-12-17）：PASS。** 使用者回報旅程封面預覽、景點卡片圖片預覽框尺寸及自行上傳照片顯示均已通過實際手機驗證。此為使用者回報的功能驗收事實；不補造裝置型號、OS 版本、步驟或截圖。BUG 編號與個別修正摘要另記於 `docs/03_Bug修正紀錄.md`。
- **本輪環境：** 僅使用本機 loopback Supabase（`127.0.0.1:54321`／PostgreSQL `127.0.0.1:54322`）；Docker DB、Storage、REST、Auth 均為 running／healthy。未連線或寫入正式 Supabase。
- **測試旅程：** `TEST`，Trip ID `trip-171d45d1-5a41-4144-8272-ce4852f44756`，建立時間 `2026-12-17 08:58:39 UTC`。旅程及景點卡片仍存在；景點卡片 ID `e3445998-e82c-44b1-b152-f8f7986278b7`，地點 `台北市`，Place ID 已保存。執行照片刪除後，卡片 JSON 不含 `coverPhoto`／Storage path。
- **步驟 1–3：** TEST 旅程建立、封面新增、景點卡片建立及 Commons 照片選取依使用者回報完成。依 `ItineraryItem.coverPhoto` 型別契約，Commons 選圖與自行上傳照片均保存至專案 Storage，兩者都應納入 `itinerary-covers` 路徑追蹤。
- **步驟 4–5 景點照片路徑核對：** 該卡片 Storage prefix 下曾建立的兩個物件路徑均有對應清理意圖，狀態皆為 `completed`，且 PostgreSQL `storage.objects` 與 Storage API list 均查不到物件：
  - `s_747269702d31373164343564312d356134312d343134342d383237322d636534383532663434373536/s_65333434353939382d653832632d343462312d623135322d663866373938363237386237/93d4d840-e29b-4c38-86f1-632e9d73e3eb.webp`；intent `f4b6e90e-c01a-4f9e-887a-b7803f1349d7`。
  - `s_747269702d31373164343564312d356134312d343134342d383237322d636534383532663434373536/s_65333434353939382d653832632d343462312d623135322d663866373938363237386237/9f28649e-84be-40e2-9698-456f772749ae.webp`；intent `06f46e07-5f38-43b1-8d95-7a37ea6aa771`。
- **步驟 2／6 封面路徑核對：** 原封面路徑 `s_747269702d31373164343564312d356134312d343134342d383237322d636534383532663434373536/s_747269702d636f766572/8e2d1b02-d8c3-4707-b024-70e40e3a4fbe.webp` 的 intent `f1478823-c2b8-410f-8ffa-70ddabe67e68` 為 `completed`，Storage object 已不存在。替換後新封面路徑 `s_747269702d31373164343564312d356134312d343134342d383237322d636534383532663434373536/s_747269702d636f766572/c93022d9-b255-4114-b5b6-5bddeee3510a.webp` 仍被 TEST 旅程 `content.tripCoverPhoto.storagePath` 引用；Storage API list 查得 1 個物件，大小 107,204 bytes，圖片 metadata 為 540×1170 WebP。
- **本輪 TEST 結果：PASS（無未清理殘留）。** TEST trip scope 目前只有 1 個 Storage object，且為旅程目前使用中的封面；景點卡片 scope 為 0 個 Storage object；該 Trip 的 3 筆清理 intent 全部 `completed`，沒有 pending／failed intent。步驟 4–5 的舊景點照片與步驟 6 替換前封面均已從 Storage API list 消失。
- **另外發現的歷史殘留（非本輪 TEST）：** 本機 bucket 仍有兩個 2026-12-14 建立的舊物件，屬於仍存在的 Trip `trip-2f0603c0-cf98-4fa5-b21a-f405467400d2`（旅程標題「天氣」）；兩者目前均無任何 Trip JSON 引用、無 cleanup intent，且 Storage API list 仍查得到：
  - `s_747269702d32663036303363302d636639382d346661352d623231612d663430353436373430306432/s_35613134363637392d646264632d343262622d383465372d626537393066393166323264/a9c1b493-bb91-4aca-8502-dc4cd9329153.webp`（object id `f4904dd5-3c7f-4c92-9127-d9a0560f7253`，48,298 bytes）。
  - `s_747269702d32663036303363302d636639382d346661352d623231612d663430353436373430306432/s_35613134363637392d646264632d343262622d383465372d626537393066393166323264/a6570a3f-0935-4bad-81b4-dcc4bf6e94f2.webp`（object id `f488d7a1-99f6-4a06-85b3-9a6720b4149e`，99,736 bytes）。
- **處置（2026-12-17）：** 使用本機 Supabase Storage 官方 REST remove endpoint，針對上述兩個完整 object path 一次性刪除；Storage API 回傳兩筆被刪除物件及對應 object ID。隨後對兩個 prefix 分別重新呼叫 Storage API list，均回傳 `remaining=0`；另以本機 PostgreSQL 唯讀查詢 `storage.objects`，兩個指定 object ID 均為 0 rows、指定路徑總數為 0。**兩張歷史孤兒照片已確認清除。** 未刪除其他 Storage 物件。
- **安全界線：** 僅刪除上述兩個本機 Storage objects；未刪除旅程、未改寫旅程 JSON／cleanup intent、未操作正式 Supabase、未執行 migration、未部署、未 commit／push。此盤點依 Storage metadata／API list；無 metadata 的歷史 orphaned binary 不在本次可見清單內。

## 12. 2026-12-17 正式 Supabase DB／Storage 唯讀盤點

- **環境識別：** 正式 Supabase project ref `omnnmpcbcicpltkkobae`，Project `Travel-Companion`，region `ap-northeast-1`，狀態 `ACTIVE_HEALTHY`。盤點時間：2026-12-17 22:35–22:42（台灣時間）。Home 主機 Supabase CLI `2.117.0`；以 `supabase db query --linked` 執行 SELECT，並以 `supabase storage ls --experimental --linked --recursive` 核對 Storage API 清單。
- **查核來源與範圍：** `public.trips.content.tripCoverPhoto.storagePath`、`public.trips.content.daysData.*.coverPhoto.storagePath`、`public.expenses.attachment_bucket／attachment_path`，以及 `storage.buckets`／`storage.objects`、private cleanup intent／deletion task／legacy deletion request。Storage API list 與 DB metadata object 數量一致。僅讀取 metadata／path／size／時間戳，未下載或改寫圖片 binary。
- **正式資料概況：** `public.trips` 4 rows；`public.expenses` 48 rows。現行旅程圖片路徑共 31 個唯一路徑，全部找到對應 Storage object；現行支出附件路徑 7 個，全部找到對應 Storage object。現行旅程資料的 `tripCoverPhoto.storagePath` 均為 NULL；目前 `itinerary-covers` 的有效引用均來自行程卡片 `daysData.*.coverPhoto.storagePath`。
- **Bucket 對帳：**

| Bucket | Storage API／DB 有效物件 | 有效 DB 引用物件 | 未被現行資料引用 | DB 有引用但物件不存在 |
|---|---:|---:|---:|---:|
| `itinerary-covers` | 39 | 31 | **8** | 0 |
| `expense-attachments` | 9 | 7 | **2** | 0 |
| **合計** | **48** | **38** | **10** | **0** |

- **未引用的正式 Storage objects（均仍存在；未刪除）：**

| Bucket | Trip ID | Object path | Object ID | Bytes |
|---|---|---|---|---:|
| `itinerary-covers` | `group-tour-2026-10` | `s_67726f75702d746f75722d323032362d3130/s_37663138346434652d363863342d346162392d623539342d396663656362373265333561/a1872352-5b0d-4433-9479-3f0a96d0b4b9.webp` | `2b5d832f-7f4f-4352-8f6c-56a1679ee6a8` | 42,790 |
| `itinerary-covers` | `group-tour-2026-10` | `s_67726f75702d746f75722d323032362d3130/s_33363332633733612d633265612d343363312d613436382d613961623138643062653266/9dab4c6a-56d6-42d0-9c1f-96f5f854528d.webp` | `bdce421d-2884-4e61-9300-7c7bc5773971` | 77,200 |
| `itinerary-covers` | `group-tour-2026-10` | `s_67726f75702d746f75722d323032362d3130/s_64613534303336362d393664392d343962642d396237612d386236326362366235316663/fd788063-d8fb-49e0-891f-874f620d6313.webp` | `2b03e313-6315-4af1-9a71-075d6b1c50c0` | 51,658 |
| `itinerary-covers` | `group-tour-2026-10` | `s_67726f75702d746f75722d323032362d3130/s_37666266636434622d626635342d343133622d623431372d306665353633623439353537/bb4dc6a6-e3a0-473d-aa5f-ab5be2203203.webp` | `e38d9e6f-9441-488d-8023-239689ee050e` | 69,000 |
| `itinerary-covers` | `group-tour-2026-10` | `s_67726f75702d746f75722d323032362d3130/s_63643933366230662d393331392d346264652d383132662d306566386435366138623838/257aae28-539a-47c9-a47a-05312fc22eaa.webp` | `2be72a5e-1cc3-4ae2-a078-54a0c5ba81e3` | 69,000 |
| `itinerary-covers` | `trip-67436126-dcd3-40c5-b8db-29dbbf4ee9e9` | `s_747269702d36373433363132362d646364332d343063352d623864622d323964626266346565396539/s_63616631636164612d326266612d346536622d393163382d323036353234616262356264/e88e7fce-816e-4a6f-b116-1f9c23011760.webp` | `772c46b7-3065-4c26-97bd-dd6b03ad6d8b` | 70,576 |
| `itinerary-covers` | `trip-67436126-dcd3-40c5-b8db-29dbbf4ee9e9` | `s_747269702d36373433363132362d646364332d343063352d623864622d323964626266346565396539/s_33653333333264632d393265642d343537662d383733372d623663363033326434626266/2d764c20-d47c-4a16-b16a-2a2d572ddab5.webp` | `2d2a9e0d-96a3-4ac5-8cc5-f345ea827016` | 25,078 |
| `itinerary-covers` | `trip-67436126-dcd3-40c5-b8db-29dbbf4ee9e9` | `s_747269702d36373433363132362d646364332d343063352d623864622d323964626266346565396539/s_62303361336338332d306462642d343761352d386366372d306462636261333635313532/4b07f93f-0163-4b7f-954e-25db7e78e330.webp` | `79c54740-d209-4ff3-9ea9-a1e736287802` | 34,856 |
| `expense-attachments` | `group-tour-2026-10` | `s_67726f75702d746f75722d323032362d3130/s_333133/2026-10-06T01-31-06-982Z-image.jpg` | `9ce67a4e-73b0-45ac-9047-5452673b34de` | 599,243 |
| `expense-attachments` | `group-tour-2026-10` | `s_67726f75702d746f75722d323032362d3130/s_333332/2026-10-07T15-46-10-728Z-LiveDoc.jpg` | `d97ff3ad-733d-44e8-9c36-e46c3769f517` | 448,966 |

- **殘留分類：** 8 筆 `itinerary-covers`（合計 440,158 bytes）中，5 筆位於仍存在的 `group-tour-2026-10`，3 筆位於仍存在的四國旅程 `trip-67436126-dcd3-40c5-b8db-29dbbf4ee9e9`；這些 path 均不在目前資料庫旅程 JSON 引用中，且未出現在 `public/trips` 靜態 JSON 的對應 UUID 引用。另 2 筆 `expense-attachments`（合計 1,048,209 bytes）位於仍存在的 `group-tour-2026-10`，目前沒有任何 `public.expenses` row 引用。10 筆總計 1,488,367 bytes。
- **清理追蹤狀態：** 6 筆 `itinerary_image_cleanup_intents` 均為 `completed`；4 筆 `trip_itinerary_image_deletion_tasks` 均為 `completed`，5 筆 deletion items 均為 `succeeded`；`storage_deletion_requests` 為 0 rows，legacy queue history 為 0 rows。上述 10 筆未引用 objects 均沒有對應 cleanup intent／deletion item／storage deletion request。
- **已刪除旅程交叉核對：** 4 個已完成刪除任務對應的 trip IDs 均已不存在於 `public.trips`；其 `itinerary-covers` 與 `expense-attachments` prefix 下有效 Storage objects 均為 0。即本次未發現已刪除旅程仍殘留的 Storage objects；目前 10 筆未引用物件均屬於仍存在的旅程 ID。
- **處置：** 本次只讀盤點，未刪除任何 DB row 或 Storage object、未修改旅程 JSON／cleanup intent、未執行 migration、未部署、未 commit／push。10 筆物件列為待處置，須另取得明確刪除授權後才能清理。

### 12.2 2026-12-31 ADR-007 清理狀態查詢服務層封裝審查（唯讀審查）

### 作業清單與逐項狀態

本次授權僅包含程式審查及更新本審查紀錄；不包含任何程式／測試／Migration／資料庫實作、Build 修正、Git commit／push 或正式環境操作。每項完成後才進入下一項。

| # | 審查作業 | 狀態 | 結果摘要 |
|---:|---|---|---|
| 1 | 確認工作樹、分支與審查範圍 | **DONE** | `develop...origin/develop`；工作樹有多筆既存修改及 untracked 檔案，已保留不動。目標聚焦 `TripEditorModal.tsx` 初始化／重試後狀態查詢改由服務層封裝。 |
| 2 | 核對 ADR-007 決策、工程規範及授權界線 | **DONE** | ADR-007 已接受的安全／資料一致性契約沒有要求 UI 直接呼叫 RPC；本次屬層次封裝，不改變資料庫授權或產品行為。使用者明確禁止程式實作。 |
| 3 | 追查 UI 直接 RPC 呼叫與服務層現有能力 | **DONE** | `TripEditorModal.tsx:409` 與 `:987` 直接呼叫 `tc_list_pending_itinerary_image_cleanup_intents`；`itineraryCoverPhotoService.ts:300-306` 已有相同 RPC 查詢，但目前只供 retry 流程內部使用，公開 retry API 回傳 `Promise<void>`，未提供狀態摘要。搜尋 `src` 後共有 3 處該 RPC 呼叫，其中 1 處位於服務層、2 處位於元件。 |
| 4 | 核對 RPC 回傳契約及伺服器端權限 | **DONE** | RPC 回傳 `intent_id`、`object_name`、`status`、`requested_at`、`last_error_code`，僅列出 `pending`／`blocked`／`unknown`。函式為 `SECURITY DEFINER`，檢查 `auth.uid()` 與 `private.tc_can_write_shared_trip(target_trip_id)`，並僅授權 `authenticated` 執行。服務層封裝不替代也不得削弱此 DB 權限邊界。 |
| 5 | 核對 UI 狀態呈現、錯誤處理及非同步生命週期 | **DONE** | 初始化 Effect 以 `active` 避免卸載／依賴變更後寫入狀態；RPC 失敗時顯示錯誤，成功時計算三種狀態數量。重試先執行服務層 retry，再查詢並更新計數，`blocked`／`unknown` 會顯示異常提示；需在服務化後保留這些行為。未見本次封裝方向必然改變刪除流程或權限。 |
| 6 | 核對測試覆蓋及可驗證性 | **DONE** | `scripts/test-trip-cover-lifecycle.mjs` 覆蓋圖片生命週期、雲端保存後清理、Storage 刪除結果及部分元件入口；未檢查到狀態查詢 RPC／typed status summary／UI 不直接呼叫 RPC 的專項斷言。`supabase/tests` 亦未搜尋到該 list RPC 的直接 SQL regression。這是測試覆蓋缺口，不代表目前執行路徑已被證實錯誤。依本次授權未執行測試或修改測試。 |
| 7 | 完整審查結論與發現分級 | **DONE** | 詳見下方「審查結論」。現有證據支持服務層封裝方向；未發現已證實的功能／權限缺陷。尚需注意狀態 API 的型別與錯誤契約、元件 race 保護，以及補上針對性測試。 |
| 8 | 更新權威審查紀錄並回讀驗證 | **DONE** | 已局部插入本審查節並回讀確認位置、清單及結論存在；未覆蓋原有 ADR 內容。 |

### 審查結論

**結果：PASS WITH FINDINGS（方向與現況審查通過，附測試覆蓋及介面契約注意事項）。**

未發現必須先修正才能採用服務層封裝的程式錯誤，也未發現此分層調整需要變更 RPC 權限。此結論僅涵蓋本次指定的狀態查詢封裝審查，不代表 ADR-007 全部功能或權限端到端重新驗收。

**已確認事實**

- UI 兩處直接 RPC 呼叫與服務層內部 RPC 呼叫使用同一 RPC 名稱及 `target_trip_id` 參數。
- RPC 只回傳仍待處理的三種狀態；計數可由服務層統一產生，不需 UI 接觸原始 RPC row shape。
- DB 已執行旅程寫入權限檢查；服務層只是程式分層邊界，不是安全授權邊界。
- UI 初始化已有卸載／切換保護；重試有 `try/catch/finally` 並保留現有提示語意。
- 現有 lifecycle 腳本沒有直接驗證 status query／summary API 或 UI 的 RPC 隔離。

**審查注意事項（非已確認缺陷）**

1. 新服務層 API 應回傳明確型別的狀態摘要（至少 pending、blocked、unknown 計數），並統一處理 RPC error；不能以空陣列吞掉 RPC 失敗，否則 UI 可能把查詢失敗誤顯示成「沒有待處理項目」。
2. 初始化與重試後刷新都應使用同一狀態查詢入口，並保留 Effect 的 `active` 生命週期保護；避免改成服務層管理 React state 或把 UI 狀態帶入 service。
3. 重試仍需先執行既有清理 retry，再刷新狀態摘要；不得只回傳 retry 前的查詢結果，也不得忽略 `blocked`／`unknown`。
4. 建議專項測試至少驗證 RPC error 向上傳遞、三種 status 分類計數、空結果、未知 status 不被誤分類，以及元件不再直接呼叫該 RPC。這是測試建議，並非本次實作授權。

**範圍限制／未執行項目**

- 未執行程式、測試、lint、Build 或本機／正式 Supabase 查詢；此次以靜態原始碼、Migration SQL、既有測試腳本及 ADR 文件審查。
- 未修改任何程式、測試、Migration 或資料庫；未執行 Git commit／push、部署或 Storage 操作。
- Git 工作樹原有變更均保留；本次僅更新 ADR-007 審查紀錄。

## 13. 2027-01-01 ADR-007 驗收證據核對（唯讀程式／測試檢查）

### 核對範圍與判讀原則

2027-01-01 首輪核對既有 ADR-007 SQL regression、照片生命週期測試、刪除 RPC migration、舊版 Trip deletion verifier、正式部署及 Storage 複查紀錄。只讀取檔案與既有紀錄；未執行測試、未連線 Supabase、未修改程式／測試／Migration／資料庫，未操作正式環境。2027-01-01 後續依使用者確認，原補證項目 1（ADR-007 新 RPC 權限拒絕）及項目 2（Super Admin 整趟旅程刪除流程）視為使用者已驗收通過，不重測；項目 3 改列系統自動化驗證責任。

角色驗收依實際授權分工，不要求每個角色執行相同功能：有該旅程寫入權限者負責單張照片更換／移除；Super Admin 負責整趟旅程刪除；一般使用者只驗證未授權存取遭拒絕。非 Super Admin 無法執行管理操作本身即為拒絕條件，不得要求其成功執行無權限操作。

### 現有證據對照

| 驗收目標 | 已核對的證據 | 本次判定 | 尚缺證據／限制 |
|---|---|---|---|
| 單張照片更換／移除只能在雲端資料保存成功後清理舊圖 | `scripts/test-trip-cover-lifecycle.mjs` 透過 source assertions 確認 `useTripWorkspace` 兩條 cloud-confirmed success path 才呼叫 cleanup；離線路徑先返回；以雲端確認後的 daysData 比較舊路徑。 | **SOURCE CONTRACT PASS** | 不是執行中的儲存失敗注入，也不是具真實 authenticated Session 的 UI E2E；「保存失敗舊圖保留」目前由程式路徑契約支持，未找到 ADR-007 專項動態失敗注入證據。 |
| Storage API 刪除失敗／回應不明不得誤標成功，且可重試 | 同一 lifecycle script 檢查 Storage `remove()`、明確 removed path 判斷、成功 RPC、pending／unknown 回寫及錯誤分支；ADR-007 本機曾有實際 retry 清理成功與 18/18 SQL regression 紀錄。 | **SOURCE CONTRACT + HISTORICAL LOCAL EXECUTION EVIDENCE** | 未找到覆蓋 Storage API 失敗、回應遺失後重新登入／重試的專項動態測試紀錄；不能宣稱所有故障注入均已實測。 |
| Super Admin 第一次確認只建立 manifest、不刪除 | Migration `20261214120000` 的 prepare RPC 建立 `prepared` task/items；沒有在此 RPC 執行 Storage remove；ADR §4／§11 記錄本機 Super Admin prepare＋confirm 測試。 | **IMPLEMENTATION + HISTORICAL TEST EVIDENCE** | 此次未重新執行。需從當時測試輸出／步驟確認 prepare 後 Storage object count 未變，不能只依函式靜態檢查擴大宣稱完整 E2E。 |
| 第二次確認與 manifest revision | `tc_confirm_trip_itinerary_image_deletion` 比對目前 paths、manifest paths 與 expected revision；有差異時更新 items、revision 並回傳 `started=false`；SQL regression 檢查 RPC serialization。 | **IMPLEMENTATION / SQL CONTRACT EVIDENCE** | 未找到明確執行 revision 變更、舊 revision 重試不啟動刪除的專項測試輸出。 |
| 部分圖片刪除後中斷及安全續行 | migration 支援 `deleting` 狀態、item `pending`／`unknown`、成功證據寫入及重試；`tc_delete_trip` 只接受 `db_pending` 且所有 item `succeeded`。本機曾有 TEST-1 完整刪除成功紀錄。 | **IMPLEMENTATION + SUCCESS-PATH EVIDENCE** | 沒找到部分刪除後中斷、重入 retry、已成功項目略過及未成功項目續行的專項執行紀錄。 |
| 只有 Super Admin 可建立／確認／續行整趟刪除 | Migration 中 prepare、confirm、record success、mark pending、cancel／retry 相關 RPC 均檢查 `private.tc_is_super_admin()`；`tc_delete_trip` 也執行同樣檢查。 | **IMPLEMENTATION CONTRACT PASS** | SQL regression 18 項未直接驗證一般 authenticated user／trip_editor 呼叫 ADR-007 新 prepare／confirm／record-success／delete RPC 時遭拒絕。 |
| 單張照片清理只允許旅程寫入者 | `20261214123000` 的 create intent、record success、unknown 狀態 RPC 檢查 `private.tc_can_write_shared_trip(target_trip_id)`；Storage policy 限定授權操作與精確 path。 | **IMPLEMENTATION CONTRACT PASS** | 未找到使用一般 authenticated user 與 trip_editor 真實 Session 對「有權旅程可清理／無權旅程遭拒絕」的新 RPC 實測紀錄。 |
| 一般使用者不能讀私人旅程／封面 | §9 已記錄 anon 公開讀取與私人旅程拒絕的 SQL、REST、Signed URL 及未登入 UI 實際驗收；§10 記錄正式部署。 | **PASS（anon／未登入範圍）** | 不代表一般 authenticated user 對所有私人旅程讀取情境已完成 UI 驗收；無需因此要求其嘗試編輯／刪除。 |
| 非管理者不能刪除整趟旅程 | `scripts/verify-v381-supabase-deletion.mjs` 確實建立 Guest／ordinary user／trip_editor／Super Admin 隔離帳號，驗證前 3 者無法呼叫舊版 `tc_delete_trip`，Super Admin 可刪除。 | **舊版刪除入口測試 PASS；不可作為 ADR-007 新流程 E2E** | 該 verifier 呼叫 V3.8.1 `tc_delete_trip`，沒有 ADR-007 manifest prepare／confirm 流程；不能代替新 RPC 的角色拒絕測試。 |
| 本機 Super Admin 完整刪除成功 | §4／§11 已記錄 TEST-1 task、manifest item、Storage scope count 0、trip row 0、tombstone 存在及 task completed。 | **PASS（成功路徑歷史證據）** | 不包含部分失敗／中斷恢復與 manifest revision 變更測試。 |
| 正式 Storage 歷史未引用物件處置 | §12 原列 8 + 2 個路徑，§12.1 於 2026-12-18 重新查核 10/10 不在 Storage API list；未刪除任何物件。 | **複查完成；非待清理工作** | 無需再將這 10 個物件列為 ADR-007 當前待辦；其他新發現物件不在本次範圍。 |

### 舊測試不可混用的界線

`scripts/verify-v381-supabase-deletion.mjs` 的真實身份測試針對 V3.8.1 直接 `tc_delete_trip` 入口，驗證 Guest／一般使用者／trip_editor 的拒絕及 Super Admin 的舊版刪除成功。ADR-007 已改為「Super Admin prepare manifest → confirm revision → Storage API 刪圖 → 記錄每張成功 → db_pending → tc_delete_trip → tombstone」；舊 verifier 不驗證此新流程，也不得用它宣稱 ADR-007 新 RPC 的角色驗收 PASS。

### 2027-01-01 核對結論與唯一下一步

1. 原索引及狀態行的「不同真實登入角色完整 UI E2E 仍待驗」過度籠統，已拆成具體缺口；不再要求完整角色矩陣或讓一般使用者執行沒有權限的編輯／刪除操作。
2. 現有 18/18 SQL regression、照片生命週期 source contract、匿名公開／私人讀取驗證、TEST-1 Super Admin 成功刪除及正式 Migration 證據均予保留，不重跑已具充分證據的項目。
3. **目前唯一剩餘工作為系統自動化驗證：** 單張照片雲端保存失敗時舊照片必須保留；Storage API 回傳錯誤、部分刪除或回應不明時不得誤標成功，清理 intent 必須保留正確的 `pending`／`unknown` 狀態，並依明確的 Storage 實際狀態證據安全恢復。測試須呼叫真實 `itineraryCoverPhotoService` 邏輯，對 Storage／RPC 邊界注入可控失敗，並核對呼叫順序、intent 狀態、舊圖保留及重試結果；不可只增加 source assertions 或只測 mock 自身。若 `unknown` 因缺少 Storage 結果證據而按設計不得自動重試，測試應驗證其拒絕盲目重試，並驗證取得明確物件狀態後的既有安全恢復路徑；不得為讓測試通過而放寬此安全條件。自動化測試不得連線正式 Supabase，使用隔離 fixture，結束後清理由本次建立的資料／物件並確認環境回到基線。
4. 使用者已明確確認前述權限拒絕及旅程刪除流程通過；本次尚未完成單張照片失敗／unknown 狀態的自動化動態驗證，因此 ADR-007 維持 Accepted，待自動化測試與必要回歸完成後再判斷是否結案。
5. 決策索引已更新為上述具體缺口，並更正 10 個正式 Storage 物件已於 2026-12-18 全數確認不存在的過時描述。

**本次變更範圍：** 僅更新本 ADR 驗收核對紀錄與 `docs/decisions/README.md` 索引；未改程式、測試、Migration、資料庫、正式環境或 Git 狀態。

## 14. 2027-01-01 單張照片失敗自動化補證

### 執行範圍

- 原補證項目 1（新 ADR-007 RPC 權限拒絕）及項目 2（Super Admin 整趟旅程刪除）依使用者明確確認為 PASS，不重跑。
- 本節只處理項目 3。測試載入真實 `src/services/itineraryCoverPhotoService.ts` 服務程式，透過 Vite SSR 對 Supabase RPC／Storage 傳輸邊界注入可控回應；另以既有隔離瀏覽器 harness 執行真實 `useTripWorkspace` Hook。Fake Cloud 與 Fake Supabase 均為本機記憶體測試替身，未連線本機 DB／Storage，也未連線正式 Supabase。
- 未修改產品服務程式、Migration 或資料庫；本次僅新增測試與測試入口、擴充既有隔離 Hook 測試及更新文件。

### 自動化測試結果

| 驗收情境 | 執行證據 | 結果 |
|---|---|---|
| Storage API 回傳 error | 呼叫真實 `scheduleItineraryCoverDeletion`；意圖標記 `unknown`、原錯誤向上傳遞、沒有 success RPC。 | **PASS** |
| Storage 部分刪除／回傳項目不足 | 兩個路徑只收到一個明確成功項目；服務拒絕視為完成，兩個 intent 均改為 `unknown`，不寫 success。 | **PASS** |
| 單筆 unknown 重試 | 明確 retry unknown intent，服務拒絕；Storage remove 呼叫數為 0。 | **PASS** |
| 批次含 unknown | 批次同時有 pending 與 unknown，整批在 Storage remove 前停止；不會順便刪除 pending 鄰項。 | **PASS** |
| 建立意圖時既有 unknown | `scheduleItineraryCoverDeletion` 不會把既有 unknown 重設為 pending，不呼叫 Storage remove。 | **PASS** |
| 明確 Storage 成功證據 | Storage 回傳每個指定 object name 後，才呼叫 success RPC。 | **PASS** |
| 成功證據寫回失敗／DB guard 拒絕 | success RPC error 向上傳遞；不會回報清理完成。 | **PASS** |
| 其他旅程仍引用／blocked | 服務拒絕刪除，不呼叫 Storage remove。 | **PASS** |
| 雲端旅程保存失敗 | 真實 `useTripWorkspace` Hook 注入 Save RPC before-commit failure；舊 cover path 維持原值、Storage remove 呼叫數為 0、Save RPC 僅呼叫一次。 | **PASS** |

### 測試命令及 Build 接入

- `npm run test:adr007-cover-cleanup-failure`：PASS。執行 `scripts/test-adr007-cover-cleanup-failure.mjs`。
- `npm run test:adr007-cover-hook-save-failure`：PASS。執行既有 `scripts/test-trip-editor-daycount-cas-isolation.mjs` 全套隔離案例，並新增 ADR-007 Hook 保存失敗情境。
- `npm run test:trip-cover-lifecycle`：PASS，既有 UI-02 trip cover lifecycle regression。
- `tsc -p tsconfig.app.json --noEmit`、`tsc -p tsconfig.node.json --noEmit`：PASS。
- `git diff --check`：PASS。
- 上述兩個 ADR-007 專項測試命令已加入 `package.json`，並串接現有 `build` chain。本次沒有執行完整 production build；未改 SQL／Migration，因此未重跑 SQL regression。

### 未完成的系統能力與安全限制

Migration `20261214123000_adr007_sync_single_image_cleanup_rpcs.sql` 及現有服務沒有「先核對 Storage 實際物件狀態，再安全解除／解決 unknown intent」的 resolver RPC。現在測試證明系統會拒絕 unknown 盲目重試，這是必要的安全保護；**但尚未證明或實作取得物件狀態證據後的安全恢復流程**。不得將拒絕盲目重試等同恢復功能已完成，也不得為使測試通過而把 unknown 自動改回 pending。

因此，原補證項目 3 的故障拒絕、狀態保留及保存失敗保護測試均已通過。尚未建立「有明確 Storage 狀態證據後，如何解除／完成 unknown intent」的 resolver RPC，屬於尚未發生實際事故前的預防性改善缺口；依使用者 2027-01-02 明確定案，此缺口不阻礙本 ADR 結案。若未來實際出現 unknown 需要人工核對／恢復、Storage 結果不明造成資料殘留，或相關錯誤／事故，再依當時具體證據另立追查／改善工作，不預先擴張本次結案範圍。

### 隔離清理與操作紀錄

- Hook 測試套件每個情境均驗證 Fake Cloud、瀏覽器 localStorage／sessionStorage 回到完全相同的情境前快照；測試結束移除臨時 Chrome profile。
- Service failure-injection 測試只使用記憶體 Fake Supabase，沒有建立 DB／Storage fixture，故沒有 DB／Storage 資料清理步驟。
- 執行過程中測試 harness 的故障注入／基線還原曾有失敗，修正後完整套件以 exit code 0 通過；失敗診斷輸出保留於 `tmp/`，未清理或覆蓋既有測試證據。
- 未操作正式 Supabase、未部署、未執行 Git commit／push。

## 12.1 2026-12-18 發布後 Storage API 複查

- **觸發與授權：** V3.11.36 DEBUG 發布後，依使用者先前明確授權，重新確認 §12 原列 10 個待處置目標是否仍存在。
- **查核方式：** Home PC 連結正式 project `omnnmpcbcicpltkkobae`，執行 `npx supabase storage ls --experimental --linked --recursive`，取得目前 Storage API 全 bucket 路徑清單，再以 §12 原列 10 個 object filename 逐一比對。
- **結果：** 8 個 `itinerary-covers` 及 2 個 `expense-attachments` 目標路徑全部未出現在目前 Storage API 清單；10／10 均判定為目前不存在。
- **處置：** 未執行 `supabase storage rm`，未刪除任何 Storage object（0 objects deleted），也未操作其他路徑。原 §12 清單保留為 2026-12-17 歷史盤點證據，不再代表目前仍存在的物件。
- **結論：** 使用者已授權的 10 個特定目標目前無可刪除物件；本次清理範圍完成複查，不擴張至其他新路徑或其他物件。
