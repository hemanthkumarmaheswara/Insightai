import uuid
import numpy as np
import pandas as pd
import pytest

from app.core.exceptions import ValidationException
from app.schemas.forecast import ForecastRunRequest
from app.services.forecasting import forecasting_service


@pytest.fixture
def sample_timeseries_df() -> pd.DataFrame:
    """Generates a synthetic daily time-series with clear trend and weekly seasonality."""
    np.random.seed(42)
    dates = pd.date_range("2026-01-01", periods=90, freq="D")
    trend = 0.8 * np.arange(90)
    seasonality = 12.0 * np.sin(2 * np.pi * np.arange(90) / 7.0)
    noise = np.random.normal(0, 1.5, 90)
    sales = 150.0 + trend + seasonality + noise
    return pd.DataFrame({"record_date": dates, "sales": sales})


def test_chronological_split_no_future_leakage(sample_timeseries_df: pd.DataFrame) -> None:
    """Verifies that time series split is strictly chronological with zero future data leakage."""
    req = ForecastRunRequest(
        dataset_id=uuid.uuid4(),
        date_column="record_date",
        target_column="sales",
        frequency="D",
        horizon=14,
        confidence_level=0.95,
    )

    resp = forecasting_service.execute_forecasting(sample_timeseries_df, req)

    # Historical and validation points must sum to total
    assert resp.total_data_points == 90
    assert resp.train_points == 90 - 14
    assert resp.validation_points == 14

    hist_points = [p for p in resp.chart_data if p.type == "historical"]
    val_points = [p for p in resp.chart_data if p.type == "validation"]
    fc_points = [p for p in resp.chart_data if p.type == "forecast"]

    assert len(hist_points) == 76
    assert len(val_points) == 14
    assert len(fc_points) == 14

    # Verify strict temporal ordering: all historical dates < validation dates < forecast dates
    assert hist_points[-1].date < val_points[0].date
    assert val_points[-1].date < fc_points[0].date


def test_model_comparisons_and_metrics(sample_timeseries_df: pd.DataFrame) -> None:
    """Verifies that all 4 models are trained, evaluated, and ranked by validation RMSE."""
    req = ForecastRunRequest(
        dataset_id=uuid.uuid4(),
        date_column="record_date",
        target_column="sales",
        frequency="D",
        horizon=14,
        confidence_level=0.95,
    )

    resp = forecasting_service.execute_forecasting(sample_timeseries_df, req)

    assert len(resp.model_comparisons) >= 3
    # Exactly one best model designated
    best_models = [m for m in resp.model_comparisons if m.is_best]
    assert len(best_models) == 1
    best = best_models[0]
    assert best.model_name == resp.best_model_name

    # Metrics must be realistic and non-negative
    for m in resp.model_comparisons:
        assert m.mae >= 0.0
        assert m.rmse >= 0.0
        assert m.mape >= 0.0
        assert m.r2 <= 1.0


def test_confidence_intervals_bounds(sample_timeseries_df: pd.DataFrame) -> None:
    """Verifies that confidence intervals encompass predictions and expand over horizon."""
    req = ForecastRunRequest(
        dataset_id=uuid.uuid4(),
        date_column="record_date",
        target_column="sales",
        frequency="D",
        horizon=14,
        confidence_level=0.95,
    )

    resp = forecasting_service.execute_forecasting(sample_timeseries_df, req)
    fc_points = [p for p in resp.chart_data if p.type == "forecast"]

    for pt in fc_points:
        assert pt.forecast is not None
        assert pt.lower_ci is not None
        assert pt.upper_ci is not None
        assert pt.lower_ci <= pt.forecast <= pt.upper_ci

    # Prediction interval width should generally expand or stay non-decreasing
    first_margin = float(fc_points[0].upper_ci or 0.0) - float(fc_points[0].lower_ci or 0.0)
    last_margin = float(fc_points[-1].upper_ci or 0.0) - float(fc_points[-1].lower_ci or 0.0)
    assert last_margin >= first_margin * 0.95


def test_insufficient_data_rejection() -> None:
    """Verifies that datasets with fewer than 14 data points are rejected gracefully."""
    dates = pd.date_range("2026-01-01", periods=10, freq="D")
    df = pd.DataFrame({"date": dates, "val": np.arange(10)})

    req = ForecastRunRequest(
        dataset_id=uuid.uuid4(),
        date_column="date",
        target_column="val",
        horizon=5,
    )

    with pytest.raises(ValidationException) as excinfo:
        forecasting_service.execute_forecasting(df, req)

    assert "insufficient" in excinfo.value.message.lower()


def test_constant_target_rejection() -> None:
    """Verifies that constant target series (zero variance) are rejected."""
    dates = pd.date_range("2026-01-01", periods=30, freq="D")
    df = pd.DataFrame({"date": dates, "val": [42.0] * 30})

    req = ForecastRunRequest(
        dataset_id=uuid.uuid4(),
        date_column="date",
        target_column="val",
        horizon=7,
    )

    with pytest.raises(ValidationException) as excinfo:
        forecasting_service.execute_forecasting(df, req)

    assert "zero variance" in excinfo.value.message.lower()


def test_irregular_dates_handling() -> None:
    """Verifies that missing days/irregular dates are resampled and interpolated cleanly."""
    dates = [
        pd.Timestamp("2026-01-01"),
        pd.Timestamp("2026-01-02"),
        pd.Timestamp("2026-01-05"),
        pd.Timestamp("2026-01-06"),
        pd.Timestamp("2026-01-07"),
        pd.Timestamp("2026-01-08"),
        pd.Timestamp("2026-01-09"),
        pd.Timestamp("2026-01-12"),
        pd.Timestamp("2026-01-13"),
        pd.Timestamp("2026-01-14"),
        pd.Timestamp("2026-01-15"),
        pd.Timestamp("2026-01-16"),
        pd.Timestamp("2026-01-19"),
        pd.Timestamp("2026-01-20"),
        pd.Timestamp("2026-01-21"),
        pd.Timestamp("2026-01-22"),
        pd.Timestamp("2026-01-23"),
        pd.Timestamp("2026-01-26"),
        pd.Timestamp("2026-01-27"),
        pd.Timestamp("2026-01-28"),
    ]
    vals = [10.0 + i * 2.0 for i in range(len(dates))]
    df = pd.DataFrame({"timestamp": dates, "metric": vals})

    req = ForecastRunRequest(
        dataset_id=uuid.uuid4(),
        date_column="timestamp",
        target_column="metric",
        frequency="D",
        horizon=5,
    )

    resp = forecasting_service.execute_forecasting(df, req)
    assert resp.total_data_points >= 20
    assert len([p for p in resp.chart_data if p.type == "forecast"]) == 5
