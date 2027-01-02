import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, type WebGLRenderer } from 'three';
import { mipLevels } from './mips';
import { ATLAS_COLS, HI_LAYERS, HI_TEX, mendEdges } from './atlas';
import { LAYER_COUNT, TEX_BASE } from './tex';
import { ownSheet, putOwn, type OwnSet } from './ownTextures';

/**
 * Loads the baked world textures (scripts/bakeTextures.ts) into one texture array:
 * colour from albedo.webp, alpha (paint chips, leaf cut-outs) from mask.webp. Colour
 * and alpha come from separate opaque images so the browser never premultiplies them.
 */
export function loadWorldTextures(maxAnisotropy: number, own: OwnSet | null = null, raw = false): Promise<DataArrayTexture> {
  return loadSet('', TEX_BASE, LAYER_COUNT, maxAnisotropy, own, raw);
}

/** Pictures that WebGL never gets, on a phone that draws through WebGPU: every size of them as bytes, until they are on the chip (src/gpu/drawer.ts). */
export const rawLevels = new WeakMap<object, Uint8Array[]>();

/**
 * The sharp set (HI_LAYERS at HI_TEX px): fetched after the game starts, then swapped in. It is 64 MB with
 * its smaller sizes; handed to the GPU in one go it held up several frames in the first seconds of a match,
 * so it goes up about a megabyte a frame and is only given out once it is all there.
 */
/** the same pieces for another drawer, beside WebGL's own (src/gpu/drawer.ts) */
export type Beside = (size: number, layers: number, levels: number, sharp: number) => { put(level: number, y: number, z: number, w: number, rows: number, deep: number, from: Uint8Array, at: number): void; done(t: DataArrayTexture): void } | null;
export async function loadSharpTextures(renderer: WebGLRenderer, maxAnisotropy: number, own: OwnSet | null = null, beside?: Beside, how: { /** only for the other drawer */ alone?: boolean; /** nothing is being drawn: as fast as it goes */ rush?: boolean } = {}): Promise<DataArrayTexture> {
  const levels = await loadLevels('hi-', HI_TEX, HI_LAYERS.length, true, own);
  return uploadSlowly(renderer, levels, HI_TEX, HI_LAYERS.length, Math.min(16, maxAnisotropy), beside, how);
}

const FRAME_BYTES = 1 << 20;
async function uploadSlowly(renderer: WebGLRenderer, levels: Uint8Array[], size: number, layers: number, anisotropy: number, beside: Beside | undefined, how: { alone?: boolean; rush?: boolean }): Promise<DataArrayTexture> {
  const too = beside?.(size, layers, levels.length, anisotropy), here = !how.alone, atOnce = how.rush ? FRAME_BYTES * 8 : FRAME_BYTES;
  if (!here && !too) throw new Error('WebGPU went away');
  const gl = renderer.getContext() as WebGL2RenderingContext, kind = gl.TEXTURE_2D_ARRAY;
  const made = here ? gl.createTexture()! : null;
  const nextFrame = () => new Promise((r) => (how.rush ? setTimeout(r, 0) : requestAnimationFrame(r)));
  const bound = (work: () => void) => {
    // three keeps its own record of what is bound, and may have left these set for a picture of its own
    renderer.state.bindTexture(kind, made!);
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL), align = gl.getParameter(gl.UNPACK_ALIGNMENT);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    work();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre); gl.pixelStorei(gl.UNPACK_ALIGNMENT, align);
  };
  if (here) bound(() => {
    gl.texStorage3D(kind, levels.length, gl.SRGB8_ALPHA8, size, size, layers);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext && anisotropy > 1) gl.texParameterf(kind, ext.TEXTURE_MAX_ANISOTROPY_EXT, anisotropy); // floors seen at a low angle stay sharp into the distance
  });
  for (let l = 0, sent = 0; l < levels.length; l++) {
    const w = size >> l, layer = w * w * 4;
    // a large level goes in strips of rows, a small one several layers at a time
    const rows = Math.min(w, Math.max(1, Math.floor(FRAME_BYTES / (w * 4)))), deep = rows < w ? 1 : Math.max(1, Math.min(layers, Math.floor(FRAME_BYTES / layer)));
    for (let z = 0; z < layers; z += deep) for (let y = 0; y < w; y += rows) {
      if (sent >= atOnce) { await nextFrame(); sent = 0; }
      const d = Math.min(deep, layers - z), at = z * layer + y * w * 4, bytes = d * rows * w * 4;
      if (here) bound(() => gl.texSubImage3D(kind, l, 0, y, z, w, rows, d, gl.RGBA, gl.UNSIGNED_BYTE, levels[l], at));
      too?.put(l, y, z, w, rows, d, levels[l], at);
      sent += bytes;
    }
  }
  await nextFrame();
  // three is handed the finished texture: with no version of its own to send, it only ever binds it
  const t = new DataArrayTexture(null, size, size, layers), p = renderer.properties.get(t) as { __webglTexture?: WebGLTexture; __webglInit?: boolean };
  if (made) { p.__webglTexture = made; p.__webglInit = true; } too?.done(t);
  return t;
}

/** On a set that is already on the GPU: sending it again for this would be a long hitch. */
export function setTextureAnisotropy(renderer: WebGLRenderer, t: DataArrayTexture, n: number): void {
  t.anisotropy = n;
  const gl = renderer.getContext() as WebGL2RenderingContext, ext = gl.getExtension('EXT_texture_filter_anisotropic');
  const made = (renderer.properties.get(t) as { __webglTexture?: WebGLTexture }).__webglTexture;
  if (!ext || !made) return;
  renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, made);
  gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, n);
}

async function loadSet(prefix: string, TEX: number, LAYER_COUNT: number, maxAnisotropy: number, own: OwnSet | null, raw: boolean): Promise<DataArrayTexture> {
  const levels = await loadLevels(prefix, TEX, LAYER_COUNT, raw, own);
  const t = new DataArrayTexture(raw ? null : levels[0] as Uint8Array<ArrayBuffer>, TEX, TEX, LAYER_COUNT);
  // colour is sRGB; alpha is linear either way
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = !raw;
  // floors seen at a low angle stay sharp into the distance
  t.anisotropy = Math.min(16, maxAnisotropy);
  if (raw) { rawLevels.set(t, levels); return t; }
  t.needsUpdate = true;
  // the graphics chip has it now: this copy is only memory
  t.onUpdate = () => { (t.image as { data: Uint8Array | null }).data = null; };
  return t;
}

/** The set's bytes, layer after layer; with `mips`, every smaller size after it. */
async function loadLevels(prefix: string, TEX: number, LAYER_COUNT: number, mips: boolean, own: OwnSet | null = null): Promise<Uint8Array[]> {
  const base = new URL(import.meta.env.BASE_URL + 'world/', location.href).href;
  const v = prefix ? `?v=${__SHARP_V__}` : ''; // the small set is replaced whole with each version of the game
  const albedo = base + `${prefix}albedo.webp${v}`, mask = base + `${prefix}mask.webp${v}`;
  // decode in a worker where the browser can (OffscreenCanvas); on the main thread otherwise
  const here = async () => { const d = await decodeHere(albedo, mask, TEX, LAYER_COUNT, own); return mips ? mipLevels(d, TEX, LAYER_COUNT) : [d]; };
  if (typeof OffscreenCanvas === 'undefined') return here();
  return new Promise<Uint8Array[]>((resolve, reject) => {
    const w = new Worker(new URL('./texWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ levels?: Uint8Array[]; error?: string }>) => { w.terminate(); if (e.data.levels) resolve(e.data.levels); else reject(new Error(e.data.error)); };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message)); };
    w.postMessage({ albedo, mask, size: TEX, count: LAYER_COUNT, cols: ATLAS_COLS, mips, own });
  }).catch(here);
}

async function decodeHere(albedoUrl: string, maskUrl: string, TEX: number, LAYER_COUNT: number, own: OwnSet | null): Promise<Uint8Array> {
  const [albedo, mask, mine] = await Promise.all([albedoUrl, maskUrl, ...(own ? [own.url] : [])].map(async (u) => {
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
  mendEdges(data, TEX, TEX === HI_TEX ? HI_LAYERS : Array.from({ length: LAYER_COUNT }, (_, l) => l));
  if (own && mine) { const W2 = c.width = c.height = ownSheet(TEX); g.drawImage(mine, 0, 0); putOwn(data, g.getImageData(0, 0, W2, W2).data, TEX, own.layers); mine.close(); }
  return data;
}
