from pathlib import Path
from typing import Any, Dict
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.database.db import get_db
from backend.models.session import AnalysisSession, AppSettings, VideoJob
from backend.schemas.api_schemas import AppSettingsSchema

router = APIRouter(prefix="/api", tags=["Settings"])


def _get_or_create_settings(db: Session) -> AppSettings:
    cfg = db.query(AppSettings).filter(AppSettings.id == 1).first()
    if cfg is None:
        cfg = AppSettings(
            id=1,
            confidence_threshold=settings.DEFAULT_CONFIDENCE_THRESHOLD,
            landmark_threshold=settings.DEFAULT_LANDMARK_THRESHOLD,
            smoothing_window=settings.DEFAULT_SMOOTHING_WINDOW,
            temporal_window_size=settings.TEMPORAL_WINDOW_SIZE,
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


@router.get("/settings", response_model=AppSettingsSchema)
def get_settings(db: Session = Depends(get_db)) -> AppSettings:
    return _get_or_create_settings(db)


@router.put("/settings", response_model=AppSettingsSchema)
def update_settings(payload: AppSettingsSchema, db: Session = Depends(get_db)) -> AppSettings:
    cfg = _get_or_create_settings(db)
    for field, val in payload.model_dump().items():
        setattr(cfg, field, val)
    db.commit()
    db.refresh(cfg)
    return cfg


def _dir_size_mb(path: Path) -> float:
    if not path.exists():
        return 0.0
    total = sum(p.stat().st_size for p in path.rglob("*") if p.is_file())
    return round(total / (1024 * 1024), 2)


@router.get("/storage/info")
def get_storage_info(db: Session = Depends(get_db)) -> Dict[str, Any]:
    return {
        "database_path": str(settings.STORAGE_DIR / "human_sense.db"),
        "uploads_mb": _dir_size_mb(settings.UPLOAD_DIR),
        "processed_mb": _dir_size_mb(settings.PROCESSED_DIR),
        "reports_mb": _dir_size_mb(settings.REPORTS_DIR),
        "models_mb": _dir_size_mb(settings.MODEL_DIR),
        "total_sessions": db.query(AnalysisSession).count(),
        "total_video_jobs": db.query(VideoJob).count(),
    }
