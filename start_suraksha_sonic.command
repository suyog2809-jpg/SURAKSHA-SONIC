#!/usr/bin/env bash
# ==============================================================================
# SURAKSHA-SONIC — Autonomous Startup Launcher for macOS
# AI-Powered Acoustic Surveillance & Intelligent Border Monitoring Platform
# Project Owner: Suyog Pawar
# ==============================================================================

set -e

# 1. Identify project directory
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

echo "======================================================================"
echo "          SURAKSHA-SONIC: Hearing Danger, Securing Borders"
echo "                      Developed by Suyog Pawar"
echo "======================================================================"
echo "[*] Working directory: $DIR"

# 2. Check for port 8000 conflict and free it if stale process exists
STALE_PID=$(lsof -ti :8000 2>/dev/null || true)
if [ -n "$STALE_PID" ]; then
    echo "[!] Port 8000 is occupied by process $STALE_PID. Cleaning up..."
    kill -9 $STALE_PID 2>/dev/null || true
    sleep 1
fi

# 3. Setup Python path and dependencies
if [ -d "$DIR/backend_env" ]; then
    export PYTHONPATH="$DIR/backend_env:$DIR/backend:$PYTHONPATH"
    PYTHON_EXEC="python3"
elif [ -d "$DIR/venv" ]; then
    source "$DIR/venv/bin/activate"
    PYTHON_EXEC="python3"
else
    PYTHON_EXEC="python3"
fi

# 4. Generate test audio if needed
if [ ! -f "$DIR/data/sample_audio/sample_gunshot.wav" ]; then
    echo "[*] Generating calibrated test acoustic WAV files..."
    PYTHONPATH="$DIR/backend_env:$DIR/backend" $PYTHON_EXEC "$DIR/scripts/generate_sample_wavs.py"
fi

# 5. Trap Ctrl+C for clean shutdown
cleanup() {
    echo ""
    echo "======================================================================"
    echo "[*] Shutting down SURAKSHA-SONIC Command Server..."
    if [ -n "$SERVER_PID" ]; then
        kill "$SERVER_PID" 2>/dev/null || true
    fi
    echo "[✓] Shutdown complete. Goodbye!"
    exit 0
}
trap cleanup SIGINT SIGTERM EXIT

# 6. Start Unified Command Server (FastAPI Backend + SPA Frontend)
echo "[*] Launching SURAKSHA-SONIC Core on http://127.0.0.1:8000 ..."
$PYTHON_EXEC -m uvicorn app.main:app --app-dir "$DIR/backend" --host 0.0.0.0 --port 8000 &
SERVER_PID=$!

# Wait for server to become responsive
echo "[*] Waiting for server initialization..."
for i in {1..20}; do
    if curl -s http://127.0.0.1:8000/api/health >/dev/null 2>&1; then
        echo "[✓] Core system verified HEALTHY!"
        break
    fi
    sleep 0.5
done

echo "======================================================================"
echo " [✓] SURAKSHA-SONIC IS LIVE AND READY!"
echo "     Open in your web browser: http://localhost:8000"
echo "     (or http://127.0.0.1:8000)"
echo ""
echo " Operating Mode: DEMONSTRATION MODE (Calibrated Acoustic Physics)"
echo " Press Ctrl+C in this terminal window to stop the server."
echo "======================================================================"

# Automatically open default browser on macOS
if command -v open >/dev/null 2>&1; then
    open "http://localhost:8000" 2>/dev/null || true
fi

# Keep script running
wait "$SERVER_PID"
