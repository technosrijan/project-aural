import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, ExtrudeGeometry, Float32BufferAttribute, Matrix4,
  Quaternion, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * A small modelling kit for the first-person guns and hands. Every part is a real
 * shape: side profiles extruded with a chamfer (so edges catch the light), rounded
 * boxes, tapered cylinders and rings. Each vertex carries a colour and a material
 * triple (roughness, metalness, glow) so one shader draws painted polymer, worn
 * steel and glowing trim in a single draw call per moving part.
 *
 * Gun space: muzzle toward -z, up +y, origin at the receiver. Profiles are written
 * as (u, v) pairs, u = distance toward the muzzle, v = up, which reads like a side
 * drawing of the gun.
 */

export interface Mat { color: number; rough?: number; metal?: number; glow?: number; }

export type V2 = [number, number];
export type V3 = [number, number, number];

const tmpM = new Matrix4(), tmpQ = new Quaternion(), tmpE = new Euler(), tmpP = new Vector3(), ONE = new Vector3(1, 1, 1);
const UP = new Vector3(0, 1, 0);
const col = new Color();

export class Kit {
  private readonly buckets = new Map<string, BufferGeometry[]>();
  private cur = 'body';

  /** Parts added from now on go into this moving piece (body, mag, action...). */
  to(bucket: string): this { this.cur = bucket; return this; }

  add(g: BufferGeometry, m: Mat, mat?: Matrix4): this {
    let geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    if (mat) geo.applyMatrix4(mat);
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    const n = geo.getAttribute('position').count;
    const c = new Float32Array(n * 3), a = new Float32Array(n * 3);
    col.setHex(m.color);
    const r = m.rough ?? 0.7, me = m.metal ?? 0, gl = m.glow ?? 0;
    for (let i = 0; i < n; i++) {
      c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
      a[i * 3] = r; a[i * 3 + 1] = me; a[i * 3 + 2] = gl;
    }
    geo.setAttribute('color', new Float32BufferAttribute(c, 3));
    geo.setAttribute('aMat', new Float32BufferAttribute(a, 3));
    let list = this.buckets.get(this.cur);
    if (!list) this.buckets.set(this.cur, list = []);
    list.push(geo);
    return this;
  }

  /** A box (rounded when radius > 0) of size (x, y, z) centred at pos, rotated by rot (x, y, z). */
  box(size: V3, pos: V3, m: Mat, rot?: V3, radius = 0): this {
    const r = Math.min(radius, size[0] / 2 - 1e-4, size[1] / 2 - 1e-4, size[2] / 2 - 1e-4);
    const g = r > 0.0004 ? new RoundedBoxGeometry(size[0], size[1], size[2], 2, r) : new BoxGeometry(size[0], size[1], size[2]);
    return this.add(g, m, place(pos, rot));
  }

  /**
   * A side profile (u forward, v up) extruded across the gun, centred on x = xc,
   * total width w, with a chamfer of `bevel` on both faces. Holes cut right through.
   */
  profile(pts: V2[], w: number, m: Mat, bevel = 0.0025, holes: V2[][] = [], xc = 0, curve = 4): this {
    const sh = new Shape(pts.map(([u, v]) => new Vector2(u, v)));
    for (const h of holes) sh.holes.push(new Shape(h.map(([u, v]) => new Vector2(u, v))));
    const b = Math.min(bevel, w / 3);
    const g = new ExtrudeGeometry(sh, {
      depth: Math.max(0.0005, w - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8,
      bevelSegments: 1, curveSegments: curve,
    });
    // shape x (forward) -> gun -z, shape y -> y, extrusion -> x
    tmpM.makeRotationY(Math.PI / 2);
    tmpM.setPosition(xc - (w - 2 * b) / 2, 0, 0);
    return this.add(g, m, tmpM);
  }

  /** A cylinder from point a to point b, radius r0 at a and r1 at b. */
  tube(a: V3, b: V3, r0: number, m: Mat, r1 = r0, segs = 12, open = false): this {
    const pa = new Vector3(...a), pb = new Vector3(...b);
    const d = pb.clone().sub(pa), len = d.length();
    const g = new CylinderGeometry(r1, r0, len, segs, 1, open);
    tmpQ.setFromUnitVectors(UP, d.normalize());
    tmpM.compose(pa.add(pb).multiplyScalar(0.5), tmpQ, ONE);
    return this.add(g, m, tmpM);
  }

  ball(pos: V3, r: number, m: Mat): this { return this.add(new SphereGeometry(r, 10, 8), m, place(pos)); }

  /** A ring around the bore (z) axis at pos. */
  ring(pos: V3, radius: number, tube: number, m: Mat, rot?: V3, segs = 16): this {
    return this.add(new TorusGeometry(radius, tube, 6, segs), m, place(pos, rot));
  }

  /** Merged geometry per bucket, darkened toward the bottom like a soft occlusion pass. */
  build(): Map<string, BufferGeometry> {
    const out = new Map<string, BufferGeometry>();
    let y0 = Infinity, y1 = -Infinity;
    for (const list of this.buckets.values()) for (const g of list) {
      g.computeBoundingBox();
      y0 = Math.min(y0, g.boundingBox!.min.y); y1 = Math.max(y1, g.boundingBox!.max.y);
    }
    for (const [k, list] of this.buckets) {
      const g = mergeGeometries(list, false)!;
      for (const p of list) p.dispose();
      const pos = g.getAttribute('position'), c = g.getAttribute('color'), a = g.getAttribute('aMat');
      for (let i = 0; i < pos.count; i++) {
        if (a.getZ(i) > 0.5) continue;
        const t = Math.min(1, Math.max(0, (pos.getY(i) - y0) / Math.max(1e-3, y1 - y0)));
        const s = 0.72 + 0.28 * t * t * (3 - 2 * t);
        c.setXYZ(i, c.getX(i) * s, c.getY(i) * s, c.getZ(i) * s);
      }
      out.set(k, g);
    }
    return out;
  }
}

export function place(pos: V3, rot?: V3): Matrix4 {
  tmpE.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0);
  tmpQ.setFromEuler(tmpE);
  return new Matrix4().compose(tmpP.set(pos[0], pos[1], pos[2]).clone(), tmpQ.clone(), ONE);
}

// ---------------------------------------------------------------- palette

export const PAL = {
  graphite: { color: 0x2a2e35, rough: 0.55, metal: 0.25 },
  graphite2: { color: 0x3b414b, rough: 0.5, metal: 0.3 },
  rubber: { color: 0x22252a, rough: 0.92 },
  steel: { color: 0x9aa1aa, rough: 0.3, metal: 1 },
  darkSteel: { color: 0x4d535c, rough: 0.38, metal: 1 },
  bone: { color: 0xb9a888, rough: 0.66 },
  sand: { color: 0xc8ae86, rough: 0.66 },
  copper: { color: 0x70757d, rough: 0.34, metal: 1 },
  brass: { color: 0xa08a5c, rough: 0.38, metal: 1 },
  red: { color: 0xa63c31, rough: 0.5 },
  yellow: { color: 0xe9b43c, rough: 0.5 },
  navy: { color: 0x273241, rough: 0.5, metal: 0.15 },
  wood: { color: 0x9a5f3b, rough: 0.6 },
  woodDark: { color: 0x6f4128, rough: 0.65 },
  teal: { color: 0x3ff2df, glow: 1 },
  ember: { color: 0xff8a3d, glow: 1 },
  amber: { color: 0xffc85a, glow: 1 },
  lens: { color: 0x123a46, rough: 0.08, metal: 0.6 },
  glove: { color: 0x2b2d33, rough: 0.85 },
  glovePad: { color: 0x4a5562, rough: 0.6, metal: 0.1 },
  sleeve: { color: 0x323b47, rough: 0.95 },
  cuff: { color: 0x21272f, rough: 0.9 },
} satisfies Record<string, Mat>;

// ---------------------------------------------------------------- hands

/**
 * A gloved hand closed around a grip. The matrix puts the hand on the grip: local
 * origin at the middle of the grip, local -y along the grip toward its bottom,
 * local -z toward the muzzle side of the grip. gripW/gripD: the grip's width (x)
 * and front-to-back depth (z) at the hand. side: 1 right hand, -1 left hand.
 */
export function gripHand(kit: Kit, at: Matrix4, gripW: number, gripD: number, side = 1, fingers = 4, trigger = true): void {
  const hw = gripW / 2, hd = gripD / 2;
  const m = (pos: V3, rot?: V3) => at.clone().multiply(place(pos, rot));
  const add = (size: V3, pos: V3, mat: Mat, rot?: V3, r = 0.006) => {
    const g = new RoundedBoxGeometry(size[0], size[1], size[2], 2, Math.min(r, size[0] / 2 - 1e-4, size[1] / 2 - 1e-4, size[2] / 2 - 1e-4));
    kit.add(g, mat, m(pos, rot));
  };
  // palm on the shooting side, back of the hand plate over it
  add([0.02, 0.078, gripD + 0.03], [side * (hw + 0.011), -0.006, 0.004], PAL.glove);
  add([0.008, 0.05, gripD * 0.9], [side * (hw + 0.024), 0.004, 0.006], PAL.glovePad, undefined, 0.003);
  // fingers wrap the front of the grip and end on the far side
  for (let i = 0; i < fingers; i++) {
    const y = 0.022 - i * 0.02 - (trigger ? 0.012 : 0);
    add([gripW + 0.026, 0.017, 0.019], [0, y, -hd - 0.008], PAL.glove, [0, 0, 0], 0.007);
    add([0.016, 0.016, gripD * 0.6], [-side * (hw + 0.007), y, -hd * 0.25], PAL.glove, undefined, 0.006);
    add([0.004, 0.009, 0.01], [side * 0.012, y + 0.002, -hd - 0.019], PAL.glovePad, undefined, 0.002);
  }
  if (trigger) {
    // index finger along the trigger guard
    add([0.016, 0.016, 0.05], [side * (hw + 0.004), 0.042, -hd - 0.012], PAL.glove, [0, side * 0.12, 0], 0.007);
  }
  // thumb over the top of the far side
  add([0.016, 0.017, 0.05], [-side * (hw + 0.006), 0.046, -hd * 0.3], PAL.glove, [0.35, 0, 0], 0.007);
  // wrist
  add([0.044, 0.04, 0.05], [side * (hw * 0.4 + 0.004), 0.058, hd + 0.016], PAL.glove, [0.4, 0, 0], 0.012);
}

/**
 * The support hand cupping something from below: palm under, fingers up the far
 * side, thumb along the near top. Local origin at the bottom middle of the part held,
 * the part running along -z. width: the part's width.
 */
export function supportHand(kit: Kit, at: Matrix4, width: number, height: number): void {
  const m = (pos: V3, rot?: V3) => at.clone().multiply(place(pos, rot));
  const add = (size: V3, pos: V3, mat: Mat, rot?: V3, r = 0.006) => {
    const g = new RoundedBoxGeometry(size[0], size[1], size[2], 2, Math.min(r, size[0] / 2 - 1e-4, size[1] / 2 - 1e-4, size[2] / 2 - 1e-4));
    kit.add(g, mat, m(pos, rot));
  };
  const hw = width / 2;
  add([width + 0.02, 0.022, 0.078], [-0.004, -0.012, 0], PAL.glove, [0, 0, 0.12], 0.009);
  add([0.009, 0.014, 0.05], [-hw - 0.004, -0.022, 0.004], PAL.glovePad, undefined, 0.003);
  for (let i = 0; i < 4; i++) {
    const z = -0.026 + i * 0.018;
    add([0.016, Math.min(height * 0.75, 0.05), 0.016], [hw + 0.009, height * 0.28, z], PAL.glove, [0, 0, -0.1], 0.007);
  }
  add([0.016, 0.016, 0.055], [-hw - 0.006, height * 0.55, -0.02], PAL.glove, [0, 0.2, 0], 0.007);
  add([0.046, 0.044, 0.05], [-hw - 0.02, -0.03, 0.045], PAL.glove, [0.3, 0, 0.5], 0.012);
}

/** A sleeved forearm from the wrist to past the edge of the screen. */
export function forearm(kit: Kit, wrist: V3, elbow: V3): void {
  const a = new Vector3(...wrist), b = new Vector3(...elbow), d = b.clone().sub(a).normalize();
  const at = (t: number): V3 => { const p = a.clone().addScaledVector(d, t); return [p.x, p.y, p.z]; };
  kit.tube(at(0.0), at(0.03), 0.028, PAL.cuff, 0.03, 12);
  kit.tube(at(0.03), at(0.038), 0.0305, PAL.teal, 0.0305, 12);
  kit.tube(at(0.038), at(0.05), 0.031, PAL.cuff, 0.032, 12);
  kit.tube(at(0.05), a.distanceTo(b) > 0.1 ? [b.x, b.y, b.z] : at(0.4), 0.036, PAL.sleeve, 0.045, 12);
  // a seam panel along the top of the sleeve
  kit.tube(at(0.09), at(0.3), 0.0372, { color: 0x2a313b, rough: 0.95 }, 0.043, 12, true);
}
