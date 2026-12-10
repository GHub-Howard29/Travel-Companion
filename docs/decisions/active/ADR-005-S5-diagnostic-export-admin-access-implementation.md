# ADR-005-S5：診斷匯出與管理者入口實作 — 階段紀錄

- **所屬 ADR：** [ADR-005：PWA 接管執行過程記錄及後續改善判定](ADR-005-pwa-handoff-execution-trace-and-improvement-gate.md)
- **狀態：** S5 原核准範圍的程式實作、專責自動化驗證、桌面 Chrome integration 及 V3.11.14 production smoke 均 PASS；2026-12-02 有界人工重新接管／Worker ACK 修訂已實作，focused tests、完整 `npm run build` 與真實 Chrome generated-Service-Worker lifecycle integration 均 PASS；Android standalone 實機驗收仍待使用者執行，S5 尚未整體 EXIT PASS。
- **日期：** 2026-11-30；2026-12-02 修訂；2026-12-10 更新準備效率計時診斷增補
- **範圍：** 完成 S4 核准的 A+B、版本資訊固定匯出入口、BUG039／PWA 診斷共用管理者權限、2026-12-02 核准的有界人工重新接管／Worker ACK 最小修訂，以及 2026-12-10 核准的更新準備效率計時診斷。
- **唯一 Next Step：** 由使用者在 Redmi Note 17／HyperOS 3 的 Android standalone PWA 完成更新接管、失敗 recovery、完整關閉重開、重啟後診斷連續性及 Super Admin 匯出入口實機驗收；Android OS build 與 Chrome／WebView 版本一併記錄。

## 2026-12-10 更新準備效率計時診斷實作

### 實作內容

- `src/hooks/useAppUpdate.ts` 沿用既有本機診斷事件與匯出，不新增儲存機制或遠端服務。
- 以 `performance.now()` 單調時鐘分段量測，新增 `update-preparation-start`、`worker-install-start`、`worker-installed`、`worker-preparation-result` 等事件。
- `worker-preparation-result` 區分 `ready`／`redundant`／`timeout`，並提供 `updateCheckElapsedMs`、`workerInstallElapsedMs`、`updatePreparationElapsedMs` 及當時 Worker state。沒有觀測到 installing 起點時，安裝耗時保留 `null`，不補造數值。
- 保留原有 `worker-update-check-complete` 與 `worker-ready-result`；更新檢查、Worker 安裝及整體準備時間分開呈現。
- 未更動 `registration.update()` 頻率、`SKIP_WAITING`、ACK、handoff timeout、人工 retry、reload owner／gate、版本政策或更新 UI。

### 本次驗證

- `npm run verify:v3924-update-handoff`：PASS（包含新增計時診斷契約）。
- `npm run test:service-worker-handoff`：PASS。
- `npm run verify:pwa-update-policy`：PASS。
- `npm run verify:v31011-pwa-reload-confirmation`：PASS。
- `npm run verify:v3913-update-race`：PASS。
- `npm run build`：PASS，exit code 0；完整專責 regression、TypeScript app/node checks、Vite production build 與 PWA build 鏈通過。
- `git diff --check`：PASS。
- 環境：HOWARD-NEWPC；Node v22.23.2、npm 10.9.8。

### 驗收限制

- 本次驗證證明計時事件契約、既有更新回歸及 build 通過；尚未以實際不同網路速度／桌面 PWA／Android standalone 更新樣本量化真實耗時分布。
- 瀏覽器未提供個別 precache 資源的傳輸耗時，因此這些數值代表更新檢查與 Service Worker 準備階段，不代表精確網路下載速度。
- Android standalone 原有 S5 實機驗收仍未完成；本次 build 不構成 Android 實機 PASS。

## 實作結果

### A. Bundle confirmation events

- `src/hooks/useAppUpdate.ts` 在 pending target 與目前 `APP_VERSION` 不一致時，記錄 `reload-bundle-mismatch`，內容包含 `currentVersion`、`pendingTargetVersion`、`reloadAttemptVersion`；保留既有 marker，不清除 pending／reload／recovery 狀態。
- 版本一致時，先記錄 `reload-bundle-confirmed`，再沿用既有順序更新 seen version 並清除 pending／reload／recovery markers。
- 新事件所需的 reload marker 透過安全讀取 helper 取得；診斷寫入失敗由既有 `recordUpdateDiagnostic()` 捕捉，不影響更新流程。

### B. PWA export snapshot

- 匯出加入 `pendingTargetVersion`、`reloadAttemptVersion`、`sessionRecoveryCount`。
- LocalStorage／SessionStorage 讀取均有 try/catch；不可讀時回傳 `null`，session key 不存在時回傳 `0`。
- 匯出函式只讀取資料，不清除或變更 markers；剪貼簿成功／失敗以 boolean 回報給版本資訊 UI。
- 保留原有診斷記錄 key、最近 20 筆限制與本機保存方式。

### 固定入口與權限

- PWA「複製 PWA 更新診斷」固定放在 `VersionInfoModal`（版本資訊），不再出現在 `UpdatePrompt` 的更新錯誤提示。
- 入口不依賴更新提示是否出現，也不需先手動啟動診斷工作階段；PWA 更新事件照常自動記錄。
- 新增共用 `canUseAdminDiagnostics()`，條件為已登入、目前登入 Email 存在、目前帳號角色為 `super_admin`。
- `useTripWorkspace` 以目前登入 Email 查詢 `admin_users`，角色依該 Email 的資料列映射；目前正式資料的 `super_admin` 帳號共 2 筆。未登入、一般參與者及 `trip_editor` 均不符合。
- PWA 匯出入口與 BUG039 的診斷工作階段／匯出入口都使用 `VersionInfoModal` 的同一個 `canUseDiagnostics` gate。BUG039 recorder、weather service、Edge Function、診斷資料格式及專屬測試均未修改。

## 驗證證據

### 專責自動化與建置

以下全部 PASS：

- `npm run verify:adr005-pwa-diagnostics`
- `npm run verify:pwa-update-policy`
- `npm run verify:v3924-update-handoff`
- `npm run verify:v31011-pwa-reload-confirmation`
- `npm run verify:temporary-route-diagnostics`
- `npx eslint src/hooks/useAppUpdate.ts src/components/UpdatePrompt.tsx src/components/VersionInfoModal.tsx src/App.tsx src/permissions/diagnosticsAccess.ts`
- `npm run build`：完整既有 regression suite、weather diagnostics tests、TypeScript app/node checks、Vite production build、PWA generateSW、postbuild security／bundle checks 全數 PASS。
- `git diff --check` PASS。

### 真實瀏覽器 Service Worker integration

使用本機 production build preview 與 Chrome 158.0.8127.88 headless（DevTools Protocol），未部署至正式環境：

1. **Bundle match：** 注入 pending／reload marker = `3.11.13` 後載入新 document；瀏覽器實際寫入 `reload-bundle-confirmed`，事件欄位值正確，之後 pending／reload markers 清除，seen version 更新為 `3.11.13`。
2. **Bundle mismatch：** 注入 pending marker = `99.0.0`、reload marker = `98.0.0` 後重新載入；瀏覽器實際寫入 `reload-bundle-mismatch`，欄位值正確，兩個 markers 均保留。
3. 瀏覽器實際註冊本機 PWA Service Worker，registration scope 為本機 preview path，active state 為 `activated`。
4. 此次瀏覽器驗證共確認 2 筆 bundle confirmation events。

### V3.11.14 正式部署與公開 smoke（2026-11-30）

- Release source commit：`77923ec9a808b640ae2e99963e3abc504f5439ad`；annotated tag：`v3.11.14`，tag object `41da0b0773d8b1564d17bb22afd3c5603f022c19`。
- develop／main 已 fast-forward 並同步發布後文件定稿 commit；tag 保留指向 source release commit。GitHub Pages workflow run `46458704890` conclusion=success，`gh-pages` artifact commit `dbb8d0328d51fab5d1ab11b419ed765d3ebc5c53`。
- Supabase `weather-forecast` Edge Function 已部署 ACTIVE v17；沒有新增 migration、正式 DB 寫入、Secrets 或 Cron 變更。
- 公開 cache-busting smoke 確認 metadata `3.11.14`／`2026-11-30`／minimumSupportedVersion=`3.9.27`／forceUpdate=`false`；首頁、實際引用 `ios-standalone.js`、`assets/index-zKfFvHp4.js`、`assets/index-BbZ6PX_Q.css`、manifest、`sw.js` 均 HTTP 200。
- Production Chrome 158.0.8127.88 重新載入後，Service Worker scope 為正式 PWA 路徑，active=`activated`、waiting／installing=null、controller=`activated` 且與 active worker 相同。
- 公開 smoke 未使用登入 Session；因此 Super Admin 入口真實登入顯示／剪貼簿操作仍待使用者驗收。正式 weather request 效益也沒有新合資格實機樣本，不宣稱已量化下降。

### BUG039 保護邊界

- `src/utils/temporaryRouteDiagnostics.ts` 未修改。
- `src/services/weatherForecastService.ts` 未修改。
- `supabase/functions/weather-forecast/index.ts` 未修改。
- BUG039 專屬測試未修改；文件 117 僅於發布收尾新增 §16 部署狀態，既有 §1–15 調查與驗收證據保留。
- S5 程式實作檢查時，BUG039 recorder／weather service／Edge Function 及專屬測試均通過 `git diff --quiet HEAD` 保護檢查；發布收尾只更新文件 117 的部署狀態，未修改 BUG039 記錄引擎與測試。

## 未完成／限制

- Android standalone 實機驗收尚未執行；桌面 Chrome integration 不可替代 Android standalone。
- 已部署 V3.11.14；但公開 Chrome smoke 未使用登入 Session，因此版本資訊內 Super Admin 匯出入口顯示與剪貼簿操作仍待使用者實機確認。
- V3.11.14 已 commit／push、develop／main fast-forward、tag、Edge Function 與 GitHub Pages 部署完成；沒有執行 DB migration 或正式資料寫入。
- **S5 尚未整體 EXIT PASS**，待 Android standalone 實機證據補齊後再判定。

## 2026-12-02 V3.11.17 更新接管逾時與 Bundle 確認紀錄

### 證據來源與範圍

- **來源：** 使用者於 2026-12-02 提供的 PWA 更新診斷 JSON；本節保留原始事件資料，不以對話記憶作為唯一保存方式。
- **版本：** currentVersion `3.11.15` → targetVersion `3.11.17`；最終 bundle confirmation 為 `3.11.17`。
- **時間：** 2026-12-02 17:15:56–17:16:53（Asia/Taipei；原始時間戳保留 UTC）。
- **環境限制：** 匯出未提供裝置型號、瀏覽器版本、PWA standalone/display-mode、分頁數或網路細節；不得直接將本筆標記為 Android standalone 實機證據。

### 觀察到的事件（事實）

1. 更新開始時 `online=true`；`installing=null`，`waiting.state=installed`，`active.state=activated`，`controller.state=activated`。三者 scriptURL 相同，但匯出未提供 Worker instance identity。
2. `worker-update-check-complete` 在 159 ms 後完成；`worker-ready-result.ready=true`，隨後 `worker-ready` 快照仍為 `currentVersion=3.11.15`、`targetVersion=3.11.17`，`expectedWorker.state=installed`，`controllerIsExpected=false`、`activeIsExpected=false`。
3. `skip-waiting-requested` 記錄 target `3.11.17`、workerState `installed`；`skip-waiting-call-resolved` 在 2 ms 後記錄。此事件只證明呼叫端 Promise resolved，不能證明 Worker 已收到訊息或已執行 `skipWaiting()`。
4. 第一次 handoff 在 15,004 ms 後 timeout；當時 `waiting` 仍為 `installed`，`active`／`controller` 仍為 `activated`，`expectedWorker` 仍為 `installed`，兩個 expected 比對欄位仍為 false。
5. 手動恢復於 17:16:21 開始；第二次更新檢查及 worker-ready 再次成功，但再次送出 skip-waiting 後，第二次 handoff 在 15,003 ms 後 timeout；快照仍顯示相同狀態。
6. 17:16:53 記錄 `reload-bundle-confirmed`：`currentVersion=3.11.17`、`pendingTargetVersion=3.11.17`、`reloadAttemptVersion=null`。這證明新 bundle 版本確認事件已發生；單憑此事件不能反向證明前述 handoff 曾成功，也不能證明新 Worker 曾成為該頁 controller。

### 目前可下的判定

- **已確認：** 本次更新流程中，兩次 handoff 均逾時；最後有 `reload-bundle-confirmed` 確認 bundle `3.11.17`。
- **不可混為一談：** bundle 更新確認成功，不等於 Service Worker 自動接管成功。
- **尚未確認：** 新 Worker 是否實際收到／執行 skipWaiting、兩次 handoff 期間是否曾發生 `controllerchange`、舊／新 Worker instance identity、最終 reload 後 controller 是否為預期 Worker，以及造成間歇性現象的根因。
- **狀態：** 新增一筆正式診斷異常樣本；不作根因結論、不判定修復完成、不改變 S5 EXIT 狀態。
- **下一步：** 在後續合資格實機重現時，保留完整匯出及裝置／瀏覽器／standalone 模式／分頁數／操作步驟；依 ADR-005 既定因果鏈逐項比對，不重複推測本筆未提供的欄位。

### 原始診斷事件（使用者提供；JSON 欄位和值保留）

```json
{
  "currentVersion": "3.11.17",
  "targetVersion": "3.11.17",
  "pendingTargetVersion": null,
  "reloadAttemptVersion": null,
  "sessionRecoveryCount": 0,
  "diagnostics": [
    {
      "at": "2026-12-02T09:15:56.622Z",
      "event": "update-start",
      "details": {
        "currentVersion": "3.11.15",
        "targetVersion": "3.11.17",
        "online": true,
        "phase": "update-start",
        "installing": null,
        "waiting": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "active": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controller": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "expectedWorker": null,
        "controllerIsExpected": false,
        "activeIsExpected": false
      }
    },
    {
      "at": "2026-12-02T09:15:56.781Z",
      "event": "worker-update-check-complete",
      "details": {
        "elapsedMs": 159
      }
    },
    {
      "at": "2026-12-02T09:15:56.782Z",
      "event": "worker-ready-result",
      "details": {
        "ready": true,
        "elapsedMs": 1
      }
    },
    {
      "at": "2026-12-02T09:15:56.782Z",
      "event": "worker-ready",
      "details": {
        "currentVersion": "3.11.15",
        "targetVersion": "3.11.17",
        "online": true,
        "phase": "worker-ready",
        "installing": null,
        "waiting": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "active": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controller": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "expectedWorker": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controllerIsExpected": false,
        "activeIsExpected": false
      }
    },
    {
      "at": "2026-12-02T09:15:56.783Z",
      "event": "handoff-wait-start",
      "details": {
        "currentVersion": "3.11.15",
        "targetVersion": "3.11.17",
        "online": true,
        "phase": "handoff-wait-start",
        "installing": null,
        "waiting": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "active": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controller": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "expectedWorker": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controllerIsExpected": false,
        "activeIsExpected": false
      }
    },
    {
      "at": "2026-12-02T09:15:56.784Z",
      "event": "skip-waiting-requested",
      "details": {
        "targetVersion": "3.11.17",
        "workerState": "installed"
      }
    },
    {
      "at": "2026-12-02T09:15:56.785Z",
      "event": "skip-waiting-call-resolved",
      "details": {
        "elapsedMs": 2
      }
    },
    {
      "at": "2026-12-02T09:16:11.786Z",
      "event": "handoff-timeout",
      "details": {
        "currentVersion": "3.11.15",
        "targetVersion": "3.11.17",
        "online": true,
        "phase": "handoff-timeout",
        "installing": null,
        "waiting": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "active": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controller": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "expectedWorker": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controllerIsExpected": false,
        "activeIsExpected": false
      }
    },
    {
      "at": "2026-12-02T09:16:11.788Z",
      "event": "handoff-result",
      "details": {
        "result": "timeout",
        "elapsedMs": 15004
      }
    },
    {
      "at": "2026-12-02T09:16:21.594Z",
      "event": "manual-recovery-start",
      "details": {
        "currentVersion": "3.11.15",
        "targetVersion": "3.11.17"
      }
    },
    {
      "at": "2026-12-02T09:16:22.890Z",
      "event": "update-start",
      "details": {
        "currentVersion": "3.11.15",
        "targetVersion": "3.11.17",
        "online": true,
        "phase": "update-start",
        "installing": null,
        "waiting": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "active": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controller": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "expectedWorker": null,
        "controllerIsExpected": false,
        "activeIsExpected": false
      }
    },
    {
      "at": "2026-12-02T09:16:23.216Z",
      "event": "worker-update-check-complete",
      "details": {
        "elapsedMs": 326
      }
    },
    {
      "at": "2026-12-02T09:16:23.217Z",
      "event": "worker-ready-result",
      "details": {
        "ready": true,
        "elapsedMs": 0
      }
    },
    {
      "at": "2026-12-02T09:16:23.217Z",
      "event": "worker-ready",
      "details": {
        "currentVersion": "3.11.15",
        "targetVersion": "3.11.17",
        "online": true,
        "phase": "worker-ready",
        "installing": null,
        "waiting": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "active": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controller": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "expectedWorker": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controllerIsExpected": false,
        "activeIsExpected": false
      }
    },
    {
      "at": "2026-12-02T09:16:23.217Z",
      "event": "handoff-wait-start",
      "details": {
        "currentVersion": "3.11.15",
        "targetVersion": "3.11.17",
        "online": true,
        "phase": "handoff-wait-start",
        "installing": null,
        "waiting": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "active": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controller": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "expectedWorker": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controllerIsExpected": false,
        "activeIsExpected": false
      }
    },
    {
      "at": "2026-12-02T09:16:23.218Z",
      "event": "skip-waiting-requested",
      "details": {
        "targetVersion": "3.11.17",
        "workerState": "installed"
      }
    },
    {
      "at": "2026-12-02T09:16:23.218Z",
      "event": "skip-waiting-call-resolved",
      "details": {
        "elapsedMs": 1
      }
    },
    {
      "at": "2026-12-02T09:16:38.220Z",
      "event": "handoff-timeout",
      "details": {
        "currentVersion": "3.11.15",
        "targetVersion": "3.11.17",
        "online": true,
        "phase": "handoff-timeout",
        "installing": null,
        "waiting": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "active": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controller": {
          "state": "activated",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "expectedWorker": {
          "state": "installed",
          "scriptURL": "https://ghub-howard29.github.io/Travel-Companion/sw.js"
        },
        "controllerIsExpected": false,
        "activeIsExpected": false
      }
    },
    {
      "at": "2026-12-02T09:16:38.221Z",
      "event": "handoff-result",
      "details": {
        "result": "timeout",
        "elapsedMs": 15003
      }
    },
    {
      "at": "2026-12-02T09:16:53.973Z",
      "event": "reload-bundle-confirmed",
      "details": {
        "currentVersion": "3.11.17",
        "pendingTargetVersion": "3.11.17",
        "reloadAttemptVersion": null
      }
    }
  ]
}
```

## 2026-12-02 ADR-005 更新接管追蹤調查啟動

### 工作環境與範圍

- Project：Travel-Companion；主機 `TPEPC-TM7503-01`／`NICE-GREEN`。
- Branch：`develop`；HEAD `e349cb6d9c8cc10635a457ef4808f84ae4110a95`；`origin/develop` ahead／behind `0/0`（fetch 後確認）。
- 工作樹原已存在本文件與 `docs/decisions/README.md` 的未提交修改；本輪保留並在其最新狀態追加紀錄，未 stage／commit／push。
- 本輪僅做唯讀程式追查、既有測試及調查紀錄；未修改產品程式、更新政策、測試程式、正式資料或部署。

### 已核對程式鏈路

1. `src/hooks/useAppUpdate.ts`：`registerSW()` 由 hook 初始化；更新流程取得 `registration.waiting` 作為 expected worker，先監聽 `controllerchange`／expected worker `statechange`，再保存 pending target。
2. waiting worker 分支只呼叫一次 `updateServiceWorker(false)`；`skip-waiting-call-resolved` 只表示 Workbox 呼叫端 Promise resolve。
3. `waitForServiceWorkerHandoff()` 以 `navigator.serviceWorker.controller === expectedWorker`、controller state=`activated` 且 `registration.active === expectedWorker` 為成功條件；15 秒未達條件則 timeout。已 active replacement 分支沿既有政策等待 `clientsClaim` 接管。
4. `vite.config.ts` 使用 `registerType: 'prompt'`、`injectRegister: false`、Workbox `clientsClaim: true`。
5. 因果證據仍有一個關鍵盲點：診斷 snapshot 目前保存 worker state／scriptURL 與 expected 身分布林值，但沒有可跨 snapshot 對照的 Worker instance identity。`scriptURL` 相同不能證明是同一個 Worker instance。

### 本輪驗證

主機專案 Node：`C:\nvm\v22.23.2\node.exe`（Node 22.23.2）；npm 10.9.8。

- `npm run verify:adr005-pwa-diagnostics` — PASS。
- `node --experimental-strip-types --no-warnings scripts/verify-v3924-update-handoff.mjs` — PASS。
- `node --experimental-strip-types --no-warnings scripts/verify-v31011-pwa-reload-confirmation.mjs` — PASS。
- `node --experimental-strip-types --no-warnings scripts/verify-v3913-update-race.mjs` — PASS。
- `node --experimental-strip-types --no-warnings scripts/verify-pwa-update-policy.mjs` — PASS。

這些驗證證明既有靜態政策／helper／診斷契約 regression 通過；不代表已重現 2026-12-02 的實機 handoff 異常，也不替代 Android standalone 驗收。

### 調查判定與未完成項

- 已確認 2026-12-02 V3.11.17 樣本兩次 handoff 分別約 15,004 ms／15,003 ms timeout，之後出現 `reload-bundle-confirmed`。Bundle confirmation 與 Service Worker handoff 成功必須分開判讀。
- 尚不能確認 Worker 是否收到／執行 `SKIP_WAITING`、中間是否發生 `controllerchange`、reload 後頁面的 controller 是否屬預期 Worker；也缺裝置型號、OS、瀏覽器版本、standalone/display-mode、分頁數及操作步驟。
- 本輪未重現 Android standalone 問題；桌面 Chrome 已有成功 integration 證據，但不可替代 Android 實機。
- **目前狀態：調查 ACTIVE；根因未確認；S5 尚未 EXIT PASS。** 不調整 timeout、不增加重試點擊、不改 reload owner／skipWaiting 次數、不新增 ACK 或第二套協定。

### 唯一下一步

取得下一筆重現樣本時，先補齊裝置／OS／瀏覽器／standalone 模式／分頁數／操作步驟，並保存完整診斷匯出；對照 `registration.active`、`waiting`、`installing`、`navigator.serviceWorker.controller` 及 expected Worker instance，分清 Worker lifecycle、controller 接管與 bundle confirmation。沒有合資格實機樣本前不推定 Worker handoff 根因或修改產品程式。

## 2026-12-02 逾時後恢復按鈕與更新流程錯置（程式碼追查）

### 已確認的實際呼叫鏈

1. src/hooks/useAppUpdate.ts 的 update() 在 handoffState !== "controlled" 時，只設定 timeout 錯誤訊息並將 phase 設回 idle；該分支不呼叫 reloadOnce()，因此本身不會自動 reload。
2. src/App.tsx 的 handleAppRestart 實際執行 runAppUpdate(true)；runAppUpdate 又呼叫同一個 update(beforeUpdate, true)。
3. recovery=true 僅增加一次性 SessionStorage 次數限制、清除 reload-attempt marker 並記錄 manual-recovery-start；之後仍進入一般更新主流程，重新執行 metadata check、registration.update()、worker-ready wait、waiting worker 的 updateServiceWorker(false) 及 handoff wait。
4. 因此錯誤區按鈕雖顯示「重新啟動 App」，實際不是完整關閉／重開 PWA，也不是單純 reload，而是再次執行下載檢查與接管流程。
5. src/components/UpdatePrompt.tsx 的錯誤狀態另會將底部主按鈕標示為「重試更新」，並連到 onUpdate，同樣會再次進入一般更新／下載檢查流程。故目前 UI 不只保留重新嘗試更新的入口，還同時存在名稱為「重新啟動 App」但行為仍是重新更新的入口。
6. window.location.reload() 的唯一執行點為 reloadOnce()；只有 active replacement 已符合既有條件，或 handoff 成功回傳 controlled 時才呼叫。handoff timeout 分支停止本次流程，不會自動重啟頁面。

### 歷史變更與授權邊界

- git log -S 定位到 commit df709265d591491101ce70558f9afb8a5c005bd9（2026-11-16，修正 Android PWA 更新接管與復原流程）首次加入 handleAppRestart、onRestart、「重新啟動 App」按鈕及 recovery 分支。
- 該 commit 的實際 diff 顯示 onRestart 直接轉入 update(..., true)，並沒有實作完整 PWA 關閉／重開；這是可追溯的程式行為，不是推測。
- ADR-005 S4 明確排除變更 reload owner、skipWaiting 次數、handoff timeout、active/controller 條件及 recovery 次數／更新政策；目前未在 ADR-005 的核准紀錄中找到將「重新啟動 App」定義為再次執行 registration.update() 的授權。此處記為待決策核對的設計偏差，不逕自判定歷史 commit 的授權來源。
- 使用者於本輪再次明確確認原定方向：接管失敗時停止重複下載／接管嘗試，提示使用者從 Android 最近使用的 App 完整關閉 Travel-Companion 後重新開啟。此方向與目前按鈕實際行為不一致，作為本輪產品意圖的直接依據。

### 判定與範圍

- 已確認程式缺陷／設計偏差：timeout 後不自動 reload 是目前明確的停止分支；錯誤區「重新啟動 App」按鈕卻再次執行下載檢查及接管；底部「重試更新」也提供另一個重新進入更新流程的入口。
- 根因範圍已縮小：「為何 handoff timeout 後沒有自動重新啟動」的直接程式原因已定位為 timeout 分支只顯示錯誤並結束；這與「Worker 為何無法接管」是兩個不同問題。後者仍未定根因。
- 尚待核對：原始產品決策／早期討論對失敗後提示、完整關閉重開、按鈕數量與文案的正式定義；以及 df70926 當時是否另有未納入 ADR 的明確核准。
- 未執行：未修改 UpdatePrompt、App.tsx、useAppUpdate、測試或 ADR 主決策；未調整更新流程，未 commit／push／部署。既有工作樹修改保留。
- 狀態：程式呼叫鏈證據 PASS；產品設計授權核對 BLOCKED；Android Worker handoff 根因仍 ACTIVE／未確認；S5 不得標記 EXIT PASS。

### 唯一下一步

核對原始產品決策紀錄與 df70926 的核准來源，確認失敗後唯一允許的使用者操作應是完整關閉並重新開啟 PWA；在使用者明確核准前，不改動按鈕、流程或 recovery 政策。

## 2026-12-02 Workbox 訊息語意、Bundle Confirmation 與 UI Regression Policy 追查

### Worker 訊息與接管的實際實作

1. `node_modules/vite-plugin-pwa/dist/client/build/register.js` 的 `updateServiceWorker(false)` 先等待 registration 初始化，再呼叫 `sendSkipWaitingMessage()`；該 callback 只呼叫 `wb.messageSkipWaiting()`，不等待 Worker 回覆。
2. `node_modules/workbox-window/build/workbox-window.dev.mjs` 的 `messageSkipWaiting()` 對目前 registration.waiting 發送 `SKIP_WAITING` 訊息，但丟棄 `messageSW()` 的 Promise。因此 `updateServiceWorker(false)` 的 Promise resolve 只代表頁面端完成呼叫，不代表 Worker 收到訊息或執行 `skipWaiting()`。
3. `node_modules/workbox-build/build/templates/sw-template.js` 確實產生 `message` handler，收到 `SKIP_WAITING` 後呼叫 `self.skipWaiting()`；Workbox 的 `clientsClaim: true` 則在 Worker activate 階段要求 claim clients。原始模板未回傳 Worker ACK。
4. 因此目前程式鏈有正確的標準 Workbox message handler，但沒有直接證據證明 Android 樣本中的 Worker 收到並執行該訊息。這與桌面 Chrome 成功 integration 不矛盾；Android 樣本仍可能是訊息未抵達、Worker handler 未執行，或平台 lifecycle 未完成，現有證據不能再細分。
5. 與既有 [ADR-002 §10](ADR-002-2026-11-30-route-flicker-diagnostics.md) 的 V3.11.12 Android trace 交叉比對，亦出現相同的 waiting/installed、舊 active/controller、沒有 controllerchange、呼叫端 Promise 先 resolve、15 秒 timeout。更早的樣本在手動恢復開始後，第二次 update-start 時 waiting/installing 已變成 null，但 active/controller 仍是舊 Worker；兩次事件間的 Worker 狀態轉換未被記錄。這表示問題不只一次偶發 timeout，還有「timeout 後 waiting Worker 去向不明」的重複證據缺口。
6. 兩筆 Android trace 都只標示 Android standalone，沒有裝置型號、Android／WebView／Chrome 版本等足以比較環境的資料；目前無法做裝置或瀏覽器版本間的差異分析。
7. 使用者於 2026-12-02 確認 V3.11.17 樣本實機為 Redmi Note 17、HyperOS 3。此項補足裝置型號與系統版本；Android OS build、Chrome／WebView 版本及 standalone host 資訊仍未取得，因此尚不能進行版本差異或平台缺陷歸因。
8. `onNeedReload` 明確設為 no-op，避免 Workbox 自行 reload；唯一 reload owner 仍是 `useAppUpdate.update()`。只有 active replacement 或 handoff `controlled` 才呼叫 `reloadOnce()`。所以 timeout 沒有 reload 是既定 gate 的結果，不是瀏覽器忽略 `window.location.reload()`。

## 2026-12-02 Reload 與人工重新接管按鈕的語意判斷

### Reload 在不同 Worker 狀態下的效果

- **waiting=installed、active/controller=舊 Worker：** 單純 window.location.reload() 只重新導覽目前頁面，不會對 waiting Worker 發送 SKIP_WAITING，也不會直接令它進入 activated。舊 Worker 仍可能繼續控制重新載入的頁面，因此不能把 reload 當成接管失敗後的有效修復手段。
- **新 Worker 已 activated 且已接管 controller：** reload 才能作為載入新版本 document/bundle 的後續步驟；目前程式已有在 handoff 確認成功後執行 reloadOnce() 的路徑。
- **所有舊 Worker clients 都已關閉：** waiting Worker 有機會在舊 clients 不再阻擋後完成啟用；使用者完整關閉 PWA 工作階段再重新開啟，與單純 reload 的 lifecycle 條件不同。Android 是否真的完成該轉換仍須實機觀察，不能保證作業系統一定終止 browser process。

### 「重新接管」按鈕是否有保留價值

- 技術上，若 registration.waiting 仍有 state=installed 的目標 Worker，人工重新接管可以只對該既存 Worker 再送一次 SKIP_WAITING，等待其 statechange、activated 及 controllerchange；這不需要重新呼叫 registration.update()，也不應重新下載。
- 這種按鈕只有在確實執行上述 handoff、並以可觀測的 Worker 狀態轉換判斷成功時才有意義。現有 Workbox messageSkipWaiting() 不提供 ACK，故目前尚不能把按鈕回報的呼叫成功當成真正重新接管成功。
- 若重新接管成功，再由程式 reload 一次載入新 bundle；這時 reload 是接管成功後的必要後續，不是接管替代方案。
- 若沒有 waiting Worker，或一次明確的重新接管仍未成功，不應退回單純 reload，也不應重新執行下載檢查；應停止重試並提示使用者完整關閉／重新開啟 PWA。

### 建議（尚待產品決策與實作授權）

保留「重新接管」按鈕的前提，是先補足 Worker ACK／狀態觀測，並把它改成**只對現存 waiting Worker 執行一次有界 handoff retry**；禁止呼叫 registration.update() 或重新下載。成功才 reload；失敗則顯示完整關閉／重開 PWA 的指引。若不準備補齊 ACK 與動態驗證，則不應保留一顆只能再次發出無法確認是否送達訊息的按鈕，直接採完整關閉／重開指引較可靠。

此段是技術判斷與建議，不代表使用者已核准變更既有「timeout 後停止重複接管」的產品決策；目前未修改 UI、程式或測試。

### Bundle confirmation 事件的證據語意缺口

- `confirmPendingUpdateForCurrentBundle()` 在 hook mount 時，只要 pending target 存在且等於目前 `APP_VERSION`，就記錄 `reload-bundle-confirmed` 並清除 marker；它不要求 `reloadAttemptVersion` 存在。
- V3.11.17 樣本在 `09:16:38.220Z` handoff timeout 後，於 `09:16:53.973Z` 記錄 `reload-bundle-confirmed`，當時 `reloadAttemptVersion=null`。
- 這只證明後續載入的 document 使用 target bundle，不能證明 `reloadOnce()` 曾執行，也不能區分使用者關閉／重開、手動刷新或其他導航來源。該事件名稱容易被誤讀成「自動 reload 成功」；本樣本的自動 reload 來源仍 UNKNOWN。
- 這是診斷事件語意／歸因缺口，不足以單獨判定產品程式發生自動 reload。

### 更新流程中待驗證的競態候選

- `useAppUpdate.update()` 在 `await registration.update()` 完成後才讀取 `navigator.serviceWorker.controller` 作為 `previousController`（約第 533 行），再用它判斷 `registration.active` 是否為 replacement。
- 若另一個同 registration 的分頁先觸發 waiting worker 接管，導致本頁在讀取 baseline 前已被新 Worker 控制，這次更新流程可能把新 Worker 當成 previousController，無法再由 `hasStableActivatedReplacement()` 看出 replacement。
- 此候選只可能影響「更新檢查期間已由其他 context 完成接管」的路徑；它不能解釋本次 timeout snapshot 中仍有 waiting=installed、active/controller=舊 Worker 的直接現象。尚無多分頁實測，列為待驗證假說，不列為根因。

### 介面與測試契約核對

1. `UpdatePrompt.tsx` 錯誤狀態目前同時顯示：
   - 錯誤區「重新啟動 App」按鈕，實際綁定 `onRestart`，而 `App.tsx` 的 handler 仍呼叫 `update(..., true)`。
   - 底部主按鈕依 `updateError` 顯示「重試更新」，綁定 `onUpdate`，會再次執行一般更新／下載檢查。
   - 錯誤說明仍寫「可再次嘗試安全接管」，下方又說「再次檢查新版並嘗試完成接管」，與使用者已確認的「停止重複下載／接管，改提示完整關閉並重開 PWA」方向相反。
2. `scripts/verify-v3924-update-handoff.mjs` 第 109–110 行明確要求 `onRestart` 與「重新啟動 App」按鈕存在；這代表既有 regression test 不只驗證程式，還把目前有問題的按鈕設計固定成必須存在。若未來依產品決策移除該按鈕，必須同步修正此測試契約，否則驗證會繼續要求錯誤行為。
3. 目前找到的 PWA verifier 主要以 source regex 驗證靜態程式契約；S2 的桌面 Chrome integration 才驗證真實瀏覽器 Worker lifecycle。現有自動化通過不能證明 Android standalone 的更新接管成功。

### 本輪判定

- **已確認：** reload gate 的實際程式原因；Workbox helper Promise 不代表 Worker ACK；Android timeout 樣本無法證明 SKIP_WAITING 被執行；bundle confirmation 不足以證明自動 reload；錯誤 UI 有兩個重新進入更新流程的入口，且 verifier 明確強制保留其中的「重新啟動 App」按鈕。
- **未確認：** Android Worker 未接管的底層原因；bundle confirmation 前究竟發生手動重開、手動刷新或其他導航；多分頁 baseline race 是否實際發生。
- **產品意圖：** 使用者已再次確認 timeout 後停止重複下載／接管，提示使用者從 Android 最近使用的 App 關閉 Travel-Companion 後重新開啟。這已足以作為後續介面改善方向；歷史 commit df70926 的原始授權來源仍未查明。
- **初始調查階段未執行：** 當時尚未修改產品程式、測試或更新政策，亦未新增 ACK／message contract；此為核准實作前的歷史狀態。

### 使用者核准與實作範圍

2026-12-02 使用者已核准此修訂並授權依下列最小範圍實作；不再以唯讀調查作為本輪唯一工作。

### 核准內容與實作範圍

1. 初始自動更新流程仍只對當次 waiting Worker 發送一次 `SKIP_WAITING`。
2. 首次 handoff timeout 後，只有同一個 Worker 仍為 `registration.waiting` 且 `state === "installed"`，才顯示一次「重新接管」入口；每個 target version 最多一次人工 retry，限制以本機持久 marker 保護。
3. 人工 retry 只對該 Worker 發送現有 `SKIP_WAITING` message；不得執行 `registration.update()`、重新下載、版本檢查或資料 preflight。
4. 使用 MessageChannel 增加 Worker 收訊 ACK。ACK 只代表 Worker 收到訊息；真正成功仍要求 expected Worker 為 `activated`，且 `registration.active` 與 `navigator.serviceWorker.controller` 同時指向 expected Worker。
5. 接管成功後沿用 `reloadOnce()`；沒有 waiting Worker 或人工 retry 失敗時停止，提示使用者從 Android 最近使用的 App 完整關閉 Travel-Companion 後重新開啟。
6. 移除 handoff recovery 狀態下錯誤的「重新啟動 App」與「重試更新」入口；符合條件才顯示「重新接管」，否則提示完整關閉重開。下載／資料 preflight 尚未進入 handoff 的錯誤仍保留合法的「重試更新」入口；不改 15 秒 timeout、唯一 reload owner、版本 marker 語意與一般首次更新路徑。

實際修改檔案：
- `src/hooks/useAppUpdate.ts`：初始 handoff ACK、失敗 Worker 綁定、一次人工 retry、診斷事件及 reload gate。
- `src/utils/serviceWorkerHandoff.ts`：MessageChannel ACK 發送 helper。
- `public/sw-handoff-ack.js`、`vite.config.ts`：Workbox 生成 Worker 載入最小 ACK listener。
- `src/components/UpdatePrompt.tsx`、`src/App.tsx`：正確呈現／連接「重新接管」或完整關閉重開指引。
- `scripts/verify-v3924-update-handoff.mjs`、`scripts/verify-v31011-pwa-reload-confirmation.mjs`、`scripts/verify-v3913-update-race.mjs` 與 `scripts/test-service-worker-handoff.mjs`：更新錯誤 UI、無下載 retry、ACK 與 lifecycle 條件。
- `package.json`：掛載 focused test 到專責驗證／build 鏈。
- `AGENTS.md`、ADR-005 主檔、S5 階段紀錄與 `docs/decisions/README.md`：同步修訂與保存證據。

### 技能審查結果

- `travel-companion-engineering.writing-plans`：計畫範圍、依賴、檔案及驗收條件完整；無未核准的額外工作。
- `travel-companion-engineering.test-driven-development`：先建立 focused regression test 並確認預期失敗，再進行最小實作。
- `travel-companion-engineering.systematic-debugging`：以已確認的 Workbox message／Worker lifecycle／controller 證據為基礎；不把 Android 根因假說當作修復事實。
- `engineering-decision-guard.engineering-decision-guard`：使用者已明確核准修訂；ADR-005 主檔及索引同步修訂，保留 S1／S2 歷史事實。
- `travel-companion-engineering.verification-before-completion`：分開驗證 ACK、Worker lifecycle、controller、reload、新 bundle；Android standalone 仍需實機驗收。
- `skills.travel-companion-evidence-efficient`：限制讀取範圍，保留既有工作樹修改，不重複調查已通過證據。

**計畫審查結論：PASS。** 可依上述範圍實作。當時僅授權實作與驗證，尚未授權發布；後續使用者於 2026-12-02 明確指示版本定為 3.11.18，並授權完成 Git 發布及必要部署。

### 實作狀態

- 狀態：IMPLEMENTED；AUTOMATED VALIDATION PASS；ANDROID STANDALONE ACCEPTANCE PENDING。
- 紅燈確認：新增 `scripts/test-service-worker-handoff.mjs` 後，在 ACK helper／Worker script 尚未建立時執行，預期因缺少 ACK script 失敗；完成 helper 與 script 後轉為 PASS。
- Focused validation：`verify:v3924-update-handoff`、`test:service-worker-handoff`、`verify:v31011-pwa-reload-confirmation`、`verify:v3913-update-race` 均 PASS。
- TypeScript：`npx tsc -p tsconfig.app.json --noEmit` PASS；完整 `npm run build` PASS，包含 app／node tsc、既有專責驗證、PWA 產物與 postbuild security／bundle checks。
- Generated Worker artifact：`dist/sw.js` 實際包含 `importScripts("sw-handoff-ack.js")`，`dist/sw-handoff-ack.js` 存在並列入 65 個 precache entries。
- Retry guard／診斷：`manualHandoffRetryVersion` 以 target version 持久記錄，bundle confirmation 確認成功後清除；診斷匯出新增該欄位。新增 `skip-waiting-acknowledged`／`skip-waiting-ack-timeout` 與 `manual-handoff-retry-*` 事件，區分訊息 ACK、lifecycle 結果與人工 retry 結果。
- UI 分流：handoff recovery 期間只顯示合資格的「重新接管」或完整關閉重開指引，不顯示重新下載／「重試更新」；尚未進入 handoff 的網路、下載或資料 preflight 錯誤保留原本可用的更新重試。
- 真實 Chrome integration：以舊 Worker A 先取得 active／controller，再切換伺服器回應為本次 build 產生的真實 `dist/sw.js`；Worker B 成為 waiting 後，透過 MessageChannel 發送 `SKIP_WAITING`，結果 `ack=true`、`waitingState=activated`、`registration.active===expectedWorker`、`navigator.serviceWorker.controller===expectedWorker` 均為 true。65 個靜態資源請求成功，唯一 404 為測試頁 favicon，不屬於 precache。
- V3.11.18 正式版本：`APP_VERSION`／package／lockfile／public metadata 均為 `3.11.18`，`PREVIOUS_RELEASE_VERSION=3.11.17`，`minimumSupportedVersion=3.9.27`、`forceUpdate=false`；release-history verifier PASS。
- 發布驗證：完整 `npm run lint` PASS；完整 `npm run build` exit 0（包含全部既有 regression、app／node TypeScript、Vite production build、postbuild browser-security／weather bundle checks）；`npm run verify:docs-links` PASS（191 份 Markdown、486 個本地目標）；`git diff --check` PASS。`npm run deploy` 的 predeploy build 再次通過。
- V3.11.18 dist metadata 核對為 3.11.18／3.9.27／forceUpdate=false；生成 `sw-handoff-ack.js` 並由 `dist/sw.js` 載入。真實 Chrome generated-Service-Worker lifecycle integration PASS：舊 Worker A → 新 Worker B，MessageChannel ACK=true、Worker activated、registration.active 與 navigator.serviceWorker.controller 均指向 B；65 個靜態資源請求成功，唯一 404 為測試頁 favicon。
- Git／Pages 發布證據：source commit `409229b0b0dcdbfec8ed56c44e02cb93c1799e96` 已作為 release source 推送；annotated tag `v3.11.18`（tag object `b3bc598a147667590337f22d6f2a8a07bdf5fd44`）已推送並指向該 source commit。部署後 docs-only follow-up commit 已另行推送 `develop`／`main`，兩分支保持一致。GitHub Pages artifact commit `e9c2bea229836f586485395ab35d48ce2f777c76`，workflow `46887054520` completed／success。
- 公開 smoke：`app-version.json` 為 3.11.18／minimumSupportedVersion 3.9.27／forceUpdate false；66 個 dist 檔案 HTTP 200，正規化 CRLF／LF 後 SHA-256 與本機 dist 一致；首頁引用 JS／CSS、manifest、Service Worker 與 `sw-handoff-ack.js` 均確認。
- 部署範圍：本版僅變更前端 PWA、版本 metadata 與 Service Worker；沒有 Supabase migration、正式 DB／資料、Edge Function、Secrets 或 Cron 變更，因此不需部署 Supabase 元件。
- **剩餘驗收：** Android standalone 實機驗收仍待使用者執行；桌面 Chrome integration／公開資產 smoke 不等同 Redmi Note 17／HyperOS 3 實機驗收。
- **剩餘限制：** 桌面 Chrome integration 不等於 Android standalone 驗收；目前仍未證明 Redmi Note 17／HyperOS 3 原先 handoff timeout 的平台根因已解決。

## 2026-12-02 V3.11.18 實機更新接管結果

### 原始證據

- **原始診斷匯出：** [V3.11.18 handoff diagnostic JSON](ADR-005-S5-2026-12-02-v3.11.18-handoff-diagnostic.json)。保留使用者提供的完整 JSON；以下判讀以該檔原始事件與狀態欄位為準。
- **設備脈絡：** 使用者在本次調查脈絡已確認設備為 Redmi Note 17、HyperOS 3；本份 JSON 本身沒有 Android OS build、Chrome／WebView 版本或 standalone display-mode 欄位，故這些環境資訊仍未由匯出直接證實。
- **本次最終匯出狀態：** `currentVersion=3.11.18`、`targetVersion=3.11.18`、`pendingTargetVersion=null`、`reloadAttemptVersion=null`、`manualHandoffRetryVersion=null`、`sessionRecoveryCount=0`。

### 事件判讀

**A. V3.11.17 接管逾時（2026-12-02 09:16:23–09:16:53 UTC；17:16:23–17:16:53 Asia/Taipei）**

- `waiting`／`expectedWorker` 均為 `installed`；`active` 與 `controller` 仍為舊 Worker 的 `activated` 狀態。
- `skip-waiting-call-resolved` 在 1 ms 內完成，但隨後 15,003 ms 的 `handoff-result=timeout`；逾時快照仍是 `controllerIsExpected=false`、`activeIsExpected=false`。
- 後續 `reload-bundle-confirmed` 顯示新 document bundle 為 3.11.17，但當時 `reloadAttemptVersion=null`。這只證明後續載入的 bundle 版本，不足以證明由自動 reload 觸發，也不能反向將前述 timeout 改判成功。
- **判定：FAIL（本次 V3.11.17 handoff）。** 呼叫端 Promise resolved 不等於 Worker 接管；該次逾時原因仍未由這份匯出確定。

**B. V3.11.18 接管成功（2026-12-02 13:06:33–13:06:36 UTC；21:06:33–21:06:36 Asia/Taipei）**

- 初始 `worker-ready`／`handoff-wait-start` 時，預期 Worker 為 `installed`，Active／Controller 仍是舊 Worker，兩個 expected identity 判定均為 false。
- `skip-waiting-call-resolved` 後，實際觀察到預期 Worker 依序進入 `activating`、`activated`，並出現 `controllerchange`。
- `handoff-controlled` 明確記錄 `waiting=null`、預期 Worker 已 `activated`，且 `controllerIsExpected=true`、`activeIsExpected=true`；接著 `handoff-result=controlled`，耗時 1,376 ms。
- 其後 `reload-bundle-confirmed` 記錄 `currentVersion=3.11.18`、`pendingTargetVersion=3.11.18`、`reloadAttemptVersion=3.11.18`。
- **判定：PASS（本次 V3.11.18 handoff 與 bundle confirmation）。** 此結果符合 ADR-005／AGENTS 的成功條件：預期 Worker 已 activated，且同時成為 registration active 與頁面 controller，之後才確認新 bundle。

### 本輪結論與邊界

- 同一份匯出保留了兩種不同結果：V3.11.17 為 handoff timeout；V3.11.18 為 controlled 並確認新 bundle。不得合併成單一「更新成功」結果。
- 這是一次 V3.11.18 實機更新成功樣本，不代表 Android 更新接管在所有情境已穩定，也未證明 V3.11.17 timeout 的平台根因已排除。
- 最終 marker 為 null／recovery count 為 0，僅描述匯出當下狀態；不作為過去沒有發生 timeout 的證據。
- **S5 狀態維持：** 本次新增一筆實機更新接管 PASS 證據；S5 尚未整體 EXIT PASS。仍須補足 timeout recovery／完整關閉重開、重啟後診斷連續性、Super Admin 匯出入口等既定實機驗收，以及 Android OS build、Chrome／WebView 版本與 standalone 模式資訊。
- **唯一 Next Step：** 以 Redmi Note 17／HyperOS 3 Android standalone 完成剩餘 S5 驗收項目；保留本次 V3.11.17 FAIL 與 V3.11.18 PASS 的分立證據，不重跑本次已成功的 3.11.18 更新流程。
