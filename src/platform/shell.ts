import { MAP, MAPS, MAP_KEY } from '../sim/map';
import { isIOS, isStandalone } from './device';

/**
 * Stops iOS from treating game touches as page gestures: scroll, bounce, pinch
 * zoom, double-tap zoom, the long-press callout and text selection. The tuning
 * panel and the text box are exempt so they still scroll and take input.
 */
export function suppressGestures(): void {
  const exempt = (e: Event) => !!(e.target as HTMLElement)?.closest?.('.panel, .bench-modal, .start-screen, .hud-editbar, .m-shop, .m-over, .m-money');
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

/** Shows the start screen; the first tap (which unlocks audio and gyro) picks the mode. */
export function startScreen(onTap: (mode: 'match' | 'practice') => void): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'start-screen';
  const hint = isIOS && !isStandalone
    ? '<p class="hint">For full screen: Share, then Add to Home Screen, then open Aural from your Home Screen.</p>'
    : '';
  el.innerHTML =
    '<div class="start-bg"></div><h1>AURAL</h1><p class="tag">Tactical 1 v 5 · first to 3 rounds</p>' +
    '<div class="map-row">' + MAPS.map((m) => `<button class="map-chip${m.id === MAP.id ? ' on' : ''}" data-map="${m.id}">${m.name}</button>`).join('') + '</div>' +
    '<div class="start-row"><button class="start-btn primary" data-m="match">Play match</button>' +
    '<button class="start-btn" data-m="practice">Practice range</button></div>' + hint +
    '<p class="small">Left thumb moves, right thumb looks. Buy in spawn, smoke their angles, clear the site.</p>';
  document.body.appendChild(el);
  let done = false;
  el.addEventListener('click', (e) => {
    // a map is built once per page, so picking another one saves it and reloads
    const chip = (e.target as HTMLElement).closest('.map-chip') as HTMLElement | null;
    if (chip) {
      e.preventDefault();
      const id = chip.dataset.map!;
      if (id === MAP.id || done) return;
      done = true;
      try { localStorage.setItem(MAP_KEY, id); } catch { /* private mode */ }
      const u = new URL(location.href); u.searchParams.delete('map');
      location.replace(u.toString());
      return;
    }
    const b = (e.target as HTMLElement).closest('.start-btn') as HTMLElement | null;
    if (!b || done) return;
    e.preventDefault();
    done = true;
    el.remove();
    onTap(b.dataset.m === 'practice' ? 'practice' : 'match');
  });
  return el;
}

/** Portrait warning. Shown by CSS (orientation media query); this just builds it. */
export function rotateOverlay(): void {
  const el = document.createElement('div');
  el.className = 'rotate-overlay';
  el.innerHTML = '<div class="phone"></div><p>Turn your phone sideways</p>';
  document.body.appendChild(el);
}
