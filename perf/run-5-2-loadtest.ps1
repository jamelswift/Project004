param(
  [string]$BaseUrl = "http://localhost:3001",
  [int]$Rate = 1000,
  [string]$Duration = "5m"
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

Write-Host "Running load test" -ForegroundColor Green
Write-Host "BaseUrl  : $BaseUrl"
Write-Host "Rate     : $Rate req/s"
Write-Host "Duration : $Duration"
Write-Host "VUs      : preAllocated=100, max=1200 (Requirement 5.2: ≥50 concurrent users)"

k6 run `
  -e BASE_URL=$BaseUrl `
  -e RATE=$Rate `
  -e DURATION=$Duration `
  --summary-export $summaryFile `
  perf/k6-iot-ingest-5-2.js

Write-Host "Summary saved to: $summaryFile" -ForegroundColor Green
