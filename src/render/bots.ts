import {
  CanvasTexture, CircleGeometry, Color, DynamicDrawUsage, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4,
  MeshBasicMaterial, Quaternion, SRGBColorSpace, Vector3,
} from 'three';
import type { Actor } from '../sim/sim';
import { characterMaterial } from './charMat';
import { buildSoldier, ENEMY, type SoldierPalette } from './soldier';

/**
 * Bots: the soldier model in render/soldier.ts, all in one instanced draw call,
 * with the walk cycle run in the vertex shader from a per-instance gait phase.
 * Each bot is dimmed when the sun can't reach its chest (one ray per bot per
 * frame), so it sits in the baked shadows instead of glowing in them.
 */

const WHITE = new Color(1, 1, 1);
const FLASH = new Color(2.2, 0.7, 0.6);
const HEADFLASH = new Color(2.4, 2.0, 0.8);
const tmp = new Color();

/** most actors a match has (you plus nine) */
const MAXA = 16;

export type SunTest = (x: number, y: number, z: number) => boolean;

export class BotView {
  readonly mesh: InstancedMesh;
  private readonly anim: InstancedBufferAttribute;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler(0, 0, 0, 'YXZ');
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly flashUntil = new Float64Array(MAXA);
  private readonly flashHead = new Uint8Array(MAXA);
  private readonly phase = new Float32Array(MAXA);
  private readonly stride = new Float32Array(MAXA);
  private readonly legYaw = new Float32Array(MAXA);
  private readonly lean = new Float32Array(MAXA);
  private readonly shade = new Float32Array(MAXA).fill(1);
  private lastNow = 0;
  /** interpolated feet positions of visible bots (x, y, z), for aim slowdown */
  readonly xyz = new Float32Array(MAXA * 3);
  /** feet position and shadow radius of every drawn bot, for the blob shadows */
  readonly feet = new Float32Array(MAXA * 4);
  feetCount = 0;
  visibleCount = 0;

  constructor(max = 5, private readonly sunTest: SunTest | null = null, palette: SoldierPalette = ENEMY, rimColor = 0xffd9c4) {
    const g = buildSoldier(palette);
    this.anim = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.anim.setUsage(DynamicDrawUsage);
    g.setAttribute('aAnim', this.anim);
    this.mesh = new InstancedMesh(g, characterMaterial({ animated: true, rim: 0.45, rimColor }), max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = 'bots';
  }

  /** Hit flash on an actor (by actor index). */
  flash(actor: number, now: number, head: boolean): void {
    if (actor < 0 || actor >= MAXA) return;
    this.flashUntil[actor] = now + 90;
    this.flashHead[actor] = head ? 1 : 0;
  }

  /**
   * Draws the actors (from 1) that `want` picks, interpolated by alpha. tick: the
   * sim tick (for death timing). Gait and shade state are kept per actor.
   */
  update(actors: readonly Actor[], alpha: number, tick: number, now: number, pick: (a: Actor) => boolean = () => true): void {
    const dt = this.lastNow ? Math.min(0.1, (now - this.lastNow) / 1000) : 0;
    this.lastNow = now;
    let n = 0, vis = 0, f = 0;
    const an = this.anim.array as Float32Array;
    for (let i = 1; i < actors.length && i < MAXA && n < this.mesh.instanceMatrix.count; i++) {
      const a = actors[i], st = a.s;
      if (!pick(a)) continue;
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
      // gait: legs turn toward the way the bot is actually moving (up to 90 degrees off
      // its aim, walking backwards past that), the phase advances with ground speed,
      // and the stride eases in and out
      const vx = st.vel.x, vz = st.vel.z;
      const speed = a.alive && st.grounded ? Math.hypot(vx, vz) : 0;
      let rel = 0, dir = 1;
      if (speed > 0.4) {
        rel = Math.atan2(-vx, -vz) - yaw;
        rel = Math.atan2(Math.sin(rel), Math.cos(rel));
        if (rel > 1.92) { rel -= Math.PI; dir = -1; } else if (rel < -1.92) { rel += Math.PI; dir = -1; }
        if (rel > 1.57) rel = 1.57; else if (rel < -1.57) rel = -1.57;
      }
      const ek = Math.min(1, dt * 9);
      this.legYaw[i] += (rel - this.legYaw[i]) * ek;
      this.phase[i] = (this.phase[i] + dir * speed * dt * 3.6 + Math.PI * 2) % (Math.PI * 2);
      const want = Math.min(1, speed / 5);
      this.stride[i] += (want - this.stride[i]) * Math.min(1, dt * 10);
      // lean into forward running, slightly back when backpedalling
      const fwd = speed * Math.cos(rel) * dir;
      const wantLean = Math.max(-0.06, Math.min(0.12, fwd * 0.022));
      this.lean[i] += (wantLean - this.lean[i]) * Math.min(1, dt * 6);
      an[n * 4] = this.phase[i]; an[n * 4 + 1] = this.stride[i]; an[n * 4 + 2] = this.legYaw[i]; an[n * 4 + 3] = this.lean[i];
      // sun or shade, eased so a bot doesn't pop when crossing a shadow edge
      if (this.sunTest && scale > 0) {
        const lit = this.sunTest(x, y + 1.2, z) ? 1 : 0.58;
        this.shade[i] += (lit - this.shade[i]) * Math.min(1, dt * 8);
      }
      this.e.set(fall * 1.45, yaw, 0);
      this.q.setFromEuler(this.e);
      this.p.set(x, y - sink, z);
      this.s.set(scale, scale, scale);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      const fl = now < this.flashUntil[i];
      tmp.copy(fl ? (this.flashHead[i] ? HEADFLASH : FLASH) : WHITE);
      if (!fl) tmp.multiplyScalar(this.shade[i]);
      this.mesh.setColorAt(n, tmp);
      if (scale > 0 && sink < 0.3) {
        this.feet[f * 4] = x; this.feet[f * 4 + 1] = y; this.feet[f * 4 + 2] = z; this.feet[f * 4 + 3] = a.alive ? 0.45 : 0.75;
        f++;
      }
      n++;
    }
    this.mesh.count = n;
    this.feetCount = f;
    this.visibleCount = vis;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.anim.needsUpdate = true;
  }
}

/** Soft round shadows under characters: one instanced draw. */
export class BlobShadows {
  readonly mesh: InstancedMesh;
  readonly texture: CanvasTexture;
  private readonly m = new Matrix4();
  private n = 0;

  constructor(max: number) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(20,14,8,0.6)');
    grd.addColorStop(0.55, 'rgba(20,14,8,0.32)');
    grd.addColorStop(1, 'rgba(20,14,8,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    this.texture = new CanvasTexture(c);
    this.texture.colorSpace = SRGBColorSpace;
    const geo = new CircleGeometry(1, 16);
    geo.rotateX(-Math.PI / 2);
    const mat = new MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, toneMapped: false, fog: false });
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    this.mesh = new InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'shadows';
  }

  begin(): void { this.n = 0; }

  add(x: number, y: number, z: number, r: number): void {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    this.m.makeScale(r, 1, r).setPosition(x, y + 0.015, z);
    this.mesh.setMatrixAt(this.n++, this.m);
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
