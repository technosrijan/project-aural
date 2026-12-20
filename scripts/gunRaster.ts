/**
 * A small software rasterizer for the guns: lit roughly like the game's gun shader
 * (slot colours, baked occlusion and wear). Used for review renders (renderGun.ts)
 * and the shop's gun pictures (bakeGuns.ts). Node only.
 */
import { Matrix4, Vector3, type BufferGeometry } from 'three';
import { slotTable, finishWear } from '../src/arsenal/palette';
import { writePng } from './png';

function srgbToLin(c: number): number { return Math.pow(c / 255, 2.2); }
function linToSrgb(v: number): number { return Math.round(255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2)); }

export interface RasterOpts { w?: number; h?: number; ss?: number; finish?: number; transparent?: boolean; fit?: number }

/** Renders the parts from each view side by side; returns RGBA (or writes a PNG when file is given). */
export function render(parts: Map<string, BufferGeometry>, gun: number, views: Matrix4[], file?: string, opt: RasterOpts = {}): Uint8Array {
  const W = opt.w ?? 900, H = opt.h ?? 520, SS = opt.ss ?? 2, finish = opt.finish ?? 0;
  const w = W * SS, h = H * SS;
  const col = new Float32Array(w * h * 3), zb = new Float32Array(w * h).fill(Infinity);
  const cover = new Float32Array(w * h);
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
      const scale = vw * 1.12 * (opt.fit ?? 1);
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
          zb[o] = z; cover[o] = 1;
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
  const alpha = !!opt.transparent, C = alpha ? 4 : 3;
  const out = new Uint8Array(W * H * C);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let a = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) a += cover[(y * SS + j) * w + x * SS + i];
    a /= SS * SS;
    for (let ch = 0; ch < 3; ch++) {
      let s = 0;
      for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
        const k = (y * SS + j) * w + x * SS + i;
        if (!alpha || cover[k]) s += col[k * 3 + ch];
      }
      out[(y * W + x) * C + ch] = linToSrgb(alpha ? (a > 0 ? s / (SS * SS) / a : 0) : s / (SS * SS));
    }
    if (alpha) out[(y * W + x) * 4 + 3] = Math.round(a * 255);
  }
  if (file) writePng(file, W, H, out, C);
  return out;
}

/** A clean side view of the gun from its right, muzzle to the right, scaled to the gun's length. */
export function sideView(parts: Map<string, BufferGeometry>): Matrix4 {
  let z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const body = parts.get('body')!;
  for (const g of [body, parts.get('mag'), parts.get('action')]) {
    if (!g) continue;
    g.computeBoundingBox();
    z0 = Math.min(z0, g.boundingBox!.min.z); z1 = Math.max(z1, g.boundingBox!.max.z);
    y0 = Math.min(y0, g.boundingBox!.min.y); y1 = Math.max(y1, g.boundingBox!.max.y);
  }
  const len = Math.max(z1 - z0, (y1 - y0) * 2.6) * 1.06;
  const m = new Matrix4().makeTranslation(0, -(y0 + y1) / 2, -(z0 + z1) / 2);
  m.premultiply(new Matrix4().makeRotationY(-Math.PI / 2));
  m.premultiply(new Matrix4().makeScale(1 / len, 1 / len, 1 / len));
  return m;
}

