import os
import sys
import asyncio
from typing import AsyncGenerator
import pytest
from httpx import ASGITransport, AsyncClient

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

os.environ["ENVIRONMENT"] = "test"

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())  # type: ignore[deprecated]

try:
    from app.db.session import ensure_sqlite_schema
    from app.main import app
except ImportError:
    from backend.app.db.session import ensure_sqlite_schema
    from backend.app.main import app


@pytest.fixture(autouse=True)
async def initialize_test_database() -> AsyncGenerator[None, None]:
    """Database fixture for tests."""
    await ensure_sqlite_schema()
    yield


@pytest.fixture
async def async_client() -> AsyncGenerator[AsyncClient, None]:
    """Provides an asynchronous HTTP test client for FastAPI."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client
