from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import Field

from app.schemas.contracts import (
    CanaryGateEvaluationRequest,
    ChangeModerationRequest,
    ChangeModerationRequestCreate,
    ChangeRequestStatus,
    ContractModel,
)
from app.sre.change_risk_canary import (
    FiveDimensionalRiskAssessment,
    compute_five_dimensional_risk,
)

router = APIRouter(prefix="/api/v1/moderation", tags=["Change Moderation & Canary Gate"])


class ChangeDecisionRequest(ContractModel):
    decision: Literal["APPROVED", "DECLINED"]
    reviewer: str = Field(default="Andriy Matyuh (CAB)", min_length=2, max_length=100)


class ApproveSafeResponse(ContractModel):
    approved_ids: list[str]
    approved_count: int
    max_risk_threshold: int


_CHANGE_REQUESTS: list[ChangeModerationRequest] = [
    ChangeModerationRequest(
        id="cr-4091",
        cr_code="CR-4091",
        title="Deploy Llama-4 405B Training Job em Hall-B (L-Wing)",
        category="AI_WORKLOAD_DEPLOY",
        author_name="Marcus Bell",
        author_role="Principal ML Infra Engineer",
        estimated_monthly_delta_usd=18450.0,
        predicted_max_temp_before_c=81.2,
        predicted_max_temp_after_c=88.6,
        predicted_rci_hi_before=96.4,
        predicted_rci_hi_after=88.1,
        dew_point_margin_c=5.8,
        blast_radius_gpus=256,
        risk_score=84,
        canary_gate_status="BLOCK_ROLLBACK",
        status="PENDING",
        preset_target="dc-hall-b-live",
        delta_heat_kw=18.5,
        delta_inlet_u=0.0,
    ),
    ChangeModerationRequest(
        id="cr-4092",
        cr_code="CR-4092",
        title="Elevar Vazão CRAC-04 +0.45 m/s & Otimizar Contenção Corredor Frio",
        category="CRAC_SETPOINT",
        author_name="Elena Vance",
        author_role="Lead Thermal Architect",
        estimated_monthly_delta_usd=-3420.0,
        predicted_max_temp_before_c=84.7,
        predicted_max_temp_after_c=77.9,
        predicted_rci_hi_before=93.2,
        predicted_rci_hi_after=99.4,
        dew_point_margin_c=6.4,
        blast_radius_gpus=64,
        risk_score=19,
        canary_gate_status="PASS",
        status="PENDING",
        preset_target="dc-hall-b-live",
        delta_heat_kw=0.0,
        delta_inlet_u=0.45,
    ),
    ChangeModerationRequest(
        id="cr-4093",
        cr_code="CR-4093",
        title="Instalar Defletor Aerodinâmico atrás do Pilar Quadrado Hall-C",
        category="AIRFLOW_BAFFLE",
        author_name="Devon Ray",
        author_role="Facilities CFD Specialist",
        estimated_monthly_delta_usd=-5180.0,
        predicted_max_temp_before_c=83.1,
        predicted_max_temp_after_c=76.4,
        predicted_rci_hi_before=94.0,
        predicted_rci_hi_after=99.8,
        dew_point_margin_c=7.1,
        blast_radius_gpus=128,
        risk_score=24,
        canary_gate_status="PASS",
        status="PENDING",
        preset_target="bluff-square-body",
        delta_heat_kw=0.0,
        delta_inlet_u=0.25,
    ),
    ChangeModerationRequest(
        id="cr-4094",
        cr_code="CR-4094",
        title="Migrar 2 Racks GB200 NVL72 para CDU Warm-Water Class W32",
        category="RACK_EXPANSION",
        author_name="Ana Costa",
        author_role="Staff Liquid Cooling SRE",
        estimated_monthly_delta_usd=-11240.0,
        predicted_max_temp_before_c=79.4,
        predicted_max_temp_after_c=71.2,
        predicted_rci_hi_before=97.2,
        predicted_rci_hi_after=100.0,
        dew_point_margin_c=11.4,
        blast_radius_gpus=144,
        risk_score=31,
        canary_gate_status="WARN",
        status="PENDING",
        preset_target="cavity-double-slip",
        delta_heat_kw=-8.0,
        delta_inlet_u=0.15,
    ),
]


@router.post("/canary-gate", response_model=FiveDimensionalRiskAssessment)
async def evaluate_canary_gate(
    req: CanaryGateEvaluationRequest,
) -> FiveDimensionalRiskAssessment:
    """Webhook compatível com Argo Rollouts / Flagger AnalysisRun usando motor SRE 5D."""
    return compute_five_dimensional_risk(
        cr_code=req.cr_code,
        delta_temp_c=req.delta_temp_c,
        rci_hi_after=req.rci_hi_after,
        dew_point_margin_c=req.dew_point_margin_c,
        blast_radius_gpus=req.blast_radius_gpus,
        monthly_cost_delta_usd=req.monthly_cost_delta_usd,
    )


@router.get("/change-requests", response_model=list[ChangeModerationRequest])
async def list_change_requests(
    status_filter: ChangeRequestStatus | None = Query(default=None, alias="status"),
) -> list[ChangeModerationRequest]:
    """Lista Change Requests na fila de aprovação CAB / Canary Gate."""
    if status_filter is not None:
        return [cr for cr in _CHANGE_REQUESTS if cr.status == status_filter]
    return list(_CHANGE_REQUESTS)


@router.post(
    "/change-requests",
    response_model=ChangeModerationRequest,
    status_code=status.HTTP_201_CREATED,
)
async def create_change_request(
    body: ChangeModerationRequestCreate,
) -> ChangeModerationRequest:
    """Submete um novo Change Request com avaliação automática de risco SRE 5D."""
    assessment = compute_five_dimensional_risk(
        cr_code=body.cr_code,
        predicted_max_temp_before_c=body.predicted_max_temp_before_c,
        predicted_max_temp_after_c=body.predicted_max_temp_after_c,
        rci_hi_after=body.predicted_rci_hi_after,
        dew_point_margin_c=body.dew_point_margin_c,
        blast_radius_gpus=body.blast_radius_gpus,
        monthly_cost_delta_usd=float(body.estimated_monthly_delta_usd),
    )
    cr = ChangeModerationRequest(
        **body.model_dump(),
        risk_score=assessment.risk_score,
        canary_gate_status=assessment.canary_gate_status,
        status="PENDING",
    )
    _CHANGE_REQUESTS.insert(0, cr)
    return cr


@router.post("/change-requests/{cr_id}/decide", response_model=ChangeModerationRequest)
async def decide_change_request(
    cr_id: str,
    body: ChangeDecisionRequest,
) -> ChangeModerationRequest:
    """Aprova ou recusa um Change Request por ID ou código CR."""
    now_dt = datetime.now(timezone.utc)
    for idx, cr in enumerate(_CHANGE_REQUESTS):
        if str(cr.id) == cr_id or cr.cr_code == cr_id:
            updated = cr.model_copy(
                update={
                    "status": body.decision,
                    "reviewed_by": body.reviewer,
                    "reviewed_at": now_dt,
                }
            )
            _CHANGE_REQUESTS[idx] = updated
            return updated
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Change request '{cr_id}' not found",
    )


@router.post("/approve-safe", response_model=ApproveSafeResponse)
async def approve_safe_change_requests(
    max_risk: int = Query(default=35, ge=0, le=100),
    reviewer: str = Query(default="Andriy Matyuh (CAB)"),
) -> ApproveSafeResponse:
    """Aprova em lote todos os Change Requests PENDING abaixo do limiar de risco."""
    now_dt = datetime.now(timezone.utc)
    approved_ids: list[str] = []
    for idx, cr in enumerate(_CHANGE_REQUESTS):
        if cr.status == "PENDING" and cr.risk_score < max_risk:
            _CHANGE_REQUESTS[idx] = cr.model_copy(
                update={
                    "status": "APPROVED",
                    "reviewed_by": reviewer,
                    "reviewed_at": now_dt,
                }
            )
            approved_ids.append(str(cr.id))
    return ApproveSafeResponse(
        approved_ids=approved_ids,
        approved_count=len(approved_ids),
        max_risk_threshold=max_risk,
    )
