import io
import uuid
import pytest
import numpy as np
import pandas as pd
from httpx import AsyncClient

from app.schemas.analytics import ChartDataRequest, ChartFilter
from app.services.analytics import detect_column_types
from app.services.visualization import (
    apply_filters,
    compute_chart_data,
    generate_chart_suggestions,
)


def create_mock_visualization_df() -> pd.DataFrame:
    """Returns a rich DataFrame covering numeric, categorical, and datetime columns."""
    dates = pd.date_range("2025-01-01", periods=20, freq="D").strftime("%Y-%m-%d").tolist()
    categories = ["Tech", "Finance", "Healthcare", "Retail"] * 5
    sales = [120.0, 150.0, 80.0, 200.0, 130.0, 175.0, 95.0, 210.0, 140.0, 160.0,
             110.0, 220.0, 150.0, 190.0, 105.0, 230.0, 160.0, 185.0, 115.0, 999.0] # 999 is outlier
    costs = [80.0, 100.0, 50.0, 140.0, 90.0, 110.0, 60.0, 150.0, 95.0, 105.0,
             70.0, 160.0, 100.0, 125.0, 65.0, 170.0, 110.0, 120.0, 75.0, 500.0]
    
    return pd.DataFrame({
        "order_date": dates,
        "sector": categories,
        "sales": sales,
        "costs": costs,
    })


def test_chart_data_bar_aggregation():
    df = create_mock_visualization_df()
    req = ChartDataRequest(
        chart_type="bar",
        x_column="sector",
        y_column="sales",
        aggregation="sum",
    )
    res = compute_chart_data(df, req)
    assert res.success is True
    assert res.chart_type == "bar"
    assert len(res.data) == 4
    # Check that sectors are unique and sales are positive
    sectors = [d["sector"] for d in res.data]
    assert set(sectors) == {"Tech", "Finance", "Healthcare", "Retail"}
    assert all(d["sales"] > 0 for d in res.data)


def test_chart_data_line_timeseries():
    df = create_mock_visualization_df()
    req = ChartDataRequest(
        chart_type="line",
        x_column="order_date",
        y_column="sales",
    )
    res = compute_chart_data(df, req)
    assert res.success is True
    assert res.chart_type == "line"
    assert len(res.data) == 20
    assert res.data[0]["order_date"] == "2025-01-01"


def test_chart_data_pie():
    df = create_mock_visualization_df()
    req = ChartDataRequest(
        chart_type="pie",
        x_column="sector",
        y_column="sales",
        aggregation="sum",
    )
    res = compute_chart_data(df, req)
    assert res.success is True
    assert res.chart_type == "pie"
    assert len(res.data) == 4
    total_pct = sum(d["percentage"] for d in res.data)
    assert abs(total_pct - 100.0) < 0.2


def test_chart_data_scatter():
    df = create_mock_visualization_df()
    req = ChartDataRequest(
        chart_type="scatter",
        x_column="costs",
        y_column="sales",
    )
    res = compute_chart_data(df, req)
    assert res.success is True
    assert res.chart_type == "scatter"
    assert len(res.data) == 20
    assert "costs" in res.data[0]
    assert "sales" in res.data[0]


def test_chart_data_histogram():
    df = create_mock_visualization_df()
    req = ChartDataRequest(
        chart_type="histogram",
        x_column="sales",
        bins=5,
    )
    res = compute_chart_data(df, req)
    assert res.success is True
    assert res.chart_type == "histogram"
    assert len(res.data) == 5
    total_count = sum(d["count"] for d in res.data)
    assert total_count == 20


def test_chart_data_box_plot():
    df = create_mock_visualization_df()
    req = ChartDataRequest(
        chart_type="box",
        x_column="sector",
        y_column="sales",
    )
    res = compute_chart_data(df, req)
    assert res.success is True
    assert res.chart_type == "box"
    assert res.plotly_spec is not None
    assert "data" in res.plotly_spec
    # Should contain box summary for the groups
    assert len(res.data) == 4
    first_group = res.data[0]
    for key in ["min", "q1", "median", "q3", "max", "iqr"]:
        assert key in first_group


def test_chart_data_heatmap():
    df = create_mock_visualization_df()
    req = ChartDataRequest(chart_type="heatmap")
    res = compute_chart_data(df, req)
    assert res.success is True
    assert res.chart_type == "heatmap"
    assert res.plotly_spec is not None
    assert "data" in res.plotly_spec
    # The matrix contains correlation between sales and costs
    assert len(res.metadata.get("columns", [])) == 2


def test_chart_data_distribution():
    df = create_mock_visualization_df()
    req = ChartDataRequest(
        chart_type="distribution",
        x_column="sector",
    )
    res = compute_chart_data(df, req)
    assert res.success is True
    assert res.chart_type == "distribution"
    assert len(res.data) == 4
    # Check cumulative percentage reaches 100%
    assert res.data[-1]["cumulative_percentage"] == 100.0


def test_chart_data_filtering():
    df = create_mock_visualization_df()
    # Filter where sales > 200
    filters = [ChartFilter(column="sales", operator="gt", value=200)]
    filtered_df, warnings = apply_filters(df, filters)
    assert len(warnings) == 0
    assert len(filtered_df) == 4  # 210, 220, 230, 999
    assert all(filtered_df["sales"] > 200)


def test_chart_suggestions():
    df = create_mock_visualization_df()
    col_types = detect_column_types(df)
    suggestions = generate_chart_suggestions(df, col_types)
    assert len(suggestions) >= 4
    types_suggested = {s.chart_type for s in suggestions}
    # Should suggest timeseries because order_date is a date
    assert "timeseries" in types_suggested or "line" in types_suggested
    assert "bar" in types_suggested
    assert "heatmap" in types_suggested


@pytest.mark.asyncio
async def test_api_visualization_workflow(async_client: AsyncClient):
    """Integration test uploading dataset and requesting chart data & suggestions via API."""
    token = f"test-vis-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    df = create_mock_visualization_df()
    csv_bytes = df.to_csv(index=False).encode("utf-8")

    # 1. Upload dataset
    upload_res = await async_client.post(
        "/api/v1/storage/upload",
        headers=headers,
        files={"file": ("company_metrics.csv", io.BytesIO(csv_bytes), "text/csv")},
        data={"category": "dataset"},
    )
    assert upload_res.status_code == 201
    dataset_id = upload_res.json()["file"]["id"]

    # 2. Get Smart Suggestions
    suggestions_res = await async_client.get(
        f"/api/v1/analytics/chart-suggestions/{dataset_id}",
        headers=headers,
    )
    assert suggestions_res.status_code == 200
    s_data = suggestions_res.json()
    assert s_data["success"] is True
    assert len(s_data["suggestions"]) > 0

    # 3. Request Chart Data (Bar Chart)
    chart_payload = {
        "chart_type": "bar",
        "x_column": "sector",
        "y_column": "sales",
        "aggregation": "sum",
        "filters": [{"column": "sales", "operator": "gte", "value": 100}],
    }
    chart_res = await async_client.post(
        f"/api/v1/analytics/chart-data/{dataset_id}",
        headers=headers,
        json=chart_payload,
    )
    assert chart_res.status_code == 200
    chart_data = chart_res.json()
    assert chart_data["success"] is True
    assert chart_data["chart_type"] == "bar"
    assert len(chart_data["data"]) > 0

    # 4. Request Box Plot
    box_payload = {
        "chart_type": "box",
        "x_column": "sector",
        "y_column": "sales",
    }
    box_res = await async_client.post(
        f"/api/v1/analytics/chart-data/{dataset_id}",
        headers=headers,
        json=box_payload,
    )
    assert box_res.status_code == 200
    box_data = box_res.json()
    assert box_data["success"] is True
    assert box_data["plotly_spec"] is not None
