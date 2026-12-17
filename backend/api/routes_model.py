import json
from pathlib import Path
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from backend.activity_recognition.classifier import activity_classifier_service
from backend.core.config import settings
from backend.database.db import get_db
from backend.models.session import ModelEvaluationRecord
from backend.schemas.api_schemas import ModelEvaluateRequest, ModelTrainRequest
from ml.datasets.loader import find_user_datasets
from ml.feature_extraction.pose_features import ACTIVITIES
from ml.train import evaluate_saved_models, train_models

router = APIRouter(prefix="/api/model", tags=["Model & Evaluation"])


@router.get("/metrics")
def get_model_metrics(db: Session = Depends(get_db)) -> Dict[str, Any]:
    meta_path = settings.MODEL_DIR / "model_metadata.json"
    training_info = None
    if meta_path.exists():
        try:
            training_info = json.loads(meta_path.read_text(encoding="utf-8"))
        except Exception:
            training_info = None

    latest_eval = (
        db.query(ModelEvaluationRecord)
        .order_by(ModelEvaluationRecord.evaluated_at.desc())
        .first()
    )

    datasets = [p.name for p in find_user_datasets(settings.DATASET_DIR)]

    if latest_eval is None:
        return {
            "evaluation_status": "evaluation_pending",
            "classifier_loaded": activity_classifier_service.model_loaded,
            "supported_activities": list(ACTIVITIES),
            "training_info": training_info,
            "available_datasets": datasets,
            "evaluation": None,
            "instructions": (
                "Evaluation Pending: No labeled test evaluation has been executed yet. "
                "Place a labeled .csv or .npz pose-sequence dataset in ml/datasets/ (or train the baseline model to create a held-out split) "
                "and click 'Run Evaluation' or call POST /api/model/evaluate."
            ),
        }

    return {
        "evaluation_status": "evaluated",
        "classifier_loaded": activity_classifier_service.model_loaded,
        "supported_activities": list(ACTIVITIES),
        "training_info": training_info,
        "available_datasets": datasets,
        "evaluation": {
            "id": latest_eval.id,
            "model_name": latest_eval.model_name,
            "model_version": latest_eval.model_version,
            "dataset_name": latest_eval.dataset_name,
            "dataset_source": latest_eval.dataset_source,
            "averaging_method": latest_eval.averaging_method,
            "train_samples": latest_eval.train_samples,
            "test_samples": latest_eval.test_samples,
            "accuracy": latest_eval.accuracy,
            "precision": latest_eval.precision,
            "recall": latest_eval.recall,
            "f1_score": latest_eval.f1_score,
            "per_class_metrics": latest_eval.per_class_metrics,
            "confusion_matrix": latest_eval.confusion_matrix,
            "class_labels": latest_eval.class_labels,
            "evaluated_at": latest_eval.evaluated_at.isoformat() if latest_eval.evaluated_at else None,
        },
    }


@router.get("/datasets")
def list_datasets() -> Dict[str, Any]:
    files = find_user_datasets(settings.DATASET_DIR)
    return {
        "dataset_dir": str(settings.DATASET_DIR),
        "datasets": [
            {
                "name": f.name,
                "size_bytes": f.stat().st_size,
                "type": "baseline_split" if f.name.startswith("baseline_") else "user_dataset",
            }
            for f in files
        ],
    }


@router.post("/datasets/upload")
async def upload_labeled_dataset(file: UploadFile = File(...)) -> Dict[str, Any]:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename")
    ext = Path(file.filename).suffix.lower()
    if ext not in {".csv", ".npz"}:
        raise HTTPException(status_code=400, detail="Only .csv and .npz labeled datasets are supported")
    settings.DATASET_DIR.mkdir(parents=True, exist_ok=True)
    safe_name = Path(file.filename).name
    target = settings.DATASET_DIR / safe_name
    content = await file.read()
    target.write_bytes(content)
    return {"uploaded": True, "filename": safe_name, "size_bytes": len(content)}


@router.post("/train")
def train_activity_model(payload: ModelTrainRequest) -> Dict[str, Any]:
    try:
        metadata = train_models(
            dataset_source=payload.dataset_source,
            model_type=payload.model_type,
            epochs=payload.epochs,
            samples_per_class=payload.samples_per_class,
        )
        activity_classifier_service.load_models()
        return {"status": "trained", "training_info": metadata}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Model training failed: {exc}")


@router.post("/evaluate")
def evaluate_activity_model(
    payload: ModelEvaluateRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    try:
        ds_path = (settings.DATASET_DIR / payload.dataset_path) if payload.dataset_path else None
        result = evaluate_saved_models(
            dataset_path=ds_path,
            averaging_method=payload.averaging_method,
            model_type=payload.model_type,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Model evaluation failed: {exc}")

    record = ModelEvaluationRecord(
        model_name=result["model_name"],
        model_version=result["model_version"],
        dataset_name=result["dataset_name"],
        dataset_source=result["dataset_source"],
        averaging_method=result["averaging_method"],
        train_samples=result["train_samples"],
        test_samples=result["test_samples"],
        accuracy=result["accuracy"],
        precision=result["precision"],
        recall=result["recall"],
        f1_score=result["f1_score"],
        per_class_metrics=result["per_class_metrics"],
        confusion_matrix=result["confusion_matrix"],
        class_labels=result["class_labels"],
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return {
        "evaluation_status": "evaluated",
        "evaluation": {
            "id": record.id,
            "model_name": record.model_name,
            "model_version": record.model_version,
            "dataset_name": record.dataset_name,
            "dataset_source": record.dataset_source,
            "averaging_method": record.averaging_method,
            "train_samples": record.train_samples,
            "test_samples": record.test_samples,
            "accuracy": record.accuracy,
            "precision": record.precision,
            "recall": record.recall,
            "f1_score": record.f1_score,
            "per_class_metrics": record.per_class_metrics,
            "confusion_matrix": record.confusion_matrix,
            "class_labels": record.class_labels,
            "evaluated_at": record.evaluated_at.isoformat() if record.evaluated_at else None,
        },
    }
