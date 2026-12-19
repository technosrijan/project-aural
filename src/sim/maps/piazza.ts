import { buildMap } from '../fromLayout';
import { PIAZZA_LAYOUT } from '../layouts';

// Piazza: a hill town in morning light. Built from the approved top-down layout.
export const PIAZZA = buildMap(PIAZZA_LAYOUT, {
  // clear morning: sun low in the south-east, cool blue sky, crisp shadows
  light: {
    sunDir: [0.6, 0.62, 0.42],
    sun: [0xfff1dc, 1.5], sky: [0xa9cdf0, 0.66], ground: [0xc3a986, 0.42], bounce: [0xffd8a8, 0.22],
    fog: 0xd8e5f0, fogNear: 60, fogFar: 240, zenith: 0x4a8fe0, horizon: 0xdfeaf4, sunGlow: 0xfff0cc,
  },
  palette: [[0.99, 0.93, 0.80], [0.97, 0.78, 0.48], [0.92, 0.61, 0.46], [0.97, 0.79, 0.72], [0.82, 0.87, 0.74], [0.99, 0.90, 0.62], [0.99, 0.83, 0.67], [0.88, 0.86, 0.81]],
  paletteMix: 0.55,
  // the twist: white and teal tech; cargo cases in white, lights and signs in teal
  mats: { 20: 0xe8907a, 10: 0xd9826c, 8: 0xeee2c8, 19: 0xf6f1e8, 16: 0xd95a3c, 14: 0xb98a5c, 11: 0x7ff6ea, 22: 0xdfe4e6, 24: 0x4ff0e0 },
  floor: 'concrete', inlay: 0x9aa4ad, cladding: 0xd7dde0,
  // an unpaved lane down the B alley and a garden lot in lower A main, earth with grass in it
  ground: [[28, 4, 36, 30], [-38, 14, -26, 30]], groundTint: [0.86, 0.8, 0.72], groundGrass: 0.55,
  menuView: [0, 2.3, 29.5, 0, 0.03],
  rugs: [],
  wallUnder: 'brick',
  roofs: 'pitched',
  attackZ: 30, defendZ: -56, aX: -14, bX: 14,
  walls: { attack: [0.70, 0.78, 0.90], defend: [0.95, 0.82, 0.55], a: [0.93, 0.66, 0.52], b: [0.62, 0.80, 0.74], mid: [0.95, 0.89, 0.78] },
  accents: { attack: [0.95, 0.74, 0.25], defend: [0.30, 0.56, 0.36], a: [0.16, 0.55, 0.56], b: [0.80, 0.33, 0.22], mid: [0.25, 0.46, 0.72] },
  siteA: 0xb2d8cf, siteB: 0xf1bea6,
  siteRectA: [-40, -50, -14, -22], siteRectB: [14, -46, 40, -10],
  cobbleA: [0.60, 0.72, 0.70], cobbleB: [0.86, 0.68, 0.60], borderA: [0.10, 0.48, 0.45], borderB: [0.80, 0.30, 0.16],
  deck: [-24, 30, 24, 47],
  floorTint: 0xd6c8b0,
  skyline: [[0.95, 0.86, 0.70], [0.92, 0.70, 0.56], [0.70, 0.83, 0.80]],
  // enamel street plaques: cream with teal lettering
  signs: { bg: 0xf4efe3, fg: 0x17585a, edge: 0x17585a },
}, 11);
