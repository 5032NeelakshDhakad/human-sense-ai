import math
from typing import Any, Dict, List
import numpy as np


def compute_session_analytics(
    events: List[Dict[str, Any]],
    timeline_segments: List[Dict[str, Any]],
    transitions: List[Dict[str, Any]],
    activity_durations: Dict[str, float],
) -> Dict[str, Any]:
    """
    Compute evidence-based joint angle summaries, movement trajectory metrics,
    per-person summaries, and neutral behaviour observations strictly from actual records.
    """
    if not events:
        return {
            "joint_angle_summary": {},
            "trajectory_points": [],
            "person_summaries": {},
            "behaviour_observations": ["No pose or activity events were recorded in this session."],
            "unique_persons_count": 0,
            "avg_confidence": 0.0,
        }

    angle_keys = [
        "left_elbow",
        "right_elbow",
        "left_shoulder",
        "right_shoulder",
        "left_knee",
        "right_knee",
        "hip_angle",
        "body_inclination",
    ]

    angle_values: Dict[str, List[float]] = {k: [] for k in angle_keys}
    trajectory_points: List[Dict[str, Any]] = []
    intensities: List[float] = []
    posture_counts: Dict[str, int] = {}
    confidences: List[float] = []
    person_buckets: Dict[int, List[Dict[str, Any]]] = {}

    for ev in events:
        pid = int(ev.get("person_id", 1))
        person_buckets.setdefault(pid, []).append(ev)
        confidences.append(float(ev.get("confidence", 0.0)))
        intensities.append(float(ev.get("movement_intensity", 0.0)))

        posture = ev.get("posture")
        if posture:
            posture_counts[posture] = posture_counts.get(posture, 0) + 1

        ja = ev.get("joint_angles") or {}
        for k in angle_keys:
            if k in ja and isinstance(ja[k], (int, float)):
                angle_values[k].append(float(ja[k]))

        bc = ev.get("body_center")
        if isinstance(bc, dict) and "x" in bc and "y" in bc:
            trajectory_points.append(
                {
                    "person_id": pid,
                    "x": round(float(bc["x"]), 4),
                    "y": round(float(bc["y"]), 4),
                    "t": round(float(ev.get("timestamp_sec", 0.0)), 3),
                    "activity": ev.get("activity", "Unknown / Uncertain"),
                    "intensity": round(float(ev.get("movement_intensity", 0.0)), 4),
                }
            )

    joint_angle_summary: Dict[str, Dict[str, float]] = {}
    for k, vals in angle_values.items():
        if vals:
            arr = np.array(vals, dtype=np.float32)
            joint_angle_summary[k] = {
                "mean": round(float(np.mean(arr)), 2),
                "min": round(float(np.min(arr)), 2),
                "max": round(float(np.max(arr)), 2),
                "std": round(float(np.std(arr)), 2),
            }

    # Image-plane path displacement per person (normalized [0, 1] frame units)
    person_summaries: Dict[str, Any] = {}
    total_path_length = 0.0
    for pid, p_events in sorted(person_buckets.items()):
        p_traj = [e["body_center"] for e in p_events if isinstance(e.get("body_center"), dict)]
        dist = 0.0
        for p1, p2 in zip(p_traj, p_traj[1:]):
            dist += math.hypot(float(p2["x"]) - float(p1["x"]), float(p2["y"]) - float(p1["y"]))
        total_path_length += dist

        act_counts: Dict[str, int] = {}
        for e in p_events:
            a = str(e.get("activity", "Unknown / Uncertain"))
            act_counts[a] = act_counts.get(a, 0) + 1
        dom_act = max(act_counts.items(), key=lambda x: x[1])[0] if act_counts else None

        person_summaries[str(pid)] = {
            "person_id": pid,
            "event_count": len(p_events),
            "dominant_activity": dom_act,
            "activity_counts": act_counts,
            "avg_confidence": round(
                sum(float(e.get("confidence", 0.0)) for e in p_events) / max(1, len(p_events)),
                4,
            ),
            "avg_movement_intensity": round(
                sum(float(e.get("movement_intensity", 0.0)) for e in p_events) / max(1, len(p_events)),
                4,
            ),
            "image_plane_displacement": round(dist, 4),
        }

    # Generate strictly evidence-based neutral observations
    observations: List[str] = []
    for act, dur in sorted(activity_durations.items(), key=lambda x: x[1], reverse=True):
        observations.append(f"{act} observed for {dur:.1f} seconds across the session.")

    if transitions:
        observations.append(f"{len(transitions)} activity transition(s) detected in temporal sequence.")
    elif timeline_segments:
        observations.append("No activity transitions occurred; activity remained continuous.")

    if len(intensities) >= 6:
        mid = len(intensities) // 2
        first_half = float(np.mean(intensities[:mid]))
        second_half = float(np.mean(intensities[mid:]))
        delta = second_half - first_half
        if abs(delta) > 0.01:
            direction = "increased" if delta > 0 else "decreased"
            observations.append(
                f"Average movement intensity {direction} from {first_half:.3f} to {second_half:.3f} between the first and second halves of the session."
            )
        else:
            observations.append(
                f"Movement intensity remained steady around {float(np.mean(intensities)):.3f} normalized units/frame."
            )

    if posture_counts:
        top_posture = max(posture_counts.items(), key=lambda x: x[1])[0]
        observations.append(f"Primary observed body posture: {top_posture}.")

    observations.append(
        f"Estimated image-plane body-center path displacement: {total_path_length:.2f} normalized frame units (uncalibrated image space)."
    )

    return {
        "joint_angle_summary": joint_angle_summary,
        "trajectory_points": trajectory_points[-1500:],  # keep payload responsive
        "person_summaries": person_summaries,
        "behaviour_observations": observations,
        "posture_distribution": posture_counts,
        "avg_movement_intensity": round(float(np.mean(intensities)) if intensities else 0.0, 4),
        "peak_movement_intensity": round(float(np.max(intensities)) if intensities else 0.0, 4),
        "image_plane_displacement": round(total_path_length, 4),
        "unique_persons_count": len(person_buckets),
        "avg_confidence": round(sum(confidences) / max(1, len(confidences)), 4),
    }
