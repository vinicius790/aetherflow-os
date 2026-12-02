import React, { useId } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { NameType, Payload, ValueType } from 'recharts/types/component/DefaultTooltipContent';
import {
  CHART_AXIS_TICK_STYLE,
  CHART_EMPTY_STATE_CLASS,
  ChartDarkTooltip,
  ChartTooltipRow,
} from './ChartDarkTooltip';

export interface SplineSeriesConfig<TData extends object> {
  /** Chave numérica em TData */
  dataKey: Extract<keyof TData, string>;
  /** Nome exibido no tooltip e legenda */
  label: string;
  /** Cor CSS ou token (padrão: var(--accent) na primária, var(--success) na secundária) */
  color?: string;
  /** Unidade opcional exibida no tooltip (ex.: 'kW', '°C', '$/hr') */
  unit?: string;
  strokeWidth?: number;
  fillOpacity?: number;
  /** Formatador customizado para o valor exibido no tooltip */
  valueFormatter?: (value: number) => string;
}

export interface DualSplineAreaChartProps<TData extends object> {
  data: readonly TData[];
  xKey: Extract<keyof TData, string>;
  primarySeries: SplineSeriesConfig<TData>;
  secondarySeries?: SplineSeriesConfig<TData>;
  height?: number | string;
  showGrid?: boolean;
  showLegend?: boolean;
  xTickFormatter?: (value: string | number) => string;
  yTickFormatter?: (value: number) => string;
  emptyMessage?: string;
  className?: string;
}

function formatNumericValue(
  raw: ValueType | undefined,
  unit?: string,
  formatter?: (value: number) => string
): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const formatted = formatter
      ? formatter(raw)
      : raw.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return unit ? `${formatted} ${unit}` : formatted;
  }
  if (raw !== undefined && raw !== null) {
    return unit ? `${String(raw)} ${unit}` : String(raw);
  }
  return '—';
}

/**
 * Gráfico de área spline dupla (`monotone`) com gradientes SVG dinâmicos,
 * suporte às CSS variables de tema (`--accent`, `--border-subtle`) e tooltip escuro.
 */
export function DualSplineAreaChart<TData extends object>({
  data,
  xKey,
  primarySeries,
  secondarySeries,
  height = 200,
  showGrid = true,
  showLegend = false,
  xTickFormatter,
  yTickFormatter,
  emptyMessage = 'Sem telemetria temporal disponível.',
  className = '',
}: DualSplineAreaChartProps<TData>): React.JSX.Element {
  const reactId = useId().replace(/:/g, '');
  const primaryGradientId = `aether-spline-primary-${reactId}`;
  const secondaryGradientId = `aether-spline-secondary-${reactId}`;

  const primaryColor = primarySeries.color ?? 'var(--accent)';
  const secondaryColor = secondarySeries?.color ?? 'var(--success)';

  const containerStyle: React.CSSProperties = {
    height: typeof height === 'number' ? `${height}px` : height,
  };

  if (data.length === 0) {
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
      const key = String(entry.dataKey ?? '');
      const isPrimary = key === primarySeries.dataKey;
      const series = isPrimary ? primarySeries : secondarySeries;
      const color = isPrimary ? primaryColor : secondaryColor;

      return {
        key: key || String(idx),
        label: series?.label ?? String(entry.name ?? key),
        value: formatNumericValue(entry.value, series?.unit, series?.valueFormatter),
        color,
      };
    });

  return (
    <div className={`flex flex-col ${className}`}>
      <div className="w-full" style={containerStyle}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={[...data]} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id={primaryGradientId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor={primaryColor}
                  stopOpacity={primarySeries.fillOpacity ?? 0.34}
                />
                <stop offset="95%" stopColor={primaryColor} stopOpacity={0.02} />
              </linearGradient>
              {secondarySeries && (
                <linearGradient id={secondaryGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor={secondaryColor}
                    stopOpacity={secondarySeries.fillOpacity ?? 0.26}
                  />
                  <stop offset="95%" stopColor={secondaryColor} stopOpacity={0.02} />
                </linearGradient>
              )}
            </defs>

            {showGrid && (
              <CartesianGrid
                stroke="var(--border-subtle)"
                strokeDasharray="3 3"
                vertical={false}
              />
            )}

            <XAxis
              dataKey={xKey}
              tick={CHART_AXIS_TICK_STYLE}
              tickLine={false}
              axisLine={{ stroke: 'var(--border-subtle)' }}
              tickFormatter={xTickFormatter}
              minTickGap={16}
            />

            <YAxis
              tick={CHART_AXIS_TICK_STYLE}
              tickLine={false}
              axisLine={false}
              tickFormatter={yTickFormatter}
              width={48}
            />

            <Tooltip
              cursor={{
                stroke: 'var(--accent)',
                strokeWidth: 1,
                strokeDasharray: '4 4',
                strokeOpacity: 0.75,
              }}
              content={<ChartDarkTooltip mapPayloadToRows={mapPayloadToRows} />}
            />

            <Area
              type="monotone"
              dataKey={primarySeries.dataKey}
              name={primarySeries.label}
              stroke={primaryColor}
              strokeWidth={primarySeries.strokeWidth ?? 2.25}
              fill={`url(#${primaryGradientId})`}
              activeDot={{
                r: 4.5,
                fill: primaryColor,
                stroke: '#0f172a',
                strokeWidth: 2,
              }}
            />

            {secondarySeries && (
              <Area
                type="monotone"
                dataKey={secondarySeries.dataKey}
                name={secondarySeries.label}
                stroke={secondaryColor}
                strokeWidth={secondarySeries.strokeWidth ?? 2}
                fill={`url(#${secondaryGradientId})`}
                activeDot={{
                  r: 4,
                  fill: secondaryColor,
                  stroke: '#0f172a',
                  strokeWidth: 2,
                }}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {showLegend && (
        <div className="mt-2.5 flex flex-wrap items-center gap-4 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: primaryColor }}
            />
            {primarySeries.label}
          </span>
          {secondarySeries && (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: secondaryColor }}
              />
              {secondarySeries.label}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
