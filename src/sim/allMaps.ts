// Every map, built: for tests and tools (the game itself only builds the one it plays).
import { MAP_LIST, loadMap } from './mapList';
import type { MapDef } from './mapTypes';

export const MAPS: readonly MapDef[] = await Promise.all(MAP_LIST.map((m) => loadMap(m.id)));
export const mapById = (id: string): MapDef => MAPS.find((m) => m.id === id) ?? MAPS[0];
