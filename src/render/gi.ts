import type { Box } from '../sim/map';

/**
 * Indirect light, worked out offline (scripts/bakeLight.ts) and shipped with each map.
 *
 * For every vertex of the static world: how much light arrives from the sky it can see and
 * from the sunlit things around it, in colour, so a white wall across from a sunny red one
 * warms up and a covered passage goes deep and cool. The same is stored on a grid of points
 * in the air (up, down and four sides), which lights the characters and the gun in your hands.
 *
 * Pure TypeScript: rays against the map's boxes, walked cell by cell through a 2D grid.
 */
export type RGB = [number, number, number];

export interface GiScene {
  boxes: readonly Box[];
  /** diffuse colour of a box where a ray meets it (linear) */
  albedo(b: Box, nx: number, ny: number, nz: number, x: number, y: number, z: number): RGB;
  sunDir: RGB; sun: RGB;
  /** light from the open sky in a direction (y up) */
  sky(x: number, y: number, z: number): RGB;
  /** soft fill for the darkest corners */
  fill: RGB;
  /** small lights: x y z strength r g b, reach in metres */
  lamps: { p: RGB; k: number; c: RGB; reach: number }[];
}

const CELL = 3;

export class RayGrid {
  readonly d: Float64Array;
  private readonly cells: Int32Array[];
  private readonly x0: number; private readonly z0: number; private readonly w: number; private readonly h: number;
  private readonly stamp: Int32Array; private id = 0;
  hitBox = -1; hnx = 0; hny = 0; hnz = 0;

  constructor(readonly boxes: readonly Box[]) {
    const n = boxes.length;
    this.d = new Float64Array(n * 8);
    this.stamp = new Int32Array(n);
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    const ab: number[][] = boxes.map((b, i) => {
      const c = Math.cos(b.rx), s = Math.sin(b.rx);
      this.d.set([b.cx, b.cy, b.cz, b.sx / 2, b.sy / 2, b.sz / 2, c, s], i * 8);
      const hz = Math.abs(b.sy / 2 * s) + Math.abs(b.sz / 2 * c);
      return [b.cx - b.sx / 2, b.cz - hz, b.cx + b.sx / 2, b.cz + hz];
    });
    for (const a of ab) { x0 = Math.min(x0, a[0]); z0 = Math.min(z0, a[1]); x1 = Math.max(x1, a[2]); z1 = Math.max(z1, a[3]); }
    this.x0 = x0; this.z0 = z0; this.w = Math.ceil((x1 - x0) / CELL) + 1; this.h = Math.ceil((z1 - z0) / CELL) + 1;
    const l: number[][] = Array.from({ length: this.w * this.h }, () => []);
    ab.forEach((a, i) => {
      for (let z = Math.floor((a[1] - z0) / CELL); z <= Math.floor((a[3] - z0) / CELL); z++) for (let x = Math.floor((a[0] - x0) / CELL); x <= Math.floor((a[2] - x0) / CELL); x++) l[z * this.w + x].push(i);
    });
    this.cells = l.map((q) => Int32Array.from(q));
  }

  inside(x: number, y: number, z: number, e = 0.002): boolean {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return false;
    for (const b of this.cells[j * this.w + i]) {
      const k = b * 8, d = this.d, px = x - d[k], qy = y - d[k + 1], qz = z - d[k + 2], py = qy * d[k + 6] + qz * d[k + 7], pz = -qy * d[k + 7] + qz * d[k + 6];
      if (Math.abs(px) < d[k + 3] - e && Math.abs(py) < d[k + 4] - e && Math.abs(pz) < d[k + 5] - e) return true;
    }
    return false;
  }

  /** nearest hit within far (else far); any: stop at the first one found */
  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, any = false): number {
    const id = ++this.id, d = this.d;
    let i = Math.floor((ox - this.x0) / CELL), j = Math.floor((oz - this.z0) / CELL);
    const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
    const tdx = dx ? Math.abs(CELL / dx) : Infinity, tdz = dz ? Math.abs(CELL / dz) : Infinity;
    let tx = dx ? ((i + (dx > 0 ? 1 : 0)) * CELL + this.x0 - ox) / dx : Infinity, tz = dz ? ((j + (dz > 0 ? 1 : 0)) * CELL + this.z0 - oz) / dz : Infinity;
    let best = far, t = 0;
    this.hitBox = -1;
    for (let guard = 0; guard < 400; guard++) {
      if (i >= 0 && j >= 0 && i < this.w && j < this.h) {
        const l = this.cells[j * this.w + i];
        for (let q = 0; q < l.length; q++) {
          const b = l[q];
          if (this.stamp[b] === id) continue;
          this.stamp[b] = id;
          const k = b * 8, c = d[k + 6], s = d[k + 7];
          const px = ox - d[k], qy = oy - d[k + 1], qz = oz - d[k + 2], py = qy * c + qz * s, pz = -qy * s + qz * c;
          const ry = dy * c + dz * s, rz = -dy * s + dz * c;
          let a = -1e9, e = best, ax = 0, sg = 0;
          const o = [px, py, pz], r = [dx, ry, rz];
          let miss = false;
          for (let m = 0; m < 3; m++) {
            const h = d[k + 3 + m];
            if (Math.abs(r[m]) < 1e-9) { if (Math.abs(o[m]) > h) { miss = true; break; } continue; }
            const inv = 1 / r[m]; let t0 = (-h - o[m]) * inv, t1 = (h - o[m]) * inv;
            if (t0 > t1) { const w = t0; t0 = t1; t1 = w; }
            if (t0 > a) { a = t0; ax = m; sg = r[m] > 0 ? -1 : 1; }
            if (t1 < e) e = t1;
            if (a > e) { miss = true; break; }
          }
          if (miss || a < 1e-5 || a >= best) continue;
          best = a; this.hitBox = b;
          const n = [0, 0, 0]; n[ax] = sg;
          this.hnx = n[0]; this.hny = n[1] * c - n[2] * s; this.hnz = n[1] * s + n[2] * c;
          if (any) return best;
        }
      } else if ((i < 0 && si < 0) || (j < 0 && sj < 0) || (i >= this.w && si > 0) || (j >= this.h && sj > 0)) break;
      t = Math.min(tx, tz);
      if (t > best) break;
      if (tx < tz) { tx += tdx; i += si; } else { tz += tdz; j += sj; }
      if (oy + dy * t > 60) break;
    }
    return best;
  }
}

const FAR = 90;

/** the grid of points in the air: PX x PZ columns, PY heights, six directions each */
export const PROBE = { x0: -41, z0: -73, dx: 1.5, nx: 56, nz: 82, ys: [1.1, 2.9, 5.2] as const };
export const PROBE_N = PROBE.nx * PROBE.nz * PROBE.ys.length;
/** +x -x +y -y +z -z */
const DIR6: readonly RGB[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

function spiral(n: number): Float64Array {
  const o = new Float64Array(n * 3), ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) { const r = Math.sqrt((i + 0.5) / n), f = i * ga; o[i * 3] = r * Math.cos(f); o[i * 3 + 1] = r * Math.sin(f); o[i * 3 + 2] = Math.sqrt(1 - r * r); }
  return o;
}

export class GiBaker {
  readonly grid: RayGrid;
  /** probe light, rgb per direction per point; null until baked (the second bounce reads it) */
  probes: Float32Array | null = null;
  private readonly out: RGB = [0, 0, 0];

  constructor(private readonly s: GiScene) { this.grid = new RayGrid(s.boxes); }

  /** light arriving over the hemisphere around n, as the world shader counts it (an open sky gives the sky's colour) */
  gather(x: number, y: number, z: number, nx: number, ny: number, nz: number, dirs: Float64Array): RGB {
    const { s, grid: g, out } = this, n = dirs.length / 3;
    let tx = 1, ty = 0, tz = 0;
    if (Math.abs(ny) < 0.9) { const l = Math.hypot(nz, nx) || 1; tx = nz / l; ty = 0; tz = -nx / l; }
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    let r0 = 0, r1 = 0, r2 = 0;
    for (let i = 0; i < n; i++) {
      const a = dirs[i * 3], b = dirs[i * 3 + 1], c = dirs[i * 3 + 2];
      const dx = tx * a + bx * b + nx * c, dy = ty * a + by * b + ny * c, dz = tz * a + bz * b + nz * c;
      const t = g.cast(x, y, z, dx, dy, dz, FAR);
      if (g.hitBox < 0) { const k = s.sky(dx, dy, dz); r0 += k[0]; r1 += k[1]; r2 += k[2]; continue; }
      const bo = s.boxes[g.hitBox], hx = g.hnx, hy = g.hny, hz = g.hnz;
      const px = x + dx * t + hx * 0.01, py = y + dy * t + hy * 0.01, pz = z + dz * t + hz * 0.01;
      const al = s.albedo(bo, hx, hy, hz, px, py, pz);
      const ndl = hx * s.sunDir[0] + hy * s.sunDir[1] + hz * s.sunDir[2];
      let lit = 0;
      if (ndl > 0) { g.cast(px, py, pz, s.sunDir[0], s.sunDir[1], s.sunDir[2], FAR, true); if (g.hitBox < 0) lit = ndl; }
      const am = this.probes ? this.sample(px + hx * 0.5, py + hy * 0.5, pz + hz * 0.5, hx, hy, hz) : AMB0;
      r0 += al[0] * (s.sun[0] * lit + am[0]); r1 += al[1] * (s.sun[1] * lit + am[1]); r2 += al[2] * (s.sun[2] * lit + am[2]);
    }
    out[0] = r0 / n; out[1] = r1 / n; out[2] = r2 / n;
    for (const l of s.lamps) {
      const ex = l.p[0] - x, ey = l.p[1] - y, ez = l.p[2] - z, d2 = ex * ex + ey * ey + ez * ez, k = Math.max(0, 1 - d2 / (l.reach * l.reach));
      if (k <= 0) continue;
      const dl = Math.sqrt(d2) || 1, nd = Math.max(0, (nx * ex + ny * ey + nz * ez) / dl);
      g.cast(x, y, z, ex / dl, ey / dl, ez / dl, dl - 0.3, true);
      const q = l.k * k * k * (0.25 + 0.75 * nd) * (g.hitBox < 0 ? 1 : 0.15);
      out[0] += l.c[0] * q; out[1] += l.c[1] * q; out[2] += l.c[2] * q;
    }
    // no corner goes black: the darker it is, the more of a soft fill it gets, so a player always reads against it
    const f = s.fill, w = Math.exp(-(0.3 * out[0] + 0.59 * out[1] + 0.11 * out[2]) / 0.3);
    out[0] += f[0] * w; out[1] += f[1] * w; out[2] += f[2] * w;
    return out;
  }

  /** the probes' light for a surface facing n at a point (nearest points blended across the floor) */
  sample(x: number, y: number, z: number, nx: number, ny: number, nz: number): RGB {
    const P = this.probes!, u = (x - PROBE.x0) / PROBE.dx - 0.5, v = (z - PROBE.z0) / PROBE.dx - 0.5;
    const i0 = Math.max(0, Math.min(PROBE.nx - 2, Math.floor(u))), j0 = Math.max(0, Math.min(PROBE.nz - 2, Math.floor(v)));
    const fu = Math.max(0, Math.min(1, u - i0)), fv = Math.max(0, Math.min(1, v - j0));
    const lv = y < 2 ? 0 : y < 4 ? 1 : 2;
    const r: RGB = [0, 0, 0];
    const wx = nx * nx, wy = ny * ny, wz = nz * nz;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const w = (a ? fu : 1 - fu) * (b ? fv : 1 - fv), k = ((lv * PROBE.nz + j0 + b) * PROBE.nx + i0 + a) * 18;
      const kx = k + (nx > 0 ? 0 : 3), ky = k + 6 + (ny > 0 ? 0 : 3), kz = k + 12 + (nz > 0 ? 0 : 3);
      for (let c = 0; c < 3; c++) r[c] += w * (P[kx + c] * wx + P[ky + c] * wy + P[kz + c] * wz);
    }
    return r;
  }

  bakeProbes(rays: number): Float32Array {
    const dirs = spiral(rays), P = new Float32Array(PROBE_N * 18), ok = new Uint8Array(PROBE_N);
    PROBE.ys.forEach((y, l) => {
      for (let j = 0; j < PROBE.nz; j++) for (let i = 0; i < PROBE.nx; i++) {
        const x = PROBE.x0 + (i + 0.5) * PROBE.dx, z = PROBE.z0 + (j + 0.5) * PROBE.dx, k = (l * PROBE.nz + j) * PROBE.nx + i;
        if (this.grid.inside(x, y, z)) continue;
        ok[k] = 1;
        DIR6.forEach((d, q) => { const g = this.gather(x, y, z, d[0], d[1], d[2], dirs); P[k * 18 + q * 3] = g[0]; P[k * 18 + q * 3 + 1] = g[1]; P[k * 18 + q * 3 + 2] = g[2]; });
      }
    });
    // points inside walls take their neighbours' light, so nothing standing near a wall goes black
    for (let pass = 0; pass < 6; pass++) {
      const add: number[] = [];
      for (let l = 0; l < PROBE.ys.length; l++) for (let j = 0; j < PROBE.nz; j++) for (let i = 0; i < PROBE.nx; i++) {
        const k = (l * PROBE.nz + j) * PROBE.nx + i;
        if (ok[k]) continue;
        let n = 0; const acc = new Float64Array(18);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = i + a, jj = j + b, q = (l * PROBE.nz + jj) * PROBE.nx + ii;
          if (ii < 0 || jj < 0 || ii >= PROBE.nx || jj >= PROBE.nz || !ok[q]) continue;
          n++; for (let c = 0; c < 18; c++) acc[c] += P[q * 18 + c];
        }
        if (n) { for (let c = 0; c < 18; c++) P[k * 18 + c] = acc[c] / n; add.push(k); }
      }
      if (!add.length) break;
      for (const k of add) ok[k] = 1;
    }
    return P;
  }

  /** light per vertex; idx lets a vertex buried in a wall take the light of the triangle it belongs to */
  bakeVerts(pos: ArrayLike<number>, nor: ArrayLike<number>, idx: ArrayLike<number>, rays: number, from = 0, to = pos.length / 3): Float32Array {
    const dirs = spiral(rays), n = pos.length / 3, L = new Float32Array(n * 3), bad = new Uint8Array(n);
    const seen = new Map<string, number>();
    for (let v = from; v < to; v++) {
      const nx = nor[v * 3], ny = nor[v * 3 + 1], nz = nor[v * 3 + 2];
      const x = pos[v * 3] + nx * 0.04, y = pos[v * 3 + 1] + ny * 0.04, z = pos[v * 3 + 2] + nz * 0.04;
      if (this.grid.inside(x, y, z)) { bad[v] = 1; continue; }
      const key = `${Math.round(x * 12)},${Math.round(y * 12)},${Math.round(z * 12)},${Math.round(nx * 4)},${Math.round(ny * 4)},${Math.round(nz * 4)}`;
      const was = seen.get(key);
      if (was !== undefined) { L[v * 3] = L[was * 3]; L[v * 3 + 1] = L[was * 3 + 1]; L[v * 3 + 2] = L[was * 3 + 2]; continue; }
      seen.set(key, v);
      const g = this.gather(x, y, z, nx, ny, nz, dirs);
      L[v * 3] = g[0]; L[v * 3 + 1] = g[1]; L[v * 3 + 2] = g[2];
    }
    for (let pass = 0; pass < 3; pass++) {
      const sum = new Map<number, number[]>();
      for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) {
        const v = idx[t + a];
        if (!bad[v]) continue;
        for (let b = 1; b < 3; b++) { const w = idx[t + (a + b) % 3]; if (bad[w]) continue; const s = sum.get(v) ?? [0, 0, 0, 0]; s[0] += L[w * 3]; s[1] += L[w * 3 + 1]; s[2] += L[w * 3 + 2]; s[3]++; sum.set(v, s); }
      }
      if (!sum.size) break;
      for (const [v, s] of sum) { for (let c = 0; c < 3; c++) L[v * 3 + c] = s[c] / s[3] * 0.85; bad[v] = 0; }
    }
    // corners sunk in a wall whose whole face is sunk too: the light of the air beside them
    if (this.probes) for (let v = from; v < to; v++) if (bad[v]) {
      const nx = nor[v * 3], ny = nor[v * 3 + 1], nz = nor[v * 3 + 2], q = this.sample(pos[v * 3] + nx * 0.8, pos[v * 3 + 1] + ny * 0.8, pos[v * 3 + 2] + nz * 0.8, nx, ny, nz);
      for (let c = 0; c < 3; c++) L[v * 3 + c] = q[c];
    }
    // and a floor under it all
    const f = this.s.fill;
    for (let v = from; v < to; v++) for (let c = 0; c < 3; c++) L[v * 3 + c] = Math.max(L[v * 3 + c], f[c] * 0.6);
    return L;
  }
}
const AMB0: RGB = [0.16, 0.17, 0.19];

/** light as a byte: a square root keeps the dark end smooth; 2 is the brightest stored */
export const enc = (x: number): number => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, x) / 2) * 255)));
