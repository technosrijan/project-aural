import { describe, expect, it } from 'vitest';
import { Sim, BTN_ACT, BTN_FIRE, Ev, PICK_AMMO, PICK_SWAP, TICK_RATE, Team, type Actor } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { Phase, RULES_DEFAULTS, type MatchRules } from '../../src/sim/match';
import { Gun, Slot } from '../../src/sim/weapons';

const FAST: MatchRules = { ...RULES_DEFAULTS, buyS: 1, roundS: 60, endS: 1 };

function step(sim: Sim, n: number, buttons = 0, pitch = 1.4) {
  for (let i = 0; i < n; i++) sim.step(sim.commands.write(sim.tick + 1, 0, 0, sim.player.yaw, pitch, buttons, 0));
}
function freeze(sim: Sim) { for (const a of sim.actors) if (a.brain) a.brain = null; }
function kill(sim: Sim, victim: Actor, killer: Actor) {
  (sim as unknown as { kill(v: Actor, k: Actor, h: boolean): void }).kill(victim, killer, false);
}
function put(a: Actor, x: number, y: number, z: number) {
  a.s.pos.set(x, y + 0.05, z); a.s.prevPos.copy(a.s.pos); a.s.vel.set(0, 0, 0); a.safe.copy(a.s.pos);
}
function events(sim: Sim, from: number, type: Ev): number[] {
  const ev = sim.events, out: number[] = [];
  for (let n = from; n < ev.written; n++) { const e = n % ev.cap; if (ev.type[e] === type) out.push(e); }
  return out;
}
/** A ground nav point off the sites, at least 15 m from everyone, so nobody else walks over a gun put there. */
function openSpot(sim: Sim): [number, number, number] {
  const nav = sim.nav;
  for (let i = 0; i < nav.x.length; i++) {
    if (nav.y[i] > 0.3 || sim.siteAt(nav.x[i], nav.z[i]) >= 0) continue;
    if (sim.actors.every((a) => Math.hypot(a.s.pos.x - nav.x[i], a.s.pos.z - nav.z[i]) > 15)) return [nav.x[i], nav.y[i], nav.z[i]];
  }
  throw new Error('no node');
}
function deathmatch(kind: 'tdm' | 'ffa', rules: Partial<MatchRules> = {}) {
  const sim = new Sim(defaultTuning(), undefined, 7);
  sim.startMatch(3, 'normal', { ...RULES_DEFAULTS, timeS: 300, ...rules }, { kind, allies: kind === 'tdm' ? 2 : 0, primary: Gun.Rifle });
  return sim;
}
function strike() {
  const sim = new Sim(defaultTuning(), undefined, 11);
  sim.startMatch(3, 'normal', FAST, { allies: 2 });
  freeze(sim);
  step(sim, 2 * TICK_RATE);
  expect(sim.match!.phase).toBe(Phase.Live);
  return sim;
}

describe('ammo', () => {
  it('team deathmatch: spare ammo never runs out, so the rifle always reloads', () => {
    const sim = deathmatch('tdm');
    freeze(sim);
    sim.you.godMode = true;
    const w = sim.you.w, def = sim.gunDef(Gun.Rifle);
    for (let k = 0; k < 8; k++) { step(sim, 3 * TICK_RATE, BTN_FIRE); step(sim, 3 * TICK_RATE); }
    expect(w.slot).toBe(Slot.Rifle);
    expect(w.reserve[0]).toBe(def.reserve);
    expect(w.mag[0]).toBe(def.mag);
    expect(sim.bottomless).toBe(true);
  });

  it('strike counts every bullet', () => {
    const sim = strike();
    expect(sim.bottomless).toBe(false);
    const w = sim.you.w;
    const before = w.reserve[w.slot] + w.mag[w.slot];
    step(sim, 30, BTN_FIRE);
    expect(w.reserve[w.slot] + w.mag[w.slot]).toBeLessThan(before);
  });

  it('a gun with nothing left switches to the other one, with an out-of-ammo event', () => {
    const sim = strike();
    const you = sim.you, w = you.w;
    w.owned = 3; w.gun[0] = Gun.Smg; w.slot = Slot.Rifle; w.mag[0] = 0; w.reserve[0] = 0; w.mag[1] = 12; w.reserve[1] = 36;
    const from = sim.events.written;
    step(sim, 2);
    expect(w.slot).toBe(Slot.Pistol);
    expect(events(sim, from, Ev.OutOfAmmo).length).toBe(1);
    // both empty: stays put, no endless switching
    w.mag[1] = 0; w.reserve[1] = 0;
    step(sim, TICK_RATE);
    const n = events(sim, from, Ev.OutOfAmmo).length;
    step(sim, TICK_RATE);
    expect(events(sim, from, Ev.OutOfAmmo).length).toBe(n);
  });

  it('bots run out the same way and draw their sidearm', () => {
    const sim = strike();
    const bot = sim.actors.find((a) => a.squad !== 0)!;
    bot.w.owned = 3; bot.w.gun[0] = Gun.Rifle; bot.w.slot = Slot.Rifle; bot.w.mag[0] = 0; bot.w.reserve[0] = 0;
    step(sim, 2);
    expect(bot.w.slot).toBe(Slot.Pistol);
  });
});

describe('deathmatch rules', () => {
  it('a kill heals the killer back to full', () => {
    const sim = deathmatch('tdm');
    freeze(sim);
    const foe = sim.actors.find((a) => a.squad !== 0)!;
    sim.you.hp = 23;
    kill(sim, foe, sim.you);
    expect(sim.you.hp).toBe(100);
  });

  it('free-for-all: ties on kills go to fewer deaths, a full tie is a draw', () => {
    const sim = deathmatch('ffa');
    for (const a of sim.actors) { a.kills = 0; a.deaths = 5; }
    sim.you.kills = 8; sim.actors[2].kills = 8;
    sim.you.deaths = 5; sim.actors[2].deaths = 3;
    expect(sim.ffaLeader()).toBe(2);
    sim.actors[2].deaths = 5;
    expect(sim.ffaLeader()).toBe(-1);
    sim.you.kills = 9;
    expect(sim.ffaLeader()).toBe(0);
  });

  it('nothing moves or scores once the match is over', () => {
    const sim = deathmatch('ffa', { timeS: 2 });
    step(sim, 3 * TICK_RATE, 0, 0);
    expect(sim.match!.phase).toBe(Phase.Over);
    const kd = sim.actors.map((a) => [a.kills, a.deaths, a.alive, a.s.pos.x, a.s.pos.z].join());
    const written = sim.events.written;
    step(sim, 20 * TICK_RATE, BTN_FIRE, 0);
    expect(sim.actors.map((a) => [a.kills, a.deaths, a.alive, a.s.pos.x, a.s.pos.z].join())).toEqual(kd);
    expect(events(sim, written, Ev.Shot).length).toBe(0);
  });

  it('team deathmatch respawns away from enemies and out of their sight', () => {
    const sim = deathmatch('tdm');
    freeze(sim);
    const foes = sim.actors.filter((a) => a.squad !== 0);
    // enemies stand right on your spawn
    const sp = sim.map.attackerSpawn;
    for (const f of foes) put(f, sp.x + (f.index % 3), sp.y, sp.z);
    kill(sim, sim.you, foes[0]);
    step(sim, 4 * TICK_RATE, 0, 0);
    expect(sim.you.alive).toBe(true);
    const p = sim.you.s.pos;
    for (const f of foes) expect(Math.hypot(f.s.pos.x - p.x, f.s.pos.z - p.z)).toBeGreaterThan(8);
  });
});

describe('strike: guns on the floor', () => {
  it('a dead player drops their main gun with its ammo; walking over it with no main gun takes it', () => {
    const sim = strike();
    const foe = sim.actors.find((a) => a.squad !== 0)!;
    const [x, y, z] = openSpot(sim);
    put(foe, x, y, z);
    foe.w.owned = 3; foe.w.gun[0] = Gun.Rifle; foe.w.mag[0] = 17; foe.w.reserve[0] = 40;
    kill(sim, foe, sim.actors[1]);
    expect(sim.drops.count()).toBe(1);
    const you = sim.you;
    you.w.owned = 2; you.w.slot = Slot.Pistol;
    put(you, x + 0.5, y, z);
    const from = sim.events.written;
    step(sim, 2, 0, 0);
    expect(you.w.has(Slot.Rifle)).toBe(true);
    expect(you.w.gun[0]).toBe(Gun.Rifle);
    expect(you.w.mag[0]).toBe(17);
    expect(you.w.reserve[0]).toBe(40);
    expect(you.w.slot).toBe(Slot.Rifle);
    expect(sim.drops.count()).toBe(0);
    expect(events(sim, from, Ev.Pickup).length).toBe(1);
  });

  it('the same gun on the floor tops up your spare ammo', () => {
    const sim = strike();
    const [x, y, z] = openSpot(sim);
    sim.drops.add(Gun.Rifle, 10, 20, x, y, z, 0, sim.tick);
    const you = sim.you;
    you.w.owned = 3; you.w.gun[0] = Gun.Rifle; you.w.mag[0] = 25; you.w.reserve[0] = 5;
    put(you, x, y, z + 0.4);
    const from = sim.events.written;
    step(sim, 2, 0, 0);
    expect(you.w.reserve[0]).toBe(35);
    const e = events(sim, from, Ev.Pickup);
    expect(e.length).toBe(1);
    expect(sim.events.flags[e[0]] & PICK_AMMO).toBeTruthy();
    expect(sim.drops.count()).toBe(0);
  });

  it('a different gun is swapped for yours with a tap of act', () => {
    const sim = strike();
    const [x, y, z] = openSpot(sim);
    sim.drops.add(Gun.Sniper, 5, 10, x, y, z, 0, sim.tick);
    const you = sim.you;
    you.w.owned = 3; you.w.gun[0] = Gun.Smg; you.w.mag[0] = 12; you.w.reserve[0] = 30;
    put(you, x, y, z + 0.4);
    step(sim, 2, 0, 0);
    expect(you.w.gun[0]).toBe(Gun.Smg); // walking over it alone doesn't swap
    expect(sim.canAct(you)).toBe(3);
    const from = sim.events.written;
    step(sim, 1, BTN_ACT, 0);
    expect(you.w.gun[0]).toBe(Gun.Sniper);
    expect(you.w.mag[0]).toBe(5);
    const d = sim.drops.near(x, y, z);
    expect(sim.drops.gun[d]).toBe(Gun.Smg);
    expect(sim.drops.mag[d]).toBe(12);
    const e = events(sim, from, Ev.Pickup);
    expect(sim.events.flags[e[0]] & PICK_SWAP).toBeTruthy();
    // holding act doesn't swap back every tick
    step(sim, 10, BTN_ACT, 0);
    expect(you.w.gun[0]).toBe(Gun.Sniper);
  });

  it('the floor is cleared at the next buy phase', () => {
    const sim = strike();
    sim.drops.add(Gun.Rifle, 10, 20, 0, 0, 0, 0, sim.tick);
    for (const a of sim.actors) if (a.team === Team.Defend) kill(sim, a, sim.you);
    for (let i = 0; i < 5 * TICK_RATE && sim.match!.phase !== Phase.Buy; i++) step(sim, 1, 0, 0);
    expect(sim.match!.phase).toBe(Phase.Buy);
    expect(sim.drops.count()).toBe(0);
  });
});

describe('falling out of the map', () => {
  it('in Strike it is a death, not a free trip back to spawn', () => {
    const sim = strike();
    const you = sim.you;
    const [x, y, z] = openSpot(sim);
    put(you, x, y, z);
    step(sim, 2, 0, 0);
    you.s.pos.y = -30; you.s.prevPos.y = -30;
    const deaths = you.deaths;
    step(sim, 1, 0, 0);
    expect(you.alive).toBe(false);
    expect(you.deaths).toBe(deaths + 1);
    expect(Math.hypot(you.s.pos.x - x, you.s.pos.z - z)).toBeLessThan(1);
    step(sim, 5 * TICK_RATE, 0, 0);
    expect(you.alive).toBe(false);
  });
});
