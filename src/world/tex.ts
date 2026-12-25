/**
 * Hand-painted-style surface textures, generated in plain TypeScript so the same
 * pixels come out in the browser (in a worker), in tests and in the offline bake
 * and preview tools. Each layer is painted the way a texture artist would: a
 * height field for the shapes (bricks, planks, stones, tiles), its slope turned
 * into baked top-left light and dark crevices, then colour variation, brush
 * streaks and wear on top. Layers tile in both directions.
 *
 * Layers that take paint (plaster, siding) are near white so the vertex tint
 * gives them their colour; their alpha holds the chip pattern the shader uses to
 * show the brick or bare wood underneath. Foliage layers use alpha as coverage.
 */

/** pixels per layer side for the base set; the sharp set (see paintAt) is painted at twice this */
export let TEX = 512;
export const TEX_BASE = 512;

export const enum L {
  Plaster = 0,
  Brick = 1,
  StoneBase = 2,
  Siding = 3,
  Wood = 4,
  Roof = 5,
  /** street paving */
  Flagstone = 6,
  Dirt = 7,
  Grass = 8,
  Metal = 9,
  Leaves = 10,
  /** a clipped hedge: small leaves packed close */
  Hedge = 11,
  Tuft = 12,
  Window = 13,
  Awning = 14,
  /** smooth cut stone: steps, copings, columns */
  Cobble = 15,
  // the modern set: poured concrete, terracotta tiles, metal cladding, hazard stripes,
  // grates, clean site tiles, glowing signs and solar panels
  Concrete = 16,
  Terracotta = 17,
  Panel = 18,
  Hazard = 19,
  Grate = 20,
  Tile = 21,
  Sign = 22,
  Solar = 23,
}
export const LAYER_COUNT = 24;

/** world metres covered by one repeat of each layer */
export const LAYER_METRES: readonly number[] = [3, 2, 3, 2, 2, 2, 5, 2, 1, 1, 1, 1, 1, 1, 1, 3, 4, 4, 2, 1, 1, 2.4, 1, 1];

// ---------------------------------------------------------------- noise

function hash(x: number, y: number, s: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fieldCache = new Map<string, Float32Array>();

/**
 * Tileable fbm over the whole texture, fx by fy lattice cells at the base octave
 * (integers, so it wraps), returned per pixel in 0..1. Cached: painters share them.
 */
export function field(fx: number, fy: number, oct: number, s: number, gain = 0.5): Float32Array {
  const key = `${fx}|${fy}|${oct}|${s}|${gain}`;
  const hit = fieldCache.get(key);
  if (hit) return hit;
  const N = TEX, out = new Float32Array(N * N);
  const sx = new Float32Array(N), ix0 = new Int32Array(N), ix1 = new Int32Array(N);
  let amp = 1, norm = 0;
  for (let o = 0; o < oct; o++) {
    const px = Math.min(N, fx << o), py = Math.min(N, fy << o);
    const lat = new Float32Array(px * py);
    for (let j = 0; j < py; j++) for (let i = 0; i < px; i++) lat[j * px + i] = hash(i, j, s + o * 31);
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N * px, xi = Math.floor(u), f = u - xi;
      sx[x] = f * f * (3 - 2 * f); ix0[x] = xi % px; ix1[x] = (xi + 1) % px;
    }
    for (let y = 0; y < N; y++) {
      const v = (y + 0.5) / N * py, yi = Math.floor(v), fv = v - yi, sy = fv * fv * (3 - 2 * fv);
      const r0 = (yi % py) * px, r1 = ((yi + 1) % py) * px;
      for (let x = 0, i = y * N; x < N; x++, i++) {
        const a = lat[r0 + ix0[x]], b = lat[r0 + ix1[x]], c = lat[r1 + ix0[x]], d = lat[r1 + ix1[x]];
        const t = sx[x];
        const top = a + (b - a) * t, bot = c + (d - c) * t;
        out[i] += (top + (bot - top) * sy) * amp;
      }
    }
    norm += amp; amp *= gain;
  }
  for (let i = 0; i < N * N; i++) out[i] /= norm;
  fieldCache.set(key, out);
  return out;
}

/** tileable value noise, period f lattice cells over u,v in 0..1 */
function vnoise(u: number, v: number, f: number, s: number): number {
  const X = u * f, Y = v * f, xi = Math.floor(X), yi = Math.floor(Y);
  let fx = X - xi, fy = Y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const w = (n: number) => ((n % f) + f) % f;
  const x0 = w(xi), x1 = w(xi + 1), y0 = w(yi), y1 = w(yi + 1);
  const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s);
  const t = a + (b - a) * fx, bt = c + (d - c) * fx;
  return t + (bt - t) * fy;
}

/** tileable fbm (u,v in 0..1; f must be an integer so it wraps) in 0..1 */
export function fbm(u: number, v: number, f: number, oct: number, s: number, gain = 0.5): number {
  let sum = 0, amp = 1, norm = 0;
  for (let o = 0; o < oct; o++) { sum += vnoise(u, v, f, s + o * 31) * amp; norm += amp; amp *= gain; f *= 2; }
  return sum / norm;
}

/** tileable Worley: w[0] nearest dist, w[1] second, w[2] cell id (in cell units) */
function worley(u: number, v: number, n: number, s: number, w: Float32Array): void {
  const X = u * n, Y = v * n, xi = Math.floor(X), yi = Math.floor(Y);
  let a = 9, b = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = ((cx % n) + n) % n, wy = ((cy % n) + n) % n;
    const px = cx + 0.15 + 0.7 * hash(wx, wy, s), py = cy + 0.15 + 0.7 * hash(wx, wy, s + 7);
    const d = Math.hypot(px - X, py - Y);
    if (d < a) { b = a; a = d; id = hash(wx, wy, s + 13); } else if (d < b) b = d;
  }
  w[0] = a; w[1] = b; w[2] = id;
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// ---------------------------------------------------------------- painting helpers

class Layer {
  readonly h = new Float32Array(TEX * TEX);
  readonly r = new Float32Array(TEX * TEX);
  readonly g = new Float32Array(TEX * TEX);
  readonly b = new Float32Array(TEX * TEX);
  readonly a = new Float32Array(TEX * TEX).fill(1);

  each(fn: (u: number, v: number, i: number) => void): void {
    for (let y = 0, i = 0; y < TEX; y++) for (let x = 0; x < TEX; x++, i++) fn((x + 0.5) / TEX, (y + 0.5) / TEX, i);
  }

  set(i: number, c: readonly number[]): void { this.r[i] = c[0]; this.g[i] = c[1]; this.b[i] = c[2]; }

  /**
   * Bakes painted light from the height field: lit on the top-left of every bump,
   * shaded on the bottom-right, dark in crevices. k: strength, cav: crevice depth.
   */
  shade(k: number, cav: number, hi = 0.0): void {
    const h = this.h, N = TEX;
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const xl = (x + N - 1) % N, xr = (x + 1) % N, yd = (y + N - 1) % N, yu = (y + 1) % N;
      const dx = h[y * N + xr] - h[y * N + xl], dy = h[yu * N + x] - h[yd * N + x];
      // light from up-left: brighter where the surface faces it
      let s = 1 + k * (-dx + dy) * N / 64;
      // crevices: below the local average
      const avg = (h[y * N + xl] + h[y * N + xr] + h[yu * N + x] + h[yd * N + x]) * 0.25;
      // (curvature per pixel falls with the square of the resolution, so the crevice gain rises with it)
      s *= 1 - cav * clamp01((avg - h[i]) * 40 * (N / 512) ** 2) - cav * 0.6 * (1 - clamp01(h[i] * 4));
      // painted rim highlight on raised edges facing the light
      s += hi * clamp01((-dx + dy) * N / 64 - 0.15);
      // a painter's bevel, never an ink line: keep the shading within a soft range
      s = s < 0.72 ? 0.72 - (0.72 - s) * 0.25 : s > 1.25 ? 1.25 : s;
      this.r[i] *= s; this.g[i] *= s; this.b[i] *= s;
    }
  }

  /** soft colour variation: multiplies by mix(lo, hi, fbm) per channel offset */
  mottle(f: number, lo: number, hi: number, s: number, hue = 0.04): void {
    this.each((u, v, i) => {
      const n = fbm(u, v, f, 4, s);
      const m = mix(lo, hi, n);
      const t = (fbm(u, v, f * 2, 2, s + 99) - 0.5) * hue;
      this.r[i] *= m * (1 + t); this.g[i] *= m; this.b[i] *= m * (1 - t);
    });
  }

  /** directional brush streaks, the hand-painted look: dir 0 horizontal, 1 vertical */
  strokes(amount: number, s: number, dir = 0): void {
    this.each((u, v, i) => {
      const a = dir ? fbm(u * 0.25, v, 64, 2, s) : fbm(u, v * 0.25, 64, 2, s);
      const b = dir ? fbm(u, v * 0.25 + 0.37, 16, 2, s + 5) : fbm(u * 0.25 + 0.37, v, 16, 2, s + 5);
      const m = 1 + (a - 0.5) * amount + (b - 0.5) * amount * 0.6;
      this.r[i] *= m; this.g[i] *= m; this.b[i] *= m;
    });
  }

  toBytes(out: Uint8Array, off: number): void {
    for (let i = 0; i < TEX * TEX; i++) {
      // stored in sRGB: our colours are authored in sRGB-ish values 0..1
      out[off + i * 4] = Math.round(clamp01(this.r[i]) * 255);
      out[off + i * 4 + 1] = Math.round(clamp01(this.g[i]) * 255);
      out[off + i * 4 + 2] = Math.round(clamp01(this.b[i]) * 255);
      out[off + i * 4 + 3] = Math.round(clamp01(this.a[i]) * 255);
    }
  }
}

const hex = (h: number): [number, number, number] => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const lerp3 = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** paint chip pattern for alpha: low values chip first */
function chipAlpha(L: Layer, s: number): void {
  L.each((u, v, i) => {
    const n = fbm(u, v, 4, 4, s, 0.5);
    const d = fbm(u, v, 16, 2, s + 3);
    L.a[i] = clamp01((n * 0.88 + d * 0.12 - 0.5) * 1.5 + 0.5);
  });
}


/**
 * A laid stone, plank or tile, painted flat with a thin bevel: lit along its top and left, shaded along
 * its bottom and right. l, r, b, t: distance to each side in metres; w: bevel width. Around 0.
 */
function bevel(l: number, r: number, b: number, t: number, w: number): number {
  const k = (d: number) => { const x = clamp01(1 - d / w); return x * x; };
  return k(t) * 1.0 + k(l) * 0.55 - k(b) * 0.9 - k(r) * 0.5;
}

/** soft overlapping dabs of a broad brush: around 0, about -1 to 1 */
function dabs(u: number, v: number, n: number, s: number, W: Float32Array): number {
  worley(u + (fbm(u, v, n * 2, 2, s + 3) - 0.5) * 0.35 / n, v + (fbm(u, v, n * 2, 2, s + 4) - 0.5) * 0.35 / n, n, s, W);
  return (W[2] - 0.5) * 2 * sstep(0.0, 0.25, W[1] - W[0]);
}

/** courses of stones across a layer: the stone a point is in and its distance to each side, in metres */
interface Stone { id: number; id2: number; l: number; r: number; b: number; t: number }
function courses(u: number, v: number, M: number, rows: number, min: number, max: number, s: number, out: Stone): Stone {
  const row = Math.min(rows - 1, Math.floor(v * rows)), hgt = M / rows;
  out.b = (v * rows - row) * hgt; out.t = hgt - out.b;
  // the row's joints: widths picked by hash, scaled to fill the row exactly
  let n = 0, sum = 0;
  const w: number[] = [];
  while (sum < M - min * 0.5) { const x = min + (max - min) * hash(row, n, s); w.push(x); sum += x; n++; }
  const k = M / sum;
  let x = (((u * M + hash(row, 77, s) * M) % M) + M) % M, i = 0;
  while (i < n - 1 && x > w[i] * k) { x -= w[i] * k; i++; }
  out.l = x; out.r = w[i] * k - x;
  out.id = hash(row, i, s + 1); out.id2 = hash(row, i, s + 2);
  return out;
}
const ST: Stone = { id: 0, id2: 0, l: 0, r: 0, b: 0, t: 0 };

// ---------------------------------------------------------------- layers

/** soft-edged posterize: n in 0..1 into `bands` flat steps with blended edges, the painted-patch look */
function poster(n: number, bands: number, soft = 0.18): number {
  const x = n * bands, k = Math.floor(x), f = x - k;
  return (k + sstep(0.5 - soft, 0.5 + soft, f)) / bands;
}

/** lime plaster: broad soft trowel sweeps, slow warm and cool patches, a dusting of fine grain */
function plaster(): Layer {
  const L = new Layer(), W = new Float32Array(3);
  L.each((u, v, i) => {
    const a = dabs(u, v, 5, 16, W), b = dabs(u, v, 11, 19, W);
    const broad = poster(fbm(u, v, 3, 3, 11), 4, 0.3), fine = fbm(u, v, 56, 2, 12);
    const k = 0.875 + broad * 0.075 + a * 0.012 + b * 0.009 + (fine - 0.5) * 0.028;
    const warm = (fbm(u, v, 2, 2, 18) - 0.5) * 0.05;
    L.set(i, [k * (1 + warm), k, k * (1 - warm * 1.4) * 0.97]);
  });
  L.strokes(0.0035, 14, 1);
  chipAlpha(L, 15);
  return L;
}

function brick(): Layer {
  const L = new Layer();
  const rows = 32, cols = 8;
  L.each((u, v, i) => {
    const row = Math.floor(v * rows);
    const off = (row % 2) * 0.5;
    const cx = u * cols + off, col = Math.floor(cx);
    const fx = cx - col, fy = v * rows - row;
    const id = hash(((col % cols) + cols) % cols, row, 21);
    const edge = Math.min(fx * 4, (1 - fx) * 4, fy * 1.1, (1 - fy) * 1.1);
    const mortar = sstep(0.0, 0.12, edge);
    const rough = fbm(u, v, 64, 3, 22);
    L.h[i] = mortar * (0.6 + 0.4 * sstep(0, 0.6, edge)) * (0.85 + 0.15 * rough);
    const base = lerp3(hex(0xb5573c), hex(0x8f3f2c), id);
    const burnt = id > 0.85 ? 0.75 : 1;
    const c = lerp3([0.62, 0.58, 0.52], [base[0] * burnt, base[1] * burnt, base[2] * burnt], mortar);
    L.set(i, c);
  });
  L.shade(0.5, 0.15, 0.12);
  L.mottle(8, 0.88, 1.06, 23);
  return L;
}

/** cut stone in courses, half a metre high: thin pale joints, each stone its own shade, soft tooling marks */
function stoneBase(): Layer {
  const L = new Layer(), W = new Float32Array(3), M = 3;
  L.each((u, v, i) => {
    const wob = (fbm(u, v, 24, 2, 36) - 0.5) * 0.012;
    const q = courses(u, v, M, 6, 0.62, 1.15, 31, ST);
    const e = Math.min(q.l, q.r, q.b, q.t) + wob;
    const joint = sstep(0.004, 0.011, e);
    // a stone in ten has lost a corner
    const chip = q.id2 > 0.9 ? sstep(0.12, 0.05, Math.hypot(Math.min(q.l, q.r), Math.min(q.t, q.b)) + wob * 3) : 0;
    const tool = dabs(u, v, 10, 33, W);
    let k = 0.9 + (q.id - 0.5) * 0.09 + tool * 0.018 + (fbm(u, v, 5, 3, 34) - 0.5) * 0.09;
    k += bevel(q.l, q.r, q.b, q.t, 0.03) * 0.075 - chip * 0.06;
    k *= 0.8 + 0.2 * joint;
    const warm = (q.id2 - 0.5) * 0.05 + (fbm(u, v, 3, 2, 37) - 0.5) * 0.04;
    L.set(i, [k * (0.93 + warm), k * 0.895, k * (0.83 - warm)]);
  });
  L.strokes(0.03, 35, 0);
  chipAlpha(L, 38);
  return L;
}

/** painted boards, a quarter metre wide, with a shadow line between; alpha is where the paint is thin */
function siding(): Layer {
  const L = new Layer(), M = 2, planks = 8, pw = M / planks;
  L.each((u, v, i) => {
    const p = v * planks, row = Math.floor(p), y = (p - row) * pw;
    const id = hash(row % planks, 0, 45);
    const gap = sstep(0.003, 0.009, Math.min(y, pw - y));
    const grain = fbm((u * 0.125 + id) % 1, v, 48, 3, 41);
    let k = 0.9 + (id - 0.5) * 0.05 + (grain - 0.5) * 0.08;
    k += bevel(1, 1, y, pw - y, 0.03) * 0.09;
    k *= 0.62 + 0.38 * gap;
    L.set(i, [k * 1.01, k, k * 0.96]);
  });
  chipAlpha(L, 44);
  return L;
}

/** planks, a quarter metre wide: long painted grain, a soft rounded edge to each board, nail heads */
function wood(): Layer {
  const L = new Layer(), M = 2, planks = 8, pw = M / planks;
  L.each((u, v, i) => {
    const p = u * planks, col = Math.floor(p), x = (p - col) * pw;
    const id = hash(col % planks, 0, 51), id2 = hash(col % planks, 1, 51);
    const gap = sstep(0.003, 0.01, Math.min(x, pw - x));
    // grain: stretched noise, posterised into a painter's few tones
    const g0 = fbm(u, (v * 0.125 + id) % 1, 40, 3, 52);
    const swirl = poster(clamp01(0.5 + 0.5 * Math.sin((g0 * 5 + x * 9 + id * 7) * Math.PI)), 3, 0.35);
    const fine = fbm(u, (v * 0.0625 + id2) % 1, 128, 2, 53);
    let k = 0.93 + (id - 0.5) * 0.14 - swirl * 0.09 + (fine - 0.5) * 0.09;
    k += bevel(x, pw - x, 1, 1, 0.03) * 0.13;
    const y = (v * M) % 1, nail = Math.hypot(Math.min(Math.abs(x - 0.05), Math.abs(x - pw + 0.05)), Math.min(Math.abs(y - 0.06), Math.abs(y - 0.94))) < 0.008 ? 1 : 0;
    k *= 1 - nail * 0.35;
    const base = lerp3(hex(0xb98a5c), hex(0xa06f45), id2);
    L.set(i, lerp3([0.36, 0.25, 0.16], [base[0] * k, base[1] * k, base[2] * k], gap));
  });
  L.mottle(3, 0.93, 1.05, 54);
  return L;
}

/** barrel tiles: rows of half-round clay tiles, each its own shade of fired earth, a soft shadow under every lap */
function roof(): Layer {
  const L = new Layer();
  const rows = 6, cols = 8;
  L.each((u, v, i) => {
    const row = Math.floor(v * rows), fy = v * rows - row;
    const cx = u * cols, col = Math.floor(cx), fx = cx - col;
    const id = hash(col % cols, row, 61), id2 = hash(col % cols, row, 62);
    // light from the left and above on a half cylinder
    const nx = (fx - 0.5) * 2, round = 0.5 + 0.5 * Math.cos((nx + 0.35) * Math.PI * 0.62);
    let k = 0.66 + 0.36 * round + (id - 0.5) * 0.14 + (fbm(u, v, 12, 3, 63) - 0.5) * 0.12;
    k *= 1 - 0.3 * sstep(0.14, 0.0, fy) + 0.1 * sstep(0.16, 0.24, fy) * sstep(0.4, 0.24, fy);
    k *= 1 - 0.32 * sstep(0.86, 1.0, Math.abs(nx));
    const c = lerp3(hex(0xcf8159), hex(0xb9684a), id2);
    const pale = id > 0.86 ? 0.35 : 0;
    const d = lerp3(c, hex(0xd9a27c), pale);
    L.set(i, [d[0] * k, d[1] * k, d[2] * k]);
  });
  return L;
}

/** street paving: long worn slabs in courses, fine sandy joints, the odd cracked or freshly laid one */
function flagstone(): Layer {
  const L = new Layer(), W = new Float32Array(3), M = 5;
  L.each((u, v, i) => {
    const wob = (fbm(u, v, 40, 2, 76) - 0.5) * 0.014;
    const q = courses(u, v, M, 10, 0.7, 1.3, 71, ST);
    const e = Math.min(q.l, q.r, q.b, q.t) + wob;
    const joint = sstep(0.004, 0.013, e);
    const wear = dabs(u, v, 14, 72, W);
    let k = 0.88 + (q.id - 0.5) * 0.085 + wear * 0.014 + (fbm(u, v, 4, 4, 74) - 0.5) * 0.1;
    k += bevel(q.l, q.r, q.b, q.t, 0.035) * 0.05;
    // trodden smooth and pale in the middle of each slab
    k += 0.025 * sstep(0.06, 0.2, e);
    // a crack across one slab in fourteen
    if (q.id2 > 0.93) { const c = Math.abs(q.l - (q.b * 0.7 + 0.35 + (fbm(u, v, 30, 2, 79) - 0.5) * 0.12)); k -= 0.12 * sstep(0.008, 0.002, c); }
    const hue = (q.id2 - 0.5) * 0.045;
    const sand = fbm(u, v, 9, 3, 73);
    L.set(i, lerp3([0.74 + sand * 0.08, 0.69 + sand * 0.08, 0.6 + sand * 0.07], [k * (0.97 + hue), k * 0.94, k * (0.88 - hue)], joint));
  });
  L.strokes(0.02, 75, 0);
  return L;
}

/** smooth cut stone for steps, copings, columns and sills: almost plain, a brushed grain and slow stains */
function cobble(): Layer {
  const L = new Layer(), W = new Float32Array(3);
  L.each((u, v, i) => {
    const d = dabs(u, v, 11, 151, W);
    const k = 0.92 + d * 0.016 + (fbm(u, v, 3, 4, 152) - 0.5) * 0.09 + (fbm(u, v, 60, 2, 153) - 0.5) * 0.035;
    const warm = (fbm(u, v, 2, 3, 154) - 0.5) * 0.05;
    L.set(i, [k * (0.965 + warm), k * 0.94, k * (0.89 - warm)]);
  });
  L.strokes(0.03, 155, 0);
  chipAlpha(L, 156);
  return L;
}

/**
 * Packed earth, painted: broad soft-toned patches with clean edges, a few chipped stones with a flat top, lit and
 * shaded sides and a small shadow, and a sprinkle of grit. One repeat is 2 m, so the sharp set is as fine as the
 * screen. No stone or patch stands out, or the repeat would show.
 */
function dirt(): Layer {
  const L = new Layer();
  const o = new Float32Array(3);
  /** a chipped stone, one to some cells of a grid: o = how far inside it this point is (0 to 1), the light on it, its own number */
  const stone = (u: number, v: number, cells: number, seed: number, keep: number, r: number) => {
    const X = u * cells, Y = v * cells, xi = Math.floor(X), yi = Math.floor(Y);
    o[0] = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const wx = (((xi + i) % cells) + cells) % cells, wy = (((yi + j) % cells) + cells) % cells;
      const id = hash(wx, wy, seed);
      if (id < keep) continue;
      const px = X - xi - i - 0.2 - 0.6 * hash(wx, wy, seed + 1), py = Y - yi - j - 0.2 - 0.6 * hash(wx, wy, seed + 2);
      if (Math.abs(px) > r || Math.abs(py) > r) continue;
      const sides = 5 + Math.floor(hash(wx, wy, seed + 3) * 2.99), turn = hash(wx, wy, seed + 4) * 6.283, size = r * (0.45 + 0.35 * hash(wx, wy, seed + 5));
      let d = 0, lit = 0;
      for (let k = 0; k < sides; k++) {
        const a = turn + (k + 0.5 * (hash(wx * 8 + k, wy, seed + 6) - 0.5)) / sides * 6.283, nx = Math.cos(a), ny = Math.sin(a);
        const e = (px * nx + py * ny) / (size * (0.75 + 0.45 * hash(wx * 8 + k, wy, seed + 7)));
        if (e > d) { d = e; lit = -(nx + ny) * 0.707; }
      }
      if (1 - d > o[0]) { o[0] = 1 - d; o[1] = lit; o[2] = hash(wx, wy, seed + 8); }
    }
    return o[0];
  };
  /** its colour here: the flat top, then the sides by how they face the light */
  const face = (dark: readonly number[], light: readonly number[]): [number, number, number] => {
    const c = lerp3(dark, light, o[2]), s = 1.04 + (1 - sstep(0.3, 0.42, o[0])) * o[1] * 0.24;
    return [c[0] * s, c[1] * s, c[2] * s];
  };
  L.each((u, v, i) => {
    const n = fbm(u, v, 5, 4, 82), n2 = fbm(u, v, 13, 3, 88), fine = fbm(u, v, 96, 2, 87);
    let c = lerp3(hex(0xa07b57), hex(0xa7825d), sstep(0.49, 0.53, n));
    c = lerp3(c, hex(0x93704e), sstep(0.6, 0.63, n2) * 0.5);
    c = lerp3(c, hex(0xb18d67), sstep(0.38, 0.35, n2) * 0.45);
    const g = 0.97 + fine * 0.06;
    c = [c[0] * g, c[1] * g, c[2] * g];
    // shadows first (the light comes from the low corner of u and v), then the stones over them
    const s = 0.0045;
    c = lerp3(c, hex(0x67492f), sstep(0, 0.15, Math.max(stone(u - s, v - s, 13, 81, 0.82, 0.33), stone(u - s * 0.5, v - s * 0.5, 34, 84, 0.72, 0.34))) * 0.7);
    if (stone(u, v, 34, 84, 0.72, 0.34) > 0) c = lerp3(c, face(hex(0x8f7558), hex(0xc7ae8c)), sstep(0, 0.16, o[0]));
    if (stone(u, v, 13, 81, 0.82, 0.33) > 0) c = lerp3(c, face(hex(0x978068), hex(0xb09a7d)), sstep(0, 0.06, o[0]));
    L.set(i, c);
  });
  return L;
}

/**
 * A lawn seen from above: tufts of broad, bent blades, each its own green, darkest where it grows and lightest at
 * the tip, with a lit side, a shaded side and a small shadow on the blades under it. One repeat is a metre, so a
 * blade is as sharp as the screen in the base set already. No tuft or bare spot stands out, or the repeat would
 * show; the ground's own broad patches (worldMesh.ts) give it its variety.
 */
function grass(): Layer {
  const L = new Layer(), N = TEX, SEG = 7;
  L.each((_u, _v, i) => L.set(i, hex(0x5f7834)));
  const side = 7, tufts = side * side, layers = 3;
  const px = new Float32Array(SEG + 1), py = new Float32Array(SEG + 1);
  for (let q = 0; q < layers; q++) for (let k = 0; k < tufts; k++) {
    // an even scatter: one tuft to a cell of a grid that shifts with each layer
    const cx = ((k % side) + hash(k, q, 201) + q * 0.37) / side, cy = (Math.floor(k / side) + hash(k, q, 202) + q * 0.61) / side;
    const blades = 5 + Math.floor(hash(k, q, 203) * 3), turn = hash(k, q, 204) * 6.283;
    for (let j = 0; j < blades; j++) {
      const r = (n: number) => hash(k * 16 + j, q, 210 + n);
      let ang = turn + (j + (r(0) - 0.5) * 0.7) / blades * 6.283;
      const len = 0.1 + 0.06 * r(1), bend = (r(2) - 0.5) * 1.3, w0 = 0.0105 + 0.004 * r(3);
      px[0] = cx + Math.cos(ang) * 0.006; py[0] = cy + Math.sin(ang) * 0.006;
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (let n = 0; n <= SEG; n++) {
        if (n) { px[n] = px[n - 1] + Math.cos(ang) * len / SEG; py[n] = py[n - 1] + Math.sin(ang) * len / SEG; ang += bend / SEG; }
        x0 = Math.min(x0, px[n]); x1 = Math.max(x1, px[n]); y0 = Math.min(y0, py[n]); y1 = Math.max(y1, py[n]);
      }
      const tone = 0.88 + 0.06 * q + 0.08 * (r(4) - 0.5), hue = r(5);
      const root = lerp3(hex(0x5f8034), hex(0x6c8439), hue), tip = lerp3(hex(0x97b450), hex(0xaeb85e), hue * hue);
      // the shadow first, a little down and to the right, then the blade
      for (let pass = 0; pass < 2; pass++) {
        const ox = pass ? 0 : 0.0045, oy = pass ? 0 : -0.0045, m = 0.012;
        for (let y = Math.floor((y0 + oy - m) * N); y <= (y1 + oy + m) * N; y++) for (let x = Math.floor((x0 + ox - m) * N); x <= (x1 + ox + m) * N; x++) {
          const u = (x + 0.5) / N - ox, v = (y + 0.5) / N - oy;
          let best = -9, t = 0, s = 0, nx = 0, ny = 0;
          for (let n = 0; n < SEG; n++) {
            const ex = px[n + 1] - px[n], ey = py[n + 1] - py[n], l2 = ex * ex + ey * ey, dx = u - px[n], dy = v - py[n];
            const f = clamp01((dx * ex + dy * ey) / l2), at = (n + f) / SEG, d = Math.hypot(dx - ex * f, dy - ey * f);
            const c = w0 * (1 - at ** 2.4) * (0.55 + 0.45 * sstep(0, 0.4, at)) - d;
            if (c > best) { best = c; t = at; const e = Math.sqrt(l2); nx = -ey / e; ny = ex / e; s = dx * nx + dy * ny; }
          }
          const cov = pass ? clamp01(best * N + 0.5) : sstep(-0.006, 0.003, best) * 0.3 * sstep(0.05, 0.4, t);
          if (cov <= 0) continue;
          const i = (((y % N) + N) % N) * N + (((x % N) + N) % N);
          if (!pass) { const k2 = 1 - cov; L.r[i] *= k2; L.g[i] *= k2; L.b[i] *= k2; continue; }
          // folded along its middle: the half that faces the light, up and to the left, is the brighter
          const lit = sstep(-0.0009, 0.0009, s) * 2 - 1, face = (ny - nx) * 0.707 * lit;
          const b = tone * (1 + 0.075 * face), c = lerp3(root, tip, sstep(0.05, 0.95, t));
          L.r[i] = mix(L.r[i], c[0] * b, cov); L.g[i] = mix(L.g[i], c[1] * b, cov); L.b[i] = mix(L.b[i], c[2] * b, cov);
        }
      }
    }
  }
  return L;
}

/** painted steel: a mid grey with a brushed sheen and a few bright scratches; tints give it its colour */
function metal(): Layer {
  const L = new Layer();
  L.each((u, v, i) => {
    const n = fbm(u, v, 5, 4, 101), brush = fbm(u * 0.25, v, 96, 2, 104);
    const scratch = sstep(0.79, 0.83, fbm(u * 0.1, v, 128, 2, 102));
    const k = 0.66 + (n - 0.5) * 0.12 + (brush - 0.5) * 0.06 + scratch * 0.14;
    L.set(i, [k * 0.97, k * 0.99, k * 1.02]);
  });
  return L;
}

/** leaf clusters with soft edges in alpha, painted with light on top */
function leaves(): Layer {
  const L = new Layer();
  L.each((u, v, i) => {
    let cov = 0, lit = 0;
    for (let k = 0; k < 70; k++) {
      const cx = hash(k, 0, 111), cy = hash(k, 1, 111), r = 0.06 + 0.06 * hash(k, 2, 111);
      // keep leaves inside the card, away from its border
      const px = 0.12 + cx * 0.76, py = 0.12 + cy * 0.76;
      const a = hash(k, 3, 111) * Math.PI;
      const dx = u - px, dy = v - py;
      const lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a);
      const d = Math.hypot(lx / r, ly / (r * 0.5));
      if (d < 1) { cov = 1; lit = Math.max(lit, (1 - d) * 0.5 + (ly / r + 1) * 0.25 + py * 0.3); }
    }
    const t = clamp01(lit);
    L.set(i, lerp3(hex(0x2f6a2a), hex(0x8cc455), t));
    L.a[i] = cov;
  });
  return L;
}

/** a clipped hedge: small leaves laid over one another, light on the top ones, dark between */
function hedge(): Layer {
  const L = new Layer(), N = 34;
  L.each((u, v, i) => {
    const cx = Math.floor(u * N), cy = Math.floor(v * N);
    let top = -1, lit = 0, hue = 0;
    for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
      const gx = (cx + k + N) % N, gy = (cy + j + N) % N;
      for (let m = 0; m < 2; m++) {
        const z = hash(gx + m * 31, gy, 122); if (z <= top) continue;
        const px = (cx + k + hash(gx + m * 31, gy, 123)) / N, py = (cy + j + hash(gx + m * 31, gy, 124)) / N, a = hash(gx + m * 31, gy, 125) * Math.PI * 2, r = (0.95 + 0.5 * hash(gx + m * 31, gy, 126)) / N;
        const dx = u - px, dy = v - py, lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a);
        const d = Math.hypot(lx / r, ly / (r * 0.52));
        if (d < 1) { top = z; lit = 0.15 + z * 0.62 + (dy * Math.cos(a) * 0 + dy / r) * 0.22 - (Math.abs(ly) < r * 0.05 ? 0.09 : 0); hue = hash(gx + m * 31, gy, 127); }
      }
    }
    const big = fbm(u, v, 3, 3, 128) - 0.5;
    L.set(i, top < 0 ? hex(0x1c3d1e) : lerp3(lerp3(hex(0x1f4420), hex(0x86ab52), clamp01(lit + big * 0.35)), hex(0x5d9a5a), hue * 0.3));
  });
  return L;
}

function tuft(): Layer {
  const L = new Layer();
  L.each((u, v, i) => {
    let cov = 0, lit = 0;
    for (let k = 0; k < 26; k++) {
      const x0 = 0.2 + 0.6 * hash(k, 0, 131);
      const h = 0.45 + 0.5 * hash(k, 1, 131);
      const lean = (hash(k, 2, 131) - 0.5) * 0.5 + (x0 - 0.5) * 0.6;
      if (v > h) continue;
      const t = v / h;
      const x = x0 + lean * t * t * 0.4;
      const w = 0.018 * (1 - t);
      if (Math.abs(u - x) < w) { cov = 1; lit = Math.max(lit, t); }
    }
    L.set(i, lerp3(hex(0x3d7a2c), hex(0xb2d466), lit));
    L.a[i] = cov;
  });
  return L;
}

/** a window: a painted frame and cross bars with a shadow line, dark glass with a soft sheen; alpha marks the glass */
function windowTex(): Layer {
  const L = new Layer();
  L.each((u, v, i) => {
    const fr = Math.min(u, 1 - u, v, 1 - v), mx = Math.abs(u - 0.5), my = Math.abs(v - 0.56);
    const d = Math.min(fr - 0.075, mx - 0.024, my - 0.02);     // above 0: glass
    const glass = sstep(-0.004, 0.004, d);
    const refl = sstep(0.1, 1.0, v) * 0.55 + 0.25 * sstep(0.52, 0.56, fbm(u * 0.5 + v * 0.5, v * 0.1, 6, 2, 131));
    const g = lerp3(hex(0x1d3140), hex(0x5d8296), clamp01(refl));
    const sh = 1 - 0.45 * sstep(0.035, 0.0, d) ;
    const f = 0.93 + (fbm(u, v, 24, 2, 132) - 0.5) * 0.05 - 0.12 * sstep(0.012, 0.0, -d) * (v < 0.5 ? 1 : 0.4);
    L.set(i, lerp3([f, f * 0.985, f * 0.95], [g[0] * sh, g[1] * sh, g[2] * sh], glass));
    L.a[i] = glass;
  });
  return L;
}

function awning(): Layer {
  const L = new Layer();
  L.each((u, v, i) => {
    const stripe = Math.floor(u * 8) % 2;
    const n = fbm(u, v, 8, 3, 141);
    const c = stripe ? [0.95, 0.93, 0.88] : [0.82, 0.8, 0.78];
    L.set(i, c);
    L.h[i] = n * 0.2 + 0.4 * Math.sin(u * 8 * Math.PI) ** 2;
    // the shader tints the darker stripes only: alpha says where the colour goes
    L.a[i] = stripe ? 0 : 1;
  });
  L.shade(0.3, 0.05);
  L.mottle(3, 0.9, 1.03, 142);
  return L;
}

// ---------------------------------------------------------------- the modern set

/** big poured slabs (2 m, four per repeat): a fine shadow gap between them, a light bevel, slow stains */
function concrete(): Layer {
  const L = new Layer(), W = new Float32Array(3);
  const n = 2;
  L.each((u, v, i) => {
    const X = u * n, Y = v * n, cx = Math.floor(X), cy = Math.floor(Y), fx = (X - cx) * 2, fy = (Y - cy) * 2;
    const id = hash(cx % n, cy % n, 161);
    const e = Math.min(fx, 2 - fx, fy, 2 - fy);
    const joint = sstep(0.004, 0.011, e);
    let k = 0.88 + (id - 0.5) * 0.05 + dabs(u, v, 12, 163, W) * 0.014 + (fbm(u, v, 3, 4, 162) - 0.5) * 0.09 + (fbm(u, v, 48, 2, 164) - 0.5) * 0.03;
    k += bevel(fx, 2 - fx, fy, 2 - fy, 0.028) * 0.06;
    L.set(i, lerp3([0.62, 0.615, 0.6], [k, k * 0.985, k * 0.96], joint));
  });
  chipAlpha(L, 166);
  return L;
}

/** terracotta floor: flat 0.4 m clay tiles, 10 by 10, sun-faded, thin pale grout; the patterned runners are drawn by the floor shader */
function terracotta(): Layer {
  const L = new Layer();
  const n = 10;
  L.each((u, v, i) => {
    const X = u * n, Y = v * n, cx = Math.floor(X), cy = Math.floor(Y), fx = X - cx, fy = Y - cy;
    const e = Math.min(fx, 1 - fx, fy, 1 - fy) * 0.4; // metres from the grout line
    const grout = sstep(0.004, 0.009, e);
    const id = hash(cx % n, cy % n, 171), id2 = hash(cx % n, cy % n, 174);
    // each tile its own fired shade, all within a calm dusty range
    const base = lerp3(lerp3(hex(0xbf8660), hex(0xd2a37c), id), hex(0xc9a07a), id2 * 0.5);
    const faded = sstep(0.55, 0.85, fbm(u, v, 3, 3, 175)) * 0.35;
    const glaze = (fbm(u + id2, v, 40, 2, 172) - 0.5) * 0.05;
    const speck = hash(Math.floor(u * 512), Math.floor(v * 512), 176) > 0.992 ? 0.07 : 0;
    let c = lerp3(base, hex(0xd9c3aa), faded);
    c = [c[0] * (1 + glaze - speck), c[1] * (1 + glaze - speck), c[2] * (1 + glaze - speck)];
    // a soft worn corner on some tiles
    const chip = id2 > 0.8 ? sstep(0.16, 0.08, Math.hypot(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy))) : 0;
    c = lerp3(c, hex(0xb98d70), chip * 0.6);
    L.h[i] = 0.9 + 0.1 * grout;
    L.set(i, lerp3([0.86, 0.80, 0.72], c, grout));
  });
  L.shade(0.08, 0.0, 0.0);
  L.mottle(3, 0.97, 1.03, 173, 0.02);
  return L;
}

/** flat metal panels, half a metre wide, with a shadow gap between and one fold across, near white for tinting */
function panel(): Layer {
  const L = new Layer(), W = new Float32Array(3);
  L.each((u, v, i) => {
    const X = u * 4, cx = Math.floor(X), x = (X - cx) * 0.5, y = ((v * 4) % 1) * 0.5;
    const seam = sstep(0.002, 0.007, Math.min(x, 0.5 - x));
    const fold = Math.abs(y - 0.36);
    let k = 0.9 + (hash(cx % 4, 0, 183) - 0.5) * 0.03 + dabs(u, v, 9, 181, W) * 0.008 + (fbm(u, v * 0.25, 40, 2, 182) - 0.5) * 0.035;
    k += bevel(x, 0.5 - x, 1, 1, 0.018) * 0.09 - sstep(0.008, 0.002, fold) * 0.1 + sstep(0.02, 0.008, Math.abs(y - 0.374)) * 0.04;
    L.set(i, lerp3([0.5, 0.51, 0.53], [k * 0.985, k * 0.995, k], seam));
  });
  return L;
}

/** yellow and black diagonal stripes, a little worn */
function hazard(): Layer {
  const L = new Layer();
  L.each((u, v, i) => {
    const t = ((u + v) * 4) % 1;
    const y = t < 0.5;
    const wear = sstep(0.7, 0.8, fbm(u, v, 8, 4, 191));
    const c = y ? hex(0xf2b833) : hex(0x23252a);
    L.set(i, lerp3(c, [0.55, 0.54, 0.5], wear * 0.4));
    L.h[i] = 0.5;
  });
  L.mottle(4, 0.92, 1.04, 192);
  return L;
}

/** a steel floor grate: bars with dark gaps and a frame */
function grate(): Layer {
  const L = new Layer();
  L.each((u, v, i) => {
    const fr = Math.min(u, 1 - u, v, 1 - v);
    const frame = fr < 0.07;
    const bar = ((u * 10) % 1) < 0.35;
    L.h[i] = frame ? 0.9 : bar ? 0.7 : 0.05;
    const c = frame ? 0.62 : bar ? 0.5 : 0.08;
    L.set(i, [c, c * 1.01, c * 1.04]);
  });
  L.shade(0.5, 0.2, 0.2);
  return L;
}

/** clean square site tiles, 0.6 m, near white for the site colour */
function tile(): Layer {
  const L = new Layer(), W = new Float32Array(3);
  const n = 4, m = 0.6;
  L.each((u, v, i) => {
    const X = u * n, Y = v * n, cx = Math.floor(X), cy = Math.floor(Y), fx = (X - cx) * m, fy = (Y - cy) * m;
    const e = Math.min(fx, m - fx, fy, m - fy);
    const grout = sstep(0.003, 0.009, e);
    const id = hash(cx % n, cy % n, 201);
    let k = 0.92 + (id - 0.5) * 0.045 + dabs(u, v, 10, 202, W) * 0.01 + (fbm(u, v, 3, 3, 203) - 0.5) * 0.05;
    k += bevel(fx, m - fx, fy, m - fy, 0.022) * 0.05;
    L.set(i, lerp3([0.77, 0.77, 0.77], [k, k, k], grout));
  });
  chipAlpha(L, 204);
  return L;
}

/** a sign: bright made-up glyph strokes and a frame line on a dark panel (rgb is how lit each pixel is) */
function sign(): Layer {
  const L = new Layer();
  L.each((u, v, i) => {
    const fr = Math.min(u, 1 - u, v, 1 - v);
    let lit = fr > 0.05 && fr < 0.075 ? 0.8 : 0;
    // three glyphs across, each a few strokes picked by hash
    const gx = Math.floor(u * 3), lx = (u * 3) % 1, ly = v;
    if (fr > 0.12) {
      for (let k = 0; k < 4; k++) {
        const kind = Math.floor(hash(gx, k, 211) * 4);
        const a = 0.25 + 0.5 * hash(gx, k, 212);
        let d = 9;
        if (kind === 0) d = Math.abs(lx - a);
        else if (kind === 1) d = Math.abs(ly - a);
        else if (kind === 2) d = Math.abs((lx - 0.5) - (ly - 0.5)) / 1.4;
        else d = Math.abs(Math.hypot(lx - 0.5, ly - 0.5) - a * 0.5);
        const inBox = lx > 0.22 && lx < 0.78 && ly > 0.22 && ly < 0.78;
        if (inBox && d < 0.05) lit = Math.max(lit, 1 - d / 0.05 * 0.3);
      }
    }
    L.set(i, [lit, lit, lit]);
  });
  return L;
}

/** a solar panel: dark blue cells in a grid with a silver frame */
function solar(): Layer {
  const L = new Layer();
  L.each((u, v, i) => {
    const fr = Math.min(u, 1 - u, v, 1 - v);
    const cx = (u * 6) % 1, cy = (v * 10) % 1;
    const gap = Math.min(cx, 1 - cx) < 0.04 || Math.min(cy, 1 - cy) < 0.05;
    const sheen = 0.3 * sstep(0.3, 1.0, u * 0.5 + v * 0.5);
    let c = gap ? hex(0x8a94a0) : lerp3(hex(0x1b2c48), hex(0x3c5a86), sheen);
    if (fr < 0.03) c = hex(0xc8ced6);
    L.set(i, c);
    L.h[i] = gap || fr < 0.03 ? 0.6 : 0.4;
  });
  L.shade(0.3, 0.05, 0.1);
  return L;
}

const PAINTERS: Array<() => Layer> = [plaster, brick, stoneBase, siding, wood, roof, flagstone, dirt, grass, metal, leaves, hedge, tuft, windowTex, awning, cobble,
  concrete, terracotta, panel, hazard, grate, tile, sign, solar];

/** Some layers painted at another size (the same pictures with more detail), as RGBA bytes, size x size per layer. */
export function paintAt(size: number, layers: readonly number[]): Uint8Array {
  const keep = TEX;
  TEX = size;
  try {
    const out = new Uint8Array(size * size * 4 * layers.length);
    layers.forEach((l, k) => PAINTERS[l]().toBytes(out, k * size * size * 4));
    return out;
  } finally { TEX = keep; }
}

/** All layers as RGBA bytes, TEX x TEX x LAYER_COUNT. */
export function paintAll(): Uint8Array {
  const out = new Uint8Array(TEX * TEX * 4 * LAYER_COUNT);
  for (let l = 0; l < LAYER_COUNT; l++) PAINTERS[l]().toBytes(out, l * TEX * TEX * 4);
  return out;
}
