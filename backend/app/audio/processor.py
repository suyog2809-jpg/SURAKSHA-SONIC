"""
SURAKSHA-SONIC — Audio Processor
Handles audio file loading, validation, preprocessing, and signal quality checks.
"""
import io
import wave
import numpy as np
from typing import Tuple, Dict, Any, Optional

class AudioProcessor:
    def __init__(self, target_sr: int = 16000):
        self.target_sr = target_sr

    def validate_and_load_wav(self, file_bytes: bytes) -> Tuple[np.ndarray, int, float]:
        """
        Validates WAV header, parses audio data, converts to float32 normalized [-1.0, 1.0],
        resamples to target_sr if needed.
        Returns: (signal, sample_rate, duration_seconds)
        """
        try:
            with io.BytesIO(file_bytes) as bio:
                with wave.open(bio, 'rb') as wf:
                    n_channels = wf.getnchannels()
                    sampwidth = wf.getsampwidth()
                    orig_sr = wf.getframerate()
                    n_frames = wf.getnframes()
                    raw_data = wf.readframes(n_frames)

            # Check format
            if sampwidth == 2:
                # 16-bit PCM
                signal = np.frombuffer(raw_data, dtype=np.int16).astype(np.float32) / 32768.0
            elif sampwidth == 1:
                # 8-bit unsigned
                signal = (np.frombuffer(raw_data, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
            elif sampwidth == 4:
                # 32-bit int
                signal = np.frombuffer(raw_data, dtype=np.int32).astype(np.float32) / 2147483648.0
            else:
                raise ValueError(f"Unsupported sample bit-depth: {sampwidth * 8} bits")

            # Multi-channel downmix to mono
            if n_channels > 1:
                signal = signal.reshape(-1, n_channels).mean(axis=1)

            # Simple linear resampling if sample rate doesn't match target_sr
            if orig_sr != self.target_sr and len(signal) > 0:
                duration = len(signal) / orig_sr
                target_length = int(duration * self.target_sr)
                if target_length > 0:
                    orig_indices = np.linspace(0, len(signal) - 1, len(signal))
                    target_indices = np.linspace(0, len(signal) - 1, target_length)
                    signal = np.interp(target_indices, orig_indices, signal)
                    orig_sr = self.target_sr

            duration = len(signal) / orig_sr if orig_sr > 0 else 0.0
            return signal, orig_sr, duration

        except Exception as e:
            raise ValueError(f"Invalid or corrupted WAV file: {str(e)}")

    def preprocess_signal(self, signal: np.ndarray, alpha: float = 0.97) -> np.ndarray:
        """
        Applies DC removal and pre-emphasis filtering: y[n] = x[n] - alpha * x[n-1]
        """
        if len(signal) == 0:
            return signal
        # DC offset removal
        signal_dc = signal - np.mean(signal)
        # Pre-emphasis
        emphasized = np.append(signal_dc[0], signal_dc[1:] - alpha * signal_dc[:-1])
        return emphasized

    def calculate_signal_metrics(self, signal: np.ndarray) -> Dict[str, float]:
        """Calculates RMS, Peak dBFS, Zero-Crossing Rate, and Crest Factor."""
        if len(signal) == 0:
            return {"rms": 0.0, "peak_dbfs": -96.0, "zcr": 0.0, "crest_factor": 1.0}

        rms = float(np.sqrt(np.mean(signal ** 2)))
        peak = float(np.max(np.abs(signal)))
        peak_dbfs = float(20.0 * np.log10(peak + 1e-9))
        
        # Zero crossing rate
        zcr = float(np.mean(np.abs(np.diff(np.sign(signal))) > 0)) / 2.0
        crest_factor = float(peak / (rms + 1e-9))

        return {
            "rms": rms,
            "peak_dbfs": round(max(peak_dbfs, -96.0), 2),
            "zcr": round(zcr, 4),
            "crest_factor": round(crest_factor, 2)
        }

audio_processor = AudioProcessor()
