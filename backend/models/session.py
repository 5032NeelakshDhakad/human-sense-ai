import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from backend.database.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AnalysisSession(Base):
    __tablename__ = "analysis_sessions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    title = Column(String(200), nullable=False, default="Untitled Analysis Session")
    session_type = Column(String(32), nullable=False, default="live_webcam")  # live_webcam | video_upload
    status = Column(String(32), nullable=False, default="active")  # active | completed | failed | cancelled
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    ended_at = Column(DateTime(timezone=True), nullable=True)

    duration_seconds = Column(Float, nullable=False, default=0.0)
    total_frames = Column(Integer, nullable=False, default=0)
    processed_frames = Column(Integer, nullable=False, default=0)
    avg_confidence = Column(Float, nullable=False, default=0.0)
    avg_inference_ms = Column(Float, nullable=False, default=0.0)
    unique_persons_count = Column(Integer, nullable=False, default=0)

    dominant_activity = Column(String(64), nullable=True)
    activities_detected = Column(JSON, nullable=False, default=list)
    activity_durations = Column(JSON, nullable=False, default=dict)
    activity_counts = Column(JSON, nullable=False, default=dict)
    transitions_count = Column(Integer, nullable=False, default=0)

    timeline_segments = Column(JSON, nullable=False, default=list)
    transitions = Column(JSON, nullable=False, default=list)
    joint_angle_summary = Column(JSON, nullable=False, default=dict)
    trajectory_points = Column(JSON, nullable=False, default=list)
    person_summaries = Column(JSON, nullable=False, default=dict)
    behaviour_observations = Column(JSON, nullable=False, default=list)
    video_metadata = Column(JSON, nullable=True)
    annotated_video_path = Column(String(500), nullable=True)
    processing_stats = Column(JSON, nullable=False, default=dict)
    notes = Column(Text, nullable=True)

    events = relationship(
        "ActivityEvent",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="ActivityEvent.timestamp_sec",
    )


class ActivityEvent(Base):
    __tablename__ = "activity_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    session_id = Column(String(36), ForeignKey("analysis_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    person_id = Column(Integer, nullable=False, default=1)
    timestamp_sec = Column(Float, nullable=False, default=0.0)
    frame_index = Column(Integer, nullable=False, default=0)
    activity = Column(String(64), nullable=False)
    confidence = Column(Float, nullable=False, default=0.0)
    top_predictions = Column(JSON, nullable=False, default=list)
    joint_angles = Column(JSON, nullable=False, default=dict)
    body_center = Column(JSON, nullable=True)
    movement_intensity = Column(Float, nullable=False, default=0.0)
    posture = Column(String(64), nullable=True)

    session = relationship("AnalysisSession", back_populates="events")


class VideoJob(Base):
    __tablename__ = "video_jobs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id = Column(String(36), nullable=True)
    original_filename = Column(String(255), nullable=False)
    stored_path = Column(String(500), nullable=False)
    annotated_path = Column(String(500), nullable=True)
    file_size_bytes = Column(Integer, nullable=False, default=0)
    status = Column(String(32), nullable=False, default="uploaded")  # uploaded | queued | processing | completed | cancelled | failed
    progress = Column(Float, nullable=False, default=0.0)
    current_frame = Column(Integer, nullable=False, default=0)
    total_frames = Column(Integer, nullable=False, default=0)
    video_metadata = Column(JSON, nullable=False, default=dict)
    error_message = Column(Text, nullable=True)
    cancel_requested = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class AppSettings(Base):
    __tablename__ = "app_settings"

    id = Column(Integer, primary_key=True, default=1)
    selected_camera_id = Column(String(128), nullable=True)
    confidence_threshold = Column(Float, nullable=False, default=0.55)
    landmark_threshold = Column(Float, nullable=False, default=0.50)
    smoothing_window = Column(Integer, nullable=False, default=8)
    temporal_window_size = Column(Integer, nullable=False, default=15)
    target_fps = Column(Integer, nullable=False, default=15)
    multi_person_mode = Column(Boolean, nullable=False, default=False)
    skeleton_color = Column(String(32), nullable=False, default="#22D3EE")
    show_skeleton = Column(Boolean, nullable=False, default=True)
    show_landmarks = Column(Boolean, nullable=False, default=True)
    show_angles = Column(Boolean, nullable=False, default=True)
    show_bbox = Column(Boolean, nullable=False, default=True)
    model_type = Column(String(32), nullable=False, default="ensemble")  # random_forest | lstm | ensemble
    theme_mode = Column(String(16), nullable=False, default="dark")
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class ModelEvaluationRecord(Base):
    __tablename__ = "model_evaluations"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    model_name = Column(String(128), nullable=False)
    model_version = Column(String(64), nullable=False)
    dataset_name = Column(String(200), nullable=False)
    dataset_source = Column(String(128), nullable=False)
    averaging_method = Column(String(32), nullable=False, default="weighted")
    train_samples = Column(Integer, nullable=False, default=0)
    test_samples = Column(Integer, nullable=False, default=0)
    accuracy = Column(Float, nullable=False)
    precision = Column(Float, nullable=False)
    recall = Column(Float, nullable=False)
    f1_score = Column(Float, nullable=False)
    per_class_metrics = Column(JSON, nullable=False, default=dict)
    confusion_matrix = Column(JSON, nullable=False, default=list)
    class_labels = Column(JSON, nullable=False, default=list)
    evaluated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
