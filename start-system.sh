#!/bin/bash
# Start IoT Sensor Management System (Linux/Mac)

set -e

PRODUCTION=false
SKIP_TUNNEL=false

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --production|-p)
            PRODUCTION=true
            shift
            ;;
        --skip-tunnel|-s)
            SKIP_TUNNEL=true
            shift
            ;;
        *)
            echo "Unknown option: $1"
            echo "Usage: $0 [--production] [--skip-tunnel]"
            exit 1
            ;;
    esac
done

echo ""
echo "========================================"
echo "   IoT Sensor Management System"
echo "   Starting All Services..."
echo "========================================"
echo ""

# Get project root
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Check prerequisites
echo "[1/6] Checking prerequisites..."

# Check Node.js
if command -v node &> /dev/null; then
    NODE_VERSION=$(node --version)
    echo "      ✅ Node.js $NODE_VERSION"
else
    echo "      ❌ Node.js not found - please install Node.js 20+"
    exit 1
fi

# Check cloudflared
if command -v cloudflared &> /dev/null; then
    CF_VERSION=$(cloudflared --version 2>&1 | head -n 1)
    echo "      ✅ Cloudflared $CF_VERSION"
else
    echo "      ⚠️  Cloudflared not found - tunnel will not start"
    SKIP_TUNNEL=true
fi

# Check environment files
echo "[2/6] Checking environment files..."
ENV_FILES=(
    "$PROJECT_ROOT/backend/.env"
    "$PROJECT_ROOT/frontend/.env.production"
    "$PROJECT_ROOT/cloudflared-config.yml"
    "$PROJECT_ROOT/cloudflared-credentials.json"
)

MISSING_FILES=()
for file in "${ENV_FILES[@]}"; do
    if [ -f "$file" ]; then
        echo "      ✅ $(basename $file)"
    else
        echo "      ❌ $(basename $file) not found"
        MISSING_FILES+=("$file")
    fi
done

if [ ${#MISSING_FILES[@]} -ne 0 ]; then
    echo ""
    echo "⚠️  Missing required files. Please create them first."
    exit 1
fi

# Start Backend
echo ""
echo "[3/6] Starting Backend (port 3001)..."
cd "$PROJECT_ROOT/backend"

if [ "$PRODUCTION" = true ]; then
    npm run build > /dev/null 2>&1
    nohup node dist/server.js > ../logs/backend.log 2>&1 &
else
    nohup npm run dev > ../logs/backend.log 2>&1 &
fi

BACKEND_PID=$!
echo "$BACKEND_PID" > ../logs/backend.pid
sleep 3

if ps -p $BACKEND_PID > /dev/null; then
    echo "      ✅ Backend started (PID: $BACKEND_PID)"
else
    echo "      ❌ Backend failed to start"
    tail -n 10 ../logs/backend.log
    exit 1
fi

# Start Frontend
echo ""
echo "[4/6] Starting Frontend (port 3000)..."
cd "$PROJECT_ROOT/frontend"

if [ "$PRODUCTION" = true ]; then
    npm run build > /dev/null 2>&1
    nohup npm start > ../logs/frontend.log 2>&1 &
else
    nohup npm run dev > ../logs/frontend.log 2>&1 &
fi

FRONTEND_PID=$!
echo "$FRONTEND_PID" > ../logs/frontend.pid
sleep 3

if ps -p $FRONTEND_PID > /dev/null; then
    echo "      ✅ Frontend started (PID: $FRONTEND_PID)"
else
    echo "      ❌ Frontend failed to start"
    tail -n 10 ../logs/frontend.log
    exit 1
fi

# Start Cloudflare Tunnel
if [ "$SKIP_TUNNEL" = false ]; then
    echo ""
    echo "[5/6] Starting Cloudflare Tunnel..."
    cd "$PROJECT_ROOT"
    
    nohup cloudflared tunnel --config cloudflared-config.yml run > logs/tunnel.log 2>&1 &
    TUNNEL_PID=$!
    echo "$TUNNEL_PID" > logs/tunnel.pid
    sleep 5
    
    if ps -p $TUNNEL_PID > /dev/null; then
        CONNECTION_COUNT=$(grep -c "Registered tunnel connection" logs/tunnel.log || echo "0")
        echo "      ✅ Tunnel started (PID: $TUNNEL_PID, $CONNECTION_COUNT connections)"
    else
        echo "      ❌ Tunnel failed to start"
        tail -n 10 logs/tunnel.log
    fi
else
    echo ""
    echo "[5/6] Skipping Cloudflare Tunnel"
fi

# Verify services
echo ""
echo "[6/6] Verifying all services..."
sleep 5

# Test Backend
if curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/api/health | grep -q "200"; then
    echo "      ✅ Backend responding"
else
    echo "      ⚠️  Backend not responding yet"
fi

# Test Frontend
if curl -s -o /dev/null -w "%{http_code}" http://localhost:3000 | grep -q "200"; then
    echo "      ✅ Frontend responding"
else
    echo "      ⚠️  Frontend not responding yet"
fi

# Summary
echo ""
echo "========================================"
echo "   ✅ SYSTEM STARTED!"
echo "========================================"
echo ""
echo "Running Services:"
echo "  Backend:  PID $BACKEND_PID"
echo "  Frontend: PID $FRONTEND_PID"
[ "$SKIP_TUNNEL" = false ] && echo "  Tunnel:   PID $TUNNEL_PID"
echo ""
echo "Access URLs:"
echo "  Local Backend:   http://localhost:3001/api/health"
echo "  Local Frontend:  http://localhost:3000"

if [ "$SKIP_TUNNEL" = false ]; then
    echo "  Public Frontend: https://iot.manoftheworld.xyz"
    echo "  Public Backend:  https://api-iot.manoftheworld.xyz"
fi

echo ""
echo "Useful Commands:"
echo "  Check status:    ./check-status.sh"
echo "  View logs:       tail -f logs/<backend|frontend|tunnel>.log"
echo "  Stop all:        ./stop-system.sh"
echo ""
echo "========================================"
echo ""
