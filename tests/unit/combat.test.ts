import { describe, expect, it } from 'vitest';
import { Sim, BTN_FIRE, BTN_RELOAD, BTN_SWAP, EVF_HEAD, EVF_KILL, Ev, TICK_RATE, type Actor } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { SCOPE_SETTLE_TICKS, Slot, adsWeight, spreadFor, type WeaponDef } from '../../src/sim/weapons';
import { Zone } from '../../src/sim/body';
import { RULES_DEFAULTS } from '../../src/sim/match';

function setup(bots = 1, seed = 1) {
  const t = defaultTuning();
  t.bots.count = bots;
  const sim = new Sim(t, undefined, seed);
  return { sim, t };
}

/** Freezes a bot in place (no brain) at x, z, facing away. */
function parkBot(_sim: Sim, b: Actor, x: number, z: number) {
  b.brain = null;
  b.s.pos.set(x, 0, z); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0);
  b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0;
}

/** Steps the sim with the player aiming at a point. Returns shot events seen. */
function shoot(sim: Sim, tx: number, ty: number, tz: number, ticks: number, buttons = BTN_FIRE) {
  const shots: { zone: number; dmg: number; flags: number; target: number }[] = [];
  const ev = sim.events;
  for (let i = 0; i < ticks; i++) {
    const p = sim.player.pos;
    const dx = tx - p.x, dy = ty - (p.y + 1.6), dz = tz - p.z;
    const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
    const before = ev.written;
    sim.step(sim.commands.write(sim.tick + 1, 0, 0, yaw, pitch, buttons));
    for (let k = before; k < ev.written; k++) {
      const e = k % ev.cap;
      if (ev.type[e] === Ev.Shot && ev.actor[e] === 0) shots.push({ zone: ev.zone[e], dmg: ev.dmg[e], flags: ev.flags[e], target: ev.target[e] });
    }
  }
  return shots;
}

/** Stands the player at the south end of Mid Street (a clear 20 m line north) and lets them land. */
function settle(sim: Sim) {
  sim.player.pos.set(0, 0.05, 30); sim.player.prevPos.copy(sim.player.pos); sim.player.vel.set(0, 0, 0);
  shoot(sim, 0, 1.6, 0, 30, 0);
}

describe('weapons', () => {
  it('"Can\'t die in practice" holds on the practice range and nowhere else', () => {
    const { sim, t } = setup(1); t.game.godMode = true; settle(sim);
    const b = sim.actors[1]; parkBot(sim, b, 0, 10);
    const hurt = () => { sim.you.hp = 100; sim.refillGuns(b); for (let i = 0; i < 100; i++) { parkBot(sim, b, 0, 10); b.cmd.yaw = Math.PI; b.cmd.pitch = 0; b.cmd.buttons = i > 70 ? BTN_FIRE : 0; sim.step(sim.commands.write(sim.tick + 1, 0, 0, 0, 0, 0)); } return sim.events.type.some((x, e) => x === Ev.Shot && sim.events.target[e] === 0); };
    expect(hurt()).toBe(true); expect(sim.you.hp).toBe(100);
    t.game.godMode = false; hurt(); expect(sim.you.hp).toBeLessThan(100);
  });
  it('first rifle shot from rest goes where you aim: head 160, body 40, legs 34', () => {
    const { sim } = setup(1);
    const b = sim.actors[1];
    settle(sim);
    for (const [y, zone, dmg] of [[1.6, Zone.Head, 160], [1.15, Zone.Body, 40], [0.5, Zone.Legs, 34]] as const) {
      parkBot(sim, b, 0, 10); b.hp = 1000; b.alive = true;
      sim.player.pos.set(0, 0, 30); sim.player.prevPos.copy(sim.player.pos); sim.player.vel.set(0, 0, 0);
      settle(sim);
      const s = shoot(sim, 0, y, 10, 1);
      expect(s.length).toBe(1);
      expect(s[0].target).toBe(1);
      expect(s[0].zone).toBe(zone);
      expect(s[0].dmg).toBe(dmg);
      shoot(sim, 0, y, 10, 40, 0); // let recoil and bloom recover
    }
  });

  it('a headshot kills in one; the bot drops and comes back later', () => {
    const { sim, t } = setup(1);
    const b = sim.actors[1];
    settle(sim);
    parkBot(sim, b, 0, 15);
    const s = shoot(sim, 0, 1.6, 15, 1);
    expect(s[0].flags & EVF_KILL).toBeTruthy();
    expect(s[0].flags & EVF_HEAD).toBeTruthy();
    expect(b.alive).toBe(false);
    expect(sim.you.kills).toBe(1);
    shoot(sim, 0, 1.6, 15, Math.round(t.bots.respawnS * TICK_RATE) + 2, 0);
    expect(b.alive).toBe(true);
    expect(b.hp).toBe(100);
  });

  it('spread: zero-ish from rest, grows with speed and in the air, shrinks when aiming', () => {
    const { t } = setup(0);
    const r = t.weapons.rifle, m = t.movement;
    const rest = spreadFor(r, 0, 0, true, false, m.accurateBelow, m.runSpeed);
    const walk = spreadFor(r, 0, m.walkSpeed, true, false, m.accurateBelow, m.runSpeed);
    const run = spreadFor(r, 0, m.runSpeed, true, false, m.accurateBelow, m.runSpeed);
    const air = spreadFor(r, 0, 0, false, false, m.accurateBelow, m.runSpeed);
    expect(rest).toBeLessThan(0.2);
    expect(spreadFor(r, 0, m.accurateBelow, true, false, m.accurateBelow, m.runSpeed)).toBe(rest);
    expect(walk).toBeGreaterThan(rest);
    expect(run).toBeGreaterThan(walk);
    expect(air).toBeGreaterThan(run);
    expect(spreadFor(r, 0, m.runSpeed, true, true, m.accurateBelow, m.runSpeed)).toBeLessThan(run);
  });

  it('a scope settles: a snap shot is far tighter than the hip but not yet pinpoint; iron sights are instant', () => {
    const { t } = setup(0);
    const sn = t.weapons.sniper as WeaponDef, r = t.weapons.rifle as WeaponDef, m = t.movement;
    const at = (w: number) => spreadFor(sn, 0, 0, true, w, m.accurateBelow, m.runSpeed);
    const hip = at(0), half = at(adsWeight(sn, true, SCOPE_SETTLE_TICKS >> 1)), full = at(adsWeight(sn, true, SCOPE_SETTLE_TICKS));
    expect(half).toBeLessThan(hip * 0.25);
    expect(half).toBeGreaterThan(full * 2);
    expect(full).toBeCloseTo(spreadFor(sn, 0, 0, true, true, m.accurateBelow, m.runSpeed), 9);
    expect(adsWeight(r, true, 1)).toBe(1);
    expect(adsWeight(sn, false, 99)).toBe(0);
  });

  it('recoil climbs in a fixed pattern, repeats exactly, and recovers when you stop', () => {
    const trace = (seed: number) => {
      const { sim } = setup(0, seed);
      settle(sim);
      const out: number[] = [];
      for (let i = 0; i < 60; i++) { shoot(sim, 0, 1.6, -100, 1); out.push(sim.you.w.recoilP, sim.you.w.recoilY); }
      return { out, sim };
    };
    const a = trace(1), b = trace(99);
    expect(a.out).toEqual(b.out); // the pattern doesn't depend on the random seed
    const w = a.sim.you.w;
    expect(w.recoilP).toBeGreaterThan(3); // a 10-shot spray climbs several degrees
    shoot(a.sim, 0, 1.6, -100, 90, 0);
    expect(Math.abs(w.recoilP)).toBeLessThan(0.1);
  });

  it('rifle fires 10 per second, mag 25 then auto-reloads; pistol is one shot per press', () => {
    const { sim, t } = setup(0);
    settle(sim);
    const s1 = shoot(sim, 0, 1.6, -100, 60);
    expect(s1.length).toBeGreaterThanOrEqual(10);
    expect(s1.length).toBeLessThanOrEqual(11);
    shoot(sim, 0, 1.6, -100, 120);
    expect(sim.you.w.reloading || sim.you.w.mag[0] === t.weapons.rifle.mag).toBe(true);
    shoot(sim, 0, 1.6, -100, 200, 0);
    expect(sim.you.w.mag[0]).toBe(t.weapons.rifle.mag);
    // the practice range never runs out of spare ammo: only the magazine reloads
    expect(sim.you.w.reserve[0]).toBe(t.weapons.rifle.reserve);

    shoot(sim, 0, 1.6, -100, 1, BTN_SWAP);
    shoot(sim, 0, 1.6, -100, 60, 0);
    expect(sim.you.w.slot).toBe(Slot.Pistol);
    const held = shoot(sim, 0, 1.6, -100, 60); // holding the trigger: one shot
    expect(held.length).toBe(1);
    shoot(sim, 0, 1.6, -100, 10, 0); // let go
    let taps = 0;
    for (let i = 0; i < 10; i++) { taps += shoot(sim, 0, 1.6, -100, 1).length; shoot(sim, 0, 1.6, -100, 9, 0); }
    expect(taps).toBe(10);
    shoot(sim, 0, 1.6, -100, 1, BTN_RELOAD);
    expect(sim.you.w.reloading).toBe(true);
  });
});

describe('bots', () => {
  function match(seed: number, ticks: number, bots = 5, difficulty: 'easy' | 'normal' | 'hard' = 'hard') {
    const t = defaultTuning();
    t.bots.count = bots; t.bots.difficulty = difficulty;
    const sim = new Sim(t, undefined, seed);
    for (let i = 0; i < ticks; i++) {
      // a scripted player: walks up mid, sweeps the view and sprays now and then
      const ph = i / 60;
      const yaw = Math.sin(ph * 0.7) * 0.8;
      const btn = (i % 240) < 50 ? BTN_FIRE : 0;
      sim.step(sim.commands.write(sim.tick + 1, Math.sin(ph) * 0.5, i % 600 < 300 ? 1 : -0.3, yaw, 0, btn));
      for (const a of sim.actors) {
        const p = a.s.pos;
        if (!Number.isFinite(p.x + p.y + p.z + a.s.yaw + a.hp)) throw new Error(`NaN at tick ${i} actor ${a.index}`);
      }
    }
    return sim;
  }

  it('a headless match runs without NaNs, and bots find and fight the player', () => {
    const sim = match(3, 60 * 120);
    const bots = sim.actors.slice(1);
    const botShots = (() => { let n = 0; const ev = sim.events; for (let k = Math.max(0, ev.written - ev.cap); k < ev.written; k++) if (ev.type[k % ev.cap] === Ev.Shot && ev.actor[k % ev.cap] > 0) n++; return n; })();
    expect(sim.you.deaths + bots.reduce((n, b) => n + b.kills, 0)).toBeGreaterThan(0);
    expect(botShots + sim.you.deaths).toBeGreaterThan(0);
  });

  it('replays exactly: same seed and commands give the same match', () => {
    const a = match(11, 60 * 40), b = match(11, 60 * 40), c = match(12, 60 * 40);
    expect(a.hash()).toBe(b.hash());
    expect(a.hash()).not.toBe(c.hash());
  });

  it('bots on their posts hold angles toward the attackers', () => {
    const sim = match(5, 60 * 8, 5, 'easy');
    for (const b of sim.actors.slice(1)) {
      expect(b.alive).toBe(true);
      expect(b.s.pos.z).toBeLessThan(-25); // still on the defender side after 8 s
    }
  });
});

import { falloff, RIFLE_DEFAULTS, PISTOL_DEFAULTS } from '../../src/sim/weapons';
import { rangeMul } from '../../src/sim/bots';
describe('range', () => {
  it('guns lose damage with distance, down to a floor', () => {
    expect(falloff(RIFLE_DEFAULTS, 10)).toBe(1);
    expect(falloff(RIFLE_DEFAULTS, 100)).toBeCloseTo(RIFLE_DEFAULTS.falloffMin);
    const mid = falloff(PISTOL_DEFAULTS, 22);
    expect(mid).toBeLessThan(1); expect(mid).toBeGreaterThan(PISTOL_DEFAULTS.falloffMin);
  });
  it('bots aim worse the further away you are', () => {
    expect(rangeMul(8)).toBe(1);
    expect(rangeMul(40)).toBeGreaterThan(2.5);
  });
});

describe('recoil delivery', () => {
  it('lands each kick over a few ticks instead of in one jump', async () => {
    const m = await import('../../src/sim/weapons');
    const w = new m.WeaponState();
    const defs = [m.RIFLE_DEFAULTS, m.RIFLE_DEFAULTS];
    w.refill(defs as any, 1);
    const dt = 1 / 60;
    expect(w.tick(m.RIFLE_DEFAULTS, dt, true)).toBe(1);
    w.kick(m.RIFLE_DEFAULTS, false);
    expect(w.recoilP).toBe(0); // nothing lands on the shot's own tick
    w.tick(m.RIFLE_DEFAULTS, dt, true);
    const first = w.recoilP;
    expect(first).toBeGreaterThan(0);
    for (let i = 0; i < 4; i++) w.tick(m.RIFLE_DEFAULTS, dt, true);
    expect(w.recoilP).toBeGreaterThan(first * 1.5); // still arriving after the first tick
  });
});

import { WeaponState } from '../../src/sim/weapons';
describe('trigger taps', () => {
  it('a quick tap out of a sprint still fires once the sprint-to-fire delay is over', () => {
    const w = new WeaponState();
    w.mag[w.slot] = 10; w.cooldown = 0; w.equipT = 0;
    w.sprintBlock = 0.12;
    const dt = 1 / 60;
    // a 3-frame tap, released long before the delay ends
    let shots = 0;
    for (let i = 0; i < 30; i++) if (w.tick(RIFLE_DEFAULTS, dt, i < 3) === 1) shots++;
    expect(shots).toBe(1);
  });
  it('a tap that comes too late to count (over a quarter second blocked) is dropped', () => {
    const w = new WeaponState();
    w.mag[w.slot] = 10; w.equipT = 0;
    w.sprintBlock = 0.6;
    let shots = 0;
    for (let i = 0; i < 60; i++) if (w.tick(RIFLE_DEFAULTS, 1 / 60, i < 2) === 1) shots++;
    expect(shots).toBe(0);
  });
});

describe('a gun loaded shell by shell, in a match', () => {
  it('counts each shell, and the trigger stops it', () => {
    const { sim } = setup(0); settle(sim);
    const w = sim.you.w; w.gun[0] = 3; w.slot = Slot.Rifle; sim.refillGuns(sim.you); w.equipT = 0; w.mag[0] = 1;
    shoot(sim, 0, 1.6, -100, 1, BTN_RELOAD);
    expect([w.reloading, w.shellsOf]).toEqual([true, 5]);
    shoot(sim, 0, 1.6, -100, Math.round(1.2 * TICK_RATE), 0);
    expect(w.mag[0]).toBe(3);
    expect(shoot(sim, 0, 1.6, -100, 15).length).toBe(sim.gunDef(3).pellets);
    expect([w.mag[0], w.reloading]).toEqual([2, false]);
  });
  it('bots fight with it, and its count never leaves the magazine', () => {
    const sim = new Sim(defaultTuning(), undefined, 1); let shots = 0;
    sim.startMatch(4, 'hard', { ...RULES_DEFAULTS, killTarget: 400, timeS: 200, respawnS: 2 }, { kind: 'tdm' });
    for (let i = 0; i < 90 * TICK_RATE; i++) {
      for (const a of sim.actors) if (a.brain && a.w.gun[0] !== 3) { a.w.owned |= 1; a.w.gun[0] = 3; a.w.slot = Slot.Rifle; sim.refillGuns(a); }
      const from = sim.events.written;
      sim.step(sim.commands.write(sim.tick + 1, 0, 0, 0, 0, 0)); sim.you.hp = 100;
      for (let e = from; e < sim.events.written; e++) { const x = e % sim.events.cap; if (sim.events.type[x] === Ev.Shot && sim.events.slot[x] === 3) shots++; }
      for (const a of sim.actors) { expect(a.w.mag[0]).toBeGreaterThanOrEqual(0); expect(a.w.mag[0]).toBeLessThanOrEqual(sim.gunDef(a.w.gun[0]).mag); }
    }
    expect(shots).toBeGreaterThan(20);
  });
});
