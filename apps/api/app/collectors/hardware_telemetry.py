from __future__ import annotations

import math
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Literal, TypedDict

import httpx
from pydantic import BaseModel, Field

from app.finops.focus_sci_engine import classify_dcgm_throttle

# Envelope seguro de Power Cap por socket/GPU conforme política térmica do cluster
POWER_CAP_MIN_WATTS: float = 250.0
POWER_CAP_MAX_WATTS: float = 1000.0
AUDIT_HEADER_ID: str = "X-AetherFlow-Audit-ID"
AUDIT_HEADER_ACTOR: str = "X-AetherFlow-Actor"
AUDIT_HEADER_REASON: str = "X-AetherFlow-Audit-Reason"
AUDIT_HEADER_TIMESTAMP: str = "X-AetherFlow-Audit-Timestamp"


class PowerCapOutOfRangeError(ValueError):
    """Levantada quando o Power Cap solicitado viola o envelope seguro [250W, 1000W]."""


class RedfishClientError(RuntimeError):
    """Erro de transporte, status HTTP ou payload inválido em chamadas Redfish OOB."""


class EnvironmentMetricsReading(BaseModel):
    """Leitura normalizada de /redfish/v1/Chassis/{id}/EnvironmentMetrics."""

    odata_id: str | None = None
    chassis_id: str
    power_watts: float | None = None
    energy_kwh: float | None = None
    temperature_c: float | None = None
    humidity_pct: float | None = None
    dew_point_c: float | None = None
    power_limit_watts: float | None = None
    power_limit_min_watts: float | None = None
    power_limit_max_watts: float | None = None
    fan_speeds_pct: dict[str, float] = Field(default_factory=dict)
    raw: dict[str, Any] = Field(default_factory=dict)


class ProcessorMetricsReading(BaseModel):
    """Leitura normalizada de /redfish/v1/Systems/{sys}/Processors/{proc}/ProcessorMetrics."""

    odata_id: str | None = None
    system_id: str
    processor_id: str
    operating_speed_mhz: float | None = None
    bandwidth_pct: float | None = None
    power_watts: float | None = None
    temperature_c: float | None = None
    hbm_temperature_c: float | None = None
    throttle_reasons: list[str] = Field(default_factory=list)
    throttling_celsius: float | None = None
    raw: dict[str, Any] = Field(default_factory=dict)


class NvidiaNMMetricItem(BaseModel):
    """Entrada individual de TelemetryService MetricReport (NvidiaNMMetrics_0)."""

    metric_id: str
    metric_value_raw: str
    metric_value: float | None = None
    timestamp: str | None = None
    metric_property: str | None = None


class NvidiaNMMetricsReport(BaseModel):
    """Relatório normalizado de /redfish/v1/TelemetryService/MetricReports/NvidiaNMMetrics_0."""

    report_id: str
    name: str | None = None
    timestamp: str | None = None
    metric_report_definition: str | None = None
    metrics: list[NvidiaNMMetricItem] = Field(default_factory=list)
    values_by_id: dict[str, float] = Field(default_factory=dict)
    raw: dict[str, Any] = Field(default_factory=dict)


class PowerCapPatchResult(BaseModel):
    """Resultado auditado de PATCH de Power Cap via Redfish OOB."""

    target_path: str
    applied_watts: float
    audit_id: str
    actor: str
    reason: str
    audit_timestamp: str
    status_code: int
    audit_headers_sent: dict[str, str]
    response_payload: dict[str, Any] = Field(default_factory=dict)


def _extract_reading(node: Any) -> float | None:
    """Extrai campo numérico de objetos Sensor Redfish ({'Reading': ...}) ou escalares."""
    if isinstance(node, (int, float)) and not isinstance(node, bool):
        return float(node)
    if isinstance(node, dict):
        for key in ("Reading", "SetPoint", "ReadingCelsius", "ReadingWatts"):
            val = node.get(key)
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                return float(val)
    return None


def _to_float_or_none(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        val = float(value)
        return val if math.isfinite(val) else None
    if isinstance(value, str):
        try:
            val = float(value.strip())
            return val if math.isfinite(val) else None
        except ValueError:
            return None
    return None


class RedfishOobClient:
    """
    Cliente assíncrono Redfish Out-Of-Band (BMC / NVIDIA Baseboard Management Controller)
    baseado em `httpx.AsyncClient`.

    Suporta leitura de `EnvironmentMetrics`, `ProcessorMetrics`,
    `TelemetryService/MetricReports/NvidiaNMMetrics_0` e `PATCH` seguro de Power Cap
    com validação estrita do envelope `[250W, 1000W]` e headers obrigatórios de auditoria.
    """

    def __init__(
        self,
        base_url: str,
        *,
        username: str | None = None,
        password: str | None = None,
        auth_token: str | None = None,
        verify_tls: bool = True,
        timeout_s: float = 10.0,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._owns_client = client is None

        headers: dict[str, str] = {
            "Accept": "application/json",
            "OData-Version": "4.0",
        }
        if auth_token:
            headers["X-Auth-Token"] = auth_token

        auth = httpx.BasicAuth(username, password) if (username is not None and password is not None) else None

        if client is not None:
            self._client = client
        else:
            self._client = httpx.AsyncClient(
                base_url=self.base_url,
                auth=auth,
                headers=headers,
                verify=verify_tls,
                timeout=timeout_s,
            )

    async def __aenter__(self) -> RedfishOobClient:
        return self

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        if self._owns_client:
            await self._client.aclose()

    @staticmethod
    def validate_power_cap_watts(power_cap_watts: float) -> float:
        """Valida que o Power Cap está no envelope operacional seguro [250W, 1000W]."""
        if isinstance(power_cap_watts, bool) or not isinstance(power_cap_watts, (int, float)):
            raise PowerCapOutOfRangeError(f"Power Cap inválido: {power_cap_watts!r}")
        watts = float(power_cap_watts)
        if not math.isfinite(watts):
            raise PowerCapOutOfRangeError(f"Power Cap não finito: {power_cap_watts!r}")
        if watts < POWER_CAP_MIN_WATTS or watts > POWER_CAP_MAX_WATTS:
            raise PowerCapOutOfRangeError(
                f"Power Cap {watts:.2f}W fora do envelope seguro "
                f"[{POWER_CAP_MIN_WATTS:.0f}W, {POWER_CAP_MAX_WATTS:.0f}W]."
            )
        return round(watts, 2)

    async def _request_json(
        self,
        method: str,
        path: str,
        *,
        json_body: dict[str, Any] | None = None,
        extra_headers: dict[str, str] | None = None,
    ) -> tuple[int, dict[str, Any]]:
        url = path if path.startswith("http") else f"{self.base_url}/{path.lstrip('/')}"
        try:
            response = await self._client.request(
                method=method,
                url=url,
                json=json_body,
                headers=extra_headers,
            )
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            raise RedfishClientError(
                f"Redfish {method} {url} falhou com HTTP {exc.response.status_code}: {exc.response.text}"
            ) from exc
        except httpx.HTTPError as exc:
            raise RedfishClientError(f"Erro de comunicação Redfish em {method} {url}: {exc}") from exc

        if not response.content:
            return response.status_code, {}
        try:
            payload = response.json()
        except ValueError as exc:
            raise RedfishClientError(f"Resposta Redfish não é JSON válido em {url}") from exc
        if not isinstance(payload, dict):
            raise RedfishClientError(f"Payload Redfish inesperado em {url}: esperado objeto JSON")
        return response.status_code, payload

    async def get_environment_metrics(self, chassis_id: str = "Chassis_0") -> EnvironmentMetricsReading:
        """Consulta `/redfish/v1/Chassis/{chassis_id}/EnvironmentMetrics`."""
        path = f"/redfish/v1/Chassis/{chassis_id}/EnvironmentMetrics"
        _, data = await self._request_json("GET", path)

        power_limit = data.get("PowerLimitWatts") if isinstance(data.get("PowerLimitWatts"), dict) else {}
        fans_raw = data.get("FanSpeedsPercent")
        fans: dict[str, float] = {}
        if isinstance(fans_raw, list):
            for idx, entry in enumerate(fans_raw):
                if isinstance(entry, dict):
                    label = str(entry.get("DeviceName") or entry.get("DataSourceUri") or f"fan_{idx}")
                    reading = _extract_reading(entry)
                    if reading is not None:
                        fans[label] = reading

        return EnvironmentMetricsReading(
            odata_id=data.get("@odata.id"),
            chassis_id=chassis_id,
            power_watts=_extract_reading(data.get("PowerWatts")),
            energy_kwh=_extract_reading(data.get("EnergykWh")),
            temperature_c=_extract_reading(data.get("TemperatureCelsius")),
            humidity_pct=_extract_reading(data.get("HumidityPercent")),
            dew_point_c=_extract_reading(data.get("DewPointCelsius")),
            power_limit_watts=_to_float_or_none(power_limit.get("SetPoint")),
            power_limit_min_watts=_to_float_or_none(power_limit.get("AllowableMin")),
            power_limit_max_watts=_to_float_or_none(power_limit.get("AllowableMax")),
            fan_speeds_pct=fans,
            raw=data,
        )

    async def get_processor_metrics(
        self,
        system_id: str = "System_0",
        processor_id: str = "GPU_0",
    ) -> ProcessorMetricsReading:
        """Consulta `/redfish/v1/Systems/{system_id}/Processors/{processor_id}/ProcessorMetrics`."""
        path = f"/redfish/v1/Systems/{system_id}/Processors/{processor_id}/ProcessorMetrics"
        _, data = await self._request_json("GET", path)

        oem_nvidia = (data.get("Oem") or {}).get("Nvidia", {}) if isinstance(data.get("Oem"), dict) else {}
        throttle_reasons = data.get("ThrottleReasons")
        if not isinstance(throttle_reasons, list):
            throttle_reasons = []

        power_watts = _to_float_or_none(data.get("ConsumedPowerWatt"))
        if power_watts is None:
            power_watts = _extract_reading(data.get("PowerWatts"))

        temp_c = _to_float_or_none(data.get("TemperatureCelsius"))
        if temp_c is None:
            temp_c = _extract_reading(data.get("TemperatureCelsius"))

        hbm_temp_c = _to_float_or_none(
            oem_nvidia.get("HBMTemperatureCelsius")
            or (data.get("MemoryMetrics") or {}).get("TemperatureCelsius")
        )

        return ProcessorMetricsReading(
            odata_id=data.get("@odata.id"),
            system_id=system_id,
            processor_id=processor_id,
            operating_speed_mhz=_to_float_or_none(data.get("OperatingSpeedMHz")),
            bandwidth_pct=_to_float_or_none(data.get("BandwidthPercent")),
            power_watts=power_watts,
            temperature_c=temp_c,
            hbm_temperature_c=hbm_temp_c,
            throttle_reasons=[str(r) for r in throttle_reasons],
            throttling_celsius=_to_float_or_none(data.get("ThrottlingCelsius")),
            raw=data,
        )

    async def get_nvidia_nm_metrics(self, report_id: str = "NvidiaNMMetrics_0") -> NvidiaNMMetricsReport:
        """Consulta `/redfish/v1/TelemetryService/MetricReports/{report_id}`."""
        path = f"/redfish/v1/TelemetryService/MetricReports/{report_id}"
        _, data = await self._request_json("GET", path)

        items: list[NvidiaNMMetricItem] = []
        values_by_id: dict[str, float] = {}
        raw_values = data.get("MetricValues")
        if isinstance(raw_values, list):
            for entry in raw_values:
                if not isinstance(entry, dict):
                    continue
                metric_id = str(entry.get("MetricId") or "")
                raw_val = str(entry.get("MetricValue") if entry.get("MetricValue") is not None else "")
                num_val = _to_float_or_none(raw_val)
                item = NvidiaNMMetricItem(
                    metric_id=metric_id,
                    metric_value_raw=raw_val,
                    metric_value=num_val,
                    timestamp=entry.get("Timestamp"),
                    metric_property=entry.get("MetricProperty"),
                )
                items.append(item)
                if metric_id and num_val is not None:
                    values_by_id[metric_id] = num_val

        report_def = data.get("MetricReportDefinition")
        report_def_id = report_def.get("@odata.id") if isinstance(report_def, dict) else None

        return NvidiaNMMetricsReport(
            report_id=str(data.get("Id") or report_id),
            name=data.get("Name"),
            timestamp=data.get("Timestamp"),
            metric_report_definition=report_def_id,
            metrics=items,
            values_by_id=values_by_id,
            raw=data,
        )

    async def patch_power_cap(
        self,
        power_cap_watts: float,
        *,
        actor: str,
        reason: str,
        audit_id: str | None = None,
        chassis_id: str = "Chassis_0",
        resource_path: str | None = None,
        etag: str | None = None,
    ) -> PowerCapPatchResult:
        """
        Executa `PATCH` seguro de Power Cap validando o envelope `[250W, 1000W]`
        e anexando obrigatoriamente os headers de auditoria na requisição Redfish.
        """
        validated_watts = self.validate_power_cap_watts(power_cap_watts)
        actor_clean = actor.strip()
        reason_clean = reason.strip()
        if not actor_clean:
            raise ValueError("Campo 'actor' é obrigatório para auditoria de PATCH de Power Cap.")
        if not reason_clean:
            raise ValueError("Campo 'reason' é obrigatório para auditoria de PATCH de Power Cap.")

        resolved_audit_id = (audit_id or f"af-audit-{uuid.uuid4().hex}").strip()
        audit_timestamp = datetime.now(timezone.utc).isoformat()
        target_path = resource_path or f"/redfish/v1/Chassis/{chassis_id}/EnvironmentMetrics"

        audit_headers: dict[str, str] = {
            "Content-Type": "application/json",
            AUDIT_HEADER_ID: resolved_audit_id,
            AUDIT_HEADER_ACTOR: actor_clean,
            AUDIT_HEADER_REASON: reason_clean,
            AUDIT_HEADER_TIMESTAMP: audit_timestamp,
        }
        if etag:
            audit_headers["If-Match"] = etag

        payload = {
            "PowerLimitWatts": {
                "SetPoint": validated_watts,
            }
        }
        status_code, response_payload = await self._request_json(
            "PATCH",
            target_path,
            json_body=payload,
            extra_headers=audit_headers,
        )

        return PowerCapPatchResult(
            target_path=target_path,
            applied_watts=validated_watts,
            audit_id=resolved_audit_id,
            actor=actor_clean,
            reason=reason_clean,
            audit_timestamp=audit_timestamp,
            status_code=status_code,
            audit_headers_sent=audit_headers,
            response_payload=response_payload,
        )


# ---------------------------------------------------------------------------
# Mapas de Protocolos Industriais (Modbus TCP para CDU GB200 NVL72 / BACnet CRAC)
# ---------------------------------------------------------------------------


class ModbusRegisterSpec(TypedDict):
    address: int
    offset: int
    register_type: Literal["input_register", "holding_register", "coil", "discrete_input"]
    function_code: int
    data_type: Literal["UINT16", "INT16", "UINT32", "FLOAT32", "BOOL", "BITMASK16"]
    word_count: int
    scale: float
    unit: str
    writable: bool
    nominal_min: float | None
    nominal_max: float | None
    description: str


MODBUS_CDU_REGISTER_MAP: dict[str, ModbusRegisterSpec] = {
    # Circuito Secundário TCS (Technology Cooling System — loop direto nas Cold Plates GB200 NVL72)
    "tcs_supply_temp_c": {
        "address": 30001,
        "offset": 0,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "INT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "degC",
        "writable": False,
        "nominal_min": 20.0,
        "nominal_max": 45.0,
        "description": "Temperatura de suprimento do fluido PG25/água tratada para o manifold do rack NVL72.",
    },
    "tcs_return_temp_c": {
        "address": 30002,
        "offset": 1,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "INT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "degC",
        "writable": False,
        "nominal_min": 25.0,
        "nominal_max": 58.0,
        "description": "Temperatura de retorno do circuito secundário TCS vinda das cold plates Grace/Blackwell.",
    },
    "tcs_delta_t_c": {
        "address": 30003,
        "offset": 2,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "INT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "degC",
        "writable": False,
        "nominal_min": 3.0,
        "nominal_max": 18.0,
        "description": "Diferencial térmico (Return - Supply) no circuito secundário TCS.",
    },
    "fws_supply_temp_c": {
        "address": 30004,
        "offset": 3,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "INT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "degC",
        "writable": False,
        "nominal_min": 12.0,
        "nominal_max": 35.0,
        "description": "Temperatura de suprimento da água gelada/torre primária (Facility Water System).",
    },
    "fws_return_temp_c": {
        "address": 30005,
        "offset": 4,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "INT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "degC",
        "writable": False,
        "nominal_min": 18.0,
        "nominal_max": 45.0,
        "description": "Temperatura de retorno do circuito primário FWS após trocador de placas.",
    },
    # Vazão e Pressão Diferencial (crítico para ~120-140 kW por rack NVL72)
    "tcs_flow_rate_lpm": {
        "address": 30011,
        "offset": 10,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "L/min",
        "writable": False,
        "nominal_min": 90.0,
        "nominal_max": 240.0,
        "description": "Vazão volumétrica total do circuito secundário TCS.",
    },
    "fws_flow_rate_lpm": {
        "address": 30012,
        "offset": 11,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "L/min",
        "writable": False,
        "nominal_min": 100.0,
        "nominal_max": 300.0,
        "description": "Vazão volumétrica no lado primário FWS.",
    },
    "tcs_supply_pressure_kpa": {
        "address": 30013,
        "offset": 12,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "kPa",
        "writable": False,
        "nominal_min": 120.0,
        "nominal_max": 350.0,
        "description": "Pressão estática de suprimento no barramento TCS.",
    },
    "tcs_return_pressure_kpa": {
        "address": 30014,
        "offset": 13,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "kPa",
        "writable": False,
        "nominal_min": 50.0,
        "nominal_max": 220.0,
        "description": "Pressão estática de retorno no barramento TCS.",
    },
    "tcs_differential_pressure_kpa": {
        "address": 30015,
        "offset": 14,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "INT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "kPa",
        "writable": False,
        "nominal_min": 60.0,
        "nominal_max": 180.0,
        "description": "Pressão diferencial (dP) entre suprimento e retorno TCS.",
    },
    "filter_dp_kpa": {
        "address": 30016,
        "offset": 15,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "kPa",
        "writable": False,
        "nominal_min": 0.0,
        "nominal_max": 45.0,
        "description": "Queda de pressão através dos filtros de 25 microns da CDU.",
    },
    # Capacidade térmica, ponto de orvalho e qualidade do fluido
    "cooling_duty_kw": {
        "address": 30021,
        "offset": 20,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "UINT32",
        "word_count": 2,
        "scale": 0.1,
        "unit": "kW",
        "writable": False,
        "nominal_min": 0.0,
        "nominal_max": 1600.0,
        "description": "Carga térmica instantânea rejeitada pela CDU (big-endian 32-bit).",
    },
    "rack_ambient_dew_point_c": {
        "address": 30023,
        "offset": 22,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "INT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "degC",
        "writable": False,
        "nominal_min": 5.0,
        "nominal_max": 24.0,
        "description": "Ponto de orvalho medido na zona do manifold para prevenção de condensação.",
    },
    "dew_point_margin_c": {
        "address": 30024,
        "offset": 23,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "INT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "degC",
        "writable": False,
        "nominal_min": 2.5,
        "nominal_max": 25.0,
        "description": "Margem de segurança (TCS Supply Temp - Ambient Dew Point).",
    },
    "coolant_ph": {
        "address": 30025,
        "offset": 24,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.01,
        "unit": "pH",
        "writable": False,
        "nominal_min": 7.5,
        "nominal_max": 9.0,
        "description": "pH do fluido refrigerante PG25 para integridade galvânica cobre/alumínio.",
    },
    "coolant_conductivity_us_cm": {
        "address": 30026,
        "offset": 25,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "uS/cm",
        "writable": False,
        "nominal_min": 0.0,
        "nominal_max": 1200.0,
        "description": "Condutividade elétrica do fluido no circuito secundário.",
    },
    "reservoir_level_pct": {
        "address": 30027,
        "offset": 26,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "%",
        "writable": False,
        "nominal_min": 45.0,
        "nominal_max": 95.0,
        "description": "Nível do tanque de expansão/reservatório da CDU.",
    },
    "cdu_fault_bitmask": {
        "address": 30031,
        "offset": 30,
        "register_type": "input_register",
        "function_code": 4,
        "data_type": "BITMASK16",
        "word_count": 1,
        "scale": 1.0,
        "unit": "bitmask",
        "writable": False,
        "nominal_min": 0.0,
        "nominal_max": 0.0,
        "description": "Bitmask de falhas CDU (b0:Leak, b1:LowFlow, b2:HighDP, b3:Pump1Fault, b4:Pump2Fault, b5:DewPointRisk).",
    },
    # Entradas discretas / Alarmes críticos
    "leak_detection_alarm": {
        "address": 10001,
        "offset": 0,
        "register_type": "discrete_input",
        "function_code": 2,
        "data_type": "BOOL",
        "word_count": 1,
        "scale": 1.0,
        "unit": "bool",
        "writable": False,
        "nominal_min": 0.0,
        "nominal_max": 0.0,
        "description": "Sensor de vazamento na bacia da CDU e manifolds do rack GB200 NVL72.",
    },
    # Holding Registers (Leitura/Escrita de atuação e setpoints)
    "pump_1_speed_pct": {
        "address": 40001,
        "offset": 0,
        "register_type": "holding_register",
        "function_code": 3,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "%",
        "writable": False,
        "nominal_min": 20.0,
        "nominal_max": 100.0,
        "description": "Rotação atual da bomba redundante N+1 #1.",
    },
    "pump_2_speed_pct": {
        "address": 40002,
        "offset": 1,
        "register_type": "holding_register",
        "function_code": 3,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "%",
        "writable": False,
        "nominal_min": 20.0,
        "nominal_max": 100.0,
        "description": "Rotação atual da bomba redundante N+1 #2.",
    },
    "pump_total_power_w": {
        "address": 40003,
        "offset": 2,
        "register_type": "holding_register",
        "function_code": 3,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 1.0,
        "unit": "W",
        "writable": False,
        "nominal_min": 100.0,
        "nominal_max": 12000.0,
        "description": "Potência elétrica total consumida pelas bombas da CDU (contribui para pPUE).",
    },
    "fws_control_valve_pct": {
        "address": 40004,
        "offset": 3,
        "register_type": "holding_register",
        "function_code": 3,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "%",
        "writable": False,
        "nominal_min": 0.0,
        "nominal_max": 100.0,
        "description": "Abertura da válvula modulante FWS no trocador de calor.",
    },
    "tcs_supply_temp_setpoint_c": {
        "address": 40011,
        "offset": 10,
        "register_type": "holding_register",
        "function_code": 6,
        "data_type": "INT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "degC",
        "writable": True,
        "nominal_min": 22.0,
        "nominal_max": 42.0,
        "description": "Setpoint de temperatura de suprimento TCS (controlado respeitando margem de ponto de orvalho).",
    },
    "tcs_dp_setpoint_kpa": {
        "address": 40012,
        "offset": 11,
        "register_type": "holding_register",
        "function_code": 6,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 0.1,
        "unit": "kPa",
        "writable": True,
        "nominal_min": 70.0,
        "nominal_max": 160.0,
        "description": "Setpoint de pressão diferencial alvo para malha PID das bombas TCS.",
    },
    "cdu_operating_mode": {
        "address": 40021,
        "offset": 20,
        "register_type": "holding_register",
        "function_code": 6,
        "data_type": "UINT16",
        "word_count": 1,
        "scale": 1.0,
        "unit": "enum",
        "writable": True,
        "nominal_min": 0.0,
        "nominal_max": 4.0,
        "description": "Modo de operação: 0=OFF, 1=AUTO_DP, 2=AUTO_FLOW, 3=MANUAL, 4=FAILSAFE_MAX.",
    },
}


def decode_modbus_register_value(signal_name: str, words: list[int]) -> float | int | bool:
    """Decodifica palavras brutas (16-bit) usando o esquema de `MODBUS_CDU_REGISTER_MAP`."""
    if signal_name not in MODBUS_CDU_REGISTER_MAP:
        raise KeyError(f"Sinal Modbus desconhecido: {signal_name!r}")
    spec = MODBUS_CDU_REGISTER_MAP[signal_name]
    expected_words = spec["word_count"]
    if len(words) < expected_words:
        raise ValueError(
            f"Sinal {signal_name!r} requer {expected_words} word(s), recebido(s) {len(words)}."
        )

    dtype = spec["data_type"]
    raw_u16 = words[0] & 0xFFFF
    if dtype == "BOOL":
        return bool(raw_u16)
    if dtype == "BITMASK16":
        return raw_u16
    if dtype == "UINT16":
        return round(raw_u16 * spec["scale"], 4)
    if dtype == "INT16":
        signed = raw_u16 - 0x10000 if raw_u16 & 0x8000 else raw_u16
        return round(signed * spec["scale"], 4)
    if dtype == "UINT32":
        raw_u32 = ((words[0] & 0xFFFF) << 16) | (words[1] & 0xFFFF)
        return round(raw_u32 * spec["scale"], 4)
    raise ValueError(f"Tipo de dado Modbus não suportado: {dtype}")


class BacnetObjectSpec(TypedDict):
    object_type: Literal[
        "analogInput",
        "analogOutput",
        "analogValue",
        "binaryInput",
        "binaryOutput",
        "multiStateValue",
    ]
    instance: int
    property: str
    unit: str
    writable: bool
    nominal_min: float | None
    nominal_max: float | None
    description: str


BACNET_CRAC_OBJECT_MAP: dict[str, BacnetObjectSpec] = {
    "supply_air_temp_c": {
        "object_type": "analogInput",
        "instance": 1,
        "property": "presentValue",
        "unit": "degC",
        "writable": False,
        "nominal_min": 18.0,
        "nominal_max": 27.0,
        "description": "Temperatura do ar insuflado no plenum / corredor frio (ASHRAE TC 9.9 A1).",
    },
    "return_air_temp_c": {
        "object_type": "analogInput",
        "instance": 2,
        "property": "presentValue",
        "unit": "degC",
        "writable": False,
        "nominal_min": 24.0,
        "nominal_max": 42.0,
        "description": "Temperatura do ar de retorno proveniente do corredor quente.",
    },
    "supply_air_rh_pct": {
        "object_type": "analogInput",
        "instance": 3,
        "property": "presentValue",
        "unit": "%RH",
        "writable": False,
        "nominal_min": 25.0,
        "nominal_max": 60.0,
        "description": "Umidade relativa do ar de suprimento.",
    },
    "return_air_rh_pct": {
        "object_type": "analogInput",
        "instance": 4,
        "property": "presentValue",
        "unit": "%RH",
        "writable": False,
        "nominal_min": 20.0,
        "nominal_max": 60.0,
        "description": "Umidade relativa do ar de retorno.",
    },
    "supply_dew_point_c": {
        "object_type": "analogInput",
        "instance": 5,
        "property": "presentValue",
        "unit": "degC",
        "writable": False,
        "nominal_min": 5.5,
        "nominal_max": 17.0,
        "description": "Ponto de orvalho calculado no insuflamento da CRAC.",
    },
    "underfloor_static_pressure_pa": {
        "object_type": "analogInput",
        "instance": 6,
        "property": "presentValue",
        "unit": "Pa",
        "writable": False,
        "nominal_min": 12.0,
        "nominal_max": 50.0,
        "description": "Pressão estática diferencial sob o piso elevado / duto de insuflamento.",
    },
    "airflow_cfm": {
        "object_type": "analogInput",
        "instance": 7,
        "property": "presentValue",
        "unit": "CFM",
        "writable": False,
        "nominal_min": 4000.0,
        "nominal_max": 32000.0,
        "description": "Vazão de ar movimentada pelos ventiladores EC da CRAC.",
    },
    "chilled_water_supply_temp_c": {
        "object_type": "analogInput",
        "instance": 8,
        "property": "presentValue",
        "unit": "degC",
        "writable": False,
        "nominal_min": 7.0,
        "nominal_max": 18.0,
        "description": "Temperatura da água gelada na entrada da serpentina da CRAC.",
    },
    "chilled_water_return_temp_c": {
        "object_type": "analogInput",
        "instance": 9,
        "property": "presentValue",
        "unit": "degC",
        "writable": False,
        "nominal_min": 12.0,
        "nominal_max": 26.0,
        "description": "Temperatura da água gelada na saída da serpentina.",
    },
    "cooling_power_kw": {
        "object_type": "analogInput",
        "instance": 10,
        "property": "presentValue",
        "unit": "kW",
        "writable": False,
        "nominal_min": 0.0,
        "nominal_max": 350.0,
        "description": "Potência elétrica total (ventiladores EC + controles) da unidade CRAC.",
    },
    "chilled_water_valve_pct": {
        "object_type": "analogOutput",
        "instance": 1,
        "property": "presentValue",
        "unit": "%",
        "writable": True,
        "nominal_min": 0.0,
        "nominal_max": 100.0,
        "description": "Comando modulante da válvula de água gelada (0-100%).",
    },
    "ec_fan_speed_pct": {
        "object_type": "analogOutput",
        "instance": 2,
        "property": "presentValue",
        "unit": "%",
        "writable": True,
        "nominal_min": 25.0,
        "nominal_max": 100.0,
        "description": "Comando de velocidade dos ventiladores EC (VFD/PWM).",
    },
    "supply_temp_setpoint_c": {
        "object_type": "analogValue",
        "instance": 1,
        "property": "presentValue",
        "unit": "degC",
        "writable": True,
        "nominal_min": 18.0,
        "nominal_max": 27.0,
        "description": "Setpoint de temperatura de insuflamento no BMS.",
    },
    "return_humidity_setpoint_pct": {
        "object_type": "analogValue",
        "instance": 2,
        "property": "presentValue",
        "unit": "%RH",
        "writable": True,
        "nominal_min": 35.0,
        "nominal_max": 55.0,
        "description": "Setpoint de umidade relativa de retorno no BMS.",
    },
    "static_pressure_setpoint_pa": {
        "object_type": "analogValue",
        "instance": 3,
        "property": "presentValue",
        "unit": "Pa",
        "writable": True,
        "nominal_min": 15.0,
        "nominal_max": 40.0,
        "description": "Setpoint de pressão estática para controle PID dos ventiladores EC.",
    },
    "unit_run_status": {
        "object_type": "binaryInput",
        "instance": 1,
        "property": "presentValue",
        "unit": "bool",
        "writable": False,
        "nominal_min": 1.0,
        "nominal_max": 1.0,
        "description": "Estado operacional da CRAC (1=Running, 0=Standby/Off).",
    },
    "filter_clog_alarm": {
        "object_type": "binaryInput",
        "instance": 2,
        "property": "presentValue",
        "unit": "bool",
        "writable": False,
        "nominal_min": 0.0,
        "nominal_max": 0.0,
        "description": "Alarme de saturação do filtro de ar (pressostato diferencial).",
    },
    "condensate_leak_alarm": {
        "object_type": "binaryInput",
        "instance": 3,
        "property": "presentValue",
        "unit": "bool",
        "writable": False,
        "nominal_min": 0.0,
        "nominal_max": 0.0,
        "description": "Alarme de bandeja de condensado / detecção de água sob a CRAC.",
    },
    "unit_operating_mode": {
        "object_type": "multiStateValue",
        "instance": 1,
        "property": "presentValue",
        "unit": "enum",
        "writable": True,
        "nominal_min": 1.0,
        "nominal_max": 4.0,
        "description": "Modo BACnet: 1=COOLING_AUTO, 2=ECONOMIZER, 3=BOOST_COOLING, 4=MAINTENANCE.",
    },
}


# ---------------------------------------------------------------------------
# Parser de Métricas Prometheus do NVIDIA DCGM Exporter
# ---------------------------------------------------------------------------

_PROM_LINE_RE = re.compile(
    r"^(?P<name>[a-zA-Z_:][a-zA-Z0-9_:]*)"
    r"(?:\{(?P<labels>[^}]*)\})?"
    r"\s+(?P<value>[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[+-]?Inf|NaN)"
    r"(?:\s+(?P<timestamp>\d+))?$"
)
_PROM_LABEL_RE = re.compile(r'([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*"((?:[^"\\]|\\.)*)"')


class PrometheusMetricSample(BaseModel):
    """Amostra individual no formato de exposição Prometheus text/plain."""

    name: str
    labels: dict[str, str] = Field(default_factory=dict)
    value: float
    timestamp_ms: int | None = None


class DcgmGpuTelemetry(BaseModel):
    """Snapshot consolidado por GPU extraído do NVIDIA DCGM Exporter."""

    gpu_index: str
    uuid: str | None = None
    device: str | None = None
    model_name: str | None = None
    hostname: str | None = None
    namespace: str | None = None
    pod: str | None = None
    container: str | None = None
    core_temp_c: float | None = None
    hbm_temp_c: float | None = None
    power_usage_w: float | None = None
    total_energy_mj: float | None = None
    sm_clock_mhz: float | None = None
    mem_clock_mhz: float | None = None
    gpu_util_pct: float | None = None
    mem_copy_util_pct: float | None = None
    fb_used_mib: float | None = None
    fb_free_mib: float | None = None
    throttle_reasons_bitmask: int = 0
    xid_error_code: int | None = None
    pcie_replay_errors: int | None = None
    throttle_classification: str = "NOMINAL"
    estimated_tflops_loss_pct: float = 0.0
    raw_metrics: dict[str, float] = Field(default_factory=dict)


def _unescape_prom_label(raw: str) -> str:
    return raw.replace(r'\"', '"').replace(r"\n", "\n").replace(r"\\", "\\")


def _parse_prom_float(token: str) -> float:
    lowered = token.lower()
    if lowered == "nan":
        return math.nan
    if lowered in ("+inf", "inf"):
        return math.inf
    if lowered == "-inf":
        return -math.inf
    return float(token)


def parse_dcgm_prometheus_metrics(payload: str) -> list[PrometheusMetricSample]:
    """
    Faz o parsing do formato de texto Prometheus (v0.0.4) emitido pelo NVIDIA DCGM Exporter.
    Ignora comentários (`# HELP`, `# TYPE`) e linhas em branco.
    """
    samples: list[PrometheusMetricSample] = []
    for raw_line in payload.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        match = _PROM_LINE_RE.match(line)
        if not match:
            continue

        name = match.group("name")
        labels_raw = match.group("labels")
        labels: dict[str, str] = {}
        if labels_raw:
            for key, val in _PROM_LABEL_RE.findall(labels_raw):
                labels[key] = _unescape_prom_label(val)

        value = _parse_prom_float(match.group("value"))
        ts_raw = match.group("timestamp")
        timestamp_ms = int(ts_raw) if ts_raw is not None else None
        samples.append(
            PrometheusMetricSample(
                name=name,
                labels=labels,
                value=value,
                timestamp_ms=timestamp_ms,
            )
        )
    return samples


_DCGM_FIELD_MAPPING: dict[str, str] = {
    "DCGM_FI_DEV_GPU_TEMP": "core_temp_c",
    "DCGM_FI_DEV_MEMORY_TEMP": "hbm_temp_c",
    "DCGM_FI_DEV_POWER_USAGE": "power_usage_w",
    "DCGM_FI_DEV_TOTAL_ENERGY_CONSUMPTION": "total_energy_mj",
    "DCGM_FI_DEV_SM_CLOCK": "sm_clock_mhz",
    "DCGM_FI_DEV_MEM_CLOCK": "mem_clock_mhz",
    "DCGM_FI_DEV_GPU_UTIL": "gpu_util_pct",
    "DCGM_FI_DEV_MEM_COPY_UTIL": "mem_copy_util_pct",
    "DCGM_FI_DEV_FB_USED": "fb_used_mib",
    "DCGM_FI_DEV_FB_FREE": "fb_free_mib",
}


def parse_dcgm_gpu_snapshots(
    payload: str,
    *,
    nominal_boost_mhz: float = 1980.0,
) -> list[DcgmGpuTelemetry]:
    """
    Agrega amostras Prometheus do NVIDIA DCGM Exporter em snapshots estruturados por GPU,
    incluindo classificação de thermal/power throttle compatível com `focus_sci_engine`.
    """
    samples = parse_dcgm_prometheus_metrics(payload)
    buckets: dict[tuple[str, str, str], dict[str, Any]] = {}

    for sample in samples:
        if not sample.name.startswith("DCGM_"):
            continue
        labels = sample.labels
        gpu_idx = labels.get("gpu", "unknown")
        gpu_uuid = labels.get("UUID") or labels.get("uuid") or ""
        hostname = labels.get("Hostname") or labels.get("hostname") or ""
        key = (hostname, gpu_uuid, gpu_idx)

        entry = buckets.get(key)
        if entry is None:
            entry = {
                "gpu_index": gpu_idx,
                "uuid": gpu_uuid or None,
                "device": labels.get("device"),
                "model_name": labels.get("modelName"),
                "hostname": hostname or None,
                "namespace": labels.get("exported_namespace") or labels.get("namespace"),
                "pod": labels.get("exported_pod") or labels.get("pod"),
                "container": labels.get("exported_container") or labels.get("container"),
                "raw_metrics": {},
            }
            buckets[key] = entry

        if math.isfinite(sample.value):
            entry["raw_metrics"][sample.name] = sample.value

            mapped_attr = _DCGM_FIELD_MAPPING.get(sample.name)
            if mapped_attr is not None:
                entry[mapped_attr] = sample.value
            elif sample.name in ("DCGM_FI_DEV_CLOCK_THROTTLE_REASONS", "DCGM_FI_DEV_CLOCKS_EVENT_REASONS"):
                entry["throttle_reasons_bitmask"] = int(sample.value)
            elif sample.name == "DCGM_FI_DEV_XID_ERRORS":
                entry["xid_error_code"] = int(sample.value)
            elif sample.name == "DCGM_FI_DEV_PCIE_REPLAY_COUNTER":
                entry["pcie_replay_errors"] = int(sample.value)

    snapshots: list[DcgmGpuTelemetry] = []
    for entry in buckets.values():
        gpu = DcgmGpuTelemetry(**entry)
        if any(
            v is not None
            for v in (gpu.core_temp_c, gpu.hbm_temp_c, gpu.sm_clock_mhz)
        ) or gpu.throttle_reasons_bitmask:
            cls, loss_pct = classify_dcgm_throttle(
                bitmask=gpu.throttle_reasons_bitmask,
                core_temp_c=gpu.core_temp_c if gpu.core_temp_c is not None else 0.0,
                hbm_temp_c=gpu.hbm_temp_c if gpu.hbm_temp_c is not None else 0.0,
                sm_clock_mhz=gpu.sm_clock_mhz if gpu.sm_clock_mhz is not None else nominal_boost_mhz,
                nominal_boost_mhz=nominal_boost_mhz,
            )
            gpu.throttle_classification = cls
            gpu.estimated_tflops_loss_pct = loss_pct
        snapshots.append(gpu)

    return snapshots
