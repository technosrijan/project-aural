import { Vector3 } from 'three';
import { CollisionWorld } from './collision';
import { ATTACKER_SPAWN, DUMMIES, MAP_BOXES } from './map';
import type { Tuning } from '../config/tuning';

export const TICK_RATE = 60;
export const TICK_DT = 1 / TICK_RATE;

export const BTN_JUMP = 1;
export const BTN_WALK = 2;
export const BTN_ADS = 4;
export const BTN_FIRE = 8;
export const BTN_SPRINT = 16;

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
}

export function makeCommand(): InputCommand {
  return { tick: 0, moveX: 0, moveY: 0, yaw: 0, pitch: 0, buttons: 0 };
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
  write(tick: number, moveX: number, moveY: number, yaw: number, pitch: number, buttons: number): InputCommand {
    const c = this.items[tick % this.size];
    c.tick = tick; c.moveX = q(moveX); c.moveY = q(moveY); c.yaw = yaw; c.pitch = pitch; c.buttons = buttons;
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
  pitch = 0;
  grounded = false;
  prevButtons = 0;
  /** sprinting this tick (sprint held, pushing forward, on the ground or still carrying it in the air) */
  sprinting = false;
  /** downward speed (m/s) at the last landing, and the tick it happened, for camera dip and sound */
  landSpeed = 0;
  landTick = 0;
}

// scratch
const wish = new Vector3();
const start = new Vector3();
const pA = new Vector3();
const pB = new Vector3();
const n = new Vector3();
const nB = new Vector3();

export class Sim {
  tick = 0;
  readonly world: CollisionWorld;
  readonly player = new PlayerState();
  readonly commands = new CommandRing();
  readonly dummyCount = DUMMIES.length;
  /** current and previous dummy x/z (y is 0); interpolated at render time */
  readonly dummyPos = new Float32Array(DUMMIES.length * 2);
  readonly dummyPrev = new Float32Array(DUMMIES.length * 2);
  private tuning: Tuning;

  constructor(tuning: Tuning, world = new CollisionWorld(MAP_BOXES)) {
    this.tuning = tuning;
    this.world = world;
    this.respawn();
    this.updateDummies();
    this.dummyPrev.set(this.dummyPos);
  }

  respawn(): void {
    const p = this.player;
    p.pos.set(ATTACKER_SPAWN.x, ATTACKER_SPAWN.y, ATTACKER_SPAWN.z);
    p.prevPos.copy(p.pos);
    p.vel.set(0, 0, 0);
    p.yaw = ATTACKER_SPAWN.yaw;
    p.pitch = 0;
    p.grounded = false;
    p.sprinting = false;
  }

  /** Advances the world one fixed tick using the given command. */
  step(cmd: InputCommand): void {
    this.dummyPrev.set(this.dummyPos);
    this.tick++;
    this.updateDummies();
    this.stepPlayer(cmd);
  }

  private updateDummies(): void {
    const t = this.tick * TICK_DT;
    for (let i = 0; i < DUMMIES.length; i++) {
      const d = DUMMIES[i];
      this.dummyPos[i * 2] = d.x + d.strafeAmp * Math.sin(t * d.strafeHz * Math.PI * 2);
      this.dummyPos[i * 2 + 1] = d.z;
    }
  }

  private stepPlayer(cmd: InputCommand): void {
    const p = this.player, m = this.tuning.movement, w = this.world, dt = TICK_DT;
    const cosWalk = Math.cos(m.maxSlopeDeg * Math.PI / 180);
    p.prevPos.copy(p.pos);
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
    const sprintNow = (cmd.buttons & BTN_SPRINT) !== 0 && forwardish && !walkHeld && !adsHeld;
    let wishSpeed = 0;
    if (mag > 1e-6) {
      if (sprintNow) wishSpeed = m.sprintSpeed;
      else if (walkHeld || mag <= m.walkZone) wishSpeed = m.walkSpeed;
      else wishSpeed = m.runSpeed;
    }
    if (p.grounded) p.sprinting = sprintNow;
    else if (!sprintNow) p.sprinting = false;
    const jumpPressed = (cmd.buttons & BTN_JUMP) !== 0 && (p.prevButtons & BTN_JUMP) === 0;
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
    if (p.grounded && !wasGrounded) { p.landSpeed = Math.max(0, -airVelY); p.landTick = this.tick; }
    if (p.grounded) p.vel.y = 0;
    else if (wasGrounded && p.vel.y === -STICK_SPEED) p.vel.y = 0;

    // fell out of the world (should never happen): respawn
    if (p.pos.y < -20) this.respawn();
  }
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
