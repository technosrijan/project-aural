/**
 * What a bullet really meets on a wall. Players and bullets collide with plain blocks; on what is drawn
 * there are trims standing a few centimetres out and doors and windows set back. Given a hit on a block,
 * this finds the drawn piece at that spot, so holes and dust sit on it and take its material.
 */
const REACH = 0.42, TOP = 7;

export class Skin {
  private readonly x0: number; private readonly z0: number; private readonly w: number; private readonly h: number;
  private readonly start: Uint32Array; private readonly list: Uint32Array;
  /** the material of the piece last found */
  mat = -1;

  constructor(private readonly pos: ArrayLike<number>, private readonly idx: ArrayLike<number>, private readonly mats: ArrayLike<number>) {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (let i = 0; i < pos.length; i += 3) { const x = pos[i], z = pos[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    this.x0 = Math.floor(x0); this.z0 = Math.floor(z0); this.w = Math.floor(x1) - this.x0 + 1; this.h = Math.floor(z1) - this.z0 + 1;
    const n = this.w * this.h, count = new Uint32Array(n + 1);
    // two passes over the triangles: how many touch each square metre, then which
    const cells = (t: number, f: (c: number) => void) => {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      if (Math.min(pos[a + 1], pos[b + 1], pos[c + 1]) > TOP) return;
      const i0 = Math.floor(Math.min(pos[a], pos[b], pos[c])) - this.x0, i1 = Math.floor(Math.max(pos[a], pos[b], pos[c])) - this.x0, j0 = Math.floor(Math.min(pos[a + 2], pos[b + 2], pos[c + 2])) - this.z0, j1 = Math.floor(Math.max(pos[a + 2], pos[b + 2], pos[c + 2])) - this.z0;
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 64) return;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * this.w + i);
    };
    for (let t = 0; t < idx.length; t += 3) cells(t, (c) => { count[c + 1]++; });
    for (let c = 0; c < n; c++) count[c + 1] += count[c];
    this.start = count.slice(); this.list = new Uint32Array(count[n]);
    const at = count;
    for (let t = 0; t < idx.length; t += 3) cells(t, (c) => { this.list[at[c]++] = t; });
  }

  /** how far out of the block (+) or back into it (-) the drawn surface stands at a hit point facing n; NaN where nothing is hung there */
  depth(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const { pos, idx } = this;
    let best = NaN;
    this.mat = -1;
    // the ray runs from just outside, straight in; both ends' squares can hold the piece
    const seen = [Math.floor(x + nx * 0.1) - this.x0 + (Math.floor(z + nz * 0.1) - this.z0) * this.w, Math.floor(x - nx * 0.15) - this.x0 + (Math.floor(z - nz * 0.15) - this.z0) * this.w];
    for (let k = 0; k < 2; k++) {
      const c = seen[k];
      if ((k && c === seen[0]) || c < 0 || c >= this.w * this.h) continue;
      for (let q = this.start[c]; q < this.start[c + 1]; q++) {
        const t = this.list[q], a = idx[t] * 3, b = idx[t + 1] * 3, e = idx[t + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[e] - pos[a], vy = pos[e + 1] - pos[a + 1], vz = pos[e + 2] - pos[a + 2];
        // cross(d, v) with d = -n
        const px = -(ny * vz - nz * vy), py = -(nz * vx - nx * vz), pz = -(nx * vy - ny * vx), det = ux * px + uy * py + uz * pz;
        if (det < 1e-7) continue; // looking at its back, or along it
        const wx = x + nx * REACH - pos[a], wy = y + ny * REACH - pos[a + 1], wz = z + nz * REACH - pos[a + 2], s = (wx * px + wy * py + wz * pz) / det;
        if (s < 0 || s > 1) continue;
        const rx = wy * uz - wz * uy, ry = wz * ux - wx * uz, rz = wx * uy - wy * ux, r = -(nx * rx + ny * ry + nz * rz) / det;
        if (r < 0 || s + r > 1) continue;
        const far = (vx * rx + vy * ry + vz * rz) / det, d = REACH - far;
        if (far < 0 || far > 2 * REACH || !(Number.isNaN(best) || d > best)) continue;
        best = d; this.mat = this.mats[idx[t]];
      }
    }
    return best;
  }
}
