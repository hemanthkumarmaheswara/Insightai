"""Reusable CRUD services package."""
from app.services.crud.user import user_crud
from app.services.crud.entities import (
    dataset_crud,
    document_crud,
    analysis_crud,
    forecast_crud,
    report_crud,
    chat_crud,
)

__all__ = [
    "user_crud",
    "dataset_crud",
    "document_crud",
    "analysis_crud",
    "forecast_crud",
    "report_crud",
    "chat_crud",
]
