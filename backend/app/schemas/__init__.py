"""Pydantic schemas package."""
from app.schemas.health import HealthResponse
from app.schemas.user import UserCreate, UserResponse, UserUpdate
from app.schemas.dataset import DatasetCreate, DatasetResponse, DatasetUpdate
from app.schemas.document import DocumentCreate, DocumentResponse
from app.schemas.analysis import AnalysisJobCreate, AnalysisJobResponse
from app.schemas.chat import (
    ChatMessageCreate,
    ChatMessageResponse,
    ChatSessionCreate,
    ChatSessionResponse,
    ChatPromptRequest,
    ChatPromptResponse,
    GeminiModelInfo,
)
from app.schemas.forecast import (
    ForecastCreate,
    ForecastResponse,
    ForecastRunRequest,
    ForecastRunResponse,
    ForecastModelMetric,
    ForecastDataPoint,
    ForecastListItem,
)
from app.schemas.report import (
    ReportCreate,
    ReportResponse,
    ReportGenerateRequest,
    ReportListItem,
)

__all__ = [
    "HealthResponse",
    "UserCreate",
    "UserUpdate",
    "UserResponse",
    "DatasetCreate",
    "DatasetUpdate",
    "DatasetResponse",
    "DocumentCreate",
    "DocumentResponse",
    "AnalysisJobCreate",
    "AnalysisJobResponse",
    "ChatSessionCreate",
    "ChatSessionResponse",
    "ChatMessageCreate",
    "ChatMessageResponse",
    "ChatPromptRequest",
    "ChatPromptResponse",
    "GeminiModelInfo",
    "ForecastCreate",
    "ForecastResponse",
    "ForecastRunRequest",
    "ForecastRunResponse",
    "ForecastModelMetric",
    "ForecastDataPoint",
    "ForecastListItem",
    "ReportCreate",
    "ReportResponse",
    "ReportGenerateRequest",
    "ReportListItem",
]
