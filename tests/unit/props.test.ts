import { describe, expect, it } from 'vitest';
import { MAPS } from '../../src/sim/allMaps';
import { buildProps } from '../../src/world/props';

describe.each(MAPS.map((m) => [m.id, m.boxes] as const))('scenery props: %s', (_id, MAP_BOXES) => {
  it('builds finite geometry within budget', () => {
    const g = buildProps(MAP_BOXES).geo;
    expect(g.triangles).toBeGreaterThan(1000);
    expect(g.triangles).toBeLessThan(40_000);
    let bad = 0;
    for (const v of g.pos) if (!Number.isFinite(v)) bad++;
    for (const i of g.idx) if (i < 0 || i >= g.pos.length / 3) bad++;
    expect(bad).toBe(0);
  });
  it('keeps everything below head height within a few centimetres of the collision map', () => {
    const g = buildProps(MAP_BOXES).geo;
    let far = 0;
    for (let i = 0; i < g.pos.length; i += 3) {
      const x = g.pos[i], y = g.pos[i + 1], z = g.pos[i + 2];
      if (y > 2.3 || y < 0.01) continue;
      // distance to the nearest colliding box
      let best = Infinity;
      for (const b of MAP_BOXES) {
        if (!b.collide || b.rx !== 0) continue;
        const dx = Math.max(0, Math.abs(x - b.cx) - b.sx / 2), dy = Math.max(0, Math.abs(y - b.cy) - b.sy / 2), dz = Math.max(0, Math.abs(z - b.cz) - b.sz / 2);
        best = Math.min(best, Math.hypot(dx, dy, dz));
      }
      if (best > 0.1) far++;
    }
    expect(far).toBe(0);
  });
});
