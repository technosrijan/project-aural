import { playTurned } from './viewport';
import { MODE_INFO, type ModeId, type StrikeLength } from '../sim/modes';

/**
 * Stops iOS from treating game touches as page gestures: scroll, bounce, pinch
 * zoom, double-tap zoom, the long-press callout and text selection. Every screen
 * with something to press, slide or scroll has to be named here: on a phone, a
 * touch that is stopped never becomes a tap, and never moves a slider. (Settings
 * keeps its touches to itself.) The "touch:" tests open each of them.
 */
const LIVE = '#boot.up, .bench-modal, .rotate-overlay, .start-screen, .fr, .hud-editbar, .hud-card, .hud-modal, .m-shop, .m-over, .m-money, .fs, .sv';
export function suppressGestures(): void {
  const exempt = (e: Event) => !!(e.target as HTMLElement)?.closest?.(LIVE);
  const block = (e: Event) => { if (!exempt(e)) e.preventDefault(); };
  const opts = { passive: false } as const;
  document.addEventListener('touchstart', (e) => { if (!exempt(e)) e.preventDefault(); }, opts);
  document.addEventListener('touchmove', block, opts);
  document.addEventListener('gesturestart', block, opts);
  document.addEventListener('gesturechange', block, opts);
  document.addEventListener('dblclick', block, opts);
  document.addEventListener('contextmenu', block, opts);
  document.addEventListener('selectstart', block, opts);
}

export type ModeKind = ModeId | 'practice';
export interface MenuChoice {
  kind: ModeKind;
  /** your starting primary in team deathmatch and free-for-all */
  primary: number;
  /** players per side in Strike and team deathmatch */
  size: number;
  /** Strike: Quick (first to 4) or Full (first to 7) */
  length: StrikeLength;
  /** Duel: 1 v 1 or 2 v 2 */
  duelSize: number;
}

export const MENU_KEY = 'aural.menu';
interface MenuMode { kind: ModeKind; name: string; line: string; ico: string; tag: string; sizes: number[]; gun: boolean; lengths: boolean }
export const MODES: MenuMode[] = [
  ...MODE_INFO.map((m) => ({ kind: m.id, name: m.name, line: m.line, ico: m.ico, tag: m.tag, sizes: m.sizes, gun: m.gun, lengths: m.lengths })),
  { kind: 'practice', name: 'Practice', line: 'Range with dummies, bots out on the map.', ico: 'range', tag: 'Solo', sizes: [], gun: false, lengths: false },
];
export const LENGTHS: { id: StrikeLength; name: string }[] = [{ id: 'quick', name: 'Quick · to 4' }, { id: 'full', name: 'Full · to 7' }];
// gun ids match sim/weapons Gun
export const GUNS: { id: number; name: string }[] = [
  { id: 0, name: 'Rifle' }, { id: 2, name: 'SMG' }, { id: 3, name: 'Shotgun' }, { id: 4, name: 'Sniper' },
];

export function loadChoice(): MenuChoice {
  const c: MenuChoice = { kind: 'strike', primary: 0, size: 5, length: 'quick', duelSize: 1 };
  try { Object.assign(c, JSON.parse(localStorage.getItem(MENU_KEY) || '{}')); } catch { /* none saved */ }
  if (!MODES.some((m) => m.kind === c.kind)) c.kind = 'strike';
  if (!GUNS.some((g) => g.id === c.primary)) c.primary = 0;
  if (c.size !== 3 && c.size !== 5) c.size = 5;
  if (c.length !== 'quick' && c.length !== 'full') c.length = 'quick';
  if (c.duelSize !== 1 && c.duelSize !== 2) c.duelSize = 1;
  return c;
}

export interface MenuHooks {
  /** interface sound */
  sfx?: (kind: 'tap' | 'select' | 'confirm' | 'whoosh') => void;
  /** open the settings panel */
  settings?: () => void;
  /** customise the buttons, over the lobby */
  controls?: () => void;
  /** Play with friends: host or join a match with other phones */
  friends?: () => void;
  /** in a room: the host starts the match for everyone */
  startParty?: () => void;
  /** the player chose another agent (Agents tab) */
  agent?: (i: number) => void;
  /** the Agents tab is showing agent i (they stand at the front while you look) */
  agentLook?: (i: number) => void;
  /** the Armory tab shows gun g in finish f (-1: the armory closed) */
  armory?: (g: number, f: number) => void;
  /** the gun your agent holds in the lobby changed */
  lobbyGun?: () => void;
  /** a finish was picked in the armory */
  finish?: () => void;
}

/**
 * The turn-sideways screen, shown while a phone is held upright (html.portrait, see
 * platform/viewport.ts). Play anyway turns the game instead, for anyone on rotation lock.
 */
export function rotateOverlay(): void {
  const el = document.createElement('div');
  el.className = 'rotate-overlay';
  el.innerHTML =
    '<div class="ro-phone"><i class="ro-island"></i><i class="ro-glow"></i></div>' +
    '<h2>Turn your phone sideways</h2>' +
    '<p>Aural plays in landscape. If it stays upright, swipe down from the top right and switch off rotation lock in Control Center.</p>' +
    '<button class="ro-anyway" type="button">Play anyway</button>';
  el.querySelector('.ro-anyway')!.addEventListener('click', () => playTurned());
  document.body.appendChild(el);
}
