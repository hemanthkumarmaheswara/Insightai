import io
import uuid
from typing import Any, Dict
import numpy as np
import pandas as pd
import pytest
from pypdf import PdfReader

from app.schemas.forecast import ForecastRunRequest
from app.schemas.report import ReportGenerateRequest
from app.services.analytics import (
    calculate_correlations,
    calculate_descriptive_stats,
    profile_dataset,
)
from app.services.forecasting import forecasting_service
from app.services.reports import report_service


@pytest.fixture
def analytics_test_data() -> Dict[str, Any]:
    """Generates standard test dataset with date, numeric, and categorical dimensions."""
    np.random.seed(101)
    dates = pd.date_range("2026-03-01", periods=60, freq="D")
    revenue = 5000.0 + 35.0 * np.arange(60) + np.random.normal(0, 50, 60)
    orders = revenue / 120.0 + np.random.normal(0, 2, 60)
    regions = np.random.choice(["North", "South", "East", "West"], size=60)

    df = pd.DataFrame({
        "order_date": dates,
        "revenue": revenue,
        "orders_count": orders,
        "region": regions,
    })
    csv_bytes = df.to_csv(index=False).encode("utf-8")
    dataset_id = uuid.uuid4()
    profile = profile_dataset(csv_bytes, "enterprise_sales.csv", dataset_id)
    num_stats, cat_stats, _ = calculate_descriptive_stats(df, profile.column_types)
    corr_resp = calculate_correlations(df, profile.column_types, dataset_id, "enterprise_sales.csv")

    return {
        "df": df,
        "csv_bytes": csv_bytes,
        "dataset_id": dataset_id,
        "profile": profile,
        "num_stats": num_stats,
        "cat_stats": cat_stats,
        "corr_resp": corr_resp,
    }


def test_pdf_compilation_all_sections(analytics_test_data: Dict[str, Any]) -> None:
    """Verifies that an 11-section executive PDF compiles successfully with ReportLab."""
    data = analytics_test_data
    df = data["df"]

    # Run forecasting
    fc_req = ForecastRunRequest(
        dataset_id=data["dataset_id"],
        date_column="order_date",
        target_column="revenue",
        frequency="D",
        horizon=14,
        confidence_level=0.95,
    )
    fc_resp = forecasting_service.execute_forecasting(df, fc_req, "enterprise_sales.csv")

    req = ReportGenerateRequest(
        dataset_id=data["dataset_id"],
        title="Q3 Comprehensive Corporate Intelligence & Forecasting",
        subtitle="Automated Multi-Agent Analytics Synthesis",
        target_column="revenue",
        date_column="order_date",
        include_forecast=True,
    )

    pdf_bytes = report_service.build_pdf_document(
        df=df,
        profile=data["profile"],
        num_stats=data["num_stats"],
        cat_stats=data["cat_stats"],
        corr_resp=data["corr_resp"],
        forecast_resp=fc_resp,
        request=req,
        dataset_name="enterprise_sales.csv",
        ai_synthesis=(
            "Executive Overview: Ingested enterprise sales records demonstrate superior data hygiene.\n\n"
            "Quantitative Patterns: Order volume and revenue show strong linear correlation.\n\n"
            "Strategic Outlook: Predictive trajectories forecast sustained positive growth."
        ),
        user_email="auditor@insightflow.ai",
    )

    assert isinstance(pdf_bytes, bytes)
    assert len(pdf_bytes) > 10000  # Non-trivial PDF size

    reader = PdfReader(io.BytesIO(pdf_bytes))
    assert len(reader.pages) >= 4

    # Extract complete text across all pages
    full_text = "\n".join([page.extract_text() for page in reader.pages])

    # Assert key required sections
    assert "INSIGHT AI" in full_text
    assert "Dataset Architecture & Schema Overview" in full_text
    assert "Data Quality & Hygiene Assessment" in full_text
    assert "Quantitative Descriptive Statistics" in full_text
    assert "Correlation & Relationship Findings" in full_text
    assert "Visual Analytics & Charts" in full_text
    assert "AI-Synthesized Executive Explanation" in full_text
    assert "Predictive Time-Series Forecasting & Scenarios" in full_text
    assert "Strategic Key Insights" in full_text
    assert "Recommendations & Methodological Limitations" in full_text
    assert "Verification, Audit Trail & Source References" in full_text

    # Assert deterministic grounding: exact computed values appear in text
    assert f"{data['profile'].total_rows}" in full_text
    assert "enterprise_sales.csv" in full_text
    assert "auditor@insightflow.ai" in full_text


def test_pdf_without_forecast(analytics_test_data: Dict[str, Any]) -> None:
    """Verifies that report compiles cleanly even when no time-series forecasting is requested."""
    data = analytics_test_data
    df = data["df"]

    req = ReportGenerateRequest(
        dataset_id=data["dataset_id"],
        title="Exploratory Data Health Report",
        include_forecast=False,
    )

    pdf_bytes = report_service.build_pdf_document(
        df=df,
        profile=data["profile"],
        num_stats=data["num_stats"],
        cat_stats=data["cat_stats"],
        corr_resp=data["corr_resp"],
        forecast_resp=None,
        request=req,
        dataset_name="enterprise_sales.csv",
        ai_synthesis="Deterministic analytical profile generated without forward projections.",
        user_email="user@insightflow.ai",
    )

    reader = PdfReader(io.BytesIO(pdf_bytes))
    assert len(reader.pages) >= 3
    full_text = "\n".join([page.extract_text() for page in reader.pages])
    assert "Exploratory Data Health Report" in full_text
    assert "No time-series forecast was executed" in full_text


def test_page_numbering_decorations(analytics_test_data: Dict[str, Any]) -> None:
    """Verifies that NumberedCanvas renders running headers and page numbers."""
    data = analytics_test_data
    df = data["df"]

    req = ReportGenerateRequest(
        dataset_id=data["dataset_id"],
        title="Page Numbering Test Report",
        include_forecast=False,
    )

    pdf_bytes = report_service.build_pdf_document(
        df=df,
        profile=data["profile"],
        num_stats=data["num_stats"],
        cat_stats=data["cat_stats"],
        corr_resp=data["corr_resp"],
        forecast_resp=None,
        request=req,
        dataset_name="enterprise_sales.csv",
        ai_synthesis="Test summary.",
        user_email="test@insightflow.ai",
    )

    reader = PdfReader(io.BytesIO(pdf_bytes))
    num_pages = len(reader.pages)

    # Page 1 (Cover) must NOT contain "Page 1 of"
    cover_text = reader.pages[0].extract_text()
    assert f"Page 1 of {num_pages}" not in cover_text

    # Page 2+ MUST contain running header and "Page 2 of X"
    page2_text = reader.pages[1].extract_text()
    assert f"Page 2 of {num_pages}" in page2_text
    assert "EXECUTIVE ANALYTICAL INTELLIGENCE REPORT" in page2_text
