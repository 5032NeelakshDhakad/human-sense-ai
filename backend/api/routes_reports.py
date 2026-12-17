from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.database.db import get_db
from backend.models.session import AnalysisSession, ModelEvaluationRecord
from backend.reports.generator import (
    generate_session_csv,
    generate_session_json,
    generate_session_pdf,
)

router = APIRouter(prefix="/api/reports", tags=["Reports"])


@router.get("/{session_id}/pdf")
def export_pdf_report(session_id: str, db: Session = Depends(get_db)) -> FileResponse:
    session_obj = db.query(AnalysisSession).filter(AnalysisSession.id == session_id).first()
    if not session_obj:
        raise HTTPException(status_code=404, detail="Session not found")

    latest_eval = (
        db.query(ModelEvaluationRecord)
        .order_by(ModelEvaluationRecord.evaluated_at.desc())
        .first()
    )
    pdf_path = generate_session_pdf(session_obj, latest_eval=latest_eval)
    return FileResponse(
        path=str(pdf_path),
        media_type="application/pdf",
        filename=f"human_sense_report_{session_id[:8]}.pdf",
    )


@router.get("/{session_id}/csv")
def export_csv_report(session_id: str, db: Session = Depends(get_db)) -> Response:
    session_obj = db.query(AnalysisSession).filter(AnalysisSession.id == session_id).first()
    if not session_obj:
        raise HTTPException(status_code=404, detail="Session not found")

    csv_content = generate_session_csv(session_obj)
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="human_sense_events_{session_id[:8]}.csv"'},
    )


@router.get("/{session_id}/json")
def export_json_report(session_id: str, db: Session = Depends(get_db)) -> Response:
    session_obj = db.query(AnalysisSession).filter(AnalysisSession.id == session_id).first()
    if not session_obj:
        raise HTTPException(status_code=404, detail="Session not found")

    latest_eval = (
        db.query(ModelEvaluationRecord)
        .order_by(ModelEvaluationRecord.evaluated_at.desc())
        .first()
    )
    json_content = generate_session_json(session_obj, latest_eval=latest_eval)
    return Response(
        content=json_content,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="human_sense_session_{session_id[:8]}.json"'},
    )
