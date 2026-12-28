# DB-01：辦公室本機測試資料庫與正式環境的一致性及隔離原則

> **辦公室環境專用文件：** 本文件的盤點結果、差異、路徑及結論僅適用於目前記錄的辦公室電腦與其本機 Supabase 測試資料庫，不得直接套用至家裡環境或其他電腦。家裡環境及其他電腦必須分別建立獨立紀錄，依各自實際主機、資料庫與 Git 狀態重新盤點。

**狀態：** Accepted
**核准日期：** 2026-12-25
**適用範圍：** 辦公室電腦上的 Travel-Companion 本機 Supabase 測試資料庫，以及與正式 Supabase 的 schema、資料庫物件定義、權限與測試資料管理比較。
**關聯規格：** [本機測試資料庫同步流程](../../83_本機測試資料庫同步流程.md)、[正式 Supabase 資料庫 Migration 與部署流程](../../81_正式Supabase資料庫Migration流程.md)。
**關聯決策：** ADR-007（正式 ACL 權限的既有核准結論不得因追求環境一致而推翻）。

## 1. 決策

測試資料庫與正式資料庫應維持相同的應用程式資料庫契約及執行邏輯，但不建立正式資料庫的完整副本。Git repository 中受版本控制的 Migration、SQL、必要設定及測試定義是環境建置的版本來源；正式環境與本機環境分別依其核准流程套用，不以直接複製正式資料庫作為對齊方式。

## 2. 一致性要求

1. **Schema：** 應用程式管理的 Table、Column、型別、Default、Constraint、Index、View／Materialized View 等定義，應與 repository 的預期版本一致。
2. **執行邏輯：** 應用程式管理的 Function／Procedure、Trigger、Trigger function、RLS、Policy 及必要資料庫設定，應與 repository 的預期版本一致；比較必須涵蓋實際定義及行為相關屬性，不得只比名稱、簽章或 Migration ledger。
3. **權限：** 比較 schema／table／sequence／function ACL、Role membership、Default privileges 及可經 Data API 使用的權限。不得把「本機與正式 ACL 字面完全相同」當成無條件目標；必須依既有 Accepted 決策、環境角色與安全意圖分類。ADR-007 已核准保留的正式 `service_role EXECUTE` 權限不得因本決策自動撤銷或改寫。
4. **平台元件：** PostgreSQL、Supabase CLI／服務及 Extension 版本應受控並記錄；Supabase 平台自動管理的物件須與應用程式自有物件分開分類，不將平台內部差異直接判定為專案缺陷。
5. **本機專用物件：** 例如 `tc_testdata` metadata 與六張資料表的變更追蹤 Trigger，屬本機測試資料同步設施，不應部署至正式環境；應明確列入環境差異白名單及驗證。
6. **測試資料：** 使用合成、可重現且受版本控制的 Fixture。維持 `docs/83_本機測試資料庫同步流程.md` 定義的六表資料同步範圍；不得複製整個正式資料庫、正式使用者／Auth 資料、個資、Secrets、Storage 檔案或其他非白名單資料。

## 3. 環境建置與驗證原則

- Migration／SQL 是應用程式資料庫定義的版本來源；不得以正式 DB dump 反向覆蓋 repository 或本機資料庫來消除差異。
- 每次測試前應能產生可追溯的一致性檢查結果，至少分別呈現 Migration、Schema、Function、Trigger、RLS／Policy、ACL、平台版本及本機專用物件。
- 差異需分類為：應用程式定義缺漏／漂移、已核准的環境差異、本機專用物件、Supabase 平台管理差異、尚待歸因。未歸因差異不得自動修正。
- 應用程式定義應以 repository 的 migration／SQL 來源核對；Migration ledger 一致不代表 runtime definitions 一致。
- 本機測試資料以 Fixture 及 `docs/83` 的明確上傳／下載流程管理。不得因測試資料筆數與正式環境不同而視為 schema／程式定義不一致。

## 4. 安全及排除事項

- 本文件僅規範本次盤點的辦公室測試資料庫；不得把本文件的實測差異或環境結論推定為家裡或其他電腦的狀態。
- 不把辦公室測試資料庫改造成正式資料庫的即時鏡像或完整資料副本。
- 不從正式環境下載、複製或匯入完整資料庫、Auth、Storage metadata／檔案、使用者個資或 Secrets。
- 不因追求 parity 而直接執行 `db push --linked`、正式 DB 寫入、權限變更、Migration、資料清除或部署。
- 不自動執行 `db reset`、刪除 Docker volume、migration repair 或其他破壞性操作。
- 本決策核准一致性治理原則與唯讀盤點，不等於授權修改正式資料庫、本機資料庫、Migration、權限、部署、commit 或 push；後續每項實作依其明確授權及 AGENTS 安全規範執行。

## 5. 驗收條件

- 能逐項比較應用程式管理的 Schema、Function、Trigger、RLS／Policy、ACL 與必要平台版本，並保留可追溯差異清單。
- 每項差異均有分類、預期來源、影響及處置狀態；已核准的環境差異有明確依據。
- 測試環境可由 repository 的 Migration／SQL 及合成 Fixture 重建，不依賴正式資料 dump。
- 測試資料同步仍嚴格遵守文件 83 的六表範圍與明確口令，不擴大成整庫同步。
- 測試前一致性檢查能在存在未歸因的應用程式定義差異時阻止標記為「完全對齊」，但不會把本機專用物件或已核准的 ACL 差異誤判為缺陷。

## 6. 核准後工作順序

1. 完成目前 Office 本機與正式 Supabase 的唯讀差異歸因，涵蓋 Schema、Function、Trigger、RLS／Policy、ACL、平台管理物件及資料範圍。
2. 依歸因結果提出最小修正清單與環境差異白名單；未經核准不寫入任何資料庫。
3. 再設計並實作測試前一致性檢查。
4. 最後確認 Fixture 重建與既有六表同步流程能維持隔離及可重現性。

**目前進度（2026-12-25 唯讀盤點）：**

- Migration ledger：67 筆版本紀錄兩端的 version／name 一致；PostgreSQL 均為 17.6，已檢查的 Extension 版本一致。另將 `statements` 陣列按 statement 分割、空白、註解及結尾分號正規化後比較，4 個 Migration version 的 SQL 內容雜湊不同：`20261103150000`、`20261120120000`、`20261127100000`、`20261213090000`。`20261120120000` 的本機版曾將 `tc_list_itinerary_trip_edit_leases` 設為 STABLE，正式版為 VOLATILE；後續 `20261120140000` 已將兩端 runtime 都改為 VOLATILE。`20261127100000` 本機記錄的建表條件為 `expires_at > created_at`，正式記錄及兩端目前 runtime 都是 `expires_at > '-infinity'::timestamptz`；本機 runtime 為何與其已記錄 SQL 不同，尚未找到後續 Migration 證據。`20261103150000` 兩端 statements 內容不同，且目前 `tc_create_trip_from_excel` live body 兩端一致，但與目前 repository migration 的特殊資訊預設文字不同；其 `tc_get_trip_excel_create_request` 後續由 `20261106160000` 補入。這三筆目前未發現 Office／正式 runtime 差異，但存在 migration history／source drift，需決定是否以新 Migration 或修正文檔來源治理。`20261213090000` 則已確認造成實際 runtime 差異。其餘 63 個版本在此正規化比較下相符。267 項應用程式資料表欄位描述一致。
- Trigger：本機 34、正式 28；正式端的 28 個 Trigger 均在本機存在，另有 6 個本機 `tc_testdata_track_change`，分別監測文件 83 規定的六張同步資料表，屬預期本機專用物件。
- RLS／Policy：34 個 Policy 定義一致；34 張資料表的 RLS enabled／forced 狀態一致。`public`／`private` schema ACL 與 anon／authenticated／service_role 的 schema 使用權限一致；兩端各有 4 個應用程式 Sequence，Sequence 定義一致；`public`／`private` 中沒有 View／Materialized View。
- Constraint／Index：Constraint 各 140 個，其中 `private.itinerary_image_cleanup_intents_status_check` 不同；正式端允許 `unknown`，本機端未允許。Index 本機 72、正式 73；本機缺少 `itinerary_image_cleanup_intents_path_active` 唯一索引，且 `itinerary_image_cleanup_intents_pending_idx` 的 predicate 未包含 `unknown`。目前 migration `20261213090000_adr007_immediate_itinerary_image_cleanup.sql` 已明確包含正式端定義。
- Function：`public`／`private` 中 `tc_%` 函式本機 85、正式 86；正式端多出 `public.tc_get_itinerary_image_cleanup_intent(uuid,text)`。另有 11 個函式定義 hash 不同，其中 `tc_current_email` 與 `tc_touch_updated_at` 僅 CRLF／LF 換行差異；其餘 9 個實際定義不同，集中於 ADR-007 圖片清理與 Trip 刪除流程。逐項比對 ADR-007 migration 內的 10 個相關函式後，正式 DB 的函式內容與目前 migration 相符，本機 DB 的 9 個既有函式均不同，且缺少第 10 個函式。Function ACL 有 20 個項目不同；Relation ACL 另有 7 個資料表／Sequence 物件不同，涉及 `admin_profiles`、`admin_users_id_seq`、`app_data_revision`、`expenses_id_seq`、`place_photo_monthly_usage`、`route_query_daily_usage`、`trip_deletion_tombstones`。逐項對照 Migration 後確認：`admin_users_id_seq` 的 service_role 權限已由 20260916050414 明確授予；`route_query_daily_usage` 的 service_role SELECT／INSERT／UPDATE 由 20260828085602 明確授予，但正式端額外有 DELETE。其餘若干正式端 service_role 權限及 anon／authenticated Sequence 權限，並非這些物件的 Migration 明確授權，而是 public schema Default ACL 帶入。ADR-007 已核准的三個 wrapper Function 權限仍須保留。另有 `private.tc_is_trip_editor(text)`：Migration `20260826083326` 的已記錄 SQL 含 anon／authenticated EXECUTE grant，但目前 Office catalog 缺少 anon grant、正式端有；這項差異不能用 Default ACL 解釋，需追查本機後續是否有未入版的 ACL 變更。另確認 public schema 中 postgres owner 的 Default ACL 兩端不同：正式端預設對 service_role 授予 Function EXECUTE，並對 anon／authenticated／service_role 授予較完整的 Table／Sequence 權限；本機預設權限較窄。這是環境級 Supabase／PostgreSQL 建置基線差異，必須先確認是否屬預期，再決定測試環境是否應複製該 Default ACL；不能用批次 GRANT／REVOKE 修補。
- 資料：Office 本機六表目前筆數為 `trips=6`、shared `checklists=1`、shared `checklist_items=0`、`expenses=0`、`exchange_purchases=1`、`other_info_items=10`；Git fixture manifest 為 `2/1/5/0/0/2`。本機 `last_synced_at=2026-11-16T13:23:02.564223Z`，但 `local_last_changed_at=2026-12-22T10:27:36.873626Z`，表示本機六表在上次同步後仍有變更，不能逕行下載覆蓋。正式端六表筆數為 `4/4/76/48/5/110`（shared checklist 與其 items 分開計數）；這些正式資料與合成測試資料本來就不要求逐筆相同，也不應複製正式資料。
- **根因已確認：** 兩端 `supabase_migrations.schema_migrations` 都記錄版本 `20261213090000`，但該版本保存的實際 SQL statements 不同：Office 本機 65 statements／37,763 bytes／MD5 `56560927040cab3f7aa18cc861c11cab`；正式端 82 statements／50,947 bytes／MD5 `658efbfdaa16de39d42df0923f1c7bc3`。正式端 10 個 ADR-007 函式定義與目前 repository migration 相符；本機套用的是較短且不同的 SQL 版本，因而缺少函式、索引及狀態條件。這不是單純的 runtime 偶發漂移，而是同一 Migration version 被兩端以不同 SQL 內容執行；僅比對 migration version 清單會漏掉此問題。另比對 20261213090000 之後的 8 筆 migration statements：只有 20261213090000 有實質 SQL 差異；20261213213000 的唯一差異只是 DELETE 前多一行註解，其餘 6 筆 statements hash 完全一致。
- **修正方向（僅盤點，尚未授權實作）：** 不得改寫已登記的 `20261213090000` 舊 Migration，也不得直接 dump 覆蓋本機 DB。應新增一筆 forward-only corrective Migration，候選範圍為：補入缺少的 `public.tc_get_itinerary_image_cleanup_intent`；更新上述 9 個 ADR-007 函式定義；修正 `itinerary_image_cleanup_intents_status_check`、`itinerary_image_cleanup_intents_pending_idx` 並建立 `itinerary_image_cleanup_intents_path_active` 唯一索引。正式端已符合的項目需設計成安全 no-op，並在本機與正式環境分別驗證。ACL 應另列修正清單：至少核對 `private.tc_is_trip_editor` 的 anon grant 與 ADR-007 核准的三個 wrapper service_role grant；其餘 Function／Relation／Default ACL 先依 migration 與 Supabase 基線分類，不隨 corrective Migration 自動擴權或撤權。此方向尚未實作，未執行任何 Migration。
- 本輪所有資料庫查詢均為唯讀；未執行 migration、未寫入／清除任何 DB 資料、未同步 Fixture、未操作正式 DB。