from typing import List, Tuple
import numpy as np

from backend.computer_vision.geometry import (
    NOSE,
    LEFT_EYE,
    RIGHT_EYE,
    LEFT_EAR,
    RIGHT_EAR,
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
)
from ml.feature_extraction.pose_features import ACTIVITIES


def _base_pose(cx: float, cy: float, scale: float, view_yaw: float) -> np.ndarray:
    """
    Create a neutral standing (33, 4) landmark frame centered near (cx, cy).
    view_yaw in [-1, 1] simulates front-facing (0) vs side profile (-1/+1) horizontal foreshortening.
    """
    lm = np.zeros((33, 4), dtype=np.float32)
    lm[:, 3] = 0.92  # default high visibility

    width_factor = max(0.22, 1.0 - 0.72 * abs(view_yaw))
    sw = 0.19 * scale * width_factor  # half shoulder width
    hw = 0.13 * scale * width_factor  # half hip width

    # Torso & Head
    lm[NOSE, :2] = [cx, cy - 0.62 * scale]
    lm[LEFT_EYE, :2] = [cx + 0.03 * scale * width_factor, cy - 0.65 * scale]
    lm[RIGHT_EYE, :2] = [cx - 0.03 * scale * width_factor, cy - 0.65 * scale]
    lm[LEFT_EAR, :2] = [cx + 0.07 * scale * width_factor, cy - 0.63 * scale]
    lm[RIGHT_EAR, :2] = [cx - 0.07 * scale * width_factor, cy - 0.63 * scale]

    lm[LEFT_SHOULDER, :2] = [cx + sw, cy - 0.38 * scale]
    lm[RIGHT_SHOULDER, :2] = [cx - sw, cy - 0.38 * scale]
    lm[LEFT_HIP, :2] = [cx + hw, cy]
    lm[RIGHT_HIP, :2] = [cx - hw, cy]

    # Arms (relaxed downward)
    lm[LEFT_ELBOW, :2] = [cx + sw * 1.15, cy - 0.16 * scale]
    lm[RIGHT_ELBOW, :2] = [cx - sw * 1.15, cy - 0.16 * scale]
    lm[LEFT_WRIST, :2] = [cx + sw * 1.2, cy + 0.06 * scale]
    lm[RIGHT_WRIST, :2] = [cx - sw * 1.2, cy + 0.06 * scale]

    # Legs (standing upright)
    lm[LEFT_KNEE, :2] = [cx + hw, cy + 0.38 * scale]
    lm[RIGHT_KNEE, :2] = [cx - hw, cy + 0.38 * scale]
    lm[LEFT_ANKLE, :2] = [cx + hw, cy + 0.76 * scale]
    lm[RIGHT_ANKLE, :2] = [cx - hw, cy + 0.76 * scale]

    # Feet references
    lm[29:33, :2] = lm[[LEFT_ANKLE, RIGHT_ANKLE, LEFT_ANKLE, RIGHT_ANKLE], :2]
    lm[29:33, 1] += 0.03 * scale
    return lm


def generate_activity_sequence(
    activity: str,
    rng: np.random.Generator,
    seq_len: int = 15,
    fps: float = 15.0,
) -> np.ndarray:
    """
    Generate a kinematically grounded synthetic pose sequence (seq_len, 33, 4) for a single activity.
    Used solely as a reproducible baseline when no external labeled dataset is provided.
    """
    cx0 = float(rng.uniform(0.32, 0.68))
    cy0 = float(rng.uniform(0.45, 0.58))
    scale = float(rng.uniform(0.24, 0.42))
    view_yaw = float(rng.choice([0.0, 0.25, -0.25, 0.65, -0.65, 0.9, -0.9]))
    phase0 = float(rng.uniform(0, 2 * np.pi))
    direction = 1.0 if view_yaw >= 0 else -1.0

    frames = []
    for t_idx in range(seq_len):
        t = t_idx / fps
        if activity == "Standing":
            sway_x = 0.005 * np.sin(2 * np.pi * 0.5 * t + phase0)
            lm = _base_pose(cx0 + sway_x, cy0, scale, view_yaw)
            # Small natural arm variation
            arm_relax = float(rng.uniform(-0.015, 0.015))
            lm[LEFT_WRIST, 0] += arm_relax * scale
            lm[RIGHT_WRIST, 0] -= arm_relax * scale

        elif activity == "Sitting":
            lm = _base_pose(cx0, cy0 + 0.08 * scale, scale, view_yaw)
            side_shift = 0.28 * scale * (0.3 + 0.7 * abs(view_yaw)) * direction
            # Thighs forward/horizontal, shins vertical
            lm[LEFT_KNEE, 0] += side_shift
            lm[RIGHT_KNEE, 0] += side_shift
            lm[LEFT_KNEE, 1] = lm[LEFT_HIP, 1] + 0.08 * scale
            lm[RIGHT_KNEE, 1] = lm[RIGHT_HIP, 1] + 0.08 * scale
            lm[LEFT_ANKLE, 0] = lm[LEFT_KNEE, 0] + 0.03 * scale * direction
            lm[RIGHT_ANKLE, 0] = lm[RIGHT_KNEE, 0] + 0.03 * scale * direction
            lm[LEFT_ANKLE, 1] = lm[LEFT_KNEE, 1] + 0.34 * scale
            lm[RIGHT_ANKLE, 1] = lm[RIGHT_KNEE, 1] + 0.34 * scale
            # Hands resting near lap
            lm[LEFT_ELBOW, 1] += 0.04 * scale
            lm[RIGHT_ELBOW, 1] += 0.04 * scale
            lm[LEFT_WRIST, 0] = (lm[LEFT_HIP, 0] + lm[LEFT_KNEE, 0]) * 0.55
            lm[RIGHT_WRIST, 0] = (lm[RIGHT_HIP, 0] + lm[RIGHT_KNEE, 0]) * 0.55
            lm[LEFT_WRIST, 1] = lm[LEFT_HIP, 1] + 0.03 * scale
            lm[RIGHT_WRIST, 1] = lm[RIGHT_HIP, 1] + 0.03 * scale

        elif activity == "Bending":
            bend_amount = float(rng.uniform(0.65, 1.0))
            lm = _base_pose(cx0, cy0, scale, view_yaw)
            # Torso leans strongly forward & downward
            drop_y = 0.34 * scale * bend_amount
            fwd_x = 0.28 * scale * bend_amount * (0.40 + 0.60 * abs(view_yaw)) * direction
            for idx in [LEFT_SHOULDER, RIGHT_SHOULDER, NOSE, LEFT_EYE, RIGHT_EYE, LEFT_EAR, RIGHT_EAR]:
                lm[idx, 1] += drop_y
                lm[idx, 0] += fwd_x
            lm[NOSE, 1] += 0.08 * scale * bend_amount
            # Arms hang down from bent shoulders
            lm[LEFT_ELBOW, 0] = lm[LEFT_SHOULDER, 0] + 0.03 * scale * direction
            lm[RIGHT_ELBOW, 0] = lm[RIGHT_SHOULDER, 0] + 0.03 * scale * direction
            lm[LEFT_ELBOW, 1] = lm[LEFT_SHOULDER, 1] + 0.20 * scale
            lm[RIGHT_ELBOW, 1] = lm[RIGHT_SHOULDER, 1] + 0.20 * scale
            lm[LEFT_WRIST, 0] = lm[LEFT_ELBOW, 0]
            lm[RIGHT_WRIST, 0] = lm[RIGHT_ELBOW, 0]
            lm[LEFT_WRIST, 1] = lm[LEFT_ELBOW, 1] + 0.20 * scale
            lm[RIGHT_WRIST, 1] = lm[RIGHT_ELBOW, 1] + 0.20 * scale

        elif activity == "Walking":
            freq = float(rng.uniform(1.4, 2.1))
            drift_speed = 0.08 * scale * direction * abs(view_yaw)
            cx = cx0 + drift_speed * (t - 0.5)
            bob = 0.015 * scale * abs(np.sin(2 * np.pi * freq * t + phase0))
            lm = _base_pose(cx, cy0 - bob, scale, view_yaw)
            stride = np.sin(2 * np.pi * freq * t + phase0)
            stride_x = 0.19 * scale * (0.3 + 0.7 * abs(view_yaw))
            lift_y = 0.06 * scale

            lm[LEFT_ANKLE, 0] += stride * stride_x
            lm[RIGHT_ANKLE, 0] -= stride * stride_x
            lm[LEFT_ANKLE, 1] -= max(0.0, stride) * lift_y
            lm[RIGHT_ANKLE, 1] -= max(0.0, -stride) * lift_y

            lm[LEFT_KNEE, 0] += stride * stride_x * 0.6
            lm[RIGHT_KNEE, 0] -= stride * stride_x * 0.6
            lm[LEFT_KNEE, 1] -= max(0.0, stride) * lift_y * 0.8
            lm[RIGHT_KNEE, 1] -= max(0.0, -stride) * lift_y * 0.8

            # Opposite arm swing
            arm_x = 0.14 * scale * (0.35 + 0.65 * abs(view_yaw))
            lm[LEFT_WRIST, 0] -= stride * arm_x
            lm[RIGHT_WRIST, 0] += stride * arm_x
            lm[LEFT_ELBOW, 0] -= stride * arm_x * 0.5
            lm[RIGHT_ELBOW, 0] += stride * arm_x * 0.5

        elif activity == "Running":
            freq = float(rng.uniform(2.6, 3.8))
            drift_speed = 0.16 * scale * direction * abs(view_yaw)
            cx = cx0 + drift_speed * (t - 0.5)
            bounce = 0.055 * scale * abs(np.sin(2 * np.pi * freq * t + phase0))
            lm = _base_pose(cx, cy0 - bounce, scale, view_yaw)
            # Forward lean
            lean = 0.09 * scale * (0.3 + 0.7 * abs(view_yaw)) * direction
            for idx in [LEFT_SHOULDER, RIGHT_SHOULDER, NOSE, LEFT_EYE, RIGHT_EYE, LEFT_EAR, RIGHT_EAR]:
                lm[idx, 0] += lean
                lm[idx, 1] += 0.03 * scale

            stride = np.sin(2 * np.pi * freq * t + phase0)
            stride_x = 0.30 * scale * (0.35 + 0.65 * abs(view_yaw))
            lift_y = 0.16 * scale

            lm[LEFT_ANKLE, 0] += stride * stride_x
            lm[RIGHT_ANKLE, 0] -= stride * stride_x
            lm[LEFT_ANKLE, 1] -= max(0.0, stride) * lift_y
            lm[RIGHT_ANKLE, 1] -= max(0.0, -stride) * lift_y

            lm[LEFT_KNEE, 0] += stride * stride_x * 0.75
            lm[RIGHT_KNEE, 0] -= stride * stride_x * 0.75
            lm[LEFT_KNEE, 1] -= max(0.0, stride) * lift_y * 0.75
            lm[RIGHT_KNEE, 1] -= max(0.0, -stride) * lift_y * 0.75

            # Bent pumping arms
            lm[LEFT_ELBOW, 1] = lm[LEFT_SHOULDER, 1] + 0.18 * scale
            lm[RIGHT_ELBOW, 1] = lm[RIGHT_SHOULDER, 1] + 0.18 * scale
            lm[LEFT_WRIST, 1] = lm[LEFT_ELBOW, 1] - 0.10 * scale
            lm[RIGHT_WRIST, 1] = lm[RIGHT_ELBOW, 1] - 0.10 * scale
            lm[LEFT_WRIST, 0] -= stride * 0.18 * scale
            lm[RIGHT_WRIST, 0] += stride * 0.18 * scale

        elif activity == "Jumping":
            # Ballistic vertical arc over the window
            jump_freq = float(rng.uniform(1.1, 1.8))
            phase_j = (t * jump_freq + phase0 / (2 * np.pi)) % 1.0
            # Airborne between 0.25 and 0.75
            airborne = max(0.0, np.sin(np.pi * np.clip((phase_j - 0.15) / 0.70, 0.0, 1.0)))
            crouch = max(0.0, -np.sin(2 * np.pi * phase_j)) * 0.07 * scale
            jump_height = float(rng.uniform(0.18, 0.34)) * scale * airborne

            lm = _base_pose(cx0, cy0 - jump_height + crouch, scale, view_yaw)
            # Knees tuck slightly in air or bend on takeoff/landing
            knee_tuck = 0.08 * scale * (airborne + crouch / max(scale, 0.05))
            lm[LEFT_KNEE, 1] -= knee_tuck
            lm[RIGHT_KNEE, 1] -= knee_tuck
            lm[LEFT_ANKLE, 1] -= knee_tuck * 1.15
            lm[RIGHT_ANKLE, 1] -= knee_tuck * 1.15
            # Arms swing up during jump
            arm_lift = 0.35 * scale * airborne
            lm[LEFT_ELBOW, 1] -= arm_lift * 0.6
            lm[RIGHT_ELBOW, 1] -= arm_lift * 0.6
            lm[LEFT_WRIST, 1] -= arm_lift
            lm[RIGHT_WRIST, 1] -= arm_lift

        elif activity == "Waving":
            lm = _base_pose(cx0, cy0, scale, view_yaw)
            wave_freq = float(rng.uniform(2.2, 3.6))
            osc = np.sin(2 * np.pi * wave_freq * t + phase0)
            use_right = (t_idx + int(phase0 * 10)) % 2 >= 0  # deterministic per sample
            if int(phase0 * 100) % 2 == 0:
                lm[RIGHT_ELBOW, :2] = [lm[RIGHT_SHOULDER, 0] - 0.18 * scale, lm[RIGHT_SHOULDER, 1] - 0.08 * scale]
                lm[RIGHT_WRIST, :2] = [
                    lm[RIGHT_ELBOW, 0] - 0.08 * scale + 0.14 * scale * osc,
                    lm[RIGHT_SHOULDER, 1] - 0.28 * scale,
                ]
            else:
                lm[LEFT_ELBOW, :2] = [lm[LEFT_SHOULDER, 0] + 0.18 * scale, lm[LEFT_SHOULDER, 1] - 0.08 * scale]
                lm[LEFT_WRIST, :2] = [
                    lm[LEFT_ELBOW, 0] + 0.08 * scale + 0.14 * scale * osc,
                    lm[LEFT_SHOULDER, 1] - 0.28 * scale,
                ]

        elif activity == "Clapping":
            lm = _base_pose(cx0, cy0, scale, view_yaw)
            clap_freq = float(rng.uniform(2.4, 4.2))
            openness = 0.5 * (1.0 + np.sin(2 * np.pi * clap_freq * t + phase0))  # [0, 1]
            chest_y = lm[LEFT_SHOULDER, 1] + 0.14 * scale
            lm[LEFT_ELBOW, :2] = [lm[LEFT_SHOULDER, 0] + 0.08 * scale, chest_y + 0.08 * scale]
            lm[RIGHT_ELBOW, :2] = [lm[RIGHT_SHOULDER, 0] - 0.08 * scale, chest_y + 0.08 * scale]

            half_gap = (0.015 + 0.14 * openness) * scale
            lm[LEFT_WRIST, :2] = [cx0 + half_gap, chest_y - 0.02 * scale]
            lm[RIGHT_WRIST, :2] = [cx0 - half_gap, chest_y - 0.02 * scale]

        else:
            lm = _base_pose(cx0, cy0, scale, view_yaw)

        # Add realistic MediaPipe landmark jitter & slight visibility variation
        lm[:, :2] += rng.normal(0.0, 0.004 * scale, size=(33, 2)).astype(np.float32)
        lm[:, :2] = np.clip(lm[:, :2], 0.01, 0.99)
        lm[:, 3] = np.clip(rng.normal(0.91, 0.05, size=33), 0.55, 0.99).astype(np.float32)
        frames.append(lm)

    return np.stack(frames, axis=0)


def generate_biomechanical_dataset(
    samples_per_class: int = 180,
    seq_len: int = 15,
    seed: int = 42,
) -> Tuple[np.ndarray, np.ndarray, List[str]]:
    """
    Generate balanced synthetic pose sequences for all 8 activities.
    Returns (sequences (N, seq_len, 33, 4), labels (N,), class_names).
    """
    rng = np.random.default_rng(seed)
    sequences = []
    labels = []

    for cls_idx, activity in enumerate(ACTIVITIES):
        for _ in range(samples_per_class):
            seq = generate_activity_sequence(activity, rng=rng, seq_len=seq_len)
            sequences.append(seq)
            labels.append(cls_idx)

    X = np.stack(sequences, axis=0).astype(np.float32)
    y = np.array(labels, dtype=np.int64)

    perm = rng.permutation(len(y))
    return X[perm], y[perm], list(ACTIVITIES)
