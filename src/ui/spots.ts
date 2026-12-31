import { rectOf, vh, vw, type GameRect } from '../platform/viewport';
import { playRect, type SafeRect } from '../platform/device';

/** something on the screen: a box, or a circle (round) that only fills its middle */
export interface Spot extends GameRect { round?: boolean }

const SR: SafeRect = { left: 0, top: 0, width: 1, height: 1 };

/** everything on screen matching the selector that takes up room (a fire button with the ammo ring drawn round it) */
export function taken(selector: string): Spot[] {
  const out: Spot[] = [];
  document.querySelectorAll<HTMLElement>(selector).forEach((e) => {
    const r: Spot = rectOf(e), c = getComputedStyle(e);
    if (r.width <= 0 || r.height <= 0 || c.visibility === 'hidden') return;
    r.round = c.borderTopLeftRadius === '50%';
    if (e.dataset.id === 'fire' || e.dataset.id === 'fireLeft') { r.left -= RING; r.top -= RING; r.right += RING; r.bottom += RING; r.width += RING * 2; r.height += RING * 2; }
    out.push(r);
  });
  return out;
}
/** how far the ammo ring stands out from a fire button (play.css, .ring::before) */
const RING = 6;

/** The clear space between two things on the screen in px, corners of circles counted as free; negative where they overlap. */
export function clear(x: number, y: number, w: number, h: number, round: boolean, r: Spot): number {
  const a = round ? w / 2 : 0, b = r.round ? r.width / 2 : 0;
  const dx = Math.max(x + a - (r.right - b), r.left + b - (x + w - a)), dy = Math.max(y + (round ? h / 2 : 0) - (r.bottom - (r.round ? r.height / 2 : 0)), r.top + (r.round ? r.height / 2 : 0) - (y + h - (round ? h / 2 : 0)));
  return (dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy)) - a - b;
}
const room = (x: number, y: number, w: number, h: number, round: boolean, obs: readonly Spot[]) => {
  let m = Infinity;
  for (const r of obs) { const d = clear(x, y, w, h, round, r); if (d < m) m = d; }
  return m;
};

/**
 * The clearest place for a readout of this size on one side of the top half, so it keeps off the buttons
 * wherever the player has put them: its home if that is free, else the nearest spot with `gap` px round it,
 * else the one with the most room. room: the clear space it got.
 */
export function freeSpot(w: number, h: number, side: 'left' | 'right', homeInset: number, obs: readonly Spot[], gap = 12, round = false): { x: number; y: number; room: number } {
  const s = playRect(SR), key = [w, h, side, homeInset, gap, round, vw(), vh(), s.left, s.top, s.width, s.height, ...obs.map((o) => `${o.left.toFixed(1)} ${o.top.toFixed(1)} ${o.width.toFixed(1)} ${o.height.toFixed(1)}${o.round ? 'o' : ''}`)].join();
  // asked every couple of seconds in a match, and the buttons hardly ever move: the search itself is a few milliseconds
  let was = found.get(key);
  if (!was) { if (found.size > 23) found.clear(); found.set(key, was = search(w, h, side, homeInset, obs, gap, round)); }
  return was;
}
const found = new Map<string, { x: number; y: number; room: number }>();
function search(w: number, h: number, side: 'left' | 'right', homeInset: number, obs: readonly Spot[], gap: number, round: boolean): { x: number; y: number; room: number } {
  const s = playRect(SR), W = vw(), H = vh(), y0 = s.top + 4;
  const lo = side === 'left' ? s.left + 4 : Math.min(W * 0.6, s.left + s.width - 4 - w), hi = side === 'left' ? Math.max(lo, W * 0.38 - w) : s.left + s.width - 4 - w;
  const home = side === 'left' ? s.left + homeInset : s.left + s.width - homeInset - w;
  let best = Infinity, bx = home, by = y0, br = room(home, y0, w, h, round, obs);
  if (br >= gap) return { x: home, y: y0, room: br };
  for (let y = y0; y <= Math.max(y0, H * 0.54 - h); y += 4) for (let x = lo; x <= hi + 0.5; x += 4) {
    const m = room(x, y, w, h, round, obs);
    const score = (m < gap ? 1e5 + (gap - m) * 1e3 : 0) + (y - y0) * 2 + Math.abs(x - home) * 0.4;
    if (score < best) { best = score; bx = x; by = y; br = m; }
  }
  return { x: bx, y: by, room: br };
}

/** The nearest clear place to a point, for a button that comes and goes beside the player's own (centre given, corner returned). */
export function freeNear(w: number, h: number, cx: number, cy: number, obs: readonly Spot[], gap = 6): { x: number; y: number } {
  const s = playRect(SR), x1 = s.left + s.width - 4 - w, y1 = s.top + s.height - 4 - h;
  let best = Infinity, bx = cx - w / 2, by = cy - h / 2;
  for (let y = s.top + s.height * 0.3; y <= y1; y += 6) for (let x = vw() * 0.54; x <= x1; x += 6) {
    const m = room(x, y, w, h, false, obs);
    const score = (m < gap ? 1e4 + (gap - m) * 100 : 0) + Math.hypot(x + w / 2 - cx, y + h / 2 - cy);
    if (score < best) { best = score; bx = x; by = y; }
  }
  return { x: bx, y: by };
}
