#!/usr/bin/env pwsh
# Start IoT Sensor Management System
# All services: Backend, Frontend, Cloudflare Tunnel

param(
    [switch]$Production,
    [switch]$SkipTunnel
)

$ErrorActionPreference = "Continue"

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "   IoT Sensor Management System" -ForegroundColor Green
Write-Host "   Starting All Services..." -ForegroundColor Green
Write-Host "========================================`n" -ForegroundColor Cyan

# Get project root
$ProjectRoot = $PSScriptRoot

# Stop existing jobs
Write-Host "[1/6] Checking for existing services..." -ForegroundColor Yellow
$existingJobs = Get-Job -ErrorAction SilentlyContinue
if ($existingJobs) {
    Write-Host "      Found $($existingJobs.Count) running job(s). Stopping..." -ForegroundColor Gray
    Get-Job | Stop-Job -ErrorAction SilentlyContinue
    Get-Job | Remove-Job -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
}
Write-Host "      ✅ Ready to start services" -ForegroundColor Green

# Check prerequisites
Write-Host "`n[2/6] Checking prerequisites..." -ForegroundColor Yellow

# Check Node.js
$nodeVersion = node --version 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-Host "      ✅ Node.js $nodeVersion" -ForegroundColor Green
} else {
    Write-Host "      ❌ Node.js not found - please install Node.js 20+" -ForegroundColor Red
    exit 1
}

# Check cloudflared
$cloudflaredPath = "C:\Program Files (x86)\cloudflared\cloudflared.exe"
if (Test-Path $cloudflaredPath) {
    $cfVersion = (& $cloudflaredPath --version 2>&1 | Select-String "version" | Select-Object -First 1)
    Write-Host "      ✅ Cloudflared $cfVersion" -ForegroundColor Green
} else {
    Write-Host "      ⚠️  Cloudflared not found - tunnel will not start" -ForegroundColor Yellow
    $SkipTunnel = $true
}

# Check environment files
$envFiles = @(
    "$ProjectRoot\backend\.env",
    "$ProjectRoot\frontend\.env.production",
    "$ProjectRoot\cloudflared-config.yml",
    "$ProjectRoot\cloudflared-credentials.json"
)

$missingFiles = @()
foreach ($file in $envFiles) {
    if (Test-Path $file) {
        Write-Host "      ✅ $(Split-Path $file -Leaf)" -ForegroundColor Green
    } else {
        Write-Host "      ❌ $(Split-Path $file -Leaf) not found" -ForegroundColor Red
        $missingFiles += $file
    }
}

if ($missingFiles.Count -gt 0) {
    Write-Host "`n⚠️  Missing required files. Please create them first." -ForegroundColor Red
    exit 1
}

# Start Backend
Write-Host "`n[3/6] Starting Backend (port 3001)..." -ForegroundColor Yellow
Start-Job -Name Backend -ScriptBlock {
    param($root, $isProd)
    Set-Location "$root\backend"
    if ($isProd) {
        npm run build 2>&1 | Out-Null
        node dist/server.js
    } else {
        npm run dev
    }
} -ArgumentList $ProjectRoot, $Production.IsPresent | Out-Null

Start-Sleep -Seconds 3

# Check Backend started
$backendJob = Get-Job -Name Backend -ErrorAction SilentlyContinue
if ($backendJob -and $backendJob.State -eq "Running") {
    $backendOutput = Receive-Job -Name Backend -Keep 2>&1 | Select-Object -Last 5
    if ($backendOutput -match "running on port|listening") {
        Write-Host "      ✅ Backend started successfully" -ForegroundColor Green
    } else {
        Write-Host "      ⏳ Backend starting..." -ForegroundColor Yellow
    }
} else {
    Write-Host "      ❌ Backend failed to start" -ForegroundColor Red
    Receive-Job -Name Backend -Keep 2>&1 | Select-Object -Last 10
    exit 1
}

# Start Frontend
Write-Host "`n[4/6] Starting Frontend (port 3000)..." -ForegroundColor Yellow
Start-Job -Name Frontend -ScriptBlock {
    param($root, $isProd)
    Set-Location "$root\frontend"
    if ($isProd) {
        npm run build 2>&1 | Out-Null
        npm start
    } else {
        npm run dev
    }
} -ArgumentList $ProjectRoot, $Production.IsPresent | Out-Null

Start-Sleep -Seconds 3

# Check Frontend started
$frontendJob = Get-Job -Name Frontend -ErrorAction SilentlyContinue
if ($frontendJob -and $frontendJob.State -eq "Running") {
    $frontendOutput = Receive-Job -Name Frontend -Keep 2>&1 | Select-Object -Last 5
    if ($frontendOutput -match "Ready|listening|compiled") {
        Write-Host "      ✅ Frontend started successfully" -ForegroundColor Green
    } else {
        Write-Host "      ⏳ Frontend starting..." -ForegroundColor Yellow
    }
} else {
    Write-Host "      ❌ Frontend failed to start" -ForegroundColor Red
    Receive-Job -Name Frontend -Keep 2>&1 | Select-Object -Last 10
    exit 1
}

# Start Cloudflare Tunnel
if (-not $SkipTunnel) {
    Write-Host "`n[5/6] Starting Cloudflare Tunnel..." -ForegroundColor Yellow
    Start-Job -Name CloudflareTunnel -ScriptBlock {
        param($root, $cfPath)
        Set-Location $root
        & $cfPath tunnel --config cloudflared-config.yml run
    } -ArgumentList $ProjectRoot, $cloudflaredPath | Out-Null
    
    Start-Sleep -Seconds 5
    
    # Check Tunnel started
    $tunnelJob = Get-Job -Name CloudflareTunnel -ErrorAction SilentlyContinue
    if ($tunnelJob -and $tunnelJob.State -eq "Running") {
        $tunnelOutput = Receive-Job -Name CloudflareTunnel -Keep 2>&1 | Select-String "Registered tunnel connection"
        $connectionCount = ($tunnelOutput | Measure-Object).Count
        if ($connectionCount -gt 0) {
            Write-Host "      ✅ Tunnel connected ($connectionCount connections)" -ForegroundColor Green
        } else {
            Write-Host "      ⏳ Tunnel connecting..." -ForegroundColor Yellow
        }
    } else {
        Write-Host "      ❌ Tunnel failed to start" -ForegroundColor Red
        Receive-Job -Name CloudflareTunnel -Keep 2>&1 | Select-Object -Last 10
    }
} else {
    Write-Host "`n[5/6] Skipping Cloudflare Tunnel" -ForegroundColor Gray
}

# Final status check
Write-Host "`n[6/6] Verifying all services..." -ForegroundColor Yellow
Start-Sleep -Seconds 5

# Test Backend
try {
    $backendTest = Invoke-WebRequest -Uri "http://localhost:3001/api/health" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
    Write-Host "      ✅ Backend responding (HTTP $($backendTest.StatusCode))" -ForegroundColor Green
} catch {
    Write-Host "      ⚠️  Backend not responding yet" -ForegroundColor Yellow
}

# Test Frontend
try {
    $frontendTest = Invoke-WebRequest -Uri "http://localhost:3000" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
    Write-Host "      ✅ Frontend responding (HTTP $($frontendTest.StatusCode))" -ForegroundColor Green
} catch {
    Write-Host "      ⚠️  Frontend not responding yet" -ForegroundColor Yellow
}

# Summary
Write-Host "`n========================================" -ForegroundColor Green
Write-Host "   ✅ SYSTEM STARTED!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green

Write-Host "`nRunning Services:" -ForegroundColor Yellow
Get-Job | Format-Table Name, State, HasMoreData -AutoSize

Write-Host "`nAccess URLs:" -ForegroundColor Yellow
Write-Host "  Local Backend:   http://localhost:3001/api/health" -ForegroundColor Cyan
Write-Host "  Local Frontend:  http://localhost:3000" -ForegroundColor Cyan

if (-not $SkipTunnel) {
    Write-Host "  Public Frontend: https://iot.manoftheworld.xyz" -ForegroundColor Green
    Write-Host "  Public Backend:  https://api-iot.manoftheworld.xyz" -ForegroundColor Green
}

Write-Host "`nUseful Commands:" -ForegroundColor Yellow
Write-Host "  Check status:    .\check-status.ps1" -ForegroundColor Gray
Write-Host "  View logs:       Receive-Job -Name <Backend|Frontend|CloudflareTunnel> -Keep" -ForegroundColor Gray
Write-Host "  Stop all:        Get-Job | Stop-Job; Get-Job | Remove-Job" -ForegroundColor Gray

Write-Host "`n========================================`n" -ForegroundColor Cyan
