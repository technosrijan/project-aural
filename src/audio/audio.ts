import { CATALOG, type ReloadSfx } from '../arsenal/catalog';
import { EVENT_SFX, type EventSfx } from './eventVoice';
import { mark } from '../debug/glitchLog';
import { Keeper } from './keeper';
import { makeCrack, makeHandling, makeShot, type HandlingSfx } from './gunVoice';
import { AMBIENCE_HZ, makeImpact, makeRoom, makeStep, makeWhiz, roomLevel, type SurfaceKind } from './worldVoice';

/** Where a sound comes from as you face: pan -1 (left) .. 1 (right), front -1 (behind you) .. 1 (ahead). */
export interface Dir { pan: number; front: number }

/**
 * Raw Web Audio. iOS only lets audio start inside a tap, so unlock() runs from
 * the start screen's tap handler. audioSession "playback" makes sound play with
 * the ring/silent switch on (iOS 17+); the trade-off is that it pauses the
 * player's own music, which a shooter wants anyway.
 */
export class Audio {
  ctx: AudioContext | null = null;
  private hitBuf: AudioBuffer | null = null;
  private headBuf: AudioBuffer | null = null;
  private killBuf: AudioBuffer | null = null;
  private clickBuf: AudioBuffer | null = null;
  private clackBuf: AudioBuffer | null = null;
  private hurtBuf: AudioBuffer | null = null;
  /** four takes of a footstep per kind of ground, and three of a bullet strike per kind of surface */
  private stepBufs: AudioBuffer[][] = [];
  private hitWorld: AudioBuffer[][] = [];
  private whizBufs: AudioBuffer[] = [];
  private strikes = 0; private strikesAt = 0;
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
  /** everything but a kill goes through here, so that a kill can push the rest down for a tenth of a second */
  private bus: GainNode | null = null;
  private vol = 1;
  private uiVol = 1;
  private map = 'piazza';
  private loop: AudioBuffer | null = null;
  private ambient: GainNode | null = null;
  private ambientOn = true; private ambientPlay = false;
  /** true: sounds are placed all round your head (for headphones); false: just left and right */
  private around = false;
  /** Background sound of the map, and whether sounds are placed round your head (Settings > Audio). */
  setWorld(ambient: boolean, around: boolean): void { this.ambientOn = ambient; this.around = around; this.fadeAmbient(); }
  /** The map being played: its own echo and background. Before unlock() is fine. */
  setMap(map: string): void { this.map = map; }
  /** The background plays in a match and stays out of the menus. */
  setPlaying(on: boolean): void { if (on === this.ambientPlay) return; this.ambientPlay = on; this.fadeAmbient(); }
  private fadeAmbient(): void {
    const c = this.ctx, g = this.ambient;
    if (c && g) g.gain.setTargetAtTime(this.ambientOn && this.ambientPlay ? 0.5 : 0, c.currentTime, 0.7);
  }
  private startAmbient(): void {
    const c = this.ctx;
    if (!c || !this.loop || !this.master || this.ambient) return;
    this.ambient = c.createGain(); this.ambient.gain.value = 0; this.ambient.connect(this.bus!);
    // the loop twice, at two speeds, so it never lines up the same way
    for (const [rate, gain] of [[1, 1], [0.81, 0.6]]) {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = this.loop; s.loop = true; s.playbackRate.value = rate; g.gain.value = gain;
      s.connect(g); g.connect(this.ambient); s.start(0, rate === 1 ? 0 : 5);
    }
    this.fadeAmbient();
  }
  /** Master and interface volume, 0..1 each (Settings > Audio). */
  setVolumes(master: number, ui: number): void {
    this.vol = Math.max(0, Math.min(1, master)); this.uiVol = Math.max(0, Math.min(1, ui));
    if (this.master) this.master.gain.value = 0.5 * this.vol;
  }
  sessionType = 'unset';

  /** keeps it on through whatever cuts it (keeper.ts) */
  private readonly keeper = new Keeper(() => performance.now(), () => this.ctx, () => document.hidden, (touch) => this.ask(touch), () => this.renew(), mark);
  /** Once a second, and at every touch (the only time iOS lets sound begin): is it still on? */
  check(touch: boolean): void { if (touch || !this.resting) this.keeper.check(touch); }
  /** for the glitch report */
  report(): object {
    const c = this.ctx, s = (navigator as any).audioSession;
    return { state: c?.state ?? 'none', clock: c ? +c.currentTime.toFixed(1) : 0, rate: c?.sampleRate, session: this.sessionType, sessionState: s?.state, resting: this.resting, volume: this.vol, log: this.keeper.lines() };
  }

  private ask(touch: boolean): void {
    const c = this.ctx; if (!c) return;
    try {
      if (touch) {
        this.session();
        // a silent one-sample buffer, started inside the gesture, unlocks output on older iOS
        const src = c.createBufferSource();
        src.buffer = c.createBuffer(1, 1, c.sampleRate); src.connect(c.destination); src.start();
      }
      c.resume().catch(() => undefined);
    } catch { /* closed: a new one is made at the next touch */ }
  }
  private session(): void {
    const nav = navigator as any;
    try {
      if (nav.audioSession) { nav.audioSession.type = 'playback'; this.sessionType = nav.audioSession.type; }
      else this.sessionType = 'not supported';
    } catch { this.sessionType = 'failed'; }
  }

  /** The old output is beyond waking: a new one, with everything already made for it (buffers belong to no output). */
  private renew(): void {
    const old = this.ctx;
    if (old) { old.onstatechange = null; try { old.close().catch(() => undefined); } catch { /* closed already */ } }
    this.pending.clear(); this.ambient = null; this.resting = false; this.over = false;
    this.session();
    try { if (!this.plug()) return; } catch { return; } // (the phone has none to give just now: the keeper tries again)
    this.startAmbient(); this.ask(true);
  }

  private room: AudioBuffer | null = null;
  /** The output and what every sound runs through on its way there. False: this browser has none. */
  private plug(): boolean {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return false;
    const ctx: AudioContext = this.ctx = new AC({ latencyHint: 'interactive' });
    ctx.onstatechange = () => { this.keeper.note(ctx.state); this.check(false); };
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5 * this.vol;
    // a fast compressor on everything: a spray's shots duck each other instead of piling into
    // clipping, which keeps every shot punchy
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 4;
    comp.attack.value = 0.002; comp.release.value = 0.12;
    this.master.connect(comp); comp.connect(this.ctx.destination); this.out = comp;
    this.bus = this.ctx.createGain(); this.bus.connect(this.master);
    // the map's own echo, which shots and hits are sent into
    this.verb = this.ctx.createConvolver();
    // (an echo only fits an output of its own rate, and headphones can change that)
    if (this.room?.sampleRate !== this.ctx.sampleRate) this.room = makeRoom(this.ctx, this.map);
    this.verb.buffer = this.room;
    this.verbSend = this.ctx.createGain();
    this.verbSend.gain.value = 0.34 * roomLevel(this.map);
    this.verbSend.connect(this.verb); this.verb.connect(this.master);
    return true;
  }

  unlock(): void {
    this.session();
    if (!this.ctx) {
      if (!this.plug() || !this.ctx) return;
      // the guns you start with now; the rest a gun at a time in the background
      this.prepareGun(0); this.prepareGun(1);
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
      for (let k = 0; k < 5; k++) {
        this.stepBufs.push([0, 1, 2, 3].map((i) => makeStep(this.ctx!, k as SurfaceKind, 1234 + i * 77 + k * 13)));
        this.hitWorld.push([0, 1, 2].map((i) => makeImpact(this.ctx!, k as SurfaceKind, 55 + i * 31 + k * 7)));
      }
      this.whizBufs = [0, 1, 2].map((i) => makeWhiz(this.ctx!, 71 + i * 19));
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
      this.heartBuf = this.makeHeart(this.ctx);
    }
    this.wake(); this.ask(true); this.keeper.asked();
  }

  /** Resume after the app comes back from the background. */
  resume(): void { this.wake(); this.keeper.fresh(); }

  /**
   * Nothing to hear for now (a lobby nobody touches, the app put away): what the sounds run through is unplugged, so none
   * of it is worked out. The context itself is left on: suspending it can stop a page dead in some builds of WebKit.
   */
  rest(): void { if (this.resting || !this.out) return; this.resting = true; this.out.disconnect(); }
  wake(): void { if (!this.resting) return; this.resting = false; this.out!.connect(this.ctx!.destination); }
  private resting = false; private out: AudioNode | null = null;

  private play(buf: AudioBuffer | null, gain: number, pan = 0, rate = 1, at = 0, verb = 0, cut = 0, front = 2): void {
    const c = this.ctx;
    // (with the sound cut off nothing is kept for later: all of it would come at once when it is back)
    if (!c || !buf || !this.master || !this.bus || !this.keeper.on) return;
    this.wake();
    const to = this.over ? this.master : this.bus;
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
    if (front <= 1 && this.around && c.createPanner) {
      // round your head: the browser's own model of how a head and ears colour a sound by where it is
      const p = c.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.refDistance = 1; p.rolloffFactor = 0;
      p.positionX.value = pan; p.positionY.value = 0; p.positionZ.value = -front;
      g.connect(p); p.connect(to);
    } else if (pan !== 0 && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p); p.connect(to);
    } else g.connect(to);
    if (verb > 0 && this.verbSend) {
      const v = c.createGain(); v.gain.value = verb;
      g.connect(v); v.connect(this.verbSend);
    }
    s.start(at > 0 ? c.currentTime + at : 0);
    // what is still to come or runs on for a while can be called off when you leave the match
    if (at > 0.02 || buf.duration > 0.9) { this.pending.add(s); s.onended = () => { this.pending.delete(s); }; }
  }
  private readonly pending = new Set<AudioBufferSourceNode>();
  /** You left the match: a reload halfway, a round's jingle, a blast rolling in, none of it follows you out. */
  hush(): void { for (const s of this.pending) { s.onended = null; try { s.stop(); } catch { /* not started yet, or over */ } } this.pending.clear(); }

  /** Builds a gun's sounds if they aren't built yet. */
  prepareGun(id: number): void {
    const c = this.ctx;
    if (!c || this.gunTakes[id] || !CATALOG[id]) return;
    const snd = CATALOG[id].sound;
    this.gunTakes[id] = [0, 1, 2].map((k) => makeShot(c, snd, 211 + id * 97 + k * 31));
    this.farTakes[id] = makeShot(c, snd, 503 + id * 13, true);
  }

  private worker: Worker | null = null;
  private loopAsked = false;
  /** the sounds of a round (eventVoice.ts), filled in as the worker makes them */
  private readonly events = new Map<EventSfx, AudioBuffer>();
  private event(k: EventSfx, gain: number, pan = 0, rate = 1, delay = 0, wet = 0.2, cut = 0, front = 2): boolean {
    const b = this.events.get(k); if (!b) return false;
    this.play(b, gain, pan, rate, delay, wet, cut, front); return true;
  }
  /** Builds the remaining guns' sounds in a worker, one gun at a time; nothing waits on it. */
  private prepNext(): void {
    const c = this.ctx;
    // the map's background first, then the guns
    let id = -1;
    if (this.loopAsked) {
      const q = this.prepQueue.shift();
      if (q === undefined || !c) { this.worker?.terminate(); this.worker = null; return; }
      if (this.gunTakes[q]) { this.prepNext(); return; }
      id = q;
    } else if (!c) return;
    this.loopAsked = true;
    try {
      this.worker ??= new Worker(new URL('./gunVoiceWorker.ts', import.meta.url), { type: 'module', name: 'gun-sounds' });
    } catch { this.eventsHere(); setTimeout(() => { if (id >= 0) this.prepareGun(id); this.prepNext(); }, 150); return; }
    const rate = c.sampleRate;
    const toBuf = (chans: Float32Array[]): AudioBuffer => {
      const b = (this.ctx ?? c).createBuffer(chans.length, chans[0].length, rate);
      chans.forEach((d, i) => b.copyToChannel(d as Float32Array<ArrayBuffer>, i));
      return b;
    };
    this.worker.onmessage = (e: MessageEvent<{ id: number; near: Float32Array[][]; far: Float32Array[] } | { loop: Float32Array[] } | { event: EventSfx; d: Float32Array[] }>) => {
      if ('event' in e.data) { this.events.set(e.data.event, toBuf(e.data.d)); return; }
      if ('loop' in e.data) {
        const l = e.data.loop, b = (this.ctx ?? c).createBuffer(2, l[0].length, AMBIENCE_HZ);
        l.forEach((d, i) => b.copyToChannel(d as Float32Array<ArrayBuffer>, i));
        this.loop = b; this.startAmbient();
      } else if (!this.gunTakes[e.data.id]) {
        this.gunTakes[e.data.id] = e.data.near.map(toBuf);
        this.farTakes[e.data.id] = toBuf(e.data.far);
      }
      this.prepNext();
    };
    this.worker.onerror = () => { this.worker?.terminate(); this.worker = null; this.loopAsked = true; this.eventsHere(); if (id >= 0) this.prepareGun(id); setTimeout(() => this.prepNext(), 150); };
    if (id < 0) this.worker.postMessage({ events: true, sampleRate: c.sampleRate });
    this.worker.postMessage(id < 0 ? { ambience: this.map } : { id, sound: CATALOG[id].sound, sampleRate: c.sampleRate });
  }

  /** Without a worker the round's sounds are made here, one every so often. */
  private eventsHere(): void {
    const k = (Object.keys(EVENT_SFX) as EventSfx[]).find((q) => !this.events.has(q)), c = this.ctx;
    if (!k || !c) return;
    this.events.set(k, EVENT_SFX[k](c)); setTimeout(() => this.eventsHere(), 120);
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
  gunAt(gun: number, dist: number, dir: Dir, cut = 0): void {
    const { pan, front } = dir;
    const spec = CATALOG[gun], snd = spec?.sound;
    const quiet = snd?.quiet ? 0.45 : 1;
    const near = 1 / (1 + dist / 10);
    if (dist < 25) this.play(this.gunTakes[gun]?.[0] ?? null, 0.9 * near * quiet, pan * 0.8, 0.94, 0, 0.5, cut, front);
    if (snd && snd.crack > 0 && !snd.quiet && dist > 12) this.play(this.crackBuf, Math.min(0.5, 0.2 + dist / 150), pan * 0.5, 1, 0, 0.3, cut, front);
    this.play(this.farTakes[gun] ?? null, Math.min(0.65, 0.25 + dist / 110) * quiet, pan * 0.6, 1, dist > 12 ? dist / 343 : 0, 0.4, cut, front);
  }

  /** A bullet striking the world. A few a tenth of a second at most, so a shotgun is one crunch and not eight. */
  impact(kind: SurfaceKind, dist: number, dir: Dir, cut = 0): void {
    const c = this.ctx;
    if (!c || dist > 40) return;
    if (c.currentTime - this.strikesAt > 0.1) { this.strikesAt = c.currentTime; this.strikes = 0; }
    if (++this.strikes > 3) return;
    const set = this.hitWorld[kind] ?? this.hitWorld[0];
    this.play(set?.[Math.floor(Math.random() * 3)] ?? null, 0.5 / (1 + dist / 5), dir.pan * 0.8, 0.9 + Math.random() * 0.22, dist / 343, 0.35, cut, dir.front);
  }
  /** An enemy bullet passing you by `miss` metres, on the side it went. */
  whiz(miss: number, dir: Dir): void { this.play(this.whizBufs[Math.floor(Math.random() * this.whizBufs.length)] ?? null, 0.6 * (1 - miss / 2.6), dir.pan, 0.9 + Math.random() * 0.25, 0, 0.2, 0, dir.front); }

  /** Hit confirmation for your own shot. */
  hit(head: boolean): void { this.play(head ? this.headBuf : this.hitBuf, head ? 0.55 : 0.4); }
  /**
   * A kill of yours, in time with its mark: the knock and the cut, then a note, one step up a five-note scale for each
   * kill of a streak, with the note below it from the third on, and the whole run at the fifth. Everything
   * else drops back for a moment so it lands in the clear.
   */
  kill(head = false, streak = 1): void {
    const c = this.ctx, bus = this.bus; if (!c || !bus) return;
    const g = bus.gain, t = c.currentTime;
    g.cancelScheduledValues(t); g.setTargetAtTime(0.42, t + 0.02, 0.008); g.setTargetAtTime(1, t + 0.15, 0.08);
    this.over = true;
    if (!this.event(head ? 'killHead' : 'kill', 0.8, 0, 1, 0, 0.12)) this.play(this.killBuf, 0.5);
    const n = Math.max(1, Math.min(5, streak)), step = [1, 1.125, 1.25, 1.5, 2];
    if (n === 5) for (let k = 0; k < 5; k++) this.event('note', 0.34 + k * 0.05, 0, step[k], 0.06 + k * 0.055, 0.3);
    else { this.event('note', 0.5, 0, step[n - 1], 0.066, 0.25); if (n >= 3) this.event('note', 0.3, 0, step[n - 3], 0.066, 0.25); }
    if (head) this.event('note', 0.22, 0, step[n - 1] * 1.5, 0.1, 0.3);
    this.over = false;
  }
  private over = false;
  dry(): void { this.play(this.handling.get('dry') ?? this.clickBuf, 0.6, 0, 1); }
  /** One movement of a reload (a magazine out or in, a bolt, a shell), as it happens on screen. */
  handle(kind: ReloadSfx, vol = 1): void { this.play(this.handling.get(kind) ?? this.clackBuf, 0.6 * vol, 0.15, 0.97 + Math.random() * 0.06); }
  /** A bolt gun worked after a shot: back, then home, timed to the gun's bolt animation. */
  bolt(gun: number): void {
    if (!CATALOG[gun]) return;
    this.play(this.handling.get('boltBack') ?? this.clackBuf, 0.55, 0.18, 0.98 + Math.random() * 0.04, 0.4);
    this.play(this.handling.get('boltFwd') ?? this.clackBuf, 0.6, 0.18, 0.98 + Math.random() * 0.04, 0.6);
  }
  swap(): void { this.play(this.handling.get('equip') ?? this.clackBuf, 0.45, 0.1, 1); }
  /** You were hit, pan toward the shooter. */
  hurt(pan: number): void { this.play(this.hurtBuf, 0.7, pan * 0.7, 1); }

  /** Footstep at loudness 0..1 (walk is quiet, sprint is loud) on this kind of ground. Four takes, rotated. */
  step(loud: number, kind: SurfaceKind = 0): void {
    const c = this.ctx;
    if (!c || !this.master || this.stepBufs.length === 0 || loud <= 0 || !this.keeper.on) return;
    const s = c.createBufferSource();
    s.buffer = (this.stepBufs[kind] ?? this.stepBufs[0])[this.stepIdx];
    this.stepIdx = (this.stepIdx + 1) % 4;
    s.playbackRate.value = 0.92 + ((this.stepIdx * 37) % 17) / 100;
    const g = c.createGain();
    // your own steps stay under everyone else's: theirs are the ones that tell you something
    g.gain.value = 0.36 * loud;
    s.connect(g); g.connect(this.bus!);
    s.start();
  }

  /** Someone else's footstep, dist in metres, pan -1..1, cut: muffling (Hz). Heard out to about 22 m; teammates' are softer. */
  stepAt(dist: number, dir: Dir, loud: number, cut = 0, mate = false, kind: SurfaceKind = 0): void {
    if (dist > 22 || this.stepBufs.length === 0) return;
    const g = loud * (mate ? 0.45 : 1.1) * (1 - dist / 26) / (1 + dist / 8);
    this.stepIdx = (this.stepIdx + 1) % 4;
    this.play((this.stepBufs[kind] ?? this.stepBufs[0])[this.stepIdx], g, dir.pan * 0.85, 0.85 + ((this.stepIdx * 31) % 13) / 100, 0, 0.12, cut, dir.front);
  }
  roundStart(): void { if (!this.event('start', 0.5, 0, 1, 0, 0)) this.play(this.startBuf, 0.45); }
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
  roundEnd(won: boolean): void { if (!this.event(won ? 'win' : 'lose', 0.55, 0, 1, 0, 0)) this.play(won ? this.winBuf : this.loseBuf, 0.5); }
  buy(sell: boolean): void { this.play(this.buyBuf, 0.35, 0, sell ? 0.75 : 1); }
  /** The charge's beep, from where it lies: heard across a site, faint beyond. */
  beep(dist: number, dir: Dir, cut = 0): void { if (dist < 60) this.event('beep', 0.75 / (1 + dist / 7), dir.pan * 0.85, 1, dist / 343, 0.3, cut, dir.front); }
  /** Someone's hands on the charge, arming it or taking it apart. */
  work(off: boolean, dist: number, dir: Dir, cut = 0): void { if (dist < 32) this.event(off ? 'defuse' : 'plant', 0.7 / (1 + dist / 7), dir.pan * 0.8, 1, 0, 0.25, cut, dir.front); }
  /** The charge is armed, or safe: everyone hears these. */
  armed(): void { this.event('armed', 0.5); }
  safe(): void { this.event('safe', 0.55); }
  /** The blast: near it is all there is, across the map it arrives late and low. */
  blast(dist: number, dir: Dir): void { if (!this.event('blast', 0.35 + 0.65 / (1 + dist / 25), dir.pan * 0.4, 1 - Math.min(0.12, dist / 600), dist / 343, 0.5, dist > 45 ? 2600 : 0, dir.front)) this.smokePop(0, 0); }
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
