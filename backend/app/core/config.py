import json
import os
from pathlib import Path
from typing import List, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_BASE_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    """Application settings with environment variable fallback and URL normalization."""

    # Project metadata
    APP_NAME: str = "Insight AI API"
    APP_VERSION: str = "0.1.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # Server binding
    PORT: int = 8000
    HOST: str = "0.0.0.0"

    # CORS configuration
    CORS_ORIGINS: Union[List[str], str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    # Database & Storage (Supabase PostgreSQL via SQLAlchemy 2 + psycopg)
    DATABASE_URL: str = "sqlite+aiosqlite:///./insight_dev.db"
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""

    # Supabase Storage Buckets & Policies
    STORAGE_BUCKET_UPLOADS: str = "user-uploads"
    STORAGE_BUCKET_REPORTS: str = "generated-reports"
    STORAGE_MAX_FILE_SIZE_BYTES: int = 20_971_520  # 20 MB
    STORAGE_SIGNED_URL_EXPIRY_SECONDS: int = 300   # 5 minutes
    STORAGE_LOCAL_FALLBACK_DIR: str = "./data/storage"

    # Firebase Authentication
    FIREBASE_PROJECT_ID: str = ""
    FIREBASE_CREDENTIALS_PATH: str = ""
    FIREBASE_CLIENT_EMAIL: str = ""
    FIREBASE_PRIVATE_KEY: str = ""

    # AI & Agents (Google Gemini SDK)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-flash-lite-latest"
    GEMINI_TIMEOUT_SECONDS: int = 120

    # ChromaDB
    CHROMA_PERSIST_DIRECTORY: str = "./data/chroma_db"

    model_config = SettingsConfigDict(
        env_file=(".env", "backend/.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    @field_validator("STORAGE_LOCAL_FALLBACK_DIR", mode="before")
    @classmethod
    def resolve_storage_fallback_dir(cls, v: str) -> str:
        if not v:
            v = "./data/storage"
        p = Path(v)
        if not p.is_absolute():
            clean = v.replace("\\", "/").lstrip("./")
            return str((BACKEND_BASE_DIR / clean).resolve())
        return str(p.resolve())

    @field_validator("CHROMA_PERSIST_DIRECTORY", mode="before")
    @classmethod
    def resolve_chroma_persist_directory(cls, v: str) -> str:
        if not v:
            v = "./data/chroma_db"
        p = Path(v)
        if not p.is_absolute():
            clean = v.replace("\\", "/").lstrip("./")
            return str((BACKEND_BASE_DIR / clean).resolve())
        return str(p.resolve())

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str):
            if v.startswith("[") and v.endswith("]"):
                try:
                    parsed = json.loads(v)
                    if isinstance(parsed, list):
                        return [str(item) for item in parsed]
                except Exception:
                    pass
            return [i.strip() for i in v.split(",") if i.strip()]
        return v

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_url(cls, v: str) -> str:
        """Ensure PostgreSQL URLs use the psycopg (psycopg 3) async driver for SQLAlchemy 2."""
        if not v:
            return "sqlite+aiosqlite:///./insight_dev.db"
        if v.startswith("postgres://"):
            return v.replace("postgres://", "postgresql+psycopg://", 1)
        if v.startswith("postgresql://"):
            return v.replace("postgresql://", "postgresql+psycopg://", 1)
        if v.startswith("postgresql+asyncpg://"):
            return v.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
        return v

    @property
    def sync_database_url(self) -> str:
        """Generate synchronous database URL for Alembic migrations or offline tooling."""
        url = self.DATABASE_URL
        if "sqlite+aiosqlite" in url:
            return url.replace("sqlite+aiosqlite", "sqlite")
        return url


settings = Settings()
