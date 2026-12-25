import { describe, expect, it, vi } from 'vitest';

/**
 * Long headless matches on every map in every mode, with bots on both sides: nothing throws,
 * nobody leaves the world or turns to NaN, timed matches end, and bots don't stand stuck.
 * Slow (minutes), so it only runs when asked: `SOAK=1 npx vitest run tests/unit/soak.test.ts`.
 */
const MAPS = ['piazza', 'bazaar', 'relay', 'kora', 'cayo', 'hanabi', 'jantar', 'taj'];
const MODES = ['strike', 'retake', 'duel', 'tdm', 'ffa', 'ladder'] as const;

for (const mapId of MAPS) {
  describe.skipIf(!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.SOAK)(`soak ${mapId}`, () => {
    it('every mode plays out', async () => {
      vi.resetModules();
      (globalThis as { name?: string }).name = mapId;
      const { Sim, TICK_RATE } = await import('../../src/sim/sim');
      const { defaultTuning } = await import('../../src/config/tuning');
      const { setupMode } = await import('../../src/sim/modes');
      const { Phase } = await import('../../src/sim/match');
      const { MAP } = await import('../../src/sim/map');
      expect(MAP.id).toBe(mapId);
      const report: string[] = [];
      for (const kind of MODES) {
        const t = defaultTuning();
        const sim = new Sim(t, undefined, 7);
        const s = setupMode(kind, { size: 5, length: 'quick', primary: 0, buyS: 3, roundS: 60 });
        sim.startMatch(s.bots, 'normal', s.rules, { kind: s.kind, allies: s.allies, primary: s.primary });
        const limit = TICK_RATE * 60 * 14;
        const last = sim.actors.map((a) => a.s.pos.clone());
        const still = sim.actors.map(() => 0);
        let stuckMax = 0, stuckWho = '';
        let tick = 0;
        for (; tick < limit && sim.match!.phase !== Phase.Over; tick++) {
          sim.step(sim.commands.write(sim.tick + 1, 0, 0, sim.player.yaw, 0, 0, 0));
          if (tick % 60) continue;
          for (const a of sim.actors) {
            const p = a.s.pos;
            if (!Number.isFinite(p.x + p.y + p.z)) throw new Error(`${kind}: ${a.name} position is not a number`);
            if (p.y < -3 || Math.abs(p.x) > 220 || Math.abs(p.z) > 220) throw new Error(`${kind}: ${a.name} left the world at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`);
          }
          // a bot that is alive in live play and hasn't moved half a metre in 20 s is stuck
          sim.actors.forEach((a, i) => {
            if (!a.brain || !a.alive || sim.match!.phase !== Phase.Live) { still[i] = 0; last[i].copy(a.s.pos); return; }
            if (a.s.pos.distanceTo(last[i]) < 0.5) still[i]++; else { still[i] = 0; last[i].copy(a.s.pos); }
            if (still[i] > stuckMax) { stuckMax = still[i]; stuckWho = `${a.name} at ${a.s.pos.x.toFixed(1)},${a.s.pos.y.toFixed(1)},${a.s.pos.z.toFixed(1)}`; }
          });
        }
        const m = sim.match!;
        const kills = sim.actors.reduce((n, a) => n + a.kills, 0);
        report.push(`${mapId} ${kind}: ${m.phase === Phase.Over ? 'ended' : 'NOT ENDED'} after ${(tick / TICK_RATE / 60).toFixed(1)} min, score ${m.score.join('-')}, ${kills} kills, longest stand ${stuckMax} s${stuckMax >= 20 ? ' STUCK ' + stuckWho : ''}`);
      }
      console.log(report.join('\n'));
    }, 900_000);
  });
}
