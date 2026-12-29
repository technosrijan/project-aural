/**
 * A hand whose fingers bend, for reloads (the hands at rest are sculpted shut: fpHands.ts). Plain
 * numbers, no three.js, so it can be tried and tested without a screen.
 *
 * The hand's own space, for a left hand (a right hand is its mirror): the palm faces +x, the fingers
 * point ahead (-z), the index is on top (+y); metres. scripts/guns/reload.py draws the glove in this
 * space, half open, and marks which bones carry each vertex. A pose is a list of numbers: for every
 * finger where it starts and, for each of its three bones, how far it is bent toward the palm, how far
 * it leans up, and how long it is. So any two poses blend by blending their numbers.
 */
export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];
/** a place and a turn */
export interface Rigid { p: V3; q: Q4 }
export type Pose = Float64Array;

const F = 5, PER = 12;
export const POSE = F * PER + 3;

// ---------------------------------------------------------------- turning things

export const mulQ = (a: Q4, b: Q4): Q4 => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const turn = (q: Q4, v: V3): V3 => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
export const mul = (a: Rigid, b: Rigid): Rigid => { const p = turn(a.q, b.p); return { p: [a.p[0] + p[0], a.p[1] + p[1], a.p[2] + p[2]], q: mulQ(a.q, b.q) }; };
export const inv = (a: Rigid): Rigid => { const q: Q4 = [-a.q[0], -a.q[1], -a.q[2], a.q[3]], p = turn(q, a.p); return { p: [-p[0], -p[1], -p[2]], q }; };
export const at = (a: Rigid, v: V3): V3 => { const p = turn(a.q, v); return [a.p[0] + p[0], a.p[1] + p[1], a.p[2] + p[2]]; };
/** x pitch, y yaw, z roll in the order the gun is turned (three's 'YXZ') */
export function euler(r: V3): Q4 {
  const c1 = Math.cos(r[0] / 2), c2 = Math.cos(r[1] / 2), c3 = Math.cos(r[2] / 2), s1 = Math.sin(r[0] / 2), s2 = Math.sin(r[1] / 2), s3 = Math.sin(r[2] / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
}
export function slerp(a: Q4, b: Q4, t: number): Q4 {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d = Math.min(1, d * s);
  let u = 1 - t, v = t;
  if (d < 0.9995) { const o = Math.acos(d), n = Math.sin(o); u = Math.sin(u * o) / n; v = Math.sin(v * o) / n; }
  v *= s; const q: Q4 = [a[0] * u + b[0] * v, a[1] * u + b[1] * v, a[2] * u + b[2] * v, a[3] * u + b[3] * v];
  const l = Math.hypot(q[0], q[1], q[2], q[3]); return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

// ---------------------------------------------------------------- poses

type Chain = [V3, V3, V3, V3];
function fromChains(rows: Chain[], wrist: V3): Pose {
  const o = new Float64Array(POSE);
  rows.forEach((c, f) => {
    const i = f * PER; o[i] = c[0][0]; o[i + 1] = c[0][1]; o[i + 2] = c[0][2];
    for (let k = 0; k < 3; k++) {
      const d = [c[k + 1][0] - c[k][0], c[k + 1][1] - c[k][1], c[k + 1][2] - c[k][2]], l = Math.hypot(d[0], d[1], d[2]);
      o[i + 3 + k] = Math.atan2(d[0], -d[2]); o[i + 6 + k] = Math.asin(d[1] / l); o[i + 9 + k] = l;
    }
  });
  o[60] = wrist[0]; o[61] = wrist[1]; o[62] = wrist[2];
  return o;
}
const D = Math.PI / 180;
const BASE: V3[] = [[-.037, .0165, -.020], [-.037, -.0035, -.020], [-.037, -.0235, -.020], [-.037, -.0435, -.020], [-.034, .018, .018]];
const LEN = [[.031, .034, .026], [.032, .036, .028], [.031, .035, .027], [.029, .031, .024], [.0285, .0262, .0201]];
const WRIST: V3 = [-.054, -.046, .058];
/** bends and leans in degrees, a row a finger (index first, thumb last) */
function pose(bend: number[][], lean: number[][], wrist = WRIST, base = BASE): Pose {
  const o = new Float64Array(POSE);
  for (let f = 0; f < F; f++) for (let k = 0; k < 3; k++) {
    const i = f * PER; o[i + k] = base[f][k]; o[i + 3 + k] = bend[f][k] * D; o[i + 6 + k] = lean[f][Math.min(k, lean[f].length - 1)] * D; o[i + 9 + k] = LEN[f][k];
  }
  o[60] = wrist[0]; o[61] = wrist[1]; o[62] = wrist[2];
  return o;
}
const rows = (y: number[], c: (y: number, i: number) => Chain, thumb: Chain): Chain[] => [...y.map(c), thumb];

/** the glove as it was drawn (scripts/guns/reload.py: the same numbers) */
export const REST: Pose = fromChains([...[0, 1, 2, 3].map((i): Chain => {
  const s = [7, 2, -3, -8][i] * D, L = [[.031, .034, .026], [.032, .036, .028], [.031, .035, .027], [.029, .031, .024]][i];
  const pts: V3[] = [[-.037, .0165 - .02 * i, -.020]];
  L.forEach((l, k) => { const b = [12, 38, 62][k] * D, p = pts[k]; pts.push([p[0] + l * Math.sin(b) * Math.cos(s), p[1] + l * Math.sin(s), p[2] - l * Math.cos(b) * Math.cos(s)]); });
  return pts as Chain;
}), [[-.034, .018, .018], [-.0405, .036, -.003], [-.0370, .0520, -.0235], [-.0320, .0600, -.0410]]], [-.056, -.050, .058]);

/** The sculpted hands (scripts/guns/hands.py) in this space, so a bending hand can take over from one unseen. */
const under = (u: V3): V3 => [u[1] - .0205, -u[2] - .0195, -u[0] - .036];
const mirror = (u: V3): V3 => [-u[0] - .008, u[1] - .020, u[2] - .006];
export const POSES = {
  rest: REST,
  /** closed round a grip or a foregrip */
  wrap: fromChains(rows([.0135, -.0065, -.0265, -.0455], (y) => [[-.037, y + .003, -.020], [-.021, y, -.0465], [.016, y - .001, -.0495], [.0375, y - .001, -.030]], [[-.034, .018, .018], [-.0385, .033, -.006], [-.0345, .040, -.031], [-.0320, .041, -.051]]), WRIST),
  /** cupping a handguard */
  under: fromChains(rows([0, 1, 2, 3], (_, i) => { const z = -.040 + i * .02, l = -.012 + i * .0015, s = [1, 1.04, 1, .9][i]; return [under([-.016, -.0165, z + .004]), under([.020 * s, -.0140, z + l * .6]), under([.0365, .0055, z + l]), under([.0355, .0275 * s, z + l * 1.1])]; },
    [under([-.034, -.012, .012]), under([-.0400, .006, -.014]), under([-.0375, .0175, -.038]), under([-.0365, .0205, -.058])]), under([-.066, -.040, .066])),
  /** the trigger hand */
  trigger: fromChains([
    [mirror([.027, .034, -.014]), mirror([.0245, .040, -.040]), mirror([.012, .040, -.0555]), mirror([-.001, .038, -.0575])],
    ...[[.0125, .004, -.014, -.0345, -.0355, -.0268, -.017], [-.0075, .003, -.012, -.0335, -.0345, -.0265, -.015], [-.027, .004, -.008, -.0305, -.0315, -.0245, -.014]].map(([y, a, z0, z1, z2, x3, z3]): Chain => [mirror([.029, y + a, z0]), mirror([.017, y, z1]), mirror([-.013, y - .001, z2]), mirror([x3, y - .002, z3])]),
    [mirror([.004, .024, .034]), mirror([-.0215, .034, .022]), mirror([-.0285, .040, .000]), mirror([-.028, .040, -.021])]], mirror([.032, -.040, .064])),
  /** on its way to something: half shut and held together, never spread */
  open: pose([[20, 44, 62], [22, 48, 68], [25, 52, 72], [28, 56, 76], [-4, 8, 20]], [[-4], [-1], [2], [6], [32, 26, 12]]),
  /** carried half shut */
  loose: pose([[48, 108, 150], [50, 112, 154], [52, 116, 158], [54, 120, 162], [6, 36, 58]], [[-2], [-1], [1], [3], [30, 22, 8]]),
  /** clamped over the back of a slide or a cover, the fingertips down its far side */
  clamp: pose([[58, 128, 176], [60, 130, 178], [62, 132, 180], [64, 134, 182], [34, 84, 128]], [[-1], [-1], [0], [1], [26, 20, 8]]),
  /** a shut fist */
  fist: pose([[58, 142, 205], [62, 148, 210], [66, 152, 214], [68, 154, 214], [8, 48, 78]], [[2], [0], [-2], [-4], [30, 20, 6]]),
  /** a shell across the fingertips, held there by the thumb */
  shell: pose([[14, 34, 50], [15, 36, 52], [17, 40, 56], [22, 50, 72], [14, 22, 26]], [[-3], [-1], [2], [6], [18, 10, 2]]),
  /** a shell's back end between the thumb and the first two fingers, the other two shut out of its way */
  pinch: pose([[14, 34, 50], [15, 36, 52], [60, 130, 185], [64, 138, 192], [14, 22, 26]], [[-3], [0], [0], [0], [18, 10, 2]]),
} as const;
export type PoseName = keyof typeof POSES;

export function blend(a: Pose, b: Pose, t: number, out: Pose): Pose { for (let i = 0; i < POSE; i++) out[i] = a[i] + (b[i] - a[i]) * t; return out; }

// ---------------------------------------------------------------- closing on a thing

/** a box a hand can take hold of: its middle, its half sizes and its turn */
export interface Box { c: V3; h: V3; q?: Q4 }
const R = .0094;   // a gloved finger's radius
const dirOf = (p: Pose, f: number, k: number): V3 => { const i = f * PER, b = p[i + 3 + k], s = p[i + 6 + k], c = Math.cos(s); return [Math.sin(b) * c, Math.sin(s), -Math.cos(b) * c]; };
export function joints(p: Pose, f: number): Chain {
  const i = f * PER, out: V3[] = [[p[i], p[i + 1], p[i + 2]]];
  for (let k = 0; k < 3; k++) { const d = dirOf(p, f, k), l = p[i + 9 + k], a = out[k]; out.push([a[0] + d[0] * l, a[1] + d[1] * l, a[2] + d[2] * l]); }
  return out as Chain;
}
/** how far a point is from a box, less than nothing inside it */
export function clear(b: Box, hand: Rigid, v: V3): number {
  const w = at(hand, v), l = turn(b.q ? [-b.q[0], -b.q[1], -b.q[2], b.q[3]] : [0, 0, 0, 1], [w[0] - b.c[0], w[1] - b.c[1], w[2] - b.c[2]]);
  const q = [Math.abs(l[0]) - b.h[0], Math.abs(l[1]) - b.h[1], Math.abs(l[2]) - b.h[2]];
  return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(0, Math.max(q[0], q[1], q[2]));
}
function hits(p: Pose, f: number, from: number, boxes: Box[], hand: Rigid): boolean {
  const j = joints(p, f);
  for (let k = from; k < 3; k++) for (let n = 1; n <= 5; n++) {
    const t = n / 5, v: V3 = [j[k][0] + (j[k + 1][0] - j[k][0]) * t, j[k][1] + (j[k + 1][1] - j[k][1]) * t, j[k][2] + (j[k + 1][2] - j[k][2]) * t];
    for (const b of boxes) if (clear(b, hand, v) < (k === 2 ? R * .92 : R)) return true;
  }
  return false;
}
/**
 * Shuts an open hand, whose place is `hand`, on boxes in the same space: every finger bends until it
 * touches, first at its root, then further out, the way a hand closes.
 */
export function closeOn(boxes: Box[], hand: Rigid, from: Pose = POSES.open, to: Pose = POSES.fist): Pose {
  const p = Float64Array.from(from), STEP = 48;
  for (let f = 0; f < F; f++) {
    const i = f * PER, room = [0, 1, 2].map((k) => (to[i + 3 + k] - (k ? to[i + 2 + k] : 0)) - (from[i + 3 + k] - (k ? from[i + 2 + k] : 0)));
    const held = [false, false, false];
    for (let s = 0; s < STEP; s++) for (let k = 0; k < 3; k++) {
      if (held[k]) continue;
      const was = Float64Array.from(p.subarray(i, i + PER));
      for (let m = k; m < 3; m++) { p[i + 3 + m] += room[k] / STEP; }
      p[i + 6 + k] += (to[i + 6 + k] - from[i + 6 + k]) / STEP;
      if (hits(p, f, k, boxes, hand)) { p.set(was, i); held[k] = true; }
    }
  }
  // four fingers that shut as one: none left sticking out where it found nothing to touch
  for (let k = 3; k < 6; k++) { let m = 0; for (let f = 0; f < 4; f++) m += p[f * PER + k] / 4; for (let f = 0; f < 4; f++) p[f * PER + k] += (m - p[f * PER + k]) * .7; }
  return p;
}

// ---------------------------------------------------------------- bones

/** palm, three for each finger, the heel of the hand */
export const BONES = 17;
function frame(d: V3, o: number[]): void {
  // along the bone, its hinge, and across
  let hx = -d[1] * d[0], hy = 1 - d[1] * d[1], hz = -d[1] * d[2]; const l = Math.hypot(hx, hy, hz) || 1; hx /= l; hy /= l; hz /= l;
  o[0] = d[0]; o[1] = d[1]; o[2] = d[2]; o[3] = hx; o[4] = hy; o[5] = hz;
  o[6] = d[1] * hz - d[2] * hy; o[7] = d[2] * hx - d[0] * hz; o[8] = d[0] * hy - d[1] * hx;
}
const A: number[] = [], B: number[] = [], HEEL: V3 = [-.040, -.014, .026];
function bone(out: Float64Array, n: number, r0: V3, rd: V3, rl: number, p0: V3, pd: V3, pl: number): void {
  frame(rd, A); frame(pd, B); const s = pl / rl, i = n * 12;
  for (let r = 0; r < 3; r++) {
    let t = p0[r];
    for (let c = 0; c < 3; c++) { const m = B[r] * s * A[c] + B[3 + r] * A[3 + c] + B[6 + r] * A[6 + c]; out[i + c * 3 + r] = m; t -= m * r0[c]; }
    out[i + 9 + r] = t;
  }
}
const REST_J = [0, 1, 2, 3, 4].map((f) => joints(REST, f)), REST_W: V3 = [REST[60], REST[61], REST[62]];
const unit = (a: V3, b: V3): [V3, number] => { const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); return [[d[0] / l, d[1] / l, d[2] / l], l]; };
/** Where every bone takes the drawn glove for a pose: a 3 by 4 matrix each, by columns. */
export function bones(p: Pose, out = new Float64Array(BONES * 12)): Float64Array {
  out.fill(0, 0, 12); out[0] = out[4] = out[8] = 1;
  for (let f = 0; f < F; f++) { const j = joints(p, f); for (let k = 0; k < 3; k++) bone(out, 1 + f * 3 + k, REST_J[f][k], dirOf(REST, f, k), REST[f * PER + 9 + k], j[k], dirOf(p, f, k), p[f * PER + 9 + k]); }
  const [rd, rl] = unit(HEEL, REST_W), [pd, pl] = unit(HEEL, [p[60], p[61], p[62]]);
  bone(out, 16, HEEL, rd, rl, HEEL, pd, pl);
  return out;
}

/** The glove's vertices as drawn, and which two bones carry each. */
export interface Skin { n: number; pos: Float32Array; nor: Float32Array; b0: Uint8Array; b1: Uint8Array; w: Float32Array }
/** finger: 0 to 4, or 5 for the palm and its heel; down: how far along its chain (0 the palm) */
export function skin(pos: Float32Array, nor: Float32Array, finger: (i: number) => number, down: (i: number) => number): Skin {
  const n = pos.length / 3, b0 = new Uint8Array(n), b1 = new Uint8Array(n), w = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const f = Math.round(finger(i)), c = Math.max(0, Math.min(f === 5 ? 1 : 3, down(i))), k = Math.min(f === 5 ? 0 : 2, Math.floor(c));
    b0[i] = k === 0 ? 0 : f * 3 + k; b1[i] = f === 5 ? 16 : f * 3 + k + 1; w[i] = c - k;
  }
  return { n, pos, nor, b0, b1, w };
}
/** Bends the glove: writes every vertex's place and direction. */
export function bend(s: Skin, m: Float64Array, pos: Float32Array, nor: Float32Array): void {
  const { b0, b1, w } = s, P = s.pos, N = s.nor;
  for (let i = 0, o = 0; i < s.n; i++, o += 3) {
    const a = b0[i] * 12, b = b1[i] * 12, v = w[i], u = 1 - v, x = P[o], y = P[o + 1], z = P[o + 2], nx = N[o], ny = N[o + 1], nz = N[o + 2];
    const m0 = m[a] * u + m[b] * v, m1 = m[a + 1] * u + m[b + 1] * v, m2 = m[a + 2] * u + m[b + 2] * v, m3 = m[a + 3] * u + m[b + 3] * v, m4 = m[a + 4] * u + m[b + 4] * v, m5 = m[a + 5] * u + m[b + 5] * v, m6 = m[a + 6] * u + m[b + 6] * v, m7 = m[a + 7] * u + m[b + 7] * v, m8 = m[a + 8] * u + m[b + 8] * v;
    pos[o] = m0 * x + m3 * y + m6 * z + m[a + 9] * u + m[b + 9] * v; pos[o + 1] = m1 * x + m4 * y + m7 * z + m[a + 10] * u + m[b + 10] * v; pos[o + 2] = m2 * x + m5 * y + m8 * z + m[a + 11] * u + m[b + 11] * v;
    const p = m0 * nx + m3 * ny + m6 * nz, q = m1 * nx + m4 * ny + m7 * nz, r = m2 * nx + m5 * ny + m8 * nz, l = 1 / (Math.sqrt(p * p + q * q + r * r) || 1);
    nor[o] = p * l; nor[o + 1] = q * l; nor[o + 2] = r * l;
  }
}
