import { CellKind, CFDMeshConfig } from '@aether/shared-types';

/**
 * Resolve um campo potencial / projeção de Chorin simplificada (div u = 0)
 * contornando quaisquer obstáculos sólidos desenhados pelo usuário no CFD Studio.
 */
export function solveDivergenceFreeVelocityField(
  mesh: CFDMeshConfig,
  inletU: number,
  iterations = 140
): { uVelocity: Float64Array; vVelocity: Float64Array } {
  const { rows, cols, kindGrid, physics } = mesh;
  const total = rows * cols;
  const psi = new Float64Array(total);
  const uVel = new Float64Array(total);
  const vVel = new Float64Array(total);

  // Initialize linear potential phi = U * x
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      psi[r * cols + c] = inletU * c * physics.dx;
    }
  }

  // Solve Laplace(psi) = 0 with zero normal gradient at walls/obstacles
  const omega = 1.55;
  for (let it = 0; it < iterations; it++) {
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const idx = r * cols + c;
        const k = kindGrid[idx] as CellKind;
        if (k === CellKind.VOID_MASK || k === CellKind.SOLID_DIRICHLET) continue;

        let sum = 0;
        let cnt = 0;
        const nbs = [idx - 1, idx + 1, idx - cols, idx + cols];
        for (const nIdx of nbs) {
          const nk = kindGrid[nIdx] as CellKind;
          if (nk !== CellKind.VOID_MASK && nk !== CellKind.SOLID_DIRICHLET) {
            sum += psi[nIdx];
            cnt++;
          }
        }
        if (cnt > 0) {
          const target = sum / cnt;
          psi[idx] = psi[idx] + omega * (target - psi[idx]);
        }
      }
    }
  }

  // Differentiate potential: u = d(psi)/dx, v = -d(psi)/dy (north positive)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const k = kindGrid[idx] as CellKind;
      if (k === CellKind.VOID_MASK || k === CellKind.SOLID_DIRICHLET) {
        uVel[idx] = 0;
        vVel[idx] = 0;
        continue;
      }
      if (c === 0) {
        uVel[idx] = inletU;
        vVel[idx] = 0;
        continue;
      }
      const leftIdx = c > 0 ? idx - 1 : idx;
      const rightIdx = c < cols - 1 ? idx + 1 : idx;
      const upIdx = r > 0 ? idx - cols : idx;
      const downIdx = r < rows - 1 ? idx + cols : idx;

      const leftOpen = kindGrid[leftIdx] !== CellKind.SOLID_DIRICHLET && kindGrid[leftIdx] !== CellKind.VOID_MASK;
      const rightOpen = kindGrid[rightIdx] !== CellKind.SOLID_DIRICHLET && kindGrid[rightIdx] !== CellKind.VOID_MASK;
      const upOpen = kindGrid[upIdx] !== CellKind.SOLID_DIRICHLET && kindGrid[upIdx] !== CellKind.VOID_MASK;
      const downOpen = kindGrid[downIdx] !== CellKind.SOLID_DIRICHLET && kindGrid[downIdx] !== CellKind.VOID_MASK;

      const pL = leftOpen ? psi[leftIdx] : psi[idx];
      const pR = rightOpen ? psi[rightIdx] : psi[idx];
      const pU = upOpen ? psi[upIdx] : psi[idx];
      const pD = downOpen ? psi[downIdx] : psi[idx];

      const dxSpan = ((leftOpen ? 1 : 0) + (rightOpen ? 1 : 0)) * physics.dx;
      const dySpan = ((upOpen ? 1 : 0) + (downOpen ? 1 : 0)) * physics.dy;

      uVel[idx] = dxSpan > 0 ? (pR - pL) / dxSpan : 0;
      vVel[idx] = dySpan > 0 ? (pD - pU) / dySpan : 0;
    }
  }

  return { uVelocity: uVel, vVelocity: vVel };
}
