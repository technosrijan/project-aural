import { Color } from 'three';
import { MAP, Mat, type Box } from '../sim/map';
import { inRects } from '../sim/mapTypes';
import type { GiScene, RGB } from './gi';
import { LAYER_AVG, matLook, wallLook } from './matLook';
import type { Parts } from '../world/rows';
import { worldBoxes } from './worldDef';
import { L } from '../world/tex';
import { LOOK } from './look';
import { lanternPools } from './festivalMesh';

/** What the light bake sees of a map: its boxes in their average colours, its sun and sky, and its lamps. */
export function giScene(parts?: ReadonlyMap<Box, Parts>): GiScene {
  const K = MAP.look, look = matLook(), walls = wallLook();
  // which house of a block a point is on
  const toneOf = (b: Box, x: number, z: number): number => {
    const p = parts?.get(b);
    if (!p) return b.tone ?? 0;
    let i = 0, j = 0; while (i < p.xs.length - 2 && x > p.xs[i + 1]) i++; while (j < p.zs.length - 2 && z > p.zs[j + 1]) j++;
    return p.tone[i][j];
  };
  const mul = (a: readonly number[], b: readonly number[]): RGB => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
  const lin = (h: number): RGB => { const c = new Color(h); return [c.r, c.g, c.b]; };
  const zone = (x: number, z: number) => (z > K.attackZ ? K.walls.attack : z < K.defendZ ? K.walls.defend : x < K.aX ? K.walls.a : x > K.bX ? K.walls.b : K.walls.mid);
  const zen = LOOK.zenith, hor = LOOK.horizon, sky = LOOK.sky;
  // the sky's own gradient, scaled so that an open floor gets the map's sky light
  const lum = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b;
  // brighter than the eye would have it: a player in the shade must still read against the wall behind
  const FILL = K.festival ? 0.8 : K.modern ? 1.15 : 1.0;
  const k = FILL * lum(sky.r, sky.g, sky.b) / lum(zen.r * 0.55 + hor.r * 0.45, zen.g * 0.55 + hor.g * 0.45, zen.b * 0.55 + hor.b * 0.45);
  const S: RGB[] = [];
  for (let i = 0; i < 65; i++) {
    const t = Math.pow(i / 64, 0.55);
    // half the painted sky, half the map's chosen sky colour, so the mood set in the map's look carries through
    S.push([0.5 * k * (hor.r + (zen.r - hor.r) * t) + 0.5 * FILL * sky.r, 0.5 * k * (hor.g + (zen.g - hor.g) * t) + 0.5 * FILL * sky.g, 0.5 * k * (hor.b + (zen.b - hor.b) * t) + 0.5 * FILL * sky.b]);
  }
  const below: RGB = [LOOK.ground.r * 0.6, LOOK.ground.g * 0.6, LOOK.ground.b * 0.6];
  const cA = K.cobbleA as RGB, cB = K.cobbleB as RGB;
  const lamps: GiScene['lamps'] = [];
  if (K.festival) {
    const lay = MAP.geom?.layout, extra: [number, number, number, number][] = [];
    let c: [number, number] = [0, 0];
    for (const m of lay?.landmarks ?? []) if (m.kind === 'sakura') { c = [(m.r[0] + m.r[2]) / 2, (m.r[1] + m.r[3]) / 2]; extra.push([c[0], m.h + 3.2, c[1], 2.6]); }
    for (const m of lay?.landmarks ?? []) if (m.kind === 'toro') extra.push([(m.r[0] + m.r[2]) / 2, m.h - 0.3, (m.r[1] + m.r[3]) / 2, 0.9]);
    for (const p of lanternPools(lay?.flags ?? [], extra, 40, c)) if (p[3] > 0) lamps.push({ p: [p[0], p[1], p[2]], k: p[3] * 0.5, c: [1.0, 0.5, 0.24], reach: 8.5 });
  }
  return {
    boxes: worldBoxes().boxes,
    sunDir: [LOOK.sunDir.x, LOOK.sunDir.y, LOOK.sunDir.z], sun: [LOOK.sun.r, LOOK.sun.g, LOOK.sun.b],
    sky: (_x, y) => (y < 0 ? below : S[Math.min(64, Math.floor(y * 64))]),
    albedo: (b: Box, _nx, ny, _nz, x, y, z) => {
      if (b.mat === Mat.Wall) {
        const tone = toneOf(b, x, z), zc = zone(x, z), p = K.palette[tone % K.palette.length], m = K.paletteMix, own = walls.layer[tone % 8], k = own < 0 ? 1 : walls.lift[tone % 8];
        const c: RGB = [(zc[0] + (p[0] - zc[0]) * m) * k, (zc[1] + (p[1] - zc[1]) * m) * k, (zc[2] + (p[2] - zc[2]) * m) * k];
        return mul(c, y < 0.6 && ny < 0.5 ? mul(lin(K.cladding), LAYER_AVG[L.StoneBase]) : LAYER_AVG[own < 0 ? look.layer[Mat.Wall] : own]);
      }
      if (b.mat === Mat.Floor && ny > 0.5) {
        const r = K.siteRectA, q = K.siteRectB;
        if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) return mul(cA, LAYER_AVG[L.Tile]);
        if (x > q[0] && x < q[2] && z > q[1] && z < q[3]) return mul(cB, LAYER_AVG[L.Tile]);
        if (K.ground.length && inRects(K.ground, x, z)) return mul(K.groundTint as RGB, LAYER_AVG[L.Dirt]);
      }
      const t = look.tint[b.mat];
      return mul([t.r, t.g, t.b], LAYER_AVG[look.layer[b.mat]]);
    },
    fill: K.festival ? [0.06 + 0.1 * sky.r, 0.06 + 0.1 * sky.g, 0.07 + 0.12 * sky.b] : [0.08 + 0.08 * sky.r, 0.08 + 0.08 * sky.g, 0.08 + 0.1 * sky.b],
    lamps,
  };
}
