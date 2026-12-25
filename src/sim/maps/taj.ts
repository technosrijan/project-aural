import { buildMap } from '../fromLayout';
import type { Layout } from '../layouts';
import { Mat, type MapDef } from '../mapTypes';

// Taj: the forecourt of the Taj Mahal in Agra, just after sunrise. As there: the south gate from the
// old quarter of Taj Ganj, a wide court lined with pillared arcades, bazaar streets leaving it east and
// west, two attendants' courts in the northern corners (the bomb sites) and the great gate at its head.
// The great gate, the garden and the tomb are only ever looked at: the north wall closes the arena.
// The idea of the map: cross the open court under the dome, or keep to the shade behind the pillars.
const LOOK: MapDef['look'] = {
  // a winter morning, the sun a little south of east and low: on the gate's face and the tomb's right side
  light: {
    sunDir: [0.6409, 0.5000, 0.5824],
    sun: [0xffe2c8, 1.5], sky: [0xc8d4f6, 1.18], ground: [0xf0dcd2, 0.6], bounce: [0xffe0d0, 0.3],
    fog: 0xf3d9d2, fogNear: 110, fogFar: 560, zenith: 0x5a8fd0, horizon: 0xfbdccb, sunGlow: 0xffd2a0,
  },
  // red sandstone, three quarries of it, with limewashed, buff and ochre houses between
  palette: [[0.74, 0.42, 0.34], [0.96, 0.90, 0.80], [0.68, 0.36, 0.30], [0.79, 0.49, 0.39], [0.95, 0.82, 0.64], [0.72, 0.40, 0.33], [0.97, 0.92, 0.84], [0.76, 0.45, 0.37]],
  paletteMix: 0.84,
  mats: {
    [Mat.Stone]: 0xdba493,    // stone: red sandstone
    [Mat.Accent]: 0x2d6e5c,   // accent: bottle green
    [Mat.Roof]: 0xf2dcca,
    [Mat.Lamp]: 0xffcf7a,
    [Mat.Metal]: 0x7a6650,
    [Mat.Trim]: 0xd8a893,     // steps and copings: paler sandstone
    [Mat.Plank]: 0xc49468, [Mat.Cover]: 0xf4d2a6, [Mat.Batten]: 0xf0d6ac, [Mat.Bark]: 0x80604a,
    [Mat.Frame]: 0xfdf8f2,    // white marble
    [Mat.RoofTile]: 0xb06048, [Mat.Hedge]: 0xd2dfb0,
    [Mat.Sign]: 0xb9cfe4,      // still water, and the plates of the street signs are painted over
    [Mat.Vent]: 0xffffff, [Mat.Solar]: 0xffffff, [Mat.Hazard]: 0xffffff, [Mat.Case]: 0xffffff,
  },
  // pierced screen, stone inlay, carved flowers, marble inlay; and ceilings of smooth cut stone in place of tiles
  own: { [Mat.Roof]: 15, [Mat.Vent]: 20, [Mat.Solar]: 23, [Mat.Hazard]: 19, [Mat.Case]: 22, [Mat.Sign]: 15 },
  floor: 'paving', inlay: 0x9c4a38, cladding: 0x9a5442,
  ground: [], groundTint: [1.1, 1.05, 0.95], groundGrass: 0.8,
  menuView: [3.9, 2.2, 28.4, 0.1, 0.05],
  lobby: [24, 14.6, 44, 0.38],
  rugs: [],
  wallUnder: 'stone',
  roofs: 'flat',
  agra: true,
  foliage: 'olive',
  crates: 'wood',
  siteTrim: 'brass',
  backdrop: 'garden',
  attackZ: 34, defendZ: -56, aX: -19.5, bX: 19.5,
  walls: { attack: [0.90, 0.72, 0.56], defend: [0.72, 0.38, 0.28], a: [0.80, 0.50, 0.38], b: [0.88, 0.66, 0.50], mid: [0.72, 0.38, 0.28] },
  accents: { attack: [0.86, 0.52, 0.12], defend: [0.14, 0.34, 0.30], a: [0.10, 0.36, 0.40], b: [0.74, 0.16, 0.26], mid: [0.80, 0.34, 0.12] },
  siteA: 0xe0b094, siteB: 0xefd8c0,
  siteRectA: [-38, -46, -20, -18], siteRectB: [20, -46, 38, -20],
  cobbleA: [0.74, 0.48, 0.38], cobbleB: [0.84, 0.70, 0.58], borderA: [0.95, 0.90, 0.84], borderB: [0.62, 0.24, 0.18],
  deck: [0, 0, 0, 0],
  floorTint: 0xe6c4b4,
  skyline: [[0.74, 0.44, 0.34], [0.94, 0.84, 0.70], [0.68, 0.36, 0.28]],
  // white marble plates, letters of dark stone
  signs: { bg: 0xf4ece0, fg: 0x3a2a26, edge: 0x9c4a38 },
};

const LAYOUT: Layout = {
  id: 'taj', name: 'Taj',
  open: [
    [-14, 37, 14, 47],                         // attacker spawn: the head of Taj Ganj
    [-30, 38, -14, 44], [14, 38, 30, 44],      // spawn exits west and east
    [-3, 29, 3, 37],                           // the South Gate
    [-14, -18, 14, 29],                        // the forecourt
    [-19, -8, -14, 24], [14, -12, 19, 20],     // the pillared arcades along its sides
    [-38, 14, -30, 44],                        // the Silk Katra (A lane)
    [-38, 4, -19, 14],                         // West Bazaar
    [-29, -14, -22, 4],                        // A Main
    [-40, -50, -18, -14],                      // A site: the Stonecutters' Court
    [-18, -44, -10, -38],                      // A to the gate court
    [-10, -46, 10, -18],                       // the Gate Court
    [10, -34, 18, -27],                        // the gate court to B
    [-5, -58, 5, -46],                         // defender exit to the gate court
    [30, 4, 38, 44],                           // the Perfume Katra (B lane)
    [19, -6, 38, 4],                           // East Bazaar
    [22, -16, 29, -6],                         // B Main
    [18, -50, 40, -16],                        // B site: the Garden Court
    [-16, -71.5, 16, -58],                      // defender spawn: under the great gate
    [-24, -66, -16, -60], [-24, -60, -18, -50], // defender exit to A
    [16, -66, 32, -60], [26, -60, 32, -50],    // defender exit to B
  ],
  solid: [],
  cover: [
    // Taj Ganj
    [-3, 40, 3, 43, 2.4], [-11, 41, -8, 43.5, 1.1], [8, 41, 11, 43.5, 1.1], [-19, 38, -16.4, 40.6, 2.2],
    // the forecourt: garden beds and hedges in its four quarters
    [-10.5, 17, -5, 19, 2.2], [5.5, 14, 8, 20, 1.1], [-9.5, 4, -7, 9.5, 1.1], [7, -1, 9, 4.5, 2.2], [-12, -12, -7.4, -10, 2.2], [6.8, -11, 11, -9, 2.2], [-1.4, 23, 1.4, 25, 2.2],
    // in the arcades
    [-19, 17, -17, 19.5, 1.1], [-19, -3, -17.2, -0.5, 2.2], [17, 11, 19, 13.5, 2.2], [17.2, -9, 19, -7, 1.1],
    // the Silk Katra and West Bazaar
    [-38, 33, -35.5, 35.5, 1.1], [-32.4, 23, -30, 26, 2.2], [-38, 7, -35.6, 9.5, 1.1], [-24.4, 9, -21.6, 11.6, 2.2],
    // A Main
    [-29, 3, -25.4, 4, 2.6], [-27.4, -7.5, -24.4, -5, 2.2], [-21, -54.5, -18, -52, 2.2], [26, -56, 28.6, -53.4, 2.2],
    // the Stonecutters' Court: marble blocks and crates
    [-24.6, -22.5, -21.6, -20, 2.2], [-34.5, -24, -31.5, -21.5, 1.1], [-30, -33.5, -26, -30.5, 2.2], [-21, -34, -18.4, -31, 1.1], [-37, -35.5, -34.5, -33, 1.1], [-25, -47, -22, -44.5, 2.2],
    // the Gate Court
    [-10, -28.5, -6.6, -26, 2.2], [4.6, -24.8, 8, -22.4, 2.2], [-3.5, -37, 3.5, -34, 2.2], [7.4, -43.5, 10, -41, 1.1],
    // the Perfume Katra, East Bazaar and B Main
    [30, 31, 32.5, 33.5, 1.1], [35.6, 20, 38, 23, 2.2], [30.5, -6, 33.5, -3.6, 2.2], [36, 0, 38, 2.5, 1.1], [26.6, -7, 29, -6, 2.6], [26.4, -13.4, 29, -11, 2.2], [19.6, -2.2, 22, 0.4, 2.2],
    // the Garden Court: hedges round the pool
    [22, -26, 27, -24.4, 1.1], [33, -26, 36.5, -23.5, 2.2], [21.5, -40.5, 24, -36, 2.2], [35.5, -39, 38, -35, 1.1], [27, -47, 31.5, -44.6, 2.2], [18, -22, 20.4, -19.6, 2.2],
  ],
  window: [],
  plat: [
    { r: [-3, -1, 3, 5], h: 1.1 },                       // the platform in the middle of the forecourt
    { r: [-40, -50, -31, -44], h: 2.2 },                 // the gallery at the back of A
    { r: [29, -22, 40, -16], h: 3.3, deck: true },       // the drum house over the south side of B
  ],
  stairs: [[-1.6, 5, 1.6, 6.8], [-39, -44, -35.5, -40.5]],
  stairsSouth: [[-1.6, -2.8, 1.6, -1], [36, -28, 39.5, -22]],
  roof: [[-19, -8, -14, 24], [14, -12, 19, 20], [-18, -44, -10, -38], [10, -34, 18, -27]],
  canopy: [],
  bridges: [[-3, 30.5, 3, 34.5], [-24, 4, -21.5, 14], [26, -6, 28.5, 4]],   // the South Gate, the West and East Gates
  landmarks: [
    { kind: 'darwaza', r: [-14, -73, 14, -72], h: 17 },
    { kind: 'dalan', r: [-14.6, -8, -14, 24], h: 4.2 }, { kind: 'dalan', r: [14, -12, 14.6, 20], h: 4.2 },
    { kind: 'chabutra', r: [-3, -1, 3, 5], h: 1.1 },
    { kind: 'naubat', r: [29, -22, 40, -16], h: 3.3 },
    { kind: 'parda', r: [-7, -18.4, 7, -17.8], h: 2.5 },
    { kind: 'parda', r: [-5, -53.6, 1, -53], h: 2.8 },
    { kind: 'parda', r: [-9, -60, 9, -59.4], h: 2.5 },
    { kind: 'tonga', r: [31, 11, 32.8, 14.6], h: 2.0 }, { kind: 'rickshaw', r: [-37.6, 18.5, -36, 21.7], h: 1.9 },
    { kind: 'fountain', r: [28, -35, 32, -31], h: 1.0 },
  ],
  rise: [
    [-41, -72, -16, -66, 6.0], [16, -72, 41, -66, 6.0],    // low by the great gate, so it stands clear
    [-6, 28, 6, 38, 8.2],                                  // the South Gate
    [-18, -58, -5, -42, 5.2], [5, -60, 26, -46, 5.2],      // and low along the axis
    [-18, -38, -10, -8, 5.4], [10, -46, 18, -12, 5.4],
    [-30, 14, -19, 38, 6.4], [19, 4, 30, 38, 6.8],
    [-41, -50, -38, 12, 5.4], [38, -52, 41, 44, 6.4],
  ],
  callouts: [
    { text: '◀ A', x: -14, z: 36.8 }, { text: 'MID ▲', x: -4, z: 36.8 }, { text: 'B ▶', x: 14, z: 36.8 },
    { text: 'SILK KATRA', x: -30.5, z: 30 }, { text: 'WEST BAZAAR', x: -30, z: 13.5 }, { text: 'A MAIN', x: -22.5, z: -9 },
    { text: 'STONECUTTERS', x: -18.5, z: -26 }, { text: 'GALLERY', x: -40, z: -42 },
    { text: 'SOUTH GATE', x: 0, z: 36.5 }, { text: 'FORECOURT', x: -12, z: 28.5 }, { text: 'GATE COURT', x: 9.5, z: -38 },
    { text: 'PERFUME KATRA', x: 37.5, z: 28 }, { text: 'EAST BAZAAR', x: 27, z: 3.5 }, { text: 'B MAIN', x: 22.5, z: -8 },
    { text: 'DRUM HOUSE', x: 39.5, z: -19 }, { text: 'GARDEN COURT', x: 39.5, z: -32 },
  ],
  siteA: [-40, -50, -18, -14], siteB: [18, -50, 40, -16],
  atk: [-14, 37, 14, 47], dfn: [-16, -71.5, 16, -58],
  northGate: 4,
  nodes: [
    { name: 'DS', x: 0, z: -64 },
    { name: 'S0', x: 0, z: 45.5 },
    { name: 'AGAL', x: -36, z: -47, watch: [-25, -14], post: true },
    { name: 'AMID', x: -28, z: -36, watch: [-25, -14], post: true },
    { name: 'ALINK', x: -20, z: -40, watch: [-25, -14], post: true },
    { name: 'MGATE', x: 3, z: -41, watch: [9, -17], post: true },
    { name: 'BBACK', x: 34, z: -46, watch: [18, -30], post: true },
    { name: 'BPOOL', x: 25, z: -31, watch: [25, -16], post: true },
    { name: 'BLINK', x: 17, z: -31, watch: [25, -18], post: true },
    { name: 'AGATE', x: -25, z: -17 },
    { name: 'BGATE', x: 25.5, z: -19 },
    { name: 'CGATEW', x: -9, z: -20.5 },
    { name: 'CGATEE', x: 9, z: -20 },
    { name: 'SILK', x: -34, z: 30 },
    { name: 'WBAZ', x: -29, z: 9 },
    { name: 'AMAIN', x: -23, z: -2 },
    { name: 'SGATE', x: 0, z: 32 },
    { name: 'FSW', x: -9, z: 13 },
    { name: 'FSE', x: 9.5, z: 9 },
    { name: 'FNW', x: -8, z: -13 },
    { name: 'FNE', x: 8.5, z: -14.5 },
    { name: 'PLAT', x: 0, z: 2 },
    { name: 'ARCW', x: -16.5, z: 6 },
    { name: 'ARCE', x: 16.5, z: 2 },
    { name: 'DRUM', x: 33, z: -19 },
    { name: 'PERF', x: 34, z: 28 },
    { name: 'EBAZ', x: 28, z: -1 },
    { name: 'BMAIN', x: 23.8, z: -6.4 },
    { name: 'BMAINN', x: 24, z: -12 },
  ],
  deckNodes: ['DRUM'],
  pushTargets: ['SILK', 'WBAZ', 'SGATE', 'FSW', 'FSE', 'PERF', 'EBAZ', 'S0'],
  wallCheck: ['SGATE', 'SILK'],
  bench: ['S0', 'SILK', 'WBAZ', 'AMAIN', 'AMID', 'DS', 'BPOOL', 'BMAIN', 'EBAZ', 'S0'],
};

/** Built when this map is picked; the module itself only holds data, so fetching it ahead is cheap. */
export default function make(): MapDef {
  return buildMap(LAYOUT, LOOK, 73);
}
