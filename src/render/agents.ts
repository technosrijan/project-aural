import {
  AnimationAction, AnimationClip, AnimationMixer, Bone, BoxGeometry, BufferAttribute, BufferGeometry, Color, Float32BufferAttribute,
  Group, LoopOnce, Matrix4, Mesh, MeshLambertMaterial, Object3D, Quaternion, SkinnedMesh, Vector3, type KeyframeTrack,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Actor } from '../sim/sim';
import { BODY } from '../sim/body';
import { AGENTS, regionOf, type AgentDef, type GearPart, type Rig } from './agentDefs';
import { characterMaterial } from './charMat';
import CLIP_SPEED from './agentClips.json';
import { CATALOG } from '../arsenal/catalog';

/**
 * Agents: the bots and your teammates as animated characters. Bodies, hair and
 * animation clips come from the Quaternius base character and animation packs
 * (CC0, see CREDITS.md), baked small by scripts/bakeAgents.ts; each agent's
 * colours and gear are made in agentDefs.ts and merged into one skinned mesh, so an
 * agent is one draw call, plus one for the gun in its hand.
 *
 * Animation runs in two layers: the legs (idle, walk, jog, sprint, jump) blended
 * by ground speed, and the upper body aiming up and down with the gun, reloading
 * and flinching. The legs turn toward the way the agent moves and the spine turns
 * back toward where it aims, so strafing and backpedalling read right. Death and
 * kneeling (plant and defuse) take the whole body.
 */

const MAXA = 16;
const UP = new Vector3(0, 1, 0);
const LOWER = /^(root|pelvis|thigh_|calf_|foot_|ball_)/;

export interface AgentLib {
  defs: AgentDef[];
  /** per agent: a template (bones plus skinned mesh) to clone for each actor */
  templates: Object3D[];
  /** per agent: scale that puts the head where the hit sphere is */
  scales: number[];
  /** per body: clips with the pelvis height fitted to that body */
  clips: Record<'male' | 'female', Map<string, AnimationClip>>;
  /** per body: the gun's place relative to the right hand */
  gunAt: Record<'male' | 'female', Matrix4>;
  guns: BufferGeometry[];
}

// ---------------------------------------------------------------- loading

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export async function loadAgents(): Promise<AgentLib> {
  const base = import.meta.env.BASE_URL + 'agents/';
  const [male, female, hair, anims] = await Promise.all(['male', 'female', 'hair', 'anims'].map((n) => loader.loadAsync(base + n + '.glb')));
  // every gun's small third-person version (scripts/bakeGuns.ts); the old chunky shapes if it can't load
  const tp = await loader.loadAsync(import.meta.env.BASE_URL + 'guns/third-person.glb').catch(() => null);
  const bodies = { male: male.scene, female: female.scene };

  const hairGeo = new Map<string, BufferGeometry>();
  // the files are quantized: each hair mesh's node carries its scale and offset, so bake that in
  hair.scene.updateMatrixWorld(true);
  hair.scene.traverse((o) => { if ((o as Mesh).isMesh) hairGeo.set(o.name, (o as Mesh).geometry.clone().applyMatrix4(o.matrixWorld)); });

  // clips per body: the library's pelvis height scaled to each body's legs
  const ualPelvis = 0.9167;
  const clips = { male: new Map<string, AnimationClip>(), female: new Map<string, AnimationClip>() };
  for (const k of ['male', 'female'] as const) {
    let pel = ualPelvis;
    bodies[k].traverse((o) => { if (o.name === 'pelvis') pel = (o as Bone).position.z; });
    const ratio = pel / ualPelvis;
    for (const c of anims.animations) {
      const cc = c.clone();
      for (const t of cc.tracks) if (t.name === 'pelvis.position') for (let i = 0; i < t.values.length; i++) t.values[i] *= ratio;
      clips[k].set(c.name, cc);
    }
  }

  const templates: Object3D[] = [], scales: number[] = [];
  for (const def of AGENTS) {
    const src = cloneSkinned(bodies[def.body]);
    let sm: SkinnedMesh | null = null;
    src.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) sm = o as SkinnedMesh; });
    if (!sm) throw new Error('no skinned mesh in ' + def.body);
    const mesh = sm as SkinnedMesh;
    mesh.geometry.computeBoundingBox();
    // the top of the bare head goes to the top of the hit sphere
    scales.push((BODY.headY + BODY.headRadius) / Math.max(1.5, mesh.geometry.boundingBox!.max.y));
    mesh.geometry = dress(def, mesh, hairGeo);
    mesh.frustumCulled = false;
    templates.push(src);
  }

  const gunAt = { male: handToGun(bodies.male, clips.male), female: handToGun(bodies.female, clips.female) };
  const chunky = [0, 1, 2, 3, 4].map(thirdPersonGun);
  const byKey = new Map<string, BufferGeometry>();
  if (tp) {
    tp.scene.updateMatrixWorld(true);
    tp.scene.traverse((o) => { if ((o as Mesh).isMesh) byKey.set(o.name, floatGeometry((o as Mesh).geometry, o.matrixWorld)); });
  }
  const KIND: Record<string, number> = { rifle: 0, heavy: 0, sidearm: 1, smg: 2, shotgun: 3, sniper: 4 };
  const guns = CATALOG.map((g) => byKey.get(g.key) ?? chunky[KIND[g.cls] ?? 0]);
  return { defs: AGENTS, templates, scales, clips, gunAt, guns };
}

/** A loaded (quantized) gun mesh as plain floats with its node's place baked in, glow renamed for the character shader. */
function floatGeometry(src: BufferGeometry, m: Matrix4): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, a] of Object.entries(src.attributes)) {
    const n = a.count, k = a.itemSize, out = new Float32Array(n * k);
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) out[i * k + j] = a.getComponent(i, j);
    g.setAttribute(name === '_glow' ? 'aGlow' : name, new Float32BufferAttribute(out, k));
  }
  if (src.index) g.setIndex(src.index.clone());
  g.applyMatrix4(m);
  return g;
}

/** Paints the body by region, adds hair and gear, all skinned to the body's skeleton. */
function dress(def: AgentDef, mesh: SkinnedMesh, hairGeo: Map<string, BufferGeometry>): BufferGeometry {
  const skel = mesh.skeleton;
  const idx = new Map<string, number>();
  skel.bones.forEach((b, i) => idx.set(b.name, i));
  const bind = new Map<string, Vector3>();
  skel.bones.forEach((b, i) => bind.set(b.name, new Vector3().setFromMatrixPosition(new Matrix4().copy(skel.boneInverses[i]).invert())));
  const at = (n: string): Vector3 => bind.get(n)?.clone() ?? new Vector3();
  const left = Math.sign(at('upperarm_l').x) || 1;
  const rig: Rig = { at, left };
  const head = at('Head');

  const pal = def.pal as unknown as Record<string, number>;
  const col = new Color();
  const parts: BufferGeometry[] = [];

  // body: colours by region
  {
    const g = mesh.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
    const pos = g.getAttribute('position'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
    const n = pos.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
      const r = regionOf(skel.bones[best].name, pos.getX(i), pos.getY(i), pos.getZ(i), head, left);
      col.setHex(r === 'eye' ? 0x1a1614 : pal[r]);
      // a soft painted gradient: a touch darker toward the feet
      const sh = 0.86 + 0.14 * Math.min(1, pos.getY(i) / 1.6);
      c[i * 3] = col.r * sh; c[i * 3 + 1] = col.g * sh; c[i * 3 + 2] = col.b * sh;
    }
    g.setAttribute('color', new Float32BufferAttribute(c, 3));
    g.setAttribute('aGlow', new Float32BufferAttribute(new Float32Array(n), 1));
    parts.push(normalize(g));
  }
  const rigid = (geo: BufferGeometry, bone: string, color: number, glow = 0) => {
    const g = geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
    const n = g.getAttribute('position').count, bi = idx.get(bone) ?? 0;
    col.setHex(color);
    const c = new Float32Array(n * 3), gl = new Float32Array(n).fill(glow), s = new Float32Array(n * 4), w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; s[i * 4] = bi; w[i * 4] = 1; }
    g.setAttribute('color', new Float32BufferAttribute(c, 3));
    g.setAttribute('aGlow', new Float32BufferAttribute(gl, 1));
    g.setAttribute('skinIndex', new Float32BufferAttribute(s, 4));
    g.setAttribute('skinWeight', new Float32BufferAttribute(w, 4));
    parts.push(normalize(g));
  };
  for (const h of def.hair) {
    const hg = hairGeo.get(h);
    if (hg) rigid(hg.clone(), 'Head', h.startsWith('Eyebrows') ? def.pal.brow : def.pal.hair);
  }
  def.gear(rig, (p: GearPart) => rigid(p.geo, p.bone, p.color, p.glow ?? 0));
  const out = mergeGeometries(parts, false);
  if (!out) throw new Error('could not merge ' + def.name);
  return out;
}

/** Same attribute set and types everywhere, indexed, so the parts merge. */
function normalize(g: BufferGeometry): BufferGeometry {
  for (const k of ['skinIndex', 'skinWeight', 'position', 'normal', 'color', 'aGlow']) {
    const a = g.getAttribute(k) as BufferAttribute;
    if (!(a.array instanceof Float32Array) || a.normalized || (a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) {
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j);
      g.setAttribute(k, new Float32BufferAttribute(f, a.itemSize));
    }
  }
  if (!g.index) {
    const n = g.getAttribute('position').count, ix = new Uint32Array(n);
    for (let i = 0; i < n; i++) ix[i] = i;
    g.setIndex(new BufferAttribute(ix, 1));
  } else if (!(g.index.array instanceof Uint32Array)) {
    g.setIndex(new BufferAttribute(Uint32Array.from(g.index.array as ArrayLike<number>), 1));
  }
  return g;
}

/**
 * Where the gun goes in the right hand: posed with the aim clip, the gun points
 * straight ahead of the body (+z) from the hand. Returned in the hand bone's space.
 */
function handToGun(body: Object3D, clips: Map<string, AnimationClip>): Matrix4 {
  const o = cloneSkinned(body);
  const mixer = new AnimationMixer(o);
  const aim = clips.get('Pistol_Aim_Neutral');
  if (aim) { mixer.clipAction(aim).play(); mixer.update(0); }
  o.updateMatrixWorld(true);
  let hand: Object3D | null = null;
  o.traverse((x) => { if (x.name === 'hand_r') hand = x; });
  if (!hand) return new Matrix4();
  const hw = (hand as Object3D).matrixWorld;
  const p = new Vector3().setFromMatrixPosition(hw);
  // grip slightly into the palm and forward of the wrist
  const want = new Matrix4().makeTranslation(p.x, p.y - 0.01, p.z + 0.02);
  return new Matrix4().copy(hw).invert().multiply(want);
}

/** A small, chunky gun for third person, pointing +z, grip at the origin. 0 rifle .. 4 sniper. */
export function thirdPersonGun(kind: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number, color: number, glow = 0) => {
    const g = new BoxGeometry(sx, sy, sz);
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3), col = new Color(color);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    g.setAttribute('color', new Float32BufferAttribute(c, 3));
    g.setAttribute('aGlow', new Float32BufferAttribute(new Float32Array(n).fill(glow), 1));
    parts.push(g);
  };
  const body = 0x2b3038, dark = 0x17191c, tan = 0xa98f69;
  const L = [0.55, 0.2, 0.42, 0.62, 0.78][kind] ?? 0.5;
  if (kind === 1) {
    add(0.03, 0.05, 0.2, 0, 0.06, 0.05, body);
    add(0.028, 0.1, 0.04, 0, 0.0, -0.01, dark);
    add(0.032, 0.012, 0.12, 0, 0.088, 0.06, 0xff8a3d, 1);
  } else {
    add(0.045, 0.07, L * 0.55, 0, 0.06, L * 0.12, kind === 2 ? 0x5a654d : body);
    add(0.04, 0.06, L * 0.4, 0, 0.055, L * 0.5, kind === 0 ? tan : dark);
    add(0.018, 0.018, L * 0.3, 0, 0.065, L * 0.82, dark);
    add(0.04, 0.06, 0.2, 0, 0.045, -0.15, kind === 3 ? 0x6f4128 : tan);
    add(0.03, 0.11, 0.04, 0, -0.01, -0.005, dark);
    if (kind !== 3) add(0.03, 0.11, 0.05, 0, 0.0, 0.1, dark);
    if (kind === 4) add(0.035, 0.035, 0.24, 0, 0.13, 0.12, dark);
    add(0.006, 0.006, L * 0.4, 0.024, 0.07, L * 0.25, kind === 4 ? 0x39f0dc : 0x39f0dc, 1);
  }
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return g;
}

// ---------------------------------------------------------------- one agent on screen

const enum A {
  Idle, Walk, Jog, Sprint, Jump,
  AimN, AimU, AimD, Reload, Hit,
  Death, Kneel, CrouchIdle, CrouchFwd,
  N,
}
const CLIP_OF: [A, string, 'lower' | 'upper' | 'full', boolean][] = [
  [A.Idle, 'Idle_Loop', 'lower', true], [A.Walk, 'Walk_Loop', 'lower', true], [A.Jog, 'Jog_Fwd_Loop', 'lower', true],
  [A.Sprint, 'Sprint_Loop', 'lower', true], [A.Jump, 'Jump_Loop', 'lower', true],
  [A.AimN, 'Pistol_Aim_Neutral', 'upper', true], [A.AimU, 'Pistol_Aim_Up', 'upper', true], [A.AimD, 'Pistol_Aim_Down', 'upper', true],
  [A.Reload, 'Pistol_Reload', 'upper', false], [A.Hit, 'Hit_Chest', 'upper', false],
  [A.Death, 'Death01', 'full', false], [A.Kneel, 'Fixing_Kneeling', 'full', true],
  [A.CrouchIdle, 'Crouch_Idle_Loop', 'lower', true], [A.CrouchFwd, 'Crouch_Fwd_Loop', 'lower', true],
];

function part(c: AnimationClip, which: 'lower' | 'upper' | 'full'): AnimationClip {
  if (which === 'full') return c;
  const keep = (t: KeyframeTrack) => LOWER.test(t.name) === (which === 'lower');
  return new AnimationClip(c.name + '_' + which, c.duration, c.tracks.filter(keep));
}
const clipCache = new WeakMap<AnimationClip, Map<string, AnimationClip>>();
function cachedPart(c: AnimationClip, which: 'lower' | 'upper' | 'full'): AnimationClip {
  let m = clipCache.get(c);
  if (!m) clipCache.set(c, m = new Map());
  let p = m.get(which);
  if (!p) m.set(which, p = part(c, which));
  return p;
}

export class Agent {
  readonly root = new Group();
  readonly model: Object3D;
  readonly mixer: AnimationMixer;
  readonly mat: MeshLambertMaterial;
  readonly gun: Mesh;
  private readonly gunMat: MeshLambertMaterial;
  private readonly act: AnimationAction[] = [];
  private readonly w = new Float32Array(A.N);
  private readonly spine: Bone[] = [];
  private mixed: Quaternion[] = [];
  private gunKind = -1;
  private lastReload = 0;
  private dead = false;
  private kick = 0;

  constructor(readonly lib: AgentLib, readonly agent: number, rim: number, rimColor: number) {
    // a negative rim colour: each agent's own accent colour (the lobby), lifted toward white
    if (rimColor < 0) { const g = AGENTS[agent].pal.glow; rimColor = (((((g >> 16) & 255) + 255 * 2) / 3) << 16) | (((((g >> 8) & 255) + 255 * 2) / 3) << 8) | ((((g & 255) + 255 * 2) / 3) | 0); }
    const def = lib.defs[agent];
    this.model = cloneSkinned(lib.templates[agent]);
    this.mat = characterMaterial({ rim, rimColor, glow: 1.7 });
    this.mat.vertexColors = true;
    this.model.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh) { (o as SkinnedMesh).material = this.mat; o.frustumCulled = false; }
      if (o.name === 'spine_01' || o.name === 'spine_02' || o.name === 'spine_03') this.spine.push(o as Bone);
    });
    this.spine.sort((a, b) => a.name.localeCompare(b.name));
    this.mixed = this.spine.map((b) => b.quaternion.clone());
    const s = lib.scales[agent];
    this.model.scale.setScalar(s);
    this.model.rotation.y = Math.PI; // the bodies face +z; ours face -z
    this.root.add(this.model);
    this.mixer = new AnimationMixer(this.model);
    const clips = lib.clips[def.body];
    for (const [id, name, which, loop] of CLIP_OF) {
      const c = clips.get(name);
      const a = this.mixer.clipAction(c ? cachedPart(c, which) : new AnimationClip(name, 1, []));
      if (!loop) { a.setLoop(LoopOnce, 1); a.clampWhenFinished = true; }
      a.enabled = true; a.setEffectiveWeight(0); a.play();
      if (!loop) a.paused = true;
      this.act[id] = a;
    }
    this.w[A.Idle] = 1; this.w[A.AimN] = 1;
    // the gun: flat-shaded (its low-poly faces read as machined), same light and rim as the body
    this.gunMat = characterMaterial({ rim, rimColor, glow: 1.7 });
    this.gunMat.vertexColors = true;
    this.gunMat.flatShading = true;
    this.gun = new Mesh(lib.guns[0], this.gunMat);
    this.gun.frustumCulled = false;
    this.gun.matrixAutoUpdate = false;
    this.gun.matrix.copy(lib.gunAt[def.body]);
    let hand: Object3D | null = null;
    this.model.traverse((o) => { if (o.name === 'hand_r') hand = o; });
    (hand ?? this.model).add(this.gun);
  }

  setGun(kind: number): void {
    if (kind === this.gunKind) return;
    this.gunKind = kind;
    this.gun.geometry = this.lib.guns[Math.max(0, Math.min(this.lib.guns.length - 1, kind))];
  }

  /** speed m/s along the ground; legYaw: legs relative to aim; pitch: aim pitch (rad) */
  update(dt: number, a: Actor, speed: number, dir: number, legYaw: number, deathT: number, hit: boolean): void {
    const T = new Float32Array(A.N);
    const alive = a.alive;
    if (!alive) {
      if (!this.dead) { const d = this.act[A.Death]; d.reset(); d.paused = false; d.play(); this.dead = true; }
      T[A.Death] = 1;
    } else {
      if (this.dead) { this.dead = false; this.act[A.Death].paused = true; }
      if (a.acting) { T[A.Kneel] = 1; } else {
        // legs: blend idle, walk, jog and sprint by speed, each played at the pace that matches the ground
        if (!a.s.grounded) T[A.Jump] = 1;
        else {
          const s = speed;
          const k = (x: number, a0: number, a1: number) => Math.max(0, Math.min(1, (x - a0) / (a1 - a0)));
          const wWalk = k(s, 0.3, 1.4) * (1 - k(s, 2.6, 4.4));
          const wJog = k(s, 2.6, 4.4) * (1 - k(s, 6.2, 7.4));
          const wSpr = k(s, 6.2, 7.4);
          // crouched: the crouch idle and crouch walk take the legs, by how far down they are
          const c = a.s.crouch, up = 1 - c, mv = k(s, 0.2, 1.0);
          T[A.Idle] = Math.max(0, 1 - wWalk - wJog - wSpr) * up;
          T[A.Walk] = wWalk * up; T[A.Jog] = wJog * up; T[A.Sprint] = wSpr * up;
          T[A.CrouchIdle] = c * (1 - mv); T[A.CrouchFwd] = c * mv;
          this.act[A.CrouchFwd].timeScale = dir * Math.max(0.6, Math.min(2, s / Math.max(0.1, (CLIP_SPEED as Record<string, number>)['Crouch_Fwd_Loop'] ?? 0.75)));
          const pace = (clip: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, s / Math.max(0.1, (CLIP_SPEED as Record<string, number>)[clip] ?? 1)));
          this.act[A.Walk].timeScale = dir * pace('Walk_Loop', 0.6, 2.2);
          this.act[A.Jog].timeScale = dir * pace('Jog_Fwd_Loop', 0.6, 1.4);
          this.act[A.Sprint].timeScale = dir * pace('Sprint_Loop', 0.7, 1.3);
        }
        // upper body: aim up or down with the view
        const p = a.s.pitch;
        // the clips aim about 85 degrees up and 90 down at full weight
        const up = Math.max(0, Math.min(1, p / 1.45)), dn = Math.max(0, Math.min(1, -p / 1.55));
        T[A.AimU] = up; T[A.AimD] = dn; T[A.AimN] = 1 - up - dn;
        // reload and flinch play over the aim
        const rl = a.w.reloadT > 0;
        if (rl && this.lastReload <= 0) {
          const r = this.act[A.Reload];
          r.reset(); r.paused = false; r.timeScale = r.getClip().duration / Math.max(0.3, a.w.reloadTotal); r.play();
        }
        this.lastReload = a.w.reloadT;
        if (rl) T[A.Reload] = 1;
        if (hit) { const h = this.act[A.Hit]; h.reset(); h.paused = false; h.play(); }
        const h = this.act[A.Hit];
        if (h.isRunning() && h.time < 0.35) T[A.Hit] = 0.6;
      }
    }
    // ease every weight toward its target: no pops between states
    const ease = Math.min(1, dt * 10);
    const upper = [A.AimN, A.AimU, A.AimD];
    for (let i = 0; i < A.N; i++) this.w[i] += (T[i] - this.w[i]) * (i === A.Death ? 1 : ease);
    // over-layers (reload, flinch) take their share from the aim
    const over = Math.min(1, this.w[A.Reload] + this.w[A.Hit]);
    for (let i = 0; i < A.N; i++) {
      let wt = this.w[i];
      if (upper.includes(i)) wt *= 1 - over;
      if (this.w[A.Death] > 0.01 && i !== A.Death) wt *= 1 - this.w[A.Death];
      if (this.w[A.Kneel] > 0.01 && i !== A.Kneel && i !== A.Death) wt *= 1 - this.w[A.Kneel];
      this.act[i].setEffectiveWeight(wt);
    }
    // put back what the mixer wrote last frame before our twist: the mixer only writes a
    // bone when its pose changes, so a held pose would otherwise keep our twist and stack it
    for (let i = 0; i < this.spine.length; i++) this.spine[i].quaternion.copy(this.mixed[i]);
    this.mixer.update(dt);
    for (let i = 0; i < this.spine.length; i++) this.mixed[i].copy(this.spine[i].quaternion);
    void deathT;
    // the spine turns back toward the aim while the legs follow the move, and kicks on a shot
    if (alive && !a.acting) this.twist(-legYaw, this.kick, a.s.lean, a.s.yaw);
    this.kick *= Math.exp(-dt * 14);
  }

  shot(): void { this.kick = Math.min(0.25, this.kick + 0.12); }

  private readonly q = new Quaternion();
  private readonly pq = new Quaternion();
  private readonly ax = new Vector3();
  private twist(yaw: number, kick: number, lean = 0, aimYaw = 0): void {
    if (this.spine.length < 3) return;
    this.model.updateMatrixWorld(true);
    // yaw shared over the three spine bones, about the world up axis
    for (let i = 0; i < 3; i++) {
      const b = this.spine[i];
      b.parent!.getWorldQuaternion(this.pq).invert();
      this.ax.copy(UP).applyQuaternion(this.pq).normalize();
      this.q.setFromAxisAngle(this.ax, yaw / 3);
      b.quaternion.premultiply(this.q);
      b.updateMatrixWorld(true);
    }
    if (Math.abs(lean) > 0.01) {
      // a peek: the upper body tilts toward the lean about the aim's forward axis, shared over the spine
      for (let i = 0; i < 3; i++) {
        const b = this.spine[i];
        b.parent!.getWorldQuaternion(this.pq).invert();
        this.ax.set(-Math.sin(aimYaw), 0, -Math.cos(aimYaw)).applyQuaternion(this.pq).normalize();
        this.q.setFromAxisAngle(this.ax, lean * 0.15);
        b.quaternion.premultiply(this.q);
        b.updateMatrixWorld(true);
      }
    }
    if (kick > 0.002) {
      // recoil: the chest rocks back about the body's side axis
      const b = this.spine[2];
      b.parent!.getWorldQuaternion(this.pq);
      this.ax.set(1, 0, 0).applyQuaternion(this.root.quaternion);
      this.ax.applyQuaternion(this.pq.invert()).normalize();
      this.q.setFromAxisAngle(this.ax, kick);
      b.quaternion.premultiply(this.q);
    }
  }
}

// ---------------------------------------------------------------- the view

export type SunTest = (x: number, y: number, z: number) => boolean;

const WHITE = new Color(1, 1, 1);
const FLASH = new Color(2.2, 0.7, 0.6);
const HEADFLASH = new Color(2.4, 2.0, 0.8);

/**
 * Same job and interface as BotView: draws the actors that `pick` chooses, with
 * hit flashes and sun or shade, and reports positions for aim help and shadows.
 */
export class AgentView {
  readonly mesh = new Group();
  private lib: AgentLib | null = null;
  private readonly agents: (Agent | null)[] = new Array(MAXA).fill(null);
  private readonly flashUntil = new Float64Array(MAXA);
  private readonly flashHead = new Uint8Array(MAXA);
  private readonly hitPending = new Uint8Array(MAXA);
  private readonly legYaw = new Float32Array(MAXA);
  private readonly shade = new Float32Array(MAXA).fill(1);
  private readonly lastShot = new Float64Array(MAXA).fill(-1);
  private lastNow = 0;
  /** which agent each actor plays: changes when a new match starts */
  seed = 0;
  readonly xyz = new Float32Array(MAXA * 3);
  readonly feet = new Float32Array(MAXA * 4);
  feetCount = 0;
  visibleCount = 0;

  constructor(private readonly sunTest: SunTest | null, private readonly rim: number, private readonly rimColor: number) {
    this.mesh.name = 'agents';
  }

  setLibrary(lib: AgentLib): void { this.lib = lib; }
  get ready(): boolean { return this.lib !== null; }

  /** the agent actor i plays */
  agentOf(i: number): number { return this.pin ? this.pin(i) : (i * 3 + this.seed) % AGENTS.length; }
  /** fixes who plays whom (the menu squad: your agent in front) */
  pin: ((i: number) => number) | null = null;

  flash(actor: number, now: number, head: boolean): void {
    if (actor < 0 || actor >= MAXA) return;
    this.flashUntil[actor] = now + 90;
    this.flashHead[actor] = head ? 1 : 0;
    this.hitPending[actor] = 1;
  }

  /** Every agent once, visible, for shader warm-up. */
  warm(fn: () => void): void {
    if (!this.lib) return;
    const tmp = AGENTS.map((_, i) => new Agent(this.lib!, i, this.rim, this.rimColor));
    for (const t of tmp) this.mesh.add(t.root);
    fn();
    for (const t of tmp) this.mesh.remove(t.root);
  }

  update(actors: readonly Actor[], alpha: number, tick: number, now: number, pick: (a: Actor) => boolean = () => true): void {
    const dt = this.lastNow ? Math.min(0.1, (now - this.lastNow) / 1000) : 0;
    this.lastNow = now;
    let vis = 0, f = 0;
    for (let i = 1; i < MAXA; i++) {
      const a = actors[i];
      let ag = this.agents[i];
      if (!a || !pick(a) || !this.lib) { if (ag) ag.root.visible = false; continue; }
      const want = this.agentOf(i);
      if (!ag || ag.agent !== want) {
        if (ag) this.mesh.remove(ag.root);
        ag = this.agents[i] = new Agent(this.lib, want, this.rim, this.rimColor);
        this.mesh.add(ag.root);
      }
      const st = a.s;
      const x = st.prevPos.x + (st.pos.x - st.prevPos.x) * alpha;
      const y = st.prevPos.y + (st.pos.y - st.prevPos.y) * alpha;
      const z = st.prevPos.z + (st.pos.z - st.prevPos.z) * alpha;
      let dy = st.yaw - st.prevYaw;
      if (dy > Math.PI) dy -= 2 * Math.PI; else if (dy < -Math.PI) dy += 2 * Math.PI;
      const yaw = st.prevYaw + dy * alpha;
      let sink = 0, show = true;
      const deathT = a.alive ? 0 : (tick - a.diedAt + alpha) / 60;
      if (!a.alive) {
        sink = deathT > 2.2 ? Math.min(1.2, (deathT - 2.2) * 0.8) : 0;
        if (deathT > 3.4) show = false;
      } else {
        this.xyz[vis * 3] = x; this.xyz[vis * 3 + 1] = y; this.xyz[vis * 3 + 2] = z;
        vis++;
      }
      ag.root.visible = show;
      if (!show) continue;
      // legs toward the way the agent moves (backpedalling past 110 degrees)
      const vx = st.vel.x, vz = st.vel.z;
      const speed = a.alive && st.grounded ? Math.hypot(vx, vz) : 0;
      let rel = 0, dir = 1;
      if (speed > 0.4 && !a.acting) {
        rel = Math.atan2(-vx, -vz) - yaw;
        rel = Math.atan2(Math.sin(rel), Math.cos(rel));
        if (rel > 1.92) { rel -= Math.PI; dir = -1; } else if (rel < -1.92) { rel += Math.PI; dir = -1; }
        rel = Math.max(-1.3, Math.min(1.3, rel));
      }
      this.legYaw[i] += (rel - this.legYaw[i]) * Math.min(1, dt * 9);
      ag.root.position.set(x, y - sink, z);
      ag.root.rotation.set(0, yaw + (a.alive ? this.legYaw[i] : 0), 0);
      ag.setGun(a.w.current);
      if (a.lastShotTick !== this.lastShot[i]) { if (this.lastShot[i] >= 0 && a.lastShotTick > 0) ag.shot(); this.lastShot[i] = a.lastShotTick; }
      ag.update(dt, a, speed, dir, this.legYaw[i], deathT, this.hitPending[i] === 1);
      this.hitPending[i] = 0;
      if (this.sunTest) {
        const lit = this.sunTest(x, y + 1.2, z) ? 1 : 0.58;
        this.shade[i] += (lit - this.shade[i]) * Math.min(1, dt * 8);
      }
      const fl = now < this.flashUntil[i];
      ag.mat.color.copy(fl ? (this.flashHead[i] ? HEADFLASH : FLASH) : WHITE);
      if (!fl) ag.mat.color.multiplyScalar(this.shade[i]);
      if (sink < 0.3) {
        this.feet[f * 4] = x; this.feet[f * 4 + 1] = y; this.feet[f * 4 + 2] = z; this.feet[f * 4 + 3] = a.alive ? 0.45 : 0.75;
        f++;
      }
    }
    this.feetCount = f;
    this.visibleCount = vis;
  }

  /** triangles drawn this frame (for the budget check) */
  get triangles(): number {
    let t = 0;
    for (const ag of this.agents) if (ag && ag.root.visible) ag.model.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.geometry.index) t += m.geometry.index.count / 3; });
    return t;
  }
}
