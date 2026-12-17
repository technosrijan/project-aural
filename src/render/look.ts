import { Color, Vector3 } from 'three';
import { BAKE_DEFAULTS } from './worldBake';

/**
 * One place for the light and colour of the scene, shared by the world shader,
 * the sky, the characters and the gun so they all sit in the same light.
 * Colours are given in sRGB and converted to linear by three.
 */
export const LOOK = {
  sunDir: new Vector3(...BAKE_DEFAULTS.sunDir).normalize(),
  /** linear radiance the world shader uses; Lambert materials get it times pi */
  sun: new Color(0xfff0d8).multiplyScalar(1.55),
  sky: new Color(0x9cc3e6).multiplyScalar(0.62),
  ground: new Color(0xb39c7c).multiplyScalar(0.42),
  bounce: new Color(0xffc995).multiplyScalar(0.2),
  fog: new Color(0xcfdae3),
  fogNear: 55,
  fogFar: 230,
  zenith: new Color(0x4f8fd0),
  horizon: new Color(0xd9e4ec),
};
