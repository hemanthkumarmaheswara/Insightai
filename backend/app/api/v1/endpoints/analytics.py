import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.core.exceptions import ResourceNotFoundException, ValidationException
    from app.core.logging import logger
    from app.core.security import get_current_user
    from app.db.session import get_db_session
    from app.models.analysis import AnalysisJob
    from app.models.dataset import Dataset
    from app.models.user import User
    from app.schemas.analysis import AnalysisJobCreate
    from app.schemas.analytics import (
        AnalysisHistoryResponse,
        AnalysisJobItem,
        ChartDataRequest,
        ChartDataResponse,
        ChartSuggestionsResponse,
        CorrelationResponse,
        DataCleaningRequest,
        DataCleaningResponse,
        DescriptiveStatisticsResponse,
        DatasetProfileResponse,
    )
    from app.schemas.dataset import DatasetCreate
    from app.schemas.storage import StorageFileItem
    from app.services.analytics import (
        calculate_correlations,
        calculate_descriptive_stats,
        detect_column_types,
        execute_data_cleaning,
        load_dataframe_from_bytes,
        profile_dataset,
    )
    from app.services.visualization import (
        compute_chart_data,
        generate_chart_suggestions,
    )
    from app.services.crud import analysis_crud, dataset_crud
    from app.services.storage import (
        BUCKET_USER_UPLOADS,
        generate_storage_path,
        sanitize_filename,
        storage_service,
    )
except ImportError:
    from backend.app.core.exceptions import ResourceNotFoundException, ValidationException
    from backend.app.core.logging import logger
    from backend.app.core.security import get_current_user
    from backend.app.db.session import get_db_session
    from backend.app.models.analysis import AnalysisJob
    from backend.app.models.dataset import Dataset
    from backend.app.models.user import User
    from backend.app.schemas.analysis import AnalysisJobCreate
    from backend.app.schemas.analytics import (
        AnalysisHistoryResponse,
        AnalysisJobItem,
        ChartDataRequest,
        ChartDataResponse,
        ChartSuggestionsResponse,
        CorrelationResponse,
        DataCleaningRequest,
        DataCleaningResponse,
        DescriptiveStatisticsResponse,
        DatasetProfileResponse,
    )
    from backend.app.schemas.dataset import DatasetCreate
    from backend.app.schemas.storage import StorageFileItem
    from backend.app.services.analytics import (
        calculate_correlations,
        calculate_descriptive_stats,
        detect_column_types,
        execute_data_cleaning,
        load_dataframe_from_bytes,
        profile_dataset,
    )
    from backend.app.services.visualization import (
        compute_chart_data,
        generate_chart_suggestions,
    )
    from backend.app.services.crud import analysis_crud, dataset_crud
    from backend.app.services.storage import (
        BUCKET_USER_UPLOADS,
        generate_storage_path,
        sanitize_filename,
        storage_service,
    )

router = APIRouter(prefix="/analytics", tags=["Data Analytics Engine"])


async def get_authorized_dataset(
    dataset_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession,
) -> Dataset:
    """Verifies that the requested dataset exists and belongs to the authenticated user."""
    dataset = await dataset_crud.get_by_id_for_user(db, id=dataset_id, user_id=user_id)
    if not dataset:
        raise ResourceNotFoundException(
            message="Dataset not found or you do not have permission to access it.",
            details={"dataset_id": str(dataset_id)},
        )
    return dataset


@router.post(
    "/profile/{dataset_id}",
    response_model=DatasetProfileResponse,
    summary="Automated Dataset Profiling & Quality Scoring",
    description="Calculates dimensions, data types, missing value ratios, duplicate detection, quality index (0-100), and cleaning recommendations.",
)
async def profile_dataset_endpoint(
    dataset_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> DatasetProfileResponse:
    # 1. Authorize ownership
    dataset = await get_authorized_dataset(dataset_id, current_user.id, db)

    # 2. Download raw file from private Supabase Storage
    file_bytes = await storage_service.download_file(
        bucket=BUCKET_USER_UPLOADS,
        object_path=dataset.storage_path,
    )

    # 3. Execute analytics engine profiling
    profile = profile_dataset(file_bytes, dataset.filename, dataset.id)

    # 4. Persist analysis job record in PostgreSQL
    job_summary = {
        "total_rows": profile.total_rows,
        "total_columns": profile.total_columns,
        "quality_score": profile.data_quality.overall_score,
        "grade": profile.data_quality.grade,
        "missing_percentage": profile.missing_summary.missing_percentage,
        "duplicate_rows": profile.duplicate_summary.duplicate_rows_count,
        "recommendations_count": len(profile.recommendations),
    }

    job_in = AnalysisJobCreate(
        dataset_id=dataset.id,
        analysis_type="profiling",
        result=job_summary,
        status="completed",
    )
    await analysis_crud.create_for_user(db, obj_in=job_in, user_id=current_user.id)

    return profile


@router.get(
    "/statistics/{dataset_id}",
    response_model=DescriptiveStatisticsResponse,
    summary="Comprehensive Descriptive Statistics & Anomaly Indicators",
    description="Computes mean, median, mode, min, max, std, variance, IQR outliers, and scipy Z-score anomaly points.",
)
async def get_descriptive_statistics(
    dataset_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> DescriptiveStatisticsResponse:
    dataset = await get_authorized_dataset(dataset_id, current_user.id, db)

    file_bytes = await storage_service.download_file(
        bucket=BUCKET_USER_UPLOADS,
        object_path=dataset.storage_path,
    )

    df = load_dataframe_from_bytes(file_bytes, dataset.filename)
    column_types, _ = detect_column_types(df)
    numeric_stats, categorical_stats, _ = calculate_descriptive_stats(df, column_types)

    numeric_cols = [c for c, t in column_types.items() if t == "numeric"]
    cat_cols = [c for c, t in column_types.items() if t in ("categorical", "boolean", "text")]

    return DescriptiveStatisticsResponse(
        success=True,
        dataset_id=dataset.id,
        filename=dataset.filename,
        numeric_columns=numeric_cols,
        categorical_columns=cat_cols,
        numeric_stats=numeric_stats,
        categorical_stats=categorical_stats,
    )


@router.get(
    "/correlation/{dataset_id}",
    response_model=CorrelationResponse,
    summary="Pearson & Spearman Correlation Matrices",
    description="Generates correlation matrices and top correlated feature pairs across numeric columns.",
)
async def get_correlation_matrix(
    dataset_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> CorrelationResponse:
    dataset = await get_authorized_dataset(dataset_id, current_user.id, db)

    file_bytes = await storage_service.download_file(
        bucket=BUCKET_USER_UPLOADS,
        object_path=dataset.storage_path,
    )

    df = load_dataframe_from_bytes(file_bytes, dataset.filename)
    column_types, _ = detect_column_types(df)
    return calculate_correlations(df, column_types, dataset.id, dataset.filename)


@router.post(
    "/clean/{dataset_id}",
    response_model=DataCleaningResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Configurable Data Cleaning Pipeline",
    description="Applies duplicate removal, missing value strategies, and type conversions. Leaves original dataset untouched and saves a cleaned version as a new dataset in Supabase Storage.",
)
async def clean_dataset_endpoint(
    dataset_id: uuid.UUID,
    request: DataCleaningRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> DataCleaningResponse:
    # 1. Authorize ownership
    original_dataset = await get_authorized_dataset(dataset_id, current_user.id, db)

    # 2. Download original file bytes (preserving original file intact)
    original_bytes = await storage_service.download_file(
        bucket=BUCKET_USER_UPLOADS,
        object_path=original_dataset.storage_path,
    )

    # 3. Execute deterministic cleaning operations
    cleaned_df, cleaned_bytes, changes = execute_data_cleaning(
        original_bytes,
        original_dataset.filename,
        request,
    )

    # 4. Generate new file metadata and storage path
    new_file_id = uuid.uuid4()
    cleaned_filename = f"cleaned_{original_dataset.filename}"
    safe_cleaned_name = sanitize_filename(cleaned_filename)

    cleaned_storage_path = generate_storage_path(
        firebase_uid=current_user.firebase_uid,
        category="dataset",
        file_id=new_file_id,
        filename=safe_cleaned_name,
    )

    # 5. Upload cleaned dataset bytes to Supabase Storage
    content_type = "text/csv" if safe_cleaned_name.endswith(".csv") else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    await storage_service.upload_file(
        bucket=BUCKET_USER_UPLOADS,
        object_path=cleaned_storage_path,
        file_bytes=cleaned_bytes,
        content_type=content_type,
    )

    # 6. Insert new record in PostgreSQL datasets table
    try:
        new_dataset_in = DatasetCreate(
            filename=safe_cleaned_name,
            storage_path=cleaned_storage_path,
            file_type=original_dataset.file_type,
            file_size=len(cleaned_bytes),
            row_count=changes.rows_after,
            column_count=changes.cols_after,
            status="ready",
        )
        created_cleaned_dataset = await dataset_crud.create_for_user(
            db, obj_in=new_dataset_in, user_id=current_user.id
        )

        # 7. Record cleaning job in analysis_jobs table
        job_summary = {
            "source_dataset_id": str(original_dataset.id),
            "source_filename": original_dataset.filename,
            "cleaned_dataset_id": str(created_cleaned_dataset.id),
            "cleaned_filename": created_cleaned_dataset.filename,
            "changes": changes.model_dump(),
        }
        job_in = AnalysisJobCreate(
            dataset_id=created_cleaned_dataset.id,
            analysis_type="data_cleaning",
            result=job_summary,
            status="completed",
        )
        await analysis_crud.create_for_user(db, obj_in=job_in, user_id=current_user.id)

        # 8. Create preview rows (first 20 rows)
        preview_cleaned = cleaned_df.head(20).copy()
        preview_cleaned = preview_cleaned.replace({float("nan"): None})
        preview_rows = preview_cleaned.to_dict(orient="records")

        file_item = StorageFileItem(
            id=created_cleaned_dataset.id,
            user_id=current_user.id,
            category="dataset",
            filename=created_cleaned_dataset.filename,
            storage_path=created_cleaned_dataset.storage_path,
            file_type=created_cleaned_dataset.file_type,
            file_size=created_cleaned_dataset.file_size,
            status=created_cleaned_dataset.status,
            row_count=created_cleaned_dataset.row_count,
            column_count=created_cleaned_dataset.column_count,
            created_at=created_cleaned_dataset.created_at,
        )

        return DataCleaningResponse(
            success=True,
            message="Cleaned dataset created and registered successfully in Supabase Storage.",
            original_dataset_id=original_dataset.id,
            cleaned_dataset=file_item,
            changes_summary=changes,
            preview_rows=preview_rows,
        )

    except Exception as exc:
        logger.error("Failed to persist cleaned dataset metadata: %s", exc)
        await storage_service.delete_file(bucket=BUCKET_USER_UPLOADS, object_path=cleaned_storage_path)
        raise ValidationException(
            message=f"Cleaned dataset could not be saved: {str(exc)}"
        )


@router.get(
    "/history/{dataset_id}",
    response_model=AnalysisHistoryResponse,
    summary="Analysis & Cleaning History for Dataset",
    description="Returns past profiling and cleaning jobs associated with the dataset.",
)
async def get_analysis_history(
    dataset_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> AnalysisHistoryResponse:
    dataset = await get_authorized_dataset(dataset_id, current_user.id, db)

    query = (
        select(AnalysisJob)
        .where(AnalysisJob.dataset_id == dataset.id, AnalysisJob.user_id == current_user.id)
        .order_by(AnalysisJob.created_at.desc())
    )
    result = await db.execute(query)
    jobs_records = list(result.scalars().all())

    job_items: List[AnalysisJobItem] = []
    for j in jobs_records:
        job_items.append(
            AnalysisJobItem(
                id=j.id,
                dataset_id=j.dataset_id,
                analysis_type=j.analysis_type,
                status=j.status,
                created_at=j.created_at,
                summary=j.result,
            )
        )

    return AnalysisHistoryResponse(
        success=True,
        dataset_id=dataset.id,
        total=len(job_items),
        jobs=job_items,
    )


@router.post(
    "/chart-data/{dataset_id}",
    response_model=ChartDataResponse,
    summary="Compute Interactive Chart Data",
    description="Calculates aggregated, filtered, binned, or formatted data for 9 chart types using actual dataset data.",
)
async def get_chart_data(
    dataset_id: uuid.UUID,
    request: ChartDataRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> ChartDataResponse:
    dataset = await get_authorized_dataset(dataset_id, current_user.id, db)

    try:
        file_bytes = await storage_service.download_file(
            bucket=BUCKET_USER_UPLOADS,
            object_path=dataset.storage_path,
        )
    except Exception as exc:
        logger.error("Failed to read dataset from storage: %s", exc)
        raise ResourceNotFoundException(
            message="Dataset file is temporarily inaccessible from storage.",
            details={"error": str(exc)},
        )

    try:
        df = load_dataframe_from_bytes(file_bytes, dataset.filename)
    except Exception as exc:
        raise ValidationException(
            message=f"Could not parse dataset into DataFrame: {str(exc)}"
        )

    return compute_chart_data(df, request)


@router.get(
    "/chart-suggestions/{dataset_id}",
    response_model=ChartSuggestionsResponse,
    summary="Smart Chart Suggestions",
    description="Detects column types and recommends high-value chart configurations for the dataset.",
)
async def get_chart_suggestions(
    dataset_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> ChartSuggestionsResponse:
    dataset = await get_authorized_dataset(dataset_id, current_user.id, db)

    try:
        file_bytes = await storage_service.download_file(
            bucket=BUCKET_USER_UPLOADS,
            object_path=dataset.storage_path,
        )
    except Exception as exc:
        logger.error("Failed to read dataset from storage: %s", exc)
        raise ResourceNotFoundException(
            message="Dataset file is temporarily inaccessible from storage.",
            details={"error": str(exc)},
        )

    try:
        df = load_dataframe_from_bytes(file_bytes, dataset.filename)
    except Exception as exc:
        raise ValidationException(
            message=f"Could not parse dataset into DataFrame: {str(exc)}"
        )

    col_types, _ = detect_column_types(df)
    suggestions = generate_chart_suggestions(df, col_types)

    return ChartSuggestionsResponse(
        success=True,
        dataset_id=dataset.id,
        filename=dataset.filename,
        suggestions=suggestions,
    )

