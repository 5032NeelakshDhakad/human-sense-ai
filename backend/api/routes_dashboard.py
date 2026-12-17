from typing import Any, Dict, List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.activity_recognition.classifier import activity_classifier_service
from backend.computer_vision.pose_estimator import pose_estimator_service
from backend.database.db import get_db
from backend.models.session import ActivityEvent, AnalysisSession, ModelEvaluationRecord, VideoJob

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/summary")
def get_dashboard_summary(db: Session = Depends(get_db)) -> Dict[str, Any]:
    sessions = (
        db.query(AnalysisSession)
        .order_by(AnalysisSession.created_at.desc())
        .all()
    )

    total_sessions = len(sessions)
    total_processing_time = round(sum(float(s.duration_seconds or 0.0) for s in sessions), 2)

    conf_values = [float(s.avg_confidence) for s in sessions if (s.avg_confidence or 0.0) > 0.0]
    avg_confidence = round(sum(conf_values) / len(conf_values), 4) if conf_values else 0.0

    # Aggregate real counts & durations across all stored sessions
    activity_counts: Dict[str, int] = {}
    activity_durations: Dict[str, float] = {}
    daily_sessions: Dict[str, Dict[str, Any]] = {}
    transition_edges: Dict[str, int] = {}
    unique_persons_total = 0
    total_activities_detected = 0

    for s in sessions:
        unique_persons_total += int(s.unique_persons_count or 0)
        for act, cnt in (s.activity_counts or {}).items():
            activity_counts[act] = activity_counts.get(act, 0) + int(cnt)
            total_activities_detected += int(cnt)
        for act, dur in (s.activity_durations or {}).items():
            activity_durations[act] = round(activity_durations.get(act, 0.0) + float(dur), 2)

        if s.created_at:
            day_key = s.created_at.strftime("%Y-%m-%d")
            bucket = daily_sessions.setdefault(day_key, {"date": day_key, "sessions": 0, "duration": 0.0, "events": 0})
            bucket["sessions"] += 1
            bucket["duration"] = round(bucket["duration"] + float(s.duration_seconds or 0.0), 2)
            bucket["events"] += sum(int(v) for v in (s.activity_counts or {}).values())

        for tr in (s.transitions or []):
            label = f"{tr.get('from_activity')} -> {tr.get('to_activity')}"
            transition_edges[label] = transition_edges.get(label, 0) + 1

    activity_distribution = [
        {"name": act, "value": round(dur, 2), "count": activity_counts.get(act, 0)}
        for act, dur in sorted(activity_durations.items(), key=lambda x: x[1], reverse=True)
    ]

    activity_frequency = [
        {"activity": act, "count": cnt, "duration": round(activity_durations.get(act, 0.0), 2)}
        for act, cnt in sorted(activity_counts.items(), key=lambda x: x[1], reverse=True)
    ]

    # Activity detection over time (per session chronological trend)
    activity_over_time = [
        {
            "session": s.title[:22],
            "timestamp": s.created_at.isoformat() if s.created_at else "",
            "events": sum(int(v) for v in (s.activity_counts or {}).values()),
            "confidence": round(float(s.avg_confidence or 0.0) * 100, 1),
            "duration": round(float(s.duration_seconds or 0.0), 1),
        }
        for s in reversed(sessions[:15])
    ]

    transition_graph = [
        {
            "edge": edge,
            "source": edge.split(" -> ")[0],
            "target": edge.split(" -> ")[1],
            "count": count,
        }
        for edge, count in sorted(transition_edges.items(), key=lambda x: x[1], reverse=True)[:15]
    ]

    latest_events_rows = (
        db.query(ActivityEvent)
        .order_by(ActivityEvent.id.desc())
        .limit(12)
        .all()
    )
    latest_activities = [
        {
            "id": ev.id,
            "session_id": ev.session_id,
            "person_id": ev.person_id,
            "activity": ev.activity,
            "confidence": ev.confidence,
            "timestamp_sec": ev.timestamp_sec,
            "posture": ev.posture,
        }
        for ev in latest_events_rows
    ]

    latest_eval = (
        db.query(ModelEvaluationRecord)
        .order_by(ModelEvaluationRecord.evaluated_at.desc())
        .first()
    )

    active_jobs = db.query(VideoJob).filter(VideoJob.status.in_(["queued", "processing"])).count()

    recent_sessions = [
        {
            "id": s.id,
            "title": s.title,
            "session_type": s.session_type,
            "status": s.status,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "duration_seconds": s.duration_seconds,
            "dominant_activity": s.dominant_activity,
            "avg_confidence": s.avg_confidence,
            "unique_persons_count": s.unique_persons_count,
            "transitions_count": s.transitions_count,
        }
        for s in sessions[:6]
    ]

    return {
        "metrics": {
            "total_sessions": total_sessions,
            "activities_detected": total_activities_detected,
            "avg_confidence": avg_confidence,
            "total_processing_time": total_processing_time,
            "unique_persons_detected": unique_persons_total,
            "model_accuracy": latest_eval.accuracy if latest_eval else None,
            "evaluation_status": "evaluated" if latest_eval else "evaluation_pending",
        },
        "charts": {
            "activity_distribution": activity_distribution,
            "activity_frequency": activity_frequency,
            "activity_over_time": activity_over_time,
            "daily_session_activity": sorted(daily_sessions.values(), key=lambda x: x["date"]),
            "transition_graph": transition_graph,
        },
        "recent_sessions": recent_sessions,
        "latest_activities": latest_activities,
        "system_health": {
            "pose_backend": pose_estimator_service.backend_mode,
            "pose_model_ready": pose_estimator_service.model_ready,
            "classifier_loaded": activity_classifier_service.model_loaded,
            "classifier_model_name": activity_classifier_service.model_name,
            "classifier_version": activity_classifier_service.model_version,
            "active_video_jobs": active_jobs,
            "multi_person_supported": pose_estimator_service.multi_person_supported,
        },
    }
