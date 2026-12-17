/**
 * Paints the world texture layers (src/world/tex.ts) offline and writes them as two
 * images the game loads: albedo.webp (colour, 4x4 grid of 512 px layers, lossy) and
 * mask.webp (each layer's alpha as grey, lossless). Run after changing tex.ts:
 *   npx vite-node scripts/bakeTextures.ts
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { paintAll, TEX, LAYER_COUNT } from '../src/world/tex';
import { ATLAS_COLS } from '../src/world/atlas';
import { writePng } from './png';

const t0 = performance.now();
const all = paintAll();
console.log('painted', LAYER_COUNT, 'layers in', Math.round(performance.now() - t0), 'ms');
const rows = Math.ceil(LAYER_COUNT / ATLAS_COLS), W = TEX * ATLAS_COLS, H = TEX * rows;
const rgb = new Uint8Array(W * H * 3), grey = new Uint8Array(W * H);
for (let l = 0; l < LAYER_COUNT; l++) {
  const ox = (l % ATLAS_COLS) * TEX, oy = Math.floor(l / ATLAS_COLS) * TEX;
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    const s = (l * TEX * TEX + y * TEX + x) * 4, d = (oy + y) * W + ox + x;
    rgb[d * 3] = all[s]; rgb[d * 3 + 1] = all[s + 1]; rgb[d * 3 + 2] = all[s + 2];
    grey[d] = all[s + 3];
  }
}
const dir = mkdtempSync(join(tmpdir(), 'tex-'));
writePng(join(dir, 'a.png'), W, H, rgb, 3);
writePng(join(dir, 'm.png'), W, H, grey, 1);
const out = 'public/world';
execFileSync('convert', [join(dir, 'a.png'), '-quality', '88', '-define', 'webp:method=6', join(out, 'albedo.webp')]);
execFileSync('convert', [join(dir, 'm.png'), '-define', 'webp:lossless=true', join(out, 'mask.webp')]);
rmSync(dir, { recursive: true });
for (const f of ['albedo.webp', 'mask.webp']) console.log(f, Math.round(statSync(join(out, f)).size / 1024), 'KB');
