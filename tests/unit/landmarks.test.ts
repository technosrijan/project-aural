import { describe, expect, it } from 'vitest';
import { MAPS } from '../../src/sim/allMaps';
import type { Box } from '../../src/sim/mapTypes';
import { buildLandmarks } from '../../src/world/landmarks';
import { placeCallouts } from '../../src/world/signs';

function dist(b: Box, x: number, y: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - b.cx) - b.sx / 2), dz = Math.max(0, Math.abs(z - b.cz) - b.sz / 2);
  const dy = Math.max(0, Math.abs(y - b.cy) - b.sy / 2);
  return Math.hypot(dx, dy, dz);
}

describe.each(MAPS.map((m) => [m.id, m] as const))('landmarks and signs: %s', (_id, map) => {
  const L = map.geom!.layout;
  const { geo } = buildLandmarks(L, { roofs: map.look.roofs });
  const solid = map.boxes.filter((b) => b.collide && b.rx === 0 && b.cy > 0);

  it('builds finite geometry within its budget', () => {
    expect(geo.triangles).toBeLessThan(25_000);
    for (const v of geo.pos) expect(Number.isFinite(v)).toBe(true);
  });

  it('keeps everything below head height within 0.1 m of something solid, so the dressing never changes how the map plays', () => {
    const off: string[] = [];
    for (let i = 0; i < geo.pos.length; i += 3) {
      const x = geo.pos[i], y = geo.pos[i + 1], z = geo.pos[i + 2];
      if (y > 2.3 || y < 0.03 || z < -72) continue; // (past the north wall there is only a view)
      let best = Infinity;
      for (const b of solid) best = Math.min(best, dist(b, x, y, z));
      if (best > 0.1) off.push(`${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`);
    }
    expect(off.slice(0, 8)).toEqual([]);
  });

  it('puts every callout on a wall, above head height, with no two plates overlapping', () => {
    const plates = placeCallouts(map.geom!);
    const missing = (L.callouts ?? []).filter((c) => !plates.some((p) => p.text === c.text)).map((c) => c.text);
    expect(missing).toEqual([]);
    for (const p of plates) expect(p.y - p.h / 2).toBeGreaterThan(2.4);
    for (let i = 0; i < plates.length; i++) for (let j = i + 1; j < plates.length; j++) {
      const a = plates[i], b = plates[j];
      expect(Math.hypot(a.x - b.x, a.z - b.z) > (a.w + b.w) / 2 || Math.abs(a.nx - b.nx) + Math.abs(a.nz - b.nz) > 0.5).toBe(true);
    }
  });
});
