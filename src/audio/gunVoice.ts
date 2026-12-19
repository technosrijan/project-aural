import type { GunSound, ReloadSfx } from '../arsenal/catalog';

/**
 * Gun sounds, generated from each gun's sound numbers (arsenal/catalog.ts), so the
 * game ships no audio files. A shot is built from the layers a recording has:
 *   crack   the bullet's supersonic shock wave: an N-shaped pressure step under a millisecond
 *   blast   the muzzle blast: band-limited noise with a hard attack
 *   punch   the low push you feel: a falling sine, soft-clipped
 *   mech    the action cycling: a few inharmonic metal modes ringing out, a beat later
 *   tail    the outdoor tail: darkening noise plus two slaps off walls, different per ear
 * Far versions drop the action and the top end and keep a long tail; for supersonic
 * guns the game plays the crack ahead of the boom by the speed of sound.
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

/** One shot take. variant nudges pitch and timing so repeated shots never loop audibly. */
export function makeShot<B extends Buf = AudioBuffer>(c: BufferMaker & { createBuffer(n: number, l: number, sr: number): B }, s: GunSound, seed: number, far = false): B {
  const sr = c.sampleRate;
  const dur = far ? Math.max(0.9, s.tailS * 4) : Math.max(0.35, s.tailS * 3.2 + 0.1);
  const len = Math.floor(sr * dur);
  const chans = far ? 1 : 2;
  const buf = c.createBuffer(chans, len, sr) as B;
  const vr = rng(seed + 17);
  const pitch = 1 + vr() * 0.05, timing = 1 + vr() * 0.08;
  const blastHz = s.blastHz * pitch * (far ? 0.4 : 1);
  for (let ch = 0; ch < chans; ch++) {
    const d = buf.getChannelData(ch);
    const r = rng(seed * 31 + ch * 7919);
    // state variable band-pass for the blast
    const f = 2 * Math.sin(Math.PI * Math.min(0.45 * sr, blastHz) / sr), q = 0.9;
    let b1 = 0, b2 = 0, hp = 0, prev = 0, lp = 0, lp2 = 0, phase = 0, phase2 = 0;
    const quiet = !!s.quiet;
    const crackT = 0.00045;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = r();
      let v = 0;
      // crack: an N-wave, then a short sizzle
      if (s.crack > 0 && !quiet && t < 0.006) {
        const nw = t < crackT ? 1 - 2 * t / crackT : t < crackT * 1.25 ? -1 + (t - crackT) / (crackT * 0.25) : 0;
        hp = 0.9 * (hp + n - prev);
        v += (nw * 1.4 + hp * Math.exp(-t / 0.0012) * 0.6) * s.crack * (far ? 0.5 : 1);
      } else if (t < 0.01) { hp = 0.9 * (hp + n - prev); }
      prev = n;
      // blast: band-passed noise plus a brighter crackle in the first few ms
      b2 += f * b1; const hi = n - b2 - q * b1; b1 += f * hi;
      const bS = s.blastS * timing * (quiet ? 1.6 : 1) * (far ? 1.8 : 1);
      const att = Math.min(1, t / (quiet ? 0.002 : 0.0004));
      v += b1 * att * Math.exp(-t / bS) * s.blast * (quiet ? 0.45 : 1);
      if (!far && !quiet) v += hp * att * Math.exp(-t / 0.003) * s.blast * 0.35;
      // punch: a falling sine with a sub an octave down
      const hz = s.punchLo + (s.punchHi - s.punchLo) * Math.exp(-t / 0.016);
      phase += 2 * Math.PI * hz / sr; phase2 += Math.PI * hz / sr;
      const pe = Math.min(1, t / 0.0012) * Math.exp(-t / (s.punchS * (far ? 1.6 : 1)));
      v += (Math.sin(phase) + 0.45 * Math.sin(phase2)) * pe * s.punch * (quiet ? 0.6 : 1);
      // mech: inharmonic metal modes, the carrier slamming home, then a lighter return
      if (!far && s.mech > 0) {
        for (const [at, gain] of [[s.mechAt * timing, 1], [s.mechAt * timing + 0.022, 0.45]] as const) {
          const mt = t - at;
          if (mt > 0 && mt < 0.06) {
            const m = s.mechHz * pitch;
            const ring = Math.sin(mt * 2 * Math.PI * m) * Math.exp(-mt / 0.009) + 0.7 * Math.sin(mt * 2 * Math.PI * m * 1.47) * Math.exp(-mt / 0.007)
              + 0.5 * Math.sin(mt * 2 * Math.PI * m * 2.09) * Math.exp(-mt / 0.005) + 0.4 * Math.sin(mt * 2 * Math.PI * m * 0.53) * Math.exp(-mt / 0.012);
            v += (ring + n * Math.exp(-mt / 0.0015)) * s.mech * gain * 0.6;
          }
        }
      }
      // tail: noise that darkens as it dies
      const k = (far ? 0.05 : 0.14) * Math.exp(-t / 0.2) + 0.02;
      lp += (n - lp) * k; lp2 += (lp - lp2) * k;
      v += lp2 * Math.min(1, t / 0.008) * Math.exp(-t / (s.tailS * (far ? 2 : 1))) * s.tail * (far ? 3 : 2);
      d[i] = v;
    }
    // slap-back echoes off nearby walls, different per ear
    const e1 = Math.floor(sr * ((far ? 0.16 : 0.068) + ch * 0.008) * timing), e2 = Math.floor(sr * ((far ? 0.29 : 0.12) - ch * 0.01) * timing);
    const eg = far ? 0.4 : 0.26;
    for (let i = len - 1; i >= 0; i--) {
      let v = d[i];
      if (i >= e1) v += d[i - e1] * eg;
      if (i >= e2) v += d[i - e2] * eg * 0.6;
      d[i] = v;
    }
    const drive = s.drive * (far ? 0.7 : 1);
    const lvl = s.level * (far ? 0.75 : 1);
    // fade the last 30 ms so a cut tail never clicks
    const fade = Math.floor(sr * 0.03);
    for (let i = 0; i < len; i++) {
      let v = Math.tanh(d[i] * drive) / Math.tanh(drive) * lvl;
      if (i > len - fade) v *= (len - i) / fade;
      d[i] = v;
    }
  }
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
