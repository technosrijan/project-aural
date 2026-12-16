import { isIOS, isStandalone } from './device';

/**
 * Stops iOS from treating game touches as page gestures: scroll, bounce, pinch
 * zoom, double-tap zoom, the long-press callout and text selection. The tuning
 * panel and the text box are exempt so they still scroll and take input.
 */
export function suppressGestures(): void {
  const exempt = (e: Event) => !!(e.target as HTMLElement)?.closest?.('.panel, .bench-modal, .start-screen, .hud-editbar');
  const block = (e: Event) => { if (!exempt(e)) e.preventDefault(); };
  const opts = { passive: false } as const;
  document.addEventListener('touchstart', (e) => { if (!exempt(e)) e.preventDefault(); }, opts);
  document.addEventListener('touchmove', block, opts);
  document.addEventListener('gesturestart', block, opts);
  document.addEventListener('gesturechange', block, opts);
  document.addEventListener('dblclick', block, opts);
  document.addEventListener('contextmenu', block, opts);
  document.addEventListener('selectstart', block, opts);
}

/** Shows the start screen and resolves on the first tap (which unlocks audio and gyro). */
export function startScreen(onTap: () => void): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'start-screen';
  const hint = isIOS && !isStandalone
    ? '<p class="hint">For full screen: Share, then Add to Home Screen, then open Aural from your Home Screen.</p>'
    : '';
  el.innerHTML =
    '<h1>AURAL</h1><p>Milestone 1: movement and controls test</p>' +
    '<button class="start-btn">Tap to start</button>' + hint +
    '<p class="small">Left thumb: move. Right thumb: look anywhere. Fire button aims while you drag it.</p>';
  document.body.appendChild(el);
  const go = (e: Event) => {
    e.preventDefault();
    el.remove();
    onTap();
  };
  el.querySelector('.start-btn')!.addEventListener('click', go, { once: true });
  return el;
}

/** Portrait warning. Shown by CSS (orientation media query); this just builds it. */
export function rotateOverlay(): void {
  const el = document.createElement('div');
  el.className = 'rotate-overlay';
  el.innerHTML = '<div class="phone"></div><p>Turn your phone sideways</p>';
  document.body.appendChild(el);
}
