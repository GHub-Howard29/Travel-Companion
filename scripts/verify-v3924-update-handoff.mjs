import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const updateHook = readFileSync("src/hooks/useAppUpdate.ts", "utf8");
const appVersion = readFileSync("src/config/appVersion.ts", "utf8");

assert.match(appVersion, /APP_VERSION = "\d+\.\d+\.\d+"/);

const runtimeDisplayMode = updateHook.match(
  /const getRuntimeDisplayMode = \(\) => \{([\s\S]*?)\n\};/,
)?.[1] ?? "";
assert.match(runtimeDisplayMode, /canShowGeneralPrompt:\s*true/,
  "一般瀏覽器與 ChatGPT 內建瀏覽器也必須允許顯示非強制更新提示");
assert.match(runtimeDisplayMode, /isInstalledApp[\s\S]*isIosDevice/,
  "保留 standalone 與 iOS 執行模式辨識，不以提示顯示資格取代安裝模式判斷");

assert.match(
  updateHook,
  /policy\.hasUpdate &&[\s\S]*\(policy\.isMandatoryForCurrentClient \|\| \(canShowGeneralPrompt && !isGeneralDismissed\)\)/,
  "一般瀏覽器可顯示非強制更新，mandatory 更新仍沿用原本的政策分支");
assert.match(
  updateHook,
  /if \(policy\.isMandatoryForCurrentClient\) return;[\s\S]*setIsGeneralDismissed\(true\)/,
  "稍後更新不得解除 mandatory 更新提示");

assert.match(
  updateHook,
  /onRegisteredSW\(_serviceWorkerUrl, registration\) \{[\s\S]*requestServiceWorkerUpdate\(registration \?\? null, true\)/,
  "PWA 註冊完成後必須主動檢查新版 Service Worker",
);

assert.match(
  updateHook,
  /handleVisibilityChange[\s\S]*document\.visibilityState !== "visible"[\s\S]*requestServiceWorkerUpdate\(\)/,
  "PWA 回到前景時必須主動檢查 Service Worker 更新",
);

assert.match(
  updateHook,
  /lastWorkerUpdateCheckAtRef[\s\S]*< 30000/,
  "前景更新檢查必須節流，避免頻繁請求 sw.js",
);

assert.match(
  updateHook,
  /const hasActivatedReplacement = \(\) =>\s*hasStableActivatedReplacement\(registration, previousController\)/,
  "只有 active 已替代舊 controller 且 waiting／installing 都已清空時，才可視為穩定替代 worker",
);

assert.match(
  updateHook,
  /const activatedReplacement = hasStableActivatedReplacement\([\s\S]*registration,[\s\S]*previousController,[\s\S]*\)[\s\S]*activatedReplacement && navigator\.serviceWorker\.controller === registration\.active[\s\S]*reloadOnce\(latestMetadata\.version\)/,
  "只有 replacement worker 已穩定且已控制目前頁面時，才可直接重新載入",
);

assert.match(
  updateHook,
  /const waitingWorker = registration\.waiting;[\s\S]*const expectedWorker = waitingWorker \?\? \(activatedReplacement \? registration\.active : null\)[\s\S]*if \(!expectedWorker\)/,
  "SKIP_WAITING 僅針對 waiting worker；已 active 的 replacement 則只等待 clientsClaim 接管",
);
assert.match(
  updateHook,
  /if \(waitingWorker\) \{[\s\S]*recordUpdateDiagnostic\("skip-waiting-requested"[\s\S]*sendSkipWaitingWithAck\(waitingWorker\)/,
  "初始更新只能對當次捕捉到的 waiting Worker 發送一次 SKIP_WAITING，並等待 Worker ACK",
);

assert.match(
  updateHook,
  /setPendingUpdateVersion\(latestMetadata\.version\)[\s\S]*if \(waitingWorker\) \{[\s\S]*sendSkipWaitingWithAck\(waitingWorker\)/,
  "發出單次 SKIP_WAITING 前必須保存待套用版本，讓新 document 能核對目標版本",
);
assert.doesNotMatch(updateHook, /updateServiceWorkerRef|updateServiceWorker!\(false\)/,
  "handoff 不得依賴 Workbox helper Promise 冒充 Worker ACK");

assert.match(
  updateHook,
  /HANDOFF_TIMEOUT_MS = 15000/,
  "PWA handoff 採固定 15 秒上限，逾時後停止自動刷新並顯示復原方式",
);

assert.match(
  updateHook,
  /const checkForHandoff = \(\) => \{[\s\S]*const state = getState\(\);[\s\S]*if \(state\) finish\(state\)/,
  "handoff 檢查必須同時監聽 worker 狀態與 controller 狀態",
);

assert.match(
  updateHook,
  /if \(handoffState === "controlled"\) \{[\s\S]*reloadOnce\(latestMetadata\.version\)/,
  "只有新 Worker 已控制目前頁面時，才由唯一 reload owner 重新載入",
);
assert.doesNotMatch(
  updateHook,
  /handoffState === "active"/,
  "Worker 僅進入 active 但尚未控制目前頁面時，不可觸發刷新",
);

const activatedReplacementBlock = updateHook.match(
  /if \(activatedReplacement && navigator\.serviceWorker\.controller === registration\.active\) \{([\s\S]*?)\n      \}/,
)?.[1] ?? "";
assert.match(
  activatedReplacementBlock,
  /reloadOnce\(latestMetadata\.version\)/,
  "replacement 已控制目前頁面時，必須由唯一更新流程重新載入",
);

assert.doesNotMatch(
  updateHook,
  /workerReadyRef|safeReloadWorkerRef/,
  "更新流程不可保留跨次嘗試的過期 worker ready 狀態",
);

assert.match(
  updateHook,
  /waitForUpdateWorkerReady\([\s\S]*\(\) => Boolean\(registration\.waiting\)/,
  "新版 ready 判斷必須以當次 registration.waiting 為準，不可使用過期全域旗標",
);
assert.match(updateHook, /UPDATE_DIAGNOSTICS_KEY[\s\S]*MAX_UPDATE_DIAGNOSTICS = 20[\s\S]*recordWorkerSnapshot/,
  "更新診斷必須限制本機保存筆數並記錄 Worker 快照");
assert.match(updateHook, /controllerchange[\s\S]*expected-worker-statechange[\s\S]*handoff-result/,
  "更新診斷必須保留 controller 與 Worker 生命週期事件及最終結果");
assert.match(updateHook, /performance\.now\(\)[\s\S]*updateCheckCompletedAt[\s\S]*installStartedAt/,
  "更新準備計時必須使用單調時鐘並分開標記檢查與 Worker 安裝階段");
assert.match(updateHook, /recordUpdateDiagnostic\("worker-install-start"/,
  "更新診斷必須記錄 Worker 安裝起點");
assert.match(updateHook, /recordUpdateDiagnostic\("worker-installed"/,
  "更新診斷必須記錄 Worker 進入 installed");
assert.match(updateHook, /recordUpdateDiagnostic\("worker-preparation-result"/,
  "更新診斷必須記錄準備結果");
assert.match(updateHook, /updateCheckElapsedMs[\s\S]*workerInstallElapsedMs[\s\S]*updatePreparationElapsedMs/,
  "更新匯出必須可區分更新檢查、Worker 安裝及整體準備耗時");
assert.match(updateHook, /result,\s*ready,[\s\S]*workerState[\s\S]*"redundant"[\s\S]*"timeout"/,
  "Worker 準備診斷必須區分 ready、redundant 與 timeout");
assert.match(updateHook, /MANUAL_HANDOFF_RETRY_VERSION_KEY[\s\S]*markManualHandoffRetryVersion[\s\S]*getManualHandoffRetryVersion/,
  "人工 handoff retry 必須以 target version 持久限制一次");
const retryBlock = updateHook.match(
  /const retryHandoff = useCallback\(async \(\) => \{([\s\S]*?)\n  \}, \[reloadOnce\]\);/,
)?.[1] ?? "";
assert.match(retryBlock, /registration\.waiting !== worker[\s\S]*worker\.state !== "installed"/,
  "人工 retry 必須重新確認原 Worker 仍是 waiting／installed");
assert.match(retryBlock, /markManualHandoffRetryVersion\(targetVersion\)[\s\S]*sendSkipWaitingWithAck\(worker\)/,
  "人工 retry 必須先持久記錄 target version，再只對原 waiting Worker 發送 SKIP_WAITING 並取得 ACK");
assert.doesNotMatch(retryBlock, /registration\.update\(|checkVersionPolicy\(|beforeUpdate|fetchLatestVersionMetadata/,
  "人工 retry 不得重新下載、檢查版本或執行資料 preflight");
assert.match(updateHook, /getManualHandoffRetryVersion\(\) === currentTargetVersion[\s\S]*restoreManualHandoffRetryExhausted\(\)[\s\S]*return;/,
  "同一 target version 的人工 retry 用完後，即使重新載入頁面也不得再次進入更新流程");

const workerAck = readFileSync("public/sw-handoff-ack.js", "utf8");
const viteConfig = readFileSync("vite.config.ts", "utf8");
assert.match(viteConfig, /importScripts:\s*\[\s*['"]sw-handoff-ack\.js['"]\s*\]/,
  "Workbox generated Service Worker 必須載入 Worker ACK listener");
assert.match(workerAck, /event\.data\?\.type !== "SKIP_WAITING"[\s\S]*event\.ports\?\.\[0\][\s\S]*SKIP_WAITING_ACK/,
  "Worker 只對既有 SKIP_WAITING message 的 MessagePort 回覆 ACK");
assert.doesNotMatch(workerAck, /self\.skipWaiting\(/,
  "ACK listener 不得自行呼叫 skipWaiting；接管仍由 Workbox 既有 handler 執行");

const updatePrompt = readFileSync("src/components/UpdatePrompt.tsx", "utf8");
const versionInfo = readFileSync("src/components/VersionInfoModal.tsx", "utf8");
const app = readFileSync("src/App.tsx", "utf8");
assert.match(updatePrompt, /isHandoffRetryScreen[\s\S]*canRetryHandoff[\s\S]*再試一次/,
  "handoff recovery 畫面只在符合條件時提供一次「再試一次」按鈕");
assert.match(updatePrompt, /isHandoffRetryScreen[\s\S]*畫面更新沒有完成，請再試一次。/,
  "handoff recovery 畫面使用面向使用者的精簡文案");
const handoffRetryScreen = updatePrompt.match(
  /\{isHandoffRetryScreen \? \(([\s\S]*?)\n        \) : \(/,
)?.[1] ?? "";
assert.doesNotMatch(handoffRetryScreen, /稍後更新|重新接管|Service Worker 控制|handoff timeout/,
  "handoff recovery 畫面不得出現稍後更新或技術性接管文字");
assert.match(handoffRetryScreen, /onRetryHandoff[\s\S]*再試一次/,
  "再試一次必須沿用原本的單次 Worker handoff retry callback");
assert.match(updatePrompt, /isCompletedScreen[\s\S]*目前已是最新版本。/,
  "更新成功畫面只顯示最新版本確認");
const completedScreen = updatePrompt.match(
  /\{!isCompletedScreen && !isHandoffRetryScreen && \(([\s\S]*?)\n        \)\}\s*\n\s*\{isHandoffRetryScreen \?/,
)?.[1] ?? "";
assert.match(completedScreen, /releaseNotes\.map|releaseDate/,
  "更新成功畫面排除內容區塊，內容區塊仍留在一般更新畫面");
assert.match(updatePrompt, /\{!isCompletedScreen && !isHandoffRetryScreen && \(/,
  "版本資訊、發布日期及更新內容只在一般更新畫面渲染");
assert.match(updatePrompt, /isCompletedScreen \|\| isMandatoryUpdate[\s\S]*我知道了/,
  "更新成功畫面只提供我知道了按鈕");
assert.doesNotMatch(updatePrompt, /重新啟動 App|onRestart/,
  "錯誤 UI 不得再顯示與實際行為不符的重新啟動 App 按鈕");
assert.match(updatePrompt, /updateError && !handoffRecoveryRequired[\s\S]*重試更新/,
  "只有尚未進入 handoff recovery 的下載／preflight 錯誤才可重試更新");
assert.match(updatePrompt, /!updateError \|\| !isUpdateAvailable \|\| !handoffRecoveryRequired/,
  "handoff recovery 狀態不得顯示重新下載／重試更新主按鈕");
assert.match(updatePrompt, /請從 Android 最近使用的 App 完整關閉 Travel-Companion/,
  "沒有可用 waiting Worker 或人工 retry 失敗時必須提示完整關閉重開");
assert.match(app, /onRetryHandoff=\{handleHandoffRetry\}/,
  "UpdatePrompt 的重新接管入口必須連接 hook 專用 handoff retry");
assert.doesNotMatch(updatePrompt, /onCopyDiagnostics|複製診斷資訊/,
  "診斷匯出入口不得留在不固定出現的更新錯誤提示");
assert.match(versionInfo, /onCopyPwaDiagnostics[\s\S]*複製 PWA 更新診斷/,
  "PWA 診斷必須固定在版本資訊內提供複製入口");
assert.match(app, /canUseDiagnostics=\{canUseAdminDiagnostics\(/,
  "版本資訊內的 BUG039 與 PWA 診斷入口必須使用共同管理者權限判斷");

console.log("V3.10.7 PWA 主動更新檢查與 active-worker handoff regression 通過.");
