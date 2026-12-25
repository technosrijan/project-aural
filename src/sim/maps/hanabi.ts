import { buildMap } from '../fromLayout';
import type { CoverDef, LandmarkDef, Layout, PlatDef } from '../layouts';
import type { MapDef, Rect } from '../mapTypes';

// Hanabi: a hilltop shrine town on festival night, built for Team Deathmatch from 1v1 to 4v4.
// Blue hour: an indigo sky with the last pink on the horizon, dark tiled roofs over timber and
// plaster, paper lanterns strung over every lane and fireworks over the roofs. A giant cherry
// tree glows on a stone mound in the Blossom Court. The town is mirrored through the court's
// centre, so both teams get the same lanes: Lantern Alley, Canal Walk, the Market Steps and a
// raised Tea House veranda each.
const LOOK: MapDef['look'] = {
  // blue hour: moonlight from high in the east, a cool sky, warm lanterns do the rest
  light: {
    sunDir: [0.42, 0.62, -0.36],
    sun: [0xa8bcf8, 0.7], sky: [0x6c7cd8, 0.72], ground: [0x3a3456, 0.42], bounce: [0xff9a6a, 0.16],
    fog: 0x4a4478, fogNear: 60, fogFar: 230, zenith: 0x0a1238, horizon: 0xe8806c, sunGlow: 0xc8d4ff,
  },
  // limewashed plaster, with smoke-grey and ochre houses among them
  palette: [[0.93, 0.90, 0.84], [0.86, 0.84, 0.80], [0.95, 0.92, 0.86], [0.62, 0.60, 0.60], [0.90, 0.82, 0.66], [0.94, 0.91, 0.85], [0.78, 0.76, 0.74], [0.92, 0.88, 0.80]],
  paletteMix: 0.6,
  mats: {
    8: 0xb9b4aa,   // stone: grey granite lanterns, the mound and the steps
    9: 0xc8341f,   // accent: vermilion lacquer (torii, rails)
    10: 0x565e74,  // roof caps
    11: 0xffb768,  // lamp light: warm paper
    12: 0x4a4c56,  // iron
    14: 0x8a5c3e,  // timber: dark stained wood
    19: 0x744c32,  // frames: dark timber
    20: 0x66718c,  // roof tiles: blue-grey kawara
    21: 0x7a5440,  // bark
    22: 0xa8713f,  // crates and barrels
    24: 0xff7ab0,  // signs: neon pink
  },
  floor: 'terracotta', inlay: 0x7a6a5a, cladding: 0x6e5c4e,
  ground: [[-26, 2, -16, 22], [16, 2, 26, 22]], groundTint: [0.62, 0.55, 0.5], groundGrass: 0.25,
  menuView: [20, 2.2, -16, 1.05, 0.1],
  lobby: [-4.4, 0, 46.7, 0.06, 0.14],
  rugs: [],
  wallUnder: 'stone',
  roofs: 'pitched',
  backdrop: 'town',
  foliage: 'sakura',
  crates: 'wood',
  siteTrim: 'brass',
  festival: true,
  attackZ: 34, defendZ: -10, aX: -14, bX: 14,
  walls: { attack: [0.92, 0.88, 0.82], defend: [0.90, 0.88, 0.86], a: [0.88, 0.86, 0.84], b: [0.92, 0.88, 0.80], mid: [0.94, 0.91, 0.86] },
  accents: { attack: [0.80, 0.18, 0.12], defend: [0.16, 0.30, 0.55], a: [0.72, 0.20, 0.30], b: [0.85, 0.55, 0.18], mid: [0.80, 0.22, 0.14] },
  siteA: 0x8a8378, siteB: 0x8a8378,
  siteRectA: [-26, -8, -15, 6], siteRectB: [15, -8, 26, 6],
  cobbleA: [0.78, 0.74, 0.70], cobbleB: [0.78, 0.74, 0.70], borderA: [0.70, 0.16, 0.12], borderB: [0.70, 0.16, 0.12],
  deck: [-11, 37, 11, 47],
  floorTint: 0xe8dcd2,
  skyline: [[0.30, 0.30, 0.38], [0.26, 0.26, 0.34], [0.36, 0.30, 0.36]],
  // lacquered plates: black, gold lettering, a vermilion rim
  signs: { bg: 0x17120f, fg: 0xf2c260, edge: 0xc8341f },
};

// ---------------------------------------------------------------- the mirror
// Everything south of the court is drawn once and turned half a turn about the court's
// centre (0, 12) for the north: (x, z) -> (-x, 24 - z). Stairs that climb north become stairs
// that climb south, so both teams' verandas are reached the same way.
const CZ = 12;
const mR = (r: Rect): Rect => [-r[2], 2 * CZ - r[3], -r[0], 2 * CZ - r[1]];
const mC = (c: CoverDef): CoverDef => [...mR([c[0], c[1], c[2], c[3]]), c[4]] as CoverDef;
const both = <T,>(list: readonly T[], m: (t: T) => T): T[] => [...list, ...list.map(m)];
const mLine = (l: readonly [number, number, number, number, number]) => [-l[0], 2 * CZ - l[1], -l[2], 2 * CZ - l[3], l[4]] as const;

// the south half (the attackers' side)
const OPEN: Rect[] = [
  [-11, 37, 11, 47],                         // the Gate: attacker base
  [-16, 40, -11, 45],                        // its west door, to Lantern Alley
  [11, 38, 15, 43],                          // its east door, to Canal Walk
  [-6, 33, -1, 37],                          // its north door, under the torii, to the Market Steps
  [-21, 28, -16, 45],                        // Lantern Alley, upper
  [-26, 14, -21, 32],                        // Lantern Alley, lower (a jog west)
  [-21, 16, -12, 21],                        // the alley's mouth into the court
  [-5, 21, 1, 33],                           // the Market Steps (mid)
  [-16, 29, -5, 33],                         // Noodle Row: the alley to the Market Steps
  [10, 26, 15, 43],                          // Canal Walk, upper
  [15, 4, 21, 28],                           // Canal Walk, lower, past the Tea House
  [12, 10, 15, 14],                          // the canal's way into the court
  [1, 22, 15, 26],                           // Bridge Street: the Market Steps to the canal
  [21, 22, 27, 32],                          // the Tea House veranda
  [21, 32, 27, 37],                          // its front stairs
  [21, 16, 27, 22],                          // its back stairs
];
const COVER: CoverDef[] = [
  // the Gate: a shrine wall in the middle, offering boxes
  [-3, 39, 3, 41, 2.4], [-9, 43, -6.5, 45, 1.1], [6.5, 43, 9, 45, 1.1],
  // Lantern Alley: barrels, a stall, a water tank
  [-21, 36, -18.5, 38.5, 1.2], [-21, 30.5, -18.5, 33, 2.2], [-26, 24, -23.5, 26.5, 1.2], [-23.5, 17, -21, 19.5, 2.2],
  // Noodle Row: a cart
  [-11, 31, -8.5, 33, 1.2],
  // the Market Steps: stalls
  [-5, 25, -2.5, 27, 1.2], [-1.5, 30, 1, 32, 2.2],
  // Bridge Street: a well
  [5, 22.5, 7, 24.5, 1.1],
  // Canal Walk: crates, a boat house bench
  [12.5, 34, 15, 36.5, 1.2], [10, 28, 12.5, 30, 2.2], [18.5, 12, 21, 14.5, 1.2], [15, 21, 17.5, 23, 2.2],
  // the veranda: a low rail along its open side (1.1 m above its floor), and a tea chest
  [21, 25, 21.5, 29, 3.5], [24.5, 22, 27, 24, 3.6],
  // the court's south side: carts and festival stalls
  [-10, 18, -7.5, 20, 2.2], [7.5, 17.5, 10, 20, 1.2], [-7, 15, -5, 17, 2.2],
];
const PLAT: PlatDef[] = [
  { r: [21, 22, 27, 32], h: 2.4 },           // the Tea House veranda
];
const STAIRS: Rect[] = [[21, 32, 24, 35.5]];
const STAIRS_S: Rect[] = [[24, 18.5, 27, 22]];
const LANDMARKS: LandmarkDef[] = [
  { kind: 'torii', r: [-6, 33.5, -1, 34.5], h: 5.6 },      // the vermilion gate over the north door
  { kind: 'toro', r: [-11.4, 17.2, -10.2, 18.4], h: 1.9 },  // stone lanterns at the alley mouth
  { kind: 'toro', r: [10.4, 12.6, 11.6, 13.8], h: 1.9 },  // and at the canal's
];
const FLAGS: (readonly [number, number, number, number, number])[] = [
  [-21, 40, -16, 42, 4.6], [-21, 33, -16, 35, 4.6], [-26, 26, -21, 24, 4.4], [-26, 19, -21, 21, 4.4],
  [-16, 31, -5, 31, 4.8], [-5, 30, 1, 28, 4.8], [1, 24, 10, 24, 4.8], [10, 38, 15, 36, 4.6], [10, 31, 15, 33, 4.6],
  [15, 10, 21, 12, 4.6], [15, 17, 21, 15, 4.6], [-11, 42, 11, 42, 5.4], [-21, 18.5, -12, 18.5, 5.2],
];

const LAYOUT: Layout = {
  id: 'hanabi', name: 'Hanabi',
  open: [
    [-12, 3, 12, 21],                        // the Blossom Court: the middle of the map (its own mirror)
    ...both(OPEN, mR),
  ],
  solid: [],
  cover: [
    ...both(COVER, mC),
  ],
  window: [],
  plat: both(PLAT, (p) => ({ r: mR(p.r), h: p.h })),
  // north-climbing stairs turn into south-climbing ones in the mirror, and the other way round
  stairs: [...STAIRS, ...STAIRS_S.map(mR)],
  stairsSouth: [...STAIRS_S, ...STAIRS.map(mR)],
  roof: [],
  canopy: [],
  landmarks: [
    { kind: 'sakura', r: [-3.5, 8.5, 3.5, 15.5], h: 2.2 },     // the great cherry tree on its stone mound
    { kind: 'pagoda', r: [-7, -44, 7, -30], h: 38 },          // the shrine's pagoda on the hill behind the north gate
    { kind: 'pagoda', r: [30, 30, 38, 38], h: 24 },           // and a smaller one over the canal
    ...both(LANDMARKS, (m) => ({ ...m, r: mR(m.r) })),
  ],
  flags: [...both(FLAGS, mLine),
    // from the tree's crown out to the court's corners
    [-12, 3, 0, 12, 4.4, 7.5], [12, 3, 0, 12, 4.4, 7.5], [-12, 21, 0, 12, 4.4, 7.5], [12, 21, 0, 12, 4.4, 7.5]],
  rise: [
    [-10, -46, 10, -26, 4.6], [27, 27, 41, 41, 4.6],     // low temple halls round the pagodas' feet
    [-41, -72, 41, -24, 9.5],                // the shrine hill behind the north base
    [-41, 47, 41, 50, 4.2],
    [-12, -2, 12, 3, 5.4], [-12, 21, 12, 26, 5.4],       // low shops round the court, so the tree shows over them
  ],
  callouts: [
    { text: '提灯横丁 LANTERN ALLEY', x: -16.4, z: 36 }, { text: '麺通り NOODLE ROW', x: -12, z: 32.6 }, { text: '市場 MARKET STEPS', x: 0.6, z: 30 },
    { text: '運河 CANAL WALK', x: 10.4, z: 33 }, { text: '橋通り BRIDGE ST', x: 6, z: 25.6 }, { text: '茶屋 TEA HOUSE', x: 26.6, z: 27 },
    { text: '桜広場 BLOSSOM COURT', x: -6, z: 3.4 },
  ],
  siteA: [-26, -8, -15, 6], siteB: [15, -8, 26, 6],
  atk: [-11, 37, 11, 47], dfn: [-11, -23, 11, -13],
  nodes: [
    { name: 'DS', x: 0, z: -19 },
    { name: 'S0', x: 0, z: 45 },
    { name: 'COURT', x: -7, z: 12, watch: [0, 22] },
    { name: 'CEAST', x: 8, z: 12 },
    { name: 'ALLEY', x: -18.5, z: 36 },
    { name: 'ALLEYLO', x: -23.5, z: 22 },
    { name: 'MARKET', x: -2, z: 28 },
    { name: 'CANAL', x: 12.5, z: 32 },
    { name: 'CANALLO', x: 18, z: 18 },
    { name: 'VERANDA', x: 24, z: 27, watch: [18, 18] },
    { name: 'NALLEY', x: 18.5, z: -12, watch: [18, 0], post: true },
    { name: 'NBRIDGE', x: -8, z: 0, watch: [0, 12], post: true },
    { name: 'NEAST', x: 23.5, z: 2, watch: [16, 8], post: true },
    { name: 'NMARKET', x: 2, z: -4, watch: [0, 6], post: true },
    { name: 'NCANAL', x: -12.5, z: -8, watch: [-18, 6], post: true },
    { name: 'NVERANDA', x: -24, z: -3, watch: [-18, 6], post: true },
  ],
  pushTargets: ['ALLEY', 'MARKET', 'CANAL', 'COURT', 'CEAST', 'S0'],
  wallCheck: ['MARKET', 'CANAL'],
  bench: ['S0', 'ALLEY', 'ALLEYLO', 'COURT', 'NCANAL', 'DS', 'NMARKET', 'CEAST', 'CANALLO', 'CANAL', 'S0'],
};

export default function make(): MapDef {
  return buildMap(LAYOUT, LOOK, 61);
}
