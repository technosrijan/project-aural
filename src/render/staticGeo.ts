import { MAP, MAP_BOXES } from '../sim/map';
import { addTrunks, buildProps } from '../world/props';
import { buildTownKit } from '../world/townKit';
import { buildLandmarks } from '../world/landmarks';
import { placeCallouts, signBoxes, signBrackets } from '../world/signs';
import { appendGeo, smoothFaces } from '../world/geo';
import { buildFoliage, greatCherry } from '../world/foliage';
import { bakeMap } from './worldDef';

/**
 * Every triangle of the still world, before any light: the map's boxes, and everything hung on them.
 * The game and the light bake (scripts/bakeLight.ts) build it with this same code, so the baked
 * light lines up vertex for vertex.
 */
export function staticGeo() {
  const K = MAP.look;
  const world = bakeMap({ skipLight: true });
  const props = buildProps(MAP_BOXES).geo;
  const plates = MAP.geom ? placeCallouts(MAP.geom) : [];
  const kit = MAP.geom ? buildTownKit(MAP_BOXES, MAP.geom, { roofs: K.roofs, modern: K.modern, monastery: K.monastery, festival: K.festival }, signBoxes(plates)) : null;
  const foliage = buildFoliage(K.foliage ?? (K.roofs === 'flat' && !K.monastery ? 'palm' : 'olive'), kit?.foliage);
  addTrunks(props, foliage.trunks);
  for (const m of MAP.geom?.layout.landmarks ?? []) if (m.kind === 'sakura') greatCherry(foliage.geo, (m.r[0] + m.r[2]) / 2, (m.r[1] + m.r[3]) / 2, m.h);
  if (kit) appendGeo(props, kit.geo);
  if (MAP.geom) { buildLandmarks(MAP.geom.layout, { roofs: K.roofs, backdrop: K.backdrop }, props); signBrackets(plates, props); }
  smoothFaces(props);
  return { world, props, foliage, plates };
}
