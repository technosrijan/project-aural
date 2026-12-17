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

  constructor(boxes: readonly Box[]) {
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
   * hit's surface normal in hitNormal. (three-mesh-bvh returns a fresh hit
   * object per call: one small allocation per ray, accepted and measured.)
   */
  raycast(origin: Vector3, direction: Vector3, far: number): number {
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
