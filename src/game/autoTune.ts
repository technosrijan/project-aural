/**
 * Locks the game to a frame rate the screen can show evenly and, with auto-adjust on, to one the phone can really hold.
 *
 * A web page can't set the screen's refresh rate, only leave refreshes out, so the rates on offer are whole
 * fractions of what the screen runs at: 120, 60, 40 and 30 on a 120 Hz screen, 60 and 30 on a 60 Hz one. Drawing
 * as fast as possible instead gives 50 frames a second on a 60 Hz screen as 1, 1, 2, 1, 1, 2 refreshes, which
 * looks worse than a lower rate held evenly.
 *
 * There is no way to ask the GPU how busy it is, so the evidence is how many frames were shown against how many
 * should have been, in windows of two seconds of play. Dynamic resolution (resolution.ts) answers first, within
 * a second. When it is at its floor and the phone falls short for most of the last half minute, one thing gives way:
 * first the graphics, and only then the frame rate, and never above what the player picked. Going back up needs a clean stretch and a calm moment, is tried
 * once a match, and waits twice as long after every time it fails, so a phone at its limit (or one slowly getting
 * warm) settles instead of going up and down.
 *
 * With auto-adjust off, which is how the game comes, none of that happens: the pick stays as it is.
 *
 * Power saving is not a slow phone. Low Power Mode halves an iPhone's screen to 30, which looks just like a phone that
 * draws every other frame too late, so before anything gives way the screen itself is timed. While it runs slower than
 * the phone has shown it can, nothing is judged and nothing learned, and the moment it is fast again so is the game.
 *
 * Pure numbers in, decisions out: no page, no clock, so tests play whole matches on made-up phones.
 */

import { LEVELS, type Graphics } from './graphics';

const LAST = LEVELS.length - 1;
/** more frames than 60 are only tried for with a picture at least this good */
const CRISP = 1;

const WINDOW_MS = 2000;
/** the share of frames that may be missing before a window counts as bad; a good one is well under it */
const BAD = 0.07, CLEAN = 0.035;
/** windows looked back over, how many of them must be bad before anything gives way, and before the next thing does */
const STRUGGLE = 15, FIRST = 12, NEXT = 5;
/** windows a look at the screen's speed counts for; twice as long each time it says the same */
const SURE = 2;
/** seconds of clean play before trying one step up; doubles with every failure, up to half an hour */
const CLIMB_S = 60, CLIMB_MAX_S = 1800;
/** windows a step up is on trial for */
const TRIAL = 10;

/** Refresh rates screens really have; a measured one is taken to the nearest if it is close. */
const SCREENS = [30, 40, 48, 60, 72, 80, 90, 96, 100, 120, 144, 165, 240];
export function snapHz(hz: number): number {
  let best = SCREENS[0];
  for (const s of SCREENS) if (Math.abs(Math.log(hz / s)) < Math.abs(Math.log(hz / best))) best = s;
  return Math.abs(hz / best - 1) < 0.09 ? best : Math.round(hz);
}

/** The even frame rates a screen can show, fastest first: every refresh, every other one, and so on, down to 30. */
export function ratesFor(refresh: number): number[] {
  const out: number[] = [];
  for (let k = 1; k <= 8 && (k === 1 || refresh / k >= 29.5); k++) out.push(Math.round(refresh / k));
  return out;
}

/** A first guess at the graphics from the GPU's name, so a slow phone doesn't spend its first match finding out. */
export function guessLevel(gpu: string): number {
  const adreno = /Adreno\D*(\d{3})/i.exec(gpu), mali = /Mali-([GT])(\d+)/i.exec(gpu);
  if (adreno) { const n = +adreno[1]; return n >= 730 ? 0 : n >= 640 ? 1 : n >= 610 ? 2 : 3; }
  if (mali) { const n = +mali[2]; return mali[1] === 'T' ? 3 : n >= 700 ? 0 : n >= 76 && n < 100 ? 1 : n >= 610 ? 1 : n >= 68 && n < 100 ? 2 : 3; }
  if (/Xclipse|Immortalis/i.test(gpu)) return /Xclipse 9[34]|Immortalis/i.test(gpu) ? 0 : 1;
  if (/PowerVR/i.test(gpu)) return 2;
  return 0;
}

/** What is kept from one start to the next. top: the fastest this screen has been seen to run; low: starts in a row it ran slower than that. */
export interface Saved { v: 2; gpu: string; build: string; level: number; fps: number; top: number; low: number; fails: Record<string, number>;
  /** the player's pick it was found under */
  pick?: string;
  /** what this phone got at first, which a reset goes back to */
  first?: { level: number; fps: number } }
export interface Choice {
  /** the auto-adjust switch: off, nothing here ever changes the pick */
  adjust: boolean;
  /** the graphics step the player picked (levelOf in graphics.ts) */
  level: number;
  /** the frame rate the player picked, 0 before there is one */
  fps: number;
}

export class AutoTune {
  /** what the screen runs at (Hz) */
  refresh = 60;
  /** frames a second the game is locked to */
  fps = 60;
  /** index into LEVELS */
  level = 0;
  /** the main loop should leave out a few refreshes, to see how fast the screen really is */
  wantProbe = false;
  /** set when the game itself, not drawing, takes most of the frame: lighter graphics won't help */
  busyCode = false;
  private choice: Choice = { adjust: true, level: 0, fps: 0 };
  private pick = '';
  /** found by a version that picked the graphics itself: as good as measured */
  known = false;
  /** what this phone got before anybody picked */
  first: { level: number; fps: number };
  /** the first guess at this phone's step */
  readonly guess: number;
  /** the rate the game is after: kept as it is while the screen runs slower to save power */
  private want: number;
  /** the fastest this screen has been seen to run (Hz), 0 before it has been timed; and how many starts in a row it ran slower */
  private top = 0;
  private low = 0;
  private counted = false;
  private fails: Record<string, number> = {};

  private t = 0; private shown = 0; private cpu = 0;
  private readonly recent: number[] = [];
  private clean = 0;
  private skip = 1;
  private climbed = false;
  /** windows for which the last look at the screen's own speed still counts, and for how many the next one will; and looks that told nothing */
  private sure = 0; private sureFor = SURE; private blind = 0;
  /** callbacks in a row faster than this screen was thought to run, and of the last ones, how many came at half its speed */
  private quick = 0; private halves = 0; private beats = 0; private quickMs = 0;
  /** steps down in this struggle so far */
  private steps = 0;
  private trial: { level: number; want: number; key: string; left: number; bad: number } | null = null;

  constructor(readonly gpu = '', readonly build = '', saved?: Saved | null, private readonly desktop = false) {
    this.level = this.guess = guessLevel(gpu);
    this.want = desktop ? 1000 : 60;
    // (saves of the first version could hold what a phone did in Low Power Mode as if it were the phone's best: left behind)
    if (saved && saved.v === 2 && saved.gpu === gpu) {
      this.level = Math.min(LAST, Math.max(-1, saved.level | 0));
      if (saved.fps >= 24) this.want = saved.fps;
      if (saved.top >= 50 && saved.top <= 400) this.refresh = this.top = saved.top;
      this.low = saved.low | 0;
      this.known = saved.pick === undefined;
      // a new version may draw differently, so what failed before may be tried again
      if (saved.build === build) this.fails = { ...saved.fails };
      this.pick = saved.pick ?? '';
    }
    this.first = saved?.gpu === gpu && saved.v === 2 && saved.first ? { ...saved.first } : { level: Math.max(0, this.level), fps: this.want };
    this.settle();
  }

  /** (a step up still on trial has not been earned) */
  save(): Saved { return { v: 2, gpu: this.gpu, build: this.build, level: this.trial?.level ?? this.level, fps: this.trial?.want ?? this.want, top: this.top, low: this.low, fails: { ...this.fails }, pick: this.pick, first: { ...this.first } }; }

  /**
   * The screen runs slower than this phone can: Low Power Mode, a battery saver, a hot phone. That is the phone's
   * doing and it ends, so nothing is judged by it and nothing learned from it. (Nobody sells a phone with a 30 Hz
   * screen, so one that says so is saving power even if it was never seen faster.)
   */
  get saving(): boolean { return this.refresh < this.best * 0.9; }

  choose(c: Choice): void {
    if (c.adjust === this.choice.adjust && c.level === this.choice.level && c.fps === this.choice.fps) return;
    this.choice = { ...c };
    // auto-adjust goes on from where it was with this very pick, and starts from the pick itself with any other
    const pick = `${c.level}/${c.fps}`;
    if (!c.adjust || pick !== this.pick) this.afresh(); else { this.level = Math.max(this.level, c.level); this.want = Math.min(this.want, c.fps); }
    this.pick = pick;
    this.settle(); this.forget();
  }

  /** the rates this screen can show, fastest first */
  get rates(): number[] { return ratesFor(this.refresh); }
  /** the screen at its best, whatever it runs at now (Hz), and the rates it can show then */
  get best(): number { return Math.max(this.top, 60); }
  get bestRates(): number[] { return ratesFor(this.best); }
  /** the screen has been timed */
  get timed(): boolean { return this.top > 0; }
  /** draw on every how many-th refresh */
  get every(): number { return Math.max(1, Math.round(this.refresh / this.fps)); }
  /** time between drawn frames (ms) */
  get targetMs(): number { return (1000 / this.refresh) * this.every; }
  /** a frame that took longer than this missed its refresh (ms) */
  get lateMs(): number { return this.targetMs + 500 / this.refresh; }
  get graphics(): Graphics { return LEVELS[Math.max(0, this.level)].g; }

  /** a rate this screen can show: the fastest that is no faster than `fps`, or its slowest */
  private under(fps: number): number { const r = this.rates; return r.find((x) => x <= fps + 1) ?? r[r.length - 1]; }
  /** the same, but rather a little faster than a lot slower: 60 becomes 90 on a 90 Hz screen, not 45 */
  private near(fps: number): number {
    const r = this.rates, u = this.under(fps), up = r[r.indexOf(u) - 1];
    return u <= fps * 0.8 && up ? up : u;
  }
  /** the rate that is after, on the screen as it runs now */
  private get own(): number { return this.rate(this.want); }
  /** what a picked frame rate comes to on this screen */
  rate(fps: number): number { return fps >= 58 ? this.near(fps) : this.under(fps); }
  private settle(): void { this.fps = this.own; }
  /** back to the player's pick or, before there is one, to the first guess */
  private afresh(): void {
    this.level = this.choice.fps ? this.choice.level : this.guess; this.want = this.choice.fps || (this.desktop ? 1000 : 60);
    this.fails = {}; this.trial = null;
  }

  /** What a probe, or the screen itself, says it runs at. True when that is news. */
  setRefresh(hz: number): boolean {
    this.wantProbe = false; this.looked();
    const was = this.refresh, r = snapHz(hz);
    if (!(r >= 20)) return false;
    const first = !this.top, top = Math.max(r, 60);
    if (first) this.top = top;
    else if (r > this.top * 1.1) {
      // faster than ever before, so all that was learned came from a phone saving power: from the start
      this.top = r; this.afresh();
    } else if (!this.counted) {
      // set to a slower screen for good (three starts running), not to save power for an evening
      this.low = r >= 50 && r < this.top * 0.9 ? this.low + 1 : 0;
      if (this.low >= 3) { this.top = r; this.low = 0; }
    }
    this.counted = true;
    if (r === was) return first;
    if (this.trial) { this.level = this.trial.level; this.want = this.trial.want; }
    this.refresh = r;
    this.settle(); this.forget();
    return true;
  }

  /** A look at the screen that told nothing (the phone was busy). After three it is taken at its word. */
  probeDone(): void { this.wantProbe = false; if (++this.blind >= 3) this.looked(); }
  private looked(): void { this.blind = 0; this.sure = this.sureFor; this.sureFor = Math.min(64, this.sureFor * 2); }
  /** The screen may run at another speed now (a new match, back from another app): the last look counts no more. */
  recheck(): void { this.sure = this.blind = 0; this.sureFor = SURE; }

  /**
   * Every callback, drawn on or not. No callback comes faster than the screen, so a run of quick ones is proof that it
   * runs faster than thought: power saving is over, and the game is back to what it was within half a second. A run of
   * them at half the speed is only a hint (a slow GPU can look like that), so then the screen is timed.
   * Returns true when the screen's speed is news.
   */
  beat(gapMs: number): boolean {
    const period = 1000 / this.refresh;
    if (gapMs > 2 && gapMs < period * 0.75) {
      this.quickMs += gapMs;
      if (++this.quick >= 24) { const hz = (1000 * this.quick) / this.quickMs; this.quick = this.quickMs = 0; return this.setRefresh(hz); }
    } else this.quick = this.quickMs = 0;
    if (Math.abs(gapMs / period - 2) < 0.3) this.halves++;
    if (++this.beats >= 30) {
      if (this.halves >= 27 && !this.sure) this.wantProbe = true;
      this.beats = this.halves = 0;
    }
    return false;
  }

  private forget(): void { this.t = this.shown = this.cpu = 0; this.recent.length = 0; this.clean = 0; this.skip = 1; this.trial = null; this.steps = 0; this.quick = this.quickMs = this.halves = this.beats = 0; }
  /** frames here say nothing about play (a menu, a stall): start the window again */
  pause(): void { this.t = this.shown = this.cpu = 0; }

  /**
   * One drawn frame of play. scale: the render scale it was drawn at; calm: nobody would mind a hitch now (you are
   * out, or it is the buy phase). Returns true when something about the picture or the rate changed.
   */
  frame(dtMs: number, cpuMs: number, scale: number, floor: number, calm: boolean): boolean {
    if (dtMs > 250) { this.pause(); return false; } // away, or a loading stall
    if (!this.choice.adjust) return false;
    this.t += dtMs; this.shown++; this.cpu += cpuMs;
    if (this.t < WINDOW_MS) return calm && this.climb();
    const missing = 1 - (this.shown * this.targetMs) / this.t, cpu = this.cpu / this.shown, secs = this.t / 1000;
    this.t = this.shown = this.cpu = 0;
    if (this.sure > 0) this.sure--;
    // the first window after a change is the change settling
    if (this.skip > 0) { this.skip--; return false; }
    // the phone is saving power: its frames say nothing about what it can do
    if (this.saving) return false;
    this.busyCode = cpu > this.targetMs * 0.75;
    const bad = missing > BAD;
    if (missing < CLEAN && scale > 0.97) this.clean += secs; else if (bad) this.clean = 0;
    if (this.trial) return this.judge(missing > (BAD + CLEAN) / 2);
    this.recent.push(missing);
    if (this.recent.length > STRUGGLE) this.recent.shift();
    if (!bad) { if (!this.recent.some((m) => m > BAD)) { this.recheck(); this.steps = 0; } return calm && this.climb(); }
    if (scale > floor + 0.005 && !this.busyCode) return false; // dynamic resolution still has room
    // one rough patch is not a slow phone: most of the last while has to have been like this (less for the next step of the same struggle)
    if (this.recent.filter((m) => m > BAD).length < (this.steps ? NEXT : FIRST)) return false;
    // slower than it should be, or is it the screen? That is looked at first
    if (!this.sure) { this.wantProbe = true; return false; }
    return this.stepDown();
  }

  private stepDown(): boolean {
    const r = this.rates, slowest = r[r.length - 1], own = this.own, was = this.key(this.level, this.fps);
    if (!this.busyCode && this.level < LAST) {
      this.level++;
    } else if (own > slowest) {
      this.want = this.fps = r[r.indexOf(own) + 1] ?? slowest;
      // there is more time for every frame now: some of the picture can come back
      if (!this.busyCode) this.level = Math.max(this.choice.level, this.level - 2);
    } else return false;
    this.fail(was);
    this.steps++;
    this.changed();
    return true;
  }

  private key(level: number, fps: number): string { return `${this.refresh}/${fps}/${level}`; }
  private fail(key: string): void { this.fails[key] = Math.min(6, (this.fails[key] ?? 0) + 1); }
  private changed(): void { this.recent.length = 0; this.clean = 0; this.skip = 1; this.t = this.shown = this.cpu = 0; }

  /** what a step up would be: the frame rate as far as 60 first, then the picture, then more frames than 60 */
  private next(): { level: number; fps: number } | null {
    const r = this.rates, most = this.choice.fps ? this.rate(this.choice.fps) : r[0], faster = this.own < most ? r[r.indexOf(this.own) - 1] ?? 0 : 0;
    if (faster && this.own < 58) return { level: this.level, fps: faster };
    // more than 60 only where the GPU is known to be a fast one: elsewhere the try itself would be a few seconds of stutter
    const crisp = this.level <= Math.max(CRISP, this.choice.level) && this.guess === 0;
    if (this.level > this.choice.level) {
      const up = { level: this.level - 1, fps: this.fps };
      // where the better picture didn't hold, more frames with the crisp one we have is still worth a try
      if (!faster || !crisp || !this.fails[this.key(up.level, up.fps)]) return up;
    }
    return faster && crisp ? { level: this.level, fps: faster } : null;
  }

  private climb(): boolean {
    if (this.climbed || this.saving || this.trial || this.clean < CLIMB_S) return false;
    const up = this.next();
    if (!up) return false;
    const key = this.key(up.level, up.fps);
    if (this.clean < Math.min(CLIMB_MAX_S, CLIMB_S * 2 ** (this.fails[key] ?? 0))) return false;
    this.trial = { level: this.level, want: this.want, key, left: TRIAL, bad: 0 };
    this.level = up.level;
    if (up.fps !== this.own) this.want = up.fps;
    this.settle();
    this.climbed = true;
    this.changed();
    return true;
  }

  private judge(bad: boolean): boolean {
    const t = this.trial!;
    if (bad) t.bad++;
    if (t.bad >= 2) {
      this.fail(t.key);
      this.level = t.level; this.want = t.want; this.settle();
      this.trial = null; this.changed();
      return true;
    }
    if (--t.left <= 0) { this.trial = null; delete this.fails[t.key]; }
    return false;
  }

  /** a new match: one step up may be tried again, and the clean stretch goes on counting */
  matchStart(): void { this.climbed = false; this.pause(); this.skip = 1; this.recheck(); if (this.saving) this.wantProbe = true; }

  /** In words for Settings: why what is drawn now isn't what was picked. Empty when it is. */
  say(): string {
    const most = this.choice.fps || Math.min(this.want, this.best);
    if (this.saving) return `Your phone is saving power, so its screen runs at ${this.refresh}. When that ends, Aural goes back to ${most} fps by itself.`;
    return this.choice.adjust && this.choice.fps && (this.level > this.choice.level || this.fps < this.rate(this.choice.fps)) ? 'Auto-adjust lowered this to keep play smooth.' : '';
  }
}

/**
 * Reads the screen's own refresh rate off refreshes the game drew nothing on. (With something drawn, a slow
 * phone's callbacks come as late as its frames, which is how it used to look like a 50 Hz screen.)
 */
export class RefreshMeter {
  private readonly gaps: number[] = [];
  private last = 0; private run = 0; private before = 0;

  /**
   * A callback came at `now`; `idle`: nothing was drawn on the one before. `probe`: a run of empty refreshes made
   * for this, `need` of them after the first; otherwise the ones a frame rate lock leaves out, which have to say
   * the same thing twice. Returns Hz once it is sure, else 0.
   */
  tick(now: number, idle: boolean, need: number, probe: boolean): number {
    const gap = now - this.last; this.last = now;
    if (!idle || gap > 100 || gap <= 0) { this.run = 0; if (probe) this.gaps.length = 0; return 0; }
    if (probe && ++this.run < 2) { this.gaps.length = 0; return 0; }
    this.gaps.push(gap);
    if (this.gaps.length < need) return 0;
    const s = this.gaps.splice(0).sort((a, b) => a - b), cut = Math.floor(s.length / 4), mid = s.slice(cut, s.length - cut);
    // refreshes come evenly; if these didn't, the phone was busy and they say nothing
    if (mid[mid.length - 1] > mid[0] * 1.45) return 0;
    const hz = snapHz((1000 * mid.length) / mid.reduce((a, b) => a + b, 0));
    const sure = probe || hz === this.before;
    this.before = hz;
    return sure ? hz : 0;
  }
  clear(): void { this.gaps.length = 0; this.run = 0; }
}

/** Leaves out refreshes: true when the refresh at `now` should be drawn. */
export function dueNow(now: number, lastDrawn: number, every: number, refresh: number): boolean {
  return every <= 1 || now - lastDrawn >= (1000 / refresh) * (every - 0.5);
}
