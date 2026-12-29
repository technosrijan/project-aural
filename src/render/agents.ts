import {
  AnimationAction, AnimationClip, AnimationMixer, Bone, BufferGeometry, Color, Float32BufferAttribute,
  Group, LoopOnce, Matrix4, Mesh, MeshLambertMaterial, Object3D, PerspectiveCamera, Quaternion, SkinnedMesh, Sphere, Vector3, type KeyframeTrack,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Actor } from '../sim/sim';
import { BODY } from '../sim/body';
import { Slot } from '../sim/weapons';
import { Fingers, gripsOf, type Grips } from './grasp';
import GRASPS from './grasps.gen.json';
import { AGENTS, type AgentDef } from './agentDefs';
import { airOf, characterMaterial, type Air, posesAsNumbers } from './charMat';
import { loadFull, loadSculpted } from './sculpted';
import type { HeldGun } from './heldGun';
import { finishOf } from '../arsenal/finishPick';
import { airLight } from './light';
import { CATALOG } from '../arsenal/catalog';
import { RELOADS } from '../arsenal/reloads';
import FACTS from '../arsenal/guns.gen.json';

/**
 * Agents: the bots and your teammates as animated characters. The figures are our own, sculpted in
 * code (scripts/agents, sculpted.ts); the shared movement comes from the Quaternius animation pack (CC0,
 * see CREDITS.md), the same for everyone; what each agent does in the lobby is its own (MANNERS). An agent is one
 * draw call, plus one for the gun in its hand.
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
  /** per agent: the figure in a few thousand triangles, for across the map */
  far: BufferGeometry[];
  /** per agent: the figure at full detail, for the lobby; null until someone has needed it */
  full: (BufferGeometry | null)[];
  /** fetches agent i's full figure, once */
  sharpen(i: number): Promise<void>;
  /** per agent: clips with the pelvis height fitted to its legs */
  clips: Map<string, AnimationClip>[];
  /** per agent and gun: both hands closed on it (scripts/agents/grasp.py); null: the common hold */
  grips: (Grips | null)[][];
  /** per agent: how long its legs are (metres from floor to hips, as drawn): a longer leg takes a longer step */
  legs: number[];
  /** per agent: how the head sits when it looks straight ahead over a gun */
  heads: Quaternion[];
  guns: BufferGeometry[];
  /** per gun: where the hands go */
  holds: Hold[];
}

// ---------------------------------------------------------------- loading

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** first: whoever stands in the lobby first, with the full figure ready; the others' full figures come when they're looked at */
export async function loadAgents(first: number): Promise<AgentLib> {
  const base = import.meta.env.BASE_URL + 'agents/';
  // the figures, the pack's animation clips, and every gun's small third-person version (scripts/guns/bake.py)
  const full: (BufferGeometry | null)[] = AGENTS.map(() => null), asked: (Promise<void> | undefined)[] = [];
  const sharpen = (i: number): Promise<void> => asked[i] ??= loadFull(`${base}${AGENTS[i].file}.full.agent`).then((g) => { full[i] = g; }, () => { asked[i] = undefined; });
  const [figures, anims, tp] = await Promise.all([
    Promise.all(AGENTS.map((d) => loadSculpted(`${base}${d.file}.agent`))), loader.loadAsync(base + 'anims.glb'), loader.loadAsync(import.meta.env.BASE_URL + 'guns/third-person.glb'),
    sharpen(first),
  ]);
  // the pack's clips, with the pelvis height scaled to an agent's own legs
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
  const templates: Object3D[] = [], scales: number[] = [], far: BufferGeometry[] = [], clips: Map<string, AnimationClip>[] = [], heads: Quaternion[] = [], legs: number[] = [];
  for (const s of figures) {
    const c = fitted(s.pelvis);
    // the top of the bare head goes to the top of the hit sphere
    scales.push((BODY.headY + BODY.headRadius) / s.top);
    templates.push(s.template); far.push(s.far); clips.push(c); legs.push(s.pelvis * scales[scales.length - 1]); heads.push(levelHead(s.template, c));
  }

  const byKey = new Map<string, BufferGeometry>();
  tp.scene.updateMatrixWorld(true);
  for (const node of tp.scene.children) node.traverse((o) => { if ((o as Mesh).isMesh) byKey.set(node.name, floatGeometry((o as Mesh).geometry, o.matrixWorld)); });
  const guns = CATALOG.map((g) => { const m = byKey.get(g.key); if (!m) throw new Error('no third-person ' + g.key); return m; });
  return { defs: AGENTS, templates, full, sharpen, far, scales, clips, legs, guns, heads, holds: CATALOG.map((g, i) => holdOf(g.key, guns[i])),
    grips: AGENTS.map((d) => { const t = (GRASPS as Record<string, Record<string, number[][]>>)[d.hands]; return CATALOG.map((g) => (t?.[g.key] ? gripsOf(t[g.key]) : null)); }) };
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

/** The head's turn with the body posed over a gun, facing +z. */
function levelHead(body: Object3D, clips: Map<string, AnimationClip>): Quaternion {
  const o = cloneSkinned(body), mixer = new AnimationMixer(o), aim = clips.get('Pistol_Aim_Neutral');
  if (aim) { mixer.clipAction(aim).play(); mixer.update(0); }
  o.updateMatrixWorld(true);
  return o.getObjectByName('Head')?.getWorldQuaternion(new Quaternion()) ?? new Quaternion();
}

/** Where a gun is held, from its own model's points (scripts/guns), in the third-person gun's space: grip at the origin, muzzle toward +z. */
/** When a gun's reload has the left hand at the magazine (or the tube), as fractions of it, from the sounds it makes there. */
const VISITS = new Map<number, number[]>();
/** of: how many shells, for a gun that takes them one at a time */
const visits = (gun: number, of: number, empty: boolean, seconds: number): number[] => {
  const id = gun * 256 + of * 2 + (empty ? 1 : 0), had = VISITS.get(id);
  if (had) return had;
  const g = CATALOG[gun], t = (g ? RELOADS[g.key](of ? empty : true, of || g.stats.mag).beats : []).filter((b) => b.sfx === 'magOut' || b.sfx === 'magIn' || b.sfx === 'shellIn').map((b) => b.t);
  // shells pushed in quickly one after another are fetched a few at a time
  const trips: number[] = [];
  for (const v of t) if (!trips.length || v - trips[trips.length - 1] > (of ? 0.6 / seconds : 0.17)) trips.push(v);
  const out = trips.length > 1 || of ? trips : [0.18, 0.6];
  VISITS.set(id, out);
  return out;
};

export interface Hold { left: Vector3; mag: Vector3; butt: Vector3; pistol: boolean }
/** the third-person models are drawn a little smaller than the first-person ones (bake.py's TP_SCALE) */
const TP_SCALE = 0.72;
function holdOf(key: string, mesh: BufferGeometry): Hold {
  const p = (FACTS as unknown as Record<string, { points: Record<string, number[]> }>)[key].points;
  const g = p.gripR, at = (q: number[]) => new Vector3(-(q[0] - g[0]) * TP_SCALE, (q[1] - g[1]) * TP_SCALE, -(q[2] - g[2]) * TP_SCALE);
  const left = at(p.gripL);
  const mag = p.magWell ? at(p.magWell) : left.clone();
  mag.y -= 0.05;
  // the stock's end: the middle of the last few centimetres at the back
  const v = mesh.attributes.position; let z = Infinity, lo = Infinity, hi = -Infinity;
  for (let i = 0; i < v.count; i++) z = Math.min(z, v.getZ(i));
  for (let i = 0; i < v.count; i++) if (v.getZ(i) < z + 0.026) { lo = Math.min(lo, v.getY(i)); hi = Math.max(hi, v.getY(i)); }
  return { left, mag, butt: new Vector3(0, (lo + hi) / 2, z), pistol: p.gripL[2] > 0 };
}

// ---------------------------------------------------------------- one agent on screen

const enum A {
  Idle, Walk, Jog, Sprint, Jump,
  AimN, Hit,
  Death, Kneel, CrouchIdle, CrouchFwd,
  N,
}
const CLIP_OF: [A, string, 'lower' | 'upper' | 'full', boolean][] = [
  [A.Idle, 'Idle_Loop', 'lower', true], [A.Walk, 'Walk_Loop', 'lower', true], [A.Jog, 'Jog_Fwd_Loop', 'lower', true],
  [A.Sprint, 'Sprint_Loop', 'lower', true], [A.Jump, 'Jump_Loop', 'lower', true],
  [A.AimN, 'Pistol_Aim_Neutral', 'upper', true], [A.Hit, 'Hit_Chest', 'upper', false],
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

/** everywhere a body can reach from where it stands, lying down or with an arm up (so whoever is behind you isn't drawn) */
const REACH = new Sphere(new Vector3(0, 1, 0), 2.1);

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
  private readonly fingers: Fingers;
  /** the bones hold() moves, from the pelvis up */
  private readonly held: Bone[] = [];
  private mixed: Quaternion[] = [];
  private gunKind = -1;
  private grips: Grips | null = null;
  private dead = false;
  private skin: SkinnedMesh | null = null;
  private fresh = 4;
  /** the match's own level of detail (none in the lobby, which is always at full) */
  private near: BufferGeometry | null = null;
  private away = false;
  /** where in a pair of steps it is, 0..1: every leg cycle runs on this one clock, so a walk turns into a run without the feet crossing */
  private gait = 0;
  private readonly loose: Loose[] = [];
  /** how hard the shot that ended it was: a heavier one drops it faster */
  weight = 1;
  private kick = 0;

  /** the full figure, at once or when its file is in */
  private sharpen(): void {
    const put = () => { const g = this.lib.full[this.agent]; if (g && this.skin) this.skin.geometry = g; return !!g; };
    if (!put()) void this.lib.sharpen(this.agent).then(put);
  }

  /** close: seen from near (the lobby), so at full detail */
  constructor(readonly lib: AgentLib, readonly agent: number, rim: number, rimColor: number, close = false) {
    // a negative rim colour: each agent's own accent colour (the lobby), lifted toward white, as a soft light; in a match, a thin line
    const line = rimColor >= 0;
    if (rimColor < 0) { const g = AGENTS[agent].pal.glow; rimColor = (((((g >> 16) & 255) + 255 * 2) / 3) << 16) | (((((g >> 8) & 255) + 255 * 2) / 3) << 8) | ((((g & 255) + 255 * 2) / 3) | 0); }
    this.model = cloneSkinned(lib.templates[agent]);
    this.mat = characterMaterial({ rim, rimColor, line, glow: 1.7, air: true });
    this.fingers = new Fingers(this.model);
    this.air = airOf(this.mat);
    this.mat.vertexColors = true;
    this.model.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh) { (o as SkinnedMesh).material = this.mat; o.frustumCulled = false; (o as SkinnedMesh).boundingSphere = REACH.clone(); this.skin = o as SkinnedMesh; if (!close) this.near = (o as SkinnedMesh).geometry; }
    });
    for (const n of ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r']) {
      const b = this.model.getObjectByName(n);
      if (!b) throw new Error('no bone ' + n);
      this.held.push(b as Bone);
    }
    this.mixed = this.held.map((b) => b.quaternion.clone());
    if (close) this.sharpen();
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
    this.w[A.Idle] = 1; this.w[A.AimN] = 1;
    // coat tails and the like: bones that only this code moves
    this.model.traverse((o) => {
      const m = /^(tail|scarf|braid|plume)_(\w)$/.exec(o.name), at = (n: string) => this.model.getObjectByName(n) as Bone;
      if (m) this.loose.push({ bone: o as Bone, tip: at(o.name + '2'), hang: HANGS[m[1]], thigh: m[1] === 'tail' ? at('thigh_' + m[2]) : null, knee: at('calf_' + m[2]), a: 0, a2: 0 });
    });
    // the gun: flat-shaded (its low-poly faces read as machined), same light and rim as the body
    this.gunMat = characterMaterial({ rim, rimColor, line, glow: 1.7, air: true });
    this.gunAir = airOf(this.gunMat);
    this.gunMat.vertexColors = true;
    this.gunMat.flatShading = true;
    this.gun = new Mesh(lib.guns[0], this.gunMat);
    this.gun.frustumCulled = false;
    this.gun.matrixAutoUpdate = false;
    this.gun.matrix.copy(GUN_IN_HAND);
    // an agent that isn't shown or hasn't moved costs nothing: its joints stay as they were
    const join = this.root.updateMatrixWorld;
    this.root.updateMatrixWorld = (force) => { if (this.root.visible && !this.resting) join.call(this.root, force); };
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

  /** the lobby: the gun in full detail, in place of the small one, once its file is here */
  poses(numbers: boolean): void { if (this.skin) posesAsNumbers(this.mat, numbers ? this.skin.skeleton : null); }
  private real: HeldGun | null = null;
  give(g: HeldGun): void { this.real = g; this.gun.parent!.add(g.root); }
  showGun(kind: number, visible: boolean, finish: number): void {
    this.setGun(kind);
    const h = this.real;
    if (h && kind >= 0) h.show(kind, finish, this.gun.matrix, TP_SCALE);
    this.gun.visible = visible && !h?.ready;
    if (h) h.root.visible = visible && h.ready;
  }

  setGun(kind: number): void {
    if (kind === this.gunKind) return;
    if (this.gunKind >= 0) this.raise = 1;
    this.gunKind = kind;
    this.gun.geometry = this.lib.guns[Math.max(0, Math.min(this.lib.guns.length - 1, kind))];
    this.grips = this.lib.grips[this.agent]?.[kind] ?? null;
    if (this.grips) { const r = this.grips.r, back = r.turn.clone().invert(); this.gun.matrix.compose(r.at.clone().negate().applyQuaternion(back), back, new Vector3(SIZE, SIZE, SIZE)); } else this.gun.matrix.copy(GUN_IN_HAND);
    this.gun.matrixWorldNeedsUpdate = true;
  }

  /** speed m/s along the ground; legYaw: legs relative to aim; pitch: aim pitch (rad); step 0..1: the feet are turning on the spot */
  update(dt: number, a: Actor, speed: number, dir: number, legYaw: number, step: number, hit: boolean): void {
    // drawn wherever it is for its first frames, so that it reaches the graphics chip before it matters; then only in view
    if (this.fresh > 0 && this.skin && this.near) (this.skin as SkinnedMesh).geometry = this.fresh > 2 ? this.lib.far[this.agent] : this.near;
    if (this.fresh > 0 && --this.fresh === 0) { if (this.skin) this.skin.frustumCulled = true; this.gun.frustumCulled = true; }
    const T = this.T; T.fill(0);
    const alive = a.alive;
    if (!alive) {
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
          // how far one pair of steps carries it, by which cycles are playing: the feet stay where they are put
          const L = this.lib.legs[this.agent], w = T;
          const on = w[A.Walk] + w[A.Jog] + w[A.Sprint] + w[A.CrouchFwd];
          if (on > 0.01) {
            const far = (L * (GAIT.walk.far * w[A.Walk] + GAIT.jog.far * w[A.Jog] + GAIT.sprint.far * w[A.Sprint] + GAIT.crouch.far * w[A.CrouchFwd])) / on;
            this.gait = (this.gait + dir * dt * Math.min(1.75, s / far) + 1) % 1;
          }
          for (const [k, g] of GAITS) { const c2 = this.act[k]; c2.timeScale = 0; c2.time = ((this.gait + g.lead) % 1) * c2.getClip().duration; }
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
    const want = alive && !a.acting ? 1 : 0;
    this.grip += (want - this.grip) * (alive ? ease : 1);
    if (this.grip > 0.01 && alive) this.hold(dt, a, speed, -legYaw);
    if (this.loose.length) this.swing(dt, a, a.s.yaw + Math.PI + legYaw);
    this.kick *= Math.exp(-dt * 16);
  }

  /**
   * Coat tails, scarves, braids: each hangs from its bone and trails a little behind a run. It eases to where
   * it should be and stays there: no bounce, no flutter, and a leg going back only ever moves it gently aside.
   */
  private swing(dt: number, a: Actor, yaw: number): void {
    const h = Math.min(dt, 1 / 20), v = a.s.vel, sy = Math.sin(yaw), cy = Math.cos(yaw);
    const ahead = v.x * sy + v.z * cy, k = 1 - Math.exp(-h * 7), k2 = 1 - Math.exp(-h * 5);
    F2.setFromAxisAngle(UP, yaw);
    for (const l of this.loose) {
      const g = l.hang;
      let to = Math.max(g.least, Math.min(g.far, ahead * g.drag));
      if (l.thigh) {
        l.thigh.updateWorldMatrix(true, false); place(l.knee);
        SA.setFromMatrixPosition(l.knee.matrixWorld).sub(SB.setFromMatrixPosition(l.thigh.matrixWorld));
        to = Math.max(to, Math.min(0.9, Math.atan2(-(SA.x * sy + SA.z * cy), Math.max(0.05, -SA.y)) * 0.8));
      } else l.bone.parent!.updateWorldMatrix(true, false);
      l.a += (to - l.a) * k; l.a2 += (l.a * 0.55 - l.a2) * k2;
      worldQ(l.bone.parent!, q3);
      if (a.alive) l.bone.quaternion.copy(q3.invert().multiply(q1.setFromAxisAngle(X, l.a).premultiply(F2)));
      l.tip.quaternion.copy(q2.setFromAxisAngle(X, l.a2 - l.a * 0.55));
    }
  }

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

  /** not moved this frame, so its joints need no working out either */
  resting = false;
  /** past its first frames, which it is always drawn for */
  get settled(): boolean { return this.fresh === 0; }

  at(t: number): void { this.t = t; }
  /** how far off it is, in units of the distance where fewer triangles will do */
  distance(d: number): void {
    const away = this.away ? d > 0.9 : d > 1;
    if (away === this.away || this.fresh > 0 || !this.near || !this.skin) return;
    this.away = away;
    (this.skin as SkinnedMesh).geometry = away ? this.lib.far[this.agent] : this.near;
  }

  shot(): void { this.kick = Math.min(1.4, this.kick + 1); this.sinceShot = 0; }

  /** the lobby: the gun carried low across the body instead of aimed */
  relaxed = false;
  /** 1 for whoever stands in front, turned a little from the camera with the face brought back to it */
  front = 0;
  private grip = 1;
  private sinceShot = 9;
  private run = 0;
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
    // only a sprint lowers the gun: a run keeps it up, and the two speeds are far enough apart that it never flickers between them
    const running = !this.relaxed && speed > (this.run > 0.5 ? 6.25 : 6.55) && this.sinceShot > 0.35 && a.w.reloadT <= 0 ? 1 : 0;
    this.run += (running - this.run) * e6;
    this.raise *= Math.exp(-dt * 9);
    this.stride = this.gait * Math.PI * 2;
    const rel = a.w.reloadT > 0 && a.w.reloadTotal > 0 ? 1 - a.w.reloadT / a.w.reloadTotal : -1;
    const tip = rel >= 0 ? smooth(rel, 0, 0.16) * (1 - smooth(rel, 0.84, 1)) : 0;
    const low = this.relaxed ? 1 : this.run;
    const aim = mixPose(P0, g.pistol ? PISTOL : RIFLE, g.pistol ? PISTOL_LOW : RUN, low);
    if (this.relaxed) { Object.assign(P0, manner(this.agent, this.t)); P0.x -= 0.01; P0.z += 0.02; P0.nod += 0.06; if (g.pistol) sidearm(P0); P0.look = P0.look - AGENTS[this.agent].turn * this.front; } else P0.look = 0;
    const pitch = a.s.pitch * (1 - (this.relaxed ? 1 : low * 0.8)), lean = a.s.lean;
    // breathing, the step, and the shot's push into the shoulder
    const sway = Math.min(1, speed / 6), bx = Math.sin(this.stride) * 0.008 * sway, by = Math.sin(this.t * 1.7) * 0.003 + Math.abs(Math.cos(this.stride)) * 0.008 * sway;

    pelvis.updateWorldMatrix(true, false);
    const yaw = a.s.yaw + Math.PI;
    F.setFromAxisAngle(UP, yaw);
    // the spine: back from the legs to the aim, turned side-on to the gun, bent with the view and leaned for a peek
    qBack.setFromAxisAngle(UP, (turnBack + aim.twist) / 3);
    AX.set(1, 0, 0).applyQuaternion(F); qPitch.setFromAxisAngle(AX, -pitch * 0.18 - this.kick * 0.018 + aim.lean / 3);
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
    if (aim.look) qn.premultiply(q1.setFromAxisAngle(UP, aim.look));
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
    // aimed, the stock's end sits in the shoulder, wherever the body has taken it
    if (!g.pistol && low < 0.999) {
      V2.set(POCKET.x + bx, POCKET.y + by - tip * 0.05 - this.raise * 0.18, POCKET.z - k * 0.028 - tip * 0.03).applyQuaternion(q1.setFromAxisAngle(X, -pitch)).applyQuaternion(F).multiplyScalar(sc)
        .add(V1.setFromMatrixPosition(uaR.matrixWorld)).sub(V1.copy(g.butt).multiplyScalar(SIZE * sc).applyQuaternion(qGun));
      at.lerp(V2, 1 - low);
    }
    // at rest a long gun's stock is tucked against the body, wherever the body has gone
    const st = this.relaxed && !g.pistol ? MANNERS[this.agent % MANNERS.length] : null;
    if (st?.stock) {
      V2.set(st.stock[0] + aim.x - st.rest.x + 0.01, st.stock[1] + aim.y - st.rest.y, st.stock[2] + aim.z - st.rest.z - 0.02).applyQuaternion(F).multiplyScalar(sc)
        .add(V1.setFromMatrixPosition(uaR.matrixWorld)).sub(V1.copy(g.butt).multiplyScalar(SIZE * sc).applyQuaternion(qGun));
      at.copy(V2);
    }
    // right hand on the grip
    const fit = this.grips;
    if (fit) { qh.copy(qGun).multiply(fit.r.turn); hp.copy(fit.r.at).multiplyScalar(sc).applyQuaternion(qGun).add(at); }
    else { qh.copy(qGun).multiply(RIGHT_HAND); hp.copy(HAND_R).multiplyScalar(-sc).applyQuaternion(qh).add(at); }
    PO.set(-0.75 - this.run * 0.2, -1, -0.3).applyQuaternion(F);
    this.shrug(clR, uaR, laR, hp, (g.pistol ? (fit ? 0.12 : 0.36) : 0.1) * this.grip);
    this.arm(clR, uaR, laR, haR, hp, qh, PO);
    // left hand on the handguard (or around the pistol's grip); in a reload down to the belt and back with a magazine
    const L = V1.copy(g.left).multiplyScalar(SIZE);
    if (rel >= 0) {
      // in step with your own hands' reload of the same gun: at the magazine when it comes out and goes in, at the belt in between
      const when = visits(this.gunKind, a.w.shellsOf, a.w.reloadEmpty, a.w.reloadTotal), n = when.length - 1;
      const toMag = smooth(rel, when[0] - 0.13, when[0] - 0.01) * (1 - smooth(rel, when[n] + 0.03, when[n] + 0.17));
      let toBelt = 0;
      for (let i = 0; i < n; i++) { const d = when[i + 1] - when[i]; toBelt = Math.max(toBelt, smooth(rel, when[i] + d * 0.08, when[i] + d * 0.4) * (1 - smooth(rel, when[i] + d * 0.6, when[i] + d * 0.94))); }
      L.lerp(V2.copy(g.mag).multiplyScalar(SIZE), toMag);
      V2.set(0.16, -0.62, 0.12).multiplyScalar(sc).applyQuaternion(F).add(N).sub(at).applyQuaternion(q1.copy(qGun).invert()).divideScalar(sc);
      L.lerp(V2, toBelt);
    }
    if (fit) { qh.copy(qGun).multiply(fit.l.turn); hp.copy(L).addScaledVector(g.left, -SIZE).add(fit.l.at); }
    else {
      qh.copy(qGun).multiply(g.pistol ? LEFT_CUP : LEFT_HAND);
      hp.copy(g.pistol ? CUP_L : HAND_L).multiplyScalar(-1).applyQuaternion(g.pistol ? LEFT_CUP : LEFT_HAND).add(L);
      if (!g.pistol) hp.y -= UNDER;
    }
    hp.multiplyScalar(sc).applyQuaternion(qGun).add(at);
    PO.set(0.5 + this.run * 0.2, -1, 0).applyQuaternion(F);
    this.shrug(clL, uaL, laL, hp, (fit && g.pistol ? 0.14 : 0.3) * this.grip);
    this.arm(clL, uaL, laL, haL, hp, qh, PO);
    if (fit) this.fingers.fit(fit, this.grip); else this.fingers.close(g.pistol, this.grip);
  }

  /** A shoulder goes some of the way (k) with an arm that reaches out, as a real one does. */
  private shrug(cl: Bone, ua: Bone, la: Bone, p: Vector3, k: number): void {
    const A = SA.setFromMatrixPosition(cl.matrixWorld), v = SB.setFromMatrixPosition(ua.matrixWorld).sub(A), n = v.length();
    const to = SC.copy(p).sub(A).normalize().multiplyScalar(n * k).addScaledVector(v, 1 - k).normalize();
    worldQ(cl, q1).premultiply(q2.setFromUnitVectors(v.normalize(), to));
    worldQ(cl.parent!, q3);
    cl.quaternion.copy(q3.invert().multiply(q1));
    place(cl); place(ua); place(la);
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

/** how a loose part hangs: how far a run lifts it (drag, far) and the least it stands off the body (radians) */
interface Hang { drag: number; far: number; least: number }
const HANGS: Record<string, Hang> = {
  tail: { drag: 0.05, far: 0.42, least: 0 }, scarf: { drag: 0.08, far: 0.6, least: 0.1 },
  braid: { drag: 0.05, far: 0.4, least: 0.04 }, plume: { drag: 0.05, far: 0.45, least: 0.05 },
};
interface Loose { bone: Bone; tip: Bone; hang: Hang; thigh: Bone | null; knee: Bone; a: number; a2: number }

interface Pose { x: number; y: number; z: number; pitch: number; yaw: number; roll: number; twist: number; nod: number; tilt: number; look: number; lean: number }
/** the gun's grip measured from the base of the neck (metres), and how it and the body are turned (radians) */
const RIFLE: Pose = { x: -0.075, y: -0.06, z: 0.23, pitch: 0, yaw: 0, roll: 0, twist: -0.62, nod: 0.1, tilt: -0.24, look: 0, lean: 0.1 };
const PISTOL: Pose = { x: -0.055, y: -0.045, z: 0.375, pitch: 0, yaw: 0, roll: 0, twist: -0.05, nod: 0.05, tilt: -0.03, look: 0, lean: 0.08 };
const RUN: Pose = { x: -0.13, y: -0.27, z: 0.24, pitch: 0.3, yaw: 0.95, roll: 0.1, twist: -0.1, nod: 0, tilt: 0, look: 0, lean: 0 };
const PISTOL_LOW: Pose = { x: -0.1, y: -0.32, z: 0.3, pitch: -0.9, yaw: 0.35, roll: 0, twist: -0.1, nod: 0, tilt: 0, look: 0, lean: 0 };
/** where the stock's end sits when a long gun is aimed, from the right shoulder joint (metres) */
const POCKET = new Vector3(0.035, 0.028, 0.085);
/**
 * The lobby: each agent rests with a gun in both hands in a manner of their own, and now and then does something
 * with it. A move is the pose it goes to (only what differs from the rest), when in the round it starts to go
 * there, is there, starts back and is back (seconds). look: the head turned to its left (radians, from facing you).
 */
interface Move { at: [number, number, number, number]; to: Partial<Pose>; sway?: [keyof Pose, number, number] }
/** stock: where the end of a long gun's stock rests, from the right shoulder joint (metres) */
interface Manner { stock?: [number, number, number]; rest: Pose; round: number; breath: number; moves: Move[] }
export const MANNERS: Manner[] = [
  // Riff: the gun slung low like a guitar, neck up. Nods along, then leans into a solo.
  { stock: [0.045, -0.215, 0.075], rest: { x: -0.17, y: -0.41, z: 0.2, pitch: 0.52, yaw: 0.78, roll: -0.12, twist: -0.3, nod: 0, tilt: 0.1, look: 0, lean: 0 }, round: 12, breath: 0.004, moves: [
    { at: [1.2, 1.8, 5.2, 5.8], to: { nod: 0.1 }, sway: ['tilt', 0.12, 0.9] },
    { at: [6.6, 7.4, 10, 10.8], to: { y: -0.38, pitch: 0.74, roll: -0.24, nod: -0.16, tilt: 0.18, lean: -0.08 } } ] },
  // Tiffin: reads the map on his arm, then looks up for the turning.
  { stock: [-0.008, -0.045, 0.14], rest: { x: -0.17, y: -0.34, z: 0.22, pitch: -0.52, yaw: 0.42, roll: 0.06, twist: -0.4, nod: -0.02, tilt: 0, look: 0, lean: 0 }, round: 13, breath: 0.006, moves: [
    { at: [1.6, 2.3, 5.4, 6.2], to: { nod: 0.28, look: 0.4, y: -0.32, pitch: -0.34, yaw: 0.5 } },
    { at: [7.6, 8.2, 9.8, 10.6], to: { look: -0.5, nod: -0.1 } } ] },
  // Drizzle: muzzle to the ground, out of the wet. Holds still, then looks up to see if it's stopped.
  { stock: [0, -0.055, 0.115], rest: { x: -0.17, y: -0.36, z: 0.2, pitch: -0.62, yaw: 0.5, roll: 0.08, twist: -0.36, nod: 0, tilt: -0.06, look: 0, lean: 0 }, round: 14, breath: 0.004, moves: [
    { at: [1.8, 2.8, 5.4, 6.4], to: { nod: -0.24, look: 0.12, tilt: 0.04 } },
    { at: [8.2, 8.8, 10.4, 11.2], to: { look: -0.5, nod: 0.08, twist: -0.28 } } ] },
  // Nilnil: square on his line. Shifts his weight, never quite still.
  { stock: [-0.03, -0.235, 0.115], rest: { x: -0.17, y: -0.36, z: 0.2, pitch: 0.1, yaw: 0.95, roll: 0.1, twist: -0.18, nod: -0.05, tilt: 0, look: 0, lean: 0 }, round: 12, breath: 0.006, moves: [
    { at: [1.0, 1.6, 5.0, 5.6], to: { lean: 0.07, nod: 0.02 }, sway: ['tilt', 0.07, 0.8] },
    { at: [7.4, 8.0, 9.6, 10.2], to: { look: 0.55, nod: -0.02, twist: -0.05 } } ] },
  // Hustle: one arm up, gun to the lights. Points it at the sky on the beat.
  { stock: [-0.02, -0.3, 0.12], rest: { x: -0.17, y: -0.36, z: 0.2, pitch: 0.8, yaw: 1.0, roll: -0.1, twist: -0.16, nod: -0.08, tilt: -0.1, look: 0, lean: 0 }, round: 10, breath: 0.004, moves: [
    { at: [1.0, 1.5, 4.6, 5.2], to: { nod: 0.04 }, sway: ['tilt', 0.14, 1.0] },
    { at: [6.2, 6.7, 8.4, 9.0], to: { pitch: 1.0, y: -0.33, look: 0.3, lean: -0.06 } } ] },
  // Floatie: easy across the chest. Scans the water, one end to the other.
  { stock: [-0.02, -0.15, 0.13], rest: { x: -0.17, y: -0.36, z: 0.2, pitch: 0.34, yaw: 0.86, roll: 0, twist: -0.24, nod: -0.02, tilt: 0.08, look: 0, lean: 0 }, round: 15, breath: 0.006, moves: [
    { at: [1.6, 3.0, 4.4, 5.4], to: { look: 0.6, nod: -0.06 } },
    { at: [5.6, 7.0, 9.0, 10.2], to: { look: -0.55, nod: -0.06, twist: -0.36 } } ] },
  // Shutter: low and ready. Finds her frame, tilts, and holds it.
  { stock: [0.01, -0.03, 0.105], rest: { x: -0.17, y: -0.36, z: 0.2, pitch: -0.3, yaw: 0.46, roll: 0.05, twist: -0.42, nod: 0.05, tilt: -0.08, look: 0, lean: 0 }, round: 13, breath: 0.004, moves: [
    { at: [1.8, 2.4, 5.0, 5.8], to: { tilt: 0.24, nod: -0.05, lean: 0.06 } },
    { at: [7.4, 8.0, 9.8, 10.6], to: { look: 0.45, tilt: -0.2, nod: -0.02 } } ] },
  // B4: planted, humming. Leans over now and then to see what got stuck.
  { stock: [-0.05, -0.18, 0.165], rest: { x: -0.17, y: -0.36, z: 0.2, pitch: -0.16, yaw: 0.92, roll: 0.12, twist: -0.16, nod: 0, tilt: 0, look: 0, lean: 0 }, round: 16, breath: 0.003, moves: [
    { at: [2.4, 3.6, 6.0, 7.2], to: { nod: 0.3, lean: 0.05, look: 0.06 } },
    { at: [9.4, 9.8, 10.6, 11.0], to: { tilt: 0.16, look: -0.2 } } ] },
];
/** the same manner with a pistol: both hands on a short grip can't reach out to the side, so it sits closer to the middle */
function sidearm(p: Pose): void { p.yaw *= 0.45; p.x = p.x * 0.6 - 0.01; p.z += 0.06; p.roll *= 0.6; p.pitch = p.pitch * 0.7 - 0.12; }
const PM: Pose = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, twist: 0, nod: 0, tilt: 0, look: 0, lean: 0 };
/** how agent n holds its gun t seconds into the lobby */
export function manner(n: number, t: number): Pose {
  const m = MANNERS[n % MANNERS.length], u = t % m.round;
  Object.assign(PM, m.rest); PM.look = 0;
  PM.y += Math.sin(t * 1.55) * m.breath; PM.pitch += Math.sin(t * 1.55 - 0.6) * m.breath * 3;
  PM.look += Math.sin(t * 0.43) * 0.05; PM.twist += Math.sin(t * 0.31 + 1) * 0.025;
  for (const v of m.moves) {
    const k = smooth(u, v.at[0], v.at[1]) * (1 - smooth(u, v.at[2], v.at[3]));
    if (k <= 0) continue;
    for (const q of Object.keys(v.to) as (keyof Pose)[]) PM[q] = PM[q] + (v.to[q]! - PM[q]) * k;
    if (v.sway) PM[v.sway[0]] = PM[v.sway[0]] + Math.sin((u - v.at[0]) * (2 * Math.PI) / v.sway[2]) * v.sway[1] * k;
  }
  return PM;
}
/** the leg cycles: how far a pair of steps goes for a leg one metre long, and where in the cycle the left foot is furthest ahead */
const GAIT = { walk: { far: 1.45, lead: 0.025 }, jog: { far: 6.08, lead: 0.882 }, sprint: { far: 6.4, lead: 0.899 }, crouch: { far: 1.64, lead: 0.025 } };
const GAITS: [A, { far: number; lead: number }][] = [[A.Walk, GAIT.walk], [A.Jog, GAIT.jog], [A.Sprint, GAIT.sprint], [A.CrouchFwd, GAIT.crouch]];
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
const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
const RIGHT_HAND = handTurn(new Vector3(0.12, -0.18, 1), new Vector3(0, 1, 0.18));
const LEFT_HAND = handTurn(new Vector3(-0.62, 0.1, 0.62), new Vector3(0.55, 0.62, 0.55));
const LEFT_CUP = handTurn(new Vector3(-0.35, -0.12, 1), new Vector3(0.25, 1, 0.15));
/** from each wrist to the middle of what its fingers close on, in the hand's own space */
const HAND_R = new Vector3(-0.034, 0.082, 0.012), HAND_L = new Vector3(0.042, 0.08, -0.004), CUP_L = new Vector3(0.04, 0.078, 0.01);
/** how far below the handguard's middle the left hand sits */
const UNDER = 0.016;
/** a gun in an agent's hands, beside its small third-person model */
const SIZE = 0.84 / TP_SCALE;
/** the gun as a child of the right hand */
const GUN_IN_HAND = new Matrix4().compose(HAND_R, RIGHT_HAND.clone().invert(), new Vector3(SIZE, SIZE, SIZE));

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
  /** hands each of them a gun in full detail (the lobby) */
  armourer: (() => HeldGun) | null = null;
  /** the lobby: which finish person i's gun wears (yours by default, the friends' set by the room) */
  finish: (i: number, gun: number) => number = (i, gun) => (i === 1 ? finishOf(gun) : 0);
  /** and lit like a stage: always in the sun, and this much brighter than the street round them */
  lamps = 1.35;

  setLibrary(lib: AgentLib): void { this.lib = lib; }
  get ready(): boolean { return this.lib !== null; }
  /** every agent's full figure, one after the other (the agents page is open) */
  async sharpenAll(): Promise<void> { for (let i = 0; i < AGENTS.length && this.lib; i++) await this.lib.sharpen(i); }

  /** the agent actor i plays */
  agentOf(i: number, look = -1): number { return look >= 0 ? look % AGENTS.length : this.pin ? this.pin(i) : (i * 3 + this.seed) % AGENTS.length; }
  /** fixes who plays whom (the menu squad: your agent in front) */
  pin: ((i: number) => number) | null = null;

  /** how their poses reach the graphics chip (posesAsNumbers in charMat.ts) */
  private numbers = false;
  poses(numbers: boolean): void { this.numbers = numbers; for (const a of this.agents) a?.poses(numbers); }

  /** the figure actor i is drawn as (tests) */
  figure(i: number): Agent | null { return this.agents[i]; }

  /** the lobby's agents, so many seconds into their round (tests) */
  skipTo(t: number): void { for (const a of this.agents) a?.at(t); }
  /** where it is all seen from: the eye, the way it looks, half the picture's corner-to-corner angle, and how far off a sparser figure looks the same (a scope brings it nearer) */
  private seen: { eye: Vector3; ahead: Vector3; half: number; reach: number } | null = null;
  /** time that an agent out of sight has not been moved through yet, and for how many frames */
  private readonly owed = new Float32Array(MAXA);
  private readonly waited = new Uint8Array(MAXA);
  from(cam: PerspectiveCamera): void {
    const v = this.seen ??= { eye: new Vector3(), ahead: new Vector3(), half: 0, reach: 0 }, t = Math.tan((cam.fov * Math.PI) / 360);
    v.eye.copy(cam.position); v.ahead.set(0, 0, -1).applyQuaternion(cam.quaternion);
    v.half = Math.atan(t * Math.hypot(1, cam.aspect)); v.reach = 30 * Math.max(1, 0.55 / t);
  }
  /** whether any of a body standing here could be in the picture */
  private inSight(x: number, y: number, z: number): boolean {
    const v = this.seen;
    if (!v) return true;
    const dx = x - v.eye.x, dy = y + 1 - v.eye.y, dz = z - v.eye.z, d = Math.hypot(dx, dy, dz);
    return d < 4 || Math.acos(Math.max(-1, Math.min(1, (dx * v.ahead.x + dy * v.ahead.y + dz * v.ahead.z) / d))) < v.half + Math.asin(2.1 / d) + 0.1;
  }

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

  /** One agent, visible, for shader warm-up: they all share a shader. */
  warm(fn: () => void): void {
    if (!this.lib) return;
    const t = new Agent(this.lib, 0, this.rim, this.rimColor, this.relaxed);
    t.poses(this.numbers);
    this.mesh.add(t.root);
    fn();
    this.mesh.remove(t.root);
  }

  update(actors: readonly Actor[], alpha: number, tick: number, now: number, pick: (a: Actor) => boolean = () => true): void {
    // never backwards: a fall played backwards ends standing up, and stays there
    const dt = this.lastNow ? Math.max(0, Math.min(0.1, (now - this.lastNow) / 1000)) : 0;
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
        ag.relaxed = this.relaxed; ag.poses(this.numbers);
        if (this.armourer) ag.give(this.armourer());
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
        rel = Math.max(-1.1, Math.min(1.1, rel));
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
      if (this.seen) ag.distance(Math.hypot(x - this.seen.eye.x, z - this.seen.eye.z) / this.seen.reach);
      if (this.relaxed) ag.front = i === 1 ? 1 : 0;
      // the gun it dropped is on the floor, so not in its hand as well
      ag.showGun(a.w.current, a.alive || a.w.slot !== Slot.Rifle || a.w.has(Slot.Rifle), this.relaxed ? this.finish(i, a.w.current) : 0);
      if (a.lastShotTick !== this.lastShot[i]) { if (this.lastShot[i] >= 0 && a.lastShotTick > 0) ag.shot(); this.lastShot[i] = a.lastShotTick; }
      // out of the picture, its limbs move every fourth frame; the frame it comes into view it stands as it should
      this.owed[i] += dt;
      ag.resting = ag.settled && ++this.waited[i] < 4 && !this.inSight(x, y, z);
      if (!ag.resting) {
        ag.update(Math.min(0.1, this.owed[i]), a, speed, dir, this.legYaw[i], step, this.hitPending[i] === 1);
        this.hitPending[i] = 0; this.owed[i] = 0; this.waited[i] = 0;
      }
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
