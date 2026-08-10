$ErrorActionPreference = "Stop"
$connections = Get-NetTCPConnection -LocalAddress "127.0.0.1" -LocalPort 43110 -State Listen -ErrorAction SilentlyContinue

if (-not $connections) {
  Write-Host "Knowledge web is not running."
  exit 0
}

$connections | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object {
  Stop-Process -Id $_
}

Write-Host "Knowledge web stopped."
