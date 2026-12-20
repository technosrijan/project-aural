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

// a round: tip, a groove at the case mouth, and the rim, with a light edge down one side
const bullet = svg(
  `<path ${F} d="M12 1.4c2.7 2.3 3.8 5.1 3.8 7.8v1.2H8.2V9.2c0-2.7 1.1-5.5 3.8-7.8z"/>` +
  `<path ${F} d="M8.2 11.6h7.6v6.6H8.2z" opacity="0.92"/>` +
  `<rect ${F} x="7.4" y="19.2" width="9.2" height="3.2" rx="0.6"/>` +
  `<path fill="#000" opacity="0.25" d="M13.6 3.2c1.2 1.6 1.7 3.6 1.7 5.6v1.2h-1.4V8.6c0-1.9-.1-3.7-.3-5.4z"/>`);

export const CONTROL_ICONS: Record<string, string> = {
  fire: bullet,
  fireLeft: bullet,
  ads: svg(
    `<circle ${S} cx="12" cy="12" r="7.6"/>` +
    `<path ${S} d="M12 1.6v5M12 17.4v5M1.6 12h5M17.4 12h5"/>` +
    `<circle ${F} cx="12" cy="12" r="1.6"/>`),
  jump: svg(`<path ${S} stroke-width="2.6" d="M5.5 12.5 12 6l6.5 6.5M5.5 19 12 12.5l6.5 6.5"/>`),
  crouch: svg(`<path ${S} stroke-width="2.6" d="M5.5 5 12 11.5 18.5 5M5.5 11.5 12 18l6.5-6.5"/>`),
  // a figure leaning past a wall edge, toward the side it peeks
  leanL: svg(`<path ${S} d="M19 3v18"/><circle ${F} cx="8.4" cy="6.6" r="2.4"/><path ${S} stroke-width="2.4" d="M15.5 21 10.6 10.4"/><path ${S} d="M4.5 13.5 2.4 11.4 4.5 9.3"/>`),
  leanR: svg(`<path ${S} d="M5 3v18"/><circle ${F} cx="15.6" cy="6.6" r="2.4"/><path ${S} stroke-width="2.4" d="M8.5 21l4.9-10.6"/><path ${S} d="M19.5 13.5l2.1-2.1-2.1-2.1"/>`),
  // a magazine inside a turning arrow
  reload: svg(
    `<path ${S} d="M20 12.6A8 8 0 1 1 17.4 6.2"/>` +
    `<path ${F} d="M21.2 2.6v6.8h-6.8z"/>` +
    `<path ${F} d="M10 8.2h4.4l-.4 3.2.8 4.4H9.6l.8-4.4z"/>`),
  // two guns, one over the other, with the arrows between them
  swap: svg(
    `<path ${F} d="M3 5.2h11.6l1.2-1.2h4.6v2.6H15.6l-.8 1H9.8l-1 2.6H6.4l.8-2.6H3z"/>` +
    `<path ${F} d="M21 18.8H9.4l-1.2 1.2H3.6v-2.6h4.8l.8-1h5l1-2.6h2.4l-.8 2.6H21z"/>` +
    `<path ${S} stroke-width="1.8" d="M18 9.4v4.2M6 14.6v-4.2"/>`),
  // a smoke canister with its cloud rising
  ability: svg(
    `<path ${F} d="M9.4 12.4a3.6 3.6 0 0 1-.3-7.2 4.8 4.8 0 0 1 9.2-1 4.2 4.2 0 0 1 1 8.2z" opacity="0.9"/>` +
    `<rect ${F} x="4.4" y="13.2" width="6.2" height="8.6" rx="1.4"/>` +
    `<rect fill="#000" opacity="0.3" x="4.4" y="15.4" width="6.2" height="1.4"/>` +
    `<rect ${F} x="5.8" y="11.4" width="3.4" height="1.6" rx="0.4"/>`),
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
