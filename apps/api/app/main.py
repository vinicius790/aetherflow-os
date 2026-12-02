from __future__ import annotations
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.cfd.sparse_solver import solve_fvm_sparse_2d
from app.core.config import get_settings
from app.core.errors import RequestContextMiddleware, register_exception_handlers
from app.finops.focus_sci_engine import FocusGreenOpsRecord, classify_dcgm_throttle, compute_focus_sci
from app.routers import (
    cfd_batch_router,
    connectors_router,
    finops_router,
    moderation_router,
    tasks_warroom_router,
    telemetry_router,
)
from app.ws.stream_hub import WebSocketStreamHub

settings = get_settings()
stream_hub = WebSocketStreamHub()

app = FastAPI(
    title="AETHERFLOW Enterprise API",
    version="3.0.0",
    description="High-Resolution SciPy Sparse CFD Solver, DCGM/Redfish Telemetry, FinOps FOCUS 1.1 & Argo Rollouts Canary Gate",
)

app.add_middleware(RequestContextMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
register_exception_handlers(app)

app.include_router(telemetry_router)
app.include_router(cfd_batch_router)
app.include_router(moderation_router)
app.include_router(finops_router)
app.include_router(tasks_warroom_router)
app.include_router(connectors_router)


class CanaryGateEvalRequest(BaseModel):
    cr_code: str
    delta_temp_c: float
    rci_hi_after: float
    dew_point_margin_c: float
    blast_radius_gpus: int
    monthly_cost_delta_usd: float


@app.get("/healthz/ready")
async def health_ready() -> dict[str, str]:
    return {"status": "ready", "service": "aetherflow-api", "version": "3.0.0"}


@app.post("/api/v1/sre/canary-gate")
async def evaluate_argo_canary_gate(req: CanaryGateEvalRequest) -> dict:
    """Webhook compatível com Argo Rollouts / Flagger AnalysisRun."""
    temp_risk = min(40.0, max(0.0, req.delta_temp_c * 5.2))
    rci_risk = min(25.0, max(0.0, (96.0 - req.rci_hi_after) * 3.0))
    dew_risk = 20.0 if req.dew_point_margin_c < 2.5 else 0.0
    blast_risk = min(15.0, req.blast_radius_gpus / 20.0)
    risk_score = int(round(min(100.0, temp_risk + rci_risk + dew_risk + blast_risk)))

    phase = "Failed" if risk_score >= 70 or req.dew_point_margin_c < 2.5 else "Successful"
    return {
        "cr_code": req.cr_code,
        "risk_score": risk_score,
        "argo_phase": phase,
        "auto_rollback_triggered": phase == "Failed",
    }


@app.websocket("/ws/live")
async def websocket_live(ws: WebSocket) -> None:
    client_id = await stream_hub.connect(ws)
    try:
        while True:
            msg = await ws.receive_text()
            await stream_hub.handle_client_message(client_id, msg)
    except WebSocketDisconnect:
        await stream_hub.disconnect(client_id)
