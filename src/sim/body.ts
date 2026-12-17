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

/** Ray vs one character standing with feet at (x, y, z). Writes the zone into out[0]; returns distance. */
export function rayBody(o: Vector3, d: Vector3, x: number, y: number, z: number, out: Uint8Array): number {
  let best = Infinity;
  out[0] = Zone.None;
  const th = raySphere(o, d, x, y + BODY.headY, z, BODY.headRadius);
  if (th < best) { best = th; out[0] = Zone.Head; }
  const tb = rayCapsule(o, d, x, z, y, y + BODY.top, BODY.radius);
  if (tb < best) {
    best = tb;
    out[0] = o.y + d.y * tb - y < BODY.legsTop ? Zone.Legs : Zone.Body;
  }
  return best;
}
