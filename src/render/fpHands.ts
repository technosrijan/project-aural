import { Group, Matrix4, Mesh, Quaternion, Vector3, type Material } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { AGENTS } from './agentDefs';
import type { GunMaterial } from './gunMaterial';

/**
 * The player's own hands. Each is a glove sculpted already closed on what it holds
 * (public/guns/hands.glb, drawn in scripts/guns/hands.py): the right hand on a pistol grip
 * with its finger on the trigger; the left cupping a handguard, or closed round a pistol,
 * a foregrip or a magazine. A gun's file says where its grips are, so a hand simply rides
 * the gun through recoil, sway, reloads and swaps, and a forearm runs from each wrist back
 * toward an elbow that stays put below the edge of the screen.
 *
 * Space: camera space (the eye at the origin looking down -z), metres.
 */
type Part = 'gripR' | 'underL' | 'wrapL' | 'armR' | 'armL';

/** where each sculpted glove's wrist is, in its grip's frame */
const WRIST: Record<'gripR' | 'underL' | 'wrapL', Vector3> = {
  gripR: new Vector3(0.032, -0.04, 0.064), underL: new Vector3(-0.066, -0.04, 0.066), wrapL: new Vector3(-0.054, -0.046, 0.058),
};
/** elbows in camera space: a rifle's support arm reaches forward; a pistol's two arms come in from the bottom corners */
const ELBOW = {
  r: new Vector3(0.24, -0.42, 0.06), l: new Vector3(-0.24, -0.46, -0.04),
  pr: new Vector3(0.3, -0.42, 0.02), pl: new Vector3(-0.28, -0.42, 0.02),
};

const M = new Matrix4(), A = new Matrix4(), W = new Vector3(), D = new Vector3(), X = new Vector3(), Y = new Vector3(), P = new Vector3(), ONE = new Vector3(1, 1, 1);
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
    this.mat.setSlots({ glove: p.glove, glovePad: dim(p.accent, 0.72), sleeve: p.forearm === p.skin ? p.top : p.forearm, cuff: p.belt, sleeveGlow: p.glow });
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
   * hx, hy, hz move it off its grip (reloads, a pump), in the gun's space; take is how far it
   * has gone to the magazine. pistol: both hands together, arms from the corners.
   */
  hold(gun: Matrix4, R: number[], L: number[], wrap: boolean, pistol: boolean, hx: number, hy: number, hz: number, take: number): void {
    this.root.visible = true;
    for (const m of Object.values(this.parts)) m!.visible = false;
    M.compose(P.set(R[0], R[1], R[2]), Q.set(R[3], R[4], R[5], R[6]), ONE).premultiply(gun);
    this.put('gripR', M);
    this.arm('armR', W.copy(WRIST.gripR).applyMatrix4(M), pistol ? ELBOW.pr : ELBOW.r);
    const closed = wrap || take > 0.35;
    Q.set(L[3], L[4], L[5], L[6]);
    // on its way to the magazine the hand straightens up and stands off to its own side
    if (!wrap && take > 0) Q.slerp(X4, take);
    M.compose(P.set(L[0] + hx, L[1] + hy, L[2] + hz), Q, ONE).premultiply(gun);
    this.put(closed ? 'wrapL' : 'underL', M);
    this.arm('armL', W.copy(closed ? WRIST.wrapL : WRIST.underL).applyMatrix4(M), pistol ? ELBOW.pl : ELBOW.l);
  }
}
const X4 = new Quaternion();

/** A colour with its channels scaled: hard parts a shade under the agent's own trim, so they don't outshine the gun. */
function dim(c: number, k: number): number {
  return (Math.round((c >> 16 & 255) * k) << 16) | (Math.round((c >> 8 & 255) * k) << 8) | Math.round((c & 255) * k);
}
