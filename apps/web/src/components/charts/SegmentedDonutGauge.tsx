import React, { useMemo } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { NameType, Payload, ValueType } from 'recharts/types/component/DefaultTooltipContent';
import {
  CHART_EMPTY_STATE_CLASS,
  ChartDarkTooltip,
  ChartTooltipRow,
} from './ChartDarkTooltip';

export interface DonutSegmentItem {
  id?: string;
  name: string;
  value: number;
  /** Cor CSS ou variable (padrão derivado da paleta do tema começando em var(--accent)) */
  color?: string;
}

export type DonutLegendLayout = 'side' | 'grid' | 'none';

export interface SegmentedDonutGaugeProps {
  segments: readonly DonutSegmentItem[];
  /** Valor central exibido no interior do gauge (padrão: soma formatada dos segmentos) */
  centerValue?: string | number;
  /** Subtítulo abaixo do valor central (ex.: 'kW Load', 'Monthly') */
  centerLabel?: string;
  /** Unidade opcional exibida no tooltip e legenda */
  valueUnit?: string;
  /** Formatador customizado para o valor de cada segmento */
  valueFormatter?: (value: number, total: number, pct: number) => string;
  innerRadius?: number | string;
  outerRadius?: number | string;
  paddingAngle?: number;
  cornerRadius?: number;
  /** Diâmetro do canvas do donut em pixels */
  size?: number;
  legendLayout?: DonutLegendLayout;
  emptyMessage?: string;
  className?: string;
}

const DEFAULT_SEGMENT_PALETTE = [
  'var(--accent)',
  'var(--success)',
  'var(--warning)',
  '#a855f7',
  '#38bdf8',
  'var(--danger)',
] as const;

interface ResolvedSegment extends DonutSegmentItem {
  resolvedColor: string;
  safeValue: number;
  pct: number;
}

/**
 * Gauge Donut segmentado com leitura central `tabular-nums`, legenda flexível,
 * respeito às CSS variables `--accent` e `--border-subtle`, e tooltip escuro legível.
 */
export const SegmentedDonutGauge: React.FC<SegmentedDonutGaugeProps> = ({
  segments,
  centerValue,
  centerLabel,
  valueUnit,
  valueFormatter,
  innerRadius = '66%',
  outerRadius = '92%',
  paddingAngle = 4,
  cornerRadius = 4,
  size = 160,
  legendLayout = 'side',
  emptyMessage = 'Sem segmentos disponíveis.',
  className = '',
}) => {
  const { resolvedSegments, total } = useMemo(() => {
    const sum = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
    const items: ResolvedSegment[] = segments.map((s, idx) => {
      const safeValue = Math.max(0, s.value);
      const pct = sum > 0 ? (safeValue / sum) * 100 : 0;
      return {
        ...s,
        safeValue,
        pct,
        resolvedColor:
          s.color ?? DEFAULT_SEGMENT_PALETTE[idx % DEFAULT_SEGMENT_PALETTE.length],
      };
    });
    return { resolvedSegments: items, total: sum };
  }, [segments]);

  if (resolvedSegments.length === 0 || total <= 0) {
    return (
      <div className={className} style={{ height: `${size}px` }}>
        <div className={CHART_EMPTY_STATE_CLASS}>{emptyMessage}</div>
      </div>
    );
  }

  const formatSegmentValue = (item: ResolvedSegment): string => {
    if (valueFormatter) {
      return valueFormatter(item.safeValue, total, item.pct);
    }
    const base = item.safeValue.toLocaleString('en-US', {
      maximumFractionDigits: 1,
    });
    return valueUnit ? `${base} ${valueUnit}` : base;
  };

  const displayCenterValue =
    centerValue !== undefined
      ? centerValue
      : total.toLocaleString('en-US', { maximumFractionDigits: 1 });

  const mapPayloadToRows = (
    payload: ReadonlyArray<Payload<ValueType, NameType>>
  ): ChartTooltipRow[] =>
    payload.map((entry, idx) => {
      const raw = entry.payload as ResolvedSegment | undefined;
      const color = raw?.resolvedColor ?? entry.color ?? 'var(--accent)';
      const valueText = raw
        ? formatSegmentValue(raw)
        : entry.value !== undefined
          ? String(entry.value)
          : '—';

      return {
        key: raw?.id ?? raw?.name ?? String(idx),
        label: raw?.name ?? String(entry.name ?? `Segment ${idx + 1}`),
        value: valueText,
        subValue: raw ? `${raw.pct.toFixed(1)}%` : undefined,
        color,
      };
    });

  const isSide = legendLayout === 'side';

  return (
    <div
      className={`flex ${
        isSide ? 'flex-col items-center gap-4 sm:flex-row' : 'flex-col items-center gap-3'
      } ${className}`}
    >
      <div
        className="relative shrink-0"
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={resolvedSegments}
              dataKey="safeValue"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={innerRadius}
              outerRadius={outerRadius}
              paddingAngle={paddingAngle}
              cornerRadius={cornerRadius}
              stroke="var(--border-subtle)"
              strokeWidth={1}
              isAnimationActive
            >
              {resolvedSegments.map((seg, idx) => (
                <Cell
                  key={seg.id ?? `${seg.name}-${idx}`}
                  fill={seg.resolvedColor}
                />
              ))}
            </Pie>
            <Tooltip
              content={
                <ChartDarkTooltip
                  formatHeader={() => centerLabel ?? 'Breakdown'}
                  mapPayloadToRows={mapPayloadToRows}
                />
              }
            />
          </PieChart>
        </ResponsiveContainer>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono-tabular text-base font-extrabold leading-tight text-[var(--text-primary)]">
            {displayCenterValue}
          </span>
          {centerLabel && (
            <span className="mt-0.5 max-w-[72%] truncate text-[10px] font-medium text-[var(--text-muted)]">
              {centerLabel}
            </span>
          )}
        </div>
      </div>

      {legendLayout !== 'none' && (
        <div
          className={
            isSide
              ? 'w-full flex-1 space-y-1.5 text-xs'
              : 'grid w-full grid-cols-2 gap-x-3 gap-y-1.5 border-t border-[var(--border-subtle)] pt-2.5 text-[11px]'
          }
        >
          {resolvedSegments.map((seg, idx) => (
            <div
              key={seg.id ?? `${seg.name}-${idx}`}
              className="flex items-center justify-between gap-2"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.resolvedColor }}
                />
                <span className="truncate text-[var(--text-secondary)]">{seg.name}</span>
              </span>
              <span className="shrink-0 font-mono-tabular font-bold text-[var(--text-primary)]">
                {formatSegmentValue(seg)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
