import { buildMap } from '../fromLayout';
import { BAZAAR_LAYOUT } from '../layouts';

// Bazaar: a desert market at golden hour. Built from the approved top-down layout.
export const BAZAAR = buildMap(BAZAAR_LAYOUT, {
  attackZ: 32, defendZ: -58, aX: -14, bX: 16,
  walls: { attack: [0.92, 0.82, 0.66], defend: [0.72, 0.74, 0.88], a: [0.97, 0.82, 0.52], b: [0.88, 0.60, 0.46], mid: [0.98, 0.95, 0.88] },
  accents: { attack: [0.78, 0.26, 0.20], defend: [0.92, 0.70, 0.22], a: [0.13, 0.42, 0.72], b: [0.10, 0.58, 0.58], mid: [0.16, 0.50, 0.66] },
  siteA: 0xf3d58c, siteB: 0x9fcfd0,
  siteRectA: [-40, -52, -14, -28], siteRectB: [16, -50, 40, -10],
  cobbleA: [0.98, 0.92, 0.78], cobbleB: [0.86, 0.93, 0.94], borderA: [0.85, 0.55, 0.12], borderB: [0.10, 0.45, 0.62],
  deck: [-20, 32, 20, 47],
  floorTint: 0xead8b4,
  skyline: [[0.97, 0.90, 0.76], [0.95, 0.76, 0.55], [0.82, 0.86, 0.92]],
}, 23);
