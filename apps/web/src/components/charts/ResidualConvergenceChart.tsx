import React, { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ResidualSample } from '@aether/shared-types';
import type { NameType, Payload, ValueType } from 'recharts/types/component/DefaultTooltipContent';
import {
  CHART_AXIS_TICK_STYLE,
  CHART_EMPTY_STATE_CLASS,
  ChartDarkTooltip,
  ChartTooltipRow,
} from './ChartDarkTooltip';

export type ResidualConvergencePoint = ResidualSample;

export interface ResidualConvergenceChartProps {
  /** Amostras lineares de resíduo por iteração (compatível com ResidualSample[]) */
  data: readonly ResidualConvergencePoint[];
  /** Tolerância linear de convergência (ex.: 1e-5) traçada como ReferenceLine em log10 */
  convergenceTol?: number;
  height?: number | string;
  yDomain?: [number | 'auto', number | 'auto'];
  l2Color?: string;
  lInfColor?: string;
  showGrid?: boolean;
  showLegend?: boolean;
  emptyMessage?: string;
  className?: string;
}

interface LogResidualRow {
  iter: number;
  l2: number;
  lInf: number;
  logL2: number;
  logLInf: number;
}

const MIN_RESIDUAL_CLAMP = 1e-12;

function toLog10(value: number): number {
  const clamped = Number.isFinite(value) ? Math.max(value, MIN_RESIDUAL_CLAMP) : MIN_RESIDUAL_CLAMP;
  return Number(Math.log10(clamped).toFixed(3));
}

/**
 * Gráfico de convergência numérica (Log₁₀ dos resíduos L₂ e L∞ por iteração)
 * com linha opcional de tolerância, aderência às CSS variables `--accent` e `--border-subtle`,
 * e tooltip escuro exibindo notação científica + expoente logarítmico.
 */
export const ResidualConvergenceChart: React.FC<ResidualConvergenceChartProps> = ({
  data,
  convergenceTol,
  height = 128,
  yDomain = [-8, 1],
  l2Color = 'var(--accent)',
  lInfColor = 'var(--danger)',
  showGrid = true,
  showLegend = false,
  emptyMessage = 'Execute o solver CFD para visualizar a curva de convergência.',
  className = '',
}) => {
  const chartData = useMemo<LogResidualRow[]>(
    () =>
      data.map((sample) => ({
        iter: sample.iter,
        l2: sample.l2,
        lInf: sample.lInf,
        logL2: toLog10(sample.l2),
        logLInf: toLog10(sample.lInf),
      })),
    [data]
  );

  const logTol =
    convergenceTol !== undefined && convergenceTol > 0
      ? toLog10(convergenceTol)
      : undefined;

  const containerStyle: React.CSSProperties = {
    height: typeof height === 'number' ? `${height}px` : height,
  };

  if (chartData.length === 0) {
    return (
      <div className={className} style={containerStyle}>
        <div className={CHART_EMPTY_STATE_CLASS}>{emptyMessage}</div>
      </div>
    );
  }

  const mapPayloadToRows = (
    payload: ReadonlyArray<Payload<ValueType, NameType>>
  ): ChartTooltipRow[] =>
    payload.map((entry, idx) => {
      const row = entry.payload as LogResidualRow | undefined;
      const isL2 = entry.dataKey === 'logL2';
      const rawLinear = row ? (isL2 ? row.l2 : row.lInf) : undefined;
      const logVal = typeof entry.value === 'number' ? entry.value : undefined;

      return {
        key: String(entry.dataKey ?? idx),
        label: isL2 ? 'L₂ Norm' : 'L∞ Norm',
        value: rawLinear !== undefined ? rawLinear.toExponential(2) : '—',
        subValue: logVal !== undefined ? `10^${logVal.toFixed(2)}` : undefined,
        color: isL2 ? l2Color : lInfColor,
      };
    });

  return (
    <div className={`flex flex-col ${className}`}>
      <div className="w-full" style={containerStyle}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
            {showGrid && (
              <CartesianGrid
                stroke="var(--border-subtle)"
                strokeDasharray="3 3"
                vertical={false}
              />
            )}

            <XAxis
              dataKey="iter"
              tick={{ ...CHART_AXIS_TICK_STYLE, fontSize: 10 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border-subtle)' }}
              minTickGap={16}
            />

            <YAxis
              domain={yDomain}
              tick={{ ...CHART_AXIS_TICK_STYLE, fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              width={40}
              tickFormatter={(v: number) => `${v}`}
            />

            <Tooltip
              cursor={{
                stroke: 'var(--accent)',
                strokeWidth: 1,
                strokeDasharray: '4 4',
                strokeOpacity: 0.7,
              }}
              content={
                <ChartDarkTooltip
                  formatHeader={(lbl) => `Iteration #${lbl ?? '—'}`}
                  mapPayloadToRows={mapPayloadToRows}
                />
              }
            />

            {logTol !== undefined && (
              <ReferenceLine
                y={logTol}
                stroke="var(--success)"
                strokeDasharray="4 4"
                strokeOpacity={0.85}
                label={{
                  value: `tol ${convergenceTol?.toExponential(0)}`,
                  position: 'insideTopRight',
                  fill: 'var(--success)',
                  fontSize: 10,
                }}
              />
            )}

            <Line
              type="monotone"
              dataKey="logL2"
              name="log10(L2)"
              stroke={l2Color}
              strokeWidth={2}
              dot={false}
              activeDot={{
                r: 4,
                fill: l2Color,
                stroke: '#0f172a',
                strokeWidth: 2,
              }}
              isAnimationActive={false}
            />

            <Line
              type="monotone"
              dataKey="logLInf"
              name="log10(L∞)"
              stroke={lInfColor}
              strokeWidth={1.65}
              strokeDasharray="4 2"
              dot={false}
              activeDot={{
                r: 3.5,
                fill: lInfColor,
                stroke: '#0f172a',
                strokeWidth: 2,
              }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {showLegend && (
        <div className="mt-2 flex flex-wrap items-center gap-4 border-t border-[var(--border-subtle)] pt-1.5 text-[10px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold">
            <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: l2Color }} />
            log₁₀(L₂)
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold">
            <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: lInfColor }} />
            log₁₀(L∞)
          </span>
          {logTol !== undefined && (
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[var(--success)]">
              <span className="h-0.5 w-3 border-b border-dashed border-[var(--success)]" />
              Tol ({convergenceTol?.toExponential(0)})
            </span>
          )}
        </div>
      )}
    </div>
  );
};
