import React from 'react';
import type { TooltipProps } from 'recharts';
import type { NameType, Payload, ValueType } from 'recharts/types/component/DefaultTooltipContent';

export interface ChartTooltipRow {
  key: string;
  label: string;
  value: string;
  color: string;
  subValue?: string;
}

export interface ChartDarkTooltipProps extends TooltipProps<ValueType, NameType> {
  /** Optional header formatter receiving the active X-axis label and raw payload */
  formatHeader?: (
    label: string | number | undefined,
    payload: ReadonlyArray<Payload<ValueType, NameType>>
  ) => string;
  /** Optional custom row transformer for specialized charts (e.g. ResidualConvergenceChart) */
  mapPayloadToRows?: (
    payload: ReadonlyArray<Payload<ValueType, NameType>>
  ) => ChartTooltipRow[];
}

export const CHART_AXIS_TICK_STYLE = {
  fill: 'var(--text-muted)',
  fontSize: 11,
  fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
} as const;

export const CHART_EMPTY_STATE_CLASS =
  'flex h-full w-full items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4 text-center text-xs text-[var(--text-muted)]';

/**
 * Tooltip escuro de alto contraste legível nos 3 temas (v29-pearl, skeuo-atelier, oceanic-glass).
 */
export const ChartDarkTooltip: React.FC<ChartDarkTooltipProps> = ({
  active,
  payload,
  label,
  formatHeader,
  mapPayloadToRows,
}) => {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const headerText = formatHeader
    ? formatHeader(label as string | number | undefined, payload)
    : label !== undefined && label !== null && String(label).length > 0
      ? String(label)
      : undefined;

  const rows: ChartTooltipRow[] = mapPayloadToRows
    ? mapPayloadToRows(payload)
    : payload.map((entry, idx) => {
        const rawVal = entry.value;
        const formattedVal =
          typeof rawVal === 'number'
            ? rawVal.toLocaleString('en-US', { maximumFractionDigits: 2 })
            : Array.isArray(rawVal)
              ? rawVal.join(' – ')
              : rawVal !== undefined
                ? String(rawVal)
                : '—';
        const unitSuffix = entry.unit ? ` ${String(entry.unit)}` : '';

        return {
          key: String(entry.dataKey ?? entry.name ?? idx),
          label: String(entry.name ?? entry.dataKey ?? `Series ${idx + 1}`),
          value: `${formattedVal}${unitSuffix}`,
          color: entry.color ?? entry.stroke ?? 'var(--accent)',
        };
      });

  return (
    <div
      role="status"
      style={{
        backgroundColor: 'rgba(10, 17, 32, 0.95)',
        color: '#f8fafc',
        border: '1px solid var(--border-subtle)',
        boxShadow: '0 14px 34px rgba(2, 6, 23, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
        backdropFilter: 'blur(12px)',
      }}
      className="min-w-[148px] rounded-xl px-3 py-2 text-[11px] leading-tight"
    >
      {headerText && (
        <div
          style={{ color: '#cbd5e1', borderColor: 'rgba(148, 163, 184, 0.2)' }}
          className="mb-1.5 border-b pb-1 font-mono-tabular text-[10px] font-semibold uppercase tracking-wider"
        >
          {headerText}
        </div>
      )}
      <div className="space-y-1">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5" style={{ color: '#e2e8f0' }}>
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: row.color }}
              />
              <span>{row.label}</span>
            </span>
            <span className="text-right font-mono-tabular font-bold" style={{ color: '#ffffff' }}>
              {row.value}
              {row.subValue && (
                <span className="ml-1.5 font-normal" style={{ color: '#94a3b8' }}>
                  ({row.subValue})
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
