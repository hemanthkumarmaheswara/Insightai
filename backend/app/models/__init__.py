"""SQLAlchemy models package for Insight AI."""
try:
    from app.db.session import Base
    from app.models.user import User
    from app.models.dataset import Dataset
    from app.models.document import Document
    from app.models.analysis import AnalysisJob
    from app.models.chat import ChatSession, ChatMessage
    from app.models.forecast import Forecast
    from app.models.report import Report
except ImportError:
    from backend.app.db.session import Base
    from backend.app.models.user import User
    from backend.app.models.dataset import Dataset
    from backend.app.models.document import Document
    from backend.app.models.analysis import AnalysisJob
    from backend.app.models.chat import ChatSession, ChatMessage
    from backend.app.models.forecast import Forecast
    from backend.app.models.report import Report

__all__ = [
    "Base",
    "User",
    "Dataset",
    "Document",
    "AnalysisJob",
    "ChatSession",
    "ChatMessage",
    "Forecast",
    "Report",
]
