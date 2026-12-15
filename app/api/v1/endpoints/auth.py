from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import require_analytics_role
from app.core.config import get_settings
from app.core.security import (
    check_policy_for_role,
    compute_scope_context,
    create_access_token,
    extract_roles,
    normalize_role,
    verify_password,
)
from app.database import get_db
from app.models.schema_reflector import SchemaReflector

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])


class LoginRequest(BaseModel):
    email: str
    password: str


@router.get("/sso-config")
def analytics_sso_config():
    """Public non-sensitive indicator showing whether Keycloak SSO is configured."""
    settings = get_settings()
    return {
        "keycloak_configured": settings.keycloak_configured,
        "issuer_url": settings.keycloak_issuer_url or None,
        "client_id": settings.keycloak_client_id or None,
    }


@router.post("/login")
def analytics_login(body: LoginRequest, db: Session = Depends(get_db)):
    """
    Authenticate an authorized user directly against PBAS `faculty_profiles`,
    enforce the live `analytics_access_policies` table, and issue a compatible JWT token.
    """
    clean_email = (body.email or "").strip().lower()
    if not clean_email or not body.password:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email and password are required.")

    reflector = SchemaReflector(db)
    tbl_name = reflector.resolve_table_name(["faculty_profiles", "users"])
    if not tbl_name:
        raise HTTPException(status_code=500, detail="User directory table not found in database.")

    # Use direct SELECT on validated table name to avoid SQLite UUID/NUMERIC reflection coercion
    row = db.execute(
        text(f'SELECT * FROM "{tbl_name}" WHERE LOWER(email) = :email LIMIT 1'),
        {"email": clean_email},
    ).mappings().first()

    if not row or not verify_password(body.password, row.get("password_hash") or ""):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    if "is_active" in row and row.get("is_active") in (False, 0, "0", "false"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is inactive.")

    role = normalize_role(str(row.get("appraisal_role") or row.get("role") or ""))
    enabled, scope = check_policy_for_role(db, role)
    if not enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Analytics Portal access is currently disabled for role '{role or 'unknown'}'. "
                "Contact Super Admin to enable access."
            ),
        )

    school = str(row.get("school") or "").strip()
    dept = str(row.get("department") or "").strip()
    scope_ctx = compute_scope_context(db, scope, school, dept)

    profile = {
        "id": str(row.get("id") or ""),
        "email": row.get("email"),
        "full_name": row.get("full_name") or row.get("email"),
        "appraisal_role": role,
        "role": role,
        "school": school,
        "department": dept,
        "designation": row.get("designation") or "",
        "auth_provider": "local",
        **scope_ctx,
    }
    token = create_access_token({
        "sub": profile["id"],
        "email": profile["email"],
        "appraisal_role": role,
        "role": role,
        "school": profile["school"],
        "department": profile["department"],
    })
    return {"token": token, "access_token": token, "profile": profile}


@router.get("/me")
def analytics_me(claims: dict = Depends(require_analytics_role)):
    roles = sorted(extract_roles(claims))
    return {
        "email": claims.get("email") or "",
        "full_name": claims.get("full_name") or claims.get("email") or "",
        "appraisal_role": claims.get("appraisal_role") or claims.get("role") or (roles[0] if roles else ""),
        "roles": roles,
        "school": claims.get("school") or "",
        "department": claims.get("department") or "",
        "scope": claims.get("scope") or "all",
        "scope_label": claims.get("scope_label") or "All University",
        "allowed_schools": claims.get("allowed_schools"),
        "forced_school": claims.get("forced_school"),
        "forced_department": claims.get("forced_department"),
        "auth_provider": claims.get("auth_provider") or "local",
    }
