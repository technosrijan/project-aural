/**
 * Aural's mark: the A's two legs, cut by a sound pulse that runs through them as the bar.
 * The same drawing is inlined in index.html for the loading screen, so it paints before any script.
 */
export const PULSE_POINTS = '36,326 192,326 212,300 232,358 256,262 280,384 300,308 316,326 476,326';

let n = 0;
/** The mark as an inline SVG. Each call gets its own mask id, so several can share a page. */
export function logoMark(cls = 'logo-mark'): string {
  const id = `lm${n++}`;
  return `<svg class="${cls}" viewBox="0 0 512 512" aria-hidden="true">` +
    `<defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#c9d3de"/></linearGradient>` +
    `<mask id="${id}m"><rect width="512" height="512" fill="#fff"/><polyline points="${PULSE_POINTS}" fill="none" stroke="#000" stroke-width="32" stroke-miterlimit="8"/></mask></defs>` +
    `<path class="lm-legs" d="M256 80 L420 432 L352 432 L256 224 L160 432 L92 432 Z" fill="url(#${id}g)" mask="url(#${id}m)"/>` +
    `<polyline class="lm-pulse" points="${PULSE_POINTS}" fill="none" stroke="#ff4d5a" stroke-width="14" stroke-miterlimit="8"/></svg>`;
}
