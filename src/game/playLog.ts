import { beforeLoss, lossByDoing } from '../debug/lossCause';
import { moments, shortfall } from '../debug/shortfall';

/**
 * How smoothly the last minute of real play ran, a few numbers a frame in arrays made once: frame times,
 * how unevenly the frames' callbacks came, ticks that were missed or doubled, how fresh the gyro was, how
 * evenly the view turned, and when the resolution changed. Settings > Performance hands it over.
 */
const N = 3600;
export class PlayLog {
  private readonly dt = new Float32Array(N);
  private readonly target = new Float32Array(N);
  private readonly cpu = new Float32Array(N);
  private readonly behind = new Float32Array(N);
  private readonly ticks = new Uint8Array(N);
  private readonly samples = new Uint8Array(N);
  private readonly age = new Float32Array(N);
  private readonly turn = new Float32Array(N);
  private readonly rate = new Float32Array(N);
  private readonly drags = new Uint8Array(N);
  private readonly scale = new Float32Array(N);
  private readonly agents = new Uint8Array(N);
  private readonly doing = new Uint32Array(N);
  private readonly began = new Float32Array(N);
  private readonly after = new Float32Array(N);
  private readonly chip = new Float32Array(N);
  private readonly moved = new Float32Array(N);
  private n = 0;
  private gyroSeen = 0;
  private dragSeen = 0;

  /** doing: what went on (lossCause.ts); moved: how much game time it was given (ms); began: how long after the browser's own time for it the frame began (ms); targetMs: what the frame should have taken; turn: how far the gyro turned the view this frame (deg); rate: the newest reading (deg/s); age: how old it was (ms) */
  frame(dtMs: number, targetMs: number, cpuMs: number, behind: number, ticks: number, gyro: number, age: number, turn: number, rate: number, drags: number, scale: number, agents = 0, doing = 0, began = 0, moved = 0): void {
    const i = this.n++ % N;
    this.dt[i] = dtMs; this.target[i] = targetMs; this.cpu[i] = cpuMs; this.behind[i] = behind; this.ticks[i] = ticks; this.age[i] = age;
    this.samples[i] = Math.min(255, Math.max(0, gyro - this.gyroSeen)); this.gyroSeen = gyro;
    this.drags[i] = Math.min(255, Math.max(0, drags - this.dragSeen)); this.dragSeen = drags;
    this.turn[i] = turn; this.rate[i] = rate; this.scale[i] = scale; this.agents[i] = agents; this.doing[i] = doing; this.began[i] = began; this.moved[i] = moved; this.after[i] = this.chip[i] = -1;
  }
  /** what came in later about the newest frame: how long the page, and how long the graphics chip, went on after the game's code (ms) */
  went(after: number): void { if (this.n) this.after[(this.n - 1) % N] = after; }
  drew(chip: number): void { if (this.n) this.chip[(this.n - 1) % N] = chip; }
  /** the graphics chip is only asked now and then: asking costs a little */
  get askChip(): boolean { return this.n % 45 === 0; }
  get ready(): boolean { return this.n > 300; }

  /** lateMs: a frame longer than this came late */
  summary(lateMs = 25) {
    const n = Math.min(this.n, N), first = this.n - n, at = (k: number) => (first + k) % N;
    const pct = (a: ArrayLike<number>, ps: number[]) => { const s = Float32Array.from(a).sort(); return ps.map((p) => +s[Math.min(s.length - 1, Math.floor(s.length * p))]?.toFixed(1)); };
    const all = (a: ArrayLike<number>) => Array.from({ length: n }, (_, k) => a[at(k)]);
    const rms = (a: number[]) => (a.length ? Math.sqrt(a.reduce((t, v) => t + v * v, 0) / a.length) : 0);
    const dt = all(this.dt), lost = shortfall(dt, all(this.target), all(this.cpu)), slow: { atS: number; ms: number; cpuMs: number }[] = [], count = [0, 0, 0, 0], got = [0, 0, 0, 0];
    let t = 0, late = 0, resized = 0, turned = 0, none = 0, two = 0;
    const even: number[] = [], raw: number[] = [];
    for (let k = 0; k < n; k++) {
      const i = at(k), j = at(k - 1);
      t += this.dt[i];
      count[Math.min(3, this.ticks[i])]++; got[Math.min(3, this.samples[i])]++;
      if (this.dt[i] > lateMs) late++;
      if (this.dt[i] > lateMs && slow.length < 25) slow.push({ atS: +(t / 1000).toFixed(2), ms: Math.round(this.dt[i]), cpuMs: +this.cpu[i].toFixed(1) });
      if (k === 0) continue;
      if (this.scale[i] !== this.scale[j]) resized++;
      if (this.drags[j] > 0 || this.drags[i] > 0) { if (this.drags[i] === 0) none++; else if (this.drags[i] > 1) two++; }
      // a turn already under way, on frames that came in time: how much one frame's step differs from the last
      if (this.dt[i] < lateMs && this.dt[j] < lateMs && Math.abs(this.turn[i]) > 0.25 && Math.abs(this.turn[j]) > 0.25) {
        turned++;
        const d = this.turn[i] - this.turn[j], w = (this.rate[i] * (this.behind[i] - this.behind[j]) - this.rate[j] * (this.behind[j] - this.behind[at(k - 2 < 0 ? 0 : k - 2)])) / 1000;
        even.push(d); raw.push(d + w);
      }
    }
    const gyro = all(this.age).filter((v) => v >= 0), some = (a: ArrayLike<number>) => { const l = all(a).filter((v) => v >= 0); return l.length ? pct(l, [0.5, 0.95, 0.99, 1]) : 'none'; };
    // gyro readings that stopped coming: how often, and when the long ones were
    const stale: string[] = []; { let tt = 0; const age = all(this.age); for (let k = 0; k < n; k++) { tt += dt[k]; if (age[k] > 40 && !(age[k + 1] > age[k]) && stale.length < 20) stale.push(`${(tt / 1000).toFixed(1)}s ${Math.round(age[k])}ms`); } }
    const grew = Object.fromEntries(([['began', this.began], ['code', this.cpu], ['page', this.after], ['chip', this.chip]] as const).map(([k, a]) => [k, beforeLoss(lost.at, all(a))]));
    return {
      avgFps: +((1000 * n) / t).toFixed(1), frames: n, seconds: +(t / 1000).toFixed(2),
      missedFrames: lost.missed, missedPct: lost.pct, missedInSlowCode: lost.fromCode, missedAtS: moments(lost.atS), lateFrames: late,
      lostPer1000: lossByDoing(lost.at, all(this.doing)),
      'msBeforeLoss, otherwise': grew,
      beganMs: { 'p50 p95 p99 max': some(this.began) }, pageAfterMs: { 'p50 p95 p99 max': some(this.after) }, chipMs: { 'p50 p95 p99 max': some(this.chip) },
      frameMs: { 'p50 p95 p99 max': pct(dt, [0.5, 0.95, 0.99, 1]) },
      callbackBehindMs: { 'p1 p50 p99': pct(all(this.behind), [0.01, 0.5, 0.99]) },
      worldMovedMs: { 'p1 p50 p99 max': pct(all(this.moved), [0.01, 0.5, 0.99, 1]), leaps: all(this.moved).filter((v, k) => v > this.target[at(k)] * 1.3).length },
      ticksPerFrame: { '0 1 2 3+': count },
      gyro: gyro.length ? { 'readings per frame 0 1 2 3+': got, 'ageMs p5 p50 p95 max': pct(gyro, [0.05, 0.5, 0.95, 1]), turningFrames: turned, stopped: stale.join(', '),
        stepChangeDeg: +rms(even).toFixed(3), stepChangeOldWay: +rms(raw).toFixed(3) } : 'off',
      drag: { framesWithNone: none, framesWithTwo: two },
      sharpness: +(all(this.scale).reduce((s, v) => s + v, 0) / n).toFixed(3), agentsDrawn: +(all(this.agents).reduce((s, v) => s + v, 0) / n).toFixed(1), resolutionChanges: resized, cpuMs: { 'p50 p95 max': pct(all(this.cpu), [0.5, 0.95, 1]) }, slowFrames: slow,
    };
  }
}
