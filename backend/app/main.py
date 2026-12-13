import sys
import asyncio
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import AsyncGenerator

# Configure SelectorEventLoop for psycopg 3 async mode on Windows
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

try:
    from app.api.v1.router import api_v1_router
    from app.core.config import settings
    from app.core.exceptions import register_exception_handlers
    from app.core.logging import logger, setup_logging
    from app.db.session import ensure_sqlite_schema
    from app.schemas.health import HealthResponse
except ImportError:
    from backend.app.api.v1.router import api_v1_router
    from backend.app.core.config import settings
    from backend.app.core.exceptions import register_exception_handlers
    from backend.app.core.logging import logger, setup_logging
    from backend.app.db.session import ensure_sqlite_schema
    from backend.app.schemas.health import HealthResponse

START_TIME = time.time()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Application lifespan manager for startup and shutdown hooks."""
    setup_logging()
    logger.info("Initializing %s v%s in %s environment...", settings.APP_NAME, settings.APP_VERSION, settings.ENVIRONMENT)
    logger.info("Allowed CORS origins: %s", settings.CORS_ORIGINS)
    await ensure_sqlite_schema()
    yield
    logger.info("Shutting down %s...", settings.APP_NAME)


def create_application() -> FastAPI:
    """FastAPI application factory."""
    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description="Backend API service for Insight AI – AI-Powered Data Analytics Assistant",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
    )

    # CORS Middleware
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition"],
    )

    # Global Exception Handlers
    register_exception_handlers(application)

    # Root Health Check (Standard liveness probe)
    @application.get("/health", response_model=HealthResponse, tags=["Health"])
    async def root_health() -> HealthResponse:
        uptime = round(time.time() - START_TIME, 2)
        return HealthResponse(
            status="healthy",
            app_name=settings.APP_NAME,
            version=settings.APP_VERSION,
            environment=settings.ENVIRONMENT,
            timestamp=datetime.now(timezone.utc),
            uptime_seconds=uptime,
        )

    # Root Welcome
    @application.get("/", tags=["Root"])
    async def root_index() -> dict[str, str]:
        return {
            "name": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "docs": "/docs",
            "health": "/health",
            "api_v1": "/api/v1",
        }

    # Mount API v1 router
    application.include_router(api_v1_router, prefix="/api/v1")

    return application


app = create_application()
