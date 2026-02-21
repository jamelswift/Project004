#!/bin/bash
# 🚀 Start All Services with Cloudflare Tunnel (Linux/Mac)

echo "========================================"
echo "  🚀 Starting IoT System with Cloudflare"
echo "========================================"
echo ""

# Check if running in correct directory
if [ ! -d "backend" ] || [ ! -d "frontend" ]; then
    echo "❌ Error: Run this script from project root!"
    exit 1
fi

# Create logs directory
mkdir -p logs

echo "📋 Services will be available at:"
echo "   🌐 Frontend:  https://iot.manoftheworld.xyz"
echo "   🔧 Backend:   https://api-iot.manoftheworld.xyz"
echo "   📊 Local:     http://localhost:3000 (Frontend)"
echo "   📊 Local:     http://localhost:3001 (Backend)"
echo ""

# Cleanup function
cleanup() {
    echo ""
    echo "🛑 Stopping all services..."
    kill $(jobs -p) 2>/dev/null
    echo "✅ All services stopped"
    exit 0
}

trap cleanup SIGINT SIGTERM

# Start Backend
echo "🔧 Starting Backend (port 3001)..."
cd backend && npm run dev > ../logs/backend.log 2>&1 &
BACKEND_PID=$!
cd ..
sleep 2

# Start Frontend
echo "🌐 Starting Frontend (port 3000)..."
cd frontend && NODE_ENV=production npm run dev > ../logs/frontend.log 2>&1 &
FRONTEND_PID=$!
cd ..
sleep 3

# Start Cloudflare Tunnel
echo "☁️  Starting Cloudflare Tunnel..."
docker run --rm --name cloudflare-tunnel \
    -v "$(pwd):/etc/cloudflared" \
    cloudflare/cloudflared:latest tunnel \
    --config /etc/cloudflared/cloudflared-config.yml run > logs/tunnel.log 2>&1 &
TUNNEL_PID=$!
sleep 3

echo ""
echo "========================================"
echo "  ✅ ALL SERVICES STARTED!"
echo "========================================"
echo ""
echo "📊 Process IDs:"
echo "   Backend:  $BACKEND_PID"
echo "   Frontend: $FRONTEND_PID"
echo "   Tunnel:   $TUNNEL_PID"
echo ""
echo "💡 View logs:"
echo "   tail -f logs/backend.log"
echo "   tail -f logs/frontend.log"
echo "   tail -f logs/tunnel.log"
echo ""
echo "🌐 Access: https://iot.manoftheworld.xyz"
echo ""
echo "Press Ctrl+C to stop all services"
echo ""

# Wait for all processes
wait
