import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  FastForward,
  RotateCcw,
  Save,
  Eye,
  Grid3X3,
  Wind,
  Layers,
  Droplets,
  AlertCircle,
  Zap,
  Cpu,
  Activity,
} from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from 'recharts';
import { CFDPresetId, ColormapId, SolverScheme } from '@aether/shared-types';
import { PaintTool, useCFDStore } from '@/app/store/useCFDStore';
import { useOpsStore } from '@/app/store/useOpsStore';
import { analyzeReentrantCornerAndError } from '@/engines/cfd/lCornerSingularityEnrichment';
import {
  solveGeometricMultigridCycle,
  solveBiCGStabIlu0,
  evaluateSquareCylinderBreuerMetrics,
} from '@/engines/cfd/multigridKrylovSolver';
import {
  AshraeWaterClass,
  buildGb200CduModbusRegisterSnapshot,
} from '@/engines/cfd/cduLiquidCoolingModel';
import { CFDCanvasViewport } from './CFDCanvasViewport';
import { FormulaBarXRay } from './FormulaBarXRay';
import { VelocityMatricesDrawer } from './VelocityMatricesDrawer';

const PRESETS: Array<{ id: CFDPresetId; label: string; tag: string }> = [
  { id: 'dc-hall-b-live', label: 'Hall-B Live AI Cluster', tag: 'DC Twin' },
  { id: 'l-shape-conduction', label: 'L-Shape Plate (200°C/50°C)', tag: 'Ref 1FB67001' },
  { id: 'cavity-double-slip', label: 'Cavity Double Slip Wall', tag: 'Ref 1CE1F232' },
  { id: 'bluff-square-body', label: 'Flow Over Square Body', tag: 'Ref 7758CAD6' },
];

const PAINT_TOOLS: Array<{ id: PaintTool; label: string; color: string }> = [
  { id: 'INSPECT', label: 'Inspect X-Ray', color: '#22d3ee' },
  { id: 'SOLID_OBSTACLE', label: 'Solid Rack / Pillar', color: '#64748b' },
  { id: 'DIRICHLET_HOT', label: 'Hot Wall BC', color: '#ef4444' },
  { id: 'DIRICHLET_COLD', label: 'CRAC Cold BC', color: '#3b82f6' },
  { id: 'SYMMETRY_WALL', label: 'Symmetry (dφ/dn=0)', color: '#a855f7' },
  { id: 'HEAT_SOURCE', label: 'GPU Heat Source q̇', color: '#f97316' },
  { id: 'FLUID_ERASER', label: 'Fluid Eraser', color: '#10b981' },
];

export const CFDStudioPage: React.FC = () => {
  const {
    mesh,
    scalarField,
    iteration,
    residualL2,
    residualLInf,
    maxPeclet,
    maxFalseDiffusionRatio,
    converged,
    isSolving,
    activeStep,
    colormap,
    paintTool,
    layers,
    stats,
    residualHistory,
    loadPreset,
    setActiveStep,
    setColormap,
    setPaintTool,
    toggleLayer,
    setSolving,
    stepIterations,
    convergeNow,
    resetField,
    updatePhysics,
  } = useCFDStore();

  const saveSnapshot = useOpsStore((s) => s.saveCurrentCfdSnapshot);
  const ashrae = useOpsStore((s) => s.getDerivedAshrae());
  const cdu = useOpsStore((s) => s.getDerivedCdu());
  const { racks, ambientTempC, ambientHumidityPct, cduSecondaryFlowLpm, setCduParams } = useOpsStore();
  const [showVelocityDrawer, setShowVelocityDrawer] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [solverTier, setSolverTier] = useState<'Red-Black SOR' | 'GMG W-Cycle + BiCGSTAB-ILU(0)'>(
    'Red-Black SOR'
  );
  const [lastKrylovStats, setLastKrylovStats] = useState<{
    krylovIters: number;
    gmgResidualL2: number;
  } | null>(null);
  const [waterClass, setWaterClass] = useState<AshraeWaterClass>('W27');

  const handleRunGmgBiCGStab = () => {
    const nextField = new Float64Array(scalarField);
    const gmgRes = solveGeometricMultigridCycle(mesh, nextField, 'W_CYCLE', 4, 4);
    const krylovRes = solveBiCGStabIlu0(mesh, nextField, 80, mesh.physics.convergenceTol);
    useCFDStore.setState({ scalarField: nextField });
    stepIterations(1);
    setSolverTier('GMG W-Cycle + BiCGSTAB-ILU(0)');
    setLastKrylovStats({
      krylovIters: krylovRes.iterations,
      gmgResidualL2: Math.min(gmgRes.residualL2, krylovRes.residualL2),
    });
  };

  // Continuous 60fps iterative loop when user presses Auto-Solve
  useEffect(() => {
    if (!isSolving) return;
    let raf = 0;
    const loop = () => {
      stepIterations(8);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [isSolving, stepIterations]);

  const cornerDiagnostics = useMemo(
    () => analyzeReentrantCornerAndError(mesh, scalarField),
    [mesh, scalarField]
  );

  const breuerMetrics = useMemo(() => {
    const nu = Math.max(
      1e-5,
      (mesh.physics.conductivityOrGamma * 0.015) / Math.max(mesh.physics.densityRho, 0.1)
    );
    return evaluateSquareCylinderBreuerMetrics({
      obstacleCellsD: 6,
      channelHeightCellsH: mesh.rows,
      dxMeters: mesh.physics.dx,
      inletVelocityMs: mesh.physics.inletVelocityU,
      kinematicViscosityNu: nu,
    });
  }, [
    mesh.rows,
    mesh.physics.dx,
    mesh.physics.inletVelocityU,
    mesh.physics.conductivityOrGamma,
    mesh.physics.densityRho,
  ]);

  const modbusRegisters = useMemo(() => {
    const gb200 = racks.find((r) => r.gpuModel === 'GB200 NVL72');
    const liquidLoadKw = (gb200?.powerDrawKw ?? 128.4) * 0.82;
    const primarySupplyByClass: Record<AshraeWaterClass, number> = {
      W17: 15.0,
      W27: 18.0,
      W32: 24.0,
      W40: 31.0,
    };
    const targetSetpointByClass: Record<AshraeWaterClass, number> = {
      W17: 20.0,
      W27: 27.0,
      W32: 32.0,
      W40: 40.0,
    };
    return buildGb200CduModbusRegisterSnapshot(
      {
        itLiquidLoadKw: liquidLoadKw,
        primarySupplyTempC: primarySupplyByClass[waterClass],
        secondaryFlowLpm: cduSecondaryFlowLpm,
        roomAmbientTempC: ambientTempC,
        roomRelativeHumidityPct: ambientHumidityPct,
        hxEffectivenessEpsilon: 0.82,
      },
      waterClass,
      targetSetpointByClass[waterClass]
    );
  }, [racks, waterClass, cduSecondaryFlowLpm, ambientTempC, ambientHumidityPct]);

  const residualChartData = residualHistory.map((h) => ({
    iter: h.iter,
    logL2: Number(Math.log10(Math.max(h.l2, 1e-10)).toFixed(2)),
    logLInf: Number(Math.log10(Math.max(h.lInf, 1e-10)).toFixed(2)),
  }));

  return (
    <div className="space-y-4">
      {/* Header Stepper (@CFDbyHand 4 Steps) + Presets */}
      <div className="aether-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-extrabold">
              CFD Thermal &amp; Airflow Digital Twin Studio
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Solver FVM/FDM transparente em tempo real — clique em qualquer célula para inspecionar a fórmula exata e os vizinhos N/S/E/W.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {([1, 2, 3, 4] as const).map((step) => {
              const labels = {
                1: 'Step 1: Domain',
                2: 'Step 2: BCs & U,V',
                3: 'Step 3: Physics',
                4: 'Step 4: Solve!',
              };
              return (
                <button
                  key={step}
                  type="button"
                  onClick={() => setActiveStep(step)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    activeStep === step
                      ? 'bg-[var(--accent)] text-[var(--text-on-accent)] shadow'
                      : 'aether-recessed opacity-75 hover:opacity-100'
                  }`}
                >
                  {labels[step]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Presets Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => {
              const active = mesh.presetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => loadPreset(p.id, true)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] hover:border-[var(--accent)]/50'
                  }`}
                >
                  <span>{p.label}</span>
                  <span className="rounded bg-black/20 px-1.5 py-0.5 font-mono-tabular text-[10px]">
                    {p.tag}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSolving(!isSolving)}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow hover:brightness-110"
            >
              {isSolving ? <Pause size={13} /> : <Play size={13} />}
              {isSolving ? 'Pause' : 'Auto-Solve'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSolverTier('Red-Black SOR');
                stepIterations(1);
              }}
              className="aether-recessed flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold"
              title="Avançar 1 iteração (Red-Black SOR)"
            >
              <SkipForward size={13} /> x1
            </button>
            <button
              type="button"
              onClick={() => {
                setSolverTier('Red-Black SOR');
                convergeNow(45);
              }}
              className="aether-recessed flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold"
              title="Convergir completamente agora (Red-Black SOR)"
            >
              <FastForward size={13} /> Converge
            </button>
            <button
              type="button"
              onClick={handleRunGmgBiCGStab}
              className="flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-300 shadow hover:bg-cyan-500/25"
              title="Executar acelerador Multigrid Geométrico W-Cycle + Krylov BiCGSTAB-ILU(0)"
            >
              <Zap size={13} className="text-cyan-400" /> GMG W-Cycle + BiCGSTAB-ILU(0)
            </button>
            <button
              type="button"
              onClick={() => {
                setSolverTier('Red-Black SOR');
                setLastKrylovStats(null);
                resetField();
              }}
              className="aether-recessed flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold"
            >
              <RotateCcw size={13} /> Reset
            </button>
            <button
              type="button"
              onClick={() => {
                saveSnapshot(`Snapshot ${mesh.presetId} #${iteration}`);
                setSavedToast(true);
                setTimeout(() => setSavedToast(false), 2000);
              }}
              className="aether-recessed flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-cyan-400"
            >
              <Save size={13} /> {savedToast ? 'Saved!' : 'Snapshot'}
            </button>
          </div>
        </div>
      </div>

      {/* Formula Bar X-Ray (@CFDbyHand) */}
      <FormulaBarXRay />

      {/* Main Viewport + Physics Inspector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="aether-card space-y-3 p-4 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {PAINT_TOOLS.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setPaintTool(tool.id)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                    paintTool === tool.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] opacity-75 hover:opacity-100'
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: tool.color }} />
                  {tool.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-[11px]">
              <Layers size={13} className="opacity-60" />
              <select
                value={colormap}
                onChange={(e) => setColormap(e.target.value as ColormapId)}
                className="aether-recessed px-2 py-1 font-mono-tabular text-[11px] outline-none"
              >
                <option value="thermal">Thermal (G→Y→R)</option>
                <option value="diverging-rdwhbu">Diverging (Rd-Wh-Bu)</option>
                <option value="viridis">Viridis (OKLCH)</option>
                <option value="inferno">Inferno</option>
              </select>
            </div>
          </div>

          <CFDCanvasViewport />

          {/* Layer toggles & Excel Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['heatmap', 'Heatmap', Eye],
                  ['numericGrid', 'Values Grid', Grid3X3],
                  ['velocityVectors', 'Vectors U,V', Wind],
                  ['streamlines', 'Streamlines', Wind],
                  ['stencilHighlight', 'Stencil N/S/E/W', Layers],
                  ['kellyErrorOverlay', 'Kelly / r^(2/3) Error', AlertCircle],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleLayer(key)}
                  className={`rounded-lg px-2 py-1 font-semibold transition ${
                    layers[key]
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border border-[var(--border-subtle)] opacity-60'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowVelocityDrawer((v) => !v)}
                className="rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-2.5 py-1 font-semibold text-cyan-400"
              >
                {showVelocityDrawer ? 'Ocultar Matrizes U/V' : 'Editar Matrizes U & V'}
              </button>
            </div>

            <div className="font-mono-tabular flex flex-wrap gap-3 opacity-80">
              <span>Count: <strong>{stats.activeCount}</strong></span>
              <span>Min: <strong>{stats.min.toFixed(2)}</strong></span>
              <span>Mean: <strong>{stats.mean.toFixed(2)}</strong></span>
              <span>Max: <strong>{stats.max.toFixed(2)}</strong></span>
              <span>Flux Err: <strong>{stats.globalFluxImbalancePct.toFixed(3)}%</strong></span>
            </div>
          </div>
        </div>

        {/* Right Physics, ASHRAE TC 9.9 & CDU Liquid Cooling Inspector */}
        <div className="space-y-4 xl:col-span-4">
          <div className="aether-card space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold">Physics &amp; Discretization Kernel</h3>
              <span
                className={`rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-bold ${
                  converged ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'
                }`}
              >
                {converged ? 'CONVERGED' : `ITER #${iteration}`}
              </span>
            </div>

            <div className="aether-recessed flex flex-wrap items-center justify-between gap-2 p-2.5 text-[11px]">
              <div>
                <div className="text-[10px] uppercase tracking-wider opacity-65">Active Solver Tier</div>
                <div className="font-mono-tabular font-bold text-cyan-400">{solverTier}</div>
                {lastKrylovStats && (
                  <div className="font-mono-tabular text-[10px] opacity-75">
                    Krylov Passes: {lastKrylovStats.krylovIters} · L₂={lastKrylovStats.gmgResidualL2.toExponential(2)}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleRunGmgBiCGStab}
                className="flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1.5 font-mono-tabular text-[10px] font-bold text-cyan-300 transition hover:bg-cyan-500/30"
              >
                <Zap size={12} /> GMG W-Cycle + BiCGSTAB-ILU(0)
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-semibold opacity-75">
                  Convective-Diffusive Scheme (Patankar / TVD)
                </label>
                <select
                  value={mesh.physics.scheme}
                  onChange={(e) => updatePhysics({ scheme: e.target.value as SolverScheme })}
                  className="aether-recessed w-full px-2.5 py-1.5 font-mono-tabular text-xs outline-none"
                >
                  <option value="LAPLACE_DIFFUSION">Pure Diffusion Laplace (1FB67001)</option>
                  <option value="FVM_UPWIND">FVM First-Order Upwind MAX (1CE1F232)</option>
                  <option value="FVM_HYBRID">FVM Hybrid Spalding</option>
                  <option value="FVM_POWER_LAW">FVM Power-Law Patankar (1980)</option>
                  <option value="TVD_QUICK">TVD QUICK (Leonard 1979)</option>
                  <option value="TVD_SUPERBEE">TVD Superbee (Wake Sharpness)</option>
                  <option value="TVD_VAN_LEER">TVD Van Leer Limiter</option>
                </select>
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span>Diffusivity / Conductivity (k / Γ)</span>
                  <span className="font-mono-tabular font-bold">{mesh.physics.conductivityOrGamma.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="15"
                  step="0.05"
                  value={mesh.physics.conductivityOrGamma}
                  onChange={(e) => updatePhysics({ conductivityOrGamma: parseFloat(e.target.value) })}
                  className="w-full accent-[var(--accent)]"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span>CRAC / Inlet Velocity U (m/s)</span>
                  <span className="font-mono-tabular font-bold">{mesh.physics.inletVelocityU.toFixed(2)} m/s</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="3.0"
                  step="0.05"
                  value={mesh.physics.inletVelocityU}
                  onChange={(e) => updatePhysics({ inletVelocityU: parseFloat(e.target.value) })}
                  className="w-full accent-[var(--accent)]"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span>SOR Relaxation Factor ω</span>
                  <span className="font-mono-tabular font-bold">{mesh.physics.relaxationOmega.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="1.85"
                  step="0.05"
                  value={mesh.physics.relaxationOmega}
                  onChange={(e) => updatePhysics({ relaxationOmega: parseFloat(e.target.value) })}
                  className="w-full accent-[var(--accent)]"
                />
              </div>

              {maxFalseDiffusionRatio > 0.35 && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-2 text-[11px] text-amber-300">
                  <strong>Falsa Difusão Oblíqua ({(maxFalseDiffusionRatio * 100).toFixed(0)}%):</strong>{' '}
                  Alterne para <code>TVD_QUICK</code> ou <code>TVD_SUPERBEE</code> para preservar a nitidez da esteira.
                </div>
              )}

              {cornerDiagnostics.length > 0 && (
                <div className="rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/10 p-2 font-mono-tabular text-[11px]">
                  <div>
                    <strong>Grisvard r^(2/3) Corner:</strong> R{cornerDiagnostics[0].cornerRow},C
                    {cornerDiagnostics[0].cornerCol}
                  </div>
                  <div className="opacity-80">
                    c₁ = {cornerDiagnostics[0].stressIntensityC1.toFixed(2)} · Flux ≈{' '}
                    {cornerDiagnostics[0].peakFluxEstimateWm2.toFixed(0)} W/m²
                  </div>
                </div>
              )}

              {mesh.presetId === 'bluff-square-body' && (
                <div className="space-y-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/10 p-2.5 font-mono-tabular text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 font-bold text-cyan-300">
                      <Activity size={13} /> Breuer et al. (2000) Square Cylinder Wake &amp; Strouhal Diagnostics
                    </span>
                    <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] text-cyan-400">
                      Ref 7758CAD6
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
                    <div className="aether-recessed px-2 py-1">
                      <span className="opacity-70">Blockage B = D/H:</span>{' '}
                      <strong className="text-cyan-300">{breuerMetrics.blockageRatioB.toFixed(3)}</strong>
                    </div>
                    <div className="aether-recessed px-2 py-1">
                      <span className="opacity-70">Reynolds Re:</span>{' '}
                      <strong className="text-cyan-300">{breuerMetrics.reynoldsNumber.toFixed(1)}</strong>
                    </div>
                    <div className="aether-recessed px-2 py-1">
                      <span className="opacity-70">Strouhal St = fD/U∞:</span>{' '}
                      <strong className="text-emerald-400">{breuerMetrics.strouhalNumber.toFixed(4)}</strong>
                    </div>
                    <div className="aether-recessed px-2 py-1">
                      <span className="opacity-70">Vortex Shedding:</span>{' '}
                      <strong className="text-amber-300">{breuerMetrics.sheddingFrequencyHz.toFixed(2)} Hz</strong>
                    </div>
                    <div className="aether-recessed col-span-2 flex items-center justify-between px-2 py-1">
                      <span className="opacity-70">Mean Drag C_D (Confined):</span>
                      <strong className="text-rose-300">
                        C_D = {breuerMetrics.meanDragCoeffCd.toFixed(3)} ·{' '}
                        {breuerMetrics.vortexSheddingActive ? 'Kármán Street Active' : 'Steady Wake'}
                      </strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ASHRAE TC 9.9 + Liquid Cooling CDU GB200 Dew-Point Guard */}
          <div className="aether-card space-y-2.5 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-display text-sm font-bold">
                <Droplets size={15} className="text-cyan-400" /> ASHRAE TC 9.9 &amp; CDU Dew-Point
              </h3>
              <span className="font-mono-tabular text-[10px] font-bold text-emerald-400">
                PUE {ashrae.pue.toFixed(3)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono-tabular text-xs">
              <div className="aether-recessed p-2 text-center">
                <div className="text-[10px] opacity-65">RCI_HI</div>
                <div className="font-bold text-emerald-400">{ashrae.rciHiPct.toFixed(1)}%</div>
              </div>
              <div className="aether-recessed p-2 text-center">
                <div className="text-[10px] opacity-65">RTI</div>
                <div className="font-bold text-amber-400">{ashrae.rtiPct.toFixed(1)}%</div>
              </div>
              <div className="aether-recessed p-2 text-center">
                <div className="text-[10px] opacity-65">SHI / RHI</div>
                <div className="font-bold">{ashrae.shi.toFixed(2)}/{ashrae.rhi.toFixed(2)}</div>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2 text-[11px]">
              <div className="flex justify-between font-mono-tabular">
                <span>GB200 CDU Supply / Dew Point</span>
                <span className={cdu.condensationRisk ? 'font-bold text-rose-400' : 'font-bold text-cyan-400'}>
                  {cdu.computedSupplyTempC.toFixed(1)}°C / DP {cdu.dewPointC.toFixed(1)}°C
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-24 opacity-70">RH {ambientHumidityPct}%</span>
                <input
                  type="range"
                  min="25"
                  max="80"
                  value={ambientHumidityPct}
                  onChange={(e) => setCduParams({ ambientHumidityPct: Number(e.target.value) })}
                  className="flex-1 accent-cyan-400"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="w-24 opacity-70">Flow {cduSecondaryFlowLpm} LPM</span>
                <input
                  type="range"
                  min="90"
                  max="240"
                  value={cduSecondaryFlowLpm}
                  onChange={(e) => setCduParams({ cduSecondaryFlowLpm: Number(e.target.value) })}
                  className="flex-1 accent-cyan-400"
                />
              </div>

              {/* ASHRAE Water Class Selector (W17, W27, W32, W40) */}
              <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold opacity-75">ASHRAE Liquid Cooling Water Class</span>
                  <span className="font-mono-tabular font-bold text-cyan-400">
                    Class {waterClass} (Enum {modbusRegisters.reg30003AshraeWaterClassEnum})
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['W17', 'W27', 'W32', 'W40'] as const).map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => setWaterClass(cls)}
                      className={`rounded-lg border py-1 font-mono-tabular text-[11px] font-bold transition ${
                        waterClass === cls
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                          : 'border-[var(--border-subtle)] opacity-70 hover:opacity-100'
                      }`}
                    >
                      {cls}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Modbus TCP Register Map (30001-40005) */}
              <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="flex items-center gap-1 font-semibold opacity-80">
                    <Cpu size={12} className="text-cyan-400" /> GB200 NVL72 Modbus TCP Register Map (30001–40005)
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold ${
                      modbusRegisters.reg30001OperationalState === 2
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-rose-500/20 text-rose-400'
                    }`}
                  >
                    {modbusRegisters.reg30001OperationalState === 2 ? '2: RUN_NOMINAL' : '3: ALARM'}
                  </span>
                </div>

                <div className="aether-recessed max-h-44 overflow-y-auto p-1.5 font-mono-tabular text-[10px]">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[9px] opacity-60">
                        <th className="pb-1">Reg</th>
                        <th className="pb-1">Signal / Description</th>
                        <th className="pb-1 text-right">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]/40">
                      <tr>
                        <td className="py-0.5 text-cyan-400">30001</td>
                        <td className="py-0.5">Operational State</td>
                        <td className="py-0.5 text-right font-bold">{modbusRegisters.reg30001OperationalState}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-cyan-400">30003</td>
                        <td className="py-0.5">ASHRAE Water Class</td>
                        <td className="py-0.5 text-right font-bold">W{modbusRegisters.reg30003AshraeWaterClassEnum}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-cyan-400">30101</td>
                        <td className="py-0.5">TCS Supply Temp</td>
                        <td className="py-0.5 text-right font-bold">{modbusRegisters.reg30101TcsSupplyTempC.toFixed(2)} °C</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-cyan-400">30103</td>
                        <td className="py-0.5">TCS Return Temp</td>
                        <td className="py-0.5 text-right font-bold">{modbusRegisters.reg30103TcsReturnTempC.toFixed(2)} °C</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-cyan-400">30105</td>
                        <td className="py-0.5">TCS PG25 Flow Rate</td>
                        <td className="py-0.5 text-right font-bold">{modbusRegisters.reg30105TcsFlowLpm.toFixed(1)} LPM</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-cyan-400">30111</td>
                        <td className="py-0.5">72 Cold-Plate ΔP</td>
                        <td className="py-0.5 text-right font-bold">{modbusRegisters.reg30111ColdPlateDeltaPKpa.toFixed(2)} kPa</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-cyan-400">30201</td>
                        <td className="py-0.5">FWS Primary Supply</td>
                        <td className="py-0.5 text-right font-bold">{modbusRegisters.reg30201FwsPrimarySupplyTempC.toFixed(2)} °C</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-cyan-400">30207</td>
                        <td className="py-0.5">Heat Rejection Load</td>
                        <td className="py-0.5 text-right font-bold">{modbusRegisters.reg30207HeatRejectionKw.toFixed(2)} kW</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-amber-400">40001</td>
                        <td className="py-0.5">TCS Supply Setpoint</td>
                        <td className="py-0.5 text-right font-bold">{modbusRegisters.reg40001TcsSupplySetpointC.toFixed(2)} °C</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-amber-400">40005</td>
                        <td className="py-0.5">FWS Primary Valve</td>
                        <td className="py-0.5 text-right font-bold">{modbusRegisters.reg40005FwsValveOpeningPct.toFixed(1)} %</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* Convergence Log10 Residual Chart */}
          <div className="aether-card p-4">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-display font-bold">Log₁₀ Residual History</span>
              <span className="font-mono-tabular text-[11px] opacity-75">
                L₂={residualL2.toExponential(1)} · L∞={residualLInf.toExponential(1)} · Pe={maxPeclet.toFixed(2)}
              </span>
            </div>
            <div className="h-28 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={residualChartData}>
                  <XAxis dataKey="iter" tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.4} />
                  <YAxis tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.4} domain={[-8, 1]} />
                  <Tooltip
                    contentStyle={{
                      background: '#0f172a',
                      border: '1px solid rgba(148,163,184,0.3)',
                      borderRadius: 10,
                      fontSize: 11,
                    }}
                  />
                  <Line type="monotone" dataKey="logL2" stroke="#22d3ee" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="logLInf" stroke="#ff5d4d" strokeWidth={1.6} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {showVelocityDrawer && <VelocityMatricesDrawer />}
    </div>
  );
};
