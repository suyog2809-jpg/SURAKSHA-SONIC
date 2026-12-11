# SURAKSHA-SONIC — Cloud Deployment Guide (Render & Docker)

## Architecture for Cloud Hosting
SURAKSHA-SONIC serves its FastAPI REST API (`/api/*`), WebSocket stream (`/ws/live`), and SPA Dashboard (`/`, `/static/*`) from a single unified Python service, so the public HTTPS origin automatically supports both REST calls and secure `wss://` WebSocket telemetry with zero cross-origin split configuration.

## Option A: Deploy via Render Blueprint (`render.yaml`) — Recommended
1. Initialize Git and push this project to GitHub or GitLab:
   ```bash
   git init
   git add .
   git commit -m "Prepare SURAKSHA-SONIC for Render deployment"
   git remote add origin <your-github-repo-url>
   git push -u origin main
   ```
2. In the [Render Dashboard](https://dashboard.render.com), click **New + -> Blueprint**.
3. Connect your repository; Render automatically detects `render.yaml`, provisions:
   - Web Service: `suraksha-sonic` (Python 3.11.9, `/api/health` health check, bound to `0.0.0.0:$PORT`)
   - Managed PostgreSQL database: `suraksha-sonic-db` (`DATABASE_URL` injected automatically so Event History, Alerts, and Microphone Channels persist across redeploys).
4. Once live, open your public URL (for example `https://<your-service-name>.onrender.com`).

## Option B: Manual Render Web Service Configuration
If configuring manually in Render without `render.yaml`:
- **Environment / Runtime:** `Python 3` (or `Docker` using the bundled `Dockerfile`)
- **Build Command (Python runtime):**
  ```bash
  pip install -r requirements.txt && python scripts/generate_sample_wavs.py
  ```
- **Start Command:**
  ```bash
  python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port $PORT
  ```
- **Health Check Path:** `/api/health`
- **Environment Variables:**
  - `ENVIRONMENT=production`
  - `OPERATING_MODE=DEMONSTRATION`
  - `PYTHON_VERSION=3.11.9`
  - `DATABASE_URL=<your-render-postgres-url>` *(or mount a Persistent Disk at `/var/data` and set `DATA_DIR=/var/data` for SQLite persistence)*

## Database Persistence Notes
- Render's default container filesystem is **ephemeral** (wiped on redeploy/restart).
- Never rely on ephemeral local SQLite in production. Either:
  1. Connect `DATABASE_URL` to **Render PostgreSQL** (`render.yaml` sets this automatically), OR
  2. Attach a **Render Persistent Disk** mounted at `/var/data` and set `DATA_DIR=/var/data` (`SAMPLE_AUDIO_DIR` automatically falls back to the repository's `./data/sample_audio`).

## AI Model & Audio Capture in Cloud Hosting
- **AI Classifier:** Runs the lightweight NumPy/SciPy `DemonstrationAcousticClassifier` (no multi-gigabyte model downloads required). Note: no proprietary trained ML/DL weights are bundled; this status is honestly displayed in **AI Sound Intelligence**.
- **Microphone Audio in Cloud:** Cloud containers have no attached physical USB microphone or Arduino UNO. When opened over HTTPS (`https://<your-app>.onrender.com`), **AI Sound Intelligence -> Capture Real Audio (1.5s)** automatically falls back to your **browser's microphone (`getUserMedia`)**, encoding 16-bit PCM WAV directly to `/api/ai/upload` as `REAL AUDIO INPUT`.
- **Serial Arduino Hardware:** Reported honestly as `DISCONNECTED` in cloud hosting unless run locally with physical USB hardware connected.
