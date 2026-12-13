import math
import os
import time
import uuid

os.environ.setdefault("LOKY_MAX_CPU_COUNT", "2")
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple, Union

import numpy as np
import pandas as pd
from scipy import stats  # type: ignore[import-untyped]
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler

try:
    from app.core.exceptions import ValidationException
    from app.core.logging import logger
    from app.schemas.forecast import (
        ForecastDataPoint,
        ForecastFeatureImportance,
        ForecastModelMetric,
        ForecastRunRequest,
        ForecastRunResponse,
    )
except ImportError:
    from backend.app.core.exceptions import ValidationException
    from backend.app.core.logging import logger
    from backend.app.schemas.forecast import (
        ForecastDataPoint,
        ForecastFeatureImportance,
        ForecastModelMetric,
        ForecastRunRequest,
        ForecastRunResponse,
    )


def sanitize_num(val: Any, default: Optional[float] = None) -> Optional[float]:
    """Ensures numerical float values are JSON compliant without NaN / Infinity."""
    if val is None:
        return default
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return default
        return round(f, 4)
    except (ValueError, TypeError):
        return default


class ForecastingService:
    """Enterprise time-series forecasting service with scikit-learn, chronological validation,
    zero future data leakage, and automated model comparison."""

    SUPPORTED_FREQUENCIES = {
        "D": {"name": "Daily", "period": 7, "pandas_freq": "D"},
        "W": {"name": "Weekly", "period": 52, "pandas_freq": "W"},
        "M": {"name": "Monthly", "period": 12, "pandas_freq": "ME"},
        "Q": {"name": "Quarterly", "period": 4, "pandas_freq": "QE"},
        "Y": {"name": "Yearly", "period": 1, "pandas_freq": "YE"},
        "h": {"name": "Hourly", "period": 24, "pandas_freq": "h"},
    }

    def infer_or_validate_frequency(
        self, dates: pd.Series, requested_freq: Optional[str]
    ) -> Tuple[str, str, int, str]:
        """Infers temporal frequency or validates the requested frequency alias.
        
        Returns: (freq_key, display_name, seasonal_period, pandas_freq)
        """
        req = (requested_freq or "auto").strip().upper()
        if req in ("MONTHLY", "M", "ME", "MS"):
            key = "M"
        elif req in ("DAILY", "D"):
            key = "D"
        elif req in ("WEEKLY", "W", "W-SUN", "W-MON"):
            key = "W"
        elif req in ("QUARTERLY", "Q", "QE", "QS"):
            key = "Q"
        elif req in ("YEARLY", "ANNUAL", "Y", "YE", "YS"):
            key = "Y"
        elif req in ("HOURLY", "H", "HR"):
            key = "h"
        else:
            # Auto-infer frequency from median timestamps interval
            if len(dates) >= 3:
                deltas = dates.diff().dropna().dt.total_seconds()
                median_sec = float(deltas.median()) if len(deltas) > 0 else 86400.0
                if median_sec <= 7200:  # <= 2 hours
                    key = "h"
                elif median_sec <= 86400 * 3:  # <= 3 days
                    key = "D"
                elif median_sec <= 86400 * 14:  # <= 14 days
                    key = "W"
                elif median_sec <= 86400 * 60:  # <= 60 days
                    key = "M"
                elif median_sec <= 86400 * 180:  # <= 180 days
                    key = "Q"
                else:
                    key = "Y"
            else:
                key = "D"

        meta = self.SUPPORTED_FREQUENCIES.get(key, self.SUPPORTED_FREQUENCIES["D"])
        return key, meta["name"], meta["period"], meta["pandas_freq"]

    def prepare_time_series(
        self,
        df: pd.DataFrame,
        date_column: str,
        target_column: str,
        frequency: Optional[str] = "auto",
        horizon: int = 14,
    ) -> Tuple[pd.DataFrame, str, str, int, str]:
        """Prepares, regularizes, and validates historical time series data.
        
        Guarantees:
        - Chronologically ordered index
        - Handling irregular or duplicate dates via resampling and interpolation
        - Minimum data points enforcement
        - Variance check to prevent constant target models
        """
        if date_column not in df.columns:
            raise ValidationException(
                message=f"Date column '{date_column}' not found in dataset.",
                details={"date_column": date_column, "available_columns": list(df.columns)},
            )
        if target_column not in df.columns:
            raise ValidationException(
                message=f"Target column '{target_column}' not found in dataset.",
                details={"target_column": target_column, "available_columns": list(df.columns)},
            )

        # Parse date and target
        sub_df = pd.DataFrame()
        sub_df["ds"] = pd.to_datetime(df[date_column], errors="coerce")
        sub_df["y"] = pd.to_numeric(df[target_column], errors="coerce")

        # Drop invalid nulls
        sub_df = sub_df.dropna(subset=["ds", "y"])
        if len(sub_df) < 14:
            raise ValidationException(
                message=f"Insufficient valid data points for time-series forecasting. Minimum required is 14, but found {len(sub_df)}.",
                details={"valid_points": len(sub_df), "minimum_required": 14},
            )

        # Normalize timezone to naive
        if sub_df["ds"].dt.tz is not None:
            sub_df["ds"] = sub_df["ds"].dt.tz_localize(None)

        # Sort ascending chronologically
        sub_df = sub_df.sort_values(by="ds").reset_index(drop=True)

        # Infer frequency
        freq_key, freq_name, seasonal_period, pandas_freq = self.infer_or_validate_frequency(
            sub_df["ds"], frequency
        )

        # Aggregate duplicates by taking the mean
        aggregated = sub_df.groupby("ds", as_index=True)["y"].mean()

        # Regularize to grid via resample and linear interpolation for missing steps
        try:
            regularized = aggregated.resample(pandas_freq).mean()
            regularized = regularized.interpolate(method="linear").bfill().ffill()
            series_df = regularized.reset_index()
            series_df.columns = ["ds", "y"]
        except Exception as exc:
            logger.warning("Resampling failed, using ordered raw series: %s", exc)
            series_df = aggregated.reset_index()
            series_df.columns = ["ds", "y"]

        # Drop any remaining non-finite rows
        series_df = series_df.replace([np.inf, -np.inf], np.nan).dropna(subset=["y"]).reset_index(drop=True)

        # For very large historical series (> 3,000 points), retain the most recent 3,000 points
        # to guarantee fast training, high temporal relevance, and prevent memory bottlenecks
        if len(series_df) > 3000:
            series_df = series_df.iloc[-3000:].reset_index(drop=True)

        n_points = len(series_df)
        if n_points < 14:
            raise ValidationException(
                message=f"Insufficient regularized points for forecasting ({n_points} points). Minimum is 14.",
                details={"points": n_points},
            )

        if horizon >= n_points:
            raise ValidationException(
                message=f"Forecast horizon ({horizon}) must be strictly smaller than historical points ({n_points}).",
                details={"horizon": horizon, "points": n_points},
            )

        # Variance check
        std_y = float(series_df["y"].std())
        if std_y < 1e-8:
            raise ValidationException(
                message="Target column has zero variance (all values are constant). Predictive models require variation.",
                details={"std": std_y},
            )

        return series_df, freq_key, freq_name, seasonal_period, pandas_freq

    def build_calendar_features(self, dates: pd.Series, total_len: int) -> pd.DataFrame:
        """Constructs temporal calendar and Fourier harmonic features without future leakage."""
        feats = pd.DataFrame(index=dates.index)
        t = np.arange(len(dates))
        feats["trend"] = t / max(total_len, 1)
        feats["trend_sq"] = (t / max(total_len, 1)) ** 2

        # Calendar attributes
        dow = dates.dt.dayofweek
        month = dates.dt.month
        day = dates.dt.day
        quarter = dates.dt.quarter

        feats["dow"] = dow / 6.0
        feats["month"] = month / 12.0
        feats["quarter"] = quarter / 4.0
        feats["day"] = day / 31.0
        feats["is_weekend"] = dow.isin([5, 6]).astype(float)

        # Weekly Fourier harmonics
        feats["sin_dow"] = np.sin(2 * np.pi * dow / 7.0)
        feats["cos_dow"] = np.cos(2 * np.pi * dow / 7.0)

        # Annual / monthly Fourier harmonics
        feats["sin_month"] = np.sin(2 * np.pi * month / 12.0)
        feats["cos_month"] = np.cos(2 * np.pi * month / 12.0)

        return feats

    def evaluate_metrics(self, y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, float]:
        """Calculates chronological validation metrics: MAE, RMSE, MAPE, and R-squared."""
        y_true = np.asarray(y_true, dtype=float)
        y_pred = np.asarray(y_pred, dtype=float)

        # MAE
        mae = float(np.mean(np.abs(y_true - y_pred)))

        # RMSE
        rmse = float(np.sqrt(np.mean((y_true - y_pred) ** 2)))

        # MAPE
        denom = np.where(np.abs(y_true) < 1e-5, 1e-5, np.abs(y_true))
        mape = float(np.mean(np.abs((y_true - y_pred) / denom))) * 100.0

        # R^2
        ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
        ss_res = float(np.sum((y_true - y_pred) ** 2))
        if ss_tot > 1e-8:
            r2 = float(1.0 - (ss_res / ss_tot))
        else:
            r2 = 0.0

        return {
            "mae": round(mae, 4),
            "rmse": round(rmse, 4),
            "mape": round(min(mape, 999.99), 2),
            "r2": round(max(r2, -1.0), 4),
        }

    def run_seasonal_naive(
        self,
        y_train: np.ndarray,
        y_val: np.ndarray,
        seasonal_period: int,
        horizon: int,
        confidence_level: float = 0.95,
    ) -> Dict[str, Any]:
        """Seasonal-Naive baseline: repeats historical seasonal cycle."""
        start_time = time.time()
        period = max(seasonal_period, 1)
        if len(y_train) < period:
            period = 1

        # Validation prediction: y_hat_t = y_{t - period}
        val_preds = []
        full_hist = np.concatenate([y_train, y_val])
        train_len = len(y_train)
        for i in range(len(y_val)):
            target_idx = train_len + i - period
            if target_idx >= 0:
                val_preds.append(full_hist[target_idx])
            else:
                val_preds.append(y_train[-1])

        val_preds = np.array(val_preds, dtype=float)
        metrics = self.evaluate_metrics(y_val, val_preds)

        # Future forecast: repeat last seasonal cycle from full observed data
        future_preds = []
        for h in range(1, horizon + 1):
            idx = len(full_hist) - period + ((h - 1) % period)
            future_preds.append(full_hist[idx])

        future_preds = np.array(future_preds, dtype=float)

        # Prediction intervals based on validation residual std
        val_residuals = y_val - val_preds
        res_std = float(np.std(val_residuals)) if len(val_residuals) > 1 else float(np.std(y_train))
        z_score = float(stats.norm.ppf((1 + confidence_level) / 2))

        lower_ci = []
        upper_ci = []
        for h in range(1, horizon + 1):
            expansion = np.sqrt(1.0 + (h / max(len(y_train), 1)))
            margin = z_score * res_std * expansion
            lower_ci.append(future_preds[h - 1] - margin)
            upper_ci.append(future_preds[h - 1] + margin)

        elapsed_ms = (time.time() - start_time) * 1000.0

        return {
            "model_id": "seasonal_naive",
            "model_name": f"Seasonal Naive Baseline (Period={period})",
            "description": "Baseline model projecting the previous seasonal pattern forward.",
            "metrics": metrics,
            "val_preds": val_preds,
            "future_preds": future_preds,
            "lower_ci": np.array(lower_ci),
            "upper_ci": np.array(upper_ci),
            "training_time_ms": round(elapsed_ms, 2),
            "feature_importances": [],
        }

    def run_ridge_regression(
        self,
        dates: pd.Series,
        y: np.ndarray,
        val_len: int,
        horizon: int,
        pandas_freq: str,
        confidence_level: float = 0.95,
    ) -> Dict[str, Any]:
        """Ridge Regression with linear/quadratic trend and Fourier calendar harmonics."""
        start_time = time.time()
        n_total = len(y)
        train_len = n_total - val_len

        # Future dates
        last_date = dates.iloc[-1]
        future_dates = pd.date_range(start=last_date, periods=horizon + 1, freq=pandas_freq)[1:]
        all_dates = pd.concat([dates, pd.Series(future_dates)], ignore_index=True)

        features = self.build_calendar_features(all_dates, n_total + horizon)

        X_train = features.iloc[:train_len].values
        y_train = y[:train_len]

        X_val = features.iloc[train_len:n_total].values
        y_val = y[train_len:n_total]

        X_future = features.iloc[n_total:].values

        # Strict no-leakage: fit scaler strictly on training split
        scaler = StandardScaler()
        X_train_scaled = scaler.fit_transform(X_train)
        X_val_scaled = scaler.transform(X_val)
        X_future_scaled = scaler.transform(X_future)

        model = Ridge(alpha=1.0)
        model.fit(X_train_scaled, y_train)

        val_preds = model.predict(X_val_scaled)
        metrics = self.evaluate_metrics(y_val, val_preds)

        future_preds = model.predict(X_future_scaled)

        # Residual standard error on training
        train_preds = model.predict(X_train_scaled)
        train_res = y_train - train_preds
        dof = max(len(y_train) - X_train.shape[1], 1)
        res_se = float(np.sqrt(np.sum(train_res ** 2) / dof))

        z_score = float(stats.norm.ppf((1 + confidence_level) / 2))
        lower_ci = []
        upper_ci = []
        for h in range(1, horizon + 1):
            margin = z_score * res_se * np.sqrt(1.0 + (1.0 / train_len) + (h / train_len))
            lower_ci.append(future_preds[h - 1] - margin)
            upper_ci.append(future_preds[h - 1] + margin)

        elapsed_ms = (time.time() - start_time) * 1000.0

        # Feature importances via standardized coefficients
        feature_names = list(features.columns)
        importances = []
        abs_coefs = np.abs(model.coef_)
        total_coef = np.sum(abs_coefs) if np.sum(abs_coefs) > 0 else 1.0
        for name, coef in zip(feature_names, abs_coefs):
            importances.append({
                "feature": name,
                "importance": round(float(coef / total_coef), 4),
            })
        importances = sorted(importances, key=lambda x: x["importance"], reverse=True)[:5]

        return {
            "model_id": "ridge_regression",
            "model_name": "Ridge Regression (Trend + Fourier Seasonality)",
            "description": "L2-regularized linear model capturing long-term trajectory and cyclic seasonal terms.",
            "metrics": metrics,
            "val_preds": val_preds,
            "future_preds": future_preds,
            "lower_ci": np.array(lower_ci),
            "upper_ci": np.array(upper_ci),
            "training_time_ms": round(elapsed_ms, 2),
            "feature_importances": importances,
        }

    def _build_lag_matrix(
        self, y_series: pd.Series, calendar_df: pd.DataFrame, lags: List[int]
    ) -> Tuple[pd.DataFrame, pd.Series]:
        """Constructs strictly lagging feature matrix with rolling aggregations (no data leakage)."""
        df = calendar_df.copy()
        for lag in lags:
            df[f"lag_{lag}"] = y_series.shift(lag)

        # Rolling statistics shifted by 1 so current observation is never seen
        shifted = y_series.shift(1)
        df["rolling_mean_3"] = shifted.rolling(window=3, min_periods=1).mean()
        df["rolling_mean_7"] = shifted.rolling(window=7, min_periods=1).mean()
        df["rolling_std_7"] = shifted.rolling(window=7, min_periods=1).std().fillna(0.0)

        return df, y_series

    def run_lagged_model(
        self,
        model_type: str,
        dates: pd.Series,
        y: np.ndarray,
        val_len: int,
        horizon: int,
        pandas_freq: str,
        seasonal_period: int,
        confidence_level: float = 0.95,
    ) -> Dict[str, Any]:
        """Runs Random Forest or Gradient Boosting using recursive out-of-sample prediction."""
        start_time = time.time()
        n_total = len(y)
        train_len = n_total - val_len

        # Candidate lags bounded by available training window
        candidate_lags = [1, 2, 3, 7, 14, 30]
        lags = [lg for lg in candidate_lags if lg < max(int(train_len * 0.4), 2)]
        if not lags:
            lags = [1]

        # Generate future dates
        last_date = dates.iloc[-1]
        future_dates = pd.date_range(start=last_date, periods=horizon + 1, freq=pandas_freq)[1:]
        all_dates = pd.concat([dates, pd.Series(future_dates)], ignore_index=True)
        calendar_features = self.build_calendar_features(all_dates, len(all_dates))

        # Build feature matrix for training slice
        y_train_series = pd.Series(y[:train_len])
        X_train_df, y_train_target = self._build_lag_matrix(
            y_train_series, calendar_features.iloc[:train_len].copy(), lags
        )

        # Drop initial rows where lags are NaN
        max_lag = max(lags)
        valid_idx = X_train_df.index[max_lag:]
        X_train_clean = X_train_df.loc[valid_idx].fillna(0.0).values
        y_train_clean = y_train_target.loc[valid_idx].values

        if model_type == "random_forest":
            regressor = RandomForestRegressor(n_estimators=100, max_depth=6, random_state=42, n_jobs=1)
            model_id = "random_forest"
            model_name = "Random Forest Regressor (Lags & Rolling)"
            description = "Ensemble decision tree model capturing non-linear interactions across lag features."
        else:
            regressor = HistGradientBoostingRegressor(max_iter=100, max_depth=5, random_state=42)
            model_id = "gradient_boosting"
            model_name = "Gradient Boosting Regressor (Hist)"
            description = "Gradient boosted tree model optimized for temporal feature interactions."

        regressor.fit(X_train_clean, y_train_clean)

        # Multi-step recursive validation forecasting
        val_preds = []
        hist_buffer = list(y[:train_len])
        for i in range(val_len):
            current_date_idx = train_len + i
            feat_row = calendar_features.iloc[current_date_idx].to_dict()
            for lg in lags:
                feat_row[f"lag_{lg}"] = hist_buffer[-lg] if len(hist_buffer) >= lg else hist_buffer[-1]

            recent_3 = hist_buffer[-3:]
            recent_7 = hist_buffer[-7:]
            feat_row["rolling_mean_3"] = float(np.mean(recent_3))
            feat_row["rolling_mean_7"] = float(np.mean(recent_7))
            feat_row["rolling_std_7"] = float(np.std(recent_7)) if len(recent_7) > 1 else 0.0

            row_vector = pd.DataFrame([feat_row])[X_train_df.columns].fillna(0.0).values
            pred_val = float(regressor.predict(row_vector)[0])
            val_preds.append(pred_val)
            # In validation evaluation, use true historical lag for next step (one-step rolling)
            hist_buffer.append(float(y[train_len + i]))

        val_preds = np.array(val_preds, dtype=float)
        y_val = y[train_len:n_total]
        metrics = self.evaluate_metrics(y_val, val_preds)

        # Multi-step recursive out-of-sample future forecasting
        future_preds = []
        future_buffer = list(y)
        for h in range(horizon):
            current_date_idx = n_total + h
            feat_row = calendar_features.iloc[current_date_idx].to_dict()
            for lg in lags:
                feat_row[f"lag_{lg}"] = future_buffer[-lg] if len(future_buffer) >= lg else future_buffer[-1]

            recent_3 = future_buffer[-3:]
            recent_7 = future_buffer[-7:]
            feat_row["rolling_mean_3"] = float(np.mean(recent_3))
            feat_row["rolling_mean_7"] = float(np.mean(recent_7))
            feat_row["rolling_std_7"] = float(np.std(recent_7)) if len(recent_7) > 1 else 0.0

            row_vector = pd.DataFrame([feat_row])[X_train_df.columns].fillna(0.0).values
            step_pred = float(regressor.predict(row_vector)[0])
            future_preds.append(step_pred)
            future_buffer.append(step_pred)  # Recursive autoregressive feed

        future_preds = np.array(future_preds, dtype=float)

        # Uncertainty intervals based on validation residuals
        val_res = y_val - val_preds
        val_rmse = float(np.sqrt(np.mean(val_res ** 2))) if len(val_res) > 0 else 1.0
        z_score = float(stats.norm.ppf((1 + confidence_level) / 2))

        lower_ci = []
        upper_ci = []
        for h in range(1, horizon + 1):
            cone = np.sqrt(1.0 + 0.08 * h)
            margin = z_score * val_rmse * cone
            lower_ci.append(future_preds[h - 1] - margin)
            upper_ci.append(future_preds[h - 1] + margin)

        elapsed_ms = (time.time() - start_time) * 1000.0

        # Feature importances
        feature_importances = []
        if hasattr(regressor, "feature_importances_"):
            raw_imp = regressor.feature_importances_
            cols = list(X_train_df.columns)
            pairs = sorted(zip(cols, raw_imp), key=lambda x: x[1], reverse=True)[:5]
            for col, imp in pairs:
                feature_importances.append({
                    "feature": col,
                    "importance": round(float(imp), 4),
                })

        return {
            "model_id": model_id,
            "model_name": model_name,
            "description": description,
            "metrics": metrics,
            "val_preds": val_preds,
            "future_preds": future_preds,
            "lower_ci": np.array(lower_ci),
            "upper_ci": np.array(upper_ci),
            "training_time_ms": round(elapsed_ms, 2),
            "feature_importances": feature_importances,
        }

    def generate_explanation(
        self,
        best_model_name: str,
        best_metrics: Dict[str, float],
        historical_mean: float,
        forecast_mean: float,
        horizon: int,
        freq_name: str,
        is_strictly_positive: bool,
    ) -> Tuple[str, str, float]:
        """Generates natural language interpretation of forecast dynamics."""
        pct_change = 0.0
        if abs(historical_mean) > 1e-6:
            pct_change = ((forecast_mean - historical_mean) / abs(historical_mean)) * 100.0

        if pct_change > 1.5:
            trend_dir = "upward"
            trend_text = f"upward growth trajectory (+{pct_change:.1f}%)"
        elif pct_change < -1.5:
            trend_dir = "downward"
            trend_text = f"downward declining trajectory ({pct_change:.1f}%)"
        else:
            trend_dir = "stable"
            trend_text = f"stable trajectory ({pct_change:+.1f}%)"

        r2_pct = max(best_metrics["r2"] * 100.0, 0.0)
        explanation = (
            f"Evaluated multi-model predictive algorithms with chronological validation and zero future data leakage. "
            f"The best performing model is '{best_model_name}' achieving an RMSE of {best_metrics['rmse']:.2f}, "
            f"MAE of {best_metrics['mae']:.2f}, and explaining {r2_pct:.1f}% of historical variance (R² = {best_metrics['r2']:.4f}). "
            f"Over the projected {horizon} {freq_name.lower()} intervals, the metric exhibits an {trend_text} "
            f"relative to historical levels."
        )

        return explanation, trend_dir, round(pct_change, 2)

    def execute_forecasting(
        self,
        df: pd.DataFrame,
        request: ForecastRunRequest,
        dataset_name: Optional[str] = None,
        user_id: Optional[uuid.UUID] = None,
    ) -> ForecastRunResponse:
        """Executes the complete multi-model forecasting pipeline with strict data hygiene."""
        clean_df, freq_key, freq_name, seasonal_period, pandas_freq = self.prepare_time_series(
            df=df,
            date_column=request.date_column,
            target_column=request.target_column,
            frequency=request.frequency,
            horizon=request.horizon,
        )

        n_total = len(clean_df)
        horizon = request.horizon
        conf_level = request.confidence_level

        # Chronological validation split (no random shuffling!)
        val_len = max(5, min(horizon, int(n_total * 0.2)))
        val_len = min(val_len, n_total - 10)  # Ensure at least 10 training points
        train_len = n_total - val_len

        y_all = clean_df["y"].values.astype(float)
        y_train = y_all[:train_len]
        y_val = y_all[train_len:n_total]
        dates = clean_df["ds"]

        # Run models
        models_to_run = request.selected_models or [
            "seasonal_naive",
            "ridge_regression",
            "random_forest",
            "gradient_boosting",
        ]

        evaluated_results: List[Dict[str, Any]] = []

        if "seasonal_naive" in models_to_run:
            res_naive = self.run_seasonal_naive(
                y_train=y_train,
                y_val=y_val,
                seasonal_period=seasonal_period,
                horizon=horizon,
                confidence_level=conf_level,
            )
            evaluated_results.append(res_naive)

        if "ridge_regression" in models_to_run:
            res_ridge = self.run_ridge_regression(
                dates=dates,
                y=y_all,
                val_len=val_len,
                horizon=horizon,
                pandas_freq=pandas_freq,
                confidence_level=conf_level,
            )
            evaluated_results.append(res_ridge)

        if "random_forest" in models_to_run:
            res_rf = self.run_lagged_model(
                model_type="random_forest",
                dates=dates,
                y=y_all,
                val_len=val_len,
                horizon=horizon,
                pandas_freq=pandas_freq,
                seasonal_period=seasonal_period,
                confidence_level=conf_level,
            )
            evaluated_results.append(res_rf)

        if "gradient_boosting" in models_to_run:
            res_gb = self.run_lagged_model(
                model_type="gradient_boosting",
                dates=dates,
                y=y_all,
                val_len=val_len,
                horizon=horizon,
                pandas_freq=pandas_freq,
                seasonal_period=seasonal_period,
                confidence_level=conf_level,
            )
            evaluated_results.append(res_gb)

        if not evaluated_results:
            raise ValidationException("No valid models could be evaluated.")

        # Determine best model by lowest validation RMSE
        evaluated_results.sort(key=lambda item: item["metrics"]["rmse"])
        best_result = evaluated_results[0]

        # Prepare model leaderboard metrics
        leaderboard: List[ForecastModelMetric] = []
        for res in evaluated_results:
            is_best = (res["model_id"] == best_result["model_id"])
            m = res["metrics"]
            leaderboard.append(
                ForecastModelMetric(
                    model_id=res["model_id"],
                    model_name=res["model_name"],
                    mae=m["mae"],
                    rmse=m["rmse"],
                    mape=m["mape"],
                    r2=m["r2"],
                    is_best=is_best,
                    training_time_ms=res["training_time_ms"],
                    description=res["description"],
                )
            )

        # Check if historical target is strictly non-negative
        is_strictly_positive = bool(np.all(y_all >= 0))

        # Build future dates
        last_date = dates.iloc[-1]
        future_dates = pd.date_range(start=last_date, periods=horizon + 1, freq=pandas_freq)[1:]

        # Build unified chart data points
        chart_data: List[ForecastDataPoint] = []

        # 1. Historical train points (limit to most recent 300 points for smooth browser chart rendering)
        max_chart_hist = 300
        start_chart_idx = max(0, train_len - max_chart_hist)
        for i in range(start_chart_idx, train_len):
            d_str = dates.iloc[i].strftime("%Y-%m-%d %H:%M" if freq_key == "h" else "%Y-%m-%d")
            chart_data.append(
                ForecastDataPoint(
                    date=d_str,
                    type="historical",
                    actual=sanitize_num(y_all[i]),
                    predicted=None,
                    forecast=None,
                    lower_ci=None,
                    upper_ci=None,
                )
            )

        # 2. Validation points (historical actual vs best model prediction)
        best_val_preds = best_result["val_preds"]
        for i in range(val_len):
            idx = train_len + i
            d_str = dates.iloc[idx].strftime("%Y-%m-%d %H:%M" if freq_key == "h" else "%Y-%m-%d")
            pred_val = best_val_preds[i]
            if is_strictly_positive:
                pred_val = max(pred_val, 0.0)

            chart_data.append(
                ForecastDataPoint(
                    date=d_str,
                    type="validation",
                    actual=sanitize_num(y_all[idx]),
                    predicted=sanitize_num(pred_val),
                    forecast=None,
                    lower_ci=None,
                    upper_ci=None,
                )
            )

        # 3. Future forecast points
        best_future = best_result["future_preds"]
        best_lower = best_result["lower_ci"]
        best_upper = best_result["upper_ci"]

        for h in range(horizon):
            d_str = future_dates[h].strftime("%Y-%m-%d %H:%M" if freq_key == "h" else "%Y-%m-%d")
            fc = best_future[h]
            low = best_lower[h]
            high = best_upper[h]

            if is_strictly_positive:
                fc = max(fc, 0.0)
                low = max(low, 0.0)
                high = max(high, 0.0)

            chart_data.append(
                ForecastDataPoint(
                    date=d_str,
                    type="forecast",
                    actual=None,
                    predicted=None,
                    forecast=sanitize_num(fc),
                    lower_ci=sanitize_num(low),
                    upper_ci=sanitize_num(high),
                )
            )

        # Feature importances
        feature_importances: List[ForecastFeatureImportance] = []
        for feat in best_result.get("feature_importances", []):
            feature_importances.append(
                ForecastFeatureImportance(
                    feature=feat["feature"],
                    importance=feat["importance"],
                )
            )

        # Explanation
        hist_mean = float(np.mean(y_all))
        fc_mean = float(np.mean(best_future))
        explanation, trend_dir, pct_change = self.generate_explanation(
            best_model_name=best_result["model_name"],
            best_metrics=best_result["metrics"],
            historical_mean=hist_mean,
            forecast_mean=fc_mean,
            horizon=horizon,
            freq_name=freq_name,
            is_strictly_positive=is_strictly_positive,
        )

        return ForecastRunResponse(
            id=uuid.uuid4(),
            dataset_id=request.dataset_id,
            user_id=user_id or uuid.uuid4(),
            dataset_name=dataset_name,
            date_column=request.date_column,
            target_column=request.target_column,
            frequency=freq_key,
            frequency_name=freq_name,
            horizon=horizon,
            confidence_level=conf_level,
            best_model_name=best_result["model_name"],
            total_data_points=n_total,
            train_points=train_len,
            validation_points=val_len,
            model_comparisons=leaderboard,
            chart_data=chart_data,
            feature_importances=feature_importances,
            explanation=explanation,
            trend_direction=trend_dir,
            projected_change_percent=pct_change,
            created_at=datetime.now(timezone.utc),
        )


forecasting_service = ForecastingService()
