import {
  AnimationAction, AnimationClip, AnimationMixer, Bone, BufferAttribute, BufferGeometry, Color, Float32BufferAttribute,
  Group, LoopOnce, Matrix4, Mesh, MeshLambertMaterial, Object3D, Quaternion, SkinnedMesh, Vector3, type KeyframeTrack, Vector4,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Actor } from '../sim/sim';
import { BODY } from '../sim/body';
import { Slot } from '../sim/weapons';
import { AGENTS, CLOTH, gearOf, regionOf, type AgentDef, type GearPart, type Rig } from './agentDefs';
import { airOf, characterMaterial, type Air } from './charMat';
import { loadSculpted } from './sculpted';
import { MOUTH } from './face';
import { airLight } from './light';
import CLIP_SPEED from './agentClips.json';
import { CATALOG } from '../arsenal/catalog';
import FACTS from '../arsenal/guns.gen.json';

/**
 * Agents: the bots and your teammates as animated characters. Bodies, hair and
 * animation clips come from the Quaternius base character and animation packs
 * (CC0, see CREDITS.md), baked small by scripts/bakeAgents.ts; each agent's
 * colours and gear are made in agentDefs.ts and merged into one skinned mesh, so an
 * agent is one draw call, plus one for the gun in its hand.
 *
 * Animation runs in two layers: the legs (idle, walk, jog, sprint, jump) blended
 * by ground speed, and the upper body, which is bent around the gun it holds
 * (Agent.hold): shouldered and aimed, carried in a sprint, tipped for a reload. The
 * legs turn toward the way the agent moves and the spine turns back toward where it
 * aims, so strafing and backpedalling read right. Death and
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
  /** per agent: the figure at full detail, for the lobby (null: the template is all there is) */
  full: (BufferGeometry | null)[];
  /** per agent: clips with the pelvis height fitted to its legs */
  clips: Map<string, AnimationClip>[];
  /** per agent: the ground speed each leg cycle matches (m/s) */
  pace: Record<string, number>[];
  /** per agent: where the face is, for painting it (null: the face is modelled) */
  faces: (Vector4 | null)[];
  /** per agent: how the head sits when it looks straight ahead over a gun */
  heads: Quaternion[];
  guns: BufferGeometry[];
  /** per gun: where the hands go */
  holds: Hold[];
}

// ---------------------------------------------------------------- loading

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export async function loadAgents(): Promise<AgentLib> {
  const base = import.meta.env.BASE_URL + 'agents/';
  // and every gun's small third-person version (scripts/guns/bake.py)
  const own = Promise.all(AGENTS.map((d) => (d.sculpted ? loadSculpted(`${base}${d.sculpted}.agent`) : null)));
  const [male, female, hair, anims, tp] = await Promise.all([...['male', 'female', 'hair', 'anims'].map((n) => base + n), import.meta.env.BASE_URL + 'guns/third-person'].map((n) => loader.loadAsync(n + '.glb')));
  const bodies = { male: male.scene, female: female.scene };

  const hairGeo = new Map<string, BufferGeometry>();
  // the files are quantized: each hair mesh's node carries its scale and offset, so bake that in
  hair.scene.updateMatrixWorld(true);
  hair.scene.traverse((o) => { if ((o as Mesh).isMesh) hairGeo.set(o.name, (o as Mesh).geometry.clone().applyMatrix4(o.matrixWorld)); });

  // clips per body: the library's pelvis height scaled to each body's legs
  const ualPelvis = 0.9167;
  const fitted = (pel: number): Map<string, AnimationClip> => {
    const out = new Map<string, AnimationClip>(), ratio = pel / ualPelvis;
    for (const c of anims.animations) {
      const cc = c.clone();
      for (const t of cc.tracks) if (t.name === 'pelvis.position') for (let i = 0; i < t.values.length; i++) t.values[i] *= ratio;
      out.set(c.name, cc);
    }
    return out;
  };
  const pelvisOf = (b: Object3D): number => { let pel = ualPelvis; b.traverse((o) => { if (o.name === 'pelvis') pel = (o as Bone).position.z; }); return pel; };
  const bodyClips = { male: fitted(pelvisOf(bodies.male)), female: fitted(pelvisOf(bodies.female)) };
  const bodyHeads = { male: levelHead(bodies.male, bodyClips.male), female: levelHead(bodies.female, bodyClips.female) };

  const templates: Object3D[] = [], scales: number[] = [], faces: (Vector4 | null)[] = [], full: (BufferGeometry | null)[] = [], clips: Map<string, AnimationClip>[] = [], heads: Quaternion[] = [], pace: Record<string, number>[] = [];
  const made = await own;
  for (const [i, def] of AGENTS.entries()) {
    const s = made[i];
    if (s) {
      const c = fitted(s.pelvis);
      for (const own of s.clips) c.set(own.name, own); // its own way of standing and running, over the pack's
      pace.push({ ...CLIP_SPEED, ...s.pace });
      scales.push((BODY.headY + BODY.headRadius) / s.top); templates.push(s.template); full.push(s.full); faces.push(null); clips.push(c); heads.push(levelHead(s.template, c));
      continue;
    }
    const src = cloneSkinned(bodies[def.body]);
    let sm: SkinnedMesh | null = null;
    src.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) sm = o as SkinnedMesh; });
    if (!sm) throw new Error('no skinned mesh in ' + def.body);
    const mesh = sm as SkinnedMesh;
    mesh.geometry.computeBoundingBox();
    // the top of the bare head goes to the top of the hit sphere
    scales.push((BODY.headY + BODY.headRadius) / Math.max(1.5, mesh.geometry.boundingBox!.max.y));
    mesh.geometry = dress(def, mesh, hairGeo);
    const hb = mesh.skeleton.bones.findIndex((b) => b.name === 'Head'), hp0 = new Vector3().setFromMatrixPosition(new Matrix4().copy(mesh.skeleton.boneInverses[hb]).invert());
    faces.push(new Vector4(hp0.x, hp0.y, hp0.z, MOUTH[def.body]));
    mesh.frustumCulled = false;
    templates.push(src); full.push(null); pace.push(CLIP_SPEED); clips.push(bodyClips[def.body]); heads.push(bodyHeads[def.body]);
  }

  const byKey = new Map<string, BufferGeometry>();
  tp.scene.updateMatrixWorld(true);
  for (const node of tp.scene.children) node.traverse((o) => { if ((o as Mesh).isMesh) byKey.set(node.name, floatGeometry((o as Mesh).geometry, o.matrixWorld)); });
  const guns = CATALOG.map((g) => { const m = byKey.get(g.key); if (!m) throw new Error('no third-person ' + g.key); return m; });
  return { defs: AGENTS, templates, full, scales, faces, clips, pace, guns, heads, holds: CATALOG.map((g) => holdOf(g.key)) };
}

/** A loaded (quantized) gun mesh as plain floats with its node's place baked in, glow split out for the character shader. */
function floatGeometry(src: BufferGeometry, m: Matrix4): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, a] of Object.entries(src.attributes)) {
    const n = a.count, k = a.itemSize, out = new Float32Array(n * k);
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) out[i * k + j] = a.getComponent(i, j);
    if (name === 'color' && k === 4) {
      // paint in rgb, how much it glows in alpha
      const rgb = new Float32Array(n * 3), glow = new Float32Array(n);
      for (let i = 0; i < n; i++) { rgb.set(out.subarray(i * 4, i * 4 + 3), i * 3); glow[i] = out[i * 4 + 3]; }
      g.setAttribute('color', new Float32BufferAttribute(rgb, 3)); g.setAttribute('aGlow', new Float32BufferAttribute(glow, 1));
    } else g.setAttribute(name, new Float32BufferAttribute(out, k));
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

  const pal = def.pal as unknown as Record<string, number>;
  const col = new Color();
  const parts: BufferGeometry[] = [];

  // body: colours by region
  {
    const g = mesh.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
    const pos = g.getAttribute('position'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
    const n = pos.count, c = new Float32Array(n * 3), nor = g.getAttribute('normal'), foot = new Uint8Array(n), glow = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
      const r = regionOf(skel.bones[best].name, pos.getY(i));
      col.setHex(r === 'face' ? pal.skin : pal[r]);
      foot[i] = r === 'boots' ? 1 : 0;
      if (r === 'face') glow[i] = -1; // the shader paints it
      const cloth = CLOTH[r];
      if (cloth) {
        // clothes, not skin: pushed out from the body, with soft folds running round the limbs
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), limb = r === 'sleeve' ? Math.abs(x) : y;
        const d = cloth[0] + cloth[1] * Math.sin(limb * 46 + Math.sin(z * 31 + x * 17) * 1.6);
        pos.setXYZ(i, x + nor.getX(i) * d, y + nor.getY(i) * d, z + nor.getZ(i) * d);
      }
      // a soft painted gradient: a touch darker toward the feet
      const sh = 0.86 + 0.14 * Math.min(1, pos.getY(i) / 1.6);
      c[i * 3] = col.r * sh; c[i * 3 + 1] = col.g * sh; c[i * 3 + 2] = col.b * sh;
    }
    g.setAttribute('color', new Float32BufferAttribute(c, 3));
    g.setAttribute('aGlow', new Float32BufferAttribute(glow, 1));
    // the boots are modelled: the bare feet inside them aren't drawn
    const ix = g.index;
    if (ix) { const keep: number[] = []; for (let t = 0; t < ix.count; t += 3) { const a = ix.getX(t), b = ix.getX(t + 1), d = ix.getX(t + 2); if (!(foot[a] && foot[b] && foot[d])) keep.push(a, b, d); } g.setIndex(keep); }
    parts.push(normalize(g));
  }
  const rigid = (geo: BufferGeometry, bone: string, color: number, glow = 0, drape = false) => {
    const g = geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
    const n = g.getAttribute('position').count, bi = idx.get(bone) ?? 0;
    col.setHex(color);
    const c = new Float32Array(n * 3), gl = new Float32Array(n).fill(glow), s = new Float32Array(n * 4), w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; s[i * 4] = bi; w[i * 4] = 1; }
    if (drape) {
      const p = g.getAttribute('position'), y0 = at('pelvis').y + 0.05, li = idx.get('thigh_l') ?? 0, ri = idx.get('thigh_r') ?? 0;
      for (let i = 0; i < n; i++) {
        const k = Math.max(0, Math.min(0.85, (y0 - p.getY(i)) / 0.12)), side = Math.max(0, Math.min(1, 0.5 + (p.getX(i) * left) / 0.16));
        s[i * 4 + 1] = li; s[i * 4 + 2] = ri;
        w[i * 4] = 1 - k; w[i * 4 + 1] = k * side; w[i * 4 + 2] = k * (1 - side);
      }
    }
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
  gearOf(def, rig, (p: GearPart) => rigid(p.geo, p.bone, p.color, p.glow ?? 0, p.drape));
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

/** The head's turn with the body posed over a gun, facing +z. */
function levelHead(body: Object3D, clips: Map<string, AnimationClip>): Quaternion {
  const o = cloneSkinned(body), mixer = new AnimationMixer(o), aim = clips.get('Pistol_Aim_Neutral');
  if (aim) { mixer.clipAction(aim).play(); mixer.update(0); }
  o.updateMatrixWorld(true);
  return o.getObjectByName('Head')?.getWorldQuaternion(new Quaternion()) ?? new Quaternion();
}

/** Where a gun is held, from its own model's points (scripts/guns), in the third-person gun's space: grip at the origin, muzzle toward +z. */
export interface Hold { left: Vector3; mag: Vector3; pistol: boolean }
/** the third-person models are drawn a little smaller than the first-person ones (bake.py's TP_SCALE) */
const TP_SCALE = 0.72;
function holdOf(key: string): Hold {
  const p = (FACTS as unknown as Record<string, { points: Record<string, number[]> }>)[key].points;
  const g = p.gripR, at = (q: number[]) => new Vector3(-(q[0] - g[0]) * TP_SCALE, (q[1] - g[1]) * TP_SCALE, -(q[2] - g[2]) * TP_SCALE);
  const left = at(p.gripL);
  const mag = p.magWell ? at(p.magWell) : left.clone();
  mag.y -= 0.05;
  return { left, mag, pistol: p.gripL[2] > 0 };
}

// ---------------------------------------------------------------- one agent on screen

const enum A {
  Idle, Walk, Jog, Sprint, Jump,
  AimN, Hit,
  Death, Kneel, CrouchIdle, CrouchFwd, Stage,
  N,
}
const CLIP_OF: [A, string, 'lower' | 'upper' | 'full', boolean][] = [
  [A.Idle, 'Idle_Loop', 'lower', true], [A.Walk, 'Walk_Loop', 'lower', true], [A.Jog, 'Jog_Fwd_Loop', 'lower', true],
  [A.Sprint, 'Sprint_Loop', 'lower', true], [A.Jump, 'Jump_Loop', 'lower', true],
  [A.AimN, 'Pistol_Aim_Neutral', 'upper', true], [A.Hit, 'Hit_Chest', 'upper', false],
  [A.Death, 'Death01', 'full', false], [A.Kneel, 'Fixing_Kneeling', 'full', true],
  [A.CrouchIdle, 'Crouch_Idle_Loop', 'lower', true], [A.CrouchFwd, 'Crouch_Fwd_Loop', 'lower', true],
  [A.Stage, 'lobby', 'full', true],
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

/** the fall begins where the knees give way (the clip stands wounded for half a second first, which reads as still alive) and runs faster */
const FALL_FROM = 0.42, FALL_PACE = 1.55;

export class Agent {
  readonly root = new Group();
  readonly model: Object3D;
  readonly mixer: AnimationMixer;
  readonly mat: MeshLambertMaterial;
  readonly gun: Mesh;
  private readonly gunMat: MeshLambertMaterial;
  private readonly air: Air;
  private readonly gunAir: Air;
  private readonly act: AnimationAction[] = [];
  private readonly w = new Float32Array(A.N);
  /** the weights it is easing toward */
  private readonly T = new Float32Array(A.N);
  /** the bones hold() moves, from the pelvis up */
  private readonly held: Bone[] = [];
  private mixed: Quaternion[] = [];
  private gunKind = -1;
  private dead = false;
  /** it has something of its own to do in the lobby, with no gun in its hands */
  private readonly staged: boolean;
  private readonly loose: Loose[] = [];
  /** how hard the shot that ended it was: a heavier one drops it faster */
  weight = 1;
  private kick = 0;

  /** close: seen from near (the lobby), so at full detail */
  constructor(readonly lib: AgentLib, readonly agent: number, rim: number, rimColor: number, close = false) {
    // a negative rim colour: each agent's own accent colour (the lobby), lifted toward white, as a soft light; in a match, a thin line
    const line = rimColor >= 0;
    if (rimColor < 0) { const g = AGENTS[agent].pal.glow; rimColor = (((((g >> 16) & 255) + 255 * 2) / 3) << 16) | (((((g >> 8) & 255) + 255 * 2) / 3) << 8) | ((((g & 255) + 255 * 2) / 3) | 0); }
    this.model = cloneSkinned(lib.templates[agent]);
    this.mat = characterMaterial({ rim, rimColor, line, glow: 1.7, air: true, face: lib.faces[agent] ?? undefined });
    this.air = airOf(this.mat);
    this.mat.vertexColors = true;
    this.model.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh) { (o as SkinnedMesh).material = this.mat; o.frustumCulled = false; if (close && lib.full[agent]) (o as SkinnedMesh).geometry = lib.full[agent]; }
    });
    for (const n of ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r']) {
      const b = this.model.getObjectByName(n);
      if (!b) throw new Error('no bone ' + n);
      this.held.push(b as Bone);
    }
    this.mixed = this.held.map((b) => b.quaternion.clone());
    const s = lib.scales[agent];
    this.model.scale.setScalar(s);
    this.model.rotation.y = Math.PI; // the bodies face +z; ours face -z
    this.root.add(this.model);
    this.mixer = new AnimationMixer(this.model);
    const clips = lib.clips[agent];
    for (const [id, name, which, loop] of CLIP_OF) {
      const c = clips.get(name);
      const a = this.mixer.clipAction(c ? cachedPart(c, which) : new AnimationClip(name, 1, []));
      if (!loop) { a.setLoop(LoopOnce, 1); a.clampWhenFinished = true; }
      a.enabled = true; a.setEffectiveWeight(0); a.play();
      if (!loop) a.paused = true;
      this.act[id] = a;
    }
    this.staged = clips.has('lobby');
    this.w[A.Idle] = 1; this.w[A.AimN] = 1;
    // coat tails and the like: bones that only this code moves
    for (const side of ['l', 'r'] as const) {
      const b = this.model.getObjectByName('tail_' + side) as Bone | undefined;
      if (b) this.loose.push({ bone: b, tip: this.model.getObjectByName('tail_' + side + '2') as Bone, thigh: this.model.getObjectByName('thigh_' + side) as Bone, knee: this.model.getObjectByName('calf_' + side) as Bone, a: 0, v: 0, a2: 0, v2: 0, s: 0 });
    }
    // the gun: flat-shaded (its low-poly faces read as machined), same light and rim as the body
    this.gunMat = characterMaterial({ rim, rimColor, line, glow: 1.7, air: true });
    this.gunAir = airOf(this.gunMat);
    this.gunMat.vertexColors = true;
    this.gunMat.flatShading = true;
    this.gun = new Mesh(lib.guns[0], this.gunMat);
    this.gun.frustumCulled = false;
    this.gun.matrixAutoUpdate = false;
    this.gun.matrix.copy(GUN_IN_HAND);
    let hand: Object3D | null = null;
    this.model.traverse((o) => { if (o.name === 'hand_r') hand = o; });
    (hand ?? this.model).add(this.gun);
  }

  /** the light where it stands: the baked air light, and how much of the sun reaches it (0..1) */
  /** gain: how much brighter than the place itself (the lobby's lamps) */
  light(x: number, y: number, z: number, sun: number, gain = 1): void {
    airLight(x, y, z, this.air.light);
    if (gain !== 1) for (let k = 0; k < 18; k++) this.air.light[k] *= gain;
    this.air.sun.value = sun;
    this.gunAir.light.set(this.air.light); this.gunAir.sun.value = sun;
  }

  setGun(kind: number): void {
    if (kind === this.gunKind) return;
    if (this.gunKind >= 0) this.raise = 1;
    this.gunKind = kind;
    this.gun.geometry = this.lib.guns[Math.max(0, Math.min(this.lib.guns.length - 1, kind))];
  }

  /** speed m/s along the ground; legYaw: legs relative to aim; pitch: aim pitch (rad); step 0..1: the feet are turning on the spot */
  update(dt: number, a: Actor, speed: number, dir: number, legYaw: number, step: number, hit: boolean): void {
    const T = this.T; T.fill(0);
    const alive = a.alive, act = this.relaxed && this.staged;
    if (act) T[A.Stage] = 1;
    else if (!alive) {
      if (!this.dead) { const d = this.act[A.Death]; d.reset(); d.time = FALL_FROM; d.timeScale = FALL_PACE * this.weight; d.paused = false; d.play(); this.dead = true; }
      T[A.Death] = 1;
    } else {
      if (this.dead) { this.dead = false; this.act[A.Death].paused = true; }
      if (a.acting) { T[A.Kneel] = 1; } else {
        // legs: blend idle, walk, jog and sprint by speed, each played at the pace that matches the ground
        if (!a.s.grounded) T[A.Jump] = 1;
        else {
          const s = Math.max(speed, step * 1.0);
          const k = (x: number, a0: number, a1: number) => Math.max(0, Math.min(1, (x - a0) / (a1 - a0)));
          const wWalk = k(s, 0.3, 1.4) * (1 - k(s, 2.6, 4.4));
          const wJog = k(s, 2.6, 4.4) * (1 - k(s, 6.2, 7.4));
          const wSpr = k(s, 6.2, 7.4);
          // crouched: the crouch idle and crouch walk take the legs, by how far down they are
          const c = a.s.crouch, up = 1 - c, mv = k(s, 0.2, 1.0);
          T[A.Idle] = Math.max(0, 1 - wWalk - wJog - wSpr) * up;
          T[A.Walk] = wWalk * up; T[A.Jog] = wJog * up; T[A.Sprint] = wSpr * up;
          T[A.CrouchIdle] = c * (1 - mv); T[A.CrouchFwd] = c * mv;
          this.act[A.CrouchFwd].timeScale = dir * Math.max(0.6, Math.min(2, s / Math.max(0.1, this.lib.pace[this.agent]['Crouch_Fwd_Loop'] ?? 0.75)));
          const pace = (clip: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, s / Math.max(0.1, this.lib.pace[this.agent][clip] ?? 1)));
          this.act[A.Walk].timeScale = dir * pace('Walk_Loop', 0.6, 2.2);
          this.act[A.Jog].timeScale = dir * pace('Jog_Fwd_Loop', 0.6, 1.4);
          this.act[A.Sprint].timeScale = dir * pace('Sprint_Loop', 0.7, 1.3);
        }
        T[A.AimN] = 1;
        if (hit) { const h = this.act[A.Hit]; h.reset(); h.paused = false; h.play(); }
        const h = this.act[A.Hit];
        if (h.isRunning() && h.time < 0.35) T[A.Hit] = 0.6;
      }
    }
    // ease every weight toward its target: no pops between states
    const ease = Math.min(1, dt * 10);
    for (let i = 0; i < A.N; i++) this.w[i] += (T[i] - this.w[i]) * (i === A.Death ? 1 : ease);
    // a flinch takes its share from the aim
    const over = this.w[A.Hit];
    for (let i = 0; i < A.N; i++) {
      let wt = this.w[i];
      if (i === A.AimN) wt *= 1 - over;
      if (this.w[A.Death] > 0.01 && i !== A.Death) wt *= 1 - this.w[A.Death];
      if (this.w[A.Kneel] > 0.01 && i !== A.Kneel && i !== A.Death) wt *= 1 - this.w[A.Kneel];
      this.act[i].setEffectiveWeight(wt);
    }
    // put back what the mixer wrote last frame before hold() moved it: the mixer only writes a
    // bone when its pose changes, so a held pose would otherwise keep our turn and stack it
    for (let i = 0; i < this.held.length; i++) this.held[i].quaternion.copy(this.mixed[i]);
    this.mixer.update(dt);
    for (let i = 0; i < this.held.length; i++) this.mixed[i].copy(this.held[i].quaternion);
    this.gun.visible &&= !act;
    const want = alive && !a.acting && !act ? 1 : 0;
    this.grip += (want - this.grip) * (alive ? ease : 1);
    if (this.grip > 0.01 && alive) this.hold(dt, a, speed, -legYaw);
    if (this.loose.length) this.swing(dt, a, a.s.yaw + Math.PI + legYaw);
    this.kick *= Math.exp(-dt * 16);
  }

  /**
   * Coat tails: each hangs from the waist as a weight on two hinges. It trails behind a run, lifts in a
   * drop, swings on after a stop, and a leg going back pushes it out of the way.
   */
  private swing(dt: number, a: Actor, yaw: number): void {
    const h = Math.min(dt, 1 / 30), v = a.s.vel, sy = Math.sin(yaw), cy = Math.cos(yaw);
    // speed ahead and to the left, in the hips' own frame
    const ahead = v.x * sy + v.z * cy, left = v.x * cy - v.z * sy;
    this.wave += dt * (2.2 + Math.abs(ahead) * 1.5);
    F2.setFromAxisAngle(UP, yaw);
    this.loose.forEach((l, i) => {
      const drag = Math.max(-0.25, Math.min(0.95, ahead * 0.085)) + Math.max(-0.2, Math.min(0.6, -v.y * 0.07));
      const flap = Math.min(1, Math.abs(ahead) / 6) * 0.07 * Math.sin(this.wave * 1.9 + i * 1.7);
      l.v += ((drag + flap - l.a) * 70 - l.v * 7.5) * h; l.a += l.v * h;
      // the leg it hangs over
      l.thigh.updateWorldMatrix(true, false); place(l.knee);
      SA.setFromMatrixPosition(l.knee.matrixWorld).sub(SB.setFromMatrixPosition(l.thigh.matrixWorld));
      const back = Math.atan2(-(SA.x * sy + SA.z * cy), Math.max(0.05, -SA.y)), clear = Math.min(1.5, back + 0.05);
      if (a.alive && l.a < clear) { l.a = clear; l.v = Math.max(l.v, 0); }
      l.v2 += ((l.a * 1.12 + flap * 2 - l.v * 0.05 - l.a2) * 95 - l.v2 * 8) * h; l.a2 += l.v2 * h;
      l.s += (Math.max(-0.35, Math.min(0.35, -left * 0.05)) - l.s) * Math.min(1, dt * 7);
      worldQ(l.bone.parent!, q3);
      q1.setFromAxisAngle(X, l.a).multiply(q2.setFromAxisAngle(Z, l.s)).premultiply(F2);
      if (a.alive) l.bone.quaternion.copy(q3.invert().multiply(q1));
      q2.setFromAxisAngle(X, Math.max(-0.5, Math.min(0.7, l.a2 - l.a))); l.tip.quaternion.copy(q2);
    });
  }
  private wave = 0;

  /** 1 alive, down to 0 as life leaves: the outline and the suit's lights go out with it. */
  power(k: number): void {
    if (k === this.powered) return;
    this.powered = k;
    for (const m of [this.mat, this.gunMat]) {
      const u = m.userData as { rim: { value: number }; glow: { value: number }; r0?: number; g0?: number };
      u.r0 ??= u.rim.value; u.g0 ??= u.glow.value;
      u.rim.value = u.r0 * k; u.glow.value = u.g0 * k;
    }
  }
  private powered = 1;

  shot(): void { this.kick = Math.min(1.4, this.kick + 1); this.sinceShot = 0; }

  /** the lobby: the gun carried low across the body instead of aimed */
  relaxed = false;
  private grip = 1;
  private sinceShot = 9;
  private run = 0;
  private cast = 0;
  private thrown = 0;
  private smokeOut = false;
  private raise = 0;
  private t = 0;
  private stride = 0;

  /**
   * The upper body around its gun. The gun is placed first, at the shoulder and along the aim (or
   * carried across the chest in a sprint, or tipped for a reload), and then the spine, head and both
   * arms are bent so that the cheek is on the stock, the right hand on the grip and the left hand on
   * the gun's own handguard. So every gun is held where it should be held, at every aim angle.
   * Everything is worked out facing +z with y up and the character's left at +x, then turned to the aim.
   */
  private hold(dt: number, a: Actor, speed: number, turnBack: number): void {
    const [pelvis, s1, s2, s3, neck, head, clL, clR, uaL, laL, haL, uaR, laR, haR] = this.held;
    const g = this.lib.holds[Math.max(0, Math.min(this.lib.holds.length - 1, this.gunKind))];
    this.t += dt; this.sinceShot += dt;
    const sc = this.model.scale.x, e6 = Math.min(1, dt * 9);
    const running = !this.relaxed && speed > 5.9 && this.sinceShot > 0.35 && a.w.reloadT <= 0 ? 1 : 0;
    this.run += (running - this.run) * e6;
    this.raise *= Math.exp(-dt * 9);
    this.stride += speed * dt * 2.1;
    const rel = a.w.reloadT > 0 && a.w.reloadTotal > 0 ? 1 - a.w.reloadT / a.w.reloadTotal : -1;
    const tip = rel >= 0 ? smooth(rel, 0, 0.16) * (1 - smooth(rel, 0.84, 1)) : 0;
    // the smoke: the gun drops to one side while the free hand readies it and lets go, each agent with a gesture of its own
    if (this.smokeOut && !a.abilityOut) this.thrown = 1;
    this.smokeOut = a.abilityOut;
    this.cast += ((a.abilityOut || this.thrown > 0.25 ? 1 : 0) - this.cast) * Math.min(1, dt * 14);
    this.thrown = Math.max(0, this.thrown - dt / 0.42);
    const low = this.relaxed ? 1 : Math.max(this.run, this.cast * 0.8);
    const aim = mixPose(P0, g.pistol ? PISTOL : RIFLE, g.pistol ? PISTOL_LOW : this.relaxed ? CARRY : RUN, low);
    const pitch = a.s.pitch * (1 - (this.relaxed ? 1 : low * 0.8)), lean = a.s.lean;
    // breathing, the step, and the shot's push into the shoulder
    const sway = Math.min(1, speed / 6), bx = Math.sin(this.stride) * 0.008 * sway, by = Math.sin(this.t * 1.7) * 0.003 + Math.abs(Math.cos(this.stride)) * 0.008 * sway;

    pelvis.updateWorldMatrix(true, false);
    const yaw = a.s.yaw + Math.PI;
    F.setFromAxisAngle(UP, yaw);
    // the spine: back from the legs to the aim, turned side-on to the gun, bent with the view and leaned for a peek
    qBack.setFromAxisAngle(UP, (turnBack + aim.twist) / 3);
    AX.set(1, 0, 0).applyQuaternion(F); qPitch.setFromAxisAngle(AX, -pitch * 0.18 - this.kick * 0.018);
    AX.set(0, 0, 1).applyQuaternion(F); qLean.setFromAxisAngle(AX, lean * 0.15);
    qStep.copy(qLean).multiply(qPitch).multiply(qBack);
    worldQ(pelvis, qp); // the pelvis as it stands
    Q.identity(); old.copy(qp);
    for (const b of [s1, s2, s3]) {
      old.multiply(b.quaternion);              // where the clip had it
      Q.premultiply(qStep);                    // all the turning so far
      qn.copy(Q).multiply(old);
      b.quaternion.copy(qp).invert().multiply(qn); // back to its parent's space
      qp.copy(qn);
    }
    // the head stays on the target, tipped onto the stock
    const nk = neck.quaternion, hd = head.quaternion;
    qn.copy(F).multiply(this.lib.heads[this.agent]);
    AX.set(1, 0, 0).applyQuaternion(F); qn.premultiply(q1.setFromAxisAngle(AX, -pitch * 0.85 + aim.nod));
    AX.set(0, 0, 1).applyQuaternion(F); qn.premultiply(q1.setFromAxisAngle(AX, aim.tilt + lean * 0.3));
    q1.copy(qp).multiply(nk).multiply(hd);   // where it would end up by itself
    q2.copy(q1).slerp(qn, 0.5).normalize();           // half in the neck
    nk.copy(qp).invert().multiply(q2).multiply(q3.copy(hd).invert());
    hd.copy(q2.copy(qp).multiply(nk)).invert().multiply(qn);
    for (const b of [s1, s2, s3, neck, clL, clR, uaL, uaR, laL, laR]) place(b);

    // the gun: at the neck's own height, so it rides with the body
    const N = V0.setFromMatrixPosition(neck.matrixWorld);
    const k = this.kick;
    qGun.setFromAxisAngle(X, -(pitch + aim.pitch + k * 0.035 - this.raise * 0.9 + tip * 0.22));
    q1.setFromAxisAngle(UP, aim.yaw + tip * 0.12); qGun.premultiply(q1);
    qGun.multiply(q1.setFromAxisAngle(Z, aim.roll - tip * 0.55 + lean * 0.35));
    at.set(aim.x + bx, aim.y + by - tip * 0.05 - this.raise * 0.18, aim.z - k * 0.028 - tip * 0.03);
    // the aim swings about the shoulder line, not about the neck
    at.applyQuaternion(q1.setFromAxisAngle(X, -pitch));
    qGun.premultiply(F);
    at.multiplyScalar(sc).applyQuaternion(F).add(N);
    // right hand on the grip
    qh.copy(qGun).multiply(RIGHT_HAND);
    hp.copy(HAND_R).multiplyScalar(-sc).applyQuaternion(qh).add(at);
    PO.set(-0.75 - this.run * 0.2, -1, -0.3).applyQuaternion(F);
    this.arm(clR, uaR, laR, haR, hp, qh, PO);
    // left hand on the handguard (or around the pistol's grip); in a reload down to the belt and back with a magazine
    const L = V1.copy(g.left);
    if (rel >= 0) {
      const toMag = smooth(rel, 0.05, 0.2) * (1 - smooth(rel, 0.72, 0.86)), toBelt = smooth(rel, 0.24, 0.38) * (1 - smooth(rel, 0.46, 0.62));
      L.lerp(g.mag, toMag);
      V2.set(0.16, -0.62, 0.12).multiplyScalar(sc).applyQuaternion(F).add(N).sub(at).applyQuaternion(q1.copy(qGun).invert()).divideScalar(sc);
      L.lerp(V2, toBelt);
    }
    qh.copy(qGun).multiply(g.pistol ? LEFT_CUP : LEFT_HAND);
    hp.copy(g.pistol ? CUP_L : HAND_L).multiplyScalar(-1).applyQuaternion(g.pistol ? LEFT_CUP : LEFT_HAND).add(L);
    if (!g.pistol) hp.y -= 0.03;
    hp.multiplyScalar(sc).applyQuaternion(qGun).add(at);
    PO.set(0.5 + this.run * 0.2, -1, 0).applyQuaternion(F);
    if (this.cast > 0.01) {
      const c = CASTS[this.agent % CASTS.length], go = this.thrown > 0 ? smooth(1 - this.thrown, 0, 0.3) : 0;
      V2.lerpVectors(c.ready, c.go, go).multiplyScalar(sc).applyQuaternion(q1.setFromAxisAngle(X, -a.s.pitch * 0.6)).applyQuaternion(F).add(N);
      hp.lerp(V2, this.cast);
      qh.slerp(q2.copy(c.readyTurn).slerp(c.goTurn, go).premultiply(F), this.cast);
      PO.lerp(V2.set(0.9, -0.7, -0.4).applyQuaternion(F), this.cast);
    }
    this.arm(clL, uaL, laL, haL, hp, qh, PO);
  }

  /** Bends an arm so that the hand lands at p with the turn q, the elbow toward `pole`. */
  private arm(cl: Bone, ua: Bone, la: Bone, ha: Bone, p: Vector3, q: Quaternion, pole: Vector3): void {
    const A3 = SA.setFromMatrixPosition(ua.matrixWorld), B = SB.setFromMatrixPosition(la.matrixWorld);
    const C = SC.copy(ha.position).applyMatrix4(la.matrixWorld);
    const u = A3.distanceTo(B), l = B.distanceTo(C);
    const d = SD.copy(p).sub(A3), D = Math.min(d.length(), (u + l) * 0.995);
    d.normalize();
    const ca = Math.max(-1, Math.min(1, (u * u + D * D - l * l) / (2 * u * D))), sa = Math.sqrt(1 - ca * ca);
    const pn = SE.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    const E = SF.copy(A3).addScaledVector(d, u * ca).addScaledVector(pn, u * sa), T = SG.copy(A3).addScaledVector(d, D);
    // the upper arm swings its elbow to E
    worldQ(ua, q1);
    q2.setFromUnitVectors(SH.copy(B).sub(A3).normalize(), SI.copy(E).sub(A3).normalize());
    const fore = SH.copy(C).sub(B).applyQuaternion(q2).normalize();
    q1.premultiply(q2); // its new world turn
    worldQ(cl, q3);
    mixIn(ua.quaternion, q3.invert().multiply(q1), this.grip);
    // the forearm follows and swings the wrist to T
    worldQ(la, q3).premultiply(q2);
    q3.premultiply(q2.setFromUnitVectors(fore, SI.copy(T).sub(E).normalize()));
    mixIn(la.quaternion, q2.copy(q1).invert().multiply(q3), this.grip);
    mixIn(ha.quaternion, q2.copy(q3).invert().multiply(q), this.grip);
  }
}

interface Loose { bone: Bone; tip: Bone; thigh: Bone; knee: Bone; a: number; v: number; a2: number; v2: number; s: number }

interface Pose { x: number; y: number; z: number; pitch: number; yaw: number; roll: number; twist: number; nod: number; tilt: number }
/** the gun's grip measured from the base of the neck (metres), and how it and the body are turned (radians) */
const RIFLE: Pose = { x: -0.075, y: -0.06, z: 0.23, pitch: 0, yaw: 0, roll: 0, twist: -0.5, nod: -0.02, tilt: -0.16 };
const PISTOL: Pose = { x: -0.03, y: -0.05, z: 0.44, pitch: 0, yaw: 0, roll: 0, twist: -0.12, nod: 0.04, tilt: 0 };
const RUN: Pose = { x: -0.13, y: -0.24, z: 0.22, pitch: 0.28, yaw: 0.95, roll: 0.1, twist: -0.1, nod: 0, tilt: 0 };
const PISTOL_LOW: Pose = { x: -0.1, y: -0.32, z: 0.3, pitch: -0.9, yaw: 0.35, roll: 0, twist: -0.1, nod: 0, tilt: 0 };
const CARRY: Pose = { x: -0.15, y: -0.33, z: 0.2, pitch: 0.42, yaw: 1.05, roll: 0.2, twist: -0.12, nod: -0.24, tilt: 0 };
const P0: Pose = { ...RIFLE };
const POSE_KEYS = Object.keys(RIFLE) as (keyof Pose)[];
function mixPose(o: Pose, a: Pose, b: Pose, k: number): Pose {
  for (const q of POSE_KEYS) o[q] = a[q] + (b[q] - a[q]) * k;
  return o;
}
const smooth = (x: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** a hand's turn from where its fingers point (its y) and which way its thumb side faces (its z) */
function handTurn(y: Vector3, z: Vector3): Quaternion {
  const Y = y.clone().normalize(), Xx = Y.clone().cross(z).normalize(), Zz = Xx.clone().cross(Y);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(Xx, Y, Zz));
}
/** how each agent throws a smoke with the free hand: where the wrist is from the base of the neck, ready and letting go, and how the hand is turned */
interface Cast { ready: Vector3; go: Vector3; readyTurn: Quaternion; goTurn: Quaternion }
const cast = (r: number[], rf: number[], rt: number[], g: number[], gf: number[], gt: number[]): Cast => ({
  ready: new Vector3(...r as [number, number, number]), go: new Vector3(...g as [number, number, number]),
  readyTurn: handTurn(new Vector3(...rf as [number, number, number]), new Vector3(...rt as [number, number, number])), goTurn: handTurn(new Vector3(...gf as [number, number, number]), new Vector3(...gt as [number, number, number])),
});
const CASTS: Cast[] = [
  // Vesper: two fingers raised for quiet, then the hand sweeps the quiet outward
  cast([0.07, 0.03, 0.33], [-0.15, 1, 0.1], [-0.75, 0.05, -0.5], [0.2, 0.02, 0.56], [0.25, 0.3, 1], [-0.3, 1, -0.2]),
  // Kite: wound up behind the ear and pitched overhand
  cast([0.36, 0.26, -0.06], [0.1, 1, -0.5], [-0.8, 0.2, 0.4], [0.02, -0.02, 0.58], [-0.1, -0.35, 1], [-0.9, 0.3, 0.1]),
  // Bramble: a slow underarm bowl
  cast([0.4, -0.5, -0.14], [0.15, -0.9, -0.35], [0.3, 0.2, 1], [0.13, -0.05, 0.52], [0, 0.5, 1], [0.9, 0.3, -0.1]),
  // Lumen: held out on an open palm, and lifted away
  cast([0.12, -0.2, 0.42], [-0.15, 0.1, 1], [0.95, 0.1, 0.1], [0.24, 0.2, 0.46], [0.1, 0.75, 0.7], [0.95, -0.1, 0]),
];
const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
const RIGHT_HAND = handTurn(new Vector3(0.18, -0.1, 1), new Vector3(0, 1, 0.25));
const LEFT_HAND = handTurn(new Vector3(-0.55, 0.12, 0.8), new Vector3(0.8, 0.25, 0.5));
const LEFT_CUP = handTurn(new Vector3(-0.45, 0.05, 1), new Vector3(0.4, 1, 0.2));
/** from each wrist to the middle of what its fingers close on, in the hand's own space */
const HAND_R = new Vector3(0.028, 0.085, 0.018), HAND_L = new Vector3(0.03, 0.085, 0), CUP_L = new Vector3(0.03, 0.075, 0);
/** the gun as a child of the right hand */
const GUN_IN_HAND = new Matrix4().compose(HAND_R, RIGHT_HAND.clone().invert(), new Vector3(1, 1, 1));

const F2 = new Quaternion();
const F = new Quaternion(), Q = new Quaternion(), old = new Quaternion(), qp = new Quaternion(), qn = new Quaternion(), qh = new Quaternion(), qGun = new Quaternion();
const qBack = new Quaternion(), qPitch = new Quaternion(), qLean = new Quaternion(), qStep = new Quaternion(), q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion();
const AX = new Vector3(), V0 = new Vector3(), V1 = new Vector3(), V2 = new Vector3(), at = new Vector3(), hp = new Vector3(), PO = new Vector3();
const SA = new Vector3(), SB = new Vector3(), SC = new Vector3(), SD = new Vector3(), SE = new Vector3(), SF = new Vector3(), SG = new Vector3(), SH = new Vector3(), SI = new Vector3();
const mT = new Vector3(), mS = new Vector3();
/** a bone's turn in the world, from its up-to-date matrix */
function worldQ(b: Object3D, q: Quaternion): Quaternion { b.matrixWorld.decompose(mT, q, mS); return q; }
/** a bone's world matrix from its parent's, without touching its children */
function place(b: Object3D): void { b.updateMatrix(); b.matrixWorld.multiplyMatrices(b.parent!.matrixWorld, b.matrix); }
function mixIn(to: Quaternion, q: Quaternion, k: number): void { if (k > 0.995) to.copy(q); else to.slerp(q, k); }

// ---------------------------------------------------------------- the view

export type SunTest = (x: number, y: number, z: number) => boolean;

const WHITE = new Color(1, 1, 1);
/** the colour drained out of someone who is down, so nobody shoots at them twice */
const SPENT = new Color(0.56, 0.58, 0.64);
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
  /** where the feet point in the world while standing, and whether they are stepping round */
  private readonly plant = new Float32Array(MAXA);
  private readonly stepping = new Uint8Array(MAXA);
  /** a fall: whether it has been worked out, how far the body slides (x, z) and how far it turns */
  private readonly fallen = new Uint8Array(MAXA);
  private readonly slide = new Float32Array(MAXA * 2);
  private readonly spin = new Float32Array(MAXA);
  private readonly lastV = new Float32Array(MAXA * 2);
  /** clear distance along the floor from a point (metres), so a falling body stops at a wall or a ledge */
  roomFor: ((x: number, y: number, z: number, dx: number, dz: number, far: number) => number) | null = null;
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

  /** the lobby's squad carries its guns low */
  relaxed = false;
  /** and lit like a stage: always in the sun, and this much brighter than the street round them */
  lamps = 1.35;

  setLibrary(lib: AgentLib): void { this.lib = lib; }
  get ready(): boolean { return this.lib !== null; }

  /** the agent actor i plays */
  agentOf(i: number, look = -1): number { return look >= 0 ? look % AGENTS.length : this.pin ? this.pin(i) : (i * 3 + this.seed) % AGENTS.length; }
  /** fixes who plays whom (the menu squad: your agent in front) */
  pin: ((i: number) => number) | null = null;

  flash(actor: number, now: number, head: boolean, kill = false): void {
    if (actor < 0 || actor >= MAXA) return;
    this.flashUntil[actor] = now + (kill ? 130 : 90);
    this.flashHead[actor] = head ? 1 : 0;
    this.hitPending[actor] = 1;
  }

  /** Where the muzzle of actor i's gun was drawn last. False if it isn't on screen. */
  muzzleOf(i: number, out: Vector3): boolean {
    const ag = this.agents[i];
    if (!ag || !ag.root.visible) return false;
    const b = ag.gun.geometry.boundingBox ?? (ag.gun.geometry.computeBoundingBox(), ag.gun.geometry.boundingBox!);
    // the barrel is the gun's long axis (+z from the grip), near the top of the gun
    out.set((b.min.x + b.max.x) / 2, b.max.y * 0.7, b.max.z).applyMatrix4(ag.gun.matrixWorld);
    return true;
  }

  /** Works out one fall: it keeps some of its run, is pushed by the shot, and turns so that it goes down away from the shooter. */
  private fall(i: number, a: Actor, actors: readonly Actor[], yaw: number, x: number, y: number, z: number): void {
    this.fallen[i] = 1;
    let sx = this.lastV[i * 2] * 0.13, sz = this.lastV[i * 2 + 1] * 0.13, turn = 0;
    const by = a.lastHitBy >= 0 && a.lastHitBy !== a.index ? actors[a.lastHitBy] : null;
    if (by) {
      let dx = x - by.s.pos.x, dz = z - by.s.pos.z;
      const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      // the clip goes down on its back: shot from the front it falls straight away, from the side it turns first
      const face = Math.atan2(dx, dz); // the way it would look with the shooter ahead (forward is -z)
      let off = face - yaw; off = Math.atan2(Math.sin(off), Math.cos(off));
      const front = Math.cos(off);
      turn = Math.max(-1.25, Math.min(1.25, off)) * Math.min(1, 1 + front);
      // the heavier the shot, the further it throws them and the faster they go down
      const cls = CATALOG[by.w.current]?.cls, heavy = cls === 'sniper' || cls === 'shotgun' ? 2.1 : this.flashHead[i] ? 1.5 : 1;
      const ag = this.agents[i]; if (ag) ag.weight = 0.94 + 0.16 * heavy;
      const push = 0.3 * heavy * Math.max(0.2, front);
      sx += dx * push; sz += dz * push;
    }
    const far = Math.hypot(sx, sz);
    if (far > 0.02 && this.roomFor) {
      const k = Math.max(0, Math.min(far, this.roomFor(x, y, z, sx / far, sz / far, far + 0.4) - 0.4)) / far;
      sx *= k; sz *= k;
    }
    this.slide[i * 2] = sx; this.slide[i * 2 + 1] = sz; this.spin[i] = turn;
  }

  /** Every agent once, visible, for shader warm-up. */
  warm(fn: () => void): void {
    if (!this.lib) return;
    const tmp = AGENTS.map((_, i) => new Agent(this.lib!, i, this.rim, this.rimColor, this.relaxed));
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
      const want = this.agentOf(i, a.look);
      if (!ag || ag.agent !== want) {
        if (ag) this.mesh.remove(ag.root);
        ag = this.agents[i] = new Agent(this.lib, want, this.rim, this.rimColor, this.relaxed);
        ag.relaxed = this.relaxed;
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
      // standing still, the feet stay planted while the body turns above them, and step round when it has turned far enough
      let step = 0;
      if (!this.relaxed && a.alive && !a.acting && st.grounded && speed <= 0.4) {
        let off = this.plant[i] - yaw; off = Math.atan2(Math.sin(off), Math.cos(off));
        if (Math.abs(off) > 0.75) this.stepping[i] = 1;
        if (this.stepping[i]) { off *= Math.exp(-dt * 11); if (Math.abs(off) < 0.06) this.stepping[i] = 0; step = Math.min(1, Math.abs(off) * 2.5); }
        off = Math.max(-1.1, Math.min(1.1, off));
        this.plant[i] = yaw + off; rel = off;
        this.legYaw[i] += (rel - this.legYaw[i]) * Math.min(1, dt * 24);
      } else {
        this.stepping[i] = 0;
        if (a.alive) this.legYaw[i] += (rel - this.legYaw[i]) * Math.min(1, dt * 9);
        this.plant[i] = yaw + this.legYaw[i];
      }
      if (a.alive) { this.lastV[i * 2] = vx; this.lastV[i * 2 + 1] = vz; this.fallen[i] = 0; }
      else if (!this.fallen[i]) this.fall(i, a, actors, yaw, x, y, z);
      // how far through the fall's slide and turn: quick at first, then settling
      const go = a.alive ? 0 : 1 - Math.exp(-deathT * 5.5);
      ag.root.position.set(x + this.slide[i * 2] * go, y - sink, z + this.slide[i * 2 + 1] * go);
      ag.root.rotation.set(0, yaw + (a.alive ? this.legYaw[i] : this.legYaw[i] * (1 - go) + this.spin[i] * go), 0);
      ag.setGun(a.w.current);
      // the gun it dropped is on the floor, so not in its hand as well
      ag.gun.visible = a.alive || a.w.slot !== Slot.Rifle || a.w.has(Slot.Rifle);
      if (a.lastShotTick !== this.lastShot[i]) { if (this.lastShot[i] >= 0 && a.lastShotTick > 0) ag.shot(); this.lastShot[i] = a.lastShotTick; }
      ag.update(dt, a, speed, dir, this.legYaw[i], step, this.hitPending[i] === 1);
      this.hitPending[i] = 0;
      if (this.sunTest) {
        const lit = this.sunTest(x, y + 1.2, z) ? 1 : 0;
        this.shade[i] += (lit - this.shade[i]) * Math.min(1, dt * 8);
      }
      const fl = now < this.flashUntil[i];
      ag.mat.color.copy(fl ? (this.flashHead[i] ? HEADFLASH : FLASH) : WHITE);
      if (!a.alive && !fl) ag.mat.color.lerp(SPENT, Math.min(1, deathT / 0.35));
      ag.power(a.alive ? 1 : Math.max(0, 1 - deathT / 0.22));
      if (this.relaxed) ag.light(x, y + 1.1, z, 1, this.lamps); else ag.light(x, y + 1.1, z, this.shade[i]);
      if (sink < 0.3) {
        // a fallen body's shadow lies under the body, not where it stood
        const o = ag.root.position, back = go * 0.5, ry = ag.root.rotation.y;
        this.feet[f * 4] = o.x + Math.sin(ry) * back; this.feet[f * 4 + 1] = y; this.feet[f * 4 + 2] = o.z + Math.cos(ry) * back; this.feet[f * 4 + 3] = a.alive ? 0.45 : 0.75;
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
