from fastapi import APIRouter, Depends

try:
    from app.api.v1.endpoints import (
        analytics,
        chat,
        datasets,
        documents,
        forecasts,
        health,
        reports,
        storage,
        users,
    )
    from app.core.security import get_current_user
    from app.models.user import User
    from app.schemas.user import UserResponse
except ImportError:
    from backend.app.api.v1.endpoints import (
        analytics,
        chat,
        datasets,
        documents,
        forecasts,
        health,
        reports,
        storage,
        users,
    )
    from backend.app.core.security import get_current_user
    from backend.app.models.user import User
    from backend.app.schemas.user import UserResponse

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(users.router)
api_v1_router.include_router(datasets.router)
api_v1_router.include_router(documents.router)
api_v1_router.include_router(storage.router)
api_v1_router.include_router(analytics.router)
api_v1_router.include_router(forecasts.router)
api_v1_router.include_router(reports.router)
api_v1_router.include_router(chat.router)


@api_v1_router.get(
    "/me",
    response_model=UserResponse,
    summary="Get Authenticated User (Protected Test Endpoint)",
    description="Verifies Firebase ID token, extracts verified UID, syncs to PostgreSQL, and returns profile.",
    tags=["Authentication"],
)
async def get_me(current_user: User = Depends(get_current_user)) -> User:
    return current_user

