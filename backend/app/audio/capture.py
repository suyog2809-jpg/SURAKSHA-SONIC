"""
SURAKSHA-SONIC — Real Audio Input Interface & Live Capture Module
Detects available host audio interfaces via PortAudio (sounddevice) and routes
real microphone PCM audio through the preprocessing, feature extraction, AI
classification, risk assessment, and event/alert pipeline.
"""
import asyncio
import math
import time
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional

import numpy as np

from app.ai.classifier import ai_manager
from app.audio.features import feature_extractor
from app.audio.processor import audio_processor
from app.core.config import settings
from app.database.db import SessionLocal
from app.database.models import AcousticEvent, Alert, MicrophoneChannel, SystemAuditLog


def process_audio_through_ai_pipeline(
    signal: np.ndarray,
    sample_rate: int,
    channel_id: str,
    processing_mode: str = "REAL_AUDIO_INPUT",
    source_label: str = "REAL AUDIO INPUT",
    audio_path: Optional[str] = None,
    persist: bool = True,
) -> Dict[str, Any]:
    """
    Executes the full SURAKSHA-SONIC acoustic pipeline:
    Audio Input -> Preprocessing -> Feature Extraction -> AI Sound Classification
    -> Confidence Calculation -> Risk Assessment -> Event Logging & Alert Generation.
    """
    if signal is None or len(signal) == 0:
        raise ValueError("Empty audio buffer supplied to AI processing pipeline.")

    clean_signal = np.asarray(signal, dtype=np.float32)
    clean_signal = np.nan_to_num(clean_signal, nan=0.0, posinf=1.0, neginf=-1.0)
    clean_signal = np.clip(clean_signal, -1.0, 1.0)

    if sample_rate != settings.DEFAULT_SAMPLE_RATE and sample_rate > 0:
        duration = len(clean_signal) / float(sample_rate)
        target_len = max(1, int(duration * settings.DEFAULT_SAMPLE_RATE))
        orig_idx = np.linspace(0, len(clean_signal) - 1, len(clean_signal))
        target_idx = np.linspace(0, len(clean_signal) - 1, target_len)
        clean_signal = np.interp(target_idx, orig_idx, clean_signal).astype(np.float32)
        sample_rate = settings.DEFAULT_SAMPLE_RATE

    duration = round(len(clean_signal) / float(sample_rate), 3)
    preprocessed = audio_processor.preprocess_signal(clean_signal)
    features = feature_extractor.extract_features(clean_signal)
    classification = ai_manager.classify_audio(preprocessed, features)

    risk = classification.get("risk_assessment", {})
    severity = risk.get("severity", "INFORMATION")
    is_threat = bool(classification.get("is_threat_alert", False))

    evt_id = None
    alert_id = None

    if persist:
        db = SessionLocal()
        try:
            evt_count = db.query(AcousticEvent).count() + 1
            evt_id = f"EVT-{datetime.utcnow().year}-{evt_count:04d}-{int(time.time() * 10) % 1000:03d}"

            event = AcousticEvent(
                event_id=evt_id,
                timestamp=datetime.utcnow(),
                sound_category=classification["predicted_category"],
                confidence=classification["confidence"],
                source_channel=channel_id,
                processing_mode=processing_mode,
                verification_status="UNVERIFIED",
                is_alert=is_threat,
                severity=severity,
                duration_ms=round(duration * 1000.0, 1),
                peak_dbfs=features["peak_dbfs"],
                dominant_frequency_hz=features["dominant_frequency_hz"],
                spectral_centroid=features["spectral_centroid"],
                localization_status="UNAVAILABLE",
                audio_path=audio_path or source_label,
                operator_notes=(
                    f"[{source_label}] Risk: {risk.get('risk_level', 'LOW')} | "
                    f"{classification['model_name']}"
                ),
            )
            db.add(event)

            mic = db.query(MicrophoneChannel).filter(MicrophoneChannel.channel_id == channel_id).first()
            if mic:
                mic.signal_level_dbfs = features["peak_dbfs"]
                mic.audio_activity = "ACTIVE" if features["peak_dbfs"] > -40.0 else "SILENT"
                mic.last_updated = datetime.utcnow()

            if is_threat:
                alt_count = db.query(Alert).count() + 1
                alert_id = f"ALT-{datetime.utcnow().year}-{alt_count:04d}-{int(time.time() * 10) % 1000:03d}"
                db.add(
                    Alert(
                        alert_id=alert_id,
                        event_id=evt_id,
                        category=classification["predicted_category"],
                        severity=severity,
                        source_channel=channel_id,
                        confidence=classification["confidence"],
                        operating_mode=processing_mode,
                        status="NEW",
                        is_human_confirmed=False,
                        operator_notes=f"[{source_label}] {risk.get('rationale', 'Awaiting verification.')}",
                    )
                )

            db.add(
                SystemAuditLog(
                    category="EVENT",
                    message=f"{source_label}: {classification['display_category']} on {channel_id}",
                    details=f"Confidence {classification['confidence']:.2f}, Risk {risk.get('risk_level', 'LOW')}, Peak {features['peak_dbfs']} dBFS",
                )
            )
            db.commit()
        finally:
            db.close()

    step = max(1, len(clean_signal) // 200)
    downsampled_waveform = [round(float(s), 4) for s in clean_signal[::step]]

    return {
        "success": True,
        "data_source": source_label,
        "processing_mode": processing_mode,
        "channel_id": channel_id,
        "event_id": evt_id,
        "alert_id": alert_id,
        "duration_seconds": duration,
        "sample_rate": sample_rate,
        "classification": classification,
        "features": features,
        "waveform_preview": downsampled_waveform,
    }


class RealAudioCaptureManager:
    """Detects audio input interfaces and captures live microphone audio via sounddevice."""

    def __init__(self):
        self.is_monitoring: bool = False
        self.selected_device_index: Optional[int] = None
        self.selected_channel_id: str = "MIC-01"
        self.last_error: Optional[str] = None
        self.last_capture_at: Optional[str] = None
        self.last_peak_dbfs: Optional[float] = None
        self.last_waveform_preview: List[float] = []
        self._monitor_task: Optional[asyncio.Task] = None
        self._broadcast_fn: Optional[Callable] = None
        self.auto_classify_threshold_dbfs: float = -34.0
        self._last_auto_event_ts: float = 0.0

    def set_broadcast_callback(self, fn: Callable):
        self._broadcast_fn = fn

    def _import_sounddevice(self):
        try:
            import sounddevice as sd
            return sd, None
        except Exception as exc:
            return None, f"sounddevice unavailable: {exc}"

    def list_input_devices(self) -> Dict[str, Any]:
        sd, err = self._import_sounddevice()
        if sd is None:
            return {
                "available": False,
                "devices": [],
                "default_device_index": None,
                "error": err,
            }

        try:
            host_apis = sd.query_hostapis()
            all_devices = sd.query_devices()
            default_in = None
            try:
                default_pair = sd.default.device
                if isinstance(default_pair, (list, tuple)) and len(default_pair) >= 1:
                    default_in = int(default_pair[0]) if default_pair[0] is not None and default_pair[0] >= 0 else None
            except Exception:
                default_in = None

            input_devices: List[Dict[str, Any]] = []
            for idx, dev in enumerate(all_devices):
                max_in = int(dev.get("max_input_channels", 0))
                if max_in <= 0:
                    continue
                host_idx = int(dev.get("hostapi", 0))
                host_name = host_apis[host_idx]["name"] if 0 <= host_idx < len(host_apis) else "System Audio"
                input_devices.append({
                    "device_index": idx,
                    "name": dev.get("name", f"Input Device {idx}"),
                    "max_input_channels": max_in,
                    "default_samplerate": int(dev.get("default_samplerate", 16000)),
                    "host_api": host_name,
                    "is_default": idx == default_in,
                    "supports_6ch_hardware": max_in >= 6,
                })

            return {
                "available": len(input_devices) > 0,
                "devices": input_devices,
                "default_device_index": default_in,
                "error": None if input_devices else "No audio input devices detected on host.",
            }
        except Exception as exc:
            self.last_error = str(exc)
            return {
                "available": False,
                "devices": [],
                "default_device_index": None,
                "error": f"Audio device query failed: {exc}",
            }

    def get_status(self) -> Dict[str, Any]:
        dev_info = self.list_input_devices()
        devices = dev_info["devices"]
        active_device = None
        if devices:
            if self.selected_device_index is not None:
                active_device = next((d for d in devices if d["device_index"] == self.selected_device_index), None)
            if active_device is None:
                active_device = next((d for d in devices if d["is_default"]), devices[0])

        return {
            "audio_backend": "PortAudio (sounddevice)" if dev_info["available"] or dev_info["error"] is None else "Unavailable",
            "input_detected": dev_info["available"],
            "devices": devices,
            "active_device": active_device,
            "mapped_channel_id": self.selected_channel_id,
            "is_live_monitoring": self.is_monitoring,
            "last_capture_at": self.last_capture_at,
            "last_peak_dbfs": self.last_peak_dbfs,
            "last_error": self.last_error or dev_info.get("error"),
            "multichannel_capability": (
                "Synchronized 6-Channel Hardware Ready"
                if active_device and active_device.get("supports_6ch_hardware")
                else f"Single/Dual-Channel Interface ({active_device['max_input_channels']} ch) -> Mapped to {self.selected_channel_id} only"
                if active_device
                else "No physical audio input interface detected"
            ),
        }

    def capture_clip_sync(
        self,
        device_index: Optional[int] = None,
        duration_seconds: float = 1.5,
        sample_rate: int = 16000,
    ) -> Dict[str, Any]:
        sd, err = self._import_sounddevice()
        if sd is None:
            raise RuntimeError(err)

        dev_info = self.list_input_devices()
        devices = dev_info["devices"]
        if not devices:
            raise RuntimeError(dev_info.get("error") or "No physical audio input device detected.")

        target_idx = device_index if device_index is not None else self.selected_device_index
        target_dev = next((d for d in devices if d["device_index"] == target_idx), None)
        if target_dev is None:
            target_dev = next((d for d in devices if d["is_default"]), devices[0])
            target_idx = target_dev["device_index"]

        duration_clamped = max(0.3, min(5.0, float(duration_seconds)))
        use_sr = int(sample_rate)

        try:
            sd.check_input_settings(device=target_idx, channels=1, samplerate=use_sr)
        except Exception:
            use_sr = int(target_dev.get("default_samplerate", 48000))

        num_frames = int(duration_clamped * use_sr)
        recording = sd.rec(num_frames, samplerate=use_sr, channels=1, dtype="float32", device=target_idx)
        sd.wait()

        mono = recording.reshape(-1).astype(np.float32)
        if not np.all(np.isfinite(mono)):
            mono = np.nan_to_num(mono, nan=0.0, posinf=1.0, neginf=-1.0)

        peak = float(np.max(np.abs(mono))) if len(mono) > 0 else 0.0
        peak_dbfs = round(max(-96.0, float(20.0 * np.log10(peak + 1e-9))), 2)
        self.last_capture_at = datetime.utcnow().isoformat()
        self.last_peak_dbfs = peak_dbfs
        self.last_error = None
        step = max(1, len(mono) // 120)
        self.last_waveform_preview = [round(float(x), 4) for x in mono[::step]]

        return {
            "signal": mono,
            "sample_rate": use_sr,
            "duration_seconds": round(len(mono) / float(use_sr), 3),
            "device_index": target_idx,
            "device_name": target_dev["name"],
            "peak_dbfs": peak_dbfs,
        }

    def capture_and_classify(
        self,
        device_index: Optional[int] = None,
        channel_id: str = "MIC-01",
        duration_seconds: float = 1.5,
        persist: bool = True,
    ) -> Dict[str, Any]:
        captured = self.capture_clip_sync(device_index=device_index, duration_seconds=duration_seconds)
        result = process_audio_through_ai_pipeline(
            signal=captured["signal"],
            sample_rate=captured["sample_rate"],
            channel_id=channel_id,
            processing_mode="REAL_AUDIO_INPUT",
            source_label="REAL AUDIO INPUT",
            audio_path=f"LIVE_MIC:{captured['device_name']}",
            persist=persist,
        )
        result["device_name"] = captured["device_name"]
        result["device_index"] = captured["device_index"]
        return result

    async def start_monitoring(self, device_index: Optional[int] = None, channel_id: str = "MIC-01") -> Dict[str, Any]:
        if channel_id not in settings.MIC_IDS:
            raise ValueError(f"Invalid channel ID: {channel_id}")

        dev_info = self.list_input_devices()
        if not dev_info["available"]:
            self.is_monitoring = False
            raise RuntimeError(dev_info.get("error") or "No audio input device available.")

        if device_index is not None:
            self.selected_device_index = device_index
        self.selected_channel_id = channel_id
        self.is_monitoring = True
        self.last_error = None

        if self._monitor_task is None or self._monitor_task.done():
            self._monitor_task = asyncio.create_task(self._monitor_loop())

        return {
            "success": True,
            "is_live_monitoring": True,
            "mapped_channel_id": self.selected_channel_id,
            "status": "REAL_AUDIO_STREAMING",
        }

    def stop_monitoring(self) -> Dict[str, Any]:
        self.is_monitoring = False
        db = SessionLocal()
        try:
            mic = db.query(MicrophoneChannel).filter(
                MicrophoneChannel.channel_id == self.selected_channel_id
            ).first()
            if mic and mic.source_type == "REAL_AUDIO_INPUT":
                mic.source_type = "SIMULATED"
                mic.status = "SIMULATED"
                mic.audio_activity = "SILENT"
                mic.last_updated = datetime.utcnow()
                db.commit()
        finally:
            db.close()

        return {
            "success": True,
            "is_live_monitoring": False,
            "mapped_channel_id": self.selected_channel_id,
            "status": "STOPPED",
        }

    async def _monitor_loop(self):
        while self.is_monitoring:
            try:
                captured = await asyncio.to_thread(
                    self.capture_clip_sync,
                    self.selected_device_index,
                    0.6,
                    16000,
                )
                peak_dbfs = captured["peak_dbfs"]
                is_active = peak_dbfs > -42.0

                db = SessionLocal()
                try:
                    mic = db.query(MicrophoneChannel).filter(
                        MicrophoneChannel.channel_id == self.selected_channel_id
                    ).first()
                    if mic:
                        mic.source_type = "REAL_AUDIO_INPUT"
                        mic.status = "ONLINE"
                        mic.signal_level_dbfs = peak_dbfs
                        mic.audio_activity = "ACTIVE" if is_active else "SILENT"
                        mic.last_updated = datetime.utcnow()
                        db.commit()
                finally:
                    db.close()

                if self._broadcast_fn:
                    await self._broadcast_fn({
                        "type": "MIC_TELEMETRY",
                        "timestamp": datetime.utcnow().isoformat(),
                        "data_source": "REAL AUDIO INPUT",
                        "microphones": [{
                            "channel_id": self.selected_channel_id,
                            "status": "ONLINE",
                            "source_type": "REAL_AUDIO_INPUT",
                            "data_source": "REAL AUDIO INPUT",
                            "signal_level_dbfs": peak_dbfs,
                            "audio_activity": "ACTIVE" if is_active else "SILENT",
                            "waveform_preview": self.last_waveform_preview,
                        }],
                    })

                now = time.time()
                if peak_dbfs > self.auto_classify_threshold_dbfs and (now - self._last_auto_event_ts) > 6.0:
                    self._last_auto_event_ts = now
                    res = await asyncio.to_thread(
                        process_audio_through_ai_pipeline,
                        captured["signal"],
                        captured["sample_rate"],
                        self.selected_channel_id,
                        "REAL_AUDIO_INPUT",
                        "REAL AUDIO INPUT",
                        f"LIVE_MIC:{captured['device_name']}",
                        True,
                    )
                    if self._broadcast_fn and res.get("event_id"):
                        cls = res["classification"]
                        await self._broadcast_fn({
                            "type": "NEW_EVENT",
                            "event_id": res["event_id"],
                            "category": cls["predicted_category"],
                            "confidence": cls["confidence"],
                            "source_channel": self.selected_channel_id,
                            "severity": cls["risk_assessment"]["severity"],
                            "processing_mode": "REAL_AUDIO_INPUT",
                            "data_source": "REAL AUDIO INPUT",
                        })
                        if res.get("alert_id"):
                            await self._broadcast_fn({
                                "type": "NEW_ALERT",
                                "alert_id": res["alert_id"],
                                "category": cls["predicted_category"],
                                "severity": cls["risk_assessment"]["severity"],
                                "source_channel": self.selected_channel_id,
                            })

                await asyncio.sleep(0.25)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                self.last_error = f"Audio input disconnected/error: {exc}"
                self.is_monitoring = False
                db = SessionLocal()
                try:
                    mic = db.query(MicrophoneChannel).filter(
                        MicrophoneChannel.channel_id == self.selected_channel_id
                    ).first()
                    if mic:
                        mic.status = "OFFLINE"
                        mic.audio_activity = "SILENT"
                        mic.last_updated = datetime.utcnow()
                    db.add(
                        SystemAuditLog(
                            category="SENSOR",
                            message=f"Real audio input error on {self.selected_channel_id}",
                            details=str(exc),
                        )
                    )
                    db.commit()
                finally:
                    db.close()

                if self._broadcast_fn:
                    await self._broadcast_fn({
                        "type": "HARDWARE_STATUS_UPDATE",
                        "audio_monitoring": False,
                        "error": self.last_error,
                    })
                break


audio_capture_manager = RealAudioCaptureManager()
