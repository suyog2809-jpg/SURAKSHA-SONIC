"""
SURAKSHA-SONIC — Database Engine & Initialization
Handles SQLite session lifecycle and populates initial 6-microphone channel topology.
"""
from datetime import datetime
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session
from app.core.config import settings
from app.database.models import Base, MicrophoneChannel, SystemAuditLog, AcousticEvent, Alert

_is_sqlite = settings.SQLALCHEMY_DATABASE_URI.startswith("sqlite")
_engine_kwargs = (
    {"connect_args": {"check_same_thread": False, "timeout": 15}}
    if _is_sqlite
    else {"pool_pre_ping": True}
)

engine = create_engine(
    settings.SQLALCHEMY_DATABASE_URI,
    **_engine_kwargs,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def init_db():
    """Initializes database tables and default 6-channel microphone grid."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # Check if microphones already initialized
        existing_mics = db.query(MicrophoneChannel).count()
        if existing_mics == 0:
            # 6-microphone array configuration
            # Default geometry: 6 microphones in an optimized perimeter surveillance geometry (meters)
            mic_topology = [
                {"id": "MIC-01", "name": "Forward Sector Alpha (CMA-454PF-W)", "x": -50.0, "y": 20.0, "pin": "A0"},
                {"id": "MIC-02", "name": "Perimeter Gate North (CMA-454PF-W)", "x": -20.0, "y": 45.0, "pin": "A1"},
                {"id": "MIC-03", "name": "Central Observation Array (CMA-454PF-W)", "x": 0.0, "y": 50.0, "pin": "A2"},
                {"id": "MIC-04", "name": "Perimeter Gate East (CMA-454PF-W)", "x": 25.0, "y": 40.0, "pin": "A3"},
                {"id": "MIC-05", "name": "Tactical Sector Bravo (CMA-454PF-W)", "x": 50.0, "y": 15.0, "pin": "A4"},
                {"id": "MIC-06", "name": "Base Command Reference (CMA-454PF-W)", "x": 0.0, "y": 0.0, "pin": "A5"},
            ]
            for m in mic_topology:
                channel = MicrophoneChannel(
                    channel_id=m["id"],
                    name=m["name"],
                    status="SIMULATED",
                    source_type="SIMULATED",
                    signal_level_dbfs=-52.0,
                    audio_activity="SILENT",
                    snr_db=34.5,
                    x_pos=m["x"],
                    y_pos=m["y"],
                    z_pos=1.5,
                    is_enabled=True,
                    hardware_pin=m["pin"],
                    last_updated=datetime.utcnow()
                )
                db.add(channel)

            startup_log = SystemAuditLog(
                category="STARTUP",
                message="SURAKSHA-SONIC core initialized in DEMONSTRATION MODE. 6 acoustic channels online.",
                details="Topology: 6 x CMA-454PF-W microphone coordinates initialized in local surveillance grid."
            )
            db.add(startup_log)
            db.commit()
    except Exception as e:
        db.rollback()
        print(f"Error initializing database: {e}")
    finally:
        db.close()
