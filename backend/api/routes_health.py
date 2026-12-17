from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.activity_recognition.classifier import activity_classifier_service
from backend.computer_vision.pose_estimator import pose_estimator_service
from backend.core.config import settings
from backend.database.db import get_db
from backend.models.session import ModelEvaluationRecord
from backend.schemas.api_schemas import HealthResponse
from ml.feature_extraction.pose_features import ACTIVITIES

router = APIRouter(prefix="/api", tags=["Health"])


@router.get("/health", response_model=HealthResponse)
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    db_ok = False
    eval_status = "evaluation_pending"
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
        latest_eval = (
            db.query(ModelEvaluationRecord)
            .order_by(ModelEvaluationRecord.evaluated_at.desc())
            .first()
        )
        if latest_eval is not None:
            eval_status = "evaluated"
    except Exception:
        db_ok = False

    return HealthResponse(
        status="ok" if db_ok else "degraded",
        app_name=settings.APP_NAME,
        environment=settings.APP_ENV,
        database_connected=db_ok,
        pose_backend=pose_estimator_service.backend_mode,
        pose_model_ready=pose_estimator_service.model_ready,
        pose_backend_detail=pose_estimator_service.detail,
        classifier_loaded=activity_classifier_service.model_loaded,
        classifier_model_name=activity_classifier_service.model_name,
        classifier_version=activity_classifier_service.model_version,
        supported_activities=list(ACTIVITIES),
        multi_person_supported=pose_estimator_service.multi_person_supported,
        evaluation_status=eval_status,
        timestamp=datetime.now(timezone.utc),
    )
