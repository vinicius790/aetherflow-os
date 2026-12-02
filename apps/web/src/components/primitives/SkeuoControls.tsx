import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Pause, Play } from 'lucide-react';
import { AETHER_SPRINGS } from '@aether/design-tokens';
import { aetherAudio } from '@/engines/audio/aetherAudioDspEngine';

/** Switch físico skeuomórfico com canaleta côncava (Ref: 0A953023 Savings & Goals). */
export const SkeuoSwitch: React.FC<{
  checked: boolean;
  onChange: () => void;
  ariaLabel: string;
}> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={() => {
      aetherAudio.playTactileClick(checked ? 420 : 680);
      onChange();
    }}
    className={`relative h-7 w-13 shrink-0 rounded-full p-1 transition-colors ${
      checked ? 'bg-emerald-500 shadow-[inset_0_2px_6px_rgba(0,0,0,0.3)]' : 'aether-recessed'
    }`}
  >
    <motion.span
      layout
      transition={AETHER_SPRINGS.switchDetent}
      className={`block h-5 w-5 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.35)] ${
        checked ? 'ml-auto' : 'ml-0'
      }`}
    />
  </button>
);

/** Anel circular de progresso SVG animado (Ref: 0A953023 74%, 64%, 63%, 26%, 80%). */
export const CircularProgressRing: React.FC<{
  pct: number;
  color: string;
  size?: number;
}> = ({ pct, color, size = 74 }) => {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.max(0, Math.min(100, pct)) / 100);

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.12}
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span className="font-mono-tabular absolute text-xs font-extrabold">{pct}%</span>
    </div>
  );
};

/** Gate breve de shimmer contextual na troca de páginas (Ref: 0A953023). */
export const ShimmerSkeletonGate: React.FC<{ triggerKey: string; children: React.ReactNode }> = ({
  triggerKey,
  children,
}) => {
  const [ready, setReady] = useState(true);

  useEffect(() => {
    setReady(false);
    const id = window.setTimeout(() => setReady(true), 170);
    return () => window.clearTimeout(id);
  }, [triggerKey]);

  if (!ready) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="aether-skeleton h-32 rounded-3xl md:col-span-2" />
        <div className="aether-skeleton h-32 rounded-3xl" />
        <div className="aether-skeleton h-64 rounded-3xl md:col-span-3" />
      </div>
    );
  }
  return <>{children}</>;
};

/** Reprodutor interativo de Waveform de áudio de War-Room (Ref: BCB55635 Saved). */
export const AudioWaveformPlayer: React.FC<{
  seed: string;
  durationSec: number;
}> = ({ seed, durationSec }) => {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0.28);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const bars = React.useMemo(() => {
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 997;
    return Array.from({ length: 34 }, (_, i) => {
      const v = Math.abs(Math.sin((i + 1) * 0.48 + h) * 0.72 + Math.cos(i * 0.9) * 0.28);
      return Math.max(0.18, Math.min(1, v));
    });
  }, [seed]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setProgress((p) => (p >= 1 ? 0 : +(p + 0.015).toFixed(3)));
    }, 90);
    return () => window.clearInterval(id);
  }, [playing]);

  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    const w = cvs.width;
    const h = cvs.height;
    ctx.clearRect(0, 0, w, h);

    const step = w / bars.length;
    bars.forEach((amp, idx) => {
      const active = idx / bars.length <= progress;
      const pulse = playing && active ? 0.88 + 0.16 * Math.sin(progress * 40 + idx) : 1;
      const barH = amp * pulse * (h - 6);
      ctx.fillStyle = active ? '#ff5d4d' : 'rgba(148,163,184,0.4)';
      ctx.beginPath();
      ctx.roundRect(idx * step + 1, (h - barH) / 2, Math.max(2, step - 3), barH, 3);
      ctx.fill();
    });
  }, [bars, progress, playing]);

  const elapsed = Math.round(progress * durationSec);
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="aether-recessed flex items-center gap-2.5 px-3 py-2">
      <button
        type="button"
        onClick={() => {
          aetherAudio.playTactileClick(540);
          setPlaying((p) => !p);
        }}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--text-on-accent)] shadow"
      >
        {playing ? <Pause size={13} /> : <Play size={13} className="ml-0.5" />}
      </button>
      <canvas
        ref={canvasRef}
        width={180}
        height={32}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setProgress(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
        }}
        className="h-8 flex-1 cursor-pointer"
      />
      <span className="font-mono-tabular text-[10px] opacity-70">
        {fmt(elapsed)} / {fmt(durationSec)}
      </span>
    </div>
  );
};
