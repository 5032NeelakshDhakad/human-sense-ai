import shutil
import uuid
from pathlib import Path
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.database.db import get_db
from backend.models.session import AnalysisSession, VideoJob
from backend.schemas.api_schemas import VideoAnalyzeRequest, VideoJobStatusOut, VideoUploadResponse
from backend.services.video_processor import extract_video_metadata, video_analysis_manager
from backend.api.routes_sessions import _serialize_session_detail

router = APIRouter(prefix="/api/video", tags=["Video Analysis"])

ALLOWED_EXTENSIONS = {".mp4", ".avi", ".mov", ".webm"}


@router.post("/upload", response_model=VideoUploadResponse)
async def upload_video(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> VideoUploadResponse:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing video filename.")

    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported video format '{ext}'. Supported formats: MP4, AVI, MOV, WebM.",
        )

    job_id = str(uuid.uuid4())
    settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    stored_path = settings.UPLOAD_DIR / f"{job_id}{ext}"

    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    total_written = 0
    try:
        with stored_path.open("wb") as buffer:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total_written += len(chunk)
                if total_written > max_bytes:
                    buffer.close()
                    stored_path.unlink(missing_ok=True)
                    raise HTTPException(
                        status_code=413,
                        detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
                    )
                buffer.write(chunk)
    except HTTPException:
        raise
    except Exception as exc:
        stored_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Failed to save uploaded video: {exc}")

    try:
        meta = extract_video_metadata(stored_path)
    except ValueError as exc:
        stored_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=str(exc))

    job = VideoJob(
        id=job_id,
        original_filename=file.filename,
        stored_path=str(stored_path),
        file_size_bytes=total_written,
        status="uploaded",
        progress=0.0,
        total_frames=int(meta.get("frame_count", 0)),
        video_metadata=meta,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    return VideoUploadResponse(
        job_id=job.id,
        original_filename=job.original_filename,
        file_size_bytes=job.file_size_bytes,
        status=job.status,
        video_metadata=meta,
    )


@router.post("/analyze", response_model=VideoJobStatusOut)
def start_video_analysis(
    payload: VideoAnalyzeRequest,
    db: Session = Depends(get_db),
) -> VideoJob:
    job = db.query(VideoJob).filter(VideoJob.id == payload.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Video job not found")
    if job.status in {"processing", "queued"}:
        raise HTTPException(status_code=409, detail="Video analysis is already in progress for this job")
    if not Path(job.stored_path).exists():
        raise HTTPException(status_code=404, detail="Uploaded video file no longer exists on disk")

    job.status = "queued"
    job.progress = 0.0
    job.cancel_requested = False
    job.error_message = None
    db.commit()
    db.refresh(job)

    video_analysis_manager.start_job(
        job_id=job.id,
        title=payload.title,
        confidence_threshold=payload.confidence_threshold,
        landmark_threshold=payload.landmark_threshold,
        smoothing_window=payload.smoothing_window,
        multi_person_mode=payload.multi_person_mode,
        sample_stride=payload.sample_stride,
        annotate_video=payload.annotate_video,
    )
    return job


@router.get("/jobs", response_model=List[VideoJobStatusOut])
def list_video_jobs(db: Session = Depends(get_db)) -> List[VideoJob]:
    return db.query(VideoJob).order_by(VideoJob.created_at.desc()).limit(25).all()


@router.get("/jobs/{job_id}", response_model=VideoJobStatusOut)
def get_video_job_status(job_id: str, db: Session = Depends(get_db)) -> VideoJob:
    job = db.query(VideoJob).filter(VideoJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Video job not found")
    return job


@router.post("/jobs/{job_id}/cancel", response_model=VideoJobStatusOut)
def cancel_video_job(job_id: str, db: Session = Depends(get_db)) -> VideoJob:
    job = db.query(VideoJob).filter(VideoJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Video job not found")
    job.cancel_requested = True
    if job.status in {"uploaded", "queued"}:
        job.status = "cancelled"
    db.commit()
    db.refresh(job)
    return job


@router.get("/jobs/{job_id}/result")
def get_video_job_result(job_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    job = db.query(VideoJob).filter(VideoJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Video job not found")
    if job.status != "completed" or not job.session_id:
        raise HTTPException(status_code=400, detail=f"Job is not completed yet (status={job.status})")
    session_obj = db.query(AnalysisSession).filter(AnalysisSession.id == job.session_id).first()
    if not session_obj:
        raise HTTPException(status_code=404, detail="Associated analysis session not found")
    return {
        "job": {
            "id": job.id,
            "status": job.status,
            "annotated_path": job.annotated_path,
            "original_filename": job.original_filename,
        },
        "session": _serialize_session_detail(session_obj),
    }


@router.get("/jobs/{job_id}/download")
def download_annotated_video(job_id: str, db: Session = Depends(get_db)) -> FileResponse:
    job = db.query(VideoJob).filter(VideoJob.id == job_id).first()
    if not job or not job.annotated_path:
        raise HTTPException(status_code=404, detail="Annotated video not available for this job")
    filename = Path(job.annotated_path).name
    file_path = settings.PROCESSED_DIR / filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Processed video file missing on disk")
    media_type = "video/webm" if file_path.suffix == ".webm" else "video/mp4"
    return FileResponse(path=str(file_path), media_type=media_type, filename=filename)
