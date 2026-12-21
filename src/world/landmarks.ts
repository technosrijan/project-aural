import { Mat } from '../sim/mapTypes';
import type { Layout, LandmarkDef } from '../sim/layouts';
import { BELL_LIP, BELL_TOP, BRIDGE_Y, bellRadius, lighthouseRadius, stupaTiers } from '../sim/fromLayout';
import { bellPosts, toriiPosts } from '../sim/layouts';
import { Frame, Geo, type V3 } from './geo';

/**
 * The hand-made pieces a map is remembered by: a clock tower, a fountain, a parked
 * tram, a moored boat, stone bridges over the streets and the arcade of a loggia.
 *
 * Their collision is plain boxes (src/sim/fromLayout.ts); this file only dresses
 * them. Below 2.3 m nothing stands more than 0.1 m proud of a collision box, so the
 * dressing never changes how the map plays; anything bigger sits above head height.
 */

export interface LandmarkStyle { roofs: 'pitched' | 'flat'; backdrop?: 'town' | 'peaks' | 'sea' }

/** where a piece is fixed, for the tests */
export interface LandmarkAnchor { kind: string; x: number; y: number; z: number }

const faces = (x0: number, z0: number, x1: number, z1: number) => {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, lx = x1 - x0, lz = z1 - z0;
  const mk = (ox: number, oz: number, n: V3, len: number) => ({ f: new Frame([ox, 0, oz], [n[2], 0, -n[0]], n), len });
  return [mk(cx, z0, [0, 0, -1], lx), mk(cx, z1, [0, 0, 1], lx), mk(x0, cz, [-1, 0, 0], lz), mk(x1, cz, [1, 0, 0], lz)];
};

export function buildLandmarks(L: Layout, style: LandmarkStyle, g = new Geo()): { geo: Geo; anchors: LandmarkAnchor[] } {
  const anchors: LandmarkAnchor[] = [];
  for (const m of L.landmarks ?? []) {
    if (m.kind === 'clocktower') clockTower(g, m, style);
    else if (m.kind === 'fountain') fountain(g, m);
    else if (m.kind === 'tram') tram(g, m, L);
    else if (m.kind === 'boat') boat(g, m);
    else if (m.kind === 'billboard') billboard(g, m);
    else if (m.kind === 'stupa') stupa(g, m);
    else if (m.kind === 'bellhouse') bellHouse(g, m);
    else if (m.kind === 'wheels') prayerWheels(g, m);
    else if (m.kind === 'lighthouse') lighthouse(g, m);
    else if (m.kind === 'cannon') cannon(g, m);
    else if (m.kind === 'sakura') sakura(g, m);
    else if (m.kind === 'torii') torii(g, m);
    else if (m.kind === 'toro') toro(g, m);
    else if (m.kind === 'pagoda') pagoda(g, m);
    anchors.push({ kind: m.kind, x: (m.r[0] + m.r[2]) / 2, y: 0, z: (m.r[1] + m.r[3]) / 2 });
  }
  for (const r of L.bridges ?? []) bridge(g, r, style);
  loggias(g, L, style);
  windowFrames(g, L);
  if (style.backdrop === 'peaks' || style.backdrop === 'sea') peaks(g, style.backdrop);
  return { geo: g, anchors };
}

// ---------------------------------------------------------------- clock tower

function clockTower(g: Geo, m: LandmarkDef, style: LandmarkStyle): void {
  const [x0, z0, x1, z1] = m.r, H = m.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const clockY = H - 7.4, belfry0 = H - 4.8;
  for (const { f, len } of faces(x0, z0, x1, z1)) {
    const a = -len / 2, b = len / 2;
    // a plinth, a cornice over the ground floor, string courses up the shaft
    f.box(g, a, b, 0, 0.5, 0, 0.06, Mat.Stone, { skip: 1 | 16 | 32, aoLow: 0.6 });
    f.box(g, a - 0.12, b + 0.12, 3.1, 3.45, 0, 0.18, Mat.Stone, { skip: 1 });
    for (const y of [7.8, clockY - 2.2]) f.box(g, a - 0.06, b + 0.06, y, y + 0.22, 0, 0.12, Mat.Stone, { skip: 1 });
    // white corner pilasters above the cornice
    for (const s of [a, b - 0.5]) f.box(g, s, s + 0.5, 3.45, belfry0 - 0.3, 0, 0.07, Mat.Frame, { skip: 1 | 4 | 8 });
    // a tall slit window per floor, lit from inside after dark
    for (let y = 8.4; y + 2 < clockY - 2.3; y += 3.2) {
      g.quad(f.p(-0.35, y, 0.012), f.p(0.35, y, 0.012), f.p(0.35, y + 1.8, 0.012), f.p(-0.35, y + 1.8, 0.012), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.8);
      f.box(g, -0.5, 0.5, y - 0.12, y, 0, 0.12, Mat.Stone, { skip: 1 });
    }
    // the clock face: a white dial in a dark ring, hour marks and hands at ten past ten
    const R = Math.min(1.55, w / 2 - 0.6), cy = clockY, d = 0.1;
    const N = 24;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const P = (aa: number, r: number, dd: number) => f.p(Math.cos(aa) * r, cy + Math.sin(aa) * r, dd);
      g.tri(f.p(0, cy, d), P(a0, R - 0.12, d), P(a1, R - 0.12, d), f.dir(0, 0, 1), Mat.Frame, [[0, 0], [1, 0], [0, 1]], 1);
      g.quad(P(a0, R - 0.12, d), P(a1, R - 0.12, d), P(a1, R + 0.12, d), P(a0, R + 0.12, d), f.dir(0, 0, 1), Mat.Metal, [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
      g.quad(P(a0, R + 0.12, d), P(a1, R + 0.12, d), P(a1, R + 0.12, 0), P(a0, R + 0.12, 0), f.dir(Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0), Mat.Metal, [[0, 0], [1, 0], [1, 1], [0, 1]], 0.8);
    }
    for (let h = 0; h < 12; h++) {
      const aa = (h / 12) * Math.PI * 2, r0 = R - (h % 3 ? 0.36 : 0.5), r1 = R - 0.18, t = h % 3 ? 0.035 : 0.06;
      const px = Math.cos(aa), py = Math.sin(aa), qx = -py * t, qy = px * t;
      g.quad(f.p(px * r0 - qx, cy + py * r0 - qy, d + 0.01), f.p(px * r1 - qx, cy + py * r1 - qy, d + 0.01), f.p(px * r1 + qx, cy + py * r1 + qy, d + 0.01), f.p(px * r0 + qx, cy + py * r0 + qy, d + 0.01),
        f.dir(0, 0, 1), Mat.Metal, [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
    }
    const hand = (aa: number, len: number, t: number, dd: number) => {
      const px = Math.cos(aa), py = Math.sin(aa), qx = -py * t, qy = px * t;
      g.quad(f.p(-px * 0.15 - qx, cy - py * 0.15 - qy, dd), f.p(px * len - qx * 0.4, cy + py * len - qy * 0.4, dd), f.p(px * len + qx * 0.4, cy + py * len + qy * 0.4, dd), f.p(-px * 0.15 + qx, cy - py * 0.15 + qy, dd),
        f.dir(0, 0, 1), Mat.Metal, [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
    };
    // ten past ten, as a clock maker would set it (angles from +s, counter-clockwise looking at the dial)
    hand(Math.PI / 2 - (10 / 60) * Math.PI * 2, R * 0.85, 0.05, d + 0.03);
    hand(Math.PI / 2 - ((10 + 10 / 60) / 12) * Math.PI * 2, R * 0.58, 0.07, d + 0.04);
    // the belfry: a tall arched opening on each side, dark inside, with a stone balustrade
    const ow = Math.min(2.4, len - 1.4), oh = 3.0, ob = belfry0 + 0.6;
    g.quad(f.p(-ow / 2, ob, 0.015), f.p(ow / 2, ob, 0.015), f.p(ow / 2, ob + oh - ow / 2, 0.015), f.p(-ow / 2, ob + oh - ow / 2, 0.015), f.dir(0, 0, 1), Mat.Metal, [[0, 0], [1, 0], [1, 1], [0, 1]], 0.25);
    const n2 = 8, rr = ow / 2, sy = ob + oh - ow / 2;
    for (let i = 0; i < n2; i++) {
      const a0 = (i / n2) * Math.PI, a1 = ((i + 1) / n2) * Math.PI;
      g.tri(f.p(0, sy, 0.015), f.p(Math.cos(a0) * rr, sy + Math.sin(a0) * rr, 0.015), f.p(Math.cos(a1) * rr, sy + Math.sin(a1) * rr, 0.015), f.dir(0, 0, 1), Mat.Metal, [[0, 0], [1, 0], [0, 1]], 0.25);
      const P = (aa: number, r: number, dd: number) => f.p(Math.cos(aa) * r, sy + Math.sin(aa) * r, dd);
      g.quad(P(a0, rr, 0.08), P(a1, rr, 0.08), P(a1, rr + 0.22, 0.08), P(a0, rr + 0.22, 0.08), f.dir(0, 0, 1), Mat.Stone, [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
    }
    f.box(g, -ow / 2 - 0.22, -ow / 2, ob, sy, 0, 0.08, Mat.Stone, { skip: 1 | 4 | 8 });
    f.box(g, ow / 2, ow / 2 + 0.22, ob, sy, 0, 0.08, Mat.Stone, { skip: 1 | 4 | 8 });
    f.box(g, -ow / 2 - 0.3, ow / 2 + 0.3, ob - 0.15, ob, 0, 0.25, Mat.Stone, { skip: 1 });
    for (let s = -ow / 2 + 0.2; s < ow / 2 - 0.1; s += 0.32) f.box(g, s - 0.06, s + 0.06, ob, ob + 0.7, 0.05, 0.17, Mat.Stone, {});
    f.box(g, -ow / 2, ow / 2, ob + 0.7, ob + 0.8, 0.02, 0.2, Mat.Stone, {});
    // the cornice at the top with a light strip under it: the town's tech twist
    f.box(g, a - 0.3, b + 0.3, H - 0.35, H, 0, 0.32, Mat.Stone, { skip: 1 });
    f.box(g, a - 0.1, b + 0.1, H - 0.42, H - 0.36, 0, 0.18, Mat.Lamp, { skip: 1 });
  }
  // the spire: a four-sided pyramid in tiles (copper green on a flat-roofed town), a lit ring and a finial
  const ov = 0.3, top = H + Math.max(4.5, w * 1.15);
  const c: V3 = [cx, top, cz];
  const corners: V3[] = [[x0 - ov, H, z0 - ov], [x1 + ov, H, z0 - ov], [x1 + ov, H, z1 + ov], [x0 - ov, H, z1 + ov]];
  const spire = style.roofs === 'flat' ? Mat.Accent : Mat.RoofTile;
  for (let i = 0; i < 4; i++) {
    const p = corners[i], q = corners[(i + 1) % 4];
    const mx = (p[0] + q[0]) / 2 - cx, mz = (p[2] + q[2]) / 2 - cz, ml = Math.hypot(mx, mz);
    const n: V3 = [mx / ml, (w / 2 + ov) / (top - H), mz / ml];
    const nl = Math.hypot(n[0], n[1], n[2]);
    g.tri(p, q, c, [n[0] / nl, n[1] / nl, n[2] / nl], spire, [[0, 0], [w * 0.5, 0], [w * 0.25, (top - H) * 0.6]], 0.95);
  }
  const ring = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
  ring.box(g, -0.12, 0.12, top - 0.3, top + 1.2, -0.12, 0.12, Mat.Metal, {});
  ring.box(g, -0.25, 0.25, top + 0.3, top + 0.55, -0.25, 0.25, Mat.Lamp, {});
  ring.box(g, -0.05, 0.05, top + 1.2, top + 2.0, -0.05, 0.05, Mat.Metal, {});
}

// ---------------------------------------------------------------- fountain

function fountain(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, H = m.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const F = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
  const hx = (x1 - x0) / 2, hz = (z1 - z0) / 2, rim = 0.38;
  // a stone rim round the top, a step at the foot, and a recessed band of tiles between
  for (const { f, len } of faces(x0, z0, x1, z1)) {
    f.box(g, -len / 2, len / 2, 0, 0.18, 0, 0.09, Mat.Stone, { skip: 1 | 16 | 32, aoLow: 0.55 });
    f.box(g, -len / 2 + 0.3, len / 2 - 0.3, 0.35, H - 0.2, 0, 0.02, Mat.Accent, { skip: 1 | 16 | 32, fit: true });
  }
  F.box(g, -hx - 0.04, hx + 0.04, H, H + 0.08, -hz - 0.04, -hz + rim, Mat.Stone, {});
  F.box(g, -hx - 0.04, hx + 0.04, H, H + 0.08, hz - rim, hz + 0.04, Mat.Stone, {});
  F.box(g, -hx - 0.04, -hx + rim, H, H + 0.08, -hz + rim, hz - rim, Mat.Stone, { skip: 1 | 2 });
  F.box(g, hx - rim, hx + 0.04, H, H + 0.08, -hz + rim, hz - rim, Mat.Stone, { skip: 1 | 2 });
  // the water, just under the rim
  g.quad(F.p(-hx + rim, H + 0.04, -hz + rim), F.p(hx - rim, H + 0.04, -hz + rim), F.p(hx - rim, H + 0.04, hz - rim), F.p(-hx + rim, H + 0.04, hz - rim), [0, 1, 0], Mat.Window,
    [[0, 0], [hx, 0], [hx, hz], [0, hz]], 0.9);
  // the column: a carved shaft, a tray at 2.4 m and a teal finial
  const c = 0.6;
  F.box(g, -c - 0.05, c + 0.05, H + 0.04, H + 0.4, -c - 0.05, c + 0.05, Mat.Stone, { skip: 2 });
  for (const s of [-1, 1]) for (const t of [-1, 1]) F.box(g, s * c - 0.06, s * c + 0.06, H + 0.4, 2.35, t * c - 0.06, t * c + 0.06, Mat.Frame, { skip: 2 | 4 });
  const tr = 1.05;
  F.box(g, -tr, tr, 2.4, 2.62, -tr, tr, Mat.Stone, {});
  F.box(g, -tr + 0.12, tr - 0.12, 2.62, 2.66, -tr + 0.12, tr - 0.12, Mat.Window, { skip: 2 });
  F.box(g, -0.35, 0.35, 2.66, 3.0, -0.35, 0.35, Mat.Stone, { skip: 2 });
  F.box(g, -0.28, 0.28, 3.0, 3.5, -0.28, 0.28, Mat.Accent, {});
  F.box(g, -0.12, 0.12, 3.5, 3.8, -0.12, 0.12, Mat.Lamp, {});
}

// ---------------------------------------------------------------- tram

function tram(g: Geo, m: LandmarkDef, L: Layout): void {
  const [x0, z0, x1, z1] = m.r, H = m.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  // it runs along its long side; s below is along the track, d across it
  const alongX = x1 - x0 >= z1 - z0;
  const lo = alongX ? x0 : z0, hi = alongX ? x1 : z1;
  // rails across the whole street the car stands in, into the walls at both ends
  const site = [L.siteA, L.siteB].find((r) => cx > r[0] && cx < r[2] && cz > r[1] && cz < r[3]);
  const r0 = site ? (alongX ? site[0] : site[1]) : lo - 4, r1 = site ? (alongX ? site[2] : site[3]) : hi + 4;
  const W = alongX ? new Frame([0, 0, cz], [1, 0, 0], [0, 0, 1]) : new Frame([cx, 0, 0], [0, 0, 1], [1, 0, 0]);
  for (const o of [-0.72, 0.72]) {
    W.box(g, r0, r1, 0, 0.018, o - 0.045, o + 0.045, Mat.Metal, { skip: 2 });
    for (let s = r0 + 0.4; s < r1 - 0.2; s += 1.6) W.box(g, s - 0.12, s + 0.12, 0, 0.008, -0.95, 0.95, Mat.Plank, { skip: 2, aoLow: 0.8 });
  }
  // an overhead wire down the street at 5.6 m, hung from the walls
  W.box(g, r0, r1, 5.6, 5.64, -0.02, 0.02, Mat.Metal, {});
  for (const s of [r0, r1]) W.box(g, s - 0.35, s + 0.35, 5.5, 5.62, -0.04, 0.04, Mat.Metal, {});
  // the car: steel skirt, coloured lower body, white belt, a band of windows, light roof band
  for (const { f, len } of faces(x0, z0, x1, z1)) {
    const a = -len / 2, b = len / 2, end = len < 4;
    f.box(g, a, b, 0.05, 0.5, 0, 0.04, Mat.Metal, { skip: 1 | 16 | 32, aoLow: 0.5 });
    f.box(g, a, b, 0.5, 1.55, 0, 0.025, Mat.Accent, { skip: 1 | 16 | 32 });
    f.box(g, a, b, 1.55, 1.68, 0, 0.06, Mat.Frame, { skip: 1 | 16 | 32 });
    f.box(g, a, b, 2.5, H - 0.05, 0, 0.03, Mat.Frame, { skip: 1 | 16 | 32 });
    if (end) {
      // the driver's window, a lit route board and two headlamps
      g.quad(f.p(a + 0.25, 1.75, 0.03), f.p(b - 0.25, 1.75, 0.03), f.p(b - 0.25, 2.45, 0.03), f.p(a + 0.25, 2.45, 0.03), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.85);
      f.box(g, a + 0.5, b - 0.5, 2.6, 2.88, 0.03, 0.06, Mat.Sign, { skip: 1, fit: true });
      for (const s of [a + 0.4, b - 0.65]) f.box(g, s, s + 0.25, 0.75, 0.95, 0.025, 0.07, Mat.Lamp, { skip: 1 });
    } else {
      // windows between pillars, and doors along the side
      const n = Math.max(2, Math.round(len / 1.45));
      for (let i = 0; i < n; i++) {
        const s0 = a + (len * i) / n + 0.1, s1 = a + (len * (i + 1)) / n - 0.1;
        g.quad(f.p(s0, 1.72, 0.03), f.p(s1, 1.72, 0.03), f.p(s1, 2.45, 0.03), f.p(s0, 2.45, 0.03), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.85);
      }
      for (let i = 0; i <= n; i++) { const s = a + (len * i) / n; f.box(g, s - 0.07, s + 0.07, 1.68, 2.5, 0, 0.05, Mat.Frame, { skip: 1 | 4 | 8 }); }
      const doors = len > 15 ? [0.18, 0.5, 0.82] : [0.3, 0.7];
      for (const t of doors) {
        const s = a + len * t;
        g.quad(f.p(s - 0.6, 0.1, 0.04), f.p(s + 0.6, 0.1, 0.04), f.p(s + 0.6, 2.45, 0.04), f.p(s - 0.6, 2.45, 0.04), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.7);
        f.box(g, s - 0.025, s + 0.025, 0.1, 2.45, 0.04, 0.07, Mat.Metal, { skip: 1 | 4 | 8 });
      }
    }
  }
  // roof gear: a long equipment box, and a pantograph reaching for the wire
  const T = alongX ? new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]) : new Frame([cx, 0, cz], [0, 0, 1], [1, 0, 0]);
  const hl = (hi - lo) / 2;
  T.box(g, -hl + 1.2, hl - 1.2, H, H + 0.28, -0.7, 0.7, Mat.Frame, { skip: 2 });
  T.box(g, -0.9, 0.9, H + 0.28, H + 0.4, -0.5, 0.5, Mat.Metal, { skip: 2 });
  const top = 5.58;
  for (const [ax, bx] of [[-0.8, 0.15], [0.15, -0.5]] as const) {
    const ya = ax < 0 ? H + 0.4 : (H + 0.4 + top) / 2, yb = ax < 0 ? (H + 0.4 + top) / 2 : top - 0.06;
    for (const o of [-0.45, 0.45]) {
      const along = (sv: number, y: number, w: number): V3 => T.p(sv, y, o + w);
      const tl = Math.hypot(bx - ax, yb - ya), ns = -(yb - ya) / tl * 0.035, ny = (bx - ax) / tl * 0.035;
      for (const sg of [-1, 1]) {
        g.quad(along(ax + ns, ya + ny, 0), along(bx + ns, yb + ny, 0), along(bx - ns, yb - ny, 0), along(ax - ns, ya - ny, 0), T.dir(0, 0, sg), Mat.Metal, [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
      }
    }
  }
  T.box(g, -0.6, 0.6, top - 0.06, top - 0.01, -0.55, 0.55, Mat.Metal, {});
}

// ---------------------------------------------------------------- boat

function boat(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, H = m.h, cx = (x0 + x1) / 2;
  // a dhow on the quay: planked hull sides, a painted band, a raised stern deck, and a mast with a furled sail
  for (const { f, len } of faces(x0, z0, x1, z1)) {
    const a = -len / 2, b = len / 2;
    f.box(g, a, b, 0, 0.25, 0, 0.05, Mat.Metal, { skip: 1 | 16 | 32, aoLow: 0.5 });
    f.box(g, a, b, H - 0.55, H - 0.35, 0, 0.06, Mat.Accent, { skip: 1 | 16 | 32 });
    f.box(g, a, b, H - 0.08, H + 0.06, 0, 0.08, Mat.Plank, { skip: 1 | 16 | 32 });
    for (let y = 0.45; y < H - 0.6; y += 0.42) f.box(g, a, b, y, y + 0.035, 0, 0.02, Mat.Plank, { skip: 1 | 16 | 32 });
  }
  const T = new Frame([cx, 0, (z0 + z1) / 2], [1, 0, 0], [0, 0, 1]);
  const hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  // rails round the deck
  for (let z = -hz + 0.2; z <= hz - 0.2; z += 1.1) for (const s of [-1, 1]) T.box(g, s * (hx - 0.1) - 0.04, s * (hx - 0.1) + 0.04, H, H + 0.7, z - 0.04, z + 0.04, Mat.Plank, { skip: 2 });
  for (const s of [-1, 1]) T.box(g, s * (hx - 0.1) - 0.06, s * (hx - 0.1) + 0.06, H + 0.7, H + 0.78, -hz + 0.1, hz - 0.1, Mat.Plank, {});
  // the stern cabin, the mast and the yard with its furled sail, all above head height
  T.box(g, -hx + 0.3, hx - 0.3, H, H + 1.4, hz - 2.8, hz - 0.3, Mat.Plank, { skip: 2 });
  T.box(g, -hx + 0.2, hx - 0.2, H + 1.4, H + 1.52, hz - 2.9, hz - 0.2, Mat.Awning, {});
  T.box(g, -0.14, 0.14, H, H + 9, -hz * 0.25 - 0.14, -hz * 0.25 + 0.14, Mat.Plank, {});
  const yz = -hz * 0.25;
  for (let i = 0; i < 8; i++) {
    const t0 = i / 8, t1 = (i + 1) / 8;
    const za = yz - 4.2 + t0 * 8.4, zb = yz - 4.2 + t1 * 8.4, ya = H + 5.5 + t0 * 3, yb = H + 5.5 + t1 * 3;
    g.quad(T.p(-0.18, ya, za), T.p(-0.18, yb, zb), T.p(-0.18, yb + 0.32, zb), T.p(-0.18, ya + 0.32, za), [-1, 0, 0], Mat.Frame, [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
    g.quad(T.p(0.18, ya, za), T.p(0.18, yb, zb), T.p(0.18, yb + 0.32, zb), T.p(0.18, ya + 0.32, za), [1, 0, 0], Mat.Frame, [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
    g.quad(T.p(-0.18, ya + 0.32, za), T.p(-0.18, yb + 0.32, zb), T.p(0.18, yb + 0.32, zb), T.p(0.18, ya + 0.32, za), [0, 1, 0], Mat.Frame, [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
  }
  T.box(g, -0.08, 0.08, H + 9, H + 9.4, yz - 0.08, yz + 0.08, Mat.Lamp, {});
}

// ---------------------------------------------------------------- billboard

/** a big lit board high on two steel legs: a frame, the glowing panel on both faces, a catwalk and lamps */
function billboard(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, H = m.h, y0 = H - 3.6;
  const alongX = x1 - x0 >= z1 - z0;
  const F = alongX ? new Frame([(x0 + x1) / 2, 0, (z0 + z1) / 2], [1, 0, 0], [0, 0, 1]) : new Frame([(x0 + x1) / 2, 0, (z0 + z1) / 2], [0, 0, 1], [1, 0, 0]);
  const hl = (alongX ? x1 - x0 : z1 - z0) / 2, hd = (alongX ? z1 - z0 : x1 - x0) / 2;
  // the glowing faces, just proud of the board's box
  for (const sg of [-1, 1]) {
    const d = sg * (hd + 0.02);
    F.box(g, -hl + 0.25, hl - 0.25, y0 + 0.25, H - 0.25, Math.min(d, sg * hd), Math.max(d, sg * hd), Mat.Sign, { fit: true });
    // a catwalk under each face with a rail and lamps leaning in
    F.box(g, -hl, hl, y0 - 0.12, y0, sg > 0 ? hd : -hd - 0.8, sg > 0 ? hd + 0.8 : -hd, Mat.Vent, {});
    F.box(g, -hl, hl, y0 + 0.9, y0 + 0.95, sg > 0 ? hd + 0.75 : -hd - 0.8, sg > 0 ? hd + 0.8 : -hd - 0.75, Mat.Metal, {});
    for (let s = -hl + 0.8; s < hl; s += 2.4) {
      F.box(g, s - 0.03, s + 0.03, y0, y0 + 0.9, sg > 0 ? hd + 0.75 : -hd - 0.8, sg > 0 ? hd + 0.8 : -hd - 0.75, Mat.Metal, {});
      F.box(g, s - 0.12, s + 0.12, H + 0.1, H + 0.25, sg > 0 ? hd + 0.1 : -hd - 0.6, sg > 0 ? hd + 0.6 : -hd - 0.1, Mat.Lamp, {});
    }
  }
  F.box(g, -hl - 0.05, hl + 0.05, H, H + 0.1, -hd - 0.05, hd + 0.05, Mat.Metal, {});
}

// ---------------------------------------------------------------- bridges

/** a stone bridge over a street: an arch underneath, a parapet with lamps on top */
function bridge(g: Geo, r: readonly number[], style: LandmarkStyle): void {
  const [x0, z0, x1, z1] = r;
  // it spans the street: the long way between the two walls it rests on
  const alongX = x1 - x0 >= z1 - z0;
  const span = alongX ? x1 - x0 : z1 - z0, depth = alongX ? z1 - z0 : x1 - x0;
  const f = alongX ? new Frame([(x0 + x1) / 2, 0, (z0 + z1) / 2], [1, 0, 0], [0, 0, 1]) : new Frame([(x0 + x1) / 2, 0, (z0 + z1) / 2], [0, 0, 1], [1, 0, 0]);
  const y0 = BRIDGE_Y, y1 = BRIDGE_Y + 1, a = -span / 2, b = span / 2, d = depth / 2, rise = Math.min(0.9, span * 0.12);
  const N = 10;
  // the arch's underside: just under the deck in the middle, springing lower at the walls
  const yAt = (t: number) => y0 - 0.15 - rise * (2 * t - 1) ** 2;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, s0 = a + span * t0, s1 = a + span * t1;
    const ya = yAt(t0), yb = yAt(t1);
    g.quad(f.p(s0, ya, -d), f.p(s1, yb, -d), f.p(s1, yb, d), f.p(s0, ya, d), [0, -1, 0], Mat.Stone, [[s0 * 0.5, 0], [s1 * 0.5, 0], [s1 * 0.5, depth * 0.5], [s0 * 0.5, depth * 0.5]], 0.6);
    // the spandrels on both faces, from the arch up to the deck
    for (const sg of [-1, 1]) {
      g.quad(f.p(s0, ya, sg * d), f.p(s1, yb, sg * d), f.p(s1, y0, sg * d), f.p(s0, y0, sg * d), f.dir(0, 0, sg), style.roofs === 'flat' ? Mat.Wall : Mat.Stone,
        [[s0 * 0.5, ya * 0.5], [s1 * 0.5, yb * 0.5], [s1 * 0.5, y0 * 0.5], [s0 * 0.5, y0 * 0.5]], 0.85);
      // voussoir ring along the arch's edge
      g.quad(f.p(s0, ya, sg * (d + 0.06)), f.p(s1, yb, sg * (d + 0.06)), f.p(s1, yb + 0.28, sg * (d + 0.06)), f.p(s0, ya + 0.28, sg * (d + 0.06)), f.dir(0, 0, sg), Mat.Frame,
        [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], 1);
    }
  }
  // the deck's faces get a cornice; a parapet with coping and lamps runs along both sides
  for (const sg of [-1, 1]) {
    const dd0 = sg > 0 ? d : -d;
    f.box(g, a, b, y0 - 0.06, y0 + 0.08, sg > 0 ? d : -d - 0.12, sg > 0 ? d + 0.12 : -d, Mat.Stone, {});
    f.box(g, a, b, y1, y1 + 0.85, sg > 0 ? dd0 - 0.3 : dd0, sg > 0 ? dd0 : dd0 + 0.3, Mat.Stone, {});
    f.box(g, a - 0.02, b + 0.02, y1 + 0.85, y1 + 0.95, sg > 0 ? dd0 - 0.36 : dd0 - 0.06, sg > 0 ? dd0 + 0.06 : dd0 + 0.36, Mat.Frame, {});
    for (const s of [a + 0.5, b - 0.5]) {
      f.box(g, s - 0.05, s + 0.05, y1 + 0.95, y1 + 1.7, dd0 - 0.05 * sg - 0.05, dd0 - 0.05 * sg + 0.05, Mat.Metal, {});
      f.box(g, s - 0.12, s + 0.12, y1 + 1.7, y1 + 1.95, dd0 - 0.05 * sg - 0.12, dd0 - 0.05 * sg + 0.12, Mat.Lamp, {});
    }
  }
}

// ---------------------------------------------------------------- loggias

/** a raised arcade: a roof over a platform, held up by columns along its front */
function loggias(g: Geo, L: Layout, style: LandmarkStyle): void {
  for (const p of L.plat) {
    const roof = L.roof.find((r) => Math.abs(r[0] - p.r[0]) < 0.01 && Math.abs(r[1] - p.r[1]) < 0.01 && Math.abs(r[2] - p.r[2]) < 0.01 && Math.abs(r[3] - p.r[3]) < 0.01);
    if (!roof) continue;
    const [x0, z0, x1, z1] = p.r;
    const cols = L.cover.filter((c) => c[4] >= 3.5 && c[0] >= x0 - 0.01 && c[2] <= x1 + 0.01 && c[1] >= z0 - 0.01 && c[3] <= z1 + 0.01);
    if (!cols.length) continue;
    const roofY = 4.2;
    // the front is the long side the columns stand on (z1 for these layouts)
    const front = new Frame([0, 0, z1], [-1, 0, 0], [0, 0, 1]); // s = -x along the front
    const xs = cols.map((c) => [(c[0] + c[2]) / 2, (c[2] - c[0]) / 2] as const).sort((u, v) => u[0] - v[0]);
    const posts: (readonly [number, number])[] = [[x0, 0], ...xs];
    // column caps and bases
    for (const [cx, hw] of xs) {
      const F = new Frame([cx, 0, (z1 - 0.3)], [1, 0, 0], [0, 0, 1]);
      F.box(g, -hw - 0.08, hw + 0.08, roofY - 0.25, roofY, -0.38, 0.38, Mat.Stone, {});
      F.box(g, -hw - 0.06, hw + 0.06, p.h, p.h + 0.2, -0.36, 0.36, Mat.Stone, { aoLow: 0.6 });
    }
    // arches between posts, under the roof's front edge, above everyone's head
    for (let i = 0; i + 1 < posts.length; i++) {
      const a = posts[i][0] + posts[i][1], b = posts[i + 1][0] - posts[i + 1][1];
      if (b - a < 1) continue;
      const span = b - a, N = 10, rise = Math.min(0.75, span * 0.16), spring = roofY - rise;
      for (let k = 0; k < N; k++) {
        const t0 = k / N, t1 = (k + 1) / N;
        const xa = a + span * t0, xb = a + span * t1;
        const ya = spring + rise * Math.sin(Math.PI * t0) ** 0.6, yb = spring + rise * Math.sin(Math.PI * t1) ** 0.6;
        // spandrel from the arch up to the roof, flush with the roof's front edge
        g.quad(front.p(-xa, ya, 0.01), front.p(-xb, yb, 0.01), front.p(-xb, roofY, 0.01), front.p(-xa, roofY, 0.01), [0, 0, 1], Mat.Frame, [[0, 0], [1, 0], [1, 1], [0, 1]], 0.9);
        g.quad(front.p(-xa, ya, -0.3), front.p(-xb, yb, -0.3), front.p(-xb, roofY, -0.3), front.p(-xa, roofY, -0.3), [0, 0, -1], Mat.Frame, [[0, 0], [1, 0], [1, 1], [0, 1]], 0.7);
        g.quad(front.p(-xa, ya, 0.01), front.p(-xb, yb, 0.01), front.p(-xb, yb, -0.3), front.p(-xa, ya, -0.3), [0, -1, 0], Mat.Stone, [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], 0.6);
      }
    }
    // a lean-to of tiles over the roof slab, rising to the back wall; a lit strip under the eave
    const top = roofY + 0.3;
    const eave = new Frame([(x0 + x1) / 2, 0, z1], [1, 0, 0], [0, 0, 1]);
    const hx = (x1 - x0) / 2;
    if (style.roofs === 'pitched') {
      g.quad(eave.p(-hx, top, 0.25), eave.p(hx, top, 0.25), eave.p(hx, top + 1.1, -(z1 - z0)), eave.p(-hx, top + 1.1, -(z1 - z0)), [0, 0.98, 0.18], Mat.RoofTile,
        [[0, 0], [hx, 0], [hx, (z1 - z0) * 0.5], [0, (z1 - z0) * 0.5]], 0.9);
    }
    eave.box(g, -hx, hx, roofY - 0.06, roofY, 0.0, 0.08, Mat.Lamp, { skip: 1 });
    // stone coping along the platform's front edge
    eave.box(g, -hx, hx, p.h - 0.06, p.h, -0.25, 0.05, Mat.Stone, {});
  }
}

// ---------------------------------------------------------------- monastery pieces

/** a solid of revolution about (cx, cz): profile of [radius, y] from bottom to top, n sides */
function lathe(g: Geo, cx: number, cz: number, prof: readonly (readonly [number, number])[], n: number, mat: number, rot = 0): void {
  for (let i = 0; i < n; i++) {
    const a0 = rot + (i / n) * Math.PI * 2, a1 = rot + ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    for (let k = 0; k + 1 < prof.length; k++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1];
      if (r0 < 1e-3 && r1 < 1e-3) continue;
      // the face normal leans up where the profile closes in
      const dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1;
      const ny = -dr / l, nh = dy / l;
      const n3: V3 = [Math.cos(am) * nh, ny, Math.sin(am) * nh];
      const p00: V3 = [cx + c0 * r0, y0, cz + s0 * r0], p10: V3 = [cx + c1 * r0, y0, cz + s1 * r0];
      const p01: V3 = [cx + c0 * r1, y1, cz + s0 * r1], p11: V3 = [cx + c1 * r1, y1, cz + s1 * r1];
      const u0 = (i / n) * 2 * Math.PI * Math.max(r0, r1) * 0.5, u1 = ((i + 1) / n) * 2 * Math.PI * Math.max(r0, r1) * 0.5;
      const uv: [number, number][] = [[u0, y0 * 0.5], [u1, y0 * 0.5], [u1, y1 * 0.5], [u0, y1 * 0.5]];
      if (r1 < 1e-3) g.tri(p00, p10, p01, n3, mat, [uv[0], uv[1], uv[2]]);
      else g.quad(p00, p10, p11, p01, n3, mat, uv);
    }
  }
}

/**
 * A chorten: a stepped white plinth with gilded edges and lamp niches, a swelling white
 * dome, a gilded box, thirteen gilded rings up a spire, a parasol and a sun-and-moon finial.
 */
function stupa(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const t = stupaTiers(m), d = t.dome;
  // the plinth (the boxes themselves are the collision): a gilded lip on each step, a maroon band
  for (const [i, , y1] of t.steps) {
    for (const { f, len } of faces(x0 + i, z0 + i, x1 - i, z1 - i)) {
      f.box(g, -len / 2 - 0.03, len / 2 + 0.03, y1 - 0.1, y1, 0, 0.05, Mat.Frame, { skip: 1 });
      f.box(g, -len / 2 + 0.2, len / 2 - 0.2, y1 - 0.42, y1 - 0.18, 0, 0.03, Mat.Plank, { skip: 1 | 16 | 32, fit: true });
    }
  }
  // lamp niches in the middle step, one on each side: a black recess, a gilded frame and a flame
  const [ni, ny0] = t.steps[1];
  for (const { f, len } of faces(x0 + ni, z0 + ni, x1 - ni, z1 - ni)) {
    void len;
    f.box(g, -0.34, 0.34, ny0 + 0.12, ny0 + 0.5, 0, 0.02, Mat.Metal, { skip: 1 | 16 | 32, fit: true });
    f.box(g, -0.42, 0.42, ny0 + 0.5, ny0 + 0.56, 0, 0.05, Mat.Frame, { skip: 1 });
    f.box(g, -0.05, 0.05, ny0 + 0.14, ny0 + 0.3, 0.02, 0.06, Mat.Lamp, { skip: 1 });
  }
  // the dome: a white bell swelling from a ring of gilded lotus petals
  const b = t.base;
  lathe(g, cx, cz, [[d * 0.98, b], [d * 1.04, b + 0.22]], 24, Mat.Frame);
  lathe(g, cx, cz, [[d * 1.04, b + 0.22], [d * 1.06, b + d * 0.3], [d * 1.02, b + d * 0.55], [d * 0.9, b + d * 0.75], [d * 0.66, b + d * 0.9], [d * 0.36, b + d * 0.96], [0.0, b + d * 0.97]], 24, Mat.Stone);
  // a gilded band round the shoulder
  lathe(g, cx, cz, [[d * 1.065, b + d * 0.36], [d * 1.065, b + d * 0.44]], 24, Mat.Frame);
  // the harmika: a white box with a gilded rim
  const hy = b + d * 0.94, hw = Math.max(0.7, d * 0.3);
  const F = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
  F.box(g, -hw, hw, hy, hy + 0.9, -hw, hw, Mat.Stone, {});
  F.box(g, -hw - 0.1, hw + 0.1, hy + 0.9, hy + 1.05, -hw - 0.1, hw + 0.1, Mat.Frame, {});
  F.box(g, -hw - 0.18, hw + 0.18, hy + 1.05, hy + 1.2, -hw - 0.18, hw + 0.18, Mat.Plank, {});
  // the spire: thirteen gilded rings, narrowing
  const s0 = hy + 1.2, s1 = m.h - 1.6, n = 13, rb = hw * 0.85;
  const prof: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const y0 = s0 + ((s1 - s0) * k) / n, y1 = s0 + ((s1 - s0) * (k + 1)) / n, r = rb * (1 - (k / n) * 0.55);
    prof.push([r * 0.86, y0], [r, y0 + (y1 - y0) * 0.35], [r * 0.86, y1]);
  }
  lathe(g, cx, cz, prof, 12, Mat.Frame);
  // the parasol, then a crescent-and-sun finial
  lathe(g, cx, cz, [[0.15, s1], [rb * 1.25, s1 + 0.15], [rb * 1.15, s1 + 0.32], [0.2, s1 + 0.48]], 16, Mat.Frame);
  lathe(g, cx, cz, [[0.08, s1 + 0.48], [0.08, s1 + 0.9], [0.3, s1 + 0.95], [0.32, s1 + 1.05], [0.06, s1 + 1.15], [0.18, s1 + 1.25], [0.2, s1 + 1.4], [0.0, m.h]], 10, Mat.Frame);
}

/** A bell house: four maroon posts, gilded brackets, a two-tier gilded roof with flared eaves and a great bell. */
function bellHouse(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = m.h;
  const F = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
  const hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  // a stone footing under each post, flush with the post (the posts are the collision)
  for (const p of bellPosts(m)) {
    const pf = new Frame([(p[0] + p[2]) / 2, 0, (p[1] + p[3]) / 2], [1, 0, 0], [0, 0, 1]), r = (p[2] - p[0]) / 2;
    pf.box(g, -r - 0.06, r + 0.06, 0, 0.35, -r - 0.06, r + 0.06, Mat.Stone, { skip: 2 });
    pf.box(g, -r - 0.05, r + 0.05, H - 0.95, H - 0.6, -r - 0.05, r + 0.05, Mat.Frame, {});
  }
  // beams round the top, and a crossbeam the bell hangs from
  F.box(g, -hx, hx, H - 0.6, H - 0.25, -hz, -hz + 0.5, Mat.Plank, {});
  F.box(g, -hx, hx, H - 0.6, H - 0.25, hz - 0.5, hz, Mat.Plank, {});
  F.box(g, -hx, -hx + 0.5, H - 0.6, H - 0.25, -hz + 0.5, hz - 0.5, Mat.Plank, {});
  F.box(g, hx - 0.5, hx, H - 0.6, H - 0.25, -hz + 0.5, hz - 0.5, Mat.Plank, {});
  F.box(g, -hx + 0.5, hx - 0.5, H - 0.55, H - 0.3, -0.18, 0.18, Mat.Plank, {});
  // painted frieze under the eaves: blue with a gilded line
  for (const { f, len } of faces(x0, z0, x1, z1)) {
    f.box(g, -len / 2, len / 2, H - 0.25, H, 0, 0.04, Mat.Accent, { skip: 1 });
    f.box(g, -len / 2, len / 2, H - 0.07, H - 0.02, 0.04, 0.07, Mat.Frame, { skip: 1 });
  }
  // the roof: two hipped tiers of gilded tiles with flared corners
  const tier = (y: number, ox: number, oz: number, rise: number, top: number) => {
    const e = 0.35; // corner flare
    const A: V3 = [cx - ox, y + e, cz - oz], B: V3 = [cx + ox, y + e, cz - oz], C: V3 = [cx + ox, y + e, cz + oz], D: V3 = [cx - ox, y + e, cz + oz];
    const mA: V3 = [cx, y, cz - oz], mB: V3 = [cx + ox, y, cz], mC: V3 = [cx, y, cz + oz], mD: V3 = [cx - ox, y, cz];
    const rx = Math.max(0.2, ox - rise * 1.1), rz = Math.max(0.2, oz - rise * 1.1);
    const P: V3 = [cx - rx * top, y + rise, cz - rz * top], Q: V3 = [cx + rx * top, y + rise, cz - rz * top];
    const Rr: V3 = [cx + rx * top, y + rise, cz + rz * top], S: V3 = [cx - rx * top, y + rise, cz + rz * top];
    // each side: the eave dips to its middle and the corners flare up, so it reads as a curved eave
    const side = (a: V3, mid: V3, b: V3, p: V3, q: V3, n: V3) => {
      const pq: V3 = [(p[0] + q[0]) / 2, p[1], (p[2] + q[2]) / 2];
      g.quad(a, mid, pq, p, n, Mat.RoofTile, [[0, 0], [ox, 0], [ox, rise], [0, rise]]);
      g.quad(mid, b, q, pq, n, Mat.RoofTile, [[0, 0], [ox, 0], [ox, rise], [0, rise]]);
    };
    const up = 0.75;
    side(A, mA, B, P, Q, [0, up, -1]);
    side(B, mB, C, Q, Rr, [1, up, 0]);
    side(C, mC, D, Rr, S, [0, up, 1]);
    side(D, mD, A, S, P, [-1, up, 0]);
    // a cap over the top, then the underside of the eaves, in maroon
    g.quad(P, Q, Rr, S, [0, 1, 0], Mat.RoofTile, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    g.quad(A, B, C, D, [0, -1, 0], Mat.Plank, [[0, 0], [ox * 2, 0], [ox * 2, oz * 2], [0, oz * 2]]);
    return [P, Q, Rr, S];
  };
  tier(H, hx + 0.95, hz + 0.95, 1.1, 1);
  // a short drum between the tiers, then the upper tier and a gilded finial
  F.box(g, -hx * 0.45, hx * 0.45, H + 0.9, H + 1.6, -hz * 0.45, hz * 0.45, Mat.Accent, {});
  tier(H + 1.6, hx * 0.75, hz * 0.75, 0.9, 0.2);
  lathe(g, cx, cz, [[0.3, H + 2.4], [0.36, H + 2.6], [0.2, H + 2.9], [0.3, H + 3.1], [0.0, H + 3.6]], 10, Mat.Frame);
  // the bell: a gilded bronze bell on an iron hanger
  const r = bellRadius(m), lip = BELL_LIP, top = BELL_TOP;
  lathe(g, cx, cz, [[r * 1.02, lip], [r, lip + 0.12], [r * 0.86, lip + 0.35], [r * 0.7, lip + 0.85], [r * 0.64, top - 0.4], [r * 0.5, top - 0.15], [r * 0.2, top - 0.02], [0, top]], 16, Mat.Frame);
  lathe(g, cx, cz, [[r * 1.03, lip + 0.16], [r * 1.03, lip + 0.24]], 16, Mat.Plank);
  F.box(g, -0.06, 0.06, top, H - 0.55, -0.06, 0.06, Mat.Metal, {});
  // inside, the clapper hangs below the lip
  lathe(g, cx, cz, [[0.04, lip + 0.6], [0.04, lip + 0.12], [0.14, lip + 0.05], [0.0, lip - 0.08]], 8, Mat.Metal);
}

/** A row of prayer wheels on a stone sill: gilded drums with a maroon band, under a little timber roof. */
function prayerWheels(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, H = m.h;
  const alongX = x1 - x0 >= z1 - z0, len = alongX ? x1 - x0 : z1 - z0, w = alongX ? z1 - z0 : x1 - x0;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const r = Math.min(0.32, w * 0.4), step = Math.max(0.7, r * 2.3);
  const n = Math.max(1, Math.floor((len - 0.3) / step));
  const at = (s: number): [number, number] => (alongX ? [cx + s, cz] : [cx, cz + s]);
  // a gilded lip on the sill
  for (const { f, len: l } of faces(x0, z0, x1, z1)) f.box(g, -l / 2, l / 2, 0.39, 0.45, 0, 0.04, Mat.Frame, { skip: 1 });
  for (let k = 0; k < n; k++) {
    const s = -len / 2 + (len - n * step) / 2 + step * (k + 0.5);
    const [px, pz] = at(s);
    lathe(g, px, pz, [[r * 0.6, 0.45], [r * 0.6, 0.5], [r, 0.56], [r, H - 0.32], [r * 0.6, H - 0.22], [0.04, H - 0.18], [0.04, H - 0.02], [0, H]], 10, Mat.Frame);
    lathe(g, px, pz, [[r + 0.01, 0.78], [r + 0.01, 0.98]], 10, Mat.Plank);
    lathe(g, px, pz, [[r + 0.01, H - 0.55], [r + 0.01, H - 0.45]], 10, Mat.Accent);
  }
  // posts at the ends, and a lean-to roof over the row above head height
  const F = alongX ? new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]) : new Frame([cx, 0, cz], [0, 0, 1], [1, 0, 0]);
  const hw = w / 2;
  for (const s of [-len / 2, len / 2 - 0.12]) F.box(g, s, s + 0.12, H, 2.5, -0.06, 0.06, Mat.Plank, {});
  F.box(g, -len / 2 - 0.2, len / 2 + 0.2, 2.45, 2.6, -hw - 0.3, hw + 0.3, Mat.Plank, {});
  g.quad(F.p(-len / 2 - 0.3, 2.6, -hw - 0.55), F.p(len / 2 + 0.3, 2.6, -hw - 0.55), F.p(len / 2 + 0.3, 2.95, 0), F.p(-len / 2 - 0.3, 2.95, 0), F.dir(0, 1, -0.6), Mat.RoofTile, [[0, 0], [len, 0], [len, 1], [0, 1]]);
  g.quad(F.p(-len / 2 - 0.3, 2.95, 0), F.p(len / 2 + 0.3, 2.95, 0), F.p(len / 2 + 0.3, 2.6, hw + 0.55), F.p(-len / 2 - 0.3, 2.6, hw + 0.55), F.dir(0, 1, 0.6), Mat.RoofTile, [[0, 0], [len, 0], [len, 1], [0, 1]]);
}

/**
 * Snow peaks round the horizon, rising out of the cloud sea: one ring of great peaks and,
 * nearer, ridges that only just break the cloud. Seeded, so they never move.
 */
function peaks(g: Geo, kind: 'peaks' | 'sea' = 'peaks'): void {
  const sea = kind === 'sea';
  let seed = 7919;
  const R = () => { seed = (Math.imul(seed ^ (seed >>> 13), 1274126177) + 0x6d2b79f5) >>> 0; return seed / 4294967296; };
  const C: V3 = [0, 0, -12];
  const mountain = (ang: number, dist: number, height: number, width: number, snow: number) => {
    const base = sea ? -6 : -34;
    const ax = C[0] + Math.cos(ang) * dist, az = C[2] + Math.sin(ang) * dist;
    const apex: V3 = [ax + (R() - 0.5) * width * 0.3, base + height, az + (R() - 0.5) * width * 0.3];
    const n = 6, pts: V3[] = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + R() * 0.5, rr = width * (0.55 + R() * 0.5);
      pts.push([ax + Math.cos(a) * rr, base, az + Math.sin(a) * rr]);
    }
    // an island gets a ring of pale sand at the waterline
    if (sea) for (let k = 0; k < n; k++) {
      const a = pts[k], b = pts[(k + 1) % n], sc = 1.18;
      const A: V3 = [ax + (a[0] - ax) * sc, -4.85, az + (a[2] - az) * sc], B: V3 = [ax + (b[0] - ax) * sc, -4.85, az + (b[2] - az) * sc];
      g.tri(A, B, [ax, -4.85, az], [0, 1, 0], Mat.Stone, [[A[0] * 0.05, A[2] * 0.05], [B[0] * 0.05, B[2] * 0.05], [ax * 0.05, az * 0.05]], 1);
    }
    for (let k = 0; k < n; k++) {
      const a = pts[k], b = pts[(k + 1) % n];
      // a shoulder part way up each face, so the faces break into ridges
      const sh = 0.45 + R() * 0.2;
      const mid: V3 = [(a[0] + b[0]) / 2, base + height * sh * (0.6 + R() * 0.3), (a[2] + b[2]) / 2];
      const push = 0.15 + R() * 0.2;
      mid[0] += (mid[0] - ax) * push; mid[2] += (mid[2] - az) * push;
      for (const [p, q] of [[a, mid], [mid, b]] as [V3, V3][]) {
        const e1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], e2 = [apex[0] - p[0], apex[1] - p[1], apex[2] - p[2]];
        let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
        const out = (nx * (p[0] - ax) + nz * (p[2] - az)) < 0 ? -1 : 1;
        const l = Math.hypot(nx, ny, nz) || 1; nx *= out / l; ny *= out / l; nz *= out / l;
        const nn: V3 = [nx, ny, nz];
        const s = snow + (R() - 0.5) * 0.12;
        const lerp = (u: V3, t: number): V3 => [u[0] + (apex[0] - u[0]) * t, u[1] + (apex[1] - u[1]) * t, u[2] + (apex[2] - u[2]) * t];
        const sp = (u: V3, base0: number) => Math.min(0.98, Math.max(0, (base + height * s - u[1]) / (apex[1] - u[1] || 1) + base0 * 0));
        const tp = sp(p, 0), tq = sp(q, 0);
        const P1 = lerp(p, tp), Q1 = lerp(q, tq);
        const uv = (u: V3): [number, number] => [(u[0] + u[2]) * 0.05, u[1] * 0.05];
        g.quad(p, q, Q1, P1, nn, Mat.Bark, [uv(p), uv(q), uv(Q1), uv(P1)], 0.9);
        g.tri(P1, Q1, apex, nn, sea ? Mat.Bark : Mat.Stone, [uv(P1), uv(Q1), uv(apex)], 1);
      }
    }
  };
  // the cliffs under the arena: sheer rock walls down from its edge, with ledges stepping out
  const X0 = -41.2, X1 = 41.2, Z0 = -72.7, Z1 = 50.2, D = -60;
  const rock = sea ? Mat.Stone : Mat.Bark;
  const wall = (a: V3, b: V3, n: V3) => g.quad(a, b, [b[0], D, b[2]], [a[0], D, a[2]], n, rock, [[0, 0], [Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.1, 0], [Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.1, 6], [0, 6]], 0.8);
  wall([X0, -0.05, Z0], [X1, -0.05, Z0], [0, 0, -1]);
  wall([X1, -0.05, Z1], [X0, -0.05, Z1], [0, 0, 1]);
  wall([X0, -0.05, Z1], [X0, -0.05, Z0], [-1, 0, 0]);
  wall([X1, -0.05, Z0], [X1, -0.05, Z1], [1, 0, 0]);
  const L = new Frame([0, 0, 0], [1, 0, 0], [0, 0, 1]);
  for (let k = 0; k < 28; k++) {
    const side = k % 4, t = R(), dd = 3 + R() * 7, hh = 3 + R() * 9, ww = 6 + R() * 12, y1 = -1.5 - R() * 10, y0 = y1 - hh;
    const along = side < 2, at = along ? X0 + t * (X1 - X0) : Z0 + t * (Z1 - Z0);
    if (side === 0) L.box(g, at - ww / 2, at + ww / 2, y0, y1, Z0 - dd, Z0, rock, {});
    else if (side === 1) L.box(g, at - ww / 2, at + ww / 2, y0, y1, Z1, Z1 + dd, rock, {});
    else if (side === 2) L.box(g, X0 - dd, X0, y0, y1, at - ww / 2, at + ww / 2, rock, {});
    else L.box(g, X1, X1 + dd, y0, y1, at - ww / 2, at + ww / 2, rock, {});
  }
  // the cloud sea, far below
  const S = 700;
  if (!sea) g.quad([-S, -34, -S - 12], [S, -34, -S - 12], [S, -34, S - 12], [-S, -34, S - 12], [0, 1, 0], Mat.Stone, [[0, 0], [70, 0], [70, 70], [0, 70]], 1);
  if (sea) {
    // green islands on the horizon, and a few rocks nearer in
    for (let k = 0; k < 10; k++) mountain((k / 10) * Math.PI * 2 + R() * 0.4, 190 + R() * 140, 16 + R() * 40, 40 + R() * 50, 9);
    for (let k = 0; k < 8; k++) mountain((k / 8) * Math.PI * 2 + R() * 0.6, 85 + R() * 40, 5 + R() * 7, 6 + R() * 8, 9);
    return;
  }
  // the great peaks: biggest to the north, behind the monastery
  for (let k = 0; k < 15; k++) {
    const ang = (k / 15) * Math.PI * 2 + R() * 0.25;
    const north = Math.max(0, -Math.sin(ang));
    mountain(ang, 250 + R() * 70, 90 + R() * 70 + north * 60, 70 + R() * 50, 0.7 + R() * 0.1);
  }
  // nearer ridges just breaking the cloud
  for (let k = 0; k < 18; k++) {
    const ang = (k / 18) * Math.PI * 2 + R() * 0.3;
    mountain(ang, 150 + R() * 40, 30 + R() * 28, 30 + R() * 25, 0.9);
  }
}

// ---------------------------------------------------------------- island pieces

/** A lighthouse: a stone plinth, a tapering white tower with red bands, a gallery, a glass lantern room and a copper cap. */
function lighthouse(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = m.h;
  const r = lighthouseRadius(m), top = H - 4.2, rt = r * 0.68;
  // the plinth (its box is the collision): a moulded cap and a door
  for (const { f, len } of faces(x0, z0, x1, z1)) f.box(g, -len / 2 - 0.05, len / 2 + 0.05, 0.9, 1.0, 0, 0.08, Mat.Frame, { skip: 1 });
  // the tower, in bands
  const nb = 6;
  for (let k = 0; k < nb; k++) {
    const y0 = 1.0 + ((top - 1.0) * k) / nb, y1 = 1.0 + ((top - 1.0) * (k + 1)) / nb;
    const ra = r + (rt - r) * (k / nb), rb = r + (rt - r) * ((k + 1) / nb);
    lathe(g, cx, cz, [[ra, y0], [rb, y1]], 20, k % 2 ? Mat.Accent : Mat.Stone);
  }
  // a door at the foot, facing south, and small windows up the tower
  const F = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
  F.box(g, -0.5, 0.5, 1.0, 3.1, r - 0.05, r + 0.06, Mat.Door, {});
  F.box(g, -0.62, 0.62, 3.1, 3.3, r - 0.05, r + 0.12, Mat.Frame, {});
  for (const y of [7, 11.5]) if (y < top - 1) { const rr = r + (rt - r) * ((y - 1) / (top - 1)); F.box(g, -0.25, 0.25, y, y + 0.8, rr - 0.05, rr + 0.05, Mat.Window, {}); }
  // the gallery: a deck on corbels and a railing
  lathe(g, cx, cz, [[rt, top - 0.4], [rt + 0.9, top], [rt + 0.9, top + 0.15], [0, top + 0.16]], 20, Mat.Frame);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, px = cx + Math.cos(a) * (rt + 0.8), pz = cz + Math.sin(a) * (rt + 0.8);
    new Frame([px, 0, pz], [1, 0, 0], [0, 0, 1]).box(g, -0.03, 0.03, top + 0.15, top + 1.05, -0.03, 0.03, Mat.Metal, {});
  }
  lathe(g, cx, cz, [[rt + 0.84, top + 1.0], [rt + 0.84, top + 1.08], [rt + 0.76, top + 1.08]], 20, Mat.Metal);
  // the lantern room: glass round a lit lamp, iron mullions, a copper dome and a vane
  const rl = rt * 0.72;
  lathe(g, cx, cz, [[rl, top + 0.16], [rl, top + 0.7]], 12, Mat.Metal);
  lathe(g, cx, cz, [[rl, top + 0.7], [rl, top + 2.4]], 12, Mat.Window);
  lathe(g, cx, cz, [[rl * 0.5, top + 0.9], [rl * 0.55, top + 1.5], [rl * 0.35, top + 2.1]], 10, Mat.Lamp);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, px = cx + Math.cos(a) * rl, pz = cz + Math.sin(a) * rl;
    new Frame([px, 0, pz], [1, 0, 0], [0, 0, 1]).box(g, -0.04, 0.04, top + 0.7, top + 2.4, -0.04, 0.04, Mat.Metal, {});
  }
  lathe(g, cx, cz, [[rl + 0.15, top + 2.4], [rl + 0.15, top + 2.55], [rl * 0.85, top + 2.9], [rl * 0.45, top + 3.4], [0.12, top + 3.7], [0, top + 3.75]], 14, Mat.Roof);
  F.box(g, -0.04, 0.04, top + 3.7, H, -0.04, 0.04, Mat.Metal, {});
  F.box(g, -0.5, 0.5, H - 0.4, H - 0.34, -0.03, 0.03, Mat.Metal, {});
}

/** A cannon on a timber carriage, pointing out along its long side. */
function cannon(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, H = m.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const alongX = x1 - x0 >= z1 - z0, len = alongX ? x1 - x0 : z1 - z0, w = alongX ? z1 - z0 : x1 - x0;
  const F = alongX ? new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]) : new Frame([cx, 0, cz], [0, 0, 1], [1, 0, 0]);
  const hl = len / 2, hw = w / 2;
  // the carriage: two cheeks stepping down to the front, an axle bed, four wheels
  for (const sd of [-1, 1]) {
    const d0 = sd < 0 ? -hw + 0.08 : hw - 0.24, d1 = d0 + 0.16;
    F.box(g, -hl + 0.1, hl * 0.2, 0.25, H * 0.62, d0, d1, Mat.Plank, {});
    F.box(g, hl * 0.2, hl * 0.55, 0.25, H * 0.48, d0, d1, Mat.Plank, {});
    for (const s of [-hl + 0.4, hl * 0.35]) F.box(g, s - 0.26, s + 0.26, 0.0, 0.52, sd < 0 ? -hw : hw - 0.08, sd < 0 ? -hw + 0.08 : hw, Mat.Plank, {});
  }
  F.box(g, -hl + 0.1, hl * 0.55, 0.22, 0.36, -hw + 0.08, hw - 0.08, Mat.Plank, {});
  // the barrel: an iron tube in steps, wider at the breech, with a muzzle ring
  const y = H - 0.26;
  const seg: [number, number, number][] = [[-hl + 0.15, -hl * 0.55, 0.26], [-hl * 0.55, hl * 0.3, 0.21], [hl * 0.3, hl - 0.12, 0.18], [hl - 0.12, hl - 0.02, 0.22]];
  for (const [a, b, rr] of seg) F.box(g, a, b, y - rr, y + rr, -rr, rr, Mat.Metal, {});
  F.box(g, -hl + 0.02, -hl + 0.15, y - 0.1, y + 0.1, -0.1, 0.1, Mat.Metal, {});
}

// ---------------------------------------------------------------- windows through a wall

/**
 * A window cut through a wall (a sill you can't climb, a lintel you can't duck under) is
 * dressed so it reads as built, not as a hole: a stone sill and jambs, a timber lintel
 * across the top of the opening, and iron bars you can see and shoot through.
 */
function windowFrames(g: Geo, L: Layout): void {
  const SILL = 1.1, LINTEL = 2.0;
  const open = (x: number, z: number) => L.open.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
  for (const w of L.window) {
    const [x0, z0, x1, z1] = w, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    // which way you look through it: across x (the wall's thickness is along x) or across z
    const acrossX = open(x0 - 0.3, cz) && open(x1 + 0.3, cz);
    const F = acrossX ? new Frame([cx, 0, cz], [0, 0, 1], [1, 0, 0]) : new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
    const len = acrossX ? z1 - z0 : x1 - x0, depth = acrossX ? x1 - x0 : z1 - z0;
    const hl = len / 2, hd = depth / 2;
    // the sill: a stone slab proud of both faces, with a drip edge
    F.box(g, -hl - 0.12, hl + 0.12, SILL - 0.02, SILL + 0.08, -hd - 0.08, hd + 0.08, Mat.Stone, {});
    // jambs: stone dressing down the sides of the opening, flush with the reveal
    for (const s of [-hl, hl - 0.18]) F.box(g, s, s + 0.18, SILL + 0.08, LINTEL, -hd - 0.04, hd + 0.04, Mat.Stone, { skip: 4 | 8 });
    // the lintel: a timber beam across the top, its underside the soffit you see
    F.box(g, -hl - 0.2, hl + 0.2, LINTEL - 0.06, LINTEL + 0.22, -hd - 0.06, hd + 0.06, Mat.Plank, {});
    // iron bars, a rail top and bottom
    const n = Math.max(2, Math.round(len / 0.32));
    for (let k = 1; k < n; k++) {
      const s = -hl + 0.18 + ((len - 0.36) * k) / n;
      F.box(g, s - 0.022, s + 0.022, SILL + 0.08, LINTEL - 0.06, -0.022, 0.022, Mat.Metal, {});
    }
    for (const y of [SILL + 0.05, LINTEL - 0.06]) F.box(g, -hl + 0.18, hl - 0.18, y - 0.03, y + 0.03, -0.03, 0.03, Mat.Metal, {});
  }
}

// ---------------------------------------------------------------- festival town

/** a tapered four-sided limb from a to b (radius r0 to r1) */
function limb(g: Geo, a: V3, b: V3, r0: number, r1: number, mat: number): void {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 1;
  const t: V3 = [d[0] / L, d[1] / L, d[2] / L];
  const up: V3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cr = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const u0 = cr(up, t), ul = Math.hypot(...u0) || 1, u: V3 = [u0[0] / ul, u0[1] / ul, u0[2] / ul], v = cr(t, u);
  const ring = (c: V3, r: number) => [0, 1, 2, 3].map((k) => {
    const an = (k / 4) * Math.PI * 2 + Math.PI / 4, cs = Math.cos(an) * r, sn = Math.sin(an) * r;
    return [c[0] + u[0] * cs + v[0] * sn, c[1] + u[1] * cs + v[1] * sn, c[2] + u[2] * cs + v[2] * sn] as V3;
  });
  const A = ring(a, r0), B = ring(b, r1);
  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4, an = ((k + 0.5) / 4) * Math.PI * 2 + Math.PI / 4;
    const n: V3 = [u[0] * Math.cos(an) + v[0] * Math.sin(an), u[1] * Math.cos(an) + v[1] * Math.sin(an), u[2] * Math.cos(an) + v[2] * Math.sin(an)];
    g.quad(A[k], A[k2], B[k2], B[k], n, mat, [[0, 0], [r0, 0], [r1, L * 0.5], [0, L * 0.5]]);
  }
}

/** the limbs of a court's great cherry, out to where its blossom clouds hang (see foliage.ts) */
export function cherryLimbs(cx: number, cz: number, base: number): [V3, V3, number, number][] {
  const out: [V3, V3, number, number][] = [];
  const fork: V3 = [cx + 0.3, base + 3.6, cz - 0.2];
  out.push([[cx, base, cz], fork, 0.8, 0.55]);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + 0.4, rr = 4.2 + (k % 3) * 0.8, y = base + 4.6 + (k % 2) * 1.6;
    const mid: V3 = [cx + Math.cos(a) * rr * 0.45, y - 0.4, cz + Math.sin(a) * rr * 0.45];
    const tip: V3 = [cx + Math.cos(a + 0.25) * rr, y + 0.5, cz + Math.sin(a + 0.25) * rr];
    out.push([fork, mid, 0.42, 0.28], [mid, tip, 0.28, 0.1]);
  }
  out.push([fork, [cx - 0.4, base + 8.6, cz + 0.3], 0.38, 0.12]);
  return out;
}

/**
 * The great cherry tree: a dry-stone mound with a dark granite cap, a sacred straw rope round
 * the trunk with white paper streamers, a low timber fence round the top and lanterns hung
 * from the limbs. The mound's box is the collision; everything else stands on top of it.
 */
function sakura(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = m.h;
  const hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  // the mound: coursed stone faces with a granite cap overhanging a hand's width
  for (const { f, len } of faces(x0, z0, x1, z1)) {
    for (const y of [0.55, 1.1, 1.65]) f.box(g, -len / 2, len / 2, y - 0.03, y + 0.03, 0, 0.03, Mat.Metal, { skip: 1 | 16 | 32 });
    f.box(g, -len / 2 - 0.06, len / 2 + 0.06, H - 0.18, H + 0.04, 0, 0.06, Mat.Metal, { skip: 1 });
    // a lantern niche in the middle of each face
    f.box(g, -0.3, 0.3, 0.7, 1.3, 0, 0.02, Mat.Metal, { skip: 1 | 16 | 32, fit: true });
    f.box(g, -0.16, 0.16, 0.8, 1.15, 0.01, 0.05, Mat.Lamp, { skip: 1 });
  }
  // the fence round the top: posts and two rails, waist high above the cap
  for (const { f, len } of faces(x0 + 0.25, z0 + 0.25, x1 - 0.25, z1 - 0.25)) {
    const n = Math.max(3, Math.round(len / 0.9));
    for (let k = 0; k <= n; k++) { const s = -len / 2 + (len * k) / n; f.box(g, s - 0.05, s + 0.05, H + 0.04, H + 0.75, -0.05, 0.05, Mat.Plank, {}); }
    for (const y of [H + 0.35, H + 0.66]) f.box(g, -len / 2, len / 2, y, y + 0.06, -0.03, 0.03, Mat.Plank, {});
  }
  void hx; void hz;
  // the trunk: a gnarled bark column, flaring at the root
  lathe(g, cx, cz, [[0.95, H + 0.04], [0.82, H + 0.4], [0.62, H + 1.4], [0.56, H + 2.6], [0.6, H + 3.4], [0.5, H + 3.8]], 10, Mat.Bark);
  for (const [a, b, r0, r1] of cherryLimbs(cx, cz, H + 0.2)) if (r0 < 0.7) limb(g, a, b, r0, r1, Mat.Bark);
  // the sacred rope: a thick twisted band with paper streamers hanging from it
  lathe(g, cx, cz, [[0.66, H + 1.55], [0.74, H + 1.65], [0.74, H + 1.85], [0.66, H + 1.95]], 12, Mat.Stone);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, px = cx + Math.cos(a) * 0.76, pz = cz + Math.sin(a) * 0.76;
    const pf = new Frame([px, 0, pz], [-Math.sin(a), 0, Math.cos(a)], [Math.cos(a), 0, Math.sin(a)]);
    pf.box(g, -0.07, 0.07, H + 1.15, H + 1.55, 0, 0.01, Mat.Stone, {});
    pf.box(g, -0.09, 0.05, H + 0.95, H + 1.2, 0.0, 0.01, Mat.Stone, {});
  }
  // paper lanterns hung under the limbs
  for (const [, b, r0] of cherryLimbs(cx, cz, H + 0.2)) {
    if (r0 > 0.3) continue;
    hanging(g, b[0], b[1] - 0.2, b[2], 0.8);
  }
}

/** a round paper lantern on a cord: a glowing barrel with dark caps top and bottom */
function hanging(g: Geo, x: number, y: number, z: number, drop: number): void {
  new Frame([x, 0, z], [1, 0, 0], [0, 0, 1]).box(g, -0.015, 0.015, y - drop + 0.42, y, -0.015, 0.015, Mat.Metal, {});
  const b = y - drop;
  lathe(g, x, z, [[0.12, b], [0.2, b + 0.05], [0.24, b + 0.2], [0.2, b + 0.36], [0.12, b + 0.41]], 8, Mat.Lamp);
  lathe(g, x, z, [[0.0, b - 0.02], [0.13, b - 0.02], [0.13, b + 0.02]], 8, Mat.Metal);
  lathe(g, x, z, [[0.13, b + 0.4], [0.13, b + 0.44], [0.0, b + 0.44]], 8, Mat.Metal);
}

/**
 * A torii: two vermilion posts on black footings, a vermilion tie beam through them, and a
 * black top beam sweeping up at both ends over a vermilion one, with a name plaque between.
 * Only the posts reach the ground; they are the collision.
 */
function torii(g: Geo, m: LandmarkDef): void {
  const [x0, , x1] = m.r, cz = (m.r[1] + m.r[3]) / 2, H = m.h, cx = (x0 + x1) / 2;
  const posts = toriiPosts(m), r = 0.23;
  for (const p of posts) {
    const px = (p[0] + p[2]) / 2, pz = (p[1] + p[3]) / 2;
    lathe(g, px, pz, [[r, 0.45], [r * 0.9, H - 0.6]], 12, Mat.Accent);
    lathe(g, px, pz, [[0.27, 0], [0.27, 0.45], [r, 0.48]], 12, Mat.Metal);
  }
  const F = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
  const half = (x1 - x0) / 2;
  // the tie beam, poking out past the posts, and its wedges
  F.box(g, -half - 0.1, half + 0.1, H - 1.75, H - 1.45, -0.13, 0.13, Mat.Accent, {});
  // the plaque strut and the plaque
  F.box(g, -0.12, 0.12, H - 1.45, H - 0.8, -0.1, 0.1, Mat.Accent, {});
  F.box(g, -0.42, 0.42, H - 1.4, H - 0.75, -0.14, 0.14, Mat.Metal, {});
  F.box(g, -0.32, 0.32, H - 1.32, H - 0.83, -0.15, 0.15, Mat.Frame, {});
  // the lower top beam in vermilion, then the black top beam curving up at its ends
  F.box(g, -half - 0.45, half + 0.45, H - 0.8, H - 0.5, -0.18, 0.18, Mat.Accent, {});
  const n = 10, ext = half + 1.0;
  for (let k = 0; k < n; k++) {
    const s0 = -ext + (2 * ext * k) / n, s1 = -ext + (2 * ext * (k + 1)) / n;
    const lift = (s: number) => 0.28 * Math.pow(Math.abs(s) / ext, 2.4);
    const a0 = H - 0.5 + lift(s0), a1 = H - 0.5 + lift(s1);
    const p = (s: number, y: number, d: number) => F.p(s, y, d);
    const top = 0.32;
    g.quad(p(s0, a0 + top, -0.24), p(s1, a1 + top, -0.24), p(s1, a1 + top, 0.24), p(s0, a0 + top, 0.24), [0, 1, 0], Mat.Metal, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    g.quad(p(s0, a0, -0.24), p(s1, a1, -0.24), p(s1, a1 + top, -0.24), p(s0, a0 + top, -0.24), [0, 0, -1], Mat.Metal, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    g.quad(p(s0, a0, 0.24), p(s1, a1, 0.24), p(s1, a1 + top, 0.24), p(s0, a0 + top, 0.24), [0, 0, 1], Mat.Metal, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    g.quad(p(s0, a0, -0.24), p(s1, a1, -0.24), p(s1, a1, 0.24), p(s0, a0, 0.24), [0, -1, 0], Mat.Metal, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  // paper lanterns hung from the tie beam's ends
  for (const s of [-half + 0.9, half - 0.9]) hanging(g, cx + s, H - 1.45, cz, 0.7);
}

/**
 * A stone lantern: a wide foot, a round shaft, a platform, the fire box with its windows
 * glowing, a broad roof with curled-up corners and a jewel on top. All inside its footprint.
 */
function toro(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = m.h;
  const w = Math.min(x1 - x0, z1 - z0) / 2;
  const F = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
  const k = H / 1.9;
  F.box(g, -w * 0.85, w * 0.85, 0, 0.18 * k, -w * 0.85, w * 0.85, Mat.Stone, { skip: 4 });
  lathe(g, cx, cz, [[w * 0.55, 0.18 * k], [w * 0.4, 0.3 * k], [w * 0.24, 0.42 * k], [w * 0.22, 0.85 * k], [w * 0.4, 0.95 * k]], 10, Mat.Stone);
  F.box(g, -w * 0.62, w * 0.62, 0.95 * k, 1.07 * k, -w * 0.62, w * 0.62, Mat.Stone, {});
  // the fire box: stone corners, glowing paper in its windows
  const fb = w * 0.42, y0 = 1.07 * k, y1 = 1.42 * k;
  F.box(g, -fb * 0.8, fb * 0.8, y0, y1, -fb * 0.8, fb * 0.8, Mat.Lamp, {});
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) F.box(g, sx * fb - 0.06, sx * fb + 0.06, y0, y1, sz * fb - 0.06, sz * fb + 0.06, Mat.Stone, {});
  // the roof: a low pyramid out to the footprint's edge, corners curled up
  const R = w * 1.0, ry = y1, rt = y1 + 0.32 * k, e = 0.07;
  const C: V3[] = [[cx - R, ry + e, cz - R], [cx + R, ry + e, cz - R], [cx + R, ry + e, cz + R], [cx - R, ry + e, cz + R]];
  const M: V3[] = [[cx, ry, cz - R], [cx + R, ry, cz], [cx, ry, cz + R], [cx - R, ry, cz]];
  const T: V3 = [cx, rt, cz];
  const ns: V3[] = [[0, 0.8, -1], [1, 0.8, 0], [0, 0.8, 1], [-1, 0.8, 0]];
  for (let i = 0; i < 4; i++) {
    const a = C[i], b = C[(i + 1) % 4], mid = M[i];
    g.tri(a, mid, T, ns[i], Mat.Stone, [[0, 0], [R, 0], [R * 0.5, R]]);
    g.tri(mid, b, T, ns[i], Mat.Stone, [[0, 0], [R, 0], [R * 0.5, R]]);
  }
  g.quad(C[0], C[1], C[2], C[3], [0, -1, 0], Mat.Stone, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  lathe(g, cx, cz, [[w * 0.16, rt - 0.02], [w * 0.2, rt + 0.08 * k], [w * 0.12, rt + 0.16 * k], [0, H]], 8, Mat.Stone);
}

/**
 * A five-storey pagoda standing among the houses: dark timber storeys with vermilion rails,
 * blue-grey tiled roofs that sweep up at the corners, a warm lamp line under every eave and
 * a bronze spire of nine rings. The houses round it are its collision; it starts above them.
 */
function pagoda(g: Geo, m: LandmarkDef): void {
  const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = m.h;
  const W = Math.min(x1 - x0, z1 - z0) / 2;
  const F = new Frame([cx, 0, cz], [1, 0, 0], [0, 0, 1]);
  const roof = (y: number, o: number, rise: number) => {
    const e = 0.55;
    const A: V3 = [cx - o, y + e, cz - o], B: V3 = [cx + o, y + e, cz - o], C: V3 = [cx + o, y + e, cz + o], D: V3 = [cx - o, y + e, cz + o];
    const mA: V3 = [cx, y, cz - o], mB: V3 = [cx + o, y, cz], mC: V3 = [cx, y, cz + o], mD: V3 = [cx - o, y, cz];
    const ri = Math.max(0.3, o * 0.55);
    const P: V3 = [cx - ri, y + rise, cz - ri], Q: V3 = [cx + ri, y + rise, cz - ri], Rr: V3 = [cx + ri, y + rise, cz + ri], S: V3 = [cx - ri, y + rise, cz + ri];
    const side = (a: V3, mid: V3, b: V3, p: V3, q: V3, n: V3) => {
      const pq: V3 = [(p[0] + q[0]) / 2, p[1], (p[2] + q[2]) / 2];
      g.quad(a, mid, pq, p, n, Mat.RoofTile, [[0, 0], [o, 0], [o, rise], [0, rise]]);
      g.quad(mid, b, q, pq, n, Mat.RoofTile, [[0, 0], [o, 0], [o, rise], [0, rise]]);
    };
    side(A, mA, B, P, Q, [0, 0.6, -1]); side(B, mB, C, Q, Rr, [1, 0.6, 0]); side(C, mC, D, Rr, S, [0, 0.6, 1]); side(D, mD, A, S, P, [-1, 0.6, 0]);
    g.quad(P, Q, Rr, S, [0, 1, 0], Mat.RoofTile, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    g.quad(A, B, C, D, [0, -1, 0], Mat.Plank, [[0, 0], [o * 2, 0], [o * 2, o * 2], [0, o * 2]]);
    // a line of warm lamps along each eave
    for (const [p, q] of [[A, B], [B, C], [C, D], [D, A]] as const) {
      const n = Math.max(3, Math.round(o * 1.6));
      for (let k = 1; k < n; k++) {
        const t = k / n, lx = p[0] + (q[0] - p[0]) * t, lz = p[2] + (q[2] - p[2]) * t;
        const ly = y + e * Math.pow(Math.abs(t - 0.5) * 2, 2) - 0.25;
        new Frame([lx, 0, lz], [1, 0, 0], [0, 0, 1]).box(g, -0.09, 0.09, ly - 0.22, ly, -0.09, 0.09, Mat.Lamp, {});
      }
    }
  };
  const base = 5.0, storey = (H - base - 7) / 5;
  for (let k = 0; k < 5; k++) {
    const w = W * (1 - k * 0.12) * 0.62, y = base + storey * k;
    // the storey: dark timber walls with a glowing paper screen in each face, a vermilion rail
    F.box(g, -w, w, y, y + storey * 0.7, -w, w, Mat.Plank, { skip: 4 });
    for (const { f } of faces(cx - w, cz - w, cx + w, cz + w)) {
      f.box(g, -w * 0.45, w * 0.45, y + storey * 0.12, y + storey * 0.58, 0, 0.04, Mat.Lamp, { skip: 1 });
      for (const s of [-w * 0.15, w * 0.15]) f.box(g, s - 0.04, s + 0.04, y + storey * 0.12, y + storey * 0.58, 0.04, 0.07, Mat.Plank, { skip: 1 });
      f.box(g, -w - 0.3, w + 0.3, y + 0.05, y + 0.22, 0.25, 0.32, Mat.Accent, {});
    }
    roof(y + storey * 0.7, W * (1 - k * 0.12), storey * 0.42);
  }
  // the spire
  const s0 = base + storey * 5 - storey * 0.3 + storey * 0.42, s1 = H;
  const prof: [number, number][] = [];
  const nr = 9;
  for (let k = 0; k < nr; k++) {
    const y0 = s0 + 1 + ((s1 - s0 - 2.5) * k) / nr, y1 = s0 + 1 + ((s1 - s0 - 2.5) * (k + 1)) / nr;
    prof.push([0.22, y0], [0.42, y0 + (y1 - y0) * 0.4], [0.22, y1]);
  }
  lathe(g, cx, cz, [[0.6, s0], [0.6, s0 + 0.6], [0.3, s0 + 1]], 10, Mat.Metal);
  lathe(g, cx, cz, prof, 10, Mat.Frame);
  lathe(g, cx, cz, [[0.1, s1 - 1.5], [0.35, s1 - 1.1], [0.1, s1 - 0.5], [0, s1]], 10, Mat.Frame);
}
