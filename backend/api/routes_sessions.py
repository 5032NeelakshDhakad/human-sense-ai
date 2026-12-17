from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from backend.database.db import get_db
from backend.models.session import ActivityEvent, AnalysisSession
from backend.schemas.api_schemas import (
    SessionCreateRequest,
    SessionDetailOut,
    SessionFinalizeRequest,
    SessionSummaryOut,
)
from backend.services.video_processor import finalize_session_record

router = APIRouter(prefix="/api/sessions", tags=["Sessions"])


@router.post("", response_model=SessionSummaryOut)
def create_session(payload: SessionCreateRequest, db: Session = Depends(get_db)) -> AnalysisSession:
    session_obj = AnalysisSession(
        title=payload.title,
        session_type=payload.session_type,
        status="active",
        notes=payload.notes,
    )
    db.add(session_obj)
    db.commit()
    db.refresh(session_obj)
    return session_obj


@router.post("/{session_id}/finalize", response_model=SessionDetailOut)
def finalize_session(
    session_id: str,
    payload: SessionFinalizeRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    session_obj = db.query(AnalysisSession).filter(AnalysisSession.id == session_id).first()
    if not session_obj:
        raise HTTPException(status_code=404, detail="Session not found")

    if payload.title:
        session_obj.title = payload.title
    if payload.notes is not None:
        session_obj.notes = payload.notes

    events_dicts = [ev.model_dump() for ev in payload.events]
    session_obj = finalize_session_record(
        db=db,
        session_obj=session_obj,
        events_dicts=events_dicts,
        duration_seconds=payload.duration_seconds,
        total_frames=payload.total_frames,
        processed_frames=payload.processed_frames,
        avg_inference_ms=payload.avg_inference_ms,
        processing_stats=payload.processing_stats,
    )
    return _serialize_session_detail(session_obj)


@router.get("", response_model=List[SessionSummaryOut])
def list_sessions(
    search: Optional[str] = Query(default=None),
    activity: Optional[str] = Query(default=None),
    session_type: Optional[str] = Query(default=None),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    sort_by: str = Query(default="created_at"),
    sort_order: str = Query(default="desc"),
    db: Session = Depends(get_db),
) -> List[AnalysisSession]:
    query = db.query(AnalysisSession)

    if session_type and session_type != "all":
        query = query.filter(AnalysisSession.session_type == session_type)

    if sort_by == "duration":
        col = AnalysisSession.duration_seconds
    elif sort_by == "confidence":
        col = AnalysisSession.avg_confidence
    else:
        col = AnalysisSession.created_at

    query = query.order_by(col.asc() if sort_order == "asc" else col.desc())
    sessions = query.all()

    filtered: List[AnalysisSession] = []
    for s in sessions:
        if search:
            term = search.lower()
            if term not in (s.title or "").lower() and term not in (s.id or "").lower() and term not in (s.dominant_activity or "").lower():
                continue
        if activity and activity != "all":
            if activity not in (s.activities_detected or []):
                continue
        if date_from and s.created_at:
            if s.created_at.strftime("%Y-%m-%d") < date_from:
                continue
        if date_to and s.created_at:
            if s.created_at.strftime("%Y-%m-%d") > date_to:
                continue
        filtered.append(s)

    return filtered


@router.get("/{session_id}", response_model=SessionDetailOut)
def get_session_detail(session_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    session_obj = db.query(AnalysisSession).filter(AnalysisSession.id == session_id).first()
    if not session_obj:
        raise HTTPException(status_code=404, detail="Session not found")
    return _serialize_session_detail(session_obj)


@router.delete("/{session_id}")
def delete_session(session_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    session_obj = db.query(AnalysisSession).filter(AnalysisSession.id == session_id).first()
    if not session_obj:
        raise HTTPException(status_code=404, detail="Session not found")
    db.delete(session_obj)
    db.commit()
    return {"deleted": True, "session_id": session_id}


def _serialize_session_detail(session_obj: AnalysisSession) -> Dict[str, Any]:
    return {
        "id": session_obj.id,
        "title": session_obj.title,
        "session_type": session_obj.session_type,
        "status": session_obj.status,
        "created_at": session_obj.created_at,
        "ended_at": session_obj.ended_at,
        "duration_seconds": session_obj.duration_seconds,
        "total_frames": session_obj.total_frames,
        "processed_frames": session_obj.processed_frames,
        "avg_confidence": session_obj.avg_confidence,
        "avg_inference_ms": session_obj.avg_inference_ms,
        "unique_persons_count": session_obj.unique_persons_count,
        "dominant_activity": session_obj.dominant_activity,
        "activities_detected": session_obj.activities_detected or [],
        "activity_durations": session_obj.activity_durations or {},
        "activity_counts": session_obj.activity_counts or {},
        "transitions_count": session_obj.transitions_count or 0,
        "annotated_video_path": session_obj.annotated_video_path,
        "timeline_segments": session_obj.timeline_segments or [],
        "transitions": session_obj.transitions or [],
        "joint_angle_summary": session_obj.joint_angle_summary or {},
        "trajectory_points": session_obj.trajectory_points or [],
        "person_summaries": session_obj.person_summaries or {},
        "behaviour_observations": session_obj.behaviour_observations or [],
        "video_metadata": session_obj.video_metadata,
        "processing_stats": session_obj.processing_stats or {},
        "notes": session_obj.notes,
        "events": [
            {
                "id": ev.id,
                "person_id": ev.person_id,
                "timestamp_sec": ev.timestamp_sec,
                "frame_index": ev.frame_index,
                "activity": ev.activity,
                "confidence": ev.confidence,
                "top_predictions": ev.top_predictions or [],
                "joint_angles": ev.joint_angles or {},
                "body_center": ev.body_center,
                "movement_intensity": ev.movement_intensity,
                "posture": ev.posture,
            }
            for ev in session_obj.events[:2000]
        ],
    }
