// Shared map types and the box builder every map is written with.
// Units are metres. +x is east, -z is north. Floor top is y = 0.
// Every map keeps the same plan: attackers spawn south, defenders north,
// site A to the west and site B to the east, a practice range behind attacker spawn.

export const enum Mat {
  Floor = 0,
  Wall = 1,
  Cover = 2,
  SiteA = 3,
  SiteB = 4,
  Spawn = 5,
  Range = 6,
  Trim = 7,
  // visual-only materials (render decor, never in the collision list)
  Stone = 8,
  Accent = 9,
  Roof = 10,
  Lamp = 11,
  Metal = 12,
  Facade = 13,
  // hand-placed scenery (src/world/props.ts)
  Plank = 14,
  Shutter = 15,
  Awning = 16,
  Window = 17,
  Door = 18,
  Frame = 19,
  RoofTile = 20,
  Bark = 21,
  // the modern set
  Case = 22,
  Vent = 23,
  Sign = 24,
  Solar = 25,
  Hazard = 26,
  /** a clipped hedge */
  Hedge = 27,
  /** pale sawn timber: a crate's frame */
  Batten = 28,
}

export interface Box {
  cx: number; cy: number; cz: number;
  sx: number; sy: number; sz: number;
  /** building colour index into the map's palette (0..7), render only */
  tone?: number;
  /** rotation about the x axis in radians (used for ramps) */
  rx: number;
  mat: Mat;
  collide: boolean;
  /** collision only: the render draws a dressed shape around it instead (a dome, a bell) */
  hide?: boolean;
}

/** Target dummies in the practice range; some strafe. (Bots hold the map itself.) */
export interface DummyDef { x: number; z: number; strafeAmp: number; strafeHz: number; }

export interface NavNodeDef {
  name: string;
  x: number;
  z: number;
  /** spot this node watches from when used as a hold position */
  watch?: [number, number];
  /** defender posts: where bots set up at the start */
  post?: boolean;
  /** the floor height here, when the map knows it (a point under a walkway and one on top share x and z) */
  y?: number;
}

type RGB = readonly [number, number, number];
export type Rect = readonly [number, number, number, number];
/** Is (x, z) inside any of the rectangles? */
export const inRects = (rs: readonly Rect[], x: number, z: number): boolean => rs.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
/** Per-area colours: attacker spawn, defender spawn, A side, B side, mid. */
export interface AreaColours { attack: RGB; defend: RGB; a: RGB; b: RGB; mid: RGB; }

/** How the map is painted: the areas, their colours and the painted floor zones. */
/** a colour as sRGB hex and a strength */
export type Lit = readonly [number, number];

/** time of day: sun, sky and fog for one map (three-free, so the bake worker can read it) */
export interface MapLight {
  sunDir: readonly [number, number, number];
  sun: Lit; sky: Lit; ground: Lit; bounce: Lit;
  fog: number; fogNear: number; fogFar: number;
  zenith: number; horizon: number;
  /** colour of the glow around the sun disc in the sky */
  sunGlow: number;
}

export interface MapLook {
  light: MapLight;
  /** each building gets one of these wall colours, mixed into its area colour */
  palette: readonly RGB[];
  /** how much of the palette colour goes into the wall (the rest is the area colour) */
  paletteMix: number;
  /** per-map tints for kit materials (Mat -> sRGB hex) */
  mats: Partial<Record<number, number>>;
  /** roof style for the town blocks */
  roofs: 'pitched' | 'flat';
  /** the modern set: glass fronts, ribbon windows, neon and rooftop plant (with flat roofs) */
  modern?: boolean;
  /** the monastery set: a timber frieze under the roofline, black window surrounds, gilded trim */
  monastery?: boolean;
  /** what lies outside the arena: a town skyline, a cliff edge over a sea of cloud with snow peaks, or a town on three sides and a landmark's garden to the north */
  backdrop?: 'town' | 'peaks' | 'sea' | 'garden';
  /** the trees in the planters: palms or olives (by default palms with flat roofs, olives with pitched) */
  foliage?: 'palm' | 'olive' | 'sakura';
  /** festival night: lit windows, paper lanterns on the strings overhead, their light on the walls, fireworks */
  festival?: boolean;
  /** the pink city: rose limewash with white painted borders, cusped arches, jharokha bays and domed kiosks (with flat roofs) */
  pink?: boolean;
  /** old Agra: red sandstone and limewash, marble lines, arcaded shops (with flat roofs) */
  agra?: boolean;
  /**
   * The map's own painted textures (src/world/ownTextures.ts): they take the places
   * of layers this map never shows, so they cost no extra memory. Which material shows which layer.
   */
  own?: Partial<Record<number, number>>;
  /** crates: mostly modern cargo cases, or all wooden */
  crates?: 'cases' | 'wood';
  /** the inner edge of the bomb sites: hazard stripes, or a brass inlay */
  siteTrim?: 'hazard' | 'brass';
  /** the street floor: big concrete slabs, terracotta tiles, or stone paving */
  floor: 'concrete' | 'terracotta' | 'paving';
  /** inlay strips in the floor and the trim on the wall cladding (sRGB hex) */
  inlay: number;
  /** the metal cladding along the foot of the walls (sRGB hex) */
  cladding: number;
  /** what the foot of every wall is made of: a course of stone (the default), timber, or metal panel */
  plinth?: 'stone' | 'wood' | 'panel';
  /** patches of bare ground where the paving gives way (x0, z0, x1, z1) */
  ground: readonly (readonly [number, number, number, number])[];
  /** tint on the earth, and how much grass grows in it (0..1) */
  groundTint: RGB;
  groundGrass: number;
  /** where the main menu looks at the map from: x, eye y, z, yaw, pitch */
  menuView: readonly [number, number, number, number, number];
  /** the lobby: a spot in the streets with the best thing on the map rising behind it: the camera's x, floor height, z and yaw. How the squad
   * stands there and how the camera sees it is the same on every map (render/lineup.ts) */
  lobby?: readonly [number, number, number, number];
  /** patterned tile runners laid into the floor (x0, z0, x1, z1) */
  rugs: readonly (readonly [number, number, number, number])[];
  /** what shows where the wall paint has chipped */
  wallUnder: 'brick' | 'stone' | 'none';
  /** walls south of this z are attacker side, north of defendZ defender side */
  attackZ: number; defendZ: number;
  /** walls west of aX are A side, east of bX are B side */
  aX: number; bX: number;
  walls: AreaColours;
  /** shutters, doors, awnings */
  accents: AreaColours;
  /** site boxes and platforms */
  siteA: number; siteB: number;
  /** bomb-site cobbles [x0, z0, x1, z1], their tint and border colour */
  siteRectA: readonly [number, number, number, number]; siteRectB: readonly [number, number, number, number];
  cobbleA: RGB; cobbleB: RGB; borderA: RGB; borderB: RGB;
  /** wooden decking [x0, z0, x1, z1] */
  deck: readonly [number, number, number, number];
  floorTint: number;
  /** skyline buildings: base and two alternates */
  skyline: readonly [RGB, RGB, RGB];
  /** callout signs: plate, lettering and rim colours (sRGB hex) */
  signs?: { bg: number; fg: number; edge: number };
}

export interface MapDef {
  id: string;
  name: string;
  boxes: readonly Box[];
  /** outer walls' inside face, for the scenery just outside */
  arena: { x0: number; x1: number; z0: number; z1: number };
  attackerSpawn: { x: number; y: number; z: number; yaw: number };
  /** defenders spread along x from x0 in steps of dx, at z */
  defenderSpawn: { x0: number; dx: number; z: number };
  /** attacker spawn room: during the buy phase you can walk around in here only */
  spawnRoom: { x0: number; x1: number; z0: number; z1: number };
  dummies: readonly DummyDef[];
  /** route for the scripted benchmark run (x, z pairs) */
  benchRoute: readonly number[];
  navNodes: readonly NavNodeDef[];
  navEdges: readonly [string, string][];
  /** closed buildings [x0, z0, x1, z1]: nobody sees inside, so no windows or vines there */
  closed: readonly Rect[];
  /** where pushing bots head */
  pushTargets: readonly string[];
  look: MapLook;
  /** layout maps: the town blocks, for the render's facade kit */
  geom?: import('./fromLayout').LayoutGeom;
}

export class MapBuilder {
  readonly boxes: Box[] = [];
  readonly closed: Rect[] = [];
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, mat: Mat, collide = true, rx = 0): void {
    this.boxes.push({ cx, cy, cz, sx, sy, sz, rx, mat, collide });
  }
  /** Axis-aligned box given by its bottom (y0) and height. */
  block(cx: number, cz: number, sx: number, sz: number, h: number, mat: Mat, y0 = 0): void {
    this.box(cx, y0 + h / 2, cz, sx, h, sz, mat);
  }
  /** Axis-aligned box given by its corners. */
  rect(x0: number, z0: number, x1: number, z1: number, h: number, mat: Mat, y0 = 0): void {
    this.block((x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(z1 - z0), h, mat, y0);
  }
  /** A collision-only box (corners, height, bottom): the render dresses it instead of drawing it. */
  hidden(x0: number, z0: number, x1: number, z1: number, h: number, y0 = 0): void {
    this.rect(x0, z0, x1, z1, h, Mat.Stone, y0);
    this.boxes[this.boxes.length - 1].hide = true;
  }
  /** Wall along x (constant z) from x0 to x1. */
  wallX(z: number, x0: number, x1: number, h = 6, t = 1): void {
    this.block((x0 + x1) / 2, z, Math.abs(x1 - x0), t, h, Mat.Wall);
  }
  /** Wall along z (constant x) from z0 to z1. */
  wallZ(x: number, z0: number, z1: number, h = 6, t = 1): void {
    this.block(x, (z0 + z1) / 2, t, Math.abs(z1 - z0), h, Mat.Wall);
  }
  /** Ramp rising toward -z: from (zLow, yLow) to (zHigh, yHigh), width w, centred on x. */
  ramp(x: number, w: number, zLow: number, zHigh: number, rise: number, mat: Mat, t = 0.4): void {
    const run = Math.abs(zLow - zHigh);
    const ang = Math.atan2(rise, run);
    const len = Math.hypot(run, rise);
    const midZ = (zLow + zHigh) / 2, midY = rise / 2;
    // centre sits half a thickness below the top surface, along the slab's normal (0, cos, sin)
    this.box(x, midY - (t / 2) * Math.cos(ang), midZ - (t / 2) * Math.sin(ang), w, t, len, mat, true, ang);
  }
  /** Stairs rising toward -z, starting at zStart, n steps. */
  stairs(x: number, w: number, zStart: number, n: number, rise: number, depth: number, mat: Mat): void {
    for (let i = 1; i <= n; i++) {
      const top = rise * i;
      this.block(x, zStart - depth * (i - 0.5), w, depth, top, mat);
    }
  }
  /** Floor and 8 m outer walls; the practice range sits behind the divider at z = 48. */
  shell(northGate = 0): void {
    this.box(0, -0.5, 4, 82, 1, 154, Mat.Floor);           // z -73 .. 81
    if (northGate) { this.wallX(-72, -41, -northGate, 8); this.wallX(-72, northGate, 41, 8); this.hidden(-northGate, -72.25, northGate, -71.75, 8); }
    else this.wallX(-72, -41, 41, 8);
    this.wallX(80.5, -41, 41, 8);
    this.wallZ(-40.5, -72, 80.5, 8);
    this.wallZ(40.5, -72, 80.5, 8);
  }
  /** Attacker spawn / range divider (z = 48, door x -2..2) and the practice range behind it. */
  range(): void {
    this.wallX(48, -40, -2); this.wallX(48, 2, 40);
    // slope tests: 20, 40 (walkable) and 55 degrees (too steep)
    this.ramp(-34, 3, 72, 66, 6 * Math.tan(20 * Math.PI / 180), Mat.Trim);
    this.ramp(-29, 3, 72, 68, 4 * Math.tan(40 * Math.PI / 180), Mat.Trim);
    this.ramp(-24, 3, 72, 69, 3 * Math.tan(55 * Math.PI / 180), Mat.Trim);
    // step tests: 0.2 m and 0.3 m steps climb, 0.45 m single ledge blocks
    this.stairs(24, 3, 72, 6, 0.2, 0.7, Mat.Trim);
    this.stairs(29, 3, 72, 6, 0.3, 0.7, Mat.Trim);
    this.block(34, 70, 3, 4, 0.45, Mat.Trim);
    // a doorway and a low ceiling to test head clearance
    this.block(0, 56, 6, 0.6, 2.2, Mat.Wall, 2.0);          // lintel at 2.0 m
    this.block(-3.3, 56, 0.6, 0.6, 2.0, Mat.Wall);
    this.block(3.3, 56, 0.6, 0.6, 2.0, Mat.Wall);
    // firing line marker
    this.block(0, 52, 30, 0.3, 0.04, Mat.Range, 0);
  }
}

export const SHELL_ARENA = { x0: -41, x1: 41, z0: -72.5, z1: 81 };

/** The practice range's dummies (same range on every map). */
export const RANGE_DUMMIES: readonly DummyDef[] = [
  { x: -8, z: 62, strafeAmp: 0, strafeHz: 0 },
  { x: 0, z: 62, strafeAmp: 0, strafeHz: 0 },
  { x: 8, z: 62, strafeAmp: 0, strafeHz: 0 },
  { x: -10, z: 70, strafeAmp: 3, strafeHz: 0.35 },
  { x: 10, z: 70, strafeAmp: 3, strafeHz: 0.5 },
  { x: -6, z: 78, strafeAmp: 0, strafeHz: 0 },
  { x: 6, z: 78, strafeAmp: 4, strafeHz: 0.25 },
];
