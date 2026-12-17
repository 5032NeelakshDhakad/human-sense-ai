# HUMAN SENSE AI — Intelligent Human Activity Recognition & Behaviour Analysis Platform

**HUMAN SENSE AI** is a full-stack computer vision and machine learning platform for real-time human pose estimation, temporal activity recognition, joint angle biomechanics, activity transition detection, multi-person tracking, and evidence-based behavioural analytics.

---

## Key Features

- **Real-Time Webcam Activity Recognition** (`/live`): Browser webcam streaming over WebSockets to MediaPipe Pose Landmarker + temporal classifier across **8 target activities** (`Walking`, `Running`, `Jumping`, `Sitting`, `Standing`, `Waving`, `Clapping`, `Bending`) plus `Unknown / Uncertain` gating.
- **Aligned Skeleton Overlay**: Live HTML5 `<canvas>` overlay aligned to the video frame with toggles for skeleton connections, landmark dots, bounding box, joint angle badges, color customization, and visibility/confidence thresholds.
- **Mathematical Joint Angle Biomechanics** (`/pose`): Vector geometry & `atan2` computation for left/right elbow, left/right shoulder, left/right knee, hip angle, and body inclination angle, with low-visibility landmark warnings and posture classification.
- **Video Upload & Background Processing** (`/video`): Drag-and-drop MP4/AVI/MOV/WebM upload, frame-by-frame OpenCV + MediaPipe processing with real progress tracking, cancellation support, annotated WebM/MP4 export, and downloadable processed video.
- **Temporal Transition Engine & Interactive Timeline** (`/timeline`): Hysteresis-debounced activity segmentation and transition detection (e.g., `Standing -> Walking`, `Walking -> Running`).
- **Multi-Person Recognition & Tracking** (`/multi-person`): MediaPipe PoseLandmarker multi-pose (`num_poses=4`) paired with IoU + centroid Person ID tracking to prevent ID switching across frames.
- **Behaviour Analytics & 2D Trajectory** (`/behaviour`): Image-plane body-center movement trajectories, movement intensity trends, and strictly evidence-based neutral observations.
- **Honest Model Evaluation** (`/model`): Real Scikit-learn evaluation (`Accuracy`, `Precision`, `Recall`, `F1-score`, per-class metrics, confusion matrix heatmap). Displays `"Evaluation Pending"` until a labeled evaluation run is executed—never fabricated metrics.
- **Session History & Multi-Format Reports** (`/sessions`, `/reports`): SQLite persistence via SQLAlchemy ORM with search, filtering, and downloadable **PDF** (ReportLab), **CSV**, and **JSON** reports.

---

## Technology Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Recharts, Lucide React, React Router
- **Backend**: Python 3.11, FastAPI, Uvicorn, OpenCV, MediaPipe Pose Landmarker, NumPy, Pandas, Scikit-learn, PyTorch, ReportLab
- **Database**: SQLite + SQLAlchemy ORM

---

## Project Architecture

```text
YOLO PROJECT/
├── frontend/                  # React + Vite + TypeScript SaaS dashboard
│   └── src/
│       ├── components/        # Sidebar, TopNav, SkeletonOverlayCanvas, TrajectoryPlot, UI kit
│       ├── context/           # Global AppContext (health, settings, toasts, active session)
│       ├── layouts/           # AppLayout shell
│       ├── pages/             # 11 application pages
│       ├── services/          # REST API client & WebSocket URL helpers
│       └── types/             # Strict TypeScript interfaces
├── backend/
│   ├── api/                   # REST endpoints & /ws/live-detection WebSocket
│   ├── activity_recognition/  # Temporal ensemble classifier service
│   ├── analytics/             # Temporal transition & behaviour engines
│   ├── computer_vision/       # MediaPipe PoseLandmarker, geometry angles, multi-person tracker
│   ├── core/                  # Env settings & logging
│   ├── database/              # SQLite SQLAlchemy setup
│   ├── models/                # ORM models (sessions, events, jobs, settings, evaluations)
│   ├── reports/               # PDF, CSV, JSON generators
│   ├── schemas/               # Pydantic v2 schemas
│   ├── services/              # Background video processor
│   └── main.py                # FastAPI entrypoint
├── ml/
│   ├── datasets/              # Custom .csv/.npz datasets & biomechanical generator
│   ├── evaluation/            # Scikit-learn metrics computation
│   ├── feature_extraction/    # Shared 42-D frame & temporal tabular feature pipeline
│   ├── saved_models/          # Trained RandomForest (.joblib) & PyTorch LSTM (.pt) weights
│   ├── training/              # TemporalActivityLSTM PyTorch model
│   └── train.py               # CLI training & evaluation script
├── storage/                   # SQLite DB, uploads, processed videos, reports, MediaPipe models
├── tests/                     # Pytest unit & API test suite
├── requirements.txt
└── .env.example
```

---

## Installation & Setup

### 1. Environment Variables
Copy `.env.example` to `.env` if you want custom settings (defaults work out of the box):
```powershell
Copy-Item .env.example .env
```

### 2. Backend Setup (Python 3.11)
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 3. Frontend Setup (Node.js 20+)
```powershell
cd frontend
npm install
cd ..
```

---

## Model Training & Dataset Setup

### Option A: Train the Reproducible Baseline Classifier
If you do not yet have an external labeled dataset, train the baseline **Random Forest + PyTorch Temporal LSTM** ensemble using the kinematics-grounded biomechanical sequence generator:
```powershell
python -m ml.train --dataset-source synthetic_biomechanical --model-type ensemble --epochs 25
```
Add `--evaluate` to immediately compute and print Scikit-learn metrics on the held-out test split, or run evaluation from the **Model Performance** UI page.

### Option B: Load Your Own Labeled Dataset
Place a `.csv` or `.npz` dataset inside `ml/datasets/` (or upload it from the **Model Performance** page):
- **CSV format**: Required columns `sequence_id`, `frame_index`, `activity` (one of the 8 activities), plus either `lm_0_x, lm_0_y, lm_0_z, lm_0_v ... lm_32_v` or a JSON `landmarks` column containing `(33, 4)` coordinates.
- **NPZ format**: Arrays `sequences` with shape `(N, T, 33, 4)` and `labels` with shape `(N,)`.

Then train and evaluate:
```powershell
python -m ml.train --dataset-source custom_dataset --model-type ensemble --evaluate
```

---

## Running the Application

### Quick One-Click Local Host (Recommended)
Double-click `start_human_sense_ai.bat` (or the **HUMAN SENSE AI** Desktop shortcut). It launches the FastAPI + MediaPipe server on `http://localhost:8000` serving the compiled React frontend, REST API, and `/ws/live-detection` WebSocket from a single local host.

### Manual Development Mode
#### Start the Backend API
```powershell
.\.venv\Scripts\uvicorn.exe backend.main:app --host 0.0.0.0 --port 8000 --reload
```
Swagger API documentation is available at `http://localhost:8000/docs`.

#### Start the Frontend Dev Server
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## Running Tests
```powershell
.\.venv\Scripts\pytest.exe -v
```

---

## API Endpoints Overview

- `GET /api/health` — Backend, SQLite, MediaPipe PoseLandmarker, and classifier status
- `GET /api/dashboard/summary` — Real aggregated dashboard metrics and chart datasets
- `POST /api/sessions` & `POST /api/sessions/{id}/finalize` — Create and finalize analysis sessions
- `GET /api/sessions`, `GET /api/sessions/{id}`, `DELETE /api/sessions/{id}` — Session history CRUD
- `POST /api/video/upload`, `POST /api/video/analyze`, `GET /api/video/jobs/{id}`, `POST /api/video/jobs/{id}/cancel`, `GET /api/video/jobs/{id}/result`, `GET /api/video/jobs/{id}/download`
- `GET /api/model/metrics`, `POST /api/model/train`, `POST /api/model/evaluate`, `POST /api/model/datasets/upload`
- `GET /api/reports/{session_id}/pdf`, `GET /api/reports/{session_id}/csv`, `GET /api/reports/{session_id}/json`
- `GET /api/settings`, `PUT /api/settings`, `GET /api/storage/info`
- `WS /ws/live-detection` — Real-time webcam frame streaming & pose/activity inference

---

## Limitations & Scientific Notes

- **Pose Landmark Dependency**: Activity classification relies on MediaPipe Pose landmarks; severe occlusion, extreme lighting, or cropped limbs reduce landmark visibility and trigger the `Unknown / Uncertain` safety state.
- **2D Image-Plane Trajectories**: Body-center trajectories are computed in normalized camera image coordinates `[0..1]`, not calibrated real-world physical distances (meters), unless external camera calibration is applied.
- **Multi-Person Support**: Multi-person detection (`num_poses=4`) requires the MediaPipe Tasks `PoseLandmarker` `.task` model (`storage/mediapipe_models/pose_landmarker_lite.task`), which is automatically downloaded on first startup when internet access is enabled (`ALLOW_MODEL_DOWNLOAD=true`).
