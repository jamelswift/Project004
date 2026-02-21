# 🚀 Start All Services with Cloudflare Tunnel
# This script starts: Backend, Frontend, and Cloudflare Tunnel

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "  🚀 Starting IoT System with Cloudflare" -ForegroundColor Green
Write-Host "========================================`n" -ForegroundColor Cyan

# Check if running in correct directory
if (-not (Test-Path "backend") -or -not (Test-Path "frontend")) {
    Write-Host "❌ Error: Run this script from project root!" -ForegroundColor Red
    exit 1
}

# Create logs directory for tunnel
if (-not (Test-Path "logs")) {
    New-Item -ItemType Directory -Path "logs" | Out-Null
}

Write-Host "📋 Services will be available at:" -ForegroundColor Yellow
Write-Host "   🌐 Frontend:  https://iot.manoftheworld.xyz" -ForegroundColor Cyan
Write-Host "   🔧 Backend:   https://api-iot.manoftheworld.xyz" -ForegroundColor Cyan
Write-Host "   📊 Local:     http://localhost:3000 (Frontend)" -ForegroundColor Gray
Write-Host "   📊 Local:     http://localhost:3001 (Backend)`n" -ForegroundColor Gray

# Function to cleanup on exit
$cleanup = {
    Write-Host "`n`n🛑 Stopping all services..." -ForegroundColor Yellow
    Get-Job | Stop-Job
    Get-Job | Remove-Job
    Write-Host "✅ All services stopped`n" -ForegroundColor Green
}

# Register cleanup on Ctrl+C
Register-EngineEvent -SourceIdentifier PowerShell.Exiting -Action $cleanup | Out-Null

# Start Backend
Write-Host "🔧 Starting Backend (port 3001)..." -ForegroundColor Yellow
Start-Job -Name "Backend" -ScriptBlock {
    Set-Location $using:PWD
    cd backend
    npm run dev 2>&1
} | Out-Null
Start-Sleep -Seconds 2

# Start Frontend
Write-Host "🌐 Starting Frontend (port 3000)..." -ForegroundColor Yellow
Start-Job -Name "Frontend" -ScriptBlock {
    Set-Location $using:PWD
    cd frontend
    $env:NODE_ENV = "production"
    npm run dev 2>&1
} | Out-Null
Start-Sleep -Seconds 3

# Start Cloudflare Tunnel
Write-Host "☁️  Starting Cloudflare Tunnel..." -ForegroundColor Yellow
Start-Job -Name "CloudflareTunnel" -ScriptBlock {
    Set-Location $using:PWD
    docker run --rm --name cloudflare-tunnel `
        -v "${PWD}:/etc/cloudflared" `
        cloudflare/cloudflared:latest tunnel `
        --config /etc/cloudflared/cloudflared-config.yml run 2>&1
} | Out-Null
Start-Sleep -Seconds 3

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "  ✅ ALL SERVICES STARTED!" -ForegroundColor Green
Write-Host "========================================`n" -ForegroundColor Cyan

Write-Host "📊 Job Status:" -ForegroundColor Yellow
Get-Job | Format-Table -AutoSize

Write-Host "`n💡 Commands:" -ForegroundColor Yellow
Write-Host "   - View Backend logs:  " -NoNewline -ForegroundColor Gray
Write-Host "Get-Job -Name Backend | Receive-Job" -ForegroundColor Cyan
Write-Host "   - View Frontend logs: " -NoNewline -ForegroundColor Gray
Write-Host "Get-Job -Name Frontend | Receive-Job" -ForegroundColor Cyan
Write-Host "   - View Tunnel logs:   " -NoNewline -ForegroundColor Gray
Write-Host "Get-Job -Name CloudflareTunnel | Receive-Job" -ForegroundColor Cyan
Write-Host "   - Stop all:           " -NoNewline -ForegroundColor Gray
Write-Host "Press Ctrl+C`n" -ForegroundColor Cyan

Write-Host "🌐 Access your application:" -ForegroundColor Yellow
Write-Host "   👉 https://iot.manoftheworld.xyz`n" -ForegroundColor Green

# Monitor logs
Write-Host "📺 Monitoring logs (Press Ctrl+C to stop)...`n" -ForegroundColor Yellow
Write-Host "========================================`n" -ForegroundColor Cyan

try {
    while ($true) {
        $backendOutput = Get-Job -Name "Backend" | Receive-Job -ErrorAction SilentlyContinue
        $frontendOutput = Get-Job -Name "Frontend" | Receive-Job -ErrorAction SilentlyContinue
        $tunnelOutput = Get-Job -Name "CloudflareTunnel" | Receive-Job -ErrorAction SilentlyContinue
        
        if ($backendOutput) {
            Write-Host "[BACKEND] " -NoNewline -ForegroundColor Blue
            Write-Host $backendOutput
        }
        if ($frontendOutput) {
            Write-Host "[FRONTEND] " -NoNewline -ForegroundColor Magenta
            Write-Host $frontendOutput
        }
        if ($tunnelOutput) {
            Write-Host "[TUNNEL] " -NoNewline -ForegroundColor Cyan
            Write-Host $tunnelOutput
        }
        
        Start-Sleep -Milliseconds 500
    }
} finally {
    & $cleanup
}
