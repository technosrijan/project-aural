import { Mat, MapBuilder, RANGE_DUMMIES, SHELL_ARENA, type MapDef, type NavNodeDef } from '../mapTypes';

// Piazza: an original three-lane layout. Two straight lanes and a mid with a
// courtyard; A has a raised platform with stairs, B a platform with a ramp.

function build(): MapBuilder {
  const b = new MapBuilder();
  b.shell();
  // ---- lane dividers (x = -13 and x = +13) with connectors ----
  b.wallZ(-13, -30, -5);  b.wallZ(-13, -1, 30);          // A <-> mid connector at z -5..-1
  b.wallZ(13, -30, 5);    b.wallZ(13, 9, 30);            // B <-> mid connector at z 5..9

  // ---- site front line (z = -30) with three entrances ----
  b.wallX(-30, -40, -31); b.wallX(-30, -25, -13);        // A main: x -31..-25
  b.wallX(-30, -13, -3);  b.wallX(-30, 3, 13);           // mid door: x -3..3
  b.wallX(-30, 13, 24);   b.wallX(-30, 30, 40);          // B main: x 24..30

  // ---- walls between sites and the mid courtyard, with rotate doors near defender side ----
  b.wallZ(-13, -58, -50); b.wallZ(-13, -46, -30);
  b.wallZ(13, -58, -50);  b.wallZ(13, -46, -30);

  // ---- defender spawn line (z = -58) with three exits ----
  b.wallX(-58, -40, -30); b.wallX(-58, -20, -6);
  b.wallX(-58, 6, 20);    b.wallX(-58, 30, 40);
  b.block(0, -66, 10, 6, 0.06, Mat.Spawn);             // spawn pad (thin, walkable)

  // ---- attacker spawn pad ----
  b.block(0, 38, 10, 6, 0.06, Mat.Spawn);

  // ---- A lane cover ----
  b.block(-26, 10, 2, 2, 1.2, Mat.Cover);
  b.block(-20, -12, 2, 2, 2.2, Mat.Cover);
  b.block(-34, -20, 3, 2, 2.2, Mat.Cover);

  // ---- mid cover ----
  b.block(0, 0, 3, 3, 2.2, Mat.Cover);
  b.block(-6, 15, 2, 2, 1.2, Mat.Cover);
  b.block(6, -15, 2, 2, 1.2, Mat.Cover);
  b.block(-7, -40, 2, 4, 2.2, Mat.Cover);              // courtyard pillar
  b.block(7, -48, 2, 2, 1.2, Mat.Cover);

  // ---- B lane cover ----
  b.block(26, 12, 2, 4, 2.2, Mat.Cover);
  b.block(20, -10, 2, 2, 1.2, Mat.Cover);
  b.block(34, -22, 2, 2, 1.2, Mat.Cover);

  // ---- A site: default box, side crate, raised platform against the west wall with stairs ----
  b.block(-26, -42, 4, 4, 2.2, Mat.SiteA);
  b.block(-20, -50, 2, 2, 1.2, Mat.Cover);
  b.block(-36.75, -50, 6.5, 8, 3, Mat.SiteA);          // platform top y = 3, x -40..-33.5, z -54..-46
  b.stairs(-37, 3, -40, 10, 0.3, 0.6, Mat.Trim);       // 0.3 m steps climbing north into the platform

  // ---- B site: default box, crate, raised platform with a gentle ramp ----
  b.block(34, -40, 3, 3, 2.2, Mat.SiteB);
  b.block(20, -36, 2, 2, 1.2, Mat.Cover);
  b.block(26, -52, 8, 6, 2, Mat.SiteB);                // top y = 2, z -55..-49
  b.ramp(26, 4, -41, -49, 2, Mat.Trim);                // 14 degrees

  b.range();
  return b;
}

// Bot navigation: points in open floor joined by edges a capsule can walk in a straight line.
const NODES: readonly NavNodeDef[] = [
  { name: 'DS', x: 0, z: -65 },
  { name: 'DSW', x: -25, z: -64 },
  { name: 'DSE', x: 24, z: -64 },
  { name: 'ABACK', x: -25, z: -52 },
  { name: 'ADEEP', x: -16, z: -52, watch: [-28, -30], post: true },
  { name: 'APLAT', x: -37, z: -50, watch: [-28, -30], post: true },
  { name: 'ASTAIRS', x: -37, z: -37 },
  { name: 'ABOXE', x: -22.5, z: -41, watch: [-28, -30], post: true },
  { name: 'AMAIN', x: -28, z: -33 },
  { name: 'AROT', x: -16, z: -48 },
  { name: 'CROTA', x: -10, z: -48 },
  { name: 'CPILLAR', x: -10, z: -37, watch: [0, -30], post: true },
  { name: 'CBACK', x: 3, z: -53, watch: [0, -30], post: true },
  { name: 'CDOOR', x: 0, z: -34 },
  { name: 'CROTB', x: 10, z: -48 },
  { name: 'CBR', x: 10, z: -53 },
  { name: 'BROT', x: 16, z: -48 },
  { name: 'BBACK', x: 21.5, z: -56.5 },
  { name: 'BPLAT', x: 26, z: -52, watch: [27, -30], post: true },
  { name: 'BRAMP', x: 26, z: -39 },
  { name: 'BBOX', x: 31, z: -43.5, watch: [27, -30], post: true },
  { name: 'BCRATE', x: 21.5, z: -40.5, watch: [27, -30], post: true },
  { name: 'BMAIN', x: 27, z: -33 },
  { name: 'MDOOR', x: 0, z: -26 },
  { name: 'MR1', x: 8, z: -20 },
  { name: 'ML1', x: -7, z: -12 },
  { name: 'MBOXN', x: 0, z: -5 },
  { name: 'MW', x: -9, z: -3 },
  { name: 'ME', x: 9, z: 7 },
  { name: 'MS1', x: -9, z: 19 },
  { name: 'MS2', x: 0, z: 27 },
  { name: 'LA0', x: -28, z: -26 },
  { name: 'LA1', x: -30, z: -15 },
  { name: 'LA2', x: -22, z: -16 },
  { name: 'LACON', x: -17, z: -3 },
  { name: 'LA3', x: -27, z: -2 },
  { name: 'LA4', x: -30, z: 13 },
  { name: 'LA5', x: -28, z: 26 },
  { name: 'LB0', x: 27, z: -26 },
  { name: 'LB1', x: 36, z: -17 },
  { name: 'LB2', x: 23, z: -12 },
  { name: 'LBCON', x: 17, z: 7 },
  { name: 'LB3', x: 27, z: 0 },
  { name: 'LB4', x: 24, z: 8 },
  { name: 'LB5', x: 22, z: 22 },
  { name: 'S0', x: 0, z: 38 },
  { name: 'SW', x: -26, z: 36 },
  { name: 'SE', x: 26, z: 36 },
];

const EDGES: readonly [string, string][] = [
  ['DS', 'DSW'], ['DS', 'DSE'], ['DS', 'CBACK'], ['DSW', 'ABACK'], ['DSE', 'BBACK'],
  ['ABACK', 'ADEEP'], ['ABACK', 'ASTAIRS'], ['ASTAIRS', 'APLAT'], ['ASTAIRS', 'AMAIN'], ['AMAIN', 'ABOXE'],
  ['AMAIN', 'LA0'], ['ABOXE', 'ADEEP'], ['ADEEP', 'AROT'], ['ABOXE', 'AROT'], ['AROT', 'CROTA'],
  ['CROTA', 'CPILLAR'], ['CROTA', 'CBACK'], ['CPILLAR', 'CDOOR'], ['CBACK', 'CDOOR'], ['CBACK', 'CBR'],
  ['CBR', 'CROTB'], ['CROTB', 'CDOOR'], ['CROTB', 'BROT'], ['CDOOR', 'MDOOR'],
  ['BROT', 'BCRATE'], ['BROT', 'BBACK'], ['BRAMP', 'BPLAT'], ['BRAMP', 'BMAIN'], ['BRAMP', 'BBOX'],
  ['BBOX', 'BMAIN'], ['BCRATE', 'BMAIN'], ['BCRATE', 'BRAMP'], ['BMAIN', 'LB0'],
  ['MDOOR', 'MR1'], ['MDOOR', 'ML1'], ['MR1', 'ME'], ['ML1', 'MW'], ['ML1', 'MBOXN'], ['MBOXN', 'ME'],
  ['MW', 'MS1'], ['ME', 'MS2'], ['MS1', 'MS2'], ['MS2', 'S0'], ['MW', 'LACON'], ['ME', 'LBCON'],
  ['LACON', 'LA3'], ['LA0', 'LA1'], ['LA0', 'LA2'], ['LA1', 'LA3'], ['LA2', 'LA3'], ['LA3', 'LA4'],
  ['LA4', 'LA5'], ['LA5', 'SW'], ['LB0', 'LB1'], ['LB0', 'LB2'], ['LB1', 'LB3'], ['LB2', 'LB3'],
  ['LB2', 'LBCON'], ['LB3', 'LB4'], ['LBCON', 'LB4'], ['LB4', 'LB5'], ['LB5', 'SE'],
  ['S0', 'SW'], ['S0', 'SE'],
];

const BENCH: readonly number[] = [
  0, 38,  4, 10,  4, -10,  0, -25,  0, -40,  0, -52,  0, -62,  -25, -62,  -25, -56,
  -32, -45,  -28, -32,  -28, -25,  -28, 0,  -28, 25,  0, 38,
];

export const PIAZZA: MapDef = {
  id: 'piazza',
  name: 'Piazza',
  boxes: build().boxes,
  closed: [],
  arena: SHELL_ARENA,
  attackerSpawn: { x: 0, y: 0.1, z: 40, yaw: 0 },
  defenderSpawn: { x0: -8, dx: 4, z: -66 },
  spawnRoom: { x0: -13.5, x1: 13.5, z0: 31.5, z1: 47.2 },
  dummies: RANGE_DUMMIES,
  benchRoute: BENCH,
  navNodes: NODES,
  navEdges: EDGES,
  pushTargets: ['LA5', 'MS2', 'LB5', 'LA3', 'LB3', 'S0'],
  look: {
    attackZ: 30.5, defendZ: -58, aX: -13, bX: 13,
    walls: { attack: [0.70, 0.78, 0.90], defend: [0.95, 0.82, 0.55], a: [0.93, 0.66, 0.52], b: [0.62, 0.80, 0.74], mid: [0.95, 0.89, 0.78] },
    accents: { attack: [0.95, 0.74, 0.25], defend: [0.30, 0.56, 0.36], a: [0.16, 0.55, 0.56], b: [0.80, 0.33, 0.22], mid: [0.25, 0.46, 0.72] },
    siteA: 0xb2d8cf, siteB: 0xf1bea6,
    siteRectA: [-39.5, -57.5, -13.5, -30.5], siteRectB: [13.5, -57.5, 39.5, -30.5],
    cobbleA: [0.80, 0.90, 0.86], cobbleB: [0.98, 0.86, 0.78], borderA: [0.10, 0.48, 0.45], borderB: [0.80, 0.30, 0.16],
    deck: [-39.5, 31.5, 39.5, 47.5],
    floorTint: 0xe2d2b4,
    skyline: [[0.95, 0.86, 0.70], [0.92, 0.70, 0.56], [0.70, 0.83, 0.80]],
  },
};
