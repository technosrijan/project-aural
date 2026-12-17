import { MAP, MAP_BOXES, Mat, type Box } from '../sim/map';
import { inRects } from '../sim/mapTypes';
import { buildDecor, insideArena, type Lamp } from './mapDecor';
import { bakeWorld, type BakedWorld, type BakeOptions } from './worldBake';

/** Everything the world mesh is built from. The bake worker calls the same code, so both sides agree vertex for vertex. */
export function worldBoxes(): { boxes: Box[]; lamps: Lamp[] } {
  const { decor, lamps } = buildDecor(MAP_BOXES);
  return { boxes: [...MAP_BOXES, ...decor], lamps };
}

export const uvMode = (m: number): 'world' | 'box' => (m === Mat.Cover ? 'box' : 'world');

export function bakeMap(opts: Partial<BakeOptions> = {}): BakedWorld {
  return bakeWorld(worldBoxes().boxes, uvMode, { inside: insideArena, hidden: (x, z) => inRects(MAP.closed, x, z), ...opts });
}
