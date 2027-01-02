/**
 * Which engine this phone draws with: WebGPU wherever it runs, WebGL otherwise or when the player picked it. Asked once, as
 * the game opens, before anything is built, so only the one that is used gets loaded.
 *
 * Phones differ, and nobody has tried them all, so what went wrong is written down. A page that is gone while WebGPU starts
 * begins on WebGL the next time and tries once more after that; twice in one version of the game, and it stays on WebGL
 * until a new version comes or the player picks WebGPU again.
 */
const KEY = 'aural:webgpu', TWICE = 2;
/** up: WebGPU is starting, or drawing in front of someone; the page takes it back when it is left in order */
interface Note { build: string; fails: number; why: string; up?: 'starting' | 'drawing' }
const blank = (build: string): Note => ({ build, fails: 0, why: '' });
export type Chip = { device: any };

export class Engine {
  private note: Note;
  /** why this start is on WebGL although the phone may have WebGPU */
  why = '';
  private since = 0;
  constructor(private readonly build: string, private readonly has = typeof navigator !== 'undefined' && 'gpu' in navigator) {
    let n: Note | null = null; try { n = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Note | null; } catch { /* private mode, or an older note */ }
    this.note = n && typeof n === 'object' && n.build === build ? { ...blank(build), ...n } : blank(build);
    const up = this.note.up; delete this.note.up;
    if (up) { this.note.fails++; this.note.why = up === 'starting' ? 'the page closed while it was starting' : 'the page closed while it was drawing'; }
    if (up === 'starting' || this.note.fails >= TWICE) this.why = this.note.why;
    if (up) this.keep();
  }
  private keep(): void { try { localStorage.setItem(KEY, JSON.stringify(this.note)); } catch { /* private mode */ } }
  /** the phone has it, and nothing speaks against it */
  get wanted(): boolean { return this.has && !this.why; }
  /** it has gone wrong too often in this version to be tried by itself */
  get given(): boolean { return this.note.fails >= TWICE; }
  /** the player picked it: whatever went wrong before, it is tried again */
  again(): void { this.note = blank(this.build); this.why = ''; this.keep(); }
  starting(): void { this.note.up = 'starting'; this.keep(); }
  drawing(now: number): void { this.note.up = 'drawing'; this.since = now; this.keep(); }
  /** the game is put away or closed, in order (a page that crashes never gets to say so) */
  put(away: boolean, now: number, drawing: boolean): void {
    if (away) { if (!this.note.up) return; if (this.note.up === 'drawing' && this.since && now - this.since > 60_000) this.note.fails = 0; delete this.note.up; } else if (drawing) { this.note.up = 'drawing'; this.since = now; } else return;
    this.keep();
  }
  /** it didn't start, or it stopped */
  failed(why: string): void { this.note.fails++; this.why = this.note.why = why; delete this.note.up; this.keep(); }
  /** back on WebGL because the player said so */
  left(): void { delete this.note.up; this.keep(); }

  /** The graphics chip, or null where there is none to be had (a browser can have the word and no chip behind it). */
  async ask(nav: any = (navigator as any).gpu, patience = 8000): Promise<Chip | null> {
    if (!nav) return null;
    const late = new Promise<null>((r) => setTimeout(() => r(null), patience));
    const go = (async () => {
      const adapter = await nav.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) throw new Error('no WebGPU chip');
      // (drawn by the processor: far slower than WebGL on the real chip)
      if (adapter.isFallbackAdapter || adapter.info?.isFallbackAdapter) throw new Error('WebGPU without a chip');
      const most = adapter.limits.maxTextureDimension2D; if (most < 4096) throw new Error('a WebGPU chip that is too small');
      return { device: await adapter.requestDevice({ requiredLimits: { maxTextureDimension2D: Math.min(8192, most) } }) };
    })();
    try { const c = await Promise.race([go, late]); if (!c) { this.failed('WebGPU didn’t answer'); void go.then((x) => x.device.destroy(), () => {}); } return c; } catch (e) { this.why = String((e as Error)?.message ?? e); return null; }
  }
}
