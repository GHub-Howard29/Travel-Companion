# ADR-002 補充調查紀錄：2026-11-29 Weather cache 重複請求修正

**狀態：** Implementation Completed（本機隔離測試、靜態契約與 production build 通過）
**日期：** 2026-11-29
**關聯：** [ADR-002 新事件調查](ADR-002-V3.11.7-regression-investigation.md)
**授權：** 使用者明確授權先前提出的三項 Weather 最小修正，並要求同步完成文件進度紀錄。

## 範圍

本次只修改前端 Weather cache suppression、long-range 暫時快取、Weather Effect target dependency、相關 regression tests 及文件。未修改 Pending autosync、Save RPC、Edge Function、DB schema／RPC、正式資料、部署設定；未查詢／寫入正式 Supabase，未操作本機 DB，未部署，未 commit／push。

## 根因確認

1. **Terminal ineligible cache mismatch：** Edge Function 回傳 `status: ineligible, refresh_stopped: true` 時可能沒有 `weather`／`fetched_at`。cache loader 原本保留此 terminal entry，但 request suppressor 額外要求舊 weather 與 fetched_at，導致同一 date/place/arrival/departure target 再次 invoke。隔離 Vite SSR harness 已重現相同目標第二次 request 仍發 invoke。
2. **Long-range cache 丟失：** Edge Function 回傳 `long_range` 不帶 `refresh_stopped`，亦無 weather/fetched_at；loader 原本會丟棄此 entry，故相同 target 再次 request。隔離 Vite SSR harness 已重現第二次 invoke。
3. **Effect 放大器：** `ItineraryPage.tsx` Weather Effect 原本直接依賴整份 `trip.content.daysData` reference；新增／修改一般卡片等無關資料變更亦可重新執行，掃描並重送所有啟用天氣卡片。改以實際 Weather targets 組成的 signature 作 dependency。

## 最小修正

- `src/services/weatherForecastService.ts`：terminal `refresh_stopped` 在 `card/date/place/arrival/departure` 完全吻合時直接抑制請求，不再要求必須存在 weather/fetched_at；目標任一欄位變更即可重新查詢。
- `src/services/weatherForecastService.ts`：對 `long_range` 結果建立 6 小時 `retry_after`。期限內保留快取並抑制相同目標重查；期限到期後 loader 不再保留此 entry，允許再次查詢。這是暫時冷卻，不是永久停止，也未改 Edge／DB eligibility 或 TTL。
- `src/components/ItineraryPage.tsx`：新增 `weatherTargetSignature`，由啟用天氣卡片的 `card_id/place_id/forecast_date/arrival_time/departure_time` 排序組成；Effect 不再依賴整份 `daysData` object。一般卡片的其他欄位或排序變更不會使 Weather targets 改變。
- `scripts/test-weather-request-dedupe.mjs`：新增 no-weather terminal ineligible、地點／時間變更解除 suppression、long-range 冷卻期限內不重查及期限到期可重查的隔離動態測試。
- `scripts/verify-v3101-weather-forecast.mjs`：更新舊 source-contract 斷言，並加入 Weather target signature dependency 檢查。

## 驗證結果

- `npm run test:weather-request-dedupe` — PASS（真實 Vite SSR service module + synthetic Supabase invoke；無 DB／正式網路）。
- `npm run verify:v3101-weather-forecast` — PASS。
- ESLint：`src/services/weatherForecastService.ts`、`src/components/ItineraryPage.tsx`、`scripts/test-weather-request-dedupe.mjs`、`scripts/verify-v3101-weather-forecast.mjs`，`--max-warnings 0` — PASS。
- `npx tsc -p tsconfig.app.json --noEmit` — PASS。
- `npx tsc -p tsconfig.node.json --noEmit` — PASS。
- `npm run build` — PASS，job `job-1795882281491-e7i1yo`，exit code 0；所有既有 verifier、App／Node TypeScript、Vite production bundle、PWA precache、postbuild Browser Security／Weather Bundle checks 均通過。

## 尚未完成／明確排除

- 2026-11-28 正式窗口 `tc_save_itinerary_days` 43 次與 `weather-forecast` POST 35 次：本修正已處理可重現的 Weather 重複請求機制；**尚未證明 43 次 Save RPC 全由 Weather writeback 引起**。Weather Effect 每次完成最多對符合條件的卡片合併保存一次，不能用本次 cache defect 單獨解釋 43 次 Save。
- Pending autosync／`currentTrip` churn 是否在該正式窗口造成額外 Save，仍待獨立證據；本次依授權不修改該路徑。
- 本次未 mount 完整 React `ItineraryPage` + Auth／Lease／Save integration；Effect signature 避免無關資料變動觸發，由 source contract／dependency 驗證，未做完整 UI E2E。

## 狀態與下一步

- **Weather cache 重複請求缺陷：Implementation Completed。** 隔離動態測試、source contract、TypeScript、ESLint、完整 production build 全通過。
- **43 次 Save RPC 的完整 caller 歸因：OPEN。** 繼續沿既有安全界線追查正式保存 caller／Pending autosync，不重跑已完成 Weather cache 測試，不把兩者混為同一根因。
