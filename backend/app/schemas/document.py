"""Pydantic schemas for Document Intelligence and Semantic RAG."""
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class DocumentBase(BaseModel):
    filename: str = Field(..., max_length=255)
    storage_path: str = Field(..., max_length=1024)
    file_type: str = Field(..., max_length=32)
    indexing_status: str = Field(default="pending", max_length=32)


class DocumentCreate(DocumentBase):
    id: Optional[uuid.UUID] = None


class DocumentResponse(DocumentBase):
    id: uuid.UUID
    user_id: uuid.UUID
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DocumentItemResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    filename: str
    file_type: str
    file_size_bytes: int = 0
    storage_path: str
    indexing_status: str
    chunk_count: int = 0
    page_count: Optional[int] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DocumentListResponse(BaseModel):
    total: int
    documents: List[DocumentItemResponse]


class DocumentCitation(BaseModel):
    document_id: str
    filename: str
    page: Optional[int] = 1
    chunk_index: int
    relevance_score: float
    excerpt: str


class DocumentQueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000, description="User question to answer using documents")
    document_ids: Optional[List[uuid.UUID]] = Field(
        default=None,
        description="Optional list of document IDs to filter by. If omitted, queries all user documents.",
    )
    top_k: int = Field(default=5, ge=1, le=20, description="Maximum number of relevant chunks to retrieve")


class DocumentQueryResponse(BaseModel):
    answer: str
    citations: List[DocumentCitation] = Field(default_factory=list)
    used_documents: List[str] = Field(default_factory=list)
    retrieved_chunk_count: int = 0
    insufficient_evidence: bool = False


class DocumentMetricsResponse(BaseModel):
    total_documents: int
    total_chunks: int
    embedding_model: str
    persist_directory: str
