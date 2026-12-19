import { describe, expect, it } from 'vitest';
import { Sim, BTN_ACT, Ev, TICK_RATE, Team, type Actor } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { ChargeState, EndReason, Phase, RULES_DEFAULTS, type MatchRules } from '../../src/sim/match';
import { Gun } from '../../src/sim/weapons';

const FAST: MatchRules = { ...RULES_DEFAULTS, buyS: 1, roundS: 60, endS: 1, plantS: 2, defuseS: 3, fuseS: 5 };

function step(sim: Sim, n: number, buttons = 0) {
  for (let i = 0; i < n; i++) sim.step(sim.commands.write(sim.tick + 1, 0, 0, sim.player.yaw, 0, buttons, 0));
}
/** Bots that stand still and never shoot, so a test controls everything. */
function freeze(sim: Sim) { for (const a of sim.actors) if (a.brain) a.brain = null; }
function put(_sim: Sim, a: Actor, x: number, y: number, z: number) {
  a.s.pos.set(x, y + 0.05, z); a.s.prevPos.copy(a.s.pos); a.s.vel.set(0, 0, 0);
}
/** A ground-level nav point on a site. */
function siteSpot(sim: Sim, site: number): [number, number, number] {
  const nav = sim.nav;
  for (let i = 0; i < nav.x.length; i++) if (nav.y[i] < 0.5 && sim.siteAt(nav.x[i], nav.z[i]) === site) return [nav.x[i], nav.y[i], nav.z[i]];
  throw new Error('no site node');
}
function events(sim: Sim, from: number, type: Ev): number[] {
  const ev = sim.events, out: number[] = [];
  for (let n = from; n < ev.written; n++) { const e = n % ev.cap; if (ev.type[e] === type) out.push(e); }
  return out;
}
function kill(sim: Sim, victim: Actor, killer: Actor) {
  (sim as unknown as { kill(v: Actor, k: Actor, h: boolean): void }).kill(victim, killer, false);
}

describe('strike: plant and defuse', () => {
  function live(allies = 0) {
    const sim = new Sim(defaultTuning(), undefined, 11);
    sim.startMatch(3, 'normal', FAST, { allies });
    freeze(sim);
    step(sim, 2 * TICK_RATE);
    expect(sim.match!.phase).toBe(Phase.Live);
    return sim;
  }

  it('gives you the charge when you attack, and plants only on a site', () => {
    const sim = live();
    const ch = sim.match!.charge;
    expect(ch.state).toBe(ChargeState.Carried);
    expect(ch.carrier).toBe(0);
    step(sim, 3 * TICK_RATE, BTN_ACT); // in spawn: nothing happens
    expect(ch.state).toBe(ChargeState.Carried);
    const [x, y, z] = siteSpot(sim, 0);
    put(sim, sim.you, x, y, z);
    step(sim, 10);
    expect(sim.canAct(sim.you)).toBe(1);
    const from = sim.events.written;
    step(sim, Math.round(2.2 * TICK_RATE), BTN_ACT);
    expect(ch.state).toBe(ChargeState.Planted);
    expect(ch.site).toBe(0);
    expect(sim.match!.phaseEnd).toBe(ch.detonateAt);
    expect(events(sim, from, Ev.Charge).length).toBeGreaterThanOrEqual(2); // started, planted
  });

  it('detonates when nobody defuses: attackers win the round', () => {
    const sim = live();
    const [x, y, z] = siteSpot(sim, 0);
    put(sim, sim.you, x, y, z);
    step(sim, 10);
    step(sim, Math.round(2.2 * TICK_RATE), BTN_ACT);
    // walk off before the blast
    put(sim, sim.you, x, y, z + 40);
    step(sim, Math.round(5.3 * TICK_RATE));
    const m = sim.match!;
    expect(m.charge.state).toBe(ChargeState.Detonated);
    expect(m.score[0]).toBe(1);
    expect(m.lastReason).toBe(EndReason.Detonated);
  });

  it('a defender holding the button on the charge defuses it: defenders win', () => {
    const sim = live();
    const [x, y, z] = siteSpot(sim, 0);
    put(sim, sim.you, x, y, z);
    step(sim, 10);
    step(sim, Math.round(2.2 * TICK_RATE), BTN_ACT);
    const ch = sim.match!.charge;
    const d = sim.actors[1];
    expect(d.team).toBe(Team.Defend);
    put(sim, sim.you, x, y, z + 40);
    put(sim, d, ch.x + 0.5, ch.y, ch.z);
    d.cmd.buttons = BTN_ACT;
    step(sim, Math.round(3.3 * TICK_RATE));
    expect(ch.state).toBe(ChargeState.Defused);
    expect(sim.match!.score[1]).toBe(1);
    expect(sim.match!.lastReason).toBe(EndReason.Defused);
  });

  it('drops the charge when its carrier dies, and an ally picks it up', () => {
    const sim = live(1);
    const ally = sim.actors[1];
    expect(ally.squad).toBe(0);
    expect(ally.team).toBe(Team.Attack);
    const enemy = sim.actors.find((a) => a.squad === 1)!;
    kill(sim, sim.you, enemy);
    step(sim, 2);
    const ch = sim.match!.charge;
    expect(ch.state).toBe(ChargeState.Dropped);
    put(sim, ally, ch.x, ch.y, ch.z);
    step(sim, 2);
    expect(ch.state).toBe(ChargeState.Carried);
    expect(ch.carrier).toBe(ally.index);
  });

  it('swaps sides at half: new money, pistols, and you defend', () => {
    const sim = new Sim(defaultTuning(), undefined, 3);
    sim.startMatch(3, 'normal', { ...FAST, swapAfter: 1 }, { allies: 1 });
    freeze(sim);
    step(sim, 2 * TICK_RATE);
    sim.you.load.credits = 6000;
    const from = sim.events.written;
    for (const a of sim.actors) if (a.squad === 1) kill(sim, a, sim.you);
    step(sim, 2 * TICK_RATE);
    const m = sim.match!;
    expect(m.round).toBe(2);
    expect(m.score[0]).toBe(1);
    expect(events(sim, from, Ev.Sides).length).toBe(1);
    expect(sim.you.team).toBe(Team.Defend);
    expect(sim.actors[1].team).toBe(Team.Defend);
    for (const a of sim.actors) if (a.squad === 1) expect(a.team).toBe(Team.Attack);
    expect(sim.you.load.credits).toBe(FAST.startCredits);
    expect(sim.you.w.has(0)).toBe(false);
    // an enemy bot carries the charge now
    const ch = m.charge;
    expect(sim.actors[ch.carrier].squad).toBe(1);
  });
});

describe('team deathmatch and free-for-all', () => {
  it('team deathmatch: live at once, kills score for the squad, the dead come back', () => {
    const sim = new Sim(defaultTuning(), undefined, 5);
    sim.startMatch(4, 'normal', { ...RULES_DEFAULTS, killTarget: 3, respawnS: 1 }, { kind: 'tdm', allies: 2, primary: Gun.Smg });
    freeze(sim);
    const m = sim.match!;
    expect(m.phase).toBe(Phase.Live);
    expect(sim.actors.length).toBe(7);
    expect(sim.you.w.gun[0]).toBe(Gun.Smg);
    expect(sim.you.w.has(0) && sim.you.w.has(1)).toBe(true);
    const foes = sim.actors.filter((a) => a.squad === 1);
    kill(sim, foes[0], sim.you);
    expect(m.score[0]).toBe(1);
    step(sim, Math.round(1.2 * TICK_RATE));
    expect(foes[0].alive).toBe(true);
    expect(foes[0].guardUntil).toBeGreaterThan(sim.tick); // spawn protection
    kill(sim, foes[1], sim.you);
    kill(sim, foes[2], sim.actors[1]);
    step(sim, 2);
    expect(m.phase).toBe(Phase.Over);
    expect(m.winner).toBe(0);
  });

  it('free-for-all: everyone is an enemy, spawns spread out, first to the target wins', () => {
    const sim = new Sim(defaultTuning(), undefined, 9);
    sim.startMatch(7, 'normal', { ...RULES_DEFAULTS, killTarget: 2, respawnS: 1 }, { kind: 'ffa' });
    freeze(sim);
    const m = sim.match!;
    expect(sim.actors.length).toBe(8);
    expect(new Set(sim.actors.map((a) => a.squad)).size).toBe(8);
    for (const a of sim.actors) for (const b of sim.actors) if (a !== b) expect(sim.foes(a, b)).toBe(true);
    // nobody spawns on top of anyone
    let closest = Infinity;
    for (const a of sim.actors) for (const b of sim.actors) if (a !== b) closest = Math.min(closest, a.s.pos.distanceTo(b.s.pos));
    expect(closest).toBeGreaterThan(3);
    const b3 = sim.actors[3];
    kill(sim, sim.actors[1], b3);
    kill(sim, sim.actors[2], b3);
    step(sim, 2);
    expect(m.phase).toBe(Phase.Over);
    expect(m.winner).toBe(3);
  });

  it('roaming bots find each other and fight in team deathmatch', () => {
    const sim = new Sim(defaultTuning(), undefined, 21);
    sim.startMatch(5, 'normal', { ...RULES_DEFAULTS, killTarget: 99, timeS: 120 }, { kind: 'tdm', allies: 4 });
    sim.you.alive = false; sim.you.respawnAt = 0x7fffffff; // you sit out
    step(sim, 90 * TICK_RATE);
    const m = sim.match!;
    expect(m.score[0] + m.score[1]).toBeGreaterThan(3);
    for (const a of sim.actors) expect(Number.isFinite(a.s.pos.x + a.s.pos.y + a.s.pos.z)).toBe(true);
  });
});

describe('strike bots', () => {
  it('attacking bots take a site and plant within a few rounds', () => {
    // a whole match is chaotic: any one seed can see defenders hold every round, so try a few
    let plants = 0;
    for (const seed of [13, 5, 3, 21]) {
      const sim = new Sim(defaultTuning(), undefined, seed);
      sim.startMatch(5, 'normal', { ...RULES_DEFAULTS, swapAfter: 1, winRounds: 99 }, { allies: 4 });
      sim.you.brain = null;
      const from = sim.events.written;
      // you stay in spawn; after round 1 the bots attack
      for (let i = 0; i < 6 * 150 * TICK_RATE && plants === 0; i++) {
        const before = sim.events.written;
        step(sim, 1);
        for (const e of events(sim, Math.max(before, sim.events.written - sim.events.cap), Ev.Charge)) if (sim.events.zone[e] === ChargeState.Planted) plants++;
      }
      expect(sim.events.written).toBeGreaterThan(from);
      if (plants) break;
    }
    expect(plants).toBeGreaterThan(0);
  });
});
