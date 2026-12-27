/**
 * Playing with no internet. The service worker (vite.config.ts) saves the whole game on the phone in one go: every
 * script, map, light, sky, gun and agent. Until all of it is in, the phone goes on with the version it had, so a
 * version is either complete or not used at all, and nothing here has to ask which files made it.
 */
const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker as ServiceWorkerContainer | undefined : undefined;
let reg: ServiceWorkerRegistration | null = null;

/** Starts saving the game, or looks for a newer version of it. */
async function save(): Promise<void> {
  if (!sw) return;
  // (with no internet the saved copy answers, and only the look for a newer one fails)
  try { reg = await sw.register(import.meta.env.BASE_URL + 'sw.js', { scope: import.meta.env.BASE_URL }); } catch (e) { console.warn('offline copy', e); return; }
  // asks the phone not to clear the copy when it runs low on space: only as an installed app, where nobody is asked
  if (matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) void navigator.storage?.persist?.().catch(() => false);
}

/**
 * Call once at the start. A phone that has the game looks for a newer version straight away; on a first visit the
 * saving waits for `loaded`, so it never slows the first start. A newer version starts the page again, but only
 * while `free` says nobody is in a match or a friend's room.
 */
export function keepOffline(free: () => boolean): { loaded(): void } {
  let had = !!sw?.controller, asked = false, waiting = 0;
  const once = () => { if (!asked && !import.meta.env.DEV) { asked = true; void save(); } };
  sw?.addEventListener('controllerchange', () => {
    if (!had) { had = true; return; } // the first copy is in: this page already runs that version
    if (waiting) return;
    const go = () => { if (free()) { clearInterval(waiting); location.reload(); } };
    waiting = window.setInterval(go, 1000); go();
  });
  if (had) once();
  return { loaded: once };
}

/** For Settings: whether the game can start with no internet. */
export function offlineState(): { ready: boolean; say: string } {
  if (!sw) return { ready: false, say: 'This browser can’t keep the game. Add Aural to your home screen and open it from there.' };
  if (!sw.controller) return { ready: false, say: 'Saving the whole game to this phone. Stay online with Aural open for a minute, then look here again.' };
  return { ready: true, say: 'The whole game, every map included, is saved on this phone.' + (reg?.installing ? ' A newer version is on its way.' : '') };
}
