from typing import List, Tuple
import numpy as np

from backend.computer_vision.geometry import (
    NOSE,
    LEFT_SHOULDER,
    RIGHT_SHOULDER,
    LEFT_ELBOW,
    RIGHT_ELBOW,
    LEFT_WRIST,
    RIGHT_WRIST,
    LEFT_HIP,
    RIGHT_HIP,
    LEFT_KNEE,
    RIGHT_KNEE,
    LEFT_ANKLE,
    RIGHT_ANKLE,
    calculate_angle_3pt,
    calculate_inclination_angle,
)

ACTIVITIES: List[str] = [
    "Walking",
    "Running",
    "Jumping",
    "Sitting",
    "Standing",
    "Waving",
    "Clapping",
    "Bending",
]

FEATURE_JOINTS: List[int] = [
    NOSE,
    LEFT_SHOULDER,
    RIGHT_SHOULDER,
    LEFT_ELBOW,
    RIGHT_ELBOW,
    LEFT_WRIST,
    RIGHT_WRIST,
    LEFT_HIP,
    RIGHT_HIP,
    LEFT_KNEE,
    RIGHT_KNEE,
    LEFT_ANKLE,
    RIGHT_ANKLE,
]

FRAME_FEATURE_DIM = 42


def pad_or_trim_sequence(sequence: np.ndarray, target_len: int = 15) -> np.ndarray:
    """
    Ensure sequence has shape (target_len, 33, 4).
    If shorter, pads at the beginning with the earliest frame; if longer, takes the most recent target_len frames.
    """
    if len(sequence) == 0:
        return np.zeros((target_len, 33, 4), dtype=np.float32)
    if len(sequence) >= target_len:
        return sequence[-target_len:].astype(np.float32)
    pad_count = target_len - len(sequence)
    pad_frames = np.repeat(sequence[:1], pad_count, axis=0)
    return np.concatenate([pad_frames, sequence], axis=0).astype(np.float32)


def extract_frame_features(landmarks: np.ndarray) -> np.ndarray:
    """
    Extract 42 scale- and translation-invariant biomechanical features from a single (33, 4) pose frame.
    """
    lm = landmarks
    hip_mid = 0.5 * (lm[LEFT_HIP, :2] + lm[RIGHT_HIP, :2])
    shoulder_mid = 0.5 * (lm[LEFT_SHOULDER, :2] + lm[RIGHT_SHOULDER, :2])
    ankle_mid = 0.5 * (lm[LEFT_ANKLE, :2] + lm[RIGHT_ANKLE, :2])
    knee_mid = 0.5 * (lm[LEFT_KNEE, :2] + lm[RIGHT_KNEE, :2])

    torso_len = float(np.linalg.norm(shoulder_mid - hip_mid))
    torso_len = max(torso_len, 0.05)

    # 13 joints * 2 = 26 normalized coordinates
    norm_coords = []
    for idx in FEATURE_JOINTS:
        rel = (lm[idx, :2] - hip_mid) / torso_len
        norm_coords.extend([float(rel[0]), float(rel[1])])

    # 8 joint angles normalized to [0, 1]
    def _pt(i: int) -> Tuple[float, float]:
        return (float(lm[i, 0]), float(lm[i, 1]))

    left_elbow = calculate_angle_3pt(_pt(LEFT_SHOULDER), _pt(LEFT_ELBOW), _pt(LEFT_WRIST)) / 180.0
    right_elbow = calculate_angle_3pt(_pt(RIGHT_SHOULDER), _pt(RIGHT_ELBOW), _pt(RIGHT_WRIST)) / 180.0
    left_shoulder = calculate_angle_3pt(_pt(LEFT_HIP), _pt(LEFT_SHOULDER), _pt(LEFT_ELBOW)) / 180.0
    right_shoulder = calculate_angle_3pt(_pt(RIGHT_HIP), _pt(RIGHT_SHOULDER), _pt(RIGHT_ELBOW)) / 180.0
    left_knee = calculate_angle_3pt(_pt(LEFT_HIP), _pt(LEFT_KNEE), _pt(LEFT_ANKLE)) / 180.0
    right_knee = calculate_angle_3pt(_pt(RIGHT_HIP), _pt(RIGHT_KNEE), _pt(RIGHT_ANKLE)) / 180.0
    left_hip = calculate_angle_3pt(_pt(LEFT_SHOULDER), _pt(LEFT_HIP), _pt(LEFT_KNEE)) / 180.0
    right_hip = calculate_angle_3pt(_pt(RIGHT_SHOULDER), _pt(RIGHT_HIP), _pt(RIGHT_KNEE)) / 180.0
    hip_angle = 0.5 * (left_hip + right_hip)
    inclination = calculate_inclination_angle(
        (float(hip_mid[0]), float(hip_mid[1])),
        (float(shoulder_mid[0]), float(shoulder_mid[1])),
    ) / 180.0

    # 8 kinematic invariants
    wrist_dist = float(np.linalg.norm(lm[LEFT_WRIST, :2] - lm[RIGHT_WRIST, :2])) / torso_len
    left_wrist_above = float(shoulder_mid[1] - lm[LEFT_WRIST, 1]) / torso_len
    right_wrist_above = float(shoulder_mid[1] - lm[RIGHT_WRIST, 1]) / torso_len
    hip_height_ratio = float(ankle_mid[1] - hip_mid[1]) / torso_len
    knee_to_hip_y = float(knee_mid[1] - hip_mid[1]) / torso_len
    ankle_spread_x = abs(float(lm[LEFT_ANKLE, 0] - lm[RIGHT_ANKLE, 0])) / torso_len
    hip_y_norm = float(hip_mid[1])
    ankle_y_norm = float(ankle_mid[1])

    features = np.array(
        norm_coords
        + [
            left_elbow,
            right_elbow,
            left_shoulder,
            right_shoulder,
            left_knee,
            right_knee,
            hip_angle,
            inclination,
            wrist_dist,
            left_wrist_above,
            right_wrist_above,
            hip_height_ratio,
            knee_to_hip_y,
            ankle_spread_x,
            hip_y_norm,
            ankle_y_norm,
        ],
        dtype=np.float32,
    )
    return np.nan_to_num(features, nan=0.0, posinf=3.0, neginf=-3.0)


def extract_sequence_tensor(sequence: np.ndarray, target_len: int = 15) -> np.ndarray:
    """Return (target_len, 42) sequence features for LSTM / temporal models."""
    padded = pad_or_trim_sequence(sequence, target_len=target_len)
    frame_feats = np.stack([extract_frame_features(f) for f in padded], axis=0)
    return frame_feats


def _oscillation_rate(series: np.ndarray) -> float:
    if len(series) < 3:
        return 0.0
    centered = series - np.mean(series)
    if np.std(centered) < 1e-4:
        return 0.0
    signs = np.sign(centered)
    crossings = np.sum(np.abs(np.diff(signs)) > 0)
    return float(crossings) / max(1, len(series) - 1)


def extract_temporal_tabular_features(sequence: np.ndarray, target_len: int = 15) -> np.ndarray:
    """
    Aggregate a temporal sequence of pose frames into a fixed-length feature vector
    for Random Forest / Gradient Boosting classifiers.
    """
    seq_feats = extract_sequence_tensor(sequence, target_len=target_len)  # (T, 42)
    diffs = np.diff(seq_feats, axis=0)  # (T-1, 42)
    abs_diffs = np.abs(diffs)

    mean_feats = np.mean(seq_feats, axis=0)
    std_feats = np.std(seq_feats, axis=0)
    mean_vel = np.mean(abs_diffs, axis=0)

    # Indices 26..41 are the 8 angles + 8 kinematic invariants
    key_slice = seq_feats[:, 26:]
    key_min = np.min(key_slice, axis=0)
    key_max = np.max(key_slice, axis=0)
    key_max_vel = np.max(abs_diffs[:, 26:], axis=0)
    key_range = key_max - key_min

    # Oscillation features for clapping (idx 34: wrist_dist), waving (35, 36), gait (39: ankle_spread_x), jump (40: hip_y)
    osc_feats = np.array(
        [
            _oscillation_rate(seq_feats[:, 34]),
            _oscillation_rate(seq_feats[:, 35]),
            _oscillation_rate(seq_feats[:, 36]),
            _oscillation_rate(seq_feats[:, 39]),
            _oscillation_rate(seq_feats[:, 40]),
        ],
        dtype=np.float32,
    )

    # Net vertical displacement (start vs peak vs end) for jumping/sitting/bending
    hip_y_series = seq_feats[:, 40]
    ankle_y_series = seq_feats[:, 41]
    vert_dynamics = np.array(
        [
            float(np.min(hip_y_series) - np.mean(hip_y_series)),
            float(np.max(hip_y_series) - np.min(hip_y_series)),
            float(np.max(ankle_y_series) - np.min(ankle_y_series)),
        ],
        dtype=np.float32,
    )

    combined = np.concatenate(
        [
            mean_feats,
            std_feats,
            mean_vel,
            key_min,
            key_max,
            key_max_vel,
            key_range,
            osc_feats,
            vert_dynamics,
        ],
        axis=0,
    ).astype(np.float32)
    return np.nan_to_num(combined, nan=0.0, posinf=5.0, neginf=-5.0)
