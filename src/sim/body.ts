import type { Vector3 } from 'three';

/**
 * The shape every character is hit with: a vertical capsule for body and legs
 * and a sphere for the head. Bots, the player and the range dummies all use it,
 * and the bot model is built to the same numbers, so what you see is what you hit.
 * Heights are from the feet.
 */
export const BODY = {
  radius: 0.3,
  /** top of the body capsule */
  top: 1.44,
  /** below this a body hit counts as legs */
  legsTop: 0.86,
  headY: 1.6,
  headRadius: 0.13,
  chestY: 1.22,
};

export const enum Zone { None = 0, Head = 1, Body = 2, Legs = 3 }

/** Ray vs sphere; distance or Infinity. d must be unit length. */
export function raySphere(o: Vector3, d: Vector3, cx: number, cy: number, cz: number, r: number): number {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r;
  const h = b * b - c;
  if (h < 0) return Infinity;
  const t = -b - Math.sqrt(h);
  return t >= 0 ? t : Infinity;
}

/** Ray vs vertical capsule from y0 to y1 (ends rounded), radius r. */
export function rayCapsule(o: Vector3, d: Vector3, x: number, z: number, y0: number, y1: number, r: number): number {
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
  const s0 = raySphere(o, d, x, y0 + r, z, r);
  if (s0 < best) best = s0;
  const s1 = raySphere(o, d, x, y1 - r, z, r);
  if (s1 < best) best = s1;
  return best;
}

/**
 * Ray vs one character with feet at (x, y, z). Writes the zone into out[0]; returns distance.
 * crouch (0..1) lowers the head and shortens the body; (lx, lz) is how far a lean moves the
 * head sideways (m, world space), and the shoulder on that side follows half way, so a peek
 * shows exactly what can be hit.
 */
export function rayBody(o: Vector3, d: Vector3, x: number, y: number, z: number, out: Uint8Array, crouch = 0, lx = 0, lz = 0): number {
  let best = Infinity;
  out[0] = Zone.None;
  const drop = 0.5 * crouch, lean = Math.hypot(lx, lz);
  const th = raySphere(o, d, x + lx, y + BODY.headY - drop - 0.05 * Math.min(1, lean / 0.36), z + lz, BODY.headRadius);
  if (th < best) { best = th; out[0] = Zone.Head; }
  const tb = rayCapsule(o, d, x, z, y, y + BODY.top - drop, BODY.radius);
  if (tb < best) {
    best = tb;
    out[0] = o.y + d.y * tb - y < BODY.legsTop - 0.3 * crouch ? Zone.Legs : Zone.Body;
  }
  if (lean > 0.05) {
    const ts = raySphere(o, d, x + lx * 0.6, y + BODY.chestY - drop + 0.06, z + lz * 0.6, 0.2);
    if (ts < best) { best = ts; out[0] = Zone.Body; }
  }
  return best;
}

/** Where to aim at a character: its head or chest after crouch and lean (bots use it). */
export function aimPoint(p: { pos: Vector3; yaw: number; crouch: number; leanOff: number }, head: boolean, out: Vector3): Vector3 {
  const drop = 0.5 * p.crouch, k = head ? 1 : 0.6;
  return out.set(p.pos.x + Math.cos(p.yaw) * p.leanOff * k, p.pos.y + (head ? BODY.headY : BODY.chestY) - drop, p.pos.z - Math.sin(p.yaw) * p.leanOff * k);
}
