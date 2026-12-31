import { shortfall } from '../debug/shortfall';

/**
 * On 30 Dec 2026 a scene that lost 67 frames a minute through WebGL on an iPhone 15 lost none for minutes while the chip
 * was asked after every picture whether it was done. This finds out in the game itself whether the asking cures it, and
 * how little of it is enough. The game plays by itself (the benchmark's route and fights) on High and goes through six
 * ways in turns, a few seconds each, in a mixed order, over and over. All six draw the same picture.
 */
export type AskId = 'now' | 'marker' | 'fifth' | 'few' | 'always' | 'awake';
export const ASKS: { id: AskId; what: string }[] = [
  { id: 'now', what: 'as the game is: the chip is never asked' },
  { id: 'marker', what: 'a marker after every picture, and never asked for' },
  { id: 'fifth', what: 'every fifth picture has a marker, asked for every few ms until it is reached (as the full check does)' },
  { id: 'few', what: 'every picture has one, asked for every few ms' },
  { id: 'always', what: 'every picture has one, asked for without a pause (as the test page does)' },
  { id: 'awake', what: 'no marker and no asking, but the page is kept as busy' },
];
/** cheapest first: which cure to take when several work */
const CHEAP: AskId[] = ['marker', 'fifth', 'few', 'always'];
export const ROUNDS = 5;
const SKIP_S = 1, LEAD_S = 12;
/** ms between two askings, and how long the page is kept busy when nothing is asked (about when the chip is done) */
const PAUSE = 3, AWAKE = 15;

type Gl = Pick<WebGL2RenderingContext, 'fenceSync' | 'flush' | 'getSyncParameter' | 'deleteSync' | 'SYNC_GPU_COMMANDS_COMPLETE' | 'SYNC_STATUS' | 'SIGNALED'>;

/** Puts a marker behind a picture and asks for it, in the way that is on. */
export class Asker {
  /** since they were last taken: askings, ms spent asking, ms the page was kept from resting, and when markers were reached (ms from the turn) */
  asks = 0; askMs = 0; awakeMs = 0; readonly done: number[] = [];
  private readonly ch = new MessageChannel();
  private sync: WebGLSync | null = null;
  private id: AskId = 'now';
  private n = 0; private turn = 0; private began = 0; private looping = false;
  constructor(private readonly gl: () => Gl) { this.ch.port1.onmessage = () => this.go(); }

  /** right after a picture was drawn. turn: when its turn to draw came */
  drawn(id: AskId, turn: number): void {
    const gl = this.gl();
    if (this.sync) { gl.deleteSync(this.sync); this.sync = null; }
    this.id = id; this.turn = turn; this.began = performance.now();
    if (id === 'now' || (id === 'fifth' && this.n++ % 5)) return;
    if (id !== 'awake') { this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); }
    if (id !== 'marker' && !this.looping) { this.looping = true; this.ch.port2.postMessage(0); }
  }
  stop(): void { if (this.sync) this.gl().deleteSync(this.sync); this.sync = null; this.id = 'now'; }

  private go(): void {
    this.looping = false;
    const t = performance.now(), still = this.id === 'awake' ? t - this.turn < AWAKE : this.waiting(t);
    if (!still) { if (this.id === 'always' || this.id === 'awake') this.awakeMs += Math.max(0, t - this.began); return; }
    this.looping = true;
    if (this.id === 'always' || this.id === 'awake') this.ch.port2.postMessage(0); else setTimeout(() => this.go(), PAUSE);
  }
  /** asks once; false when there is nothing left to wait for */
  private waiting(t: number): boolean {
    // (an asking left over from the way before finds a marker here that nobody is to ask for)
    if (!this.sync || this.id === 'marker') return false;
    const gl = this.gl(), there = gl.getSyncParameter(this.sync, gl.SYNC_STATUS) === gl.SIGNALED;
    this.asks++; this.askMs += performance.now() - t;
    if (!there) return true;
    this.done.push(t - this.turn); gl.deleteSync(this.sync); this.sync = null;
    return false;
  }
}

interface Hooks { gl(): Gl; /** puts the run at the start of a stretch, the same for every way of a round */ place(round: number): void }
interface Seen { dt: number[]; target: number[]; js: number[]; done: number[]; lost: number[]; asks: number; askMs: number; awakeMs: number }
export interface AskResult { id: AskId; what: string; lost: number; lostPerMinute: number; byRound: string; frames: number; seconds: number; [figures: string]: unknown }

const empty = (): Seen => ({ dt: [], target: [], js: [], done: [], lost: [], asks: 0, askMs: 0, awakeMs: 0 });

export class AskTest {
  running = false;
  private order: AskId[] = [];
  private at = 0;
  private t = 0;
  private restarts = 0;
  /** still in the seconds before the first stretch: guns and sounds are being unpacked, and an idle chip takes a moment to wake */
  private lead = false;
  private readonly leadS: number;
  private readonly seen = new Map<AskId, Seen>();
  private now = empty();
  private readonly asker: Asker;
  private onDone: (r: AskResult[], restarts: number) => void = () => {};

  constructor(private readonly h: Hooks, private readonly partS: number, asker?: Asker) { this.asker = asker ?? new Asker(h.gl); this.leadS = Math.min(LEAD_S, partS * 3); }
  get way(): AskId { return this.lead ? 'now' : this.order[this.at]; }
  get seconds(): number { return this.leadS + ASKS.length * ROUNDS * (this.partS + SKIP_S); }

  start(onDone: (r: AskResult[], restarts: number) => void): void {
    this.onDone = onDone; this.seen.clear(); this.order = []; this.restarts = 0;
    // every way once a round, each round in an order of its own, and never the same one twice in a row
    let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let r = 0; r < ROUNDS; r++) {
      const left = ASKS.map((a) => a.id);
      while (left.length) { let i = Math.floor(rand() * left.length); if (left.length > 1 && left[i] === this.order[this.order.length - 1]) i = (i + 1) % left.length; this.order.push(...left.splice(i, 1)); }
    }
    for (const a of ASKS) this.seen.set(a.id, empty());
    this.running = true; this.at = 0; this.lead = true; this.begin();
  }
  /** the phone was put away or something came over the game: this stretch counts for nothing and starts again */
  interrupted(): void { if (this.running) { this.restarts++; this.begin(); } }
  /** right after the game drew a picture */
  drawn(turn: number): void { this.asker.drawn(this.way, turn); }

  /** once a frame. dtMs: since the last one; targetMs: what it should have taken; jsMs: this frame's own code */
  frame(dtMs: number, targetMs: number, jsMs: number): void {
    const from = this.t; this.t += dtMs / 1000;
    if (this.lead) { if (this.t > this.leadS) { this.lead = false; this.begin(); } return; }
    // (a frame counts when all of it came after the first second: what was asked in it is then this way's)
    if (from > SKIP_S) {
      const s = this.now, a = this.asker; s.dt.push(dtMs); s.target.push(targetMs); s.js.push(jsMs);
      s.asks += a.asks; s.askMs += a.askMs; s.awakeMs += a.awakeMs; s.done.push(...a.done);
    }
    this.clear();
    if (this.t > SKIP_S + this.partS && this.now.dt.length) this.next();
  }
  private clear(): void { const a = this.asker; a.asks = a.askMs = a.awakeMs = 0; a.done.length = 0; }
  private begin(): void { this.t = 0; this.now = empty(); this.clear(); this.h.place(Math.floor(this.at / ASKS.length)); }
  private next(): void {
    const s = this.seen.get(this.way)!, p = this.now;
    s.lost.push(shortfall(p.dt, p.target, p.js).missed);
    s.dt.push(...p.dt); s.target.push(...p.target); s.js.push(...p.js); s.done.push(...p.done); s.asks += p.asks; s.askMs += p.askMs; s.awakeMs += p.awakeMs;
    if (++this.at < this.order.length) { this.begin(); return; }
    this.running = false; this.at = 0; this.asker.stop();
    this.onDone(ASKS.map((a) => this.sum(a.id, a.what)), this.restarts);
  }
  private sum(id: AskId, what: string): AskResult {
    const s = this.seen.get(id)!, lost = s.lost.reduce((a, b) => a + b, 0), ms = s.dt.reduce((a, b) => a + b, 0), n = Math.max(1, s.dt.length);
    const pct = (a: number[], p: number) => { if (!a.length) return -1; const x = [...a].sort((m, k) => m - k); return +x[Math.min(x.length - 1, Math.floor(x.length * p))].toFixed(1); };
    return { id, what, lost, lostPerMinute: ms ? +((60000 * lost) / ms).toFixed(1) : 0, byRound: s.lost.join(' '), frames: s.dt.length, seconds: +(ms / 1000).toFixed(1),
      'frameMs p95 p99 max': [pct(s.dt, 0.95), pct(s.dt, 0.99), pct(s.dt, 1)], 'codeMs p50 p95': [pct(s.js, 0.5), pct(s.js, 0.95)],
      'chipDoneMs p50 p95': [pct(s.done, 0.5), pct(s.done, 0.95)], asksPerFrame: +(s.asks / n).toFixed(1), askMsPerFrame: +(s.askMs / n).toFixed(2), keptBusyPct: ms ? Math.round((100 * s.awakeMs) / ms) : 0 };
  }
}

/** What the figures mean. Set before any phone ran it. */
export function decide(r: Pick<AskResult, 'id' | 'lostPerMinute'>[]): { answer: 'cheap cure' | 'costly cure' | 'no cure' | 'no answer'; take: AskId | ''; say: string } {
  const lost = (id: AskId) => r.find((x) => x.id === id)!.lostPerMinute, now = lost('now'), cured = (id: AskId) => lost(id) <= Math.max(10, now / 4);
  if (now < 40) return { answer: 'no answer', take: '', say: `The game as it is lost only ${Math.round(now)} frames a minute this time, so there was nothing to cure.` };
  // Safari can drop to half speed, for one in Low Power Mode, and then every way "loses" half its frames
  if (now > 600) return { answer: 'no answer', take: '', say: 'The screen ran at half speed, so this run says nothing. Turn Low Power Mode off and run it again.' };
  const take = CHEAP.find(cured);
  if (take && take !== 'always') return { answer: 'cheap cure', take, say: `Found a cheap cure: ${Math.round(lost(take))} frames lost a minute instead of ${Math.round(now)}, with the same picture.` };
  if (take || cured('awake')) return { answer: 'costly cure', take: take ?? 'awake', say: `Only keeping the phone busy all the time cures it: ${Math.round(lost(take ?? 'awake'))} frames lost a minute instead of ${Math.round(now)}. That costs battery and heat.` };
  return { answer: 'no cure', take: '', say: `Asking the chip doesn’t cure it: ${Math.round(now)} frames lost a minute as it is, and at best ${Math.round(Math.min(...CHEAP.map(lost)))} with it.` };
}
