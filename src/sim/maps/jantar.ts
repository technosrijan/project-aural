import { buildMap } from '../fromLayout';
import type { Layout } from '../layouts';
import { Mat, type MapDef } from '../mapTypes';

// Jantar: the old observatory of Jaipur at nine in the morning. The great sundial fills the middle
// court; its slanting edge points at the pole and its shadow lies on the nine o'clock line of the west
// dial, as it does there. As in the city: Tripolia Bazaar and its gate to the south, the City Palace to
// the north, Johari Bazaar running up the east side to the square under the Hawa Mahal.
// The idea of the map: climb the sundial's own stair to a landing over the court, or pass under it.
const LOOK: MapDef['look'] = {
  // nine o'clock at an equinox, 27 degrees north: the sun is 45 degrees of hour angle east of the meridian, and
  // full on the front of the Hawa Mahal
  light: {
    sunDir: [0.7071, 0.6290, 0.3239],
    sun: [0xffe6bc, 1.5], sky: [0x9cc4f4, 0.76], ground: [0xe4ccb6, 0.42], bounce: [0xffdcc8, 0.22],
    fog: 0xf0dccb, fogNear: 90, fogFar: 380, zenith: 0x2b6fc4, horizon: 0xf6e2cc, sunGlow: 0xffdca4,
  },
  // the pink city: rose, terracotta rose, salmon, and a few in ochre and cream
  palette: [[0.92, 0.56, 0.46], [0.87, 0.48, 0.39], [0.94, 0.63, 0.51], [0.90, 0.53, 0.44], [0.95, 0.70, 0.50], [0.85, 0.46, 0.38], [0.93, 0.59, 0.49], [0.96, 0.78, 0.60]],
  paletteMix: 0.78,
  mats: {
    [Mat.Stone]: 0xf0dfbf,    // stone: the observatory's ochre lime
    [Mat.Accent]: 0x1f7f7a,   // accent: peacock green
    [Mat.Roof]: 0xe6c4a4,      // the ceilings: smooth lime
    [Mat.Lamp]: 0xffcf7a,
    [Mat.Metal]: 0x8a7a5c,    // brass gone dull
    [Mat.Trim]: 0xecd3a8,     // steps and copings: pale sandstone
    [Mat.Plank]: 0xa87a4e, [Mat.Cover]: 0xe2b684, [Mat.Bark]: 0x8a6a4c,
    [Mat.Frame]: 0xfff8ee,    // the painted white borders, and marble
    [Mat.RoofTile]: 0xd98a72,
    [Mat.Vent]: 0xffffff, [Mat.Solar]: 0xffffff, [Mat.Hazard]: 0xffffff, [Mat.Case]: 0xffffff,
  },
  // jharokha window, dial scale, painted flowers, peacock gate; and ceilings of smooth cut stone in place of tiles
  own: { [Mat.Roof]: 15, [Mat.Vent]: 20, [Mat.Solar]: 23, [Mat.Hazard]: 19, [Mat.Case]: 22 },
  floor: 'paving', inlay: 0xc06a4e, cladding: 0xb9705a,
  ground: [[-16, -20, 16, 14]], groundTint: [1.22, 1.14, 1.0], groundGrass: 0.6,
  menuView: [38.5, 2.2, -18, 1.0, 0.16],
  lobby: [39, 0, -17.5, 1.05, 0.16],
  rugs: [],
  wallUnder: 'stone',
  roofs: 'flat',
  pink: true,
  crates: 'wood',
  siteTrim: 'brass',
  backdrop: 'town',
  attackZ: 34, defendZ: -56, aX: -18, bX: 17,
  walls: { attack: [0.93, 0.58, 0.47], defend: [0.95, 0.72, 0.55], a: [0.93, 0.62, 0.48], b: [0.90, 0.52, 0.44], mid: [0.94, 0.62, 0.50] },
  accents: { attack: [0.90, 0.58, 0.12], defend: [0.16, 0.26, 0.56], a: [0.10, 0.42, 0.46], b: [0.78, 0.14, 0.28], mid: [0.84, 0.36, 0.10] },
  siteA: 0xf0ddb8, siteB: 0xe8b8a0,
  siteRectA: [-38, -46, -20, -18], siteRectB: [20.5, -46, 38, -20],
  cobbleA: [0.80, 0.68, 0.50], cobbleB: [0.80, 0.61, 0.50], borderA: [0.12, 0.42, 0.44], borderB: [0.74, 0.20, 0.22],
  deck: [0, 0, 0, 0],
  floorTint: 0xe0bfa2,
  skyline: [[0.90, 0.58, 0.48], [0.94, 0.70, 0.54], [0.86, 0.50, 0.42]],
  // enamel plates: deep blue, white letters
  signs: { bg: 0x1c3f78, fg: 0xfff6e6, edge: 0xf2c25a },
};

const LAYOUT: Layout = {
  id: 'jantar', name: 'Jantar',
  open: [
    [-14, 36, 14, 47],                         // attacker spawn: Tripolia Bazaar
    [-30, 38, -14, 44], [14, 38, 30, 44],      // spawn exits west and east
    [-4, 31, 4, 36], [-2.5, 25, 2.5, 31],      // Tripolia Gate
    [-6, 14, 6, 25],                           // the Walk up to the observatory
    [-16, -20, 16, 14],                        // the Samrat Court, round the great sundial
    [-38, 12, -30, 44],                        // Kite Street (A lane)
    [-38, 4, -23, 12],                         // the Kite Yard
    [-29, -14, -23, 4],                        // A Main
    [-23, -9, -16, -3],                        // the Astronomers' House: court to A Main
    [-40, -50, -18, -14],                      // A site: the Yantra Court
    [-18, -43, -12, -37],                      // A to the palace
    [-12, -46, 8, -28],                        // the Peacock Court of the City Palace
    [-10, -28, -5, -20],                        // the Moon Gate: palace to the Samrat Court
    [8, -37, 12, -33],                         // palace to the Hawa Mahal
    [12, -44, 17, -24],                        // inside the Hawa Mahal
    [11, -24, 15, -20],                        // the Samrat Court to the Hawa Mahal
    [17, -44, 18.5, -41],                      // its door onto the square
    [30, 12, 38, 44],                          // Johari Bazaar (B lane)
    [22, 4, 38, 12],                           // the Jewellers' corner
    [22, -16, 28, 4],                          // B Main
    [16, -6, 22, 0],                           // the Katla: court to B Main
    [18.5, -50, 40, -16],                      // B site: the square under the Hawa Mahal
    [-16, -70, 16, -58],                       // defender spawn: under the Moon Palace
    [1, -58, 6, -46],                         // defender exit to the Peacock Court
    [-24, -66, -16, -60], [-24, -60, -18, -50], // defender exit to A
    [16, -66, 34, -60], [28, -60, 34, -50],    // defender exit to B
  ],
  solid: [],
  cover: [
    // Tripolia Bazaar
    [-3, 39.5, 3, 43, 2.4], [-11, 41, -8, 43.5, 1.1], [8, 41, 11, 43.5, 1.1], [16, 38, 19, 40.6, 2.2],
    // the Walk
    [-3.2, 17.4, 1, 19.2, 2.2], [3.6, 21.5, 6, 24, 1.1], [-6, 22, -4, 24, 1.1],
    // the Samrat Court: garden walls in the four quarters, crates
    [-11, 6, -6.5, 8, 2.2], [8, 4, 10.5, 6.5, 1.1], [6, -3.5, 9, -1.5, 2.2], [-7, -5.8, -3.2, -3.8, 2.2], [-15.8, -9, -13.6, -6.5, 1.1], [12.5, -19, 15, -17, 1.1], [-13, -19.2, -10, -17.2, 2.2],
    // Kite Street and the Yard
    [-38, 32, -35.5, 34.5, 1.1], [-32.5, 22, -30, 25, 2.2], [-37.5, 5, -34.5, 7, 1.1], [-31, 9.5, -28.5, 12, 2.2],
    // A Main, the Astronomers' House
    [-29, -5, -26.5, -2.5, 2.2], [-21.5, -9, -19, -7, 1.1],
    // the Yantra Court
    [-24.6, -48.5, -21.4, -46, 2.2], [-20.5, -30, -18.2, -27, 2.2], [-40, -21, -37.6, -18.5, 1.1], [-28, -44, -25.5, -41.5, 1.1],
    // the Peacock Court
    [-9.8, -33.5, -6, -31, 2.2], [-11, -45.5, -8, -43, 2.2], [-2, -39, 1.5, -35.5, 2.4],
    // inside the Hawa Mahal
    [12, -31, 14, -29, 1.1], [14.8, -39.5, 17, -37.8, 2.2],
    // Johari Bazaar, the corner and B Main
    [30, 30, 32.5, 32.5, 1.1], [35.5, 4, 38, 6.5, 1.1], [27.5, 7, 30.5, 9.5, 2.2], [22, -9.5, 24.4, -7, 2.2],
    // the square: flower stalls and crates
    [20, -22, 23, -19.5, 2.2], [37.4, -24, 40, -21, 2.2], [21.5, -47.5, 24.5, -45, 1.1], [27, -46.8, 30, -44.4, 2.2], [32.5, -41, 35, -38.5, 1.1], [22, -39, 24.5, -36.5, 1.1],
  ],
  window: [[17, -36.5, 18.5, -34.5], [17, -31, 18.5, -29], [17, -26.5, 18.5, -24.5]],   // the Hawa Mahal's low windows, onto the square
  plat: [
    { r: [-1.6, -2.6, 1.6, 3.4], h: 3.4, deck: true },   // the landing on the great sundial, with a way through under it
    { r: [-40, -50, -31, -44], h: 2.2 },                 // the Digamsa terrace at the back of A
    { r: [30, -50, 40, -46], h: 2.4 },                   // a merchant's terrace over the square
  ],
  stairs: [[-1.6, 3.4, 1.6, 10], [-39, -44, -35.5, -40.5], [36, -46, 39.5, -42]],
  roof: [[12, -44, 17, -24], [-23, -9, -16, -3], [16, -6, 22, 0]],
  canopy: [],
  bridges: [[-2.5, 26, 2.5, 30], [-10, -24.5, -5, -22], [-16.5, -43, -14, -37]],   // Tripolia Gate, the Moon Gate, the Peacock Gate
  landmarks: [
    { kind: 'samrat', r: [-1.6, -17, 1.6, -2.6], h: 13.91 },
    { kind: 'hawamahal', r: [17, -47, 18.5, -19], h: 16 },
    { kind: 'ramyantra', r: [-34, -36, -24, -26], h: 4.2 },
    { kind: 'rashi', r: [-37.5, -31, -36, -28], h: 2.0 }, { kind: 'rashi', r: [-25.5, -21, -24, -18], h: 2.0 }, { kind: 'rashi', r: [-33.5, -22, -32, -19], h: 2.0 }, { kind: 'rashi', r: [-22, -40.5, -20.5, -37.5], h: 2.0 },
    { kind: 'bowl', r: [-12.5, 9.5, -9, 13], h: 1.15 }, { kind: 'bowl', r: [10, -4.5, 13.5, -1], h: 1.15 },
    { kind: 'chakra', r: [6.5, 10.2, 10.7, 11], h: 3.6 },
    { kind: 'rickshaw', r: [35.8, 22, 37.4, 25.2], h: 1.9 }, { kind: 'rickshaw', r: [30, -26.5, 31.6, -23.3], h: 1.9 },
    { kind: 'fountain', r: [27, -36, 31, -32], h: 1.0 },
  ],
  rise: [
    [-41, -72, 41, -62, 14.5],                 // the City Palace behind the defenders
    [16.5, -51, 18.6, -16, 6.6], [8, -51, 18.6, -24, 5.6], // the walls the Hawa Mahal stands on
    [-6, 25, 6, 31, 8.4],                      // Tripolia Gate
    [-23, -3, -16, 12, 6.2], [16, 0, 22, 14, 6.4], [28, -16, 41, 4, 7.2], [-16, 14, -6, 36, 7.4], [6, 14, 16, 36, 7.0],
    [-41, -50, -38, 12, 5.4], [38, -52, 41, 44, 7.6],
    [-18, -37, -12, -14, 6.2], [-23, -28, -16, -9, 5.8],
  ],
  callouts: [
    { text: '◀ A', x: -14, z: 36.6 }, { text: 'MID ▲', x: -3.5, z: 35.6 }, { text: 'B ▶', x: 14, z: 36.6 },
    { text: 'KITE STREET', x: -30.5, z: 30 }, { text: 'KITE YARD', x: -33, z: 11.5 }, { text: 'A MAIN', x: -23.5, z: -11.5 },
    { text: 'ASTRONOMERS', x: -20, z: -8.5 }, { text: 'YANTRA COURT', x: -18.5, z: -24 }, { text: 'TERRACE', x: -40, z: -42 },
    { text: 'TRIPOLIA GATE', x: 0, z: 34 }, { text: 'SUNDIAL', x: -10, z: 13.5 }, { text: 'PEACOCK COURT', x: 7.5, z: -42 },
    { text: 'MOON GATE', x: -5.5, z: -25 }, { text: 'HAWA MAHAL', x: 12.5, z: -40 }, { text: 'JOHARI BAZAAR', x: 37.5, z: 30 },
    { text: 'JEWELLERS', x: 37.5, z: 8 }, { text: 'B MAIN', x: 27.5, z: -11 }, { text: 'KATLA', x: 19, z: -0.5 },
    { text: 'WIND SQUARE', x: 39.5, z: -34 },
  ],
  siteA: [-40, -50, -18, -14], siteB: [18.5, -50, 40, -16],
  atk: [-14, 36, 14, 47], dfn: [-16, -70, 16, -58],
  nodes: [
    { name: 'DS', x: 0, z: -64 },
    { name: 'S0', x: 0, z: 45.5 },
    { name: 'ATERR', x: -36, z: -47, watch: [-26, -14], post: true },
    { name: 'ARAM', x: -29.5, z: -39, watch: [-26, -14], post: true },
    { name: 'ALINK', x: -21, z: -34, watch: [-24, -14], post: true },
    { name: 'MCHOWK', x: 1, z: -31, watch: [-7.5, -20], post: true },
    { name: 'BTERR', x: 33, z: -48, watch: [25, -16], post: true },
    { name: 'BFOUNT', x: 25, z: -33, watch: [25, -16], post: true },
    { name: 'BWIND', x: 15.5, z: -34.5, watch: [25, -20], post: true },
    { name: 'AGATE', x: -27.5, z: -17 },
    { name: 'BGATE', x: 26.5, z: -19 },
    { name: 'MGATE', x: -7.5, z: -26.5 },
    { name: 'WGATE', x: 13, z: -22 },
    { name: 'KITE', x: -34, z: 28 },
    { name: 'KYARD', x: -33, z: 8.5 },
    { name: 'AMAIN', x: -25, z: -6 },
    { name: 'ASTRO', x: -19, z: -4.6 },
    { name: 'WALK', x: 0, z: 21.5 },
    { name: 'CSW', x: -9, z: 2 },
    { name: 'CSE', x: 8, z: 1 },
    { name: 'CNW', x: -8, z: -17.5 },
    { name: 'CNE', x: 8, z: -18 },
    { name: 'LANDING', x: 0, z: 0 },
    { name: 'UNDER', x: 0, z: 0.4 },
    { name: 'WINDIN', x: 13.5, z: -27 },
    { name: 'JOHARI', x: 34, z: 27 },
    { name: 'JCORNER', x: 31, z: 8 },
    { name: 'BMAIN', x: 26, z: -10 },
    { name: 'KATLA', x: 19, z: -3 },
    { name: 'CHOWKW', x: -15, z: -40 },
  ],
  deckNodes: ['LANDING'],
  pushTargets: ['KITE', 'KYARD', 'WALK', 'CSW', 'CSE', 'JOHARI', 'JCORNER', 'S0'],
  wallCheck: ['WALK', 'KITE'],
  bench: ['S0', 'KITE', 'KYARD', 'AMAIN', 'ARAM', 'DS', 'BFOUNT', 'BMAIN', 'JCORNER', 'S0'],
};

/** Built when this map is picked; the module itself only holds data, so fetching it ahead is cheap. */
export default function make(): MapDef {
  return buildMap(LAYOUT, LOOK, 61);
}
