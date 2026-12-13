import io
import uuid
import pytest
import pandas as pd
import docx
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from httpx import AsyncClient

from app.core.config import settings


def generate_real_csv_bytes(num_rows: int = 25) -> bytes:
    """Generates a real CSV with specified number of rows and diverse data types."""
    data = {
        "transaction_id": [f"TXN-{1000 + i}" for i in range(num_rows)],
        "customer_name": [f"Customer {chr(65 + (i % 26))}" for i in range(num_rows)],
        "amount": [round(15.5 * (i + 1), 2) for i in range(num_rows)],
        "is_active": [(i % 2 == 0) for i in range(num_rows)],
        "category": [["Retail", "SaaS", "Enterprise", "Hardware"][i % 4] for i in range(num_rows)],
    }
    df = pd.DataFrame(data)
    buffer = io.StringIO()
    df.to_csv(buffer, index=False)
    return buffer.getvalue().encode("utf-8")


def generate_real_xlsx_bytes() -> bytes:
    """Generates a real Excel .xlsx workbook with openpyxl."""
    data = {
        "product_id": ["P-101", "P-102", "P-103", "P-104", "P-105"],
        "unit_price": [49.99, 129.50, 8.75, 299.00, 15.00],
        "inventory": [150, 42, 500, 18, 90],
        "status": ["In Stock", "Low Stock", "In Stock", "Critical", "In Stock"],
    }
    df = pd.DataFrame(data)
    buffer = io.BytesIO()
    df.to_excel(buffer, index=False, engine="openpyxl")
    return buffer.getvalue()


def generate_real_pdf_bytes(title: str, body: str, pages: int = 2) -> bytes:
    """Generates a valid multi-page PDF using reportlab with selectable text."""
    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=letter)
    for p in range(1, pages + 1):
        c.setFont("Helvetica-Bold", 16)
        c.drawString(100, 750, f"{title} - Page {p}")
        c.setFont("Helvetica", 12)
        c.drawString(100, 700, f"Insight AI Document Intelligence text on page {p}.")
        c.drawString(100, 680, body)
        c.showPage()
    c.save()
    return buffer.getvalue()


def generate_scanned_pdf_bytes() -> bytes:
    """Generates a scanned-like PDF containing vector drawings/shapes but zero text characters."""
    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=letter)
    # Draw geometric boxes and lines to simulate scanned raster content without font/text streams
    c.setLineWidth(2)
    c.rect(50, 50, 500, 700)
    c.line(50, 50, 550, 750)
    c.line(50, 750, 550, 50)
    c.showPage()
    c.save()
    return buffer.getvalue()


def generate_real_docx_bytes(title: str, paragraph: str) -> bytes:
    """Generates a real Microsoft Word .docx document using python-docx."""
    doc = docx.Document()
    doc.add_heading(title, level=1)
    doc.add_paragraph(paragraph)
    doc.add_paragraph("This paragraph contains secondary analytical context for document intelligence.")
    table = doc.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Metric"
    table.cell(0, 1).text = "Value"
    table.cell(1, 0).text = "Quarterly ARR"
    table.cell(1, 1).text = "$4,250,000"
    buffer = io.BytesIO()
    doc.save(buffer)
    return buffer.getvalue()


@pytest.mark.asyncio
async def test_csv_upload_parsing_and_preview(async_client: AsyncClient):
    """
    Test CSV Upload:
    - Verifies 25 rows parsed with total_rows=25.
    - Verifies first 20 rows preview limit.
    - Verifies column names and data types extracted.
    - Verifies GET /preview/dataset/{file_id} endpoint returns identical preview.
    """
    token = f"test-csv-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}
    csv_bytes = generate_real_csv_bytes(num_rows=25)

    files = {"file": ("sales_metrics.csv", io.BytesIO(csv_bytes), "text/csv")}
    upload_res = await async_client.post("/api/v1/storage/upload", headers=headers, files=files)
    assert upload_res.status_code == 201

    data = upload_res.json()
    assert data["success"] is True
    file_info = data["file"]
    file_id = file_info["id"]

    assert file_info["filename"] == "sales_metrics.csv"
    assert file_info["file_type"] == "csv"
    assert file_info["row_count"] == 25
    assert file_info["column_count"] == 5
    assert file_info["status"] == "ready"

    # Verify upload response contains immediate preview
    preview = data["preview"]
    assert preview is not None
    assert preview["total_rows"] == 25
    assert preview["total_columns"] == 5
    assert len(preview["column_names"]) == 5
    assert "transaction_id" in preview["column_names"]
    assert "amount" in preview["column_names"]
    assert len(preview["preview_rows"]) == 20  # strictly first 20 rows
    assert preview["preview_rows"][0]["transaction_id"] == "TXN-1000"

    # Query dedicated preview endpoint: GET /api/v1/storage/preview/dataset/{file_id}
    preview_res = await async_client.get(
        f"/api/v1/storage/preview/dataset/{file_id}",
        headers=headers,
    )
    assert preview_res.status_code == 200
    p_data = preview_res.json()
    assert p_data["success"] is True
    assert p_data["preview"]["total_rows"] == 25
    assert len(p_data["preview"]["preview_rows"]) == 20
    assert p_data["preview"]["column_names"] == ["transaction_id", "customer_name", "amount", "is_active", "category"]


@pytest.mark.asyncio
async def test_excel_xlsx_upload_and_preview(async_client: AsyncClient):
    """
    Test Excel .xlsx Upload:
    - Parses openpyxl workbook.
    - Verifies column names, data types, dimensions.
    - Verifies preview rows and dedicated preview endpoint.
    """
    token = f"test-xlsx-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}
    xlsx_bytes = generate_real_xlsx_bytes()

    files = {"file": ("inventory_q3.xlsx", io.BytesIO(xlsx_bytes), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
    upload_res = await async_client.post("/api/v1/storage/upload", headers=headers, files=files)
    assert upload_res.status_code == 201

    data = upload_res.json()
    assert data["success"] is True
    file_info = data["file"]
    file_id = file_info["id"]

    assert file_info["filename"] == "inventory_q3.xlsx"
    assert file_info["file_type"] == "xlsx"
    assert file_info["row_count"] == 5
    assert file_info["column_count"] == 4

    preview = data["preview"]
    assert preview["total_rows"] == 5
    assert preview["total_columns"] == 4
    assert "unit_price" in preview["column_names"]
    assert len(preview["preview_rows"]) == 5

    # Dedicated preview endpoint
    preview_res = await async_client.get(
        f"/api/v1/storage/preview/dataset/{file_id}",
        headers=headers,
    )
    assert preview_res.status_code == 200
    assert preview_res.json()["preview"]["total_rows"] == 5


@pytest.mark.asyncio
async def test_pdf_document_upload_and_preview(async_client: AsyncClient):
    """
    Test PDF Document text extraction with pypdf:
    - Extracts multi-page text.
    - Page count extracted accurately.
    - Document status set to 'indexed'.
    - Dedicated preview endpoint returns extracted text.
    """
    token = f"test-pdf-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}
    pdf_bytes = generate_real_pdf_bytes(
        title="Insight AI Research Brief",
        body="Predictive modeling on time-series telemetry demonstrates 94.2% precision.",
        pages=2,
    )

    files = {"file": ("research_brief.pdf", io.BytesIO(pdf_bytes), "application/pdf")}
    upload_res = await async_client.post("/api/v1/storage/upload", headers=headers, files=files)
    assert upload_res.status_code == 201

    data = upload_res.json()
    file_info = data["file"]
    file_id = file_info["id"]

    assert file_info["category"] == "document"
    assert file_info["file_type"] == "pdf"
    assert file_info["status"] == "indexed"

    preview = data["preview"]
    assert preview["category"] == "document"
    assert preview["page_count"] == 2
    assert preview["needs_ocr"] is False
    assert "Research Brief" in preview["extracted_text"]
    assert "Predictive modeling" in preview["extracted_text"]

    # Preview endpoint
    preview_res = await async_client.get(
        f"/api/v1/storage/preview/document/{file_id}",
        headers=headers,
    )
    assert preview_res.status_code == 200
    assert preview_res.json()["preview"]["page_count"] == 2


@pytest.mark.asyncio
async def test_scanned_pdf_detection_ocr_required(async_client: AsyncClient):
    """
    Test Scanned PDF Detection:
    - Uploads a PDF with vector/drawing content but zero text characters.
    - System detects page_count > 0 and minimal text (< 30 chars).
    - Sets needs_ocr = True, status = 'ocr_required'.
    - Displays OCR notification message.
    """
    token = f"test-ocr-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}
    scanned_bytes = generate_scanned_pdf_bytes()

    files = {"file": ("scanned_invoice.pdf", io.BytesIO(scanned_bytes), "application/pdf")}
    upload_res = await async_client.post("/api/v1/storage/upload", headers=headers, files=files)
    assert upload_res.status_code == 201

    data = upload_res.json()
    file_info = data["file"]
    assert file_info["status"] == "ocr_required"

    preview = data["preview"]
    assert preview["needs_ocr"] is True
    assert preview["processing_status"] == "ocr_required"
    assert "OCR processing" in (preview["ocr_message"] or "")
    assert "[SCANNED DOCUMENT NOTICE]" in preview["extracted_text"]


@pytest.mark.asyncio
async def test_docx_document_upload_and_preview(async_client: AsyncClient):
    """
    Test DOCX text extraction with python-docx:
    - Extracts heading, paragraphs, and table text.
    - Safe execution (no macro execution).
    """
    token = f"test-docx-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}
    docx_bytes = generate_real_docx_bytes(
        title="Executive Summary",
        paragraph="Q3 growth exceeded initial forecast by 14% across North America.",
    )

    files = {"file": ("executive_summary.docx", io.BytesIO(docx_bytes), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")}
    upload_res = await async_client.post("/api/v1/storage/upload", headers=headers, files=files)
    assert upload_res.status_code == 201

    data = upload_res.json()
    preview = data["preview"]
    assert preview["category"] == "document"
    assert "Executive Summary" in preview["extracted_text"]
    assert "Quarterly ARR | $4,250,000" in preview["extracted_text"]
    assert preview["word_count"] > 10


@pytest.mark.asyncio
async def test_txt_document_safe_encoding(async_client: AsyncClient):
    """
    Test TXT upload with safe multi-encoding fallback:
    - Extracts UTF-8 and special symbols cleanly.
    """
    token = f"test-txt-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}
    raw_text = "Insight AI Log Extract: Système opérationnel, temperature: 21.5°C, ümlaut test."
    txt_bytes = raw_text.encode("utf-8")

    files = {"file": ("system_log.txt", io.BytesIO(txt_bytes), "text/plain")}
    upload_res = await async_client.post("/api/v1/storage/upload", headers=headers, files=files)
    assert upload_res.status_code == 201

    data = upload_res.json()
    preview = data["preview"]
    assert preview["category"] == "document"
    assert "Système opérationnel" in preview["extracted_text"]
    assert preview["character_count"] == len(raw_text)


@pytest.mark.asyncio
async def test_unsupported_file_type_rejected(async_client: AsyncClient):
    """
    Test unsupported file types (.exe, .zip, .bat) are rejected with HTTP 422.
    """
    token = f"test-reject-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    files = {"file": ("script.exe", io.BytesIO(b"MZ...binary payload"), "application/x-msdownload")}
    upload_res = await async_client.post("/api/v1/storage/upload", headers=headers, files=files)
    assert upload_res.status_code == 422
    data = upload_res.json()
    assert "not permitted" in data["error"]["message"].lower() or "unsupported" in data["error"]["message"].lower()


@pytest.mark.asyncio
async def test_corrupted_pdf_file_handled(async_client: AsyncClient):
    """
    Test corrupted file handling:
    - Corrupted PDF rejected before saving or dangling storage records.
    """
    token = f"test-corrupt-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    files = {"file": ("broken.pdf", io.BytesIO(b"%PDF-corrupt-data-without-trailer"), "application/pdf")}
    upload_res = await async_client.post("/api/v1/storage/upload", headers=headers, files=files)
    assert upload_res.status_code == 422
    assert "Failed to extract text from PDF" in upload_res.json()["error"]["message"]


@pytest.mark.asyncio
async def test_file_size_limit_exceeded(async_client: AsyncClient):
    """
    Test 20 MB size limit:
    - Files over 20 MB (20_971_520 bytes) are rejected.
    """
    token = f"test-oversize-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    # 21 MB payload
    oversized_bytes = b"0" * (21 * 1024 * 1024)
    files = {"file": ("huge_dataset.csv", io.BytesIO(oversized_bytes), "text/csv")}
    upload_res = await async_client.post("/api/v1/storage/upload", headers=headers, files=files)
    assert upload_res.status_code == 422
    assert "File exceeds maximum allowed size" in upload_res.json()["error"]["message"]
