from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import require_analytics_role
from app.core.constants import ALLOWED_ROLES
from app.core.security import create_access_token, extract_roles, verify_password
from app.database import get_db
from app.models.schema_reflector import SchemaReflector

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])


class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/login")
def analytics_login(body: LoginRequest, db: Session = Depends(get_db)):
    """
    Authenticate an HR, Admin, Director, Dean, Registrar, or VC account directly
    against PBAS `faculty_profiles` and issue a compatible JWT token.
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

    role = str(row.get("appraisal_role") or row.get("role") or "").strip().lower()
    if role not in ALLOWED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{role or 'unknown'}' does not have access to HR & Executive Analytics.",
        )

    profile = {
        "id": str(row.get("id") or ""),
        "email": row.get("email"),
        "full_name": row.get("full_name") or row.get("email"),
        "appraisal_role": role,
        "role": role,
        "school": row.get("school") or "",
        "department": row.get("department") or "",
        "designation": row.get("designation") or "",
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
        "appraisal_role": claims.get("appraisal_role") or claims.get("role") or (roles[0] if roles else ""),
        "roles": roles,
        "school": claims.get("school") or "",
        "department": claims.get("department") or "",
    }
