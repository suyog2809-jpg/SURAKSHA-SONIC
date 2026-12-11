#!/usr/bin/env bash
# ==============================================================================
# SURAKSHA-SONIC — Shutdown Utility for macOS
# ==============================================================================

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

echo "[*] Searching for active SURAKSHA-SONIC processes on port 8000..."
PIDS=$(lsof -ti :8000 2>/dev/null || true)

if [ -n "$PIDS" ]; then
    echo "[*] Terminating processes: $PIDS"
    kill -9 $PIDS 2>/dev/null || true
    echo "[✓] SURAKSHA-SONIC has been stopped."
else
    echo "[i] No active server was running on port 8000."
fi
