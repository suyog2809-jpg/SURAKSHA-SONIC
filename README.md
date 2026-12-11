# SURAKSHA-SONIC
## AI-Powered Acoustic Surveillance & Intelligent Border Monitoring Platform

**Tagline:** Hearing Danger, Securing Borders  
**Category:** Artificial Intelligence | Acoustic Intelligence | Sound Classification | Sensor Monitoring | TDOA  
**Project Owner & Developer:** Suyog Pawar  
**Version:** 1.0.0 (Production Release)  

---

## 1. Project Introduction

**SURAKSHA-SONIC** is an intelligent, defense-grade acoustic surveillance and command-centre platform designed for border security, forward operational outposts, and critical perimeter monitoring.

Unlike conventional optical or infrared cameras—which are rendered ineffective by dense foliage, fog, smoke, total darkness, dust storms, or lack of direct line-of-sight—acoustic surveillance listens to sound propagation through the atmosphere. SURAKSHA-SONIC continuously captures, pre-processes, and classifies acoustic signatures, calculates sound source direction via **Time Difference of Arrival (TDOA)** mathematics, and surfaces actionable intelligence through an interactive military-grade command-centre dashboard.

The application operates in two transparent modes:
1. **DEMONSTRATION MODE:** Provides an immediately runnable, mathematically rigorous acoustic physics simulation with 6 predefined operational scenarios. All simulated data is clearly labeled.
2. **HARDWARE MODE:** Exposes an architecture for physical multi-channel audio acquisition cards, 6 &times; CMA-454PF-W microphone arrays, an Arduino UNO auxiliary serial controller, and an LCD I2C display.

---

## 2. Problem Statement

Border security forces face critical surveillance gaps in complex operational environments:
- **Blind Zones:** Dense jungle, undulating terrain, mountain valleys, and desert terrain obscure thermal and visual cameras.
- **Adverse Weather:** Rain, heavy fog, sandstorms, and smoke degrade optical and radar systems.
- **Stealth Infiltration:** Foot patrols and slow-moving vehicles deliberately exploit blind spots in camera coverage.
- **Sensor Overload & Latency:** Raw sensor feeds without automated AI classification force operators to manually review hours of non-threatening environmental noise.

---

## 3. Proposed Solution

SURAKSHA-SONIC addresses these challenges by deploying an **acoustic intelligence perimeter grid**:
- **Continuous 6-Channel Listening:** Omnidirectional acoustic monitoring spanning 360 degrees.
- **Physical Feature Extraction:** Real-time computation of Zero-Crossing Rates (ZCR), Spectral Centroids, Spectral Rolloff, Crest Factors, and 13 Mel-Frequency Cepstral Coefficients (MFCCs).
- **AI Sound Classification:** Identifies gunshots, vehicles, footsteps, human speech, industrial machinery, and natural environmental swells.
- **TDOA Sound Localization:** Exploits the finite speed of sound ($c = 343.2\text{ m/s}$) to measure microsecond arrival-time delays ($\Delta t$) and determine the sound source's bearing angle.
- **Human-in-the-Loop Incident Verification:** Clear demarcation between AI-flagged alerts and operator-confirmed tactical incidents.
- **Automated Response Dispatch:** Optional n8n webhook automation integration for instant alert forwarding.

---

## 4. System Architecture

```
                          SURAKSHA-SONIC TOPOLOGY
                          
       [MIC-01]  [MIC-02]  [MIC-03]  [MIC-04]  [MIC-05]  [MIC-06]
          |         |         |         |         |         |
          \=========+=========+====+====+=========+=========/
                                   |
                  +----------------v-----------------+
                  | Multi-Channel Audio Acquisition   |
                  | Interface (16 kHz, 24-bit PCM)   |
                  +----------------+-----------------+
                                   |
                  +----------------v-----------------+
                  |   Acoustic Signal Preprocessing  |
                  |   - DC Removal                   |
                  |   - Pre-Emphasis Filter          |
                  |   - Temporal & Spectral Features |
                  |   - 13 Mel Filterbank (MFCC)     |
                  +----------------+-----------------+
                                   |
         +-------------------------+-------------------------+
         |                                                   |
+--------v-----------------------+         +-----------------v------------------+
| Modular AI Sound Classifier     |         | TDOA GCC-PHAT Localization Engine  |
| - Physics Signature Matcher    |         | - Delta_t = t2 - t1                |
| - Confidence & Unknown Filter  |         | - Delta_d = c * Delta_t            |
+--------+-----------------------+         +-----------------+------------------+
         |                                                   |
         \=========================+=========================/
                                   |
                  +----------------v-----------------+
                  | FastAPI REST API & WebSockets    |
                  | SQLite Persistence & n8n Bridge  |
                  +----------------+-----------------+
                                   |
                  +----------------v-----------------+
                  | Defense Command Centre Dashboard |
                  | (11 Functional Operational Pages)|
                  +----------------------------------+
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full engineering specifications and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Render cloud deployment instructions.

---

## 5. Technology Stack

- **Backend:** Python 3.9+, FastAPI, Uvicorn, WebSockets.
- **Signal Processing & AI/ML:** NumPy, SciPy (FFT, signal filtering, GCC-PHAT), Pydantic.
- **Database:** SQLite 3 with SQLAlchemy ORM (zero-config, ACID-compliant local persistence).
- **Frontend Command Centre:** Single-Page Application (SPA) architecture with Tailwind CSS, Lucide SVG iconography, HTML5 Canvas oscilloscopes and tactical maps, and reactive WebSockets.
- **Hardware Bridge:** PySerial (Arduino UNO ATmega328P auxiliary bridge).
- **Automation:** n8n-compatible JSON webhook dispatcher with retry logic.
- **Testing:** Pytest, HTTPX TestClient.

---

## 6. Hardware Components & Engineering Separation

| Component | Part / Spec | Role in SURAKSHA-SONIC |
|---|---|---|
| **6 &times; Microphones** | CMA-454PF-W Electret Condenser | High-sensitivity omnidirectional acoustic transducers (-44 dB, 20Hz-20kHz). |
| **Audio Acquisition** | Dedicated Multi-Channel USB Interface | Synchronous 6-channel analog-to-digital conversion at 16 kHz / 24-bit. |
| **Arduino UNO** | ATmega328P (16 MHz, 2KB RAM) | **Serial Auxiliary Controller only**: Hardware status telemetry & LCD I2C text updates. |
| **Character Display** | LCD 16x2 / 20x4 (I2C 0x27) | Real-time auxiliary status display. |

> [!IMPORTANT]
> **Engineering Reality Notice:** An Arduino UNO cannot perform 6-channel 48kHz audio processing or run AI neural networks. High-speed multi-channel audio acquisition is handled by a dedicated audio interface, while the Arduino operates strictly as an auxiliary telemetry and display controller.

---

## 7. Software Navigation Pages (11 Complete Modules)

1. **Overview Dashboard:** 6 KPI cards (Total Mics, Active Mics, Events Detected, Alerts Generated, System Uptime, Processing Status), subsystem health indicators, 6-channel mini meters, recent acoustic events, and audit timeline.
2. **Live Monitoring:** Real-time 6-channel acoustic oscilloscopes on HTML5 Canvas, dBFS signal meters, and activity states.
3. **Microphone Network:** Dedicated cards for MIC-01 through MIC-06 with channel coordinates, signal levels, SNR, and interactive controls (`Start`, `Stop`, `Reset`, `Test Pulse`, `Refresh`).
4. **AI Sound Intelligence:** WAV audio file uploader, interactive waveform preview, signal feature extraction (Centroid, Rolloff, ZCR, Crest, MFCCs), modular classifier predictions, and model status disclosures.
5. **TDOA Analysis:** Mathematical formulation of Time Difference of Arrival, microphone-pair selector, GCC-PHAT cross-correlation curve visualizer, waveform phase alignment, and bearing angle calculation.
6. **GIS Monitoring:** Interactive tactical border map labeled **DEMONSTRATION ENVIRONMENT** with 6 sensor nodes, perimeter fence line, sound origin triangulation rings, and node inspector.
7. **Alert Centre:** Prioritized alert management (Information, Warning, Critical), human-confirmation toggles, and operator tactical notes.
8. **Event History:** Persistent SQLite table with pagination, category/severity filtering, text search, and downloadable CSV export.
9. **Analytics & Reports:** Category distribution, channel activity comparison, confidence histogram, and printable/downloadable executive audit report.
10. **LOC Hardware Model (Digital Twin):** Realistic digital twin of the physical miniature Line of Control (LOC) plywood diorama prototype. Features an interactive split-screen layout with the Indian border sector, Indian National Flag (Tiranga), military bunker, patrol vehicle, central LOC razor-wire fence, mountainous Himalayan background, 6 interactive microphone markers (`MIC-01` to `MIC-06`) positioned along the Indian perimeter, animated signal transmission lines, live sensor inspector, and visually distinct electronics subsystem cards (Arduino UNO, LCD I2C character display, and 6 &times; CMA-454PF-W microphone array).
11. **System Settings:** Operational mode toggle, AI confidence thresholds, n8n webhook configuration & connectivity ping test, database reset, and project credits.

---

## 8. Installation & Setup

### Prerequisites
- Python 3.9 or higher
- Modern web browser (Chrome, Safari, Firefox, Edge)

### One-Command Quick Start
Simply run the startup script:

```bash
./scripts/run_local.sh
```

The script will:
1. Verify the Python virtual environment and dependencies.
2. Generate calibrated sample WAV audio files in `data/sample_audio/` if not present.
3. Launch the FastAPI backend on `http://localhost:8000`.
4. Serve the complete defense command-centre application.

---

## 9. Manual Setup Instructions

If you prefer to set up manually:

```bash
# 1. Clone repository
git cd SURAKSHA-SONIC

# 2. Install dependencies
pip install -r requirements.txt

# 3. Generate sample WAV test files
python scripts/generate_sample_wavs.py

# 4. Start command-centre server
python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload
```

Open your browser to: **`http://localhost:8000`**

---

## 10. How to Use Demonstration Mode

Demonstration Mode is enabled by default and requires zero physical hardware:

1. **Predefined Demonstration Scenarios:** Use the top ribbon buttons to fire calibrated scenarios:
   - **Scenario A (Vehicle):** Diesel engine harmonics on MIC-01 & MIC-02.
   - **Scenario B (Footsteps):** Infiltration footsteps on gravel near MIC-02.
   - **Scenario C (Environment):** Ambient wind gust swell across all 6 mics.
   - **Scenario D (Machinery):** 50 Hz power hum and motor whine near MIC-05.
   - **Scenario E (Threat Overlap):** Supersonic gunshot impulse + vehicle diesel rumble.
   - **Scenario F (Sensor Fault):** MIC-04 telemetry disconnect (simulates channel drop to OFFLINE).
2. **Simulation Controls:** Click `Pause`, `Resume`, or `Reset Data` to manage background simulation.

---

## 11. Audio Upload & Analysis Guide

1. Navigate to **4. AI Sound Intelligence**.
2. Either drag-and-drop any standard 16-bit PCM `.wav` file, or click any of the 6 pre-calibrated sample buttons:
   - `Gunshot Acoustic` (`sample_gunshot.wav`)
   - `Vehicle Patrol` (`sample_vehicle_patrol.wav`)
   - `Perimeter Footsteps` (`sample_footsteps.wav`)
   - `Human Speech` (`sample_human_speech.wav`)
   - `Machinery Hum` (`sample_machinery_hum.wav`)
   - `Wind / Ambience` (`sample_environmental_wind.wav`)
3. The platform processes the audio, visualizes the waveform, extracts 13 MFCCs and spectral features, runs the classifier, and saves the detection to SQLite.
   The six sample buttons upload their actual WAV fixtures through the same analysis pipeline as user-selected recordings.

---

## 12. TDOA Sound Localization Guide

1. Navigate to **5. TDOA Analysis**.
2. Select **Microphone A** and **Microphone B** from the dropdowns.
3. Specify a test sound source azimuth (e.g., $45^\circ$).
4. Click **Compute TDOA Cross-Correlation**.
5. The platform calculates:
   - Baseline distance $D$ between sensors.
   - Microsecond delay $\Delta t$ via GCC-PHAT peak.
   - Path length difference $\Delta d = c \times \Delta t$.
   - Directional bearing angle $\theta$.
   - Real-time cross-correlation curve and phase-shifted waveforms.

---

## 13. Automated Tests & Quality Assurance

Run the automated test suite with Pytest:

```bash
PYTHONPATH="./backend_env:./backend" pytest backend/tests/ -v
```

All 7 core test suites cover:
- Signal feature extraction (Spectral Centroid, Rolloff, ZCR, Crest Factor, 13 MFCCs).
- AI classification across all sound categories.
- TDOA GCC-PHAT cross-correlation and acoustic physics limits.
- REST API health, overview, microphone, and demonstration scenario endpoints.

---

## 14. Project Governance & Credits

- **Project Name:** SURAKSHA-SONIC  
- **Tagline:** Hearing Danger, Securing Borders  
- **Lead Developer & Software Architect:** Suyog Pawar  
- **License:** Proprietary Academic & Research Demonstration License  
