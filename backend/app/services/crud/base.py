import uuid
from typing import Any, Dict, Generic, List, Optional, Type, TypeVar, Union
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.db.session import Base
except ImportError:
    from backend.app.db.session import Base

ModelType = TypeVar("ModelType", bound=Base)
CreateSchemaType = TypeVar("CreateSchemaType", bound=BaseModel)
UpdateSchemaType = TypeVar("UpdateSchemaType", bound=BaseModel)


class CRUDBase(Generic[ModelType, CreateSchemaType, UpdateSchemaType]):
    """Generic CRUD service enforcing user ownership on every query."""

    def __init__(self, model: Type[ModelType]):
        self.model = model

    async def get_by_id_for_user(
        self, db: AsyncSession, *, id: uuid.UUID, user_id: uuid.UUID
    ) -> Optional[ModelType]:
        """Fetch a single record ensuring it belongs strictly to user_id."""
        query = select(self.model).where(
            self.model.id == id,
            self.model.user_id == user_id,  # Ownership check
        )
        result = await db.execute(query)
        return result.scalars().first()

    async def get_multi_for_user(
        self, db: AsyncSession, *, user_id: uuid.UUID, skip: int = 0, limit: int = 100
    ) -> List[ModelType]:
        """Fetch records with pagination strictly filtered by user_id."""
        query = (
            select(self.model)
            .where(self.model.user_id == user_id)  # Ownership check
            .order_by(self.model.created_at.desc())
            .offset(skip)
            .limit(limit)
        )
        result = await db.execute(query)
        return list(result.scalars().all())

    async def create_for_user(
        self, db: AsyncSession, *, obj_in: Union[CreateSchemaType, Dict[str, Any]], user_id: uuid.UUID
    ) -> ModelType:
        """Create a new record bound to the authenticated user."""
        obj_in_data = obj_in.model_dump() if isinstance(obj_in, BaseModel) else dict(obj_in)
        obj_in_data["user_id"] = user_id  # Enforce ownership binding
        db_obj = self.model(**obj_in_data)
        db.add(db_obj)
        await db.flush()
        await db.refresh(db_obj)
        return db_obj

    async def delete_for_user(
        self, db: AsyncSession, *, id: uuid.UUID, user_id: uuid.UUID
    ) -> Optional[ModelType]:
        """Delete a record only if owned by user_id."""
        db_obj = await self.get_by_id_for_user(db, id=id, user_id=user_id)
        if db_obj:
            await db.delete(db_obj)
            await db.flush()
        return db_obj
