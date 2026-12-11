"""
SURAKSHA-SONIC — Database Models
Persistent storage for acoustic events, alerts, sensor channels, and audit trails.
"""
from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, Text, create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

Base = declarative_base()

class AcousticEvent(Base):
    __tablename__ = "acoustic_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_id = Column(String(32), unique=True, index=True, nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow, index=True)
    sound_category = Column(String(64), nullable=False)
    confidence = Column(Float, nullable=False)
    source_channel = Column(String(64), nullable=False)
    processing_mode = Column(String(32), default="DEMONSTRATION") # DEMONSTRATION | HARDWARE
    verification_status = Column(String(32), default="UNVERIFIED") # UNVERIFIED | VERIFIED | REJECTED
    is_alert = Column(Boolean, default=False)
    severity = Column(String(32), default="INFORMATION") # INFORMATION | WARNING | CRITICAL
    
    # Acoustic metadata
    duration_ms = Column(Float, default=1000.0)
    peak_dbfs = Column(Float, default=-24.0)
    dominant_frequency_hz = Column(Float, default=440.0)
    spectral_centroid = Column(Float, default=1200.0)
    features_json = Column(Text, nullable=True)
    audio_path = Column(String(256), nullable=True)
    
    # TDOA Localization (if calculated)
    azimuth_deg = Column(Float, nullable=True)
    distance_m = Column(Float, nullable=True)
    localization_status = Column(String(32), default="UNAVAILABLE") # CALCULATED | SIMULATED | UNAVAILABLE
    
    # Operator notes
    operator_notes = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow)

class Alert(Base):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    alert_id = Column(String(32), unique=True, index=True, nullable=False)
    event_id = Column(String(32), index=True, nullable=False)
    category = Column(String(64), nullable=False)
    severity = Column(String(32), nullable=False) # INFORMATION | WARNING | CRITICAL
    source_channel = Column(String(64), nullable=False)
    confidence = Column(Float, nullable=False)
    operating_mode = Column(String(32), default="DEMONSTRATION")
    status = Column(String(32), default="NEW") # NEW | ACKNOWLEDGED | REVIEWED | RESOLVED
    is_human_confirmed = Column(Boolean, default=False)
    operator_notes = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class MicrophoneChannel(Base):
    __tablename__ = "microphone_channels"

    channel_id = Column(String(16), primary_key=True) # MIC-01 .. MIC-06
    name = Column(String(64), nullable=False)
    status = Column(String(32), default="ONLINE") # ONLINE | OFFLINE | DEGRADED | SIMULATED
    source_type = Column(String(32), default="SIMULATED") # SIMULATED | HARDWARE
    signal_level_dbfs = Column(Float, default=-48.0)
    audio_activity = Column(String(32), default="SILENT") # SILENT | ACTIVE | OVERLOAD
    snr_db = Column(Float, default=32.0)
    x_pos = Column(Float, default=0.0) # meters in array coordinates
    y_pos = Column(Float, default=0.0)
    z_pos = Column(Float, default=0.0)
    is_enabled = Column(Boolean, default=True)
    hardware_pin = Column(String(16), nullable=True)
    last_updated = Column(DateTime, default=datetime.utcnow)

class SystemAuditLog(Base):
    __tablename__ = "system_audit_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime, default=datetime.utcnow, index=True)
    category = Column(String(32), nullable=False) # STARTUP | SENSOR | EVENT | ALERT | OPERATOR | SYSTEM
    message = Column(String(256), nullable=False)
    details = Column(Text, nullable=True)

class WebhookDeliveryLog(Base):
    __tablename__ = "webhook_delivery_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime, default=datetime.utcnow, index=True)
    event_id = Column(String(32), nullable=True)
    webhook_url = Column(String(256), nullable=False)
    status_code = Column(Integer, nullable=True)
    success = Column(Boolean, default=False)
    payload_summary = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)
