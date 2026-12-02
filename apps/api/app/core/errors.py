"""RFC 7807 (`application/problem+json`) structured error handling with trace & request correlation."""

from __future__ import annotations

import logging
import re
import traceback
import uuid
from contextvars import ContextVar
from datetime import datetime, timezone
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

try:
    from opentelemetry import trace as otel_trace
except ImportError:  # pragma: no cover - optional OTel runtime fallback
    otel_trace = None  # type: ignore[assignment]

logger = logging.getLogger("aetherflow.errors")

PROBLEM_JSON_MEDIA_TYPE = "application/problem+json"

_REQUEST_ID_CTX: ContextVar[str | None] = ContextVar("aether_request_id", default=None)
_TRACE_ID_CTX: ContextVar[str | None] = ContextVar("aether_trace_id", default=None)

_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{8,128}$")
_TRACEPARENT_RE = re.compile(r"^[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$")
_HEX_TRACE_ID_RE = re.compile(r"^[0-9a-f]{32}$")


def get_request_id() -> str | None:
    """Return current request ID from async context if available."""
    return _REQUEST_ID_CTX.get()


def get_trace_id() -> str | None:
    """Return current trace ID from async context or active OpenTelemetry span."""
    if otel_trace is not None:
        span = otel_trace.get_current_span()
        if span is not None:
            span_ctx = span.get_span_context()
            if span_ctx is not None and span_ctx.is_valid and span_ctx.trace_id != 0:
                return f"{span_ctx.trace_id:032x}"
    return _TRACE_ID_CTX.get()


def _extract_valid_trace_id(headers: dict[str, str]) -> str | None:
    traceparent = headers.get("traceparent", "").strip().lower()
    if traceparent:
        match = _TRACEPARENT_RE.match(traceparent)
        if match and match.group(1) != "0" * 32:
            return match.group(1)

    explicit = headers.get("x-trace-id", "").strip().lower()
    if explicit and _HEX_TRACE_ID_RE.match(explicit) and explicit != "0" * 32:
        return explicit
    return None


def _extract_valid_request_id(headers: dict[str, str]) -> str | None:
    for header_name in ("x-request-id", "x-correlation-id"):
        candidate = headers.get(header_name, "").strip()
        if candidate and _SAFE_ID_RE.match(candidate):
            return candidate
    return None


def resolve_correlation_ids(request: Request | None = None) -> tuple[str, str]:
    """Resolve `(trace_id, request_id)` from OTel span, request state/headers, or ContextVar."""
    trace_id: str | None = None
    request_id: str | None = None

    if otel_trace is not None:
        span = otel_trace.get_current_span()
        if span is not None:
            span_ctx = span.get_span_context()
            if span_ctx is not None and span_ctx.is_valid and span_ctx.trace_id != 0:
                trace_id = f"{span_ctx.trace_id:032x}"

    if request is not None:
        state_trace = getattr(request.state, "trace_id", None)
        state_req = getattr(request.state, "request_id", None)
        if trace_id is None and isinstance(state_trace, str) and state_trace:
            trace_id = state_trace
        if isinstance(state_req, str) and state_req:
            request_id = state_req

        if trace_id is None or request_id is None:
            lower_headers = {k.lower(): v for k, v in request.headers.items()}
            if trace_id is None:
                trace_id = _extract_valid_trace_id(lower_headers)
            if request_id is None:
                request_id = _extract_valid_request_id(lower_headers)

    if trace_id is None:
        trace_id = _TRACE_ID_CTX.get() or uuid.uuid4().hex
    if request_id is None:
        request_id = _REQUEST_ID_CTX.get() or str(uuid.uuid4())

    return trace_id, request_id


class RequestContextMiddleware:
    """Pure ASGI middleware that establishes `request_id` and `trace_id` per request."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in {"http", "websocket"}:
            await self.app(scope, receive, send)
            return

        raw_headers = {
            k.decode("latin-1").lower(): v.decode("latin-1")
            for k, v in scope.get("headers", ())
        }

        trace_id: str | None = None
        if otel_trace is not None:
            span = otel_trace.get_current_span()
            if span is not None:
                span_ctx = span.get_span_context()
                if span_ctx is not None and span_ctx.is_valid and span_ctx.trace_id != 0:
                    trace_id = f"{span_ctx.trace_id:032x}"

        if trace_id is None:
            trace_id = _extract_valid_trace_id(raw_headers) or uuid.uuid4().hex
        request_id = _extract_valid_request_id(raw_headers) or str(uuid.uuid4())

        state = scope.setdefault("state", {})
        state["trace_id"] = trace_id
        state["request_id"] = request_id

        req_token = _REQUEST_ID_CTX.set(request_id)
        trace_token = _TRACE_ID_CTX.set(trace_id)

        async def send_with_correlation(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", ()))
                existing_keys = {k.lower() for k, _ in headers}
                if b"x-request-id" not in existing_keys:
                    headers.append((b"x-request-id", request_id.encode("latin-1")))
                if b"x-trace-id" not in existing_keys:
                    headers.append((b"x-trace-id", trace_id.encode("latin-1")))
                message["headers"] = headers
            await send(message)

        try:
            await self.app(scope, receive, send_with_correlation)
        finally:
            _TRACE_ID_CTX.reset(trace_token)
            _REQUEST_ID_CTX.reset(req_token)


class ProblemDetail(BaseModel):
    """RFC 7807 Problem Details payload with distributed tracing correlation."""

    model_config = ConfigDict(extra="allow", populate_by_name=True)

    type: str = Field(description="URI reference identifying the problem type.")
    title: str = Field(description="Short, human-readable summary of the problem type.")
    status: int = Field(ge=400, le=599, description="HTTP status code.")
    detail: str | None = Field(default=None, description="Occurrence-specific explanation.")
    instance: str | None = Field(default=None, description="URI reference of the failing endpoint.")
    code: str | None = Field(default=None, description="Machine-readable AETHERFLOW error code.")
    trace_id: str = Field(description="32-hex distributed trace identifier.")
    request_id: str = Field(description="Correlation identifier for this HTTP request.")
    timestamp: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat(),
        description="UTC ISO-8601 timestamp when the error was produced.",
    )
    errors: list[dict[str, Any]] | None = Field(
        default=None,
        description="Optional field-level validation issues.",
    )


class AetherProblemError(Exception):
    """Base domain exception serialized directly into RFC 7807 `application/problem+json`."""

    status_code: int = 500
    title: str = "Internal Server Error"
    error_slug: str = "internal-error"
    code: str = "INTERNAL_ERROR"

    def __init__(
        self,
        detail: str | None = None,
        *,
        status_code: int | None = None,
        title: str | None = None,
        error_slug: str | None = None,
        code: str | None = None,
        headers: dict[str, str] | None = None,
        errors: list[dict[str, Any]] | None = None,
        extensions: dict[str, Any] | None = None,
    ) -> None:
        self.status_code = status_code if status_code is not None else self.__class__.status_code
        self.title = title if title is not None else self.__class__.title
        self.error_slug = error_slug if error_slug is not None else self.__class__.error_slug
        self.code = code if code is not None else self.__class__.code
        self.detail = detail
        self.headers = dict(headers) if headers else None
        self.errors = errors
        self.extensions = dict(extensions) if extensions else {}
        super().__init__(detail or self.title)


class BadRequestError(AetherProblemError):
    status_code = 400
    title = "Bad Request"
    error_slug = "bad-request"
    code = "BAD_REQUEST"


class AuthenticationError(AetherProblemError):
    status_code = 401
    title = "Authentication Required"
    error_slug = "authentication-required"
    code = "AUTH_UNAUTHORIZED"

    def __init__(self, detail: str = "Valid bearer credentials are required.", **kwargs: Any) -> None:
        headers = dict(kwargs.pop("headers", None) or {})
        headers.setdefault("WWW-Authenticate", 'Bearer realm="aetherflow", error="invalid_token"')
        super().__init__(detail=detail, headers=headers, **kwargs)


class AuthorizationError(AetherProblemError):
    status_code = 403
    title = "Insufficient Permissions"
    error_slug = "forbidden"
    code = "RBAC_FORBIDDEN"


class NotFoundError(AetherProblemError):
    status_code = 404
    title = "Resource Not Found"
    error_slug = "not-found"
    code = "RESOURCE_NOT_FOUND"


class ConflictError(AetherProblemError):
    status_code = 409
    title = "Resource Conflict"
    error_slug = "conflict"
    code = "RESOURCE_CONFLICT"


class UnprocessableEntityError(AetherProblemError):
    status_code = 422
    title = "Unprocessable Entity"
    error_slug = "unprocessable-entity"
    code = "UNPROCESSABLE_ENTITY"


class MeshLimitExceededError(UnprocessableEntityError):
    title = "Sparse Mesh Cell Limit Exceeded"
    error_slug = "mesh-limit-exceeded"
    code = "CFD_MESH_LIMIT_EXCEEDED"


class RateLimitExceededError(AetherProblemError):
    status_code = 429
    title = "Too Many Requests"
    error_slug = "rate-limit-exceeded"
    code = "RATE_LIMIT_EXCEEDED"


class ServiceUnavailableError(AetherProblemError):
    status_code = 503
    title = "Service Unavailable"
    error_slug = "service-unavailable"
    code = "SERVICE_UNAVAILABLE"


def _status_phrase(status_code: int) -> str:
    try:
        return HTTPStatus(status_code).phrase
    except ValueError:
        return "HTTP Error"


def _sanitize_validation_errors(raw_errors: list[Any]) -> list[dict[str, Any]]:
    sanitized: list[dict[str, Any]] = []
    for err in raw_errors:
        if not isinstance(err, dict):
            sanitized.append({"msg": str(err)})
            continue
        loc = [str(part) for part in err.get("loc", ())]
        item: dict[str, Any] = {
            "loc": loc,
            "msg": str(err.get("msg", "Invalid value")),
            "type": str(err.get("type", "value_error")),
        }
        sanitized.append(item)
    return sanitized


def build_problem_response(
    *,
    request: Request | None,
    status_code: int,
    title: str,
    detail: str | None = None,
    problem_type: str | None = None,
    code: str | None = None,
    errors: list[dict[str, Any]] | None = None,
    headers: dict[str, str] | None = None,
    extensions: dict[str, Any] | None = None,
    problem_base_uri: str = "https://api.aetherflow.io/problems",
) -> JSONResponse:
    """Create a standardized `application/problem+json` response with correlation IDs."""
    trace_id, request_id = resolve_correlation_ids(request)
    instance = str(request.url.path) if request is not None else None

    payload_dict: dict[str, Any] = {
        "type": problem_type or f"{problem_base_uri.rstrip('/')}/http-{status_code}",
        "title": title,
        "status": status_code,
        "detail": detail,
        "instance": instance,
        "code": code,
        "trace_id": trace_id,
        "request_id": request_id,
        "errors": errors,
    }
    if extensions:
        for key, value in extensions.items():
            if key not in payload_dict:
                payload_dict[key] = value

    problem = ProblemDetail(**payload_dict)
    content = problem.model_dump(exclude_none=True)

    response_headers: dict[str, str] = {
        "X-Request-Id": request_id,
        "X-Trace-Id": trace_id,
        "Cache-Control": "no-store",
    }
    if headers:
        response_headers.update(headers)

    return JSONResponse(
        status_code=status_code,
        content=content,
        media_type=PROBLEM_JSON_MEDIA_TYPE,
        headers=response_headers,
    )


def register_exception_handlers(
    app: FastAPI,
    *,
    problem_base_uri: str = "https://api.aetherflow.io/problems",
    include_debug_traceback: bool = False,
) -> None:
    """Register RFC 7807 exception handlers across domain, HTTP, validation, and 500 errors."""
    base_uri = problem_base_uri.rstrip("/")

    @app.exception_handler(AetherProblemError)
    async def _handle_aether_problem(request: Request, exc: AetherProblemError) -> JSONResponse:
        return build_problem_response(
            request=request,
            status_code=exc.status_code,
            title=exc.title,
            detail=exc.detail,
            problem_type=f"{base_uri}/{exc.error_slug}",
            code=exc.code,
            errors=exc.errors,
            headers=exc.headers,
            extensions=exc.extensions,
            problem_base_uri=base_uri,
        )

    @app.exception_handler(RequestValidationError)
    async def _handle_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        errors = _sanitize_validation_errors(list(exc.errors()))
        return build_problem_response(
            request=request,
            status_code=422,
            title="Request Validation Failed",
            detail=f"Request failed schema validation with {len(errors)} error(s).",
            problem_type=f"{base_uri}/validation-error",
            code="VALIDATION_ERROR",
            errors=errors,
            problem_base_uri=base_uri,
        )

    @app.exception_handler(StarletteHTTPException)
    async def _handle_http_exception(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else str(exc.detail)
        headers = dict(exc.headers) if exc.headers else None
        return build_problem_response(
            request=request,
            status_code=exc.status_code,
            title=_status_phrase(exc.status_code),
            detail=detail,
            problem_type=f"{base_uri}/http-{exc.status_code}",
            code=f"HTTP_{exc.status_code}",
            headers=headers,
            problem_base_uri=base_uri,
        )

    @app.exception_handler(Exception)
    async def _handle_unhandled_exception(request: Request, exc: Exception) -> JSONResponse:
        trace_id, request_id = resolve_correlation_ids(request)
        logger.exception(
            "Unhandled exception [trace_id=%s request_id=%s path=%s]",
            trace_id,
            request_id,
            request.url.path,
            exc_info=exc,
        )
        extensions: dict[str, Any] | None = None
        detail = "An unexpected internal error occurred."
        if include_debug_traceback:
            detail = f"{type(exc).__name__}: {exc}"
            extensions = {"traceback": traceback.format_exc().splitlines()}

        return build_problem_response(
            request=request,
            status_code=500,
            title="Internal Server Error",
            detail=detail,
            problem_type=f"{base_uri}/internal-error",
            code="INTERNAL_ERROR",
            extensions=extensions,
            problem_base_uri=base_uri,
        )
