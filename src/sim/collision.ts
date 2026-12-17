import { Box3, BufferAttribute, BufferGeometry, Line3, Ray, Vector3 } from 'three';
import { MeshBVH, type ExtendedTriangle } from 'three-mesh-bvh';
import type { Box } from './map';
import { buildCollisionPositions } from './boxGeometry';

/**
 * Static world collision: one BVH over every colliding triangle in the map.
 * The capsule solver pushes a capsule out of triangles. All scratch objects are
 * preallocated; callbacks are created once, so a resolve allocates nothing of
 * ours (three-mesh-bvh's shapecast spreads its callback object, one small
 * allocation per call, which we accept and measure).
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

  private readonly callbacks = {
    intersectsBounds: (b: Box3) => b.intersectsBox(this.box),
    intersectsTriangle: (tri: ExtendedTriangle) => this.onTriangle(tri),
  };

  // ray query state
  private readonly ray = new Ray();

  // the colliding boxes, for rays: centre, half size, rotation about x (cos, sin); 8 floats each
  private readonly rb: Float32Array;
  private readonly rbCount: number;

  constructor(boxes: readonly Box[]) {
    const solid = boxes.filter((b) => b.collide);
    this.rbCount = solid.length;
    this.rb = new Float32Array(solid.length * 8);
    solid.forEach((b, i) => {
      this.rb.set([b.cx, b.cy, b.cz, b.sx / 2, b.sy / 2, b.sz / 2, Math.cos(b.rx), Math.sin(b.rx)], i * 8);
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(buildCollisionPositions(boxes), 3));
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
      this.bvh.shapecast(this.callbacks);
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
    const seg = this.seg, r2 = (radius - 0.01) * (radius - 0.01), tp = this.triPoint, cp = this.capPoint;
    return this.bvh.shapecast({
      intersectsBounds: (b: Box3) => b.intersectsBox(this.box),
      intersectsTriangle: (tri: ExtendedTriangle) => {
        const d = tri.closestPointToSegment(seg, tp, cp);
        return d * d < r2;
      },
    });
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
  raycast(origin: Vector3, direction: Vector3, far: number): number {
    const rb = this.rb;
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
      if (tmin < best) { best = tmin; axis = ax; sign = sg; bc = c; bs = sn; }
    }
    if (axis < 0) return Infinity;
    // face normal in the box frame (sign is the face the ray enters), back to world
    const n = this.hitNormal;
    if (axis === 0) n.set(sign, 0, 0);
    else if (axis === 1) n.set(0, sign * bc, sign * bs);
    else n.set(0, -sign * bs, sign * bc);
    return best;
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
