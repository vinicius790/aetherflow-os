import { CellKind, CFDMeshConfig, CFDPresetId } from '@aether/shared-types';
import { solveDivergenceFreeVelocityField } from './velocityProjection';

/**
 * PRESET 1 — Ref: Vídeo 1FB67001 ("2D Steady State Temperature Profile - Complex Geometry (ii)")
 * Placa em L: 2L x 2L (L = 0.5m, dx=dy=0.1m). Parede esquerda = 200°C, faces internas do recorte = 50°C,
 * demais paredes externas = 0°C, k = 10 W/(m·K).
 */
export function createLShapeConductionPreset(subdivision = 1): CFDMeshConfig {
  const Lcells = 5 * subdivision;
  const rows = 2 * Lcells + 2;
  const cols = 2 * Lcells + 2;
  const total = rows * cols;

  const kindGrid = new Uint8Array(total).fill(CellKind.FLUID_INTERIOR);
  const fixedValues = new Float64Array(total);
  const heatSourceQ = new Float64Array(total);
  const uVelocity = new Float64Array(total);
  const vVelocity = new Float64Array(total);

  const mid = 1 + Lcells;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (r < mid && c > mid) {
        kindGrid[i] = CellKind.VOID_MASK;
        continue;
      }
      if ((r === mid && c >= mid) || (c === mid && r <= mid)) {
        kindGrid[i] = CellKind.BOUNDARY_DIRICHLET;
        fixedValues[i] = 50;
        continue;
      }
      if (c === 0) {
        kindGrid[i] = CellKind.BOUNDARY_DIRICHLET;
        fixedValues[i] = r === 0 || r === rows - 1 ? 100 : 200;
        continue;
      }
      if (r === 0 || r === rows - 1 || c === cols - 1) {
        kindGrid[i] = CellKind.BOUNDARY_DIRICHLET;
        fixedValues[i] = 0;
      }
    }
  }

  return {
    presetId: 'l-shape-conduction',
    rows,
    cols,
    kindGrid,
    fixedValues,
    heatSourceQ,
    uVelocity,
    vVelocity,
    physics: {
      dx: 0.1 / subdivision,
      dy: 0.1 / subdivision,
      conductivityOrGamma: 10,
      densityRho: 1,
      inletVelocityU: 0,
      scheme: 'LAPLACE_DIFFUSION',
      wallDistanceMode: 'boundary-node-1d',
      relaxationOmega: 1.65,
      convergenceTol: 1e-7,
    },
  };
}

/**
 * PRESET 2 — Ref: Vídeo 1CE1F232 ("Cavity Flow - Double Slip Wall")
 * Malha 18x18 (16x16 = 256 células internas). Topo phi=1 (u=+U), Base phi=0 (u=-U), Laterais phi=0.5.
 */
export function createCavityDoubleSlipPreset(): CFDMeshConfig {
  const N = 18;
  const total = N * N;
  const kindGrid = new Uint8Array(total).fill(CellKind.FLUID_INTERIOR);
  const fixedValues = new Float64Array(total);
  const heatSourceQ = new Float64Array(total);
  const uVelocity = new Float64Array(total);
  const vVelocity = new Float64Array(total);

  for (let r = 0; r < N; r++) {
    const yNorm = 1 - r / (N - 1);
    for (let c = 0; c < N; c++) {
      const xNorm = c / (N - 1);
      const i = r * N + c;

      uVelocity[i] = Math.cos(Math.PI * (1 - yNorm)) * Math.sin(Math.PI * xNorm);
      vVelocity[i] = -Math.sin(Math.PI * xNorm) * Math.sin(2 * Math.PI * yNorm) * 0.65;

      if (r === 0) {
        kindGrid[i] = CellKind.BOUNDARY_DIRICHLET;
        fixedValues[i] = 1.0;
        uVelocity[i] = 1.0;
        vVelocity[i] = 0.0;
      } else if (r === N - 1) {
        kindGrid[i] = CellKind.BOUNDARY_DIRICHLET;
        fixedValues[i] = 0.0;
        uVelocity[i] = -1.0;
        vVelocity[i] = 0.0;
      } else if (c === 0 || c === N - 1) {
        kindGrid[i] = CellKind.BOUNDARY_DIRICHLET;
        fixedValues[i] = 0.5;
        uVelocity[i] = 0.0;
        vVelocity[i] = 0.0;
      }
    }
  }

  return {
    presetId: 'cavity-double-slip',
    rows: N,
    cols: N,
    kindGrid,
    fixedValues,
    heatSourceQ,
    uVelocity,
    vVelocity,
    physics: {
      dx: 0.063,
      dy: 0.063,
      conductivityOrGamma: 0.1,
      densityRho: 1.0,
      inletVelocityU: 1.0,
      scheme: 'FVM_UPWIND',
      wallDistanceMode: 'half-cell-2d',
      relaxationOmega: 0.9,
      convergenceTol: 1e-6,
    },
  };
}

/**
 * PRESET 3 — Ref: Vídeo 7758CAD6 ("Flow Over a Square Body")
 * Canal 24x34 com Inlet (phi=1), Outlet (dphi/dn=0), Symmetry topo/base e obstáculo sólido quadrado (phi=0).
 */
export function createBluffSquareBodyPreset(): CFDMeshConfig {
  const rows = 24;
  const cols = 34;
  const total = rows * cols;
  const kindGrid = new Uint8Array(total).fill(CellKind.FLUID_INTERIOR);
  const fixedValues = new Float64Array(total);
  const heatSourceQ = new Float64Array(total);
  const uVelocity = new Float64Array(total).fill(1.0);
  const vVelocity = new Float64Array(total).fill(0.0);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c === 0) {
        kindGrid[i] = CellKind.BOUNDARY_DIRICHLET;
        fixedValues[i] = 1.0;
      } else if (c === cols - 1) {
        kindGrid[i] = CellKind.BOUNDARY_OUTLET;
      } else if (r === 0 || r === rows - 1) {
        kindGrid[i] = CellKind.BOUNDARY_NEUMANN_SYMMETRY;
      } else if (r >= 9 && r <= 14 && c >= 8 && c <= 13) {
        kindGrid[i] = CellKind.SOLID_DIRICHLET;
        fixedValues[i] = 0.0;
        uVelocity[i] = 0;
        vVelocity[i] = 0;
      }
    }
  }

  return {
    presetId: 'bluff-square-body',
    rows,
    cols,
    kindGrid,
    fixedValues,
    heatSourceQ,
    uVelocity,
    vVelocity,
    physics: {
      dx: 0.05,
      dy: 0.05,
      conductivityOrGamma: 0.1,
      densityRho: 1.0,
      inletVelocityU: 1.0,
      scheme: 'FVM_UPWIND',
      wallDistanceMode: 'half-cell-2d',
      relaxationOmega: 0.95,
      convergenceTol: 1e-6,
    },
  };
}

/**
 * PRESET 4 — Data Center Hall-B (L-Wing AI GPU Cluster Live Digital Twin)
 * Combina sala em L + CRAC Cold Air Inlet (18°C) + pilares estruturais + fontes térmicas de Racks H100/GB200!
 */
export function createDcHallBLivePreset(inletVelocityU = 1.35, heatScale = 1.0): CFDMeshConfig {
  const rows = 22;
  const cols = 30;
  const total = rows * cols;
  const kindGrid = new Uint8Array(total).fill(CellKind.FLUID_INTERIOR);
  const fixedValues = new Float64Array(total).fill(22.0);
  const heatSourceQ = new Float64Array(total);
  const uVelocity = new Float64Array(total).fill(inletVelocityU);
  const vVelocity = new Float64Array(total);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      // L-Wing architectural cutout (top-right utility vault)
      if (r < 8 && c > 19) {
        kindGrid[i] = CellKind.VOID_MASK;
        continue;
      }
      // Left CRAC supply diffuser bank (18°C chilled air)
      if (c === 0) {
        kindGrid[i] = CellKind.BOUNDARY_DIRICHLET;
        fixedValues[i] = 18.0;
        continue;
      }
      // Right return plenum outlet
      if (c === cols - 1) {
        kindGrid[i] = CellKind.BOUNDARY_OUTLET;
        continue;
      }
      // Insulated perimeter walls
      if (r === 0 || r === rows - 1 || (r === 8 && c >= 19) || (c === 19 && r <= 8)) {
        kindGrid[i] = CellKind.BOUNDARY_NEUMANN_SYMMETRY;
        continue;
      }
      // Structural concrete column obstacle inside hall
      if (r >= 10 && r <= 12 && c >= 13 && c <= 15) {
        kindGrid[i] = CellKind.SOLID_DIRICHLET;
        fixedValues[i] = 24.0;
        continue;
      }
      // High-density AI GPU Rack Rows (injecting volumetric heat load q_dot)
      const inRackRowA = r >= 4 && r <= 6 && c >= 5 && c <= 14;
      const inRackRowB = r >= 14 && r <= 16 && c >= 6 && c <= 22;
      if (inRackRowA || inRackRowB) {
        // Rack B-14 hotspot cluster
        const isHotRackB14 = r >= 14 && r <= 16 && c >= 16 && c <= 18;
        heatSourceQ[i] = (isHotRackB14 ? 540 : 280) * heatScale;
      }
    }
  }

  const base: CFDMeshConfig = {
    presetId: 'dc-hall-b-live',
    rows,
    cols,
    kindGrid,
    fixedValues,
    heatSourceQ,
    uVelocity,
    vVelocity,
    physics: {
      dx: 0.25,
      dy: 0.25,
      conductivityOrGamma: 0.35,
      densityRho: 1.204,
      inletVelocityU,
      scheme: 'FVM_POWER_LAW',
      wallDistanceMode: 'half-cell-2d',
      relaxationOmega: 0.9,
      convergenceTol: 1e-5,
    },
  };

  const { uVelocity: uSolved, vVelocity: vSolved } = solveDivergenceFreeVelocityField(
    base,
    inletVelocityU,
    120
  );
  base.uVelocity = uSolved;
  base.vVelocity = vSolved;
  return base;
}

export function createPresetById(presetId: CFDPresetId): CFDMeshConfig {
  switch (presetId) {
    case 'l-shape-conduction':
      return createLShapeConductionPreset(1);
    case 'cavity-double-slip':
      return createCavityDoubleSlipPreset();
    case 'bluff-square-body':
      return createBluffSquareBodyPreset();
    case 'dc-hall-b-live':
      return createDcHallBLivePreset(1.35, 1.0);
  }
}

export function initializeScalarField(mesh: CFDMeshConfig): Float64Array {
  const { rows, cols, kindGrid, fixedValues, presetId } = mesh;
  const phi = new Float64Array(rows * cols);
  const defaultInterior = presetId === 'dc-hall-b-live' ? 24.0 : 0.0;

  for (let i = 0; i < phi.length; i++) {
    const k = kindGrid[i] as CellKind;
    if (k === CellKind.BOUNDARY_DIRICHLET || k === CellKind.SOLID_DIRICHLET) {
      phi[i] = fixedValues[i];
    } else if (k === CellKind.VOID_MASK) {
      phi[i] = NaN;
    } else {
      phi[i] = defaultInterior;
    }
  }
  return phi;
}
