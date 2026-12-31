/**
 * App 版本歷史
 *
 * 保留已發布版本的摘要資訊。
 * 只保留過去版本摘要。
 * 目前版本與本次更新內容由 appVersion.ts 顯示，避免在版本歷史重複洗版。
 */
export type VersionHistoryItem = {
  version: string;
  date: string;
  isMandatoryRelease: boolean;
  notes: string[];
};

export const VERSION_HISTORY: VersionHistoryItem[] = [
  {
    version: "3.11.41",
    date: "2026-12-31",
    isMandatoryRelease: false,
    notes: [
      "更新版本提示文案，清楚呈現本次版本內容。",
      "新增全球旅行小知識與每日行程出發倒數（出發當天隱藏）。",
      "資訊卡片支援展開／收合，並改善共用元件穩定性。",
      "修正日期切換選取樣式，避免桌面版短暫位移與手機星期文字換行。",
    ],
  },
  {
    version: "3.11.40",
    date: "2026-12-27",
    isMandatoryRelease: false,
    notes: [
      "修正無編輯權限使用者仍顯示每日行程「管理」入口的問題。",
      "修正缺少有效地點身分的天氣卡片讀取錯誤，避免 ItineraryPage render exception 導致白畫面。",
    ],
  },
  {
    version: "3.11.39",
    date: "2026-12-27",
    isMandatoryRelease: false,
    notes: [
      "明確一般 Git commit／push 僅同步 develop 與 origin/develop；只有明確進行發布流程時才同步 main。",
    ],
  },
  {
    version: "3.11.38",
    date: "2026-12-26",
    isMandatoryRelease: false,
    notes: [
      "新增 MAPCODE 兩階段往返驗證，避免錯誤碼值被顯示或保存。",
      "完成台灣地點錯碼拒絕及日本地點轉換的實機整合驗收。",
    ],
  },
  {
    version: "3.11.37",
    date: "2026-12-24",
    isMandatoryRelease: false,
    notes: [
      "新增 MAPCODE 手動輸入與嚴格格式／範圍驗證，支援全形數字及星號即時轉半形。",
      "手動 MAPCODE 優先於自動轉換；清除手動值後恢復自動轉換流程。",
      "純文字模式保留手動 MAPCODE 與 Mapion 搜尋連結；複製卡片完整沿用地點及 MAPCODE。",
      "強化已確認地點的座標讀取與驗證，支援 MAPCODE 桌面轉換流程。",
    ],
  },
  {
    version: "3.11.36",
    date: "2026-12-18",
    isMandatoryRelease: false,
    notes: [
      "修正既有旅程封面 metadata-only CAS 保留原始 DB daysData snapshot，維持 ADR-001 Save RPC 保護。",
      "封面 metadata 保存失敗時，依 ADR-007 cleanup intent 安全清理未引用的新圖片。",
      "BUG044 正式旅程保存／重新載入 E2E 仍待使用者驗收。",
    ],
  },
  {
    version: "3.11.35",
    date: "2026-12-18",
    isMandatoryRelease: false,
    notes: [
      "改善旅程封面照片壓縮，依序降低輸出尺寸並維持原始比例，以 120 KiB 為目標上限。",
      "補強 Metadata CAS 資料庫錯誤 SQLSTATE 分類，供既有旅程封面保存失敗診斷。",
    ],
  },
  {
    version: "3.11.34",
    date: "2026-12-17",
    isMandatoryRelease: false,
    notes: [
      "修正旅程刪除後瀏覽器仍顯示舊旅程的快取同步問題。",
      "修正自行上傳的景點照片無法顯示，並將景點照片裁切與輸出獨立為 640×640。",
      "調整旅程封面顯示構圖：左右填滿，垂直留白以模糊背景補足。",
    ],
  },
  {
    version: "3.11.33",
    date: "2026-12-17",
    isMandatoryRelease: false,
    notes: [
      "調整每日行程操作介面、地點操作說明及活動標題帶入配置。",
      "整合長期天氣預報提醒，調整顯示天氣欄位與提醒呈現方式。",
      "調整旅程封面載入流程，優先顯示本機快取並於背景更新雲端照片。",
      "修正桌面瀏覽器捲軸造成的水平偏移。",
    ],
  },
  {
    version: "3.11.32",
    date: "2026-12-15",
    isMandatoryRelease: false,
    notes: [
      "新增旅程封面介紹頁與 9:19.5（540×1170）自適應封面裁切及顯示。",
      "新增旅程可選擇封面，並支援編輯、更換及移除旅程封面。",
      "修正公開旅程匿名讀取與封面 Signed URL 權限分流。",
      "改善景點照片與旅程封面清理生命週期及重試處理。",
      "一般 USER／參與者封面權限 UI 與 Android standalone／手機實機驗收待補。",
    ],
  },
  {
    version: "3.11.31",
    date: "2026-12-11",
    isMandatoryRelease: false,
    notes: [
      "每日行程日期標題移除重複的 Day 代號，保留西曆星期及農曆日期。",
      "編輯旅程的顯示農曆、日本星期及公開行程選項收合至「其他設定」。",
      "Android standalone／手機實機驗收待補。",
    ],
  },
  {
    version: "3.11.30",
    date: "2026-12-11",
    isMandatoryRelease: false,
    notes: [
      "新增旅程時農曆日期與日本星期表示預設關閉，編輯既有旅程保留原設定。",
      "修正西曆日期轉換日本一字星期代號的計算，並納入 UI-02 註解 1～4。",
      "Android standalone／手機實機視覺驗收待補。",
    ],
  },
  {
    version: "3.11.29",
    date: "2026-12-10",
    isMandatoryRelease: false,
    notes: [
      "修正一般 Chrome 與非 standalone 瀏覽器可顯示非強制更新提示；mandatory 更新政策與既有 PWA handoff 不變。",
      "Android standalone 實機回歸列部署後待驗。",
    ],
  },
  {
    version: "3.11.28",
    date: "2026-12-10",
    isMandatoryRelease: false,
    notes: [
      "Time Adjustment 保留已接受／手動設定的站點時間，並顯示未變動站點原到達與離開時間。",
      "新增每日「重整路線」，重新整理合資格路段且不修改卡片時間。",
      "Android／手機實機回歸列部署後待驗。",
    ],
  },
  {
    version: "3.11.27",
    date: "2026-12-10",
    isMandatoryRelease: false,
    notes: [
      "移除排序後「預覽新時間」入口；排序只保存順序，保留獨立 Time Adjustment。",
      "Android／手機實機回歸列正式部署後待驗。",
    ],
  },
  {
    version: "3.11.26",
    date: "2026-12-10",
    isMandatoryRelease: false,
    notes: [
      "日本受限 Transit 可輸入人工分鐘並套用 Time Adjustment，補強人工值保存與 RecoveryError 隔離。",
      "修正刪除卡片後路段估算失敗時的多餘提醒。",
      "Android／手機實機回歸列正式部署後待驗。",
    ],
  },
  {
    version: "3.11.25",
    date: "2026-12-07",
    isMandatoryRelease: false,
    notes: [
      "行程管理取消交通方式選擇時退出管理模式，並改善照片拖放區提示。",
      "修正公共檢查清單同步提示閃爍，補強 Transit 地區限制分類與偏好保存。",
      "Android／手機實機回歸列正式部署後待驗。",
    ],
  },
  {
    version: "3.11.24",
    date: "2026-12-06",
    isMandatoryRelease: false,
    notes: [
      "改善大眾運輸估算失敗時的偏好保存，並補強 Google Routes provider 錯誤分類與 fallback 判斷。",
      "同步修正雲端保存測試，使其符合目前的版本保護／CAS 與專用保存流程。",
    ],
  },
  {
    version: "3.11.23",
    date: "2026-12-05",
    isMandatoryRelease: false,
    notes: [
      "改善大眾運輸路線問題的診斷資訊，方便確認實際查詢時間與結果。",
      "Android standalone PWA 松山 Transit 案例實機驗收仍待補。",
    ],
  },
  {
    version: "3.11.22",
    date: "2026-12-05",
    isMandatoryRelease: false,
    notes: [
      "改善大眾運輸路線參考時間的處理方式。",
      "Android standalone PWA 松山 Transit 案例實機驗收仍待補。",
    ],
  },
  {
    version: "3.11.21",
    date: "2026-12-05",
    isMandatoryRelease: false,
    notes: [
      "修正 Transit 出發時間依路線起點 IANA 時區轉換，並以當地 12:00 作為日間 fallback。",
      "修正 Google Routes API 省略／空 routes 欄位時的 no_route 分類。",
      "Android standalone PWA 松山 Transit 案例實機驗收仍待補。",
    ],
  },
  {
    version: "3.11.20",
    date: "2026-12-04",
    isMandatoryRelease: false,
    notes: [
      "修正增加旅程天數後首次保存的協調競態，補強跨 Session Pending／Lease 保護，並保留合併後仍有效的路段估算資料。",
      "修正 Weather interval 座標精度邊界判斷，避免浮點數微小差異造成錯誤的目標判定。",
      "Weather 新卡片即時顯示調查與最小補證已完成；未重現的歷史症狀保留為非阻塞未知。",
      "Trip Editor 的正式登入 Session／Supabase 讀回及跨裝置實機驗收、Map estimate 專屬雲端讀回證據仍依各自調查文件追蹤；本次發布不宣稱相關根因調查全部結案。",
    ],
  },
  {
    version: "3.11.19",
    date: "2026-12-03",
    isMandatoryRelease: false,
    notes: [
      "整合並修正 DIAG-01 本輪 Weather／Route 診斷觀測缺口及驗收缺陷，保留既有業務流程與診斷資料隱私邊界。",
      "修正非 Transit Route Estimate equality 對 Transit departureTimeBasis 的不適用比較；診斷差異不再誤判為 mismatch。",
      "明確剝除 Weather Edge diagnostic correlation 欄位，避免寫入 LocalStorage cache；校正靜態 verifier 以驗證契約而非特定語法。",
      "DIAG-01 本輪工作於 V3.11.19 暫時結束；後續新整合需求待使用者重新下達指令。此版本不代表 W／T／M 領域根因調查完成。",
    ],
  },
  {
    version: "3.11.18",
    date: "2026-12-02",
    isMandatoryRelease: false,
    notes: [
      "修正 PWA handoff timeout 後的恢復入口，提供一次有界人工重新接管並以 MessageChannel ACK 與 active／controller lifecycle 確認結果。",
      "Android standalone PWA 實機驗收仍待補；桌面 Chrome lifecycle integration 不等同 Android 實機驗收。",
    ],
  },
  {
    version: "3.11.17",
    date: "2026-12-02",
    isMandatoryRelease: false,
    notes: [
      "補齊 Weather 逐 target／eligibility／Effect／State／DOM／showWeather 診斷，以及 Route correlation／Edge stage／Provider attempt／Estimate save／reload 診斷。",
      "診斷僅觀測既有流程；正式登入 Session 診斷 logs E2E 與 Android standalone PWA 實機驗收仍待補。",
    ],
  },
  {
    version: "3.11.16",
    date: "2026-12-02",
    isMandatoryRelease: false,
    notes: [
      "修正 Weather Edge 診斷 Session gating：只有有效前端 correlation 且環境旗標開啟時，才產生額外診斷紀錄。",
      "Cron／排程不因後端 fallback UUID 取得額外診斷資格。",
    ],
  },
  {
    version: "3.11.15",
    date: "2026-12-02",
    isMandatoryRelease: false,
    notes: [
      "新增共用診斷 Session／Recorder，整合 Weather、Route、Trip Editor 診斷事件。",
      "補齊 Route Edge action correlation 與每次 Provider fetch 的獨立 attempt ID，附 4 項自動化測試。",
    ],
  },
  {
    version: "3.11.14",
    date: "2026-11-30",
    isMandatoryRelease: false,
    notes: [
      "修正 Weather fresh cache remount 重複呼叫 Edge Function 的問題。",
      "補齊 PWA bundle confirmation 診斷事件及 Super Admin 診斷入口。",
    ],
  },
  {
    version: "3.11.13",
    date: "2026-11-30",
    isMandatoryRelease: false,
    notes: [
      "修正刪除中間行程卡片後，新相鄰路段未自動重新估算的問題。",
      "保留路段診斷入口，供後續實機驗收與追蹤。",
    ],
  },
  {
    version: "3.11.12",
    date: "2026-11-30",
    isMandatoryRelease: false,
    notes: [
      "修正卡片保存自動建立路線估算後，在 itinerary sync rebase merge 中遭誤刪的問題。",
    ],
  },
  {
    version: "3.11.11",
    date: "2026-11-30",
    isMandatoryRelease: false,
    notes: [
      "加入卡片間路段資訊閃跳的暫時性本機診斷埋點，支援 Super Admin 手動追蹤並匯出 JSON。",
    ],
  },
  {
    version: "3.11.10",
    date: "2026-11-28",
    isMandatoryRelease: false,
    notes: [
      "修正 Checklist 複製來源載入重複下載完整旅程清單的問題，降低多旅程情境的重複雲端讀取。",
    ],
  },
  {
    version: "3.11.9",
    date: "2026-11-27",
    isMandatoryRelease: false,
    notes: [
      "修正自駕租車須知未顯示原生 special-info-self-guided 資訊的問題，保留既有資料與交通映射內容。",
    ],
  },
  {
    version: "3.11.8",
    date: "2026-11-27",
    isMandatoryRelease: false,
    notes: [
      "新增交通資訊映射至自駕須知的唯讀視圖，維持原始資料列與權限並支援雙頁獨立排序。",
      "修正 Other Info 同步 pending／failed 顯示及重試入口。",
      "路徑估算加入 keyed reservation 併發保護。",
    ],
  },
  {
    version: "3.11.7",
    date: "2026-11-26",
    isMandatoryRelease: false,
    notes: [
      "新增每日行程卡片依已儲存到達／離開時間計算單一區段天氣摘要，採獨立 Interval cache／RLS／RPC／Lease。",
      "依目的地 IANA timezone 與 DST 產生 UTC hourly window，既有 Daily 契約不變。",
    ],
  },
  {
    version: "3.11.6",
    date: "2026-11-25",
    isMandatoryRelease: false,
    notes: [
      "修正登入身份切換後旅程清單未即時 reconciliation 的問題，並隔離舊身份的非同步結果。",
      "修正登出期間 Workspace Loading、編輯 Lease heartbeat 與舊帳本識別的生命週期清理。",
      "保護已送出的保存及雲端待同步資料，避免身份切換或登出不當中斷。",
    ],
  },
  {
    version: "3.11.5",
    date: "2026-11-24",
    isMandatoryRelease: false,
    notes: [
      "修正每日行程卡片編輯與保存的跨裝置競態，統一使用 Trip 層級編輯租約保護。",
      "改善卡片管理與行程編輯的保存協調及狀態更新可靠性。",
      "移除不再使用的行程變更預覽／Journal 流程，簡化相關提示與同步狀態處理。",
    ],
  },
  {
    version: "3.11.4",
    date: "2026-11-22",
    isMandatoryRelease: false,
    notes: [
      "修正批次時間調整的無地點區段推斷與時間格式警告。",
      "改善行程卡片保存可靠性及編輯／保存整合。",
    ],
  },
  {
    version: "3.11.3",
    date: "2026-11-16",
    isMandatoryRelease: false,
    notes: [
      "改善 Android PWA 更新流程，確認 Service Worker 接管後才自動重新載入。",
      "自動更新失敗時提供安全的手動重新啟動流程，並加入本機診斷資訊複製功能。",
    ],
  },
  {
    version: "3.11.2",
    date: "2026-11-15",
    isMandatoryRelease: false,
    notes: [
      "改善共享帳本 Realtime 畫面與命令列 Trip Workspace 背景 Auth Health／Recovery 請求。",
      "修正 TRIP Excel 匯入相容性，並完成已發布版本的天氣與系統穩定性調整。",
    ],
  },
  {
    version: "3.11.1",
    date: "2026-11-13",
    isMandatoryRelease: false,
    notes: [
      "修正 Android PWA 更新時 Service Worker 接管判定，避免新版已啟用但頁面仍等待接管。",
      "確認新版 Worker 已實際控制目前頁面後才自動重新載入，並於新頁面核對目標版本。",
      "新增 reload 防循環保護；版本確認失敗時停止自動重載，避免反覆更新提示。",
    ],
  },
  {
    version: "3.11.0",
    date: "2026-11-13",
    isMandatoryRelease: false,
    notes: [
      "新增 TRIP 時可直接匯入標準 Excel 範本，建立 TRIP 基本資料與每日行程卡片。",
      "新增 V1 範本版本識別與匯入預覽，並由系統推導旅程天數。",
      "Excel 建立僅限 Super Admin，透過雲端整批交易與 request 冪等保護資料完整性。",
    ],
  },
  {
    version: "3.10.12",
    date: "2026-11-01",
    isMandatoryRelease: false,
    notes: [
      "每日行程卡片新增雲端重新驗證、離線 pending 保護與逐筆衝突處理。",
      "新增卡片編輯租約，避免不同裝置同時修改同一張卡片。",
      "背景同步不再顯示短暫同步提示，保留手動操作回饋與錯誤訊息。",
      "改善變更摘要更新方式，避免摘要畫面閃動。",
    ],
  },
  {
    version: "3.10.11",
    date: "2026-10-31",
    isMandatoryRelease: false,
    notes: [
      "修正 Android PWA 更新後無法自動重新載入新版的問題。",
      "修正九州歷史共用帳本紀錄者顯示。",
    ],
  },
  {
    version: "3.10.10",
    date: "2026-10-30",
    isMandatoryRelease: false,
    notes: [
      "新增額外天氣網站連結。",
      "修正已知顯示問題。",
    ],
  },
  {
    version: "3.10.9",
    date: "2026-10-21",
    isMandatoryRelease: false,
    notes: [
      "修正目的地日期／到達時間已過時的 W09 歷史天氣提示與停止更新狀態。",
      "此版本僅部署前端及版本 metadata；正式 weather-forecast Edge Function 未隨版更新，相關正式驗收債另行追蹤。",
    ],
  },
  {
    version: "3.10.8",
    date: "2026-10-21",
    isMandatoryRelease: false,
    notes: [
      "完成天氣文案定稿、歷史資料提示與狀態詳情收合。",
      "依預報目的地時區顯示最後更新時間與時區名稱。",
    ],
  },
  {
    version: "3.10.7",
    date: "2026-10-20",
    isMandatoryRelease: false,
    notes: [
      "修正天氣預報資格依目的地當地日期與到達時間判斷。",
      "完成天氣快取回寫精度修正與正式發布。",
    ],
  },

  {
    version: "3.10.6",
    date: "2026-10-18",
    isMandatoryRelease: false,
    notes: [
      "修正複製行程卡片後天氣請求的同步競態與租約更新誤判。",
      "完成 V3.10.6 PWA 更新接管流程與正式發布。",
    ],
  },
  {
    version: "3.10.5",
    date: "2026-10-18",
    isMandatoryRelease: false,
    notes: [
      "修正正式 weather-forecast CORS 白名單遺漏 x-travel-companion-client-id。",
      "保留既有 Edge Function 逾時、安全診斷碼、批次回應與 PWA 更新接管修正。",
    ],
  },
  {
    version: "3.10.4",
    date: "2026-10-18",
    isMandatoryRelease: false,
    notes: [
      "修正正式天氣請求逾時無回應與批次失敗丟失結果。",
      "補正版本歷史部署，確保 3.10.2、3.10.3 與 3.10.4 完整顯示。",
    ],
  },
  {
    version: "3.10.3",
    date: "2026-10-18",
    isMandatoryRelease: false,
    notes: [
      "修正 PWA 更新接管時的誤重載與重試更新循環。",
      "補上天氣更新的安全診斷碼與 opaque trace ID。",
    ],
  },
  {
    version: "3.10.2",
    date: "2026-10-18",
    isMandatoryRelease: false,
    notes: [
      "補上天氣更新失敗的安全診斷碼，並改善前端函式逾時與批次回應收斂。",
      "保留既有 Trip 授權、座標／天氣快取、租約與背景刷新規則。",
    ],
  },
  {
    version: "3.10.1",
    date: "2026-10-17",
    isMandatoryRelease: false,
    notes: [
      "新增行程卡片天氣預報、地點座標快取與天氣快取。",
      "加入背景定期更新，並在地點座標改變時保護天氣快取一致性。",
    ],
  },
  {
    version: "3.9.29",
    date: "2026-10-10",
    isMandatoryRelease: true,
    notes: [
      "修正三天行程日期按鈕分界：三天歸入首日／中間日配色規則。",
      "少於三天行程維持全白底；當天或選取日期只增加細紅框，不改變原有底色。",
      "最低支援版本維持 3.9.27，沿用既有 PWA 更新接管與離線同步規則。",
    ],
  },
  {
    version: "3.9.28",
    date: "2026-10-10",
    isMandatoryRelease: false,
    notes: [
      "調整每日行程日期按鈕配色：四天以上行程保留首日／中間日原有底色，末日白底。",
      "當天或選取日期只增加細紅框，不改變原有底色；三天以下行程日期按鈕統一白底。",
      "最低支援版本維持 3.9.27，沿用既有 PWA 更新接管與離線同步規則。",
    ],
  },
  {
    version: "3.9.27",
    date: "2026-10-09",
    isMandatoryRelease: true,
    notes: [
      "修正 PWA 更新接管在新版 worker 已 active 時仍等待逾時並誤報更新失敗的問題。",
      "共同清單退出管理時統一等待排序同步完成，避免切換頁面或行程時背景同步尚未完成。",
      "沿用 V3.9.26 的行程公開權限、離線同步與附件簽名網址 1 小時有效期規則。",
    ],
  },
  {
    version: "3.9.26",
    date: "2026-10-09",
    isMandatoryRelease: false,
    notes: [
      "行程公開／私人權限與受邀編輯者隔離正式完成，公開資料不再攜帶私人參與者 Email map。",
      "其他資訊與共同清單改由正規化資料表同步，保留離線變更與重新連線後的同步流程。",
      "帳本附件離線保存、重新連線上傳與失敗重試規則維持不變；既有照片簽名網址仍維持 1 小時有效期。",
    ],
  },
  {
    version: "3.9.25",
    date: "2026-10-08",
    isMandatoryRelease: false,
    notes: [
      "共用帳本照片同步在線上暫時失敗時，每隔 3 秒自動重試，最多共嘗試 5 次。",
      "自動重試只處理仍失敗的照片；已成功照片不重傳，第 5 次仍失敗後停止並等待使用者再次按同步。",
    ],
  },
  {
    version: "3.9.24",
    date: "2026-10-07",
    isMandatoryRelease: false,
    notes: [
      "PWA 啟動、回前景與恢復上線時主動檢查 Service Worker 更新。",
      "修正新版 worker 已 active 但舊頁面仍由舊 controller 控制時的重試更新循環；V3.9.23 → V3.9.24 PWA 真實更新回歸已通過。",
    ],
  },
  {
    version: "3.9.23",
    date: "2026-10-07",
    isMandatoryRelease: false,
    notes: [
      "修正帳本拍照返回後代記帳人被重設、私人清單同步回復舊狀態與多位數金額輸入問題。",
      "改善離線冷啟動，PWA 在開啟前已斷網時可直接使用已載入的本機行程與最後驗證使用者。",
    ],
  },
  {
    version: "3.9.22",
    date: "2026-10-01",
    isMandatoryRelease: false,
    notes: [
      "調整順序與時間重算分離，新增預覽新時間與到達／離開時間整合。",
      "餐飲與其他卡片可自行決定是否納入交通計算，被略過卡片不會中斷前後有效地點的交通鏈。",
      "修正 Trip 編輯版本基準、旅程刪除重試，以及套用新時間時交通時間／距離保存問題。",
    ],
  },
  {
    version: "3.9.21",
    date: "2026-10-01",
    isMandatoryRelease: false,
    notes: [
      "修正 Android PWA 更新接管後重新載入可能白畫面的問題。",
      "更新流程改為等待新版 Service Worker 完成啟用／接管確認後才允許重新載入，避免重複觸發更新。",
      "改善更新中的按鈕狀態，降低使用者誤以為更新中斷而重複點擊的情況。",
    ],
  },
  {
    version: "3.9.20",
    date: "2026-09-30",
    isMandatoryRelease: false,
    notes: [
      "其他資訊新增自訂子類別管理，可新增、改名、排序、顯示／隱藏、自動排列與恢復預設，既有資料會保留。",
      "改善每日行程與其他資訊編輯時的畫面聚焦，手機會等待可視視窗穩定後再將編輯框對齊上緣。",
      "統一取消按鈕與其他資訊管理操作樣式，並加強排列草稿、恢復預設與變更提示。",
    ],
  },
  {
    version: "3.9.19",
    date: "2026-09-30",
    isMandatoryRelease: false,
    notes: [
      "每日行程日期與卡片排版更精簡，長說明預設三行並可展開／收合，操作列更集中。",
      "精簡登入、同步、記帳、匯率、更新與照片設定提示，同時保留安全、離線與資料保護提醒。",
    ],
  },
  {
    version: "3.9.18",
    date: "2026-09-29",
    isMandatoryRelease: false,
    notes: [
      "其他資訊新增／編輯表單改為「取消／儲存」雙按鈕，可直接放棄未儲存內容。",
      "每日行程標題在日期後新增依實際日期計算的星期顯示，並保留農曆資訊。",
    ],
  },
  {
    version: "3.9.17",
    date: "2026-09-27",
    isMandatoryRelease: true,
    notes: [
      "新增「預覽變更」，更新行程前可先查看行程與照片的變更摘要。",
      "改善共同清單、私人清單與其他資訊的跨裝置同步，並改善手機操作與資料同步穩定性。",
    ],
  },
  {
    version: "3.9.16",
    date: "2026-09-27",
    isMandatoryRelease: false,
    notes: [
      "新增 ROLE.USER 個人帳本代號本機保存、首次設定、同 Email 沿用與修改入口。",
      "加入行程照片離線預載，並修正離線 revision 誤報與個人帳本每筆記帳後的阻斷式提示。",
    ],
  },
  {
    version: "3.9.15",
    date: "2026-09-27",
    isMandatoryRelease: false,
    notes: [
      "修正多人共用帳本 Supabase Realtime 即時同步並保留 30 秒輪詢備援。",
      "修正個人／共用帳本文案，並改善手機照片裁切二次畫面與背景捲動鎖定。",
    ],
  },
  {
    version: "3.9.14",
    date: "2026-09-27",
    isMandatoryRelease: false,
    notes: [
      "修正 Wikimedia Commons 一般搜尋相關性排序，保留官方 index 順位。",
      "納入符合歸屬條件的 CC BY-SA 候選，並完成別府海地獄與 Lake Kinrin 正式站回歸。",
    ],
  },
  {
    version: "3.9.13",
    date: "2026-09-26",
    isMandatoryRelease: false,
    notes: [
      "改善 Commons 分類繁中判讀與可展示候選批次續載，並加入私有翻譯快取與限額保護。",
      "修正 PWA 更新與遠端 Trip 修訂競態，正式環境完成相關 migration、Edge Function 與回歸驗證。",
    ],
  },
  {
    version: "3.9.12",
    date: "2026-09-25",
    isMandatoryRelease: false,
    notes: [
      "每日行程照片改為廣泛搜尋、照片類別與類別內照片三階段人工挑選，每批 24 張、每頁 6 張。",
      "保留授權、來源、裁切與 Storage 安全線，並修正外部連結返回同一 Trip 時跳回 Day 1。",
    ],
  },
  {
    version: "3.9.11",
    date: "2026-09-25",
    isMandatoryRelease: false,
    notes: [
      "Commons 候選照片分為精準與需人工確認兩層，並完成照片選取、裁切與來源資訊流程。",
      "發布後修正 Commons v2 lock／cache key 契約與搜尋續頁問題。",
    ],
  },
  {
    version: "3.9.10",
    date: "2026-09-25",
    isMandatoryRelease: false,
    notes: [
      "簡化每日行程卡片的照片資訊，只保留照片來源原處連結。",
      "其他資訊捷徑與查看地圖整組靠右，捷徑緊鄰地圖操作。",
      "保留查看地圖定位圖示，移除重複的聯外圖示。",
    ],
  },
  {
    version: "3.9.9",
    date: "2026-09-24",
    isMandatoryRelease: false,
    notes: [
      "修正舊版 Trip 雲端版本時間戳污染造成的卡片儲存衝突。",
      "只有在行程本體一致時才自動校正版本並重試一次。",
      "真正的跨裝置 Trip 修改仍會維持阻擋。",
    ],
  },
  {
    version: "3.9.8",
    date: "2026-09-24",
    isMandatoryRelease: false,
    notes: [
      "統一每日行程有／無照片卡片的管理按鈕位置。",
      "其他資訊分類捷徑可直接選擇並開啟。",
      "修正行程說明單次換行與儲存時誤判版本衝突的問題。",
    ],
  },
  {
    version: "3.9.7",
    date: "2026-09-24",
    isMandatoryRelease: false,
    notes: [
      "修正從外部連結返回 PWA 時跳回預設 Day 的問題。",
      "每日行程卡片可直接開啟指定的其他資訊子分類。",
      "新增每日行程版本歷程與受控復原工具，降低舊資料覆寫風險。",
    ],
  },
  {
    version: "3.9.6",
    date: "2026-09-19",
    isMandatoryRelease: false,
    notes: [
      "修正臺灣銀行牌告參考匯率無法連線載入的問題。",
    ],
  },
  {
    version: "3.9.5",
    date: "2026-09-18",
    isMandatoryRelease: false,
    notes: [
      "改善 Commons 搜尋續頁與候選累積，並提供一層相關分類的延伸候選。",
      "每日行程照片新增拍照與自行上傳，可在 100%～250% 間調整並以同圖模糊背景補足卡片。",
      "航班卡片不再規劃下一站地面交通；每日到達與離開時間可直接輸入四碼或全形數字。",
    ],
  },
  {
    version: "3.9.3",
    date: "2026-09-18",
    isMandatoryRelease: false,
    notes: [
      "新增系統開發者能力驗證與最小化使用紀錄彙總畫面。",
      "補上冷啟動效能量測，並整合 V3.9.1 驗證入口以縮短一般建置流程。",
      "完成 App TypeScript 型別檢查，降低發布前才發現介面錯誤的風險。",
    ],
  },
  {
    version: "3.9.2",
    date: "2026-09-17",
    isMandatoryRelease: true,
    notes: [
      "修正 V3.9.1 更新後可能持續停在載入畫面的正式環境連線問題。",
      "正式建置新增環境隔離與產物檢查，避免本機服務位址再次進入發布版本。",
    ],
  },
  {
    version: "3.9.1",
    date: "2026-09-17",
    isMandatoryRelease: false,
    notes: [
      "跨日複製行程可直接輸入四碼時間，例如 0930 會自動整理為 09:30。",
      "Commons 選圖加入實體範圍辨識與同名地點選擇，讓候選照片更貼近指定景點。",
      "選取候選照片前可確認、裁切並放大檢視，所有結果仍由管理者人工採用。",
    ],
  },
  {
    version: "3.9.0",
    date: "2026-09-13",
    isMandatoryRelease: false,
    notes: [
      "搜尋地點時會顯示候選地點照片，協助確認選擇的位置是否正確。",
      "每日行程可從 Wikimedia Commons 挑選景點照片，並保留圖片來源、作者與授權資訊。",
    ],
  },
  {
    version: "3.8.2",
    date: "2026-09-11",
    isMandatoryRelease: false,
    notes: [
      "跨日複製行程時，可先設定副本的抵達與離開時間，並一次套用到所有所選 Day。",
      "副本依新的抵達時間插入正確位置，避免未填時間而落到當日行程最下方。",
    ],
  },
  {
    version: "3.8.1",
    date: "2026-09-11",
    isMandatoryRelease: true,
    notes: [
      "強化旅程刪除與跨裝置同步：旅程刪除後會在其他裝置同步移除，不會再次復活。",
      "新增穩定的旅程識別，支援相同日期建立多趟旅程，並保護系統保留旅程避免誤刪。",
    ],
  },
  {
    version: "3.8.0",
    date: "2026-09-10",
    isMandatoryRelease: true,
    notes: [
      "每日行程新增拖曳、鍵盤及上下按鈕排序，儲存後可接著調整行程時間。",
      "行程卡片可一次複製到同一旅程的多個其他 Day。",
    ],
  },
  {
    version: "3.7.4",
    date: "2026-09-10",
    isMandatoryRelease: false,
    notes: [
      "改善每日行程地點搜尋的 CORS、錯誤解析、ES256 JWT 與 Supabase 新版金鑰相容性。",
      "維持既有角色授權與前端介面；未變更資料庫或既有行程資料。",
    ],
  },
  {
    version: "3.7.3",
    date: "2026-09-08",
    isMandatoryRelease: false,
    notes: [
      "可在新增或編輯旅程時，個別決定是否顯示 Day 標題的農曆日期。",
      "Day 標題改為西洋與農曆月日，關閉農曆時只保留西洋月日。",
    ],
  },
  {
    version: "3.7.2",
    date: "2026-09-08",
    isMandatoryRelease: false,
    notes: [
      "Day 標題新增離線農曆干支年、月、日顯示，並以相同字體樣式呈現。",
      "Day 切換按鈕改為淺藍、淺綠、淺紅語意配色，標示第一天、中間日與最後一天。",
    ],
  },
  {
    version: "3.7.1",
    date: "2026-09-08",
    isMandatoryRelease: false,
    notes: [
      "修正 Day 日期驗證誤將偏移後日期與 Day 1 出發日比較，導致 Day 2 起日期隱藏的問題。",
    ],
  },
  {
    version: "3.7.0",
    date: "2026-09-08",
    isMandatoryRelease: false,
    notes: [
      "Day 行程管理新增一次性的時間調整模式，可從指定活動重新計算當日後續時間。",
      "後續到達時間會依已確認路線進位到 30 分鐘刻度並保留原停留時間，預覽確認後才整批套用。",
      "Day 標題顯示依出發日期推算的本地日曆日期，方便辨識目前行程日。",
    ],
  },
  {
    version: "3.6.5",
    date: "2026-09-08",
    isMandatoryRelease: false,
    notes: [
      "App 資料就緒後立即結束啟動畫面，功能頁仍在載入時顯示既有載入提示。",
      "初次啟動共用同一份 Trip 雲端快照，減少重複讀取與等待。",
    ],
  },
  {
    version: "3.6.4",
    date: "2026-09-04",
    isMandatoryRelease: true,
    notes: [
      "歷史行程編輯者若同時是記帳參與者，改以完整唯讀模式顯示且不再重複提示鎖定。",
      "新增跨裝置行程與編輯權變動提醒，並加入行程版本衝突保護。",
      "釐清記帳代號與可編輯者 Google Email 的用途，避免誤解授權範圍。",
    ],
  },
  {
    version: "3.6.3",
    date: "2026-09-03",
    isMandatoryRelease: false,
    notes: [
      "修正版本資訊政策顯示，更新三種交通方式圖示。",
      "調整管理者歷史行程提醒時機，並將縮短天數提升為兩階段確認。",
    ],
  },
  {
    version: "3.6.2",
    date: "2026-09-01",
    isMandatoryRelease: true,
    notes: [
      "編輯行程並縮短天數時，先逐日列出會永久刪除的行程卡片與路線資訊，確認後才儲存。",
      "依台灣時間在行程結束翌日鎖定歷史共用資料；行程編輯者維持完整查看，僅管理者可繼續修改。",
      "保留歷史行程既有離線唯讀、私人清單與個人資料規則。",
    ],
  },
  {
    version: "3.6.1",
    date: "2026-09-01",
    isMandatoryRelease: false,
    notes: [
      "修正 Android Chrome 與 PWA 記帳金額欄位超出卡片右側的問題。",
      "修正 PWA 第一次點擊馬上更新時未等待新版下載完成，必須再次點擊的問題。",
    ],
  },
  {
    version: "3.6.0",
    date: "2026-08-30",
    isMandatoryRelease: true,
    notes: [
      "新增相鄰地點交通資訊，依預設交通方式自動顯示預估時間與距離。",
      "輸入地點後可直接確認正確位置，讓路線估算更穩定。",
      "管理模式支援直接在行程卡片內編輯，儲存失敗時會自動定位需要修正的欄位。",
      "分開 Google Maps 路線與修改交通方式操作，使用流程更清楚。",
    ],
  },
  {
    version: "3.5.6",
    date: "2026-08-28",
    isMandatoryRelease: true,
    notes: [
      "新增最低支援版本政策，必要更新不再受裝置模式或稍後更新狀態影響。",
      "將資訊卡片內容與行程說明的文字選色工具列移到輸入框下方。",
      "支援全形冒號時間、統一儲存格式，並阻擋無效時間進入行程排序。",
    ],
  },
  {
    version: "3.5.5",
    date: "2026-08-27",
    isMandatoryRelease: false,
    notes: [
      "修正刪除目前行程後的預設行程選取，與進入 App 時的規則保持一致。",
      "資訊卡片連結改由系統外部處理，Google Maps 連結優先交由專用 App 開啟。",
      "資訊卡片內容與每日詳細行程說明支援選取局部文字設定顏色。",
    ],
  },
  {
    version: "3.5.4",
    date: "2026-08-26",
    isMandatoryRelease: false,
    notes: [
      "新增 Super Admin 固定顯示名稱，建立旅程時只預帶 Howard 與 Carol。",
      "統一新 Trip ID 規則，阻擋本機、雲端及併發造成的重複 Trip。",
      "新增旅程必須保持連線，既有旅程 ID、編輯與離線能力維持不變。",
    ],
  },
  {
    version: "3.5.3",
    date: "2026-08-26",
    isMandatoryRelease: false,
    notes: [
      "加入內容安全政策與 no-referrer，限制瀏覽器載入與連線來源。",
      "強化 Google OAuth 等待畫面、外部網址與新視窗的安全處理。",
      "保留附件、PWA、Excel 匯出、分享與既有權限／同步資料流相容性。",
    ],
  },
  {
    version: "3.5.1",
    date: "2026-08-26",
    isMandatoryRelease: true,
    notes: [
      "強化帳本附件的私有儲存空間、Trip 權限與短期連結保護。",
      "新增 App 首頁分享入口與系統原生分享功能。",
      "修正其他資訊與共同準備清單的跨裝置即時刷新。",
      "保留離線同步佇列，避免遠端事件覆蓋尚未送出的本機變更。",
    ],
  },
  {
    version: "3.5.0",
    date: "2026-08-25",
    isMandatoryRelease: true,
    notes: [
      "完成其他資訊敏感資料卡片的角色限制與 Supabase RLS 保護。",
      "修正其他資訊同步失敗並提供手動重試，收斂行程編輯權限。",
      "修正 PWA 更新接管時序，並完成 Android／Chrome 發布後驗證。",
    ],
  },
  {
    version: "3.4.11",
    date: "2026-08-24",
    isMandatoryRelease: false,
    notes: [
      "統一 Android 原生啟動畫面、等待畫面與 App 系統資訊列為暖米白色。",
      "保留單次原生圖示並降低啟動階段系統列與底圖的色差。",
    ],
  },
  {
    version: "3.4.10",
    date: "2026-08-24",
    isMandatoryRelease: false,
    notes: [
      "移除 Android 原生啟動畫面後重複出現的網頁層 App 圖示。",
      "載入期間保留一致底圖，完成後一次切換至操作介面。",
    ],
  },
  {
    version: "3.4.9",
    date: "2026-08-24",
    isMandatoryRelease: false,
    notes: [
      "修正共同清單首次同步期間勾選狀態可能回彈的問題。",
      "歷史行程離線時改用明確的清單唯讀提示。",
      "統一 PWA 網頁載入畫面，降低進入操作介面前的跳動。",
    ],
  },
  {
    version: "3.4.8",
    date: "2026-08-24",
    isMandatoryRelease: false,
    notes: [
      "修正 PWA 更新時的過早與重複重載。",
      "降低 Android PWA 更新後停留在純色啟動畫面的機率。",
    ],
  },
  {
    version: "3.4.7",
    date: "2026-08-23",
    isMandatoryRelease: false,
    notes: [
      "修正 V3.4.6 發布後 App 與網頁仍顯示 V3.4.5 的問題。",
    ],
  },
  {
    version: "3.4.6",
    date: "2026-08-23",
    isMandatoryRelease: false,
    notes: [
      "改善 PWA 啟動畫面與手機系統列的顯示銜接。",
      "版本資訊主畫面保留最近兩版，並可查看完整版本歷史。",
    ],
  },
  {
    version: "3.4.5",
    date: "2026-08-23",
    isMandatoryRelease: false,
    notes: [
      "修正 PWA 載入銜接，移除重複的網頁 Splash 圖示與動畫。",
      "補強版本歷史防漏驗證，避免遺漏上一個已發布版本。",
    ],
  },
  {
    version: "3.4.4",
    date: "2026-08-23",
    isMandatoryRelease: false,
    notes: [
      "調整 PWA 預設載入畫面，統一使用明亮天空藍背景並移除載入動畫。",
      "保留既有 PWA 桌面圖示、網站 favicon 與 manifest 圖示設定。",
    ],
  },
  {
    version: "3.4.3",
    date: "2026-08-23",
    isMandatoryRelease: false,
    notes: [
      "優化 PWA 啟動畫面，讓系統 Splash、HTML 預載與 App 載入流程更連續。",
      "保留既有 PWA 桌面圖示、網站 favicon 與 manifest 圖示設定。",
    ],
  },
  {
    version: "3.4.2",
    date: "2026-08-20",
    isMandatoryRelease: false,
    notes: [
      "改善離線後恢復連線時的共同清單同步穩定性。",
      "歷史行程在離線狀態下改為完整唯讀，避免誤操作。",
      "調整歷史行程記帳本的離線提示文案。",
      "新增可離線使用的 PWA 啟動動畫，載入完成後自動進入 App。",
    ],
  },
  {
    version: "3.4.1",
    date: "2026-08-20",
    isMandatoryRelease: false,
    notes: [
      "改善離線刷新、旅行工具載入與恢復連線提示。",
      "共同與私人清單加強離線同步及多人修改合併。",
      "修正清單刪除、排序與跨裝置更新穩定性。",
      "其他資訊改為本機先存並於背景同步。",
      "共用帳本支援代其他成員記帳與多人資料疊加。",
      "Excel 匯出新增紀錄者與幣別分類合計。",
    ],
  },
  {
    version: "3.4.0",
    date: "2026-08-05",
    isMandatoryRelease: false,
    notes: [
      "非首屏旅行工具與 Excel 匯出改為按需載入。",
      "降低 App 首次開啟的 JavaScript 下載量。",
    ],
  },
  {
    version: "3.3.3",
    date: "2026-07-30",
    isMandatoryRelease: false,
    notes: [
      "修正私人確認清單跨裝置同步邏輯。",
      "共同確認清單分類（根目錄）新增排序功能。",
    ],
  },
  {
    version: "3.3.2",
    date: "2026-07-27",
    isMandatoryRelease: false,
    notes: [
      "修正版本資訊顯示與帳本總覽、匯出操作體驗。",
      "帳本匯出補上支出人幣別合計與完整記帳日期。",
      "管理者可匯出目前旅程的全部雲端帳本明細。",
    ],
  },
  {
    version: "3.3.1",
    date: "2026-07-27",
    isMandatoryRelease: false,
    notes: [
      "行程首頁依出發日期自動開啟對應 Day，行程活動依時間排序。",
      "共同清單、私人清單與資訊卡片支援拖拉排序與延後同步。",
      "已登入使用者可設定個人預設首頁；一般登入使用者可使用本機共同檢查清單。",
    ],
  },
  {
    version: "3.3.0",
    date: "2026-07-20",
    isMandatoryRelease: false,
    notes: [
      "新增外幣換算，支援換匯紀錄、加權平均與臺銀參考匯率雙估算。",
      "換匯紀錄支援 Trip 雲端同步、跨瀏覽器即時更新與離線參考匯率。",
      "金額輸入支援千分位，並更新旅行 App 圖示與網頁小圖示。",
    ],
  },
  {
    version: "3.2.0",
    date: "2026-07-13",
    isMandatoryRelease: false,
    notes: [
      "帳本新增記帳日期，支援依日期排序與 Excel 匯出",
      "行程管理編輯流程與每日行程操作體驗優化",
    ],
  },
  {
    version: "3.1.5",
    date: "2026-07-13",
    isMandatoryRelease: false,
    notes: [
      "Android PWA 馬上更新加入重新載入備援，降低點擊後未自動更新的情況",
      "iOS Safari 網頁模式也會顯示版本更新提示，方便未安裝 App 時更新",
      "保留非強制更新的馬上更新與稍後更新流程，稍後更新後重新整理仍會再次提醒",
    ],
  },
  {
    version: "3.1.4",
    date: "2026-07-13",
    isMandatoryRelease: false,
    notes: [
      "非強制更新恢復顯示更新提示，提供馬上更新與稍後更新選項",
      "選擇馬上更新時會先清除 App 暫存，再重新載入最新版本",
      "選擇稍後更新不會標記為已讀，重新整理或重新開啟 App 會再次提醒",
      "新增與編輯旅程時，參與者名稱與登入 Email 合併為名稱=Email 欄位，降低重複輸入",
      "預設幣別新增並排序為 TWD、JPY、KRW、USD、EUR",
      "TWD、JPY、KRW 分攤結算改為整數進位規則，零頭盈餘由代墊者承接",
      "更新提示補上未儲存資料警語，提醒先儲存後再更新",
    ],
  },
  {
    version: "3.1.3",
    date: "2026-07-12",
    isMandatoryRelease: false,
    notes: [
      "iOS 安裝版 App 的 Google 登入改用專用開啟流程，降低兩步驗證後無法接回 App 的機率",
      "登入提示補上 iOS 兩步驗證建議，遇到 YouTube / Google App 確認時可改用其他驗證方式或 Safari 網頁模式",
      "iOS 照片同步改為重新包裝照片 Blob，並在失敗時改用 ArrayBuffer 重試上傳",
      "照片同步失敗時會顯示實際錯誤原因，方便判斷是授權、檔案格式或網路問題",
    ],
  },
  {
    version: "3.1.2",
    date: "2026-07-12",
    isMandatoryRelease: false,
    notes: [
      "改善 iOS PWA Google 登入流程，降低安裝版 App 重新驗證失敗的機率",
      "改善 iOS 照片附件處理與照片連結開啟，支援空 MIME 與 HEIC / HEIF 轉存",
      "修正 iOS PWA 點選輸入框後畫面自動放大的問題",
      "領隊導遊聯絡資訊與自駕租車資訊改用獨立資料區，不再混入其他資訊分類",
      "頁首新增旅程性質標示，可直接看到跟團或自助 / 自駕",
    ],
  },
  {
    version: "3.1.1",
    date: "2026-07-12",
    isMandatoryRelease: false,
    notes: [
      "其他資訊開始接上雲端同步基礎",
      "開啟旅程時會合併雲端其他資訊與既有 Trip 內容",
      "刪除旅程時會一併清理該旅程的其他資訊雲端資料",
      "PWA manifest、package 與 App 版本設定同步為 V3.1.1",
    ],
  },
  {
    version: "3.1.0",
    date: "2026-07-11",
    isMandatoryRelease: false,
    notes: [
      "修正版本更新提示，同版本或第一次開啟不再誤跳更新視窗",
      "其他資訊與自駕 / 領隊資訊改為先瀏覽、需要時再進入管理",
      "旅費記帳本可單獨移除已上傳的附件，不會刪除帳目",
      "手機新增或編輯照片附件時，可選擇拍照或既有照片",
      "補上其他資訊未來雲端同步所需的資料表與權限設計",
    ],
  },
  {
    version: "3.0.0",
    date: "2026-07-11",
    isMandatoryRelease: true,
    notes: [
      "可以在 App 裡新增、編輯旅程與每日行程",
      "新增共同檢查清單與私人確認清單，方便旅行前分工準備",
      "新增版本更新提醒，更新前會先讓你看到本次改了什麼",
    ],
  },
  {
    version: "2.0.0",
    date: "2026-07",
    isMandatoryRelease: false,
    notes: [
      "讓 App 在網路不穩時也能更安心使用",
      "改善附件與記帳資料的保存穩定度",
      "整理系統架構，讓後續新增旅行工具更容易",
    ],
  },
  {
    version: "1.0.0",
    date: "2026",
    isMandatoryRelease: false,
    notes: [
      "推出第一版旅行記帳功能",
      "支援登入、建立帳目、上傳附件與匯出 Excel",
      "完成第一版線上使用入口",
    ],
  },
];
