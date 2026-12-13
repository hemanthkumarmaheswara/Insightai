import asyncio
import io
import uuid
from typing import List, Optional

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.core.config import settings
    from app.core.exceptions import ValidationException
    from app.core.logging import logger
    from app.core.security import get_current_user
    from app.db.session import get_db_session as get_db
    from app.models.user import User
    from app.schemas.forecast import (
        ForecastCreate,
        ForecastListItem,
        ForecastResponse,
        ForecastRunRequest,
        ForecastRunResponse,
    )
    from app.services.analytics import load_dataframe_from_bytes
    from app.services.crud.entities import dataset_crud, forecast_crud
    from app.services.forecasting import forecasting_service
    from app.services.storage import BUCKET_USER_UPLOADS, storage_service
except ImportError:
    from backend.app.core.config import settings
    from backend.app.core.exceptions import ValidationException
    from backend.app.core.logging import logger
    from backend.app.core.security import get_current_user
    from backend.app.db.session import get_db_session as get_db
    from backend.app.models.user import User
    from backend.app.schemas.forecast import (
        ForecastCreate,
        ForecastListItem,
        ForecastResponse,
        ForecastRunRequest,
        ForecastRunResponse,
    )
    from backend.app.services.analytics import load_dataframe_from_bytes
    from backend.app.services.crud.entities import dataset_crud, forecast_crud
    from backend.app.services.forecasting import forecasting_service
    from backend.app.services.storage import BUCKET_USER_UPLOADS, storage_service

router = APIRouter(prefix="/forecasts", tags=["Forecasting"])


@router.post(
    "/run",
    response_model=ForecastRunResponse,
    status_code=status.HTTP_200_OK,
    summary="Execute Predictive Time-Series Forecasting",
    description="Trains multi-model forecasting algorithms with chronological validation and saves results in Supabase.",
)
async def run_forecasting(
    request: ForecastRunRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ForecastRunResponse:
    # 1. Enforce dataset ownership
    dataset = await dataset_crud.get_by_id_for_user(db, id=request.dataset_id, user_id=current_user.id)
    if not dataset:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Dataset '{request.dataset_id}' not found or access denied.",
        )

    # 2. Download raw file bytes
    file_bytes = await storage_service.download_file(
        bucket=BUCKET_USER_UPLOADS,
        object_path=dataset.storage_path,
    )
    df = load_dataframe_from_bytes(file_bytes, dataset.filename)

    # 3. Execute multi-model time-series forecasting (in threadpool to prevent blocking async loop)
    response = await asyncio.to_thread(
        forecasting_service.execute_forecasting,
        df=df,
        request=request,
        dataset_name=dataset.filename,
        user_id=uuid.UUID(str(current_user.id)),
    )

    # 4. Persist in Supabase PostgreSQL forecasts table
    try:
        metrics_dict = {
            "dataset_name": dataset.filename,
            "date_column": request.date_column,
            "target_column": request.target_column,
            "frequency": response.frequency,
            "frequency_name": response.frequency_name,
            "horizon": response.horizon,
            "confidence_level": response.confidence_level,
            "trend_direction": response.trend_direction,
            "projected_change_percent": response.projected_change_percent,
            "explanation": response.explanation,
            "models": [m.model_dump() for m in response.model_comparisons],
            "feature_importances": [f.model_dump() for f in response.feature_importances],
        }

        predictions_dict = {
            "series": [pt.model_dump() for pt in response.chart_data],
        }

        saved_record = await forecast_crud.create_for_user(
            db,
            obj_in=ForecastCreate(
                dataset_id=dataset.id,
                model_name=response.best_model_name,
                metrics=metrics_dict,
                predictions=predictions_dict,
            ),
            user_id=current_user.id,
        )
        response.id = saved_record.id
    except Exception as exc:
        logger.error("Failed to persist forecast in database: %s", exc)

    return response


@router.get(
    "",
    response_model=List[ForecastListItem],
    summary="List Saved Forecasts",
    description="Returns list of previously saved predictive models and forecasts for the authenticated user.",
)
async def list_forecasts(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[ForecastListItem]:
    records = await forecast_crud.get_multi_for_user(db, user_id=current_user.id, skip=skip, limit=limit)
    items = []
    for r in records:
        m = r.metrics or {}
        items.append(
            ForecastListItem(
                id=r.id,
                dataset_id=r.dataset_id,
                dataset_name=m.get("dataset_name"),
                model_name=r.model_name,
                date_column=m.get("date_column"),
                target_column=m.get("target_column"),
                frequency=m.get("frequency_name"),
                horizon=m.get("horizon"),
                rmse=m.get("models", [{}])[0].get("rmse") if m.get("models") else None,
                r2=m.get("models", [{}])[0].get("r2") if m.get("models") else None,
                mae=m.get("models", [{}])[0].get("mae") if m.get("models") else None,
                created_at=r.created_at,
            )
        )
    return items


@router.get(
    "/{id}",
    response_model=ForecastResponse,
    summary="Get Forecast Details",
    description="Fetches full forecast metrics, validation results, and prediction series.",
)
async def get_forecast(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ForecastResponse:
    record = await forecast_crud.get_by_id_for_user(db, id=id, user_id=current_user.id)
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Forecast not found.")
    return ForecastResponse.model_validate(record)


@router.delete(
    "/{id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Saved Forecast",
    description="Deletes a saved forecast record owned by the authenticated user.",
)
async def delete_forecast(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    deleted = await forecast_crud.delete_for_user(db, id=id, user_id=current_user.id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Forecast not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{id}/export",
    summary="Export Forecast Predictions CSV",
    description="Downloads the historical, validation, and projected forecast data as a CSV table.",
)
async def export_forecast_csv(
    id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    record = await forecast_crud.get_by_id_for_user(db, id=id, user_id=current_user.id)
    if not record or not record.predictions:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Forecast predictions not found.")

    series = record.predictions.get("series", [])
    if not series:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No prediction series points.")

    export_df = pd.DataFrame(series)
    csv_buf = io.StringIO()
    export_df.to_csv(csv_buf, index=False)
    csv_buf.seek(0)

    filename = f"forecast_export_{record.id.hex[:8]}.csv"
    return StreamingResponse(
        io.BytesIO(csv_buf.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )
