# ADR-005-S2：PWA 接管動態證據與失敗快照 — 階段紀錄

- **所屬 ADR：** [ADR-005：PWA 接管執行過程記錄及後續改善判定](ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md)
- **狀態：** S2 EXIT PASS（2026-11-30）
- **建立日期：** 2026-11-30
- **目前 Step：** S2 — 最小 page-side 動態驗證與真實瀏覽器 Service Worker integration
- **範圍限制：** 本階段未修改產品程式、未新增診斷埋點／message contract／ACK；未改 timeout、reload owner、skipWaiting 次數或接管政策；未執行正式 build、deploy、commit、push 或正式資料庫操作。
- **唯一 Next Step：** S3 — 依 S1／S2 證據判定現有 localStorage 是否足以保存跨 reload marker 與診斷事件；優先判斷是否可維持現況，不預設新增儲存架構。

## 階段目標與 Exit

以最小測試取得 page-side 控制流程及真實瀏覽器 Service Worker 訊息派送、Worker lifecycle、controller 接管證據；對無法直接觀測的部分標明限制。S2 Exit 要求分辨呼叫端完成、Worker 接收／執行、controller 接管及 reload 後版本確認。

## 執行紀錄

### 2026-11-30 — 專案狀態與測試入口核對

**環境／來源：**
- Repository：`D:\Project\Travel-Companion`
- Branch：`develop`；起始 HEAD：`0f9d2bbf4c2babf51ab7cec9baf6cb1e382c6e47`；fetch 後與 `origin/develop` ahead／behind 均為 0。
- 起始及結束工作樹均存在非 ADR-005 的使用者既存修改；本輪未覆寫或 stage 任何既存修改。
- 公司主機：`TPEPC-TM7503-01`／`NICE-GREEN`；執行 Node 測試時在同一程序將 `C:\nvm\v22.23.2` 放到 PATH 前端，Node `22.23.2`、npm `10.9.8` 已驗證。未使用 OpenChatX runtime Node `22.18.0` 執行專案測試。

**測試入口盤點：**
- `package.json` 已有 `verify:v3924-update-handoff`、`verify:v31011-pwa-reload-confirmation`、`verify:v3913-update-race` 及 `verify:pwa-update-policy`。
- Repository 未找到 Playwright／Puppeteer／Vitest 設定或既有 Service Worker integration runner。
- 現有兩支 PWA verifier 的主體為 source assertions／helper assertions；它們不能單獨證明 React hook 真正執行 reload，也不能證明 Worker message dispatch。
- 原本開啟中的 Vite dev server（5174）沒有 Service Worker registration／controller；不可作為真實 Worker integration 測試入口。
- 既有 `dist` 透過 `npm run preview -- --host 127.0.0.1 --port 4179 --strictPort` 啟動後，可在 Chrome 成功註冊 `sw.js`，取得 activated Worker 及 controller。該站台由現有 build 產物供應，未改動 repository 內容。

### 2026-11-30 — Page-side 最小動態驗證

**執行命令（Node 22.23.2）：**
- `node --experimental-strip-types --no-warnings scripts/verify-v31011-pwa-reload-confirmation.mjs`
- `node scripts/verify-v3924-update-handoff.mjs`
- 動態呼叫 `hasStableActivatedReplacement`，執行 4 組狀態組合。

**結果：PASS（限定範圍）。**
- V3.10.11 新頁面啟動確認／pending version source-helper assertions 通過。
- V3.10.7 主動更新與 handoff regression source assertions 通過。
- `hasStableActivatedReplacement` 4 組動態情況通過：
  1. active 為 replacement、waiting/installing 均空：true。
  2. waiting 仍存在：false。
  3. installing 仍存在：false。
  4. active 仍為舊 Worker：false。

**限制：** 以上不能證明 React hook 真正呼叫 `window.location.reload()`、不能證明跨 document 的 localStorage marker 清除／保留結果，也不能取代真實 Worker lifecycle。

### 2026-11-30 — 真實瀏覽器 Service Worker integration

**環境：** Chrome managed browser；Vite preview，`http://127.0.0.1:4179/Travel-Companion/`；原始 build bundle 顯示 v3.11.13。為取得第二個 Worker，透過本機隔離測試伺服器提供暫存 Worker 腳本副本；只在系統 Temp 目錄操作，沒有修改 repository 的 `dist` 或其他工作樹檔案。第一版 Worker hash 與第二版不同，第二版只附加測試註記，不改 handler 行為。

**直接觀察流程：**
1. 原 Worker 為 activated，且 `navigator.serviceWorker.controller` 指向原 Worker。
2. 第二個 Worker 安裝後，registration.waiting 為該 Worker，狀態為 installed。
3. 頁面對該 waiting Worker 發送一次既有格式 `{ type: "SKIP_WAITING" }`。
4. 約 10 ms 後觀察到新 Worker state 變為 activating。
5. 約 11 ms 發生 `controllerchange`，controller 指向新 Worker。
6. 約 1.29 秒後新 Worker 為 activated、`registration.active` 指向新 Worker、controller 亦指向新 Worker；舊 Worker 為 redundant；waiting/installing 均清空。

**結果：PASS — 桌面 Chrome 真實瀏覽器 Worker message dispatch／handler 導致接管及 controller lifecycle。**

**證據界線：**
- `postMessage()` 返回只代表頁面端發送呼叫返回；Worker message handler 是否執行是依 subsequent activating／controllerchange／activated lifecycle 變化間接證明，沒有 Worker 端直接 ACK 或持久化 log。不得將它表述為取得 Worker 端訊息回覆。
- 此 integration 使用瀏覽器原生 Service Worker lifecycle，非 mock；但不是 Android standalone。
- 有限測試站台嘗試曾遭遇臨時 base path／CORS／測試支架錯誤；已改用既有 preview 同 origin 的第二 Worker 版本完成接管測試。沒有將前述測試支架錯誤判成產品 bug。

### 2026-11-30 — Reload 前 marker 與新 bundle version match／mismatch

**隔離版本：** A bundle `3.11.13`；B bundle `3.11.14`。兩份 build 由既有 `dist` 複製至系統 Temp；B 僅在副本修改編譯後版本常數、`app-version.json` 與 Workbox precache revision，沒有修改 repository 檔案。測試站台 CSP 限制 `connect-src 'self'`，不連 Supabase；測試結束後已清除 Service Worker、Cache Storage、LocalStorage／SessionStorage、關閉分頁並刪除暫存目錄。

**實際 App 更新流程：PASS。**
1. A bundle `3.11.13` 讀取 B metadata `3.11.14`，在隔離環境顯示 App 原生「立即更新」入口。
2. 點擊原生更新按鈕後，實際執行 `useAppUpdate.update()` 與 Workbox `updateServiceWorker(false)`；不是手動呼叫 Worker message。
3. 診斷事件順序：`update-start` → `worker-update-check-complete`（37ms）→ `worker-ready-result`（ready=true）→ `handoff-wait-start` → `skip-waiting-requested` → `skip-waiting-call-resolved`（11ms）→ expected Worker `activating` → `controllerchange`（controller 指向 expected Worker）→ expected Worker `activated` → `handoff-controlled`／`handoff-result=controlled`（約 1.065s）。
4. 新 document 實際載入 B bundle `3.11.14`。新 document 的 `confirmPendingUpdateForCurrentBundle()` 成功確認後，pending marker、reload-attempt marker 與 manual-recovery session marker 均清除；seen app version 更新為 `3.11.14`。
5. 此結果同時證明 `skip-waiting-call-resolved` 不是 handoff 成功條件；必須等到 expected Worker activated 且 controller 指向 expected Worker，才會進入 reload。

**Mismatch 動態驗證：PASS。**
- A bundle `3.11.13` 帶入 pending／reload-attempt target `3.11.14` 後 reload，實際新 document 仍為 `3.11.13`；pending marker 與 reload-attempt marker 保留，seen version 不變，manual-recovery marker 亦保留。
- 將同一隔離 origin 切換至 B bundle `3.11.14` 再 reload，target match 後 pending／reload-attempt／manual-recovery marker 清除，seen version 更新為 `3.11.14`。
- marker match／mismatch 的新 document 判斷由實際 React hook mount 執行；marker 值以 `reloadOnce()` 寫入的既有 key／target 格式建立。另有上方原生 App 更新流程實際證明 reload 前 marker 寫入及 reload 後成功清除。

### 2026-11-30 — Handoff timeout 與 manual recovery 狀態快照

**隔離失敗 fixture：** B Worker 的 message handler 保留既有 `SKIP_WAITING` message type，但測試副本刻意不呼叫 `self.skipWaiting()`；Worker 腳本經 Node syntax check 通過。B metadata target／minimum supported version 設為 `3.11.15`，A bundle 維持 `3.11.13`。此 fixture 只用來產生可重現的 no-activation 情境，不代表產品 Worker 有此行為。

**第一次 handoff timeout：**
- `skip-waiting-requested` 後 1ms 記錄 `skip-waiting-call-resolved`；但沒有 expected Worker activating／activated 或 controllerchange。
- 15,350ms 後 `handoff-timeout`／`handoff-result=timeout`。
- timeout snapshot：active 舊 Worker=`activated`；controller 舊 Worker=`activated`；waiting／expected Worker=`installed`；installing=`null`；`activeIsExpected=false`、`controllerIsExpected=false`。
- pending target marker 保留為 `3.11.15`；reload-attempt marker 未寫入；頁面仍為 A bundle `3.11.13`。

**一次 manual recovery：**
- 點擊原生「重新啟動 App」後，`manual-recovery-start` 記錄 current `3.11.13`／target `3.11.15`；sessionStorage recovery count 設為 `1`。
- 再次執行更新流程，`skip-waiting-call-resolved` 仍立即完成（0ms），Worker 仍停在 installed/waiting，active／controller 仍為舊 Worker；第二次 `handoff-timeout` 在 15,239ms 發生。
- pending target marker 仍保留；reload-attempt marker 為空；沒有 reload。
- 再點一次「重新啟動 App」被既有 recovery count 上限阻止，顯示「本次已完成一次手動恢復嘗試」；診斷事件數維持 19，沒有啟動第三次接管嘗試。

**證據界線：** `skip-waiting-call-resolved` 只代表頁面端 Workbox Promise 完成，不代表 Worker 已執行 `skipWaiting()`。成功案例由 Worker activating／activated、controllerchange 及 handoff-controlled 間接證明 Worker handler 已生效；失敗 fixture 沒有 Worker ACK，故 Worker 是否收到但忽略訊息，或訊息未抵達，仍不可直接區分。此不可觀測點明確保留為限制，未新增 ACK／message contract。

## S2 證據判定表

| 驗證項目 | 結果 | 證據／限制 |
|---|---|---|
| Page-side replacement policy | PASS | 既有 helper 四組動態狀態案例 |
| Page-side handoff／reload source policy | PASS | 既有 V3.10.7／V3.10.11 verifier；另由 App 原生更新入口實際觸發 reloadOnce |
| 真實瀏覽器 Worker message／handoff | PASS（桌面 Chrome） | 實際 App 流程：installed/waiting → SKIP_WAITING → activating → controllerchange → activated |
| `skip-waiting-call-resolved` 與 Worker handoff 的差異 | PASS | 成功／no-op 失敗兩種 fixture 均顯示 Promise 可先 resolved；只有 Worker lifecycle／controller 確認代表接管 |
| Worker 端直接收訊／skipWaiting 結果回報 | UNAVAILABLE | 無 Worker ACK；成功時由 lifecycle 間接證明 handler 生效，失敗時無法區分訊息未抵達或收到後未執行 |
| Reload 前 marker 與新 document target bundle match／mismatch | PASS | 真實 App 更新流程跨 A `3.11.13` → B `3.11.14`；另驗證 mismatch 保留 marker、match 清除 marker |
| Timeout 至 recovery 的動態快照 | PASS | 實際 hook timeout 15,350ms；一次 manual recovery 再 timeout 15,239ms；第二次 recovery 被 count 上限阻止 |
| Android standalone 更新與重啟連續性 | NOT TESTED | 屬 ADR-005 S5 實機驗收，不由桌面 Chrome 替代 |

## S2 Exit 與下一步

1. **S2 EXIT PASS（2026-11-30）。** 已用測試證據區分頁面端 Promise 完成、Worker lifecycle 是否實際前進、controller 接管與 reload 後 bundle version 確認；timeout／manual recovery 也取得 registration／worker／controller 狀態快照。
2. Worker 端沒有直接 ACK，因此不能直接判定失敗案例的 message 是否抵達；此不可觀測性已明確記錄，不以 `skip-waiting-call-resolved` 冒充 Worker 收訊或執行成功。
3. **唯一 Next Step：S3** — 依 S1／S2 證據判定現有 localStorage 是否足以保存 pending／reload marker 與診斷事件，並決定維持現況或提出最小改善方案。S3 不授權程式修改。
4. Android standalone 成功／失敗／timeout recovery／重啟連續性仍列為 S5 最終實機驗收；不以桌面瀏覽器替代。
5. 不新增 ACK／message contract，不修改 timeout／reload owner／skipWaiting 政策，不改遠端資料，不 commit／push／deploy。

**目前判定：S2 EXIT PASS；未進入程式修改。**
