param(
  [string]$BaseUrl = "http://localhost:3001",
  [int]$Rate = 1000,
  [string]$Duration = "5m",
  [int]$Users = 50,
  [int]$MaxUsers = 50,
  [string]$RequestTimeout = "30s"
)

$ErrorActionPreference = "Stop"

Write-Host "Checking k6..." -ForegroundColor Cyan
$k6 = Get-Command k6 -ErrorAction SilentlyContinue
if (-not $k6) {
  Write-Host "k6 not found. Install with: winget install k6.k6" -ForegroundColor Yellow
  exit 1
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$summaryFile = "perf/summary-5-2-$timestamp.json"

if ($Users -lt 1) {
  throw "Users must be >= 1"
}

if ($MaxUsers -lt $Users) {
  $MaxUsers = $Users
}

Write-Host "Running load test" -ForegroundColor Green
Write-Host "BaseUrl  : $BaseUrl"
Write-Host "Rate     : $Rate req/s"
Write-Host "Duration : $Duration"
Write-Host "VUs      : preAllocated=$Users, max=$MaxUsers"
Write-Host "Timeout  : $RequestTimeout per request"

k6 run `
  -e BASE_URL=$BaseUrl `
  -e RATE=$Rate `
  -e DURATION=$Duration `
  -e PRE_ALLOCATED_VUS=$Users `
  -e MAX_VUS=$MaxUsers `
  -e REQUEST_TIMEOUT=$RequestTimeout `
  --summary-export $summaryFile `
  perf/k6-iot-ingest-5-2.js

Write-Host "Summary saved to: $summaryFile" -ForegroundColor Green
