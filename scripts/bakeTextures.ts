/**
 * Paints the world texture layers (src/world/tex.ts) offline and writes them as two
 * images the game loads: albedo.webp (colour, 4x4 grid of 512 px layers, lossy) and
 * mask.webp (each layer's alpha as grey). Run after changing tex.ts:
 *   npx vite-node scripts/bakeTextures.ts          (both sets)
 *   npx vite-node scripts/bakeTextures.ts hi       (only the sharp set: hi-albedo.webp, hi-mask.webp)
 * The sharp set holds the HI_LAYERS (src/world/atlas.ts) at HI_TEX px, ATLAS_COLS across.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { paintAll, paintAt, TEX, LAYER_COUNT } from '../src/world/tex';
import { ATLAS_COLS, HI_LAYERS, HI_TEX } from '../src/world/atlas';
import { writePng } from './png';

function write(name: string, all: Uint8Array, size: number, count: number): void {
  const rows = Math.ceil(count / ATLAS_COLS), W = size * ATLAS_COLS, H = size * rows;
  const rgb = new Uint8Array(W * H * 3), grey = new Uint8Array(W * H);
  for (let l = 0; l < count; l++) {
    const ox = (l % ATLAS_COLS) * size, oy = Math.floor(l / ATLAS_COLS) * size;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const s = (l * size * size + y * size + x) * 4, d = (oy + y) * W + ox + x;
      rgb[d * 3] = all[s]; rgb[d * 3 + 1] = all[s + 1]; rgb[d * 3 + 2] = all[s + 2];
      grey[d] = all[s + 3];
    }
  }
  const dir = mkdtempSync(join(tmpdir(), 'tex-'));
  writePng(join(dir, 'a.png'), W, H, rgb, 3);
  writePng(join(dir, 'm.png'), W, H, grey, 1);
  const out = 'public/world';
  execFileSync('convert', [join(dir, 'a.png'), '-quality', '88', '-define', 'webp:method=6', join(out, `${name}albedo.webp`)]);
  execFileSync('convert', [join(dir, 'm.png'), '-quality', '90', '-define', 'webp:method=6', join(out, `${name}mask.webp`)]);
  rmSync(dir, { recursive: true });
  for (const f of [`${name}albedo.webp`, `${name}mask.webp`]) console.log(f, Math.round(statSync(join(out, f)).size / 1024), 'KB');
}

const t0 = performance.now();
if (process.argv[2] !== 'hi') {
  write('', paintAll(), TEX, LAYER_COUNT);
  console.log('base set painted in', Math.round(performance.now() - t0), 'ms');
}
const t1 = performance.now();
write('hi-', paintAt(HI_TEX, HI_LAYERS), HI_TEX, HI_LAYERS.length);
console.log('sharp set painted in', Math.round(performance.now() - t1), 'ms');
