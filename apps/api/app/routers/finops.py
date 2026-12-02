from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import Field

from app.finops.focus_sci_engine import FocusGreenOpsRecord, compute_focus_sci
from app.schemas.contracts import ContractModel

router = APIRouter(prefix="/api/v1/finops", tags=["FinOps FOCUS 1.1 & ISO 21031 SCI"])

FinOpsRuleId = Literal["auto-throttle-idle", "dynamic-crac-cfd", "spot-gpu-failover"]


class FocusSciEvalRequest(ContractModel):
    resource_id: str = "rack-b14-gb200"
    k8s_namespace: str = "ai-training-prod"
    gpu_hours: float = Field(default=64.0, ge=0.0)
    hourly_gpu_rate_usd: float = Field(default=4.15, ge=0.0)
    kepler_joules_total: float = Field(default=231_120_000.0, ge=0.0)
    pue: float = Field(default=1.184, ge=1.0)
    electricity_rate_usd_kwh: float = Field(default=0.11, ge=0.0)
    throttle_loss_pct: float = Field(default=14.2, ge=0.0, le=100.0)
    grid_intensity_gco2_kwh: float = Field(default=245.0, ge=0.0)
    functional_units_r: float = Field(default=620.0, gt=0.0)


class FinOpsAutomationRuleModel(ContractModel):
    id: FinOpsRuleId
    label: str
    description: str
    enabled: bool
    monthly_savings_usd: float = Field(ge=0.0)
    temp_reduction_c: float
    inlet_velocity_boost: float
    heat_scale_factor: float = Field(gt=0.0, le=2.0)


class FinOpsRuleToggleResponse(ContractModel):
    rule: FinOpsAutomationRuleModel
    active_heat_scale_factor: float
    active_inlet_velocity_boost: float
    total_monthly_savings_usd: float


class FinOpsSavingsGoalModel(ContractModel):
    id: str
    title: str
    subtitle: str
    progress_pct: int = Field(ge=0, le=100)
    current_usd: float = Field(ge=0.0)
    target_usd: float = Field(gt=0.0)
    color: str


class GoalContributionRequest(ContractModel):
    delta_usd: float = Field(gt=0.0)


class BudgetCapResponse(ContractModel):
    monthly_budget_cap_usd: float = Field(gt=0.0)
    active_monthly_savings_usd: float = Field(ge=0.0)
    net_projected_spend_usd: float


class BudgetCapUpdateRequest(ContractModel):
    monthly_budget_cap_usd: float = Field(gt=0.0)


class RevOpsRenewalAccountModel(ContractModel):
    account_name: str
    contract_stage: str
    arr_formatted: str
    expansion_pipeline_formatted: str
    health_score: int = Field(ge=0, le=100)
    renewal_window: str


class RevOpsNocSlaSummaryResponse(ContractModel):
    schema_version: str = "glassy-v43"
    primary_account: str = "Saffron Retail"
    currency_mode: Literal["INR_CR_L", "USD_M_K", "EUR_M_K"] = "INR_CR_L"
    arr_display: str = "₹1.63Cr"
    pipeline_expansion_display: str = "₹38.0L"
    arr_inr_value: float = 16_300_000.0
    pipeline_expansion_inr_value: float = 3_800_000.0
    open_tickets: int = 4
    avg_first_response_min: int = 9
    sla_breaches: int = 1
    csat_score: float = 4.8
    accounts: list[RevOpsRenewalAccountModel]


_RULES: list[FinOpsAutomationRuleModel] = [
    FinOpsAutomationRuleModel(
        id="auto-throttle-idle",
        label="Auto-Throttle Idle CUDA Kernels (>15m)",
        description="Reduz potência de GPUs ociosas via Redfish PATCH, baixando a carga térmica no CFD Twin.",
        enabled=True,
        monthly_savings_usd=8420.0,
        temp_reduction_c=3.1,
        inlet_velocity_boost=0.0,
        heat_scale_factor=0.88,
    ),
    FinOpsAutomationRuleModel(
        id="dynamic-crac-cfd",
        label="Dynamic CRAC Fan Curve from Live CFD Setpoint",
        description="Ajusta velocidade de insuflamento u_inlet em tempo real conforme picos no Gêmeo Digital.",
        enabled=True,
        monthly_savings_usd=6250.0,
        temp_reduction_c=4.4,
        inlet_velocity_boost=0.35,
        heat_scale_factor=1.0,
    ),
    FinOpsAutomationRuleModel(
        id="spot-gpu-failover",
        label="Carbon-Aware & Spot GPU Failover (ISO SCI)",
        description="Desloca jobs batch para regiões de menor intensidade gCO2/kWh e tarifas Spot.",
        enabled=False,
        monthly_savings_usd=4344.0,
        temp_reduction_c=1.8,
        inlet_velocity_boost=0.0,
        heat_scale_factor=0.92,
    ),
]

_GOALS: list[FinOpsSavingsGoalModel] = [
    FinOpsSavingsGoalModel(id="g-1", title="PUE 1.15 Target", subtitle="Cooling Optimization", progress_pct=74, current_usd=37000.0, target_usd=50000.0, color="#10b981"),
    FinOpsSavingsGoalModel(id="g-2", title="Hall-B Hotspots", subtitle="Zero Throttling Q4", progress_pct=64, current_usd=25600.0, target_usd=40000.0, color="#f59e0b"),
    FinOpsSavingsGoalModel(id="g-3", title="Liquid DLC Phase-1", subtitle="GB200 CDU CapEx", progress_pct=63, current_usd=63000.0, target_usd=100000.0, color="#06b6d4"),
    FinOpsSavingsGoalModel(id="g-4", title="Green PPA Solar", subtitle="ISO 21031 SCI < 110", progress_pct=26, current_usd=15600.0, target_usd=60000.0, color="#8b5cf6"),
    FinOpsSavingsGoalModel(id="g-5", title="Spot Arbitrage", subtitle="FOCUS 1.1 Savings", progress_pct=80, current_usd=32000.0, target_usd=40000.0, color="#ff5d4d"),
]

_STATE: dict[str, float] = {"monthly_budget_cap_usd": 487881.35}


def _compute_coupling_summary() -> tuple[float, float, float]:
    heat_scale = 1.0
    inlet_boost = 0.0
    savings = 0.0
    for rule in _RULES:
        if rule.enabled:
            heat_scale *= rule.heat_scale_factor
            inlet_boost += rule.inlet_velocity_boost
            savings += rule.monthly_savings_usd
    return round(heat_scale, 4), round(inlet_boost, 4), round(savings, 2)


@router.get("/focus-sci", response_model=FocusGreenOpsRecord)
async def get_focus_sci(
    resource_id: str = Query(default="rack-b14-gb200"),
    k8s_namespace: str = Query(default="ai-training-prod"),
    gpu_hours: float = Query(default=64.0, ge=0.0),
    hourly_gpu_rate_usd: float = Query(default=4.15, ge=0.0),
    kepler_joules_total: float = Query(default=231_120_000.0, ge=0.0),
    pue: float = Query(default=1.184, ge=1.0),
    electricity_rate_usd_kwh: float = Query(default=0.11, ge=0.0),
    throttle_loss_pct: float = Query(default=14.2, ge=0.0, le=100.0),
    grid_intensity_gco2_kwh: float = Query(default=245.0, ge=0.0),
    functional_units_r: float = Query(default=620.0, gt=0.0),
) -> FocusGreenOpsRecord:
    """Calcula registro FinOps FOCUS 1.1 + ISO/IEC 21031:2024 SCI com telemetria Kepler."""
    return compute_focus_sci(
        resource_id=resource_id,
        k8s_namespace=k8s_namespace,
        gpu_hours=gpu_hours,
        hourly_gpu_rate_usd=hourly_gpu_rate_usd,
        kepler_joules_total=kepler_joules_total,
        pue=pue,
        electricity_rate_usd_kwh=electricity_rate_usd_kwh,
        throttle_loss_pct=throttle_loss_pct,
        grid_intensity_gco2_kwh=grid_intensity_gco2_kwh,
        functional_units_r=functional_units_r,
    )


@router.post("/focus-sci/evaluate", response_model=FocusGreenOpsRecord)
async def evaluate_focus_sci(req: FocusSciEvalRequest) -> FocusGreenOpsRecord:
    """Avalia payload FOCUS 1.1 + ISO 21031 SCI parametrizado via POST."""
    return compute_focus_sci(**req.model_dump())


@router.get("/rules", response_model=list[FinOpsAutomationRuleModel])
async def list_finops_rules() -> list[FinOpsAutomationRuleModel]:
    """Lista as regras autônomas de acoplamento FinOps <-> CFD Digital Twin."""
    return list(_RULES)


@router.post("/rules/{rule_id}/toggle", response_model=FinOpsRuleToggleResponse)
async def toggle_finops_rule(rule_id: FinOpsRuleId) -> FinOpsRuleToggleResponse:
    """Alterna o estado de uma regra FinOps e recalcula os fatores de acoplamento CFD."""
    for idx, rule in enumerate(_RULES):
        if rule.id == rule_id:
            updated = rule.model_copy(update={"enabled": not rule.enabled})
            _RULES[idx] = updated
            heat_scale, inlet_boost, total_savings = _compute_coupling_summary()
            return FinOpsRuleToggleResponse(
                rule=updated,
                active_heat_scale_factor=heat_scale,
                active_inlet_velocity_boost=inlet_boost,
                total_monthly_savings_usd=total_savings,
            )
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Rule '{rule_id}' not found",
    )


@router.get("/goals", response_model=list[FinOpsSavingsGoalModel])
async def list_savings_goals() -> list[FinOpsSavingsGoalModel]:
    """Lista metas de economia FinOps & GreenOps."""
    return list(_GOALS)


@router.post("/goals/{goal_id}/contribute", response_model=FinOpsSavingsGoalModel)
async def contribute_to_goal(
    goal_id: str,
    body: GoalContributionRequest,
) -> FinOpsSavingsGoalModel:
    """Aloca aporte financeiro em uma meta de economia FinOps."""
    for idx, goal in enumerate(_GOALS):
        if goal.id == goal_id:
            next_cur = min(goal.target_usd, goal.current_usd + body.delta_usd)
            next_pct = round((next_cur / goal.target_usd) * 100)
            updated = goal.model_copy(update={"current_usd": next_cur, "progress_pct": next_pct})
            _GOALS[idx] = updated
            return updated
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Goal '{goal_id}' not found",
    )


@router.get("/budget", response_model=BudgetCapResponse)
async def get_budget_cap() -> BudgetCapResponse:
    """Retorna o teto orçamentário mensal e a economia ativa pelas regras FinOps."""
    _, _, active_savings = _compute_coupling_summary()
    cap = _STATE["monthly_budget_cap_usd"]
    return BudgetCapResponse(
        monthly_budget_cap_usd=cap,
        active_monthly_savings_usd=active_savings,
        net_projected_spend_usd=round(cap - active_savings, 2),
    )


@router.put("/budget", response_model=BudgetCapResponse)
async def update_budget_cap(body: BudgetCapUpdateRequest) -> BudgetCapResponse:
    """Atualiza o teto orçamentário mensal de infraestrutura IA/Cooling."""
    _STATE["monthly_budget_cap_usd"] = round(body.monthly_budget_cap_usd, 2)
    return await get_budget_cap()


@router.get("/revops-v43", response_model=RevOpsNocSlaSummaryResponse)
async def get_revops_v43_summary(
    currency_mode: Literal["INR_CR_L", "USD_M_K", "EUR_M_K"] = Query(default="INR_CR_L"),
) -> RevOpsNocSlaSummaryResponse:
    """Retorna o resumo Glassy v43 multi-moeda de renovação Enterprise RevOps & NOC SLA."""
    if currency_mode == "USD_M_K":
        arr_display = "$196.4K"
        pipeline_display = "$45.8K"
    elif currency_mode == "EUR_M_K":
        arr_display = "€181.1K"
        pipeline_display = "€42.2K"
    else:
        arr_display = "₹1.63Cr"
        pipeline_display = "₹38.0L"

    accounts = [
        RevOpsRenewalAccountModel(
            account_name="Saffron Retail",
            contract_stage="Enterprise Renewal Q4",
            arr_formatted="₹1.63Cr",
            expansion_pipeline_formatted="₹38.0L",
            health_score=94,
            renewal_window="28 days",
        ),
        RevOpsRenewalAccountModel(
            account_name="Aether Cloud Sovereign",
            contract_stage="Multi-Year GB200 Commit",
            arr_formatted="₹4.10Cr",
            expansion_pipeline_formatted="₹92.5L",
            health_score=98,
            renewal_window="112 days",
        ),
    ]

    return RevOpsNocSlaSummaryResponse(
        schema_version="glassy-v43",
        primary_account="Saffron Retail",
        currency_mode=currency_mode,
        arr_display=arr_display,
        pipeline_expansion_display=pipeline_display,
        arr_inr_value=16_300_000.0,
        pipeline_expansion_inr_value=3_800_000.0,
        open_tickets=4,
        avg_first_response_min=9,
        sla_breaches=1,
        csat_score=4.8,
        accounts=accounts,
    )
