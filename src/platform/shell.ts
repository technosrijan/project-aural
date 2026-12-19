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

export type ModeKind = 'strike' | 'tdm' | 'ffa' | 'practice';
export interface MenuChoice {
  kind: ModeKind;
  /** your starting primary in team deathmatch and free-for-all */
  primary: number;
  /** players per side in Strike and team deathmatch */
  size: number;
}

const MENU_KEY = 'aural.menu';
const MODES: { kind: ModeKind; name: string; line: string; ico: string; tag: string }[] = [
  { kind: 'strike', name: 'Strike', line: 'Plant the charge or stop it. Sides swap at half, first to 4.', ico: 'strike', tag: 'Ranked rules' },
  { kind: 'tdm', name: 'Team Deathmatch', line: 'Respawns on. First team to 40 kills.', ico: 'tdm', tag: 'Warm up' },
  { kind: 'ffa', name: 'Free-for-all', line: 'Eight players, everyone for themselves. First to 20.', ico: 'ffa', tag: 'Aim duel' },
  { kind: 'practice', name: 'Practice', line: 'Range with dummies, bots out on the map.', ico: 'range', tag: 'Solo' },
];
const MAP_LINES: Record<string, string> = { piazza: 'Hill town · morning', bazaar: 'Desert market · golden hour' };
// gun ids match sim/weapons Gun
const GUNS: { id: number; name: string }[] = [
  { id: 0, name: 'Rifle' }, { id: 2, name: 'SMG' }, { id: 3, name: 'Shotgun' }, { id: 4, name: 'Sniper' },
];

/** the main menu is up: the frame loop shows the map behind it instead of playing */
export let menuOpen = false;

export function loadChoice(): MenuChoice {
  const c: MenuChoice = { kind: 'strike', primary: 0, size: 5 };
  try { Object.assign(c, JSON.parse(localStorage.getItem(MENU_KEY) || '{}')); } catch { /* none saved */ }
  if (!MODES.some((m) => m.kind === c.kind)) c.kind = 'strike';
  if (!GUNS.some((g) => g.id === c.primary)) c.primary = 0;
  if (c.size !== 3 && c.size !== 5) c.size = 5;
  return c;
}

export interface MenuHooks {
  /** interface sound */
  sfx?: (kind: 'tap' | 'select' | 'confirm' | 'whoosh') => void;
  /** open the settings panel */
  settings?: () => void;
  /** go to the range with the controls editor open */
  controls?: () => void;
}

const GEAR = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';
const PAD = '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="7" cy="15" r="4"/><circle cx="17" cy="15" r="2.5"/><path d="M14 6h6M17 3v6"/></g></svg>';

/**
 * The main menu: the map you'll play drifts behind it. Pick a mode, a map, team size
 * or starting gun, then Play. The Play tap also unlocks audio and gyro. Picking
 * another map saves the choice and reloads.
 */
export function startScreen(onStart: (c: MenuChoice) => void, hooks: MenuHooks = {}): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'start-screen';
  const c = loadChoice();
  const sfx = (k: 'tap' | 'select' | 'confirm' | 'whoosh') => hooks.sfx?.(k);
  const hint = isIOS && !isStandalone
    ? '<p class="hint">For full screen: Share, then Add to Home Screen, then open Aural from there.</p>'
    : '';
  el.innerHTML =
    '<div class="ss-scrim"></div>' +
    '<header class="ss-top"><div class="brand"><i class="brand-mark"></i><h1>AURAL</h1><p class="tag">Tactical shooter</p></div>' +
    `<div class="ss-actions"><button class="ss-act" data-a="controls">${PAD}<span>Controls</span></button>` +
    `<button class="ss-act" data-a="settings">${GEAR}<span>Settings</span></button></div></header>` +
    '<div class="menu">' +
    '<section class="modes"><div class="ss-label">Mode</div>' + MODES.map((m, i) =>
      `<button class="mode-card" data-kind="${m.kind}" style="--i:${i}"><i class="mode-ico ico-${m.ico}"></i>` +
      `<b>${m.name}</b><small>${m.line}</small><em>${m.tag}</em></button>`).join('') + '</section>' +
    '<section class="menu-side"><div class="ss-label">Map</div><div class="maps">' + MAPS.map((m, i) =>
      `<button class="map-chip map-card${m.id === MAP.id ? ' on' : ''}" data-map="${m.id}" style="--i:${i}"><i class="map-art art-${m.id}"></i>` +
      `<b>${m.name}</b><small>${MAP_LINES[m.id] ?? ''}</small></button>`).join('') + '</div>' +
    '<div class="opt opt-size"><span>Teams</span><div class="chips">' +
      [3, 5].map((n) => `<button class="size-chip" data-size="${n}">${n} v ${n}</button>`).join('') + '</div></div>' +
    '<div class="opt opt-gun"><span>Gun</span><div class="chips">' + GUNS.map((g) =>
      `<button class="gun-chip" data-gun="${g.id}">${g.name}</button>`).join('') + '</div></div>' +
    '<button class="start-btn primary play"><b>Play</b><small class="play-sub"></small></button>' + hint + '</section></div>';
  const sub = el.querySelector('.play-sub') as HTMLElement;
  const sync = () => {
    el.querySelectorAll<HTMLElement>('.mode-card').forEach((b) => b.classList.toggle('on', b.dataset.kind === c.kind));
    el.querySelectorAll<HTMLElement>('.size-chip').forEach((b) => b.classList.toggle('on', Number(b.dataset.size) === c.size));
    el.querySelectorAll<HTMLElement>('.gun-chip').forEach((b) => b.classList.toggle('on', Number(b.dataset.gun) === c.primary));
    el.classList.toggle('show-size', c.kind === 'strike' || c.kind === 'tdm');
    el.classList.toggle('show-gun', c.kind === 'tdm' || c.kind === 'ffa');
    const mode = MODES.find((m) => m.kind === c.kind)!;
    const extra = c.kind === 'strike' || c.kind === 'tdm' ? ` · ${c.size} v ${c.size}` : c.kind === 'ffa' ? ' · 8 players' : '';
    sub.textContent = `${mode.name} · ${MAP.name}${extra}`;
    try { localStorage.setItem(MENU_KEY, JSON.stringify(c)); } catch { /* private mode */ }
  };
  sync();
  document.body.appendChild(el);
  document.body.classList.add('menu-open');
  menuOpen = true;
  let done = false;
  const close = () => { el.remove(); document.body.classList.remove('menu-open'); menuOpen = false; };
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const act = t.closest('.ss-act') as HTMLElement | null;
    if (act) {
      e.preventDefault(); sfx('tap');
      if (act.dataset.a === 'settings') hooks.settings?.();
      if (act.dataset.a === 'controls' && hooks.controls && !done) { done = true; close(); hooks.controls(); }
      return;
    }
    // a map is built once per page, so picking another one saves it and reloads
    const chip = t.closest('.map-chip') as HTMLElement | null;
    if (chip) {
      e.preventDefault();
      const id = chip.dataset.map!;
      if (id === MAP.id || done) return;
      sfx('select');
      done = true;
      el.classList.add('leaving');
      try { localStorage.setItem(MAP_KEY, id); } catch { /* private mode */ }
      const u = new URL(location.href); u.searchParams.delete('map');
      location.replace(u.toString());
      return;
    }
    const card = t.closest('.mode-card') as HTMLElement | null;
    if (card) { e.preventDefault(); if (c.kind !== card.dataset.kind) sfx('select'); c.kind = card.dataset.kind as ModeKind; sync(); return; }
    const size = t.closest('.size-chip') as HTMLElement | null;
    if (size) { e.preventDefault(); sfx('tap'); c.size = Number(size.dataset.size); sync(); return; }
    const gun = t.closest('.gun-chip') as HTMLElement | null;
    if (gun) { e.preventDefault(); sfx('tap'); c.primary = Number(gun.dataset.gun); sync(); return; }
    if (!t.closest('.play') || done) return;
    e.preventDefault();
    done = true;
    close();
    onStart({ ...c });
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
