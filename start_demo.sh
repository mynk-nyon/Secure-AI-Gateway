#!/bin/bash

echo "🚀 Starting Enterprise Secure AI Gateway Demo..."

# Kill any existing zombie processes on our ports
echo "Cleaning up ports..."
fuser -k 8000/tcp 2>/dev/null
fuser -k 3000/tcp 2>/dev/null

# Start Backend in the background
echo "🟢 Starting FastAPI Backend (Port 8000)..."
source .venv/bin/activate
uvicorn backend:app --host 0.0.0.0 --port 8000 > backend.log 2>&1 &
BACKEND_PID=$!

# Start Frontend in the background
echo "🟢 Starting Next.js Frontend (Port 3000)..."
cd frontend-next
npm run start > frontend.log 2>&1 &
FRONTEND_PID=$!

echo "======================================================"
echo "✅ Demo is LIVE!"
echo "👉 Open your browser to: http://localhost:3000"
echo "======================================================"
echo "Press Ctrl+C at any time to shut down the demo."

# Trap Ctrl+C and kill background processes
trap "echo 'Shutting down...'; kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit" INT
wait
