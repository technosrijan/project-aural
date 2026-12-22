import { Box3, BufferAttribute, BufferGeometry, Line3, Ray, Vector3 } from 'three';
import { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';
import type { Box } from './map';
import { buildCollisionPositions } from './boxGeometry';

/**
 * Static world collision over every colliding triangle in the map.
 * The capsule solver pushes a capsule out of triangles. Candidates come from a
 * flat xz grid (4 m cells) instead of the BVH's shapecast, which allocates a
 * callback object, a closure and two helper functions per node it visits. The
 * grid walk allocates nothing. The BVH is kept only as a reference for tests.
 */
export class CollisionWorld {
  readonly bvh: MeshBVH;
  readonly geometry: BufferGeometry;

  // capsule query state
  private readonly seg = new Line3();
  private readonly box = new Box3();
  private readonly triPoint = new Vector3();
  private readonly capPoint = new Vector3();
  private readonly dir = new Vector3();
  private radius = 0.35;
  private stepHeight = 0.35;
  private readonly faceNormal = new Vector3();
  /** walkable contacts within this gap count as ground without being pushed */
  private skin = 0.02;
  private cosWalkable = 0.69;
  private pushedAny = false;
  /** sum of push directions on this resolve (unnormalised); used for ground and wall tests */
  readonly groundNormal = new Vector3();
  groundContact = false;
  wallContact = false;
  readonly wallNormal = new Vector3();

  // triangle grid: positions (9 floats per triangle), bounds (6 per triangle), cells in CSR form
  private readonly tris: Float32Array;
  private readonly triBox: Float32Array;
  private readonly gx0: number;
  private readonly gz0: number;
  private readonly gnx: number;
  private readonly gnz: number;
  private readonly cellStart: Int32Array;
  private readonly cellTris: Int32Array;
  private readonly stamp: Uint32Array;
  private stampId = 0;
  private readonly tri = new ExtendedTriangle();
  private static readonly CELL = 4;

  // ray query state
  private readonly ray = new Ray();

  // the colliding boxes, for rays: centre, half size, rotation about x (cos, sin); 8 floats each
  /** the boxes rays can hit, in hitBox's order */
  readonly solid: readonly Box[];
  private readonly rb: Float32Array;
  private readonly rbCount: number;

  constructor(boxes: readonly Box[]) {
    const solid = this.solid = boxes.filter((b) => b.collide);
    this.rbCount = solid.length;
    this.rb = new Float32Array(solid.length * 8);
    solid.forEach((b, i) => {
      this.rb.set([b.cx, b.cy, b.cz, b.sx / 2, b.sy / 2, b.sz / 2, Math.cos(b.rx), Math.sin(b.rx)], i * 8);
    });
    const pos = buildCollisionPositions(boxes);
    this.tris = pos;
    const nt = pos.length / 9;
    this.triBox = new Float32Array(nt * 6);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let t = 0; t < nt; t++) {
      const o = t * 9, b = t * 6;
      for (let a = 0; a < 3; a++) {
        const lo = Math.min(pos[o + a], pos[o + 3 + a], pos[o + 6 + a]);
        const hi = Math.max(pos[o + a], pos[o + 3 + a], pos[o + 6 + a]);
        this.triBox[b + a] = lo; this.triBox[b + 3 + a] = hi;
      }
      x0 = Math.min(x0, this.triBox[b]); z0 = Math.min(z0, this.triBox[b + 2]);
      x1 = Math.max(x1, this.triBox[b + 3]); z1 = Math.max(z1, this.triBox[b + 5]);
    }
    const C = CollisionWorld.CELL;
    this.gx0 = x0; this.gz0 = z0;
    this.gnx = Math.max(1, Math.ceil((x1 - x0) / C)); this.gnz = Math.max(1, Math.ceil((z1 - z0) / C));
    const ncell = this.gnx * this.gnz;
    const counts = new Int32Array(ncell + 1);
    const span = (t: number, f: (c: number) => void) => {
      const b = t * 6;
      const cx0 = this.cellX(this.triBox[b]), cx1 = this.cellX(this.triBox[b + 3]);
      const cz0 = this.cellZ(this.triBox[b + 2]), cz1 = this.cellZ(this.triBox[b + 5]);
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) f(cz * this.gnx + cx);
    };
    for (let t = 0; t < nt; t++) span(t, (c) => { counts[c + 1]++; });
    for (let c = 0; c < ncell; c++) counts[c + 1] += counts[c];
    this.cellStart = counts;
    this.cellTris = new Int32Array(counts[ncell]);
    const fill = counts.slice(0, ncell);
    for (let t = 0; t < nt; t++) span(t, (c) => { this.cellTris[fill[c]++] = t; });
    this.stamp = new Uint32Array(nt);

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos.slice(), 3));
    this.geometry = g;
    this.bvh = new MeshBVH(g, { targetLeafSize: 8 });
  }

  /**
   * Pushes a capsule (feet position `pos`, given radius and height) out of the world.
   * Modifies pos in place. Returns true if anything was touched.
   * After the call, groundContact / wallContact describe what was touched.
   */
  resolveCapsule(pos: Vector3, radius: number, height: number, cosWalkable: number, stepHeight = 0, iterations = 4): boolean {
    this.radius = radius;
    this.stepHeight = stepHeight;
    this.cosWalkable = cosWalkable;
    this.groundContact = false;
    this.wallContact = false;
    this.groundNormal.set(0, 0, 0);
    this.wallNormal.set(0, 0, 0);
    this.seg.start.set(pos.x, pos.y + radius, pos.z);
    this.seg.end.set(pos.x, pos.y + height - radius, pos.z);
    let touched = false;
    for (let i = 0; i < iterations; i++) {
      this.pushedAny = false;
      this.updateBox();
      this.cast(false, 0);
      if (!this.pushedAny) break;
      touched = true;
    }
    pos.set(this.seg.start.x, this.seg.start.y - radius, this.seg.start.z);
    return touched;
  }

  /** True if a capsule at pos would overlap the world (no push applied). */
  overlapsCapsule(pos: Vector3, radius: number, height: number): boolean {
    this.radius = radius;
    this.seg.start.set(pos.x, pos.y + radius, pos.z);
    this.seg.end.set(pos.x, pos.y + height - radius, pos.z);
    this.updateBox();
    return this.cast(true, (radius - 0.01) * (radius - 0.01));
  }

  private cellX(x: number): number { return Math.min(this.gnx - 1, Math.max(0, Math.floor((x - this.gx0) / CollisionWorld.CELL))); }
  private cellZ(z: number): number { return Math.min(this.gnz - 1, Math.max(0, Math.floor((z - this.gz0) / CollisionWorld.CELL))); }

  /**
   * Visits each triangle near the query box once. overlap: returns true at the
   * first triangle closer than sqrt(r2) to the segment. Otherwise feeds every
   * triangle whose bounds touch the (moving) query box to onTriangle.
   */
  private cast(overlap: boolean, r2: number): boolean {
    const box = this.box, tb = this.triBox, P = this.tris, tri = this.tri, st = this.stamp;
    // a push moves the box a little during the walk, so take one extra metre of cells
    const cx0 = this.cellX(box.min.x - 1), cx1 = this.cellX(box.max.x + 1);
    const cz0 = this.cellZ(box.min.z - 1), cz1 = this.cellZ(box.max.z + 1);
    if (++this.stampId >= 0xffffffff) { st.fill(0); this.stampId = 1; }
    const id = this.stampId;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = cz * this.gnx + cx;
        for (let k = this.cellStart[c], e = this.cellStart[c + 1]; k < e; k++) {
          const t = this.cellTris[k];
          if (st[t] === id) continue;
          const b = t * 6;
          if (tb[b] > box.max.x || tb[b + 3] < box.min.x || tb[b + 1] > box.max.y || tb[b + 4] < box.min.y
            || tb[b + 2] > box.max.z || tb[b + 5] < box.min.z) continue;
          st[t] = id;
          const o = t * 9;
          tri.a.set(P[o], P[o + 1], P[o + 2]);
          tri.b.set(P[o + 3], P[o + 4], P[o + 5]);
          tri.c.set(P[o + 6], P[o + 7], P[o + 8]);
          tri.needsUpdate = true;
          if (overlap) {
            const d = tri.closestPointToSegment(this.seg, this.triPoint, this.capPoint);
            if (d * d < r2) return true;
          } else this.onTriangle(tri);
        }
      }
    }
    return false;
  }

  /** Surface normal of the last raycast hit (facing the ray's origin). */
  readonly hitNormal = new Vector3(0, 1, 0);

  /**
   * Distance along a ray to the first world hit, or Infinity. Also stores the
   * hit's surface normal in hitNormal (facing the ray's origin).
   * The map is made of boxes, so this tests the boxes directly (slab test, each
   * box in its own frame): no allocation at all, unlike the BVH ray query, which
   * makes a new hit object per call. Rays that start inside a box ignore it.
   */
  /** the box the last raycast() hit (for bullets going through: exitOfHit) */
  hitBox = -1;

  raycast(origin: Vector3, direction: Vector3, far: number): number {
    const rb = this.rb;
    this.hitBox = -1;
    let best = far, axis = -1, sign = 0, bc = 1, bs = 0;
    for (let i = 0; i < this.rbCount; i++) {
      const k = i * 8, c = rb[k + 6], sn = rb[k + 7];
      // origin and direction in the box frame (rotate by -rx about x)
      const px = origin.x - rb[k], py0 = origin.y - rb[k + 1], pz0 = origin.z - rb[k + 2];
      const py = py0 * c + pz0 * sn, pz = -py0 * sn + pz0 * c;
      const dx = direction.x, dy = direction.y * c + direction.z * sn, dz = -direction.y * sn + direction.z * c;
      let tmin = 0, tmax = best, ax = -1, sg = 0;
      // x slab
      const hx = rb[k + 3], hy = rb[k + 4], hz = rb[k + 5];
      if (Math.abs(dx) < 1e-9) { if (px < -hx || px > hx) continue; }
      else {
        const inv = 1 / dx;
        let t0 = (-hx - px) * inv, t1 = (hx - px) * inv, s0 = -1;
        if (t0 > t1) { const t = t0; t0 = t1; t1 = t; s0 = 1; }
        if (t0 > tmin) { tmin = t0; ax = 0; sg = s0; }
        if (t1 < tmax) tmax = t1;
        if (tmin > tmax) continue;
      }
      if (Math.abs(dy) < 1e-9) { if (py < -hy || py > hy) continue; }
      else {
        const inv = 1 / dy;
        let t0 = (-hy - py) * inv, t1 = (hy - py) * inv, s0 = -1;
        if (t0 > t1) { const t = t0; t0 = t1; t1 = t; s0 = 1; }
        if (t0 > tmin) { tmin = t0; ax = 1; sg = s0; }
        if (t1 < tmax) tmax = t1;
        if (tmin > tmax) continue;
      }
      if (Math.abs(dz) < 1e-9) { if (pz < -hz || pz > hz) continue; }
      else {
        const inv = 1 / dz;
        let t0 = (-hz - pz) * inv, t1 = (hz - pz) * inv, s0 = -1;
        if (t0 > t1) { const t = t0; t0 = t1; t1 = t; s0 = 1; }
        if (t0 > tmin) { tmin = t0; ax = 2; sg = s0; }
        if (t1 < tmax) tmax = t1;
        if (tmin > tmax) continue;
      }
      if (ax < 0) continue; // started inside this box
      if (tmin < best) { best = tmin; axis = ax; sign = sg; bc = c; bs = sn; this.hitBox = i; }
    }
    if (axis < 0) return Infinity;
    // face normal in the box frame (sign is the face the ray enters), back to world
    const n = this.hitNormal;
    if (axis === 0) n.set(sign, 0, 0);
    else if (axis === 1) n.set(0, sign * bc, sign * bs);
    else n.set(0, -sign * bs, sign * bc);
    return best;
  }

  /**
   * How far along the ray the box hit by the last raycast() ends: the far side of
   * that wall or crate. Infinity if the last raycast hit nothing.
   */
  exitOfHit(origin: Vector3, direction: Vector3): number {
    const i = this.hitBox;
    if (i < 0) return Infinity;
    const rb = this.rb, k = i * 8, c = rb[k + 6], sn = rb[k + 7];
    const px = origin.x - rb[k], py0 = origin.y - rb[k + 1], pz0 = origin.z - rb[k + 2];
    const p = [px, py0 * c + pz0 * sn, -py0 * sn + pz0 * c];
    const d = [direction.x, direction.y * c + direction.z * sn, -direction.y * sn + direction.z * c];
    const h = [rb[k + 3], rb[k + 4], rb[k + 5]];
    let tmax = Infinity;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) continue;
      const t0 = (-h[a] - p[a]) / d[a], t1 = (h[a] - p[a]) / d[a];
      tmax = Math.min(tmax, Math.max(t0, t1));
    }
    return tmax;
  }

  /** The same query through the BVH (allocates a hit per call). Kept to check raycast() against. */
  raycastBVH(origin: Vector3, direction: Vector3, far: number): number {
    this.ray.origin.copy(origin);
    this.ray.direction.copy(direction);
    const hit = this.bvh.raycastFirst(this.ray, 2 /* DoubleSide */, 0, far);
    if (!hit) return Infinity;
    const f = hit.face;
    if (f) {
      this.hitNormal.copy(f.normal);
      if (this.hitNormal.dot(direction) > 0) this.hitNormal.negate();
    }
    return hit.distance;
  }

  private updateBox(): void {
    const s = this.seg, r = this.radius + this.skin;
    this.box.min.set(Math.min(s.start.x, s.end.x) - r, Math.min(s.start.y, s.end.y) - r, Math.min(s.start.z, s.end.z) - r);
    this.box.max.set(Math.max(s.start.x, s.end.x) + r, Math.max(s.start.y, s.end.y) + r, Math.max(s.start.z, s.end.z) + r);
  }

  private onTriangle(tri: ExtendedTriangle): boolean {
    const dist = tri.closestPointToSegment(this.seg, this.triPoint, this.capPoint);
    const r = this.radius;
    if (dist >= r + this.skin) return false;
    const d = this.dir;
    if (dist > 1e-5) {
      d.subVectors(this.capPoint, this.triPoint).multiplyScalar(1 / dist);
    } else {
      // segment touches the triangle: push along the face normal
      tri.getNormal(d);
    }
    if (dist >= r) {
      // inside the skin: report standing contact, push nothing
      if (d.y >= this.cosWalkable) this.groundContact = true;
      return false;
    }
    const depth = r - dist;
    // Edge of a low obstacle (a stair nose, a kerb) touching the lower hemisphere:
    // rise over it instead of being pushed back. Only for edges, never for a face,
    // so a too-steep slope still blocks.
    const tp = this.triPoint, cp = this.capPoint;
    const feetY = this.seg.start.y - r;
    if (d.y > 0.05 && tp.y - feetY <= this.stepHeight && dist > 1e-5) {
      tri.getNormal(this.faceNormal);
      if (d.dot(this.faceNormal) < 0.995) {
        const hx = cp.x - tp.x, hz = cp.z - tp.z;
        const h2 = hx * hx + hz * hz;
        const up = tp.y + Math.sqrt(Math.max(0, r * r - h2)) - cp.y;
        if (up > 0) {
          this.seg.start.y += up;
          this.seg.end.y += up;
          this.groundContact = true;
          this.groundNormal.y += 1;
          this.pushedAny = true;
          this.updateBox();
        }
        return false;
      }
    }
    if (d.y >= this.cosWalkable) {
      // Walkable ground: push straight up so standing on a slope never slides sideways.
      const up = depth / d.y;
      this.seg.start.y += up;
      this.seg.end.y += up;
      this.groundContact = true;
      this.groundNormal.add(d);
    } else {
      this.seg.start.addScaledVector(d, depth);
      this.seg.end.addScaledVector(d, depth);
      if (d.y > -0.5) { this.wallContact = true; this.wallNormal.add(d); }
    }
    this.pushedAny = true;
    this.updateBox();
    return false;
  }
}
