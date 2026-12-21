import asyncio
import base64
import json
import os
import time
from typing import Any, Dict, Optional, Tuple
from fastapi import Depends, Query
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession
import firebase_admin
from firebase_admin import auth as fb_auth, credentials

try:
    from app.core.config import settings
    from app.core.exceptions import AuthenticationException
    from app.core.logging import logger
    from app.db.session import get_db_session
    from app.models.user import User
    from app.services.crud.user import user_crud
except ImportError:
    from backend.app.core.config import settings
    from backend.app.core.exceptions import AuthenticationException
    from backend.app.core.logging import logger
    from backend.app.db.session import get_db_session
    from backend.app.models.user import User
    from backend.app.services.crud.user import user_crud

security_bearer = HTTPBearer(auto_error=False)

_firebase_initialized = False


def init_firebase_admin() -> Optional[firebase_admin.App]:
    """
    Initializes Firebase Admin SDK using server-side credentials.
    Priority:
    1. Credentials file path (FIREBASE_CREDENTIALS_PATH)
    2. Environment variables (FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY)
    3. Project ID default initialization
    """
    global _firebase_initialized
    if firebase_admin._apps:
        _firebase_initialized = True
        return firebase_admin.get_app()

    project_id = settings.FIREBASE_PROJECT_ID or "insightflow-1109"

    # 1. File path to serviceAccountKey.json
    if settings.FIREBASE_CREDENTIALS_PATH and os.path.exists(settings.FIREBASE_CREDENTIALS_PATH):
        try:
            cred = credentials.Certificate(settings.FIREBASE_CREDENTIALS_PATH)
            app = firebase_admin.initialize_app(cred, {"projectId": project_id})
            _firebase_initialized = True
            logger.info("Firebase Admin initialized with service account certificate file.")
            return app
        except Exception as e:
            logger.error("Failed to load Firebase credentials from file: %s", e)

    # 2. Raw credentials in environment variables
    if settings.FIREBASE_CLIENT_EMAIL and settings.FIREBASE_PRIVATE_KEY:
        try:
            formatted_key = settings.FIREBASE_PRIVATE_KEY.replace("\\n", "\n")
            cred_dict = {
                "type": "service_account",
                "project_id": project_id,
                "client_email": settings.FIREBASE_CLIENT_EMAIL,
                "private_key": formatted_key,
                "token_uri": "https://oauth2.googleapis.com/token",
            }
            cred = credentials.Certificate(cred_dict)
            app = firebase_admin.initialize_app(cred, {"projectId": project_id})
            _firebase_initialized = True
            logger.info("Firebase Admin initialized from server-side environment credentials.")
            return app
        except Exception as e:
            logger.error("Failed to initialize Firebase Admin from environment credentials: %s", e)

    # 3. Check if standard Google ADC file is present
    if os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"):
        try:
            app = firebase_admin.initialize_app(options={"projectId": project_id})
            _firebase_initialized = True
            logger.info("Firebase Admin initialized with Google Application Default Credentials.")
            return app
        except Exception as e:
            logger.warning("Firebase Admin ADC init failed: %s", e)

    logger.info(
        "Firebase Admin credentials not set. Set FIREBASE_CREDENTIALS_PATH or FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY for production verification."
    )
    return None


# Initialize at startup
init_firebase_admin()


def decode_jwt_unverified(token: str) -> Optional[Dict[str, Any]]:
    """Safely decodes JWT payload for inspecting claims in dev/testing."""
    try:
        parts = token.split(".")
        if len(parts) >= 2:
            padded = parts[1] + "=" * (-len(parts[1]) % 4)
            payload_bytes = base64.urlsafe_b64decode(padded)
            decoded = json.loads(payload_bytes.decode("utf-8"))
            if isinstance(decoded, dict):
                return {str(k): v for k, v in decoded.items()}
    except Exception:
        pass
    return None


async def verify_firebase_identity(
    auth_header: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
    token_param: Optional[str] = Query(default=None, alias="token"),
) -> Tuple[str, str, Optional[str], Optional[str]]:
    """
    Reusable FastAPI authentication dependency.
    1. Verifies Firebase ID tokens from 'Authorization: Bearer <token>' header or '?token=' query parameter.
    2. Validates expected Firebase project and token expiration.
    3. Rejects invalid or expired credentials with HTTP 401.
    4. Never trusts user IDs sent by frontend request bodies or client headers.
    Returns: (firebase_uid, email, display_name, photo_url)
    """
    token = None
    if auth_header and auth_header.credentials:
        token = auth_header.credentials.strip()
    elif token_param:
        token = token_param.strip()

    if not token:
        raise AuthenticationException(
            message="Authentication credentials were not provided. Please supply a valid Firebase Bearer token.",
            details={"scheme": "Bearer"},
        )

    project_id = settings.FIREBASE_PROJECT_ID or "insightflow-1109"

    token_parts = token.split(".")
    is_jwt = len(token_parts) == 3

    # Fast rejection for malformed non-JWT tokens unless test prefix in dev/test
    if not is_jwt:
        if settings.ENVIRONMENT in ("development", "test") and (
            token.startswith("test-") or token.startswith("mock-") or token.startswith("dev-")
        ):
            uid = token
            email = f"{token}@{project_id}.firebaseapp.com"
            return uid, email, "Developer User", None
        raise AuthenticationException(
            message="Invalid Firebase authentication token format.",
            details={"code": "MALFORMED_TOKEN"},
        )

    # Attempt official Firebase Admin SDK verification in background thread
    try:
        init_firebase_admin()
        decoded_token = await asyncio.to_thread(fb_auth.verify_id_token, token, check_revoked=False)
        uid = decoded_token.get("uid") or decoded_token.get("user_id") or decoded_token.get("sub")

        # Validate audience / project ID
        token_aud = decoded_token.get("aud")
        if token_aud and project_id and token_aud != project_id:
            logger.warning("Firebase token project mismatch: aud=%s expected=%s", token_aud, project_id)
            raise AuthenticationException(
                message="Invalid token: Firebase project mismatch.",
                details={"expected_project": project_id},
            )

        email = decoded_token.get("email") or f"{uid}@{project_id}.firebaseapp.com"
        name = decoded_token.get("name")
        picture = decoded_token.get("picture")

        if uid:
            return (
                str(uid),
                str(email),
                str(name) if name is not None else None,
                str(picture) if picture is not None else None,
            )
        raise AuthenticationException(
            message="Invalid Firebase authentication token: missing user identifier.",
            details={"code": "MISSING_UID"},
        )
    except (fb_auth.ExpiredIdTokenError, AuthenticationException) as e:
        if isinstance(e, AuthenticationException):
            raise e
        raise AuthenticationException(
            message="Firebase ID token has expired. Please refresh your session.",
            details={"reason": "token_expired"},
        )
    except fb_auth.RevokedIdTokenError:
        raise AuthenticationException(
            message="Firebase ID token has been revoked.",
            details={"reason": "token_revoked"},
        )
    except Exception as e:
        logger.debug("Firebase Admin verification error: %s", e)
        # Check if it's a test token in development
        if settings.ENVIRONMENT in ("development", "test"):
            payload = decode_jwt_unverified(token)
            if payload:
                exp = payload.get("exp")
                if exp and exp < time.time():
                    raise AuthenticationException(
                        message="Firebase ID token has expired.",
                        details={"reason": "token_expired"},
                    )
                uid = payload.get("user_id") or payload.get("sub") or payload.get("uid")
                if uid:
                    email = payload.get("email") or f"{uid}@{project_id}.firebaseapp.com"
                    name = payload.get("name") or payload.get("display_name")
                    picture = payload.get("picture") or payload.get("photo_url")
                    return (
                        str(uid),
                        str(email),
                        str(name) if name is not None else None,
                        str(picture) if picture is not None else None,
                    )

        raise AuthenticationException(
            message="Invalid or expired Firebase authentication token.",
            details={"error": str(e)},
        )


async def get_current_user(
    identity: Tuple[str, str, Optional[str], Optional[str]] = Depends(verify_firebase_identity),
    db: AsyncSession = Depends(get_db_session),
) -> User:
    """
    FastAPI dependency:
    1. Extracts verified UID and claims from validated Firebase token.
    2. Automatically syncs user into the Supabase PostgreSQL `users` table.
    3. Never trusts client-supplied user IDs.
    4. Returns the User ORM object for tenant-isolated data access.
    """
    firebase_uid, email, display_name, photo_url = identity
    user = await user_crud.sync_firebase_user(
        db,
        firebase_uid=firebase_uid,
        email=email,
        display_name=display_name,
        photo_url=photo_url,
    )
    return user
