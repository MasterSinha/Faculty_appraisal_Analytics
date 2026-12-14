from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt
from fastapi import HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials

from app.core.config import get_settings
from app.core.constants import ALLOWED_ROLES


def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not plain_password or not hashed_password:
        return False
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False


def create_access_token(payload: dict[str, Any], expires_hours: int = 24 * 7) -> str:
    settings = get_settings()
    to_encode = dict(payload)
    to_encode["exp"] = datetime.now(timezone.utc) + timedelta(hours=expires_hours)
    return jwt.encode(to_encode, settings.jwt_secret_key, algorithm="HS256")


def extract_roles(payload: dict[str, Any]) -> set[str]:
    """Extract normalized role set from PBAS JWTs (`appraisal_role`, `role`, `user_role`, or `roles`)."""
    roles: set[str] = set()
    for key in ("appraisal_role", "role", "user_role"):
        val = payload.get(key)
        if isinstance(val, str) and val.strip():
            roles.add(val.strip().lower())
    raw_roles = payload.get("roles")
    if isinstance(raw_roles, list):
        for item in raw_roles:
            if isinstance(item, str) and item.strip():
                roles.add(item.strip().lower())
    return roles


def verify_analytics_role(credentials: HTTPAuthorizationCredentials | None) -> dict:
    """Verify authorization token and ensure the user possesses an authorized HR/leadership role."""
    settings = get_settings()
    if not settings.require_auth:
        return {"email": "dev@local", "appraisal_role": "admin", "role": "admin", "auth_disabled": True}

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is required.",
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.jwt_secret_key,
            algorithms=["HS256"],
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc

    roles = extract_roles(payload)
    if not (roles & ALLOWED_ROLES):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions. Authorized roles: HR, Admin, Director, Dean, Registrar, or VC.",
        )

    return payload
