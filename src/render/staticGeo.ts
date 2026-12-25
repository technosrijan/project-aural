import { MAP, MAP_BOXES } from '../sim/map';
import { addTrunks, buildProps } from '../world/props';
import { buildTownKit } from '../world/townKit';
import { buildLandmarks } from '../world/landmarks';
import { placeCallouts, signBoxes, signBrackets } from '../world/signs';
import { Geo, smoothFaces } from '../world/geo';
import { buildFoliage, fillPlanters, greatCherry, rng } from '../world/foliage';
import { townOf } from '../world/fronts';
import { spreadPosters } from '../world/names';
import { bakeMap } from './worldDef';

/**
 * Every triangle of the still world, before any light: the map's boxes, and everything hung on them.
 * The game and the light bake (scripts/bakeLight.ts) build it with this same code, so the baked
 * light lines up vertex for vertex.
 */
export function staticGeo() {
  const K = MAP.look;
  const callouts = MAP.geom ? placeCallouts(MAP.geom) : [];
  const props = new Geo(), town = { roofs: K.roofs, modern: K.modern, monastery: K.monastery, festival: K.festival, harbour: K.backdrop === 'sea', pink: K.pink, agra: K.agra };
  const kit = MAP.geom ? buildTownKit(MAP_BOXES, MAP.geom, town, signBoxes(callouts), props) : null;
  // curved things (columns, trunks, landmarks) are joined up below; the houses' own pieces are all flat
  const flat = props.quads.length, cover = buildProps(MAP_BOXES, props);
  // the walls, with the holes for doors and windows cut out and each house in its own paint
  const world = bakeMap({ skipLight: true, holes: kit?.openings, parts: kit?.parts });
  const plates = [...callouts, ...(kit?.plates ?? [])];
  const foliage = buildFoliage(K.foliage ?? (K.roofs === 'flat' && !K.monastery ? 'palm' : 'olive'), kit?.foliage, K.backdrop === 'garden');
  fillPlanters(foliage.geo, cover.planters, rng(515));
  addTrunks(props, foliage.trunks);
  for (const m of MAP.geom?.layout.landmarks ?? []) if (m.kind === 'sakura') greatCherry(foliage.geo, (m.r[0] + m.r[2]) / 2, (m.r[1] + m.r[3]) / 2, m.h);
  if (MAP.geom) { buildLandmarks(MAP.geom.layout, { roofs: K.roofs, backdrop: K.backdrop, pink: K.pink, agra: K.agra }, props, plates); signBrackets(callouts, props); }
  smoothFaces(props, flat);
  spreadPosters(plates, townOf(town));
  return { world, props, foliage, plates, openings: kit?.openings ?? [], parts: kit?.parts };
}
