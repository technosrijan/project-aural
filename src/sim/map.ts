// Grey-box map: an original three-lane layout built from boxes.
// Units are metres. +x is east, -z is north. Floor top is y = 0.
// Attackers spawn south (z ~ +38), defenders north (z ~ -64).
// Two bomb-site areas (west "A", east "B") sit north of the lanes.
// A practice range with target dummies sits behind attacker spawn (z > 48).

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
}

export interface Box {
  cx: number; cy: number; cz: number;
  sx: number; sy: number; sz: number;
  /** rotation about the x axis in radians (used for ramps) */
  rx: number;
  mat: Mat;
  collide: boolean;
}

const boxes: Box[] = [];
function box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, mat: Mat, collide = true, rx = 0) {
  boxes.push({ cx, cy, cz, sx, sy, sz, rx, mat, collide });
}
/** Axis-aligned box given by its bottom (y0) and height. */
function block(cx: number, cz: number, sx: number, sz: number, h: number, mat: Mat, y0 = 0) {
  box(cx, y0 + h / 2, cz, sx, h, sz, mat);
}
/** Wall along x (constant z) from x0 to x1. */
function wallX(z: number, x0: number, x1: number, h = 6, t = 1) {
  block((x0 + x1) / 2, z, Math.abs(x1 - x0), t, h, Mat.Wall);
}
/** Wall along z (constant x) from z0 to z1. */
function wallZ(x: number, z0: number, z1: number, h = 6, t = 1) {
  block(x, (z0 + z1) / 2, t, Math.abs(z1 - z0), h, Mat.Wall);
}
/** Ramp rising toward -z: from (zLow, yLow) to (zHigh, yHigh), width w, centred on x. */
function ramp(x: number, w: number, zLow: number, zHigh: number, rise: number, mat: Mat, t = 0.4) {
  const run = Math.abs(zLow - zHigh);
  const ang = Math.atan2(rise, run);
  const len = Math.hypot(run, rise);
  const midZ = (zLow + zHigh) / 2, midY = rise / 2;
  // centre sits half a thickness below the top surface, along the slab's normal (0, cos, sin)
  box(x, midY - (t / 2) * Math.cos(ang), midZ - (t / 2) * Math.sin(ang), w, t, len, mat, true, ang);
}
/** Stairs rising toward -z, starting at zStart, n steps. */
function stairs(x: number, w: number, zStart: number, n: number, rise: number, depth: number, mat: Mat) {
  for (let i = 1; i <= n; i++) {
    const top = rise * i;
    block(x, zStart - depth * (i - 0.5), w, depth, top, mat);
  }
}

// ---- floor and outer shell ----
box(0, -0.5, 4, 82, 1, 154, Mat.Floor);           // z -73 .. 81
wallX(-72, -41, 41, 8);
wallX(80.5, -41, 41, 8);
wallZ(-40.5, -72, 80.5, 8);
wallZ(40.5, -72, 80.5, 8);

// ---- lane dividers (x = -13 and x = +13) with connectors ----
wallZ(-13, -30, -5);  wallZ(-13, -1, 30);          // A <-> mid connector at z -5..-1
wallZ(13, -30, 5);    wallZ(13, 9, 30);            // B <-> mid connector at z 5..9

// ---- site front line (z = -30) with three entrances ----
wallX(-30, -40, -31); wallX(-30, -25, -13);        // A main: x -31..-25
wallX(-30, -13, -3);  wallX(-30, 3, 13);           // mid door: x -3..3
wallX(-30, 13, 24);   wallX(-30, 30, 40);          // B main: x 24..30

// ---- walls between sites and the mid courtyard, with rotate doors near defender side ----
wallZ(-13, -58, -50); wallZ(-13, -46, -30);
wallZ(13, -58, -50);  wallZ(13, -46, -30);

// ---- defender spawn line (z = -58) with three exits ----
wallX(-58, -40, -30); wallX(-58, -20, -6);
wallX(-58, 6, 20);    wallX(-58, 30, 40);
block(0, -66, 10, 6, 0.06, Mat.Spawn);             // spawn pad (thin, walkable)

// ---- attacker spawn / range divider (z = 48), door x -2..2 ----
wallX(48, -40, -2); wallX(48, 2, 40);
block(0, 38, 10, 6, 0.06, Mat.Spawn);

// ---- A lane cover ----
block(-26, 10, 2, 2, 1.2, Mat.Cover);
block(-20, -12, 2, 2, 2.2, Mat.Cover);
block(-34, -20, 3, 2, 2.2, Mat.Cover);

// ---- mid cover ----
block(0, 0, 3, 3, 2.2, Mat.Cover);
block(-6, 15, 2, 2, 1.2, Mat.Cover);
block(6, -15, 2, 2, 1.2, Mat.Cover);
block(-7, -40, 2, 4, 2.2, Mat.Cover);              // courtyard pillar
block(7, -48, 2, 2, 1.2, Mat.Cover);

// ---- B lane cover ----
block(26, 12, 2, 4, 2.2, Mat.Cover);
block(20, -10, 2, 2, 1.2, Mat.Cover);
block(34, -22, 2, 2, 1.2, Mat.Cover);

// ---- A site: default box, side crate, raised platform against the west wall with stairs ----
block(-26, -42, 4, 4, 2.2, Mat.SiteA);
block(-20, -50, 2, 2, 1.2, Mat.Cover);
block(-36.75, -50, 6.5, 8, 3, Mat.SiteA);          // platform top y = 3, x -40..-33.5, z -54..-46
stairs(-37, 3, -40, 10, 0.3, 0.6, Mat.Trim);       // 0.3 m steps climbing north into the platform

// ---- B site: default box, crate, raised platform with a gentle ramp ----
block(34, -40, 3, 3, 2.2, Mat.SiteB);
block(20, -36, 2, 2, 1.2, Mat.Cover);
block(26, -52, 8, 6, 2, Mat.SiteB);                // top y = 2, z -55..-49
ramp(26, 4, -41, -49, 2, Mat.Trim);                // 14 degrees

// ---- practice range (z 48..80) ----
// slope tests: 20, 40 (walkable) and 55 degrees (too steep)
ramp(-34, 3, 72, 66, 6 * Math.tan(20 * Math.PI / 180), Mat.Trim);
ramp(-29, 3, 72, 68, 4 * Math.tan(40 * Math.PI / 180), Mat.Trim);
ramp(-24, 3, 72, 69, 3 * Math.tan(55 * Math.PI / 180), Mat.Trim);
// step tests: 0.2 m and 0.3 m steps climb, 0.45 m single ledge blocks
stairs(24, 3, 72, 6, 0.2, 0.7, Mat.Trim);
stairs(29, 3, 72, 6, 0.3, 0.7, Mat.Trim);
block(34, 70, 3, 4, 0.45, Mat.Trim);
// a doorway and a low ceiling to test head clearance
block(0, 56, 6, 0.6, 2.2, Mat.Wall, 2.0);          // lintel at 2.0 m
block(-3.3, 56, 0.6, 0.6, 2.0, Mat.Wall);
block(3.3, 56, 0.6, 0.6, 2.0, Mat.Wall);
// firing line marker
block(0, 52, 30, 0.3, 0.04, Mat.Range, 0);

export const MAP_BOXES: readonly Box[] = boxes;

export const ATTACKER_SPAWN = { x: 0, y: 0.1, z: 40, yaw: 0 };

/** Target dummies in the practice range; some strafe. (Bots hold the map itself.) */
export interface DummyDef { x: number; z: number; strafeAmp: number; strafeHz: number; }
export const DUMMIES: readonly DummyDef[] = [
  // range, near / mid / far rows
  { x: -8, z: 62, strafeAmp: 0, strafeHz: 0 },
  { x: 0, z: 62, strafeAmp: 0, strafeHz: 0 },
  { x: 8, z: 62, strafeAmp: 0, strafeHz: 0 },
  { x: -10, z: 70, strafeAmp: 3, strafeHz: 0.35 },
  { x: 10, z: 70, strafeAmp: 3, strafeHz: 0.5 },
  { x: -6, z: 78, strafeAmp: 0, strafeHz: 0 },
  { x: 6, z: 78, strafeAmp: 4, strafeHz: 0.25 },
];

/** Route for the scripted benchmark run (x, z pairs). */
export const BENCH_ROUTE: readonly number[] = [
  0, 38,  4, 10,  4, -10,  0, -25,  0, -40,  0, -52,  0, -62,  -25, -62,  -25, -56,
  -32, -45,  -28, -32,  -28, -25,  -28, 0,  -28, 25,  0, 38,
];
