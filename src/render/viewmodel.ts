import {
  AdditiveBlending, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DynamicDrawUsage, Euler,
  Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, PerspectiveCamera, PlaneGeometry, Quaternion, SRGBColorSpace, Scene, Vector3, WebGLRenderer,
} from 'three';
import { CATALOG } from '../arsenal/catalog';
import { Action } from '../arsenal/gunFacts';
import { gunLibrary, partMesh, type GunAsset } from './gunLibrary';
import { finishOf } from '../arsenal/finishPick';
import { gunMaterial, type GunMaterial } from './gunMaterial';
import { gunStudio } from './gunStudio';
import { airLight } from './light';
import { LOOK } from './look';
import { decalSheet } from './decalSheet';
import { sightGlass, type SightGlass, RETICLE } from './sightGlass';
import { FpHands } from './fpHands';
import type { Tuning } from '../config/tuning';

/** A star-shaped flash with a hot core, drawn once into a small canvas. */
function flashTexture(): CanvasTexture {
  const n = 128, cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d')!;
  const c = n / 2;
  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, 'rgba(255,255,240,1)');
  grad.addColorStop(0.18, 'rgba(255,220,140,0.9)');
  grad.addColorStop(0.45, 'rgba(255,140,40,0.25)');
  grad.addColorStop(1, 'rgba(255,100,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, n, n);
  // five spikes of uneven length
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2 + 0.3, len = c * (0.65 + 0.35 * ((k * 37) % 5) / 4);
    g.save(); g.translate(c, c); g.rotate(a);
    const sg = g.createLinearGradient(0, 0, len, 0);
    sg.addColorStop(0, 'rgba(255,235,170,0.9)'); sg.addColorStop(1, 'rgba(255,150,50,0)');
    g.fillStyle = sg;
    g.beginPath(); g.moveTo(0, -c * 0.09); g.lineTo(len, 0); g.lineTo(0, c * 0.09); g.closePath(); g.fill();
    g.restore();
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * The gun on screen. It lives in its own scene with its own fixed-FOV camera and
 * is drawn after the world with the depth buffer cleared, so it never pokes into
 * walls and looks the same whatever the world FOV is. Each gun (guns.ts) is a body
 * plus a magazine and an action that move on their own, a few draw calls for the
 * gun in hand, plus a muzzle flash that only draws for a few frames after a shot.
 */

// poses: camera space position (m) and rotation (rad, x pitch, y yaw, z roll)
interface Pose {
  hipP: Vector3; hipR: Vector3; adsZ: number; /** drops the gun under the line of sight when aiming */ adsDy?: number; sprP: Vector3; sprR: Vector3;
  kick: number; kickRot: number; flashSize: number;
  /** reload motion: 0 rifle-like tilt, 1 pistol, 2 shell by shell */
  reload: number;
  /** how far the magazine drops on reload */
  magDrop: number;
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

interface GunView { group: Group; model: GunAsset; mag: Object3D | null; action: Object3D | null; }

export class ViewModel {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  private readonly gun = new Group();
  private readonly flash: Mesh;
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
  private flashUntil = 0;
  private flashGlow = 0;
  private strafeTilt = 0;
  /** seconds since the last shot, for the action cycling */
  private actT = 9;
  private ejectPending = false;
  /** shots fired with a revolver in hand, so its cylinder keeps turning */
  private cylTurns = 1;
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
  /** how far the support hand has gone to the magazine (0 on the handguard, 1 on the mag) */
  private takeW = 0;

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
    void this.hands.load().then(() => { try { renderer.compile(this.scene, this.camera); } catch { /* compiles on first draw */ } }).catch((e) => console.warn('hands', e));
    // the guns you start with arrive first; the rest come when needed (gunLibrary)
    this.want(0);
    this.gun.rotation.order = 'YXZ';

    const fm = new MeshBasicMaterial({ map: flashTexture(), color: 0xffe2a0, transparent: true, blending: AdditiveBlending, depthWrite: false });
    this.flash = new Mesh(new PlaneGeometry(0.16, 0.16), fm);
    this.flash.position.set(0, 0, -0.6);
    this.flash.visible = false;
    this.flash.frustumCulled = false;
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

  /** True once the gun can be drawn. */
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

  private attach(model: GunAsset): void {
    if (this.guns[model.id]) return;
    const group = new Group();
    const mk = (name: string, pivot?: Vector3): Object3D | null => {
      const part = model.parts.get(name);
      if (!part) return null;
      const { holder, mesh } = partMesh(part, name === 'lens' ? this.glass : name === 'decal' ? this.decalMat : this.mat);
      // marks go over the skin they lie on, the glass over everything seen through it
      mesh.renderOrder = name === 'lens' ? 2 : name === 'decal' ? 1 : 0;
      // a part that turns (a bolt, a cylinder) turns about its pivot
      if (pivot) { mesh.position.sub(pivot); holder.position.copy(pivot); }
      group.add(holder);
      return holder;
    };
    mk('body'); mk('decal'); mk('lens');
    const mag = mk('mag');
    const action = mk('action', new Vector3(...model.pivot));
    group.visible = model.id === this.slot;
    this.gun.add(group);
    this.guns[model.id] = { group, model, mag, action };
    if (model.id === this.slot) { this.paint(model.id); this.flash.position.set(...model.muzzle); }
    if (!this.compiled) {
      // the gun shader compiles with the first gun, not on the first frame it shows
      this.compiled = true;
      try { this.renderer.compile(this.scene, this.camera); } catch { /* compiles on first draw instead */ }
    }
  }

  /** The size of the picture (px), so reticles know where its middle is. */
  setSize(w: number, h: number): void { this.glass.frame(w, h); }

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
    this.flashUntil = now + 40;
    this.flashGlow = 1;
    this.flash.rotation.z = this.rnd() * Math.PI * 2;
    const fs = ps.flashSize * (0.8 + this.rnd() * 0.5) * (1 - this.adsW * 0.35);
    this.flash.scale.set(fs, fs, fs);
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
      case Action.Pump: z = 0.075 * Math.sin(Math.PI * smooth(0.16, 0.62, t)); break;
      case Action.Bolt:
        roll = 1.1 * (smooth(0.22, 0.36, t) - smooth(0.74, 0.88, t));
        z = 0.075 * (smooth(0.38, 0.52, t) - smooth(0.58, 0.72, t));
        break;
      case Action.Cylinder:
        // a revolver's cylinder steps one chamber per shot
        roll = -(Math.PI / 3) * (this.cylTurns - 1 + smooth(0.0, 0.1, t));
        break;
    }
    a.position.set(pv[0], pv[1], pv[2] + z);
    a.rotation.z = roll;
    // the support hand rides a pump
    this.pumpZ = g.model.action === Action.Pump ? z : 0;
  }

  /**
   * dt in s. lookYaw/lookPitch: view change this frame (rad), for sway.
   * bob comes from CameraFeel so the gun and the head move on the same footsteps.
   * gun: Gun id (0 rifle, 1 pistol, 2 SMG, 3 shotgun, 4 sniper).
   * reload: progress 0..1 (or -1 when not reloading).
   * equip: 1 when a swap just started, down to 0 when the gun is up.
   */
  update(now: number, dt: number, ads: boolean, sprintW: number, lookYaw: number, lookPitch: number,
    stepPhase: number, bobWeight: number, landDip: number, gun = 0, reload = -1, equip = 0, strafe = 0): void {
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
    }
    const g = this.guns[slot];
    if (!g) { this.flash.visible = false; return; }
    const busy = reload >= 0 || equip > 0;
    // aim in over a fixed time on an S-curve: starts and lands softly, like a hand bringing it up
    const want = ads && !busy ? 1 : 0;
    const rate = dt / (want ? 0.17 : 0.13);
    this.adsT = want ? Math.min(1, this.adsT + rate) : Math.max(0, this.adsT - rate);
    this.adsW = this.adsT * this.adsT * (3 - 2 * this.adsT);
    const a = this.adsW, sp = sprintW * (1 - a);
    const ps = POSES[slot];

    // blend hip -> ads -> sprint; ADS puts the sight line on the eye
    const p = this.p.copy(ps.hipP).lerp(this.v4.set(0, -g.model.sightY + (ps.adsDy ?? 0), ps.adsZ), a).lerp(ps.sprP, sp);
    const r = this.r.copy(ps.hipR).multiplyScalar(1 - a).lerp(ps.sprR, sp);

    // reload: tip the gun over and bring it back; swap: raise it from below
    let magY = 0, magX = 0;
    if (reload >= 0) {
      const u = Math.min(1, reload / 0.18, (1 - reload) / 0.22);
      const w = u * u * (3 - 2 * u);
      if (ps.reload === 0) { r.z += 0.42 * w; r.x += 0.12 * w; p.y -= 0.06 * w; p.x += 0.01 * w; }
      else if (ps.reload === 1) { r.x += 0.5 * w; r.z += 0.15 * w; p.y -= 0.03 * w; }
      else {
        // shell by shell: rolled over, a push for each shell going in
        r.z += 0.55 * w; r.x += 0.08 * w; p.y -= 0.03 * w;
        p.z += 0.006 * w * Math.max(0, Math.sin(reload * Math.PI * 10));
      }
      // the old magazine drops away, the new one comes up from below and seats
      const out = smooth(0.12, 0.3, reload), back = smooth(0.42, 0.64, reload);
      magY = -ps.magDrop * (out - back);
      magX = 0.25 * (out - back);
      // a small shake where the new magazine goes in
      const m = reload - 0.64;
      if (m > 0 && m < 0.08) { p.y += 0.012 * Math.sin((m / 0.08) * Math.PI); }
    }
    if (g.mag) {
      g.mag.position.y = magY;
      g.mag.rotation.x = magX;
      g.mag.visible = magY > -ps.magDrop * 0.85 || ps.magDrop === 0;
    }
    // the support hand: reaches for the magazine, takes the old one away, brings the
    // new one up, slaps it home and goes back to the gun. On a swap it grabs on late.
    let hx = 0, hy = 0, hz = 0;
    let rack = 0;
    this.takeW = 0;
    if (reload >= 0 && g.model.grab) {
      const gr = g.model.grab;
      const reach = smooth(0.03, 0.13, reload) - smooth(0.78, 0.93, reload);
      this.takeW = reach;
      hx = gr[0] * reach; hy = gr[1] * reach + magY; hz = gr[2] * reach;
      const slap = reload - 0.63;
      if (slap > 0 && slap < 0.07) hy += 0.018 * Math.sin((slap / 0.07) * Math.PI);
      // then work the action: pull the charging handle or rack the slide
      rack = Math.sin(Math.PI * smooth(0.7, 0.84, reload));
      if (rack > 0) { r.z -= 0.08 * rack; r.x += 0.03 * rack; }
    }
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
    if (rack > 0 && g.action && (g.model.action === Action.Carrier || g.model.action === Action.Slide)) {
      g.action.position.z += (g.model.action === Action.Slide ? 0.035 : 0.05) * rack;
    }
    this.updateShells(dt);

    this.gun.position.copy(p);
    this.gun.rotation.set(r.x, r.y, r.z);
    this.flash.visible = now < this.flashUntil;
    this.poseArms(g, hx, hy, hz + this.pumpZ);
  }

  /** Hands on the gun by its grip points, following it through every move; the support hand's reload offsets take it to the magazine and back. */
  private poseArms(g: GunView, hx: number, hy: number, hz: number): void {
    const pts = g.model.points;
    if (!this.hands.ready || !pts?.gripR || !pts?.gripL) { this.hands.root.visible = false; return; }
    this.gun.updateMatrix();
    const pistol = CATALOG[this.slot].cls === 'sidearm';
    this.hands.hold(this.gun.matrix, pts.gripR, pts.gripL, pistol || g.model.hold === 'wrap', pistol, hx, hy, hz, this.takeW);
  }
}
