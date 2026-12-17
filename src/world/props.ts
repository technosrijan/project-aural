import { Mat, type Box } from '../sim/map';
import { inRects, type Rect } from '../sim/mapTypes';
import { Frame, Geo, type V3 } from './geo';

/**
 * Hand-placed scenery on top of the collision map, all visual only: tiled roof caps
 * on the walls, windows with frames, sills, shutters and striped awnings, doors,
 * and battens on the crates. Everything below 2.4 m sits within a few centimetres of
 * a wall or crate face, so nothing changes how the map plays; deeper pieces
 * (sills, awnings, planters) are all above head height.
 */

const ARENA = { x0: -41, x1: 41, z0: -72.5, z1: 81 };
const inArena = (x: number, z: number) => x > ARENA.x0 && x < ARENA.x1 && z > ARENA.z0 && z < ARENA.z1;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** clear of anything else in the collision map near this face point (doorway lintels, crossing walls) */
function clearAt(boxes: readonly Box[], self: Box, x: number, y: number, z: number, r: number): boolean {
  for (const b of boxes) {
    if (b === self || !b.collide) continue;
    if (Math.abs(x - b.cx) < b.sx / 2 + r && Math.abs(y - b.cy) < b.sy / 2 + r && Math.abs(z - b.cz) < b.sz / 2 + r) return false;
  }
  return true;
}

/** pitched tile cap along a wall top: two tiled slopes, ridge, fascia boards and gable ends */
function roofCap(g: Geo, f: Frame, len: number, top: number, half: number): void {
  const over = 0.38, rise = 0.55, eaveY = top + 0.02, ridgeY = top + rise, w = half + over;
  const s0 = -len / 2 - 0.3, s1 = len / 2 + 0.3, slope = Math.hypot(w, rise - 0.02);
  for (const sg of [1, -1]) {
    const n = f.dir(0, w, sg * (rise - 0.02));
    g.quad(f.p(s0, eaveY, sg * w), f.p(s1, eaveY, sg * w), f.p(s1, ridgeY, 0), f.p(s0, ridgeY, 0), n, Mat.RoofTile,
      [[s0 * 0.5, 0], [s1 * 0.5, 0], [s1 * 0.5, slope * 0.5], [s0 * 0.5, slope * 0.5]], [0.85, 0.85, 1, 1]);
    // underside of the overhang, in shade
    g.quad(f.p(s0, eaveY, sg * w), f.p(s1, eaveY, sg * w), f.p(s1, eaveY, sg * half), f.p(s0, eaveY, sg * half), [0, -1, 0], Mat.Plank,
      [[s0 * 0.5, 0], [s1 * 0.5, 0], [s1 * 0.5, over * 0.5], [s0 * 0.5, over * 0.5]], 0.55);
    // fascia board along the eave
    f.box(g, s0, s1, eaveY - 0.14, eaveY + 0.02, sg > 0 ? w - 0.04 : -w, sg > 0 ? w : -w + 0.04, Mat.Plank, { ao: 0.9 });
  }
  // ridge cap: a rounded row of tiles
  const r = 0.11;
  for (let i = 0; i < 4; i++) {
    const a0 = (i / 4) * Math.PI, a1 = ((i + 1) / 4) * Math.PI;
    const y0 = ridgeY + Math.sin(a0) * r, y1 = ridgeY + Math.sin(a1) * r, d0 = Math.cos(a0) * r, d1 = Math.cos(a1) * r;
    const am = (a0 + a1) / 2;
    g.quad(f.p(s0, y0, d0), f.p(s1, y0, d0), f.p(s1, y1, d1), f.p(s0, y1, d1), f.dir(0, Math.sin(am), Math.cos(am)), Mat.Roof,
      [[s0 * 0.5, i * 0.05], [s1 * 0.5, i * 0.05], [s1 * 0.5, (i + 1) * 0.05], [s0 * 0.5, (i + 1) * 0.05]], 1);
  }
  // gable ends: plaster triangles closing the roof
  for (const [s, sg] of [[s0 + 0.3, -1], [s1 - 0.3, 1]] as const) {
    g.tri(f.p(s, top, -half), f.p(s, top, half), f.p(s, ridgeY - 0.05, 0), f.dir(sg, 0, 0), Mat.Wall,
      [[-half * 0.5, top * 0.5], [half * 0.5, top * 0.5], [0, (ridgeY - 0.05) * 0.5]], 0.95);
  }
}

/** a window on a wall face: glass, frame, sill, head, shutters, and sometimes an awning and planter */
function windowAt(g: Geo, f: Frame, s: number, y0: number, w: number, h: number, r: () => number, awning: boolean, planters: Planter[]): void {
  const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h, ft = 0.1;
  // glass, set back from the frame
  g.quad(f.p(s0, y0, 0.012), f.p(s1, y0, 0.012), f.p(s1, y1, 0.012), f.p(s0, y1, 0.012), f.dir(0, 0, 1), Mat.Window,
    [[1, 0], [0, 0], [0, 1], [1, 1]], 0.8);
  // frame
  f.box(g, s0 - ft, s1 + ft, y1, y1 + ft, 0, 0.07, Mat.Frame, { skip: 1 });
  f.box(g, s0 - ft, s0, y0, y1, 0, 0.07, Mat.Frame, { skip: 1 | 4 | 8 });
  f.box(g, s1, s1 + ft, y0, y1, 0, 0.07, Mat.Frame, { skip: 1 | 4 | 8 });
  // stone sill and head
  f.box(g, s0 - 0.2, s1 + 0.2, y0 - 0.1, y0, 0, 0.17, Mat.Stone, { skip: 1, aoLow: 0.7 });
  f.box(g, s0 - 0.24, s1 + 0.24, y1 + ft, y1 + ft + 0.18, 0, 0.09, Mat.Stone, { skip: 1 });
  // shutters, open flat against the wall either side
  const sw = w * 0.5 + 0.04;
  f.box(g, s0 - ft - sw - 0.02, s0 - ft - 0.02, y0 + 0.02, y1 - 0.02, 0, 0.04, Mat.Shutter, { skip: 1, fit: true });
  f.box(g, s1 + ft + 0.02, s1 + ft + sw + 0.02, y0 + 0.02, y1 - 0.02, 0, 0.04, Mat.Shutter, { skip: 1, fit: true });
  if (awning) {
    const a0 = y1 + 0.42, a1 = a0 - 0.5, out = 0.85, e0 = s0 - 0.3, e1 = s1 + 0.3;
    const n = f.dir(0, out, 0.5);
    g.quad(f.p(e0, a0, 0.02), f.p(e1, a0, 0.02), f.p(e1, a1, out), f.p(e0, a1, out), n, Mat.Awning,
      [[0, 1], [3, 1], [3, 0], [0, 0]], 1);
    g.quad(f.p(e0, a0, 0.02), f.p(e1, a0, 0.02), f.p(e1, a1, out), f.p(e0, a1, out), [-n[0], -n[1], -n[2]], Mat.Awning,
      [[0, 1], [3, 1], [3, 0], [0, 0]], 0.55);
    // valance strip hanging off the front edge
    g.quad(f.p(e0, a1, out), f.p(e1, a1, out), f.p(e1, a1 - 0.2, out), f.p(e0, a1 - 0.2, out), f.dir(0, 0, 1), Mat.Awning,
      [[0, 0.25], [3, 0.25], [3, 0], [0, 0]], 0.9);
    // side flaps
    for (const [e, sg] of [[e0, -1], [e1, 1]] as const) {
      g.tri(f.p(e, a0, 0.02), f.p(e, a1, out), f.p(e, a1, 0.02), f.dir(sg, 0, 0), Mat.Awning, [[0, 1], [0.3, 0], [0, 0]], 0.8);
    }
  } else if (r() < 0.6) {
    // planter box under the sill (foliage fills it later)
    f.box(g, s0 - 0.05, s1 + 0.05, y0 - 0.42, y0 - 0.12, 0, 0.3, Mat.Plank, { skip: 1, aoLow: 0.6 });
    planters.push({ f, s0, s1, y: y0 - 0.12 });
  }
}

/** a plank door with a stone surround, flush on a wall face */
function doorAt(g: Geo, f: Frame, s: number): void {
  const w = 1.3, h = 2.35, s0 = s - w / 2, s1 = s + w / 2;
  g.quad(f.p(s0, 0, 0.015), f.p(s1, 0, 0.015), f.p(s1, h, 0.015), f.p(s0, h, 0.015), f.dir(0, 0, 1), Mat.Door,
    [[s0 * 0.5, 0], [s1 * 0.5, 0], [s1 * 0.5, h * 0.5], [s0 * 0.5, h * 0.5]], [0.7, 0.7, 0.85, 0.85]);
  f.box(g, s0 - 0.22, s0, 0, h, 0, 0.05, Mat.Stone, { skip: 1 | 4 });
  f.box(g, s1, s1 + 0.22, 0, h, 0, 0.05, Mat.Stone, { skip: 1 | 4 });
  f.box(g, s0 - 0.3, s1 + 0.3, h, h + 0.3, 0, 0.07, Mat.Stone, { skip: 1 });
  // a step at the threshold, flush enough to walk over
  f.box(g, s0 - 0.1, s1 + 0.1, 0, 0.03, 0, 0.05, Mat.Stone, { skip: 1 | 4 });
}

/** a planter box's top, for foliage to fill */
export interface Planter { f: Frame; s0: number; s1: number; y: number }

export interface Props { geo: Geo; planters: Planter[] }

export function buildProps(boxes: readonly Box[], closed: readonly Rect[] = []): Props {
  const g = new Geo();
  const r = rng(77);
  const planters: Planter[] = [];
  const walls = boxes.filter((b) => b.mat === Mat.Wall && b.collide && b.sy >= 5 && b.rx === 0);
  let winCount = 0;
  for (const b of walls) {
    const alongX = b.sx >= b.sz, len = alongX ? b.sx : b.sz, half = (alongX ? b.sz : b.sx) / 2;
    const top = b.cy + b.sy / 2;
    const t: V3 = alongX ? [1, 0, 0] : [0, 0, 1];
    roofCap(g, new Frame([b.cx, 0, b.cz], t, alongX ? [0, 0, 1] : [1, 0, 0]), len, top, half);
    if (len < 7) continue;
    // windows on each face that looks into the arena, between the pilasters
    for (const sg of [1, -1]) {
      const n: V3 = alongX ? [0, 0, sg] : [sg, 0, 0];
      const ox = b.cx + n[0] * half, oz = b.cz + n[2] * half;
      if (!inArena(ox + n[0] * 1.5, oz + n[2] * 1.5) || inRects(closed, ox + n[0] * 1.5, oz + n[2] * 1.5)) continue;
      // t chosen so that s increases to the viewer's left: t = up x n
      const tf: V3 = [n[2], 0, -n[0]];
      const f = new Frame([ox, b.cy - b.sy / 2, oz], tf, n);
      const np = len >= 9 ? Math.floor(len / 6) : 0, step = len / (np + 1);
      const sAlong = (alongX ? b.cx : b.cz);
      for (let i = 0; i <= np; i++) {
        const o = -len / 2 + step * (i + 0.5);
        // local s for this world offset along the wall
        const wx = alongX ? b.cx + o : ox, wz = alongX ? oz : b.cz + o;
        const s = (wx - ox) * tf[0] + (wz - oz) * tf[2];
        if (step < 3.2) continue;
        const wy = 2.75;
        if (!clearAt(boxes, b, wx + n[0] * 0.3, wy + 1, wz + n[2] * 0.3, 0.9)) continue;
        if (!clearAt(boxes, b, wx + n[0] * 0.3, 3.2, wz + n[2] * 0.3, step / 2 - 0.2)) continue;
        const ww = Math.min(1.5, step - 2.2);
        windowAt(g, f, s, wy, ww, 1.7, r, winCount % 3 === 1, planters);
        winCount++;
        // a door under every fourth window, where the wall runs clear to the ground
        if (winCount % 4 === 2 && clearAt(boxes, b, wx + n[0] * 0.6, 1.2, wz + n[2] * 0.6, 1.1)) doorAt(g, f, s);
      }
      void sAlong;
    }
  }

  // battens on every crate: a frame strip on each edge and a diagonal-free band in the middle
  for (const b of boxes) {
    if (b.mat !== Mat.Cover || !b.collide) continue;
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
