import { CATALOG } from '../arsenal/catalog';
import { knownMap, MAP_LIST } from '../sim/mapList';
import { type MatchKind, type MatchRules, RULES_DEFAULTS } from '../sim/match';
import type { LobbyPlayer, LobbyState } from './controller';
import type { StartMsg } from './session';

/**
 * What comes from another phone is only words until it has been through here: a friend's phone can run a broken or a changed
 * game, and nothing it sends may stop this one. Whatever isn't what it should be gets the nearest thing that is.
 */
type Raw = Record<string, unknown>;
const raw = (v: unknown): Raw => (v && typeof v === 'object' ? v as Raw : {});
const within = (v: unknown, lo: number, hi: number, or: number): number => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : or; };
const oneOf = <T extends string>(v: unknown, of: readonly T[], or: T): T => (of.includes(v as T) ? v as T : or);
const MODES = ['strike', 'retake', 'duel', 'tdm', 'ffa', 'ladder'] as const satisfies readonly MatchKind[];
/** actors a match can hold (session.ts), and people a room shows */
const MOST = 16;

/** a player's name: one short line, with nothing in it that a page could take for its own (and whoever shows it escapes it) */
export const cleanName = (v: unknown, or = 'Player'): string => (typeof v === 'string' ? v.replace(/[<>\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, 16).trim() : '') || or;
const cleanId = (v: unknown): string => (typeof v === 'string' ? v.replace(/[^\w-]/g, '').slice(0, 64) : '');
/** an agent number: a small whole number or the first agent */
export const agentNo = (v: unknown): number => { const n = Math.floor(Number(v)); return n >= 0 && n < MOST ? n : 0; };
/** a gun and finish: ones this version has, or none (-1) and the gun's own look */
export const gunNo = (v: unknown): number => { const n = Math.floor(Number(v)); return n >= 0 && n < CATALOG.length ? n : -1; };
export const finishNo = (gun: unknown, v: unknown): number => { const g = gunNo(gun), n = Math.floor(Number(v)); return g >= 0 && n >= 0 && n < CATALOG[g].finishes.length ? n : 0; };
/** a map this version has, or none: a page that started again for a map it doesn't know would do so for ever */
export const mapNo = (v: unknown): string | null => (MAP_LIST.some((m) => m.id === v) ? knownMap(v as string) : null);

/** the settings of a room, from the host or from what was saved of the last one */
export const cleanSettings = (v: unknown): Pick<LobbyState, 'kind' | 'size' | 'length' | 'fill' | 'difficulty'> => {
  const s = raw(v);
  return { kind: oneOf(s.kind, MODES, 'tdm'), size: Math.round(within(s.size, 1, 5, 3)), length: oneOf(s.length, ['quick', 'full'], 'quick'), fill: s.fill !== false, difficulty: oneOf(s.difficulty, ['easy', 'normal', 'hard'], 'normal') };
};

/** the host's lobby, as a guest takes it. null: it plays a map this version doesn't have */
export function cleanLobby(v: unknown, code: string): LobbyState | null {
  const s = raw(v), map = mapNo(s.map); if (!map) return null;
  const players = (Array.isArray(s.players) ? s.players : []).slice(0, MOST).map((q): LobbyPlayer => {
    const p = raw(q);
    return { id: cleanId(p.id), name: cleanName(p.name), squad: p.squad ? 1 : 0, agent: agentNo(p.agent), gun: gunNo(p.gun), finish: finishNo(p.gun, p.finish), in: p.in === true };
  }).filter((p) => p.id);
  return { code, map, ...cleanSettings(s), players, playing: s.playing === true };
}

/** the host's word that a match begins. null: it can't be played here */
export function cleanStart(v: unknown): StartMsg | null {
  const s = raw(v), map = mapNo(s.map), kind = oneOf(s.kind, MODES, 'tdm'), you = Math.floor(Number(s.you));
  if (!map || !Array.isArray(s.list) || s.list.length > MOST || !(you > 0 && you < s.list.length)) return null;
  const given = raw(s.rules), rules = { ...RULES_DEFAULTS } as MatchRules;
  for (const k of Object.keys(rules) as (keyof MatchRules)[]) rules[k] = within(given[k], 0, 1e9, rules[k]);
  return {
    t: 'start', you, kind, rules, map,
    list: s.list.map((q) => { const r = raw(q); return { name: cleanName(r.name), team: r.team ? 1 : 0, squad: Math.floor(within(r.squad, 0, MOST, 0)), remote: r.remote === true, look: r.look === undefined || Number(r.look) < 0 ? -1 : agentNo(r.look) }; }),
  };
}
