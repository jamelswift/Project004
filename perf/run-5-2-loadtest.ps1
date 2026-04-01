param(
  [string]$BaseUrl = "http://localhost:3001",
  [int]$Rate = 1000,
  [string]$Duration = "5m",
  [int]$Users = 50,
  [int]$MaxUsers = 0,
  [int]$TargetP95Ms = 500,
  [string]$RequestTimeout = "30s",
  [switch]$EnforceP95,
  [int]$LatencyP95Ms = 500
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

if ($TargetP95Ms -lt 1) {
  throw "TargetP95Ms must be >= 1"
}

$requiredVUs = [Math]::Ceiling($Rate * ($TargetP95Ms / 1000.0) * 1.2)
if ($requiredVUs -lt $Users) {
  $requiredVUs = $Users
}

if ($MaxUsers -le 0) {
  $MaxUsers = $requiredVUs
  Write-Host "Auto MaxUsers from Rate/TargetP95: $MaxUsers" -ForegroundColor DarkYellow
}

if ($MaxUsers -lt $Users) {
  $MaxUsers = $Users
}

if ($MaxUsers -lt $requiredVUs) {
  Write-Host "Warning: MaxUsers=$MaxUsers may be too low for Rate=$Rate at p95 target ${TargetP95Ms}ms (recommended >= $requiredVUs)." -ForegroundColor Yellow
}

Write-Host "Running load test" -ForegroundColor Green
Write-Host "BaseUrl  : $BaseUrl"
Write-Host "Rate     : $Rate req/s"
Write-Host "Duration : $Duration"
Write-Host "Target   : throughput>=$Rate req/s and concurrent users>=50"
Write-Host "VUs      : preAllocated=$Users, max=$MaxUsers"
Write-Host "Timeout  : $RequestTimeout per request"
if ($EnforceP95) {
  Write-Host "Latency  : enforce p95<${LatencyP95Ms}ms" -ForegroundColor DarkYellow
}

$enforceP95Value = if ($EnforceP95) { "true" } else { "false" }

k6 run `
  -e BASE_URL=$BaseUrl `
  -e RATE=$Rate `
  -e DURATION=$Duration `
  -e PRE_ALLOCATED_VUS=$Users `
  -e MAX_VUS=$MaxUsers `
  -e REQUEST_TIMEOUT=$RequestTimeout `
  -e ENFORCE_P95=$enforceP95Value `
  -e LATENCY_P95_MS=$LatencyP95Ms `
  --summary-export $summaryFile `
  perf/k6-iot-ingest-5-2.js

Write-Host "Summary saved to: $summaryFile" -ForegroundColor Green
