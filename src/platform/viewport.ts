/**
 * Landscape on a phone held upright. A home-screen web app on iPhone can't lock its
 * orientation (the manifest's is ignored and screen.orientation.lock() isn't there), so
 * when a touch phone shows the game in portrait (held upright, or rotation lock on) the
 * whole page is turned a quarter turn clockwise: the game lays out and draws as landscape,
 * with the Dynamic Island on the left, and you hold the phone sideways as usual.
 *
 * Everything that measures the screen goes through here: vw()/vh() are the game's landscape
 * size, toGame() turns a touch point into game coordinates, rectOf() an element's box.
 */
let rot = false;

const coarse = () => (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || !!(window as any).__forceRotate;

/** True while the page is turned (a touch phone in portrait). */
export function rotated(): boolean { return rot; }

/** Re-checks the orientation; call on resize. Returns true when it changed. */
export function updateViewport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const want = coarse() && window.innerHeight > window.innerWidth && !(window as any).__noRotate;
  const root = document.documentElement;
  root.style.setProperty('--rw', `${window.innerWidth}px`);
  root.style.setProperty('--rh', `${window.innerHeight}px`);
  if (want === rot) return false;
  rot = want;
  root.classList.toggle('rot', rot);
  return true;
}

/** The game's width and height in CSS px (landscape when turned). */
export function vw(): number { return typeof window === 'undefined' ? 1280 : rot ? window.innerHeight : window.innerWidth; }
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

updateViewport();
