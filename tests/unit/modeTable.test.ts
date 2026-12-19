import { describe, expect, it } from 'vitest';
import { Sim, TICK_RATE, Team, type Actor } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { Item, Phase } from '../../src/sim/match';
import { FFA_PLAYERS, setupMode, type ModeOptions } from '../../src/sim/modes';
import { Gun } from '../../src/sim/weapons';

const OPTS: ModeOptions = { size: 5, length: 'quick', primary: Gun.Rifle, buyS: 1, roundS: 60 };

function step(sim: Sim, n: number, buy = 0) {
  for (let i = 0; i < n; i++) {
    sim.step(sim.commands.write(sim.tick + 1, 0, 0, sim.player.yaw, 0, 0, i === 0 ? buy : 0));
  }
}
function freeze(sim: Sim) { for (const a of sim.actors) if (a.brain) a.brain = null; }
function kill(sim: Sim, victim: Actor, killer: Actor) {
  (sim as unknown as { kill(v: Actor, k: Actor, h: boolean): void }).kill(victim, killer, false);
}
function start(id: 'strike' | 'tdm' | 'ffa', o: Partial<ModeOptions> = {}, seed = 5) {
  const s = setupMode(id, { ...OPTS, ...o });
  const sim = new Sim(defaultTuning(), undefined, seed);
  sim.startMatch(s.bots, 'normal', s.rules, { kind: s.kind, allies: s.allies, primary: s.primary });
  freeze(sim);
  return { sim, s };
}

describe('mode table', () => {
  it('Strike Quick is first to 4 with a swap after 3; Full is first to 7 with a swap after 6', () => {
    const q = setupMode('strike', OPTS), f = setupMode('strike', { ...OPTS, length: 'full' });
    expect(q.kind).toBe('strike');
    expect([q.rules.winRounds, q.rules.swapAfter]).toEqual([4, 3]);
    expect([f.rules.winRounds, f.rules.swapAfter]).toEqual([7, 6]);
    // Quick pays more after a loss
    expect(q.rules.lossCredits).toBeGreaterThan(f.rules.lossCredits);
    expect(q.allies).toBe(4);
  });

  it('Team Deathmatch is first to 50 in 6 minutes; Deathmatch has 8 players, first to 25', () => {
    const t = setupMode('tdm', { ...OPTS, size: 3 }), d = setupMode('ffa', OPTS);
    expect([t.rules.killTarget, t.rules.timeS, t.bots, t.allies]).toEqual([50, 360, 3, 2]);
    expect([d.rules.killTarget, d.rules.timeS, d.bots + 1]).toEqual([25, 360, FFA_PLAYERS]);
  });
});

describe('Strike: the deciding round', () => {
  it('gives everyone enough money for a full kit when the score is level one round from the end', () => {
    const { sim, s } = start('strike', { size: 3 });
    step(sim, 2 * TICK_RATE);
    const m = sim.match!;
    expect(m.phase).toBe(Phase.Live);
    m.score[0] = s.rules.winRounds - 2; m.score[1] = s.rules.winRounds - 1;
    m.round = 4; // past the swap
    for (const a of sim.actors) a.load.credits = 0;
    // your side wins this round: 3-3
    for (const a of sim.actors) if (a.squad === 1) kill(sim, a, sim.you);
    step(sim, Math.round((s.rules.endS + 0.2) * TICK_RATE));
    expect(m.phase).toBe(Phase.Buy);
    expect(m.score).toEqual([3, 3]);
    for (const a of sim.actors) expect(a.load.credits).toBeGreaterThanOrEqual(s.rules.deciderCredits);
  });
});

describe('Team Deathmatch', () => {
  it('lets you pick the gun for your next life while you are down', () => {
    const { sim } = start('tdm');
    step(sim, 2);
    expect(sim.you.w.gun[0]).toBe(Gun.Rifle);
    const foe = sim.actors.find((a) => a.squad === 1)!;
    kill(sim, sim.you, foe);
    step(sim, 1, Item.Shotgun);
    expect(sim.you.nextGun).toBe(Gun.Shotgun);
    step(sim, 4 * TICK_RATE);
    expect(sim.you.alive).toBe(true);
    expect(sim.you.w.gun[0]).toBe(Gun.Shotgun);
  });

  it('does not bring you back next to an enemy standing in your spawn', () => {
    const { sim } = start('tdm', {}, 9);
    step(sim, 2);
    const foe = sim.actors.find((a) => a.squad === 1)!;
    const sp = sim.you.team === Team.Attack ? sim.map.attackerSpawn : { x: sim.map.defenderSpawn.x0, y: 0, z: sim.map.defenderSpawn.z };
    kill(sim, sim.you, foe);
    foe.s.pos.set(sp.x, (sp as { y: number }).y ?? 0, sp.z); foe.s.prevPos.copy(foe.s.pos);
    step(sim, Math.round(3.2 * TICK_RATE));
    expect(sim.you.alive).toBe(true);
    const d = Math.hypot(sim.you.s.pos.x - foe.s.pos.x, sim.you.s.pos.z - foe.s.pos.z);
    expect(d).toBeGreaterThan(10);
  });
});
