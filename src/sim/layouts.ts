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
 * Jaipur's observatory (drawn by src/world/jaipur.ts):
 *  - samrat: the great sundial's wall north of its landing (h is its north end's top), with a curved
 *    dial either side; the layout's own stairs and deck are its lower half
 *  - hawamahal: the front of the palace of winds on the east face of a wall (no collision of its own)
 *  - ramyantra: twelve pillars in a ring with a post in the middle, open to walk through
 *  - rashi: one of the small zodiac dials, a stepped wedge long along z
 *  - bowl: a marble bowl sunk in a plinth
 *  - chakra: a brass ring hung between two pillars, long along x
 *  - rickshaw: a parked auto-rickshaw, long along z
 * The Taj Mahal's forecourt (drawn by src/world/agra.ts):
 *  - darwaza: the great gate, its garden and the tomb, all beyond the north wall (no collision of its own)
 *  - dalan: the pillared front of a bazaar arcade, long along z; only the pillars block
 *  - parda: a screen of pierced stone
 *  - chabutra: the dressing of a low platform (the layout's own) and of the paths that meet at it
 *  - naubat: the open edge of the drum house, a deck of the layout's own
 *  - tonga: a parked two-wheeled carriage, long along z
 */
export type LandmarkKind = 'clocktower' | 'fountain' | 'tram' | 'boat' | 'billboard' | 'stupa' | 'bellhouse' | 'wheels' | 'lighthouse' | 'cannon' | 'sakura' | 'torii' | 'toro' | 'pagoda' | 'samrat' | 'hawamahal' | 'ramyantra' | 'rashi' | 'bowl' | 'chakra' | 'rickshaw' | 'darwaza' | 'dalan' | 'parda' | 'tonga' | 'chabutra' | 'naubat';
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

/** the ring of a ram yantra: twelve square pillars and the post in the middle */
export const RAM_PILLAR = 0.62;
export function ramPillars(m: LandmarkDef): Rect[] {
  const cx = (m.r[0] + m.r[2]) / 2, cz = (m.r[1] + m.r[3]) / 2, p = RAM_PILLAR / 2, R = Math.min(m.r[2] - m.r[0], m.r[3] - m.r[1]) / 2 - p;
  const out: Rect[] = Array.from({ length: 12 }, (_, k) => { const a = ((k + 0.5) / 12) * Math.PI * 2, x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R; return [x - p, z - p, x + p, z + p] as const; });
  return [...out, [cx - 0.2, cz - 0.2, cx + 0.2, cz + 0.2]];
}

/** a chakra yantra's two pillars, at the ends of its footprint (long along x) */
export function chakraPosts(m: LandmarkDef): Rect[] {
  const [x0, z0, x1, z1] = m.r, w = 0.6;
  return [[x0, z0, x0 + w, z1], [x1 - w, z0, x1, z1]];
}

/**
 * The great sundial. Its top edge climbs north from `foot` at the latitude of Jaipur, so it points at the
 * pole; each dial is a quarter circle about a point on that edge, square to it, and the edge's shadow
 * crosses it once a day. a: hours from noon as an angle, 0 at the foot of the wall, a right angle at the tip.
 */
export function samratShape(m: LandmarkDef) {
  const half = (m.r[2] - m.r[0]) / 2, cx = (m.r[0] + m.r[2]) / 2, foot = 10, slope = m.h / (foot - m.r[1]);
  const lat = Math.atan(slope), c = Math.cos(lat), s = Math.sin(lat), zc = -9, H = (foot - zc) * slope, R = (H - 0.25) / c;
  /** a point of the dial's face: sg +1 east, -1 west; a the angle; w metres along the axis from its middle; d metres off the face, into the stone */
  const at = (sg: number, a: number, w = 0, d = 0): [number, number, number] => {
    const q = R + d, k = Math.cos(a) * q;
    return [cx + sg * (half + Math.sin(a) * q), H - k * c + w * s, zc - k * s - w * c];
  };
  /** the dial's half width along the axis; the angle past which you can walk under it; the pier its tip leans on */
  const wide = 1.0, clear = Math.acos((H - 3.5) / (R * c)), tip = cx + half + R;
  return { half, cx, foot, slope, lat, R, H, zc, at, wide, clear, pier: (sg: number): Rect => (sg > 0 ? [tip, zc - 1.5, tip + 1.6, zc + 1.5] : [2 * cx - tip - 1.6, zc - 1.5, 2 * cx - tip, zc + 1.5]) };
}
/**
 * The stone of the dials, as [x0, z0, x1, z1, top, bottom]: slices along each curve and three across it (a
 * dial leans with the pole, so its north edge stands higher), and past the place where you can walk under
 * it only the band itself. Last on each side, the pier.
 */
export function samratStone(m: LandmarkDef): [number, number, number, number, number, number][] {
  const S = samratShape(m), out: [number, number, number, number, number, number][] = [], n = 9, over = 5, w = S.wide + 0.05;
  for (const sg of [-1, 1]) {
    for (let k = 0; k < n + over; k++) {
      const low = k < n, at = (i: number) => (i <= n ? (S.clear * i) / n : S.clear + ((Math.PI / 2 - 0.12 - S.clear) * (i - n)) / over), a0 = at(k), a1 = at(k + 1);
      for (let j = 0; j < 3; j++) {
        const w0 = -w + (2 * w * j) / 3, w1 = -w + (2 * w * (j + 1)) / 3, p = S.at(sg, a0, w0), q = S.at(sg, a1, w0), r = S.at(sg, a0, w1), t = S.at(sg, a1, w1);
        out.push([Math.min(p[0], q[0]), Math.min(r[2], t[2]), Math.max(p[0], q[0]), Math.max(p[2], q[2]), low ? r[1] + (t[1] - r[1]) * 0.6 + 0.05 : t[1], low ? 0 : p[1] - 0.45]);
      }
    }
    out.push([...S.pier(sg), S.H, 0]);
  }
  return out;
}
/** what of that stands on the ground */
export const samratFeet = (m: LandmarkDef): CoverDef[] => samratStone(m).filter((b) => b[5] === 0).map(([a, b, c, d, h]) => [a, b, c, d, h] as const);

/** the pillars of a bazaar arcade: one at each end and one every four metres or so */
export const DALAN_PILLAR = 0.56;
export function dalanPillars(m: LandmarkDef): Rect[] {
  const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, p = DALAN_PILLAR / 2, n = Math.round((z1 - z0) / 4);
  return Array.from({ length: n + 1 }, (_, k) => { const z = z0 + p + ((z1 - z0 - 2 * p) * k) / n; return [cx - p, z - p, cx + p, z + p] as const; });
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
  if (m.kind === 'pagoda' || m.kind === 'hawamahal' || m.kind === 'darwaza' || m.kind === 'chabutra' || m.kind === 'naubat') return [];
  if (m.kind === 'dalan') return dalanPillars(m).map(([a, b, c, d]) => [a, b, c, d, m.h] as const);
  if (m.kind === 'ramyantra') return ramPillars(m).map(([a, b, c, d]) => [a, b, c, d, m.h] as const);
  if (m.kind === 'chakra') return chakraPosts(m).map(([a, b, c, d]) => [a, b, c, d, m.h] as const);
  if (m.kind === 'samrat') return [[x0, z0, x1, z1, m.h], ...samratFeet(m)];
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
  /** half the width of a gap in the north wall you can see out through (closed by a railing) */
  northGate?: number;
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
