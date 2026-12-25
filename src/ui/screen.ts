import { mark } from '../debug/glitchLog';

/**
 * Which screen is up. This is the one place that decides: whoever opens or closes a screen says so here, and the
 * page's look (theme.css, "one screen at a time") and the frame loop both go by the answer. There is one base
 * screen at a time: the lobby, the friends' room, or the fight. Customise goes over any of them, hides it, and
 * leaves it as it was underneath, so closing it is always the way back.
 */
export type Base = 'lobby' | 'friends' | 'play';
/** match: something is being played (a match or practice), so the fight is what's left once nothing covers it */
const up = { lobby: false, friends: false, customise: false, match: false };

export const base = (): Base => (up.friends ? 'friends' : up.lobby || !up.match ? 'lobby' : 'play');

export function showing(what: keyof typeof up, on: boolean): void {
  const was = base();
  up[what] = on;
  if (what === 'customise') mark(`customise ${on ? 'open' : 'closed'}`); else if (base() !== was) mark(`screen: ${base()}`);
  document.body.dataset.base = base();
  document.body.classList.toggle('hud-editing', up.customise);
}
