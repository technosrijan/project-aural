import { isAndroid, safeRect } from './device';

/**
 * Android shows its status bar over a game unless the page asks for the whole screen. It is asked for here, on a tap,
 * because the browser only allows it then. An installed Aural already gets it from its manifest (display_override in
 * public/manifest.webmanifest), and that is the better one: it comes back by itself after another app. But the bar can also stay there,
 * a pale strip until someone swipes it away, while the page is still told that it has the whole screen (seen on a phone,
 * 28 Dec). So an installed game measures, and asks only when something is really taking room. Leaving full screen (the
 * back gesture does) just means the next tap asks again. iPhones never come here: Safari has no such call there, and their
 * Home Screen app is laid out already.
 */
const doc = typeof document === 'undefined' ? null : document;
let refused = 0;

/** Does the page have the whole screen, going by its size? Held sideways, nothing but a bar takes room at the top. */
export function fills(w: number, h: number, screenW: number, screenH: number, top: number): boolean {
  if (Math.min(w, h) < Math.min(screenW, screenH) - 4) return false;
  return w < h || top < 4;
}
const wholeScreen = (): boolean => !!doc!.fullscreenElement || (matchMedia('(display-mode: fullscreen)').matches
  && fills(innerWidth, innerHeight, screen.width, screen.height, safeRect({ left: 0, top: 0, width: 0, height: 0 }).top));

export function fullScreen(onChange: () => void): void {
  if (!doc || !isAndroid || !doc.fullscreenEnabled) return;
  const ask = (): void => {
    // someone typing a name or a room code keeps their keyboard
    if (wholeScreen() || refused >= 3 || /^(INPUT|TEXTAREA)$/.test(doc.activeElement?.tagName ?? '')) return;
    doc.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { refused = 0; }, () => { refused++; });
  };
  // the end of a touch is what counts as a tap; the game's own handlers may stop the event, so listen first
  for (const e of ['pointerup', 'click']) window.addEventListener(e, ask, { capture: true, passive: true });
  doc.addEventListener('fullscreenchange', onChange);
}
