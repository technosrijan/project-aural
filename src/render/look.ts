import { Color, Vector3 } from 'three';
import { MAP } from '../sim/map';
import type { Lit } from '../sim/mapTypes';

/**
 * One place for the light and colour of the scene, shared by the world shader,
 * the sky, the characters and the gun so they all sit in the same light.
 * Each map has its own time of day (MapLook.light). Colours are given in sRGB
 * and converted to linear by three.
 */
const L = MAP.look.light;
const lit = (c: Lit) => new Color(c[0]).multiplyScalar(c[1]);

export const LOOK = {
  sunDir: new Vector3(...L.sunDir).normalize(),
  /** linear radiance the world shader uses; Lambert materials get it times pi */
  sun: lit(L.sun),
  sky: lit(L.sky),
  ground: lit(L.ground),
  bounce: lit(L.bounce),
  fog: new Color(L.fog),
  fogNear: L.fogNear,
  fogFar: L.fogFar,
  zenith: new Color(L.zenith),
  horizon: new Color(L.horizon),
  sunGlow: new Color(L.sunGlow),
  /** the raw values, for three's lights (characters, effects) */
  raw: L,
};
