# Travel Companion Engineering — 追加安裝指南

本指南只新增本次匯出的 A 端自訂 Skills 與 Skill Routing Rule。請先將整個 `openchatx-portable-export` 目錄複製到目標主機，再依下列方式逐項安裝。

## 本次新增項目

| 類型 | 項目 | 目標識別 |
|---|---|---|
| Skill | Systematic Debugging | `systematic-debugging` |
| Skill | Test-Driven Development | `test-driven-development` |
| Skill | Verification Before Completion | `verification-before-completion` |
| Skill | Writing Plans | `writing-plans` |
| Skill | Travel-Companion Skill Router | `travel-companion-skill-router` |
| Rule | Travel-Companion Engineering Skill Routing | `travel-companion-engineering-skill-routing` |

所有 Skills 的內容均來自 A 端 Toolbox 的實際 `SKILL.md`；Rule 由 A 端 Rules Toolbox 匯出。Rule 設定為 `agent_requested`、`alwaysApply=false`、空 globs。

## 安裝前提與重要差異

- 目標 Toolbox ID 預期為 `travel-companion-engineering`。先以 Toolbox 清單確認。
- 目前 B 端已安裝四項同名 Skills，但內容是官方原始版本，與本匯出客製版本不同。
- 本指南採用「指定來源檔案單項新增／覆蓋」：目標不存在時新增；同名已存在時，以本次指定的來源檔案覆蓋該項。
- 覆蓋範圍只限本次指令明確列出的單一 Skill 資料夾或單一 Rule 檔案；不得批次匯入整個目錄、不得處理未列出的項目，也不得刪除或重建 Toolbox。
- 目標主機若不支援單項 `replace=true`，先查明其正式支援的單項替換方式；無法確保只替換指定項目時停止該項並回報，不得改用整包替換。

## 步驟 1：確認來源資料夾

確認下列路徑存在，且每個 Skill 子資料夾都有 `SKILL.md`：

```text
<portable-export>\travel-companion-engineering\skills\
```

Rule 檔案：

```text
<portable-export>\travel-companion-engineering-skill-routing.mdc
```

`<portable-export>` 替換成目標主機實際複製的匯出資料夾完整路徑。

## 步驟 2：逐項新增 Skills

**每次只執行一個 Skill 的指令。** 不可一次批次匯入整個目錄。先查詢目標主機實際工具 Schema（例如 `store_skill`、`toolbox_list`），以下操作參數僅能在目標主機查證支援後使用。

### 2.1 新增 router Skill（B 端目前缺少）

在目標主機 OpenChatX 執行：

```text
請只新增本次指定的 travel-companion-skill-router Skill，不要安裝或更新其他 Skill。

來源：
D:\Project\Travel-Companion\docs\openchatx-portable-export\travel-companion-engineering\skills\travel-companion-skill-router

目標 Toolbox：
travel-companion-engineering

要求：
1. 先查詢本機 Toolbox 與 store_skill import 的實際 Schema。
2. 確認來源資料夾存在且 SKILL.md 可讀。
3. 使用正式 Skill 匯入工具處理這個單一來源資料夾，設定 replace=true：目標沒有同名 Skill 時新增；已有同名 Skill 時只以此來源資料夾覆蓋該 Skill。
4. replace=true 僅作用於本次指定的單一 Skill，不代表整個 Skills Toolbox 批次替換；不得刪除其他 Skills 或建立改名副本。
5. 匯入後搜尋 Skill，並以搜尋結果回傳的完整 name 原樣 load。
6. 讀回內容並確認與來源 SKILL.md 一致；確認 toolbox_list 顯示 enabled。
7. 不修改其他 Skills、Rules 或 Toolbox 設定。
```

### 2.2 安裝其餘四項 Skills

以下四項在 B 端已有同名官方 Skills；本次依指定來源檔案覆蓋原則，逐項以 A 端匯出內容更新既有項目。**每次只處理表格中的單一來源資料夾，不可批次匯入。**

| Skill | 單項來源資料夾 |
|---|---|
| `systematic-debugging` | `<portable-export>\travel-companion-engineering\skills\systematic-debugging` |
| `test-driven-development` | `<portable-export>\travel-companion-engineering\skills\test-driven-development` |
| `verification-before-completion` | `<portable-export>\travel-companion-engineering\skills\verification-before-completion` |
| `writing-plans` | `<portable-export>\travel-companion-engineering\skills\writing-plans` |

每一項分別執行以下指令，並將 `<skill-name>` 與 `<skill-source-folder>` 替換為表格中的單一項目：

```text
請只同步本次指定的單一 Travel-Companion Engineering Skill，使用指定來源檔案新增或覆蓋同名項目；不要處理其他 Skill。

Skill 名稱：<skill-name>
來源資料夾：<skill-source-folder>
目標 Toolbox：travel-companion-engineering

要求：
1. 查詢目標主機 Toolbox 與 Skill 匯入工具的實際 Schema，確認單項匯入支援 replace=true。
2. 確認上述唯一來源資料夾存在且 SKILL.md 可讀。
3. 使用正式 Skill 匯入工具，僅對這個來源資料夾執行 import，設定 replace=true：目標沒有同名 Skill 時新增；已有同名 Skill 時只以此來源覆蓋該 Skill。
4. 不需要先比較目標內容；不得刪除其他 Skills、建立改名副本或批次替換 Toolbox。
5. 匯入後搜尋該 Skill，將搜尋結果回傳的完整 name 原樣 load，讀回 Markdown 並確認與指定來源 SKILL.md 一致；確認 toolbox_list 顯示 enabled。
6. 若本機 Schema 不支援單項 replace=true，查明正式支援的單項替換方式；若無法確保只影響指定項目，停止該項並回報，不得改用整包替換。
7. 回報新增成功／覆蓋成功／未處理／失敗及實際讀回證據。
8. 本次只處理上述一個 Skill，不修改其他 Skills、Rules、Toolbox 設定或其他 OpenChatX 資源。
```

## 步驟 3：新增或覆蓋 Skill Routing Rule

在目標主機 OpenChatX 執行：

```text
請只同步本次指定的 Travel-Companion Engineering Skill Routing Rule，使用指定來源檔案新增或覆蓋同名項目；不要處理其他 Rule。

來源檔：
D:\Project\Travel-Companion\docs\openchatx-portable-export\travel-companion-engineering-skill-routing.mdc

目標 Rules Toolbox：
請先由本機 toolbox_list 確認實際 ID，通常為 rules。

要求：
1. 確認來源是存在且可讀的單一 .mdc 檔案。
2. 查詢本機 rule_manage import 的實際 Schema，確認支援 format=cursor 及 replace 參數。
3. 使用 rule_manage action=import，format=cursor，source=上述單一檔案，replace=true：目標不存在時新增；同名 Rule 已存在時，只以此來源檔案覆蓋該 Rule。
4. replace=true 僅作用於本次指定的單一 Rule，不代表整個 Rules Toolbox 批次替換；不得刪除其他 Rules 或重建 Toolbox。
5. 匯入後使用 rule_resolve 讀回，確認 Rule 名稱、內容及設定：mode=agent_requested、alwaysApply=false、globs=[]。
6. 確認內容只在 Travel-Companion 專案情境路由載入必要 Skill，且保留 AGENTS.md、Accepted ADR 及既有工作流程優先權。
7. 不修改其他 Rules、Skills、Toolbox、Provider、Node、MCP 或 Project。
```

## 步驟 4：驗收

以下驗收只讀取，不修改設定：

```text
請驗收本次同步的 Travel Companion Engineering 匯出項目，只讀取，不要建立、修改、覆蓋或刪除任何項目。

1. toolbox_list 確認 travel-companion-engineering Toolbox 存在且 enabled。
2. 確認 travel-companion-skill-router 已新增、enabled，且 SKILL.md 可讀。
3. 搜尋 travel-companion-skill-router，將搜尋結果完整 name 原樣傳入 load；讀回 Markdown 並確認與 portable export 來源內容一致。
4. rule_resolve 讀回 travel-companion-engineering-skill-routing，確認 mode=agent_requested、alwaysApply=false、globs=[]，內容與來源檔一致。
5. 對本次五項 Skills 分別搜尋並 load，確認讀回內容與各自指定來源 SKILL.md 一致，且均啟用。
6. 確認每項覆蓋只影響指定名稱，其他 Toolbox／Rules／Skills 均未變更。
7. 不更動本次清單以外的 Toolbox／Rules／Skills，也不做 Git、資料庫或部署操作。

回報每項「新增成功／覆蓋成功／失敗」，附實際工具讀回證據。
```

## 安裝範圍

本次指令只涵蓋五項 Skill 與一項 Rule。它不包含 Toolbox 全域設定、工具、MCP、Provider、Node、Project、Agent、Git 或資料庫設定。

**完整複製狀態判定：** 只有五項 Skill 均與 A 端自訂內容一致、Rule 讀回一致，且啟用狀態確認後，才能判定 B 端完整複製成功。
