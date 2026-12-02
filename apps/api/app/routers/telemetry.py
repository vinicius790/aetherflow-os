from __future__ import annotations

import math
from typing import Literal

from fastapi import APIRouter, Query
from pydantic import Field

from app.finops.focus_sci_engine import classify_dcgm_throttle
from app.schemas.contracts import (
    AshraeAirClass,
    CduControlOutput,
    ContractModel,
    DataCenterThermalIndices,
    DcgmThrottleClassificationResponse,
    RackNodeTelemetry,
    TelemetryTimeseriesPoint,
)

router = APIRouter(prefix="/api/v1/telemetry", tags=["Telemetry & ASHRAE/CDU"])

ASHRAE_AIR_ENVELOPES: dict[AshraeAirClass, dict[str, float]] = {
    "A1": {"min_rec": 18.0, "max_rec": 27.0, "min_allow": 15.0, "max_allow": 32.0},
    "A2": {"min_rec": 18.0, "max_rec": 27.0, "min_allow": 10.0, "max_allow": 35.0},
    "A3": {"min_rec": 18.0, "max_rec": 27.0, "min_allow": 5.0, "max_allow": 40.0},
    "A4": {"min_rec": 18.0, "max_rec": 27.0, "min_allow": 5.0, "max_allow": 45.0},
}

AshraeWaterClass = Literal["W17", "W27", "W32", "W40"]

ASHRAE_WATER_CLASSES: dict[AshraeWaterClass, dict[str, float]] = {
    "W17": {"min_supply_c": 2.0, "max_supply_c": 17.0, "target_supply_c": 15.0},
    "W27": {"min_supply_c": 2.0, "max_supply_c": 27.0, "target_supply_c": 24.0},
    "W32": {"min_supply_c": 2.0, "max_supply_c": 32.0, "target_supply_c": 29.0},
    "W40": {"min_supply_c": 2.0, "max_supply_c": 40.0, "target_supply_c": 35.0},
}


class CduModbusRegisterEntry(ContractModel):
    address: int
    register_type: Literal["INPUT_REGISTER", "HOLDING_REGISTER"]
    name: str
    value: float
    unit: str
    scale_factor: float = 1.0
    description: str


class CduModbusRegisterMapResponse(ContractModel):
    cdu_unit_id: str = "CDU-GB200-NVL72-01"
    water_class: AshraeWaterClass
    water_class_max_supply_c: float
    dew_point_c: float
    safe_min_supply_temp_c: float
    condensation_guard_active: bool
    registers: list[CduModbusRegisterEntry]


class SilvaeDmrvRequest(ContractModel):
    plot_id: str = "Plot 07"
    red_reflectance_b04: float = Field(default=0.042, ge=0.0, le=1.0)
    nir_reflectance_b08: float = Field(default=0.368, ge=0.0, le=1.0)
    swir_reflectance_b11: float = Field(default=0.148, ge=0.0, le=1.0)
    et0_mm_day: float = Field(default=4.65, ge=0.0)
    kc_crop_coeff: float = Field(default=1.05, gt=0.0)
    root_zone_depletion_dr_mm: float = Field(default=42.0, ge=0.0)
    taw_total_available_water_mm: float = Field(default=140.0, gt=0.0)
    p_depletion_fraction: float = Field(default=0.50, gt=0.0, lt=1.0)
    effective_precip_mm_day: float = Field(default=1.10, ge=0.0)
    wood_density_rho_g_cm3: float = Field(default=0.62, gt=0.0)
    mean_dbh_cm: float = Field(default=28.4, gt=0.0)
    mean_height_m: float = Field(default=22.5, gt=0.0)
    stems_per_ha: float = Field(default=410.0, gt=0.0)
    area_ha: float = Field(default=125.0, gt=0.0)
    ffmc: float = Field(default=84.2, ge=0.0, le=101.0)
    dmc: float = Field(default=38.0, ge=0.0)
    dc: float = Field(default=245.0, ge=0.0)
    wind_kmh: float = Field(default=16.5, ge=0.0)


class SilvaeDmrvResponse(ContractModel):
    plot_id: str
    ndvi: float
    ndmi: float
    evi2: float
    et0_mm_day: float
    ks_water_stress_coeff: float
    etc_adj_mm_day: float
    net_irrigation_mm_day: float
    agb_tonnes_per_ha: float
    verra_vm0047_tco2e: float
    fwi_isi: float
    fwi_bui: float
    canadian_fwi: float
    fire_danger_class: Literal["LOW", "MODERATE", "HIGH", "VERY_HIGH", "EXTREME"]


class DcgmClassifyResponse(DcgmThrottleClassificationResponse):
    bitmask_hex: str
    core_temp_c: float
    hbm_temp_c: float
    sm_clock_mhz: float


class RackThermalSample(ContractModel):
    rack_id: str
    intake_temp_c: float
    exhaust_temp_c: float
    power_kw: float = Field(ge=0.0)


class AshraeEvaluationRequest(ContractModel):
    racks: list[RackThermalSample] = Field(min_length=1)
    crac_supply_temp_c: float = 18.0
    crac_return_temp_c: float = 38.0
    facility_cooling_power_kw: float = Field(default=62.0, ge=0.0)
    facility_water_liters_per_hour: float = Field(default=180.0, ge=0.0)
    air_class: AshraeAirClass = "A2"


class CduControlRequest(ContractModel):
    it_liquid_load_kw: float = Field(default=105.3, ge=0.0)
    primary_supply_temp_c: float = 18.0
    secondary_flow_lpm: float = Field(default=165.0, gt=0.0)
    room_ambient_temp_c: float = 25.0
    room_relative_humidity_pct: float = Field(default=50.0, ge=1.0, le=100.0)
    hx_effectiveness_epsilon: float = Field(default=0.82, gt=0.0, le=1.0)
    target_supply_temp_c: float = 32.0


_RACKS_SEED: list[RackNodeTelemetry] = [
    RackNodeTelemetry(
        rack_id="A-04",
        hall="Hall-A",
        grid_row=4,
        grid_col=6,
        gpu_model="H100 SXM5",
        gpu_count=64,
        utilization_pct=86.0,
        power_draw_kw=38.4,
        power_cap_kw=42.0,
        inlet_temp_c=22.1,
        exhaust_temp_c=37.8,
        hbm_temp_c=71.0,
        sm_clock_mhz=1965.0,
        throttle_class="NOMINAL",
        hourly_cost_usd=168.4,
        kepler_joules_per_sec=38400.0,
    ),
    RackNodeTelemetry(
        rack_id="B-11",
        hall="Hall-B (L-Wing)",
        grid_row=14,
        grid_col=11,
        gpu_model="H100 SXM5",
        gpu_count=64,
        utilization_pct=92.0,
        power_draw_kw=41.2,
        power_cap_kw=42.0,
        inlet_temp_c=25.4,
        exhaust_temp_c=42.6,
        hbm_temp_c=79.0,
        sm_clock_mhz=1890.0,
        throttle_class="INTENTIONAL_POWER_CAP",
        hourly_cost_usd=184.0,
        kepler_joules_per_sec=41200.0,
    ),
    RackNodeTelemetry(
        rack_id="B-14",
        hall="Hall-B (L-Wing)",
        grid_row=15,
        grid_col=17,
        gpu_model="B200 HGX",
        gpu_count=64,
        utilization_pct=98.0,
        power_draw_kw=64.2,
        power_cap_kw=65.0,
        inlet_temp_c=29.8,
        exhaust_temp_c=49.4,
        hbm_temp_c=94.0,
        sm_clock_mhz=1420.0,
        throttle_class="CRITICAL_THERMAL_THROTTLE",
        hourly_cost_usd=264.5,
        kepler_joules_per_sec=64200.0,
    ),
    RackNodeTelemetry(
        rack_id="B-16",
        hall="Hall-B (L-Wing)",
        grid_row=15,
        grid_col=20,
        gpu_model="H100 SXM5",
        gpu_count=64,
        utilization_pct=89.0,
        power_draw_kw=39.8,
        power_cap_kw=42.0,
        inlet_temp_c=26.8,
        exhaust_temp_c=44.1,
        hbm_temp_c=82.0,
        sm_clock_mhz=1860.0,
        throttle_class="INTENTIONAL_POWER_CAP",
        hourly_cost_usd=176.0,
        kepler_joules_per_sec=39800.0,
    ),
    RackNodeTelemetry(
        rack_id="L-01",
        hall="Liquid-GB200",
        grid_row=5,
        grid_col=12,
        gpu_model="GB200 NVL72",
        gpu_count=72,
        utilization_pct=96.0,
        power_draw_kw=128.4,
        power_cap_kw=132.0,
        inlet_temp_c=21.8,
        exhaust_temp_c=33.4,
        hbm_temp_c=64.0,
        sm_clock_mhz=2100.0,
        throttle_class="NOMINAL",
        hourly_cost_usd=492.0,
        kepler_joules_per_sec=128400.0,
    ),
    RackNodeTelemetry(
        rack_id="C-08",
        hall="Hall-C",
        grid_row=5,
        grid_col=10,
        gpu_model="H100 SXM5",
        gpu_count=64,
        utilization_pct=79.0,
        power_draw_kw=34.6,
        power_cap_kw=42.0,
        inlet_temp_c=20.6,
        exhaust_temp_c=35.1,
        hbm_temp_c=68.0,
        sm_clock_mhz=1980.0,
        throttle_class="NOMINAL",
        hourly_cost_usd=152.2,
        kepler_joules_per_sec=34600.0,
    ),
]

_TIMESERIES_SEED: list[TelemetryTimeseriesPoint] = [
    TelemetryTimeseriesPoint(time_label="00:00", compute_load_kw=318.0, cooling_overhead_kw=64.0, peak_temp_c=76.2, pue=1.201, spend_rate_usd_hr=1290.0, sci_score_gco2=142.0),
    TelemetryTimeseriesPoint(time_label="03:00", compute_load_kw=304.0, cooling_overhead_kw=58.0, peak_temp_c=74.8, pue=1.191, spend_rate_usd_hr=1240.0, sci_score_gco2=136.0),
    TelemetryTimeseriesPoint(time_label="06:00", compute_load_kw=342.0, cooling_overhead_kw=66.0, peak_temp_c=77.9, pue=1.193, spend_rate_usd_hr=1365.0, sci_score_gco2=148.0),
    TelemetryTimeseriesPoint(time_label="09:00", compute_load_kw=389.0, cooling_overhead_kw=74.0, peak_temp_c=81.4, pue=1.190, spend_rate_usd_hr=1495.0, sci_score_gco2=156.0),
    TelemetryTimeseriesPoint(time_label="12:00", compute_load_kw=416.0, cooling_overhead_kw=81.0, peak_temp_c=84.1, pue=1.195, spend_rate_usd_hr=1590.0, sci_score_gco2=162.0),
    TelemetryTimeseriesPoint(time_label="15:00", compute_load_kw=424.8, cooling_overhead_kw=78.2, peak_temp_c=84.7, pue=1.184, spend_rate_usd_hr=1642.0, sci_score_gco2=154.0),
    TelemetryTimeseriesPoint(time_label="18:00", compute_load_kw=408.0, cooling_overhead_kw=74.5, peak_temp_c=82.3, pue=1.182, spend_rate_usd_hr=1575.0, sci_score_gco2=149.0),
]


@router.get("/dcgm-classify", response_model=DcgmClassifyResponse)
async def dcgm_classify(
    bitmask: int = Query(default=0x40, ge=0),
    core_temp_c: float = Query(default=84.5),
    hbm_temp_c: float = Query(default=94.0),
    sm_clock_mhz: float = Query(default=1420.0, ge=0.0),
    nominal_boost_mhz: float = Query(default=1980.0, gt=0.0),
) -> DcgmClassifyResponse:
    """Classifica bitmask NVIDIA DCGM + temperaturas de núcleo/HBM3e em causa de throttling."""
    cls, loss = classify_dcgm_throttle(
        bitmask=bitmask,
        core_temp_c=core_temp_c,
        hbm_temp_c=hbm_temp_c,
        sm_clock_mhz=sm_clock_mhz,
        nominal_boost_mhz=nominal_boost_mhz,
    )
    return DcgmClassifyResponse(
        classification=cls,  # type: ignore[arg-type]
        estimated_tflops_loss_pct=loss,
        bitmask_hex=hex(bitmask),
        core_temp_c=core_temp_c,
        hbm_temp_c=hbm_temp_c,
        sm_clock_mhz=sm_clock_mhz,
    )


@router.get("/racks", response_model=list[RackNodeTelemetry])
async def list_racks(hall: str | None = Query(default=None)) -> list[RackNodeTelemetry]:
    """Retorna telemetria in-band/out-of-band (DCGM + Redfish + Kepler) por rack."""
    if hall and hall != "ALL":
        return [rack for rack in _RACKS_SEED if rack.hall == hall]
    return list(_RACKS_SEED)


@router.get("/timeseries", response_model=list[TelemetryTimeseriesPoint])
async def get_telemetry_timeseries() -> list[TelemetryTimeseriesPoint]:
    """Retorna série temporal consolidada de carga de computação, cooling, PUE e SCI."""
    return list(_TIMESERIES_SEED)


@router.post("/ashrae-indices", response_model=DataCenterThermalIndices)
async def evaluate_ashrae_indices(req: AshraeEvaluationRequest) -> DataCenterThermalIndices:
    """Calcula índices ASHRAE TC 9.9 (RCI_HI, RCI_LO, RTI, SHI, RHI, PUE, WUE)."""
    env = ASHRAE_AIR_ENVELOPES[req.air_class]
    n = max(len(req.racks), 1)

    over_temp = 0.0
    under_temp = 0.0
    delta_equip_sum = 0.0
    shi_num = 0.0
    shi_den = 0.0
    it_power_kw = 0.0

    for rack in req.racks:
        if rack.intake_temp_c > env["max_rec"]:
            over_temp += rack.intake_temp_c - env["max_rec"]
        if rack.intake_temp_c < env["min_rec"]:
            under_temp += env["min_rec"] - rack.intake_temp_c

        delta_equip_sum += max(rack.exhaust_temp_c - rack.intake_temp_c, 0.5)
        shi_num += max(0.0, rack.intake_temp_c - req.crac_supply_temp_c)
        shi_den += max(0.5, rack.exhaust_temp_c - req.crac_supply_temp_c)
        it_power_kw += rack.power_kw

    max_over_allow = (env["max_allow"] - env["max_rec"]) * n
    max_under_allow = (env["min_rec"] - env["min_allow"]) * n

    rci_hi = max(0.0, min(100.0, (1.0 - over_temp / max_over_allow) * 100.0))
    rci_lo = max(0.0, min(100.0, (1.0 - under_temp / max_under_allow) * 100.0))

    mean_delta_equip = delta_equip_sum / n
    delta_ahu = max(0.5, req.crac_return_temp_c - req.crac_supply_temp_c)
    rti_pct = (delta_ahu / mean_delta_equip) * 100.0

    rti_diagnosis: Literal["BALANCED", "NET_RECIRCULATION", "NET_BYPASS"] = (
        "NET_RECIRCULATION" if rti_pct > 105.0 else "NET_BYPASS" if rti_pct < 95.0 else "BALANCED"
    )

    shi = max(0.0, min(1.0, shi_num / max(shi_den, 1e-6)))
    rhi = 1.0 - shi
    total_facility_kw = it_power_kw + req.facility_cooling_power_kw + it_power_kw * 0.04
    pue = total_facility_kw / it_power_kw if it_power_kw > 0 else 1.0
    wue = req.facility_water_liters_per_hour / it_power_kw if it_power_kw > 0 else 0.0

    if rci_hi >= 99.5 and shi < 0.2:
        status: Literal["IDEAL", "GOOD", "ACCEPTABLE", "POOR_HOTSPOT"] = "IDEAL"
    elif rci_hi >= 96.0:
        status = "GOOD"
    elif rci_hi >= 91.0:
        status = "ACCEPTABLE"
    else:
        status = "POOR_HOTSPOT"

    return DataCenterThermalIndices(
        rci_hi_pct=round(rci_hi, 2),
        rci_lo_pct=round(rci_lo, 2),
        rti_pct=round(rti_pct, 2),
        rti_diagnosis=rti_diagnosis,
        shi=round(shi, 4),
        rhi=round(rhi, 4),
        pue=round(pue, 3),
        wue_liters_per_kwh=round(wue, 3),
        ashrae_class=req.air_class,
        compliance_status=status,
    )


@router.post("/cdu-steady-state", response_model=CduControlOutput)
async def evaluate_cdu_steady_state(req: CduControlRequest) -> CduControlOutput:
    """Resolve balanço térmico em regime permanente da CDU com guarda de ponto de orvalho Magnus-Tetens."""
    rho_kg_per_l = 1.024
    cp_kj_per_kg_k = 3.92
    mass_flow_kg_s = (req.secondary_flow_lpm * rho_kg_per_l) / 60.0
    heat_cap_rate = max(mass_flow_kg_s * cp_kj_per_kg_k, 0.1)

    a, b = 17.625, 243.04
    rh = max(1.0, min(100.0, req.room_relative_humidity_pct))
    gamma = math.log(rh / 100.0) + (a * req.room_ambient_temp_c) / (b + req.room_ambient_temp_c)
    dew_point = (b * gamma) / (a - gamma)

    safe_min_supply = dew_point + 2.5
    clamped_target = max(req.target_supply_temp_c, safe_min_supply)

    delta_t_sec = req.it_liquid_load_kw / heat_cap_rate
    max_approach = req.primary_supply_temp_c + (
        (1.0 - req.hx_effectiveness_epsilon) * delta_t_sec
    ) / max(req.hx_effectiveness_epsilon, 0.05)

    computed_supply = max(clamped_target, max_approach)
    computed_return = computed_supply + delta_t_sec
    needed_cooling_delta = max(0.0, computed_return - req.primary_supply_temp_c)
    valve_pct = min(
        100.0,
        max(5.0, (req.it_liquid_load_kw / max(needed_cooling_delta * 4.5, 1.0)) * 100.0),
    )
    pump_power = 1.85 * ((req.secondary_flow_lpm / 180.0) ** 3)

    return CduControlOutput(
        dew_point_c=round(dew_point, 2),
        safe_min_supply_temp_c=round(safe_min_supply, 2),
        computed_supply_temp_c=round(computed_supply, 2),
        computed_return_temp_c=round(computed_return, 2),
        condensation_risk=computed_supply < safe_min_supply,
        primary_valve_opening_pct=round(valve_pct, 2),
        pump_power_kw=round(pump_power, 3),
    )


@router.get("/cdu-modbus-registers", response_model=CduModbusRegisterMapResponse)
async def get_cdu_modbus_registers(
    water_class: AshraeWaterClass = Query(default="W27"),
    it_liquid_load_kw: float = Query(default=128.4, ge=0.0),
    secondary_flow_lpm: float = Query(default=165.0, gt=0.0),
    ambient_temp_c: float = Query(default=25.0),
    ambient_rh_pct: float = Query(default=50.0, ge=1.0, le=100.0),
) -> CduModbusRegisterMapResponse:
    """Retorna mapa canônico de registradores Modbus TCP (30001..40005) da CDU NVIDIA GB200 NVL72."""
    wc_envelope = ASHRAE_WATER_CLASSES[water_class]
    rho_kg_per_l = 1.024
    cp_kj_per_kg_k = 3.92
    mass_flow_kg_s = (secondary_flow_lpm * rho_kg_per_l) / 60.0
    heat_cap_rate = max(mass_flow_kg_s * cp_kj_per_kg_k, 0.1)

    a, b = 17.625, 243.04
    rh = max(1.0, min(100.0, ambient_rh_pct))
    gamma = math.log(rh / 100.0) + (a * ambient_temp_c) / (b + ambient_temp_c)
    dew_point = (b * gamma) / (a - gamma)
    safe_min_supply = dew_point + 2.5

    target_supply = max(wc_envelope["target_supply_c"], safe_min_supply)
    delta_t_sec = it_liquid_load_kw / heat_cap_rate
    t_sec_supply = round(target_supply, 2)
    t_sec_return = round(t_sec_supply + delta_t_sec, 2)
    t_pri_supply = round(max(12.0, t_sec_supply - 4.2), 2)
    t_pri_return = round(t_pri_supply + delta_t_sec * 0.92, 2)
    dp_kpa = round(82.0 * ((secondary_flow_lpm / 165.0) ** 2), 2)
    primary_flow_lpm = round(secondary_flow_lpm * 0.94, 2)
    valve_pct = round(min(100.0, max(5.0, (it_liquid_load_kw / 150.0) * 85.0)), 2)
    pump_rpm = round(1850.0 * (secondary_flow_lpm / 165.0), 1)
    pump_power_kw = round(1.85 * ((secondary_flow_lpm / 180.0) ** 3), 3)

    registers: list[CduModbusRegisterEntry] = [
        CduModbusRegisterEntry(
            address=30001,
            register_type="INPUT_REGISTER",
            name="T_sec_supply",
            value=t_sec_supply,
            unit="degC",
            scale_factor=0.1,
            description="Secondary loop coolant supply temperature to GB200 cold plates",
        ),
        CduModbusRegisterEntry(
            address=30002,
            register_type="INPUT_REGISTER",
            name="T_sec_return",
            value=t_sec_return,
            unit="degC",
            scale_factor=0.1,
            description="Secondary loop coolant return temperature from GB200 manifold",
        ),
        CduModbusRegisterEntry(
            address=30003,
            register_type="INPUT_REGISTER",
            name="T_pri_supply",
            value=t_pri_supply,
            unit="degC",
            scale_factor=0.1,
            description="Primary facility water supply temperature (ASHRAE water class)",
        ),
        CduModbusRegisterEntry(
            address=30004,
            register_type="INPUT_REGISTER",
            name="T_pri_return",
            value=t_pri_return,
            unit="degC",
            scale_factor=0.1,
            description="Primary facility water return temperature",
        ),
        CduModbusRegisterEntry(
            address=30005,
            register_type="INPUT_REGISTER",
            name="T_dew_point",
            value=round(dew_point, 2),
            unit="degC",
            scale_factor=0.1,
            description="Room dew point computed via Magnus-Tetens equation",
        ),
        CduModbusRegisterEntry(
            address=30006,
            register_type="INPUT_REGISTER",
            name="Q_sec_flow_lpm",
            value=round(secondary_flow_lpm, 2),
            unit="L/min",
            scale_factor=0.1,
            description="Secondary PG25 coolant volumetric flow rate",
        ),
        CduModbusRegisterEntry(
            address=30007,
            register_type="INPUT_REGISTER",
            name="Q_pri_flow_lpm",
            value=primary_flow_lpm,
            unit="L/min",
            scale_factor=0.1,
            description="Primary facility chilled water volumetric flow rate",
        ),
        CduModbusRegisterEntry(
            address=30008,
            register_type="INPUT_REGISTER",
            name="dP_filter_kpa",
            value=dp_kpa,
            unit="kPa",
            scale_factor=0.1,
            description="Secondary loop differential pressure across 50-micron strainer",
        ),
        CduModbusRegisterEntry(
            address=30009,
            register_type="INPUT_REGISTER",
            name="Q_thermal_duty_kw",
            value=round(it_liquid_load_kw, 2),
            unit="kW",
            scale_factor=0.1,
            description="Instantaneous heat rejection duty across plate heat exchanger",
        ),
        CduModbusRegisterEntry(
            address=30010,
            register_type="INPUT_REGISTER",
            name="P_pump_elec_kw",
            value=pump_power_kw,
            unit="kW",
            scale_factor=0.01,
            description="Dual-redundant VFD pump electrical power draw",
        ),
        CduModbusRegisterEntry(
            address=40001,
            register_type="HOLDING_REGISTER",
            name="SP_sec_supply_target",
            value=t_sec_supply,
            unit="degC",
            scale_factor=0.1,
            description="PID secondary supply temperature setpoint (dew-point clamped)",
        ),
        CduModbusRegisterEntry(
            address=40002,
            register_type="HOLDING_REGISTER",
            name="SP_dew_guard_offset",
            value=2.5,
            unit="degC",
            scale_factor=0.1,
            description="Minimum anti-condensation margin above Magnus-Tetens dew point",
        ),
        CduModbusRegisterEntry(
            address=40003,
            register_type="HOLDING_REGISTER",
            name="CMD_pri_valve_pct",
            value=valve_pct,
            unit="%",
            scale_factor=0.1,
            description="Primary 2-way modulating control valve opening command",
        ),
        CduModbusRegisterEntry(
            address=40004,
            register_type="HOLDING_REGISTER",
            name="CMD_sec_pump_rpm",
            value=pump_rpm,
            unit="RPM",
            scale_factor=1.0,
            description="Secondary loop VFD pump speed command",
        ),
        CduModbusRegisterEntry(
            address=40005,
            register_type="HOLDING_REGISTER",
            name="CFG_ashrae_water_class_max",
            value=wc_envelope["max_supply_c"],
            unit="degC",
            scale_factor=0.1,
            description=f"ASHRAE TC 9.9 {water_class} maximum facility water supply limit",
        ),
    ]

    return CduModbusRegisterMapResponse(
        water_class=water_class,
        water_class_max_supply_c=wc_envelope["max_supply_c"],
        dew_point_c=round(dew_point, 2),
        safe_min_supply_temp_c=round(safe_min_supply, 2),
        condensation_guard_active=wc_envelope["target_supply_c"] < safe_min_supply,
        registers=registers,
    )


@router.post("/silvae-dmrv", response_model=SilvaeDmrvResponse)
async def evaluate_silvae_dmrv(
    req: SilvaeDmrvRequest = SilvaeDmrvRequest(),
) -> SilvaeDmrvResponse:
    """Avalia índices espectrais Sentinel-2 (NDVI, NDMI, EVI2), FAO-56 Ks/ET0, Verra VM0047 tCO2e e FWI."""
    nir = req.nir_reflectance_b08
    red = req.red_reflectance_b04
    swir = req.swir_reflectance_b11

    ndvi = (nir - red) / max(nir + red, 1e-6)
    ndmi = (nir - swir) / max(nir + swir, 1e-6)
    evi2 = 2.5 * (nir - red) / max(nir + 2.4 * red + 1.0, 1e-6)

    raw_mm = req.p_depletion_fraction * req.taw_total_available_water_mm
    if req.root_zone_depletion_dr_mm <= raw_mm:
        ks = 1.0
    else:
        denom = max((1.0 - req.p_depletion_fraction) * req.taw_total_available_water_mm, 1e-6)
        ks = max(
            0.0,
            min(1.0, (req.taw_total_available_water_mm - req.root_zone_depletion_dr_mm) / denom),
        )

    etc_adj = req.et0_mm_day * req.kc_crop_coeff * ks
    net_irrigation_mm = max(0.0, etc_adj - req.effective_precip_mm_day)

    # Chave et al. (2014) pantropical allometric equation: AGB_tree (kg) = 0.0673 * (rho * D^2 * H)^0.976
    agb_tree_kg = 0.0673 * (
        (req.wood_density_rho_g_cm3 * (req.mean_dbh_cm**2) * req.mean_height_m) ** 0.976
    )
    agb_tonnes_ha = (agb_tree_kg * req.stems_per_ha) / 1000.0
    carbon_fraction = 0.47
    co2_to_c_ratio = 44.0 / 12.0
    verra_tco2e = agb_tonnes_ha * req.area_ha * carbon_fraction * co2_to_c_ratio

    # Canadian Forest Fire Weather Index (Van Wagner 1987)
    m = 147.2 * (101.0 - req.ffmc) / max(59.5 + req.ffmc, 1e-6)
    f_w = math.exp(0.05039 * req.wind_kmh)
    f_f = 91.9 * math.exp(-0.1386 * m) * (1.0 + (m**5.31) / 4.93e7)
    isi = 0.208 * f_w * f_f

    p = req.dmc
    d = req.dc
    if p <= 0.4 * d:
        bui = (0.8 * p * d) / max(p + 0.4 * d, 1e-6)
    else:
        bui = p - (1.0 - (0.8 * d) / max(p + 0.4 * d, 1e-6)) * (
            0.92 + ((0.0114 * p) ** 1.7)
        )
    bui = max(0.0, bui)

    if bui <= 80.0:
        f_d = 0.626 * (bui**0.809) + 2.0
    else:
        f_d = 1000.0 / (25.0 + 108.64 * math.exp(-0.023 * bui))

    b_scale = 0.1 * isi * f_d
    fwi = math.exp(2.72 * ((0.434 * math.log(b_scale)) ** 0.647)) if b_scale > 1.0 else b_scale

    if fwi < 5.2:
        danger: Literal["LOW", "MODERATE", "HIGH", "VERY_HIGH", "EXTREME"] = "LOW"
    elif fwi < 11.2:
        danger = "MODERATE"
    elif fwi < 21.3:
        danger = "HIGH"
    elif fwi < 38.0:
        danger = "VERY_HIGH"
    else:
        danger = "EXTREME"

    return SilvaeDmrvResponse(
        plot_id=req.plot_id,
        ndvi=round(ndvi, 4),
        ndmi=round(ndmi, 4),
        evi2=round(evi2, 4),
        et0_mm_day=round(req.et0_mm_day, 3),
        ks_water_stress_coeff=round(ks, 4),
        etc_adj_mm_day=round(etc_adj, 3),
        net_irrigation_mm_day=round(net_irrigation_mm, 3),
        agb_tonnes_per_ha=round(agb_tonnes_ha, 2),
        verra_vm0047_tco2e=round(verra_tco2e, 2),
        fwi_isi=round(isi, 2),
        fwi_bui=round(bui, 2),
        canadian_fwi=round(fwi, 2),
        fire_danger_class=danger,
    )
