"""JWT/OIDC token verification and 6-role RBAC authorization for AETHERFLOW."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import time
from enum import Enum
from typing import Any, Callable, Iterable

import httpx
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field

from app.core.config import AetherSettings, get_settings
from app.core.errors import AuthenticationError, AuthorizationError, ServiceUnavailableError

try:
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec, ed25519, padding, rsa, utils
except ImportError:  # pragma: no cover - pure-Python fallback used when cryptography is absent
    InvalidSignature = Exception  # type: ignore[assignment,misc]
    hashes = None  # type: ignore[assignment]
    ec = ed25519 = padding = rsa = utils = None  # type: ignore[assignment]


class Role(str, Enum):
    """Canonical RBAC roles for AETHERFLOW enterprise operations."""

    VIEWER = "Viewer"
    THERMAL_ENGINEER = "ThermalEngineer"
    SRE_ONCALL = "SRE_OnCall"
    FINOPS_LEAD = "FinOpsLead"
    CAB_APPROVER = "CAB_Approver"
    PLATFORM_ADMIN = "PlatformAdmin"


class Permission(str, Enum):
    """Fine-grained resource/action permissions enforced across API endpoints."""

    TELEMETRY_READ = "telemetry:read"
    TELEMETRY_STREAM = "telemetry:stream"
    TELEMETRY_WRITE = "telemetry:write"

    CFD_READ = "cfd:read"
    CFD_SIMULATE = "cfd:simulate"
    CFD_SNAPSHOT_WRITE = "cfd:snapshot:write"

    SRE_READ = "sre:read"
    SRE_CANARY_EVALUATE = "sre:canary:evaluate"
    SRE_ROLLBACK_TRIGGER = "sre:rollback:trigger"
    INCIDENT_MANAGE = "incident:manage"

    FINOPS_READ = "finops:read"
    FINOPS_EXPORT = "finops:export"
    FINOPS_BUDGET_WRITE = "finops:budget:write"

    CAB_READ = "cab:read"
    CAB_PROPOSE = "cab:propose"
    CAB_APPROVE = "cab:approve"

    AUDIT_READ = "audit:read"
    CONNECTOR_MANAGE = "connector:manage"
    PLATFORM_ADMIN = "platform:admin"


_VIEWER_BASE: frozenset[Permission] = frozenset(
    {
        Permission.TELEMETRY_READ,
        Permission.TELEMETRY_STREAM,
        Permission.CFD_READ,
        Permission.SRE_READ,
        Permission.FINOPS_READ,
        Permission.CAB_READ,
    }
)

ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    Role.VIEWER: _VIEWER_BASE,
    Role.THERMAL_ENGINEER: _VIEWER_BASE
    | frozenset(
        {
            Permission.CFD_SIMULATE,
            Permission.CFD_SNAPSHOT_WRITE,
            Permission.CAB_PROPOSE,
        }
    ),
    Role.SRE_ONCALL: _VIEWER_BASE
    | frozenset(
        {
            Permission.TELEMETRY_WRITE,
            Permission.CFD_SIMULATE,
            Permission.SRE_CANARY_EVALUATE,
            Permission.SRE_ROLLBACK_TRIGGER,
            Permission.INCIDENT_MANAGE,
            Permission.CAB_PROPOSE,
        }
    ),
    Role.FINOPS_LEAD: _VIEWER_BASE
    | frozenset(
        {
            Permission.FINOPS_EXPORT,
            Permission.FINOPS_BUDGET_WRITE,
            Permission.CAB_PROPOSE,
            Permission.AUDIT_READ,
        }
    ),
    Role.CAB_APPROVER: _VIEWER_BASE
    | frozenset(
        {
            Permission.CAB_PROPOSE,
            Permission.CAB_APPROVE,
            Permission.AUDIT_READ,
        }
    ),
    Role.PLATFORM_ADMIN: frozenset(Permission),
}

# String-keyed exportable representation of the permission matrix for inspection/API endpoints.
PERMISSION_MATRIX: dict[str, tuple[str, ...]] = {
    role.value: tuple(sorted(perm.value for perm in perms))
    for role, perms in ROLE_PERMISSIONS.items()
}

_ROLE_NORMALIZATION_MAP: dict[str, Role] = {
    "viewer": Role.VIEWER,
    "thermalengineer": Role.THERMAL_ENGINEER,
    "thermal_engineer": Role.THERMAL_ENGINEER,
    "thermal-engineer": Role.THERMAL_ENGINEER,
    "sre_oncall": Role.SRE_ONCALL,
    "sre-oncall": Role.SRE_ONCALL,
    "sreoncall": Role.SRE_ONCALL,
    "finopslead": Role.FINOPS_LEAD,
    "finops_lead": Role.FINOPS_LEAD,
    "finops-lead": Role.FINOPS_LEAD,
    "cab_approver": Role.CAB_APPROVER,
    "cab-approver": Role.CAB_APPROVER,
    "cabapprover": Role.CAB_APPROVER,
    "platformadmin": Role.PLATFORM_ADMIN,
    "platform_admin": Role.PLATFORM_ADMIN,
    "platform-admin": Role.PLATFORM_ADMIN,
}

# RFC 8017 EMSA-PKCS1-v1_5 ASN.1 DER DigestInfo prefixes
_PKCS1_DIGEST_PREFIXES: dict[str, tuple[Any, bytes]] = {
    "RS256": (hashlib.sha256, bytes.fromhex("3031300d060960864801650304020105000420")),
    "RS384": (hashlib.sha384, bytes.fromhex("3041300d060960864801650304020205000430")),
    "RS512": (hashlib.sha512, bytes.fromhex("3051300d060960864801650304020305000440")),
}

_HMAC_ALGORITHMS: dict[str, Any] = {
    "HS256": hashlib.sha256,
    "HS384": hashlib.sha384,
    "HS512": hashlib.sha512,
}


def resolve_permissions(roles: Iterable[Role]) -> frozenset[Permission]:
    """Compute the union of permissions granted by the given roles."""
    granted: set[Permission] = set()
    for role in roles:
        granted.update(ROLE_PERMISSIONS.get(role, frozenset()))
    return frozenset(granted)


def normalize_role(raw_role: str) -> Role | None:
    """Map canonical or IdP-formatted role strings to a `Role` enum member."""
    cleaned = raw_role.strip()
    try:
        return Role(cleaned)
    except ValueError:
        return _ROLE_NORMALIZATION_MAP.get(cleaned.lower())


class Principal(BaseModel):
    """Authenticated caller identity, roles, and resolved RBAC permissions."""

    model_config = ConfigDict(frozen=True)

    subject: str
    email: str | None = None
    name: str | None = None
    roles: tuple[Role, ...] = ()
    permissions: frozenset[Permission] = Field(default_factory=frozenset)
    raw_roles: tuple[str, ...] = ()
    tenant_id: str | None = None
    token_id: str | None = None
    claims: dict[str, Any] = Field(default_factory=dict)

    def has_role(self, role: Role) -> bool:
        return role in self.roles

    def has_permission(self, permission: Permission | str) -> bool:
        perm = Permission(permission) if isinstance(permission, str) else permission
        return perm in self.permissions

    def has_all_permissions(self, *permissions: Permission | str) -> bool:
        return all(self.has_permission(p) for p in permissions)

    def has_any_permission(self, *permissions: Permission | str) -> bool:
        return any(self.has_permission(p) for p in permissions)


def _b64url_decode(segment: str) -> bytes:
    if not segment or not isinstance(segment, str):
        raise AuthenticationError("Malformed JWT segment.")
    padded = segment + "=" * (-len(segment) % 4)
    try:
        return base64.urlsafe_b64decode(padded.encode("ascii"))
    except Exception as exc:
        raise AuthenticationError("Invalid base64url encoding in JWT.") from exc


def _b64url_uint(segment: str) -> int:
    raw = _b64url_decode(segment)
    if not raw:
        raise AuthenticationError("Empty integer component in JWK.")
    return int.from_bytes(raw, "big")


def _verify_rsa_pkcs1_pure(
    *,
    alg: str,
    signing_input: bytes,
    signature: bytes,
    jwk: dict[str, Any],
    min_rsa_bits: int,
) -> bool:
    """Verify RSASSA-PKCS1-v1_5 signature per RFC 8017 using Python standard library."""
    hash_fn, digest_prefix = _PKCS1_DIGEST_PREFIXES[alg]
    try:
        n = _b64url_uint(str(jwk["n"]))
        e = _b64url_uint(str(jwk["e"]))
    except KeyError as exc:
        raise AuthenticationError("RSA JWK is missing modulus or exponent.") from exc

    if e < 3 or n.bit_length() < min_rsa_bits:
        return False

    em_len = (n.bit_length() + 7) // 8
    if len(signature) != em_len:
        return False

    s_int = int.from_bytes(signature, "big")
    if s_int >= n:
        return False

    digest = hash_fn(signing_input).digest()
    t_bytes = digest_prefix + digest
    ps_len = em_len - len(t_bytes) - 3
    if ps_len < 8:
        return False

    expected_em = b"\x00\x01" + (b"\xff" * ps_len) + b"\x00" + t_bytes
    m_int = pow(s_int, e, n)
    actual_em = m_int.to_bytes(em_len, "big")
    return hmac.compare_digest(actual_em, expected_em)


def _verify_with_cryptography(
    *,
    alg: str,
    signing_input: bytes,
    signature: bytes,
    jwk: dict[str, Any],
    min_rsa_bits: int,
) -> bool:
    """Verify asymmetric JWS signatures using `cryptography` when installed."""
    assert hashes is not None  # checked by caller

    hash_map = {
        "256": hashes.SHA256(),
        "384": hashes.SHA384(),
        "512": hashes.SHA512(),
    }

    kty = str(jwk.get("kty", "")).upper()
    try:
        if kty == "RSA" and alg[:2] in {"RS", "PS"}:
            n = _b64url_uint(str(jwk["n"]))
            e = _b64url_uint(str(jwk["e"]))
            if e < 3 or n.bit_length() < min_rsa_bits:
                return False
            pub = rsa.RSAPublicNumbers(e, n).public_key()
            h_alg = hash_map[alg[2:]]
            pad = (
                padding.PSS(mgf=padding.MGF1(h_alg), salt_length=h_alg.digest_size)
                if alg.startswith("PS")
                else padding.PKCS1v15()
            )
            pub.verify(signature, signing_input, pad, h_alg)
            return True

        if kty == "EC" and alg.startswith("ES"):
            curve_map = {
                "P-256": (ec.SECP256R1(), 32, hashes.SHA256()),
                "P-384": (ec.SECP384R1(), 48, hashes.SHA384()),
                "P-521": (ec.SECP521R1(), 66, hashes.SHA512()),
            }
            crv_name = str(jwk.get("crv", ""))
            if crv_name not in curve_map:
                return False
            curve, coord_size, h_alg = curve_map[crv_name]
            if len(signature) != 2 * coord_size:
                return False
            x = _b64url_uint(str(jwk["x"]))
            y = _b64url_uint(str(jwk["y"]))
            pub = ec.EllipticCurvePublicNumbers(x, y, curve).public_key()
            r = int.from_bytes(signature[:coord_size], "big")
            s = int.from_bytes(signature[coord_size:], "big")
            der_sig = utils.encode_dss_signature(r, s)
            pub.verify(der_sig, signing_input, ec.ECDSA(h_alg))
            return True

        if kty == "OKP" and alg == "EDDSA" and jwk.get("crv") == "Ed25519":
            raw_pub = _b64url_decode(str(jwk["x"]))
            pub = ed25519.Ed25519PublicKey.from_public_bytes(raw_pub)
            pub.verify(signature, signing_input)
            return True
    except (InvalidSignature, KeyError, ValueError):
        return False
    return False


def _verify_jwk_signature(
    *,
    alg: str,
    signing_input: bytes,
    signature: bytes,
    jwk: dict[str, Any],
    min_rsa_bits: int,
) -> bool:
    if hashes is not None:
        return _verify_with_cryptography(
            alg=alg,
            signing_input=signing_input,
            signature=signature,
            jwk=jwk,
            min_rsa_bits=min_rsa_bits,
        )
    if alg in _PKCS1_DIGEST_PREFIXES and str(jwk.get("kty", "")).upper() == "RSA":
        return _verify_rsa_pkcs1_pure(
            alg=alg,
            signing_input=signing_input,
            signature=signature,
            jwk=jwk,
            min_rsa_bits=min_rsa_bits,
        )
    raise AuthenticationError(
        f"Algorithm '{alg}' requires the 'cryptography' package to be installed."
    )


class OIDCJWTVerifier:
    """Async OIDC discovery, JWKS caching, and RFC 7519 JWT validation engine."""

    def __init__(
        self,
        settings: AetherSettings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        static_jwks: dict[str, Any] | None = None,
        min_rsa_bits: int = 2048,
    ) -> None:
        self.settings = settings
        self._transport = transport
        self._min_rsa_bits = min_rsa_bits
        self._lock = asyncio.Lock()
        self._jwks_uri: str | None = settings.oidc_jwks_url
        self._cached_keys: list[dict[str, Any]] = list(static_jwks.get("keys", [])) if static_jwks else []
        self._cache_expires_at: float = float("inf") if static_jwks is not None else 0.0
        self._last_refresh_at: float = 0.0

    async def _fetch_jwks(self, *, force: bool = False) -> list[dict[str, Any]]:
        now = time.monotonic()
        if not force and self._cached_keys and now < self._cache_expires_at:
            return self._cached_keys

        async with self._lock:
            now = time.monotonic()
            if not force and self._cached_keys and now < self._cache_expires_at:
                return self._cached_keys
            if force and self._last_refresh_at and (now - self._last_refresh_at) < 5.0:
                return self._cached_keys

            client_kwargs: dict[str, Any] = {"timeout": min(self.settings.request_timeout_seconds, 10.0)}
            if self._transport is not None:
                client_kwargs["transport"] = self._transport

            try:
                async with httpx.AsyncClient(**client_kwargs) as client:
                    if not self._jwks_uri:
                        disc_resp = await client.get(self.settings.oidc_discovery_url)
                        disc_resp.raise_for_status()
                        disc_data = disc_resp.json()
                        jwks_uri = disc_data.get("jwks_uri")
                        if not isinstance(jwks_uri, str) or not jwks_uri:
                            raise ServiceUnavailableError("OIDC discovery document missing 'jwks_uri'.")
                        self._jwks_uri = jwks_uri

                    jwks_resp = await client.get(self._jwks_uri)
                    jwks_resp.raise_for_status()
                    jwks_data = jwks_resp.json()
            except ServiceUnavailableError:
                raise
            except Exception as exc:
                raise ServiceUnavailableError(
                    f"Unable to retrieve OIDC JWKS from identity provider: {type(exc).__name__}"
                ) from exc

            keys = jwks_data.get("keys")
            if not isinstance(keys, list):
                raise ServiceUnavailableError("OIDC JWKS response missing 'keys' array.")

            self._cached_keys = [k for k in keys if isinstance(k, dict)]
            self._last_refresh_at = time.monotonic()
            self._cache_expires_at = self._last_refresh_at + self.settings.oidc_jwks_cache_ttl_seconds
            return self._cached_keys

    @staticmethod
    def _select_candidate_keys(
        keys: list[dict[str, Any]],
        *,
        kid: str | None,
        alg: str,
    ) -> list[dict[str, Any]]:
        candidates: list[dict[str, Any]] = []
        for jwk in keys:
            use = jwk.get("use")
            if use is not None and use != "sig":
                continue
            key_alg = jwk.get("alg")
            if key_alg is not None and str(key_alg).upper() != alg:
                continue
            if kid is not None and jwk.get("kid") != kid:
                continue
            candidates.append(jwk)
        return candidates

    def _validate_claims(self, claims: dict[str, Any]) -> None:
        now = time.time()
        leeway = self.settings.jwt_leeway_seconds

        exp = claims.get("exp")
        if not isinstance(exp, (int, float)) or isinstance(exp, bool):
            raise AuthenticationError("Token missing numeric 'exp' claim.")
        if now > float(exp) + leeway:
            raise AuthenticationError("Bearer token has expired.")

        nbf = claims.get("nbf")
        if nbf is not None:
            if not isinstance(nbf, (int, float)) or isinstance(nbf, bool):
                raise AuthenticationError("Token 'nbf' claim must be numeric.")
            if now + leeway < float(nbf):
                raise AuthenticationError("Bearer token is not active yet.")

        iat = claims.get("iat")
        if iat is not None and (not isinstance(iat, (int, float)) or isinstance(iat, bool)):
            raise AuthenticationError("Token 'iat' claim must be numeric.")

        iss = claims.get("iss")
        if not isinstance(iss, str) or iss.rstrip("/") != self.settings.oidc_issuer.rstrip("/"):
            raise AuthenticationError("Token issuer mismatch.")

        expected_aud = self.settings.oidc_audience
        if expected_aud:
            aud = claims.get("aud")
            if isinstance(aud, str):
                aud_values = {aud}
            elif isinstance(aud, list):
                aud_values = {str(item) for item in aud}
            else:
                aud_values = set()
            if expected_aud not in aud_values:
                raise AuthenticationError("Token audience mismatch.")

        sub = claims.get("sub")
        if not isinstance(sub, str) or not sub.strip():
            raise AuthenticationError("Token missing valid 'sub' claim.")

    def _extract_roles(self, claims: dict[str, Any]) -> tuple[tuple[Role, ...], tuple[str, ...]]:
        raw_role_names: list[str] = []

        direct_roles = claims.get("roles")
        if isinstance(direct_roles, list):
            raw_role_names.extend(str(r) for r in direct_roles)
        elif isinstance(direct_roles, str):
            raw_role_names.extend(r for r in direct_roles.split() if r)

        realm_access = claims.get("realm_access")
        if isinstance(realm_access, dict) and isinstance(realm_access.get("roles"), list):
            raw_role_names.extend(str(r) for r in realm_access["roles"])

        resource_access = claims.get("resource_access")
        if isinstance(resource_access, dict) and self.settings.oidc_client_id:
            client_access = resource_access.get(self.settings.oidc_client_id)
            if isinstance(client_access, dict) and isinstance(client_access.get("roles"), list):
                raw_role_names.extend(str(r) for r in client_access["roles"])

        groups = claims.get("groups")
        if isinstance(groups, list):
            raw_role_names.extend(str(g).lstrip("/") for g in groups)

        seen_roles: list[Role] = []
        seen_raw: list[str] = []
        for name in raw_role_names:
            if name not in seen_raw:
                seen_raw.append(name)
            mapped = normalize_role(name)
            if mapped is not None and mapped not in seen_roles:
                seen_roles.append(mapped)

        return tuple(seen_roles), tuple(seen_raw)

    async def verify_token(self, token: str) -> Principal:
        """Validate JWT signature and OIDC claims, returning an authenticated `Principal`."""
        parts = token.strip().split(".")
        if len(parts) != 3:
            raise AuthenticationError("Malformed JWT: expected 3 dot-separated segments.")

        header_b64, payload_b64, sig_b64 = parts
        try:
            header = json.loads(_b64url_decode(header_b64))
            claims = json.loads(_b64url_decode(payload_b64))
        except AuthenticationError:
            raise
        except Exception as exc:
            raise AuthenticationError("Invalid JSON in JWT header or payload.") from exc

        if not isinstance(header, dict) or not isinstance(claims, dict):
            raise AuthenticationError("JWT header and payload must be JSON objects.")

        alg = str(header.get("alg", "")).upper()
        if not alg or alg == "NONE" or alg not in self.settings.oidc_algorithms:
            raise AuthenticationError(f"Unsupported or disallowed JWT algorithm '{alg or 'missing'}'.")

        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        signature = _b64url_decode(sig_b64)

        verified = False
        if alg in _HMAC_ALGORITHMS:
            secret = self.settings.jwt_hs256_secret
            if secret is None:
                raise AuthenticationError("HMAC JWT verification requested but no secret is configured.")
            expected_sig = hmac.new(
                secret.get_secret_value().encode("utf-8"),
                signing_input,
                _HMAC_ALGORITHMS[alg],
            ).digest()
            verified = hmac.compare_digest(signature, expected_sig)
        else:
            kid = header.get("kid")
            if kid is not None and not isinstance(kid, str):
                raise AuthenticationError("JWT 'kid' header must be a string.")

            keys = await self._fetch_jwks(force=False)
            candidates = self._select_candidate_keys(keys, kid=kid, alg=alg)
            if not candidates and kid is not None:
                # Handle OIDC IdP key rotation by forcing one JWKS refresh.
                keys = await self._fetch_jwks(force=True)
                candidates = self._select_candidate_keys(keys, kid=kid, alg=alg)

            for jwk in candidates:
                if _verify_jwk_signature(
                    alg=alg,
                    signing_input=signing_input,
                    signature=signature,
                    jwk=jwk,
                    min_rsa_bits=self._min_rsa_bits,
                ):
                    verified = True
                    break

        if not verified:
            raise AuthenticationError("Invalid JWT signature.")

        self._validate_claims(claims)
        roles, raw_roles = self._extract_roles(claims)
        permissions = resolve_permissions(roles)

        return Principal(
            subject=str(claims["sub"]),
            email=claims.get("email") if isinstance(claims.get("email"), str) else None,
            name=claims.get("name") if isinstance(claims.get("name"), str) else None,
            roles=roles,
            permissions=permissions,
            raw_roles=raw_roles,
            tenant_id=claims.get("tenant_id") if isinstance(claims.get("tenant_id"), str) else None,
            token_id=claims.get("jti") if isinstance(claims.get("jti"), str) else None,
            claims=claims,
        )


_bearer_scheme = HTTPBearer(auto_error=False)
_VERIFIER_CACHE: dict[tuple[str, str | None, tuple[str, ...], str | None], OIDCJWTVerifier] = {}


def get_jwt_verifier(settings: AetherSettings = Depends(get_settings)) -> OIDCJWTVerifier:
    """Return a cached `OIDCJWTVerifier` bound to active `AetherSettings`."""
    secret_val = settings.jwt_hs256_secret.get_secret_value() if settings.jwt_hs256_secret else None
    cache_key = (
        settings.oidc_issuer,
        settings.oidc_jwks_url,
        tuple(settings.oidc_algorithms),
        secret_val,
    )
    verifier = _VERIFIER_CACHE.get(cache_key)
    if verifier is None:
        verifier = OIDCJWTVerifier(settings)
        _VERIFIER_CACHE[cache_key] = verifier
    return verifier


async def get_current_principal(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    verifier: OIDCJWTVerifier = Depends(get_jwt_verifier),
) -> Principal:
    """FastAPI dependency extracting and validating the Bearer JWT into a `Principal`."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise AuthenticationError("Missing Authorization Bearer token.")
    return await verifier.verify_token(credentials.credentials)


def require_permission(
    *required: Permission | str,
    require_all: bool = True,
) -> Callable[..., Principal]:
    """
    FastAPI dependency factory enforcing RBAC permissions on an endpoint.

    Example:
        @router.post("/cfd/solve-batch")
        async def solve(principal: Principal = Depends(require_permission(Permission.CFD_SIMULATE))):
            ...
    """
    if not required:
        raise ValueError("require_permission() requires at least one permission")

    normalized: tuple[Permission, ...] = tuple(
        p if isinstance(p, Permission) else Permission(p) for p in required
    )

    def _dependency(principal: Principal = Depends(get_current_principal)) -> Principal:
        if require_all:
            missing = [p.value for p in normalized if not principal.has_permission(p)]
            if missing:
                raise AuthorizationError(
                    detail=f"Missing required permission(s): {', '.join(missing)}.",
                    extensions={"required_permissions": [p.value for p in normalized]},
                )
        else:
            if not principal.has_any_permission(*normalized):
                needed = ", ".join(p.value for p in normalized)
                raise AuthorizationError(
                    detail=f"Requires at least one of the following permissions: {needed}.",
                    extensions={"required_any_permissions": [p.value for p in normalized]},
                )
        return principal

    return _dependency


def require_role(*allowed_roles: Role | str) -> Callable[..., Principal]:
    """FastAPI dependency factory enforcing membership in at least one specified RBAC role."""
    if not allowed_roles:
        raise ValueError("require_role() requires at least one role")

    normalized: tuple[Role, ...] = tuple(
        r if isinstance(r, Role) else Role(r) for r in allowed_roles
    )

    def _dependency(principal: Principal = Depends(get_current_principal)) -> Principal:
        if not any(principal.has_role(role) for role in normalized):
            allowed_str = ", ".join(r.value for r in normalized)
            raise AuthorizationError(
                detail=f"Requires one of the following role(s): {allowed_str}.",
                extensions={"required_roles": [r.value for r in normalized]},
            )
        return principal

    return _dependency
