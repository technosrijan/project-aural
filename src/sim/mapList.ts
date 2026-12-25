// The list of maps and how each one is fetched. Every map is its own small module,
// fetched only when it is picked (or ahead of time when the phone is idle), and
// built only on the page that plays it. Nothing here imports a map.
import type { MapDef } from './mapTypes';

export interface MapInfo { id: string; name: string; line: string }

export const MAP_LIST: readonly MapInfo[] = [
  { id: 'piazza', name: 'Piazza', line: 'Hill town · clock tower' },
  { id: 'bazaar', name: 'Bazaar', line: 'Port market · rooftops' },
  { id: 'relay', name: 'Relay', line: 'Rooftop station · dusk' },
  { id: 'kora', name: 'Kora', line: 'Cliff monastery · sunrise' },
  { id: 'cayo', name: 'Cayo', line: 'Island fort · noon' },
  { id: 'hanabi', name: 'Hanabi', line: 'Festival night · TDM' },
  { id: 'jantar', name: 'Jantar', line: 'Pink city, Jaipur · 9 am' },
  { id: 'taj', name: 'Taj', line: 'Great gate, Agra · first light' },
];

export const DEFAULT_MAP = 'piazza';
export const MAP_KEY = 'aural.map';

const fetched = new Set<string>();

type Loader = () => Promise<{ default: () => MapDef }>;
/** each import() here is its own chunk in the build (see vite.config.ts) */
const LOADERS: Record<string, Loader> = {
  piazza: () => import('./maps/piazza'),
  bazaar: () => import('./maps/bazaar'),
  relay: () => import('./maps/relay'),
  kora: () => import('./maps/kora'),
  cayo: () => import('./maps/cayo'),
  hanabi: () => import('./maps/hanabi'),
  jantar: () => import('./maps/jantar'),
  taj: () => import('./maps/taj'),
};

export const knownMap = (id: string | null | undefined): string => (id && LOADERS[id] ? id : DEFAULT_MAP);

/** ?map= in the address wins, then the saved pick; a worker is told by its name. */
export function selectedMapId(): string {
  const g = globalThis as { location?: Location; localStorage?: Storage; name?: string };
  try {
    const q = g.location ? new URLSearchParams(g.location.search).get('map') : null;
    if (q) return knownMap(q);
    const s = g.localStorage?.getItem(MAP_KEY);
    if (s) return knownMap(s);
  } catch { /* storage blocked */ }
  return knownMap(typeof g.name === 'string' ? g.name : null);
}

/** Fetches a map's module (cheap: it only holds data). */
export async function fetchMap(id: string): Promise<void> {
  await LOADERS[knownMap(id)]();
  fetched.add(knownMap(id));
}

/** Fetches and builds a map. */
export async function loadMap(id: string): Promise<MapDef> {
  const m = await LOADERS[knownMap(id)]();
  fetched.add(knownMap(id));
  return m.default();
}

/** Whether a map's module has already been fetched on this page (so picking it costs no wait). */
export const isFetched = (id: string) => fetched.has(id);

/** Fetches every other map's module in the background, one at a time, unless the phone asked to save data. */
export async function prefetchMaps(except: string): Promise<void> {
  const nav = (globalThis as { navigator?: Navigator & { connection?: { saveData?: boolean } } }).navigator;
  if (nav?.connection?.saveData) return;
  for (const m of MAP_LIST) {
    if (m.id === except || fetched.has(m.id)) continue;
    try { await fetchMap(m.id); } catch { /* offline: try again next time */ }
  }
}
