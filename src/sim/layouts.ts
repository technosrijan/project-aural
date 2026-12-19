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
  open: [
    [-20, 32, 20, 47],                         // attacker spawn
    [-38, 34, -18, 41], [18, 34, 38, 41],      // spawn exits
    [-38, 4, -30, 40],                         // A Long, lower
    [-34, -2, -30, 4],                         // Long Doors (choke)
    [-38, -28, -26, -2],                       // A Long, upper (rooftop along its east side)
    [-40, -52, -14, -28],                      // A site (Terrace)
    [-4, 16, 4, 32],                           // Mid Street
    [-3, 10, 3, 16],                           // Souk Gate (choke)
    [-12, -20, 10, 10],                        // Souk (covered market)
    [-18, -8, -12, -4], [-18, -28, -14, -4],   // A Short
    [10, -16, 16, -12],                        // B Short
    [-3, -26, 3, -20],                         // Souk Top (choke)
    [-12, -46, 12, -26],                       // Defender Square
    [-14, -40, -12, -34], [12, -40, 16, -34],
    [24, -4, 38, 40],                          // B Market
    [28, -10, 32, -4],                         // B Arch (choke)
    [16, -50, 40, -10],                        // B site (Docks)
    [-16, -70, 16, -58],                       // defender spawn
    // the first legs of the A and B exits widen to meet the spawn (the drawing left them touching at a corner)
    [-22, -58, -11, -55], [-30, -55, -20, -52], // defender exit to A
    [-10, -58, -4, -46],                       // defender exit to Square
    [11, -58, 20, -55], [18, -55, 28, -50],    // defender exit to B
  ],
  solid: [
    [29, 14, 35, 20], [33, 28, 38, 31], [24, 24, 30, 28], [35, 2, 38, 8],
    [-34, 14, -30, 18], [-36, -12, -30, -8],
  ],
  cover: [
    [-8, -14, -5, -2, 1.1], [5, -12, 8, 0, 1.1], [-4.5, 0, 4.5, 3, 2.2],
    [-26, -42, -23, -39, 1.4], [-26, -46, -22.5, -43.5, 2.4], [-32, -41, -28, -37, 2.6],
    [-10.6, -17.6, -9.4, -16.4, 3.5], [-1.6, -15.6, -0.4, -14.4, 3.5], [7.4, -17.6, 8.6, -16.4, 3.5],
    [-1.6, -7.6, -0.4, -6.4, 3.5], [-10.6, 5.4, -9.4, 6.6, 3.5], [7.4, 5.4, 8.6, 6.6, 3.5],
    [-9, -41, -7.5, -32, 3.0], [7.5, -41, 9, -32, 3.0], [-3.5, -30, 3.5, -28.5, 2.4],
    [-24, -34, -20, -31.5, 2.4], [26.5, -17, 35, -14.5, 2.4], [18.5, -18, 20, -10, 2.4], [18.5, -41, 20, -33, 2.4],
    [18, -34, 30, -32, 2.4], [-20, -34, -17, -31, 2.0], [-33, -36, -30, -34, 1.1],
    [22, -24, 25, -21, 2.0], [25, -22, 27, -20, 1.1], [20, -40, 23, -37, 1.4], [33, -24, 36, -22, 1.1],
    [-4, -38, -1, -35, 1.1], [5, -32, 7, -30, 2.0], [-2, -40, 2, -33, 2.4],
    [-34, 20, -32, 23, 1.1], [-3, 34, 3, 42, 2.6], [-15, 41, -12, 44, 1.1], [12, 41, 15, 44, 1.1],
  ],
  window: [],
  // the rooftop's stairs moved 4 m north of the drawing so their foot opens onto the lane
  plat: [{ r: [-30, -26, -26, -10], h: 2.4 }, { r: [-40, -52, -30, -42], h: 1.5 }, { r: [30, -50, 40, -40], h: 1.2 }],
  stairs: [[-30, -10, -26, -6], [-36, -42, -32, -38], [33, -40, 37, -35]],
  roof: [[10, -16, 16, -12]],
  canopy: [[-12, -20, 10, 10]],
  siteA: [-40, -52, -14, -28], siteB: [16, -50, 40, -10],
  atk: [-20, 32, 20, 47], dfn: [-16, -70, 16, -58],
  nodes: [
    { name: 'DS', x: 0, z: -64 },
    { name: 'S0', x: 0, z: 45 },
    { name: 'AROOF', x: -28, z: -18, watch: [-32, 0], post: true },
    { name: 'ATERR', x: -35, z: -47, watch: [-30, -29], post: true },
    { name: 'ABOX', x: -22, z: -37, watch: [-16, -29], post: true },
    { name: 'MSQ', x: 4.5, z: -38, watch: [0, -22], post: true },
    { name: 'BDOCK', x: 35, z: -45, watch: [30, -12], post: true },
    { name: 'BCRATE', x: 24.5, z: -36, watch: [16, -14], post: true },
    { name: 'ALONG', x: -36, z: 26 },
    { name: 'LDOORS', x: -32, z: 1 },
    { name: 'MIDST', x: 0, z: 24 },
    { name: 'SOUK', x: -3, z: -6 },
    { name: 'BMKT', x: 27, z: 10 },
    { name: 'BSHORT', x: 13, z: -14 },
    { name: 'BSITE', x: 27, z: -27 },
  ],
  pushTargets: ['ALONG', 'LDOORS', 'MIDST', 'SOUK', 'BMKT', 'BSHORT', 'S0'],
  wallCheck: ['MIDST', 'ALONG'],
  bench: ['S0', 'ALONG', 'LDOORS', 'ABOX', 'DS', 'BCRATE', 'BSITE', 'BMKT', 'S0'],
};
