"""Database engine and session management using SQLAlchemy 2."""
import socket
from pathlib import Path
from typing import AsyncGenerator, Tuple
from sqlalchemy import event
from sqlalchemy.engine.url import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import declarative_base

try:
    from app.core.config import BACKEND_BASE_DIR, settings
    from app.core.logging import logger
except ImportError:
    from backend.app.core.config import BACKEND_BASE_DIR, settings
    from backend.app.core.logging import logger

Base = declarative_base()


def _resolve_effective_database_url() -> Tuple[str, bool]:
    """
    Returns (effective_database_url, is_sqlite_fallback).
    In development/test modes, if the configured remote PostgreSQL host cannot
    resolve in DNS, falls back transparently to the local SQLite database.
    Production mode never falls back silently.
    """
    configured_url = settings.DATABASE_URL
    if "sqlite" in configured_url:
        return configured_url, False

    if settings.ENVIRONMENT in ("development", "test"):
        try:
            parsed = make_url(configured_url)
            host = parsed.host
            port = parsed.port or 5432
            if host:
                socket.getaddrinfo(host, port)
        except socket.gaierror as exc:
            sqlite_path = (Path(BACKEND_BASE_DIR) / "insight_dev.db").resolve()
            fallback_url = f"sqlite+aiosqlite:///{sqlite_path.as_posix()}"
            logger.warning(
                "Configured PostgreSQL host unreachable (%s). Falling back to local SQLite DB at %s.",
                exc,
                sqlite_path,
            )
            return fallback_url, True
        except Exception:
            pass

    return configured_url, False


ACTIVE_DATABASE_URL, IS_SQLITE_FALLBACK = _resolve_effective_database_url()

# Configure engine arguments based on driver
engine_kwargs = {
    "echo": settings.DEBUG,
    "future": True,
}

if "sqlite" in ACTIVE_DATABASE_URL:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    # Supabase PostgreSQL production connection pool settings
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_size"] = 10
    engine_kwargs["max_overflow"] = 20
    engine_kwargs["pool_recycle"] = 1800

# SQLAlchemy 2 Async Engine
engine = create_async_engine(
    ACTIVE_DATABASE_URL,
    **engine_kwargs,
)

if "sqlite" in ACTIVE_DATABASE_URL:
    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

async_session_factory = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def ensure_sqlite_schema() -> None:
    """Ensures all SQLAlchemy model tables exist when running on local SQLite."""
    if "sqlite" not in ACTIVE_DATABASE_URL:
        return
    try:
        try:
            import app.models  # noqa: F401
        except ImportError:
            import backend.app.models  # noqa: F401

        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    except Exception as exc:
        logger.warning("SQLite schema initialization warning: %s", exc)


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    """Dependency for yielding an async SQLAlchemy session with automatic cleanup."""
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception as exc:
            await session.rollback()
            logger.error("Database session rollback due to exception: %s", exc)
            raise
        finally:
            await session.close()
