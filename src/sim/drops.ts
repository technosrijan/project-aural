/**
 * Guns on the floor. In Strike a player who dies drops their main gun with the
 * ammo that was left in it, the way tactical shooters do: anyone without a main
 * gun picks it up by walking over it, anyone carrying the same gun takes its spare
 * ammo, and you can swap your gun for it with the act button. All of it is plain
 * arrays on the sim tick, so it can be replayed and sent over a network later.
 */
export class Drops {
  readonly cap = 16;
  readonly active = new Uint8Array(this.cap);
  readonly gun = new Uint8Array(this.cap);
  readonly mag = new Int16Array(this.cap);
  readonly reserve = new Int16Array(this.cap);
  readonly x = new Float32Array(this.cap);
  readonly y = new Float32Array(this.cap);
  readonly z = new Float32Array(this.cap);
  /** tick it landed, for the order (the oldest goes when the floor is full) and its spin */
  readonly at = new Int32Array(this.cap);
  /** yaw it lies at */
  readonly yaw = new Float32Array(this.cap);

  clear(): void { this.active.fill(0); }

  count(): number { let n = 0; for (let i = 0; i < this.cap; i++) n += this.active[i]; return n; }

  /** Puts a gun on the floor; when every slot is taken the oldest gun goes. Returns its slot. */
  add(gun: number, mag: number, reserve: number, x: number, y: number, z: number, yaw: number, tick: number): number {
    let slot = -1, oldest = Infinity;
    for (let i = 0; i < this.cap; i++) {
      if (!this.active[i]) { slot = i; break; }
      if (this.at[i] < oldest) { oldest = this.at[i]; slot = i; }
    }
    this.active[slot] = 1;
    this.gun[slot] = gun; this.mag[slot] = mag; this.reserve[slot] = reserve;
    this.x[slot] = x; this.y[slot] = y; this.z[slot] = z; this.yaw[slot] = yaw; this.at[slot] = tick;
    return slot;
  }

  /** The nearest gun within reach of a point (feet), or -1. */
  near(x: number, y: number, z: number, reach = 1.3): number {
    let best = -1, bd = reach;
    for (let i = 0; i < this.cap; i++) {
      if (!this.active[i] || Math.abs(this.y[i] - y) > 1.5) continue;
      const d = Math.hypot(this.x[i] - x, this.z[i] - z);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
}
