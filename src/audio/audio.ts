/**
 * Raw Web Audio. iOS only lets audio start inside a tap, so unlock() runs from
 * the start screen's tap handler. audioSession "playback" makes sound play with
 * the ring/silent switch on (iOS 17+); the trade-off is that it pauses the
 * player's own music, which a shooter wants anyway.
 */
export class Audio {
  ctx: AudioContext | null = null;
  private shotBuf: AudioBuffer | null = null;
  private pistolBuf: AudioBuffer | null = null;
  private farBuf: AudioBuffer | null = null;
  private hitBuf: AudioBuffer | null = null;
  private headBuf: AudioBuffer | null = null;
  private killBuf: AudioBuffer | null = null;
  private clickBuf: AudioBuffer | null = null;
  private clackBuf: AudioBuffer | null = null;
  private hurtBuf: AudioBuffer | null = null;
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
      this.pistolBuf = this.makeGun(this.ctx, 0.07, 0.012, 150, 0.45, 7);
      this.farBuf = this.makeGun(this.ctx, 0.22, 0.05, 60, 0.12, 31);
      this.hitBuf = this.makeTone(this.ctx, [2600], 0.035, 0.008);
      this.headBuf = this.makeTone(this.ctx, [3400, 5100], 0.07, 0.02);
      this.killBuf = this.makeTone(this.ctx, [880, 1320, 1760], 0.22, 0.07);
      this.clickBuf = this.makeClick(this.ctx, 0.025, 4000, 3);
      this.clackBuf = this.makeClick(this.ctx, 0.06, 1400, 11);
      this.hurtBuf = this.makeGun(this.ctx, 0.18, 0.06, 55, 0.9, 17);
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

  private play(buf: AudioBuffer | null, gain: number, pan = 0, rate = 1, at = 0): void {
    const c = this.ctx;
    if (!c || !buf || !this.master) return;
    const s = c.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = gain;
    s.connect(g);
    if (pan !== 0 && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p); p.connect(this.master);
    } else g.connect(this.master);
    s.start(at > 0 ? c.currentTime + at : 0);
  }

  /** Your own shot. slot 0 rifle, 1 pistol. */
  gun(slot: number): void { this.play(slot === 0 ? this.shotBuf : this.pistolBuf, slot === 0 ? 1 : 0.85, 0, 0.96 + Math.random() * 0.08); }

  /** Someone else's shot, dist in metres, pan -1..1 (left..right). Far shots are duller. */
  gunAt(slot: number, dist: number, pan: number): void {
    const near = 1 / (1 + dist / 10);
    if (dist < 25) this.play(slot === 0 ? this.shotBuf : this.pistolBuf, 0.9 * near, pan * 0.8, 0.9);
    this.play(this.farBuf, Math.min(0.6, 0.25 + dist / 120), pan * 0.6, 1);
  }

  /** Hit confirmation for your own shot. */
  hit(head: boolean): void { this.play(head ? this.headBuf : this.hitBuf, head ? 0.55 : 0.4); }
  kill(): void { this.play(this.killBuf, 0.5); }
  dry(): void { this.play(this.clickBuf, 0.6, 0, 1.4); }
  /** Magazine out, then in, timed to the reload. */
  reload(seconds: number): void {
    this.play(this.clickBuf, 0.5, 0.2, 0.8);
    this.play(this.clackBuf, 0.6, 0.2, 1, seconds * 0.55);
    this.play(this.clickBuf, 0.5, 0.2, 1.2, seconds * 0.9);
  }
  swap(): void { this.play(this.clackBuf, 0.35, 0.1, 1.5); }
  /** You were hit, pan toward the shooter. */
  hurt(pan: number): void { this.play(this.hurtBuf, 0.7, pan * 0.7, 1); }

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

  /** A gunshot: noise through a low-pass with a body thump. dur and decay in s. */
  private makeGun(c: AudioContext, dur: number, decay: number, thumpHz: number, bright: number, seed: number): AudioBuffer {
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = (seed / 4294967296) * 2 - 1;
      lp += (n - lp) * bright;
      const t = i / c.sampleRate;
      const env = Math.min(1, t / 0.001) * Math.exp(-t / decay);
      const thump = Math.sin(t * 2 * Math.PI * thumpHz) * Math.exp(-t / (decay * 1.6));
      d[i] = (lp * 0.9 + thump * 0.6) * env;
    }
    return buf;
  }

  /** A short bell-like tick from a few sine partials. */
  private makeTone(c: AudioContext, hz: number[], dur: number, decay: number): AudioBuffer {
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / c.sampleRate;
      let v = 0;
      for (let k = 0; k < hz.length; k++) {
        const start = k * 0.045 * (dur > 0.15 ? 1 : 0);
        if (t >= start) v += Math.sin((t - start) * 2 * Math.PI * hz[k]) * Math.exp(-(t - start) / decay);
      }
      d[i] = v * 0.5 * Math.min(1, t / 0.002);
    }
    return buf;
  }

  /** A metallic click: a ringing band of noise. */
  private makeClick(c: AudioContext, dur: number, hz: number, seed: number): AudioBuffer {
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let hp = 0, prev = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = (seed / 4294967296) * 2 - 1;
      hp = 0.7 * (hp + n - prev); prev = n;
      const t = i / c.sampleRate;
      const ring = Math.sin(t * 2 * Math.PI * hz) * 0.6;
      d[i] = (hp * 0.6 + ring) * Math.exp(-t / (dur * 0.25));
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
