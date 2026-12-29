import { HEAVY, LIGHT, RULES_DEFAULTS, type MatchKind, type MatchRules } from './match';
import { Gun } from './weapons';
import { CATALOG } from '../arsenal/catalog';

/**
 * The game modes as data: what the menu shows for each and the rules a match of it
 * starts with. Everything about a mode that isn't the tick-by-tick sim lives here, so
 * the menu, the intro and local multiplayer all read the same table. A human player
 * takes a bot's seat; the rules don't change.
 */

/** what the menu offers (practice is the menu's own) */
export type ModeId = 'strike' | 'retake' | 'duel' | 'tdm' | 'ffa' | 'ladder';
export type StrikeLength = 'quick' | 'full';

export interface ModeInfo {
  id: ModeId;
  name: string;
  /** one line under the name */
  line: string;
  tag: string;
  ico: string;
  /** rough length of a match, per strike length where that applies */
  minutes: string | Record<StrikeLength, string>;
  /** players per side the menu offers; empty: fixed */
  sizes: number[];
  /** you pick a starting gun */
  gun: boolean;
  /** has a Quick and a Full length */
  lengths: boolean;
}

export const MODE_INFO: readonly ModeInfo[] = [
  { id: 'strike', name: 'Strike', line: 'Plant the charge or stop it. Sides swap at half.', tag: 'Tactical',
    ico: 'strike', minutes: { quick: '8–10 min', full: '15–20 min' }, sizes: [3, 5], gun: false, lengths: true },
  { id: 'retake', name: 'Retake', line: 'The charge is already down. Guard it or take the site back.', tag: 'Clutch',
    ico: 'retake', minutes: '5–7 min', sizes: [3, 5], gun: false, lengths: false },
  { id: 'duel', name: 'Duel', line: '1 v 1 or 2 v 2 in a fenced arena, same guns for both. First to 7.', tag: 'Gunfight',
    ico: 'duel', minutes: '5–7 min', sizes: [1, 2], gun: false, lengths: false },
  { id: 'tdm', name: 'Team Deathmatch', line: 'Respawns on, pick your gun each life. First team to 50.', tag: 'Warm up',
    ico: 'tdm', minutes: '6 min', sizes: [3, 5], gun: true, lengths: false },
  { id: 'ffa', name: 'Deathmatch', line: 'Eight players, everyone for themselves. First to 25.', tag: 'Aim duel',
    ico: 'ffa', minutes: '6 min', sizes: [], gun: true, lengths: false },
  { id: 'ladder', name: 'Gun Ladder', line: 'Two kills move you to the next gun. First kill with the last one wins.', tag: 'Party',
    ico: 'ladder', minutes: '5 min', sizes: [], gun: false, lengths: false },
];

export const modeInfo = (id: string): ModeInfo | undefined => MODE_INFO.find((m) => m.id === id);

export function modeMinutes(m: ModeInfo, length: StrikeLength): string {
  return typeof m.minutes === 'string' ? m.minutes : m.minutes[length];
}

/** What the menu picked, plus the round timers from settings. */
export interface ModeOptions {
  size: number;
  length: StrikeLength;
  primary: number;
  /** Strike buy phase and round length (seconds), from settings */
  buyS: number;
  roundS: number;
}

export interface ModeSetup {
  kind: MatchKind;
  rules: MatchRules;
  /** enemy bots (every other player in free-for-all) */
  bots: number;
  /** bots on your side */
  allies: number;
  primary?: Gun;
}

/** Strike lengths. Quick pays more after a loss so nobody has to save in a 7-round game. */
export const STRIKE: Record<StrikeLength, Partial<MatchRules>> = {
  quick: { winRounds: 4, swapAfter: 3, lossCredits: 2500, deciderCredits: 4700 },
  full: { winRounds: 7, swapAfter: 6, lossCredits: 2000, deciderCredits: 5200 },
};
/**
 * Retake: rounds start with the charge planted on a random site and the guards on
 * it. No shop: each round both sides get the same two loadout cards and pick one.
 * Sides swap every round, first to 5.
 */
export const RETAKE_RULES: Partial<MatchRules> = {
  winRounds: 5, swapEvery: 1, buyS: 8, endS: 3.5, fuseS: 40, defuseS: 7, roundS: 40,
  startCredits: 0, winCredits: 0, lossCredits: 0, lossBonus: 0, killCredits: 0,
};

export interface LoadoutCard { name: string; gun: Gun; shield: number; smokes: number }
/** Retake loadouts. Two different ones are drawn each round. */
export const LOADOUT_CARDS: readonly LoadoutCard[] = [
  { name: 'Rifle', gun: Gun.Rifle, shield: HEAVY, smokes: 1 },
  { name: 'Marksman', gun: Gun.Sniper, shield: LIGHT, smokes: 1 },
  { name: 'Breacher', gun: Gun.Shotgun, shield: HEAVY, smokes: 2 },
  { name: 'Runner', gun: Gun.Smg, shield: HEAVY, smokes: 2 },
  { name: 'Light rifle', gun: Gun.Rifle, shield: LIGHT, smokes: 2 },
];

/**
 * Duel: short elimination rounds inside a fence around one site. Everyone gets the
 * same random loadout each round, the two sides swap ends every round. When time
 * runs out the side with more health left takes the round. First to 7.
 */
export const DUEL_RULES: Partial<MatchRules> = {
  winRounds: 7, swapEvery: 1, buyS: 4, endS: 3, roundS: 60,
  startCredits: 0, winCredits: 0, lossCredits: 0, lossBonus: 0, killCredits: 0,
};
export const DUEL_CARDS: readonly LoadoutCard[] = [
  ...LOADOUT_CARDS,
  { name: 'Sidearm', gun: Gun.Pistol, shield: LIGHT, smokes: 0 },
  { name: 'Sidearm', gun: Gun.Pistol, shield: 0, smokes: 1 },
];
/** metres the Duel fence sits outside the site it's built around */
export const DUEL_PAD = 10;

export const TDM_RULES: Partial<MatchRules> = { killTarget: 50, timeS: 360, respawnS: 3 };
export const FFA_RULES: Partial<MatchRules> = { killTarget: 25, timeS: 360, respawnS: 3 };
export const FFA_PLAYERS = 8;
export const LADDER_RULES: Partial<MatchRules> = { timeS: 360, respawnS: 2, ladderKills: 2 };

/**
 * Gun Ladder order, read from the arsenal so new guns join it: the main guns from
 * strongest to trickiest (rifle, SMG, shotgun, sniper, then any others in catalog
 * order), sidearms last. The last rung is the one you win on.
 */
export function ladderGuns(): number[] {
  const first = ['rifle', 'smg', 'shotgun', 'sniper'];
  const ids = CATALOG.map((_, i) => i);
  const rank = (i: number) => { const k = first.indexOf(CATALOG[i].key); return k >= 0 ? k : first.length; };
  const main = ids.filter((i) => CATALOG[i].slot === 0).sort((a, b) => rank(a) - rank(b) || a - b);
  const side = ids.filter((i) => CATALOG[i].slot === 1);
  return [...main, ...side];
}

export function setupMode(id: ModeId, o: ModeOptions): ModeSetup {
  const n = Math.max(1, Math.min(5, o.size | 0));
  switch (id) {
    case 'tdm':
      return { kind: 'tdm', rules: { ...RULES_DEFAULTS, ...TDM_RULES }, bots: n, allies: n - 1, primary: o.primary as Gun };
    case 'retake':
      return { kind: 'retake', rules: { ...RULES_DEFAULTS, ...RETAKE_RULES }, bots: n, allies: n - 1 };
    case 'duel': {
      const d = Math.max(1, Math.min(2, n));
      return { kind: 'duel', rules: { ...RULES_DEFAULTS, ...DUEL_RULES }, bots: d, allies: d - 1 };
    }
    case 'ladder':
      return { kind: 'ladder', rules: { ...RULES_DEFAULTS, ...LADDER_RULES }, bots: FFA_PLAYERS - 1, allies: 0 };
    case 'ffa':
      return { kind: 'ffa', rules: { ...RULES_DEFAULTS, ...FFA_RULES }, bots: FFA_PLAYERS - 1, allies: 0, primary: o.primary as Gun };
    default:
      return { kind: 'strike', rules: { ...RULES_DEFAULTS, buyS: o.buyS, roundS: o.roundS, ...STRIKE[o.length] }, bots: n, allies: n - 1 };
  }
}

/** The name players see for a running match. */
export function matchName(kind: MatchKind, rules?: MatchRules): string {
  if (kind === 'strike') return rules && rules.winRounds >= STRIKE.full.winRounds! ? 'Strike · Full' : 'Strike';
  return modeInfo(kind)?.name ?? kind;
}
