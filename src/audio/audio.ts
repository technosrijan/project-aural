/**
 * Raw Web Audio. iOS only lets audio start inside a tap, so unlock() runs from
 * the start screen's tap handler. audioSession "playback" makes sound play with
 * the ring/silent switch on (iOS 17+); the trade-off is that it pauses the
 * player's own music, which a shooter wants anyway.
 */
interface ShotDef {
  dur: number; level: number; drive: number;
  crack: number; crackS: number;
  body: number; bodyHz: number; bodyS: number;
  thump: number; thumpHi: number; thumpLo: number; thumpS: number;
  mech: number; mechAt: number;
  tail: number; tailS: number; tailLp: number;
  echo1: number; echo2: number; echoGain: number;
}

const RIFLE_SHOT: ShotDef = {
  dur: 0.55, level: 0.95, drive: 2.2,
  crack: 0.9, crackS: 0.0025,
  body: 1.6, bodyHz: 1150, bodyS: 0.03,
  thump: 1.1, thumpHi: 170, thumpLo: 48, thumpS: 0.06,
  mech: 0.18, mechAt: 0.045,
  tail: 1.1, tailS: 0.16, tailLp: 0.12,
  echo1: 0.071, echo2: 0.123, echoGain: 0.28,
};
const PISTOL_SHOT: ShotDef = {
  dur: 0.42, level: 0.85, drive: 2,
  crack: 1.1, crackS: 0.002,
  body: 1.3, bodyHz: 1700, bodyS: 0.022,
  thump: 0.7, thumpHi: 230, thumpLo: 80, thumpS: 0.04,
  mech: 0.25, mechAt: 0.03,
  tail: 0.8, tailS: 0.12, tailLp: 0.16,
  echo1: 0.064, echo2: 0.11, echoGain: 0.25,
};
const SMG_SHOT: ShotDef = {
  dur: 0.4, level: 0.8, drive: 2.4,
  crack: 0.8, crackS: 0.002,
  body: 1.4, bodyHz: 1500, bodyS: 0.02,
  thump: 0.7, thumpHi: 200, thumpLo: 70, thumpS: 0.04,
  mech: 0.22, mechAt: 0.028,
  tail: 0.8, tailS: 0.11, tailLp: 0.15,
  echo1: 0.06, echo2: 0.1, echoGain: 0.22,
};
const SHOTGUN_SHOT: ShotDef = {
  dur: 0.85, level: 1, drive: 2.6,
  crack: 0.7, crackS: 0.004,
  body: 1.9, bodyHz: 700, bodyS: 0.05,
  thump: 1.7, thumpHi: 120, thumpLo: 36, thumpS: 0.1,
  mech: 0.32, mechAt: 0.32,
  tail: 1.4, tailS: 0.24, tailLp: 0.09,
  echo1: 0.085, echo2: 0.15, echoGain: 0.32,
};
const SNIPER_SHOT: ShotDef = {
  dur: 1.1, level: 1, drive: 2.8,
  crack: 1.4, crackS: 0.003,
  body: 1.8, bodyHz: 900, bodyS: 0.05,
  thump: 1.8, thumpHi: 140, thumpLo: 32, thumpS: 0.12,
  mech: 0.3, mechAt: 0.55,
  tail: 1.6, tailS: 0.36, tailLp: 0.07,
  echo1: 0.11, echo2: 0.2, echoGain: 0.38,
};
/** someone else's shot far away: no crack, a dull boom and a long tail */
const FAR_SHOT: ShotDef = {
  dur: 0.9, level: 0.8, drive: 1.5,
  crack: 0, crackS: 0.002,
  body: 0.7, bodyHz: 420, bodyS: 0.05,
  thump: 0.9, thumpHi: 110, thumpLo: 40, thumpS: 0.09,
  mech: 0, mechAt: 0,
  tail: 1.3, tailS: 0.3, tailLp: 0.05,
  echo1: 0.19, echo2: 0.34, echoGain: 0.35,
};

/** A take of a shot with its tones nudged, so repeated shots differ like real ones do. */
function varyShot(o: ShotDef, seed: number): ShotDef {
  let sd = seed * 7 + 3;
  const r = () => { sd = (sd * 16807) % 2147483647; return (sd / 2147483647) * 2 - 1; };
  return {
    ...o,
    bodyHz: o.bodyHz * (1 + r() * 0.07),
    thumpHi: o.thumpHi * (1 + r() * 0.08),
    thumpLo: o.thumpLo * (1 + r() * 0.05),
    crack: o.crack * (1 + r() * 0.12),
    body: o.body * (1 + r() * 0.1),
    mechAt: o.mechAt * (1 + r() * 0.1),
    echo1: o.echo1 * (1 + r() * 0.1),
    echo2: o.echo2 * (1 + r() * 0.1),
  };
}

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
  private readonly rifleBufs: AudioBuffer[] = [];
  /** one sound per gun id beyond the rifle and pistol: smg, shotgun, sniper */
  private readonly gunBufs: (AudioBuffer | null)[] = [];
  private readonly gunTakes: AudioBuffer[][] = [];
  private lastTake = -1;
  private verb: ConvolverNode | null = null;
  private verbSend: GainNode | null = null;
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
      for (let i = 0; i < 3; i++) this.rifleBufs.push(this.makeGunshot(this.ctx, RIFLE_SHOT, 101 + i * 31));
      this.shotBuf = this.rifleBufs[0];
      this.pistolBuf = this.makeGunshot(this.ctx, PISTOL_SHOT, 7);
      this.farBuf = this.makeGunshot(this.ctx, FAR_SHOT, 31);
      this.gunBufs[0] = this.shotBuf; this.gunBufs[1] = this.pistolBuf;
      this.gunBufs[2] = this.makeGunshot(this.ctx, SMG_SHOT, 53);
      this.gunBufs[3] = this.makeGunshot(this.ctx, SHOTGUN_SHOT, 67);
      this.gunBufs[4] = this.makeGunshot(this.ctx, SNIPER_SHOT, 89);
      // four takes of each gun, each a little different, so a spray never sounds like a loop
      const defs = [RIFLE_SHOT, PISTOL_SHOT, SMG_SHOT, SHOTGUN_SHOT, SNIPER_SHOT];
      for (let g = 0; g < defs.length; g++) {
        const takes: AudioBuffer[] = [];
        for (let k = 0; k < 4; k++) takes.push(this.makeGunshot(this.ctx, varyShot(defs[g], g * 13 + k), 211 + g * 97 + k * 31));
        this.gunTakes[g] = takes;
      }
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

  private play(buf: AudioBuffer | null, gain: number, pan = 0, rate = 1, at = 0, verb = 0): void {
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
    if (verb > 0 && this.verbSend) {
      const v = c.createGain(); v.gain.value = verb;
      g.connect(v); v.connect(this.verbSend);
    }
    s.start(at > 0 ? c.currentTime + at : 0);
  }

  /** Your own shot. slot 0 rifle, 1 pistol. */
  /** Your own shot. gun: gun id (0 rifle, 1 pistol, 2 SMG, 3 shotgun, 4 sniper). */
  gun(gun: number): void {
    const takes = this.gunTakes[gun];
    let buf = this.gunBufs[gun] ?? this.pistolBuf;
    if (takes && takes.length) {
      // a random take, never the same one twice in a row
      let k = Math.floor(Math.random() * takes.length);
      if (k === this.lastTake) k = (k + 1) % takes.length;
      this.lastTake = k; buf = takes[k];
    }
    this.play(buf, gun === 1 ? 0.85 : 0.95, (Math.random() - 0.5) * 0.06, 0.98 + Math.random() * 0.04, 0, 1);
  }

  gunAt(slot: number, dist: number, pan: number): void {
    const near = 1 / (1 + dist / 10);
    if (dist < 25) this.play(this.gunBufs[slot] ?? this.pistolBuf, 0.9 * near, pan * 0.8, 0.9);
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

  /** Someone else's footstep, dist in metres, pan -1..1. Heard out to about 22 m. */
  stepAt(dist: number, pan: number, loud: number): void {
    if (dist > 22 || this.stepBufs.length === 0) return;
    const g = loud * 0.9 / (1 + dist / 5);
    this.stepIdx = (this.stepIdx + 1) % this.stepBufs.length;
    this.play(this.stepBufs[this.stepIdx], g, pan * 0.85, 0.85 + ((this.stepIdx * 31) % 13) / 100);
  }
  roundStart(): void { this.play(this.startBuf, 0.45); }
  /** interface sounds: tap, select, confirm, a screen sweeping in */
  ui(kind: 'tap' | 'select' | 'confirm' | 'whoosh'): void {
    if (kind === 'tap') this.play(this.uiTap, 0.18);
    else if (kind === 'select') this.play(this.uiSelect, 0.22);
    else if (kind === 'confirm') this.play(this.uiConfirm, 0.3);
    else this.play(this.uiWhoosh, 0.25);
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

  /**
   * A layered, stereo gunshot: a sharp crack, a band-passed body, a falling low
   * thump (soft-clipped), the action's metallic clack, then a short room tail
   * with two slap-back echoes off nearby walls. Generated, so no asset.
   */
  private makeGunshot(c: AudioContext, o: ShotDef, seed: number): AudioBuffer {
    const sr = c.sampleRate, len = Math.floor(sr * o.dur);
    const buf = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let sd = seed + ch * 7919;
      let b1 = 0, b2 = 0, tl = 0, tl2 = 0, hp = 0, prev = 0, phase = 0;
      // band-pass coefficients (state variable filter)
      const f = 2 * Math.sin(Math.PI * o.bodyHz / sr), q = 1 / 1.6;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        sd = (sd * 1664525 + 1013904223) >>> 0;
        const n = (sd / 4294967296) * 2 - 1;
        // crack: high-passed noise, a few ms
        hp = 0.85 * (hp + n - prev); prev = n;
        const crack = hp * Math.exp(-t / o.crackS) * o.crack;
        // body: band-passed noise
        b2 += f * b1; const hi = n - b2 - q * b1; b1 += f * hi;
        const body = b1 * Math.min(1, t / 0.0008) * Math.exp(-t / o.bodyS) * o.body;
        // thump: a sine falling from thumpHi to thumpLo
        const hz = o.thumpLo + (o.thumpHi - o.thumpLo) * Math.exp(-t / 0.018);
        phase += 2 * Math.PI * hz / sr;
        const thump = Math.sin(phase) * Math.min(1, t / 0.0015) * Math.exp(-t / o.thumpS) * o.thump;
        // the action cycling, a beat after the shot
        const mt = t - o.mechAt;
        const mech = mt > 0 ? Math.sin(mt * 2 * Math.PI * 3300) * Math.sin(mt * 2 * Math.PI * 5150) * Math.exp(-mt / 0.008) * o.mech : 0;
        // room tail: low-passed noise, plus two delayed copies of the body (slap-back)
        tl += (n - tl) * o.tailLp; tl2 += (tl - tl2) * o.tailLp;
        const tail = tl2 * Math.min(1, t / 0.01) * Math.exp(-t / o.tailS) * o.tail;
        d[i] = crack + body + thump + mech + tail;
      }
      // slap-back echoes, different per ear
      const e1 = Math.floor(sr * (o.echo1 + ch * 0.007)), e2 = Math.floor(sr * (o.echo2 - ch * 0.009));
      for (let i = len - 1; i >= 0; i--) {
        let v = d[i];
        if (i >= e1) v += d[i - e1] * o.echoGain;
        if (i >= e2) v += d[i - e2] * o.echoGain * 0.6;
        d[i] = v;
      }
      for (let i = 0; i < len; i++) d[i] = Math.tanh(d[i] * o.drive) / Math.tanh(o.drive) * o.level;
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
