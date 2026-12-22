Option Explicit

Dim shell, fso, scriptDir, installRoot, extensionPath, chromePath, candidates, candidate
Dim message, title, result
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
installRoot = fso.GetParentFolderName(scriptDir)
extensionPath = fso.BuildPath(installRoot, "extension")

If Not fso.FolderExists(extensionPath) Or Not fso.FileExists(fso.BuildPath(extensionPath, "manifest.json")) Then
  MsgBox "找不到 Chrome Extension 安裝資料夾：" & vbCrLf & extensionPath, vbCritical + vbSystemModal, "Travel-Companion MapCode"
  WScript.Quit 1
End If

title = "Travel-Companion MapCode 轉換元件已安裝完成"
message = "請檢查並執行以下步驟完成Chrome瀏覽器擴充元件安裝" & vbCrLf & vbCrLf & _
  "請開啟 Chrome 擴充功能管理頁。並開啟「開發人員模式」，再按「載入未封裝項目」。" & vbCrLf & vbCrLf & _
  "開啟資料夾選擇視窗後；請確認路徑是否符合下列，如完全符合，直接按下「選擇資料夾」即可完成安裝：" & vbCrLf & vbCrLf & _
  extensionPath & vbCrLf & vbCrLf & _
  "未正確開啟路徑時：" & vbCrLf & vbCrLf & _
  "完整路徑已複製到剪貼簿，可直接在視窗上方的路徑列貼上路徑，再按「選擇資料夾」。" & vbCrLf & vbCrLf & _
  "載入完成後，確認 Travel-Companion MapCode Bridge 已啟用，重新啟動 Chrome 並返回 Travel-Companion 重新檢查。"

' 必須先由使用者確認安裝完成，才允許開啟瀏覽器頁面。
result = MsgBox("MapCode 轉換元件已安裝完成。" & vbCrLf & vbCrLf & _
  "按下「確定」後，將開啟 Chrome 擴充功能管理頁並顯示安裝指引。", _
  vbInformation + vbOKCancel + vbSystemModal, title)
If result <> vbOK Then
  WScript.Quit 0
End If

' 將正確的 Extension 路徑放入剪貼簿，保留既有快速貼上方式。
On Error Resume Next
shell.Run "cmd.exe /c echo " & extensionPath & " | clip", 0, True
Err.Clear
On Error GoTo 0

chromePath = ""
On Error Resume Next
chromePath = shell.RegRead("HKCU\Software\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe\")
If Err.Number <> 0 Or Len(chromePath) = 0 Then
  Err.Clear
  chromePath = shell.RegRead("HKLM\Software\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe\")
End If
On Error GoTo 0

If Len(chromePath) = 0 Or Not fso.FileExists(chromePath) Then
  candidates = Array( _
    shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\Google\Chrome\Application\chrome.exe", _
    shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Google\Chrome\Application\chrome.exe", _
    shell.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Google\Chrome\Application\chrome.exe" _
  )
  For Each candidate In candidates
    If fso.FileExists(candidate) Then
      chromePath = candidate
      Exit For
    End If
  Next
End If

If Len(chromePath) = 0 Or Not fso.FileExists(chromePath) Then
  MsgBox "找不到 Google Chrome。請手動開啟 chrome://extensions/。" & vbCrLf & vbCrLf & _
    "Extension 資料夾：" & vbCrLf & extensionPath, vbExclamation + vbSystemModal, title
  WScript.Quit 1
End If

' chrome.exe 的 URL 參數會交由既有 Chrome 程序接管並開啟新分頁；
' 若 Chrome 未執行，Windows 才會啟動新的 Chrome 程序。
shell.Run Chr(34) & chromePath & Chr(34) & " --new-tab chrome://extensions/", 1, False

' 開啟瀏覽器後再顯示第二階段提醒，系統模態確保視窗維持最上層。
MsgBox message, vbInformation + vbSystemModal, title
