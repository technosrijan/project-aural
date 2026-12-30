import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/arsenal/catalog';
import FACTS from '../../src/arsenal/guns.gen.json';
import { RELOADS, type HandKey, type Reload } from '../../src/arsenal/reloads';
import { shellsMs } from '../../src/arsenal/shells';
import { forearm } from '../../src/render/forearm';
import { at, euler, inv, joints, mul, type Rigid, type V3 } from '../../src/render/handPose';
import { Player, holdsOf, type HandNow, type ReloadNow } from '../../src/render/reloadPlay';

/**
 * What the player sees each reload do has a cause, and nothing goes through anything: a magazine, a cylinder or a
 * cover only moves with a hand on it, a bolt only flies home when something sets it off, and neither arm
 * runs through a magazine, the other hand or the other arm. (reloadArms.test.ts looks at each hand on its own.)
 */
const D = Math.PI / 180;
/** how near the middle of the trigger arm may come to a magazine: its wrist lies just behind the grip, and a bullpup has its magazine there too */
const ARM = .020;
interface Box { c: V3; h: V3; r?: V3 }
/** what a hand takes hold of, in the part's own space, where the reload itself has no box for it */
const TOUCH: Record<string, Record<string, Box>> = {
  warden: { crane: { c: [0, .0295, -.03], h: [.02, .02, .03] } },
  anvil: { cover: { c: [0, .05, .06], h: [.028, .020, .08] } },
};
const outside = (p: V3, b: Box, m: Rigid): number => {
  const q = at(inv(mul(m, { p: b.c, q: b.r ? euler([b.r[0] * D, b.r[1] * D, b.r[2] * D]) : [0, 0, 0, 1] })), p);
  return Math.hypot(...q.map((x, i) => Math.max(0, Math.abs(x) - b.h[i])));
};
const far = (a: V3[], b: V3[]): number => { let m = 9; for (const p of a) for (const q of b) m = Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); return m; };
const moved = (a: Rigid, b: Rigid): number => Math.max(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]), .05 * 2 * Math.acos(Math.min(1, Math.abs(a.q.reduce((s, x, i) => s + x * b.q[i], 0)))));

interface Frame { u: number; now: ReloadNow; parts: Map<string, Rigid | null>; hands: V3[][]; arms: V3[][]; off: number[] }
/** every 240th of a second: the hands' joints and the middle of each forearm, in the gun's space */
function film(g: (typeof CATALOG)[number], def: Reload, seconds: number): Frame[] {
  const f = (FACTS as Record<string, any>)[g.key], pistol = g.cls === 'sidearm', hp = g.pose.hipP, hr = g.pose.hipR;
  const p = new Player(def, holdsOf(f.points.gripR, f.points.gripL, pistol || f.hold === 'wrap', pistol)), n = Math.round(seconds * 240), out: Frame[] = [];
  const place = (m: number[]): Rigid => ({ p: [hp[0] + m[0], hp[1] + m[1], hp[2] + m[2]], q: euler([hr[0] + m[3], hr[1] + m[4], hr[2] + m[5]]) });
  for (let i = 0; i < n; i++) {
    const now = p.at(i / n, seconds, place), gun = place(now.gun), eye = inv(gun);
    const both = [now.l, now.r].map((h: HandNow, side) => {
      const right = side === 1, m = mul(gun, h.m), a = forearm(m, [h.pose[60], h.pose[61], h.pose[62]], h.elbow, right, h.off);
      return { hand: [0, 1, 2, 3, 4].flatMap((k) => joints(h.pose, k)).map((j) => at(h.m, [right ? -j[0] : j[0], j[1], j[2]])), arm: Array.from({ length: 14 }, (_, k) => at(eye, [0, 1, 2].map((c) => a.wrist[c] - a.dir[c] * k * .025) as V3)) };
    });
    out.push({ u: i / n, now, parts: new Map([...now.parts].map(([k, m]) => [k, m && { p: [...m.p], q: [...m.q] }] as [string, Rigid | null])), hands: both.map((b) => b.hand), arms: both.map((b) => b.arm), off: [now.l.off, now.r.off] });
  }
  return out;
}

describe('cause and effect in a reload', () => {
  for (const g of CATALOG) for (const empty of [true, false]) it(`${g.name}, ${empty ? 'empty' : 'with rounds left'}`, () => {
    const def = RELOADS[g.key](empty, g.stats.mag), seconds = (g.shells ? shellsMs(g.shells, g.stats.mag, empty) : g.stats.reloadMs) / 1000, frames = film(g, def, seconds), say = `${g.key} ${empty ? 'empty' : 'part'}`;
    const boxOf = (part: string): Box | undefined => (part === 'mag' || part === 'mag2' ? def.boxes.mag : TOUCH[g.key]?.[part]);
    const pistol = g.cls === 'sidearm';
    const worst = { armMag: 9, armHand: 9, arms: 9 };
    // while the magazine is being changed (at rest it is below the picture, and the arm beside it)
    const busy = [def.parts.mag, def.parts.mag2].flatMap((k) => k ?? []).filter((k) => k.p || k.fall || k.f).reduce((a, k) => [Math.min(a[0], k.t - .06), Math.max(a[1], k.t)], [1, 0]);
    frames.forEach((f, i) => {
      if (i) for (const [part, m] of f.parts) {
        const b = boxOf(part), was = frames[i - 1].parts.get(part);
        if (!b || !m || !was || moved(m, was) < 1e-5) continue;
        // let go: it was in a hand until then
        const keys = def.parts[part], k = keys.filter((x) => x.t <= f.u).pop()!;
        if (k.fall && frames[i - 1].u >= k.t) continue;
        // a cover that was thrown open runs on by itself, ever slower
        const before = frames[i - 2]?.parts.get(part); if (!part.startsWith('mag') && before && moved(m, was) < moved(was, before)) continue;
        const near = Math.min(...f.hands.flat().map((j) => outside(j, b, m)));
        expect(near, `${say}: the ${part} moves with no hand on it at ${(f.u * seconds).toFixed(2)} s`).toBeLessThan(.028);
      }
      for (const part in def.parts) for (const k of def.parts[part]) if (k.fall && i && frames[i - 1].u < k.t && f.u >= k.t) {
        const m = f.parts.get(part), b = boxOf(part);
        if (part === 'mag') expect(Math.hypot(...(k.p ?? [0, 0, 0])), `${say}: the ${part} drops from where it sits, not from a hand that drew it out`).toBeGreaterThan(.08);
        if (m && b) expect(Math.min(...f.hands.flat().map((j) => outside(j, b, m))), `${say}: the ${part} falls out by itself at ${(f.u * seconds).toFixed(2)} s`).toBeLessThan(.028);
      }
      // the arms: a rifle's run clear of the magazine and of one another, a pistol's two hands work together
      for (const part of ['mag', 'mag2']) { const m = f.parts.get(part), b = def.boxes.mag; if (m && b && f.u >= busy[0] && f.u <= busy[1]) worst.armMag = Math.min(worst.armMag, ...f.arms[1].map((p) => outside(p, b, m))); }
      worst.armHand = Math.min(worst.armHand, far(f.arms[1], f.hands[0])); worst.arms = Math.min(worst.arms, far(f.arms[1], f.arms[0]));
    });
    expect(worst.armMag, `${say}: the trigger arm goes through the magazine`).toBeGreaterThan(ARM);
    expect(worst.armHand, `${say}: the trigger arm goes through the other hand`).toBeGreaterThan(pistol ? .040 : .038);
    expect(worst.arms, `${say}: the arms go through one another`).toBeGreaterThan(.060);
  });

  it('a bolt or a slide goes home when something sets it off', () => {
    for (const g of CATALOG) {
      const def = RELOADS[g.key](true, g.stats.mag);
      for (const part of ['action', 'handle', 'crane']) (def.parts[part] ?? []).forEach((k, i, all) => {
        // run into: a spring, or a blow
        if (k.f !== 2) return;
        const from = all[i - 1].t, hands = [...def.left, ...(def.right ?? [])], close = (t: number): boolean => Math.abs(t - from) <= .03 || Math.abs(t - k.t) <= .03;
        const blow = hands.some((h) => h.f === 2 && close(h.t)), own = hands.some((h) => h.on === 'rest' && close(h.t)), mag = [...(def.parts.mag ?? []), ...(def.parts.mag2 ?? [])].some((m) => m.f === 2 && close(m.t));
        const held = [def.left, def.right ?? []].some((h) => h.some((x: HandKey, j) => x.on === part && close(x.t) && j > 0) || h.some((x) => !!x.on === false && (x.hand === 'fist' || x.hand === 'loose' || x.hand === 'clamp') && close(x.t)));
        expect(blow || own || mag || held, `${g.key}: the ${part} goes home by itself at ${from}`).toBe(true);
      });
    }
  });
});
