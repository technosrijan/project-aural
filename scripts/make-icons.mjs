// Renders the app icons from the logo (src/ui/logo.ts) on the menu's ink.
// Needs resvg, which the game itself doesn't: npm i --no-save @resvg/resvg-js && node scripts/make-icons.mjs
import { writeFileSync, readFileSync } from 'node:fs';
const { Resvg } = await import('@resvg/resvg-js');

const pulse = readFileSync('src/ui/logo.ts', 'utf8').match(/PULSE_POINTS = '([^']+)'/)[1];
// the mark sits a little smaller than full bleed so a rounded or masked icon keeps the pulse's ends
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs><radialGradient id="bg" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#18202f"/><stop offset="1" stop-color="#06080c"/></radialGradient>
<linearGradient id="leg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#c9d3de"/></linearGradient>
<filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<mask id="cut"><rect width="512" height="512" fill="#fff"/><polyline points="${pulse}" fill="none" stroke="#000" stroke-width="32" stroke-miterlimit="8"/></mask></defs>
<rect width="512" height="512" fill="url(#bg)"/>
<g transform="translate(256 262) scale(0.84) translate(-256 -256)">
<path d="M256 80 L420 432 L352 432 L256 224 L160 432 L92 432 Z" fill="url(#leg)" mask="url(#cut)"/>
<polyline points="${pulse}" fill="none" stroke="#ff4d5a" stroke-width="14" stroke-miterlimit="8" filter="url(#glow)"/></g></svg>`;
const png = (w) => new Resvg(svg, { fitTo: { mode: 'width', value: w } }).render().asPng();
writeFileSync('public/icons/icon-192.png', png(192));
writeFileSync('public/icons/icon-512.png', png(512));
writeFileSync('public/icons/apple-touch-icon.png', png(180));
console.log('icons written');
