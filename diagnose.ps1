# ============================================
# IoT Sensor Management - Full Diagnostics
# ============================================

Write-Host "🔍 Running Full System Diagnostics..." -ForegroundColor Cyan
Write-Host ""

$errors = @()
$warnings = @()

# 1. Check Node.js and npm
Write-Host "1️⃣  Checking Node.js environment..." -ForegroundColor Yellow
try {
    $nodeVersion = node --version
    $npmVersion = npm --version
    Write-Host "  ✅ Node.js: $nodeVersion" -ForegroundColor Green
    Write-Host "  ✅ npm: $npmVersion" -ForegroundColor Green
} catch {
    $errors += "❌ Node.js or npm not found. Install Node.js v20+ from nodejs.org"
}

Write-Host ""

# 2. Check Backend Setup
Write-Host "2️⃣  Checking Backend..." -ForegroundColor Yellow
if (Test-Path "backend") {
    $backendPackage = Join-Path "backend" "package.json"
    if (Test-Path $backendPackage) {
        Write-Host "  ✅ package.json exists" -ForegroundColor Green
        
        $backendNodeModules = Join-Path "backend" "node_modules"
        if (Test-Path $backendNodeModules) {
            Write-Host "  ✅ node_modules exists" -ForegroundColor Green
        } else {
            $warnings += "⚠️  Backend node_modules missing - run: cd backend && npm install"
        }
        
        $backendEnv = Join-Path "backend" ".env"
        if (Test-Path $backendEnv) {
            Write-Host "  ✅ .env file exists" -ForegroundColor Green
            $envContent = Get-Content $backendEnv
            if ($envContent -match "AWS_ACCESS_KEY_ID") {
                Write-Host "  ✅ AWS credentials configured" -ForegroundColor Green
            } else {
                $warnings += "⚠️  AWS credentials not configured in backend/.env"
            }
        } else {
            $warnings += "⚠️  Backend .env not found - creating from example..."
            if (Test-Path "backend\.env.example") {
                Copy-Item "backend\.env.example" $backendEnv
                Write-Host "  📝 .env created (update with your AWS credentials)" -ForegroundColor Yellow
            }
        }
    } else {
        $errors += "❌ backend/package.json not found"
    }
} else {
    $errors += "❌ backend/ folder not found"
}

Write-Host ""

# 3. Check Frontend Setup
Write-Host "3️⃣  Checking Frontend..." -ForegroundColor Yellow
if (Test-Path "frontend") {
    $frontendPackage = Join-Path "frontend" "package.json"
    if (Test-Path $frontendPackage) {
        Write-Host "  ✅ package.json exists" -ForegroundColor Green
        
        $frontendNodeModules = Join-Path "frontend" "node_modules"
        if (Test-Path $frontendNodeModules) {
            Write-Host "  ✅ node_modules exists" -ForegroundColor Green
        } else {
            $warnings += "⚠️  Frontend node_modules missing - run: cd frontend && npm install"
        }
        
        $frontendEnv = Join-Path "frontend" ".env.local"
        if (Test-Path $frontendEnv) {
            Write-Host "  ✅ .env.local file exists" -ForegroundColor Green
        } else {
            Write-Host "  ℹ️  .env.local not found (using defaults)" -ForegroundColor Gray
        }
    } else {
        $errors += "❌ frontend/package.json not found"
    }
} else {
    $errors += "❌ frontend/ folder not found"
}

Write-Host ""

# 4. Check TypeScript Configuration
Write-Host "4️⃣  Checking TypeScript Configuration..." -ForegroundColor Yellow
$backendTsConfig = Test-Path "backend/tsconfig.json"
$frontendTsConfig = Test-Path "frontend/tsconfig.json"

if ($backendTsConfig) {
    Write-Host "  ✅ Backend tsconfig.json exists" -ForegroundColor Green
} else {
    $errors += "❌ backend/tsconfig.json not found"
}

if ($frontendTsConfig) {
    Write-Host "  ✅ Frontend tsconfig.json exists" -ForegroundColor Green
} else {
    $errors += "❌ frontend/tsconfig.json not found"
}

Write-Host ""

# 5. Check Key Files
Write-Host "5️⃣  Checking Key Application Files..." -ForegroundColor Yellow
$criticalFiles = @(
    "backend/server.ts",
    "frontend/app/layout.tsx",
    "frontend/components/system/network-topology.tsx"
)

foreach ($file in $criticalFiles) {
    if (Test-Path $file) {
        Write-Host "  ✅ $file" -ForegroundColor Green
    } else {
        $errors += "❌ Missing critical file: $file"
    }
}

Write-Host ""

# 6. Check Network Topology Component
Write-Host "6️⃣  Checking Network Topology UI Component..." -ForegroundColor Yellow
$topoFile = "frontend/components/system/network-topology.tsx"
if (Test-Path $topoFile) {
    $content = Get-Content $topoFile
    if ($content -match "dynamic based on connection status") {
        Write-Host "  ✅ Dynamic node positioning implemented" -ForegroundColor Green
    }
    if ($content -match "useCallback\|useMemo") {
        Write-Host "  ✅ Performance optimizations (useCallback/useMemo)" -ForegroundColor Green
    }
    if ($content -match "data packets") {
        Write-Host "  ✅ Data flow animations implemented" -ForegroundColor Green
    }
} else {
    $warnings += "⚠️  Network topology component not found"
}

Write-Host ""

# Summary
Write-Host "================================" -ForegroundColor Cyan
Write-Host "           DIAGNOSTIC SUMMARY" -ForegroundColor Cyan
Write-Host "================================" -ForegroundColor Cyan

if ($errors.Count -eq 0) {
    Write-Host "✅ No critical errors found!" -ForegroundColor Green
} else {
    Write-Host "❌ Critical Errors ($($errors.Count)):" -ForegroundColor Red
    foreach ($error in $errors) {
        Write-Host "   $error" -ForegroundColor Red
    }
}

Write-Host ""

if ($warnings.Count -eq 0) {
    Write-Host "✅ No warnings" -ForegroundColor Green
} else {
    Write-Host "⚠️  Warnings ($($warnings.Count)):" -ForegroundColor Yellow
    foreach ($warning in $warnings) {
        Write-Host "   $warning" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "================================" -ForegroundColor Cyan

if ($errors.Count -eq 0 -and $warnings.Count -eq 0) {
    Write-Host "🚀 System is ready! Run: .\fix-all.ps1" -ForegroundColor Green
} elseif ($errors.Count -eq 0) {
    Write-Host "⚠️  Fix warnings above, then run: .\fix-all.ps1" -ForegroundColor Yellow
} else {
    Write-Host "❌ Fix critical errors first, then run: .\diagnose.ps1" -ForegroundColor Red
}

Write-Host ""
