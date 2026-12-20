import { describe, expect, it } from 'vitest';
import { Sim, TICK_RATE, type Actor } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { Phase } from '../../src/sim/match';
import { FFA_PLAYERS, ladderGuns, setupMode } from '../../src/sim/modes';
import { CATALOG } from '../../src/arsenal/catalog';

function step(sim: Sim, n: number) { for (let i = 0; i < n; i++) sim.step(sim.commands.write(sim.tick + 1, 0, 0, sim.player.yaw, 0, 0, 0)); }
function kill(sim: Sim, victim: Actor, killer: Actor) {
  (sim as unknown as { kill(v: Actor, k: Actor, h: boolean): void }).kill(victim, killer, false);
}
function start(seed = 3) {
  const s = setupMode('ladder', { size: 5, length: 'quick', primary: 0, buyS: 1, roundS: 1 });
  const sim = new Sim(defaultTuning(), undefined, seed);
  sim.startMatch(s.bots, 'normal', s.rules, { kind: s.kind, allies: s.allies });
  for (const a of sim.actors) if (a.brain) a.brain = null;
  return sim;
}

describe('Gun Ladder', () => {
  it('climbs every main gun in the arsenal and ends on a sidearm', () => {
    const l = ladderGuns();
    expect(l.length).toBe(CATALOG.length);
    expect(CATALOG[l[0]].key).toBe('rifle');
    expect(CATALOG[l[l.length - 1]].slot).toBe(1);
  });

  it('starts all 8 players on the first gun only, and two kills move you up', () => {
    const sim = start(), l = sim.ladder;
    expect(sim.actors.length).toBe(FFA_PLAYERS);
    expect(sim.you.w.current).toBe(l[0]);
    expect(sim.you.w.has(1)).toBe(false);
    kill(sim, sim.actors[1], sim.you);
    expect(sim.you.ladderStep).toBe(0);
    kill(sim, sim.actors[2], sim.you);
    expect(sim.you.ladderStep).toBe(1);
    expect(sim.you.w.current).toBe(l[1]);
  });

  it('a kill with the last gun wins at once', () => {
    const sim = start(), l = sim.ladder;
    step(sim, 2);
    sim.you.ladderStep = l.length - 1; sim.setLadderGun(sim.you);
    expect(sim.you.w.has(0)).toBe(false);
    kill(sim, sim.actors[3], sim.you);
    step(sim, 1);
    expect(sim.match!.phase).toBe(Phase.Over);
    expect(sim.match!.winner).toBe(0);
  });

  it('at time, the highest rung wins', () => {
    const sim = start();
    sim.actors[4].ladderStep = 2;
    sim.match!.phaseEnd = sim.tick + 1;
    step(sim, Math.round(0.1 * TICK_RATE));
    expect(sim.match!.winner).toBe(4);
  });
});
