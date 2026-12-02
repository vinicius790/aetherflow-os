from __future__ import annotations

import math
import time
import uuid
from typing import Any, Literal

from pydantic import BaseModel, Field

CanaryGateStatus = Literal["PASS", "WARN", "BLOCK_ROLLBACK"]
ArgoPhase = Literal["Successful", "Failed"]

# Constantes ASHRAE / Magnus-Tetens alinhadas ao modelo físico do frontend (cduLiquidCoolingModel.ts)
MAGNUS_A = 17.625
MAGNUS_B = 243.04
DEW_POINT_SAFETY_MARGIN_C = 2.5
RCI_HI_TARGET_PCT = 96.0


def compute_dew_point_magnus_tetens(
    room_ambient_temp_c: float,
    room_relative_humidity_pct: float,
) -> float:
    """Calcula o ponto de orvalho (°C) via equação de Magnus-Tetens (ASHRAE TC 9.9)."""
    rh_clamped = max(1.0, min(100.0, float(room_relative_humidity_pct)))
    gamma = math.log(rh_clamped / 100.0) + (MAGNUS_A * room_ambient_temp_c) / (
        MAGNUS_B + room_ambient_temp_c
    )
    return round((MAGNUS_B * gamma) / (MAGNUS_A - gamma), 4)


class FiveDimensionalRiskBreakdown(BaseModel):
    delta_t_cfd_score: float = Field(ge=0.0, le=40.0)
    rci_hi_score: float = Field(ge=0.0, le=25.0)
    dew_point_cdu_score: float = Field(ge=0.0, le=20.0)
    blast_radius_gpu_score: float = Field(ge=0.0, le=15.0)
    focus_cost_delta_score: float = Field(ge=0.0, le=10.0)


class FiveDimensionalRiskAssessment(BaseModel):
    cr_code: str
    risk_score: int = Field(ge=0, le=100)
    canary_gate_status: CanaryGateStatus
    argo_phase: ArgoPhase
    auto_rollback_triggered: bool
    delta_temp_c: float
    rci_hi_after: float
    dew_point_c: float | None = None
    safe_min_supply_temp_c: float | None = None
    dew_point_margin_c: float
    condensation_risk: bool
    blast_radius_gpus: int = Field(ge=0)
    monthly_cost_delta_usd: float
    breakdown: FiveDimensionalRiskBreakdown
    blocking_reasons: list[str] = Field(default_factory=list)


def compute_five_dimensional_risk(
    *,
    cr_code: str = "CR-UNSPECIFIED",
    delta_temp_c: float | None = None,
    predicted_max_temp_before_c: float | None = None,
    predicted_max_temp_after_c: float | None = None,
    rci_hi_after: float = 96.0,
    dew_point_margin_c: float | None = None,
    cdu_supply_temp_c: float | None = None,
    room_ambient_temp_c: float = 24.0,
    room_relative_humidity_pct: float = 50.0,
    blast_radius_gpus: int = 0,
    monthly_cost_delta_usd: float = 0.0,
) -> FiveDimensionalRiskAssessment:
    """
    Calcula o score de risco SRE em 5 dimensões (0–100) para Canary Gate de mudanças térmicas/FinOps:
      1. ΔT CFD (°C) — elevação prevista da temperatura máxima na malha FVM (0–40 pts)
      2. RCI_HI (%) — conformidade térmica ASHRAE TC 9.9 pós-mudança (0–25 pts)
      3. Dew-Point CDU (Magnus-Tetens) — margem de condensação T_supply - T_dew (0–20 pts)
      4. Blast Radius (GPUs) — quantidade de aceleradores impactados no cluster (0–15 pts)
      5. Delta Custo FOCUS 1.1 (USD/mês) — impacto financeiro líquido mensal (0–10 pts)
    """
    if delta_temp_c is None:
        if predicted_max_temp_before_c is not None and predicted_max_temp_after_c is not None:
            resolved_delta_temp_c = predicted_max_temp_after_c - predicted_max_temp_before_c
        else:
            resolved_delta_temp_c = 0.0
    else:
        resolved_delta_temp_c = float(delta_temp_c)

    computed_dew_point_c: float | None = None
    safe_min_supply_c: float | None = None

    if dew_point_margin_c is None:
        computed_dew_point_c = compute_dew_point_magnus_tetens(
            room_ambient_temp_c=room_ambient_temp_c,
            room_relative_humidity_pct=room_relative_humidity_pct,
        )
        safe_min_supply_c = round(computed_dew_point_c + DEW_POINT_SAFETY_MARGIN_C, 4)
        supply_c = cdu_supply_temp_c if cdu_supply_temp_c is not None else safe_min_supply_c + 2.5
        resolved_dew_margin_c = supply_c - computed_dew_point_c
    else:
        resolved_dew_margin_c = float(dew_point_margin_c)
        if cdu_supply_temp_c is not None:
            computed_dew_point_c = compute_dew_point_magnus_tetens(
                room_ambient_temp_c=room_ambient_temp_c,
                room_relative_humidity_pct=room_relative_humidity_pct,
            )
            safe_min_supply_c = round(computed_dew_point_c + DEW_POINT_SAFETY_MARGIN_C, 4)

    clamped_rci_hi = max(0.0, min(100.0, float(rci_hi_after)))
    safe_blast_gpus = max(0, int(blast_radius_gpus))

    # Dimensão 1: ΔT CFD (0–40)
    delta_t_score = min(40.0, max(0.0, resolved_delta_temp_c * 5.2))

    # Dimensão 2: RCI_HI ASHRAE (0–25)
    rci_hi_score = min(25.0, max(0.0, (RCI_HI_TARGET_PCT - clamped_rci_hi) * 3.0))

    # Dimensão 3: Margem de Ponto de Orvalho CDU via Magnus-Tetens (0–20)
    condensation_risk = resolved_dew_margin_c < DEW_POINT_SAFETY_MARGIN_C
    if condensation_risk:
        dew_point_score = 20.0
    elif resolved_dew_margin_c < 4.0:
        dew_point_score = min(12.0, (4.0 - resolved_dew_margin_c) * 6.0)
    else:
        dew_point_score = 0.0

    # Dimensão 4: Blast Radius em GPUs (0–15)
    blast_radius_score = min(15.0, safe_blast_gpus / 20.0)

    # Dimensão 5: Delta Custo FOCUS 1.1 mensal em USD (0–10)
    focus_cost_score = min(10.0, max(0.0, float(monthly_cost_delta_usd) / 2000.0))

    raw_total = (
        delta_t_score
        + rci_hi_score
        + dew_point_score
        + blast_radius_score
        + focus_cost_score
    )
    risk_score = int(round(min(100.0, max(0.0, raw_total))))

    blocking_reasons: list[str] = []
    if risk_score >= 70:
        blocking_reasons.append(f"risk_score {risk_score} >= 70 threshold")
    if condensation_risk:
        blocking_reasons.append(
            f"dew_point_margin_c {resolved_dew_margin_c:.2f}°C < {DEW_POINT_SAFETY_MARGIN_C}°C condensation guard"
        )

    auto_rollback = bool(blocking_reasons)
    if auto_rollback:
        canary_gate_status: CanaryGateStatus = "BLOCK_ROLLBACK"
        argo_phase: ArgoPhase = "Failed"
    elif risk_score >= 30 or resolved_dew_margin_c < 4.0 or clamped_rci_hi < RCI_HI_TARGET_PCT:
        canary_gate_status = "WARN"
        argo_phase = "Successful"
    else:
        canary_gate_status = "PASS"
        argo_phase = "Successful"

    return FiveDimensionalRiskAssessment(
        cr_code=cr_code,
        risk_score=risk_score,
        canary_gate_status=canary_gate_status,
        argo_phase=argo_phase,
        auto_rollback_triggered=auto_rollback,
        delta_temp_c=round(resolved_delta_temp_c, 4),
        rci_hi_after=round(clamped_rci_hi, 2),
        dew_point_c=computed_dew_point_c,
        safe_min_supply_temp_c=safe_min_supply_c,
        dew_point_margin_c=round(resolved_dew_margin_c, 4),
        condensation_risk=condensation_risk,
        blast_radius_gpus=safe_blast_gpus,
        monthly_cost_delta_usd=round(float(monthly_cost_delta_usd), 2),
        breakdown=FiveDimensionalRiskBreakdown(
            delta_t_cfd_score=round(delta_t_score, 2),
            rci_hi_score=round(rci_hi_score, 2),
            dew_point_cdu_score=round(dew_point_score, 2),
            blast_radius_gpu_score=round(blast_radius_score, 2),
            focus_cost_delta_score=round(focus_cost_score, 2),
        ),
        blocking_reasons=blocking_reasons,
    )


def _yaml_quote(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def render_argo_analysis_template(
    *,
    template_name: str = "aetherflow-thermal-canary-gate",
    namespace: str = "aetherflow-sre",
    webhook_url: str = "http://aetherflow-api.aetherflow-sre.svc.cluster.local:8000/api/v1/sre/canary-gate",
    prometheus_address: str = "http://prometheus-operated.monitoring.svc.cluster.local:9090",
    max_risk_score: int = 70,
    min_rci_hi_pct: float = 96.0,
    min_dew_point_margin_c: float = 2.5,
    max_delta_temp_c: float = 5.0,
    interval: str = "30s",
    count: int = 5,
    failure_limit: int = 1,
    default_cr_code: str = "CR-4091",
    default_cluster_hall: str = "Hall-B",
) -> str:
    """
    Gera um manifesto YAML compatível com Argo Rollouts `AnalysisTemplate` (argoproj.io/v1alpha1)
    combinando webhook síncrono do Canary Gate 5D com métricas Prometheus de RCI_HI,
    margem de ponto de orvalho CDU (Magnus-Tetens) e ΔT CFD.
    """
    lines = [
        "apiVersion: argoproj.io/v1alpha1",
        "kind: AnalysisTemplate",
        "metadata:",
        f"  name: {_yaml_quote(template_name)}",
        f"  namespace: {_yaml_quote(namespace)}",
        "  labels:",
        '    app.kubernetes.io/part-of: "aetherflow-sre"',
        '    aetherflow.io/gate-model: "five-dimensional-risk"',
        '    aetherflow.io/finops-spec: "focus-1.1"',
        "spec:",
        "  args:",
        "    - name: cr-code",
        f"      value: {_yaml_quote(default_cr_code)}",
        "    - name: cluster-hall",
        f"      value: {_yaml_quote(default_cluster_hall)}",
        "    - name: delta-temp-c",
        '      value: "0.0"',
        "    - name: rci-hi-after",
        f"      value: {_yaml_quote(f'{min_rci_hi_pct:.1f}')}",
        "    - name: dew-point-margin-c",
        '      value: "5.0"',
        "    - name: blast-radius-gpus",
        '      value: "64"',
        "    - name: monthly-cost-delta-usd",
        '      value: "0.0"',
        "  metrics:",
        "    - name: five-dimensional-canary-gate",
        f"      interval: {_yaml_quote(interval)}",
        f"      count: {max(1, int(count))}",
        f"      failureLimit: {max(0, int(failure_limit))}",
        f"      successCondition: {_yaml_quote(f'asInt(result) < {int(max_risk_score)}')}",
        f"      failureCondition: {_yaml_quote(f'asInt(result) >= {int(max_risk_score)}')}",
        "      provider:",
        "        web:",
        "          method: POST",
        f"          url: {_yaml_quote(webhook_url)}",
        "          timeoutSeconds: 10",
        "          headers:",
        "            - key: Content-Type",
        '              value: "application/json"',
        '          body: |',
        '            {',
        '              "cr_code": "{{args.cr-code}}",',
        '              "delta_temp_c": {{args.delta-temp-c}},',
        '              "rci_hi_after": {{args.rci-hi-after}},',
        '              "dew_point_margin_c": {{args.dew-point-margin-c}},',
        '              "blast_radius_gpus": {{args.blast-radius-gpus}},',
        '              "monthly_cost_delta_usd": {{args.monthly-cost-delta-usd}}',
        '            }',
        '          jsonPath: "{$.risk_score}"',
        "    - name: ashrae-rci-hi-compliance",
        f"      interval: {_yaml_quote(interval)}",
        f"      count: {max(1, int(count))}",
        f"      failureLimit: {max(0, int(failure_limit))}",
        f"      successCondition: {_yaml_quote(f'result[0] >= {min_rci_hi_pct:.2f}')}",
        "      provider:",
        "        prometheus:",
        f"          address: {_yaml_quote(prometheus_address)}",
        "          query: |",
        '            avg(aetherflow_ashrae_rci_hi_pct{hall="{{args.cluster-hall}}"})',
        "    - name: cdu-dew-point-margin-c",
        f"      interval: {_yaml_quote(interval)}",
        f"      count: {max(1, int(count))}",
        "      failureLimit: 0",
        f"      successCondition: {_yaml_quote(f'result[0] >= {min_dew_point_margin_c:.2f}')}",
        "      provider:",
        "        prometheus:",
        f"          address: {_yaml_quote(prometheus_address)}",
        "          query: |",
        '            min(aetherflow_cdu_supply_temp_c{hall="{{args.cluster-hall}}"} - aetherflow_cdu_dew_point_magnus_c{hall="{{args.cluster-hall}}"})',
        "    - name: cfd-delta-temp-c",
        f"      interval: {_yaml_quote(interval)}",
        f"      count: {max(1, int(count))}",
        f"      failureLimit: {max(0, int(failure_limit))}",
        f"      successCondition: {_yaml_quote(f'result[0] <= {max_delta_temp_c:.2f}')}",
        "      provider:",
        "        prometheus:",
        f"          address: {_yaml_quote(prometheus_address)}",
        "          query: |",
        '            max(aetherflow_cfd_predicted_delta_temp_c{cr_code="{{args.cr-code}}"})',
    ]
    return "\n".join(lines) + "\n"


def build_otel_genai_span_dict(
    *,
    operation_name: str = "execute_tool",
    tool_name: str = "compute_five_dimensional_risk",
    system: str = "aetherflow-aiops",
    model: str = "gemini-2.5-pro",
    duration_ms: float = 42.0,
    input_tokens: int = 312,
    output_tokens: int = 128,
    status: Literal["OK", "ERROR"] = "OK",
    error_message: str | None = None,
    trace_id: str | None = None,
    span_id: str | None = None,
    parent_span_id: str | None = None,
    risk_assessment: FiveDimensionalRiskAssessment | None = None,
    extra_attributes: dict[str, str | int | float | bool] | None = None,
) -> dict[str, Any]:
    """
    Emite um dicionário estruturado compatível com OpenTelemetry GenAI Semantic Conventions (`gen_ai.*`)
    e com o inspetor de spans OTel do War Room AETHERFLOW.
    """
    resolved_trace_id = trace_id or uuid.uuid4().hex
    resolved_span_id = span_id or uuid.uuid4().hex[:16]
    safe_duration_ms = max(0.0, float(duration_ms))
    end_ns = time.time_ns()
    start_ns = end_ns - int(safe_duration_ms * 1_000_000)

    attributes: dict[str, str | int | float | bool | list[str]] = {
        "gen_ai.operation.name": operation_name,
        "gen_ai.system": system,
        "gen_ai.request.model": model,
        "gen_ai.tool.name": tool_name,
        "gen_ai.tool.call.id": f"call_{resolved_span_id}",
        "gen_ai.usage.input_tokens": max(0, int(input_tokens)),
        "gen_ai.usage.output_tokens": max(0, int(output_tokens)),
        "gen_ai.response.finish_reasons": ["stop"] if status == "OK" else ["error"],
    }

    if risk_assessment is not None:
        attributes.update(
            {
                "aetherflow.cr.code": risk_assessment.cr_code,
                "aetherflow.sre.risk_score": risk_assessment.risk_score,
                "aetherflow.sre.canary_gate_status": risk_assessment.canary_gate_status,
                "aetherflow.sre.argo_phase": risk_assessment.argo_phase,
                "aetherflow.sre.auto_rollback_triggered": risk_assessment.auto_rollback_triggered,
                "aetherflow.thermal.delta_temp_c": risk_assessment.delta_temp_c,
                "aetherflow.thermal.rci_hi_after_pct": risk_assessment.rci_hi_after,
                "aetherflow.thermal.dew_point_margin_c": risk_assessment.dew_point_margin_c,
                "aetherflow.thermal.condensation_risk": risk_assessment.condensation_risk,
                "aetherflow.infra.blast_radius_gpus": risk_assessment.blast_radius_gpus,
                "aetherflow.finops.focus_monthly_cost_delta_usd": risk_assessment.monthly_cost_delta_usd,
            }
        )
        if risk_assessment.dew_point_c is not None:
            attributes["aetherflow.thermal.dew_point_c"] = risk_assessment.dew_point_c

    if extra_attributes:
        attributes.update(extra_attributes)

    span_status: dict[str, str] = {"code": status}
    if error_message:
        span_status["message"] = error_message

    span_dict: dict[str, Any] = {
        "traceId": resolved_trace_id,
        "spanId": resolved_span_id,
        "name": f"gen_ai.{operation_name} {tool_name}",
        "kind": "CLIENT",
        "startTimeUnixNano": start_ns,
        "endTimeUnixNano": end_ns,
        "durationMs": round(safe_duration_ms, 3),
        "status": span_status,
        "attributes": attributes,
        "resource": {
            "attributes": {
                "service.name": "aetherflow-api",
                "service.version": "3.0.0",
                "deployment.environment": "production",
            }
        },
    }
    if parent_span_id is not None:
        span_dict["parentSpanId"] = parent_span_id

    return span_dict
