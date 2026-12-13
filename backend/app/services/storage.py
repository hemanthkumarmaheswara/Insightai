import os
import re
import socket
import uuid
import mimetypes
from pathlib import Path
from typing import Optional, Tuple, Dict, Any, Union
from urllib.parse import urlparse
import httpx

try:
    from app.core.config import settings
    from app.core.exceptions import StorageException, ValidationException
    from app.core.logging import logger
except ImportError:
    from backend.app.core.config import settings
    from backend.app.core.exceptions import StorageException, ValidationException
    from backend.app.core.logging import logger

ALLOWED_EXTENSIONS = {
    "csv", "xlsx", "xls", "json", "parquet", 
    "pdf", "docx", "txt", "png", "jpg", "jpeg", "html"
}

ALLOWED_CATEGORIES = {"dataset", "document", "report"}

BUCKET_USER_UPLOADS = "user-uploads"
BUCKET_GENERATED_REPORTS = "generated-reports"


def sanitize_filename(filename: str) -> str:
    """
    Sanitizes user filename to prevent path traversal and shell injection.
    """
    if not filename:
        return f"file_{uuid.uuid4().hex[:8]}"

    # Extract base name to defeat directory traversal
    base_name = os.path.basename(filename).strip()
    
    # Strip any directory separators that might have slipped through
    base_name = base_name.replace("/", "").replace("\\", "").replace("..", "")
    
    # Clean characters: keep alphanumeric, dot, underscore, dash
    clean_name = re.sub(r"[^\w\.\-]", "_", base_name)
    
    # Avoid hidden files
    clean_name = clean_name.lstrip(".")
    if not clean_name:
        clean_name = f"upload_{uuid.uuid4().hex[:8]}"

    # Verify extension
    ext = clean_name.rsplit(".", 1)[-1].lower() if "." in clean_name else ""
    if ext not in ALLOWED_EXTENSIONS:
        raise ValidationException(
            message=f"File extension '.{ext}' is not permitted. Allowed extensions: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
            details={"extension": ext, "filename": clean_name},
        )

    return clean_name


def generate_storage_path(
    firebase_uid: str,
    category: str,
    file_id: uuid.UUID,
    filename: str,
) -> str:
    """
    Constructs a deterministic, user-isolated storage object path.
    Format: {firebase_uid}/{category}/{file_id}_{safe_filename}
    """
    clean_uid = re.sub(r"[^\w\-]", "_", firebase_uid.strip())
    safe_name = sanitize_filename(filename)
    return f"{clean_uid}/{category}/{file_id}_{safe_name}"


class SupabaseStorageService:
    """
    Service for interacting with private Supabase Storage buckets.
    Uses short-lived signed URLs for downloads and server-side service role authorization.
    Provides transparent local fallback for offline development & tests.
    """

    def __init__(self):
        self.base_url = settings.SUPABASE_URL.rstrip("/")
        self.service_role_key = settings.SUPABASE_SERVICE_ROLE_KEY
        self.fallback_dir = Path(settings.STORAGE_LOCAL_FALLBACK_DIR)
        self.is_live = bool(
            self.base_url
            and self.service_role_key
            and not self.service_role_key.startswith("placeholder-")
        )
        self.fallback_reason: Optional[str] = None

        if self.is_live and settings.ENVIRONMENT in ("development", "test"):
            try:
                host = urlparse(self.base_url).hostname
                if host:
                    socket.getaddrinfo(host, 443)
            except socket.gaierror as exc:
                self.is_live = False
                self.fallback_reason = f"Supabase Storage host unreachable ({exc})"
                logger.warning(
                    "Supabase Storage host unreachable (%s). Falling back to local storage at %s.",
                    exc,
                    self.fallback_dir,
                )

    def _get_headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.service_role_key}",
            "apikey": self.service_role_key,
        }

    async def ensure_bucket_exists(self, bucket_name: str, public: bool = False) -> None:
        """Ensures a private storage bucket exists on Supabase."""
        if not self.is_live:
            # Ensure local fallback directory exists
            bucket_dir = self.fallback_dir / bucket_name
            bucket_dir.mkdir(parents=True, exist_ok=True)
            return

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(
                    f"{self.base_url}/storage/v1/bucket/{bucket_name}",
                    headers=self._get_headers(),
                )
                if res.status_code == 200:
                    return

                if res.status_code == 404:
                    # Create the private bucket
                    create_res = await client.post(
                        f"{self.base_url}/storage/v1/bucket",
                        headers={**self._get_headers(), "Content-Type": "application/json"},
                        json={
                            "id": bucket_name,
                            "name": bucket_name,
                            "public": public,
                            "file_size_limit": settings.STORAGE_MAX_FILE_SIZE_BYTES,
                        },
                    )
                    if create_res.status_code in (200, 201):
                        logger.info("Successfully created private Supabase bucket: %s", bucket_name)
                    else:
                        logger.warning(
                            "Supabase bucket creation returned status %d: %s",
                            create_res.status_code,
                            create_res.text,
                        )
        except Exception as e:
            logger.warning("Could not verify Supabase bucket existence: %s", e)

    async def upload_file(
        self,
        *,
        bucket: str,
        object_path: str,
        file_bytes: bytes,
        content_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Uploads an object into a private bucket.
        Validates file size limit and cleans up on failure.
        """
        # 1. Enforce file size limit
        if len(file_bytes) > settings.STORAGE_MAX_FILE_SIZE_BYTES:
            max_mb = settings.STORAGE_MAX_FILE_SIZE_BYTES / (1024 * 1024)
            raise ValidationException(
                message=f"File exceeds maximum allowed size of {max_mb:.0f} MB.",
                details={"file_size": len(file_bytes), "max_size": settings.STORAGE_MAX_FILE_SIZE_BYTES},
            )

        inferred_type = content_type or mimetypes.guess_type(object_path)[0] or "application/octet-stream"

        # 2. Upload to Supabase Storage if configured
        if self.is_live:
            try:
                await self.ensure_bucket_exists(bucket, public=False)
                url = f"{self.base_url}/storage/v1/object/{bucket}/{object_path}"
                headers = {
                    **self._get_headers(),
                    "Content-Type": inferred_type,
                    "x-upsert": "true",
                }
                async with httpx.AsyncClient(timeout=30.0) as client:
                    res = await client.post(url, headers=headers, content=file_bytes)
                    if res.status_code not in (200, 201):
                        logger.error("Supabase storage upload failed [%d]: %s", res.status_code, res.text)
                        raise StorageException(
                            message=f"Supabase storage upload failed: {res.text}",
                            details={"status_code": res.status_code},
                        )
                    return {"bucket": bucket, "path": object_path, "size": len(file_bytes), "live": True}
            except StorageException:
                raise
            except Exception as e:
                logger.error("Storage network error during upload: %s", e)
                raise StorageException(
                    message=f"Failed to upload object to Supabase storage: {str(e)}",
                    details={"object_path": object_path},
                )

        # 3. Transparent local fallback in development/test
        local_target = self.fallback_dir / bucket / object_path
        local_target.parent.mkdir(parents=True, exist_ok=True)
        local_target.write_bytes(file_bytes)
        logger.info("Saved file to development storage fallback: %s", local_target)
        return {"bucket": bucket, "path": object_path, "size": len(file_bytes), "live": False}

    async def create_signed_url(
        self,
        *,
        bucket: str,
        object_path: str,
        expires_in: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Generates a short-lived signed download URL after backend authorization.
        """
        expiry = expires_in or settings.STORAGE_SIGNED_URL_EXPIRY_SECONDS

        if self.is_live:
            try:
                url = f"{self.base_url}/storage/v1/object/sign/{bucket}/{object_path}"
                headers = {
                    **self._get_headers(),
                    "Content-Type": "application/json",
                }
                async with httpx.AsyncClient(timeout=10.0) as client:
                    res = await client.post(url, headers=headers, json={"expiresIn": expiry})
                    if res.status_code == 200:
                        data = res.json()
                        signed_path = data.get("signedURL")
                        full_signed_url = f"{self.base_url}/storage/v1{signed_path}"
                        return {
                            "signed_url": full_signed_url,
                            "expires_in": expiry,
                            "object_path": object_path,
                            "bucket": bucket,
                        }
                    logger.error("Failed to generate signed URL [%d]: %s", res.status_code, res.text)
                    raise StorageException(
                        message="Unable to generate signed download URL from Supabase.",
                        details={"status_code": res.status_code, "object_path": object_path},
                    )
            except StorageException:
                raise
            except Exception as e:
                logger.error("Error creating signed URL: %s", e)
                raise StorageException(message=f"Error requesting signed URL: {str(e)}")

        # Dev fallback: Return signed backend streaming route
        return {
            "signed_url": f"/api/v1/storage/stream/{bucket}/{object_path}?token=dev-signed-{uuid.uuid4().hex[:8]}",
            "expires_in": expiry,
            "object_path": object_path,
            "bucket": bucket,
            "is_dev_url": True,
        }

    async def download_file(self, *, bucket: str, object_path: str) -> bytes:
        """Downloads raw bytes for internal processing (e.g. Pandas analysis or ReportLab)."""
        if self.is_live:
            url = f"{self.base_url}/storage/v1/object/{bucket}/{object_path}"
            try:
                async with httpx.AsyncClient(timeout=30.0) as client:
                    res = await client.get(url, headers=self._get_headers())
                    if res.status_code == 200:
                        return res.content
                    logger.error("Download failed [%d]: %s", res.status_code, res.text)
                    local_target = self.fallback_dir / bucket / object_path
                    if local_target.exists():
                        logger.info("Found file in local fallback: %s", local_target)
                        return local_target.read_bytes()
                    raise StorageException(
                        message=f"Failed to retrieve file from storage: {res.status_code}",
                        details={"object_path": object_path},
                    )
            except StorageException:
                raise
            except Exception as e:
                local_target = self.fallback_dir / bucket / object_path
                if local_target.exists():
                    logger.info("Found file in local fallback after network exception: %s", local_target)
                    return local_target.read_bytes()
                logger.error("Error downloading file: %s", e)
                raise StorageException(message=f"Network error retrieving file: {str(e)}")

        # Dev fallback
        local_target = self.fallback_dir / bucket / object_path
        if not local_target.exists():
            raise StorageException(
                message="Target file not found in storage fallback.",
                details={"object_path": object_path},
            )
        return local_target.read_bytes()

    async def delete_file(self, *, bucket: str, object_path: str) -> bool:
        """Deletes object from storage bucket."""
        if self.is_live:
            url = f"{self.base_url}/storage/v1/object/{bucket}/{object_path}"
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    res = await client.delete(url, headers=self._get_headers())
                    if res.status_code in (200, 204, 404):
                        return True
                    logger.warning("Supabase storage delete returned [%d]: %s", res.status_code, res.text)
                    return False
            except Exception as e:
                logger.warning("Error deleting object from Supabase storage: %s", e)
                return False

        # Dev fallback
        local_target = self.fallback_dir / bucket / object_path
        if local_target.exists():
            try:
                local_target.unlink()
                return True
            except Exception as e:
                logger.warning("Error deleting local fallback file: %s", e)
                return False
        return True


    def get_local_file_size(self, *, bucket: str, object_path: str) -> int:
        """Returns file size in bytes if stored in local fallback directory, else 0."""
        local_target = self.fallback_dir / bucket / object_path
        if local_target.exists():
            try:
                return int(local_target.stat().st_size)
            except Exception:
                return 0
        return 0


storage_service = SupabaseStorageService()
