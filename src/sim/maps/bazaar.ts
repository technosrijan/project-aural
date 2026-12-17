import { Mat, MapBuilder, RANGE_DUMMIES, SHELL_ARENA, type MapDef, type NavNodeDef } from '../mapTypes';

// Bazaar: an original market-town layout, built to play differently from Piazza.
// - A Long: a 60 m straight lane on the west with a raised walkway along it.
// - Mid: a covered market hall with stalls and pillars, streets either side.
// - B: a winding alley of short corners, and a window from mid that looks into it.
// - A site: a fountain and a terrace up a flight of stairs. B site: a loading dock with a ramp.

/** A closed building: four walls round the rectangle, nobody gets inside. */
function building(b: MapBuilder, x0: number, z0: number, x1: number, z1: number, h = 6): void {
  b.closed.push([x0, z0, x1, z1]);
  b.wallX(z0 + 0.5, x0, x1, h); b.wallX(z1 - 0.5, x0, x1, h);
  b.wallZ(x0 + 0.5, z0 + 1, z1 - 1, h); b.wallZ(x1 - 0.5, z0 + 1, z1 - 1, h);
}

function build(): MapBuilder {
  const b = new MapBuilder();
  b.shell();

  // ---- attacker side: spawn front at z = 30 ----
  b.block(0, 38, 10, 6, 0.06, Mat.Spawn);
  b.wallX(30, -29, -14); b.wallX(30, 4, 13);          // mid entry x -14..4

  // ---- A Long (x -40..-30) and its inner wall, with a door into mid at z 4..8 ----
  b.wallZ(-29.5, -30, 4); b.wallZ(-29.5, 8, 30);
  b.stairs(-31.5, 3, -3.2, 8, 0.3, 0.6, Mat.Trim);     // up to the walkway, climbing north
  b.rect(-33, -24, -30, -8, 2.4, Mat.Trim);            // walkway, top y = 2.4
  b.rect(-33.2, -24, -32.9, -8, 0.9, Mat.Trim, 2.4);   // its parapet
  b.block(-38.5, -2, 2, 3, 1.2, Mat.Cover);
  b.block(-38, -22, 2, 2, 2.2, Mat.Cover);
  b.block(-37, 16, 2, 2, 1.2, Mat.Cover);

  // ---- mid: the covered market hall (x -20..4, z -16..4), roof at 4 m ----
  b.rect(-20, -16, 4, 4, 0.5, Mat.Plank, 4);
  for (const x of [-19.6, -8, 3.6]) {
    for (const z of [-15.6, -6, 3.6]) if (x !== -8 || z !== -6) b.block(x, z, 0.8, 0.8, 4, Mat.Trim);
  }
  b.block(-14, -10, 3, 1.2, 1.1, Mat.Cover);           // stalls
  b.block(-2, -2, 3, 1.2, 1.1, Mat.Cover);
  b.block(-12, 0, 1.2, 3, 1.1, Mat.Cover);
  b.block(-3, -12, 1.2, 3, 1.1, Mat.Cover);
  b.block(-10, 16, 2, 2, 1.2, Mat.Cover);
  b.block(10.5, 24, 2, 2, 2.2, Mat.Cover);
  b.block(-6, -25, 2, 2, 1.2, Mat.Cover);

  // ---- the mid / B wall (x = 13): a window at z -12..-8 and a door at z -2..2 ----
  b.wallZ(13, -30, -12);
  b.block(13, -10, 1, 4, 1.1, Mat.Wall);
  b.block(13, -10, 1, 4, 3.7, Mat.Wall, 2.3);
  b.wallZ(13, -8, -2); b.wallZ(13, 2, 30);

  // ---- B alley: buildings leave a 6 m lane that turns four times ----
  building(b, 13.5, 14, 30, 30);
  building(b, 36, 8, 40.5, 30);
  building(b, 24, -14, 40.5, 8);
  building(b, 13.5, -30, 30, -20);
  building(b, 36, -30, 40.5, -14);
  b.block(35, 19, 2, 2, 1.2, Mat.Cover);
  b.block(22.5, -6, 2, 2, 2.2, Mat.Cover);

  // ---- site front (z = -30): A main from A Long, A link door x -22..-18, mid door x -3..3 ----
  b.wallX(-30, -30, -22); b.wallX(-30, -18, -3); b.wallX(-30, 3, 13);

  // ---- walls between the sites and the defender courtyard, with rotate doors ----
  b.wallZ(-13.5, -58, -48); b.wallZ(-13.5, -44, -30);
  b.wallZ(13.5, -58, -48);  b.wallZ(13.5, -44, -30);

  // ---- defender spawn line (z = -58) with three exits ----
  b.wallX(-58, -40, -30); b.wallX(-58, -20, -6);
  b.wallX(-58, 6, 20);    b.wallX(-58, 30, 40);
  b.block(0, -66, 10, 6, 0.06, Mat.Spawn);

  // ---- A site: fountain, cover, a terrace (top 1.5) up stairs from A Long ----
  b.block(-26, -44, 5, 5, 0.9, Mat.SiteA);
  b.block(-26, -44, 1.2, 1.2, 2.8, Mat.Trim);
  b.rect(-40, -52, -33, -34, 1.5, Mat.SiteA);
  b.stairs(-36.5, 7, -31, 5, 0.3, 0.6, Mat.Trim);
  b.block(-38, -48, 2, 2, 1.2, Mat.Cover, 1.5);
  b.block(-18, -36, 2, 2, 2.2, Mat.Cover);

  // ---- defender courtyard: a well and two covers ----
  b.block(0, -44, 3, 3, 1.0, Mat.Trim);
  b.block(-7, -36, 2, 2, 2.2, Mat.Cover);
  b.block(8, -50, 2, 4, 2.2, Mat.Cover);

  // ---- B site: default box, a crate, the loading dock (top 1.2) with a ramp and a hut ----
  b.block(22, -38, 3, 3, 2.2, Mat.SiteB);
  b.block(27, -48, 2, 2, 1.2, Mat.Cover);
  b.rect(30, -56, 40.5, -44, 1.2, Mat.SiteB);
  b.ramp(35, 4, -38, -44, 1.2, Mat.Trim);
  b.rect(36, -56, 40.5, -51, 2.4, Mat.Wall, 1.2);

  b.range();
  return b;
}

const NODES: readonly NavNodeDef[] = [
  { name: 'DS', x: 0, z: -65 },
  { name: 'DSW', x: -25, z: -64 },
  { name: 'DSE', x: 25, z: -64 },
  // A site
  { name: 'ABACK', x: -25, z: -54 },
  { name: 'ADEEP', x: -17, z: -53, watch: [-35, -30], post: true },
  { name: 'ATERR', x: -36.5, z: -44, watch: [-35, -28], post: true },
  { name: 'ASTAIRS', x: -36.5, z: -29.5 },
  { name: 'AFOUNTE', x: -20.5, z: -42, watch: [-20, -30], post: true },
  { name: 'AFOUNTS', x: -26, z: -37 },
  { name: 'AROT', x: -17, z: -46 },
  // defender courtyard
  { name: 'CROTA', x: -10, z: -46 },
  { name: 'CPOST', x: -8, z: -40, watch: [0, -30], post: true },
  { name: 'CBACK', x: 5, z: -53, watch: [0, -30], post: true },
  { name: 'CDOOR', x: 0, z: -34 },
  { name: 'CROTB', x: 10, z: -46 },
  // B site
  { name: 'BROT', x: 17, z: -46 },
  { name: 'BBOX', x: 25, z: -43, watch: [33, -30], post: true },
  { name: 'BDOCK', x: 35, z: -50, watch: [33, -30], post: true },
  { name: 'BRAMP', x: 35, z: -36 },
  { name: 'BBACK', x: 25, z: -55 },
  { name: 'BMAIN', x: 33, z: -27 },
  // mid
  { name: 'MDOOR', x: 0, z: -26 },
  { name: 'MN', x: -10, z: -21 },
  { name: 'ALINK', x: -20, z: -27 },
  { name: 'MW1', x: -24.5, z: -20 },
  { name: 'MW2', x: -24.5, z: 0 },
  { name: 'MW3', x: -24.5, z: 20 },
  { name: 'ALINKD', x: -26, z: 6 },
  { name: 'MH1', x: -10, z: -11 },
  { name: 'MH2', x: -6, z: 0, watch: [-6, -20] },
  { name: 'MHS', x: -6, z: 10 },
  { name: 'ME1', x: 8.5, z: -20 },
  { name: 'ME2', x: 8.5, z: 0 },
  { name: 'ME3', x: 8.5, z: 20 },
  { name: 'MS', x: -4, z: 26 },
  // A Long
  { name: 'LA1', x: -35.5, z: -12 },
  { name: 'LA2', x: -35, z: 6 },
  { name: 'LA3', x: -35, z: 24 },
  { name: 'ABALS', x: -31.5, z: -1.5 },
  { name: 'ABAL', x: -31.5, z: -18, watch: [-35, -34] },
  // B alley
  { name: 'LB1', x: 33, z: 24 },
  { name: 'LB2', x: 33, z: 11 },
  { name: 'LB3', x: 20, z: 11 },
  { name: 'LB4', x: 19, z: 0 },
  { name: 'LB5', x: 19, z: -17 },
  { name: 'LB6', x: 33, z: -17 },
  // attacker spawn
  { name: 'S0', x: 0, z: 38 },
  { name: 'SW', x: -35, z: 36 },
  { name: 'SE', x: 33, z: 36 },
];

const EDGES: readonly [string, string][] = [
  ['DS', 'DSW'], ['DS', 'DSE'], ['DS', 'CBACK'], ['DSW', 'ABACK'], ['DSE', 'BBACK'],
  ['ABACK', 'ADEEP'], ['ADEEP', 'AROT'], ['ADEEP', 'AFOUNTE'], ['AFOUNTE', 'AFOUNTS'], ['AFOUNTE', 'ALINK'],
  ['AFOUNTS', 'ASTAIRS'], ['ASTAIRS', 'ATERR'], ['ASTAIRS', 'LA1'],
  ['AROT', 'CROTA'], ['CROTA', 'CPOST'], ['CROTA', 'CDOOR'], ['CPOST', 'CDOOR'], ['CDOOR', 'MDOOR'],
  ['CBACK', 'CDOOR'], ['CROTB', 'CDOOR'], ['CROTB', 'BROT'],
  ['BROT', 'BBOX'], ['BROT', 'BBACK'], ['BBACK', 'BBOX'], ['BBOX', 'BMAIN'], ['BBOX', 'BRAMP'],
  ['BRAMP', 'BDOCK'], ['BRAMP', 'BMAIN'],
  ['BMAIN', 'LB6'], ['LB6', 'LB5'], ['LB5', 'LB4'], ['LB4', 'LB3'], ['LB3', 'LB2'], ['LB2', 'LB1'], ['LB1', 'SE'],
  ['LB4', 'ME2'],
  ['MDOOR', 'MN'], ['MDOOR', 'ME1'], ['MN', 'MW1'], ['MN', 'MH1'], ['MW1', 'ALINK'],
  ['MW1', 'MW2'], ['MW2', 'MW3'], ['MW2', 'ALINKD'], ['MW3', 'MS'],
  ['MH1', 'MH2'], ['MH2', 'MHS'], ['MHS', 'MS'], ['MS', 'S0'],
  ['ME1', 'ME2'], ['ME2', 'ME3'], ['ME3', 'MS'],
  ['LA1', 'LA2'], ['LA2', 'ABALS'], ['ABALS', 'ABAL'], ['LA2', 'LA3'], ['LA3', 'SW'], ['LA2', 'ALINKD'],
  ['S0', 'SW'], ['S0', 'SE'],
];

const BENCH: readonly number[] = [
  0, 38,  -4, 26,  -6, 10,  -6, 0,  -10, -11,  -10, -21,  0, -26,  0, -34,  -10, -46,  -17, -46,
  -20.5, -42,  -20, -27,  -24.5, -20,  -24.5, 0,  -26, 6,  -35, 6,  -35, 24,  -35, 36,  0, 38,
];

const B = build();

export const BAZAAR: MapDef = {
  id: 'bazaar',
  name: 'Bazaar',
  boxes: B.boxes,
  closed: B.closed,
  arena: SHELL_ARENA,
  attackerSpawn: { x: 0, y: 0.1, z: 40, yaw: 0 },
  defenderSpawn: { x0: -8, dx: 4, z: -66 },
  spawnRoom: { x0: -13.5, x1: 13.5, z0: 31.5, z1: 47.2 },
  dummies: RANGE_DUMMIES,
  benchRoute: BENCH,
  navNodes: NODES,
  navEdges: EDGES,
  pushTargets: ['LA3', 'MS', 'LB1', 'LA2', 'ME3', 'S0'],
  look: {
    attackZ: 30.5, defendZ: -58, aX: -14, bX: 13,
    walls: { attack: [0.92, 0.82, 0.66], defend: [0.72, 0.74, 0.88], a: [0.97, 0.82, 0.52], b: [0.88, 0.60, 0.46], mid: [0.98, 0.95, 0.88] },
    accents: { attack: [0.78, 0.26, 0.20], defend: [0.92, 0.70, 0.22], a: [0.13, 0.42, 0.72], b: [0.10, 0.58, 0.58], mid: [0.16, 0.50, 0.66] },
    siteA: 0xf3d58c, siteB: 0x9fcfd0,
    siteRectA: [-39.5, -57.5, -14, -30.5], siteRectB: [14, -57.5, 39.5, -30.5],
    cobbleA: [0.98, 0.92, 0.78], cobbleB: [0.86, 0.93, 0.94], borderA: [0.85, 0.55, 0.12], borderB: [0.10, 0.45, 0.62],
    deck: [-39.5, 30.5, 39.5, 47.5],
    floorTint: 0xead8b4,
    skyline: [[0.97, 0.90, 0.76], [0.95, 0.76, 0.55], [0.82, 0.86, 0.92]],
  },
};
