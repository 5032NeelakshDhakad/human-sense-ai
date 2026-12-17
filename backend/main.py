from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.activity_recognition.classifier import activity_classifier_service
from backend.api import (
    routes_dashboard,
    routes_health,
    routes_model,
    routes_reports,
    routes_sessions,
    routes_settings,
    routes_video,
    ws_live,
)
from backend.computer_vision.pose_estimator import pose_estimator_service
from backend.core.config import settings
from backend.core.logging_config import logger
from backend.database.db import init_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(f"Starting {settings.APP_NAME} ({settings.APP_ENV})...")
    settings.ensure_directories()
    init_db()
    pose_estimator_service.initialize()
    activity_classifier_service.load_models()
    yield
    logger.info("Shutdown complete.")


app = FastAPI(
    title="HUMAN SENSE AI API",
    description="Intelligent Human Activity Recognition & Behaviour Analysis Platform",
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins = settings.cors_origins_list
allow_all_origins = "*" in cors_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if allow_all_origins else cors_origins,
    allow_origin_regex=None if allow_all_origins else (settings.CORS_ORIGIN_REGEX or None),
    allow_credentials=False if allow_all_origins else True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount storage for serving processed annotated videos
app.mount("/storage", StaticFiles(directory=str(settings.STORAGE_DIR)), name="storage")

app.include_router(routes_health.router)
app.include_router(routes_dashboard.router)
app.include_router(routes_sessions.router)
app.include_router(routes_video.router)
app.include_router(routes_model.router)
app.include_router(routes_reports.router)
app.include_router(routes_settings.router)
app.include_router(ws_live.router)

FRONTEND_DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.startswith(("api/", "ws/", "storage/", "docs", "openapi.json", "redoc")):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
