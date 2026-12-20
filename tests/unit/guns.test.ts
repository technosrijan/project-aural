import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/arsenal/catalog';
import { MODELS } from '../../src/arsenal/models';
import { SLOT_COUNT, slotTable } from '../../src/arsenal/palette';
import { hashSources } from '../../scripts/gunHash';
import bake from '../../public/guns/bake.json';

const sources = {
  ...import.meta.glob('../../src/arsenal/models/*.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../../src/arsenal/kit.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../../scripts/gunBake.ts', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;
const glbs = import.meta.glob('../../public/guns/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

describe('arsenal', () => {
  it('every gun has a model, a pose, a sound and sane numbers', () => {
    const keys = new Set<string>();
    for (const g of CATALOG) {
      expect(keys.has(g.key)).toBe(false); keys.add(g.key);
      expect(MODELS[g.key], g.key).toBeTypeOf('function');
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

  it('builds every gun with sane geometry within the triangle budget', () => {
    for (const g of CATALOG) {
      const m = MODELS[g.key]();
      let tris = 0;
      for (const [, geo] of m.parts) {
        const p = geo.getAttribute('position'), s = geo.getAttribute('aSlot');
        expect(s.count).toBe(p.count);
        let bad = 0;
        for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) bad++;
        expect(bad).toBe(0);
        for (let i = 0; i < s.count; i++) { const v = s.getX(i); expect(v >= 0 && v < SLOT_COUNT).toBe(true); }
        tris += p.count / 3;
      }
      expect(m.parts.has('body')).toBe(true);
      expect(m.points.gripR, g.key + ' gripR').toBeDefined();
      expect(m.points.gripL, g.key + ' gripL').toBeDefined();
      expect(tris, g.key).toBeLessThan(22_000);
    }
  });

  it('every finish fills the whole slot table', () => {
    for (let i = 0; i < CATALOG.length; i++) for (let f = 0; f < CATALOG[i].finishes.length; f++) {
      const t = slotTable(i, f);
      expect(t.length).toBe(SLOT_COUNT);
      for (const s of t) expect(Number.isFinite(s.color)).toBe(true);
    }
  });

  it('baked gun files are up to date with the models (run: npx vite-node scripts/bakeGuns.ts)', () => {
    const files = Object.entries(sources).map(([p, t]) => [p.replace('../../', ''), t] as [string, string]);
    expect(files.length).toBeGreaterThan(3);
    expect(bake.hash).toBe(hashSources(files));
    for (const g of CATALOG) expect(Object.keys(glbs).some((p) => p.endsWith(`/${g.key}.glb`)), g.key).toBe(true);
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
