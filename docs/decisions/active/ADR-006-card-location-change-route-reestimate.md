# ADR-006：卡片地點變更後重新估算相鄰路段

**狀態：** Accepted
**核准日期：** 2026-11-30
**適用範圍：** Travel-Companion 每日行程卡片編輯保存；僅處理卡片地點等路線輸入變更所影響的前後相鄰路段。
**關聯決策：** ADR-002（卡片保存／同步合併與路段估算穩定性）。

## 1. 決策

卡片地點變更後，採用「丟棄受影響舊估算、重新估算、保存新結果」的 C 方案：

1. 完成保存前的最新資料讀取及三方 rebase merge，先確定最終卡片資料、排序及相鄰關係。
2. 找出此次變更影響的前後相鄰路段。只處理受影響路段，不重算無關路段。
3. 移除受影響路段起點卡片上的舊 `travelToNext`，不得以舊估算端點比對後沿用。
4. 對符合路線估算資格的相鄰路段，使用最終端點及該路段交通方式重新呼叫既有 Route Edge。
5. 將卡片變更、舊估算移除及成功的新估算組成同一份最終 `daysData`／Pending payload，再交給既有本機保存與雲端同步流程。

不採用 B 方案（依 merge 後端點比對舊估算並選擇保留），不建立新舊估算混合的保留規則。

## 2. 估算資格與範圍

- 依最終合併後的卡片順序及既有交通節點規則判定相鄰路段。
- 只重新估算此次卡片修改所影響的前一段及後一段；不存在的邊界路段不處理。
- 必須符合既有地點確認、起訖地點不同、非航班路段及納入交通計算等資格條件。
- 交通方式沿用該路段起點卡片的既有偏好；沒有可用偏好時依既有預設規則。
- 使用既有 `requestTravelEstimate()`／`getRouteEstimate()` 路線服務，不新增另一套 API 或估算服務。

## 3. 保存與失敗處理

- 重新估算必須發生在最終 rebase merge 後、建立 Pending payload 及正式保存前。
- 不得先保存「卡片已修改但舊估算仍在」的中間資料，再以第二次獨立保存補寫新估算。
- 本機卡片修改與受影響舊估算移除、新估算結果應在同一份 Pending payload 中保存。
- Route Edge 成功：將新估算寫入相鄰路段起點卡片，再建立最終保存 payload。
- Route Edge 失敗：保留使用者的卡片修改及舊估算移除結果，不得恢復舊端點估算；該路段保持無估算並提供明確失敗狀態／後續重試途徑。
- rebase 發生衝突時，沿用既有衝突保護流程，不執行本次估算，也不得覆蓋較新資料。
- 雲端 CAS 失敗或離線時，沿用既有 Pending／重試／衝突處理。不得宣稱本機與雲端是單一原子交易；本決策要求的是本機保存與 Pending payload 不產生「先存卡片、再另存估算」的中間版本。
- 若估算完成後、最終保存前偵測到 Pending revision 或最新卡片資料已變更，必須依既有 revision／rebase 保護重新校正；不得將針對舊快照計算的結果套用到新資料。

## 4. API 與成本原則

- 接受因地點變更而增加受影響路段的 Route Edge 呼叫。
- 不以減少 API 呼叫為由增加舊估算端點比對及保留分支。
- Route Edge 呼叫次數不等於外部 provider 計費次數；必須區分 Edge request、cache hit、provider cache miss。
- 本決策不保證每次額外呼叫均零成本；實際成本受既有快取命中情況影響。
- 不得為實施本決策而引入重複／風暴式估算；同一次保存對每個受影響路段最多發出一次估算請求，除非使用者明確重新嘗試失敗路段。

## 5. 技術可行性證據

唯讀核對（2026-11-30）確認：

- `src/components/ItineraryPage.tsx:2570-2716`：目前 `saveItem()` 在呼叫 `onSaveTripDetail()` 前，先依畫面資料估算相鄰路段；因此現有估算點早於 workspace rebase。
- `src/hooks/useTripWorkspace.ts:1066-1088`：`saveItineraryTripDetail()` 取得最新本機資料並執行 `mergeItineraryDaysData()`；此處可取得最終合併結果。
- `src/hooks/useTripWorkspace.ts:1093-1113`：合併後建立 Pending state 及本機保存資料；新估算應在這段建立 payload 前完成。
- `src/hooks/useTripWorkspace.ts:1132-1158`：本機資料及 Pending state 寫入後才更新畫面。
- `src/hooks/useTripWorkspace.ts:1172-1294`：之後才進行雲端讀取、reconciliation、CAS 保存及 Pending revision 檢查。
- `src/components/ItineraryPage.tsx:2403-2443` 與 `src/services/travelRouteService.ts:205-256`：已有共用估算函式及 Route Edge 呼叫。
- `src/components/ItineraryPage.tsx:2732-2798`：刪除卡片流程已有「更新卡片資料 → 找新相鄰段 → 估算 → 一次呼叫保存」的可參考模式；但編輯必須額外處理 workspace 內部 rebase，不能只複製畫面端刪除流程。
- `src/utils/itineraryTravel.ts:81-128`：已有相鄰路段及刪除後新路段資格判斷，可供評估重用。

因此 C 在現有架構下可行，但估算責任需銜接到 workspace 保存流程：必須在 merge 完成後、Pending payload 建立前執行。不能只在 `ItineraryPage.saveItem()` 多加一次 API 呼叫。

## 6. 實作前置條件與邊界

1. 明確傳遞此次卡片修改所影響的卡片識別／估算範圍，讓 workspace 在最終 merge 後重新計算受影響相鄰段；不得重新估算整趟行程。
2. 驗證 merge 後卡片順序、交通節點、起訖地點、交通方式均為估算使用的同一份最終資料。
3. 定義估算過程中的 revision／並行保存保護，避免舊快照結果覆蓋更新資料。
4. 確認 Route Edge 部分失敗時的 UI 錯誤呈現及再次估算入口。
5. 增加回歸測試：編輯中間卡片地點、上下兩段分別成功、單段失敗、地點未變更、邊界卡片、無效／未確認地點、航班、排除交通節點、rebase 衝突、Pending revision 競爭、離線與雲端 CAS 衝突。
6. 保留既有新增卡片與刪除中間卡片行為，不擴大成所有卡片區段的全量重算。

本 ADR 核准的是上述產品行為及實作方向，不代表已授權本次評估後的程式修改、測試資料庫操作、commit/push 以外的部署或正式環境變更。實作仍需依本 ADR 驗證並取得本次已明確授權的開發範圍。

## 7. 排除事項

- 不處理連線風暴、Weather、Other Info、PWA 更新接管或其他 ADR 範圍。
- 不重構整體 Route API、快取服務或雲端同步協定。
- 不要求本機及雲端跨儲存系統原子交易。
- 不重新估算未受本次卡片修改影響的路段。
- 不移除既有 DEBUG 診斷入口或本機診斷資料。

## 8. 驗收條件

- 修改中間卡片 B 的有效地點後，舊 A→B、B→C 估算均不再沿用。
- 依最終合併結果重新估算 A→B、B→C，成功結果與卡片修改一併進入同一份 Pending payload。
- 刷新、重啟及另一裝置讀回後，兩段估算均對應最終地點與交通方式。
- 任一段估算失敗時，卡片地點修改仍保存；失敗段不恢復舊估算，成功段保留新估算。
- 不相關路段估算不被刪除或重算。
- rebase 衝突、Pending revision 變更及雲端 CAS 競爭不造成舊快照估算覆蓋新資料。
- 同一次保存，每個受影響路段最多發出一次 Route Edge request。
