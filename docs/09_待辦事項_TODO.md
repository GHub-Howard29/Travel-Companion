# 待辦事項

> 本文件只保留未完成、待補驗或待評估工作；不累積 `[x]` 歷史。
>
> 目前狀態以《[14_專案現況總覽](14_專案現況總覽.md)》為準；未完成工作不代表已通過驗收，須依各專項文件列出的證據確認。V3.11.4 批次時間調整依《[115_V3.11.4_批次調整時間修正規格與實作驗收基準](115_V3.11.4_批次調整時間修正規格與實作驗收基準.md)》；每日詳細行程統一編輯／保存架構（ADR-001）依《[116_卡片編輯故障根因與旅程級編輯契約調查紀錄](116_卡片編輯故障根因與旅程級編輯契約調查紀錄.md)》及決策索引。V3.11.11 DEBUG 路段資訊閃跳診斷依 ADR-002 階段紀錄；診斷追蹤完成後必須移除暫時性埋點。最後核對：2026-11-30。

## 低優先級發布後觀察

- V3.11.0 Excel 建立功能：真人 PWA Recovery／IM09／IM10 仍屬發布後觀察，不阻擋目前開發；適用情境出現時再安排故障注入、Recovery、地點／天氣／路線／照片副作用隔離及其他裝置 refresh 驗收。詳見文件 81 §12.11。
- V3.10.12：TC01–TC14 真實雙裝置／UI 驗收仍依文件 104 追蹤；不因本次 V3.11.4 工作擴大測試範圍。
- Excel 建立資料上傳後雲端資料比對：尚未取得使用者核對證據前不得宣稱完成。
- V3.11.3 Android 更新故障恢復分支：正常更新路徑已通過，只保留手動重啟、接管逾時／失敗及診斷複製分支；無故障案例時不阻擋目前版本工作。

## 已確認 BUG 待處理
- [x] **BUG034：V3.10.8 發布紀錄混入 V3.10.9 內容。** 已將 V3.10.9 發布證據分離至《[102_V3.10.9_正式發布紀錄](102_V3.10.9_正式發布紀錄.md)》，V3.10.8 留在《[101_V3.10.8_正式發布紀錄](101_V3.10.8_正式發布紀錄.md)》，並更新文件入口。`npm run verify:docs-links` 通過（120 份 Markdown、241 個本地目標）；完整建置結果記錄於本次最終驗證。原始 commit、workflow、公開 smoke 與未部署 Edge Function 的證據均保留，不改寫歷史事實。詳細見《[03_Bug修正紀錄](03_Bug修正紀錄.md)》。
- [x] **BUG035：卡片過期且無可用天氣快取時未自動取消天氣勾選。** 已實作：僅在 Edge Function 明確回報 `ineligible` 且合併後快取無可用天氣／`fetched_at` 時，才於卡片 ID、地點、目的地日期和到達時間都仍一致的條件下自動取消勾選；由既有 `onSaveTripDetail` 路徑儲存並沿用遠端變更檢查／版本衝突保護。服務端需判定目的地當地資格及遠端快取，前端不再只依 UTC 日期自行推定無快取。本機專用天氣契約、ESLint、`git diff --check` 與完整 `npm run build` 已通過；正式／跨裝置端到端驗收尚待執行。詳細見《[03_Bug修正紀錄](03_Bug修正紀錄.md)》。



## 發布後待修與待驗

- [ ] **V3.11.11 DEBUG 診斷：卡片間路段資訊閃跳**：V3.11.11 DEBUG 已部署正式 PWA，包含 Super Admin 手動診斷入口、本機 IndexedDB 事件記錄及 JSON 手動匯出；待使用者實機重現並將 JSON 附加給 OpenChatX Home Agent。Agent 確認根因、完成最小修正及回歸驗證後，必須依 [ADR-002 階段紀錄](decisions/active/ADR-002-2026-11-30-route-flicker-diagnostics.md) 完整移除診斷入口、utility、所有埋點、專項 verifier 及 build metadata，另行發布清理版本。此項僅追查路段資訊閃跳，不涵蓋連線風暴。
- [ ] **V3.11.10：Checklist hydration 正式流量效益觀察（發布後待辦）**：已修正 `loadChecklistCopySources` 每輪 effect 共用一次完整雲端 Trip snapshot；正式觀察後比較 full-list GET 與 participant-map RPC 請求量，確認不再出現 effect 內 N×N full-list hydration。source-level regression 及 build PASS 不等同正式流量量測；單次 hydration 仍保留逐 Trip participant-map RPC。
- [ ] **V3.11.8：正式 Route POST 呼叫來源歸因（部署後待辦，不阻擋發布）**：Route reservation migration 與 `travel-route` Edge Function 正式部署後，以正式請求觀察證據釐清每次 `travel-route` POST 的發起 page／client、request body 關聯、caller（手動交通模式、複製卡片自動估算、時間調整預覽）及 panel lifecycle；不得僅由 Gateway POST 數量推定來源。沿用既有安全診斷邊界，不記錄 Trip 原始內容、provider 原始 body、Secrets 或敏感資料。結果回寫 ADR-002 V3.11.7 investigation 與決策索引。
- [ ] **V3.11.10 部署後驗收：自駕須知原生卡片 CRUD**：原生 `special-info-self-guided` 資料仍存在（正式 DB 唯讀核對為 5 筆 active）；顯示修正及原生卡片 CRUD 權限邊界修正已隨 V3.11.10 正式部署。自動化契約／完整 build PASS；本機唯讀 UI 已確認原生卡片有新增、編輯、刪除控制，交通映射卡片在自駕頁唯讀。仍待使用專用測試 Trip 實際新增／編輯／刪除、保存後 reload／跨裝置讀回與實機 UI；不得以控制項顯示或公開 smoke 代替 CRUD 驗收。未操作正式資料或 DB restore／undelete／搬移。依 [ADR-004](decisions/active/ADR-004-other-info-mirrored-view-order.md) 既定來源權限邊界執行。
- [ ] **V3.11.10 部署後驗收：ADR-004 雙頁排序與跨裝置 UI**：既有 Other Info migration 已於 V3.11.8 正式套用；本版不新增 migration。使用專用測試 Trip 核對交通／自駕須知顯示同一筆映射資料、一般／敏感角色可見性、兩頁分別排序並在 reload／另一裝置讀回保持獨立；同時驗證原生自駕 folder 項目順序及其 CRUD 不影響映射項目。尚未取得完整 UI／跨裝置實際操作證據，不以本機靜態契約驗證代替。
- [ ] **V3.11.3 Android 更新故障恢復分支待驗（低優先級）**：正常 V3.11.2 → V3.11.3 更新路徑已由使用者於 2026-11-16 實機確認通過；只保留手動「重新啟動 App」安全重試、逾時／接管失敗處理及「複製診斷資訊」分支，無故障案例時不阻擋後續版本。測試時保留診斷 JSON。狀態以《[14_專案現況總覽](14_專案現況總覽.md)》為準。

## 後續候選版本

- [x] V3.9.13：2026-09-26 正式發布完成。Cloud Translation API、專用 Translation Key、Supabase Secret 與硬性 Quota（14,000 字元／日、15,000 字元／分鐘、v2 60 requests／分鐘）均已就緒；V3.9.13 migration 與 batch session 外鍵索引已正式套用，`travel-route` v16 已部署。完整 production build、V3.9.13 專屬驗證、TypeScript、瀏覽器安全、lint、文件連結、本機 Supabase full regression 與 desktop／390×844 RC Browser 回歸均通過。正式 GitHub Pages 已發布，公開 metadata 為 3.9.13、fresh-load bundle 為 `index-w_GCmHOi.js` 且 UI 顯示 v3.9.13；發布合併提交 `bad4361`、annotated tag `v3.9.13`、gh-pages 提交 `8bd8e35` 均已推送。既有 PWA session 可能先由舊 Service Worker 載入上一版 bundle，屬正常更新接管場景；fresh-load smoke 已通過。維持既有定案範圍，不併入 BUG012／BUG032／BUG033。
- [x] V3.9.14：2026-09-27 正式發布完成。修正 Wikimedia Commons 廣泛搜尋排名與類別候選完整度；一般搜尋保留 Wikimedia `index` 相關性順位，類別搜尋納入符合歸屬條件的 CC BY-SA。完整 production build、瀏覽器安全與正式站實機回歸通過；`travel-route` v19、GitHub Pages、`origin/main` 合併提交 `e93d108` 與 annotated tag `v3.9.14` 均已發布。
- [x] V3.9.15：2026-09-27 正式發布完成。BUG012 多人帳本 Realtime 已修正，`expenses` 已加入 Supabase Realtime publication，保留 30 秒輪詢備援；兩個獨立瀏覽器頁面同 Trip 帳本新增約 1.0 秒同步、刪除約 0.65 秒同步。BUG033 個人／共用帳本文案已修正；手機照片裁切二次畫面與 modal 背景捲動鎖定已於 390×844 正式站驗證通過。發布合併提交 `278e544`、annotated tag `v3.9.15`、GitHub Pages metadata/UI 3.9.15 與 production migration 均已完成。
- [x] V3.9.16：2026-09-27 正式發布完成。USER 個人帳本本機代號流程與 BUG032 行程照片離線預載均完成實作與實機驗證；USER 首次登入設定代號、登出再登入不重複詢問、代號修改入口均通過。正式 Trip 16 張已選用照片背景預載 16/16，手機實體飛航模式切換其他日期照片正常；離線 revision 不再誤報「行程資料已有更新」，個人帳本記帳後也不再跳 alert，改為常駐本機保存／備份提醒。完整 production build、PWA、browser-security 與專屬 regression 均通過；發布合併提交 `f042593`、annotated tag `v3.9.16`、GitHub Pages `b0d637a`。

- [x] V3.9.17：正式發布完成。新增「預覽變更」，只針對行程、照片與 Trip 設定顯示變更摘要；共同清單、私人清單、領隊資訊／其他資訊維持各自即時雙向同步，共同清單分類改為手機友善原生下拉。RC2 migration 已套用正式 Supabase，RC3 雙裝置新增／刪除與 Change Journal 實機驗收均通過。正式發布提交 `781f70c`、annotated tag `v3.9.17`、GitHub Pages `321a74a`；公開 metadata 為 3.9.17，minimumSupportedVersion=3.9.17、forceUpdate=true。
- [x] V3.9.18：2026-09-29 正式發布完成。其他資訊新增／編輯表單底部改為「取消／儲存」雙按鈕，取消直接放棄未儲存內容；每日行程標題在 `MM-DD` 後新增依實際日期計算的「星期幾」，並保留既有農曆顯示。完整 production build、TypeScript、PWA、browser-security、ESLint 與文件連結驗證均通過；正式發布提交 `b9418fc`、annotated tag `v3.9.18`、GitHub Pages `e1fff43`，公開 metadata 為 3.9.18、minimumSupportedVersion=3.9.17、forceUpdate=true，採一般更新。
- [x] V3.9.19：2026-09-30 正式發布完成。長說明 3 行展開／收合、每日標題與卡片排版、登入與功能提示漸進揭露均已完成；完整 production build、lint、PWA、browser-security 與文件驗證通過。正式 source commit `c5a87a3`、annotated tag `v3.9.19` 已推送，正式站 metadata／UI 均為 3.9.19。
- [x] V3.9.20：2026-10-01 正式發布完成。其他資訊自訂子類別、草稿取消／完成、恢復預設紅字提示、統一取消按鈕樣式與手機編輯 viewport 對齊均已完成；完整 build、PWA、browser-security 與 Android PWA RC 功能驗收通過。正式 tag `v3.9.20`、GitHub Pages `2bf8a51`；RC 更新時發現的重新載入白畫面問題依 Product Owner 決策移交 V3.9.21。
- [x] V3.9.21：2026-10-01 正式發布完成。更新流程改為單次 skipWaiting，等待新版 Service Worker active／controller 接管狀態確認後才允許 reload，並維持 reload 去重與更新中按鈕鎖定；完整 production build、PWA、browser-security 與更新競態 regression 通過。V3.9.20 → V3.9.21 仍由舊版更新程式執行，因此新版流程的跨版本 Android PWA 實機驗證延後至 V3.9.21 → V3.9.22 RC。
- [x] V3.9.22：2026-10-01 正式發布完成。排序與時間重算已分離，支援「預覽新時間」、到達／離開雙欄位、交通節點略過與套用後交通時間／距離自動保存；Trip master 編輯改用 authoritative cloud snapshot 與同一 `cloudUpdatedAt` optimistic-lock 基準。RC3 實機已驗證歷史 Trip 日期修改、Trip 刪除與排序後交通自動更新／保存均通過。刪除失敗根因確認為 V3.9.17 migration 覆寫 `private.tc_broadcast_trip_data_revision()` 時漏掉 DELETE tombstone 分支，hotfix commit `0a73149` 已推送，正式 Supabase migration `20261001143042_v3922_restore_trip_delete_tombstone` 已套用並驗證刪除通過。完整 production build、PWA、browser-security、TypeScript、ESLint 與 RC3 regression 均通過。
- [x] V3.9.23：2026-10-07 依 Product Owner 指示跳過 RC 直接正式部署。修正帳本拍照返回後代記帳人重設、私人清單 Realtime stale snapshot 覆蓋 pending、帳本金額偶發無法輸入四位數以上，以及 PWA 長時間未執行後「先斷網再冷啟動」白畫面。Chrome 實際驗證帳本付款人、私人清單、8 位數金額與啟動前已 Offline 的冷啟動均通過。
- [x] V3.9.24：2026-10-07 依 Product Owner 指示直接正式部署。PWA 註冊完成／回到前景／恢復上線時主動檢查 Service Worker；補齊新版 worker 已 active、舊頁面仍由舊 controller 控制的 handoff 狀態，避免「等待新版接管 → 重試更新」循環。專項 regression、完整 production build 與瀏覽器 V3.9.23 → V3.9.24 跨版本模擬均通過；2026-10-08 再完成 PWA 真實 V3.9.23 → V3.9.24 更新回歸，確認未再出現重試更新循環；source `c7ada6c`、GitHub Pages `8b3b060`。
- [x] V3.9.25：2026-10-08 依 Product Owner 指示跳過 RC 直接正式發布。共用帳本照片同步由使用者手動啟動；線上暫時失敗每 3 秒自動重試、最多共 5 次，只重試仍失敗照片；第 5 次仍失敗即停止並等待再次手動同步。維持既有離線政策：離線不啟動照片同步，重試期間斷線立即停止，恢復連線不自行續傳。專用 regression、TypeScript、ESLint、完整 production build、PWA 與 browser-security 均已通過；手機 V3.9.24 → V3.9.25 更新實測亦通過，背景回前景可提示新版且不再反覆等待／重試更新。自用 App 維持事件觸發版本檢查，不新增定時輪詢。
- [x] V3.9.26：2026-10-09 已完成正式發布。行程公開／私人權限與受邀編輯者隔離、正規化 Other Info／共同清單同步、離線變更與資料回填均已完成；正式 migration、完整 build 與部署紀錄見《[75_V3.9.26_RC前功能驗收清單](archive/v3.9.13-v3.9.29/75_V3.9.26_RC%E5%89%8D%E5%8A%9F%E8%83%BD%E9%A9%97%E6%94%B6%E6%B8%85%E5%96%AE.md)》。
- [x] V3.9.27：2026-10-09 已完成正式發布。修正 PWA 更新接管逾時／誤報失敗，並統一共同清單退出管理同步；最低支援版本提升至 3.9.27，完整回歸與部署紀錄見《[76_V3.9.27_退出管理同步與PWA更新修正版發布紀錄](archive/v3.9.13-v3.9.29/76_V3.9.27_%E9%80%80%E5%87%BA%E7%AE%A1%E7%90%86%E5%90%8C%E6%AD%A5%E8%88%87PWA%E6%9B%B4%E6%96%B0%E4%BF%AE%E6%AD%A3%E7%89%88%E7%99%BC%E5%B8%83%E7%B4%80%E9%8C%84.md)》。
- [x] V3.9.28：2026-10-10 已完成正式發布流程。日期按鈕配色與短行程白底規則已完成實作；完整回歸與部署紀錄見《[77_V3.9.28_日期按鈕配色與發布紀錄](archive/v3.9.13-v3.9.29/77_V3.9.28_%E6%97%A5%E6%9C%9F%E6%8C%89%E9%88%95%E9%85%8D%E8%89%B2%E8%88%87%E7%99%BC%E5%B8%83%E7%B4%80%E9%8C%84.md)》。
- [x] V3.9.29：2026-10-10 已完成正式發布流程。修正三天行程配色分界：1～2 天全白，3 天以上保留首日／中間日底色與末日白底；當天或選取只增加細紅框。完整回歸與部署紀錄見《[78_V3.9.29_日期按鈕三天分界修正與發布紀錄](archive/v3.9.13-v3.9.29/78_V3.9.29_%E6%97%A5%E6%9C%9F%E6%8C%89%E9%88%95%E4%B8%89%E5%A4%A9%E5%88%86%E7%95%8C%E4%BF%AE%E6%AD%A3%E8%88%87%E7%99%BC%E5%B8%83%E7%B4%80%E9%8C%84.md)》。
- [x] V3.10.1：天氣預報與地點座標快取（2026-10-17 正式部署完成）。本機 APP 已由使用者完成實機驗收；本機 Google Places → 座標快取 → Open-Meteo → 天氣快取 → APP 顯示成功路徑已驗證。2026-10-17 直接呼叫本機共用 dispatch 函式後，pg_net HTTP dispatch 回應 HTTP 200，跨兩個行程處理 20 個去重目標，11 筆 `fresh`、9 筆 `unavailable`；本機 pg_cron 亦於 07:00 UTC 自動執行成功，對應 HTTP 200、19 筆結果（11 筆 `fresh`、8 筆 `unavailable`）。使用者回報其中一張原先無法取得天氣的卡片，在修正後重複相同複製操作便已恢復正常；依使用者決策，暫不追查該異常根因，若正式上線後再次發生再依新證據除錯。`OPEN_METEO_HTTP_503` 與 unavailable 保留為測試觀察，不擴大排查、不宣稱所有目標均成功；此項依使用者決策暫不阻擋 RC 準備。已刪除本機測試行程 `weather-rc-test-trip`、跨行程 fixture `weather-rc-cron-multitrip-fixture`，並清除 8 筆不再被有效行程引用、無有效租約且尚無天氣資料的空白快取占位列。正式部署已於 2026-10-17 完成：六筆 migration、Vault／Edge Function secrets、weather-forecast、Cron 排程與 GitHub Pages V3.10.1 均已部署；公開 metadata 已驗證。正式資料庫目前沒有符合未來 10 天條件的天氣卡片，因此真實單卡／跨行程端到端驗收待有合資格資料後補驗；備份 dump 已建立但尚未還原演練，develop 原始碼尚未 commit/push。完整規格及交接見《[79_天氣預報功能規格草案](79_天氣預報功能規格草案.md)》與《[80_V3.10.1_天氣功能開發交接](archive/v3.10.1-v3.10.7/80_V3.10.1_%E5%A4%A9%E6%B0%A3%E5%8A%9F%E8%83%BD%E9%96%8B%E7%99%BC%E4%BA%A4%E6%8E%A5.md)》。
- [x] V3.10.2：天氣更新問題修正版已於 2026-10-18 完成發布。使用者確認本機 APP 天氣取得正常；安全診斷碼、前端 60 秒函式逾時與批次回應收斂已部署。正式 migration history 確認本機／遠端全部一致；`weather-forecast` Edge Function 已部署，GitHub Pages 最終 `gh-pages` commit `2db7677`，公開 metadata 已驗證為 3.10.2、首頁 HTTP 200；最終 `develop`／`main` commit 為 `ba3ee6b`。正式真實行程單卡／跨行程補驗仍待有合資格資料後進行。完整證據見《[84_V3.10.2_正式發布前核准清單](archive/v3.10.1-v3.10.7/84_V3.10.2_%E6%AD%A3%E5%BC%8F%E7%99%BC%E5%B8%83%E5%89%8D%E6%A0%B8%E5%87%86%E6%B8%85%E5%96%AE.md)》與《[83_V3.10.2_天氣更新問題診斷與修正範圍](archive/v3.10.1-v3.10.7/83_V3.10.2_%E5%A4%A9%E6%B0%A3%E6%9B%B4%E6%96%B0%E5%95%8F%E9%A1%8C%E8%A8%BA%E6%96%B7%E8%88%87%E4%BF%AE%E6%AD%A3%E7%AF%84%E5%9C%8D.md)》。
- [x] V3.10.3：2026-10-18 已完成發布。PWA 更新流程在新版 worker 已 active 但 controller 尚未接管時只進入 ready-to-reload，禁止直接 reload、提前寫入已更新版本或無限重試；天氣鏈路補上安全診斷碼／opaque trace ID，並明確區分授權、地點座標、Open-Meteo、租約、天氣快取與 UI 顯示階段。`develop`／`main` 發布 commit 為 `ec47520`，annotated tag 為 `v3.10.3`，`weather-forecast` ACTIVE version 4，GitHub Pages commit 為 `ac2722f`，公開 metadata 為 3.10.3。正式真實行程單卡／跨行程端到端驗收仍待有合資格資料後進行。詳見《[85_V3.10.3_PWA接管與正式天氣診斷修正](archive/v3.10.1-v3.10.7/85_V3.10.3_PWA%E6%8E%A5%E7%AE%A1%E8%88%87%E6%AD%A3%E5%BC%8F%E5%A4%A9%E6%B0%A3%E8%A8%BA%E6%96%B7%E4%BF%AE%E6%AD%A3.md)》。
- [x] V3.10.4：2026-10-18 完成發布。修正正式天氣 Edge Function 請求逾時無回應、天氣批次失敗丟失結果，以及 V3.10.2 未隨後續前端部署出現在版本歷史的問題。`develop`／`main` 發布 commit 為 `a1fd7bd`，annotated tag 為 `v3.10.4`，`weather-forecast` ACTIVE version 5，GitHub Pages commit 為 `1f7ddb4`；公開 metadata／首頁 HTTP 200，bundle 已確認包含 3.10.2、3.10.3、3.10.4，CORS／未授權邊界 smoke 通過。正式真實行程單卡／跨行程端到端驗收仍待有合資格資料後進行。詳見《[86_V3.10.4_天氣逾時與版本歷史修正版發布前核准清單](archive/v3.10.1-v3.10.7/86_V3.10.4_%E5%A4%A9%E6%B0%A3%E9%80%BE%E6%99%82%E8%88%87%E7%89%88%E6%9C%AC%E6%AD%B7%E5%8F%B2%E4%BF%AE%E6%AD%A3%E7%89%88%E7%99%BC%E5%B8%83%E5%89%8D%E6%A0%B8%E5%87%86%E6%B8%85%E5%96%AE.md)》。
- [x] V3.10.5：已作為目前正式基準完成 source commit／tag `da2977c`／`v3.10.5`；修正正式 weather-forecast CORS 白名單遺漏 `x-travel-companion-client-id`。3.10.6 RC 的公開 smoke 仍須重新核對，不以本機 Git 證據代替。
- [x] V3.10.6：2026-10-18 完成正式發布。RC 實機確認第一天／最後一天互相複製、可預報範圍與超過 10 天不提供預報；正式 `main`／`develop`／tag 均為 `39521fc`／`v3.10.6`，GitHub Pages `95c00eb`，`weather-forecast` ACTIVE version `7`，公開 metadata／首頁／bundle、CORS 與未授權邊界 smoke 通過。本版未修改 migration、正式資料或 secrets。完整紀錄見《[89_V3.10.6_RC驗證與發布紀錄](archive/v3.10.1-v3.10.7/89_V3.10.6_RC%E9%A9%97%E8%AD%89%E8%88%87%E7%99%BC%E5%B8%83%E7%B4%80%E9%8C%84.md)》。
- [x] V3.10.8：2026-10-21 正式發布。修正天氣歷史資料提示、到達時間過期後的終止快取與重複請求、天氣狀態浮動視窗點擊外部關閉，以及目的地時區名稱。完整 build、專用天氣／時區回歸、TypeScript、Deno check、排除 `.worktrees/timezone-fix` 後的完整 ESLint 與公開資產 smoke 通過；`main`／`develop`／tag `v3.10.8` source commit `bf9a708`，GitHub Pages commit `c83de22`／workflow `39577860641`，`weather-forecast` ACTIVE version 14。本版未修改正式 DB／migration／Secrets；真實行程 UI／端到端驗收待使用者完成。詳見《[101_V3.10.8_正式發布紀錄](101_V3.10.8_正式發布紀錄.md)》。
- [x] V3.10.7：2026-10-20 正式發布完成。除 DEV 安全硬阻擋、Open-Meteo 來源網址／舊快取 fallback、天氣 lease 回寫精度修正外，新增目的地當地日期與到達時間資格判斷。正式網站台灣、日本兩筆實機測試通過；三個新座標地點 D1–D5 共 15 個日期成功取得天氣。完整 build、時區回歸、天氣契約、ESLint、Deno check 與公開資產 smoke 通過。正式 migration `20261019180000_v3107_weather_release_precision_fix.sql` 已套用，`weather-forecast` ACTIVE version 13；`develop`／`main`／tag `v3.10.7` 指向 `bdd6e01`，GitHub Pages `29e95ff`，workflow `39289021173` 成功。完整結案見《[91_V3.10.7_RC驗證與發布紀錄](archive/v3.10.1-v3.10.7/91_V3.10.7_RC%E9%A9%97%E8%AD%89%E8%88%87%E7%99%BC%E5%B8%83%E7%B4%80%E9%8C%84.md)》、《[92_V3.10.7_多日天氣快取回寫追查計畫](archive/v3.10.1-v3.10.7/92_V3.10.7_%E5%A4%9A%E6%97%A5%E5%A4%A9%E6%B0%A3%E5%BF%AB%E5%8F%96%E5%9B%9E%E5%AF%AB%E8%BF%BD%E6%9F%A5%E8%A8%88%E7%95%AB.md)》與《[93_天氣目的地時區判斷修正紀錄](93_天氣目的地時區判斷修正紀錄.md)》。
- [ ] V3.12.0：建立完整 build 的驗證群組與耗時基線，整併驗證入口與失敗報告，不縮減 release build；既有 V3.9.3 總啟動量測已確認存在，本版不重複新增程式內埋點。V3.9.24 的 Service Worker 真實跨版本更新驗證已完成，不再列為本版驗證債。
- [ ] V3.12.1：沿用既有總啟動量測，分段量測離線冷啟動約 30 秒的 Service Worker、navigation、session、Trip 快取、localStorage、IndexedDB 與首個可操作畫面瓶頸，再依證據決定是否修正；不新增遠端 telemetry。
- [ ] V3.12.2：以 loopback fixture 與瀏覽器／viewport 模擬建立零費用 Playwright 響應式回歸基礎。
- [ ] V3.12.3：整理照片功能模組、型別邊界與按需載入，不新增圖庫來源。

> 原 V3.11.0 使用紀錄重新評估已依 Product Owner 2026-11-02 決策解除追蹤、歸入歷史並暫不開發；現行 V3.11.0 建議改由新增 TRIP Excel 建立功能承接，兩項工作互不相關。

## 目前待修與待驗

- [x] **異常旅程資料修復：已結案（2026-11-26；OpenChatX Goal：`travel-companion-trip-data-repair`）**：日本九州 `group-tour-2026-10` Static Seed 已更新為 5 天／31 張卡片／31 個唯一 UUID、25 張卡片具 Place ID（21 個唯一值）、17 張封面 metadata、21 筆 Checklist、12 個 Other Info folders，並保留 `isPublic=false`。沖繩 `free-travel-2026-01` 已由 Static Seed 改為 Dynamic DB 路由；正式 DB 35 張卡片 UUID 經既有 Lease／RPC 寫入並讀回確認 35/35（version 1→2），participants／Email map 僅保留 Howard、Carol，Brian、Dora 依使用者指示不恢復。2026-11-26 使用者最新實機驗收確認：九州及沖繩均可新增、刪除、編輯卡片；共用資料、私人資料、其他資料及帳本均正常恢復；九州景點照片正常顯示。資料修正 commit `a42a622`、文件紀錄 commit `ebb4adf` 已推送 develop／main；同版本 V3.11.6 Pages 部署 commit `e399450` 已完成。正式資料備份與候選資料保留於本機 `tmp/seed-repair-candidates/`，未提交 Git。四國相關正式旅程及 fixture 均未觸碰。

- [x] **V3.11.6 Android standalone PWA 實機更新接管：PASS（2026-11-26）**：使用者於 Android 已安裝 standalone PWA 實際確認可正常下載更新、等待更新、更新完成後自動重啟 PWA；重啟後正確顯示更新完成提示、最新正確版本資訊及對應內容。依產品端到端結果判定唯一待驗通過，V3.11.6 本項驗收結案。
- [x] **V3.11.5 正式發布（ADR-001／ADR-002）**：Trip-level Lease 已統一「管理卡片／編輯旅程」兩入口，使用者於 2026-11-24 回報人工 UI 驗收通過，對應自動化與 build 證據通過；ADR-002 Preview／Journal 舊機制拆除及卡片操作穩定性修正已完成。ADR-001 四筆正式 migration 與 ADR-002 migration `20261122140000_adr002_remove_trip_change_preview_journal` 均已在正式 Supabase ledger 確認。ADR-002 遷移前 `trip_change_journal` 457 筆備份已在隔離資料庫 457／457 還原並逐列 checksum 相同，正式 migration 已套用；Git `main` merge、annotated tag `v3.11.5`、GitHub Pages 部署與公開資產 smoke 均完成。完整發布證據見《[14_專案現況總覽](14_專案現況總覽.md)》及《[archive/07_版本更新紀錄](archive/07_版本更新紀錄.md)》。

- [x] V3.10.6／V3.10.7 天氣跨日與多日快取異常：已由 V3.10.7 的 lease 回寫精度修正及目的地當地時間判斷修正處理；三個新座標地點 D1–D5 共 15 個日期，以及台灣、日本正式網站驗收均通過。若未來再次發生，依新 trace 與最新資料重新診斷，不沿用舊 dump 推定。歷史線索見《[90_DEV安全阻擋與天氣來源問題診斷](90_DEV安全阻擋與天氣來源問題診斷.md)》與 V3.10.7 結案文件。
- [x] Open-Meteo `source_url` migration `20261018100000_v3101_weather_source_url.sql`：已完成正式部署與版本一致性檢查；既有舊快取不自動補寫 `source_url`，需在線上重新成功取得天氣後驗證新來源網址。
- [ ] 正式天氣端到端驗收：使用真實行程完成單卡與跨日／複製情境，確認成功更新後 `source_url` 含正確座標與日期，舊快取缺欄位時不會連到錯誤首頁；若再次 unavailable，保存 `diagnostic_code`、`trace_id` 與 Edge Logs 證據。對應診斷紀錄：《[90_DEV安全阻擋與天氣來源問題診斷](90_DEV安全阻擋與天氣來源問題診斷.md)》。
- [ ] Supabase Advisor 安全複查：重新取得最新掃描結果，確認 `weather_daily_forecasts`／`weather_place_coordinates` 的 RLS 存取邊界、三個 `SECURITY DEFINER` 函式的呼叫範圍與 `EXECUTE` 權限、`pg_net` schema 位置及 Auth 洩漏密碼防護；逐項標記仍存在／已修正／接受風險／需決策。先只做證據與設計評估，未經明確授權不修改正式權限、schema 或 Auth 設定。來源：《[90_DEV安全阻擋與天氣來源問題診斷](90_DEV安全阻擋與天氣來源問題診斷.md)》。
> Weathernews 外部連結已納入 V3.10.10 並完成開發；Product Owner 於 2026-11-02 決策解除追蹤。未來若使用時出現具體問題，再依案例個別提案，不保留此項待辦。

- [x] BUG012（V3.9.15）：多人帳本 Realtime 即時同步已完成；`expenses` Realtime publication、事件後重新抓取與 30 秒輪詢備援均已驗證。
- [x] BUG033（V3.9.15）：個人／共用帳本文案條件已修正；只有共用帳本且存在其他成員可代記帳時顯示提示。
- [x] Mobile Crop UI（V3.9.15）：手機照片裁切二次畫面已改為滿高 modal，裁切區限制垂直尺寸、縮放控制不橫向溢出、確認操作保持可見，且開啟照片 modal 時底層行程頁不再跟著捲動。
- [x] USER Personal Alias（V3.9.16）：ROLE.USER 個人帳本代號本機儲存、首次必填、同 Email 再登入沿用與 USER 專用修改入口已完成；實際 USER 首次登入設定、登出再登入不二次設定、代號修改入口均驗證通過。正式站 super_admin 亦確認不顯示該入口。
- [x] BUG032（V3.9.16）：已完成 RC 實作與正式站 cache smoke。Trip 在線載入後只預載目前行程卡片已選用照片；正式 Trip 16 張照片已預載 16/16，未先開啟的 D4 兩張照片在 CDP 離線網路下皆 Cache hit 200 且 WebP 640×640 解碼正常；實體飛航模式亦確認切換其他日期仍可看到照片。Service Worker 遠端檔案確認為 CacheFirst、總上限 250 張；照片更換與 Trip 刪除／撤權清理契約已納入 regression。
- [x] Offline Revision Notice（V3.9.16）：已修正離線或 revision/access 檢查失敗時將「無法確認遠端」誤設為 `available` 的問題；離線不再新增「行程資料已有更新」通知，既有已確認通知維持，恢復連線後再重新檢查。
- [x] Personal Book UX（V3.9.16）：個人帳本每筆記帳成功後不再跳出 alert；帳本頁固定顯示「個人帳本僅儲存在此裝置」、備份風險說明與「個人帳本・僅存本機」標籤。
- [ ] **舊功能風險導向回歸（V3.11.4 完成後另排）**：補驗近期回歸未直接覆蓋的角色／歷史唯讀與撤權、路線付費 API／正式 OAuth／Android 外部開圖、單日／多日複製，以及離線／pending／跨裝置組合。此為跨版本回歸，不阻擋目前 V3.11.4 P0；iOS 不列入既定清單，除非有實際使用者回報再重新立案。

## 區段預報 V1 已完成與部署後回歸

- [x] **區段預報 V1／V3.11.7 正式發布完成（2026-11-26；Accepted 決策：[ADR-003](decisions/active/ADR-003-weather-interval-forecast.md)）**：A／B／C 全數 PASS，證據見《[112_區段預報P0技術驗證與實作前檢查紀錄](112_區段預報P0技術驗證與實作前檢查紀錄.md)》§7.4。V3.11.7 已完成 develop／main 推送、annotated tag、正式 migration `20261117140000_weather_interval_forecast_cache`、`weather-forecast` Edge Function ACTIVE v16、GitHub Pages 部署及公開 smoke。正式登入 Session 的使用者天氣刷新與 Android standalone PWA 更新接管實機回歸仍待完成；未取得真實 Session／實機證據前不得標記 PASS。

## 待定案功能

- [x] **V3.11.0：新增 TRIP Excel 建立功能（2026-11-13 正式發布完成；正式 Supabase Migration、GitHub Pages 與公開 smoke 均通過；真人 Recovery／IM09／IM10 為發布後觀察）**：屬使用者可感知的 MINOR 主要功能。2026-11-03 最新定案採 A 流程：新增 TRIP 時選擇「Excel 建立」或「手動新增」，Excel 直接建立新 TRIP，不支援既有 TRIP 卡片匯入／覆蓋。V1 固定兩張工作表：可見「新增 TRIP」是唯一使用者填寫頁面；隱藏「系統設定」專供系統保存範本 metadata，不增加使用者需填寫的業務欄位。TRIP 基本資料僅「TRIP 名稱」「出發日期」兩個必填欄位，位於卡片資料表上方。卡片欄位為「第幾天」「開始時間」「行程名稱」「類別」必填，「結束時間」「描述」選填；類別維持必填，使用 Excel 下拉選單，固定選項為交通、住宿、景點、餐飲、自駕、其他，匯入端仍須重新驗證。旅程天數不輸入，依有效卡片最大「第幾天」推導 1–30 天，中間無卡片的日子仍建立空白日。參與者使用資料庫權威預設名單；不額外指派編輯者；公開、農曆、旅程型態等其他設定全部沿用目前新增 TRIP 系統預設。幣別沿用系統當下新增 TRIP 表單預設代碼與符號，不固定 TWD；預覽顯示共用 `DEFAULT_TRIP_CURRENCY` 代碼與符號，並以提醒文案告知此值非由 Excel 讀取、應依旅程目的地留意；不要求手動勾選或確認。Excel 不提供地點／地址欄位，不觸發地圖搜尋、天氣或路線；建立後如需地點由使用者在 App 內自行設定。只有 Super Admin 可匯入，採三層保護：第一層 UI 僅顯示 Super Admin 入口；第二層確認提交時自動檢查當下 Supabase Session／登入帳號／線上狀態（必要時正常更新 Session，不再次啟動 Google OAuth）；第三層 Excel 專用 RPC 依 JWT、`auth.uid()` 與資料庫權威角色最終核對 Super Admin。前端 Session 或角色快取不得取代 RPC。僅線上整批雲端建立成功後更新本機快取／UI，結果不明須核對，不得本機單獨建立或誤報成功。同步沿用既有 Trip workspace reconciliation，不增加 `trips` Realtime 訂閱或新同步子系統。範本版本、欄位嚴格驗證、整批建立完整性、離線／逾時處理及系統欄位排除納入驗收。固定版型草案為「新增 TRIP」TRIP 區 A1:B3、卡片標題 A6:F6、資料自 A7:F 起；「系統設定」A1 為識別標題、A2:B2 保存 `template_version=1`，且必須維持隱藏。ExcelJS 4.4.0 可原生讀寫工作表及 hidden 狀態；`docProps/custom.xml` 缺少原生 API，不採用，`contentStatus` 語意不適合作為專用範本版本欄位，也不採用。正式 V1 範本與欄位契約檔已建立：`docs/templates/AI新增TRIP標準範本_V1.xlsx` 及 `docs/templates/AI新增TRIP標準範本_V1_欄位契約.md`。範本固定兩張工作表；「新增 TRIP」A1:B3 為 TRIP 基本資料、A6:F6 為卡片標題、A7:F1006 提供 1,000 列資料驗證；類別清單位於同表隱藏 I1:N1，E7:E1006 引用該範圍；「系統設定」hidden，A1/A2/B2 metadata 精確且 B2 為字串。正式範本本身已在 ExcelJS 4.4.0、LibreOffice 25.2.7.2 headless 獨立 UserInstallation profile、Microsoft Excel 2010（14.0.7015.1000）獨立 COM instance 開啟另存後，由 ExcelJS 重新讀回，確認工作表、metadata、隱藏輔助欄及下拉清單引用保留。測試檔均在 `%TEMP%`，未操作使用者既有活頁簿；此結果僅涵蓋上述版本組合，不代表其他 Office 版本或線上版相容性。V1 不新增每次匯入快照，也不承諾成功後一鍵復原。**歷史進度（2026-11-05 追加唯讀盤點與本機檢查）**：階段 0 的兩工作表 metadata 架構、ExcelJS／LibreOffice／Microsoft Excel 2010 隔離 round-trip、正式範本與欄位契約文件均已完成；階段 1 的資料映射／權限邊界核對已完成，Excel 專用 RPC migration 已套用公司端 local V5，部分成功建立、冪等與 rollback 真實 PostgreSQL 案例已通過。Parser 專項、RPC 靜態檢查及 portable Excel RPC dataset 驗證本次均通過；local migration list 確認 `20261103150000` 已套用。管理員與非管理員 RPC 權限拒絕測試均已由使用者確認先前通過，不再列為待測或要求重跑。併發同 request 測試尚未執行；既有寫入型 RPC runner 已移除 Git 工作樹必須乾淨的限制，後續可在保留其他未提交變更的情況下執行，但仍須維持 loopback-only、本機 Super Admin JWT 與測試資料隔離規則。此處為 2026-11-05 歷史進度，已由後續實作與 2026-11-13 發布策略更新；目前版本狀態、觀察項目及發布前剩餘工作以 `docs/02_產品開發路線圖.md` 的 V3.11.0 更新與 `docs/81_AI每日行程卡片Excel匯入規格草案.md` §12.1／§12.11 為準。僅公司端 local V5 有既有 migration／測試資料，今天沒有新增／刪除資料，也未操作遠端正式 DB；commit/push、合併及發布不在目前授權內。** 規格與實際進度見《[81_AI每日行程卡片Excel匯入規格草案](81_AI每日行程卡片Excel匯入規格草案.md)》。



## 跨版本品質改善計畫（未排程）

- [ ] **正式 PWA 網路行為自動鑑測與 AI 診斷（文件 110）**：規格已定案，但正式鑑測執行時間未定，不納入目前產品版本發布排程。2026-11-13 已完成唯讀工具初步檢查，尚未通過完整穩定性驗收：Open Browser Use 基本操作可用但跨 session 分頁接管有限制；Open Computer Use 僅完成唯讀狀態檢查；Node.js/CDP 持續 Network／WebSocket 事件採集能力仍未證明。下一步只需確認專用受控瀏覽器的可持續 CDP WebSocket endpoint，未通過前不得開始正式 T01–T06。正式鑑測每次開始前，必須核對 GitHub 最新正式 Tag／Commit 與部署 PWA 實際載入版本，並取得 Product Owner 確認。AI 診斷採規則引擎先判斷、AI 再對照原始碼，並區分已確認問題／高度疑似問題／證據不足、需要複測；正常 Realtime 與編輯鎖心跳不得單憑持續網路活動誤判。完整規格與工具驗證紀錄見《[110_正式PWA網路行為自動鑑測與AI診斷計畫](110_正式PWA網路行為自動鑑測與AI診斷計畫.md)》§15。

## Bug 與跨版本改善

- BUG007 已於 2026-10-30 解除：確認現行帳本已依記帳日期分頁、日期由新到舊，同日內依建立時間由新到舊；使用者可自行補登日期，不需要程式修正。解除依據與歷史保留方式見《[03_Bug修正紀錄](03_Bug修正紀錄.md)》。
- [x] V3.9.22 產品規則與主要 UI 已完成定案；全日時間預覽、受影響路線重查、跨午夜停止條件與 API 成本控制原則已納入正式規格。V3.9.21 PWA 更新修復完成前不展開實作。
- [ ] 收集帳本附件管理的具體問題與頻率，再決定功能範圍。
- [ ] 依資料特性評估將保守聯集合併導入其他資訊與外幣換算，不共用單一合併策略。
- [x] V3.9.17 Change Journal 第一版範圍已定案並進入實作：按鈕文案為「預覽變更」、頁面標題為「變更摘要」；只顯示分類與數量，不做完整細節差異。
