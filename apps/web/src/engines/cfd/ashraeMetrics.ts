import { AshraeAirClass, DataCenterThermalIndices } from '@aether/shared-types';

export interface AshraeEnvelope {
  minRecommendedC: number;
  maxRecommendedC: number;
  minAllowableC: number;
  maxAllowableC: number;
}

export const ASHRAE_AIR_ENVELOPES: Record<AshraeAirClass, AshraeEnvelope> = {
  A1: { minRecommendedC: 18, maxRecommendedC: 27, minAllowableC: 15, maxAllowableC: 32 },
  A2: { minRecommendedC: 18, maxRecommendedC: 27, minAllowableC: 10, maxAllowableC: 35 },
  A3: { minRecommendedC: 18, maxRecommendedC: 27, minAllowableC: 5, maxAllowableC: 40 },
  A4: { minRecommendedC: 18, maxRecommendedC: 27, minAllowableC: 5, maxAllowableC: 45 },
};

export interface RackThermalSample {
  rackId: string;
  intakeTempC: number;
  exhaustTempC: number;
  powerKw: number;
}

export function computeAshraeThermalIndices(
  racks: RackThermalSample[],
  cracSupplyTempC: number,
  cracReturnTempC: number,
  facilityCoolingPowerKw: number,
  facilityWaterLitersPerHour: number,
  airClass: AshraeAirClass = 'A2'
): DataCenterThermalIndices {
  const env = ASHRAE_AIR_ENVELOPES[airClass];
  const n = Math.max(racks.length, 1);

  let overTempSum = 0;
  let underTempSum = 0;
  let deltaEquipSum = 0;
  let shiNum = 0;
  let shiDen = 0;
  let itPowerKw = 0;

  for (const r of racks) {
    if (r.intakeTempC > env.maxRecommendedC) overTempSum += r.intakeTempC - env.maxRecommendedC;
    if (r.intakeTempC < env.minRecommendedC) underTempSum += env.minRecommendedC - r.intakeTempC;

    deltaEquipSum += Math.max(r.exhaustTempC - r.intakeTempC, 0.5);
    shiNum += Math.max(0, r.intakeTempC - cracSupplyTempC);
    shiDen += Math.max(0.5, r.exhaustTempC - cracSupplyTempC);
    itPowerKw += r.powerKw;
  }

  const maxOverAllowance = (env.maxAllowableC - env.maxRecommendedC) * n;
  const maxUnderAllowance = (env.minRecommendedC - env.minAllowableC) * n;

  const rciHiPct = Math.max(0, Math.min(100, (1 - overTempSum / maxOverAllowance) * 100));
  const rciLoPct = Math.max(0, Math.min(100, (1 - underTempSum / maxUnderAllowance) * 100));

  const meanDeltaEquip = deltaEquipSum / n;
  const deltaAhu = Math.max(0.5, cracReturnTempC - cracSupplyTempC);
  const rtiPct = (deltaAhu / meanDeltaEquip) * 100;

  const rtiDiagnosis =
    rtiPct > 105 ? 'NET_RECIRCULATION' : rtiPct < 95 ? 'NET_BYPASS' : 'BALANCED';

  const shi = Math.max(0, Math.min(1, shiNum / Math.max(shiDen, 1e-6)));
  const rhi = 1 - shi;

  const totalFacilityPowerKw = itPowerKw + facilityCoolingPowerKw + itPowerKw * 0.04;
  const pue = itPowerKw > 0 ? totalFacilityPowerKw / itPowerKw : 1.0;
  const wueLitersPerKwh = itPowerKw > 0 ? facilityWaterLitersPerHour / itPowerKw : 0;

  const complianceStatus =
    rciHiPct >= 99.5 && shi < 0.2
      ? 'IDEAL'
      : rciHiPct >= 96
        ? 'GOOD'
        : rciHiPct >= 91
          ? 'ACCEPTABLE'
          : 'POOR_HOTSPOT';

  return {
    rciHiPct,
    rciLoPct,
    rtiPct,
    rtiDiagnosis,
    shi,
    rhi,
    pue,
    wueLitersPerKwh,
    complianceStatus,
  };
}
