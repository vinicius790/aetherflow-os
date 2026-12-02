import React, { useId, useMemo } from 'react';
import { ThemeMode } from '@aether/shared-types';

export interface SidebarCurveGeometryProps {
  /** Largura interna do viewBox SVG em px. */
  width: number;
  /** Altura interna do viewBox SVG em px (padrão: 820). */
  height?: number;
  /** Profundidade da cintura côncava em px (0 quando recolhida). */
  waist?: number;
  /** Raio dos cantos externos em px (padrão: 26). */
  cornerRadius?: number;
  /** Tema ativo para selecionar preenchimento vítreo e borda especular. */
  theme?: ThemeMode;
  /** Espessura do contorno especular em px. */
  strokeWidth?: number;
  /** Classes adicionais aplicadas ao elemento `<svg>`. */
  className?: string;
}

/**
 * Calcula path SVG puro de contorno escultural com cintura côncava contínua
 * (Ref: DA800378 LUMEN). Seguro contra dimensões pequenas ou negativas.
 */
export function buildCurvedSidebarPath(
  width: number,
  height: number,
  waist: number,
  cornerRadius = 26
): string {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return '';
  }

  const w = width;
  const h = height;
  const r = Math.max(0, Math.min(cornerRadius, w / 2, h / 2));
  const clampedWaist = Number.isFinite(waist)
    ? Math.max(0, Math.min(waist, w * 0.45))
    : 0;

  const topY = h * 0.22;
  const midY = h * 0.54;
  const botY = h * 0.84;
  const leftWaist = clampedWaist * 0.35;

  return [
    `M ${r},0`,
    `L ${w - r},0`,
    `Q ${w},0 ${w},${r}`,
    `L ${w},${topY}`,
    `C ${w},${topY + 75} ${w - clampedWaist},${midY - 70} ${w - clampedWaist},${midY}`,
    `C ${w - clampedWaist},${midY + 70} ${w},${botY - 55} ${w},${botY}`,
    `L ${w},${h - r}`,
    `Q ${w},${h} ${w - r},${h}`,
    `L ${r},${h}`,
    `Q 0,${h} 0,${h - r}`,
    `L 0,${botY}`,
    `C 0,${botY - 55} ${leftWaist},${midY + 70} ${leftWaist},${midY}`,
    `C ${leftWaist},${midY - 70} 0,${topY + 75} 0,${topY}`,
    `L 0,${r}`,
    `Q 0,0 ${r},0 Z`,
  ].join(' ');
}

/**
 * Camada geométrica SVG reutilizável para a `LumenCurvedSidebar`, com
 * gradientes adaptados aos 3 modos visuais (Oceanic Glass, V29 Pearl, Skeuo Atelier).
 */
export const SidebarCurveGeometry: React.FC<SidebarCurveGeometryProps> = ({
  width,
  height = 820,
  waist = 14,
  cornerRadius = 26,
  theme = 'oceanic-glass',
  strokeWidth = 1.35,
  className = 'pointer-events-none absolute inset-0 h-full w-full drop-shadow-2xl',
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const fillGradientId = `lumenGlassFill-${safeId}`;
  const strokeGradientId = `lumenSpecularStroke-${safeId}`;

  const curvePath = useMemo(
    () => buildCurvedSidebarPath(width, height, waist, cornerRadius),
    [width, height, waist, cornerRadius]
  );

  const isLightSidebar = theme === 'v29-pearl';

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={`0 0 ${Math.max(1, width)} ${Math.max(1, height)}`}
      preserveAspectRatio="none"
      className={className}
    >
      <defs>
        <linearGradient id={fillGradientId} x1="0" y1="0" x2="1" y2="1">
          {isLightSidebar ? (
            <>
              <stop offset="0%" stopColor="rgba(255,255,255,0.95)" />
              <stop offset="100%" stopColor="rgba(248,250,252,0.92)" />
            </>
          ) : theme === 'skeuo-atelier' ? (
            <>
              <stop offset="0%" stopColor="rgba(42,38,34,0.96)" />
              <stop offset="100%" stopColor="rgba(24,21,18,0.98)" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="rgba(14,48,66,0.78)" />
              <stop offset="50%" stopColor="rgba(8,29,42,0.74)" />
              <stop offset="100%" stopColor="rgba(6,22,34,0.84)" />
            </>
          )}
        </linearGradient>
        <linearGradient id={strokeGradientId} x1="0" y1="0" x2="1" y2="1">
          <stop
            offset="0%"
            stopColor={isLightSidebar ? 'rgba(15,23,42,0.12)' : 'rgba(165,243,252,0.45)'}
          />
          <stop
            offset="50%"
            stopColor={isLightSidebar ? 'rgba(255,93,77,0.18)' : 'rgba(255,255,255,0.12)'}
          />
          <stop
            offset="100%"
            stopColor={isLightSidebar ? 'rgba(15,23,42,0.08)' : 'rgba(56,189,248,0.35)'}
          />
        </linearGradient>
      </defs>
      {curvePath && (
        <path
          d={curvePath}
          fill={`url(#${fillGradientId})`}
          stroke={`url(#${strokeGradientId})`}
          strokeWidth={strokeWidth}
        />
      )}
    </svg>
  );
};
