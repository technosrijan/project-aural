/// <reference lib="webworker" />
import { mipLevels } from './mips';
import { HI_LAYERS, HI_TEX, mendEdges } from './atlas';
import { ownSheet, putOwn, type OwnSet } from './ownTextures';
// Decodes a baked texture set (colour image + alpha image, layers in a grid) into
// layer-major RGBA bytes off the main thread, so loading textures never stalls a frame.
self.onmessage = async (e: MessageEvent<{ albedo: string; mask: string; size: number; count: number; cols: number; mips: boolean; own?: OwnSet | null }>) => {
  const { albedo, mask, size, count, cols, mips, own } = e.data;
  try {
    const [a, m, mine] = await Promise.all([albedo, mask, ...(own ? [own.url] : [])].map(async (u) => {
      const r = await fetch(u);
      if (!r.ok) throw new Error(`${u}: ${r.status}`);
      return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    }));
    const data = unpack(a, m, size, count, cols);
    mendEdges(data, size, size === HI_TEX ? HI_LAYERS : Array.from({ length: count }, (_, l) => l));
    if (own && mine) {
      const W = ownSheet(size), c = new OffscreenCanvas(W, W), g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(mine, 0, 0); mine.close();
      putOwn(data, g.getImageData(0, 0, W, W).data, size, own.layers);
    }
    const levels = mips ? mipLevels(data, size, count) : [data];
    (self as unknown as Worker).postMessage({ levels }, levels.map((l) => l.buffer));
  } catch (err) {
    (self as unknown as Worker).postMessage({ error: String(err) });
  }
};

function unpack(albedo: ImageBitmap, mask: ImageBitmap, size: number, count: number, cols: number): Uint8Array {
  const W = albedo.width, H = albedo.height;
  const c = new OffscreenCanvas(W, H);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(albedo, 0, 0);
  const a = g.getImageData(0, 0, W, H).data;
  g.clearRect(0, 0, W, H);
  g.drawImage(mask, 0, 0);
  const m = g.getImageData(0, 0, W, H).data;
  albedo.close(); mask.close();
  const data = new Uint8Array(size * size * 4 * count);
  for (let l = 0; l < count; l++) {
    const ox = (l % cols) * size, oy = Math.floor(l / cols) * size;
    for (let y = 0; y < size; y++) {
      let s = ((oy + y) * W + ox) * 4, d = (l * size + y) * size * 4;
      for (let x = 0; x < size; x++, s += 4, d += 4) {
        data[d] = a[s]; data[d + 1] = a[s + 1]; data[d + 2] = a[s + 2]; data[d + 3] = m[s];
      }
    }
  }
  return data;
}
