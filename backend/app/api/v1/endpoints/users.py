from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.core.security import get_current_user
    from app.db.session import get_db_session
    from app.models.user import User
    from app.schemas.user import UserResponse, UserUpdate
    from app.services.crud.user import user_crud
except ImportError:
    from backend.app.core.security import get_current_user
    from backend.app.db.session import get_db_session
    from backend.app.models.user import User
    from backend.app.schemas.user import UserResponse, UserUpdate
    from backend.app.services.crud.user import user_crud

router = APIRouter(prefix="/users", tags=["Users"])


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get Current User Profile",
    description="Returns the database profile of the authenticated Firebase user, auto-synced into PostgreSQL.",
)
async def get_my_profile(
    current_user: User = Depends(get_current_user),
) -> User:
    return current_user


@router.patch(
    "/me",
    response_model=UserResponse,
    summary="Update Current User Profile",
    description="Updates display name or photo URL for the authenticated user.",
)
async def update_my_profile(
    obj_in: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> User:
    updated_user = await user_crud.update_profile(db, user=current_user, obj_in=obj_in)
    return updated_user
