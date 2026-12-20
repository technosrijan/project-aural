import { buildMap } from '../fromLayout';
import type { Layout } from '../layouts';
import type { MapDef } from '../mapTypes';

// Cayo: a colonial island fort at noon, ringed by turquoise sea. Pastel walls under tiled
// roofs, bright shutters, palms and white sand; a striped lighthouse stands in the square
// you can see from every lane. Mid splits in two: up along the Rampart, an old walkway on
// the fort wall, or down through the Cistern under it. A is the Fort, a raised bastion
// with cannons; B is the Docks round a beached wreck, long and open by the water.
const LOOK: MapDef['look'] = {
  // noon: a high white sun, a deep blue sky, sea haze on the horizon, warm light off the sand
  light: {
    sunDir: [0.28, 0.9, 0.32],
    sun: [0xfff3da, 1.25], sky: [0x8cc8f0, 0.66], ground: [0xf0dcb0, 0.42], bounce: [0xffe8c0, 0.24],
    fog: 0xbfe2f0, fogNear: 90, fogFar: 380, zenith: 0x1e74c6, horizon: 0xc6ecf6, sunGlow: 0xfff2c8,
  },
  // pastel: coral, sea-foam, butter, sky, white, peach, lilac, mint
  palette: [[0.98, 0.72, 0.62], [0.66, 0.88, 0.80], [0.99, 0.90, 0.60], [0.68, 0.82, 0.95], [0.98, 0.97, 0.94], [0.99, 0.80, 0.62], [0.86, 0.78, 0.92], [0.76, 0.92, 0.78]],
  paletteMix: 0.85,
  mats: {
    8: 0xf0e2c4,   // stone: coral sandstone (trim, plinths, the cliffs)
    9: 0xd8452e,   // accent: the lighthouse's red bands
    10: 0x3f7f72,  // caps: weathered copper
    12: 0x2c3838,  // iron
    14: 0x8a5a34,  // timber
    19: 0xfaf7f0,  // frames and trim: white
    20: 0xd2683a,  // roof tiles: terracotta
    21: 0x5c8a46,  // the islands: jungle green
  },
  floor: 'concrete', inlay: 0xb8a284, cladding: 0x2f8f9c,
  ground: [[-14, 36, 14, 47], [26, -52, 40, -44]], groundTint: [1.08, 0.98, 0.78], groundGrass: 0.12,
  menuView: [4, 2.2, 16, 0.6, 0.24],
  rugs: [[-11, 19, -7, 35], [-19, 5, -13, 9]],
  wallUnder: 'stone',
  roofs: 'pitched',
  foliage: 'palm',
  crates: 'wood',
  siteTrim: 'brass',
  backdrop: 'sea',
  attackZ: 36, defendZ: -58, aX: -18, bX: 16,
  walls: { attack: [0.98, 0.86, 0.78], defend: [0.96, 0.92, 0.84], a: [0.98, 0.90, 0.74], b: [0.80, 0.92, 0.92], mid: [0.98, 0.95, 0.90] },
  accents: { attack: [0.16, 0.66, 0.72], defend: [0.78, 0.16, 0.22], a: [0.14, 0.34, 0.78], b: [0.98, 0.76, 0.16], mid: [0.20, 0.62, 0.34] },
  siteA: 0xe2cfa6, siteB: 0xd2dcd6,
  siteRectA: [-38, -50, -20, -20], siteRectB: [18, -44, 38, -20],
  cobbleA: [0.95, 0.86, 0.68], cobbleB: [0.80, 0.88, 0.90], borderA: [0.74, 0.20, 0.16], borderB: [0.12, 0.44, 0.74],
  deck: [-14, 36, 14, 47],
  floorTint: 0xe8dcc4,
  skyline: [[0.96, 0.86, 0.78], [0.80, 0.90, 0.92], [0.98, 0.92, 0.70]],
  // painted tin plates: white, navy letters, a teal rim
  signs: { bg: 0xf8f4ea, fg: 0x1c3e6c, edge: 0x2a9ab0 },
};

const LAYOUT: Layout = {
  id: 'cayo', name: 'Cayo',
  open: [
    [-14, 36, 14, 47],                         // attacker spawn: the Beach
    [-30, 38, -14, 44], [14, 38, 30, 44],      // spawn exits west and east
    [-12, 18, -6, 36],                         // the Palm Walk (mid lane)
    [-38, 10, -30, 44],                        // the Seawall (A lane)
    [-38, 4, -26, 10],                         // the Battery: the Seawall turns in
    [-26, -16, -20, 10],                       // A Main
    [-20, 4, -12, 10],                         // the Arcade: square to A Main
    [-12, 0, 12, 18],                          // Lighthouse Square
    [-5, -26, 5, 0],                           // the Rampart over the Cistern (two levels)
    [-14, -40, 14, -26],                       // the Governor's Court
    [-18, -36, -14, -30], [14, -44, 18, -38],  // court to A and to B
    [-40, -52, -18, -16],                      // A site: the Fort
    [-40, -55, -30, -52],                      // the foot of the bastion's back steps
    [30, 10, 38, 44],                          // the Fish Market (B lane)
    [22, 4, 38, 10],                           // the Net Yard
    [22, -16, 28, 4],                          // B Main
    [12, 0, 24, 6],                            // the Boathouse: square to B
    [16, -52, 40, -16],                        // B site: the Docks
    [-16, -70, 16, -58],                       // defender spawn: the Governor's House
    [6, -58, 12, -40],                         // defender exit to the court
    [-24, -66, -16, -60], [-24, -60, -18, -52], // defender exit to A
    [16, -66, 36, -60], [30, -60, 36, -52],    // defender exit to B
  ],
  solid: [],
  cover: [
    // the Beach: a boat on its side, rope coils
    [-3, 38, 3, 44, 2.4], [-11, 41, -8, 43.5, 1.1], [8, 41, 11, 43.5, 1.1],
    // the Seawall and the Battery: shot crates and a powder store
    [-38, 30, -35, 33, 1.1], [-33, 20, -30, 23, 2.2], [-31, 5, -28, 8, 1.1],
    // A Main and the Arcade
    [-26, -6, -23, -3, 2.2], [-22, -14, -20, -11, 1.2], [-17, 4, -14, 7.5, 2.2],
    // the Fort: crates on the bastion, a well, barrels
    [-34, -46, -32, -44, 2.9], [-26, -28.5, -21.5, -25.5, 2.4], [-22, -45, -19, -42, 2.2], [-28, -22, -25, -19, 1.1], [-30, -32, -27, -29, 2.2],
    // the square: a fountain trough, market stalls
    [2, 13, 5, 16, 1.2], [7, 12, 10, 15, 2.2], [8, 1, 11, 3.5, 1.1], [0, 3.5, 4, 7.5, 2.2],
    // the Cistern under the Rampart: the walkway's piers, and crates on the low side
    [-5, -9, -3.5, -7.5, 3.0], [-5, -19, -3.5, -17.5, 3.0], [-1.5, -14, 0, -12.5, 3.0], [2, -6, 4.5, -3.5, 1.2], [2.5, -22, 5, -19.5, 2.2], [0.5, -16, 2.5, -14, 2.2],
    // the Governor's Court: planters and a statue base
    [-10, -38, -7, -35, 1.2], [7, -32, 10, -29, 2.2], [-1.5, -38, 1.5, -33, 2.4],
    // the Fish Market, the Net Yard and B Main: stalls, net racks
    [30, 30, 33, 33, 1.1], [35, 18, 38, 21, 2.2], [24, 6, 27, 9, 1.2], [24, -8, 27, -5, 2.2],
    // the Boathouse: a hull on trestles
    [15, 2, 19, 4, 1.2],
    // the Docks: crates, bollards, the harbour office's steps
    [19, -24, 22, -21, 2.2], [24, -46, 27, -43, 1.1], [24, -30, 30, -27, 2.2], [22, -38, 25, -35.5, 2.2], [36.5, -22, 39.5, -19, 1.2], [18, -40, 20.5, -37.5, 1.1], [27, -22, 30, -19, 1.1],
  ],
  // sea windows: embrasures in the harbour wall, the seawall and behind the beach
  window: [[40, -48, 41, -20], [-12, 47, 12, 50], [-41, 18, -38, 26], [-41, 30, -38, 38]],
  plat: [
    { r: [-5, -26, 0, 0], h: 3.4, deck: true },          // the Rampart: an old walkway on the fort wall, over the Cistern
    { r: [-40, -48, -28, -34], h: 1.8 },                 // the bastion at the Fort
    { r: [16, -52, 24, -44], h: 2.8 },                   // the harbour office balcony over the Docks
  ],
  stairs: [[-5, 0, 0, 4], [-40, -34, -36, -31], [20, -44, 24, -41]],
  stairsSouth: [[-5, -30, 0, -26], [-40, -52, -36, -48]],
  roof: [[12, 0, 22, 6], [-20, 4, -12, 10]],
  canopy: [],
  landmarks: [
    { kind: 'lighthouse', r: [-10, 7, -4, 13], h: 21 },     // the lighthouse in the square
    { kind: 'boat', r: [30, -38, 34.5, -24], h: 2.4 },     // the wreck beached on the Docks
    { kind: 'cannon', r: [-39.5, -27, -37.5, -24.5], h: 1.25 }, // cannons along the Fort's sea wall
    { kind: 'cannon', r: [-39.5, -21, -37.5, -18.5], h: 1.25 },
    { kind: 'cannon', r: [37, -34, 39.5, -32], h: 1.25 },  // and one on the Docks
  ],
  rise: [
    [-41, -72, 41, -62, 11.5],                 // the Governor's House behind the defenders
    [-41, 10, -38, 44, 5.2], [-41, 44, 41, 50, 5.0], [40, -52, 41, -16, 6.0], [38, 10, 41, 44, 5.2], // low walls at the water
    [-12, 18, 12, 36, 6.2], [-12, -26, -5, 0, 6.8], [5, -26, 12, 0, 6.8],
  ],
  callouts: [
    { text: '◀ A', x: -14, z: 36.6 }, { text: 'MID ▲', x: -5.5, z: 36.6 }, { text: 'B ▶', x: 14, z: 36.6 },
    { text: 'SEAWALL', x: -30.5, z: 30 }, { text: 'BATTERY', x: -32, z: 9.5 }, { text: 'A MAIN', x: -20.5, z: -6 },
    { text: 'ARCADE', x: -16, z: 9.5 }, { text: 'FORT', x: -18.5, z: -24 }, { text: 'BASTION', x: -40, z: -30 },
    { text: 'PALM WALK', x: -6.5, z: 28 }, { text: 'SQUARE', x: 11.5, z: 12 }, { text: 'RAMPART', x: -4.5, z: 1.5 },
    { text: 'CISTERN', x: 4.5, z: -12 }, { text: 'COURT', x: 13.5, z: -32 }, { text: 'FISH MARKET', x: 37.5, z: 30 },
    { text: 'NET YARD', x: 37.5, z: 7 }, { text: 'B MAIN', x: 27.5, z: -6 }, { text: 'BOATHOUSE', x: 18, z: 5.5 },
    { text: 'DOCKS', x: 16.5, z: -30 },
  ],
  siteA: [-40, -52, -18, -16], siteB: [16, -52, 40, -16],
  atk: [-14, 36, 14, 47], dfn: [-16, -70, 16, -58],
  nodes: [
    { name: 'DS', x: 0, z: -64 },
    { name: 'S0', x: 0, z: 45.5 },
    { name: 'AFORT', x: -35, z: -41, watch: [-23, -16], post: true },
    { name: 'AWELL', x: -22, z: -30, watch: [-23, -16], post: true },
    { name: 'ALINK', x: -24, z: -40, watch: [-16, -33], post: true },
    { name: 'MCOURT', x: -8, z: -31, watch: [0, -26], post: true },
    { name: 'BOFFICE', x: 20, z: -48, watch: [25, -16], post: true },
    { name: 'BWRECK', x: 27, z: -31, watch: [25, -16], post: true },
    { name: 'BDOCK', x: 35, z: -46, watch: [16, -41], post: true },
    { name: 'SEAWALL', x: -34, z: 28 },
    { name: 'BATTERY', x: -33, z: 7 },
    { name: 'AMAIN', x: -23, z: 0 },
    { name: 'ARCADE', x: -17, z: 8 },
    { name: 'PALM', x: -9, z: 26 },
    { name: 'SQW', x: -8, z: 3 },
    { name: 'SQE', x: 6, z: 8 },
    { name: 'RAMPART', x: -2.5, z: -13 },
    { name: 'CISTERN', x: 2.5, z: -13 },
    { name: 'COURT', x: 0, z: -30 },
    { name: 'MARKET', x: 34, z: 26 },
    { name: 'NETYARD', x: 31, z: 7 },
    { name: 'BMAIN', x: 25, z: -2 },
    { name: 'BOATH', x: 17, z: 3 },
    { name: 'CTOA', x: -16, z: -33 },
    { name: 'CTOB', x: 16, z: -41 },
  ],
  deckNodes: ['RAMPART'],
  pushTargets: ['SEAWALL', 'BATTERY', 'PALM', 'SQW', 'MARKET', 'NETYARD', 'S0'],
  wallCheck: ['PALM', 'SEAWALL'],
  bench: ['S0', 'SEAWALL', 'BATTERY', 'AMAIN', 'AWELL', 'DS', 'BWRECK', 'BMAIN', 'NETYARD', 'S0'],
};

/** Built when this map is picked; the module itself only holds data, so fetching it ahead is cheap. */
export default function make(): MapDef {
  return buildMap(LAYOUT, LOOK, 53);
}
