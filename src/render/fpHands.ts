import { Group, Matrix4, Mesh, Quaternion, Vector3, type Material } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { AGENTS } from './agentDefs';
import type { GunMaterial } from './gunMaterial';
import { ELBOW, forearm } from './forearm';
import { POSE, type Pose, type V3 } from './handPose';
import type { ReloadKit } from './reloadKit';

/**
 * The player's own hands. Each is a glove sculpted already closed on what it holds
 * (public/guns/hands.glb, drawn in scripts/guns/hands.py): the right hand on a pistol grip
 * with its finger on the trigger; the left cupping a handguard, or closed round a pistol,
 * or a foregrip. A gun's file says where its grips are, so a hand simply rides the gun through
 * recoil, sway and swaps, and a forearm runs from each wrist back toward an elbow that stays put
 * below the edge of the screen. In a reload a hand that leaves the gun is one that bends (reloadKit.ts).
 *
 * Space: camera space (the eye at the origin looking down -z), metres.
 */
type Part = 'gripR' | 'underL' | 'wrapL' | 'armR' | 'armL';

/** where each sculpted glove's wrist is, in its grip's frame */
const WRIST: Record<'gripR' | 'underL' | 'wrapL', Vector3> = {
  gripR: new Vector3(0.032, -0.04, 0.064), underL: new Vector3(-0.066, -0.04, 0.066), wrapL: new Vector3(-0.054, -0.046, 0.058),
};
const M = new Matrix4(), A = new Matrix4(), W = new Vector3(), E = new Vector3(), D = new Vector3(), X = new Vector3(), Y = new Vector3(), P = new Vector3(), ONE = new Vector3(1, 1, 1);
const BENT = new Float64Array(POSE);
const Q = new Quaternion(), UP = new Vector3(0, 1, 0);

export class FpHands {
  readonly root = new Group();
  private readonly parts: Partial<Record<Part, Mesh>> = {};
  ready = false;

  constructor(private readonly mat: GunMaterial) { this.root.visible = false; }

  async load(): Promise<void> {
    const base = (import.meta as any).env?.BASE_URL ?? '/';
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}guns/hands.glb`);
    gltf.scene.updateMatrixWorld(true);
    for (const node of gltf.scene.children) node.traverse((o) => {
      const src = o as Mesh;
      if (!src.isMesh) return;
      const g = src.geometry, data = g.getAttribute('color');
      g.setAttribute('aData', data); g.deleteAttribute('color');
      (src.material as Material).dispose();
      // the file is quantized: the scale and offset it carries go inside, under the part's own place
      const mesh = new Mesh(g, this.mat);
      mesh.userData.fit = src.matrixWorld.clone();
      mesh.matrixAutoUpdate = false;
      g.computeBoundingSphere();   // a hand below the edge of the screen costs nothing
      this.parts[node.name as Part] = mesh;
      this.root.add(mesh);
    });
    this.ready = true;
  }

  /** Sleeves and gloves in an agent's own colours. */
  dress(agent: number): void {
    const p = AGENTS[agent]?.pal ?? AGENTS[0].pal;
    this.mat.setSlots({ glove: p.glove, glovePad: p.guard, sleeve: p.sleeve, cuff: p.cuff, sleeveGlow: p.glow });
  }

  get triangles(): number {
    let n = 0;
    for (const m of Object.values(this.parts)) n += (m!.geometry.index?.count ?? 0) / 3;
    return n;
  }

  private put(part: Part, at: Matrix4): void {
    const m = this.parts[part];
    if (!m) return;
    m.visible = true;
    m.matrix.multiplyMatrices(at, m.userData.fit as Matrix4);
  }

  /** A forearm from a wrist toward an elbow, its guard turned up to the eye. */
  private arm(part: 'armR' | 'armL', wrist: Vector3, elbow: Vector3): void {
    // the part runs from the wrist along its own -z
    D.copy(wrist).sub(elbow).normalize();
    X.crossVectors(UP, D).normalize();
    Y.crossVectors(D, X);
    A.makeBasis(X, Y, D).setPosition(wrist);
    this.put(part, A);
  }

  /**
   * Hands on a gun whose matrix (in camera space) is gun. R, L: the grips' frames (x, y, z,
   * quaternion). wrap: the left hand closes round its grip instead of cupping a handguard.
   * hy, hz move it off its grip (a swap, a pump), in the gun's space. pistol: both hands together,
   * arms from the corners.
   */
  hold(gun: Matrix4, R: number[], L: number[], wrap: boolean, pistol: boolean, hy: number, hz: number): void {
    this.begin();
    this.right(gun, R, pistol); this.left(gun, L, wrap, pistol, hy, hz);
  }
  begin(): void { this.root.visible = true; for (const m of Object.values(this.parts)) m!.visible = false; }
  /** the trigger hand, shut on its grip */
  right(gun: Matrix4, R: number[], pistol: boolean): void {
    M.compose(P.set(R[0], R[1], R[2]), Q.set(R[3], R[4], R[5], R[6]), ONE).premultiply(gun);
    this.put('gripR', M);
    this.arm('armR', W.copy(WRIST.gripR).applyMatrix4(M), E.fromArray(pistol ? ELBOW.pr : ELBOW.r));
  }
  /** the support hand, shut on its own */
  left(gun: Matrix4, L: number[], wrap: boolean, pistol: boolean, hy = 0, hz = 0): void {
    M.compose(P.set(L[0], L[1] + hy, L[2] + hz), Q.set(L[3], L[4], L[5], L[6]), ONE).premultiply(gun);
    this.put(wrap ? 'wrapL' : 'underL', M);
    this.arm('armL', W.copy(wrap ? WRIST.wrapL : WRIST.underL).applyMatrix4(M), E.fromArray(pistol ? ELBOW.pl : ELBOW.l));
  }
  /** a hand off the gun, bent by the kit (or, until that has arrived, the shut left one in its place); at: its place in camera space; off: how far it is from its grip; elbow: where its arm comes from */
  loose(kit: ReloadKit, right: boolean, at: Matrix4, pose: Pose, elbow: V3, off: number): void {
    at.decompose(P, Q, X);
    const f = forearm({ p: [P.x, P.y, P.z], q: [Q.x, Q.y, Q.z, Q.w] }, [pose[60], pose[61], pose[62]], elbow, right, off);
    BENT.set(pose); BENT.set(f.local, 60);
    if (kit.ready) kit.glove(right, at, BENT); else if (!right) this.put('wrapL', at);
    // the part runs from the wrist along its own -z
    D.fromArray(f.dir); Y.fromArray(f.up); X.crossVectors(Y, D);
    this.put(right ? 'armR' : 'armL', A.makeBasis(X, Y, D).setPosition(W.fromArray(f.wrist)));
  }
}
