import {
  CellKind,
  CFDMeshConfig,
  NeighborContribution,
  SolverScheme,
} from '@aether/shared-types';
import { computeTvdDeferredCorrection, TvdLimiterKind } from './tvdLimiters';

function schemeToTvdLimiter(scheme: SolverScheme): TvdLimiterKind | null {
  switch (scheme) {
    case 'TVD_QUICK':
      return 'QUICK_TVD';
    case 'TVD_SUPERBEE':
      return 'SUPERBEE';
    case 'TVD_VAN_LEER':
      return 'VAN_LEER';
    default:
      return null;
  }
}

export function computeFaceCoeff(
  D: number,
  F_in: number,
  scheme: SolverScheme,
  isDirichletWall: boolean,
  wallMode: 'half-cell-2d' | 'boundary-node-1d'
): { coeff: number; effectiveD: number } {
  const effectiveD = isDirichletWall && wallMode === 'half-cell-2d' ? 2 * D : D;
  if (scheme === 'LAPLACE_DIFFUSION') {
    return { coeff: effectiveD, effectiveD };
  }
  if (scheme === 'FVM_UPWIND' || schemeToTvdLimiter(scheme) !== null) {
    return { coeff: effectiveD + Math.max(F_in, 0), effectiveD };
  }
  if (scheme === 'FVM_HYBRID') {
    return { coeff: Math.max(F_in, effectiveD + 0.5 * F_in, 0), effectiveD };
  }
  // FVM_POWER_LAW (Patankar 1980)
  const pe = effectiveD > 1e-12 ? Math.abs(F_in) / effectiveD : 1e6;
  const poly = Math.max(0, Math.pow(1 - 0.1 * pe, 5));
  return { coeff: effectiveD * poly + Math.max(F_in, 0), effectiveD };
}

export function evaluateCellStencil(
  mesh: CFDMeshConfig,
  phi: Float64Array,
  r: number,
  c: number
): {
  aP: number;
  sourceSu: number;
  phiNew: number;
  neighbors: NeighborContribution[];
  isConcaveCornerAdjacent: boolean;
  maxLocalPeclet: number;
  falseDiffusionRatio: number;
} {
  const { rows, cols, kindGrid, fixedValues, heatSourceQ, uVelocity, vVelocity, physics } = mesh;
  const idx = r * cols + c;
  const { dx, dy, conductivityOrGamma: gamma, densityRho: rho, scheme, wallDistanceMode } = physics;

  const Dw = (gamma * dy) / dx;
  const De = (gamma * dy) / dx;
  const Dn = (gamma * dx) / dy;
  const Ds = (gamma * dx) / dy;

  const uP = uVelocity[idx];
  const vP = vVelocity[idx]; // +v points NORTH (row - 1)

  const dirs: Array<{
    dir: 'W' | 'E' | 'N' | 'S';
    nr: number;
    nc: number;
    farR: number;
    farC: number;
    Dbase: number;
    F_in: number;
  }> = [
    { dir: 'W', nr: r, nc: c - 1, farR: r, farC: c - 2, Dbase: Dw, F_in: rho * uP * dy },
    { dir: 'E', nr: r, nc: c + 1, farR: r, farC: c + 2, Dbase: De, F_in: -rho * uP * dy },
    { dir: 'N', nr: r - 1, nc: c, farR: r - 2, farC: c, Dbase: Dn, F_in: -rho * vP * dx },
    { dir: 'S', nr: r + 1, nc: c, farR: r + 2, farC: c, Dbase: Ds, F_in: rho * vP * dx },
  ];

  let sumA = 0;
  let sumRHS = 0;
  let voidOrSolidNeighbors = 0;
  let maxLocalPeclet = 0;
  const limiter = schemeToTvdLimiter(scheme);
  let tvdDeferredSource = 0;
  const neighbors: NeighborContribution[] = [];

  for (const d of dirs) {
    const outOfBounds = d.nr < 0 || d.nr >= rows || d.nc < 0 || d.nc >= cols;
    let boundaryType: NeighborContribution['boundaryType'] = 'INTERIOR';
    let nbVal = 0;
    let coeff = 0;
    let effectiveD = d.Dbase;

    if (outOfBounds) {
      boundaryType = 'NEUMANN_ZERO';
      coeff = 0;
    } else {
      const nIdx = d.nr * cols + d.nc;
      const nKind = kindGrid[nIdx] as CellKind;

      if (nKind === CellKind.VOID_MASK) {
        voidOrSolidNeighbors++;
        boundaryType = 'NEUMANN_ZERO';
        coeff = 0;
      } else if (
        nKind === CellKind.BOUNDARY_NEUMANN_SYMMETRY ||
        nKind === CellKind.BOUNDARY_OUTLET
      ) {
        boundaryType = nKind === CellKind.BOUNDARY_OUTLET ? 'OUTLET_ZERO' : 'NEUMANN_ZERO';
        coeff = 0;
      } else if (nKind === CellKind.SOLID_DIRICHLET || nKind === CellKind.BOUNDARY_DIRICHLET) {
        if (nKind === CellKind.SOLID_DIRICHLET) voidOrSolidNeighbors++;
        boundaryType = wallDistanceMode === 'half-cell-2d' ? 'DIRICHLET_2D' : 'DIRICHLET_1D';
        nbVal = fixedValues[nIdx];
        const res = computeFaceCoeff(d.Dbase, d.F_in, scheme, true, wallDistanceMode);
        coeff = res.coeff;
        effectiveD = res.effectiveD;
      } else {
        nbVal = phi[nIdx];
        const res = computeFaceCoeff(d.Dbase, d.F_in, scheme, false, wallDistanceMode);
        coeff = res.coeff;
        effectiveD = res.effectiveD;

        // TVD Deferred Correction for interior inflow faces
        if (limiter && d.F_in > 0 && d.farR >= 0 && d.farR < rows && d.farC >= 0 && d.farC < cols) {
          const farIdx = d.farR * cols + d.farC;
          if (kindGrid[farIdx] !== CellKind.VOID_MASK) {
            const phiUU =
              kindGrid[farIdx] === CellKind.BOUNDARY_DIRICHLET ||
              kindGrid[farIdx] === CellKind.SOLID_DIRICHLET
                ? fixedValues[farIdx]
                : phi[farIdx];
            tvdDeferredSource += computeTvdDeferredCorrection(phiUU, nbVal, phi[idx], d.F_in, limiter);
          }
        }
      }
    }

    const peLocal = effectiveD > 1e-12 ? Math.abs(d.F_in) / effectiveD : 0;
    if (peLocal > maxLocalPeclet) maxLocalPeclet = peLocal;

    const weighted = coeff * nbVal;
    sumA += coeff;
    sumRHS += weighted;

    neighbors.push({
      direction: d.dir,
      row: d.nr,
      col: d.nc,
      boundaryType,
      neighborValue: nbVal,
      diffusiveCoeffD: effectiveD,
      convectiveFluxF: d.F_in,
      totalCoeffA: coeff,
      pecletLocal: peLocal,
      weightedContribution: weighted,
    });
  }

  const diagVoid = [
    [r - 1, c - 1],
    [r - 1, c + 1],
    [r + 1, c - 1],
    [r + 1, c + 1],
  ].some(([dr, dc]) => {
    if (dr < 0 || dr >= rows || dc < 0 || dc >= cols) return false;
    const k = kindGrid[dr * cols + dc] as CellKind;
    return k === CellKind.VOID_MASK || k === CellKind.SOLID_DIRICHLET;
  });

  // de Vahl Davis & Mallinson (1976) oblique false diffusion estimate
  const speed = Math.hypot(uP, vP);
  let falseDiffusionRatio = 0;
  if (speed > 1e-9 && gamma > 1e-12 && scheme === 'FVM_UPWIND') {
    const theta = Math.atan2(Math.abs(vP), Math.abs(uP));
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const denom = 4 * (dy * Math.pow(sinT, 3) + dx * Math.pow(cosT, 3));
    if (denom > 1e-12) {
      const gammaFalse = (rho * speed * dx * dy * Math.sin(2 * theta)) / denom;
      falseDiffusionRatio = gammaFalse / gamma;
    }
  }

  const sourceSu = heatSourceQ[idx] * dx * dy + tvdDeferredSource;
  const aP = Math.max(sumA, 1e-12);
  const phiNew = (sumRHS + sourceSu) / aP;

  return {
    aP,
    sourceSu,
    phiNew,
    neighbors,
    isConcaveCornerAdjacent: diagVoid && voidOrSolidNeighbors === 0,
    maxLocalPeclet,
    falseDiffusionRatio,
  };
}

export interface BatchStepResult {
  maxDelta: number;
  l2Residual: number;
  maxPeclet: number;
  maxFalseDiffusionRatio: number;
  stats: {
    activeCount: number;
    min: number;
    max: number;
    mean: number;
    sum: number;
    globalFluxImbalancePct: number;
  };
}

export function stepRedBlackSOR(
  mesh: CFDMeshConfig,
  phi: Float64Array,
  iterationsPerBatch = 10
): BatchStepResult {
  const { rows, cols, kindGrid, fixedValues, physics } = mesh;
  const omega = physics.relaxationOmega;
  let maxDelta = 0;
  let sqSum = 0;
  let active = 0;
  let maxPeclet = 0;
  let maxFalseDiffusionRatio = 0;

  for (let it = 0; it < iterationsPerBatch; it++) {
    maxDelta = 0;
    sqSum = 0;
    active = 0;

    for (let parity = 0; parity <= 1; parity++) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (((r + c) & 1) !== parity) continue;
          const idx = r * cols + c;
          const kind = kindGrid[idx] as CellKind;

          if (kind === CellKind.BOUNDARY_DIRICHLET || kind === CellKind.SOLID_DIRICHLET) {
            phi[idx] = fixedValues[idx];
            continue;
          }
          if (kind === CellKind.VOID_MASK) continue;

          const res = evaluateCellStencil(mesh, phi, r, c);
          const oldVal = phi[idx];
          const updated = oldVal + omega * (res.phiNew - oldVal);
          const diff = Math.abs(updated - oldVal);

          phi[idx] = updated;
          if (diff > maxDelta) maxDelta = diff;
          sqSum += diff * diff;
          active++;
          if (it === iterationsPerBatch - 1) {
            if (res.maxLocalPeclet > maxPeclet) maxPeclet = res.maxLocalPeclet;
            if (res.falseDiffusionRatio > maxFalseDiffusionRatio) {
              maxFalseDiffusionRatio = res.falseDiffusionRatio;
            }
          }
        }
      }
    }
  }

  // Compute domain stats & global flux conservation balance
  let minVal = Infinity;
  let maxVal = -Infinity;
  let sumVal = 0;
  let countActive = 0;
  let fluxIn = 0;
  let fluxOut = 0;
  let totalSource = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const kind = kindGrid[idx] as CellKind;
      if (kind === CellKind.FLUID_INTERIOR || kind === CellKind.BOUNDARY_NEUMANN_SYMMETRY || kind === CellKind.BOUNDARY_OUTLET) {
        const v = phi[idx];
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
        sumVal += v;
        countActive++;

        // Flux across Dirichlet faces for global conservation check
        const res = evaluateCellStencil(mesh, phi, r, c);
        totalSource += res.sourceSu;
        for (const nb of res.neighbors) {
          if (nb.boundaryType === 'DIRICHLET_2D' || nb.boundaryType === 'DIRICHLET_1D') {
            const netFlux = nb.totalCoeffA * (nb.neighborValue - v);
            if (netFlux >= 0) fluxIn += netFlux;
            else fluxOut += -netFlux;
          }
        }
      }
    }
  }

  const fluxScale = Math.max(fluxIn + Math.max(totalSource, 0), fluxOut + Math.max(-totalSource, 0), 1e-9);
  const netBalance = Math.abs(fluxIn + totalSource - fluxOut);
  const globalFluxImbalancePct = countActive > 0 ? Math.min(100, (netBalance / fluxScale) * 100) : 0;

  return {
    maxDelta,
    l2Residual: active > 0 ? Math.sqrt(sqSum / active) : 0,
    maxPeclet,
    maxFalseDiffusionRatio,
    stats: {
      activeCount: countActive,
      min: Number.isFinite(minVal) ? minVal : 0,
      max: Number.isFinite(maxVal) ? maxVal : 0,
      mean: countActive > 0 ? sumVal / countActive : 0,
      sum: sumVal,
      globalFluxImbalancePct,
    },
  };
}
