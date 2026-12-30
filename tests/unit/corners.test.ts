import { describe, expect, it, vi } from 'vitest';

/**
 * A triangle's material and tint are read off one of its corners, and Safari is told it may take the first (render/gameRenderer.ts).
 * That is the same picture only as long as the three corners agree.
 */
describe('all three corners of a triangle say the same', () => {
  for (const id of ['piazza', 'bazaar', 'relay', 'kora', 'cayo', 'hanabi', 'jantar', 'taj']) {
    it(id, async () => {
      vi.resetModules();
      (globalThis as { name?: string }).name = id;
      const { MAP } = await import('../../src/sim/map');
      expect(MAP.id).toBe(id);
      const { staticGeo } = await import('../../src/render/staticGeo');
      const S = staticGeo(), f = S.foliage.geo;
      const mixed = (idx: ArrayLike<number>, says: (v: number) => string | number) => { let n = 0; for (let t = 0; t < idx.length; t += 3) if (says(idx[t]) !== says(idx[t + 1]) || says(idx[t]) !== says(idx[t + 2])) n++; return n; };
      expect(S.world.index.length).toBeGreaterThan(1000); expect(f.idx.length).toBeGreaterThan(100);
      expect(mixed(S.world.index, (v) => S.world.mat[v])).toBe(0);
      expect(mixed(S.props.idx, (v) => S.props.mat[v])).toBe(0);
      expect(mixed(f.idx, (v) => `${f.info[v * 4]} ${Math.round(f.info[v * 4 + 1])}`)).toBe(0);
    });
  }
});
