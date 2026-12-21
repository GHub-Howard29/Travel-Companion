$ErrorActionPreference = "Stop"
$HostName = "com.travel_companion.mapcode"
$RegistryPath = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName"
$InstallRoot = Join-Path $env:LOCALAPPDATA "Travel-Companion\MapCode"

if (Test-Path $RegistryPath) {
  $registeredManifest = (Get-Item -LiteralPath $RegistryPath).GetValue("")
  if (-not $registeredManifest -or -not (Test-Path -LiteralPath $registeredManifest)) {
    throw "The registered manifest cannot be verified. Refusing to remove an unknown Native Messaging registration."
  }
  $manifest = Get-Content -LiteralPath $registeredManifest -Raw | ConvertFrom-Json
  if ($manifest.name -ne $HostName -or
      @($manifest.allowed_origins).Count -ne 1 -or
      $manifest.allowed_origins[0] -ne "chrome-extension://oakmbpkgpamojlklkbmfecoemdjonnpl/") {
    throw "Refusing to remove a Native Messaging registration not owned by this Travel-Companion MapCode package."
  }
  Remove-Item -LiteralPath $RegistryPath -Recurse -Force
}

if (Test-Path $InstallRoot) {
  Remove-Item -LiteralPath $InstallRoot -Recurse -Force
}

Write-Host "Native Messaging Host registration and files removed."
Write-Host "Chrome Extension must be removed separately from chrome://extensions."
