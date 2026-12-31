import { shortfall } from '../debug/shortfall';

/**
 * Which way of drawing uses more battery, WebGPU or WebGL? A page can read neither the battery, nor how warm the phone
 * is, nor how fast its chip is running, so the player types in the battery level: at the start, halfway and at the end.
 * In between the game plays the same fights by itself, the same minutes in the same order for both, on what is picked in
 * Settings. A half goes on until its level is typed in, however late that is, and is counted by the clock.
 *
 * WebGPU goes first, on the cooler phone. A warm phone uses a little more, so the order can only hide a difference
 * against WebGPU, never make one up.
 */
export type System = 'WebGPU' | 'WebGL';
export const ORDER: System[] = ['WebGPU', 'WebGL'];

interface Minute { dt: number[]; target: number[]; js: number[] }
export interface Half { drawnWith: System; from: number; to: number; minutes: number; percentPerHour: number; [figures: string]: unknown }
interface Hooks {
  /** draws this way from now on; false: it can't */
  use(system: System): Promise<boolean>;
  /** puts the fight at the start of its n-th minute */
  place(minute: number): void;
  /** the battery level, typed in; the game goes on until it is there. null: the test is called off */
  level(after: number): Promise<number | null>;
}

const newMinute = (): Minute => ({ dt: [], target: [], js: [] });
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);

export class BatteryTest {
  running = false;
  private ms = 0;
  private all: Minute[] = [];
  private due: (() => void) | null = null;
  /** how often the game was left, and for how long: that time counts for neither */
  private left = 0; private leftMs = 0; private leftAt = 0;

  constructor(private readonly h: Hooks, readonly minutes: number, private readonly now = () => performance.now()) {}

  /** null: called off, or WebGPU can't be used here */
  async run(): Promise<Half[] | null> {
    this.running = true; this.left = 0; const halves: Half[] = [];
    try {
      if (!await this.h.use(ORDER[0])) return null;
      let from = await this.h.level(0); if (from === null) return null;
      for (const [i, system] of ORDER.entries()) {
        if (i && !await this.h.use(system)) return null;
        this.ms = 0; this.leftMs = 0; this.all = [newMinute()]; this.h.place(0);
        const t0 = this.now(), was = this.left;
        await new Promise<void>((r) => { this.due = r; });
        const to = await this.h.level(i + 1); if (to === null) return null;
        halves.push(this.half(system, from, to, (this.now() - t0 - this.leftMs) / 60000, this.left - was)); from = to;
      }
      return halves;
    } finally { this.running = false; this.due = null; }
  }

  /** once a frame. dtMs: since the last one; targetMs: what it should have taken; jsMs: this frame's own code */
  frame(dtMs: number, targetMs: number, jsMs: number): void {
    if (!this.all.length) return;
    const m = this.all[this.all.length - 1]; m.dt.push(dtMs); m.target.push(targetMs); m.js.push(jsMs);
    this.ms += dtMs;
    if (this.ms >= this.all.length * 60000) { this.all.push(newMinute()); this.h.place(this.all.length - 1); }
    if (this.due && this.ms >= this.minutes * 60000) { const f = this.due; this.due = null; f(); }
  }
  away(): void { if (this.running && !this.leftAt) { this.leftAt = this.now(); this.left++; } }
  back(): void { if (this.leftAt) { this.leftMs += this.now() - this.leftAt; this.leftAt = 0; } }

  private half(drawnWith: System, from: number, to: number, minutes: number, left: number): Half {
    const long = this.all.filter((m) => m.dt.length > 60), whole = long.length ? long : this.all, lost = whole.map((m) => shortfall(m.dt, m.target, m.js).missed), js = whole.map((m) => mean(m.js));
    return { drawnWith, from, to, minutes: +minutes.toFixed(1), percentPerHour: +((60 * (from - to)) / Math.max(0.01, minutes)).toFixed(1), leftTheGame: left,
      fps: +(1000 / mean(whole.flatMap((m) => m.dt))).toFixed(1), lostPerMinute: +mean(lost).toFixed(1), codeMs: +mean(js).toFixed(2), codeMsByMinute: js.map((v) => v.toFixed(1)).join(' ') };
  }
}

/** What it means. Set before any phone ran it. The level only comes in whole percents, so each half can be off by nearly one. */
export function decide(halves: Half[]): { answer: 'more on WebGPU' | 'more on WebGL' | 'too close to tell'; say: string } {
  const [gpu, gl] = ORDER.map((o) => halves.find((x) => x.drawnWith === o)!), used = (x: Half) => x.from - x.to;
  // on the same time, so that a level typed in late changes nothing
  const apart = used(gpu) - used(gl) * (gpu.minutes / Math.max(0.01, gl.minutes)), say = `WebGPU used ${used(gpu)}% of the battery in ${Math.round(gpu.minutes)} minutes, WebGL ${used(gl)}% in ${Math.round(gl.minutes)}.`;
  if (Math.abs(apart) < 2) return { answer: 'too close to tell', say: `${say} That is too close to tell them apart.` };
  return { answer: apart > 0 ? 'more on WebGPU' : 'more on WebGL', say: `${say} So ${apart > 0 ? 'WebGPU' : 'WebGL'} does use more.` };
}
