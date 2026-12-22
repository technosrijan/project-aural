import { DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, PMREMGenerator, RGBAFormat, type Texture, type WebGLRenderer } from 'three';

/**
 * The light the guns stand in: a photographer's studio rather than a room. A few soft
 * boxes painted into a small sky (a big key up and to the left, a cool strip on the right,
 * a long low strip ahead) are what draws a clean highlight along every rounded edge.
 * scripts/guns/studio.py holds the same boxes for the Blender previews and shop pictures.
 */
type Box = { at: [number, number]; half: [number, number]; soft: number; color: [number, number, number]; k: number };
const BOXES: Box[] = [
  { at: [-62, 52], half: [34, 13], soft: 9, color: [1.0, 0.97, 0.92], k: 9.0 },
  { at: [58, 30], half: [7, 30], soft: 6, color: [0.74, 0.88, 1.0], k: 5.0 },
  { at: [180, 16], half: [60, 5], soft: 5, color: [0.8, 0.9, 1.0], k: 2.6 },
  { at: [-150, 40], half: [12, 12], soft: 8, color: [1.0, 0.9, 0.78], k: 3.0 },
  { at: [0, 4], half: [34, 14], soft: 26, color: [0.94, 0.97, 1.0], k: 0.55 },
];
const SKY = [0.5, 0.6, 0.74], HORIZON = [0.42, 0.43, 0.45], GROUND = [0.13, 0.11, 0.1];

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => { const t = clamp(v); return t * t * (3 - 2 * t); };

/** Light arriving from direction (x right, y up, z behind the eye). */
export function studioRadiance(x: number, y: number, z: number, out: number[]): number[] {
  const t = clamp(y * 0.5 + 0.5);
  const up = clamp((t - 0.5) * 2), dn = Math.pow(clamp(t * 2), 2.2);
  for (let c = 0; c < 3; c++) out[c] = t > 0.5 ? HORIZON[c] + (SKY[c] - HORIZON[c]) * up : GROUND[c] + (HORIZON[c] - GROUND[c]) * dn;
  const az = Math.atan2(x, z) * 180 / Math.PI, el = Math.asin(Math.max(-1, Math.min(1, y)));
  for (const b of BOXES) {
    const da = Math.abs((((az - b.at[0] + 180) % 360) + 360) % 360 - 180) * Math.cos(el);
    const m = smooth((b.half[0] + b.soft - da) / b.soft) * smooth((b.half[1] + b.soft - Math.abs(el * 180 / Math.PI - b.at[1])) / b.soft);
    if (m > 0) for (let c = 0; c < 3; c++) out[c] += b.color[c] * b.k * m;
  }
  return out;
}

const made = new WeakMap<WebGLRenderer, Texture>();

/** The studio as a filtered environment map (one per renderer, shared by the gun in hand and the armory). */
export function gunStudio(renderer: WebGLRenderer): Texture {
  const have = made.get(renderer);
  if (have) return have;
  const W = 256, H = 128, px = new Uint16Array(W * H * 4), c = [0, 0, 0], one = DataUtils.toHalfFloat(1);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    // three's equirectangular layout: u = atan(z, x) / 2pi + 0.5, v = asin(y) / pi + 0.5
    const a = ((i + 0.5) / W - 0.5) * 2 * Math.PI, e = ((j + 0.5) / H - 0.5) * Math.PI;
    studioRadiance(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a), c);
    const o = (j * W + i) * 4;
    for (let k = 0; k < 3; k++) px[o + k] = DataUtils.toHalfFloat(c[k]);
    px[o + 3] = one;
  }
  const eq = new DataTexture(px, W, H, RGBAFormat, HalfFloatType);
  eq.mapping = EquirectangularReflectionMapping;
  eq.minFilter = eq.magFilter = LinearFilter;
  eq.needsUpdate = true;
  const pm = new PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(eq).texture;
  pm.dispose();
  eq.dispose();
  made.set(renderer, env);
  return env;
}
