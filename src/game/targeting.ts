import { Vector3 } from 'three';
import { BODY, rayBody, Zone } from '../sim/body';
import type { CollisionWorld } from '../sim/collision';
import type { Tuning } from '../config/tuning';

/**
 * Render-side checks against what is drawn this frame (interpolated positions):
 * which target the crosshair is on, and aim slowdown. Shots themselves are
 * resolved in the sim. Targets are feet positions, 3 floats each.
 */

const tmp = new Vector3();
const zoneOut = new Uint8Array(1);

/** Index of the target under the crosshair (not behind a wall), or -1. */
export function targetUnderCrosshair(o: Vector3, d: Vector3, xyz: Float32Array, count: number, world: CollisionWorld, far = 80): number {
  let best = far, bi = -1;
  for (let i = 0; i < count; i++) {
    const t = rayBody(o, d, xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2], zoneOut);
    if (t < best && zoneOut[0] !== Zone.None) { best = t; bi = i; }
  }
  if (bi >= 0 && world.raycast(o, d, best) < best) return -1;
  return bi;
}

/**
 * Aim slowdown. Never moves the camera by itself: it only scales the player's own
 * touch input down while the crosshair is near a visible target's chest.
 */
export function aimSlowdown(o: Vector3, fwd: Vector3, xyz: Float32Array, count: number, world: CollisionWorld, t: Tuning): number {
  const a = t.aimAssist;
  if (!a.enabled || a.strength <= 0) return 1;
  // (no stronger than Settings offers, whatever a save says)
  const strength = Math.min(0.65, a.strength);
  let best = 1, bestDist = 0, bestI = -1;
  for (let i = 0; i < count; i++) {
    tmp.set(xyz[i * 3] - o.x, xyz[i * 3 + 1] + BODY.chestY - o.y, xyz[i * 3 + 2] - o.z);
    const dist = tmp.length();
    if (dist > a.maxDistance || dist < 0.5) continue;
    const cosA = tmp.dot(fwd) / dist;
    if (cosA <= 0) continue;
    const ang = Math.acos(Math.min(1, cosA));
    const targetAng = Math.atan(BODY.radius / dist);
    const inner = targetAng * a.innerScale, outer = targetAng * a.outerScale;
    if (ang >= outer) continue;
    let k: number;
    if (ang <= inner) k = 0;
    else { const u = (ang - inner) / (outer - inner); k = u * u * (3 - 2 * u); }
    const f = 1 - strength * (1 - k);
    if (f < best) { best = f; bestDist = dist; bestI = i; }
  }
  if (bestI >= 0) {
    // never through walls
    tmp.set(xyz[bestI * 3] - o.x, xyz[bestI * 3 + 1] + BODY.chestY - o.y, xyz[bestI * 3 + 2] - o.z).normalize();
    if (world.raycast(o, tmp, bestDist) < bestDist - 0.4) return 1;
  }
  return best;
}
