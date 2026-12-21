import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Sim, BTN_CROUCH, BTN_LEAN_L, BTN_LEAN_R, BTN_SPRINT, EYE_HEIGHT, CROUCH_DROP, LEAN_DIST, eyePos } from '../../src/sim/sim';
import { BODY, Zone, rayBody } from '../../src/sim/body';
import { defaultTuning } from '../../src/config/tuning';

function makeSim() {
  const t = defaultTuning();
  t.bots.count = 0;
  return { sim: new Sim(t), t };
}
function run(sim: Sim, ticks: number, moveY: number, buttons: number, yaw = 0) {
  for (let i = 0; i < ticks; i++) sim.step(sim.commands.write(sim.tick + 1, 0, moveY, yaw, 0, buttons));
}

describe('crouch and peek', () => {
  it('crouching lowers the eye, slows you, and a sprint stands you up', () => {
    const { sim, t } = makeSim();
    run(sim, 40, 0, 0);
    run(sim, 20, 0, BTN_CROUCH);
    const p = sim.player;
    expect(p.crouch).toBe(1);
    expect(eyePos(p, new Vector3()).y - p.pos.y).toBeCloseTo(EYE_HEIGHT - CROUCH_DROP, 5);
    run(sim, 40, 1, BTN_CROUCH);
    expect(Math.hypot(p.vel.x, p.vel.z)).toBeLessThan(t.movement.runSpeed * 0.5);
    run(sim, 30, 1, BTN_CROUCH | BTN_SPRINT);
    expect(p.sprinting).toBe(false); // crouch held: no sprint
    run(sim, 30, 1, BTN_SPRINT);
    expect(p.crouch).toBe(0);
  });

  it('a peek while sprinting on the stick stops the run and leans fully; letting go runs again', () => {
    const { sim } = makeSim();
    run(sim, 40, 0, 0);
    run(sim, 30, 1, BTN_SPRINT);
    const p = sim.player;
    expect(p.sprinting).toBe(true);
    run(sim, 20, 1, BTN_SPRINT | BTN_LEAN_R);
    expect(p.sprinting).toBe(false);
    expect(p.lean).toBe(1);
    run(sim, 20, 1, BTN_SPRINT | BTN_LEAN_L);
    expect(p.lean).toBe(-1);
    run(sim, 30, 1, BTN_SPRINT);
    expect(p.lean).toBe(0);
    expect(p.sprinting).toBe(true);
  });

  it('a lean moves the eye sideways (right is +x facing -z), and eases back', () => {
    const { sim } = makeSim();
    run(sim, 40, 0, 0);
    const p = sim.player, x0 = p.pos.x;
    run(sim, 20, 0, BTN_LEAN_R);
    const e = eyePos(p, new Vector3());
    // a wall beside the spawn may shorten it, never lengthen it
    expect(e.x - x0).toBeGreaterThan(0);
    expect(e.x - x0).toBeLessThanOrEqual(LEAN_DIST + 1e-6);
    run(sim, 20, 0, BTN_LEAN_L);
    expect(eyePos(p, new Vector3()).x - x0).toBeLessThan(0);
    run(sim, 20, 0, 0);
    expect(p.leanOff).toBe(0);
  });

  it('the hit shape follows: a crouched head is lower, a peeking head is out to the side', () => {
    const z = new Uint8Array(1);
    const d = new Vector3(0, 0, -1);
    // a shot at standing head height misses a crouched head
    const atHead = new Vector3(0, BODY.headY, 5);
    expect(rayBody(atHead, d, 0, 0, 0, z)).toBeLessThan(Infinity);
    expect(z[0]).toBe(Zone.Head);
    rayBody(atHead, d, 0, 0, 0, z, 1);
    expect(z[0]).not.toBe(Zone.Head);
    // a shot at the crouched head height hits it
    rayBody(new Vector3(0, BODY.headY - 0.5, 5), d, 0, 0, 0, z, 1);
    expect(z[0]).toBe(Zone.Head);
    // a shot past the body's side hits only a head leaned out that way
    const side = new Vector3(0.4, BODY.headY - 0.05, 5);
    expect(rayBody(side, d, 0, 0, 0, z)).toBe(Infinity);
    rayBody(side, d, 0, 0, 0, z, 0, 0.36, 0);
    expect(z[0]).toBe(Zone.Head);
  });
});
