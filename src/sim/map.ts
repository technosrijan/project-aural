// The maps, and which one this page plays. A map is picked before the page
// loads (start screen, saved in localStorage) so everything is built once.
import { PIAZZA } from './maps/piazza';
import { BAZAAR } from './maps/bazaar';
import type { MapDef } from './mapTypes';

export { Mat, type Box, type MapDef, type DummyDef, type NavNodeDef } from './mapTypes';

export const MAPS: readonly MapDef[] = [PIAZZA, BAZAAR];
export const MAP_KEY = 'aural.map';

export function mapById(id: string | null | undefined): MapDef {
  return MAPS.find((m) => m.id === id) ?? PIAZZA;
}

/** ?map= in the address wins, then the saved pick; a worker is told by its name. */
export function selectedMapId(): string {
  const g = globalThis as { location?: Location; localStorage?: Storage; name?: string };
  try {
    const q = g.location ? new URLSearchParams(g.location.search).get('map') : null;
    if (q) return q;
    const s = g.localStorage?.getItem(MAP_KEY);
    if (s) return s;
  } catch { /* storage blocked */ }
  return typeof g.name === 'string' && g.name ? g.name : PIAZZA.id;
}

/** The map this page plays. */
export const MAP: MapDef = mapById(selectedMapId());
export const MAP_BOXES = MAP.boxes;
export const ATTACKER_SPAWN = MAP.attackerSpawn;
export const DUMMIES = MAP.dummies;
export const BENCH_ROUTE = MAP.benchRoute;
