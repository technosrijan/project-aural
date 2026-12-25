/** Layout of the baked world texture images: layers in a grid, ATLAS_COLS across, row 0 at the top. */
export const ATLAS_COLS = 4;

/**
 * The sharp set: the layers that cover big surfaces you stand right next to (walls,
 * floors, site tiles, crates, cladding), painted again at 1024 px. They load after the
 * game starts and replace the 512 px versions, so up close nothing reads as blurred.
 * Layer numbers are src/world/tex.ts's L: Plaster, Brick, StoneBase, Wood, Flagstone,
 * Dirt, Metal, Cobble, Concrete, Terracotta, Panel, Tile.
 */
export const HI_LAYERS: readonly number[] = [0, 1, 2, 4, 6, 7, 9, 15, 16, 17, 18, 21];
export const HI_TEX = 1024;

/**
 * Layers with no joint along their edge. The pictures hold colour at half size, so a layer's outermost pixels pick up
 * a little of the colour of the one beside it: a thin coloured line wherever the texture repeated on a floor.
 */
const PLAIN: readonly number[] = [0, 2, 6, 7, 8, 9, 15];

/**
 * Gives those edge pixels the hue of the pixels just inside them. How light each one is stays its own, but a whole
 * edge that came out lighter or darker is brought level. layers: which layer each one is.
 */
export function mendEdges(data: Uint8Array, size: number, layers: readonly number[]): void {
  const IN = 6, far = size - 1;
  const light = (d: number) => 0.299 * data[d] + 0.587 * data[d + 1] + 0.114 * data[d + 2];
  /** a line of pixels from d, step apart, after the line from s; the corners are left to the lines that go across */
  const mend = (d: number, s: number, step: number, from: number) => {
    let off = 0;
    for (let i = IN; i < size - IN; i++) off += light(d + i * step) - light(s + i * step);
    off /= size - 2 * IN;
    for (let i = from; i < size - from; i++) {
      const a = d + i * step, b = s + i * step, dy = light(a) - light(b) - off;
      for (let c = 0; c < 3; c++) data[a + c] = Math.max(0, Math.min(255, Math.round(data[b + c] + dy)));
    }
  };
  layers.forEach((l, k) => {
    if (!PLAIN.includes(l)) return;
    const at = (x: number, y: number) => ((k * size + y) * size + x) * 4;
    for (let e = 0; e < IN; e++) { mend(at(e, 0), at(IN, 0), size * 4, IN); mend(at(far - e, 0), at(far - IN, 0), size * 4, IN); }
    for (let e = 0; e < IN; e++) { mend(at(0, e), at(0, IN), 4, 0); mend(at(0, far - e), at(0, far - IN), 4, 0); }
  });
}
