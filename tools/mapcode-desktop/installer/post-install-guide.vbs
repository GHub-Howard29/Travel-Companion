Option Explicit

Dim shell, fso, scriptDir, installRoot, extensionPath, chromePath, candidates, candidate
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
installRoot = fso.GetParentFolderName(scriptDir)
extensionPath = fso.BuildPath(installRoot, "extension")

If Not fso.FolderExists(extensionPath) Or Not fso.FileExists(fso.BuildPath(extensionPath, "manifest.json")) Then
  MsgBox "找不到 Chrome Extension 安裝資料夾：" & vbCrLf & extensionPath, vbCritical, "Travel-Companion MapCode"
  WScript.Quit 1
End If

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

If Len(chromePath) > 0 And fso.FileExists(chromePath) Then
  shell.Run Chr(34) & chromePath & Chr(34) & " chrome://extensions/", 1, False
Else
  MsgBox "找不到 Google Chrome。請手動開啟 chrome://extensions/。" & vbCrLf & vbCrLf & _
    "Extension 資料夾：" & vbCrLf & extensionPath, vbExclamation, "Travel-Companion MapCode"
End If

MsgBox "Native Messaging Host 已安裝。" & vbCrLf & vbCrLf & _
  "Chrome 擴充功能管理頁已開啟。請開啟「開發人員模式」，再按「載入未封裝項目」。" & vbCrLf & vbCrLf & _
  "Chrome 會自行開啟資料夾選擇視窗；請選取以下資料夾：" & vbCrLf & vbCrLf & _
  extensionPath & vbCrLf & vbCrLf & _
  "完整路徑已複製到剪貼簿。若選擇視窗沒有自動定位，請在視窗上方的路徑列貼上路徑，再按「選擇資料夾」。" & vbCrLf & vbCrLf & _
  "載入完成後，確認 Travel-Companion MapCode Bridge 已啟用，重新啟動 Chrome 並返回 Travel-Companion 重新檢查。", _
  vbInformation, "Travel-Companion MapCode 安裝完成"
