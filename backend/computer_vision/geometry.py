import math
from typing import Any, Dict, List, Optional, Tuple
import numpy as np


# MediaPipe Pose 33-landmark index constants
NOSE = 0
LEFT_EYE = 2
RIGHT_EYE = 5
LEFT_EAR = 7
RIGHT_EAR = 8
LEFT_SHOULDER = 11
RIGHT_SHOULDER = 12
LEFT_ELBOW = 13
RIGHT_ELBOW = 14
LEFT_WRIST = 15
RIGHT_WRIST = 16
LEFT_HIP = 23
RIGHT_HIP = 24
LEFT_KNEE = 25
RIGHT_KNEE = 26
LEFT_ANKLE = 27
RIGHT_ANKLE = 28

POSE_CONNECTIONS: List[Tuple[int, int]] = [
    (0, 2), (2, 7), (0, 5), (5, 8),
    (11, 12),
    (11, 13), (13, 15),
    (12, 14), (14, 16),
    (11, 23), (12, 24),
    (23, 24),
    (23, 25), (25, 27), (27, 29), (27, 31), (29, 31),
    (24, 26), (26, 28), (28, 30), (28, 32), (30, 32),
]

KEY_LANDMARK_INDICES: List[int] = [
    NOSE, LEFT_EYE, RIGHT_EYE, LEFT_EAR, RIGHT_EAR,
    LEFT_SHOULDER, RIGHT_SHOULDER,
    LEFT_ELBOW, RIGHT_ELBOW,
    LEFT_WRIST, RIGHT_WRIST,
    LEFT_HIP, RIGHT_HIP,
    LEFT_KNEE, RIGHT_KNEE,
    LEFT_ANKLE, RIGHT_ANKLE,
]


def calculate_angle_3pt(
    a: Tuple[float, float],
    b: Tuple[float, float],
    c: Tuple[float, float],
) -> float:
    """
    Calculate the interior joint angle at vertex b formed by points a-b-c in degrees [0, 180].
    Uses vector geometry and atan2 for numerical stability.
    """
    ba_x = a[0] - b[0]
    ba_y = a[1] - b[1]
    bc_x = c[0] - b[0]
    bc_y = c[1] - b[1]

    norm_ba = math.hypot(ba_x, ba_y)
    norm_bc = math.hypot(bc_x, bc_y)
    if norm_ba < 1e-6 or norm_bc < 1e-6:
        return 0.0

    angle_ba = math.atan2(ba_y, ba_x)
    angle_bc = math.atan2(bc_y, bc_x)
    diff = abs(angle_ba - angle_bc)
    if diff > math.pi:
        diff = 2.0 * math.pi - diff
    return round(math.degrees(diff), 2)


def calculate_inclination_angle(
    hip_mid: Tuple[float, float],
    shoulder_mid: Tuple[float, float],
) -> float:
    """
    Calculate torso inclination relative to the vertical upright axis (0 deg = upright, 90 deg = horizontal).
    In image coordinates, y increases downward so upright torso points toward negative y.
    """
    dx = shoulder_mid[0] - hip_mid[0]
    dy = hip_mid[1] - shoulder_mid[1]  # positive when shoulders are above hips
    if math.hypot(dx, dy) < 1e-6:
        return 0.0
    angle_rad = math.atan2(abs(dx), max(dy, 1e-6) if dy >= 0 else dy)
    return round(min(180.0, abs(math.degrees(angle_rad))), 2)


def compute_body_center(landmarks: np.ndarray) -> Tuple[float, float]:
    """Compute normalized (x, y) body center from torso landmarks (shoulders + hips)."""
    torso_pts = landmarks[[LEFT_SHOULDER, RIGHT_SHOULDER, LEFT_HIP, RIGHT_HIP], :2]
    center = np.mean(torso_pts, axis=0)
    return (round(float(center[0]), 4), round(float(center[1]), 4))


def compute_bounding_box(
    landmarks: np.ndarray,
    visibility_threshold: float = 0.3,
    padding: float = 0.04,
) -> Dict[str, float]:
    """Compute normalized [0..1] bounding box around visible landmarks."""
    vis = landmarks[:, 3] >= visibility_threshold
    pts = landmarks[vis, :2] if np.any(vis) else landmarks[:, :2]
    x_min = max(0.0, float(np.min(pts[:, 0])) - padding)
    y_min = max(0.0, float(np.min(pts[:, 1])) - padding)
    x_max = min(1.0, float(np.max(pts[:, 0])) + padding)
    y_max = min(1.0, float(np.max(pts[:, 1])) + padding)
    return {
        "x_min": round(x_min, 4),
        "y_min": round(y_min, 4),
        "x_max": round(x_max, 4),
        "y_max": round(y_max, 4),
        "width": round(max(0.0, x_max - x_min), 4),
        "height": round(max(0.0, y_max - y_min), 4),
    }


def _pt(landmarks: np.ndarray, idx: int) -> Tuple[float, float]:
    return (float(landmarks[idx, 0]), float(landmarks[idx, 1]))


def _vis_ok(landmarks: np.ndarray, indices: List[int], threshold: float) -> bool:
    return all(float(landmarks[i, 3]) >= threshold for i in indices)


def extract_joint_angles(
    landmarks: np.ndarray,
    visibility_threshold: float = 0.45,
) -> Dict[str, Any]:
    """
    Extract all 8 required joint angles plus reliability flags and warnings.
    landmarks shape: (33, 4) -> [x, y, z, visibility]
    """
    warnings: List[str] = []

    left_elbow = calculate_angle_3pt(
        _pt(landmarks, LEFT_SHOULDER), _pt(landmarks, LEFT_ELBOW), _pt(landmarks, LEFT_WRIST)
    )
    if not _vis_ok(landmarks, [LEFT_SHOULDER, LEFT_ELBOW, LEFT_WRIST], visibility_threshold):
        warnings.append("Left arm landmarks have low visibility")

    right_elbow = calculate_angle_3pt(
        _pt(landmarks, RIGHT_SHOULDER), _pt(landmarks, RIGHT_ELBOW), _pt(landmarks, RIGHT_WRIST)
    )
    if not _vis_ok(landmarks, [RIGHT_SHOULDER, RIGHT_ELBOW, RIGHT_WRIST], visibility_threshold):
        warnings.append("Right arm landmarks have low visibility")

    left_shoulder = calculate_angle_3pt(
        _pt(landmarks, LEFT_HIP), _pt(landmarks, LEFT_SHOULDER), _pt(landmarks, LEFT_ELBOW)
    )
    right_shoulder = calculate_angle_3pt(
        _pt(landmarks, RIGHT_HIP), _pt(landmarks, RIGHT_SHOULDER), _pt(landmarks, RIGHT_ELBOW)
    )

    left_knee = calculate_angle_3pt(
        _pt(landmarks, LEFT_HIP), _pt(landmarks, LEFT_KNEE), _pt(landmarks, LEFT_ANKLE)
    )
    if not _vis_ok(landmarks, [LEFT_HIP, LEFT_KNEE, LEFT_ANKLE], visibility_threshold):
        warnings.append("Left leg landmarks have low visibility")

    right_knee = calculate_angle_3pt(
        _pt(landmarks, RIGHT_HIP), _pt(landmarks, RIGHT_KNEE), _pt(landmarks, RIGHT_ANKLE)
    )
    if not _vis_ok(landmarks, [RIGHT_HIP, RIGHT_KNEE, RIGHT_ANKLE], visibility_threshold):
        warnings.append("Right leg landmarks have low visibility")

    left_hip_angle = calculate_angle_3pt(
        _pt(landmarks, LEFT_SHOULDER), _pt(landmarks, LEFT_HIP), _pt(landmarks, LEFT_KNEE)
    )
    right_hip_angle = calculate_angle_3pt(
        _pt(landmarks, RIGHT_SHOULDER), _pt(landmarks, RIGHT_HIP), _pt(landmarks, RIGHT_KNEE)
    )
    hip_angle = round((left_hip_angle + right_hip_angle) / 2.0, 2)

    hip_mid = (
        (float(landmarks[LEFT_HIP, 0]) + float(landmarks[RIGHT_HIP, 0])) / 2.0,
        (float(landmarks[LEFT_HIP, 1]) + float(landmarks[RIGHT_HIP, 1])) / 2.0,
    )
    shoulder_mid = (
        (float(landmarks[LEFT_SHOULDER, 0]) + float(landmarks[RIGHT_SHOULDER, 0])) / 2.0,
        (float(landmarks[LEFT_SHOULDER, 1]) + float(landmarks[RIGHT_SHOULDER, 1])) / 2.0,
    )
    body_inclination = calculate_inclination_angle(hip_mid, shoulder_mid)

    mean_vis = float(np.mean(landmarks[KEY_LANDMARK_INDICES, 3]))
    reliable = mean_vis >= visibility_threshold

    return {
        "left_elbow": left_elbow,
        "right_elbow": right_elbow,
        "left_shoulder": left_shoulder,
        "right_shoulder": right_shoulder,
        "left_knee": left_knee,
        "right_knee": right_knee,
        "hip_angle": hip_angle,
        "body_inclination": body_inclination,
        "mean_visibility": round(mean_vis, 3),
        "reliable": reliable,
        "warnings": warnings,
    }


def classify_posture(joint_angles: Dict[str, Any], landmarks: np.ndarray) -> str:
    """Derive geometric body posture classification from joint angles and landmark geometry."""
    if not joint_angles.get("reliable", False):
        return "Uncertain (Low Visibility)"

    inclination = joint_angles.get("body_inclination", 0.0)
    hip_angle = joint_angles.get("hip_angle", 180.0)
    avg_knee = (joint_angles.get("left_knee", 180.0) + joint_angles.get("right_knee", 180.0)) / 2.0

    hip_y = (float(landmarks[LEFT_HIP, 1]) + float(landmarks[RIGHT_HIP, 1])) / 2.0
    knee_y = (float(landmarks[LEFT_KNEE, 1]) + float(landmarks[RIGHT_KNEE, 1])) / 2.0
    ankle_y = (float(landmarks[LEFT_ANKLE, 1]) + float(landmarks[RIGHT_ANKLE, 1])) / 2.0
    shoulder_y = (float(landmarks[LEFT_SHOULDER, 1]) + float(landmarks[RIGHT_SHOULDER, 1])) / 2.0

    torso_len = max(abs(hip_y - shoulder_y), 1e-4)
    hip_to_knee_y = abs(knee_y - hip_y) / torso_len

    # Use ankle-to-hip span to detect front-view forward bend where shoulder-hip vertical span foreshortens
    leg_span = max(abs(ankle_y - hip_y), 1e-4)
    torso_to_leg_ratio = abs(hip_y - shoulder_y) / leg_span

    if inclination > 26.0 or (torso_to_leg_ratio < 0.25 and avg_knee > 125.0):
        return "Forward Lean / Bent"
    if avg_knee < 128.0 and hip_angle < 132.0 and hip_to_knee_y < 0.65:
        return "Seated / Flexed"
    if avg_knee < 145.0 or (abs(ankle_y - knee_y) / torso_len) < 0.45:
        return "Dynamic / Semi-Flexed"
    return "Upright"
