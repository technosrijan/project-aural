/**
 * The scene of the WebGPU test: a made-up courtyard about as heavy as the game's heaviest map, built from nothing here, so
 * the page carries none of the game. Both drawers (gl.ts, gpu.ts) get the same triangles, paintings and numbers.
 */
export type Mat = Float32Array;
export const W = 1704, H = 786, STRIDE = 28, LAYERS = 6, TEX = 1024, SHADOW = 2048;
/** the colour behind everything, already as the picture stores it (linear) */
export const SKY: [number, number, number] = [0.05, 0.07, 0.16];

export function mul(a: Mat, b: Mat): Mat {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
/** depth runs 0 to 1 in WebGPU and -1 to 1 in WebGL */
function perspective(fovY: number, aspect: number, near: number, far: number, zeroToOne: boolean): Mat {
  const f = 1 / Math.tan(fovY / 2), o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f; o[11] = -1;
  o[10] = zeroToOne ? far / (near - far) : (far + near) / (near - far);
  o[14] = zeroToOne ? (far * near) / (near - far) : (2 * far * near) / (near - far);
  return o;
}
function ortho(s: number, near: number, far: number, zeroToOne: boolean): Mat {
  const o = new Float32Array(16);
  o[0] = o[5] = 1 / s; o[15] = 1;
  o[10] = zeroToOne ? 1 / (near - far) : 2 / (near - far);
  o[14] = zeroToOne ? near / (near - far) : (far + near) / (near - far);
  return o;
}
function lookAt(ex: number, ey: number, ez: number, tx: number, ty: number, tz: number): Mat {
  let zx = ex - tx, zy = ey - ty, zz = ez - tz; const zl = Math.hypot(zx, zy, zz); zx /= zl; zy /= zl; zz /= zl;
  let xx = zz, xz = -zx; const xl = Math.hypot(xx, xz); xx /= xl; xz /= xl; // (up is y)
  const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
  return new Float32Array([xx, yx, zx, 0, 0, yy, zy, 0, xz, yz, zz, 0, -(xx * ex + xz * ez), -(yx * ex + yy * ey + yz * ez), -(zx * ex + zy * ey + zz * ez), 1]);
}
export function place(x: number, y: number, z: number, yaw: number, s = 1): Mat {
  const c = Math.cos(yaw) * s, n = Math.sin(yaw) * s;
  return new Float32Array([c, 0, -n, 0, 0, s, 0, 0, n, 0, c, 0, x, y, z, 1]);
}

class Build {
  f: number[] = []; b: number[] = []; idx: number[] = [];
  vert(x: number, y: number, z: number, u: number, v: number, nx: number, ny: number, nz: number, layer: number, ao: number): number {
    this.f.push(x, y, z, u, v); this.b.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0, layer, Math.round(ao * 255), 0, 0);
    return this.f.length / 5 - 1;
  }
  /** a box from its middle, half sizes and turn */
  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, layer: number, ao = 1, yaw = 0): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let a = 0; a < 3; a++) for (const d of [1, -1]) {
      const n = [0, 0, 0]; n[a] = d; const q: number[] = [];
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0]; p[a] = d; p[(a + 1) % 3] = i * d; p[(a + 2) % 3] = j;
        const lx = p[0] * hx, lz = p[2] * hz;
        q.push(this.vert(x + lx * c + lz * s, y + p[1] * hy, z - lx * s + lz * c, 0, 0, n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c, layer, p[1] < 0 ? ao * 0.7 : ao));
      }
      this.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, layer: number, n: number): void {
    const at = this.f.length / 5;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n * 2; i++) {
      const t = (j / n) * Math.PI, p = (i / n) * Math.PI, nx = Math.sin(t) * Math.cos(p), ny = Math.cos(t), nz = -Math.sin(t) * Math.sin(p);
      this.vert(x + nx * rx, y + ny * ry, z + nz * rz, 0, 0, nx, ny, nz, layer, 1);
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n * 2; i++) { const a = at + j * (n * 2 + 1) + i, b = a + n * 2 + 1; this.idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
}

/** a stretch of the index list drawn in one go; `leaf`: cut out by its painting; `who`: moves (an index into the frame's places) */
export interface Part { first: number; count: number; leaf: boolean; who: number; tint: [number, number, number]; gun: boolean; shadow: boolean }
export interface Scene { vertices: ArrayBuffer; indices: Uint32Array; parts: Part[]; movers: number; triangles: number }

export function buildScene(): Scene {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const B = new Build(), parts: Part[] = []; let movers = 1; // place 0 stands still
  const part = (make: () => void, o: Partial<Part> = {}): Part => { const first = B.idx.length; make(); const p = { first, count: B.idx.length - first, leaf: false, who: 0, tint: [1, 1, 1] as [number, number, number], gun: false, shadow: true, ...o }; parts.push(p); return p; };

  // the ground, in slabs
  for (let gz = 0; gz < 2; gz++) for (let gx = 0; gx < 2; gx++) part(() => {
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) B.box(-48 + gx * 48 + i * 3 + 1.5, -0.5 + ((i * 7 + j * 5) % 3) * 0.012, -48 + gz * 48 + j * 3 + 1.5, 1.49, 0.5, 1.49, (i + j) % 5 ? 2 : 4);
  });
  // houses round the court, boarded, with window bars and tiled roofs: most of the triangles, and most of the edges
  for (let h = 0; h < 34; h++) part(() => {
    const ring = h < 16 ? 0 : 1, k = ring ? (h - 16) / 18 : h / 16, a = k * Math.PI * 2 + ring * 0.13, R = ring ? 34 : 17 + (h % 3) * 1.5;
    const x = Math.cos(a) * R, z = Math.sin(a) * R, yaw = -a, w = 2.6 + rnd() * 0.8, d = 2.2 + rnd(), t = 3.2 + rnd() * 3.4, c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (lx: number, ly: number, lz: number, hx: number, hy: number, hz: number, layer: number, ao = 1) => B.box(x + lx * c + lz * s, ly, z - lx * s + lz * c, hx, hy, hz, layer, ao, yaw);
    at(0, t / 2, 0, w, t / 2, d, h % 3 ? 0 : 2, 0.95);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 22; i++) { const u = (i + 0.5) / 22 * 2 - 1; at(side * (w + 0.04), t / 2, u * d, 0.04, t / 2, d / 24, 1, 0.9); at(u * w, t / 2, side * (d + 0.04), w / 24, t / 2, 0.04, 1, 0.9); }
      for (let i = 0; i < 12; i++) for (let f = 0; f < 2; f++) { at(side * (w + 0.12), 1.4 + f * 1.8, (i / 11 - 0.5) * d, 0.03, 0.55, 0.025, 3, 0.8); at((i / 11 - 0.5) * w, 1.4 + f * 1.8, side * (d + 0.12), 0.025, 0.55, 0.03, 3, 0.8); }
      for (let i = 0; i < 18; i++) for (let j = 0; j < 6; j++) at(side * (j + 0.5) / 6 * (w + 0.7), t + 0.12 + (1 - (j + 0.5) / 6) * 1.5, ((i + 0.5) / 18 * 2 - 1) * (d + 0.5), 0.32, 0.07, 0.11, 3, 0.95);
    }
  });
  // trees and hedges: cards cut out by the leaf painting, many deep
  for (let t = 0; t < 14; t++) part(() => {
    const a = t * 2.4, R = 5 + (t % 7) * 1.5, x = Math.cos(a) * R, z = Math.sin(a) * R, up = t % 3 ? 3.4 : 0.8;
    for (let i = 0; i < 560; i++) {
      const p = rnd() * Math.PI * 2, q = Math.acos(rnd() * 2 - 1), r = 1.75 * Math.cbrt(rnd()), nx = Math.sin(q) * Math.cos(p), ny = Math.cos(q), nz = Math.sin(q) * Math.sin(p);
      const cx = x + nx * r, cy = up + ny * r * 0.7, cz = z + nz * r, b = rnd() * Math.PI, ux = Math.cos(b) * 0.27, uz = Math.sin(b) * 0.27, vy = 0.27, vx = (rnd() - 0.5) * 0.2, vz = (rnd() - 0.5) * 0.2;
      const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i2, j2]) => B.vert(cx + ux * i2 + vx * j2, cy + vy * j2, cz + uz * i2 + vz * j2, (i2 + 1) / 2, (j2 + 1) / 2, nx, ny, nz, 5, 0.5 + r / 3.5));
      B.idx.push(v[0], v[1], v[2], v[0], v[2], v[3]);
    }
  }, { leaf: true });
  // eight people walking about, two parts each
  for (let i = 0; i < 8; i++) {
    const who = movers++;
    part(() => { B.ball(0, 1.15, 0, 0.26, 0.36, 0.18, 0, 18); B.ball(0, 1.66, 0, 0.13, 0.16, 0.14, 0, 16); B.ball(-0.34, 1.2, 0.05, 0.08, 0.34, 0.08, 0, 12); B.ball(0.34, 1.2, 0.05, 0.08, 0.34, 0.08, 0, 12); }, { who, tint: [i & 1 ? 1.6 : 0.4, 0.7, i & 2 ? 1.5 : 0.5], shadow: false });
    part(() => { B.ball(-0.13, 0.45, 0, 0.1, 0.45, 0.11, 3, 14); B.ball(0.13, 0.45, 0, 0.1, 0.45, 0.11, 3, 14); B.box(0.2, 1.25, -0.35, 0.03, 0.05, 0.4, 1); }, { who, tint: [0.7, 0.7, 0.8], shadow: false });
  }
  // cover, one piece at a time
  for (let i = 0; i < 40; i++) part(() => { const a = i * 1.71, R = 6 + (i % 9); B.box(Math.cos(a) * R, 0.45, Math.sin(a) * R, 0.55, 0.45, 0.55, i % 2 ? 1 : 2, 1, a); for (let k = 0; k < 6; k++) B.box(Math.cos(a) * R, 0.1 + k * 0.15, Math.sin(a) * R, 0.58, 0.02, 0.58, 3, 1, a); });
  // the gun in your hands, over everything
  const gun = movers++;
  part(() => { B.box(0, 0, -0.35, 0.028, 0.04, 0.3, 3); for (let i = 0; i < 60; i++) B.box(0, 0.046, -0.1 - i * 0.009, 0.02, 0.006, 0.0025, 3); }, { who: gun, gun: true, shadow: false, tint: [0.8, 0.8, 1] });
  part(() => { B.ball(0, 0.0, -0.72, 0.018, 0.018, 0.14, 3, 20); B.box(0, -0.1, -0.24, 0.022, 0.08, 0.04, 1); B.box(0, -0.02, -0.02, 0.024, 0.05, 0.12, 1); }, { who: gun, gun: true, shadow: false });
  part(() => { B.ball(0.02, -0.09, -0.05, 0.05, 0.055, 0.07, 0, 22); B.ball(-0.02, -0.07, -0.5, 0.05, 0.05, 0.08, 0, 22); B.ball(0.05, -0.2, 0.12, 0.06, 0.06, 0.24, 0, 22); }, { who: gun, gun: true, shadow: false, tint: [0.4, 0.5, 0.9] });

  const n = B.f.length / 5, vertices = new ArrayBuffer(n * STRIDE), f = new Float32Array(vertices), b = new Int8Array(vertices), u = new Uint8Array(vertices);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 5; k++) f[i * 7 + k] = B.f[i * 5 + k]; for (let k = 0; k < 4; k++) { b[i * STRIDE + 20 + k] = B.b[i * 8 + k]; u[i * STRIDE + 24 + k] = B.b[i * 8 + 4 + k]; } }
  return { vertices, indices: Uint32Array.from(B.idx), parts, movers, triangles: B.idx.length / 3 };
}

/** plaster, boards, stone, tiles, grass and leaves, each with its smaller copies: [size][all layers one after the other] */
export function paintTextures(): Uint8Array<ArrayBuffer>[] {
  const N = TEX, noise = new Float32Array(N * N);
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [cells, amp] of [[8, 0.4], [32, 0.25], [128, 0.2], [512, 0.15]]) {
    const g = Float32Array.from({ length: cells * cells }, rnd), k = N / cells;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const cx = Math.floor(x / k), cy = Math.floor(y / k); let fx = x / k - cx, fy = y / k - cy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const x1 = (cx + 1) % cells, y1 = ((cy + 1) % cells) * cells, y0 = cy * cells;
      noise[y * N + x] += amp * ((g[y0 + cx] * (1 - fx) + g[y0 + x1] * fx) * (1 - fy) + (g[y1 + cx] * (1 - fx) + g[y1 + x1] * fx) * fy);
    }
  }
  const base = new Uint8Array(N * N * 4 * LAYERS), COL = [[205, 190, 165], [140, 92, 58], [150, 152, 160], [70, 82, 110], [84, 120, 60], [110, 150, 70]];
  for (let l = 0; l < LAYERS; l++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = noise[((y + l * 171) % N) * N + ((x + l * 97) % N)], o = (l * N * N + y * N + x) * 4; let m = 0.7 + v * 0.6, a = v;
    if (l === 1) m *= x % 128 < 5 ? 0.45 : 0.85 + 0.3 * noise[(y >> 3) * N + x];
    if (l === 2) m *= (x + (y & 256 ? 128 : 0)) % 256 < 8 || y % 256 < 8 ? 0.6 : 1;
    if (l === 3) m *= y % 64 < 8 ? 0.6 : 1;
    if (l === 5) { let d = 9; for (let k = 0; k < 5; k++) { const p = k * 1.2566 + 0.3, dx = x / N - 0.5, dy = y / N - 0.5, al = dx * Math.cos(p) + dy * Math.sin(p) - 0.24, ac = -dx * Math.sin(p) + dy * Math.cos(p); d = Math.min(d, Math.hypot(al / 0.24, ac / 0.1)); } a = Math.max(0, Math.min(1, 0.5 + (1 - d) * 2)); }
    for (let c = 0; c < 3; c++) base[o + c] = Math.min(255, COL[l][c] * m);
    base[o + 3] = a * 255;
  }
  const mips = [base];
  for (let s = N; s > 1; s >>= 1) {
    const p = mips[mips.length - 1], h = s >> 1, q = new Uint8Array(h * h * 4 * LAYERS);
    for (let l = 0; l < LAYERS; l++) for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const i = (l * s * s + y * 2 * s + x * 2) * 4, o = (l * h * h + y * h + x) * 4; for (let c = 0; c < 4; c++) q[o + c] = (p[i + c] + p[i + 4 + c] + p[i + s * 4 + c] + p[i + s * 4 + 4 + c] + 2) >> 2; }
    mips.push(q);
  }
  return mips;
}

const SUN: [number, number, number] = [0.42, 0.78, 0.46];
/** how heavy the painting can be made, in rounds of sums a pixel, and the smallest step */
export const MOST = 288, STEP = 8;
const BIG = 48;
/**
 * The rounds themselves, the same words in both shader languages: big helpings and then small ones. Written out and not as
 * a loop: browsers put guards of their own into a loop, each its own kind, and then those would be compared. (Each number
 * stays between 0 and 1 and never settles. Much longer than this, and Safari takes its WebGL away.)
 */
export const rounds = (load: string): string => {
  const one = 'v = (v * (1.0 - v) * 3.9).yzx; ', big = Array.from({ length: MOST / BIG - 1 }, (_, i) => `if (${load} >= ${(i + 1) * BIG}) { ${one.repeat(BIG)}}`);
  return [...big, ...Array.from({ length: BIG / STEP }, (_, i) => `if (${load} % ${BIG} >= ${(i + 1) * STEP} || ${load} >= ${MOST}) { ${one.repeat(STEP)}}`)].join('\n  ');
};

/** everything that changes from one picture to the next */
export interface Frame { view: Mat; gunView: Mat; shadow: Mat; eye: [number, number, number]; sun: [number, number, number]; load: number; places: Mat[] }

/** the same walk round the court for every way of drawing it. t: seconds; load: rounds of extra sums a pixel */
/** `look`: stand still and face that way (radians) instead */
export function frameAt(t: number, load: number, movers: number, zeroToOne: boolean, look?: number): Frame {
  const a = look === undefined ? t * 0.35 : 0, eye: [number, number, number] = [Math.cos(a) * 3.2, 1.62 + (look === undefined ? Math.sin(t * 7) * 0.02 : 0), Math.sin(a) * 3.2], yaw = look ?? a + 0.9 + Math.sin(t * 0.8) * 0.5;
  const P = perspective(0.98, W / H, 0.05, 200, zeroToOne), V = lookAt(...eye, eye[0] + Math.cos(yaw), eye[1] - 0.03, eye[2] + Math.sin(yaw));
  const shadow = mul(ortho(46, 1, 160, zeroToOne), lookAt(SUN[0] * 80, SUN[1] * 80, SUN[2] * 80, 0, 0, 0));
  const places = [place(0, 0, 0, 0)];
  for (let i = 1; i < movers - 1; i++) { const p = i * 0.785 + t * 0.12, r = 7 + (i % 3) * 2; places.push(place(Math.cos(p) * r, 0, Math.sin(p) * r, -p)); }
  places.push(place(0.16 + Math.sin(t * 3.5) * 0.004, -0.15 + Math.sin(t * 7) * 0.003, -0.3, 0.03));
  return { view: mul(P, V), gunView: P, shadow, eye, sun: SUN, load, places };
}
/** where the gun's light comes from: it is drawn in the eye's own space */
export const GUN_EYE: [number, number, number] = [0, 0, 0];
