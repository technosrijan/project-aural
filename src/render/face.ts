import { BufferGeometry, Float32BufferAttribute, type Vector3 } from 'three';
import type { GearPart } from './agentDefs';

/**
 * Faces. The body models come with sockets, lids and lips in their shape but no eyes and no paint,
 * so the eyes are made here (white, iris, pupil, a catchlight) and the rest is painted per pixel by
 * where a point sits on the unposed head.
 */
const EYE = {
  male: { x: 0.0338, y: 0.0988, z: 0.0833, r: 0.0149 },
  female: { x: 0.0345, y: 0.1064, z: 0.07, r: 0.0164 },
};
/** how far the lips are above the head's joint */
export const MOUTH = { male: 0.0195, female: 0.031 };

/** A band of a sphere around +z, between two angles from its pole, turned by `out` (x) and `up` (y). */
function band(c: [number, number, number], r: number, a0: number, a1: number, n: number, out: number, up: number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], ix: number[] = [];
  const cy = Math.cos(out), sy = Math.sin(out), cx = Math.cos(-up), sx = Math.sin(-up);
  for (const a of [a0, a1]) for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, x = Math.sin(a) * Math.cos(t), y = Math.sin(a) * Math.sin(t), z = Math.cos(a);
    const y1 = y * cx - z * sx, z1 = y * sx + z * cx, x2 = x * cy + z1 * sy, z2 = z1 * cy - x * sy;
    pos.push(c[0] + x2 * r, c[1] + y1 * r, c[2] + z2 * r); nor.push(x2, y1, z2);
  }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; ix.push(i, n + i, n + j); if (a0 > 0) ix.push(i, n + j, j); }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setIndex(ix);
  return g;
}

/** Both eyes, looking straight ahead. */
export function eyes(head: Vector3, body: 'male' | 'female', iris: number, add: (p: GearPart) => void): void {
  const e = EYE[body];
  for (const s of [1, -1]) {
    const c: [number, number, number] = [head.x + s * e.x, head.y + e.y, head.z + e.z], out = s * 0.03, up = -0.04;
    const ring = (a0: number, a1: number, n: number, color: number, glow = 0, r = e.r, dx = 0, dy = 0): void =>
      add({ geo: band(c, r, a0, a1, n, out + dx, up + dy), bone: 'Head', color, glow });
    ring(0.5, 1.35, 14, 0xe6e0d8);
    ring(0.4, 0.5, 14, dim(iris, 0.3));
    ring(0.2, 0.4, 14, iris);
    ring(0, 0.2, 10, 0x0b0908);
    ring(0, 0.09, 6, 0xffffff, 0.6, e.r * 1.012, -0.17, 0.17);
  }
}
const dim = (h: number, k: number): number => (((h >> 16 & 255) * k) << 16) | (((h >> 8 & 255) * k) << 8) | ((h & 255) * k);

/** Paints skin: `f` is the point on the unposed head, `h` the head's joint (xyz) and how high the lips are. `rim` returns how much edge light the spot takes. */
export const FACE_GLSL = `
vec3 facePaint(vec3 c, vec3 f, vec4 h, out float rim) {
  vec3 p = f - h.xyz;
  float ax = abs(p.x), front = smoothstep(0.05, 0.085, p.z);
  // edge light belongs on the outline, not on lips, nostrils and lids
  rim = 1.0 - front * (1.0 - smoothstep(0.044, 0.062, ax));
  float w = p.y - h.w, lip = length(vec2(ax / 0.0275, w / (w > 0.0 ? 0.0085 - 0.0025 * smoothstep(0.006, 0.0, ax) : 0.0105)));
  vec3 warm = c * vec3(1.02, 0.62, 0.56);
  c = mix(c, warm * 0.86, front * 0.75 * (1.0 - smoothstep(0.72, 1.05, lip)));
  // the line between the lips
  c *= 1.0 - 0.5 * front * (1.0 - smoothstep(0.0006, 0.0018, abs(w - 0.0008 + ax * ax * 2.0))) * (1.0 - smoothstep(0.022, 0.028, ax));
  // blood under the skin of cheeks, nose and ears
  vec2 q = vec2(ax - 0.046, w - 0.042) / vec2(0.022, 0.016);
  float blush = exp(-dot(q, q)) * 0.32 + exp(-dot(vec2(ax, w - 0.036), vec2(ax, w - 0.036)) / 0.00016) * 0.35 * front + smoothstep(0.072, 0.085, ax) * 0.4;
  c = mix(c, warm, blush);
  // the sockets a shade deeper, and under the jaw
  vec2 s = vec2(ax - 0.034, w - 0.082) / vec2(0.021, 0.012);
  c *= 1.0 - 0.26 * exp(-dot(s, s)) * front;
  return c;
}
`;
