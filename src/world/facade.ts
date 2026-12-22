import { Mat, type Box } from '../sim/mapTypes';
import { Frame, Geo, type V3 } from './geo';
import type { Planter } from './props';
import { boardAspect, type SignPlate, type SignLook } from './signs';

/**
 * The parts a house front is made of. Windows, doors and shops are real openings: a hole is cut in the
 * drawn wall (render/worldBake.ts) and the glass or door stands back in it, with the wall's own thickness
 * round it. Nothing below 2.3 m stands more than 0.1 m proud, so players and bullets meet the same flat
 * wall as before.
 */

/** A hole in a wall's drawn face: which face, where on it, how deep, and what stands at the back of it. */
export interface Opening { box: Box; nx: number; nz: number; a0: number; a1: number; y0: number; y1: number; depth: number; mat: number }

/** how a wall's thickness is lit: its hidden inner side takes the light at the face (scripts/bakeLight.ts) */
export type Rnd = () => number;

export interface WinOpts {
  /** glass panes across and up */
  cols?: number; rows?: number;
  /** a round head this high above the straight sides (0: square) */
  arch?: number;
  depth?: number;
  frame?: number;
  /** what trims it: a flat surround, and what sits over and under it */
  trim?: number; trimW?: number;
  head?: 'none' | 'hood' | 'pediment' | 'key' | 'lintel';
  sill?: number;
  shutters?: 'none' | 'open' | 'ajar' | 'one';
  flowers?: boolean;
  /** thin upright bars or a lattice in front of the glass */
  grille?: 'none' | 'bars' | 'lattice' | 'slats';
}

export class Face {
  constructor(readonly g: Geo, readonly f: Frame, readonly box: Box, readonly wall: number,
    readonly openings: Opening[], readonly plates: SignPlate[], readonly planters: Planter[], readonly R: Rnd) {}

  /** the parts of this front already taken (s0, s1, y0, y1), so lamps, pipes and vines keep clear of them */
  readonly busy: [number, number, number, number][] = [];
  take(s0: number, s1: number, y0: number, y1: number): void { this.busy.push([s0, s1, y0, y1]); }
  free(s0: number, s1: number, y0: number, y1: number): boolean { return !this.busy.some((r) => s1 > r[0] && s0 < r[1] && y1 > r[2] && y0 < r[3]); }

  // ---------------------------------------------------------------- the basics

  /** where this front turns a street corner: courses that run to it carry on by their own depth, so they meet the ones round the corner */
  cornerA = NaN; cornerB = NaN;
  b(s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, mat: number, skip = 1, fit = false, aoLow?: number): void {
    if (d0 === 0 && s0 === this.cornerA && skip & 16) s0 -= d1;
    if (d0 === 0 && s1 === this.cornerB && skip & 32) s1 += d1;
    this.f.box(this.g, s0, s1, y0, y1, d0, d1, mat, { skip, fit, aoLow });
  }
  /** a flat piece facing the street */
  flat(s0: number, s1: number, y0: number, y1: number, d: number, mat: number, ao: number | number[] = 1, fit = false): void {
    const { f, g } = this, k = 0.5;
    g.quad(f.p(s0, y0, d), f.p(s1, y0, d), f.p(s1, y1, d), f.p(s0, y1, d), f.dir(0, 0, 1), mat,
      fit ? [[1, 0], [0, 0], [0, 1], [1, 1]] : [[s0 * k, y0 * k], [s1 * k, y0 * k], [s1 * k, y1 * k], [s0 * k, y1 * k]], ao);
  }
  /** the wall's own paint pattern at a point of its face, so patches of wall join up with the rest */
  private wuv(s: number, y: number): [number, number] {
    const p = this.f.p(s, y, 0), n = this.f.n;
    return Math.abs(n[0]) > 0.5 ? [p[2] * 0.5 * -Math.sign(n[0]), y * 0.5] : [p[0] * 0.5 * Math.sign(n[2]), y * 0.5];
  }

  /** cut a hole and line its sides with the wall's thickness; inner: what stands at the back (for bullet marks) */
  hole(s0: number, s1: number, y0: number, y1: number, depth: number, inner: number, jamb = this.wall, sill = jamb): void {
    const { f, g } = this, p0 = f.p(s0, 0, 0), p1 = f.p(s1, 0, 0), ax = Math.abs(f.n[0]) > 0.5 ? 2 : 0;
    this.take(s0 - 0.2, s1 + 0.2, y0 - 0.15, y1 + 0.3);
    this.openings.push({ box: this.box, nx: f.n[0], nz: f.n[2], a0: Math.min(p0[ax], p1[ax]), a1: Math.max(p0[ax], p1[ax]), y0, y1, depth, mat: inner });
    const D = -depth, u = (a: number, b: number): [number, number] => [a * 0.5, b * 0.5];
    g.quad(f.p(s0, y0, D), f.p(s0, y0, 0), f.p(s0, y1, 0), f.p(s0, y1, D), f.dir(1, 0, 0), jamb, [u(0, y0), u(depth, y0), u(depth, y1), u(0, y1)], [0.6, 0.95, 0.95, 0.6]);
    g.quad(f.p(s1, y0, D), f.p(s1, y0, 0), f.p(s1, y1, 0), f.p(s1, y1, D), f.dir(-1, 0, 0), jamb, [u(0, y0), u(depth, y0), u(depth, y1), u(0, y1)], [0.6, 0.95, 0.95, 0.6]);
    g.quad(f.p(s0, y1, D), f.p(s1, y1, D), f.p(s1, y1, 0), f.p(s0, y1, 0), [0, -1, 0], jamb, [u(s0, 0), u(s1, 0), u(s1, depth), u(s0, depth)], [0.5, 0.5, 0.8, 0.8]);
    g.quad(f.p(s0, y0, D), f.p(s1, y0, D), f.p(s1, y0, 0), f.p(s0, y0, 0), [0, 1, 0], sill, [u(s0, 0), u(s1, 0), u(s1, depth), u(s0, depth)], [0.6, 0.6, 1, 1]);
  }

  /** turns the top of a hole into a round (or flat-curved) head: wall in the corners, a curved underside */
  archTop(s0: number, s1: number, spring: number, rise: number, depth: number, mat = this.wall, soffit = mat, ring = 0, ringMat: number = Mat.Stone, ringD = 0.06): void {
    const { f, g } = this, n = rise > 0.7 ? 12 : 8, c = (s0 + s1) / 2, r = (s1 - s0) / 2, top = spring + rise;
    const at = (k: number): [number, number] => { const a = Math.PI * (1 - k / n); return [c + Math.cos(a) * r, spring + Math.sin(a) * rise]; };
    for (let k = 0; k < n; k++) {
      const [xa, ya] = at(k), [xb, yb] = at(k + 1), nx = -(yb - ya) * -1, ny = -(xb - xa), l = Math.hypot(nx, ny) || 1;
      if (top - Math.min(ya, yb) > 0.004) g.quad(f.p(xa, ya, 0), f.p(xb, yb, 0), f.p(xb, top, 0), f.p(xa, top, 0), f.dir(0, 0, 1), mat, [this.wuv(xa, ya), this.wuv(xb, yb), this.wuv(xb, top), this.wuv(xa, top)]);
      g.quad(f.p(xa, ya, -depth), f.p(xb, yb, -depth), f.p(xb, yb, 0), f.p(xa, ya, 0), f.dir(nx / l, ny / l, 0), soffit, [[k * 0.1, 0], [k * 0.1 + 0.1, 0], [k * 0.1 + 0.1, depth * 0.5], [k * 0.1, depth * 0.5]], [0.55, 0.55, 0.85, 0.85]);
      if (ring > 0) {
        // wedge stones round the arch, every other one a touch prouder
        const q = (x: number, y: number, m: number): [number, number] => [c + (x - c) * (1 + m / r), spring + (y - spring) * (1 + m / Math.max(0.2, rise))];
        const [oa, pa] = q(xa, ya, ring), [ob, pb] = q(xb, yb, ring), d = ringD + (k % 2 ? 0.012 : 0);
        g.quad(f.p(xa, ya, d), f.p(xb, yb, d), f.p(ob, pb, d), f.p(oa, pa, d), f.dir(0, 0, 1), ringMat, [[0, k * 0.13], [0, k * 0.13 + 0.13], [ring * 0.5, k * 0.13 + 0.13], [ring * 0.5, k * 0.13]]);
        g.quad(f.p(xa, ya, 0), f.p(xb, yb, 0), f.p(xb, yb, d), f.p(xa, ya, d), f.dir(nx / l, ny / l, 0), ringMat, [[0, 0], [0.13, 0], [0.13, 0.03], [0, 0.03]], 0.8);
        g.quad(f.p(oa, pa, 0), f.p(ob, pb, 0), f.p(ob, pb, d), f.p(oa, pa, d), f.dir(-nx / l, -ny / l, 0), ringMat, [[0, 0], [0.13, 0], [0.13, 0.03], [0, 0.03]]);
      }
    }
  }

  /** a rectangular frame of bars: outside s0..s1, y0..y1, bars w wide, standing from d0 to d1 */
  rim(s0: number, s1: number, y0: number, y1: number, w: number, d0: number, d1: number, mat: number, foot = true): void {
    this.b(s0, s0 + w, y0, y1, d0, d1, mat, 1 | 4 | 8 | 16);
    this.b(s1 - w, s1, y0, y1, d0, d1, mat, 1 | 4 | 8 | 32);
    this.b(s0 + w, s1 - w, y1 - w, y1, d0, d1, mat, 1 | 8 | 16 | 32);
    if (foot) this.b(s0 + w, s1 - w, y0, y0 + w, d0, d1, mat, 1 | 4 | 16 | 32);
  }

  // ---------------------------------------------------------------- windows

  win(s: number, y0: number, w: number, h: number, o: WinOpts = {}): void {
    const D = o.depth ?? 0.16, arch = o.arch ?? 0, s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h, fr = o.frame ?? Mat.Frame, low = y0 < 2.3;
    const trim = o.trim ?? -1, tw = o.trimW ?? 0.13, cols = o.cols ?? 2, rows = o.rows ?? 2;
    this.hole(s0, s1, y0, y1, D, Mat.Window, trim >= 0 && trim !== Mat.Metal ? trim : this.wall, o.sill ?? (trim >= 0 ? trim : Mat.Stone));
    if (arch) this.archTop(s0, s1, y1 - arch, arch, D, this.wall, trim >= 0 ? trim : this.wall, trim >= 0 ? tw : 0, trim);
    this.flat(s0, s1, y0, y1, -D + 0.012, Mat.Window, 0.8, true);
    const d0 = -D + 0.012, d1 = -D + 0.06;
    this.rim(s0, s1, y0, y1, 0.055, d0, d1, fr);
    for (let k = 1; k < cols; k++) { const x = s0 + (w * k) / cols; this.b(x - 0.022, x + 0.022, y0 + 0.05, y1 - 0.05, d0, d1 - 0.012, fr, 1 | 4 | 8); }
    for (let k = 1; k < rows; k++) { const y = y0 + (h - arch * 0.4) * (rows === 2 ? 0.66 : k / rows); this.b(s0 + 0.05, s1 - 0.05, y - 0.02, y + 0.02, d0, d1 - 0.014, fr, 1 | 16 | 32); }
    if (o.grille && o.grille !== 'none') this.grille(s0, s1, y0, y1 - arch * 0.3, o.grille, -0.07);
    if (trim >= 0) {
      const top = arch ? y1 - arch : y1;
      this.b(s0 - tw, s0, y0, top, 0, 0.055, trim, 1 | 4 | (arch ? 0 : 8)); this.b(s1, s1 + tw, y0, top, 0, 0.055, trim, 1 | 4 | (arch ? 0 : 8));
      if (!arch) this.b(s0 - tw, s1 + tw, y1, y1 + tw, 0, 0.055, trim);
    }
    // the sill: a slab on the wall's edge, throwing a shadow line
    const sm = o.sill ?? Mat.Stone, so = low ? 0.08 : 0.15;
    this.b(s0 - tw - 0.05, s1 + tw + 0.05, y0 - 0.09, y0, 0, so, sm, 1, false, 0.7);
    if (!low) for (const x of [s0 + 0.08, s1 - 0.08]) this.b(x - 0.05, x + 0.05, y0 - 0.24, y0 - 0.09, 0, so * 0.6, sm);
    const hy = y1 + (trim >= 0 ? tw : 0.03);
    if (o.head === 'hood' || o.head === 'pediment') {
      const hd = low ? 0.09 : 0.2, e = tw + 0.12;
      this.b(s0 - e, s1 + e, hy, hy + 0.08, 0, hd * 0.6, sm); this.b(s0 - e - 0.05, s1 + e + 0.05, hy + 0.08, hy + 0.15, 0, hd, sm);
      if (o.head === 'pediment') {
        // a low triangle over it, with a sunk middle
        const { f, g } = this, a = s0 - e, b = s1 + e, yb = hy + 0.15, yt = yb + 0.1 + (b - a) * 0.17, d = hd * 0.6;
        g.tri(f.p(a, yb, d * 0.5), f.p(b, yb, d * 0.5), f.p(s, yt, d * 0.5), f.dir(0, 0, 1), sm, [[a * 0.5, 0], [b * 0.5, 0], [s * 0.5, 0.2]], 0.8);
        for (const [x0, sg] of [[a, 1], [b, -1]] as const) {
          const nx = -(yt - yb) * sg, ny = Math.abs(s - x0), l = Math.hypot(nx, ny), t = 0.08;
          g.quad(f.p(x0, yb, hd), f.p(s, yt, hd), f.p(s, yt + t, hd), f.p(x0 - sg * 0.06, yb + t * 0.4, hd), f.dir(0, 0, 1), sm, [[0, 0], [0.5, 0], [0.5, 0.05], [0, 0.05]]);
          g.quad(f.p(x0 - sg * 0.06, yb + t * 0.4, 0), f.p(s, yt + t, 0), f.p(s, yt + t, hd), f.p(x0 - sg * 0.06, yb + t * 0.4, hd), f.dir(nx / l, ny / l, 0), sm, [[0, 0], [0.5, 0], [0.5, 0.1], [0, 0.1]]);
          g.quad(f.p(x0, yb, d * 0.5), f.p(s, yt, d * 0.5), f.p(s, yt, hd), f.p(x0, yb, hd), f.dir(-nx / l, -ny / l, 0), sm, [[0, 0], [0.5, 0], [0.5, 0.1], [0, 0.1]], 0.6);
        }
      }
    } else if (o.head === 'key') this.b(s - 0.1, s + 0.1, y1 - 0.02, y1 + tw + 0.1, 0, 0.085, sm);
    else if (o.head === 'lintel') this.b(s0 - 0.24, s1 + 0.24, y1 + 0.0, y1 + 0.2, 0, low ? 0.07 : 0.11, Mat.Plank);
    if (o.shutters && o.shutters !== 'none') this.shutters(s0 - (trim >= 0 ? tw : 0.02), s1 + (trim >= 0 ? tw : 0.02), y0, y1 - arch * 0.55, w / 2, o.shutters, low);
    if (o.flowers && !low) { this.b(s0 - 0.02, s1 + 0.02, y0 - 0.02, y0 + 0.2, 0.02, 0.27, Mat.Plank, 0, false, 0.6); this.planters.push({ f: this.f, s0, s1, y: y0 + 0.2 }); }
  }

  /** shutters either side; up high they stand off the wall at an angle */
  shutters(s0: number, s1: number, y0: number, y1: number, w: number, how: 'open' | 'ajar' | 'one', low: boolean): void {
    for (const sg of [-1, 1]) {
      if (how === 'one' && sg > 0) continue;
      const hinge = sg < 0 ? s0 : s1, ang = low ? 0 : how === 'ajar' ? 0.5 + this.R() * 0.5 : 0.1 + this.R() * 0.16;
      const o = this.f.p(hinge, 0, 0.012), t = this.f.dir(sg * Math.cos(ang), 0, Math.sin(ang)), n = this.f.dir(-sg * Math.sin(ang), 0, Math.cos(ang));
      const q = new Frame(o, t, n);
      q.box(this.g, 0.01, w, y0 + 0.02, y1 - 0.02, 0, 0.035, Mat.Shutter, { skip: low ? 1 : 0, fit: true });
      for (const [a, b] of [[y0 + 0.02, y0 + 0.12], [(y0 + y1) / 2 - 0.05, (y0 + y1) / 2 + 0.05], [y1 - 0.12, y1 - 0.02]]) q.box(this.g, 0.01, w, a, b, 0.035, 0.05, Mat.Shutter, { skip: 1 });
    }
  }

  grille(s0: number, s1: number, y0: number, y1: number, kind: 'bars' | 'lattice' | 'slats', d: number): void {
    const w = s1 - s0, h = y1 - y0;
    if (kind === 'bars') {
      const n = Math.max(3, Math.round(w / 0.16));
      for (let k = 1; k < n; k++) { const x = s0 + (w * k) / n; this.b(x - 0.011, x + 0.011, y0, y1, d, d + 0.022, Mat.Metal, 1 | 4 | 8); }
      for (const t of [0.25, 0.75]) this.b(s0, s1, y0 + h * t - 0.014, y0 + h * t + 0.014, d - 0.004, d + 0.028, Mat.Metal, 1 | 16 | 32);
    } else if (kind === 'slats') {
      const n = Math.max(5, Math.round(w / 0.12));
      for (let k = 1; k < n; k++) { const x = s0 + (w * k) / n; this.b(x - 0.024, x + 0.024, y0, y1, d, d + 0.045, Mat.Plank, 1 | 4 | 8); }
      this.b(s0, s1, y0 + h * 0.64, y0 + h * 0.64 + 0.05, d - 0.01, d + 0.05, Mat.Plank, 1 | 16 | 32);
    } else {
      const n = Math.max(3, Math.round(w / 0.2)), m = Math.max(3, Math.round(h / 0.2));
      for (let k = 1; k < n; k++) { const x = s0 + (w * k) / n; this.b(x - 0.018, x + 0.018, y0, y1, d, d + 0.03, Mat.Plank, 1 | 4 | 8); }
      for (let k = 1; k < m; k++) { const y = y0 + (h * k) / m; this.b(s0, s1, y - 0.018, y + 0.018, d + 0.004, d + 0.034, Mat.Plank, 1 | 16 | 32); }
    }
  }

  // ---------------------------------------------------------------- doors and shops

  /** a door set back in the wall. kind: boarded, panelled (two leaves when wide), or glass; arch: a round head */
  door(s: number, w: number, h: number, o: { kind: 'plank' | 'panel' | 'glass' | 'studs'; arch?: number; trim?: number; trimW?: number; light?: boolean; hood?: boolean; D?: number }): void {
    const D = o.D ?? 0.2, s0 = s - w / 2, s1 = s + w / 2, arch = o.arch ?? 0, trim = o.trim ?? Mat.Stone, tw = o.trimW ?? 0.18;
    const top = h + arch + (o.light && !arch ? 0.42 : 0), leaf = o.kind === 'glass' ? Mat.Window : Mat.Door;
    this.hole(s0, s1, 0.005, top, D, leaf, trim, Mat.Stone);
    if (arch) this.archTop(s0, s1, h, arch, D, this.wall, trim, tw, trim);
    this.b(s0 - tw, s0, 0, arch ? h : top, 0, 0.07, trim, 1 | 4 | 8); this.b(s1, s1 + tw, 0, arch ? h : top, 0, 0.07, trim, 1 | 4 | 8);
    if (!arch) this.b(s0 - tw - 0.06, s1 + tw + 0.06, top, top + 0.2, 0, 0.09, trim);
    // foot blocks
    this.b(s0 - tw - 0.02, s0, 0, 0.3, 0, 0.09, trim, 1 | 4); this.b(s1, s1 + tw + 0.02, 0, 0.3, 0, 0.09, trim, 1 | 4);
    const d0 = -D, leafTop = o.light || arch ? h - 0.06 : h;
    if (o.light || arch) {
      // a pane over the door, behind a fan of bars when it's round
      this.flat(s0, s1, h, top, d0 + 0.012, Mat.Window, 0.7, true);
      this.b(s0, s1, h - 0.07, h + 0.03, d0, d0 + 0.09, trim === Mat.Metal ? Mat.Metal : Mat.Door, 1 | 16 | 32);
      if (arch) for (const a of [0.25, 0.5, 0.75]) { const x = s + Math.cos(Math.PI * a) * w * 0.32; this.b(x - 0.018, x + 0.018, h, top, d0 + 0.012, d0 + 0.04, Mat.Door, 1 | 4 | 8); }
    }
    const two = w > 1.25, n = two ? 2 : 1, lw = w / n;
    this.flat(s0, s1, 0.01, leafTop, d0 + (o.kind === 'glass' ? 0.012 : 0.02), leaf, [0.6, 0.6, 0.85, 0.85], o.kind === 'glass');
    for (let k = 0; k < n; k++) {
      const a = s0 + k * lw, b = a + lw, m = o.kind === 'glass' ? (trim === Mat.Frame ? Mat.Frame : Mat.Metal) : Mat.Door, f1 = d0 + 0.055;
      if (o.kind === 'plank' || o.kind === 'studs') {
        // boards with battens across, iron strap hinges
        for (const y of [0.35, leafTop * 0.52, leafTop - 0.35]) this.b(a + 0.05, b - 0.05, y, y + (o.kind === 'studs' ? 0.1 : 0.14), d0 + 0.02, f1, o.kind === 'studs' ? Mat.Metal : Mat.Door, 1);
        if (o.kind === 'studs') for (const y of [0.4, leafTop * 0.52 + 0.05, leafTop - 0.3]) for (const t of [0.25, 0.5, 0.75]) this.b(a + lw * t - 0.022, a + lw * t + 0.022, y - 0.022, y + 0.022, f1, f1 + 0.02, Mat.Frame, 1);
      } else {
        const st = o.kind === 'glass' ? 0.07 : 0.12;
        this.rim(a + 0.006, b - 0.006, 0.01, leafTop, st, d0 + 0.012, f1, m);
        if (o.kind === 'panel') {
          this.b(a + st, b - st, leafTop * 0.42, leafTop * 0.42 + 0.14, d0 + 0.02, f1, m, 1 | 16 | 32);
          for (const [y0, y1] of [[st + 0.07, leafTop * 0.42 - 0.06], [leafTop * 0.42 + 0.2, leafTop - st - 0.06]]) this.b(a + st + 0.06, b - st - 0.06, y0, y1, d0 + 0.02, d0 + 0.042, m, 1);
        } else this.b(a + st, b - st, 0.01, 0.34, d0 + 0.012, f1 - 0.012, m, 1 | 4 | 16 | 32);
      }
      // the handle, on the closing side
      const hx = two ? (k ? a + 0.07 : b - 0.07) : b - 0.14;
      if (o.kind === 'glass') this.b(hx - 0.014, hx + 0.014, 0.85, 1.45, f1 + 0.02, f1 + 0.05, Mat.Frame, 0);
      else { this.b(hx - 0.035, hx + 0.035, 0.98, 1.16, f1, f1 + 0.012, Mat.Metal, 1); this.b(hx - 0.02, hx + 0.02, 1.05, 1.09, f1 + 0.012, f1 + 0.06, Mat.Frame, 1); }
    }
    if (o.hood && top + 0.25 > 2.35) { const y = top + 0.32; this.b(s0 - tw - 0.2, s1 + tw + 0.2, y, y + 0.09, 0, 0.5, trim, 1); for (const x of [s0 - tw, s1 + tw - 0.12]) { this.b(x, x + 0.12, y - 0.16, y, 0, 0.3, trim); this.b(x, x + 0.12, y - 0.3, y - 0.16, 0, 0.14, trim); } }
  }

  /** a shopfront: big panes over a panelled base, thin columns between, a name board across the top */
  shop(s0: number, s1: number, o: { frame: number; base: number; board: number; name: SignLook | null; panes?: number; awning?: boolean; canopy?: boolean; boardH?: number }): void {
    const D = 0.18, y0 = 0.5, y1 = 2.32, w = s1 - s0, n = o.panes ?? Math.max(2, Math.round(w / 0.95)), bh = o.boardH ?? 0.42;
    this.hole(s0, s1, 0.005, y1, D, Mat.Window, o.frame, o.base);
    this.flat(s0, s1, y0, y1, -D + 0.012, Mat.Window, 0.85, true);
    this.b(s0, s1, 0.005, y0, -D, -0.05, o.base, 1 | 4 | 16 | 32, false, 0.6);
    this.b(s0, s1, y0, y0 + 0.05, -D, -0.02, o.frame, 1 | 16 | 32);
    for (let k = 0; k <= n; k++) {
      const x = s0 + (w * k) / n, e = k === 0 || k === n ? 0.05 : 0.03;
      this.b(x - (k === 0 ? 0 : e), x + (k === n ? 0 : e), y0, y1, -D + 0.012, -D + 0.075, o.frame, 1 | 4 | 8);
      if (k < n) this.b(x + 0.12, x + w / n - 0.12, 0.12, y0 - 0.1, -0.05, -0.03, o.frame, 1);
    }
    this.b(s0, s1, y1 - 0.42, y1 - 0.38, -D + 0.012, -D + 0.06, o.frame, 1 | 16 | 32);
    // pilasters and the name board
    this.b(s0 - 0.16, s0, 0, y1 + bh + 0.06, 0, 0.075, o.frame, 1 | 4); this.b(s1, s1 + 0.16, 0, y1 + bh + 0.06, 0, 0.075, o.frame, 1 | 4);
    this.b(s0, s1, y1, y1 + bh, 0, 0.06, o.board, 1 | 16 | 32);
    this.b(s0 - 0.2, s1 + 0.2, y1 + bh, y1 + bh + 0.09, 0, 0.14, o.frame, 1);
    if (o.name) this.sign((s0 + s1) / 2, y1 + bh / 2 + 0.005, Math.min(w - 0.1, o.name.w ?? 9), bh - 0.08, o.name, 0.075);
    if (o.awning) this.awning(s0 - 0.12, s1 + 0.12, y1 + bh + 0.62, 0.95, 0.5);
    if (o.canopy) { const y = y1 + bh + 0.14; this.b(s0 - 0.2, s1 + 0.2, y, y + 0.1, 0, 1.0, o.frame, 1); this.b(s0 - 0.18, s1 + 0.18, y - 0.015, y, 0.72, 0.8, Mat.Lamp, 1 | 8); }
  }

  /** a stall front: the whole width open to a dark, shelved room, a wooden counter below */
  stall(s0: number, s1: number, o: { wood: number; name: SignLook | null; cloth?: boolean }): void {
    const D = 0.22, y0 = 0.95, y1 = 2.3;
    this.hole(s0, s1, 0.005, y1, D, Mat.Window, o.wood, o.wood);
    this.flat(s0, s1, y0, y1, -D + 0.012, Mat.Window, 0.8, true);
    this.b(s0, s1, 0.005, y0, -D, -0.03, o.wood, 1 | 4 | 16 | 32, false, 0.6); this.b(s0, s1, y0, y0 + 0.07, -D, 0.07, o.wood, 1 | 16 | 32);
    for (let x = s0 + 0.3; x < s1 - 0.2; x += 0.55) this.b(x, x + 0.36, 0.2, y0 - 0.16, -0.03, -0.008, o.wood, 1);
    for (const y of [1.5, 1.9]) this.b(s0 + 0.03, s1 - 0.03, y, y + 0.03, -D + 0.012, -0.1, o.wood, 1 | 16 | 32);
    // jars and folded cloth on the shelves
    for (const y of [y0 + 0.07, 1.53, 1.93]) for (let x = s0 + 0.12; x < s1 - 0.25; x += 0.16 + this.R() * 0.2) { if (this.R() < 0.25) continue; const w = 0.09 + this.R() * 0.08, h = 0.1 + this.R() * 0.16; this.b(x, x + w, y, y + h, -D + 0.03, -D + 0.03 + w * 0.8, [Mat.Awning, Mat.Shutter, Mat.Frame, Mat.Lamp, Mat.Door][Math.floor(this.R() * 4.99)], 1 | 4); }
    this.rim(s0 - 0.14, s1 + 0.14, 0, y1 + 0.14, 0.14, 0, 0.07, o.wood, false);
    if (o.cloth) this.awning(s0 - 0.1, s1 + 0.1, 3.1, 1.0, 0.55);
    if (o.name) this.sign((s0 + s1) / 2, 2.62, Math.min(s1 - s0, 2.4), 0.36, o.name, 0.06);
  }

  /** a steel roller shutter, part way up now and then */
  roller(s0: number, s1: number, h: number): void {
    const D = 0.16;
    this.hole(s0, s1, 0.005, h, D, Mat.Metal, Mat.Metal, Mat.Stone);
    this.flat(s0, s1, 0.01, h, -D + 0.01, Mat.Metal, [0.6, 0.6, 0.85, 0.85]);
    for (let y = 0.12; y < h - 0.1; y += 0.17) this.b(s0, s1, y, y + 0.1, -D + 0.01, -D + 0.045, Mat.Metal, 1 | 16 | 32);
    this.b(s0, s1, 0.01, 0.12, -D + 0.01, -D + 0.07, Mat.Hazard, 1 | 4 | 16 | 32);
    this.rim(s0 - 0.12, s1 + 0.12, 0, h + 0.12, 0.12, 0, 0.06, Mat.Metal, false);
    this.b(s0 - 0.12, s1 + 0.12, h + 0.12, h + 0.44, 0, h > 2.15 ? 0.26 : 0.1, Mat.Metal, 1);
  }

  /** a sunk arch with nothing behind it but wall: rhythm for a long plain front */
  niche(s: number, w: number, h: number, arch: number, inner: number = this.wall, trim = -1): void {
    const s0 = s - w / 2, s1 = s + w / 2, D = 0.13;
    this.hole(s0, s1, 0.58, h + arch, D, inner, this.wall, Mat.Stone);
    this.archTop(s0, s1, h, arch, D, this.wall, this.wall, trim >= 0 ? 0.16 : 0, trim);
    const { g, f } = this;
    g.quad(f.p(s0, 0.58, -D), f.p(s1, 0.58, -D), f.p(s1, h + arch, -D), f.p(s0, h + arch, -D), f.dir(0, 0, 1), inner, [this.wuv(s0, 0.58), this.wuv(s1, 0.58), this.wuv(s1, h + arch), this.wuv(s0, h + arch)], [0.8, 0.8, 0.65, 0.65]);
    if (trim >= 0) { this.b(s0 - 0.16, s0, 0.56, h, 0, 0.06, trim, 1 | 4 | 8); this.b(s1, s1 + 0.16, 0.56, h, 0, 0.06, trim, 1 | 4 | 8); }
  }

  // ---------------------------------------------------------------- what hangs above head height

  awning(s0: number, s1: number, y: number, out: number, drop: number): void {
    this.take(s0, s1, y - drop - 0.3, y + 0.05);
    const { f, g } = this, a1 = y - drop, n = f.dir(0, out, drop), k = Math.max(1, Math.round((s1 - s0) / 0.9)), uv: [number, number][] = [[0, 1], [k, 1], [k, 0], [0, 0]];
    g.quad(f.p(s0, y, 0.02), f.p(s1, y, 0.02), f.p(s1, a1, out), f.p(s0, a1, out), n, Mat.Awning, uv);
    g.quad(f.p(s0, y - 0.02, 0.02), f.p(s1, y - 0.02, 0.02), f.p(s1, a1 - 0.02, out), f.p(s0, a1 - 0.02, out), [-n[0], -n[1], -n[2]], Mat.Awning, uv, 0.5);
    // a scalloped edge
    const m = Math.max(3, Math.round((s1 - s0) / 0.3)), w = (s1 - s0) / m;
    for (let i = 0; i < m; i++) { const a = s0 + i * w; g.quad(f.p(a, a1, out), f.p(a + w, a1, out), f.p(a + w * 0.84, a1 - 0.2, out), f.p(a + w * 0.16, a1 - 0.2, out), f.dir(0, 0, 1), Mat.Awning, [[i / m * k, 0.3], [(i + 1) / m * k, 0.3], [(i + 0.84) / m * k, 0], [(i + 0.16) / m * k, 0]], 0.95); }
    for (const [e, sg] of [[s0, -1], [s1, 1]] as const) g.tri(f.p(e, y, 0.02), f.p(e, a1, out), f.p(e, a1, 0.02), f.dir(sg, 0, 0), Mat.Awning, [[0, 1], [0.3, 0], [0, 0]], 0.8);
    this.b(s0 - 0.02, s1 + 0.02, a1 - 0.03, a1 + 0.01, out - 0.03, out + 0.012, Mat.Metal, 0);
  }

  /** a balcony: a slab on brackets with a rail of iron, wood, stone or glass */
  balcony(s0: number, s1: number, y: number, out: number, rail: 'iron' | 'wood' | 'stone' | 'glass', slab: number = Mat.Stone): void {
    this.take(s0 - 0.1, s1 + 0.1, y - 0.55, y + 1.1);
    this.b(s0, s1, y - 0.14, y, 0, out, slab, 1, false); this.b(s0 - 0.05, s1 + 0.05, y - 0.04, y + 0.03, 0, out + 0.05, slab, 1);
    const nb = Math.max(2, Math.round((s1 - s0) / 1.4) + 1);
    for (let k = 0; k < nb; k++) { const x = s0 + 0.12 + ((s1 - s0 - 0.24) * k) / (nb - 1); this.b(x - 0.07, x + 0.07, y - 0.32, y - 0.14, 0, out * 0.62, slab); this.b(x - 0.07, x + 0.07, y - 0.5, y - 0.32, 0, out * 0.3, slab); }
    const h = 0.92, m = rail === 'iron' || rail === 'glass' ? Mat.Metal : rail === 'wood' ? Mat.Plank : slab, t = rail === 'iron' ? 0.018 : rail === 'glass' ? 0.022 : 0.045;
    const runs: [Frame, number, number][] = [[new Frame(this.f.p(0, 0, out - 0.06), this.f.t, this.f.n), s0 + 0.03, s1 - 0.03]];
    for (const [s, sg] of [[s0 + 0.05, -1], [s1 - 0.05, 1]] as const) runs.push([new Frame(this.f.p(s, 0, 0), this.f.n, [this.f.t[0] * sg, 0, this.f.t[2] * sg]), 0, out - 0.06]);
    for (const [q, a, b] of runs) {
      q.box(this.g, a, b, y + h - (rail === 'stone' ? 0.12 : 0.05), y + h, -0.03 - t, 0.03 + t, m, {});
      if (rail === 'glass') { q.box(this.g, a, b, y + 0.08, y + h - 0.05, -0.008, 0.008, Mat.Window, { skip: 4 | 8, fit: true }); continue; }
      q.box(this.g, a, b, y + 0.07, y + 0.07 + t * 2, -t, t, m, { skip: 0 });
      const step = rail === 'iron' ? 0.13 : rail === 'wood' ? 0.17 : 0.24, n = Math.max(1, Math.round((b - a) / step));
      for (let k = 0; k <= n; k++) { const x = a + ((b - a) * k) / n, e = k === 0 || k === n ? t * 1.6 : t; q.box(this.g, x - e, x + e, y, y + h - 0.05, -e, e, m, { skip: 4 | 8 }); }
      // a band of worked iron, or a cross rail
      if (rail !== 'stone') q.box(this.g, a, b, y + h * 0.7, y + h * 0.7 + t * 1.6, -t * 0.8, t * 0.8, m, { skip: 0 });
    }
  }

  /** a bay that stands out from the wall: glazed on three sides, on brackets, with its own little roof */
  bay(s0: number, s1: number, y0: number, y1: number, out: number, o: { frame: number; base: number; roof: number; cols?: number; rows?: number; lattice?: boolean; baseH?: number }): void {
    this.take(s0 - 0.12, s1 + 0.12, y0 - 0.5, y1 + 0.6);
    const bh = o.baseH ?? 0.45, g0 = y0 + bh, cols = o.cols ?? Math.max(2, Math.round((s1 - s0) / 0.8)), rows = o.rows ?? 2;
    this.b(s0, s1, y0, g0, 0, out, o.base, 1); this.b(s0 - 0.04, s1 + 0.04, y0 - 0.07, y0, 0, out + 0.04, o.frame, 1);
    for (const x of [s0 + 0.12, s1 - 0.12]) { this.b(x - 0.07, x + 0.07, y0 - 0.26, y0 - 0.07, 0, out * 0.7, o.frame); this.b(x - 0.07, x + 0.07, y0 - 0.45, y0 - 0.26, 0, out * 0.35, o.frame); }
    this.flat(s0 + 0.03, s1 - 0.03, g0, y1, out - 0.05, Mat.Window, 0.85, true);
    for (const [s, sg] of [[s0 + 0.03, -1], [s1 - 0.03, 1]] as const) { const { f, g } = this; g.quad(f.p(s, g0, 0), f.p(s, g0, out - 0.05), f.p(s, y1, out - 0.05), f.p(s, y1, 0), f.dir(sg, 0, 0), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.8); }
    for (let k = 0; k <= cols; k++) { const x = s0 + ((s1 - s0) * k) / cols, e = k === 0 || k === cols ? 0.06 : 0.028; this.b(Math.max(s0, x - e), Math.min(s1, x + e), g0, y1, out - 0.06, out, o.frame, 1 | 4 | 8); }
    for (let k = 0; k <= rows; k++) { const y = g0 + ((y1 - g0) * k) / rows; this.b(s0, s1, y - 0.03, y + 0.03, out - 0.05, out - 0.006, o.frame, 1 | 16 | 32); }
    if (o.lattice) this.grille(s0 + 0.05, s1 - 0.05, g0, y1, 'lattice', out - 0.045);
    for (const x of [s0, s1 - 0.05]) this.b(x, x + 0.05, g0, y1, 0, 0.06, o.frame, 1);
    this.b(s0 - 0.08, s1 + 0.08, y1, y1 + 0.12, 0, out + 0.08, o.frame, 1);
    // a sloped lid
    const { f, g } = this, yt = y1 + 0.12, rh = 0.28 + out * 0.3, e = 0.1, n = f.dir(0, out, rh);
    g.quad(f.p(s0 - e, yt + rh, 0.02), f.p(s1 + e, yt + rh, 0.02), f.p(s1 + e, yt, out + 0.12), f.p(s0 - e, yt, out + 0.12), n, o.roof, [[s0 * 0.5, 0.4], [s1 * 0.5, 0.4], [s1 * 0.5, 0], [s0 * 0.5, 0]]);
    for (const [s, sg] of [[s0 - e, -1], [s1 + e, 1]] as const) g.tri(f.p(s, yt + rh, 0.02), f.p(s, yt, out + 0.12), f.p(s, yt, 0.02), f.dir(sg, 0, 0), o.roof, [[0, 0.4], [0.4, 0], [0, 0]], 0.85);
  }

  // ---------------------------------------------------------------- lines, corners, pipes

  /** a moulding along the wall: courses that step out as they rise, with blocks under the top one if asked */
  cornice(a: number, b: number, y: number, h: number, out: number, mat: number, blocks = 0): void {
    this.b(a, b, y, y + h * 0.35, 0, out * 0.35, mat, 1 | 16 | 32); this.b(a, b, y + h * 0.35, y + h * 0.65, 0, out * 0.6, mat, 1 | 16 | 32); this.b(a, b, y + h * 0.65, y + h, 0, out, mat, 1 | 16 | 32);
    if (blocks) { const n = Math.floor((b - a) / blocks); for (let k = 0; k < n; k++) { const x = a + (b - a) * (k + 0.5) / n; this.b(x - 0.05, x + 0.05, y + h * 0.3, y + h * 0.65, 0, out * 0.88, mat, 1 | 8); } }
  }
  /** corner stones, long and short by turns; dir: +1 at the run's start */
  quoins(s: number, y0: number, top: number, dir: number, mat: number, big = 0.46): void {
    for (let y = y0, k = 0; y + big - 0.04 < top; y += big + 0.02, k++) { const w = k % 2 ? 0.3 : 0.5; this.b(dir > 0 ? s : s - w, dir > 0 ? s + w : s, y, y + big - 0.03, 0, 0.045, mat, 1 | (dir > 0 ? 16 : 32)); }
  }
  /** a ground floor of big cut blocks with deep joints */
  blocks(a: number, b: number, y0: number, y1: number, mat: number, gaps: [number, number][]): void {
    this.take(a, b, y0, y1);
    const rows = Math.round((y1 - y0) / 0.44), h = (y1 - y0) / rows;
    for (let r = 0; r < rows; r++) for (let x = a - (r % 2 ? 0.45 : 0); x < b; x += 0.9) {
      const x0 = Math.max(a, x) + 0.012, x1 = Math.min(b, x + 0.9) - 0.012, ya = y0 + r * h + 0.012, yb = ya + h - 0.024;
      if (x1 - x0 < 0.08) continue;
      // keep off doors and windows
      let parts: [number, number][] = [[x0, x1]];
      for (const [g0, g1] of gaps) parts = parts.flatMap(([p, q]): [number, number][] => (q <= g0 || p >= g1 ? [[p, q]] : [[p, g0] as [number, number], [g1, q] as [number, number]].filter(([u, v]) => v - u > 0.06)));
      for (const [p, q] of parts) this.b(p, q, ya, yb, 0, 0.05, mat, 1);
    }
  }
  pilaster(s: number, w: number, y0: number, y1: number, mat: number, d = 0.08): void {
    this.b(s - w / 2, s + w / 2, y0 + 0.3, y1 - 0.24, 0, d, mat, 1 | 4 | 8); this.b(s - w / 2 - 0.04, s + w / 2 + 0.04, y0, y0 + 0.3, 0, Math.min(0.1, d + 0.03), mat, 1 | 4); this.b(s - w / 2 - 0.05, s + w / 2 + 0.05, y1 - 0.24, y1, 0, d + 0.05, mat, 1);
  }
  /** a rainwater pipe from the roof to the street, with its hopper and clips */
  pipe(s: number, top: number, mat: number = Mat.Metal): void {
    this.b(s - 0.045, s + 0.045, 0.12, top - 0.3, 0.015, 0.095, mat, 1 | 8); this.b(s - 0.13, s + 0.13, top - 0.42, top - 0.14, 0, 0.22, mat, 1);
    for (let y = 1.1; y < top - 0.8; y += 1.6) this.b(s - 0.07, s + 0.07, y, y + 0.06, 0, 0.097, mat, 1);
  }

  // ---------------------------------------------------------------- signs

  /** a name board flat on the wall; y: its middle; d: how far its face stands off the wall */
  sign(s: number, y: number, w: number, h: number, look: SignLook, d = 0.09): void {
    if (!look.poster && !look.square) w = Math.min(w, h * boardAspect(look));
    const p = this.f.p(s, y, d), n = this.f.n;
    this.take(s - w / 2, s + w / 2, y - h / 2, y + h / 2);
    this.plates.push({ text: look.text, look, x: p[0], y, z: p[2], nx: n[0], nz: n[2], w, h });
  }
  /** a sign hung out over the street on an iron arm, painted on both sides; only up high */
  blade(s: number, y: number, look: SignLook, w = 0.7, h = 0.7): void {
    this.take(s - 0.3, s + 0.3, y - h / 2, y + h / 2 + 0.25);
    const { f } = this, c = 0.18 + w / 2, t = f.t;
    this.b(s - 0.02, s + 0.02, y + h / 2 + 0.05, y + h / 2 + 0.09, 0, 0.24 + w, Mat.Metal, 1); this.b(s - 0.06, s + 0.06, y + h / 2 - 0.08, y + h / 2 + 0.22, 0, 0.025, Mat.Metal, 1);
    for (const k of [0.22, w + 0.1]) this.b(s - 0.01, s + 0.01, y + h / 2 - 0.02, y + h / 2 + 0.05, k, k + 0.02, Mat.Metal, 0);
    for (const sg of [-1, 1]) { const p = f.p(s + sg * 0.022, y, c); this.plates.push({ text: look.text, look: { ...look, square: true }, x: p[0], y, z: p[2], nx: t[0] * sg, nz: t[2] * sg, w, h }); }
  }
}

export type { V3 };
