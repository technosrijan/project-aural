/**
 * The textures a landmark map has to itself (painted by scripts/ownTextures.py): one picture of four layers,
 * 2 by 2, that take the place of base layers the map never shows. So they cost no graphics memory, and
 * they are only fetched when the map is played.
 */
export interface OwnSet { url: string; layers: readonly number[] }
const FILES: Record<string, { url: () => string; layers: readonly number[] }> = {
  // painted flowers, a window bay of the Hawa Mahal, the peacock gate, the sundial's marble scale
  jantar: { url: () => new URL('./own/own-jantar.webp', import.meta.url).href, layers: [19, 20, 22, 23] },
};
export const ownSet = (map: string): OwnSet | null => { const f = FILES[map]; return f ? { url: f.url(), layers: f.layers } : null; };

/** Puts a map's own layers into the unpacked base set. px: the picture's pixels, 2 by 2 layers of `size`. */
export function putOwn(data: Uint8Array, px: Uint8ClampedArray, size: number, layers: readonly number[]): void {
  layers.forEach((l, k) => {
    const ox = (k % 2) * size, oy = (k >> 1) * size;
    for (let y = 0; y < size; y++) for (let x = 0, s = ((oy + y) * size * 2 + ox) * 4, d = (l * size + y) * size * 4; x < size; x++, s += 4, d += 4) {
      data[d] = px[s]; data[d + 1] = px[s + 1]; data[d + 2] = px[s + 2]; data[d + 3] = 128;
    }
  });
}
