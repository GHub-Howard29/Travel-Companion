[CmdletBinding()]
param(
  [string]$ExtensionPath,
  [string]$HostExecutablePath
)

$ErrorActionPreference = "Stop"
$HostName = "com.travel_companion.mapcode"
$ExtensionId = "oakmbpkgpamojlklkbmfecoemdjonnpl"
$ExtensionOrigin = "chrome-extension://$ExtensionId/"
$InstallRoot = Join-Path $env:LOCALAPPDATA "Travel-Companion\MapCode"
$RegistryPath = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName"
$ManifestSource = Join-Path $PSScriptRoot "..\host\com.travel_companion.mapcode.json"

if (-not $ExtensionPath) {
  $ExtensionPath = Join-Path $PSScriptRoot "..\extension"
}
$RuntimePath = Join-Path $PSScriptRoot "..\runtime"
if (-not $HostExecutablePath) {
  $HostExecutablePath = Join-Path $RuntimePath "mapcode-native-host.exe"
}
$ExtensionPath = [IO.Path]::GetFullPath($ExtensionPath)
$HostExecutablePath = [IO.Path]::GetFullPath($HostExecutablePath)

if (-not (Test-Path (Join-Path $ExtensionPath "manifest.json"))) {
  throw "Chrome Extension package not found: $ExtensionPath"
}
$runnerSource = Join-Path $RuntimePath "mapion-headless-runner.exe"
$bridgeSource = Join-Path $RuntimePath "mapion-coordinate-bridge.exe"
if (-not (Test-Path $HostExecutablePath)) {
  throw "Native Host executable not found: $HostExecutablePath. Build the installer package first."
}
if (-not (Test-Path $runnerSource) -or -not (Test-Path $bridgeSource)) {
  throw "Mapion Runner or Coordinate Bridge executable is missing from the installer package."
}
if (-not (Test-Path $ManifestSource)) {
  throw "Native Messaging host manifest template not found."
}

$manifest = Get-Content $ManifestSource -Raw | ConvertFrom-Json
if ($manifest.name -ne $HostName -or
    $manifest.type -ne "stdio" -or
    @($manifest.allowed_origins).Count -ne 1 -or
    $manifest.allowed_origins[0] -ne $ExtensionOrigin) {
  throw "Native Messaging manifest identity or allowed origin is invalid."
}

$previousPath = $null
if (Test-Path $RegistryPath) {
  $previousPath = (Get-Item -LiteralPath $RegistryPath).GetValue("")
  if (-not $previousPath -or -not (Test-Path -LiteralPath $previousPath)) {
    throw "Existing Native Messaging registration cannot be verified. Refusing to overwrite."
  }
  $previousManifest = Get-Content -LiteralPath $previousPath -Raw | ConvertFrom-Json
  if ($previousManifest.name -ne $HostName -or
      @($previousManifest.allowed_origins).Count -ne 1 -or
      $previousManifest.allowed_origins[0] -ne $ExtensionOrigin) {
    throw "Existing registry entry is not owned by this Travel-Companion MapCode package. Refusing to overwrite."
  }
}

New-Item -ItemType Directory -Force -Path $InstallRoot | Out-Null
$hostTarget = Join-Path $InstallRoot "mapcode-native-host.exe"
$manifestTarget = Join-Path $InstallRoot "$HostName.json"
$extensionTarget = Join-Path $InstallRoot "extension"

Copy-Item $HostExecutablePath $hostTarget -Force
Copy-Item $runnerSource (Join-Path $InstallRoot "mapion-headless-runner.exe") -Force
Copy-Item $bridgeSource (Join-Path $InstallRoot "mapion-coordinate-bridge.exe") -Force
if (Test-Path $extensionTarget) {
  Remove-Item $extensionTarget -Recurse -Force
}
Copy-Item $ExtensionPath $extensionTarget -Recurse -Force

$manifest.path = $hostTarget
$manifest | ConvertTo-Json -Depth 8 | Set-Content -Path $manifestTarget -Encoding utf8
New-Item -Path $RegistryPath -Force | Out-Null
Set-Item -Path $RegistryPath -Value $manifestTarget

Write-Host ""
Write-Host "Native Messaging Host installed and registered."
Write-Host "Open chrome://extensions in Chrome:"
Write-Host "1. Enable Developer mode."
Write-Host "2. Select Load unpacked and choose: $extensionTarget"
Write-Host "3. Confirm Travel-Companion MapCode Bridge is enabled."
Write-Host "4. Restart Chrome, return to Travel-Companion and select the recheck button."
Write-Host ""
Write-Host "Extension ID: $ExtensionId"
Write-Host "Native Host registration: $RegistryPath"
if ($previousPath) {
  Write-Warning "Previous Travel-Companion manifest was replaced: $previousPath"
}
