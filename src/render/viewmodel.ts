import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, DynamicDrawUsage, Euler,
  Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PerspectiveCamera, PlaneGeometry, Quaternion, SRGBColorSpace, Scene, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { characterMaterial } from './charMat';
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
 * walls and looks the same whatever the world FOV is. One merged mesh (one draw
 * call) plus a muzzle flash that only draws for a few frames after a shot.
 *
 * The model is an original placeholder made of boxes, not based on any real or
 * game weapon. Gun space: muzzle toward -z, sights on top, origin at the receiver.
 */

type Part = [size: [number, number, number], pos: [number, number, number], color: number, rot?: [number, number, number], glow?: number];

const DARK = 0x2f343c, DARKER = 0x1b1d22, OLIVE = 0xa88d62, METAL = 0x15161a, GLOVE = 0x26282c, SLEEVE = 0x2b7c7a, GLOW = 0x4ff0e0, CUFF = 0x1d4f4e;

// sight line (rear notch and front post tops) sits at y = SIGHT_Y in gun space
const SIGHT_Y = 0.074;

const RIFLE_PARTS: Part[] = [
  [[0.050, 0.074, 0.300], [0, 0, -0.050], DARK],                 // receiver
  [[0.036, 0.014, 0.270], [0, 0.044, -0.060], DARKER],           // top rail
  [[0.056, 0.062, 0.220], [0, -0.004, -0.310], OLIVE],           // handguard
  [[0.022, 0.022, 0.150], [0, 0.010, -0.495], METAL],            // barrel
  [[0.032, 0.032, 0.045], [0, 0.010, -0.585], METAL],            // muzzle device
  [[0.008, 0.026, 0.008], [0, 0.061, -0.400], METAL],            // front sight post (top on the sight line)
  [[0.024, 0.012, 0.014], [0, 0.056, -0.400], METAL],            // front sight base
  [[0.006, 0.016, 0.010], [-0.011, 0.066, 0.050], METAL],        // rear sight, left ear
  [[0.006, 0.016, 0.010], [0.011, 0.066, 0.050], METAL],         // rear sight, right ear
  [[0.034, 0.010, 0.016], [0, 0.054, 0.050], METAL],             // rear sight base
  [[0.034, 0.130, 0.058], [0, -0.100, -0.110], DARKER, [0.28, 0, 0]],  // magazine
  [[0.034, 0.090, 0.040], [0, -0.072, 0.060], DARKER, [-0.38, 0, 0]],  // pistol grip
  [[0.040, 0.066, 0.200], [0, -0.010, 0.200], OLIVE],            // stock
  [[0.046, 0.090, 0.020], [0, -0.022, 0.305], DARKER],           // butt pad
  [[0.040, 0.018, 0.090], [0, -0.034, 0.005], DARKER],           // trigger guard
  [[0.052, 0.008, 0.120], [0, 0.020, -0.090], DARKER],           // ejection port cover
  [[0.002, 0.008, 0.140], [0.0262, 0.008, -0.060], GLOW, undefined, 1], // light strip, right side
  [[0.002, 0.008, 0.140], [-0.0262, 0.008, -0.060], GLOW, undefined, 1], // light strip, left side
  [[0.058, 0.010, 0.200], [0, 0.028, -0.310], DARKER],           // handguard top rail
  [[0.010, 0.022, 0.030], [0.030, 0.030, 0.000], METAL],         // charging handle
  [[0.004, 0.006, 0.004], [0, 0.0745, -0.400], GLOW, undefined, 1], // front sight dot
  [[0.062, 0.020, 0.050], [0, -0.004, -0.205], DARKER],          // handguard band
  [[0.078, 0.030, 0.080], [0.060, -0.118, 0.155], CUFF, [0.55, -0.35, 0]], // right cuff
  [[0.078, 0.030, 0.080], [-0.110, -0.160, -0.215], CUFF, [0.45, 0.75, 0]], // left cuff
  // right hand on the grip and its forearm running back and down out of view
  [[0.052, 0.072, 0.060], [0.004, -0.080, 0.070], GLOVE, [-0.38, 0, 0]],
  [[0.075, 0.075, 0.320], [0.060, -0.150, 0.250], SLEEVE, [0.55, -0.35, 0]],
  // left hand under the handguard and its forearm reaching from the left
  [[0.060, 0.048, 0.090], [-0.006, -0.050, -0.320], GLOVE],
  [[0.075, 0.075, 0.340], [-0.140, -0.190, -0.170], SLEEVE, [0.45, 0.75, 0]],
];

// pistol: an original compact sidearm in boxes, held in both hands
const P_SIGHT_Y = 0.057;
const PISTOL_PARTS: Part[] = [
  [[0.030, 0.032, 0.190], [0, 0.030, -0.060], DARK],             // slide
  [[0.028, 0.024, 0.165], [0, 0.003, -0.055], DARKER],           // frame
  [[0.014, 0.014, 0.020], [0, 0.030, -0.162], METAL],            // muzzle
  [[0.006, 0.010, 0.006], [0, 0.051, -0.145], METAL],            // front sight (top on the sight line)
  [[0.006, 0.010, 0.008], [-0.009, 0.051, 0.025], METAL],        // rear sight, left
  [[0.006, 0.010, 0.008], [0.009, 0.051, 0.025], METAL],         // rear sight, right
  [[0.028, 0.105, 0.044], [0, -0.058, 0.018], DARKER, [-0.25, 0, 0]], // grip
  [[0.024, 0.010, 0.050], [0, -0.022, -0.032], DARKER],          // trigger guard
  [[0.002, 0.006, 0.100], [0.0152, 0.030, -0.070], GLOW, undefined, 1], // slide light strip
  [[0.0035, 0.004, 0.003], [0, 0.0565, -0.145], GLOW, undefined, 1],  // front sight dot
  [[0.052, 0.070, 0.058], [0.006, -0.060, 0.026], GLOVE, [-0.25, 0, 0]], // right hand
  [[0.040, 0.058, 0.060], [-0.030, -0.058, 0.010], GLOVE, [-0.25, 0, 0]], // left hand wrapped under
  [[0.072, 0.072, 0.320], [0.055, -0.135, 0.205], SLEEVE, [0.5, -0.25, 0]],
  [[0.072, 0.072, 0.320], [-0.085, -0.140, 0.190], SLEEVE, [0.5, 0.35, 0]],
];

function buildGunGeometry(parts: Part[]): BufferGeometry {
  const geos: BufferGeometry[] = [];
  const m = new Matrix4(), q = new Quaternion(), e = new Euler(), p = new Vector3(), s = new Vector3(1, 1, 1);
  const c = new Color();
  for (const [size, pos, color, rot, glow] of parts) {
    const g = new BoxGeometry(size[0], size[1], size[2]).toNonIndexed();
    e.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0);
    q.setFromEuler(e);
    p.set(pos[0], pos[1], pos[2]);
    m.compose(p, q, s);
    g.applyMatrix4(m);
    c.setHex(color);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setAttribute('aGlow', new Float32BufferAttribute(new Float32Array(n).fill(glow ?? 0), 1));
    g.deleteAttribute('uv');
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false)!;
  for (const g of geos) g.dispose();
  return merged;
}

// poses: camera space position (m) and rotation (rad, x pitch, y yaw, z roll)
interface Poses { hipP: Vector3; hipR: Vector3; adsP: Vector3; adsR: Vector3; sprP: Vector3; sprR: Vector3; flashZ: number; flashY: number; kick: number; kickRot: number; flashSize: number; port: Vector3; }
const POSES: Poses[] = [
  { // rifle
    hipP: new Vector3(0.15, -0.17, -0.41), hipR: new Vector3(0.0, 0.06, 0.0),
    adsP: new Vector3(0, -SIGHT_Y, -0.25), adsR: new Vector3(0, 0, 0),
    sprP: new Vector3(0.13, -0.19, -0.37), sprR: new Vector3(-0.20, 0.58, 0.30),
    flashZ: -0.63, flashY: 0.010, kick: 0.03, kickRot: 0.06, flashSize: 1, port: new Vector3(0.03, 0.022, -0.07),
  },
  { // pistol
    hipP: new Vector3(0.10, -0.112, -0.30), hipR: new Vector3(0.0, 0.08, 0.0),
    adsP: new Vector3(0, -P_SIGHT_Y, -0.30), adsR: new Vector3(0, 0, 0),
    sprP: new Vector3(0.09, -0.21, -0.28), sprR: new Vector3(-0.45, 0.25, 0.15),
    flashZ: -0.185, flashY: 0.030, kick: 0.034, kickRot: 0.13, flashSize: 0.7, port: new Vector3(0.016, 0.04, -0.06),
  },
];

export class ViewModel {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  private readonly gun = new Group();
  private readonly flash: Mesh;
  private readonly meshes: Mesh[] = [];
  private slot = 0;
  private adsW = 0;
  private swayX = 0;
  private swayY = 0;
  // recoil springs: position back (m), pitch up, yaw and roll (rad); value and velocity each
  private kick = 0; private kickV = 0;
  private kickRot = 0; private kickRotV = 0;
  private kickYaw = 0; private kickYawV = 0;
  private kickRoll = 0; private kickRollV = 0;
  private flashUntil = 0;
  private flashGlow = 0;
  private strafeTilt = 0;
  private seed = 7;
  // ejected shell casings, in view space
  private readonly shells: InstancedMesh;
  private static readonly SHELLS = 10;
  private readonly shellP = new Float32Array(ViewModel.SHELLS * 3);
  private readonly shellV = new Float32Array(ViewModel.SHELLS * 3);
  private readonly shellR = new Float32Array(ViewModel.SHELLS * 2);
  private readonly shellT = new Float32Array(ViewModel.SHELLS).fill(9);
  private shellNext = 0;
  private readonly m4 = new Matrix4();
  private readonly q4 = new Quaternion();
  private readonly e4 = new Euler();
  private readonly v4 = new Vector3();
  private readonly s4 = new Vector3(1, 1, 1);

  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  private t = 0;
  private readonly p = new Vector3();
  private readonly r = new Vector3();
  private readonly hemi: HemisphereLight;
  private readonly sun: DirectionalLight;
  private shade = 1;

  /** 1 in sunlight, 0 in full shadow; eased so walking through a shadow edge is smooth */
  setShade(lit: boolean, dt: number): void {
    this.shade += ((lit ? 1 : 0) - this.shade) * Math.min(1, dt * 6);
    this.sun.intensity = 1.55 * Math.PI * (0.12 + 0.88 * this.shade);
    // the muzzle flash lights the gun for a frame or two
    this.hemi.intensity = 0.62 * Math.PI * (0.85 + 0.15 * this.shade + this.flashGlow * 1.2);
  }

  constructor(private readonly tuning: Tuning) {
    this.camera = new PerspectiveCamera(tuning.feel.viewmodelFov, 1, 0.01, 5);
    // the world's sun and sky (look.ts), dimmed by setShade() when you stand in shadow
    this.hemi = new HemisphereLight(0xc5dcf2, 0xb59c7c, 0.62 * Math.PI);
    this.scene.add(this.hemi);
    this.sun = new DirectionalLight(0xfff0d8, 1.55 * Math.PI);
    this.sun.position.set(-0.45, 1, 0.6);
    this.scene.add(this.sun);

    const mat = characterMaterial({ rim: 0.25, glow: 1.8 });
    for (const parts of [RIFLE_PARTS, PISTOL_PARTS]) {
      const mesh = new Mesh(buildGunGeometry(parts), mat);
      mesh.frustumCulled = false;
      mesh.visible = this.meshes.length === 0;
      this.meshes.push(mesh);
      this.gun.add(mesh);
    }
    this.gun.rotation.order = 'YXZ';

    const fm = new MeshBasicMaterial({ map: flashTexture(), color: 0xffe2a0, transparent: true, blending: AdditiveBlending, depthWrite: false });
    this.flash = new Mesh(new PlaneGeometry(0.16, 0.16), fm);
    this.flash.position.set(0, 0.010, -0.63);
    this.flash.visible = false;
    this.flash.frustumCulled = false;
    this.gun.add(this.flash);
    this.scene.add(this.gun);

    const sm = new MeshLambertMaterial({ color: 0xd9a640, emissive: 0x2a1a05 });
    this.shells = new InstancedMesh(new BoxGeometry(0.0075, 0.0075, 0.022), sm, ViewModel.SHELLS);
    this.shells.instanceMatrix.setUsage(DynamicDrawUsage);
    this.shells.frustumCulled = false;
    this.shells.count = 0;
    this.scene.add(this.shells);
  }

  /** Everything this scene can ever draw, made visible for a moment so the shaders compile at load, not on the first shot. */
  warm(fn: () => void): void {
    const vis = this.meshes.map((m) => m.visible);
    for (const m of this.meshes) m.visible = true;
    this.flash.visible = true;
    this.shells.count = 1;
    fn();
    this.shells.count = 0;
    this.flash.visible = false;
    this.meshes.forEach((m, i) => { m.visible = vis[i]; });
  }

  setAspect(aspect: number): void {
    if (this.camera.aspect !== aspect || this.camera.fov !== this.tuning.feel.viewmodelFov) {
      this.camera.aspect = aspect;
      this.camera.fov = this.tuning.feel.viewmodelFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** A shot: kick back and up, and show the flash for a couple of frames. */
  fire(now: number): void {
    const ps = POSES[this.slot];
    const ads = 1 - this.adsW * 0.55;
    // kicks go into springs, so the gun snaps back with a little overshoot
    this.kickV += ps.kick * 26 * ads;
    this.kickRotV += ps.kickRot * 24 * ads;
    this.kickYawV += (this.rnd() - 0.5) * 0.9 * ads;
    this.kickRollV += (this.rnd() - 0.3) * 1.6 * ads;
    this.flashUntil = now + 40;
    this.flashGlow = 1;
    this.flash.rotation.z = this.rnd() * Math.PI * 2;
    const fs = ps.flashSize * (0.8 + this.rnd() * 0.5) * (1 - this.adsW * 0.35);
    this.flash.scale.set(fs, fs, fs);
    this.eject();
  }

  /** Throws a casing out of the ejection port, to the right and up. */
  private eject(): void {
    const i = this.shellNext; this.shellNext = (i + 1) % ViewModel.SHELLS;
    this.gun.updateMatrix();
    const v = this.v4.copy(POSES[this.slot].port).applyMatrix4(this.gun.matrix);
    this.shellP[i * 3] = v.x; this.shellP[i * 3 + 1] = v.y; this.shellP[i * 3 + 2] = v.z;
    this.shellV[i * 3] = 0.9 + this.rnd() * 0.5;
    this.shellV[i * 3 + 1] = 0.7 + this.rnd() * 0.5;
    this.shellV[i * 3 + 2] = 0.15 + this.rnd() * 0.25;
    this.shellR[i * 2] = this.rnd() * 6; this.shellR[i * 2 + 1] = 14 + this.rnd() * 10;
    this.shellT[i] = 0;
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
      this.m4.compose(this.v4.set(this.shellP[o], this.shellP[o + 1], this.shellP[o + 2]), this.q4, this.s4);
      this.shells.setMatrixAt(n++, this.m4);
    }
    this.shells.count = n;
    if (n > 0) this.shells.instanceMatrix.needsUpdate = true;
  }

  /**
   * dt in s. lookYaw/lookPitch: view change this frame (rad), for sway.
   * bob comes from CameraFeel so the gun and the head move on the same footsteps.
   * slot: 0 rifle, 1 pistol. reload: progress 0..1 (or -1 when not reloading).
   * equip: 1 when a swap just started, down to 0 when the gun is up.
   */
  update(now: number, dt: number, ads: boolean, sprintW: number, lookYaw: number, lookPitch: number,
    stepPhase: number, bobWeight: number, landDip: number, slot = 0, reload = -1, equip = 0, strafe = 0): void {
    this.t += dt;
    if (slot !== this.slot) {
      this.slot = slot;
      for (let i = 0; i < this.meshes.length; i++) this.meshes[i].visible = i === slot;
      this.flash.position.set(0, POSES[slot].flashY, POSES[slot].flashZ);
      this.kick = this.kickRot = this.kickYaw = this.kickRoll = 0;
      this.kickV = this.kickRotV = this.kickYawV = this.kickRollV = 0;
    }
    const busy = reload >= 0 || equip > 0;
    this.adsW += ((ads && !busy ? 1 : 0) - this.adsW) * (1 - Math.exp(-16 * dt));
    const a = this.adsW, sp = sprintW * (1 - a);
    const ps = POSES[slot];

    // blend hip -> ads -> sprint
    const p = this.p.copy(ps.hipP).lerp(ps.adsP, a).lerp(ps.sprP, sp);
    const r = this.r.copy(ps.hipR).lerp(ps.adsR, a).lerp(ps.sprR, sp);

    // reload: tip the gun over and bring it back; swap: raise it from below
    if (reload >= 0) {
      const u = Math.min(1, reload / 0.18, (1 - reload) / 0.22);
      const w = u * u * (3 - 2 * u);
      if (slot === 0) { r.z += 0.42 * w; r.x += 0.12 * w; p.y -= 0.06 * w; p.x += 0.01 * w; }
      else { r.x += 0.5 * w; r.z += 0.15 * w; p.y -= 0.03 * w; }
      // a small shake halfway, where the new magazine goes in
      const m = reload - 0.55;
      if (m > 0 && m < 0.08) { p.y += 0.012 * Math.sin((m / 0.08) * Math.PI); }
    }
    if (equip > 0) {
      const e = equip * equip;
      p.y -= 0.22 * e; r.x -= 0.7 * e;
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
    const h = Math.min(dt, 1 / 30);
    const K = 420, D = 30;
    this.kickV += (-K * this.kick - D * this.kickV) * h; this.kick += this.kickV * h;
    this.kickRotV += (-K * this.kickRot - D * this.kickRotV) * h; this.kickRot += this.kickRotV * h;
    this.kickYawV += (-K * this.kickYaw - D * this.kickYawV) * h; this.kickYaw += this.kickYawV * h;
    this.kickRollV += (-K * this.kickRoll - D * this.kickRollV) * h; this.kickRoll += this.kickRollV * h;
    if (this.kick > 0.07) this.kick = 0.07;
    if (this.kickRot > 0.25) this.kickRot = 0.25;
    p.z += this.kick;
    p.y += this.kick * 0.25;
    r.x += this.kickRot;
    r.y += this.kickYaw * 0.04;
    r.z += this.kickRoll * 0.05;
    this.flashGlow *= Math.exp(-30 * dt);
    this.updateShells(dt);

    this.gun.position.copy(p);
    this.gun.rotation.set(r.x, r.y, r.z);
    this.flash.visible = now < this.flashUntil;
  }
}
