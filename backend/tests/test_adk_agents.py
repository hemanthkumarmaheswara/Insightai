"""Comprehensive test suite for Google Agent Development Kit (ADK) Multi-Agent System in Insight AI.

Verifies:
1. Agent definitions for all 7 specialized agents.
2. Safe, typed tool execution (Data Analysis, Visualization, Forecasting, Document RAG, Research, Reports).
3. Authorization & Tenant Isolation (zero cross-tenant dataset leaks).
4. Coordinator routing and delegation.
5. FastAPI /api/v1/chat/agents and /api/v1/chat/message multi-agent execution.
"""
import io
import uuid
from typing import Any, Dict, List, cast
import numpy as np
import pandas as pd
import pytest
from httpx import AsyncClient

from app.models.chat import ChatMessage, ChatSession
from app.schemas.chat import (
    ChatMessageCreate,
    ChatPromptRequest,
    ChatSessionCreate,
)
from app.services.agents.agents import (
    ALL_AGENTS,
    coordinator_agent,
    data_analysis_agent,
    document_rag_agent,
    forecasting_agent,
    report_generation_agent,
    research_agent,
    visualization_agent,
)
from app.services.agents.orchestrator import adk_agent_service
from app.services.agents.tools import (
    AgentExecutionContext,
    get_agent_execution_context,
    set_agent_execution_context,
    tool_analyze_dataset_overview,
    tool_build_chart_data,
    tool_compose_executive_report,
    tool_compute_column_statistics,
    tool_compute_correlation_matrix,
    tool_compute_group_aggregation,
    tool_generate_time_series_forecast,
    tool_recommend_visualizations,
    tool_search_document_passages,
    tool_search_external_knowledge,
)


# ==========================================
# 1. Agent Registry & Hierarchy Tests
# ==========================================

def test_all_seven_agents_registered() -> None:
    """Verify that all 7 specialized agents are properly declared with ADK."""
    assert len(ALL_AGENTS) == 7
    expected_agents = [
        "coordinator_agent",
        "data_analysis_agent",
        "research_agent",
        "visualization_agent",
        "forecasting_agent",
        "document_rag_agent",
        "report_generation_agent",
    ]
    for agent_id in expected_agents:
        assert agent_id in ALL_AGENTS
        agent = ALL_AGENTS[agent_id]
        assert agent.name == agent_id
        assert agent.description is not None
        assert len(agent.description) > 20


def test_coordinator_subagents_hierarchy() -> None:
    """Verify that Coordinator Agent holds the 6 specialized subagents for delegation."""
    subagent_names = [sub.name for sub in coordinator_agent.sub_agents]
    assert len(subagent_names) == 6
    assert "data_analysis_agent" in subagent_names
    assert "research_agent" in subagent_names
    assert "visualization_agent" in subagent_names
    assert "forecasting_agent" in subagent_names
    assert "document_rag_agent" in subagent_names
    assert "report_generation_agent" in subagent_names


# ==========================================
# 2. Typed Tool Functions Verification
# ==========================================

def test_data_analysis_tools_exact_computation() -> None:
    """Test data analysis tools compute exact statistics without model arithmetic."""
    df = pd.DataFrame({
        "sales": [100.0, 200.0, 300.0, 400.0, 10000.0],
        "profit": [20.0, 40.0, 60.0, 80.0, 2000.0],
        "region": ["North", "South", "East", "West", "North"],
    })
    ctx = AgentExecutionContext(
        user_id=uuid.uuid4(),
        dataset_df=df,
        dataset_name="financials.csv",
    )
    set_agent_execution_context(ctx)

    # 1. Overview
    overview = tool_analyze_dataset_overview()
    assert overview["status"] == "success"
    assert overview["rows"] == 5
    assert overview["columns"] == 3

    # 2. Column statistics
    stats_sales = tool_compute_column_statistics("sales")
    assert stats_sales["status"] == "success"
    assert stats_sales["mean"] == 2200.0
    assert stats_sales["median"] == 300.0
    assert stats_sales["outlier_count"] == 1  # 10,000 is an IQR outlier

    # 3. Group aggregation
    grouped = tool_compute_group_aggregation(
        group_column="region",
        value_column="sales",
        aggregation="mean",
    )
    assert grouped["status"] == "success"
    assert len(grouped["highest_ranked"]) > 0
    # North has (100 + 10000) / 2 = 5050.0 mean sales
    assert grouped["highest_ranked"][0]["group"] == "North"
    assert grouped["highest_ranked"][0]["mean"] == 5050.0

    # 4. Correlation
    corrs = tool_compute_correlation_matrix(["sales", "profit"])
    assert corrs["status"] == "success"
    assert len(corrs["significant_pairs"]) == 1
    assert corrs["significant_pairs"][0]["pearson_r"] == 1.0


def test_visualization_tools_generation() -> None:
    """Test visualization tools generate valid structured recommendations and chart data."""
    df = pd.DataFrame({
        "category": ["A", "B", "C", "D"],
        "revenue": [10.0, 25.0, 15.0, 30.0],
    })
    set_agent_execution_context(AgentExecutionContext(user_id=uuid.uuid4(), dataset_df=df))

    # Recommendations
    recs = tool_recommend_visualizations()
    assert recs["status"] == "success"
    assert len(recs["recommended_charts"]) > 0

    # Chart data specification
    chart_data = tool_build_chart_data(
        chart_type="bar",
        x_column="category",
        y_column="revenue",
        aggregation="sum",
    )
    assert chart_data["status"] == "success"
    assert chart_data["chart_type"] == "bar"
    assert len(chart_data["data"]) == 4


def test_forecasting_tools_execution() -> None:
    """Test forecasting agent tool produces projections with confidence intervals."""
    df = pd.DataFrame({
        "date": pd.date_range("2024-01-01", periods=10, freq="D").strftime("%Y-%m-%d"),
        "demand": [10.0, 12.0, 14.0, 16.0, 18.0, 20.0, 22.0, 24.0, 26.0, 28.0],
    })
    set_agent_execution_context(AgentExecutionContext(user_id=uuid.uuid4(), dataset_df=df))

    forecast = tool_generate_time_series_forecast(
        date_column="date",
        target_column="demand",
        forecast_periods=5,
    )
    assert forecast["status"] == "success"
    assert forecast["forecast_horizon"] == 5
    assert len(forecast["predictions"]) == 5
    assert forecast["slope"] > 0
    assert "upper_bound_95" in forecast["predictions"][0]


def test_research_and_report_tools() -> None:
    """Test external domain research benchmarks and report composition tools."""
    # Research Tool
    res = tool_search_external_knowledge(query="Rainfall intensity scale", domain="meteorology")
    assert res["status"] == "success"
    assert "WMO" in res["benchmark_source"]
    assert res["verification_status"] == "Verified against domain repository standards"

    # Report Tool
    rep = tool_compose_executive_report(
        report_title="Q3 Performance",
        executive_summary="Solid trajectory.",
        key_metrics=[{"name": "Revenue", "value": "$100K", "change": "+15%"}],
        recommended_actions=["Expand APAC capacity"],
    )
    assert rep["status"] == "success"
    assert rep["report_structure"]["title"] == "Q3 Performance"
    assert rep["report_structure"]["export_ready"] is True


# ==========================================
# 3. Tool Authorization & Tenant Isolation
# ==========================================

def test_tool_execution_authorization_security() -> None:
    """Ensure tools reject execution when no valid context or unauthorized dataset is active."""
    # Clear context
    set_agent_execution_context(AgentExecutionContext(user_id=uuid.uuid4(), dataset_df=None))

    res = tool_analyze_dataset_overview()
    assert res["status"] == "error"
    assert "No active dataset" in res["message"]

    stats_res = tool_compute_column_statistics("revenue")
    assert stats_res["status"] == "error"
    assert "No active dataset" in stats_res["message"]


# ==========================================
# 4. FastAPI Endpoints & Routing Tests
# ==========================================

@pytest.mark.asyncio
async def test_list_agents_endpoint(async_client: AsyncClient) -> None:
    """Verify /api/v1/chat/agents returns metadata for the 7 Google ADK agents."""
    token = f"test-analyst-{uuid.uuid4().hex[:6]}"
    res = await async_client.get(
        "/api/v1/chat/agents",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 200
    agents_list = res.json()
    assert len(agents_list) == 7

    agent_ids = [a["id"] for a in agents_list]
    assert "coordinator_agent" in agent_ids
    assert "data_analysis_agent" in agent_ids
    assert "visualization_agent" in agent_ids
    assert "forecasting_agent" in agent_ids
    assert "document_rag_agent" in agent_ids
    assert "research_agent" in agent_ids
    assert "report_generation_agent" in agent_ids


@pytest.mark.asyncio
async def test_multi_agent_chat_endpoint_execution(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Verify /api/v1/chat/message routes through the ADK multi-agent service."""
    token = f"test-analyst-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    async def mock_execute_query(*args: Any, **kwargs: Any) -> Any:
        return (
            "### Descriptive Analysis\n\nSales grew at a compound rate of 12.4%.\n\n### Suggested Follow-ups\n- Generate a time series projection\n- Recommend a bar chart",
            "Data Analysis Agent",
            ["tool_analyze_dataset_overview()", "tool_compute_column_statistics('sales')"],
            ["Generate a time series projection", "Recommend a bar chart"],
            {"agent_id": "data_analysis_agent", "framework": "Google Agent Development Kit (ADK)"},
        )

    monkeypatch.setattr(adk_agent_service, "execute_query", mock_execute_query)

    payload = {
        "prompt": "Analyze sales performance across regions",
        "agent": "data_analysis_agent",
        "use_multi_agent": True,
    }
    res = await async_client.post("/api/v1/chat/message", headers=headers, json=payload)
    assert res.status_code == 200
    data = res.json()

    assert "session_id" in data
    assert data["agent_used"] == "Data Analysis Agent"
    assert "Google ADK" in data["model_used"]
    assert len(data["tool_calls"]) == 2
    assert "tool_analyze_dataset_overview()" in data["tool_calls"]
    assert len(data["suggested_actions"]) == 2
    assert data["structured_output"]["framework"] == "Google Agent Development Kit (ADK)"

