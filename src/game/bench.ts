import { BENCH_ROUTE } from '../sim/map';
import { BODY, EYE_HEIGHT, type Sim } from '../sim/sim';
import { RunRecorder } from '../debug/frameStats';

/**
 * Scripted 60 s run: the player follows a fixed route through every lane and
 * site while the camera sweeps side to side, so every run renders the same
 * views. Five bots play, and the player (who can't die during the run) turns to
 * and fires at any bot in sight, so the run includes real fights: tracers,
 * decals, hit effects, deaths and respawns. Frame deltas are recorded for the
 * whole run. Your bot and god-mode settings are put back afterwards.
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
  fire = false;
  /** shots fired, bots killed and bot-frames in view during the run */
  shots = 0; kills = 0; maxBotsInView = 0;
  /** the performance check: no shooting and five enemies kept in view, so every pass draws the same */
  lab = false;
  private target = -1;
  private targetCheck = 0;
  private saved: { count: number; difficulty: string; god: boolean } | null = null;

  start(sim: Sim, seconds = 60): void {
    const t = sim.tuning;
    this.saved = { count: t.bots.count, difficulty: t.bots.difficulty, god: sim.you.godMode };
    t.bots.count = 5;
    sim.syncBots();
    sim.you.godMode = true;
    this.shots = 0; this.kills = 0; this.maxBotsInView = 0;
    this.target = -1; this.fire = false;
    this.duration = seconds;
    this.running = true;
    this.elapsed = 0;
    this.wp = 1;
    this.stuckT = 0;
    this.lastDistToWp = Infinity;
    this.rec.reset();
    this.toStart(sim);
  }

  /** back to the first step of the route, or to another one of it */
  toStart(sim: Sim, step = 0): void {
    step %= BENCH_ROUTE.length / 2; this.wp = (step + 1) % (BENCH_ROUTE.length / 2); this.stuckT = 0; this.lastDistToWp = Infinity;
    const p = sim.player;
    p.pos.set(BENCH_ROUTE[step * 2], 0.05, BENCH_ROUTE[step * 2 + 1]);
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
    if (this.lab) { this.fire = false; this.parade(sim, heading); this.aimMove(dx, dz, d); return; }
    // endless ammo for the run, so it never stops to swap
    const w = sim.you.w;
    if (w.reserve[0] < 30) w.reserve[0] = 75;
    // a bot in sight: look at its chest and fire
    if (--this.targetCheck <= 0) { this.targetCheck = 6; this.target = this.pickTarget(sim); }
    this.fire = false;
    if (this.target > 0) {
      const b = sim.actors[this.target];
      if (b && b.alive) {
        const ex = p.x, ey = p.y + EYE_HEIGHT, ez = p.z;
        const tx2 = b.s.pos.x - ex, ty2 = b.s.pos.y + BODY.chestY - ey, tz2 = b.s.pos.z - ez;
        this.yaw = Math.atan2(-tx2, -tz2);
        this.pitch = Math.atan2(ty2, Math.hypot(tx2, tz2));
        this.fire = true;
      } else this.target = -1;
    }
    this.aimMove(dx, dz, d);
  }

  /** five living enemies walking ahead of you, in a loose row across the view */
  private parade(sim: Sim, heading: number): void {
    const p = sim.player.pos, fx = -Math.sin(heading), fz = -Math.cos(heading);
    for (let i = 1; i < sim.actors.length; i++) {
      const s = sim.actors[i].s, side = (i - 3) * 1.6, ahead = 6 + (i % 3) * 2;
      s.pos.set(p.x + fx * ahead - fz * side, 0.05, p.z + fz * ahead + fx * side);
      s.prevPos.copy(s.pos);
      sim.actors[i].alive = true; sim.actors[i].hp = 100;
    }
  }

  /** world direction to the camera's local axes */
  private aimMove(dx: number, dz: number, d: number): void {
    const ux = dx / (d || 1), uz = dz / (d || 1);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    this.moveY = ux * -sy + uz * -cy;
    this.moveX = ux * cy + uz * -sy;
  }

  private pickTarget(sim: Sim): number {
    const p = sim.player.pos;
    let best = -1, bestD = 45;
    for (let i = 1; i < sim.actors.length; i++) {
      const b = sim.actors[i];
      if (!b.alive || b.squad === sim.you.squad) continue;
      const d = Math.hypot(b.s.pos.x - p.x, b.s.pos.z - p.z);
      if (d >= bestD) continue;
      if (!sim.lineClear(p.x, p.y + EYE_HEIGHT, p.z, b.s.pos.x, b.s.pos.y + BODY.chestY, b.s.pos.z)) continue;
      best = i; bestD = d;
    }
    return best;
  }

  /** Puts your bot count, difficulty and god mode back as they were. */
  restore(sim: Sim): void {
    if (!this.saved) return;
    sim.tuning.bots.count = this.saved.count;
    sim.tuning.bots.difficulty = this.saved.difficulty as Sim['tuning']['bots']['difficulty'];
    sim.you.godMode = this.saved.god;
    this.saved = null;
    sim.syncBots();
  }

  get done(): boolean { return this.running && this.elapsed >= this.duration; }
}
