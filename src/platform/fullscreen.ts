/**
 * Android shows its status bar over a game unless the page asks for the whole screen. An installed Aural asks in
 * its manifest (display_override in vite.config.ts); a browser tab, or an app installed before that, asks here, on
 * a tap, because the browser only allows it then. Leaving full screen (the back gesture does) just means the next tap
 * asks again. iPhones never come here: Safari has no such call there, and their Home Screen app is laid out already.
 */
const doc = typeof document === 'undefined' ? null : document;
const android = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
let refused = 0;

export const wholeScreen = (): boolean => !!doc?.fullscreenElement || (typeof matchMedia === 'function' && matchMedia('(display-mode: fullscreen)').matches);

export function fullScreen(onChange: () => void): void {
  if (!doc || !android || !doc.fullscreenEnabled) return;
  const ask = (): void => {
    // someone typing a name or a room code keeps their keyboard
    if (wholeScreen() || refused >= 3 || /^(INPUT|TEXTAREA)$/.test(doc.activeElement?.tagName ?? '')) return;
    doc.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { refused = 0; }, () => { refused++; });
  };
  // the end of a touch is what counts as a tap; the game's own handlers may stop the event, so listen first
  for (const e of ['pointerup', 'click']) window.addEventListener(e, ask, { capture: true, passive: true });
  doc.addEventListener('fullscreenchange', onChange);
}
