import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { canUseAdminDiagnostics } from "../src/permissions/diagnosticsAccess.ts";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(root, path), "utf8");
const updateHook = read("src/hooks/useAppUpdate.ts");
const app = read("src/App.tsx");
const updatePrompt = read("src/components/UpdatePrompt.tsx");
const versionInfo = read("src/components/VersionInfoModal.tsx");
const workspace = read("src/hooks/useTripWorkspace.ts");

const allowedContext = {
  isSignedIn: true,
  userEmail: "admin-one@example.invalid",
  role: "super_admin",
};
assert.equal(canUseAdminDiagnostics(allowedContext), true, "已登入的 super_admin 應可使用診斷");
assert.equal(
  canUseAdminDiagnostics({ ...allowedContext, isSignedIn: false }),
  false,
  "未登入即使保留舊 Email 也必須拒絕",
);
assert.equal(
  canUseAdminDiagnostics({ ...allowedContext, userEmail: null }),
  false,
  "沒有登入 Email 必須拒絕",
);
assert.equal(
  canUseAdminDiagnostics({ ...allowedContext, role: "trip_editor" }),
  false,
  "行程編輯者不是系統管理者",
);
assert.equal(
  canUseAdminDiagnostics({ ...allowedContext, role: "user" }),
  false,
  "一般參與者不是系統管理者",
);
assert.equal(
  canUseAdminDiagnostics({ ...allowedContext, role: "guest" }),
  false,
  "訪客不是系統管理者",
);

assert.match(
  workspace,
  /from\("admin_users"\)[\s\S]*\.eq\("email", userEmail\)/,
  "管理者角色必須由目前登入 Email 對應的 admin_users 記錄決定",
);
assert.match(
  workspace,
  /profile\?\.role === "super_admin"/,
  "只有目前登入 Email 的 super_admin 記錄可映射為系統管理者",
);

const confirmationBody = updateHook.match(
  /const confirmPendingUpdateForCurrentBundle = \(\) => \{([\s\S]*?)\n\};/,
)?.[1] ?? "";
const confirmedIndex = confirmationBody.indexOf('recordUpdateDiagnostic("reload-bundle-confirmed"');
assert.ok(confirmedIndex >= 0, "bundle match 必須留下 reload-bundle-confirmed");
assert.ok(
  confirmedIndex < confirmationBody.indexOf("setStoredAppVersion(APP_VERSION)"),
  "成功事件必須在清除 marker／更新 seen version 前記錄",
);
const mismatchBranch = confirmationBody.match(
  /if \(pendingVersion !== APP_VERSION\) \{([\s\S]*?)\n  \}/,
)?.[1] ?? "";
assert.match(mismatchBranch, /recordUpdateDiagnostic\("reload-bundle-mismatch"/);
assert.doesNotMatch(mismatchBranch, /clearPendingUpdateVersion|clearReloadAttemptVersion/);

assert.match(updateHook, /pendingTargetVersion:/);
assert.match(updateHook, /reloadAttemptVersion:/);
assert.match(updateHook, /sessionRecoveryCount:/);
const localStorageReader = updateHook.match(
  /const readLocalStorageDiagnosticValue = \(key: string\): string \| null => \{([\s\S]*?)\n\};/,
)?.[1] ?? "";
assert.match(localStorageReader, /try[\s\S]*localStorage\.getItem[\s\S]*catch[\s\S]*return null/);
const sessionStorageReader = updateHook.match(
  /const readSessionRecoveryCount = \(\): number \| null => \{([\s\S]*?)\n\};/,
)?.[1] ?? "";
assert.match(sessionStorageReader, /try[\s\S]*sessionStorage\.getItem[\s\S]*catch[\s\S]*return null/);
assert.match(sessionStorageReader, /if \(value === null\) return 0/);
const recordDiagnosticBody = updateHook.match(
  /const recordUpdateDiagnostic = \(event: string, details\?: Record<string, unknown>\) => \{([\s\S]*?)\n\};/,
)?.[1] ?? "";
assert.match(recordDiagnosticBody, /catch[\s\S]*console\.warn/);
const copyDiagnosticsBody = updateHook.match(
  /const copyUpdateDiagnostics = useCallback\(async \(\): Promise<boolean> => \{([\s\S]*?)\n  \}, \[latestMetadata\.version\]\);/,
)?.[1] ?? "";
assert.ok(copyDiagnosticsBody, "PWA 匯出函式必須存在");
assert.doesNotMatch(copyDiagnosticsBody, /localStorage\.setItem|localStorage\.removeItem|sessionStorage\.setItem|sessionStorage\.removeItem/);

assert.doesNotMatch(updatePrompt, /onCopyDiagnostics|複製診斷資訊/);
assert.match(versionInfo, /onCopyPwaDiagnostics/);
assert.match(versionInfo, /複製 PWA 更新診斷/);
assert.match(app, /canUseAdminDiagnostics/);
assert.match(app, /onCopyPwaDiagnostics=\{copyUpdateDiagnostics\}/);
assert.match(app, /canUseDiagnostics=\{canUseAdminDiagnostics\(/);

const bugAndPwaGates = versionInfo.match(/canUseDiagnostics &&/g) ?? [];
assert.ok(bugAndPwaGates.length >= 2, "PWA 與 BUG039 入口必須共用相同 canUseDiagnostics gate");

console.log("ADR-005 PWA 診斷事件、匯出入口及管理者權限 regression 通過。");
