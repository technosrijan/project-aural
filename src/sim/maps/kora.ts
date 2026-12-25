import { buildMap } from '../fromLayout';
import type { Layout } from '../layouts';
import type { MapDef } from '../mapTypes';

// Kora: a cliff-top monastery above a sea of cloud at sunrise. Whitewashed walls with a
// maroon timber frieze, black-framed windows, gilded trim, strings of prayer flags over
// every lane and snow peaks all round. A great gilded stupa stands in the middle of the
// courtyard; A is the Bell Court round an old bell house, with a raised heaven at its back;
// B is the Garden under the scribes' balcony, watched through the Library window.
const LOOK: MapDef['look'] = {
  // sunrise from the east-north-east: warm gold light, cool blue shade, thin clear air
  light: {
    sunDir: [0.62, 0.4, -0.55],
    sun: [0xffd090, 1.55], sky: [0x8fb4e8, 0.6], ground: [0xc2b398, 0.34], bounce: [0xffc890, 0.22],
    fog: 0xd3dcec, fogNear: 90, fogFar: 360, zenith: 0x2a5eac, horizon: 0xf7dcc0, sunGlow: 0xffd08a,
  },
  // whitewash, with the odd ochre temple and red chapel
  palette: [[0.98, 0.96, 0.91], [0.95, 0.93, 0.88], [0.99, 0.97, 0.93], [0.93, 0.78, 0.44], [0.97, 0.95, 0.89], [0.64, 0.23, 0.19], [0.96, 0.94, 0.90], [0.94, 0.90, 0.82]],
  paletteMix: 0.62,
  mats: {
    8: 0xf1ebdf,   // stone: whitewash on the stupa and plinths
    9: 0x2f6db6,   // accent: lapis blue
    10: 0x6a2a20,  // roof caps: dark maroon
    11: 0xffd38c,  // butter lamps
    12: 0x221b19,  // iron and the black window surrounds
    14: 0x6e2019,  // timber: deep maroon
    19: 0xe2ab3e,  // frames and trim: gilded
    20: 0xd9a940,  // roof tiles: gilded
    21: 0x56606e,  // the cliffs and the mountains: blue-grey rock
    22: 0x7a4b2c,  // chests
    24: 0xffb24a,  // banners: saffron
  },
  floor: 'paving', inlay: 0x8c7a62, cladding: 0x5a3a2c,
  ground: [], groundTint: [1, 1, 1], groundGrass: 0,
  menuView: [-30, 2.2, -46, 3.14, 0.12],
  lobby: [-6, 0, -34, 1.78, 0.12],
  rugs: [[7.6, 13, 11.6, 34]],
  wallUnder: 'stone',
  roofs: 'flat',
  monastery: true,
  backdrop: 'peaks',
  attackZ: 36, defendZ: -58, aX: -18, bX: 16,
  walls: { attack: [0.97, 0.93, 0.86], defend: [0.98, 0.96, 0.91], a: [0.96, 0.90, 0.80], b: [0.94, 0.93, 0.96], mid: [0.99, 0.97, 0.93] },
  accents: { attack: [0.95, 0.62, 0.20], defend: [0.55, 0.14, 0.12], a: [0.18, 0.42, 0.78], b: [0.20, 0.55, 0.35], mid: [0.78, 0.20, 0.16] },
  siteA: 0xdcc8a0, siteB: 0xcfc8b8,
  siteRectA: [-38, -46, -20, -22], siteRectB: [18, -46, 38, -24],
  cobbleA: [0.93, 0.84, 0.66], cobbleB: [0.82, 0.84, 0.86], borderA: [0.72, 0.18, 0.12], borderB: [0.18, 0.40, 0.72],
  deck: [-14, 36, 14, 47],
  floorTint: 0xb5a488,
  skyline: [[0.92, 0.9, 0.86], [0.88, 0.84, 0.78], [0.62, 0.24, 0.2]],
  // carved plates: maroon, gilded letters
  signs: { bg: 0x5c1a16, fg: 0xf4c662, edge: 0xd9a33a },
};

const LAYOUT: Layout = {
  id: 'kora', name: 'Kora',
  open: [
    [-14, 36, 14, 47],                         // attacker spawn: the Camp
    [-30, 38, -14, 44], [14, 38, 24, 44],      // spawn exits west and east
    [-38, 16, -30, 44],                        // the Pilgrim Steps (A lane)
    [-38, 13, -32, 16],                        // steps up to the Terrace
    [-38, -6, -24, 13],                        // the Terrace: a raised forecourt
    [-33, -9, -28, -6],                         // steps down to the gate, behind the chapel
    [-33, -18, -28, -9],                       // A Gate, under the gatehouse
    [-40, -50, -18, -18],                      // A site: the Bell Court
    [-18, -25, -14, -13],                      // the Cloister: court to A
    [6, 8, 12, 36],                            // the Mani Walk (mid lane, off centre)
    [-14, -18, 14, 8],                         // the Stupa Court
    [12, 18, 24, 26],                          // the Tea House: Mani Walk to the Kitchen
    [24, -2, 32, 44],                          // the Kitchen (B lane)
    [24, -8, 40, -2],                          // the Kitchen's back yard
    [33, -20, 40, -8],                         // B Main (off the line of the Kitchen)
    [16, -50, 40, -20],                        // B site: the Garden
    [14, -10, 22, -4],                          // court to the Library
    [16, -20, 22, -10],                        // the Library
    [-3, -30, 3, -18],                         // the Drum Gate: court to the Prayer Hall
    [-14, -44, 12, -30],                       // the Prayer Hall: the defenders' way between the sites
    [-18, -36, -14, -30], [12, -44, 16, -38],  // its doors to A and to B (offset)
    [-16, -70, 16, -58],                       // defender spawn: the Dzong
    [-4, -58, 4, -44],                         // defender exit to the Prayer Hall
    [-24, -66, -16, -60], [-24, -60, -18, -50], // defender exit to A
    [16, -66, 30, -60], [25, -60, 30, -50],    // defender exit to B
  ],
  solid: [[-24, -45, -21, -42], [-34, -4, -27, 2]],   // a shrine in the Bell Court; a chapel on the Terrace
  cover: [
    // the Camp
    [-3, 38, 3, 44, 2.4], [-11, 41, -8, 43.5, 1.1], [8, 41, 11, 43.5, 1.1],
    // the Pilgrim Steps and the Terrace: chests, a shrine wall, butter-lamp racks
    [-38, 32, -35, 35, 1.1], [-33, 22, -30, 25, 2.2], [-37, 5, -34, 8, 1.1],  [-27, 7, -24, 10, 1.1],
    // the Bell Court: offering tables, chests, a prayer stone
    [-36, -27, -33, -24, 1.1], [-22, -24, -19, -21, 1.6], [-39, -38, -36, -35, 2.2], [-28, -46, -25, -43, 1.1],
    [-21, -42, -18.5, -39, 2.2], [-25, -49, -23, -47, 2.2], [-27, -29, -24.5, -27, 2.2], [-21.5, -30, -19.5, -27.5, 2.2],
    // the Mani Walk: a stone bench near the court
    [9.5, 10, 12, 12.5, 1.1],
    // the Stupa Court: butter-lamp houses on the ring and incense burners
    [-12, -16, -9, -13, 2.2], [9, -16, 12, -13, 1.2], [-12, 3, -9, 6, 1.2], [9, 3.5, 11.5, 6, 2.2],
    // the Tea House: tables and the stove
    [15, 20, 18, 22.5, 1.1], [20, 22, 22.5, 24.5, 2.2],
    // the Kitchen and B Main: sacks, a water trough
    [29, 30, 32, 33, 1.1], [24, 8, 27, 11, 2.2], [28, -6, 30.5, -3, 1.2], [31, -8, 34, -5, 2.2], [34, -14, 37, -11, 1.2], [37, -19, 40, -16, 2.2],
    // the Garden: planters, a well, the scribes' chests
    [20, -27, 23, -24, 2.0], [26, -32, 30, -29, 2.2], [33, -27, 36, -24, 1.1], [19, -42, 22, -39, 1.1], [26, -44, 29, -41, 2.2], [27, -49, 29.5, -46.5, 2.2],
    // the Library: reading desks
    [17, -14, 19.5, -12, 1.1],
    // the Prayer Hall: its pillars and the great drum
    [-10, -38, -8, -36, 2.9], [-6, -37, -4, -35, 2.9], [-4, -42, -2, -40, 2.9], [2, -38, 4, -36, 2.9], [7, -42, 9, -40, 2.9], [-1.5, -34, 1.5, -32, 1.4],
    // the Drum Gate, and an offering stand in front of the stupa
    [-1.5, -16, 1.5, -13, 2.2],
    [-3, -24, -0.5, -21.5, 1.2],
  ],
  window: [[22, -7, 24, -5]],                  // the Library window, onto the Kitchen's back yard
  plat: [
    { r: [-38, -6, -24, 13], h: 1.2 },                   // the Terrace
    { r: [-40, -50, -31, -44], h: 2.4 },                 // A heaven, at the back of the Bell Court
    { r: [30, -50, 40, -42], h: 3.0 },                   // the scribes' Balcony over the Garden
  ],
  stairs: [[-38, 13, -32, 16], [-39, -44, -35, -40], [36, -42, 40, -38]],
  stairsSouth: [[-33, -9, -28, -6]],
  roof: [[16, -20, 22, -10], [12, 18, 24, 26], [-18, -25, -14, -13], [-8, -44, 6, -34]],
  canopy: [],
  bridges: [[-34, -16, -27, -13]],             // the gatehouse over A Gate
  landmarks: [
    { kind: 'stupa', r: [-6, -11, 6, 1], h: 17 },         // the great stupa in the court
    { kind: 'bellhouse', r: [-31, -36, -26, -31], h: 5.2 }, // the old bell house in the Bell Court
    { kind: 'wheels', r: [6, 13, 7.1, 33], h: 1.35 },      // prayer wheels down the Mani Walk
    { kind: 'wheels', r: [-14, -8, -12.9, 2], h: 1.35 },   // and along the court's west wall
  ],
  flags: [
    // strings across the lanes
    [-38, 24, -30, 27, 5.0], [-38, 38, -30, 35, 5.0], [-38, 10, -24, 8, 5.8], [6, 18, 12, 20, 4.8], [6, 30, 12, 28, 4.8],
    [24, 14, 32, 12, 4.8], [24, 31, 32, 33, 4.8], [33, -12, 40, -10, 5.2], [-40, -23, -18, -21, 5.6], [16, -28, 40, -26, 5.6],
    [-14, 40, 14, 42, 5.0], [-16, -63, 16, -64, 6.5], [24, -5, 40, -4, 5.2],
    // from the stupa's spire down to the court's corners
    [-0.4, -5.4, -14, -18, 11.5, 6.4], [0.4, -5.4, 14, -18, 11.5, 6.4], [-0.4, -4.6, -14, 8, 11.5, 6.4], [0.4, -4.6, 14, 8, 11.5, 6.4],
  ],
  rise: [
    [-41, -72, 41, -62, 15.5],                 // the Dzong: high walls behind the defenders
    [-41, 44, 41, 50, 4.2], [-41, 30, -38, 44, 4.4], [32, 30, 41, 44, 4.4], // low roofs at the cliff edge: the peaks show over them
    [-41, -18, -38, 13, 5.2], [-34, -4, -27, 2, 6.2], [40, -20, 41, 30, 5.0], [32, -2, 41, 30, 5.2],
    [-12, -34, 12, -18, 9.5], [-14, 8, 6, 36, 7.0], [12, -2, 24, 18, 8.0],
  ],
  callouts: [
    { text: '◀ A', x: -14, z: 36.6 }, { text: 'MID ▲', x: 4.5, z: 36.6 }, { text: 'B ▶', x: 14, z: 36.6 },
    { text: 'PILGRIM STEPS', x: -30.5, z: 30 }, { text: 'TERRACE', x: -24.5, z: 2 }, { text: 'A GATE', x: -28.5, z: -16 },
    { text: 'BELL COURT', x: -33, z: -18.5 }, { text: 'HEAVEN', x: -40, z: -40 }, { text: 'CLOISTER', x: -16, z: -13.5 },
    { text: 'MANI WALK', x: 11.5, z: 30 }, { text: 'STUPA COURT', x: -6, z: 7.5 }, { text: 'TEA HOUSE', x: 17, z: 25.5 },
    { text: 'KITCHEN', x: 31.5, z: 20 }, { text: 'B MAIN', x: 39.5, z: -12 }, { text: 'LIBRARY', x: 16.5, z: -16 },
    { text: 'GARDEN', x: 40, z: -30 }, { text: 'BALCONY', x: 40, z: -36.5 }, { text: 'DRUM GATE', x: 2.5, z: -26 },
    { text: 'PRAYER HALL', x: -6, z: -43.5 },
  ],
  siteA: [-40, -50, -18, -18], siteB: [16, -50, 40, -20],
  atk: [-14, 36, 14, 47], dfn: [-16, -70, 16, -58],
  nodes: [
    { name: 'DS', x: 0, z: -64 },
    { name: 'S0', x: 0, z: 45 },
    { name: 'AHEAVEN', x: -36, z: -47, watch: [-30.5, -18], post: true },
    { name: 'ABELL', x: -22, z: -44, watch: [-30.5, -18], post: true },
    { name: 'ACLOIST', x: -24, z: -30, watch: [-16, -21], post: true },
    { name: 'MHALL', x: -1, z: -40, watch: [0, -18], post: true },
    { name: 'BBALC', x: 35, z: -46, watch: [36.5, -20], post: true },
    { name: 'BGARDEN', x: 24, z: -38, watch: [21, -20], post: true },
    { name: 'BLIB', x: 19, z: -17, watch: [18, -6], post: true },
    { name: 'PSTEPS', x: -34, z: 28 },
    { name: 'TERRACE', x: -30, z: 6 },
    { name: 'AGATE', x: -30.5, z: -13 },
    { name: 'CLOISTER', x: -16, z: -19 },
    { name: 'MANI', x: 9.5, z: 24 },
    { name: 'CSOUTH', x: 8, z: 5 },
    { name: 'CWEST', x: -10, z: -5 },
    { name: 'CEAST', x: 10, z: -6 },
    { name: 'CNORTH', x: 0, z: -15 },
    { name: 'TEA', x: 18, z: 19.5 },
    { name: 'KITCHEN', x: 28, z: 18 },
    { name: 'BYARD', x: 34, z: -5 },
    { name: 'BMAIN', x: 36.5, z: -16 },
    { name: 'LIBLINK', x: 18, z: -7 },
    { name: 'DRUM', x: 0, z: -27 },
    { name: 'HALLW', x: -12, z: -33 },
    { name: 'HALLE', x: 10, z: -36 },
  ],
  pushTargets: ['PSTEPS', 'TERRACE', 'MANI', 'CSOUTH', 'TEA', 'KITCHEN', 'S0'],
  wallCheck: ['MANI', 'PSTEPS'],
  bench: ['S0', 'PSTEPS', 'TERRACE', 'AGATE', 'ABELL', 'DS', 'BGARDEN', 'BMAIN', 'KITCHEN', 'S0'],
};

export default function make(): MapDef {
  return buildMap(LAYOUT, LOOK, 47);
}
