import math
from collections import deque
import numpy as np

from backend.analytics.behaviour_engine import compute_session_analytics
from backend.analytics.temporal_engine import build_temporal_timeline_and_transitions
from backend.computer_vision.geometry import (
    calculate_angle_3pt,
    calculate_inclination_angle,
    classify_posture,
    extract_joint_angles,
)
from backend.computer_vision.pose_estimator import DetectedPose
from backend.computer_vision.tracker import MultiPersonTracker
from ml.datasets.biomechanical_generator import generate_activity_sequence
from ml.feature_extraction.pose_features import (
    ACTIVITIES,
    FRAME_FEATURE_DIM,
    extract_sequence_tensor,
    extract_temporal_tabular_features,
)


def test_calculate_angle_3pt_geometry():
    # Right angle at origin (1,0) - (0,0) - (0,1)
    assert math.isclose(calculate_angle_3pt((1.0, 0.0), (0.0, 0.0), (0.0, 1.0)), 90.0, abs_tol=1e-2)
    # Straight line (-1,0) - (0,0) - (1,0)
    assert math.isclose(calculate_angle_3pt((-1.0, 0.0), (0.0, 0.0), (1.0, 0.0)), 180.0, abs_tol=1e-2)
    # Folded back (1,0) - (0,0) - (1,0)
    assert math.isclose(calculate_angle_3pt((1.0, 0.0), (0.0, 0.0), (1.0, 0.0)), 0.0, abs_tol=1e-2)


def test_calculate_inclination_angle():
    # Upright torso: hip=(0.5, 0.7), shoulder=(0.5, 0.4) -> 0 degrees
    assert math.isclose(calculate_inclination_angle((0.5, 0.7), (0.5, 0.4)), 0.0, abs_tol=1e-2)
    # Forward bent 45 degrees: dx=0.2, dy=0.2 -> 45 degrees
    assert math.isclose(calculate_inclination_angle((0.5, 0.7), (0.7, 0.5)), 45.0, abs_tol=1e-2)


def test_extract_joint_angles_and_posture():
    rng = np.random.default_rng(7)
    standing_seq = generate_activity_sequence("Standing", rng=rng, seq_len=5)
    angles_standing = extract_joint_angles(standing_seq[0], visibility_threshold=0.5)
    assert angles_standing["reliable"] is True
    assert angles_standing["left_knee"] > 155.0
    assert angles_standing["body_inclination"] < 15.0
    assert classify_posture(angles_standing, standing_seq[0]) == "Upright"

    bending_seq = generate_activity_sequence("Bending", rng=rng, seq_len=5)
    angles_bending = extract_joint_angles(bending_seq[0], visibility_threshold=0.5)
    assert angles_bending["body_inclination"] > 25.0
    assert angles_bending["hip_angle"] < 155.0
    assert classify_posture(angles_bending, bending_seq[0]) == "Forward Lean / Bent"


def test_low_visibility_warning():
    lm = np.zeros((33, 4), dtype=np.float32)
    lm[:, 3] = 0.1
    angles = extract_joint_angles(lm, visibility_threshold=0.5)
    assert angles["reliable"] is False
    assert len(angles["warnings"]) >= 1
    assert classify_posture(angles, lm).startswith("Uncertain")


def test_feature_extraction_shapes():
    rng = np.random.default_rng(11)
    for act in ACTIVITIES:
        seq = generate_activity_sequence(act, rng=rng, seq_len=15)
        seq_tensor = extract_sequence_tensor(seq, target_len=15)
        tab_vec = extract_temporal_tabular_features(seq, target_len=15)
        assert seq_tensor.shape == (15, FRAME_FEATURE_DIM)
        assert tab_vec.ndim == 1 and tab_vec.shape[0] > 150
        assert np.all(np.isfinite(seq_tensor))
        assert np.all(np.isfinite(tab_vec))


def test_temporal_timeline_and_transitions():
    events = [
        {"person_id": 1, "timestamp_sec": 0.0, "frame_index": 0, "activity": "Standing", "confidence": 0.9, "joint_angles": {"left_elbow": 165}, "body_center": {"x": 0.5, "y": 0.5}, "movement_intensity": 0.01},
        {"person_id": 1, "timestamp_sec": 0.5, "frame_index": 5, "activity": "Standing", "confidence": 0.92, "joint_angles": {"left_elbow": 165}, "body_center": {"x": 0.5, "y": 0.5}, "movement_intensity": 0.01},
        {"person_id": 1, "timestamp_sec": 1.0, "frame_index": 10, "activity": "Walking", "confidence": 0.85, "joint_angles": {"left_elbow": 140}, "body_center": {"x": 0.55, "y": 0.5}, "movement_intensity": 0.05},
        {"person_id": 1, "timestamp_sec": 1.5, "frame_index": 15, "activity": "Walking", "confidence": 0.88, "joint_angles": {"left_elbow": 135}, "body_center": {"x": 0.60, "y": 0.5}, "movement_intensity": 0.06},
    ]
    temporal = build_temporal_timeline_and_transitions(events, min_segment_events=2)
    assert len(temporal["timeline_segments"]) == 2
    assert len(temporal["transitions"]) == 1
    assert temporal["transitions"][0]["label"] == "Standing -> Walking"

    analytics = compute_session_analytics(
        events=events,
        timeline_segments=temporal["timeline_segments"],
        transitions=temporal["transitions"],
        activity_durations=temporal["activity_durations"],
    )
    assert analytics["unique_persons_count"] == 1
    assert "left_elbow" in analytics["joint_angle_summary"]
    assert len(analytics["behaviour_observations"]) >= 2


def test_multi_person_tracker_id_persistence():
    tracker = MultiPersonTracker()
    lm = np.zeros((33, 4), dtype=np.float32)
    lm[:, 3] = 0.9

    p1 = DetectedPose(
        landmarks=lm,
        body_center=(0.25, 0.5),
        bbox={"x_min": 0.15, "y_min": 0.2, "x_max": 0.35, "y_max": 0.8, "width": 0.2, "height": 0.6},
        joint_angles={"mean_visibility": 0.9},
        posture="Upright",
    )
    p2 = DetectedPose(
        landmarks=lm,
        body_center=(0.75, 0.5),
        bbox={"x_min": 0.65, "y_min": 0.2, "x_max": 0.85, "y_max": 0.8, "width": 0.2, "height": 0.6},
        joint_angles={"mean_visibility": 0.9},
        posture="Upright",
    )

    res1 = tracker.update([p1, p2], timestamp_sec=0.0)
    ids1 = [r[0] for r in res1]
    assert ids1 == [1, 2]

    # Slightly shifted positions on next frame should retain exact IDs 1 and 2
    p1_next = DetectedPose(
        landmarks=lm,
        body_center=(0.27, 0.51),
        bbox={"x_min": 0.17, "y_min": 0.21, "x_max": 0.37, "y_max": 0.81, "width": 0.2, "height": 0.6},
        joint_angles={"mean_visibility": 0.9},
        posture="Upright",
    )
    p2_next = DetectedPose(
        landmarks=lm,
        body_center=(0.73, 0.5),
        bbox={"x_min": 0.63, "y_min": 0.2, "x_max": 0.83, "y_max": 0.8, "width": 0.2, "height": 0.6},
        joint_angles={"mean_visibility": 0.9},
        posture="Upright",
    )
    res2 = tracker.update([p2_next, p1_next], timestamp_sec=0.1)
    # Order reversed in detection input, IDs must follow persons
    assert res2[0][0] == 2
    assert res2[1][0] == 1
