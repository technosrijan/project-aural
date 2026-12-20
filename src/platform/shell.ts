import { MAP } from '../sim/map';
import { MAP_KEY, MAP_LIST, fetchMap, isFetched, prefetchMaps } from '../sim/mapList';
import { isIOS, isStandalone } from './device';
import { logoMark } from '../ui/logo';
import { MODE_INFO, modeMinutes, type ModeId, type StrikeLength } from '../sim/modes';

/**
 * Stops iOS from treating game touches as page gestures: scroll, bounce, pinch
 * zoom, double-tap zoom, the long-press callout and text selection. The tuning
 * panel and the text box are exempt so they still scroll and take input.
 */
export function suppressGestures(): void {
  const exempt = (e: Event) => !!(e.target as HTMLElement)?.closest?.('.panel, .bench-modal, .start-screen, .fr, .hud-editbar, .m-shop, .m-over, .m-money');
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

export type ModeKind = ModeId | 'practice';
export interface MenuChoice {
  kind: ModeKind;
  /** your starting primary in team deathmatch and free-for-all */
  primary: number;
  /** players per side in Strike and team deathmatch */
  size: number;
  /** Strike: Quick (first to 4) or Full (first to 7) */
  length: StrikeLength;
  /** Duel: 1 v 1 or 2 v 2 */
  duelSize: number;
}

const MENU_KEY = 'aural.menu';
interface MenuMode { kind: ModeKind; name: string; line: string; ico: string; tag: string; sizes: number[]; gun: boolean; lengths: boolean }
const MODES: MenuMode[] = [
  ...MODE_INFO.map((m) => ({ kind: m.id, name: m.name, line: m.line, ico: m.ico, tag: m.tag, sizes: m.sizes, gun: m.gun, lengths: m.lengths })),
  { kind: 'practice', name: 'Practice', line: 'Range with dummies, bots out on the map.', ico: 'range', tag: 'Solo', sizes: [], gun: false, lengths: false },
];
const LENGTHS: { id: StrikeLength; name: string }[] = [{ id: 'quick', name: 'Quick · to 4' }, { id: 'full', name: 'Full · to 7' }];
// gun ids match sim/weapons Gun
const GUNS: { id: number; name: string }[] = [
  { id: 0, name: 'Rifle' }, { id: 2, name: 'SMG' }, { id: 3, name: 'Shotgun' }, { id: 4, name: 'Sniper' },
];

/** the main menu is up: the frame loop shows the map behind it instead of playing */
export let menuOpen = false;

export function loadChoice(): MenuChoice {
  const c: MenuChoice = { kind: 'strike', primary: 0, size: 5, length: 'quick', duelSize: 1 };
  try { Object.assign(c, JSON.parse(localStorage.getItem(MENU_KEY) || '{}')); } catch { /* none saved */ }
  if (!MODES.some((m) => m.kind === c.kind)) c.kind = 'strike';
  if (!GUNS.some((g) => g.id === c.primary)) c.primary = 0;
  if (c.size !== 3 && c.size !== 5) c.size = 5;
  if (c.length !== 'quick' && c.length !== 'full') c.length = 'quick';
  if (c.duelSize !== 1 && c.duelSize !== 2) c.duelSize = 1;
  return c;
}

export interface MenuHooks {
  /** interface sound */
  sfx?: (kind: 'tap' | 'select' | 'confirm' | 'whoosh') => void;
  /** open the settings panel */
  settings?: () => void;
  /** go to the range with the controls editor open */
  controls?: () => void;
  /** Play with friends: host or join a match with other phones */
  friends?: () => void;
}

const GEAR = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';
const FRIENDS = '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14c2.4 0 4 1.3 4.5 4"/></g></svg>';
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
    '<div class="ss-fx"><i class="ss-rays"></i><i class="ss-halo"></i><i class="ss-sweep"></i>' +
      Array.from({ length: 16 }, (_, i) => `<b class="mote" style="--x:${(i * 37) % 100}%;--y:${(i * 53) % 90 + 5}%;--d:${7 + (i % 5) * 1.7}s;--w:${(i % 6) * -1.3}s;--s:${1 + (i % 3)}px"></b>`).join('') +
      '<i class="ss-vig"></i></div>' +
    `<header class="ss-top"><div class="brand">${logoMark('brand-mark')}<h1>AURAL</h1><p class="tag">Tactical shooter</p></div>` +
    `<div class="ss-actions"><button class="ss-act" data-a="friends">${FRIENDS}<span>Friends</span></button>` +
    `<button class="ss-act" data-a="controls">${PAD}<span>Controls</span></button>` +
    `<button class="ss-act" data-a="settings">${GEAR}<span>Settings</span></button></div></header>` +
    '<div class="menu">' +
    '<section class="modes"><div class="ss-label">Mode</div>' + MODES.map((m, i) =>
      `<button class="mode-card" data-kind="${m.kind}" style="--i:${i}"><i class="mode-ico ico-${m.ico}"></i>` +
      `<b>${m.name}</b><small>${m.line}</small><em>${m.tag}</em><u class="mode-len"></u></button>`).join('') + '</section>' +
    '<section class="menu-side"><div class="ss-label">Map</div><div class="maps">' + MAP_LIST.map((m, i) =>
      `<button class="map-chip map-card${m.id === MAP.id ? ' on' : ''}" data-map="${m.id}" style="--i:${i}"><i class="map-art art-${m.id}"></i>` +
      `<b>${m.name}</b><small>${m.line}</small><span class="map-dl" aria-hidden="true"></span></button>`).join('') + '</div>' +
    '<div class="opt opt-size"><span>Teams</span><div class="chips">' +
      [1, 2, 3, 5].map((n) => `<button class="size-chip" data-size="${n}">${n} v ${n}</button>`).join('') + '</div></div>' +
    '<div class="opt opt-len"><span>Length</span><div class="chips">' + LENGTHS.map((l) =>
      `<button class="len-chip" data-len="${l.id}">${l.name}</button>`).join('') + '</div></div>' +
    '<div class="opt opt-gun"><span>Gun</span><div class="chips">' + GUNS.map((g) =>
      `<button class="gun-chip" data-gun="${g.id}">${g.name}</button>`).join('') + '</div></div>' +
    '<button class="start-btn primary play"><b>Play</b><small class="play-sub"></small></button>' + hint + '</section></div>';
  const sub = el.querySelector('.play-sub') as HTMLElement;
  const sync = () => {
    el.querySelectorAll<HTMLElement>('.mode-card').forEach((b) => b.classList.toggle('on', b.dataset.kind === c.kind));
    const mode = MODES.find((m) => m.kind === c.kind)!;
    const size = c.kind === 'duel' ? c.duelSize : c.size;
    el.querySelectorAll<HTMLElement>('.size-chip').forEach((b) => {
      const n = Number(b.dataset.size);
      b.classList.toggle('on', n === size);
      b.style.display = mode.sizes.includes(n) ? '' : 'none';
    });
    el.querySelectorAll<HTMLElement>('.gun-chip').forEach((b) => b.classList.toggle('on', Number(b.dataset.gun) === c.primary));
    el.querySelectorAll<HTMLElement>('.len-chip').forEach((b) => b.classList.toggle('on', b.dataset.len === c.length));
    el.classList.toggle('show-size', mode.sizes.length > 0);
    el.classList.toggle('show-gun', mode.gun);
    el.classList.toggle('show-len', mode.lengths);
    // each card says how long a match of it runs
    el.querySelectorAll<HTMLElement>('.mode-card').forEach((b) => {
      const info = MODE_INFO.find((m) => m.id === b.dataset.kind);
      (b.querySelector('.mode-len') as HTMLElement).textContent = info ? modeMinutes(info, c.length) : '';
    });
    const extra = mode.sizes.length ? ` · ${size} v ${size}` : c.kind === 'ffa' || c.kind === 'ladder' ? ' · 8 players' : '';
    const len = mode.lengths ? (c.length === 'full' ? ' · Full' : ' · Quick') : '';
    sub.textContent = `${mode.name}${len} · ${MAP.name}${extra}`;
    try { localStorage.setItem(MENU_KEY, JSON.stringify(c)); } catch { /* private mode */ }
  };
  sync();
  // while the menu is up and the phone is idle, fetch the other maps so picking one is instant
  setTimeout(() => { void prefetchMaps(MAP.id); }, 2500);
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
      if (act.dataset.a === 'friends' && hooks.friends && !done) { done = true; close(); hooks.friends(); }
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
      // fetch the map first (a ring turns on its card while it downloads), then reload into it
      const go = () => {
        el.classList.add('leaving');
        try { localStorage.setItem(MAP_KEY, id); } catch { /* private mode */ }
        const u = new URL(location.href); u.searchParams.delete('map');
        location.replace(u.toString());
      };
      if (isFetched(id)) { go(); return; }
      chip.classList.add('loading');
      fetchMap(id).then(go, () => { chip.classList.remove('loading'); chip.classList.add('failed'); done = false; });
      return;
    }
    const card = t.closest('.mode-card') as HTMLElement | null;
    if (card) { e.preventDefault(); if (c.kind !== card.dataset.kind) sfx('select'); c.kind = card.dataset.kind as ModeKind; sync(); return; }
    const size = t.closest('.size-chip') as HTMLElement | null;
    if (size) {
      e.preventDefault(); sfx('tap');
      const n = Number(size.dataset.size);
      if (n <= 2) c.duelSize = n; else c.size = n;
      sync(); return;
    }
    const len = t.closest('.len-chip') as HTMLElement | null;
    if (len) { e.preventDefault(); sfx('tap'); c.length = len.dataset.len as StrikeLength; sync(); return; }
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
