# Travel-Companion MapCode 桌面元件（Windows x64）

## 系統需求

- Windows 10／11 x64
- Google Chrome 已安裝
- 可連線至 Mapion 網站
- 不需要另外安裝 Node.js；Native Host、Mapion Runner 與 Bridge 均為獨立執行檔

## 安裝

> 本套件以單一 Windows x64 安裝程式 `Travel-Companion-MapCode-Setup.exe` 提供。使用者不需要下載或解壓縮 ZIP。

1. 在 Travel-Companion PWA 的 MapCode 安裝引導下載 `Travel-Companion-MapCode-Setup.exe`。
2. 完全關閉 Google Chrome。
3. 執行安裝程式，依安裝精靈完成安裝。安裝程式會將 Host／Runner／Bridge 三個執行檔及 Extension 安裝至指定目錄，並只在目前 Windows 使用者的 HKCU 註冊 Native Messaging Host。若 Windows 顯示安全確認，請先核對下載來源及檔案，再自行決定是否允許執行。
4. 安裝完成後，安裝程式只會嘗試開啟 Chrome 擴充功能管理頁（`chrome://extensions/`），不會自動開啟檔案總管或資料夾視窗。
5. 在 Chrome 開啟右上角「開發人員模式」，按「載入未封裝項目」。這時由 Chrome 開啟資料夾選擇視窗。
6. 在資料夾選擇視窗選取 `extension` 資料夾並確認。安裝器會將完整路徑複製到剪貼簿；若資料夾選擇視窗未定位到正確位置，將路徑貼到視窗上方的路徑列即可。安裝路徑格式如下：

   ```text
   C:\Users\<Windows 使用者>\AppData\Local\Programs\Travel-Companion MapCode\extension
   ```

   實際路徑以安裝器顯示的值為準；若選擇其他安裝磁碟或目錄，路徑會隨之變更。
7. 確認「Travel-Companion MapCode Bridge」已出現在擴充功能清單且處於啟用狀態，重新啟動 Chrome。
8. 回到 Travel-Companion PWA，在尚未取得 MapCode 的景點卡片按「我已完成安裝，重新檢查」。

若安裝器顯示錯誤，請保留錯誤訊息並停止後續步驟；不要自行刪除或覆寫其他 Native Messaging 註冊。Chrome 載入的 Extension 目錄就是安裝目錄內的 `extension` 子資料夾，Native Host／Runner／Bridge 則安裝於同一根目錄。

## 安全與行為

- Extension ID 固定為 `oakmbpkgpamojlklkbmfecoemdjonnpl`；PWA manifest、Extension 與 Native Host allowlist 必須相符。
- Extension 僅接受正式 Travel-Companion PWA `https://ghub-howard29.github.io/Travel-Companion/` 與本機測試 PWA `http://127.0.0.1:5173/Travel-Companion/`；不開放其他 localhost／網域來源。Native Host 只接受這個 Extension ID。
- 安裝程式不會靜默安裝 Chrome Extension；使用者必須在 Chrome 擴充功能管理頁手動載入。安裝後只嘗試開啟 `chrome://extensions/`，不會自動開啟檔案總管或資料夾視窗；Extension 完整路徑會複製到剪貼簿，供使用者在 Chrome 的資料夾選擇視窗中自行使用。
- 不使用 Windows 登入自動啟動、排程工作或 24 小時常駐服務。使用者發起轉換時，Chrome 才啟動 Native Host。
- Native Host、Runner 與 Bridge 會在同一安裝資料夾內互相啟動；不要只複製其中一個 EXE。
- 轉換需要網路及本機 Google Chrome。每次轉換會啟動獨立 Headless Chrome 暫存 profile，完成後清理。
- 此套件不會將座標永久保存；MapCode 仍由 PWA 原本的卡片保存／回寫流程處理。

## 解除安裝

1. 在 `chrome://extensions` 移除「Travel-Companion MapCode Bridge」。
2. 執行 `installer\uninstall.ps1`。
3. 解除安裝程式只移除可驗證為本套件的 Native Messaging Host 註冊及 `%LOCALAPPDATA%\Travel-Companion\MapCode` 目錄；無法驗證註冊來源時會停止，不會刪除未知項目。

## 建置

在本專案根目錄使用指定 Node.js 22.23.2／npm 10.9.8：

```powershell
npm install --prefix tools/mapcode-desktop
node tools/mapcode-desktop/build-host.mjs
npm --prefix tools/mapcode-desktop test
```

建置目標目前為 Windows x64。輸出位於 `tools/mapcode-desktop/dist`。
