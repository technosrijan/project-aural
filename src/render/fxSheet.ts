/**
 * The picture sheet every effect is cut from: 4 by 4 cells of 128 px, drawn in plain
 * TypeScript at load (no image to download, and tests can look at it).
 * Red is the shape, green the light and shade inside it.
 */
export const FX_CELL = 128, FX_GRID = 4, FX_SIZE = FX_CELL * FX_GRID;
export const enum Cell {
  Glow = 0, PuffA = 1, PuffB = 2, PuffC = 3,
  FlashA = 4, FlashB = 5, FlashC = 6, Jet = 7,
  Streak = 8, ChipA = 9, ChipB = 10, Ring = 11,
  HoleStone = 12, HoleMetal = 13, HoleWood = 14, Splash = 15,
}

function hash(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function noise(x: number, y: number, s: number, wrap = 1 << 20): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), m = (k: number) => ((k % wrap) + wrap) % wrap;
  const a = hash(m(xi), m(yi), s), b = hash(m(xi + 1), m(yi), s), c = hash(m(xi), m(yi + 1), s), d = hash(m(xi + 1), m(yi + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** layered noise, 0..1; wrap: the first layer's period, so the result tiles */
function fbm(x: number, y: number, s: number, oct: number, wrap = 1 << 20): number {
  let v = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { v += a * noise(x, y, s + i * 17, wrap); n += a; a *= 0.5; x *= 2; y *= 2; wrap *= 2; }
  return v / n;
}
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** shape and shade of cell c at x, y in -1..1 */
function draw(c: number, x: number, y: number, out: [number, number]): void {
  const r = Math.hypot(x, y), a = Math.atan2(y, x);
  let s = 0, l = 1;
  switch (c) {
    case Cell.Glow: s = Math.pow(Math.max(0, 1 - r), 2.2); l = s * s * 0.6; break;
    case Cell.PuffA: case Cell.PuffB: case Cell.PuffC: {
      // a billow: a few overlapping lumps, eaten away at the edge, lit from above
      let h = 0, hy = 0;
      for (let k = 0; k < 7; k++) {
        const ka = k * 2.4 + c * 1.3, kr = k === 0 ? 0 : 0.22 + 0.2 * hash(k, c, 5), R = 0.34 + 0.2 * hash(k, c, 9);
        const dx = x - Math.cos(ka) * kr, dy = y - Math.sin(ka) * kr, q = 1 - (dx * dx + dy * dy) / (R * R);
        if (q > 0) { const z = Math.sqrt(q) * R, w = z * z * z * z; h += w; hy += w * dy / R; }
      }
      if (h > 0) { hy /= h; h = Math.pow(h, 0.25); }
      const n = fbm(x * 3 + 7 * c, y * 3 + 3, 40 + c, 4), f = fbm(x * 7, y * 7 + c * 5, 60 + c, 3);
      s = ss(0.02, 0.4, h * (0.55 + 0.9 * n) - 0.1 * (1 - f)) * ss(1, 0.7, r);
      l = Math.max(0, Math.min(1, 0.6 - hy * 0.3 + (n - 0.5) * 0.7));
      break;
    }
    case Cell.FlashA: case Cell.FlashB: case Cell.FlashC: {
      // a burst of gas seen from the front: uneven petals round a hot middle
      const pet = c === Cell.FlashB ? 4 : c === Cell.FlashA ? 5 : 6;
      const w = a + c * 0.7, near = Math.abs((((w / (2 * Math.PI)) * pet) % 1 + 1) % 1 - 0.5) * 2; // 0 on a petal's axis' edge, 1 on the axis
      const idx = Math.floor((((w / (2 * Math.PI)) * pet) % pet + pet) % pet), len = 0.55 + 0.42 * hash(idx, c, 3);
      const n = fbm(Math.cos(a) * 2.2 + 9 + r * 2.6, Math.sin(a) * 2.2 + 9 - r * 1.7, 90 + c, 3);
      const reach = (0.26 + (len - 0.26) * Math.pow(near, 2.4)) * (0.75 + 0.5 * n);
      const petal = ss(reach, reach * 0.35, r), core = Math.exp(-r * r * 22);
      s = Math.min(1, petal * 0.8 + core); l = Math.min(1, core * 1.6 + petal * 0.35 * (1 - r));
      break;
    }
    case Cell.Jet: {
      // a tongue of flame: root at -x, tip at +x
      const u = (x + 1) / 2, n = fbm(x * 3 + 5, y * 5, 120, 3), wd = 0.42 * Math.pow(Math.max(0, u), 0.35) * Math.pow(Math.max(0, 1 - u), 0.8) * (0.7 + 0.7 * n);
      s = wd > 0.01 ? ss(1, 0.2, Math.abs(y) / wd) : 0; l = s * (1 - u);
      break;
    }
    case Cell.Streak: s = Math.exp(-y * y * 14) * ss(-1, 0.55, x) * ss(1, 0.86, x); l = Math.exp(-y * y * 60) * ss(-0.4, 0.8, x); break;
    case Cell.ChipA: case Cell.ChipB: {
      const k = c === Cell.ChipA ? 5 : 4;
      let d = 0;
      for (let i = 0; i < k; i++) { const an = i / k * 2 * Math.PI + 0.7 * hash(i, c, 2) + c; d = Math.max(d, (x * Math.cos(an) + y * Math.sin(an)) / (0.42 + 0.35 * hash(i, c, 7))); }
      s = ss(1.06, 0.96, d); l = x * 0.5 + y > 0.1 ? 0.95 : 0.45;
      break;
    }
    case Cell.Ring: s = Math.exp(-Math.pow((r - 0.78) / 0.09, 2)) * (0.6 + 0.4 * fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5, 7, 2)); l = 0.15; break;
    // bullet holes: red is how much they cover, green how light they are
    case Cell.HoleStone: {
      const n = fbm(Math.cos(a) * 2.1 + 4, Math.sin(a) * 2.1 + 4, 31, 3), rim = 0.5 + 0.42 * (n - 0.35), hole = 0.2 + 0.07 * (n - 0.5);
      s = Math.max(ss(rim, rim - 0.12, r) * 0.92, ss(1, 0.4, r) * 0.22);
      // chipped plaster round a dark hole, its lower lip catching the light
      l = r < hole ? 0.03 : r < rim ? 0.62 + 0.25 * -y / Math.max(0.1, r) + (fbm(x * 9 + 3, y * 9, 77, 2) - 0.5) * 0.3 : 0.16;
      l = Math.max(0.02, l * ss(hole - 0.05, hole + 0.09, r) + 0.02);
      break;
    }
    case Cell.HoleMetal: {
      const hole = 0.24, rim = 0.46;
      s = Math.max(ss(rim, rim - 0.08, r), ss(0.95, 0.3, r) * 0.35);
      l = r < hole ? 0.02 : r < rim ? 0.55 + 0.45 * Math.cos(a * 1 + 1.9) : 0.1;
      break;
    }
    case Cell.HoleWood: {
      // splinters run with the grain (along y)
      const n = noise(x * 13 + 40, 1.5, 11), len = (0.25 + 0.65 * n) * (1.1 - 1.5 * x * x), wide = ss(0.62, 0.4, Math.abs(x));
      const e = Math.abs(y) / Math.max(0.05, len);
      s = Math.max(ss(1, 0.8, e) * wide, ss(0.95, 0.3, r) * 0.25);
      l = r < 0.2 ? 0.03 : e < 1 && Math.abs(x) < 0.5 ? 0.5 + 0.5 * noise(x * 22, y * 2, 5) : 0.12;
      break;
    }
    case Cell.Splash: {
      // a burst of drops flung outward
      const n = fbm(Math.cos(a) * 2.6 + 6, Math.sin(a) * 2.6 + 6, 55, 3), reach = 0.25 + 0.7 * Math.pow(n, 1.6) * 1.6;
      s = ss(reach, reach * 0.55, r);
      for (let i = 0; i < 9; i++) { const an = i * 0.7 + hash(i, 1, 8), q = 0.55 + 0.36 * hash(i, 2, 8), R = 0.035 + 0.06 * hash(i, 3, 8); s = Math.max(s, ss(R, R * 0.4, Math.hypot(x - Math.cos(an) * q, y - Math.sin(an) * q))); }
      l = 0.55 + 0.45 * (1 - r);
      break;
    }
  }
  out[0] = s; out[1] = l;
}

/** The sheet's pixels, RGBA. */
export function fxSheet(): Uint8Array {
  const n = FX_SIZE, d = new Uint8Array(n * n * 4), o: [number, number] = [0, 0];
  for (let c = 0; c < 16; c++) {
    const cx = (c % 4) * FX_CELL, cy = Math.floor(c / 4) * FX_CELL;
    for (let j = 0; j < FX_CELL; j++) for (let i = 0; i < FX_CELL; i++) {
      const x = (i + 0.5) / FX_CELL * 2 - 1, y = (j + 0.5) / FX_CELL * 2 - 1;
      draw(c, x, y, o);
      // nothing may touch the edge of its cell, or the smaller copies bleed into the neighbours
      const edge = c === Cell.Streak ? 1 : ss(1, 0.93, Math.max(Math.abs(x), Math.abs(y)));
      const k = ((cy + j) * n + cx + i) * 4;
      d[k] = Math.round(255 * Math.max(0, Math.min(1, o[0] * edge))); d[k + 1] = Math.round(255 * Math.max(0, Math.min(1, o[1])));
      d[k + 2] = 0; d[k + 3] = 255;
    }
  }
  return d;
}

/** Tiling cloud noise for the smokes: broad and fine billows, and the slope of the broad ones for their light. */
export function cloudNoise(n = 128): Uint8Array {
  const h = new Float32Array(n * n), d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    // billows: folded noise, round tops with creases between
    const u = i / n * 4, v = j / n * 4;
    let s = 0, a = 0.55;
    for (let k = 0, f = 1; k < 4; k++, f *= 2, a *= 0.5) s += a * (1 - Math.abs(noise(u * f, v * f, 200 + k * 7, 4 * f) * 2 - 1));
    h[j * n + i] = s;
  }
  const at = (i: number, j: number) => h[((j + n) % n) * n + (i + n) % n];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j * n + i) * 4, b = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
    d[k] = b(at(i, j) * 235);
    d[k + 1] = b(fbm(i / n * 8, j / n * 8, 300, 3, 8) * 255);
    d[k + 2] = b(128 + (at(i + 1, j) - at(i - 1, j)) * 700); d[k + 3] = b(128 + (at(i, j + 1) - at(i, j - 1)) * 700);
  }
  return d;
}
