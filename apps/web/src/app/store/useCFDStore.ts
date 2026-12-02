import { create } from 'zustand';
import {
  CellKind,
  CFDMeshConfig,
  CFDPresetId,
  ColormapId,
  ResidualSample,
  SolverScheme,
  WallDistanceMode,
} from '@aether/shared-types';
import { createPresetById, initializeScalarField } from '@/engines/cfd/presets';
import { stepRedBlackSOR } from '@/engines/cfd/cfdTsFallback';
import { solveDivergenceFreeVelocityField } from '@/engines/cfd/velocityProjection';
import { aetherAudio } from '@/engines/audio/aetherAudioDspEngine';

export type PaintTool =
  | 'INSPECT'
  | 'SOLID_OBSTACLE'
  | 'DIRICHLET_HOT'
  | 'DIRICHLET_COLD'
  | 'SYMMETRY_WALL'
  | 'HEAT_SOURCE'
  | 'FLUID_ERASER';

interface CFDState {
  mesh: CFDMeshConfig;
  scalarField: Float64Array;
  iteration: number;
  residualL2: number;
  residualLInf: number;
  maxPeclet: number;
  maxFalseDiffusionRatio: number;
  converged: boolean;
  isSolving: boolean;
  activeStep: 1 | 2 | 3 | 4;
  colormap: ColormapId;
  paintTool: PaintTool;
  selectedCell: { row: number; col: number };
  layers: {
    heatmap: boolean;
    numericGrid: boolean;
    velocityVectors: boolean;
    streamlines: boolean;
    isotherms: boolean;
    stencilHighlight: boolean;
    kellyErrorOverlay: boolean;
  };
  stats: {
    activeCount: number;
    min: number;
    max: number;
    mean: number;
    sum: number;
    globalFluxImbalancePct: number;
  };
  residualHistory: ResidualSample[];

  loadPreset: (presetId: CFDPresetId, autoConverge?: boolean) => void;
  setActiveStep: (step: 1 | 2 | 3 | 4) => void;
  setColormap: (cm: ColormapId) => void;
  setPaintTool: (tool: PaintTool) => void;
  selectCell: (row: number, col: number) => void;
  toggleLayer: (layer: keyof CFDState['layers']) => void;
  setSolving: (solving: boolean) => void;
  stepIterations: (count: number) => void;
  convergeNow: (maxBatches?: number) => void;
  resetField: () => void;
  updatePhysics: (patch: Partial<CFDMeshConfig['physics']>) => void;
  paintCell: (row: number, col: number) => void;
  updateVelocityCell: (field: 'u' | 'v', row: number, col: number, value: number) => void;
  applyFinOpsCoupling: (heatScaleFactor: number, inletVelocityBoost: number) => void;
  setCustomCellValue: (row: number, col: number, value: number) => void;
}

function buildInitialState(presetId: CFDPresetId) {
  const mesh = createPresetById(presetId);
  const scalarField = initializeScalarField(mesh);
  const res = stepRedBlackSOR(mesh, scalarField, 220);
  const colormap: ColormapId = presetId === 'bluff-square-body' ? 'diverging-rdwhbu' : 'thermal';
  const defaultCell =
    presetId === 'l-shape-conduction'
      ? { row: 6, col: 6 }
      : presetId === 'cavity-double-slip'
        ? { row: 1, col: 1 }
        : { row: 11, col: 15 };

  return {
    mesh,
    scalarField,
    iteration: 220,
    residualL2: res.l2Residual,
    residualLInf: res.maxDelta,
    maxPeclet: res.maxPeclet,
    maxFalseDiffusionRatio: res.maxFalseDiffusionRatio,
    converged: res.maxDelta <= mesh.physics.convergenceTol,
    colormap,
    selectedCell: defaultCell,
    stats: res.stats,
    residualHistory: [{ iter: 220, l2: Math.max(res.l2Residual, 1e-10), lInf: Math.max(res.maxDelta, 1e-10) }],
  };
}

const init = buildInitialState('dc-hall-b-live');

export const useCFDStore = create<CFDState>((set, get) => ({
  ...init,
  isSolving: false,
  activeStep: 4,
  paintTool: 'INSPECT',
  layers: {
    heatmap: true,
    numericGrid: true,
    velocityVectors: true,
    streamlines: true,
    isotherms: false,
    stencilHighlight: true,
    kellyErrorOverlay: false,
  },

  loadPreset: (presetId, autoConverge = true) => {
    const mesh = createPresetById(presetId);
    const scalarField = initializeScalarField(mesh);
    let iteration = 0;
    let res = stepRedBlackSOR(mesh, scalarField, autoConverge ? 280 : 1);
    iteration = autoConverge ? 280 : 1;

    const history: ResidualSample[] = [
      { iter: iteration, l2: Math.max(res.l2Residual, 1e-10), lInf: Math.max(res.maxDelta, 1e-10) },
    ];

    const colormap: ColormapId = presetId === 'bluff-square-body' ? 'diverging-rdwhbu' : 'thermal';
    const selectedCell =
      presetId === 'l-shape-conduction'
        ? { row: 6, col: 5 }
        : presetId === 'cavity-double-slip'
          ? { row: 1, col: 1 }
          : presetId === 'bluff-square-body'
            ? { row: 11, col: 15 }
            : { row: 14, col: 17 };

    set({
      mesh,
      scalarField,
      iteration,
      residualL2: res.l2Residual,
      residualLInf: res.maxDelta,
      maxPeclet: res.maxPeclet,
      maxFalseDiffusionRatio: res.maxFalseDiffusionRatio,
      converged: res.maxDelta <= mesh.physics.convergenceTol,
      isSolving: false,
      colormap,
      selectedCell,
      stats: res.stats,
      residualHistory: history,
    });
  },

  setActiveStep: (activeStep) => set({ activeStep }),
  setColormap: (colormap) => set({ colormap }),
  setPaintTool: (paintTool) => set({ paintTool }),
  selectCell: (row, col) => set({ selectedCell: { row, col } }),
  toggleLayer: (layer) =>
    set((s) => ({ layers: { ...s.layers, [layer]: !s.layers[layer] } })),
  setSolving: (isSolving) => set({ isSolving }),

  stepIterations: (count) => {
    const { mesh, scalarField, iteration, residualHistory } = get();
    const nextField = new Float64Array(scalarField);
    const res = stepRedBlackSOR(mesh, nextField, count);
    const nextIter = iteration + count;
    const converged = res.maxDelta <= mesh.physics.convergenceTol;
    aetherAudio.updateSonificationTelemetry(res.l2Residual);

    const nextHistory = [
      ...residualHistory.slice(-79),
      { iter: nextIter, l2: Math.max(res.l2Residual, 1e-10), lInf: Math.max(res.maxDelta, 1e-10) },
    ];

    set({
      scalarField: nextField,
      iteration: nextIter,
      residualL2: res.l2Residual,
      residualLInf: res.maxDelta,
      maxPeclet: res.maxPeclet,
      maxFalseDiffusionRatio: res.maxFalseDiffusionRatio,
      converged,
      isSolving: converged ? false : get().isSolving,
      stats: res.stats,
      residualHistory: nextHistory,
    });
  },

  convergeNow: (maxBatches = 40) => {
    const { mesh, scalarField, iteration, residualHistory } = get();
    const nextField = new Float64Array(scalarField);
    let iter = iteration;
    const hist = [...residualHistory];
    let res = stepRedBlackSOR(mesh, nextField, 15);
    iter += 15;
    hist.push({ iter, l2: Math.max(res.l2Residual, 1e-10), lInf: Math.max(res.maxDelta, 1e-10) });

    for (let b = 1; b < maxBatches && res.maxDelta > mesh.physics.convergenceTol; b++) {
      res = stepRedBlackSOR(mesh, nextField, 20);
      iter += 20;
      hist.push({ iter, l2: Math.max(res.l2Residual, 1e-10), lInf: Math.max(res.maxDelta, 1e-10) });
    }

    set({
      scalarField: nextField,
      iteration: iter,
      residualL2: res.l2Residual,
      residualLInf: res.maxDelta,
      maxPeclet: res.maxPeclet,
      maxFalseDiffusionRatio: res.maxFalseDiffusionRatio,
      converged: res.maxDelta <= mesh.physics.convergenceTol,
      isSolving: false,
      stats: res.stats,
      residualHistory: hist.slice(-80),
    });
  },

  resetField: () => {
    const { mesh } = get();
    const scalarField = initializeScalarField(mesh);
    const res = stepRedBlackSOR(mesh, scalarField, 1);
    set({
      scalarField,
      iteration: 1,
      residualL2: res.l2Residual,
      residualLInf: res.maxDelta,
      maxPeclet: res.maxPeclet,
      maxFalseDiffusionRatio: res.maxFalseDiffusionRatio,
      converged: false,
      isSolving: false,
      stats: res.stats,
      residualHistory: [{ iter: 1, l2: Math.max(res.l2Residual, 1e-10), lInf: Math.max(res.maxDelta, 1e-10) }],
    });
  },

  updatePhysics: (patch) => {
    const { mesh } = get();
    const nextPhysics = { ...mesh.physics, ...patch };
    const nextMesh: CFDMeshConfig = {
      ...mesh,
      physics: nextPhysics,
    };

    if (patch.inletVelocityU !== undefined && mesh.presetId !== 'l-shape-conduction') {
      if (mesh.presetId === 'dc-hall-b-live' || mesh.presetId === 'bluff-square-body') {
        const vel = solveDivergenceFreeVelocityField(nextMesh, nextPhysics.inletVelocityU, 90);
        nextMesh.uVelocity = vel.uVelocity;
        nextMesh.vVelocity = vel.vVelocity;
      }
    }

    const nextField = new Float64Array(get().scalarField);
    const res = stepRedBlackSOR(nextMesh, nextField, 60);
    set({
      mesh: nextMesh,
      scalarField: nextField,
      iteration: get().iteration + 60,
      residualL2: res.l2Residual,
      residualLInf: res.maxDelta,
      maxPeclet: res.maxPeclet,
      maxFalseDiffusionRatio: res.maxFalseDiffusionRatio,
      converged: res.maxDelta <= nextPhysics.convergenceTol,
      stats: res.stats,
    });
  },

  paintCell: (row, col) => {
    const { mesh, paintTool } = get();
    if (paintTool === 'INSPECT') {
      set({ selectedCell: { row, col } });
      return;
    }
    const idx = row * mesh.cols + col;
    const kindGrid = new Uint8Array(mesh.kindGrid);
    const fixedValues = new Float64Array(mesh.fixedValues);
    const heatSourceQ = new Float64Array(mesh.heatSourceQ);
    const isThermalDc = mesh.presetId === 'dc-hall-b-live' || mesh.presetId === 'l-shape-conduction';

    switch (paintTool) {
      case 'SOLID_OBSTACLE':
        kindGrid[idx] = CellKind.SOLID_DIRICHLET;
        fixedValues[idx] = isThermalDc ? 25.0 : 0.0;
        heatSourceQ[idx] = 0;
        break;
      case 'DIRICHLET_HOT':
        kindGrid[idx] = CellKind.BOUNDARY_DIRICHLET;
        fixedValues[idx] = isThermalDc ? (mesh.presetId === 'l-shape-conduction' ? 200 : 85) : 1.0;
        heatSourceQ[idx] = 0;
        break;
      case 'DIRICHLET_COLD':
        kindGrid[idx] = CellKind.BOUNDARY_DIRICHLET;
        fixedValues[idx] = isThermalDc ? (mesh.presetId === 'l-shape-conduction' ? 0 : 18) : 0.0;
        heatSourceQ[idx] = 0;
        break;
      case 'SYMMETRY_WALL':
        kindGrid[idx] = CellKind.BOUNDARY_NEUMANN_SYMMETRY;
        heatSourceQ[idx] = 0;
        break;
      case 'HEAT_SOURCE':
        kindGrid[idx] = CellKind.FLUID_INTERIOR;
        heatSourceQ[idx] = isThermalDc ? 600 : 8.0;
        break;
      case 'FLUID_ERASER':
        kindGrid[idx] = CellKind.FLUID_INTERIOR;
        heatSourceQ[idx] = 0;
        break;
    }

    const nextMesh: CFDMeshConfig = { ...mesh, kindGrid, fixedValues, heatSourceQ };
    if (mesh.physics.inletVelocityU > 0 && paintTool === 'SOLID_OBSTACLE') {
      const vel = solveDivergenceFreeVelocityField(nextMesh, mesh.physics.inletVelocityU, 70);
      nextMesh.uVelocity = vel.uVelocity;
      nextMesh.vVelocity = vel.vVelocity;
    }

    const nextField = new Float64Array(get().scalarField);
    const res = stepRedBlackSOR(nextMesh, nextField, 45);
    set({
      mesh: nextMesh,
      scalarField: nextField,
      selectedCell: { row, col },
      iteration: get().iteration + 45,
      residualL2: res.l2Residual,
      residualLInf: res.maxDelta,
      maxPeclet: res.maxPeclet,
      maxFalseDiffusionRatio: res.maxFalseDiffusionRatio,
      stats: res.stats,
    });
  },

  updateVelocityCell: (field, row, col, value) => {
    const { mesh } = get();
    const idx = row * mesh.cols + col;
    const uVelocity = new Float64Array(mesh.uVelocity);
    const vVelocity = new Float64Array(mesh.vVelocity);
    if (field === 'u') uVelocity[idx] = value;
    else vVelocity[idx] = value;

    const nextMesh: CFDMeshConfig = { ...mesh, uVelocity, vVelocity };
    const nextField = new Float64Array(get().scalarField);
    const res = stepRedBlackSOR(nextMesh, nextField, 50);
    set({
      mesh: nextMesh,
      scalarField: nextField,
      iteration: get().iteration + 50,
      residualL2: res.l2Residual,
      residualLInf: res.maxDelta,
      maxPeclet: res.maxPeclet,
      maxFalseDiffusionRatio: res.maxFalseDiffusionRatio,
      stats: res.stats,
    });
  },

  applyFinOpsCoupling: (heatScaleFactor, inletVelocityBoost) => {
    const basePreset = createPresetById('dc-hall-b-live');
    const heatSourceQ = new Float64Array(basePreset.heatSourceQ.length);
    for (let i = 0; i < heatSourceQ.length; i++) {
      heatSourceQ[i] = basePreset.heatSourceQ[i] * heatScaleFactor;
    }
    const nextU = 1.35 + inletVelocityBoost;
    const nextMesh: CFDMeshConfig = {
      ...basePreset,
      heatSourceQ,
      physics: { ...basePreset.physics, inletVelocityU: nextU },
    };
    const vel = solveDivergenceFreeVelocityField(nextMesh, nextU, 90);
    nextMesh.uVelocity = vel.uVelocity;
    nextMesh.vVelocity = vel.vVelocity;

    const scalarField = initializeScalarField(nextMesh);
    const res = stepRedBlackSOR(nextMesh, scalarField, 220);
    set({
      mesh: nextMesh,
      scalarField,
      iteration: 220,
      residualL2: res.l2Residual,
      residualLInf: res.maxDelta,
      maxPeclet: res.maxPeclet,
      maxFalseDiffusionRatio: res.maxFalseDiffusionRatio,
      converged: res.maxDelta <= nextMesh.physics.convergenceTol,
      stats: res.stats,
    });
  },

  setCustomCellValue: (row, col, value) => {
    const { mesh, scalarField } = get();
    const nextField = new Float64Array(scalarField);
    nextField[row * mesh.cols + col] = value;
    set({ scalarField: nextField });
  },
}));

export type { SolverScheme, WallDistanceMode };
