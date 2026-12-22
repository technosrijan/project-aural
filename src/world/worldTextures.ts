import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { ATLAS_COLS, HI_LAYERS, HI_TEX } from './atlas';
import { LAYER_COUNT, TEX_BASE } from './tex';

/**
 * Loads the baked world textures (scripts/bakeTextures.ts) into one texture array:
 * colour from albedo.webp, alpha (paint chips, leaf cut-outs) from mask.webp. Colour
 * and alpha come from separate opaque images so the browser never premultiplies them.
 */
export function loadWorldTextures(maxAnisotropy: number): Promise<DataArrayTexture> {
  return loadSet('', TEX_BASE, LAYER_COUNT, maxAnisotropy);
}

/** The sharp set (HI_LAYERS at HI_TEX px): fetched after the game starts, then swapped in. */
export function loadSharpTextures(maxAnisotropy: number): Promise<DataArrayTexture> {
  return loadSet('hi-', HI_TEX, HI_LAYERS.length, maxAnisotropy);
}

async function loadSet(prefix: string, TEX: number, LAYER_COUNT: number, maxAnisotropy: number): Promise<DataArrayTexture> {
  const base = new URL(import.meta.env.BASE_URL + 'world/', location.href).href;
  const v = prefix ? `?v=${__SHARP_V__}` : ''; // the small set is replaced whole with each version of the game
  const albedo = base + `${prefix}albedo.webp${v}`, mask = base + `${prefix}mask.webp${v}`;
  // decode in a worker where the browser can (OffscreenCanvas); on the main thread otherwise
  const data = typeof OffscreenCanvas !== 'undefined'
    ? await new Promise<Uint8Array>((resolve, reject) => {
      const w = new Worker(new URL('./texWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ data?: Uint8Array; error?: string }>) => { w.terminate(); if (e.data.data) resolve(e.data.data); else reject(new Error(e.data.error)); };
      w.onerror = (e) => { w.terminate(); reject(new Error(e.message)); };
      w.postMessage({ albedo, mask, size: TEX, count: LAYER_COUNT, cols: ATLAS_COLS });
    }).catch(() => decodeHere(albedo, mask, TEX, LAYER_COUNT))
    : await decodeHere(albedo, mask, TEX, LAYER_COUNT);
  const t = new DataArrayTexture(data, TEX, TEX, LAYER_COUNT);
  // colour is sRGB; alpha is linear either way
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  // floors seen at a low angle stay sharp into the distance
  t.anisotropy = Math.min(16, maxAnisotropy);
  t.needsUpdate = true;
  return t;
}

async function decodeHere(albedoUrl: string, maskUrl: string, TEX: number, LAYER_COUNT: number): Promise<Uint8Array> {
  const [albedo, mask] = await Promise.all([albedoUrl, maskUrl].map(async (u) => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(`${u}: ${r.status}`);
    return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  }));
  const W = albedo.width, H = albedo.height;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(albedo, 0, 0);
  const a = g.getImageData(0, 0, W, H).data;
  g.clearRect(0, 0, W, H);
  g.drawImage(mask, 0, 0);
  const m = g.getImageData(0, 0, W, H).data;
  albedo.close(); mask.close();
  const data = new Uint8Array(TEX * TEX * 4 * LAYER_COUNT);
  for (let l = 0; l < LAYER_COUNT; l++) {
    const ox = (l % ATLAS_COLS) * TEX, oy = Math.floor(l / ATLAS_COLS) * TEX;
    for (let y = 0; y < TEX; y++) {
      let s = ((oy + y) * W + ox) * 4, d = (l * TEX + y) * TEX * 4;
      for (let x = 0; x < TEX; x++, s += 4, d += 4) {
        data[d] = a[s]; data[d + 1] = a[s + 1]; data[d + 2] = a[s + 2]; data[d + 3] = m[s];
      }
    }
  }
  return data;
}
