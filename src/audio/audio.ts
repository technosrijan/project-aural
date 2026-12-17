/**
 * Raw Web Audio. iOS only lets audio start inside a tap, so unlock() runs from
 * the start screen's tap handler. audioSession "playback" makes sound play with
 * the ring/silent switch on (iOS 17+); the trade-off is that it pauses the
 * player's own music, which a shooter wants anyway.
 */
export class Audio {
  ctx: AudioContext | null = null;
  private shotBuf: AudioBuffer | null = null;
  private stepBufs: AudioBuffer[] = [];
  private stepIdx = 0;
  private master: GainNode | null = null;
  sessionType = 'unset';

  unlock(): void {
    const nav = navigator as any;
    try {
      if (nav.audioSession) { nav.audioSession.type = 'playback'; this.sessionType = nav.audioSession.type; }
      else this.sessionType = 'not supported';
    } catch { this.sessionType = 'failed'; }
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.shotBuf = this.makeShot(this.ctx);
      for (let i = 0; i < 4; i++) this.stepBufs.push(this.makeStep(this.ctx, 1234 + i * 77));
    }
    // a silent one-sample buffer, started inside the gesture, unlocks output on older iOS
    const b = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
    const src = this.ctx.createBufferSource();
    src.buffer = b; src.connect(this.ctx.destination); src.start();
    void this.ctx.resume();
  }

  /** Resume after the app comes back from the background. */
  resume(): void { if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume(); }

  /** Placeholder shot: a short filtered noise burst, generated (no asset). */
  shot(): void {
    const c = this.ctx;
    if (!c || !this.shotBuf || !this.master) return;
    const s = c.createBufferSource();
    s.buffer = this.shotBuf;
    s.connect(this.master);
    s.start();
  }

  /** Footstep at loudness 0..1 (walk is quiet, sprint is loud). Four generated variations, rotated. */
  step(loud: number): void {
    const c = this.ctx;
    if (!c || !this.master || this.stepBufs.length === 0 || loud <= 0) return;
    const s = c.createBufferSource();
    s.buffer = this.stepBufs[this.stepIdx];
    this.stepIdx = (this.stepIdx + 1) % this.stepBufs.length;
    s.playbackRate.value = 0.92 + ((this.stepIdx * 37) % 17) / 100;
    const g = c.createGain();
    g.gain.value = 0.55 * loud;
    s.connect(g); g.connect(this.master);
    s.start();
  }

  /** A soft scuff: low-passed noise with a fast attack and a short thud underneath. */
  private makeStep(c: AudioContext, seed: number): AudioBuffer {
    const len = Math.floor(c.sampleRate * 0.11);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let lp = 0, lp2 = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = (seed / 4294967296) * 2 - 1;
      lp += (n - lp) * 0.22; lp2 += (lp - lp2) * 0.3;
      const t = i / c.sampleRate;
      const env = Math.min(1, t / 0.004) * Math.exp(-t / 0.028);
      const thud = Math.sin(t * 2 * Math.PI * 70) * Math.exp(-t / 0.02);
      d[i] = (lp2 * 1.6 + thud * 0.5) * env;
    }
    return buf;
  }

  private makeShot(c: AudioContext): AudioBuffer {
    const len = Math.floor(c.sampleRate * 0.09);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 99, lp = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = (seed / 4294967296) * 2 - 1;
      lp += (n - lp) * 0.35;
      const env = Math.exp(-i / (c.sampleRate * 0.018));
      const thump = Math.sin(i / c.sampleRate * 2 * Math.PI * 90) * Math.exp(-i / (c.sampleRate * 0.03));
      d[i] = (lp * 0.8 + thump * 0.6) * env;
    }
    return buf;
  }
}
