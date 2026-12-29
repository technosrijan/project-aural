/**
 * The forearm behind a hand that is off the gun: which way it runs, how it is turned, and where the wrist
 * between the two is. The elbow swings a little after the hand, the wrist takes the rest, and the forearm
 * turns with the palm, so a hand is never set on an arm at an angle no wrist can make
 * (tests/unit/reloadArms.test.ts holds every reload to that). Plain numbers, no three.js, in front of the eye.
 */
import { turn, inv, mulQ, type Q4, type Rigid, type V3 } from './handPose';

/** elbows in camera space: a rifle's support arm reaches forward; a pistol's two arms come in from the bottom corners */
export const ELBOW: Record<'r' | 'l' | 'pr' | 'pl', V3> = { r: [.24, -.42, .06], l: [-.24, -.46, -.04], pr: [.3, -.42, .02], pl: [-.28, -.42, .02] };
export const elbowOf = (right: boolean, pistol: boolean): V3 => ELBOW[right ? (pistol ? 'pr' : 'r') : pistol ? 'pl' : 'l'];

const D = Math.PI / 180;
/** how much of the hand's own direction the elbow follows, and how far it can swing (rad); how much of the palm's turn the forearm takes */
const FOLLOW = 0.55, SWING = 30 * D, TURN = 0.6;
/** the heel of the palm in the hand's space, and how far behind it the wrist is */
const HEEL: V3 = [-.040, -.014, .026], NECK = 0.047;

const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** a turned by t about the unit axis k */
const about = (a: V3, k: V3, t: number): V3 => { const c = Math.cos(t), s = Math.sin(t), d = dot(a, k) * (1 - c), x = cross(k, a); return [a[0] * c + x[0] * s + k[0] * d, a[1] * c + x[1] * s + k[1] * d, a[2] * c + x[2] * s + k[2] * d]; };
/** a frame looking along d with its y up, as a turn */
function facing(d: V3): Q4 {
  const z: V3 = [-d[0], -d[1], -d[2]], x = unit(cross([0, 1, 0], z)), y = cross(z, x), t = x[0] + y[1] + z[2];
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}

/** A hand straight on its forearm at a place in front of the eye, turned about it by roll degrees (0: thumb up). */
export function straight(p: V3, elbow: V3, roll: number): Q4 {
  const t = roll * D / 2;
  return mulQ(facing(unit([p[0] - elbow[0], p[1] - elbow[1], p[2] - elbow[2]])), [0, 0, Math.sin(t), Math.cos(t)]);
}

export interface Forearm {
  /** the wrist, in the hand's own space (a right hand's too: not mirrored) and in front of the eye */
  local: V3; wrist: V3;
  /** the way it runs, from the elbow to the wrist, and its own up */
  dir: V3; up: V3;
  /** how far the wrist is bent and turned (rad) */
  bend: number; twist: number;
}
/** hand: its place in front of the eye; rest: the wrist of its pose; off: 0 on its grip, where the arm is as at rest, to 1 away from it */
export function forearm(hand: Rigid, rest: V3, elbow: V3, right: boolean, off: number): Forearm {
  const m = right ? -1 : 1, place = (v: V3): V3 => { const w = turn(hand.q, [v[0] * m, v[1], v[2]]); return [hand.p[0] + w[0], hand.p[1] + w[1], hand.p[2] + w[2]]; };
  const ahead = turn(hand.q, [0, 0, -1]);
  const from = place(rest), way = (w: V3): V3 => unit([w[0] - elbow[0], w[1] - elbow[1], w[2] - elbow[2]]);
  let base = way(from), dir = base, bend = 0, wrist = from, local = rest;
  if (off > 0) for (let n = 0; n < 2; n++) {
    base = way(wrist);
    const a = Math.acos(Math.max(-1, Math.min(1, dot(base, ahead)))), k = cross(base, ahead), l = len(k), s = Math.min(a * FOLLOW, SWING) * off;
    dir = l > 1e-6 ? about(base, [k[0] / l, k[1] / l, k[2] / l], s) : base; bend = a - s;
    // the glove's neck bends half way between the palm and the forearm
    const back = turn(inv(hand).q, unit([-dir[0] - ahead[0], -dir[1] - ahead[1], -dir[2] - ahead[2]]));
    local = [0, 1, 2].map((c) => rest[c] + (HEEL[c] + back[c] * NECK * (c === 0 ? m : 1) - rest[c]) * off) as V3;
    wrist = place(local);
  }
  const x = unit(cross([0, 1, 0], dir)), y = cross(dir, x), h = turn(hand.q, [0, 1, 0]);
  const twist = Math.atan2(-dot(h, x), dot(h, y));
  return { local, wrist, dir, up: off > 0 ? about(y, dir, twist * TURN * off) : y, bend, twist };
}
