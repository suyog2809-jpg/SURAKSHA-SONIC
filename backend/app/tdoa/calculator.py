"""
SURAKSHA-SONIC — Time Difference of Arrival (TDOA) Sound Localization Engine
Implements GCC-PHAT (Generalized Cross-Correlation with Phase Transform),
hyperbolic geometry, acoustic wave physics (c = 343.2 m/s), and physical validity bounds.
"""
import numpy as np
from typing import Dict, Tuple, List, Optional, Any
from app.core.config import settings

class TDOACalculator:
    def __init__(self, sample_rate: int = 16000, speed_of_sound: float = 343.2):
        self.sample_rate = sample_rate
        self.c = speed_of_sound

    def gcc_phat(self, sig_a: np.ndarray, sig_b: np.ndarray, max_tau_seconds: Optional[float] = None) -> Tuple[float, float, np.ndarray, np.ndarray]:
        """
        Calculates Generalized Cross-Correlation with Phase Transform (GCC-PHAT).
        Returns: (time_delay_seconds, correlation_peak_val, lags_ms, correlation_curve)
        """
        n = len(sig_a) + len(sig_b)
        # FFT of both signals
        SIG_A = np.fft.rfft(sig_a, n=n)
        SIG_B = np.fft.rfft(sig_b, n=n)
        
        # Cross-power spectral density
        R = SIG_A * np.conj(SIG_B)
        # Phase transform whitening
        cc = np.fft.irfft(R / (np.abs(R) + 1e-12), n=n)
        
        # Center the zero-delay
        max_shift = n // 2
        cc = np.concatenate((cc[-max_shift:], cc[:max_shift]))
        lags = np.arange(-max_shift, max_shift) / self.sample_rate

        # Restrict to physically possible tau if max_tau_seconds is given
        if max_tau_seconds is not None:
            max_sample_lag = int(np.ceil(max_tau_seconds * self.sample_rate))
            valid_indices = np.where((lags >= -max_tau_seconds) & (lags <= max_tau_seconds))[0]
            if len(valid_indices) > 0:
                sub_cc = cc[valid_indices]
                peak_sub_idx = np.argmax(np.abs(sub_cc))
                best_idx = valid_indices[peak_sub_idx]
            else:
                best_idx = np.argmax(np.abs(cc))
        else:
            best_idx = np.argmax(np.abs(cc))

        delay_seconds = float(lags[best_idx])
        peak_val = float(np.max(np.abs(cc)))

        # Subsample display curve for visualization (100 points)
        step = max(1, len(lags) // 100)
        lags_ms_sub = [round(float(l * 1000.0), 3) for l in lags[::step]]
        corr_sub = [round(float(v), 4) for v in (cc / (peak_val + 1e-12))[::step]]

        return delay_seconds, round(peak_val, 4), np.array(lags_ms_sub), np.array(corr_sub)

    def analyze_pair(
        self,
        mic_a_id: str,
        mic_b_id: str,
        coords_a: Tuple[float, float],
        coords_b: Tuple[float, float],
        sig_a: np.ndarray,
        sig_b: np.ndarray
    ) -> Dict[str, Any]:
        """
        Computes pairwise TDOA between two microphones:
        Delta_t = t2 - t1
        Delta_d = c * Delta_t
        Validates whether Delta_d <= Distance(A, B).
        """
        dx = coords_b[0] - coords_a[0]
        dy = coords_b[1] - coords_a[1]
        baseline_distance = float(np.sqrt(dx**2 + dy**2))

        if baseline_distance <= 0.001:
            return {
                "mic_a": mic_a_id,
                "mic_b": mic_b_id,
                "distance_between_mics_m": 0.0,
                "localization_status": "UNAVAILABLE",
                "explanation": "Microphones A and B have identical coordinates. Baseline distance must be > 0."
            }

        max_phys_delay = baseline_distance / self.c
        delay_sec, peak_val, lags_ms, corr = self.gcc_phat(sig_a, sig_b, max_tau_seconds=max_phys_delay)
        delta_d = delay_sec * self.c

        # Physical acoustic validity check
        is_physically_valid = abs(delta_d) <= (baseline_distance * 1.05) # 5% margin for discrete sampling jitter

        if not is_physically_valid or peak_val < 0.01:
            return {
                "mic_a": mic_a_id,
                "mic_b": mic_b_id,
                "mic_a_coords": {"x": coords_a[0], "y": coords_a[1]},
                "mic_b_coords": {"x": coords_b[0], "y": coords_b[1]},
                "distance_between_mics_m": round(baseline_distance, 2),
                "speed_of_sound_ms": self.c,
                "time_delay_delta_t_ms": round(delay_sec * 1000.0, 3),
                "path_length_delta_d_m": round(delta_d, 3),
                "estimated_bearing_deg": None,
                "cross_correlation_peak": peak_val,
                "localization_status": "UNAVAILABLE",
                "explanation": f"Delay ({delay_sec*1000:.2f} ms) exceeds theoretical maximum ({max_phys_delay*1000:.2f} ms) for baseline {baseline_distance:.1f}m. Signals lack synchronized correlation.",
                "correlation_lags": lags_ms.tolist(),
                "correlation_values": corr.tolist(),
                "mic_a_waveform": [round(float(x), 4) for x in sig_a[::max(1, len(sig_a)//80)]],
                "mic_b_waveform": [round(float(x), 4) for x in sig_b[::max(1, len(sig_b)//80)]]
            }

        # Calculate bearing angle relative to baseline
        # cos(theta) = delta_d / baseline_distance
        ratio = max(-1.0, min(1.0, delta_d / baseline_distance))
        theta_rad = float(np.arccos(ratio))
        theta_deg = float(np.degrees(theta_rad))
        
        # Baseline orientation in surveillance grid
        baseline_angle_deg = float(np.degrees(np.arctan2(dy, dx)))
        bearing_grid_deg = round((baseline_angle_deg + theta_deg) % 360.0, 1)

        return {
            "mic_a": mic_a_id,
            "mic_b": mic_b_id,
            "mic_a_coords": {"x": coords_a[0], "y": coords_a[1]},
            "mic_b_coords": {"x": coords_b[0], "y": coords_b[1]},
            "distance_between_mics_m": round(baseline_distance, 2),
            "speed_of_sound_ms": self.c,
            "time_delay_delta_t_ms": round(delay_sec * 1000.0, 3),
            "path_length_delta_d_m": round(delta_d, 3),
            "estimated_bearing_deg": bearing_grid_deg,
            "cross_correlation_peak": peak_val,
            "localization_status": "CALCULATED",
            "explanation": f"Synchronized GCC-PHAT peak detected. Acoustic path difference Δd = {delta_d:.2f}m gives an estimated bearing of {bearing_grid_deg}°.",
            "correlation_lags": lags_ms.tolist(),
            "correlation_values": corr.tolist(),
            "mic_a_waveform": [round(float(x), 4) for x in sig_a[::max(1, len(sig_a)//80)]],
            "mic_b_waveform": [round(float(x), 4) for x in sig_b[::max(1, len(sig_b)//80)]]
        }

tdoa_calculator = TDOACalculator()
