// Layout types: every map is carved out of solid town blocks from a top-down layout (the layouts themselves live in src/sim/maps/).
// Every map is carved out of solid town blocks: `open` is the walkable street and
// courtyard space; everything else inside the outer wall is buildings.
// Coordinates in metres: +x east, -z north (defenders), +z south (attackers).
// Rects are [x0, z0, x1, z1].

import type { NavNodeDef, Rect } from './mapTypes';

export type CoverDef = readonly [number, number, number, number, number]; // rect + height
/**
 * A raised walkable surface. A plain platform is solid down to the ground; a deck is a
 * slab (an elevated walkway, a bridge you can walk on) with open ground underneath.
 */
export interface PlatDef { r: Rect; h: number; deck?: boolean; }
/** a deck's slab thickness: walk on top at h, walk underneath below h - DECK_T */
export const DECK_T = 0.35;

/**
 * A landmark: one big, named, hand-made piece a map is remembered by. Its footprint
 * blocks movement like cover; the render dresses it (src/world/landmarks.ts).
 *  - clocktower: a tall tower, h is the top of its shaft
 *  - fountain: a basin (1 m) with a column (3 m) in the middle
 *  - tram: a parked tram car (h is its roof), long along x
 *  - boat: a moored boat hull (h is the deck rail), long along z
 *  - billboard: a lit board high on two steel legs (h is its top); only the legs block
 *  - sakura: a giant cherry tree on a stone mound (h is the mound's top)
 *  - torii: a shrine gate across a doorway, long along x (h is its top); only the posts block
 *  - toro: a stone lantern (h is its top)
 *  - pagoda: a five-storey pagoda standing among the houses (h is its spire's top); the houses are its collision
 */
export type LandmarkKind = 'clocktower' | 'fountain' | 'tram' | 'boat' | 'billboard' | 'stupa' | 'bellhouse' | 'wheels' | 'lighthouse' | 'cannon' | 'sakura' | 'torii' | 'toro' | 'pagoda';
export interface LandmarkDef { kind: LandmarkKind; r: Rect; h: number; }

/** A painted place name on the nearest wall, so the callouts players use are on the map itself. */
export interface CalloutDef { text: string; x: number; z: number; }

/** the four posts of a bell house, inset from its corners */
export const BELL_POST = 0.42;
export function bellPosts(m: LandmarkDef): Rect[] {
  const [x0, z0, x1, z1] = m.r, p = BELL_POST, i = 0.2;
  return [[x0 + i, z0 + i], [x1 - i - p, z0 + i], [x0 + i, z1 - i - p], [x1 - i - p, z1 - i - p]].map(([x, z]) => [x, z, x + p, z + p] as const);
}

/** a torii's two posts, just inside the ends of its footprint (long along x) */
export const TORII_POST = 0.5;
export function toriiPosts(m: LandmarkDef): Rect[] {
  const [x0, z0, x1, z1] = m.r, cz = (z0 + z1) / 2, p = TORII_POST / 2, i = 0.35;
  return [[x0 + i, cz - p, x0 + i + TORII_POST, cz + p], [x1 - i - TORII_POST, cz - p, x1 - i, cz + p]];
}

/** Every footprint that blocks walking: the cover list plus the landmarks' footprints. */
export function blockers(L: Layout): CoverDef[] {
  return [...L.cover, ...(L.landmarks ?? []).flatMap((m) => landmarkFeet(m))];
}

/** what of a landmark stands on the ground: the whole footprint, or for a billboard its two legs */
export function landmarkFeet(m: LandmarkDef): CoverDef[] {
  const [x0, z0, x1, z1] = m.r;
  // a bell house stands on four posts; the bell hangs above head height
  if (m.kind === 'bellhouse') return bellPosts(m).map(([a, b, c, d]) => [a, b, c, d, m.h] as const);
  if (m.kind === 'pagoda') return [];
  if (m.kind === 'torii') return toriiPosts(m).map(([a, b, c, d]) => [a, b, c, d, m.h] as const);
  if (m.kind !== 'billboard') return [[x0, z0, x1, z1, m.h]];
  const alongX = x1 - x0 >= z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, half = (alongX ? x1 - x0 : z1 - z0) / 2 - 0.6;
  return [-1, 1].map((k) => (alongX
    ? [cx + k * half - 0.3, cz - 0.3, cx + k * half + 0.3, cz + 0.3, m.h] as const
    : [cx - 0.3, cz + k * half - 0.3, cx + 0.3, cz + k * half + 0.3, m.h] as const));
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
  /** strings of prayer flags overhead: from (x0, z0) to (x1, z1), hung at height y (to y1 at the far end if given; render only) */
  flags?: readonly (readonly [number, number, number, number, number] | readonly [number, number, number, number, number, number])[];
  landmarks?: readonly LandmarkDef[];
  callouts?: readonly CalloutDef[];
  /** town blocks whose centre is inside one of these rects get this height: [x0, z0, x1, z1, h] */
  rise?: readonly (readonly [number, number, number, number, number])[];
  siteA: Rect; siteB: Rect;
  atk: Rect; dfn: Rect;
  /** named nav points (spawns, defender posts, push targets); the rest of the graph is generated */
  nodes: readonly NavNodeDef[];
  /** named points that stand on a deck rather than on the ground underneath it */
  deckNodes?: readonly string[];
  pushTargets: readonly string[];
  /** the nav check must fail between these two (a straight line through buildings) */
  wallCheck: readonly [string, string];
  /** where the scripted benchmark run goes, by node name */
  bench: readonly string[];
}
