"""
SURAKSHA-SONIC — Main Application Entrypoint
AI-Powered Acoustic Surveillance & Intelligent Border Monitoring Platform
Project Owner: Suyog Pawar
"""
import os
import sys
import asyncio
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

# Ensure backend and backend_env are in sys.path
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../"))
BACKEND_ENV = os.path.join(BASE_DIR, "backend_env")
if BACKEND_ENV not in sys.path:
    sys.path.insert(0, BACKEND_ENV)

from app.core.config import settings
from app.database.db import init_db
from app.api.routes import router as api_router
from app.api.websocket import ws_manager
from app.simulation.engine import demonstration_engine
from app.hardware.manager import hardware_manager
from app.audio.capture import audio_capture_manager

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="AI-Powered Acoustic Surveillance & Intelligent Border Monitoring Platform. Developed by Suyog Pawar.",
    version=settings.VERSION
)

# CORS Middleware
_allow_all_origins = settings.CORS_ORIGINS == ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=not _allow_all_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Router
app.include_router(api_router, prefix="/api")

# WebSocket Endpoint
@app.websocket("/ws/live")
async def websocket_endpoint(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
            # Handle client commands if sent
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)

# Background Tasks & Lifecycle Events
@app.on_event("startup")
async def on_startup():
    init_db()
    # Connect broadcast to websocket manager across simulation, hardware serial & real audio capture
    demonstration_engine.set_broadcast_callback(ws_manager.broadcast)
    hardware_manager.set_broadcast_callback(ws_manager.broadcast)
    audio_capture_manager.set_broadcast_callback(ws_manager.broadcast)
    # Start continuous demonstration simulation loop & serial hardware monitor in background
    asyncio.create_task(demonstration_engine.run_loop())
    asyncio.create_task(hardware_manager.monitor_serial_loop())

# Static Files & Frontend SPA Serving
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend", "public")
if os.path.exists(FRONTEND_DIR):
    app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        # Don't intercept /api or /ws
        if full_path.startswith("api") or full_path.startswith("ws"):
            raise HTTPException(status_code=404, detail="Not found")
        file_path = os.path.join(FRONTEND_DIR, full_path)
        if os.path.isfile(file_path):
            return FileResponse(file_path)
        # Fallback to index.html for SPA routing
        index_file = os.path.join(FRONTEND_DIR, "index.html")
        if os.path.exists(index_file):
            return FileResponse(index_file)
        return {"project": settings.PROJECT_NAME, "status": "Running"}

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", str(settings.PORT)))
    is_dev = settings.ENVIRONMENT != "production"
    uvicorn.run("app.main:app", host="0.0.0.0", port=port, reload=is_dev)
