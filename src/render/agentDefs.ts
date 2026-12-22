import {
  BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, TorusGeometry, Vector3,
} from 'three';
import { eyes } from './face';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * The four agents. Each is a base body from the Quaternius pack (CC0) painted in
 * its own colours by body region, with its own hair and gear modelled here and
 * fixed to the skeleton's bones. Everything is in the body's bind space: T-pose,
 * feet at the origin, facing +z, metres.
 */

export type Region = 'skin' | 'top' | 'sleeve' | 'forearm' | 'glove' | 'belt' | 'legs' | 'boots' | 'face';

export interface AgentPalette {
  skin: number; top: number; sleeve: number; forearm: number; glove: number; belt: number; legs: number; boots: number;
  hair: number; brow: number; accent: number; glow: number; iris: number;
}

/** drape: hangs from the pelvis but follows each thigh the lower it is */
export interface GearPart { geo: BufferGeometry; bone: string; color: number; glow?: number; drape?: boolean }

/** Where the bones sit in bind pose, plus which side is the character's left (+x or -x). */
export interface Rig { at(bone: string): Vector3; left: number; }

export interface AgentDef {
  name: string;
  body: 'male' | 'female';
  /** a figure of our own (scripts/agents), in place of the dressed base body */
  sculpted?: string;
  hair: string[];
  pal: AgentPalette;
  gear(rig: Rig, add: (p: GearPart) => void): void;
}

// ---------------------------------------------------------------- shapes

const m4 = new Matrix4(), q = new Quaternion(), e = new Euler(), one = new Vector3(1, 1, 1);
function place(g: BufferGeometry, p: Vector3, rot?: [number, number, number], scale?: [number, number, number]): BufferGeometry {
  e.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0);
  q.setFromEuler(e);
  g.applyMatrix4(m4.compose(p, q, scale ? new Vector3(...scale) : one));
  g.deleteAttribute('uv');
  return g;
}
const rbox = (s: [number, number, number], p: Vector3, rot?: [number, number, number], r = 0.012) =>
  place(new RoundedBoxGeometry(s[0], s[1], s[2], 1, Math.min(r, s[0] / 2.2, s[1] / 2.2, s[2] / 2.2)), p, rot);
const box = (s: [number, number, number], p: Vector3, rot?: [number, number, number]) => place(new BoxGeometry(s[0], s[1], s[2]), p, rot);
/** cylinder along y unless rotated */
const cyl = (r0: number, r1: number, h: number, p: Vector3, rot?: [number, number, number], seg = 9, open = false, scale?: [number, number, number]) =>
  place(new CylinderGeometry(r1, r0, h, seg, 1, open), p, rot, scale);
const ring = (r: number, t: number, p: Vector3, rot?: [number, number, number], seg = 16) => place(new TorusGeometry(r, t, 4, seg), p, rot);

/**
 * A skin stretched over a row of rings, closed at both ends: boots, cuffs, coat tails. A ring is a
 * rounded box shape: its middle, half sizes, how square it is (2: an ellipse, 4: nearly a box), and
 * whether it lies flat (a leg's) or stands up facing z (a foot's). `floor` flattens what is below it.
 */
interface Ring { c: [number, number, number]; a: number; b: number; n?: number; up?: boolean; floor?: number }
function loft(rings: Ring[], seg = 14, open = false): BufferGeometry {
  const P: number[] = [], I: number[] = [], pw = (x: number, n: number) => Math.sign(x) * Math.pow(Math.abs(x), 2 / n);
  for (const r of rings) for (let i = 0; i < seg; i++) {
    const t = (i / seg) * Math.PI * 2, n = r.n ?? 2.3, u = r.a * pw(Math.cos(t), n), w = r.b * pw(Math.sin(t), n);
    if (r.up) P.push(r.c[0] + u, Math.max(r.floor ?? -9, r.c[1] + w), r.c[2]); else P.push(r.c[0] + u, r.c[1], r.c[2] - w);
  }
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < seg; i++) {
    const a = k * seg + i, b = k * seg + (i + 1) % seg;
    I.push(a, b, b + seg, a, b + seg, a + seg);
  }
  if (!open) for (const k of [0, rings.length - 1]) {
    const m = P.length / 3, c = rings[k].c;
    P.push(c[0], Math.max(rings[k].floor ?? -9, c[1]), c[2]);
    for (let i = 0; i < seg; i++) { const a = k * seg + i, b = k * seg + (i + 1) % seg; if (k) I.push(m, a, b); else I.push(m, b, a); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

/** A pair of boots over the bare feet (dress() leaves those out): shaft and cuff on the shin, the foot, a toe cap that bends with the toes, and a tread. */
function boots(r: Rig, add: (p: GearPart) => void, o: { upper: number; sole: number; trim: number; top?: number; bulk?: number }): void {
  const top = o.top ?? 0.3, k = o.bulk ?? 1;
  for (const s of ['l', 'r'] as const) {
    const f = r.at('foot_' + s), b = r.at('ball_' + s), x = f.x, out = Math.sign(x) * 0.006;
    const heel = f.z - 0.062, toe = b.z + 0.092;
    // the shaft: from the ankle up the shin, with a rolled cuff
    add({ geo: loft([
      { c: [x, 0.085, f.z + 0.012], a: 0.05 * k, b: 0.062 * k }, { c: [x, 0.13, f.z + 0.002], a: 0.047 * k, b: 0.058 * k }, { c: [x, 0.2, f.z - 0.002], a: 0.053 * k, b: 0.064 * k },
      { c: [x, top - 0.035, f.z - 0.002], a: 0.062 * k, b: 0.072 * k }, { c: [x, top - 0.033, f.z - 0.002], a: 0.069 * k, b: 0.079 * k }, { c: [x, top, f.z - 0.002], a: 0.07 * k, b: 0.08 * k }, { c: [x, top + 0.004, f.z - 0.002], a: 0.06 * k, b: 0.07 * k },
    ]), bone: 'calf_' + s, color: o.upper });
    // the foot, heel to instep
    add({ geo: loft([
      { c: [x, 0.055, heel - 0.012], a: 0.026, b: 0.04, up: true, n: 2.6 }, { c: [x, 0.066, heel + 0.006], a: 0.042 * k, b: 0.062, up: true, n: 2.6, floor: 0.012 }, { c: [x, 0.075, f.z], a: 0.047 * k, b: 0.075, up: true, n: 2.5, floor: 0.012 },
      { c: [x, 0.068, f.z + 0.045], a: 0.048 * k, b: 0.068, up: true, n: 2.4, floor: 0.012 }, { c: [x + out, 0.048, b.z - 0.035], a: 0.053 * k, b: 0.05, up: true, n: 2.4, floor: 0.012 }, { c: [x + out, 0.038, b.z + 0.012], a: 0.055 * k, b: 0.041, up: true, n: 2.5, floor: 0.012 },
    ]), bone: 'foot_' + s, color: o.upper });
    // the toe cap
    add({ geo: loft([
      { c: [x + out, 0.036, b.z - 0.012], a: 0.057 * k, b: 0.044, up: true, n: 2.6, floor: 0.01 }, { c: [x + out, 0.034, b.z + 0.04], a: 0.055 * k, b: 0.04, up: true, n: 2.6, floor: 0.01 },
      { c: [x + out, 0.03, toe - 0.022], a: 0.045 * k, b: 0.033, up: true, n: 2.4, floor: 0.01 }, { c: [x + out, 0.024, toe], a: 0.022, b: 0.016, up: true, n: 2.2, floor: 0.01 },
    ]), bone: 'ball_' + s, color: o.trim });
    // the tread: a raised heel and a sole that rolls with the toes
    add({ geo: loft([{ c: [x, -0.008, heel + 0.036], a: 0.045 * k, b: 0.05, n: 3 }, { c: [x, 0.024, heel + 0.036], a: 0.049 * k, b: 0.055, n: 3 }], 12), bone: 'foot_' + s, color: o.sole });
    add({ geo: loft([{ c: [x + out * 0.5, 0.0, b.z - 0.045], a: 0.05 * k, b: 0.07, n: 3 }, { c: [x + out * 0.5, 0.022, b.z - 0.045], a: 0.055 * k, b: 0.075, n: 3 }], 12), bone: 'foot_' + s, color: o.sole });
    add({ geo: loft([{ c: [x + out, -0.006, b.z + 0.03], a: 0.054 * k, b: 0.062, n: 2.6 }, { c: [x + out, 0.02, b.z + 0.03], a: 0.059 * k, b: 0.067, n: 2.6 }], 14), bone: 'ball_' + s, color: o.sole });
    // two straps
    for (const y of [0.125, 0.19]) add({ geo: loft([{ c: [x, y - 0.011, f.z], a: 0.054 * k + (y - 0.12) * 0.08, b: 0.066 * k + (y - 0.12) * 0.08 }, { c: [x, y + 0.011, f.z], a: 0.055 * k + (y - 0.12) * 0.08, b: 0.067 * k + (y - 0.12) * 0.08 }], 12, true), bone: 'calf_' + s, color: o.trim });
  }
}

/** Trouser legs gathered over the boot tops. */
function cuffs(r: Rig, add: (p: GearPart) => void, color: number, y = 0.3, k = 1): void {
  for (const s of ['l', 'r'] as const) {
    const f = r.at('foot_' + s), c = r.at('calf_' + s), z = (f.z + c.z) / 2 - 0.012;
    add({ geo: loft([{ c: [f.x, y - 0.012, f.z], a: 0.06 * k, b: 0.07 * k }, { c: [f.x, y + 0.012, f.z], a: 0.082 * k, b: 0.092 * k }, { c: [f.x, y + 0.06, z - 0.008], a: 0.084 * k, b: 0.094 * k }, { c: [f.x, y + 0.13, z], a: 0.074 * k, b: 0.086 * k }], 14, true), bone: 'calf_' + s, color });
  }
}

/** A coat's tail: hangs from the belt around the hips. */
function skirt(r: Rig, add: (p: GearPart) => void, color: number, drop: number, w: number, trim: number): void {
  const p = r.at('pelvis'), y = p.y + 0.075, z = p.z + 0.012, d = 0.124;
  // rings from the hem up: a skin's outside is on the left of the way it is wound
  add({ geo: loft([{ c: [0, y - drop, z - 0.008], a: w * 1.05, b: d * 1.2 }, { c: [0, y - drop, z - 0.008], a: w * 1.1, b: d * 1.26 }, { c: [0, y - 0.05, z], a: w * 0.98, b: d * 1.12 }, { c: [0, y, z + 0.01], a: w * 0.86, b: d }], 20, true), bone: 'pelvis', color, drape: true });
  add({ geo: loft([{ c: [0, y - drop - 0.001, z - 0.008], a: w * 1.107, b: d * 1.268 }, { c: [0, y - drop + 0.014, z - 0.007], a: w * 1.105, b: d * 1.262 }], 20, true), bone: 'pelvis', color: trim, drape: true });
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const HALF = Math.PI / 2;

// ---------------------------------------------------------------- agents

export const AGENTS: AgentDef[] = [
  {
    // a sharp duelist: fitted jacket with a high collar, one armoured shoulder, teal lines
    name: 'Vesper', sculpted: 'vesper', body: 'male', hair: ['Hair_SimpleParted', 'Eyebrows_Regular'],
    pal: {
      skin: 0xdba684, top: 0x363f5c, sleeve: 0x363f5c, forearm: 0x363f5c, glove: 0x262833, belt: 0x1c7f80,
      legs: 0x363947, boots: 0x262833, hair: 0x201e2a, brow: 0x17151d, accent: 0x7d8496, glow: 0x46e0d2, iris: 0x3a9a9c,
    },
    gear(r, add) {
      const L = r.left;
      const neck = r.at('neck_01'), chest = r.at('spine_03'), waist = r.at('spine_01'), pel = r.at('pelvis');
      // high collar, open at the front
      add({ geo: cyl(0.085, 0.078, 0.085, v(0, neck.y + 0.02, neck.z - 0.005), undefined, 14, true, [1, 1, 0.9]), bone: 'neck_01', color: 0x24343f });
      add({ geo: ring(0.08, 0.008, v(0, neck.y + 0.062, neck.z - 0.005), [HALF, 0, 0]), bone: 'neck_01', color: 0x39f0dc, glow: 1 });
      // armoured left shoulder: two stacked plates
      const sh = r.at('upperarm_l');
      add({ geo: rbox([0.16, 0.045, 0.15], v(sh.x + L * 0.05, sh.y + 0.065, sh.z), [0, 0, -L * 0.25]), bone: 'upperarm_l', color: 0x9aa7b1 });
      add({ geo: rbox([0.12, 0.035, 0.13], v(sh.x + L * 0.11, sh.y + 0.03, sh.z), [0, 0, -L * 0.6]), bone: 'upperarm_l', color: 0x7d8993 });
      add({ geo: box([0.12, 0.006, 0.006], v(sh.x + L * 0.05, sh.y + 0.09, sh.z + 0.07), [0, 0, -L * 0.25]), bone: 'upperarm_l', color: 0x39f0dc, glow: 1 });
      // chest: a diagonal glowing seam and a chest rig
      add({ geo: box([0.008, 0.2, 0.006], v(-L * 0.03, chest.y + 0.02, chest.z + 0.125), [0, 0, L * 0.45]), bone: 'spine_03', color: 0x39f0dc, glow: 1 });
      add({ geo: rbox([0.22, 0.09, 0.05], v(0, chest.y - 0.07, chest.z + 0.11)), bone: 'spine_03', color: 0x1f2c35 });
      // belt with a buckle, holster on the right thigh
      add({ geo: cyl(0.155, 0.15, 0.05, v(0, waist.y - 0.06, waist.z + 0.005), undefined, 16, false, [1.05, 1, 0.8]), bone: 'pelvis', color: 0x16181c });
      add({ geo: rbox([0.05, 0.04, 0.02], v(0, waist.y - 0.06, waist.z + 0.125)), bone: 'pelvis', color: 0x9aa7b1 });
      const th = r.at('thigh_r');
      add({ geo: rbox([0.05, 0.14, 0.09], v(th.x - L * 0.09, th.y - 0.12, th.z + 0.01)), bone: 'thigh_r', color: 0x16181c });
      // glowing line down the outside of each forearm
      for (const s of ['l', 'r'] as const) {
        const a = r.at('lowerarm_' + s), sgn = s === 'l' ? L : -L;
        add({ geo: box([0.16, 0.006, 0.006], v(a.x + sgn * 0.11, a.y + 0.035, a.z + 0.02)), bone: 'lowerarm_' + s, color: 0x39f0dc, glow: 1 });
      }
      void pel;
      boots(r, add, { upper: 0x23262c, sole: 0x111317, trim: 0x39434d, top: 0.33 });
      cuffs(r, add, 0x454b56, 0.33);
      skirt(r, add, 0x35566a, 0.15, 0.198, 0x24343f);
    },
  },
  {
    // a scout: light gear, goggles pushed up, a wrapped scarf and orange accents
    name: 'Kite', body: 'female', hair: ['Hair_Buns', 'Eyebrows_Female'],
    pal: {
      skin: 0xe6b999, top: 0x4c6070, sleeve: 0x4c6070, forearm: 0xd8cbb2, glove: 0x3a3430, belt: 0x6e4e34,
      legs: 0x9a8264, boots: 0x4a382b, hair: 0x15110f, brow: 0x15110f, accent: 0xf07a32, glow: 0xff8a3d, iris: 0xa8682c,
    },
    gear(r, add) {
      const L = r.left;
      const neck = r.at('neck_01'), head = r.at('Head'), chest = r.at('spine_03'), waist = r.at('spine_01');
      // scarf wrapped around the neck, tail over the right shoulder
      add({ geo: cyl(0.09, 0.08, 0.07, v(0, neck.y + 0.0, neck.z), undefined, 14, false, [1.05, 1, 1]), bone: 'neck_01', color: 0xf07a32 });
      add({ geo: rbox([0.06, 0.16, 0.025], v(-L * 0.07, chest.y + 0.05, chest.z - 0.11), [0.2, 0, 0]), bone: 'spine_03', color: 0xd9662a });
      // goggles up on the forehead
      const gy = head.y + 0.196, gz = head.z + 0.092;
      add({ geo: cyl(0.03, 0.03, 0.022, v(L * 0.035, gy, gz), [HALF - 0.4, 0, 0]), bone: 'Head', color: 0x2a2622 });
      add({ geo: cyl(0.03, 0.03, 0.022, v(-L * 0.035, gy, gz), [HALF - 0.4, 0, 0]), bone: 'Head', color: 0x2a2622 });
      add({ geo: cyl(0.024, 0.024, 0.006, v(L * 0.035, gy + 0.004, gz + 0.012), [HALF - 0.4, 0, 0]), bone: 'Head', color: 0xc85a1c, glow: 0.35 });
      add({ geo: cyl(0.024, 0.024, 0.006, v(-L * 0.035, gy + 0.004, gz + 0.012), [HALF - 0.4, 0, 0]), bone: 'Head', color: 0xc85a1c, glow: 0.35 });
      add({ geo: ring(0.108, 0.009, v(0, gy - 0.012, head.z - 0.008), [HALF - 0.12, 0, 0]), bone: 'Head', color: 0x2a2622 });
      // light chest harness with an orange stripe
      add({ geo: rbox([0.2, 0.05, 0.04], v(0, chest.y - 0.02, chest.z + 0.1)), bone: 'spine_03', color: 0x2a2622 });
      add({ geo: box([0.2, 0.008, 0.008], v(0, chest.y - 0.02, chest.z + 0.122)), bone: 'spine_03', color: 0xff8a3d, glow: 1 });
      // small pack on the back
      add({ geo: rbox([0.2, 0.22, 0.09], v(0, chest.y - 0.08, chest.z - 0.13)), bone: 'spine_02', color: 0x5a3f2a });
      add({ geo: box([0.14, 0.008, 0.008], v(0, chest.y - 0.02, chest.z - 0.178)), bone: 'spine_02', color: 0xff8a3d, glow: 1 });
      // belt with pouches, knee pads
      add({ geo: cyl(0.145, 0.14, 0.045, v(0, waist.y - 0.07, waist.z), undefined, 16, false, [1.05, 1, 0.85]), bone: 'pelvis', color: 0x5a3f2a });
      for (const s of [1, -1]) add({ geo: rbox([0.06, 0.06, 0.04], v(s * 0.11, waist.y - 0.09, waist.z + 0.07)), bone: 'pelvis', color: 0x2a2622 });
      for (const s of ['l', 'r'] as const) {
        const c = r.at('calf_' + s);
        add({ geo: rbox([0.1, 0.1, 0.05], v(c.x, c.y, c.z + 0.06)), bone: 'calf_' + s, color: 0xf07a32 });
      }
      boots(r, add, { upper: 0x4a382b, sole: 0x1c1613, trim: 0x6a4c36, top: 0.24, bulk: 0.95 });
      cuffs(r, add, 0x9a8264, 0.235, 0.92);
      skirt(r, add, 0x44566a, 0.12, 0.222, 0xf07a32);
    },
  },
  {
    // the anchor: a heavy build, armour vest, big shoulder pads, a respirator
    name: 'Bramble', body: 'male', hair: ['Hair_Buzzed', 'Hair_Beard', 'Eyebrows_Regular'],
    pal: {
      skin: 0x9a6444, top: 0x5f6a46, sleeve: 0x5f6a46, forearm: 0x9a6444, glove: 0x3a3830, belt: 0x3a3830,
      legs: 0x565a4a, boots: 0x2e2c26, hair: 0x141210, brow: 0x141210, accent: 0xa77b47, glow: 0xffb347, iris: 0x8a5526,
    },
    gear(r, add) {
      const L = r.left;
      const head = r.at('Head'), chest = r.at('spine_03'), mid = r.at('spine_02'), waist = r.at('spine_01');
      // armour vest: front and back plates over a padded core
      add({ geo: rbox([0.4, 0.36, 0.31], v(0, mid.y + 0.07, mid.z + 0.005), undefined, 0.05), bone: 'spine_02', color: 0x6c7650 });
      add({ geo: rbox([0.3, 0.24, 0.04], v(0, chest.y - 0.02, chest.z + 0.165), [-0.08, 0, 0], 0.015), bone: 'spine_03', color: 0xa77b47 });
      add({ geo: rbox([0.3, 0.26, 0.04], v(0, chest.y - 0.04, chest.z - 0.17), [0.06, 0, 0], 0.015), bone: 'spine_03', color: 0x8a6538 });
      add({ geo: box([0.22, 0.01, 0.008], v(0, chest.y + 0.06, chest.z + 0.19)), bone: 'spine_03', color: 0xffb347, glow: 1 });
      for (const s of [1, -1]) add({ geo: rbox([0.07, 0.1, 0.05], v(s * 0.1, mid.y - 0.06, mid.z + 0.17)), bone: 'spine_02', color: 0x3d4430 });
      // big shoulder pads
      for (const s of ['l', 'r'] as const) {
        const a = r.at('upperarm_' + s), sgn = s === 'l' ? L : -L;
        add({ geo: rbox([0.19, 0.08, 0.19], v(a.x + sgn * 0.05, a.y + 0.07, a.z), [0, 0, -sgn * 0.3], 0.03), bone: 'upperarm_' + s, color: 0xa77b47 });
        add({ geo: rbox([0.15, 0.05, 0.16], v(a.x + sgn * 0.13, a.y + 0.02, a.z), [0, 0, -sgn * 0.7], 0.02), bone: 'upperarm_' + s, color: 0x8a6538 });
        // forearm guards
        const f = r.at('lowerarm_' + s);
        add({ geo: rbox([0.16, 0.075, 0.085], v(f.x + sgn * 0.11, f.y + 0.005, f.z + 0.005), undefined, 0.02), bone: 'lowerarm_' + s, color: 0x3d4430 });
      }
      // respirator over the mouth with two filters
      const my = head.y + 0.035, mz = head.z + 0.11;
      add({ geo: rbox([0.1, 0.06, 0.05], v(0, my, mz), undefined, 0.02), bone: 'Head', color: 0x2b2a24 });
      for (const s of [1, -1]) add({ geo: cyl(0.025, 0.025, 0.035, v(s * 0.05, my - 0.012, mz + 0.012), [HALF, 0, s * 0.5]), bone: 'Head', color: 0xa77b47 });
      add({ geo: box([0.04, 0.006, 0.006], v(0, my + 0.012, mz + 0.026)), bone: 'Head', color: 0xffb347, glow: 1 });
      // heavy belt and knee pads
      add({ geo: cyl(0.165, 0.16, 0.06, v(0, waist.y - 0.06, waist.z), undefined, 16, false, [1.08, 1, 0.85]), bone: 'pelvis', color: 0x2b2a24 });
      for (const s of ['l', 'r'] as const) {
        const c = r.at('calf_' + s);
        add({ geo: rbox([0.12, 0.12, 0.06], v(c.x, c.y + 0.01, c.z + 0.065), undefined, 0.02), bone: 'calf_' + s, color: 0xa77b47 });
      }
      boots(r, add, { upper: 0x3a372e, sole: 0x15140f, trim: 0x8a6538, top: 0.31, bulk: 1.14 });
      cuffs(r, add, 0x565a4a, 0.31, 1.12);
    },
  },
  {
    // the light-bender: a sleek white and gold suit, glowing panels and a ring of light on the back
    name: 'Lumen', body: 'female', hair: ['Hair_Long', 'Eyebrows_Female'],
    pal: {
      skin: 0xb98463, top: 0xe9e6df, sleeve: 0xe9e6df, forearm: 0xe9e6df, glove: 0xc9a24a, belt: 0xcfcac0,
      legs: 0xd9d5cc, boots: 0x9c8a62, hair: 0xd6d8de, brow: 0x6c6a70, accent: 0xc9a24a, glow: 0xffd27a, iris: 0xe2b04a,
    },
    gear(r, add) {
      const L = r.left;
      const neck = r.at('neck_01'), chest = r.at('spine_03'), waist = r.at('spine_01');
      // gold collar and a glowing chest panel
      add({ geo: ring(0.08, 0.012, v(0, neck.y + 0.0, neck.z), [HALF, 0, 0]), bone: 'neck_01', color: 0xc9a24a });
      add({ geo: rbox([0.12, 0.1, 0.02], v(0, chest.y - 0.01, chest.z + 0.12), [-0.1, 0, 0], 0.01), bone: 'spine_03', color: 0xffd27a, glow: 1 });
      add({ geo: rbox([0.16, 0.13, 0.015], v(0, chest.y - 0.01, chest.z + 0.112), [-0.1, 0, 0], 0.01), bone: 'spine_03', color: 0xc9a24a });
      // the ring of light behind the shoulders
      add({ geo: ring(0.2, 0.012, v(0, chest.y + 0.06, chest.z - 0.2), [0, 0, 0], 24), bone: 'spine_03', color: 0xffd27a, glow: 1 });
      add({ geo: rbox([0.06, 0.12, 0.05], v(0, chest.y + 0.0, chest.z - 0.14)), bone: 'spine_03', color: 0xc9a24a });
      // gold bands on the upper arms and wrists, glowing strips on the thighs
      for (const s of ['l', 'r'] as const) {
        const a = r.at('upperarm_' + s), f = r.at('lowerarm_' + s), sgn = s === 'l' ? L : -L;
        add({ geo: cyl(0.05, 0.05, 0.03, v(a.x + sgn * 0.12, a.y, a.z), [0, 0, HALF]), bone: 'upperarm_' + s, color: 0xc9a24a });
        add({ geo: cyl(0.043, 0.043, 0.04, v(f.x + sgn * 0.2, f.y, f.z), [0, 0, HALF]), bone: 'lowerarm_' + s, color: 0xc9a24a });
        const t = r.at('thigh_' + s);
        add({ geo: box([0.008, 0.22, 0.008], v(t.x + sgn * 0.075, t.y - 0.2, t.z + 0.02)), bone: 'thigh_' + s, color: 0xffd27a, glow: 1 });
      }
      // belt with a light disc at the front
      add({ geo: cyl(0.14, 0.135, 0.035, v(0, waist.y - 0.07, waist.z), undefined, 16, false, [1.05, 1, 0.85]), bone: 'pelvis', color: 0xc9a24a });
      add({ geo: cyl(0.025, 0.025, 0.01, v(0, waist.y - 0.07, waist.z + 0.12), [HALF, 0, 0]), bone: 'pelvis', color: 0xffd27a, glow: 1 });
      boots(r, add, { upper: 0xe9e6df, sole: 0x7a6a45, trim: 0xc9a24a, top: 0.36, bulk: 0.95 });
      skirt(r, add, 0xe9e6df, 0.17, 0.225, 0xc9a24a);
    },
  },
];

/** Everything an agent wears, and the eyes they look out with. */
export function gearOf(def: AgentDef, rig: Rig, add: (p: GearPart) => void): void {
  def.gear(rig, add);
  eyes(rig.at('Head'), def.body, def.pal.iris, add);
}

/** cloth hangs off the body: how far a region's skin is pushed out (metres), and how deep its folds are */
export const CLOTH: Partial<Record<Region, [number, number]>> = { legs: [0.011, 0.006], sleeve: [0.009, 0.005], top: [0.006, 0.0025] };

/** Which colour region a skin vertex is in, from its strongest bone and where it sits. */
export function regionOf(bone: string, y: number): Region {
  if (bone === 'Head') return 'face';
  if (bone === 'neck_01') return 'skin';
  if (bone.startsWith('spine') || bone.startsWith('clavicle')) return 'top';
  if (bone === 'pelvis') return y > 0.98 ? 'belt' : 'legs';
  if (bone.startsWith('upperarm')) return 'sleeve';
  if (bone.startsWith('lowerarm')) return 'forearm';
  if (bone.startsWith('hand') || /^(index|middle|ring|pinky|thumb)/.test(bone)) return 'glove';
  if (bone.startsWith('thigh') || bone.startsWith('calf')) return 'legs';
  if (bone.startsWith('foot') || bone.startsWith('ball')) return 'boots';
  return 'top';
}
