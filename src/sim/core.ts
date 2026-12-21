import { Vector3 } from 'three';
import type { CollisionWorld } from './collision';
import type { Tuning } from '../config/tuning';

export const TICK_RATE = 60;
export const TICK_DT = 1 / TICK_RATE;

export const BTN_JUMP = 1;
export const BTN_WALK = 2;
export const BTN_ADS = 4;
export const BTN_FIRE = 8;
export const BTN_SPRINT = 16;
export const BTN_RELOAD = 32;
export const BTN_SWAP = 64;
/** press: equip the ability (smoke), press again to put it away */
export const BTN_ABILITY = 128;
/** held: plant or defuse the charge */
export const BTN_ACT = 256;
/** held: crouch */
export const BTN_CROUCH = 512;
/** held: lean (peek) left / right */
export const BTN_LEAN_L = 1024;
export const BTN_LEAN_R = 2048;

/** how far crouching lowers the eye and head (m), how far a full lean moves them sideways */
export const CROUCH_DROP = 0.5;
export const LEAN_DIST = 0.36;

/**
 * One tick of player intent. This is the unit a server would receive later:
 * movement axes, view angles sampled at that tick, and buttons.
 */
export interface InputCommand {
  tick: number;
  /** -1..1, strafe right positive (quantised to 1/127) */
  moveX: number;
  /** -1..1, forward positive (quantised to 1/127) */
  moveY: number;
  yaw: number;
  pitch: number;
  buttons: number;
  /** buy-menu action this tick: 0 none, an Item to buy, or Item | SELL to sell it back */
  buy: number;
}

export function makeCommand(): InputCommand {
  return { tick: 0, moveX: 0, moveY: 0, yaw: 0, pitch: 0, buttons: 0, buy: 0 };
}

const q = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 127) / 127;

/** Fixed-size ring of commands, so the same data can feed prediction/reconciliation later. */
export class CommandRing {
  readonly size: number;
  private readonly items: InputCommand[];
  constructor(size = 128) {
    this.size = size;
    this.items = Array.from({ length: size }, makeCommand);
  }
  /** Writes a command for `tick` into its slot and returns it. */
  write(tick: number, moveX: number, moveY: number, yaw: number, pitch: number, buttons: number, buy = 0): InputCommand {
    const c = this.items[tick % this.size];
    c.tick = tick; c.moveX = q(moveX); c.moveY = q(moveY); c.yaw = yaw; c.pitch = pitch; c.buttons = buttons; c.buy = buy;
    return c;
  }
  get(tick: number): InputCommand | null {
    const c = this.items[tick % this.size];
    return c.tick === tick ? c : null;
  }
}

export const PLAYER_RADIUS = 0.35;
export const PLAYER_HEIGHT = 1.75;
export const EYE_HEIGHT = 1.6;
const STICK_SPEED = 1.0;

export class PlayerState {
  readonly pos = new Vector3();
  readonly prevPos = new Vector3();
  readonly vel = new Vector3();
  yaw = 0;
  /** yaw at the previous tick, for drawing other characters smoothly */
  prevYaw = 0;
  pitch = 0;
  grounded = false;
  prevButtons = 0;
  /** sprinting this tick (sprint held, pushing forward, on the ground or still carrying it in the air) */
  sprinting = false;
  /** downward speed (m/s) at the last landing, and the tick it happened, for camera dip and sound */
  landSpeed = 0;
  landTick = 0;
  /** 0 standing to 1 fully crouched, eased over a few ticks */
  crouch = 0;
  prevCrouch = 0;
  /** -1 full lean left to 1 full lean right, eased */
  lean = 0;
  /** where the lean puts the head this tick, sideways (m, + right), shortened by any wall beside it */
  leanOff = 0;
  prevLeanOff = 0;
}

/** Eye height above the feet, after crouching and leaning. */
export function eyeHeight(p: PlayerState): number { return EYE_HEIGHT - CROUCH_DROP * p.crouch - 0.05 * Math.abs(p.lean); }
/** The eye in world space (feet position plus crouch and lean). */
export function eyePos(p: PlayerState, out: Vector3): Vector3 {
  return out.set(p.pos.x + Math.cos(p.yaw) * p.leanOff, p.pos.y + eyeHeight(p), p.pos.z - Math.sin(p.yaw) * p.leanOff);
}
const leanO = new Vector3(), leanD = new Vector3();

// scratch
const wish = new Vector3();
const start = new Vector3();
const pA = new Vector3();
const pB = new Vector3();
const n = new Vector3();
const nB = new Vector3();

/**
 * Moves one character for one tick: speed tiers, acceleration, jump, gravity and
 * capsule collide-and-slide with step-up and ground snap. Shared by the player and
 * the bots, so bots move exactly like you do. Returns false if it fell out of the world.
 */
export function moveActor(p: PlayerState, cmd: InputCommand, m: Tuning['movement'], w: CollisionWorld, tick: number, speedMul = 1): boolean {
const dt = TICK_DT;
  const cosWalk = Math.cos(m.maxSlopeDeg * Math.PI / 180);
  p.prevPos.copy(p.pos);
  p.prevYaw = p.yaw;
  p.prevCrouch = p.crouch; p.prevLeanOff = p.leanOff;
  p.yaw = cmd.yaw;
  p.pitch = cmd.pitch;

  // wish direction in world space (yaw 0 looks toward -z)
  const sy = Math.sin(cmd.yaw), cy = Math.cos(cmd.yaw);
  wish.set(cmd.moveX * cy - cmd.moveY * sy, 0, -cmd.moveX * sy - cmd.moveY * cy);
  let mag = wish.length();
  if (mag > 1) { wish.multiplyScalar(1 / mag); mag = 1; } else if (mag > 1e-6) wish.multiplyScalar(1 / mag);

  // speed tiers: a light push walks, a full push runs, sprint lock sprints (forward only)
  const walkHeld = (cmd.buttons & BTN_WALK) !== 0, adsHeld = (cmd.buttons & BTN_ADS) !== 0;
  const forwardish = mag > 0.5 && cmd.moveY / mag > 0.7;
  const crouchHeld = (cmd.buttons & BTN_CROUCH) !== 0;
  const leanHeld = (cmd.buttons & (BTN_LEAN_L | BTN_LEAN_R)) !== 0;
  // a peek, a crouch or aiming in wins over a sprint (pressing one mid-run stops the run, never the other way)
  const sprintNow = (cmd.buttons & BTN_SPRINT) !== 0 && forwardish && !walkHeld && !adsHeld && !crouchHeld && !leanHeld && p.crouch < 0.3;
  // crouch and lean ease in over a few ticks
  const cr = (crouchHeld && !sprintNow ? 1 : 0) - p.crouch;
  p.crouch += Math.max(-dt / 0.16, Math.min(dt / 0.13, cr));
  const leanWant = ((cmd.buttons & BTN_LEAN_R) ? 1 : 0) - ((cmd.buttons & BTN_LEAN_L) ? 1 : 0);
  const lr = leanWant - p.lean;
  p.lean += Math.max(-dt / 0.15, Math.min(dt / 0.15, lr));
  let wishSpeed = 0;
  if (mag > 1e-6) {
    if (sprintNow) wishSpeed = m.sprintSpeed;
    else if (walkHeld || mag <= m.walkZone) wishSpeed = m.walkSpeed;
    else wishSpeed = m.runSpeed;
    // the gun in hand: heavy guns slow you, light ones don't
    wishSpeed *= speedMul;
    // crouched you creep; leaning slows you a little
    wishSpeed *= (1 - 0.55 * p.crouch) * (1 - 0.25 * Math.abs(p.lean));
  }
  if (p.grounded) p.sprinting = sprintNow;
  else if (!sprintNow) p.sprinting = false;
  // no jumping out of a crouch (the jump button stands you up instead, see Controls)
  const jumpPressed = (cmd.buttons & BTN_JUMP) !== 0 && (p.prevButtons & BTN_JUMP) === 0 && p.crouch < 0.5;
  p.prevButtons = cmd.buttons;

  const wasGrounded = p.grounded;
  if (p.grounded) {
    // move the horizontal velocity straight toward the target: fast to start and turn,
    // a little slower to stop, so letting go leaves a short glide instead of a dead stop
    const tx = wish.x * wishSpeed, tz = wish.z * wishSpeed;
    const dx = tx - p.vel.x, dz = tz - p.vel.z;
    const dl = Math.hypot(dx, dz);
    if (dl > 1e-6) {
      const cur2 = p.vel.x * p.vel.x + p.vel.z * p.vel.z;
      const rate = (tx * tx + tz * tz >= cur2 - 1e-6) ? m.groundAccel : m.groundDecel;
      const stepV = Math.min(dl, rate * dt);
      p.vel.x += (dx / dl) * stepV; p.vel.z += (dz / dl) * stepV;
    }
    p.vel.y = -STICK_SPEED; // keep a hair of contact so the ground is always detected
    if (jumpPressed) { p.vel.y = m.jumpSpeed; p.grounded = false; }
  } else {
    accelerate(p.vel, wish, wishSpeed, m.airAccel, dt);
    p.vel.y -= m.gravity * dt;
  }

  // --- move and collide ---
  start.copy(p.pos);
  pA.copy(start).addScaledVector(p.vel, dt);
  w.resolveCapsule(pA, PLAYER_RADIUS, PLAYER_HEIGHT, cosWalk, wasGrounded ? m.stepHeight : 0);
  let ground = w.groundContact, wall = w.wallContact;
  if (wall) n.copy(w.wallNormal);
  let ceiling = p.vel.y > 0 && pA.y < start.y + p.vel.y * dt - 1e-4;

  // step up: retry the move from stepHeight higher, then settle down
  const hx = p.vel.x * dt, hz = p.vel.z * dt;
  if (wasGrounded && wall && (hx * hx + hz * hz) > 1e-8) {
    pB.copy(start); pB.y += m.stepHeight;
    w.resolveCapsule(pB, PLAYER_RADIUS, PLAYER_HEIGHT, cosWalk);       // head clearance
    pB.x += hx; pB.z += hz;
    w.resolveCapsule(pB, PLAYER_RADIUS, PLAYER_HEIGHT, cosWalk);
    const bWall = w.wallContact; if (bWall) nB.copy(w.wallNormal);
    pB.y -= m.stepHeight + 0.02;
    w.resolveCapsule(pB, PLAYER_RADIUS, PLAYER_HEIGHT, cosWalk);
    const progA = (pA.x - start.x) ** 2 + (pA.z - start.z) ** 2;
    const progB = (pB.x - start.x) ** 2 + (pB.z - start.z) ** 2;
    if (w.groundContact && progB > progA + 1e-6 && pB.y - start.y <= m.stepHeight + 0.01) {
      pA.copy(pB);
      ground = true;
      wall = bWall;
      if (bWall) n.copy(nB);
      ceiling = false;
    }
  }

  // ground snap: stay glued to stairs and ramps going down
  if (wasGrounded && !ground && p.vel.y <= 0) {
    pB.copy(pA); pB.y -= m.stepHeight;
    w.resolveCapsule(pB, PLAYER_RADIUS, PLAYER_HEIGHT, cosWalk);
    if (w.groundContact) { pA.copy(pB); ground = true; }
  }

  p.pos.copy(pA);

  // velocity response: slide along walls, stop on ceilings and ground
  if (wall && n.lengthSq() > 1e-8) {
    n.y = 0;
    if (n.lengthSq() > 1e-8) {
      n.normalize();
      const into = p.vel.x * n.x + p.vel.z * n.z;
      if (into < 0) { p.vel.x -= n.x * into; p.vel.z -= n.z * into; }
    }
  }
  if (ceiling) p.vel.y = Math.min(p.vel.y, 0);
  const airVelY = p.vel.y;
  p.grounded = ground && p.vel.y <= 0.001;
  if (p.grounded && !wasGrounded) { p.landSpeed = Math.max(0, -airVelY); p.landTick = tick; }
  if (p.grounded) p.vel.y = 0;
  else if (wasGrounded && p.vel.y === -STICK_SPEED) p.vel.y = 0;

  // the lean: the head goes sideways, but never into a wall
  if (Math.abs(p.lean) > 1e-3) {
    const want = LEAN_DIST * p.lean, side = Math.sign(want);
    leanO.set(p.pos.x, p.pos.y + eyeHeight(p), p.pos.z);
    leanD.set(Math.cos(p.yaw) * side, 0, -Math.sin(p.yaw) * side);
    const room = w.raycast(leanO, leanD, Math.abs(want) + 0.2) - 0.2;
    p.leanOff = side * Math.max(0, Math.min(Math.abs(want), room));
  } else p.leanOff = 0;

  // fell out of the world (should never happen)
  return p.pos.y >= -20;
}

function accelerate(vel: Vector3, dir: Vector3, wishSpeed: number, accel: number, dt: number): void {
  if (wishSpeed <= 0) return;
  const current = vel.x * dir.x + vel.z * dir.z;
  const add = wishSpeed - current;
  if (add <= 0) return;
  const a = Math.min(accel * wishSpeed * dt, add);
  vel.x += dir.x * a;
  vel.z += dir.z * a;
}
