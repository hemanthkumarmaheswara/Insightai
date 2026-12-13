import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class ForecastCreate(BaseModel):
    """Internal model for saving a forecast record in Supabase PostgreSQL."""
    dataset_id: uuid.UUID
    model_name: str = Field(..., max_length=64)
    metrics: Optional[Dict[str, Any]] = None
    predictions: Optional[Dict[str, Any]] = None


class ForecastResponse(BaseModel):
    """Database representation of a saved forecast run."""
    id: uuid.UUID
    user_id: uuid.UUID
    dataset_id: uuid.UUID
    model_name: str
    metrics: Optional[Dict[str, Any]] = None
    predictions: Optional[Dict[str, Any]] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ForecastRunRequest(BaseModel):
    """Request schema for executing time-series forecasting."""
    dataset_id: uuid.UUID
    date_column: str
    target_column: str
    frequency: Optional[str] = Field(default="auto", description="Frequency alias: 'auto', 'D', 'W', 'M', 'Q', 'Y', 'h'")
    horizon: int = Field(default=14, ge=1, le=365, description="Number of future intervals to forecast")
    confidence_level: float = Field(default=0.95, ge=0.50, le=0.999, description="Confidence interval level (e.g. 0.90, 0.95, 0.99)")
    selected_models: Optional[List[str]] = Field(
        default=None,
        description="Optional subset of models: 'seasonal_naive', 'ridge_regression', 'random_forest', 'gradient_boosting'",
    )


class ForecastModelMetric(BaseModel):
    """Validation performance metrics for an evaluated model."""
    model_id: str
    model_name: str
    mae: float
    rmse: float
    mape: float
    r2: float
    is_best: bool
    training_time_ms: float
    description: str


class ForecastDataPoint(BaseModel):
    """Single point in the unified time-series chart."""
    date: str
    type: str = Field(..., description="'historical', 'validation', or 'forecast'")
    actual: Optional[float] = None
    predicted: Optional[float] = None
    forecast: Optional[float] = None
    lower_ci: Optional[float] = None
    upper_ci: Optional[float] = None


class ForecastFeatureImportance(BaseModel):
    feature: str
    importance: float


class ForecastRunResponse(BaseModel):
    """Complete response returned after running forecasting engine."""
    id: uuid.UUID
    dataset_id: uuid.UUID
    user_id: uuid.UUID
    dataset_name: Optional[str] = None
    date_column: str
    target_column: str
    frequency: str
    frequency_name: str
    horizon: int
    confidence_level: float
    best_model_name: str
    total_data_points: int
    train_points: int
    validation_points: int
    model_comparisons: List[ForecastModelMetric]
    chart_data: List[ForecastDataPoint]
    feature_importances: List[ForecastFeatureImportance] = []
    explanation: str
    trend_direction: str
    projected_change_percent: float
    created_at: datetime


class ForecastListItem(BaseModel):
    """Summary item for the saved forecasts history list."""
    id: uuid.UUID
    dataset_id: uuid.UUID
    dataset_name: Optional[str] = None
    model_name: str
    date_column: Optional[str] = None
    target_column: Optional[str] = None
    frequency: Optional[str] = None
    horizon: Optional[int] = None
    rmse: Optional[float] = None
    r2: Optional[float] = None
    mae: Optional[float] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
