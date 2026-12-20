import { Mat } from '../sim/mapTypes';
import type { Layout, LandmarkDef } from '../sim/layouts';
import { BRIDGE_Y } from '../sim/fromLayout';
import { Frame, Geo, type V3 } from './geo';

/**
 * The hand-made pieces a map is remembered by: a clock tower, a fountain, a parked
 * tram, a moored boat, stone bridges over the streets and the arcade of a loggia.
 *
 * Their collision is plain boxes (src/sim/fromLayout.ts); this file only dresses
 * them. Below 2.3 m nothing stands more than 0.1 m proud of a collision box, so the
 * dressing never changes how the map plays; anything bigger sits above head height.
 */

export interface LandmarkStyle { roofs: 'pitched' | 'flat' }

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
    anchors.push({ kind: m.kind, x: (m.r[0] + m.r[2]) / 2, y: 0, z: (m.r[1] + m.r[3]) / 2 });
  }
  for (const r of L.bridges ?? []) bridge(g, r, style);
  loggias(g, L, style);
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
