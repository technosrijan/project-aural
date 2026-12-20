import { CATALOG } from './catalog';

/** The finish the player picked for each gun, kept on the phone. Index 0 is the gun's own look. */
const KEY = 'aural.finishes';
let picks: Record<string, number> = {};
try { picks = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { picks = {}; }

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
