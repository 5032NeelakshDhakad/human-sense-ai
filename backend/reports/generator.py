import csv
import io
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from reportlab.graphics.shapes import Drawing, Line, PolyLine, Rect, String as GString
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from backend.core.config import settings
from backend.models.session import AnalysisSession, ModelEvaluationRecord


def generate_session_csv(session: AnalysisSession) -> str:
    """Generate CSV containing timestamped activity records for a session."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "session_id",
            "event_id",
            "person_id",
            "timestamp_sec",
            "frame_index",
            "activity",
            "confidence",
            "posture",
            "movement_intensity",
            "left_elbow_deg",
            "right_elbow_deg",
            "left_knee_deg",
            "right_knee_deg",
            "hip_angle_deg",
            "body_inclination_deg",
            "body_center_x",
            "body_center_y",
        ]
    )

    events = sorted(session.events, key=lambda e: (e.timestamp_sec, e.frame_index))
    for ev in events:
        ja = ev.joint_angles or {}
        bc = ev.body_center or {}
        writer.writerow(
            [
                session.id,
                ev.id,
                ev.person_id,
                round(float(ev.timestamp_sec), 3),
                ev.frame_index,
                ev.activity,
                round(float(ev.confidence), 4),
                ev.posture or "",
                round(float(ev.movement_intensity), 4),
                ja.get("left_elbow", ""),
                ja.get("right_elbow", ""),
                ja.get("left_knee", ""),
                ja.get("right_knee", ""),
                ja.get("hip_angle", ""),
                ja.get("body_inclination", ""),
                bc.get("x", ""),
                bc.get("y", ""),
            ]
        )
    return output.getvalue()


def generate_session_json(
    session: AnalysisSession,
    latest_eval: Optional[ModelEvaluationRecord] = None,
) -> str:
    """Generate structured JSON export from actual session analysis records."""
    payload: Dict[str, Any] = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "platform": settings.APP_NAME,
        "session": {
            "id": session.id,
            "title": session.title,
            "session_type": session.session_type,
            "status": session.status,
            "created_at": session.created_at.isoformat() if session.created_at else None,
            "ended_at": session.ended_at.isoformat() if session.ended_at else None,
            "duration_seconds": session.duration_seconds,
            "total_frames": session.total_frames,
            "processed_frames": session.processed_frames,
            "avg_confidence": session.avg_confidence,
            "avg_inference_ms": session.avg_inference_ms,
            "unique_persons_count": session.unique_persons_count,
            "dominant_activity": session.dominant_activity,
            "activities_detected": session.activities_detected,
            "activity_durations": session.activity_durations,
            "activity_counts": session.activity_counts,
            "transitions_count": session.transitions_count,
            "timeline_segments": session.timeline_segments,
            "transitions": session.transitions,
            "joint_angle_summary": session.joint_angle_summary,
            "trajectory_points": session.trajectory_points,
            "person_summaries": session.person_summaries,
            "behaviour_observations": session.behaviour_observations,
            "video_metadata": session.video_metadata,
            "processing_stats": session.processing_stats,
        },
        "model_evaluation": (
            {
                "model_name": latest_eval.model_name,
                "model_version": latest_eval.model_version,
                "dataset_name": latest_eval.dataset_name,
                "averaging_method": latest_eval.averaging_method,
                "accuracy": latest_eval.accuracy,
                "precision": latest_eval.precision,
                "recall": latest_eval.recall,
                "f1_score": latest_eval.f1_score,
                "evaluated_at": latest_eval.evaluated_at.isoformat() if latest_eval.evaluated_at else None,
            }
            if latest_eval
            else None
        ),
        "events": [
            {
                "id": ev.id,
                "person_id": ev.person_id,
                "timestamp_sec": ev.timestamp_sec,
                "frame_index": ev.frame_index,
                "activity": ev.activity,
                "confidence": ev.confidence,
                "top_predictions": ev.top_predictions,
                "joint_angles": ev.joint_angles,
                "body_center": ev.body_center,
                "movement_intensity": ev.movement_intensity,
                "posture": ev.posture,
            }
            for ev in session.events
        ],
    }
    return json.dumps(payload, indent=2)


def _build_trajectory_drawing(trajectory_points: List[Dict[str, Any]]) -> Drawing:
    width, height = 460, 170
    d = Drawing(width, height)
    d.add(Rect(0, 0, width, height, fillColor=colors.HexColor("#0F172A"), strokeColor=colors.HexColor("#334155"), strokeWidth=1))

    # Grid lines
    for i in range(1, 4):
        y = height * i / 4.0
        d.add(Line(0, y, width, y, strokeColor=colors.HexColor("#1E293B"), strokeWidth=0.6))
        x = width * i / 4.0
        d.add(Line(x, 0, x, height, strokeColor=colors.HexColor("#1E293B"), strokeWidth=0.6))

    if not trajectory_points:
        d.add(GString(16, height / 2, "No movement trajectory points recorded.", fillColor=colors.HexColor("#94A3B8"), fontSize=9))
        return d

    # Group by person_id
    by_person: Dict[int, List[float]] = {}
    for pt in trajectory_points[:500]:
        pid = int(pt.get("person_id", 1))
        px = max(0.0, min(1.0, float(pt.get("x", 0.5)))) * (width - 24) + 12
        # Flip y so top of video frame is top of plot
        py = (1.0 - max(0.0, min(1.0, float(pt.get("y", 0.5))))) * (height - 24) + 12
        by_person.setdefault(pid, []).extend([px, py])

    palette = [colors.HexColor("#22D3EE"), colors.HexColor("#8B5CF6"), colors.HexColor("#10B981"), colors.HexColor("#F59E0B")]
    for idx, (pid, coords) in enumerate(by_person.items()):
        if len(coords) >= 4:
            d.add(PolyLine(coords, strokeColor=palette[idx % len(palette)], strokeWidth=1.8))

    d.add(
        GString(
            10,
            6,
            "Image-plane normalized body-center trajectory (uncalibrated camera space)",
            fillColor=colors.HexColor("#94A3B8"),
            fontSize=7.5,
        )
    )
    return d


def generate_session_pdf(
    session: AnalysisSession,
    latest_eval: Optional[ModelEvaluationRecord] = None,
) -> Path:
    """
    Generate a complete, professionally formatted PDF analysis report saved under storage/reports/.
    """
    settings.REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    pdf_path = settings.REPORTS_DIR / f"human_sense_report_{session.id}.pdf"

    doc = SimpleDocTemplate(
        str(pdf_path),
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "HSTitle",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=colors.HexColor("#1E1B4B"),
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "HSSubtitle",
        parent=styles["Normal"],
        fontSize=9.5,
        textColor=colors.HexColor("#475569"),
        spaceAfter=12,
    )
    section_style = ParagraphStyle(
        "HSSection",
        parent=styles["Heading2"],
        fontSize=12,
        textColor=colors.HexColor("#312E81"),
        spaceBefore=10,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "HSBody",
        parent=styles["Normal"],
        fontSize=9.5,
        leading=13.5,
        textColor=colors.HexColor("#1E293B"),
    )

    story: List[Any] = []

    # 1. Project Branding
    story.append(Paragraph("HUMAN SENSE AI — Activity & Behaviour Analysis Report", title_style))
    generated_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    story.append(
        Paragraph(
            f"Generated: {generated_str} &nbsp;|&nbsp; Session ID: <b>{session.id}</b>",
            subtitle_style,
        )
    )

    # 2. Session Information
    story.append(Paragraph("1. Session Information", section_style))
    session_rows = [
        ["Title", session.title, "Session Type", session.session_type],
        ["Status", session.status, "Duration", f"{session.duration_seconds:.2f} s"],
        ["Dominant Activity", session.dominant_activity or "None", "Avg Confidence", f"{session.avg_confidence * 100:.1f}%"],
        ["Persons Detected", str(session.unique_persons_count), "Avg Inference", f"{session.avg_inference_ms:.2f} ms"],
        ["Processed Frames", str(session.processed_frames), "Transitions", str(session.transitions_count)],
    ]
    t_info = Table(session_rows, colWidths=[34 * mm, 52 * mm, 34 * mm, 52 * mm])
    t_info.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F1F5F9")),
                ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#F1F5F9")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("PADDING", (0, 0), (-1, -1), 5),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
            ]
        )
    )
    story.append(t_info)

    # 3 & 4. Activity Summary & Duration Table
    story.append(Paragraph("2. Activity Summary & Duration Breakdown", section_style))
    durations = session.activity_durations or {}
    counts = session.activity_counts or {}
    if durations:
        total_dur = max(sum(durations.values()), 1e-6)
        act_rows = [["Activity", "Duration (s)", "Share (%)", "Sample Events"]]
        for act, dur in sorted(durations.items(), key=lambda x: x[1], reverse=True):
            act_rows.append(
                [
                    act,
                    f"{dur:.2f}",
                    f"{(dur / total_dur) * 100:.1f}%",
                    str(counts.get(act, 0)),
                ]
            )
        t_act = Table(act_rows, colWidths=[60 * mm, 36 * mm, 36 * mm, 40 * mm])
        t_act.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E1B4B")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(t_act)
    else:
        story.append(Paragraph("No activity durations recorded.", body_style))

    # 5. Activity Transition Analysis
    story.append(Paragraph("3. Activity Transition Analysis", section_style))
    transitions = session.transitions or []
    if transitions:
        tr_rows = [["#", "Transition", "Timestamp (s)", "Confidence"]]
        for tr in transitions[:20]:
            tr_rows.append(
                [
                    str(tr.get("id", "")),
                    tr.get("label", f"{tr.get('from_activity')} -> {tr.get('to_activity')}"),
                    f"{float(tr.get('timestamp_sec', 0.0)):.2f}",
                    f"{float(tr.get('confidence', 0.0)) * 100:.1f}%",
                ]
            )
        t_tr = Table(tr_rows, colWidths=[16 * mm, 92 * mm, 32 * mm, 32 * mm])
        t_tr.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#312E81")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("PADDING", (0, 0), (-1, -1), 4.5),
                ]
            )
        )
        story.append(t_tr)
    else:
        story.append(Paragraph("No activity transitions detected during this session.", body_style))

    # 6 & 7. Confidence Statistics & Joint Angle Analysis
    story.append(Paragraph("4. Confidence & Joint Angle Biomechanics", section_style))
    ja_summary = session.joint_angle_summary or {}
    if ja_summary:
        ja_rows = [["Joint Metric", "Mean (deg)", "Min (deg)", "Max (deg)", "Std Dev"]]
        for joint, stats in ja_summary.items():
            ja_rows.append(
                [
                    joint.replace("_", " ").title(),
                    f"{stats.get('mean', 0.0):.1f}",
                    f"{stats.get('min', 0.0):.1f}",
                    f"{stats.get('max', 0.0):.1f}",
                    f"{stats.get('std', 0.0):.1f}",
                ]
            )
        t_ja = Table(ja_rows, colWidths=[56 * mm, 29 * mm, 29 * mm, 29 * mm, 29 * mm])
        t_ja.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("PADDING", (0, 0), (-1, -1), 4.5),
                ]
            )
        )
        story.append(t_ja)
    else:
        story.append(Paragraph("No joint angle measurements available.", body_style))

    # 8. Movement Trajectory Visualization
    story.append(Paragraph("5. Movement Trajectory Visualization", section_style))
    story.append(_build_trajectory_drawing(session.trajectory_points or []))
    story.append(Spacer(1, 6))

    # 9. Model Evaluation Metrics (if available)
    story.append(Paragraph("6. Model Evaluation Status", section_style))
    if latest_eval is not None:
        story.append(
            Paragraph(
                f"Model: <b>{latest_eval.model_name}</b> ({latest_eval.model_version}) &nbsp;|&nbsp; "
                f"Dataset: {latest_eval.dataset_name} ({latest_eval.test_samples} test samples)<br/>"
                f"Accuracy: <b>{latest_eval.accuracy * 100:.2f}%</b> &nbsp;|&nbsp; "
                f"Precision ({latest_eval.averaging_method}): {latest_eval.precision * 100:.2f}% &nbsp;|&nbsp; "
                f"Recall: {latest_eval.recall * 100:.2f}% &nbsp;|&nbsp; "
                f"F1-Score: {latest_eval.f1_score * 100:.2f}%",
                body_style,
            )
        )
    else:
        story.append(
            Paragraph(
                "Evaluation Pending: No labeled evaluation run has been recorded in the database yet.",
                body_style,
            )
        )

    # 10. Evidence-Based Conclusion
    story.append(Paragraph("7. Observed Session Summary", section_style))
    observations = session.behaviour_observations or []
    if observations:
        for obs in observations:
            story.append(Paragraph(f"• {obs}", body_style))
    else:
        story.append(Paragraph("No automated observations available for this session.", body_style))

    doc.build(story)
    return pdf_path
