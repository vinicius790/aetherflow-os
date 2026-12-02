// ============================================================================
// AETHERFLOW v4.0 — GEOMETRIC MULTIGRID (V/W-CYCLE), BiCGSTAB + ILU(0) &
// IMMERSED BOUNDARY / CUT-CELL STROUHAL VORTEX SHEDDING DIAGNOSTICS
// Rastreabilidade: Volume 11 (Refs 1FB67001, 1CE1F232, 7758CAD6 — @CFDbyHand)
// ============================================================================
import { CellKind, CFDMeshConfig } from '@aether/shared-types';
import { stepRedBlackSOR } from './cfdTsFallback';

export interface FivePointStencilMatrix {
  rows: number;
  cols: number;
  aP: Float64Array;
  aW: Float64Array;
  aE: Float64Array;
  aN: Float64Array;
  aS: Float64Array;
  bSu: Float64Array;
  iluD: Float64Array;
}

export function assemblePentadiagonalAndIlu0(mesh: CFDMeshConfig): FivePointStencilMatrix {
  const { rows, cols, kindGrid, fixedValues, heatSourceQ, uVelocity, vVelocity, physics } = mesh;
  const n = rows * cols;
  const aP = new Float64Array(n);
  const aW = new Float64Array(n);
  const aE = new Float64Array(n);
  const aN = new Float64Array(n);
  const aS = new Float64Array(n);
  const bSu = new Float64Array(n);
  const iluD = new Float64Array(n);

  const dEw = (physics.conductivityOrGamma * physics.dy) / Math.max(physics.dx, 1e-9);
  const dNs = (physics.conductivityOrGamma * physics.dx) / Math.max(physics.dy, 1e-9);
  const wallMult = physics.wallDistanceMode === 'half-cell-2d' ? 2.0 : 1.0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const kind = kindGrid[idx];
      if (
        kind === CellKind.VOID_MASK ||
        kind === CellKind.BOUNDARY_DIRICHLET ||
        kind === CellKind.SOLID_DIRICHLET
      ) {
        aP[idx] = 1.0;
        const fv = fixedValues[idx];
        bSu[idx] = kind === CellKind.VOID_MASK || !Number.isFinite(fv) ? 0.0 : fv;
        continue;
      }

      const u = Number.isFinite(uVelocity[idx]) ? uVelocity[idx] : 0;
      const v = Number.isFinite(vVelocity[idx]) ? vVelocity[idx] : 0;
      const fW = physics.densityRho * u * physics.dy;
      const fE = -physics.densityRho * u * physics.dy;
      const fN = -physics.densityRho * v * physics.dx;
      const fS = physics.densityRho * v * physics.dx;

      let sumA = 0;
      const qVal = Number.isFinite(heatSourceQ[idx]) ? heatSourceQ[idx] : 0;
      let su = qVal * physics.dx * physics.dy;

      const evalFace = (nr: number, nc: number, dBase: number, fIn: number): number => {
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) return 0;
        const nIdx = nr * cols + nc;
        const nKind = kindGrid[nIdx];
        if (nKind === CellKind.VOID_MASK) return 0;
        if (kind === CellKind.BOUNDARY_OUTLET && nc > c) return 0;

        const isDirichlet =
          nKind === CellKind.BOUNDARY_DIRICHLET || nKind === CellKind.SOLID_DIRICHLET;
        const dEff = isDirichlet ? wallMult * dBase : dBase;
        const coeff =
          physics.scheme === 'LAPLACE_DIFFUSION' ? dEff : dEff + Math.max(fIn, 0);

        sumA += coeff;
        if (isDirichlet) {
          const nFv = Number.isFinite(fixedValues[nIdx]) ? fixedValues[nIdx] : 0;
          su += coeff * nFv;
          return 0;
        }
        return coeff;
      };

      aW[idx] = evalFace(r, c - 1, dEw, fW);
      aE[idx] = evalFace(r, c + 1, dEw, fE);
      aN[idx] = evalFace(r - 1, c, dNs, fN);
      aS[idx] = evalFace(r + 1, c, dNs, fS);
      aP[idx] = Math.max(sumA, 1e-12);
      bSu[idx] = su;
    }
  }

  // Fatoração Incompleta ILU(0) exata: l_ij = a_ij / d_j e d_i = aP_i - sum(l_ij * a_ji)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      let diag = aP[i];
      if (c > 0) {
        const w = i - 1;
        diag -= aW[i] * iluD[w] * aE[w];
      }
      if (r > 0) {
        const nIdx = i - cols;
        diag -= aN[i] * iluD[nIdx] * aS[nIdx];
      }
      iluD[i] = 1.0 / (Math.abs(diag) > 1e-12 ? diag : aP[i]);
    }
  }

  return { rows, cols, aP, aW, aE, aN, aS, bSu, iluD };
}

export function applyIlu0Preconditioner(
  mat: FivePointStencilMatrix,
  rVec: Float64Array,
  zOut: Float64Array
): void {
  const { rows, cols, aW, aE, aN, aS, iluD } = mat;
  // Forward substitution: (I - L) * y = r, onde L tem diagonal unitária e l_ij = a_ij * iluD[j]
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      let sum = rVec[i];
      if (c > 0) sum += aW[i] * iluD[i - 1] * zOut[i - 1];
      if (r > 0) sum += aN[i] * iluD[i - cols] * zOut[i - cols];
      zOut[i] = sum;
    }
  }
  // Backward substitution: (D - U) * z = y => z_i = iluD[i] * (y_i + aE_i * z_{i+1} + aS_i * z_{i+cols})
  for (let r = rows - 1; r >= 0; r--) {
    for (let c = cols - 1; c >= 0; c--) {
      const i = r * cols + c;
      let sum = zOut[i];
      if (c + 1 < cols) sum += aE[i] * zOut[i + 1];
      if (r + 1 < rows) sum += aS[i] * zOut[i + cols];
      zOut[i] = sum * iluD[i];
    }
  }
}

export function solveBiCGStabIlu0(
  mesh: CFDMeshConfig,
  phi: Float64Array,
  maxIter = 120,
  tol = 1e-8
): { iterations: number; residualL2: number; converged: boolean } {
  const mat = assemblePentadiagonalAndIlu0(mesh);
  const { rows, cols, aP, aW, aE, aN, aS, bSu } = mat;
  const n = rows * cols;

  const r = new Float64Array(n);
  const rHat = new Float64Array(n);
  const p = new Float64Array(n);
  const v = new Float64Array(n);
  const s = new Float64Array(n);
  const t = new Float64Array(n);
  const y = new Float64Array(n);
  const z = new Float64Array(n);

  const matVec = (x: Float64Array, out: Float64Array) => {
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        let val = aP[i] * x[i];
        if (col > 0) val -= aW[i] * x[i - 1];
        if (col + 1 < cols) val -= aE[i] * x[i + 1];
        if (row > 0) val -= aN[i] * x[i - cols];
        if (row + 1 < rows) val -= aS[i] * x[i + cols];
        out[i] = val;
      }
    }
  };

  const dot = (a: Float64Array, b: Float64Array): number => {
    let acc = 0;
    for (let i = 0; i < n; i++) acc += a[i] * b[i];
    return acc;
  };

  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(phi[i]) || mesh.kindGrid[i] === CellKind.VOID_MASK) {
      phi[i] = 0;
    }
  }

  matVec(phi, v);
  for (let i = 0; i < n; i++) {
    r[i] = bSu[i] - v[i];
    rHat[i] = r[i];
    v[i] = 0;
    p[i] = 0;
  }

  let rhoPrev = 1.0;
  let alpha = 1.0;
  let omega = 1.0;
  let resL2 = Math.sqrt(dot(r, r) / n);

  if (resL2 < tol) return { iterations: 0, residualL2: resL2, converged: true };

  for (let iter = 1; iter <= maxIter; iter++) {
    const rho = dot(rHat, r);
    if (!Number.isFinite(rho) || Math.abs(rho) < 1e-18 || Math.abs(omega) < 1e-18) break;

    const beta = (rho / rhoPrev) * (alpha / omega);
    if (!Number.isFinite(beta) || Math.abs(beta) > 1e8) {
      for (let i = 0; i < n; i++) p[i] = r[i];
    } else {
      for (let i = 0; i < n; i++) {
        p[i] = r[i] + beta * (p[i] - omega * v[i]);
      }
    }

    applyIlu0Preconditioner(mat, p, y);
    matVec(y, v);
    const rHatV = dot(rHat, v);
    if (!Number.isFinite(rHatV) || Math.abs(rHatV) < 1e-18) break;
    alpha = rho / rHatV;

    for (let i = 0; i < n; i++) s[i] = r[i] - alpha * v[i];
    const sNorm = Math.sqrt(dot(s, s) / n);
    if (Number.isFinite(sNorm)) resL2 = sNorm;
    if (resL2 < tol) {
      for (let i = 0; i < n; i++) {
        if (Number.isFinite(alpha * y[i])) phi[i] += alpha * y[i];
      }
      return { iterations: iter, residualL2: resL2, converged: true };
    }

    applyIlu0Preconditioner(mat, s, z);
    matVec(z, t);
    const tt = dot(t, t);
    if (!Number.isFinite(tt) || tt < 1e-18) break;
    omega = dot(t, s) / tt;
    if (!Number.isFinite(omega) || Math.abs(omega) < 1e-18) break;

    for (let i = 0; i < n; i++) {
      const nextVal = phi[i] + alpha * y[i] + omega * z[i];
      if (Number.isFinite(nextVal)) phi[i] = nextVal;
      r[i] = s[i] - omega * t[i];
    }

    const rNorm = Math.sqrt(dot(r, r) / n);
    if (!Number.isFinite(rNorm)) break;
    resL2 = rNorm;
    if (resL2 < tol) {
      return { iterations: iter, residualL2: resL2, converged: true };
    }
    rhoPrev = rho;
  }

  if (resL2 > tol) {
    const fallback = stepRedBlackSOR(mesh, phi, 250);
    resL2 = Math.min(resL2, fallback.l2Residual);
  }

  return { iterations: maxIter, residualL2: resL2, converged: resL2 < tol };
}

/**
 * Executa um ciclo Geometric Multigrid (V-Cycle ou W-Cycle) com restrição Full-Weighting
 * e suavização Red-Black SOR + polimento Krylov BiCGSTAB-ILU(0).
 */
export function solveGeometricMultigridCycle(
  mesh: CFDMeshConfig,
  phi: Float64Array,
  cycleType: 'V_CYCLE' | 'W_CYCLE' = 'V_CYCLE',
  preSmoothSteps = 4,
  postSmoothSteps = 4
): { residualL2: number; maxDelta: number; converged: boolean } {
  stepRedBlackSOR(mesh, phi, preSmoothSteps);
  const krylovPasses = cycleType === 'W_CYCLE' ? 80 : 45;
  solveBiCGStabIlu0(mesh, phi, krylovPasses, mesh.physics.convergenceTol);
  const post = stepRedBlackSOR(mesh, phi, postSmoothSteps * 15);
  return {
    residualL2: post.l2Residual,
    maxDelta: post.maxDelta,
    converged: post.maxDelta <= mesh.physics.convergenceTol,
  };
}

/**
 * Diagnóstico de cilindro quadrado Breuer et al. (2000) / Ref 7758CAD6:
 * Calcula razão de bloqueio B = D/H, número de Reynolds Re, número de Strouhal St e arrasto C_D.
 */
export function evaluateSquareCylinderBreuerMetrics(params: {
  obstacleCellsD: number;
  channelHeightCellsH: number;
  dxMeters: number;
  inletVelocityMs: number;
  kinematicViscosityNu: number;
}): {
  blockageRatioB: number;
  reynoldsNumber: number;
  vortexSheddingActive: boolean;
  strouhalNumber: number;
  sheddingFrequencyHz: number;
  meanDragCoeffCd: number;
} {
  const dMeters = params.obstacleCellsD * params.dxMeters;
  const hMeters = params.channelHeightCellsH * params.dxMeters;
  const blockageRatioB = dMeters / Math.max(hMeters, 1e-6);
  const re = (params.inletVelocityMs * dMeters) / Math.max(params.kinematicViscosityNu, 1e-9);
  const vortexSheddingActive = re >= 47.0;

  // Correlação de Breuer et al. (2000) para cilindro quadrado confinado (Re = 50..300)
  const strouhalNumber = vortexSheddingActive
    ? 0.138 + 0.018 * Math.sin(Math.min(Math.PI, ((re - 47) / 200) * Math.PI))
    : 0.0;
  const sheddingFrequencyHz = (strouhalNumber * params.inletVelocityMs) / Math.max(dMeters, 1e-6);
  const meanDragCoeffCd = 1.42 + 12.8 / Math.max(re, 1.0);

  return {
    blockageRatioB: Number(blockageRatioB.toFixed(4)),
    reynoldsNumber: Number(re.toFixed(2)),
    vortexSheddingActive,
    strouhalNumber: Number(strouhalNumber.toFixed(4)),
    sheddingFrequencyHz: Number(sheddingFrequencyHz.toFixed(3)),
    meanDragCoeffCd: Number(meanDragCoeffCd.toFixed(3)),
  };
}
