/**
 * How a match with friends ran on this phone's link: ping, loss, every silence and what ended it. It is kept for the
 * last match, so a player can copy it from Settings (Performance, Connection report). No addresses, names or codes.
 */

/** silences shorter than this are not worth a line */
const GAP_MS = 400;
const MAX_LINES = 60;

/** why a link went silent, from how far the other phone's clock ran on meanwhile */
export type GapWhy = 'network' | 'other phone paused' | 'this phone paused';

export class LinkLog {
  readonly t0: number;
  private last = 0;
  private lastTick = 0;
  /** ten seconds at a time: ping samples, packets that came and packets that should have */
  private cell = { rtt: [] as number[], got: 0, due: 0, silent: 0 };
  private cellAt: number;
  private readonly cells: string[] = [];
  private readonly rtts: number[] = [];
  private got = 0;
  private due = 0;
  private gaps: { at: number; ms: number; why: GapWhy }[] = [];
  private lines: string[] = [];
  private route = '';
  /** how long this phone itself last stood still, and until when */
  private stood = { ms: 0, at: -Infinity };

  constructor(private tickMs: number, now: number) { this.t0 = this.cellAt = now; }

  private s(now: number): string { return ((now - this.t0) / 1000).toFixed(1); }
  mark(now: number, what: string): void { this.lines.push(`${this.s(now)} ${what}`); if (this.lines.length > MAX_LINES) this.lines.shift(); }

  rtt(ms: number): void { this.cell.rtt.push(ms); this.rtts.push(ms); if (this.rtts.length > 4000) this.rtts.shift(); }

  /** this phone's own loop: `ms` since the last time round */
  own(now: number, ms: number): void { if (ms > GAP_MS) this.stood = { ms, at: now }; }

  /** something numbered came: `tick` is the other phone's clock, one packet every `every` ticks */
  packet(now: number, tick: number, every: number): void {
    if (this.last) {
      const d = Math.max(0, tick - this.lastTick), ms = now - this.last;
      const n = Math.min(3000, Math.max(1, Math.round(d / every)));
      this.due += n; this.cell.due += n;
      if (ms > GAP_MS) {
        const why: GapWhy = now - this.stood.at < 1000 && this.stood.ms > ms * 0.5 ? 'this phone paused' : d * this.tickMs < ms * 0.5 ? 'other phone paused' : 'network';
        this.gaps.push({ at: now, ms, why });
        this.mark(now, `back after ${(ms / 1000).toFixed(1)} s silent: ${why}`);
        this.cell.silent += ms;
      }
    }
    this.got++; this.cell.got++;
    this.last = now; this.lastTick = Math.max(tick, this.lastTick);
    if (now - this.cellAt >= 10000) this.turn(now);
  }
  private turn(now: number): void {
    const c = this.cell, r = c.rtt.sort((a, b) => a - b);
    this.cells.push(this.say(c, r));
    if (this.cells.length > 180) this.cells.shift();
    this.cell = { rtt: [], got: 0, due: 0, silent: 0 }; this.cellAt = now;
  }
  private say(c: { got: number; due: number; silent: number }, r: number[]): string {
    return `${r.length ? Math.round(r[r.length >> 1]) : '-'}/${r.length ? Math.round(r[r.length - 1]) : '-'} ${c.due ? Math.round(100 * Math.max(0, 1 - c.got / c.due)) : 0}%${c.silent ? ` ${(c.silent / 1000).toFixed(1)}s` : ''}`;
  }

  way(now: number, route: string): void { if (route && route !== this.route) { this.route = route; this.mark(now, `route: ${route}`); } }

  summary(): object {
    const r = [...this.rtts].sort((a, b) => a - b), q = (f: number) => (r.length ? Math.round(r[Math.min(r.length - 1, Math.floor(f * r.length))]) : -1);
    let jit = 0;
    for (let i = 1; i < this.rtts.length; i++) jit += Math.abs(this.rtts[i] - this.rtts[i - 1]);
    const by = (w: GapWhy) => { const g = this.gaps.filter((x) => x.why === w); return g.length ? `${g.length}, longest ${(Math.max(...g.map((x) => x.ms)) / 1000).toFixed(1)} s, ${(g.reduce((a, x) => a + x.ms, 0) / 1000).toFixed(1)} s in all` : 'none'; };
    return {
      minutes: +((this.last - this.t0) / 60000).toFixed(1), pingMs: { best: q(0), usual: q(0.5), slowest5: q(0.95), worst: q(1) }, jitterMs: this.rtts.length > 1 ? Math.round(jit / (this.rtts.length - 1)) : 0,
      lostPct: this.due ? +(100 * Math.max(0, 1 - this.got / this.due)).toFixed(1) : 0,
      silences: { network: by('network'), otherPhone: by('other phone paused'), thisPhone: by('this phone paused') },
      route: this.route || 'unknown', what: this.lines, 'every 10 s (ping usual/worst, lost, silent)': this.cell.due ? [...this.cells, this.say(this.cell, [...this.cell.rtt].sort((a, b) => a - b))] : this.cells,
    };
  }
}

/** the last match with friends on this phone, one log a link (a host has one for each friend) */
export const netLog = {
  role: '' as '' | 'host' | 'guest',
  links: new Map<number, LinkLog>(),
  begin(role: 'host' | 'guest'): void { this.role = role; this.links = new Map(); },
  report(): object | null { return this.links.size ? { connection: 1, role: this.role, links: [...this.links.values()].map((l) => l.summary()) } : null; },
};
