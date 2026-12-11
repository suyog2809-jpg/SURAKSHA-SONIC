"""
SURAKSHA-SONIC — Acoustic Feature Extraction Pipeline
Extracts spectral, temporal, and cepstral features from acoustic signals.
"""
import numpy as np
from typing import Dict, List, Any

class FeatureExtractor:
    def __init__(self, sample_rate: int = 16000, n_fft: int = 512, hop_length: int = 256, n_mfcc: int = 13):
        self.sample_rate = sample_rate
        self.n_fft = n_fft
        self.hop_length = hop_length
        self.n_mfcc = n_mfcc
        self.mel_filters = self._build_mel_filterbank(n_filters=26, n_fft=self.n_fft, sr=self.sample_rate)

    def _hz_to_mel(self, hz: np.ndarray) -> np.ndarray:
        return 2595.0 * np.log10(1.0 + hz / 700.0)

    def _mel_to_hz(self, mel: np.ndarray) -> np.ndarray:
        return 700.0 * (10.0 ** (mel / 2595.0) - 1.0)

    def _build_mel_filterbank(self, n_filters: int, n_fft: int, sr: int) -> np.ndarray:
        """Constructs a triangular Mel filterbank matrix."""
        low_freq = 20.0
        high_freq = sr / 2.0
        low_mel = self._hz_to_mel(np.array([low_freq]))[0]
        high_mel = self._hz_to_mel(np.array([high_freq]))[0]
        
        mel_points = np.linspace(low_mel, high_mel, n_filters + 2)
        hz_points = self._mel_to_hz(mel_points)
        bin_points = np.floor((n_fft + 1) * hz_points / sr).astype(int)
        
        filters = np.zeros((n_filters, n_fft // 2 + 1))
        for m in range(1, n_filters + 1):
            f_m_minus = bin_points[m - 1]
            f_m = bin_points[m]
            f_m_plus = bin_points[m + 1]
            
            for k in range(f_m_minus, f_m):
                if f_m != f_m_minus:
                    filters[m - 1, k] = (k - f_m_minus) / (f_m - f_m_minus)
            for k in range(f_m, f_m_plus):
                if f_m_plus != f_m:
                    filters[m - 1, k] = (f_m_plus - k) / (f_m_plus - f_m)
        return filters

    def extract_features(self, signal: np.ndarray) -> Dict[str, Any]:
        """
        Extracts comprehensive acoustic signature:
        - Temporal: RMS, Peak dBFS, Zero-Crossing Rate (ZCR), Crest Factor
        - Spectral: Dominant Frequency, Spectral Centroid, Spectral Rolloff, Spectral Flatness
        - Cepstral: 13-coefficient mean MFCC vector
        """
        if len(signal) < self.n_fft:
            # Pad short signals
            pad_width = self.n_fft - len(signal)
            signal = np.pad(signal, (0, pad_width), mode='constant')

        # 1. Temporal metrics
        rms = float(np.sqrt(np.mean(signal ** 2)))
        peak = float(np.max(np.abs(signal)))
        peak_dbfs = float(20.0 * np.log10(peak + 1e-9))
        zcr = float(np.mean(np.abs(np.diff(np.sign(signal))) > 0)) / 2.0
        crest_factor = float(peak / (rms + 1e-9))

        # 2. Windowing and FFT
        window = np.hamming(self.n_fft)
        num_frames = max(1, 1 + (len(signal) - self.n_fft) // self.hop_length)
        frames = np.lib.stride_tricks.as_strided(
            signal,
            shape=(num_frames, self.n_fft),
            strides=(signal.strides[0] * self.hop_length, signal.strides[0])
        ) * window

        # Magnitude spectrogram
        mag_spec = np.abs(np.fft.rfft(frames, n=self.n_fft))
        power_spec = (mag_spec ** 2) / self.n_fft
        avg_power = np.mean(power_spec, axis=0)
        freqs = np.linspace(0, self.sample_rate / 2.0, len(avg_power))

        # Dominant frequency
        dominant_idx = np.argmax(avg_power)
        dominant_freq = float(freqs[dominant_idx])

        # Spectral Centroid: sum(f * P) / sum(P)
        total_power = np.sum(avg_power) + 1e-12
        spectral_centroid = float(np.sum(freqs * avg_power) / total_power)

        # Spectral Rolloff: frequency where 85% of energy is concentrated
        cum_power = np.cumsum(avg_power)
        rolloff_threshold = 0.85 * cum_power[-1]
        rolloff_idx = np.where(cum_power >= rolloff_threshold)[0]
        spectral_rolloff = float(freqs[rolloff_idx[0]]) if len(rolloff_idx) > 0 else float(freqs[-1])

        # Spectral Flatness: geometric mean / arithmetic mean
        geo_mean = np.exp(np.mean(np.log(avg_power + 1e-12)))
        ari_mean = np.mean(avg_power) + 1e-12
        spectral_flatness = float(geo_mean / ari_mean)

        # 3. Mel-Frequency Cepstral Coefficients (MFCCs)
        mel_energies = np.dot(self.mel_filters, avg_power)
        log_mel_energies = np.log(mel_energies + 1e-12)
        # Discrete Cosine Transform (Type-II)
        num_filters = len(mel_energies)
        mfcc = np.zeros(self.n_mfcc)
        for i in range(self.n_mfcc):
            mfcc[i] = np.sum(log_mel_energies * np.cos(np.pi * i / num_filters * (np.arange(num_filters) + 0.5)))
        mfcc_list = [round(float(val), 4) for val in mfcc]

        return {
            "duration_seconds": round(len(signal) / self.sample_rate, 3),
            "rms_energy": round(rms, 6),
            "peak_dbfs": round(max(peak_dbfs, -96.0), 2),
            "zero_crossing_rate": round(zcr, 4),
            "crest_factor": round(crest_factor, 2),
            "dominant_frequency_hz": round(dominant_freq, 1),
            "spectral_centroid": round(spectral_centroid, 1),
            "spectral_rolloff": round(spectral_rolloff, 1),
            "spectral_flatness": round(spectral_flatness, 4),
            "mfcc_coefficients": mfcc_list
        }

feature_extractor = FeatureExtractor()
