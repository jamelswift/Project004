#!/usr/bin/env pwsh
# Check IoT Sensor Management System Status

$ErrorActionPreference = "SilentlyContinue"

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "   System Status Check" -ForegroundColor Green
Write-Host "========================================`n" -ForegroundColor Cyan

# Check running jobs
Write-Host "[1/4] PowerShell Jobs Status:" -ForegroundColor Yellow
$jobs = Get-Job
if ($jobs) {
    $jobs | Format-Table @{
        Label="Service"; Expression={$_.Name}
    }, @{
        Label="Status"; Expression={
            if ($_.State -eq "Running") { "🟢 Running" }
            elseif ($_.State -eq "Failed") { "🔴 Failed" }
            elseif ($_.State -eq "Stopped") { "⚪ Stopped" }
            else { "🟡 " + $_.State }
        }
    }, @{
        Label="Has Data"; Expression={$_.HasMoreData}
    } -AutoSize
} else {
    Write-Host "  ⚪ No services running" -ForegroundColor Gray
}

# Check ports
Write-Host "`n[2/4] Network Ports:" -ForegroundColor Yellow
$ports = @(3000, 3001)
foreach ($port in $ports) {
    $connection = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($connection) {
        $process = Get-Process -Id $connection.OwningProcess -ErrorAction SilentlyContinue
        Write-Host "  ✅ Port $port - " -NoNewline -ForegroundColor Green
        Write-Host "$($process.ProcessName) (PID: $($process.Id))" -ForegroundColor Cyan
    } else {
        Write-Host "  ⚪ Port $port - Not in use" -ForegroundColor Gray
    }
}

# Test services
Write-Host "`n[3/4] Service Health:" -ForegroundColor Yellow

# Backend
try {
    $backend = Invoke-WebRequest -Uri "http://localhost:3001/api/health" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
    Write-Host "  ✅ Backend (localhost:3001) - HTTP $($backend.StatusCode)" -ForegroundColor Green
} catch {
    Write-Host "  ❌ Backend (localhost:3001) - Not responding" -ForegroundColor Red
}

# Frontend
try {
    $frontend = Invoke-WebRequest -Uri "http://localhost:3000" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
    Write-Host "  ✅ Frontend (localhost:3000) - HTTP $($frontend.StatusCode)" -ForegroundColor Green
} catch {
    Write-Host "  ❌ Frontend (localhost:3000) - Not responding" -ForegroundColor Red
}

# Public URLs
Write-Host "`n[4/4] Public Access (via Cloudflare):" -ForegroundColor Yellow

try {
    $publicFrontend = Invoke-WebRequest -Uri "https://iot.manoftheworld.xyz" -Method Head -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
    Write-Host "  ✅ Frontend (iot.manoftheworld.xyz) - HTTP $($publicFrontend.StatusCode)" -ForegroundColor Green
} catch {
    Write-Host "  ❌ Frontend (iot.manoftheworld.xyz) - Not accessible" -ForegroundColor Red
    Write-Host "     Check: Cloudflare Tunnel running?" -ForegroundColor Gray
}

try {
    $publicBackend = Invoke-WebRequest -Uri "https://api-iot.manoftheworld.xyz/api/health" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
    Write-Host "  ✅ Backend (api-iot.manoftheworld.xyz) - HTTP $($publicBackend.StatusCode)" -ForegroundColor Green
} catch {
    Write-Host "  ❌ Backend (api-iot.manoftheworld.xyz) - Not accessible" -ForegroundColor Red
    Write-Host "     Check: Cloudflare Tunnel running?" -ForegroundColor Gray
}

# Recent logs
Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "   Recent Activity (Last 5 lines)" -ForegroundColor Yellow
Write-Host "========================================`n" -ForegroundColor Cyan

$logJobs = @("Backend", "Frontend", "CloudflareTunnel")
foreach ($jobName in $logJobs) {
    $job = Get-Job -Name $jobName -ErrorAction SilentlyContinue
    if ($job) {
        Write-Host "[$jobName]" -ForegroundColor Cyan
        $logs = Receive-Job -Name $jobName -Keep 2>&1 | Select-Object -Last 5
        if ($logs) {
            $logs | ForEach-Object { 
                $line = $_.ToString().Trim()
                if ($line.Length -gt 100) {
                    Write-Host "  $($line.Substring(0, 97))..." -ForegroundColor Gray
                } else {
                    Write-Host "  $line" -ForegroundColor Gray
                }
            }
        } else {
            Write-Host "  (No recent logs)" -ForegroundColor DarkGray
        }
        Write-Host ""
    }
}

# Summary
Write-Host "========================================" -ForegroundColor Green
$runningCount = ($jobs | Where-Object {$_.State -eq "Running"}).Count
$totalExpected = 3

if ($runningCount -eq $totalExpected) {
    Write-Host "   ✅ All services operational ($runningCount/$totalExpected)" -ForegroundColor Green
} elseif ($runningCount -gt 0) {
    Write-Host "   ⚠️  Partial services ($runningCount/$totalExpected running)" -ForegroundColor Yellow
} else {
    Write-Host "   ❌ No services running (0/$totalExpected)" -ForegroundColor Red
}
Write-Host "========================================`n" -ForegroundColor Green

# Commands help
Write-Host "Quick Commands:" -ForegroundColor Yellow
Write-Host "  Start system:    .\start-system.ps1" -ForegroundColor Gray
Write-Host "  View full logs:  Receive-Job -Name <Backend|Frontend|CloudflareTunnel> -Keep | Select-Object -Last 30" -ForegroundColor Gray
Write-Host "  Stop all:        Get-Job | Stop-Job; Get-Job | Remove-Job" -ForegroundColor Gray
Write-Host "  Restart:         Get-Job | Stop-Job; Get-Job | Remove-Job; .\start-system.ps1`n" -ForegroundColor Gray
