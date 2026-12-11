"""
SURAKSHA-SONIC — Demonstration Simulation Engine
Orchestrates realistic acoustic sensor activity, automated event generation,
alert triggering, and real-time WebSocket state streaming.
"""
import asyncio
import random
import time
from datetime import datetime
from typing import Dict, Any, List, Optional
from app.core.config import settings
from app.database.db import SessionLocal
from app.database.models import MicrophoneChannel, AcousticEvent, Alert, SystemAuditLog
from app.simulation.scenarios import DEMONSTRATION_SCENARIOS

class DemonstrationEngine:
    def __init__(self):
        self.is_running: bool = True
        self.is_paused: bool = False
        self.simulation_speed: float = 1.0
        self.last_event_time: float = time.time()
        self.uptime_start: float = time.time()
        self.event_counter: int = 1
        self.alert_counter: int = 1
        self._task: Optional[asyncio.Task] = None
        self.active_broadcast_fn = None

    def set_broadcast_callback(self, fn):
        self.active_broadcast_fn = fn

    async def broadcast(self, message: Dict[str, Any]):
        if self.active_broadcast_fn:
            try:
                await self.active_broadcast_fn(message)
            except Exception as e:
                pass

    def start(self):
        self.is_running = True
        self.is_paused = False

    def pause(self):
        self.is_paused = True

    def resume(self):
        self.is_paused = False

    def stop(self):
        self.is_running = False

    def reset(self):
        """Clears events and alerts from DB and resets simulation state."""
        db = SessionLocal()
        try:
            db.query(Alert).delete()
            db.query(AcousticEvent).delete()
            # Reset all microphones to default simulated state
            mics = db.query(MicrophoneChannel).all()
            for m in mics:
                m.status = "SIMULATED"
                m.source_type = "SIMULATED"
                m.signal_level_dbfs = -52.0
                m.audio_activity = "SILENT"
                m.snr_db = 34.0
                m.is_enabled = True
                m.last_updated = datetime.utcnow()
            
            reset_log = SystemAuditLog(
                category="OPERATOR",
                message="Demonstration database records and sensor channels reset by operator.",
                details="Cleared all events and alerts. Microphones restored to baseline surveillance posture."
            )
            db.add(reset_log)
            db.commit()
            self.event_counter = 1
            self.alert_counter = 1
            self.last_event_time = time.time()
        finally:
            db.close()

    async def trigger_scenario(self, scenario_id: str) -> Dict[str, Any]:
        """Manually fires a specific predefined demonstration scenario."""
        if scenario_id not in DEMONSTRATION_SCENARIOS:
            raise ValueError(f"Unknown scenario ID: {scenario_id}")

        sc = DEMONSTRATION_SCENARIOS[scenario_id]
        db = SessionLocal()
        try:
            # Handle Scenario F: Sensor Disconnect
            if scenario_id == "SCENARIO_F":
                target_mic = db.query(MicrophoneChannel).filter(MicrophoneChannel.channel_id == "MIC-04").first()
                if target_mic:
                    target_mic.status = "OFFLINE"
                    target_mic.signal_level_dbfs = -96.0
                    target_mic.audio_activity = "SILENT"
                    target_mic.snr_db = 0.0
                    target_mic.last_updated = datetime.utcnow()

                alt_count = db.query(Alert).count() + 1
                alert_id = f"ALT-{datetime.utcnow().year}-{alt_count:04d}-{int(time.time()*10)%1000:03d}"
                sensor_alert = Alert(
                    alert_id=alert_id,
                    event_id="EVT-SENSOR-DISC",
                    category="Sensor Diagnostic Alert",
                    severity="WARNING",
                    source_channel="MIC-04",
                    confidence=1.0,
                    operating_mode="DEMONSTRATION",
                    status="NEW",
                    is_human_confirmed=False,
                    operator_notes="Sensor MIC-04 telemetry connection dropped.",
                    created_at=datetime.utcnow()
                )
                db.add(sensor_alert)
                audit = SystemAuditLog(
                    category="SENSOR",
                    message="MIC-04 telemetry disconnect simulated.",
                    details="Status changed to OFFLINE. Signal level dropped to -96 dBFS."
                )
                db.add(audit)
                db.commit()
                
                await self.broadcast({
                    "type": "SENSOR_UPDATE",
                    "channel_id": "MIC-04",
                    "status": "OFFLINE",
                    "signal_level_dbfs": -96.0
                })
                await self.broadcast({
                    "type": "NEW_ALERT",
                    "alert_id": alert_id,
                    "category": "Sensor Diagnostic Alert",
                    "severity": "WARNING",
                    "source_channel": "MIC-04"
                })
                return {"success": True, "scenario": sc, "alert_id": alert_id}

            # Standard Acoustic Scenarios
            # Unique Event ID using database count and timestamp suffix
            evt_count = db.query(AcousticEvent).count() + 1
            evt_id = f"EVT-{datetime.utcnow().year}-{evt_count:04d}-{int(time.time()*10)%1000:03d}"

            event = AcousticEvent(
                event_id=evt_id,
                timestamp=datetime.utcnow(),
                sound_category=sc["category"],
                confidence=sc["confidence"],
                source_channel=", ".join(sc["active_channels"]) if sc["active_channels"] else sc["primary_channel"],
                processing_mode="DEMONSTRATION",
                verification_status="UNVERIFIED",
                is_alert=sc["is_alert"],
                severity=sc["severity"],
                peak_dbfs=sc["peak_dbfs"],
                dominant_frequency_hz=sc["dominant_freq_hz"],
                spectral_centroid=sc["spectral_centroid"],
                azimuth_deg=sc.get("azimuth_deg"),
                distance_m=sc.get("distance_m"),
                localization_status=sc.get("localization_status", "SIMULATED"),
                operator_notes=sc["operator_notes"]
            )
            db.add(event)

            # Update primary microphone activity
            for mic in db.query(MicrophoneChannel).all():
                if mic.channel_id in sc.get("active_channels", []):
                    mic.signal_level_dbfs = sc["peak_dbfs"]
                    mic.audio_activity = "ACTIVE"
                    mic.last_updated = datetime.utcnow()
                else:
                    mic.audio_activity = "SILENT"

            # Create Alert if warranted
            alert_obj = None
            if sc["is_alert"]:
                alt_count = db.query(Alert).count() + 1
                alt_id = f"ALT-{datetime.utcnow().year}-{alt_count:04d}-{int(time.time()*10)%1000:03d}"
                alert_obj = Alert(
                    alert_id=alt_id,
                    event_id=evt_id,
                    category=sc["category"],
                    severity=sc["severity"],
                    source_channel=sc["primary_channel"],
                    confidence=sc["confidence"],
                    operating_mode="DEMONSTRATION",
                    status="NEW",
                    is_human_confirmed=False,
                    operator_notes=f"Demonstration triggered: {sc['name']}"
                )
                db.add(alert_obj)

            audit = SystemAuditLog(
                category="EVENT",
                message=f"Scenario {scenario_id} triggered: {sc['name']}",
                details=f"Category: {sc['category']}, Confidence: {sc['confidence']:.2f}, Channel: {sc['primary_channel']}"
            )
            db.add(audit)
            db.commit()

            # Broadcast via WebSocket
            await self.broadcast({
                "type": "NEW_EVENT",
                "event_id": evt_id,
                "category": sc["category"],
                "confidence": sc["confidence"],
                "source_channel": sc["primary_channel"],
                "severity": sc["severity"],
                "is_alert": sc["is_alert"],
                "azimuth_deg": sc.get("azimuth_deg"),
                "distance_m": sc.get("distance_m"),
                "localization_status": sc.get("localization_status", "SIMULATED")
            })
            if alert_obj:
                await self.broadcast({
                    "type": "NEW_ALERT",
                    "alert_id": alert_obj.alert_id,
                    "category": alert_obj.category,
                    "severity": alert_obj.severity,
                    "source_channel": alert_obj.source_channel
                })

            return {"success": True, "event_id": evt_id, "scenario": sc}
        finally:
            db.close()

    async def run_loop(self):
        """Continuous simulation task running in background."""
        while True:
            try:
                if self.is_running and not self.is_paused:
                    db = SessionLocal()
                    try:
                        # 1. Update ONLY SIMULATED microphone background ambient flutter
                        # Never overwrite live REAL_AUDIO_INPUT or LIVE_HARDWARE_DATA channels
                        mics = db.query(MicrophoneChannel).all()
                        mic_updates = []
                        for m in mics:
                            if m.status != "OFFLINE" and m.source_type == "SIMULATED":
                                # Ambient noise fluctuates between -55 dBFS and -45 dBFS
                                flutter = random.uniform(-2.5, 2.5)
                                new_level = round(max(-70.0, min(-30.0, m.signal_level_dbfs + flutter)), 1)
                                # Keep silent unless an event is active
                                if new_level < -35.0:
                                    m.audio_activity = "SILENT"
                                m.signal_level_dbfs = new_level
                                m.last_updated = datetime.utcnow()
                                mic_updates.append({
                                    "channel_id": m.channel_id,
                                    "status": m.status,
                                    "source_type": m.source_type,
                                    "data_source": "SIMULATED DATA",
                                    "signal_level_dbfs": m.signal_level_dbfs,
                                    "audio_activity": m.audio_activity
                                })
                        db.commit()

                        # Broadcast mic telemetry only if there are simulated channels
                        if mic_updates:
                            await self.broadcast({
                                "type": "MIC_TELEMETRY",
                                "timestamp": datetime.utcnow().isoformat(),
                                "data_source": "SIMULATED DATA",
                                "microphones": mic_updates
                            })

                        # 2. Automated intermittent demonstration event generation (every ~18-35 seconds)
                        now = time.time()
                        if now - self.last_event_time > random.uniform(18.0, 32.0):
                            self.last_event_time = now
                            # Pick a random scenario among A, B, C, D
                            candidate_keys = ["SCENARIO_A", "SCENARIO_B", "SCENARIO_C", "SCENARIO_D"]
                            picked = random.choice(candidate_keys)
                            await self.trigger_scenario(picked)

                    finally:
                        db.close()

                await asyncio.sleep(1.8)
            except asyncio.CancelledError:
                break
            except Exception as e:
                await asyncio.sleep(2.0)

demonstration_engine = DemonstrationEngine()
