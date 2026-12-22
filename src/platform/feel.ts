import { isIOS } from './device';

/**
 * Two things a phone game has that a web page usually doesn't: the screen that stays lit while you play
 * (a held corner in Strike, a round watched after a death), and a tick you can feel under the finger.
 */
let lock: WakeLockSentinel | null = null, asking = false;
/** Keeps the screen lit while `on`; called every couple of seconds, since the phone drops the lock whenever the app is left. */
export function keepAwake(on: boolean): void {
  if (!on || document.hidden) { if (lock) { void lock.release().catch(() => {}); lock = null; } return; }
  if (lock || asking || !('wakeLock' in navigator)) return;
  asking = true;
  navigator.wakeLock.request('screen').then((l) => {
    lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; });
  }, () => { /* low power mode may refuse: the phone keeps its own timer */ }).finally(() => { asking = false; });
}

let label: HTMLLabelElement | null = null, last = 0;
/**
 * A light tick for a tap on a menu or a button. Safari has no vibration call, but its own switch control ticks
 * when it is flipped, so a switch nobody sees is flipped. Where that does nothing, nothing happens.
 */
export function tapTick(): void {
  if (!isIOS) { navigator.vibrate?.(8); return; }
  const now = performance.now();
  if (now - last < 60) return;
  last = now;
  if (!label) {
    label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none';
    const i = document.createElement('input');
    i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1;
    label.appendChild(i);
    document.body.appendChild(label);
  }
  label.click();
}
