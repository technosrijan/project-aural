import {
  BoxGeometry, BufferGeometry, Color, DynamicDrawUsage, Euler, Float32BufferAttribute, IcosahedronGeometry,
  InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BODY } from '../sim/body';
import type { Actor } from '../sim/sim';

/**
 * Bot bodies: an original blocky soldier, built to the hitbox numbers in BODY
 * (head sphere at BODY.headY, torso up to BODY.top, legs below BODY.legsTop), so
 * a shot that looks like a headshot is one. All bots are one instanced draw call.
 * Feet at the origin, facing -z.
 */

type Part = [size: [number, number, number], pos: [number, number, number], color: number, rot?: [number, number, number]];
const SUIT = 0x7d3a33, SUIT_D = 0x5b2925, PANTS = 0x34373d, BOOT = 0x1d1e22, SKIN = 0x6b4a3a, VISOR = 0xf2c14e, GUN = 0x1a1b1f;

const PARTS: Part[] = [
  [[0.15, 0.78, 0.18], [-0.1, 0.47, 0], PANTS],                  // left leg
  [[0.15, 0.78, 0.18], [0.1, 0.47, 0], PANTS],                   // right leg
  [[0.16, 0.08, 0.24], [-0.1, 0.04, -0.03], BOOT],
  [[0.16, 0.08, 0.24], [0.1, 0.04, -0.03], BOOT],
  [[0.46, 0.58, 0.27], [0, BODY.legsTop + 0.29, 0], SUIT],      // torso
  [[0.40, 0.22, 0.30], [0, BODY.legsTop + 0.42, 0.005], SUIT_D], // chest rig
  [[0.12, 0.08, 0.12], [0, BODY.top + 0.04, 0], SKIN],          // neck
  [[0.11, 0.32, 0.12], [0.27, 1.22, -0.08], SUIT, [0.9, 0, 0.1]],   // right upper arm
  [[0.10, 0.10, 0.34], [0.17, 1.24, -0.34], SUIT_D, [0, 0.35, 0]],  // right forearm to the grip
  [[0.11, 0.32, 0.12], [-0.27, 1.22, -0.1], SUIT, [0.95, 0, -0.1]], // left upper arm
  [[0.10, 0.10, 0.40], [-0.08, 1.27, -0.38], SUIT_D, [0, -0.55, 0]],// left forearm to the handguard
  [[0.07, 0.10, 0.62], [0.08, 1.3, -0.48], GUN],                  // rifle
  [[0.05, 0.12, 0.06], [0.08, 1.2, -0.42], GUN],                  // magazine
  [[0.20, 0.06, 0.04], [0, BODY.headY + 0.01, -0.115], VISOR],   // visor, shows where it's looking
];

function buildBotGeometry(): BufferGeometry {
  const geos: BufferGeometry[] = [];
  const m = new Matrix4(), q = new Quaternion(), e = new Euler(), p = new Vector3(), one = new Vector3(1, 1, 1);
  const c = new Color();
  const add = (g: BufferGeometry, color: number) => {
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute('uv');
    c.setHex(color);
    const n = g.getAttribute('position').count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    geos.push(g);
  };
  for (const [size, pos, color, rot] of PARTS) {
    const g = new BoxGeometry(size[0], size[1], size[2]);
    e.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0);
    q.setFromEuler(e); p.set(pos[0], pos[1], pos[2]);
    g.applyMatrix4(m.compose(p, q, one));
    add(g, color);
  }
  const head = new IcosahedronGeometry(BODY.headRadius, 1);
  head.translate(0, BODY.headY, 0);
  add(head, SUIT_D);
  const merged = mergeGeometries(geos, false)!;
  for (const g of geos) g.dispose();
  return merged;
}

const WHITE = new Color(1, 1, 1);
const FLASH = new Color(2.2, 0.7, 0.6);
const HEADFLASH = new Color(2.4, 2.0, 0.8);

export class BotView {
  readonly mesh: InstancedMesh;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler(0, 0, 0, 'YXZ');
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly flashUntil = new Float64Array(8);
  private readonly flashHead = new Uint8Array(8);
  /** interpolated feet positions of visible bots (x, y, z), for aim slowdown */
  readonly xyz = new Float32Array(8 * 3);
  visibleCount = 0;

  constructor(max = 5) {
    this.mesh = new InstancedMesh(buildBotGeometry(), new MeshLambertMaterial({ vertexColors: true }), max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = 'bots';
  }

  flash(botSlot: number, now: number, head: boolean): void {
    if (botSlot < 0 || botSlot >= this.flashUntil.length) return;
    this.flashUntil[botSlot] = now + 90;
    this.flashHead[botSlot] = head ? 1 : 0;
  }

  /** Draws actors 1..n, interpolated by alpha. tick: the sim tick (for death timing). */
  update(actors: readonly Actor[], alpha: number, tick: number, now: number): void {
    let n = 0, vis = 0;
    for (let i = 1; i < actors.length && n < this.mesh.instanceMatrix.count; i++) {
      const a = actors[i], st = a.s;
      const x = st.prevPos.x + (st.pos.x - st.prevPos.x) * alpha;
      const y = st.prevPos.y + (st.pos.y - st.prevPos.y) * alpha;
      const z = st.prevPos.z + (st.pos.z - st.prevPos.z) * alpha;
      let dy = st.yaw - st.prevYaw;
      if (dy > Math.PI) dy -= 2 * Math.PI; else if (dy < -Math.PI) dy += 2 * Math.PI;
      const yaw = st.prevYaw + dy * alpha;
      let fall = 0, scale = 1, sink = 0;
      if (!a.alive) {
        const t = (tick - a.diedAt + alpha) / 60;
        fall = Math.min(1, t / 0.35);
        fall = fall * fall * (3 - 2 * fall);
        sink = t > 1.6 ? Math.min(1.2, (t - 1.6) * 0.8) : 0;
        if (t > 3.2) scale = 0;
      } else {
        this.xyz[vis * 3] = x; this.xyz[vis * 3 + 1] = y; this.xyz[vis * 3 + 2] = z;
        vis++;
      }
      this.e.set(fall * 1.45, yaw, 0);
      this.q.setFromEuler(this.e);
      this.p.set(x, y - sink, z);
      this.s.set(scale, scale, scale);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      const fl = now < this.flashUntil[n];
      this.mesh.setColorAt(n, fl ? (this.flashHead[n] ? HEADFLASH : FLASH) : WHITE);
      n++;
    }
    this.mesh.count = n;
    this.visibleCount = vis;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
