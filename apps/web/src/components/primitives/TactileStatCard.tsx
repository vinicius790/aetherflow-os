import React, { useEffect, useRef, useState } from 'react';
import { motion, animate } from 'motion/react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { AETHER_EASINGS, AETHER_SPRINGS } from '@aether/design-tokens';

interface TactileStatCardProps {
  title: string;
  targetValue: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  changePct?: number;
  subtitle?: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  highlight?: 'none' | 'emerald' | 'coral' | 'cyan';
  sparkline?: number[];
  onClick?: () => void;
}

/**
 * Evolução production-grade do componente StatCard visto nos vídeos @CODE.XR
 * (whileHover={{ y: -5 }}, count-up numérico tabular-nums e sparkline SVG).
 */
export const TactileStatCard: React.FC<TactileStatCardProps> = ({
  title,
  targetValue,
  prefix = '',
  suffix = '',
  decimals = 0,
  changePct,
  subtitle,
  icon: Icon,
  highlight = 'none',
  sparkline,
  onClick,
}) => {
  const [display, setDisplay] = useState(0);
  const prevRef = useRef(0);

  useEffect(() => {
    const controls = animate(prevRef.current, targetValue, {
      duration: 0.85,
      ease: AETHER_EASINGS.countUp,
      onUpdate: (latest) => setDisplay(latest),
    });
    prevRef.current = targetValue;
    return () => controls.stop();
  }, [targetValue]);

  const formatted = display.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  const highlightStyle =
    highlight === 'emerald'
      ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white border-emerald-300/40'
      : highlight === 'coral'
        ? 'bg-gradient-to-br from-[#ff5d4d] to-[#e14232] text-white border-rose-300/40'
        : highlight === 'cyan'
          ? 'bg-gradient-to-br from-cyan-500 to-sky-600 text-slate-950 border-cyan-200/40'
          : '';

  const isHighlight = highlight !== 'none';
  const positive = (changePct ?? 0) >= 0;

  return (
    <motion.div
      whileHover={{ y: -5, transition: AETHER_SPRINGS.cardLift }}
      onClick={onClick}
      className={`aether-card relative overflow-hidden p-5 ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      } ${highlightStyle}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p
            className={`truncate text-[11px] font-semibold uppercase tracking-wider ${
              isHighlight ? 'opacity-85' : 'text-[var(--text-secondary)]'
            }`}
          >
            {title}
          </p>
          <h3 className="font-mono-tabular text-2xl font-bold tracking-tight">
            {prefix}
            {formatted}
            {suffix}
          </h3>
          {changePct !== undefined && (
            <p
              className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
                isHighlight
                  ? 'opacity-95'
                  : positive
                    ? 'text-emerald-500'
                    : 'text-rose-500'
              }`}
            >
              {positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
              {positive ? `+${changePct}%` : `${changePct}%`}
            </p>
          )}
          {subtitle && (
            <p className={`text-[11px] ${isHighlight ? 'opacity-80' : 'text-[var(--text-muted)]'}`}>
              {subtitle}
            </p>
          )}
        </div>

        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
            isHighlight
              ? 'bg-white/20 text-current'
              : 'bg-[var(--accent-soft)] text-[var(--accent)]'
          }`}
        >
          <Icon size={18} />
        </div>
      </div>

      {sparkline && sparkline.length > 1 && (
        <svg viewBox="0 0 120 26" className="mt-3 h-6 w-full overflow-visible">
          {(() => {
            const min = Math.min(...sparkline);
            const max = Math.max(...sparkline);
            const span = Math.max(max - min, 1e-6);
            const pts = sparkline
              .map((v, i) => {
                const x = (i / (sparkline.length - 1)) * 120;
                const y = 24 - ((v - min) / span) * 20;
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polyline
                fill="none"
                stroke={isHighlight ? 'rgba(255,255,255,0.85)' : 'var(--accent)'}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pts}
              />
            );
          })()}
        </svg>
      )}
    </motion.div>
  );
};
