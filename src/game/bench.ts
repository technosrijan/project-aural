import { BENCH_ROUTE } from '../sim/map';
import type { Sim } from '../sim/sim';
import { RunRecorder } from '../debug/frameStats';

/**
 * Scripted 60 s run: the player follows a fixed route through every lane and
 * site while the camera sweeps side to side, so every run renders the same
 * views. Frame deltas are recorded for the whole run.
 */
export class Benchmark {
  running = false;
  elapsed = 0;
  duration = 60;
  private wp = 1;
  private stuckT = 0;
  private lastDistToWp = Infinity;
  readonly rec = new RunRecorder();
  moveX = 0; moveY = 0; yaw = 0; pitch = 0;

  start(sim: Sim, seconds = 60): void {
    this.duration = seconds;
    this.running = true;
    this.elapsed = 0;
    this.wp = 1;
    this.stuckT = 0;
    this.lastDistToWp = Infinity;
    this.rec.reset();
    const p = sim.player;
    p.pos.set(BENCH_ROUTE[0], 0.05, BENCH_ROUTE[1]);
    p.prevPos.copy(p.pos);
    p.vel.set(0, 0, 0);
  }

  /** Steers toward the next waypoint. Called once per frame with frame dt (s). */
  drive(sim: Sim, dt: number): void {
    this.elapsed += dt;
    const p = sim.player.pos;
    const n = BENCH_ROUTE.length / 2;
    let tx = BENCH_ROUTE[this.wp * 2], tz = BENCH_ROUTE[this.wp * 2 + 1];
    let dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 1.2) {
      this.wp = (this.wp + 1) % n;
      tx = BENCH_ROUTE[this.wp * 2]; tz = BENCH_ROUTE[this.wp * 2 + 1];
      dx = tx - p.x; dz = tz - p.z; d = Math.hypot(dx, dz);
      this.lastDistToWp = Infinity; this.stuckT = 0;
    }
    // stuck on a corner for 2 s: hop to the waypoint so the run keeps its pace
    if (d > this.lastDistToWp - 0.002) this.stuckT += dt; else this.stuckT = 0;
    this.lastDistToWp = d;
    if (this.stuckT > 2) { sim.player.pos.set(tx, 0.05, tz); sim.player.prevPos.copy(sim.player.pos); this.stuckT = 0; }
    const heading = Math.atan2(-dx, -dz); // yaw that faces the waypoint
    this.yaw = heading + 0.9 * Math.sin(this.elapsed * 1.1);
    this.pitch = 0.12 * Math.sin(this.elapsed * 0.7);
    // world direction to the camera's local axes
    const ux = dx / (d || 1), uz = dz / (d || 1);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    this.moveY = ux * -sy + uz * -cy;
    this.moveX = ux * cy + uz * -sy;
  }

  get done(): boolean { return this.running && this.elapsed >= this.duration; }
}
