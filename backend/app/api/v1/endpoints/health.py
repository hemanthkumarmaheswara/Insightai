import time
from datetime import datetime, timezone
from typing import Dict
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.core.config import settings
    from app.core.logging import logger
    from app.db.session import ACTIVE_DATABASE_URL, IS_SQLITE_FALLBACK, get_db_session
    from app.schemas.health import HealthResponse
    from app.services.storage import storage_service
except ImportError:
    from backend.app.core.config import settings
    from backend.app.core.logging import logger
    from backend.app.db.session import ACTIVE_DATABASE_URL, IS_SQLITE_FALLBACK, get_db_session
    from backend.app.schemas.health import HealthResponse
    from backend.app.services.storage import storage_service

router = APIRouter(tags=["Health"])

START_TIME = time.time()


async def check_database_connectivity(db: AsyncSession) -> str:
    """Executes a ping query to verify active database connectivity."""
    try:
        result = await db.execute(text("SELECT 1"))
        val = result.scalar()
        if val == 1:
            return "healthy"
        return "degraded"
    except Exception as exc:
        logger.warning("Database health check failed: %s", exc)
        return "degraded"


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="API v1 Health & Diagnostics",
    description="Returns operational health including live database connection status.",
)
async def get_v1_health(db: AsyncSession = Depends(get_db_session)) -> HealthResponse:
    uptime = round(time.time() - START_TIME, 2)
    db_status = await check_database_connectivity(db)

    if storage_service.is_live:
        storage_status = "configured"
    elif settings.ENVIRONMENT in ("development", "test"):
        storage_status = "local_fallback"
    else:
        storage_status = "unconfigured"

    return HealthResponse(
        status="healthy" if db_status == "healthy" else "degraded",
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
        timestamp=datetime.now(timezone.utc),
        uptime_seconds=uptime,
        services={
            "database": db_status,
            "storage": storage_status,
            "gemini": "configured" if settings.GEMINI_API_KEY else "unconfigured",
            "firebase": "configured" if settings.FIREBASE_PROJECT_ID else "unconfigured",
        },
    )


@router.get(
    "/health/db",
    summary="Dedicated Database Liveness Probe",
    description="Direct query probe executing SELECT 1 on the database.",
)
async def get_db_health(db: AsyncSession = Depends(get_db_session)) -> Dict[str, str]:
    db_status = await check_database_connectivity(db)
    if "postgresql" in ACTIVE_DATABASE_URL:
        engine_label = "PostgreSQL (psycopg3)"
    elif IS_SQLITE_FALLBACK:
        engine_label = "SQLite (local fallback)"
    else:
        engine_label = "SQLite (aiosqlite)"

    return {
        "database": db_status,
        "engine": engine_label,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
