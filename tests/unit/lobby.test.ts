import { describe, expect, it, vi } from 'vitest';

/** Every map's lobby: a spot in its streets with room for the squad and nothing between them and the camera. */
describe('lobby spots', () => {
  for (const id of ['piazza', 'bazaar', 'relay', 'kora', 'cayo', 'hanabi', 'jantar', 'taj']) {
    it(`${id}: a flat floor under the squad, and a clear view of them`, async () => {
      vi.resetModules();
      (globalThis as { name?: string }).name = id;
      const { MAP } = await import('../../src/sim/map');
      expect(MAP.id).toBe(id);
      const at = MAP.look.lobby!;
      const { Sim } = await import('../../src/sim/sim');
      const { defaultTuning } = await import('../../src/config/tuning');
      const { Vector3 } = await import('three');
      const { staticGeo } = await import('../../src/render/staticGeo');
      const w = new Sim(defaultTuning()).world, S = staticGeo(), fx = -Math.sin(at[3]), fz = -Math.cos(at[3]);
      // the one line-up every map shares: you, and up to four friends as they come in
      const { AHEAD, LINEUP, backFor } = await import('../../src/render/lineup');
      const places = LINEUP.flatMap((_, n) => LINEUP.slice(0, n + 1).map(([side, back]) => ({ side, ahead: AHEAD + back + backFor(n) }))), far = Math.max(...places.map((p) => p.ahead));
      const block = (x: number, y: number, z: number) => MAP.boxes.some((b) => Math.abs(x - b.cx) < b.sx / 2 && Math.abs(y - b.cy) < b.sy / 2 && Math.abs(z - b.cz) < b.sz / 2);
      for (const { side, ahead } of places) {
        const x = at[0] + fx * ahead - fz * side, z = at[2] + fz * ahead + fx * side, who = `${side} m to the side, ${ahead.toFixed(1)} m ahead`;
        expect(block(x, at[1] + 0.5, z), who).toBe(false);
        expect(1.2 - w.raycast(new Vector3(x, at[1] + 1.2, z), new Vector3(0, -1, 0), 5), who).toBeCloseTo(0, 1);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(w.raycast(new Vector3(x, at[1] + 1, z), new Vector3(dx, 0, dz), 0.6), who).toBeGreaterThan(0.45);
      }
      // nobody stands inside a house, seeing its signs from behind
      for (const ahead of [0, 2]) expect(block(at[0] + fx * ahead, at[1] + 0.5, at[2] + fz * ahead)).toBe(false);
      let inside = 0;
      const look = (p: ArrayLike<number>, idx: ArrayLike<number>, from: number) => {
        for (let t = 0; t < idx.length; t += 3) for (const [a, b, c] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.34, 0.33, 0.33], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
          const q = [0, 1, 2].map((k) => p[idx[t] * 3 + k] * a + p[idx[t + 1] * 3 + k] * b + p[idx[t + 2] * 3 + k] * c);
          const dx = q[0] - at[0], dz = q[2] - at[2], ahead = dx * fx + dz * fz, side = -dx * fz + dz * fx, up = q[1] - at[1];
          if (ahead > -0.1 && ahead < far + 0.3 && Math.abs(side) < 0.15 + ahead * 0.175 && up > from && up < Math.min(1.95, 0.5 + ahead * 0.4)) { inside++; break; }
        }
      };
      look(S.world.position, S.world.index, 0.05); look(S.props.pos, S.props.idx, 0.05); look(S.foliage.geo.pos, S.foliage.geo.idx, 0.35);
      expect(inside).toBe(0);
    }, 30000);
  }
});
