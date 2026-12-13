"""Document Intelligence and Retrieval-Augmented Generation (RAG) Endpoints.

Provides APIs for document upload, text parsing, vector indexing with ChromaDB,
multi-document grounded query answering with Google Gemini, citation verification,
and document lifecycle operations (delete, re-index).
"""
import asyncio
import uuid
from typing import Any, Dict, List, Optional, Union
from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.core.config import settings
    from app.core.exceptions import (
        ForbiddenException,
        ResourceNotFoundException,
        StorageException,
        ValidationException,
    )
    from app.core.logging import logger
    from app.core.security import get_current_user
    from app.db.session import get_db_session
    from app.models.user import User
    from app.schemas.document import (
        DocumentCreate,
        DocumentItemResponse,
        DocumentListResponse,
        DocumentMetricsResponse,
        DocumentQueryRequest,
        DocumentQueryResponse,
    )
    from app.services.crud import document_crud
    from app.services.rag import rag_service
    from app.services.storage import (
        BUCKET_USER_UPLOADS,
        generate_storage_path,
        sanitize_filename,
        storage_service,
    )
except ImportError:
    from backend.app.core.config import settings
    from backend.app.core.exceptions import (
        ForbiddenException,
        ResourceNotFoundException,
        StorageException,
        ValidationException,
    )
    from backend.app.core.logging import logger
    from backend.app.core.security import get_current_user
    from backend.app.db.session import get_db_session
    from backend.app.models.user import User
    from backend.app.schemas.document import (
        DocumentCreate,
        DocumentItemResponse,
        DocumentListResponse,
        DocumentMetricsResponse,
        DocumentQueryRequest,
        DocumentQueryResponse,
    )
    from backend.app.services.crud import document_crud
    from backend.app.services.rag import rag_service
    from backend.app.services.storage import (
        BUCKET_USER_UPLOADS,
        generate_storage_path,
        sanitize_filename,
        storage_service,
    )

router = APIRouter(prefix="/documents", tags=["Document Intelligence & RAG"])

SUPPORTED_DOCUMENT_EXTENSIONS = {"pdf", "docx", "txt"}


@router.get(
    "",
    response_model=DocumentListResponse,
    summary="List User Documents",
    description="Retrieves all documents owned by the authenticated user with vector index chunk counts.",
)
async def list_documents(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> DocumentListResponse:
    user_id = uuid.UUID(str(current_user.id))
    docs = await document_crud.get_multi_for_user(db, user_id=user_id, skip=skip, limit=limit)
    items: List[DocumentItemResponse] = []

    for doc in docs:
        chunk_count = rag_service.get_document_chunk_count(user_id=user_id, document_id=doc.id)
        items.append(
            DocumentItemResponse(
                id=doc.id,
                user_id=doc.user_id,
                filename=doc.filename,
                file_type=doc.file_type,
                file_size_bytes=0,
                storage_path=doc.storage_path,
                indexing_status=doc.indexing_status,
                chunk_count=chunk_count,
                page_count=None,
                created_at=doc.created_at,
            )
        )

    return DocumentListResponse(total=len(items), documents=items)


@router.get(
    "/metrics",
    response_model=DocumentMetricsResponse,
    summary="Vector Store Metrics",
    description="Returns aggregate ChromaDB vector metrics for the authenticated user.",
)
async def get_metrics(
    current_user: User = Depends(get_current_user),
) -> DocumentMetricsResponse:
    user_id = uuid.UUID(str(current_user.id))
    metrics = rag_service.get_user_metrics(user_id=user_id)
    return DocumentMetricsResponse(
        total_documents=metrics["total_documents"],
        total_chunks=metrics["total_chunks"],
        embedding_model=metrics["embedding_model"],
        persist_directory=metrics["persist_directory"],
    )


@router.post(
    "/upload",
    response_model=DocumentItemResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload & Index Document",
    description="Uploads a PDF, DOCX, or TXT document, stores in Supabase Storage, and indexes chunks into ChromaDB.",
)
async def upload_document(
    file: UploadFile = File(..., description="Document file (PDF, DOCX, TXT)"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> DocumentItemResponse:
    user_id = uuid.UUID(str(current_user.id))
    firebase_uid = str(current_user.firebase_uid)

    raw_name = file.filename or "uploaded_document"
    safe_name = sanitize_filename(raw_name)
    ext = safe_name.rsplit(".", 1)[-1].lower() if "." in safe_name else ""

    if ext not in SUPPORTED_DOCUMENT_EXTENSIONS:
        raise ValidationException(
            message=f"Unsupported document type: '.{ext}'. Supported extensions: PDF, DOCX, TXT.",
            details={"filename": safe_name, "supported_types": list(SUPPORTED_DOCUMENT_EXTENSIONS)},
        )

    file_bytes = await file.read()
    file_size = len(file_bytes)
    if file_size == 0:
        raise ValidationException("The uploaded file is empty (0 bytes).", details={"filename": safe_name})

    if file_size > settings.STORAGE_MAX_FILE_SIZE_BYTES:
        max_mb = settings.STORAGE_MAX_FILE_SIZE_BYTES / (1024 * 1024)
        raise ValidationException(
            message=f"File exceeds maximum allowed size of {max_mb:.0f} MB.",
            details={"file_size": file_size, "limit": settings.STORAGE_MAX_FILE_SIZE_BYTES},
        )

    doc_id = uuid.uuid4()
    storage_path = generate_storage_path(
        firebase_uid=firebase_uid,
        category="document",
        file_id=doc_id,
        filename=safe_name,
    )

    # 1. Upload to Supabase Storage
    try:
        await storage_service.upload_file(
            bucket=BUCKET_USER_UPLOADS,
            object_path=storage_path,
            file_bytes=file_bytes,
            content_type=file.content_type,
        )
    except Exception as exc:
        logger.error("Storage upload failed for document %s: %s", safe_name, exc)
        raise StorageException(f"Failed to upload document to storage: {str(exc)}")

    # 2. Index in ChromaDB
    try:
        index_result = await asyncio.to_thread(
            rag_service.index_document,
            user_id=user_id,
            document_id=doc_id,
            filename=safe_name,
            file_bytes=file_bytes,
            ext=ext,
        )
        indexing_status = index_result["indexing_status"]
        chunk_count = index_result["chunk_count"]
        page_count = index_result["page_count"]
    except Exception as idx_exc:
        logger.warning("ChromaDB vector indexing encountered an issue: %s", idx_exc)
        indexing_status = "failed"
        chunk_count = 0
        page_count = 1

    # 3. Save metadata to PostgreSQL
    try:
        doc_in = DocumentCreate(
            id=doc_id,
            filename=safe_name,
            storage_path=storage_path,
            file_type=ext,
            indexing_status=indexing_status,
        )
        # Create record using explicit doc_id
        db_doc = await document_crud.create_for_user(db, obj_in=doc_in, user_id=user_id)
    except Exception as db_exc:
        # Cleanup storage and vector chunks on database rollback
        logger.error("Database registration failed for document %s, cleaning up: %s", safe_name, db_exc)
        await storage_service.delete_file(bucket=BUCKET_USER_UPLOADS, object_path=storage_path)
        rag_service.delete_document_chunks(user_id=user_id, document_id=doc_id)
        raise StorageException(f"Failed to persist document metadata: {str(db_exc)}")

    return DocumentItemResponse(
        id=db_doc.id,
        user_id=db_doc.user_id,
        filename=db_doc.filename,
        file_type=db_doc.file_type,
        file_size_bytes=file_size,
        storage_path=db_doc.storage_path,
        indexing_status=db_doc.indexing_status,
        chunk_count=chunk_count,
        page_count=page_count,
        created_at=db_doc.created_at,
    )


@router.get(
    "/{document_id}",
    response_model=DocumentItemResponse,
    summary="Get Document Details",
    description="Retrieves a single document's metadata and vector indexing status.",
)
async def get_document(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> DocumentItemResponse:
    user_id = uuid.UUID(str(current_user.id))
    doc = await document_crud.get_by_id_for_user(db, id=document_id, user_id=user_id)
    if not doc:
        raise ResourceNotFoundException(
            message=f"Document with ID {document_id} was not found.",
            details={"resource_type": "document"},
        )

    chunk_count = rag_service.get_document_chunk_count(user_id=user_id, document_id=doc.id)

    return DocumentItemResponse(
        id=doc.id,
        user_id=doc.user_id,
        filename=doc.filename,
        file_type=doc.file_type,
        file_size_bytes=0,
        storage_path=doc.storage_path,
        indexing_status=doc.indexing_status,
        chunk_count=chunk_count,
        page_count=None,
        created_at=doc.created_at,
    )


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete Document",
    description="Removes document from PostgreSQL, Supabase storage, and ChromaDB vector store.",
)
async def delete_document(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> Dict[str, Any]:
    user_id = uuid.UUID(str(current_user.id))
    doc = await document_crud.get_by_id_for_user(db, id=document_id, user_id=user_id)
    if not doc:
        raise ResourceNotFoundException(
            message=f"Document with ID {document_id} was not found.",
            details={"resource_type": "document"},
        )

    # 1. Delete vectors from ChromaDB
    rag_service.delete_document_chunks(user_id=user_id, document_id=doc.id)

    # 2. Delete file from Supabase storage
    try:
        await storage_service.delete_file(bucket=BUCKET_USER_UPLOADS, object_path=doc.storage_path)
    except Exception as exc:
        logger.warning("Storage object deletion warning for %s: %s", doc.storage_path, exc)

    # 3. Delete metadata from PostgreSQL
    await document_crud.delete_for_user(db, id=document_id, user_id=user_id)

    return {
        "success": True,
        "message": f"Document '{doc.filename}' and its vector embeddings were deleted successfully.",
        "document_id": str(document_id),
    }


@router.post(
    "/{document_id}/reindex",
    response_model=DocumentItemResponse,
    summary="Re-index Document",
    description="Re-downloads document from storage and refreshes ChromaDB vector embeddings.",
)
async def reindex_document(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> DocumentItemResponse:
    user_id = uuid.UUID(str(current_user.id))
    doc = await document_crud.get_by_id_for_user(db, id=document_id, user_id=user_id)
    if not doc:
        raise ResourceNotFoundException(
            message=f"Document with ID {document_id} was not found.",
            details={"resource_type": "document"},
        )

    # 1. Download file content from Supabase storage
    try:
        file_bytes = await storage_service.download_file(bucket=BUCKET_USER_UPLOADS, object_path=doc.storage_path)
    except Exception as exc:
        logger.error("Failed to download document %s from storage for reindexing: %s", doc.storage_path, exc)
        raise StorageException(f"Failed to retrieve document file from storage: {str(exc)}")

    # 2. Re-index vectors
    index_result = await asyncio.to_thread(
        rag_service.index_document,
        user_id=user_id,
        document_id=doc.id,
        filename=doc.filename,
        file_bytes=file_bytes,
        ext=doc.file_type,
    )

    # 3. Update status in database
    await document_crud.update_indexing_status(
        db,
        id=doc.id,
        user_id=user_id,
        indexing_status=index_result["indexing_status"],
    )

    return DocumentItemResponse(
        id=doc.id,
        user_id=doc.user_id,
        filename=doc.filename,
        file_type=doc.file_type,
        file_size_bytes=len(file_bytes),
        storage_path=doc.storage_path,
        indexing_status=index_result["indexing_status"],
        chunk_count=index_result["chunk_count"],
        page_count=index_result["page_count"],
        created_at=doc.created_at,
    )


@router.post(
    "/query",
    response_model=DocumentQueryResponse,
    summary="Semantic Document Question Answering (RAG)",
    description="Queries single or multiple documents using ChromaDB vector search and Google Gemini grounded answers.",
)
async def query_documents(
    payload: DocumentQueryRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> DocumentQueryResponse:
    user_id = uuid.UUID(str(current_user.id))

    # 1. Verify ownership and identify targeted documents
    target_docs = []
    if payload.document_ids:
        for doc_id in payload.document_ids:
            doc = await document_crud.get_by_id_for_user(db, id=doc_id, user_id=user_id)
            if not doc:
                raise ForbiddenException(
                    message=f"Document {doc_id} does not exist or does not belong to your account."
                )
            target_docs.append(doc)
    else:
        # Targeting all user documents: check user's active documents
        target_docs = await document_crud.get_multi_for_user(db, user_id=user_id, limit=20)

    # 2. Self-healing: if any targeted document has 0 chunks in ChromaDB, auto-index from storage
    for doc in target_docs:
        chunk_count = rag_service.get_document_chunk_count(user_id=user_id, document_id=doc.id)
        if chunk_count == 0:
            logger.info("Auto-healing: document %s has 0 vector chunks, auto-indexing from storage...", doc.filename)
            try:
                file_bytes = await storage_service.download_file(
                    bucket=BUCKET_USER_UPLOADS,
                    object_path=doc.storage_path,
                )
                index_result = rag_service.index_document(
                    user_id=user_id,
                    document_id=doc.id,
                    filename=doc.filename,
                    file_bytes=file_bytes,
                    ext=doc.file_type,
                )
                await document_crud.update_indexing_status(
                    db,
                    id=doc.id,
                    user_id=user_id,
                    indexing_status=index_result["indexing_status"],
                )
                logger.info(
                    "Auto-healed document %s: %d chunks indexed",
                    doc.filename,
                    index_result["chunk_count"],
                )
            except Exception as heal_exc:
                logger.warning("Could not auto-index document %s: %s", doc.filename, heal_exc)

    # 3. Execute RAG grounded answer generation
    doc_ids: Optional[List[Union[uuid.UUID, str]]] = [uuid.UUID(str(d)) for d in payload.document_ids] if payload.document_ids else None
    return await rag_service.generate_grounded_answer(
        user_id=user_id,
        question=payload.query,
        document_ids=doc_ids,
        top_k=payload.top_k,
    )
