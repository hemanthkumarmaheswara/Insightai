import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class DatasetBase(BaseModel):
    filename: str = Field(..., max_length=255)
    file_type: str = Field(..., max_length=32)
    file_size: int = Field(..., ge=0)
    row_count: Optional[int] = Field(None, ge=0)
    column_count: Optional[int] = Field(None, ge=0)
    status: str = Field(default="uploaded", max_length=32)


class DatasetCreate(DatasetBase):
    storage_path: str = Field(..., max_length=1024)


class DatasetUpdate(BaseModel):
    filename: Optional[str] = None
    row_count: Optional[int] = None
    column_count: Optional[int] = None
    status: Optional[str] = None


class DatasetResponse(DatasetBase):
    id: uuid.UUID
    user_id: uuid.UUID
    storage_path: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
