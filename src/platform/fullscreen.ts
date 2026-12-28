import { isAndroid } from './device';

/**
 * Android shows its status bar over a game unless the page asks for the whole screen. It is asked for here, on a tap,
 * because the browser only allows it then. An installed Aural also asks in its manifest (display_override in
 * vite.config.ts), but that alone doesn't hold: the bar can be there from the start, or come back after the keyboard, a
 * notification or another app, and stay as a pale strip until someone swipes it away, while the page is still told that
 * it has the whole screen (display-mode: fullscreen). Seen on a phone, 28 Dec. What a tap asks for, Android keeps up.
 * Leaving full screen (the back gesture does) just means the next tap asks again. iPhones never come here: Safari has no
 * such call there, and their Home Screen app is laid out already.
 */
const doc = typeof document === 'undefined' ? null : document;
let refused = 0;

export function fullScreen(onChange: () => void): void {
  if (!doc || !isAndroid || !doc.fullscreenEnabled) return;
  const ask = (): void => {
    // someone typing a name or a room code keeps their keyboard
    if (doc.fullscreenElement || refused >= 3 || /^(INPUT|TEXTAREA)$/.test(doc.activeElement?.tagName ?? '')) return;
    doc.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { refused = 0; }, () => { refused++; });
  };
  // the end of a touch is what counts as a tap; the game's own handlers may stop the event, so listen first
  for (const e of ['pointerup', 'click']) window.addEventListener(e, ask, { capture: true, passive: true });
  doc.addEventListener('fullscreenchange', onChange);
}
