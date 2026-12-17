/**
 * Control icons: 24x24 SVG glyphs drawn in currentColor, so a button's colour
 * states (pressed, on, fire red) carry over. Filled shapes read better than
 * thin strokes at thumb size on a phone.
 */
const svg = (body: string, extra = '') =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}>${body}</svg>`;
const S = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor"';

function gear(): string {
  // 8-tooth gear as one path, hole cut with evenodd
  const pts: string[] = [];
  const teeth = 8, rOut = 10, rIn = 7.6;
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2 - Math.PI / 2 + Math.PI / (teeth * 4);
    const r = (i % 4 === 0 || i % 4 === 1) ? rOut : rIn;
    pts.push(`${(12 + Math.cos(a) * r).toFixed(2)} ${(12 + Math.sin(a) * r).toFixed(2)}`);
  }
  const hole = 'M15.2 12a3.2 3.2 0 1 0-6.4 0 3.2 3.2 0 1 0 6.4 0z';
  return svg(`<path ${F} fill-rule="evenodd" d="M${pts.join('L')}Z${hole}"/>`);
}

const bullet = svg(
  `<path ${F} d="M12 1.8c2.6 2.3 3.6 5 3.6 7.6v8.2H8.4V9.4c0-2.6 1-5.3 3.6-7.6z"/>` +
  `<rect ${F} x="7.6" y="18.8" width="8.8" height="3.4" rx="0.8"/>`);

export const CONTROL_ICONS: Record<string, string> = {
  fire: bullet,
  fireLeft: bullet,
  ads: svg(
    `<circle ${S} cx="12" cy="12" r="7.6"/>` +
    `<path ${S} d="M12 1.6v5M12 17.4v5M1.6 12h5M17.4 12h5"/>` +
    `<circle ${F} cx="12" cy="12" r="1.6"/>`),
  jump: svg(`<path ${S} stroke-width="2.6" d="M5.5 12.5 12 6l6.5 6.5M5.5 19 12 12.5l6.5 6.5"/>`),
  crouch: svg(`<path ${S} stroke-width="2.6" d="M5.5 5 12 11.5 18.5 5M5.5 11.5 12 18l6.5-6.5"/>`),
  reload: svg(
    `<path ${S} d="M19.2 13.2A7.4 7.4 0 1 1 17 6.6"/>` +
    `<path ${F} d="M20.6 2.8v6.6H14z"/>`),
  swap: svg(
    `<path ${S} d="M3.5 8h15"/><path ${F} d="M21 8l-5.2-4v8z"/>` +
    `<path ${S} d="M20.5 16h-15"/><path ${F} d="M3 16l5.2-4v8z"/>`),
  ability: svg(
    `<path ${F} d="M6.2 18.6a4.2 4.2 0 0 1-.4-8.4 5.6 5.6 0 0 1 10.8-1.4 4.9 4.9 0 0 1 1.2 9.8z"/>` +
    `<circle ${F} cx="5" cy="21.2" r="1.3" opacity="0.7"/><circle ${F} cx="10" cy="21.6" r="1" opacity="0.55"/>`),
  walk: svg(
    `<ellipse ${F} cx="8.2" cy="8.4" rx="2.6" ry="4.2" transform="rotate(-12 8.2 8.4)"/>` +
    `<ellipse ${F} cx="7.6" cy="15" rx="1.8" ry="1.6"/>` +
    `<ellipse ${F} cx="15.8" cy="11.4" rx="2.6" ry="4.2" transform="rotate(12 15.8 11.4)"/>` +
    `<ellipse ${F} cx="16.4" cy="18" rx="1.8" ry="1.6"/>`),
  settings: gear(),
  debug: svg(
    `<rect ${F} x="3.5" y="12" width="4" height="8.5" rx="1"/>` +
    `<rect ${F} x="10" y="6.5" width="4" height="14" rx="1"/>` +
    `<rect ${F} x="16.5" y="3.5" width="4" height="17" rx="1"/>`),
};
