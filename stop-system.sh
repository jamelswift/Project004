#!/bin/bash
# Stop IoT Sensor Management System (Linux/Mac)

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo ""
echo "========================================"
echo "   Stopping All Services"
echo "========================================"
echo ""

# Check for PID files
PID_FILES=(
    "$PROJECT_ROOT/logs/backend.pid"
    "$PROJECT_ROOT/logs/frontend.pid"
    "$PROJECT_ROOT/logs/tunnel.pid"
)

SERVICES_FOUND=false

for pid_file in "${PID_FILES[@]}"; do
    if [ -f "$pid_file" ]; then
        SERVICES_FOUND=true
        break
    fi
done

if [ "$SERVICES_FOUND" = false ]; then
    echo "✅ No services running"
    echo ""
    exit 0
fi

# Stop Backend
if [ -f "$PROJECT_ROOT/logs/backend.pid" ]; then
    BACKEND_PID=$(cat "$PROJECT_ROOT/logs/backend.pid")
    if ps -p $BACKEND_PID > /dev/null 2>&1; then
        echo "⏹️  Stopping Backend (PID: $BACKEND_PID)..."
        kill $BACKEND_PID 2>/dev/null || kill -9 $BACKEND_PID 2>/dev/null
        rm "$PROJECT_ROOT/logs/backend.pid"
        echo "   ✅ Backend stopped"
    fi
fi

# Stop Frontend
if [ -f "$PROJECT_ROOT/logs/frontend.pid" ]; then
    FRONTEND_PID=$(cat "$PROJECT_ROOT/logs/frontend.pid")
    if ps -p $FRONTEND_PID > /dev/null 2>&1; then
        echo "⏹️  Stopping Frontend (PID: $FRONTEND_PID)..."
        kill $FRONTEND_PID 2>/dev/null || kill -9 $FRONTEND_PID 2>/dev/null
        rm "$PROJECT_ROOT/logs/frontend.pid"
        echo "   ✅ Frontend stopped"
    fi
fi

# Stop Tunnel
if [ -f "$PROJECT_ROOT/logs/tunnel.pid" ]; then
    TUNNEL_PID=$(cat "$PROJECT_ROOT/logs/tunnel.pid")
    if ps -p $TUNNEL_PID > /dev/null 2>&1; then
        echo "⏹️  Stopping Cloudflare Tunnel (PID: $TUNNEL_PID)..."
        kill $TUNNEL_PID 2>/dev/null || kill -9 $TUNNEL_PID 2>/dev/null
        rm "$PROJECT_ROOT/logs/tunnel.pid"
        echo "   ✅ Tunnel stopped"
    fi
fi

# Kill any remaining node processes on ports 3000, 3001
echo ""
echo "Checking for processes on ports 3000, 3001..."
for port in 3000 3001; do
    PID=$(lsof -ti:$port 2>/dev/null)
    if [ ! -z "$PID" ]; then
        echo "  ⚠️  Port $port still in use (PID: $PID)"
        echo "     Run: kill $PID"
    else
        echo "  ✅ Port $port released"
    fi
done

echo ""
echo "========================================"
echo "   ✅ ALL SERVICES STOPPED"
echo "========================================"
echo ""
echo "To start again:"
echo "  ./start-system.sh"
echo ""
