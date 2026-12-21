# Travel-Companion MapCode 桌面元件（Windows x64）

## 系統需求

- Windows 10／11 x64
- Google Chrome 已安裝
- 可連線至 Mapion 網站
- 不需要另外安裝 Node.js；Native Host、Mapion Runner 與 Bridge 均為獨立執行檔

## 安裝

> 本套件以 ZIP 形式提供，下載後必須先解壓縮，再完成 Native Messaging Host 安裝及 Chrome Extension 載入。單純下載 ZIP 不代表已安裝完成。

1. 在 Windows「下載」資料夾找到 `Travel-Companion-MapCode-Windows-x64.zip`，按右鍵選擇「全部解壓縮」。
2. 將解壓縮後的 `Travel-Companion-MapCode-Windows-x64` 資料夾放到固定位置；完成安裝及 Extension 載入後不要移動或刪除該資料夾。
3. 完全關閉 Google Chrome。
4. 在解壓縮資料夾開啟 `installer`，對 `install.ps1` 按右鍵，選擇「使用 PowerShell 執行」。安裝程式會將 Host／Runner／Bridge 三個執行檔及 Extension 複製到 `%LOCALAPPDATA%\Travel-Companion\MapCode`，並只在目前 Windows 使用者的 HKCU 註冊 Native Messaging Host。若 Windows 顯示安全確認，請先核對下載來源及檔案，再自行決定是否允許執行。
5. 安裝程式完成後開啟 Chrome，在網址列輸入 `chrome://extensions`。
6. 開啟右上角「開發人員模式」，按「載入未封裝項目」。
7. 在資料夾選擇視窗輸入或貼上 `%LOCALAPPDATA%\Travel-Companion\MapCode\extension`，選取該 `extension` 資料夾並確認。
8. 確認「Travel-Companion MapCode Bridge」已出現在擴充功能清單且處於啟用狀態，重新啟動 Chrome。
9. 回到 Travel-Companion PWA，在尚未取得 MapCode 的景點卡片按「我已完成安裝，重新檢查」。

若安裝器顯示錯誤，請保留錯誤訊息並停止後續步驟；不要自行刪除或覆寫其他 Native Messaging 註冊。若 Chrome 無法載入 Extension，先確認選取的是安裝後的 `extension` 資料夾，而不是 ZIP 或上層資料夾。

## 安全與行為

- Extension ID 固定為 `oakmbpkgpamojlklkbmfecoemdjonnpl`；PWA manifest、Extension 與 Native Host allowlist 必須相符。
- Extension 僅接受正式 Travel-Companion PWA Origin，Native Host 只接受這個 Extension ID。
- 安裝程式不會靜默安裝 Chrome Extension；使用者必須在 Chrome 擴充功能管理頁手動載入。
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
