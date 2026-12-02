export type AgentEdgeKind = 'route' | 'tool' | 'fallback' | 'eval';

export const KIND_COLOR: Record<AgentEdgeKind, string> = {
  route: '#8b5cf6',
  tool: '#22d3ee',
  fallback: '#f43f5e',
  eval: '#10b981',
};

export interface JackDotPoint {
  x: number;
  y: number;
  alpha: number;
}

export interface SwitchboardTokenFinOpsParams {
  inputTokensM: number;
  cachedTokensM: number;
  outputTokensM: number;
  reasoningTokensM: number;
}

export interface SwitchboardTokenFinOpsResult {
  totalTokensM: number;
  spendMtdUsd: number;
  cacheHitRatePct: number;
  avgCostPerRunUsd: number;
}

/**
 * Samples a cubic Bézier patch cable from A(ax, ay) to B(bx, by)
 * with control points C1(c1x, c1y) and C2(c2x, c2y) into (N + 1) interleaved [x, y] pairs.
 */
export function sampleCubicBezierEdge(
  ax: number,
  ay: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  bx: number,
  by: number,
  N = 32,
): Float64Array {
  N = Math.max(1, Math.floor(N));
  const pts = new Float64Array((N + 1) * 2);

  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const v = 1 - u;
    pts[i * 2] = v * v * v * ax + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * bx;
    pts[i * 2 + 1] = v * v * v * ay + 3 * v * v * u * c1y + 3 * v * u * u * c2y + u * u * u * by;
  }

  return pts;
}

/**
 * Wait-free modular switchboard jack-dot floor generator with smooth radial & edge vignette fade.
 */
export function generateJackDotFloor(
  width: number,
  height: number,
  spacing = 24,
): Array<{ x: number; y: number; alpha: number }> {
  if (width <= 0 || height <= 0 || spacing <= 0) {
    return [];
  }

  const dots: Array<{ x: number; y: number; alpha: number }> = [];
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const offsetX = (width % spacing) * 0.5 || spacing * 0.5;
  const offsetY = (height % spacing) * 0.5 || spacing * 0.5;

  for (let y = offsetY; y < height; y += spacing) {
    const ny = (y - halfH) / Math.max(1, halfH);
    const edgeFadeY = Math.sin(Math.PI * Math.min(1, Math.max(0, y / height)));

    for (let x = offsetX; x < width; x += spacing) {
      const nx = (x - halfW) / Math.max(1, halfW);
      const edgeFadeX = Math.sin(Math.PI * Math.min(1, Math.max(0, x / width)));

      const radialDistSq = nx * nx + ny * ny;
      const radialFalloff = Math.max(0, 1 - radialDistSq * 0.65);
      const smoothEdge = Math.pow(edgeFadeX * edgeFadeY, 0.65);
      const alpha = Number((0.28 * radialFalloff * smoothEdge).toFixed(4));

      if (alpha > 0.005) {
        dots.push({ x, y, alpha });
      }
    }
  }

  return dots;
}

/**
 * Computes Switchboard multi-agent Token FinOps metrics (MTD spend, prompt cache efficiency, and per-run unit economics).
 */
export function computeSwitchboardTokenFinOps(params: {
  inputTokensM: number;
  cachedTokensM: number;
  outputTokensM: number;
  reasoningTokensM: number;
}): SwitchboardTokenFinOpsResult {
  const inM = Math.max(0, params.inputTokensM);
  const cachedM = Math.max(0, params.cachedTokensM);
  const outM = Math.max(0, params.outputTokensM);
  const reasonM = Math.max(0, params.reasoningTokensM);

  const totalRawM = inM + cachedM + outM + reasonM;
  const promptTokensM = inM + cachedM;

  // Blended frontier routing rates (USD per 1M tokens):
  // Uncached input: $2.50 | Cached input (90% off): $0.25 | Output: $10.00 | Reasoning: $15.00
  const spendRawUsd = inM * 2.5 + cachedM * 0.25 + outM * 10.0 + reasonM * 15.0;
  const cacheHitRawPct = promptTokensM > 0 ? (cachedM / promptTokensM) * 100 : 0;

  // Average orchestrated switchboard trace ~ 4,500 tokens (0.0045M tokens/run)
  const estimatedRuns = totalRawM > 0 ? totalRawM / 0.0045 : 0;
  const avgCostRawUsd = estimatedRuns > 0 ? spendRawUsd / estimatedRuns : 0;

  return {
    totalTokensM: Number(totalRawM.toFixed(2)),
    spendMtdUsd: Number(spendRawUsd.toFixed(2)),
    cacheHitRatePct: Number(cacheHitRawPct.toFixed(1)),
    avgCostPerRunUsd: Number(avgCostRawUsd.toFixed(4)),
  };
}
