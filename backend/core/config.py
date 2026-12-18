from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "HUMAN SENSE AI"
    APP_ENV: str = "development"
    API_HOST: str = "0.0.0.0"
    API_PORT: int = 8000
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    CORS_ORIGIN_REGEX: str = r"https://.*\.vercel\.app"

    DATABASE_URL: str = f"sqlite:///{(ROOT_DIR / 'storage' / 'human_sense.db').as_posix()}"

    STORAGE_DIR: Path = ROOT_DIR / "storage"
    UPLOAD_DIR: Path = ROOT_DIR / "storage" / "uploads"
    PROCESSED_DIR: Path = ROOT_DIR / "storage" / "processed"
    REPORTS_DIR: Path = ROOT_DIR / "storage" / "reports"
    MODEL_DIR: Path = ROOT_DIR / "ml" / "saved_models"
    DATASET_DIR: Path = ROOT_DIR / "ml" / "datasets"
    MEDIAPIPE_MODEL_DIR: Path = ROOT_DIR / "storage" / "mediapipe_models"

    DEFAULT_CONFIDENCE_THRESHOLD: float = 0.55
    DEFAULT_LANDMARK_THRESHOLD: float = 0.50
    DEFAULT_SMOOTHING_WINDOW: int = 8
    TEMPORAL_WINDOW_SIZE: int = 15
    MAX_UPLOAD_SIZE_MB: int = 250
    MEDIAPIPE_MODEL_VARIANT: str = "lite"
    ALLOW_MODEL_DOWNLOAD: bool = True

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    def ensure_directories(self) -> None:
        import os

        mpl_dir = self.STORAGE_DIR / ".mplconfig"
        mpl_dir.mkdir(parents=True, exist_ok=True)
        os.environ.setdefault("MPLCONFIGDIR", str(mpl_dir))

        for directory in [
            self.STORAGE_DIR,
            self.UPLOAD_DIR,
            self.PROCESSED_DIR,
            self.REPORTS_DIR,
            self.MODEL_DIR,
            self.DATASET_DIR,
            self.MEDIAPIPE_MODEL_DIR,
        ]:
            directory.mkdir(parents=True, exist_ok=True)


settings = Settings()
settings.ensure_directories()
