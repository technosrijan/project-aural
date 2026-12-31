import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/arsenal/catalog';
import FACTS from '../../src/arsenal/guns.gen.json';
import { RELOADS } from '../../src/arsenal/reloads';
import { shellsMs } from '../../src/arsenal/shells';
import { euler, type Rigid } from '../../src/render/handPose';
import { Player, gunAt, holdsOf } from '../../src/render/reloadPlay';
import bake from '../../scripts/guns/bake.json';

const files = bake.files as unknown as Record<string, { parts: string[] }>;
/** things a reload can show that come with the hands (public/guns/reload.glb) */
const KIT = ['mag2', 'crane', 'star', 'loader', 'load'];
const place = (m: number[]): Rigid => ({ p: [.09 + m[0], -.1 + m[1], -.3 + m[2]], q: euler([m[3], m[4], m[5]]) });
const far = (a: Rigid, b: Rigid): number => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]);

describe('reloads', () => {
  for (const g of CATALOG) for (const empty of [true, false]) it(`${g.name}, ${empty ? 'empty' : 'with rounds left'}`, () => {
    for (let need = g.stats.mag; need > 0; need = RELOADS[g.key].length > 1 ? need - 1 : 0) {
      const r = RELOADS[g.key](empty, need), f = (FACTS as Record<string, any>)[g.key];
      // every track runs forward from the start to the end
      for (const track of [r.gun, r.left, ...(r.right ? [r.right] : []), ...Object.values(r.parts)]) {
        expect(track[0].t).toBe(0);
        track.forEach((k, i) => { if (i) expect(k.t).toBeGreaterThan(track[i - 1].t); expect(k.t).toBeLessThanOrEqual(1); });
      }
      for (const name in r.parts) expect(files[g.key].parts.includes(name) || KIT.includes(name), `${g.key} ${name}`).toBe(true);
      // sounds in order, with time left to come back to the grip
      r.beats.forEach((b, i) => { expect(b.t).toBeGreaterThan(i ? r.beats[i - 1].t : 0); expect(b.t).toBeLessThan(0.95); });
      expect(r.beats.some((b) => b.sfx === 'magIn' || b.sfx === 'shellIn')).toBe(true);

      const holds = holdsOf(f.points.gripR, f.points.gripL, g.cls === 'sidearm' || f.hold === 'wrap', g.cls === 'sidearm');
      const p = new Player(r, holds);
      const seconds = (g.shells ? shellsMs(g.shells, need, empty) : g.stats.reloadMs) / 1000, at = (u: number) => p.at(u, seconds, place);
      const home: Rigid = { p: [0, 0, 0], q: [0, 0, 0, 1] };
      for (const u of [0, 1]) {
        for (const v of gunAt(r.gun, u)) expect(Math.abs(v)).toBeLessThan(1e-6);
        const n = at(u);
        expect(far(n.l.m, holds.l) + far(n.r.m, holds.r), `hands home at ${u}`).toBeLessThan(1e-6);
        expect(n.loose.length).toBe(0);
      }
      // the new magazine is in its place when it is heard to go in, and stays there; nothing is left open
      const heard = r.beats.find((b) => b.sfx === 'magIn')?.t;
      if (r.parts.mag) {
        for (const u of [heard! + 0.012, 0.97, 1]) {
          const n = at(u), m = [n.parts.get('mag'), n.parts.get('mag2')].filter(Boolean) as Rigid[];
          expect(Math.min(...m.map((x) => far(x, home))), `${g.key} magazine at ${u}`).toBeLessThan(0.006);
        }
        expect(far(at(1).parts.get('mag')!, home)).toBeLessThan(1e-6);
      }
      for (const n of ['action', 'cover', 'handle', 'belt']) if (r.parts[n]) expect(far(at(1).parts.get(n)!, home), `${g.key} ${n}`).toBeLessThan(1e-6);
      // nothing jumps: no hand moves faster than a hand can from one 60 Hz frame to the next
      const steps = Math.round(seconds * 60);
      let l: Rigid | null = null, right: Rigid | null = null;
      for (let i = 0; i <= steps; i++) {
        const n = at(i / steps), L = { p: [...n.l.m.p], q: n.l.m.q } as Rigid, Rr = { p: [...n.r.m.p], q: n.r.m.q } as Rigid;
        if (l) { expect(far(l, L), `${g.key} left hand at ${i / steps}`).toBeLessThan(0.12); expect(far(right!, Rr), `${g.key} right hand at ${i / steps}`).toBeLessThan(0.12); }
        l = L; right = Rr;
        for (const v of n.l.pose) expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});
