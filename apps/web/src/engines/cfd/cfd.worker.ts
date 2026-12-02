import {
  CFDMeshConfig,
  ResidualSample,
  SolverTelemetrySnapshot,
} from '@aether/shared-types';
import { BatchStepResult, stepRedBlackSOR } from './cfdTsFallback';
import { initializeScalarField } from './presets';

export type CfdWorkerState = 'IDLE' | 'RUNNING' | 'PAUSED' | 'CONVERGED';

export type CfdWorkerCommand =
  | {
      type: 'INIT';
      mesh: CFDMeshConfig;
      initialPhi?: Float64Array;
      iterationsPerBatch?: number;
      autoStart?: boolean;
    }
  | {
      type: 'STEP';
      iterationsPerBatch?: number;
    }
  | {
      type: 'START';
      iterationsPerBatch?: number;
    }
  | {
      type: 'PAUSE';
    }
  | {
      type: 'RESET';
      initialPhi?: Float64Array;
    };

export type CfdWorkerResponse =
  | {
      type: 'SNAPSHOT';
      snapshot: SolverTelemetrySnapshot;
    }
  | {
      type: 'STATUS';
      state: CfdWorkerState;
      iteration: number;
      message?: string;
    }
  | {
      type: 'ERROR';
      error: string;
    };

interface CfdWorkerGlobalScope {
  onmessage: ((event: MessageEvent<CfdWorkerCommand>) => void) | null;
  postMessage(message: CfdWorkerResponse, transfer?: Transferable[]): void;
}

const TARGET_FPS = 60;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;
const DEFAULT_ITERATIONS_PER_BATCH = 10;
const MAX_RESIDUAL_HISTORY = 500;

const workerScope = self as unknown as CfdWorkerGlobalScope;

let activeMesh: CFDMeshConfig | null = null;
let phi: Float64Array | null = null;
let iteration = 0;
let converged = false;
let running = false;
let defaultBatchIterations = DEFAULT_ITERATIONS_PER_BATCH;
let residualHistory: ResidualSample[] = [];
let lastEmitTime = -Infinity;
let lastBatchResult: BatchStepResult | null = null;
let hasUnemittedStep = false;
let tickTimerId: ReturnType<typeof setTimeout> | null = null;

function clearScheduledTick(): void {
  if (tickTimerId !== null) {
    clearTimeout(tickTimerId);
    tickTimerId = null;
  }
}

function postStatus(state: CfdWorkerState, message?: string): void {
  workerScope.postMessage({
    type: 'STATUS',
    state,
    iteration,
    message,
  });
}

function postError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  workerScope.postMessage({
    type: 'ERROR',
    error: message,
  });
}

function sanitizeBatchIterations(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.floor(value));
}

function createInitialField(mesh: CFDMeshConfig, initialPhi?: Float64Array): Float64Array {
  const expectedLength = mesh.rows * mesh.cols;
  if (initialPhi && initialPhi.length === expectedLength) {
    return new Float64Array(initialPhi);
  }
  return initializeScalarField(mesh);
}

function appendResidualSample(sample: ResidualSample): void {
  residualHistory.push(sample);
  if (residualHistory.length > MAX_RESIDUAL_HISTORY) {
    residualHistory.shift();
  }
}

function computeInitialSnapshotResult(mesh: CFDMeshConfig, field: Float64Array): BatchStepResult {
  // Run 0 iterations? stepRedBlackSOR with 0 iterations skips relaxation and computes domain stats cleanly.
  return stepRedBlackSOR(mesh, field, 0);
}

function emitSnapshot(result: BatchStepResult, force: boolean): boolean {
  if (!phi) return false;

  const now = performance.now();
  if (!force && now - lastEmitTime < FRAME_INTERVAL_MS) {
    return false;
  }

  lastEmitTime = now;
  hasUnemittedStep = false;

  // Clone before transferring ownership so the worker retains its working buffer.
  const transferableField = new Float64Array(phi);
  const snapshot: SolverTelemetrySnapshot = {
    iteration,
    residualL2: result.l2Residual,
    residualLInf: result.maxDelta,
    maxPeclet: result.maxPeclet,
    maxFalseDiffusionRatio: result.maxFalseDiffusionRatio,
    converged,
    stats: result.stats,
    scalarField: transferableField,
    residualHistory: residualHistory.slice(),
  };

  workerScope.postMessage({ type: 'SNAPSHOT', snapshot }, [transferableField.buffer]);
  return true;
}

function executeBatch(batchIterations: number): { result: BatchStepResult; justConverged: boolean } {
  if (!activeMesh || !phi) {
    throw new Error('CFD worker is not initialized. Send an INIT command first.');
  }

  const result = stepRedBlackSOR(activeMesh, phi, batchIterations);
  iteration += batchIterations;

  appendResidualSample({
    iter: iteration,
    l2: result.l2Residual,
    lInf: result.maxDelta,
  });

  const tol = activeMesh.physics.convergenceTol;
  const isConverged = result.maxDelta <= tol || result.l2Residual <= tol;
  converged = isConverged;
  lastBatchResult = result;
  hasUnemittedStep = true;

  return { result, justConverged: isConverged };
}

function scheduleNextTick(): void {
  clearScheduledTick();
  if (!running) return;
  tickTimerId = setTimeout(runLoopTick, 0);
}

function runLoopTick(): void {
  tickTimerId = null;
  if (!running || !activeMesh || !phi) return;

  try {
    const { result, justConverged } = executeBatch(defaultBatchIterations);
    emitSnapshot(result, justConverged);

    if (justConverged) {
      running = false;
      postStatus('CONVERGED', `Converged at iteration ${iteration}.`);
      return;
    }

    scheduleNextTick();
  } catch (err) {
    running = false;
    clearScheduledTick();
    postError(err);
    postStatus('PAUSED', 'Solver stopped due to execution error.');
  }
}

function handleInit(cmd: Extract<CfdWorkerCommand, { type: 'INIT' }>): void {
  clearScheduledTick();
  running = false;

  activeMesh = cmd.mesh;
  defaultBatchIterations = sanitizeBatchIterations(
    cmd.iterationsPerBatch,
    DEFAULT_ITERATIONS_PER_BATCH
  );
  phi = createInitialField(activeMesh, cmd.initialPhi);
  iteration = 0;
  converged = false;
  residualHistory = [];
  lastEmitTime = -Infinity;
  hasUnemittedStep = false;

  const initialResult = computeInitialSnapshotResult(activeMesh, phi);
  lastBatchResult = initialResult;
  emitSnapshot(initialResult, true);

  if (cmd.autoStart) {
    running = true;
    postStatus('RUNNING');
    scheduleNextTick();
  } else {
    postStatus('IDLE');
  }
}

function handleStep(cmd: Extract<CfdWorkerCommand, { type: 'STEP' }>): void {
  if (!activeMesh || !phi) {
    postError(new Error('Cannot STEP before INIT.'));
    return;
  }

  clearScheduledTick();
  running = false;

  const batchIters = sanitizeBatchIterations(cmd.iterationsPerBatch, defaultBatchIterations);
  const { result, justConverged } = executeBatch(batchIters);
  emitSnapshot(result, true);
  postStatus(justConverged ? 'CONVERGED' : 'PAUSED');
}

function handleStart(cmd: Extract<CfdWorkerCommand, { type: 'START' }>): void {
  if (!activeMesh || !phi) {
    postError(new Error('Cannot START before INIT.'));
    return;
  }

  if (cmd.iterationsPerBatch !== undefined) {
    defaultBatchIterations = sanitizeBatchIterations(
      cmd.iterationsPerBatch,
      defaultBatchIterations
    );
  }

  if (converged) {
    if (lastBatchResult && hasUnemittedStep) {
      emitSnapshot(lastBatchResult, true);
    }
    postStatus('CONVERGED', 'Mesh has already reached convergence tolerance.');
    return;
  }

  if (running) {
    return;
  }

  running = true;
  postStatus('RUNNING');
  scheduleNextTick();
}

function handlePause(): void {
  clearScheduledTick();
  const wasRunning = running;
  running = false;

  if (hasUnemittedStep && lastBatchResult) {
    emitSnapshot(lastBatchResult, true);
  }

  if (wasRunning || activeMesh) {
    postStatus(converged ? 'CONVERGED' : 'PAUSED');
  }
}

function handleReset(cmd: Extract<CfdWorkerCommand, { type: 'RESET' }>): void {
  if (!activeMesh) {
    postError(new Error('Cannot RESET before INIT.'));
    return;
  }

  clearScheduledTick();
  running = false;

  phi = createInitialField(activeMesh, cmd.initialPhi);
  iteration = 0;
  converged = false;
  residualHistory = [];
  lastEmitTime = -Infinity;
  hasUnemittedStep = false;

  const resetResult = computeInitialSnapshotResult(activeMesh, phi);
  lastBatchResult = resetResult;
  emitSnapshot(resetResult, true);
  postStatus('IDLE');
}

workerScope.onmessage = (event: MessageEvent<CfdWorkerCommand>) => {
  const cmd = event.data;
  try {
    switch (cmd.type) {
      case 'INIT':
        handleInit(cmd);
        break;
      case 'STEP':
        handleStep(cmd);
        break;
      case 'START':
        handleStart(cmd);
        break;
      case 'PAUSE':
        handlePause();
        break;
      case 'RESET':
        handleReset(cmd);
        break;
      default: {
        const exhaustive: never = cmd;
        throw new Error(`Unsupported CFD worker command: ${JSON.stringify(exhaustive)}`);
      }
    }
  } catch (err) {
    postError(err);
  }
};
