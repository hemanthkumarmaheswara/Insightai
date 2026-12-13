import uuid
from typing import List
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.core.exceptions import ResourceNotFoundException
    from app.core.security import get_current_user
    from app.db.session import get_db_session
    from app.models.user import User
    from app.schemas.dataset import DatasetCreate, DatasetResponse, DatasetUpdate
    from app.services.crud.entities import dataset_crud
except ImportError:
    from backend.app.core.exceptions import ResourceNotFoundException
    from backend.app.core.security import get_current_user
    from backend.app.db.session import get_db_session
    from backend.app.models.user import User
    from backend.app.schemas.dataset import DatasetCreate, DatasetResponse, DatasetUpdate
    from backend.app.services.crud.entities import dataset_crud

router = APIRouter(prefix="/datasets", tags=["Datasets"])


@router.get(
    "",
    response_model=List[DatasetResponse],
    summary="List User Datasets",
    description="Returns datasets belonging strictly to the authenticated user.",
)
async def list_datasets(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
):
    return await dataset_crud.get_multi_for_user(
        db, user_id=current_user.id, skip=skip, limit=limit
    )


@router.post(
    "",
    response_model=DatasetResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Dataset Record",
    description="Creates a dataset record tied to the authenticated user.",
)
async def create_dataset(
    obj_in: DatasetCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
):
    return await dataset_crud.create_for_user(
        db, obj_in=obj_in, user_id=current_user.id
    )


@router.get(
    "/{dataset_id}",
    response_model=DatasetResponse,
    summary="Get Dataset By ID",
    description="Fetches a dataset record ensuring strict user ownership.",
)
async def get_dataset(
    dataset_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
):
    dataset = await dataset_crud.get_by_id_for_user(
        db, id=dataset_id, user_id=current_user.id
    )
    if not dataset:
        raise ResourceNotFoundException("Dataset not found or access denied")
    return dataset


@router.delete(
    "/{dataset_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Dataset",
    description="Deletes a dataset record if owned by the authenticated user.",
)
async def delete_dataset(
    dataset_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
):
    deleted = await dataset_crud.delete_for_user(
        db, id=dataset_id, user_id=current_user.id
    )
    if not deleted:
        raise ResourceNotFoundException("Dataset not found or access denied")
    return None
