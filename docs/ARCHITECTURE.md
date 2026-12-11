# SURAKSHA-SONIC — System Architecture & Engineering Specification

**Platform Name:** SURAKSHA-SONIC  
**Tagline:** Hearing Danger, Securing Borders  
**Lead Architect & Developer:** Suyog Pawar  
**System Version:** 1.0.0  

---

## 1. System Overview

SURAKSHA-SONIC is an enterprise-grade acoustic surveillance and sound intelligence command-centre platform designed for border security, defense perimeters, and critical infrastructure monitoring. The platform processes multi-channel acoustic signals, extracts temporal and spectral physical features, classifies sound signatures through an AI inference pipeline, estimates sound source direction via Time Difference of Arrival (TDOA) physics, and provides a real-time defense command-centre dashboard.

```
                              SURAKSHA-SONIC ARCHITECTURE
                              
  +-----------------------------------------------------------------------------------+
  |                               OPERATIONAL SENSING                                 |
  |                                                                                   |
  |   +--------------------+     +---------------------+     +--------------------+   |
  |   | MIC-01 (CMA-454PF) | ... | MIC-05 (CMA-454PF)  |     | MIC-06 (Reference) |   |
  |   +---------+----------+     +----------+----------+     +---------+----------+   |
  +-------------|---------------------------|--------------------------|--------------+
                |                           |                          |
                \===========================+==========================/
                                            |
                                            v
  +-----------------------------------------------------------------------------------+
  |                     HARDWARE ABSTRACTION & DATA ACQUISITION                       |
  |                                                                                   |
  |   +------------------------------------+   +----------------------------------+   |
  |   | 6-Channel Synchronized Audio       |   | Arduino UNO Serial Subsystem     |   |
  |   | Acquisition Interface (16kHz 24b)  |   | (Telemetry & LCD I2C Display)    |   |
  |   +-----------------+------------------+   +----------------+-----------------+   |
  +---------------------|---------------------------------------|---------------------+
                        |                                       |
                        v                                       v
  +-----------------------------------------------------------------------------------+
  |                          ACOUSTIC PROCESSING CORE                                 |
  |                                                                                   |
  |   +----------------------+    +-----------------------+    +------------------+   |
  |   | DC Removal &         | -> | Spectral Centroid,    | -> | 13-Coefficient   |   |
  |   | Pre-Emphasis Filter  |    | Rolloff, ZCR, Crest   |    | Mel Filterbank   |   |
  |   +----------------------+    +-----------------------+    +--------+---------+   |
  +---------------------------------------------------------------------|-------------+
                                                                        v
  +-----------------------------------------------------------------------------------+
  |                          AI SOUND INTELLIGENCE & TDOA                             |
  |                                                                                   |
  |   +------------------------------------+   +----------------------------------+   |
  |   | Modular AI Sound Classifier        |   | GCC-PHAT TDOA Sound Localization |   |
  |   | (Calibrated Physics Adapter)       |   | Delta_t = t2 - t1; Delta_d = c*dt|   |
  |   +-----------------+------------------+   +----------------+-----------------+   |
  +---------------------|---------------------------------------|---------------------+
                        |                                       |
                        \===================+===================/
                                            |
                                            v
  +-----------------------------------------------------------------------------------+
  |                      PERSISTENCE, DISPATCH & REALTIME CORE                        |
  |                                                                                   |
  |   +----------------------+    +-----------------------+    +------------------+   |
  |   | SQLite 3 Database    |    | n8n Webhook Dispatch  |    | WebSocket Server |   |
  |   | (Events / Alerts)    |    | (Automated Incident)  |    | (Live Streaming) |   |
  |   +----------------------+    +-----------------------+    +--------+---------+   |
  +---------------------------------------------------------------------|-------------+
                                                                        v
  +-----------------------------------------------------------------------------------+
  |                        DEFENSE COMMAND CENTRE (FRONTEND)                          |
  |                                                                                   |
  |   1. Overview Dashboard          5. TDOA Analysis        9. Analytics & Reports   |
  |   2. Live Oscilloscope           6. GIS Tactical Map    10. Hardware Diagnostics  |
  |   3. 6-Channel Mic Network       7. Alert Centre        11. System Settings       |
  |   4. AI Sound Intelligence       8. Event History                                 |
  +-----------------------------------------------------------------------------------+
```

---

## 2. Hardware Architecture & Technical Reality

### The CMA-454PF-W Acoustic Sensor
- **Transducer Type:** Omnidirectional Electret Condenser Microphone (ECM).
- **Sensitivity:** -44 dB &plusmn;2 dB (0 dB = 1 V/Pa at 1 kHz).
- **Operating Voltage:** 2.0 V to 10.0 V DC.
- **Frequency Response:** 20 Hz to 20,000 Hz.
- **Signal-to-Noise Ratio (SNR):** > 60 dB.

### The Arduino UNO Engineering Separation
An ATmega328P microcontroller running at 16 MHz with 2 KB SRAM and 10-bit successive approximation ADC cannot perform synchronized 6-channel 48kHz audio sampling, FFT transformation, or neural network inference.

SURAKSHA-SONIC correctly resolves this architectural boundary:
1. **Synchronized Multichannel Audio Acquisition:** Handled via dedicated multi-channel audio acquisition interface with synchronized ADCs.
2. **Arduino UNO Role:** Operates as a Serial Auxiliary Controller responsible for:
   - Text updates for I2C 16x2 / 20x4 LCD character display.
   - Channel heartbeat and hardware status telemetry.

---

## 3. Mathematical Principles of TDOA Sound Localization

### 1. Fundamental Formulation
The difference in arrival time $\Delta t$ of an acoustic wavefront between two sensor positions $\mathbf{r}_A$ and $\mathbf{r}_B$ separated by distance $D = \|\mathbf{r}_A - \mathbf{r}_B\|$ is governed by:

$$\Delta t = t_B - t_A$$

The corresponding physical acoustic path length difference $\Delta d$ is:

$$\Delta d = c \times \Delta t$$

Where $c = 343.2\text{ m/s}$ is the speed of sound in air at 20°C and 101.3 kPa standard atmospheric pressure.

### 2. Physical Acoustic Feasibility Bound
Because sound cannot propagate faster than $c$, the absolute path length difference cannot exceed the baseline distance:

$$|\Delta d| \le D \implies |\Delta t| \le \frac{D}{c}$$

If an estimated $\Delta t > D / c$, the signal delay violates the laws of acoustic physics. SURAKSHA-SONIC flags such cases as **`UNAVAILABLE`** rather than fabricating fictitious coordinates.

### 3. Generalized Cross-Correlation with Phase Transform (GCC-PHAT)
To overcome room reverberation and multipath border interference, the cross-correlation is whitened:

$$R_{x_1 x_2}^{\text{PHAT}}(\tau) = \mathcal{F}^{-1} \left( \frac{X_1(f) X_2^*(f)}{|X_1(f) X_2^*(f)|} \right)$$

The time delay $\hat{\tau}$ is the global peak:

$$\hat{\tau} = \arg\max_\tau R_{x_1 x_2}^{\text{PHAT}}(\tau)$$

---

## 4. Signal Processing & AI Classification Pipeline

1. **Audio Ingestion:** WAV audio byte stream loaded, normalized to float32 $[-1.0, 1.0]$.
2. **Preprocessing:** DC offset subtraction and pre-emphasis filter ($y[n] = x[n] - 0.97 x[n-1]$).
3. **Temporal Features:** RMS Energy, Peak dBFS, Zero-Crossing Rate (ZCR), Crest Factor ($\text{Peak}/\text{RMS}$).
4. **Spectral Features:** Magnitude FFT spectrogram, Spectral Centroid, Spectral Rolloff (85% energy concentration), Spectral Flatness.
5. **Cepstral Features:** 13-coefficient Mel-Frequency Cepstral Coefficients (MFCCs) computed via triangular Mel filterbanks and Type-II DCT.
6. **Classification & Thresholding:**
   - Evaluates acoustic physical profiles across 7 classes: *Gunshot-like acoustic events, Vehicle sounds, Footsteps, Human speech, Machinery, Natural environmental sounds, Unknown or unclassified audio*.
   - If confidence is $< 60\%$, automatically classified as `Unknown or unclassified audio`.
   - Classification outputs do not automatically establish physical threats without operator verification.
