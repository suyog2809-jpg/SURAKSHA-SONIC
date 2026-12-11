"""
SURAKSHA-SONIC — Acoustic Signal Generator & Multichannel Physics Simulation
Generates calibrated acoustic signals and multi-channel synchronized TDOA signals
adhering to acoustic wave propagation physics (speed of sound c = 343.2 m/s).
"""
import numpy as np
from typing import Dict, List, Tuple, Any

class AcousticSignalGenerator:
    def __init__(self, sample_rate: int = 16000, speed_of_sound: float = 343.2):
        self.sample_rate = sample_rate
        self.c = speed_of_sound

    def generate_signal(self, category: str, duration: float = 1.5) -> np.ndarray:
        """
        Synthesizes physically realistic single-channel acoustic waveforms for demonstration.
        """
        n_samples = int(duration * self.sample_rate)
        t = np.linspace(0, duration, n_samples, endpoint=False)
        signal = np.zeros(n_samples, dtype=np.float32)

        if category == "Gunshot-like acoustic events":
            # Shockwave N-wave + Muzzle blast explosion + Ground echo
            blast_onset = int(0.1 * self.sample_rate)
            # High amplitude shockwave impulse (1-3 ms)
            decay_samples = int(0.003 * self.sample_rate)
            impulse = np.exp(-np.linspace(0, 5, decay_samples)) * np.sin(2 * np.pi * 1200 * t[:decay_samples])
            # Muzzle blast low-frequency expansion (40-150 Hz)
            blast_len = int(0.25 * self.sample_rate)
            blast_t = t[:blast_len]
            blast = 0.8 * np.exp(-blast_t * 18.0) * np.sin(2 * np.pi * 95 * blast_t)
            # Reverberation tail
            tail_noise = np.random.normal(0, 0.08, n_samples)
            tail_envelope = np.exp(-t * 4.0)

            if blast_onset + decay_samples < n_samples:
                signal[blast_onset:blast_onset + decay_samples] += impulse * 0.95
            if blast_onset + blast_len < n_samples:
                signal[blast_onset:blast_onset + blast_len] += blast
            signal += tail_noise * tail_envelope

        elif category == "Vehicle sounds":
            # Diesel engine stroke harmonics (25 Hz fundamental, 50, 75, 100, 150, 200 Hz)
            f0 = 28.0 # Idle rpm ~ 840 rpm -> 14 Hz * 2 strokes = 28 Hz
            harmonics = [1.0, 0.8, 0.6, 0.45, 0.3, 0.2]
            for i, amp in enumerate(harmonics, start=1):
                harmonic_freq = f0 * i
                phase = np.random.uniform(0, 2 * np.pi)
                # Engine flutter / jitter
                jitter = 1.0 + 0.03 * np.sin(2 * np.pi * 3.5 * t)
                signal += amp * np.sin(2 * np.pi * harmonic_freq * jitter * t + phase)
            # Tire friction / mechanical rumble
            rumble = np.random.normal(0, 0.2, n_samples)
            # Low pass filter approximation
            rumble_smooth = np.convolve(rumble, np.ones(15) / 15, mode='same')
            signal = (signal * 0.6) + rumble_smooth * 0.4

        elif category == "Footsteps":
            # Rhythmic gravel / dirt impacts (~1.8 steps per second)
            step_interval = 0.55
            step_times = np.arange(0.1, duration - 0.1, step_interval)
            step_len = int(0.08 * self.sample_rate)
            step_t = np.linspace(0, 0.08, step_len)
            
            for st in step_times:
                idx = int(st * self.sample_rate)
                if idx + step_len < n_samples:
                    # Heel strike low-thud (60 Hz)
                    heel = 0.6 * np.exp(-step_t * 60) * np.sin(2 * np.pi * 70 * step_t)
                    # Sole scuff high-frequency gravel crunch (1200-2400 Hz)
                    gravel = 0.4 * np.exp(-step_t * 45) * np.random.normal(0, 0.5, step_len)
                    signal[idx:idx + step_len] += (heel + gravel)

        elif category == "Human speech":
            # Formant synthesis: F1=500 Hz, F2=1500 Hz, F3=2500 Hz
            pitch_f0 = 125.0 # Male vocal fundamental
            glottal_pulses = (np.sin(2 * np.pi * pitch_f0 * t) > 0.8).astype(float)
            formant1 = np.sin(2 * np.pi * 550 * t) * 0.5
            formant2 = np.sin(2 * np.pi * 1650 * t) * 0.3
            formant3 = np.sin(2 * np.pi * 2450 * t) * 0.15
            speech_body = (glottal_pulses * (formant1 + formant2 + formant3))
            # Syllable cadence envelope
            envelope = 0.5 + 0.5 * np.sin(2 * np.pi * 2.8 * t)
            signal = speech_body * envelope + np.random.normal(0, 0.03, n_samples)

        elif category == "Machinery":
            # 50 Hz power grid hum + 720 Hz motor shaft harmonic + mechanical chatter
            mains_50 = 0.5 * np.sin(2 * np.pi * 50 * t)
            mains_100 = 0.25 * np.sin(2 * np.pi * 100 * t)
            motor_whine = 0.3 * np.sin(2 * np.pi * 720 * t)
            chatter = np.convolve(np.random.normal(0, 0.15, n_samples), np.ones(5)/5, mode='same')
            signal = mains_50 + mains_100 + motor_whine + chatter

        elif category == "Natural environmental sounds":
            # Wind gusts (bandpassed noise) + leaves rustling
            raw_noise = np.random.normal(0, 0.25, n_samples)
            # Smooth noise for wind swell
            wind_env = 0.4 + 0.3 * np.sin(2 * np.pi * 0.4 * t)
            leaves = np.random.normal(0, 0.08, n_samples) * (np.sin(2 * np.pi * 1.5 * t) > 0.4)
            signal = raw_noise * wind_env + leaves

        else: # Unknown or unclassified audio
            # Wideband synthetic acoustic chirp
            chirp_f = np.linspace(300, 1800, n_samples)
            signal = 0.4 * np.sin(2 * np.pi * chirp_f * t) + np.random.normal(0, 0.1, n_samples)

        # Normalize to prevent digital clipping
        max_val = np.max(np.abs(signal))
        if max_val > 0:
            signal = (signal / max_val) * 0.85

        return signal.astype(np.float32)

    def generate_multichannel_tdoa_signals(
        self,
        category: str,
        source_x: float,
        source_y: float,
        mic_coords: Dict[str, Tuple[float, float]],
        duration: float = 1.0,
        noise_level: float = 0.04
    ) -> Dict[str, np.ndarray]:
        """
        Synthesizes mathematically synchronized 6-channel microphone signals based on
        acoustic propagation delay: Delta_t = distance / speed_of_sound.
        """
        base_signal = self.generate_signal(category, duration=duration + 0.5) # extra buffer for delays
        channels = {}
        distances = {}
        
        # Calculate distance to each microphone
        for mic_id, (mx, my) in mic_coords.items():
            dist = float(np.sqrt((source_x - mx)**2 + (source_y - my)**2))
            distances[mic_id] = dist

        min_dist = min(distances.values())

        for mic_id, dist in distances.items():
            # Delay in seconds relative to closest microphone
            delta_t = (dist - min_dist) / self.c
            sample_delay = int(round(delta_t * self.sample_rate))
            
            # Amplitude attenuation: 1 / d (spherical spreading, clamped)
            attenuation = max(0.15, min(1.0, (min_dist + 5.0) / (dist + 5.0)))
            
            target_samples = int(duration * self.sample_rate)
            start_idx = sample_delay
            end_idx = start_idx + target_samples

            if end_idx <= len(base_signal):
                delayed = base_signal[start_idx:end_idx] * attenuation
            else:
                delayed = np.zeros(target_samples, dtype=np.float32)

            # Add sensor floor noise (simulating CMA-454PF-W analog noise)
            sensor_noise = np.random.normal(0, noise_level, target_samples).astype(np.float32)
            channels[mic_id] = (delayed + sensor_noise).astype(np.float32)

        return channels

signal_generator = AcousticSignalGenerator()
