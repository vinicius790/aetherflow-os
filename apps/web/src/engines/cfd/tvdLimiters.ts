export type TvdLimiterKind = 'UPWIND' | 'MINMOD' | 'VAN_LEER' | 'SUPERBEE' | 'QUICK_TVD' | 'UMIST';

export function evalTvdLimiter(r: number, kind: TvdLimiterKind): number {
  if (!Number.isFinite(r) || r <= 0) return 0;
  switch (kind) {
    case 'UPWIND':
      return 0;
    case 'MINMOD':
      return Math.min(1, r);
    case 'VAN_LEER':
      return (r + Math.abs(r)) / (1 + Math.abs(r));
    case 'SUPERBEE':
      return Math.max(0, Math.min(2 * r, 1), Math.min(r, 2));
    case 'QUICK_TVD':
      return Math.max(0, Math.min(2 * r, (3 + r) / 4, 2));
    case 'UMIST':
      return Math.max(0, Math.min(2 * r, (1 + 3 * r) / 4, (3 + r) / 4, 2));
  }
}

export function computeTvdDeferredCorrection(
  phiUU: number,
  phiU: number,
  phiD: number,
  fluxMagnitude: number,
  limiter: TvdLimiterKind
): number {
  const denom = phiD - phiU;
  if (Math.abs(denom) < 1e-12) return 0;
  const r = (phiU - phiUU) / denom;
  const psi = evalTvdLimiter(r, limiter);
  const phiFaceHighOrder = phiU + 0.5 * psi * denom;
  return fluxMagnitude * (phiFaceHighOrder - phiU);
}
