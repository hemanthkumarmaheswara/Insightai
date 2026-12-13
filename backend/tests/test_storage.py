import io
import uuid
import pytest
from httpx import AsyncClient

from app.core.config import settings


@pytest.mark.asyncio
async def test_unauthenticated_storage_access(async_client: AsyncClient):
    """Verify that unauthenticated storage operations are rejected with HTTP 401."""
    # 1. Unauthenticated upload
    files = {"file": ("test.csv", io.BytesIO(b"col1,col2\n1,2\n3,4"), "text/csv")}
    res_upload = await async_client.post("/api/v1/storage/upload", files=files)
    assert res_upload.status_code == 401

    # 2. Unauthenticated file listing
    res_list = await async_client.get("/api/v1/storage/files")
    assert res_list.status_code == 401

    # 3. Unauthenticated signed URL request
    res_signed = await async_client.post(
        f"/api/v1/storage/files/dataset/{uuid.uuid4()}/signed-url"
    )
    assert res_signed.status_code == 401


@pytest.mark.asyncio
async def test_upload_and_download_workflow(async_client: AsyncClient):
    """
    Test complete upload, listing, signed URL generation, and download workflow.
    Verifies that storage path includes the user's verified Firebase UID.
    """
    token_user_a = f"test-storage-user-a-{uuid.uuid4().hex[:6]}"
    headers_a = {"Authorization": f"Bearer {token_user_a}"}

    csv_content = b"customer_id,revenue,region\n101,1500.50,North\n102,2300.00,South\n103,450.75,West\n"
    files = {"file": ("quarterly_revenue.csv", io.BytesIO(csv_content), "text/csv")}
    data = {"category": "dataset"}

    # 1. Upload File
    upload_res = await async_client.post(
        "/api/v1/storage/upload",
        headers=headers_a,
        files=files,
        data=data,
    )
    assert upload_res.status_code == 201
    upload_data = upload_res.json()
    assert upload_data["success"] is True

    file_info = upload_data["file"]
    file_id = file_info["id"]
    storage_path = file_info["storage_path"]

    # Verify storage path is partitioned by Firebase UID
    assert storage_path.startswith(f"{token_user_a}/dataset/")
    assert file_info["filename"] == "quarterly_revenue.csv"
    assert file_info["file_type"] == "csv"
    assert file_info["row_count"] == 3  # 3 rows of data (excluding header)
    assert file_info["column_count"] == 3

    # 2. List Files
    list_res = await async_client.get("/api/v1/storage/files", headers=headers_a)
    assert list_res.status_code == 200
    listed_files = list_res.json()["files"]
    assert any(f["id"] == file_id for f in listed_files)

    # 3. Request Authorized Signed Download URL
    signed_res = await async_client.post(
        f"/api/v1/storage/files/dataset/{file_id}/signed-url",
        headers=headers_a,
        params={"expires_in": 120},
    )
    assert signed_res.status_code == 200
    signed_data = signed_res.json()
    assert "signed_url" in signed_data
    assert signed_data["expires_in"] == 120
    assert signed_data["storage_path"] == storage_path

    # 4. Direct Download Stream
    download_res = await async_client.get(
        f"/api/v1/storage/files/dataset/{file_id}/download",
        headers=headers_a,
    )
    assert download_res.status_code == 200
    assert download_res.content == csv_content
    assert 'filename="quarterly_revenue.csv"' in download_res.headers.get("Content-Disposition", "")


@pytest.mark.asyncio
async def test_cross_user_isolation_unauthorized_access(async_client: AsyncClient):
    """
    Verify strict tenant isolation:
    User B cannot retrieve signed URLs, download, or delete User A's files.
    """
    from reportlab.pdfgen import canvas
    from reportlab.lib.pagesizes import letter

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    c.drawString(100, 750, "Mock confidential analytics document for Tenant A")
    c.save()
    doc_content = buf.getvalue()

    token_user_a = f"test-tenant-a-{uuid.uuid4().hex[:6]}"
    token_user_b = f"test-tenant-b-{uuid.uuid4().hex[:6]}"

    headers_a = {"Authorization": f"Bearer {token_user_a}"}
    headers_b = {"Authorization": f"Bearer {token_user_b}"}

    # User A uploads a private document
    files = {"file": ("private_audit.pdf", io.BytesIO(doc_content), "application/pdf")}
    upload_res = await async_client.post(
        "/api/v1/storage/upload",
        headers=headers_a,
        files=files,
        data={"category": "document"},
    )
    assert upload_res.status_code == 201
    file_id = upload_res.json()["file"]["id"]

    # User B lists files: User A's file must NOT appear
    list_b = await async_client.get("/api/v1/storage/files", headers=headers_b)
    assert list_b.status_code == 200
    assert all(f["id"] != file_id for f in list_b.json()["files"])

    # User B attempts to generate signed URL for User A's file -> 404/403
    signed_b = await async_client.post(
        f"/api/v1/storage/files/document/{file_id}/signed-url",
        headers=headers_b,
    )
    assert signed_b.status_code in (403, 404)

    # User B attempts to download User A's file directly -> 404/403
    download_b = await async_client.get(
        f"/api/v1/storage/files/document/{file_id}/download",
        headers=headers_b,
    )
    assert download_b.status_code in (403, 404)

    # User B attempts to delete User A's file -> 404/403
    delete_b = await async_client.delete(
        f"/api/v1/storage/files/document/{file_id}",
        headers=headers_b,
    )
    assert delete_b.status_code in (403, 404)


@pytest.mark.asyncio
async def test_file_deletion_and_cleanup(async_client: AsyncClient):
    """Verify that deleting a file purges both the storage object and database record."""
    token = f"test-delete-user-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    # Upload
    files = {"file": ("delete_me.csv", io.BytesIO(b"a,b\n1,2"), "text/csv")}
    upload_res = await async_client.post(
        "/api/v1/storage/upload",
        headers=headers,
        files=files,
        data={"category": "dataset"},
    )
    file_id = upload_res.json()["file"]["id"]

    # Delete
    del_res = await async_client.delete(
        f"/api/v1/storage/files/dataset/{file_id}",
        headers=headers,
    )
    assert del_res.status_code == 200
    assert del_res.json()["success"] is True

    # Subsequent download must return 404
    download_res = await async_client.get(
        f"/api/v1/storage/files/dataset/{file_id}/download",
        headers=headers,
    )
    assert download_res.status_code == 404


@pytest.mark.asyncio
async def test_invalid_file_extension_rejected(async_client: AsyncClient):
    """Verify that dangerous or unapproved file extensions are rejected."""
    token = f"test-ext-user-{uuid.uuid4().hex[:6]}"
    headers = {"Authorization": f"Bearer {token}"}

    bad_files = {"file": ("malicious.exe", io.BytesIO(b"MZ...executable"), "application/x-msdownload")}
    res = await async_client.post("/api/v1/storage/upload", headers=headers, files=bad_files)
    assert res.status_code in (400, 422)
    assert "not permitted" in res.json()["error"]["message"]
