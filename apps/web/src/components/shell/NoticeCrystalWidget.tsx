import React, { useState } from 'react';
import { motion } from 'motion/react';

interface NoticeCrystalWidgetProps {
  collapsed: boolean;
  severity: 'nominal' | 'warning' | 'critical';
  onInspect: () => void;
}

/**
 * Widget editorial "BULLETIN 26 / NOTICE" com cristal octaedro 3D facetado interativo
 * ao movimento do cursor (Ref: DA800378 Curved Sidebar LUMEN).
 */
export const NoticeCrystalWidget: React.FC<NoticeCrystalWidgetProps> = ({
  collapsed,
  severity,
  onInspect,
}) => {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const palette =
    severity === 'critical'
      ? { top: '#fb7185', left: '#e11d48', right: '#fb923c', glow: 'rgba(244,63,94,0.55)' }
      : severity === 'warning'
        ? { top: '#fde047', left: '#f59e0b', right: '#fb7185', glow: 'rgba(245,158,11,0.5)' }
        : { top: '#a5b4fc', left: '#6366f1', right: '#22d3ee', glow: 'rgba(99,102,241,0.55)' };

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -ny * 26, ry: nx * 28 });
  };

  const CrystalSvg = (
    <motion.svg
      viewBox="0 0 80 110"
      className={collapsed ? 'h-14 w-10' : 'h-20 w-14'}
      animate={{ rotateX: tilt.rx, rotateY: tilt.ry, y: [0, -3, 0] }}
      transition={{ y: { repeat: Infinity, duration: 3.4, ease: 'easeInOut' } }}
      style={{ filter: `drop-shadow(0 0 12px ${palette.glow})` }}
    >
      <polygon points="40,6 14,54 40,46" fill={palette.top} opacity={0.95} />
      <polygon points="40,6 66,54 40,46" fill={palette.right} opacity={0.9} />
      <polygon points="40,104 14,54 40,46" fill={palette.left} opacity={0.85} />
      <polygon points="40,104 66,54 40,46" fill="#1e1b4b" opacity={0.78} />
      <polygon points="40,6 40,104 46,48" fill="#ffffff" opacity={0.28} />
    </motion.svg>
  );

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onInspect}
        onMouseMove={handleMove}
        onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
        title="AETHER BULLETIN 26 · Thermal Notice"
        className="mx-auto flex h-24 w-12 items-center justify-center rounded-2xl border border-white/15 bg-slate-950/75 transition hover:scale-105"
      >
        {CrystalSvg}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onInspect}
      onMouseMove={handleMove}
      onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
      className="group relative flex w-full overflow-hidden rounded-2xl border border-white/20 text-left shadow-lg transition hover:border-cyan-300/50"
    >
      <div className="flex w-[54%] flex-col justify-between bg-white px-3 py-3 text-slate-950">
        <span className="font-mono-tabular text-[9px] font-bold tracking-widest text-slate-500">
          BULLETIN 26
        </span>
        <div className="font-display text-base font-extrabold leading-tight tracking-tight">
          NOTICE
        </div>
        <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 group-hover:translate-x-0.5 transition">
          INSPECT CFD →
        </span>
      </div>
      <div className="relative flex w-[46%] items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 py-2">
        {CrystalSvg}
      </div>
    </button>
  );
};
