import { describe, expect, it } from 'vitest';
import { Sim, BTN_ACT, TICK_RATE, Team, type Actor } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { CARD_PICK, ChargeState, EndReason, Phase, READY } from '../../src/sim/match';
import { LOADOUT_CARDS, setupMode } from '../../src/sim/modes';

function step(sim: Sim, n: number, buy = 0) {
  for (let i = 0; i < n; i++) sim.step(sim.commands.write(sim.tick + 1, 0, 0, sim.player.yaw, 0, 0, i === 0 ? buy : 0));
}
function freeze(sim: Sim) { for (const a of sim.actors) if (a.brain) a.brain = null; }
function kill(sim: Sim, victim: Actor, killer: Actor) {
  (sim as unknown as { kill(v: Actor, k: Actor, h: boolean): void }).kill(victim, killer, false);
}
function start(size = 3, seed = 4) {
  const s = setupMode('retake', { size, length: 'quick', primary: 0, buyS: 20, roundS: 100 });
  const sim = new Sim(defaultTuning(), undefined, seed);
  sim.startMatch(s.bots, 'normal', s.rules, { kind: s.kind, allies: s.allies });
  freeze(sim);
  return { sim, s };
}

describe('Retake', () => {
  it('starts each round with the charge planted on a site and the guards around it', () => {
    const { sim } = start();
    const m = sim.match!, ch = m.charge;
    expect(m.kind).toBe('retake');
    expect(m.phase).toBe(Phase.Buy);
    expect(ch.state).toBe(ChargeState.Planted);
    expect(sim.siteAt(ch.x, ch.z)).toBe(ch.site);
    for (const a of sim.actors) {
      expect(a.alive).toBe(true);
      if (a.team === Team.Attack) expect(Math.hypot(a.s.pos.x - ch.x, a.s.pos.z - ch.z)).toBeLessThan(15);
    }
    expect(m.cards[0]).not.toBe(m.cards[1]);
  });

  it('gives you the loadout card you pick, and Ready starts the round soon with the fuse running', () => {
    const { sim } = start();
    const m = sim.match!;
    step(sim, 1, CARD_PICK | 1);
    const card = LOADOUT_CARDS[m.cards[1]];
    expect(sim.you.card).toBe(1);
    expect(sim.you.w.gun[0]).toBe(card.gun);
    expect(sim.you.load.shield).toBe(card.shield);
    // shop items do nothing in Retake
    step(sim, 1, 1);
    expect(sim.you.w.gun[0]).toBe(card.gun);
    step(sim, 1, READY);
    step(sim, Math.round(3.2 * TICK_RATE));
    expect(m.phase).toBe(Phase.Live);
    expect(m.charge.detonateAt).toBe(m.phaseEnd);
    expect((m.phaseEnd - sim.tick) / TICK_RATE).toBeGreaterThan(m.rules.fuseS - 1);
  });

  it('guards win if the charge goes off; sides swap every round', () => {
    const { sim } = start();
    const m = sim.match!;
    const team0 = sim.you.team;
    step(sim, 1, READY);
    step(sim, Math.round(3.2 * TICK_RATE));
    // everyone far from the blast
    for (const a of sim.actors) { a.s.pos.set(a.s.pos.x, a.s.pos.y, a.s.pos.z); }
    m.charge.detonateAt = sim.tick + 2; m.phaseEnd = m.charge.detonateAt;
    step(sim, 4);
    expect(m.lastReason).toBe(EndReason.Detonated);
    expect(m.score[team0 === Team.Attack ? 0 : 1]).toBe(1);
    step(sim, Math.round((m.rules.endS + 0.2) * TICK_RATE));
    expect(m.phase).toBe(Phase.Buy);
    expect(sim.you.team).not.toBe(team0);
    expect(m.charge.state).toBe(ChargeState.Planted);
  });

  it('retakers win by defusing, even after every guard is down', () => {
    const { sim } = start();
    const m = sim.match!, ch = m.charge;
    step(sim, 1, READY);
    step(sim, Math.round(3.2 * TICK_RATE));
    const retaker = sim.actors.find((a) => a.team === Team.Defend)!;
    for (const a of sim.actors) if (a.team === Team.Attack) kill(sim, a, retaker);
    step(sim, 2);
    expect(m.phase).toBe(Phase.Live); // still has to defuse
    retaker.s.pos.set(ch.x + 0.5, ch.y + 0.05, ch.z); retaker.s.prevPos.copy(retaker.s.pos); retaker.s.vel.set(0, 0, 0);
    retaker.cmd.buttons = BTN_ACT;
    step(sim, Math.round((m.rules.defuseS + 0.5) * TICK_RATE), 0);
    expect(m.lastReason).toBe(EndReason.Defused);
  });

  it('is first to 5', () => {
    const { s } = start();
    expect(s.rules.winRounds).toBe(5);
    expect(s.rules.swapEvery).toBe(1);
  });
});
