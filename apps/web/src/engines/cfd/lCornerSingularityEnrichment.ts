import { CellKind, CFDMeshConfig } from '@aether/shared-types';

export interface ReentrantCornerDiagnostics {
  cornerRow: number;
  cornerCol: number;
  stressIntensityC1: number;
  peakFluxEstimateWm2: number;
  localOrderDegradation: number;
  kellyErrorField: Float64Array;
}

export function analyzeReentrantCornerAndError(
  mesh: CFDMeshConfig,
  field: Float64Array
): ReentrantCornerDiagnostics[] {
  const { rows, cols, kindGrid, physics } = mesh;
  const { dx, dy, conductivityOrGamma: k } = physics;
  const kellyError = new Float64Array(rows * cols);

  let meanErr = 0;
  let active = 0;
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const idx = r * cols + c;
      if (kindGrid[idx] !== CellKind.FLUID_INTERIOR) continue;
      const d2x = (field[idx + 1] - 2 * field[idx] + field[idx - 1]) / (dx * dx);
      const d2y = (field[idx + cols] - 2 * field[idx] + field[idx - cols]) / (dy * dy);
      const eta = Math.hypot(d2x, d2y) * (dx * dy);
      kellyError[idx] = eta;
      meanErr += eta;
      active++;
    }
  }
  meanErr = active > 0 ? meanErr / active : 1e-12;

  const results: ReentrantCornerDiagnostics[] = [];
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const idx = r * cols + c;
      const isCornerSolid =
        kindGrid[idx] === CellKind.BOUNDARY_DIRICHLET ||
        kindGrid[idx] === CellKind.SOLID_DIRICHLET;
      if (!isCornerSolid) continue;

      const fluidCount =
        (kindGrid[(r - 1) * cols + c] === CellKind.FLUID_INTERIOR ? 1 : 0) +
        (kindGrid[(r + 1) * cols + c] === CellKind.FLUID_INTERIOR ? 1 : 0) +
        (kindGrid[r * cols + (c - 1)] === CellKind.FLUID_INTERIOR ? 1 : 0) +
        (kindGrid[r * cols + (c + 1)] === CellKind.FLUID_INTERIOR ? 1 : 0);

      if (fluidCount === 2) {
        const tCorner = field[idx];
        let num = 0;
        let den = 0;
        let localEta = 0;
        let localCnt = 0;

        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr <= 0 || nr >= rows - 1 || nc <= 0 || nc >= cols - 1) continue;
            const nIdx = nr * cols + nc;
            if (kindGrid[nIdx] !== CellKind.FLUID_INTERIOR) continue;

            const dist = Math.hypot(dc * dx, dr * dy);
            if (dist < 1e-9) continue;
            const basis = Math.pow(dist, 2 / 3);
            num += (field[nIdx] - tCorner) * basis;
            den += basis * basis;
            localEta += kellyError[nIdx];
            localCnt++;
          }
        }

        const c1 = den > 1e-12 ? num / den : 0;
        const rEval = 0.5 * Math.min(dx, dy);
        const peakFlux = k * (2 / 3) * Math.abs(c1) * Math.pow(rEval, -1 / 3);

        results.push({
          cornerRow: r,
          cornerCol: c,
          stressIntensityC1: c1,
          peakFluxEstimateWm2: peakFlux,
          localOrderDegradation: localCnt > 0 ? localEta / localCnt / Math.max(meanErr, 1e-12) : 1,
          kellyErrorField: kellyError,
        });
      }
    }
  }
  return results;
}
