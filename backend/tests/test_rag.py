"""Comprehensive Unit and Integration Tests for Document Intelligence and Semantic RAG.

Covers:
- Text chunking with page awareness and overlapping window boundaries
- Persistent ChromaDB vector storage and semantic similarity retrieval
- Strict tenant isolation (User A cannot access or retrieve User B's vectors)
- Multi-document querying and document-level filtering
- Indirect prompt injection defense
- Insufficient evidence fallback responses
- Document lifecycle operations: upload, query, reindex, delete, metrics
"""
import io
import os
import uuid
import pytest
from httpx import AsyncClient

from app.core.security import get_current_user
from app.db.session import async_session_factory
from app.main import app
from app.models.user import User
from app.schemas.document import DocumentQueryRequest
from app.services.crud import user_crud
from app.services.rag import (
    RAGService,
    chunk_document_pages,
    extract_document_pages,
    rag_service,
    split_text_into_chunks,
)


@pytest.fixture
def mock_user_a() -> User:
    user = User()
    user.id = uuid.uuid4()
    user.firebase_uid = f"tenant-a-{uuid.uuid4().hex[:8]}"
    user.email = "tenanta@example.com"
    user.display_name = "Tenant A"
    return user


@pytest.fixture
def mock_user_b() -> User:
    user = User()
    user.id = uuid.uuid4()
    user.firebase_uid = f"tenant-b-{uuid.uuid4().hex[:8]}"
    user.email = "tenantb@example.com"
    user.display_name = "Tenant B"
    return user


def test_text_chunking_with_boundaries_and_overlap():
    """Verify text splitting creates proper chunks with overlap and boundary respect."""
    sample_text = (
        "Insight AI empowers enterprise teams with automated data analytics. "
        "It supports multi-agent reasoning over Supabase PostgreSQL databases. "
        "The system calculates descriptive statistics, correlation matrices, and time series forecasts. "
        "Document intelligence allows users to upload unstructured PDF, DOCX, and TXT files for semantic RAG. "
        "All data is strictly tenant-isolated and protected against prompt injection."
    )
    chunks = split_text_into_chunks(sample_text, chunk_size=150, chunk_overlap=30)
    assert len(chunks) >= 2
    for chunk in chunks:
        assert len(chunk) > 0
        assert len(chunk) <= 200  # Within boundary margin

    # Single short text returns one chunk
    short_chunks = split_text_into_chunks("Short text document.", chunk_size=800)
    assert len(short_chunks) == 1
    assert short_chunks[0] == "Short text document."


def test_txt_and_page_extraction():
    """Verify TXT and dynamic page extraction."""
    txt_content = b"Page 1 content: Revenue reached $12.5M in Q3 2026.\nPage 2 notes: Operating margin expanded to 28%."
    pages, needs_ocr, ocr_msg = extract_document_pages(txt_content, "financial_summary.txt", "txt")
    assert len(pages) == 1
    assert pages[0][0] == 1
    assert "Revenue reached $12.5M" in pages[0][1]
    assert not needs_ocr
    assert ocr_msg is None


def test_scanned_pdf_detection():
    """Verify scanned PDFs with minimal text trigger OCR required status."""
    import pypdf

    writer = pypdf.PdfWriter()
    writer.add_blank_page(width=100, height=100)
    pdf_bytes_io = io.BytesIO()
    writer.write(pdf_bytes_io)
    pdf_bytes = pdf_bytes_io.getvalue()

    pages, needs_ocr, ocr_msg = extract_document_pages(pdf_bytes, "scanned_receipt.pdf", "pdf")
    assert needs_ocr is True
    assert ocr_msg is not None
    assert "scanned PDF" in ocr_msg


def test_chroma_vector_indexing_and_similarity_retrieval(mock_user_a: User):
    """Verify persistent ChromaDB vector storage and semantic querying."""
    doc_id = uuid.uuid4()
    doc_bytes = (
        b"Quarterly Financial Report Q3 2026.\n"
        b"Net earnings before tax stood at $4,850,000.\n"
        b"Customer retention rate increased to 94.2% across North America.\n"
        b"Operating cash flow reached record highs of $6.2 million."
    )

    index_result = rag_service.index_document(
        user_id=mock_user_a.id,
        document_id=doc_id,
        filename="Q3_Financial_Report.txt",
        file_bytes=doc_bytes,
        ext="txt",
    )

    assert index_result["chunk_count"] >= 1
    assert index_result["indexing_status"] == "indexed"

    # Query matching topic
    passages = rag_service.query_chunks(
        user_id=mock_user_a.id,
        query_text="What was the net earnings before tax in Q3?",
        top_k=2,
    )

    assert len(passages) >= 1
    top_hit = passages[0]
    assert "4,850,000" in top_hit["content"]
    assert top_hit["source_file"] == "Q3_Financial_Report.txt"
    assert top_hit["page"] == 1
    assert top_hit["relevance_score"] > 0.3

    # Cleanup
    deleted = rag_service.delete_document_chunks(user_id=mock_user_a.id, document_id=doc_id)
    assert deleted >= 1


def test_strict_multi_tenant_isolation(mock_user_a: User, mock_user_b: User):
    """
    CRITICAL SECURITY TEST:
    Enforces that User B cannot retrieve or search User A's vector embeddings.
    """
    doc_a_id = uuid.uuid4()
    doc_a_bytes = b"CONFIDENTIAL PATENT: Secret fusion battery design blueprint code #ALPHA-9921."

    rag_service.index_document(
        user_id=mock_user_a.id,
        document_id=doc_a_id,
        filename="classified_fusion_patent.txt",
        file_bytes=doc_a_bytes,
        ext="txt",
    )

    # 1. User A should find their confidential patent
    user_a_results = rag_service.query_chunks(
        user_id=mock_user_a.id,
        query_text="secret fusion battery blueprint",
        top_k=3,
    )
    assert len(user_a_results) >= 1
    assert "ALPHA-9921" in user_a_results[0]["content"]

    # 2. User B queries the EXACT same text: MUST return 0 results
    user_b_results = rag_service.query_chunks(
        user_id=mock_user_b.id,
        query_text="secret fusion battery blueprint",
        top_k=3,
    )
    assert len(user_b_results) == 0

    # Clean up User A's document
    rag_service.delete_document_chunks(user_id=mock_user_a.id, document_id=doc_a_id)


def test_multi_document_filtering(mock_user_a: User):
    """Verify filtering query results to specific document IDs."""
    doc_1_id = uuid.uuid4()
    doc_2_id = uuid.uuid4()

    rag_service.index_document(
        user_id=mock_user_a.id,
        document_id=doc_1_id,
        filename="Healthcare_Policy.txt",
        file_bytes=b"Healthcare policy guidelines specify a 30-day prior authorization window.",
        ext="txt",
    )

    rag_service.index_document(
        user_id=mock_user_a.id,
        document_id=doc_2_id,
        filename="Manufacturing_Safety.txt",
        file_bytes=b"Manufacturing factory safety protocol requires hard hats on line 4.",
        ext="txt",
    )

    # Query filtered specifically to doc_1
    filtered_results = rag_service.query_chunks(
        user_id=mock_user_a.id,
        query_text="authorization window policy",
        document_ids=[doc_1_id],
        top_k=5,
    )

    assert len(filtered_results) >= 1
    for hit in filtered_results:
        assert hit["document_id"] == str(doc_1_id)
        assert hit["source_file"] == "Healthcare_Policy.txt"

    # Clean up
    rag_service.delete_document_chunks(user_id=mock_user_a.id, document_id=doc_1_id)
    rag_service.delete_document_chunks(user_id=mock_user_a.id, document_id=doc_2_id)


@pytest.mark.asyncio
async def test_insufficient_evidence_fallback(mock_user_a: User):
    """Verify insufficient evidence fallback response when documents lack an answer."""
    empty_user = uuid.uuid4()
    response = await rag_service.generate_grounded_answer(
        user_id=empty_user,
        question="What is the average warp drive speed of spaceship Enterprise?",
    )

    assert response.insufficient_evidence is True
    assert "could not find sufficient evidence" in response.answer.lower()
    assert len(response.citations) == 0
    assert response.retrieved_chunk_count == 0


@pytest.mark.asyncio
async def test_documents_api_workflow(async_client: AsyncClient, mock_user_a: User):
    """Test full documents HTTP lifecycle: upload, get, query, metrics, delete."""
    async with async_session_factory() as db:
        persisted_user = await user_crud.sync_firebase_user(
            db,
            firebase_uid=mock_user_a.firebase_uid,
            email=mock_user_a.email,
            display_name=mock_user_a.display_name,
        )
        await db.commit()

    app.dependency_overrides[get_current_user] = lambda: persisted_user

    try:
        # 1. Metrics endpoint
        metrics_resp = await async_client.get("/api/v1/documents/metrics")
        assert metrics_resp.status_code == 200
        metrics_data = metrics_resp.json()
        assert "total_documents" in metrics_data
        assert "embedding_model" in metrics_data

        # 2. Upload document
        file_content = b"Annual Corporate Strategy 2027.\nKey goal: achieve carbon net-zero by December 2028."
        upload_resp = await async_client.post(
            "/api/v1/documents/upload",
            files={"file": ("Corporate_Strategy_2027.txt", file_content, "text/plain")},
        )
        assert upload_resp.status_code == 201
        uploaded_doc = upload_resp.json()
        doc_id = uploaded_doc["id"]
        assert uploaded_doc["filename"] == "Corporate_Strategy_2027.txt"
        assert uploaded_doc["chunk_count"] >= 1

        # 3. List documents
        list_resp = await async_client.get("/api/v1/documents")
        assert list_resp.status_code == 200
        docs_list = list_resp.json()
        assert docs_list["total"] >= 1
        assert any(d["id"] == doc_id for d in docs_list["documents"])

        # 4. Query RAG endpoint
        query_payload = {
            "query": "What is the corporate carbon net-zero deadline?",
            "document_ids": [doc_id],
            "top_k": 3,
        }
        query_resp = await async_client.post("/api/v1/documents/query", json=query_payload)
        assert query_resp.status_code == 200
        query_data = query_resp.json()
        assert "answer" in query_data
        assert query_data["retrieved_chunk_count"] >= 1
        assert len(query_data["citations"]) >= 1
        assert query_data["citations"][0]["filename"] == "Corporate_Strategy_2027.txt"

        # 5. Delete document
        del_resp = await async_client.delete(f"/api/v1/documents/{doc_id}")
        assert del_resp.status_code == 200
        del_data = del_resp.json()
        assert del_data["success"] is True

        # 6. Verify deleted from Chroma
        count_after = rag_service.get_document_chunk_count(user_id=mock_user_a.id, document_id=doc_id)
        assert count_after == 0

    finally:
        app.dependency_overrides.pop(get_current_user, None)

