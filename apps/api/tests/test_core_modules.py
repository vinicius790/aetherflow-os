from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, Field, ValidationError

from app.core.config import AetherSettings, clear_settings_cache, get_settings
from app.core.errors import (
    PROBLEM_JSON_MEDIA_TYPE,
    MeshLimitExceededError,
    NotFoundError,
    RequestContextMiddleware,
    register_exception_handlers,
)
from app.core.security import (
    PERMISSION_MATRIX,
    ROLE_PERMISSIONS,
    OIDCJWTVerifier,
    Permission,
    Principal,
    Role,
    get_jwt_verifier,
    require_permission,
    require_role,
)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _uint_to_b64url(val: int) -> str:
    byte_len = max(1, (val.bit_length() + 7) // 8)
    return _b64url_encode(val.to_bytes(byte_len, "big"))


def _is_probable_prime(n: int) -> bool:
    if n < 2:
        return False
    for p in (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37):
        if n == p:
            return True
        if n % p == 0:
            return False
    d = n - 1
    s = 0
    while d % 2 == 0:
        d //= 2
        s += 1
    for a in (2, 3, 5, 7, 11, 13, 17):
        x = pow(a, d, n)
        if x == 1 or x == n - 1:
            continue
        for _ in range(s - 1):
            x = pow(x, 2, n)
            if x == n - 1:
                break
        else:
            return False
    return True


def _next_prime(start: int) -> int:
    candidate = start | 1
    while not _is_probable_prime(candidate):
        candidate += 2
    return candidate


def _generate_deterministic_rsa2048() -> tuple[int, int, int]:
    p = _next_prime((3 << 1022) + 0x123456789)
    q = _next_prime((3 << 1022) + 0x987654321)
    n = p * q
    e = 65537
    phi = (p - 1) * (q - 1)
    d = pow(e, -1, phi)
    return n, e, d


_RSA_N, _RSA_E, _RSA_D = _generate_deterministic_rsa2048()
_SHA256_DER_PREFIX = bytes.fromhex("3031300d060960864801650304020105000420")


def _sign_hs256(header: dict, claims: dict, secret: str) -> str:
    h = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p = _b64url_encode(json.dumps(claims, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h}.{p}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h}.{p}.{_b64url_encode(sig)}"


def _sign_rs256(header: dict, claims: dict, n: int = _RSA_N, d: int = _RSA_D) -> str:
    h = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p = _b64url_encode(json.dumps(claims, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h}.{p}".encode("ascii")
    em_len = (n.bit_length() + 7) // 8
    t_bytes = _SHA256_DER_PREFIX + hashlib.sha256(signing_input).digest()
    ps = b"\xff" * (em_len - len(t_bytes) - 3)
    em = b"\x00\x01" + ps + b"\x00" + t_bytes
    sig_int = pow(int.from_bytes(em, "big"), d, n)
    sig_bytes = sig_int.to_bytes(em_len, "big")
    return f"{h}.{p}.{_b64url_encode(sig_bytes)}"


class TestAetherSettings(unittest.TestCase):
    def setUp(self) -> None:
        clear_settings_cache()

    def tearDown(self) -> None:
        clear_settings_cache()

    def test_defaults_match_aetherflow_architecture(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            settings = AetherSettings()
            self.assertIn("postgresql", settings.database_url)
            self.assertEqual(settings.redis_url, "redis://localhost:6379/0")
            self.assertTrue(settings.oidc_issuer.startswith("https://"))
            self.assertEqual(settings.max_sparse_mesh_cells, 262_144)
            self.assertEqual(
                settings.cors_origins,
                ["http://localhost:5173", "http://127.0.0.1:5173"],
            )

    def test_env_and_dotenv_overrides(self) -> None:
        with tempfile.NamedTemporaryFile("w", suffix=".env", delete=False, encoding="utf-8") as tmp:
            tmp.write("AETHER_MAX_SPARSE_MESH_CELLS=65536\n")
            tmp.write("AETHER_CORS_ORIGINS=https://twin.aetherflow.io, http://localhost:3000\n")
            env_path = Path(tmp.name)

        try:
            env_patch = {
                "AETHER_DATABASE_URL": "postgresql+asyncpg://prod:pw@db.internal:5432/aether",
                "AETHER_REDIS_URL": "rediss://redis.internal:6380/1",
                "AETHER_OIDC_ISSUER": "https://sso.aetherflow.io/realms/prod/",
            }
            with patch.dict(os.environ, env_patch, clear=True):
                settings = AetherSettings.from_env(env_file=env_path)
                self.assertEqual(settings.max_sparse_mesh_cells, 65_536)
                self.assertEqual(
                    settings.cors_origins,
                    ["https://twin.aetherflow.io", "http://localhost:3000"],
                )
                self.assertEqual(settings.oidc_issuer, "https://sso.aetherflow.io/realms/prod")
                self.assertEqual(settings.redis_url, "rediss://redis.internal:6380/1")
        finally:
            env_path.unlink(missing_ok=True)

    def test_security_invariants_reject_unsafe_values(self) -> None:
        with self.assertRaises(ValidationError):
            AetherSettings(oidc_algorithms=["RS256", "none"])
        with self.assertRaises(ValidationError):
            AetherSettings(environment="production", cors_origins=["*"])
        with self.assertRaises(ValidationError):
            AetherSettings(environment="production", debug=True)
        with self.assertRaises(ValidationError):
            AetherSettings(database_url="mysql://user:pw@localhost/db")
        with self.assertRaises(ValidationError):
            AetherSettings(max_sparse_mesh_cells=4)

    def test_get_settings_singleton_cache(self) -> None:
        s1 = get_settings()
        s2 = get_settings()
        self.assertIs(s1, s2)
        clear_settings_cache()
        s3 = get_settings()
        self.assertIsNot(s1, s3)


class _MeshReq(BaseModel):
    cells: int = Field(gt=0)


class TestRFC7807Errors(unittest.TestCase):
    def _make_app(self) -> FastAPI:
        app = FastAPI()
        app.add_middleware(RequestContextMiddleware)
        register_exception_handlers(app, include_debug_traceback=False)

        @app.post("/mesh")
        async def create_mesh(body: _MeshReq) -> dict:
            if body.cells > 262_144:
                raise MeshLimitExceededError(
                    f"Requested {body.cells} cells, maximum is 262144.",
                    extensions={"requested_cells": body.cells, "max_cells": 262_144},
                )
            return {"cells": body.cells}

        @app.get("/missing")
        async def missing() -> dict:
            raise NotFoundError("Snapshot 'snap-99' does not exist.")

        @app.get("/crash")
        async def crash() -> dict:
            raise RuntimeError("sensitive database password leaked here")

        return app

    def test_domain_error_returns_problem_json_with_correlation_ids(self) -> None:
        client = TestClient(self._make_app(), raise_server_exceptions=False)
        trace_id = "4bf92f3577b34da6a3ce929d0e0e4736"
        resp = client.post(
            "/mesh",
            json={"cells": 500_000},
            headers={
                "X-Request-Id": "req-abc-12345",
                "traceparent": f"00-{trace_id}-00f067aa0ba902b7-01",
            },
        )
        self.assertEqual(resp.status_code, 422)
        self.assertTrue(resp.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE))
        self.assertEqual(resp.headers["x-request-id"], "req-abc-12345")
        self.assertEqual(resp.headers["x-trace-id"], trace_id)

        body = resp.json()
        self.assertEqual(body["status"], 422)
        self.assertEqual(body["code"], "CFD_MESH_LIMIT_EXCEEDED")
        self.assertEqual(body["instance"], "/mesh")
        self.assertEqual(body["request_id"], "req-abc-12345")
        self.assertEqual(body["trace_id"], trace_id)
        self.assertEqual(body["requested_cells"], 500_000)

    def test_validation_422_and_unhandled_500_are_rfc7807(self) -> None:
        client = TestClient(self._make_app(), raise_server_exceptions=False)

        r422 = client.post("/mesh", json={"cells": -5})
        self.assertEqual(r422.status_code, 422)
        self.assertTrue(r422.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE))
        b422 = r422.json()
        self.assertEqual(b422["code"], "VALIDATION_ERROR")
        self.assertTrue(len(b422["errors"]) >= 1)
        self.assertEqual(len(b422["trace_id"]), 32)
        self.assertTrue(b422["request_id"])

        r500 = client.get("/crash")
        self.assertEqual(r500.status_code, 500)
        self.assertTrue(r500.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE))
        b500 = r500.json()
        self.assertEqual(b500["code"], "INTERNAL_ERROR")
        self.assertNotIn("sensitive database password", b500["detail"])


class TestSecurityAndRBAC(unittest.IsolatedAsyncioTestCase):
    def test_six_roles_and_permission_matrix(self) -> None:
        self.assertEqual(
            {r.value for r in Role},
            {
                "Viewer",
                "ThermalEngineer",
                "SRE_OnCall",
                "FinOpsLead",
                "CAB_Approver",
                "PlatformAdmin",
            },
        )
        self.assertEqual(set(ROLE_PERMISSIONS.keys()), set(Role))
        self.assertEqual(set(PERMISSION_MATRIX.keys()), {r.value for r in Role})

        self.assertNotIn(Permission.CFD_SIMULATE, ROLE_PERMISSIONS[Role.VIEWER])
        self.assertIn(Permission.CFD_SIMULATE, ROLE_PERMISSIONS[Role.THERMAL_ENGINEER])
        self.assertNotIn(Permission.CAB_APPROVE, ROLE_PERMISSIONS[Role.THERMAL_ENGINEER])
        self.assertIn(Permission.SRE_ROLLBACK_TRIGGER, ROLE_PERMISSIONS[Role.SRE_ONCALL])
        self.assertIn(Permission.FINOPS_BUDGET_WRITE, ROLE_PERMISSIONS[Role.FINOPS_LEAD])
        self.assertIn(Permission.CAB_APPROVE, ROLE_PERMISSIONS[Role.CAB_APPROVER])
        self.assertEqual(ROLE_PERMISSIONS[Role.PLATFORM_ADMIN], frozenset(Permission))

    async def test_hs256_jwt_validation_and_claims(self) -> None:
        secret = "super-secret-hs256-key-for-tests"
        settings = AetherSettings(
            oidc_issuer="https://auth.aetherflow.internal/realms/aetherflow",
            oidc_audience="aetherflow-api",
            oidc_algorithms=["HS256"],
            jwt_hs256_secret=secret,
            oidc_client_id="aetherflow-web",
        )
        verifier = OIDCJWTVerifier(settings)
        now = int(time.time())

        token = _sign_hs256(
            {"alg": "HS256", "typ": "JWT"},
            {
                "sub": "user-42",
                "email": "elena@aetherflow.io",
                "iss": settings.oidc_issuer,
                "aud": "aetherflow-api",
                "exp": now + 300,
                "realm_access": {"roles": ["ThermalEngineer"]},
                "resource_access": {"aetherflow-web": {"roles": ["CAB_Approver"]}},
            },
            secret,
        )
        principal = await verifier.verify_token(token)
        self.assertEqual(principal.subject, "user-42")
        self.assertIn(Role.THERMAL_ENGINEER, principal.roles)
        self.assertIn(Role.CAB_APPROVER, principal.roles)
        self.assertTrue(principal.has_permission(Permission.CFD_SIMULATE))
        self.assertTrue(principal.has_permission(Permission.CAB_APPROVE))

    async def test_oidc_discovery_jwks_rs256_and_key_rotation(self) -> None:
        settings = AetherSettings(
            oidc_issuer="https://sso.aetherflow.io/realms/main",
            oidc_audience="aetherflow-api",
            oidc_algorithms=["RS256"],
        )

        call_counts = {"discovery": 0, "jwks": 0}
        active_kid = {"value": "key-v1"}

        def handler(request: httpx.Request) -> httpx.Response:
            if request.url.path.endswith("/.well-known/openid-configuration"):
                call_counts["discovery"] += 1
                return httpx.Response(
                    200,
                    json={"jwks_uri": "https://sso.aetherflow.io/realms/main/protocol/openid-connect/certs"},
                )
            if request.url.path.endswith("/certs"):
                call_counts["jwks"] += 1
                return httpx.Response(
                    200,
                    json={
                        "keys": [
                            {
                                "kty": "RSA",
                                "use": "sig",
                                "alg": "RS256",
                                "kid": active_kid["value"],
                                "n": _uint_to_b64url(_RSA_N),
                                "e": _uint_to_b64url(_RSA_E),
                            }
                        ]
                    },
                )
            return httpx.Response(404)

        verifier = OIDCJWTVerifier(settings, transport=httpx.MockTransport(handler))
        now = int(time.time())

        token_v1 = _sign_rs256(
            {"alg": "RS256", "typ": "JWT", "kid": "key-v1"},
            {
                "sub": "sre-oncall-1",
                "iss": settings.oidc_issuer,
                "aud": "aetherflow-api",
                "exp": now + 300,
                "roles": ["SRE_OnCall"],
            },
        )
        p1 = await verifier.verify_token(token_v1)
        self.assertEqual(p1.roles, (Role.SRE_ONCALL,))
        self.assertEqual(call_counts, {"discovery": 1, "jwks": 1})

        # Second call uses cached JWKS without hitting HTTP again
        p1_cached = await verifier.verify_token(token_v1)
        self.assertEqual(p1_cached.subject, "sre-oncall-1")
        self.assertEqual(call_counts, {"discovery": 1, "jwks": 1})

        # Simulate key rotation: new kid triggers single JWKS refresh
        active_kid["value"] = "key-v2"
        verifier._last_refresh_at = 0.0  # bypass 5s cooldown in unit test
        token_v2 = _sign_rs256(
            {"alg": "RS256", "typ": "JWT", "kid": "key-v2"},
            {
                "sub": "finops-1",
                "iss": settings.oidc_issuer,
                "aud": "aetherflow-api",
                "exp": now + 300,
                "roles": ["FinOpsLead"],
            },
        )
        p2 = await verifier.verify_token(token_v2)
        self.assertEqual(p2.roles, (Role.FINOPS_LEAD,))
        self.assertEqual(call_counts["jwks"], 2)


class TestFastAPIRBACDependencies(unittest.TestCase):
    def test_require_permission_and_require_role_endpoints(self) -> None:
        secret = "endpoint-test-secret"
        settings = AetherSettings(
            oidc_issuer="https://auth.aetherflow.internal/realms/aetherflow",
            oidc_audience="aetherflow-api",
            oidc_algorithms=["HS256"],
            jwt_hs256_secret=secret,
        )
        verifier = OIDCJWTVerifier(settings)

        app = FastAPI()
        app.add_middleware(RequestContextMiddleware)
        register_exception_handlers(app)
        app.dependency_overrides[get_jwt_verifier] = lambda: verifier

        @app.post("/cfd/run")
        async def run_cfd(
            principal: Principal = Depends(require_permission(Permission.CFD_SIMULATE)),
        ) -> dict:
            return {"subject": principal.subject}

        @app.post("/cab/approve")
        async def approve_cab(
            principal: Principal = Depends(
                require_permission(Permission.CAB_APPROVE, Permission.AUDIT_READ)
            ),
        ) -> dict:
            return {"approved_by": principal.subject}

        @app.get("/admin/only")
        async def admin_only(
            principal: Principal = Depends(require_role(Role.PLATFORM_ADMIN)),
        ) -> dict:
            return {"admin": principal.subject}

        client = TestClient(app)
        now = int(time.time())

        # 1. Missing bearer -> 401 application/problem+json
        r_unauth = client.post("/cfd/run")
        self.assertEqual(r_unauth.status_code, 401)
        self.assertTrue(r_unauth.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE))
        self.assertIn("Bearer", r_unauth.headers["www-authenticate"])

        # 2. Viewer -> 403 on CFD_SIMULATE
        viewer_tok = _sign_hs256(
            {"alg": "HS256"},
            {"sub": "viewer-1", "iss": settings.oidc_issuer, "aud": "aetherflow-api", "exp": now + 300, "roles": ["Viewer"]},
            secret,
        )
        r_forbidden = client.post("/cfd/run", headers={"Authorization": f"Bearer {viewer_tok}"})
        self.assertEqual(r_forbidden.status_code, 403)
        self.assertEqual(r_forbidden.json()["code"], "RBAC_FORBIDDEN")

        # 3. ThermalEngineer -> 200 on CFD_SIMULATE, 403 on CAB_APPROVE
        eng_tok = _sign_hs256(
            {"alg": "HS256"},
            {"sub": "eng-1", "iss": settings.oidc_issuer, "aud": "aetherflow-api", "exp": now + 300, "roles": ["ThermalEngineer"]},
            secret,
        )
        r_ok = client.post("/cfd/run", headers={"Authorization": f"Bearer {eng_tok}"})
        self.assertEqual(r_ok.status_code, 200)
        self.assertEqual(r_ok.json()["subject"], "eng-1")

        r_cab_denied = client.post("/cab/approve", headers={"Authorization": f"Bearer {eng_tok}"})
        self.assertEqual(r_cab_denied.status_code, 403)

        # 4. CAB_Approver -> 200 on CAB_APPROVE + AUDIT_READ, 403 on PlatformAdmin role
        cab_tok = _sign_hs256(
            {"alg": "HS256"},
            {"sub": "cab-1", "iss": settings.oidc_issuer, "aud": "aetherflow-api", "exp": now + 300, "roles": ["CAB_Approver"]},
            secret,
        )
        r_cab_ok = client.post("/cab/approve", headers={"Authorization": f"Bearer {cab_tok}"})
        self.assertEqual(r_cab_ok.status_code, 200)
        self.assertEqual(r_cab_ok.json()["approved_by"], "cab-1")

        r_admin_denied = client.get("/admin/only", headers={"Authorization": f"Bearer {cab_tok}"})
        self.assertEqual(r_admin_denied.status_code, 403)

        # 5. Expired token -> 401
        expired_tok = _sign_hs256(
            {"alg": "HS256"},
            {"sub": "eng-1", "iss": settings.oidc_issuer, "aud": "aetherflow-api", "exp": now - 120, "roles": ["ThermalEngineer"]},
            secret,
        )
        r_exp = client.post("/cfd/run", headers={"Authorization": f"Bearer {expired_tok}"})
        self.assertEqual(r_exp.status_code, 401)


if __name__ == "__main__":
    unittest.main()
