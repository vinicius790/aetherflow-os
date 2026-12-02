// ============================================================================
// AETHERFLOW v4.0 — SILVAE GEO-CARBON, SENTINEL-2, FAO-56 & FWI ENGINE
// Rastreabilidade: Vídeo 8 (789D8A74 — Silvae Reforestation OS / @FELVRABR)
// ============================================================================

export interface Sentinel2BandReflectance {
  b02Blue: number;
  b03Green: number;
  b04Red: number;
  b08Nir: number;
  b8aNarrowNir: number;
  b11Swir1: number;
  b12Swir2: number;
}

export interface SpectralIndicesOutput {
  ndvi: number;
  ndmi: number;
  evi: number;
  evi2: number;
  savi: number;
  nbr: number;
  vigorClass: 'HEALTHY_CANOPY' | 'MODERATE_VIGOR' | 'LOW_VIGOR_STRESSED' | 'BARREN_CRITICAL';
}

export interface Fao56IrrigationOutput {
  et0MmDay: number;
  kcBasal: number;
  ksWaterStress: number;
  etcActualMmDay: number;
  tawMm: number;
  rawMm: number;
  currentDepletionMm: number;
  netIrrigationRequiredMm: number;
  totalVolumeM3: number;
  dripDurationHours: number;
  stressAlert: boolean;
}

export interface ChaveAllometricPlotInput {
  plotId: string;
  areaHa: number;
  treesPerHa: number;
  survivalRatePct: number;
  meanWoodDensityGcm3: number;
  meanDbhCm: number;
  meanHeightM: number;
  rootToShootRatio?: number;
  nonPermanenceBufferPct?: number;
}

export interface VerraVm0047CarbonOutput {
  singleTreeAgbKg: number;
  singleTreeBgbKg: number;
  survivingTreesCount: number;
  totalDryBiomassTonnes: number;
  grossCo2eTonnes: number;
  netIssuableVcuTonnes: number;
}

export interface CanadianFwiInput {
  tempC: number;
  relHumidityPct: number;
  windKmh: number;
  rain24hMm: number;
  prevFfmc: number;
  prevDmc: number;
  prevDc: number;
}

export interface CanadianFwiOutput {
  ffmc: number;
  dmc: number;
  dc: number;
  isi: number;
  bui: number;
  fwi: number;
  dsr: number;
  dangerClass: 'LOW' | 'MODERATE' | 'HIGH' | 'VERY_HIGH' | 'EXTREME';
}

export interface DataCenterNetZeroOffsetOutput {
  dcFacilityPowerKw: number;
  dcMonthlyEnergyMwh: number;
  dcMonthlyScope2EmissionsTonnes: number;
  monthlyIssuedVcuTonnes: number;
  sciOffsetCoveragePct: number;
  netCarbonBalanceTonnesMonth: number;
  matureTreeEquivalenceCount: number;
  hectaresRequiredFor100Pct: number;
  iso21031Status: 'NET_NEGATIVE_SURPLUS' | 'CARBON_NEUTRAL_100' | 'PARTIAL_OFFSET_DEFICIT';
}

const EPS = 1e-9;

export function computeSentinel2SpectralIndices(
  b: Sentinel2BandReflectance
): SpectralIndicesOutput {
  const ndvi = (b.b08Nir - b.b04Red) / Math.max(b.b08Nir + b.b04Red, EPS);
  const ndmi = (b.b08Nir - b.b11Swir1) / Math.max(b.b08Nir + b.b11Swir1, EPS);
  const evi =
    (2.5 * (b.b08Nir - b.b04Red)) /
    Math.max(b.b08Nir + 6.0 * b.b04Red - 7.5 * b.b02Blue + 1.0, EPS);
  const evi2 =
    (2.5 * (b.b08Nir - b.b04Red)) /
    Math.max(b.b08Nir + 2.4 * b.b04Red + 1.0, EPS);
  const savi =
    (1.5 * (b.b08Nir - b.b04Red)) /
    Math.max(b.b08Nir + b.b04Red + 0.5, EPS);
  const nbr = (b.b08Nir - b.b12Swir2) / Math.max(b.b08Nir + b.b12Swir2, EPS);

  let vigorClass: SpectralIndicesOutput['vigorClass'] = 'HEALTHY_CANOPY';
  if (ndvi < 0.25) vigorClass = 'BARREN_CRITICAL';
  else if (ndvi < 0.48 || ndmi < 0.12) vigorClass = 'LOW_VIGOR_STRESSED';
  else if (ndvi < 0.62) vigorClass = 'MODERATE_VIGOR';

  return {
    ndvi: Number(ndvi.toFixed(4)),
    ndmi: Number(ndmi.toFixed(4)),
    evi: Number(evi.toFixed(4)),
    evi2: Number(evi2.toFixed(4)),
    savi: Number(savi.toFixed(4)),
    nbr: Number(nbr.toFixed(4)),
    vigorClass,
  };
}

export function computeFao56PenmanMonteithIrrigation(params: {
  tempMeanC: number;
  relHumidityPct: number;
  wind2mMs: number;
  netRadiationMjM2Day: number;
  ndvi: number;
  soilMoistureVolPct: number;
  areaHa: number;
  activeDripLines: number;
  totalDripLines: number;
  flowPerLineM3Hr?: number;
}): Fao56IrrigationOutput {
  const {
    tempMeanC,
    relHumidityPct,
    wind2mMs,
    netRadiationMjM2Day,
    ndvi,
    soilMoistureVolPct,
    areaHa,
    activeDripLines,
    flowPerLineM3Hr = 42.0,
  } = params;

  const es = 0.6108 * Math.exp((17.27 * tempMeanC) / (tempMeanC + 237.3));
  const ea = es * (Math.max(5, Math.min(100, relHumidityPct)) / 100);
  const delta = (4098 * es) / Math.pow(tempMeanC + 237.3, 2);
  const gamma = 0.0665;

  const num =
    0.408 * delta * netRadiationMjM2Day +
    gamma * (900 / (tempMeanC + 273)) * wind2mMs * Math.max(0, es - ea);
  const den = delta + gamma * (1 + 0.34 * wind2mMs);
  const et0MmDay = Math.max(0.5, num / den);

  const fc = Math.pow(Math.max(0, Math.min(1, (ndvi - 0.15) / (0.82 - 0.15))), 1.25);
  const kcBasal = 0.18 + (1.05 - 0.18) * fc;

  const thetaFc = 32.0;
  const thetaWp = 14.0;
  const zrMeters = 0.6;
  const pFactor = 0.45;
  const tawMm = 1000 * ((thetaFc - thetaWp) / 100) * zrMeters;
  const rawMm = pFactor * tawMm;
  const currentDepletionMm = Math.max(
    0,
    Math.min(tawMm, 1000 * ((thetaFc - soilMoistureVolPct) / 100) * zrMeters)
  );

  const ksWaterStress =
    currentDepletionMm <= rawMm
      ? 1.0
      : Math.max(0.05, (tawMm - currentDepletionMm) / Math.max(tawMm - rawMm, EPS));

  const etcActualMmDay = et0MmDay * kcBasal * ksWaterStress;
  const stressAlert = currentDepletionMm > rawMm || soilMoistureVolPct <= 21.0;

  const targetDepletionMm = 0.25 * rawMm;
  const netIrrigationRequiredMm = Math.max(0, (currentDepletionMm - targetDepletionMm) / 0.92);
  const totalVolumeM3 = netIrrigationRequiredMm * areaHa * 10;
  const totalFlowM3Hr = Math.max(1, activeDripLines) * flowPerLineM3Hr;
  const dripDurationHours = totalVolumeM3 / totalFlowM3Hr;

  return {
    et0MmDay: Number(et0MmDay.toFixed(2)),
    kcBasal: Number(kcBasal.toFixed(3)),
    ksWaterStress: Number(ksWaterStress.toFixed(3)),
    etcActualMmDay: Number(etcActualMmDay.toFixed(2)),
    tawMm: Number(tawMm.toFixed(1)),
    rawMm: Number(rawMm.toFixed(1)),
    currentDepletionMm: Number(currentDepletionMm.toFixed(1)),
    netIrrigationRequiredMm: Number(netIrrigationRequiredMm.toFixed(2)),
    totalVolumeM3: Number(totalVolumeM3.toFixed(1)),
    dripDurationHours: Number(dripDurationHours.toFixed(2)),
    stressAlert,
  };
}

export function computeChave2014VerraCarbon(
  input: ChaveAllometricPlotInput
): VerraVm0047CarbonOutput {
  const rRatio = input.rootToShootRatio ?? 0.24;
  const bufferPct = input.nonPermanenceBufferPct ?? 15.0;

  const biovolumeIndex =
    input.meanWoodDensityGcm3 * Math.pow(input.meanDbhCm, 2) * input.meanHeightM;
  const singleTreeAgbKg = 0.0673 * Math.pow(Math.max(0, biovolumeIndex), 0.976);
  const singleTreeBgbKg = singleTreeAgbKg * rRatio;

  const survivingTreesCount = Math.round(
    input.areaHa * input.treesPerHa * (input.survivalRatePct / 100)
  );
  const totalDryBiomassTonnes =
    (survivingTreesCount * (singleTreeAgbKg + singleTreeBgbKg)) / 1000;

  const carbonTonnes = totalDryBiomassTonnes * 0.47;
  const grossCo2eTonnes = carbonTonnes * (44.0095 / 12.0107);
  const netIssuableVcuTonnes = grossCo2eTonnes * (1 - bufferPct / 100);

  return {
    singleTreeAgbKg: Number(singleTreeAgbKg.toFixed(3)),
    singleTreeBgbKg: Number(singleTreeBgbKg.toFixed(3)),
    survivingTreesCount,
    totalDryBiomassTonnes: Number(totalDryBiomassTonnes.toFixed(2)),
    grossCo2eTonnes: Number(grossCo2eTonnes.toFixed(2)),
    netIssuableVcuTonnes: Number(netIssuableVcuTonnes.toFixed(2)),
  };
}

export function computeCanadianForestFwi(input: CanadianFwiInput): CanadianFwiOutput {
  const { tempC, relHumidityPct: rh, windKmh, rain24hMm, prevFfmc, prevDmc, prevDc } = input;

  let mo = (147.2 * (101.0 - prevFfmc)) / (59.5 + prevFfmc);
  if (rain24hMm > 0.5) {
    const rf = rain24hMm - 0.5;
    const mr =
      mo +
      42.5 *
        rf *
        Math.exp(-100.0 / (251.0 - mo)) *
        (1.0 - Math.exp(-6.93 / rf));
    mo = Math.min(250.0, mr);
  }
  const ed =
    0.942 * Math.pow(rh, 0.679) +
    11.0 * Math.exp((rh - 100.0) / 10.0) +
    0.18 * (21.1 - tempC) * (1.0 - Math.exp(-0.115 * rh));
  let m = mo;
  if (mo > ed) {
    const ko =
      0.424 * (1.0 - Math.pow(rh / 100.0, 1.7)) +
      0.0694 * Math.sqrt(windKmh) * (1.0 - Math.pow(rh / 100.0, 8));
    const kd = ko * 0.581 * Math.exp(0.0365 * tempC);
    m = ed + (mo - ed) * Math.pow(10.0, -kd);
  }
  const ffmc = Math.max(0, Math.min(101, (59.5 * (250.0 - m)) / (147.2 + m)));

  const kDmc = 1.894 * Math.max(0, tempC + 1.1) * (100.0 - rh) * 12.5 * 1e-4;
  const dmc = Math.max(1, prevDmc + kDmc);
  const vDc = 0.36 * Math.max(0, tempC + 2.8) + 3.2;
  const dc = Math.max(1, prevDc + 0.5 * vDc);

  const fW = Math.exp(0.05039 * windKmh);
  const fF = 91.9 * Math.exp(-0.1386 * m) * (1.0 + Math.pow(m, 5.31) / 4.93e7);
  const isi = 0.208 * fW * fF;

  let bui = 0;
  if (dmc <= 0.4 * dc) {
    bui = (0.8 * dmc * dc) / Math.max(dmc + 0.4 * dc, EPS);
  } else {
    bui =
      dmc -
      (1.0 - (0.8 * dc) / Math.max(dmc + 0.4 * dc, EPS)) *
        (0.92 + Math.pow(0.0114 * dmc, 1.7));
  }
  bui = Math.max(0.1, bui);

  const fD =
    bui <= 80.0
      ? 0.626 * Math.pow(bui, 0.809) + 2.0
      : 1000.0 / (25.0 + 108.64 * Math.exp(-0.0239 * bui));
  const bScale = 0.1 * isi * fD;
  const fwi =
    bScale <= 1.0
      ? bScale
      : Math.exp(2.72 * Math.pow(0.434 * Math.log(bScale), 0.647));
  const dsr = 0.0272 * Math.pow(fwi, 1.77);

  let dangerClass: CanadianFwiOutput['dangerClass'] = 'LOW';
  if (fwi >= 38) dangerClass = 'EXTREME';
  else if (fwi >= 22) dangerClass = 'VERY_HIGH';
  else if (fwi >= 12) dangerClass = 'HIGH';
  else if (fwi >= 5) dangerClass = 'MODERATE';

  return {
    ffmc: Number(ffmc.toFixed(1)),
    dmc: Number(dmc.toFixed(1)),
    dc: Number(dc.toFixed(1)),
    isi: Number(isi.toFixed(2)),
    bui: Number(bui.toFixed(1)),
    fwi: Number(fwi.toFixed(2)),
    dsr: Number(dsr.toFixed(2)),
    dangerClass,
  };
}

export function computeDataCenterNetZeroOffset(params: {
  dcItPowerKw: number;
  pue: number;
  gridIntensityGco2Kwh: number;
  totalRestoredAreaHa: number;
  monthlyIssuedVcuTonnes: number;
}): DataCenterNetZeroOffsetOutput {
  const {
    dcItPowerKw,
    pue,
    gridIntensityGco2Kwh,
    totalRestoredAreaHa,
    monthlyIssuedVcuTonnes,
  } = params;

  const dcFacilityPowerKw = Math.max(0, dcItPowerKw * Math.max(1.0, pue));
  const hoursPerMonth = 730;
  const dcMonthlyEnergyKwh = dcFacilityPowerKw * hoursPerMonth;
  const dcMonthlyEnergyMwh = dcMonthlyEnergyKwh / 1000;

  // Scope 2 Operational Emissions (tCO2e/month) = (kWh * gCO2/kWh) / 1e6
  const dcMonthlyScope2EmissionsTonnes = Math.max(
    EPS,
    (dcMonthlyEnergyKwh * Math.max(1, gridIntensityGco2Kwh)) / 1_000_000
  );

  const sciOffsetCoveragePct = (monthlyIssuedVcuTonnes / dcMonthlyScope2EmissionsTonnes) * 100;
  const netCarbonBalanceTonnesMonth = monthlyIssuedVcuTonnes - dcMonthlyScope2EmissionsTonnes;

  // 1 mature tropical native tree sequesters ~0.022 tCO2e/year (~0.001833 tCO2e/month)
  const matureTreeEquivalenceCount = Math.round(monthlyIssuedVcuTonnes / (0.022 / 12));

  const tonnesPerHaMonth =
    totalRestoredAreaHa > 0 ? monthlyIssuedVcuTonnes / totalRestoredAreaHa : 4.5;
  const hectaresRequiredFor100Pct =
    dcMonthlyScope2EmissionsTonnes / Math.max(tonnesPerHaMonth, EPS);

  let iso21031Status: DataCenterNetZeroOffsetOutput['iso21031Status'] =
    'PARTIAL_OFFSET_DEFICIT';
  if (sciOffsetCoveragePct >= 105) {
    iso21031Status = 'NET_NEGATIVE_SURPLUS';
  } else if (sciOffsetCoveragePct >= 99.5) {
    iso21031Status = 'CARBON_NEUTRAL_100';
  }

  return {
    dcFacilityPowerKw: Number(dcFacilityPowerKw.toFixed(1)),
    dcMonthlyEnergyMwh: Number(dcMonthlyEnergyMwh.toFixed(1)),
    dcMonthlyScope2EmissionsTonnes: Number(dcMonthlyScope2EmissionsTonnes.toFixed(2)),
    monthlyIssuedVcuTonnes: Number(monthlyIssuedVcuTonnes.toFixed(2)),
    sciOffsetCoveragePct: Number(sciOffsetCoveragePct.toFixed(1)),
    netCarbonBalanceTonnesMonth: Number(netCarbonBalanceTonnesMonth.toFixed(2)),
    matureTreeEquivalenceCount,
    hectaresRequiredFor100Pct: Number(hectaresRequiredFor100Pct.toFixed(1)),
    iso21031Status,
  };
}
