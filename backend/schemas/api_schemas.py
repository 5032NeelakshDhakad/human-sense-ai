from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    status: str
    app_name: str
    environment: str
    database_connected: bool
    pose_backend: str
    pose_model_ready: bool
    pose_backend_detail: str
    classifier_loaded: bool
    classifier_model_name: Optional[str] = None
    classifier_version: Optional[str] = None
    supported_activities: List[str]
    multi_person_supported: bool
    evaluation_status: str
    timestamp: datetime


class SessionCreateRequest(BaseModel):
    title: str = Field(default="Live Webcam Session", max_length=200)
    session_type: str = Field(default="live_webcam")
    notes: Optional[str] = None


class ActivityEventInput(BaseModel):
    person_id: int = 1
    timestamp_sec: float
    frame_index: int = 0
    activity: str
    confidence: float
    top_predictions: List[Dict[str, Any]] = Field(default_factory=list)
    joint_angles: Dict[str, Any] = Field(default_factory=dict)
    body_center: Optional[Dict[str, float]] = None
    movement_intensity: float = 0.0
    posture: Optional[str] = None


class SessionFinalizeRequest(BaseModel):
    title: Optional[str] = None
    duration_seconds: float = 0.0
    total_frames: int = 0
    processed_frames: int = 0
    avg_inference_ms: float = 0.0
    notes: Optional[str] = None
    events: List[ActivityEventInput] = Field(default_factory=list)
    processing_stats: Dict[str, Any] = Field(default_factory=dict)


class SessionSummaryOut(BaseModel):
    id: str
    title: str
    session_type: str
    status: str
    created_at: datetime
    ended_at: Optional[datetime] = None
    duration_seconds: float
    total_frames: int
    processed_frames: int
    avg_confidence: float
    avg_inference_ms: float
    unique_persons_count: int
    dominant_activity: Optional[str] = None
    activities_detected: List[str]
    activity_durations: Dict[str, float]
    activity_counts: Dict[str, int]
    transitions_count: int
    annotated_video_path: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class SessionDetailOut(SessionSummaryOut):
    timeline_segments: List[Dict[str, Any]]
    transitions: List[Dict[str, Any]]
    joint_angle_summary: Dict[str, Any]
    trajectory_points: List[Dict[str, Any]]
    person_summaries: Dict[str, Any]
    behaviour_observations: List[str]
    video_metadata: Optional[Dict[str, Any]] = None
    processing_stats: Dict[str, Any]
    notes: Optional[str] = None
    events: List[Dict[str, Any]] = Field(default_factory=list)


class VideoUploadResponse(BaseModel):
    job_id: str
    original_filename: str
    file_size_bytes: int
    status: str
    video_metadata: Dict[str, Any]


class VideoAnalyzeRequest(BaseModel):
    job_id: str
    title: Optional[str] = None
    confidence_threshold: Optional[float] = None
    landmark_threshold: Optional[float] = None
    smoothing_window: Optional[int] = None
    multi_person_mode: bool = False
    sample_stride: int = Field(default=1, ge=1, le=10)
    annotate_video: bool = True


class VideoJobStatusOut(BaseModel):
    id: str
    session_id: Optional[str] = None
    original_filename: str
    file_size_bytes: int
    status: str
    progress: float
    current_frame: int
    total_frames: int
    video_metadata: Dict[str, Any]
    annotated_path: Optional[str] = None
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ModelTrainRequest(BaseModel):
    dataset_source: str = Field(
        default="auto",
        description="'auto' uses user CSV/NPZ datasets if present, or synthetic biomechanical baseline if none exist; 'synthetic_biomechanical' forces baseline dataset; 'custom_dataset' requires user dataset in ml/datasets.",
    )
    model_type: str = Field(default="ensemble", description="random_forest | lstm | ensemble")
    epochs: int = Field(default=25, ge=5, le=150)
    samples_per_class: int = Field(default=180, ge=40, le=1000)


class ModelEvaluateRequest(BaseModel):
    dataset_path: Optional[str] = None
    averaging_method: str = Field(default="weighted", pattern="^(weighted|macro|micro)$")
    model_type: str = Field(default="ensemble")


class AppSettingsSchema(BaseModel):
    selected_camera_id: Optional[str] = None
    confidence_threshold: float = Field(default=0.55, ge=0.1, le=0.95)
    landmark_threshold: float = Field(default=0.50, ge=0.1, le=0.95)
    smoothing_window: int = Field(default=8, ge=1, le=30)
    temporal_window_size: int = Field(default=15, ge=5, le=45)
    target_fps: int = Field(default=15, ge=5, le=30)
    multi_person_mode: bool = False
    skeleton_color: str = "#22D3EE"
    show_skeleton: bool = True
    show_landmarks: bool = True
    show_angles: bool = True
    show_bbox: bool = True
    model_type: str = "ensemble"
    theme_mode: str = "dark"

    model_config = ConfigDict(from_attributes=True)
