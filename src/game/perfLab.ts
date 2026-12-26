import { MeshBasicMaterial } from 'three';
import type { GameRenderer } from '../render/gameRenderer';

/**
 * The full performance check: the same short run through the map again and again, each time with
 * one part of the picture left out, so the difference says what that part costs on this phone.
 *
 * Three numbers per part: how late frames are (the spread, and how many screen refreshes went by
 * without a new picture), how long the page takes to lay out, paint and hand over the picture after
 * the game's own code has finished, and how long the GPU takes to finish a frame.
 */
export interface LabPart { id: string; cost?: boolean; on(l: LabHooks): void; off(l: LabHooks): void }
export interface LabHooks { gfx: GameRenderer; hud(v: boolean): void; radar(v: boolean): void; agents(v: boolean): void; gun(v: boolean): void; look(level: number): void;
  /** the blind test's way 1 or 2 (game/way.ts), 0 for the one in use */
  way(n: number): void }

const none = () => {};
const flat = new MeshBasicMaterial({ color: 0x8090a0 });
const PARTS: LabPart[] = [
  { id: 'settle', on: none, off: none },
  { id: 'normal', on: none, off: none },
  { id: 'noHud', on: (l) => l.hud(false), off: (l) => l.hud(true) },
  { id: 'noRadar', on: (l) => l.radar(false), off: (l) => l.radar(true) },
  { id: 'noAgents', on: (l) => l.agents(false), off: (l) => l.agents(true) },
  { id: 'noGun', on: (l) => l.gun(false), off: (l) => l.gun(true) },
  { id: 'flatPaint', on: (l) => { l.gfx.scene.overrideMaterial = flat; }, off: (l) => { l.gfx.scene.overrideMaterial = null; } },
  { id: 'scale70', on: (l) => { l.gfx.forceScale = 0.7; }, off: (l) => { l.gfx.forceScale = 0; } },
  // the same run at the two best graphics levels, whatever this phone plays at (game/autoTune.ts)
  { id: 'asHigh', on: (l) => l.look(0), off: (l) => l.look(-1) },
  { id: 'asLighter', on: (l) => l.look(1), off: (l) => l.look(-1) },
  // both ways of the blind test: at the screen's own pace, then drawn over and over without waiting for the screen, which says what a picture really costs
  { id: 'way1', on: (l) => l.way(1), off: (l) => l.way(0) },
  { id: 'way2', on: (l) => l.way(2), off: (l) => l.way(0) },
  { id: 'cost1', cost: true, on: (l) => l.way(1), off: (l) => l.way(0) },
  { id: 'cost2', cost: true, on: (l) => l.way(2), off: (l) => l.way(0) },
];
const PART_S = Number(new URLSearchParams(location.search).get('part')) || 6, SKIP_S = 0.8;

interface CostResult { id: string; msPerPicture: number[]; times: number }
interface PartResult { id: string; frames: number; missed: number; p50: number; p90: number; p95: number; p99: number; late: number[]; js: number; js95: number; paint: number; paint95: number; gpu: number; gpu95: number; draws: number; tris: number }

const pct = (a: number[], p: number) => { if (!a.length) return -1; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1); };

export class PerfLab {
  running = false;
  private readonly parts = PARTS;
  private k = -1;
  private t = 0;
  private results: (PartResult | CostResult)[] = [];
  private costs: number[] = [];
  private dt: number[] = []; private js: number[] = []; private paint: number[] = []; private gpu: number[] = [];
  private readonly ch = new MessageChannel();
  private jsEnd = 0;
  private sync: WebGLSync | null = null;
  private syncAt = 0;
  private n = 0;

  constructor(private readonly l: LabHooks) {
    this.ch.port1.onmessage = (e) => (e.data === 1 ? this.afterPaint() : this.pollGpu());
  }

  /** onPart: called at the start of every part, to put the run back at its first step */
  start(onPart: () => void, onDone: (r: object[]) => void): void {
    this.onPart = onPart; this.onDone = onDone;
    this.results = [];
    this.running = true;
    this.k = -1;
    this.next();
  }
  private onPart: () => void = none;
  private onDone: (r: object[]) => void = none;

  private next(): void {
    if (this.k >= 0) {
      const p = this.parts[this.k];
      p.off(this.l);
      // (the middle one, and the quickest tenth)
      if (p.cost) this.results.push({ id: p.id, msPerPicture: [pct(this.costs, 0.5), pct(this.costs, 0.1)], times: this.costs.length });
      else if (p.id !== 'settle') this.results.push(this.summary(p.id));
    }
    this.k++;
    this.t = 0; this.dt = []; this.js = []; this.paint = []; this.gpu = []; this.costs = [];
    if (this.k < this.parts.length) { this.onPart(); this.parts[this.k].on(this.l); return; }
    this.running = false;
    this.onDone(this.results);
  }

  get label(): string { return `${this.k + 1} / ${PARTS.length}`; }

  /** once a frame, after drawing. dtMs: since the last frame; jsMs: this frame's own code */
  frame(dtMs: number, jsMs: number): void {
    this.t += dtMs / 1000;
    if (this.parts[this.k].cost) {
      if (this.t > SKIP_S) this.costs.push(this.l.gfx.timePicture(8));
      if (this.t > SKIP_S + PART_S * 0.6) this.next();
      return;
    }
    if (this.t > SKIP_S) {
      this.dt.push(dtMs); this.js.push(jsMs);
      this.jsEnd = performance.now();
      this.ch.port2.postMessage(1);
      // asking the GPU costs a little itself, so only some frames are asked
      if (this.n++ % 5 === 0 && !this.sync) {
        const gl = this.l.gfx.renderer.getContext() as WebGL2RenderingContext;
        this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        this.syncAt = this.jsEnd;
        this.ch.port2.postMessage(2);
      }
    }
    if (this.t > SKIP_S + PART_S) this.next();
  }

  private afterPaint(): void { if (this.running) this.paint.push(performance.now() - this.jsEnd); }

  private pollGpu(): void {
    if (!this.sync) return;
    const gl = this.l.gfx.renderer.getContext() as WebGL2RenderingContext;
    const t = performance.now() - this.syncAt;
    if (gl.getSyncParameter(this.sync, gl.SYNC_STATUS) === gl.SIGNALED || t > 120) {
      if (t <= 120) this.gpu.push(t);
      gl.deleteSync(this.sync); this.sync = null;
    } else setTimeout(() => this.ch.port2.postMessage(2), 0);
  }

  private summary(id: string): PartResult {
    const d = this.dt, sum = d.reduce((a, b) => a + b, 0), g = this.l.gfx;
    const T = 1000 / 60, inR = (a: number, b: number) => d.filter((x) => x >= a && x < b).length;
    return {
      id, frames: d.length, missed: Math.round(sum / T) - d.length,
      p50: pct(d, 0.5), p90: pct(d, 0.9), p95: pct(d, 0.95), p99: pct(d, 0.99),
      late: [inR(0, 15.5), inR(15.5, 18.5), inR(18.5, 21.5), inR(21.5, 25.5), inR(25.5, 34.5), inR(34.5, 1e9)],
      js: pct(this.js, 0.5), js95: pct(this.js, 0.95), paint: pct(this.paint, 0.5), paint95: pct(this.paint, 0.95),
      gpu: pct(this.gpu, 0.5), gpu95: pct(this.gpu, 0.95), draws: g.drawCalls, tris: g.triangles,
    };
  }
}
