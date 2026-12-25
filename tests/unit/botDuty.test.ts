import { describe, expect, it } from 'vitest';
import { BTN_FIRE, Ev, SQUAD_PLAN, Sim, TICK_RATE } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { MAPS } from '../../src/sim/allMaps';
import { setupMode, type ModeId } from '../../src/sim/modes';
import { SKILLS, type Difficulty } from '../../src/sim/bots';
import { ChargeState, Phase } from '../../src/sim/match';

/* What the bots owe the objective, each written after a fault found in the 25 Dec review. */

function start(id: ModeId, size: number, difficulty: Difficulty, seed: number, map = MAPS[0], buyS = 1): any {
  const sim: any = new Sim(defaultTuning(), undefined, seed, map);
  const s = setupMode(id, { size, length: 'full', primary: 0, buyS, roundS: 100 });
  sim.startMatch(s.bots, difficulty, s.rules, { kind: s.kind, allies: s.allies, primary: s.primary });
  return sim;
}
const idle = (sim: any, btn = 0) => sim.step(sim.commands.write(sim.tick + 1, 0, 0, sim.you.s.yaw, 0, btn, 0));
const toLive = (sim: any) => { while (sim.match.phase === Phase.Buy) idle(sim); };
const put = (sim: any, a: any, node: number) => { a.s.pos.set(sim.nav.x[node], sim.nav.y[node] + 0.05, sim.nav.z[node]); a.s.prevPos.copy(a.s.pos); a.s.vel.set(0, 0, 0); };
/** The charge goes down on a site, by hand. */
function plant(sim: any, site: number, fuse = 40): number {
  const ch = sim.match.charge, ns = sim.nodesOnSite(site), n = ns[ns.length >> 1];
  Object.assign(ch, { state: ChargeState.Planted, site, carrier: -1, x: sim.nav.x[n], y: sim.nav.y[n], z: sim.nav.z[n], detonateAt: sim.tick + fuse * TICK_RATE });
  sim.match.phaseEnd = ch.detonateAt; sim.spots = null;
  return n;
}
const far = (sim: any, a: any) => Math.hypot(a.s.pos.x - sim.match.charge.x, a.s.pos.z - sim.match.charge.z);

describe('after the plant', () => {
  it.each(MAPS.map((m) => [m.id, m] as const))('%s: gunfire elsewhere does not keep the defenders from the charge', (_id, map) => {
    for (const site of [0, 1]) {
      const sim = start('strike', 3, 'easy', 11, map);
      toLive(sim);
      for (const a of sim.actors) if (a.team === 0 && a !== sim.you) { a.alive = false; a.hp = 0; }
      put(sim, sim.you, sim.nav.nearest(sim.map.attackerSpawn.x, 0, sim.map.attackerSpawn.z));
      sim.you.godMode = true;
      plant(sim, site);
      for (let i = 0; i < 40 * TICK_RATE && sim.match.phase === Phase.Live; i++) {
        if (i % 20 === 0) for (const d of sim.actors) if (d.team === 1 && d.alive) d.brain.heard(sim, d, sim.you);
        idle(sim);
      }
      expect(sim.match.charge.state, `site ${site}`).toBe(ChargeState.Defused);
    }
  });

  it.each(['easy', 'normal', 'hard'] as const)('%s guards get out of their own blast once nobody can stop it', (level) => {
    for (const site of [0, 1]) {
      const sim = start('strike', 5, level, 3);
      toLive(sim);
      for (const a of sim.actors) if (a.team === 1) { a.brain = null; a.godMode = true; put(sim, a, sim.nav.nearest(sim.map.defenderSpawn.x0, 0, sim.map.defenderSpawn.z)); }
      put(sim, sim.you, sim.nav.nearest(sim.map.attackerSpawn.x, 0, sim.map.attackerSpawn.z));
      const n = plant(sim, site, 25);
      const guards = sim.actors.filter((a: any) => a.brain);
      for (const a of guards) put(sim, a, sim.nav.neighbour(n, a.index % 2));
      let held = 0;
      while (sim.match.phase === Phase.Live) { idle(sim); if (sim.match.charge.detonateAt - sim.tick === 9 * TICK_RATE) held = guards.filter((a: any) => far(sim, a) < 20).length; }
      expect(sim.match.charge.state).toBe(ChargeState.Detonated);
      expect(held).toBeGreaterThanOrEqual(3); // they did stay to guard it until then
      expect(guards.filter((a: any) => !a.alive).length).toBe(0);
    }
  });

  it('nobody starts a defuse that cannot finish: they stay clear', () => {
    const sim = start('strike', 5, 'normal', 5);
    toLive(sim);
    for (const a of sim.actors) if (a.team === 0 && a !== sim.you) { a.alive = false; a.hp = 0; }
    const n = plant(sim, 0, 6);
    const defs = sim.actors.filter((a: any) => a.team === 1);
    for (const a of defs) put(sim, a, n);
    let tried = false;
    while (sim.match.phase === Phase.Live) { idle(sim); if (sim.match.charge.defuseBy >= 0) tried = true; }
    expect(tried).toBe(false);
    expect(defs.filter((a: any) => !a.alive).length).toBe(0);
  });

  it('a guard who hears a defuse comes and stops it', () => {
    const sim = start('strike', 3, 'hard', 9);
    toLive(sim);
    const [guard, ...rest] = sim.actors.filter((a: any) => a.team === 0 && a.brain);
    for (const a of rest) { a.alive = false; a.hp = 0; }
    put(sim, sim.you, sim.nav.nearest(sim.map.attackerSpawn.x, 0, sim.map.attackerSpawn.z));
    const n = plant(sim, 0);
    put(sim, guard, sim.nav.neighbour(n, 0));
    const [d, ...others] = sim.actors.filter((a: any) => a.team === 1);
    for (const a of others) { a.alive = false; a.hp = 0; }
    for (let i = 0; i < 8 * TICK_RATE; i++) { d.brain.act = false; put(sim, d, sim.nav.nearest(sim.map.defenderSpawn.x0, 0, sim.map.defenderSpawn.z)); idle(sim); }
    // it appears at the charge and defuses, whatever happens
    const think = d.brain.think.bind(d.brain);
    d.brain.think = (s: any, a: any) => { think(s, a); a.cmd.buttons = 256; a.cmd.moveX = a.cmd.moveY = 0; };
    put(sim, d, n);
    for (let i = 0; i < 7 * TICK_RATE && d.alive; i++) idle(sim);
    expect(guard.alive).toBe(true);
    expect(d.alive).toBe(false);
  });
});

describe('your squad in Strike', () => {
  it('goes to the site you carry the charge to, and says so', () => {
    for (const site of [0, 1]) {
      const sim = start('strike', 5, 'easy', 21 + site);
      toLive(sim);
      for (const a of sim.actors) if (a.team === 1) { a.brain = null; a.guardUntil = 1e9; }
      const goal = sim.nodesOnSite(site)[0], path = new Int16Array(64);
      const len = sim.nav.path(sim.nav.nearest(sim.you.s.pos.x, 0, sim.you.s.pos.z), goal, path);
      let k = 0, said = -1;
      for (let i = 0; i < 45 * TICK_RATE; i++) {
        const p = sim.you.s.pos;
        let mx = 0, mz = 0;
        if (k < len) { const dx = sim.nav.x[path[k]] - p.x, dz = sim.nav.z[path[k]] - p.z, d = Math.hypot(dx, dz); if (d < 0.7) k++; else { mx = dx / d; mz = dz / d; } }
        const e0 = sim.events.written;
        sim.step(sim.commands.write(sim.tick + 1, mx, -mz, 0, 0, 0, 0));
        for (let e = e0; e < sim.events.written; e++) { const j = e % sim.events.cap; if (sim.events.type[j] === Ev.Charge && sim.events.zone[j] === SQUAD_PLAN) said = sim.events.target[j]; }
      }
      expect(said).toBe(site);
      const there = sim.actors.filter((a: any) => a.brain && a.team === 0 && sim.nearSite(a.s.pos.x, a.s.pos.z) === site).length;
      expect(there).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('fair play', () => {
  it.each(MAPS.map((m) => [m.id, m] as const))('%s: in a duel everyone can reach everyone', (_id, map) => {
    const sites = new Set<number>();
    for (let seed = 1; seed < 20 && sites.size < 2; seed++) {
      const sim = start('duel', 2, 'normal', seed, map), out = new Int16Array(64);
      sites.add(sim.match.arenaSite);
      expect(sim.arenaNodes.length).toBeGreaterThan(8);
      for (const b of sim.arenaNodes) expect(sim.nav.path(sim.arenaNodes[0], b, out)).toBeGreaterThan(0);
    }
    expect(sites.size).toBe(2);
  });

  it('a roaming bot is not told where a quiet enemy hides', () => {
    const go = (x: number, z: number) => {
      const sim = start('ffa', 8, 'hard', 4), a = sim.actors[1];
      for (const o of sim.actors) { o.lastShotTick = -9999; if (o !== a) o.s.pos.set(x, 0, z); }
      return Array.from({ length: 12 }, () => sim.roamNode(a));
    };
    expect(go(-30, -40)).toEqual(go(30, 20));
  });

  it('guns that fire once per pull are tapped, not held, and no faster than the skill allows', () => {
    for (const level of ['easy', 'hard'] as const) {
      const sim = start('duel', 1, level, 2);
      toLive(sim);
      const b = sim.actors[1]; b.w.owned = 2; b.w.slot = 1; b.w.gun[1] = 1; b.w.mag[1] = 12; b.w.reserve[1] = 36;
      sim.you.godMode = true;
      const shots: number[] = [];
      for (let i = 0; i < 40 * TICK_RATE && sim.match.phase === Phase.Live; i++) {
        // right in front of it, wherever it goes
        sim.you.s.pos.set(b.s.pos.x - Math.sin(b.s.yaw) * 6, b.s.pos.y, b.s.pos.z - Math.cos(b.s.yaw) * 6); sim.you.s.vel.set(0, 0, 0);
        const was = b.lastShotTick; idle(sim); if (b.lastShotTick !== was) shots.push(b.lastShotTick);
      }
      const gaps = shots.slice(1).map((t, i) => t - shots[i]);
      expect(shots.length).toBeGreaterThan(12);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(SKILLS[level].tapTicks);
      // more than one shot to a burst
      expect(gaps.filter((g) => g < SKILLS[level].tapTicks + 6).length).toBeGreaterThan(3);
    }
  });

  it('Easy, Normal and Hard are three steps in every number that makes a bot dangerous', () => {
    const { easy: e, normal: n, hard: h } = SKILLS;
    for (const k of ['reactionMs', 'aimErrDeg', 'errTau', 'pauseMs', 'wobbleDeg', 'flinchDeg', 'trackLag', 'reacquire', 'tapTicks', 'defuseHearS'] as const) { expect(e[k], k).toBeGreaterThan(n[k]); expect(n[k], k).toBeGreaterThan(h[k]); }
    for (const k of ['turnDegS', 'headChance', 'recoilComp', 'spotRange', 'hearing', 'footsteps', 'rotateChance', 'coverChance', 'smokeChance'] as const) { expect(e[k], k).toBeLessThan(n[k]); expect(n[k], k).toBeLessThan(h[k]); }
    expect(BTN_FIRE).toBe(8);
  });
});
