[CmdletBinding()]
param(
  [string]$InstallRoot,
  [string]$ExtensionPath,
  [string]$HostExecutablePath
)

$ErrorActionPreference = "Stop"
$HostName = "com.travel_companion.mapcode"
$ExtensionId = "oakmbpkgpamojlklkbmfecoemdjonnpl"
$ExtensionOrigin = "chrome-extension://$ExtensionId/"
if (-not $InstallRoot) {
  $InstallRoot = Split-Path -Parent $PSScriptRoot
}
$InstallRoot = [IO.Path]::GetFullPath($InstallRoot)
$RegistryPath = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName"
$ManifestSource = Join-Path $PSScriptRoot "..\host\com.travel_companion.mapcode.json"


if (-not $ExtensionPath) {
  $ExtensionPath = Join-Path $PSScriptRoot "..\extension"
}
$RuntimePath = Join-Path $InstallRoot "runtime"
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
$hostTarget = $HostExecutablePath
$manifestTarget = Join-Path $InstallRoot "$HostName.json"
$extensionTarget = Join-Path $InstallRoot "extension"

$extensionSourceFullPath = [IO.Path]::GetFullPath($ExtensionPath).TrimEnd([IO.Path]::DirectorySeparatorChar)
$extensionTargetFullPath = [IO.Path]::GetFullPath($extensionTarget).TrimEnd([IO.Path]::DirectorySeparatorChar)
if (-not [string]::Equals($extensionSourceFullPath, $extensionTargetFullPath, [StringComparison]::OrdinalIgnoreCase)) {
  if (Test-Path -LiteralPath $extensionTarget) {
    Remove-Item -LiteralPath $extensionTarget -Recurse -Force
  }
  Copy-Item -LiteralPath $ExtensionPath -Destination $extensionTarget -Recurse -Force
}

$manifest.path = $hostTarget
$manifest | ConvertTo-Json -Depth 8 | Set-Content -Path $manifestTarget -Encoding utf8
New-Item -Path $RegistryPath -Force | Out-Null
Set-Item -Path $RegistryPath -Value $manifestTarget

Write-Output "MAPCODE_INSTALL_ROOT=$InstallRoot"
Write-Output "MAPCODE_EXTENSION_PATH=$extensionTarget"
Write-Output "MAPCODE_INSTALL_STATUS=SUCCESS"
Write-Host "Extension ID: $ExtensionId"
Write-Host "Native Host registration: $RegistryPath"
if ($previousPath) {
  Write-Warning "Previous Travel-Companion manifest was replaced: $previousPath"
}
