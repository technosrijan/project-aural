import { buildMap } from '../fromLayout';
import type { Layout } from '../layouts';
import type { MapDef } from '../mapTypes';

// Bazaar: a desert port at golden hour. A on the rooftops, a two-floor souk, B on the quay by a dhow.
const LOOK: MapDef['look'] = {
  // golden hour: low orange sun from the west, long shadows, cool blue sky fill, warm haze
  light: {
    sunDir: [-0.72, 0.45, 0.22],
    sun: [0xffc48c, 1.9], sky: [0xa8bfe0, 0.8], ground: [0xd4a272, 0.5], bounce: [0xffa860, 0.34],
    fog: 0xf0caa2, fogNear: 45, fogFar: 210, zenith: 0x5878c0, horizon: 0xf8d2a4, sunGlow: 0xffb066,
  },
  palette: [[1.0, 0.98, 0.94], [0.97, 0.87, 0.69], [0.91, 0.71, 0.53], [0.84, 0.91, 0.97], [0.96, 0.81, 0.71], [0.93, 0.73, 0.45], [0.93, 0.96, 0.99], [0.89, 0.83, 0.67]],
  paletteMix: 0.6,
  // the twist: warm orange and copper tech; cargo cases in orange, lights and banners in amber
  mats: { 8: 0xe9d0a2, 19: 0x8a5a3a, 16: 0xe0a040, 14: 0x9a6a44, 2: 0xc98d58, 10: 0xd8bf94, 20: 0xd8bf94, 11: 0xffb04a, 22: 0xe07a34, 24: 0xffa040 },
  floor: 'terracotta', inlay: 0xc0794a, cladding: 0x9a8b7c,
  // dusty market ground in the B market and the lower A long; patterned runners down Mid Street, in the Souk and the Square
  ground: [[16, -2, 24, 40], [-38, 6, -30, 40]], groundTint: [1.22, 1.1, 0.94], groundGrass: 0,
  menuView: [22, 2.2, -66, 2.09, 0.08],
  lobby: [3, 0, -6, 0.15, 0.14],
  rugs: [[-4.4, 19, -1.6, 33], [-11, -14, 3, -7.2], [-7, -48, -1, -43]],
  wallUnder: 'stone',
  roofs: 'flat',
  attackZ: 34, defendZ: -58, aX: -14, bX: 16,
  walls: { attack: [0.92, 0.82, 0.66], defend: [0.72, 0.74, 0.88], a: [0.97, 0.82, 0.52], b: [0.88, 0.60, 0.46], mid: [0.98, 0.95, 0.88] },
  accents: { attack: [0.78, 0.26, 0.20], defend: [0.92, 0.70, 0.22], a: [0.13, 0.42, 0.72], b: [0.10, 0.58, 0.58], mid: [0.16, 0.50, 0.66] },
  siteA: 0xf3d58c, siteB: 0x9fcfd0,
  siteRectA: [-40, -52, -14, -24], siteRectB: [16, -52, 40, -16],
  cobbleA: [0.90, 0.78, 0.56], cobbleB: [0.58, 0.72, 0.74], borderA: [0.85, 0.55, 0.12], borderB: [0.10, 0.45, 0.62],
  deck: [-22, 34, 6, 47],
  floorTint: 0xfff4e6,
  skyline: [[0.97, 0.90, 0.76], [0.95, 0.76, 0.55], [0.82, 0.86, 0.92]],
  // glazed tile plaques: cobalt with cream lettering and a brass rim
  signs: { bg: 0x1f4f9a, fg: 0xfbf1dc, edge: 0xc99a4a },
};

const LAYOUT: Layout = {
  id: 'bazaar', name: 'Bazaar',
  // A port market where the fight goes up and down: A is a rooftop over a courtyard,
  // the Souk has a gallery you can drop from, B is the quay with a dhow hauled up on it.
  // The spawns sit off-centre (attackers west, defenders east), so the lanes differ in length.
  open: [
    [-22, 34, 6, 47],                          // attacker spawn
    [-36, 36, -22, 42], [6, 36, 20, 42],       // spawn exits west and east
    [-38, 4, -30, 42],                         // A Long
    [-38, -4, -25, 4],                         // the Yard at the top of A Long
    [-29, -10, -25, -4],                       // Kasbah Gate (choke), off the line of the lane
    [-34, -24, -26, -10],                      // A Long, upper
    [-40, -52, -14, -24],                      // A site: the Courtyard, with the Rooftop at its back
    [-6, 18, 0, 34],                           // Spice Street
    [-5, 14, -1, 18],                          // Souk Gate (choke)
    [-12, -22, 10, 14],                        // the Souk (covered; the Gallery along its east side)
    [-16, -14, -12, -8], [-20, -24, -14, -8],  // A Short
    [10, -22, 17, -16],                        // B Short (under the Gallery's drop)
    [2, -28, 7, -22],                          // Souk Top (choke), off the line of Spice Street
    [-8, -48, 10, -28],                        // the Square
    [-14, -46, -8, -41], [10, -34, 16, -29],   // Square to A and to B (offset, so they never line up)
    [16, 0, 24, 42],                           // Harbour Road
    [17, -16, 22, 0],                          // Harbour Arch (choke)
    [16, -52, 40, -16],                        // B site: the Quay
    [-4, -70, 26, -58],                        // defender spawn
    [-6, -58, 0, -48],                         // defender exit to the Square
    [22, -58, 28, -52],                        // defender exit to B
    [-14, -66, -4, -60], [-24, -62, -14, -56], [-24, -56, -18, -52], // defender exit to A
    [-38, -62, -24, -56],                      // the back alley under the Rooftop
    [-37, -56, -33, -52],                      // the stairwell from the back alley up onto the Rooftop
  ],
  solid: [
    [-38, 14, -35, 20], [-33, 28, -30, 32], [19, 10, 24, 14], [16, 30, 21, 34],
  ],
  cover: [
    // A: crates on the Rooftop (their tops 1.1 m above the roof), and the Courtyard below
    [-34, -48, -31, -45.5, 3.7], [-30, -43.5, -28, -41, 3.7],
    [-24, -34, -21, -31, 1.1], [-23, -47, -17, -44, 2.2], [-31, -30, -26.5, -28, 2.2], [-20, -28, -16, -26, 2.2], [-18, -38, -16, -35, 1.1],
    // the Square
    [4.5, -32, 7, -30, 2.2], [-6, -45, -4, -43, 1.1], [5, -46, 8, -43, 2.2], [-6, -40, -3, -37, 2.4],
    // the Souk: stalls, and the canopy's posts
    [-9, -12, -6, -3, 2.2], [-4, -6, 2, 3, 2.2], [-9, 4, -5, 7, 2.2], [-7.5, -17, -5, -14.5, 2.2], [-6.5, -20.5, -5.5, -19.5, 3.5], [0.5, -19, 1.5, -18, 3.5],
    // B: the Quay
    [17, -28.5, 23.5, -23, 2.4], [24, -29, 27, -27, 1.1], [24, -37, 29, -35, 2.4], [18, -45, 21, -42, 1.4], [26, -22, 29, -20, 2.0], [29, -34, 31, -32, 1.1],
    // lanes and spawn
    [19, 20, 22, 23, 1.1], [17, 4, 20, 7, 2.2], [-36, 20, -34, 23, 1.1], [-34, 0, -32, 3, 1.1], [-29, -22, -26, -19, 2.4], [-31, -2, -28, 1, 2.2],
    [-14, 40, -11, 43, 1.1], [-6, 35, -2, 43, 2.6], [1, 40, 4, 43, 1.1],
  ],
  window: [],
  // the Rooftop over A (2.6 m), the Gallery in the Souk (3 m), the loading Dock on B (1.2 m)
  plat: [{ r: [-40, -52, -26, -38], h: 2.6 }, { r: [4, -22, 10, 0], h: 3.0 }, { r: [28, -52, 40, -46], h: 1.2 }],
  stairs: [[-38, -38, -35, -33], [-30, -38, -27, -33], [5, 0, 9, 5], [30, -46, 33, -42]],
  stairsSouth: [[-37, -57, -33, -52]],
  roof: [],
  canopy: [[-12, -22, 10, 14]],
  bridges: [[-38, 10, -30, 13], [16, 24, 24, 27]],
  landmarks: [
    { kind: 'boat', r: [33, -42, 37.5, -26], h: 2.4 },        // a dhow hauled up on the quay
    { kind: 'clocktower', r: [0, -42, 4.5, -38], h: 18 },      // the harbour clock over the Square
  ],
  rise: [
    [-41, -72, -12, -52, 10.8], [10, -72, 41, -52, 10.2], // tall backdrops behind the sites
    [-14, -24, 14, 16, 8.6],                               // the Souk's walls stand high round it
  ],
  callouts: [
    { text: '◀ A', x: -20, z: 34.6 }, { text: 'MID ▲', x: -8, z: 34.6 }, { text: 'B ▶', x: 4, z: 34.6 },
    { text: 'A LONG', x: -30.5, z: 24 }, { text: 'KASBAH GATE', x: -25.5, z: 2 }, { text: 'A SHORT', x: -14.5, z: -18 },
    { text: 'A SITE', x: -14.5, z: -30 }, { text: 'COURTYARD', x: -39.5, z: -30 }, { text: 'BACK ALLEY', x: -30, z: -61.5 },
    { text: 'SPICE ST', x: -0.5, z: 26 }, { text: 'SOUK', x: -11.5, z: 2 }, { text: 'GALLERY', x: 9.5, z: 6 },
    { text: 'SOUK TOP', x: 6.5, z: -25 }, { text: 'SQUARE', x: 9.5, z: -44 },
    { text: 'HARBOUR RD', x: 23.5, z: 34 }, { text: 'HARBOUR ARCH', x: 21.5, z: -6 }, { text: 'B SHORT', x: 13, z: -16.5 },
    { text: 'QUAY', x: 39.5, z: -20 }, { text: 'DOCK', x: 24, z: -51.5 }, { text: 'BEHIND BOAT', x: 39.5, z: -38 },
  ],
  siteA: [-40, -52, -14, -24], siteB: [16, -52, 40, -16],
  atk: [-22, 34, 6, 47], dfn: [-4, -70, 26, -58],
  nodes: [
    { name: 'DS', x: 11, z: -64 },
    { name: 'S0', x: 0, z: 44.5 },
    { name: 'AROOF', x: -33, z: -42, watch: [-27, -26], post: true },
    { name: 'ABOX', x: -22, z: -42, watch: [-17, -26], post: true },
    { name: 'AYARD', x: -36, z: -32, watch: [-33, -12], post: true },
    { name: 'MSQ', x: 0, z: -34, watch: [0.5, -22], post: true },
    { name: 'BDOCK', x: 35, z: -49, watch: [20, -16], post: true },
    { name: 'BBOAT', x: 30, z: -38, watch: [19.5, -16], post: true },
    { name: 'GALLERY', x: 7, z: -10 },
    { name: 'ALONG', x: -34, z: 26 },
    { name: 'AGATE', x: -27, z: -7 },
    { name: 'MIDST', x: -3, z: 26 },
    { name: 'SOUK', x: -3, z: -10 },
    { name: 'HARB', x: 20, z: 20 },
    { name: 'BSHORT', x: 13, z: -19 },
    { name: 'BSITE', x: 24, z: -30 },
  ],
  pushTargets: ['ALONG', 'AGATE', 'MIDST', 'SOUK', 'HARB', 'BSHORT', 'S0'],
  wallCheck: ['MIDST', 'ALONG'],
  bench: ['S0', 'ALONG', 'AGATE', 'ABOX', 'DS', 'BBOAT', 'BSITE', 'HARB', 'S0'],
};

/** Built when this map is picked; the module itself only holds data, so fetching it ahead is cheap. */
export default function make(): MapDef {
  return buildMap(LAYOUT, LOOK, 23);
}
