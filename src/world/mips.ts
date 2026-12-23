/** sRGB bytes to light, and light (in 4096 steps) back to sRGB bytes */
const LIGHT = new Float32Array(256), BYTE = new Uint8Array(4097);
for (let i = 0; i < 256; i++) { const c = i / 255; LIGHT[i] = 4096 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); }
for (let i = 0; i <= 4096; i++) { const l = i / 4096; BYTE[i] = Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)); }

/**
 * Every smaller size of a texture array down to one pixel, the full size first. Each is the one before
 * averaged two by two: colour as light, the way the GPU does it for an sRGB texture, alpha as it is.
 */
export function mipLevels(base: Uint8Array, size: number, layers: number): Uint8Array[] {
  const out = [base];
  for (let w = size >> 1, src = base; w >= 1; w >>= 1) {
    const dst = new Uint8Array(w * w * 4 * layers), row = w * 8;
    for (let z = 0, d = 0; z < layers; z++) for (let y = 0; y < w; y++) {
      let s = z * row * w * 2 + y * 2 * row;
      for (let x = 0; x < w; x++, s += 8, d += 4) {
        for (let k = 0; k < 3; k++) dst[d + k] = BYTE[((LIGHT[src[s + k]] + LIGHT[src[s + 4 + k]] + LIGHT[src[s + row + k]] + LIGHT[src[s + row + 4 + k]]) * 0.25 + 0.5) | 0];
        dst[d + 3] = (src[s + 3] + src[s + 7] + src[s + row + 3] + src[s + row + 7] + 2) >> 2;
      }
    }
    out.push(dst); src = dst;
  }
  return out;
}
