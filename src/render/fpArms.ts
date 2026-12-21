import { Bone, BufferAttribute, Matrix4, Object3D, Quaternion, SkinnedMesh, Vector3, type Material } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AgentLib } from './agents';

/**
 * First-person arms: an agent's own arms and hands, skinned to the same rig as the
 * third-person body (Quaternius), cut down to the arms and posed every frame by two-bone
 * IK onto the grip points that each gun file carries (gripR on the pistol grip, gripL on
 * the handguard, magWell for reloads). Fingers curl around what they hold.
 *
 * Space: the viewmodel scene is camera space (camera at the origin looking down -z), so
 * the shoulders stay fixed under the eye and the hands follow the gun through recoil,
 * sway, reloads and swaps.
 */

type Side = 'r' | 'l';
const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;
const ARM = /^(upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)_/;

/** How the fingers close: per finger, the bend of each of its three joints (radians). */
export interface Curl { index: [number, number, number]; middle: [number, number, number]; ring: [number, number, number]; pinky: [number, number, number]; thumb: [number, number, number] }

/** A fist around a pistol grip, trigger finger along the guard. */
export const CURL_GRIP: Curl = {
  index: [0.35, 0.75, 0.35], middle: [1.25, 1.45, 0.9], ring: [1.3, 1.45, 0.9], pinky: [1.35, 1.4, 0.85], thumb: [0.25, 0.45, 0.4],
};
/** Cupped under a handguard. */
export const CURL_GUARD: Curl = {
  index: [0.75, 0.95, 0.55], middle: [0.85, 1.0, 0.6], ring: [0.9, 1.0, 0.6], pinky: [0.95, 1.0, 0.6], thumb: [0.1, 0.2, 0.15],
};
/** Fingers spread to take a magazine. */
export const CURL_TAKE: Curl = {
  index: [0.45, 0.6, 0.35], middle: [0.5, 0.6, 0.35], ring: [0.55, 0.6, 0.35], pinky: [0.6, 0.6, 0.35], thumb: [0.15, 0.25, 0.2],
};

const POLE_R = new Vector3(0.55, -0.7, 0.1), POLE_L = new Vector3(-0.55, -0.75, -0.15);
/** aimed pistol: elbows hang down and out, so the forearms drop steeply off the bottom corners */
const POLE_PIS_R = new Vector3(0.45, -1.2, -0.1), POLE_PIS_L = new Vector3(-0.45, -1.2, -0.1);
const poleTmpR = new Vector3(), poleTmpL = new Vector3();
const CURL_TMP: Curl = { index: [0, 0, 0], middle: [0, 0, 0], ring: [0, 0, 0], pinky: [0, 0, 0], thumb: [0, 0, 0] };
function mixCurl(a: Curl, b: Curl, t: number): Curl {
  for (const k of ['index', 'middle', 'ring', 'pinky', 'thumb'] as const) for (let i = 0; i < 3; i++) CURL_TMP[k][i] = a[k][i] + (b[k][i] - a[k][i]) * t;
  return CURL_TMP;
}

interface HandRig {
  upper: Bone; lower: Bone; hand: Bone;
  /** in the hand bone's own frame: along the fingers, out of the palm, toward the thumb */
  f: Vector3; n: Vector3; t: Vector3;
  /** from the hand bone to the middle of the palm, in its frame */
  palm: Vector3;
  /** each finger's three joints, their rest rotation and the axis they bend about (in their own frame) */
  joints: Record<string, { bone: Bone; rest: Quaternion; axis: Vector3 }[]>;
  /** the forearm's long axis in its own frame */
  foreAxis: Vector3;
  lowerRest: Quaternion; upperRest: Quaternion;
}

const v1 = new Vector3(), v2 = new Vector3(), v4 = new Vector3();
const q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion();
const m1 = new Matrix4();

export class FpArms {
  readonly root: Object3D;
  readonly mesh: SkinnedMesh;
  private readonly rig: Record<Side, HandRig>;
  /** where the shoulders sit in camera space (m) and how long the arms are drawn */
  /** shoulders in camera space: the left one forward, as in a bladed rifle stance, so the support hand reaches the handguard */
  readonly shoulders: Record<Side, Vector3> = { r: new Vector3(0.22, -0.29, 0.0), l: new Vector3(-0.16, -0.3, -0.17) };
  private readonly rifleSh: Record<Side, Vector3> = { r: new Vector3(0.22, -0.29, 0.0), l: new Vector3(-0.16, -0.3, -0.17) };
  /** a pistol at the hip: shoulders square, a little back, so both arms come in from the bottom corners */
  private readonly pistolSh: Record<Side, Vector3> = { r: new Vector3(0.25, -0.27, 0.06), l: new Vector3(-0.22, -0.28, 0.05) };
  /**
   * a pistol aimed in: an isosceles stance, both shoulders square, wide and just behind the eye, arms
   * pushed out to the gun with the elbows soft, so the forearms run in thin from the corners
   * instead of rising from far below and filling the bottom of the screen
   */
  private readonly pistolAdsSh: Record<Side, Vector3> = { r: new Vector3(0.23, -0.27, -0.02), l: new Vector3(-0.23, -0.27, -0.02) };
  /** how far aimed in (set by the viewmodel each frame) */
  adsW = 0;
  constructor(lib: AgentLib, agent: number, mat: Material, readonly scale = 1.26, shoulder = new Vector3(0, -0.2, -0.03)) {
    this.root = cloneSkinned(lib.templates[agent]);
    let sm: SkinnedMesh | null = null;
    this.root.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) sm = o as SkinnedMesh; });
    if (!sm) throw new Error('no skinned mesh');
    this.mesh = sm as SkinnedMesh;
    this.mesh.material = mat;
    this.mesh.frustumCulled = false;
    this.mesh.geometry = this.mesh.geometry.clone();
    this.armsOnly();

    // face down -z, sized up a little (first-person arms read better long), shoulders under the eye
    this.root.rotation.set(0, Math.PI, 0);
    this.root.scale.setScalar(scale);
    this.root.updateMatrixWorld(true);
    const bone = (n: string) => this.mesh.skeleton.getBoneByName(n)!;
    const mid = bone('upperarm_r').getWorldPosition(v1).add(bone('upperarm_l').getWorldPosition(v2)).multiplyScalar(0.5);
    this.root.position.copy(shoulder).sub(mid);
    this.root.updateMatrixWorld(true);
    this.rig = { r: this.rigFor('r'), l: this.rigFor('l') };
  }

  /** Keeps only the triangles skinned to the arms and hands; the rest of the body is never seen from inside it. */
  private armsOnly(): void {
    const g = this.mesh.geometry, bones = this.mesh.skeleton.bones;
    const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
    const n = si.count, keep = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
      keep[i] = ARM.test(bones[best].name) ? 1 : 0;
    }
    const src = g.index ? g.index.array : Array.from({ length: n }, (_, i) => i);
    const out: number[] = [];
    for (let i = 0; i < src.length; i += 3) {
      const a = src[i], b = src[i + 1], c = src[i + 2];
      if (keep[a] && keep[b] && keep[c]) out.push(a, b, c);
    }
    g.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1));
  }

  get triangles(): number { return (this.mesh.geometry.index?.count ?? 0) / 3; }

  private rigFor(s: Side): HandRig {
    const b = (n: string) => this.mesh.skeleton.getBoneByName(`${n}_${s}`)!;
    const hand = b('hand'), lower = b('lowerarm'), upper = b('upperarm');
    const f = b('middle_01').position.clone().normalize();
    const t = b('thumb_01').position.clone();
    t.addScaledVector(f, -t.dot(f)).normalize();
    // a right hand's palm faces thumb-cross-fingers; a left hand's the other way
    const n = s === 'r' ? new Vector3().crossVectors(t, f) : new Vector3().crossVectors(f, t);
    const palm = b('middle_01').position.clone().multiplyScalar(0.55);
    const handW = hand.getWorldQuaternion(new Quaternion());
    const joints: HandRig['joints'] = {};
    for (const name of [...FINGERS, 'thumb']) {
      const list: HandRig['joints'][string] = [];
      // the bend axis: turning the finger toward the palm (fingers along f, the thumb along its own line)
      const along = name === 'thumb' ? b('thumb_02').position.clone().applyQuaternion(b('thumb_01').quaternion).add(b('thumb_01').position).normalize() : f;
      const axisHand = new Vector3().crossVectors(along, n).normalize();
      if (name === 'thumb') axisHand.lerp(f, 0.5).normalize();
      for (let k = 1; k <= 3; k++) {
        const bone = b(`${name}_0${k}`);
        const bw = bone.getWorldQuaternion(new Quaternion());
        const axis = axisHand.clone().applyQuaternion(handW).applyQuaternion(bw.invert());
        list.push({ bone, rest: bone.quaternion.clone(), axis });
      }
      joints[name] = list;
    }
    return {
      upper, lower, hand, f, n, t, palm, joints,
      foreAxis: hand.position.clone().normalize(),
      lowerRest: lower.quaternion.clone(), upperRest: upper.quaternion.clone(),
    };
  }

  /**
   * The hand's rotation in camera space that lays its fingers along f, palm out along n,
   * as a target for one hand: from basis vectors given in camera space.
   */
  static handTarget(s: Side, rig: { f: Vector3; n: Vector3; t: Vector3 }, f: Vector3, n: Vector3, out: Quaternion): Quaternion {
    void s;
    // a rotation taking the bone's (f, n, t) onto the wanted (f, n, f x n or n x f)
    const t = new Vector3().crossVectors(f, n);
    const bt = new Vector3().crossVectors(rig.f, rig.n);
    const want = new Matrix4().makeBasis(f, n, t);
    const have = new Matrix4().makeBasis(rig.f, rig.n, bt);
    return out.setFromRotationMatrix(want.multiply(have.transpose()));
  }

  /**
   * Poses one arm. at: the centre of what the hand holds, in camera space; f, n: along the
   * fingers and out of the palm, in camera space; radius: how far the held thing's surface
   * is from its centre; pole: where the elbow points.
   */
  reach(s: Side, at: Vector3, f: Vector3, n: Vector3, radius: number, pole: Vector3, curl: Curl): void {
    const R = this.rig[s];
    R.upper.quaternion.copy(R.upperRest); R.lower.quaternion.copy(R.lowerRest);
    this.root.updateMatrixWorld(true);
    // the shoulder joint moves where this arm's shoulder should be (the hidden collarbone stretches to it)
    R.upper.position.copy(R.upper.parent!.worldToLocal(v1.copy(this.shoulders[s])));
    R.upper.updateMatrixWorld(true);
    const handQ = FpArms.handTarget(s, R, f, n, new Quaternion());
    // the wrist sits back from the grip by the palm, and off it by the palm's thickness and the grip's radius
    const sc = this.root.scale.x;
    const wrist = v4.copy(at).sub(v1.copy(R.palm).multiplyScalar(sc).applyQuaternion(handQ)).addScaledVector(n, -(0.016 * sc + radius));
    // two bones: shoulder S, elbow E, wrist W
    const S = R.upper.getWorldPosition(new Vector3()), E = R.lower.getWorldPosition(new Vector3()), W = R.hand.getWorldPosition(new Vector3());
    const a = S.distanceTo(E), b = E.distanceTo(W);
    const toT = new Vector3().copy(wrist).sub(S);
    const d = Math.min(Math.max(toT.length(), Math.abs(a - b) + 1e-3), a + b - 1e-3);
    const dir = toT.normalize();
    const cosA = (a * a + d * d - b * b) / (2 * a * d);
    const perp = new Vector3().copy(pole).sub(S); perp.addScaledVector(dir, -perp.dot(dir)).normalize();
    const E2 = new Vector3().copy(S).addScaledVector(dir, a * cosA).addScaledVector(perp, a * Math.sqrt(Math.max(0, 1 - cosA * cosA)));
    // upper arm: turn it so the elbow lands on E2
    this.turnBone(R.upper, v1.copy(E).sub(S).normalize(), v2.copy(E2).sub(S).normalize());
    // forearm: turn it so the wrist lands on the target
    const Wn = R.hand.getWorldPosition(new Vector3());
    const goal = new Vector3().copy(S).addScaledVector(dir, d);
    this.turnBone(R.lower, v1.copy(Wn).sub(E2).normalize(), v2.copy(goal).sub(E2).normalize());
    // share the wrist's roll with the forearm, so the wrist doesn't wring like a towel
    this.setWorldQuat(R.hand, handQ);
    const lw = R.lower.getWorldQuaternion(q1);
    const rel = q2.copy(lw).invert().multiply(handQ); // the hand in the forearm's frame
    const ax = R.foreAxis;
    const proj = v1.set(rel.x, rel.y, rel.z).projectOnVector(ax);
    const twist = new Quaternion(proj.x, proj.y, proj.z, rel.w).normalize();
    const ang = 2 * Math.acos(Math.min(1, Math.abs(twist.w))) * Math.sign(twist.w || 1);
    const axisW = v2.set(twist.x, twist.y, twist.z);
    if (axisW.lengthSq() > 1e-10) {
      axisW.normalize();
      R.lower.quaternion.multiply(q1.setFromAxisAngle(axisW, ang * 0.55));
      R.lower.updateMatrixWorld(true);
    }
    this.setWorldQuat(R.hand, handQ);
    // fingers
    for (const name of [...FINGERS, 'thumb'] as const) {
      const c = curl[name];
      R.joints[name].forEach((j, k) => { j.bone.quaternion.copy(j.rest).multiply(q1.setFromAxisAngle(j.axis, c[k])); });
    }
    R.hand.updateMatrixWorld(true);
  }

  /** Rotates a bone (in world terms) so that its from direction points along to. */
  private turnBone(b: Bone, from: Vector3, to: Vector3): void {
    const dq = q1.setFromUnitVectors(from, to);
    const w = b.getWorldQuaternion(q2);
    this.setWorldQuat(b, q3.copy(dq).multiply(w));
  }

  private setWorldQuat(b: Bone, q: Quaternion): void {
    const pw = b.parent!.getWorldQuaternion(new Quaternion());
    b.quaternion.copy(pw.invert().multiply(q));
    b.updateMatrixWorld(true);
  }

  /**
   * Hands on a gun whose matrix (in camera space) is M: the right hand around the pistol grip,
   * the left under the handguard, or wrapped round the right hand on a pistol. hx, hy, hz move
   * the support hand off its grip (reloads, swaps), in the gun's own space; take is how far it
   * has gone to the magazine.
   */
  holdGun(M: Matrix4, R: number[], L: number[], hx: number, hy: number, hz: number, take: number): void {
    const pistol = Math.abs(L[2] - R[2]) < 0.06;
    for (const sd of ['r', 'l'] as Side[]) {
      if (pistol) this.shoulders[sd].copy(this.pistolSh[sd]).lerp(this.pistolAdsSh[sd], this.adsW);
      else this.shoulders[sd].copy(this.rifleSh[sd]);
    }
    // aimed in with a pistol the arms are drawn a size smaller, so the two hands on the grip
    // read as hands and not as a wall of sleeve across the bottom of the screen
    this.root.scale.setScalar(this.scale * (1 - (pistol ? 0.16 * this.adsW : 0)));
    const pole = pistol && this.adsW > 0;
    const poleR = pole ? poleTmpR.copy(POLE_R).lerp(POLE_PIS_R, this.adsW) : POLE_R;
    const poleL = pole ? poleTmpL.copy(POLE_L).lerp(POLE_PIS_L, this.adsW) : POLE_L;
    const qr = new Quaternion(R[3], R[4], R[5], R[6]), ql = new Quaternion(L[3], L[4], L[5], L[6]);
    const dirIn = (x: number, y: number, z: number, q: Quaternion) => new Vector3(x, y, z).applyQuaternion(q).transformDirection(M);
    this.reach('r', new Vector3(R[0], R[1], R[2]).applyMatrix4(M), dirIn(0, 0, -1, qr), dirIn(-1, 0, 0, qr), 0.014, poleR, CURL_GRIP);
    let f: Vector3, n: Vector3;
    if (pistol) { f = dirIn(0.25, -0.55, -0.8, ql).normalize(); n = dirIn(1, 0, 0.15, ql).normalize(); }
    else { f = dirIn(Math.cos(0.5), Math.sin(0.5), 0, ql); n = dirIn(-Math.sin(0.5), Math.cos(0.5), 0, ql); }
    n.addScaledVector(f, -n.dot(f)).normalize();
    const base = pistol ? CURL_GRIP : CURL_GUARD;
    if (take > 0) {
      // taking the magazine: fingers forward, palm against its side
      f.lerp(dirIn(0, -0.3, -1, ql).normalize(), take).normalize();
      n.lerp(dirIn(1, 0, 0, ql), take);
      n.addScaledVector(f, -n.dot(f)).normalize();
    }
    const at = new Vector3(L[0] + hx, L[1] + hy, L[2] + hz).applyMatrix4(M);
    this.reach('l', at, f, n, pistol ? 0.03 : 0.02, poleL, take > 0 ? mixCurl(base, CURL_TAKE, take) : base);
  }

  /** The middle of a hand's palm in camera space (for tests and tuning). */
  palmAt(s: Side, out = new Vector3()): Vector3 {
    const R = this.rig[s];
    return out.copy(R.palm).applyMatrix4(m1.copy(R.hand.matrixWorld));
  }
}
