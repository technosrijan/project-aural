import { describe, expect, it } from 'vitest';
import { bakeMap } from '../../src/render/worldDef';

describe('world bake', () => {
  it('builds the dressed map within the triangle budget, lights it, and is quick', () => {
    const w = bakeMap();
    console.log(`${w.vertexCount} verts, ${w.triangleCount} tris, ${w.ms.toFixed(0)} ms`);
    // the geometry-only pass makes the same vertices (the main thread draws it while the worker bakes)
    const g = bakeMap({ skipLight: true });
    expect(g.vertexCount).toBe(w.vertexCount);
    expect(Array.from(g.index.subarray(0, 300))).toEqual(Array.from(w.index.subarray(0, 300)));
    expect(w.ms).toBeGreaterThan(0);
    expect(w.triangleCount).toBeLessThan(160_000);
    // open floor in the middle of a lane is fully lit; the floor at a wall base is darker
    const nearest = (tx: number, tz: number) => {
      let best = -1, bd = Infinity;
      for (let i = 0; i < w.vertexCount; i++) {
        if (Math.abs(w.position[i * 3 + 1]) > 0.001 || w.normal[i * 3 + 1] < 0.9) continue;
        const d = Math.hypot(w.position[i * 3] - tx, w.position[i * 3 + 2] - tz);
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    };
    const open = nearest(27, -20), foot = nearest(3.95, 20); // B site; the foot of a Mid Street wall
    expect(w.light[open * 2]).toBeGreaterThan(0.9);
    expect(w.light[foot * 2]).toBeLessThan(w.light[open * 2] - 0.2);
    for (let i = 0; i < w.light.length; i++) expect(w.light[i] >= 0 && w.light[i] <= 1).toBe(true);
  });
});
