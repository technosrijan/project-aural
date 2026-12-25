import { Mat } from '../sim/mapTypes';
import { DALAN_PILLAR, dalanPillars, type LandmarkDef } from '../sim/layouts';
import { Frame, type Geo, type V3 } from './geo';
import { FIT, blindArch, chhajja, chhatri, cusps, dome, finial, norm, turn, type P2 } from './jaipur';

/**
 * The Taj Mahal's forecourt, by hand: the bazaar arcades and stone screens round it, and beyond the
 * north wall the great gate, the garden and the tomb, which are only ever looked at. The tomb keeps its
 * own size and proportions but stands nearer than it does there, so it is seen from the lanes.
 * Four materials carry the map's own pictures (ownTextures.ts): Hazard a carved panel of flowers, Vent
 * a window of pierced marble, Case inlay of cut stones in marble, Solar stars of marble in sandstone.
 */
const DADO = Mat.Hazard, JALI = Mat.Vent, INLAY = Mat.Case, STARS = Mat.Solar, MARBLE = Mat.Frame, RED = Mat.Stone;
type UV = [number, number][];
const half = (p: P2): P2 => [p[0] / 2, p[1] / 2];

/** the pieces of Agra a layout asks for; false for any other kind */
export function buildAgra(g: Geo, m: LandmarkDef): boolean {
  switch (m.kind) {
    case 'darwaza': greatGate(g, m); garden(g); taj(g, 0, -228); return true;
    case 'dalan': dalan(g, m); return true;
    case 'parda': parda(g, m); return true;
    case 'tonga': tonga(g, m); return true;
    case 'chabutra': chabutra(g, m); return true;
    case 'naubat': naubat(g, m); return true;
    default: return false;
  }
}

/** the outline of a four-centred arch, from the left spring over its point to the right one */
function persian(c: number, w: number, spring: number, top: number, n = 7): P2[] {
  const R = w / 2, H = top - spring, side = Array.from({ length: n + 1 }, (_, i): P2 => { const t = i / n, a = t * Math.PI / 2; return [R * (1 - (1 - Math.cos(a)) * 0.62 - 0.38 * t * t), H * (Math.sin(a) * 0.8 + 0.2 * t * t)]; });
  return [...side.map(([x, y]): P2 => [c - x, spring + y]), ...side.slice(0, n).reverse().map(([x, y]): P2 => [c + x, spring + y])];
}

/**
 * A wall front pierced by an arch: stone either side, the corners over the arch in their own material and a
 * moulding round the opening. a..b along the wall, y0..y1 up it, the arch's outline from spring to spring.
 */
function archWall(g: Geo, f: Frame, a: number, b: number, y0: number, y1: number, arch: P2[], d: number, wall: number, corner: number, scale: number, rim: number, step = 5): void {
  const l = arch[0], r = arch[arch.length - 1], n = f.dir(0, 0, 1), q = (s0: number, s1: number, h0: number, h1: number) => { const k = Math.max(1, Math.round((h1 - h0) / step)); for (let i = 0; i < k; i++) { const p = h0 + ((h1 - h0) * i) / k, e = h0 + ((h1 - h0) * (i + 1)) / k; g.quad(f.p(s0, p, d), f.p(s1, p, d), f.p(s1, e, d), f.p(s0, e, d), n, wall, [[s0 / 2, p / 2], [s1 / 2, p / 2], [s1 / 2, e / 2], [s0 / 2, e / 2]], i || p > 0.5 ? 1 : [0.7, 0.7, 1, 1]); } };
  if (l[0] - a > 0.02) q(a, l[0], y0, y1); if (b - r[0] > 0.02) q(r[0], b, y0, y1);
  const uv = (p: P2): P2 => [p[0] / scale, p[1] / scale];
  for (let k = 0; k + 1 < arch.length; k++) { const p = arch[k], e = arch[k + 1], tp: P2 = [p[0], y1], te: P2 = [e[0], y1]; g.quad(f.p(p[0], p[1], d), f.p(e[0], e[1], d), f.p(te[0], y1, d), f.p(tp[0], y1, d), n, corner, [uv(p), uv(e), uv(te), uv(tp)]); }
  if (rim > 0) moulding(g, f, [[l[0], y0], ...arch, [r[0], y0]], d + rim * 0.25, rim);
}
/** a flat white band round an outline, outside it */
function moulding(g: Geo, f: Frame, pts: P2[], d: number, w: number, mat: number = MARBLE): void {
  const n = f.dir(0, 0, 1), out = pts.map((p, i): P2 => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], x = -(b[1] - a[1]), y = b[0] - a[0], l = Math.hypot(x, y) || 1; return [p[0] + (x / l) * w, p[1] + (y / l) * w]; });
  for (let k = 0; k + 1 < pts.length; k++) g.quad(f.p(...pts[k], d), f.p(...pts[k + 1], d), f.p(...out[k + 1], d), f.p(...out[k], d), n, mat, [half(pts[k]), half(pts[k + 1]), half(out[k + 1]), half(out[k])]);
}
/** a picture frame of flat bands: outer edge a..b, y0..y1, each w wide */
function framed(g: Geo, f: Frame, a: number, b: number, y0: number, y1: number, w: number, d: number, mat: number, scale = 2, foot = false): void {
  const n = f.dir(0, 0, 1), q = (s0: number, s1: number, h0: number, h1: number, up: boolean) => g.quad(f.p(s0, h0, d), f.p(s1, h0, d), f.p(s1, h1, d), f.p(s0, h1, d), n, mat, up ? [[h0 / scale, s0 / scale], [h0 / scale, s1 / scale], [h1 / scale, s1 / scale], [h1 / scale, s0 / scale]] : [[s0 / scale, h0 / scale], [s1 / scale, h0 / scale], [s1 / scale, h1 / scale], [s0 / scale, h1 / scale]]);
  q(a, a + w, y0, y1, true); q(b - w, b, y0, y1, true); q(a + w, b - w, y1 - w, y1, false); if (foot) q(a + w, b - w, y0, y0 + w, false);
}
/** a deep arched bay: sides and vault splay in to a smaller back wall, with a doorway of pierced marble in it */
function iwan(g: Geo, f: Frame, y0: number, arch: P2[], d: number, deep: number, wall: number, dark: number): void {
  const pts: P2[] = [[arch[0][0], y0], ...arch, [arch[arch.length - 1][0], y0]], c = (arch[0][0] + arch[arch.length - 1][0]) / 2, w = arch[arch.length - 1][0] - arch[0][0], top = Math.max(...arch.map((p) => p[1]));
  const inn = (p: P2): P2 => [c + (p[0] - c) * 0.6, y0 + (p[1] - y0) * 0.8];
  for (let k = 0; k + 1 < pts.length; k++) {
    const p = pts[k], q = pts[k + 1], a = inn(p), b = inn(q), x = q[1] - p[1], y = -(q[0] - p[0]), l = Math.hypot(x, y) || 1, lit = x / l > 0.6 || x / l < -0.6 ? 0.85 : 0.6;
    g.quad(f.p(p[0], p[1], d), f.p(q[0], q[1], d), f.p(b[0], b[1], d - deep), f.p(a[0], a[1], d - deep), f.dir(x / l, y / l, 0.5), wall, [half(p), half(q), half(b), half(a)], [lit, lit, dark, dark]);
  }
  const back = pts.map(inn), mid: P2 = [c, y0 + (top - y0) * 0.4], n = f.dir(0, 0, 1);
  for (let k = 0; k + 1 < back.length; k++) g.tri(f.p(mid[0], mid[1], d - deep), f.p(back[k][0], back[k][1], d - deep), f.p(back[k + 1][0], back[k + 1][1], d - deep), n, wall, [half(mid), half(back[k]), half(back[k + 1])], dark);
  const dw = w * 0.2, dh = (top - y0) * 0.42; g.quad(f.p(c - dw, y0, d - deep + 0.1), f.p(c + dw, y0, d - deep + 0.1), f.p(c + dw, y0 + dh, d - deep + 0.1), f.p(c - dw, y0 + dh, d - deep + 0.1), n, JALI, FIT, dark);
}
/** a row of little pointed battlements, as along every Mughal parapet */
function kangura(g: Geo, f: Frame, a: number, b: number, y: number, h: number, w: number, d: number, mat: number): void {
  const n = Math.max(1, Math.round((b - a) / w)), p = (b - a) / n, nn = f.dir(0, 0, 1), bk = f.dir(0, 0, -1);
  for (let k = 0; k < n; k++) {
    const s = a + p * (k + 0.5), e = p * 0.42, uv: UV = [[0, 0], [e, 0], [e, h / 4], [0, h / 4]];
    for (const [z, nm] of [[d, nn], [d - 0.12, bk]] as [number, V3][]) { g.quad(f.p(s - e, y, z), f.p(s + e, y, z), f.p(s + e, y + h * 0.55, z), f.p(s - e, y + h * 0.55, z), nm, mat, uv); g.tri(f.p(s - e, y + h * 0.55, z), f.p(s + e, y + h * 0.55, z), f.p(s, y + h, z), nm, mat, [[0, 0], [e, 0], [e / 2, h / 4]]); }
  }
}

// ---------------------------------------------------------------- the great gate

/** Red sandstone lined with marble: a deep arch in a tall frame, two storeys of niches either side, towers at the corners and a row of small domes above. */
function greatGate(g: Geo, m: LandmarkDef): void {
  const W = (m.r[2] - m.r[0]) / 2, H = m.h, z = -71.48, f = new Frame([0, 0, z], [-1, 0, 0], [0, 0, 1]), pw = 7.4, open = 3.96, deep = 8, top = H - 0.4;
  const arch = persian(0, open * 2, 7.6, 12.7, 9), out = 0.04;
  // the middle, standing a little proud: marble corners full of flowers over the arch, a band of inlay round it all
  archWall(g, f, -pw, pw, 0, top, arch, out, RED, INLAY, 2.6, 0.22);
  framed(g, f, -pw, pw, 0, top, 0.34, out + 0.02, MARBLE); framed(g, f, -pw + 0.62, pw - 0.62, 0, top - 0.62, 1.15, out + 0.03, INLAY, 1.4); framed(g, f, -pw + 2.05, pw - 2.05, 0, top - 2.05, 0.14, out + 0.03, MARBLE);
  for (const sg of [-1, 1]) f.box(g, sg * pw - 0.02, sg * pw + 0.02, 0, top, 0, out - 0.005, RED, { skip: 1 | 2 | 4 | 8 });
  // the way through, dim, with the garden bright at its end
  const pts: P2[] = [[-open, 0], ...arch, [open, 0]];
  for (let j = 0; j < 3; j++) for (let k = 0; k + 1 < pts.length; k++) {
    const p = pts[k], q = pts[k + 1], x = q[1] - p[1], y = -(q[0] - p[0]), l = Math.hypot(x, y) || 1, d0 = out - (deep * j) / 3, d1 = out - (deep * (j + 1)) / 3, sideWall = k === 0 || k === pts.length - 2;
    g.quad(f.p(p[0], p[1], d0), f.p(q[0], q[1], d0), f.p(q[0], q[1], d1), f.p(p[0], p[1], d1), f.dir(x / l, y / l, 0), sideWall ? RED : MARBLE, [[d0 / 2, p[1] / 2], [d0 / 2, q[1] / 2], [d1 / 2, q[1] / 2], [d1 / 2, p[1] / 2]], [[0.85, 0.85, 0.6, 0.6], [0.6, 0.6, 0.6, 0.6], [0.6, 0.6, 0.9, 0.9]][j]);
  }
  for (const sg of [-1, 1]) { const s = new Frame([sg * open, 0, z - 4], [0, 0, sg], [-sg, 0, 0]); for (const c of [-1.9, 1.4]) { g.quad(s.p(c - 1.1, 0.5, 0.03), s.p(c + 1.1, 0.5, 0.03), s.p(c + 1.1, 2.7, 0.03), s.p(c - 1.1, 2.7, 0.03), s.dir(0, 0, 1), DADO, FIT, 0.75); g.quad(s.p(c - 1.1, 3.2, 0.03), s.p(c + 1.1, 3.2, 0.03), s.p(c + 1.1, 5.6, 0.03), s.p(c - 1.1, 5.6, 0.03), s.dir(0, 0, 1), JALI, FIT, 0.7); } }
  g.quad([-open, 0.015, z + 0.1], [open, 0.015, z + 0.1], [open, 0.015, z - deep], [-open, 0.015, z - deep], [0, 1, 0], STARS, [[0, 0], [open, 0], [open, deep / 2], [0, deep / 2]], 0.75);
  // a low screen of pierced marble across the way
  for (let k = 0; k < 6; k++) { const s = -open + (open * 2 * (k + 0.5)) / 6, w = open / 6; f.box(g, s - w + 0.05, s + w - 0.05, 0.12, 1.0, -0.56, -0.5, JALI, { fit: true, skip: 16 | 32 | 4 | 8 }); }
  for (let k = 0; k <= 6; k++) { const s = -open + (open * 2 * k) / 6; f.box(g, s - 0.07, s + 0.07, 0, 1.14, -0.62, -0.44, MARBLE, { skip: 4 }); }
  f.box(g, -open, open, 1.0, 1.07, -0.58, -0.48, MARBLE, {}); f.box(g, -open, open, 0, 0.12, -0.6, -0.46, MARBLE, { skip: 4 });
  // either side: two storeys of niches in marble frames, over a carved dado
  for (const sg of [-1, 1]) {
    const c = sg * (pw + 1.9), a = Math.min(sg * pw, sg * (W - 2.2)), b = Math.max(sg * pw, sg * (W - 2.2));
    f.box(g, a - 0.4, b + 0.4, 0, top - 0.6, -2, 0, RED, { skip: 1 | 4 | 16 | 32, aoLow: 0.7 });
    g.quad(f.p(c - 0.8, 0.3, 0.03), f.p(c + 0.8, 0.3, 0.03), f.p(c + 0.8, 1.9, 0.03), f.p(c - 0.8, 1.9, 0.03), f.dir(0, 0, 1), DADO, FIT);
    for (const [y0, h] of [[2.3, 5.4], [8.7, 5.6]]) { niche(g, f, c, y0, 2.5, h, 0.03, RED); framed(g, f, c - 1.75, c + 1.75, y0 - 0.35, y0 + h + 0.55, 0.1, 0.03, MARBLE, 2, true); }
    f.box(g, a, b, 8.05, 8.2, 0, 0.1, MARBLE, { skip: 1 | 16 | 32 });
    kangura(g, f, a, b, top - 0.6, 0.8, 0.55, 0, RED);
    // the corner tower, eight-sided, lined in white, with a domed kiosk on it
    const x = -sg * (W - 1.1), tz = z - 1.42;
    turn(g, x, tz, [[1.45, 0], [1.45, 5.6]], 8, RED, Math.PI / 8); turn(g, x, tz, [[1.45, 5.6], [1.45, H]], 8, RED, Math.PI / 8);
    for (const y of [2.8, 5.6, 11.2, H]) turn(g, x, tz, [[1.45, y - 0.12], [1.62, y], [1.62, y + 0.12], [1.45, y + 0.24]], 8, MARBLE, Math.PI / 8);
    turn(g, x, tz, [[1.4, H], [1.95, H + 0.35], [1.95, H + 0.5], [1.4, H + 0.55]], 8, RED, Math.PI / 8);
    chhatri(g, x, H + 0.5, tz, 1.25, 1.9, RED, 8, 8);
  }
  // the cornice and the row of eleven small domes over the arch
  f.box(g, -pw - 0.1, pw + 0.1, top, top + 0.3, -1.4, out + 0.12, MARBLE, {});
  for (let k = 0; k < 11; k++) { const p = f.p(-pw + 0.7 + ((pw - 0.7) * 2 * k) / 10, 0, -0.5); cupola(g, p[0], top + 0.3, p[2], 0.5); }
  for (const sg of [-1, 1]) { const p = f.p(sg * (pw - 0.12), 0, -0.05); turn(g, p[0], p[2], [[0.24, top + 0.3], [0.2, top + 3.0], [0.34, top + 3.15], [0.12, top + 3.4], [0, top + 4.1]], 6, MARBLE); }
  // the garden wall running off to both sides, arcaded, with a kiosk at each end of the forecourt
  for (const sg of [-1, 1]) {
    const F = new Frame([sg * 27.5, 0, -71.46], [-1, 0, 0], [0, 0, 1]), L = 13.4;
    F.box(g, -L, L, 8, 8.35, -1.0, 0.06, MARBLE, {}); kangura(g, F, -L, L, 8.35, 0.7, 0.62, -0.1, RED);
    for (let k = 0; k < 8; k++) { const s = -L + (2 * L * (k + 0.5)) / 8; blindArch(g, F, s, 4.0, 2.3, 6.2, 7.3, 0.02, RED, 0.5, 0.1, 5); }
    chhatri(g, sg * 39.8, 8.35, -72.4, 1.3, 1.9, RED, 8, 8);
  }
}

/** a flat arched niche: a dim field, a marble moulding, a window of pierced marble low in it */
function niche(g: Geo, f: Frame, c: number, y0: number, w: number, h: number, d: number, mat: number, n = 5, dark = 0.55): void {
  const arch = persian(c, w, y0 + h * 0.66, y0 + h, n), pts: P2[] = [[c - w / 2, y0], ...arch, [c + w / 2, y0]], mid: P2 = [c, y0 + h * 0.45], nn = f.dir(0, 0, 1);
  for (let k = 0; k + 1 < pts.length; k++) g.tri(f.p(...mid, d), f.p(...pts[k], d), f.p(...pts[k + 1], d), nn, mat, [half(mid), half(pts[k]), half(pts[k + 1])], dark * (pts[k][1] > y0 + h * 0.7 ? 1.25 : 1));
  g.tri(f.p(...mid, d), f.p(c - w / 2, y0, d), f.p(c + w / 2, y0, d), nn, mat, [half(mid), [0, 0], [w / 2, 0]], dark);
  g.quad(f.p(c - w * 0.32, y0 + 0.02 * h, d * 1.6), f.p(c + w * 0.32, y0 + 0.02 * h, d * 1.6), f.p(c + w * 0.32, y0 + h * 0.52, d * 1.6), f.p(c - w * 0.32, y0 + h * 0.52, d * 1.6), nn, JALI, FIT, 0.8);
  moulding(g, f, pts, d * 1.9, w * 0.045);
}

// ---------------------------------------------------------------- the garden and the tomb

/** Lawns quartered by water: the long pool to the tomb between its paths, rows of cypress, trees thick at the sides. */
function garden(g: Geo): void {
  const y = 0.0, z0 = -72.6, z1 = -330, quad = (a: number, b: number, c: number, d: number, h: number, mat: number, k = 0.5, ao = 1) => g.quad([a, h, b], [c, h, b], [c, h, d], [a, h, d], [0, 1, 0], mat, [[a * k, b * k], [c * k, b * k], [c * k, d * k], [a * k, d * k]], ao);
  for (let k = 0; k < 6; k++) { const a = z0 + ((z1 - z0) * k) / 6, b = z0 + ((z1 - z0) * (k + 1)) / 6; for (const [p, q] of [[-190, -10], [10, 190]]) quad(p, a, q, b, y, Mat.Hedge, 0.25); quad(-10, a, 10, b, y - 0.02, Mat.Trim); }
  const p0 = -86, p1 = -176;
  for (const sg of [-1, 1]) { quad(Math.min(sg * 5.6, sg * 9), p0, Math.max(sg * 5.6, sg * 9), p1, y + 0.05, Mat.Hedge, 0.25); quad(Math.min(sg * 2.4, sg * 2.9), p0, Math.max(sg * 2.4, sg * 2.9), p1, y + 0.12, MARBLE); }
  quad(-2.4, p0, 2.4, p1, y + 0.04, Mat.Sign);
  // the raised marble tank half way along
  quad(-7, -128, 7, -140, y + 0.3, MARBLE); quad(-4.6, -129.5, 4.6, -138.5, y + 0.34, Mat.Sign);
  for (const sg of [-1, 1]) for (let k = 0; k < 14; k++) { const z = p0 - 2 - k * 6.4; if (z < -126 && z > -142) continue; turn(g, sg * 7.3, z, [[0.5, 0.05], [1.0, 1.4], [0.8, 3.6], [0, 6.6]], 5, Mat.Hedge, k); }
  let s = 1; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < 19; k++) { const sg = k % 2 ? 1 : -1, x = sg * (17 + R() * 75), z = -92 - R() * 84, r = 4.0 + R() * 3.0, h = 3 + R() * 3.5; R(); round(g, x, z, [[r * 0.72, h * 0.4], [r, h], [r * 0.7, h + r * 0.74], [0, h + r * 1.06]], 7, Mat.Hedge); }
}

/** The tomb: a marble plinth with a minaret at each corner, the great cube with its corners cut, four kiosks and the dome. Its north side is never seen, so it isn't drawn. */
function taj(g: Geo, cx: number, cz: number): void {
  const P = 47.7, Y = 6.6, B = 28.5, cut = 9.2, wall = Y + 27, pish = Y + 32;
  const S = new Frame([cx, 0, cz + P], [-1, 0, 0], [0, 0, 1]), E = new Frame([cx + P, 0, cz], [0, 0, 1], [1, 0, 0]), V = new Frame([cx - P, 0, cz], [0, 0, -1], [-1, 0, 0]);
  // the sandstone terrace under it, and the plinth with its blind arches
  const T = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]); T.box(g, -150, 150, 0, 1.3, -60, 56, RED, { skip: 1 | 4 });
  for (const f of [S, E, V]) { f.box(g, -P, P, 1.3, Y, -1, 0, MARBLE, { skip: 1 | 4 | 8 | 16 | 32, aoLow: 0.8 }); f.box(g, -P - 0.3, P + 0.3, Y - 0.5, Y, 0, 0.35, MARBLE, { skip: 1 }); if (f === S) for (let k = 0; k < 19; k++) recess(g, f, -P + (2 * P * (k + 0.5)) / 19, 1.7, 3.4, 3.8); }
  g.quad([cx - P, Y, cz + P], [cx + P, Y, cz + P], [cx + P, Y, cz - P], [cx - P, Y, cz - P], [0, 1, 0], MARBLE, [[0, 0], [P, 0], [P, P], [0, P]]);
  // the four sides, each a tall framed arch between two storeys of smaller ones, and the cut corners
  const side = B - cut, faces: [Frame, boolean][] = [[new Frame([cx, 0, cz + B], [-1, 0, 0], [0, 0, 1]), true], [new Frame([cx + B, 0, cz], [0, 0, 1], [1, 0, 0]), true], [new Frame([cx - B, 0, cz], [0, 0, -1], [-1, 0, 0]), true]];
  const r2 = Math.SQRT1_2, mid = B - cut / 2;
  for (const sg of [-1, 1]) faces.push([new Frame([cx + sg * mid, 0, cz + mid], [-r2, 0, sg * r2], [sg * r2, 0, r2]), false]);
  for (const [f, main] of faces) {
    const w = main ? side : cut * r2, k = main ? 9.7 : 0, nn = f.dir(0, 0, 1);
    if (main) {
      const arch = persian(0, 13.2, Y + 16.5, Y + 25.5, 9), o = 0.9;
      archWall(g, f, -k, k, Y, pish, arch, o, MARBLE, INLAY, 9, 0.5, 9); iwan(g, f, Y, arch, o, 7, MARBLE, 0.5);
      framed(g, f, -k + 0.5, k - 0.5, Y, pish - 0.7, 1.7, o + 0.06, INLAY, 5); moulding(g, f, [[-k, Y], [-k, pish], [k, pish], [k, Y]], o + 0.05, -0.35);
      f.box(g, -k, k, Y, pish, -3, o, MARBLE, { skip: 1 | 2 | 4 }); f.box(g, -k - 0.2, k + 0.2, pish, pish + 0.5, -3, o + 0.25, MARBLE, {}); kangura(g, f, -k, k, pish + 0.5, 1.3, 1.1, o, MARBLE);
      for (const sg of [-1, 1]) spire(g, f.p(sg * k, 0, o - 0.3), Y, pish + 5);
    }
    for (const [a, b] of main ? [[-w, -k], [k, w]] : [[-w, w]]) {
      f.box(g, a, b, Y, wall, -2, 0, MARBLE, { skip: 1 | 4 | 8 | 16 | 32 }); const c = (a + b) / 2, q = Math.min(6.4, (b - a) * 0.66);
      for (const [y0, h] of [[Y + 0.8, 11.2], [Y + 14.2, 11.2]]) { niche(g, f, c, y0, q, h, 0.08, MARBLE, 5, 0.6); framed(g, f, c - q / 2 - 1.05, c + q / 2 + 1.05, y0 - 0.5, y0 + h + 1.1, 0.42, 0.08, INLAY, 5); }
      g.quad(f.p(a, wall, 0.2), f.p(b, wall, 0.2), f.p(b, wall + 0.4, 0.2), f.p(a, wall + 0.4, 0.2), nn, MARBLE, FIT); kangura(g, f, a, b, wall + 0.4, 1.2, 1.1, 0, MARBLE);
      for (const e of [a, b]) if (!main) spire(g, f.p(e, 0, 0), Y, wall + 4.4);
    }
  }
  T.box(g, -B + 5, B - 5, wall - 0.2, wall + 0.1, -B + 5, B - 5, MARBLE, { skip: 4 });
  // the kiosks, the drum with its band of flowers, and the dome swelling out over it to its lotus and finial
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) kiosk(g, cx + sx * 15.6, cz + sz * 15.6, wall, 4.4);
  const y = wall, n = 28;
  round(g, cx, cz, [[13.0, y], [13.0, y + 7.6]], n, MARBLE); turn(g, cx, cz, [[13.0, y + 7.6], [13.7, y + 8.2], [13.7, y + 8.8], [13.1, y + 9.4]], n, MARBLE);
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, q = (t: number, h: number): V3 => [cx + Math.cos(t) * 13.06, h, cz + Math.sin(t) * 13.06]; if (Math.sin((a + b) / 2) > -0.4) g.quad(q(a, y + 5.3), q(b, y + 5.3), q(b, y + 7.3), q(a, y + 7.3), [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)], INLAY, [[k * 0.6, 0.3], [k * 0.6 + 0.6, 0.3], [k * 0.6 + 0.6, 0.7], [k * 0.6, 0.7]]); }
  const D: P2[] = [[13.1, 0], [14.1, 2.6], [14.55, 5.6], [14.3, 8.6], [13.2, 11.8], [11.2, 14.9], [8.4, 17.7], [5.2, 20], [2.4, 21.6]];
  round(g, cx, cz, D.map(([r, h]): P2 => [r, y + 9.4 + h]), n, MARBLE);
  const t = y + 31; turn(g, cx, cz, [[2.4, t], [4.0, t - 0.5], [3.1, t + 0.8], [1.0, t + 2.0], [0.35, t + 2.6]], 12, MARBLE);
  turn(g, cx, cz, [[0.35, t + 2.6], [1.0, t + 3.5], [0.35, t + 4.4], [0.75, t + 5.2], [0.25, t + 6.0], [0.2, t + 8], [0, t + 9.6]], 8, Mat.Lamp);
  // the minarets: three stages, a balcony at the head of each, a kiosk at the top
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const x = cx + sx * (P - 3.4), z = cz + sz * (P - 3.4), nS = 11;
    turn(g, x, z, [[3.3, Y], [3.3, Y + 1.2]], 8, MARBLE); round(g, x, z, [[2.9, Y + 1.2], [2.6, Y + 12]], nS, MARBLE); round(g, x, z, [[2.45, Y + 12.8], [2.2, Y + 23.4]], nS, MARBLE); round(g, x, z, [[2.1, Y + 24.2], [1.85, Y + 33.4]], nS, MARBLE);
    for (const [h, r] of [[12, 2.6], [23.4, 2.2], [33.4, 1.85]]) turn(g, x, z, [[r, Y + h - 1.1], [r + 1.15, Y + h], [r + 1.15, Y + h + 0.8], [r - 0.1, Y + h + 0.8]], nS, MARBLE);
    kiosk(g, x, z, Y + 34.2, 1.75);
  }
}
/** Round, not faceted: turn() with light that runs smoothly round it and up it, for the great dome and the minarets. */
function round(g: Geo, cx: number, cz: number, prof: readonly P2[], n: number, mat: number): void {
  const v0 = g.pos.length / 3; turn(g, cx, cz, prof, n, mat);
  const slope = prof.map((_, i): V3 => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)]; return norm([b[1] - a[1], a[0] - b[0], 0]); });
  for (let v = v0; v < g.pos.length / 3; v++) {
    const x = g.pos[v * 3] - cx, y = g.pos[v * 3 + 1], z = g.pos[v * 3 + 2] - cz, l = Math.hypot(x, z) || 1;
    let k = 0; for (let i = 1; i < prof.length; i++) if (Math.abs(prof[i][1] - y) + Math.abs(prof[i][0] - l) < Math.abs(prof[k][1] - y) + Math.abs(prof[k][0] - l)) k = i;
    g.nor[v * 3] = (x / l) * slope[k][0]; g.nor[v * 3 + 1] = slope[k][1]; g.nor[v * 3 + 2] = (z / l) * slope[k][0];
  }
}
/** the smallest of the domed kiosks, one of a row along a parapet */
function cupola(g: Geo, x: number, y: number, z: number, r: number): void {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) turn(g, x + sx * r * 0.62, z + sz * r * 0.62, [[0.075, y], [0.06, y + 1.1]], 3, MARBLE, sx + sz);
  turn(g, x, z, [[r * 0.3, y + 1.06], [r * 1.5, y + 1.0], [r * 1.02, y + 1.2]], 6, RED); turn(g, x, z, [[r, y + 1.18], [r * 1.05, y + 1.4], [r * 0.7, y + 1.72], [0, y + 1.95]], 8, MARBLE); turn(g, x, z, [[0.05, y + 1.9], [0, y + 2.3]], 4, Mat.Lamp);
}
/** a plain sunk arch, for walls seen from far off */
function recess(g: Geo, f: Frame, c: number, y0: number, w: number, h: number): void {
  const pts: P2[] = [[c - w / 2, y0], ...persian(c, w, y0 + h * 0.6, y0 + h, 3), [c + w / 2, y0]], mid: P2 = [c, y0 + h * 0.4]; for (let k = 0; k + 1 < pts.length; k++) g.tri(f.p(...mid, 0.05), f.p(...pts[k], 0.05), f.p(...pts[k + 1], 0.05), f.dir(0, 0, 1), MARBLE, [half(mid), half(pts[k]), half(pts[k + 1])], 0.72); g.tri(f.p(...mid, 0.05), f.p(...pts[0], 0.05), f.p(...pts[pts.length - 1], 0.05), f.dir(0, 0, 1), MARBLE, [half(mid), half(pts[0]), half(pts[pts.length - 1])], 0.72);
}
/** a slim shaft up the edge of a wall, with a bud on top */
function spire(g: Geo, p: V3, y0: number, y1: number): void { turn(g, p[0], p[2], [[0.55, y0], [0.42, y1 - 1.6], [0.72, y1 - 1.2], [0.3, y1 - 0.5], [0, y1 + 0.8]], 6, MARBLE); }
/** one of the tomb's domed kiosks */
function kiosk(g: Geo, x: number, z: number, y: number, r: number): void {
  const h = r * 1.35; for (let k = 0; k < 8; k++) { const a = ((k + 0.5) / 8) * Math.PI * 2; turn(g, x + Math.cos(a) * r * 0.84, z + Math.sin(a) * r * 0.84, [[r * 0.11, y], [r * 0.09, y + h]], 4, MARBLE, a); }
  turn(g, x, z, [[r * 0.94, y + h * 0.8], [r * 0.94, y + h], [r * 1.35, y + h - r * 0.04], [r * 1.32, y + h + r * 0.08], [r * 0.9, y + h + r * 0.24], [r * 0.9, y + h + r * 0.42]], 8, MARBLE, Math.PI / 8);
  round(g, x, z, dome(r * 0.9, y + h + r * 0.42, r * 1.3), 12, MARBLE); finial(g, x, z, y + h + r * 1.7, r * 0.55);
}

// ---------------------------------------------------------------- the forecourt's own pieces

/** the front of an arcade: slim faceted pillars, cusped arches between them, a deep eave and a parapet of inlaid stars */
function dalan(g: Geo, m: LandmarkDef): void {
  const P = dalanPillars(m), cx = (m.r[0] + m.r[2]) / 2, out = cx < 0 ? 1 : -1, h = DALAN_PILLAR / 2, z0 = m.r[1], z1 = m.r[3], f = new Frame([cx, 0, (z0 + z1) / 2], [0, 0, -out], [out, 0, 0]), b = new Frame([cx, 0, (z0 + z1) / 2], [0, 0, out], [-out, 0, 0]), L = (z1 - z0) / 2, top = 4.55;
  for (const p of P) {
    const z = (p[1] + p[3]) / 2, F = new Frame([cx, 0, z], [1, 0, 0], [0, 0, 1]), q = Math.PI / 4, c = 1 / Math.cos(Math.PI / 8);
    F.box(g, -h - 0.05, h + 0.05, 0, 0.34, -h - 0.05, h + 0.05, RED, { skip: 4, aoLow: 0.65 }); F.box(g, -h, h, 0.34, 0.5, -h, h, MARBLE, { skip: 4 });
    turn(g, cx, z, [[0.24 * c, 0.5], [0.2 * c, 2.42]], 8, RED, q / 2); turn(g, cx, z, [[0.24 * c, 0.5], [0.3 * c, 0.62], [0.22 * c, 0.86]], 8, RED, q / 2);
    turn(g, cx, z, [[0.2 * c, 2.3], [0.27 * c, 2.36], [0.27 * c, 2.42], [0.22 * c, 2.48]], 8, MARBLE, q / 2); F.box(g, -h, h, 2.6, 2.82, -h, h, RED, {}); turn(g, cx, z, [[0.21, 2.44], [h * 1.35, 2.62]], 4, RED, q);
  }
  for (let k = 0; k + 1 < P.length; k++) {
    const a = P[k][3], e = P[k + 1][1], mid = (a + e) / 2 - (z0 + z1) / 2, span = e - a;
    for (const fr of [f, b]) {
      const c = fr.t[2] > 0 ? mid : -mid, arch = cusps(c, span, 2.82, 3.86, 7, 3);
      archWall(g, fr, c - span / 2 - DALAN_PILLAR / 2, c + span / 2 + DALAN_PILLAR / 2, 2.82, top, arch, h - 0.02, RED, RED, 2, 0);
      moulding(g, fr, arch, h, 0.09);
      if (fr === f) { for (const sg of [-1, 1]) { const x = c + sg * (span / 2 - 0.42), y = 3.98, r = 0.24; g.quad(fr.p(x - r, y - r, h), fr.p(x + r, y - r, h), fr.p(x + r, y + r, h), fr.p(x - r, y + r, h), fr.dir(0, 0, 1), STARS, [[0.02, 0.02], [0.48, 0.02], [0.48, 0.48], [0.02, 0.48]]); } }
      else for (let i = 0; i + 1 < arch.length; i++) { const p = arch[i], q = arch[i + 1], x = q[1] - p[1], y = -(q[0] - p[0]), l = Math.hypot(x, y) || 1; g.quad(fr.p(p[0], p[1], h - 0.02), fr.p(q[0], q[1], h - 0.02), fr.p(q[0], q[1], -h + 0.02), fr.p(p[0], p[1], -h + 0.02), fr.dir(x / l, y / l, 0), RED, [[0, 0], [0.1, 0], [0.1, 0.28], [0, 0.28]], 0.6); }
    }
  }
  // the eave, then the parapet: a row of stars between white lines, small battlements over it
  chhajja(g, f, -L, L, top + 0.32, 0.95, RED, true);
  f.box(g, -L, L, top, top + 1.5, -h, h, RED, { skip: 4 | 8 }); f.box(g, -L - 0.02, L + 0.02, top + 0.42, top + 0.48, h - 0.02, h + 0.03, MARBLE, { skip: 1 | 16 | 32 }); f.box(g, -L - 0.02, L + 0.02, top + 1.34, top + 1.5, -h - 0.04, h + 0.06, MARBLE, {});
  { const n = Math.round((2 * L) / 0.8), w = (2 * L) / n; for (let k = 0; k < n; k++) { const s = -L + w * k; g.quad(f.p(s, top + 0.52, h + 0.012), f.p(s + w, top + 0.52, h + 0.012), f.p(s + w, top + 1.3, h + 0.012), f.p(s, top + 1.3, h + 0.012), f.dir(0, 0, 1), STARS, [[k * 0.5, 0], [k * 0.5 + 0.5, 0], [k * 0.5 + 0.5, 0.5], [k * 0.5, 0.5]]); } }
  kangura(g, f, -L, L, top + 1.5, 0.42, 0.42, h - 0.1, RED);
  for (const s of [-L + 0.5, L - 0.5]) { const p = f.p(s, 0, -0.35); chhatri(g, p[0], top + 1.5, p[2], 0.62, 1.0, RED, 4, 8); }
}

/** a screen of pierced marble in a sandstone frame, panel after panel, a bud on every post */
function parda(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, L = (x1 - x0) / 2, hd = (z1 - z0) / 2, n = Math.max(1, Math.round((2 * L) / 1.9)), w = (2 * L) / n, H = m.h, o: V3 = [(x0 + x1) / 2, 0, (z0 + z1) / 2];
  for (const sg of [-1, 1]) {
    const f = new Frame(o, [sg, 0, 0], [0, 0, sg]);
    f.box(g, -L, L, 0, 0.36, 0, hd, RED, { skip: 1 | 4, aoLow: 0.65 }); f.box(g, -L, L, 0.36, 0.42, 0, hd + 0.02, MARBLE, { skip: 1 });
    for (let k = 0; k < n; k++) { const s = -L + w * (k + 0.5), q = w / 2 - 0.1; g.quad(f.p(s - q, 0.42, hd - 0.12), f.p(s + q, 0.42, hd - 0.12), f.p(s + q, H - 0.2, hd - 0.12), f.p(s - q, H - 0.2, hd - 0.12), f.dir(0, 0, 1), JALI, FIT); }
    for (let k = 0; k <= n; k++) { const s = -L + w * k, a = Math.max(-L, s - 0.12), e = Math.min(L, s + 0.12); f.box(g, a, e, 0.42, H - 0.2, 0, hd - 0.02, RED, { skip: 1 | 4 | 8 }); f.box(g, (a + e) / 2 - 0.025, (a + e) / 2 + 0.025, 0.55, H - 0.32, hd - 0.02, hd - 0.005, MARBLE, { skip: 1 | 4 | 8 }); }
  }
  const F = new Frame(o, [1, 0, 0], [0, 0, 1]); F.box(g, -L - 0.05, L + 0.05, H - 0.2, H, -hd - 0.05, hd + 0.05, MARBLE, {});
  for (const s of [-L, L]) F.box(g, s - 0.01, s + 0.01, 0, H - 0.2, -hd + 0.02, hd - 0.02, RED, { skip: 1 | 2 | 4 | 8 });
  for (let k = 0; k <= n; k++) { const s = Math.max(-L + 0.14, Math.min(L - 0.14, -L + w * k)), p = F.p(s, 0, 0); turn(g, p[0], p[2], [[0.09, H], [0.15, H + 0.12], [0.05, H + 0.26], [0, H + 0.36]], 6, MARBLE); }
}

/** the low platform in the middle of the forecourt, and the paths of inlaid stone that meet at it */
function chabutra(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, H = m.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  const flat = (a: number, b: number, c: number, d: number, y: number, mat: number, k = 0.5) => g.quad([a, y, b], [c, y, b], [c, y, d], [a, y, d], [0, 1, 0], mat, [[a * k, b * k], [c * k, b * k], [c * k, d * k], [a * k, d * k]]);
  flat(x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5, H + 0.012, STARS, 1 / 2.5);
  for (const [a, b, c, d] of [[x0, z0, x1, z0 + 0.3], [x0, z1 - 0.3, x1, z1], [x0, z0 + 0.3, x0 + 0.3, z1 - 0.3], [x1 - 0.3, z0 + 0.3, x1, z1 - 0.3]]) flat(a, b, c, d, H + 0.014, MARBLE);
  for (const [ox, oz, n3, w] of [[x0, cz, [-1, 0, 0], hz], [x1, cz, [1, 0, 0], hz], [cx, z0, [0, 0, -1], hx], [cx, z1, [0, 0, 1], hx]] as [number, number, V3, number][]) {
    const f = new Frame([ox, 0, oz], [n3[2], 0, -n3[0]], n3), n = Math.round((2 * w) / 1.0), p = (2 * w) / n;
    f.box(g, -w - 0.05, w + 0.05, H - 0.1, H, -0.02, 0.06, MARBLE, { skip: 1 | 16 | 32 });
    for (let k = 0; k < n; k++) { const s = -w + p * (k + 0.5), q = Math.min(p / 2 - 0.05, 0.43), at = f.p(s, 0, 0.5); if (Math.abs(at[0] - cx) < 1.7 + q && Math.abs(n3[2]) > 0.5) continue; g.quad(f.p(s - q, 0.1, 0.02), f.p(s + q, 0.1, 0.02), f.p(s + q, 0.96, 0.02), f.p(s - q, 0.96, 0.02), f.dir(0, 0, 1), DADO, FIT, [0.75, 0.75, 1, 1]); }
  }
  // the paths: north to the screen, south to the gate, bands of stars between marble kerbs laid flush
  for (const [a, b] of [[z1 + 1.9, 28.6], [-17, z0 - 1.9]]) { flat(cx - 0.9, a, cx + 0.9, b, 0.012, STARS, 1 / 2.4); for (const sg of [-1, 1]) flat(cx + sg * 1.0 - 0.1, a, cx + sg * 1.0 + 0.1, b, 0.014, MARBLE); }
}

/** the open edge of the drum house: stars along the slab between marble lines, an eave under it, */
function naubat(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1] = m.r, L = (x1 - x0) / 2, H = m.h, f = new Frame([(x0 + x1) / 2, 0, z0], [-1, 0, 0], [0, 0, -1]), n = Math.round((2 * L) / 0.36), w = (2 * L) / n;
  for (let k = 0; k < n; k++) g.quad(f.p(-L + w * k, H - 0.32, 0.03), f.p(-L + w * (k + 1), H - 0.32, 0.03), f.p(-L + w * (k + 1), H - 0.04, 0.03), f.p(-L + w * k, H - 0.04, 0.03), f.dir(0, 0, 1), STARS, [[k * 0.5, 0], [k * 0.5 + 0.5, 0], [k * 0.5 + 0.5, 0.5], [k * 0.5, 0.5]]);
  f.box(g, -L, L, H - 0.05, H + 0.02, -0.3, 0.06, MARBLE, { skip: 4 }); f.box(g, -L, L, H - 0.36, H - 0.32, 0, 0.05, MARBLE, { skip: 1 }); chhajja(g, f, -L, L, H - 0.36, 0.6, RED);
}

/** a tonga, the two-wheeled carriage of the old town, its shafts down and no horse in them */
function tonga(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, w = (x1 - x0) / 2, H = m.h, za = z0 + 0.2, zb = z1 - 1.2, F = new Frame([cx, 0, 0], [1, 0, 0], [0, 0, 1]), WOOD = Mat.Plank, GREEN = Mat.Accent;
  F.box(g, -w + 0.2, w - 0.2, 0.72, 0.84, za, zb, WOOD, {}); F.box(g, -w + 0.2, w - 0.2, 0.84, 1.12, za, zb, GREEN, { skip: 4 }); F.box(g, -w + 0.24, w - 0.24, 1.12, 1.24, za + 0.05, zb - 0.05, Mat.Awning, { skip: 4 }); F.box(g, -w + 0.22, w - 0.22, 1.24, 1.55, (za + zb) / 2 - 0.08, (za + zb) / 2 + 0.08, Mat.Awning, { skip: 4 });
  for (const sx of [-1, 1]) for (const z of [za + 0.06, zb - 0.06]) F.box(g, sx * (w - 0.26) - 0.03, sx * (w - 0.26) + 0.03, 1.1, H - 0.16, z - 0.03, z + 0.03, WOOD, { skip: 4 | 8 });
  const roof: P2[] = [[-w + 0.12, H - 0.26], [-w * 0.55, H - 0.08], [0, H], [w * 0.55, H - 0.08], [w - 0.12, H - 0.26]];
  for (let k = 0; k + 1 < roof.length; k++) { const [a, ya] = roof[k], [b, yb] = roof[k + 1], n3 = norm([ya - yb, b - a, 0]); g.quad([cx + a, ya, za - 0.12], [cx + b, yb, za - 0.12], [cx + b, yb, zb + 0.12], [cx + a, ya, zb + 0.12], n3, Mat.Awning, [[a, 0], [b, 0], [b, 1], [a, 1]]); g.quad([cx + a, ya - 0.04, za - 0.12], [cx + b, yb - 0.04, za - 0.12], [cx + b, yb - 0.04, zb + 0.12], [cx + a, ya - 0.04, zb + 0.12], [-n3[0], -n3[1], 0], WOOD, [[a, 0], [b, 0], [b, 1], [a, 1]], 0.5); }
  for (const z of [za - 0.12, zb + 0.12]) { const sg = z > zb ? 1 : -1; for (let k = 0; k + 1 < roof.length; k++) g.quad([cx + roof[k][0], roof[k][1], z], [cx + roof[k + 1][0], roof[k + 1][1], z], [cx + roof[k + 1][0], H - 0.42, z], [cx + roof[k][0], H - 0.42, z], [0, 0, sg], Mat.Lamp, [[0, 0], [0.2, 0], [0.2, 0.1], [0, 0.1]]); }
  // the shafts, resting on the ground in front
  for (const sx of [-0.42, 0.42]) { const q = (z: number, y: number, d: number): V3 => [cx + sx + d, y, z]; g.quad(q(zb, 0.82, -0.04), q(zb, 0.82, 0.04), q(z1, 0.1, 0.04), q(z1, 0.1, -0.04), norm([0, 1, 0.6]), WOOD, [[0, 0], [0.1, 0], [0.1, 0.7], [0, 0.7]]); for (const s of [-1, 1]) g.quad(q(zb, 0.74, s * 0.04), q(zb, 0.82, s * 0.04), q(z1, 0.1, s * 0.04), q(z1, 0.02, s * 0.04), [s, 0, 0], WOOD, [[0, 0], [0, 0.1], [0.7, 0.1], [0.7, 0]]); }
  // two tall wheels
  const zc = (za + zb) / 2, r = 0.72, n = 18; for (const sx of [-1, 1]) {
    const x = cx + sx * (w - 0.1), q = (t: number, rr: number, d: number): V3 => [x + d, r + Math.sin(t) * rr, zc + Math.cos(t) * rr];
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, am = (a + b) / 2; for (const s of [-1, 1]) g.quad(q(a, r - 0.1, s * 0.04), q(b, r - 0.1, s * 0.04), q(b, r, s * 0.04), q(a, r, s * 0.04), [s, 0, 0], Mat.Range, [[0, 0], [0.12, 0], [0.12, 0.05], [0, 0.05]]); g.quad(q(a, r, -0.04), q(b, r, -0.04), q(b, r, 0.04), q(a, r, 0.04), [0, Math.sin(am), Math.cos(am)], Mat.Metal, [[0, 0], [0.12, 0], [0.12, 0.05], [0, 0.05]], 0.6); g.quad(q(a, r - 0.1, -0.04), q(b, r - 0.1, -0.04), q(b, r - 0.1, 0.04), q(a, r - 0.1, 0.04), [0, -Math.sin(am), -Math.cos(am)], WOOD, [[0, 0], [0.12, 0], [0.12, 0.05], [0, 0.05]], 0.6); }
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, c = Math.cos(a) * 0.028, s2 = Math.sin(a) * 0.028; for (const s of [-1, 1]) g.quad([x + s * 0.02, r + c, zc - s2], [x + s * 0.02, r - c, zc + s2], [x + s * 0.02, r + Math.sin(a) * (r - 0.1) - c, zc + Math.cos(a) * (r - 0.1) + s2], [x + s * 0.02, r + Math.sin(a) * (r - 0.1) + c, zc + Math.cos(a) * (r - 0.1) - s2], [s, 0, 0], Mat.Range, [[0, 0], [0.03, 0], [0.03, 0.3], [0, 0.3]]); }
    F.box(g, x - cx - 0.08, x - cx + 0.08, r - 0.09, r + 0.09, zc - 0.09, zc + 0.09, Mat.Metal, {});
  }
}
