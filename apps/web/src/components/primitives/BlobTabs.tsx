import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { motion, useSpring, useTransform } from 'motion/react';

export interface BlobTabItem<T extends string = string> {
  id: T;
  label: string;
  badge?: number | string;
  icon?: React.ReactNode;
}

/**
 * Computes the vertical Poisson-squish height of the liquid tab pill
 * as its horizontal span stretches across adjacent or distant tabs
 * (Ref: Video 588054E4 @BUILDINDEX.DEV `components/ui/BlobTabs.tsx`).
 */
export function computeBlobSquishHeight(
  currentWidth: number,
  baseWidth: number,
  nominalHeight = 34
): number {
  const base = Math.max(1, baseWidth);
  const ratio = Math.max(0.2, currentWidth / base);
  return Math.min(nominalHeight, Math.max(nominalHeight * 0.65, nominalHeight / Math.pow(ratio, 0.35)));
}

const LEAD_SPRING = { stiffness: 520, damping: 32, mass: 0.58 };
const TRAIL_SPRING = { stiffness: 250, damping: 24, mass: 0.92 };
const WIDTH_SPRING = { stiffness: 380, damping: 28, mass: 0.72 };

export const BlobTabs = <T extends string>({
  tabs,
  activeId,
  onChange,
  accentColor = '#8b5cf6',
}: {
  tabs: BlobTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  accentColor?: string;
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hasInitializedRef = useRef(false);
  const nominalHeightRef = useRef(34);

  const leadX = useSpring(4, LEAD_SPRING);
  const trailX = useSpring(4, TRAIL_SPRING);
  const baseWidth = useSpring(80, WIDTH_SPRING);

  const pillX = useTransform(() => Math.min(leadX.get(), trailX.get()));
  const pillWidth = useTransform(() => baseWidth.get() + Math.abs(leadX.get() - trailX.get()));
  const pillHeight = useTransform(() =>
    computeBlobSquishHeight(pillWidth.get(), baseWidth.get(), nominalHeightRef.current)
  );

  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    const activeBtn = btnRefs.current[activeId];
    if (!wrap || !activeBtn) return;

    const wrapRect = wrap.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const fallbackIdx = Math.max(
      0,
      tabs.findIndex((t) => t.id === activeId)
    );

    const nextLeft = btnRect.width > 0 ? btnRect.left - wrapRect.left : 4 + fallbackIdx * 84;
    const nextWidth = btnRect.width > 0 ? btnRect.width : 80;
    nominalHeightRef.current = btnRect.height > 0 ? btnRect.height : 34;

    if (!hasInitializedRef.current) {
      leadX.jump(nextLeft);
      trailX.jump(nextLeft);
      baseWidth.jump(nextWidth);
      hasInitializedRef.current = true;
    } else {
      leadX.set(nextLeft);
      trailX.set(nextLeft);
      baseWidth.set(nextWidth);
    }
  }, [activeId, baseWidth, leadX, tabs, trailX]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(() => measure());
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [measure]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (tabs.length === 0) return;
    const currentIndex = tabs.findIndex((t) => t.id === activeId);
    if (currentIndex < 0) return;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const nextTab = tabs[(currentIndex + 1) % tabs.length];
      if (nextTab) {
        onChange(nextTab.id);
        btnRefs.current[nextTab.id]?.focus();
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prevTab = tabs[(currentIndex - 1 + tabs.length) % tabs.length];
      if (prevTab) {
        onChange(prevTab.id);
        btnRefs.current[prevTab.id]?.focus();
      }
    }
  };

  return (
    <div
      ref={wrapRef}
      role="tablist"
      aria-orientation="horizontal"
      onKeyDown={handleKeyDown}
      className="aether-recessed relative inline-flex items-center gap-1 rounded-full p-1 select-none"
    >
      <motion.div
        aria-hidden="true"
        data-testid="blob-tabs-pill"
        style={{
          x: pillX,
          width: pillWidth,
          height: pillHeight,
          left: 0,
          top: '50%',
          y: '-50%',
          background: `linear-gradient(135deg, ${accentColor}, color-mix(in srgb, ${accentColor} 78%, #ffffff 22%))`,
          boxShadow: `0 4px 14px -2px color-mix(in srgb, ${accentColor} 55%, transparent), inset 0 1px 1px rgba(255,255,255,0.38)`,
        }}
        className="pointer-events-none absolute z-0 rounded-full will-change-transform"
      />

      {tabs.map((tab) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              btnRefs.current[tab.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={`relative z-10 inline-flex h-[34px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold tracking-tight whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
              isActive
                ? 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)]'
                : 'text-[var(--aether-text-muted,rgba(148,163,184,0.9))] hover:text-[var(--aether-text-primary,#f8fafc)]'
            }`}
          >
            {tab.icon && <span className="inline-flex shrink-0 items-center">{tab.icon}</span>}
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={`font-mono-tabular inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold transition-colors ${
                  isActive
                    ? 'bg-white/22 text-white'
                    : 'bg-black/10 text-current dark:bg-white/10'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
