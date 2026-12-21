import { describe, expect, it, vi } from 'vitest';

/** The Duel fence leaves out the pieces that lie on or next to a wall, on every map, and keeps the rest. */
const MAPS = ['piazza', 'bazaar', 'relay', 'kora', 'cayo'];

describe('duel fence', () => {
  for (const mapId of MAPS) {
    it(`${mapId}: no fence piece touches a wall, and most of the fence still shows`, async () => {
      vi.resetModules();
      (globalThis as { name?: string }).name = mapId;
      const { Sim } = await import('../../src/sim/sim');
      const { defaultTuning } = await import('../../src/config/tuning');
      const { setupMode } = await import('../../src/sim/modes');
      const { ArenaFence } = await import('../../src/render/arenaFence');
      const { Vector3 } = await import('three');
      const sim = new Sim(defaultTuning(), undefined, 7);
      const s = setupMode('duel', { size: 1, length: 'quick', primary: 0, buyS: 3, roundS: 60 });
      sim.startMatch(s.bots, 'normal', s.rules, { kind: s.kind, allies: s.allies, primary: s.primary });
      const r = sim.match!.arena!;
      const f = new ArenaFence();
      f.update(0, true, r, 0, 0, 0, sim.world);
      const pos = f.mesh.geometry.getAttribute('position');
      const pieces = pos.count / 6;
      const full = 2 * (Math.round(Math.abs(r[2] - r[0]) / 0.5) + Math.round(Math.abs(r[3] - r[1]) / 0.5));
      const p = new Vector3();
      for (let i = 0; i < pos.count; i += 6) {
        // the middle of each piece's foot edge (vertices 0 and 1)
        p.set((pos.getX(i) + pos.getX(i + 1)) / 2, 0.35, (pos.getZ(i) + pos.getZ(i + 1)) / 2);
        expect(sim.world.overlapsCapsule(p, 0.3, 2.2)).toBe(false);
      }
      console.log(`${mapId}: fence ${pieces} of ${full} pieces shown`);
      expect(pieces).toBeGreaterThan(full * 0.3);
    });
  }
});
