import type { Updater } from './update';

/** What keeps the game on this phone and looks for a newer version. It lives in the page itself, not in this bundle; `npm run dev` has none. */
export const updater = typeof window === 'undefined' ? undefined : (window as unknown as { __update?: Updater }).__update;

/** For Settings: whether the game can start with no internet. */
export function offlineState(): { ready: boolean; say: string } {
  const s = updater?.state();
  if (!s?.can) return { ready: false, say: 'This browser can’t keep the game. Add Aural to your home screen and open it from there.' };
  if (!s.saved) return { ready: false, say: 'Saving the whole game to this phone. Stay online with Aural open for a minute, then look here again.' };
  return { ready: true, say: 'The whole game, every map included, is saved on this phone.' };
}
