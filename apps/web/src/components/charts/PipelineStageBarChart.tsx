import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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

export interface PipelineStageBarChartProps<TData extends object> {
  data: readonly TData[];
  stageKey: Extract<keyof TData, string>;
  valueKey: Extract<keyof TData, string>;
  /** Rótulo da série exibido no tooltip (ex.: 'Pipeline', 'Saved') */
  seriesLabel?: string;
  /** Chave opcional em TData contendo uma cor CSS explícita por barra */
  colorKey?: Extract<keyof TData, string>;
  /** Resolvedor customizado de cor por barra */
  getBarColor?: (item: TData, index: number, total: number) => string;
  /** Índice opcional da barra destacada com var(--accent) */
  activeIndex?: number;
  valuePrefix?: string;
  valueSuffix?: string;
  valueFormatter?: (value: number) => string;
  yTickFormatter?: (value: number) => string;
  height?: number | string;
  barRadius?: [number, number, number, number];
  maxBarSize?: number;
  showGrid?: boolean;
  onStageClick?: (item: TData, index: number) => void;
  emptyMessage?: string;
  className?: string;
}

const DEFAULT_STAGE_PALETTE = [
  '#38bdf8',
  '#22d3ee',
  'var(--warning)',
  'var(--accent)',
] as const;

/**
 * Gráfico de barras categóricas / estágios de pipeline com destaque via `--accent`,
 * grades sutis via `--border-subtle` e tooltip escuro legível nos 3 temas.
 */
export function PipelineStageBarChart<TData extends object>({
  data,
  stageKey,
  valueKey,
  seriesLabel = 'Value',
  colorKey,
  getBarColor,
  activeIndex,
  valuePrefix = '',
  valueSuffix = '',
  valueFormatter,
  yTickFormatter,
  height = 184,
  barRadius = [8, 8, 2, 2],
  maxBarSize = 44,
  showGrid = true,
  onStageClick,
  emptyMessage = 'Sem estágios de pipeline disponíveis.',
  className = '',
}: PipelineStageBarChartProps<TData>): React.JSX.Element {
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

  const resolveBarColor = (item: TData, idx: number): string => {
    if (getBarColor) {
      return getBarColor(item, idx, data.length);
    }
    if (colorKey) {
      const candidate = item[colorKey];
      if (typeof candidate === 'string' && candidate.length > 0) {
        return candidate;
      }
    }
    if (activeIndex !== undefined) {
      return idx === activeIndex ? 'var(--accent)' : 'var(--accent-soft)';
    }
    if (idx === data.length - 1) {
      return 'var(--accent)';
    }
    return DEFAULT_STAGE_PALETTE[idx % DEFAULT_STAGE_PALETTE.length];
  };

  const formatValue = (raw: ValueType | undefined): string => {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const formatted = valueFormatter
        ? valueFormatter(raw)
        : raw.toLocaleString('en-US', { maximumFractionDigits: 2 });
      return `${valuePrefix}${formatted}${valueSuffix}`;
    }
    if (raw !== undefined && raw !== null) {
      return `${valuePrefix}${String(raw)}${valueSuffix}`;
    }
    return '—';
  };

  const mapPayloadToRows = (
    payload: ReadonlyArray<Payload<ValueType, NameType>>
  ): ChartTooltipRow[] =>
    payload.map((entry, idx) => {
      const item = entry.payload as TData | undefined;
      const itemIndex = item ? data.indexOf(item) : idx;
      const resolvedColor = item
        ? resolveBarColor(item, itemIndex >= 0 ? itemIndex : idx)
        : entry.color ?? 'var(--accent)';

      return {
        key: String(entry.dataKey ?? idx),
        label: seriesLabel,
        value: formatValue(entry.value),
        color: resolvedColor,
      };
    });

  return (
    <div className={`w-full ${className}`} style={containerStyle}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={[...data]} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          {showGrid && (
            <CartesianGrid
              stroke="var(--border-subtle)"
              strokeDasharray="3 3"
              vertical={false}
            />
          )}

          <XAxis
            dataKey={stageKey}
            tick={CHART_AXIS_TICK_STYLE}
            tickLine={false}
            axisLine={{ stroke: 'var(--border-subtle)' }}
          />

          <YAxis
            tick={CHART_AXIS_TICK_STYLE}
            tickLine={false}
            axisLine={false}
            tickFormatter={yTickFormatter}
            width={48}
          />

          <Tooltip
            cursor={{ fill: 'var(--accent-soft)' }}
            content={<ChartDarkTooltip mapPayloadToRows={mapPayloadToRows} />}
          />

          <Bar
            dataKey={valueKey}
            name={seriesLabel}
            radius={barRadius}
            maxBarSize={maxBarSize}
            className={onStageClick ? 'cursor-pointer' : undefined}
            onClick={
              onStageClick
                ? (barData, idx) => {
                    const rawItem = (barData as unknown as { payload?: TData }).payload;
                    if (rawItem) {
                      onStageClick(rawItem, idx);
                    } else if (data[idx]) {
                      onStageClick(data[idx], idx);
                    }
                  }
                : undefined
            }
          >
            {data.map((entry, idx) => {
              const stageVal = entry[stageKey];
              const cellKey =
                typeof stageVal === 'string' || typeof stageVal === 'number'
                  ? `${stageVal}-${idx}`
                  : String(idx);
              return <Cell key={cellKey} fill={resolveBarColor(entry, idx)} />;
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
