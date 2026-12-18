import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, TorusGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * The four agents. Each is a base body from the Quaternius pack (CC0) painted in
 * its own colours by body region, with its own hair and gear modelled here and
 * fixed to the skeleton's bones. Everything is in the body's bind space: T-pose,
 * feet at the origin, facing +z, metres.
 */

export type Region = 'skin' | 'top' | 'sleeve' | 'forearm' | 'glove' | 'belt' | 'legs' | 'boots' | 'eye';

export interface AgentPalette {
  skin: number; top: number; sleeve: number; forearm: number; glove: number; belt: number; legs: number; boots: number;
  hair: number; brow: number; accent: number; glow: number;
}

export interface GearPart { geo: BufferGeometry; bone: string; color: number; glow?: number; }

/** Where the bones sit in bind pose, plus which side is the character's left (+x or -x). */
export interface Rig { at(bone: string): Vector3; left: number; }

export interface AgentDef {
  name: string;
  body: 'male' | 'female';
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

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const HALF = Math.PI / 2;

// ---------------------------------------------------------------- agents

export const AGENTS: AgentDef[] = [
  {
    // a sharp duelist: fitted jacket with a high collar, one armoured shoulder, teal lines
    name: 'Vesper', body: 'male', hair: ['Hair_SimpleParted', 'Eyebrows_Regular'],
    pal: {
      skin: 0xd1a07f, top: 0x3d6073, sleeve: 0x3d6073, forearm: 0x2c4655, glove: 0x2a2d33, belt: 0x23262b,
      legs: 0x454b56, boots: 0x2a2b30, hair: 0x2a1c15, brow: 0x241812, accent: 0x9aa7b1, glow: 0x39f0dc,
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
    },
  },
  {
    // a scout: light gear, goggles pushed up, a wrapped scarf and orange accents
    name: 'Kite', body: 'female', hair: ['Hair_Buns', 'Eyebrows_Female'],
    pal: {
      skin: 0xe6b999, top: 0x4c6070, sleeve: 0x4c6070, forearm: 0xd8cbb2, glove: 0x3a3430, belt: 0x6e4e34,
      legs: 0x9a8264, boots: 0x4a382b, hair: 0x15110f, brow: 0x15110f, accent: 0xf07a32, glow: 0xff8a3d,
    },
    gear(r, add) {
      const L = r.left;
      const neck = r.at('neck_01'), head = r.at('Head'), chest = r.at('spine_03'), waist = r.at('spine_01');
      // scarf wrapped around the neck, tail over the right shoulder
      add({ geo: cyl(0.09, 0.08, 0.07, v(0, neck.y + 0.0, neck.z), undefined, 14, false, [1.05, 1, 1]), bone: 'neck_01', color: 0xf07a32 });
      add({ geo: rbox([0.06, 0.16, 0.025], v(-L * 0.07, chest.y + 0.05, chest.z - 0.11), [0.2, 0, 0]), bone: 'spine_03', color: 0xd9662a });
      // goggles up on the forehead
      const gy = head.y + 0.175, gz = head.z + 0.06;
      add({ geo: cyl(0.03, 0.03, 0.022, v(L * 0.035, gy, gz), [HALF - 0.4, 0, 0]), bone: 'Head', color: 0x2a2622 });
      add({ geo: cyl(0.03, 0.03, 0.022, v(-L * 0.035, gy, gz), [HALF - 0.4, 0, 0]), bone: 'Head', color: 0x2a2622 });
      add({ geo: cyl(0.024, 0.024, 0.006, v(L * 0.035, gy + 0.004, gz + 0.012), [HALF - 0.4, 0, 0]), bone: 'Head', color: 0xff8a3d, glow: 1 });
      add({ geo: cyl(0.024, 0.024, 0.006, v(-L * 0.035, gy + 0.004, gz + 0.012), [HALF - 0.4, 0, 0]), bone: 'Head', color: 0xff8a3d, glow: 1 });
      add({ geo: ring(0.092, 0.008, v(0, gy - 0.005, head.z - 0.005), [HALF - 0.35, 0, 0]), bone: 'Head', color: 0x2a2622 });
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
    },
  },
  {
    // the anchor: a heavy build, armour vest, big shoulder pads, a respirator
    name: 'Bramble', body: 'male', hair: ['Hair_Buzzed', 'Hair_Beard', 'Eyebrows_Regular'],
    pal: {
      skin: 0x9a6444, top: 0x5f6a46, sleeve: 0x5f6a46, forearm: 0x9a6444, glove: 0x3a3830, belt: 0x3a3830,
      legs: 0x565a4a, boots: 0x2e2c26, hair: 0x141210, brow: 0x141210, accent: 0xa77b47, glow: 0xffb347,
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
    },
  },
  {
    // the light-bender: a sleek white and gold suit, glowing panels and a ring of light on the back
    name: 'Lumen', body: 'female', hair: ['Hair_Long', 'Eyebrows_Female'],
    pal: {
      skin: 0xb98463, top: 0xe9e6df, sleeve: 0xe9e6df, forearm: 0xe9e6df, glove: 0xc9a24a, belt: 0xcfcac0,
      legs: 0xd9d5cc, boots: 0x9c8a62, hair: 0xd6d8de, brow: 0x6c6a70, accent: 0xc9a24a, glow: 0xffd27a,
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
    },
  },
];

/** Which colour region a skin vertex is in, from its strongest bone and where it sits. */
export function regionOf(bone: string, x: number, y: number, z: number, head: Vector3, left: number): Region {
  if (bone === 'Head') {
    // two dark eyes on the front of the face
    const ey = head.y + 0.088, ex = Math.abs(x);
    if (z > head.z + 0.075 && Math.abs(y - ey) < 0.011 && ex > 0.018 && ex < 0.048) return 'eye';
    return 'skin';
  }
  if (bone === 'neck_01') return 'skin';
  if (bone.startsWith('spine') || bone.startsWith('clavicle')) return 'top';
  if (bone === 'pelvis') return y > 0.98 ? 'belt' : 'legs';
  if (bone.startsWith('upperarm')) return 'sleeve';
  if (bone.startsWith('lowerarm')) return 'forearm';
  if (bone.startsWith('hand') || /^(index|middle|ring|pinky|thumb)/.test(bone)) return 'glove';
  if (bone.startsWith('thigh') || bone.startsWith('calf')) return 'legs';
  if (bone.startsWith('foot') || bone.startsWith('ball')) return 'boots';
  void left; void x;
  return 'top';
}
