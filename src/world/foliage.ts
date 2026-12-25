import type { V3 } from './geo';
import { L } from './tex';
import type { Planter } from './props';

/**
 * Alpha-cut foliage: trees outside the arena walls whose crowns show over them,
 * grass tufts along wall bases, and bushes in pots, hedges and the window planters. All visual only; tufts sit within 0.2 m of a wall.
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

export const enum FTint { Leaf = 0, LeafDark = 1, Vine = 2, Grass = 3, Bark = 4, Bloom = 5, Palm = 6, Cypress = 7, Olive = 8, Blossom = 9, BlossomLit = 10, BlossomDeep = 11 }

export function rng(seed: number): () => number {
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
export function crown(g: FoliageGeo, c: V3, r: number, centre: V3, R: () => number, tint: number, sway: number): void {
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

function tree(g: FoliageGeo, x: number, z: number, h: number, R: () => number, bark: number[], tint = FTint.Leaf): void {
  // trunk: a tapered hexagonal post (goes to the opaque scenery mesh)
  const r0 = 0.22 + R() * 0.08, r1 = r0 * 0.55, top = h * 0.62;
  bark.push(x, z, r0, r1, top);
  const cr = 1.6 + h * 0.18;
  const centre: V3 = [x, h - cr * 0.8, z];
  const n = 7 + Math.floor(R() * 4);
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2, rr = Math.sqrt(R()) * cr * 0.85, yy = (R() - 0.35) * cr * 0.9;
    const c: V3 = [x + Math.cos(a) * rr, centre[1] + yy, z + Math.sin(a) * rr * 0.9];
    crown(g, c, cr * (0.55 + R() * 0.25), centre, R, R() < 0.3 ? FTint.LeafDark : tint, 1);
  }
}

/** a cherry tree in flower: a low spreading crown of pale pink blossom, darker pink inside */
function cherry(g: FoliageGeo, x: number, z: number, h: number, R: () => number, bark: number[]): void {
  bark.push(x, z, 0.24, 0.13, h * 0.55);
  const cr = 2.0 + h * 0.2;
  const centre: V3 = [x, h - cr * 0.7, z];
  const n = 8 + Math.floor(R() * 4);
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2, rr = Math.sqrt(R()) * cr, yy = (R() - 0.4) * cr * 0.7;
    const c: V3 = [x + Math.cos(a) * rr, centre[1] + yy, z + Math.sin(a) * rr];
    crown(g, c, cr * (0.5 + R() * 0.25), centre, R, R() < 0.25 ? FTint.BlossomDeep : FTint.Blossom, 1);
  }
}

/**
 * The great cherry tree of a court: a wide, layered crown of blossom over its mound, the
 * lower clouds drooping out past the mound's edge and lit from below by the festival.
 * Crowns only (the trunk and limbs are dressed with the landmark); all well above head height.
 */
export function greatCherry(g: FoliageGeo, x: number, z: number, base: number, R = rng(777)): void {
  const centre: V3 = [x, base + 7.2, z];
  // limbs end in these clouds: three layers, widest at the bottom
  const layers: [number, number, number, number][] = [[base + 4.8, 6.4, 34, 1.05], [base + 5.6, 5.6, 26, 1.1], [base + 6.8, 5.0, 28, 1.1], [base + 8.0, 3.8, 20, 1.05], [base + 9.2, 2.4, 12, 1.0], [base + 10.2, 0.9, 5, 1.0]];
  for (const [y, rad, n, r] of layers) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + R() * 0.5, rr = rad * (0.75 + R() * 0.3);
      const c: V3 = [x + Math.cos(a) * rr, y + (R() - 0.5) * 0.8 - (rr > 5 ? 0.5 : 0), z + Math.sin(a) * rr];
      crown(g, c, r * (0.9 + R() * 0.3), centre, R, y < base + 6 ? FTint.BlossomLit : R() < 0.3 ? FTint.BlossomDeep : FTint.Blossom, 0.8);
    }
  }
  // a fill of smaller clouds inside, so the crown never shows daylight through its middle
  for (let i = 0; i < 30; i++) {
    const a = R() * Math.PI * 2, rr = Math.sqrt(R()) * 4.5;
    crown(g, [x + Math.cos(a) * rr, base + 6 + R() * 3, z + Math.sin(a) * rr], 1.0, centre, R, FTint.BlossomDeep, 0.6);
  }
}

/** a cypress: a tall dark flame of small leaf balls on a short trunk */
function cypress(g: FoliageGeo, x: number, z: number, h: number, R: () => number, bark: number[]): void {
  bark.push(x, z, 0.18, 0.12, h * 0.3);
  const centre: V3 = [x, h * 0.55, z];
  for (let y = h * 0.18; y < h; y += 0.75) {
    const k = (y - h * 0.18) / (h * 0.82);
    const r = 1.25 * Math.sin(Math.min(1, k * 1.6 + 0.15) * Math.PI * 0.5) * (1 - k * 0.75) + 0.25;
    crown(g, [x + (R() - 0.5) * 0.2, y, z + (R() - 0.5) * 0.2], r, centre, R, FTint.Cypress, 0.5);
  }
}

/** a date palm: a slim trunk and drooping fronds radiating from the top */
function palm(g: FoliageGeo, x: number, z: number, h: number, R: () => number, bark: number[]): void {
  bark.push(x, z, 0.24, 0.16, h);
  const n = 9 + Math.floor(R() * 3), top: V3 = [x, h, z];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + R() * 0.4, up = (R() - 0.3) * 0.6;
    const ca = Math.cos(a), sa = Math.sin(a), px = -sa, pz = ca;
    const L1 = 1.4 + R() * 0.4, L2 = 1.6 + R() * 0.5, w = 0.55;
    // inner half rises a little, outer half droops
    const m: V3 = [x + ca * L1, h + 0.35 + up, z + sa * L1];
    const e: V3 = [x + ca * (L1 + L2), h - 0.9 + up, z + sa * (L1 + L2)];
    const nIn: V3 = norm([-ca * 0.3, 1, -sa * 0.3]), nOut: V3 = norm([ca * 0.5, 1, sa * 0.5]);
    g.card([top[0] - px * w * 0.4, top[1], top[2] - pz * w * 0.4], [top[0] + px * w * 0.4, top[1], top[2] + pz * w * 0.4],
      [m[0] + px * w, m[1], m[2] + pz * w], [m[0] - px * w, m[1], m[2] - pz * w], [nIn, nIn, nIn, nIn], L.Leaves, FTint.Palm,
      [0.6, 0.6, 1, 1], [0.2, 0.2, 0.6, 0.6]);
    g.card([m[0] - px * w, m[1], m[2] - pz * w], [m[0] + px * w, m[1], m[2] + pz * w],
      [e[0] + px * w * 0.35, e[1], e[2] + pz * w * 0.35], [e[0] - px * w * 0.35, e[1], e[2] - pz * w * 0.35], [nOut, nOut, nOut, nOut], L.Leaves, FTint.Palm,
      [1, 1, 0.85, 0.85], [0.6, 0.6, 1, 1]);
  }
  // a dark cluster where the fronds meet
  crown(g, [x, h + 0.1, z], 0.55, [x, h - 0.4, z], R, FTint.LeafDark, 0.2);
}

export interface Foliage { geo: FoliageGeo; trunks: number[] }

export type TreeStyle = 'olive' | 'palm' | 'sakura';

/** bushes and flowers in the window planters */
export function fillPlanters(g: FoliageGeo, planters: readonly Planter[], R: () => number, bloom = 0.35): void {
  for (const p of planters) {
    const { f } = p;
    if (p.pot) { for (let k = 0; k < 2; k++) crown(g, f.p(p.s0, p.y + p.pot * (0.35 + k * 0.45), p.pot * 0.75), p.pot * 0.95, f.p(p.s0, p.y, p.pot * 0.7), R, k && R() < bloom * 1.6 ? FTint.Bloom : FTint.Leaf, 0.12); continue; }
    if (p.hedge) {
      // new shoots along a hedge's shoulder: flat cards leaning out of it, so its edge isn't a ruler's
      for (let s = p.s0; s < p.s1 - 0.2; s += 0.3) { const w = 0.46, h = 0.24, y = p.y + 0.06 + R() * 0.05, nn = f.dir(0, 0.8, 0.6), flip = R() < 0.5; g.card(f.p(s, y, -0.02), f.p(s + w, y, -0.02), f.p(s + w, y + h, -0.12), f.p(s, y + h, -0.12), [nn, nn, nn, nn], L.Leaves, FTint.LeafDark, [0.55, 0.55, 1, 1], [0, 0, 0.12, 0.12], flip ? [[1, 0.2], [0, 0.2], [0, 0.9], [1, 0.9]] : [[0, 0.2], [1, 0.2], [1, 0.9], [0, 0.9]]); }
      continue;
    }
    for (let s = p.s0 + 0.2; s < p.s1; s += 0.45) {
      const c = f.p(s, p.y + 0.18, 0.16);
      crown(g, c, 0.32, f.p(s, p.y, 0.1), R, R() < bloom ? FTint.Bloom : FTint.Leaf, 0.25);
    }
  }
}

/** trees just outside the outer walls, crowns showing over the town; the town's own greenery comes from the kit */
export function buildFoliage(style: TreeStyle, g = new FoliageGeo(), openNorth = false): Foliage {
  const R = rng(4242);
  const trunks: number[] = [];
  const ring = (fixed: number, from: number, to: number, alongX: boolean, out: number) => {
    let p = from + 4 + R() * 6;
    while (p < to - 3) {
      const off = 2.2 + R() * 1.6;
      const x = alongX ? p : fixed + out * off, z = alongX ? fixed + out * off : p;
      if (style === 'palm') palm(g, x, z, 9 + R() * 4.5, R, trunks);
      else if (style === 'sakura') {
        if (R() < 0.3) cypress(g, x, z, 10 + R() * 4, R, trunks);
        else cherry(g, x, z, 7.5 + R() * 3, R, trunks);
      }
      else if (R() < 0.5) cypress(g, x, z, 10 + R() * 4, R, trunks);
      else tree(g, x, z, 8.5 + R() * 3.5, R, trunks, FTint.Olive);
      p += style === 'palm' ? 6 + R() * 7 : 7 + R() * 8;
    }
  };
  if (openNorth) { ring(-73.5, -41, -19, true, -1); ring(-73.5, 19, 41, true, -1); } else ring(-73, -41, 41, true, -1);
  ring(81.5, -41, 41, true, 1);
  ring(-41.5, -72, 81, false, -1);
  ring(41.5, -72, 81, false, 1);
  return { geo: g, trunks };
}
