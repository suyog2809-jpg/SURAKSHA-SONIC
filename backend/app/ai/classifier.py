"""
SURAKSHA-SONIC — AI Sound Intelligence & Modular Classifier Adapter
Provides an extensible acoustic classification interface with an explicitly labelled
calibrated physics demonstration classifier and confidence thresholding.
"""
import time
import numpy as np
from abc import ABC, abstractmethod
from typing import Dict, Any, List, Optional
from app.core.config import settings

CATEGORY_DISPLAY_MAP: Dict[str, str] = {
    "Natural environmental sounds": "Environmental Sound",
    "Vehicle sounds": "Vehicle Sound",
    "Gunshot-like acoustic events": "Gunshot Sound",
    "Footsteps": "Footsteps",
    "Human speech": "Human Speech",
    "Machinery": "Machinery",
    "Unknown or unclassified audio": "Unknown Audio",
}


def assess_acoustic_risk(predicted_category: str, confidence: float, peak_dbfs: float) -> Dict[str, Any]:
    """Computes structured risk assessment from AI classification, confidence, and signal energy."""
    if predicted_category == "Gunshot-like acoustic events" and confidence >= 0.70:
        return {
            "risk_level": "CRITICAL",
            "severity": "CRITICAL",
            "risk_score": round(min(1.0, confidence * 0.85 + 0.15), 3),
            "requires_operator_verification": True,
            "rationale": "High-energy impulsive transient matches gunshot-like acoustic profile. Human verification required before operational escalation.",
        }
    if predicted_category in ["Vehicle sounds", "Footsteps"] and confidence >= 0.60:
        return {
            "risk_level": "HIGH" if confidence >= 0.80 else "MEDIUM",
            "severity": "WARNING",
            "risk_score": round(min(0.89, confidence * 0.75 + 0.10), 3),
            "requires_operator_verification": True,
            "rationale": f"Sustained {CATEGORY_DISPLAY_MAP.get(predicted_category, predicted_category).lower()} signature detected (peak {peak_dbfs:.1f} dBFS).",
        }
    if predicted_category == "Machinery":
        return {
            "risk_level": "LOW",
            "severity": "INFORMATION",
            "risk_score": round(confidence * 0.35, 3),
            "requires_operator_verification": False,
            "rationale": "Periodic harmonic hum consistent with generator or mechanical equipment.",
        }
    return {
        "risk_level": "LOW",
        "severity": "INFORMATION",
        "risk_score": round(confidence * 0.25, 3),
        "requires_operator_verification": False,
        "rationale": "Ambient/non-threat or unclassified acoustic profile.",
    }


class BaseAcousticModel(ABC):
    """Abstract base class for sound classification models."""
    @abstractmethod
    def predict(self, signal: np.ndarray, features: Dict[str, Any]) -> Dict[str, Any]:
        pass

class DemonstrationAcousticClassifier(BaseAcousticModel):
    """
    Explicitly labelled Demonstration Acoustic Classifier.
    Employs calibrated acoustic physics rule matching on temporal, spectral,
    and cepstral signatures. Clearly identifies its demonstration status without
    fabricating false model training statistics.
    """
    def __init__(self, confidence_threshold: float = 0.60):
        self.model_name = "Demonstration Acoustic Classifier v1.0 (Acoustic Signature Matcher)"
        self.confidence_threshold = confidence_threshold
        self.categories = settings.SUPPORTED_SOUND_CATEGORIES

    def predict(self, signal: np.ndarray, features: Dict[str, Any]) -> Dict[str, Any]:
        start_time = time.perf_counter()

        centroid = features.get("spectral_centroid", 1000.0)
        crest = features.get("crest_factor", 1.0)
        zcr = features.get("zero_crossing_rate", 0.05)
        peak_dbfs = features.get("peak_dbfs", -30.0)
        dom_freq = features.get("dominant_frequency_hz", 300.0)
        rolloff = features.get("spectral_rolloff", 2000.0)
        spectral_flatness = features.get("spectral_flatness", 0.0)

        # Confidence scores for each category based on acoustic physics profiles
        scores: Dict[str, float] = {cat: 0.10 for cat in self.categories}

        # 1. Gunshot: A strong impulse needs both a large crest factor and transient energy.
        if crest > 7.0 and peak_dbfs > -18.0 and zcr > 0.10 and (spectral_flatness > 0.6 or rolloff < 300.0):
            scores["Gunshot-like acoustic events"] = min(0.96, 0.65 + (crest / 15.0) * 0.25 + (1.0 + peak_dbfs / 30.0) * 0.1)

        # 2. Vehicle: Low dominant frequency (< 150 Hz), moderate crest (< 4.0), low centroid (< 700 Hz)
        if dom_freq < 180.0 and centroid < 850.0 and crest < 4.5 and peak_dbfs > -15.0:
            match = 0.55 + (1.0 - dom_freq / 200.0) * 0.25 + (1.0 - centroid / 900.0) * 0.15
            scores["Vehicle sounds"] = min(0.94, max(scores["Vehicle sounds"], match))

        # 3. Footsteps: Moderate crest (2.5 - 5.5), low to mid dominant frequency (60 - 250 Hz), moderate ZCR
        if 50.0 <= dom_freq <= 350.0 and 4.5 <= crest <= 20.0 and zcr < 0.12 and spectral_flatness < 0.5:
            match = 0.60 + (crest / 7.0) * 0.2 + (1.0 - zcr / 0.2) * 0.12
            scores["Footsteps"] = min(0.92, max(scores["Footsteps"], match))

        # 4. Human speech: Centroid between 400 - 2200 Hz, formant dominant peaks 200 - 900 Hz, moderate ZCR
        if 200.0 <= dom_freq <= 1800.0 and 500.0 <= centroid <= 2600.0 and 0.0 <= zcr <= 0.25 and 3.0 <= crest <= 8.0:
            match = 0.58 + (centroid / 3000.0) * 0.2 + (zcr * 2.0) * 0.1
            scores["Human speech"] = min(0.91, max(scores["Human speech"], match))

        # 5. Machinery: Strong harmonic tone (50Hz / 60Hz / motor hum), low crest (< 3.0), continuous energy
        if (abs(dom_freq - 50.0) < 15.0 or abs(dom_freq - 100.0) < 15.0 or abs(dom_freq - 720.0) < 40.0) and crest < 3.2:
            scores["Machinery"] = 0.88
        elif crest < 2.5 and rolloff < 1500.0:
            scores["Machinery"] = max(scores["Machinery"], 0.72)

        # 6. Natural environmental: Broadband ambience or low-level, slowly varying wind.
        if (
            (centroid > 1100.0 and spectral_flatness > 0.6 and crest < 6.0)
            or (peak_dbfs < -15.0 and crest > 3.0 and dom_freq < 350.0)
        ):
            match = 0.62 + (rolloff / 6000.0) * 0.2
            scores["Natural environmental sounds"] = min(0.89, max(scores["Natural environmental sounds"], match))

        # Find best prediction
        best_category = max(scores, key=scores.get)
        best_confidence = scores[best_category]

        # Apply confidence thresholding -> UNKNOWN if below threshold
        if best_confidence < self.confidence_threshold:
            predicted_category = "Unknown or unclassified audio"
            final_confidence = round(best_confidence, 3)
        else:
            predicted_category = best_category
            final_confidence = round(best_confidence, 3)

        elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        risk = assess_acoustic_risk(predicted_category, final_confidence, peak_dbfs)

        return {
            "predicted_category": predicted_category,
            "display_category": CATEGORY_DISPLAY_MAP.get(predicted_category, predicted_category),
            "confidence": final_confidence,
            "category_probabilities": {k: round(v, 3) for k, v in scores.items()},
            "processing_duration_ms": elapsed_ms,
            "model_name": self.model_name,
            "model_type": "CALIBRATED_DEMONSTRATION_ADAPTER",
            "is_threat_alert": predicted_category in ["Gunshot-like acoustic events", "Vehicle sounds"],
            "risk_assessment": risk,
            "pipeline_stages": [
                "Audio Input",
                "Preprocessing",
                "Feature Extraction",
                "AI Sound Classification",
                "Confidence Calculation",
                "Risk Assessment",
                "Alert Generation" if predicted_category in ["Gunshot-like acoustic events", "Vehicle sounds"] else "Event Logging",
            ],
            "disclaimer": "Calibrated physics demonstration classifier (no trained ML weights loaded). An acoustic classification result does not automatically establish that a real threat exists."
        }

class AIModelManager:
    """Manages active acoustic classification models and handles model switching."""
    def __init__(self):
        self.active_model: BaseAcousticModel = DemonstrationAcousticClassifier(
            confidence_threshold=settings.CONFIDENCE_THRESHOLD
        )
        self.custom_model_loaded: bool = False
        self.custom_model_path: Optional[str] = None

    def get_status(self) -> Dict[str, Any]:
        return {
            "active_model_name": getattr(self.active_model, "model_name", "Demonstration Classifier"),
            "model_type": "DEMONSTRATION_CLASSIFIER" if not self.custom_model_loaded else "CUSTOM_TRAINED",
            "confidence_threshold": settings.CONFIDENCE_THRESHOLD,
            "custom_model_loaded": self.custom_model_loaded,
            "supported_categories": settings.SUPPORTED_SOUND_CATEGORIES,
            "primary_categories": ["Environmental Sound", "Vehicle Sound", "Gunshot Sound"],
            "training_dataset_status": "No proprietary training dataset or trained ML/DL weights bundled. Using calibrated acoustic physics adapter.",
            "missing_components": [
                "Trained ML/DL classification model artifact (.pkl / .pt / .onnx)",
                "Labelled multi-environment border acoustic training & validation dataset"
            ],
            "operational_readiness": "READY"
        }

    def classify_audio(self, signal: np.ndarray, features: Dict[str, Any]) -> Dict[str, Any]:
        return self.active_model.predict(signal, features)

ai_manager = AIModelManager()
