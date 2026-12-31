/**
 * Aural's mark: the A's two legs, cut by a sound pulse that runs through them as the bar.
 * The same drawing is inlined in index.html for the loading screen, so it paints before any script.
 */
const PULSE_POINTS = '36,326 192,326 212,300 232,358 256,262 280,384 300,308 316,326 476,326';

/** The mark inline: the legs, and the pulse over them in a picture of its own, so it can beat. */
export function logoMark(): string {
  return `<span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 512 512">` +
    `<defs><linearGradient id="lm-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#c9d3de"/></linearGradient>` +
    `<mask id="lm-m"><rect width="512" height="512" fill="#fff"/><polyline points="${PULSE_POINTS}" fill="none" stroke="#000" stroke-width="32" stroke-miterlimit="8"/></mask></defs>` +
    `<path class="lm-legs" d="M256 80 L420 432 L352 432 L256 224 L160 432 L92 432 Z" fill="url(#lm-g)" mask="url(#lm-m)"/></svg>` +
    `<svg class="lm-beat" viewBox="0 0 512 512"><polyline class="lm-pulse" points="${PULSE_POINTS}" fill="none" stroke="#ff4d5a" stroke-width="14" stroke-miterlimit="8"/></svg></span>`;
}
