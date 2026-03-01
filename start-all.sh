#!/bin/bash
# IoT System - Quick Start Script

set -e

echo "================================"
echo "🚀 IoT Sensor Management - Start"
echo "================================"
echo ""

# Load environment
if [ -f ".env" ]; then
  export $(cat .env | grep -v '^#' | xargs)
fi

# Check Node.js
if ! command -v node &> /dev/null; then
  echo "❌ Node.js not found. Please install Node.js v20+"
  exit 1
fi

echo "✅ Node.js:" $(node --version)
echo ""

# Start services in parallel
echo "🔄 Starting services..."
echo ""

# Backend
cd backend 2>/dev/null || { echo "❌ backend/ not found"; exit 1; }
echo "📦 Backend: Installing/updating..."
npm install --silent
echo "🚀 Backend: Starting on http://localhost:3001"
npm run dev &
BACKEND_PID=$!
cd .. || exit

sleep 3

# Frontend
cd frontend 2>/dev/null || { echo "❌ frontend/ not found"; exit 1; }
echo "📦 Frontend: Installing/updating..."
npm install --silent
echo "🚀 Frontend: Starting on http://localhost:3000"
npm run dev &
FRONTEND_PID=$!
cd .. || exit

echo ""
echo "================================"
echo "✅ Services Started!"
echo "================================"
echo "Backend:  http://localhost:3001"
echo "Frontend: http://localhost:3000"
echo ""
echo "Press Ctrl+C to stop all services"
echo ""

# Wait for all background processes
wait $BACKEND_PID $FRONTEND_PID

