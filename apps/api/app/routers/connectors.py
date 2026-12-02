from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, status
from pydantic import Field

from app.schemas.contracts import (
    ConnectorHealthSummary,
    ConnectorStatus,
    ContractModel,
    TelemetryConnector,
    TelemetryConnectorCreate,
    TelemetryConnectorUpdate,
)

router = APIRouter(prefix="/api/v1/connectors", tags=["BMS/Telemetry Connectors & Announcements"])

AnnouncementCategory = Literal["WEATHER_WETBULB", "MAINTENANCE_UPS", "CFD_KERNEL", "FINOPS_POLICY"]


class ConnectorProbeResponse(ContractModel):
    connector_id: str
    name: str
    status: ConnectorStatus
    latency_ms: float = Field(ge=0.0)
    reachable: bool
    checked_at_iso: str


class AnnouncementCreateRequest(ContractModel):
    title: str = Field(min_length=3, max_length=180)
    body: str = Field(min_length=3, max_length=1000)
    category: AnnouncementCategory = "MAINTENANCE_UPS"
    author: str = "Commander"


class AnnouncementItemModel(ContractModel):
    id: str
    title: str
    body: str
    category: AnnouncementCategory
    severity: Literal["info", "warning", "critical"]
    author: str
    timestamp_label: str
    acknowledged: bool


_CONNECTORS: list[TelemetryConnector] = [
    TelemetryConnector(
        id="cn-1",
        name="NVIDIA DCGM Exporter",
        protocol="Prometheus HTTP :9400",
        endpoint="http://dcgm-exporter.gpu.svc:9400/metrics",
        status="CONNECTED",
        latency_ms=11.0,
        enabled=True,
        metrics_per_sec=4280.0,
    ),
    TelemetryConnector(
        id="cn-2",
        name="DMTF Redfish Out-of-Band BMC",
        protocol="HTTPS REST v1 + PATCH",
        endpoint="https://bmc-gateway.dc-east.internal/redfish/v1",
        status="CONNECTED",
        latency_ms=24.0,
        enabled=True,
        metrics_per_sec=940.0,
    ),
    TelemetryConnector(
        id="cn-3",
        name="CDU Liquid Cooling Modbus TCP",
        protocol="Modbus TCP :502",
        endpoint="tcp://cdu-01.hall-b.bms:502",
        status="CONNECTED",
        latency_ms=8.0,
        enabled=True,
        metrics_per_sec=610.0,
    ),
    TelemetryConnector(
        id="cn-4",
        name="CRAC HVAC BACnet/IP BMS",
        protocol="BACnet/IP UDP :47808",
        endpoint="udp://bms-router.dc-east.internal:47808",
        status="CONNECTED",
        latency_ms=16.0,
        enabled=True,
        metrics_per_sec=520.0,
    ),
    TelemetryConnector(
        id="cn-5",
        name="CNCF Kepler eBPF Power Exporter",
        protocol="Prometheus eBPF/RAPL",
        endpoint="http://kepler.monitoring.svc:9102/metrics",
        status="CONNECTED",
        latency_ms=14.0,
        enabled=True,
        metrics_per_sec=3150.0,
    ),
    TelemetryConnector(
        id="cn-6",
        name="Multi-Cloud Billing FOCUS 1.1 Feed",
        protocol="Parquet / S3 Sync",
        endpoint="s3://finops-cur-focus-v11/daily/",
        status="SIMULATED",
        latency_ms=42.0,
        enabled=True,
        metrics_per_sec=85.0,
    ),
]

_ANNOUNCEMENTS: list[AnnouncementItemModel] = [
    AnnouncementItemModel(
        id="an-1",
        title="Alerta Meteorológico Wet-Bulb: Onda de Calor +36°C Externa",
        body="Temperatura de bulbo úmido prevista para 26.8°C às 17:00 UTC. Torres de resfriamento entrarão em modo chiller híbrido; margem de ponto de orvalho CDU monitorada em tempo real.",
        category="WEATHER_WETBULB",
        severity="warning",
        author="Facilities Operations",
        timestamp_label="14 min ago",
        acknowledged=False,
    ),
    AnnouncementItemModel(
        id="an-2",
        title="Janela de Teste de Geradores UPS — Hall-A & Hall-B (Domingo 03:00 UTC)",
        body="Transferência automática de carga N+1 sem interrupção prevista. Jobs críticos de treinamento devem habilitar checkpointing a cada 10 minutos.",
        category="MAINTENANCE_UPS",
        severity="info",
        author="Site Reliability Eng.",
        timestamp_label="2 hours ago",
        acknowledged=False,
    ),
    AnnouncementItemModel(
        id="an-3",
        title="Kernel CFD AETHERFLOW v3.0: TVD Superbee & Grisvard Corner Diagnostics Ativos",
        body="Novo limitador de fluxo TVD e extração automática de intensidade de fluxo térmico r^(-1/3) disponíveis no Módulo 02 CFD Digital Twin Studio.",
        category="CFD_KERNEL",
        severity="info",
        author="Computational Physics Team",
        timestamp_label="Yesterday",
        acknowledged=True,
    ),
]


@router.get("", response_model=list[TelemetryConnector])
async def list_connectors() -> list[TelemetryConnector]:
    """Lista todos os conectores de telemetria e BMS (DCGM, Redfish, Modbus, BACnet, Kepler, FOCUS)."""
    return list(_CONNECTORS)


@router.get("/health", response_model=ConnectorHealthSummary)
async def get_connectors_health_summary() -> ConnectorHealthSummary:
    """Retorna resumo agregado da saúde e vazão dos conectores de ingestão."""
    return ConnectorHealthSummary(
        total=len(_CONNECTORS),
        connected=sum(1 for c in _CONNECTORS if c.status == "CONNECTED"),
        degraded=sum(1 for c in _CONNECTORS if c.status == "DEGRADED"),
        simulated=sum(1 for c in _CONNECTORS if c.status == "SIMULATED"),
        disconnected=sum(1 for c in _CONNECTORS if c.status == "DISCONNECTED"),
        total_metrics_per_sec=sum(c.metrics_per_sec for c in _CONNECTORS if c.enabled),
        connectors=list(_CONNECTORS),
    )


@router.post("", response_model=TelemetryConnector, status_code=status.HTTP_201_CREATED)
async def create_connector(body: TelemetryConnectorCreate) -> TelemetryConnector:
    """Registra um novo conector de telemetria ou BMS no hub."""
    conn = TelemetryConnector(**body.model_dump())
    _CONNECTORS.append(conn)
    return conn


@router.patch("/{connector_id}", response_model=TelemetryConnector)
async def update_connector(
    connector_id: str,
    body: TelemetryConnectorUpdate,
) -> TelemetryConnector:
    """Atualiza parcialmente um conector de telemetria existente."""
    patch = body.model_dump(exclude_unset=True)
    patch["last_heartbeat_at"] = datetime.now(timezone.utc)
    for idx, conn in enumerate(_CONNECTORS):
        if conn.id == connector_id:
            updated = conn.model_copy(update=patch)
            _CONNECTORS[idx] = updated
            return updated
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Connector '{connector_id}' not found",
    )


@router.post("/{connector_id}/toggle", response_model=TelemetryConnector)
async def toggle_connector(connector_id: str) -> TelemetryConnector:
    """Habilita ou desabilita um conector de telemetria e atualiza seu status operacional."""
    for idx, conn in enumerate(_CONNECTORS):
        if conn.id == connector_id:
            next_enabled = not conn.enabled
            next_status: ConnectorStatus = "CONNECTED" if next_enabled else "DEGRADED"
            updated = conn.model_copy(
                update={
                    "enabled": next_enabled,
                    "status": next_status,
                    "last_heartbeat_at": datetime.now(timezone.utc),
                }
            )
            _CONNECTORS[idx] = updated
            return updated
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Connector '{connector_id}' not found",
    )


@router.post("/{connector_id}/probe", response_model=ConnectorProbeResponse)
async def probe_connector(connector_id: str) -> ConnectorProbeResponse:
    """Executa verificação de saúde e latência no conector especificado."""
    for conn in _CONNECTORS:
        if conn.id == connector_id:
            return ConnectorProbeResponse(
                connector_id=conn.id,
                name=conn.name,
                status=conn.status,
                latency_ms=conn.latency_ms,
                reachable=conn.enabled,
                checked_at_iso=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            )
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Connector '{connector_id}' not found",
    )


@router.get("/announcements", response_model=list[AnnouncementItemModel])
async def list_announcements() -> list[AnnouncementItemModel]:
    """Lista comunicados operacionais, alertas wet-bulb e janelas de manutenção."""
    return list(_ANNOUNCEMENTS)


@router.post("/announcements", response_model=AnnouncementItemModel, status_code=status.HTTP_201_CREATED)
async def create_announcement(body: AnnouncementCreateRequest) -> AnnouncementItemModel:
    """Publica um novo comunicado operacional no hub."""
    item = AnnouncementItemModel(
        id=f"an-{uuid4().hex[:8]}",
        title=body.title,
        body=body.body,
        category=body.category,
        severity="warning" if body.category == "WEATHER_WETBULB" else "info",
        author=body.author,
        timestamp_label="Just now",
        acknowledged=False,
    )
    _ANNOUNCEMENTS.insert(0, item)
    return item


@router.post("/announcements/{announcement_id}/acknowledge", response_model=AnnouncementItemModel)
async def acknowledge_announcement(announcement_id: str) -> AnnouncementItemModel:
    """Marca um comunicado operacional como reconhecido pelo operador."""
    for idx, item in enumerate(_ANNOUNCEMENTS):
        if item.id == announcement_id:
            updated = item.model_copy(update={"acknowledged": True})
            _ANNOUNCEMENTS[idx] = updated
            return updated
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Announcement '{announcement_id}' not found",
    )
