/**
 * Control icons: our own drawings, solid shapes with cut corners like the button plates and the guns'
 * marks. One 48-unit grid, limbs 5.4 thick, gaps 2.4, each drawing about 44 across so all weigh the
 * same on the eye. Everything is currentColor, so a button's looks (pressed, on, empty) carry over.
 */
const P = (d: string, x = '') => `<path fill="currentColor"${x && ' ' + x} d="${d}"/>`;
const LIMB = 5.4;
const L = (w: number, d: string) => `<path fill="none" stroke="currentColor" stroke-width="${w}" stroke-miterlimit="3" d="${d}"/>`;
const HEAD = 4.9;
const C = (x: number, y: number, r: number) => `<circle fill="currentColor" cx="${x}" cy="${y}" r="${r}"/>`;
/** x and y put the drawing's own middle in the middle of the button */
const icon = (body: string, x = 0, y = 0) =>
  `<svg viewBox="0 0 48 48" aria-hidden="true">${x || y ? `<g transform="translate(${x} ${y})">${body}</g>` : body}</svg>`;
const mirror = (body: string) => `<g transform="matrix(-1 0 0 1 48 0)">${body}</g>`;

/** Six square teeth around a six-sided hole. */
function gear(): string {
  const at = (a: number, r: number) => `${(24 + Math.sin(a) * r).toFixed(1)} ${(24 - Math.cos(a) * r).toFixed(1)}`;
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pts.push(at(a - 0.39, 15.6), at(a - 0.27, 22.5), at(a + 0.27, 22.5), at(a + 0.39, 15.6));
  }
  return P(`M${pts.join('L')}ZM24 16.4L30.6 20.2V27.8L24 31.6L17.4 27.8V20.2Z`, 'fill-rule="evenodd"');
}

// a rifle round, nose, case and rim, pointing up at the crosshair from either side
const round = '<g transform="rotate(38 24 24)">' +
  P('M24 .5C27.7 4.6 29.3 9.6 29.3 14.6H18.7C18.7 9.6 20.3 4.6 24 .5Z') +
  P('M18.4 17H29.6V20.4L32.4 25V39.2H15.6V25L18.4 20.4Z') +
  P('M15.6 41.8H32.4V45L30.6 47H17.4L15.6 45Z') + '</g>';
// the wall, and someone leaning out past it
const peek = P('M34 2H45V46H34Z') + C(11.6, 8.8, 5.8) + P('M6.4 21.6L16.4 15.8L31 28.6V46H21.6L18.4 32.6L10.4 34.8Z');

export const CONTROL_ICONS: Record<string, string> = {
  fire: icon(round, 2, -1.4),
  fireLeft: icon(mirror(round), -2, -1.4),
  // looking through a scope: three posts coming in from the rim, open at the top, and a dot to put on them
  ads: icon(L(5, 'M24 4.2A19.8 19.8 0 1 1 23.99 4.2Z') + P('M5 21.7H15.4V26.3H5Z') + P('M43 21.7H32.6V26.3H43Z') + P('M21.7 43V32.6H26.3V43Z') + C(24, 24, 3)),
  jump: icon(P('M24 3.4L43.4 22.8L38.6 27.6L24 13L9.4 27.6L4.6 22.8Z') + P('M24 20.4L43.4 39.8L38.6 44.6L24 30L9.4 44.6L4.6 39.8Z')),
  // down on one knee, gun up
  crouch: icon(C(24.5, 9, HEAD) + L(8, 'M22.6 15.6L17 31') + L(LIMB, 'M22 19.6L29.6 23.4H33') + P('M29 17.2H46V21H40V24.6H35V21H29Z') +
    L(LIMB, 'M16.5 30.4H31.6V45.4') + L(LIMB, 'M17.5 30L21.4 42.7H6'), -0.7, -1.6),
  leanL: icon(peek, -1.4),
  leanR: icon(mirror(peek), 1.4),
  // a magazine going up into the gun
  reload: icon(P('M10 5.2C13 2.8 17 2 21 2H35.4V8.4H21C17 8.4 13 7.6 10 5.2Z') +
    P('M18.4 11H35.4C35.4 24 32 35.4 25.6 46.4L9 38.8C15 29.6 18.4 20.6 18.4 11ZM21 16.4C20.8 18 20.5 19.4 20.2 20.8L31.4 23.2C31.7 21.8 31.9 20.2 32 18.8ZM18.8 25.6C18.3 27 17.7 28.4 17.1 29.8L28.2 34C28.8 32.5 29.3 31 29.7 29.4Z', 'fill-rule="evenodd"') +
    P('M40.4 23.6L47.8 33.4H43.2V46.4H37.6V33.4H33Z'), -4.2, -0.2),
  // a gun over two arrows; the gun it would bring up takes the first one's place (.own, play.css)
  swap: icon(P('M4 5H7L8.5 3.5H11L12 5H43V13.5H29.5L28.5 18.5H20L17 26H6L9.5 14.5L4 12.5ZM21.5 13.5L20.8 16H26L26.6 13.5Z', 'class="own" fill-rule="evenodd"') +
    P('M2 38.2H46V34.6L35 27.8V34.6H2ZM46 40.6H2V44.2L13 48V44.2H46Z'), 0, -1.8),
  // a smoke canister, tipped over and pouring
  ability: icon(P('M16.4 13.6A7.4 7.4 0 0 1 19.6 1.6A9.6 9.6 0 0 1 34.6 1.6A7.8 7.8 0 0 1 45.6 11A7.4 7.4 0 0 1 40.4 23.6A8 8 0 0 1 30.4 23.4L27.6 17.8L20.4 14.6Z') +
    '<g transform="rotate(24 16 34)">' + P('M12.4 13.6H25L29.6 18.2V34H26.4V19.6L23.6 16.8V18.6H12.4Z') + P('M7 23.4L9.4 21H21.4L23.8 23.4V27.6H7Z') +
    P('M7 30.2H23.8V39.4H7Z') + P('M7 42H23.8V44.6L21.4 47H9.4L7 44.6Z') + '</g>', -1.6, 1),
  walk: icon(C(26, 6, HEAD) + L(7.4, 'M24.6 13L22.8 28') + L(LIMB, 'M23.4 15.6L32 22.4L38.6 21') + L(LIMB, 'M24 15.2L14.6 19.6L12.4 28.4') +
    L(LIMB, 'M22.4 26L30.8 34.4L32.8 46.6') + L(LIMB, 'M22.8 26L18 36.6L7.6 43'), 0.9, -0.8),
  settings: icon(gear()),
  debug: icon(P('M5 30L8 27H15V44H5Z') + P('M19 20L22 17H29V44H19Z') + P('M33 9L36 6H43V44H33Z'), 0, -1),
};
