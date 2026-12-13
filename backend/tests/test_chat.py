"""Comprehensive tests for Google Gemini AI Service and Chat endpoints in Insight AI."""
import io
import uuid
from typing import Any, cast
import pytest
import pandas as pd
import numpy as np
from httpx import AsyncClient

from app.db.session import async_session_factory
from app.models.chat import ChatMessage, ChatSession
from app.schemas.chat import (
    ChatMessageCreate,
    ChatPromptRequest,
    ChatSessionCreate,
    GeminiModelInfo,
)
from app.schemas.dataset import DatasetCreate
from app.services.crud import chat_crud, dataset_crud, user_crud
from app.services.gemini import (
    DEFAULT_MODEL_NAME,
    SUPPORTED_MODELS,
    GeminiService,
    gemini_service,
)
from app.core.exceptions import (
    ModelQuotaExceededException,
    ModelTimeoutException,
    AIModelException,
)


# ==========================================
# 1. Configurable Model Selection Tests
# ==========================================

def test_gemini_model_registry_and_validation() -> None:
    """Verify supported models list and configurable fallback logic."""
    service = GeminiService(api_key="test-api-key")

    models = service.get_supported_models()
    assert len(models) >= 4
    model_ids = [m.id for m in models]
    assert "gemini-flash-lite-latest" in model_ids
    assert "gemini-3.8-flash" in model_ids
    assert "gemini-flash-latest" in model_ids
    assert "gemini-pro-latest" in model_ids

    # Validate specific model selections
    assert service.validate_model_selection("gemini-3.8-flash") == "gemini-3.8-flash"
    assert service.validate_model_selection("gemini-flash-latest") == "gemini-flash-latest"
    assert service.validate_model_selection("gemini-pro-latest") == "gemini-pro-latest"

    # Invalid / unrecognized model should safely fall back to configured default
    fallback = service.validate_model_selection("non-existent-gpt-model")
    assert fallback in SUPPORTED_MODELS


# ==========================================
# 2. Verified Mathematical Computation Tests
# ==========================================

def test_compute_verified_analytics_context_accuracy() -> None:
    """
    Ensure the backend computes exact, deterministic numbers using Pandas & Scipy
    rather than trusting model arithmetic.
    """
    # Create deterministic dataset:
    # 10 rows: revenue = [100, 200, 300, 400, 500, 600, 700, 800, 900, 10000] (outlier: 10000)
    # profit = 0.5 * revenue
    revenue = [100.0, 200.0, 300.0, 400.0, 500.0, 600.0, 700.0, 800.0, 900.0, 10000.0]
    profit = [0.5 * r for r in revenue]
    categories = ["Enterprise", "Starter", "Growth", "Enterprise", "Starter", "Growth", "Enterprise", "Starter", "Growth", "Enterprise"]

    df = pd.DataFrame({
        "revenue": revenue,
        "profit": profit,
        "category": categories,
    })

    service = GeminiService(api_key="test-api-key")
    context_text, tool_calls = service.compute_verified_analytics_context(
        df=df,
        filename="financial_q3.csv",
        user_query="What is the average revenue and correlation with profit?",
    )

    # 1. Dimensions
    assert "10 rows × 3 columns" in context_text
    assert any("dataset_schema_inspect" in t for t in tool_calls)

    # 2. Verified mathematical descriptive stats for revenue:
    expected_mean = round(float(np.mean(revenue)), 4)  # 1460.0
    expected_median = round(float(np.median(revenue)), 4)  # 550.0
    assert str(expected_mean) in context_text
    assert str(expected_median) in context_text

    # 3. Verified Outlier Detection
    # 10,000 is an extreme outlier
    assert "IQR Outliers" in context_text
    assert "| `revenue` |" in context_text

    # 4. Verified Pearson correlation between revenue and profit is exactly 1.0
    assert "Verified Pearson Correlations" in context_text
    assert "1.0000" in context_text
    assert any("scipy_pearson_correlations" in t for t in tool_calls)


def test_followup_question_extraction() -> None:
    """Verify follow-up questions are parsed from markdown into structured action pills."""
    service = GeminiService(api_key="test-api-key")

    sample_markdown = (
        "## Analysis of Sales Anomalies\n\n"
        "Revenue increased by 14.5% across APAC accounts.\n\n"
        "### Suggested Follow-ups\n"
        "- What caused the revenue spike in APAC during September?\n"
        "- Should we run an ARIMA forecast on enterprise subscriptions?\n"
        "- How does this compare with the European market baseline?\n"
    )

    cleaned_text, suggested = service._extract_suggested_followups(sample_markdown)
    assert len(suggested) == 3
    assert "What caused the revenue spike in APAC during September?" in suggested
    assert "Should we run an ARIMA forecast on enterprise subscriptions?" in suggested
    assert "How does this compare with the European market baseline?" in suggested


# ==========================================
# 3. Database CRUD & Tenant Isolation Tests
# ==========================================

@pytest.mark.asyncio
async def test_chat_history_persistence_and_tenant_isolation() -> None:
    """
    Test Supabase PostgreSQL persistence for chat sessions and messages.
    Enforces strict tenant isolation: another user cannot access or inject messages.
    """
    user_a_uid = f"user_a_{uuid.uuid4().hex[:8]}"
    user_b_uid = f"user_b_{uuid.uuid4().hex[:8]}"

    async with async_session_factory() as db:
        # Sync User A and User B
        user_a = await user_crud.sync_firebase_user(
            db, firebase_uid=user_a_uid, email=f"{user_a_uid}@test.com", display_name="User A"
        )
        user_b = await user_crud.sync_firebase_user(
            db, firebase_uid=user_b_uid, email=f"{user_b_uid}@test.com", display_name="User B"
        )

        user_a_id = cast(uuid.UUID, user_a.id)
        user_b_id = cast(uuid.UUID, user_b.id)

        # User A creates a session
        session_a = await chat_crud.create_session_for_user(
            db, obj_in=ChatSessionCreate(title="User A Session"), user_id=user_a_id
        )
        assert session_a.id is not None
        assert session_a.user_id == user_a_id

        session_a_id = cast(uuid.UUID, session_a.id)

        # User A adds a message
        msg_a = await chat_crud.add_message_to_session(
            db,
            session_id=session_a_id,
            user_id=user_a_id,
            obj_in=ChatMessageCreate(role="user", content="Hello Insight AI!"),
        )
        assert msg_a is not None
        assert msg_a.content == "Hello Insight AI!"

        # User B attempts to access User A's session -> Blocked
        isolated_session = await chat_crud.get_session_by_id_for_user(
            db, session_id=session_a_id, user_id=user_b_id
        )
        assert isolated_session is None

        # User B attempts to add message to User A's session -> Blocked
        blocked_msg = await chat_crud.add_message_to_session(
            db,
            session_id=session_a_id,
            user_id=user_b_id,
            obj_in=ChatMessageCreate(role="user", content="Malicious injection"),
        )
        assert blocked_msg is None

        # Clean delete
        deleted = await chat_crud.delete_session_for_user(
            db, session_id=session_a_id, user_id=user_a_id
        )
        assert deleted is True

        await db.commit()


# ==========================================
# 4. FastAPI Chat Endpoints Integration Tests
# ==========================================

@pytest.mark.asyncio
async def test_chat_models_endpoint(async_client: AsyncClient) -> None:
    """Verify /api/v1/chat/models returns configurable models list."""
    token = f"test-analyst-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    res = await async_client.get("/api/v1/chat/models", headers=headers)
    assert res.status_code == 200
    models_data = res.json()
    assert isinstance(models_data, list)
    assert len(models_data) >= 3
    ids = [m["id"] for m in models_data]
    assert "gemini-3.8-flash" in ids
    assert "gemini-flash-latest" in ids


@pytest.mark.asyncio
async def test_chat_session_lifecycle_endpoints(async_client: AsyncClient) -> None:
    """Verify create, list, retrieve, and delete session endpoints."""
    token = f"test-analyst-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Create session
    create_res = await async_client.post(
        "/api/v1/chat/sessions",
        headers=headers,
        json={"title": "Forecasting Investigation"},
    )
    assert create_res.status_code == 201
    created_session = create_res.json()
    session_id = created_session["id"]
    assert created_session["title"] == "Forecasting Investigation"

    # 2. List sessions
    list_res = await async_client.get("/api/v1/chat/sessions", headers=headers)
    assert list_res.status_code == 200
    sessions_list = list_res.json()
    assert any(s["id"] == session_id for s in sessions_list)

    # 3. Retrieve specific session
    get_res = await async_client.get(f"/api/v1/chat/sessions/{session_id}", headers=headers)
    assert get_res.status_code == 200
    retrieved = get_res.json()
    assert retrieved["id"] == session_id

    # 4. Delete session
    del_res = await async_client.delete(f"/api/v1/chat/sessions/{session_id}", headers=headers)
    assert del_res.status_code == 200
    assert del_res.json()["success"] is True

    # 5. Confirm deleted
    check_res = await async_client.get(f"/api/v1/chat/sessions/{session_id}", headers=headers)
    assert check_res.status_code == 404


@pytest.mark.asyncio
async def test_send_chat_message_endpoint_execution(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Verify sending a message executes grounded reasoning and records history."""
    token = f"test-analyst-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    async def mock_generate(*args: Any, **kwargs: Any) -> Any:
        return (
            "### Missing Data Strategy\n\nFor skewed distributions, median imputation is mathematically superior to mean imputation.\n\n### Suggested Follow-ups\n- How to detect outliers with IQR?\n- When should rows with missing data be dropped?",
            ["compute_verified_stats(['revenue'])", "detect_distribution_skewness()"],
            ["How to detect outliers with IQR?", "When should rows with missing data be dropped?"],
            "gemini-3.8-flash",
        )

    monkeypatch.setattr(gemini_service, "generate_response", mock_generate)

    # Send a natural language statistical question
    payload = {
        "prompt": "What are the best methods to handle missing data in skewed distributions?",
        "model": "gemini-3.8-flash",
    }
    res = await async_client.post("/api/v1/chat/message", headers=headers, json=payload)
    assert res.status_code == 200
    data = res.json()

    assert "session_id" in data
    assert "user_message" in data
    assert "assistant_message" in data
    assert data["user_message"]["content"] == payload["prompt"]
    assert len(data["assistant_message"]["content"]) > 20
    assert "tool_calls" in data
    assert "suggested_actions" in data
    assert len(data["suggested_actions"]) > 0

    # Retrieve session to verify history was persisted in PostgreSQL
    session_id = data["session_id"]
    hist_res = await async_client.get(f"/api/v1/chat/sessions/{session_id}", headers=headers)
    assert hist_res.status_code == 200
    hist_data = hist_res.json()
    assert len(hist_data["messages"]) == 2  # user + assistant


@pytest.mark.asyncio
async def test_cross_tenant_dataset_access_prevention(async_client: AsyncClient) -> None:
    """Verify that a user cannot ground chat in another user's dataset."""
    token_a = f"test-tenant-a-{uuid.uuid4().hex[:6]}"
    token_b = f"test-tenant-b-{uuid.uuid4().hex[:6]}"

    # User A uploads a dataset
    csv_content = b"col1,col2\n10,20\n30,40\n"
    files = {"file": ("tenant_a_data.csv", io.BytesIO(csv_content), "text/csv")}
    upload_res = await async_client.post(
        "/api/v1/storage/upload",
        headers={"Authorization": f"Bearer {token_a}"},
        files=files,
        data={"category": "dataset"},
    )
    assert upload_res.status_code == 201
    dataset_id = upload_res.json()["file"]["id"]

    # User B attempts to reference User A's dataset in chat
    malicious_payload = {
        "prompt": "Summarize this dataset for me",
        "dataset_id": dataset_id,
    }
    chat_res = await async_client.post(
        "/api/v1/chat/message",
        headers={"Authorization": f"Bearer {token_b}"},
        json=malicious_payload,
    )
    # Must be rejected with 404 Not Found (tenant isolated)
    assert chat_res.status_code == 404
    assert "Specified dataset was not found or access denied" in chat_res.json()["error"]["message"]


@pytest.mark.asyncio
async def test_quota_and_timeout_exception_mappings(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Verify that quota exhaustion returns HTTP 429 and timeouts return HTTP 504."""
    token = f"test-analyst-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Simulate Quota Exceeded (429)
    async def mock_quota_generate(*args: Any, **kwargs: Any) -> Any:
        raise ModelQuotaExceededException(
            message="Google Gemini API quota or rate limit exceeded.",
            details={"model": "gemini-3.8-flash"},
        )

    monkeypatch.setattr(gemini_service, "generate_response", mock_quota_generate)

    res_429 = await async_client.post(
        "/api/v1/chat/message",
        headers=headers,
        json={"prompt": "Trigger quota exception", "use_multi_agent": False},
    )
    assert res_429.status_code == 429
    data_429 = res_429.json()
    assert data_429["success"] is False
    assert data_429["error"]["code"] == "MODEL_QUOTA_EXCEEDED"
    assert "quota" in data_429["error"]["message"].lower()

    # 2. Simulate Model Timeout (504)
    async def mock_timeout_generate(*args: Any, **kwargs: Any) -> Any:
        raise ModelTimeoutException(
            message="Google Gemini generation timed out after 45 seconds.",
            details={"model": "gemini-3.8-flash", "timeout_seconds": 45},
        )

    monkeypatch.setattr(gemini_service, "generate_response", mock_timeout_generate)

    res_504 = await async_client.post(
        "/api/v1/chat/message",
        headers=headers,
        json={"prompt": "Trigger timeout exception", "use_multi_agent": False},
    )
    assert res_504.status_code == 504
    data_504 = res_504.json()
    assert data_504["success"] is False
    assert data_504["error"]["code"] == "MODEL_TIMEOUT"
    assert "timed out" in data_504["error"]["message"].lower()


@pytest.mark.asyncio
async def test_numerical_question_uses_backend_tools_over_model_arithmetic() -> None:
    """
    Verify numerical questions are pre-computed with backend analytics tools
    ensuring 100% precision with zero model hallucination.
    """
    df = pd.DataFrame({
        "sales": [10.5, 20.5, 30.0, 40.0, 1000.0],
        "expenses": [5.0, 10.0, 15.0, 20.0, 500.0],
    })
    service = GeminiService()
    context_text, tool_calls = service.compute_verified_analytics_context(
        df=df,
        filename="sales_q1.csv",
        user_query="What is the average sales and standard deviation?",
    )

    # Backend tool execution verified
    assert "compute_verified_stats(['sales'])" in tool_calls
    # Mean of [10.5, 20.5, 30.0, 40.0, 1000.0] = 220.2
    assert "220.2" in context_text
    # Median is 30.0
    assert "30.0" in context_text
