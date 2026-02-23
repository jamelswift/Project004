#!/usr/bin/env pwsh
# Stop IoT Sensor Management System

param(
    [switch]$Force
)

$ErrorActionPreference = "Continue"

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "   Stopping All Services" -ForegroundColor Red
Write-Host "========================================`n" -ForegroundColor Cyan

# Get running jobs
$jobs = Get-Job -ErrorAction SilentlyContinue

if (-not $jobs) {
    Write-Host "✅ No services running" -ForegroundColor Green
    Write-Host "`nSystem is already stopped.`n" -ForegroundColor Gray
    exit 0
}

Write-Host "Found $($jobs.Count) running service(s):`n" -ForegroundColor Yellow
$jobs | Format-Table Name, State, HasMoreData -AutoSize

if (-not $Force) {
    Write-Host "Press Ctrl+C to cancel, or" -ForegroundColor Yellow
    Write-Host "Press any key to continue stopping..." -ForegroundColor Yellow
    $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
    Write-Host ""
}

# Stop each service
Write-Host "Stopping services..." -ForegroundColor Yellow
$serviceNames = @("Backend", "Frontend", "CloudflareTunnel")

foreach ($name in $serviceNames) {
    $job = Get-Job -Name $name -ErrorAction SilentlyContinue
    if ($job) {
        Write-Host "  ⏹️  Stopping $name..." -NoNewline -ForegroundColor Gray
        Stop-Job -Name $name -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 500
        Remove-Job -Name $name -Force -ErrorAction SilentlyContinue
        Write-Host " ✅" -ForegroundColor Green
    }
}

# Clean up any remaining jobs
$remainingJobs = Get-Job -ErrorAction SilentlyContinue
if ($remainingJobs) {
    Write-Host "`nCleaning up remaining jobs..." -ForegroundColor Yellow
    Get-Job | Stop-Job -ErrorAction SilentlyContinue
    Get-Job | Remove-Job -Force -ErrorAction SilentlyContinue
}

# Verify all stopped
Start-Sleep -Seconds 1
$finalCheck = Get-Job -ErrorAction SilentlyContinue

Write-Host "`n========================================" -ForegroundColor Green
if (-not $finalCheck) {
    Write-Host "   ✅ ALL SERVICES STOPPED" -ForegroundColor Green
} else {
    Write-Host "   ⚠️  Some services still running" -ForegroundColor Yellow
    $finalCheck | Format-Table Name, State -AutoSize
}
Write-Host "========================================`n" -ForegroundColor Green

# Check ports still in use
Write-Host "Port Status:" -ForegroundColor Yellow
$ports = @(3000, 3001)
$portsInUse = $false

foreach ($port in $ports) {
    $connection = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($connection) {
        $process = Get-Process -Id $connection.OwningProcess -ErrorAction SilentlyContinue
        Write-Host "  ⚠️  Port $port still in use by $($process.ProcessName) (PID: $($process.Id))" -ForegroundColor Yellow
        $portsInUse = $true
    } else {
        Write-Host "  ✅ Port $port released" -ForegroundColor Green
    }
}

if ($portsInUse) {
    Write-Host "`nTo force kill processes:" -ForegroundColor Yellow
    Write-Host "  Get-NetTCPConnection -LocalPort 3000,3001 | ForEach-Object { Stop-Process -Id `$_.OwningProcess -Force }" -ForegroundColor Gray
}

Write-Host "`nTo start again:" -ForegroundColor Yellow
Write-Host "  .\start-system.ps1`n" -ForegroundColor Gray
