$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

$localConfig = Join-Path $PSScriptRoot "config.local.ps1"
if (Test-Path -LiteralPath $localConfig) {
  . $localConfig
}

if (-not (Test-Path -LiteralPath "node_modules")) {
  npm.cmd install
}

$existing = Get-NetTCPConnection -LocalAddress "127.0.0.1" -LocalPort 43110 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
  Start-Process "http://127.0.0.1:43110/"
  exit 0
}

npm.cmd run build
$service = Start-Process -FilePath "node.exe" `
  -ArgumentList "server\index.mjs" `
  -WorkingDirectory $PSScriptRoot `
  -WindowStyle Hidden `
  -RedirectStandardOutput (Join-Path $PSScriptRoot ".api-out.log") `
  -RedirectStandardError (Join-Path $PSScriptRoot ".api-error.log") `
  -PassThru

Start-Sleep -Milliseconds 900
if ($service.HasExited) {
  Get-Content -LiteralPath (Join-Path $PSScriptRoot ".api-error.log")
  throw "Knowledge web service failed to start."
}

Start-Process "http://127.0.0.1:43110/"
Write-Host "Knowledge web is running at http://127.0.0.1:43110/"
Write-Host "Process ID: $($service.Id)"
