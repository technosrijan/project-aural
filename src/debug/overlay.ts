import type { FrameStats } from './frameStats';

export interface OverlayInfo {
  renderScale: number; dpr: number; width: number; height: number;
  drawCalls: number; triangles: number; renderer: string; gpu: string;
  cpuMs: number; inputAgeMs: number; pointers: number;
  speed: number; grounded: boolean; accurate: boolean; pos: string;
  gyro: string; pxPerCm: string; build: string; standalone: boolean;
}

/** Text readout + frame-time graph. Text and graph redraw at 4 Hz. */
export class DebugOverlay {
  readonly el: HTMLDivElement;
  private readonly text: HTMLPreElement;
  private readonly graph: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private nextUpdate = 0;
  visible = true;

  constructor(private readonly stats: FrameStats) {
    this.el = document.createElement('div');
    this.el.id = 'debug';
    this.graph = document.createElement('canvas');
    this.graph.width = 240; this.graph.height = 60;
    this.g = this.graph.getContext('2d')!;
    this.text = document.createElement('pre');
    this.el.append(this.graph, this.text);
    document.body.appendChild(this.el);
  }

  setVisible(v: boolean): void { this.visible = v; this.el.style.display = v ? 'block' : 'none'; }

  /** True when the overlay is shown and due for its next 4 Hz refresh. */
  due(now: number): boolean { return this.visible && now >= this.nextUpdate; }

  update(now: number, info: OverlayInfo): void {
    if (!this.due(now)) return;
    this.nextUpdate = now + 250;
    const s = this.stats;
    s.summarize();
    const hz = 1000 / s.intervalMs;
    const mem = (performance as any).memory;
    const heap = mem ? (mem.usedJSHeapSize / 1048576).toFixed(1) + ' MB' : 'n/a in Safari';
    const lowPower = hz < 40 ? '  (about 30 Hz: Low Power Mode?)' : '';
    const gpuBound = info.cpuMs < s.intervalMs * 0.5 && s.p95 > s.intervalMs * 1.2 ? '  likely GPU-bound' : '';
    this.text.textContent =
      `fps ${s.fps.toFixed(1)}   rAF ${hz.toFixed(1)} Hz${lowPower}\n` +
      `frame p50 ${s.p50.toFixed(1)}  p95 ${s.p95.toFixed(1)}  p99 ${s.p99.toFixed(1)}  max ${s.max.toFixed(1)} ms\n` +
      `dropped ${s.dropped} / ${s.totalFrames}   cpu ${info.cpuMs.toFixed(2)} ms (p95 ${s.cpuP95.toFixed(2)})${gpuBound}\n` +
      `scale ${info.renderScale.toFixed(2)}  dpr ${info.dpr}  ${Math.round(info.width * info.renderScale)}x${Math.round(info.height * info.renderScale)}\n` +
      `draws ${info.drawCalls}  tris ${info.triangles}  heap ${heap}\n` +
      `${info.renderer}  ${info.gpu}\n` +
      `input age ${info.inputAgeMs < 0 ? '-' : info.inputAgeMs.toFixed(1) + ' ms'}  touches ${info.pointers}\n` +
      `speed ${info.speed.toFixed(2)} m/s  ${info.grounded ? 'ground' : 'air'}  ${info.accurate ? 'ACCURATE' : 'moving'}\n` +
      `pos ${info.pos}\n` +
      `gyro ${info.gyro}\n` +
      `px/cm ${info.pxPerCm}\n` +
      `${info.standalone ? 'home screen app' : 'browser tab'}  build ${info.build}`;
    this.drawGraph(s.intervalMs);
  }

  private drawGraph(intervalMs: number): void {
    const g = this.g, W = this.graph.width, H = this.graph.height, s = this.stats;
    const maxMs = 50;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 0, W, H);
    const y = (ms: number) => H - Math.min(1, ms / maxMs) * H;
    g.strokeStyle = 'rgba(120,220,140,0.7)';
    g.beginPath(); g.moveTo(0, y(intervalMs)); g.lineTo(W, y(intervalMs)); g.stroke();
    g.strokeStyle = 'rgba(240,120,100,0.7)';
    g.beginPath(); g.moveTo(0, y(intervalMs * 2)); g.lineTo(W, y(intervalMs * 2)); g.stroke();
    const n = Math.min(s.count, W);
    for (let i = 0; i < n; i++) {
      const d = s.at(s.count - n + i);
      g.fillStyle = d > intervalMs * 1.5 ? '#ff6a55' : '#e6e6e6';
      g.fillRect(W - n + i, y(d), 1, H - y(d));
    }
  }
}
