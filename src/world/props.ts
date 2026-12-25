import { MAP, Mat, type Box } from '../sim/map';
import { Frame, Geo, type V3 } from './geo';
import { townOf } from './fronts';
import { coverBase, coverKinds, dressCover } from './cover';

/**
 * Battens on the crates and tree trunks. The houses' own dressing (windows, doors,
 * roofs) is in townKit.ts. All visual only, flush with the crate faces.
 */

/** a planter box's top, for foliage to fill */
export interface Planter { f: Frame; s0: number; s1: number; y: number; /** the loose top of a clipped hedge: small leaves, no flowers */ hedge?: boolean; /** a pot by the wall: one bush */ pot?: number }

export interface Props { geo: Geo; planters: Planter[] }

/** Two crates in three are drawn as cargo cases, picked by where they stand so it never changes (in the transit district; the old towns have wooden crates). */
export function isCase(b: Box): boolean {
  if (b.mat !== Mat.Cover || !b.collide || !MAP.look.modern) return false;
  const h = Math.abs(Math.sin(b.cx * 12.9898 + b.cz * 78.233) * 43758.5453) % 1;
  return h < 0.67;
}

/** A block standing on its own as cover (as tall as a person or more): cover.ts makes a thing of it. */
export function isCoverWall(b: Box): boolean {
  return b.collide && !b.hide && b.rx === 0 && (b.mat === Mat.Stone || b.mat === Mat.Trim) && Math.abs(b.cy - b.sy / 2) < 0.01 && b.sy >= 1.6 && b.sy <= 3.3
    && Math.min(b.sx, b.sz) >= 0.9 && Math.max(b.sx, b.sz) <= 14 && !!MAP.geom?.layout.cover.some((c) => Math.abs((c[0] + c[2]) / 2 - b.cx) < 0.01 && Math.abs((c[1] + c[3]) / 2 - b.cz) < 0.01);
}
export const coverTone = (b: Box): number => Math.floor((Math.abs(Math.sin(b.cx * 7.13 + b.cz * 3.71) * 9631.7) % 1) * MAP.look.palette.length);

const mapTown = () => townOf({ ...MAP.look, harbour: MAP.look.backdrop === 'sea' });
/** the material each cover block shows between its dressing (-1: painted plaster) */
export function coverBases(boxes: readonly Box[]): Map<Box, number> {
  const cover = boxes.filter(isCoverWall), kinds = coverKinds(cover, mapTown());
  return new Map(cover.map((b, i) => [b, coverBase(kinds[i])]));
}

export function buildProps(boxes: readonly Box[], g = new Geo()): Props {
  const planters: Planter[] = [], town = mapTown();
  const cover = boxes.filter(isCoverWall), kinds = coverKinds(cover, town);
  cover.forEach((b, i) => dressCover(g, b, kinds[i], planters, town));
  // the posts that carry a canopy or a gallery are piers too, not bare columns
  for (const b of boxes) if (b.mat === Mat.Trim && b.collide && !b.hide && b.sy >= 2.8 && b.cy <= b.sy / 2 + 0.01 && b.sx <= 1.3 && b.sz <= 1.3 && !cover.includes(b)) dressCover(g, b, 'pier', planters, town);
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
  // a wooden crate: boards laid across, a frame of lighter battens, a brace from corner to corner, iron on the corners
  for (const b of boxes) {
    if (b.mat !== Mat.Cover || !b.collide || isCase(b)) continue;
    const hx = b.sx / 2, hz = b.sz / 2, y0 = b.cy - b.sy / 2, y1 = b.cy + b.sy / 2, e = 0.1, o = 0.045, H = y1 - y0;
    for (const [n, hs, hd] of [[[0, 0, 1], hx, hz], [[0, 0, -1], hx, hz], [[1, 0, 0], hz, hx], [[-1, 0, 0], hz, hx]] as [V3, number, number][]) {
      const f = new Frame([b.cx + n[0] * hd, 0, b.cz + n[2] * hd], [n[2], 0, -n[0]], n);
      const rows = Math.max(3, Math.round((H - 2 * e) / 0.24)), h = (H - 2 * e) / rows;
      for (let r = 0; r < rows; r++) f.box(g, -hs + e, hs - e, y0 + e + h * r + 0.008, y0 + e + h * (r + 1) - 0.008, 0, 0.016, Mat.Plank, { skip: 1 | 16 | 32, ao: r % 2 ? 0.86 : 1 });
      const k = Math.max(1, Math.round((2 * hs) / 1.5)), w = (2 * hs) / k;
      for (let q = 0; q <= k; q++) { const s = -hs + w * q; f.box(g, Math.max(-hs - o, s - e), Math.min(hs + o, s + e), y0, y1 - e, 0, o, Mat.Batten, { skip: 1 | 4 | 8, aoLow: 0.65 }); }
      f.box(g, -hs - o, hs + o, y1 - e, y1 + o * 0.5, 0, o, Mat.Batten, { skip: 1 | 16 | 32 });
      f.box(g, -hs - o, hs + o, y0, y0 + e, 0, o, Mat.Batten, { skip: 1 | 4 | 16 | 32, aoLow: 0.55 });
      for (let q = 0; q < k; q++) {
        // the brace leans the other way in the next bay
        const s0 = -hs + w * q + e, s1 = s0 + w - 2 * e, up = (q + (n[0] + n[2] > 0 ? 0 : 1)) % 2 === 0, ya = y0 + e, yb = y1 - e, t = 0.13, a = up ? s0 : s1, c = up ? s1 : s0, sg = up ? 1 : -1;
        const P: [number, number][] = [[a, ya], [a + sg * t, ya], [c, yb - t], [c, yb], [c - sg * t, yb], [a, ya + t]], F3 = P.map(([s, y]) => f.p(s, y, 0.034));
        const uv = P.map(([s, y]): [number, number] => [(s + y) * 0.5, (s - y) * 0.5]);
        const nn = f.dir(0, 0, 1);
        if (up) { g.quad(F3[0], F3[1], F3[2], F3[3], nn, Mat.Batten, [uv[0], uv[1], uv[2], uv[3]]); g.quad(F3[0], F3[3], F3[4], F3[5], nn, Mat.Batten, [uv[0], uv[3], uv[4], uv[5]]); }
        else { g.quad(F3[1], F3[0], F3[3], F3[2], nn, Mat.Batten, [uv[1], uv[0], uv[3], uv[2]]); g.quad(F3[3], F3[0], F3[5], F3[4], nn, Mat.Batten, [uv[3], uv[0], uv[5], uv[4]]); }
      }
      for (const sg of [-1, 1]) for (const [u, v] of [[y0 + 0.03, y0 + 0.2], [y1 - 0.2, y1 - 0.01]] as const) { const p = sg * hs; f.box(g, Math.min(p, p - sg * 0.16) - (sg < 0 ? o + 0.008 : 0), Math.max(p, p - sg * 0.16) + (sg > 0 ? o + 0.008 : 0), u, v, 0, o + 0.008, Mat.Metal, { skip: 1 }); }
    }
    // the lid: boards with a gap between, over a dark inside
    const f = new Frame([b.cx, 0, b.cz], [1, 0, 0], [0, 0, 1]), m = Math.max(3, Math.round(b.sx / 0.3)), w = b.sx / m;
    for (let q = 0; q < m; q++) f.box(g, -hx + w * q + 0.008, -hx + w * (q + 1) - 0.008, y1, y1 + 0.02, -hz, hz, Mat.Plank, { skip: 4, ao: q % 2 ? 0.88 : 1 });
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
