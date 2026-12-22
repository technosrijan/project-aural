import type { Buf, Maker } from './worldVoice';

/**
 * The sounds of a round: the charge (its beep, being armed or taken apart, the blast), kills, and the
 * stings that open and close rounds. All made here from oscillators and filtered noise, so nothing is
 * downloaded. One family: a struck glass tone over something with weight, tuned to D so that a beep, a
 * kill and a round win never clash.
 */
const TAU = Math.PI * 2;
const D = 293.66;
function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return (s / 4294967296) * 2 - 1; };
}
/** fills a mono buffer from f(seconds, noise -1..1), evens its peak and fades the last hundredth */
function make<B extends Buf>(c: Maker<B>, dur: number, seed: number, peak: number, f: (t: number, n: number) => number): B {
  const sr = c.sampleRate, len = Math.floor(sr * dur), buf = c.createBuffer(1, len, sr) as B, d = buf.getChannelData(0), r = rng(seed);
  let p = 1e-6;
  for (let i = 0; i < len; i++) { d[i] = f(i / sr, r()); p = Math.max(p, Math.abs(d[i])); }
  for (let i = 0; i < len; i++) d[i] *= (peak / p) * Math.min(1, (len - i) / (sr * 0.012));
  return buf;
}
/** a struck glass note: stretched partials, the high ones dying first */
const glass = (t: number, hz: number, ring: number): number => (t < 0 ? 0 : Math.min(1, t / 0.0012) * (
  Math.sin(TAU * hz * t) * Math.exp(-t / ring) + Math.sin(TAU * hz * 2.01 * t) * 0.42 * Math.exp(-t / (ring * 0.5)) +
  Math.sin(TAU * hz * 3.03 * t) * 0.2 * Math.exp(-t / (ring * 0.28)) + Math.sin(TAU * hz * 5.4 * t) * 0.12 * Math.exp(-t / (ring * 0.1))));
/** a soft low push: pitch falling onto hz */
const push = (t: number, hz: number, ring: number): number => (t < 0 ? 0 : Math.sin(TAU * (hz * t + 0.7 * (1 - Math.exp(-t * 34)))) * Math.exp(-t / ring) * Math.min(1, t / 0.002));
/** a held string-like tone: two slightly spread voices with soft upper harmonics, swelling in */
const pad = (t: number, hz: number, attack: number, ring: number): number => {
  if (t < 0) return 0;
  let v = 0;
  for (const k of [0.9972, 1.0031]) for (let h = 1; h <= 5; h++) v += Math.sin(TAU * hz * k * h * t + h) / (h * h);
  return v * 0.4 * Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / ring);
};

/** The charge's beep: a hollow glass note with a small body behind it, so an ear can place it. */
export const makeBeep = <B extends Buf>(c: Maker<B>): B => {
  let b = 0;
  return make(c, 0.3, 5, 0.85, (t, n) => { b += (n - b) * 0.35; return glass(t, D * 4, 0.07) + glass(t, D * 6, 0.04) * 0.35 + push(t, 220, 0.03) * 0.5 + b * 0.5 * Math.exp(-t / 0.003); });
};

/** Hands on the charge: a latch, a motor winding up, small ticks. off: taking it apart, winding down. */
export const makeWork = <B extends Buf>(c: Maker<B>, off: boolean): B => {
  let lp = 0, ph = 0;
  const sr = c.sampleRate;
  return make(c, 0.95, off ? 31 : 17, 0.8, (t, n) => {
    lp += (n - lp) * 0.3;
    const latch = (u: number) => (u < 0 ? 0 : ((n - lp) * 0.8 * Math.exp(-u / 0.004) + Math.sin(TAU * 1240 * u) * 0.4 * Math.exp(-u / 0.012) + push(u, 170, 0.03) * 0.8));
    const w = off ? 1 - t / 0.95 : t / 0.95;
    ph += (90 + 210 * w) / sr;
    const motor = (Math.abs((ph % 1) * 2 - 1) - 0.5) * 0.34 * Math.min(1, t / 0.08) * Math.min(1, (0.95 - t) / 0.2);
    let ticks = 0; for (const a of [0.27, 0.42, 0.55, 0.66]) { const u = t - a; if (u > 0 && u < 0.03) ticks += Math.sin(TAU * 2650 * u) * 0.22 * Math.exp(-u / 0.005); }
    return latch(t) + latch(t - 0.09) * 0.7 + motor + ticks;
  });
};

/** Armed: two latches and a rising fifth. Defused: the same fifth falling to rest over a long low note. */
export const makeArmed = <B extends Buf>(c: Maker<B>, off: boolean): B => make(c, off ? 1.5 : 1.1, 41, 0.85, (t, n) => {
  const a = off ? [D * 3, D * 2, D * 1.5] : [D * 2, D * 3, D * 4];
  return n * 0.5 * Math.exp(-t / 0.003) + push(t, off ? 73 : 98, off ? 0.35 : 0.2) * 1.1 + glass(t - 0.02, a[0], 0.22) * 0.7 + glass(t - 0.13, a[1], 0.26) * 0.7 + glass(t - 0.24, a[2], off ? 0.5 : 0.35) * 0.8;
});

/** The blast: a crack, the ground dropping away, a long torn roar, then grit coming down. */
export const makeBlast = <B extends Buf>(c: Maker<B>): B => {
  let l1 = 0, l2 = 0, l3 = 0, g = 0, gl = 0;
  const sr = c.sampleRate, r = rng(77);
  return make(c, 3.2, 63, 0.97, (t, n) => {
    const open = 0.07 + 0.55 * Math.exp(-t / 0.14);           // the roar darkens as it rolls away
    l1 += (n - l1) * open; l2 += (l1 - l2) * open; l3 += (n - l3) * 0.6;
    const crack = (n - l3) * 1.5 * Math.exp(-t / 0.006);
    const sub = Math.sin(TAU * (31 * t + 1.9 * (1 - Math.exp(-t * 11)))) * 0.95 * Math.exp(-t / 0.5) * Math.min(1, t / 0.004);
    const roar = l2 * (3.4 * Math.exp(-t / 0.32) + 1.5 * Math.exp(-t / 1.0)) * (1 + 0.35 * Math.sin(TAU * 7.3 * t) * Math.min(1, t));
    if (--g <= 0) { gl = t > 0.45 && Math.abs(r()) > 0.6 ? Math.abs(r()) : 0; g = Math.floor(sr * (0.004 + 0.03 * Math.abs(r()))); }
    const grit = l3 * gl * 0.32 * Math.exp(-Math.max(0, t - 0.45) / 0.7);
    return Math.tanh((crack + sub + roar) * 2.1) + grit;
  });
};

/**
 * A kill in two beats, set to the picture (hud/killMark.ts): a hard knock with a crack on it the instant the
 * shot lands, then at 66 ms the cut, a thin blade of air. A headshot adds struck metal over the knock and
 * splinters after the cut. The note that says which kill of a streak it is comes separately (makeNote).
 */
export const makeKill = <B extends Buf>(c: Maker<B>, head: boolean): B => {
  let l1 = 0, l2 = 0, b1 = 0, b2 = 0, gr = 0, gv = 0;
  const sr = c.sampleRate, r = rng(head ? 59 : 61);
  return make(c, head ? 0.6 : 0.42, 23, 0.85, (t, n) => {
    l1 += (n - l1) * 0.5; l2 += (n - l2) * 0.09;
    const crack = (n - l1) * 0.9 * Math.exp(-t / 0.0035) + l2 * 2.6 * Math.exp(-t / 0.022);   // skin of the knock
    const knock = push(t, 138, 0.055) * 1.15 + push(t, 276, 0.03) * 0.5;
    // the cut: noise through a band that slides up as it passes
    const u = t - 0.062, w = Math.min(0.9, 0.22 + Math.max(0, u) * 6);
    b1 += w * (n - b1 - b2 * 0.9); b2 += w * b1;
    const blade = u > 0 ? b1 * 0.75 * Math.min(1, u / 0.012) * Math.exp(-u / 0.036) : 0;
    let v = crack + knock + blade;
    if (head) {
      for (const [hz, a, d] of [[2349, 0.5, 0.05], [3322, 0.34, 0.07], [4978, 0.26, 0.045], [7040, 0.16, 0.03]]) v += Math.sin(TAU * hz * t) * a * Math.exp(-t / d) * Math.min(1, t / 0.0008);
      if (--gr <= 0) { gv = u > 0 && Math.abs(r()) > 0.45 ? r() : 0; gr = Math.floor(sr * (0.0025 + 0.018 * Math.abs(r()) * (1 + u * 4))); }
      v += (n - l1) * Math.abs(gv) * 0.5 * Math.exp(-Math.max(0, u) / 0.12);
    }
    return Math.tanh(v * 1.5);
  });
};
/** The note of a kill: struck glass over a short breath of the same pitch. Played higher for each kill in a streak. */
export const makeNote = <B extends Buf>(c: Maker<B>): B => make(c, 0.75, 29, 0.7, (t) =>
  glass(t, D * 2, 0.2) * 0.9 + glass(t - 0.004, D * 4, 0.11) * 0.4 + pad(t, D * 2, 0.02, 0.16) * 0.5 + pad(t, D, 0.03, 0.12) * 0.35);

/** Round stings. start: a drum and an open fifth. win: climbing to the bright third. lose: sinking onto the minor. */
export const makeSting = <B extends Buf>(c: Maker<B>, kind: 'start' | 'win' | 'lose'): B => {
  const d = D, notes = kind === 'win' ? [d, d * 1.5, d * 2, d * 2.52, d * 3] : kind === 'lose' ? [d * 1.5, d * 1.189, d] : [d, d * 1.5, d * 2];
  const step = kind === 'win' ? 0.09 : kind === 'lose' ? 0.2 : 0.07, dur = kind === 'start' ? 1.3 : 2.2;
  let lp = 0;
  return make(c, dur, 91, 0.8, (t, n) => {
    lp += (n - lp) * 0.08;
    let v = push(t, kind === 'lose' ? 73 : 87, 0.28) * 0.9 + lp * 2.4 * Math.exp(-t / 0.12);
    if (kind === 'start') v += push(t - 0.21, 87, 0.22) * 0.7;
    notes.forEach((hz, k) => { const u = t - k * step; v += pad(u, hz, 0.03, kind === 'start' ? 0.4 : 0.75) * 0.55 + glass(u, hz * 2, 0.4) * (kind === 'lose' ? 0.12 : 0.26); });
    return v;
  });
};

export type EventSfx = 'beep' | 'plant' | 'defuse' | 'armed' | 'safe' | 'blast' | 'kill' | 'killHead' | 'note' | 'start' | 'win' | 'lose';
/** every sound here by name, the ones a round needs first at the front */
export const EVENT_SFX: Record<EventSfx, <B extends Buf>(c: Maker<B>) => B> = {
  start: (c) => makeSting(c, 'start'), kill: (c) => makeKill(c, false), killHead: (c) => makeKill(c, true), note: makeNote,
  plant: (c) => makeWork(c, false), defuse: (c) => makeWork(c, true), beep: makeBeep, armed: (c) => makeArmed(c, false), safe: (c) => makeArmed(c, true),
  win: (c) => makeSting(c, 'win'), lose: (c) => makeSting(c, 'lose'), blast: makeBlast,
};
