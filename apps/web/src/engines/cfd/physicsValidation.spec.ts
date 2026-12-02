import { describe, expect, it } from 'vitest';
import { CellKind } from '@aether/shared-types';
import {
  createBluffSquareBodyPreset,
  createCavityDoubleSlipPreset,
  createLShapeConductionPreset,
  initializeScalarField,
} from './presets';
import { stepRedBlackSOR } from './cfdTsFallback';
import { buildCellInspection } from './formulaInspector';
import { analyzeReentrantCornerAndError } from './lCornerSingularityEnrichment';
import { ReactiveSpreadsheetEngine } from './ReactiveSpreadsheetEngine';
import { computeAshraeThermalIndices } from './ashraeMetrics';
import {
  buildGb200CduModbusRegisterSnapshot,
  computeDewPointMagnus,
  solveCduSteadyState,
} from './cduLiquidCoolingModel';
import {
  evaluateSquareCylinderBreuerMetrics,
  solveBiCGStabIlu0,
  solveGeometricMultigridCycle,
} from './multigridKrylovSolver';
import {
  computeCanadianForestFwi,
  computeChave2014VerraCarbon,
  computeFao56PenmanMonteithIrrigation,
  computeSentinel2SpectralIndices,
} from '../eco/silvaeGeoCarbonEngine';
import { projectConstellationPoint3D } from '../../features/crew/CrewWorkforceOsPage';
import { computeBlobSquishHeight } from '../../components/primitives/BlobTabs';
import {
  computeSwitchboardTokenFinOps,
  generateJackDotFloor,
  sampleCubicBezierEdge,
} from '../ai/switchboardAgentGraphEngine';

describe('AETHERFLOW Scientific CFD & Data Center Physics Validation Suite', () => {
  it('Benchmark 1 (Ref 1FB67001): L-Shape 2D Steady Conduction converges monotonically with flux conservation', () => {
    const mesh = createLShapeConductionPreset(1);
    const phi = initializeScalarField(mesh);
    const res = stepRedBlackSOR(mesh, phi, 800);

    expect(res.maxDelta).toBeLessThan(1e-7);
    expect(res.stats.min).toBeGreaterThanOrEqual(0);
    expect(res.stats.max).toBeLessThanOrEqual(200);
    // Warm left column gradient & cold bottom-right corner
    const nearWarmWall = phi[6 * mesh.cols + 1];
    const nearColdCorner = phi[10 * mesh.cols + 10];
    expect(nearWarmWall).toBeGreaterThan(155);
    expect(nearColdCorner).toBeLessThan(15);
    expect(res.stats.globalFluxImbalancePct).toBeLessThan(0.5);

    // Grisvard r^(2/3) re-entrant corner detector finds the L notch
    const corners = analyzeReentrantCornerAndError(mesh, phi);
    expect(corners.length).toBeGreaterThanOrEqual(1);
    expect(corners[0].peakFluxEstimateWm2).toBeGreaterThan(0);
  });

  it('Benchmark 2 (Ref 1CE1F232): Double Slip Cavity Upwind FVM satisfies Scarborough boundedness [0,1]', () => {
    const mesh = createCavityDoubleSlipPreset();
    const phi = initializeScalarField(mesh);
    const res = stepRedBlackSOR(mesh, phi, 600);

    expect(res.stats.activeCount).toBe(256); // 16x16 interior cells
    expect(res.maxDelta).toBeLessThan(1e-5);
    for (let i = 0; i < phi.length; i++) {
      if (mesh.kindGrid[i] === CellKind.FLUID_INTERIOR) {
        expect(phi[i]).toBeGreaterThanOrEqual(-1e-9);
        expect(phi[i]).toBeLessThanOrEqual(1 + 1e-9);
      }
    }

    // Formula Inspector detects 2*D half-cell wall factor on cell (1,1)
    const insp = buildCellInspection(mesh, phi, 1, 1);
    expect(insp.excelFormulaColored).toContain('2*$D$');
    expect(insp.excelFormulaColored).toContain('MAX(');
  });

  it('Benchmark 3 (Ref 7758CAD6): Flow Over Square Body forms bounded downstream shadow wake', () => {
    const mesh = createBluffSquareBodyPreset();
    const phi = initializeScalarField(mesh);
    const res = stepRedBlackSOR(mesh, phi, 900);

    expect(res.maxDelta).toBeLessThan(1e-5);
    expect(res.stats.min).toBeGreaterThanOrEqual(-1e-9);
    expect(res.stats.max).toBeLessThanOrEqual(1 + 1e-9);

    // Upstream of square body is near 1.0; immediately downstream in wake is < 0.35
    const upstream = phi[11 * mesh.cols + 3];
    const wakeDownstream = phi[11 * mesh.cols + 15];
    expect(upstream).toBeGreaterThan(0.75);
    expect(wakeDownstream).toBeLessThan(0.35);
  });

  it('ReactiveSpreadsheetEngine (Tarjan SCC + DAG + Gauss-Seidel) solves circular CFD stencil accurately', () => {
    const sheet = new ReactiveSpreadsheetEngine();
    sheet.setLiteral('A2', 200);
    sheet.setLiteral('D2', 0);
    sheet.setLiteral('B1', 0);
    sheet.setLiteral('C1', 0);
    sheet.setLiteral('B3', 0);
    sheet.setLiteral('C3', 0);
    // Two circularly dependent interior cells B2 <-> C2
    sheet.setFormula('B2', '=(A2 + C2 + B1 + B3) / 4');
    sheet.setFormula('C2', '=(B2 + D2 + C1 + C3) / 4');

    const report = sheet.recalculate(500, 1e-8, 1.0);
    expect(report.converged).toBe(true);
    expect(report.totalCyclicSccs).toBe(1);
    // Exact analytical solution: 4*B2 - C2 = 200 and 4*C2 - B2 = 0 => B2 = 800/15 = 53.3333, C2 = 200/15 = 13.3333
    expect(sheet.getValue('B2')).toBeCloseTo(800 / 15, 4);
    expect(sheet.getValue('C2')).toBeCloseTo(200 / 15, 4);
  });

  it('ASHRAE TC 9.9 (RCI_HI/RTI/SHI) & CDU Dew-Point Magnus-Tetens Guard compute valid physical bounds', () => {
    const indices = computeAshraeThermalIndices(
      [
        { rackId: 'A1', intakeTempC: 22, exhaustTempC: 36, powerKw: 40 },
        { rackId: 'B14', intakeTempC: 29, exhaustTempC: 48, powerKw: 64 },
      ],
      18,
      40,
      20,
      100,
      'A2'
    );
    expect(indices.rciHiPct).toBeLessThan(100);
    expect(indices.rciHiPct).toBeGreaterThan(80);
    expect(indices.shi + indices.rhi).toBeCloseTo(1.0, 6);
    expect(indices.pue).toBeGreaterThan(1.0);

    const dp = computeDewPointMagnus(25, 50);
    expect(dp).toBeGreaterThan(13.5);
    expect(dp).toBeLessThan(14.5);

    const cdu = solveCduSteadyState(
      {
        itLiquidLoadKw: 108,
        primarySupplyTempC: 18,
        secondaryFlowLpm: 165,
        roomAmbientTempC: 25,
        roomRelativeHumidityPct: 50,
        hxEffectivenessEpsilon: 0.82,
      },
      32
    );
    expect(cdu.condensationRisk).toBe(false);
    expect(cdu.computedReturnTempC).toBeGreaterThan(cdu.computedSupplyTempC);

    const modbus = buildGb200CduModbusRegisterSnapshot(
      {
        itLiquidLoadKw: 124.0,
        primarySupplyTempC: 22.0,
        secondaryFlowLpm: 170.0,
        roomAmbientTempC: 24.0,
        roomRelativeHumidityPct: 48.0,
        hxEffectivenessEpsilon: 0.82,
      },
      'W27',
      32.0
    );
    expect(modbus.reg30001OperationalState).toBe(2);
    expect(modbus.reg30003AshraeWaterClassEnum).toBe(27);
    expect(modbus.reg30111ColdPlateDeltaPKpa).toBeGreaterThan(30);
  });

  it('Volume 9 (Ref 789D8A74): Silvae Sentinel-2 NDVI, FAO-56 Penman-Monteith, Chave (2014) & Canadian FWI validate', () => {
    const spec = computeSentinel2SpectralIndices({
      b02Blue: 0.06,
      b03Green: 0.09,
      b04Red: 0.13,
      b08Nir: 0.31,
      b8aNarrowNir: 0.32,
      b11Swir1: 0.28,
      b12Swir2: 0.22,
    });
    expect(spec.ndvi).toBeCloseTo(0.4091, 3);
    expect(spec.vigorClass).toBe('LOW_VIGOR_STRESSED');

    const fao = computeFao56PenmanMonteithIrrigation({
      tempMeanC: 29.4,
      relHumidityPct: 38,
      wind2mMs: 3.1,
      netRadiationMjM2Day: 19.8,
      ndvi: spec.ndvi,
      soilMoistureVolPct: 19,
      areaHa: 18,
      activeDripLines: 3,
      totalDripLines: 4,
    });
    expect(fao.stressAlert).toBe(true);
    expect(fao.ksWaterStress).toBeCloseTo(0.505, 2);
    expect(fao.netIrrigationRequiredMm).toBeGreaterThan(50);

    const verra = computeChave2014VerraCarbon({
      plotId: 'plot-07',
      areaHa: 18,
      treesPerHa: 1660,
      survivalRatePct: 82,
      meanWoodDensityGcm3: 0.62,
      meanDbhCm: 12.5,
      meanHeightM: 8.4,
    });
    expect(verra.survivingTreesCount).toBe(24502);
    expect(verra.netIssuableVcuTonnes).toBeGreaterThan(1500);

    const fwi = computeCanadianForestFwi({
      tempC: 31,
      relHumidityPct: 34,
      windKmh: 16,
      rain24hMm: 0,
      prevFfmc: 89.5,
      prevDmc: 46,
      prevDc: 310,
    });
    expect(fwi.fwi).toBeGreaterThan(15);
    expect(['HIGH', 'VERY_HIGH', 'EXTREME']).toContain(fwi.dangerClass);
  });

  it('Volume 11: BiCGSTAB + ILU(0), Geometric Multigrid, Breuer Strouhal & Anderson Acceleration converge', () => {
    const mesh = createLShapeConductionPreset(1);
    const phi = initializeScalarField(mesh);
    const gmg = solveGeometricMultigridCycle(mesh, phi, 'W_CYCLE', 4, 4);
    expect(gmg.residualL2).toBeLessThan(1e-2);

    const bicg = solveBiCGStabIlu0(mesh, phi, 80, 1e-6);
    expect(bicg.residualL2).toBeLessThan(1e-5);

    const breuer = evaluateSquareCylinderBreuerMetrics({
      obstacleCellsD: 6,
      channelHeightCellsH: 24,
      dxMeters: 0.05,
      inletVelocityMs: 1.0,
      kinematicViscosityNu: 0.002,
    });
    expect(breuer.blockageRatioB).toBeCloseTo(0.25, 4);
    expect(breuer.vortexSheddingActive).toBe(true);
    expect(breuer.strouhalNumber).toBeGreaterThan(0.12);

    const sheet = new ReactiveSpreadsheetEngine();
    sheet.setLiteral('A2', 200);
    sheet.setLiteral('D2', 0);
    sheet.setLiteral('B1', 0);
    sheet.setLiteral('C1', 0);
    sheet.setLiteral('B3', 0);
    sheet.setLiteral('C3', 0);
    sheet.setFormula('B2', '=(A2 + C2 + B1 + B3) / 4');
    sheet.setFormula('C2', '=(B2 + D2 + C1 + C3) / 4');
    const aa = sheet.recalculateAndersonAccelerated(200, 1e-8);
    expect(aa.converged).toBe(true);
    expect(sheet.getValue('B2')).toBeCloseTo(800 / 15, 4);
  });

  it('Volume 12 (Ref 36C3365A): Crew 3D Euler-Perspective Constellation Projection preserves depth scaling k = F / (z2 + CAM)', () => {
    const near = projectConstellationPoint3D(0.4, -0.2, -0.5, 0.3, 0.2, 800, 400, 2.4, 3.2);
    const far = projectConstellationPoint3D(0.4, -0.2, 0.8, 0.3, 0.2, 800, 400, 2.4, 3.2);
    expect(Number.isFinite(near.x)).toBe(true);
    expect(Number.isFinite(near.cy)).toBe(true);
    expect(near.k).toBeGreaterThan(far.k);
  });

  it('Volume 13 (Refs 6EE7C708 & 588054E4): Switchboard Cubic-Bezier AgentGraph & Kanbo Poisson-Squish BlobTabs validate', () => {
    const pts = sampleCubicBezierEdge(10, 20, 50, 20, 50, 80, 90, 80, 16);
    expect(pts.length).toBe(34);
    expect(pts[0]).toBeCloseTo(10, 6);
    expect(pts[1]).toBeCloseTo(20, 6);
    expect(pts[32]).toBeCloseTo(90, 6);
    expect(pts[33]).toBeCloseTo(80, 6);

    const floor = generateJackDotFloor(240, 160, 24);
    expect(floor.length).toBeGreaterThan(10);

    const finops = computeSwitchboardTokenFinOps({
      inputTokensM: 520,
      cachedTokensM: 325,
      outputTokensM: 73.5,
      reasoningTokensM: 20,
    });
    expect(finops.totalTokensM).toBeCloseTo(938.5, 1);
    expect(finops.cacheHitRatePct).toBeGreaterThan(35);

    const hRest = computeBlobSquishHeight(80, 80, 34);
    const hStretched = computeBlobSquishHeight(200, 80, 34);
    expect(hRest).toBeCloseTo(34, 4);
    expect(hStretched).toBeLessThan(34);
    expect(hStretched).toBeGreaterThanOrEqual(34 * 0.65);
  });
});
