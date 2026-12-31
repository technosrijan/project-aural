/**
 * The player's profile, kept on the phone: chosen agent, level and XP, career numbers,
 * the last few matches and the day's three challenges. The lobby reads it; the end of
 * every match writes to it.
 */
import { AGENTS } from '../render/agentDefs';

const KEY = 'aural.profile';

export interface Daily { id: string; text: string; goal: number; prog: number; xp: number; done: boolean }
export interface MatchLog { kind: string; map: string; won: number; k: number; d: number; at: number }
export interface Profile {
  agent: number;
  xp: number;
  /** XP the lobby last showed, so the bar can fill up to the new total */
  seenXp: number;
  matches: number; wins: number; kills: number; deaths: number; heads: number; rounds: number; best: number; mvps: number;
  modes: Record<string, { played: number; won: number }>;
  recent: MatchLog[];
  daily: { day: string; list: Daily[] };
}

export interface MatchResult {
  kind: string; map: string;
  /** 1 won, 0 lost, -1 draw */
  won: number;
  kills: number; deaths: number; heads: number;
  /** rounds your side won (round modes) */
  rounds: number;
  mvp: boolean;
}

export interface XpReport { gain: number; before: number; after: number; dailies: Daily[]; parts: [string, number][] }

const blank = (): Profile => ({
  agent: 0, xp: 0, seenXp: 0, matches: 0, wins: 0, kills: 0, deaths: 0, heads: 0, rounds: 0, best: 0, mvps: 0,
  modes: {}, recent: [], daily: { day: '', list: [] },
});

let cache: Profile | null = null;

/** A profile out of whatever was saved: a part that is damaged (a save written half, or edited) starts again, the rest stays. */
export function readProfile(saved: unknown): Profile {
  const p = blank(), o = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {}), s = o(saved);
  const count = (v: unknown): number => { const n = Math.floor(Number(v)); return n > 0 && n < 1e8 ? n : 0; }, text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 80) : '');
  for (const k of ['agent', 'xp', 'seenXp', 'matches', 'wins', 'kills', 'deaths', 'heads', 'rounds', 'best', 'mvps'] as const) p[k] = count(s[k]);
  if (p.agent >= AGENTS.length) p.agent = 0;
  for (const [k, v] of Object.entries(o(s.modes))) p.modes[k] = { played: count(o(v).played), won: count(o(v).won) };
  p.recent = (Array.isArray(s.recent) ? s.recent : []).slice(0, 8).map((v) => { const m = o(v); return { kind: text(m.kind), map: text(m.map), won: Math.sign(Number(m.won)) || 0, k: count(m.k), d: count(m.d), at: Number(m.at) || 0 }; });
  const d = o(s.daily), list = (Array.isArray(d.list) ? d.list : []).map((v) => { const c = o(v); return { id: text(c.id), text: text(c.text), goal: count(c.goal), prog: count(c.prog), xp: Math.min(5000, count(c.xp)), done: c.done === true }; });
  if (list.length === 3 && list.every((c) => c.goal && c.id)) p.daily = { day: text(d.day), list };
  return p;
}

export function profile(): Profile {
  if (cache) return cache;
  let saved: unknown = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* none saved */ }
  const p = readProfile(saved);
  cache = p;
  refreshDailies(p);
  return p;
}

export function saveProfile(): void {
  if (!cache) return;
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* private mode: keep it for this visit */ }
}

// ------------------------------------------------------------ levels

/** XP from level n to n + 1 */
export const xpStep = (n: number): number => 800 + 120 * (n - 1);

/** level (from 1) and how far into it, 0..1 */
export function levelOf(xp: number): { level: number; into: number; need: number; frac: number } {
  let n = 1, left = Math.max(0, xp);
  while (left >= xpStep(n)) { left -= xpStep(n); n++; }
  return { level: n, into: left, need: xpStep(n), frac: left / xpStep(n) };
}

/** a rank name for a level, five levels each */
const RANKS = ['Recruit', 'Scout', 'Operator', 'Vanguard', 'Specialist', 'Veteran', 'Elite', 'Warden', 'Paragon', 'Legend'];
export const rankOf = (level: number): string => RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 5))];

// ------------------------------------------------------------ daily challenges

interface DailyKind { id: string; make(r: number): Omit<Daily, 'prog' | 'done'>; count(m: MatchResult): number }
const ROUND_KINDS = ['strike', 'retake', 'duel'];
const MODE_NAMES: Record<string, string> = { tdm: 'Team Deathmatch', ffa: 'Deathmatch', ladder: 'Gun Ladder', duel: 'Duel', retake: 'Retake', strike: 'Strike' };
const POOL: DailyKind[] = [
  { id: 'kills', make: (r) => { const g = [15, 25, 40][r % 3]; return { id: 'kills', text: `Get ${g} kills`, goal: g, xp: 300 + g * 5 }; }, count: (m) => m.kills },
  { id: 'heads', make: (r) => { const g = [4, 8, 12][r % 3]; return { id: 'heads', text: `Land ${g} headshot kills`, goal: g, xp: 400 + g * 10 }; }, count: (m) => m.heads },
  { id: 'wins', make: (r) => { const g = 1 + (r % 2); return { id: 'wins', text: g > 1 ? `Win ${g} matches` : 'Win a match', goal: g, xp: 450 * g }; }, count: (m) => (m.won > 0 ? 1 : 0) },
  { id: 'rounds', make: (r) => { const g = [3, 5, 7][r % 3]; return { id: 'rounds', text: `Win ${g} rounds in Strike, Retake or Duel`, goal: g, xp: 300 + g * 30 }; },
    count: (m) => (ROUND_KINDS.includes(m.kind) ? m.rounds : 0) },
  { id: 'play', make: (r) => { const k = ['tdm', 'ffa', 'ladder', 'duel', 'retake'][r % 5]; return { id: 'play:' + k, text: `Play a match of ${MODE_NAMES[k]}`, goal: 1, xp: 350 }; },
    count: () => 0 },
  { id: 'matches', make: () => ({ id: 'matches', text: 'Finish 3 matches', goal: 3, xp: 500 }), count: () => 1 },
];

const today = (): string => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

function hash(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** a new set of three each day, the same set all day */
function refreshDailies(p: Profile): void {
  const day = today();
  if (p.daily.day === day && p.daily.list.length === 3) return;
  let h = hash(day);
  const kinds = [...POOL];
  const list: Daily[] = [];
  while (list.length < 3) {
    const k = kinds.splice(h % kinds.length, 1)[0];
    h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0;
    list.push({ ...k.make(h % 97), prog: 0, done: false });
  }
  p.daily = { day, list };
  saveProfile();
}

export function dailies(): Daily[] { const p = profile(); refreshDailies(p); return p.daily.list; }

/** how long until the challenges change (ms) */
export function dailyLeftMs(): number {
  const d = new Date(), end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  return end.getTime() - d.getTime();
}

// ------------------------------------------------------------ the end of a match

export function recordMatch(m: MatchResult): XpReport {
  const p = profile();
  refreshDailies(p);
  const before = p.xp;
  p.matches++; if (m.won > 0) p.wins++;
  p.kills += m.kills; p.deaths += m.deaths; p.heads += m.heads; p.rounds += m.rounds;
  p.best = Math.max(p.best, m.kills); if (m.mvp) p.mvps++;
  const md = p.modes[m.kind] ?? (p.modes[m.kind] = { played: 0, won: 0 });
  md.played++; if (m.won > 0) md.won++;
  p.recent.unshift({ kind: m.kind, map: m.map, won: m.won, k: m.kills, d: m.deaths, at: Date.now() });
  p.recent.length = Math.min(p.recent.length, 8);

  const parts: [string, number][] = [['Match', 120]];
  if (m.won > 0) parts.push(['Victory', 220]);
  if (m.kills) parts.push([`${m.kills} kills`, m.kills * 20]);
  if (m.heads) parts.push([`${m.heads} headshot${m.heads > 1 ? 's' : ''}`, m.heads * 10]);
  if (m.rounds && ROUND_KINDS.includes(m.kind)) parts.push([`${m.rounds} rounds`, m.rounds * 30]);
  if (m.mvp) parts.push(['MVP', 150]);

  const done: Daily[] = [];
  for (const d of p.daily.list) {
    if (d.done) continue;
    const kind = POOL.find((k) => d.id === k.id || d.id.startsWith(k.id + ':'))!;
    const add = d.id.startsWith('play:') ? (m.kind === d.id.slice(5) ? 1 : 0) : kind ? kind.count(m) : 0;
    d.prog = Math.min(d.goal, d.prog + add);
    if (d.prog >= d.goal) { d.done = true; done.push(d); parts.push([`Challenge: ${d.text}`, d.xp]); }
  }
  const gain = parts.reduce((s, [, v]) => s + v, 0);
  p.xp += gain;
  saveProfile();
  return { gain, before, after: p.xp, dailies: done, parts };
}

export function setAgent(i: number): void { profile().agent = i; saveProfile(); }
export function markSeen(): void { const p = profile(); p.seenXp = p.xp; saveProfile(); }
