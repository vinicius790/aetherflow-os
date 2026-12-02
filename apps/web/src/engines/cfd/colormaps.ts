import { ColormapId } from '@aether/shared-types';

type RgbStop = [number, number, number, number]; // [t, R, G, B]

const STOPS: Record<ColormapId, RgbStop[]> = {
  thermal: [
    [0.0, 52, 168, 83],
    [0.35, 163, 214, 108],
    [0.55, 251, 224, 114],
    [0.78, 245, 152, 92],
    [1.0, 228, 76, 76],
  ],
  'diverging-rdwhbu': [
    [0.0, 56, 114, 184],
    [0.25, 134, 178, 222],
    [0.5, 245, 247, 250],
    [0.75, 238, 150, 140],
    [1.0, 214, 68, 72],
  ],
  viridis: [
    [0.0, 68, 1, 84],
    [0.25, 59, 82, 139],
    [0.5, 33, 145, 140],
    [0.75, 94, 201, 98],
    [1.0, 253, 231, 37],
  ],
  inferno: [
    [0.0, 15, 12, 41],
    [0.25, 106, 23, 110],
    [0.5, 188, 55, 84],
    [0.75, 249, 142, 9],
    [1.0, 252, 255, 164],
  ],
};

function buildLut(stops: RgbStop[]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) {
      if (t >= stops[k][0] && t <= stops[k + 1][0]) {
        s0 = stops[k];
        s1 = stops[k + 1];
        break;
      }
    }
    const localT = s1[0] > s0[0] ? (t - s0[0]) / (s1[0] - s0[0]) : 0;
    lut[i * 3] = Math.round(s0[1] + (s1[1] - s0[1]) * localT);
    lut[i * 3 + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * localT);
    lut[i * 3 + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * localT);
  }
  return lut;
}

const LUT_CACHE: Record<ColormapId, Uint8ClampedArray> = {
  thermal: buildLut(STOPS.thermal),
  'diverging-rdwhbu': buildLut(STOPS['diverging-rdwhbu']),
  viridis: buildLut(STOPS.viridis),
  inferno: buildLut(STOPS.inferno),
};

export function sampleColormapRgb(colormap: ColormapId, normT: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(normT) ? normT : 0));
  const idx = Math.round(clamped * 255) * 3;
  const lut = LUT_CACHE[colormap];
  return [lut[idx], lut[idx + 1], lut[idx + 2]];
}

export function pickContrastingCellText(r: number, g: number, b: number): string {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 142 ? '#0f172a' : '#f8fafc';
}
