import { MAP, Mat, type Box } from '../sim/map';
import { Frame, Geo, type V3 } from './geo';

/**
 * Battens on the crates and tree trunks. The houses' own dressing (windows, doors,
 * roofs) is in townKit.ts. All visual only, flush with the crate faces.
 */

/** a planter box's top, for foliage to fill */
export interface Planter { f: Frame; s0: number; s1: number; y: number }

export interface Props { geo: Geo; planters: Planter[] }

/** Two crates in three are drawn as cargo cases, picked by where they stand so it never changes (the monastery keeps its wooden chests). */
export function isCase(b: Box): boolean {
  if (b.mat !== Mat.Cover || !b.collide || MAP.look.monastery || MAP.look.crates === 'wood') return false;
  const h = Math.abs(Math.sin(b.cx * 12.9898 + b.cz * 78.233) * 43758.5453) % 1;
  return h < 0.67;
}

/** A wall standing on its own as cover (as tall as a person or more): painted like the houses, and framed in stone. */
export function isCoverWall(b: Box): boolean {
  return b.collide && !b.hide && b.rx === 0 && (b.mat === Mat.Stone || b.mat === Mat.Trim) && Math.abs(b.cy - b.sy / 2) < 0.01 && b.sy >= 1.6 && b.sy <= 3.3
    && Math.min(b.sx, b.sz) >= 0.9 && Math.max(b.sx, b.sz) <= 14 && !!MAP.geom?.layout.cover.some((c) => Math.abs((c[0] + c[2]) / 2 - b.cx) < 0.01 && Math.abs((c[1] + c[3]) / 2 - b.cz) < 0.01);
}
export const coverTone = (b: Box): number => Math.floor((Math.abs(Math.sin(b.cx * 7.13 + b.cz * 3.71) * 9631.7) % 1) * MAP.look.palette.length);

/** its frame: a plinth, a post at every corner, a coping along the top with a shadow gap under it, and a sunk panel on long faces */
function coverWall(g: Geo, b: Box): void {
  const hx = b.sx / 2, hz = b.sz / 2, y1 = b.sy, fest = !!MAP.look.festival, modern = !!MAP.look.modern;
  const post = fest ? Mat.Plank : modern ? Mat.Metal : Mat.Stone, cap = fest ? Mat.RoofTile : modern ? Mat.Metal : Mat.Stone;
  for (const [n, hs, hd] of [[[0, 0, 1], hx, hz], [[0, 0, -1], hx, hz], [[1, 0, 0], hz, hx], [[-1, 0, 0], hz, hx]] as [V3, number, number][]) {
    const f = new Frame([b.cx + n[0] * hd, 0, b.cz + n[2] * hd], [n[2], 0, -n[0]], n);
    const pw = Math.min(0.26, hs * 0.3), o = 0.045;
    f.box(g, -hs - o, hs + o, 0, 0.34, 0, 0.07, modern ? Mat.Metal : Mat.Stone, { skip: 1 | 4, aoLow: 0.6 });
    f.box(g, -hs - o, -hs + pw, 0.34, y1 - 0.16, 0, o, post, { skip: 1 | 4 | 8 });
    f.box(g, hs - pw, hs + o, 0.34, y1 - 0.16, 0, o, post, { skip: 1 | 4 | 8 });
    // long walls get a middle post or two
    const span = 2 * (hs - pw), k = Math.floor(span / 3.2);
    for (let i = 1; i <= k; i++) { const s = -hs + pw + (span * i) / (k + 1); f.box(g, s - 0.11, s + 0.11, 0.34, y1 - 0.16, 0, o * 0.8, post, { skip: 1 | 4 | 8 }); }
    if (!modern) f.box(g, -hs - 0.03, hs + 0.03, y1 - 0.24, y1 - 0.16, 0, 0.028, Mat.Accent, { skip: 1 | 16 | 32 });
    else f.box(g, -hs + pw, hs - pw, y1 - 0.21, y1 - 0.17, 0, 0.03, Mat.Lamp, { skip: 1 | 16 | 32 });
  }
  const f = new Frame([b.cx, 0, b.cz], [1, 0, 0], [0, 0, 1]);
  f.box(g, -hx - 0.065, hx + 0.065, y1 - 0.16, y1 + 0.03, -hz - 0.065, hz + 0.065, cap, {});
}

export function buildProps(boxes: readonly Box[]): Props {
  const g = new Geo();
  const planters: Planter[] = [];
  for (const b of boxes) if (isCoverWall(b)) coverWall(g, b);
  for (const b of boxes) {
    if (!isCase(b)) continue;
    // cargo case: dark corner guards on every vertical edge, a hazard band near the top, a rim round the lid
    const hx = b.sx / 2, hz = b.sz / 2, y0 = b.cy - b.sy / 2, y1 = b.cy + b.sy / 2, e = 0.12, o = 0.02;
    for (const [n, hs, hd] of [[[0, 0, 1], hx, hz], [[0, 0, -1], hx, hz], [[1, 0, 0], hz, hx], [[-1, 0, 0], hz, hx]] as [V3, number, number][]) {
      const tf: V3 = [n[2], 0, -n[0]];
      const f = new Frame([b.cx + n[0] * hd, 0, b.cz + n[2] * hd], tf, n);
      f.box(g, -hs - o, -hs + e, y0, y1 + o, -o, o, Mat.Metal, { skip: 4 });
      f.box(g, hs - e, hs + o, y0, y1 + o, -o, o, Mat.Metal, { skip: 4 });
      const hb = Math.min(0.22, b.sy * 0.15);
      f.box(g, -hs + e, hs - e, y1 - 0.12 - hb, y1 - 0.12, -o * 0.5, o * 0.5, Mat.Hazard, { fit: true });
      f.box(g, -hs + e, hs - e, y0, y0 + 0.08, -o, o, Mat.Metal, { aoLow: 0.6 });
      f.box(g, -hs + e, hs - e, y1 - 0.05, y1 + o, -o, o, Mat.Metal, {});
    }
  }
  // battens on every wooden crate: a frame strip on each edge and a diagonal-free band in the middle
  for (const b of boxes) {
    if (b.mat !== Mat.Cover || !b.collide || isCase(b)) continue;
    const hx = b.sx / 2, hz = b.sz / 2, y0 = b.cy - b.sy / 2, y1 = b.cy + b.sy / 2, e = 0.09, o = 0.018;
    for (const [n, hs, hd] of [[[0, 0, 1], hx, hz], [[0, 0, -1], hx, hz], [[1, 0, 0], hz, hx], [[-1, 0, 0], hz, hx]] as [V3, number, number][]) {
      const tf: V3 = [n[2], 0, -n[0]];
      const f = new Frame([b.cx + n[0] * hd, 0, b.cz + n[2] * hd], tf, n);
      f.box(g, -hs - o, -hs + e, y0, y1, -o, o, Mat.Plank, { skip: 4 });
      f.box(g, hs - e, hs + o, y0, y1, -o, o, Mat.Plank, { skip: 4 });
      f.box(g, -hs + e, hs - e, y1 - e, y1 + o, -o, o, Mat.Plank, {});
      f.box(g, -hs + e, hs - e, y0 + 0.02, y0 + e + 0.02, -o, o, Mat.Plank, { aoLow: 0.6 });
      if (b.sy > 1.6) f.box(g, -hs + e, hs - e, (y0 + y1) / 2 - e / 2, (y0 + y1) / 2 + e / 2, -o, o, Mat.Plank, {});
    }
  }
  return { geo: g, planters };
}

/** tree trunks from the foliage layout (x, z, r0, r1, height per tree): tapered hexagonal posts */
export function addTrunks(g: Geo, trunks: readonly number[]): void {
  const n = 6;
  for (let k = 0; k < trunks.length; k += 5) {
    const [x, z, r0, r1, h] = trunks.slice(k, k + 5);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
      const p = (a: number, r: number, y: number): V3 => [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
      g.quad(p(a0, r0, 0), p(a1, r0, 0), p(a1, r1, h), p(a0, r1, h), [Math.cos(am), 0.15, Math.sin(am)], Mat.Bark,
        [[i * 0.25, 0], [(i + 1) * 0.25, 0], [(i + 1) * 0.25, h * 0.5], [i * 0.25, h * 0.5]], [0.7, 0.7, 0.5, 0.5]);
    }
  }
}
