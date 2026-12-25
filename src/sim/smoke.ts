import { Vector3 } from 'three';
import type { CollisionWorld } from './collision';
import { TICK_RATE } from './core';

/**
 * The smoke ability, simulated on the tick. A cast throws a canister along a lob
 * to the point you aimed at (or as far as it reaches), it lands, blooms into an
 * opaque sphere and blocks sight until it thins out. Bullets pass through smoke,
 * eyes don't: bots can't see through it and the renderer draws it solid.
 */
export interface SmokeDef {
  /** furthest a canister flies, metres */
  range: number;
  /** canister speed, m/s (sets the flight time) */
  speed: number;
  radius: number;
  /** seconds from landing to full size */
  bloomS: number;
  /** seconds it stays up after landing, fade included */
  durationS: number;
  fadeS: number;
  /** seconds you're busy after the throw before your gun is back */
  recoverMs: number;
}

export const SMOKE_DEFAULTS: SmokeDef = {
  range: 32, speed: 24, radius: 3.8, bloomS: 0.55, durationS: 15, fadeS: 1.2, recoverMs: 420,
};

/** sphere centre sits this far above the ground it landed on */
export const SMOKE_LIFT = 1.1;

const sDir = new Vector3();
const sO = new Vector3();

/**
 * Where a smoke thrown from (ox, oy, oz) along yaw/pitch comes down: the first
 * wall or floor along the aim, pulled back off it, else the end of its range,
 * then dropped to the floor below. Written into out (x, ground y, z). Shared by
 * the sim and the landing marker, so the marker shows exactly where it lands.
 */
export function smokeTarget(world: CollisionWorld, ox: number, oy: number, oz: number, yaw: number, pitch: number,
  range: number, out: Vector3): Vector3 {
  const cp = Math.cos(pitch);
  sDir.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
  sO.set(ox, oy, oz);
  const d = world.raycast(sO, sDir, range);
  const reach = Math.max(0, (d < range ? d - 0.45 : range));
  out.set(ox + sDir.x * reach, oy + sDir.y * reach, oz + sDir.z * reach);
  if (out.y < 0.05) out.y = 0.05;
  // drop to whatever is underneath
  sO.copy(out); sO.y += 0.05;
  sDir.set(0, -1, 0);
  const down = world.raycast(sO, sDir, 60);
  out.y = down < 60 ? sO.y - down : 0;
  return out;
}

export class Smokes {
  readonly cap = 8;
  /** landing point (ground) */
  readonly x = new Float32Array(this.cap);
  readonly y = new Float32Array(this.cap);
  readonly z = new Float32Array(this.cap);
  /** where the throw started */
  readonly ox = new Float32Array(this.cap);
  readonly oy = new Float32Array(this.cap);
  readonly oz = new Float32Array(this.cap);
  readonly castTick = new Int32Array(this.cap);
  readonly landTick = new Int32Array(this.cap);
  readonly endTick = new Int32Array(this.cap).fill(-1);
  readonly owner = new Int8Array(this.cap);
  private next = 0;

  constructor(public def: SmokeDef) {}

  clear(): void { this.endTick.fill(-1); }

  /** Starts a canister flying; returns its slot. */
  cast(owner: number, tick: number, ox: number, oy: number, oz: number, tx: number, ty: number, tz: number): number {
    // reuse a finished slot, or the oldest
    let i = -1;
    for (let k = 0; k < this.cap; k++) if (this.endTick[k] < tick) { i = k; break; }
    if (i < 0) { i = this.next; this.next = (this.next + 1) % this.cap; }
    const d = this.def;
    const dist = Math.hypot(tx - ox, ty - oy, tz - oz);
    const flight = Math.max(0.3, dist / d.speed);
    this.x[i] = tx; this.y[i] = ty; this.z[i] = tz;
    this.ox[i] = ox; this.oy[i] = oy; this.oz[i] = oz;
    this.owner[i] = owner;
    this.castTick[i] = tick;
    this.landTick[i] = tick + Math.round(flight * TICK_RATE);
    this.endTick[i] = this.landTick[i] + Math.round(d.durationS * TICK_RATE);
    return i;
  }

  /** 0 before landing, then grows to 1, shrinks during the fade; at time t (in ticks, fractional). */
  size(i: number, t: number): number {
    if (this.endTick[i] < 0 || t < this.landTick[i] || t > this.endTick[i]) return 0;
    const d = this.def;
    const since = (t - this.landTick[i]) / TICK_RATE;
    const left = (this.endTick[i] - t) / TICK_RATE;
    let s = since >= d.bloomS ? 1 : 1 - (1 - since / d.bloomS) ** 3;
    if (left < d.fadeS) s *= 0.75 + 0.25 * (left / d.fadeS);
    return s;
  }

  /** How solid it is: 1 while up, falls to 0 over the fade. */
  opacity(i: number, t: number): number {
    if (this.endTick[i] < 0 || t < this.landTick[i] || t > this.endTick[i]) return 0;
    const left = (this.endTick[i] - t) / TICK_RATE;
    return left >= this.def.fadeS ? 1 : left / this.def.fadeS;
  }

  /** A smoke that's up (or on its way) within r metres of a point. */
  near(t: number, x: number, z: number, r: number): boolean {
    for (let i = 0; i < this.cap; i++) if (this.endTick[i] >= t && Math.hypot(this.x[i] - x, this.z[i] - z) < r) return true;
    return false;
  }

  /** True if any smoke at tick t blocks the line from a to b. */
  blocks(t: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len2 = dx * dx + dy * dy + dz * dz;
    for (let i = 0; i < this.cap; i++) {
      if (this.endTick[i] < t || t < this.landTick[i]) continue;
      // thin smoke at the very end of the fade no longer blocks
      if (this.opacity(i, t) < 0.35) continue;
      const r = this.def.radius * this.size(i, t) * 0.92;
      if (r < 0.8) continue;
      const cx = this.x[i], cy = this.y[i] + SMOKE_LIFT, cz = this.z[i];
      let k = len2 > 1e-8 ? ((cx - ax) * dx + (cy - ay) * dy + (cz - az) * dz) / len2 : 0;
      if (k < 0) k = 0; else if (k > 1) k = 1;
      const px = ax + dx * k - cx, py = ay + dy * k - cy, pz = az + dz * k - cz;
      if (px * px + py * py + pz * pz < r * r) return true;
    }
    return false;
  }

  /** Canister position along its lob at tick t (fractional); false if not in flight. */
  canister(i: number, t: number, out: Vector3): boolean {
    if (this.endTick[i] < 0 || t < this.castTick[i] || t >= this.landTick[i]) return false;
    const k = (t - this.castTick[i]) / Math.max(1, this.landTick[i] - this.castTick[i]);
    const dist = Math.hypot(this.x[i] - this.ox[i], this.z[i] - this.oz[i]);
    const apex = Math.min(5, 0.8 + dist * 0.12);
    out.set(
      this.ox[i] + (this.x[i] - this.ox[i]) * k,
      this.oy[i] + (this.y[i] + 0.15 - this.oy[i]) * k + apex * 4 * k * (1 - k),
      this.oz[i] + (this.z[i] - this.oz[i]) * k,
    );
    return true;
  }
}
