import uuid
from typing import List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

try:
    from app.models.analysis import AnalysisJob
    from app.models.chat import ChatMessage, ChatSession
    from app.models.dataset import Dataset
    from app.models.document import Document
    from app.models.forecast import Forecast
    from app.models.report import Report
    from app.schemas.analysis import AnalysisJobCreate
    from app.schemas.chat import ChatMessageCreate, ChatSessionCreate
    from app.schemas.dataset import DatasetCreate, DatasetUpdate
    from app.schemas.document import DocumentCreate
    from app.schemas.forecast import ForecastCreate
    from app.schemas.report import ReportCreate
    from app.services.crud.base import CRUDBase
except ImportError:
    from backend.app.models.analysis import AnalysisJob
    from backend.app.models.chat import ChatMessage, ChatSession
    from backend.app.models.dataset import Dataset
    from backend.app.models.document import Document
    from backend.app.models.forecast import Forecast
    from backend.app.models.report import Report
    from backend.app.schemas.analysis import AnalysisJobCreate
    from backend.app.schemas.chat import ChatMessageCreate, ChatSessionCreate
    from backend.app.schemas.dataset import DatasetCreate, DatasetUpdate
    from backend.app.schemas.document import DocumentCreate
    from backend.app.schemas.forecast import ForecastCreate
    from backend.app.schemas.report import ReportCreate
    from backend.app.services.crud.base import CRUDBase


class CRUDDataset(CRUDBase[Dataset, DatasetCreate, DatasetUpdate]):
    async def update_status(
        self, db: AsyncSession, *, id: uuid.UUID, user_id: uuid.UUID, status: str
    ) -> Optional[Dataset]:
        dataset = await self.get_by_id_for_user(db, id=id, user_id=user_id)
        if dataset:
            dataset.status = status
            await db.flush()
            await db.refresh(dataset)
        return dataset


class CRUDDocument(CRUDBase[Document, DocumentCreate, DocumentCreate]):
    async def update_indexing_status(
        self, db: AsyncSession, *, id: uuid.UUID, user_id: uuid.UUID, indexing_status: str
    ) -> Optional[Document]:
        doc = await self.get_by_id_for_user(db, id=id, user_id=user_id)
        if doc:
            doc.indexing_status = indexing_status
            await db.flush()
            await db.refresh(doc)
        return doc


class CRUDAnalysisJob(CRUDBase[AnalysisJob, AnalysisJobCreate, AnalysisJobCreate]):
    pass


class CRUDForecast(CRUDBase[Forecast, ForecastCreate, ForecastCreate]):
    pass


class CRUDReport(CRUDBase[Report, ReportCreate, ReportCreate]):
    pass


class CRUDChat:
    """CRUD service for AI Chat sessions and message history with ownership enforcement."""

    async def get_sessions_for_user(
        self, db: AsyncSession, *, user_id: uuid.UUID, skip: int = 0, limit: int = 50
    ) -> List[ChatSession]:
        query = (
            select(ChatSession)
            .where(ChatSession.user_id == user_id)  # Ownership enforcement
            .order_by(ChatSession.created_at.desc())
            .offset(skip)
            .limit(limit)
        )
        result = await db.execute(query)
        return list(result.scalars().all())

    async def get_session_by_id_for_user(
        self, db: AsyncSession, *, session_id: uuid.UUID, user_id: uuid.UUID
    ) -> Optional[ChatSession]:
        query = (
            select(ChatSession)
            .where(ChatSession.id == session_id, ChatSession.user_id == user_id)
            .options(selectinload(ChatSession.messages))
        )
        result = await db.execute(query)
        return result.scalars().first()

    async def create_session_for_user(
        self, db: AsyncSession, *, obj_in: ChatSessionCreate, user_id: uuid.UUID
    ) -> ChatSession:
        session = ChatSession(title=obj_in.title, user_id=user_id)
        db.add(session)
        await db.flush()
        await db.refresh(session)
        return session

    async def add_message_to_session(
        self,
        db: AsyncSession,
        *,
        session_id: uuid.UUID,
        user_id: uuid.UUID,
        obj_in: ChatMessageCreate,
    ) -> Optional[ChatMessage]:
        # Validate user owns the session first!
        session = await self.get_session_by_id_for_user(db, session_id=session_id, user_id=user_id)
        if not session:
            return None

        msg = ChatMessage(session_id=session_id, role=obj_in.role, content=obj_in.content)
        db.add(msg)
        await db.flush()
        await db.refresh(msg)
        return msg

    async def delete_session_for_user(
        self, db: AsyncSession, *, session_id: uuid.UUID, user_id: uuid.UUID
    ) -> bool:
        session = await self.get_session_by_id_for_user(db, session_id=session_id, user_id=user_id)
        if not session:
            return False
        await db.delete(session)
        await db.flush()
        return True


dataset_crud = CRUDDataset(Dataset)
document_crud = CRUDDocument(Document)
analysis_crud = CRUDAnalysisJob(AnalysisJob)
forecast_crud = CRUDForecast(Forecast)
report_crud = CRUDReport(Report)
chat_crud = CRUDChat()
