import React, { useEffect, useRef, useState } from 'react';

/**
 * Gera Data-URI de mapa normal superelíptico derivado da Lei de Snell (n1*sin(theta1) = n2*sin(theta2)).
 */
export function generateSnellLensNormalMapDataUrl(size = 96, bevelWidth = 0.24): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(size, size);
  const eta = 1.0 / 1.52;

  for (let y = 0; y < size; y++) {
    const v = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const u = (x / (size - 1)) * 2 - 1;
      const r4 = Math.pow(Math.abs(u), 4) + Math.pow(Math.abs(v), 4);
      const distFromEdge = Math.max(0, 1 - Math.pow(r4, 0.25));

      let dx = 0;
      let dy = 0;
      if (distFromEdge < bevelWidth) {
        const s = 1 - distFromEdge / bevelWidth;
        const slope = s / Math.sqrt(Math.max(0.04, 1 - s * s));
        const len = Math.hypot(u, v) || 1;
        const nx = (u / len) * slope;
        const ny = (v / len) * slope;
        const nz = 1.0;
        const nNorm = Math.hypot(nx, ny, nz);
        const N = { x: nx / nNorm, y: ny / nNorm, z: nz / nNorm };
        const cosTheta1 = N.z;
        const k = 1 - eta * eta * (1 - cosTheta1 * cosTheta1);
        if (k >= 0) {
          const factor = eta * cosTheta1 - Math.sqrt(k);
          dx = factor * N.x;
          dy = factor * N.y;
        }
      }

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 127)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 127)));
      img.data[idx + 2] = 128;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Filtros ópticos SVG para refração Liquid Glass, Lente de Snell com Aberração Cromática RGB
 * e iluminação especular Fresnel rastreando o cursor a 60fps sem disparar re-renders React.
 */
export const LiquidGlassRefractionDefs: React.FC = () => {
  const lightRef = useRef<SVGFEPointLightElement | null>(null);
  const [normalMapUrl, setNormalMapUrl] = useState<string>('');

  useEffect(() => {
    setNormalMapUrl(generateSnellLensNormalMapDataUrl(96, 0.24));
    let rafId = 0;
    let mx = 220;
    let my = 180;

    const onMove = (e: MouseEvent) => {
      mx = e.clientX;
      my = e.clientY;
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (lightRef.current) {
            lightRef.current.setAttribute('x', String(Math.round(mx)));
            lightRef.current.setAttribute('y', String(Math.round(my)));
          }
        });
      }
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <svg aria-hidden="true" className="pointer-events-none fixed h-0 w-0 opacity-0">
      <defs>
        <filter
          id="aether-liquid-refraction"
          x="-10%"
          y="-10%"
          width="120%"
          height="120%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.012 0.025"
            numOctaves={2}
            seed={7}
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale={6}
            xChannelSelector="R"
            yChannelSelector="G"
            result="refracted"
          />
          <feSpecularLighting
            in="noise"
            surfaceScale={1.5}
            specularConstant={0.6}
            specularExponent={24}
            lightingColor="#a5f3fc"
            result="spec"
          >
            <fePointLight ref={lightRef} x={220} y={180} z={160} />
          </feSpecularLighting>
          <feComposite in="spec" in2="SourceAlpha" operator="in" result="specMask" />
          <feBlend in="refracted" in2="specMask" mode="screen" />
        </filter>

        {/* Lente de Snell + Dispersão Cromática RGB de Cauchy (Vol. 10 Cap. 16.2) */}
        <filter
          id="aether-snell-chromatic-glass"
          x="-10%"
          y="-10%"
          width="120%"
          height="120%"
          colorInterpolationFilters="sRGB"
        >
          {normalMapUrl && (
            <feImage href={normalMapUrl} preserveAspectRatio="none" result="snellLensMap" />
          )}
          <feDisplacementMap
            in="SourceGraphic"
            in2="snellLensMap"
            scale={22}
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispRed"
          />
          <feColorMatrix
            in="dispRed"
            type="matrix"
            values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="chRed"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="snellLensMap"
            scale={26}
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispGreen"
          />
          <feColorMatrix
            in="dispGreen"
            type="matrix"
            values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="chGreen"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="snellLensMap"
            scale={30}
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispBlue"
          />
          <feColorMatrix
            in="dispBlue"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
            result="chBlue"
          />
          <feBlend in="chRed" in2="chGreen" mode="screen" result="rgBlend" />
          <feBlend in="rgBlend" in2="chBlue" mode="screen" result="chromaticRefracted" />
        </filter>
      </defs>
    </svg>
  );
};
