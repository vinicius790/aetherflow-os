"""Typed application settings for AETHERFLOW Enterprise API."""

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator

try:
    from dotenv import dotenv_values
except ImportError:  # pragma: no cover - optional fallback when python-dotenv is absent
    dotenv_values = None  # type: ignore[assignment]


_ENV_PREFIX = "AETHER_"
_ALLOWED_DB_SCHEMES = frozenset(
    {"postgresql", "postgresql+asyncpg", "postgresql+psycopg", "postgres", "sqlite", "sqlite+aiosqlite"}
)
_ALLOWED_REDIS_SCHEMES = frozenset({"redis", "rediss", "unix"})


def _parse_str_list(raw: Any) -> list[str]:
    """Parse list[str] from Python sequences, JSON arrays, or comma-separated strings."""
    if raw is None:
        return []
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return []
        if text.startswith("["):
            parsed = json.loads(text)
            if not isinstance(parsed, list):
                raise ValueError("Expected JSON array for list setting")
            return [str(item).strip() for item in parsed if str(item).strip()]
        return [part.strip() for part in text.split(",") if part.strip()]
    if isinstance(raw, (list, tuple, set, frozenset)):
        return [str(item).strip() for item in raw if str(item).strip()]
    raise ValueError(f"Cannot parse list of strings from type {type(raw).__name__}")


def _load_dotenv_file(env_file: str | Path | None) -> dict[str, str]:
    if env_file is None or dotenv_values is None:
        return {}
    path = Path(env_file)
    if not path.is_file():
        return {}
    return {k: v for k, v in dotenv_values(path).items() if v is not None}


class AetherSettings(BaseModel):
    """
    Strongly-typed runtime settings for AETHERFLOW API.

    Values are resolved in priority order:
    1. Explicit constructor keyword arguments
    2. Environment variables (`AETHER_<FIELD_NAME>` or `<FIELD_NAME>`)
    3. Optional `.env` file (`AETHER_ENV_FILE`)
    4. Safe typed defaults
    """

    model_config = ConfigDict(
        frozen=True,
        extra="ignore",
        str_strip_whitespace=True,
    )

    app_name: str = Field(default="AETHERFLOW Enterprise API", min_length=1)
    app_version: str = Field(default="3.0.0", min_length=1)
    environment: Literal["development", "staging", "production", "test"] = "development"
    debug: bool = False
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"

    database_url: str = Field(
        default="postgresql+asyncpg://aether:aether_dev_password@localhost:5432/aetherflow",
        description="TimescaleDB / PostgreSQL connection URI.",
    )
    redis_url: str = Field(
        default="redis://localhost:6379/0",
        description="Redis cache and pub/sub broker URI.",
    )

    oidc_issuer: str = Field(
        default="https://auth.aetherflow.internal/realms/aetherflow",
        description="OIDC Identity Provider issuer URL.",
    )
    oidc_audience: str | None = Field(
        default="aetherflow-api",
        description="Expected JWT `aud` claim; set to None to skip audience check.",
    )
    oidc_jwks_url: str | None = Field(
        default=None,
        description="Optional explicit JWKS URI overriding OIDC discovery.",
    )
    oidc_algorithms: list[str] = Field(
        default_factory=lambda: ["RS256", "ES256"],
        description="Permitted JWS signing algorithms (`none` is always forbidden).",
    )
    oidc_jwks_cache_ttl_seconds: int = Field(default=300, ge=10, le=86_400)
    jwt_leeway_seconds: int = Field(default=30, ge=0, le=300)
    jwt_hs256_secret: SecretStr | None = Field(
        default=None,
        description="Optional symmetric HMAC secret when HS* algorithms are enabled.",
    )
    oidc_client_id: str | None = Field(
        default=None,
        description="Optional OIDC client ID used to extract Keycloak `resource_access.<client>.roles`.",
    )

    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"],
        description="Allowed CORS origins for browser clients.",
    )

    max_sparse_mesh_cells: int = Field(
        default=262_144,
        ge=9,
        le=4_194_304,
        description="Upper bound on 2D sparse CFD mesh cells (rows * cols; default 512x512).",
    )

    problem_base_uri: str = Field(
        default="https://api.aetherflow.io/problems",
        description="Base URI for RFC 7807 `type` problem identifiers.",
    )
    otel_service_name: str = Field(default="aetherflow-api", min_length=1)
    request_timeout_seconds: float = Field(default=30.0, gt=0.0, le=300.0)

    @model_validator(mode="before")
    @classmethod
    def _populate_from_environment(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data

        merged = dict(data)
        env_file = merged.pop("_env_file", None) or os.getenv(f"{_ENV_PREFIX}ENV_FILE")
        dotenv_map = _load_dotenv_file(env_file)

        for field_name in cls.model_fields:
            if field_name in merged:
                continue
            upper_name = field_name.upper()
            prefixed_key = f"{_ENV_PREFIX}{upper_name}"

            if prefixed_key in os.environ:
                merged[field_name] = os.environ[prefixed_key]
            elif upper_name in os.environ:
                merged[field_name] = os.environ[upper_name]
            elif prefixed_key in dotenv_map:
                merged[field_name] = dotenv_map[prefixed_key]
            elif upper_name in dotenv_map:
                merged[field_name] = dotenv_map[upper_name]

        return merged

    @field_validator("database_url")
    @classmethod
    def _validate_database_url(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme.lower() not in _ALLOWED_DB_SCHEMES:
            allowed = ", ".join(sorted(_ALLOWED_DB_SCHEMES))
            raise ValueError(f"Unsupported database_url scheme '{parsed.scheme}'. Allowed: {allowed}")
        if not parsed.scheme.startswith("sqlite") and not parsed.netloc:
            raise ValueError("database_url must include host/netloc")
        return value

    @field_validator("redis_url")
    @classmethod
    def _validate_redis_url(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme.lower() not in _ALLOWED_REDIS_SCHEMES:
            allowed = ", ".join(sorted(_ALLOWED_REDIS_SCHEMES))
            raise ValueError(f"Unsupported redis_url scheme '{parsed.scheme}'. Allowed: {allowed}")
        if parsed.scheme != "unix" and not parsed.netloc:
            raise ValueError("redis_url must include host/netloc")
        return value

    @field_validator("oidc_issuer", "problem_base_uri")
    @classmethod
    def _validate_http_url(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
            raise ValueError(f"Expected valid http(s) URL, got '{value}'")
        return value.rstrip("/")

    @field_validator("oidc_jwks_url")
    @classmethod
    def _validate_optional_http_url(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        parsed = urlparse(value)
        if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
            raise ValueError(f"Expected valid http(s) JWKS URL, got '{value}'")
        return value

    @field_validator("oidc_algorithms", mode="before")
    @classmethod
    def _validate_oidc_algorithms(cls, value: Any) -> list[str]:
        algs = [alg.upper() for alg in _parse_str_list(value)]
        if not algs:
            raise ValueError("oidc_algorithms must contain at least one algorithm")
        if "NONE" in algs:
            raise ValueError("Insecure 'none' JWT algorithm is forbidden")
        return algs

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _validate_cors_origins(cls, value: Any) -> list[str]:
        origins = _parse_str_list(value)
        validated: list[str] = []
        for origin in origins:
            if origin == "*":
                validated.append(origin)
                continue
            parsed = urlparse(origin)
            if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
                raise ValueError(f"Invalid CORS origin '{origin}': expected http(s) origin or '*'")
            validated.append(f"{parsed.scheme.lower()}://{parsed.netloc}")
        return validated

    @model_validator(mode="after")
    def _validate_production_invariants(self) -> AetherSettings:
        if self.environment == "production":
            if "*" in self.cors_origins:
                raise ValueError("Wildcard '*' CORS origin is forbidden in production")
            if self.debug:
                raise ValueError("debug=True is forbidden in production")
        return self

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def oidc_discovery_url(self) -> str:
        return f"{self.oidc_issuer.rstrip('/')}/.well-known/openid-configuration"

    @classmethod
    def from_env(cls, env_file: str | Path | None = None, **overrides: Any) -> AetherSettings:
        """Instantiate settings explicitly from environment and optional `.env` file."""
        payload = dict(overrides)
        if env_file is not None:
            payload["_env_file"] = str(env_file)
        return cls(**payload)


@lru_cache(maxsize=1)
def get_settings() -> AetherSettings:
    """Return cached singleton settings instance for FastAPI dependency injection."""
    return AetherSettings()


def clear_settings_cache() -> None:
    """Reset cached settings (primarily for tests when environment variables change)."""
    get_settings.cache_clear()
