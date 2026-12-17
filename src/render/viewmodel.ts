import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, DirectionalLight, Euler, Float32BufferAttribute, Group,
  HemisphereLight, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, PlaneGeometry,
  Quaternion, Scene, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Tuning } from '../config/tuning';

/**
 * The gun on screen. It lives in its own scene with its own fixed-FOV camera and
 * is drawn after the world with the depth buffer cleared, so it never pokes into
 * walls and looks the same whatever the world FOV is. One merged mesh (one draw
 * call) plus a muzzle flash that only draws for a few frames after a shot.
 *
 * The model is an original placeholder made of boxes, not based on any real or
 * game weapon. Gun space: muzzle toward -z, sights on top, origin at the receiver.
 */

type Part = [size: [number, number, number], pos: [number, number, number], color: number, rot?: [number, number, number]];

const DARK = 0x33373d, DARKER = 0x1e2024, OLIVE = 0x5d6148, METAL = 0x15161a, GLOVE = 0x2a2b2e, SLEEVE = 0x48553a;

// sight line (rear notch and front post tops) sits at y = SIGHT_Y in gun space
const SIGHT_Y = 0.074;

const PARTS: Part[] = [
  [[0.050, 0.074, 0.300], [0, 0, -0.050], DARK],                 // receiver
  [[0.036, 0.014, 0.270], [0, 0.044, -0.060], DARKER],           // top rail
  [[0.056, 0.062, 0.220], [0, -0.004, -0.310], OLIVE],           // handguard
  [[0.022, 0.022, 0.150], [0, 0.010, -0.495], METAL],            // barrel
  [[0.032, 0.032, 0.045], [0, 0.010, -0.585], METAL],            // muzzle device
  [[0.008, 0.026, 0.008], [0, 0.061, -0.400], METAL],            // front sight post (top on the sight line)
  [[0.024, 0.012, 0.014], [0, 0.056, -0.400], METAL],            // front sight base
  [[0.007, 0.024, 0.012], [-0.012, 0.062, 0.050], METAL],        // rear sight, left ear
  [[0.007, 0.024, 0.012], [0.012, 0.062, 0.050], METAL],         // rear sight, right ear
  [[0.034, 0.010, 0.016], [0, 0.054, 0.050], METAL],             // rear sight base
  [[0.034, 0.130, 0.058], [0, -0.100, -0.110], DARKER, [0.28, 0, 0]],  // magazine
  [[0.034, 0.090, 0.040], [0, -0.072, 0.060], DARKER, [-0.38, 0, 0]],  // pistol grip
  [[0.040, 0.066, 0.200], [0, -0.010, 0.200], OLIVE],            // stock
  [[0.046, 0.090, 0.020], [0, -0.022, 0.305], DARKER],           // butt pad
  [[0.040, 0.018, 0.090], [0, -0.034, 0.005], DARKER],           // trigger guard
  // right hand on the grip and its forearm running back and down out of view
  [[0.052, 0.072, 0.060], [0.004, -0.080, 0.070], GLOVE, [-0.38, 0, 0]],
  [[0.075, 0.075, 0.320], [0.060, -0.150, 0.250], SLEEVE, [0.55, -0.35, 0]],
  // left hand under the handguard and its forearm reaching from the left
  [[0.060, 0.048, 0.090], [-0.006, -0.050, -0.320], GLOVE],
  [[0.075, 0.075, 0.340], [-0.120, -0.150, -0.180], SLEEVE, [0.35, 0.75, 0]],
];

function buildGunGeometry(): BufferGeometry {
  const geos: BufferGeometry[] = [];
  const m = new Matrix4(), q = new Quaternion(), e = new Euler(), p = new Vector3(), s = new Vector3(1, 1, 1);
  const c = new Color();
  for (const [size, pos, color, rot] of PARTS) {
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
    g.deleteAttribute('uv');
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false)!;
  for (const g of geos) g.dispose();
  return merged;
}

// poses: camera space position (m) and rotation (rad, x pitch, y yaw, z roll)
const HIP_P = new Vector3(0.125, -0.145, -0.30), HIP_R = new Vector3(0.0, 0.045, 0.0);
const ADS_P = new Vector3(0, -SIGHT_Y, -0.17), ADS_R = new Vector3(0, 0, 0);
const SPR_P = new Vector3(0.09, -0.215, -0.26), SPR_R = new Vector3(-0.30, 0.80, 0.38);

export class ViewModel {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  private readonly gun = new Group();
  private readonly flash: Mesh;
  private adsW = 0;
  private swayX = 0;
  private swayY = 0;
  private kick = 0;
  private kickRot = 0;
  private flashUntil = 0;
  private t = 0;
  private readonly p = new Vector3();
  private readonly r = new Vector3();

  constructor(private readonly tuning: Tuning) {
    this.camera = new PerspectiveCamera(tuning.feel.viewmodelFov, 1, 0.01, 5);
    this.scene.add(new HemisphereLight(0xdfeaf5, 0x5b544b, 1.7));
    const sun = new DirectionalLight(0xfff1dc, 1.6);
    sun.position.set(-0.45, 1, 0.6);
    this.scene.add(sun);

    const mesh = new Mesh(buildGunGeometry(), new MeshLambertMaterial({ vertexColors: true }));
    mesh.frustumCulled = false;
    this.gun.add(mesh);
    this.gun.rotation.order = 'YXZ';

    const fm = new MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false });
    this.flash = new Mesh(new PlaneGeometry(0.11, 0.11), fm);
    this.flash.position.set(0, 0.010, -0.63);
    this.flash.visible = false;
    this.flash.frustumCulled = false;
    this.gun.add(this.flash);
    this.scene.add(this.gun);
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
    this.kick = Math.min(0.06, this.kick + 0.026);
    this.kickRot = Math.min(0.14, this.kickRot + 0.05);
    this.flashUntil = now + 45;
    this.flash.rotation.z = (now * 7.31) % (Math.PI * 2);
  }

  /**
   * dt in s. lookYaw/lookPitch: view change this frame (rad), for sway.
   * bob comes from CameraFeel so the gun and the head move on the same footsteps.
   */
  update(now: number, dt: number, ads: boolean, sprintW: number, lookYaw: number, lookPitch: number,
    stepPhase: number, bobWeight: number, landDip: number): void {
    this.t += dt;
    this.adsW += ((ads ? 1 : 0) - this.adsW) * (1 - Math.exp(-16 * dt));
    const a = this.adsW, sp = sprintW * (1 - a);

    // blend hip -> ads -> sprint
    const p = this.p.copy(HIP_P).lerp(ADS_P, a).lerp(SPR_P, sp);
    const r = this.r.copy(HIP_R).lerp(ADS_R, a).lerp(SPR_R, sp);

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

    // recoil: back and up, recovering quickly
    const rec = Math.exp(-15 * dt);
    this.kick *= rec; this.kickRot *= rec;
    p.z += this.kick;
    r.x += this.kickRot;

    this.gun.position.copy(p);
    this.gun.rotation.set(r.x, r.y, r.z);
    this.flash.visible = now < this.flashUntil;
  }
}
