import math
from collections import deque
from dataclasses import dataclass, field
from typing import Deque, Dict, List, Optional, Tuple
import numpy as np

from backend.computer_vision.pose_estimator import DetectedPose


def _bbox_iou(box_a: Dict[str, float], box_b: Dict[str, float]) -> float:
    x_a = max(box_a["x_min"], box_b["x_min"])
    y_a = max(box_a["y_min"], box_b["y_min"])
    x_b = min(box_a["x_max"], box_b["x_max"])
    y_b = min(box_a["y_max"], box_b["y_max"])

    inter_w = max(0.0, x_b - x_a)
    inter_h = max(0.0, y_b - y_a)
    inter_area = inter_w * inter_h
    if inter_area <= 0.0:
        return 0.0

    area_a = max(1e-6, (box_a["x_max"] - box_a["x_min"]) * (box_a["y_max"] - box_a["y_min"]))
    area_b = max(1e-6, (box_b["x_max"] - box_b["x_min"]) * (box_b["y_max"] - box_b["y_min"]))
    return inter_area / (area_a + area_b - inter_area)


@dataclass
class TrackedPersonState:
    person_id: int
    bbox: Dict[str, float]
    body_center: Tuple[float, float]
    missed_frames: int = 0
    hits: int = 1
    landmark_buffer: Deque[np.ndarray] = field(default_factory=lambda: deque(maxlen=30))
    prob_buffer: Deque[np.ndarray] = field(default_factory=lambda: deque(maxlen=15))
    trajectory: List[Dict[str, float]] = field(default_factory=list)
    activity_history: List[Dict[str, object]] = field(default_factory=list)
    last_activity: str = "Unknown / Uncertain"
    last_confidence: float = 0.0


class MultiPersonTracker:
    """
    Centroid + IoU tracker that maintains stable Person IDs across frames,
    preventing frequent ID switching and preserving per-person temporal buffers.
    """

    def __init__(
        self,
        temporal_window_size: int = 15,
        smoothing_window: int = 8,
        max_missed: int = 18,
        max_distance: float = 0.25,
    ) -> None:
        self.temporal_window_size = temporal_window_size
        self.smoothing_window = smoothing_window
        self.max_missed = max_missed
        self.max_distance = max_distance
        self._next_id = 1
        self.tracks: Dict[int, TrackedPersonState] = {}

    def reset(self) -> None:
        self._next_id = 1
        self.tracks.clear()

    def update(
        self,
        detections: List[DetectedPose],
        timestamp_sec: float,
    ) -> List[Tuple[int, DetectedPose, TrackedPersonState]]:
        """
        Match detected poses to existing tracks and return list of (person_id, DetectedPose, TrackedPersonState).
        """
        if not detections:
            to_delete = []
            for pid, track in self.tracks.items():
                track.missed_frames += 1
                if track.missed_frames > self.max_missed:
                    to_delete.append(pid)
            for pid in to_delete:
                del self.tracks[pid]
            return []

        active_ids = list(self.tracks.keys())
        matched_tracks: Dict[int, int] = {}  # det_idx -> person_id
        used_track_ids = set()

        if active_ids:
            # Compute similarity scores (higher is better) between detections and tracks
            pairs: List[Tuple[float, int, int]] = []
            for d_idx, det in enumerate(detections):
                for pid in active_ids:
                    track = self.tracks[pid]
                    dist = math.hypot(
                        det.body_center[0] - track.body_center[0],
                        det.body_center[1] - track.body_center[1],
                    )
                    iou = _bbox_iou(det.bbox, track.bbox)
                    if dist <= self.max_distance or iou >= 0.20:
                        score = iou * 2.0 + max(0.0, 1.0 - dist / self.max_distance)
                        pairs.append((score, d_idx, pid))

            pairs.sort(key=lambda item: item[0], reverse=True)
            for _, d_idx, pid in pairs:
                if d_idx in matched_tracks or pid in used_track_ids:
                    continue
                matched_tracks[d_idx] = pid
                used_track_ids.add(pid)

        # Increment missed count for unmatched tracks
        to_delete = []
        for pid, track in self.tracks.items():
            if pid not in used_track_ids:
                track.missed_frames += 1
                if track.missed_frames > self.max_missed:
                    to_delete.append(pid)
        for pid in to_delete:
            del self.tracks[pid]

        results: List[Tuple[int, DetectedPose, TrackedPersonState]] = []
        for d_idx, det in enumerate(detections):
            if d_idx in matched_tracks:
                pid = matched_tracks[d_idx]
                track = self.tracks[pid]
                # Smooth bounding box & center slightly to stabilize IDs
                alpha = 0.7
                track.bbox = {
                    k: round(alpha * det.bbox[k] + (1 - alpha) * track.bbox[k], 4)
                    for k in det.bbox
                }
                track.body_center = det.body_center
                track.missed_frames = 0
                track.hits += 1
            else:
                pid = self._next_id
                self._next_id += 1
                track = TrackedPersonState(
                    person_id=pid,
                    bbox=det.bbox,
                    body_center=det.body_center,
                    landmark_buffer=deque(maxlen=max(self.temporal_window_size, 30)),
                    prob_buffer=deque(maxlen=max(self.smoothing_window, 15)),
                )
                self.tracks[pid] = track

            track.landmark_buffer.append(det.landmarks)
            track.trajectory.append(
                {
                    "x": det.body_center[0],
                    "y": det.body_center[1],
                    "t": round(timestamp_sec, 3),
                    "person_id": pid,
                }
            )
            results.append((pid, det, track))

        return results
