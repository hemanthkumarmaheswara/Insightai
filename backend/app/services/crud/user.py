import uuid
from typing import Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.core.logging import logger
    from app.models.user import User
    from app.schemas.user import UserCreate, UserUpdate
except ImportError:
    from backend.app.core.logging import logger
    from backend.app.models.user import User
    from backend.app.schemas.user import UserCreate, UserUpdate


class CRUDUser:
    """CRUD operations for users and Firebase synchronization."""

    async def get_by_id(self, db: AsyncSession, *, id: uuid.UUID) -> Optional[User]:
        query = select(User).where(User.id == id)
        result = await db.execute(query)
        return result.scalars().first()

    async def get_by_firebase_uid(self, db: AsyncSession, *, firebase_uid: str) -> Optional[User]:
        query = select(User).where(User.firebase_uid == firebase_uid)
        result = await db.execute(query)
        return result.scalars().first()

    async def get_by_email(self, db: AsyncSession, *, email: str) -> Optional[User]:
        query = select(User).where(User.email == email)
        result = await db.execute(query)
        return result.scalars().first()

    async def sync_firebase_user(
        self,
        db: AsyncSession,
        *,
        firebase_uid: str,
        email: str,
        display_name: Optional[str] = None,
        photo_url: Optional[str] = None,
    ) -> User:
        """
        Synchronizes verified Firebase identity into Supabase PostgreSQL.
        Creates a new user record if absent; updates profile fields if changed.
        """
        user = await self.get_by_firebase_uid(db, firebase_uid=firebase_uid)
        if not user:
            logger.info("Syncing new Firebase user: %s (%s)", email, firebase_uid)
            user = User(
                firebase_uid=firebase_uid,
                email=email,
                display_name=display_name,
                photo_url=photo_url,
            )
            db.add(user)
            await db.flush()
            await db.refresh(user)
        else:
            # Check for profile field updates
            updated = False
            if display_name and user.display_name != display_name:
                user.display_name = display_name
                updated = True
            if photo_url and user.photo_url != photo_url:
                user.photo_url = photo_url
                updated = True
            if email and user.email != email:
                user.email = email
                updated = True
            if updated:
                await db.flush()
                await db.refresh(user)

        return user

    async def update_profile(
        self, db: AsyncSession, *, user: User, obj_in: UserUpdate
    ) -> User:
        update_data = obj_in.model_dump(exclude_unset=True)
        for field, value in update_data.items():
            setattr(user, field, value)
        await db.flush()
        await db.refresh(user)
        return user


user_crud = CRUDUser()
