import React, { useEffect, useMemo, useRef } from 'react';
import {
  CellKind,
  CFDMeshConfig,
  ChangeModerationRequest,
  ColormapId,
} from '@aether/shared-types';
import { BatchStepResult, stepRedBlackSOR } from '@/engines/cfd/cfdTsFallback';
import { sampleColormapRgb } from '@/engines/cfd/colormaps';
import { createPresetById, initializeScalarField } from '@/engines/cfd/presets';
import { solveDivergenceFreeVelocityField } from '@/engines/cfd/velocityProjection';

export interface MiniCFDBeforeAfterCanvasProps {
  cr: ChangeModerationRequest;
  colormap?: ColormapId;
  iterations?: number;
  heightClassName?: string;
}

interface SimulatedScenario {
  beforeMesh: CFDMeshConfig;
  afterMesh: CFDMeshConfig;
  beforeField: Float64Array;
  afterField: Float64Array;
  beforeResult: BatchStepResult;
  afterResult: BatchStepResult;
  minVal: number;
  maxVal: number;
}

function buildAfterMesh(baseMesh: CFDMeshConfig, cr: ChangeModerationRequest): CFDMeshConfig {
  const kindGrid = new Uint8Array(baseMesh.kindGrid);
  const fixedValues = new Float64Array(baseMesh.fixedValues);
  const heatSourceQ = new Float64Array(baseMesh.heatSourceQ);
  let uVelocity = new Float64Array(baseMesh.uVelocity);
  let vVelocity = new Float64Array(baseMesh.vVelocity);

  const hasPresetHeat = heatSourceQ.some((q) => Math.abs(q) > 1e-6);
  if (cr.deltaHeatKw !== 0) {
    if (hasPresetHeat) {
      const heatScale = Math.max(0.25, 1 + cr.deltaHeatKw / 45);
      for (let i = 0; i < heatSourceQ.length; i++) {
        heatSourceQ[i] *= heatScale;
      }
    } else {
      const distributedDelta = cr.deltaHeatKw * 0.08;
      for (let i = 0; i < heatSourceQ.length; i++) {
        if (kindGrid[i] === CellKind.FLUID_INTERIOR) {
          heatSourceQ[i] += distributedDelta;
        }
      }
    }
  }

  // Aerodynamic splitter baffle behind square pillar when evaluating AIRFLOW_BAFFLE CRs
  if (cr.category === 'AIRFLOW_BAFFLE' && baseMesh.presetId === 'bluff-square-body') {
    for (let r = 11; r <= 12; r++) {
      for (let c = 14; c <= 17; c++) {
        const idx = r * baseMesh.cols + c;
        if (idx < kindGrid.length) {
          kindGrid[idx] = CellKind.SOLID_DIRICHLET;
          fixedValues[idx] = 0.0;
          uVelocity[idx] = 0;
          vVelocity[idx] = 0;
        }
      }
    }
  }

  const baseU = baseMesh.physics.inletVelocityU;
  const nextU = baseU > 0 ? Math.max(0.1, baseU + cr.deltaInletU) : baseU;

  const afterMesh: CFDMeshConfig = {
    ...baseMesh,
    kindGrid,
    fixedValues,
    heatSourceQ,
    uVelocity,
    vVelocity,
    physics: {
      ...baseMesh.physics,
      inletVelocityU: nextU,
    },
  };

  if (baseMesh.presetId === 'cavity-double-slip' && baseU > 0 && cr.deltaInletU !== 0) {
    const ratio = nextU / baseU;
    for (let i = 0; i < uVelocity.length; i++) {
      uVelocity[i] *= ratio;
      vVelocity[i] *= ratio;
    }
  } else if (
    nextU > 0 &&
    (cr.deltaInletU !== 0 || cr.category === 'AIRFLOW_BAFFLE')
  ) {
    const projected = solveDivergenceFreeVelocityField(afterMesh, nextU, 75);
    afterMesh.uVelocity = projected.uVelocity;
    afterMesh.vVelocity = projected.vVelocity;
  }

  return afterMesh;
}

function computeSharedRange(
  beforeMesh: CFDMeshConfig,
  beforeField: Float64Array,
  afterMesh: CFDMeshConfig,
  afterField: Float64Array
): { minVal: number; maxVal: number } {
  let minVal = Infinity;
  let maxVal = -Infinity;

  const scan = (mesh: CFDMeshConfig, field: Float64Array) => {
    for (let i = 0; i < field.length; i++) {
      const k = mesh.kindGrid[i] as CellKind;
      if (k === CellKind.VOID_MASK) continue;
      const v = field[i];
      if (!Number.isFinite(v)) continue;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
  };

  scan(beforeMesh, beforeField);
  scan(afterMesh, afterField);

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    return { minVal: 0, maxVal: 1 };
  }
  return { minVal, maxVal };
}

function renderFieldToCanvas(
  canvas: HTMLCanvasElement,
  mesh: CFDMeshConfig,
  field: Float64Array,
  minVal: number,
  maxVal: number,
  colormap: ColormapId
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const displayW = canvas.clientWidth || 160;
  const displayH = canvas.clientHeight || 96;
  const targetW = Math.max(1, Math.round(displayW * dpr));
  const targetH = Math.max(1, Math.round(displayH * dpr));

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, displayW, displayH);

  const { rows, cols, kindGrid, presetId } = mesh;
  const cellW = displayW / cols;
  const cellH = displayH / rows;
  const span = Math.max(maxVal - minVal, 1e-6);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const kind = kindGrid[idx] as CellKind;
      const x = c * cellW;
      const y = r * cellH;

      if (kind === CellKind.VOID_MASK) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
        ctx.fillRect(x, y, Math.ceil(cellW), Math.ceil(cellH));
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(x, y + cellH);
        ctx.lineTo(x + cellW, y);
        ctx.stroke();
        continue;
      }

      if (kind === CellKind.SOLID_DIRICHLET) {
        ctx.fillStyle = presetId === 'bluff-square-body' ? '#e2e8f0' : '#0f172a';
        ctx.fillRect(x, y, Math.ceil(cellW), Math.ceil(cellH));
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 0.6;
        ctx.strokeRect(x + 0.25, y + 0.25, Math.max(0.5, cellW - 0.5), Math.max(0.5, cellH - 0.5));
        continue;
      }

      const norm = (field[idx] - minVal) / span;
      const [rr, gg, bb] = sampleColormapRgb(colormap, norm);
      ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
      ctx.fillRect(x, y, Math.ceil(cellW), Math.ceil(cellH));
    }
  }
}

/**
 * Renderizador dual real (<canvas>) Before vs After rodando o solver stepRedBlackSOR
 * sobre a malha CFD alvo de cada ChangeModerationRequest usando sampleColormapRgb.
 */
export const MiniCFDBeforeAfterCanvas: React.FC<MiniCFDBeforeAfterCanvasProps> = ({
  cr,
  colormap,
  iterations = 110,
  heightClassName = 'h-24',
}) => {
  const beforeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const afterCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const resolvedColormap: ColormapId =
    colormap ?? (cr.presetTarget === 'bluff-square-body' ? 'diverging-rdwhbu' : 'thermal');

  const sim = useMemo<SimulatedScenario>(() => {
    const beforeMesh = createPresetById(cr.presetTarget);
    const afterMesh = buildAfterMesh(beforeMesh, cr);

    const beforeField = initializeScalarField(beforeMesh);
    const afterField = initializeScalarField(afterMesh);

    const beforeResult = stepRedBlackSOR(beforeMesh, beforeField, iterations);
    const afterResult = stepRedBlackSOR(afterMesh, afterField, iterations);

    const { minVal, maxVal } = computeSharedRange(
      beforeMesh,
      beforeField,
      afterMesh,
      afterField
    );

    return {
      beforeMesh,
      afterMesh,
      beforeField,
      afterField,
      beforeResult,
      afterResult,
      minVal,
      maxVal,
    };
  }, [cr.presetTarget, cr.category, cr.deltaHeatKw, cr.deltaInletU, iterations]);

  useEffect(() => {
    const drawAll = () => {
      if (beforeCanvasRef.current) {
        renderFieldToCanvas(
          beforeCanvasRef.current,
          sim.beforeMesh,
          sim.beforeField,
          sim.minVal,
          sim.maxVal,
          resolvedColormap
        );
      }
      if (afterCanvasRef.current) {
        renderFieldToCanvas(
          afterCanvasRef.current,
          sim.afterMesh,
          sim.afterField,
          sim.minVal,
          sim.maxVal,
          resolvedColormap
        );
      }
    };

    drawAll();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => drawAll());
    if (beforeCanvasRef.current) observer.observe(beforeCanvasRef.current);
    if (afterCanvasRef.current) observer.observe(afterCanvasRef.current);

    return () => observer.disconnect();
  }, [sim, resolvedColormap]);

  const isHotter = cr.predictedMaxTempAfterC > cr.predictedMaxTempBeforeC;
  const solverDeltaMean = sim.afterResult.stats.mean - sim.beforeResult.stats.mean;

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-1.5 overflow-hidden rounded-2xl bg-slate-950/75 p-2 font-mono-tabular text-[10px]">
        <div className={`relative overflow-hidden rounded-xl border border-white/10 ${heightClassName}`}>
          <canvas
            ref={beforeCanvasRef}
            aria-label={`CFD Before simulation for ${cr.code}`}
            className="block h-full w-full"
          />
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-slate-950/80 via-transparent to-slate-950/55 p-2 text-white">
            <div className="flex items-center justify-between gap-1">
              <span className="rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-bold tracking-wide">
                BEFORE
              </span>
              <span className="text-[9px] text-slate-200/80">
                {sim.beforeMesh.rows}×{sim.beforeMesh.cols}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-1">
              <span className="font-bold">{cr.predictedMaxTempBeforeC.toFixed(1)}°C</span>
              <span className="text-[9px] text-slate-300/80">
                φ̄={sim.beforeResult.stats.mean.toFixed(1)}
              </span>
            </div>
          </div>
        </div>

        <div className={`relative overflow-hidden rounded-xl border border-white/10 ${heightClassName}`}>
          <canvas
            ref={afterCanvasRef}
            aria-label={`CFD After simulation for ${cr.code}`}
            className="block h-full w-full"
          />
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-slate-950/80 via-transparent to-slate-950/55 p-2 text-white">
            <div className="flex items-center justify-between gap-1">
              <span
                className={`rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${
                  isHotter ? 'bg-rose-500/80 text-white' : 'bg-emerald-500/80 text-slate-950'
                }`}
              >
                AFTER CFD
              </span>
              <span className="text-[9px] text-slate-200/80">
                Pe {sim.afterResult.maxPeclet.toFixed(1)}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-1">
              <span className="font-bold">{cr.predictedMaxTempAfterC.toFixed(1)}°C</span>
              <span className="text-[9px] text-slate-300/80">
                φ̄={sim.afterResult.stats.mean.toFixed(1)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between px-1 font-mono-tabular text-[9px] text-[var(--text-muted)]">
        <span>
          Red-Black SOR ({iterations}it · {sim.afterMesh.physics.scheme})
        </span>
        <span>
          Δφ̄ {solverDeltaMean >= 0 ? `+${solverDeltaMean.toFixed(2)}` : solverDeltaMean.toFixed(2)} · Imb{' '}
          {sim.afterResult.stats.globalFluxImbalancePct.toFixed(2)}%
        </span>
      </div>
    </div>
  );
};
