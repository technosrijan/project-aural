/**
 * A quick software render of the guns for review without a browser:
 *   npx vite-node scripts/renderGun.ts -- [key ...] [--out dir]
 * Writes <dir>/<key>.png with a side view and a three-quarter view, lit roughly
 * like the game's gun shader (slot colours, baked occlusion and wear).
 */
import { Matrix4, Vector3, type BufferGeometry } from 'three';
import { CATALOG } from '../src/arsenal/catalog';
import { slotTable, finishWear } from '../src/arsenal/palette';
import { MODELS } from '../src/arsenal/models';
import { weldAndBake } from './gunBake';
import { writePng } from './png';

const args = process.argv.slice(2).filter((a) => a !== '--');
const oi = args.indexOf('--out');
const outDir = oi >= 0 ? args[oi + 1] : '/tmp/guns';
const fi = args.indexOf('--finish');
const finish = fi >= 0 ? Number(args[fi + 1]) : 0;
const keys = args.filter((a, i) => !a.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
const W = 900, H = 520, SS = 2;

function srgbToLin(c: number): number { return Math.pow(c / 255, 2.2); }
function linToSrgb(v: number): number { return Math.round(255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2)); }

function render(parts: Map<string, BufferGeometry>, gun: number, views: Matrix4[], file: string): void {
  const w = W * SS, h = H * SS;
  const col = new Float32Array(w * h * 3), zb = new Float32Array(w * h).fill(Infinity);
  // background gradient
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 3, t = y / h; col[o] = 0.06 + 0.05 * t; col[o + 1] = 0.07 + 0.05 * t; col[o + 2] = 0.09 + 0.05 * t; }
  const tab = slotTable(gun, finish), wearAmt = finishWear(gun, finish);
  const L = new Vector3(-0.4, 0.8, 0.5).normalize();
  const cols = tab.map((s) => [srgbToLin((s.color >> 16) & 255), srgbToLin((s.color >> 8) & 255), srgbToLin(s.color & 255)]);
  const vp = views.length;
  views.forEach((view, vi) => {
    const x0 = (vi / vp) * w, vw = w / vp;
    const nm = new Matrix4().extractRotation(view);
    const p = new Vector3(), nv = new Vector3();
    for (const [, g] of parts) {
      const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), sl = g.getAttribute('aSlot'), de = g.getAttribute('aDetail');
      const idx = g.getIndex();
      const n = pos.count;
      const sx = new Float32Array(n), sy = new Float32Array(n), sz = new Float32Array(n), nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n);
      const scale = vw * 1.12;
      for (let i = 0; i < n; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(view);
        sx[i] = x0 + vw / 2 + p.x * scale; sy[i] = h * 0.5 - p.y * scale; sz[i] = -p.z;
        nv.fromBufferAttribute(nor, i).applyMatrix4(nm).normalize();
        nx[i] = nv.x; ny[i] = nv.y; nz[i] = nv.z;
      }
      const tri = idx ? idx.count / 3 : n / 3;
      for (let t = 0; t < tri; t++) {
        const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        const minx = Math.max(Math.floor(x0), Math.floor(Math.min(sx[a], sx[b], sx[c]))), maxx = Math.min(Math.ceil(x0 + vw) - 1, Math.ceil(Math.max(sx[a], sx[b], sx[c])));
        const miny = Math.max(0, Math.floor(Math.min(sy[a], sy[b], sy[c]))), maxy = Math.min(h - 1, Math.ceil(Math.max(sy[a], sy[b], sy[c])));
        const area = (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (sy[b] - sy[a]);
        if (Math.abs(area) < 1e-9) continue;
        const slot = sl.getX(a), look = tab[slot], cc = cols[slot];
        for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
          const px = x + 0.5, py = y + 0.5;
          let w0 = ((sx[b] - px) * (sy[c] - py) - (sx[c] - px) * (sy[b] - py)) / area;
          let w1 = ((sx[c] - px) * (sy[a] - py) - (sx[a] - px) * (sy[c] - py)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const z = w0 * sz[a] + w1 * sz[b] + w2 * sz[c];
          const o = y * w + x;
          if (z >= zb[o]) continue;
          zb[o] = z;
          let Nx = w0 * nx[a] + w1 * nx[b] + w2 * nx[c], Ny = w0 * ny[a] + w1 * ny[b] + w2 * ny[c], Nz = w0 * nz[a] + w1 * nz[b] + w2 * nz[c];
          const nl = Math.hypot(Nx, Ny, Nz) || 1; Nx /= nl; Ny /= nl; Nz /= nl;
          if (area > 0) { Nx = -Nx; Ny = -Ny; Nz = -Nz; }
          if (Nz < 0) { Nx = -Nx; Ny = -Ny; Nz = -Nz; }
          const ao = (w0 * de.getX(a) + w1 * de.getX(b) + w2 * de.getX(c)) * 1.5;
          const wear = (w0 * de.getY(a) + w1 * de.getY(b) + w2 * de.getY(c)) * wearAmt;
          let r = cc[0], gg = cc[1], bb = cc[2];
          let metal = look.metal, rough = look.rough;
          if (wear > 0.05 && slot <= 4 && look.metal < 0.9) { const k = Math.min(1, wear * 1.4); r += (0.45 - r) * k; gg += (0.46 - gg) * k; bb += (0.48 - bb) * k; metal += (1 - metal) * k; rough *= 1 - 0.4 * k; }
          const diff = Math.max(0, Nx * L.x + Ny * L.y + Nz * L.z);
          const hx = L.x, hy = L.y, hz = L.z + 1, hl = Math.hypot(hx, hy, hz);
          const spec = Math.pow(Math.max(0, (Nx * hx + Ny * hy + Nz * hz) / hl), 2 + (1 - rough) * 80) * (1 - rough) * (0.3 + metal);
          const sky = 0.35 + 0.25 * Ny, rim = Math.pow(1 - Nz, 3) * 0.25;
          const kd = 1 - metal * 0.85;
          for (let ch = 0; ch < 3; ch++) {
            const base = ch === 0 ? r : ch === 1 ? gg : bb;
            let v = base * (diff * 2.2 * kd + sky * (kd + metal * 0.9)) * ao + spec * (metal ? base * 2 + 0.2 : 0.6) + rim * ao;
            if (look.glow) v = base * 1.8;
            col[o * 3 + ch] = v;
          }
        }
      }
    }
  });
  const out = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let ch = 0; ch < 3; ch++) {
    let s = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) s += col[((y * SS + j) * w + x * SS + i) * 3 + ch];
    out[(y * W + x) * 3 + ch] = linToSrgb(s / (SS * SS));
  }
  writePng(file, W, H, out, 3);
}

import { mkdirSync } from 'node:fs';
mkdirSync(outDir, { recursive: true });
const ids = keys.length ? keys.map((k) => CATALOG.findIndex((g) => g.key === k)) : CATALOG.map((_, i) => i);
for (const id of ids) {
  const spec = CATALOG[id];
  const model = MODELS[spec.key]();
  const parts = weldAndBake(model.parts);
  let tris = 0; for (const g of parts.values()) tris += (g.getIndex()?.count ?? 0) / 3;
  // side view (right side of the gun, muzzle to the right) and a three-quarter view from the left
  const fitZ = 0.5;
  const side = new Matrix4().makeRotationY(-Math.PI / 2).premultiply(new Matrix4().makeScale(1 / (2 * fitZ * 1.05), 1 / (2 * fitZ * 1.05), 1 / (2 * fitZ * 1.05)));
  side.premultiply(new Matrix4().makeTranslation(-0.05, 0.08, 0));
  const tq = new Matrix4().makeRotationY(Math.PI / 2 + 0.6).premultiply(new Matrix4().makeRotationX(0.32)).premultiply(new Matrix4().makeScale(0.85, 0.85, 0.85));
  tq.premultiply(new Matrix4().makeTranslation(0.0, 0.07, 0));
  render(parts, id, [side, tq], `${outDir}/${spec.key}${finish ? '-f' + finish : ''}.png`);
  // a close look at the middle of the gun, from the right
  const close = new Matrix4().makeRotationY(-Math.PI / 2 + 0.25).premultiply(new Matrix4().makeRotationX(0.12)).premultiply(new Matrix4().makeScale(1.9, 1.9, 1.9));
  close.premultiply(new Matrix4().makeTranslation(-0.1, 0.12, 0));
  render(parts, id, [close], `${outDir}/${spec.key}${finish ? '-f' + finish : ''}-close.png`);
  console.log(spec.key, Math.round(tris), 'tris');
}
