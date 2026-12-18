import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Matrix4, Quaternion,
  SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BODY } from '../sim/body';

/**
 * An original stylised soldier built from simple solids and merged into one
 * geometry, sized to the hit shape in BODY (head sphere at BODY.headY, body
 * capsule up to BODY.top), so a shot that looks like a headshot is one.
 * Feet at the origin, facing -z. Each vertex carries:
 *   color  - albedo
 *   aGlow  - 1 for visor and armour light strips, 0 elsewhere
 *   aBone  - 0 hips, 1/2 left/right thigh, 4/5 left/right shin, 3 upper body (for the walk cycle)
 */
export interface SoldierPalette {
  suit: number; plate: number; dark: number; skin: number; glow: number; visor: number; gun: number;
}

export const ENEMY: SoldierPalette = {
  suit: 0x30333b, plate: 0x555b66, dark: 0x1d1f24, skin: 0x8a6a55, glow: 0xff4a36, visor: 0xffa531, gun: 0x18191c,
};

/** your squad: lighter plates and cyan lights, so a teammate never reads as a threat */
export const ALLY: SoldierPalette = {
  suit: 0x2e3a44, plate: 0x8a9aa6, dark: 0x1b2229, skin: 0x8a6a55, glow: 0x39d6ff, visor: 0x7fe9ff, gun: 0x18191c,
};

const HIP = BODY.legsTop;

export function buildSoldier(p: SoldierPalette): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), v = new Vector3();
  const col = new Color();
  const push = (g: BufferGeometry, color: number, bone: number, glow = 0) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    ng.deleteAttribute('uv');
    const n = ng.getAttribute('position').count;
    col.setHex(color);
    const c = new Float32Array(n * 3), b = new Float32Array(n), gl = new Float32Array(n);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; b[i] = bone; gl[i] = glow; }
    ng.setAttribute('color', new Float32BufferAttribute(c, 3));
    ng.setAttribute('aBone', new Float32BufferAttribute(b, 1));
    ng.setAttribute('aGlow', new Float32BufferAttribute(gl, 1));
    parts.push(ng);
  };
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, color: number, bone: number, glow = 0, rx = 0) => {
    const g = new BoxGeometry(sx, sy, sz);
    q.setFromAxisAngle(v.set(1, 0, 0), rx);
    g.applyMatrix4(m.compose(v.set(x, y, z), q, s.set(1, 1, 1)));
    push(g, color, bone, glow);
  };
  const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, color: number, bone: number, sz = 1, seg = 8) => {
    const g = new CylinderGeometry(rt, rb, h, seg, 1);
    g.applyMatrix4(m.compose(v.set(x, y, z), q.identity(), s.set(1, 1, sz)));
    push(g, color, bone);
  };
  /** a cylinder from point a to point b */
  const limb = (a: [number, number, number], b: [number, number, number], ra: number, rb: number, color: number, bone: number) => {
    const A = new Vector3(...a), B = new Vector3(...b);
    const d = B.clone().sub(A), len = d.length();
    const g = new CylinderGeometry(rb, ra, len, 7, 1);
    q.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
    g.applyMatrix4(m.compose(A.add(B).multiplyScalar(0.5), q, s.set(1, 1, 1)));
    push(g, color, bone);
  };
  const sph = (r: number, x: number, y: number, z: number, color: number, bone: number, sx = 1, sy = 1, sz = 1, theta = Math.PI, glow = 0) => {
    const g = new SphereGeometry(r, 12, 7, 0, Math.PI * 2, 0, theta);
    g.applyMatrix4(m.compose(v.set(x, y, z), q.identity(), s.set(sx, sy, sz)));
    push(g, color, bone, glow);
  };

  // legs
  for (const [side, bone, shin] of [[-1, 1, 4], [1, 2, 5]] as const) {
    const x = side * 0.105;
    cyl(0.088, 0.07, 0.44, x, HIP - 0.2, 0, p.suit, bone, 1.05);
    box(0.12, 0.11, 0.07, x, 0.45, -0.065, p.plate, shin);
    cyl(0.066, 0.056, 0.38, x, 0.25, 0.005, p.suit, shin);
    box(0.13, 0.11, 0.25, x, 0.055, -0.035, p.dark, shin);
    box(0.135, 0.03, 0.26, x, 0.012, -0.035, 0x111215, shin);
  }
  // hips and belt
  box(0.34, 0.17, 0.22, 0, HIP, 0, p.suit, 0);
  box(0.37, 0.055, 0.24, 0, HIP + 0.075, 0, p.dark, 0);
  box(0.08, 0.1, 0.08, -0.17, HIP - 0.02, -0.04, p.dark, 0);
  box(0.08, 0.1, 0.08, 0.17, HIP - 0.02, 0.03, p.dark, 0);
  // torso, vest and its light strips
  cyl(0.2, 0.165, 0.5, 0, 1.17, 0, p.suit, 3, 0.72, 10);
  box(0.37, 0.33, 0.27, 0, 1.2, -0.005, p.plate, 3);
  box(0.29, 0.026, 0.01, 0, 1.3, -0.142, p.glow, 3, 1);
  box(0.29, 0.026, 0.01, 0, 1.3, 0.132, p.glow, 3, 1);
  box(0.14, 0.12, 0.05, -0.08, 1.1, -0.15, p.dark, 3);
  box(0.14, 0.12, 0.05, 0.08, 1.1, -0.15, p.dark, 3);
  // backpack and antenna
  box(0.28, 0.3, 0.13, 0, 1.17, 0.19, p.dark, 3);
  box(0.012, 0.32, 0.012, 0.1, 1.45, 0.21, 0x111215, 3);
  sph(0.018, 0.1, 1.62, 0.21, p.glow, 3, 1, 1, 1, Math.PI, 1);
  // shoulders
  sph(0.095, -0.235, 1.37, 0, p.plate, 3, 1, 0.75, 1.05);
  sph(0.095, 0.235, 1.37, 0, p.plate, 3, 1, 0.75, 1.05);
  // neck, head (balaclava), helmet and visor
  cyl(0.06, 0.065, 0.09, 0, BODY.top + 0.035, 0, p.dark, 3);
  sph(BODY.headRadius * 0.93, 0, BODY.headY - 0.01, 0, p.dark, 3);
  sph(BODY.headRadius * 1.12, 0, BODY.headY + 0.005, 0.005, p.plate, 3, 1, 0.95, 1.08, Math.PI * 0.55);
  box(0.24, 0.022, 0.26, 0, BODY.headY + 0.005, 0.01, p.plate, 3);
  box(0.2, 0.048, 0.03, 0, BODY.headY - 0.015, -0.118, p.visor, 3, 1);
  // arms holding the rifle at the ready
  limb([0.235, 1.36, 0], [0.24, 1.13, -0.06], 0.06, 0.052, p.suit, 3);
  limb([0.24, 1.13, -0.06], [0.1, 1.21, -0.3], 0.05, 0.045, p.suit, 3);
  limb([-0.235, 1.36, 0], [-0.21, 1.16, -0.2], 0.06, 0.052, p.suit, 3);
  limb([-0.21, 1.16, -0.2], [-0.01, 1.24, -0.5], 0.05, 0.045, p.suit, 3);
  box(0.07, 0.08, 0.08, 0.09, 1.21, -0.31, p.dark, 3);
  box(0.07, 0.07, 0.09, 0.0, 1.235, -0.51, p.dark, 3);
  // rifle
  box(0.055, 0.1, 0.42, 0.045, 1.28, -0.42, p.gun, 3);
  box(0.05, 0.085, 0.24, 0.045, 1.25, -0.11, p.gun, 3);
  box(0.045, 0.13, 0.06, 0.045, 1.17, -0.44, p.gun, 3, 0, 0.25);
  cyl(0.026, 0.026, 0.13, 0.045, 1.355, -0.4, 0x2a2c31, 3);
  const barrel = new CylinderGeometry(0.014, 0.014, 0.3, 6, 1);
  barrel.rotateX(Math.PI / 2); barrel.translate(0.045, 1.3, -0.78);
  push(barrel, p.gun, 3);
  box(0.02, 0.01, 0.12, 0.045, 1.335, -0.56, p.glow, 3, 1);

  const g = mergeGeometries(parts, false)!;
  for (const pg of parts) pg.dispose();
  return g;
}
