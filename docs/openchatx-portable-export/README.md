# OpenChatX Portable Export

此目錄保存可移植的 OpenChatX 設定文字定義。原有匯出內容予以保留；本次新增 A 端自訂 Toolbox `travel-companion-engineering` 的完整五項 Skills 與 Skill Routing Rule。

## 本次新增（Travel Companion Engineering）

- `travel-companion-engineering/skills/systematic-debugging/SKILL.md`
- `travel-companion-engineering/skills/test-driven-development/SKILL.md`
- `travel-companion-engineering/skills/verification-before-completion/SKILL.md`
- `travel-companion-engineering/skills/writing-plans/SKILL.md`
- `travel-companion-engineering/skills/travel-companion-skill-router/SKILL.md`
- `travel-companion-engineering-skill-routing.mdc`

上述五份 Skill 取自公司端 Toolbox 的實際 SKILL.md，保留專案客製內容。Rule 由公司端 Rules Toolbox 匯出，設定為 `mode=agent_requested`、`alwaysApply=false`、空 globs；它不強制全域載入。

## 單項安裝／覆蓋原則

1. 本次只處理上述五項 Skill 與一項 Rule，且每次只執行一項。
2. 目標不存在時新增；同名已存在時，以本次指定的來源資料夾／檔案覆蓋該單一項目（`replace=true`）。
3. 覆蓋只限明確指定的 Skill 或 Rule，不批次替換整個 Toolbox，不刪除、不改名，也不處理清單以外的項目。
4. 若目標主機不支援單項覆蓋，只有在能確認等效單項替換方式時才執行；否則停止該項並回報。
5. 不影響其他 Toolbox、Rules、MCP、Provider、Node、Project 或 Agent 設定。
6. 安裝成功後必須讀回 Skill／Rule 驗證內容及設定；僅工具回報成功不等於驗收完成。

## 安裝

完整步驟、單項新增／覆蓋指令及驗收 Prompt，請見 [INSTALL.md](INSTALL.md)。

## 原有匯出內容（保留）

本次不修改以下原有項目：
- `global-skill-loading-rule.mdc`
- `openchatx-tool-usage/SKILL.md`
- `travel-companion-evidence-efficient/SKILL.md`
- `travel-companion-evidence-efficient-original/SKILL.md`
- `engineering-decision-guard-trigger.mdc`
- `engineering-decision-guard/SKILL.md`
- `node-rule-template.mdc`
- `rule-template`

## 範圍限制

匯出包包含 Rule／Skill 的文字定義，不包含 Toolbox 註冊狀態、MCP 連線、Provider、Node、Project 或其他主機設定。
