import { CATALOG } from './catalog';

/** The finish the player picked for each gun, kept on the phone. Index 0 is the gun's own look. */
const KEY = 'aural.finishes';
let picks: Record<string, number> = {};
try { picks = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { picks = {}; }

/** The gun picked for the agent to hold in the lobby, kept on the phone by its key; the match loadout is separate. */
const LOBBY_KEY = 'aural.lobbyGun';
let lobbyKey = '';
try { lobbyKey = localStorage.getItem(LOBBY_KEY) ?? ''; } catch { /* private mode */ }

/** -1 until a gun has been picked: then the agent holds the one you start a match with */
export function lobbyPick(): number { return lobbyKey ? CATALOG.findIndex((g) => g.key === lobbyKey) : -1; }

export function pickLobby(gun: number): void {
  const spec = CATALOG[gun];
  if (!spec) return;
  lobbyKey = spec.key;
  try { localStorage.setItem(LOBBY_KEY, lobbyKey); } catch { /* private mode: keep it for this visit */ }
}

export function finishOf(gun: number): number {
  const spec = CATALOG[gun];
  const f = spec ? picks[spec.key] ?? 0 : 0;
  return spec && f > 0 && f < spec.finishes.length ? f : 0;
}

export function pickFinish(gun: number, finish: number): void {
  const spec = CATALOG[gun];
  if (!spec) return;
  picks[spec.key] = finish;
  try { localStorage.setItem(KEY, JSON.stringify(picks)); } catch { /* private mode: keep it for this visit */ }
}
