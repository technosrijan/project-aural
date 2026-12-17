import { Mat, type Box } from '../sim/map';
import { inRects, type Rect } from '../sim/mapTypes';
import { Frame, type V3 } from './geo';
import { L } from './tex';
import type { Planter } from './props';

/**
 * Alpha-cut foliage: trees outside the arena walls whose crowns show over them,
 * vines hanging down wall faces, grass tufts along wall bases, and bushes in the
 * window planters. All visual only; tufts sit within 0.2 m of a wall.
 * Per vertex: texture layer, ambient occlusion and how much the wind moves it.
 */
export class FoliageGeo {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  /** layer, tint index, ao, sway */
  readonly info: number[] = [];
  readonly idx: number[] = [];
  get triangles(): number { return this.idx.length / 3; }

  /** a card; normals per corner so crowns shade like a soft ball */
  card(a: V3, b: V3, c: V3, d: V3, n: V3[], layer: number, tint: number, ao: number[], sway: number[], uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]): void {
    const base = this.pos.length / 3;
    const p = [a, b, c, d];
    for (let i = 0; i < 4; i++) {
      this.pos.push(...p[i]); this.nor.push(...n[i]); this.uv.push(...uv[i]);
      this.info.push(layer, tint, ao[i], sway[i]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

export const enum FTint { Leaf = 0, LeafDark = 1, Vine = 2, Grass = 3, Bark = 4, Bloom = 5 }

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

const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** a ball of leaf cards around c, radius r; normals point out from the crown centre */
function crown(g: FoliageGeo, c: V3, r: number, centre: V3, R: () => number, tint: number, sway: number): void {
  const n = 5;
  for (let k = 0; k < n; k++) {
    // random orientation: a card facing direction d
    const th = R() * Math.PI * 2, ph = (R() - 0.5) * 1.4;
    const d: V3 = [Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.sin(th) * Math.cos(ph)];
    const up: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const t = norm([up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]]);
    const b: V3 = [d[1] * t[2] - d[2] * t[1], d[2] * t[0] - d[0] * t[2], d[0] * t[1] - d[1] * t[0]];
    const s = r * (0.9 + R() * 0.4);
    const o: V3 = [c[0] + d[0] * r * 0.25, c[1] + d[1] * r * 0.25, c[2] + d[2] * r * 0.25];
    const P = (u: number, v: number): V3 => [o[0] + t[0] * u * s + b[0] * v * s, o[1] + t[1] * u * s + b[1] * v * s, o[2] + t[2] * u * s + b[2] * v * s];
    const pts = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)];
    const ns = pts.map((p) => norm([p[0] - centre[0], (p[1] - centre[1]) * 1.3, p[2] - centre[2]]));
    // inner, lower corners darker
    const ao = pts.map((p) => Math.max(0.35, Math.min(1, 0.55 + (p[1] - centre[1]) / (r * 3) + 0.15 * Math.hypot(p[0] - centre[0], p[2] - centre[2]) / r)));
    g.card(pts[0], pts[1], pts[2], pts[3], ns, L.Leaves, tint, ao, [sway, sway, sway, sway]);
  }
}

function tree(g: FoliageGeo, x: number, z: number, h: number, R: () => number, bark: number[]): void {
  // trunk: a tapered hexagonal post (goes to the opaque scenery mesh)
  const r0 = 0.22 + R() * 0.08, r1 = r0 * 0.55, top = h * 0.62;
  bark.push(x, z, r0, r1, top);
  const cr = 1.6 + h * 0.18;
  const centre: V3 = [x, h - cr * 0.8, z];
  const n = 7 + Math.floor(R() * 4);
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2, rr = Math.sqrt(R()) * cr * 0.85, yy = (R() - 0.35) * cr * 0.9;
    const c: V3 = [x + Math.cos(a) * rr, centre[1] + yy, z + Math.sin(a) * rr * 0.9];
    crown(g, c, cr * (0.55 + R() * 0.25), centre, R, R() < 0.3 ? FTint.LeafDark : FTint.Leaf, 1);
  }
}

export interface Foliage { geo: FoliageGeo; trunks: number[] }

export function buildFoliage(boxes: readonly Box[], planters: readonly Planter[], closed: readonly Rect[] = []): Foliage {
  const g = new FoliageGeo();
  const R = rng(4242);
  const trunks: number[] = [];

  // trees just outside the outer walls, crowns showing over them
  const ring = (fixed: number, from: number, to: number, alongX: boolean, out: number) => {
    let p = from + 4 + R() * 6;
    while (p < to - 3) {
      const off = 2.2 + R() * 1.6, h = 8.5 + R() * 4;
      const x = alongX ? p : fixed + out * off, z = alongX ? fixed + out * off : p;
      tree(g, x, z, h, R, trunks);
      p += 8 + R() * 9;
    }
  };
  ring(-73, -41, 41, true, -1);
  ring(81.5, -41, 41, true, 1);
  ring(-41.5, -72, 81, false, -1);
  ring(41.5, -72, 81, false, 1);

  const walls = boxes.filter((b) => b.mat === Mat.Wall && b.collide && b.sy >= 5 && b.rx === 0);
  const inArena = (x: number, z: number) => x > -41 && x < 41 && z > -72.5 && z < 81;
  for (const b of walls) {
    const alongX = b.sx >= b.sz, len = alongX ? b.sx : b.sz, half = (alongX ? b.sz : b.sx) / 2, top = b.cy + b.sy / 2;
    for (const sg of [1, -1]) {
      const n: V3 = alongX ? [0, 0, sg] : [sg, 0, 0];
      const ox = b.cx + n[0] * half, oz = b.cz + n[2] * half;
      if (!inArena(ox + n[0] * 1.5, oz + n[2] * 1.5) || inRects(closed, ox + n[0] * 1.5, oz + n[2] * 1.5)) continue;
      const f = new Frame([ox, 0, oz], [n[2], 0, -n[0]], n);
      // vines hanging from the roof cap, by the pilasters
      const np = len >= 9 ? Math.floor(len / 6) : 0, step = len / (np + 1);
      for (let i = 1; i <= np; i++) {
        if (R() > 0.45) continue;
        const o = -len / 2 + step * i + (R() < 0.5 ? -0.75 : 0.75);
        const wx = alongX ? b.cx + o : ox, wz = alongX ? oz : b.cz + o;
        const s = (wx - ox) * f.t[0] + (wz - oz) * f.t[2];
        const w = 0.8 + R() * 0.7, hang = 1.6 + R() * 2.2, y1 = top - 0.05, y0 = y1 - hang;
        const nn = f.dir(0, 0.25, 1);
        const sw = 0.25;
        g.card(f.p(s - w / 2, y0, 0.04), f.p(s + w / 2, y0, 0.04), f.p(s + w / 2, y1, 0.06), f.p(s - w / 2, y1, 0.06),
          [nn, nn, nn, nn], L.Vine, FTint.Vine, [0.8, 0.8, 1, 1], [sw, sw, 0, 0], [[0, 1 - hang / 2.5], [w / 1.2, 1 - hang / 2.5], [w / 1.2, 1], [0, 1]]);
      }
      // grass tufts along the base of the wall
      for (let s = -len / 2 + 0.6; s < len / 2 - 0.6; s += 0.7 + R() * 1.3) {
        if (R() > 0.4) continue;
        const wx = alongX ? b.cx + s : ox, wz = alongX ? oz : b.cz + s;
        const ls = (wx - ox) * f.t[0] + (wz - oz) * f.t[2];
        const h = 0.28 + R() * 0.2, w = 0.45 + R() * 0.3, d = 0.12 + R() * 0.06;
        for (const a of [0.6, -0.6]) {
          const ca = Math.cos(a) * w / 2, sa = Math.sin(a) * w / 2;
          const up: V3 = [0, 1, 0];
          g.card(f.p(ls - ca, 0, d - sa), f.p(ls + ca, 0, d + sa), f.p(ls + ca, h, d + sa), f.p(ls - ca, h, d - sa),
            [up, up, up, up], L.Tuft, FTint.Grass, [0.6, 0.6, 1, 1], [0, 0, 0.35, 0.35]);
        }
      }
    }
  }

  // bushes in the window planters, with a few flowers
  for (const p of planters) {
    const { f } = p;
    for (let s = p.s0 + 0.2; s < p.s1; s += 0.45) {
      const c = f.p(s, p.y + 0.18, 0.16);
      crown(g, c, 0.32, f.p(s, p.y, 0.1), R, R() < 0.35 ? FTint.Bloom : FTint.Leaf, 0.25);
    }
  }
  return { geo: g, trunks };
}
