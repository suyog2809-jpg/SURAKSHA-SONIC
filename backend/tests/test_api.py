"""
SURAKSHA-SONIC — Test Suite for FastAPI REST Endpoints & Simulation
"""
import os
import sys
import pytest

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../"))
BACKEND_DIR = os.path.join(BASE_DIR, "backend")
BACKEND_ENV = os.path.join(BASE_DIR, "backend_env")
if BACKEND_ENV not in sys.path:
    sys.path.insert(0, BACKEND_ENV)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient
from app.main import app
from app.database.db import init_db
from app.core.config import settings

init_db()
client = TestClient(app)

def test_health_endpoint():
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["project"] == "SURAKSHA-SONIC"
    assert data["backend"] == "HEALTHY"
    assert data["active_microphones"] == 6

def test_overview_endpoint():
    res = client.get("/api/overview")
    assert res.status_code == 200
    data = res.json()
    assert "kpi" in data
    assert len(data["microphones"]) == 6

def test_list_microphones():
    res = client.get("/api/microphones")
    assert res.status_code == 200
    mics = res.json()
    assert len(mics) == 6
    assert mics[0]["channel_id"] == "MIC-01"

def test_trigger_scenario_a():
    res = client.post("/api/simulation/scenario/SCENARIO_A")
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["scenario"]["category"] == "Vehicle sounds"

def test_system_config_requires_verified_hardware_for_hardware_mode():
    res = client.post(
        "/api/system/config",
        json={"operating_mode": "HARDWARE", "confidence_threshold": 0.65}
    )
    assert res.status_code == 409

def test_demonstration_mode_configuration():
    res = client.post(
        "/api/system/config",
        json={"operating_mode": "DEMONSTRATION", "confidence_threshold": 0.65}
    )
    assert res.status_code == 200
    data = res.json()
    assert data["operating_mode"] == "DEMONSTRATION"
    assert data["confidence_threshold"] == 0.65

def test_sample_audio_is_served_only_from_sample_directory(tmp_path, monkeypatch):
    sample_dir = tmp_path / "sample_audio"
    sample_dir.mkdir()
    sample_path = sample_dir / "sample_gunshot.wav"
    sample_path.write_bytes(b"RIFF-test-wav")
    monkeypatch.setattr(settings, "DATA_DIR", str(tmp_path))

    response = client.get("/api/ai/samples/sample_gunshot.wav")
    assert response.status_code == 200
    assert response.content == b"RIFF-test-wav"
    assert client.get("/api/ai/samples/not-a-sample.wav").status_code == 404

def test_hardware_status_excludes_stepper_subsystem():
    res = client.get("/api/hardware/status")
    assert res.status_code == 200
    data = res.json()
    assert "serial_connection" in data
    assert "audio_acquisition" in data
    assert "lcd_display" in data
    assert "stepper_subsystem" not in data

def test_cloud_deployment_config_helpers(monkeypatch):
    from app.core.config import _build_database_uri, _parse_cors_origins

    monkeypatch.setenv("DATABASE_URL", "postgres://user:pass@host:5432/dbname")
    assert _build_database_uri("/tmp/fallback.db") == "postgresql://user:pass@host:5432/dbname"

    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert _build_database_uri("/var/data/suraksha_sonic.db") == "sqlite:////var/data/suraksha_sonic.db"

    monkeypatch.setenv("CORS_ORIGINS", "https://custom.example.com/")
    monkeypatch.setenv("RENDER_EXTERNAL_URL", "https://suraksha-sonic.onrender.com/")
    origins = _parse_cors_origins()
    assert "https://custom.example.com" in origins
    assert "https://suraksha-sonic.onrender.com" in origins

def test_unknown_api_route_returns_404():
    response = client.get("/api/not-a-route")
    assert response.status_code == 404
