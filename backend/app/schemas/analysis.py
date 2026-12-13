import uuid
from datetime import datetime
from typing import Any, Dict, Optional
from pydantic import BaseModel, ConfigDict, Field


class AnalysisJobCreate(BaseModel):
    dataset_id: uuid.UUID
    analysis_type: str = Field(..., max_length=64)
    result: Optional[Dict[str, Any]] = None
    status: str = Field(default="queued", max_length=32)


class AnalysisJobResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    dataset_id: uuid.UUID
    analysis_type: str
    result: Optional[Dict[str, Any]] = None
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
