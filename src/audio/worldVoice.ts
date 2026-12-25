import type { BufferMaker } from './gunVoice';

/**
 * The sounds of the place, generated like the guns (gunVoice.ts): the echo of each map, its
 * background, footsteps and bullet strikes by what they land on, and a bullet going past your ear.
 */
export type Buf = { getChannelData(ch: number): Float32Array; numberOfChannels: number; length: number };
export type Maker<B extends Buf> = BufferMaker & { createBuffer(n: number, l: number, sr: number): B };
/** the same numbers as render/effects.ts's Surface: stone, wood, metal, glass, soft ground */
export type SurfaceKind = 0 | 1 | 2 | 3 | 4;

const TAU = Math.PI * 2;
function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return (s / 4294967296) * 2 - 1; };
}
class Band {
  private lo = 0; private bp = 0;
  f: number;
  constructor(hz: number, private readonly sr: number, private readonly q: number) { this.f = 0; this.tune(hz); }
  tune(hz: number): void { this.f = 2 * Math.sin(Math.PI * Math.min(0.24 * this.sr, hz) / this.sr); }
  run(x: number): number { this.lo += this.f * this.bp; const hi = x - this.lo - this.q * this.bp; this.bp += this.f * hi; return this.bp; }
}

// ---------------------------------------------------------------- echoes

/** pre: quiet before the first echo; decay: how long it rings; dark: how fast the top end goes; slaps: separate echoes [seconds, how loud] */
interface Room { decay: number; dark: number; bright: number; slaps: [number, number][]; level: number }
const ROOMS: Record<string, Room> = {
  // plastered squares and lanes: short and lively
  piazza: { decay: 0.24, dark: 0.25, bright: 0.6, slaps: [[0.019, 0.6], [0.034, 0.42], [0.057, 0.3], [0.088, 0.2]], level: 1 },
  // mud walls, awnings and cloth: warm and close
  bazaar: { decay: 0.15, dark: 0.12, bright: 0.36, slaps: [[0.013, 0.55], [0.024, 0.4], [0.041, 0.24]], level: 0.85 },
  // concrete and steel: long, hard, a clear slap off the far tower
  relay: { decay: 0.34, dark: 0.4, bright: 0.72, slaps: [[0.026, 0.55], [0.049, 0.4], [0.118, 0.34], [0.205, 0.16]], level: 1 },
  // thin air and stone, then the mountains answer, twice
  kora: { decay: 0.17, dark: 0.2, bright: 0.45, slaps: [[0.022, 0.5], [0.045, 0.3], [0.46, 0.3], [0.83, 0.15]], level: 0.9 },
  // fort walls open to the sea
  cayo: { decay: 0.21, dark: 0.18, bright: 0.5, slaps: [[0.021, 0.5], [0.04, 0.34], [0.074, 0.22], [0.31, 0.12]], level: 0.85 },
  // tall lime walls round paved courts: bright, with a slap back off the great sundial
  // a wide court between long arcades, water and lawns beyond: open, with a late soft slap off the great gate
  taj: { decay: 0.27, dark: 0.26, bright: 0.5, slaps: [[0.024, 0.42], [0.052, 0.32], [0.098, 0.26], [0.16, 0.14]], level: 0.92 },
  jantar: { decay: 0.23, dark: 0.22, bright: 0.54, slaps: [[0.018, 0.55], [0.037, 0.4], [0.071, 0.3], [0.112, 0.16]], level: 0.95 },
  // timber fronts on a narrow street at night
  hanabi: { decay: 0.19, dark: 0.16, bright: 0.42, slaps: [[0.016, 0.55], [0.029, 0.42], [0.052, 0.26]], level: 0.95 },
};

/** how much of the echo a map lets you hear (the convolver itself evens out every echo's loudness) */
export const roomLevel = (map: string): number => (ROOMS[map] ?? ROOMS.piazza).level;

export function makeRoom<B extends Buf>(c: Maker<B>, map: string): B {
  const k = ROOMS[map] ?? ROOMS.piazza, sr = c.sampleRate;
  const last = k.slaps[k.slaps.length - 1][0], len = Math.floor(sr * Math.max(k.decay * 4.5, last + 0.3));
  const buf = c.createBuffer(2, len, sr) as B;
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch), r = rng(4242 + ch * 101);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      lp += (r() - lp) * (k.bright * Math.exp(-t / k.dark) + 0.06);
      // the echo thickens over its first few hundredths of a second instead of starting as a wash
      d[i] = t < 0.009 ? 0 : lp * Math.exp(-t / k.decay) * 0.5 * Math.min(1, 0.25 + t / 0.05);
    }
    // each slap is a little smear, not a click, duller the further it came
    k.slaps.forEach(([at, g], j) => {
      const i0 = Math.floor((at + (ch ? 0.0031 : 0) * (j % 2 ? 1 : -1)) * sr), n = Math.floor(sr * (0.0012 + at * 0.05)), soft = Math.max(0.06, 0.75 - at * 1.4);
      let l = 0;
      for (let i = 0; i < n * 4 && i0 + i < len; i++) { l += ((i === 0 ? 3 : r() * 0.8) - l) * soft; d[i0 + i] += l * g * Math.exp(-i / n) * 0.7; }
    });
  }
  return buf;
}

// ---------------------------------------------------------------- footsteps

/** One footstep: the heel, then the ball of the foot rolling down after it. */
export function makeStep<B extends Buf>(c: Maker<B>, kind: SurfaceKind, seed: number): B {
  const sr = c.sampleRate, len = Math.floor(sr * 0.24), buf = c.createBuffer(1, len, sr) as B, d = buf.getChannelData(0), r = rng(seed);
  const v = 1 + r() * 0.1;
  const hit = (at: number, g: number) => {
    const i0 = Math.floor(at * sr);
    const scuff = new Band((kind === 1 ? 900 : kind === 2 ? 2600 : kind === 4 ? 1100 : 2100) * v, sr, kind === 4 ? 1.4 : 0.9), thud = new Band((kind === 1 ? 210 : 150) * v, sr, 0.7);
    let grain = 0, gl = 0;
    for (let i = 0; i0 + i < len; i++) {
      const t = i / sr, n = r();
      let y = thud.run(n) * 1.7 * Math.exp(-t / 0.02) * Math.min(1, t / 0.0015) + Math.sin(TAU * (74 + 40 * Math.exp(-t / 0.01)) * t) * 0.5 * Math.exp(-t / 0.024);
      const s = scuff.run(n);
      // grit under the sole: little cracks, thinning out
      if (--grain <= 0) { gl = Math.abs(r()) > (kind === 4 ? 0.35 : 0.6) ? Math.abs(r()) * 1.4 : 0.12; grain = Math.floor(sr * (0.0008 + 0.0022 * Math.abs(r()))); }
      if (kind === 4) y += s * gl * 0.85 * Math.exp(-t / 0.05) * Math.min(1, t / 0.006);
      else if (kind === 1) y += s * 0.45 * Math.exp(-t / 0.012) + (Math.sin(TAU * 187 * v * t) * 0.55 + Math.sin(TAU * 331 * v * t) * 0.3) * Math.exp(-t / 0.03);
      else if (kind === 2) y += s * 0.4 * Math.exp(-t / 0.01) + (Math.sin(TAU * 412 * v * t) * 0.3 + Math.sin(TAU * 977 * v * t) * 0.22 + Math.sin(TAU * 1690 * v * t) * 0.14) * Math.exp(-t / 0.045);
      else y += s * (0.7 * Math.exp(-t / 0.006) + gl * 0.4 * Math.exp(-t / 0.035));
      d[i0 + i] += y * g;
    }
  };
  hit(0, 0.62); hit(0.062 + 0.01 * r(), 0.36);
  let p = 0;
  for (let i = 0; i < len; i++) p = Math.max(p, Math.abs(d[i]));
  for (let i = 0; i < len; i++) d[i] *= 0.9 / p * Math.min(1, (len - i) / (sr * 0.02));
  return buf;
}

// ---------------------------------------------------------------- bullets landing and passing

export function makeImpact<B extends Buf>(c: Maker<B>, kind: SurfaceKind, seed: number): B {
  const sr = c.sampleRate, len = Math.floor(sr * (kind === 2 ? 0.42 : kind === 3 ? 0.35 : 0.22)), buf = c.createBuffer(1, len, sr) as B, d = buf.getChannelData(0), r = rng(seed);
  const v = 1 + r() * 0.12, body = new Band((kind === 1 ? 520 : kind === 4 ? 260 : 760) * v, sr, 0.8), top = new Band(4200 * v, sr, 1);
  const ping = 1900 * (1 + 0.35 * r());
  let bits = 0, bl = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr, n = r();
    if (--bits <= 0) { bl = Math.abs(r()) > 0.72 ? Math.abs(r()) : 0; bits = Math.floor(sr * (0.002 + 0.006 * Math.abs(r()))); }
    let y = body.run(n) * 1.6 * Math.exp(-t / 0.014);
    const hi = top.run(n);
    if (kind === 2) y += hi * 0.5 * Math.exp(-t / 0.004) + (Math.sin(TAU * ping * t * (1 - t * 0.35)) * 0.4 + Math.sin(TAU * ping * 1.58 * t) * 0.22 + Math.sin(TAU * ping * 2.41 * t) * 0.12) * Math.exp(-t / 0.085);
    else if (kind === 3) y += hi * (0.8 * Math.exp(-t / 0.01) + bl * 1.3 * Math.exp(-t / 0.09));
    else if (kind === 1) y += Math.sin(TAU * 240 * v * t) * 0.7 * Math.exp(-t / 0.02) + hi * 0.5 * Math.exp(-t / 0.003);
    else if (kind === 4) y += hi * bl * 0.5 * Math.exp(-t / 0.05);
    // stone: a crack, then chips pattering down
    else y += hi * (0.95 * Math.exp(-t / 0.005) + bl * 0.6 * Math.exp(-t / 0.07));
    d[i] = Math.tanh(y * 1.3) * 0.8 * Math.min(1, (len - i) / (sr * 0.02));
  }
  return buf;
}

/** A bullet passing close: a snap, and the air closing behind it, falling in pitch. */
export function makeWhiz<B extends Buf>(c: Maker<B>, seed: number): B {
  const sr = c.sampleRate, len = Math.floor(sr * 0.26), buf = c.createBuffer(1, len, sr) as B, d = buf.getChannelData(0), r = rng(seed);
  const b = new Band(4000, sr, 0.35), v = 1 + 0.2 * r();
  let hp = 0, prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr, n = r();
    hp = 0.85 * (hp + n - prev); prev = n;
    b.tune((900 + 4200 * Math.exp(-t / 0.05)) * v);
    const T = 0.0005, nw = t < T ? 1 - 2 * t / T : 0;
    d[i] = Math.tanh(nw * 0.8 + hp * 0.5 * Math.exp(-t / 0.0015) + b.run(n) * 0.5 * Math.min(1, t / 0.004) * Math.exp(-t / 0.055)) * 0.85 * Math.min(1, (len - i) / (sr * 0.03));
  }
  return buf;
}

// ---------------------------------------------------------------- the background

/** Seconds in one loop of a map's background, and its sample rate (nothing in it needs more). */
export const AMBIENCE_S = 14, AMBIENCE_HZ = 24000;

/** A map's background, one stereo loop that joins its own start. */
export function makeAmbience(map: string): [Float32Array, Float32Array] {
  const sr = AMBIENCE_HZ, n = AMBIENCE_S * sr, out: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  const r = rng(map.length * 977 + map.charCodeAt(1));
  // slow swells that fit the loop a whole number of times
  const swell = (t: number, a: number, b: number, ph: number) => 0.5 + 0.28 * Math.sin(TAU * a * t / AMBIENCE_S + ph) + 0.22 * Math.sin(TAU * b * t / AMBIENCE_S + ph * 2.3);
  /** breathing noise in a band; the loop's end is faded into its start */
  const bed = (lo: number, hi: number, g: number, a: number, b: number, q = 0.9) => {
    const X = Math.floor(sr * 1.2);
    for (let ch = 0; ch < 2; ch++) {
      const w = rng(311 + ch * 71 + lo), f = new Band(lo, sr, q), y = new Float32Array(n + X);
      for (let i = 0; i < n + X; i++) { const s = swell(i / sr, a, b, 1.1 + ch * 0.9); if ((i & 63) === 0) f.tune(lo + (hi - lo) * s); y[i] = f.run(w()) * g * (0.35 + s); }
      for (let i = 0; i < n; i++) { const k = i < X ? i / X : 1; out[ch][i] += y[i] * Math.sqrt(k) + (i < X ? y[n + i] * Math.sqrt(1 - k) : 0); }
    }
  };
  /** one sound placed in the loop: f(t) for dur seconds, at a side -1..1 */
  const put = (at: number, dur: number, side: number, g: number, f: (t: number) => number) => {
    const i0 = Math.floor(at * sr), m = Math.floor(dur * sr), L = Math.sqrt((1 - side) / 2), R = Math.sqrt((1 + side) / 2);
    for (let i = 0; i < m; i++) { const y = f(i / sr) * g, k = (i0 + i) % n; out[0][k] += y * L; out[1][k] += y * R; }
  };
  const bump = (t: number, d: number) => Math.sin(Math.PI * Math.min(1, t / d));
  const bird = (at: number, side: number, g: number, hz: number, notes: number) => {
    for (let k = 0; k < notes; k++) { const h = hz * (1 + 0.12 * r()), up = 0.18 * r(); let ph = 0; put(at + k * (0.13 + 0.03 * r()), 0.09, side, g * (0.6 + 0.4 * Math.abs(r())), (t) => { ph += TAU * h * (1 + up * t / 0.09 + 0.03 * Math.sin(TAU * 38 * t)) / sr; return Math.sin(ph) * bump(t, 0.09); }); }
  };
  /** far-off talk: a few voices, each a hum in the speech bands opening and closing like syllables */
  const crowd = (g: number, voices: number) => {
    for (let k = 0; k < voices; k++) {
      const w = rng(900 + k * 13), f1 = new Band(420 + 90 * k, sr, 0.35), f2 = new Band(1150 + 130 * k, sr, 0.4), side = 0.8 * r(), L = Math.sqrt((1 - side) / 2), R = Math.sqrt((1 + side) / 2);
      const hz = 105 + 22 * k, rate = 3 + (k % 3); let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, open = Math.max(0, Math.sin(TAU * Math.round(rate * AMBIENCE_S) * t / AMBIENCE_S + 2 * Math.sin(TAU * (2 + k) * t / AMBIENCE_S))) * swell(t, 2 + k, 5 + k, k * 1.7);
        ph += TAU * hz * (1 + 0.08 * Math.sin(TAU * 7 * (k + 1) * t / AMBIENCE_S)) / sr;
        const src = (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.33 * Math.sin(3 * ph) + 0.3 * Math.sin(5 * ph)) * 0.35 + w() * 0.3;
        const y = (f1.run(src) + f2.run(src) * 0.6) * open * g; out[0][i] += y * L; out[1][i] += y * R;
      }
    }
  };
  switch (map) {
    case 'bazaar': bed(180, 420, 0.14, 2, 3); crowd(0.05, 5); bird(3.1, -0.6, 0.012, 2500, 3); break;
    case 'relay':
      bed(70, 190, 0.3, 2, 5); bed(500, 900, 0.035, 3, 4);
      for (let ch = 0; ch < 2; ch++) for (let i = 0; i < n; i++) { const t = i / sr; out[ch][i] += (Math.sin(TAU * 60 * t) * 0.02 + Math.sin(TAU * 120 * t + ch) * 0.012 + Math.sin(TAU * 240 * t) * 0.004) * (0.8 + 0.2 * swell(t, 3, 7, ch)); }
      // a train far below, passing once a loop
      put(5, 5, 0.4, 0.05, (() => { const f = new Band(160, sr, 0.5); return (t: number) => f.run(r()) * bump(t, 5) * (1 + 0.6 * Math.sin(TAU * 5.5 * t)); })());
      break;
    case 'kora':
      bed(260, 760, 0.17, 2, 3, 0.35); bed(900, 1500, 0.05, 3, 5, 0.14);
      // a small bell on the wind
      for (const [at, side] of [[2.4, 0.5], [9.7, -0.6]] as const) put(at, 3.2, side, 0.012, (t) => (Math.sin(TAU * 1244 * t) + 0.6 * Math.sin(TAU * 2981 * t) * Math.exp(-t / 0.4) + 0.4 * Math.sin(TAU * 1251 * t)) * Math.exp(-t / 0.9) * Math.min(1, t / 0.004));
      break;
    case 'cayo': {
      bed(300, 520, 0.06, 2, 3);
      // three waves a loop, each drawing up and falling back
      for (let k = 0; k < 3; k++) for (const side of [-0.5, 0.5]) { const f = new Band(500, sr, 0.8), w = rng(50 + k + side * 10); put(k * AMBIENCE_S / 3 + side * 0.3 + 0.4, 5.6, side, 0.11, (t) => { const u = t / 5.6; f.tune(350 + 1500 * Math.sin(Math.PI * Math.min(1, u * 1.4)) ** 2); return f.run(w()) * Math.sin(Math.PI * u) ** 2 * (u < 0.4 ? 1 : 0.8); }); }
      for (const [at, side] of [[3.3, 0.6], [3.95, 0.6], [10.6, -0.5]] as const) { let ph = 0; put(at, 0.42, side, 0.011, (t) => { ph += TAU * (1500 - 900 * t + 260 * Math.sin(TAU * 4 * t)) / sr; return (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph)) * bump(t, 0.42); }); }
      break;
    }
    case 'hanabi': {
      bed(150, 330, 0.08, 2, 3); crowd(0.045, 6);
      // crickets: trains of short pulses, each on its own side
      for (const [hz, side, a, ph] of [[4300, -0.7, 0.007, 0], [4720, 0.6, 0.006, 0.35]] as const) put(0, AMBIENCE_S, side, a, (t) => { const c = (t + ph) % 0.875; return c < 0.34 ? Math.sin(TAU * hz * t) * Math.max(0, Math.sin(TAU * 26 * t)) * bump(c, 0.34) : 0; });
      { const f = new Band(75, sr, 0.5); put(6.2, 1.8, 0.2, 0.22, (t) => f.run(r()) * Math.exp(-t / 0.4) * Math.min(1, t / 0.01)); }
      break;
    }
    case 'jantar': {
      bed(200, 460, 0.11, 2, 3); crowd(0.032, 5);
      // a peacock, twice: a cry that leaps up and slides back down, thick with overtones
      for (const [at, side, g] of [[2.2, 0.7, 0.011], [2.95, 0.7, 0.009], [10.4, -0.6, 0.006]] as const) { let ph = 0; put(at, 0.62, side, g, (t) => { const u = t / 0.62; ph += TAU * (u < 0.3 ? 620 + 1300 * u : 1010 - 520 * (u - 0.3)) / sr; return (Math.sin(ph) + 0.7 * Math.sin(2 * ph) + 0.55 * Math.sin(3 * ph) + 0.3 * Math.sin(4 * ph)) * bump(t, 0.62) ** 0.7; }); }
      // pigeons on the ledges
      for (const [at, side] of [[5.4, -0.4], [6.1, -0.4], [6.8, -0.4], [12.2, 0.3], [12.9, 0.3]] as const) { let ph = 0; put(at, 0.5, side, 0.014, (t) => { ph += TAU * (330 + 60 * Math.sin(Math.PI * t / 0.5)) / sr; return Math.sin(ph) * bump(t, 0.5) * (0.7 + 0.3 * Math.sin(TAU * 24 * t)); }); }
      // a temple bell, some streets away
      put(8.3, 3.4, -0.7, 0.01, (t) => (Math.sin(TAU * 523 * t) + 0.7 * Math.sin(TAU * 1420 * t) * Math.exp(-t / 0.5) + 0.35 * Math.sin(TAU * 2790 * t) * Math.exp(-t / 0.2)) * Math.exp(-t / 1.1) * Math.min(1, t / 0.004));
      break;
    }
    case 'taj': {
      bed(190, 430, 0.1, 2, 3); crowd(0.022, 4);
      // parakeets crossing over: quick bright double calls, high up
      bird(1.4, -0.8, 0.011, 4900, 5); bird(1.9, -0.5, 0.01, 5100, 4); bird(7.7, 0.6, 0.009, 5000, 6); bird(11.8, 0.2, 0.007, 4700, 3);
      // a dove in the trees by the gate: three soft notes, the middle one long
      for (const [at, side] of [[3.6, 0.6], [9.2, -0.3]] as const) for (const [d, len, f0] of [[0, 0.24, 470], [0.32, 0.5, 520], [0.92, 0.3, 455]] as const) { let ph = 0; put(at + d, len, side, 0.013, (t) => { ph += TAU * (f0 + 26 * Math.sin(Math.PI * t / len)) / sr; return (Math.sin(ph) + 0.12 * Math.sin(2 * ph)) * bump(t, len); }); }
      // the stonecutters at work, a chisel ringing on marble
      for (const at of [5.1, 5.46, 5.83, 6.2, 12.6, 12.95, 13.3]) put(at, 0.16, -0.65, 0.008, (t) => (Math.sin(TAU * 2950 * t) + 0.6 * Math.sin(TAU * 4720 * t)) * Math.exp(-t / 0.028) * Math.min(1, t / 0.001));
      break;
    }
    default:
      bed(220, 480, 0.1, 2, 3); bird(1.2, -0.7, 0.02, 3600, 4); bird(4.6, 0.5, 0.013, 4300, 6); bird(6.0, -0.3, 0.01, 3100, 2); bird(10.1, 0.8, 0.018, 3800, 5); bird(12.3, -0.5, 0.011, 4600, 3);
  }
  return out;
}
