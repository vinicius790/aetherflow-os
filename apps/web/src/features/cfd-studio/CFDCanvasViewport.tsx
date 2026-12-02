import React, { useEffect, useRef } from 'react';
import { CellKind } from '@aether/shared-types';
import { useCFDStore } from '@/app/store/useCFDStore';
import { pickContrastingCellText, sampleColormapRgb } from '@/engines/cfd/colormaps';
import { analyzeReentrantCornerAndError } from '@/engines/cfd/lCornerSingularityEnrichment';

interface CFDCanvasViewportProps {
  compact?: boolean;
  onClickCompact?: () => void;
}

/**
 * Renderizador HiDPI Canvas2D 60FPS para o campo CFD:
 * - Heatmap perceptual (Thermal / Diverging RdWhBu / Viridis / Inferno)
 * - Overlay numérico tabular-nums estilo @CFDbyHand
 * - Vetores (U, V) e Streamlines integradas por RK2
 * - Highlight colorido de Stencil (Centro P + Vizinhos W/E/N/S)
 * - Overlay opcional de Erro A Posteriori Kelly / Grisvard
 */
export const CFDCanvasViewport: React.FC<CFDCanvasViewportProps> = ({
  compact = false,
  onClickCompact,
}) => {
  const {
    mesh,
    scalarField,
    colormap,
    selectedCell,
    layers,
    paintTool,
    paintCell,
    selectCell,
  } = useCFDStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const displayW = canvas.clientWidth || (compact ? 320 : 720);
    const displayH = canvas.clientHeight || (compact ? 180 : 480);

    if (canvas.width !== Math.round(displayW * dpr) || canvas.height !== Math.round(displayH * dpr)) {
      canvas.width = Math.round(displayW * dpr);
      canvas.height = Math.round(displayH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, displayW, displayH);

    const { rows, cols, kindGrid, uVelocity, vVelocity, presetId } = mesh;
    const cellW = displayW / cols;
    const cellH = displayH / rows;

    // Range min/max para normalização de cor
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < scalarField.length; i++) {
      const k = kindGrid[i] as CellKind;
      if (k === CellKind.VOID_MASK) continue;
      const v = scalarField[i];
      if (!Number.isFinite(v)) continue;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    if (!Number.isFinite(minV)) {
      minV = 0;
      maxV = 1;
    }
    const span = Math.max(maxV - minV, 1e-6);

    const cornerDiag =
      !compact && layers.kellyErrorOverlay
        ? analyzeReentrantCornerAndError(mesh, scalarField)[0]
        : undefined;

    // 1. Heatmap + Máscaras + Valores Numéricos
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const kind = kindGrid[idx] as CellKind;
        const x = c * cellW;
        const y = r * cellH;

        if (kind === CellKind.VOID_MASK) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
          ctx.fillRect(x, y, cellW, cellH);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.15)';
          ctx.beginPath();
          ctx.moveTo(x, y + cellH);
          ctx.lineTo(x + cellW, y);
          ctx.stroke();
          continue;
        }

        if (kind === CellKind.SOLID_DIRICHLET) {
          ctx.fillStyle = presetId === 'bluff-square-body' ? '#f8fafc' : '#1e293b';
          ctx.fillRect(x, y, cellW, cellH);
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
          continue;
        }

        const val = scalarField[idx];
        const norm = (val - minV) / span;
        const [rr, gg, bb] = sampleColormapRgb(colormap, norm);

        if (layers.heatmap || compact) {
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(x, y, Math.ceil(cellW), Math.ceil(cellH));
        }

        // Kelly error indicator overlay
        if (cornerDiag && cornerDiag.kellyErrorField[idx] > 0) {
          const alpha = Math.min(0.65, cornerDiag.kellyErrorField[idx] * 0.012);
          ctx.fillStyle = `rgba(217, 70, 239, ${alpha})`;
          ctx.fillRect(x, y, cellW, cellH);
        }

        // Grade sutil + Valores numéricos (quando células >= 22px)
        if (!compact) {
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
          ctx.lineWidth = 0.6;
          ctx.strokeRect(x, y, cellW, cellH);

          if (layers.numericGrid && cellW >= 20 && cellH >= 15) {
            ctx.fillStyle = layers.heatmap ? pickContrastingCellText(rr, gg, bb) : '#e2e8f0';
            ctx.font = `600 ${Math.min(10, Math.floor(cellH * 0.44))}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const txt =
              Math.abs(val) >= 100
                ? val.toFixed(0)
                : Math.abs(val) >= 10
                  ? val.toFixed(1)
                  : val.toFixed(2);
            ctx.fillText(txt, x + cellW / 2, y + cellH / 2);
          }
        }
      }
    }

    // 2. Vetores de Velocidade (U, V)
    if (!compact && layers.velocityVectors) {
      const stride = Math.max(1, Math.floor(cols / 16));
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.lineWidth = 1.1;

      for (let r = 1; r < rows - 1; r += stride) {
        for (let c = 1; c < cols - 1; c += stride) {
          const idx = r * cols + c;
          if (kindGrid[idx] !== CellKind.FLUID_INTERIOR) continue;
          const u = uVelocity[idx];
          const v = vVelocity[idx];
          const mag = Math.hypot(u, v);
          if (mag < 0.02) continue;
          const cx = (c + 0.5) * cellW;
          const cy = (r + 0.5) * cellH;
          const len = Math.min(cellW * 0.85, Math.max(6, mag * 11));
          const dx = (u / mag) * len;
          const dy = (-v / mag) * len; // +v aponta para cima (Norte)
          ctx.beginPath();
          ctx.moveTo(cx - dx * 0.4, cy - dy * 0.4);
          ctx.lineTo(cx + dx * 0.6, cy + dy * 0.6);
          ctx.stroke();

          // Ponta da seta
          const angle = Math.atan2(dy, dx);
          ctx.beginPath();
          ctx.moveTo(cx + dx * 0.6, cy + dy * 0.6);
          ctx.lineTo(
            cx + dx * 0.6 - 4 * Math.cos(angle - 0.5),
            cy + dy * 0.6 - 4 * Math.sin(angle - 0.5)
          );
          ctx.lineTo(
            cx + dx * 0.6 - 4 * Math.cos(angle + 0.5),
            cy + dy * 0.6 - 4 * Math.sin(angle + 0.5)
          );
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // 3. Streamlines RK2 suaves
    if (!compact && layers.streamlines && mesh.physics.inletVelocityU > 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.lineWidth = 1.3;
      const seedRows = Math.min(10, rows - 2);
      for (let s = 0; s < seedRows; s++) {
        let px = 1.1;
        let py = 1 + ((s + 0.5) / seedRows) * (rows - 2);
        ctx.beginPath();
        ctx.moveTo(px * cellW, py * cellH);
        for (let step = 0; step < 65; step++) {
          const ci = Math.max(0, Math.min(cols - 1, Math.floor(px)));
          const ri = Math.max(0, Math.min(rows - 1, Math.floor(py)));
          const idx = ri * cols + ci;
          if (kindGrid[idx] === CellKind.SOLID_DIRICHLET || kindGrid[idx] === CellKind.VOID_MASK) break;
          const u = uVelocity[idx];
          const v = vVelocity[idx];
          const mag = Math.hypot(u, v);
          if (mag < 0.01) break;
          px += (u / mag) * 0.42;
          py += (-v / mag) * 0.42;
          if (px < 0 || px >= cols || py < 0 || py >= rows) break;
          ctx.lineTo(px * cellW, py * cellH);
        }
        ctx.stroke();
      }
    }

    // 4. Highlight de Stencil @CFDbyHand (Centro P + Vizinhos W/E/N/S coloridos)
    if (!compact && layers.stencilHighlight) {
      const { row: sr, col: sc } = selectedCell;
      const nbColors: Array<[number, number, string, string]> = [
        [sr, sc - 1, '#3b82f6', 'W'],
        [sr, sc + 1, '#a855f7', 'E'],
        [sr - 1, sc, '#10b981', 'N'],
        [sr + 1, sc, '#f97316', 'S'],
      ];

      for (const [nr, nc, color] of nbColors) {
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.4;
        ctx.strokeRect(nc * cellW + 1.2, nr * cellH + 1.2, cellW - 2.4, cellH - 2.4);
      }

      // Célula Central P selecionada
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(sc * cellW + 1.5, sr * cellH + 1.5, cellW - 3, cellH - 3);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(sc * cellW + 0.5, sr * cellH + 0.5, cellW - 1, cellH - 1);
    }
  }, [mesh, scalarField, colormap, selectedCell, layers, compact]);

  const coordsFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cvs = canvasRef.current;
    if (!cvs) return null;
    const rect = cvs.getBoundingClientRect();
    const c = Math.max(0, Math.min(mesh.cols - 1, Math.floor(((e.clientX - rect.left) / rect.width) * mesh.cols)));
    const r = Math.max(0, Math.min(mesh.rows - 1, Math.floor(((e.clientY - rect.top) / rect.height) * mesh.rows)));
    return { r, c };
  };

  return (
    <canvas
      ref={canvasRef}
      role="grid"
      aria-label="Grade Interativa 2D CFD Digital Twin"
      onClick={() => {
        if (compact && onClickCompact) onClickCompact();
      }}
      onPointerDown={(e) => {
        if (compact) return;
        draggingRef.current = true;
        const hit = coordsFromPointer(e);
        if (hit) {
          if (paintTool === 'INSPECT') selectCell(hit.r, hit.c);
          else paintCell(hit.r, hit.c);
        }
      }}
      onPointerMove={(e) => {
        if (compact || !draggingRef.current || paintTool === 'INSPECT') return;
        const hit = coordsFromPointer(e);
        if (hit) paintCell(hit.r, hit.c);
      }}
      onPointerUp={() => {
        draggingRef.current = false;
      }}
      onPointerLeave={() => {
        draggingRef.current = false;
      }}
      className={`w-full rounded-2xl border border-[var(--border-subtle)] bg-slate-950/30 ${
        compact
          ? 'h-44 cursor-pointer'
          : 'h-[430px] cursor-crosshair md:h-[500px]'
      }`}
    />
  );
};
