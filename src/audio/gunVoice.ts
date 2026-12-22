import type { GunSound, ReloadSfx } from '../arsenal/catalog';

/**
 * Gun sounds, generated from each gun's sound numbers (arsenal/catalog.ts), so the
 * game ships no audio files. A shot is built from the layers a recording has:
 *   crack   the bullet's supersonic shock wave: an N-shaped pressure step under a millisecond
 *   blast   the muzzle blast: the pressure pulse itself (a Friedlander wave: a sharp rise, a fall
 *           through zero and a longer pull), then burning gas in three bands of rough noise, the
 *           high one gone in a few milliseconds and the low one rolling on
 *   punch   the low push you feel: a falling tone, driven hard enough that its overtones
 *           still carry on a phone's own speakers
 *   mech    the action cycling: a few inharmonic metal modes ringing out, a beat later
 *   ground  the first reflections, off the floor and the nearest walls, a little different per ear
 *   tail    the outdoor tail: darkening noise, a quick part and a slow one, and two slaps
 * Far versions drop the action and the top end and keep a long tail; for supersonic
 * guns the game plays the crack ahead of the boom by the speed of sound.
 * Every take is brought to its gun's own level, so no shot in a spray jumps out.
 * Handling sounds (magazines, bolts, pumps) are short modal clicks and scrapes.
 */

/** What the generators need from an AudioContext: real in the page, a stand-in in the worker. */
export interface BufferMaker {
  sampleRate: number;
  createBuffer(channels: number, length: number, sampleRate: number): { getChannelData(ch: number): Float32Array; numberOfChannels: number; length: number };
}
type Buf = ReturnType<BufferMaker['createBuffer']>;

type Rng = () => number;
function rng(seed: number): Rng {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return (s / 4294967296) * 2 - 1; };
}

/** a resonant band out of noise */
class Band {
  private lo = 0; private bp = 0;
  private readonly f: number;
  constructor(hz: number, sr: number, private readonly q: number) { this.f = 2 * Math.sin(Math.PI * Math.min(0.24 * sr, hz) / sr); }
  run(x: number): number { this.lo += this.f * this.bp; const hi = x - this.lo - this.q * this.bp; this.bp += this.f * hi; return this.bp; }
}

/** One shot take. variant nudges pitch and timing so repeated shots never loop audibly. */
export function makeShot<B extends Buf = AudioBuffer>(c: BufferMaker & { createBuffer(n: number, l: number, sr: number): B }, s: GunSound, seed: number, far = false): B {
  const sr = c.sampleRate, quiet = !!s.quiet;
  const dur = far ? Math.max(1.1, s.tailS * 5) : Math.max(0.4, s.tailS * 3.4 + 0.12);
  const len = Math.floor(sr * dur), chans = far ? 1 : 2;
  const buf = c.createBuffer(chans, len, sr) as B;
  const vr = rng(seed + 17);
  const pitch = 1 + vr() * 0.035, timing = 1 + vr() * 0.08, body = 1 + vr() * 0.12, top = 1 + vr() * 0.18;
  const blastHz = s.blastHz * pitch * (far ? 0.42 : 1);
  // a bigger gun's pressure pulse is longer: from the low end of its punch
  const pulseT = Math.max(0.0009, Math.min(0.0036, 0.11 / s.punchLo)) * (far ? 1.6 : 1);
  const bS = s.blastS * timing * (quiet ? 1.5 : 1) * (far ? 1.9 : 1);
  const TAU = 2 * Math.PI, drive = s.drive * (far ? 0.5 : 0.6);
  let peak = 0;
  for (let ch = 0; ch < chans; ch++) {
    const d = buf.getChannelData(ch);
    // the shot itself is one sound in the middle; only its reflections and tail differ per ear
    const r = rng(seed * 31), r2 = rng(seed * 57 + ch * 7919 + 5);
    const low = new Band(Math.max(170, blastHz * 0.3), sr, 1.1), mid = new Band(blastHz, sr, 0.9), high = new Band(Math.min(8200, blastHz * 4.2), sr, 1.2);
    let hp = 0, prev = 0, lp = 0, lp2 = 0, phase = 0, grit = 1, gritTo = 1, gritN = 0;
    const crackT = 0.00042;
    for (let i = 0; i < len; i++) {
      const t = i / sr, n = r();
      let v = 0;
      hp = 0.9 * (hp + n - prev); prev = n;
      if (s.crack > 0 && !quiet && t < 0.007) {
        const nw = t < crackT ? 1 - 2 * t / crackT : t < crackT * 1.25 ? -1 + (t - crackT) / (crackT * 0.25) : 0;
        v += (nw * 1.1 + hp * Math.exp(-t / 0.0013) * 0.75) * s.crack * (far ? 0.4 : 1);
      }
      // the pressure pulse
      if (t < pulseT * 6) v += (1 - t / pulseT) * Math.exp(-1.35 * t / pulseT) * s.blast * (quiet ? 0.3 : 0.95) * Math.min(1, t / 0.00006);
      // burning gas: rough, not smooth, so its loudness jumps about a thousand times a second
      if (--gritN <= 0) { gritTo = 0.55 + 0.9 * Math.abs(r()); gritN = Math.floor(sr / 1100); }
      grit += (gritTo - grit) * 0.12;
      const att = Math.min(1, t / (quiet ? 0.002 : 0.0003));
      if (t < bS * 14) {
        v += att * grit * s.blast * (quiet ? 0.42 : 1) * (low.run(n) * 1.25 * body * Math.exp(-t / (bS * 2.3)) + mid.run(n) * 1.5 * Math.exp(-t / bS)
          + (far ? 0 : high.run(n) * 0.8 * top * (quiet ? 0.5 : 1) * Math.exp(-t / (bS * 0.32))));
      }
      // punch: falls fast, then sits; its own overtones are pushed up for small speakers
      if (t < s.punchS * 12) {
        const hz = s.punchLo + (s.punchHi - s.punchLo) * Math.exp(-t / 0.014);
        phase += TAU * hz / sr;
        const pe = Math.min(1, t / 0.001) * Math.exp(-t / (s.punchS * (far ? 1.7 : 1.1)));
        v += Math.tanh((Math.sin(phase) + 0.35 * Math.sin(phase * 0.5)) * (1.1 + 1.6 * pe)) * pe * s.punch * body * (quiet ? 0.5 : 0.72);
      }
      // mech: the carrier slamming back, then home
      if (!far && s.mech > 0) {
        const t0 = s.mechAt * timing;
        for (let k = 0; k < 2; k++) {
          const mt = t - t0 - k * 0.024;
          if (mt > 0 && mt < 0.07) {
            const m = s.mechHz * pitch * (k ? 0.88 : 1);
            const ring = Math.sin(mt * TAU * m) * Math.exp(-mt / 0.01) + 0.7 * Math.sin(mt * TAU * m * 1.47) * Math.exp(-mt / 0.007)
              + 0.5 * Math.sin(mt * TAU * m * 2.09) * Math.exp(-mt / 0.005) + 0.55 * Math.sin(mt * TAU * m * 0.53) * Math.exp(-mt / 0.014);
            v += (ring + n * 1.2 * Math.exp(-mt / 0.0018)) * s.mech * (k ? 0.5 : 1) * 0.55;
          }
        }
      }
      // tail: noise that darkens as it dies, a quick part and a slow one
      const k = (far ? 0.055 : 0.17) * Math.exp(-t / 0.16) + 0.02;
      lp += (r2() - lp) * k; lp2 += (lp - lp2) * k;
      const T = s.tailS * (far ? 2.1 : 1);
      v += lp2 * Math.min(1, t / 0.006) * (0.7 * Math.exp(-t / (T * 0.45)) + 0.45 * Math.exp(-t / (T * 1.5))) * s.tail * (far ? 3 : 2.2);
      d[i] = v;
    }
    // reflections: the ground and the walls round you, each a duller copy; then two slaps further off
    const taps: [number, number, number][] = far
      ? [[0.031, 0.35, 0.3], [0.083, 0.3, 0.22], [0.17, 0.34, 0.16], [0.31, 0.2, 0.12]]
      : [[0.0068, 0.2, 0.6], [0.0135 + ch * 0.0021, 0.17, 0.5], [0.0227 - ch * 0.0034, 0.15, 0.42], [0.037 + ch * 0.0043, 0.13, 0.34], [0.069 + ch * 0.008, 0.2, 0.3], [0.121 - ch * 0.011, 0.13, 0.22]];
    const dry = d.slice();
    for (const [at, g, bright] of taps) {
      const e = Math.floor(sr * at * timing);
      let l = 0;
      for (let i = e; i < len; i++) { l += (dry[i - e] - l) * bright; d[i] += l * g; }
    }
    // squeeze, with a little more of it on one side, like a hot recording; nothing under 32 Hz
    const fade = Math.floor(sr * 0.04), k = Math.exp(-TAU * 32 / sr);
    let x1 = 0, y1 = 0;
    for (let i = 0; i < len; i++) {
      // the first few milliseconds stand clear of the rest: that edge is what makes a shot feel sharp
      const x = (Math.tanh(d[i] * drive + 0.12) - 0.1194) * (0.62 + (far ? 0.25 : 0.75) * Math.exp(-i / sr / 0.011));
      y1 = k * (y1 + x - x1); x1 = x;
      d[i] = i > len - fade ? y1 * (len - i) / fade : y1;
    }
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
  }
  // every take peaks at its gun's own level
  const g = Math.min(0.99, s.level * (far ? 0.72 : quiet ? 0.5 : 0.98)) / Math.max(1e-6, peak);
  for (let ch = 0; ch < chans; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] *= g; }
  return buf;
}

/** A ringing metal click from a few modes. */
function modes(d: Float32Array, sr: number, at: number, hz: number[], decay: number[], gain: number, r: Rng, noise = 0.3): void {
  const i0 = Math.floor(at * sr), n = Math.floor(sr * 0.08);
  for (let i = 0; i < n && i0 + i < d.length; i++) {
    const t = i / sr;
    let v = r() * noise * Math.exp(-t / 0.0015);
    for (let k = 0; k < hz.length; k++) v += Math.sin(t * 2 * Math.PI * hz[k]) * Math.exp(-t / decay[k]) / (k + 1);
    d[i0 + i] += v * gain;
  }
}

/** A short scrape: band-limited noise swelling and fading. */
function scrape(d: Float32Array, sr: number, at: number, len: number, bright: number, gain: number, r: Rng): void {
  const i0 = Math.floor(at * sr), n = Math.floor(len * sr);
  let lp = 0;
  for (let i = 0; i < n && i0 + i < d.length; i++) {
    const t = i / n;
    lp += (r() - lp) * bright;
    d[i0 + i] += lp * Math.sin(Math.PI * t) * gain;
  }
}

/** A soft low thump (a palm slap, a magazine seating). */
function thump(d: Float32Array, sr: number, at: number, hz: number, gain: number): void {
  const i0 = Math.floor(at * sr), n = Math.floor(sr * 0.05);
  for (let i = 0; i < n && i0 + i < d.length; i++) { const t = i / sr; d[i0 + i] += Math.sin(t * 2 * Math.PI * hz) * Math.exp(-t / 0.012) * gain; }
}

export type HandlingSfx = ReloadSfx | 'dry' | 'equip';

/** A handling sound. */
export function makeHandling(c: BaseAudioContext, kind: HandlingSfx, seed: number): AudioBuffer {
  const sr = c.sampleRate, len = Math.floor(sr * 0.2);
  const buf = c.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const r = rng(seed);
  switch (kind) {
    case 'magOut': scrape(d, sr, 0, 0.06, 0.25, 0.25, r); modes(d, sr, 0.004, [1900, 2900], [0.01, 0.006], 0.5, r); break;
    case 'magIn': scrape(d, sr, 0, 0.04, 0.2, 0.2, r); thump(d, sr, 0.04, 180, 0.6); modes(d, sr, 0.042, [3100, 4700, 1300], [0.008, 0.005, 0.01], 0.6, r); break;
    case 'tap': thump(d, sr, 0, 120, 0.7); modes(d, sr, 0.001, [900], [0.008], 0.2, r, 0.5); break;
    case 'boltBack': scrape(d, sr, 0, 0.07, 0.35, 0.3, r); modes(d, sr, 0.065, [2300, 3600], [0.01, 0.007], 0.5, r); break;
    case 'boltFwd': case 'rack': modes(d, sr, 0, [1250, 2650, 4100], [0.018, 0.012, 0.006], 0.85, r, 0.6); thump(d, sr, 0, 160, 0.4); break;
    case 'slide': modes(d, sr, 0, [1600, 3300, 5200], [0.014, 0.008, 0.005], 0.8, r, 0.6); break;
    case 'pumpBack': scrape(d, sr, 0, 0.07, 0.15, 0.35, r); modes(d, sr, 0.068, [1100, 2200], [0.016, 0.01], 0.6, r); break;
    case 'pumpFwd': scrape(d, sr, 0, 0.06, 0.15, 0.3, r); modes(d, sr, 0.058, [1350, 2500, 3900], [0.018, 0.01, 0.006], 0.85, r); thump(d, sr, 0.06, 140, 0.4); break;
    case 'shellIn': modes(d, sr, 0, [2600, 3800], [0.006, 0.004], 0.45, r); thump(d, sr, 0.012, 220, 0.35); break;
    case 'dry': modes(d, sr, 0, [3800, 5600], [0.004, 0.003], 0.5, r, 0.4); break;
    case 'equip': scrape(d, sr, 0, 0.12, 0.08, 0.25, r); modes(d, sr, 0.11, [1500, 2900], [0.01, 0.006], 0.45, r); break;
  }
  for (let i = 0; i < len; i++) d[i] = Math.tanh(d[i] * 1.5) / Math.tanh(1.5);
  return buf;
}

/** Just the crack of a supersonic bullet passing, for distant shots (heard before the boom). */
export function makeCrack(c: BaseAudioContext, seed: number): AudioBuffer {
  const sr = c.sampleRate, len = Math.floor(sr * 0.12);
  const buf = c.createBuffer(1, len, sr);
  const d = buf.getChannelData(0), r = rng(seed);
  let hp = 0, prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr, n = r();
    hp = 0.85 * (hp + n - prev); prev = n;
    const T = 0.0006;
    const nw = t < T ? 1 - 2 * t / T : t < T * 1.3 ? -1 + (t - T) / (T * 0.3) : 0;
    d[i] = Math.tanh((nw + hp * Math.exp(-t / 0.002) * 0.5 + hp * Math.exp(-t / 0.03) * 0.08) * 1.5) * 0.8;
  }
  return buf;
}
