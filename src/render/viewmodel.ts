import {
  Color, CylinderGeometry, DirectionalLight, DynamicDrawUsage, Euler,
  Group, HemisphereLight, InstancedMesh, Matrix4, MeshStandardMaterial,
  Object3D, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer,
} from 'three';
import { CATALOG } from '../arsenal/catalog';
import { Action } from '../arsenal/gunFacts';
import { GUN_PARTS, gunLibrary, partMesh, type GunAsset } from './gunLibrary';
import { finishOf } from '../arsenal/finishPick';
import { gunMaterial, type GunMaterial } from './gunMaterial';
import { gunStudio } from './gunStudio';
import { airLight } from './light';
import { LOOK } from './look';
import { decalSheet } from './decalSheet';
import { sightGlass, type SightGlass, RETICLE } from './sightGlass';
import { MuzzleFlash } from './muzzleFlash';
import { FpHands } from './fpHands';
import { ReloadKit, matrixOf } from './reloadKit';
import { HOME, Player, easeFrom, gunAt, holdsOf, keep, type Holds, type ReloadNow } from './reloadPlay';
import { blend, euler, mul, slerp, POSE, type Rigid, type V3 } from './handPose';
import { elbowOf } from './forearm';
import { RELOADS, type Beat } from '../arsenal/reloads';
import type { Tuning } from '../config/tuning';

/**
 * The gun on screen. It lives in its own scene with its own fixed-FOV camera and
 * is drawn after the world with the depth buffer cleared, so it never pokes into
 * walls and looks the same whatever the world FOV is. Each gun is a body plus the parts
 * that move on their own (a magazine, an action), a few draw calls for the gun in hand,
 * plus a muzzle flash that only draws for a few frames after a shot. Reloads are told in
 * arsenal/reloads.ts and played by reloadPlay.ts; this puts them on screen.
 */

// poses: camera space position (m) and rotation (rad, x pitch, y yaw, z roll)
interface Pose {
  hipP: Vector3; hipR: Vector3; adsZ: number; /** drops the gun under the line of sight when aiming */ adsDy?: number; sprP: Vector3; sprR: Vector3;
  kick: number; kickRot: number; flashSize: number;
  /** casing size and colour */
  shell: number; shellColor: number;
  /** seconds after the shot the casing comes out (pump or bolt guns) */
  ejectAt: number;
}
/** Per-gun poses, from the arsenal table (arsenal/catalog.ts), by gun id. */
const POSES: Pose[] = CATALOG.map((g) => ({
  ...g.pose,
  hipP: new Vector3(...g.pose.hipP), hipR: new Vector3(...g.pose.hipR),
  sprP: new Vector3(...g.pose.sprP), sprR: new Vector3(...g.pose.sprR),
}));

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** parts: everything that can move on its own, by name; each turns about its pivot. top, well: the magazine's end and the mouth it goes into, drawn while it is out */
interface GunView { group: Group; model: GunAsset; action: Object3D | null; parts: Map<string, { o: Object3D; at: Vector3 }>; spare: Object3D | null; holds: Holds | null }
/** what a reload that is starting has to know: how long it takes (s), whether the gun is empty, how many rounds are missing */
export interface Loading { seconds: number; empty: boolean; need: number; /** the trigger was pulled in it: it has skipped ahead to closing the action */ cut?: boolean }

export class ViewModel {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  private readonly gun = new Group();
  readonly muzzle = new MuzzleFlash();
  private readonly flash = this.muzzle.mesh;
  /** guns by id, filled in as their files arrive (gunLibrary) */
  private readonly guns: (GunView | undefined)[] = [];
  private readonly mat: GunMaterial;
  /** the marks on the guns' skin, and the glass in their sights */
  private readonly decalMat: GunMaterial;
  private readonly glass: SightGlass;
  private readonly handMat: GunMaterial;
  private readonly renderer: WebGLRenderer;
  private compiled = false;
  private slot = 0;
  private adsW = 0;
  private adsT = 0;
  /** 0 hip to 1 aimed, eased the way the gun moves; the camera zoom follows it */
  get adsWeight(): number { return this.adsW; }
  private swayX = 0;
  private swayY = 0;
  // recoil springs: position back (m), pitch up, yaw and roll (rad); value and velocity each
  private kick = 0; private kickV = 0;
  private kickRot = 0; private kickRotV = 0;
  private kickYaw = 0; private kickYawV = 0;
  private kickRoll = 0; private kickRollV = 0;
  private kickRise = 0; private kickRiseV = 0;
  private flashGlow = 0;
  private strafeTilt = 0;
  /** seconds since the last shot, for the action cycling */
  private actT = 9;
  private ejectPending = false;
  /** shots fired with a revolver in hand, so its cylinder keeps turning */
  private cylTurns = 1;
  /** nothing in the magazine, and how far back this gun's action waits then (m) */
  private dry = false;
  private openZ = 0;
  private openOf = -1;
  /** 1 while the hands are busy with a reload */
  private workW = 0;
  private readonly load: Loading = { seconds: 2, empty: true, need: 1 };
  /** how far back a pump and the hand on it are (m) */
  private pumpZ = 0;
  private seed = 7;
  // ejected shell casings, in view space
  private readonly shells: InstancedMesh;
  private static readonly SHELLS = 10;
  private readonly shellP = new Float32Array(ViewModel.SHELLS * 3);
  private readonly shellV = new Float32Array(ViewModel.SHELLS * 3);
  private readonly shellR = new Float32Array(ViewModel.SHELLS * 2);
  private readonly shellT = new Float32Array(ViewModel.SHELLS).fill(9);
  private readonly shellS = new Float32Array(ViewModel.SHELLS).fill(1);
  private readonly shellC = new Uint32Array(ViewModel.SHELLS);
  private shellNext = 0;
  private readonly m4 = new Matrix4();
  private readonly q4 = new Quaternion();
  private readonly e4 = new Euler();
  private readonly v4 = new Vector3();
  private readonly s4 = new Vector3(1, 1, 1);
  private readonly c4 = new Color();

  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  private t = 0;
  private static readonly PLAIN: Loading = { seconds: 2, empty: true, need: 99 };
  private readonly p = new Vector3();
  private readonly r = new Vector3();
  private readonly hemi: HemisphereLight;
  private readonly sun: DirectionalLight;
  private shade = 1;
  private readonly air = new Float32Array(18);
  private readonly airC = new Color();
  private readonly airB = new Color();
  /** the player's own hands and forearms (fpHands.ts); until their file arrives the gun shows alone */
  private readonly hands: FpHands;
  /** what only a reload shows: hands that bend, loose rounds (reloadKit.ts) */
  private readonly kit: ReloadKit;
  private readonly players = new Map<string, Player>();
  /** the reload on screen: how far it was last frame (-1: none), and what it showed */
  private relU = -1;
  private relNow: ReloadNow | null = null;
  /** 1 down to 0 while a reload that was cut short lets go: the gun, hands and parts ease back instead of jumping */
  private letGo = 0;
  /** the same for a reload that skips ahead, or is followed at once by the next: 1 down to 0 while it eases out of where it was */
  private joinT = 0;
  private joinFrom: ReloadNow | null = null;
  private wasCut = false;
  /** a reload's sound is due now, with the picture it belongs to */
  onBeat: (b: Beat) => void = () => undefined;
  private readonly mG = new Matrix4();
  private readonly mP = new Matrix4();
  private readonly poseNow = new Float64Array(POSE);

  /** Gloves and sleeves in the colours of the agent you play. */
  setArms(agent: number): void { this.hands.dress(agent); }
  get armsTriangles(): number { return this.hands.ready ? this.hands.triangles : 0; }

  /** how bright the map is, 1 at noon and about 0.7 on festival night, so a white gun doesn't glow in the dark */
  private readonly mood: number;

  /** 1 in sunlight, 0 in full shadow; eased so walking through a shadow edge is smooth */
  setShade(lit: boolean, dt: number, x = 0, y = 0, z = 0): void {
    this.shade += ((lit ? 1 : 0) - this.shade) * Math.min(1, dt * 6);
    // in shade the sun only dims to a third: the arms and gun stay readable instead of turning to dark blobs
    this.sun.intensity = this.mood * 1.45 * Math.PI * (0.32 + 0.68 * this.shade);
    // the light around you colours the hands and gun: cool in a shady lane, warm by a sunlit wall
    const a = this.air;
    if (airLight(x, y, z, a)) {
      const side = (c: number) => (a[c] + a[c + 3] + a[c + 12] + a[c + 15]) / 4;
      const k = Math.min(1, dt * 5);
      const mix = (c: Color, base: number, r: number, g: number, b: number) => {
        const l = Math.max(0.02, 0.3 * r + 0.59 * g + 0.11 * b);
        this.airC.setRGB(r / l, g / l, b / l).lerp(this.airB.setHex(base), 0.4);
        c.lerp(this.airC, k);
      };
      mix(this.hemi.color, 0xdfe8f2, (a[6] + side(0)) / 2, (a[7] + side(1)) / 2, (a[8] + side(2)) / 2);
      mix(this.hemi.groundColor, 0xb59c7c, a[9], a[10], a[11]);
      this.hemi.groundColor.multiplyScalar(1 - 0.35 * k);
    }
    // the muzzle flash lights the gun for a frame or two
    this.hemi.intensity = 0.45 * Math.PI * (this.mood * (1.15 + 0.1 * this.shade) + this.flashGlow * 1.4);
    this.mat.envMapIntensity = this.decalMat.envMapIntensity = this.handMat.envMapIntensity = this.mood * (0.55 + 0.3 * this.shade) + this.flashGlow * 0.5;
  }

  /** builds the shaders of all that is here (main.ts puts its own in while the game draws through WebGPU) */
  build: () => void = () => this.renderer.compile(this.scene, this.camera);
  private compile(): void { try { this.build(); } catch { /* built on the first draw instead */ } }

  constructor(private readonly tuning: Tuning, renderer: WebGLRenderer) {
    this.camera = new PerspectiveCamera(tuning.feel.viewmodelFov, 1, 0.01, 5);
    // the world's sun and sky (look.ts), dimmed by setShade() when you stand in shadow
    this.hemi = new HemisphereLight(0xc5dcf2, 0xb59c7c, 0.45 * Math.PI);
    this.scene.add(this.hemi);
    const s = LOOK.sun, lum = 0.21 * s.r + 0.72 * s.g + 0.07 * s.b;
    this.mood = Math.min(1, 0.5 + 0.5 * lum);
    // warm white, leaning toward the map's own sun or moon
    this.sun = new DirectionalLight(new Color(0xfff0d8).lerp(new Color(s.r, s.g, s.b).multiplyScalar(1 / Math.max(s.r, s.g, s.b)), 0.35), 1.7 * Math.PI);
    this.sun.position.set(-0.45, 1, 0.6);
    this.scene.add(this.sun);

    const env = gunStudio(renderer);
    this.mat = gunMaterial(env);
    this.decalMat = gunMaterial(env, decalSheet());
    this.glass = sightGlass();
    this.renderer = renderer;
    this.handMat = gunMaterial(env);
    this.hands = new FpHands(this.handMat);
    this.scene.add(this.hands.root);
    this.kit = new ReloadKit(this.handMat, this.mat);
    this.scene.add(this.kit.root);
    // the hands first, then what a reload needs, so neither holds up the first picture
    void this.hands.load().then(() => { this.compile(); return this.kit.load(); })
      .then(() => { this.kitDue = true; for (const v of this.guns) if (v) this.dress(v); }).catch((e) => console.warn('hands', e));
    // the guns you start with arrive first; the rest come when needed (gunLibrary)
    this.want(0);
    this.gun.rotation.order = 'YXZ';

    this.flash.position.set(0, 0, -0.6);
    this.gun.add(this.flash);
    this.scene.add(this.gun);

    const sm = new MeshStandardMaterial({ roughness: 0.3, metalness: 1, envMap: env, envMapIntensity: 0.8 });
    const sg = new CylinderGeometry(0.0042, 0.0042, 0.022, 8);
    sg.rotateX(Math.PI / 2);
    this.shells = new InstancedMesh(sg, sm, ViewModel.SHELLS);
    this.shells.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < ViewModel.SHELLS; i++) this.shells.setColorAt(i, this.c4.setHex(0xd9a640));
    this.shells.frustumCulled = false;
    this.shells.count = 0;
    this.scene.add(this.shells);
  }

  /** Everything this scene can ever draw, made visible for a moment so the shaders compile at load, not on the first shot. */
  warm(fn: () => void): void {
    for (const g of this.guns) if (g) g.group.visible = true;
    this.hands.root.visible = true;
    this.flash.visible = true;
    this.shells.count = 1;
    fn();
    this.shells.count = 0;
    this.flash.visible = false;
    this.guns.forEach((g, i) => { if (g) g.group.visible = i === this.slot; });
  }

  /** Makes sure a gun's file is on its way; it appears in the hands once it has arrived. */
  want(id: number): void {
    if (this.guns[id] || id < 0 || id >= CATALOG.length) return;
    void gunLibrary.load(id).then((a) => this.attach(a)).catch(() => undefined);
  }

  /** True once the gun can be drawn (tests). */
  has(id: number): boolean { return !!this.guns[id]; }
  /** The player picked another finish: repaint the gun in hand. */
  refreshFinish(): void { this.paint(this.slot); }
  /** True when the gun in hand draws its own reticle in its sight's glass. */
  get glassKind(): string { return CATALOG[this.slot]?.sight ?? 'iron'; }
  get hasGlass(): boolean { return !!this.guns[this.slot]?.model.parts.has('lens'); }

  /** Everything on the gun in hand that depends on which gun it is and which finish it wears. */
  private paint(id: number): void {
    this.mat.setFinish(id, finishOf(id));
    this.decalMat.setFinish(id, finishOf(id));
    const s = CATALOG[id]?.sight;
    if (s && s !== 'iron' && s !== 'scope') this.glass.set(s, CATALOG[id].reticle ?? RETICLE);
  }

  /**
   * Guns that have arrived but never been drawn. One a frame is drawn far out of view, so its shape is
   * already on the GPU when you come back holding it, instead of going up on the very frame you respawn.
   */
  private readonly primeIds: number[] = [];
  private primed = -1;
  /** the reload kit has arrived and has not been on the GPU yet */
  private kitDue = false;
  /** the hands are on screen this frame (not dead, not down a scope), so what is drawn here reaches the GPU */
  drawn = true;
  private prime(): void {
    if (this.primed >= 0) {
      const v = this.guns[this.primed]; this.primed = -1;
      if (v) { v.group.position.y = 0; v.group.visible = v.model.id === this.slot; }
    }
    if (!this.drawn) return;
    if (this.kitDue) { this.kitDue = false; this.kit.prime(); return; }
    const id = this.primeIds.pop();
    if (id === undefined || id === this.slot) return;
    const v = this.guns[id]; if (!v) return;
    this.primed = id; v.group.position.y = -500; v.group.visible = true;
  }

  private attach(model: GunAsset): void {
    if (this.guns[model.id]) return;
    const group = new Group();
    const parts = new Map<string, { o: Object3D; at: Vector3 }>();
    const cover = model.parts.has('cover');
    for (const name of GUN_PARTS) {
      const part = model.parts.get(name);
      if (!part) continue;
      const { holder, mesh } = partMesh(part, name === 'lens' ? this.glass : name === 'decal' ? this.decalMat : this.mat);
      // marks go over the skin they lie on, the glass over everything seen through it
      mesh.renderOrder = name === 'lens' ? 2 : name === 'decal' ? 1 : 0;
      if (name !== 'body' && name !== 'decal' && (name !== 'lens' || cover)) {
        // a part that turns (a bolt, a cylinder) turns about its pivot
        const at = name === 'action' || name === 'rounds' ? new Vector3(...model.pivot) : new Vector3();
        mesh.position.sub(at); holder.position.copy(at);
        parts.set(name, { o: holder, at });
      }
      group.add(holder);
    }
    group.visible = model.id === this.slot;
    this.gun.add(group);
    const pts = model.points, spec = CATALOG[model.id];
    const holds = pts?.gripR && pts?.gripL ? holdsOf(pts.gripR, pts.gripL, spec.cls === 'sidearm' || model.hold === 'wrap', spec.cls === 'sidearm') : null;
    const v: GunView = this.guns[model.id] = { group, model, action: parts.get('action')?.o ?? null, parts, spare: null, holds };
    if (this.kit.ready) this.dress(v);
    if (model.id !== this.slot) this.primeIds.push(model.id);
    if (model.id === this.slot) { this.paint(model.id); this.flash.position.set(...model.muzzle); }
    if (!this.compiled) {
      // the gun shader compiles with the first gun, not on the first frame it shows
      this.compiled = true;
      this.compile();
    }
  }

  /** Works out a gun's reloads (which fingers shut on what) while nothing is happening, a few milliseconds each. */
  private dress(v: GunView): void {
    const { key, stats } = CATALOG[v.model.id], shells = RELOADS[key].length > 1;
    let wait = 0;
    for (const empty of [true, false]) for (let need = stats.mag; need > 0; need = shells ? need - 1 : 0) setTimeout(() => this.player(v, { seconds: 1, empty, need }), wait += 40);
    // a second magazine, for the guns that drop one while the hand already has the next
    const m = v.parts.get('mag');
    if (!v.spare && m && (RELOADS[key](true).parts.mag2 || RELOADS[key](false).parts.mag2)) {
      v.spare = m.o.clone(); v.spare.visible = false; v.group.add(v.spare); v.parts.set('mag2', { o: v.spare, at: new Vector3() });
    }
  }
  private player(v: GunView, l: Loading): Player | null {
    const spec = CATALOG[v.model.id], make = RELOADS[spec.key];
    if (!make || !v.holds) return null;
    // only a gun loaded shell by shell cares how many are missing
    const k = `${spec.key}|${l.empty}|${make.length > 1 ? l.need : ''}`;
    let p = this.players.get(k);
    if (!p) this.players.set(k, p = new Player(make(l.empty, l.need), v.holds));
    return p;
  }
  private wraps(v: GunView): boolean { return CATALOG[v.model.id].cls === 'sidearm' || v.model.hold === 'wrap'; }

  setAspect(aspect: number): void {
    if (this.camera.aspect !== aspect || this.camera.fov !== this.tuning.feel.viewmodelFov) {
      this.camera.aspect = aspect;
      this.camera.fov = this.tuning.feel.viewmodelFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** A shot: kick back and up, cycle the action, and show the flash for a couple of frames. */
  fire(now: number): void {
    const ps = POSES[this.slot];
    const ads = 1 - this.adsW * 0.4;
    // kicks go into stiff springs, so the gun snaps back with a little overshoot.
    // Aimed in, the gun still punches back toward the eye and the muzzle lifts inside
    // the sight picture, so every shot reads; it just settles faster.
    this.kickV += ps.kick * 34 * (1 - this.adsW * 0.35);
    this.kickRotV += ps.kickRot * 32 * (1 - this.adsW * 0.45);
    this.kickYawV += (this.rnd() - 0.5) * 1.2 * ads;
    this.kickRollV += (this.rnd() - 0.3) * 2.2 * ads;
    this.kickRiseV += ps.kickRot * 0.5 * (0.4 + this.adsW * 0.6);
    this.flashGlow = CATALOG[this.slot]?.sound.quiet ? 0.15 : 1;
    this.muzzle.fire(now, ps.flashSize * (1 - this.adsW * 0.35), () => this.rnd());
    this.actT = 0;
    this.cylTurns++;
    if (ps.shell <= 0) return;
    if (ps.ejectAt <= 0) this.eject(); else this.ejectPending = true;
  }

  /** Throws a casing out of the ejection port, to the right and up. */
  private eject(): void {
    const i = this.shellNext; this.shellNext = (i + 1) % ViewModel.SHELLS;
    const ps = POSES[this.slot];
    this.gun.updateMatrix();
    const gv = this.guns[this.slot];
    if (!gv) return;
    const v = this.v4.set(...gv.model.port).applyMatrix4(this.gun.matrix);
    this.shellP[i * 3] = v.x; this.shellP[i * 3 + 1] = v.y; this.shellP[i * 3 + 2] = v.z;
    this.shellV[i * 3] = 0.9 + this.rnd() * 0.5;
    this.shellV[i * 3 + 1] = 0.7 + this.rnd() * 0.5;
    this.shellV[i * 3 + 2] = 0.15 + this.rnd() * 0.25;
    this.shellR[i * 2] = this.rnd() * 6; this.shellR[i * 2 + 1] = 14 + this.rnd() * 10;
    this.shellT[i] = 0;
    this.shellS[i] = ps.shell;
    this.shellC[i] = ps.shellColor;
  }

  private updateShells(dt: number): void {
    let n = 0;
    for (let i = 0; i < ViewModel.SHELLS; i++) {
      if (this.shellT[i] > 0.45) continue;
      this.shellT[i] += dt;
      const o = i * 3;
      this.shellV[o + 1] -= 5.5 * dt;
      this.shellP[o] += this.shellV[o] * dt; this.shellP[o + 1] += this.shellV[o + 1] * dt; this.shellP[o + 2] += this.shellV[o + 2] * dt;
      this.shellR[i * 2] += this.shellR[i * 2 + 1] * dt;
      this.e4.set(this.shellR[i * 2], 1.2, this.shellR[i * 2] * 0.6);
      this.q4.setFromEuler(this.e4);
      const sc = this.shellS[i];
      this.m4.compose(this.v4.set(this.shellP[o], this.shellP[o + 1], this.shellP[o + 2]), this.q4, this.s4.set(sc, sc, sc));
      this.shells.setMatrixAt(n, this.m4);
      this.shells.setColorAt(n++, this.c4.setHex(this.shellC[i]));
    }
    this.s4.set(1, 1, 1);
    this.shells.count = n;
    if (n > 0) {
      this.shells.instanceMatrix.needsUpdate = true;
      if (this.shells.instanceColor) this.shells.instanceColor.needsUpdate = true;
    }
  }

  /** The action (bolt carrier, slide, pump, bolt) cycling after a shot. */
  private cycle(g: GunView, dt: number): void {
    const t = this.actT += dt;
    const ps = POSES[this.slot];
    if (this.ejectPending && t >= ps.ejectAt) { this.ejectPending = false; this.eject(); }
    const a = g.action;
    if (!a) return;
    const pv = g.model.pivot;
    let z = 0, roll = 0;
    const pulse = (len: number): number => (t < len ? Math.sin(Math.PI * t / len) : 0);
    switch (g.model.action) {
      case Action.Carrier: z = 0.024 * pulse(0.05); break;
      case Action.Slide: z = 0.03 * pulse(0.07); break;
      case Action.Pump: z = this.relU >= 0 && this.load.empty ? 0 : 0.075 * Math.sin(Math.PI * smooth(0.16, 0.62, t)); break; // (a reload from empty draws the pump back itself)
      case Action.Bolt:
        roll = 1.1 * (smooth(0.22, 0.36, t) - smooth(0.74, 0.88, t));
        z = 0.075 * (smooth(0.38, 0.52, t) - smooth(0.58, 0.72, t));
        break;
      case Action.Cylinder:
        // a revolver's cylinder steps one chamber per shot
        roll = -(2 * Math.PI / CATALOG[this.slot].stats.mag) * (this.cylTurns - 1 + smooth(0.0, 0.1, t));
        break;
    }
    // with nothing left in it the action stays open, where the reload will find it
    const open = this.dry && this.relU < 0 ? this.openZ * (1 - this.letGo) : 0;
    if (z < open) z = open;
    a.position.set(pv[0], pv[1], pv[2] + z);
    a.rotation.set(0, 0, roll);
    const rounds = g.parts.get('rounds');
    if (rounds) { rounds.o.position.copy(a.position); rounds.o.rotation.set(0, 0, roll); }
    // the support hand rides a pump
    this.pumpZ = g.model.action === Action.Pump ? z : 0;
  }

  /**
   * dt in s. lookYaw/lookPitch: view change this frame (rad), for sway.
   * bob comes from CameraFeel so the gun and the head move on the same footsteps.
   * gun: Gun id (0 rifle, 1 pistol, 2 SMG, 3 shotgun, 4 sniper).
   * reload: progress 0..1 (or -1 when not reloading); loading says what kind of reload it is.
   * dry: the magazine is empty.
   * equip: 1 when a swap just started, down to 0 when the gun is up.
   */
  update(now: number, dt: number, ads: boolean, sprintW: number, lookYaw: number, lookPitch: number,
    stepPhase: number, bobWeight: number, landDip: number, gun = 0, reload = -1, equip = 0, strafe = 0, loading: Loading = ViewModel.PLAIN, dry = false): void {
    this.t += dt;
    const slot = Math.max(0, Math.min(gun, CATALOG.length - 1));
    if (slot !== this.slot) {
      this.slot = slot;
      this.want(slot);
      for (let i = 0; i < this.guns.length; i++) { const v = this.guns[i]; if (v) v.group.visible = i === slot; }
      const now = this.guns[slot];
      if (now) { this.flash.position.set(...now.model.muzzle); this.paint(slot); }
      this.kick = this.kickRot = this.kickYaw = this.kickRoll = 0;
      this.kickV = this.kickRotV = this.kickYawV = this.kickRollV = 0; this.kickRise = this.kickRiseV = 0;
      this.actT = 9; this.ejectPending = false;
      this.relU = -1; this.letGo = 0; this.joinT = 0;
    }
    this.prime();
    const g = this.guns[slot];
    if (!g) { this.flash.visible = false; this.kit.begin(); this.kit.end(); return; }
    // what kind of reload it is was settled when it began: ammo picked up on the way doesn't change it
    if (reload >= 0 && (this.relU < 0 || this.relU > reload)) { this.load.seconds = loading.seconds; this.load.empty = loading.empty; this.load.need = Math.max(1, loading.need); }
    const cut = reload >= 0 && !!loading.cut;
    if (this.relU >= 0 && this.relNow && (cut && !this.wasCut || reload >= 0 && this.relU > reload)) {
      this.joinFrom = keep(this.relNow); this.joinT = 1;
      if (cut) this.relU = reload; // nothing it skipped is heard
    }
    this.wasCut = cut;
    const play = reload >= 0 ? this.player(g, this.load) : null;
    this.dry = dry;
    if (slot !== this.openOf) { this.openOf = slot; this.openZ = RELOADS[CATALOG[slot].key]?.(true, 1).parts.action?.[0].p?.[2] ?? 0; }
    const busy = reload >= 0 || equip > 0;
    // aim in over a fixed time on an S-curve: starts and lands softly, like a hand bringing it up
    const want = ads && !busy ? 1 : 0;
    const rate = dt / (want ? 0.17 : 0.13);
    this.adsT = want ? Math.min(1, this.adsT + rate) : Math.max(0, this.adsT - rate);
    this.adsW = this.adsT * this.adsT * (3 - 2 * this.adsT);
    // the gun comes up for a reload even on the run
    this.workW += ((reload >= 0 ? 1 : 0) - this.workW) * (1 - Math.exp(-12 * dt));
    const a = this.adsW, sp = sprintW * (1 - a) * (1 - 0.85 * this.workW);
    const ps = POSES[slot];

    // blend hip -> ads -> sprint; ADS puts the sight line on the eye
    const p = this.p.copy(ps.hipP).lerp(this.v4.set(0, -g.model.sightY + (ps.adsDy ?? 0), ps.adsZ), a).lerp(ps.sprP, sp);
    const r = this.r.copy(ps.hipR).multiplyScalar(1 - a).lerp(ps.sprR, sp);

    // reload: the gun's own move goes under everything else that moves it
    let hy = 0, hz = 0;
    let move: number[] | null = null;
    if (play) {
      move = gunAt(play.def.gun, reload); this.letGo = 0;
      // whatever happened since the last frame: a sound, a knock
      if (this.relU > reload) this.relU = -1;
      for (const b of play.def.beats) if (b.t > this.relU && b.t <= reload) {
        // (not what a long gap, like a call, has made old)
        if ((reload - b.t) * this.load.seconds < 0.3) this.onBeat(b);
        if (b.knock) { const k = b.knock; this.kickV += k[0]; this.kickRotV += k[1]; this.kickYawV += k[2] * 12; this.kickRollV += k[3] * 12; this.kickRiseV += k[4] * 10; }
      }
      this.relU = reload;
      if (this.joinT > 0) {
        this.joinT = Math.max(0, this.joinT - dt / 0.12);
        const w = this.joinT * this.joinT * (3 - 2 * this.joinT);
        move = move.map((x, i) => x + (this.joinFrom!.gun[i] - x) * w);
      }
    } else if (this.relU >= 0) {
      // over, or cut short: what is not back yet eases back
      if (this.relU < 0.97 && this.relNow) this.letGo = 1;
      this.relU = -1;
    }
    if (this.letGo > 0) {
      this.letGo = Math.max(0, this.letGo - dt / 0.16);
      const w = this.letGo * this.letGo * (3 - 2 * this.letGo);
      move = this.relNow!.gun.map((x) => x * w);
    }
    if (move) { p.x += move[0]; p.y += move[1]; p.z += move[2]; r.x += move[3]; r.y += move[4]; r.z += move[5]; }
    if (equip > 0) {
      // swap: the gun swings up from low right, rolls level and settles with a small bounce
      const e = equip * equip;
      p.y -= 0.22 * e; r.x -= 0.7 * e; p.x += 0.05 * e; r.z += 0.55 * e; r.y += 0.15 * e;
      if (equip < 0.3) r.x += 0.045 * Math.sin((equip / 0.3) * Math.PI);
      const late = smooth(0.0, 0.7, equip);
      hy -= 0.12 * late; hz += 0.06 * late;
    }
    // sway: the gun lags behind the view a little, then settles
    const sw = this.tuning.feel.viewmodelSway * (1 - a * 0.85);
    this.swayX += lookYaw * 0.5 * sw;
    this.swayY += lookPitch * 0.5 * sw;
    const lim = 0.06;
    if (this.swayX > lim) this.swayX = lim; else if (this.swayX < -lim) this.swayX = -lim;
    if (this.swayY > lim) this.swayY = lim; else if (this.swayY < -lim) this.swayY = -lim;
    const settle = Math.exp(-11 * dt);
    this.swayX *= settle; this.swayY *= settle;
    r.y += this.swayX; r.x += this.swayY;
    p.x += this.swayX * 0.06; p.y += this.swayY * 0.05;

    // walk bob, bigger than the head's, much smaller when aiming
    const bw = bobWeight * this.tuning.feel.headBob * (1 - a * 0.85);
    const ph = stepPhase * Math.PI;
    p.x += 0.011 * bw * Math.sin(ph);
    p.y += -0.013 * bw * (1 - Math.cos(2 * ph)) * 0.5 + landDip * 0.35;
    r.z += 0.03 * bw * Math.sin(ph);
    // breathing when idle
    p.y += 0.0018 * (1 - a) * Math.sin(this.t * 1.7);

    // strafe: the gun leans into the move and drifts a little the other way
    this.strafeTilt += (Math.max(-1.2, Math.min(1.2, strafe)) * (1 - a * 0.8) - this.strafeTilt) * (1 - Math.exp(-9 * dt));
    r.z -= 0.07 * this.strafeTilt; p.x -= 0.008 * this.strafeTilt;

    // recoil: stiff springs, slightly under-damped, so each shot punches and settles
    // stiff and a little under-damped, stepped in small substeps so a slow frame can't blow it up
    const K = 700, D = 34 + 14 * this.adsW;
    for (let left = Math.min(dt, 1 / 20); left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.kickV += (-K * this.kick - D * this.kickV) * h; this.kick += this.kickV * h;
      this.kickRotV += (-K * this.kickRot - D * this.kickRotV) * h; this.kickRot += this.kickRotV * h;
      this.kickYawV += (-K * this.kickYaw - D * this.kickYawV) * h; this.kickYaw += this.kickYawV * h;
      this.kickRollV += (-K * this.kickRoll - D * this.kickRollV) * h; this.kickRoll += this.kickRollV * h;
      this.kickRiseV += (-K * this.kickRise - D * this.kickRiseV) * h; this.kickRise += this.kickRiseV * h;
    }
    if (this.kick > 0.1) this.kick = 0.1;
    if (this.kickRot > 0.38) this.kickRot = 0.38;
    p.z += this.kick;
    p.y += this.kick * 0.25 + this.kickRise * 0.05;
    r.x += this.kickRot;
    r.y += this.kickYaw * 0.04;
    r.z += this.kickRoll * 0.05;
    this.flashGlow *= Math.exp(-30 * dt);
    this.cycle(g, dt);
    this.updateShells(dt);

    this.gun.position.copy(p);
    this.gun.rotation.set(r.x, r.y, r.z);
    this.muzzle.update(now);
    this.gun.updateMatrix();
    this.kit.begin();
    for (const n of ['mag', 'belt', 'handle', 'cover', 'lens']) { const q = g.parts.get(n); if (q) { q.o.visible = true; q.o.position.set(0, 0, 0); q.o.rotation.set(0, 0, 0); } }
    if (g.spare) g.spare.visible = false;
    const rounds = g.parts.get('rounds'); if (rounds) rounds.o.visible = true;
    if (play && move) {
      const m = move, base = (k: number[]): Rigid => ({ p: [p.x - m[0] + k[0], p.y - m[1] + k[1], p.z - m[2] + k[2]], q: euler([r.x - m[3] + k[3], r.y - m[4] + k[4], r.z - m[5] + k[5]]) });
      this.relNow = play.at(reload, this.load.seconds, base);
      if (this.joinT > 0) { this.relNow.gun = m; easeFrom(this.relNow, this.joinFrom!, this.joinT * this.joinT * (3 - 2 * this.joinT)); }
      this.showReload(g, this.relNow, 1);
    } else if (this.letGo > 0) this.showReload(g, this.relNow!, this.letGo * this.letGo * (3 - 2 * this.letGo));
    else this.poseArms(g, hy, hz + this.pumpZ);
    this.kit.end();
  }

  /** Puts a moment of a reload on screen. w: 1 in the middle of it, less while a reload that was cut short lets go. */
  private showReload(g: GunView, now: ReloadNow, w: number): void {
    const G = this.gun.matrix, key = CATALOG[g.model.id].key, home = HOME;
    const back = (m: Rigid, to: Rigid): Rigid => (w >= 1 ? m : { p: [to.p[0] + (m.p[0] - to.p[0]) * w, to.p[1] + (m.p[1] - to.p[1]) * w, to.p[2] + (m.p[2] - to.p[2]) * w], q: slerp(to.q, m.q, w) });
    for (const [name, m] of now.parts) {
      const part = g.parts.get(name);
      if (!part) { if (m && w >= 1 && this.kit.has(name)) this.kit.put(name, matrixOf(m, this.mP).premultiply(G)); continue; }
      // a magazine that was far away when the reload stopped is simply back; one near its place slides home
      const far = w < 1 && (!m || Math.hypot(m.p[0], m.p[1], m.p[2]) > 0.12 && (name === 'mag' || name === 'mag2'));
      if (name === 'mag2' && w < 1) { part.o.visible = false; continue; }
      part.o.visible = far || !!m;
      if (!m || far) continue;
      const t = back(m, home), o = part.o;
      // on top of the turn or slide it already has (a cylinder's last step, a slide coming to rest)
      const own = mul(t, { p: [o.position.x, o.position.y, o.position.z], q: [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w] });
      o.position.set(...own.p); o.quaternion.set(...own.q);
      if (w >= 1 && (name === 'mag' || name === 'mag2')) this.kit.put('top_' + key, matrixOf(m, this.mP).premultiply(G));
    }
    const cover = now.parts.get('cover'), lens = g.parts.get('lens');
    if (cover && lens) { const t = back(cover, home); lens.o.position.set(...t.p); lens.o.quaternion.set(...t.q); }
    if (w >= 1) {
      if (this.kit.has('well_' + key)) this.kit.put('well_' + key, G);
      for (const l of now.loose) this.kit.put(l.what, matrixOf(l.m, this.mP).premultiply(G));
    }
    if (!this.hands.ready) { this.hands.root.visible = false; return; }
    const pts = g.model.points, pistol = CATALOG[g.model.id].cls === 'sidearm', wrap = this.wraps(g), holds = g.holds!;
    const easing = (from: Float64Array, to: Float64Array): Float64Array => (w >= 1 ? to : blend(from, to, w, this.poseNow));
    // the trigger arm's elbow, back where it always is as the reload lets go
    const at = elbowOf(true, pistol), e = now.r.elbow, elbow: V3 = [at[0] + (e[0] - at[0]) * w, at[1] + (e[1] - at[1]) * w, at[2] + (e[2] - at[2]) * w];
    this.hands.begin();
    if (now.r.rest || !this.kit.ready) this.hands.right(G, pts.gripR, pistol);
    else this.hands.loose(this.kit, true, matrixOf(back(now.r.m, holds.r), this.mG).premultiply(G), easing(holds.rPose, now.r.pose), elbow, now.r.off * w);
    if (now.l.rest) this.hands.left(G, pts.gripL, wrap, pistol, 0, this.pumpZ);
    else this.hands.loose(this.kit, false, matrixOf(back(now.l.m, holds.l), this.mG).premultiply(G), easing(holds.lPose, now.l.pose), now.l.elbow, now.l.off * w);
  }

  /** Hands on the gun by its grip points, following it through every move. */
  private poseArms(g: GunView, hy: number, hz: number): void {
    const pts = g.model.points;
    if (!this.hands.ready || !pts?.gripR || !pts?.gripL) { this.hands.root.visible = false; return; }
    this.hands.hold(this.gun.matrix, pts.gripR, pts.gripL, this.wraps(g), CATALOG[this.slot].cls === 'sidearm', hy, hz);
  }
}
