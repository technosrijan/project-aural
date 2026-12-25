import { buildMap } from '../fromLayout';
import type { Layout } from '../layouts';
import type { MapDef } from '../mapTypes';

// Relay: a rooftop train station at dusk. Glass, concrete and neon; an old rail line runs
// over the concourse as a walkway you can fight on and under; A is two platforms with a
// commuter train between them, B is a rooftop under a big lit billboard with a helipad.
const LOOK: MapDef['look'] = {
  // dusk: a low pink sun in the west, a deep blue sky, violet haze; neon does the rest
  light: {
    sunDir: [-0.78, 0.24, 0.34],
    sun: [0xffa078, 2.1], sky: [0xa6a2e0, 1.1], ground: [0x9a7f92, 0.5], bounce: [0xff8a68, 0.22],
    fog: 0xb887a2, fogNear: 55, fogFar: 210, zenith: 0x2a3580, horizon: 0xffae86, sunGlow: 0xff8a5a,
  },
  palette: [[0.88, 0.89, 0.91], [0.76, 0.80, 0.86], [0.92, 0.88, 0.83], [0.68, 0.72, 0.79], [0.90, 0.84, 0.88], [0.82, 0.86, 0.84], [0.96, 0.94, 0.91], [0.72, 0.74, 0.82]],
  paletteMix: 0.5,
  // the twist: neon pink light strips, cyan signs, a cobalt train
  mats: { 8: 0xc4c8d0, 9: 0x2f6fd8, 10: 0x5c6272, 11: 0xff6ad5, 16: 0xff4f9a, 19: 0xe6e9ee, 20: 0x8a90a0, 12: 0x8c94ac, 22: 0x2b3440, 24: 0x5ff6ff, 14: 0x8a7a6a },
  floor: 'concrete', inlay: 0x8a96a8, cladding: 0x767f98,
  ground: [], groundTint: [1, 1, 1], groundGrass: 0,
  menuView: [26, 2.2, -44, 2.09, 0.1],
  lobby: [25, 0, -17, 0.12, 0.14],
  rugs: [],
  wallUnder: 'none',
  roofs: 'flat',
  modern: true,
  attackZ: 34, defendZ: -58, aX: -16, bX: 16,
  walls: { attack: [0.80, 0.84, 0.92], defend: [0.92, 0.82, 0.88], a: [0.74, 0.88, 0.92], b: [0.94, 0.84, 0.76], mid: [0.90, 0.90, 0.92] },
  accents: { attack: [0.95, 0.30, 0.60], defend: [0.30, 0.80, 0.90], a: [0.25, 0.75, 0.85], b: [0.98, 0.55, 0.25], mid: [0.60, 0.40, 0.95] },
  siteA: 0x8fd3e0, siteB: 0xf2b88a,
  siteRectA: [-40, -55, -16, -26], siteRectB: [16, -52, 40, -24],
  cobbleA: [0.62, 0.78, 0.82], cobbleB: [0.86, 0.72, 0.62], borderA: [0.10, 0.60, 0.70], borderB: [0.95, 0.45, 0.15],
  deck: [-16, 34, 16, 47],
  floorTint: 0xe2e4ec,
  skyline: [[0.46, 0.48, 0.58], [0.40, 0.42, 0.54], [0.54, 0.50, 0.62]],
  // backlit station signs: dark glass, cyan lettering, a pink rim
  signs: { bg: 0x161b24, fg: 0x6ff6ff, edge: 0xff5fd2 },
};

const LAYOUT: Layout = {
  id: 'relay', name: 'Relay',
  open: [
    [-16, 34, 16, 47],                         // attacker spawn
    [-36, 36, -16, 42], [16, 36, 36, 42],      // spawn exits west and east
    [-38, 3, -30, 42],                         // the Arcade (A lane)
    [-38, -14, -24, 3],                        // West Yard
    [-29, -26, -22, -14],                      // A Main (off the line of the Arcade)
    [-40, -55, -16, -26],                      // A site: the Platforms
    [-4, 12, 4, 34],                           // the Ramp (mid)
    [-3, 8, 3, 12],                            // Turnstiles (choke)
    [-14, -18, 14, 8],                         // the Concourse, with the Line overhead
    [-24, -8, -14, -3], [14, -8, 24, -3],      // under the Line, west and east of the Concourse
    [-22, -3, -18, 3], [18, -3, 22, 3],        // the stairs up onto the Line
    [-22, 3, -14, 7], [14, 3, 22, 7],          // the stairs' feet, off the Concourse
    [21, -14, 38, 3],                          // East Yard
    [28, 3, 36, 42],                           // Service Road (B lane)
    [21, -24, 28, -14],                        // B Main (off the line of the Service Road)
    [16, -52, 40, -24],                        // B site: the Rooftop
    [2, -26, 7, -18],                          // Gates (choke, off the line of the Ramp)
    [-10, -46, 10, -26],                       // Ticket Hall
    [-16, -34, -10, -28], [10, -44, 16, -38],  // Ticket Hall to A and to B (offset)
    [-16, -70, 16, -58],                       // defender spawn
    [-6, -58, 0, -46],                         // defender exit to the Ticket Hall
    [-20, -66, -16, -55],                      // defender exit to A
    [16, -66, 24, -60], [18, -60, 24, -52],    // defender exit to B
  ],
  solid: [[-36, 20, -33, 26], [31, 18, 36, 22], [-33, 6, -30, 10]],
  cover: [
    // A: crates on the platforms (tops 1.1 m above them) and in front of them
    [-38, -38, -36, -36, 2.1], [-24, -42, -22, -40, 2.1], [-37, -29, -34, -27.5, 1.1],
    // the Concourse: the Line's pillars, kiosks and benches
    [-8.5, -6, -7.5, -5, 2.85], [-2, -7.2, 2, -3.8, 2.85], [7.5, -6, 8.5, -5, 2.85],
    [-11, 2, -7, 4.5, 2.2], [6, -14, 10, -11.5, 2.2], [-3, -14, 0, -12, 1.1], [3, 1, 6, 3, 1.1], [1, -12, 5, -9.5, 2.2], [-6, -3, -3, -1, 2.2],
    // the yards
    [-36, -10, -33, -7, 1.1], [-29, -12, -26, -10, 2.2], [-29, -22, -26.6, -19, 2.2], [26, -10, 29, -7, 2.2], [33, -2, 36, 1, 1.1],
    // B: plant boxes and stacks on the Rooftop
    [20, -30, 23.5, -27, 2.4], [24, -40, 29, -37, 2.4], [33, -31, 36, -28, 2.0], [19, -46, 22, -43, 1.1], [30, -30, 33, -27.5, 2.2],
    // the Ticket Hall
    [-6, -42, -3, -40, 1.1], [5, -32, 8, -30, 2.2], [-8, -37, -5, -34, 2.2], [-6, -33, -3, -30.5, 2.2],
    // lanes and spawn
    // breaks in the long lanes: a chicane under the Line, the hall, the site entries
    [-19.5, -5.5, -17, -3, 2.85], [17, -8, 19.5, -5.5, 2.85], [3, -38, 6, -35, 2.4],
    [21, -50, 24.5, -47, 2.4], [-20.9, -52.5, -17, -49.5, 2.4], [-32, -6, -29, -3, 2.2],
    [8, 3, 11, 6, 2.2], [-34, 12, -31, 15, 2.2], [30, 12, 33, 15, 2.2], [-38, 30, -34, 33, 2.2], [28, 28, 32, 31, 2.2], [-3, 35, 3, 43, 2.6], [-12, 40, -9, 43, 1.1], [9, 40, 12, 43, 1.1],
  ],
  window: [],
  plat: [
    { r: [-22, -8, 22, -3], h: 3.2, deck: true },       // the Line: an old rail line over the Concourse, walkable
    { r: [-40, -48, -34, -30], h: 1.0 },                 // Platform 1
    { r: [-26, -48, -20, -30], h: 1.0 },                 // Platform 2
    { r: [28, -50, 40, -40], h: 1.4 },                   // the Helipad
  ],
  stairs: [[-22, -3, -18, 3], [18, -3, 22, 3], [-39, -30, -35, -27], [-26, -30, -22, -27], [30, -40, 34, -35]],
  stairsSouth: [[-39, -52, -35, -48], [-25, -52, -21, -48]],
  roof: [],
  canopy: [],
  landmarks: [
    { kind: 'tram', r: [-31.5, -47, -28.5, -31], h: 3.2 },   // the commuter train between the platforms
    { kind: 'billboard', r: [22, -35, 34, -34.4], h: 8.2 }, // the big lit board over the Rooftop
    { kind: 'clocktower', r: [-2, -40, 2, -36], h: 15 },    // the station clock in the Ticket Hall
  ],
  rise: [
    [-41, -72, -12, -55, 12.5], [12, -72, 41, -52, 13.5],   // office towers behind the sites
    [-14, -24, 14, 12, 7.2],                                 // the low station buildings round the Concourse
    [-41, 3, -36, 40, 9.6], [36, 3, 41, 40, 9.6],
  ],
  callouts: [
    { text: '◀ A', x: -14, z: 34.6 }, { text: 'MID ▲', x: -6, z: 34.6 }, { text: 'B ▶', x: 12, z: 34.6 },
    { text: 'ARCADE', x: -30.5, z: 30 }, { text: 'WEST YARD', x: -24.5, z: -11 }, { text: 'A MAIN', x: -22.5, z: -20 },
    { text: 'PLATFORM 1', x: -39.5, z: -40 }, { text: 'PLATFORM 2', x: -16.5, z: -45 },
    { text: 'RAMP', x: 3.5, z: 26 }, { text: 'CONCOURSE', x: -13.5, z: -14 }, { text: 'GATES', x: 6.5, z: -22 },
    { text: 'TICKET HALL', x: -9.5, z: -42 }, { text: 'EAST YARD', x: 37.5, z: -6 }, { text: 'SERVICE RD', x: 35.5, z: 14 },
    { text: 'B MAIN', x: 27.5, z: -20 }, { text: 'ROOFTOP', x: 16.5, z: -30 }, { text: 'HELIPAD', x: 39.5, z: -36 },
  ],
  siteA: [-40, -55, -16, -26], siteB: [16, -52, 40, -24],
  atk: [-16, 34, 16, 47], dfn: [-16, -70, 16, -58],
  nodes: [
    { name: 'DS', x: 0, z: -64 },
    { name: 'S0', x: 0, z: 45 },
    { name: 'AP1', x: -37, z: -42, watch: [-25, -24], post: true },
    { name: 'AP2', x: -23, z: -40, watch: [-16, -31], post: true },
    { name: 'ATRACK', x: -18, z: -50, watch: [-27, -26], post: true },
    { name: 'MHALL', x: 0, z: -30, watch: [4.5, -18], post: true },
    { name: 'BPAD', x: 38, z: -43, watch: [25, -24], post: true },
    { name: 'BSTACK', x: 18, z: -48, watch: [13, -39], post: true },
    { name: 'LINE', x: 0, z: -5.5 },
    { name: 'ARCADE', x: -34, z: 26 },
    { name: 'WYARD', x: -32, z: -4 },
    { name: 'RAMP', x: 0, z: 24 },
    { name: 'CONC', x: 0, z: 0 },
    { name: 'SERVICE', x: 32, z: 26 },
    { name: 'EYARD', x: 31, z: -4 },
    { name: 'BSITE', x: 27, z: -33 },
  ],
  deckNodes: ['LINE'],
  pushTargets: ['ARCADE', 'WYARD', 'RAMP', 'CONC', 'SERVICE', 'EYARD', 'S0'],
  wallCheck: ['RAMP', 'ARCADE'],
  bench: ['S0', 'ARCADE', 'WYARD', 'AP2', 'DS', 'BSTACK', 'BSITE', 'SERVICE', 'S0'],
};

/** Built when this map is picked; the module itself only holds data, so fetching it ahead is cheap. */
export default function make(): MapDef {
  return buildMap(LAYOUT, LOOK, 31);
}
