import { rectOf, vh, vw, type GameRect } from '../platform/viewport';
import { playRect, type SafeRect } from '../platform/device';

const SR: SafeRect = { left: 0, top: 0, width: 1, height: 1 };

/** everything on screen matching the selector that takes up room */
export function taken(selector: string): GameRect[] {
  const out: GameRect[] = [];
  document.querySelectorAll<HTMLElement>(selector).forEach((e) => {
    const r = rectOf(e);
    if (r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden') out.push(r);
  });
  return out;
}

/**
 * The clearest place for a readout of this size on one side of the top half, so it keeps off the buttons
 * wherever the player has put them: its home if that is free, else the nearest free spot, else the one
 * that covers the least.
 */
export function freeSpot(w: number, h: number, side: 'left' | 'right', homeInset: number, obs: readonly GameRect[], gap = 12): { x: number; y: number } {
  const s = playRect(SR), W = vw(), H = vh(), y0 = s.top + 4;
  const lo = side === 'left' ? s.left + 4 : Math.min(W * 0.6, s.left + s.width - 4 - w), hi = side === 'left' ? Math.max(lo, W * 0.38 - w) : s.left + s.width - 4 - w;
  const home = side === 'left' ? s.left + homeInset : s.left + s.width - homeInset - w;
  const cover = (x: number, y: number, g: number) => {
    let o = 0;
    for (const r of obs) {
      const a = Math.min(x + w, r.right + g) - Math.max(x, r.left - g), b = Math.min(y + h, r.bottom + g) - Math.max(y, r.top - g);
      if (a > 0 && b > 0) o += a * b;
    }
    return o;
  };
  if (cover(home, y0, gap) <= 0) return { x: home, y: y0 };
  let best = Infinity, bx = home, by = y0;
  for (let y = y0; y <= Math.max(y0, H * 0.5 - h); y += 8) for (let x = lo; x <= hi + 0.5; x += 6) {
    const o = cover(x, y, gap), o2 = o > 0 ? cover(x, y, 3) : 0;
    const score = (o > 0 ? 1e5 : 0) + (o2 > 0 ? 1e6 + o2 * 10 : 0) + (y - y0) * 2 + Math.abs(x - home);
    if (score < best) { best = score; bx = x; by = y; }
  }
  return { x: bx, y: by };
}
