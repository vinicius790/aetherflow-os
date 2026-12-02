from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Generic, Literal, TypeVar
from uuid import UUID, uuid4

from pydantic import (
    AliasChoices,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)

PayloadT = TypeVar("PayloadT")


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_now_iso() -> str:
    return _utc_now().isoformat()


class ContractModel(BaseModel):
    """Base Pydantic v2 para todos os contratos de entrada/saída da API AETHERFLOW."""

    model_config = ConfigDict(
        populate_by_name=True,
        from_attributes=True,
        str_strip_whitespace=True,
        extra="ignore",
    )


# ---------------------------------------------------------------------------
# Tipos Canônicos Compartilhados (@aether/shared-types)
# ---------------------------------------------------------------------------

WorkspaceModuleId = Literal[
    "overview",
    "cfd-studio",
    "analytics",
    "finops",
    "moderation",
    "tasks",
    "messages",
    "saved",
    "activity",
    "announcements",
]

CFDPresetId = Literal[
    "l-shape-conduction",
    "cavity-double-slip",
    "bluff-square-body",
    "dc-hall-b-live",
]

SolverScheme = Literal[
    "LAPLACE_DIFFUSION",
    "FVM_UPWIND",
    "FVM_HYBRID",
    "FVM_POWER_LAW",
    "TVD_QUICK",
    "TVD_SUPERBEE",
    "TVD_VAN_LEER",
]

WallDistanceMode = Literal["half-cell-2d", "boundary-node-1d"]
AshraeAirClass = Literal["A1", "A2", "A3", "A4"]
ThrottleClass = Literal["NOMINAL", "INTENTIONAL_POWER_CAP", "CRITICAL_THERMAL_THROTTLE"]

StreamChannelName = Literal[
    "cluster.stream",
    "cfd.progress",
    "warroom.chat",
    "live.activity",
]

WsChannelName = Literal[
    "cluster.stream",
    "cfd.progress",
    "warroom.chat",
    "live.activity",
    "cfd.snapshot",
    "sre.alert",
    "finops.delta",
    "moderation.cr",
    "warroom.message",
    "connectors.health",
    "system.ping",
    "system.pong",
    "system.replay",
    "system.ack",
]


# ---------------------------------------------------------------------------
# 1. Telemetria de Cluster, Índices Térmicos ASHRAE & CDU
# ---------------------------------------------------------------------------


class RackNodeTelemetry(ContractModel):
    """Telemetria instantânea de um rack de GPUs (DCGM + Redfish + Kepler)."""

    rack_id: str = Field(
        min_length=1,
        validation_alias=AliasChoices("rack_id", "rackId"),
    )
    datacenter_id: str = Field(
        default="dc-west-01",
        min_length=1,
        validation_alias=AliasChoices("datacenter_id", "datacenterId"),
    )
    hall: Literal["Hall-A", "Hall-B (L-Wing)", "Hall-C", "Liquid-GB200"] | str = "Hall-A"
    grid_row: int = Field(ge=0, validation_alias=AliasChoices("grid_row", "gridRow"))
    grid_col: int = Field(ge=0, validation_alias=AliasChoices("grid_col", "gridCol"))
    gpu_model: Literal["H100 SXM5", "GB200 NVL72", "B200 HGX"] | str = Field(
        default="H100 SXM5",
        validation_alias=AliasChoices("gpu_model", "gpuModel"),
    )
    gpu_count: int = Field(ge=1, validation_alias=AliasChoices("gpu_count", "gpuCount"))
    utilization_pct: float = Field(
        ge=0.0,
        le=100.0,
        validation_alias=AliasChoices("utilization_pct", "utilizationPct", "gpu_utilization_pct"),
    )
    power_draw_kw: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("power_draw_kw", "powerDrawKw"),
    )
    power_cap_kw: float = Field(
        gt=0.0,
        validation_alias=AliasChoices("power_cap_kw", "powerCapKw"),
    )
    inlet_temp_c: float = Field(validation_alias=AliasChoices("inlet_temp_c", "inletTempC"))
    exhaust_temp_c: float = Field(validation_alias=AliasChoices("exhaust_temp_c", "exhaustTempC"))
    hbm_temp_c: float = Field(validation_alias=AliasChoices("hbm_temp_c", "hbmTempC"))
    sm_clock_mhz: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("sm_clock_mhz", "smClockMhz"),
    )
    throttle_class: ThrottleClass = Field(
        default="NOMINAL",
        validation_alias=AliasChoices("throttle_class", "throttleClass"),
    )
    hourly_cost_usd: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("hourly_cost_usd", "hourlyCostUsd"),
    )
    kepler_joules_per_sec: float = Field(
        ge=0.0,
        validation_alias=AliasChoices(
            "kepler_joules_per_sec",
            "keplerJoulesPerSec",
            "kepler_joules_sec",
        ),
    )
    recorded_at: datetime = Field(
        default_factory=_utc_now,
        validation_alias=AliasChoices("recorded_at", "recordedAt", "time"),
    )


class TelemetryTimeseriesPoint(ContractModel):
    """Ponto agregado de série temporal para gráficos de energia, temperatura, PUE e FinOps."""

    time_label: str = Field(
        min_length=1,
        validation_alias=AliasChoices("time_label", "timeLabel"),
    )
    timestamp: datetime | None = Field(default=None)
    compute_load_kw: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("compute_load_kw", "computeLoadKw"),
    )
    cooling_overhead_kw: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("cooling_overhead_kw", "coolingOverheadKw"),
    )
    peak_temp_c: float = Field(validation_alias=AliasChoices("peak_temp_c", "peakTempC"))
    pue: float = Field(ge=1.0)
    spend_rate_usd_hr: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("spend_rate_usd_hr", "spendRateUsdHr"),
    )
    sci_score_gco2: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("sci_score_gco2", "sciScoreGco2"),
    )


class DataCenterThermalIndices(ContractModel):
    """Índices térmicos ASHRAE TC 9.9 / RCI / RTI / SHI / RHI."""

    rci_hi_pct: float = Field(
        ge=0.0,
        le=100.0,
        validation_alias=AliasChoices("rci_hi_pct", "rciHiPct"),
    )
    rci_lo_pct: float = Field(
        ge=0.0,
        le=100.0,
        validation_alias=AliasChoices("rci_lo_pct", "rciLoPct"),
    )
    rti_pct: float = Field(ge=0.0, validation_alias=AliasChoices("rti_pct", "rtiPct"))
    rti_diagnosis: Literal["BALANCED", "NET_RECIRCULATION", "NET_BYPASS"] = Field(
        validation_alias=AliasChoices("rti_diagnosis", "rtiDiagnosis"),
    )
    shi: float = Field(ge=0.0, le=1.0)
    rhi: float = Field(ge=0.0, le=1.0)
    pue: float = Field(ge=1.0)
    wue_liters_per_kwh: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("wue_liters_per_kwh", "wueLitersPerKwh"),
    )
    ashrae_class: AshraeAirClass = Field(
        default="A1",
        validation_alias=AliasChoices("ashrae_class", "ashraeClass"),
    )
    compliance_status: Literal["IDEAL", "GOOD", "ACCEPTABLE", "POOR_HOTSPOT"] = Field(
        validation_alias=AliasChoices("compliance_status", "complianceStatus"),
    )


class CduControlOutput(ContractModel):
    """Estado termodinâmico e atuação PID da CDU (Liquid Cooling GB200 NVL72)."""

    dew_point_c: float = Field(validation_alias=AliasChoices("dew_point_c", "dewPointC"))
    safe_min_supply_temp_c: float = Field(
        validation_alias=AliasChoices("safe_min_supply_temp_c", "safeMinSupplyTempC"),
    )
    computed_supply_temp_c: float = Field(
        validation_alias=AliasChoices("computed_supply_temp_c", "computedSupplyTempC"),
    )
    computed_return_temp_c: float = Field(
        validation_alias=AliasChoices("computed_return_temp_c", "computedReturnTempC"),
    )
    condensation_risk: bool = Field(
        validation_alias=AliasChoices("condensation_risk", "condensationRisk"),
    )
    primary_valve_opening_pct: float = Field(
        ge=0.0,
        le=100.0,
        validation_alias=AliasChoices("primary_valve_opening_pct", "primaryValveOpeningPct"),
    )
    pump_power_kw: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("pump_power_kw", "pumpPowerKw"),
    )

    @model_validator(mode="after")
    def _validate_thermal_loop(self) -> CduControlOutput:
        if self.computed_return_temp_c < self.computed_supply_temp_c:
            raise ValueError(
                "computed_return_temp_c deve ser maior ou igual a computed_supply_temp_c."
            )
        return self


class ActivityEvent(ContractModel):
    """Evento operacional publicado no feed `live.activity`."""

    id: str = Field(default_factory=lambda: f"act-{uuid4().hex[:12]}")
    timestamp_iso: str = Field(
        default_factory=_utc_now_iso,
        validation_alias=AliasChoices("timestamp_iso", "timestampIso"),
    )
    kind: Literal[
        "CFD_CONVERGED",
        "GPU_THROTTLED",
        "CR_APPROVED",
        "CR_DECLINED",
        "CRAC_TUNED",
        "BUDGET_REBALANCED",
        "CDU_DEWPOINT_GUARD",
    ]
    title: str = Field(min_length=1)
    actor: str = Field(min_length=1)
    status: Literal["Completed", "Pending", "In Progress"] = "Completed"
    severity: Literal["nominal", "warning", "critical"] = "nominal"
    delta_usd: float = Field(
        default=0.0,
        validation_alias=AliasChoices("delta_usd", "deltaUsd"),
    )
    linked_module: WorkspaceModuleId | None = Field(
        default=None,
        validation_alias=AliasChoices("linked_module", "linkedModule"),
    )


class ClusterTelemetryStreamPayload(ContractModel):
    """Payload consolidado trafegado no canal WebSocket `cluster.stream`."""

    datacenter_id: str = Field(
        default="dc-west-01",
        validation_alias=AliasChoices("datacenter_id", "datacenterId"),
    )
    racks: list[RackNodeTelemetry] = Field(default_factory=list)
    timeseries_point: TelemetryTimeseriesPoint | None = Field(
        default=None,
        validation_alias=AliasChoices("timeseries_point", "timeseriesPoint"),
    )
    thermal_indices: DataCenterThermalIndices | None = Field(
        default=None,
        validation_alias=AliasChoices("thermal_indices", "thermalIndices"),
    )
    cdu: CduControlOutput | None = None
    activity_event: ActivityEvent | None = Field(
        default=None,
        validation_alias=AliasChoices("activity_event", "activityEvent"),
    )


class LiveActivityEventPayload(ContractModel):
    """Payload trafegado no canal WebSocket `live.activity`."""

    datacenter_id: str = Field(
        default="dc-west-01",
        validation_alias=AliasChoices("datacenter_id", "datacenterId"),
    )
    event: ActivityEvent
    correlation_id: str | None = Field(
        default=None,
        validation_alias=AliasChoices("correlation_id", "correlationId"),
    )


class DcgmThrottleClassificationResponse(ContractModel):
    """Resposta da classificação de throttle DCGM."""

    classification: ThrottleClass
    estimated_tflops_loss_pct: float = Field(ge=0.0, le=100.0)


# ---------------------------------------------------------------------------
# 2. Snapshots CFD & Progresso do Solver FVM
# ---------------------------------------------------------------------------


class CFDPhysicsParams(ContractModel):
    """Parâmetros físicos e numéricos do solver FVM 2D."""

    dx: float = Field(gt=0.0)
    dy: float = Field(gt=0.0)
    conductivity_or_gamma: float = Field(
        gt=0.0,
        validation_alias=AliasChoices("conductivity_or_gamma", "conductivityOrGamma", "gamma"),
    )
    density_rho: float = Field(
        gt=0.0,
        validation_alias=AliasChoices("density_rho", "densityRho", "rho"),
    )
    inlet_velocity_u: float = Field(
        default=0.0,
        validation_alias=AliasChoices("inlet_velocity_u", "inletVelocityU"),
    )
    scheme: SolverScheme = "FVM_UPWIND"
    wall_distance_mode: WallDistanceMode = Field(
        default="half-cell-2d",
        validation_alias=AliasChoices("wall_distance_mode", "wallDistanceMode"),
    )
    relaxation_omega: float = Field(
        default=1.0,
        gt=0.0,
        le=2.0,
        validation_alias=AliasChoices("relaxation_omega", "relaxationOmega"),
    )
    convergence_tol: float = Field(
        default=1e-6,
        gt=0.0,
        validation_alias=AliasChoices("convergence_tol", "convergenceTol"),
    )


class ResidualSample(ContractModel):
    """Amostra da curva de convergência do solver por iteração."""

    iter: int = Field(ge=0)
    l2: float = Field(ge=0.0)
    l_inf: float = Field(ge=0.0, validation_alias=AliasChoices("l_inf", "lInf"))


class SolverFieldStats(ContractModel):
    """Estatísticas globais do campo escalar resolvido."""

    active_count: int = Field(ge=0, validation_alias=AliasChoices("active_count", "activeCount"))
    min: float
    max: float
    mean: float
    sum: float = 0.0
    global_flux_imbalance_pct: float = Field(
        default=0.0,
        validation_alias=AliasChoices("global_flux_imbalance_pct", "globalFluxImbalancePct"),
    )


class SolverTelemetrySnapshot(ContractModel):
    """Snapshot completo de telemetria de uma execução do solver CFD."""

    iteration: int = Field(ge=0)
    residual_l2: float = Field(ge=0.0, validation_alias=AliasChoices("residual_l2", "residualL2"))
    residual_l_inf: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("residual_l_inf", "residualLInf"),
    )
    max_peclet: float = Field(ge=0.0, validation_alias=AliasChoices("max_peclet", "maxPeclet"))
    max_false_diffusion_ratio: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("max_false_diffusion_ratio", "maxFalseDiffusionRatio"),
    )
    converged: bool
    stats: SolverFieldStats
    scalar_field: list[float] = Field(
        default_factory=list,
        validation_alias=AliasChoices("scalar_field", "scalarField"),
    )
    residual_history: list[ResidualSample] = Field(
        default_factory=list,
        validation_alias=AliasChoices("residual_history", "residualHistory"),
    )


CfdProgressPhase = Literal["QUEUED", "ASSEMBLING", "SOLVING", "CONVERGED", "FAILED"]


class CfdProgressPayload(ContractModel):
    """Evento de progresso em tempo real trafegado no canal `cfd.progress`."""

    job_id: str = Field(min_length=1, validation_alias=AliasChoices("job_id", "jobId"))
    preset_id: CFDPresetId = Field(validation_alias=AliasChoices("preset_id", "presetId"))
    phase: CfdProgressPhase = "SOLVING"
    iteration: int = Field(ge=0)
    total_iterations: int | None = Field(
        default=None,
        ge=1,
        validation_alias=AliasChoices("total_iterations", "totalIterations"),
    )
    progress_pct: float = Field(
        ge=0.0,
        le=100.0,
        validation_alias=AliasChoices("progress_pct", "progressPct"),
    )
    residual_l2: float = Field(ge=0.0, validation_alias=AliasChoices("residual_l2", "residualL2"))
    residual_l_inf: float = Field(
        default=0.0,
        ge=0.0,
        validation_alias=AliasChoices("residual_l_inf", "residualLInf"),
    )
    converged: bool = False
    peak_scalar: float | None = Field(
        default=None,
        validation_alias=AliasChoices("peak_scalar", "peakScalar"),
    )
    mean_scalar: float | None = Field(
        default=None,
        validation_alias=AliasChoices("mean_scalar", "meanScalar"),
    )
    message: str | None = None


class CfdSnapshotCreate(ContractModel):
    """Payload para persistir um snapshot CFD no TimescaleDB / PostgreSQL."""

    datacenter_id: str = Field(
        default="dc-west-01",
        min_length=1,
        validation_alias=AliasChoices("datacenter_id", "datacenterId"),
    )
    preset_id: CFDPresetId = Field(validation_alias=AliasChoices("preset_id", "presetId"))
    title: str = Field(min_length=1, max_length=200)
    author: str = Field(min_length=1, max_length=120)
    mesh_rows: int = Field(ge=3, le=512, validation_alias=AliasChoices("mesh_rows", "meshRows"))
    mesh_cols: int = Field(ge=3, le=512, validation_alias=AliasChoices("mesh_cols", "meshCols"))
    physics: CFDPhysicsParams
    peak_scalar: float = Field(validation_alias=AliasChoices("peak_scalar", "peakScalar"))
    mean_scalar: float = Field(validation_alias=AliasChoices("mean_scalar", "meanScalar"))
    residual_l2: float = Field(ge=0.0, validation_alias=AliasChoices("residual_l2", "residualL2"))
    scalar_field: list[float] = Field(
        default_factory=list,
        validation_alias=AliasChoices("scalar_field", "scalarField"),
    )
    snapshot: SolverTelemetrySnapshot | None = None

    @model_validator(mode="after")
    def _validate_mesh_dimensions(self) -> CfdSnapshotCreate:
        expected = self.mesh_rows * self.mesh_cols
        if self.scalar_field and len(self.scalar_field) != expected:
            raise ValueError(
                f"scalar_field possui {len(self.scalar_field)} células, esperado {expected} "
                f"({self.mesh_rows}x{self.mesh_cols})."
            )
        if (
            self.snapshot is not None
            and self.snapshot.scalar_field
            and len(self.snapshot.scalar_field) != expected
        ):
            raise ValueError(
                f"snapshot.scalar_field possui {len(self.snapshot.scalar_field)} células, "
                f"esperado {expected} ({self.mesh_rows}x{self.mesh_cols})."
            )
        return self


class CfdSnapshotRecord(CfdSnapshotCreate):
    """Registro persistido de snapshot CFD (`cfd_snapshots`)."""

    id: UUID | str = Field(default_factory=uuid4)
    created_at: datetime = Field(
        default_factory=_utc_now,
        validation_alias=AliasChoices("created_at", "createdAt", "savedAtIso"),
    )


# ---------------------------------------------------------------------------
# 3. Change Requests & Canary Gate SRE
# ---------------------------------------------------------------------------

ChangeRequestCategory = Literal[
    "AI_WORKLOAD_DEPLOY",
    "CRAC_SETPOINT",
    "RACK_EXPANSION",
    "AIRFLOW_BAFFLE",
]
ChangeRequestStatus = Literal["PENDING", "APPROVED", "DECLINED"]
CanaryGateStatus = Literal["PASS", "WARN", "BLOCK_ROLLBACK"]


class ChangeModerationRequestCreate(ContractModel):
    """Payload de criação de uma solicitação de mudança térmica/capacidade (CR)."""

    cr_code: str = Field(
        min_length=2,
        max_length=40,
        validation_alias=AliasChoices("cr_code", "crCode", "code"),
    )
    title: str = Field(min_length=3, max_length=240)
    category: ChangeRequestCategory
    author_name: str = Field(
        min_length=1,
        validation_alias=AliasChoices("author_name", "authorName"),
    )
    author_role: str = Field(
        default="SRE Engineer",
        min_length=1,
        validation_alias=AliasChoices("author_role", "authorRole"),
    )
    estimated_monthly_delta_usd: Decimal | float = Field(
        validation_alias=AliasChoices(
            "estimated_monthly_delta_usd",
            "estimatedMonthlyDeltaUsd",
            "cost_delta_usd",
        ),
    )
    predicted_max_temp_before_c: float = Field(
        validation_alias=AliasChoices(
            "predicted_max_temp_before_c",
            "predictedMaxTempBeforeC",
            "temp_before_c",
        ),
    )
    predicted_max_temp_after_c: float = Field(
        validation_alias=AliasChoices(
            "predicted_max_temp_after_c",
            "predictedMaxTempAfterC",
            "temp_after_c",
        ),
    )
    predicted_rci_hi_before: float = Field(
        ge=0.0,
        le=100.0,
        validation_alias=AliasChoices("predicted_rci_hi_before", "predictedRciHiBefore"),
    )
    predicted_rci_hi_after: float = Field(
        ge=0.0,
        le=100.0,
        validation_alias=AliasChoices("predicted_rci_hi_after", "predictedRciHiAfter"),
    )
    dew_point_margin_c: float = Field(
        validation_alias=AliasChoices("dew_point_margin_c", "dewPointMarginC"),
    )
    blast_radius_gpus: int = Field(
        ge=0,
        validation_alias=AliasChoices("blast_radius_gpus", "blastRadiusGpus"),
    )
    preset_target: CFDPresetId = Field(
        default="dc-hall-b-live",
        validation_alias=AliasChoices("preset_target", "presetTarget"),
    )
    delta_heat_kw: float = Field(
        default=0.0,
        validation_alias=AliasChoices("delta_heat_kw", "deltaHeatKw"),
    )
    delta_inlet_u: float = Field(
        default=0.0,
        validation_alias=AliasChoices("delta_inlet_u", "deltaInletU"),
    )
    cfd_snapshot_id: UUID | str | None = Field(
        default=None,
        validation_alias=AliasChoices("cfd_snapshot_id", "cfdSnapshotId"),
    )


class ChangeModerationRequestDecision(ContractModel):
    """Decisão de aprovação ou recusa de um Change Request."""

    status: Literal["APPROVED", "DECLINED"]
    reviewed_by: str = Field(
        min_length=1,
        validation_alias=AliasChoices("reviewed_by", "reviewedBy"),
    )
    comment: str | None = None


class ChangeModerationRequest(ChangeModerationRequestCreate):
    """Contrato completo de um Change Request com risco SRE 5D e status de Canary Gate."""

    id: UUID | str = Field(default_factory=uuid4)
    risk_score: int = Field(
        ge=0,
        le=100,
        validation_alias=AliasChoices("risk_score", "riskScore"),
    )
    canary_gate_status: CanaryGateStatus = Field(
        validation_alias=AliasChoices("canary_gate_status", "canaryGateStatus"),
    )
    status: ChangeRequestStatus = "PENDING"
    reviewed_by: str | None = Field(
        default=None,
        validation_alias=AliasChoices("reviewed_by", "reviewedBy"),
    )
    reviewed_at: datetime | None = Field(
        default=None,
        validation_alias=AliasChoices("reviewed_at", "reviewedAt"),
    )
    created_at: datetime = Field(
        default_factory=_utc_now,
        validation_alias=AliasChoices("created_at", "createdAt", "createdAtIso"),
    )


class CanaryGateEvaluationRequest(ContractModel):
    """Requisição de webhook compatível com Argo Rollouts / Flagger AnalysisRun."""

    cr_code: str = Field(min_length=1, validation_alias=AliasChoices("cr_code", "crCode"))
    delta_temp_c: float = Field(validation_alias=AliasChoices("delta_temp_c", "deltaTempC"))
    rci_hi_after: float = Field(
        ge=0.0,
        le=100.0,
        validation_alias=AliasChoices("rci_hi_after", "rciHiAfter"),
    )
    dew_point_margin_c: float = Field(
        validation_alias=AliasChoices("dew_point_margin_c", "dewPointMarginC"),
    )
    blast_radius_gpus: int = Field(
        ge=0,
        validation_alias=AliasChoices("blast_radius_gpus", "blastRadiusGpus"),
    )
    monthly_cost_delta_usd: float = Field(
        validation_alias=AliasChoices("monthly_cost_delta_usd", "monthlyCostDeltaUsd"),
    )


class CanaryGateEvaluationResponse(ContractModel):
    """Resultado da avaliação do Canary Gate 5D."""

    cr_code: str
    risk_score: int = Field(ge=0, le=100)
    canary_gate_status: CanaryGateStatus
    argo_phase: Literal["Successful", "Failed"]
    auto_rollback_triggered: bool
    blocking_reasons: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# 4. Tasks & Incidentes Operacionais
# ---------------------------------------------------------------------------

TaskBucket = Literal["OVERDUE", "TODAY", "UPCOMING", "COMPLETED"]
TaskCategory = Literal["THERMAL_ALERT", "SRE", "CAPACITY", "FINOPS"]
TaskSeverity = Literal["P0", "P1", "P2", "P3"]


class LinkedCfdCell(ContractModel):
    """Célula da malha CFD vinculada a uma task de incidente térmico."""

    preset_id: CFDPresetId = Field(validation_alias=AliasChoices("preset_id", "presetId"))
    row: int = Field(ge=0)
    col: int = Field(ge=0)
    temp_c: float = Field(validation_alias=AliasChoices("temp_c", "tempC"))


class IncidentTaskCreate(ContractModel):
    """Payload de criação de tarefa/incidente SRE/FinOps/Térmico."""

    title: str = Field(min_length=2, max_length=240)
    description: str = Field(default="", max_length=4000)
    bucket: TaskBucket = "TODAY"
    category: TaskCategory
    severity: TaskSeverity = "P2"
    assignee: str = Field(min_length=1, max_length=120)
    linked_cell: LinkedCfdCell | None = Field(
        default=None,
        validation_alias=AliasChoices("linked_cell", "linkedCell"),
    )
    due_label: str = Field(
        default="Today",
        min_length=1,
        validation_alias=AliasChoices("due_label", "dueLabel"),
    )
    due_at: datetime | None = Field(
        default=None,
        validation_alias=AliasChoices("due_at", "dueAt"),
    )


class IncidentTaskUpdate(ContractModel):
    """Payload parcial para atualização de tarefa operacional."""

    title: str | None = Field(default=None, min_length=2, max_length=240)
    description: str | None = Field(default=None, max_length=4000)
    bucket: TaskBucket | None = None
    category: TaskCategory | None = None
    severity: TaskSeverity | None = None
    assignee: str | None = Field(default=None, min_length=1, max_length=120)
    linked_cell: LinkedCfdCell | None = Field(
        default=None,
        validation_alias=AliasChoices("linked_cell", "linkedCell"),
    )
    due_label: str | None = Field(
        default=None,
        min_length=1,
        validation_alias=AliasChoices("due_label", "dueLabel"),
    )
    due_at: datetime | None = Field(
        default=None,
        validation_alias=AliasChoices("due_at", "dueAt"),
    )


class IncidentTask(IncidentTaskCreate):
    """Contrato completo de tarefa/incidente operacional."""

    id: str = Field(default_factory=lambda: f"tsk-{uuid4().hex[:12]}")
    created_at: datetime = Field(
        default_factory=_utc_now,
        validation_alias=AliasChoices("created_at", "createdAt"),
    )
    updated_at: datetime = Field(
        default_factory=_utc_now,
        validation_alias=AliasChoices("updated_at", "updatedAt"),
    )


# ---------------------------------------------------------------------------
# 5. War-Room Messages, Threads & Spans OpenTelemetry GenAI
# ---------------------------------------------------------------------------

WarRoomSenderRole = Literal["OPERATOR", "AETHERBOT_AI", "SYSTEM"]
WarRoomAttachmentType = Literal["CFD_SNAPSHOT", "RUNBOOK_PDF", "PROMQL_QUERY", "AUDIO_BRIEF"]


class WarRoomAttachment(ContractModel):
    """Anexo estruturado em mensagem do War-Room."""

    type: WarRoomAttachmentType
    label: str = Field(min_length=1, max_length=200)
    meta: str | None = Field(default=None, max_length=500)
    preset_id: CFDPresetId | None = Field(
        default=None,
        validation_alias=AliasChoices("preset_id", "presetId"),
    )
    snapshot_id: str | None = Field(
        default=None,
        validation_alias=AliasChoices("snapshot_id", "snapshotId"),
    )


class OtelGenAiSpan(ContractModel):
    """Span OpenTelemetry GenAI anexado às respostas do AetherBot no War-Room."""

    span_id: str = Field(
        min_length=1,
        validation_alias=AliasChoices("span_id", "spanId"),
    )
    name: str = Field(min_length=1)
    duration_ms: float = Field(
        ge=0.0,
        validation_alias=AliasChoices("duration_ms", "durationMs"),
    )
    status: Literal["OK", "ERROR"] = "OK"
    attributes: dict[str, str | int | float | bool] = Field(default_factory=dict)


class WarRoomMessageCreate(ContractModel):
    """Payload de envio de mensagem no War-Room."""

    thread_id: str = Field(
        min_length=1,
        validation_alias=AliasChoices("thread_id", "threadId"),
    )
    sender_id: str = Field(
        min_length=1,
        validation_alias=AliasChoices("sender_id", "senderId"),
    )
    sender_name: str = Field(
        min_length=1,
        validation_alias=AliasChoices("sender_name", "senderName"),
    )
    sender_role: WarRoomSenderRole = Field(
        validation_alias=AliasChoices("sender_role", "senderRole"),
    )
    content: str = Field(min_length=1, max_length=16000)
    attachment: WarRoomAttachment | None = None
    otel_spans: list[OtelGenAiSpan] = Field(
        default_factory=list,
        validation_alias=AliasChoices("otel_spans", "otelSpans"),
    )


class WarRoomMessage(WarRoomMessageCreate):
    """Mensagem persistida e distribuída via canal `warroom.chat`."""

    id: str = Field(default_factory=lambda: f"msg-{uuid4().hex[:12]}")
    timestamp_label: str = Field(
        default_factory=lambda: _utc_now().strftime("%H:%M:%S UTC"),
        validation_alias=AliasChoices("timestamp_label", "timestampLabel"),
    )
    created_at: datetime = Field(
        default_factory=_utc_now,
        validation_alias=AliasChoices("created_at", "createdAt"),
    )


class WarRoomThread(ContractModel):
    """Metadata de uma sala/thread de War-Room."""

    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    subtitle: str = ""
    contact_name: str = Field(
        min_length=1,
        validation_alias=AliasChoices("contact_name", "contactName"),
    )
    contact_title: str = Field(
        default="",
        validation_alias=AliasChoices("contact_title", "contactTitle"),
    )
    status: Literal["online", "on-call", "ai-agent"] = "online"
    sla_impact_label: str = Field(
        default="Nominal",
        validation_alias=AliasChoices("sla_impact_label", "slaImpactLabel"),
    )
    mttr_label: str = Field(
        default="--",
        validation_alias=AliasChoices("mttr_label", "mttrLabel"),
    )
    unread_count: int = Field(
        default=0,
        ge=0,
        validation_alias=AliasChoices("unread_count", "unreadCount"),
    )


class WarRoomChatPayload(ContractModel):
    """Payload de evento trafegado no canal WebSocket `warroom.chat`."""

    thread_id: str = Field(
        min_length=1,
        validation_alias=AliasChoices("thread_id", "threadId"),
    )
    message: WarRoomMessage | None = None
    typing: bool | None = None
    actor_name: str | None = Field(
        default=None,
        validation_alias=AliasChoices("actor_name", "actorName"),
    )
    presence_status: Literal["online", "on-call", "ai-agent", "offline"] | None = Field(
        default=None,
        validation_alias=AliasChoices("presence_status", "presenceStatus"),
    )

    @model_validator(mode="after")
    def _ensure_message_or_signal(self) -> WarRoomChatPayload:
        if self.message is None and self.typing is None and self.presence_status is None:
            raise ValueError(
                "WarRoomChatPayload requer ao menos 'message', 'typing' ou 'presence_status'."
            )
        return self


# ---------------------------------------------------------------------------
# 6. Connectors (DCGM, Redfish, Modbus CDU, BACnet CRAC, Kepler, Prometheus)
# ---------------------------------------------------------------------------

ConnectorStatus = Literal["CONNECTED", "DEGRADED", "SIMULATED", "DISCONNECTED"]


class TelemetryConnectorCreate(ContractModel):
    """Payload de registro/criação de conector de telemetria de infraestrutura."""

    id: str = Field(default_factory=lambda: f"conn-{uuid4().hex[:8]}", min_length=1)
    name: str = Field(min_length=2, max_length=160)
    protocol: str = Field(min_length=2, max_length=80)
    endpoint: str = Field(min_length=3, max_length=512)
    status: ConnectorStatus = "SIMULATED"
    latency_ms: float = Field(
        default=0.0,
        ge=0.0,
        validation_alias=AliasChoices("latency_ms", "latencyMs"),
    )
    enabled: bool = True
    metrics_per_sec: float = Field(
        default=0.0,
        ge=0.0,
        validation_alias=AliasChoices("metrics_per_sec", "metricsPerSec"),
    )
    tags: dict[str, str] = Field(default_factory=dict)

    @field_validator("endpoint")
    @classmethod
    def _validate_endpoint_non_blank(cls, value: str) -> str:
        if not value or any(ch.isspace() for ch in value):
            raise ValueError("endpoint não pode ser vazio ou conter espaços em branco.")
        return value


class TelemetryConnectorUpdate(ContractModel):
    """Payload de atualização parcial de conector de telemetria."""

    name: str | None = Field(default=None, min_length=2, max_length=160)
    protocol: str | None = Field(default=None, min_length=2, max_length=80)
    endpoint: str | None = Field(default=None, min_length=3, max_length=512)
    status: ConnectorStatus | None = None
    latency_ms: float | None = Field(
        default=None,
        ge=0.0,
        validation_alias=AliasChoices("latency_ms", "latencyMs"),
    )
    enabled: bool | None = None
    metrics_per_sec: float | None = Field(
        default=None,
        ge=0.0,
        validation_alias=AliasChoices("metrics_per_sec", "metricsPerSec"),
    )
    error_message: str | None = Field(
        default=None,
        validation_alias=AliasChoices("error_message", "errorMessage"),
    )
    tags: dict[str, str] | None = None


class TelemetryConnector(TelemetryConnectorCreate):
    """Estado operacional completo de um conector de telemetria."""

    last_heartbeat_at: datetime | None = Field(
        default_factory=_utc_now,
        validation_alias=AliasChoices("last_heartbeat_at", "lastHeartbeatAt"),
    )
    error_message: str | None = Field(
        default=None,
        validation_alias=AliasChoices("error_message", "errorMessage"),
    )


class ConnectorHealthSummary(ContractModel):
    """Resumo agregado da saúde dos conectores de ingestão."""

    total: int = Field(ge=0)
    connected: int = Field(ge=0)
    degraded: int = Field(ge=0)
    simulated: int = Field(ge=0)
    disconnected: int = Field(ge=0)
    total_metrics_per_sec: float = Field(ge=0.0)
    connectors: list[TelemetryConnector] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# 7. Envelopes do Stream WebSocket & Metadados de Replay
# ---------------------------------------------------------------------------


class WsReplaySummary(ContractModel):
    """Resumo enviado ao cliente após replay por `Last-Event-Seq`."""

    replayed_from_seq: int = Field(
        ge=0,
        validation_alias=AliasChoices("replayed_from_seq", "replayedFromSeq"),
    )
    count: int = Field(ge=0)
    oldest_available_seq: int | None = Field(
        default=None,
        ge=0,
        validation_alias=AliasChoices("oldest_available_seq", "oldestAvailableSeq"),
    )
    latest_seq: int = Field(
        ge=0,
        validation_alias=AliasChoices("latest_seq", "latestSeq"),
    )
    gap_detected: bool = Field(
        default=False,
        validation_alias=AliasChoices("gap_detected", "gapDetected"),
    )
    channels: list[str] = Field(default_factory=list)


class WsStreamEnvelope(ContractModel, Generic[PayloadT]):
    """Envelope canônico de mensagens WebSocket do `WebSocketStreamHub`."""

    seq: int | None = Field(default=None, ge=0)
    channel: WsChannelName | str
    type: str = "event"
    timestamp_iso: str = Field(
        default_factory=_utc_now_iso,
        validation_alias=AliasChoices("timestamp_iso", "timestampIso"),
    )
    payload: PayloadT | Any = None
    ts: int | None = None
    status: str | None = None
