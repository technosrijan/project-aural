import { Mat, type MapLook } from '../sim/mapTypes';
import { Frame, Geo, type V3 } from './geo';

/**
 * The lobby's stage: a rooftop terrace in the map's own building style, high over the streets, with the best thing
 * on the map rising behind it. It is put where the map's `lobby` says (mapTypes.ts), is only drawn in the lobby,
 * and is nothing to the match: no collision, no shadow, no part in the light bake.
 *
 * Its rail is low and open, so the town shows through behind your agent's knees.
 */

/** the camera's height over the terrace, and how far ahead your agent stands (metres) */
export const EYE = 0.8, AHEAD = 4.5;
/** how far behind your agent the rail runs */
const BACK = 2.0;

interface Style {
  floor: Mat; edge: Mat; post: Mat; cap: Mat; rail: Mat;
  /** what stands on a post */
  top: 'ball' | 'dome' | 'point' | 'finial' | 'lantern' | 'none';
  /** post spacing, thickness and height; heights of the rails between them */
  every: number; thick: number; high: number; rails: readonly number[];
  /** a row of small uprights under the top rail */
  bars?: number;
  /** a strip of light along the edge */
  glow?: boolean;
}

function styleOf(K: MapLook): Style {
  if (K.pink || K.agra) return { floor: Mat.Trim, edge: Mat.Frame, post: Mat.Wall, cap: Mat.Frame, rail: Mat.Frame, top: 'dome', every: 2.4, thick: 0.3, high: 0.5, rails: [0.42], bars: 0.3 };
  if (K.festival) return { floor: Mat.Plank, edge: Mat.Frame, post: Mat.Accent, cap: Mat.Metal, rail: Mat.Accent, top: 'lantern', every: 2.4, thick: 0.16, high: 0.62, rails: [0.3, 0.54] };
  if (K.monastery) return { floor: Mat.Trim, edge: Mat.Plank, post: Mat.Accent, cap: Mat.Frame, rail: Mat.Plank, top: 'finial', every: 2.4, thick: 0.24, high: 0.5, rails: [0.4] };
  if (K.modern) return { floor: Mat.Trim, edge: Mat.Metal, post: Mat.Metal, cap: Mat.Metal, rail: Mat.Metal, top: 'none', every: 1.8, thick: 0.07, high: 0.66, rails: [0.36, 0.64], glow: true };
  if (K.backdrop === 'sea') return { floor: Mat.Plank, edge: Mat.Frame, post: Mat.Frame, cap: Mat.Accent, rail: Mat.Batten, top: 'ball', every: 2.0, thick: 0.17, high: 0.6, rails: [0.28, 0.5] };
  if (K.roofs === 'flat') return { floor: Mat.Trim, edge: Mat.Accent, post: Mat.Wall, cap: Mat.Accent, rail: Mat.Frame, top: 'point', every: 1.5, thick: 0.34, high: 0.36, rails: [0.1] };
  return { floor: Mat.Trim, edge: Mat.Frame, post: Mat.Stone, cap: Mat.Frame, rail: Mat.Frame, top: 'ball', every: 2.4, thick: 0.3, high: 0.6, rails: [0.52], bars: 0.34 };
}

/** a ring of quads round a post, from radius r0 at y0 to r1 at y1 */
function ring(g: Geo, f: Frame, s: number, d: number, y0: number, y1: number, r0: number, r1: number, mat: Mat, n = 10): void {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, m = (a + b) / 2;
    const p = (t: number, r: number, y: number) => f.p(s + Math.cos(t) * r, y, d + Math.sin(t) * r);
    const l = Math.hypot(y1 - y0, r0 - r1) || 1, out: V3 = f.dir(Math.cos(m) * (y1 - y0) / l, (r0 - r1) / l, Math.sin(m) * (y1 - y0) / l);
    g.quad(p(a, r0, y0), p(b, r0, y0), p(b, r1, y1), p(a, r1, y1), out, mat, [[a * 0.1, y0], [b * 0.1, y0], [b * 0.1, y1], [a * 0.1, y1]]);
  }
}

/** a round thing turned on a lathe: [radius, height] from the bottom up */
function lathe(g: Geo, f: Frame, s: number, d: number, y: number, prof: readonly (readonly [number, number])[], mat: Mat, n = 10): void {
  for (let k = 0; k + 1 < prof.length; k++) ring(g, f, s, d, y + prof[k][1], y + prof[k + 1][1], prof[k][0], prof[k + 1][0], mat, n);
}

const half = (r: number, h: number, n: number, from = 0): [number, number][] => Array.from({ length: n + 1 }, (_, k) => { const a = (from + (1 - from) * (k / n)) * Math.PI / 2; return [Math.max(0.004, Math.cos(a) * r), Math.sin(a) * h]; });

export function buildTerrace(K: MapLook, eye: readonly [number, number, number], yaw: number, g = new Geo()): Geo {
  const S = styleOf(K), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  // s runs to the viewer's left, d toward the camera; the origin is under your agent
  const f = new Frame([eye[0] + fx * AHEAD, eye[1] - EYE, eye[2] + fz * AHEAD], [fz, 0, -fx], [-fx, 0, -fz]);
  const W = 9, FRONT = AHEAD + 4;
  // the floor: boards run away from you, slabs lie in rows with a joint between
  const boards = S.floor === Mat.Plank, step = boards ? 0.24 : 1.2, gap = boards ? 0.012 : 0.018;
  f.box(g, -W, W, -0.5, -0.03, -BACK, FRONT, boards ? Mat.Bark : Mat.Stone, { skip: 1 | 2 | 4, ao: 0.35 });
  for (let s = -W; s < W; s += step) {
    if (boards) f.box(g, s + gap, s + step - gap, -0.05, 0, -BACK, FRONT, S.floor, { skip: 1 | 2 | 4 });
    else for (let d = -BACK; d < FRONT; d += step) f.box(g, s + gap, s + step - gap, -0.05, 0, d + gap, d + step - gap, S.floor, { skip: 1 | 4 });
  }
  // the edge: a low kerb with a lip
  const E = -BACK - 0.34;
  f.box(g, -W, W, -0.6, 0.1, E, -BACK, S.edge, { skip: 4 });
  f.box(g, -W, W, 0.1, 0.14, E - 0.04, -BACK + 0.04, S.edge, { skip: 4 });
  if (S.glow) f.box(g, -W, W, 0.03, 0.075, -BACK, -BACK + 0.02, Mat.Lamp, { skip: 1 | 4 });
  const mid = (E - BACK) / 2, t = S.thick / 2, y0 = 0.14;
  for (let k = -Math.ceil(W / S.every); k <= Math.ceil(W / S.every); k++) {
    // no post straight behind your agent
    const s = (k + 0.5) * S.every;
    if (Math.abs(s) > W) continue;
    f.box(g, s - t, s + t, y0, y0 + S.high, mid - t, mid + t, S.post, { skip: 4, aoLow: 0.7 });
    const y = y0 + S.high, c = t + 0.03;
    if (S.top !== 'none') f.box(g, s - c, s + c, y, y + 0.05, mid - c, mid + c, S.cap);
    if (S.top === 'ball') lathe(g, f, s, mid, y + 0.05, [[t * 0.5, 0], [t * 0.4, 0.03], ...half(t * 0.85, t * 0.85, 4, -1).map(([r, h]) => [r, h + 0.03 + t * 0.85] as [number, number])], S.cap);
    else if (S.top === 'dome') {
      lathe(g, f, s, mid, y + 0.05, [[t * 0.9, 0], [t * 1.05, 0.06], ...half(t * 1.05, t * 1.15, 4).slice(1).map(([r, h]) => [r, h + 0.06] as [number, number])], S.cap, 12);
      lathe(g, f, s, mid, y + 0.1 + t * 1.15, [[0.03, 0], [0.012, 0.05], [0.028, 0.08], [0.004, 0.17]], Mat.Lamp, 8);
    } else if (S.top === 'finial') lathe(g, f, s, mid, y + 0.05, [[t * 0.8, 0], [t * 0.95, 0.05], [t * 0.6, 0.14], [t * 0.25, 0.2], [t * 0.38, 0.25], [0.004, 0.36]], S.cap, 10);
    else if (S.top === 'point') lathe(g, f, s, mid, y + 0.05, [[t * 1.2, 0], [t * 0.9, 0.12], [0.01, 0.34]], S.cap, 4);
    else if (S.top === 'lantern') {
      f.box(g, s - t * 0.9, s + t * 0.9, y + 0.05, y + 0.29, mid - t * 0.9, mid + t * 0.9, Mat.Lamp);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) f.box(g, s + a * t - 0.012, s + a * t + 0.012, y + 0.05, y + 0.29, mid + b * t - 0.012, mid + b * t + 0.012, S.cap);
      lathe(g, f, s, mid, y + 0.29, [[t * 1.9, 0], [t * 0.5, 0.1], [0.01, 0.13]], S.cap, 4);
    }
    const next = s + S.every;
    if (next > W) continue;
    for (const r of S.rails) f.box(g, s + t, next - t, y0 + r - 0.03, y0 + r + 0.03, mid - 0.035, mid + 0.035, S.rail);
    if (S.bars) for (let b = s + t + S.bars / 2; b < next - t; b += S.bars) lathe(g, f, b, mid, y0, [[0.05, 0], [0.028, 0.05], [0.055, 0.17], [0.026, S.rails[0] - 0.08], [0.045, S.rails[0] - 0.03]], S.rail, 6);
  }
  return g;
}
