/**
 * The testing tools: figures, benchmarks, raw reports, the overlay with its button, and which engine draws. They are for
 * whoever looks after the game, so a player never sees them. The way in: Settings, Help, seven taps on the version. They
 * stay on this phone until they are put away again, never travel in a save file, and hold nothing that changes the guns or
 * movement. Nothing in them sends anything.
 */
const KEY = 'aural:tools';
let on = false;
try { on = localStorage.getItem(KEY) === '1'; } catch { /* private mode: for this visit only */ }

export const toolsOn = (): boolean => on;
export function setTools(v: boolean): void {
  on = v;
  try { if (v) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* private mode */ }
}

/** Seven taps, each soon after the last, turn them on or put them away. Says whether this tap did. */
let taps = 0, last = -1e9;
export function knock(now = performance.now()): boolean {
  taps = now - last < 700 ? taps + 1 : 1; last = now;
  if (taps < 7) return false;
  taps = 0; setTools(!on);
  return true;
}
