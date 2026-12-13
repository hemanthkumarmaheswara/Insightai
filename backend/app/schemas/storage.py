import uuid
from datetime import datetime
from typing import Optional, List, Dict, Any, Union
from pydantic import BaseModel, Field


class StorageFileItem(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    category: str  # 'dataset', 'document', 'report'
    filename: str
    storage_path: str
    file_type: str
    file_size: int
    status: str
    row_count: Optional[int] = None
    column_count: Optional[int] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class DatasetPreview(BaseModel):
    category: str = "dataset"
    filename: str
    file_type: str
    total_rows: int
    total_columns: int
    column_names: List[str]
    data_types: Dict[str, str]
    preview_rows: List[Dict[str, Any]]


class DocumentPreview(BaseModel):
    category: str = "document"
    filename: str
    file_type: str
    extracted_text: str
    page_count: Optional[int] = None
    character_count: int
    word_count: int
    needs_ocr: bool = False
    ocr_message: Optional[str] = None
    processing_status: str


class FilePreviewResponse(BaseModel):
    success: bool = True
    file_id: uuid.UUID
    category: str
    preview: Union[DatasetPreview, DocumentPreview, Dict[str, Any]]


class FileUploadResponse(BaseModel):
    success: bool = True
    message: str = "File uploaded and registered successfully."
    file: StorageFileItem
    preview: Optional[Union[DatasetPreview, DocumentPreview, Dict[str, Any]]] = None


class SignedUrlResponse(BaseModel):
    signed_url: str
    expires_in: int
    filename: str
    storage_path: str
    bucket: str


class FileListResponse(BaseModel):
    total: int
    files: List[StorageFileItem]


class FileDeleteResponse(BaseModel):
    success: bool = True
    message: str = "File deleted from storage and metadata removed."
    file_id: uuid.UUID
