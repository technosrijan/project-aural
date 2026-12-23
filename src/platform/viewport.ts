/**
 * Landscape on iPhone. A home-screen web app can't lock its orientation (the manifest's is
 * ignored and screen.orientation.lock() isn't there). Held upright, the game asks you to turn
 * the phone (html.portrait shows that screen). Its "Play anyway" is for rotation lock: then the
 * whole page is turned a quarter turn clockwise, the game lays out and draws as landscape with
 * the Dynamic Island on the left, and you hold the phone sideways as usual (html.rot).
 *
 * Everything that measures the screen goes through here: vw()/vh() are the game's landscape
 * size, toGame() turns a touch point into game coordinates, rectOf() an element's box.
 */
// the page's first script (index.html) has already shown the turn screen, or turned the page, if the phone was upright
// then: start from what is on the page, or a phone turned while the game loads would never be seen to have turned
const first = typeof document === 'undefined' ? null : document.documentElement.classList;
let rot = !!first?.contains('rot');
let portrait = !!first?.contains('portrait');
/** the game's height in CSS px while turned (the phone's long side) */
let longSide = 0;

const coarse = () => (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || !!(window as any).__forceRotate || !!(window as any).__forceCoarse;
const TURN_KEY = 'aural.playTurned';
const turnedWanted = (): boolean => {
  if ((window as any).__forceRotate) return true;
  try { return localStorage.getItem(TURN_KEY) === '1'; } catch { return false; }
};
const standalone = (): boolean =>
  !!(navigator as any).standalone || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);

/** True while the page is turned (Play anyway on a phone held upright). */
export function rotated(): boolean { return rot; }

/**
 * "Play anyway" on the turn-sideways screen: play turned on a phone held upright, for anyone
 * who keeps rotation lock on. Remembered until the phone is next seen in real landscape.
 */
export function playTurned(): void {
  try { localStorage.setItem(TURN_KEY, '1'); } catch { /* private mode: this session only */ }
  (window as any).__turnedSession = true;
  window.dispatchEvent(new Event('resize'));
}

/** Mid-match the turn-sideways screen waits this long, so a quick tilt doesn't throw it up. */
let promptDelay = 0;
let promptTimer = 0;
export function setPromptDelay(ms: number): void { promptDelay = ms; }

/** Re-checks the orientation; call on resize. Returns true when it changed. */
export function updateViewport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const W = window.innerWidth, H = window.innerHeight;
  const upright = coarse() && H > W && !(window as any).__noRotate;
  // seen in real landscape: rotation lock is off, so next time upright shows the prompt again
  if (coarse() && W > H) { try { localStorage.removeItem(TURN_KEY); } catch { /* */ } (window as any).__turnedSession = false; }
  const want = upright && (turnedWanted() || !!(window as any).__turnedSession);
  // a home-screen app on iPhone can report a height short of the status bar while upright;
  // the turned game must reach the bottom of the glass, so take the screen's long side there
  longSide = want && standalone() && screen.height > H ? screen.height : H;
  const root = document.documentElement;
  root.style.setProperty('--rw', `${W}px`);
  root.style.setProperty('--rh', `${longSide}px`);
  const wantPrompt = upright && !want;
  // a quick tilt and back mid-match must not leave the screen waiting to come up in landscape
  if (!wantPrompt) { clearTimeout(promptTimer); promptTimer = 0; }
  if (wantPrompt !== portrait) {
    if (wantPrompt && promptDelay > 0) {
      if (!promptTimer) promptTimer = window.setTimeout(() => { promptTimer = 0; portrait = true; root.classList.add('portrait'); }, promptDelay);
    } else { portrait = wantPrompt; root.classList.toggle('portrait', wantPrompt); }
  }
  if (want === rot) return false;
  rot = want;
  root.classList.toggle('rot', rot);
  return true;
}

/** The game's width and height in CSS px (landscape when turned). */
export function vw(): number { return typeof window === 'undefined' ? 1280 : rot ? longSide : window.innerWidth; }
export function vh(): number { return typeof window === 'undefined' ? 720 : rot ? window.innerWidth : window.innerHeight; }

/** A point on the glass (clientX, clientY) in game coordinates. */
export function toGame(x: number, y: number, out: { x: number; y: number }): { x: number; y: number } {
  if (rot) { out.x = y; out.y = window.innerWidth - x; } else { out.x = x; out.y = y; }
  return out;
}

/** A screen movement (dx, dy on the glass) as a movement in the game. */
export function deltaToGame(dx: number, dy: number, out: { x: number; y: number }): { x: number; y: number } {
  if (rot) { out.x = dy; out.y = -dx; } else { out.x = dx; out.y = dy; }
  return out;
}

export interface GameRect { left: number; top: number; right: number; bottom: number; width: number; height: number }
/** An element's box in game coordinates (getBoundingClientRect, turned back). */
export function rectOf(el: Element): GameRect {
  const r = el.getBoundingClientRect();
  if (!rot) return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  const W = window.innerWidth;
  return { left: r.top, top: W - r.right, right: r.bottom, bottom: W - r.left, width: r.height, height: r.width };
}

/** The landscape angle the gyro should assume: turned pages are held as landscape with the island left. */
export function gameAngle(real: number): number { return rot ? 90 : real; }

/**
 * Watches the phone from the moment this loads. iOS can still give the old size for a moment after a turn, with no
 * second word when it corrects itself, so the size is looked at again a few times; a change goes round as a resize.
 */
function watch(): void {
  const early = (window as any).__turn as (() => void) | undefined;
  if (early) window.removeEventListener('resize', early);
  updateViewport();
  let W = window.innerWidth, H = window.innerHeight;
  const look = () => {
    const was = document.documentElement.className;
    updateViewport();
    if (window.innerWidth === W && window.innerHeight === H && document.documentElement.className === was) return;
    W = window.innerWidth; H = window.innerHeight;
    window.dispatchEvent(new Event('resize'));
  };
  const again = () => { for (const ms of [60, 200, 450, 900]) setTimeout(look, ms); };
  window.addEventListener('resize', () => { W = window.innerWidth; H = window.innerHeight; updateViewport(); });
  window.addEventListener('orientationchange', again);
  window.addEventListener('pageshow', again);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); });
  if (typeof matchMedia === 'function') matchMedia('(orientation: portrait)').addEventListener?.('change', again);
  again();
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') watch();
