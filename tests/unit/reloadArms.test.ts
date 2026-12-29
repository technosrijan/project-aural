import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/arsenal/catalog';
import FACTS from '../../src/arsenal/guns.gen.json';
import { RELOADS } from '../../src/arsenal/reloads';
import { shellsMs } from '../../src/arsenal/shells';
import { elbowOf, forearm, type Forearm } from '../../src/render/forearm';
import { at, euler, joints, mul, type Rigid, type V3 } from '../../src/render/handPose';
import { Player, holdsOf, type HandNow } from '../../src/render/reloadPlay';

/**
 * Every frame of every reload, as the player sees it at 120 Hz: a wrist bends no further than a wrist
 * can, the hand stays on the end of its arm, the arm on the end of the elbow, nothing snaps from one frame
 * to the next, fingers are never spread, and a hand that works a part stays on it.
 */
const D = 180 / Math.PI;
/** degrees; m/s; degrees a second */
const BEND = 48, TWIST = 95, SPEED = 2.6, SPIN = 1150, SWING = 420;
const len = (a: number[], b: number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const turned = (a: Rigid, b: Rigid): number => 2 * Math.acos(Math.min(1, Math.abs(a.q.reduce((s, x, i) => s + x * b.q[i], 0)))) * D;
const between = (a: V3, b: V3): number => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * D;

describe('the arms in a reload', () => {
  for (const g of CATALOG) for (const empty of [true, false]) it(`${g.name}, ${empty ? 'empty' : 'with rounds left'}`, () => {
    const f = (FACTS as Record<string, any>)[g.key], pistol = g.cls === 'sidearm', hp = g.pose.hipP, hr = g.pose.hipR;
    const holds = holdsOf(f.points.gripR, f.points.gripL, pistol || f.hold === 'wrap', pistol);
    const place = (m: number[]): Rigid => ({ p: [hp[0] + m[0], hp[1] + m[1], hp[2] + m[2]], q: euler([hr[0] + m[3], hr[1] + m[4], hr[2] + m[5]]) });
    for (let need = g.stats.mag; need > 0; need = RELOADS[g.key].length > 1 ? need - 1 : 0) {
      const seconds = (g.shells ? shellsMs(g.shells, need, empty) : g.stats.reloadMs) / 1000;
      const p = new Player(RELOADS[g.key](empty, need), holds), n = Math.round(seconds * 120);
      const was: ({ m: Rigid; a: Forearm } | null)[] = [null, null];
      const worst = { bend: 0, twist: 0, speed: 0, spin: 0, swing: 0, spread: 0 };
      for (let i = 0; i <= n; i++) {
        const now = p.at(i / n, seconds, place), gun = place(now.gun);
        [now.l, now.r].forEach((h: HandNow, side) => {
          const right = side === 1, m = mul(gun, h.m), elbow = elbowOf(right, pistol), a = forearm(m, [h.pose[60], h.pose[61], h.pose[62]], elbow, right, h.off), w = was[side];
          // the hand's neck ends where the forearm begins, always the same way behind the palm
          expect(len(at(m, [right ? -a.local[0] : a.local[0], a.local[1], a.local[2]]), a.wrist)).toBeLessThan(1e-9);
          if (h.off > .5) {
            worst.bend = Math.max(worst.bend, a.bend * D); worst.twist = Math.max(worst.twist, Math.abs(a.twist * D));
            // fingers side by side: their middles never further apart than two fingers are wide
            // (two that pinch while the others are shut are only measured side to side)
            for (let k = 0; k < 3; k++) for (let j = 1; j < 4; j++) {
              const p = joints(h.pose, k)[j], q = joints(h.pose, k + 1)[j], apart = Math.abs(h.pose[k * 12 + 4] - h.pose[k * 12 + 16]) * D > 20;
              worst.spread = Math.max(worst.spread, apart ? Math.abs(p[1] - q[1]) : len(p, q));
            }
          }
          // the forearm is a stiff rod: its up stays square to it, whatever the hand does
          expect(Math.abs(a.dir[0] * a.up[0] + a.dir[1] * a.up[1] + a.dir[2] * a.up[2])).toBeLessThan(1e-9);
          expect(Math.hypot(...a.dir)).toBeCloseTo(1, 9);
          if (w) {
            const s = n / seconds;
            worst.speed = Math.max(worst.speed, len(m.p, w.m.p) * s); worst.spin = Math.max(worst.spin, turned(m, w.m) * s); worst.swing = Math.max(worst.swing, between(a.dir, w.a.dir) * s);
          }
          was[side] = { m: { p: [...m.p], q: [...m.q] }, a };
        });
      }
      const say = `${g.key} ${empty ? 'empty' : 'part'} ${need}: ${Object.entries(worst).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}`;
      expect(worst.bend, say).toBeLessThan(BEND); expect(worst.twist, say).toBeLessThan(TWIST);
      expect(worst.speed, say).toBeLessThan(SPEED); expect(worst.spin, say).toBeLessThan(SPIN); expect(worst.swing, say).toBeLessThan(SWING);
      expect(worst.spread, say).toBeLessThan(.036);
    }
  });

  it('a hand that moves a part is on it', () => {
    for (const g of CATALOG) for (const empty of [true, false]) {
      const r = RELOADS[g.key](empty, g.stats.mag);
      // a part that is drawn, lifted or carried by hand is held at both ends of that move
      for (const [track, right] of [[r.left, false], [r.right ?? [], true]] as const) track.forEach((k, i) => {
        const next = track[i + 1];
        if (!next || !k.on || !r.parts[k.on] || k.on !== next.on) return;
        const f = (FACTS as Record<string, any>)[g.key], pistol = g.cls === 'sidearm';
        const p = new Player(r, holdsOf(f.points.gripR, f.points.gripL, pistol || f.hold === 'wrap', pistol)), place = (m: number[]): Rigid => ({ p: [m[0], m[1], m[2]], q: euler([m[3], m[4], m[5]]) });
        const rel = (u: number): number[] | null => { const n = p.at(u, g.stats.reloadMs / 1000, place), part = n.parts.get(k.on!); if (!part) return null; const h = (right ? n.r : n.l).m, d = [h.p[0] - part.p[0], h.p[1] - part.p[1], h.p[2] - part.p[2]]; return [Math.hypot(...d)]; };
        const a = rel(k.t + 1e-6), b = rel(next.t - 1e-6);
        for (let s = 1; s < 12; s++) { const c = rel(k.t + (next.t - k.t) * s / 12); if (a && b && c) expect(c[0], `${g.key} ${k.on} from ${k.t}`).toBeLessThan(Math.max(a[0], b[0]) + .012); }
      });
    }
  });
});
