/**
 * Frame timing kept in preallocated typed arrays. Percentiles are computed a few
 * times a second by copying into a scratch array and sorting it in place, so
 * nothing here allocates per frame.
 */
export class FrameStats {
  static readonly N = 600; // 10 s at 60 Hz
  readonly deltas = new Float32Array(FrameStats.N);
  readonly cpu = new Float32Array(FrameStats.N);
  private readonly scratch = new Float32Array(FrameStats.N);
  head = 0;
  count = 0;
  dropped = 0;
  totalFrames = 0;
  /** median frame interval, i.e. the refresh rate rAF is actually running at */
  intervalMs = 1000 / 60;
  /** a frame that took longer than this came late (ms); 0: half again the median */
  lateMs = 0;
  p50 = 0; p95 = 0; p99 = 0; max = 0; fps = 0; cpuP95 = 0;

  push(deltaMs: number, cpuMs: number): void {
    this.deltas[this.head] = deltaMs;
    this.cpu[this.head] = cpuMs;
    this.head = (this.head + 1) % FrameStats.N;
    if (this.count < FrameStats.N) this.count++;
    this.totalFrames++;
    // keep the refresh estimate current whether or not the overlay is shown
    if (this.totalFrames <= 60 ? this.totalFrames % 10 === 0 : this.totalFrames % 30 === 0) this.refreshInterval();
    if (this.totalFrames > 60 && deltaMs > (this.lateMs || this.intervalMs * 1.5) && deltaMs < 1000) this.dropped++;
  }

  /** True once enough frames are in to know the refresh rate. */
  get warm(): boolean { return this.totalFrames > 60; }

  /** Median of the newest 61 frame deltas: the rate rAF is actually running at. */
  private refreshInterval(): void {
    const m = Math.min(61, this.count);
    const s = this.scratch.subarray(0, m);
    for (let i = 0; i < m; i++) s[i] = this.deltas[(this.head - 1 - i + FrameStats.N) % FrameStats.N];
    s.sort();
    this.intervalMs = s[m >> 1];
  }

  /** Recomputes the summary numbers. Call at a few Hz. */
  summarize(): void {
    const n = this.count;
    if (n === 0) return;
    const s = this.scratch.subarray(0, n);
    s.set(this.deltas.subarray(0, n));
    s.sort();
    this.p50 = s[Math.floor(n * 0.5)];
    this.p95 = s[Math.min(n - 1, Math.floor(n * 0.95))];
    this.p99 = s[Math.min(n - 1, Math.floor(n * 0.99))];
    this.max = s[n - 1];
    let sum = 0;
    for (let i = 0; i < n; i++) sum += s[i];
    this.fps = 1000 / (sum / n);
    s.set(this.cpu.subarray(0, n));
    s.sort();
    this.cpuP95 = s[Math.min(n - 1, Math.floor(n * 0.95))];
  }

  /** Newest-last frame delta i (0 = oldest kept). */
  at(i: number): number {
    return this.deltas[(this.head - this.count + i + FrameStats.N) % FrameStats.N];
  }
}

/** Collects every frame delta of a run (benchmark) without growing arrays. */
export class RunRecorder {
  readonly deltas: Float32Array;
  readonly scales: Float32Array;
  n = 0;
  constructor(capacity = 60 * 130) {
    this.deltas = new Float32Array(capacity);
    this.scales = new Float32Array(capacity);
  }
  /** slow frames, with what happened on the frame before them (that frame's work shows up in this delta) */
  readonly spikes: { atS: number; ms: number; cpuMs: number; before: string }[] = [];
  /** what was drawn: the most in one frame, and the sum over all of them */
  mostDraws = 0; mostTris = 0; private tris = 0; private drawn = 0;
  get meanTris(): number { return this.drawn ? Math.round(this.tris / this.drawn) : 0; }
  drew(draws: number, tris: number): void { this.mostDraws = Math.max(this.mostDraws, draws); this.mostTris = Math.max(this.mostTris, tris); this.tris += tris; this.drawn++; }
  reset(): void { this.n = 0; this.spikes.length = 0; this.mostDraws = this.mostTris = this.tris = this.drawn = 0; }
  spike(atS: number, ms: number, cpuMs: number, before: string): void {
    if (this.spikes.length < 20) this.spikes.push({ atS: +atS.toFixed(2), ms: +ms.toFixed(1), cpuMs: +cpuMs.toFixed(1), before });
  }
  push(d: number, scale: number): void {
    if (this.n < this.deltas.length) { this.deltas[this.n] = d; this.scales[this.n] = scale; this.n++; }
  }
  summary(intervalMs: number) {
    const n = this.n;
    const s = Float32Array.from(this.deltas.subarray(0, n)).sort();
    const pct = (p: number) => +s[Math.min(n - 1, Math.floor(n * p))].toFixed(2);
    let dropped = 0, sum = 0, scaleSum = 0, over33 = 0;
    for (let i = 0; i < n; i++) {
      const d = this.deltas[i];
      sum += d; scaleSum += this.scales[i];
      if (d > intervalMs * 1.5) dropped++;
      if (d > 33.4) over33++;
    }
    return {
      frames: n,
      seconds: +(sum / 1000).toFixed(1),
      avgFps: +(1000 / (sum / n)).toFixed(1),
      p50Ms: pct(0.5), p95Ms: pct(0.95), p99Ms: pct(0.99), maxMs: +s[n - 1].toFixed(2),
      droppedFrames: dropped,
      droppedPct: +((dropped / n) * 100).toFixed(2),
      framesOver33ms: over33,
      avgRenderScale: +(scaleSum / n).toFixed(3),
    };
  }
}
