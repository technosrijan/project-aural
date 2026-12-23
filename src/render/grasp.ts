import { Bone, Object3D, Quaternion, Vector3 } from 'three';

/**
 * How an agent with a real hand (finger joints from the artist-made body) closes it on a gun: the
 * trigger hand round the grip, the other under a handguard, or cupped round a pistol grip. Each
 * finger is its flat hand's joints bent by so much (radians), the thumb with a turn of its own.
 */
type Finger = [number, number, number];
interface Grasp { index: Finger; middle: Finger; ring: Finger; pinky: Finger; thumb: [[number, number, number], number, number] }
const GRIP: Grasp = { index: [0.35, 0.75, 0.45], middle: [1.25, 1.25, 0.7], ring: [1.3, 1.25, 0.7], pinky: [1.3, 1.2, 0.7], thumb: [[0.15, 0.1, -0.25], 0.45, 0.35] };
const WRAP: Grasp = { index: [0.75, 0.85, 0.5], middle: [0.85, 0.9, 0.5], ring: [0.9, 0.9, 0.55], pinky: [0.95, 0.9, 0.55], thumb: [[0, 0, 0.1], 0.2, 0.2] };
const CUP: Grasp = { index: [1, 1, 0.6], middle: [1.05, 1.05, 0.6], ring: [1.1, 1.05, 0.6], pinky: [1.1, 1, 0.6], thumb: [[0.1, 0, -0.1], 0.1, 0.1] };
const SPREAD: Record<string, number> = { index: 0.06, middle: 0, ring: -0.05, pinky: -0.1 };
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

/** the finger joints of one body, each with where it goes for the grip and for either way of supporting */
export class Fingers {
  private readonly bones: { b: Bone; long: Quaternion; short: Quaternion }[] = [];
  /** body: a fresh copy, still standing as it was built, with its hands flat */
  constructor(body: Object3D) {
    for (const s of ['l', 'r'] as const) for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb'] as const) for (let k = 1; k <= 3; k++) {
      const b = body.getObjectByName(`${f}_0${k}_${s}`) as Bone | undefined;
      if (b) this.bones.push({ b, long: bend(b.quaternion, s === 'l' ? WRAP : GRIP, f, k, s === 'l' ? 1 : -1), short: bend(b.quaternion, s === 'l' ? CUP : GRIP, f, k, s === 'l' ? 1 : -1) });
    }
  }
  close(pistol: boolean, k: number): void {
    for (const j of this.bones) { const q = pistol ? j.short : j.long; if (k > 0.995) j.b.quaternion.copy(q); else j.b.quaternion.slerp(q, k); }
  }
}
function bend(flat: Quaternion, g: Grasp, f: keyof Grasp, k: number, side: number): Quaternion {
  const q = flat.clone(), t = new Quaternion();
  if (f === 'thumb') {
    const [turn, b2, b3] = g.thumb;
    if (k === 1) return q.multiply(t.setFromAxisAngle(X, turn[0])).multiply(t.setFromAxisAngle(Y, side * turn[1])).multiply(t.setFromAxisAngle(Z, side * turn[2]));
    return q.multiply(t.setFromAxisAngle(X, k === 2 ? b2 : b3));
  }
  if (k === 1) q.multiply(t.setFromAxisAngle(Z, side * SPREAD[f]));
  return q.multiply(t.setFromAxisAngle(X, g[f][k - 1]));
}
