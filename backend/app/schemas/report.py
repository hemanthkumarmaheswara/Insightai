import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class ReportCreate(BaseModel):
    """Database insertion schema for Report."""
    filename: str = Field(..., max_length=255)
    storage_path: str = Field(..., max_length=1024)
    status: str = Field(default="generating", max_length=32)


class ReportGenerateRequest(BaseModel):
    """API request payload to generate an automated PDF analytical report."""
    dataset_id: uuid.UUID
    title: Optional[str] = Field(default=None, max_length=255)
    subtitle: Optional[str] = Field(default=None, max_length=255)
    target_column: Optional[str] = Field(default=None, description="Optional primary numerical column to emphasize")
    date_column: Optional[str] = Field(default=None, description="Optional temporal date column for time-series trend analysis")
    forecast_id: Optional[uuid.UUID] = Field(default=None, description="Optional existing forecast run to include")
    include_forecast: bool = Field(default=True, description="Whether to include forecasting section if date/target available")
    forecast_horizon: int = Field(default=14, ge=1, le=90, description="Forecast horizon if forecasting is executed")
    executive_notes: Optional[str] = Field(default=None, max_length=1000, description="Optional contextual user notes")


class ReportResponse(BaseModel):
    """Response returned representing a generated report."""
    id: uuid.UUID
    user_id: uuid.UUID
    filename: str
    storage_path: str
    status: str
    created_at: datetime
    file_size_bytes: Optional[int] = None
    download_url: Optional[str] = None
    dataset_name: Optional[str] = None
    total_pages: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


class ReportListItem(BaseModel):
    """Summary item for reporting dashboard history."""
    id: uuid.UUID
    user_id: uuid.UUID
    filename: str
    storage_path: str
    status: str
    created_at: datetime
    download_url: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)
