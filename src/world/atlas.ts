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
