/**
 * Keeps the sound on. A phone can stop a page's sound while the game goes on: a call or Siri, another app's sound, a trip
 * to the background, or a page that opened without a touch (a friend's link, or the switch to the host's map), where iOS
 * lets nothing play until a finger has tapped (a swipe or a long press isn't enough). Nothing tells the game to start it again, so this looks once a second
 * and at every touch, and asks; when asking doesn't help, a touch gets a whole new sound output.
 * It never asks while the page is hidden.
 */
export interface Line { readonly state: string; readonly currentTime: number }

/** events closer together than this are one tap, and each of them asks, since browsers differ in which one may start sound. On its own it asks after 1 s, 2 s, 4 s and so on, up to 10 */
const ONE_TAP = 700, LONGEST = 10_000;
/** how long sounds may wait for it to start before they are dropped: else all of them come at once when it is back */
const GRACE = 800;

export class Keeper {
  /** when the sound went off (ms), 0 while it is on */
  private offAt = 0;
  private askedAt = -1e9; private touchAskedAt = -1e9; private asks = 0;
  /** asks made at a touch since it went off, and the first of them */
  private touched = 0; private touchedAt = 0;
  private builtAt = -1e9; private builds = 0;
  /** an output that says it runs but whose clock stands still is off too */
  private clock = -1; private clockAt = 0; private still = 0;
  /** a new output counts as working once its clock has been seen to move */
  private moved = true;
  /** what happened, for the glitch report: kept for as long as the page is open, a few lines only */
  private readonly story: { at: number; what: string }[] = [];

  constructor(private readonly now: () => number, private readonly line: () => Line | null, private readonly hidden: () => boolean,
    private readonly ask: (touch: boolean) => void, private readonly rebuild: () => void, private readonly say: (what: string) => void) {}

  note(what: string): void { this.story.push({ at: this.now(), what }); if (this.story.length > 24) this.story.shift(); this.say(`sound: ${what}`); }
  /** oldest first, in seconds before now */
  lines(): string[] { const n = this.now(); return this.story.map((s) => `-${((n - s.at) / 1000).toFixed(1)} s  ${s.what}`); }

  /** whether a sound played now would be heard now */
  get on(): boolean { const l = this.line(); return !!l && this.still < 3 && (l.state === 'running' || (l.state !== 'closed' && this.now() - (this.offAt || this.askedAt) < GRACE)); }

  /** somebody else asked just now (the first tap of all) */
  asked(): void { this.askedAt = this.now(); }
  /** the page is in front again: whatever was tried before counts no more */
  fresh(): void { this.asks = 0; this.askedAt = -1e9; this.still = 0; this.clockAt = this.now(); this.check(false); }

  check(touch: boolean): void {
    const l = this.line(), t = this.now();
    if (!l) return;
    if (this.hidden()) { this.still = 0; this.clockAt = t; return; }
    if (l.currentTime !== this.clock || l.state !== 'running') { if (this.clock >= 0 && l.currentTime !== this.clock) this.moved = true; this.clock = l.currentTime; this.clockAt = t; this.still = 0; }
    else if (t - this.clockAt > 600) { this.clockAt = t; this.still++; }
    const stuck = this.still >= 3;
    if (l.state === 'running' && !stuck) {
      if (!this.moved) return;
      if (this.offAt) this.note(`back after ${((t - this.offAt) / 1000).toFixed(1)} s (asked ${this.asks}, new output ${this.builds})`);
      this.offAt = 0; this.asks = this.touched = this.builds = 0;
      return;
    }
    if (!this.offAt) { this.offAt = t; this.note(stuck ? 'off: says it runs, but stands still' : `off: ${l.state}`); }
    // a new output only at a touch, since one made without a touch may not play; and only when asking has not helped
    const hopeless = stuck || l.state === 'closed' || (this.touched >= 2 && t - this.touchedAt > 1500);
    if (touch && hopeless && t - this.builtAt > Math.min(30_000, 4000 * 2 ** this.builds)) {
      this.builtAt = t; this.builds++; this.touched = 0; this.still = 0; this.moved = false; this.clock = -1; this.clockAt = t;
      this.note('a new output');
      this.askedAt = t; this.rebuild();
      return;
    }
    if (stuck || l.state === 'closed') return;
    if (touch) {
      if (t - this.touchAskedAt >= ONE_TAP) { this.touchAskedAt = t; this.asks++; if (!this.touched++) this.touchedAt = t; }
    } else if (t - this.askedAt < Math.min(LONGEST, 1000 * 2 ** Math.max(0, this.asks - 1))) return;
    else this.asks++;
    this.askedAt = t;
    this.ask(touch);
  }
}
