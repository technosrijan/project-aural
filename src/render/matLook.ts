import { Color } from 'three';
import { MAP, Mat } from '../sim/map';
import { L } from '../world/tex';
import { townOf, wallLayers } from '../world/fronts';

/**
 * Per material: sRGB tint, texture layer, the layer that shows through chipped paint
 * (-1: none), glow strength. Painted materials take their paint from the plaster or
 * siding layer's alpha, so any painted surface can chip down to brick or bare wood.
 */
interface MatDef { tint: number; layer: L; under: number; glow?: number }
const MATS: Partial<Record<Mat, MatDef>> = {
  [Mat.Floor]: { tint: 0xe2d2b4, layer: L.Flagstone, under: L.Dirt },
  [Mat.Wall]: { tint: 0xecdcbc, layer: L.Plaster, under: L.Brick },
  [Mat.Cover]: { tint: 0xd09a62, layer: L.Wood, under: -1 },
  [Mat.SiteA]: { tint: 0xb2d8cf, layer: L.StoneBase, under: -1 },
  [Mat.SiteB]: { tint: 0xf1bea6, layer: L.StoneBase, under: -1 },
  [Mat.Spawn]: { tint: 0xc9a77f, layer: L.Wood, under: -1 },
  [Mat.Range]: { tint: 0xf2c94a, layer: L.Metal, under: -1 },
  [Mat.Trim]: { tint: 0xe3d5bb, layer: L.Cobble, under: -1 },
  [Mat.Stone]: { tint: 0xeadcc0, layer: L.StoneBase, under: -1 },
  [Mat.Accent]: { tint: 0x2f9e94, layer: L.Siding, under: L.Wood },
  [Mat.Roof]: { tint: 0xf0b49a, layer: L.Roof, under: -1 },
  [Mat.Lamp]: { tint: 0xffd88a, layer: L.Metal, under: -1, glow: 0.9 },
  [Mat.Metal]: { tint: 0x8f979f, layer: L.Metal, under: -1 },
  [Mat.Facade]: { tint: 0xe9d6b6, layer: L.Plaster, under: L.Brick },
  [Mat.Plank]: { tint: 0xb98a5c, layer: L.Wood, under: -1 },
  [Mat.Shutter]: { tint: 0x3f7fa8, layer: L.Siding, under: L.Wood },
  [Mat.Awning]: { tint: 0xd95a3c, layer: L.Awning, under: -1 },
  [Mat.Window]: { tint: 0xffffff, layer: L.Window, under: -1 },
  [Mat.Door]: { tint: 0x7a4a2e, layer: L.Wood, under: -1 },
  [Mat.Frame]: { tint: 0xf4efe6, layer: L.Cobble, under: -1 },
  [Mat.RoofTile]: { tint: 0xf2b296, layer: L.Roof, under: -1 },
  [Mat.Bark]: { tint: 0x7a5a40, layer: L.Wood, under: -1 },
  [Mat.Case]: { tint: 0xdfe4e6, layer: L.Panel, under: -1 },
  [Mat.Vent]: { tint: 0xb9c0c8, layer: L.Grate, under: -1 },
  [Mat.Sign]: { tint: 0x4ff0e0, layer: L.Sign, under: -1 },
  [Mat.Solar]: { tint: 0xffffff, layer: L.Solar, under: -1 },
  [Mat.Hazard]: { tint: 0xffffff, layer: L.Hazard, under: -1 },
  [Mat.Hedge]: { tint: 0xa3b08c, layer: L.Hedge, under: -1 },
  [Mat.Batten]: { tint: 0xe2c08e, layer: L.Wood, under: -1 },
};
export const N_MATS = 29;

/** what each of the eight house paints lies on (-1: the map's own plaster or concrete), and how much that lifts the paint */
export function wallLook(): { layer: number[]; lift: number[] } {
  const K = MAP.look;
  return MAP.geom ? wallLayers(townOf({ roofs: K.roofs, modern: K.modern, monastery: K.monastery, festival: K.festival, harbour: K.backdrop === 'sea', pink: K.pink, agra: K.agra })) : { layer: Array(8).fill(-1), lift: Array(8).fill(1) };
}

/** each painted layer's average colour (linear), for the light bake; from tex.ts's own pixels */
export const LAYER_AVG: readonly (readonly number[])[] = [
  [0.81, 0.81, 0.75], [0.31, 0.06, 0.03], [0.66, 0.60, 0.50], [0.80, 0.79, 0.72], [0.31, 0.16, 0.07], [0.45, 0.15, 0.07], [0.72, 0.67, 0.57], [0.34, 0.19, 0.09],
  [0.15, 0.23, 0.04], [0.37, 0.39, 0.42], [0.09, 0.26, 0.04], [0.04, 0.15, 0.02], [0.07, 0.23, 0.03], [0.31, 0.33, 0.33], [0.71, 0.67, 0.61], [0.75, 0.72, 0.64],
  [0.76, 0.73, 0.69], [0.60, 0.34, 0.19], [0.76, 0.78, 0.79], [0.43, 0.24, 0.03], [0.14, 0.15, 0.16], [0.82, 0.82, 0.82], [0.20, 0.20, 0.20], [0.12, 0.15, 0.19],
];

/** every material's tint, texture layer, under-layer and glow, with the map's own choices in */
export function matLook(): { tint: Color[]; layer: number[]; under: number[]; glow: number[] } {
  const K = MAP.look;
  const tint: Color[] = [], layer: number[] = [], under: number[] = [], glow: number[] = [];
  for (let i = 0; i < N_MATS; i++) {
    const m = MATS[i as Mat] ?? { tint: 0xff00ff, layer: L.Plaster, under: -1 };
    // the map picks its own floor and site colours
    // the map's own wall under-paint: red brick in the hill town, sandstone blocks in the market
    // poured concrete, painted, with nothing showing through (the modern set)
    if (i === Mat.Wall && K.wallUnder === 'none') { tint.push(new Color(K.mats[i] ?? m.tint)); layer.push(L.Concrete); under.push(-1); glow.push(0); continue; }
    if (i === Mat.Wall && K.wallUnder === 'stone') { tint.push(new Color(K.mats[i] ?? m.tint)); layer.push(m.layer); under.push(L.StoneBase); glow.push(0); continue; }
    if (i === Mat.Floor) { tint.push(new Color(K.floorTint)); layer.push(K.floor === 'terracotta' ? L.Terracotta : K.floor === 'paving' ? L.Flagstone : L.Concrete); under.push(L.Dirt); glow.push(0); continue; }
    const hex = i === Mat.Floor ? K.floorTint : i === Mat.SiteA ? K.siteA : i === Mat.SiteB ? K.siteB : K.mats[i] ?? m.tint;
    tint.push(new Color(hex)); layer.push(m.layer); under.push(m.under); glow.push(m.glow ?? 0);
  }
  // a landmark map's own pictures, which stand in for layers it never shows
  for (const [m, l] of Object.entries(K.own ?? {})) layer[+m] = l!;
  if (K.own) under[Mat.Facade] = L.StoneBase; // (and it shows no brick)
  return { tint, layer, under, glow };
}
