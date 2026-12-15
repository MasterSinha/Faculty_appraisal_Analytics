from functools import lru_cache
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = Field(..., alias="DATABASE_URL")
    jwt_secret_key: str = Field(..., alias="JWT_SECRET_KEY")
    allowed_origins: str = Field(
        "http://localhost:5173,http://localhost:5174,http://localhost:5175,http://localhost:8080",
        alias="ALLOWED_ORIGINS",
    )
    require_auth: bool = Field(True, alias="REQUIRE_AUTH")
    environment: str = Field("development", alias="ENVIRONMENT")

    # Optional Keycloak OIDC SSO verification (mirrors Faculty_appraisal/src/setup/local_auth.py)
    keycloak_issuer_url: str = Field("", alias="KEYCLOAK_ISSUER_URL")
    keycloak_jwks_uri: str = Field("", alias="KEYCLOAK_JWKS_URI")
    keycloak_client_id: str = Field("", alias="KEYCLOAK_CLIENT_ID")
    keycloak_audience: str = Field("", alias="KEYCLOAK_AUDIENCE")
    keycloak_jwks_cache_ttl_seconds: int = Field(300, alias="KEYCLOAK_JWKS_CACHE_TTL_SECONDS")
    keycloak_verify_aud: bool = Field(False, alias="KEYCLOAK_VERIFY_AUD")

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() == "production"

    @property
    def cors_origins(self) -> List[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def resolved_jwks_uri(self) -> str:
        if self.keycloak_jwks_uri.strip():
            return self.keycloak_jwks_uri.strip()
        issuer = self.keycloak_issuer_url.strip().rstrip("/")
        if issuer:
            return f"{issuer}/protocol/openid-connect/certs"
        return ""

    @property
    def keycloak_configured(self) -> bool:
        return bool(self.resolved_jwks_uri)


@lru_cache
def get_settings() -> Settings:
    return Settings()
