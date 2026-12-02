import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, Diff, Layers } from 'lucide-react';
import { SavedArtifactItem } from '@aether/shared-types';
import { pickContrastingCellText, sampleColormapRgb } from '@/engines/cfd/colormaps';

export interface SnapshotDiffMetrics {
  maxDelta: number;
  minDelta: number;
  rmse: number;
  meanAbsDelta: number;
  cellCount: number;
}

export interface SnapshotDiffComputation {
  rows: number;
  cols: number;
  deltaField: Float64Array;
  metrics: SnapshotDiffMetrics;
  hasValidData: boolean;
  dimensionMismatch: boolean;
}

export interface SnapshotDiffHeatmapProps {
  snapshotA: SavedArtifactItem;
  snapshotB: SavedArtifactItem;
  unit?: string;
  height?: number;
  showCellValues?: boolean;
  className?: string;
  onMetricsComputed?: (metrics: SnapshotDiffMetrics) => void;
}

interface HoveredCellInfo {
  row: number;
  col: number;
  valA: number;
  valB: number;
  delta: number;
}

function resolveGridDimensions(
  fieldLength: number,
  rows?: number,
  cols?: number
): { rows: number; cols: number } {
  if (rows && cols && rows > 0 && cols > 0 && rows * cols <= fieldLength) {
    return { rows, cols };
  }
  const inferredCols = Math.max(1, Math.round(Math.sqrt(fieldLength)));
  const inferredRows = Math.max(1, Math.ceil(fieldLength / inferredCols));
  return { rows: inferredRows, cols: inferredCols };
}

/**
 * Calcula o campo de diferença Δφ = φ_A - φ_B e as métricas globais (maxDelta, minDelta, rmse).
 */
export function computeSnapshotDiff(
  snapshotA: SavedArtifactItem,
  snapshotB: SavedArtifactItem
): SnapshotDiffComputation {
  const fieldA = snapshotA.snapshotField;
  const fieldB = snapshotB.snapshotField;

  if (!fieldA || !fieldB || fieldA.length === 0 || fieldB.length === 0) {
    return {
      rows: 0,
      cols: 0,
      deltaField: new Float64Array(0),
      metrics: { maxDelta: 0, minDelta: 0, rmse: 0, meanAbsDelta: 0, cellCount: 0 },
      hasValidData: false,
      dimensionMismatch: false,
    };
  }

  const dimA = resolveGridDimensions(fieldA.length, snapshotA.snapshotRows, snapshotA.snapshotCols);
  const dimB = resolveGridDimensions(fieldB.length, snapshotB.snapshotRows, snapshotB.snapshotCols);
  const dimensionMismatch = dimA.rows !== dimB.rows || dimA.cols !== dimB.cols;

  const rows = Math.min(dimA.rows, dimB.rows);
  const cols = Math.min(dimA.cols, dimB.cols);
  const deltaField = new Float64Array(rows * cols);

  let maxDelta = -Infinity;
  let minDelta = Infinity;
  let sumSq = 0;
  let sumAbs = 0;
  let validCount = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idxA = r * dimA.cols + c;
      const idxB = r * dimB.cols + c;
      const outIdx = r * cols + c;
      const valA = fieldA[idxA] ?? NaN;
      const valB = fieldB[idxB] ?? NaN;

      if (!Number.isFinite(valA) || !Number.isFinite(valB)) {
        deltaField[outIdx] = NaN;
        continue;
      }

      const delta = valA - valB;
      deltaField[outIdx] = delta;

      if (delta > maxDelta) maxDelta = delta;
      if (delta < minDelta) minDelta = delta;
      sumSq += delta * delta;
      sumAbs += Math.abs(delta);
      validCount++;
    }
  }

  if (validCount === 0) {
    return {
      rows,
      cols,
      deltaField,
      metrics: { maxDelta: 0, minDelta: 0, rmse: 0, meanAbsDelta: 0, cellCount: 0 },
      hasValidData: false,
      dimensionMismatch,
    };
  }

  return {
    rows,
    cols,
    deltaField,
    metrics: {
      maxDelta,
      minDelta,
      rmse: Math.sqrt(sumSq / validCount),
      meanAbsDelta: sumAbs / validCount,
      cellCount: validCount,
    },
    hasValidData: true,
    dimensionMismatch,
  };
}

function formatSignedDelta(value: number, unit: string): string {
  const sign = value > 0 ? '+' : '';
  const abs = Math.abs(value);
  const formatted = abs >= 100 ? value.toFixed(1) : abs >= 10 ? value.toFixed(2) : value.toFixed(3);
  return `${sign}${formatted}${unit ? ` ${unit}` : ''}`;
}

/**
 * Módulo 08 — Heatmap divergente em Canvas2D para comparação Δφ = φ_A - φ_B entre dois snapshots CFD.
 */
export const SnapshotDiffHeatmap: React.FC<SnapshotDiffHeatmapProps> = ({
  snapshotA,
  snapshotB,
  unit = '°C',
  height = 220,
  showCellValues = false,
  className = '',
  onMetricsComputed,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredCell, setHoveredCell] = useState<HoveredCellInfo | null>(null);

  const diff = useMemo(
    () => computeSnapshotDiff(snapshotA, snapshotB),
    [snapshotA, snapshotB]
  );

  const maxAbsDelta = useMemo(() => {
    if (!diff.hasValidData) return 1;
    return Math.max(Math.abs(diff.metrics.maxDelta), Math.abs(diff.metrics.minDelta), 1e-6);
  }, [diff]);

  useEffect(() => {
    if (diff.hasValidData && onMetricsComputed) {
      onMetricsComputed(diff.metrics);
    }
  }, [diff, onMetricsComputed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const displayW = canvas.clientWidth || 480;
    const displayH = canvas.clientHeight || height;

    if (
      canvas.width !== Math.round(displayW * dpr) ||
      canvas.height !== Math.round(displayH * dpr)
    ) {
      canvas.width = Math.round(displayW * dpr);
      canvas.height = Math.round(displayH * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, displayW, displayH);

    if (!diff.hasValidData || diff.rows === 0 || diff.cols === 0) {
      return;
    }

    const { rows, cols, deltaField } = diff;
    const cellW = displayW / cols;
    const cellH = displayH / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const delta = deltaField[idx];
        const x = c * cellW;
        const y = r * cellH;

        if (!Number.isFinite(delta)) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
          ctx.fillRect(x, y, Math.ceil(cellW), Math.ceil(cellH));
          continue;
        }

        // Escala divergente simétrica em torno de 0: -maxAbs -> 0.0 (azul), 0 -> 0.5 (branco), +maxAbs -> 1.0 (vermelho)
        const normT = Math.max(0, Math.min(1, 0.5 + 0.5 * (delta / maxAbsDelta)));
        const [rr, gg, bb] = sampleColormapRgb('diverging-rdwhbu', normT);

        ctx.fillStyle = `rgb(${rr}, ${gg}, ${bb})`;
        ctx.fillRect(x, y, Math.ceil(cellW), Math.ceil(cellH));

        if (showCellValues && cellW >= 24 && cellH >= 16) {
          ctx.fillStyle = pickContrastingCellText(rr, gg, bb);
          ctx.font = `600 ${Math.min(10, Math.floor(cellH * 0.42))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const sign = delta > 0 ? '+' : '';
          const txt = Math.abs(delta) >= 10 ? delta.toFixed(1) : delta.toFixed(2);
          ctx.fillText(`${sign}${txt}`, x + cellW / 2, y + cellH / 2);
        }
      }
    }

    // Destaque da célula sob o cursor
    if (hoveredCell && hoveredCell.row < rows && hoveredCell.col < cols) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        hoveredCell.col * cellW + 1,
        hoveredCell.row * cellH + 1,
        Math.max(1, cellW - 2),
        Math.max(1, cellH - 2)
      );
    }
  }, [diff, height, hoveredCell, maxAbsDelta, showCellValues]);

  const handleMouseMove = (event: React.MouseEvent<HTMLCanvasElement>): void => {
    if (!diff.hasValidData || diff.rows === 0 || diff.cols === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const col = Math.min(
      diff.cols - 1,
      Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * diff.cols))
    );
    const row = Math.min(
      diff.rows - 1,
      Math.max(0, Math.floor(((event.clientY - rect.top) / rect.height) * diff.rows))
    );

    const dimA = resolveGridDimensions(
      snapshotA.snapshotField?.length ?? 0,
      snapshotA.snapshotRows,
      snapshotA.snapshotCols
    );
    const dimB = resolveGridDimensions(
      snapshotB.snapshotField?.length ?? 0,
      snapshotB.snapshotRows,
      snapshotB.snapshotCols
    );

    const valA = snapshotA.snapshotField?.[row * dimA.cols + col] ?? NaN;
    const valB = snapshotB.snapshotField?.[row * dimB.cols + col] ?? NaN;
    const delta = diff.deltaField[row * diff.cols + col] ?? NaN;

    if (!Number.isFinite(delta)) {
      setHoveredCell(null);
      return;
    }

    setHoveredCell({ row, col, valA, valB, delta });
  };

  return (
    <div className={`aether-card flex flex-col gap-3 p-4 ${className}`}>
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Diff size={15} className="shrink-0 text-[var(--accent)]" />
            <h3 className="font-display truncate text-sm font-bold">
              Snapshot Difference Heatmap (Δφ = φ_A − φ_B)
            </h3>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">A:</span> {snapshotA.title}{' '}
            <span className="opacity-50">vs</span>{' '}
            <span className="font-semibold text-[var(--text-primary)]">B:</span> {snapshotB.title}
          </p>
        </div>

        <span className="font-mono-tabular inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-0.5 text-[10px] font-semibold">
          <Layers size={11} className="text-[var(--accent)]" />
          {diff.hasValidData ? `${diff.rows}×${diff.cols} (${diff.metrics.cellCount} cells)` : 'No Grid'}
        </span>
      </div>

      {diff.dimensionMismatch && diff.hasValidData && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-600 dark:text-amber-300">
          <AlertTriangle size={13} className="shrink-0" />
          <span>
            Dimensões diferentes entre snapshots — comparando subdomínio comum de {diff.rows}×{diff.cols}.
          </span>
        </div>
      )}

      {/* Canvas Divergente Azul / Branco / Vermelho */}
      <div className="aether-recessed relative overflow-hidden p-1.5">
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoveredCell(null)}
          style={{ height }}
          aria-label="Mapa de diferença divergente entre snapshots CFD"
          className="block w-full cursor-crosshair rounded-xl"
        />

        {!diff.hasValidData && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[var(--bg-surface-recessed)]/85 px-4 text-center">
            <Activity size={18} className="text-[var(--accent)] opacity-80" />
            <p className="text-xs font-semibold">
              Dados de campo escalar ausentes para calcular Δφ = φ_A − φ_B
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Capture dois snapshots do Gêmeo Digital para comparar o gradiente célula a célula.
            </p>
          </div>
        )}
      </div>

      {/* Barra de legenda divergente + inspetor de célula */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-[10px] font-semibold text-[#3872b8]">
            {formatSignedDelta(-maxAbsDelta, unit)}
          </span>
          <div
            className="h-2.5 flex-1 rounded-full border border-[var(--border-subtle)]"
            style={{
              background:
                'linear-gradient(90deg, rgb(56,114,184) 0%, rgb(134,178,222) 25%, rgb(245,247,250) 50%, rgb(238,150,140) 75%, rgb(214,68,72) 100%)',
            }}
          />
          <span className="font-mono-tabular text-[10px] font-semibold text-[#d64448]">
            {formatSignedDelta(maxAbsDelta, unit)}
          </span>
        </div>

        <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
          <span>Azul: Resfriamento / φ_A &lt; φ_B</span>
          <span className="font-mono-tabular">
            {hoveredCell
              ? `[r=${hoveredCell.row}, c=${hoveredCell.col}] φ_A=${hoveredCell.valA.toFixed(2)} · φ_B=${hoveredCell.valB.toFixed(2)} · Δφ=${formatSignedDelta(hoveredCell.delta, unit)}`
              : 'Passe o cursor no mapa para inspecionar Δφ'}
          </span>
          <span>Vermelho: Aquecimento / φ_A &gt; φ_B</span>
        </div>
      </div>

      {/* Métricas Quantitativas: maxDelta, minDelta, rmse */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="aether-recessed px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
            maxDelta
          </div>
          <div className="font-mono-tabular mt-0.5 text-sm font-extrabold text-[#d64448]">
            {diff.hasValidData ? formatSignedDelta(diff.metrics.maxDelta, unit) : '—'}
          </div>
        </div>

        <div className="aether-recessed px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
            minDelta
          </div>
          <div className="font-mono-tabular mt-0.5 text-sm font-extrabold text-[#3872b8]">
            {diff.hasValidData ? formatSignedDelta(diff.metrics.minDelta, unit) : '—'}
          </div>
        </div>

        <div className="aether-recessed px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
            rmse
          </div>
          <div className="font-mono-tabular mt-0.5 text-sm font-extrabold text-[var(--text-primary)]">
            {diff.hasValidData
              ? `${diff.metrics.rmse.toFixed(3)}${unit ? ` ${unit}` : ''}`
              : '—'}
          </div>
        </div>
      </div>
    </div>
  );
};
