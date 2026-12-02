from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import Field

from app.schemas.contracts import (
    ActivityEvent,
    CFDPresetId,
    ContractModel,
    IncidentTask,
    IncidentTaskCreate,
    IncidentTaskUpdate,
    LinkedCfdCell,
    OtelGenAiSpan,
    TaskBucket,
    TaskCategory,
    WarRoomAttachment,
    WarRoomMessage,
    WarRoomThread,
)

router = APIRouter(prefix="/api/v1/tasks-warroom", tags=["Incident Tasks, War-Room & Activity"])


class TaskBucketPatchRequest(ContractModel):
    bucket: TaskBucket


class PostWarRoomMessageRequest(ContractModel):
    content: str = Field(min_length=1, max_length=2000)
    sender_id: str = "me"
    sender_name: str = "Commander"


class PostWarRoomMessageResponse(ContractModel):
    user_message: WarRoomMessage
    bot_replies: list[WarRoomMessage]


_TASKS: list[IncidentTask] = [
    IncidentTask(
        id="t-1",
        title="Mitigar Thermal Throttling em Rack B-14 (HBM3e 94°C)",
        description="Clock SM caiu 560 MHz por recirculação na quina em L. Abrir no CFD Twin e aplicar bypass CRAC-04.",
        bucket="OVERDUE",
        category="THERMAL_ALERT",
        severity="P0",
        assignee="Marcus Bell",
        linked_cell=LinkedCfdCell(preset_id="dc-hall-b-live", row=15, col=17, temp_c=84.7),
        due_label="Overdue 18m",
    ),
    IncidentTask(
        id="t-2",
        title="Validar Margem de Ponto de Orvalho na CDU-02 (GB200 Loop)",
        description="Umidade externa subiu para 58%; checar válvula primária FWS e manter T_supply >= T_dew + 2.5°C.",
        bucket="TODAY",
        category="SRE",
        severity="P1",
        assignee="Ana Costa",
        linked_cell=LinkedCfdCell(preset_id="cavity-double-slip", row=3, col=8, temp_c=32.4),
        due_label="Today 18:00",
    ),
    IncidentTask(
        id="t-3",
        title="Revisar CR-4091 no CAB com Simulação CFD Before/After",
        description="Avaliar bloqueio automático do Canary Gate Argo Rollouts antes do rollout de 256 GPUs.",
        bucket="TODAY",
        category="CAPACITY",
        severity="P1",
        assignee="Andriy Matyuh",
        linked_cell=LinkedCfdCell(preset_id="dc-hall-b-live", row=14, col=16, temp_c=88.6),
        due_label="Today 19:30",
    ),
    IncidentTask(
        id="t-4",
        title="Auditar Falsa Difusão no Preset Bluff Square Pillar (TVD Superbee)",
        description="Comparar esteira térmica Upwind vs TVD Superbee para posicionamento de sensores de retorno.",
        bucket="UPCOMING",
        category="THERMAL_ALERT",
        severity="P2",
        assignee="Elena Vance",
        linked_cell=LinkedCfdCell(preset_id="bluff-square-body", row=11, col=16, temp_c=42.0),
        due_label="Tomorrow 10:00",
    ),
    IncidentTask(
        id="t-5",
        title="Reconciliar Relatório FOCUS 1.1 & ISO 21031 SCI do Q4",
        description="Exportar atribuição energética Kepler por namespace Kubernetes e validar economia de $19k.",
        bucket="UPCOMING",
        category="FINOPS",
        severity="P2",
        assignee="Daniel Park",
        due_label="Fri 14:00",
    ),
    IncidentTask(
        id="t-6",
        title="Calibrar Redfish OOB Power Cap em Hall-A (42 kW/rack)",
        description="Política aplicada via PATCH /redfish/v1 com zero perda de SLA.",
        bucket="COMPLETED",
        category="SRE",
        severity="P3",
        assignee="Devon Ray",
        due_label="Done 11:20",
    ),
]

_THREADS: list[WarRoomThread] = [
    WarRoomThread(
        id="th-1",
        title="#inc-402-hall-b-hotspot",
        subtitle="Rack B-14 HBM3e 94°C · Thermal Throttling",
        contact_name="Marcus Bell",
        contact_title="Lead Thermal SRE · On-Call",
        status="on-call",
        sla_impact_label="$20K/hr SLA Risk",
        mttr_label="MTTR 11m",
        unread_count=2,
    ),
    WarRoomThread(
        id="th-2",
        title="@AetherBot Copilot",
        subtitle="AI Thermal & FinOps Autonomous Agent",
        contact_name="AetherBot v3",
        contact_title="OTel GenAI Instrumented Agent",
        status="ai-agent",
        sla_impact_label="99.81% SLA Guard",
        mttr_label="Avg 180ms",
        unread_count=0,
    ),
    WarRoomThread(
        id="th-3",
        title="#cab-thermal-reviews",
        subtitle="CR-4091 / CR-4092 Canary Gate Approvals",
        contact_name="Elena Vance",
        contact_title="Principal Thermal Architect",
        status="online",
        sla_impact_label="4 Pending CRs",
        mttr_label="CAB Window 19h",
        unread_count=1,
    ),
]

_MESSAGES: list[WarRoomMessage] = [
    WarRoomMessage(
        id="m-1",
        thread_id="th-1",
        sender_id="marcus",
        sender_name="Marcus Bell",
        sender_role="OPERATOR",
        content="DCGM Exporter disparou `HW_THERMAL_SLOWDOWN` no Rack B-14 (célula R15,C17). HBM3e bateu 94°C e SM clock caiu para 1420 MHz.",
        timestamp_label="15:42",
    ),
    WarRoomMessage(
        id="m-2",
        thread_id="th-1",
        sender_id="aetherbot",
        sender_name="AetherBot",
        sender_role="AETHERBOT_AI",
        content="Executei projeção FVM Upwind + diagnóstico ASHRAE no Hall-B: `RCI_HI = 93.2%`, `RTI = 114.8% (Net Recirculation)`.",
        attachment=WarRoomAttachment(
            type="CFD_SNAPSHOT",
            label="HallB_Hotspot_Run412.cfd.json",
            meta="Peak 84.7°C · L2=3.1e-7",
            preset_id="dc-hall-b-live",
        ),
        otel_spans=[
            OtelGenAiSpan(
                span_id="sp-1",
                name="gen_ai.invoke_agent aetherbot",
                duration_ms=142,
                status="OK",
                attributes={
                    "gen_ai.operation.name": "invoke_agent",
                    "gen_ai.system": "aetherflow-aiops",
                    "gen_ai.request.model": "gemini-thermal-ops",
                    "gen_ai.usage.input_tokens": 842,
                    "gen_ai.usage.output_tokens": 194,
                },
            ),
            OtelGenAiSpan(
                span_id="sp-2",
                name="gen_ai.execute_tool cfd_fvm_solve",
                duration_ms=38,
                status="OK",
                attributes={
                    "gen_ai.tool.name": "cfd_fvm_solve",
                    "cfd.preset": "dc-hall-b-live",
                    "cfd.rci_hi_pct": 93.2,
                    "cfd.rti_pct": 114.8,
                },
            ),
        ],
        timestamp_label="15:43",
    ),
    WarRoomMessage(
        id="m-4",
        thread_id="th-2",
        sender_id="aetherbot",
        sender_name="AetherBot",
        sender_role="AETHERBOT_AI",
        content="Pronto para comandos operacionais em tempo real! Experimente `/simulate-rack B14 45kW`, `/inspect 6 5`, `/pe-check`, `/finops` ou `/snapshot`.",
        timestamp_label="15:00",
    ),
]

_ACTIVITY: list[ActivityEvent] = [
    ActivityEvent(id="act-1", timestamp_iso="15:50:12", kind="CFD_CONVERGED", title="Hall-B FVM Power-Law converged (L2=3.1e-7, Imbalance 0.008%)", actor="CFD Worker", status="Completed", severity="nominal", delta_usd=0.0, linked_module="cfd-studio"),
    ActivityEvent(id="act-2", timestamp_iso="15:48:04", kind="GPU_THROTTLED", title="DCGM HW_THERMAL_SLOWDOWN on Rack B-14 (HBM3e 94°C, -560MHz)", actor="NVIDIA DCGM", status="In Progress", severity="critical", delta_usd=-412.0, linked_module="analytics"),
    ActivityEvent(id="act-3", timestamp_iso="15:44:29", kind="CDU_DEWPOINT_GUARD", title="CDU-02 PID maintained T_supply=32.0°C (+15.4°C above Dew Point)", actor="Modbus Controller", status="Completed", severity="nominal", delta_usd=0.0, linked_module="cfd-studio"),
    ActivityEvent(id="act-4", timestamp_iso="15:35:10", kind="CR_APPROVED", title="CR-4088 Approved: Spot GPU Failover Policy (FOCUS 1.1 Optimized)", actor="Andriy Matyuh", status="Completed", severity="nominal", delta_usd=5419.0, linked_module="finops"),
]


@router.get("/tasks", response_model=list[IncidentTask])
async def list_tasks(
    bucket: TaskBucket | None = Query(default=None),
    category: TaskCategory | None = Query(default=None),
) -> list[IncidentTask]:
    """Lista tarefas de remediação SRE vinculadas a células do CFD Twin."""
    items = _TASKS
    if bucket is not None:
        items = [t for t in items if t.bucket == bucket]
    if category is not None:
        items = [t for t in items if t.category == category]
    return list(items)


@router.post("/tasks", response_model=IncidentTask, status_code=status.HTTP_201_CREATED)
async def create_task(body: IncidentTaskCreate) -> IncidentTask:
    """Cria nova tarefa operacional no Remediation Board."""
    task = IncidentTask(id=f"t-{uuid4().hex[:8]}", **body.model_dump())
    _TASKS.insert(0, task)
    return task


@router.patch("/tasks/{task_id}", response_model=IncidentTask)
async def update_task(task_id: str, body: IncidentTaskUpdate) -> IncidentTask:
    """Atualiza parcialmente uma tarefa operacional no Remediation Board."""
    patch = body.model_dump(exclude_unset=True)
    patch["updated_at"] = datetime.now(timezone.utc)
    for idx, task in enumerate(_TASKS):
        if task.id == task_id:
            updated = task.model_copy(update=patch)
            _TASKS[idx] = updated
            return updated
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Task '{task_id}' not found",
    )


@router.patch("/tasks/{task_id}/bucket", response_model=IncidentTask)
async def move_task_bucket(task_id: str, body: TaskBucketPatchRequest) -> IncidentTask:
    """Move uma tarefa entre os buckets OVERDUE, TODAY, UPCOMING e COMPLETED."""
    return await update_task(task_id, IncidentTaskUpdate(bucket=body.bucket))


@router.get("/threads", response_model=list[WarRoomThread])
async def list_warroom_threads() -> list[WarRoomThread]:
    """Lista canais da War-Room e sessões do @AetherBot Copilot."""
    return list(_THREADS)


@router.get("/threads/{thread_id}/messages", response_model=list[WarRoomMessage])
async def list_thread_messages(thread_id: str) -> list[WarRoomMessage]:
    """Lista mensagens e spans OpenTelemetry gen_ai.* de um canal da War-Room."""
    if not any(th.id == thread_id for th in _THREADS):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Thread '{thread_id}' not found",
        )
    return [m for m in _MESSAGES if m.thread_id == thread_id]


@router.post(
    "/threads/{thread_id}/messages",
    response_model=PostWarRoomMessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def post_warroom_message(
    thread_id: str,
    body: PostWarRoomMessageRequest,
) -> PostWarRoomMessageResponse:
    """Publica mensagem na War-Room e processa comandos slash do @AetherBot com traces OTel."""
    thread_idx = next((i for i, th in enumerate(_THREADS) if th.id == thread_id), None)
    if thread_idx is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Thread '{thread_id}' not found",
        )

    now_label = datetime.now(timezone.utc).strftime("%H:%M")
    user_msg = WarRoomMessage(
        id=f"m-{uuid4().hex[:8]}",
        thread_id=thread_id,
        sender_id=body.sender_id,
        sender_name=body.sender_name,
        sender_role="OPERATOR",
        content=body.content,
        timestamp_label=now_label,
    )
    _MESSAGES.append(user_msg)

    bot_replies: list[WarRoomMessage] = []
    trimmed = body.content.strip()
    if trimmed.startswith("/"):
        tool_name = "aether_command"
        preset_ref: CFDPresetId = "dc-hall-b-live"
        if trimmed.startswith("/pe-check"):
            tool_name = "cfd_peclet_diagnostics"
            reply_text = (
                "Diagnóstico Péclet no preset `dc-hall-b-live`: **Pe_max = 12.40**. "
                "Regime convectivo-dominante com FVM Power-Law/TVD ativo garantindo critério de Scarborough."
            )
        elif trimmed.startswith("/finops"):
            tool_name = "focus_sci_evaluator"
            reply_text = (
                "FinOps FOCUS 1.1 & ISO 21031 SCI: PUE atual **1.184**, "
                "economia mensal ativa **$14,670** (Auto-Throttle + Dynamic CRAC)."
            )
        elif trimmed.startswith("/inspect"):
            tool_name = "cfd_cell_xray"
            reply_text = "Inspeção X-Ray de célula executada no Gêmeo Digital CFD (`dc-hall-b-live`)."
        elif trimmed.startswith("/simulate-rack"):
            tool_name = "cfd_simulate_rack_load"
            reply_text = (
                "Simulação termodinâmica executada para carga de rack no **Hall-B (L-Wing)**: "
                "campo convergido via SciPy CSR."
            )
        elif trimmed.startswith("/snapshot"):
            tool_name = "cfd_capture_snapshot"
            reply_text = "Snapshot da malha `dc-hall-b-live` salvo para auditoria e Diff Heatmap."
        else:
            reply_text = (
                "Comandos suportados pelo `@AetherBot`: `/simulate-rack`, "
                "`/inspect <row> <col>`, `/pe-check`, `/finops`, `/snapshot`."
            )

        bot_msg = WarRoomMessage(
            id=f"m-{uuid4().hex[:8]}",
            thread_id=thread_id,
            sender_id="aetherbot",
            sender_name="AetherBot",
            sender_role="AETHERBOT_AI",
            content=reply_text,
            attachment=WarRoomAttachment(
                type="CFD_SNAPSHOT",
                label=f"OTel_Trace_{tool_name}.json",
                meta=f"Preset: {preset_ref}",
                preset_id=preset_ref,
            ),
            otel_spans=[
                OtelGenAiSpan(
                    span_id=f"sp-{uuid4().hex[:6]}",
                    name=f"gen_ai.execute_tool {tool_name}",
                    duration_ms=42,
                    status="OK",
                    attributes={
                        "gen_ai.operation.name": "execute_tool",
                        "gen_ai.system": "aetherflow-aiops",
                        "gen_ai.tool.name": tool_name,
                        "cfd.preset_id": preset_ref,
                    },
                )
            ],
            timestamp_label=now_label,
        )
        _MESSAGES.append(bot_msg)
        bot_replies.append(bot_msg)

    _THREADS[thread_idx] = _THREADS[thread_idx].model_copy(update={"unread_count": 0})
    return PostWarRoomMessageResponse(user_message=user_msg, bot_replies=bot_replies)


@router.get("/activity", response_model=list[ActivityEvent])
async def list_activity_ledger() -> list[ActivityEvent]:
    """Retorna o ledger de eventos operacionais e auditoria de ações."""
    return list(_ACTIVITY)


@router.get("/switchboard-summary")
async def get_switchboard_summary() -> dict[str, int | float]:
    return {
        "runs_today": 1285,
        "spend_mtd_usd": 18426.0,
        "tokens_millions": 938.5,
        "cache_hit_pct": 38.6,
        "eval_pass_rate_pct": 88.3,
        "faithfulness_pct": 91.0,
        "tool_accuracy": 0.92,
    }


@router.get("/kanbo-sprint")
async def get_kanbo_sprint() -> dict[str, str | int]:
    return {
        "project": "Mobile app 2.0 / AetherFlow v6",
        "sprint": "Sprint 14",
        "progress_pct": 85,
        "velocity_pts": 228,
        "completed_tasks": 34,
        "total_tasks": 40,
    }


@router.get("/aurora-carbon")
async def get_aurora_carbon() -> dict[str, object]:
    return {
        "workspace": "Aurora Carbon V10",
        "projects": [
            {"name": "Solar rollout", "count": 12},
            {"name": "Fleet electrification", "count": 8},
            {"name": "Supplier audit", "count": 5},
        ],
        "pending_reports": 3,
    }

