import math
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
import cv2
import numpy as np

from backend.activity_recognition.classifier import activity_classifier_service
from backend.analytics.behaviour_engine import compute_session_analytics
from backend.analytics.temporal_engine import build_temporal_timeline_and_transitions
from backend.computer_vision.geometry import KEY_LANDMARK_INDICES, POSE_CONNECTIONS
from backend.computer_vision.pose_estimator import pose_estimator_service
from backend.computer_vision.tracker import MultiPersonTracker
from backend.core.config import settings
from backend.core.logging_config import logger
from backend.database.db import SessionLocal
from backend.models.session import ActivityEvent, AnalysisSession, AppSettings, VideoJob


def _draw_pose_annotations(
    frame: np.ndarray,
    tracked_results: List[Any],
    predictions_by_pid: Dict[int, Dict[str, Any]],
    landmark_threshold: float,
) -> np.ndarray:
    annotated = frame.copy()
    h, w = annotated.shape[:2]
    palette = [(238, 211, 34), (246, 92, 139), (129, 185, 16), (11, 158, 245)]  # BGR

    for pid, det, _ in tracked_results:
        color = palette[(pid - 1) % len(palette)]
        lm = det.landmarks

        # Bounding box
        x1 = int(det.bbox["x_min"] * w)
        y1 = int(det.bbox["y_min"] * h)
        x2 = int(det.bbox["x_max"] * w)
        y2 = int(det.bbox["y_max"] * h)
        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)

        # Skeleton connections
        for idx_a, idx_b in POSE_CONNECTIONS:
            if lm[idx_a, 3] >= landmark_threshold * 0.6 and lm[idx_b, 3] >= landmark_threshold * 0.6:
                pt_a = (int(lm[idx_a, 0] * w), int(lm[idx_a, 1] * h))
                pt_b = (int(lm[idx_b, 0] * w), int(lm[idx_b, 1] * h))
                cv2.line(annotated, pt_a, pt_b, color, 2, cv2.LINE_AA)

        # Key landmarks
        for idx in KEY_LANDMARK_INDICES:
            if lm[idx, 3] >= landmark_threshold * 0.6:
                pt = (int(lm[idx, 0] * w), int(lm[idx, 1] * h))
                cv2.circle(annotated, pt, 4, (255, 255, 255), -1, cv2.LINE_AA)
                cv2.circle(annotated, pt, 3, color, -1, cv2.LINE_AA)

        # Body center marker
        cx = int(det.body_center[0] * w)
        cy = int(det.body_center[1] * h)
        cv2.circle(annotated, (cx, cy), 6, (0, 255, 255), 2, cv2.LINE_AA)

        # Label badge
        pred = predictions_by_pid.get(pid, {})
        act = pred.get("activity", "Unknown")
        conf = float(pred.get("confidence", 0.0)) * 100.0
        label = f"P{pid}: {act} ({conf:.0f}%)"
        cv2.rectangle(annotated, (x1, max(0, y1 - 24)), (min(w, x1 + len(label) * 9 + 12), y1), (15, 23, 42), -1)
        cv2.putText(
            annotated,
            label,
            (x1 + 6, max(16, y1 - 7)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.52,
            (248, 250, 252),
            1,
            cv2.LINE_AA,
        )

    return annotated


def extract_video_metadata(video_path: Path) -> Dict[str, Any]:
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError("Unable to open video file with OpenCV. Format may be corrupted or unsupported.")
    try:
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        if fps <= 0.0 or fps > 240.0:
            fps = 30.0
        duration = round(frame_count / fps, 3) if frame_count > 0 else 0.0
        if width <= 0 or height <= 0:
            raise ValueError("Invalid video stream dimensions (width/height = 0).")
        return {
            "width": width,
            "height": height,
            "fps": round(fps, 2),
            "frame_count": frame_count,
            "duration_seconds": duration,
        }
    finally:
        cap.release()


def finalize_session_record(
    db,
    session_obj: AnalysisSession,
    events_dicts: List[Dict[str, Any]],
    duration_seconds: float,
    total_frames: int,
    processed_frames: int,
    avg_inference_ms: float,
    annotated_video_path: Optional[str] = None,
    video_metadata: Optional[Dict[str, Any]] = None,
    processing_stats: Optional[Dict[str, Any]] = None,
) -> AnalysisSession:
    temporal = build_temporal_timeline_and_transitions(events_dicts)
    analytics = compute_session_analytics(
        events=events_dicts,
        timeline_segments=temporal["timeline_segments"],
        transitions=temporal["transitions"],
        activity_durations=temporal["activity_durations"],
    )

    session_obj.status = "completed"
    session_obj.ended_at = datetime.now(timezone.utc)
    session_obj.duration_seconds = round(float(duration_seconds), 3)
    session_obj.total_frames = int(total_frames)
    session_obj.processed_frames = int(processed_frames)
    session_obj.avg_confidence = analytics["avg_confidence"]
    session_obj.avg_inference_ms = round(float(avg_inference_ms), 2)
    session_obj.unique_persons_count = analytics["unique_persons_count"]
    session_obj.dominant_activity = temporal["dominant_activity"]
    session_obj.activities_detected = temporal["activities_detected"]
    session_obj.activity_durations = temporal["activity_durations"]
    session_obj.activity_counts = temporal["activity_counts"]
    session_obj.transitions_count = len(temporal["transitions"])
    session_obj.timeline_segments = temporal["timeline_segments"]
    session_obj.transitions = temporal["transitions"]
    session_obj.joint_angle_summary = analytics["joint_angle_summary"]
    session_obj.trajectory_points = analytics["trajectory_points"]
    session_obj.person_summaries = analytics["person_summaries"]
    session_obj.behaviour_observations = analytics["behaviour_observations"]
    if video_metadata is not None:
        session_obj.video_metadata = video_metadata
    if annotated_video_path is not None:
        session_obj.annotated_video_path = annotated_video_path
    if processing_stats is not None:
        session_obj.processing_stats = processing_stats

    # Bulk insert events
    db.query(ActivityEvent).filter(ActivityEvent.session_id == session_obj.id).delete()
    db_events = [
        ActivityEvent(
            session_id=session_obj.id,
            person_id=int(ev.get("person_id", 1)),
            timestamp_sec=float(ev.get("timestamp_sec", 0.0)),
            frame_index=int(ev.get("frame_index", 0)),
            activity=str(ev.get("activity", "Unknown / Uncertain")),
            confidence=float(ev.get("confidence", 0.0)),
            top_predictions=ev.get("top_predictions", []),
            joint_angles=ev.get("joint_angles", {}),
            body_center=ev.get("body_center"),
            movement_intensity=float(ev.get("movement_intensity", 0.0)),
            posture=ev.get("posture"),
        )
        for ev in events_dicts
    ]
    if db_events:
        db.bulk_save_objects(db_events)
    db.commit()
    db.refresh(session_obj)
    return session_obj


class VideoAnalysisManager:
    def __init__(self) -> None:
        self._active_threads: Dict[str, threading.Thread] = {}

    def start_job(
        self,
        job_id: str,
        title: Optional[str],
        confidence_threshold: Optional[float],
        landmark_threshold: Optional[float],
        smoothing_window: Optional[int],
        multi_person_mode: bool,
        sample_stride: int,
        annotate_video: bool,
    ) -> None:
        t = threading.Thread(
            target=self._run_job,
            args=(
                job_id,
                title,
                confidence_threshold,
                landmark_threshold,
                smoothing_window,
                multi_person_mode,
                sample_stride,
                annotate_video,
            ),
            daemon=True,
        )
        self._active_threads[job_id] = t
        t.start()

    def _run_job(
        self,
        job_id: str,
        title: Optional[str],
        confidence_threshold: Optional[float],
        landmark_threshold: Optional[float],
        smoothing_window: Optional[int],
        multi_person_mode: bool,
        sample_stride: int,
        annotate_video: bool,
    ) -> None:
        db = SessionLocal()
        cap = None
        writer = None
        try:
            job = db.query(VideoJob).filter(VideoJob.id == job_id).first()
            if not job:
                return

            app_cfg = db.query(AppSettings).filter(AppSettings.id == 1).first()
            conf_thr = confidence_threshold if confidence_threshold is not None else (app_cfg.confidence_threshold if app_cfg else settings.DEFAULT_CONFIDENCE_THRESHOLD)
            lm_thr = landmark_threshold if landmark_threshold is not None else (app_cfg.landmark_threshold if app_cfg else settings.DEFAULT_LANDMARK_THRESHOLD)
            smooth_win = smoothing_window if smoothing_window is not None else (app_cfg.smoothing_window if app_cfg else settings.DEFAULT_SMOOTHING_WINDOW)
            model_type = app_cfg.model_type if app_cfg else "ensemble"

            job.status = "processing"
            job.progress = 0.0
            db.commit()

            video_path = Path(job.stored_path)
            cap = cv2.VideoCapture(str(video_path))
            if not cap.isOpened():
                raise RuntimeError("Failed to open uploaded video stream.")

            meta = job.video_metadata or extract_video_metadata(video_path)
            fps = float(meta.get("fps", 30.0)) or 30.0
            total_frames = int(meta.get("frame_count", 0))
            width = int(meta.get("width", 640))
            height = int(meta.get("height", 480))

            annotated_rel_url: Optional[str] = None
            annotated_out_path: Optional[Path] = None
            if annotate_video:
                # Prefer VP80 WebM for direct browser playback compatibility, fallback to mp4v
                annotated_out_path = settings.PROCESSED_DIR / f"{job_id}_annotated.webm"
                fourcc = cv2.VideoWriter_fourcc(*"VP80")
                writer = cv2.VideoWriter(str(annotated_out_path), fourcc, max(1.0, fps / sample_stride), (width, height))
                if not writer.isOpened():
                    annotated_out_path = settings.PROCESSED_DIR / f"{job_id}_annotated.mp4"
                    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
                    writer = cv2.VideoWriter(str(annotated_out_path), fourcc, max(1.0, fps / sample_stride), (width, height))
                if writer.isOpened():
                    annotated_rel_url = f"/storage/processed/{annotated_out_path.name}"
                else:
                    writer = None
                    annotated_out_path = None

            tracker = MultiPersonTracker(
                temporal_window_size=settings.TEMPORAL_WINDOW_SIZE,
                smoothing_window=smooth_win,
            )

            events: List[Dict[str, Any]] = []
            inference_times: List[float] = []
            prev_centers: Dict[int, tuple] = {}
            frame_idx = 0
            processed_frames = 0
            t_start = time.perf_counter()

            while True:
                # Check cancellation periodically
                if frame_idx % 10 == 0:
                    db.refresh(job)
                    if job.cancel_requested:
                        job.status = "cancelled"
                        db.commit()
                        if writer is not None:
                            writer.release()
                            writer = None
                        if annotated_out_path and annotated_out_path.exists():
                            annotated_out_path.unlink(missing_ok=True)
                        return

                ret, frame = cap.read()
                if not ret:
                    break

                if frame_idx % sample_stride != 0:
                    frame_idx += 1
                    continue

                timestamp_sec = frame_idx / fps
                poses, pose_ms = pose_estimator_service.estimate_poses(
                    frame,
                    multi_person=multi_person_mode and pose_estimator_service.multi_person_supported,
                    landmark_threshold=lm_thr,
                )

                tracked = tracker.update(poses, timestamp_sec=timestamp_sec)
                preds_by_pid: Dict[int, Dict[str, Any]] = {}
                cls_ms_total = 0.0

                for pid, det, track_state in tracked:
                    pred = activity_classifier_service.predict(
                        landmark_buffer=track_state.landmark_buffer,
                        prob_buffer=track_state.prob_buffer,
                        confidence_threshold=conf_thr,
                        landmark_threshold=lm_thr,
                        smoothing_window=smooth_win,
                        model_type=model_type,
                        mean_visibility=det.joint_angles.get("mean_visibility", 1.0),
                    )
                    cls_ms_total += pred["inference_ms"]
                    preds_by_pid[pid] = pred

                    prev_c = prev_centers.get(pid)
                    intensity = 0.0
                    if prev_c is not None:
                        intensity = round(
                            math.hypot(det.body_center[0] - prev_c[0], det.body_center[1] - prev_c[1]),
                            4,
                        )
                    prev_centers[pid] = det.body_center

                    events.append(
                        {
                            "person_id": pid,
                            "timestamp_sec": round(timestamp_sec, 3),
                            "frame_index": frame_idx,
                            "activity": pred["activity"],
                            "confidence": pred["confidence"],
                            "top_predictions": pred["top_predictions"],
                            "joint_angles": det.joint_angles,
                            "body_center": {"x": det.body_center[0], "y": det.body_center[1]},
                            "movement_intensity": intensity,
                            "posture": det.posture,
                        }
                    )

                inference_times.append(pose_ms + cls_ms_total)
                processed_frames += 1

                if writer is not None:
                    ann_frame = _draw_pose_annotations(frame, tracked, preds_by_pid, lm_thr)
                    writer.write(ann_frame)

                frame_idx += 1
                if frame_idx % 10 == 0:
                    job.current_frame = frame_idx
                    job.total_frames = max(total_frames, frame_idx)
                    job.progress = round(min(99.0, (frame_idx / max(1, total_frames)) * 100.0), 1)
                    db.commit()

            elapsed_total = round(time.perf_counter() - t_start, 2)
            actual_duration = meta.get("duration_seconds") or round(frame_idx / fps, 3)
            avg_inf = sum(inference_times) / max(1, len(inference_times))

            # Release writer before linking file
            if writer is not None:
                writer.release()
                writer = None

            session_obj = AnalysisSession(
                title=title or f"Video: {job.original_filename}",
                session_type="video_upload",
                status="completed",
            )
            db.add(session_obj)
            db.commit()
            db.refresh(session_obj)

            finalize_session_record(
                db=db,
                session_obj=session_obj,
                events_dicts=events,
                duration_seconds=actual_duration,
                total_frames=max(total_frames, frame_idx),
                processed_frames=processed_frames,
                avg_inference_ms=avg_inf,
                annotated_video_path=annotated_rel_url,
                video_metadata=meta,
                processing_stats={
                    "processing_wall_time_sec": elapsed_total,
                    "sample_stride": sample_stride,
                    "multi_person_mode": multi_person_mode and pose_estimator_service.multi_person_supported,
                    "pose_backend": pose_estimator_service.backend_mode,
                    "effective_fps": round(processed_frames / max(0.01, elapsed_total), 2),
                },
            )

            job.session_id = session_obj.id
            job.annotated_path = annotated_rel_url
            job.current_frame = max(total_frames, frame_idx)
            job.total_frames = max(total_frames, frame_idx)
            job.progress = 100.0
            job.status = "completed"
            db.commit()

        except Exception as exc:
            logger.exception(f"Video job {job_id} failed: {exc}")
            try:
                job = db.query(VideoJob).filter(VideoJob.id == job_id).first()
                if job:
                    job.status = "failed"
                    job.error_message = str(exc)
                    db.commit()
            except Exception:
                pass
        finally:
            if cap is not None:
                cap.release()
            if writer is not None:
                writer.release()
            db.close()
            self._active_threads.pop(job_id, None)


video_analysis_manager = VideoAnalysisManager()
