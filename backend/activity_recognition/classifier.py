import json
import time
from collections import deque
from typing import Any, Deque, Dict, List, Optional, Tuple
import joblib
import numpy as np
import torch

from backend.core.config import settings
from backend.core.logging_config import logger
from ml.feature_extraction.pose_features import (
    ACTIVITIES,
    extract_sequence_tensor,
    extract_temporal_tabular_features,
)
from ml.training.lstm_model import TemporalActivityLSTM


class ActivityClassifierService:
    """
    Loads trained Random Forest and/or PyTorch Temporal LSTM classifiers and performs
    real temporal activity classification across the 8 target activities.
    Never returns fabricated predictions if trained weights are absent.
    """

    def __init__(self) -> None:
        self.rf_bundle: Optional[Dict[str, Any]] = None
        self.lstm_model: Optional[TemporalActivityLSTM] = None
        self.metadata: Dict[str, Any] = {}
        self.model_loaded: bool = False
        self.seq_len: int = settings.TEMPORAL_WINDOW_SIZE
        self.classes: List[str] = list(ACTIVITIES)

    def load_models(self) -> bool:
        rf_path = settings.MODEL_DIR / "rf_activity_model.joblib"
        lstm_path = settings.MODEL_DIR / "lstm_activity_model.pt"
        meta_path = settings.MODEL_DIR / "model_metadata.json"

        self.rf_bundle = None
        self.lstm_model = None
        self.metadata = {}
        self.model_loaded = False

        if meta_path.exists():
            try:
                self.metadata = json.loads(meta_path.read_text(encoding="utf-8"))
                self.seq_len = int(self.metadata.get("seq_len", settings.TEMPORAL_WINDOW_SIZE))
                self.classes = list(self.metadata.get("classes", ACTIVITIES))
            except Exception as exc:
                logger.warning(f"Failed to read model_metadata.json: {exc}")

        if rf_path.exists():
            try:
                self.rf_bundle = joblib.load(rf_path)
            except Exception as exc:
                logger.warning(f"Failed to load Random Forest model: {exc}")

        if lstm_path.exists():
            try:
                ckpt = torch.load(lstm_path, map_location="cpu", weights_only=True)
                model = TemporalActivityLSTM(
                    input_dim=int(ckpt["input_dim"]),
                    hidden_dim=int(ckpt["hidden_dim"]),
                    num_layers=int(ckpt["num_layers"]),
                    num_classes=int(ckpt["num_classes"]),
                )
                model.load_state_dict(ckpt["state_dict"])
                model.eval()
                self.lstm_model = model
            except Exception as exc:
                logger.warning(f"Failed to load PyTorch LSTM model: {exc}")

        self.model_loaded = (self.rf_bundle is not None) or (self.lstm_model is not None)
        if self.model_loaded:
            logger.info(
                f"ActivityClassifierService loaded: RF={self.rf_bundle is not None}, "
                f"LSTM={self.lstm_model is not None}, version={self.metadata.get('model_version')}"
            )
        else:
            logger.warning("No trained activity model weights found in ml/saved_models/.")
        return self.model_loaded

    @property
    def model_name(self) -> Optional[str]:
        return self.metadata.get("model_name") if self.model_loaded else None

    @property
    def model_version(self) -> Optional[str]:
        return self.metadata.get("model_version") if self.model_loaded else None

    def predict(
        self,
        landmark_buffer: Deque[np.ndarray],
        prob_buffer: Optional[Deque[np.ndarray]] = None,
        confidence_threshold: float = 0.55,
        landmark_threshold: float = 0.50,
        smoothing_window: int = 8,
        model_type: str = "ensemble",
        mean_visibility: float = 1.0,
    ) -> Dict[str, Any]:
        """
        Classify activity over a temporal buffer of pose landmarks.
        Applies temporal probability smoothing and confidence gating -> 'Unknown / Uncertain'.
        """
        t0 = time.perf_counter()

        if not self.model_loaded:
            return {
                "activity": "Unknown / Uncertain",
                "raw_activity": "Model Not Trained",
                "confidence": 0.0,
                "status": "model_unavailable",
                "top_predictions": [],
                "inference_ms": 0.0,
            }

        if len(landmark_buffer) == 0 or mean_visibility < landmark_threshold:
            return {
                "activity": "Unknown / Uncertain",
                "raw_activity": "Low Visibility",
                "confidence": 0.0,
                "status": "low_visibility",
                "top_predictions": [],
                "inference_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            }

        seq_arr = np.stack(list(landmark_buffer)[-self.seq_len :], axis=0)

        probs_sources: List[np.ndarray] = []

        if model_type in {"random_forest", "ensemble"} and self.rf_bundle is not None:
            tab_feat = extract_temporal_tabular_features(seq_arr, target_len=self.seq_len).reshape(1, -1)
            tab_scaled = self.rf_bundle["scaler"].transform(tab_feat)
            rf_probs = self.rf_bundle["model"].predict_proba(tab_scaled)[0]
            probs_sources.append(rf_probs.astype(np.float32))

        if model_type in {"lstm", "ensemble"} and self.lstm_model is not None:
            seq_tensor = extract_sequence_tensor(seq_arr, target_len=self.seq_len)
            with torch.no_grad():
                logits = self.lstm_model(torch.from_numpy(seq_tensor).unsqueeze(0).float())
                lstm_probs = torch.softmax(logits, dim=-1).squeeze(0).numpy()
            probs_sources.append(lstm_probs.astype(np.float32))

        if not probs_sources:
            return {
                "activity": "Unknown / Uncertain",
                "raw_activity": "Model Unavailable",
                "confidence": 0.0,
                "status": "model_unavailable",
                "top_predictions": [],
                "inference_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            }

        raw_probs = np.mean(probs_sources, axis=0)

        if prob_buffer is not None:
            prob_buffer.append(raw_probs)
            recent = list(prob_buffer)[-max(1, smoothing_window) :]
            # Exponentially weighted temporal smoothing favors recent frames while rejecting 1-frame spikes
            weights = np.linspace(0.5, 1.0, num=len(recent), dtype=np.float32)
            weights /= np.sum(weights)
            smoothed_probs = np.tensordot(weights, np.stack(recent, axis=0), axes=(0, 0))
        else:
            smoothed_probs = raw_probs

        top_indices = np.argsort(smoothed_probs)[::-1][:3]
        top_predictions = [
            {"activity": self.classes[int(idx)], "confidence": round(float(smoothed_probs[int(idx)]), 4)}
            for idx in top_indices
        ]

        best_idx = int(top_indices[0])
        best_activity = self.classes[best_idx]
        best_conf = float(smoothed_probs[best_idx])

        is_uncertain = best_conf < confidence_threshold
        final_activity = "Unknown / Uncertain" if is_uncertain else best_activity
        status = "uncertain" if is_uncertain else "classified"
        if len(landmark_buffer) < min(5, self.seq_len):
            status = "warming_up" if not is_uncertain else "uncertain"

        inference_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return {
            "activity": final_activity,
            "raw_activity": best_activity,
            "confidence": round(best_conf, 4),
            "status": status,
            "top_predictions": top_predictions,
            "inference_ms": inference_ms,
        }


activity_classifier_service = ActivityClassifierService()
