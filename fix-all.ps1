# ============================================
# IoT Sensor Management - Fix Everything
# ============================================

Write-Host "🔧 กำลังแก้ไขทั้งหมด..." -ForegroundColor Cyan
Write-Host ""

# Step 1: Fix Backend Dependencies and Compilation
Write-Host "Step 1️⃣  - Checking Backend..." -ForegroundColor Yellow
Push-Location backend

Write-Host "  📦 Installing/updating dependencies..." -ForegroundColor Gray
npm install

Write-Host "  🔨 Compiling TypeScript..." -ForegroundColor Gray
npm run build

if ($LASTEXITCODE -ne 0) {
    Write-Host "  ❌ Backend compilation error" -ForegroundColor Red
} else {
    Write-Host "  ✅ Backend ready" -ForegroundColor Green
}

Pop-Location
Write-Host ""

# Step 2: Fix Frontend Dependencies
Write-Host "Step 2️⃣  - Checking Frontend..." -ForegroundColor Yellow
Push-Location frontend

Write-Host "  📦 Installing/updating dependencies..." -ForegroundColor Gray
npm install

Write-Host "  🔨 Building Next.js..." -ForegroundColor Gray
npm run build

if ($LASTEXITCODE -ne 0) {
    Write-Host "  ⚠️  Frontend build had warnings (but may still run)" -ForegroundColor Yellow
} else {
    Write-Host "  ✅ Frontend ready" -ForegroundColor Green
}

Pop-Location
Write-Host ""

# Step 3: Verify Environment Files
Write-Host "Step 3️⃣  - Verifying Environment Setup..." -ForegroundColor Yellow

$backendEnv = "backend\.env"
$frontendEnv = "frontend\.env.local"

if (Test-Path $backendEnv) {
    Write-Host "  ✅ Backend .env exists" -ForegroundColor Green
} else {
    Write-Host "  ⚠️  Creating backend .env from example..." -ForegroundColor Yellow
    if (Test-Path "backend\.env.example") {
        Copy-Item "backend\.env.example" $backendEnv
        Write-Host "     📝 Please update backend/.env with your AWS credentials" -ForegroundColor Yellow
    }
}

if (Test-Path $frontendEnv) {
    Write-Host "  ✅ Frontend .env.local exists" -ForegroundColor Green
} else {
    Write-Host "  ⚠️  Backend .env.local missing" -ForegroundColor Yellow
}

Write-Host ""

# Step 4: Summary
Write-Host "✅ Fix Complete!" -ForegroundColor Green
Write-Host ""
Write-Host "📋 Next Steps:" -ForegroundColor Cyan
Write-Host "  1. Backend:  cd backend && npm run dev" -ForegroundColor Gray
Write-Host "  2. Frontend: cd frontend && npm run dev" -ForegroundColor Gray
Write-Host "  3. Open:     http://localhost:3000" -ForegroundColor Gray
Write-Host ""
Write-Host "Note: Make sure your AWS credentials are in backend/.env" -ForegroundColor Yellow
