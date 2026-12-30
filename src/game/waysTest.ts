import { FrameProbe } from '../debug/frameProbe';
import { shortfall } from '../debug/shortfall';
import type { GameRenderer } from '../render/gameRenderer';

/**
 * Settles on the phone itself what costs frames. The game plays by itself (the benchmark's route and fights) and draws the
 * same stretch in several ways, a few seconds each, in a mixed order, over and over: so a phone getting warm, a busy
 * moment or a heavier street falls on every way alike. Two matches never compare like that.
 */
export interface Way { id: string; what: string; msaa: boolean; light?: boolean; samples?: number; edges?: boolean }
export const WAYS: Way[] = [
  { id: 'aa', what: 'anti-aliasing as it is, four samples a pixel', msaa: true },
  { id: 'edges', what: 'the new edges: no samples, each edge followed in the last step', msaa: false, edges: true },
  { id: 'aa2', what: 'two samples a pixel', msaa: true, samples: 2 },
  { id: 'aa2Edges', what: 'two samples a pixel, and the edges followed', msaa: true, samples: 2, edges: true },
  { id: 'offLight', what: 'no anti-aliasing with the lighter painting, as the switch in Settings does it', msaa: false, light: true },
];
export const ROUNDS = 5;
const SKIP_S = 1;
/** before the first stretch: guns and sounds are still being unpacked, and a chip that was idle takes a moment to wake */
const LEAD_S = 12;

interface Hooks {
  gfx: Pick<GameRenderer, 'renderer'>;
  /** draws with these numbers from now on; resolves when nothing is left to build for it */
  look(w: Way): Promise<void>;
  /** puts the run at the start of a stretch, the same for every way of a round */
  place(round: number): void;
}
interface Seen { dt: number[]; target: number[]; js: number[]; chip: number[]; lost: number[] }

export class WaysTest {
  running = false;
  private order: Way[] = [];
  private at = -1;
  private t = 0;
  private restarts = 0;
  /** still in the seconds before the first stretch */
  private lead = false;
  private readonly leadS: number;
  private n = 0;
  private readonly seen = new Map<string, Seen>();
  private now: Omit<Seen, 'lost'> = { dt: [], target: [], js: [], chip: [] };
  private readonly probe: FrameProbe;
  private onDone: (r: object[], restarts: number) => void = () => {};

  constructor(private readonly h: Hooks, private readonly partS: number, probe?: FrameProbe) {
    this.probe = probe ?? new FrameProbe(() => h.gfx.renderer.getContext() as WebGL2RenderingContext, () => {}, (ms) => { if (this.running) this.now.chip.push(ms); });
    this.leadS = Math.min(LEAD_S, partS * 3);
  }
  get way(): Way { return this.lead ? WAYS[0] : this.order[this.at]; }
  get seconds(): number { return this.leadS + WAYS.length * ROUNDS * (this.partS + SKIP_S); }

  start(onDone: (r: object[], restarts: number) => void): void {
    this.onDone = onDone; this.seen.clear(); this.order = []; this.restarts = 0;
    // every way once a round, each round in an order of its own, and never the same one twice in a row
    let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let r = 0; r < ROUNDS; r++) {
      const left = [...WAYS];
      while (left.length) { let i = Math.floor(rand() * left.length); if (left.length > 1 && left[i] === this.order[this.order.length - 1]) i = (i + 1) % left.length; this.order.push(...left.splice(i, 1)); }
    }
    for (const w of WAYS) this.seen.set(w.id, { dt: [], target: [], js: [], chip: [], lost: [] });
    this.running = true; this.at = 0; this.lead = true; this.begin();
  }

  /** the phone was put away or something came over the game: this stretch counts for nothing and starts again */
  interrupted(): void { if (this.running) { this.restarts++; this.begin(); } }

  /** right after the game drew a picture */
  drawn(): void {
    // (asking the chip costs a little, and hands the picture over at once too: only now and then)
    this.probe.drawn(this.t > SKIP_S && this.n++ % 20 === 0);
  }

  /** once a frame. dtMs: since the last one; targetMs: what it should have taken; jsMs: this frame's own code */
  frame(dtMs: number, targetMs: number, jsMs: number): void {
    this.t += dtMs / 1000;
    if (this.lead) { if (this.t > this.leadS) { this.lead = false; this.begin(); } return; }
    if (this.t > SKIP_S) { const s = this.now; s.dt.push(dtMs); s.target.push(targetMs); s.js.push(jsMs); }
    if (this.t > SKIP_S + this.partS) this.next();
  }

  private begin(): void {
    this.t = 0; this.now = { dt: [], target: [], js: [], chip: [] };
    void this.h.look(this.way); this.h.place(Math.floor(this.at / WAYS.length));
  }
  private next(): void {
    const s = this.seen.get(this.way.id)!, p = this.now;
    s.lost.push(shortfall(p.dt, p.target, p.js).missed);
    s.dt.push(...p.dt); s.target.push(...p.target); s.js.push(...p.js); s.chip.push(...p.chip);
    if (++this.at < this.order.length) { this.begin(); return; }
    this.running = false;
    this.onDone(WAYS.map((w) => this.sum(w)), this.restarts);
  }
  private sum(w: Way): object {
    const s = this.seen.get(w.id)!, lost = shortfall(s.dt, s.target, s.js), sec = s.dt.reduce((a, b) => a + b, 0) / 1000;
    const pct = (a: number[], p: number) => { if (!a.length) return -1; const x = [...a].sort((m, n) => m - n); return +x[Math.min(x.length - 1, Math.floor(x.length * p))].toFixed(1); };
    return { id: w.id, what: w.what, lost: lost.missed, lostPerMinute: sec ? +((60 * lost.missed) / sec).toFixed(1) : 0, byRound: s.lost.join(' '), typicalRound: [...s.lost].sort((a, b) => a - b)[s.lost.length >> 1], frames: s.dt.length, seconds: +sec.toFixed(1),
      'frameMs p95 p99 max': [pct(s.dt, 0.95), pct(s.dt, 0.99), pct(s.dt, 1)], 'chipMs p50 p95': [pct(s.chip, 0.5), pct(s.chip, 0.95)], 'codeMs p50 p95': [pct(s.js, 0.5), pct(s.js, 0.95)] };
  }
}
