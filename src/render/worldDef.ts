import { MAP, MAP_BOXES, Mat, type Box } from '../sim/map';
import { inRects } from '../sim/mapTypes';
import { buildDecor, insideArena, type Lamp } from './mapDecor';
import { coverBases, coverTone, isCase } from '../world/props';
import { wallLook } from './matLook';
import { bakeWorld, type BakedWorld, type BakeOptions } from './worldBake';

/** Everything the world mesh is built from. The bake worker calls the same code, so both sides agree vertex for vertex. */
/** cover walls keep to the paints that lie on plain plaster or concrete */
const plain = (): number[] => wallLook().layer.flatMap((l, i) => (l < 0 ? [i] : []));

export function worldBoxes(): { boxes: Box[]; lamps: Lamp[] } {
  const { decor, lamps } = buildDecor(MAP.look.backdrop);
  // most crates are drawn as modern cargo cases (the collision is the same box); collision-only
  // boxes (a dome's core, a bell) are dressed by the landmarks instead
  const paints = plain();
  const bases = coverBases(MAP_BOXES);
  const boxes = MAP_BOXES.filter((b) => !b.hide).map((b) => (isCase(b) ? { ...b, mat: Mat.Case } : bases.has(b) ? bases.get(b)! >= 0 ? { ...b, mat: bases.get(b)! as Mat } : { ...b, mat: Mat.Wall, tone: paints[coverTone(b) % paints.length] } : b));
  return { boxes: [...boxes, ...decor], lamps };
}

export const uvMode = (m: number): 'world' | 'box' => (m === Mat.Cover || m === Mat.Case ? 'box' : 'world');

/** tops of buildings taller than anyone can see over: the sun shadow pass draws both sides, so no light leaks */
const tallRoof = (b: Box): boolean => b.collide && b.mat === Mat.Wall && b.cy + b.sy / 2 >= 4.5;

export function bakeMap(opts: Partial<BakeOptions> = {}): BakedWorld {
  return bakeWorld(worldBoxes().boxes, uvMode, { inside: insideArena, hidden: (x, z) => inRects(MAP.closed, x, z), skipTop: tallRoof, sunDir: [...MAP.look.light.sunDir], ...opts });
}
