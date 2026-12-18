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
const MODES: { kind: ModeKind; name: string; line: string; ico: string }[] = [
  { kind: 'strike', name: 'Strike', line: 'Plant or defuse · sides swap at half · first to 4', ico: 'strike' },
  { kind: 'tdm', name: 'Team Deathmatch', line: 'Respawns on · first team to 40 kills', ico: 'tdm' },
  { kind: 'ffa', name: 'Free-for-all', line: '8 players, everyone for themselves · first to 20', ico: 'ffa' },
  { kind: 'practice', name: 'Practice', line: 'Range with dummies, bots on the map', ico: 'range' },
];
// gun ids match sim/weapons Gun
const GUNS: { id: number; name: string }[] = [
  { id: 0, name: 'Rifle' }, { id: 2, name: 'SMG' }, { id: 3, name: 'Shotgun' }, { id: 4, name: 'Sniper' },
];

export function loadChoice(): MenuChoice {
  const c: MenuChoice = { kind: 'strike', primary: 0, size: 5 };
  try { Object.assign(c, JSON.parse(localStorage.getItem(MENU_KEY) || '{}')); } catch { /* none saved */ }
  if (!MODES.some((m) => m.kind === c.kind)) c.kind = 'strike';
  if (!GUNS.some((g) => g.id === c.primary)) c.primary = 0;
  if (c.size !== 3 && c.size !== 5) c.size = 5;
  return c;
}

/**
 * The main menu: pick a mode, a map, team size or starting gun, then Play. The Play
 * tap also unlocks audio and gyro. Picking another map saves the choice and reloads.
 */
export function startScreen(onStart: (c: MenuChoice) => void): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'start-screen';
  const c = loadChoice();
  const hint = isIOS && !isStandalone
    ? '<p class="hint">For full screen: Share, then Add to Home Screen, then open Aural from your Home Screen.</p>'
    : '';
  el.innerHTML =
    '<div class="start-bg"></div><div class="menu">' +
    '<div class="brand"><h1>AURAL</h1><p class="tag">Tactical shooter</p></div>' +
    '<div class="modes">' + MODES.map((m) =>
      `<button class="mode-card" data-kind="${m.kind}"><i class="mode-ico ico-${m.ico}"></i><b>${m.name}</b><small>${m.line}</small></button>`).join('') + '</div>' +
    '<div class="menu-side">' +
    '<div class="opt"><span>Map</span><div class="chips">' + MAPS.map((m) =>
      `<button class="map-chip${m.id === MAP.id ? ' on' : ''}" data-map="${m.id}">${m.name}</button>`).join('') + '</div></div>' +
    '<div class="opt opt-size"><span>Teams</span><div class="chips">' +
      [3, 5].map((n) => `<button class="size-chip" data-size="${n}">${n} v ${n}</button>`).join('') + '</div></div>' +
    '<div class="opt opt-gun"><span>Gun</span><div class="chips">' + GUNS.map((g) =>
      `<button class="gun-chip" data-gun="${g.id}">${g.name}</button>`).join('') + '</div></div>' +
    '<button class="start-btn primary play">Play</button>' + hint + '</div></div>';
  const sync = () => {
    el.querySelectorAll<HTMLElement>('.mode-card').forEach((b) => b.classList.toggle('on', b.dataset.kind === c.kind));
    el.querySelectorAll<HTMLElement>('.size-chip').forEach((b) => b.classList.toggle('on', Number(b.dataset.size) === c.size));
    el.querySelectorAll<HTMLElement>('.gun-chip').forEach((b) => b.classList.toggle('on', Number(b.dataset.gun) === c.primary));
    el.classList.toggle('show-size', c.kind === 'strike' || c.kind === 'tdm');
    el.classList.toggle('show-gun', c.kind === 'tdm' || c.kind === 'ffa');
    try { localStorage.setItem(MENU_KEY, JSON.stringify(c)); } catch { /* private mode */ }
  };
  sync();
  document.body.appendChild(el);
  let done = false;
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    // a map is built once per page, so picking another one saves it and reloads
    const chip = t.closest('.map-chip') as HTMLElement | null;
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
    const card = t.closest('.mode-card') as HTMLElement | null;
    if (card) { e.preventDefault(); c.kind = card.dataset.kind as ModeKind; sync(); return; }
    const size = t.closest('.size-chip') as HTMLElement | null;
    if (size) { e.preventDefault(); c.size = Number(size.dataset.size); sync(); return; }
    const gun = t.closest('.gun-chip') as HTMLElement | null;
    if (gun) { e.preventDefault(); c.primary = Number(gun.dataset.gun); sync(); return; }
    if (!t.closest('.play') || done) return;
    e.preventDefault();
    done = true;
    el.remove();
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
