"""
SURAKSHA-SONIC — Configuration Module
AI-Powered Acoustic Surveillance & Intelligent Border Monitoring Platform
Project Owner: Suyog Pawar
"""
import os
from pydantic import BaseModel
from typing import List, Dict, Any

def _build_database_uri(default_db_path: str) -> str:
    env_url = os.getenv("DATABASE_URL", "").strip()
    if env_url:
        # Render / Heroku PostgreSQL URLs sometimes use postgres://
        if env_url.startswith("postgres://"):
            return env_url.replace("postgres://", "postgresql://", 1)
        return env_url
    return f"sqlite:///{default_db_path}"

def _parse_cors_origins() -> List[str]:
    origins: List[str] = []
    raw = os.getenv("CORS_ORIGINS", "").strip()
    if raw:
        origins.extend([o.strip().rstrip("/") for o in raw.split(",") if o.strip()])
    render_url = os.getenv("RENDER_EXTERNAL_URL", "").strip().rstrip("/")
    if render_url and render_url not in origins:
        origins.append(render_url)
    return origins or ["*"]

_BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../"))
_REPO_DATA_DIR = os.path.join(_BASE_DIR, "data")
_DATA_DIR = os.getenv("DATA_DIR", _REPO_DATA_DIR)
_DB_PATH = os.getenv("DB_PATH", os.path.join(_DATA_DIR, "suraksha_sonic.db"))

class Settings(BaseModel):
    PROJECT_NAME: str = "SURAKSHA-SONIC"
    TAGLINE: str = "Hearing Danger, Securing Borders"
    VERSION: str = "1.0.0"
    PROJECT_OWNER: str = "Suyog Pawar"
    
    # Environment & Modes
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    DEFAULT_OPERATING_MODE: str = os.getenv("OPERATING_MODE", "DEMONSTRATION") # DEMONSTRATION | HARDWARE
    PORT: int = int(os.getenv("PORT", "8000"))
    CORS_ORIGINS: List[str] = _parse_cors_origins()
    
    # Paths & Database
    BASE_DIR: str = _BASE_DIR
    REPO_DATA_DIR: str = _REPO_DATA_DIR
    DATA_DIR: str = _DATA_DIR
    SAMPLE_AUDIO_DIR: str = os.getenv("SAMPLE_AUDIO_DIR", os.path.join(_REPO_DATA_DIR, "sample_audio"))
    REPORTS_DIR: str = os.getenv("REPORTS_DIR", os.path.join(_BASE_DIR, "reports"))
    UPLOAD_DIR: str = os.getenv("UPLOAD_DIR", os.path.join(_DATA_DIR, "uploads"))
    DB_PATH: str = _DB_PATH
    SQLALCHEMY_DATABASE_URI: str = _build_database_uri(_DB_PATH)
    
    # Audio & Acoustic Physics
    DEFAULT_SAMPLE_RATE: int = 16000 # 16 kHz optimal for speech/acoustic events
    AUDIO_CHANNELS: int = 6
    SPEED_OF_SOUND: float = 343.2 # m/s at 20°C standard atmosphere
    MIC_IDS: List[str] = ["MIC-01", "MIC-02", "MIC-03", "MIC-04", "MIC-05", "MIC-06"]
    
    # AI Classification Thresholds
    CONFIDENCE_THRESHOLD: float = 0.60
    CRITICAL_THREAT_THRESHOLD: float = 0.75
    SUPPORTED_SOUND_CATEGORIES: List[str] = [
        "Gunshot-like acoustic events",
        "Vehicle sounds",
        "Footsteps",
        "Human speech",
        "Machinery",
        "Natural environmental sounds",
        "Unknown or unclassified audio"
    ]
    
    # Hardware Integration
    DEFAULT_SERIAL_PORT: str = os.getenv("DEFAULT_SERIAL_PORT", "/dev/cu.usbmodem14101") # Default Arduino Uno port
    SERIAL_BAUD_RATE: int = int(os.getenv("SERIAL_BAUD_RATE", "115200"))
    
    # Automation & n8n
    N8N_WEBHOOK_URL: str = os.getenv("N8N_WEBHOOK_URL", "")
    N8N_ENABLED: bool = os.getenv("N8N_ENABLED", "false").lower() == "true"
    WEBHOOK_TIMEOUT_SECONDS: float = 5.0

settings = Settings()

# Ensure directories exist
os.makedirs(settings.DATA_DIR, exist_ok=True)
os.makedirs(settings.REPORTS_DIR, exist_ok=True)
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
