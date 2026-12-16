import { Vector3 } from 'three';
import { DUMMY } from '../render/dummies';
import type { CollisionWorld } from '../sim/collision';
import type { Tuning } from '../config/tuning';

export const enum HitZone { None = 0, Head = 1, Body = 2, Legs = 3 }

const oc = new Vector3();
const tmp = new Vector3();
const hitP = new Vector3();

/** Ray vs sphere, returns distance or Infinity. dir must be unit length. */
function raySphere(o: Vector3, d: Vector3, cx: number, cy: number, cz: number, r: number): number {
  oc.set(o.x - cx, o.y - cy, o.z - cz);
  const b = oc.dot(d), c = oc.lengthSq() - r * r;
  const h = b * b - c;
  if (h < 0) return Infinity;
  const t = -b - Math.sqrt(h);
  return t >= 0 ? t : Infinity;
}

/** Ray vs vertical capsule (feet at y0, segment y0+r .. y1-r). */
function rayCapsule(o: Vector3, d: Vector3, x: number, z: number, y0: number, y1: number, r: number): number {
  // infinite cylinder in xz
  const ox = o.x - x, oz = o.z - z;
  const a = d.x * d.x + d.z * d.z;
  let best = Infinity;
  if (a > 1e-9) {
    const b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r;
    const h = b * b - a * c;
    if (h >= 0) {
      const t = (-b - Math.sqrt(h)) / a;
      const y = o.y + d.y * t;
      if (t >= 0 && y >= y0 + r && y <= y1 - r) best = t;
    }
  }
  best = Math.min(best, raySphere(o, d, x, y0 + r, z, r), raySphere(o, d, x, y1 - r, z, r));
  return best;
}

export interface ShotResult { dummy: number; zone: HitZone; dist: number; point: Vector3; }
const result: ShotResult = { dummy: -1, zone: HitZone.None, dist: Infinity, point: hitP };

/** Hitscan against dummies and the world. Reuses one result object. */
export function traceShot(o: Vector3, d: Vector3, xz: Float32Array, count: number, world: CollisionWorld, far = 200): ShotResult {
  result.dummy = -1; result.zone = HitZone.None; result.dist = Infinity;
  const bodyTop = DUMMY.height - 0.28;
  for (let i = 0; i < count; i++) {
    const x = xz[i * 2], z = xz[i * 2 + 1];
    const th = raySphere(o, d, x, DUMMY.headY, z, DUMMY.headRadius);
    if (th < result.dist) { result.dist = th; result.dummy = i; result.zone = HitZone.Head; }
    const tb = rayCapsule(o, d, x, z, 0, bodyTop, DUMMY.radius);
    if (tb < result.dist) {
      result.dist = tb; result.dummy = i;
      result.zone = o.y + d.y * tb < 0.85 ? HitZone.Legs : HitZone.Body;
    }
  }
  const tw = world.raycast(o, d, Math.min(far, result.dist));
  if (tw < result.dist) { result.dist = tw; result.dummy = -1; result.zone = HitZone.None; }
  if (result.dist < Infinity) hitP.copy(o).addScaledVector(d, result.dist);
  return result;
}

/**
 * Aim slowdown. Never moves the camera by itself: it only scales the player's own
 * touch input down while the crosshair is near a visible target's chest.
 */
export function aimSlowdown(o: Vector3, fwd: Vector3, xz: Float32Array, count: number, world: CollisionWorld, t: Tuning): number {
  const a = t.aimAssist;
  if (!a.enabled || a.strength <= 0) return 1;
  let best = 1, bestDist = 0, bestI = -1;
  for (let i = 0; i < count; i++) {
    tmp.set(xz[i * 2] - o.x, DUMMY.chestY - o.y, xz[i * 2 + 1] - o.z);
    const dist = tmp.length();
    if (dist > a.maxDistance || dist < 0.5) continue;
    const cosA = tmp.dot(fwd) / dist;
    if (cosA <= 0) continue;
    const ang = Math.acos(Math.min(1, cosA));
    const targetAng = Math.atan(DUMMY.radius / dist);
    const inner = targetAng * a.innerScale, outer = targetAng * a.outerScale;
    if (ang >= outer) continue;
    let k: number;
    if (ang <= inner) k = 0;
    else { const u = (ang - inner) / (outer - inner); k = u * u * (3 - 2 * u); }
    const f = 1 - a.strength * (1 - k);
    if (f < best) { best = f; bestDist = dist; bestI = i; }
  }
  if (bestI >= 0) {
    // only through walls: no
    tmp.set(xz[bestI * 2] - o.x, DUMMY.chestY - o.y, xz[bestI * 2 + 1] - o.z).normalize();
    if (world.raycast(o, tmp, bestDist) < bestDist - 0.4) return 1;
  }
  return best;
}
