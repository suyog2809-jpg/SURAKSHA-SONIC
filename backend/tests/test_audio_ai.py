"""
SURAKSHA-SONIC — Test Suite for Audio Features and AI Classifier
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

from app.audio.generator import signal_generator
from app.audio.features import feature_extractor
from app.ai.classifier import ai_manager

def test_feature_extraction():
    sig = signal_generator.generate_signal("Gunshot-like acoustic events", duration=0.5)
    features = feature_extractor.extract_features(sig)
    
    assert "spectral_centroid" in features
    assert "zero_crossing_rate" in features
    assert "crest_factor" in features
    assert "mfcc_coefficients" in features
    assert len(features["mfcc_coefficients"]) == 13
    assert features["crest_factor"] > 3.0

def test_ai_classification_categories():
    categories = [
        "Gunshot-like acoustic events",
        "Vehicle sounds",
        "Footsteps",
        "Human speech",
        "Machinery",
        "Natural environmental sounds"
    ]
    for cat in categories:
        np.random.seed(0)
        sig = signal_generator.generate_signal(cat, duration=1.0)
        features = feature_extractor.extract_features(sig)
        result = ai_manager.classify_audio(sig, features)
        
        assert "predicted_category" in result
        assert "confidence" in result
        assert 0.0 <= result["confidence"] <= 1.0
        assert result["model_type"] == "CALIBRATED_DEMONSTRATION_ADAPTER"

def test_ai_classifier_matches_calibrated_audio_categories():
    categories = [
        "Gunshot-like acoustic events",
        "Vehicle sounds",
        "Footsteps",
        "Human speech",
        "Machinery",
        "Natural environmental sounds"
    ]
    for category in categories:
        np.random.seed(0)
        signal = signal_generator.generate_signal(category, duration=1.0)
        features = feature_extractor.extract_features(signal)
        result = ai_manager.classify_audio(signal, features)
        assert result["predicted_category"] == category
