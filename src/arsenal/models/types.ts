import type { BufferGeometry } from 'three';
import type { V3 } from '../kit';

/** How the action moves when the gun fires. */
export const enum Action { Carrier = 0, Slide = 1, Pump = 2, Bolt = 3, Cylinder = 4 }

/** A built gun: geometry per moving part plus the points the game needs. */
export interface GunModel {
  parts: Map<string, BufferGeometry>;
  /** height of the sight line in gun space (what aiming lines up with the eye) */
  sightY: number;
  /** muzzle point (z is negative) for the flash */
  muzzle: V3;
  /** where casings come out */
  port: V3;
  action: Action;
  /** pivot of the action part (a bolt turns about the bore, a cylinder about its axis) */
  pivot: V3;
  /** on reload the support hand moves by this much to take hold of the magazine */
  grab?: V3;
  /** named frames (x, y, z, qx, qy, qz, qw): gripR, gripL, magWell... for the first-person arms */
  points: Record<string, number[]>;
}
