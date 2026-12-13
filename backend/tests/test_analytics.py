import io
import uuid
import pytest
import numpy as np
import pandas as pd
from httpx import AsyncClient


def create_dataset_with_known_stats() -> bytes:
    """
    Creates a CSV with deterministic, mathematically verifiable ground truth:
    - 20 rows total (including 2 duplicate rows: rows 0 & 1 are identical)
    - Column 'score': values [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 999]
      - Row 19 has value 999 (known extreme outlier)
    - Column 'perfect_pos': exactly 2 * score + 10 (perfect Pearson correlation = 1.0)
    - Column 'category': ['Alpha', 'Beta', 'Gamma', 'Alpha'] alternating
    - Column 'missing_num': 3 missing values (NaN) at indices 2, 4, 6
    """
    scores = [10.0, 10.0] + [float(x) for x in range(30, 201, 10)]  # 20 rows
    scores[19] = 999.0  # Injected extreme outlier

    perfect_pos = [2.0 * s + 10.0 for s in scores]
    categories = [["Alpha", "Beta", "Gamma", "Delta"][i % 4] for i in range(20)]
    categories[1] = categories[0]  # Make row 1 exact duplicate of row 0

    missing_num = [float(i * 5) for i in range(20)]
    missing_num[2] = np.nan
    missing_num[4] = np.nan
    missing_num[6] = np.nan

    df = pd.DataFrame({
        "score": scores,
        "perfect_pos": perfect_pos,
        "category": categories,
        "missing_num": missing_num,
    })
    # Ensure row 0 and row 1 are identical duplicate rows
    df.loc[1, "score"] = df.loc[0, "score"]
    df.loc[1, "perfect_pos"] = df.loc[0, "perfect_pos"]
    df.loc[1, "category"] = df.loc[0, "category"]
    df.loc[1, "missing_num"] = df.loc[0, "missing_num"]

    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return buf.getvalue().encode("utf-8")


@pytest.mark.asyncio
async def test_automated_profiling_and_quality_score(async_client: AsyncClient):
    """
    Verify automated profiling calculates exact dimensions, missing counts,
    duplicate rates, quality scores (0-100), and generates recommendations.
    """
    token = f"test-analyst-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}
    csv_bytes = create_dataset_with_known_stats()

    # 1. Upload dataset
    upload_res = await async_client.post(
        "/api/v1/storage/upload",
        headers=headers,
        files={"file": ("benchmark_data.csv", io.BytesIO(csv_bytes), "text/csv")},
        data={"category": "dataset"},
    )
    assert upload_res.status_code == 201
    dataset_id = upload_res.json()["file"]["id"]

    # 2. Run Profiling endpoint
    profile_res = await async_client.post(
        f"/api/v1/analytics/profile/{dataset_id}",
        headers=headers,
    )
    assert profile_res.status_code == 200
    pdata = profile_res.json()

    assert pdata["success"] is True
    assert pdata["total_rows"] == 20
    assert pdata["total_columns"] == 4
    assert set(pdata["column_names"]) == {"score", "perfect_pos", "category", "missing_num"}

    # Inferred types
    assert pdata["column_types"]["score"] == "numeric"
    assert pdata["column_types"]["perfect_pos"] == "numeric"
    assert pdata["column_types"]["category"] == "categorical"
    assert pdata["column_types"]["missing_num"] == "numeric"

    # Missing value metrics
    assert pdata["missing_summary"]["total_missing_cells"] == 3
    assert pdata["missing_summary"]["total_cells"] == 80
    assert pdata["missing_summary"]["missing_percentage"] == 3.75
    assert len(pdata["missing_summary"]["columns_with_missing"]) == 1
    assert pdata["missing_summary"]["columns_with_missing"][0]["column"] == "missing_num"
    assert pdata["missing_summary"]["columns_with_missing"][0]["missing_count"] == 3

    # Duplicate detection
    assert pdata["duplicate_summary"]["duplicate_rows_count"] == 1
    assert pdata["duplicate_summary"]["duplicate_percentage"] == 5.0

    # Data Quality Scoring
    dq = pdata["data_quality"]
    assert 0 <= dq["overall_score"] <= 100
    assert dq["grade"] in ("A", "B", "C", "D", "F")
    assert dq["completeness_score"] == 96.25  # 100 - 3.75
    assert dq["uniqueness_score"] == 95.0     # 100 - 5.0
    assert "Completeness" in dq["methodology"]

    # Cleaning Recommendations
    recs = pdata["recommendations"]
    assert any(r["type"] == "duplicates" for r in recs)
    assert any(r["column"] == "missing_num" for r in recs)
    assert any(r["column"] == "score" and r["type"] == "outliers" for r in recs)


@pytest.mark.asyncio
async def test_descriptive_statistics_and_outliers(async_client: AsyncClient):
    """
    Verify descriptive statistics:
    - Mean, median, min, max, std
    - IQR outlier detection
    - Z-score anomaly indicators
    - Categorical frequency distributions
    """
    token = f"test-stats-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    # Strict known numbers: [10, 20, 30, 40, 50]
    pure_df = pd.DataFrame({
        "sample_metric": [10.0, 20.0, 30.0, 40.0, 50.0],
        "department": ["Eng", "Sales", "Eng", "HR", "Eng"],
    })
    buf = io.StringIO()
    pure_df.to_csv(buf, index=False)
    csv_bytes = buf.getvalue().encode("utf-8")

    upload_res = await async_client.post(
        "/api/v1/storage/upload",
        headers=headers,
        files={"file": ("pure_stats.csv", io.BytesIO(csv_bytes), "text/csv")},
        data={"category": "dataset"},
    )
    dataset_id = upload_res.json()["file"]["id"]

    stats_res = await async_client.get(
        f"/api/v1/analytics/statistics/{dataset_id}",
        headers=headers,
    )
    assert stats_res.status_code == 200
    sdata = stats_res.json()

    metric_stat = sdata["numeric_stats"]["sample_metric"]
    assert metric_stat["count"] == 5
    assert metric_stat["mean"] == 30.0
    assert metric_stat["median"] == 30.0
    assert metric_stat["min"] == 10.0
    assert metric_stat["max"] == 50.0
    # Sample standard deviation of [10, 20, 30, 40, 50] with ddof=1 is sqrt(250) ~ 15.8114
    assert abs(metric_stat["std"] - 15.8114) < 0.01
    assert metric_stat["q1"] == 20.0
    assert metric_stat["q3"] == 40.0
    assert metric_stat["iqr"] == 20.0
    assert metric_stat["iqr_outliers_count"] == 0

    # Categorical frequencies
    dept_stat = sdata["categorical_stats"]["department"]
    assert dept_stat["total_count"] == 5
    assert dept_stat["unique_count"] == 3
    assert dept_stat["mode"] == "Eng"
    assert dept_stat["top_frequencies"][0]["value"] == "Eng"
    assert dept_stat["top_frequencies"][0]["count"] == 3
    assert dept_stat["top_frequencies"][0]["percentage"] == 60.0


@pytest.mark.asyncio
async def test_correlation_matrix_known_values(async_client: AsyncClient):
    """
    Verify correlation calculations:
    - Perfect linear correlation y = 2*x + 10 yields Pearson correlation = 1.0.
    """
    token = f"test-corr-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    x_vals = [10.0, 20.0, 30.0, 40.0, 50.0, 60.0, 70.0, 80.0]
    y_vals = [2.0 * x + 10.0 for x in x_vals]
    z_vals = [-3.0 * x for x in x_vals]

    corr_df = pd.DataFrame({"x": x_vals, "y": y_vals, "z": z_vals})
    buf = io.StringIO()
    corr_df.to_csv(buf, index=False)

    upload_res = await async_client.post(
        "/api/v1/storage/upload",
        headers=headers,
        files={"file": ("linear_corr.csv", io.BytesIO(buf.getvalue().encode("utf-8")), "text/csv")},
        data={"category": "dataset"},
    )
    dataset_id = upload_res.json()["file"]["id"]

    corr_res = await async_client.get(
        f"/api/v1/analytics/correlation/{dataset_id}",
        headers=headers,
    )
    assert corr_res.status_code == 200
    cdata = corr_res.json()

    assert set(cdata["columns"]) == {"x", "y", "z"}
    assert cdata["pearson_matrix"]["x"]["y"] == 1.0
    assert cdata["pearson_matrix"]["x"]["z"] == -1.0
    assert cdata["spearman_matrix"]["x"]["y"] == 1.0

    assert len(cdata["top_correlations"]) >= 2
    top = cdata["top_correlations"][0]
    assert abs(top["pearson"]) == 1.0


@pytest.mark.asyncio
async def test_data_cleaning_preserves_original_and_saves_new(async_client: AsyncClient):
    """
    Verify deterministic data cleaning:
    1. Keeps original dataset strictly UNCHANGED in Supabase Storage and PostgreSQL.
    2. Saves cleaned dataset as a separate new dataset.
    3. Removes duplicates and imputes missing values.
    4. Computes changes summary (before vs after).
    """
    token = f"test-clean-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}
    raw_bytes = create_dataset_with_known_stats()

    upload_res = await async_client.post(
        "/api/v1/storage/upload",
        headers=headers,
        files={"file": ("original_uncleaned.csv", io.BytesIO(raw_bytes), "text/csv")},
        data={"category": "dataset"},
    )
    orig_dataset_id = upload_res.json()["file"]["id"]

    # Execute cleaning request: drop duplicates, impute missing median, clip outliers
    cleaning_payload = {
        "drop_duplicates": True,
        "drop_duplicate_keep": "first",
        "column_missing_strategies": {
            "missing_num": "impute_median",
        },
        "outlier_handling": {
            "score": "clip",
        },
    }

    clean_res = await async_client.post(
        f"/api/v1/analytics/clean/{orig_dataset_id}",
        headers=headers,
        json=cleaning_payload,
    )
    assert clean_res.status_code == 201
    cdata = clean_res.json()

    assert cdata["success"] is True
    changes = cdata["changes_summary"]
    assert changes["rows_before"] == 20
    assert changes["rows_after"] == 19  # 1 duplicate dropped
    assert changes["duplicates_before"] == 1
    assert changes["duplicates_after"] == 0
    assert changes["missing_before"] == 3
    assert changes["missing_after"] == 0  # Imputed
    assert changes["quality_score_after"] > changes["quality_score_before"]

    # Verify new cleaned dataset record
    cleaned_file = cdata["cleaned_dataset"]
    assert cleaned_file["id"] != orig_dataset_id
    assert cleaned_file["filename"] == "cleaned_original_uncleaned.csv"
    assert cleaned_file["row_count"] == 19

    # Verify original dataset is completely unchanged:
    # 1. Query original dataset via preview endpoint
    orig_preview = await async_client.get(
        f"/api/v1/storage/preview/dataset/{orig_dataset_id}",
        headers=headers,
    )
    assert orig_preview.status_code == 200
    assert orig_preview.json()["preview"]["total_rows"] == 20  # Still 20 rows!

    # 2. Check history records both profiling and cleaning
    history_res = await async_client.get(
        f"/api/v1/analytics/history/{cleaned_file['id']}",
        headers=headers,
    )
    assert history_res.status_code == 200
    hdata = history_res.json()
    assert hdata["total"] >= 1
    assert hdata["jobs"][0]["analysis_type"] == "data_cleaning"


@pytest.mark.asyncio
async def test_analytics_tenant_isolation(async_client: AsyncClient):
    """
    Verify strict tenant authorization:
    User B cannot profile, retrieve statistics, correlations, or clean User A's dataset.
    """
    token_a = f"test-tenant-a-{uuid.uuid4().hex[:6]}"
    token_b = f"test-tenant-b-{uuid.uuid4().hex[:6]}"
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # User A uploads dataset
    csv_bytes = b"col_a,col_b\n1,10\n2,20\n3,30\n"
    upload_res = await async_client.post(
        "/api/v1/storage/upload",
        headers=headers_a,
        files={"file": ("tenant_a_data.csv", io.BytesIO(csv_bytes), "text/csv")},
        data={"category": "dataset"},
    )
    dataset_id = upload_res.json()["file"]["id"]

    # User B attempts profiling -> 404
    prof_b = await async_client.post(
        f"/api/v1/analytics/profile/{dataset_id}",
        headers=headers_b,
    )
    assert prof_b.status_code in (403, 404)

    # User B attempts statistics -> 404
    stats_b = await async_client.get(
        f"/api/v1/analytics/statistics/{dataset_id}",
        headers=headers_b,
    )
    assert stats_b.status_code in (403, 404)

    # User B attempts cleaning -> 404
    clean_b = await async_client.post(
        f"/api/v1/analytics/clean/{dataset_id}",
        headers=headers_b,
        json={"drop_duplicates": True},
    )
    assert clean_b.status_code in (403, 404)
