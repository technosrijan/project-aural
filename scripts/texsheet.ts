import { paintAll, TEX, LAYER_COUNT } from '../src/world/tex';
import { writePng } from './png';
const t0 = performance.now();
const all = paintAll();
console.log('painted in', Math.round(performance.now() - t0), 'ms');
// 4 x 4 sheet of 256 px tiles, alpha shown over a checker
const T = 256, cols = 4, rows = Math.ceil(LAYER_COUNT / cols);
const out = new Uint8Array(T * cols * T * rows * 3);
for (let l = 0; l < LAYER_COUNT; l++) {
  const ox = (l % cols) * T, oy = Math.floor(l / cols) * T;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    // v up: flip rows so the picture is upright
    const sx = x * 2, sy = (T - 1 - y) * 2;
    const i = (l * TEX * TEX + sy * TEX + sx) * 4;
    const a = [0, 3, 16, 17, 18, 19, 20, 21, 22, 23].includes(l) ? 1 : all[i + 3] / 255, chk = ((x >> 4) + (y >> 4)) % 2 ? 90 : 60;
    const o = ((oy + y) * T * cols + ox + x) * 3;
    for (let c = 0; c < 3; c++) out[o + c] = Math.round(all[i + c] * a + chk * (1 - a));
  }
}
writePng(process.argv[2] ?? '/tmp/texsheet.png', T * cols, T * rows, out, 3);
