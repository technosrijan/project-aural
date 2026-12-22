import { describe, expect, it } from 'vitest';
import { BTN_FIRE, EVF_HEAD, Ev, Sim, TICK_RATE } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { MAPS } from '../../src/sim/allMaps';
import { BotBrain, SKILLS } from '../../src/sim/bots';
import { setupMode } from '../../src/sim/modes';

/** A sim on an endless flat floor high over the map, with one still target and pinpoint guns. */
function open(seed = 1, damage?: number) {
  const t = defaultTuning();
  t.bots.count = 1;
  for (const g of Object.values(t.weapons) as any[]) {
    if (!g?.damage) continue;
    Object.assign(g, { baseSpread: 0, moveSpread: 0, bloomPerShot: 0, recoilScale: 0 });
    if (damage !== undefined) g.damage = damage;
  }
  const sim = new Sim(t, undefined, seed, MAPS[0]);
  const foe = sim.actors[1];
  foe.brain = null; foe.guardUntil = 0;
  (sim.world as any).raycast = () => Infinity;
  (sim.world as any).resolveCapsule = function () { this.groundContact = true; this.wallContact = false; return false; };
  return { sim, foe };
}

describe('fair fights', () => {
  it('a crosshair on the head of a running target, as drawn, is a headshot', () => {
    const { sim, foe } = open(5, 0);
    const Y = 60, dist = 15;
    sim.player.pos.set(0, Y, 0); foe.s.pos.set(-3, Y, -dist);
    let dir = 1, shots = 0, heads = 0;
    for (let f = 0; f < 600; f++) {
      const alpha = (f * 0.37) % 1;
      const seen = foe.s.prevPos.x + (foe.s.pos.x - foe.s.prevPos.x) * alpha;
      const me = sim.player.prevPos.x + (sim.player.pos.x - sim.player.prevPos.x) * alpha;
      if (foe.s.pos.x > 4) dir = -1; else if (foe.s.pos.x < -4) dir = 1;
      foe.cmd.yaw = 0; foe.cmd.moveX = dir; foe.cmd.moveY = 0;
      const fire = f % 20 === 10;
      sim.you.w.mag[0] = 25;
      sim.you.seenAt = sim.you.selfAt = sim.tick - 1 + alpha;
      const e0 = sim.events.written;
      sim.step(sim.commands.write(sim.tick + 1, 0, 0, Math.atan2(-(seen - me), dist), 0, fire ? BTN_FIRE : 0));
      sim.player.pos.y = foe.s.pos.y = Y;
      if (fire && f > 60) shots++;
      for (let k = e0; k < sim.events.written; k++) {
        const e = k % sim.events.type.length;
        if (f > 60 && sim.events.type[e] === Ev.Shot && sim.events.actor[e] === 0 && sim.events.flags[e] & EVF_HEAD) heads++;
      }
    }
    expect(shots).toBeGreaterThan(20);
    expect(heads).toBe(shots);
  });

  it('two players who shoot each other on the same tick trade; being first in the list wins nothing', () => {
    const { sim, foe } = open(3);
    sim.player.pos.set(0, 60, 0); foe.s.pos.set(0, 60, -12);
    for (let k = 0; k < 90 && sim.you.alive && foe.alive; k++) {
      const p = Math.atan2(-0.4, 12);
      Object.assign(foe.cmd, { yaw: Math.PI, pitch: p, buttons: BTN_FIRE });
      sim.step(sim.commands.write(sim.tick + 1, 0, 0, 0, p, BTN_FIRE));
      sim.player.pos.y = foe.s.pos.y = 60;
    }
    expect(sim.you.alive).toBe(false);
    expect(foe.alive).toBe(false);
  });
});

describe('bots play the objective', () => {
  it('Strike rounds get decided: bots plant and defuse, and few rounds run out the clock', () => {
    let time = 0, planted = 0, rounds = 0;
    for (const seed of [2, 5]) {
      const t = defaultTuning();
      const sim = new Sim(t, undefined, seed, MAPS[0]);
      const st = setupMode('strike', { size: 5, length: 'quick', primary: 0, buyS: 4, roundS: 100 });
      sim.you.brain = new BotBrain(SKILLS.normal, 0); // a bot plays you too
      sim.startMatch(st.bots, 'normal', st.rules, { kind: st.kind, allies: st.allies, primary: st.primary });
      const m = sim.match!;
      let round = m.round, plantedNow = false, ended = false, left = 0;
      for (let i = 0; i < 6 * 125 * TICK_RATE && m.winner < 0; i++) {
        sim.step(sim.you.cmd);
        if (m.charge.state >= 2 && m.phase === 1) plantedNow = true;
        if (m.phase === 1) left = m.phaseEnd - sim.tick;
        if (m.phase >= 2 && !ended) { ended = true; rounds++; if (plantedNow) planted++; else if (left <= 1) time++; }
        if (m.round !== round) { round = m.round; plantedNow = false; ended = false; }
      }
    }
    expect(rounds).toBeGreaterThan(6);
    expect(planted).toBeGreaterThan(0);
    expect(time).toBeLessThanOrEqual(Math.ceil(rounds * 0.2));
  });
});
