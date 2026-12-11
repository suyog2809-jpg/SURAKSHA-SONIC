"""
SURAKSHA-SONIC — Hardware & Software Integration Test Suite
Tests serial port detection, packet validation, disconnection handling, recovery,
audio input detection, audio preprocessing, AI inference, risk assessment, and event logging.
"""
import os
import sys
import numpy as np

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../"))
BACKEND_DIR = os.path.join(BASE_DIR, "backend")
BACKEND_ENV = os.path.join(BASE_DIR, "backend_env")
if BACKEND_ENV not in sys.path:
    sys.path.insert(0, BACKEND_ENV)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient
from app.main import app
from app.hardware.manager import hardware_manager
from app.audio.capture import audio_capture_manager, process_audio_through_ai_pipeline
from app.audio.generator import signal_generator
from app.database.db import SessionLocal
from app.database.models import AcousticEvent, Alert

client = TestClient(app)


def test_serial_port_detection_endpoint():
    res = client.get("/api/hardware/serial/ports")
    assert res.status_code == 200
    data = res.json()
    assert "pyserial_installed" in data
    assert data["pyserial_installed"] is True
    assert isinstance(data["ports"], list)
    assert isinstance(data["arduino_candidates"], list)


def test_serial_packet_validation_accepts_and_rejects_correctly():
    before_err = hardware_manager.validation_errors

    # Reject malformed/corrupted payloads
    bad1 = client.post("/api/hardware/serial/test-packet", data={"raw_line": "INVALID GARBAGE"})
    assert bad1.status_code == 200
    assert bad1.json()["accepted"] is False

    bad2 = client.post("/api/hardware/serial/test-packet", data={"raw_line": "CH=MIC-99,ADC=500"})
    assert bad2.json()["accepted"] is False

    bad3 = client.post("/api/hardware/serial/test-packet", data={"raw_line": "CH=MIC-01,ADC=2048"})
    assert bad3.json()["accepted"] is False

    assert hardware_manager.validation_errors >= before_err + 3

    # Accept valid key-value packet (labelled SOFTWARE TEST DATA)
    good = client.post(
        "/api/hardware/serial/test-packet",
        data={"raw_line": "CH=MIC-02,DBFS=-28.4,ADC=640", "data_source": "SOFTWARE TEST DATA"},
    )
    assert good.status_code == 200
    payload = good.json()
    assert payload["accepted"] is True
    assert payload["packet"]["channel_id"] == "MIC-02"
    assert payload["packet"]["signal_dbfs"] == -28.4
    assert payload["data_source"] == "SOFTWARE TEST DATA"


def test_serial_disconnection_and_recovery_lifecycle(monkeypatch):
    # Ensure missing port reports disconnected cleanly
    missing = client.post("/api/hardware/serial/test", data={"port": "/dev/cu.usbmodem-nonexistent", "baud_rate": "115200"})
    assert missing.status_code == 200
    assert missing.json()["connected"] is False

    # Simulate physical Arduino serial connect -> unexpected unplug -> reconnection recovery
    class FakeSerial:
        def __init__(self, port, baud, timeout=1.5, write_timeout=1.5):
            self.port = port
            self.baud = baud
            self.in_waiting = 0
            self.closed = False

        def reset_input_buffer(self):
            pass

        def write(self, data):
            if self.closed:
                raise OSError("Port closed")

        def flush(self):
            pass

        def readline(self):
            return b"PONG\n"

        def close(self):
            self.closed = True

    import serial
    monkeypatch.setattr(serial, "Serial", FakeSerial)
    monkeypatch.setattr(os.path, "exists", lambda p: p == "/dev/cu.usbmodem999")
    monkeypatch.setattr(
        hardware_manager,
        "list_serial_ports",
        lambda: {
            "pyserial_installed": True,
            "ports": [{"port": "/dev/cu.usbmodem999", "port_type": "USB_SERIAL", "is_arduino_candidate": True}],
            "arduino_candidates": [{"port": "/dev/cu.usbmodem999"}],
            "arduino_detected": True,
        },
    )

    conn_res = hardware_manager.test_connection("/dev/cu.usbmodem999", 115200)
    assert conn_res["connected"] is True
    assert hardware_manager.is_serial_connected is True

    # Simulate physical unplug / disconnect detection
    hardware_manager._handle_serial_disconnect("Physical device /dev/cu.usbmodem999 removed.")
    assert hardware_manager.is_serial_connected is False
    assert "removed" in (hardware_manager.disconnect_reason or "")

    # Simulate reconnection recovery
    reconn_res = hardware_manager.test_connection("/dev/cu.usbmodem999", 115200)
    assert reconn_res["connected"] is True
    assert hardware_manager.is_serial_connected is True

    # Clean up disconnect so HardwareManager returns to honest disconnected posture
    disc = client.post("/api/hardware/serial/disconnect")
    assert disc.status_code == 200
    assert hardware_manager.is_serial_connected is False


def test_audio_device_detection_endpoint():
    res = client.get("/api/hardware/audio/devices")
    assert res.status_code == 200
    data = res.json()
    assert "input_detected" in data
    assert "devices" in data
    assert "multichannel_capability" in data


def test_real_audio_pipeline_preprocessing_classification_risk_and_logging():
    sig = signal_generator.generate_signal("Vehicle sounds", duration=0.8)
    result = process_audio_through_ai_pipeline(
        signal=sig,
        sample_rate=16000,
        channel_id="MIC-01",
        processing_mode="REAL_AUDIO_INPUT",
        source_label="REAL AUDIO INPUT",
        audio_path="test_mic_capture.wav",
        persist=True,
    )
    assert result["success"] is True
    assert result["data_source"] == "REAL AUDIO INPUT"
    cls = result["classification"]
    assert cls["display_category"] == "Vehicle Sound"
    assert "risk_assessment" in cls
    assert cls["risk_assessment"]["severity"] == "WARNING"
    assert "pipeline_stages" in cls

    db = SessionLocal()
    try:
        evt = db.query(AcousticEvent).filter(AcousticEvent.event_id == result["event_id"]).first()
        assert evt is not None
        assert evt.processing_mode == "REAL_AUDIO_INPUT"
        # Clean up synthetic test DB row
        if result.get("alert_id"):
            db.query(Alert).filter(Alert.alert_id == result["alert_id"]).delete()
        db.delete(evt)
        db.commit()
    finally:
        db.close()
