import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/arsenal/catalog';
import FACTS from '../../src/arsenal/guns.gen.json';
import { SLOT_COUNT, slotTable } from '../../src/arsenal/palette';
import bake from '../../public/guns/bake.json';

const sources = import.meta.glob('../../scripts/guns/*.py', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('arsenal', () => {
  it('every gun has a model, a pose, a sound and sane numbers', () => {
    const keys = new Set<string>();
    for (const g of CATALOG) {
      expect(keys.has(g.key)).toBe(false); keys.add(g.key);
      expect(g.stats.mag).toBeGreaterThan(0);
      expect(g.stats.rpm).toBeGreaterThan(0);
      expect(g.pattern.length % 2).toBe(0);
      expect(g.pattern.length).toBeGreaterThanOrEqual(8);
      expect(g.mobility).toBeGreaterThan(0.7); expect(g.mobility).toBeLessThan(1.2);
      expect(g.finishes.length).toBeGreaterThan(0);
      for (const [f] of g.sound.reload) { expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThanOrEqual(1); }
    }
    expect(CATALOG.filter((g) => g.price === 0 && g.slot === 1).length).toBe(1);
  });

  /*
   * Prices and magazines are Aural's own: for each gun, the numbers other shooters are known to give a gun that
   * plays the same part (now or in an earlier season). None of ours may sit on one of them again.
   */
  it('no gun shares its price or its magazine with the best known gun of its kind', () => {
    const taken: Record<string, { price: number[]; mag: number[] }> = {
      pistol: { price: [], mag: [12] }, needle: { price: [300, 500], mag: [13, 15] }, flicker: { price: [400, 450, 500], mag: [13, 15] },
      warden: { price: [800], mag: [6] }, rattler: { price: [1100], mag: [20] }, smg: { price: [1600], mag: [30] },
      brawler: { price: [850, 900, 1100, 1850], mag: [5, 7] }, shotgun: { price: [850, 900, 1800, 1850], mag: [5, 7] },
      quill: { price: [2050, 2100], mag: [24] }, verdict: { price: [2250], mag: [12] }, rifle: { price: [2900], mag: [25, 30] }, saber: { price: [2900], mag: [25, 30] },
      kestrel: { price: [950, 1000, 1100], mag: [5] }, sniper: { price: [4500, 4600, 4700, 5000], mag: [5] }, anvil: { price: [1600, 3200], mag: [50, 100] },
    };
    for (const g of CATALOG) {
      expect(taken[g.key], g.key).toBeDefined();
      expect(taken[g.key].price, g.name + ' price').not.toContain(g.price);
      expect(taken[g.key].mag, g.name + ' magazine').not.toContain(g.stats.mag);
    }
    // and no two guns cost the same: every price is a choice of its own
    expect(new Set(CATALOG.map((g) => g.price)).size).toBe(CATALOG.length);
  });

  it('what is written and drawn on a gun agrees with its magazine', () => {
    const drawn = Object.entries(sources).find(([p]) => p.endsWith('/armory.py'))![1], of = (key: string) => CATALOG.find((g) => g.key === key)!;
    expect(drawn).toContain(`'CAL 5.7 / ${of('quill').stats.mag} RD'`);
    expect(drawn).toContain(`'${of('anvil').stats.mag} RD BELT'`);
    expect(of('anvil').blurb).toContain(`${of('anvil').stats.mag}-round`);
    // the revolver has a chamber for every shot, and the burst rifle fires whole bursts
    expect(drawn.slice(drawn.indexOf('def warden'))).toContain(`math.pi * i / ${of('warden').stats.mag}`);
    expect(of('quill').stats.mag % of('quill').stats.burst!).toBe(0);
  });

  it('every gun has a baked model with sane parts, points and size', () => {
    for (const g of CATALOG) {
      const f = (FACTS as Record<string, any>)[g.key];
      expect(f, g.key + ' facts').toBeDefined();
      expect(f.sightY).toBeGreaterThan(0.02); expect(f.sightY).toBeLessThan(0.15);
      expect(f.muzzle[2]).toBeLessThan(-0.1);
      for (const p of ['gripR', 'gripL']) { expect(f.points[p], `${g.key} ${p}`).toHaveLength(7); for (const v of f.points[p]) expect(Number.isFinite(v)).toBe(true); }
      const file = (bake.files as Record<string, { parts: string[]; tris: number; bytes: number }>)[g.key];
      expect(file.parts, g.key).toContain('body');
      // a sight with a reticle in its glass needs the glass
      if (g.sight && !['iron', 'scope'].includes(g.sight)) expect(file.parts, g.key).toContain('lens');
      expect(file.tris, g.key + ' triangles').toBeLessThan(32_000);
      expect(file.bytes, g.key + ' bytes').toBeLessThan(260_000);
    }
  });

  it('every finish fills the whole slot table', () => {
    for (let i = 0; i < CATALOG.length; i++) for (let f = 0; f < CATALOG[i].finishes.length; f++) {
      const t = slotTable(i, f);
      expect(t.length).toBe(SLOT_COUNT);
      for (const s of t) expect(Number.isFinite(s.color)).toBe(true);
    }
  });

  it('baked gun files are up to date with their drawings (run: python scripts/guns/bake.py)', () => {
    let h = 2166136261;
    for (const f of ['kit.py', 'common.py', 'armory.py', 'hands.py', 'decals.py', 'bake.py']) {
      const t = Object.entries(sources).find(([p]) => p.endsWith('/' + f))![1];
      for (const ch of t) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619) >>> 0;
    }
    expect(bake.hash).toBe(h.toString(16).padStart(8, '0'));
  });
});

import { WeaponState } from '../../src/sim/weapons';
import { GUN_IDS } from '../../src/arsenal/catalog';

describe('gun behaviours', () => {
  const defs = CATALOG.map((g) => g.stats);
  it('a burst gun fires three rounds per pull, then waits for the next pull', () => {
    const q = GUN_IDS.quill, d = defs[q];
    const w = new WeaponState();
    w.gun[0] = q; w.refill(defs);
    let shots = 0;
    for (let i = 0; i < 60; i++) { if (w.tick(d, 1 / 60, i < 2) === 1) { shots++; w.kick(d, false); } }
    expect(shots).toBe(3);
    // a new pull fires one more burst; holding it down does not start another
    for (let i = 0; i < 120; i++) if (w.tick(d, 1 / 60, true) === 1) { shots++; w.kick(d, false); }
    expect(shots).toBe(6);
  });

  it('the machine gun fires faster as it spins up and settles its recoil', () => {
    const a = GUN_IDS.anvil, d = defs[a];
    const w = new WeaponState();
    w.gun[0] = a; w.refill(defs);
    const at: number[] = [];
    for (let i = 0; i < 2400 && at.length < 20; i++) { if (w.tick(d, 1 / 240, true) === 1) { at.push(i); w.kick(d, false); } }
    const early = at[2] - at[1], late = at[19] - at[18];
    expect(late).toBeLessThan(early);
  });
});

describe('finishes', () => {
  it('every gun has at least three, each with a name and different colours', async () => {
    const { CATALOG } = await import('../../src/arsenal/catalog');
    const { slotTable } = await import('../../src/arsenal/palette');
    CATALOG.forEach((g, i) => {
      expect(g.finishes.length).toBeGreaterThanOrEqual(3);
      const looks = g.finishes.map((_, f) => slotTable(i, f)[0].color);
      expect(new Set(looks).size).toBe(looks.length);
    });
  });
});
