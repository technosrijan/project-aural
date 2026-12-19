// The two tactical layouts, as approved from the top-down drawings (18 Dec 2026).
// Every map is carved out of solid town blocks: `open` is the walkable street and
// courtyard space; everything else inside the outer wall is buildings.
// Coordinates in metres: +x east, -z north (defenders), +z south (attackers).
// Rects are [x0, z0, x1, z1].

import type { NavNodeDef, Rect } from './mapTypes';

export type CoverDef = readonly [number, number, number, number, number]; // rect + height
export interface PlatDef { r: Rect; h: number; }

/**
 * A landmark: one big, named, hand-made piece a map is remembered by. Its footprint
 * blocks movement like cover; the render dresses it (src/world/landmarks.ts).
 *  - clocktower: a tall tower, h is the top of its shaft
 *  - fountain: a basin (1 m) with a column (3 m) in the middle
 *  - tram: a parked tram car (h is its roof), long along x
 *  - boat: a moored boat hull (h is the deck rail), long along z
 */
export type LandmarkKind = 'clocktower' | 'fountain' | 'tram' | 'boat';
export interface LandmarkDef { kind: LandmarkKind; r: Rect; h: number; }

/** A painted place name on the nearest wall, so the callouts players use are on the map itself. */
export interface CalloutDef { text: string; x: number; z: number; }

/** Every footprint that blocks walking: the cover list plus the landmarks' footprints. */
export function blockers(L: Layout): CoverDef[] {
  return [...L.cover, ...(L.landmarks ?? []).map((m) => [m.r[0], m.r[1], m.r[2], m.r[3], m.h] as const)];
}

export interface Layout {
  id: string;
  name: string;
  open: readonly Rect[];
  /** buildings standing inside open space */
  solid: readonly Rect[];
  cover: readonly CoverDef[];
  /** a gap in a building you can see and shoot through but not climb through */
  window: readonly Rect[];
  /** raised walkable platforms */
  plat: readonly PlatDef[];
  /** stairs climbing toward -z onto the platform just north of them */
  stairs: readonly Rect[];
  /** stairs climbing toward +z onto the platform just south of them (a back way up from the north) */
  stairsSouth?: readonly Rect[];
  /** covered walkways: a roof over a street */
  roof: readonly Rect[];
  /** covered market: canvas strips with light between them */
  canopy: readonly Rect[];
  /** stone bridges spanning a street high overhead (deck from 4.6 to 5.6 m), dressed with an arch underneath */
  bridges?: readonly Rect[];
  landmarks?: readonly LandmarkDef[];
  callouts?: readonly CalloutDef[];
  /** town blocks whose centre is inside one of these rects get this height: [x0, z0, x1, z1, h] */
  rise?: readonly (readonly [number, number, number, number, number])[];
  siteA: Rect; siteB: Rect;
  atk: Rect; dfn: Rect;
  /** named nav points (spawns, defender posts, push targets); the rest of the graph is generated */
  nodes: readonly NavNodeDef[];
  pushTargets: readonly string[];
  /** the nav check must fail between these two (a straight line through buildings) */
  wallCheck: readonly [string, string];
  /** where the scripted benchmark run goes, by node name */
  bench: readonly string[];
}

export const PIAZZA_LAYOUT: Layout = {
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

export const BAZAAR_LAYOUT: Layout = {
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
