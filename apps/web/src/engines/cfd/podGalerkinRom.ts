export interface PodRomModel {
  meanField: Float64Array;
  modes: Float64Array[];
  singularValues: Float64Array;
  energyCapturedPct: number;
}

export function reconstructFieldFromSparseSensors(
  rom: PodRomModel,
  sensorIndices: Int32Array,
  sensorReadings: Float64Array,
  tikhonovLambda = 1e-4
): Float64Array {
  const r = rom.modes.length;
  const N = rom.meanField.length;
  const A = new Float64Array(r * r);
  const b = new Float64Array(r);

  for (let i = 0; i < r; i++) {
    A[i * r + i] = tikhonovLambda;
    for (let s = 0; s < sensorIndices.length; s++) {
      const idx = sensorIndices[s];
      const deltaObs = sensorReadings[s] - rom.meanField[idx];
      b[i] += rom.modes[i][idx] * deltaObs;
      for (let j = 0; j < r; j++) {
        A[i * r + j] += rom.modes[i][idx] * rom.modes[j][idx];
      }
    }
  }

  const coeffs = solveSmallLinearSystem(A, b, r);
  const reconstructed = new Float64Array(rom.meanField);
  for (let k = 0; k < r; k++) {
    const ak = coeffs[k];
    const mode = rom.modes[k];
    for (let n = 0; n < N; n++) {
      reconstructed[n] += ak * mode[n];
    }
  }
  return reconstructed;
}

function solveSmallLinearSystem(A: Float64Array, b: Float64Array, n: number): Float64Array {
  const M = new Float64Array(A);
  const x = new Float64Array(b);
  for (let i = 0; i < n; i++) {
    let pivotRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(M[k * n + i]) > Math.abs(M[pivotRow * n + i])) pivotRow = k;
    }
    if (pivotRow !== i) {
      for (let j = i; j < n; j++) {
        const tmp = M[i * n + j];
        M[i * n + j] = M[pivotRow * n + j];
        M[pivotRow * n + j] = tmp;
      }
      const tb = x[i];
      x[i] = x[pivotRow];
      x[pivotRow] = tb;
    }
    const diag = Math.abs(M[i * n + i]) > 1e-12 ? M[i * n + i] : 1e-12;
    for (let k = i + 1; k < n; k++) {
      const f = M[k * n + i] / diag;
      for (let j = i; j < n; j++) M[k * n + j] -= f * M[i * n + j];
      x[k] -= f * x[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let sum = x[i];
    for (let j = i + 1; j < n; j++) sum -= M[i * n + j] * x[j];
    x[i] = sum / (Math.abs(M[i * n + i]) > 1e-12 ? M[i * n + i] : 1e-12);
  }
  return x;
}
