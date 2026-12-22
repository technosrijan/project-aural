import type { Box } from '../sim/map';
import type { Opening } from '../world/facade';
import type { Parts } from '../world/rows';

/**
 * Builds the static world as a vertex-lit mesh and bakes its lighting per vertex.
 *
 * Every box face is cut into a grid of about 1 m cells, and the grid lines also
 * follow the edges of anything touching that face, so a crate standing on the
 * floor gets a vertex row exactly where it meets the floor. Each vertex then gets
 * two numbers, both 0..1:
 *   ao  - how much of the sky it can see (short rays over the hemisphere)
 *   sun - how much of the sun it can see (a few rays in a small cone)
 * The shader multiplies these into the sky and sun light, which gives soft contact
 * shadows and real cast shadows from walls and cover without any shadow maps.
 *
 * Pure TypeScript with no three.js, so it runs in tests and in a worker.
 */

export interface BakeOptions {
  sunDir: [number, number, number];
  /** cell size inside the arena, metres */
  cell: number;
  /** cell size for boxes outside the arena (skyline) */
  farCell: number;
  aoRays: number;
  aoDist: number;
  sunRays: number;
  /** radians, half-angle of the sun cone (soft shadow edges) */
  sunCone: number;
  inside: (x: number, z: number) => boolean;
  /** inside a closed building: wall faces looking in there are never seen */
  hidden: (x: number, z: number) => boolean;
  /** build geometry only; light is left at 1 (lit) */
  skipLight: boolean;
  /** leave out a box's top face (roofs of tall buildings nobody can see from the ground) */
  skipTop: (b: Box) => boolean;
  /** doors and windows to cut out of the walls */
  holes?: readonly Opening[];
  /** blocks parted into houses: where along each side, and the paint of each part */
  parts?: ReadonlyMap<Box, Parts>;
}

export const BAKE_DEFAULTS: BakeOptions = {
  sunDir: [-0.42, 0.78, 0.46],
  cell: 1,
  farCell: 6,
  aoRays: 14,
  aoDist: 2.8,
  sunRays: 4,
  sunCone: 0.05,
  inside: () => true,
  hidden: () => false,
  skipLight: false,
  skipTop: () => false,
};

export interface BakedWorld {
  position: Float32Array;
  normal: Float32Array;
  /** world-planar uv (2 m per repeat) or 0..1 per face for 'box' materials */
  uv: Float32Array;
  /** ao, sun */
  light: Float32Array;
  /** material id per vertex */
  mat: Float32Array;
  /** where the vertex lies on its box face: metres from the middle (two axes), then the half sizes; a side that runs on into another box is pushed far away */
  face: Float32Array;
  index: Uint32Array;
  vertexCount: number;
  triangleCount: number;
  ms: number;
}

// ---- ray vs (possibly x-rotated) box set with a 2D grid broadphase ----

class BoxSet {
  readonly n: number;
  readonly d: Float32Array; // cx cy cz hx hy hz cos sin
  readonly aabb: Float32Array; // minx miny minz maxx maxy maxz
  readonly gridX0: number; readonly gridZ0: number; readonly gw: number; readonly gh: number;
  readonly cellSize = 4;
  readonly cells: Int32Array[];
  private stamp: Int32Array;
  private stampId = 0;
  readonly cand: Int32Array;
  candN = 0;
  maxTop = 0;

  constructor(boxes: readonly Box[]) {
    this.n = boxes.length;
    this.d = new Float32Array(this.n * 8);
    this.aabb = new Float32Array(this.n * 6);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    boxes.forEach((b, i) => {
      const c = Math.cos(b.rx), s = Math.sin(b.rx);
      const k = i * 8;
      this.d[k] = b.cx; this.d[k + 1] = b.cy; this.d[k + 2] = b.cz;
      // shrink a hair so a point on a face is outside the box it lies on
      this.d[k + 3] = b.sx / 2 - 1e-3; this.d[k + 4] = b.sy / 2 - 1e-3; this.d[k + 5] = b.sz / 2 - 1e-3;
      this.d[k + 6] = c; this.d[k + 7] = s;
      const hy = Math.abs(b.sy / 2 * c) + Math.abs(b.sz / 2 * s), hz = Math.abs(b.sy / 2 * s) + Math.abs(b.sz / 2 * c);
      const a = i * 6;
      this.aabb[a] = b.cx - b.sx / 2; this.aabb[a + 1] = b.cy - hy; this.aabb[a + 2] = b.cz - hz;
      this.aabb[a + 3] = b.cx + b.sx / 2; this.aabb[a + 4] = b.cy + hy; this.aabb[a + 5] = b.cz + hz;
      x0 = Math.min(x0, this.aabb[a]); z0 = Math.min(z0, this.aabb[a + 2]);
      x1 = Math.max(x1, this.aabb[a + 3]); z1 = Math.max(z1, this.aabb[a + 5]);
      this.maxTop = Math.max(this.maxTop, this.aabb[a + 4]);
    });
    this.gridX0 = x0; this.gridZ0 = z0;
    this.gw = Math.max(1, Math.ceil((x1 - x0) / this.cellSize));
    this.gh = Math.max(1, Math.ceil((z1 - z0) / this.cellSize));
    const lists: number[][] = Array.from({ length: this.gw * this.gh }, () => []);
    for (let i = 0; i < this.n; i++) {
      const a = i * 6;
      const cx0 = this.cx(this.aabb[a]), cx1 = this.cx(this.aabb[a + 3]);
      const cz0 = this.cz(this.aabb[a + 2]), cz1 = this.cz(this.aabb[a + 5]);
      for (let z = cz0; z <= cz1; z++) for (let x = cx0; x <= cx1; x++) lists[z * this.gw + x].push(i);
    }
    this.cells = lists.map((l) => Int32Array.from(l));
    this.stamp = new Int32Array(this.n);
    this.cand = new Int32Array(this.n);
  }

  cx(x: number): number { return Math.min(this.gw - 1, Math.max(0, Math.floor((x - this.gridX0) / this.cellSize))); }
  cz(z: number): number { return Math.min(this.gh - 1, Math.max(0, Math.floor((z - this.gridZ0) / this.cellSize))); }

  /** collect boxes in the grid cells covering an xz rectangle */
  gather(x0: number, z0: number, x1: number, z1: number): void {
    const id = ++this.stampId;
    this.candN = 0;
    const ax = this.cx(Math.min(x0, x1)), bx = this.cx(Math.max(x0, x1));
    const az = this.cz(Math.min(z0, z1)), bz = this.cz(Math.max(z0, z1));
    for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
      const l = this.cells[z * this.gw + x];
      for (let k = 0; k < l.length; k++) {
        const i = l[k];
        if (this.stamp[i] !== id) { this.stamp[i] = id; this.cand[this.candN++] = i; }
      }
    }
  }

  /** first hit distance among gathered candidates, or Infinity */
  hit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): number {
    const d = this.d;
    let best = far;
    for (let q = 0; q < this.candN; q++) {
      const k = this.cand[q] * 8, c = d[k + 6], sn = d[k + 7];
      const px = ox - d[k], py0 = oy - d[k + 1], pz0 = oz - d[k + 2];
      const py = py0 * c + pz0 * sn, pz = -py0 * sn + pz0 * c;
      const ry = dy * c + dz * sn, rz = -dy * sn + dz * c;
      let tmin = 0, tmax = best;
      const hx = d[k + 3], hy = d[k + 4], hz = d[k + 5];
      if (Math.abs(dx) < 1e-9) { if (px < -hx || px > hx) continue; } else {
        const inv = 1 / dx; let t0 = (-hx - px) * inv, t1 = (hx - px) * inv;
        if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
        if (t0 > tmin) tmin = t0; if (t1 < tmax) tmax = t1; if (tmin > tmax) continue;
      }
      if (Math.abs(ry) < 1e-9) { if (py < -hy || py > hy) continue; } else {
        const inv = 1 / ry; let t0 = (-hy - py) * inv, t1 = (hy - py) * inv;
        if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
        if (t0 > tmin) tmin = t0; if (t1 < tmax) tmax = t1; if (tmin > tmax) continue;
      }
      if (Math.abs(rz) < 1e-9) { if (pz < -hz || pz > hz) continue; } else {
        const inv = 1 / rz; let t0 = (-hz - pz) * inv, t1 = (hz - pz) * inv;
        if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
        if (t0 > tmin) tmin = t0; if (t1 < tmax) tmax = t1; if (tmin > tmax) continue;
      }
      if (tmin < best) best = tmin;
    }
    return best;
  }

  /** is the point strictly inside any gathered box */
  inside(x: number, y: number, z: number, eps: number): boolean {
    const d = this.d;
    for (let q = 0; q < this.candN; q++) {
      const k = this.cand[q] * 8, c = d[k + 6], sn = d[k + 7];
      const px = x - d[k], py0 = y - d[k + 1], pz0 = z - d[k + 2];
      const py = py0 * c + pz0 * sn, pz = -py0 * sn + pz0 * c;
      if (Math.abs(px) < d[k + 3] - eps && Math.abs(py) < d[k + 4] - eps && Math.abs(pz) < d[k + 5] - eps) return true;
    }
    return false;
  }
}

// cosine-weighted hemisphere directions in tangent space (z up), a fixed spiral
function hemisphere(n: number): Float32Array {
  const out = new Float32Array(n * 3);
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt((i + 0.5) / n), phi = i * ga;
    out[i * 3] = r * Math.cos(phi); out[i * 3 + 1] = r * Math.sin(phi); out[i * 3 + 2] = Math.sqrt(Math.max(0, 1 - r * r));
  }
  return out;
}

const axisCuts = (p: Parts, axis: number) => (axis === 0 ? p.xs : p.zs);

/** materials mapped with 0..1 per face instead of world-planar */
export type UvMode = (mat: number) => 'world' | 'box';

export function bakeWorld(boxes: readonly Box[], uvMode: UvMode, opts: Partial<BakeOptions> = {}): BakedWorld {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const o = { ...BAKE_DEFAULTS, ...opts };
  const set = new BoxSet(boxes);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], mat: number[] = [], idx: number[] = [], face: number[] = [];

  const holesOf = new Map<Box, Opening[]>();
  for (const q of o.holes ?? []) { const l = holesOf.get(q.box); if (l) l.push(q); else holesOf.set(q.box, [q]); }
  const loc = [0, 0, 0];
  const world = [0, 0, 0];
  for (let bi = 0; bi < boxes.length; bi++) {
    const b = boxes[bi];
    const h = [b.sx / 2, b.sy / 2, b.sz / 2];
    const c = Math.cos(b.rx), s = Math.sin(b.rx);
    const toWorld = (lx: number, ly: number, lz: number) => {
      world[0] = b.cx + lx; world[1] = b.cy + ly * c - lz * s; world[2] = b.cz + ly * s + lz * c;
    };
    const far = !o.inside(b.cx, b.cz) || b.sx > 150;
    const cell = far ? o.farCell : b.collide ? o.cell : o.cell * 2;
    const mode = uvMode(b.mat);
    for (let a = 0; a < 3; a++) for (const sg of [1, -1]) {
      const p = (a + 1) % 3, q = (a + 2) % 3;
      // world normal
      loc[0] = 0; loc[1] = 0; loc[2] = 0; loc[a] = sg;
      const nx = loc[0], ny = loc[1] * c - loc[2] * s, nz = loc[1] * s + loc[2] * c;
      if (ny < -0.99 && b.cy - h[1] < 0.05 && b.rx === 0) continue; // underside on the ground
      if (ny > 0.99 && b.rx === 0 && o.skipTop(b)) continue;
      // face centre and corners, to cull hidden or outward-facing faces
      loc[a] = sg * h[a]; loc[p] = 0; loc[q] = 0;
      toWorld(loc[0], loc[1], loc[2]);
      const fcx = world[0], fcz = world[2];
      if (!o.inside(fcx, fcz) && (nx * -fcx + nz * (4 - fcz)) < 0 && Math.abs(ny) < 0.5) continue;
      if (Math.abs(ny) < 0.5 && o.hidden(fcx + nx * 0.3, fcz + nz * 0.3)) continue;
      let buried = true;
      const probes = [[0, 0], [-0.98, -0.98], [0.98, -0.98], [0.98, 0.98], [-0.98, 0.98]];
      for (const [u, v] of probes) {
        loc[a] = sg * (h[a] + 0.01); loc[p] = u * h[p]; loc[q] = v * h[q];
        toWorld(loc[0], loc[1], loc[2]);
        set.gather(world[0] - 0.1, world[2] - 0.1, world[0] + 0.1, world[2] + 0.1);
        if (!set.inside(world[0], world[1], world[2], 0.002)) { buried = false; break; }
      }
      if (buried) continue;

      // which of the four sides are real, open edges: just past the side, a hair under the surface, is empty air
      const open = (axis: number, sgn: number, other: number): number => {
        if (far) return 0;
        for (const w of [-0.8, 0, 0.8]) {
          loc[a] = sg * (h[a] - 0.02); loc[axis] = sgn * (h[axis] + 0.02); loc[other] = w * h[other];
          toWorld(loc[0], loc[1], loc[2]);
          set.gather(world[0] - 0.1, world[2] - 0.1, world[0] + 0.1, world[2] + 0.1);
          if (world[1] < 0.01 || set.inside(world[0], world[1], world[2], 0.002)) return 0;
        }
        return 1;
      };
      const FARE = 40;
      const pm = open(p, -1, q) ? 0 : FARE, pp = open(p, 1, q) ? 0 : FARE, qm = open(q, -1, p) ? 0 : FARE, qp = open(q, 1, p) ? 0 : FARE;

      // big faces are cut into chunks so edge splits stay local to where boxes touch
      const CH = 8, C0 = [b.cx, b.cy, b.cz];
      const side = Math.abs(ny) < 0.5 && b.rx === 0, parts = side ? o.parts?.get(b) : undefined, along = a === 0 ? 2 : 0;
      const holes = side ? (holesOf.get(b) ?? []).filter((q) => q.nx * nx + q.nz * nz > 0.9) : [];
      const chunks = (axis: number): number[] => {
        // one chunk ends where one house does and the next begins
        const cuts = parts && axis === along ? (axis === 0 ? parts.xs : parts.zs).map((x) => x - C0[axis]) : [-h[axis], h[axis]], v: number[] = [cuts[0]];
        for (let k = 1; k < cuts.length; k++) { const len = cuts[k] - cuts[k - 1], n = Math.max(1, Math.ceil(len / CH - 1e-6)); for (let i = 1; i <= n; i++) v.push(i === n ? cuts[k] : cuts[k - 1] + (len * i) / n); }
        return v;
      };
      const toneAt = (l: number): number => {
        if (!parts) return b.tone ?? 0;
        const xs = axisCuts(parts, along), t = l + C0[along];
        let k = 0; while (k < xs.length - 2 && t > xs[k + 1]) k++;
        return along === 0 ? parts.tone[k][sg < 0 ? 0 : parts.zs.length - 2] : parts.tone[sg < 0 ? 0 : parts.xs.length - 2][k];
      };
      // world axis of each local axis (rotated boxes only rotate y/z, and use uniform cells)
      const vertical = (axis: number) => b.rx === 0 && axis === 1;
      const splits = (axis: number, lo: number, hi: number, other: number, olo: number, ohi: number): number[] => {
        const v: number[] = [lo, hi], must: number[] = [], touch: number[] = [];
        // the edges of doors and windows come first; the even rows and columns only fill what they leave
        for (const q of holes) {
          const [e0, e1, f0, f1] = axis === 1 ? [q.y0, q.y1, q.a0, q.a1] : [q.a0, q.a1, q.y0, q.y1];
          if (f1 <= C0[other] + olo + 1e-4 || f0 >= C0[other] + ohi - 1e-4) continue;
          for (const e of [e0 - C0[axis], e1 - C0[axis]]) if (e > lo + 1e-3 && e < hi - 1e-3 && !must.some((m) => Math.abs(m - e) < 1e-3)) must.push(e);
        }
        if (vertical(axis)) {
          const y0 = b.cy - h[1];
          for (const y of [0.3, 0.75, 1.4, 2.3, 3.4, 4.8, 6.4, 8, 10, 13, 16, 20, 25]) {
            const l = y0 + y - b.cy;
            if (l > lo + 0.05 && l < hi - 0.05) v.push(l);
          }
        } else {
          const len = hi - lo;
          const n = Math.max(1, Math.ceil(len / cell - 1e-6));
          for (let i = 1; i < n; i++) v.push(lo + (len * i) / n);
        }
        if (b.rx === 0 && !far) {
          const C = [b.cx, b.cy, b.cz];
          const plane = C[a] + sg * h[a];
          const cen = C[axis], c2 = C[other];
          set.gather(b.cx - h[0] - 0.1, b.cz - h[2] - 0.1, b.cx + h[0] + 0.1, b.cz + h[2] + 0.1);
          for (let k = 0; k < set.candN; k++) {
            const j = set.cand[k];
            if (j === bi) continue;
            const A = set.aabb, ja = j * 6;
            if (A[ja + a] > plane + 0.02 || A[ja + 3 + a] < plane - 0.02) continue;
            if (A[ja + other] > c2 + ohi || A[ja + 3 + other] < c2 + olo) continue;
            for (const e of [A[ja + axis] - cen, A[ja + 3 + axis] - cen]) if (e > lo + 0.05 && e < hi - 0.05) (must.length ? touch : v).push(e);
          }
        }
        if (must.length) {
          // where another block meets the wall a row has to run too, or a piece half behind it would be dropped whole
          const out = [lo, hi, ...must], gap = 0.45;
          for (const x of touch) if (out.every((m) => Math.abs(m - x) > 0.012)) out.push(x);
          for (const x of v) if (out.every((m) => Math.abs(m - x) > gap)) out.push(x);
          return out.sort((x, y) => x - y);
        }
        v.sort((x, y) => x - y);
        const out: number[] = [];
        for (const x of v) if (!out.length || x - out[out.length - 1] > 0.04) out.push(x);
        out[out.length - 1] = hi;
        return out;
      };
      const cp = chunks(p), cq = chunks(q);
      const flip = sg < 0;
      for (let ci = 0; ci < cp.length - 1; ci++) for (let cj = 0; cj < cq.length - 1; cj++) {
        const sp = splits(p, cp[ci], cp[ci + 1], q, cq[cj], cq[cj + 1]);
        const sq = splits(q, cq[cj], cq[cj + 1], p, cp[ci], cp[ci + 1]);
        const base = pos.length / 3, tone = toneAt(((along === p ? cp[ci] + cp[ci + 1] : cq[cj] + cq[cj + 1])) / 2);
        for (let j = 0; j < sq.length; j++) for (let i = 0; i < sp.length; i++) {
          loc[a] = sg * h[a]; loc[p] = sp[i]; loc[q] = sq[j];
          toWorld(loc[0], loc[1], loc[2]);
          pos.push(world[0], world[1], world[2]);
          nor.push(nx, ny, nz);
          mat.push(b.mat + 32 * tone);
          face.push(sp[i] + (pm - pp) / 2, sq[j] + (qm - qp) / 2, h[p] + (pm + pp) / 2, h[q] + (qm + qp) / 2);
          if (mode === 'box') {
            uv.push((sp[i] + h[p]) / (2 * h[p]), (sq[j] + h[q]) / (2 * h[q]));
          } else {
            const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
            const X = world[0], Y = world[1], Z = world[2];
            if (b.rx !== 0) uv.push(X * 0.5, loc[2] * 0.5);
            else if (ay >= ax && ay >= az) uv.push(X * 0.5, Z * 0.5);
            else if (ax >= az) uv.push(Z * 0.5 * -Math.sign(nx), Y * 0.5);
            else uv.push(X * 0.5 * Math.sign(nz), Y * 0.5);
          }
        }
        // outward normal = cross(dp, dq) for local axes (a, p, q) cyclic, so flip for the negative face
        const W = sp.length;
        // quads buried inside another box (floor under buildings, walls pressed together) are dropped
        if (!far) {
          loc[a] = sg * h[a]; loc[p] = cp[ci]; loc[q] = cq[cj]; toWorld(loc[0], loc[1], loc[2]);
          const ax0 = world[0], az0 = world[2];
          loc[p] = cp[ci + 1]; loc[q] = cq[cj + 1]; toWorld(loc[0], loc[1], loc[2]);
          set.gather(Math.min(ax0, world[0]) - 0.1, Math.min(az0, world[2]) - 0.1, Math.max(ax0, world[0]) + 0.1, Math.max(az0, world[2]) + 0.1);
        }
        for (let j = 0; j < sq.length - 1; j++) for (let i = 0; i < W - 1; i++) {
          const v0 = base + j * W + i, v1 = v0 + 1, v2 = v0 + W + 1, v3 = v0 + W;
          if (!far) {
            loc[a] = sg * (h[a] + 0.01); loc[p] = (sp[i] + sp[i + 1]) / 2; loc[q] = (sq[j] + sq[j + 1]) / 2;
            toWorld(loc[0], loc[1], loc[2]);
            if (set.inside(world[0], world[1], world[2], 0.002)) continue;
            if (holes.length) { const u = world[along], y = world[1]; if (holes.some((q) => u > q.a0 && u < q.a1 && y > q.y0 && y < q.y1)) continue; }
          }
          if (!flip) idx.push(v0, v1, v2, v0, v2, v3);
          else idx.push(v0, v2, v1, v0, v3, v2);
        }
      }
    }
  }

  // ---- drop vertices no triangle uses ----
  {
    const n0 = pos.length / 3, remap = new Int32Array(n0).fill(-1);
    let n = 0;
    for (let k = 0; k < idx.length; k++) { const v = idx[k]; if (remap[v] < 0) remap[v] = n0 + n++; }
    // keep the original order so the geometry-only and lit passes agree
    let m = 0;
    for (let v = 0; v < n0; v++) if (remap[v] >= 0) remap[v] = m++;
    const P: number[] = new Array(m * 3), N: number[] = new Array(m * 3), U: number[] = new Array(m * 2), M: number[] = new Array(m), F: number[] = new Array(m * 4);
    for (let v = 0; v < n0; v++) {
      const r = remap[v];
      if (r < 0) continue;
      P[r * 3] = pos[v * 3]; P[r * 3 + 1] = pos[v * 3 + 1]; P[r * 3 + 2] = pos[v * 3 + 2];
      N[r * 3] = nor[v * 3]; N[r * 3 + 1] = nor[v * 3 + 1]; N[r * 3 + 2] = nor[v * 3 + 2];
      U[r * 2] = uv[v * 2]; U[r * 2 + 1] = uv[v * 2 + 1]; M[r] = mat[v];
      for (let c = 0; c < 4; c++) F[r * 4 + c] = face[v * 4 + c];
    }
    for (let k = 0; k < idx.length; k++) idx[k] = remap[idx[k]];
    const put = (dst: number[], src: number[]) => { dst.length = src.length; for (let k = 0; k < src.length; k++) dst[k] = src[k]; };
    put(pos, P); put(nor, N); put(uv, U); put(mat, M); put(face, F);
  }

  // ---- bake light per vertex ----
  const vc = pos.length / 3;
  const light = new Float32Array(vc * 2);
  if (o.skipLight) light.fill(1);
  const hemi = hemisphere(o.aoRays);
  const sd = o.sunDir, sl = Math.hypot(sd[0], sd[1], sd[2]);
  const Lx = sd[0] / sl, Ly = sd[1] / sl, Lz = sd[2] / sl;
  // sun cone samples: centre plus a ring
  const sun: number[] = [];
  {
    // tangent basis around L
    const ux = Math.abs(Ly) < 0.9 ? 0 : 1, uy = Math.abs(Ly) < 0.9 ? 1 : 0;
    let tx = uy * Lz - 0 * Ly, ty = 0 * Lx - ux * Lz, tz = ux * Ly - uy * Lx;
    const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    const bx = Ly * tz - Lz * ty, by = Lz * tx - Lx * tz, bz = Lx * ty - Ly * tx;
    for (let i = 0; i < o.sunRays; i++) {
      const ang = (i / o.sunRays) * Math.PI * 2, r = i === 0 ? 0 : o.sunCone;
      let dx = Lx + (tx * Math.cos(ang) + bx * Math.sin(ang)) * r;
      let dy = Ly + (ty * Math.cos(ang) + by * Math.sin(ang)) * r;
      let dz = Lz + (tz * Math.cos(ang) + bz * Math.sin(ang)) * r;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      sun.push(dx, dy, dz);
    }
  }
  for (let v = 0; v < (o.skipLight ? 0 : vc); v++) {
    const nx = nor[v * 3], ny = nor[v * 3 + 1], nz = nor[v * 3 + 2];
    const px = pos[v * 3] + nx * 0.03, py = pos[v * 3 + 1] + ny * 0.03, pz = pos[v * 3 + 2] + nz * 0.03;
    // AO
    let tx: number, ty: number, tz: number;
    if (Math.abs(ny) < 0.9) { tx = nz; ty = 0; tz = -nx; } else { tx = 1; ty = 0; tz = 0; }
    const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const R = o.aoDist;
    set.gather(px - R, pz - R, px + R, pz + R);
    let occ = 0;
    for (let i = 0; i < o.aoRays; i++) {
      const hx = hemi[i * 3], hy = hemi[i * 3 + 1], hz = hemi[i * 3 + 2];
      const dx = tx * hx + bx * hy + nx * hz, dy = ty * hx + by * hy + ny * hz, dz = tz * hx + bz * hy + nz * hz;
      const t = set.hit(px, py, pz, dx, dy, dz, R);
      if (t < R) { const f = 1 - t / R; occ += f * f * 0.6 + 0.4 * f; }
    }
    light[v * 2] = Math.max(0, 1 - occ / o.aoRays * 1.15);
    // sun
    const ndl = nx * Lx + ny * Ly + nz * Lz;
    if (ndl <= 0.0) { light[v * 2 + 1] = 0; continue; }
    const top = set.maxTop + 0.5;
    const farS = Math.max(0.5, (top - py) / Math.max(0.05, Ly));
    set.gather(px, pz, px + Lx * farS, pz + Lz * farS);
    let lit = 0;
    for (let i = 0; i < o.sunRays; i++) {
      const dx = sun[i * 3], dy = sun[i * 3 + 1], dz = sun[i * 3 + 2];
      if (set.hit(px, py, pz, dx, dy, dz, farS * 1.2) >= farS * 1.2) lit++;
    }
    light[v * 2 + 1] = lit / o.sunRays;
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    position: Float32Array.from(pos),
    normal: Float32Array.from(nor),
    uv: Float32Array.from(uv),
    light,
    mat: Float32Array.from(mat),
    face: Float32Array.from(face),
    index: Uint32Array.from(idx),
    vertexCount: vc,
    triangleCount: idx.length / 3,
    ms: t1 - t0,
  };
}
