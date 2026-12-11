# SURAKSHA-SONIC — API & WebSocket Reference

**Base URL:** `http://localhost:8000`  
**WebSocket URL:** `ws://localhost:8000/ws/live`  
**Version:** 1.0.0  

---

## 1. System Health & Overview

### `GET /api/health`
Returns system subsystem status.
- **Response `200 OK`**:
```json
{
  "status": "HEALTHY",
  "project": "SURAKSHA-SONIC",
  "tagline": "Hearing Danger, Securing Borders",
  "project_owner": "Suyog Pawar",
  "version": "1.0.0",
  "operating_mode": "DEMONSTRATION",
  "backend": "HEALTHY",
  "audio_processing": "READY",
  "ai_inference": "LOADED",
  "database": "CONNECTED",
  "hardware": "DISCONNECTED",
  "active_microphones": 6,
  "total_events": 24,
  "active_alerts": 2,
  "uptime_seconds": 182.4
}
```

### `GET /api/overview`
Returns command-centre KPI metrics, 6 microphone statuses, recent detections, and audit logs.

---

## 2. Microphone Sensor Network

### `GET /api/microphones`
Returns list of all 6 configured acoustic channels (`MIC-01` to `MIC-06`).

### `POST /api/microphones/{channel_id}/action?action={start|stop|reset|test|refresh}`
Dispatches control commands to a specific acoustic sensor channel.

---

## 3. AI Sound Intelligence

### `POST /api/ai/upload`
Uploads a WAV audio recording for acoustic feature extraction and classification.
- **Form Data:**
  - `file`: WAV binary file
  - `channel`: Channel ID (e.g., `MIC-01`)
- **Response `200 OK`**:
```json
{
  "success": true,
  "filename": "sample_gunshot.wav",
  "event_id": "EVT-2026-0005",
  "alert_id": "ALT-2026-0002",
  "duration_seconds": 2.0,
  "sample_rate": 16000,
  "classification": {
    "predicted_category": "Gunshot-like acoustic events",
    "confidence": 0.94,
    "processing_duration_ms": 11.8,
    "model_name": "Demonstration Acoustic Classifier v1.0",
    "is_threat_alert": true
  },
  "features": {
    "spectral_centroid": 2420.5,
    "dominant_frequency_hz": 1280.0,
    "spectral_rolloff": 3800.0,
    "zero_crossing_rate": 0.092,
    "crest_factor": 8.6,
    "peak_dbfs": -3.8,
    "mfcc_coefficients": [-12.1, 3.8, -1.5, 2.9, ...]
  }
}
```

---

## 4. TDOA Sound Localization

### `POST /api/tdoa/pair-analysis`
Computes cross-correlation, time delay $\Delta t$, path difference $\Delta d$, and bearing angle between two microphones.
- **Request Body**:
```json
{
  "mic_a": "MIC-01",
  "mic_b": "MIC-02",
  "synthetic_azimuth": 45.0,
  "noise_level": 0.04
}
```

---

## 5. Demonstration Simulation Controls

### `POST /api/simulation/control?action={start|pause|resume|stop|reset}`
Controls the demonstration simulation engine.

### `POST /api/simulation/scenario/{scenario_id}`
Triggers one of the 6 predefined demonstration scenarios:
- `SCENARIO_A`: Vehicle-like acoustic event
- `SCENARIO_B`: Footstep-like acoustic event
- `SCENARIO_C`: Environmental noise swell
- `SCENARIO_D`: Machinery-like acoustic event
- `SCENARIO_E`: Multiple overlapping acoustic events (Gunshot + Engine)
- `SCENARIO_F`: Microphone channel disconnected

---

## 6. Alerts & Incidents

### `GET /api/alerts?severity={CRITICAL|WARNING|INFORMATION}&status={NEW|ACKNOWLEDGED|REVIEWED}`
Fetches filtered list of alerts.

### `PUT /api/alerts/{alert_id}`
Updates human verification status, lifecycle state, or operator tactical notes.

---

## 7. Event History & Export

### `GET /api/events?page=1&limit=20&category={category}&search={term}`
Returns paginated event history.

### `GET /api/events/export/csv`
Streams downloadable CSV report containing all recorded acoustic events.

---

## 8. WebSocket Live Feed (`/ws/live`)
Broadcasts real-time events, telemetry, and alerts:
- `MIC_TELEMETRY`: Continuous signal levels (dBFS) and activity across all 6 channels.
- `NEW_EVENT`: Emitted whenever an acoustic event is logged.
- `NEW_ALERT`: Emitted when an incident is triggered.
