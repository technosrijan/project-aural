import { describe, expect, it } from 'vitest';
import { Sim, BTN_ADS, BTN_JUMP, BTN_SPRINT, TICK_DT } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';

function makeSim() {
  const t = defaultTuning();
  t.bots.count = 0; // movement only
  const sim = new Sim(t);
  return { sim, t };
}

/** Places the player and runs `ticks` with a constant command. yaw 0 = facing -z. */
function run(sim: Sim, ticks: number, moveX: number, moveY: number, yaw: number, buttons = 0) {
  for (let i = 0; i < ticks; i++) {
    const c = sim.commands.write(sim.tick + 1, moveX, moveY, yaw, 0, buttons);
    sim.step(c);
    expect(Number.isFinite(sim.player.pos.x + sim.player.pos.y + sim.player.pos.z)).toBe(true);
  }
}

/** Runs forward and returns the highest feet height reached. */
function climb(sim: Sim, ticks: number, yaw = 0) {
  let maxY = -1;
  for (let i = 0; i < ticks; i++) { run(sim, 1, 0, 1, yaw); maxY = Math.max(maxY, sim.player.pos.y); }
  return maxY;
}

function place(sim: Sim, x: number, y: number, z: number) {
  sim.player.pos.set(x, y, z);
  sim.player.prevPos.copy(sim.player.pos);
  sim.player.vel.set(0, 0, 0);
  sim.player.grounded = false;
}

describe('capsule movement', () => {
  it('lands on the floor at spawn and stands still', () => {
    const { sim } = makeSim();
    run(sim, 60, 0, 0, 0);
    expect(sim.player.grounded).toBe(true);
    const y = sim.player.pos.y;
    run(sim, 60, 0, 0, 0);
    expect(sim.player.pos.y).toBe(y);
    expect(sim.player.grounded).toBe(true);
  });

  it('reaches run speed quickly and stops quickly', () => {
    const { sim, t } = makeSim();
    run(sim, 30, 0, 0, 0);
    let ticksToSpeed = 0;
    for (; ticksToSpeed < 60; ticksToSpeed++) {
      run(sim, 1, 0, 1, 0);
      if (Math.hypot(sim.player.vel.x, sim.player.vel.z) > t.movement.runSpeed * 0.95) break;
    }
    expect(ticksToSpeed).toBeLessThan(16);
    let ticksToStop = 0;
    for (; ticksToStop < 60; ticksToStop++) {
      run(sim, 1, 0, 0, 0);
      if (Math.hypot(sim.player.vel.x, sim.player.vel.z) < 0.1) break;
    }
    expect(ticksToStop).toBeLessThan(15);
  });

  it('slides along a wall without stopping or jittering', () => {
    const { sim } = makeSim();
    // in Mid Street, push diagonally into its west wall (face at x = -4)
    place(sim, -3, 0.05, 26);
    run(sim, 10, 0, 0, 0);
    const yaw = Math.PI / 4; // facing north-west
    const xs: number[] = [];
    for (let i = 0; i < 60; i++) { run(sim, 1, 0, 1, yaw); xs.push(sim.player.pos.x); }
    // never inside the wall
    for (const x of xs) expect(x).toBeGreaterThan(-4 + 0.35 - 0.01);
    // steady x once pressed against it (no oscillation)
    const tail = xs.slice(-20);
    expect(Math.max(...tail) - Math.min(...tail)).toBeLessThan(0.002);
    // still moving north along the wall
    expect(sim.player.pos.z).toBeLessThan(24);
  });

  it('climbs 0.2 m and 0.3 m steps but not a 0.45 m ledge', () => {
    const { sim } = makeSim();
    // 0.3 m stairs at x = 29, starting z = 72 rising north
    place(sim, 24, 0.05, 74);
    run(sim, 20, 0, 0, 0);
    expect(climb(sim, 90)).toBeGreaterThan(1.15);
    place(sim, 29, 0.05, 74);
    run(sim, 20, 0, 0, 0);
    expect(climb(sim, 90)).toBeGreaterThan(1.75);
    // 0.45 ledge at x = 34, z 68..72
    place(sim, 34, 0.05, 74);
    run(sim, 20, 0, 0, 0);
    expect(climb(sim, 90)).toBeLessThan(0.05);
    expect(sim.player.pos.z).toBeGreaterThan(72);
  });

  it('walks up 20 and 40 degree ramps, not a 55 degree one, and does not drift when standing on a slope', () => {
    const { sim } = makeSim();
    place(sim, -34, 0.05, 74); run(sim, 20, 0, 0, 0);
    expect(climb(sim, 90)).toBeGreaterThan(2.0);   // top is 2.18
    place(sim, -29, 0.05, 74); run(sim, 20, 0, 0, 0);
    expect(climb(sim, 90)).toBeGreaterThan(3.2);   // top is 3.36
    place(sim, -24, 0.05, 74); run(sim, 20, 0, 0, 0);
    expect(climb(sim, 120)).toBeLessThan(0.8);
    // stand on the 20 degree ramp
    place(sim, -34, 2, 69); run(sim, 60, 0, 0, 0);
    const z0 = sim.player.pos.z, y0 = sim.player.pos.y;
    run(sim, 120, 0, 0, 0);
    expect(Math.abs(sim.player.pos.z - z0)).toBeLessThan(0.001);
    expect(Math.abs(sim.player.pos.y - y0)).toBeLessThan(0.001);
    expect(sim.player.grounded).toBe(true);
  });

  it('jumps about a metre and lands', () => {
    const { sim } = makeSim();
    run(sim, 30, 0, 0, 0);
    let maxY = 0;
    run(sim, 1, 0, 0, 0, BTN_JUMP);
    for (let i = 0; i < 90; i++) { run(sim, 1, 0, 0, 0, BTN_JUMP); maxY = Math.max(maxY, sim.player.pos.y); }
    expect(maxY).toBeGreaterThan(0.85);
    expect(maxY).toBeLessThan(1.2);
    expect(sim.player.grounded).toBe(true);
  });

  it('bumps its head on the 2 m lintel and keeps walking under it', () => {
    const { sim } = makeSim();
    place(sim, 0, 0.05, 54); run(sim, 20, 0, 0, Math.PI); // facing +z (south)
    run(sim, 60, 0, 1, Math.PI);
    expect(sim.player.pos.z).toBeGreaterThan(57);
    expect(sim.player.pos.y).toBeLessThan(0.05);
  });

  it('follows the benchmark-style long run without leaving the map', () => {
    const { sim } = makeSim();
    let yaw = 0;
    for (let i = 0; i < 60 * 30; i++) {
      yaw += TICK_DT * 0.7;
      run(sim, 1, Math.sin(i * 0.01), 1, yaw, i % 90 === 0 ? BTN_JUMP : 0);
      const p = sim.player.pos;
      expect(Math.abs(p.x)).toBeLessThan(40.5);
      expect(p.z).toBeGreaterThan(-72);
      expect(p.z).toBeLessThan(80.5);
      expect(p.y).toBeGreaterThan(-0.05);
    }
  });

  it('speed tiers: light push walks, full push runs, sprint lock sprints', () => {
    const { sim, t } = makeSim();
    const speed = () => Math.hypot(sim.player.vel.x, sim.player.vel.z);
    place(sim, 16, 0.05, 79); // the practice range: a long clear run north
    run(sim, 30, 0, 0, 0);
    run(sim, 40, 0, 0.35, 0);
    expect(speed()).toBeCloseTo(t.movement.walkSpeed, 1);
    run(sim, 40, 0, 1, 0);
    expect(speed()).toBeCloseTo(t.movement.runSpeed, 1);
    run(sim, 40, 0, 1, 0, BTN_SPRINT);
    expect(speed()).toBeCloseTo(t.movement.sprintSpeed, 1);
    expect(sim.player.sprinting).toBe(true);
    // sideways or aiming: no sprint
    run(sim, 40, 1, 0, 0, BTN_SPRINT);
    expect(sim.player.sprinting).toBe(false);
    expect(speed()).toBeCloseTo(t.movement.runSpeed, 1);
    run(sim, 40, 0, 1, 0, BTN_SPRINT | BTN_ADS);
    expect(sim.player.sprinting).toBe(false);
  });

  it('starts within 0.2 s and glides a short way after letting go', () => {
    const { sim, t } = makeSim();
    run(sim, 30, 0, 0, 0);
    let n = 0;
    for (; n < 60; n++) { run(sim, 1, 0, 1, 0); if (Math.hypot(sim.player.vel.x, sim.player.vel.z) >= t.movement.runSpeed - 0.01) break; }
    expect(n * TICK_DT).toBeLessThan(0.2);
    const z0 = sim.player.pos.z;
    for (n = 0; n < 60; n++) { run(sim, 1, 0, 0, 0); if (Math.hypot(sim.player.vel.x, sim.player.vel.z) < 0.01) break; }
    const glide = z0 - sim.player.pos.z;
    expect(n * TICK_DT).toBeGreaterThan(0.15);
    expect(n * TICK_DT).toBeLessThan(0.35);
    expect(glide).toBeGreaterThan(0.4);
    expect(glide).toBeLessThan(1.0);
  });

  it('records landing speed', () => {
    const { sim } = makeSim();
    run(sim, 60, 0, 0, 0);
    run(sim, 1, 0, 0, 0, BTN_JUMP);
    run(sim, 90, 0, 0, 0);
    expect(sim.player.grounded).toBe(true);
    expect(sim.player.landSpeed).toBeGreaterThan(4);
  });
});
