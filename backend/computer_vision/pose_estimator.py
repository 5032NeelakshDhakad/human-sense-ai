import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import cv2
import httpx
import numpy as np

from backend.core.config import settings
from backend.core.logging_config import logger
from backend.computer_vision.geometry import (
    compute_body_center,
    compute_bounding_box,
    extract_joint_angles,
    classify_posture,
)

POSE_LANDMARKER_URLS = {
    "lite": "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
    "full": "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task",
}


@dataclass
class DetectedPose:
    landmarks: np.ndarray  # shape (33, 4): x, y, z, visibility
    body_center: Tuple[float, float]
    bbox: Dict[str, float]
    joint_angles: Dict[str, Any]
    posture: str


class PoseEstimatorService:
    """
    MediaPipe Pose Landmarker wrapper supporting single-person and multi-person pose estimation.
    Uses `mediapipe.tasks.python.vision.PoseLandmarker` when `.task` model is available,
    or falls back to `mediapipe.solutions.pose.Pose` for single-person detection.
    """

    def __init__(self) -> None:
        self.backend_mode: str = "initializing"
        self.model_ready: bool = False
        self.detail: str = "Not initialized"
        self.multi_person_supported: bool = False
        self._mp = None
        self._task_landmarker = None
        self._solutions_pose = None
        self._model_path: Optional[Path] = None

    def initialize(self) -> None:
        if self.model_ready:
            return
        try:
            import mediapipe as mp
            self._mp = mp
        except Exception as exc:
            self.backend_mode = "unavailable"
            self.model_ready = False
            self.detail = f"MediaPipe import failed: {exc}"
            logger.error(self.detail)
            return

        # Try MediaPipe Tasks PoseLandmarker (supports num_poses up to 4)
        model_path = self._ensure_task_model()
        if model_path and model_path.exists():
            try:
                from mediapipe.tasks import python as mp_tasks
                from mediapipe.tasks.python import vision

                base_options = mp_tasks.BaseOptions(model_asset_path=str(model_path))
                options = vision.PoseLandmarkerOptions(
                    base_options=base_options,
                    running_mode=vision.RunningMode.IMAGE,
                    num_poses=4,
                    min_pose_detection_confidence=0.45,
                    min_pose_presence_confidence=0.45,
                    min_tracking_confidence=0.45,
                )
                self._task_landmarker = vision.PoseLandmarker.create_from_options(options)

                self._model_path = model_path
                self.backend_mode = "mediapipe_pose_landmarker"
                self.model_ready = True
                self.multi_person_supported = True
                self.detail = f"MediaPipe PoseLandmarker active ({model_path.name}, single & multi-pose up to 4)"
                logger.info(self.detail)
                return
            except Exception as exc:
                logger.warning(f"MediaPipe Tasks PoseLandmarker init failed: {exc}")

        # Fallback to legacy mp.solutions.pose (single-person only)
        if hasattr(self._mp, "solutions") and hasattr(self._mp.solutions, "pose"):
            try:
                self._solutions_pose = self._mp.solutions.pose.Pose(
                    static_image_mode=False,
                    model_complexity=1,
                    smooth_landmarks=True,
                    min_detection_confidence=0.5,
                    min_tracking_confidence=0.5,
                )
                self.backend_mode = "mediapipe_solutions_pose"
                self.model_ready = True
                self.multi_person_supported = False
                self.detail = "MediaPipe Solutions Pose active (single-person mode only; .task model unavailable)"
                logger.info(self.detail)
                return
            except Exception as exc:
                logger.warning(f"MediaPipe solutions pose init failed: {exc}")

        self.backend_mode = "unavailable"
        self.model_ready = False
        self.multi_person_supported = False
        self.detail = (
            "MediaPipe PoseLandmarker model file missing and legacy solutions API unavailable. "
            "Place pose_landmarker_lite.task in storage/mediapipe_models/."
        )
        logger.error(self.detail)

    def _ensure_task_model(self) -> Optional[Path]:
        variant = settings.MEDIAPIPE_MODEL_VARIANT.lower()
        if variant not in POSE_LANDMARKER_URLS:
            variant = "lite"
        filename = f"pose_landmarker_{variant}.task"
        target_path = settings.MEDIAPIPE_MODEL_DIR / filename

        if target_path.exists() and target_path.stat().st_size > 100_000:
            return target_path

        # Fallback to bundled model copy inside ml/mediapipe_models if storage/ is mounted empty
        bundled_path = settings.MODEL_DIR.parent / "mediapipe_models" / filename
        if bundled_path.exists() and bundled_path.stat().st_size > 100_000:
            return bundled_path

        if not settings.ALLOW_MODEL_DOWNLOAD:
            return None

        url = POSE_LANDMARKER_URLS[variant]
        logger.info(f"Downloading MediaPipe PoseLandmarker model ({variant}) from {url}...")
        try:
            with httpx.Client(timeout=10.0, follow_redirects=True) as client:
                resp = client.get(url)
                resp.raise_for_status()
                target_path.write_bytes(resp.content)
            logger.info(f"Downloaded {filename} ({target_path.stat().st_size} bytes)")
            return target_path
        except Exception as exc:
            logger.warning(f"Could not download MediaPipe task model: {exc}")
            return None

    def estimate_poses(
        self,
        frame_bgr: np.ndarray,
        multi_person: bool = False,
        landmark_threshold: float = 0.5,
    ) -> Tuple[List[DetectedPose], float]:
        """
        Run pose estimation on a BGR frame.
        Returns (list of DetectedPose, pose_inference_ms).
        """
        if not self.model_ready or frame_bgr is None or frame_bgr.size == 0:
            return [], 0.0

        t0 = time.perf_counter()
        rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        poses: List[DetectedPose] = []

        if self.backend_mode == "mediapipe_pose_landmarker" and self._task_landmarker is not None:
            mp_image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=rgb)
            result = self._task_landmarker.detect(mp_image)
            if result and result.pose_landmarks:
                pose_list = result.pose_landmarks if multi_person else result.pose_landmarks[:1]
                for pose_lms in pose_list:
                    arr = np.array(
                        [[lm.x, lm.y, lm.z, getattr(lm, "visibility", 1.0)] for lm in pose_lms],
                        dtype=np.float32,
                    )
                    poses.append(self._build_detected_pose(arr, landmark_threshold))

        elif self.backend_mode == "mediapipe_solutions_pose" and self._solutions_pose is not None:
            result = self._solutions_pose.process(rgb)
            if result and result.pose_landmarks:
                arr = np.array(
                    [[lm.x, lm.y, lm.z, lm.visibility] for lm in result.pose_landmarks.landmark],
                    dtype=np.float32,
                )
                poses.append(self._build_detected_pose(arr, landmark_threshold))

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return poses, elapsed_ms

    @staticmethod
    def _build_detected_pose(arr: np.ndarray, landmark_threshold: float) -> DetectedPose:
        center = compute_body_center(arr)
        bbox = compute_bounding_box(arr, visibility_threshold=max(0.2, landmark_threshold * 0.6))
        angles = extract_joint_angles(arr, visibility_threshold=landmark_threshold)
        posture = classify_posture(angles, arr)
        return DetectedPose(
            landmarks=arr,
            body_center=center,
            bbox=bbox,
            joint_angles=angles,
            posture=posture,
        )

    def close(self) -> None:
        for obj in [self._task_landmarker, self._solutions_pose]:
            if obj is not None and hasattr(obj, "close"):
                try:
                    obj.close()
                except Exception:
                    pass
        self._task_landmarker = None
        self._solutions_pose = None
        self.model_ready = False


pose_estimator_service = PoseEstimatorService()
