import asyncio
from datetime import timezone
import io
import csv
import uuid
import mimetypes
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, File, Form, UploadFile, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.core.config import settings
    from app.core.exceptions import (
        ResourceNotFoundException,
        ValidationException,
        ForbiddenException,
        StorageException,
    )
    from app.core.logging import logger
    from app.core.security import get_current_user
    from app.db.session import get_db_session
    from app.models.user import User
    from app.schemas.dataset import DatasetCreate
    from app.schemas.document import DocumentCreate
    from app.schemas.report import ReportCreate
    from app.schemas.storage import (
        FileUploadResponse,
        SignedUrlResponse,
        FileListResponse,
        FileDeleteResponse,
        FilePreviewResponse,
        StorageFileItem,
    )
    from app.services.crud import dataset_crud, document_crud, report_crud
    from app.services.rag import rag_service
    from app.services.parser import (
        parse_and_preview_file,
        parse_structured_dataset,
        parse_unstructured_document,
    )
    from app.services.storage import (
        storage_service,
        sanitize_filename,
        generate_storage_path,
        BUCKET_USER_UPLOADS,
        BUCKET_GENERATED_REPORTS,
        ALLOWED_CATEGORIES,
    )
except ImportError:
    from backend.app.core.config import settings
    from backend.app.core.exceptions import (
        ResourceNotFoundException,
        ValidationException,
        ForbiddenException,
        StorageException,
    )
    from backend.app.core.logging import logger
    from backend.app.core.security import get_current_user
    from backend.app.db.session import get_db_session
    from backend.app.models.user import User
    from backend.app.schemas.dataset import DatasetCreate
    from backend.app.schemas.document import DocumentCreate
    from backend.app.schemas.report import ReportCreate
    from backend.app.schemas.storage import (
        FileUploadResponse,
        SignedUrlResponse,
        FileListResponse,
        FileDeleteResponse,
        FilePreviewResponse,
        StorageFileItem,
    )
    from backend.app.services.crud import dataset_crud, document_crud, report_crud
    from backend.app.services.rag import rag_service
    from backend.app.services.parser import (
        parse_and_preview_file,
        parse_structured_dataset,
        parse_unstructured_document,
    )
    from backend.app.services.storage import (
        storage_service,
        sanitize_filename,
        generate_storage_path,
        BUCKET_USER_UPLOADS,
        BUCKET_GENERATED_REPORTS,
        ALLOWED_CATEGORIES,
    )

router = APIRouter(prefix="/storage", tags=["Storage & Files"])

SUPPORTED_EXTENSIONS = {"csv", "xlsx", "xls", "pdf", "docx", "txt", "html"}


@router.post(
    "/upload",
    response_model=FileUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Secure File Upload to Supabase Storage",
    description="Validates type/size, extracts preview, uploads to Supabase Storage, and saves metadata in PostgreSQL.",
)
async def upload_file(
    file: UploadFile = File(..., description="Multipart file payload"),
    category: Optional[str] = Form(None, description="Category: 'dataset', 'document', or 'report'"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> FileUploadResponse:
    # 1. Validate & sanitize filename
    raw_filename = file.filename or "uploaded_file"
    safe_name = sanitize_filename(raw_filename)
    ext = safe_name.rsplit(".", 1)[-1].lower() if "." in safe_name else ""

    if ext not in SUPPORTED_EXTENSIONS:
        raise ValidationException(
            message=f"Unsupported file type: '.{ext}'. Supported types are: CSV, XLSX, PDF, DOCX, and TXT.",
            details={"filename": safe_name, "supported_types": ["csv", "xlsx", "pdf", "docx", "txt"]},
        )

    # 2. Determine category and target bucket
    inferred_category = category.lower() if category and category.lower() in ALLOWED_CATEGORIES else None
    if not inferred_category:
        if ext in ("csv", "xlsx", "xls"):
            inferred_category = "dataset"
        elif ext in ("html",):
            inferred_category = "report"
        else:
            inferred_category = "document"

    target_bucket = BUCKET_GENERATED_REPORTS if inferred_category == "report" else BUCKET_USER_UPLOADS

    # 3. Read content with 20 MB size limit enforcement
    content = await file.read()
    file_size = len(content)
    if file_size == 0:
        raise ValidationException("The uploaded file is empty (0 bytes).", details={"filename": safe_name})

    if file_size > settings.STORAGE_MAX_FILE_SIZE_BYTES:
        max_mb = settings.STORAGE_MAX_FILE_SIZE_BYTES / (1024 * 1024)
        raise ValidationException(
            message=f"File exceeds maximum allowed size of {max_mb:.0f} MB.",
            details={"file_size": file_size, "limit": settings.STORAGE_MAX_FILE_SIZE_BYTES},
        )

    # 4. Content validation and parsing preview extraction (fail early before storage upload)
    preview_data_dict: Optional[Dict[str, Any]] = None
    row_cnt: Optional[int] = None
    col_cnt: Optional[int] = None
    doc_indexing_status: str = "indexed"

    if inferred_category == "dataset":
        dataset_parsed = await asyncio.to_thread(parse_structured_dataset, content, safe_name, ext)
        row_cnt = dataset_parsed.total_rows
        col_cnt = dataset_parsed.total_columns
        preview_data_dict = dataset_parsed.to_dict()
    elif inferred_category == "document":
        doc_parsed = await asyncio.to_thread(parse_unstructured_document, content, safe_name, ext)
        doc_indexing_status = doc_parsed.processing_status
        preview_data_dict = doc_parsed.to_dict()
    elif inferred_category == "report":
        preview_data_dict = {"category": "report", "filename": safe_name, "file_type": ext}

    # 5. Generate user-isolated storage object path: {firebase_uid}/{category}/{file_id}_{filename}
    file_id = uuid.uuid4()
    object_path = generate_storage_path(
        firebase_uid=current_user.firebase_uid,
        category=inferred_category,
        file_id=file_id,
        filename=safe_name,
    )

    # 6. Upload to Supabase Storage
    try:
        await storage_service.upload_file(
            bucket=target_bucket,
            object_path=object_path,
            file_bytes=content,
            content_type=file.content_type,
        )
    except Exception as exc:
        logger.error("Storage upload aborted: %s", exc)
        raise StorageException(message=f"Storage upload failed: {str(exc)}")

    # 7. Store metadata in PostgreSQL (with automatic rollback & storage cleanup on failure)
    try:
        if inferred_category == "dataset":
            dataset_in = DatasetCreate(
                filename=safe_name,
                storage_path=object_path,
                file_type=ext,
                file_size=file_size,
                row_count=row_cnt,
                column_count=col_cnt,
                status="ready",
            )
            created_record = await dataset_crud.create_for_user(db, obj_in=dataset_in, user_id=current_user.id)
            item = StorageFileItem(
                id=created_record.id,
                user_id=current_user.id,
                category="dataset",
                filename=created_record.filename,
                storage_path=created_record.storage_path,
                file_type=created_record.file_type,
                file_size=created_record.file_size,
                status=created_record.status,
                row_count=created_record.row_count,
                column_count=created_record.column_count,
                created_at=created_record.created_at,
            )

        elif inferred_category == "report":
            report_in = ReportCreate(
                filename=safe_name,
                storage_path=object_path,
                status="completed",
            )
            created_record = await report_crud.create_for_user(db, obj_in=report_in, user_id=current_user.id)
            item = StorageFileItem(
                id=created_record.id,
                user_id=current_user.id,
                category="report",
                filename=created_record.filename,
                storage_path=created_record.storage_path,
                file_type=ext,
                file_size=file_size,
                status=created_record.status,
                created_at=created_record.created_at,
            )

        else:
            doc_in = DocumentCreate(
                filename=safe_name,
                storage_path=object_path,
                file_type=ext,
                indexing_status=doc_indexing_status,
            )
            created_record = await document_crud.create_for_user(db, obj_in=doc_in, user_id=current_user.id)
            item = StorageFileItem(
                id=created_record.id,
                user_id=current_user.id,
                category="document",
                filename=created_record.filename,
                storage_path=created_record.storage_path,
                file_type=created_record.file_type,
                file_size=file_size,
                status=created_record.indexing_status,
                created_at=created_record.created_at,
            )

        return FileUploadResponse(
            success=True,
            message="File uploaded, validated, and registered successfully.",
            file=item,
            preview=preview_data_dict,
        )

    except Exception as db_exc:
        # Partial failure cleanup: remove uploaded object from storage
        logger.error("Database metadata registration failed, cleaning up uploaded storage object: %s", db_exc)
        await storage_service.delete_file(bucket=target_bucket, object_path=object_path)
        raise StorageException(
            message="Database metadata insertion failed. Storage object was cleaned up.",
            details={"error": str(db_exc)},
        )


@router.get(
    "/preview/{category}/{file_id}",
    response_model=FilePreviewResponse,
    summary="Get File Preview (Structured Dataset or Document)",
    description="Fetches file from private storage and generates formatted preview (first 20 rows or extracted document text/OCR status).",
)
async def get_file_preview(
    category: str,
    file_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> FilePreviewResponse:
    category = category.lower()
    target_bucket = BUCKET_GENERATED_REPORTS if category == "report" else BUCKET_USER_UPLOADS

    # 1. Authorize: Verify ownership in PostgreSQL
    storage_path = None
    filename = None
    if category == "dataset":
        record = await dataset_crud.get_by_id_for_user(db, id=file_id, user_id=current_user.id)
        if record:
            storage_path, filename = record.storage_path, record.filename
    elif category == "document":
        record = await document_crud.get_by_id_for_user(db, id=file_id, user_id=current_user.id)
        if record:
            storage_path, filename = record.storage_path, record.filename
    elif category == "report":
        record = await report_crud.get_by_id_for_user(db, id=file_id, user_id=current_user.id)
        if record:
            storage_path, filename = record.storage_path, record.filename
    else:
        raise ValidationException(message=f"Invalid category: {category}")

    if not storage_path or not filename:
        raise ResourceNotFoundException(
            message="File not found or you do not have permission to view it.",
            details={"file_id": str(file_id), "category": category},
        )

    # 2. Download file content from Supabase Storage
    file_bytes = await storage_service.download_file(bucket=target_bucket, object_path=storage_path)

    # 3. Parse and extract preview
    preview_data = parse_and_preview_file(file_bytes, filename)

    return FilePreviewResponse(
        success=True,
        file_id=file_id,
        category=category,
        preview=preview_data.to_dict(),
    )


@router.get(
    "/files",
    response_model=FileListResponse,
    summary="List Authenticated User's Files",
    description="Returns metadata of all datasets, documents, and reports owned by the authenticated user.",
)
async def list_user_files(
    category: Optional[str] = Query(None, description="Optional category filter: 'dataset', 'document', 'report'"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> FileListResponse:
    files: List[StorageFileItem] = []

    if not category or category == "dataset":
        datasets = await dataset_crud.get_multi_for_user(db, user_id=current_user.id)
        for d in datasets:
            files.append(
                StorageFileItem(
                    id=d.id,
                    user_id=d.user_id,
                    category="dataset",
                    filename=d.filename,
                    storage_path=d.storage_path,
                    file_type=d.file_type,
                    file_size=d.file_size,
                    status=d.status,
                    row_count=d.row_count,
                    column_count=d.column_count,
                    created_at=d.created_at,
                )
            )

    if not category or category == "document":
        docs = await document_crud.get_multi_for_user(db, user_id=current_user.id)
        for doc in docs:
            doc_size = storage_service.get_local_file_size(
                bucket=BUCKET_USER_UPLOADS,
                object_path=doc.storage_path,
            )
            files.append(
                StorageFileItem(
                    id=doc.id,
                    user_id=doc.user_id,
                    category="document",
                    filename=doc.filename,
                    storage_path=doc.storage_path,
                    file_type=doc.file_type,
                    file_size=doc_size,
                    status=doc.indexing_status,
                    created_at=doc.created_at,
                )
            )

    if not category or category == "report":
        reports = await report_crud.get_multi_for_user(db, user_id=current_user.id)
        for r in reports:
            rep_size = storage_service.get_local_file_size(
                bucket=BUCKET_GENERATED_REPORTS,
                object_path=r.storage_path,
            )
            files.append(
                StorageFileItem(
                    id=r.id,
                    user_id=r.user_id,
                    category="report",
                    filename=r.filename,
                    storage_path=r.storage_path,
                    file_type=r.filename.rsplit(".", 1)[-1].lower() if "." in r.filename else "pdf",
                    file_size=rep_size,
                    status=r.status,
                    created_at=r.created_at,
                )
            )

    # Ensure timezone-aware UTC sorting and JSON serialization
    for f in files:
        if f.created_at.tzinfo is None:
            f.created_at = f.created_at.replace(tzinfo=timezone.utc)

    # Sort descending by creation date
    files.sort(key=lambda x: x.created_at, reverse=True)
    return FileListResponse(total=len(files), files=files)


@router.post(
    "/files/{category}/{file_id}/signed-url",
    response_model=SignedUrlResponse,
    summary="Generate Authorized Short-Lived Signed Download URL",
    description="Validates ownership in PostgreSQL, then generates a temporary signed download URL (default 300s).",
)
async def generate_signed_url(
    category: str,
    file_id: uuid.UUID,
    expires_in: int = Query(300, ge=30, le=3600, description="Expiration in seconds (30s to 1 hour)"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> SignedUrlResponse:
    category = category.lower()
    target_bucket = BUCKET_GENERATED_REPORTS if category == "report" else BUCKET_USER_UPLOADS

    # 1. Authorize: Verify ownership in PostgreSQL
    storage_path = None
    filename = None

    if category == "dataset":
        record = await dataset_crud.get_by_id_for_user(db, id=file_id, user_id=current_user.id)
        if record:
            storage_path, filename = record.storage_path, record.filename
    elif category == "document":
        record = await document_crud.get_by_id_for_user(db, id=file_id, user_id=current_user.id)
        if record:
            storage_path, filename = record.storage_path, record.filename
    elif category == "report":
        record = await report_crud.get_by_id_for_user(db, id=file_id, user_id=current_user.id)
        if record:
            storage_path, filename = record.storage_path, record.filename
    else:
        raise ValidationException(message=f"Invalid category: {category}")

    if not storage_path or not filename:
        raise ResourceNotFoundException(
            message="File not found or you do not have permission to access it.",
            details={"file_id": str(file_id), "category": category},
        )

    # 2. Generate short-lived signed URL
    signed_data = await storage_service.create_signed_url(
        bucket=target_bucket,
        object_path=storage_path,
        expires_in=expires_in,
    )

    return SignedUrlResponse(
        signed_url=signed_data["signed_url"],
        expires_in=signed_data["expires_in"],
        filename=filename,
        storage_path=storage_path,
        bucket=target_bucket,
    )


@router.get(
    "/files/{category}/{file_id}/download",
    summary="Authorized Direct File Download Stream",
    description="Downloads the file content directly after verifying user ownership.",
)
async def download_file_direct(
    category: str,
    file_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    category = category.lower()
    target_bucket = BUCKET_GENERATED_REPORTS if category == "report" else BUCKET_USER_UPLOADS

    # 1. Verify ownership in PostgreSQL
    storage_path = None
    filename = None

    if category == "dataset":
        record = await dataset_crud.get_by_id_for_user(db, id=file_id, user_id=current_user.id)
        if record:
            storage_path, filename = record.storage_path, record.filename
    elif category == "document":
        record = await document_crud.get_by_id_for_user(db, id=file_id, user_id=current_user.id)
        if record:
            storage_path, filename = record.storage_path, record.filename
    elif category == "report":
        record = await report_crud.get_by_id_for_user(db, id=file_id, user_id=current_user.id)
        if record:
            storage_path, filename = record.storage_path, record.filename

    if not storage_path or not filename:
        raise ResourceNotFoundException(
            message="File not found or you do not have permission to download it.",
            details={"file_id": str(file_id), "category": category},
        )

    # 2. Retrieve bytes from private storage
    file_bytes = await storage_service.download_file(bucket=target_bucket, object_path=storage_path)
    content_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"

    return Response(
        content=file_bytes,
        media_type=content_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.delete(
    "/files/{category}/{file_id}",
    response_model=FileDeleteResponse,
    summary="Delete File with Storage & Database Cleanup",
    description="Deletes the file from Supabase Storage and deletes the metadata record from PostgreSQL.",
)
async def delete_file(
    category: str,
    file_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> FileDeleteResponse:
    category = category.lower()
    target_bucket = BUCKET_GENERATED_REPORTS if category == "report" else BUCKET_USER_UPLOADS

    # 1. Verify ownership and get storage path
    storage_path = None

    if category == "dataset":
        deleted = await dataset_crud.delete_for_user(db, id=file_id, user_id=current_user.id)
        if deleted:
            storage_path = deleted.storage_path
    elif category == "document":
        deleted = await document_crud.delete_for_user(db, id=file_id, user_id=current_user.id)
        if deleted:
            storage_path = deleted.storage_path
            try:
                rag_service.delete_document_chunks(user_id=uuid.UUID(str(current_user.id)), document_id=file_id)
            except Exception as rag_exc:
                logger.warning("ChromaDB chunk cleanup warning for document %s: %s", file_id, rag_exc)
    elif category == "report":
        deleted = await report_crud.delete_for_user(db, id=file_id, user_id=current_user.id)
        if deleted:
            storage_path = deleted.storage_path
    else:
        raise ValidationException(message=f"Invalid category: {category}")

    if not storage_path:
        raise ResourceNotFoundException(
            message="File not found or you do not have permission to delete it.",
            details={"file_id": str(file_id), "category": category},
        )

    # 2. Delete from storage bucket
    await storage_service.delete_file(bucket=target_bucket, object_path=storage_path)

    return FileDeleteResponse(
        success=True,
        message=f"Successfully deleted {category} and removed storage object.",
        file_id=file_id,
    )
