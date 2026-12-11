"""
SURAKSHA-SONIC — Test Suite for TDOA Localization & Acoustic Physics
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

from app.tdoa.calculator import tdoa_calculator
from app.audio.generator import signal_generator

def test_gcc_phat_and_delay_physics():
    # Place two mics at distance 10 meters along X axis
    coords_a = (-5.0, 0.0)
    coords_b = (5.0, 0.0)
    
    # Sound source at (20, 30)
    source_x, source_y = 20.0, 30.0
    multichannel = signal_generator.generate_multichannel_tdoa_signals(
        category="Gunshot-like acoustic events",
        source_x=source_x,
        source_y=source_y,
        mic_coords={"MIC-01": coords_a, "MIC-02": coords_b},
        duration=0.5
    )
    
    sig_a = multichannel["MIC-01"]
    sig_b = multichannel["MIC-02"]
    
    res = tdoa_calculator.analyze_pair(
        mic_a_id="MIC-01",
        mic_b_id="MIC-02",
        coords_a=coords_a,
        coords_b=coords_b,
        sig_a=sig_a,
        sig_b=sig_b
    )
    
    assert res["localization_status"] in ["CALCULATED", "SIMULATED"]
    assert "time_delay_delta_t_ms" in res
    assert "path_length_delta_d_m" in res
    # Path difference cannot exceed baseline distance of 10m * 1.05
    assert abs(res["path_length_delta_d_m"]) <= 10.5
