import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_root_endpoint(async_client: AsyncClient):
    """Test the root welcome endpoint."""
    response = await async_client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert "name" in data
    assert data["health"] == "/health"
    assert data["api_v1"] == "/api/v1"


@pytest.mark.asyncio
async def test_root_health_endpoint(async_client: AsyncClient):
    """Test standard /health liveness probe."""
    response = await async_client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["app_name"] == "Insight AI API"
    assert "uptime_seconds" in data
    assert "timestamp" in data


@pytest.mark.asyncio
async def test_v1_health_endpoint(async_client: AsyncClient):
    """Test detailed /api/v1/health probe."""
    response = await async_client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "services" in data
    assert "database" in data["services"]
    assert "gemini" in data["services"]


@pytest.mark.asyncio
async def test_404_error_handling(async_client: AsyncClient):
    """Test structured 404 response."""
    response = await async_client.get("/non-existent-path")
    assert response.status_code == 404
