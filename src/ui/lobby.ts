import { esc } from './esc';
import { showing } from './screen';
import { rectOf, type GameRect } from '../platform/viewport';
import { MAP } from '../sim/map';
import { MAP_KEY, MAP_LIST, fetchMap, isFetched, prefetchMaps } from '../sim/mapList';
import { MODE_INFO, modeMinutes, type StrikeLength } from '../sim/modes';
import { isIOS, isStandalone } from '../platform/device';
import { GUNS, LENGTHS, MENU_KEY, MODES, loadChoice, type MenuChoice, type MenuHooks, type ModeKind } from '../platform/shell';
import { logoMark } from './logo';
import './lobby.css';
import './lobbyGlass.css';
import { dailies, dailyLeftMs, levelOf, markSeen, profile, rankOf, setAgent } from './profile';
import { AGENTS } from '../render/agentDefs';
import { LINEUP } from '../render/lineup';
import { faceOf } from './faces';
import { CATALOG, type GunClass } from '../arsenal/catalog';
import { finishOf, lobbyPick, pickFinish, pickLobby } from '../arsenal/finishPick';

/**
 * The main menu, a lobby: your squad stands on the map you'll play, with the tabs across the top
 * (Play, Agents, Armory, Career), your level in the corner and one big Play button. Change opens
 * the match picker: big mode tiles, the map carousel and the match options on one sheet.
 */

const ROLES = [
  { role: 'Duelist', line: 'Plays every fight by ear. The shoulder goes to eleven, and so does she.' },
  { role: 'Sentinel', line: 'Indicates before he peeks, and always leaves a receipt.' },
  { role: 'Controller', line: 'Brings the weather with her. The wiper is on, the visibility is yours to worry about.' },
  { role: 'Initiator', line: 'Has never let one in. Throws the ball first, asks for the replay later.' },
  { role: 'Duelist', line: 'Last one off the floor. Every bullet she fires has a beat to it.' },
  { role: 'Sentinel', line: 'On duty wherever there is no water. The duck sees everything.' },
  { role: 'Initiator', line: 'Never misses the moment. If you saw the flash, you are already in the picture.' },
  { role: 'Controller', line: 'A snack machine that walked out of the staff room. Exact change only.' },
];
const CLS: Record<GunClass, string> = { sidearm: 'Sidearm', smg: 'SMG', shotgun: 'Shotgun', rifle: 'Rifle', sniper: 'Sniper', heavy: 'Heavy' };
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
/** the callsign set on the Friends screen (read here so the menu doesn't load the multiplayer code) */
function savedName(): string {
  try { const n = localStorage.getItem('aural.name'); if (n) return n; } catch { /* private mode */ }
  return 'You';
}
const accent = (i: number) => hex(AGENTS[i].pal.glow);

const ICON = {
  settings: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>',
  friends: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14c2.4 0 4 1.3 4.5 4"/></g></svg>',
  pad: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="7" cy="15" r="4"/><circle cx="17" cy="15" r="2.5"/><path d="M14 6h6M17 3v6"/></g></svg>',
  person: '<svg viewBox="0 0 24 24"><g fill="currentColor"><circle cx="12" cy="6" r="4"/><path d="M4.5 21c.4-6 3.2-9 7.5-9s7.1 3 7.5 9z"/></g></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" fill="none"/></svg>',
  down: '<svg class="lb-ds-v" viewBox="0 0 24 24"><path d="M5 9l7 7 7-7" stroke="currentColor" stroke-width="2.6" fill="none"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" fill="none"/></svg>',
  swap: '<svg viewBox="0 0 24 24"><path d="M4 8h13l-3-3M20 16H7l3 3" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
};

/** Each mode's emblem: a small original mark drawn in the mode's colour. */
const EMBLEM: Record<string, string> = {
  strike: '<path d="M32 6 54 19v26L32 58 10 45V19z" fill="none" stroke="currentColor" stroke-width="4"/><path d="M35 16 24 35h9l-4 14 12-20h-9z" fill="currentColor"/>',
  retake: '<path d="M32 10a22 22 0 1 1-19.4 11.6" fill="none" stroke="currentColor" stroke-width="4"/><path d="M6 14l8 9 9-6" fill="none" stroke="currentColor" stroke-width="4"/><path d="M32 22l10 10-10 10-10-10z" fill="currentColor"/>',
  duel: '<path d="M8 14l18 18L8 50" fill="none" stroke="currentColor" stroke-width="5"/><path d="M56 14 38 32l18 18" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="32" cy="32" r="4" fill="currentColor"/>',
  tdm: '<path d="M8 12h20v20c0 10-10 18-10 18S8 42 8 32z" fill="currentColor" opacity=".55"/><path d="M36 12h20v20c0 10-10 18-10 18S36 42 36 32z" fill="currentColor"/>',
  ffa: '<circle cx="32" cy="32" r="16" fill="none" stroke="currentColor" stroke-width="4"/><path d="M32 4v14M32 46v14M4 32h14M46 32h14" stroke="currentColor" stroke-width="4"/><circle cx="32" cy="32" r="4" fill="currentColor"/>',
  ladder: '<path d="M12 50 32 36l20 14M12 36 32 22l20 14M12 22 32 8l20 14" fill="none" stroke="currentColor" stroke-width="5"/>',
  practice: '<circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="32" cy="32" r="14" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="32" cy="32" r="5" fill="currentColor"/>',
};
const emblem = (k: string, cls = 'lb-emb') => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true">${EMBLEM[k] ?? EMBLEM.practice}</svg>`;
/** a map's card picture: a real view of it, over its painted fallback while it loads */
const thumb = (id: string) => `<i class="map-art art-${id} lb-thumb" style="background-image:url(${import.meta.env.BASE_URL}maps/${id}.webp)"></i>`;
const MODE_HUE: Record<string, number> = { strike: 40, retake: 6, duel: 176, tdm: 212, ffa: 330, ladder: 268, practice: 142 };

/** who stands with you: nobody while you play alone, your friends once they are in your room */
export interface PartyMember { name: string; agent: number; me: boolean; host: boolean }
export interface Party { /** you, and whoever stands beside you */ members: PartyMember[]; code: string; /** in the room but not on your side */ rest: number; /** everyone for themselves: no sides */ ffa: boolean; /** this phone runs the room */ hosting: boolean; /** what the room plays */ mode: string; line: string; /** said in place of who is here: someone can't get in */ note?: string; /** you aren't in it yet yourself */ out?: boolean }
let party: Party | null = null;
export function setParty(p: Party | null): void { party = p; live?.sync(); }
/** Takes the lobby away (a friend's match began under it). */
export function closeLobby(): void { live?.close(); }

/** the open lobby, for the frame loop: plates over the people on the stage and the armory's gun */
let live: { sync: () => void; close: () => void; el: HTMLElement; plates: HTMLElement[]; party: HTMLElement; daily: HTMLElement; launch: HTMLElement; gunView: HTMLElement; tab: () => string; gun: () => number } | null = null;

/**
 * Frosted glass that costs nothing to draw. A real blur (backdrop-filter) is worked out again for every frame the game
 * draws; the lobby's camera stands still, so the view is taken once, made very small and soft, and each panel shows
 * the part of it that lies behind the panel. Taken a few times as the lobby settles, and again when friends come or go.
 */
let frost = '', frostFor = -1;
const FROST_AT = [4, 45, 160];
export function lobbyFrost(cv: HTMLCanvasElement, frames: number, people: number): void {
  if (!live || live.tab() !== 'play' || (people === frostFor && !FROST_AT.includes(frames))) return;
  frostFor = people;
  const step = (from: CanvasImageSource, w: number, h: number) => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = w; c.height = h; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, w, h);
    return c;
  };
  let c = step(step(step(step(cv, 426, 196), 106, 49), 26, 12), 13, 6);
  for (const [w, h] of [[26, 12], [52, 24], [104, 48], [208, 96]]) c = step(c, w, h);
  frost = `url(${c.toDataURL('image/jpeg', 0.9)})`;
  placeFrost(live.el);
}
function placeFrost(el: HTMLElement): void {
  el.style.setProperty('--frost', frost);
  el.style.setProperty('--fw', `${el.offsetWidth}px`); el.style.setProperty('--fh', `${el.offsetHeight}px`);
  el.querySelectorAll<HTMLElement>('[data-fr]').forEach((p) => {
    // where it lies without the moves it makes on the way in
    let x = 0, y = 0;
    for (let q: HTMLElement | null = p; q && q !== el; q = q.offsetParent as HTMLElement | null) { x += q.offsetLeft; y += q.offsetTop; }
    p.style.setProperty('--fx', `${-x}px`); p.style.setProperty('--fy', `${-y}px`);
  });
}

/** Places the name plates (CSS px; null hides one): the front three in a row at their feet, the back two over their heads. */
const plateBox: { i: number; x: number; y: number; w: number; h: number }[] = [];
let platesOn = true;
export function lobbyPlates(pts: ({ x: number; y: number } | null)[]): void {
  if (!live) return;
  // (alone there are none: nothing on the page is measured or written)
  const any = pts.some(Boolean); if (!any && !platesOn) return; platesOn = any;
  plateBox.length = 0;
  const listRight = (pts[3] || pts[4]) && live.el.classList.contains('daily-open') ? rectOf(live.daily).right + 6 : 0;
  live.plates.forEach((p, i) => {
    const q = pts[i];
    if (!q) { p.style.opacity = '0'; return; }
    p.style.opacity = '';
    // widths are measured once per name (a long player name makes a wide plate)
    const pp = p as HTMLElement & { _k?: string; _w?: number; _h?: number };
    const key = p.textContent ?? '';
    if (pp._k !== key || !pp._w) { pp._k = key; pp._w = p.offsetWidth; pp._h = p.offsetHeight; }
    const w = pp._w ?? 0, h = pp._h ?? 0;
    // the back row's go over their heads, clear of the daily list and, on the right, of the gun held up in front of them
    if (i > 2) p.style.transform = `translate(${Math.max(q.x - (i === 3 ? 4 : w / 2), listRight).toFixed(1)}px, ${(q.y - h).toFixed(1)}px)`;
    else plateBox.push({ i, x: q.x - w / 2, y: q.y, w, h });
  });
  // keep them apart: the lead plate stays under you, the others step aside left and right
  plateBox.sort((a, b) => (a.x + a.w / 2) - (b.x + b.w / 2));
  const GAP = 8;
  const li = Math.max(0, plateBox.findIndex((b) => b.i === 0));
  for (let j = li - 1; j >= 0; j--) { const n = plateBox[j + 1], b = plateBox[j]; if (b.x + b.w > n.x - GAP) b.x = n.x - GAP - b.w; }
  for (let j = li + 1; j < plateBox.length; j++) { const n = plateBox[j - 1], b = plateBox[j]; if (b.x < n.x + n.w + GAP) b.x = n.x + n.w + GAP; }
  // never under the match card: a phone turned the other way has it further in, so the row gives way to the left
  let edge = rectOf(live.launch).left - GAP;
  for (let j = plateBox.length - 1; j >= 0 && plateBox[j].x + plateBox[j].w > edge; j--) { plateBox[j].x = edge - plateBox[j].w; edge = plateBox[j].x - GAP; }
  // and clear of the party seats
  const party = live.party.getBoundingClientRect().width > 0 ? rectOf(live.party) : null;
  for (const b of plateBox) {
    if (party && b.x < party.right + GAP && b.x + b.w > party.left - GAP && b.y + b.h > party.top - GAP && b.y < party.bottom) b.y = party.top - GAP - b.h;
    live.plates[b.i].style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)`;
  }
}

/** The gun your agent holds in the lobby: the one you put there in the armory, or else the one you start a match with. */
export function lobbyGun(): number { const g = lobbyPick(); return g >= 0 ? g : live ? live.gun() : loadChoice().primary; }

/** The lobby's open tab, or null with the lobby closed. */
export function lobbyTab(): string | null { return live ? live.tab() : null; }

/** Where the armory's turning gun goes (CSS px of the page), or null when the armory isn't showing. */
export function lobbyGunRect(): GameRect | null {
  if (!live || live.tab() !== 'armory') return null;
  const r = rectOf(live.gunView);
  return r.width > 8 ? r : null;
}

const ticks = (n: number) => Array.from({ length: n }, (_, i) => `<i style="--i:${i}"></i>`).join('');

export function startScreen(onStart: (c: MenuChoice) => void, hooks: MenuHooks = {}): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'start-screen lobby';
  el.dataset.tab = 'play';
  const c = loadChoice();
  const p = profile();
  const name = savedName();
  const sfx = (k: 'tap' | 'select' | 'confirm' | 'whoosh') => hooks.sfx?.(k);
  const hint = isIOS && !isStandalone
    ? '<p class="lb-hint">For full screen: Share, then Add to Home Screen, then open Aural from there.</p>' : '';
  const lv = levelOf(p.seenXp);
  let gunSel = CATALOG.findIndex((g) => g.slot === 0);
  let agentLook = p.agent;

  // ---- markup
  el.innerHTML =
    '<div class="lb-scrim"></div>' +
    // soft light over the scene; no twinkling motes or moving sweeps, which read as flicker over the map
    '<div class="ss-fx"><i class="ss-halo"></i><i class="ss-vig"></i></div>' +
    '<div class="lb-plates">' + LINEUP.map((_, i) => `<div class="lb-plate${i === 0 ? ' lead' : i > 2 ? ' over' : ''}" style="opacity:0"><b></b><small></small></div>`).join('') + '</div>' +
    `<header class="lb-top"><div class="lb-cap" data-fr><div class="lb-brand" aria-label="Aural">${logoMark()}</div>` +
      '<nav class="lb-tabs">' + ['play', 'agents', 'armory', 'career'].map((t) => `<button data-tab="${t}"${t === 'play' ? ' class="on"' : ''}>${t}</button>`).join('') + '<i class="lb-tab-bar"></i></nav></div>' +
      '<div class="lb-cap" data-fr><div class="lb-me"><div class="lb-lvl"><span class="lb-lvl-n"></span></div><div class="lb-me-txt"><b></b><small></small><div class="lb-xp"><i></i></div></div></div>' +
      `<div class="lb-icons"><button class="ss-act" data-a="friends" aria-label="Friends">${ICON.friends}</button>` +
      `<button class="ss-act" data-a="controls" aria-label="Controls">${ICON.pad}</button>` +
      `<button class="ss-act" data-a="settings" aria-label="Settings">${ICON.settings}</button></div></header>` +

    // ---------------------------------------------------------------- play
    '<section class="lb-page lb-play">' +
      '<div class="lb-daily"><button class="lb-ds" data-a="daily" data-fr aria-expanded="false"></button>' +
        '<div class="lb-daily-drop" data-fr><div class="lb-daily-list"></div><small class="lb-daily-left"></small></div></div>' +
      '<div class="lb-party" data-fr></div>' +
      '<div class="lb-launch">' +
        `<button class="lb-change" data-fr style="--map-img:url(${import.meta.env.BASE_URL}maps/${MAP.id}.webp)"><span class="lb-change-emb"></span>` +
          '<span class="lb-change-txt"><small class="lb-change-tag"></small><b class="lb-change-mode"></b><small class="lb-change-map"></small></span>' +
          `<span class="lb-change-go">${ICON.swap}</span></button>` +
        '<button class="start-btn play"><span class="lb-play-edge"></span><b>Play</b><small class="play-sub"></small></button>' + hint +
      '</div>' +
    '</section>' +

    // ---------------------------------------------------------------- agents
    '<section class="lb-page lb-agents">' +
      '<div class="lb-agent-list">' + AGENTS.map((a, i) =>
        `<button class="lb-agent" data-agent="${i}" style="--ac:${accent(i)};--i:${i}"><i class="lb-agent-sw" style="background-image:url(${faceOf(i)})"></i>` +
        `<b>${a.name}</b><small>${ROLES[i].role}</small></button>`).join('') + '</div>' +
      '<div class="lb-agent-info"><small class="lb-agent-role"></small><h2 class="lb-agent-name"></h2><p class="lb-agent-line"></p>' +
        '<button class="lb-agent-pick">Select</button></div>' +
    '</section>' +

    // ---------------------------------------------------------------- armory
    '<section class="lb-page lb-armory">' +
      '<div class="lb-guns">' + (['rifle', 'smg', 'shotgun', 'sniper', 'heavy', 'sidearm'] as GunClass[]).map((k) => {
        const list = CATALOG.map((g, i) => ({ g, i })).filter((x) => x.g.cls === k);
        return list.length ? `<div class="lb-gun-cls">${CLS[k]}</div>` + list.map(({ g, i }) =>
          `<button class="lb-gun" data-gun="${i}"><b>${g.name}</b><i class="lb-gun-here" aria-hidden="true">${ICON.person}</i><small>${g.price ? g.price.toLocaleString('en') : 'Free'}</small></button>`).join('') : '';
      }).join('') + '</div>' +
      '<div class="lb-gun-panel"><div class="lb-gun-view"></div>' +
        '<div class="lb-gun-head"><small class="lb-gun-cls-name"></small><h2 class="lb-gun-name"></h2><p class="lb-gun-blurb"></p></div>' +
        '<div class="lb-gun-stats"></div><div class="lb-gun-fin"></div>' +
        `<button class="lb-gun-show">${ICON.person}<span></span></button></div>` +
    '</section>' +

    // ---------------------------------------------------------------- career
    '<section class="lb-page lb-career">' +
      '<div class="lb-rank"><div class="lb-rank-emblem"><span></span></div><div class="lb-rank-txt"><small>Rank</small><b class="lb-rank-name"></b>' +
        '<div class="lb-rank-xp"><i></i></div><small class="lb-rank-next"></small></div></div>' +
      '<div class="lb-stats"></div>' +
      '<div class="lb-recent"><div class="lb-label">Recent matches</div><div class="lb-recent-list"></div></div>' +
    '</section>' +

    // ---------------------------------------------------------------- match picker
    '<div class="lb-sheet" aria-hidden="true"><div class="lb-sheet-in">' +
      `<header class="lb-sheet-head"><b>Choose your match</b><button class="lb-done">Done</button><button class="lb-sheet-x" aria-label="Close">${ICON.close}</button></header>` +
      '<div class="lb-label">Mode</div>' +
      '<div class="lb-modes">' + MODES.map((m, i) =>
        `<button class="mode-card lb-mode m-${m.kind}" data-kind="${m.kind}" style="--i:${i};--h:${MODE_HUE[m.kind] ?? 210}"><i class="lb-mode-art"></i>${emblem(m.kind)}` +
        `<span class="lb-mode-txt"><em>${m.tag}</em><b>${m.name}</b><small>${m.line}</small><span class="lb-mode-meta"><u class="mode-len"></u><i class="lb-mode-ppl"></i></span></span>` +
        `<span class="lb-mode-v">${m.name}</span></button>`).join('') + '</div>' +
      '<div class="lb-sheet-row">' +
        '<div class="lb-sheet-maps"><div class="lb-label">Map</div><div class="maps">' + MAP_LIST.map((m, i) =>
          `<button class="map-chip map-card lb-map${m.id === MAP.id ? ' on' : ''}" data-map="${m.id}" style="--i:${i}">${thumb(m.id)}` +
          `<b>${m.name}</b><small>${m.line}</small><span class="map-dl" aria-hidden="true"></span></button>`).join('') + '</div></div>' +
        '<div class="lb-opts">' +
          '<div class="opt opt-size"><span>Teams</span><div class="chips">' + [1, 2, 3, 5].map((n) => `<button class="size-chip" data-size="${n}">${n} v ${n}</button>`).join('') + '</div></div>' +
          '<div class="opt opt-len"><span>Length</span><div class="chips">' + LENGTHS.map((l) => `<button class="len-chip" data-len="${l.id}">${l.name}</button>`).join('') + '</div></div>' +
          '<div class="opt opt-gun"><span>Gun</span><div class="chips">' + GUNS.map((g) => `<button class="gun-chip" data-gun="${g.id}">${g.name}</button>`).join('') + '</div></div>' +
        '</div>' +
      '</div>' +
    '</div></div>';

  const $ = <T extends HTMLElement = HTMLElement>(s: string) => el.querySelector(s) as T;
  const sub = $('.play-sub');
  const plates = [...el.querySelectorAll<HTMLElement>('.lb-plate')];

  // ---- the player card in the corner: level, name, XP bar (fills up to what the last match earned)
  const meLvl = $('.lb-lvl-n'), meName = $('.lb-me-txt b'), meRank = $('.lb-me-txt small'), meBar = $('.lb-xp i');
  const showLevel = (xp: number) => {
    const l = levelOf(xp);
    meLvl.textContent = String(l.level);
    meRank.textContent = `${rankOf(l.level)} · ${Math.floor(l.into)} / ${l.need} XP`;
    meBar.style.transform = `scaleX(${l.frac.toFixed(3)})`;
    return l;
  };
  meName.textContent = name;
  showLevel(p.seenXp);
  if (p.xp > p.seenXp) {
    const from = p.seenXp, to = p.xp, t0 = performance.now(), dur = 1400;
    const toast = document.createElement('div');
    toast.className = 'lb-toast';
    toast.innerHTML = `<b>+${to - from} XP</b>`;
    el.appendChild(toast);
    setTimeout(() => {
      const step = (now: number) => {
        if (!el.isConnected) return;
        const k = Math.min(1, (now - t0 - 600) / dur), e = k <= 0 ? 0 : 1 - Math.pow(1 - k, 3);
        const l = showLevel(from + (to - from) * e);
        if (l.level > lv.level && !el.classList.contains('lvl-up')) {
          el.classList.add('lvl-up');
          toast.innerHTML = `<b>Level ${l.level}</b><small>${rankOf(l.level)}</small>`;
          sfx('confirm');
        }
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, 0);
    markSeen();
  }

  // ---- you on the stage, your friends beside you once they're in, and everyone's seat in the corner
  const syncSquad = () => {
    const onStage = [{ name, agent: p.agent }, ...(party?.members.filter((m) => !m.me) ?? [])];
    plates.forEach((pl, k) => {
      const m = onStage[k];
      pl.style.setProperty('--ac', accent(m?.agent ?? 0));
      (pl.querySelector('b') as HTMLElement).textContent = m?.name ?? '';
      (pl.querySelector('small') as HTMLElement).textContent = m ? AGENTS[m.agent].name : '';
    });
    // one button in the corner, the same with or without friends: everyone in the room stands on the stage
    const here = party ? party.members.length + party.rest : 0;
    $('.lb-party').innerHTML = `<button class="lb-together" data-a="friends"><i>${ICON.friends}</i><span>` + (!party
      ? '<b>Play with friends</b><small>They join you here with a code</small>'
      : `<b>Room ${esc(party.code)}</b><small>${party.note ? esc(party.note) : here === 1 ? (party.hosting ? 'Share the code to invite friends' : 'You are in') : party.rest ? `${here} here, ${party.rest} ${party.ffa ? 'more' : 'on the other team'}` : party.ffa ? `${here} here` : `${here} here, all on your team`}</small>`) + '</span></button>';
    el.classList.toggle('in-party', !!party);
    const play = $<HTMLButtonElement>('.play');
    play.disabled = !!party && !party.hosting;
    (play.querySelector('b') as HTMLElement).textContent = !party ? 'Play' : party.hosting ? 'Start' : party.out ? 'Not connected yet' : 'Waiting for the host';
    if (party) {
      const cm = $('.lb-change-mode'); cm.textContent = party.mode; cm.style.fontSize = party.mode.length > 13 ? '12px' : party.mode.length > 9 ? '15px' : ''; $('.lb-change-tag').textContent = 'Your room'; $('.lb-change-map').textContent = party.line;
      sub.textContent = `${party.mode} · ${party.line}`;
    } else sync();
  };

  // ---- daily challenges
  const syncDaily = () => {
    const ds = dailies();
    // the strip: how many are done, and how far along each is
    $('.lb-ds').innerHTML = `<b>Daily</b><span class="lb-ds-n">${ds.filter((d) => d.done).length} / ${ds.length}</span>` +
      `<span class="lb-ds-bars">${ds.map((d) => `<i${d.done ? ' class="done"' : ''} style="--p:${(d.prog / d.goal).toFixed(3)}"></i>`).join('')}</span>${ICON.down}`;
    $('.lb-daily-list').innerHTML = ds.map((d) =>
      `<div class="lb-ch${d.done ? ' done' : ''}"><span class="lb-ch-txt">${esc(d.text)}</span>` +
      `<span class="lb-ch-r"><em>${d.done ? 'Done' : `+${d.xp} XP`}</em><small>${d.prog} / ${d.goal}</small></span>` +
      `<div class="lb-ch-bar"><i style="transform:scaleX(${(d.prog / d.goal).toFixed(3)})"></i></div></div>`).join('');
    const h = Math.floor(dailyLeftMs() / 3.6e6), m = Math.floor((dailyLeftMs() % 3.6e6) / 6e4);
    $('.lb-daily-left').textContent = `New in ${h}h ${m}m`;
  };

  // ---- the mode, map and options
  function sync(): void {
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
    el.querySelectorAll<HTMLElement>('.mode-card').forEach((b) => {
      const info = MODE_INFO.find((m) => m.id === b.dataset.kind);
      (b.querySelector('.mode-len') as HTMLElement).textContent = info ? modeMinutes(info, c.length) : 'No clock';
    });
    const extra = mode.sizes.length ? ` · ${size} v ${size}` : c.kind === 'ffa' || c.kind === 'ladder' ? ' · 8 players' : '';
    const len = mode.lengths ? (c.length === 'full' ? ' · Full' : ' · Quick') : '';
    sub.textContent = `${mode.name}${len} · ${MAP.name}${extra}`;
    const cm = $('.lb-change-mode');
    cm.textContent = mode.name;
    // long names (Team Deathmatch) step down a size so they fit beside the swap button
    cm.style.fontSize = mode.name.length > 13 ? '12px' : mode.name.length > 9 ? '15px' : '';
    cm.style.letterSpacing = mode.name.length > 13 ? '0.03em' : '';
    $('.lb-change-tag').textContent = mode.tag;
    $('.lb-change-map').textContent = `${MAP.name}${extra}${len}`;
    $('.lb-change-emb').innerHTML = emblem(c.kind);
    $('.lb-change').style.setProperty('--h', String(MODE_HUE[c.kind] ?? 210));
    el.querySelectorAll<HTMLElement>('.lb-mode-ppl').forEach((b) => {
      const m = MODES.find((x) => x.kind === (b.closest('.mode-card') as HTMLElement).dataset.kind)!;
      const n = m.kind === c.kind ? size : m.sizes[m.sizes.length - 1];
      b.textContent = m.sizes.length ? `${n} v ${n}` : m.kind === 'practice' ? 'Solo' : '8 players';
    });
    try { localStorage.setItem(MENU_KEY, JSON.stringify(c)); } catch { /* private mode */ }
  }

  // ---- agents tab
  const syncAgents = () => {
    el.querySelectorAll<HTMLElement>('.lb-agent').forEach((b) => {
      const i = Number(b.dataset.agent);
      b.classList.toggle('on', i === agentLook);
      b.classList.toggle('mine', i === p.agent);
    });
    const info = $('.lb-agent-info');
    info.style.setProperty('--ac', accent(agentLook));
    $('.lb-agent-role').textContent = `${ROLES[agentLook].role}`;
    $('.lb-agent-name').textContent = AGENTS[agentLook].name;
    $('.lb-agent-line').textContent = ROLES[agentLook].line;
    const pick = $('.lb-agent-pick');
    pick.textContent = agentLook === p.agent ? 'Your agent' : `Play as ${AGENTS[agentLook].name}`;
    pick.classList.toggle('mine', agentLook === p.agent);
    // the plate over the front agent follows whoever you're looking at
    const lead = plates[0];
    lead.style.setProperty('--ac', accent(agentLook));
    (lead.querySelector('b') as HTMLElement).textContent = AGENTS[agentLook].name;
    (lead.querySelector('small') as HTMLElement).textContent = agentLook === p.agent ? 'Your agent' : ROLES[agentLook].role;
    info.classList.remove('swap'); void info.offsetWidth; info.classList.add('swap');
  };

  // ---- armory tab
  const maxOf = (f: (g: typeof CATALOG[number]) => number) => Math.max(...CATALOG.map(f));
  const statDefs: [string, (g: typeof CATALOG[number]) => number, string][] = [
    ['Damage', (g) => g.stats.damage * g.stats.pellets, ''],
    ['Fire rate', (g) => g.stats.rpm, ' rpm'],
    ['Magazine', (g) => g.stats.mag, ''],
    ['Range', (g) => g.stats.falloffEnd, ' m'],
    ['Mobility', (g) => g.mobility * 100, '%'],
  ];
  const statMax = statDefs.map(([, f]) => maxOf(f));
  const syncGun = () => {
    const g = CATALOG[gunSel];
    el.querySelectorAll<HTMLElement>('.lb-gun').forEach((b) => b.classList.toggle('on', Number(b.dataset.gun) === gunSel));
    $('.lb-gun-cls-name').textContent = `${CLS[g.cls]} · ${g.price ? g.price.toLocaleString('en') + ' credits' : 'Free sidearm'}`;
    $('.lb-gun-name').textContent = g.name;
    $('.lb-gun-blurb').textContent = g.blurb;
    $('.lb-gun-stats').innerHTML = statDefs.map(([n, f, u], k) => {
      const v = f(g);
      return `<div class="lb-st"><span>${n}</span><i><b style="transform:scaleX(${(v / statMax[k]).toFixed(3)})"></b></i><em>${Math.round(v)}${u}</em></div>`;
    }).join('');
    // which gun the agent holds in the lobby: marked in the list, and the button says so on that gun
    const held = lobbyGun(), here = held === gunSel, show = $<HTMLButtonElement>('.lb-gun-show');
    el.querySelectorAll<HTMLElement>('.lb-gun').forEach((b) => b.classList.toggle('held', Number(b.dataset.gun) === held));
    show.classList.toggle('mine', here);
    show.setAttribute('aria-pressed', String(here));
    (show.querySelector('span') as HTMLElement).textContent = here ? 'In your lobby' : 'Show in lobby';
    const cur = finishOf(gunSel);
    $('.lb-gun-fin').innerHTML = g.finishes.map((f, i) => {
      const col = f.colors as Record<string, number | undefined>;
      const a = hex(col.paintA ?? 0x3a404a), b = hex(col.paintB ?? col.accent ?? 0x7a828c), gl = hex(col.glow ?? col.accent ?? 0xffc94a);
      return `<button class="lb-fin${i === cur ? ' on' : ''}" data-fin="${i}"><i style="background:linear-gradient(135deg, ${a} 0 50%, ${b} 50% 85%, ${gl} 85%)"></i><span>${f.name}</span></button>`;
    }).join('');
    hooks.armory?.(gunSel, cur);
  };

  // ---- career tab
  const syncCareer = () => {
    const l = levelOf(p.xp);
    $('.lb-rank-emblem span').textContent = String(l.level);
    $('.lb-rank-name').textContent = rankOf(l.level);
    ($('.lb-rank-xp i')).style.transform = `scaleX(${l.frac.toFixed(3)})`;
    $('.lb-rank-next').textContent = `${l.into} / ${l.need} XP to level ${l.level + 1}`;
    const kd = p.deaths ? (p.kills / p.deaths).toFixed(2) : p.kills ? String(p.kills) : '–';
    const wr = p.matches ? Math.round((p.wins / p.matches) * 100) + '%' : '–';
    const hs = p.kills ? Math.round((p.heads / p.kills) * 100) + '%' : '–';
    const fav = Object.entries(p.modes).sort((a, b) => b[1].played - a[1].played)[0];
    const favName = fav ? MODES.find((m) => m.kind === fav[0])?.name ?? '–' : '–';
    const tiles: [string, string][] = [['Matches', String(p.matches)], ['Win rate', wr], ['K / D', kd], ['Headshots', hs], ['Best match', p.best ? `${p.best} kills` : '–'], ['Favourite', favName]];
    $('.lb-stats').innerHTML = tiles.map(([k, v], i) => `<div class="lb-tile" style="--i:${i}"><b>${v}</b><small>${k}</small></div>`).join('');
    $('.lb-recent-list').innerHTML = p.recent.length ? p.recent.slice(0, 5).map((r) => {
      const mode = MODES.find((m) => m.kind === r.kind)?.name ?? r.kind, map = MAP_LIST.find((m) => m.id === r.map)?.name ?? r.map;
      const res = r.won > 0 ? 'win' : r.won < 0 ? 'draw' : 'loss';
      return `<div class="lb-rec ${res}"><em>${res === 'win' ? 'Win' : res === 'draw' ? 'Draw' : 'Loss'}</em><b>${esc(mode)}</b><small>${esc(map)}</small><span>${r.k} / ${r.d}</span></div>`;
    }).join('') : '<p class="lb-empty">Play a match and it shows up here.</p>';
  };

  // ---- tabs
  let tab = 'play';
  const bar = $('.lb-tab-bar');
  const moveBar = () => {
    const b = el.querySelector<HTMLElement>(`.lb-tabs button[data-tab="${tab}"]`);
    if (b) { bar.style.width = b.offsetWidth + 'px'; bar.style.transform = `translateX(${b.offsetLeft}px)`; }
  };
  const setTab = (t: string) => {
    if (t === tab) return;
    if (tab === 'agents') { hooks.agentLook?.(p.agent); syncSquad(); }
    tab = t;
    el.dataset.tab = t;
    el.querySelectorAll<HTMLElement>('.lb-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    moveBar();
    if (t === 'agents') { agentLook = p.agent; syncAgents(); }
    if (t === 'armory') syncGun(); else hooks.armory?.(-1, 0);
    if (t === 'career') syncCareer();
    sfx('whoosh');
  };

  const openSheet = (on: boolean) => {
    el.classList.toggle('sheet-on', on);
    $('.lb-sheet').setAttribute('aria-hidden', on ? 'false' : 'true');
    sfx(on ? 'whoosh' : 'tap');
  };

  const openDaily = (on: boolean) => { el.classList.toggle('daily-open', on); $('.lb-ds').setAttribute('aria-expanded', String(on)); if (on) syncDaily(); };

  syncDaily(); sync(); syncSquad();
  setTimeout(() => { void prefetchMaps(MAP.id); }, 2500);
  document.body.appendChild(el);
  showing('lobby', true);
  requestAnimationFrame(moveBar);
  if (frost) placeFrost(el);
  live = { sync: () => { if (tab !== 'agents') syncSquad(); }, close: () => close(), el, plates, party: $('.lb-party'), daily: $('.lb-daily'), launch: $('.lb-launch'), gunView: $('.lb-gun-view'), tab: () => tab, gun: () => c.primary };
  let done = false;
  const close = () => {
    el.remove(); showing('lobby', false);
    if (live?.el === el) live = null;
    hooks.armory?.(-1, 0);
  };

  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const act = t.closest('[data-a]') as HTMLElement | null;
    if (act) {
      e.preventDefault(); sfx('tap');
      if (act.dataset.a === 'daily') openDaily(!el.classList.contains('daily-open'));
      if (act.dataset.a === 'settings') hooks.settings?.();
      if (act.dataset.a === 'controls') hooks.controls?.();
      if (act.dataset.a === 'friends' && hooks.friends && !done) { done = true; close(); hooks.friends(); }
      return;
    }
    // a tap anywhere else puts the day's list away
    if (el.classList.contains('daily-open') && !t.closest('.lb-daily')) openDaily(false);
    const tb = t.closest('.lb-tabs button') as HTMLElement | null;
    if (tb) { e.preventDefault(); setTab(tb.dataset.tab!); return; }
    // in a room the match is chosen on the room's own screen
    if (t.closest('.lb-change')) { e.preventDefault(); if (party) { if (!done && hooks.friends) { done = true; close(); hooks.friends(); } } else openSheet(true); return; }
    if (t.closest('.lb-done, .lb-sheet-x')) { e.preventDefault(); openSheet(false); return; }
    if (t.classList.contains('lb-sheet')) { e.preventDefault(); openSheet(false); return; }

    // agents
    const ag = t.closest('.lb-agent') as HTMLElement | null;
    if (ag) { e.preventDefault(); sfx('select'); agentLook = Number(ag.dataset.agent); syncAgents(); hooks.agentLook?.(agentLook); return; }
    if (t.closest('.lb-agent-pick')) {
      e.preventDefault();
      if (agentLook !== p.agent) { sfx('confirm'); setAgent(agentLook); syncAgents(); syncSquad(); hooks.agent?.(agentLook); }
      return;
    }
    // armory
    const gb = t.closest('.lb-gun') as HTMLElement | null;
    if (gb) { e.preventDefault(); sfx('select'); gunSel = Number(gb.dataset.gun); syncGun(); return; }
    const fb = t.closest('.lb-fin') as HTMLElement | null;
    if (fb) { e.preventDefault(); sfx('tap'); pickFinish(gunSel, Number(fb.dataset.fin)); syncGun(); hooks.finish?.(); return; }
    if (t.closest('.lb-gun-show')) {
      e.preventDefault();
      if (lobbyGun() !== gunSel) { sfx('confirm'); pickLobby(gunSel); syncGun(); hooks.lobbyGun?.(); }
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
    if (gun) { e.preventDefault(); sfx('tap'); c.primary = Number(gun.dataset.gun); sync(); hooks.lobbyGun?.(); return; }
    if (!t.closest('.play') || done) return;
    e.preventDefault();
    if (party && !party.hosting) return;
    done = true;
    launchFx(sub.textContent ?? '');
    const together = party;
    close();
    if (together) hooks.startParty?.(); else onStart({ ...c });
  });
  return el;
}

/** A short gold flash and the match line as the lobby gives way to the match (the start itself isn't held up). */
function launchFx(line: string): void {
  const fx = document.createElement('div');
  fx.className = 'lb-launchfx';
  fx.innerHTML = `<i class="lb-lf-flash"></i><div class="lb-lf-band"><small>Deploying</small><b>${esc(line)}</b><span>${ticks(12)}</span></div>`;
  document.body.appendChild(fx);
  setTimeout(() => fx.remove(), 1300);
}
