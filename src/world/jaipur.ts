import { Mat } from '../sim/mapTypes';
import { RAM_PILLAR, chakraPosts, ramPillars, samratShape, type LandmarkDef } from '../sim/layouts';
import { BRIDGE_Y } from '../sim/fromLayout';
import { Frame, type Geo, type V3 } from './geo';

/**
 * Jaipur, by hand: the instruments of the Jantar Mantar, the front of the Hawa Mahal and the pieces its
 * houses share (window bays, domed kiosks, cusped arches). Four materials carry the map's own pictures
 * (ownTextures.ts): Vent a lattice window, Solar the sundials' marble scale, Hazard painted flowers and
 * Case the peacock gate.
 */
const BAY = Mat.Vent, SCALE = Mat.Solar, FLOWERS = Mat.Hazard, PEACOCK = Mat.Case, WHITE = Mat.Frame;
export const FIT: [number, number][] = [[1, 0], [0, 0], [0, 1], [1, 1]];
export type P2 = [number, number];
const toned = (mat: Mat, tone: number) => mat + 32 * tone;

export const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** a round thing turned about an upright axis: profile of [radius, height], n sides */
export function turn(g: Geo, cx: number, cz: number, prof: readonly P2[], n: number, mat: number, rot = 0): void {
  for (let i = 0; i < n; i++) {
    const a0 = rot + (i / n) * Math.PI * 2, a1 = rot + ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
    for (let k = 0; k + 1 < prof.length; k++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], n3: V3 = norm([Math.cos(am) * (y1 - y0), r0 - r1, Math.sin(am) * (y1 - y0)]), u = Math.max(r0, r1) * Math.PI / n;
      const at = (a: number, r: number, y: number): V3 => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
      if (r1 < 1e-3) g.tri(at(a0, r0, y0), at(a1, r0, y0), at(am, 0, y1), n3, mat, [[0, 0], [u, 0], [u / 2, (y1 - y0) / 2]]);
      else g.quad(at(a0, r0, y0), at(a1, r0, y0), at(a1, r1, y1), at(a0, r1, y1), n3, mat, [[i * u, y0 / 2], [i * u + u, y0 / 2], [i * u + u, y1 / 2], [i * u, y1 / 2]]);
    }
  }
}
/** an onion dome's outline from its foot up, and the gilded finial over it */
export const dome = (r: number, y: number, h: number): P2[] => [[r, y], [r * 1.06, y + h * 0.22], [r * 0.94, y + h * 0.5], [r * 0.62, y + h * 0.76], [r * 0.2, y + h * 0.94], [0, y + h]];
export function finial(g: Geo, x: number, z: number, y: number, k: number): void {
  turn(g, x, z, [[0.05 * k, y - 0.06 * k], [0.13 * k, y + 0.12 * k], [0.03 * k, y + 0.3 * k], [0.08 * k, y + 0.42 * k], [0, y + 0.85 * k]], 5, Mat.Lamp);
}

/** a chhatri: a dome on slender columns under a wide sloping eave */
export function chhatri(g: Geo, x: number, y: number, z: number, r: number, h: number, wall: number, columns = 6, sides = 8): void {
  const rot = Math.PI / columns;
  turn(g, x, z, [[r * 1.12, y], [r * 1.12, y + 0.12]], sides, Mat.Stone, Math.PI / sides);
  for (let k = 0; k < columns; k++) { const a = rot + (k / columns) * Math.PI * 2; turn(g, x + Math.cos(a) * r * 0.86, z + Math.sin(a) * r * 0.86, [[0.085 * r + 0.03, y + 0.12], [0.06 * r + 0.02, y + h]], 4, WHITE, a + Math.PI / 4); }
  turn(g, x, z, [[r * 0.2, y + h - 0.02], [r * 1.42, y + h - 0.16], [r * 1.42, y + h - 0.09], [r * 0.98, y + h + 0.16], [r * 0.98, y + h + 0.3]], sides, wall, Math.PI / sides);
  turn(g, x, z, dome(r * 0.95, y + h + 0.3, r * 1.25), sides + 2, WHITE);
  finial(g, x, z, y + h + 0.28 + r * 1.25, 0.55 * r + 0.3);
}

/** the outline of a cusped arch: seven lobes from the left spring over to the right one */
export function cusps(c: number, w: number, spring: number, top: number, lobes = 7, step = 4): P2[] {
  const out: P2[] = [], R = w / 2, H = top - spring;
  const base = (t: number): P2 => [c - R * Math.cos(Math.PI * t), spring + H * Math.sin(Math.PI * t) ** 0.8 * (0.86 + 0.06 * (1 - Math.abs(2 * t - 1)))];
  for (let k = 0; k < lobes; k++) {
    const a = base(k / lobes), b = base((k + 1) / lobes), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, d = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, ux = (b[0] - a[0]) / (2 * d), uy = (b[1] - a[1]) / (2 * d);
    for (let i = k ? 1 : 0; i <= step; i++) { const q = Math.PI * (1 - i / step), s = Math.sin(q) * (k === lobes >> 1 ? 1.0 : 0.75); out.push([mx + ux * d * Math.cos(q) - uy * d * s, my + uy * d * Math.cos(q) + ux * d * s]); }
  }
  return out;
}

/**
 * A blind cusped arch on a wall: a dark sunk field with a white raised border. y0: its foot; dark: how
 * much light reaches the field (a painted shadow, so no hole has to be cut).
 */
export function blindArch(g: Geo, f: Frame, c: number, y0: number, w: number, spring: number, top: number, d: number, mat: number, dark = 0.5, border = 0.12, lobes = 7): void {
  const pts: P2[] = [[c - w / 2, y0], ...cusps(c, w, spring, top, lobes, 3), [c + w / 2, y0]], n = f.dir(0, 0, 1), uv = (p: P2): P2 => [p[0] * 0.5, p[1] * 0.5];
  const mid: P2 = [c, spring], my = (y0 + top) / 2;
  for (let k = 0; k + 1 < pts.length; k++) g.tri(f.p(mid[0], mid[1], d), f.p(pts[k][0], pts[k][1], d), f.p(pts[k + 1][0], pts[k + 1][1], d), n, mat, [uv(mid), uv(pts[k]), uv(pts[k + 1])], dark);
  g.tri(f.p(mid[0], mid[1], d), f.p(c - w / 2, y0, d), f.p(c + w / 2, y0, d), n, mat, [uv(mid), uv([c - w / 2, y0]), uv([c + w / 2, y0])], dark);
  const grow = (p: P2): P2 => [c + (p[0] - c) * (1 + (2 * border) / w), p[1] <= y0 + 1e-6 ? p[1] : my + (p[1] - my) * (1 + (2 * border) / (top - y0))], e = d + 0.035;
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1], q = grow(b), r = grow(a);
    g.quad(f.p(a[0], a[1], e), f.p(b[0], b[1], e), f.p(q[0], q[1], e), f.p(r[0], r[1], e), n, WHITE, [uv(a), uv(b), uv(q), uv(r)]);
  }
}

/**
 * A jharokha: a window bay on three sides of an octagon, leaning on a corbel that tapers into the wall,
 * under a little eave and a dome. s: its middle along the wall; y: the foot of its windows.
 */
export function jharokha(g: Geo, f: Frame, s: number, y: number, w: number, h: number, out: number, wall: number, o: { corbel?: number; top?: 'dome' | 'cap' | 'none'; stone?: number } = {}): void {
  const hw = w / 2, fw = hw * 0.5, ring = (k: number, up: number): V3[] => [[-hw * k, up, 0], [-fw * k, up, out * k], [fw * k, up, out * k], [hw * k, up, 0]].map(([a, b, c]) => f.p(s + a, b, c)) as V3[];
  const nn = [f.dir(-out, 0, hw - fw), f.dir(0, 0, 1), f.dir(out, 0, hw - fw)], stone = o.stone ?? Mat.Stone;
  const band = (lo: V3[], hi: V3[], mat: number, tilt: number, fit = false, ao = 1) => {
    for (let k = 0; k < 3; k++) {
      const n = norm([nn[k][0], tilt, nn[k][2]]), len = Math.hypot(lo[k + 1][0] - lo[k][0], lo[k + 1][2] - lo[k][2]) / 2, u0 = lo[k][1] / 2, u1 = hi[k][1] / 2;
      g.quad(lo[k], lo[k + 1], hi[k + 1], hi[k], n, mat, fit ? (k === 1 ? FIT : [[k ? 0.42 : 1, 0], [k ? 0 : 0.58, 0], [k ? 0 : 0.58, 1], [k ? 0.42 : 1, 1]]) : [[0, u0], [len, u0], [len, u1], [0, u1]], ao);
    }
  };
  const c = o.corbel ?? 0.55;
  if (c > 0) { band(ring(0.12, y - c), ring(0.72, y - c * 0.42), wall, -0.9, false, 0.75); band(ring(0.72, y - c * 0.42), ring(1.06, y - 0.07), wall, -0.9, false, 0.85); }
  band(ring(1.1, y - 0.07), ring(1.1, y + 0.02), stone, 0);
  band(ring(1, y + 0.02), ring(1, y + h), BAY, 0, true);
  // the eave: its underside, its lip and its slope
  band(ring(1, y + h - 0.03), ring(1.32, y + h - 0.1), stone, -3, false, 0.55); band(ring(1.32, y + h - 0.1), ring(1.32, y + h - 0.04), stone, 0); band(ring(1.32, y + h - 0.04), ring(0.92, y + h + 0.16), wall, 1.2);
  const top = o.top ?? 'dome';
  if (top === 'dome') {
    const y1 = y + h + 0.16, R = 0.86, hh = w * 0.44, prof: P2[] = [[R, y1], [R * 1.03, y1 + hh * 0.3], [R * 0.84, y1 + hh * 0.6], [R * 0.45, y1 + hh * 0.86], [0.03, y1 + hh]];
    for (let k = 0; k + 1 < prof.length; k++) band(ring(prof[k][0], prof[k][1]), ring(prof[k + 1][0], prof[k + 1][1]), wall, 0.2 + k * 0.7);
    const p = f.p(s, 0, out * 0.16); finial(g, p[0], p[2], y1 + hh, 0.42);
  } else if (top === 'cap') band(ring(0.92, y + h + 0.16), ring(0.1, y + h + 0.42), wall, 2);
}

/** a stone eave right along a front, on small brackets */
export function chhajja(g: Geo, f: Frame, a: number, b: number, y: number, out: number, mat: number = Mat.Stone, solid = false): void {
  const uv: [number, number][] = [[a / 2, 0], [b / 2, 0], [b / 2, out / 2], [a / 2, out / 2]], dn = out * 0.32;
  g.quad(f.p(a, y, 0.01), f.p(b, y, 0.01), f.p(b, y - dn, out), f.p(a, y - dn, out), f.dir(0, out, dn), mat, uv);
  g.quad(f.p(a, y - 0.07, 0.01), f.p(b, y - 0.07, 0.01), f.p(b, y - dn - 0.05, out), f.p(a, y - dn - 0.05, out), f.dir(0, -out, -dn), mat, uv, 0.5);
  g.quad(f.p(a, y - dn - 0.05, out), f.p(b, y - dn - 0.05, out), f.p(b, y - dn, out), f.p(a, y - dn, out), f.dir(0, 0, 1), WHITE, uv);
  for (const [s, sg] of [[a, -1], [b, 1]] as const) g.tri(f.p(s, y, 0.01), f.p(s, y - dn, out), f.p(s, y - dn - 0.05, 0.01), f.dir(sg, 0, 0), mat, [[0, 0], [0.4, 0.1], [0, 0.1]], 0.8);
  const n = Math.max(1, Math.round((b - a) / 1.5));
  // brackets under it: cut from the block, with an edge you can see, or just their outline
  if (solid) for (let k = 0; k < n; k++) {
    const s = a + ((b - a) * (k + 0.5)) / n, w = 0.09, tip = out * 0.7, y0 = y - 0.08, y1 = y - dn * 0.7 - 0.06, lo = y - 0.58;
    for (const sg of [-1, 1]) g.quad(f.p(s + sg * w, y0, 0.01), f.p(s + sg * w, y1, tip), f.p(s + sg * w, y1 - 0.1, tip), f.p(s + sg * w, lo, 0.01), f.dir(sg, 0, 0), mat, [[0, 0], [0.3, 0], [0.3, 0.05], [0, 0.25]], 0.8);
    g.quad(f.p(s - w, lo, 0.01), f.p(s + w, lo, 0.01), f.p(s + w, y1 - 0.1, tip), f.p(s - w, y1 - 0.1, tip), f.dir(0, -tip, y1 - 0.1 - lo), mat, [[0, 0], [0.1, 0], [0.1, 0.3], [0, 0.3]], 0.75);
    g.quad(f.p(s - w, y1 - 0.1, tip), f.p(s + w, y1 - 0.1, tip), f.p(s + w, y1, tip), f.p(s - w, y1, tip), f.dir(0, 0, 1), mat, [[0, 0], [0.1, 0], [0.1, 0.05], [0, 0.05]]);
  }
  else for (let k = 0; k < n; k++) { const s = a + ((b - a) * (k + 0.5)) / n; g.tri(f.p(s, y - 0.08, 0.01), f.p(s, y - dn * 0.8 - 0.08, out * 0.55), f.p(s, y - 0.5, 0.01), f.t, WHITE, [[0, 0], [0.3, 0], [0, 0.3]], 0.8); g.tri(f.p(s, y - 0.08, 0.01), f.p(s, y - dn * 0.8 - 0.08, out * 0.55), f.p(s, y - 0.5, 0.01), [-f.t[0], 0, -f.t[2]], WHITE, [[0, 0], [0.3, 0], [0, 0.3]], 0.8); }
}

/** the pieces of Jaipur a layout asks for; false for any other kind. gaps: openings in walls, which dressing keeps off */
export function buildJaipur(g: Geo, m: LandmarkDef, gaps: readonly (readonly number[])[]): boolean {
  switch (m.kind) {
    case 'samrat': samrat(g, m); return true;
    case 'hawamahal': hawaMahal(g, m, gaps); return true;
    case 'ramyantra': ramYantra(g, m); return true;
    case 'rashi': rashi(g, m); return true;
    case 'bowl': bowl(g, m); return true;
    case 'chakra': chakra(g, m); return true;
    case 'rickshaw': rickshaw(g, m); return true;
    default: return false;
  }
}

// ---------------------------------------------------------------- the great sundial

function samrat(g: Geo, m: LandmarkDef): void {
  const S = samratShape(m), [x0, z0, x1, z1] = m.r, top = (z: number) => (S.foot - z) * S.slope;
  const side = (sg: number) => new Frame([sg > 0 ? x1 : x0, 0, 0], [0, 0, 1], [sg, 0, 0]);
  const up: V3 = norm([0, 1, S.slope]);
  for (const sg of [-1, 1]) {
    const f = side(sg), n = 9;
    // the wall under the slanting edge, in slices so the baked light has something to hold on to
    for (let k = 0; k < n; k++) {
      const a = z0 + ((z1 - z0) * k) / n, b = z0 + ((z1 - z0) * (k + 1)) / n, ya = top(a), yb = top(b), q = 3;
      for (let j = 0; j < q; j++) { const l = j / q, h = (j + 1) / q; g.quad(f.p(a, ya * l, 0), f.p(b, yb * l, 0), f.p(b, yb * h, 0), f.p(a, ya * h, 0), f.dir(0, 0, 1), Mat.Stone, [[a / 2, ya * l / 2], [b / 2, yb * l / 2], [b / 2, yb * h / 2], [a / 2, ya * h / 2]], j ? 1 : [0.6, 0.6, 1, 1]); }
    }
    // tall cusped arches along it, growing with the wall; none where the dial meets it
    for (const [z, w, y0] of [[-4.4, 1.5, 0.5], [-6.6, 1.5, 0.5], [-11.6, 1.7, 3.0], [-13.9, 1.7, 3.0], [-4.4, 1.3, 4.2], [-6.6, 1.3, 4.2], [-11.6, 1.5, 7.2], [-13.9, 1.5, 7.2], [-9.1, 1.6, 6.2]] as const) {
      const room = top(z + w / 2) - 0.7 - y0, h = Math.min(y0 < 1 ? 3.0 : 3.2, room); if (h < 1.5) continue;
      blindArch(g, f, z, y0, w, y0 + h - w * 0.55, y0 + h, 0.012, Mat.Stone, 0.42, 0.1, 5);
    }
    // the edge that throws the shadow: marble ruled in hours, along the top of the wall and down past the stair
    const e = 0.42;
    const strip = (za: number, zb: number, n2: number, lift: number) => {
      for (let k = 0; k < n2; k++) {
        const a = za + ((zb - za) * k) / n2, b = za + ((zb - za) * (k + 1)) / n2, xo = (sg > 0 ? x1 : x0) + sg * 0.05, xi = xo - sg * e, ya = top(a) + lift, yb = top(b) + lift, L = (b - a) / 3;
        g.quad([xo, ya, a], [xo, yb, b], [xi, yb, b], [xi, ya, a], up, SCALE, [[k * L, 0], [k * L + L, 0], [k * L + L, 0.33], [k * L, 0.33]]);
        g.quad([xo, ya, a], [xo, yb, b], [xo, yb - 0.24, b], [xo, ya - 0.24, a], [sg, 0, 0], WHITE, [[a / 2, 0], [b / 2, 0], [b / 2, 0.12], [a / 2, 0.12]]);
        g.quad([xi, ya, a], [xi, yb, b], [xi, yb - 0.2, b], [xi, ya - 0.2, a], [-sg, 0, 0], WHITE, [[a / 2, 0], [b / 2, 0], [b / 2, 0.1], [a / 2, 0.1]], 0.8);
      }
    };
    strip(z0, z1, 6, 0.06);
    // kerbs either side of the stair and the landing
    const xk = sg > 0 ? x1 : x0;
    for (let k = 0; k < 4; k++) { const a = 3.4 + 1.65 * k, b = a + 1.65, ya = top(a) + 0.05, yb = Math.max(0.05, top(b) + 0.05), xi = xk - sg * 0.2, xo = xk + sg * 0.04; g.quad([xo, ya, a], [xo, yb, b], [xi, yb, b], [xi, ya, a], up, WHITE, [[0, 0], [0.8, 0], [0.8, 0.1], [0, 0.1]]); g.quad([xo, ya, a], [xo, yb, b], [xo, Math.max(0, yb - 0.5), b], [xo, ya - 0.5, a], [sg, 0, 0], WHITE, [[0, 0], [0.8, 0], [0.8, 0.2], [0, 0.2]]); }
    f.box(g, z1, 3.4, 3.28, 3.52, -0.18, 0.05, WHITE, {});
    dial(g, S, sg);
  }
  // the stair up the middle, seen from the landing and the terraces: broad treads between the edges
  const w = (x1 - x0) / 2 - 0.4, n = 22, F = new Frame([S.cx, 0, 0], [1, 0, 0], [0, 0, 1]);
  for (let k = 0; k < n; k++) { const a = z0 + ((z1 - z0) * k) / n, b = z0 + ((z1 - z0) * (k + 1)) / n, y = top(a) - 0.32, yl = top(b) - 0.32; g.quad([S.cx - w, y, a], [S.cx + w, y, a], [S.cx + w, y, b], [S.cx - w, y, b], [0, 1, 0], Mat.Trim, [[0, 0], [w, 0], [w, 0.3], [0, 0.3]]); g.quad([S.cx - w, yl, b], [S.cx + w, yl, b], [S.cx + w, y, b], [S.cx - w, y, b], [0, 0, 1], Mat.Trim, [[0, 0], [w, 0], [w, 0.17], [0, 0.17]], 0.8); }
  // the wall's foot on the landing, with a painted door, and its tall north end
  const hs = (x1 - x0) / 2, ys = top(z1);
  F.box(g, -hs, hs, 0, ys, z1 - 0.3, z1, Mat.Stone, { skip: 1 | 4 | 8 | 16 | 32 });
  { const f = new Frame([S.cx, 0, z1], [1, 0, 0], [0, 0, 1]); blindArch(g, f, 0, 3.75, 1.5, 5.0, 5.75, 0.012, FLOWERS, 1, 0.1, 5); g.quad(f.p(-0.72, 3.78, 0.02), f.p(0.72, 3.78, 0.02), f.p(0.72, 5.3, 0.02), f.p(-0.72, 5.3, 0.02), f.dir(0, 0, 1), FLOWERS, FIT); }
  { const f = new Frame([S.cx, 0, z0], [-1, 0, 0], [0, 0, -1]), H = top(z0); for (let k = 0; k < 5; k++) f.box(g, -hs, hs, (H * k) / 5, (H * (k + 1)) / 5, -0.2, 0, Mat.Stone, { skip: 1 | 4 | 8 | 16 | 32, aoLow: k ? 1 : 0.6 }); for (const [y, h] of [[0.6, 3.2], [4.4, 3.4], [8.4, 3.6]]) blindArch(g, f, 0, y, 2.0, y + h - 1.1, y + h, 0.012, Mat.Stone, 0.42, 0.12); }
  // the little kiosk at the top, where the watcher stood
  F.box(g, -hs - 0.1, hs + 0.1, m.h - 0.35, m.h + 0.15, z0 - 0.1, z0 + 2.4, Mat.Stone, {});
  chhatri(g, S.cx, m.h + 0.15, z0 + 1.15, 1.05, 1.7, Mat.Stone, 8, 8);
  // the way through under the landing: a cusped head on each side, over head height
  for (const sg of [-1, 1]) {
    const f = side(sg), pts = cusps(0.4, 5.2, 2.55, 3.0, 9, 3);
    for (let k = 0; k + 1 < pts.length; k++) g.quad(f.p(pts[k][0], pts[k][1], 0.02), f.p(pts[k + 1][0], pts[k + 1][1], 0.02), f.p(pts[k + 1][0], 3.3, 0.02), f.p(pts[k][0], 3.3, 0.02), f.dir(0, 0, 1), WHITE, [[k * 0.1, 0], [k * 0.1 + 0.1, 0], [k * 0.1 + 0.1, 0.3], [k * 0.1, 0.3]]);
  }
}

/** one of the two marble quarter circles, its stone cradle, and the pier its tip leans on */
function dial(g: Geo, S: ReturnType<typeof samratShape>, sg: number): void {
  const n = 24, end = Math.PI / 2, T = 0.5, W = S.wide, ang = (k: number) => (end * k) / n;
  const u = (a: number) => a / (Math.PI / 12);
  for (let k = 0; k < n; k++) {
    const a = ang(k), b = ang(k + 1), am = (a + b) / 2, inn: V3 = norm([-sg * Math.sin(am), Math.cos(am) * Math.cos(S.lat), Math.cos(am) * Math.sin(S.lat)]), axis: V3 = [0, Math.sin(S.lat), -Math.cos(S.lat)];
    g.quad(S.at(sg, a, -W + 0.14), S.at(sg, b, -W + 0.14), S.at(sg, b, W - 0.14), S.at(sg, a, W - 0.14), inn, SCALE, [[u(a), 0], [u(b), 0], [u(b), 1], [u(a), 1]]);
    for (const e of [-1, 1]) {
      const w0 = e * (W - 0.14), w1 = e * (W + 0.05), nn: V3 = [0, e * axis[1], e * axis[2]];
      // a white kerb along each edge, then the stone below it: to the ground, or a thick band where you can walk under
      g.quad(S.at(sg, a, w0, -0.07), S.at(sg, b, w0, -0.07), S.at(sg, b, w1, -0.07), S.at(sg, a, w1, -0.07), inn, WHITE, [[u(a), 0], [u(b), 0], [u(b), 0.1], [u(a), 0.1]]);
      g.quad(S.at(sg, a, w0, 0), S.at(sg, b, w0, 0), S.at(sg, b, w0, -0.07), S.at(sg, a, w0, -0.07), [-nn[0], -nn[1], -nn[2]], WHITE, [[0, 0], [0.3, 0], [0.3, 0.04], [0, 0.04]], 0.8);
      const pa = S.at(sg, a, w1, -0.07), pb = S.at(sg, b, w1, -0.07), low = am < S.clear, z: V3 = [0, 0, -e];
      const qa: V3 = low ? [pa[0], 0, pa[2]] : S.at(sg, a, w1, T), qb: V3 = low ? [pb[0], 0, pb[2]] : S.at(sg, b, w1, T);
      g.quad(qa, qb, pb, pa, low ? z : nn, Mat.Stone, [[pa[0] / 2, qa[1] / 2], [pb[0] / 2, qb[1] / 2], [pb[0] / 2, pb[1] / 2], [pa[0] / 2, pa[1] / 2]], low ? [0.6, 0.6, 1, 1] : 1);
    }
    if (am >= S.clear) g.quad(S.at(sg, a, -W - 0.05, T), S.at(sg, b, -W - 0.05, T), S.at(sg, b, W + 0.05, T), S.at(sg, a, W + 0.05, T), [-inn[0], -inn[1], -inn[2]], Mat.Stone, [[u(a), 0], [u(b), 0], [u(b), 1], [u(a), 1]], 0.55);
  }
  // where the masonry stops, its end wall
  { const k = Math.ceil((S.clear / end) * n - 0.5), a = ang(k), p = S.at(sg, a, -W - 0.05, -0.07), q = S.at(sg, a, W + 0.05, -0.07); g.quad([p[0], 0, p[2]], [q[0], 0, q[2]], q, p, [sg, 0, 0], Mat.Stone, [[0, 0], [1, 0], [1, q[1] / 2], [0, p[1] / 2]], [0.55, 0.55, 0.9, 0.9]); }
  // the pier: a small tower with an arch in each face and a kiosk on top
  const [x0, z0, x1, z1] = S.pier(sg), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = S.H + 0.2;
  for (const [ox, oz, n3, len] of [[x0, cz, [-1, 0, 0], z1 - z0], [x1, cz, [1, 0, 0], z1 - z0], [cx, z0, [0, 0, -1], x1 - x0], [cx, z1, [0, 0, 1], x1 - x0]] as [number, number, V3, number][]) {
    const f = new Frame([ox, 0, oz], [n3[2], 0, -n3[0]], n3), h = len / 2;
    for (let k = 0; k < 4; k++) f.box(g, -h, h, (H * k) / 4, (H * (k + 1)) / 4, -0.2, 0, Mat.Stone, { skip: 1 | 4 | 8 | 16 | 32, aoLow: k ? 1 : 0.6 });
    f.box(g, -h - 0.07, h + 0.07, 0, 0.4, 0, 0.07, Mat.Stone, { skip: 1 | 4 | 16 | 32, aoLow: 0.6 });
    for (const y of [3.3, 6.5]) f.box(g, -h - 0.08, h + 0.08, y, y + 0.16, 0, 0.08, WHITE, { skip: 1 | 16 | 32 });
    for (const y of [0.7, 3.8, 7.0]) blindArch(g, f, 0, y, len * 0.6, y + 1.5, y + 2.2, 0.012, Mat.Stone, 0.42, 0.09, 5);
  }
  const F = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
  F.box(g, -(x1 - x0) / 2 - 0.2, (x1 - x0) / 2 + 0.2, H, H + 0.16, -1.7, 1.7, WHITE, {});
  chhatri(g, cx, H + 0.16, cz, 0.85, 1.35, Mat.Stone, 6, 8);
}

// ---------------------------------------------------------------- the palace of winds

/** Five tiers of window bays, each narrower than the one below, over a plain ground floor. gaps: the ways through that floor. */
function hawaMahal(g: Geo, m: LandmarkDef, gaps: readonly (readonly number[])[]): void {
  const [x0, z0, x1, z1] = m.r, cz = (z0 + z1) / 2, L = z1 - z0, W = toned(Mat.Wall, 0);
  const f = new Frame([x1, 0, cz], [0, 0, -1], [1, 0, 0]), b = new Frame([x0, 0, cz], [0, 0, 1], [-1, 0, 0]);
  const pitch = L / 13;
  // [first height, how many bays, how high]
  const tiers: [number, number, number][] = [[3.55, 13, 2.45], [6.35, 13, 2.35], [9.05, 9, 2.15], [11.55, 5, 1.95], [13.8, 3, 1.6]];
  // the wall under them: a white course, and between the low windows the painted panels of the street front
  f.box(g, -L / 2, L / 2, 0, 0.5, 0, 0.06, Mat.Stone, { skip: 1 | 4 | 16 | 32, aoLow: 0.55 });
  tiers.forEach(([y, n, h], t) => {
    const w = n * pitch, hw = w / 2, y1 = y + h + 0.35, y0 = t ? tiers[t - 1][0] + tiers[t - 1][2] + 0.35 : 3.2, deep = t < 2 ? x1 - x0 + 3.5 : t < 3 ? 3.4 : 2.2;
    // the storey's own body behind the bays; its lower part stands in the town's blocks
    f.box(g, -hw, hw, y0, y1, -deep, 0.03, W, { skip: 1 | 4 | 8 });
    f.box(g, -hw - 0.1, hw + 0.1, y1 - 0.16, y1, -deep - 0.1, 0.12, WHITE, {});
    if (t) f.box(g, -hw, hw, y0, y0 + 0.1, 0, 0.09, WHITE, { skip: 1 | 16 | 32 });
    for (let k = 0; k < n; k++) {
      const s = -hw + pitch * (k + 0.5), mid = (n - 1) / 2, big = t >= 3 || (t === 2 && Math.abs(k - mid) < 2.5);
      jharokha(g, f, s, y + 0.32, pitch * 0.86, h - (t === 4 ? 0.72 : 0.92), 0.72, W, { corbel: t ? 0.34 : 0.5, top: 'dome' });
      // a slim white pilaster between neighbours, a knob on it
      if (k) f.box(g, s - pitch / 2 - 0.05, s - pitch / 2 + 0.05, y0 + 0.1, y1 - 0.16, 0, 0.1, WHITE, { skip: 1 | 4 | 8 });
      if (big && t === 4) { const p = f.p(s, 0, -0.55); chhatri(g, p[0], y1, p[2], k === mid ? 0.72 : 0.55, k === mid ? 0.95 : 0.7, W, 6, 8); }
    }
    // curved steps down to the next tier: small domed kiosks where the storey above ends
    const next = tiers[t + 1]?.[1] ?? n;
    for (const sg of [-1, 1]) for (let k = 0; k < (n - next) / 2; k++) { const p = f.p(sg * (hw - pitch * (k + 0.5)), 0, -0.7); chhatri(g, p[0], y1, p[2], 0.62, 0.85 + k * 0.1, W, 6, 8); }
    // the back, plain as it is there: a line of windows
    const B = -(x1 - x0) + deep; for (let k = 0; k < n; k += 2) { const s = -hw + pitch * (k + 0.5); if (y > 5) { g.quad(b.p(s - 0.5, y + 0.4, B + 0.012), b.p(s + 0.5, y + 0.4, B + 0.012), b.p(s + 0.5, y + 1.7, B + 0.012), b.p(s - 0.5, y + 1.7, B + 0.012), b.dir(0, 0, 1), BAY, FIT); } }
  });
  // the street front: painted panels and blind arches between the windows and the door, under an eave
  for (let k = 0; k < 13; k++) {
    const s = -L / 2 + pitch * (k + 0.5), z = cz - s;
    if (gaps.some((w) => w[2] > x0 && w[0] < x1 && z > w[1] - 0.95 && z < w[3] + 0.95)) continue;
    g.quad(f.p(s - 0.82, 0.62, 0.02), f.p(s + 0.82, 0.62, 0.02), f.p(s + 0.82, 2.72, 0.02), f.p(s - 0.82, 2.72, 0.02), f.dir(0, 0, 1), FLOWERS, FIT);
  }
  for (const y of [2.92, 3.12]) f.box(g, -L / 2, L / 2, y, y + 0.07, 0, 0.05, WHITE, { skip: 1 | 16 | 32 });
}

// ---------------------------------------------------------------- the smaller instruments

/** a ring of twelve pillars under a round wall of openings, with a post in the middle to throw the shadow */
function ramYantra(g: Geo, m: LandmarkDef): void {
  const P = ramPillars(m), cx = (m.r[0] + m.r[2]) / 2, cz = (m.r[1] + m.r[3]) / 2, h = RAM_PILLAR / 2, R = Math.hypot((P[0][0] + P[0][2]) / 2 - cx, (P[0][1] + P[0][3]) / 2 - cz);
  P.slice(0, 12).forEach(([x0, z0, x1, z1]) => {
    const F = new Frame([(x0 + x1) / 2, 0, (z0 + z1) / 2], [1, 0, 0], [0, 0, 1]);
    F.box(g, -h, h, 0, 3.0, -h, h, Mat.Stone, { skip: 4 | 8, aoLow: 0.65 });
    F.box(g, -h - 0.06, h + 0.06, 0, 0.26, -h - 0.06, h + 0.06, WHITE, { skip: 4 }); F.box(g, -h - 0.05, h + 0.05, 1.28, 1.36, -h - 0.05, h + 0.05, WHITE, {}); F.box(g, -h - 0.09, h + 0.09, 2.74, 2.92, -h - 0.09, h + 0.09, WHITE, {});
  });
  // the round wall over them, arched between the pillars, with the scale along its inside
  const n = 48, ri = R - 0.3, ro = R + 0.34, at = (a: number, r: number, y: number): V3 => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, am = (a + b) / 2, foot = (q: number) => { const t = ((q / n) * 12 + 0.5) % 1; return 3.3 - 0.42 * Math.abs(2 * t - 1) ** 2.4; };
    const ya = foot(k), yb = foot(k + 1), o: V3 = [Math.cos(am), 0, Math.sin(am)], i: V3 = [-o[0], 0, -o[2]];
    g.quad(at(a, ro, ya), at(b, ro, yb), at(b, ro, m.h), at(a, ro, m.h), o, Mat.Stone, [[a * R / 2, ya / 2], [b * R / 2, yb / 2], [b * R / 2, m.h / 2], [a * R / 2, m.h / 2]]);
    g.quad(at(a, ri, ya), at(b, ri, yb), at(b, ri, 3.4), at(a, ri, 3.4), i, Mat.Stone, [[a * R / 2, ya / 2], [b * R / 2, yb / 2], [b * R / 2, 1.7], [a * R / 2, 1.7]], 0.8);
    g.quad(at(a, ri, 3.4), at(b, ri, 3.4), at(b, ri, m.h), at(a, ri, m.h), i, SCALE, [[k / 4, 0.03], [(k + 1) / 4, 0.03], [(k + 1) / 4, 0.36], [k / 4, 0.36]]);
    g.quad(at(a, ri, ya), at(b, ri, yb), at(b, ro, yb), at(a, ro, ya), [0, -1, 0], Mat.Stone, [[0, 0], [0.3, 0], [0.3, 0.3], [0, 0.3]], 0.55);
    g.quad(at(a, ri - 0.05, m.h), at(b, ri - 0.05, m.h), at(b, ro + 0.05, m.h), at(a, ro + 0.05, m.h), [0, 1, 0], WHITE, [[0, 0], [0.3, 0], [0.3, 0.3], [0, 0.3]]);
    g.quad(at(a, ro + 0.05, m.h - 0.16), at(b, ro + 0.05, m.h - 0.16), at(b, ro + 0.05, m.h), at(a, ro + 0.05, m.h), o, WHITE, [[0, 0], [0.3, 0], [0.3, 0.1], [0, 0.1]]);
  }
  // marble sectors let into the ground, one to a pillar, and the post
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) / 12) * Math.PI * 2, w = 0.16, q = (r: number, e: number): V3 => at(a + (e * w) / r * (r > 2 ? 2.1 : 1), r, 0.02);
    g.quad(q(0.7, -1), q(0.7, 1), q(R - 0.55, 1), q(R - 0.55, -1), [0, 1, 0], SCALE, [[0, 0.02], [0, 0.3], [2, 0.3], [2, 0.02]]);
  }
  turn(g, cx, cz, [[0.27, 0], [0.27, 0.3], [0.2, 0.36], [0.17, 1.2]], 8, WHITE); turn(g, cx, cz, [[0.16, 1.2], [0.13, m.h - 0.3]], 8, Mat.Stone); turn(g, cx, cz, [[0.13, m.h - 0.3], [0.2, m.h - 0.24], [0.06, m.h], [0, m.h + 0.35]], 8, Mat.Lamp);
}

/** a small dial for one sign of the zodiac: a slanting wall with marble edges and a quarter circle on each flank */
function rashi(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, H = m.h, lo = H * 0.46, cx = (x0 + x1) / 2, L = z1 - z0, up = norm([0, L, H - lo]), y = (z: number) => H - ((H - lo) * (z - z0)) / L;
  const ends = new Frame([cx, 0, 0], [1, 0, 0], [0, 0, 1]), hw = (x1 - x0) / 2;
  ends.box(g, -hw, hw, 0, H, z0, z0 + 0.1, Mat.Stone, { skip: 2 | 4 | 8, aoLow: 0.6 }); ends.box(g, -hw, hw, 0, lo, z1 - 0.1, z1, Mat.Stone, { skip: 1 | 4 | 8, aoLow: 0.6 });
  g.quad([x0, y(z0), z0], [x1, y(z0), z0], [x1, y(z1), z1], [x0, y(z1), z1], up, Mat.Stone, [[0, 0], [hw, 0], [hw, L / 2], [0, L / 2]]);
  for (const sg of [-1, 1]) {
    const x = sg > 0 ? x1 : x0, f = new Frame([x, 0, (z0 + z1) / 2], [0, 0, 1], [sg, 0, 0]), h = L / 2, o = x + sg * 0.05, i = x - sg * 0.2, Y = (s: number) => y((z0 + z1) / 2 + s);
    g.quad(f.p(-h, 0, 0), f.p(h, 0, 0), f.p(h, lo, 0), f.p(-h, H, 0), f.dir(0, 0, 1), Mat.Stone, [[0, 0], [L / 2, 0], [L / 2, lo / 2], [0, H / 2]], [0.6, 0.6, 1, 1]);
    // the marble edge
    g.quad([o, Y(-h) + 0.04, z0], [o, Y(h) + 0.04, z1], [i, Y(h) + 0.04, z1], [i, Y(-h) + 0.04, z0], up, SCALE, [[0, 0.02], [1, 0.02], [1, 0.33], [0, 0.33]]);
    g.quad([o, Y(-h) + 0.04, z0], [o, Y(h) + 0.04, z1], [o, Y(h) - 0.1, z1], [o, Y(-h) - 0.1, z0], [sg, 0, 0], WHITE, [[0, 0], [1.5, 0], [1.5, 0.07], [0, 0.07]]);
    g.quad([i, Y(-h) + 0.04, z0], [i, Y(h) + 0.04, z1], [i, Y(h), z1], [i, Y(-h), z0], [-sg, 0, 0], WHITE, [[0, 0], [1.5, 0], [1.5, 0.02], [0, 0.02]]);
    // the quarter circle, a marble band standing a little proud of the flank
    const n = 10, c: P2 = [-h + 0.3, H - 0.2], r0 = 0.95, r1 = 1.35, q = (a: number, r: number): V3 => f.p(c[0] + Math.cos(a) * r * 1.15, c[1] - Math.sin(a) * r, 0.07);
    for (let k = 0; k < n; k++) { const a = 0.32 + ((Math.PI / 2 - 0.32) * k) / n, b = 0.32 + ((Math.PI / 2 - 0.32) * (k + 1)) / n; g.quad(q(a, r0), q(b, r0), q(b, r1), q(a, r1), f.dir(0, 0, 1), SCALE, [[k / 5, 0.36], [(k + 1) / 5, 0.36], [(k + 1) / 5, 0.03], [k / 5, 0.03]]); }
    f.box(g, -h - 0.05, h + 0.05, 0, 0.16, 0, 0.06, Mat.Stone, { skip: 1 | 4, aoLow: 0.6 });
  }
}

/** a hemisphere of marble sunk in a low square plinth: the sky, upside down, with its circles cut in */
function bowl(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2, H = m.h, R = Math.min(hx, hz) - 0.28, n = 24;
  const F = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
  F.box(g, -hx, hx, 0, H, -hz, hz, Mat.Stone, { skip: 4 | 8, aoLow: 0.6 }); F.box(g, -hx - 0.06, hx + 0.06, 0, 0.18, -hz - 0.06, hz + 0.06, WHITE, { skip: 4 });
  for (const [ox, oz, n3, len] of [[x0, cz, [-1, 0, 0], hz], [x1, cz, [1, 0, 0], hz], [cx, z0, [0, 0, -1], hx], [cx, z1, [0, 0, 1], hx]] as [number, number, V3, number][]) {
    const f = new Frame([ox, 0, oz], [n3[2], 0, -n3[0]], n3); f.box(g, -len - 0.07, len + 0.07, H - 0.12, H, -0.02, 0.07, WHITE, { skip: 1 | 16 | 32 });
    for (const s of [-0.5, 0.5]) blindArch(g, f, s * len, 0.26, len * 0.62, 0.62, 0.92, 0.012, Mat.Stone, 0.5, 0.05, 5);
  }
  const at = (a: number, r: number, y: number): V3 => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, am = (a + b) / 2, sq = (q: number): V3 => { const c = Math.cos(q), s = Math.sin(q), t = Math.min(hx / Math.max(1e-6, Math.abs(c)), hz / Math.max(1e-6, Math.abs(s))); return [cx + c * t, H, cz + s * t]; };
    g.quad(sq(a), sq(b), at(b, R, H), at(a, R, H), [0, 1, 0], SCALE, [[k / 4, 0.04], [(k + 1) / 4, 0.04], [(k + 1) / 4, 0.36], [k / 4, 0.36]]);
    for (let j = 0; j < 4; j++) {
      const e0 = (j / 4) * Math.PI / 2, e1 = ((j + 1) / 4) * Math.PI / 2, em = (e0 + e1) / 2, dp = H - 0.08, n3: V3 = [-Math.cos(am) * Math.cos(em), Math.sin(em), -Math.sin(am) * Math.cos(em)], y0 = H - Math.sin(e0) * dp, y1 = H - Math.sin(e1) * dp, r0 = Math.cos(e0) * R, r1 = Math.max(0.02, Math.cos(e1) * R), A = 1 - j * 0.12;
      g.quad(at(a, r0, y0), at(b, r0, y0), at(b, r1, y1), at(a, r1, y1), n3, j === 1 ? SCALE : WHITE, j === 1 ? [[k / 4, 0.36], [(k + 1) / 4, 0.36], [(k + 1) / 4, 0.64], [k / 4, 0.64]] : [[a, y0 / 2], [b, y0 / 2], [b, y1 / 2], [a, y1 / 2]], [A, A, A - 0.12, A - 0.12]);
    }
  }
  // the ring held over the bowl by crossed wires, whose shadow gives the hour
  for (const [a, b] of [[0, Math.PI], [Math.PI / 2, Math.PI * 1.5]]) { const p = at(a, R, H + 0.03), q = at(b, R, H + 0.03), d = norm([q[0] - p[0], 0, q[2] - p[2]]); new Frame([cx, 0, cz], d, [-d[2], 0, d[0]]).box(g, -R, R, H + 0.01, H + 0.03, -0.012, 0.012, Mat.Metal, {}); }
}

/** a brass ring as tall as a man hung between two stone pillars, for reading a star's height */
function chakra(g: Geo, m: LandmarkDef): void {
  const cx = (m.r[0] + m.r[2]) / 2, cz = (m.r[1] + m.r[3]) / 2, F = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]), cy = 3.42, R = 0.98;
  for (const [x0, z0, x1, z1] of chakraPosts(m)) {
    const f = new Frame([(x0 + x1) / 2, 0, (z0 + z1) / 2], [1, 0, 0], [0, 0, 1]), hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
    f.box(g, -hx, hx, 0, m.h, -hz, hz, Mat.Stone, { skip: 4 | 8, aoLow: 0.6 });
    for (const [y0, y1, o] of [[0, 0.3, 0.07], [1.5, 1.6, 0.05], [m.h, m.h + 0.16, 0.1]] as const) f.box(g, -hx - o, hx + o, y0, y1, -hz - o, hz + o, WHITE, { skip: y0 ? 0 : 4 });
    turn(g, f.o[0], f.o[2], dome(hx * 0.95, m.h + 0.16, hx * 1.5), 8, WHITE);
  }
  const n = 28, q = (a: number, r: number, d: number): V3 => F.p(Math.cos(a) * r, cy + Math.sin(a) * r, d);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, am = (a + b) / 2, o = F.dir(Math.cos(am), Math.sin(am), 0), i: V3 = [-o[0], -o[1], -o[2]];
    for (const sg of [-1, 1]) g.quad(q(a, R - 0.13, sg * 0.05), q(b, R - 0.13, sg * 0.05), q(b, R, sg * 0.05), q(a, R, sg * 0.05), F.dir(0, 0, sg), Mat.Metal, [[k / 6, 0], [(k + 1) / 6, 0], [(k + 1) / 6, 0.2], [k / 6, 0.2]], k % 2 ? 1 : 0.8);
    g.quad(q(a, R, -0.05), q(b, R, -0.05), q(b, R, 0.05), q(a, R, 0.05), o, Mat.Metal, [[0, 0], [0.2, 0], [0.2, 0.1], [0, 0.1]]); g.quad(q(a, R - 0.13, -0.05), q(b, R - 0.13, -0.05), q(b, R - 0.13, 0.05), q(a, R - 0.13, 0.05), i, Mat.Metal, [[0, 0], [0.2, 0], [0.2, 0.1], [0, 0.1]], 0.8);
  }
  F.box(g, -R - 0.75, -R, cy - 0.04, cy + 0.04, -0.04, 0.04, Mat.Metal, {}); F.box(g, R, R + 0.75, cy - 0.04, cy + 0.04, -0.04, 0.04, Mat.Metal, {}); F.box(g, -0.03, 0.03, cy - R + 0.1, cy + R - 0.1, -0.03, 0.03, Mat.Metal, {});
}

/** an auto-rickshaw: green below, a yellow roof, one wheel under its snub nose and two behind */
function rickshaw(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, w = (x1 - x0) / 2, L = z1 - z0, zc = z0 + L * 0.72, H = m.h, F = new Frame([cx, 0, 0], [1, 0, 0], [0, 0, 1]), GREEN = Mat.Accent, YEL = Mat.Range, DARK = Mat.Metal;
  // the body: a tub with an open door each side, drawn dark inside
  F.box(g, -w, w, 0.32, 0.98, z0, zc, GREEN, { skip: 4 }); F.box(g, -w + 0.03, w - 0.03, 0.98, H - 0.18, z0 + 0.05, zc - 0.03, GREEN, { skip: 4 | 8, ao: 0.2 });
  F.box(g, -w, w, 0.86, 0.95, z0 - 0.02, zc + 0.02, YEL, { skip: 4 | 8 });
  for (const sx of [-1, 1]) { const X = sx * (w - 0.035); for (const z of [z0 + 0.05, z0 + L * 0.36, zc - 0.05]) F.box(g, X - 0.04, X + 0.04, 0.95, H - 0.18, z - 0.045, z + 0.045, YEL, { skip: 4 | 8 }); F.box(g, X - 0.045, X + 0.045, 0.32, 0.98, z0 + L * 0.42, zc - 0.14, GREEN, { ao: 0.2, skip: 4 }); }
  // the canvas roof, rounded over at front and back
  const prof: P2[] = [[z0 - 0.04, H - 0.26], [z0 + 0.1, H - 0.05], [z0 + 0.5, H + 0.05], [zc - 0.5, H + 0.05], [zc - 0.02, H - 0.04], [zc + 0.07, H - 0.24]];
  for (let k = 0; k + 1 < prof.length; k++) { const [a, ya] = prof[k], [b, yb] = prof[k + 1]; g.quad([x0 - 0.03, ya, a], [x1 + 0.03, ya, a], [x1 + 0.03, yb, b], [x0 - 0.03, yb, b], norm([0, b - a, ya - yb]), YEL, [[0, a / 2], [w, a / 2], [w, b / 2], [0, b / 2]]); for (const [x, sg] of [[x0 - 0.03, -1], [x1 + 0.03, 1]]) g.quad([x, ya, a], [x, yb, b], [x, H - 0.3, b], [x, H - 0.3, a], [sg, 0, 0], YEL, [[0, 0], [0.3, 0], [0.3, 0.2], [0, 0.2]]); }
  // the windscreen and the nose
  g.quad([cx - w + 0.1, 1.02, zc + 0.012], [cx + w - 0.1, 1.02, zc + 0.012], [cx + w - 0.1, H - 0.28, zc + 0.012], [cx - w + 0.1, H - 0.28, zc + 0.012], [0, 0, 1], Mat.Window, FIT, 0.7);
  const nose: [P2, P2][] = [[[w, 0.32], [w, 1.02]], [[w * 0.62, 0.34], [w * 0.7, 0.86]]], zn = z1 - 0.04;
  for (const sg of [-1, 1]) g.quad([cx + sg * nose[0][0][0], 0.32, zc], [cx + sg * nose[1][0][0], 0.34, zn], [cx + sg * nose[1][1][0], 0.86, zn - 0.1], [cx + sg * nose[0][1][0], 1.02, zc], norm([sg * (zn - zc), 0, w * 0.35]), GREEN, [[0, 0], [0.4, 0], [0.4, 0.3], [0, 0.3]]);
  g.quad([cx - w * 0.62, 0.34, zn], [cx + w * 0.62, 0.34, zn], [cx + w * 0.7, 0.86, zn - 0.1], [cx - w * 0.7, 0.86, zn - 0.1], norm([0, 0.2, 1]), GREEN, [[0, 0], [0.5, 0], [0.5, 0.3], [0, 0.3]]);
  g.quad([cx - w, 1.02, zc], [cx + w, 1.02, zc], [cx + w * 0.7, 0.86, zn - 0.1], [cx - w * 0.7, 0.86, zn - 0.1], norm([0, 1, 0.2]), YEL, [[0, 0], [0.7, 0], [0.7, 0.4], [0, 0.4]]);
  for (const sx of [-0.34, 0.34]) F.box(g, sx * w * 1.4 - 0.09, sx * w * 1.4 + 0.09, 0.56, 0.72, zn - 0.08, zn + 0.03, Mat.Lamp, { skip: 1 });
  F.box(g, -0.26, 0.26, 0.4, 0.5, zn - 0.02, zn + 0.02, WHITE, { skip: 1 });
  // the wheels
  const wheel = (x: number, z: number, r: number) => { const n = 10; for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, q = (t: number, rr: number, d: number): V3 => [x + d, r + Math.sin(t) * rr, z + Math.cos(t) * rr]; g.quad(q(a, r, -0.07), q(b, r, -0.07), q(b, r, 0.07), q(a, r, 0.07), [0, Math.sin((a + b) / 2), Math.cos((a + b) / 2)], DARK, [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]], 0.3); for (const s of [-1, 1]) { g.tri([x + s * 0.07, r, z], q(a, r, s * 0.07), q(b, r, s * 0.07), [s, 0, 0], DARK, [[0, 0], [0.1, 0], [0.1, 0.1]], 0.3); g.tri([x + s * 0.075, r, z], q(a, r * 0.5, s * 0.075), q(b, r * 0.5, s * 0.075), [s, 0, 0], WHITE, [[0, 0], [0.1, 0], [0.1, 0.1]], 0.7); } } };
  wheel(cx - w + 0.1, z0 + 0.5, 0.24); wheel(cx + w - 0.1, z0 + 0.5, 0.24); wheel(cx, z1 - 0.32, 0.22);
}

// ---------------------------------------------------------------- the gates

/** the arch over a passage: a cusped head in a painted frame, peacock feathers in its corners, an eave and three small domes above */
export function gateOver(g: Geo, r: readonly number[], wall: number): void {
  const [x0, z0, x1, z1] = r, alongX = x1 - x0 >= z1 - z0, span = alongX ? x1 - x0 : z1 - z0, d = (alongX ? z1 - z0 : x1 - x0) / 2 + 0.03, o: V3 = [(x0 + x1) / 2, 0, (z0 + z1) / 2];
  const a = -span / 2, b = span / 2, top = BRIDGE_Y + 1.45, spring = 2.75, y1 = BRIDGE_Y - 0.06, pts = cusps(0, span, spring, y1, span > 5.5 ? 9 : 7, 4);
  for (const sg of [-1, 1]) {
    const f = alongX ? new Frame(o, [sg, 0, 0], [0, 0, sg]) : new Frame(o, [0, 0, -sg], [sg, 0, 0]), n = f.dir(0, 0, 1);
    for (let k = 0; k + 1 < pts.length; k++) {
      const p = pts[k], q = pts[k + 1], ox = -(q[1] - p[1]), oy = q[0] - p[0], l = Math.hypot(ox, oy) || 1, uv = (e: P2): P2 => [e[0] / 2.7, e[1] / 2.7];
      // spandrels in peacock feathers up to the eave, a white moulding round the arch
      g.quad(f.p(p[0], p[1], d), f.p(q[0], q[1], d), f.p(q[0], top, d), f.p(p[0], top, d), n, PEACOCK, [uv(p), uv(q), uv([q[0], top]), uv([p[0], top])]);
      const w = 0.16, g2 = (e: P2): P2 => [e[0] * (1 + w / span), e[1] + w];
      g.quad(f.p(p[0], p[1], d + 0.05), f.p(q[0], q[1], d + 0.05), f.p(...g2(q), d + 0.05), f.p(...g2(p), d + 0.05), n, WHITE, [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]);
      if (sg > 0) g.quad(f.p(p[0], p[1], -d), f.p(q[0], q[1], -d), f.p(q[0], q[1], d + 0.05), f.p(p[0], p[1], d + 0.05), f.dir(-ox / l, -oy / l, 0), wall, [[k * 0.1, 0], [k * 0.1 + 0.1, 0], [k * 0.1 + 0.1, d], [k * 0.1, d]], 0.6);
    }
    chhajja(g, new Frame(f.p(0, 0, d), f.t, f.n), a - 0.1, b + 0.1, top + 0.18, 0.7);
  }
  const F = alongX ? new Frame(o, [1, 0, 0], [0, 0, 1]) : new Frame(o, [0, 0, 1], [1, 0, 0]);
  F.box(g, a, b, top, top + 0.62, -d, d, wall, { skip: 4 }); F.box(g, a - 0.03, b + 0.03, top + 0.62, top + 0.72, -d - 0.06, d + 0.06, WHITE, {});
  for (const s of [-0.62, 0, 0.62]) { const p = F.p(s * b, 0, 0); chhatri(g, p[0], top + 0.72, p[2], s ? 0.55 : 0.8, s ? 0.75 : 1.05, wall, 6, 8); }
}
