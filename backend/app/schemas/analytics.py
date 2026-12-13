import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field
from app.schemas.storage import StorageFileItem


class ColumnMissingDetail(BaseModel):
    column: str
    missing_count: int
    missing_percentage: float


class MissingSummary(BaseModel):
    total_missing_cells: int
    total_cells: int
    missing_percentage: float
    rows_with_any_missing: int
    columns_with_missing: List[ColumnMissingDetail]


class DuplicateSummary(BaseModel):
    duplicate_rows_count: int
    duplicate_percentage: float


class DataQualityScore(BaseModel):
    overall_score: float = Field(..., ge=0, le=100, description="Composite score between 0 and 100")
    grade: str = Field(..., description="Letter grade: A, B, C, D, or F")
    completeness_score: float = Field(..., ge=0, le=100)
    uniqueness_score: float = Field(..., ge=0, le=100)
    validity_score: float = Field(..., ge=0, le=100)
    consistency_score: float = Field(..., ge=0, le=100)
    methodology: str = Field(
        ...,
        description="Detailed mathematical formulation and penalty weights used to compute data quality.",
    )


class CleaningRecommendation(BaseModel):
    id: str
    type: str  # 'missing_values', 'duplicates', 'outliers', 'constant_column', 'type_mismatch'
    severity: str  # 'high', 'medium', 'low', 'info'
    column: Optional[str] = None
    title: str
    message: str
    suggested_action: str


class DatasetProfileResponse(BaseModel):
    success: bool = True
    dataset_id: uuid.UUID
    filename: str
    total_rows: int
    total_columns: int
    file_size_bytes: int
    column_names: List[str]
    column_types: Dict[str, str]  # 'numeric', 'categorical', 'datetime', 'boolean', 'text'
    raw_dtypes: Dict[str, str]  # 'int64', 'float64', 'object', etc.
    missing_summary: MissingSummary
    duplicate_summary: DuplicateSummary
    data_quality: DataQualityScore
    recommendations: List[CleaningRecommendation]
    preview_rows: List[Dict[str, Any]]
    profiled_at: datetime


class NumericColumnStats(BaseModel):
    column: str
    count: int
    missing_count: int
    mean: Optional[float] = None
    median: Optional[float] = None
    mode: Optional[float] = None
    min: Optional[float] = None
    max: Optional[float] = None
    std: Optional[float] = None
    variance: Optional[float] = None
    skewness: Optional[float] = None
    kurtosis: Optional[float] = None
    q1: Optional[float] = None
    q3: Optional[float] = None
    iqr: Optional[float] = None
    iqr_lower_bound: Optional[float] = None
    iqr_upper_bound: Optional[float] = None
    iqr_outliers_count: int = 0
    iqr_outliers_percentage: float = 0.0
    z_score_anomalies_count: int = 0
    z_score_anomalies_percentage: float = 0.0


class CategoryFrequency(BaseModel):
    value: str
    count: int
    percentage: float


class CategoricalColumnStats(BaseModel):
    column: str
    total_count: int
    missing_count: int
    unique_count: int
    cardinality_ratio: float
    mode: Optional[str] = None
    top_frequencies: List[CategoryFrequency]


class DescriptiveStatisticsResponse(BaseModel):
    success: bool = True
    dataset_id: uuid.UUID
    filename: str
    numeric_columns: List[str]
    categorical_columns: List[str]
    numeric_stats: Dict[str, NumericColumnStats]
    categorical_stats: Dict[str, CategoricalColumnStats]


class CorrelationPair(BaseModel):
    column_x: str
    column_y: str
    pearson: float
    spearman: float
    relationship: str  # 'strong_positive', 'moderate_positive', 'weak', 'strong_negative', etc.


class CorrelationResponse(BaseModel):
    success: bool = True
    dataset_id: uuid.UUID
    filename: str
    columns: List[str]
    pearson_matrix: Dict[str, Dict[str, Optional[float]]]
    spearman_matrix: Dict[str, Dict[str, Optional[float]]]
    top_correlations: List[CorrelationPair]


class DataCleaningRequest(BaseModel):
    # Duplicates handling
    drop_duplicates: bool = False
    drop_duplicate_keep: str = Field("first", description="'first', 'last'")

    # Missing values handling
    global_missing_strategy: Optional[str] = Field(
        None,
        description="'drop_rows', 'drop_columns', 'impute_mean', 'impute_median', 'impute_mode', or None",
    )
    drop_columns_threshold_pct: float = Field(
        50.0,
        ge=0,
        le=100,
        description="Drop columns with missing values percentage exceeding this threshold when drop_columns is active",
    )
    column_missing_strategies: Optional[Dict[str, str]] = Field(
        None,
        description="Column-specific strategies: {column_name: 'impute_median' | 'impute_mean' | 'impute_mode' | 'impute_zero' | 'impute_unknown' | 'drop_column'}",
    )

    # Outlier handling (IQR clipping or removal)
    outlier_handling: Optional[Dict[str, str]] = Field(
        None,
        description="{column_name: 'clip' | 'drop'}",
    )

    # Type conversions
    type_conversions: Optional[Dict[str, str]] = Field(
        None,
        description="{column_name: 'numeric' | 'integer' | 'string' | 'datetime' | 'boolean'}",
    )


class CleaningChangesSummary(BaseModel):
    rows_before: int
    rows_after: int
    rows_removed: int
    cols_before: int
    cols_after: int
    cols_removed: int
    missing_before: int
    missing_after: int
    missing_resolved: int
    duplicates_before: int
    duplicates_after: int
    duplicates_removed: int
    quality_score_before: float
    quality_score_after: float
    transformations_applied: List[str]


class DataCleaningResponse(BaseModel):
    success: bool = True
    message: str
    original_dataset_id: uuid.UUID
    cleaned_dataset: StorageFileItem
    changes_summary: CleaningChangesSummary
    preview_rows: List[Dict[str, Any]]


class AnalysisJobItem(BaseModel):
    id: uuid.UUID
    dataset_id: uuid.UUID
    analysis_type: str
    status: str
    created_at: datetime
    summary: Optional[Dict[str, Any]] = None


class AnalysisHistoryResponse(BaseModel):
    success: bool = True
    dataset_id: uuid.UUID
    total: int
    jobs: List[AnalysisJobItem]


# ==========================================
# Interactive Data Visualization Schemas
# ==========================================

class ChartFilter(BaseModel):
    column: str
    operator: str = Field(..., description="'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'in'")
    value: Any


class ChartDataRequest(BaseModel):
    chart_type: str = Field(
        ...,
        description="'bar', 'line', 'pie', 'scatter', 'histogram', 'box', 'heatmap', 'timeseries', 'distribution'",
    )
    x_column: Optional[str] = None
    y_column: Optional[str] = None
    group_by_column: Optional[str] = None
    aggregation: str = Field(
        "none",
        description="'none', 'sum', 'mean', 'median', 'count', 'min', 'max'",
    )
    filters: Optional[List[ChartFilter]] = []
    sort_by: Optional[str] = None
    sort_order: Optional[str] = "asc"
    max_points: Optional[int] = 500
    bins: Optional[int] = 10
    top_n: Optional[int] = 15


class ChartDataResponse(BaseModel):
    success: bool = True
    chart_type: str
    title: str
    x_column: Optional[str] = None
    y_column: Optional[str] = None
    x_label: Optional[str] = None
    y_label: Optional[str] = None
    data: List[Dict[str, Any]]
    series_keys: List[str] = []
    metadata: Dict[str, Any] = {}
    plotly_spec: Optional[Dict[str, Any]] = None
    warnings: List[str] = []


class ChartSuggestion(BaseModel):
    chart_type: str
    title: str
    description: str
    x_column: Optional[str] = None
    y_column: Optional[str] = None
    aggregation: Optional[str] = "none"
    badge: str = "Recommended"


class ChartSuggestionsResponse(BaseModel):
    success: bool = True
    dataset_id: uuid.UUID
    filename: str
    suggestions: List[ChartSuggestion]

