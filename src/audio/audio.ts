import { CATALOG, type ReloadSfx } from '../arsenal/catalog';
import { makeCrack, makeHandling, makeShot, type HandlingSfx } from './gunVoice';

/**
 * Raw Web Audio. iOS only lets audio start inside a tap, so unlock() runs from
 * the start screen's tap handler. audioSession "playback" makes sound play with
 * the ring/silent switch on (iOS 17+); the trade-off is that it pauses the
 * player's own music, which a shooter wants anyway.
 */
export class Audio {
  ctx: AudioContext | null = null;
  private shotBuf: AudioBuffer | null = null;
  private hitBuf: AudioBuffer | null = null;
  private headBuf: AudioBuffer | null = null;
  private killBuf: AudioBuffer | null = null;
  private clickBuf: AudioBuffer | null = null;
  private clackBuf: AudioBuffer | null = null;
  private hurtBuf: AudioBuffer | null = null;
  private stepBufs: AudioBuffer[] = [];
  private startBuf: AudioBuffer | null = null;
  private winBuf: AudioBuffer | null = null;
  private loseBuf: AudioBuffer | null = null;
  private buyBuf: AudioBuffer | null = null;
  private tickBuf: AudioBuffer | null = null;
  private whooshBuf: AudioBuffer | null = null;
  private hissBuf: AudioBuffer | null = null;
  private shieldBuf: AudioBuffer | null = null;
  private uiTap: AudioBuffer | null = null;
  private uiSelect: AudioBuffer | null = null;
  private uiConfirm: AudioBuffer | null = null;
  private uiWhoosh: AudioBuffer | null = null;
  private multiBuf: AudioBuffer | null = null;
  private heartBuf: AudioBuffer | null = null;
  private stepIdx = 0;
  /** per gun id: three takes of your own shot, each a little different, and one far take */
  private readonly gunTakes: AudioBuffer[][] = [];
  private readonly farTakes: AudioBuffer[] = [];
  private crackBuf: AudioBuffer | null = null;
  private readonly handling = new Map<HandlingSfx, AudioBuffer>();
  private prepQueue: number[] = [];
  private lastTake = -1;
  private verb: ConvolverNode | null = null;
  private verbSend: GainNode | null = null;
  private master: GainNode | null = null;
  private vol = 1;
  private uiVol = 1;
  /** Master and interface volume, 0..1 each (Settings > Audio). */
  setVolumes(master: number, ui: number): void {
    this.vol = Math.max(0, Math.min(1, master)); this.uiVol = Math.max(0, Math.min(1, ui));
    if (this.master) this.master.gain.value = 0.5 * this.vol;
  }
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
      this.master.gain.value = 0.5 * this.vol;
      // a fast compressor on everything: a spray's shots duck each other instead of piling into
      // clipping, which keeps every shot punchy
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 4;
      comp.attack.value = 0.002; comp.release.value = 0.12;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      // a short stone-courtyard reverb that your own shots are sent into
      this.verb = this.ctx.createConvolver();
      this.verb.buffer = this.makeRoom(this.ctx);
      this.verbSend = this.ctx.createGain();
      this.verbSend.gain.value = 0.32;
      this.verbSend.connect(this.verb); this.verb.connect(this.master);
      // the guns you start with now; the rest a gun at a time in the background
      this.prepareGun(0); this.prepareGun(1);
      this.shotBuf = this.gunTakes[0][0];
      this.crackBuf = makeCrack(this.ctx, 77);
      for (const k of ['magOut', 'magIn', 'tap', 'boltBack', 'boltFwd', 'rack', 'slide', 'pumpBack', 'pumpFwd', 'shellIn', 'dry', 'equip'] as HandlingSfx[]) {
        this.handling.set(k, makeHandling(this.ctx, k, 900 + k.length * 37 + k.charCodeAt(0)));
      }
      this.prepQueue = CATALOG.map((_, i) => i).filter((i) => !this.gunTakes[i]);
      this.prepNext();
      this.hitBuf = this.makeHit(this.ctx);
      this.headBuf = this.makeTone(this.ctx, [3150, 4725, 6300], 0.22, 0.06);
      this.killBuf = this.makeTone(this.ctx, [880, 1320, 1760], 0.22, 0.07);
      this.clickBuf = this.makeClick(this.ctx, 0.025, 4000, 3);
      this.clackBuf = this.makeClick(this.ctx, 0.06, 1400, 11);
      this.hurtBuf = this.makeGun(this.ctx, 0.18, 0.06, 55, 0.9, 17);
      for (let i = 0; i < 4; i++) this.stepBufs.push(this.makeStep(this.ctx, 1234 + i * 77));
      this.startBuf = this.makeChord(this.ctx, [392, 523.25, 659.25], 0.11, 0.5);
      this.winBuf = this.makeChord(this.ctx, [523.25, 659.25, 783.99, 1046.5], 0.12, 0.9);
      this.loseBuf = this.makeChord(this.ctx, [392, 311.13, 261.63], 0.16, 0.9);
      this.buyBuf = this.makeTone(this.ctx, [1760, 2637], 0.09, 0.03);
      this.tickBuf = this.makeTone(this.ctx, [1200], 0.05, 0.012);
      this.whooshBuf = this.makeNoise(this.ctx, 0.35, 0.02, 0.3, 0.12, 5);
      this.hissBuf = this.makeNoise(this.ctx, 1.6, 0.05, 1.1, 0.5, 9);
      this.shieldBuf = this.makeClick(this.ctx, 0.05, 2200, 21);
      // interface: a soft tick, a two-note select, a rising confirm, an air sweep for screens coming in
      this.uiTap = this.makeTone(this.ctx, [2400], 0.035, 0.008);
      this.uiSelect = this.makeChord(this.ctx, [1318.5, 1975.5], 0.035, 0.08);
      this.uiConfirm = this.makeChord(this.ctx, [659.25, 987.77, 1318.5], 0.05, 0.25);
      this.uiWhoosh = this.makeNoise(this.ctx, 0.45, 0.12, 0.3, 0.2, 13);
      this.multiBuf = this.makeChord(this.ctx, [1046.5, 1318.5, 1568, 2093], 0.04, 0.3);
      this.heartBuf = this.makeHeart(this.ctx);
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

  private play(buf: AudioBuffer | null, gain: number, pan = 0, rate = 1, at = 0, verb = 0, cut = 0): void {
    const c = this.ctx;
    if (!c || !buf || !this.master) return;
    const s = c.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = gain;
    if (cut > 0) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.4;
      s.connect(f); f.connect(g);
    } else s.connect(g);
    if (pan !== 0 && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p); p.connect(this.master);
    } else g.connect(this.master);
    if (verb > 0 && this.verbSend) {
      const v = c.createGain(); v.gain.value = verb;
      g.connect(v); v.connect(this.verbSend);
    }
    s.start(at > 0 ? c.currentTime + at : 0);
  }

  /** Builds a gun's sounds if they aren't built yet. */
  prepareGun(id: number): void {
    const c = this.ctx;
    if (!c || this.gunTakes[id] || !CATALOG[id]) return;
    const snd = CATALOG[id].sound;
    this.gunTakes[id] = [0, 1, 2].map((k) => makeShot(c, snd, 211 + id * 97 + k * 31));
    this.farTakes[id] = makeShot(c, snd, 503 + id * 13, true);
  }

  private worker: Worker | null = null;
  /** Builds the remaining guns' sounds in a worker, one gun at a time; nothing waits on it. */
  private prepNext(): void {
    const c = this.ctx;
    const id = this.prepQueue.shift();
    if (id === undefined || !c) { this.worker?.terminate(); this.worker = null; return; }
    if (this.gunTakes[id]) { this.prepNext(); return; }
    try {
      this.worker ??= new Worker(new URL('./gunVoiceWorker.ts', import.meta.url), { type: 'module', name: 'gun-sounds' });
    } catch { setTimeout(() => { this.prepareGun(id); this.prepNext(); }, 150); return; }
    const toBuf = (chans: Float32Array[]): AudioBuffer => {
      const b = c.createBuffer(chans.length, chans[0].length, c.sampleRate);
      chans.forEach((d, i) => b.copyToChannel(d as Float32Array<ArrayBuffer>, i));
      return b;
    };
    this.worker.onmessage = (e: MessageEvent<{ id: number; near: Float32Array[][]; far: Float32Array[] }>) => {
      if (!this.gunTakes[e.data.id]) {
        this.gunTakes[e.data.id] = e.data.near.map(toBuf);
        this.farTakes[e.data.id] = toBuf(e.data.far);
      }
      this.prepNext();
    };
    this.worker.onerror = () => { this.worker?.terminate(); this.worker = null; this.prepareGun(id); setTimeout(() => this.prepNext(), 150); };
    this.worker.postMessage({ id, sound: CATALOG[id].sound, sampleRate: c.sampleRate });
  }

  /** Your own shot. gun: gun id (arsenal/catalog.ts). */
  gun(gun: number): void {
    this.prepareGun(gun);
    const takes = this.gunTakes[gun] ?? this.gunTakes[0];
    if (!takes) return;
    // a random take, never the same one twice in a row
    let k = Math.floor(Math.random() * takes.length);
    if (k === this.lastTake) k = (k + 1) % takes.length;
    this.lastTake = k;
    const spec = CATALOG[gun];
    this.play(takes[k], spec?.slot === 1 ? 0.85 : 0.95, (Math.random() - 0.5) * 0.06, 0.98 + Math.random() * 0.04, 0, spec?.sound.quiet ? 0.5 : 1);
  }

  /**
   * Someone else's shot, dist metres away, pan -1..1. Close by you hear the gun itself;
   * further out the boom arrives late (sound travels 343 m/s) and, for supersonic guns,
   * the bullet's crack comes first.
   */
  gunAt(gun: number, dist: number, pan: number, cut = 0): void {
    const spec = CATALOG[gun], snd = spec?.sound;
    const quiet = snd?.quiet ? 0.45 : 1;
    const near = 1 / (1 + dist / 10);
    if (dist < 25) this.play(this.gunTakes[gun]?.[0] ?? null, 0.9 * near * quiet, pan * 0.8, 0.9, 0, 0, cut);
    if (snd && snd.crack > 0 && !snd.quiet && dist > 12) this.play(this.crackBuf, Math.min(0.5, 0.2 + dist / 150), pan * 0.5, 1);
    this.play(this.farTakes[gun] ?? null, Math.min(0.65, 0.25 + dist / 110) * quiet, pan * 0.6, 1, dist > 12 ? dist / 343 : 0, 0, cut);
  }

  /** Hit confirmation for your own shot. */
  hit(head: boolean): void { this.play(head ? this.headBuf : this.hitBuf, head ? 0.55 : 0.4); }
  kill(): void { this.play(this.killBuf, 0.5); }
  dry(): void { this.play(this.handling.get('dry') ?? this.clickBuf, 0.6, 0, 1); }
  /** The gun's own reload sounds (magazine out and in, bolt, pump), timed to the reload. */
  reload(gun: number, seconds: number): void {
    const list: [number, ReloadSfx][] = CATALOG[gun]?.sound.reload ?? [];
    for (const [at, kind] of list) this.play(this.handling.get(kind) ?? this.clackBuf, 0.6, 0.15, 0.97 + Math.random() * 0.06, Math.max(0, at * seconds));
  }
  /** A bolt gun worked after a shot: back, then home, timed to the gun's bolt animation. */
  bolt(gun: number): void {
    if (!CATALOG[gun]) return;
    this.play(this.handling.get('boltBack') ?? this.clackBuf, 0.55, 0.18, 0.98 + Math.random() * 0.04, 0.4);
    this.play(this.handling.get('boltFwd') ?? this.clackBuf, 0.6, 0.18, 0.98 + Math.random() * 0.04, 0.6);
  }
  swap(): void { this.play(this.handling.get('equip') ?? this.clackBuf, 0.45, 0.1, 1); }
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
    // your own steps stay under everyone else's: theirs are the ones that tell you something
    g.gain.value = 0.36 * loud;
    s.connect(g); g.connect(this.master);
    s.start();
  }

  /** Someone else's footstep, dist in metres, pan -1..1, cut: muffling (Hz). Heard out to about 22 m; teammates' are softer. */
  stepAt(dist: number, pan: number, loud: number, cut = 0, mate = false): void {
    if (dist > 22 || this.stepBufs.length === 0) return;
    const g = loud * (mate ? 0.45 : 1.1) * (1 - dist / 26) / (1 + dist / 8);
    this.stepIdx = (this.stepIdx + 1) % this.stepBufs.length;
    this.play(this.stepBufs[this.stepIdx], g, pan * 0.85, 0.85 + ((this.stepIdx * 31) % 13) / 100, 0, 0, cut);
  }
  roundStart(): void { this.play(this.startBuf, 0.45); }
  /** interface sounds: tap, select, confirm, a screen sweeping in */
  ui(kind: 'tap' | 'select' | 'confirm' | 'whoosh'): void {
    const u = this.uiVol;
    if (u <= 0) return;
    if (kind === 'tap') this.play(this.uiTap, 0.18 * u);
    else if (kind === 'select') this.play(this.uiSelect, 0.22 * u);
    else if (kind === 'confirm') this.play(this.uiConfirm, 0.3 * u);
    else this.play(this.uiWhoosh, 0.25 * u);
  }
  /** one heartbeat (low health) */
  heartbeat(gain: number): void { this.play(this.heartBuf, gain); }
  /** a kill streak callout: higher for each kill in the streak */
  streak(n: number): void { this.play(this.multiBuf, 0.35, 0, 1 + Math.min(4, n - 2) * 0.12); }
  roundEnd(won: boolean): void { this.play(won ? this.winBuf : this.loseBuf, 0.5); }
  buy(sell: boolean): void { this.play(this.buyBuf, 0.35, 0, sell ? 0.75 : 1); }
  /** Last ten seconds of the round. */
  clockTick(urgent: boolean): void { this.play(this.tickBuf, urgent ? 0.4 : 0.25, 0, urgent ? 1.3 : 1); }
  smokeThrow(pan = 0): void { this.play(this.whooshBuf, 0.5, pan, 1); }
  smokePop(dist: number, pan: number): void { this.play(this.hissBuf, 0.7 / (1 + dist / 12), pan * 0.7, 0.9); }
  /** your shot hit a shield */
  shield(): void { this.play(this.shieldBuf, 0.3, 0, 1.2); }

  /** A heartbeat: two low thumps, the second softer. */
  private makeHeart(c: AudioContext): AudioBuffer {
    const len = Math.floor(c.sampleRate * 0.5), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    const thump = (t: number, at: number, amp: number) => {
      const u = t - at;
      return u < 0 ? 0 : amp * Math.sin(2 * Math.PI * (48 + 30 * Math.exp(-u * 30)) * u) * Math.exp(-u * 18) * Math.min(1, u / 0.004);
    };
    for (let i = 0; i < len; i++) { const t = i / c.sampleRate; d[i] = thump(t, 0, 0.9) + thump(t, 0.17, 0.6); }
    return buf;
  }

  /** Sine chord, notes stepped in one after another, with a soft tail. */
  private makeChord(c: AudioContext, hz: number[], stepS: number, tail: number): AudioBuffer {
    const dur = stepS * hz.length + tail;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / c.sampleRate;
      let v = 0;
      for (let k = 0; k < hz.length; k++) {
        const st = k * stepS;
        if (t < st) continue;
        const u = t - st;
        v += (Math.sin(u * 2 * Math.PI * hz[k]) + 0.3 * Math.sin(u * 4 * Math.PI * hz[k])) * Math.exp(-u / (tail * 0.45)) * Math.min(1, u / 0.01);
      }
      d[i] = v * 0.22;
    }
    return buf;
  }

  /** Band of noise swelling in and out: a throw whoosh or a smoke hiss. */
  private makeNoise(c: AudioContext, dur: number, attack: number, decay: number, lpK: number, seed: number): AudioBuffer {
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = (seed / 4294967296) * 2 - 1;
      lp += (n - lp) * lpK;
      const t = i / c.sampleRate;
      const env = Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / (decay * 0.5));
      d[i] = lp * env * 1.4;
    }
    return buf;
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

  /** A small stone courtyard: dense early reflections, then a bright tail that darkens as it dies. */
  private makeRoom(c: AudioContext): AudioBuffer {
    const sr = c.sampleRate, len = Math.floor(sr * 0.9);
    const buf = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let sd = 4242 + ch * 101, lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        sd = (sd * 1664525 + 1013904223) >>> 0;
        const n = (sd / 4294967296) * 2 - 1;
        // the tail loses its top end over time, like air and plaster soaking it up
        const k = 0.6 * Math.exp(-t / 0.25) + 0.08;
        lp += (n - lp) * k;
        const pre = t < 0.012 ? 0 : 1;
        d[i] = lp * pre * Math.exp(-t / 0.22) * 0.5;
      }
      // a few discrete wall slaps
      const taps = ch === 0 ? [0.017, 0.031, 0.052, 0.079] : [0.021, 0.036, 0.047, 0.088];
      taps.forEach((tp, j) => { const i = Math.floor(tp * sr); if (i < len) d[i] += 0.55 / (j + 1); });
    }
    return buf;
  }

  /** Body hit: a short dull knock with a high tick on top, so it reads under gunfire. */
  private makeHit(c: AudioContext): AudioBuffer {
    const sr = c.sampleRate, len = Math.floor(sr * 0.07);
    const buf = c.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let sd = 5, lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      sd = (sd * 1664525 + 1013904223) >>> 0;
      lp += (((sd / 4294967296) * 2 - 1) - lp) * 0.3;
      const knock = (lp * 1.2 + Math.sin(t * 2 * Math.PI * 210) * 0.8) * Math.exp(-t / 0.014);
      const tick = Math.sin(t * 2 * Math.PI * 2300) * Math.exp(-t / 0.01) * 0.5;
      d[i] = (knock + tick) * Math.min(1, t / 0.0008) * 0.55;
    }
    return buf;
  }
}
