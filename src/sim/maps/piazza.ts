import { buildMap } from '../fromLayout';
import { PIAZZA_LAYOUT } from '../layouts';

// Piazza: a hill town in morning light. Built from the approved top-down layout.
export const PIAZZA = buildMap(PIAZZA_LAYOUT, {
  attackZ: 30, defendZ: -56, aX: -14, bX: 14,
  walls: { attack: [0.70, 0.78, 0.90], defend: [0.95, 0.82, 0.55], a: [0.93, 0.66, 0.52], b: [0.62, 0.80, 0.74], mid: [0.95, 0.89, 0.78] },
  accents: { attack: [0.95, 0.74, 0.25], defend: [0.30, 0.56, 0.36], a: [0.16, 0.55, 0.56], b: [0.80, 0.33, 0.22], mid: [0.25, 0.46, 0.72] },
  siteA: 0xb2d8cf, siteB: 0xf1bea6,
  siteRectA: [-40, -50, -14, -22], siteRectB: [14, -46, 40, -10],
  cobbleA: [0.80, 0.90, 0.86], cobbleB: [0.98, 0.86, 0.78], borderA: [0.10, 0.48, 0.45], borderB: [0.80, 0.30, 0.16],
  deck: [-24, 30, 24, 47],
  floorTint: 0xe2d2b4,
  skyline: [[0.95, 0.86, 0.70], [0.92, 0.70, 0.56], [0.70, 0.83, 0.80]],
}, 11);
