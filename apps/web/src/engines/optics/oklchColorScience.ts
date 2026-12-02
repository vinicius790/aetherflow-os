/**
 * Perceptual Color Science Engine based on Björn Ottosson's Oklab / Oklch space.
 *
 * Provides:
 * - Exact Oklch -> Linear sRGB conversion with binary-search chroma gamut clipping
 * - Companded sRGB hex formatting
 * - WCAG 2.1/2.2 relative luminance & contrast ratio computation
 * - Mach-band-free perceptual CFD lookup table (LUT) generation
 */

export type LinearSrgbTuple = [number, number, number];
export type SrgbTuple = [number, number, number];
export type SrgbInput =
  | readonly [number, number, number]
  | { readonly r: number; readonly g: number; readonly b: number };

export interface OklchColor {
  readonly L: number;
  readonly C: number;
  readonly H: number;
}

export interface PerceptualCfdLutEntry {
  readonly t: number;
  readonly oklch: OklchColor;
  readonly linearSrgb: LinearSrgbTuple;
  readonly srgb: SrgbTuple;
  readonly hex: string;
}

const GAMUT_BINARY_SEARCH_ITERATIONS = 32;
const DEG_TO_RAD = Math.PI / 180;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clamp255(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 255 ? 255 : value;
}

function isInSrgbGamut(rgb: readonly [number, number, number]): boolean {
  return (
    rgb[0] >= 0 &&
    rgb[0] <= 1 &&
    rgb[1] >= 0 &&
    rgb[1] <= 1 &&
    rgb[2] >= 0 &&
    rgb[2] <= 1
  );
}

/**
 * Exact Björn Ottosson Oklab -> LMS^(1/3) -> LMS -> Linear sRGB transformation.
 */
function oklabToLinearSrgbUnclamped(
  L: number,
  a: number,
  b: number
): LinearSrgbTuple {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

/**
 * Converts a single linear sRGB channel [0, 1] to companded sRGB [0, 1]
 * using the IEC 61966-2-1 transfer function.
 */
export function linearToSrgbChannel(linear: number): number {
  const c = clamp01(linear);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/**
 * Converts a single companded sRGB channel [0, 1] to linear sRGB [0, 1]
 * using the WCAG 2.1/2.2 threshold (0.04045).
 */
export function srgbChannelToLinear(srgbUnit: number): number {
  const c = clamp01(srgbUnit);
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Converts Oklch (L in [0, 1], C >= 0, H in degrees) to in-gamut Linear sRGB [0, 1]^3.
 * Out-of-gamut colors are mapped onto the sRGB boundary along constant (L, H)
 * via binary-search chroma gamut clipping.
 */
export function oklchToLinearSrgb(
  L: number,
  C: number,
  H: number
): LinearSrgbTuple {
  const lClamped = clamp01(L);
  if (lClamped <= 0) return [0, 0, 0];
  if (lClamped >= 1) return [1, 1, 1];

  const cTarget = Number.isFinite(C) && C > 0 ? C : 0;
  if (cTarget === 0) {
    const neutral = oklabToLinearSrgbUnclamped(lClamped, 0, 0);
    return [clamp01(neutral[0]), clamp01(neutral[1]), clamp01(neutral[2])];
  }

  const hRad = (Number.isFinite(H) ? H : 0) * DEG_TO_RAD;
  const cosH = Math.cos(hRad);
  const sinH = Math.sin(hRad);

  const raw = oklabToLinearSrgbUnclamped(
    lClamped,
    cTarget * cosH,
    cTarget * sinH
  );
  if (isInSrgbGamut(raw)) {
    return [clamp01(raw[0]), clamp01(raw[1]), clamp01(raw[2])];
  }

  let lo = 0;
  let hi = cTarget;
  for (let i = 0; i < GAMUT_BINARY_SEARCH_ITERATIONS; i++) {
    const mid = 0.5 * (lo + hi);
    const candidate = oklabToLinearSrgbUnclamped(
      lClamped,
      mid * cosH,
      mid * sinH
    );
    if (isInSrgbGamut(candidate)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const clipped = oklabToLinearSrgbUnclamped(lClamped, lo * cosH, lo * sinH);
  return [clamp01(clipped[0]), clamp01(clipped[1]), clamp01(clipped[2])];
}

/**
 * Converts Oklch (L, C, H) to 8-bit sRGB [0..255]^3 with binary-search gamut clipping.
 */
export function oklchToSrgb255(L: number, C: number, H: number): SrgbTuple {
  const [lr, lg, lb] = oklchToLinearSrgb(L, C, H);
  return [
    Math.round(linearToSrgbChannel(lr) * 255),
    Math.round(linearToSrgbChannel(lg) * 255),
    Math.round(linearToSrgbChannel(lb) * 255),
  ];
}

function toHexByte(byte: number): string {
  return Math.max(0, Math.min(255, Math.round(byte)))
    .toString(16)
    .padStart(2, '0');
}

/**
 * Converts Oklch (L, C, H) to an sRGB CSS hex string `#rrggbb`.
 */
export function oklchToSrgbHex(L: number, C: number, H: number): string {
  const [r, g, b] = oklchToSrgb255(L, C, H);
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

function extractSrgbChannels(rgb: SrgbInput): readonly [number, number, number] {
  if (Array.isArray(rgb)) {
    return [clamp255(rgb[0]), clamp255(rgb[1]), clamp255(rgb[2])];
  }
  const obj = rgb as { readonly r: number; readonly g: number; readonly b: number };
  return [clamp255(obj.r), clamp255(obj.g), clamp255(obj.b)];
}

/**
 * Computes WCAG 2.1/2.2 relative luminance Y in [0, 1] from 8-bit sRGB [0..255].
 */
export function computeRelativeLuminance(rgb: SrgbInput): number {
  const [r, g, b] = extractSrgbChannels(rgb);
  const rLin = srgbChannelToLinear(r / 255);
  const gLin = srgbChannelToLinear(g / 255);
  const bLin = srgbChannelToLinear(b / 255);
  return 0.2126 * rLin + 0.7152 * gLin + 0.0722 * bLin;
}

/**
 * Computes the WCAG 2.1/2.2 contrast ratio in [1, 21] between two 8-bit sRGB colors.
 */
export function computeWcagContrastRatio(
  rgb1: SrgbInput,
  rgb2: SrgbInput
): number {
  const lum1 = computeRelativeLuminance(rgb1);
  const lum2 = computeRelativeLuminance(rgb2);
  const lighter = lum1 > lum2 ? lum1 : lum2;
  const darker = lum1 > lum2 ? lum2 : lum1;
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Evaluates a C-infinity smooth, strictly monotonic Oklch trajectory designed
 * to stay strictly inside the sRGB gamut across t in [0, 1], preventing
 * derivative discontinuities (kinks) and luminance reversals that cause Mach bands.
 */
function samplePerceptualCfdOklch(t: number): OklchColor {
  const u = clamp01(t);
  // Constant dL/dt = 0.70, d^2L/dt^2 = 0 -> zero luminance Mach bands
  const L = 0.22 + 0.70 * u;
  // Smooth C^inf chroma envelope well within sRGB gamut across the whole hue sweep
  const C = 0.052 + 0.078 * Math.sin(Math.PI * u);
  // Continuous 180-degree thermal-scientific hue sweep: indigo (275) -> crimson (5) -> gold (95)
  const H = (275 + 180 * u) % 360;
  return { L, C, H };
}

/**
 * Generates a perceptually uniform, Mach-band-free scientific CFD colormap LUT
 * in Oklch space with exact Oklab->sRGB conversion.
 *
 * @param steps Number of LUT entries (defaults to 256, minimum 2).
 */
export function generatePerceptualCfdLut(
  steps = 256
): PerceptualCfdLutEntry[] {
  const count = Math.max(2, Math.floor(Number.isFinite(steps) ? steps : 256));
  const lut: PerceptualCfdLutEntry[] = new Array<PerceptualCfdLutEntry>(count);

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const oklch = samplePerceptualCfdOklch(t);
    const linearSrgb = oklchToLinearSrgb(oklch.L, oklch.C, oklch.H);
    const srgb: SrgbTuple = [
      Math.round(linearToSrgbChannel(linearSrgb[0]) * 255),
      Math.round(linearToSrgbChannel(linearSrgb[1]) * 255),
      Math.round(linearToSrgbChannel(linearSrgb[2]) * 255),
    ];
    const hex = `#${toHexByte(srgb[0])}${toHexByte(srgb[1])}${toHexByte(srgb[2])}`;

    lut[i] = {
      t,
      oklch,
      linearSrgb,
      srgb,
      hex,
    };
  }

  return lut;
}
