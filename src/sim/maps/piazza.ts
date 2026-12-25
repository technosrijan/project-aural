import { buildMap } from '../fromLayout';
import type { Layout } from '../layouts';
import type { MapDef } from '../mapTypes';

// Piazza: a hill town in morning light. Built from the approved top-down layout.
const LOOK: MapDef['look'] = {
  // clear morning: sun low in the south-east, cool blue sky, crisp shadows
  light: {
    sunDir: [0.6, 0.62, 0.42],
    sun: [0xffedd0, 1.6], sky: [0xa9cdf0, 0.66], ground: [0xc3a986, 0.42], bounce: [0xffd8a8, 0.22],
    fog: 0xcfe2f0, fogNear: 60, fogFar: 240, zenith: 0x4a8fe0, horizon: 0xdfeaf4, sunGlow: 0xfff0cc,
  },
  palette: [[0.99, 0.93, 0.80], [0.97, 0.78, 0.48], [0.92, 0.61, 0.46], [0.97, 0.79, 0.72], [0.82, 0.87, 0.74], [0.99, 0.90, 0.62], [0.99, 0.83, 0.67], [0.88, 0.86, 0.81]],
  paletteMix: 0.78,
  // the twist: white and teal tech; cargo cases in white, lights and signs in teal
  mats: { 20: 0xe8907a, 10: 0xd9826c, 8: 0xeee2c8, 19: 0xf6f1e8, 16: 0xd95a3c, 14: 0xb98a5c, 11: 0xffd08a, 22: 0xdfe4e6, 24: 0x4ff0e0 },
  floor: 'paving', inlay: 0x9aa4ad, cladding: 0xe6d6b8,
  // an unpaved lane down the B alley and a garden lot in lower A main, earth with grass in it
  ground: [[28, 4, 36, 30], [-38, 14, -26, 30]], groundTint: [0.86, 0.8, 0.72], groundGrass: 0.55,
  menuView: [2, 2.2, 10, 0.26, 0.12],
  lobby: [37, 1.6, -44, 2.55, 0.12],
  rugs: [],
  wallUnder: 'brick',
  roofs: 'pitched',
  attackZ: 30, defendZ: -56, aX: -14, bX: 14,
  walls: { attack: [0.70, 0.78, 0.90], defend: [0.95, 0.82, 0.55], a: [0.93, 0.66, 0.52], b: [0.62, 0.80, 0.74], mid: [0.95, 0.89, 0.78] },
  accents: { attack: [0.95, 0.74, 0.25], defend: [0.30, 0.56, 0.36], a: [0.16, 0.55, 0.56], b: [0.80, 0.33, 0.22], mid: [0.25, 0.46, 0.72] },
  siteA: 0xb2d8cf, siteB: 0xf1bea6,
  siteRectA: [-40, -50, -14, -22], siteRectB: [14, -46, 40, -10],
  cobbleA: [0.50, 0.60, 0.59], cobbleB: [0.72, 0.57, 0.50], borderA: [0.10, 0.48, 0.45], borderB: [0.80, 0.30, 0.16],
  deck: [-24, 30, 24, 47],
  floorTint: 0xcbbda4,
  skyline: [[0.95, 0.86, 0.70], [0.92, 0.70, 0.56], [0.70, 0.83, 0.80]],
  // enamel street plaques: cream with teal lettering
  signs: { bg: 0xf4efe3, fg: 0x17585a, edge: 0x17585a },
};

const LAYOUT: Layout = {
  id: 'piazza', name: 'Piazza',
  open: [
    [-24, 30, 24, 47],                         // attacker spawn
    [-36, 34, -22, 40], [22, 34, 36, 40],      // spawn exits A and B
    [-38, -16, -26, 38],                       // A Main
    [-31, -22, -26, -16],                      // A Arch (choke)
    [-40, -50, -14, -22],                      // A site
    [-22, -12, -12, -8], [-22, -22, -18, -12], // A Link
    [-4, 8, 4, 30],                            // Mid Street
    [-14, -18, 12, 8],                         // Mid Plaza
    [2, -24, 8, -18],                          // Mid Arch (choke)
    [-10, -44, 10, -24],                       // Mid Top
    [-14, -38, -10, -33], [10, -42, 14, -37],  // Mid Top doors to A and B
    [28, -4, 36, 38],                          // B Alley
    [28, -10, 32, -4],                         // B Gate (choke)
    [14, -46, 40, -10],                        // B site
    [22, 12, 27, 34], [14, 6, 27, 12], [14, -10, 19, 6], // B Hall (covered, bends)
    [-18, -70, 18, -56],                       // defender spawn
    [-18, -56, -12, -52], [-26, -54, -12, -50], // defender exit to A
    [-10, -56, -4, -44],                       // defender exit to Mid Top
    [16, -56, 22, -50], [22, -54, 30, -46],    // defender exit to B
  ],
  solid: [
    [-38, 6, -31, 9], [-33, -6, -26, -3], [-38, 16, -35, 22], [-38, -16, -33, -11],
    [28, 12, 33, 16], [31, 22, 36, 26], [31, 0, 36, 4],
    [20, -16, 27, -10],                        // B Front: a house splitting the site's two ways in
  ],
  cover: [
    [-21, -31, -18, -28, 2.0], [-18, -30, -16.5, -28.5, 1.1], [-34, -30, -31, -28.5, 1.4],
    [-31.5, -27.5, -23.5, -25, 2.4], [3, -16, 7, -14, 2.4],
    [-8, -39, -6.5, -30.5, 3.0], [6.5, -43, 8, -36, 3.0],
    [14, -38, 21, -36, 2.4],
    [-2, -5, 2, -1.5, 2.2], [-10, 0, -7, 2, 1.1], [6.5, -11.5, 9, -10, 1.8],
    [-6, -34, -3, -31, 1.1], [4, -30, 6, -28, 2.0], [-2, -35, 2, -29, 2.4],
    [24, -22, 26.5, -20, 1.1], [29, -19, 31.5, -17.5, 1.1], [30.5, -24, 33, -21.5, 2.2], [31.5, -15, 34.5, -12.5, 2.2], [19, -38, 22, -35, 1.4],
    [15, -2, 17.5, 2, 1.1], [-3, 32, 3, 41, 2.6], [-20, 40, -17, 43, 1.1], [17, 40, 20, 43, 1.1],
    // the Loggia's columns along the front of the raised arcade at the back of A
    [-34.3, -44.6, -33.7, -44, 4.2], [-30.8, -44.6, -30.2, -44, 4.2], [-24.6, -44.6, -24, -44, 4.2],
  ],
  window: [[12, 1, 14, 4]],
  // the Loggia: a raised arcade along the back of A with a roof on columns; the Balcony over B
  plat: [{ r: [-40, -50, -24, -44], h: 1.8 }, { r: [32, -46, 40, -38], h: 1.6 }],
  stairs: [[-38, -44, -35, -40], [-29, -44, -26, -40], [34, -38, 38, -34]],
  roof: [[22, 12, 27, 34], [14, 6, 27, 12], [14, -10, 19, 6], [-40, -50, -24, -44]],
  canopy: [],
  bridges: [[-4, 13, 4, 16.5], [-31, -21.5, -26, -18.5]],
  landmarks: [
    { kind: 'clocktower', r: [-1, -12, 4, -7], h: 22 },   // seen from every lane: the map's compass
    { kind: 'fountain', r: [-29, -36, -24, -31], h: 1.0 }, // the heart of A
    { kind: 'tram', r: [19.5, -30.6, 32.5, -27.8], h: 3.0 },   // the big cover in the middle of B
  ],
  rise: [
    [-41, -72, -12, -50, 11.6], [14, -72, 41, -46, 10.8], // tall backdrops behind both sites
    [-14, -20, 14, 10, 6.0],                               // low houses round the plaza so the tower stands out
    [-41, -44, -38, -20, 9.6], [36, -10, 41, 40, 8.6],
  ],
  callouts: [
    { text: '◀ A', x: -14, z: 30.6 }, { text: 'MID ▲', x: -7, z: 30.6 }, { text: 'B ▶', x: 13, z: 30.6 },
    { text: 'A MAIN', x: -27, z: 22 }, { text: 'A ARCH', x: -27, z: -14 }, { text: 'A LINK', x: -16, z: -10 },
    { text: 'MID STREET', x: 3.5, z: 22 }, { text: 'PLAZA', x: -13.5, z: 3 }, { text: 'MID ARCH', x: 7.5, z: -21 },
    { text: 'MID TOP', x: -9.5, z: -26 }, { text: 'LOGGIA', x: -38, z: -38 }, { text: 'A SITE', x: -14.5, z: -40 }, { text: 'B SITE', x: 14.5, z: -24 },
    { text: 'B ALLEY', x: 35.5, z: 18 }, { text: 'B GATE', x: 31.5, z: -7 }, { text: 'B HALL', x: 26.5, z: 25 },
    { text: 'TRAM', x: 39.5, z: -24 }, { text: 'BALCONY', x: 30, z: -44 }, { text: 'B FRONT', x: 19.5, z: -13 },
  ],
  siteA: [-40, -50, -14, -22], siteB: [14, -46, 40, -10],
  atk: [-24, 30, 24, 47], dfn: [-18, -70, 18, -56],
  nodes: [
    { name: 'DS', x: 0, z: -63 },
    { name: 'S0', x: 0, z: 44.5 },
    { name: 'AHEAVEN', x: -36, z: -46, watch: [-28.5, -22], post: true },
    { name: 'ABOX', x: -19.5, z: -33.5, watch: [-24, -20], post: true },
    { name: 'ADEEP', x: -28, z: -47, watch: [-28.5, -22], post: true },
    { name: 'MTOP', x: -3, z: -40, watch: [5, -22], post: true },
    { name: 'BBALC', x: 36, z: -42, watch: [30, -12], post: true },
    { name: 'BSPLIT', x: 24, z: -32, watch: [16.5, -12], post: true },
    { name: 'AMAIN', x: -29, z: 13 },
    { name: 'AARCH', x: -28.5, z: -19 },
    { name: 'MIDST', x: 0, z: 18 },
    { name: 'MPLAZA', x: -6, z: -3 },
    { name: 'BALLEY', x: 32, z: 8 },
    { name: 'BHALL', x: 16.5, z: -6 },
    { name: 'BSITE', x: 27, z: -22 },
  ],
  pushTargets: ['AMAIN', 'AARCH', 'MIDST', 'MPLAZA', 'BALLEY', 'BHALL', 'S0'],
  wallCheck: ['MIDST', 'AMAIN'],
  bench: ['S0', 'AMAIN', 'AARCH', 'ABOX', 'DS', 'BSPLIT', 'BSITE', 'BALLEY', 'S0'],
};

/** Built when this map is picked; the module itself only holds data, so fetching it ahead is cheap. */
export default function make(): MapDef {
  return buildMap(LAYOUT, LOOK, 11);
}
