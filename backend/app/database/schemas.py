"""
SURAKSHA-SONIC — Pydantic Schemas for API Serialization & Validation
"""
from datetime import datetime
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field

# Microphone Schemas
class MicrophoneStatusSchema(BaseModel):
    channel_id: str
    name: str
    status: str
    source_type: str
    signal_level_dbfs: float
    audio_activity: str
    snr_db: float
    x_pos: float
    y_pos: float
    z_pos: float
    is_enabled: bool
    hardware_pin: Optional[str]
    last_updated: datetime

    class Config:
        from_attributes = True

# Acoustic Event Schemas
class AcousticEventCreate(BaseModel):
    sound_category: str
    confidence: float
    source_channel: str
    processing_mode: str = "DEMONSTRATION"
    peak_dbfs: float = -20.0
    dominant_frequency_hz: float = 400.0
    spectral_centroid: float = 1200.0
    operator_notes: Optional[str] = ""
    azimuth_deg: Optional[float] = None
    distance_m: Optional[float] = None
    localization_status: Optional[str] = "UNAVAILABLE"

class AcousticEventSchema(BaseModel):
    id: int
    event_id: str
    timestamp: datetime
    sound_category: str
    confidence: float
    source_channel: str
    processing_mode: str
    verification_status: str
    is_alert: bool
    severity: str
    duration_ms: float
    peak_dbfs: float
    dominant_frequency_hz: float
    spectral_centroid: float
    features_json: Optional[str]
    audio_path: Optional[str]
    azimuth_deg: Optional[float]
    distance_m: Optional[float]
    localization_status: str
    operator_notes: Optional[str]

    class Config:
        from_attributes = True

# Alert Schemas
class AlertSchema(BaseModel):
    id: int
    alert_id: str
    event_id: str
    category: str
    severity: str
    source_channel: str
    confidence: float
    operating_mode: str
    status: str
    is_human_confirmed: bool
    operator_notes: Optional[str]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class AlertUpdate(BaseModel):
    status: Optional[str] = None
    is_human_confirmed: Optional[bool] = None
    operator_notes: Optional[str] = None

# Audit Log Schema
class AuditLogSchema(BaseModel):
    id: int
    timestamp: datetime
    category: str
    message: str
    details: Optional[str]

    class Config:
        from_attributes = True

# Dashboard Overview KPI
class DashboardKPISchema(BaseModel):
    total_microphones: int = 6
    active_microphones: int
    events_detected: int
    alerts_generated: int
    system_uptime_seconds: float
    processing_status: str
    operating_mode: str
    backend_status: str = "HEALTHY"
    audio_processing_status: str = "READY"
    ai_inference_status: str = "LOADED"
    database_status: str = "CONNECTED"
    hardware_status: str = "DISCONNECTED"

# Hardware Configuration & Telemetry
class HardwareConfigSchema(BaseModel):
    serial_port: str = "/dev/cu.usbmodem14101"
    baud_rate: int = 115200
    audio_device_index: int = 0
    sample_rate: int = 16000
    lcd_message: str = "SURAKSHA-SONIC"

class SystemConfigSchema(BaseModel):
    operating_mode: str = Field(..., pattern="^(DEMONSTRATION|HARDWARE)$")
    confidence_threshold: float = Field(..., ge=0.4, le=0.9)

# TDOA Request/Response
class TDOAPairAnalysisRequest(BaseModel):
    mic_a: str = "MIC-01"
    mic_b: str = "MIC-02"
    synthetic_azimuth: Optional[float] = 45.0 # For synthetic demo mode
    noise_level: Optional[float] = 0.05

class TDOAPairAnalysisResponse(BaseModel):
    mic_a: str
    mic_b: str
    mic_a_coords: Dict[str, float]
    mic_b_coords: Dict[str, float]
    distance_between_mics_m: float
    speed_of_sound_ms: float
    time_delay_delta_t_ms: float
    path_length_delta_d_m: float
    estimated_bearing_deg: Optional[float]
    cross_correlation_peak: float
    localization_status: str # CALCULATED | SIMULATED | UNAVAILABLE
    explanation: str
    correlation_lags: List[float]
    correlation_values: List[float]
    mic_a_waveform: List[float]
    mic_b_waveform: List[float]

# Webhook Config
class WebhookConfigSchema(BaseModel):
    url: str
    enabled: bool = False
    categories: List[str] = []
    severities: List[str] = ["WARNING", "CRITICAL"]

class WebhookTestResponse(BaseModel):
    success: bool
    status_code: Optional[int]
    message: str
