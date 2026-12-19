// The map this page plays. A map is picked before the page loads (main menu, saved in
// localStorage), so it is fetched and built once, here, before anything else runs.
import { loadMap, selectedMapId } from './mapList';
import type { MapDef } from './mapTypes';

export { Mat, type Box, type MapDef, type DummyDef, type NavNodeDef } from './mapTypes';
export { MAP_KEY, MAP_LIST } from './mapList';

/** The map this page plays. */
export const MAP: MapDef = await loadMap(selectedMapId());
export const MAP_BOXES = MAP.boxes;
export const ATTACKER_SPAWN = MAP.attackerSpawn;
export const DUMMIES = MAP.dummies;
export const BENCH_ROUTE = MAP.benchRoute;
