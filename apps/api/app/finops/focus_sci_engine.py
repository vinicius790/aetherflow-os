from __future__ import annotations
from pydantic import BaseModel, Field

THROTTLE_SW_POWER_CAP = 0x0000000000000004
THROTTLE_HW_SLOWDOWN = 0x0000000000000008
THROTTLE_HW_THERMAL = 0x0000000000000040


def classify_dcgm_throttle(
    bitmask: int,
    core_temp_c: float,
    hbm_temp_c: float,
    sm_clock_mhz: float,
    nominal_boost_mhz: float = 1980.0,
) -> tuple[str, float]:
    loss_pct = max(0.0, (1.0 - sm_clock_mhz / max(nominal_boost_mhz, 1.0)) * 100.0)
    if (bitmask & THROTTLE_HW_THERMAL) or core_temp_c >= 83.0 or hbm_temp_c >= 95.0:
        return ("CRITICAL_THERMAL_THROTTLE", round(loss_pct, 2))
    if bitmask & THROTTLE_SW_POWER_CAP:
        return ("INTENTIONAL_POWER_CAP", round(loss_pct, 2))
    if bitmask & THROTTLE_HW_SLOWDOWN:
        return ("CRITICAL_THERMAL_THROTTLE", round(loss_pct, 2))
    return ("NOMINAL", 0.0)


class FocusGreenOpsRecord(BaseModel):
    resource_id: str
    k8s_namespace: str
    billed_cost_usd: float
    effective_cost_usd: float
    x_kepler_it_energy_kwh: float
    x_pue_applied: float
    x_cooling_overhead_cost_usd: float
    x_thermal_throttle_waste_usd: float
    x_operational_emissions_gco2: float
    x_embodied_emissions_gco2: float
    x_sci_score_gco2_per_r: float = Field(description="ISO/IEC 21031:2024 SCI Score")


def compute_focus_sci(
    *,
    resource_id: str,
    k8s_namespace: str,
    gpu_hours: float,
    hourly_gpu_rate_usd: float,
    kepler_joules_total: float,
    pue: float,
    electricity_rate_usd_kwh: float,
    throttle_loss_pct: float,
    grid_intensity_gco2_kwh: float,
    functional_units_r: float = 100.0,
) -> FocusGreenOpsRecord:
    it_kwh = kepler_joules_total / 3_600_000.0
    total_kwh = it_kwh * max(pue, 1.0)
    cooling_kwh = max(0.0, total_kwh - it_kwh)
    billed = gpu_hours * hourly_gpu_rate_usd
    cooling_cost = cooling_kwh * electricity_rate_usd_kwh
    throttle_waste = billed * (max(0.0, min(100.0, throttle_loss_pct)) / 100.0)
    op_gco2 = total_kwh * grid_intensity_gco2_kwh
    embodied_gco2 = (2400.0 * 1000.0) * ((gpu_hours / 8.0) / 35040.0)
    sci = (op_gco2 + embodied_gco2) / max(functional_units_r, 1e-6)

    return FocusGreenOpsRecord(
        resource_id=resource_id,
        k8s_namespace=k8s_namespace,
        billed_cost_usd=round(billed, 4),
        effective_cost_usd=round(billed + cooling_cost, 4),
        x_kepler_it_energy_kwh=round(it_kwh, 4),
        x_pue_applied=round(pue, 3),
        x_cooling_overhead_cost_usd=round(cooling_cost, 4),
        x_thermal_throttle_waste_usd=round(throttle_waste, 4),
        x_operational_emissions_gco2=round(op_gco2, 2),
        x_embodied_emissions_gco2=round(embodied_gco2, 2),
        x_sci_score_gco2_per_r=round(sci, 4),
    )
