#!/usr/bin/env bash
# ==============================================================================
# SURAKSHA-SONIC — One-Command Startup Script
# AI-Powered Acoustic Surveillance & Intelligent Border Monitoring Platform
# Project Owner: Suyog Pawar
# ==============================================================================

set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"
cd "$DIR"

echo "======================================================================"
echo "          SURAKSHA-SONIC: Hearing Danger, Securing Borders"
echo "                      Developed by Suyog Pawar"
echo "======================================================================"

# Check Python environment
if [ -d "$DIR/backend_env" ]; then
    export PYTHONPATH="$DIR/backend_env:$DIR/backend:$PYTHONPATH"
    PYTHON_EXEC="python3"
elif [ -d "$DIR/venv" ]; then
    source "$DIR/venv/bin/activate"
    PYTHON_EXEC="python3"
else
    PYTHON_EXEC="python3"
fi

# Ensure data directories exist
mkdir -p "$DIR/data/sample_audio" "$DIR/data/uploads" "$DIR/reports"

# Generate sample WAVs if not present
if [ ! -f "$DIR/data/sample_audio/sample_gunshot.wav" ]; then
    echo "[*] Generating calibrated test acoustic WAV files..."
    PYTHONPATH="$DIR/backend_env:$DIR/backend" $PYTHON_EXEC "$DIR/scripts/generate_sample_wavs.py"
fi

echo "[*] Starting SURAKSHA-SONIC Command Server on http://localhost:8000 ..."
echo "[*] Demonstration Mode is ACTIVE. All 6 acoustic channels online."
echo "======================================================================"

# Launch FastAPI server
exec $PYTHON_EXEC -m uvicorn app.main:app --app-dir "$DIR/backend" --host 0.0.0.0 --port 8000 --reload
