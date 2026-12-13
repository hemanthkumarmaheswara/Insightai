import time
import base64
import json
import pytest
from httpx import AsyncClient


def create_mock_jwt(payload: dict) -> str:
    """Creates a 3-part base64 encoded JWT structure for testing."""
    header = {"alg": "RS256", "typ": "JWT"}
    h_b64 = base64.urlsafe_b64encode(json.dumps(header).encode()).decode().rstrip("=")
    p_b64 = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    sig_b64 = base64.urlsafe_b64encode(b"mock-signature-bytes").decode().rstrip("=")
    return f"{h_b64}.{p_b64}.{sig_b64}"


@pytest.mark.asyncio
async def test_me_endpoint_unauthenticated(async_client: AsyncClient):
    """Verify that unauthenticated requests to /api/v1/me return HTTP 401."""
    response = await async_client.get("/api/v1/me")
    assert response.status_code == 401
    data = response.json()
    assert data["success"] is False
    assert data["error"]["code"] == "AUTHENTICATION_FAILED"
    assert "Authentication credentials were not provided" in data["error"]["message"]


@pytest.mark.asyncio
async def test_me_endpoint_malformed_token(async_client: AsyncClient):
    """Verify that malformed tokens return HTTP 401."""
    response = await async_client.get(
        "/api/v1/me",
        headers={"Authorization": "Bearer not-a-valid-token"},
    )
    assert response.status_code == 401
    data = response.json()
    assert data["success"] is False
    assert data["error"]["code"] == "AUTHENTICATION_FAILED"


@pytest.mark.asyncio
async def test_me_endpoint_expired_token(async_client: AsyncClient):
    """Verify that expired tokens return HTTP 401."""
    expired_payload = {
        "user_id": "expired_uid_123",
        "email": "expired@insightflow-1109.firebaseapp.com",
        "exp": int(time.time()) - 3600,  # Expired 1 hour ago
        "aud": "insightflow-1109",
    }
    token = create_mock_jwt(expired_payload)
    response = await async_client.get(
        "/api/v1/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 401
    data = response.json()
    assert "expired" in data["error"]["message"].lower()


@pytest.mark.asyncio
async def test_me_endpoint_valid_token_syncs_user(async_client: AsyncClient):
    """Verify valid token authenticates and syncs user to PostgreSQL."""
    valid_payload = {
        "user_id": "test_auth_user_999",
        "email": "analyst999@insightflow-1109.firebaseapp.com",
        "name": "Dr. Sarah Connor",
        "exp": int(time.time()) + 3600,
        "aud": "insightflow-1109",
    }
    token = create_mock_jwt(valid_payload)
    response = await async_client.get(
        "/api/v1/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 200
    user_data = response.json()
    assert user_data["firebase_uid"] == "test_auth_user_999"
    assert user_data["email"] == "analyst999@insightflow-1109.firebaseapp.com"
    assert user_data["display_name"] == "Dr. Sarah Connor"
    assert "id" in user_data
    assert "created_at" in user_data
