import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Euler, ExtrudeGeometry, Float32BufferAttribute, Matrix4,
  Quaternion, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SLOT, type SlotName } from './palette';

/**
 * The modelling kit for the guns. Every part is a real shape: side profiles
 * extruded with a chamfer (so edges catch the light), rounded boxes, tapered
 * cylinders, rings, screws and serrations. Each vertex carries a material slot
 * (palette.ts) and a shade, so one shader draws painted metal, polymer, rubber,
 * brass and glowing trim in a single draw call per moving part, and a finish can
 * repaint the whole gun.
 *
 * Gun space: muzzle toward -z, up +y, origin at the receiver. Profiles are written
 * as (u, v) pairs, u = distance toward the muzzle, v = up, which reads like a side
 * drawing of the gun.
 *
 * Moving parts go in buckets: body, mag, action (bolt, slide, pump), and the hands
 * (rhand, lhand) so the first-person arms can replace them.
 */

export interface Mat { slot: number; shade?: number; }
export type V2 = [number, number];
export type V3 = [number, number, number];

/** Shorthand materials: a slot and a shade. */
export const M = (() => {
  const m = (s: SlotName, shade = 1): Mat => ({ slot: SLOT[s], shade });
  return {
    A: m('paintA'), A2: m('paintA', 0.78), B: m('paintB'), B2: m('paintB', 0.8),
    accent: m('accent'), metal: m('metal'), metalHi: m('metal', 1.35), polymer: m('polymer'), polymer2: m('polymer', 1.35),
    polymerDk: m('polymer', 0.7), grip: m('grip'), glow: m('glow'), lens: m('lens'), steel: m('steel'), steelDk: m('steel', 0.7),
    wood: m('wood'), woodDk: m('wood', 0.72), dot: m('dot'), brass: m('brass'), shellRed: m('shellRed'),
    glove: m('glove'), glovePad: m('glovePad'), sleeve: m('sleeve'), sleeveSeam: m('sleeve', 0.85), cuff: m('cuff'),
    sleeveGlow: m('sleeveGlow'), amber: m('amber'), black: m('polymer', 0.45),
  } satisfies Record<string, Mat>;
})();

const tmpM = new Matrix4(), tmpQ = new Quaternion(), tmpE = new Euler(), tmpP = new Vector3(), ONE = new Vector3(1, 1, 1);
const UP = new Vector3(0, 1, 0);

export class Kit {
  private readonly buckets = new Map<string, BufferGeometry[]>();
  private cur = 'body';
  /** named points and frames the game needs (grips, sockets), in gun space */
  readonly points: Record<string, number[]> = {};

  /** Parts added from now on go into this moving piece (body, mag, action, rhand, lhand). */
  to(bucket: string): this { this.cur = bucket; return this; }

  /** Records a frame (position + quaternion) for the game to find, e.g. where a hand holds the gun. */
  mark(name: string, at: Matrix4): this {
    const p = new Vector3(), q = new Quaternion(), s = new Vector3();
    at.decompose(p, q, s);
    this.points[name] = [p.x, p.y, p.z, q.x, q.y, q.z, q.w].map((v) => Math.round(v * 1e5) / 1e5);
    return this;
  }

  add(g: BufferGeometry, m: Mat, mat?: Matrix4): this {
    let geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    if (mat) geo.applyMatrix4(mat);
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    const n = geo.getAttribute('position').count;
    geo.setAttribute('aSlot', new Float32BufferAttribute(new Float32Array(n).fill(m.slot), 1));
    geo.setAttribute('aShade', new Float32BufferAttribute(new Float32Array(n).fill(m.shade ?? 1), 1));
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
    tmpM.makeRotationY(Math.PI / 2);
    tmpM.setPosition(xc - (w - 2 * b) / 2, 0, 0);
    return this.add(g, m, tmpM);
  }

  /** The same profile as a thin plate on both sides of the gun (panels, inlays, glow strips). */
  sides(pts: V2[], halfW: number, m: Mat, t = 0.002): this {
    for (const s of [1, -1]) this.profile(pts, t, m, 0, [], s * (halfW + t / 2 - 0.0004));
    return this;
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

  ball(pos: V3, r: number, m: Mat, segs = 10): this { return this.add(new SphereGeometry(r, segs, Math.max(6, segs - 2)), m, place(pos)); }

  /** A ring around the bore (z) axis at pos. */
  ring(pos: V3, radius: number, tube: number, m: Mat, rot?: V3, segs = 16): this {
    return this.add(new TorusGeometry(radius, tube, 6, segs), m, place(pos, rot));
  }

  /** A slotted screw head facing along +x (side = 1) or -x (side = -1). */
  screw(pos: V3, r: number, side = 1, m: Mat = M.steelDk): this {
    const [x, y, z] = pos;
    this.tube([x - side * 0.0006, y, z], [x + side * 0.0012, y, z], r, m, r * 0.85, 8);
    this.box([0.0006, r * 0.35, r * 1.6], [x + side * 0.0013, y, z], M.black);
    return this;
  }

  /** A pin end flush with the side of the gun at x = ±halfW. */
  pins(u: number, v: number, halfW: number, r = 0.0022, m: Mat = M.steelDk): this {
    return this.tube([halfW + 0.0006, v, -u], [-halfW - 0.0006, v, -u], r, m, r, 8);
  }

  /** Grooves cut across a surface: count ribs along z from u0 to u1, at height v, width w. */
  ribs(u0: number, u1: number, n: number, v: number, w: number, h: number, m: Mat, depth = 0.003): this {
    for (let i = 0; i < n; i++) {
      const u = u0 + (u1 - u0) * (i + 0.5) / n;
      this.box([w, h, depth], [0, v, -u], m);
    }
    return this;
  }

  /** Picatinny-like teeth along a rail top from u0 to u1. */
  rail(u0: number, u1: number, v: number, w: number, m: Mat = M.polymer, base: Mat = M.polymer): this {
    this.profile([[u0, v - 0.008], [u1, v - 0.008], [u1, v], [u0, v]], w, base, 0.0012);
    for (let u = u0 + 0.004; u <= u1 - 0.004; u += 0.0105) this.box([w * 1.05, 0.0035, 0.0055], [0, v + 0.0017, -u], m);
    return this;
  }

  /** Merged geometry per bucket. */
  build(): Map<string, BufferGeometry> {
    const out = new Map<string, BufferGeometry>();
    for (const [k, list] of this.buckets) {
      const g = mergeGeometries(list, false)!;
      for (const p of list) p.dispose();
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

// ---------------------------------------------------------------- hands (placeholders until first-person arms)

function rbox(kit: Kit, at: Matrix4, size: V3, pos: V3, mat: Mat, rot?: V3, r = 0.006): void {
  const g = new RoundedBoxGeometry(size[0], size[1], size[2], 1, Math.min(r, size[0] / 2 - 1e-4, size[1] / 2 - 1e-4, size[2] / 2 - 1e-4));
  kit.add(g, mat, at.clone().multiply(place(pos, rot)));
}

/**
 * A gloved hand closed around a grip. The matrix puts the hand on the grip: local
 * origin at the middle of the grip, local -y along the grip toward its bottom,
 * local -z toward the muzzle side. gripW/gripD: the grip's width (x) and depth (z).
 * side: 1 right hand, -1 left hand.
 */
export function gripHand(kit: Kit, at: Matrix4, gripW: number, gripD: number, side = 1, fingers = 4, trigger = true): void {
  const hw = gripW / 2, hd = gripD / 2;
  kit.mark(side > 0 ? 'gripR' : 'gripL', at);
  rbox(kit, at, [0.02, 0.078, gripD + 0.03], [side * (hw + 0.011), -0.006, 0.004], M.glove);
  rbox(kit, at, [0.008, 0.05, gripD * 0.9], [side * (hw + 0.024), 0.004, 0.006], M.glovePad, undefined, 0.003);
  for (let i = 0; i < fingers; i++) {
    const y = 0.022 - i * 0.02 - (trigger ? 0.012 : 0);
    rbox(kit, at, [gripW + 0.026, 0.017, 0.019], [0, y, -hd - 0.008], M.glove, [0, 0, 0], 0.007);
    rbox(kit, at, [0.016, 0.016, gripD * 0.6], [-side * (hw + 0.007), y, -hd * 0.25], M.glove, undefined, 0.006);
    rbox(kit, at, [0.004, 0.009, 0.01], [side * 0.012, y + 0.002, -hd - 0.019], M.glovePad, undefined, 0.002);
  }
  if (trigger) rbox(kit, at, [0.016, 0.016, 0.05], [side * (hw + 0.004), 0.042, -hd - 0.012], M.glove, [0, side * 0.12, 0], 0.007);
  rbox(kit, at, [0.016, 0.017, 0.05], [-side * (hw + 0.006), 0.046, -hd * 0.3], M.glove, [0.35, 0, 0], 0.007);
  rbox(kit, at, [0.044, 0.04, 0.05], [side * (hw * 0.4 + 0.004), 0.058, hd + 0.016], M.glove, [0.4, 0, 0], 0.012);
}

/**
 * The support hand cupping something from below: palm under, fingers up the far
 * side, thumb along the near top. Local origin at the bottom middle of the part held,
 * the part running along -z.
 */
export function supportHand(kit: Kit, at: Matrix4, width: number, height: number): void {
  kit.mark('gripL', at);
  const hw = width / 2;
  rbox(kit, at, [width + 0.02, 0.022, 0.078], [-0.004, -0.012, 0], M.glove, [0, 0, 0.12], 0.009);
  rbox(kit, at, [0.009, 0.014, 0.05], [-hw - 0.004, -0.022, 0.004], M.glovePad, undefined, 0.003);
  for (let i = 0; i < 4; i++) {
    const z = -0.026 + i * 0.018;
    rbox(kit, at, [0.016, Math.min(height * 0.75, 0.05), 0.016], [hw + 0.009, height * 0.28, z], M.glove, [0, 0, -0.1], 0.007);
  }
  rbox(kit, at, [0.016, 0.016, 0.055], [-hw - 0.006, height * 0.55, -0.02], M.glove, [0, 0.2, 0], 0.007);
  rbox(kit, at, [0.046, 0.044, 0.05], [-hw - 0.02, -0.03, 0.045], M.glove, [0.3, 0, 0.5], 0.012);
}

/** A sleeved forearm from the wrist to past the edge of the screen. */
export function forearm(kit: Kit, wrist: V3, elbow: V3): void {
  const a = new Vector3(...wrist), b = new Vector3(...elbow), d = b.clone().sub(a).normalize();
  const at = (t: number): V3 => { const p = a.clone().addScaledVector(d, t); return [p.x, p.y, p.z]; };
  kit.tube(at(0.0), at(0.03), 0.028, M.cuff, 0.03, 12);
  kit.tube(at(0.03), at(0.038), 0.0305, M.sleeveGlow, 0.0305, 12);
  kit.tube(at(0.038), at(0.05), 0.031, M.cuff, 0.032, 12);
  kit.tube(at(0.05), a.distanceTo(b) > 0.1 ? [b.x, b.y, b.z] : at(0.4), 0.036, M.sleeve, 0.045, 12);
  kit.tube(at(0.09), at(0.3), 0.0372, M.sleeveSeam, 0.043, 12, true);
}
