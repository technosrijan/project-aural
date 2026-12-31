/**
 * A tiny triangle builder for hand-placed scenery: quads and boxes in a local frame,
 * with uvs in the world shader's convention (0.5 per metre) and a per-vertex
 * light pair (ambient occlusion, sun). Pure TypeScript; no three.js.
 */
export type V3 = [number, number, number];

/** Mat.Window (kept as a number so this file stays free of the maps) */
const GLASS = 17;

export class Geo {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly mat: number[] = [];
  readonly light: number[] = [];
  /** as in worldBake: metres from the middle of the quad on its two axes, then its half sizes */
  readonly face: number[] = [];
  /** first vertex of every quad (for joining up curved surfaces, see smoothFaces) */
  readonly quads: number[] = [];
  readonly idx: number[] = [];
  /** level tops above this are left out: nobody on the map stands high enough to see them */
  lid = Infinity;

  /** what the shop behind the next pane sells (0..3, see facade.ts), or -1 for an ordinary room */
  pane = -1;

  get triangles(): number { return this.idx.length / 3; }

  /** quad a b c d (in order around its edge); flips winding so it faces n */
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, mat: number, uv: [number, number][], ao: number | number[] = 1): void {
    if (n[1] > 0.99 && a[1] > this.lid) return;
    const base = this.pos.length / 3;
    const hp = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2, hq = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / 2;
    this.quads.push(base);
    this.face.push(-hp, -hq, hp, hq, hp, -hq, hp, hq, hp, hq, hp, hq, -hp, hq, hp, hq);
    // a pane of glass carries its own random number instead of a picture: the shader builds the room behind it from that
    if ((mat & 31) === GLASS) { const h = Math.sin((a[0] + c[0]) * 12.9 + (a[1] + c[1]) * 78.2 + (a[2] + c[2]) * 37.7) * 43758.5, r = this.pane < 0 ? h - Math.floor(h) : (this.pane + 0.02 + 0.96 * (h - Math.floor(h))) / 4, s = this.pane < 0 ? 0 : 1; uv = [[r, s], [r, s], [r, s], [r, s]]; }
    // (written out: a town is some 15,000 of these, all made while the game starts)
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    const nx = n[0], ny = n[1], nz = n[2], u0 = uv[0], u1 = uv[1], u2 = uv[2], u3 = uv[3];
    this.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.uv.push(u0[0], u0[1], u1[0], u1[1], u2[0], u2[1], u3[0], u3[1]);
    this.mat.push(mat, mat, mat, mat);
    if (typeof ao === 'number') this.light.push(ao, 1, ao, 1, ao, 1, ao, 1); else this.light.push(ao[0], 1, ao[1], 1, ao[2], 1, ao[3], 1);
    const px = b[0] - a[0], py = b[1] - a[1], pz = b[2] - a[2], qx = c[0] - a[0], qy = c[1] - a[1], qz = c[2] - a[2];
    const cx = py * qz - pz * qy, cy = pz * qx - px * qz, cz = px * qy - py * qx;
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  tri(a: V3, b: V3, c: V3, n: V3, mat: number, uv: [number, number][], ao = 1): void {
    const base = this.pos.length / 3;
    for (const [i, p] of [a, b, c].entries()) {
      this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(uv[i][0], uv[i][1]);
      this.mat.push(mat); this.light.push(ao, 1); this.face.push(0, 0, 40, 40);
    }
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) this.idx.push(base, base + 1, base + 2); else this.idx.push(base, base + 2, base + 1);
  }
}

/**
 * A wall face (or any surface) as a frame: s runs along t, y up, d out along n.
 * Facing the surface, +s is to the viewer's left when n points at the viewer.
 */
export class Frame {
  constructor(readonly o: V3, readonly t: V3, readonly n: V3) {}

  p(s: number, y: number, d: number): V3 {
    const { o, t, n } = this;
    return [o[0] + t[0] * s + n[0] * d, o[1] + y, o[2] + t[2] * s + n[2] * d];
  }

  /** world direction of a local (s, y, d) vector */
  dir(s: number, y: number, d: number): V3 {
    const { t, n } = this;
    const v: V3 = [t[0] * s + n[0] * d, y, t[2] * s + n[2] * d];
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }

  /**
   * Box s0..s1, y0..y1, d0..d1. Faces get planar uvs (0.5 per metre, or 'fit' for 0..1
   * per face). skip: bitmask of faces to leave out (1 back, 2 front, 4 bottom, 8 top, 16 -s, 32 +s).
   */
  box(g: Geo, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, mat: number,
    opt: { fit?: boolean; skip?: number; ao?: number; aoLow?: number } = {}): void {
    const k = opt.fit ? null : 0.5, skip = opt.skip ?? 0, ao = opt.ao ?? 1, lo = opt.aoLow ?? ao;
    const P = (s: number, y: number, d: number) => this.p(s, y, d);
    const U = (a: number, b: number, a0: number, a1: number, b0: number, b1: number): [number, number] =>
      k ? [a * k, b * k] : [(a - a0) / (a1 - a0 || 1), (b - b0) / (b1 - b0 || 1)];
    const aoY = (y: number) => (y <= y0 + 1e-6 ? lo : ao);
    // front (+d) and back (-d)
    for (const [d, bit, sg] of [[d1, 2, 1], [d0, 1, -1]] as const) {
      if (skip & bit) continue;
      this.qd(g, P(s0, y0, d), P(s1, y0, d), P(s1, y1, d), P(s0, y1, d), this.dir(0, 0, sg), mat,
        [U(s0, y0, s0, s1, y0, y1), U(s1, y0, s0, s1, y0, y1), U(s1, y1, s0, s1, y0, y1), U(s0, y1, s0, s1, y0, y1)], [aoY(y0), aoY(y0), aoY(y1), aoY(y1)]);
    }
    // sides
    for (const [s, bit, sg] of [[s0, 16, -1], [s1, 32, 1]] as const) {
      if (skip & bit) continue;
      this.qd(g, P(s, y0, d0), P(s, y0, d1), P(s, y1, d1), P(s, y1, d0), this.dir(sg, 0, 0), mat,
        [U(d0, y0, d0, d1, y0, y1), U(d1, y0, d0, d1, y0, y1), U(d1, y1, d0, d1, y0, y1), U(d0, y1, d0, d1, y0, y1)], [aoY(y0), aoY(y0), aoY(y1), aoY(y1)]);
    }
    if (!(skip & 8)) this.qd(g, P(s0, y1, d0), P(s1, y1, d0), P(s1, y1, d1), P(s0, y1, d1), [0, 1, 0], mat,
      [U(s0, d0, s0, s1, d0, d1), U(s1, d0, s0, s1, d0, d1), U(s1, d1, s0, s1, d0, d1), U(s0, d1, s0, s1, d0, d1)], ao);
    if (!(skip & 4)) this.qd(g, P(s0, y0, d0), P(s1, y0, d0), P(s1, y0, d1), P(s0, y0, d1), [0, -1, 0], mat,
      [U(s0, d0, s0, s1, d0, d1), U(s1, d0, s0, s1, d0, d1), U(s1, d1, s0, s1, d0, d1), U(s0, d1, s0, s1, d0, d1)], lo * 0.8);
  }

  private qd(g: Geo, a: V3, b: V3, c: V3, d: V3, n: V3, mat: number, uv: [number, number][], ao: number | number[]): void {
    g.quad(a, b, c, d, n, mat, uv, ao);
  }
}

/**
 * Quads that carry on into each other (the sides of a round tower, a dome) are not separate
 * faces: the side they share stops counting as an edge, so no edge wear is painted along it.
 * from: the first quad to look at.
 */
export function smoothFaces(g: Geo, from = 0): void {
  const key = (v: number) => `${Math.round(g.pos[v * 3] * 50)},${Math.round(g.pos[v * 3 + 1] * 50)},${Math.round(g.pos[v * 3 + 2] * 50)}`;
  const sides = new Map<string, [number, number][]>();
  for (let i = from; i < g.quads.length; i++) for (let q = g.quads[i], k = 0; k < 4; k++) {
    const a = key(q + k), b = key(q + (k + 1) % 4), id = a < b ? a + '|' + b : b + '|' + a;
    const l = sides.get(id); if (l) l.push([q, k]); else sides.set(id, [[q, k]]);
  }
  const FARE = 40;
  for (const l of sides.values()) {
    if (l.length < 2) continue;
    for (const [q, k] of l) {
      const n = q * 3;
      if (!l.some(([r]) => r !== q && g.nor[n] * g.nor[r * 3] + g.nor[n + 1] * g.nor[r * 3 + 1] + g.nor[n + 2] * g.nor[r * 3 + 2] > 0.55)) continue;
      // sides in order: 0 is -q, 1 is +p, 2 is +q, 3 is -p
      const ax = k % 2 ? 0 : 1, sg = k === 1 || k === 2 ? 1 : -1;
      for (let v = q; v < q + 4; v++) { g.face[v * 4 + ax] -= sg * FARE / 2; g.face[v * 4 + 2 + ax] += FARE / 2; }
    }
  }
}
