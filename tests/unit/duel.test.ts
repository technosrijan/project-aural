import { describe, expect, it } from 'vitest';
import { Sim, TICK_RATE, Team, type Actor } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { EndReason, Phase, READY } from '../../src/sim/match';
import { DUEL_CARDS, setupMode } from '../../src/sim/modes';
import { Gun } from '../../src/sim/weapons';

function step(sim: Sim, n: number, buy = 0) {
  for (let i = 0; i < n; i++) sim.step(sim.commands.write(sim.tick + 1, 0, 0, sim.player.yaw, 0, 0, i === 0 ? buy : 0));
}
function freeze(sim: Sim) { for (const a of sim.actors) if (a.brain) a.brain = null; }
function kill(sim: Sim, victim: Actor, killer: Actor) {
  (sim as unknown as { kill(v: Actor, k: Actor, h: boolean): void }).kill(victim, killer, false);
}
function start(size = 1, seed = 7) {
  const s = setupMode('duel', { size, length: 'quick', primary: 0, buyS: 20, roundS: 100 });
  const sim = new Sim(defaultTuning(), undefined, seed);
  sim.startMatch(s.bots, 'normal', s.rules, { kind: s.kind, allies: s.allies });
  freeze(sim);
  return { sim, s };
}
const inside = (r: number[], x: number, z: number) => x >= r[0] - 0.01 && x <= r[2] + 0.01 && z >= r[1] - 0.01 && z <= r[3] + 0.01;
function goLive(sim: Sim) { step(sim, 1, READY); step(sim, Math.round(3.2 * TICK_RATE)); expect(sim.match!.phase).toBe(Phase.Live); }

describe('Duel', () => {
  it('is 1 v 1 or 2 v 2, first to 7', () => {
    expect(setupMode('duel', { size: 1, length: 'quick', primary: 0, buyS: 1, roundS: 1 }).bots).toBe(1);
    const two = setupMode('duel', { size: 2, length: 'quick', primary: 0, buyS: 1, roundS: 1 });
    expect([two.bots, two.allies, two.rules.winRounds]).toEqual([2, 1, 7]);
  });

  it('fences a site in and starts the two sides at opposite ends, with the same loadout', () => {
    for (const seed of [1, 2, 3, 4]) {
      const { sim } = start(2, seed);
      const m = sim.match!, r = m.arena;
      expect(r[2] - r[0]).toBeGreaterThan(10);
      expect(r[3] - r[1]).toBeGreaterThan(10);
      const card = DUEL_CARDS[m.cards[0]];
      const atk = sim.actors.filter((a) => a.team === Team.Attack), def = sim.actors.filter((a) => a.team === Team.Defend);
      for (const a of sim.actors) {
        expect(inside(r, a.s.pos.x, a.s.pos.z)).toBe(true);
        if (card.gun === Gun.Pistol) expect(a.w.has(0)).toBe(false); else expect(a.w.gun[0]).toBe(card.gun);
      }
      const d = Math.hypot(atk[0].s.pos.x - def[0].s.pos.x, atk[0].s.pos.z - def[0].s.pos.z);
      expect(d).toBeGreaterThan(10);
    }
  });

  it('keeps everyone inside the fence', () => {
    const { sim } = start();
    goLive(sim);
    const r = sim.match!.arena;
    sim.you.s.pos.x = r[2] + 5; sim.you.s.prevPos.copy(sim.you.s.pos);
    step(sim, 2);
    expect(inside(r, sim.you.s.pos.x, sim.you.s.pos.z)).toBe(true);
  });

  it('last side standing takes the round; at time the side with more health does; level health is a draw', () => {
    const { sim } = start();
    const m = sim.match!;
    goLive(sim);
    const foe = sim.actors[1];
    kill(sim, foe, sim.you);
    step(sim, 1);
    expect(m.score[0]).toBe(1);
    expect(m.lastReason).toBe(EndReason.Elimination);
    step(sim, Math.round((m.rules.endS + 0.2) * TICK_RATE));
    expect(m.phase).toBe(Phase.Buy);
    goLive(sim);
    sim.actors[1].hp = 40;
    m.phaseEnd = sim.tick + 1;
    step(sim, 2);
    expect(m.lastReason).toBe(EndReason.Health);
    expect(m.score[0]).toBe(2);
    step(sim, Math.round((m.rules.endS + 0.2) * TICK_RATE));
    goLive(sim);
    for (const a of sim.actors) { a.hp = 100; a.load.shield = 0; }
    m.phaseEnd = sim.tick + 1;
    step(sim, 2);
    expect(m.lastReason).toBe(EndReason.Draw);
    expect(m.score).toEqual([2, 0]);
    expect(m.phase).toBe(Phase.End);
  });
});
