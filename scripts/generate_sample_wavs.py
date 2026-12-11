"""
SURAKSHA-SONIC — Sample Audio WAV Generator
Generates realistic 16-bit PCM WAV test files for all sound categories.
"""
import os
import wave
import numpy as np

SAMPLE_RATE = 16000
DATA_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../data/sample_audio"))
os.makedirs(DATA_DIR, exist_ok=True)

def save_wav(filename: str, signal: np.ndarray, sample_rate: int = SAMPLE_RATE):
    # Ensure -1.0 to 1.0 clamped
    signal = np.clip(signal, -1.0, 1.0)
    int_data = (signal * 32767.0).astype(np.int16)
    filepath = os.path.join(DATA_DIR, filename)
    with wave.open(filepath, 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(int_data.tobytes())
    print(f"Generated sample audio: {filepath}")

def generate_samples():
    duration = 2.0
    n = int(duration * SAMPLE_RATE)
    t = np.linspace(0, duration, n, endpoint=False)

    # 1. Gunshot
    gunshot = np.zeros(n)
    impulse_len = int(0.004 * SAMPLE_RATE)
    impulse = np.exp(-np.linspace(0, 6, impulse_len)) * np.sin(2 * np.pi * 1400 * t[:impulse_len])
    gunshot[1600:1600 + impulse_len] = impulse * 0.95
    # Echo
    reverb = np.random.normal(0, 0.08, n) * np.exp(-t * 3.5)
    gunshot += reverb
    save_wav("sample_gunshot.wav", gunshot)

    # 2. Vehicle Patrol
    vehicle = np.zeros(n)
    f0 = 28.0
    for h in [1, 2, 3, 4, 6]:
        vehicle += (0.6 / h) * np.sin(2 * np.pi * (f0 * h) * t)
    vehicle += np.random.normal(0, 0.08, n)
    save_wav("sample_vehicle_patrol.wav", vehicle)

    # 3. Footsteps
    footsteps = np.zeros(n)
    for step_time in [0.2, 0.7, 1.2, 1.7]:
        idx = int(step_time * SAMPLE_RATE)
        slen = int(0.08 * SAMPLE_RATE)
        st = np.linspace(0, 0.08, slen)
        thud = 0.5 * np.exp(-st * 50) * np.sin(2 * np.pi * 75 * st)
        gravel = 0.3 * np.exp(-st * 35) * np.random.normal(0, 0.4, slen)
        footsteps[idx:idx + slen] += (thud + gravel)
    save_wav("sample_footsteps.wav", footsteps)

    # 4. Human Speech
    speech = np.zeros(n)
    f_formants = [500, 1500, 2500]
    for ff in f_formants:
        speech += 0.25 * np.sin(2 * np.pi * ff * t)
    pulse = (np.sin(2 * np.pi * 130 * t) > 0.85).astype(float)
    speech = speech * pulse * (0.6 + 0.4 * np.sin(2 * np.pi * 3.0 * t))
    save_wav("sample_human_speech.wav", speech)

    # 5. Machinery Hum
    machinery = 0.5 * np.sin(2 * np.pi * 50 * t) + 0.3 * np.sin(2 * np.pi * 100 * t) + 0.25 * np.sin(2 * np.pi * 720 * t)
    machinery += np.random.normal(0, 0.05, n)
    save_wav("sample_machinery_hum.wav", machinery)

    # 6. Environmental Wind
    wind = np.random.normal(0, 0.2, n)
    smooth_wind = np.convolve(wind, np.ones(80)/80, mode='same') * (0.8 + 0.4 * np.sin(2 * np.pi * 0.5 * t))
    save_wav("sample_environmental_wind.wav", smooth_wind)

if __name__ == "__main__":
    generate_samples()
