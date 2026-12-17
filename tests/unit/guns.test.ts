import { describe, expect, it } from 'vitest';
import { buildGuns } from '../../src/render/guns';

describe('gun models', () => {
  it('builds all five guns with sane geometry within a small triangle budget', () => {
    const t0 = performance.now();
    const guns = buildGuns();
    console.log('built in', Math.round(performance.now() - t0), 'ms');
    expect(guns.length).toBe(5);
    for (const g of guns) {
      let tris = 0;
      for (const [, geo] of g.parts) {
        const p = geo.getAttribute('position');
        expect(geo.getAttribute('aMat').count).toBe(p.count);
        let bad = 0;
        for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) bad++;
        expect(bad).toBe(0);
        tris += p.count / 3;
      }
      console.log(g.parts.size, 'parts', Math.round(tris), 'tris');
      expect(g.parts.has('body')).toBe(true);
      expect(tris).toBeLessThan(25_000);
    }
  });
});
