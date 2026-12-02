import { CduControlOutput } from '@aether/shared-types';

export interface CduTelemetryState {
  itLiquidLoadKw: number;
  primarySupplyTempC: number;
  secondaryFlowLpm: number;
  roomAmbientTempC: number;
  roomRelativeHumidityPct: number;
  hxEffectivenessEpsilon: number;
}

export function computeDewPointMagnus(tempC: number, rhPct: number): number {
  const a = 17.625;
  const b = 243.04;
  const rh = Math.max(1, Math.min(100, rhPct));
  const gamma = Math.log(rh / 100) + (a * tempC) / (b + tempC);
  return (b * gamma) / (a - gamma);
}

export function solveCduSteadyState(
  state: CduTelemetryState,
  targetSupplyTempC = 32.0
): CduControlOutput {
  const rhoKgPerL = 1.024;
  const cpKjPerKgK = 3.92;
  const massFlowKgPerS = (state.secondaryFlowLpm * rhoKgPerL) / 60;
  const heatCapacityRateKwPerK = Math.max(massFlowKgPerS * cpKjPerKgK, 0.1);

  const dewPointC = computeDewPointMagnus(state.roomAmbientTempC, state.roomRelativeHumidityPct);
  const safeMinSupplyTempC = dewPointC + 2.5;
  const clampedTarget = Math.max(targetSupplyTempC, safeMinSupplyTempC);

  const deltaTSec = state.itLiquidLoadKw / heatCapacityRateKwPerK;
  const maxApproachableSupply =
    state.primarySupplyTempC +
    ((1 - state.hxEffectivenessEpsilon) * deltaTSec) / Math.max(state.hxEffectivenessEpsilon, 0.05);

  const computedSupplyTempC = Math.max(clampedTarget, maxApproachableSupply);
  const computedReturnTempC = computedSupplyTempC + deltaTSec;

  const neededCoolingDelta = Math.max(0, computedReturnTempC - state.primarySupplyTempC);
  const primaryValveOpeningPct = Math.min(
    100,
    Math.max(5, (state.itLiquidLoadKw / Math.max(neededCoolingDelta * 4.5, 1)) * 100)
  );

  const flowRatio = state.secondaryFlowLpm / 180;
  const pumpPowerKw = 1.85 * Math.pow(flowRatio, 3);

  return {
    dewPointC,
    safeMinSupplyTempC,
    computedSupplyTempC,
    computedReturnTempC,
    condensationRisk: computedSupplyTempC < safeMinSupplyTempC,
    primaryValveOpeningPct,
    pumpPowerKw,
  };
}

export type AshraeWaterClass = 'W17' | 'W27' | 'W32' | 'W40';

export interface Gb200CduModbusRegisterMap {
  reg30001OperationalState: number; // 2 = RUN_NOMINAL, 3 = ALARM
  reg30003AshraeWaterClassEnum: 17 | 27 | 32 | 40;
  reg30101TcsSupplyTempC: number;
  reg30103TcsReturnTempC: number;
  reg30105TcsFlowLpm: number;
  reg30111ColdPlateDeltaPKpa: number;
  reg30201FwsPrimarySupplyTempC: number;
  reg30207HeatRejectionKw: number;
  reg40001TcsSupplySetpointC: number;
  reg40005FwsValveOpeningPct: number;
}

/**
 * Gera o mapa completo de registradores Modbus TCP (30001-40005) para a CDU Direct-to-Chip
 * do rack NVIDIA GB200 NVL72 (132 kW) sob as classes ASHRAE W17 / W27 / W32 / W40 (Vol. 11 Cap. 17.5).
 */
export function buildGb200CduModbusRegisterSnapshot(
  state: CduTelemetryState,
  waterClass: AshraeWaterClass = 'W27',
  targetSupplyTempC = 32.0
): Gb200CduModbusRegisterMap {
  const cdu = solveCduSteadyState(state, targetSupplyTempC);
  const classEnum: 17 | 27 | 32 | 40 =
    waterClass === 'W17' ? 17 : waterClass === 'W27' ? 27 : waterClass === 'W32' ? 32 : 40;

  // Queda de pressão nominal nas 72 cold plates Blackwell + 36 Grace (~35 kPa a 165 LPM)
  const flowRatio = state.secondaryFlowLpm / 165.0;
  const coldPlateDeltaPKpa = Number((35.0 * Math.pow(flowRatio, 1.85)).toFixed(2));
  const isAlarm = cdu.condensationRisk || coldPlateDeltaPKpa > 48.0 || cdu.computedReturnTempC > 55.0;

  return {
    reg30001OperationalState: isAlarm ? 3 : 2,
    reg30003AshraeWaterClassEnum: classEnum,
    reg30101TcsSupplyTempC: Number(cdu.computedSupplyTempC.toFixed(2)),
    reg30103TcsReturnTempC: Number(cdu.computedReturnTempC.toFixed(2)),
    reg30105TcsFlowLpm: Number(state.secondaryFlowLpm.toFixed(1)),
    reg30111ColdPlateDeltaPKpa: coldPlateDeltaPKpa,
    reg30201FwsPrimarySupplyTempC: Number(state.primarySupplyTempC.toFixed(2)),
    reg30207HeatRejectionKw: Number(state.itLiquidLoadKw.toFixed(2)),
    reg40001TcsSupplySetpointC: Number(Math.max(targetSupplyTempC, cdu.safeMinSupplyTempC).toFixed(2)),
    reg40005FwsValveOpeningPct: Number(cdu.primaryValveOpeningPct.toFixed(1)),
  };
}
