/**
 * Plays a gun's reload (arsenal/reloads.ts): where the gun, its moving parts, both hands and
 * whatever they carry are at a moment. No three.js and nothing remembered between calls, so every
 * moment can be drawn or tested on its own.
 */
import type { Key, HandKey, Reload, Space, GunKey } from '../arsenal/reloads';
import { ELBOW, elbowOf, straight } from './forearm';
import { at, blend, closeOn, euler, inv, mul, mulQ, POSE, POSES, slerp, type Pose, type PoseName, type Q4, type Rigid, type V3 } from './handPose';

const D = Math.PI / 180;
export const HOME: Rigid = { p: [0, 0, 0], q: [0, 0, 0, 1] };
const turnOf = (r?: V3): Q4 => (r ? euler([r[0] * D, r[1] * D, r[2] * D]) : [0, 0, 0, 1]);

/** where in the list a moment falls: the key before it and how far on to the next */
function find(k: { t: number }[], u: number): [number, number] {
  let i = 0; while (i < k.length - 1 && u >= k[i + 1].t) i++;
  return [i, i >= k.length - 1 ? 0 : Math.max(0, (u - k[i].t) / (k[i + 1].t - k[i].t))];
}
const herm = (a: number, b: number, m0: number, m1: number, s: number): number => { const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * b + (s3 - s2) * m1; };
/** The speed a track leaves key i with and reaches key i + 1 with: through a passing key it flows, onto a hit it is still speeding up, and everywhere else it comes to rest. */
function run(k: { t: number; f?: 1 | 2 }[], i: number, v: (i: number) => number): [number, number] {
  const h = k[i + 1].t - k[i].t;
  const out = k[i].f === 1 && i > 0 ? (v(i + 1) - v(i - 1)) / (k[i + 1].t - k[i - 1].t) * h : 0;
  const into = k[i + 1].f === 2 ? 2 * (v(i + 1) - v(i)) : k[i + 1].f === 1 && i + 2 < k.length ? (v(i + 2) - v(i)) / (k[i + 2].t - k[i].t) * h : 0;
  return [out, into];
}
function numbers(k: { t: number; f?: 1 | 2 }[], u: number, n: number, v: (i: number, c: number) => number): number[] {
  const [i, s] = find(k, u), o: number[] = [];
  for (let c = 0; c < n; c++) {
    if (s === 0) { o.push(v(i, c)); continue; }
    const [a, b] = run(k, i, (j) => v(j, c)); o.push(herm(v(i, c), v(i + 1, c), a, b, s));
  }
  return o;
}
function rigid(k: { t: number; f?: 1 | 2 }[], u: number, v: (i: number) => Rigid): Rigid {
  const [i, s] = find(k, u), a = v(i); if (s === 0) return a;
  const b = v(i + 1), seen: Rigid[] = []; const V = (j: number) => (j === i ? a : j === i + 1 ? b : (seen[j] ??= v(j)));
  const p = [0, 1, 2].map((c) => { const [m0, m1] = run(k, i, (j) => V(j).p[c]); return herm(a.p[c], b.p[c], m0, m1, s); }) as V3;
  const w = herm(0, 1, k[i].f === 1 && i > 0 ? 1 : 0, k[i + 1].f === 2 ? 2 : k[i + 1].f === 1 ? 1 : 0, s);
  return { p, q: slerp(a.q, b.q, w) };
}

/** what a gun brings to its reload: where its hands rest, in the hand's own space (handPose.ts), and how they are shut there */
export interface Holds { l: Rigid; r: Rigid; lPose: Pose; rPose: Pose; /** which way each comes off the gun, and back onto it (m) */ lOff: V3; rOff: V3; /** both hands on a pistol: the arms come from the corners */ pistol: boolean }

export interface HandNow { m: Rigid; pose: Pose; /** still exactly where it holds the gun */ rest: boolean; /** 0 on its grip to 1 well away from it (forearm.ts) */ off: number; /** its elbow, in front of the eye */ elbow: V3 }
export interface ReloadNow {
  /** added to the gun's own place and turn (radians) */
  gun: number[];
  /** every moving part, in the gun's space; missing: not drawn */
  parts: Map<string, Rigid | null>;
  l: HandNow; r: HandNow;
  /** things carried, in the gun's space */
  loose: { what: string; m: Rigid }[];
}

/** The gun's own move at a moment: x, y, z (m), then pitch, yaw, roll (rad). */
export function gunAt(k: GunKey[], u: number): number[] {
  return numbers(k, u, 6, (i, c) => (c < 3 ? k[i].p?.[c] ?? 0 : (k[i].r?.[c - 3] ?? 0) * D));
}

/** One reload, ready to play: the fingers are shut on what they hold once, here. */
export class Player {
  private readonly poses: { l: Pose[]; r: Pose[] };
  /** where parts that are out of sight will turn up */
  private readonly soon = new Map<string, Rigid>();
  private readonly out: ReloadNow = { gun: [], parts: new Map(), l: { m: HOME, pose: new Float64Array(POSE), rest: true, off: 0, elbow: ELBOW.l }, r: { m: HOME, pose: new Float64Array(POSE), rest: true, off: 0, elbow: ELBOW.r }, loose: [] };
  /** fingers already shut on something: the same magazine is taken the same way in every reload of its gun */
  private static readonly shut = new Map<string, Pose>();

  constructor(readonly def: Reload, private readonly holds: Holds) {
    const shut = (k: HandKey, right: boolean): Pose => {
      if (k.on === 'rest' || k.home) return right ? holds.rPose : holds.lPose;
      if (!k.hold) return POSES[(k.hand ?? 'open') as PoseName];
      // the thing held stands still in the key's own space
      const boxes = k.hold.map((n) => def.boxes[n]).filter(Boolean).map((b) => ({ c: b.c, h: b.h, q: turnOf(b.r) }));
      const h = k.inHand ? HOME : this.own(k);
      const id = JSON.stringify([right, boxes, h, k.from, k.hand]);
      let pose = Player.shut.get(id);
      if (!pose) Player.shut.set(id, pose = closeOn(right ? boxes.map((b) => ({ c: [-b.c[0], b.c[1], b.c[2]] as V3, h: b.h, q: [b.q[0], -b.q[1], -b.q[2], b.q[3]] as Q4 })) : boxes, right ? { p: [-h.p[0], h.p[1], h.p[2]], q: [h.q[0], -h.q[1], -h.q[2], h.q[3]] } : h, POSES[(k.from ?? 'open') as PoseName], POSES[(k.hand ?? 'fist') as PoseName]));
      return pose;
    };
    this.poses = { l: def.left.map((k) => shut(k, false)), r: (def.right ?? []).map((k) => shut(k, true)) };
  }
  private own(k: Key): Rigid { return { p: k.p ?? [0, 0, 0], q: turnOf(k.r) }; }

  /**
   * u: how far through the reload (0 to 1); seconds: how long it takes; gun: the gun's place in front of
   * the eye right now; rest: the same without the reload's own move.
   */
  at(u: number, seconds: number, place: (move: number[]) => Rigid): ReloadNow {
    const d = this.def, o = this.out;
    o.gun = gunAt(d.gun, u);
    const gun = place(o.gun), eye = inv(gun);
    const pivot = (name: string): V3 => d.pivots?.[name] ?? [0, 0, 0];
    // a key's place in the gun's space; a part turns about its pivot
    const part = (name: string, k: Key): Rigid => {
      const w = this.own(k), c = pivot(name), m: Rigid = { p: k.on === 'cam' ? w.p : [w.p[0] + c[0], w.p[1] + c[1], w.p[2] + c[2]], q: w.q };
      return mul(k.on === 'cam' ? mul(eye, m) : k.on && k.on !== 'gun' ? mul(o.parts.get(k.on) ?? HOME, m) : m, { p: [-c[0], -c[1], -c[2]], q: [0, 0, 0, 1] });
    };
    o.parts.clear(); this.soon.clear();
    for (const name in d.parts) {
      const k = d.parts[name], [i] = find(k, u);
      if (k[i].fall && u > k[i].t) {
        // let go: it falls in front of the eye, whatever the gun does next
        const m = dropped(mul(place(gunAt(d.gun, k[i].t)), part(name, k[i])), pivot(name), k[i].fall!, (u - k[i].t) * seconds);
        o.parts.set(name, m && mul(eye, m));
      } else o.parts.set(name, k[i].hide ? null : rigid(k, u, (j) => part(name, k[j])));
      // a hand can be on its way to a thing that isn't out yet
      if (k[i].hide) { const n = k.findIndex((x, j) => j > i && !x.hide); this.soon.set(name, part(name, k[n < 0 ? i : n])); }
      const up = d.under?.[name]; if (up) { const a = o.parts.get(up), b = o.parts.get(name); o.parts.set(name, a && b ? mul(a, b) : null); }
    }
    const space = (on: Space | undefined, hand?: Rigid): Rigid => (on === 'cam' ? eye : on === 'left' ? hand! : !on || on === 'gun' || on === 'rest' ? HOME : o.parts.get(on) ?? this.soon.get(on) ?? HOME);
    const hand = (k: HandKey[] | undefined, poses: Pose[], h: HandNow, home: Rigid, shut: Pose, off: V3, right: boolean): void => {
      if (!k?.length) { h.m = home; h.rest = true; h.off = 0; h.pose.set(shut); return; }
      const [i, s] = find(k, u), j = Math.min(i + 1, k.length - 1);
      h.rest = k[i].on === 'rest' && k[j].on === 'rest';
      h.m = rigid(k, u, (n) => {
        if (k[n].on === 'rest') return home;
        const m = mul(space(k[n].on), k[n].home ? home : this.own(k[n])), roll = k[n].roll;
        // on its way, a hand simply lies straight on its forearm
        return roll === undefined ? m : { p: m.p, q: mulQ(eye.q, straight(at(gun, m.p), h.elbow, roll)) };
      });
      const leaves = k[i].on === 'rest', comes = k[j].on === 'rest', a0 = leaves || k[i].home ? 0 : 1, a1 = comes || k[j].home ? 0 : 1, sm = s * s * (3 - 2 * s);
      h.off = a0 + (a1 - a0) * sm;
      if (a0 !== a1) {
        // off its grip first and then away, and the same way back: a hand that went straight there would go through the gun
        const a = a1 ? s : 1 - s, b = 6.75 * a * (1 - a) * (1 - a);
        h.m = { p: [h.m.p[0] + off[0] * b, h.m.p[1] + off[1] * b, h.m.p[2] + off[2] * b], q: h.m.q };
      }
      // fingers open early on the way out and shut late on the way in
      const lead = k[j].hold ? 1.6 : k[i].hold ? 0.62 : comes && !leaves ? 2 : leaves && !comes ? 0.5 : 1, w = Math.pow(s, lead);
      blend(poses[i], poses[j], w * w * (3 - 2 * w), h.pose);
      // between its grip and anything else a hand goes half shut, never spread
      if (a0 !== a1) blend(h.pose, POSES.loose, Math.min(1, 7 * s * (1 - s)), h.pose);
    };
    o.l.elbow = elbowOf(false, this.holds.pistol); o.r.elbow = elbowOf(true, this.holds.pistol);
    let out = 0;
    if (d.elbow) {
      const e = numbers(d.elbow, u, 3, (i, c) => d.elbow![i].p?.[c] ?? 0), far = Math.max(...d.elbow.map((k) => Math.hypot(...(k.p ?? [0, 0, 0]))));
      o.r.elbow = [o.r.elbow[0] + e[0], o.r.elbow[1] + e[1], o.r.elbow[2] + e[2]]; out = Math.min(1, Math.hypot(...e) / far);
    }
    hand(d.left, this.poses.l, o.l, this.holds.l, this.holds.lPose, this.holds.lOff, false);
    hand(d.right, this.poses.r, o.r, this.holds.r, this.holds.rPose, this.holds.rOff, true);
    // a hand still on its grip, its arm swung out: the wrist gives
    if (out > 0) { o.r.off = Math.max(o.r.off, out); o.r.rest = false; }
    o.loose.length = 0;
    for (const l of d.loose ?? []) {
      const k = l.keys, [i] = find(k, u);
      if (u < k[0].t || k[i].hide) continue;
      const where = (j: number): Rigid => mul(space(k[j].on, o.l.m), this.own(k[j]));
      if (k[i].fall) { const m = dropped(mul(place(gunAt(d.gun, k[i].t)), where(i)), l.mid ?? [0, 0, 0], k[i].fall!, (u - k[i].t) * seconds); if (m) o.loose.push({ what: l.what, m: mul(eye, m) }); }
      else o.loose.push({ what: l.what, m: rigid(k, u, where) });
    }
    return o;
  }
}
/** a moment kept, to ease out of (a reload that skips ahead to its end, or is followed at once by the next) */
export function keep(n: ReloadNow): ReloadNow {
  const h = (x: HandNow): HandNow => ({ m: { p: [...x.m.p], q: [...x.m.q] }, pose: Float64Array.from(x.pose), rest: x.rest, off: x.off, elbow: [...x.elbow] });
  return { gun: [...n.gun], parts: new Map([...n.parts].map(([k, m]) => [k, m && { p: [...m.p], q: [...m.q] }] as const)), l: h(n.l), r: h(n.r), loose: [] };
}
/** Brings a moment part of the way (w: 1 all of it) back to one kept. */
export function easeFrom(n: ReloadNow, was: ReloadNow, w: number): void {
  const mix = (a: Rigid, b: Rigid): Rigid => ({ p: [a.p[0] + (b.p[0] - a.p[0]) * w, a.p[1] + (b.p[1] - a.p[1]) * w, a.p[2] + (b.p[2] - a.p[2]) * w], q: slerp(a.q, b.q, w) });
  for (const [k, m] of n.parts) { const o = was.parts.get(k); if (m && o) n.parts.set(k, mix(m, o)); }
  for (const [h, o] of [[n.l, was.l], [n.r, was.r]] as const) {
    if (h.rest && o.rest) continue;
    h.m = mix(h.m, o.m); h.rest = false; h.off += (o.off - h.off) * w; h.elbow = [0, 1, 2].map((c) => h.elbow[c] + (o.elbow[c] - h.elbow[c]) * w) as V3; blend(h.pose, o.pose, w, h.pose);
  }
}
/** Something let go s seconds ago, tumbling about c, in front of the eye; null once it is far below the picture. */
function dropped(was: Rigid, c: V3, f: number[], s: number): Rigid | null {
  const a = at(was, c), y = a[1] + f[1] * s - 4.6 * s * s;
  if (y < -0.6) return null;
  return mul({ p: [a[0] + f[0] * s, y, a[2] + f[2] * s], q: mulTurn(was.q, f[3] * s, f[4] * s, f[5] * s) }, { p: [-c[0], -c[1], -c[2]], q: [0, 0, 0, 1] });
}
function mulTurn(q: Q4, x: number, y: number, z: number): Q4 { const e = euler([x, y, z]); return [q[3] * e[0] + q[0] * e[3] + q[1] * e[2] - q[2] * e[1], q[3] * e[1] - q[0] * e[2] + q[1] * e[3] + q[2] * e[0], q[3] * e[2] + q[0] * e[1] - q[1] * e[0] + q[2] * e[3], q[3] * e[3] - q[0] * e[0] - q[1] * e[1] - q[2] * e[2]]; }

/** Where a gun's own grips put the bending hands (scripts/guns/armory.py's points: x, y, z, quaternion). */
export function holdsOf(gripR: number[], gripL: number[], wrap: boolean, pistol: boolean): Holds {
  const g = (n: number[]): Rigid => ({ p: [n[0], n[1], n[2]], q: [n[3], n[4], n[5], n[6]] });
  // the sculpted hands' spaces in this hand's (handPose.ts: under, mirror)
  const fromUnder: Rigid = { p: [-.036, .0205, -.0195], q: [-0.5, -0.5, 0.5, 0.5] };
  const l = g(gripL), r = g(gripR);
  // a right hand is drawn mirrored, so its place is told in the gun's space and flipped when drawn
  return { l: wrap ? l : mul(l, fromUnder), r: mul(r, { p: [-.008, .020, .006], q: [0, 0, 0, 1] }), lPose: wrap ? POSES.wrap : POSES.under, rPose: POSES.trigger,
    lOff: wrap ? [-.045, -.01, -.01] : [-.03, -.05, 0], rOff: [.055, -.01, .025], pistol };
}
