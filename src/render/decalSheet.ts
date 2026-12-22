import { LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, TextureLoader, type Texture } from 'three';

let sheet: Texture | null = null;

/** The marks printed on the guns (names, proof marks, arrows, hazard stripes): one small sheet for all of them, made by scripts/guns/decals.py. */
export function decalSheet(): Texture {
  if (sheet) return sheet;
  sheet = new TextureLoader().load(`${(import.meta as any).env?.BASE_URL ?? '/'}guns/decals.webp`);
  sheet.colorSpace = SRGBColorSpace;
  sheet.flipY = false;
  sheet.minFilter = LinearMipmapLinearFilter;
  sheet.magFilter = LinearFilter;
  sheet.anisotropy = 4;
  return sheet;
}
