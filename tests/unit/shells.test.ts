import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/arsenal/catalog';
import FACTS from '../../src/arsenal/guns.gen.json';
import { RELOADS } from '../../src/arsenal/reloads';
import { shellInMs, shellsMs } from '../../src/arsenal/shells';
import { at, euler, joints, mul, type Rigid, type V3 } from '../../src/render/handPose';
import { Player, holdsOf } from '../../src/render/reloadPlay';
import { Gun, Slot, WeaponState } from '../../src/sim/weapons';

/** The Bulwark takes its shells one at a time: each counts as it goes in, the trigger ends the reload with what is in, and you see every one of them go. */
const spec = CATALOG[Gun.Shotgun], S = spec.shells!, defs = CATALOG.map((g) => g.stats), DT = 1 / 60;
function gun(mag: number, reserve = 24): WeaponState {
  const w = new WeaponState(); w.gun[0] = Gun.Shotgun; w.refill(defs); w.mag[0] = mag; w.reserve[0] = reserve; w.triggerPrev = false;
  expect(w.startReload(spec.stats)).toBe(mag < spec.stats.mag && reserve > 0);
  return w;
}
/** seconds until something holds, with the trigger pulled from a moment on */
function until(w: WeaponState, done: (r: number) => boolean, pullAt = Infinity): number {
  for (let i = 1; i < 600; i++) { const t = i * DT; if (done(w.tick(spec.stats, DT, t >= pullAt && t < pullAt + 0.05))) return t; }
  throw new Error('never');
}

describe('shell by shell', () => {
  it('each shell counts as it goes in, one after the other', () => {
    for (const mag of [0, 1, 3, 5]) {
      const w = gun(mag);
      for (let i = 0; i < 6 - mag; i++) {
        let t = 0; const c = gun(mag);
        t = until(c, () => c.mag[0] === mag + i + 1);
        expect(t * 1000, `shell ${i} from ${mag}`).toBeGreaterThanOrEqual(shellInMs(S, i, mag === 0) - 1);
        expect(t * 1000, `shell ${i} from ${mag}`).toBeLessThan(shellInMs(S, i, mag === 0) + 20);
        expect(c.reserve[0]).toBe(24 - i - 1);
      }
      const t = until(w, () => w.reloadT === 0);
      expect(Math.abs(t * 1000 - shellsMs(S, 6 - mag, mag === 0))).toBeLessThan(20);
      expect([w.mag[0], w.reserve[0]]).toEqual([6, 24 - (6 - mag)]);
    }
  });
  it('one shell is much quicker than a full gun, and the numbers say how long a full one takes', () => {
    expect(shellsMs(S, 1, false)).toBeLessThan(1100);
    expect(spec.stats.reloadMs).toBe(shellsMs(S, spec.stats.mag, true));
    for (const g of CATALOG) if (g.shells) expect(RELOADS[g.key].length, 'its hands know how many are missing').toBeGreaterThan(1);
  });
  it('takes no more than there are', () => {
    const w = gun(1, 2); until(w, () => w.reloadT === 0);
    expect([w.mag[0], w.reserve[0]]).toEqual([3, 0]);
  });
  it('the trigger ends it with what is in, soon', () => {
    const w = gun(2), pull = shellInMs(S, 1, false) / 1000 + 0.1, t = until(w, (r) => r === 1, pull);
    expect(t - pull).toBeLessThan(S.stop / 1000 + 0.05);
    expect([w.mag[0], w.reserve[0], w.reloadT]).toEqual([3, 22, 0]);
  });
  it('a gun that was empty is closed first, then fires', () => {
    const w = gun(0), pull = shellInMs(S, 0, true) / 1000 + 0.05, t = until(w, (r) => r === 1, pull);
    expect(t - pull).toBeGreaterThan(S.close / 1000 - 0.03); expect(t - pull).toBeLessThan(S.close / 1000 + 0.05);
    expect([w.mag[0], w.reserve[0], w.reloadT]).toEqual([0, 23, 0]);
  });
  it('with nothing in yet the trigger changes nothing, and it is not remembered', () => {
    const w = gun(0); let shots = 0;
    for (let i = 1; i < 300 && w.reloadT > 0; i++) shots += w.tick(spec.stats, DT, i * DT > 0.3 && i * DT < 0.4) === 1 ? 1 : 0;
    expect([shots, w.mag[0]]).toEqual([0, 6]);
  });
  it('asked for right after a shot, it waits for the pump', () => {
    const w = gun(3); w.reloadT = 0; expect(w.tick(spec.stats, DT, true)).toBe(1);
    expect(w.startReload(spec.stats)).toBe(false);
    let t = 0; while (!(w.reloadDue && w.startReload(spec.stats))) { w.tick(spec.stats, DT, false); t += DT; expect(t).toBeLessThan(0.6); }
    expect(t).toBeGreaterThan(0.45); expect([w.shellsOf, w.reloadDue]).toEqual([4, false]);
  });
  it('a swap keeps what went in', () => {
    const w = gun(0); until(w, () => w.mag[0] === 2);
    w.startSwap(Slot.Pistol, defs[w.gun[1]]);
    for (let i = 0; i < 200; i++) w.tick(defs[w.gun[1]], DT, false);
    expect([w.mag[0], w.reserve[0], w.mag[1]]).toEqual([2, 22, defs[w.gun[1]].mag]);
  });
  it('a magazine still comes all at once, at the end', () => {
    const w = new WeaponState(); w.refill(defs); w.mag[0] = 3; w.startReload(defs[0]);
    for (let i = 0; i < 1000 && w.reloadT > 0; i++) { expect(w.mag[0]).toBe(3); w.tick(defs[0], DT, false); }
    expect(w.mag[0]).toBe(defs[0].mag);
  });

  it('every shell is in plain view until it is in the gun', () => {
    const f = (FACTS as Record<string, any>).shotgun, hp = spec.pose.hipP, hr = spec.pose.hipR, tan = Math.tan(27 * Math.PI / 180);
    const place = (m: number[]): Rigid => ({ p: [hp[0] + m[0], hp[1] + m[1], hp[2] + m[2]], q: euler([hr[0] + m[3], hr[1] + m[4], hr[2] + m[5]]) });
    // how near the line from the eye to a point passes a finger's bone, short of that point
    const near = (p: V3, a: V3, b: V3): number => {
      let d = 9; const l = Math.hypot(...p);
      for (let k = 0; k <= 6; k++) { const c = [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k / 6), s = (c[0] * p[0] + c[1] * p[1] + c[2] * p[2]) / l; if (s < l - .004) d = Math.min(d, Math.hypot(...c.map((x, i) => x - p[i] / l * s))); }
      return d;
    };
    for (const empty of [true, false]) for (const n of [1, 4, 6]) {
      const seconds = shellsMs(S, n, empty) / 1000, p = new Player(RELOADS.shotgun(empty, n), holdsOf(f.points.gripR, f.points.gripL, false, false));
      for (let i = 0; i < n; i++) {
        const inAt = shellInMs(S, i, empty) / 1000; let seen = 0;
        for (let t = inAt - S.home / 1000; t < inAt - .001; t += 1 / 120) {
          const now = p.at(t / seconds, seconds, place), G = place(now.gun);
          expect(now.loose.length).toBeLessThanOrEqual(1);
          if (!now.loose.length) continue;
          const M = mul(G, now.loose[0].m), H = mul(G, now.l.m);
          // the red of it, along its length
          const free = [.018, .026, .034, .042, .050].filter((z) => {
            const q = at(M, [0, 0, -z]);
            if (Math.abs(q[1]) > -q[2] * tan * .98 || Math.abs(q[0]) > -q[2] * tan * 2.1) return false;
            for (let k = 0; k < 5; k++) { const j = joints(now.l.pose, k).map((x) => at(H, x as V3)); for (let m = 0; m < 3; m++) if (near(q, j[m], j[m + 1]) < .010) return false; }
            // the palm and the back of the hand
            for (let k = 0; k < 4; k++) if (near(q, at(H, joints(now.l.pose, k)[0] as V3), at(H, [-.045, -.02, .04])) < .014) return false;
            return true;
          });
          if (free.length >= 4) seen += 1 / 120;
        }
        expect(seen, `shell ${i + 1} of ${n}, ${empty ? 'empty' : 'rounds left'}`).toBeGreaterThan(.18);
      }
    }
  });
});
