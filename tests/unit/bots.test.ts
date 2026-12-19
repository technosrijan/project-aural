import { describe, expect, it } from 'vitest';
import { Sim, TICK_RATE } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { RULES_DEFAULTS } from '../../src/sim/match';
import { MAPS } from '../../src/sim/allMaps';

describe.each(MAPS.map((m) => [m.id, m] as const))('bots on %s', (_id, map) => {
  it('walk their routes for half a minute without getting stuck or snapping direction', () => {
    const sim = new Sim(defaultTuning(), undefined, 5, map);
    sim.startMatch(4, 'normal', { ...RULES_DEFAULTS, buyS: 1, roundS: 90, endS: 1 });
    let moved = 0;
    const prev = sim.actors.map((a) => a.s.pos.clone());
    for (let i = 0; i < 30 * TICK_RATE; i++) {
      sim.step(sim.commands.write(sim.tick + 1, 0, 0, 0, 0, 0, 0));
      sim.actors.forEach((a, k) => { if (a.brain) moved += a.s.pos.distanceTo(prev[k]); prev[k].copy(a.s.pos); });
    }
    let rescues = 0, jerks = 0;
    for (const a of sim.actors) if (a.brain) { rescues += a.brain.rescues; jerks += a.brain.jerks; }
    expect(moved).toBeGreaterThan(100);
    expect(rescues).toBe(0);
    expect(jerks).toBe(0);
  });
});
