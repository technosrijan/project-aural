/**
 * The textures a landmark map has to itself (painted by scripts/ownTextures.py): one picture of four layers,
 * 2 by 2, that take the place of base layers the map never shows; and the same four at twice the size, which
 * take the place of layers of the sharp set (HI_LAYERS) it never shows. So they cost no graphics memory, and
 * they are only fetched when the map is played.
 */
export interface OwnSet { url: string; layers: readonly number[] }
const LAYERS = [19, 20, 22, 23];
const FILES: Record<string, { url: () => string; sharp: () => string }> = {
  // painted flowers, a window bay of the Hawa Mahal, the peacock gate, the sundial's marble scale
  jantar: { url: () => new URL('./own/own-jantar.webp', import.meta.url).href, sharp: () => new URL('./own/own-hi-jantar.webp', import.meta.url).href },
  // a carved dado, a window of pierced marble, inlay of cut stones, stars of marble in sandstone
  taj: { url: () => new URL('./own/own-taj.webp', import.meta.url).href, sharp: () => new URL('./own/own-hi-taj.webp', import.meta.url).href },
};
export const ownSet = (map: string): OwnSet | null => { const f = FILES[map]; return f ? { url: f.url(), layers: LAYERS } : null; };

/** places in the sharp set they take: brick, concrete, terracotta tiles and metal cladding (HI_LAYERS 1, 16, 17, 18) */
const SHARP = [1, 8, 9, 10];
export const ownSharp = (map: string): OwnSet | null => { const f = FILES[map]; return f ? { url: f.sharp(), layers: SHARP } : null; };
/** where each layer is found in the sharp set on this map (-1: only in the base set) */
export const sharpIndex = (map: string, hi: readonly number[], count: number): number[] =>
  Array.from({ length: count }, (_, l) => { const at = hi.indexOf(l); return !FILES[map] ? at : LAYERS.includes(l) ? SHARP[LAYERS.indexOf(l)] : SHARP.includes(at) ? -1 : at; });

/** the margin round each layer in the picture: its own far side, so nothing of its neighbour runs over its edge */
const GUTTER = 8;
/** how wide and high that picture is for layers of a size */
export const ownSheet = (size: number): number => 2 * (size + 2 * GUTTER);
/** Puts a map's own layers into an unpacked set. px: the picture's pixels, 2 by 2 layers of `size`, each in its margin. */
export function putOwn(data: Uint8Array, px: Uint8ClampedArray, size: number, layers: readonly number[]): void {
  layers.forEach((l, k) => {
    const W = ownSheet(size), ox = (k % 2) * (W / 2) + GUTTER, oy = (k >> 1) * (W / 2) + GUTTER;
    for (let y = 0; y < size; y++) for (let x = 0, s = ((oy + y) * W + ox) * 4, d = (l * size + y) * size * 4; x < size; x++, s += 4, d += 4) {
      data[d] = px[s]; data[d + 1] = px[s + 1]; data[d + 2] = px[s + 2]; data[d + 3] = 128;
    }
  });
}
