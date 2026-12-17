import base64
import json
import math
import time
from typing import Any, Dict, List, Optional
import cv2
import numpy as np
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from backend.activity_recognition.classifier import activity_classifier_service
from backend.computer_vision.geometry import KEY_LANDMARK_INDICES, POSE_CONNECTIONS
from backend.computer_vision.pose_estimator import pose_estimator_service
from backend.computer_vision.tracker import MultiPersonTracker
from backend.core.config import settings
from backend.core.logging_config import logger
from backend.database.db import SessionLocal
from backend.models.session import AnalysisSession
from backend.services.video_processor import finalize_session_record

router = APIRouter(tags=["Live WebSocket"])


def _decode_base64_frame(image_str: str) -> Optional[np.ndarray]:
    if not image_str:
        return None
    if "," in image_str:
        image_str = image_str.split(",", 1)[1]
    raw = base64.b64decode(image_str)
    arr = np.frombuffer(raw, dtype=np.uint8)
    frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    return frame


@router.websocket("/ws/live-detection")
async def websocket_live_detection(websocket: WebSocket) -> None:
    await websocket.accept()
    tracker = MultiPersonTracker(
        temporal_window_size=settings.TEMPORAL_WINDOW_SIZE,
        smoothing_window=settings.DEFAULT_SMOOTHING_WINDOW,
    )

    recording_session_id: Optional[str] = None
    session_title: str = "Live Webcam Analysis"
    recorded_events: List[Dict[str, Any]] = []
    inference_times: List[float] = []
    prev_centers: Dict[int, tuple] = {}
    frame_counter = 0
    session_start_wall = time.perf_counter()

    try:
        await websocket.send_json(
            {
                "type": "connected",
                "pose_backend": pose_estimator_service.backend_mode,
                "pose_model_ready": pose_estimator_service.model_ready,
                "classifier_loaded": activity_classifier_service.model_loaded,
                "multi_person_supported": pose_estimator_service.multi_person_supported,
                "connections": POSE_CONNECTIONS,
                "key_landmark_indices": KEY_LANDMARK_INDICES,
            }
        )

        while True:
            raw_msg = await websocket.receive_text()
            msg = json.loads(raw_msg)
            msg_type = msg.get("type", "frame")

            if msg_type == "reset_tracker":
                tracker.reset()
                prev_centers.clear()
                await websocket.send_json({"type": "tracker_reset"})
                continue

            if msg_type == "start_session":
                session_title = str(msg.get("title") or "Live Webcam Session")[:200]
                recorded_events.clear()
                inference_times.clear()
                frame_counter = 0
                session_start_wall = time.perf_counter()
                db = SessionLocal()
                try:
                    sess = AnalysisSession(
                        title=session_title,
                        session_type="live_webcam",
                        status="active",
                    )
                    db.add(sess)
                    db.commit()
                    db.refresh(sess)
                    recording_session_id = sess.id
                finally:
                    db.close()
                await websocket.send_json({"type": "session_started", "session_id": recording_session_id})
                continue

            if msg_type == "stop_session":
                saved_id = None
                if recording_session_id:
                    saved_id = _persist_live_session(
                        session_id=recording_session_id,
                        title=session_title,
                        events=recorded_events,
                        duration_sec=time.perf_counter() - session_start_wall,
                        total_frames=frame_counter,
                        inference_times=inference_times,
                    )
                    recording_session_id = None
                await websocket.send_json({"type": "session_saved", "session_id": saved_id})
                continue

            if msg_type != "frame":
                continue

            t_frame_start = time.perf_counter()
            frame_bgr = _decode_base64_frame(msg.get("image", ""))
            if frame_bgr is None:
                await websocket.send_json({"type": "error", "detail": "Invalid frame data"})
                continue

            cfg = msg.get("config") or {}
            conf_thr = float(cfg.get("confidence_threshold", settings.DEFAULT_CONFIDENCE_THRESHOLD))
            lm_thr = float(cfg.get("landmark_threshold", settings.DEFAULT_LANDMARK_THRESHOLD))
            smooth_win = int(cfg.get("smoothing_window", settings.DEFAULT_SMOOTHING_WINDOW))
            multi_person = bool(cfg.get("multi_person_mode", False))
            model_type = str(cfg.get("model_type", "ensemble"))
            timestamp_sec = float(msg.get("timestamp_sec", time.perf_counter() - session_start_wall))

            poses, pose_ms = pose_estimator_service.estimate_poses(
                frame_bgr,
                multi_person=multi_person and pose_estimator_service.multi_person_supported,
                landmark_threshold=lm_thr,
            )

            tracked = tracker.update(poses, timestamp_sec=timestamp_sec)
            persons_payload: List[Dict[str, Any]] = []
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

                prev_c = prev_centers.get(pid)
                intensity = 0.0
                if prev_c is not None:
                    intensity = round(
                        math.hypot(det.body_center[0] - prev_c[0], det.body_center[1] - prev_c[1]),
                        4,
                    )
                prev_centers[pid] = det.body_center

                landmarks_list = [
                    {
                        "id": idx,
                        "x": round(float(det.landmarks[idx, 0]), 4),
                        "y": round(float(det.landmarks[idx, 1]), 4),
                        "z": round(float(det.landmarks[idx, 2]), 4),
                        "visibility": round(float(det.landmarks[idx, 3]), 3),
                    }
                    for idx in range(33)
                ]

                person_entry = {
                    "person_id": pid,
                    "bbox": det.bbox,
                    "body_center": {"x": det.body_center[0], "y": det.body_center[1]},
                    "joint_angles": det.joint_angles,
                    "posture": det.posture,
                    "movement_intensity": intensity,
                    "prediction": pred,
                    "landmarks": landmarks_list,
                    "trajectory": track_state.trajectory[-120:],
                }
                persons_payload.append(person_entry)

                if recording_session_id:
                    recorded_events.append(
                        {
                            "person_id": pid,
                            "timestamp_sec": round(timestamp_sec, 3),
                            "frame_index": frame_counter,
                            "activity": pred["activity"],
                            "confidence": pred["confidence"],
                            "top_predictions": pred["top_predictions"],
                            "joint_angles": det.joint_angles,
                            "body_center": {"x": det.body_center[0], "y": det.body_center[1]},
                            "movement_intensity": intensity,
                            "posture": det.posture,
                        }
                    )

            total_ms = round((time.perf_counter() - t_frame_start) * 1000.0, 2)
            inference_times.append(pose_ms + cls_ms_total)
            frame_counter += 1

            await websocket.send_json(
                {
                    "type": "prediction",
                    "frame_index": frame_counter,
                    "timestamp_sec": round(timestamp_sec, 3),
                    "people_count": len(persons_payload),
                    "persons": persons_payload,
                    "metrics": {
                        "pose_ms": pose_ms,
                        "classifier_ms": round(cls_ms_total, 2),
                        "total_latency_ms": total_ms,
                        "multi_person_active": multi_person and pose_estimator_service.multi_person_supported,
                    },
                }
            )

    except WebSocketDisconnect:
        if recording_session_id and recorded_events:
            _persist_live_session(
                session_id=recording_session_id,
                title=session_title,
                events=recorded_events,
                duration_sec=time.perf_counter() - session_start_wall,
                total_frames=frame_counter,
                inference_times=inference_times,
            )
    except Exception as exc:
        logger.exception(f"WebSocket live-detection error: {exc}")
        try:
            await websocket.send_json({"type": "error", "detail": str(exc)})
        except Exception:
            pass


def _persist_live_session(
    session_id: str,
    title: str,
    events: List[Dict[str, Any]],
    duration_sec: float,
    total_frames: int,
    inference_times: List[float],
) -> str:
    db = SessionLocal()
    try:
        sess = db.query(AnalysisSession).filter(AnalysisSession.id == session_id).first()
        if not sess:
            return session_id
        sess.title = title
        avg_inf = sum(inference_times) / max(1, len(inference_times))
        finalize_session_record(
            db=db,
            session_obj=sess,
            events_dicts=events,
            duration_seconds=max(0.1, duration_sec),
            total_frames=total_frames,
            processed_frames=total_frames,
            avg_inference_ms=avg_inf,
            processing_stats={
                "pose_backend": pose_estimator_service.backend_mode,
                "source": "websocket_live_webcam",
            },
        )
        return sess.id
    finally:
        db.close()
