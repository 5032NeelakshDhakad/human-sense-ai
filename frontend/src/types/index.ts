export type ActivityName =
  | 'Walking'
  | 'Running'
  | 'Jumping'
  | 'Sitting'
  | 'Standing'
  | 'Waving'
  | 'Clapping'
  | 'Bending'
  | 'Unknown / Uncertain';

export interface HealthStatus {
  status: string;
  app_name: string;
  environment: string;
  database_connected: boolean;
  pose_backend: string;
  pose_model_ready: boolean;
  pose_backend_detail: string;
  classifier_loaded: boolean;
  classifier_model_name: string | null;
  classifier_version: string | null;
  supported_activities: string[];
  multi_person_supported: boolean;
  evaluation_status: string;
  timestamp: string;
}

export interface AppSettings {
  selected_camera_id: string | null;
  confidence_threshold: number;
  landmark_threshold: number;
  smoothing_window: number;
  temporal_window_size: number;
  target_fps: number;
  multi_person_mode: boolean;
  skeleton_color: string;
  show_skeleton: boolean;
  show_landmarks: boolean;
  show_angles: boolean;
  show_bbox: boolean;
  model_type: 'ensemble' | 'random_forest' | 'lstm';
  theme_mode: string;
}

export interface JointAngles {
  left_elbow: number;
  right_elbow: number;
  left_shoulder: number;
  right_shoulder: number;
  left_knee: number;
  right_knee: number;
  hip_angle: number;
  body_inclination: number;
  mean_visibility: number;
  reliable: boolean;
  warnings: string[];
}

export interface LandmarkPoint {
  id: number;
  x: number;
  y: number;
  z: number;
  visibility: number;
}

export interface TopPrediction {
  activity: string;
  confidence: number;
}

export interface ActivityPrediction {
  activity: string;
  raw_activity: string;
  confidence: number;
  status: 'classified' | 'uncertain' | 'warming_up' | 'low_visibility' | 'model_unavailable';
  top_predictions: TopPrediction[];
  inference_ms: number;
}

export interface DetectedPerson {
  person_id: number;
  bbox: {
    x_min: number;
    y_min: number;
    x_max: number;
    y_max: number;
    width: number;
    height: number;
  };
  body_center: { x: number; y: number };
  joint_angles: JointAngles;
  posture: string;
  movement_intensity: number;
  prediction: ActivityPrediction;
  landmarks: LandmarkPoint[];
  trajectory: Array<{ x: number; y: number; t: number; person_id: number }>;
}

export interface LivePredictionMessage {
  type: 'connected' | 'prediction' | 'session_started' | 'session_saved' | 'tracker_reset' | 'error';
  frame_index?: number;
  timestamp_sec?: number;
  people_count?: number;
  persons?: DetectedPerson[];
  connections?: Array<[number, number]>;
  key_landmark_indices?: number[];
  session_id?: string | null;
  detail?: string;
  metrics?: {
    pose_ms: number;
    classifier_ms: number;
    total_latency_ms: number;
    multi_person_active: boolean;
  };
}

export interface TimelineSegment {
  id: number;
  activity: string;
  start_time: number;
  end_time: number;
  duration: number;
  avg_confidence: number;
  event_count: number;
  person_ids: number[];
  transition_from: string | null;
}

export interface ActivityTransition {
  id: number;
  from_activity: string;
  to_activity: string;
  label: string;
  timestamp_sec: number;
  confidence: number;
}

export interface JointAngleStats {
  mean: number;
  min: number;
  max: number;
  std: number;
}

export interface TrajectoryPoint {
  person_id: number;
  x: number;
  y: number;
  t: number;
  activity: string;
  intensity: number;
}

export interface PersonSummary {
  person_id: number;
  event_count: number;
  dominant_activity: string | null;
  activity_counts: Record<string, number>;
  avg_confidence: number;
  avg_movement_intensity: number;
  image_plane_displacement: number;
}

export interface ActivityEventRecord {
  id: number;
  person_id: number;
  timestamp_sec: number;
  frame_index: number;
  activity: string;
  confidence: number;
  top_predictions: TopPrediction[];
  joint_angles: Partial<JointAngles>;
  body_center: { x: number; y: number } | null;
  movement_intensity: number;
  posture: string | null;
}

export interface SessionSummary {
  id: string;
  title: string;
  session_type: string;
  status: string;
  created_at: string;
  ended_at: string | null;
  duration_seconds: number;
  total_frames: number;
  processed_frames: number;
  avg_confidence: number;
  avg_inference_ms: number;
  unique_persons_count: number;
  dominant_activity: string | null;
  activities_detected: string[];
  activity_durations: Record<string, number>;
  activity_counts: Record<string, number>;
  transitions_count: number;
  annotated_video_path: string | null;
}

export interface SessionDetail extends SessionSummary {
  timeline_segments: TimelineSegment[];
  transitions: ActivityTransition[];
  joint_angle_summary: Record<string, JointAngleStats>;
  trajectory_points: TrajectoryPoint[];
  person_summaries: Record<string, PersonSummary>;
  behaviour_observations: string[];
  video_metadata: Record<string, number> | null;
  processing_stats: Record<string, unknown>;
  notes: string | null;
  events: ActivityEventRecord[];
}

export interface DashboardSummary {
  metrics: {
    total_sessions: number;
    activities_detected: number;
    avg_confidence: number;
    total_processing_time: number;
    unique_persons_detected: number;
    model_accuracy: number | null;
    evaluation_status: string;
  };
  charts: {
    activity_distribution: Array<{ name: string; value: number; count: number }>;
    activity_frequency: Array<{ activity: string; count: number; duration: number }>;
    activity_over_time: Array<{
      session: string;
      timestamp: string;
      events: number;
      confidence: number;
      duration: number;
    }>;
    daily_session_activity: Array<{
      date: string;
      sessions: number;
      duration: number;
      events: number;
    }>;
    transition_graph: Array<{ edge: string; source: string; target: string; count: number }>;
  };
  recent_sessions: Array<{
    id: string;
    title: string;
    session_type: string;
    status: string;
    created_at: string | null;
    duration_seconds: number;
    dominant_activity: string | null;
    avg_confidence: number;
    unique_persons_count: number;
    transitions_count: number;
  }>;
  latest_activities: Array<{
    id: number;
    session_id: string;
    person_id: number;
    activity: string;
    confidence: number;
    timestamp_sec: number;
    posture: string | null;
  }>;
  system_health: {
    pose_backend: string;
    pose_model_ready: boolean;
    classifier_loaded: boolean;
    classifier_model_name: string | null;
    classifier_version: string | null;
    active_video_jobs: number;
    multi_person_supported: boolean;
  };
}

export interface VideoJobStatus {
  id: string;
  session_id: string | null;
  original_filename: string;
  file_size_bytes: number;
  status: 'uploaded' | 'queued' | 'processing' | 'completed' | 'cancelled' | 'failed';
  progress: number;
  current_frame: number;
  total_frames: number;
  video_metadata: {
    width?: number;
    height?: number;
    fps?: number;
    frame_count?: number;
    duration_seconds?: number;
  };
  annotated_path: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface ModelEvaluationResult {
  id: string;
  model_name: string;
  model_version: string;
  dataset_name: string;
  dataset_source: string;
  averaging_method: string;
  train_samples: number;
  test_samples: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  per_class_metrics: Record<
    string,
    { precision: number; recall: number; f1_score: number; support: number }
  >;
  confusion_matrix: number[][];
  class_labels: string[];
  evaluated_at: string;
}

export interface ModelMetricsResponse {
  evaluation_status: 'evaluation_pending' | 'evaluated';
  classifier_loaded: boolean;
  supported_activities: string[];
  training_info: {
    model_name: string;
    model_version: string;
    model_type: string;
    trained_components: string[];
    dataset_name: string;
    dataset_source: string;
    train_samples: number;
    test_samples: number;
    seq_len: number;
    trained_at: string;
  } | null;
  available_datasets: string[];
  evaluation: ModelEvaluationResult | null;
  instructions?: string;
}

export interface StorageInfo {
  database_path: string;
  uploads_mb: number;
  processed_mb: number;
  reports_mb: number;
  models_mb: number;
  total_sessions: number;
  total_video_jobs: number;
}
