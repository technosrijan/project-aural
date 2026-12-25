import { describe, expect, it, vi } from 'vitest';

/** Every map's lobby: a terrace in the open, with nothing of the town standing on it or in front of the camera. */
describe('lobby terraces', () => {
  for (const id of ['piazza', 'bazaar', 'relay', 'kora', 'cayo', 'hanabi', 'jantar', 'taj']) {
    it(`${id}: nothing stands on the terrace, and it is light to draw`, async () => {
      vi.resetModules();
      (globalThis as { name?: string }).name = id;
      const { MAP } = await import('../../src/sim/map');
      expect(MAP.id).toBe(id);
      const K = MAP.look, at = K.lobby!;
      const { AHEAD, EYE, buildTerrace } = await import('../../src/world/terrace');
      const { staticGeo } = await import('../../src/render/staticGeo');
      const S = staticGeo(), fx = -Math.sin(at[3]), fz = -Math.cos(at[3]);
      let inside = 0;
      const look = (p: ArrayLike<number>, idx: ArrayLike<number>) => {
        for (let t = 0; t < idx.length; t += 3) for (const [a, b, c] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.34, 0.33, 0.33], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
          const q = [0, 1, 2].map((k) => p[idx[t] * 3 + k] * a + p[idx[t + 1] * 3 + k] * b + p[idx[t + 2] * 3 + k] * c);
          const dx = q[0] - at[0], dz = q[2] - at[2], ahead = dx * fx + dz * fz, side = -dx * fz + dz * fx, up = q[1] - at[1] + EYE;
          // from where the camera steps back to for a full party, to the rail, as wide as the picture is there
          if (ahead > -1.9 && ahead < AHEAD + 2.3 && Math.abs(side) < Math.max(0.4, (ahead + 1.8) * 0.6) && up > 0 && up < 2.4) { inside++; break; }
        }
      };
      look(S.world.position, S.world.index); look(S.props.pos, S.props.idx); look(S.foliage.geo.pos, S.foliage.geo.idx);
      expect(inside).toBe(0);
      expect(buildTerrace(K, [at[0], at[1], at[2]], at[3]).triangles).toBeLessThan(6000);
    }, 30000);
  }
});
