import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CollisionWorld } from '../../src/sim/collision';
import { MAP_BOXES } from '../../src/sim/map';
import { Rng } from '../../src/sim/rng';

/** True if p is inside (or within m of) any colliding box. */
function inside(p: Vector3, m = 0.05): boolean {
  for (const b of MAP_BOXES) {
    if (!b.collide) continue;
    const c = Math.cos(b.rx), s = Math.sin(b.rx);
    const x = p.x - b.cx, y0 = p.y - b.cy, z0 = p.z - b.cz;
    const y = y0 * c + z0 * s, z = -y0 * s + z0 * c;
    if (Math.abs(x) < b.sx / 2 + m && Math.abs(y) < b.sy / 2 + m && Math.abs(z) < b.sz / 2 + m) return true;
  }
  return false;
}

describe('world raycast (box slab test)', () => {
  it('matches the BVH on 20,000 random rays, distance and normal', () => {
    const w = new CollisionWorld(MAP_BOXES);
    const rng = new Rng(7);
    const o = new Vector3(), d = new Vector3(), n1 = new Vector3();
    let hits = 0, mismatches = 0, normalMismatch = 0;
    for (let i = 0; i < 20000; i++) {
      o.set(rng.range(-45, 45), rng.range(0.2, 4), rng.range(-75, 80));
      if (inside(o)) continue; // rays never start inside walls in play
      d.set(rng.range(-1, 1), rng.range(-0.6, 0.6), rng.range(-1, 1)).normalize();
      const a = w.raycastBVH(o, d, 200);
      n1.copy(w.hitNormal);
      const b = w.raycast(o, d, 200);
      if (a === Infinity && b === Infinity) continue;
      hits++;
      if (Math.abs(a - b) > 1e-3) { mismatches++; continue; }
      if (n1.dot(w.hitNormal) < 0.99) normalMismatch++;
    }
    expect(hits).toBeGreaterThan(5000);
    // edges and corners can differ by a hair; allow a tiny share
    expect(mismatches / hits).toBeLessThan(0.001);
    expect(normalMismatch / hits).toBeLessThan(0.01);
  });
});
