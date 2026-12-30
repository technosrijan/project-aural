/**
 * How long a frame goes on after the game's own code has finished: the page's layout, paint and hand-over, and the
 * graphics chip. A page can't ask either directly. A message posted to itself arrives when the page is free again, and a
 * marker sent after the drawing says when the chip got that far; asking for the marker costs a little, so the caller says when.
 */
export class FrameProbe {
  private readonly ch = new MessageChannel();
  private end = 0;
  private sync: WebGLSync | null = null;
  private syncAt = 0;
  constructor(private readonly gl: () => WebGL2RenderingContext, private readonly onAfter: (ms: number) => void, private readonly onGpu: (ms: number) => void,
    /** another way to hear that the chip is done, while the game draws through WebGPU */ private readonly done: () => Promise<unknown> | null = () => null) {
    this.ch.port1.onmessage = (e) => (e.data === 1 ? this.onAfter(performance.now() - this.end) : this.poll());
  }

  /** right after a frame has been drawn */
  drawn(askChip: boolean): void {
    this.end = performance.now();
    this.ch.port2.postMessage(1);
    if (!askChip || this.sync) return;
    const other = this.done(), t0 = this.end; if (other) { void other.then(() => { const t = performance.now() - t0; if (t <= 120) this.onGpu(t); }, () => {}); return; }
    const gl = this.gl();
    this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    this.syncAt = this.end;
    this.ch.port2.postMessage(2);
  }

  private poll(): void {
    if (!this.sync) return;
    const gl = this.gl(), t = performance.now() - this.syncAt;
    if (gl.getSyncParameter(this.sync, gl.SYNC_STATUS) === gl.SIGNALED || t > 120) {
      if (t <= 120) this.onGpu(t);
      gl.deleteSync(this.sync); this.sync = null;
    } else setTimeout(() => this.ch.port2.postMessage(2), 0);
  }
}
