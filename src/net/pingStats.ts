/**
 * Round-trip times over a sliding window, plus how many pings never came back.
 * Used by the connection test and the in-game network readout.
 */
export class PingStats {
  private sent = new Map<number, number>();
  private samples: { at: number; rtt: number }[] = [];
  private lostAt: number[] = [];
  seq = 0;

  constructor(readonly windowMs = 10000, readonly lostAfterMs = 1000) {}

  /** Call when sending a ping; returns its sequence number. */
  sendNow(now: number): number {
    const s = ++this.seq;
    this.sent.set(s, now);
    return s;
  }

  /** Call when a ping's echo comes back. */
  echo(seq: number, now: number): number {
    const t = this.sent.get(seq);
    if (t === undefined) return -1;
    this.sent.delete(seq);
    const rtt = now - t;
    this.samples.push({ at: now, rtt });
    return rtt;
  }

  /** Drops old samples and counts pings that waited too long as lost. */
  prune(now: number): void {
    for (const [s, t] of this.sent) if (now - t > this.lostAfterMs) { this.sent.delete(s); this.lostAt.push(now); }
    const cut = now - this.windowMs;
    while (this.samples.length && this.samples[0].at < cut) this.samples.shift();
    while (this.lostAt.length && this.lostAt[0] < cut) this.lostAt.shift();
  }

  summary(now: number): { n: number; p50: number; p95: number; max: number; min: number; jitter: number; lossPct: number; spikes: number } {
    this.prune(now);
    const r = this.samples.map((s) => s.rtt).sort((a, b) => a - b);
    const n = r.length;
    const q = (f: number) => (n ? r[Math.min(n - 1, Math.floor(f * n))] : -1);
    let jit = 0;
    for (let i = 1; i < this.samples.length; i++) jit += Math.abs(this.samples[i].rtt - this.samples[i - 1].rtt);
    const total = n + this.lostAt.length;
    return {
      n, p50: q(0.5), p95: q(0.95), max: n ? r[n - 1] : -1, min: n ? r[0] : -1,
      jitter: this.samples.length > 1 ? jit / (this.samples.length - 1) : 0,
      lossPct: total ? (100 * this.lostAt.length) / total : 0,
      spikes: r.filter((x) => x > 50).length,
    };
  }
}
