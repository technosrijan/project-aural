import { buildMap } from '../fromLayout';
import { BAZAAR_LAYOUT } from '../layouts';

// Bazaar: a desert market at golden hour. Built from the approved top-down layout.
export const BAZAAR = buildMap(BAZAAR_LAYOUT, {
  // golden hour: low orange sun from the west, long shadows, cool blue sky fill, warm haze
  light: {
    sunDir: [-0.72, 0.45, 0.22],
    sun: [0xffbd80, 1.8], sky: [0x9fb8dc, 0.6], ground: [0xd4a272, 0.5], bounce: [0xffa860, 0.34],
    fog: 0xf0caa2, fogNear: 45, fogFar: 210, zenith: 0x5878c0, horizon: 0xf8d2a4, sunGlow: 0xffb066,
  },
  palette: [[1.0, 0.98, 0.94], [0.97, 0.87, 0.69], [0.91, 0.71, 0.53], [0.84, 0.91, 0.97], [0.96, 0.81, 0.71], [0.93, 0.73, 0.45], [0.93, 0.96, 0.99], [0.89, 0.83, 0.67]],
  paletteMix: 0.6,
  // the twist: warm orange and copper tech; cargo cases in orange, lights and banners in amber
  mats: { 8: 0xe9d0a2, 19: 0x8a5a3a, 16: 0xe0a040, 14: 0x9a6a44, 2: 0xc98d58, 10: 0xd8bf94, 20: 0xd8bf94, 11: 0xffb04a, 22: 0xe07a34, 24: 0xffa040 },
  floor: 'terracotta', inlay: 0xc0794a, cladding: 0x9a8b7c,
  // dusty market ground in the B market and the lower A long; patterned runners down Mid Street, in the Souk and the Square
  ground: [[24, -2, 38, 38], [-38, 6, -30, 38]], groundTint: [1.22, 1.1, 0.94], groundGrass: 0,
  menuView: [0, 2.3, 31.5, 0, 0.03],
  rugs: [[-1.4, 17, 1.4, 31], [-5.6, -11.2, 3.6, 1.2], [-4.2, -40.2, 4.2, -31.8]],
  wallUnder: 'stone',
  roofs: 'flat',
  attackZ: 32, defendZ: -58, aX: -14, bX: 16,
  walls: { attack: [0.92, 0.82, 0.66], defend: [0.72, 0.74, 0.88], a: [0.97, 0.82, 0.52], b: [0.88, 0.60, 0.46], mid: [0.98, 0.95, 0.88] },
  accents: { attack: [0.78, 0.26, 0.20], defend: [0.92, 0.70, 0.22], a: [0.13, 0.42, 0.72], b: [0.10, 0.58, 0.58], mid: [0.16, 0.50, 0.66] },
  siteA: 0xf3d58c, siteB: 0x9fcfd0,
  siteRectA: [-40, -52, -14, -28], siteRectB: [16, -50, 40, -10],
  cobbleA: [0.90, 0.78, 0.56], cobbleB: [0.58, 0.72, 0.74], borderA: [0.85, 0.55, 0.12], borderB: [0.10, 0.45, 0.62],
  deck: [-20, 32, 20, 47],
  floorTint: 0xf2e6d6,
  skyline: [[0.97, 0.90, 0.76], [0.95, 0.76, 0.55], [0.82, 0.86, 0.92]],
  // glazed tile plaques: cobalt with cream lettering and a brass rim
  signs: { bg: 0x1f4f9a, fg: 0xfbf1dc, edge: 0xc99a4a },
}, 23);
