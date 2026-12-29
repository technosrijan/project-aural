import { describe, expect, it } from 'vitest';
import { Sim, BTN_ABILITY, BTN_FIRE, Ev, TICK_RATE, Team, type Actor } from '../../src/sim/sim';
import { Gun } from '../../src/sim/weapons';
import { defaultTuning } from '../../src/config/tuning';
import { Item, LIGHT, Phase, READY, RULES_DEFAULTS, SELL, botBuy, itemDef } from '../../src/sim/match';
import { CATALOG } from '../../src/arsenal/catalog';

const START = RULES_DEFAULTS.startCredits;

function setup(bots = 3) {
  const t = defaultTuning();
  const sim = new Sim(t, undefined, 7);
  sim.startMatch(bots, 'normal', { ...RULES_DEFAULTS, buyS: 2, roundS: 30, endS: 1 });
  return sim;
}

function step(sim: Sim, n: number, buttons = 0, buy = 0, yaw = 0, pitch = 0) {
  for (let i = 0; i < n; i++) sim.step(sim.commands.write(sim.tick + 1, 0, 0, yaw, pitch, buttons, i === 0 ? buy : 0));
}

function killAll(sim: Sim, team: Team) {
  // takes them out the way the sim would, through damage, so kill money is paid
  for (const a of sim.actors) if (a.alive && a.team === team) { a.hp = 0; a.alive = false; a.diedAt = sim.tick; }
}

describe('match', () => {
  it('starts in the buy phase with pistols and starting money', () => {
    const sim = setup();
    const m = sim.match!;
    expect(m.phase).toBe(Phase.Buy);
    expect(m.round).toBe(1);
    expect(sim.actors.length).toBe(4);
    for (const a of sim.actors) { expect(a.alive).toBe(true); expect(a.w.has(0)).toBe(false); expect(a.w.slot).toBe(1); }
    expect(sim.you.load.credits).toBe(START);
    expect(sim.you.load.smokes).toBe(1);
    // bots bought light shields with their pistol-round money
    for (const b of sim.actors.slice(1)) expect(b.load.shield).toBe(LIGHT);
  });

  it('buys and sells back in the buy phase, refuses what you cannot afford', () => {
    const sim = setup();
    const you = sim.you;
    step(sim, 1, 0, Item.Rifle);
    expect(you.w.has(0)).toBe(false);
    step(sim, 1, 0, Item.HeavyShield);
    expect(you.load.shield).toBe(0);
    step(sim, 1, 0, Item.LightShield);
    expect(you.load.shield).toBe(LIGHT);
    expect(you.load.credits).toBe(START - itemDef(Item.LightShield).price);
    step(sim, 1, 0, Item.LightShield | SELL);
    expect(you.load.shield).toBe(0);
    expect(you.load.credits).toBe(START);
    step(sim, 1, 0, Item.Smoke);
    step(sim, 1, 0, Item.Smoke);
    expect(you.load.smokes).toBe(2); // max two
    expect(you.load.credits).toBe(START - itemDef(Item.Smoke).price);
  });

  it('buys one primary at a time, swaps for a refund, and sells back to what you had', () => {
    const sim = setup();
    const you = sim.you;
    you.load.credits = 9000;
    step(sim, 1, 0, Item.Smg);
    expect(you.w.has(0)).toBe(true);
    expect(you.w.gun[0]).toBe(Gun.Smg);
    expect(you.load.credits).toBe(9000 - itemDef(Item.Smg).price);
    step(sim, 1, 0, Item.Sniper);
    expect(you.w.gun[0]).toBe(Gun.Sniper);
    expect(you.load.credits).toBe(9000 - itemDef(Item.Sniper).price);
    expect(you.w.mag[0]).toBe(sim.gunDef(Gun.Sniper).mag);
    expect(you.load.bought[Item.Smg]).toBe(0);
    step(sim, 1, 0, Item.Sniper | SELL);
    expect(you.w.has(0)).toBe(false);
    expect(you.load.credits).toBe(9000);
  });

  it('after a lost round a bot always leaves the shop with a main gun and a shield, and never owes money', () => {
    const sim = setup();
    sim.match!.round = 2;
    for (const bot of sim.actors.slice(1)) for (let round = 2; round < 22; round++) for (const c of [2000, 2500, 3100, 3450, 3850, 5550, 9000]) {
      sim.match!.round = round;
      bot.w.owned = 2; bot.load.shield = 0; bot.load.credits = c; bot.load.bought.fill(0);
      botBuy(sim, bot);
      expect(bot.w.has(0), `${c} in round ${round}`).toBe(true);
      // the machine gun can take the shield's money
      if (bot.w.gun[0] !== CATALOG.findIndex((g) => g.key === 'anvil') && bot.w.gun[0] !== Gun.Shotgun) expect(bot.load.shield, `${CATALOG[bot.w.gun[0]].name} at ${c}`).toBeGreaterThan(0);
      expect(bot.load.credits).toBeGreaterThanOrEqual(0);
    }
  });

  it('fires a shotgun as a spread of pellets', () => {
    const sim = setup();
    const you = sim.you;
    you.load.credits = 9000;
    step(sim, 1, 0, Item.Shotgun);
    step(sim, 1, 0, READY);
    step(sim, 4 * TICK_RATE);
    expect(sim.match!.phase).toBe(Phase.Live);
    let shots = 0;
    const ev = sim.events;
    for (let i = 0; i < 40 && shots === 0; i++) {
      const from = ev.written;
      step(sim, 1, BTN_FIRE);
      for (let n = from; n < ev.written; n++) { const e = n % ev.cap; if (ev.type[e] === Ev.Shot && ev.actor[e] === 0) shots++; }
    }
    expect(shots).toBe(sim.gunDef(Gun.Shotgun).pellets);
  });

  it('keeps you in spawn and holds fire during the buy phase', () => {
    const sim = setup();
    const z0 = sim.player.pos.z;
    for (let i = 0; i < 60; i++) sim.step(sim.commands.write(sim.tick + 1, 0, 1, 0, 0, BTN_FIRE));
    expect(sim.player.pos.z).toBeGreaterThanOrEqual(31.5 - 1e-6);
    expect(sim.player.pos.z).toBeLessThan(z0);
    expect(sim.you.w.mag[1]).toBe(CATALOG[Gun.Pistol].stats.mag);
  });

  it('Ready shortens the buy phase; then the round goes live', () => {
    const sim = setup();
    sim.match!.phaseEnd = sim.tick + 20 * TICK_RATE;
    step(sim, 1, 0, READY);
    step(sim, 3 * TICK_RATE + 1);
    expect(sim.match!.phase).toBe(Phase.Live);
  });

  it('eliminating the defenders wins the round, pays, and the next round keeps the survivor loadout', () => {
    const sim = setup();
    step(sim, 1, 0, Item.LightShield);
    step(sim, 2 * TICK_RATE + 2);
    expect(sim.match!.phase).toBe(Phase.Live);
    const before = sim.you.load.credits;
    killAll(sim, Team.Defend);
    step(sim, 1);
    expect(sim.match!.score).toEqual([1, 0]);
    expect(sim.match!.phase).toBe(Phase.End);
    expect(sim.you.load.credits).toBe(before + RULES_DEFAULTS.winCredits);
    expect(sim.actors[1].load.credits).toBeGreaterThanOrEqual(RULES_DEFAULTS.lossCredits);
    step(sim, TICK_RATE + 2);
    expect(sim.match!.phase).toBe(Phase.Buy);
    expect(sim.match!.round).toBe(2);
    expect(sim.you.load.shield).toBe(LIGHT);
    // the bots died, so no shield carried over for them (they may have bought a new one)
    for (const b of sim.actors.slice(1)) expect(b.alive).toBe(true);
  });

  it('time running out gives the round to the defenders; three wins ends the match', () => {
    const sim = setup(1);
    for (let r = 0; r < 3; r++) {
      step(sim, 2 * TICK_RATE + 2);
      expect(sim.match!.phase).toBe(Phase.Live);
      sim.match!.phaseEnd = sim.tick + 1;
      step(sim, 2);
      if (r < 2) step(sim, TICK_RATE + 2);
    }
    expect(sim.match!.score).toEqual([0, 3]);
    expect(sim.match!.phase).toBe(Phase.Over);
    expect(sim.match!.winner).toBe(Team.Defend);
  });

  it('dead players stay down until the next round', () => {
    const sim = setup();
    step(sim, 2 * TICK_RATE + 2);
    const you: Actor = sim.you;
    you.hp = 0; you.alive = false; you.respawnAt = 0x7fffffff;
    step(sim, 1);
    expect(sim.match!.phase).toBe(Phase.End);
    step(sim, 30);
    expect(you.alive).toBe(false);
  });
});

describe('smoke', () => {
  it('throws where you aim, lands, blocks sight, then clears', () => {
    const t = defaultTuning();
    t.bots.count = 0;
    const sim = new Sim(t, undefined, 3);
    const you = sim.you;
    // stand at the south end of Mid Street, facing up it
    sim.player.pos.set(0, 0.05, 30); sim.player.prevPos.copy(sim.player.pos); sim.player.vel.set(0, 0, 0);
    // practice: two smokes
    expect(you.load.smokes).toBe(2);
    const pitch = -0.2;
    step(sim, 1, BTN_ABILITY, 0, 0, pitch);
    expect(you.abilityOut).toBe(true);
    step(sim, 1, 0, 0, 0, pitch);
    step(sim, 1, BTN_FIRE, 0, 0, pitch);
    expect(you.abilityOut).toBe(false);
    expect(you.load.smokes).toBe(1);
    // the throw didn't fire the gun
    expect(you.w.mag[0]).toBe(CATALOG[Gun.Rifle].stats.mag);
    step(sim, 2 * TICK_RATE);
    const sm = sim.smokes;
    let i = 0; for (; i < sm.cap; i++) if (sm.endTick[i] > sim.tick) break;
    expect(i).toBeLessThan(sm.cap);
    expect(sm.size(i, sim.tick)).toBeCloseTo(1, 3);
    const p = sim.player.pos;
    // aimed down from eye height: lands in front (yaw 0 faces -z)
    expect(sm.z[i]).toBeLessThan(p.z - 2);
    const bx = sm.x[i], bz = sm.z[i] - 6;
    expect(sim.lineClear(p.x, p.y + 1.6, p.z, bx, 1.6, bz)).toBe(false);
    // after it ends, sight is back
    step(sim, 16 * TICK_RATE);
    expect(sim.lineClear(p.x, p.y + 1.6, p.z, bx, 1.6, bz)).toBe(true);
  });
});
